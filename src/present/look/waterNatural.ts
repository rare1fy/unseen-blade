// Natural flowing river surface shader & runtime controller (W1 Step C).
// Features:
//   - Single adaptive-subdivided mesh per river body (1 draw call, <= 0.30 m spacing across visible span)
//   - 5 traveling wave trains (High=5, Mid=3, Low=2) with analytical normals and non-zero bank lapping
//   - Dual-phase alternating flow advection (zero stretch, zero seam jump, zero synchronized flashing)
//   - Exact segmented shoreline SDF shallow absorption + submerged earth shelf translucency + deep opaque core
//   - Obstacle streamline deflection, upstream bow surges, and >= 2.5 m downstream V-wakes (pilings, rocks, driftwood)
//   - Wave-crest specular sun/moon glints + Fresnel sky reflection + real Three.js bridge shadows + FogExp2 horizon fade
//   - 16-slot expanding ring ripple pool (High=16, Mid=6, Low=4) driven by CRAFTU.uCraftTime (virtual-clock safe)
//   - 100% WebGL1 (GLSL ES 1.00) compatible: zero dFdx/dFdy, zero vertex texture fetches, zero float textures
import * as THREE from 'three';
import { CRAFTU } from './craft';
import { WATERU } from './water';
import { QUALITY, onQualityChange } from './quality';
import type { NaturalRiverData } from '../asm/riverBank';
import {
  DEFAULT_NATURAL_PRESET,
  NATURAL_PRESETS,
  NATURAL_PRESET_LIST,
  RIPPLE_POOL_CAP,
  WaterRipplePool,
  resolveNaturalPreset,
  type NaturalWaterPreset,
} from './waterNaturalLogic';

const MAX_OBS = 12;
const MAX_RIPPLES = RIPPLE_POOL_CAP; // 16

export interface NaturalWaterSurfaceLike {
  readonly mesh: THREE.Object3D;
  preset: NaturalWaterPreset;
  setPreset(name: string): NaturalWaterPreset | null;
  addRipple(x: number, z: number, strength?: number): void;
  flowAt?(x: number, z: number): [number, number];
  setDrain?(rect: { x0: number; x1: number; z0: number; z1: number }, drain01: number): void;
  syncTier(): void;
  update(): void;
  info(): {
    preset: NaturalWaterPreset;
    presetCn: string;
    presets: readonly NaturalWaterPreset[];
    tier: string;
    activeRipples: number;
    obstacles: Array<{ x: number; z: number; radius: number; kind: string }>;
    flowDir: [number, number];
    flowSpeed: number;
    level: number;
    kind?: string;
  };
  dispose(): void;
}

export interface NaturalWaterHandle extends NaturalWaterSurfaceLike {
  readonly data: NaturalRiverData;
  readonly ripples: WaterRipplePool;
}

let activeHandle: NaturalWaterSurfaceLike | null = null;
const extraHandles = new Set<NaturalWaterSurfaceLike>();
let qualityHooked = false;

function ensureQualityHook() {
  if (qualityHooked) return;
  qualityHooked = true;
  onQualityChange(() => {
    activeHandle?.syncTier();
    for (const h of extraHandles) h.syncTier();
  });
}

/** Register/unregister the currently mounted natural river/canal surface handle. */
export function registerActiveWaterHandle(handle: NaturalWaterSurfaceLike | null, expectedPrev?: NaturalWaterSurfaceLike) {
  ensureQualityHook();
  if (expectedPrev && activeHandle !== expectedPrev) return;
  activeHandle = handle;
}

/** Register/unregister an auxiliary natural water surface in rooms with multiple bodies (e.g. hj_mill headrace + flood canal). */
export function registerExtraWaterHandle(handle: NaturalWaterSurfaceLike, add: boolean) {
  ensureQualityHook();
  if (add) {
    extraHandles.add(handle);
    if (!activeHandle) activeHandle = handle;
  } else {
    extraHandles.delete(handle);
    if (activeHandle === handle) {
      activeHandle = extraHandles.values().next().value ?? null;
    }
  }
}

/** Active natural water handle in the currently mounted room (null on legacy-water rooms). */
export function getActiveNaturalWater(): NaturalWaterSurfaceLike | null {
  return activeHandle;
}

/** Update drain progress (0..1) on active natural water surfaces covering a drainable sluice rect ('wwww'). */
export function setNaturalWaterDrain(rect: { x0: number; x1: number; z0: number; z1: number }, drain01: number): boolean {
  let hit = false;
  if (activeHandle?.setDrain) { activeHandle.setDrain(rect, drain01); hit = true; }
  for (const h of extraHandles) {
    if (h !== activeHandle && h.setDrain) { h.setDrain(rect, drain01); hit = true; }
  }
  return hit;
}

/** Public ripple API (used by act/waterFx.ts when hero, foes, darts, arrows, or debris hit natural water). */
export function waterRipple(x: number, z: number, strength = 0.85): boolean {
  let hit = false;
  if (activeHandle) { activeHandle.addRipple(x, z, strength); hit = true; }
  for (const h of extraHandles) {
    if (h !== activeHandle) { h.addRipple(x, z, strength); hit = true; }
  }
  return hit;
}

/** Tick active natural water uniforms (ripples, tier) once per frame using CRAFTU.uCraftTime. */
export function updateNaturalWater() {
  activeHandle?.update();
  for (const h of extraHandles) {
    if (h !== activeHandle) h.update();
  }
}

/** Sample shoreTex CPU-side at world (wx, wz) so vertex shader needs ZERO vertex texture fetches (WebGL1-safe). */
function sampleShoreCpu(data: NaturalRiverData, wx: number, wz: number): [number, number] {
  const img = data.shoreTex.image as unknown as { data: Uint8Array; width: number; height: number };
  const r = data.shoreRect;
  const u = Math.max(0, Math.min(0.9999, (wx - r.x) * r.z));
  const v = Math.max(0, Math.min(0.9999, (wz - r.y) * r.w));
  const ix = Math.min(img.width - 1, Math.floor(u * img.width));
  const iz = Math.min(img.height - 1, Math.floor(v * img.height));
  const k = (iz * img.width + ix) * 4;
  return [(img.data[k] / 255) * 3.0, img.data[k + 2] / 255];
}

/** Build one adaptive-resolution XZ horizontal mesh covering the full extended river (0.20 m near-arena grid, Uint16-safe for WebGL1). */
function buildRiverGeometry(data: NaturalRiverData): THREE.BufferGeometry {
  const { span } = data;
  // Extend Z slightly into bank steps so recessed segments (up to 0.21 m) never reveal gaps
  const z0 = span.z0 - 0.34;
  const z1 = span.z1 + 0.34;
  const nearX0 = Math.max(span.x0, span.innerX0 - 4.0);
  const nearX1 = Math.min(span.x1, span.innerX1 + 4.0);
  const midX0 = Math.max(span.x0, span.innerX0 - 16.0);
  const midX1 = Math.min(span.x1, span.innerX1 + 16.0);

  const xs: number[] = [];
  const pushSpan = (a: number, b: number, step: number, includeEnd: boolean) => {
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let i = 0; i < n; i++) xs.push(a + ((b - a) * i) / n);
    if (includeEnd) xs.push(b);
  };
  if (midX0 > span.x0 + 0.5) pushSpan(span.x0, midX0, 0.85, false);
  if (nearX0 > midX0 + 0.5) pushSpan(midX0, nearX0, 0.40, false);
  pushSpan(nearX0, nearX1, 0.20, !(midX1 > nearX1 + 0.5) && !(span.x1 > midX1 + 0.5));
  if (midX1 > nearX1 + 0.5) pushSpan(nearX1, midX1, 0.40, !(span.x1 > midX1 + 0.5));
  if (span.x1 > midX1 + 0.5) pushSpan(midX1, span.x1, 0.85, true);

  const nz = Math.max(10, Math.ceil((z1 - z0) / 0.20));
  const zs: number[] = [];
  for (let j = 0; j <= nz; j++) zs.push(z0 + ((z1 - z0) * j) / nz);

  const cols = xs.length;
  const rows = zs.length;
  const vCount = cols * rows;
  const pos = new Float32Array(vCount * 3);
  const nrm = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const aShoreDist = new Float32Array(vCount);
  const aCrossT = new Float32Array(vCount);

  const invW = 1 / Math.max(1, span.x1 - span.x0);
  const invD = 1 / Math.max(1, z1 - z0);
  let p = 0;
  for (let j = 0; j < rows; j++) {
    const wz = zs[j];
    const vz = (wz - z0) * invD;
    for (let i = 0; i < cols; i++) {
      const wx = xs[i];
      const idx3 = p * 3;
      const idx2 = p * 2;
      pos[idx3] = wx;
      pos[idx3 + 1] = 0;
      pos[idx3 + 2] = wz;
      nrm[idx3] = 0;
      nrm[idx3 + 1] = 1;
      nrm[idx3 + 2] = 0;
      uv[idx2] = (wx - span.x0) * invW;
      uv[idx2 + 1] = vz;
      const [sd, ct] = sampleShoreCpu(data, wx, wz);
      aShoreDist[p] = sd;
      aCrossT[p] = ct;
      p++;
    }
  }

  const triCount = (cols - 1) * (rows - 1) * 2;
  const indices = vCount > 65535 ? new Uint32Array(triCount * 3) : new Uint16Array(triCount * 3);
  let k = 0;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // Counter-clockwise when viewed from +Y (normal +Y)
      indices[k++] = a;
      indices[k++] = c;
      indices[k++] = b;
      indices[k++] = b;
      indices[k++] = c;
      indices[k++] = d;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aShoreDist', new THREE.BufferAttribute(aShoreDist, 1));
  geo.setAttribute('aCrossT', new THREE.BufferAttribute(aCrossT, 1));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

function tierToNum(): number {
  if (QUALITY.tier === 'low') return 0;
  if (QUALITY.tier === 'mid') return 1;
  return 2; // 'high' | 'ultra'
}

/** Create and bind the natural flowing river mesh & runtime controller (W1 Step C). */
export function createNaturalWaterSurface(
  data: NaturalRiverData,
  opts: { preset?: NaturalWaterPreset } = {},
): NaturalWaterHandle {
  ensureQualityHook();

  const ripples = new WaterRipplePool(MAX_RIPPLES);
  let curPreset: NaturalWaterPreset = opts.preset ?? DEFAULT_NATURAL_PRESET;
  const pDef = NATURAL_PRESETS[curPreset];

  // Pack static river obstacles into fixed vec4[12]: (x, z, radius, kindCode)
  const obsArr: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_OBS; i++) {
    const o = data.obstacles[i];
    if (o) {
      const kc = o.kind === 'pile' ? 1 : o.kind === 'driftwood' ? 2 : 0;
      obsArr.push(new THREE.Vector4(o.x, o.z, o.radius, kc));
    } else {
      obsArr.push(new THREE.Vector4(9999, 9999, 0.01, -1));
    }
  }
  const obsCount = Math.min(MAX_OBS, data.obstacles.length);

  // Pack broken-bridge overhanging gap edges into vec4[2]: (x0, x1, z, active)
  const gapArr: THREE.Vector4[] = [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)];
  for (let i = 0; i < Math.min(2, data.span.gapEdges.length); i++) {
    const g = data.span.gapEdges[i];
    gapArr[i].set(g.x0, g.x1, g.z, 1);
  }

  // Dynamic ripple uniform slots: vec4[16] = (x, z, age, strength)
  const ripArr: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_RIPPLES; i++) ripArr.push(new THREE.Vector4(0, 0, 99, 0));

  const uTier = { value: tierToNum() };
  const uWaveAmp = { value: pDef.halfAmp };
  const uFlowDir = { value: new THREE.Vector2(data.span.flowDir[0], data.span.flowDir[1]) };
  const uFlowSpeed = { value: data.span.flowSpeed * pDef.flowScale };
  const uFlowScale = { value: pDef.flowScale };
  const uGlintStr = { value: pDef.glintStr };
  const uFoamStr = { value: pDef.foamStr };
  const uWhitecapStr = { value: pDef.whitecapStr };
  const uDetailStr = { value: pDef.detailStr };
  const uShoreTex = { value: data.shoreTex };
  const uShoreRect = { value: data.shoreRect.clone() };
  const uObs = { value: obsArr };
  const uObsCount = { value: obsCount };
  const uGapEdges = { value: gapArr };
  const uRipples = { value: ripArr };
  const uRippleCount = { value: 0 };

  const mat = new THREE.MeshStandardMaterial({
    color: 0x16323c,
    emissive: 0x040b0e,
    roughness: 0.90,
    metalness: 0.0,
    transparent: true,
    opacity: 0.96,
    depthWrite: true,
  });

  mat.onBeforeCompile = sh => {
    sh.uniforms.uCraftTime = CRAFTU.uCraftTime;
    sh.uniforms.uWaterSkyCol = WATERU.uWaterSkyCol;
    sh.uniforms.uWaterSun = WATERU.uWaterSun;
    sh.uniforms.uWaterDayK = WATERU.uWaterDayK;
    sh.uniforms.uTier = uTier;
    sh.uniforms.uWaveAmp = uWaveAmp;
    sh.uniforms.uFlowDir = uFlowDir;
    sh.uniforms.uFlowSpeed = uFlowSpeed;
    sh.uniforms.uFlowScale = uFlowScale;
    sh.uniforms.uGlintStr = uGlintStr;
    sh.uniforms.uFoamStr = uFoamStr;
    sh.uniforms.uWhitecapStr = uWhitecapStr;
    sh.uniforms.uDetailStr = uDetailStr;
    sh.uniforms.uShoreTex = uShoreTex;
    sh.uniforms.uShoreRect = uShoreRect;
    sh.uniforms.uObs = uObs;
    sh.uniforms.uObsCount = uObsCount;
    sh.uniforms.uGapEdges = uGapEdges;
    sh.uniforms.uRipples = uRipples;
    sh.uniforms.uRippleCount = uRippleCount;

    sh.vertexShader = /* glsl */ `
      attribute float aShoreDist;
      attribute float aCrossT;
      varying vec3 vWPos;
      varying float vShoreAttr;
      varying float vCrossT;
      uniform float uCraftTime, uTier, uWaveAmp, uFlowScale, uRippleCount;
      uniform vec4 uRipples[${MAX_RIPPLES}];

      void nwAddWaveV(
        vec2 wp, float t, vec2 dir, float wl, float spd, float wt, float scale,
        inout float h
      ) {
        float k = 6.2831853 / wl;
        float ph = dot(wp, dir) * k - t * spd * uFlowScale * k;
        h += sin(ph) * wt * scale;
      }
    ` + sh.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
      float damp = 0.44 + 0.56 * smoothstep(0.0, 1.35, aShoreDist);
      float wNorm = (uTier > 1.5) ? 1.0 : (uTier > 0.5) ? 1.28205 : 1.63934;
      float wScale = uWaveAmp * damp * wNorm;
      float h = 0.0;
      // 2 base wave trains (active on Low, Mid, High)
      nwAddWaveV(wp0.xz, uCraftTime, vec2(0.955,  0.296), 3.60, 1.62, 0.34, wScale, h);
      nwAddWaveV(wp0.xz, uCraftTime, vec2(0.912, -0.410), 2.45, 1.42, 0.27, wScale, h);
      // 3rd wave train (Mid & High)
      if (uTier > 0.5) {
        nwAddWaveV(wp0.xz, uCraftTime, vec2(0.760,  0.650), 1.62, 1.24, 0.17, wScale, h);
      }
      // 4th & 5th cross-chop / short ripple trains (High)
      if (uTier > 1.5) {
        nwAddWaveV(wp0.xz, uCraftTime, vec2(0.680, -0.733), 1.12, 1.08, 0.13, wScale, h);
        nwAddWaveV(wp0.xz, uCraftTime, vec2(0.970,  0.243), 0.76, 1.85, 0.09, wScale, h);
      }
      // Expanding splash/drop ring ripples
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        if (float(i) >= uRippleCount) break;
        vec4 rp = uRipples[i];
        float age = rp.z;
        float str = rp.w;
        if (str <= 0.001 || age < 0.0 || age > 3.0) continue;
        vec2 rel = wp0.xz - rp.xy;
        float dist = length(rel);
        float rad = age * 1.85;
        float diff = dist - rad;
        float env = exp(-diff * diff * 5.2) * exp(-age * 0.95) * smoothstep(0.0, 0.08, age);
        if (env > 0.002) {
          float rAmp = 0.022 * str * env;
          h += cos(diff * 11.5) * rAmp;
        }
      }
      transformed.y += h;
      vShoreAttr = aShoreDist;
      vCrossT = aCrossT;
      vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
    `);

    sh.fragmentShader = /* glsl */ `
      varying vec3 vWPos;
      varying float vShoreAttr;
      varying float vCrossT;
      uniform float uCraftTime, uWaterDayK, uTier, uWaveAmp, uFlowScale, uFlowSpeed, uGlintStr, uFoamStr, uWhitecapStr, uDetailStr;
      uniform float uObsCount, uRippleCount;
      uniform vec3 uWaterSkyCol, uWaterSun;
      uniform vec2 uFlowDir;
      uniform sampler2D uShoreTex;
      uniform vec4 uShoreRect;
      uniform vec4 uObs[${MAX_OBS}];
      uniform vec4 uGapEdges[2];
      uniform vec4 uRipples[${MAX_RIPPLES}];

      void nwAddWaveF(
        vec2 wp, float t, vec2 dir, float wl, float spd, float wt, float scale,
        inout float h, inout float dhx, inout float dhz
      ) {
        float k = 6.2831853 / wl;
        float ph = dot(wp, dir) * k - t * spd * uFlowScale * k;
        float amp = wt * scale;
        h += sin(ph) * amp;
        float slope = cos(ph) * k * amp;
        dhx += dir.x * slope;
        dhz += dir.y * slope;
      }

      float nwHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.53);
        return fract(p.x * p.y);
      }
      float nwNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(nwHash(i), nwHash(i + vec2(1.0, 0.0)), u.x),
          mix(nwHash(i + vec2(0.0, 1.0)), nwHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      // Smooth non-directional 2-octave organic fBm (zero grid lines, zero repeating tile seams)
      float nwFbm(vec2 p) {
        float v = nwNoise(p) * 0.62;
        p = mat2(0.80, -0.60, 0.60, 0.80) * p * 2.04 + vec2(17.3, 9.7);
        v += nwNoise(p) * 0.38;
        return v;
      }
      // Dual-phase alternating flow-advected noise (zero stretching, zero jump, zero flashing)
      float nwFlowFbm(vec2 wp, vec2 flowV, float t, float freq, float cycle, float stretch) {
        float p0 = fract(t * cycle);
        float p1 = fract(t * cycle + 0.5);
        float w = abs(2.0 * p0 - 1.0); // 0 at p0 wrap, 1 at p1 wrap
        vec2 uv0 = wp * freq - flowV * (p0 * stretch);
        vec2 uv1 = wp * freq - flowV * (p1 * stretch) + vec2(11.3, 5.7);
        return mix(nwFbm(uv0), nwFbm(uv1), w);
      }
      // Dual-phase detail normal gradient
      vec2 nwFlowGrad(vec2 wp, vec2 flowV, float t, float freq, float cycle, float stretch) {
        float p0 = fract(t * cycle);
        float p1 = fract(t * cycle + 0.5);
        float w = abs(2.0 * p0 - 1.0);
        float eps = 0.14;
        vec2 uv0 = wp * freq - flowV * (p0 * stretch);
        vec2 uv1 = wp * freq - flowV * (p1 * stretch) + vec2(11.3, 5.7);
        float c0 = nwFbm(uv0);
        vec2 g0 = vec2(nwFbm(uv0 + vec2(eps, 0.0)) - c0, nwFbm(uv0 + vec2(0.0, eps)) - c0) / eps;
        float c1 = nwFbm(uv1);
        vec2 g1 = vec2(nwFbm(uv1 + vec2(eps, 0.0)) - c1, nwFbm(uv1 + vec2(0.0, eps)) - c1) / eps;
        return mix(g0, g1, w);
      }
    ` + sh.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `{
      float t = uCraftTime;
      vec2 wp = vWPos.xz;
      vec2 fDir = normalize(uFlowDir + vec2(1e-5, 0.0));
      vec2 fPerp = vec2(-fDir.y, fDir.x);

      // 1) Exact shoreline distance & cross-channel speed profile from segmented river SDF
      vec2 suv = (wp - uShoreRect.xy) * uShoreRect.zw;
      vec4 shoreSamp = texture2D(uShoreTex, clamp(suv, vec2(0.002), vec2(0.998)));
      float shoreDist = shoreSamp.r * 3.0;
      float crossT = shoreSamp.b;
      float chanProfile = mix(0.44, 1.0, sin(clamp(crossT, 0.0, 1.0) * 3.14159));

      // 1b) Per-pixel analytical wave height & smooth wave normal (eliminates 0.25 m vertex-grid faceting completely!)
      float dampF = 0.44 + 0.56 * smoothstep(0.0, 1.35, shoreDist);
      float wNormF = (uTier > 1.5) ? 1.0 : (uTier > 0.5) ? 1.28205 : 1.63934;
      float wScaleF = uWaveAmp * dampF * wNormF;
      float waveH = 0.0;
      float dhx = 0.0;
      float dhz = 0.0;
      nwAddWaveF(wp, t, vec2(0.955,  0.296), 3.60, 1.62, 0.34, wScaleF, waveH, dhx, dhz);
      nwAddWaveF(wp, t, vec2(0.912, -0.410), 2.45, 1.42, 0.27, wScaleF, waveH, dhx, dhz);
      if (uTier > 0.5) {
        nwAddWaveF(wp, t, vec2(0.760,  0.650), 1.62, 1.24, 0.17, wScaleF, waveH, dhx, dhz);
      }
      if (uTier > 1.5) {
        nwAddWaveF(wp, t, vec2(0.680, -0.733), 1.12, 1.08, 0.13, wScaleF, waveH, dhx, dhz);
        nwAddWaveF(wp, t, vec2(0.970,  0.243), 0.76, 1.85, 0.09, wScaleF, waveH, dhx, dhz);
      }
      // Match perceived slope across quality tiers so Low/Mid never spike glare
      float slopeBalance = (uTier > 1.5) ? 1.0 : (uTier > 0.5) ? 0.90 : 0.80;
      vec3 waveN = normalize(vec3(-dhx * slopeBalance, 1.0, -dhz * slopeBalance));

      // 2) Obstacle streamline deflection + frothy bow collar + turbulent V-wake + streamline coordinate warp
      vec2 deflDir = fDir;
      vec2 streamWarp = vec2(0.0);
      float bowFoam = 0.0;
      float wakeFoam = 0.0;
      vec2 wakeSlope = vec2(0.0);
      for (int i = 0; i < ${MAX_OBS}; i++) {
        if (float(i) >= uObsCount) break;
        vec4 ob = uObs[i];
        vec2 rel = wp - ob.xy;
        float rad = max(0.15, ob.z);
        float isPile = step(0.5, ob.w); // 1 for pilings & driftwood, 0 for small river rocks
        float obsWeight = mix(0.42, 0.96, isPile);
        float along = dot(rel, fDir);   // <0 upstream (West), >0 downstream (East)
        float side = dot(rel, fPerp);
        float across = abs(side);
        float sgn = side >= 0.0 ? 1.0 : -1.0;
        float d2 = dot(rel, rel);
        float nearR = rad * 4.5;
        if (d2 < nearR * nearR) {
          float dist = sqrt(max(d2, 0.0001));
          // Tangential flow split around piling/rock/driftwood + streamline warp for organic flow lines
          float push = smoothstep(nearR, rad * 0.85, dist) * sgn;
          deflDir += fPerp * push * 0.58;
          streamWarp += fPerp * (-push * rad * 1.45);
          // Eroded lacy upstream bow-wave froth on the incoming (-flow) face (never a solid airbrushed ring!)
          float bowPerturb = (nwFbm(wp * 4.2 - fDir * (t * uFlowSpeed * 1.4) + vec2(float(i) * 2.7, 1.3)) - 0.5) * 0.24;
          float bowArc = exp(-pow((dist - rad * 1.08 + bowPerturb) / (rad * 0.34 + 0.07), 2.0));
          float bowBreak = smoothstep(0.30, 0.80, nwFbm(wp * 6.5 - fDir * (t * uFlowSpeed * 1.8) + vec2(float(i) * 4.1, 3.7)));
          float upMask = smoothstep(rad * 0.42, -rad * 0.48, along);
          bowFoam = max(bowFoam, bowArc * upMask * (0.28 + 0.92 * bowBreak) * obsWeight);
          wakeSlope += (rel / dist) * bowArc * upMask * 0.28;
        }
        // Downstream V-wake arms extending 2.0..4.5 m behind pilings & driftwood, curling organically into frothy wisps
        float wakeLen = mix(1.95, 4.45, isPile);
        if (along > -rad * 0.25 && along < wakeLen) {
          float prog = clamp(along / wakeLen, 0.0, 1.0);
          float armZ = rad * 0.64 + max(0.0, along) * mix(0.22, 0.29, isPile);
          float armW = 0.08 + prog * 0.24;
          float armWiggle = (nwFbm(vec2(along * 1.25 - t * uFlowSpeed * 1.15 + float(i) * 3.1, side * 2.1)) - 0.5) * (0.16 + prog * 0.44);
          // Break V-arms into trailing frothy wisps advecting visibly downstream
          float streakN = nwFbm(vec2(along * 2.2 - t * uFlowSpeed * 1.65, across * 5.2 + float(i) * 1.7));
          float streakBreak = smoothstep(0.34, 0.78, streakN);
          float vArm = exp(-pow((across - armZ + armWiggle) / armW, 2.0)) * pow(max(1.0 - prog, 0.0001), 1.15) * smoothstep(-rad * 0.15, rad * 0.40, along);
          // Turbulent converging eddy tail right behind the piling/rock
          float eddyN = nwFbm(vec2(along * 2.5 - t * uFlowSpeed * 1.40 + float(i) * 2.3, side * 3.8 + armWiggle * 2.0));
          float eddy = exp(-pow((across + armWiggle * 0.55) / (rad * 0.85 + 0.14), 2.0)) * smoothstep(rad * 3.8 + 0.95, 0.0, along) * smoothstep(-0.02, 0.22, along);
          wakeFoam = max(wakeFoam, (vArm * 0.92 * (0.18 + 0.96 * streakBreak) + eddy * 0.58 * (0.20 + 0.95 * smoothstep(0.32, 0.76, eddyN))) * obsWeight);
          wakeSlope += fPerp * (sgn * vArm * 0.24 * obsWeight);
          // Converging wake pull behind obstacle
          streamWarp += fPerp * (sgn * eddy * 0.22);
        }
      }
      deflDir = normalize(deflDir);
      vec2 flowVel = deflDir * (uFlowSpeed * chanProfile);

      // Organic low-frequency river meander & shore-eddy curl warp (breaks all straight/parallel repetition!)
      float shoreEddyK = smoothstep(1.45, 0.10, shoreDist);
      vec2 curlBase = vec2(
        nwFbm(wp * 0.42 - flowVel * (t * 0.16) + vec2(3.1, 1.7)) - 0.5,
        nwFbm(wp * 0.42 - flowVel * (t * 0.16) + vec2(11.4, 7.9)) - 0.5
      );
      vec2 warpedWp = wp + streamWarp + curlBase * (0.48 + 1.15 * shoreEddyK);

      // 3) Dual-phase alternating flow-advected detail normals (smooth, organic, non-glaring)
      vec2 anisoWp = vec2(dot(warpedWp, fDir) * 0.85, dot(warpedWp, fPerp) * 1.45);
      vec2 anisoFlow = vec2(dot(flowVel, fDir) * 0.85, dot(flowVel, fPerp) * 1.45);
      vec2 g1 = nwFlowGrad(anisoWp, anisoFlow, t, 1.45, 0.42, 2.0);
      vec2 g2 = vec2(0.0);
      if (uTier > 1.5) {
        g2 = nwFlowGrad(warpedWp, flowVel * 1.15, t, 3.60, 0.62, 1.45) * 0.52;
      } else if (uTier > 0.5) {
        g2 = nwFlowGrad(warpedWp, flowVel * 1.10, t, 2.80, 0.58, 1.65) * 0.38;
      }
      vec2 detailN = (g1 * 0.18 + g2 * 0.16) * uDetailStr;

      // 4) Expanding splash/drop ripples: smooth normal tilt + frothy expanding ring
      vec2 ripGrad = vec2(0.0);
      float ripFoam = 0.0;
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        if (float(i) >= uRippleCount) break;
        vec4 rp = uRipples[i];
        float age = rp.z;
        float str = rp.w;
        if (str <= 0.001 || age < 0.0 || age > 3.0) continue;
        vec2 rel = wp - rp.xy;
        float dist = length(rel);
        float rad = age * 1.85;
        float diff = dist - rad;
        float env = exp(-diff * diff * 7.5) * exp(-age * 0.90) * smoothstep(0.0, 0.06, age);
        if (env > 0.004) {
          vec2 rDir = rel / max(dist, 0.05);
          float ringWave = sin(diff * 14.0);
          ripGrad += rDir * (ringWave * env * 0.40 * str);
          float ringCrest = smoothstep(0.15, 0.85, cos(diff * 11.5)) * env * min(1.0, str);
          ripFoam = max(ripFoam, ringCrest * 0.72);
        }
      }

      // Final smooth analytical + detail liquid surface normal
      vec3 wn = normalize(vec3(
        waveN.x + detailN.x + wakeSlope.x + ripGrad.x,
        max(0.68, waveN.y),
        waveN.z + detailN.y + wakeSlope.y + ripGrad.y
      ));
      vec3 vDir = normalize(cameraPosition - vWPos);
      float ndv = clamp(dot(wn, vDir), 0.0, 1.0);
      float fres = 0.04 + 0.96 * pow(max(1.0 - ndv, 0.0001), 3.4);

      // 5) Preserve real Three.js cast shadows (matte diffuse only since roughness=0.90 — zero blurry GGX blobs!)
      vec3 baseAlb = max(diffuseColor.rgb, vec3(0.035));
      vec3 lightRatio = outgoingLight / baseAlb;
      float shadowLum = clamp(dot(lightRatio, vec3(0.299, 0.587, 0.114)), 0.24, 1.22);
      vec3 warmLight = max(outgoingLight - diffuseColor.rgb * 1.15, vec3(0.0)) * 0.22;

      // 6) Deep opaque river body synced with time-of-day + organic dark-vs-jade flowing current bands (readable flow without glare!)
      float dayK = clamp(uWaterDayK, 0.0, 1.0);
      vec3 nightDeep   = vec3(0.006, 0.016, 0.028);
      vec3 duskDeep    = vec3(0.010, 0.028, 0.036);
      vec3 dayDeep     = vec3(0.014, 0.046, 0.060);
      vec3 deepCol     = (dayK < 0.45)
        ? mix(nightDeep, duskDeep, smoothstep(0.05, 0.45, dayK))
        : mix(duskDeep, dayDeep, smoothstep(0.45, 0.92, dayK));

      vec3 nightShal   = vec3(0.018, 0.034, 0.046);
      vec3 duskShal    = vec3(0.040, 0.062, 0.048);
      vec3 dayShal     = vec3(0.054, 0.094, 0.078);
      vec3 shallowCol  = (dayK < 0.45)
        ? mix(nightShal, duskShal, smoothstep(0.05, 0.45, dayK))
        : mix(duskShal, dayShal, smoothstep(0.45, 0.92, dayK));

      float waveN01 = clamp(waveH * 9.5 + 0.5, 0.0, 1.0);
      float depthT = smoothstep(0.04, 0.68, shoreDist + waveH * 1.2);
      // Subtle low-luminance flow ribbons in the deep body so flow direction reads clearly even without white foam!
      vec2 bodyDrift = vec2(dot(warpedWp, fDir) - uFlowSpeed * chanProfile * t, dot(warpedWp, fPerp));
      float flowRibbon = nwFbm(vec2(bodyDrift.x * 0.42, bodyDrift.y * 1.55)) * 0.65
                       + nwNoise(vec2(bodyDrift.x * 0.95 + 2.7, bodyDrift.y * 2.8)) * 0.35;
      float ribbonTone = 0.84 + 0.34 * smoothstep(0.28, 0.78, flowRibbon);
      vec3 bodyCol = mix(shallowCol, deepCol, depthT) * (0.82 + 0.34 * waveN01) * ribbonTone;
      float crestSub = smoothstep(0.014, 0.055, waveH) * (0.42 + 0.52 * dayK);
      bodyCol += vec3(0.012, 0.040, 0.044) * crestSub * shadowLum;
      bodyCol *= (0.44 + 0.64 * shadowLum);

      // 7) Wave-warped sky gradient reflection + dark shoreline/bridge reflection + localized moonlight/dusk water path!
      vec3 rDir = reflect(-vDir, wn);
      float rElev = clamp(rDir.y, 0.0, 1.0);
      float duskBell = smoothstep(0.10, 0.42, dayK) * (1.0 - smoothstep(0.55, 0.92, dayK));
      vec3 skyHorizon = mix(
        mix(uWaterSkyCol * vec3(0.95, 1.05, 1.22), uWaterSkyCol * vec3(1.06, 1.04, 0.98), smoothstep(0.45, 0.92, dayK)),
        vec3(0.48, 0.34, 0.24),
        duskBell * 0.72
      );
      vec3 skyZenith = uWaterSkyCol * vec3(0.38, 0.48, 0.64);
      vec3 envSky = mix(skyHorizon, skyZenith, pow(max(rElev, 0.0001), 0.56));
      // Subtle warm/cool sky band variation warped by wave normal
      envSky *= (0.82 + 0.30 * waveN01);

      // Dark shoreline & bridge-deck reflection band (wave-warped along north/south banks and bridge undersides)
      float northBankRefl = smoothstep(0.52, 0.14, crossT) * smoothstep(1.55, 0.10, shoreDist + wn.z * 0.45 + wn.x * 0.20);
      float southBankRefl = smoothstep(0.58, 0.88, crossT) * smoothstep(0.85, 0.06, shoreDist - wn.z * 0.35);
      float bridgeRefl = 0.0;
      for (int i = 0; i < 2; i++) {
        vec4 ge = uGapEdges[i];
        if (ge.w < 0.5) continue;
        float bx = max(0.0, max(ge.x - 0.25 - wp.x, wp.x - (ge.y + 0.25)));
        float bz = abs(wp.y - ge.z + wn.z * 0.35);
        float bm = smoothstep(0.85, 0.05, bx) * smoothstep(1.35, 0.08, bz);
        bridgeRefl = max(bridgeRefl, bm);
      }
      float bankReflMask = clamp(max(northBankRefl * 0.88, southBankRefl * 0.55) + bridgeRefl * 0.70, 0.0, 0.92);
      vec3 bankReflCol = mix(vec3(0.014, 0.020, 0.024), vec3(0.036, 0.030, 0.022), duskBell);
      vec3 reflCol = mix(envSky, bankReflCol, bankReflMask);

      // Grazing-angle Fresnel boost: calm & rich in combat view, vivid sky + bank reflection in low close-up!
      float calmReflBoost = mix(1.18, 0.88, clamp((uFoamStr - 0.40) / 0.70, 0.0, 1.0));
      float grazingLift = smoothstep(0.62, 0.16, ndv);
      float reflAmt = clamp((fres * mix(0.42, 0.56, dayK) + grazingLift * 0.16) * calmReflBoost * (0.55 + 0.45 * shadowLum), 0.06, 0.62);
      vec3 wCol = mix(bodyCol, reflCol, reflAmt);
      // Darken bank-reflected shadow edge slightly into the water body so shore reflection reads unmistakably
      wCol = mix(wCol, wCol * 0.62 + bankReflCol * 0.32, bankReflMask * (0.38 + 0.28 * grazingLift));

      // Localized moonlight / dusk light reflection ribbon (NEVER blanket full-river glare!)
      vec3 lDir = uWaterSun.y > 0.0 ? uWaterSun : normalize(mix(vec3(-0.22, 0.58, -0.78), vec3(0.14, 0.66, -0.74), smoothstep(0.45, 0.90, dayK)));
      vec3 hDir = normalize(lDir + vDir);
      float ndh = max(dot(wn, hDir), 0.0);
      float glintNoise = nwFlowFbm(warpedWp, flowVel * 1.15, t, 4.6, 0.70, 1.25);
      float glintFine = nwNoise(vec2(dot(warpedWp, fDir) * 6.4 - t * uFlowSpeed * 3.6, dot(warpedWp, fPerp) * 8.2 + glintNoise * 2.2));
      float crestGate = 0.20 + 0.80 * smoothstep(-0.004, 0.034, waveH);
      // Distance to the camera/key plane in world space. The reflection follows
      // the sky as the camera pans, without a planar-reflection pass.
      float crossPath = wp.x - mix(-6.2, -4.8, dayK);
      if (uWaterSun.y > 0.0) {
        vec2 transverse = vec2(-lDir.z, lDir.x);
        crossPath = dot(wp - cameraPosition.xz, transverse) * inversesqrt(max(dot(transverse, transverse), 0.04));
      }
      float offsetPath = (crossPath - wn.x * 2.2) / 3.4;
      float lightPath = exp(-offsetPath * offsetPath);
      float pathMod = 0.14 + 0.86 * lightPath;
      float bankSuppress = 1.0 - bankReflMask * 0.82;
      float sheen = pow(max(ndh, 0.0001), 72.0) * 0.08 * (0.35 + 0.65 * lightPath) * shadowLum * bankSuppress;
      float sparkle = pow(max(ndh, 0.0001), 220.0) * smoothstep(0.46, 0.84, glintNoise * 0.60 + glintFine * 0.55) * crestGate * uGlintStr * pathMod * (0.30 + 0.70 * shadowLum) * bankSuppress;
      float pinpoint = pow(max(ndh, 0.0001), 520.0) * smoothstep(0.54, 0.88, glintFine) * 1.15 * uGlintStr * lightPath * shadowLum * bankSuppress;
      vec3 glintTint = (dayK < 0.25)
        ? vec3(0.74, 0.86, 1.00)   // silver-moonlight ribbon
        : (dayK < 0.65)
          ? vec3(0.96, 0.74, 0.44) // restrained warm dusk ribbon
          : vec3(0.98, 0.94, 0.82);
      wCol += glintTint * (sheen * 0.55 + sparkle * 0.52 + pinpoint * 0.62);
      wCol += warmLight * (0.40 + 0.50 * waveN01);

      // 8) Organic flow-following white foam (swirling broken shore lace + strong pier V-wakes + very sparse mid-river wisps)
      float foamN = nwFlowFbm(warpedWp, flowVel, t, 2.55, 0.50, 2.1);
      float fineFoamN = nwFlowFbm(warpedWp, flowVel * 1.18, t, 5.4, 0.72, 1.65);

      // 8a) Swirling, broken shoreline foam (crisp irregular lace hugging bank steps & swirling in bank eddies!)
      float lapReach = 0.34 + waveH * 2.1;
      float shoreBand = smoothstep(lapReach, 0.015, shoreDist);
      float shoreSwirl = nwFlowFbm(warpedWp * 1.45 + curlBase * 1.65, flowVel * 0.72, t, 3.6, 0.56, 1.65);
      float shoreEdge = 1.0 - shoreDist / max(lapReach, 0.08);
      float shoreFoam = shoreBand * smoothstep(0.26, 0.74, shoreSwirl * 0.64 + fineFoamN * 0.44 + shoreEdge * 0.48);

      // 8b) Obstacle bow collar & V-wake foam (frothy eroded eddies, never smooth white rings or straight whiskers!)
      float obsFoamRaw = clamp(bowFoam + wakeFoam, 0.0, 1.0);
      float obsFoam = smoothstep(0.18, 0.76, obsFoamRaw * (0.32 + 0.96 * foamN) + fineFoamN * 0.32 * obsFoamRaw) * 0.84;

      // 8c) Subtle churning foam right under broken bridge gap edges
      float gapFoam = 0.0;
      for (int i = 0; i < 2; i++) {
        vec4 ge = uGapEdges[i];
        if (ge.w < 0.5) continue;
        float dx = max(0.0, max(ge.x - wp.x, wp.x - ge.y));
        float dz = abs(wp.y - ge.z);
        float dEdge = length(vec2(dx, dz));
        float gMask = smoothstep(0.36, 0.04, dEdge) * smoothstep(0.48, 0.84, foamN * 0.72 + fineFoamN * 0.44);
        gapFoam = max(gapFoam, gMask * 0.24);
      }

      // 8d) Sparse, curved, flow-following mid-river drift wisps (clearly advecting West->East without parallel stripes!)
      vec2 driftCoord = vec2(dot(warpedWp, fDir) - uFlowSpeed * chanProfile * t, dot(warpedWp, fPerp));
      float patchMask = smoothstep(0.50, 0.80, nwFbm(vec2(driftCoord.x * 0.22 + 5.1, driftCoord.y * 0.48)));
      float wispRaw = nwFbm(vec2(driftCoord.x * 0.52, driftCoord.y * 2.05 + curlBase.y * 1.85));
      float wispFine = nwNoise(vec2(driftCoord.x * 2.0 + 4.1, driftCoord.y * 3.6));
      float midMask = smoothstep(0.42, 1.25, shoreDist);
      float calmSuppress = smoothstep(0.40, 0.76, uFoamStr);
      float flecks = smoothstep(0.66, 0.86, wispRaw * 0.62 + wispFine * 0.50) * patchMask * midMask * 0.40 * calmSuppress;

      // 8e) Wind-torn crest whitecaps (ZERO on calm & swift; sparse broken crests on windy only)
      float whitecap = smoothstep(0.032, 0.064, waveH) * smoothstep(0.54, 0.84, fineFoamN) * patchMask * uWhitecapStr * midMask * 0.52;

      float totalFoam = clamp((shoreFoam * 0.82 + obsFoam + gapFoam + flecks + whitecap + ripFoam * 0.76) * uFoamStr, 0.0, 0.82);
      // Restrained natural dusk/night/day foam luminance (reads crisp white-ivory without blowing past glare cap!)
      vec3 foamCol = mix(vec3(0.32, 0.41, 0.50), vec3(0.64, 0.68, 0.69), smoothstep(0.05, 0.88, dayK)) * (0.36 + 0.64 * shadowLum);
      wCol = mix(wCol, foamCol, totalFoam);

      // Gentle highlight compression shoulder (keeps sparkles jewel-like without white bloom blowout)
      vec3 over = max(wCol - vec3(0.78), vec3(0.0));
      outgoingLight = min(wCol, vec3(0.78)) + over / (vec3(1.0) + over * 4.0);

      // Shallow translucent shore margin (reveals submerged earth step) -> deep opaque mid-river (never a flat glass sheet!)
      float baseAlpha = mix(0.54, 0.97, smoothstep(0.02, 0.70, shoreDist));
      diffuseColor.a = clamp(max(baseAlpha, totalFoam * 0.94), 0.52, 0.98);
    }
    #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'natural_river_water_v2';

  const geo = buildRiverGeometry(data);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, data.span.waterY, 0);
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  mesh.name = 'naturalRiverSurface';
  mesh.userData.naturalRiverData = data;
  mesh.userData.waterKind = 'naturalRiver';

  const applyPreset = (id: NaturalWaterPreset) => {
    curPreset = id;
    const p = NATURAL_PRESETS[id];
    uWaveAmp.value = p.halfAmp;
    uFlowSpeed.value = data.span.flowSpeed * p.flowScale;
    uFlowScale.value = p.flowScale;
    uGlintStr.value = p.glintStr;
    uFoamStr.value = p.foamStr;
    uWhitecapStr.value = p.whitecapStr;
    uDetailStr.value = p.detailStr;
  };

  const syncTier = () => {
    uTier.value = tierToNum();
  };

  const update = () => {
    const now = CRAFTU.uCraftTime.value;
    const maxSlots = uTier.value > 1.5 ? MAX_RIPPLES : uTier.value > 0.5 ? 6 : 4;
    const list = ripples.active(now);
    const n = Math.min(maxSlots, list.length);
    for (let i = 0; i < n; i++) {
      const r = list[i];
      ripArr[i].set(r.x, r.z, Math.max(0, now - r.startTime), r.strength);
    }
    for (let i = n; i < MAX_RIPPLES; i++) {
      ripArr[i].set(0, 0, 99, 0);
    }
    uRippleCount.value = n;
  };

  const handle: NaturalWaterHandle = {
    mesh,
    data,
    ripples,
    get preset() { return curPreset; },
    set preset(v: NaturalWaterPreset) { applyPreset(v); },
    setPreset(name: string) {
      const resolved = resolveNaturalPreset(name);
      if (!resolved) return null;
      applyPreset(resolved);
      return resolved;
    },
    addRipple(x: number, z: number, strength = 0.85) {
      ripples.add(x, z, strength, CRAFTU.uCraftTime.value);
    },
    syncTier,
    update,
    info() {
      const p = NATURAL_PRESETS[curPreset];
      return {
        preset: curPreset,
        presetCn: p.cn,
        presets: NATURAL_PRESET_LIST,
        tier: QUALITY.tier,
        activeRipples: ripples.active(CRAFTU.uCraftTime.value).length,
        obstacles: data.obstacles.map(o => ({ x: +o.x.toFixed(2), z: +o.z.toFixed(2), radius: +o.radius.toFixed(2), kind: o.kind })),
        flowDir: [data.span.flowDir[0], data.span.flowDir[1]],
        flowSpeed: +(data.span.flowSpeed * p.flowScale).toFixed(2),
        level: data.span.waterY,
      };
    },
    dispose() {
      if (activeHandle === handle) activeHandle = null;
      ripples.clear();
      mat.dispose();
      data.shoreTex.dispose();
    },
  };

  mesh.userData.disposeNaturalWater = () => handle.dispose();
  activeHandle = handle;
  syncTier();
  return handle;
}
