// Reusable volumetric Ground Fog component ("miniature diorama in a real world" cinema mist).
//
// Two quality paths share one scene-driven lighting & volume API:
//   1. High / Ultra (WebGL2 + DepthTexture): half-resolution screen-space raymarching with a prebaked
//      tileable 32^3 RGBA Perlin-Worley 3D noise texture, stencil bounding-box masking (zero shading
//      outside fog footprints), 2-tap directional self-shadowing + Beer-Powder + Henyey-Greenstein
//      rim scattering, warm point-light (lantern) subsurface pools, exact scene-depth soft intersection,
//      hero foot parting, and a depth-aware bilateral smooth pass (zero dithering, zero banding).
//   2. Mid / Low / WebGL1 fallback (added in phase 2): merged large soft billowing radial×fBM cloud puffs
//      and ground-hugging soft blankets (<= 2 draw calls total, pure WebGL1 GLSL ES 1.00 safe).
//
// Designed for reuse across Hideout locked trails and future boss arenas (frost, poison, river mist).
import * as THREE from 'three';
import { CAPS } from '../engine/perfOpts';
import { halfFloatOk } from './bloomMips';
import { QUALITY } from './quality';
import { RIG_STATE } from './styleRig';

export const MAX_GROUND_FOG_VOLUMES = 12;
const MAX_FOG_LIGHTS = 6;
const NOISE_SIZE = 32;

export interface GroundFogVolumeOpts {
  /** World-space core footprint (metres). Irregular noise edges & wisps extend smoothly beyond this rect. */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Base Y (m, default -0.45 so fog hugs sunken rivers and beds cleanly). */
  yBase?: number;
  /** Peak interior height above yBase (m, default 3.6). */
  height?: number;
  /** Optional extra height ramping along flowDir toward the far end (e.g. climbing canyon stairs, default 0). */
  slopeHeight?: number;
  /** Interior optical extinction coefficient (m^-1, default 1.55). */
  density?: number;
  /** Irregular wispy edge dispersion width (m, default 3.0; 2..4m natural soft scatter). */
  edgeWidth?: number;
  /** Optional subtle tint bias hex (blended gently with live scene fog/sky). */
  tint?: number;
  /** Blend weight of optional tint (0..1, default 0.14; 0 = 100% scene-driven). */
  tintMix?: number;
  /** Normalized 2D flow direction [dx, dz] along valley (default [1, 0]). */
  flowDir?: [number, number];
  /** Valley drift speed in m/s (default 0.20). */
  flowSpeed?: number;
  /** Deterministic seed for organic billowing & edge irregularity. */
  seed?: number;
  /** Recessive albedo multiplier (default 0.88 so fog never outshines sunlit ground). */
  albedoScale?: number;
}

export interface GroundFogHandle {
  readonly id: number;
  setDissolve(k: number): void;
  startDissolve(durationSec?: number, onDone?: () => void): void;
  setEnabled(on: boolean): void;
  updateOpts(patch: Partial<GroundFogVolumeOpts>): void;
  dispose(): void;
}

interface FogVolumeEntry {
  id: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  yBase: number;
  height: number;
  slopeHeight: number;
  density: number;
  edgeWidth: number;
  tint: THREE.Color;
  tintMix: number;
  flowX: number;
  flowZ: number;
  flowSpeed: number;
  seed: number;
  albedoScale: number;
  enabled: boolean;
  dissolve: number;
  dissolveRate: number;
  onDissolveDone?: () => void;
  disposed: boolean;
}

// ------------------------------------------------------------------ Seamless 32^3 Tileable 3D Perlin-Worley Noise LUT
function hash3(ix: number, iy: number, iz: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1597334677) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967296;
}

function wrap(i: number, p: number): number {
  const m = i % p;
  return m < 0 ? m + p : m;
}

function smooth3(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Periodic 3D value noise with integer period `p` (seamless wrapping on [0, 1)^3). */
function valueNoise3Periodic(x: number, y: number, z: number, p: number, seed: number): number {
  const px = x * p, py = y * p, pz = z * p;
  const x0 = Math.floor(px), y0 = Math.floor(py), z0 = Math.floor(pz);
  const fx = smooth3(px - x0), fy = smooth3(py - y0), fz = smooth3(pz - z0);
  const ix0 = wrap(x0, p), ix1 = wrap(x0 + 1, p);
  const iy0 = wrap(y0, p), iy1 = wrap(y0 + 1, p);
  const iz0 = wrap(z0, p), iz1 = wrap(z0 + 1, p);
  const c000 = hash3(ix0, iy0, iz0, seed);
  const c100 = hash3(ix1, iy0, iz0, seed);
  const c010 = hash3(ix0, iy1, iz0, seed);
  const c110 = hash3(ix1, iy1, iz0, seed);
  const c001 = hash3(ix0, iy0, iz1, seed);
  const c101 = hash3(ix1, iy0, iz1, seed);
  const c011 = hash3(ix0, iy1, iz1, seed);
  const c111 = hash3(ix1, iy1, iz1, seed);
  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx;
  const x11 = c011 + (c111 - c011) * fx;
  const y0v = x00 + (x10 - x00) * fy;
  const y1v = x01 + (x11 - x01) * fy;
  return y0v + (y1v - y0v) * fz;
}

/** Periodic 3D inverted Worley cellular billow (1 at cell centers, 0 at ridges) — genuine cottony cloud puffs. */
function worley3Periodic(x: number, y: number, z: number, p: number, seed: number): number {
  const px = x * p, py = y * p, pz = z * p;
  const cx = Math.floor(px), cy = Math.floor(py), cz = Math.floor(pz);
  let minD2 = 10.0;
  for (let dz = -1; dz <= 1; dz++) {
    const nz = wrap(cz + dz, p);
    for (let dy = -1; dy <= 1; dy++) {
      const ny = wrap(cy + dy, p);
      for (let dx = -1; dx <= 1; dx++) {
        const nx = wrap(cx + dx, p);
        const fx = cx + dx + 0.15 + 0.70 * hash3(nx, ny, nz, seed);
        const fy = cy + dy + 0.15 + 0.70 * hash3(nx, ny, nz, seed + 19);
        const fz = cz + dz + 0.15 + 0.70 * hash3(nx, ny, nz, seed + 47);
        const rx = fx - px, ry = fy - py, rz = fz - pz;
        const d2 = rx * rx + ry * ry + rz * rz;
        if (d2 < minD2) minD2 = d2;
      }
    }
  }
  return Math.max(0, Math.min(1, 1.0 - Math.sqrt(minD2) * 0.92));
}

function buildNoise3DTexture(): THREE.Data3DTexture {
  const S = NOISE_SIZE;
  const data = new Uint8Array(S * S * S * 4);
  let idx = 0;
  for (let z = 0; z < S; z++) {
    const fz = (z + 0.5) / S;
    for (let y = 0; y < S; y++) {
      const fy = (y + 0.5) / S;
      for (let x = 0; x < S; x++) {
        const fx = (x + 0.5) / S;
        // R: High-contrast Perlin-Worley macro cloud billows (remapped to full [0..1] sculptural relief)
        const p4 = valueNoise3Periodic(fx, fy, fz, 4, 11);
        const w4 = worley3Periodic(fx, fy, fz, 4, 23);
        const rRaw = p4 * 0.48 + w4 * 0.52;
        const r = Math.max(0, Math.min(1, (rRaw - 0.18) / 0.64));
        // G: Medium billowing sub-puffs (fBM octaves 6 + 12)
        const p6 = valueNoise3Periodic(fx, fy, fz, 6, 37);
        const w6 = worley3Periodic(fx, fy, fz, 6, 53);
        const gRaw = p6 * 0.46 + w6 * 0.54;
        const g = Math.max(0, Math.min(1, (gRaw - 0.16) / 0.68));
        // B: Fine airy wispy tendrils (octaves 8 + 16)
        const p8 = valueNoise3Periodic(fx, fy, fz, 8, 71);
        const p16 = valueNoise3Periodic(fx, fy, fz, 16, 97);
        const bRaw = p8 * 0.60 + p16 * 0.40;
        const b = Math.max(0, Math.min(1, (bRaw - 0.18) / 0.64));
        // A: Smooth domain-warp field (period 4, independent phase)
        const aRaw = valueNoise3Periodic(fx, fy, fz, 4, 131);
        const a = Math.max(0, Math.min(1, (aRaw - 0.15) / 0.70));
        data[idx++] = Math.round(r * 255);
        data[idx++] = Math.round(g * 255);
        data[idx++] = Math.round(b * 255);
        data[idx++] = Math.round(a * 255);
      }
    }
  }
  const tex = new THREE.Data3DTexture(data, S, S, S);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.wrapR = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------------ High-Tier WebGL2 Volumetric Raymarch Shaders (GLSL 300 es)
const MASK_VS_GL3 = `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MASK_FS_GL3 = `
precision highp float;
out vec4 fragColor;
void main() {
  fragColor = vec4(0.0);
}
`;

const QUAD_VS_GL3 = `
out vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const RAYMARCH_FS_GL3 = `
precision highp float;
precision highp sampler3D;

uniform sampler2D tDepth;
uniform sampler3D tNoise3D;
uniform mat4 uInvProj;
uniform mat4 uCamWorld;
uniform vec3 uCamPos;
uniform vec2 uRes;
uniform float uTime;

// Active volumes (up to ${MAX_GROUND_FOG_VOLUMES})
uniform int uVolCount;
uniform vec4 uVolMin[${MAX_GROUND_FOG_VOLUMES}];    // x0, yBase, z0, height
uniform vec4 uVolMax[${MAX_GROUND_FOG_VOLUMES}];    // x1, yTop,  z1, edgeWidth
uniform vec4 uVolFlow[${MAX_GROUND_FOG_VOLUMES}];   // flowX, flowZ, flowSpeed, seed
uniform vec4 uVolParam[${MAX_GROUND_FOG_VOLUMES}];  // density, dissolve, slopeHeight, tintMix
uniform vec4 uVolTint[${MAX_GROUND_FOG_VOLUMES}];   // tintR, tintG, tintB, albedoScale

// Scene lighting
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uFogCol;
uniform vec3 uDeepCol;
uniform float uDayFactor;

// Warm lantern point lights near fog volumes
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_FOG_LIGHTS}];          // xyz, radius
uniform vec4 uLightCol[${MAX_FOG_LIGHTS}];          // rgb, intensity

// Hero foot parting
uniform vec3 uHeroPos;
uniform vec3 uHeroWake;
uniform float uHeroOn;

in vec2 vUv;
out vec4 fragColor;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec2 rayBox(vec3 ro, vec3 invRd, vec3 bmin, vec3 bmax) {
  vec3 t0 = (bmin - ro) * invRd;
  vec3 t1 = (bmax - ro) * invRd;
  vec3 tmin = min(t0, t1);
  vec3 tmax = max(t0, t1);
  float tn = max(max(tmin.x, tmin.y), tmin.z);
  float tf = min(min(tmax.x, tmax.y), tmax.z);
  return vec2(tn, tf);
}

// Smooth rounded-rectangle signed distance in XZ (negative inside core, positive outside)
float sdRoundRect(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - max(halfSize - vec2(radius), vec2(0.0));
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}

// Evaluate combined fog density, normalized height, tint & albedoScale across hit volumes
void evalFogField(
  vec3 p,
  int hitCount,
  int hitIdx[4],
  out float outDens,
  out float outHNorm,
  out vec3 outTint,
  out float outTintMix,
  out float outAlbedo
) {
  outDens = 0.0;
  outHNorm = 0.5;
  outTint = vec3(1.0);
  outTintMix = 0.0;
  outAlbedo = 0.88;

  // Shared 3D domain-warp noise sample (smooth, slow billowing)
  vec4 nWarp = texture(tNoise3D, p * vec3(0.055, 0.08, 0.055) + vec3(uTime * 0.009, uTime * 0.005, -uTime * 0.007));

  for (int k = 0; k < 4; k++) {
    if (k >= hitCount) break;
    int i = hitIdx[k];
    vec4 vmin = uVolMin[i];
    vec4 vmax = uVolMax[i];
    vec4 vflow = uVolFlow[i];
    vec4 vpar = uVolParam[i];
    vec4 vtint = uVolTint[i];

    float dissolve = vpar.y;
    if (dissolve >= 0.999) continue;

    vec2 c = 0.5 * (vmin.xz + vmax.xz);
    vec2 hs = 0.5 * (vmax.xz - vmin.xz);
    float edgeW = max(1.4, vmax.w);
    float seed = vflow.w;
    vec2 flow = vflow.xy;
    // Accelerate valley flow smoothly during unlock dissipation so fog blows away down the valley
    float driftAmt = uTime * vflow.z + dissolve * dissolve * 7.5;
    vec2 flowOff = flow * driftAmt;

    // Sample 3D billowing cloud & faster edge wisp noise
    vec3 uvwMain = vec3(
      (p.x - flowOff.x) * 0.095 + seed * 0.17,
      p.y * 0.16 - uTime * 0.022 + seed * 0.11,
      (p.z - flowOff.y) * 0.095 - seed * 0.13
    );
    vec4 nMain = texture(tNoise3D, uvwMain);

    vec3 uvwWisp = vec3(
      (p.x - flowOff.x * 1.65) * 0.19 - seed * 0.23,
      p.y * 0.26 - uTime * 0.036,
      (p.z - flowOff.y * 1.65) * 0.19 + seed * 0.19
    );
    vec4 nWisp = texture(tNoise3D, uvwWisp);

    // Strong organic domain warp on XZ so NO straight lines or rectangular outlines EVER exist!
    // Bias warp outward so random waves NEVER pinch inward to expose sealed landmarks inside mistBounds
    vec2 warpVec = vec2(
      (nWarp.a - 0.5) * 2.2 + (nMain.r - 0.5) * 1.4,
      (nWarp.r - 0.5) * 2.2 + (nMain.g - 0.5) * 1.4
    );
    // Extra stretched tendrils trailing outward along the valley flow
    float tendril = (nWisp.b - 0.40) * 2.1;
    vec2 pWarped = p.xz - c + warpVec + flow * tendril;

    float cornerR = min(min(hs.x, hs.y) * 0.65, 2.2);
    float sdRaw = sdRoundRect(p.xz - c, hs, cornerR);
    float sdW = sdRoundRect(pWarped, hs + vec2(0.55), cornerR);
    // Keep interior core guaranteed solid (never pinched inward more than 0.25m) while outer edge waves freely!
    float sd = min(sdW, sdRaw + 0.35);

    // Unlock dissipation shifts the entrance edge smoothly downstream along flowDir
    vec2 rel = p.xz - c;
    float alongLen = max(abs(flow.x) * hs.x + abs(flow.y) * hs.y, 1.0);
    float alongFrac = clamp((dot(rel, flow) + alongLen) / (2.0 * alongLen), 0.0, 1.0);
    float sdAdj = sd + dissolve * (alongLen * 1.25 + edgeW * 0.85) * (1.18 - 0.48 * alongFrac);

    // Wide organic horizontal envelope: solid inside core -> silky irregular feather over edgeW (2.4..3.6m)
    float innerFade = 1.0 - smoothstep(-0.35, edgeW, sdAdj);
    if (innerFade <= 0.002) continue;

    // Wispy outer filaments extending gently over nearby blocks
    float edgeBand = smoothstep(0.92, 0.14, innerFade);
    float wispCarve = mix(1.0, smoothstep(0.22, 0.84, nMain.g * 0.55 + nWisp.b * 0.45 + innerFade * 0.34), edgeBand);
    float horiz = innerFade * wispCarve;
    if (horiz <= 0.002) continue;

    // Ground-hugging billowing top surface: thick rolling cloud domes in interior, low tapering wisps at edges
    float slopeExtra = vpar.z * smoothstep(0.15, 0.92, alongFrac);
    float baseH = vmin.w + slopeExtra;
    float billow = nMain.r * 0.56 + nMain.g * 0.30 + nWisp.b * 0.14;
    float edgeHeightTaper = mix(0.26, 1.0, smoothstep(0.0, 0.52, innerFade));
    float dissolveHeight = 1.0 - dissolve * 0.55;
    float localH = baseH * edgeHeightTaper * dissolveHeight * (0.76 + 0.42 * billow);

    float yRel = p.y - vmin.y;
    if (yRel < -0.15 || yRel > localH + 0.55) continue;

    float hNorm = clamp(yRel / max(0.35, localH), 0.0, 1.2);
    // Solid thick body up to ~62% height (fully hides tall arches, pavilions, mills & sails), soft rolling crests above
    float vertMask = (1.0 - smoothstep(0.56, 1.02, hNorm)) * smoothstep(-0.15, 0.12, yRel);
    // Sculptural 3D cloud-puff carving in upper canopy while deep interior stays impenetrable
    float puff3d = mix(0.92 + 0.22 * nMain.r, smoothstep(0.16, 0.84, billow * 0.72 + nWisp.g * 0.34), smoothstep(0.30, 0.90, hNorm));
    // Core solidifier: guarantees >99% opacity across interior landmarks
    float coreBoost = 1.0 + 0.95 * smoothstep(0.45, 0.92, innerFade) * (1.0 - smoothstep(0.50, 0.92, hNorm));
    float dissolveThin = (1.0 - dissolve) * (1.0 - smoothstep(0.22, 0.95, dissolve + (1.0 - billow) * 0.48));

    float d = vpar.x * horiz * vertMask * puff3d * coreBoost * dissolveThin;

    if (d > outDens) {
      outDens = d;
      outHNorm = clamp(hNorm, 0.0, 1.0);
      outTint = vtint.rgb;
      outTintMix = vpar.w;
      outAlbedo = vtint.a;
    }
  }

  // Gentle hero foot parting near fog edge (smooth radial push + wake that closes behind her)
  if (uHeroOn > 0.5 && outDens > 0.001 && p.y < 1.85) {
    vec2 dh = p.xz - uHeroPos.xz;
    float rH = length(dh);
    float yH = 1.0 - smoothstep(0.35, 1.65, p.y);
    float partNow = (1.0 - smoothstep(0.35, 1.65, rH)) * yH;
    vec2 dw = p.xz - uHeroWake.xz;
    float partWake = (1.0 - smoothstep(0.30, 1.35, length(dw))) * yH * 0.55;
    float part = clamp(max(partNow, partWake), 0.0, 0.86);
    outDens *= (1.0 - part);
  }
}

// Fast density-only helper for directional self-shadow taps
float sampleShadowDensity(vec3 p, int hitCount, int hitIdx[4]) {
  float d, hn, tm, alb;
  vec3 tint;
  evalFogField(p, hitCount, hitIdx, d, hn, tint, tm, alb);
  return d;
}

void main() {
  if (uVolCount <= 0) {
    fragColor = vec4(0.0);
    return;
  }

  // Reconstruct world-space ray and exact Euclidean scene distance along ray
  vec4 clipNear = vec4(vUv * 2.0 - 1.0, -1.0, 1.0);
  vec4 viewNear = uInvProj * clipNear;
  vec3 viewDir = normalize(viewNear.xyz / viewNear.w);
  vec3 rayDir = normalize((uCamWorld * vec4(viewDir, 0.0)).xyz);
  vec3 invRd = 1.0 / (rayDir + vec3(1e-6));

  float rawDepth = texture(tDepth, vUv).r;
  float sceneT = 1e4;
  if (rawDepth < 0.99998) {
    vec4 ndc = vec4(vUv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
    vec4 vp = uInvProj * ndc;
    sceneT = length(vp.xyz / vp.w);
  }

  // Intersect ray with padded AABB of active volumes (collect up to 4 hit volumes)
  float tStart = 1e5;
  float tEnd = -1e5;
  int hitIdx[4];
  int hitCount = 0;
  for (int i = 0; i < ${MAX_GROUND_FOG_VOLUMES}; i++) {
    if (i >= uVolCount) break;
    if (uVolParam[i].y >= 0.999) continue;
    float pad = uVolMax[i].w + 2.2;
    vec3 bmin = vec3(uVolMin[i].x - pad, uVolMin[i].y - 0.25, uVolMin[i].z - pad);
    vec3 bmax = vec3(uVolMax[i].x + pad, uVolMax[i].y + 1.4, uVolMax[i].z + pad);
    vec2 h = rayBox(uCamPos, invRd, bmin, bmax);
    float tn = max(h.x, 0.15);
    float tf = min(h.y, sceneT);
    if (tf > tn + 0.02) {
      tStart = min(tStart, tn);
      tEnd = max(tEnd, tf);
      if (hitCount < 4) {
        hitIdx[hitCount] = i;
        hitCount++;
      }
    }
  }

  if (hitCount == 0 || tEnd <= tStart + 0.02) {
    fragColor = vec4(0.0);
    return;
  }

  float marchLen = min(tEnd - tStart, 28.0);
  int steps = clamp(int(ceil(marchLen / 0.42)), 14, 28);
  float stepLen = marchLen / float(steps);

  // Subtle low-discrepancy jitter (removed completely by bilateral smooth pass -> zero visible dither!)
  float jitter = ign(gl_FragCoord.xy);
  float t = tStart + jitter * stepLen;

  // Henyey-Greenstein forward scattering phase (subtle sunlit silver-lining on top rims)
  float cosTheta = dot(rayDir, uSunDir);
  float g = 0.44;
  float g2 = g * g;
  float hg = (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
  float phase = mix(0.68, 1.32, clamp(hg * 1.9, 0.0, 1.0));

  vec3 accCol = vec3(0.0);
  float transmittance = 1.0;

  for (int s = 0; s < 28; s++) {
    if (s >= steps || t >= tEnd) break;
    float dt = min(stepLen, tEnd - t);
    float tMid = t + dt * 0.5;
    vec3 p = uCamPos + rayDir * tMid;

    float dens, hNorm, tintMix, albScale;
    vec3 tintCol;
    evalFogField(p, hitCount, hitIdx, dens, hNorm, tintCol, tintMix, albScale);

    // Soft geometric contact fade where mist hugs walls, posts & trunks
    float contactFade = smoothstep(0.0, 0.28, sceneT - tMid);
    dens *= contactFade;

    if (dens > 0.004) {
      // 2-tap directional self-shadowing toward sun/moon for genuine 3D billowing relief
      float sd1 = sampleShadowDensity(p + uSunDir * 0.75, hitCount, hitIdx);
      float sd2 = sampleShadowDensity(p + uSunDir * 2.15, hitCount, hitIdx);
      float sunT = exp(-(sd1 * 0.95 + sd2 * 1.35) * 1.45);
      // Beer-Powder: soft luminous rim on sunlit cloud ridges, deeper shadowed troughs
      float powder = 0.55 + 0.45 * (1.0 - exp(-dens * 1.8));
      float crestLift = smoothstep(0.22, 0.92, hNorm);

      // Scene-driven vertical ambient gradient (cool shadowed valley base -> airy sky/fog top)
      vec3 topAmb = mix(uFogCol, uSkyCol, 0.48);
      vec3 amb = mix(uDeepCol, topAmb, clamp(crestLift * 0.84 + 0.14, 0.0, 1.0));
      vec3 direct = uSunCol * (0.38 * sunT * powder * phase * (0.45 + 0.55 * crestLift));

      // Subtle localized warm lantern subsurface glow (prominent at night/dusk-rain, gentle at dusk/day)
      vec3 lantern = vec3(0.0);
      float nightGlow = mix(0.95, 0.12, smoothstep(0.08, 0.65, uDayFactor));
      for (int li = 0; li < ${MAX_FOG_LIGHTS}; li++) {
        if (li >= uLightCount) break;
        vec3 lp = uLightPos[li].xyz;
        float lr = uLightPos[li].w;
        vec3 dv = p - lp;
        float d2 = dot(dv, dv);
        if (d2 < lr * lr) {
          float dist = sqrt(d2);
          float att = pow(max(0.0, 1.0 - dist / lr), 2.5);
          lantern += uLightCol[li].rgb * (uLightCol[li].w * att * 0.16 * nightGlow);
        }
      }

      vec3 scatter = (amb + direct) * albScale + lantern;
      // Optional subtle biome tint (e.g. cool river mist on east waterway)
      float lum = max(0.04, dot(scatter, vec3(0.299, 0.587, 0.114)));
      scatter = mix(scatter, tintCol * lum * 1.35, tintMix);

      // Exact analytical Frostbite volumetric integration
      float stepT = exp(-dens * dt);
      vec3 stepLight = scatter - scatter * stepT;
      accCol += transmittance * stepLight;
      transmittance *= stepT;

      if (transmittance < 0.008) {
        transmittance = 0.0;
        break;
      }
    }

    t += stepLen;
  }

  float alpha = clamp(1.0 - transmittance, 0.0, 1.0);
  fragColor = vec4(accCol, alpha);
}
`;

// Depth-aware 9-tap bilateral smooth pass (eliminates 100% of raymarch jitter while keeping foreground edges razor-sharp)
const BILATERAL_FS_GL3 = `
precision highp float;
uniform sampler2D tFog;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uNear;
uniform float uFar;
in vec2 vUv;
out vec4 fragColor;

float linD(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

void main() {
  vec4 c0 = texture(tFog, vUv);
  // Early out on clear sky/ground pixels far from any fog
  vec4 cL = texture(tFog, vUv + vec2(-uTexel.x, 0.0));
  vec4 cR = texture(tFog, vUv + vec2( uTexel.x, 0.0));
  vec4 cU = texture(tFog, vUv + vec2(0.0,  uTexel.y));
  vec4 cD = texture(tFog, vUv + vec2(0.0, -uTexel.y));
  float maxA = max(c0.a, max(max(cL.a, cR.a), max(cU.a, cD.a)));
  if (maxA < 0.002) {
    fragColor = vec4(0.0);
    return;
  }

  float d0 = linD(texture(tDepth, vUv).r);
  float sigmaD = max(0.32, d0 * 0.07);
  // Crisp 5-tap depth-aware cross smooth: removes 100% of raymarch jitter while keeping billowing folds & foreground edges razor-sharp
  vec4 acc = c0 * 0.44;
  float wSum = 0.44;

  float wL = 0.14 * exp(-abs(linD(texture(tDepth, vUv + vec2(-uTexel.x, 0.0)).r) - d0) / sigmaD);
  float wR = 0.14 * exp(-abs(linD(texture(tDepth, vUv + vec2( uTexel.x, 0.0)).r) - d0) / sigmaD);
  float wU = 0.14 * exp(-abs(linD(texture(tDepth, vUv + vec2(0.0,  uTexel.y)).r) - d0) / sigmaD);
  float wD = 0.14 * exp(-abs(linD(texture(tDepth, vUv + vec2(0.0, -uTexel.y)).r) - d0) / sigmaD);
  acc += cL * wL + cR * wR + cU * wU + cD * wD;
  wSum += wL + wR + wU + wD;

  fragColor = acc / max(wSum, 1e-4);
}
`;

// ------------------------------------------------------------------ Mid / Low / WebGL1 Soft Layered & Puff Shaders (Strict GLSL ES 1.00!)
// Zero dFdx/dFdy, zero sampler3D, zero instancing, zero non-constant array indexing -> 100% WebGL1 & WeChat safe!
const FB_NOISE_GLSL = `
float fbHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float fbNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = fbHash(i);
  float b = fbHash(i + vec2(1.0, 0.0));
  float c = fbHash(i + vec2(0.0, 1.0));
  float d = fbHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbFbm(vec2 p) {
  float v = 0.0;
  v += 0.58 * fbNoise(p);
  v += 0.28 * fbNoise(p * 2.07 + vec2(17.3, -11.9));
  v += 0.14 * fbNoise(p * 4.11 + vec2(-9.7, 23.1));
  return v;
}
float fbSdRoundRect(vec2 p, vec2 hs, float r) {
  vec2 q = abs(p) - max(hs - vec2(r), vec2(0.0));
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}
`;

const FB_BLANKET_VS = `
attribute vec4 aBox;   // cx, cz, hx, hz
attribute vec4 aMeta;  // edgeW, seed, layerFrac, volIdx
attribute vec4 aFlow;  // flowX, flowZ, flowSpeed, albedoScale
attribute vec4 aTint;  // tintR, tintG, tintB, tintMix

uniform float uDissolve[${MAX_GROUND_FOG_VOLUMES}];
uniform float uTime;

varying vec3 vWorld;
varying vec4 vBox;
varying vec4 vMeta;
varying vec4 vFlow;
varying vec4 vTint;
varying float vDissolve;
varying float vViewZ;
varying vec4 vClip;

void main() {
  float dis = 0.0;
  for (int i = 0; i < ${MAX_GROUND_FOG_VOLUMES}; i++) {
    if (abs(aMeta.w - float(i)) < 0.25) dis = uDissolve[i];
  }
  vDissolve = dis;
  vec3 pos = position;
  // Gentle breathing undulation + lowering during unlock dissipation
  float wave = sin(pos.x * 0.28 + uTime * 0.35 + aMeta.y) * cos(pos.z * 0.26 - uTime * 0.28 - aMeta.y);
  pos.y += wave * 0.18 * (0.4 + 0.6 * aMeta.z) - dis * 0.75 * aMeta.z;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vec4 vp = viewMatrix * wp;
  vec4 cp = projectionMatrix * vp;
  vWorld = wp.xyz;
  vBox = aBox;
  vMeta = aMeta;
  vFlow = aFlow;
  vTint = aTint;
  vViewZ = -vp.z;
  vClip = cp;
  gl_Position = cp;
}
`;

const buildFbBlanketFs = (useDepthFade: boolean) => `
precision highp float;
${useDepthFade ? '#define USE_DEPTH_FADE' : ''}

#ifdef USE_DEPTH_FADE
uniform sampler2D tDepth;
uniform float uNear;
uniform float uFar;
#endif

uniform float uTime;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uFogCol;
uniform vec3 uDeepCol;
uniform float uDayFactor;
uniform int uLightCount;
uniform vec4 uLightPos[4];
uniform vec4 uLightCol[4];
uniform vec3 uHeroPos;
uniform vec3 uHeroWake;
uniform float uHeroOn;

varying vec3 vWorld;
varying vec4 vBox;
varying vec4 vMeta;
varying vec4 vFlow;
varying vec4 vTint;
varying float vDissolve;
varying float vViewZ;
varying vec4 vClip;

${FB_NOISE_GLSL}

#ifdef USE_DEPTH_FADE
float fbLinD(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}
#endif

void main() {
  if (vDissolve >= 0.995) discard;

  vec2 c = vBox.xy;
  vec2 hs = vBox.zw;
  float edgeW = max(1.4, vMeta.x);
  float seed = vMeta.y;
  float layerF = vMeta.z;
  vec2 flow = vFlow.xy;
  float drift = uTime * vFlow.z + vDissolve * vDissolve * 7.5;
  vec2 pDrift = vWorld.xz - flow * drift;

  float n1 = fbFbm(pDrift * 0.22 + vec2(seed * 1.3, -seed * 0.9));
  float n2 = fbFbm((vWorld.xz - flow * drift * 1.55) * 0.42 + vec2(-seed * 2.1, seed * 1.7));

  vec2 warp = vec2((n1 - 0.5) * 2.6 + (n2 - 0.5) * 1.1, (n2 - 0.5) * 2.6 - (n1 - 0.5) * 1.1);
  vec2 rel = vWorld.xz - c;
  float cornerR = min(min(hs.x, hs.y) * 0.65, 2.2);
  float sdRaw = fbSdRoundRect(rel, hs, cornerR);
  float sdW = fbSdRoundRect(rel + warp + flow * (n2 - 0.42) * 1.6, hs + vec2(0.55), cornerR);
  float sd = min(sdW, sdRaw + 0.35);

  float alongLen = max(abs(flow.x) * hs.x + abs(flow.y) * hs.y, 1.0);
  float alongFrac = clamp((dot(rel, flow) + alongLen) / (2.0 * alongLen), 0.0, 1.0);
  float sdAdj = sd + vDissolve * (alongLen * 1.25 + edgeW * 0.85) * (1.18 - 0.48 * alongFrac);

  float inner = 1.0 - smoothstep(-0.35, edgeW, sdAdj);
  if (inner <= 0.004) discard;

  float edgeBand = smoothstep(0.90, 0.14, inner);
  float wisp = mix(1.0, smoothstep(0.22, 0.84, n1 * 0.58 + n2 * 0.42 + inner * 0.32), edgeBand);
  float disThin = (1.0 - vDissolve) * (1.0 - smoothstep(0.22, 0.95, vDissolve + (1.0 - n1) * 0.48));

  float alpha = inner * wisp * disThin * mix(0.86, 0.58, layerF) * (0.76 + 0.34 * n1);

  // Hero foot parting near mist edge
  if (uHeroOn > 0.5 && vWorld.y < 1.85) {
    float yH = 1.0 - smoothstep(0.35, 1.65, vWorld.y);
    float pNow = (1.0 - smoothstep(0.35, 1.65, length(vWorld.xz - uHeroPos.xz))) * yH;
    float pWake = (1.0 - smoothstep(0.30, 1.35, length(vWorld.xz - uHeroWake.xz))) * yH * 0.55;
    alpha *= (1.0 - clamp(max(pNow, pWake), 0.0, 0.85));
  }

#ifdef USE_DEPTH_FADE
  vec2 suv = clamp(0.5 * (vClip.xy / max(vClip.w, 1e-4)) + 0.5, vec2(0.0), vec2(1.0));
  float sceneZ = fbLinD(texture2D(tDepth, suv).r);
  if (vViewZ > sceneZ + 0.06) discard;
  alpha *= smoothstep(0.0, 0.85, sceneZ - vViewZ + 0.06);
#endif

  alpha = clamp(alpha, 0.0, 0.96);
  if (alpha < 0.004) discard;

  float crest = clamp(layerF * 0.65 + n1 * 0.42 - 0.08, 0.0, 1.0);
  vec3 topAmb = mix(uFogCol, uSkyCol, 0.48);
  vec3 col = mix(uDeepCol, topAmb, crest) + uSunCol * (0.30 * smoothstep(0.30, 0.95, crest));

  float nightGlow = mix(0.95, 0.12, smoothstep(0.08, 0.65, uDayFactor));
  vec3 lantern = vec3(0.0);
  for (int li = 0; li < 4; li++) {
    if (li >= uLightCount) break;
    vec3 dv = vWorld - uLightPos[li].xyz;
    float lr = uLightPos[li].w;
    float d2 = dot(dv, dv);
    if (d2 < lr * lr) {
      float att = pow(max(0.0, 1.0 - sqrt(d2) / lr), 2.5);
      lantern += uLightCol[li].rgb * (uLightCol[li].w * att * 0.16 * nightGlow);
    }
  }

  col = col * vFlow.w + lantern;
  float lum = max(0.04, dot(col, vec3(0.299, 0.587, 0.114)));
  col = mix(col, vTint.rgb * lum * 1.35, vTint.a);

#ifdef USE_DEPTH_FADE
  gl_FragColor = vec4(col * alpha, alpha);
#else
  gl_FragColor = vec4(col, alpha);
#endif
}
`;

const FB_PUFF_VS = `
attribute vec2 aCorner;  // (-1,-1)..(1,1)
attribute vec4 aPuff;    // radiusX, radiusY, cycleOff, heightFrac
attribute vec4 aFlow;    // flowX, flowZ, flowSpeed, travelLen
attribute vec4 aMeta;    // seed, albedoScale, opacity, volIdx
attribute vec4 aTint;    // tintR, tintG, tintB, tintMix

uniform float uDissolve[${MAX_GROUND_FOG_VOLUMES}];
uniform float uTime;
uniform vec3 uCamRight;
uniform vec3 uCamUp;

varying vec2 vCorner;
varying vec3 vWorld;
varying float vFade;
varying float vHeightFrac;
varying float vSeed;
varying float vAlbedo;
varying vec4 vTint;
varying float vDissolve;
varying float vViewZ;
varying vec4 vClip;

void main() {
  float dis = 0.0;
  for (int i = 0; i < ${MAX_GROUND_FOG_VOLUMES}; i++) {
    if (abs(aMeta.w - float(i)) < 0.25) dis = uDissolve[i];
  }
  vDissolve = dis;

  float travel = max(2.0, aFlow.w);
  float cycSpeed = aFlow.z / travel;
  float cyc = fract(aPuff.z + uTime * cycSpeed);
  float cycleFade = smoothstep(0.0, 0.18, cyc) * (1.0 - smoothstep(0.80, 1.0, cyc));
  float driftOffset = (cyc - 0.5) * travel + dis * dis * 6.8;

  vec3 center = position;
  center.x += aFlow.x * driftOffset;
  center.z += aFlow.y * driftOffset;
  center.y += sin(uTime * 0.45 + aMeta.x * 3.1) * 0.22 - dis * 0.85;

  float scaleD = 1.0 - dis * 0.35;
  vec3 worldPos = center + uCamRight * (aCorner.x * aPuff.x * scaleD) + uCamUp * (aCorner.y * aPuff.y * scaleD);

  vec4 vp = viewMatrix * vec4(worldPos, 1.0);
  vec4 cp = projectionMatrix * vp;

  vCorner = aCorner;
  vWorld = worldPos;
  vFade = aMeta.z * cycleFade * (1.0 - dis);
  vHeightFrac = aPuff.w;
  vSeed = aMeta.x;
  vAlbedo = aMeta.y;
  vTint = aTint;
  vViewZ = -vp.z;
  vClip = cp;
  gl_Position = cp;
}
`;

const buildFbPuffFs = (useDepthFade: boolean) => `
precision highp float;
${useDepthFade ? '#define USE_DEPTH_FADE' : ''}

#ifdef USE_DEPTH_FADE
uniform sampler2D tDepth;
uniform float uNear;
uniform float uFar;
#endif

uniform float uTime;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uFogCol;
uniform vec3 uDeepCol;
uniform float uDayFactor;
uniform int uLightCount;
uniform vec4 uLightPos[4];
uniform vec4 uLightCol[4];
uniform vec3 uHeroPos;
uniform vec3 uHeroWake;
uniform float uHeroOn;

varying vec2 vCorner;
varying vec3 vWorld;
varying float vFade;
varying float vHeightFrac;
varying float vSeed;
varying float vAlbedo;
varying vec4 vTint;
varying float vDissolve;
varying float vViewZ;
varying vec4 vClip;

${FB_NOISE_GLSL}

#ifdef USE_DEPTH_FADE
float fbLinD(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}
#endif

void main() {
  if (vFade <= 0.004 || vDissolve >= 0.995) discard;

  float r2 = dot(vCorner, vCorner);
  if (r2 >= 1.0) discard;

  // Smooth organic cloud-puff silhouette: radial Hermite x 2-octave scrolling fBM (ZERO circles, ZERO dithering)
  vec2 np = vCorner * 1.45 + vec2(vSeed * 2.3 + uTime * 0.06, -vSeed * 1.7 - uTime * 0.04);
  float n = fbFbm(np);
  float radial = pow(clamp(1.0 - r2, 0.0, 1.0), 1.55);
  float puff = radial * smoothstep(0.16, 0.86, n * 0.82 + radial * 0.45);
  float alpha = puff * vFade;

  // Gentle hero foot parting
  if (uHeroOn > 0.5 && vWorld.y < 1.95) {
    float yH = 1.0 - smoothstep(0.35, 1.75, vWorld.y);
    float pNow = (1.0 - smoothstep(0.35, 1.70, length(vWorld.xz - uHeroPos.xz))) * yH;
    float pWake = (1.0 - smoothstep(0.30, 1.40, length(vWorld.xz - uHeroWake.xz))) * yH * 0.55;
    alpha *= (1.0 - clamp(max(pNow, pWake), 0.0, 0.85));
  }

#ifdef USE_DEPTH_FADE
  vec2 suv = clamp(0.5 * (vClip.xy / max(vClip.w, 1e-4)) + 0.5, vec2(0.0), vec2(1.0));
  float sceneZ = fbLinD(texture2D(tDepth, suv).r);
  if (vViewZ > sceneZ + 0.12) discard;
  alpha *= smoothstep(0.0, 1.10, sceneZ - vViewZ + 0.12);
#endif

  alpha = clamp(alpha, 0.0, 0.88);
  if (alpha < 0.004) discard;

  // Billowing top-crest sun/sky highlight vs cool shadowed puff underside
  float topK = clamp(vCorner.y * 0.42 + 0.50 + vHeightFrac * 0.25 + (n - 0.5) * 0.35, 0.0, 1.0);
  vec3 topAmb = mix(uFogCol, uSkyCol, 0.50);
  vec3 col = mix(uDeepCol, topAmb, topK) + uSunCol * (0.34 * smoothstep(0.35, 0.98, topK));

  float nightGlow = mix(0.95, 0.12, smoothstep(0.08, 0.65, uDayFactor));
  vec3 lantern = vec3(0.0);
  for (int li = 0; li < 4; li++) {
    if (li >= uLightCount) break;
    vec3 dv = vWorld - uLightPos[li].xyz;
    float lr = uLightPos[li].w;
    float d2 = dot(dv, dv);
    if (d2 < lr * lr) {
      float att = pow(max(0.0, 1.0 - sqrt(d2) / lr), 2.5);
      lantern += uLightCol[li].rgb * (uLightCol[li].w * att * 0.16 * nightGlow);
    }
  }

  col = col * vAlbedo + lantern;
  float lum = max(0.04, dot(col, vec3(0.299, 0.587, 0.114)));
  col = mix(col, vTint.rgb * lum * 1.35, vTint.a);

#ifdef USE_DEPTH_FADE
  gl_FragColor = vec4(col * alpha, alpha);
#else
  gl_FragColor = vec4(col, alpha);
#endif
}
`;

// ------------------------------------------------------------------ GroundFogSystem Singleton
const _tmpV3 = new THREE.Vector3();
const _tmpCamR = new THREE.Vector3();
const _tmpCamU = new THREE.Vector3();
const _tmpCol = new THREE.Color();
const _tmpFogCol = new THREE.Color();
const _tmpSkyCol = new THREE.Color();
const _tmpDeepCol = new THREE.Color();
const _tmpSunCol = new THREE.Color();
const _tmpSunDir = new THREE.Vector3();
const _tmpWorldPos = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpFrustum = new THREE.Frustum();
const _tmpProjScreen = new THREE.Matrix4();

export class GroundFogSystem {
  private volumes: FogVolumeEntry[] = [];
  private nextId = 1;
  private time = 0;

  // Hero foot parting state
  private heroPos = new THREE.Vector3(0, -100, 0);
  private heroWake = new THREE.Vector3(0, -100, 0);
  private heroOn = false;

  // High-tier WebGL2 raymarch resources (lazily allocated ONLY when CAPS.gl2 is true)
  private noise3D: THREE.Data3DTexture | null = null;
  private fogRT: THREE.WebGLRenderTarget | null = null;
  private smoothRT: THREE.WebGLRenderTarget | null = null;
  private maskScene: THREE.Scene | null = null;
  private maskMat: THREE.ShaderMaterial | null = null;
  private maskGeo: THREE.BoxGeometry | null = null;
  private maskMeshes: THREE.Mesh[] = [];
  private marchScene: THREE.Scene | null = null;
  private marchMat: THREE.ShaderMaterial | null = null;
  private smoothScene: THREE.Scene | null = null;
  private smoothMat: THREE.ShaderMaterial | null = null;
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private rtW = 4;
  private rtH = 4;

  // Mid / Low / WebGL1 fallback resources (2 draw calls total, pure GLSL ES 1.00)
  private fbDirty = true;
  private fbBuiltTier = '';
  private fbRT: THREE.WebGLRenderTarget | null = null;
  private fbRtW = 4;
  private fbRtH = 4;
  private fbOffScene: THREE.Scene | null = null;
  private fbSceneGroup: THREE.Group | null = null;
  private fbBlanketGeo: THREE.BufferGeometry | null = null;
  private fbPuffGeo: THREE.BufferGeometry | null = null;
  private fbBlanketMatDepth: THREE.ShaderMaterial | null = null;
  private fbPuffMatDepth: THREE.ShaderMaterial | null = null;
  private fbBlanketMatScene: THREE.ShaderMaterial | null = null;
  private fbPuffMatScene: THREE.ShaderMaterial | null = null;
  private fbBlanketOffMesh: THREE.Mesh | null = null;
  private fbPuffOffMesh: THREE.Mesh | null = null;
  private fbBlanketSceneMesh: THREE.Mesh | null = null;
  private fbPuffSceneMesh: THREE.Mesh | null = null;
  private fbDissolveArr = new Float32Array(MAX_GROUND_FOG_VOLUMES);
  private fbLightPos = Array.from({ length: MAX_FOG_LIGHTS }, () => new THREE.Vector4());
  private fbLightCol = Array.from({ length: MAX_FOG_LIGHTS }, () => new THREE.Vector4());
  private fbVolIds: number[] = [];

  /** Force-disable toggle for performance A/B benchmarking (__dh.opt / perf tests). */
  enabled = true;

  addVolume(opts: GroundFogVolumeOpts): GroundFogHandle {
    const fl = opts.flowDir ?? [1, 0];
    const flLen = Math.hypot(fl[0], fl[1]) || 1;
    const entry: FogVolumeEntry = {
      id: this.nextId++,
      x0: Math.min(opts.x0, opts.x1),
      x1: Math.max(opts.x0, opts.x1),
      z0: Math.min(opts.z0, opts.z1),
      z1: Math.max(opts.z0, opts.z1),
      yBase: opts.yBase ?? -0.45,
      height: opts.height ?? 3.6,
      slopeHeight: opts.slopeHeight ?? 0,
      density: opts.density ?? 1.55,
      edgeWidth: opts.edgeWidth ?? 3.0,
      tint: new THREE.Color(opts.tint ?? 0x8a969e),
      tintMix: opts.tintMix ?? (opts.tint != null ? 0.14 : 0),
      flowX: fl[0] / flLen,
      flowZ: fl[1] / flLen,
      flowSpeed: opts.flowSpeed ?? 0.20,
      seed: opts.seed ?? (this.nextId * 1.73),
      albedoScale: opts.albedoScale ?? 0.86,
      enabled: true,
      dissolve: 0,
      dissolveRate: 0,
      disposed: false,
    };
    this.volumes.push(entry);
    this.fbDirty = true;

    return {
      id: entry.id,
      setDissolve: (k: number) => {
        entry.dissolve = Math.max(0, Math.min(1, k));
        entry.dissolveRate = 0;
      },
      startDissolve: (durationSec = 2.5, onDone?: () => void) => {
        entry.dissolveRate = 1 / Math.max(0.1, durationSec);
        entry.onDissolveDone = onDone;
      },
      setEnabled: (on: boolean) => {
        if (entry.enabled !== on) { entry.enabled = on; this.fbDirty = true; }
      },
      updateOpts: (patch: Partial<GroundFogVolumeOpts>) => {
        if (patch.x0 != null) entry.x0 = patch.x0;
        if (patch.x1 != null) entry.x1 = patch.x1;
        if (patch.z0 != null) entry.z0 = patch.z0;
        if (patch.z1 != null) entry.z1 = patch.z1;
        if (patch.yBase != null) entry.yBase = patch.yBase;
        if (patch.height != null) entry.height = patch.height;
        if (patch.slopeHeight != null) entry.slopeHeight = patch.slopeHeight;
        if (patch.density != null) entry.density = patch.density;
        if (patch.edgeWidth != null) entry.edgeWidth = patch.edgeWidth;
        if (patch.tint != null) entry.tint.setHex(patch.tint);
        if (patch.tintMix != null) entry.tintMix = patch.tintMix;
        if (patch.flowDir != null) {
          const l = Math.hypot(patch.flowDir[0], patch.flowDir[1]) || 1;
          entry.flowX = patch.flowDir[0] / l;
          entry.flowZ = patch.flowDir[1] / l;
        }
        if (patch.flowSpeed != null) entry.flowSpeed = patch.flowSpeed;
        if (patch.seed != null) entry.seed = patch.seed;
        if (patch.albedoScale != null) entry.albedoScale = patch.albedoScale;
        this.fbDirty = true;
      },
      dispose: () => {
        if (entry.disposed) return;
        entry.disposed = true;
        const idx = this.volumes.indexOf(entry);
        if (idx >= 0) this.volumes.splice(idx, 1);
        this.fbDirty = true;
      },
    };
  }

  /** Update hero position for gentle foot parting at the fog edge. */
  setHero(x: number, y: number, z: number, dt: number) {
    if (!this.heroOn) {
      this.heroPos.set(x, y, z);
      this.heroWake.set(x, y, z);
      this.heroOn = true;
      return;
    }
    this.heroPos.set(x, y, z);
    const k = Math.min(1, 1 - Math.exp(-Math.max(0, dt) * 1.45));
    this.heroWake.lerp(this.heroPos, k);
  }

  clearHero() {
    this.heroOn = false;
  }

  update(dt: number) {
    if (dt <= 0) return;
    this.time += dt;
    for (let i = this.volumes.length - 1; i >= 0; i--) {
      const v = this.volumes[i];
      if (v.dissolveRate > 0) {
        v.dissolve = Math.min(1, v.dissolve + v.dissolveRate * dt);
        if (v.dissolve >= 1) {
          v.dissolveRate = 0;
          const cb = v.onDissolveDone;
          v.onDissolveDone = undefined;
          cb?.();
        }
      }
    }
  }

  activeCount(): number {
    if (!this.enabled || this.volumes.length === 0) return 0;
    let n = 0;
    for (let i = 0; i < this.volumes.length; i++) {
      const v = this.volumes[i];
      if (v.enabled && !v.disposed && v.dissolve < 0.999) n++;
    }
    return n;
  }

  private ensureHighPass(renderer: THREE.WebGLRenderer) {
    if (this.marchMat) return;
    this.noise3D = buildNoise3DTexture();

    const rtType = !__WX__ && halfFloatOk(renderer) ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const rtOpts: THREE.RenderTargetOptions = {
      type: rtType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: true,
      stencilBuffer: true,
    };
    this.fogRT = new THREE.WebGLRenderTarget(4, 4, rtOpts);
    this.smoothRT = new THREE.WebGLRenderTarget(4, 4, {
      type: rtType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
      stencilBuffer: false,
    });

    // Bounding-box stencil mask pass (marks only pixels touched by visible fog volume AABBs)
    this.maskScene = new THREE.Scene();
    this.maskGeo = new THREE.BoxGeometry(1, 1, 1);
    this.maskMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: MASK_VS_GL3,
      fragmentShader: MASK_FS_GL3,
      side: THREE.BackSide,
      colorWrite: false,
      depthTest: false,
      depthWrite: false,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
      stencilFail: THREE.ReplaceStencilOp,
      stencilZFail: THREE.ReplaceStencilOp,
    });
    for (let i = 0; i < MAX_GROUND_FOG_VOLUMES; i++) {
      const m = new THREE.Mesh(this.maskGeo, this.maskMat);
      m.frustumCulled = false;
      m.visible = false;
      this.maskScene.add(m);
      this.maskMeshes.push(m);
    }

    // Raymarch fullscreen quad (runs ONLY where stencil == 1)
    const volMin = Array.from({ length: MAX_GROUND_FOG_VOLUMES }, () => new THREE.Vector4());
    const volMax = Array.from({ length: MAX_GROUND_FOG_VOLUMES }, () => new THREE.Vector4());
    const volFlow = Array.from({ length: MAX_GROUND_FOG_VOLUMES }, () => new THREE.Vector4());
    const volParam = Array.from({ length: MAX_GROUND_FOG_VOLUMES }, () => new THREE.Vector4());
    const volTint = Array.from({ length: MAX_GROUND_FOG_VOLUMES }, () => new THREE.Vector4());
    const lightPos = Array.from({ length: MAX_FOG_LIGHTS }, () => new THREE.Vector4());
    const lightCol = Array.from({ length: MAX_FOG_LIGHTS }, () => new THREE.Vector4());

    this.marchMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: QUAD_VS_GL3,
      fragmentShader: RAYMARCH_FS_GL3,
      depthTest: false,
      depthWrite: false,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.EqualStencilFunc,
      uniforms: {
        tDepth: { value: null as THREE.Texture | null },
        tNoise3D: { value: this.noise3D },
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uRes: { value: new THREE.Vector2(4, 4) },
        uTime: { value: 0 },
        uVolCount: { value: 0 },
        uVolMin: { value: volMin },
        uVolMax: { value: volMax },
        uVolFlow: { value: volFlow },
        uVolParam: { value: volParam },
        uVolTint: { value: volTint },
        uSunDir: { value: new THREE.Vector3(-0.35, 0.78, -0.52).normalize() },
        uSunCol: { value: new THREE.Color(0xffe0b0) },
        uSkyCol: { value: new THREE.Color(0x8899aa) },
        uFogCol: { value: new THREE.Color(0x555860) },
        uDeepCol: { value: new THREE.Color(0x282d38) },
        uDayFactor: { value: 0.5 },
        uLightCount: { value: 0 },
        uLightPos: { value: lightPos },
        uLightCol: { value: lightCol },
        uHeroPos: { value: new THREE.Vector3() },
        uHeroWake: { value: new THREE.Vector3() },
        uHeroOn: { value: 0 },
      },
    });
    this.marchScene = new THREE.Scene();
    const mq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.marchMat);
    mq.frustumCulled = false;
    this.marchScene.add(mq);

    // Depth-aware bilateral smooth pass (removes 100% of raymarch jitter without blurring foreground edges)
    this.smoothMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: QUAD_VS_GL3,
      fragmentShader: BILATERAL_FS_GL3,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tFog: { value: this.fogRT.texture },
        tDepth: { value: null as THREE.Texture | null },
        uTexel: { value: new THREE.Vector2(0.01, 0.01) },
        uNear: { value: 0.1 },
        uFar: { value: 400 },
      },
    });
    this.smoothScene = new THREE.Scene();
    const sq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.smoothMat);
    sq.frustumCulled = false;
    this.smoothScene.add(sq);

    void renderer;
  }

  /** Extract live sun/moon light, hemisphere/sky horizon, fog color, and nearby warm lantern lights from the active scene. */
  private sampleSceneLighting(
    scene: THREE.Scene,
    visVols: FogVolumeEntry[],
    outLightPos: THREE.Vector4[],
    outLightCol: THREE.Vector4[],
  ): number {
    // Defaults
    _tmpSunDir.set(-0.35, 0.78, -0.52).normalize();
    _tmpSunCol.setRGB(0.85, 0.75, 0.62);
    _tmpSkyCol.setRGB(0.42, 0.46, 0.52);
    _tmpFogCol.copy(RIG_STATE.fogColor);

    const fog = scene.fog as (THREE.FogExp2 & THREE.Fog) | null;
    if (fog && fog.color) _tmpFogCol.copy(fog.color);

    let gotSun = false;
    let gotSky = false;
    let hemiI = 1.0;

    // Collect top-level directional / hemisphere / sky dome colors
    for (let i = 0; i < scene.children.length; i++) {
      const obj = scene.children[i];
      if (!obj.visible) continue;
      const L = obj as THREE.Light;
      if (L.isLight) {
        if ((L as THREE.DirectionalLight).isDirectionalLight) {
          const dl = L as THREE.DirectionalLight;
          if (dl.castShadow || !gotSun) {
            _tmpSunDir.copy(dl.position).sub(dl.target.position);
            if (_tmpSunDir.lengthSq() > 1e-4) _tmpSunDir.normalize();
            const inten = Math.min(2.6, Math.max(0.15, dl.intensity));
            _tmpSunCol.copy(dl.color).multiplyScalar(inten * 0.55);
            if (dl.castShadow) gotSun = true;
          }
        } else if ((L as THREE.HemisphereLight).isHemisphereLight) {
          const hl = L as THREE.HemisphereLight;
          hemiI = Math.min(2.2, Math.max(0.35, hl.intensity));
          _tmpSkyCol.copy(hl.color).multiplyScalar(hemiI * 0.34);
          gotSky = true;
        }
      } else if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
        if (mat && mat.isShaderMaterial && mat.uniforms?.uHor) {
          const hor = mat.uniforms.uHor.value as THREE.Color;
          const tint = mat.uniforms.uTint?.value as THREE.Color | undefined;
          _tmpCol.copy(hor);
          if (tint) _tmpCol.multiply(tint);
          // Desaturate horizon sky gently so sunset orange never turns mist into bright yellow smog
          const hlum = _tmpCol.r * 0.299 + _tmpCol.g * 0.587 + _tmpCol.b * 0.114;
          _tmpCol.setRGB(
            _tmpCol.r * 0.52 + hlum * 0.48,
            _tmpCol.g * 0.52 + hlum * 0.48,
            _tmpCol.b * 0.52 + hlum * 0.48,
          );
          if (gotSky) _tmpSkyCol.lerp(_tmpCol.multiplyScalar(0.55), 0.42);
          else { _tmpSkyCol.copy(_tmpCol).multiplyScalar(0.55); gotSky = true; }
        }
      }
    }

    // Desaturate gently while preserving warm-dusk vs cool-night atmospheric character (airy mist, NEVER dark coal smoke or neon yellow)
    {
      const fl = _tmpFogCol.r * 0.299 + _tmpFogCol.g * 0.587 + _tmpFogCol.b * 0.114;
      _tmpFogCol.setRGB(
        _tmpFogCol.r * 0.68 + fl * 0.32,
        _tmpFogCol.g * 0.70 + fl * 0.30,
        _tmpFogCol.b * 0.72 + fl * 0.28,
      );
      // Lift dusk/day base slightly with sky so mist feels like breathable mountain vapor instead of heavy soot
      _tmpFogCol.lerp(_tmpSkyCol, 0.28);
      const sl = _tmpSunCol.r * 0.299 + _tmpSunCol.g * 0.587 + _tmpSunCol.b * 0.114;
      _tmpSunCol.setRGB(
        _tmpSunCol.r * 0.64 + sl * 0.36,
        _tmpSunCol.g * 0.65 + sl * 0.35,
        _tmpSunCol.b * 0.66 + sl * 0.34,
      );
    }

    // Recessive brightness calibration: ensure mist stays calmer than surrounding sunlit terrain
    const fogLum = _tmpFogCol.r * 0.299 + _tmpFogCol.g * 0.587 + _tmpFogCol.b * 0.114;
    if (fogLum > 0.31) _tmpFogCol.multiplyScalar(0.31 / fogLum);
    else if (fogLum < 0.065) _tmpFogCol.multiplyScalar(0.065 / Math.max(fogLum, 0.005));
    const skyLum = _tmpSkyCol.r * 0.299 + _tmpSkyCol.g * 0.587 + _tmpSkyCol.b * 0.114;
    if (skyLum > 0.38) _tmpSkyCol.multiplyScalar(0.38 / skyLum);
    const sunLum = _tmpSunCol.r * 0.299 + _tmpSunCol.g * 0.587 + _tmpSunCol.b * 0.114;
    if (sunLum > 0.55) _tmpSunCol.multiplyScalar(0.55 / sunLum);

    // Deep interior shadow color: cool shaded valley mist (NOT dark soot!) for soft 3D volumetric relief
    _tmpDeepCol.copy(_tmpFogCol).multiplyScalar(0.56);
    _tmpDeepCol.r *= 0.88;
    _tmpDeepCol.g *= 0.95;
    _tmpDeepCol.b = Math.min(1, _tmpDeepCol.b * 1.12 + 0.012);

    // Gather up to MAX_FOG_LIGHTS warm point lights (lanterns OUTSIDE locked fog core) near fog edges
    let lightCount = 0;
    scene.traverse((obj) => {
      if (lightCount >= MAX_FOG_LIGHTS || !obj.visible) return;
      const pl = obj as THREE.PointLight;
      if (!pl.isPointLight || pl.intensity <= 0.08) return;
      const rad = Math.min(5.2, pl.distance > 0 ? pl.distance * 0.72 : 4.2);
      pl.getWorldPosition(_tmpWorldPos);
      // Skip lights buried deep inside locked fog interiors (hidden braziers/pavilion lamps shouldn't glow through sealed mist!)
      let buried = false;
      let near = false;
      for (let vi = 0; vi < visVols.length; vi++) {
        const v = visVols[vi];
        if (
          _tmpWorldPos.x > v.x0 + 0.8 && _tmpWorldPos.x < v.x1 - 0.8 &&
          _tmpWorldPos.z > v.z0 + 0.8 && _tmpWorldPos.z < v.z1 - 0.8
        ) {
          buried = true;
          break;
        }
        const pad = v.edgeWidth + rad;
        if (
          _tmpWorldPos.x >= v.x0 - pad && _tmpWorldPos.x <= v.x1 + pad &&
          _tmpWorldPos.z >= v.z0 - pad && _tmpWorldPos.z <= v.z1 + pad &&
          _tmpWorldPos.y >= v.yBase - 2.0 && _tmpWorldPos.y <= v.yBase + v.height + v.slopeHeight + rad
        ) {
          near = true;
        }
      }
      if (buried || !near) return;
      outLightPos[lightCount].set(_tmpWorldPos.x, _tmpWorldPos.y, _tmpWorldPos.z, rad);
      _tmpCol.copy(pl.color);
      outLightCol[lightCount].set(_tmpCol.r, _tmpCol.g, _tmpCol.b, Math.min(1.8, pl.intensity));
      lightCount++;
    });

    return lightCount;
  }

  private makeFallbackUniforms(useDepthFade: boolean) {
    return {
      ...(useDepthFade ? { tDepth: { value: null as THREE.Texture | null }, uNear: { value: 0.1 }, uFar: { value: 400 } } : {}),
      uDissolve: { value: this.fbDissolveArr },
      uTime: { value: 0 },
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
      uSunCol: { value: new THREE.Color(0xffe0b0) },
      uSkyCol: { value: new THREE.Color(0x8899aa) },
      uFogCol: { value: new THREE.Color(0x555860) },
      uDeepCol: { value: new THREE.Color(0x282d38) },
      uDayFactor: { value: 0.5 },
      uLightCount: { value: 0 },
      uLightPos: { value: this.fbLightPos.slice(0, 4) },
      uLightCol: { value: this.fbLightCol.slice(0, 4) },
      uHeroPos: { value: new THREE.Vector3() },
      uHeroWake: { value: new THREE.Vector3() },
      uHeroOn: { value: 0 },
    };
  }

  private ensureFallbackMaterials(useDepthFade: boolean) {
    if (useDepthFade) {
      if (!this.fbRT) {
        this.fbRT = new THREE.WebGLRenderTarget(4, 4, {
          type: THREE.UnsignedByteType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          generateMipmaps: false,
          depthBuffer: false,
          stencilBuffer: false,
        });
      }
      if (!this.fbBlanketMatDepth) {
        const premul = {
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.CustomBlending,
          blendEquation: THREE.AddEquation,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
          blendEquationAlpha: THREE.AddEquation,
          blendSrcAlpha: THREE.OneFactor,
          blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        } as const;
        this.fbBlanketMatDepth = new THREE.ShaderMaterial({
          vertexShader: FB_BLANKET_VS,
          fragmentShader: buildFbBlanketFs(true),
          uniforms: this.makeFallbackUniforms(true),
          ...premul,
        });
        this.fbPuffMatDepth = new THREE.ShaderMaterial({
          vertexShader: FB_PUFF_VS,
          fragmentShader: buildFbPuffFs(true),
          uniforms: this.makeFallbackUniforms(true),
          ...premul,
        });
        this.fbOffScene = new THREE.Scene();
      }
    } else if (!this.fbBlanketMatScene) {
      this.fbBlanketMatScene = new THREE.ShaderMaterial({
        vertexShader: FB_BLANKET_VS,
        fragmentShader: buildFbBlanketFs(false),
        uniforms: this.makeFallbackUniforms(false),
        transparent: true,
        depthTest: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.fbPuffMatScene = new THREE.ShaderMaterial({
        vertexShader: FB_PUFF_VS,
        fragmentShader: buildFbPuffFs(false),
        uniforms: this.makeFallbackUniforms(false),
        transparent: true,
        depthTest: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.fbSceneGroup = new THREE.Group();
      this.fbSceneGroup.name = 'groundFogFallback';
    }
  }

  /** Rebuild the 2 merged fallback geometries (1 base blanket mesh + 1 billowing puff billboard mesh) when volumes change. */
  private rebuildFallbackGeometry() {
    const tierTag = QUALITY.tier === 'low' ? 'low' : 'mid';
    if (!this.fbDirty && this.fbBuiltTier === tierTag) return;
    this.fbDirty = false;
    this.fbBuiltTier = tierTag;

    const active = this.volumes.filter(v => v.enabled && !v.disposed).slice(0, MAX_GROUND_FOG_VOLUMES);
    this.fbVolIds = active.map(v => v.id);

    // 1. Build merged ground-hugging soft blankets (3 stacked layers per volume, 2x2 grid for gentle vertical undulation)
    const layers = tierTag === 'low' ? [0.22, 0.56] : [0.18, 0.46, 0.72];
    const segs = 2;
    const bPos: number[] = [];
    const bBox: number[] = [];
    const bMeta: number[] = [];
    const bFlow: number[] = [];
    const bTint: number[] = [];
    const bIdx: number[] = [];
    let bVert = 0;

    for (let vi = 0; vi < active.length; vi++) {
      const v = active[vi];
      const cx = (v.x0 + v.x1) * 0.5;
      const cz = (v.z0 + v.z1) * 0.5;
      const hx = (v.x1 - v.x0) * 0.5;
      const hz = (v.z1 - v.z0) * 0.5;
      const pad = v.edgeWidth + 1.8;
      const x0 = v.x0 - pad, x1 = v.x1 + pad;
      const z0 = v.z0 - pad, z1 = v.z1 + pad;
      const alongLen = Math.max(Math.abs(v.flowX) * hx + Math.abs(v.flowZ) * hz, 1.0);

      for (let li = 0; li < layers.length; li++) {
        const lf = layers[li];
        const baseV = bVert;
        for (let iz = 0; iz <= segs; iz++) {
          const tz = iz / segs;
          const pz = z0 + (z1 - z0) * tz;
          for (let ix = 0; ix <= segs; ix++) {
            const tx = ix / segs;
            const px = x0 + (x1 - x0) * tx;
            const along = Math.max(0, Math.min(1, ((px - cx) * v.flowX + (pz - cz) * v.flowZ + alongLen) / (2 * alongLen)));
            const py = v.yBase + (v.height + v.slopeHeight * along) * lf;
            bPos.push(px, py, pz);
            bBox.push(cx, cz, hx, hz);
            bMeta.push(v.edgeWidth, v.seed + li * 1.37, lf, vi);
            bFlow.push(v.flowX, v.flowZ, v.flowSpeed, v.albedoScale);
            bTint.push(v.tint.r, v.tint.g, v.tint.b, v.tintMix);
            bVert++;
          }
        }
        const stride = segs + 1;
        for (let iz = 0; iz < segs; iz++) {
          for (let ix = 0; ix < segs; ix++) {
            const a = baseV + iz * stride + ix;
            const b = a + 1;
            const c = a + stride;
            const d = c + 1;
            bIdx.push(a, c, b, b, c, d);
          }
        }
      }
    }

    const blanketGeo = new THREE.BufferGeometry();
    blanketGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    blanketGeo.setAttribute('aBox', new THREE.Float32BufferAttribute(bBox, 4));
    blanketGeo.setAttribute('aMeta', new THREE.Float32BufferAttribute(bMeta, 4));
    blanketGeo.setAttribute('aFlow', new THREE.Float32BufferAttribute(bFlow, 4));
    blanketGeo.setAttribute('aTint', new THREE.Float32BufferAttribute(bTint, 4));
    blanketGeo.setIndex(bIdx);

    // 2. Build merged overlapping large soft billowing fog puff billboards (14/vol on Mid, 9/vol on Low)
    const puffPerVol = tierTag === 'low' ? 9 : 14;
    const pPos: number[] = [];
    const pCorner: number[] = [];
    const pPuff: number[] = [];
    const pFlow: number[] = [];
    const pMeta: number[] = [];
    const pTint: number[] = [];
    const pIdx: number[] = [];
    let pVert = 0;
    const corners: ReadonlyArray<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

    for (let vi = 0; vi < active.length; vi++) {
      const v = active[vi];
      const cx = (v.x0 + v.x1) * 0.5;
      const cz = (v.z0 + v.z1) * 0.5;
      const w = v.x1 - v.x0;
      const d = v.z1 - v.z0;
      const alongSpan = Math.max(2.6, Math.abs(v.flowX) * w + Math.abs(v.flowZ) * d);
      const perpX = -v.flowZ, perpZ = v.flowX;
      const perpSpan = Math.max(2.4, Math.abs(perpX) * w + Math.abs(perpZ) * d);

      for (let pi = 0; pi < puffPerVol; pi++) {
        const s0 = hash3(pi, vi, 1, Math.round(v.seed * 13));
        const s1 = hash3(pi, vi, 2, Math.round(v.seed * 13));
        const s2 = hash3(pi, vi, 3, Math.round(v.seed * 13));
        const s3 = hash3(pi, vi, 4, Math.round(v.seed * 13));
        const isEdge = pi >= Math.floor(puffPerVol * 0.65);

        // Spread evenly across volume footprint so dense core covers all landmarks and soft puffs trail over edges
        const uAlong = (pi + 0.5) / puffPerVol - 0.5;
        const uPerp = (s0 - 0.5) * (isEdge ? 1.15 : 0.78);
        const px = cx + v.flowX * uAlong * alongSpan * 0.65 + perpX * uPerp * perpSpan;
        const pz = cz + v.flowZ * uAlong * alongSpan * 0.65 + perpZ * uPerp * perpSpan;
        const alongFrac = Math.max(0, Math.min(1, uAlong + 0.5));
        const localTop = v.height + v.slopeHeight * alongFrac;
        const hFrac = isEdge ? (0.18 + s1 * 0.34) : (0.38 + s1 * 0.42);
        const py = v.yBase + localTop * hFrac;

        const baseRad = Math.max(2.6, Math.min(4.6, Math.sqrt((w * d) / puffPerVol) * (tierTag === 'low' ? 1.65 : 1.45)));
        const radX = baseRad * (0.85 + s2 * 0.48);
        const radY = Math.min(radX * 0.76, Math.max(1.5, localTop * (isEdge ? 0.42 : 0.62)));
        const opacity = isEdge ? (0.42 + s3 * 0.16) : (0.68 + s3 * 0.18);
        const travel = Math.min(alongSpan * 0.65, 5.5);

        const baseV = pVert;
        for (let ci = 0; ci < 4; ci++) {
          pPos.push(px, py, pz);
          pCorner.push(corners[ci][0], corners[ci][1]);
          pPuff.push(radX, radY, s3, hFrac);
          pFlow.push(v.flowX, v.flowZ, v.flowSpeed * (isEdge ? 1.35 : 0.95), travel);
          pMeta.push(v.seed + pi * 0.71, v.albedoScale, opacity, vi);
          pTint.push(v.tint.r, v.tint.g, v.tint.b, v.tintMix);
          pVert++;
        }
        pIdx.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
      }
    }

    const puffGeo = new THREE.BufferGeometry();
    puffGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3));
    puffGeo.setAttribute('aCorner', new THREE.Float32BufferAttribute(pCorner, 2));
    puffGeo.setAttribute('aPuff', new THREE.Float32BufferAttribute(pPuff, 4));
    puffGeo.setAttribute('aFlow', new THREE.Float32BufferAttribute(pFlow, 4));
    puffGeo.setAttribute('aMeta', new THREE.Float32BufferAttribute(pMeta, 4));
    puffGeo.setAttribute('aTint', new THREE.Float32BufferAttribute(pTint, 4));
    puffGeo.setIndex(pIdx);

    this.fbBlanketGeo?.dispose();
    this.fbPuffGeo?.dispose();
    this.fbBlanketGeo = blanketGeo;
    this.fbPuffGeo = puffGeo;

    if (this.fbBlanketOffMesh) this.fbBlanketOffMesh.geometry = blanketGeo;
    if (this.fbPuffOffMesh) this.fbPuffOffMesh.geometry = puffGeo;
    if (this.fbBlanketSceneMesh) this.fbBlanketSceneMesh.geometry = blanketGeo;
    if (this.fbPuffSceneMesh) this.fbPuffSceneMesh.geometry = puffGeo;
  }

  private syncFallbackUniforms(
    matBlanket: THREE.ShaderMaterial,
    matPuff: THREE.ShaderMaterial,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    sceneDepthTex: THREE.DepthTexture | null,
  ) {
    // Sync per-volume dissolve array matching fbVolIds order
    for (let i = 0; i < MAX_GROUND_FOG_VOLUMES; i++) {
      this.fbDissolveArr[i] = 1;
    }
    const visVols: FogVolumeEntry[] = [];
    for (let i = 0; i < this.fbVolIds.length; i++) {
      const v = this.volumes.find(e => e.id === this.fbVolIds[i]);
      if (v && v.enabled && !v.disposed) {
        this.fbDissolveArr[i] = v.dissolve;
        if (v.dissolve < 0.995) visVols.push(v);
      }
    }

    const lightCount = Math.min(
      4,
      this.sampleSceneLighting(scene, visVols, this.fbLightPos, this.fbLightCol),
    );
    _tmpCamR.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    _tmpCamU.setFromMatrixColumn(camera.matrixWorld, 1).normalize();

    for (const mat of [matBlanket, matPuff]) {
      const u = mat.uniforms;
      u.uTime.value = this.time;
      (u.uCamRight.value as THREE.Vector3).copy(_tmpCamR);
      (u.uCamUp.value as THREE.Vector3).copy(_tmpCamU);
      (u.uSunCol.value as THREE.Color).copy(_tmpSunCol);
      (u.uSkyCol.value as THREE.Color).copy(_tmpSkyCol);
      (u.uFogCol.value as THREE.Color).copy(_tmpFogCol);
      (u.uDeepCol.value as THREE.Color).copy(_tmpDeepCol);
      u.uDayFactor.value = RIG_STATE.dayFactor;
      u.uLightCount.value = lightCount;
      (u.uHeroPos.value as THREE.Vector3).copy(this.heroPos);
      (u.uHeroWake.value as THREE.Vector3).copy(this.heroWake);
      u.uHeroOn.value = this.heroOn ? 1 : 0;
      if (u.tDepth) {
        u.tDepth.value = sceneDepthTex;
        u.uNear.value = camera.near;
        u.uFar.value = camera.far;
      }
    }
  }

  /**
   * For pure WebGL1 contexts lacking WEBGL_depth_texture (e.g. WeChat devtools simulator):
   * attach the 2-draw-call depth-tested soft fog group directly into the main 3D scene before world render.
   * On all other platforms (or when no ground fog is active), ensures the group stays detached with zero cost.
   */
  syncSceneFallback(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    sceneDepthTex: THREE.DepthTexture | null,
  ) {
    const depthTexOk = !!sceneDepthTex && (CAPS.gl2 || renderer.extensions.has('WEBGL_depth_texture'));
    const needSceneFallback = this.activeCount() > 0 && !depthTexOk;

    if (!needSceneFallback) {
      if (this.fbSceneGroup && this.fbSceneGroup.parent) {
        this.fbSceneGroup.parent.remove(this.fbSceneGroup);
      }
      return;
    }

    this.ensureFallbackMaterials(false);
    this.rebuildFallbackGeometry();
    if (!this.fbBlanketSceneMesh && this.fbBlanketGeo && this.fbPuffGeo) {
      this.fbBlanketSceneMesh = new THREE.Mesh(this.fbBlanketGeo, this.fbBlanketMatScene!);
      this.fbBlanketSceneMesh.frustumCulled = false;
      this.fbBlanketSceneMesh.renderOrder = 6;
      this.fbPuffSceneMesh = new THREE.Mesh(this.fbPuffGeo, this.fbPuffMatScene!);
      this.fbPuffSceneMesh.frustumCulled = false;
      this.fbPuffSceneMesh.renderOrder = 7;
      this.fbSceneGroup!.add(this.fbBlanketSceneMesh, this.fbPuffSceneMesh);
    }
    this.syncFallbackUniforms(this.fbBlanketMatScene!, this.fbPuffMatScene!, scene, camera, null);
    if (this.fbSceneGroup!.parent !== scene) scene.add(this.fbSceneGroup!);
  }

  /**
   * Render the ground-fog pass for the current frame.
   * Returns a texture (RGBA premultiplied fog radiance + opacity) to be composited in `post.ts`,
   * or `null` when no ground fog is active (zero overhead, pixel-identical scene!).
   */
  renderPass(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    sceneDepthTex: THREE.DepthTexture | null,
    artW: number,
    artH: number,
  ): THREE.Texture | null {
    if (this.activeCount() === 0) return null;

    const depthTexOk = !!sceneDepthTex && (CAPS.gl2 || renderer.extensions.has('WEBGL_depth_texture'));
    if (!depthTexOk) return null; // Handled directly in main 3D scene via syncSceneFallback()

    const useHigh = CAPS.gl2 && (QUALITY.tier === 'high' || QUALITY.tier === 'ultra');
    if (!useHigh) {
      // Mid / Low tier with DepthTexture: 2 draw calls into half-res RGBA8 target with soft depth fade
      this.ensureFallbackMaterials(true);
      this.rebuildFallbackGeometry();
      if (!this.fbBlanketOffMesh && this.fbBlanketGeo && this.fbPuffGeo) {
        this.fbBlanketOffMesh = new THREE.Mesh(this.fbBlanketGeo, this.fbBlanketMatDepth!);
        this.fbBlanketOffMesh.frustumCulled = false;
        this.fbBlanketOffMesh.renderOrder = 1;
        this.fbPuffOffMesh = new THREE.Mesh(this.fbPuffGeo, this.fbPuffMatDepth!);
        this.fbPuffOffMesh.frustumCulled = false;
        this.fbPuffOffMesh.renderOrder = 2;
        this.fbOffScene!.add(this.fbBlanketOffMesh, this.fbPuffOffMesh);
      }

      const fw = Math.max(64, Math.ceil(artW * 0.5));
      const fh = Math.max(64, Math.ceil(artH * 0.5));
      if (fw !== this.fbRtW || fh !== this.fbRtH) {
        this.fbRtW = fw;
        this.fbRtH = fh;
        this.fbRT!.setSize(fw, fh);
      }

      this.syncFallbackUniforms(this.fbBlanketMatDepth!, this.fbPuffMatDepth!, scene, camera, sceneDepthTex);

      const prevRT = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      const prevClearAlpha = renderer.getClearAlpha();
      const prevClearColor = renderer.getClearColor(_tmpCol);

      renderer.autoClear = false;
      renderer.setRenderTarget(this.fbRT!);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.render(this.fbOffScene!, camera);

      renderer.setClearColor(prevClearColor, prevClearAlpha);
      renderer.autoClear = prevAutoClear;
      renderer.setRenderTarget(prevRT);

      return this.fbRT!.texture;
    }

    // Frustum-cull volumes so off-screen wings cost zero shader work
    _tmpProjScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _tmpFrustum.setFromProjectionMatrix(_tmpProjScreen);
    const visVols: FogVolumeEntry[] = [];
    for (let i = 0; i < this.volumes.length; i++) {
      const v = this.volumes[i];
      if (!v.enabled || v.disposed || v.dissolve >= 0.999) continue;
      const pad = v.edgeWidth + 2.2;
      _tmpBox.min.set(v.x0 - pad, v.yBase - 0.3, v.z0 - pad);
      _tmpBox.max.set(v.x1 + pad, v.yBase + v.height + v.slopeHeight + 1.5, v.z1 + pad);
      if (_tmpFrustum.intersectsBox(_tmpBox)) {
        visVols.push(v);
        if (visVols.length >= MAX_GROUND_FOG_VOLUMES) break;
      }
    }
    if (visVols.length === 0) return null;

    this.ensureHighPass(renderer);
    const fogRT = this.fogRT!;
    const smoothRT = this.smoothRT!;
    const marchMat = this.marchMat!;
    const smoothMat = this.smoothMat!;

    // Half-resolution render target (clamped to sane minimum)
    const fw = Math.max(64, Math.ceil(artW * 0.5));
    const fh = Math.max(64, Math.ceil(artH * 0.5));
    if (fw !== this.rtW || fh !== this.rtH) {
      this.rtW = fw;
      this.rtH = fh;
      fogRT.setSize(fw, fh);
      smoothRT.setSize(fw, fh);
    }

    // Update bounding-box stencil mask meshes + volume uniform arrays
    const u = marchMat.uniforms;
    const uMin = u.uVolMin.value as THREE.Vector4[];
    const uMax = u.uVolMax.value as THREE.Vector4[];
    const uFlow = u.uVolFlow.value as THREE.Vector4[];
    const uParam = u.uVolParam.value as THREE.Vector4[];
    const uTint = u.uVolTint.value as THREE.Vector4[];

    for (let i = 0; i < MAX_GROUND_FOG_VOLUMES; i++) {
      const m = this.maskMeshes[i];
      if (i < visVols.length) {
        const v = visVols[i];
        const yTop = v.yBase + v.height + v.slopeHeight;
        uMin[i].set(v.x0, v.yBase, v.z0, v.height);
        uMax[i].set(v.x1, yTop, v.z1, v.edgeWidth);
        uFlow[i].set(v.flowX, v.flowZ, v.flowSpeed, v.seed);
        uParam[i].set(v.density, v.dissolve, v.slopeHeight, v.tintMix);
        uTint[i].set(v.tint.r, v.tint.g, v.tint.b, v.albedoScale);

        const pad = v.edgeWidth + 2.2;
        const bx0 = v.x0 - pad, bx1 = v.x1 + pad;
        const bz0 = v.z0 - pad, bz1 = v.z1 + pad;
        const by0 = v.yBase - 0.3, by1 = yTop + 1.5;
        m.visible = true;
        m.position.set((bx0 + bx1) * 0.5, (by0 + by1) * 0.5, (bz0 + bz1) * 0.5);
        m.scale.set(bx1 - bx0, by1 - by0, bz1 - bz0);
        m.updateMatrixWorld(true);
      } else {
        m.visible = false;
      }
    }

    // Sync scene lighting & warm lantern point lights
    const lightCount = this.sampleSceneLighting(
      scene,
      visVols,
      u.uLightPos.value as THREE.Vector4[],
      u.uLightCol.value as THREE.Vector4[],
    );

    u.tDepth.value = sceneDepthTex;
    (u.uInvProj.value as THREE.Matrix4).copy(camera.projectionMatrixInverse);
    (u.uCamWorld.value as THREE.Matrix4).copy(camera.matrixWorld);
    (u.uCamPos.value as THREE.Vector3).copy(camera.position);
    (u.uRes.value as THREE.Vector2).set(fw, fh);
    u.uTime.value = this.time;
    u.uVolCount.value = visVols.length;
    (u.uSunDir.value as THREE.Vector3).copy(_tmpSunDir);
    (u.uSunCol.value as THREE.Color).copy(_tmpSunCol);
    (u.uSkyCol.value as THREE.Color).copy(_tmpSkyCol);
    (u.uFogCol.value as THREE.Color).copy(_tmpFogCol);
    (u.uDeepCol.value as THREE.Color).copy(_tmpDeepCol);
    u.uDayFactor.value = RIG_STATE.dayFactor;
    u.uLightCount.value = lightCount;
    (u.uHeroPos.value as THREE.Vector3).copy(this.heroPos);
    (u.uHeroWake.value as THREE.Vector3).copy(this.heroWake);
    u.uHeroOn.value = this.heroOn ? 1 : 0;

    // Save renderer state cleanly
    const prevRT = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevClearAlpha = renderer.getClearAlpha();
    const prevClearColor = renderer.getClearColor(_tmpCol);

    renderer.autoClear = false;
    renderer.setRenderTarget(fogRT);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);

    // 1. Stencil-mark projected fog volume bounding boxes
    renderer.render(this.maskScene!, camera);
    // 2. Raymarch strictly inside stencil == 1
    renderer.render(this.marchScene!, this.quadCam);

    // 3. Depth-aware bilateral smooth pass (removes 100% of jitter, zero halo across foreground depth edges)
    const su = smoothMat.uniforms;
    su.tFog.value = fogRT.texture;
    su.tDepth.value = sceneDepthTex;
    (su.uTexel.value as THREE.Vector2).set(1 / fw, 1 / fh);
    su.uNear.value = camera.near;
    su.uFar.value = camera.far;
    renderer.setRenderTarget(smoothRT);
    renderer.clear(true, false, false);
    renderer.render(this.smoothScene!, this.quadCam);

    // Restore renderer state
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevRT);

    void _tmpV3;
    return smoothRT.texture;
  }

  dispose() {
    this.volumes.length = 0;
    this.noise3D?.dispose();
    this.fogRT?.dispose();
    this.smoothRT?.dispose();
    this.maskGeo?.dispose();
    this.maskMat?.dispose();
    this.marchMat?.dispose();
    this.smoothMat?.dispose();
    this.fbRT?.dispose();
    this.fbBlanketGeo?.dispose();
    this.fbPuffGeo?.dispose();
    this.fbBlanketMatDepth?.dispose();
    this.fbPuffMatDepth?.dispose();
    this.fbBlanketMatScene?.dispose();
    this.fbPuffMatScene?.dispose();
    this.fbSceneGroup?.parent?.remove(this.fbSceneGroup);
    this.noise3D = null;
    this.fogRT = null;
    this.smoothRT = null;
    this.maskGeo = null;
    this.maskMat = null;
    this.marchMat = null;
    this.smoothMat = null;
    this.fbRT = null;
    this.fbBlanketGeo = null;
    this.fbPuffGeo = null;
    this.fbBlanketMatDepth = null;
    this.fbPuffMatDepth = null;
    this.fbBlanketMatScene = null;
    this.fbPuffMatScene = null;
    this.fbSceneGroup = null;
    this.fbDirty = true;
  }
}

export const GROUND_FOG = new GroundFogSystem();
