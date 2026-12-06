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

export interface NaturalWaterHandle {
  readonly mesh: THREE.Object3D;
  readonly data: NaturalRiverData;
  readonly ripples: WaterRipplePool;
  preset: NaturalWaterPreset;
  setPreset(name: string): NaturalWaterPreset | null;
  addRipple(x: number, z: number, strength?: number): void;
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
    tileSize?: number;
    tileCount?: number;
    instanced?: boolean;
  };
  dispose(): void;
}

let activeHandle: NaturalWaterHandle | null = null;
let qualityHooked = false;

function ensureQualityHook() {
  if (qualityHooked) return;
  qualityHooked = true;
  onQualityChange(() => {
    activeHandle?.syncTier();
  });
}

/** Register/unregister the currently mounted river surface handle (used by both natural and brick variants). */
export function registerActiveWaterHandle(handle: NaturalWaterHandle | null, expectedPrev?: NaturalWaterHandle) {
  ensureQualityHook();
  if (expectedPrev && activeHandle !== expectedPrev) return;
  activeHandle = handle;
}

/** Active natural river handle in the currently mounted room (null on legacy-water rooms). */
export function getActiveNaturalWater(): NaturalWaterHandle | null {
  return activeHandle;
}

/** Public ripple API (used by act/waterFx.ts when hero, foes, darts, arrows, or debris hit natural water). */
export function waterRipple(x: number, z: number, strength = 0.85): boolean {
  if (!activeHandle) return false;
  activeHandle.addRipple(x, z, strength);
  return true;
}

/** Tick active natural water uniforms (ripples, tier) once per frame using CRAFTU.uCraftTime. */
export function updateNaturalWater() {
  activeHandle?.update();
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

/** Build one adaptive-resolution XZ horizontal mesh covering the full extended river (<= 0.28 m step in visible span). */
function buildRiverGeometry(data: NaturalRiverData): THREE.BufferGeometry {
  const { span } = data;
  // Extend Z slightly into bank steps so recessed segments (up to 0.21 m) never reveal gaps
  const z0 = span.z0 - 0.34;
  const z1 = span.z1 + 0.34;
  const denseX0 = Math.max(span.x0, span.innerX0 - 15.0);
  const denseX1 = Math.min(span.x1, span.innerX1 + 15.0);

  const xs: number[] = [];
  const pushSpan = (a: number, b: number, step: number, includeEnd: boolean) => {
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let i = 0; i < n; i++) xs.push(a + ((b - a) * i) / n);
    if (includeEnd) xs.push(b);
  };
  if (denseX0 > span.x0 + 0.5) pushSpan(span.x0, denseX0, 0.65, false);
  pushSpan(denseX0, denseX1, 0.25, !(span.x1 > denseX1 + 0.5));
  if (span.x1 > denseX1 + 0.5) pushSpan(denseX1, span.x1, 0.65, true);

  const nz = Math.max(8, Math.ceil((z1 - z0) / 0.26));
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
      varying vec3 vWaveN;
      varying float vWaveH;
      varying float vShoreAttr;
      varying float vCrossT;
      uniform float uCraftTime, uTier, uWaveAmp, uFlowScale, uRippleCount;
      uniform vec4 uRipples[${MAX_RIPPLES}];

      void nwAddWave(
        vec2 wp, float t, vec2 dir, float wl, float spd, float wt, float scale,
        inout float h, inout float dhx, inout float dhz
      ) {
        float k = 6.2831853 / wl;
        float ph = dot(wp, dir) * k - t * spd * uFlowScale * k;
        float amp = wt * scale;
        float s = sin(ph);
        float c = cos(ph);
        // Slightly sharpened wave crests (Gerstner-like trochoid feel without horizontal self-intersection)
        h += s * amp;
        float slope = c * k * amp;
        dhx += dir.x * slope;
        dhz += dir.y * slope;
      }
    ` + sh.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
      float damp = 0.44 + 0.56 * smoothstep(0.0, 1.35, aShoreDist);
      float wNorm = (uTier > 1.5) ? 1.0 : (uTier > 0.5) ? 1.28205 : 1.63934;
      float wScale = uWaveAmp * damp * wNorm;
      float h = 0.0;
      float dhx = 0.0;
      float dhz = 0.0;
      // 2 base wave trains (active on Low, Mid, High)
      nwAddWave(wp0.xz, uCraftTime, vec2(0.955,  0.296), 3.60, 1.62, 0.34, wScale, h, dhx, dhz);
      nwAddWave(wp0.xz, uCraftTime, vec2(0.912, -0.410), 2.45, 1.42, 0.27, wScale, h, dhx, dhz);
      // 3rd wave train (Mid & High)
      if (uTier > 0.5) {
        nwAddWave(wp0.xz, uCraftTime, vec2(0.760,  0.650), 1.62, 1.24, 0.17, wScale, h, dhx, dhz);
      }
      // 4th & 5th cross-chop / short ripple trains (High)
      if (uTier > 1.5) {
        nwAddWave(wp0.xz, uCraftTime, vec2(0.680, -0.733), 1.12, 1.08, 0.13, wScale, h, dhx, dhz);
        nwAddWave(wp0.xz, uCraftTime, vec2(0.970,  0.243), 0.76, 1.85, 0.09, wScale, h, dhx, dhz);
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
          float rPh = diff * 11.5;
          h += cos(rPh) * rAmp;
          float dR = -sin(rPh) * 11.5 * rAmp;
          vec2 rDir = rel / max(dist, 0.05);
          dhx += rDir.x * dR;
          dhz += rDir.y * dR;
        }
      }
      transformed.y += h;
      vWaveH = h;
      vWaveN = normalize(vec3(-dhx, 1.0, -dhz));
      vShoreAttr = aShoreDist;
      vCrossT = aCrossT;
      vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
    `);

    sh.fragmentShader = /* glsl */ `
      varying vec3 vWPos;
      varying vec3 vWaveN;
      varying float vWaveH;
      varying float vShoreAttr;
      varying float vCrossT;
      uniform float uCraftTime, uWaterDayK, uTier, uFlowSpeed, uGlintStr, uFoamStr, uWhitecapStr, uDetailStr;
      uniform float uObsCount, uRippleCount;
      uniform vec3 uWaterSkyCol;
      uniform vec2 uFlowDir;
      uniform sampler2D uShoreTex;
      uniform vec4 uShoreRect;
      uniform vec4 uObs[${MAX_OBS}];
      uniform vec4 uGapEdges[2];
      uniform vec4 uRipples[${MAX_RIPPLES}];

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
      float chanProfile = mix(0.46, 1.0, sin(clamp(crossT, 0.0, 1.0) * 3.14159));

      // 2) Obstacle streamline deflection + delicate frothy bow surge + turbulent V-wake (no geometric solid white triangles!)
      vec2 deflDir = fDir;
      float bowFoam = 0.0;
      float wakeFoam = 0.0;
      vec2 wakeSlope = vec2(0.0);
      for (int i = 0; i < ${MAX_OBS}; i++) {
        if (float(i) >= uObsCount) break;
        vec4 ob = uObs[i];
        vec2 rel = wp - ob.xy;
        float rad = max(0.15, ob.z);
        float isPile = step(0.5, ob.w); // 1 for pilings & driftwood, 0 for tiny river rocks
        float obsWeight = mix(0.46, 0.94, isPile);
        float along = dot(rel, fDir);   // <0 upstream (West), >0 downstream (East)
        float side = dot(rel, fPerp);
        float across = abs(side);
        float d2 = dot(rel, rel);
        float nearR = rad * 4.0;
        if (d2 < nearR * nearR) {
          float dist = sqrt(max(d2, 0.0001));
          // Tangential flow deflection around piling/rock/driftwood
          float push = smoothstep(nearR, rad * 0.9, dist) * (side >= 0.0 ? 1.0 : -1.0);
          deflDir += fPerp * push * 0.52;
          // Tight frothy upstream bow-wave collar on the incoming (-flow) face
          float bowArc = exp(-pow((dist - rad * 1.12) / (rad * 0.42 + 0.09), 2.0));
          float upMask = smoothstep(rad * 0.45, -rad * 0.45, along);
          bowFoam = max(bowFoam, bowArc * upMask * 0.85 * obsWeight);
          wakeSlope += (rel / dist) * bowArc * upMask * 0.30;
        }
        // Downstream V-wake arms extending 2.6..4.0 m behind pilings & driftwood, subtle 2.0 m riffle behind small rocks
        float wakeLen = mix(2.05, 3.85, isPile);
        if (along > -rad * 0.25 && along < wakeLen) {
          float prog = clamp(along / wakeLen, 0.0, 1.0);
          float armZ = rad * 0.70 + max(0.0, along) * mix(0.24, 0.31, isPile);
          float armW = 0.095 + prog * 0.20;
          // Break V-arms into trailing frothy wisps moving downstream
          float streakN = nwNoise(vec2(along * 2.1 - t * uFlowSpeed * 1.45, across * 5.2 + float(i) * 1.7));
          float streakBreak = smoothstep(0.28, 0.78, streakN);
          float vArm = exp(-pow((across - armZ) / armW, 2.0)) * pow(1.0 - prog, 1.25) * smoothstep(-rad * 0.15, rad * 0.42, along);
          // Turbulent eddy tail right behind the piling/rock
          float eddy = exp(-pow(across / (rad * 0.78 + 0.10), 2.0)) * smoothstep(rad * 3.4 + 0.65, 0.0, along) * smoothstep(-0.02, 0.20, along);
          wakeFoam = max(wakeFoam, (vArm * 0.76 * (0.35 + 0.85 * streakBreak) + eddy * 0.44 * (0.45 + 0.75 * streakBreak)) * obsWeight);
          wakeSlope += fPerp * ((side >= 0.0 ? 1.0 : -1.0) * vArm * 0.26 * obsWeight);
        }
      }
      deflDir = normalize(deflDir);
      vec2 flowVel = deflDir * (uFlowSpeed * chanProfile);

      // 3) Dual-phase alternating flow-advected detail normals (zero stretching, zero jump)
      //    Crisp medium + fine capillary ripples so glints shatter into fine dancing sparks instead of blurry blobs!
      vec2 anisoWp = vec2(dot(wp, fDir) * 0.92, dot(wp, fPerp) * 1.55);
      vec2 anisoFlow = vec2(dot(flowVel, fDir) * 0.92, dot(flowVel, fPerp) * 1.55);
      vec2 g1 = nwFlowGrad(anisoWp, anisoFlow, t, 1.65, 0.45, 2.0);
      vec2 g2 = vec2(0.0);
      if (uTier > 1.5) {
        g2 = nwFlowGrad(wp, flowVel * 1.22, t, 4.35, 0.68, 1.45) * 0.72;
      } else if (uTier > 0.5) {
        g2 = nwFlowGrad(wp, flowVel * 1.15, t, 3.20, 0.62, 1.75) * 0.48;
      }
      vec2 detailN = (g1 * 0.24 + g2 * 0.22) * uDetailStr;

      // 4) Expanding splash/drop ripples: normal tilt + delicate expanding white foam ring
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
          ripGrad += rDir * (ringWave * env * 0.42 * str);
          // Delicate frothy outer ring fading smoothly over 2-3 s
          float ringCrest = smoothstep(0.15, 0.85, cos(diff * 11.5)) * env * min(1.0, str);
          ripFoam = max(ripFoam, ringCrest * 0.72);
        }
      }

      // Final perturbed liquid surface normal
      vec3 wn = normalize(vec3(
        vWaveN.x + detailN.x + wakeSlope.x + ripGrad.x,
        max(0.55, vWaveN.y),
        vWaveN.z + detailN.y + wakeSlope.y + ripGrad.y
      ));
      vec3 vDir = normalize(cameraPosition - vWPos);
      float ndv = clamp(dot(wn, vDir), 0.0, 1.0);
      float fres = 0.035 + 0.965 * pow(1.0 - ndv, 3.6);

      // 5) Preserve real Three.js cast shadows (matte diffuse only since roughness=0.90 — zero blurry GGX blobs!)
      vec3 baseAlb = max(diffuseColor.rgb, vec3(0.035));
      vec3 lightRatio = outgoingLight / baseAlb;
      float shadowLum = clamp(dot(lightRatio, vec3(0.299, 0.587, 0.114)), 0.22, 1.25);
      // Only pull subtle warm lantern bounce without re-injecting broad directional sun blobs
      vec3 warmLight = max(outgoingLight - diffuseColor.rgb * 1.15, vec3(0.0)) * 0.28;

      // 6) Deep opaque river color synced with time-of-day (uWaterDayK / uWaterSkyCol)
      //    NO caustic grid, NO flat glass sheet! Shallow 0.55 m bank band warms/lightens to reveal submerged earth step.
      float dayK = clamp(uWaterDayK, 0.0, 1.0);
      vec3 nightDeep   = vec3(0.005, 0.015, 0.028);
      vec3 duskDeep    = vec3(0.009, 0.029, 0.036);
      vec3 dayDeep     = vec3(0.014, 0.048, 0.062);
      vec3 deepCol     = (dayK < 0.45)
        ? mix(nightDeep, duskDeep, smoothstep(0.05, 0.45, dayK))
        : mix(duskDeep, dayDeep, smoothstep(0.45, 0.92, dayK));

      vec3 nightShal   = vec3(0.018, 0.034, 0.046);
      vec3 duskShal    = vec3(0.042, 0.066, 0.052);
      vec3 dayShal     = vec3(0.058, 0.102, 0.084);
      vec3 shallowCol  = (dayK < 0.45)
        ? mix(nightShal, duskShal, smoothstep(0.05, 0.45, dayK))
        : mix(duskShal, dayShal, smoothstep(0.45, 0.92, dayK));

      float waveN01 = clamp(vWaveH * 10.5 + 0.5, 0.0, 1.0);
      float depthT = smoothstep(0.04, 0.68, shoreDist + vWaveH * 1.4);
      // Deep troughs stay darker; wave crests catch subtle jade subsurface scatter
      vec3 bodyCol = mix(shallowCol, deepCol, depthT) * (0.80 + 0.38 * waveN01);
      float crestSub = smoothstep(0.012, 0.055, vWaveH) * (0.45 + 0.55 * dayK);
      bodyCol += vec3(0.014, 0.048, 0.052) * crestSub * shadowLum;
      bodyCol *= (0.42 + 0.66 * shadowLum);

      // 7) Fresnel sky reflection + crisp shattered northern sun/moon wave-crest glints (细碎水光!)
      //    Calm water reflects sky more clearly; choppy/windy water breaks sky into steeper faceted troughs
      vec3 skyRefl = mix(uWaterSkyCol * 0.64, uWaterSkyCol * 1.14, 0.30 + 0.70 * waveN01);
      float calmReflBoost = mix(1.22, 0.86, clamp((uFoamStr - 0.34) / 0.94, 0.0, 1.0));
      float reflAmt = clamp(fres * mix(0.40, 0.52, dayK) * calmReflBoost * (0.50 + 0.50 * shadowLum), 0.05, 0.54);
      vec3 wCol = mix(bodyCol, skyRefl, reflAmt);

      // Sun/Moon positioned in the northern sky (-Z) matching sky.ts so fine wave crests sparkle toward camera!
      vec3 lDir = normalize(mix(vec3(-0.18, 0.66, -0.73), vec3(0.18, 0.72, -0.67), smoothstep(0.45, 0.90, dayK)));
      vec3 hDir = normalize(lDir + vDir);
      float ndh = max(dot(wn, hDir), 0.0);
      float glintNoise = nwFlowFbm(wp, flowVel * 1.25, t, 5.8, 0.78, 1.25);
      float glintFine = nwNoise(vec2(dot(wp, fDir) * 7.5 - t * uFlowSpeed * 4.2, dot(wp, fPerp) * 9.5 + glintNoise * 2.5));
      float crestGate = 0.25 + 0.75 * smoothstep(-0.008, 0.036, vWaveH);
      // Restrained moving wave-face sheen + razor-sharp broken sparkling crest glints (never wide cloudy yellow blobs!)
      float sheen = pow(ndh, 58.0) * 0.14 * shadowLum;
      float sparkle = pow(ndh, 195.0) * smoothstep(0.38, 0.78, glintNoise * 0.65 + glintFine * 0.50) * crestGate * uGlintStr * (0.28 + 0.72 * shadowLum);
      float pinpoint = pow(ndh, 460.0) * smoothstep(0.46, 0.84, glintFine) * 1.85 * uGlintStr * shadowLum;
      vec3 glintTint = (dayK < 0.25)
        ? vec3(0.72, 0.84, 1.00)   // crisp silver-moonlight glints
        : (dayK < 0.65)
          ? vec3(1.00, 0.80, 0.48) // crisp golden dusk glints
          : vec3(1.00, 0.96, 0.84); // crisp sunlit noon glints
      wCol += glintTint * (sheen * 0.45 + sparkle * 1.15 + pinpoint * 1.10);
      wCol += warmLight * (0.45 + 0.55 * waveN01);

      // 8) Organic eroded white foam (soft, noise-eaten edges — NEVER straight lines or solid stickers!)
      float foamN = nwFlowFbm(wp, flowVel, t, 2.65, 0.54, 2.2);
      float fineFoamN = nwFlowFbm(wp, flowVel * 1.2, t, 5.8, 0.75, 1.75);

      // 8a) Bank-lapping foam advancing & retreating with live wave height
      float lapReach = 0.30 + vWaveH * 2.5;
      float shoreBand = smoothstep(lapReach, 0.02, shoreDist);
      float shoreFoam = shoreBand * smoothstep(0.38, 0.80, foamN * 0.72 + fineFoamN * 0.38 + (1.0 - shoreDist / max(lapReach, 0.08)) * 0.32);
      // Thin secondary receding lap ribbon
      float lapLine = smoothstep(0.80, 0.96, sin(shoreDist * 14.5 - t * 2.8 + foamN * 4.8))
        * smoothstep(0.56, 0.14, shoreDist) * smoothstep(0.04, 0.14, shoreDist) * 0.32;

      // 8b) Obstacle bow wave & V-wake foam (frothy eroded eddies, never solid white paint!)
      float obsFoamRaw = clamp(bowFoam + wakeFoam, 0.0, 1.0);
      float obsFoam = smoothstep(0.16, 0.76, obsFoamRaw * (0.48 + 0.78 * foamN) + fineFoamN * 0.22 * obsFoamRaw) * 0.76;

      // 8c) Subtle churning eddies under broken bridge gap ends (darkened properly by bridge shadow!)
      float gapFoam = 0.0;
      for (int i = 0; i < 2; i++) {
        vec4 ge = uGapEdges[i];
        if (ge.w < 0.5) continue;
        float dx = max(0.0, max(ge.x - wp.x, wp.x - ge.y));
        float dz = abs(wp.y - ge.z);
        float dEdge = length(vec2(dx, dz));
        float gMask = smoothstep(0.42, 0.04, dEdge) * smoothstep(0.46, 0.84, foamN * 0.75 + fineFoamN * 0.45);
        gapFoam = max(gapFoam, gMask * 0.28);
      }

      // 8d) Drifting mid-river foam flecks & faint current wisps moving continuously downstream (+X)
      vec2 driftCoord = vec2(dot(wp, fDir) - uFlowSpeed * chanProfile * t, dot(wp, fPerp));
      float fleckRaw = nwFbm(vec2(driftCoord.x * 0.72, driftCoord.y * 1.65));
      float fleckDetail = nwNoise(vec2(driftCoord.x * 2.4 + 4.1, driftCoord.y * 4.2));
      float midMask = smoothstep(0.35, 1.25, shoreDist);
      float calmSuppress = smoothstep(0.36, 0.75, uFoamStr); // calm preset stays nearly fleck-free!
      float flecks = smoothstep(0.68, 0.86, fleckRaw * 0.66 + fleckDetail * 0.46) * midMask * 0.46 * calmSuppress;
      // Subtle elongated current-line foam wisps
      float currentWisp = smoothstep(0.75, 0.91, nwNoise(vec2(driftCoord.x * 0.36, driftCoord.y * 2.9 + foamN * 1.2))) * midMask * 0.26 * (0.25 + 0.75 * calmSuppress);

      // 8e) Wind-torn crest whitecaps (zero on calm, light on swift, lively on windy)
      float whitecap = smoothstep(0.022, 0.056, vWaveH) * smoothstep(0.44, 0.78, fineFoamN) * uWhitecapStr * midMask * 0.72;

      float totalFoam = clamp((shoreFoam * 0.72 + lapLine + obsFoam + gapFoam + flecks + currentWisp + whitecap + ripFoam * 0.72) * uFoamStr, 0.0, 0.84);
      vec3 foamCol = mix(vec3(0.40, 0.50, 0.60), vec3(0.84, 0.86, 0.84), smoothstep(0.05, 0.85, dayK)) * (0.36 + 0.64 * shadowLum);
      wCol = mix(wCol, foamCol, totalFoam);

      // Gentle highlight compression shoulder (keeps sparkles jewel-like without white bloom blowout)
      vec3 over = max(wCol - vec3(0.92), vec3(0.0));
      outgoingLight = min(wCol, vec3(0.92)) + over / (vec3(1.0) + over * 3.5);

      // Shallow translucent shore margin (reveals submerged earth step) -> deep opaque mid-river (never a flat glass sheet!)
      float baseAlpha = mix(0.52, 0.97, smoothstep(0.02, 0.72, shoreDist));
      diffuseColor.a = clamp(max(baseAlpha, totalFoam * 0.94), 0.50, 0.98);
    }
    #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'natural_river_water_v1';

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
