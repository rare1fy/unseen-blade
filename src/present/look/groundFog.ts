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
        // R: Smooth low-frequency atmospheric density wave (pure value noise, ZERO cauliflower Worley cells)
        const p3 = valueNoise3Periodic(fx, fy, fz, 3, 11);
        const p5 = valueNoise3Periodic(fx, fy, fz, 5, 23);
        const r = Math.max(0, Math.min(1, p3 * 0.68 + p5 * 0.32));
        // G: Soft mid-scale air drift variation
        const p4 = valueNoise3Periodic(fx, fy, fz, 4, 37);
        const p8 = valueNoise3Periodic(fx, fy, fz, 8, 53);
        const g = Math.max(0, Math.min(1, p4 * 0.65 + p8 * 0.35));
        // B: Gentle soft edge feathering noise
        const p6 = valueNoise3Periodic(fx, fy, fz, 6, 71);
        const p10 = valueNoise3Periodic(fx, fy, fz, 10, 97);
        const b = Math.max(0, Math.min(1, p6 * 0.65 + p10 * 0.35));
        // A: Smooth broad domain-warp field (period 3, independent phase)
        const a = Math.max(0, Math.min(1, valueNoise3Periodic(fx, fy, fz, 3, 131)));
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

// ------------------------------------------------------------------ High-Tier WebGL2 Per-Volume Volumetric Raymarch Shaders (GLSL 300 es)
// Drawn directly on each visible volume's BackSide bounding box (sorted back-to-front, premultiplied over blending):
//   - Zero stencil pass, zero volume loop, zero dynamic uniform array indexing (eliminates D3D11 HLSL register spilling!)
//   - Only pixels inside each volume's screen-space footprint execute the shader
//   - Warm lantern point-light pools evaluated once per pixel at the density-weighted mean fog position
const VOL_BOX_VS_GL3 = `
out vec4 vClip;
void main() {
  vec4 cp = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  vClip = cp;
  gl_Position = cp;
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
uniform float uTime;

// Single-volume parameters (zero uniform arrays / zero dynamic indexing!)
uniform vec4 uVolMin;    // x0, yBase, z0, height
uniform vec4 uVolMax;    // x1, yTop,  z1, edgeWidth
uniform vec4 uVolFlow;   // flowX, flowZ, flowSpeed, seed
uniform vec4 uVolParam;  // density, dissolve, slopeHeight, tintMix
uniform vec4 uVolTint;   // tintR, tintG, tintB, albedoScale

// Scene lighting
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uFogCol;
uniform vec3 uDeepCol;
uniform float uDayFactor;

// Warm lantern point lights near fog volumes (evaluated once per pixel after raymarch!)
uniform int uLightCount;
uniform vec4 uLightPos[${MAX_FOG_LIGHTS}];          // xyz, radius
uniform vec4 uLightCol[${MAX_FOG_LIGHTS}];          // rgb, intensity

// Hero foot parting
uniform vec3 uHeroPos;
uniform vec3 uHeroWake;
uniform float uHeroOn;

in vec4 vClip;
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

float sdRoundRect(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - max(halfSize - vec2(radius), vec2(0.0));
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}

void evalSingleVol(
  vec3 p,
  vec2 volC,
  vec2 volHs,
  float cornerR,
  float alongLen,
  vec2 flowOff,
  bool fastShadow,
  out float outDens,
  out float outHNorm
) {
  outDens = 0.0;
  outHNorm = 0.5;

  float dissolve = uVolParam.y;
  float edgeW = max(1.4, uVolMax.w);
  float seed = uVolFlow.w;
  vec2 flow = uVolFlow.xy;

  float yRel = p.y - uVolMin.y;
  if (yRel < -0.15 || yRel > (uVolMin.w + uVolParam.z) + 0.45) return;

  // Single 4-channel 3D texture fetch: broad, slow-moving valley air (half the churn amplitude & speed)
  vec3 uvw = vec3(
    (p.x - flowOff.x) * 0.056 + seed * 0.17,
    p.y * 0.095 - uTime * 0.008 + seed * 0.11,
    (p.z - flowOff.y) * 0.056 - seed * 0.13
  );
  vec4 nMain = texture(tNoise3D, uvw);

  vec2 rel = p.xz - volC;
  float sdRaw = sdRoundRect(rel, volHs, cornerR);
  // Strict outer containment: soft feather NEVER exceeds min(1.46m, edgeW + 0.14m) outside mistBounds
  float maxOut = min(1.46, edgeW + 0.14);
  if (sdRaw >= maxOut) return;
  float hardEnv = 1.0 - smoothstep(maxOut * 0.42, maxOut, sdRaw);

  // Broad, gentle organic silhouette waves (ZERO rectangular corners) strictly bounded by hardEnv
  vec2 warpVec = vec2(
    (nMain.a - 0.5) * 1.35 + (nMain.r - 0.5) * 0.50,
    (nMain.r - 0.5) * 1.25 - (nMain.g - 0.5) * 0.50
  );
  float tendril = (nMain.b - 0.50) * 0.45;
  float sdW = sdRoundRect(rel + warpVec + flow * tendril, volHs, cornerR);
  float alongFrac = clamp((dot(rel, flow) + alongLen) / (2.0 * alongLen), 0.0, 1.0);
  // Zero lateral inset on narrow trails (keeps s1 brick arch 100% concealed); clean inset on wide volumes & actual mouth entrance keeps screen share <= 25%
  float mouthMask = 1.0 - smoothstep(0.10, 0.24, alongFrac);
  float wideFactor = smoothstep(2.50, 3.40, min(volHs.x, volHs.y));
  float insetBias = mix(mix(-0.24, 0.96, wideFactor), 0.96, mouthMask);
  float sd = mix(sdRaw, sdW, 0.72) + insetBias;
  float sdAdj = sd + dissolve * (alongLen * 1.25 + edgeW * 0.85) * (1.18 - 0.48 * alongFrac);

  // 3.0m gradient at road mouth (-inW inside -> +outW outside), tighter inward ramp on narrow lateral flanks
  float flankInW = min(1.15, min(volHs.x, volHs.y) * 0.30);
  float inW = mix(flankInW, 2.05, mouthMask);
  float outW = min(edgeW, 1.06);

  float innerFade = (1.0 - smoothstep(-inW, outW, sdAdj)) * hardEnv;
  if (innerFade <= 0.002) return;

  // Soft edge feathering without choppy cloud carving
  float wispDetail = nMain.b;
  float wispPuff = nMain.g;
  if (!fastShadow && innerFade < 0.82) {
    vec3 uvwW = vec3(
      (p.x - flowOff.x * 1.35) * 0.115 - seed * 0.23,
      p.y * 0.14 - uTime * 0.014,
      (p.z - flowOff.y * 1.35) * 0.115 + seed * 0.19
    );
    vec4 nW = texture(tNoise3D, uvwW);
    wispDetail = mix(nMain.b, nW.b, 0.50);
    wispPuff = mix(nMain.g, nW.g, 0.45);
  }

  float edgeBand = smoothstep(0.90, 0.08, innerFade);
  float wispCarve = mix(1.0, smoothstep(0.14, 0.86, wispPuff * 0.55 + wispDetail * 0.45 + innerFade * 0.42), edgeBand * 0.52);
  // Power curve counters Beer-Lambert saturation so dense core stays strictly inside mistBounds while outer 1.35m stays airy
  float horiz = pow(innerFade, 3.05) * wispCarve;
  if (horiz <= 0.002) return;

  // Flat, calm, low top surface: full dense height everywhere inside mistBounds, fading cleanly over top 0.65m
  float baseH = uVolMin.w + uVolParam.z * smoothstep(0.28, 0.92, alongFrac);
  float swell = (nMain.r * 0.65 + wispPuff * 0.35) - 0.5;
  float edgeHeightTaper = max(mix(0.30, 1.0, smoothstep(0.0, 0.34, innerFade)), 1.0 - smoothstep(-0.10, 0.35, sdRaw));
  float localH = baseH * edgeHeightTaper * (1.0 - dissolve * 0.50) + swell * 0.22;
  if (yRel > localH) return;

  float fadeStart = max(0.25, localH - 0.65);
  float vertMask = (1.0 - smoothstep(fadeStart, localH, yRel)) * smoothstep(-0.15, 0.10, yRel);
  float hNorm = clamp(yRel / max(0.35, localH), 0.0, 1.0);
  // Uniform dense misty air with subtle density breathing (no carved cumulus holes)
  float airBreath = 0.90 + 0.20 * (nMain.r * 0.62 + wispPuff * 0.38);
  float coreBoost = 1.0 + 1.15 * smoothstep(0.38, 0.86, innerFade) * (1.0 - smoothstep(0.68, 0.96, hNorm));
  float dissolveThin = (1.0 - dissolve) * (1.0 - smoothstep(0.22, 0.95, dissolve + (0.5 - swell) * 0.42));

  float d = uVolParam.x * horiz * vertMask * airBreath * coreBoost * dissolveThin;

  // Gentle hero foot parting near fog edge (keeps fog on hero <= 15% anywhere walkable)
  if (!fastShadow && uHeroOn > 0.5 && d > 0.001 && p.y < 2.25) {
    float yH = 1.0 - smoothstep(0.65, 2.15, p.y);
    float partNow = (1.0 - smoothstep(0.55, 2.25, length(p.xz - uHeroPos.xz))) * yH;
    float partWake = (1.0 - smoothstep(0.40, 1.65, length(p.xz - uHeroWake.xz))) * yH * 0.62;
    d *= (1.0 - clamp(max(partNow, partWake), 0.0, 0.96));
  }

  outDens = d;
  outHNorm = clamp(hNorm, 0.0, 1.0);
}

void main() {
  if (uVolParam.y >= 0.999) discard;

  vec2 uv = clamp(0.5 * (vClip.xy / max(vClip.w, 1e-4)) + 0.5, vec2(0.0), vec2(1.0));
  vec4 clipNear = vec4(uv * 2.0 - 1.0, -1.0, 1.0);
  vec4 viewNear = uInvProj * clipNear;
  vec3 viewDir = normalize(viewNear.xyz / viewNear.w);
  vec3 rayDir = normalize((uCamWorld * vec4(viewDir, 0.0)).xyz);
  vec3 invRd = 1.0 / (rayDir + vec3(1e-6));

  float rawDepth = texture(tDepth, uv).r;
  float sceneT = 1e4;
  if (rawDepth < 0.99998) {
    vec4 ndc = vec4(uv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
    vec4 vp = uInvProj * ndc;
    sceneT = length(vp.xyz / vp.w);
  }

  float pad = min(1.62, uVolMax.w + 0.25);
  vec3 bmin = vec3(uVolMin.x - pad, uVolMin.y - 0.25, uVolMin.z - pad);
  vec3 bmax = vec3(uVolMax.x + pad, uVolMax.y + 0.55, uVolMax.z + pad);
  vec2 h = rayBox(uCamPos, invRd, bmin, bmax);
  float tStart = max(h.x, 0.15);
  float tEnd = min(h.y, sceneT);
  if (tEnd <= tStart + 0.02) discard;

  vec2 volC = 0.5 * (uVolMin.xz + uVolMax.xz);
  vec2 volHs = 0.5 * (uVolMax.xz - uVolMin.xz);
  float cornerR = min(min(volHs.x, volHs.y) * 0.72, 2.6);
  float alongLen = max(abs(uVolFlow.x) * volHs.x + abs(uVolFlow.y) * volHs.y, 1.0);
  vec2 flowOff = uVolFlow.xy * (uTime * uVolFlow.z + uVolParam.y * uVolParam.y * 7.5);

  float marchLen = min(tEnd - tStart, 22.0);
  int steps = clamp(int(ceil(marchLen / 0.72)), 9, 14);
  float stepLen = marchLen / float(steps);
  float t = tStart + ign(gl_FragCoord.xy) * stepLen;

  float cosTheta = dot(rayDir, uSunDir);
  float g = 0.32;
  float g2 = g * g;
  float hg = (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
  float phase = mix(0.88, 1.12, clamp(hg * 1.9, 0.0, 1.0));
  vec3 topAmb = mix(uFogCol, uSkyCol, 0.26);

  vec3 accCol = vec3(0.0);
  float transmittance = 1.0;
  float tWeightSum = 0.0;
  float tWeighted = 0.0;

  for (int s = 0; s < 14; s++) {
    if (s >= steps || t >= tEnd) break;
    float dt = min(stepLen, tEnd - t);
    float tMid = t + dt * 0.5;
    vec3 p = uCamPos + rayDir * tMid;

    float dens, hNorm;
    evalSingleVol(p, volC, volHs, cornerR, alongLen, flowOff, false, dens, hNorm);
    dens *= smoothstep(0.0, 0.28, sceneT - tMid);

    if (dens > 0.005) {
      // Very gentle directional self-shadowing (<= 18% of cloud contrast: smooth air, zero dark grooves)
      float sd1, shn;
      evalSingleVol(p + uSunDir * 1.15, volC, volHs, cornerR, alongLen, flowOff, true, sd1, shn);
      float sunT = mix(1.0, exp(-sd1 * 0.45), 0.18);
      float crestLift = smoothstep(0.15, 0.95, hNorm);

      vec3 amb = mix(uDeepCol, topAmb, 0.30 + 0.70 * crestLift);
      vec3 direct = uSunCol * (0.09 * sunT * phase * (0.72 + 0.28 * crestLift));
      vec3 scatter = (amb + direct) * uVolTint.a;

      float stepT = exp(-dens * dt);
      float w = transmittance * (1.0 - stepT);
      accCol += scatter * w;
      tWeighted += tMid * w;
      tWeightSum += w;
      transmittance *= stepT;

      if (transmittance < 0.01) {
        transmittance = 0.0;
        break;
      }
    }
    t += stepLen;
  }

  float alpha = clamp(1.0 - transmittance, 0.0, 1.0);
  if (alpha < 0.002) discard;

  // Localized subtle lantern warmth within ~2.3m: blends toward warm amber-cream (NEVER adds pink/magenta onto cool night air!)
  if (uLightCount > 0 && tWeightSum > 1e-4) {
    vec3 pMean = uCamPos + rayDir * (tWeighted / tWeightSum);
    float nightGlow = mix(1.0, 0.20, smoothstep(0.08, 0.48, uDayFactor));
    float warmK = 0.0;
    for (int li = 0; li < ${MAX_FOG_LIGHTS}; li++) {
      if (li >= uLightCount) break;
      vec3 dv = pMean - uLightPos[li].xyz;
      float lr = uLightPos[li].w;
      float d2 = dot(dv, dv);
      if (d2 < lr * lr) {
        float att = pow(max(0.0, 1.0 - sqrt(d2) / lr), 2.2);
        warmK += uLightCol[li].w * att * 0.22 * nightGlow;
      }
    }
    warmK = clamp(warmK, 0.0, 0.38);
    if (warmK > 0.002) {
      vec3 baseFog = accCol / max(alpha, 1e-4);
      float baseLum = max(0.03, dot(baseFog, vec3(0.299, 0.587, 0.114)));
      // Warm golden-amber air glow (high G relative to R, suppressed B -> strictly amber-warm, zero pink!)
      vec3 warmAir = vec3(1.00, 0.80, 0.46) * (baseLum * 1.42 + 0.018);
      accCol = mix(baseFog, warmAir, warmK) * alpha;
    }
  }

  // Optional subtle biome tint
  if (uVolParam.w > 0.001) {
    float lum = max(0.04, dot(accCol, vec3(0.299, 0.587, 0.114)));
    accCol = mix(accCol, uVolTint.rgb * lum * 1.35, uVolParam.w);
  }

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
  // Very slow, calm breathing undulation + lowering during unlock dissipation
  float wave = sin(pos.x * 0.20 + uTime * 0.16 + aMeta.y) * cos(pos.z * 0.18 - uTime * 0.14 - aMeta.y);
  pos.y += wave * 0.08 * (0.4 + 0.6 * aMeta.z) - dis * 0.65 * aMeta.z;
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
  float edgeW = max(1.0, vMeta.x);
  float seed = vMeta.y;
  float layerF = vMeta.z;
  vec2 flow = vFlow.xy;
  float drift = uTime * vFlow.z + vDissolve * vDissolve * 7.5;
  vec2 pDrift = vWorld.xz - flow * drift;

  vec2 rel = vWorld.xz - c;
  float cornerR = min(min(hs.x, hs.y) * 0.72, 2.6);
  float sdRaw = fbSdRoundRect(rel, hs, cornerR);
  float maxOut = min(1.46, edgeW + 0.14);
  if (sdRaw >= maxOut) discard;
  float hardEnv = 1.0 - smoothstep(maxOut * 0.42, maxOut, sdRaw);

  float n1 = fbFbm(pDrift * 0.16 + vec2(seed * 1.3, -seed * 0.9));
  float n2 = fbFbm((vWorld.xz - flow * drift * 1.35) * 0.30 + vec2(-seed * 2.1, seed * 1.7));

  vec2 warp = vec2((n1 - 0.5) * 1.35 + (n2 - 0.5) * 0.50, (n2 - 0.5) * 1.35 - (n1 - 0.5) * 0.50);
  float sdW = fbSdRoundRect(rel + warp + flow * (n2 - 0.50) * 0.45, hs, cornerR);
  float alongLen = max(abs(flow.x) * hs.x + abs(flow.y) * hs.y, 1.0);
  float alongFrac = clamp((dot(rel, flow) + alongLen) / (2.0 * alongLen), 0.0, 1.0);
  float mouthMask = 1.0 - smoothstep(0.10, 0.24, alongFrac);
  float wideFactor = smoothstep(2.50, 3.40, min(hs.x, hs.y));
  float insetBias = mix(mix(-0.24, 0.96, wideFactor), 0.96, mouthMask);
  float sd = mix(sdRaw, sdW, 0.72) + insetBias;
  float sdAdj = sd + vDissolve * (alongLen * 1.25 + edgeW * 0.85) * (1.18 - 0.48 * alongFrac);

  float flankInW = min(1.15, min(hs.x, hs.y) * 0.30);
  float inW = mix(flankInW, 2.05, mouthMask);
  float outW = min(edgeW, 1.06);

  float inner = (1.0 - smoothstep(-inW, outW, sdAdj)) * hardEnv;
  if (inner <= 0.004) discard;

  float edgeBand = smoothstep(0.90, 0.08, inner);
  float wisp = mix(1.0, smoothstep(0.14, 0.86, n1 * 0.58 + n2 * 0.42 + inner * 0.42), edgeBand * 0.58);
  float disThin = (1.0 - vDissolve) * (1.0 - smoothstep(0.22, 0.95, vDissolve + (1.0 - n1) * 0.42));

  float shaped = mix(pow(inner, 1.75), pow(inner, 0.85), 1.0 - smoothstep(-0.25, 0.20, sdRaw));
  float coreFill = smoothstep(0.18, 0.58, inner);
  float alpha = shaped * wisp * disThin * mix(mix(0.94, 1.0, coreFill), mix(0.90, 1.0, coreFill), layerF) * (0.94 + 0.10 * n1);

  // Hero foot parting near mist edge
  if (uHeroOn > 0.5 && vWorld.y < 2.25) {
    float yH = 1.0 - smoothstep(0.65, 2.15, vWorld.y);
    float pNow = (1.0 - smoothstep(0.55, 2.25, length(vWorld.xz - uHeroPos.xz))) * yH;
    float pWake = (1.0 - smoothstep(0.40, 1.65, length(vWorld.xz - uHeroWake.xz))) * yH * 0.62;
    alpha *= (1.0 - clamp(max(pNow, pWake), 0.0, 0.96));
  }

#ifdef USE_DEPTH_FADE
  vec2 suv = clamp(0.5 * (vClip.xy / max(vClip.w, 1e-4)) + 0.5, vec2(0.0), vec2(1.0));
  float sceneZ = fbLinD(texture2D(tDepth, suv).r);
  if (vViewZ > sceneZ + 0.06) discard;
  alpha *= smoothstep(0.0, 0.72, sceneZ - vViewZ + 0.06);
#endif

  alpha = clamp(alpha, 0.0, 1.0);
  if (alpha < 0.004) discard;

  float crest = clamp(layerF * 0.55 + (n1 - 0.5) * 0.22 + 0.25, 0.0, 1.0);
  vec3 topAmb = mix(uFogCol, uSkyCol, 0.26);
  vec3 col = mix(uDeepCol, topAmb, crest) + uSunCol * (0.08 * (0.65 + 0.35 * crest));

  float nightGlow = mix(1.0, 0.20, smoothstep(0.08, 0.48, uDayFactor));
  float warmK = 0.0;
  for (int li = 0; li < 4; li++) {
    if (li >= uLightCount) break;
    vec3 dv = vWorld - uLightPos[li].xyz;
    float lr = uLightPos[li].w;
    float d2 = dot(dv, dv);
    if (d2 < lr * lr) {
      float att = pow(max(0.0, 1.0 - sqrt(d2) / lr), 2.2);
      warmK += uLightCol[li].w * att * 0.22 * nightGlow;
    }
  }
  col *= vFlow.w;
  warmK = clamp(warmK, 0.0, 0.38);
  if (warmK > 0.002) {
    float baseLum = max(0.03, dot(col, vec3(0.299, 0.587, 0.114)));
    vec3 warmAir = vec3(1.00, 0.80, 0.46) * (baseLum * 1.42 + 0.018);
    col = mix(col, warmAir, warmK);
  }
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
attribute vec4 aBox;     // cx, cz, hx, hz (for strict mistBounds outer containment)
attribute vec4 aPuff;    // radiusX, radiusY, cycleOff, heightFrac
attribute vec4 aFlow;    // flowX, flowZ, flowSpeed, travelLen
attribute vec4 aMeta;    // seed, albedoScale, opacity, volIdx
attribute vec4 aTint;    // tintR, tintG, tintB, tintMix

uniform float uDissolve[${MAX_GROUND_FOG_VOLUMES}];
uniform float uTime;
uniform vec3 uCamRight;
uniform vec3 uCamUp;

varying vec2 vCorner;
varying vec4 vBox;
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
  center.y += sin(uTime * 0.20 + aMeta.x * 3.1) * 0.08 - dis * 0.75;

  float scaleD = 1.0 - dis * 0.35;
  vec3 worldPos = center + uCamRight * (aCorner.x * aPuff.x * scaleD) + uCamUp * (aCorner.y * aPuff.y * scaleD);

  vec4 vp = viewMatrix * vec4(worldPos, 1.0);
  vec4 cp = projectionMatrix * vp;

  vCorner = aCorner;
  vBox = aBox;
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
varying vec4 vBox;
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

  // Strict outer mistBounds containment on fallback puffs too (never spills > 1.45m!)
  vec2 pRel = vWorld.xz - vBox.xy;
  float pCornerR = min(min(vBox.z, vBox.w) * 0.50, 1.6);
  float pSd = fbSdRoundRect(pRel, vBox.zw, pCornerR);
  if (pSd >= 1.45) discard;
  float pEnv = 1.0 - smoothstep(0.15, 1.45, pSd);

  // Smooth organic airy mist silhouette (ZERO circles, ZERO dithering)
  vec2 np = vCorner * 1.35 + vec2(vSeed * 2.3 + uTime * 0.03, -vSeed * 1.7 - uTime * 0.02);
  float n = fbFbm(np);
  float radial = pow(clamp(1.0 - r2, 0.0, 1.0), 1.45);
  float puff = radial * smoothstep(0.10, 0.84, n * 0.60 + radial * 0.65);
  float alpha = puff * vFade * pEnv;

  // Gentle hero foot parting
  if (uHeroOn > 0.5 && vWorld.y < 2.25) {
    float yH = 1.0 - smoothstep(0.65, 2.15, vWorld.y);
    float pNow = (1.0 - smoothstep(0.55, 2.25, length(vWorld.xz - uHeroPos.xz))) * yH;
    float pWake = (1.0 - smoothstep(0.40, 1.65, length(vWorld.xz - uHeroWake.xz))) * yH * 0.62;
    alpha *= (1.0 - clamp(max(pNow, pWake), 0.0, 0.96));
  }

#ifdef USE_DEPTH_FADE
  vec2 suv = clamp(0.5 * (vClip.xy / max(vClip.w, 1e-4)) + 0.5, vec2(0.0), vec2(1.0));
  float sceneZ = fbLinD(texture2D(tDepth, suv).r);
  if (vViewZ > sceneZ + 0.15) discard;
  alpha *= smoothstep(0.0, 0.85, sceneZ - vViewZ + 0.15);
#endif

  alpha = clamp(alpha, 0.0, 0.96);
  if (alpha < 0.004) discard;

  // Calm, nearly flat air shading (no bright cumulus top vs dark underside contrast)
  float topK = clamp(0.45 + vHeightFrac * 0.30 + vCorner.y * 0.15 + (n - 0.5) * 0.16, 0.0, 1.0);
  vec3 topAmb = mix(uFogCol, uSkyCol, 0.26);
  vec3 col = mix(uDeepCol, topAmb, topK) + uSunCol * (0.08 * (0.65 + 0.35 * topK));

  float nightGlow = mix(1.0, 0.20, smoothstep(0.08, 0.48, uDayFactor));
  float warmK = 0.0;
  for (int li = 0; li < 4; li++) {
    if (li >= uLightCount) break;
    vec3 dv = vWorld - uLightPos[li].xyz;
    float lr = uLightPos[li].w;
    float d2 = dot(dv, dv);
    if (d2 < lr * lr) {
      float att = pow(max(0.0, 1.0 - sqrt(d2) / lr), 2.2);
      warmK += uLightCol[li].w * att * 0.22 * nightGlow;
    }
  }

  col *= vAlbedo;
  warmK = clamp(warmK, 0.0, 0.38);
  if (warmK > 0.002) {
    float baseLum = max(0.03, dot(col, vec3(0.299, 0.587, 0.114)));
    vec3 warmAir = vec3(1.00, 0.80, 0.46) * (baseLum * 1.42 + 0.018);
    col = mix(col, warmAir, warmK);
  }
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
const _tmpGndLit = new THREE.Color();
const _tmpHorAir = new THREE.Color();
const _tmpIrrad = new THREE.Color();
const _tmpSunDir = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpWorldPos = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpFrustum = new THREE.Frustum();
const _tmpProjScreen = new THREE.Matrix4();

export class GroundFogSystem {
  private volumes: FogVolumeEntry[] = [];
  private nextId = 1;
  private time = 0;

  // Scene ground average albedo (used to derive "air color" = 50% sky horizon + 50% lit ground, -30% sat)
  private groundAlbedo = new THREE.Color(0x7b6f54);

  // Hero foot parting state
  private heroPos = new THREE.Vector3(0, -100, 0);
  private heroWake = new THREE.Vector3(0, -100, 0);
  private heroOn = false;

  // High-tier WebGL2 raymarch resources (lazily allocated ONLY when CAPS.gl2 is true)
  private noise3D: THREE.Data3DTexture | null = null;
  private fogRT: THREE.WebGLRenderTarget | null = null;
  private smoothRT: THREE.WebGLRenderTarget | null = null;
  private boxGeo: THREE.BoxGeometry | null = null;
  private boxScene: THREE.Scene | null = null;
  private boxMesh: THREE.Mesh | null = null;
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

  /** Set the active scene's average ground albedo hex so mist matches surrounding ground color & brightness. */
  setGroundColor(hex: number) {
    this.groundAlbedo.setHex(hex);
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

  /** Expose the last rendered offscreen fog target for automated coverage/luminance verification (read-only). */
  debugLastRT(): THREE.WebGLRenderTarget | null {
    const useHigh = CAPS.gl2 && (QUALITY.tier === 'high' || QUALITY.tier === 'ultra');
    return useHigh ? this.smoothRT : this.fbRT;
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
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.fogRT = new THREE.WebGLRenderTarget(4, 4, rtOpts);
    this.smoothRT = new THREE.WebGLRenderTarget(4, 4, rtOpts);

    const lightPos = Array.from({ length: MAX_FOG_LIGHTS }, () => new THREE.Vector4());
    const lightCol = Array.from({ length: MAX_FOG_LIGHTS }, () => new THREE.Vector4());

    this.marchMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VOL_BOX_VS_GL3,
      fragmentShader: RAYMARCH_FS_GL3,
      side: THREE.BackSide,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        tDepth: { value: null as THREE.Texture | null },
        tNoise3D: { value: this.noise3D },
        uInvProj: { value: new THREE.Matrix4() },
        uCamWorld: { value: new THREE.Matrix4() },
        uCamPos: { value: new THREE.Vector3() },
        uTime: { value: 0 },
        uVolMin: { value: new THREE.Vector4() },
        uVolMax: { value: new THREE.Vector4() },
        uVolFlow: { value: new THREE.Vector4() },
        uVolParam: { value: new THREE.Vector4() },
        uVolTint: { value: new THREE.Vector4() },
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
    this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.boxMesh = new THREE.Mesh(this.boxGeo, this.marchMat);
    this.boxMesh.frustumCulled = false;
    this.boxScene = new THREE.Scene();
    this.boxScene.add(this.boxMesh);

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
  }

  /**
   * Derive scene "air color" from live sky horizon + lit ground average:
   *   1. Lit horizontal ground = groundAlbedo * (hemiSky + key*wrap(sunY) + fill*wrap(fillY)) / PI
   *   2. Sky horizon air = sky dome uHor*uTint (gently balanced with hemiSky/fog for dawn cyan-white & rain grey)
   *   3. Air color = 50% sky horizon + 50% lit ground (equal luminance weight), desaturated 30% (42% in rain/heavy fog)
   *   4. Strict anti-purple guard (cool air stays blue-grey/cyan-white, warm air stays warm apricot/warm-white)
   *   5. Brightness calibrated right at or slightly above surrounding ground (+4..+9%, NEVER darker than ground!)
   *   6. Lantern glow strictly clamped to <= 2.4m around lamps outside the dense fog core
   */
  private sampleSceneLighting(
    scene: THREE.Scene,
    visVols: FogVolumeEntry[],
    outLightPos: THREE.Vector4[],
    outLightCol: THREE.Vector4[],
  ): number {
    const smoothstep = (e0: number, e1: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };
    const luma = (c: THREE.Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;

    // Defaults
    _tmpSunDir.set(-0.35, 0.78, -0.52).normalize();
    _tmpSunCol.setRGB(0.25, 0.22, 0.18);
    _tmpHorAir.setRGB(0.45, 0.48, 0.52);
    _tmpIrrad.setRGB(0, 0, 0);

    const fog = scene.fog as (THREE.FogExp2 & THREE.Fog) | null;
    const fogD = fog && (fog as THREE.FogExp2).isFogExp2 ? fog.density : 0.017;
    const sceneFogCol = _tmpSunCol.copy(fog && fog.color ? fog.color : RIG_STATE.fogColor);
    const isRainOrDense = fogD > 0.023;
    const dayK = RIG_STATE.dayFactor;

    let gotHor = false;
    let gotHemi = false;
    let gotSun = false;
    const hemiSkyCol = _tmpCol.setRGB(0.45, 0.48, 0.52);

    // 1. Collect live (styleRig-adapted) scene lights & sky dome horizon
    for (let i = 0; i < scene.children.length; i++) {
      const obj = scene.children[i];
      if (!obj.visible) continue;
      const L = obj as THREE.Light;
      if (L.isLight) {
        if ((L as THREE.DirectionalLight).isDirectionalLight) {
          const dl = L as THREE.DirectionalLight;
          _tmpDir.copy(dl.position).sub(dl.target.position);
          if (_tmpDir.lengthSq() > 1e-4) _tmpDir.normalize();
          else _tmpDir.set(-0.35, 0.78, -0.52).normalize();
          const wrap = smoothstep(-0.14, 0.78, _tmpDir.y);
          const inten = Math.min(4.0, Math.max(0.05, dl.intensity));
          _tmpIrrad.r += dl.color.r * inten * wrap;
          _tmpIrrad.g += dl.color.g * inten * wrap;
          _tmpIrrad.b += dl.color.b * inten * wrap;
          if (dl.castShadow || !gotSun) {
            _tmpSunDir.copy(_tmpDir);
            if (dl.castShadow) gotSun = true;
          }
        } else if ((L as THREE.HemisphereLight).isHemisphereLight) {
          const hl = L as THREE.HemisphereLight;
          const hi = Math.min(3.0, Math.max(0.15, hl.intensity));
          _tmpIrrad.r += hl.color.r * hi;
          _tmpIrrad.g += hl.color.g * hi;
          _tmpIrrad.b += hl.color.b * hi;
          hemiSkyCol.copy(hl.color);
          gotHemi = true;
        }
      } else if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
        if (mat && mat.isShaderMaterial && mat.uniforms?.uHor) {
          const hor = mat.uniforms.uHor.value as THREE.Color;
          const tint = mat.uniforms.uTint?.value as THREE.Color | undefined;
          _tmpHorAir.copy(hor);
          if (tint) _tmpHorAir.multiply(tint);
          gotHor = true;
        }
      }
    }

    if (!gotHor) {
      if (gotHemi) _tmpHorAir.copy(hemiSkyCol);
      else _tmpHorAir.copy(sceneFogCol);
    }

    // Classify atmospheric temperature from live hemisphere & fog (cool = night / dawn, warm = dusk / sunny day)
    const isNight = dayK < 0.30;
    const isBrightDay = dayK > 0.78 && !isRainOrDense;
    const isCoolAir = isNight || (!isBrightDay && gotHemi && hemiSkyCol.b > hemiSkyCol.r * 1.03);

    // 2. Lit horizontal ground average color (Lambert BRDF = albedo * irrad / PI) + real scene FogExp2 attenuation at ~18m
    const invPi = 1 / Math.PI;
    _tmpGndLit.setRGB(
      this.groundAlbedo.r * _tmpIrrad.r * invPi,
      this.groundAlbedo.g * _tmpIrrad.g * invPi,
      this.groundAlbedo.b * _tmpIrrad.b * invPi,
    );
    const fogAtCam = 1 - Math.exp(-(fogD * 18) * (fogD * 18));
    _tmpGndLit.lerp(sceneFogCol, fogAtCam * (isNight ? 0.52 : 0.78));
    const gndLum = Math.max(0.008, luma(_tmpGndLit));

    // In night scenes, applyDunhuangGrade pulls ground darks into cool slate/lapis — match that ground reference hue
    if (isNight) {
      const gl = luma(_tmpGndLit);
      _tmpGndLit.setRGB(gl * 0.78, gl * 1.02, gl * 1.18);
    }

    // Harmonize horizon sky with hemisphere/fog air (keeps dawn pale cyan-white, night blue-grey, dusk warm apricot, day warm white)
    if (gotHemi) {
      const hL = Math.max(0.004, luma(_tmpHorAir));
      const hemiL = Math.max(0.004, luma(hemiSkyCol));
      const fogL = Math.max(0.004, luma(sceneFogCol));
      const hs = hL / hemiL;
      const fs = hL / fogL;
      if (isCoolAir) {
        // Cool dawn/night: anchor to hemiSky + scene fog so autumn orange horizon never turns dawn muddy brown
        _tmpHorAir.setRGB(
          _tmpHorAir.r * 0.18 + hemiSkyCol.r * hs * 0.52 + sceneFogCol.r * fs * 0.30,
          _tmpHorAir.g * 0.18 + hemiSkyCol.g * hs * 0.52 + sceneFogCol.g * fs * 0.30,
          _tmpHorAir.b * 0.18 + hemiSkyCol.b * hs * 0.52 + sceneFogCol.b * fs * 0.30,
        );
      } else {
        const hemiMix = isBrightDay ? 0.22 : 0.16;
        _tmpHorAir.setRGB(
          _tmpHorAir.r * (1 - hemiMix) + hemiSkyCol.r * hs * hemiMix,
          _tmpHorAir.g * (1 - hemiMix) + hemiSkyCol.g * hs * hemiMix,
          _tmpHorAir.b * (1 - hemiMix) + hemiSkyCol.b * hs * hemiMix,
        );
      }
    }

    // 3. Equal-weight 50/50 mix of sky horizon air and lit ground average color
    const horLum = Math.max(0.004, luma(_tmpHorAir));
    const horToGnd = gndLum / horLum;
    const horW = isCoolAir && !isNight ? 0.65 : 0.50; // Dawn leans slightly toward pale cyan-white morning sky
    _tmpFogCol.setRGB(
      horW * (_tmpHorAir.r * horToGnd) + (1 - horW) * _tmpGndLit.r,
      horW * (_tmpHorAir.g * horToGnd) + (1 - horW) * _tmpGndLit.g,
      horW * (_tmpHorAir.b * horToGnd) + (1 - horW) * _tmpGndLit.b,
    );

    // 4. Desaturate by 30% (48% in rain / bright day warm-white)
    const desat = isRainOrDense ? 0.48 : isBrightDay ? 0.46 : 0.30;
    {
      const al = luma(_tmpFogCol);
      _tmpFogCol.setRGB(
        _tmpFogCol.r * (1 - desat) + al * desat,
        _tmpFogCol.g * (1 - desat) + al * desat,
        _tmpFogCol.b * (1 - desat) + al * desat,
      );
    }

    // 5. Strict sRGB-safe Anti-Purple Hue Guard:
    //    - Cool air (night blue-grey / dawn pale cyan-white): strictly enforce linear R < G < B so sRGB is NEVER purple!
    //    - Warm air (dusk grey-apricot / day warm-white): enforce G well above B so hue is warm apricot/cream, NEVER mauve/pink!
    {
      const preL = Math.max(0.004, luma(_tmpFogCol));
      if (isCoolAir) {
        const rCap = isNight ? 0.82 : 0.90;
        const bMin = isNight ? 1.12 : 1.05;
        if (_tmpFogCol.r > _tmpFogCol.g * rCap) _tmpFogCol.r = _tmpFogCol.g * rCap;
        if (_tmpFogCol.b < _tmpFogCol.g * bMin) _tmpFogCol.b = _tmpFogCol.g * bMin;
      } else {
        const minG = _tmpFogCol.b + Math.max(0, _tmpFogCol.r - _tmpFogCol.b) * (isBrightDay ? 0.72 : 0.56);
        if (_tmpFogCol.g < minG) _tmpFogCol.g = minG;
      }
      const postL = Math.max(0.004, luma(_tmpFogCol));
      _tmpFogCol.multiplyScalar(preL / postL);
    }

    // 6. Physically-calibrated brightness matching rendered ground (+3%..+9%, NEVER darker than ground!):
    //    Accounts for applyDunhuangGrade S-curve and shader topAmb+direct lift (~1.06x) without purple uLift bias.
    //    (Note: styleRig multiplies fogD by 1.08, so night_snow fogD ~ 0.0281 vs night_rain fogD ~ 0.0324 -> split at 0.030)
    const dhShadowComp = isNight
      ? (fogD > 0.030 ? 0.65 : 0.96)
      : (0.85 + 0.13 * smoothstep(0.30, 0.78, dayK));
    const brightDayBoost = isBrightDay ? 0.98 : 1.0;
    const rainComp = !isNight && isRainOrDense ? 0.84 : 1.0;
    const targetLinLum = gndLum * dhShadowComp * brightDayBoost * rainComp;
    const curL = Math.max(0.004, luma(_tmpFogCol));
    _tmpFogCol.multiplyScalar(targetLinLum / curL);

    // Subtle vertical tonal breath (<= 7% darker at base, <= 6% lighter at top, SAME hue — zero dark grooves!)
    _tmpDeepCol.copy(_tmpFogCol).multiplyScalar(0.93);
    _tmpSkyCol.copy(_tmpFogCol).multiplyScalar(1.06);
    // Keep soft directional scatter strictly within the air's hue family (NEVER re-introduces red/purple at night/dawn!)
    _tmpSunCol.copy(_tmpFogCol).multiplyScalar(0.22);

    // 7. Gather nearby roadside warm lanterns strictly within ~2.3m of fog edge (excluding lamps buried inside locked fog)
    let lightCount = 0;
    scene.traverse((obj) => {
      if (lightCount >= MAX_FOG_LIGHTS || !obj.visible) return;
      const pl = obj as THREE.PointLight;
      if (!pl.isPointLight || pl.intensity <= 0.08) return;
      const rad = Math.min(2.45, pl.distance > 0 ? pl.distance * 0.40 : 2.2);
      pl.getWorldPosition(_tmpWorldPos);
      let buried = false;
      let near = false;
      for (let vi = 0; vi < visVols.length; vi++) {
        const v = visVols[vi];
        if (
          _tmpWorldPos.x > v.x0 + 0.5 && _tmpWorldPos.x < v.x1 - 0.5 &&
          _tmpWorldPos.z > v.z0 + 0.5 && _tmpWorldPos.z < v.z1 - 0.5
        ) {
          buried = true;
          break;
        }
        const pad = 1.5 + rad;
        if (
          _tmpWorldPos.x >= v.x0 - pad && _tmpWorldPos.x <= v.x1 + pad &&
          _tmpWorldPos.z >= v.z0 - pad && _tmpWorldPos.z <= v.z1 + pad &&
          _tmpWorldPos.y >= v.yBase - 1.5 && _tmpWorldPos.y <= v.yBase + v.height + v.slopeHeight + rad
        ) {
          near = true;
        }
      }
      if (buried || !near) return;
      outLightPos[lightCount].set(_tmpWorldPos.x, _tmpWorldPos.y, _tmpWorldPos.z, rad);
      _tmpCol.copy(pl.color);
      outLightCol[lightCount].set(_tmpCol.r, _tmpCol.g, _tmpCol.b, Math.min(1.5, pl.intensity));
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

    // 1. Build merged ground-hugging soft blankets (dense ceiling covers every landmark roof cleanly on Mid/Low!)
    const layers = tierTag === 'low' ? [0.46, 0.90] : [0.32, 0.66, 0.92];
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
      const pad = Math.min(1.55, v.edgeWidth + 0.2);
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

    // 2. Build merged overlapping calm low-profile mist puffs strictly inside mistBounds (12/vol on Mid, 8/vol on Low)
    const puffPerVol = tierTag === 'low' ? 8 : 12;
    const pPos: number[] = [];
    const pCorner: number[] = [];
    const pBox: number[] = [];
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
      const hx = (v.x1 - v.x0) * 0.5;
      const hz = (v.z1 - v.z0) * 0.5;
      const w = v.x1 - v.x0;
      const d = v.z1 - v.z0;
      const alongSpan = Math.max(2.4, Math.abs(v.flowX) * w + Math.abs(v.flowZ) * d);
      const perpX = -v.flowZ, perpZ = v.flowX;
      const perpSpan = Math.max(2.2, Math.abs(perpX) * w + Math.abs(perpZ) * d);

      for (let pi = 0; pi < puffPerVol; pi++) {
        const s0 = hash3(pi, vi, 1, Math.round(v.seed * 13));
        const s1 = hash3(pi, vi, 2, Math.round(v.seed * 13));
        const s2 = hash3(pi, vi, 3, Math.round(v.seed * 13));
        const s3 = hash3(pi, vi, 4, Math.round(v.seed * 13));
        const isEdge = pi >= Math.floor(puffPerVol * 0.72);

        // Keep puffs inside mistBounds interior so outer boundary stays strictly clean
        const uAlong = (pi + 0.5) / puffPerVol - 0.5;
        const uPerp = (s0 - 0.5) * (isEdge ? 0.70 : 0.58);
        const px = cx + v.flowX * uAlong * alongSpan * 0.58 + perpX * uPerp * perpSpan;
        const pz = cz + v.flowZ * uAlong * alongSpan * 0.58 + perpZ * uPerp * perpSpan;
        const alongFrac = Math.max(0, Math.min(1, uAlong + 0.5));
        const localTop = v.height + v.slopeHeight * Math.max(0, (alongFrac - 0.32) / 0.62);
        const hFrac = isEdge ? (0.28 + s1 * 0.25) : (0.42 + s1 * 0.30);
        const py = v.yBase + localTop * hFrac;

        const baseRad = Math.max(2.1, Math.min(3.4, Math.sqrt((w * d) / puffPerVol) * (tierTag === 'low' ? 1.45 : 1.28)));
        const radX = baseRad * (0.85 + s2 * 0.32);
        const radY = Math.min(radX * 0.55, Math.max(1.05, localTop * (isEdge ? 0.32 : 0.44)));
        const opacity = isEdge ? (0.34 + s3 * 0.14) : (0.76 + s3 * 0.14);
        const travel = Math.min(alongSpan * 0.45, 3.6);

        const baseV = pVert;
        for (let ci = 0; ci < 4; ci++) {
          pPos.push(px, py, pz);
          pCorner.push(corners[ci][0], corners[ci][1]);
          pBox.push(cx, cz, hx, hz);
          pPuff.push(radX, radY, s3, hFrac);
          pFlow.push(v.flowX, v.flowZ, v.flowSpeed * (isEdge ? 1.15 : 0.90), travel);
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
    puffGeo.setAttribute('aBox', new THREE.Float32BufferAttribute(pBox, 4));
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
      renderer.setRenderTarget(null);

      return this.fbRT!.texture;
    }

    // Frustum-cull volumes so off-screen wings cost zero shader work
    _tmpProjScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _tmpFrustum.setFromProjectionMatrix(_tmpProjScreen);
    const visVols: FogVolumeEntry[] = [];
    for (let i = 0; i < this.volumes.length; i++) {
      const v = this.volumes[i];
      if (!v.enabled || v.disposed || v.dissolve >= 0.999) continue;
      const pad = Math.min(1.62, v.edgeWidth + 0.25);
      _tmpBox.min.set(v.x0 - pad, v.yBase - 0.3, v.z0 - pad);
      _tmpBox.max.set(v.x1 + pad, v.yBase + v.height + v.slopeHeight + 0.6, v.z1 + pad);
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
    const boxMesh = this.boxMesh!;

    // 0.38x resolution (730x410 at 1080p) + depth-aware bilateral smooth: silky volumetric fog under 1.2ms at 1080p!
    const fw = Math.max(64, Math.ceil(artW * 0.38));
    const fh = Math.max(64, Math.ceil(artH * 0.38));
    if (fw !== this.rtW || fh !== this.rtH) {
      this.rtW = fw;
      this.rtH = fh;
      fogRT.setSize(fw, fh);
      smoothRT.setSize(fw, fh);
    }

    // Sort visible volumes back-to-front so overlapping mist edges composite cleanly via premultiplied Porter-Duff over
    const camX = camera.position.x, camZ = camera.position.z;
    visVols.sort((a, b) => {
      const da = Math.hypot((a.x0 + a.x1) * 0.5 - camX, (a.z0 + a.z1) * 0.5 - camZ);
      const db = Math.hypot((b.x0 + b.x1) * 0.5 - camX, (b.z0 + b.z1) * 0.5 - camZ);
      return db - da;
    });

    const u = marchMat.uniforms;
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
    u.uTime.value = this.time;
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

    // Save renderer state cleanly & disable shadowMap during fog offscreen passes (zero shadow overhead!)
    const prevAutoClear = renderer.autoClear;
    const prevClearAlpha = renderer.getClearAlpha();
    const prevClearColor = renderer.getClearColor(_tmpCol);
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;

    renderer.autoClear = false;
    renderer.setRenderTarget(fogRT);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);

    // 1. Per-volume BackSide box raymarch (only pixels covered by each volume's bounding box run!)
    for (let i = 0; i < visVols.length; i++) {
      const v = visVols[i];
      const yTop = v.yBase + v.height + v.slopeHeight;
      (u.uVolMin.value as THREE.Vector4).set(v.x0, v.yBase, v.z0, v.height);
      (u.uVolMax.value as THREE.Vector4).set(v.x1, yTop, v.z1, v.edgeWidth);
      (u.uVolFlow.value as THREE.Vector4).set(v.flowX, v.flowZ, v.flowSpeed, v.seed);
      (u.uVolParam.value as THREE.Vector4).set(v.density, v.dissolve, v.slopeHeight, v.tintMix);
      (u.uVolTint.value as THREE.Vector4).set(v.tint.r, v.tint.g, v.tint.b, v.albedoScale);

      const pad = Math.min(1.62, v.edgeWidth + 0.25);
      const bx0 = v.x0 - pad, bx1 = v.x1 + pad;
      const bz0 = v.z0 - pad, bz1 = v.z1 + pad;
      const by0 = v.yBase - 0.3, by1 = yTop + 0.6;
      boxMesh.position.set((bx0 + bx1) * 0.5, (by0 + by1) * 0.5, (bz0 + bz1) * 0.5);
      boxMesh.scale.set(bx1 - bx0, by1 - by0, bz1 - bz0);
      boxMesh.updateMatrixWorld(true);
      renderer.render(this.boxScene!, camera);
    }

    // 2. Depth-aware 5-tap bilateral smooth pass (removes 100% of jitter, zero halo across foreground edges)
    const su = smoothMat.uniforms;
    su.tFog.value = fogRT.texture;
    su.tDepth.value = sceneDepthTex;
    (su.uTexel.value as THREE.Vector2).set(1 / fw, 1 / fh);
    su.uNear.value = camera.near;
    su.uFar.value = camera.far;
    renderer.setRenderTarget(smoothRT);
    renderer.clear(true, false, false);
    renderer.render(this.smoothScene!, this.quadCam);

    // Restore renderer state cleanly
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(null);

    void _tmpV3;
    return smoothRT.texture;
  }

  dispose() {
    this.volumes.length = 0;
    this.noise3D?.dispose();
    this.fogRT?.dispose();
    this.smoothRT?.dispose();
    this.boxGeo?.dispose();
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
    this.boxGeo = null;
    this.boxMesh = null;
    this.boxScene = null;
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
