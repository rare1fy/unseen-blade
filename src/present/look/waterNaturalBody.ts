// Generalized natural water surface shader & runtime controller (W3 Section 1).
// Supports arbitrary water shapes (N-S canals, E-W canals, L-bends with smooth continuous corner flow,
// multi-segment & disconnected bodies), three water kinds ('river' | 'canal' | 'pond'),
// drainable sluice spans ('wwww' smooth water drop), and smooth surging flood wave fronts ('hj_mill').
// 100% WebGL1 (GLSL ES 1.00) compatible: zero dFdx/dFdy, zero vertex texture fetches, zero float textures, Uint16 indices.
import * as THREE from 'three';
import { CRAFTU } from './craft';
import { WATERU } from './water';
import { QUALITY } from './quality';
import type { Rect } from '../asm/types';
import type { RiverObstacle } from '../asm/riverBankLogic';
import {
  WATER_MAP_CELL,
  buildWaterFieldRGBA,
  sampleWaterField,
  sampleWaterFieldFull,
  type WaterFieldData,
  type WaterKind,
  type WaterSegment,
} from '../asm/waterBodyLogic';
import {
  DEFAULT_NATURAL_PRESET,
  NATURAL_PRESETS,
  NATURAL_PRESET_LIST,
  RIPPLE_POOL_CAP,
  WaterRipplePool,
  resolveNaturalPreset,
  type NaturalWaterPreset,
} from './waterNaturalLogic';
import { registerExtraWaterHandle, type NaturalWaterSurfaceLike } from './waterNatural';

const MAX_OBS = 16;
const MAX_BRIDGES = 8;
const MAX_RIPPLES = RIPPLE_POOL_CAP; // 16

export interface NaturalWaterBodyInput {
  kind: WaterKind;
  segments: WaterSegment[];
  bounds: Rect;
  /** Optional tighter active bounds for high-resolution field texture (e.g. arena ± 14 m when flood apron spans ± 68 m). */
  fieldBounds?: Rect;
  waterY: number;
  flowSpeed: number;
  preset?: NaturalWaterPreset;
  obstacles: RiverObstacle[];
  /** Optional bridge rectangles for underside dark reflection. */
  bridges?: Rect[];
  /** Optional culvert mouth(s) where water rushes into dark stone arches (extra intake pull & dark fade). */
  culverts?: Array<{ x0: number; x1: number; z: number; dirZ: 1 | -1 }>;
  /** Optional explicit representative primary flow vector [dx, dz] for info() & actor drift. */
  primaryFlow?: [number, number];
  /** True for dynamic flood canal mesh (enables smooth flood clip & foaming bore wave front). */
  floodMode?: boolean;
  /** True when segments mix multiple water kinds / levels (e.g. river + bluestone canals on islands). */
  mixedKind?: boolean;
  /** True for cold winter/snowy locales (Xiapi): keeps water surface deep dark slate-teal under bright daylight/dawn snow. */
  coldTint?: boolean;
  /** Optional custom name for debugging. */
  name?: string;
  /** Override base grid step inside arena (m). Default 0.22 m. */
  innerStep?: number;
}

export interface NaturalWaterBodyHandle extends NaturalWaterSurfaceLike {
  readonly kind: WaterKind;
  setLevel(y: number): void;
  setFloodState(opts: {
    visible: boolean;
    zStart: number;
    zEnd: number;
    waveFrontZ: number;
    waveFrontStr: number;
    recedeFrac?: number;
    surfaceY?: number;
  }): void;
}

function tierToNum(): number {
  if (QUALITY.tier === 'low') return 0;
  if (QUALITY.tier === 'mid') return 1;
  return 2;
}

/** Build one merged, Uint16-safe subdivided horizontal mesh covering arbitrary water segments. */
function buildMultiSegmentGeometry(
  segments: readonly WaterSegment[],
  field: WaterFieldData,
  bounds: Rect,
  baseWaterY: number,
  defaultKind: WaterKind,
  mixedKind: boolean,
  innerStep = 0.22,
  tuckM = 0.10,
): THREE.BufferGeometry {
  const posList: number[] = [];
  const nrmList: number[] = [];
  const uvList: number[] = [];
  const shoreList: number[] = [];
  const flowList: number[] = [];
  const spdList: number[] = [];
  const kindMixList: number[] = [];
  const idxList: number[] = [];

  const invW = 1 / Math.max(1, bounds.x1 - bounds.x0);
  const invD = 1 / Math.max(1, bounds.z1 - bounds.z0);
  let baseVert = 0;

  // Compute adaptive step so total vertices stay comfortably under 58,000 (Uint16-safe!)
  const cellSub = 8; // 1.96 / 8 = 0.245 m exact cell alignment for seam-free multi-segment junctions
  let estVerts = 0;
  for (const s of segments) {
    const step = s.floodApron ? 3.2 : s.outer ? 0.85 : mixedKind ? WATER_MAP_CELL / cellSub : innerStep;
    const nx = Math.max(2, Math.ceil((s.x1 - s.x0) / step));
    const nz = Math.max(2, Math.ceil((s.z1 - s.z0) / step));
    estVerts += (nx + 1) * (nz + 1);
  }
  const stepScale = estVerts > 52000 ? Math.sqrt(estVerts / 46000) : 1.0;

  const defCanal = defaultKind === 'canal' ? 1 : 0;
  const defPond = defaultKind === 'pond' ? 1 : 0;

  for (const s of segments) {
    // Slightly tuck closed bank edges into masonry (zero hairline gap), keep open seams exact
    const x0 = s.x0 - (s.openW ? 0 : tuckM);
    const x1 = s.x1 + (s.openE ? 0 : tuckM);
    const z0 = s.z0 - (s.openN ? 0 : tuckM);
    const z1 = s.z1 + (s.openS ? 0 : tuckM);

    let nx: number;
    let nz: number;
    if (!s.outer && mixedKind && stepScale <= 1.001) {
      // Exact integer subdivisions per MAP_CELL so touching river/canal seams share bitwise-identical vertices!
      nx = Math.max(2, Math.round((s.x1 - s.x0) / WATER_MAP_CELL) * cellSub);
      nz = Math.max(2, Math.round((s.z1 - s.z0) / WATER_MAP_CELL) * cellSub);
    } else {
      const stepX = (s.floodApron ? 3.2 : s.outer ? 0.78 : innerStep) * stepScale;
      const stepZ = (s.floodApron ? 3.2 : s.outer ? 0.85 : innerStep) * stepScale;
      nx = Math.max(2, Math.ceil((x1 - x0) / stepX));
      nz = Math.max(2, Math.ceil((z1 - z0) / stepZ));
    }
    const cols = nx + 1;
    const rows = nz + 1;

    // Build grid coordinates: exact cell multiples on open edges, tucked slightly only on closed edges
    const xs = new Float32Array(cols);
    const zs = new Float32Array(rows);
    for (let i = 0; i < cols; i++) {
      if (i === 0) xs[i] = x0;
      else if (i === nx) xs[i] = x1;
      else xs[i] = s.x0 + ((s.x1 - s.x0) * i) / nx;
    }
    for (let j = 0; j < rows; j++) {
      if (j === 0) zs[j] = z0;
      else if (j === nz) zs[j] = z1;
      else zs[j] = s.z0 + ((s.z1 - s.z0) * j) / nz;
    }

    for (let j = 0; j < rows; j++) {
      const wz = zs[j];
      const vz = (wz - bounds.z0) * invD;
      for (let i = 0; i < cols; i++) {
        const wx = xs[i];
        const ux = (wx - bounds.x0) * invW;
        const samp = sampleWaterFieldFull(field, wx, wz);
        const vy = mixedKind ? (samp.surfaceY - baseWaterY) : 0;
        posList.push(wx, vy, wz);
        nrmList.push(0, 1, 0);
        uvList.push(ux, vz);
        shoreList.push(samp.shoreDist);
        flowList.push(samp.fx, samp.fz);
        spdList.push(samp.speed01);
        kindMixList.push(mixedKind ? samp.canalMix : defCanal, mixedKind ? samp.pondMix : defPond);
      }
    }

    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const a = baseVert + j * cols + i;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        idxList.push(a, c, b, b, c, d);
      }
    }
    baseVert += cols * rows;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posList, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrmList, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvList, 2));
  geo.setAttribute('aShoreDist', new THREE.Float32BufferAttribute(shoreList, 1));
  geo.setAttribute('aFlowDir', new THREE.Float32BufferAttribute(flowList, 2));
  geo.setAttribute('aSpeed', new THREE.Float32BufferAttribute(spdList, 1));
  geo.setAttribute('aKindMix', new THREE.Float32BufferAttribute(kindMixList, 2));
  const indices = baseVert > 65535 ? new Uint32Array(idxList) : new Uint16Array(idxList);
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** Create a generalized natural water surface mesh & handle (1 draw call, arbitrary shape & continuous L-corner flow). */
export function createNaturalWaterBody(input: NaturalWaterBodyInput): NaturalWaterBodyHandle {
  const ripples = new WaterRipplePool(MAX_RIPPLES);
  let curPreset: NaturalWaterPreset = input.preset ?? (input.kind === 'pond' ? 'calm' : DEFAULT_NATURAL_PRESET);
  let curLevel = input.waterY;

  // Choose field texture aspect ratio matching the active bounds (high-res over arena + near outer zone!)
  const fBounds = input.fieldBounds ?? input.bounds;
  const bw = Math.max(1, fBounds.x1 - fBounds.x0);
  const bd = Math.max(1, fBounds.z1 - fBounds.z0);
  const isMixed = Boolean(input.mixedKind);
  const fieldW = isMixed ? 384 : bw > bd * 2.2 ? 384 : bd > bw * 2.2 ? 128 : 256;
  const fieldH = isMixed ? 384 : bd > bw * 2.2 ? 384 : bw > bd * 2.2 ? 128 : 256;
  const field = buildWaterFieldRGBA(input.segments, fBounds, fieldW, fieldH, 1.2, input.kind, input.waterY);

  const fieldTex = new THREE.DataTexture(field.rgba, fieldW, fieldH, THREE.RGBAFormat);
  fieldTex.minFilter = THREE.LinearFilter;
  fieldTex.magFilter = THREE.LinearFilter;
  fieldTex.wrapS = THREE.ClampToEdgeWrapping;
  fieldTex.wrapT = THREE.ClampToEdgeWrapping;
  fieldTex.needsUpdate = true;
  const fieldRectVec = new THREE.Vector4(field.rect[0], field.rect[1], field.rect[2], field.rect[3]);

  // Pack obstacles into vec4[16]
  const obsArr: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_OBS; i++) {
    const o = input.obstacles[i];
    if (o) {
      const kc = o.kind === 'pile' ? 1 : o.kind === 'driftwood' ? 2 : 0;
      obsArr.push(new THREE.Vector4(o.x, o.z, o.radius, kc));
    } else {
      obsArr.push(new THREE.Vector4(9999, 9999, 0.01, -1));
    }
  }
  const obsCount = Math.min(MAX_OBS, input.obstacles.length);

  // Pack up to 8 bridges for underside dark reflection: (x0, x1, z0, z1)
  const bridgeArr: THREE.Vector4[] = [];
  const bridges = input.bridges ?? [];
  for (let i = 0; i < MAX_BRIDGES; i++) {
    const b = bridges[i];
    bridgeArr.push(b ? new THREE.Vector4(b.x0, b.x1, b.z0, b.z1) : new THREE.Vector4(9999, 9999, 9999, 9999));
  }

  // Pack up to 1 culvert arch suction mouth: (x0, x1, z, dirZ)
  const culv = input.culverts?.[0];
  const uCulvert = { value: culv ? new THREE.Vector4(culv.x0, culv.x1, culv.z, culv.dirZ) : new THREE.Vector4(0, 0, 0, 0) };

  const ripArr: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_RIPPLES; i++) ripArr.push(new THREE.Vector4(0, 0, 99, 0));

  const kindCode = input.kind === 'canal' ? 1.0 : input.kind === 'pond' ? 2.0 : 0.0;
  // On mixedKind meshes, per-vertex vKindMix applies kind scaling smoothly inside shader; single-kind keeps exact W3 scalars
  const kindAmpMul = isMixed ? 1.0 : (input.kind === 'canal' ? 0.72 : input.kind === 'pond' ? 0.34 : 1.0);
  const kindFoamMul = isMixed ? 1.0 : (input.kind === 'canal' ? 0.92 : input.kind === 'pond' ? 0.28 : 1.0);
  const kindFlowMul = isMixed ? 1.0 : (input.kind === 'canal' ? 1.25 : input.kind === 'pond' ? 0.25 : 1.0);
  const kindGlintMul = isMixed ? 1.0 : (input.kind === 'canal' ? 0.72 : 1.0);
  const kindDetailMul = isMixed ? 1.0 : (input.kind === 'pond' ? 0.45 : 1.0);
  const pDef = NATURAL_PRESETS[curPreset];

  const uTier = { value: tierToNum() };
  const uKind = { value: kindCode };
  const uMixedKind = { value: isMixed ? 1.0 : 0.0 };
  const uColdTint = { value: input.coldTint ? 1.0 : 0.0 };
  const uWaveAmp = { value: pDef.halfAmp * kindAmpMul };
  const uFlowSpeed = { value: input.flowSpeed * pDef.flowScale };
  const uFlowScale = { value: pDef.flowScale * kindFlowMul };
  const uGlintStr = { value: pDef.glintStr * kindGlintMul };
  const uFoamStr = { value: pDef.foamStr * kindFoamMul };
  const uWhitecapStr = { value: pDef.whitecapStr };
  const uDetailStr = { value: pDef.detailStr * kindDetailMul };
  const uFieldTex = { value: fieldTex };
  const uFieldRect = { value: fieldRectVec };
  const uObs = { value: obsArr };
  const uObsCount = { value: obsCount };
  const uBridges = { value: bridgeArr };
  const uRipples = { value: ripArr };
  const uRippleCount = { value: 0 };
  // Drainable sluice ('wwww') uniforms: (x0, z0, x1, z1) & progress 0..1
  const uDrainRect = { value: new THREE.Vector4(9999, 9999, 9999, 9999) };
  const uDrain01 = { value: 0.0 };
  // Dynamic flood canal ('hj_mill') uniforms: uFloodWin=(zStart, zEnd, waveFrontZ, waveFrontStr), uFloodMode=0|1
  const uFloodMode = { value: input.floodMode ? 1.0 : 0.0 };
  const uFloodWin = { value: new THREE.Vector4(-9999, 9999, -9999, 0.0) };
  const uFloodRecede = { value: 0.0 }; // 0..1 overall drain thinning during recede

  const mat = new THREE.MeshStandardMaterial({
    color: input.kind === 'canal' ? 0x102832 : 0x16323c,
    emissive: 0x03080b,
    roughness: 0.90,
    metalness: 0.0,
    transparent: true,
    opacity: 0.97,
    depthWrite: true,
  });

  mat.onBeforeCompile = sh => {
    sh.uniforms.uCraftTime = CRAFTU.uCraftTime;
    sh.uniforms.uWaterSkyCol = WATERU.uWaterSkyCol;
    sh.uniforms.uWaterDayK = WATERU.uWaterDayK;
    sh.uniforms.uTier = uTier;
    sh.uniforms.uKind = uKind;
    sh.uniforms.uMixedKind = uMixedKind;
    sh.uniforms.uColdTint = uColdTint;
    sh.uniforms.uWaveAmp = uWaveAmp;
    sh.uniforms.uFlowSpeed = uFlowSpeed;
    sh.uniforms.uFlowScale = uFlowScale;
    sh.uniforms.uGlintStr = uGlintStr;
    sh.uniforms.uFoamStr = uFoamStr;
    sh.uniforms.uWhitecapStr = uWhitecapStr;
    sh.uniforms.uDetailStr = uDetailStr;
    sh.uniforms.uFieldTex = uFieldTex;
    sh.uniforms.uFieldRect = uFieldRect;
    sh.uniforms.uObs = uObs;
    sh.uniforms.uObsCount = uObsCount;
    sh.uniforms.uBridges = uBridges;
    sh.uniforms.uCulvert = uCulvert;
    sh.uniforms.uRipples = uRipples;
    sh.uniforms.uRippleCount = uRippleCount;
    sh.uniforms.uDrainRect = uDrainRect;
    sh.uniforms.uDrain01 = uDrain01;
    sh.uniforms.uFloodMode = uFloodMode;
    sh.uniforms.uFloodWin = uFloodWin;
    sh.uniforms.uFloodRecede = uFloodRecede;

    sh.vertexShader = /* glsl */ `
      attribute float aShoreDist;
      attribute vec2 aFlowDir;
      attribute float aSpeed;
      attribute vec2 aKindMix;
      varying vec3 vWPos;
      varying float vShoreAttr;
      varying float vDrainMask;
      varying float vBoreMask;
      varying vec2 vKindMix;
      uniform float uCraftTime, uTier, uKind, uMixedKind, uWaveAmp, uFlowScale, uRippleCount;
      uniform vec4 uRipples[${MAX_RIPPLES}];
      uniform vec4 uDrainRect;
      uniform float uDrain01;
      uniform float uFloodMode;
      uniform vec4 uFloodWin;
      uniform float uFloodRecede;

      void nbAddWaveV(vec2 wp, float t, vec2 dir, float wl, float spd, float wt, float scale, inout float h) {
        float k = 6.2831853 / wl;
        float ph = dot(wp, dir) * k - t * spd * uFlowScale * k;
        h += sin(ph) * wt * scale;
      }

      // Smooth orthogonal-axis directional wave blend: ZERO phase stretch around L-corners!
      float nbDirWavesV(vec2 wp, float t, vec2 fDir, float wScale) {
        float sx = fDir.x >= 0.0 ? 1.0 : -1.0;
        float sz = fDir.y >= 0.0 ? 1.0 : -1.0;
        float wx = fDir.x * fDir.x;
        float wz = fDir.y * fDir.y;
        float hx = 0.0;
        float hz = 0.0;
        if (wx > 0.005) {
          nbAddWaveV(wp, t, vec2(sx * 0.96,  0.28), 3.10, 1.65, 0.36, wScale, hx);
          nbAddWaveV(wp, t, vec2(sx * 0.91, -0.41), 2.15, 1.45, 0.28, wScale, hx);
          if (uTier > 0.5) nbAddWaveV(wp, t, vec2(sx * 0.78,  0.62), 1.45, 1.25, 0.20, wScale, hx);
          if (uTier > 1.5) nbAddWaveV(wp, t, vec2(sx * 0.70, -0.71), 0.96, 1.12, 0.16, wScale, hx);
        }
        if (wz > 0.005) {
          nbAddWaveV(wp, t, vec2( 0.28, sz * 0.96), 3.10, 1.65, 0.36, wScale, hz);
          nbAddWaveV(wp, t, vec2(-0.41, sz * 0.91), 2.15, 1.45, 0.28, wScale, hz);
          if (uTier > 0.5) nbAddWaveV(wp, t, vec2( 0.62, sz * 0.78), 1.45, 1.25, 0.20, wScale, hz);
          if (uTier > 1.5) nbAddWaveV(wp, t, vec2(-0.71, sz * 0.70), 0.96, 1.12, 0.16, wScale, hz);
        }
        return hx * wx + hz * wz;
      }
    ` + sh.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      vec3 wp0 = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vec2 fDirV = normalize(aFlowDir + vec2(1e-5, 0.0));
      float damp = 0.42 + 0.58 * smoothstep(0.0, 1.10, aShoreDist);
      float wNorm = (uTier > 1.5) ? 1.0 : (uTier > 0.5) ? 1.19 : 1.56;
      float vKindAmp = (uMixedKind > 0.5) ? (mix(1.0, 0.72, aKindMix.x) * mix(1.0, 0.34, aKindMix.y)) : 1.0;
      float wScale = uWaveAmp * vKindAmp * damp * wNorm;
      float h = nbDirWavesV(wp0.xz, uCraftTime, fDirV, wScale);

      // Drainable sluice span ('wwww'): smooth hydraulic drawdown & southward spill slope (zero hard rectangular pit!)
      float drainMask = 0.0;
      if (uDrain01 > 0.001) {
        float dx = max(0.0, max(uDrainRect.x - wp0.x, wp0.x - uDrainRect.z));
        float inX = 1.0 - smoothstep(0.0, 0.35, dx);
        float dNorth = wp0.z - uDrainRect.y;
        float dSouth = wp0.z - uDrainRect.w;
        // Smooth hydraulic trough over [z0-0.65 .. z1+2.6] peaking along the two stone rim edges first
        float alongEnv = smoothstep(-0.65, 0.25, dNorth) * smoothstep(2.60, 0.05, dSouth);
        float surgeCurve = smoothstep(0.0, 0.22, uDrain01) * (1.0 - smoothstep(0.55, 0.96, uDrain01));
        float edgeDip = max(exp(-pow(dNorth / 0.36, 2.0)), exp(-pow(dSouth / 0.42, 2.0)));
        drainMask = inX * alongEnv;
        // Gentle drawdown during active drainage (deepest along stone rims so wet edges emerge first!)
        h -= drainMask * surgeCurve * (0.045 + 0.055 * edgeDip);
      }

      // Dynamic flood canal bore wave front (smooth curling surging water wall — zero stepped blocks!)
      float boreMask = 0.0;
      if (uFloodMode > 0.5) {
        float zStart = uFloodWin.x;
        float zEnd = uFloodWin.y;
        float frontZ = uFloodWin.z;
        float frontStr = uFloodWin.w;
        // Curved chevron lead: center of canal surges ~0.35 m ahead of levee flanks
        float centerLead = clamp(aShoreDist / 1.4, 0.0, 1.0) * 0.36;
        float effFront = frontZ + centerLead;
        float dzF = effFront - wp0.z; // >0 behind wave front, <0 ahead of wave front
        if (frontStr > 0.01 && dzF > -0.45 && dzF < 2.8) {
          // Asymmetric liquid bore profile: steep foaming nose + broad surging back shoulder
          float nose = smoothstep(-0.35, 0.22, dzF);
          float tail = exp(-max(0.0, dzF - 0.22) * 1.15);
          float chop = 0.86 + 0.14 * sin(wp0.x * 4.5 + uCraftTime * 11.0);
          boreMask = nose * tail * frontStr;
          h += boreMask * 0.38 * chop * (0.65 + 0.35 * clamp(aShoreDist / 1.2, 0.0, 1.0));
        }
        // Smooth nose taper down to canal bed right at the leading/trailing edge so zero floating cliff edge appears
        float leadDrop = smoothstep(effFront + 0.18, effFront - 0.24, wp0.z);
        float trailDrop = smoothstep(zStart - 0.12, zStart + 0.65, wp0.z);
        float edgeDrop = min(leadDrop, trailDrop);
        h -= (1.0 - edgeDrop) * 0.20;
        // Gently lower water height during receding phase so canal visibly drains down onto wet mud bed
        h -= uFloodRecede * 0.14;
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
          h += cos(diff * 11.5) * 0.020 * str * env;
        }
      }

      transformed.y += h;
      vShoreAttr = aShoreDist;
      vDrainMask = drainMask;
      vBoreMask = boreMask;
      vKindMix = aKindMix;
      vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
    `);

    sh.fragmentShader = /* glsl */ `
      varying vec3 vWPos;
      varying float vShoreAttr;
      varying float vDrainMask;
      varying float vBoreMask;
      varying vec2 vKindMix;
      uniform float uCraftTime, uWaterDayK, uTier, uKind, uMixedKind, uColdTint, uWaveAmp, uFlowScale, uFlowSpeed, uGlintStr, uFoamStr, uWhitecapStr, uDetailStr;
      uniform float uObsCount, uRippleCount;
      uniform vec3 uWaterSkyCol;
      uniform sampler2D uFieldTex;
      uniform vec4 uFieldRect;
      uniform vec4 uObs[${MAX_OBS}];
      uniform vec4 uBridges[${MAX_BRIDGES}];
      uniform vec4 uCulvert;
      uniform vec4 uRipples[${MAX_RIPPLES}];
      uniform vec4 uDrainRect;
      uniform float uDrain01;
      uniform float uFloodMode;
      uniform vec4 uFloodWin;
      uniform float uFloodRecede;

      void nbAddWaveF(vec2 wp, float t, vec2 dir, float wl, float spd, float wt, float scale, inout float h, inout float dhx, inout float dhz) {
        float k = 6.2831853 / wl;
        float ph = dot(wp, dir) * k - t * spd * uFlowScale * k;
        float amp = wt * scale;
        h += sin(ph) * amp;
        float slope = cos(ph) * k * amp;
        dhx += dir.x * slope;
        dhz += dir.y * slope;
      }

      float nbHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.53);
        return fract(p.x * p.y);
      }
      float nbNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(nbHash(i), nbHash(i + vec2(1.0, 0.0)), u.x),
          mix(nbHash(i + vec2(0.0, 1.0)), nbHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float nbFbm(vec2 p) {
        float v = nbNoise(p) * 0.62;
        p = mat2(0.80, -0.60, 0.60, 0.80) * p * 2.04 + vec2(17.3, 9.7);
        v += nbNoise(p) * 0.38;
        return v;
      }
      float nbFlowFbm(vec2 wp, vec2 flowV, float t, float freq, float cycle, float stretch) {
        float p0 = fract(t * cycle);
        float p1 = fract(t * cycle + 0.5);
        float w = abs(2.0 * p0 - 1.0);
        vec2 uv0 = wp * freq - flowV * (p0 * stretch);
        vec2 uv1 = wp * freq - flowV * (p1 * stretch) + vec2(11.3, 5.7);
        return mix(nbFbm(uv0), nbFbm(uv1), w);
      }
      vec2 nbFlowGrad(vec2 wp, vec2 flowV, float t, float freq, float cycle, float stretch) {
        float p0 = fract(t * cycle);
        float p1 = fract(t * cycle + 0.5);
        float w = abs(2.0 * p0 - 1.0);
        float eps = 0.14;
        vec2 uv0 = wp * freq - flowV * (p0 * stretch);
        vec2 uv1 = wp * freq - flowV * (p1 * stretch) + vec2(11.3, 5.7);
        float c0 = nbFbm(uv0);
        vec2 g0 = vec2(nbFbm(uv0 + vec2(eps, 0.0)) - c0, nbFbm(uv0 + vec2(0.0, eps)) - c0) / eps;
        float c1 = nbFbm(uv1);
        vec2 g1 = vec2(nbFbm(uv1 + vec2(eps, 0.0)) - c1, nbFbm(uv1 + vec2(0.0, eps)) - c1) / eps;
        return mix(g0, g1, w);
      }
    ` + sh.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `{
      float t = uCraftTime;
      vec2 wp = vWPos.xz;

      // Dynamic flood window clipping (smooth curved chevron front & soft receding tail!)
      float floodAlpha = 1.0;
      float floodFrontFoam = 0.0;
      float floodTailFoam = 0.0;
      if (uFloodMode > 0.5) {
        float zStart = uFloodWin.x;
        float zEnd = uFloodWin.y;
        float frontZ = uFloodWin.z;
        float frontStr = uFloodWin.w;
        float centerLead = clamp(vShoreAttr / 1.4, 0.0, 1.0) * 0.36;
        float noisyEdge = (nbFbm(vec2(wp.x * 2.4, wp.y * 1.8 - t * 4.5)) - 0.5) * 0.24;
        float leadCut = zEnd + centerLead * frontStr + noisyEdge;
        float tailCut = zStart + noisyEdge * 0.7;
        if (wp.y > leadCut + 0.14 || wp.y < tailCut - 0.14) discard;
        float aLead = smoothstep(leadCut + 0.12, leadCut - 0.14, wp.y);
        float aTail = smoothstep(tailCut - 0.12, tailCut + 0.28, wp.y);
        floodAlpha = aLead * aTail;
        // Intense churning foaming bore wall riding the leading wave front!
        float distBehindFront = (frontZ + centerLead) - wp.y;
        if (frontStr > 0.01 && distBehindFront > -0.35 && distBehindFront < 2.6) {
          float boreBand = smoothstep(-0.30, 0.18, distBehindFront) * exp(-max(0.0, distBehindFront - 0.18) * 1.15);
          float boreTurb = nbFbm(vec2(wp.x * 3.8, (wp.y - t * 6.5) * 4.2));
          float boreFine = nbNoise(vec2(wp.x * 8.5, (wp.y - t * 9.0) * 9.0));
          floodFrontFoam = boreBand * smoothstep(0.18, 0.72, boreTurb * 0.65 + boreFine * 0.50 + 0.28) * frontStr;
        }
        // Receding foam line along trailing draining edge
        float distFromTail = wp.y - tailCut;
        if (uFloodRecede > 0.01 && distFromTail > -0.1 && distFromTail < 1.35) {
          float tBand = smoothstep(1.30, 0.08, distFromTail) * smoothstep(-0.08, 0.12, distFromTail);
          float tN = nbFbm(vec2(wp.x * 4.2, wp.y * 3.4 - t * 3.5));
          floodTailFoam = tBand * smoothstep(0.30, 0.76, tN) * 0.65;
        }
      }

      // 1) Sample continuous multi-segment water field texture (shoreDist, local flowDir, wall-drag speed)
      vec2 fuv = (wp - uFieldRect.xy) * uFieldRect.zw;
      vec4 fieldS = texture2D(uFieldTex, clamp(fuv, vec2(0.002), vec2(0.998)));
      float shoreDist = fieldS.r * 3.0;
      vec2 fDir = normalize((fieldS.gb * 2.0 - 1.0) + vec2(1e-5, 0.0));
      vec2 fPerp = vec2(-fDir.y, fDir.x);
      float chanProfile = max(0.38, fieldS.a);

      // Drainable sluice span ('wwww'): accelerating southward current + slender flow-aligned foam lines
      // along the two emerging stone edges & trailing southward downstream (ZERO camouflage patches, ZERO discard hole!)
      float drainFoam = 0.0;
      float drainWallRefl = 0.0;
      if (uDrain01 > 0.001) {
        float dDx = max(0.0, max(uDrainRect.x - wp.x, wp.x - uDrainRect.z));
        float inSpanX = 1.0 - smoothstep(0.0, 0.26, dDx);
        if (inSpanX > 0.005) {
          float dNorth = wp.y - uDrainRect.y; // 0 at upstream (north) stone edge
          float dSouth = wp.y - uDrainRect.w; // 0 at downstream (south) stone edge
          float surgeEnv = smoothstep(0.0, 0.14, uDrain01) * (1.0 - smoothstep(0.62, 0.98, uDrain01));
          float emergedEnv = smoothstep(0.35, 0.85, uDrain01);

          // 1) Accelerate current smoothly across the sluice and 3.6 m downstream (+Z)
          float surgeZone = inSpanX * smoothstep(-0.85, 0.15, dNorth) * smoothstep(3.6, 0.10, dSouth);
          chanProfile *= (1.0 + surgeEnv * surgeZone * 0.85);

          // 2) Anisotropic flow-elongated fine foam filaments (thin across X, stretched ~5.5x along downstream Z — same style as hj_broken_bridge!)
          float advFast = wp.y - t * (uFlowSpeed * 2.15);
          float warpX = (nbFbm(vec2(wp.x * 1.35, advFast * 0.40)) - 0.5) * 0.24;
          float edgeJitter = (nbFbm(vec2(wp.x * 2.4, advFast * 0.9)) - 0.5) * 0.18;
          float filA = nbFbm(vec2((wp.x + warpX) * 4.8, advFast * 0.72));
          float filB = nbFbm(vec2((wp.x - warpX * 0.65) * 8.6 + 3.7, (wp.y - t * uFlowSpeed * 2.65) * 1.32));
          float patchBreak = smoothstep(0.32, 0.76, nbFbm(vec2(wp.x * 0.85 + 2.3, advFast * 0.34)));
          float fineStreak = smoothstep(0.52, 0.84, filA * 0.56 + filB * 0.54) * (0.38 + 0.62 * patchBreak);
          // Secondary crisp shoreline-lace breakup along the stone rims (zero straight glowing bar!)
          float edgeLace = smoothstep(0.42, 0.82, filA * 0.58 + nbNoise(vec2((wp.x + warpX) * 6.8, (wp.y - t * uFlowSpeed * 1.7) * 2.4)) * 0.48);

          // 2a) Upstream brink foam (organic feathered lace hugging north stone edge z0)
          float northRim = exp(-pow((dNorth - 0.04 + edgeJitter) / 0.22, 2.0));
          float northSurgeFoam = northRim * (0.10 + 0.90 * edgeLace) * surgeEnv * 0.72;
          // 2b) Downstream spill rim & long feathery southward foam tail (trailing 3.0 m south from z1!)
          float southRim = exp(-pow((dSouth - 0.06 + edgeJitter) / 0.24, 2.0));
          float southTail = smoothstep(-0.16, 0.10, dSouth + edgeJitter * 0.5) * exp(-max(0.0, dSouth - 0.08) * 0.88);
          float southSurgeFoam = (southRim * (0.10 + 0.90 * edgeLace) * 0.76 + southTail * fineStreak * 0.62) * surgeEnv;
          // 2c) Early slender southward surface threads over the span while stone is still submerged (k < 0.48)
          float earlyOver = smoothstep(0.0, 0.12, uDrain01) * (1.0 - smoothstep(0.22, 0.46, uDrain01));
          float overSpan = smoothstep(-0.10, 0.18, dNorth) * smoothstep(0.10, -0.18, dSouth);
          float overThreads = overSpan * fineStreak * earlyOver * 0.46;
          // 2d) Permanent subtle stone-edge lapping foam hugging the emerged causeway masonry sides (north & south)
          float settleNorth = exp(-pow((dNorth + 0.05 + edgeJitter * 0.4) / 0.14, 2.0)) * smoothstep(0.08, -0.04, dNorth);
          float settleSouth = exp(-pow((dSouth - 0.05 + edgeJitter * 0.4) / 0.16, 2.0)) * smoothstep(-0.08, 0.04, dSouth);
          float settleFoam = max(settleNorth, settleSouth) * edgeLace * emergedEnv * 0.44;

          drainFoam = inSpanX * clamp(max(max(northSurgeFoam, southSurgeFoam), max(overThreads, settleFoam)), 0.0, 0.84);

          // 3) Subtle dark wet masonry reflection hugging the emerged stone causeway walls
          float reflN = smoothstep(-0.85, -0.02, dNorth) * smoothstep(0.08, -0.02, dNorth);
          float reflS = smoothstep(0.95, 0.02, dSouth) * smoothstep(-0.08, 0.02, dSouth);
          drainWallRefl = inSpanX * max(reflN, reflS) * emergedEnv * 0.72;
        }
      }

      // 1b) Per-pixel analytical waves blended orthogonally by fDir.x^2 / fDir.y^2 (zero seam around L-corners!)
      float isCanal = (uMixedKind > 0.5) ? clamp(vKindMix.x, 0.0, 1.0) : (step(0.5, uKind) * (1.0 - step(1.5, uKind)));
      // Sharpen pondMix across interior so enclosed courtyard ponds stay 100% pond right up to the bluestone coping
      float isPond = (uMixedKind > 0.5) ? smoothstep(0.18, 0.65, vKindMix.y) : step(1.5, uKind);
      float fKindAmp = (uMixedKind > 0.5) ? (mix(1.0, 0.72, isCanal) * mix(1.0, 0.34, isPond)) : 1.0;
      float fKindFlow = (uMixedKind > 0.5) ? (mix(1.0, 1.38, isCanal) * mix(1.0, 0.14, isPond)) : 1.0;
      float fKindFoam = (uMixedKind > 0.5) ? (mix(1.0, 0.92, isCanal) * mix(1.0, 0.28, isPond)) : 1.0;
      float fKindGlint = (uMixedKind > 0.5) ? mix(1.0, 0.72, isCanal) : 1.0;
      float fKindDetail = (uMixedKind > 0.5) ? mix(1.0, 0.45, isPond) : 1.0;

      float dampF = 0.42 + 0.58 * smoothstep(0.0, 1.10, shoreDist);
      float wNormF = (uTier > 1.5) ? 1.0 : (uTier > 0.5) ? 1.19 : 1.56;
      float wScaleF = uWaveAmp * fKindAmp * dampF * wNormF;
      float sx = fDir.x >= 0.0 ? 1.0 : -1.0;
      float sz = fDir.y >= 0.0 ? 1.0 : -1.0;
      float wx = fDir.x * fDir.x;
      float wz = fDir.y * fDir.y;
      float waveH = 0.0, dhx = 0.0, dhz = 0.0;
      if (wx > 0.005) {
        float hx = 0.0, dxx = 0.0, dxz = 0.0;
        nbAddWaveF(wp, t, vec2(sx * 0.96,  0.28), 3.10, 1.65, 0.36, wScaleF, hx, dxx, dxz);
        nbAddWaveF(wp, t, vec2(sx * 0.91, -0.41), 2.15, 1.45, 0.28, wScaleF, hx, dxx, dxz);
        if (uTier > 0.5) nbAddWaveF(wp, t, vec2(sx * 0.78,  0.62), 1.45, 1.25, 0.20, wScaleF, hx, dxx, dxz);
        if (uTier > 1.5) nbAddWaveF(wp, t, vec2(sx * 0.70, -0.71), 0.96, 1.12, 0.16, wScaleF, hx, dxx, dxz);
        waveH += hx * wx; dhx += dxx * wx; dhz += dxz * wx;
      }
      if (wz > 0.005) {
        float hz = 0.0, dzx = 0.0, dzz = 0.0;
        nbAddWaveF(wp, t, vec2( 0.28, sz * 0.96), 3.10, 1.65, 0.36, wScaleF, hz, dzx, dzz);
        nbAddWaveF(wp, t, vec2(-0.41, sz * 0.91), 2.15, 1.45, 0.28, wScaleF, hz, dzx, dzz);
        if (uTier > 0.5) nbAddWaveF(wp, t, vec2( 0.62, sz * 0.78), 1.45, 1.25, 0.20, wScaleF, hz, dzx, dzz);
        if (uTier > 1.5) nbAddWaveF(wp, t, vec2(-0.71, sz * 0.70), 0.96, 1.12, 0.16, wScaleF, hz, dzx, dzz);
        waveH += hz * wz; dhx += dzx * wz; dhz += dzz * wz;
      }
      // Steep bore front tilt in flood mode
      if (vBoreMask > 0.01) {
        dhz -= vBoreMask * 0.65;
      }
      float slopeBalance = (uTier > 1.5) ? 1.0 : (uTier > 0.5) ? 0.90 : 0.80;
      vec3 waveN = normalize(vec3(-dhx * slopeBalance, 1.0, -dhz * slopeBalance));

      // 2) Obstacle streamline deflection, bow froth, and downstream V-wakes (stepping stones, bridge pilings, waterwheel)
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
        float isPile = step(0.5, ob.w);
        float obsWeight = mix(0.52, 0.96, isPile);
        float along = dot(rel, fDir);
        float side = dot(rel, fPerp);
        float across = abs(side);
        float sgn = side >= 0.0 ? 1.0 : -1.0;
        float d2 = dot(rel, rel);
        float nearR = rad * 4.2;
        if (d2 < nearR * nearR) {
          float dist = sqrt(max(d2, 0.0001));
          float push = smoothstep(nearR, rad * 0.85, dist) * sgn;
          deflDir += fPerp * push * 0.54;
          streamWarp += fPerp * (-push * rad * 1.35);
          float bowPerturb = (nbFbm(wp * 4.2 - fDir * (t * uFlowSpeed * 1.4) + vec2(float(i) * 2.7, 1.3)) - 0.5) * 0.24;
          float bowArc = exp(-pow((dist - rad * 1.06 + bowPerturb) / (rad * 0.34 + 0.08), 2.0));
          float bowBreak = smoothstep(0.28, 0.78, nbFbm(wp * 6.2 - fDir * (t * uFlowSpeed * 1.8) + vec2(float(i) * 4.1, 3.7)));
          float upMask = smoothstep(rad * 0.42, -rad * 0.46, along);
          bowFoam = max(bowFoam, bowArc * upMask * (0.28 + 0.90 * bowBreak) * obsWeight);
          wakeSlope += (rel / dist) * bowArc * upMask * 0.26;
        }
        float wakeLen = mix(2.2, 4.4, isPile);
        if (along > -rad * 0.25 && along < wakeLen) {
          float prog = clamp(along / wakeLen, 0.0, 1.0);
          float armZ = rad * 0.66 + max(0.0, along) * mix(0.20, 0.26, isPile);
          float armW = 0.08 + prog * 0.22;
          float armWiggle = (nbFbm(vec2(along * 1.35 - t * uFlowSpeed * 1.2 + float(i) * 3.1, side * 2.2)) - 0.5) * (0.14 + prog * 0.38);
          float streakN = nbFbm(vec2(along * 2.4 - t * uFlowSpeed * 1.7, across * 5.0 + float(i) * 1.7));
          float streakBreak = smoothstep(0.32, 0.78, streakN);
          float vArm = exp(-pow((across - armZ + armWiggle) / armW, 2.0)) * pow(max(1.0 - prog, 0.0001), 1.15) * smoothstep(-rad * 0.15, rad * 0.38, along);
          float eddyN = nbFbm(vec2(along * 2.5 - t * uFlowSpeed * 1.45 + float(i) * 2.3, side * 3.6 + armWiggle * 1.8));
          float eddy = exp(-pow((across + armWiggle * 0.5) / (rad * 0.82 + 0.14), 2.0)) * smoothstep(rad * 3.5 + 0.9, 0.0, along) * smoothstep(-0.02, 0.22, along);
          wakeFoam = max(wakeFoam, (vArm * 0.90 * (0.18 + 0.94 * streakBreak) + eddy * 0.56 * (0.20 + 0.92 * smoothstep(0.32, 0.76, eddyN))) * obsWeight);
          wakeSlope += fPerp * (sgn * vArm * 0.22 * obsWeight);
          streamWarp += fPerp * (sgn * eddy * 0.20);
        }
      }
      deflDir = normalize(deflDir);
      vec2 flowVel = deflDir * (uFlowSpeed * fKindFlow * chanProfile);

      // Subtle organic current curl (tighter in straight stone canals so flow reads fast and purposeful)
      float curlAmt = mix(0.45, 0.24, isCanal) * mix(1.0, 0.35, isPond);
      vec2 curlBase = vec2(
        nbFbm(wp * 0.48 - flowVel * (t * 0.14) + vec2(3.1, 1.7)) - 0.5,
        nbFbm(wp * 0.48 - flowVel * (t * 0.14) + vec2(11.4, 7.9)) - 0.5
      );
      vec2 warpedWp = wp + streamWarp + curlBase * curlAmt;

      // 3) Dual-phase alternating flow-advected detail normals (works along ANY fDir & turns smoothly around L-corners!)
      vec2 g1 = nbFlowGrad(warpedWp, flowVel, t, 1.55, 0.46, 2.1);
      vec2 g2 = vec2(0.0);
      if (uTier > 1.5) {
        g2 = nbFlowGrad(warpedWp, flowVel * 1.18, t, 3.80, 0.66, 1.50) * 0.52;
      } else if (uTier > 0.5) {
        g2 = nbFlowGrad(warpedWp, flowVel * 1.12, t, 2.95, 0.60, 1.65) * 0.38;
      }
      vec2 detailN = (g1 * 0.18 + g2 * 0.16) * (uDetailStr * fKindDetail);

      // 4) Expanding splash/drop ring ripples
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
          ripGrad += rDir * (sin(diff * 14.0) * env * 0.40 * str);
          ripFoam = max(ripFoam, smoothstep(0.15, 0.85, cos(diff * 11.5)) * env * min(1.0, str) * 0.72);
        }
      }

      vec3 wn = normalize(vec3(
        waveN.x + detailN.x + wakeSlope.x + ripGrad.x,
        max(0.68, waveN.y),
        waveN.z + detailN.y + wakeSlope.y + ripGrad.y
      ));
      vec3 vDir = normalize(cameraPosition - vWPos);
      float ndv = clamp(dot(wn, vDir), 0.0, 1.0);
      float fres = 0.04 + 0.96 * pow(max(1.0 - ndv, 0.0001), 3.4);

      // 5) Preserve Three.js real shadows & warm lantern point lights!
      vec3 baseAlb = max(diffuseColor.rgb, vec3(0.035));
      vec3 lightRatio = outgoingLight / baseAlb;
      float shadowLum = clamp(dot(lightRatio, vec3(0.299, 0.587, 0.114)), 0.22, 1.18);
      // Warm lantern / firelight reflection extracted from Three.js point lights (especially vivid on night canals!)
      vec3 warmLight = max(outgoingLight - diffuseColor.rgb * 1.05, vec3(0.0)) * mix(0.22, 0.42, isCanal);

      // 6) Deep opaque canal/water body — deep dark invisible bottom; strictly darker than masonry banks!
      float dayK = clamp(uWaterDayK, 0.0, 1.0);
      vec3 nightDeep = mix(vec3(0.005, 0.014, 0.024), vec3(0.003, 0.009, 0.016), isCanal);
      vec3 duskDeep  = mix(vec3(0.010, 0.026, 0.034), vec3(0.008, 0.022, 0.030), isCanal);
      vec3 dayDeep   = mix(vec3(0.014, 0.044, 0.056), vec3(0.011, 0.036, 0.046), isCanal);
      // Cold winter snow locales (Xiapi): deeper icy slate-indigo core so snowy banks stay clearly brighter than water!
      if (uColdTint > 0.5) {
        dayDeep   = mix(vec3(0.007, 0.021, 0.032), vec3(0.005, 0.015, 0.024), max(isCanal, isPond * 0.85));
        duskDeep  = mix(vec3(0.005, 0.016, 0.026), vec3(0.004, 0.012, 0.020), max(isCanal, isPond * 0.85));
        nightDeep = mix(vec3(0.004, 0.012, 0.022), vec3(0.003, 0.008, 0.015), max(isCanal, isPond * 0.85));
      }
      vec3 deepCol   = (dayK < 0.45)
        ? mix(nightDeep, duskDeep, smoothstep(0.05, 0.45, dayK))
        : mix(duskDeep, dayDeep, smoothstep(0.45, 0.92, dayK));
      vec3 shallowCol = mix(deepCol * 2.15 + vec3(0.006, 0.012, 0.010), deepCol * 1.45, max(isCanal, isPond * 0.7));
      if (uColdTint > 0.5) {
        shallowCol = mix(deepCol * 1.65 + vec3(0.004, 0.009, 0.011), deepCol * 1.32, max(isCanal, isPond * 0.8));
      }

      float waveN01 = clamp(waveH * 10.5 + 0.5, 0.0, 1.0);
      float depthT = smoothstep(0.03, mix(0.65, 0.32, isCanal), shoreDist + waveH * 1.0);
      // Fast directional current ribbons advecting strictly along local fDir (turns smoothly around L-corners!)
      float flowRibbon = nbFlowFbm(warpedWp, flowVel * 1.15, t, 0.72, 0.36, 2.8) * 0.64
                       + nbFlowFbm(warpedWp, flowVel * 1.35, t, 1.85, 0.58, 2.2) * 0.36;
      float ribbonTone = 0.80 + 0.40 * smoothstep(0.26, 0.78, flowRibbon);
      vec3 bodyCol = mix(shallowCol, deepCol, depthT) * (0.82 + 0.34 * waveN01) * ribbonTone;
      float crestSub = smoothstep(0.010, 0.046, waveH) * (0.36 + 0.52 * dayK);
      bodyCol += vec3(0.010, 0.034, 0.040) * crestSub * shadowLum;
      bodyCol *= (0.42 + 0.62 * shadowLum);

      // 7) Sky reflection + dark stone wall & bridge underside reflections + culvert darkness
      vec3 rDir = reflect(-vDir, wn);
      float rElev = clamp(rDir.y, 0.0, 1.0);
      float duskBell = smoothstep(0.10, 0.42, dayK) * (1.0 - smoothstep(0.55, 0.92, dayK));
      vec3 skyHorizon = mix(
        mix(uWaterSkyCol * vec3(0.72, 0.82, 0.96), uWaterSkyCol * vec3(1.02, 1.00, 0.96), smoothstep(0.45, 0.92, dayK)),
        vec3(0.44, 0.30, 0.22),
        duskBell * 0.70
      );
      if (uColdTint > 0.5) {
        // Snowy overcast winter sky stays cool pale slate-white instead of autumn sunset orange
        skyHorizon = mix(uWaterSkyCol * vec3(0.76, 0.86, 0.96), uWaterSkyCol * vec3(0.92, 0.96, 1.00), smoothstep(0.25, 0.85, dayK));
      }
      vec3 skyZenith = uWaterSkyCol * vec3(0.32, 0.42, 0.56);
      vec3 envSky = mix(skyHorizon, skyZenith, pow(max(rElev, 0.0001), 0.58)) * (0.82 + 0.28 * waveN01);

      // Tall stone canal walls cast dark moody wall reflections near the channel edges;
      // enclosed winter courtyard ponds tighten bank-reflection reach so the center catches sky light while edges frame dark stone
      float wallReflReach = mix(mix(1.15, 0.95, isCanal), mix(1.15, 0.62, isPond), uColdTint);
      float wallReflMask = smoothstep(wallReflReach, 0.06, shoreDist + dot(wn.xz, fPerp) * 0.28) * mix(0.68, 0.85, isCanal);
      float bridgeRefl = 0.0;
      for (int i = 0; i < ${MAX_BRIDGES}; i++) {
        vec4 br = uBridges[i];
        if (br.x > 9000.0) continue;
        float bx = max(0.0, max(br.x - 0.15 - wp.x, wp.x - (br.y + 0.15)));
        float bz = max(0.0, max(br.z - 0.15 - wp.y, wp.y - (br.w + 0.15)));
        float bm = smoothstep(0.95, 0.04, length(vec2(bx, bz)));
        bridgeRefl = max(bridgeRefl, bm);
      }
      float bankReflMask = clamp(max(max(wallReflMask, bridgeRefl * 0.82), drainWallRefl), 0.0, 0.92);
      vec3 bankReflCol = (uColdTint > 0.5)
        ? vec3(0.008, 0.012, 0.017)
        : mix(vec3(0.008, 0.011, 0.015), vec3(0.026, 0.024, 0.020), duskBell);
      vec3 reflCol = mix(envSky, bankReflCol, bankReflMask);

      float grazingLift = smoothstep(0.62, 0.16, ndv);
      // Night canals & snowy winter rivers keep reflection restrained so water stays clearly darker than banks!
      float nightCap = mix(0.34, 0.52, dayK);
      if (uColdTint > 0.5) {
        // Still ponds show richer subtle sky + bank reflection; daytime snowy river stays deeper than snowy stone banks
        nightCap = mix(mix(0.24, 0.30, dayK), 0.42, isPond);
      }
      float reflAmt = clamp((fres * nightCap + grazingLift * mix(0.12, 0.09, uColdTint)) * (0.52 + 0.48 * shadowLum), 0.05, mix(mix(0.56, 0.44, isCanal), mix(0.32, 0.38, isPond), uColdTint));
      vec3 wCol = mix(bodyCol, reflCol, reflAmt);
      wCol = mix(wCol, wCol * 0.58 + bankReflCol * 0.30, bankReflMask * (0.38 + 0.24 * grazingLift));

      // Restrained moonlight / sunlight wave-crest sparkle (strictly glare-capped!)
      vec3 lDir = normalize(mix(vec3(-0.22, 0.58, -0.78), vec3(0.14, 0.66, -0.74), smoothstep(0.45, 0.90, dayK)));
      vec3 hDir = normalize(lDir + vDir);
      float ndh = max(dot(wn, hDir), 0.0);
      float glintNoise = nbFlowFbm(warpedWp, flowVel * 1.15, t, 4.4, 0.68, 1.35);
      float glintFine = nbNoise(wp * 7.2 - flowVel * (t * 2.4) + vec2(glintNoise * 2.0));
      float crestGate = 0.22 + 0.78 * smoothstep(-0.004, 0.028, waveH);
      float bankSuppress = 1.0 - bankReflMask * 0.84;
      float effGlint = uGlintStr * fKindGlint * mix(1.0, 0.58, uColdTint);
      float sheen = pow(max(ndh, 0.0001), 84.0) * 0.05 * shadowLum * bankSuppress;
      float sparkle = pow(max(ndh, 0.0001), 240.0) * smoothstep(0.50, 0.86, glintNoise * 0.58 + glintFine * 0.55) * crestGate * effGlint * (0.30 + 0.70 * shadowLum) * bankSuppress;
      float pinpoint = pow(max(ndh, 0.0001), 540.0) * smoothstep(0.58, 0.90, glintFine) * 0.78 * effGlint * shadowLum * bankSuppress;
      vec3 glintTint = (dayK < 0.25)
        ? vec3(0.68, 0.80, 0.96)
        : (dayK < 0.65)
          ? vec3(0.92, 0.70, 0.42)
          : vec3(0.95, 0.92, 0.82);
      if (uColdTint > 0.5) {
        // Snowy overcast weather: cool ice-white glint, much sparser and weaker (virtually no sun sparkle!)
        glintTint = vec3(0.76, 0.85, 0.94);
        sheen *= 0.22;
        sparkle *= smoothstep(0.66, 0.92, glintNoise * 0.58 + glintFine * 0.55) * 0.24;
        pinpoint *= smoothstep(0.74, 0.95, glintFine) * 0.18;
      }
      wCol += glintTint * (sheen * 0.45 + sparkle * 0.44 + pinpoint * 0.48);
      // Warm lantern reflections: on snowy cold rivers, keep strictly localized near each lantern (distance-attenuated),
      // while non-coldTint Batch 1 maps preserve exact original behavior!
      if (uColdTint > 0.5) {
        vec3 localLantern = vec3(0.0);
        #if NUM_POINT_LIGHTS > 0
          for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
            vec3 toL = pointLights[i].position + vViewPosition;
            float lDist = length(toL);
            float nearMask = exp(-lDist * lDist / 5.2) * smoothstep(4.2, 1.3, lDist);
            if (nearMask > 0.002) {
              vec3 lc = pointLights[i].color;
              float warmAmt = clamp((lc.r - lc.b * 0.60) * 1.4, 0.0, 1.0);
              float waveCatch = 0.35 + 0.55 * waveN01 + 0.22 * pow(max(ndh, 0.0001), 24.0);
              localLantern += lc * (nearMask * warmAmt * waveCatch * 0.085);
            }
          }
        #endif
        wCol += min(localLantern, vec3(0.18, 0.11, 0.05));
      } else {
        vec3 warmGlint = warmLight * (0.55 + 0.75 * waveN01 + 0.55 * pow(max(ndh, 0.0001), 28.0));
        wCol += warmGlint;
      }

      // Culvert arch mouth darkening + inward flow pull foam (e.g. ly_canal south stone arch culvert!)
      float culvFoam = 0.0;
      if (abs(uCulvert.w) > 0.5) {
        float cx = max(0.0, max(uCulvert.x - wp.x, wp.x - uCulvert.y));
        float distMouth = (uCulvert.z - wp.y) * uCulvert.w; // >0 approaching mouth, <0 inside dark tunnel
        if (cx < 0.5 && distMouth < 2.2) {
          float darkIn = smoothstep(0.95, -0.35, distMouth) * (1.0 - smoothstep(0.0, 0.45, cx));
          wCol *= mix(1.0, 0.16, darkIn);
          // Subtle swift-intake foam streak pulled into the arch throat
          float intake = smoothstep(1.85, 0.10, distMouth) * smoothstep(-0.20, 0.15, distMouth) * (1.0 - smoothstep(0.0, 0.35, cx));
          float inN = nbFlowFbm(wp, fDir * (uFlowSpeed * 1.4), t, 3.4, 0.70, 2.0);
          culvFoam = intake * smoothstep(0.42, 0.82, inN) * 0.42;
        }
      }

      // 8) Flow-following foam: crisp wall-hugging eddy foam, obstacle V-wakes, swift canal drift streaks, bore wall & drain churn
      float foamN = nbFlowFbm(warpedWp, flowVel, t, 2.65, 0.54, 2.2);
      float fineFoamN = nbFlowFbm(warpedWp, flowVel * 1.2, t, 5.4, 0.74, 1.7);

      // 8a) Bank-hugging foam (tighter against vertical stone canal walls than wide sloping riverbanks)
      float lapReach = mix(0.32, 0.24, isCanal) + waveH * 1.8;
      float shoreBand = smoothstep(lapReach, 0.015, shoreDist);
      float shoreEdge = 1.0 - shoreDist / max(lapReach, 0.06);
      float shoreFoam = shoreBand * smoothstep(0.30, 0.76, foamN * 0.62 + fineFoamN * 0.42 + shoreEdge * 0.42);

      // 8b) Obstacle V-wake & bow froth
      float obsFoamRaw = clamp(bowFoam + wakeFoam, 0.0, 1.0);
      float obsFoam = smoothstep(0.18, 0.76, obsFoamRaw * (0.32 + 0.94 * foamN) + fineFoamN * 0.32 * obsFoamRaw) * 0.86;

      // 8c) Swift mid-channel flow wisps (advecting visibly along local fDir — zero parallel artifacts!)
      float midMask = smoothstep(0.28, 0.85, shoreDist);
      float wispN = nbFlowFbm(warpedWp, flowVel * 1.22, t, 1.15, 0.44, 2.8);
      float wispFine = nbFlowFbm(warpedWp, flowVel * 1.40, t, 3.40, 0.72, 2.2);
      float flecks = smoothstep(0.64, 0.86, wispN * 0.58 + wispFine * 0.54) * midMask * mix(0.30, 0.42, isCanal) * (1.0 - isPond);

      // 8d) Flood wave bore crest foam & drain sluice flow filaments (same natural foamCol as broken bridge!)
      float baseFoam = (shoreFoam * 0.76 + obsFoam + flecks + culvFoam + ripFoam * 0.76) * (uFoamStr * fKindFoam);
      float totalFoam = clamp(baseFoam + floodFrontFoam * 0.92 + floodTailFoam * 0.62 + drainFoam * 0.86, 0.0, 0.92);

      vec3 foamCol = mix(vec3(0.24, 0.32, 0.40), vec3(0.66, 0.70, 0.72), smoothstep(0.05, 0.88, dayK)) * (0.38 + 0.62 * shadowLum);
      if (uColdTint > 0.5) {
        // Restrained cool ice-white foam in bright winter snow daylight so glare stays safely under over140 <= 5%
        foamCol *= mix(0.88, 0.72, dayK);
      }
      // Flood bore surge foam stays crisp aerated white-foam in daylight so the rushing wave wall pops unmistakably!
      vec3 boreFoamCol = mix(foamCol, vec3(0.84, 0.90, 0.93) * (0.48 + 0.52 * shadowLum), clamp(floodFrontFoam * 1.2, 0.0, 1.0));
      wCol = mix(wCol, boreFoamCol, totalFoam);

      // 8e) Dedicated still courtyard pond shading (isPond > 0.001):
      //     Cohesive dawn sky Fresnel reflection (brighter far/grazing, darker near/steep),
      //     smooth far bank wall & bluestone coping dark reflections, slow broad swells, and delicate snowdrop rings.
      //     Strictly gated on isPond so rivers & canals are 100% untouched.
      if (isPond > 0.001) {
        // Slow broad tier-independent swells (large wavelength, gentle liquid motion, zero high-frequency speckles)
        float ph1 = dot(wp, vec2(0.82, 0.57)) * 1.75 - t * 0.36;
        float ph2 = dot(wp, vec2(-0.54, 0.84)) * 1.30 - t * 0.27;
        float sw1 = sin(ph1);
        float sw2 = sin(ph2);
        float sw3 = nbFbm(wp * 0.46 + vec2(t * 0.04, -t * 0.03));
        float pondSwell = sw1 * 0.38 + sw2 * 0.34 + (sw3 - 0.5) * 0.56;
        vec2 swellGrad = vec2(
          cos(ph1) * 0.046 - cos(ph2) * 0.028,
          cos(ph1) * 0.032 + cos(ph2) * 0.042
        );
        // Very broad low-frequency organic normal perturbation
        vec2 bEps = vec2(0.32, 0.0);
        vec2 broadGrad = vec2(
          nbFbm((wp + bEps.xy) * 0.46 + vec2(t * 0.04, -t * 0.03)) - sw3,
          nbFbm((wp + bEps.yx) * 0.46 + vec2(t * 0.04, -t * 0.03)) - sw3
        ) * 0.22;

        // Occasional whisper-thin snowdrop concentric rings that expand and dissolve cleanly (no bright dots!)
        vec2 snowRingGrad = vec2(0.0);
        float snowRingVis = 0.0;
        if (uColdTint > 0.5) {
          float shoreGate = smoothstep(0.10, 0.48, shoreDist);
          for (int k = 0; k < 2; k++) {
            float fk = float(k);
            vec2 cellSz = (k == 0) ? vec2(2.85, 2.85) : vec2(3.45, 3.45);
            vec2 shift = (k == 0) ? vec2(0.0, 0.0) : vec2(1.43, 0.97);
            vec2 pCell = (wp + shift) / cellSz;
            vec2 cid = floor(pCell);
            vec2 cLocal = fract(pCell);
            float h0 = nbHash(cid + vec2(fk * 19.3, 7.1));
            float h1 = nbHash(cid + vec2(31.7, fk * 13.9 + 5.3));
            float period = 5.8 + h0 * 3.6;
            float age = mod(t + h1 * period, period);
            if (age < 1.85) {
              vec2 dropCtr = vec2(0.24 + h0 * 0.52, 0.24 + h1 * 0.52);
              vec2 relM = (cLocal - dropCtr) * cellSz;
              float distM = length(relM);
              float radM = 0.05 + age * 0.40;
              float dr = distM - radM;
              float env = exp(-dr * dr * 195.0) * smoothstep(0.0, 0.14, age) * smoothstep(1.85, 0.38, age) * shoreGate;
              if (env > 0.004) {
                vec2 rd = relM / max(distM, 0.02);
                snowRingGrad += rd * (sin(dr * 44.0) * env * 0.095);
                snowRingVis = max(snowRingVis, (0.5 + 0.5 * cos(dr * 44.0)) * env);
              }
            }
          }
        }

        vec3 pondN = normalize(vec3(
          swellGrad.x + broadGrad.x + snowRingGrad.x + ripGrad.x * 0.7,
          1.0,
          swellGrad.y + broadGrad.y + snowRingGrad.y + ripGrad.y * 0.7
        ));
        float pNdv = clamp(dot(pondN, vDir), 0.0, 1.0);
        vec3 pRDir = reflect(-vDir, pondN);
        float pRElev = clamp(pRDir.y, 0.0, 1.0);

        // Cohesive dawn sky reflection: pale cool cyan-white horizon fading smoothly to deep slate-indigo zenith
        // Calibrated in linear space for pond mean 55~80, std >= 18, p95 90~130, over140 <= 5%, over180 <= 1.5%
        vec3 pSkyHor = (uColdTint > 0.5)
          ? vec3(0.220, 0.320, 0.382)
          : mix(uWaterSkyCol * vec3(0.75, 0.86, 0.96), vec3(0.24, 0.30, 0.36), 0.30);
        vec3 pSkyZen = (uColdTint > 0.5)
          ? vec3(0.032, 0.068, 0.102)
          : uWaterSkyCol * vec3(0.24, 0.34, 0.46);
        vec3 pSkyCol = mix(pSkyHor, pSkyZen, pow(max(pRElev, 0.0001), 0.52)) * (0.80 + 0.32 * pondSwell);

        // Smooth whole-pond view-angle Fresnel tuned for both 45 deg game camera and closer oblique views
        float pViewGrad = smoothstep(0.83, 0.40, pNdv);
        float pFres = mix(0.08, 0.92, pow(pViewGrad, 1.08));

        // Smooth continuous far-bank wall & coping dark reflections along horizontal reflection ray (zero hard band!)
        vec2 rHoriz = normalize(pRDir.xz + vec2(1e-5, 0.0));
        vec2 wPert = pondN.xz * 1.65;
        vec2 uvR1 = clamp(((wp + rHoriz * 0.30 + wPert * 0.30) - uFieldRect.xy) * uFieldRect.zw, vec2(0.002), vec2(0.998));
        vec2 uvR2 = clamp(((wp + rHoriz * 0.68 + wPert * 0.55) - uFieldRect.xy) * uFieldRect.zw, vec2(0.002), vec2(0.998));
        vec2 uvR3 = clamp(((wp + rHoriz * 1.15 + wPert * 0.80) - uFieldRect.xy) * uFieldRect.zw, vec2(0.002), vec2(0.998));
        vec2 uvR4 = clamp(((wp + rHoriz * 1.72 + wPert * 1.05) - uFieldRect.xy) * uFieldRect.zw, vec2(0.002), vec2(0.998));
        float shR1 = texture2D(uFieldTex, uvR1).r * 3.0;
        float shR2 = texture2D(uFieldTex, uvR2).r * 3.0;
        float shR3 = texture2D(uFieldTex, uvR3).r * 3.0;
        float shR4 = texture2D(uFieldTex, uvR4).r * 3.0;
        float farWallRefl =
          smoothstep(0.42, 0.0, shR1) * 0.42 +
          smoothstep(0.52, 0.0, shR2) * 0.28 +
          smoothstep(0.62, 0.0, shR3) * 0.18 +
          smoothstep(0.72, 0.0, shR4) * 0.12;
        // Immediate dark coping rim shadow hugging all four bluestone edges (strongest right against the stone lip)
        float copingRefl = smoothstep(0.62, 0.02, shoreDist + pondSwell * 0.06) * 0.82;
        float pondWallMask = clamp(max(farWallRefl, copingRefl), 0.0, 0.94);

        // Deep cold still-pond interior body (darker than paving, deep indigo-teal near camera)
        vec3 pDeepCol = vec3(0.004, 0.013, 0.023);
        vec3 pShalCol = vec3(0.010, 0.022, 0.034);
        float pDepthT = smoothstep(0.02, 0.45, shoreDist);
        vec3 pBody = mix(pShalCol, pDeepCol, pDepthT) * (0.84 + 0.24 * pondSwell) * (0.58 + 0.44 * shadowLum);

        // Dark masonry & coping reflection silhouette with subtle liquid undulation
        float brickRipple = 0.88 + 0.12 * sin((wp.x * 2.0 + wp.y * 4.2) + pondSwell * 5.0);
        vec3 pWallCol = vec3(0.003, 0.007, 0.012) * brickRipple;
        vec3 pEnvRefl = mix(pSkyCol, pWallCol, pondWallMask);

        float pReflAmt = clamp(pFres * (0.76 + 0.24 * shadowLum), 0.08, 0.90);
        vec3 pCol = mix(pBody, pEnvRefl, pReflAmt);
        // Anchor far wall & coping reflections softly into the water near banks
        pCol = mix(pCol, pCol * 0.34 + pWallCol * 0.36, pondWallMask * (0.58 + 0.24 * pViewGrad));
        // Subtle delicate pale cyan catch on occasional snowdrop ripples (never harsh bright dots)
        pCol += pSkyHor * (snowRingVis * 0.11 * (1.0 - pondWallMask * 0.55));
        // Preserve splash ripples when actors/projectiles hit the pond
        pCol = mix(pCol, foamCol, clamp(ripFoam * 0.70, 0.0, 0.80));

        wCol = mix(wCol, pCol, isPond);
        totalFoam = mix(totalFoam, clamp(ripFoam * 0.70, 0.0, 0.80), isPond);
      }

      // Highlight compression shoulder (keeps glare well under over140 <= 5% / over180 <= 1.5%)
      float capVal = mix(mix(0.76, mix(0.54, 0.62, isPond), uColdTint), 0.86, clamp(floodFrontFoam, 0.0, 1.0));
      vec3 over = max(wCol - vec3(capVal), vec3(0.0));
      outgoingLight = min(wCol, vec3(capVal)) + over / (vec3(1.0) + over * 4.2);

      // Deep opaque canal water (unseen bottom! slightly higher opacity than sloped earth riverbank)
      float baseAlpha = mix(mix(0.62, 0.84, max(isCanal, isPond * 0.85)), 0.98, smoothstep(0.02, mix(0.65, 0.28, max(isCanal, isPond * 0.85)), shoreDist));
      float finalA = clamp(max(baseAlpha, totalFoam * 0.95), 0.58, 0.99) * floodAlpha;
      diffuseColor.a = finalA;
    }
    #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'natural_water_body_v2';

  const geo = buildMultiSegmentGeometry(
    input.segments,
    field,
    input.bounds,
    input.waterY,
    input.kind,
    isMixed,
    input.innerStep ?? 0.22,
    input.floodMode ? 0.02 : 0.10,
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, curLevel, 0);
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  mesh.frustumCulled = !input.floodMode;
  mesh.name = input.name ?? (input.kind === 'canal' ? 'naturalCanalSurface' : 'naturalWaterBodySurface');
  mesh.userData.waterKind = 'naturalWaterBody';

  const applyPreset = (id: NaturalWaterPreset) => {
    curPreset = id;
    const p = NATURAL_PRESETS[id];
    uWaveAmp.value = p.halfAmp * kindAmpMul;
    uFlowSpeed.value = input.flowSpeed * p.flowScale;
    uFlowScale.value = p.flowScale * kindFlowMul;
    uGlintStr.value = p.glintStr * kindGlintMul;
    uFoamStr.value = p.foamStr * kindFoamMul;
    uWhitecapStr.value = p.whitecapStr;
    uDetailStr.value = p.detailStr * kindDetailMul;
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

  const primaryFlow = input.primaryFlow ?? input.segments[0]?.flowDir ?? [1, 0];

  const handle: NaturalWaterBodyHandle = {
    mesh,
    kind: input.kind,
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
    flowAt(x: number, z: number): [number, number] {
      const s = sampleWaterField(field.rgba, fieldW, fieldH, field.rect, x, z);
      return [s.fx, s.fz];
    },
    setDrain(rect: { x0: number; x1: number; z0: number; z1: number }, drain01: number) {
      uDrainRect.value.set(rect.x0, rect.z0, rect.x1, rect.z1);
      uDrain01.value = Math.max(0, Math.min(1, drain01));
    },
    setLevel(y: number) {
      curLevel = y;
      mesh.position.y = y;
    },
    setFloodState(opts) {
      mesh.visible = opts.visible;
      if (opts.surfaceY != null) {
        curLevel = opts.surfaceY;
        mesh.position.y = opts.surfaceY;
      }
      uFloodWin.value.set(opts.zStart, opts.zEnd, opts.waveFrontZ, opts.waveFrontStr);
      uFloodRecede.value = opts.recedeFrac ?? 0;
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
        obstacles: input.obstacles.map(o => ({ x: +o.x.toFixed(2), z: +o.z.toFixed(2), radius: +o.radius.toFixed(2), kind: o.kind })),
        flowDir: [primaryFlow[0], primaryFlow[1]],
        flowSpeed: +(input.flowSpeed * p.flowScale).toFixed(2),
        level: curLevel,
        kind: input.kind,
      };
    },
    dispose() {
      registerExtraWaterHandle(handle, false);
      ripples.clear();
      geo.dispose();
      mat.dispose();
      fieldTex.dispose();
    },
  };

  mesh.userData.disposeNaturalWater = () => handle.dispose();
  registerExtraWaterHandle(handle, true);
  syncTier();
  return handle;
}
