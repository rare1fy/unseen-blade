// Natural Cinematic Volumetric Thunderclouds & Smooth Atmospheric Sky (WebGL1 / GLSL ES 1.00 compatible)
// Adaptive two-stage raymarcher (coarse empty-air skip -> fine 1.8-3.0m in-cloud marching = ZERO step-slicing dots!)
// Split into two lean stage shaders (STAGE_TOP=0 for Phase 1 / Smoke / 3-Layer Cloud Punch; STAGE_TOP=1 for Hero Hold / Phase 2 Cloud Sea & 3-Layer Cumulonimbus Ring)
// so D3D11 FXC compiles in ~1.5s while rendering true solid-core 2-scale cauliflower cumulonimbus towers, 3 monumental fire-lit smoke columns,
// dark-silhouette in-cloud lightning, and GPU-baked unified 3-tier panoramas!
import * as THREE from 'three';
import { compileWarmup } from '../engine/shaderWarmup';
import { QUALITY, type Tier } from './quality';
import { halfFloatOk } from './bloomMips';

export interface CloudBoltLight {
  x: number;
  y: number;
  z: number;
  radius: number;
  power: number;
  age: number;
  life: number;
}

export interface VolumetricCloudConfig {
  /** World Y of the flat thundercloud base / cloud sea level */
  cloudY: number;
  /** 0 = Phase 1 / Ascent / Cloud-Punch storm deck; 1 = Hero Hold cloud sea + giant thunderheads + crater; 2 = Phase 2 top-down flowing cloud sea + horizon peaks */
  mode: number;
  /** 0..1 intensity of fly-through cloud punch around terrace + camera */
  punchAmt: number;
  /** 0..1 upper moonlight & crepuscular shafts breaking through the parting cloud top */
  breakout: number;
  /** 0..1 warm fire-sea underlight strength */
  fireGlow: number;
  /** 0..1 rim / silver-lining light strength on upper cloud crests */
  duskRim: number;
  /** 0..1 cloud visibility (fades cleanly to 0 during post-boss descent) */
  opacity: number;
  /** Continuous horizontal drift speed (m/s) */
  driftSpeed: number;
  /** World Y of the burning fire sea below (for smooth vertical falloff of warm underlight) */
  fireSeaY: number;
  /** Sky & Air-Color mood: 0 = Phase 1 fire-lit dark navy storm, 1 = Cloud interior lead blue-grey, 2 = Above-clouds moonlit slate-blue night */
  skyMood: number;
  /** Natural pinpoint stars in upper clear night sky (0..1) */
  stars: number;
  /** Center XZ of the rising pillar / terrace */
  pillarX: number;
  pillarZ: number;
  /** Force tier override for QA tier comparison screenshots ('auto' follows QUALITY.tier) */
  tierOverride: 'auto' | 'high' | 'mid' | 'low';
  /** 28b: 0..1 multiplier for moon disc & shafts (0 hides moon completely for dark storm clifftop/ascent). Default 1. */
  moonVis?: number;
  /** 28c: 0..1 storm flash & glare cap (0 = original 8409f94 defaults for shared callers; 1 = Temple storm-capped clouds). Default 0. */
  stormFlashCap?: number;
}

export interface VolumetricSkyHook {
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, targetRt: THREE.WebGLRenderTarget, time: number): void;
  isVolumetricActive(renderer?: THREE.WebGLRenderer): boolean;
  /** Precompile all shader variants needed for the current tier + lower fallback tier during room loading transition. */
  prewarm?(renderer: THREE.WebGLRenderer, targetRt: THREE.WebGLRenderTarget): Promise<void> | void;
  getSkyMood?(): number;
  /** Optional stage-driven color grading params strictly for Mint (`[enabled, heat, flash, hold]`). Undefined everywhere else. */
  getMintGrade?(): [number, number, number, number];
  /** Optional stage-driven air params strictly for Mint (`[heatShimmer, copperGlow, nanggongSurge, 0]`). Undefined everywhere else. */
  getMintAir?(): [number, number, number, number];
}

/** Global single active hook read by post.ts (null in every non-volumetric room -> 0 overhead). */
export const VOLUMETRIC_SKY: { active: VolumetricSkyHook | null } = { active: null };

export function setVolumetricSky(hook: VolumetricSkyHook | null) {
  VOLUMETRIC_SKY.active = hook;
}

/** Canonical Moon direction above the clouds (upper-left / NNW so it frames Hero Hold, Freeze Frame with >=4% edge margin, and Phase-2 cleanly). */
export const TEMPLE_MOON_DIR = new THREE.Vector3(-0.22, 0.215, -0.951).normalize();

// Pre-baked 256x256 tileable value-noise texture (WebGL1/WebGL2 safe, LinearFilter + RepeatWrapping):
// R = val(x, y), G = val((x+37)&255, (y+17)&255) for single-tap hardware-interpolated 2D/3D value noise.
// Eliminates 8x hash31 ALU expansion inside raymarch loops so ANGLE D3D11 FXC compiles every cloud shader in < 1.5s!
let sharedCloudNoiseTex: THREE.DataTexture | null = null;
function getCloudNoiseTex(): THREE.DataTexture {
  if (sharedCloudNoiseTex) return sharedCloudNoiseTex;
  const N = 256;
  const vals = new Uint8Array(N * N);
  let s = 0x51a7c3d9;
  for (let i = 0; i < N * N; i++) {
    s = (Math.imul(s ^ (s >>> 15), 0x85ebca6b) + 0x9e3779b9) >>> 0;
    s = Math.imul(s ^ (s >>> 13), 0xc2b2ae35) >>> 0;
    vals[i] = ((s ^ (s >>> 16)) >>> 24) & 0xff;
  }
  const rgba = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const idx = (y * N + x) * 4;
      rgba[idx] = vals[y * N + x];
      rgba[idx + 1] = vals[((y + 17) & 255) * N + ((x + 37) & 255)];
      rgba[idx + 2] = vals[((y + 73) & 255) * N + ((x + 113) & 255)];
      rgba[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(rgba, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  sharedCloudNoiseTex = tex;
  return tex;
}

const FULL_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const SKY_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.99999, 1.0);
}
`;

const PANO_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.99998, 1.0);
}
`;

// Smooth Natural Atmospheric Sky (WebGL1 / GLSL ES 1.00)
const SKY_FS = `
precision highp float;
uniform vec2 uRes;
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform vec3 uMoonDir;
uniform float uTanHalfFov, uAspect, uShiftY, uSkyMood, uStars, uTime, uBreakout, uTarget8Bit, uMoonVis;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

float triDither(vec2 p) {
  float a = fract(0.7548776662 * p.x + 0.5698402909 * p.y);
  float b = fract(0.7548776662 * (p.x + 37.0) + 0.5698402909 * (p.y + 19.0));
  return a + b - 1.0;
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm2(vec2 p) {
  float v = 0.0;
  v += 0.54 * vnoise2(p);
  v += 0.30 * vnoise2(p * 2.07 + vec2(11.3, 4.7));
  v += 0.16 * vnoise2(p * 4.21 + vec2(23.1, 17.9));
  return v;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rayDir = normalize(
    uCamFwd
    + uCamRight * (ndc.x * uTanHalfFov * uAspect)
    + uCamUp * ((ndc.y + uShiftY) * uTanHalfFov)
  );
  float y = rayDir.y;

  float cloudW = 1.0 - min(1.0, abs(uSkyMood - 1.0));
  float topW   = clamp(uSkyMood - 1.0, 0.0, 1.0);
  float p1W    = clamp(1.0 - uSkyMood, 0.0, 1.0);

  // ── 1. Nocturnal Atmospheric Sky Gradients ──
  // Phase 1: Pure near-black deep steel-navy to dark charcoal (fire_smoke_column_night.jpg — ZERO red/purple/magenta/pink on the sky itself!)
  vec3 p1Ground = vec3(0.010, 0.009, 0.007);
  vec3 p1Hor    = vec3(0.010, 0.013, 0.016);
  vec3 p1Mid    = vec3(0.005, 0.009, 0.014);
  vec3 p1Top    = vec3(0.003, 0.006, 0.011);

  // Cloud interior: Pure lead blue-grey storm air (ZERO purple)
  vec3 clGround = vec3(0.009, 0.014, 0.021);
  vec3 clHor    = vec3(0.026, 0.036, 0.050);
  vec3 clMid    = vec3(0.018, 0.026, 0.038);
  vec3 clTop    = vec3(0.009, 0.015, 0.024);

  // Above clouds (Hold & Phase 2): Low-saturation deep steel-blue moonlit night matching Title Screen!
  // Strict value hierarchy: Moon > Lit Cloud Tops > Moon Halo > Sky > Shadowed Cloud Bottoms
  vec3 topGround = vec3(0.009, 0.015, 0.024);
  vec3 topHor    = vec3(0.024, 0.038, 0.058);
  vec3 topMid    = vec3(0.010, 0.018, 0.033);
  vec3 topZenith = vec3(0.003, 0.006, 0.014);

  vec3 cGround = p1Ground * p1W + clGround * cloudW + topGround * topW;
  vec3 cHor    = p1Hor    * p1W + clHor    * cloudW + topHor    * topW;
  vec3 cMid    = p1Mid    * p1W + clMid    * cloudW + topMid    * topW;
  vec3 cTop    = p1Top    * p1W + clTop    * cloudW + topZenith * topW;

  vec3 col = mix(cGround, cHor, smoothstep(-0.16, 0.01, y));
  col = mix(col, cMid, smoothstep(0.01, 0.24, y));
  col = mix(col, cTop, smoothstep(0.22, 0.72, y));

  float horBand = exp(-abs(y - 0.010) * 11.0);
  float northBias = smoothstep(-0.3, 0.9, -rayDir.z);
  // Phase 1: Soft, organically rolled distant fire-valley horizon glow (NO straight horizontal cutoff bar!)
  float azSky = atan(rayDir.x, -rayDir.z);
  float fireAzFocus = exp(-pow((azSky + 0.04) / 0.72, 2.0)) * 0.72 + exp(-pow((azSky - 0.42) / 0.48, 2.0)) * 0.35;
  float softVertGlow = exp(-pow((y + 0.025) / 0.075, 2.0)) * smoothstep(0.14, -0.02, y);
  col += p1W * vec3(0.042, 0.016, 0.002) * softVertGlow * fireAzFocus * northBias;
  // Above clouds: restrained cool steel-blue horizon air
  col += topW * vec3(0.010, 0.018, 0.028) * horBand * (0.55 + 0.45 * northBias);

  // Delicate high-altitude wispy veil clouds in clear moonlit sky
  if (topW > 0.05 && y > 0.10 && uMoonVis > 0.01) {
    vec2 skyUv = rayDir.xz / max(0.18, y + 0.16);
    float wisp = fbm2(skyUv * 1.05 + vec2(-uTime * 0.008, uTime * 0.003));
    float wispMask = smoothstep(0.56, 0.85, wisp) * smoothstep(0.10, 0.26, y) * (1.0 - smoothstep(0.54, 0.88, y));
    float mCosW = max(0.0, dot(rayDir, uMoonDir));
    vec3 wispCol = mix(vec3(0.012, 0.020, 0.032), vec3(0.09, 0.13, 0.19), pow(mCosW, 3.0));
    col += wispCol * wispMask * topW * 0.30 * uMoonVis;
  }

  // ── 2. Natural pinpoint stars (smooth radial Gaussian sub-pixel dots, ZERO blocks!) ──
  float starVis = uStars * smoothstep(0.07, 0.28, y) * (1.0 - cloudW * 0.96) * (1.0 - p1W * 0.45);
  if (starVis > 0.01) {
    float az = atan(rayDir.x, -rayDir.z);
    float el = asin(clamp(y, -1.0, 1.0));
    vec2 sp = vec2(az * 72.0, el * 72.0);
    vec2 sid = floor(sp);
    vec2 sf = fract(sp) - 0.5;
    float rnd = hash21(sid);
    if (rnd > 0.966) {
      vec2 j = (vec2(hash21(sid + 13.7), hash21(sid + 41.3)) - 0.5) * 0.52;
      float d2 = dot(sf - j, sf - j);
      float sz = mix(0.0036, 0.010, (rnd - 0.966) / 0.034);
      float dotGlow = exp(-d2 / max(0.0008, sz));
      float twinkle = 0.74 + 0.26 * sin(uTime * (1.6 + rnd * 2.4) + rnd * 62.0);
      vec3 sCol = mix(vec3(0.68, 0.80, 0.98), vec3(1.00, 0.94, 0.84), hash21(sid + 77.1));
      col += sCol * dotGlow * twinkle * starVis * (0.55 + 1.05 * ((rnd - 0.966) / 0.034));
    }
  }

  // ── 3. Luminous Soft Moon Disc + Atmospheric Halo + Lunar Corona (月华) ──
  float moonVis = clamp(topW + uBreakout * 0.65, 0.0, 1.0) * uMoonVis;
  if (moonVis > 0.01) {
    float mCos = dot(rayDir, uMoonDir);
    float mAng = acos(clamp(mCos, -1.0, 1.0));
    float disc = 1.0 - smoothstep(0.020, 0.029, mAng);
    vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec3 mUp = cross(uMoonDir, mRight);
    vec2 mUv = vec2(dot(rayDir - uMoonDir, mRight), dot(rayDir - uMoonDir, mUp)) / 0.029;
    float mare = fbm2(mUv * 2.6 + vec2(3.1, 1.7));
    float limb = 1.0 - 0.16 * clamp(dot(mUv, mUv), 0.0, 1.0);
    vec3 discCol = vec3(1.60, 1.72, 1.88) * (0.78 + 0.22 * mare) * limb;
    float innerHalo = exp(-mAng * 18.5) * 0.30;
    float outerHalo = exp(-mAng * 5.0) * 0.075;
    float coronaIn  = exp(-pow((mAng - 0.074) / 0.024, 2.0));
    float coronaOut = exp(-pow((mAng - 0.126) / 0.038, 2.0));
    vec2 cUv = rayDir.xz / max(0.14, y + 0.18);
    float thinVeil = smoothstep(0.32, 0.74, fbm2(cUv * 1.55 + vec2(-uTime * 0.016, 0.0)));
    vec3 coronaCol = vec3(0.26, 0.22, 0.16) * coronaIn * 0.16 + vec3(0.09, 0.20, 0.32) * coronaOut * 0.12;

    vec3 moonLight = discCol * disc
      + vec3(0.46, 0.60, 0.76) * innerHalo
      + vec3(0.14, 0.24, 0.38) * outerHalo
      + coronaCol * (0.42 + 0.58 * thinVeil);
    col += moonLight * moonVis;
  }

  // ── 4. Smooth Volumetric Crepuscular Light Shafts (天光) + Floating Dust Motes ──
  float shaftVis = clamp(uBreakout * 0.90 + topW * 0.28, 0.0, 1.0) * uMoonVis;
  if (shaftVis > 0.02) {
    float mCos = max(0.0, dot(rayDir, uMoonDir));
    vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec3 mUp = cross(uMoonDir, mRight);
    vec2 mDelta = vec2(dot(rayDir, mRight), dot(rayDir, mUp));
    float rayAng = atan(mDelta.y, mDelta.x);
    float rayR = length(mDelta);
    float r1 = smoothstep(0.36, 0.88, vnoise2(vec2(rayAng * 4.6 + uTime * 0.030, 1.7)));
    float r2 = smoothstep(0.44, 0.92, vnoise2(vec2(rayAng * 9.8 - uTime * 0.022, 5.3)));
    float downward = smoothstep(0.24, -0.52, mDelta.y / max(0.08, rayR));
    float radialEnv = smoothstep(0.035, 0.15, rayR) * exp(-rayR * 2.25);
    float beam = (r1 * 0.58 + r2 * 0.42) * radialEnv * (0.28 + 0.72 * downward) * pow(mCos, 1.5);
    vec2 dustUv = ndc * vec2(uAspect, 1.0) * 18.0 + vec2(uTime * 0.12, -uTime * 0.18);
    float dust = pow(vnoise2(dustUv) * vnoise2(dustUv * 2.1 + vec2(7.1, 3.3)), 2.4);
    vec3 shaftCol = mix(vec3(0.16, 0.28, 0.42), vec3(0.36, 0.32, 0.28), uBreakout * 0.35);
    col += shaftCol * beam * (0.48 + 0.65 * dust) * shaftVis * (0.34 + 0.66 * uBreakout);
  }

  if (uTarget8Bit > 0.5) {
    col = max(vec3(0.0), col + vec3(triDither(gl_FragCoord.xy) * (0.85 / 255.0)));
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

// Shared ultra-lean GLSL helpers for both stage shaders
const CLOUD_COMMON_GLSL = `
precision highp float;

#if !defined(BAKE_PANO) && !defined(BAKE_SEA)
uniform sampler2D tDepth;
#endif
uniform sampler2D tNoise;
uniform vec2 uCloudRes;
uniform vec3 uCamPos, uCamRight, uCamUp, uCamFwd;
uniform vec3 uMoonDir;
uniform float uTanHalfFov, uAspect, uShiftY, uNear, uFar;
uniform float uTime, uCloudY, uMode, uPunchAmt, uBreakout, uFireGlow, uDuskRim, uOpacity, uDriftSpeed, uFireSeaY, uSkyMood, uEncodeSqrt, uMoonVis, uStormCap;
uniform vec2 uPillarXZ;
uniform int uSteps;
uniform int uLightSteps;
uniform float uFirePulse;
uniform vec4 uBoltPos[4];
uniform vec4 uBoltPow[4];
uniform vec4 uSlashAB;
uniform vec4 uSlashParam;
varying vec2 vUv;

#if !defined(BAKE_PANO) && !defined(BAKE_SEA)
float linDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(0.0001, uFar + uNear - z * (uFar - uNear));
}
#endif

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

float r2Jitter(vec2 p) {
  return fract(0.7548776662 * p.x + 0.5698402909 * p.y);
}

float triDither(vec2 p) {
  float a = fract(0.7548776662 * p.x + 0.5698402909 * p.y);
  float b = fract(0.7548776662 * (p.x + 37.0) + 0.5698402909 * (p.y + 19.0));
  return a + b - 1.0;
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return texture2D(tNoise, (i + f + 0.5) * (1.0 / 256.0)).r;
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 uv = (i.xy + vec2(37.0, 17.0) * i.z) + f.xy;
  vec2 rg = texture2D(tNoise, (uv + 0.5) * (1.0 / 256.0)).rg;
  return mix(rg.r, rg.g, f.z);
}

// Plump spherical cauliflower lobe shaper spanning FULL [0, 1] (mean ~0.48 instead of 0.71 -> crisp deep crevices + plump convex domes!)
float billowDome(float n) {
  float b = 1.0 - abs(n * 2.0 - 1.0);
  return smoothstep(0.08, 0.92, pow(b, 0.72));
}

// Two-scale + subtle fine 3D cauliflower FBM (returns vec2(sculpt, crevice))
// Tightened 3rd-octave weight (0.10) gives plump crisp cumulus silhouettes without furry wool fringes!
// Under MID_TIER (1/3 res), 3rd octave is sub-Nyquist so compile-time 2-octave saves 33% 3D noise cost with zero FXC branch bloat!
vec2 cumulusDetail(vec3 p) {
  float n0 = vnoise3(p);
  float n1 = vnoise3(p * 2.25 + vec3(13.7, 5.2, 19.1));
  float b0 = billowDome(n0);
  float b1 = billowDome(n1);
#ifdef MID_TIER
  return vec2(b0 * 0.58 + b1 * 0.42, clamp(b0 * 0.52 + b1 * 0.48, 0.0, 1.0));
#else
  float n2 = vnoise3(p * 4.35 + vec3(29.3, 17.8, 7.4));
  float b2 = billowDome(n2);
  return vec2(b0 * 0.52 + b1 * 0.38 + b2 * 0.10, clamp(b0 * 0.52 + b1 * 0.48, 0.0, 1.0));
#endif
}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  float denom = max(0.08, 1.0 + g2 - 2.0 * g * cosTheta);
  return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
}
`;

// ──────────────────────────────────────────────────────────────────────────
// SHADER A: PHASE 1 (LOW STRUCTURED STORM DECK + 3 GIANT FIRE-SMOKE COLUMNS) & CLOUD PUNCH (3-LAYER PARALLAX)
// ──────────────────────────────────────────────────────────────────────────
const CLOUD_P1_FS_BODY = CLOUD_COMMON_GLSL + `
// Returns vec4(macro 0..1.35, hNorm 0..1, layerTag: 0=fg sil / 0.5=mid / 1=deep, isSmoke: 0 or 1)
vec4 evalP1Macro(vec3 p, float tRay, float viewUp) {
  vec3 pd = p + vec3(-uTime * uDriftSpeed, 0.0, uTime * uDriftSpeed * 0.10);
  float macro = 0.0;
  float hOut = 0.5;
  float zTag = 0.5;
  float isSmoke = 0.0;

  // A) Phase 1 Low Looming Chunky Structured Storm Clouds (storm_night_structured.jpg / storm_night_cumulonimbus.jpg)
  // Uses true 0..1 noise coverage (mean 0.5) so chunky dark storm blocks alternate cleanly with near-black deep navy sky fissures!
  float deckKeep = (1.0 - smoothstep(0.18, 0.62, uPunchAmt)) * (1.0 - uBreakout * smoothstep(0.15, 0.82, viewUp));
  if (deckKeep > 0.01 && tRay > 20.0) {
    float pBaseY = uCloudY - 1.5; // ~18.5m in Phase 1: looms overhead ABOVE the ruined hall roof & lets 3 smoke columns rise cleanly into its base!
    float hLow = p.y - pBaseY;
    if (hLow >= -8.0 && hLow <= 68.0) {
      float w1 = vnoise2(pd.xz * 0.022 + vec2(2.3, -1.8));
      float w2 = vnoise2(pd.xz * 0.055 + vec2(-4.1, 6.2));
      float w3 = vnoise2(pd.xz * 0.110 + vec2(8.4, -3.7));
      float b1 = billowDome(w1);
      float b2 = billowDome(w2);
      float mam = 2.0 + b2 * 5.2 + b1 * 3.0;
      float topH = 22.0 + (w1 * 0.65 + w2 * 0.35) * 38.0;
      float hN = clamp((hLow + mam * 0.45) / max(16.0, topH), 0.0, 1.0);
      float botCut = smoothstep(-mam, 2.4, hLow);
      float topCut = 1.0 - smoothstep(topH - 7.0, topH + 4.0, hLow);
      float farCam = smoothstep(22.0, 44.0, tRay);
      // True 0..1 cluster mask: ~52% chunky structured storm clouds + ~48% open dark navy sky rifts!
      float deckMask = w1 * 0.54 + w2 * 0.32 + w3 * 0.14;
      float deckCov = smoothstep(0.45, 0.72, deckMask + 0.05 * smoothstep(95.0, 185.0, tRay));
      macro = botCut * topCut * farCam * deckCov * 1.24 * deckKeep;
      hOut = hN;
    }
  }

  // B) Asymmetric Wind-Sheared Volumetric Smoke Plumes behind the temple (ref_sky/fire_smoke_column_night.jpg):
  //    Bounded physical height (22..32m — NEVER stretches to 90m cardboard ribbons when uCloudY=70m!),
  //    fire-lit ONLY at the bottom 5..7m, cooling rapidly into dark billowing cauliflower smoke dispersing upward!
  if (uFireGlow > 0.12 && uPunchAmt < 0.35 && p.z < -22.0 && p.z > -155.0) {
    float hSpanMain = clamp((uCloudY + 8.0) - uFireSeaY, 20.0, 30.0);
    float hRaw = p.y - uFireSeaY;
    if (hRaw > -2.0 && hRaw < hSpanMain + 8.0) {
      float smkEnv = 0.0;
      float smkH = 0.5;
      float windSway = sin(hRaw * 0.14 - uTime * 0.34) * 1.6;

      // Plume 1 (Main volumetric smoke column): root (-10, -68), billows wide and disperses softly upward
      float h1 = clamp(hRaw / hSpanMain, 0.0, 1.0);
      float v1 = smoothstep(-1.5, 2.2, hRaw) * (1.0 - smoothstep(0.62, 1.02, hRaw / hSpanMain));
      vec2 c1 = vec2(-10.0 + hRaw * 0.22 + h1 * h1 * 8.0 + windSway, -68.0 - hRaw * 0.08);
      float capSpread = smoothstep(0.42, 0.92, h1);
      vec2 r1 = vec2(mix(5.5, 16.0, pow(h1, 0.65)) + capSpread * 10.0, mix(5.2, 13.5, pow(h1, 0.68)) + capSpread * 5.0);
      vec2 rel1 = (p.xz - c1) / r1;
      float d1 = length(rel1);
      float n1a = vnoise3(vec3(p.x * 0.075, p.y * 0.088 - uTime * 0.32, p.z * 0.075));
      float n1b = vnoise3(vec3(p.x * 0.165, p.y * 0.185 - uTime * 0.48, p.z * 0.165) + vec3(7.3, 2.1, 11.4));
      float bump1 = ((billowDome(n1a) * 0.55 + n1a * 0.45) * 0.62 + (billowDome(n1b) * 0.55 + n1b * 0.45) * 0.38 - 0.50) * 0.72;
      float e1 = (1.0 - smoothstep(0.28, 1.18, d1 + bump1)) * v1 * mix(1.05, 0.52, capSpread);
      if (e1 > smkEnv) { smkEnv = e1; smkH = h1; }

      // Plume 2 (Secondary shorter smoke column right & deeper): root (36, -82), 0.68x height
      float hSpan2 = hSpanMain * 0.68;
      if (hRaw < hSpan2 + 5.0) {
        float h2 = clamp(hRaw / hSpan2, 0.0, 1.0);
        float v2 = smoothstep(-1.5, 2.0, hRaw) * (1.0 - smoothstep(0.58, 1.00, hRaw / hSpan2));
        vec2 c2 = vec2(36.0 + hRaw * 0.18 + h2 * h2 * 5.5 + windSway * 0.7, -82.0 - hRaw * 0.06);
        vec2 r2 = vec2(mix(4.2, 11.5, pow(h2, 0.65)), mix(4.0, 9.8, pow(h2, 0.68)));
        float d2 = length((p.xz - c2) / r2);
        float n2 = vnoise3(vec3(p.x * 0.095, p.y * 0.110 - uTime * 0.38, p.z * 0.095) + vec3(19.1, 4.7, 3.2));
        float bump2 = (billowDome(n2) * 0.55 + n2 * 0.45 - 0.50) * 0.68;
        float e2 = (1.0 - smoothstep(0.28, 1.14, d2 + bump2)) * v2 * mix(0.95, 0.48, h2);
        if (e2 > smkEnv) { smkEnv = e2; smkH = h2 * 0.80; }
      }

      // Plume 3 (Compact low smoldering plume far left): root (-42, -68), 0.52x height
      float hSpan3 = hSpanMain * 0.52;
      if (hRaw < hSpan3 + 4.0) {
        float h3 = clamp(hRaw / hSpan3, 0.0, 1.0);
        float v3 = smoothstep(-1.5, 2.0, hRaw) * (1.0 - smoothstep(0.55, 1.00, hRaw / hSpan3));
        vec2 c3 = vec2(-42.0 + hRaw * 0.16 + h3 * h3 * 4.0 - windSway * 0.5, -68.0 - hRaw * 0.05);
        vec2 r3 = vec2(mix(3.6, 8.8, pow(h3, 0.68)), mix(3.4, 7.6, pow(h3, 0.68)));
        float d3 = length((p.xz - c3) / r3);
        float n3 = vnoise3(vec3(p.x * 0.105, p.y * 0.120 - uTime * 0.42, p.z * 0.105) + vec3(31.4, 9.2, 15.8));
        float bump3 = (billowDome(n3) * 0.55 + n3 * 0.45 - 0.50) * 0.64;
        float e3 = (1.0 - smoothstep(0.26, 1.12, d3 + bump3)) * v3 * mix(0.90, 0.44, h3);
        if (e3 > smkEnv) { smkEnv = e3; smkH = h3 * 0.68; }
      }

      smkEnv *= smoothstep(0.35, 0.04, uPunchAmt) * smoothstep(0.12, 0.42, uFireGlow);
      if (smkEnv > 0.01) {
        float smkBlend = smoothstep(macro * 0.50, macro * 1.18 + 0.08, smkEnv);
        macro = max(macro, smkEnv);
        hOut = mix(hOut, smkH, smkBlend);
        zTag = mix(zTag, 0.2, smkBlend);
        isSmoke = smkBlend;
      }
    }
  }

  // C) 3-Layer Vertical-Parallax Stratified Storm Cloud Punch (9.0..12.6s):
  //    Horizontal wind-sheared cloud shelves (freqX < freqY) + fresh domain-warped seed -> ZERO face/skull pareidolia!
  //    Fast downward angular motion across 3 distinct parallax depths (near 54m/s, mid 38m/s, far 24m/s) so every 0.2s frame visibly rushes downward!
  if (uPunchAmt > 0.015 && tRay > 10.0 && tRay < 176.0) {
    float punchVis = smoothstep(0.02, 0.22, uPunchAmt);
    float tierK = tRay < 34.0 ? 0.0 : (tRay < 86.0 ? 0.5 : 1.0);
    float rushSpd = tierK < 0.25 ? 54.0 : (tierK < 0.75 ? 38.0 : 24.0);
    float freqX   = tierK < 0.25 ? 0.036 : (tierK < 0.75 ? 0.024 : 0.017);
    float freqY   = tierK < 0.25 ? 0.095 : (tierK < 0.75 ? 0.064 : 0.044);
    float windX   = (mix(2.4, 14.5, uStormCap) - tierK * mix(1.1, 4.5, uStormCap)) * uTime;
    // Moving +Y in sample space moves cloud features DOWNWARD on screen!
    vec3 pRush = vec3(p.x - windX - p.y * 0.22, p.y + uTime * rushSpd, p.z);
    vec2 q0 = vec2(pRush.x * freqX + pRush.z * freqX * 0.45, pRush.y * freqY) + vec2(47.3 + tierK * 19.7, 19.8 + tierK * 11.3);
    float warp = (vnoise2(q0 * 0.65 + vec2(13.4, 27.9)) - 0.5) * 1.15;
    float n1 = vnoise2(q0 + vec2(warp, warp * 0.35));
    float n2 = vnoise2(q0 * vec2(1.85, 2.25) + vec2(31.2 - tierK * 7.4, 53.7 + pRush.z * freqX * 0.9));
    float n3 = vnoise2(vec2(pRush.x * freqX * 2.9, pRush.y * freqY * 1.65) + vec2(71.5, 14.2));
    float cM = n1 * 0.52 + n2 * 0.34 + n3 * 0.14;

    // As breakout ramps 0->1 (emerging above cloud top), push storm wall cleanly downward below horizon!
    float breakDrop = uBreakout * smoothstep(-0.08, 0.52, viewUp - 0.18 + uBreakout * 0.42);
    float nearZone = smoothstep(10.0, 15.0, tRay) * (1.0 - smoothstep(27.0, 34.0, tRay));
    float midZone  = smoothstep(34.0, 44.0, tRay) * (1.0 - smoothstep(74.0, 86.0, tRay));
    float farZone  = smoothstep(86.0, 102.0, tRay) * (1.0 - smoothstep(152.0, 176.0, tRay));
    float zone = tierK < 0.25 ? nearZone : (tierK < 0.75 ? midZone : farZone);
    float baseCut = tierK < 0.25 ? mix(0.56, 0.42, uStormCap) : (tierK < 0.75 ? mix(0.44, 0.38, uStormCap) : 0.34);
    float cutT = mix(baseCut, 0.92, breakDrop);
    float pEnv = smoothstep(cutT, cutT + 0.22, cM) * zone * punchVis * (1.0 - uBreakout * 0.55) * 1.24;
    if (pEnv > macro) {
      macro = pEnv;
      // Soft top/bottom luminance gradient within each rushing storm shelf (bright moon-lit tops, deep undersides)
      float shelfH = fract(q0.y * 0.5 + n1 * 0.4);
      hOut = clamp(0.18 + shelfH * 0.44 + (cM - 0.42) * 0.75, 0.06, 0.96);
      zTag = tierK;
      isSmoke = 0.0;
    }
  }

  return vec4(clamp(macro, 0.0, 1.32), hOut, zTag, isSmoke);
}

void main() {
  if (uOpacity <= 0.01) { gl_FragColor = vec4(0.0); return; }

  vec3 rayOrig = uCamPos;
  vec3 rayDir;
  float sceneDist = 520.0;

#ifdef BAKE_PANO
  float azP = (vUv.x - 0.5) * 6.283185307;
  // Horizon-focused elevation mapping [-0.55, +1.15] rad (~97 deg) doubles vertical texel sharpness on clouds!
  float elP = mix(-0.55, 1.15, vUv.y);
  float cosEl = cos(elP);
  rayDir = normalize(vec3(sin(azP) * cosEl, sin(elP), -cos(azP) * cosEl));
  float viewUp = clamp((rayDir.y + 0.15) / 0.75, 0.0, 1.0);
#else
  vec2 ndc = vUv * 2.0 - 1.0;
  rayDir = normalize(uCamFwd + uCamRight * (ndc.x * uTanHalfFov * uAspect) + uCamUp * ((ndc.y + uShiftY) * uTanHalfFov));
  float dC = linDepth(texture2D(tDepth, vUv).r);
  float viewCos = max(0.05, dot(rayDir, uCamFwd));
  sceneDist = (dC >= uFar * 0.94 ? 520.0 : dC) / viewCos;
  float viewUp = clamp((ndc.y + 0.30) / 1.30, 0.0, 1.0);
#endif

  float yMin = uPunchAmt > 0.02 ? min(uCloudY - 38.0, rayOrig.y - 95.0) : min(uFireSeaY - 2.0, uCloudY - 18.0);
  float yMax = uPunchAmt > 0.02 ? max(uCloudY + 74.0, rayOrig.y + 60.0) : (uCloudY + 56.0);
  float tStart = uPunchAmt > 0.02 ? 4.0 : 20.0;
  float tEnd = min(sceneDist, uPunchAmt > 0.15 ? 188.0 : 235.0);

  if (abs(rayDir.y) > 0.0005) {
    float ty0 = (yMin - rayOrig.y) / rayDir.y;
    float ty1 = (yMax - rayOrig.y) / rayDir.y;
    tStart = max(tStart, min(ty0, ty1));
    tEnd = min(tEnd, max(ty0, ty1));
  } else if (rayOrig.y < yMin || rayOrig.y > yMax) {
    gl_FragColor = vec4(0.0);
    return;
  }
  if (tEnd <= tStart + 0.4) { gl_FragColor = vec4(0.0); return; }

  float cloudW = 1.0 - min(1.0, abs(uSkyMood - 1.0));
  float topW   = clamp(uSkyMood - 1.0, 0.0, 1.0);
  float p1W    = clamp(1.0 - uSkyMood, 0.0, 1.0);

  vec3 lightDir = normalize(mix(vec3(-0.34, 0.62, -0.70), uMoonDir, topW));
  float cosTheta = dot(rayDir, lightDir);
  float hgTotal = mix(hgPhase(cosTheta, -0.22), hgPhase(cosTheta, 0.68), 0.44) * 2.2;

  // Phase 1 storm deck = crisp dark structured charcoal-slate; Cloud Punch = moody steel grey when moonless (28c: gated by uStormCap so default 0 matches 8409f94!)
  float stormScale = mix(0.36, 1.0, uMoonVis);
  vec3 p1KeyCol  = mix(vec3(0.110, 0.138, 0.168), vec3(0.095, 0.118, 0.145), uStormCap);
  vec3 p1AmbTop  = mix(vec3(0.040, 0.052, 0.066), vec3(0.036, 0.046, 0.058), uStormCap);
  vec3 keyCol    = p1KeyCol * p1W + vec3(0.46, 0.58, 0.76) * stormScale * cloudW + vec3(0.58, 0.72, 0.90) * stormScale * topW;
  vec3 ambTop    = p1AmbTop * p1W + vec3(0.15, 0.205, 0.285) * mix(0.44, 1.0, uMoonVis) * cloudW + vec3(0.08, 0.12, 0.17) * mix(0.55, 1.0, uMoonVis) * topW;
  vec3 ambBot    = vec3(0.008, 0.010, 0.013) * p1W + vec3(0.012, 0.019, 0.030) * cloudW + vec3(0.006, 0.011, 0.020) * topW;
  vec3 airHorCol = vec3(0.012, 0.014, 0.017) * p1W + vec3(0.034, 0.048, 0.068) * mix(0.55, 1.0, uMoonVis) * cloudW + vec3(0.032, 0.050, 0.072) * mix(0.55, 1.0, uMoonVis) * topW;
  vec3 fireCol   = vec3(1.18, 0.54, 0.035); // pure golden-amber (G high relative to B so alpha-blending over navy sky NEVER crosses into magenta/purple!)
  vec3 boltCol   = mix(vec3(1.05, 1.28, 1.72), vec3(0.72, 0.84, 1.06), uStormCap);
  float p1BpK = mix(0.42, 0.65, uStormCap);
  float p1LrMul = mix(0.72, 0.64, uStormCap);
  float p1LrMin = mix(16.0, 14.0, uStormCap);
  float p1LrMax = mix(44.0, 34.0, uStormCap);
  float p1MaxRMul = mix(2.05, 1.85, uStormCap);
  float p1Gain = mix(1.35, 0.52, uStormCap);
  float p1RadExp = mix(1.95, 2.25, uStormCap);
  float p1RadLo = mix(0.85, 0.80, uStormCap);
  float p1BumpLo = mix(0.06, 0.08, uStormCap);
  float p1BumpHi = mix(0.44, 0.48, uStormCap);
  float p1CrevK = mix(1.15, 0.92, uStormCap);
  float p1CompK = mix(0.58, 3.8, uStormCap);

#if defined(BAKE_PANO) || defined(BAKE_SEA)
  float jitter = 0.5;
#else
  float jitter = r2Jitter(gl_FragCoord.xy);
#endif
  float trans = 1.0;
  vec3 accCol = vec3(0.0);
  float extScale = 0.18 + 0.04 * uPunchAmt;

  // Adaptive two-stage raymarch with non-oscillating fine-mode entry (ZERO ping-pong stripes or stipple dots!)
  float t = tStart + jitter * 1.4;
  bool coarseMode = true;
  int emptyStreak = 0;
  float lastCoarse = 3.0;
#ifdef BAKE_PANO
  for (int i = 0; i < 20; i++) {
#else
  for (int i = 0; i < 24; i++) {
#endif
    if (i >= uSteps || t >= tEnd || trans < 0.015) break;
    float fracT = clamp((t - tStart) / max(1.0, tEnd - tStart), 0.0, 1.0);
    vec3 p = rayOrig + rayDir * t;
    vec4 mOut = evalP1Macro(p, t, viewUp);

    float smkW = clamp(mOut.w, 0.0, 1.0);
    float stepLen = mix(mix(2.5, 4.4, fracT), mix(1.8, 3.0, fracT), smkW);
    if (mOut.x <= 0.02) {
      if (coarseMode) {
        float cStep = uPunchAmt > 0.15 ? mix(2.8, 5.8, fracT) : mix(4.6, 9.2, fracT);
        lastCoarse = cStep;
        t += cStep;
      } else {
        t += stepLen;
        emptyStreak++;
        if (emptyStreak >= 3) coarseMode = true;
      }
      continue;
    }
    if (coarseMode && i > 0) {
      t = max(tStart, t - lastCoarse * 0.65);
      coarseMode = false;
      emptyStreak = 0;
      continue;
    }
    coarseMode = false;
    emptyStreak = 0;
    float isPunch = (uPunchAmt > 0.08 && smkW < 0.5) ? 1.0 : 0.0;
    float rushSpd = mOut.z < 0.25 ? 54.0 : (mOut.z < 0.75 ? 38.0 : 24.0);
    vec3 cloudDetailP = isPunch > 0.5
      ? (vec3(p.x - uTime * (2.4 - mOut.z * 1.1) - p.y * 0.22, p.y + uTime * rushSpd, p.z) + vec3(41.7, 23.3, 11.9))
      : (p + vec3(-uTime * uDriftSpeed, 0.0, uTime * uDriftSpeed * 0.10));
    vec3 smokeDetailP = p + vec3(-uTime * 1.5, -uTime * 3.4, 0.0);
    vec3 detailP = mix(cloudDetailP, smokeDetailP, smkW);
    float cloudScale = isPunch > 0.5 ? (mOut.z < 0.25 ? 0.074 : (mOut.z < 0.75 ? 0.056 : 0.044)) : 0.048;
    float dScale = mix(cloudScale, 0.072, smkW);
    vec2 cd = cumulusDetail(detailP * vec3(dScale * (isPunch > 0.5 ? 0.78 : 1.0), dScale * 1.18, dScale));
    // Smooth 2-scale cauliflower erosion so EVERY smoke plume & storm cloud has plump readable bumps with zero Nyquist stipple!
    float erode = (1.0 - cd.x) * mix(mix(0.96, 0.88, smkW), 0.36, smoothstep(0.45, 1.15, mOut.x));
    float d = smoothstep(0.03, mix(0.36, 0.30, smkW), mOut.x - erode);

    if (d > 0.008) {
      float hN = mOut.y;
      float crev = cd.y;
      vec3 shDir = mix(lightDir * 4.2, vec3(0.0, -3.4, 0.0), smkW);
      vec3 pSh = detailP + shDir;
      float shN = billowDome(vnoise3(pSh * vec3(dScale, dScale * 1.12, dScale)));
      float directVis = exp(-shN * (0.95 + 1.15 * d));
      float crevAo = mix(0.28, 1.0, crev);

      // Compute cloud lighting
      float layerLum = (isPunch > 0.5) ? (mOut.z < 0.25 ? mix(0.24, 0.82, uStormCap) : (mOut.z > 0.75 ? 1.46 : 1.15)) : 1.0;
      float cavityAo = mix(0.14, 1.0, smoothstep(0.06, 0.86, hN)) * crevAo;
      vec3 cloudLit = mix(ambBot, ambTop, cavityAo) * (0.46 + 0.54 * directVis) * layerLum;
      cloudLit += keyCol * (directVis * hgTotal * mix(0.16, 1.0, hN) * crevAo * layerLum);

      if (uFireGlow > 0.01 && uPunchAmt < 0.60) {
        float pBaseY = uCloudY - 1.5;
        float vertFall = exp(-max(0.0, p.y - uFireSeaY) * 0.068);
        float bellyFace = (1.0 - smoothstep(-2.0, 7.0, p.y - pBaseY)) * (1.0 - smoothstep(0.02, 0.26, hN));
        float fireZone = smoothstep(20.0, -60.0, p.z) * (1.0 - smoothstep(90.0, 165.0, abs(p.x)));
        float lobeLit = mix(0.14, 1.0, pow(crev, 1.25)) * (0.40 + 0.60 * (1.0 - d * 0.65));
        cloudLit += fireCol * uFireGlow * uFirePulse * vertFall * bellyFace * fireZone * lobeLit * 0.28;
      }

      if (uBreakout > 0.01) {
        float topPart = smoothstep(0.14, 0.85, viewUp) * (0.35 + 0.65 * hN);
        cloudLit += vec3(0.28, 0.42, 0.58) * uBreakout * topPart * (0.45 + 0.55 * directVis);
      }

      vec3 localLight = cloudLit;
      if (smkW > 0.01) {
        // Volumetric night wildfire smoke (ref_sky/fire_smoke_column_night.jpg):
        // Illuminated by fire ONLY at the physical base (bottom 5..8m), cooling rapidly upward into dark voluminous charcoal-soot smoke!
        float hPhys = max(0.0, p.y - uFireSeaY);
        float rootGlow = exp(-hPhys * 0.24) * pow(clamp(1.0 - hN * 2.2, 0.0, 1.0), 1.4);
        float midAmber = exp(-hPhys * 0.105) * pow(clamp(1.0 - hN * 1.25, 0.0, 1.0), 1.4);
        float topCool  = smoothstep(0.45, 0.94, hN);
        float rimFire  = pow(clamp(1.0 - d * 0.72, 0.0, 1.0), 1.65) * midAmber;
        vec3 smokeDark = mix(vec3(0.014, 0.013, 0.013), vec3(0.058, 0.052, 0.048), crev * (0.28 + 0.72 * hN));
        smokeDark += vec3(0.026, 0.032, 0.044) * topCool * pow(crev, 1.35) * (0.35 + 0.65 * (1.0 - d * 0.5));
        vec3 fireRoot  = vec3(0.95, 0.34, 0.030) * rootGlow * (0.32 + 0.85 * directVis);
        vec3 fireBody  = vec3(0.36, 0.13, 0.016) * midAmber * pow(crev, 1.45) * (0.22 + 0.78 * directVis);
        vec3 fireRim   = vec3(0.55, 0.20, 0.022) * rimFire * (0.25 + 0.75 * directVis);
        vec3 smokeLit = smokeDark + (fireRoot + fireBody + fireRim) * uFireGlow * uFirePulse;
        localLight = mix(cloudLit, smokeLit, smkW);
      }

#ifndef BAKE_PANO
      // In-cloud lantern lightning (uStormCap=0 -> original 8409f94; uStormCap=1 -> Temple storm-capped pale grey)
      // Skipped during BAKE_PANO because ensureLowPanoramaBaked zeroes uBoltPow (Low tier adds live bolts in PANO_COMP_FS).
      float fgBoltMask = (isPunch > 0.5 && mOut.z < 0.25) ? 0.02 : 1.0;
      vec3 boltAccum = vec3(0.0);
      for (int li = 0; li < 2; li++) {
        float bpRaw = uBoltPow[li].x;
        if (bpRaw > 0.01) {
          float bp = bpRaw / (1.0 + bpRaw * p1BpK);
          vec3 lp = uBoltPos[li].xyz;
          float lr = clamp(uBoltPos[li].w * p1LrMul, p1LrMin, p1LrMax);
          vec3 toL = lp - p;
          float d2 = dot(toL, toL);
          float maxR = lr * p1MaxRMul;
          if (d2 < maxR * maxR) {
            float dNorm = sqrt(d2) / lr;
            float radial = exp(-dNorm * dNorm * p1RadExp) * (1.0 - smoothstep(p1RadLo, p1MaxRMul, dNorm));
            float bumpReveal = smoothstep(p1BumpLo, p1BumpHi, d) * (0.14 + p1CrevK * pow(crev, 1.45)) * (0.28 + 0.72 * directVis);
            boltAccum += boltCol * bp * radial * bumpReveal * fgBoltMask * p1Gain;
          }
        }
      }
      localLight += boltAccum / (vec3(1.0) + boltAccum * p1CompK);
#endif

      float aerial = 1.0 - exp(-max(0.0, t - 95.0) * 0.0020);
      localLight = mix(localLight, airHorCol, clamp(aerial * 0.28, 0.0, 0.32));

      float sigma = d * mix(extScale, 0.25, smkW);
      float stepAlpha = 1.0 - exp(-sigma * stepLen);
      accCol += (trans * stepAlpha) * localLight;
      trans *= (1.0 - stepAlpha);
    }
    t += stepLen;
  }

  vec3 outRgb = max(vec3(0.0), accCol * uOpacity);
  float outA = clamp((1.0 - trans) * uOpacity, 0.0, 1.0);
  if (uEncodeSqrt > 0.5) {
    float td = triDither(gl_FragCoord.xy) * (0.85 / 255.0);
    outRgb = clamp(sqrt(outRgb) + vec3(td), 0.0, 1.0);
    outA = clamp(outA + td * 0.5, 0.0, 1.0);
  }
  gl_FragColor = vec4(outRgb, outA);
}
`;

// Dedicated ultra-lean equirectangular P1/Punch panorama baker for Low/WebGL1 tier (ZERO raymarch loops -> compiles in <40ms!)
const BAKE_PANO_P1_FS = CLOUD_COMMON_GLSL + `
void main() {
  if (uOpacity <= 0.01) { gl_FragColor = vec4(0.0); return; }
  float azP = (vUv.x - 0.5) * 6.283185307;
  float elP = mix(-0.55, 1.15, vUv.y);
  float cosEl = cos(elP);
  vec3 rayOrig = uCamPos;
  vec3 rayDir = normalize(vec3(sin(azP) * cosEl, sin(elP), -cos(azP) * cosEl));
  float viewUp = clamp((rayDir.y + 0.15) / 0.75, 0.0, 1.0);

  float cloudW = 1.0 - min(1.0, abs(uSkyMood - 1.0));
  float topW   = clamp(uSkyMood - 1.0, 0.0, 1.0);
  float p1W    = clamp(1.0 - uSkyMood, 0.0, 1.0);
  vec3 lightDir = normalize(mix(vec3(-0.34, 0.62, -0.70), uMoonDir, topW));
  float cosTheta = dot(rayDir, lightDir);
  float hgTotal = mix(hgPhase(cosTheta, -0.22), hgPhase(cosTheta, 0.68), 0.44) * 2.2;

  float stormScale = mix(0.36, 1.0, uMoonVis);
  vec3 p1KeyCol  = mix(vec3(0.110, 0.138, 0.168), vec3(0.095, 0.118, 0.145), uStormCap);
  vec3 p1AmbTop  = mix(vec3(0.040, 0.052, 0.066), vec3(0.036, 0.046, 0.058), uStormCap);
  vec3 keyCol    = p1KeyCol * p1W + vec3(0.46, 0.58, 0.76) * stormScale * cloudW + vec3(0.58, 0.72, 0.90) * stormScale * topW;
  vec3 ambTop    = p1AmbTop * p1W + vec3(0.15, 0.205, 0.285) * mix(0.44, 1.0, uMoonVis) * cloudW + vec3(0.08, 0.12, 0.17) * mix(0.55, 1.0, uMoonVis) * topW;
  vec3 ambBot    = vec3(0.008, 0.010, 0.013) * p1W + vec3(0.012, 0.019, 0.030) * cloudW + vec3(0.006, 0.011, 0.020) * topW;
  vec3 airHorCol = vec3(0.012, 0.014, 0.017) * p1W + vec3(0.034, 0.048, 0.068) * mix(0.55, 1.0, uMoonVis) * cloudW + vec3(0.032, 0.050, 0.072) * mix(0.55, 1.0, uMoonVis) * topW;
  vec3 fireCol   = vec3(1.18, 0.54, 0.035);

  float trans = 1.0;
  vec3 accCol = vec3(0.0);

  // 1) Fire-lit volumetric smoke columns behind temple (evaluated at z=-68 & z=-82 planes)
  if (uFireGlow > 0.12 && uPunchAmt < 0.35 && rayDir.z < -0.10) {
    float hSpanMain = clamp((uCloudY + 8.0) - uFireSeaY, 20.0, 30.0);
    float smkEnv = 0.0;
    float smkH = 0.5;
    float smkCrev = 0.5;
    float smkPy = uFireSeaY;
    float tP1 = (-68.0 - rayOrig.z) / rayDir.z;
    if (tP1 > 18.0 && tP1 < 180.0) {
      vec3 p = rayOrig + rayDir * tP1;
      float hRaw = p.y - uFireSeaY;
      if (hRaw > -2.0 && hRaw < hSpanMain + 6.0) {
        float h1 = clamp(hRaw / hSpanMain, 0.0, 1.0);
        float v1 = smoothstep(-1.5, 2.2, hRaw) * (1.0 - smoothstep(0.62, 1.02, hRaw / hSpanMain));
        float cx1 = -10.0 + hRaw * 0.22 + h1 * h1 * 8.0 + sin(hRaw * 0.14 - uTime * 0.34) * 1.6;
        float rx1 = mix(6.5, 17.5, pow(h1, 0.65)) + smoothstep(0.42, 0.92, h1) * 10.0;
        float n1 = vnoise2(vec2(p.x * 0.085, p.y * 0.095 - uTime * 0.32));
        float b1 = billowDome(n1);
        float e1 = (1.0 - smoothstep(0.24, 1.16, abs(p.x - cx1) / rx1 + (b1 - 0.5) * 0.42)) * v1 * mix(1.05, 0.55, smoothstep(0.42, 0.92, h1));
        if (e1 > smkEnv) { smkEnv = e1; smkH = h1; smkCrev = b1; smkPy = p.y; }
        float hSpan3 = hSpanMain * 0.52;
        if (hRaw < hSpan3 + 4.0) {
          float h3 = clamp(hRaw / hSpan3, 0.0, 1.0);
          float v3 = smoothstep(-1.5, 2.0, hRaw) * (1.0 - smoothstep(0.55, 1.0, hRaw / hSpan3));
          float cx3 = -42.0 + hRaw * 0.16 + h3 * h3 * 4.0;
          float rx3 = mix(4.2, 9.8, pow(h3, 0.68));
          float n3 = vnoise2(vec2(p.x * 0.105, p.y * 0.115 - uTime * 0.42) + vec2(31.4, 9.2));
          float b3 = billowDome(n3);
          float e3 = (1.0 - smoothstep(0.24, 1.12, abs(p.x - cx3) / rx3 + (b3 - 0.5) * 0.40)) * v3 * mix(0.92, 0.48, h3);
          if (e3 > smkEnv) { smkEnv = e3; smkH = h3 * 0.68; smkCrev = b3; smkPy = p.y; }
        }
      }
    }
    float tP2 = (-82.0 - rayOrig.z) / rayDir.z;
    if (tP2 > 18.0 && tP2 < 190.0) {
      vec3 p = rayOrig + rayDir * tP2;
      float hRaw = p.y - uFireSeaY;
      float hSpan2 = hSpanMain * 0.68;
      if (hRaw > -2.0 && hRaw < hSpan2 + 5.0) {
        float h2 = clamp(hRaw / hSpan2, 0.0, 1.0);
        float v2 = smoothstep(-1.5, 2.0, hRaw) * (1.0 - smoothstep(0.58, 1.0, hRaw / hSpan2));
        float cx2 = 36.0 + hRaw * 0.18 + h2 * h2 * 5.5;
        float rx2 = mix(4.8, 12.8, pow(h2, 0.65));
        float n2 = vnoise2(vec2(p.x * 0.095, p.y * 0.105 - uTime * 0.38) + vec2(19.1, 4.7));
        float b2 = billowDome(n2);
        float e2 = (1.0 - smoothstep(0.24, 1.14, abs(p.x - cx2) / rx2 + (b2 - 0.5) * 0.42)) * v2 * mix(0.96, 0.50, h2);
        if (e2 > smkEnv) { smkEnv = e2; smkH = h2 * 0.80; smkCrev = b2; smkPy = p.y; }
      }
    }
    smkEnv *= smoothstep(0.35, 0.04, uPunchAmt) * smoothstep(0.12, 0.42, uFireGlow);
    if (smkEnv > 0.01) {
      float hPhys = max(0.0, smkPy - uFireSeaY);
      float rootGlow = exp(-hPhys * 0.22) * pow(clamp(1.0 - smkH * 2.0, 0.0, 1.0), 1.35);
      float midAmber = exp(-hPhys * 0.095) * pow(clamp(1.0 - smkH * 1.15, 0.0, 1.0), 1.35);
      float topCool  = smoothstep(0.42, 0.92, smkH);
      vec3 smokeLit = mix(vec3(0.016, 0.015, 0.016), vec3(0.082, 0.078, 0.076), smkCrev * (0.34 + 0.66 * smkH));
      smokeLit += vec3(0.042, 0.052, 0.068) * topCool * pow(smkCrev, 1.2) * 0.65;
      smokeLit += (vec3(0.95, 0.34, 0.030) * rootGlow + vec3(0.46, 0.17, 0.020) * midAmber * smkCrev) * uFireGlow * uFirePulse;
      float sa = clamp(smkEnv * 0.88, 0.0, 0.94);
      accCol += (trans * sa) * smokeLit;
      trans *= (1.0 - sa);
    }
  }

  // 2) Phase 1 Low Looming Chunky Structured Storm Cloud Deck (2-layer analytical deck: fire-lit mammatus belly + deep brooding canopy)
  float deckKeep = (1.0 - smoothstep(0.18, 0.62, uPunchAmt)) * (1.0 - uBreakout * smoothstep(0.15, 0.82, viewUp));
  if (deckKeep > 0.01 && rayDir.y > -0.02 && trans > 0.02) {
    float effY = max(0.035, rayDir.y + 0.02);
    // Layer A: Lower mammatus cloud belly (~uCloudY - 6.5m) catches warm amber fire glow from burning wheatfield
    float tLo = clamp((uCloudY - 6.5 - rayOrig.y) / effY, 24.0, 210.0);
    vec3 pLo = rayOrig + rayDir * tLo;
    vec2 pdLo = pLo.xz + vec2(-uTime * uDriftSpeed, uTime * uDriftSpeed * 0.10);
    float wl1 = vnoise2(pdLo * 0.020 + vec2(2.3, -1.8));
    float wl2 = vnoise2(pdLo * 0.050 + vec2(-4.1, 6.2));
    float wl3 = vnoise2(pdLo * 0.100 + vec2(8.4, -3.7));
    float crevLo = clamp(billowDome(wl1) * 0.56 + billowDome(wl2) * 0.44, 0.0, 1.0);
    float maskLo = wl1 * 0.56 + wl2 * 0.30 + wl3 * 0.14;
    float covLo = smoothstep(0.32, 0.64, maskLo + 0.08 * smoothstep(70.0, 165.0, tLo)) * smoothstep(-0.02, 0.05, rayDir.y) * deckKeep;
    if (covLo > 0.01) {
      float crevAo = mix(0.24, 1.0, crevLo);
      float directVis = mix(0.26, 0.72, crevLo);
      vec3 cLit = mix(ambBot, ambTop, 0.22 + 0.42 * crevLo) * (0.46 + 0.54 * directVis);
      cLit += keyCol * (directVis * hgTotal * 0.34 * crevAo);
      if (uFireGlow > 0.01 && uPunchAmt < 0.60) {
        float vertFall = exp(-max(0.0, (uCloudY - 7.5) - uFireSeaY) * 0.064);
        float horBoost = smoothstep(0.28, 0.02, rayDir.y);
        float fireZone = smoothstep(24.0, -52.0, pLo.z) * (1.0 - smoothstep(95.0, 185.0, abs(pLo.x)));
        cLit += fireCol * uFireGlow * uFirePulse * vertFall * fireZone * (0.28 + 0.72 * crevLo) * (0.32 + 0.52 * horBoost);
      }
      float aerial = 1.0 - exp(-max(0.0, tLo - 95.0) * 0.0020);
      cLit = mix(cLit, airHorCol, clamp(aerial * 0.25, 0.0, 0.30));
      float ca = clamp(covLo * 0.78, 0.0, 0.86);
      accCol += (trans * ca) * cLit;
      trans *= (1.0 - ca);
    }

    // Layer B: Upper thick brooding storm canopy (~uCloudY + 7.0m) closes thin sky holes into dark stormy mass
    if (trans > 0.02 && rayDir.y > 0.01) {
      float tHi = clamp((uCloudY + 7.0 - rayOrig.y) / max(0.04, rayDir.y), 26.0, 235.0);
      vec3 pHi = rayOrig + rayDir * tHi;
      vec2 pdHi = pHi.xz + vec2(-uTime * uDriftSpeed * 0.85, uTime * uDriftSpeed * 0.08);
      float wh1 = vnoise2(pdHi * 0.018 + vec2(-3.7, 4.1));
      float wh2 = vnoise2(pdHi * 0.044 + vec2(6.5, -2.9));
      float crevHi = clamp(billowDome(wh1) * 0.58 + billowDome(wh2) * 0.42, 0.0, 1.0);
      float covHi = smoothstep(0.24, 0.62, wh1 * 0.62 + wh2 * 0.38 + 0.06 * smoothstep(85.0, 180.0, tHi)) * smoothstep(0.01, 0.08, rayDir.y) * deckKeep;
      if (covHi > 0.01) {
        float crevAo = mix(0.22, 0.92, crevHi);
        float directVis = mix(0.24, 0.70, crevHi);
        vec3 cLit = mix(ambBot, ambTop, 0.20 + 0.58 * crevHi) * (0.48 + 0.52 * directVis);
        cLit += keyCol * (directVis * hgTotal * 0.46 * crevAo);
        float aerial = 1.0 - exp(-max(0.0, tHi - 95.0) * 0.0020);
        cLit = mix(cLit, airHorCol, clamp(aerial * 0.28, 0.0, 0.32));
        float ca = clamp(covHi * 0.90, 0.0, 0.95);
        accCol += (trans * ca) * cLit;
        trans *= (1.0 - ca);
      }
    }
  }

  // 3) Cloud Punch 3-layer vertical parallax shelves (3 fixed distances, ZERO loop!)
  if (uPunchAmt > 0.02 && trans > 0.02) {
    float punchVis = smoothstep(0.02, 0.22, uPunchAmt);
    float breakDrop = uBreakout * smoothstep(-0.08, 0.52, viewUp - 0.18 + uBreakout * 0.42);
    // Near shelf (t=24)
    {
      vec3 p = rayOrig + rayDir * 24.0;
      vec2 q = vec2((p.x - 2.4 * uTime - p.y * 0.22) * 0.036 + p.z * 0.016, (p.y + uTime * 54.0) * 0.095) + vec2(47.3, 19.8);
      float cM = vnoise2(q) * 0.62 + vnoise2(q * 2.0 + vec2(31.2, 53.7)) * 0.38;
      float cutT = mix(0.56, 0.92, breakDrop);
      float a = smoothstep(cutT, cutT + 0.22, cM) * punchVis * (1.0 - uBreakout * 0.55) * 0.72;
      if (a > 0.01) {
        vec3 cl = mix(ambBot, ambTop, 0.35 + 0.45 * cM) * 0.28 + keyCol * 0.14 * cM;
        accCol += (trans * a) * cl;
        trans *= (1.0 - a);
      }
    }
    // Mid shelf (t=58)
    if (trans > 0.02) {
      vec3 p = rayOrig + rayDir * 58.0;
      vec2 q = vec2((p.x - 1.85 * uTime - p.y * 0.22) * 0.024 + p.z * 0.011, (p.y + uTime * 38.0) * 0.064) + vec2(57.1, 25.4);
      float cM = vnoise2(q) * 0.62 + vnoise2(q * 2.0 + vec2(27.5, 53.7)) * 0.38;
      float cutT = mix(0.44, 0.92, breakDrop);
      float a = smoothstep(cutT, cutT + 0.22, cM) * punchVis * (1.0 - uBreakout * 0.55) * 0.80;
      if (a > 0.01) {
        vec3 cl = mix(ambBot, ambTop, 0.30 + 0.60 * cM) + keyCol * 0.32 * cM * hgTotal;
        accCol += (trans * a) * cl;
        trans *= (1.0 - a);
      }
    }
    // Far shelf (t=122)
    if (trans > 0.02) {
      vec3 p = rayOrig + rayDir * 122.0;
      vec2 q = vec2((p.x - 1.3 * uTime - p.y * 0.22) * 0.017 + p.z * 0.008, (p.y + uTime * 24.0) * 0.044) + vec2(67.0, 31.1);
      float cM = vnoise2(q) * 0.62 + vnoise2(q * 2.0 + vec2(23.8, 53.7)) * 0.38;
      float cutT = mix(0.34, 0.92, breakDrop);
      float a = smoothstep(cutT, cutT + 0.22, cM) * punchVis * (1.0 - uBreakout * 0.55) * 0.86;
      if (a > 0.01) {
        vec3 cl = (mix(ambBot, ambTop, 0.35 + 0.65 * cM) + keyCol * 0.45 * cM * hgTotal) * 1.32;
        if (uBreakout > 0.01) cl += vec3(0.28, 0.42, 0.58) * uBreakout * smoothstep(0.14, 0.85, viewUp);
        accCol += (trans * a) * cl;
        trans *= (1.0 - a);
      }
    }
  }

  vec3 outRgb = max(vec3(0.0), accCol * uOpacity);
  float outA = clamp((1.0 - trans) * uOpacity, 0.0, 1.0);
  if (uEncodeSqrt > 0.5) {
    float td = triDither(gl_FragCoord.xy) * (0.85 / 255.0);
    outRgb = clamp(sqrt(outRgb) + vec3(td), 0.0, 1.0);
    outA = clamp(outA + td * 0.5, 0.0, 1.0);
  }
  gl_FragColor = vec4(outRgb, outA);
}
`;

// Dedicated ultra-lean equirectangular Above-Clouds panorama baker for Low/WebGL1 tier (ZERO raymarch loops -> compiles in <50ms!)
const BAKE_PANO_TOP_FS = CLOUD_COMMON_GLSL + `
float rayExitCylLow(vec2 ro, vec2 rd, float R) {
  float a = dot(rd, rd);
  if (a <= 0.00001) return -1.0;
  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float disc = b * b - a * c;
  if (disc <= 0.0) return -1.0;
  return (-b + sqrt(disc)) / a;
}
float p2MinRiftLow(vec3 p) {
  vec2 xz = p.xz + vec2(0.0, (p.y - uCloudY) * 0.82);
  vec2 pf = xz + vec2(-uTime * 0.38, 0.0);
  float w = (vnoise2(pf * 0.15) - 0.5) * 0.48 + (vnoise2(pf * 0.30 + 4.1) - 0.5) * 0.20;
  float r1 = length((xz - vec2( -9.5, -26.5)) / vec2(6.4, 5.2)) + w;
  float r2 = length((xz - vec2( 10.5, -27.5)) / vec2(6.6, 5.4)) + w;
  float r3 = length((xz - vec2(-22.8,  -5.5)) / vec2(4.8, 5.8)) + w;
  float r4 = length((xz - vec2( 23.0,  -5.5)) / vec2(4.8, 5.8)) + w;
  return min(min(r1, r2), min(r3, r4));
}
// Seam-free rounded asymmetric cauliflower tower evaluator: fades smoothly to 0 strictly inside |f| < 0.49!
// Returns vec3(cov, hN, crev)
vec3 evalRingLow(vec3 p, float az, float baseY, float hB, float hV, float freq, float seedOff, float isM2) {
  float u = az * freq + seedOff;
  float id = floor(u);
  float f = fract(u) - 0.5;
  float cellMask = smoothstep(0.49, 0.30, abs(f));
  if (cellMask <= 0.005) return vec3(0.0, 0.5, 0.5);

  float r1 = hash21(vec2(id, seedOff + 3.1));
  float r2 = hash21(vec2(id, seedOff + 11.7));
  float r3 = hash21(vec2(id, seedOff + 27.3));
  float r4 = hash21(vec2(id, seedOff + 43.9));
  float cellAz = (id + 0.5 - seedOff) / freq;
  float underMoon = exp(-((cellAz + 0.30) / 0.24) * ((cellAz + 0.30) / 0.24));
  float rightM = exp(-((cellAz - 0.44) / 0.58) * ((cellAz - 0.44) / 0.58));
  float leftM  = exp(-((cellAz + 1.08) / 0.46) * ((cellAz + 1.08) / 0.46));
  float flankK = max(rightM, leftM * 0.90);
  float tH = (hB + hV * (0.34 + 0.66 * r2)) * (0.68 + 0.48 * flankK) * (1.0 - 0.40 * underMoon);
  float h = p.y - baseY;
  if (h < -4.0 || h > tH * 1.15) return vec3(0.0, 0.5, 0.5);
  float hRawN = h / max(10.0, tH);
  float hN = clamp(hRawN, 0.0, 1.0);

  // Broad rounded 3-lobe asymmetric cumulus massif (wide > tall, ZERO pointy cone!)
  float dx = (f - (r1 - 0.5) * 0.08) / (0.29 + 0.04 * r2);
  float dxW = dx - (0.10 + 0.16 * r4) * hRawN;
  float side = r3 > 0.5 ? 1.0 : -1.0;
  float hB1 = (hRawN - 0.22) / 0.32;
  float qBase = 1.0 - (dx * dx * 0.72 + hB1 * hB1);
  float xMA = (dxW - side * 0.26) / 0.52;
  float hMA = (hRawN - (0.50 + 0.08 * r2)) / 0.30;
  float qMidA = 1.0 - (xMA * xMA + hMA * hMA);
  float xMB = (dxW + side * 0.34) / 0.40;
  float hMB = (hRawN - (0.40 + 0.08 * r1)) / 0.24;
  float qMidB = 1.0 - (xMB * xMB + hMB * hMB);
  float xTop = (dxW - side * 0.06) / 0.36;
  float hTop = (hRawN - (0.72 + 0.07 * r1)) / 0.24;
  float qTop = 1.0 - (xTop * xTop + hTop * hTop);
  float rawBlob = max(max(qBase, qTop), max(qMidA, qMidB));
  if (rawBlob <= -0.22) return vec3(0.0, hN, 0.5);

  // Continuous world-space cauliflower lobe carving (ZERO id seam!)
  float n1 = billowDome(vnoise2(vec2(az * freq * 4.2 + seedOff, p.y * 0.058)));
  float n2 = billowDome(vnoise2(vec2(az * freq * 9.0 - seedOff, p.y * 0.115)));
  float crev = clamp(n1 * 0.62 + n2 * 0.38, 0.0, 1.0);
  float carved = rawBlob + (crev - 0.46) * 0.44;
  if (carved <= 0.01) return vec3(0.0, hN, crev);
  float botFlat = smoothstep(-0.04, 0.10, hRawN);
  float cov = smoothstep(0.01, 0.28, carved) * botFlat * cellMask;
  if (isM2 < -0.5 && r3 < 0.34) cov *= 0.24;
  return vec3(cov, hN, crev);
}
void main() {
  if (uOpacity <= 0.01) { gl_FragColor = vec4(0.0); return; }
  float azP = (vUv.x - 0.5) * 6.283185307;
  float elP = mix(-0.55, 1.15, vUv.y);
  float cosEl = cos(elP);
  vec3 rayOrig = uCamPos;
  vec3 rayDir = normalize(vec3(sin(azP) * cosEl, sin(elP), -cos(azP) * cosEl));
  vec3 lightDir = normalize(uMoonDir);
  float cosTheta = dot(rayDir, lightDir);
  float hgTotal = mix(hgPhase(cosTheta, -0.18), hgPhase(cosTheta, 0.64), 0.38) * 2.35;
  float silverLobe = pow(clamp(cosTheta, 0.0, 1.0), 6.0);

  vec3 keyCol    = vec3(0.90, 0.99, 1.15);
  vec3 ambTop    = vec3(0.105, 0.142, 0.198);
  vec3 ambBot    = vec3(0.004, 0.008, 0.016);
  vec3 airHorCol = vec3(0.032, 0.048, 0.072);
  float stormTopScale = mix(0.52, 1.0, uMoonVis);
  float ambScale = mix(0.68, 1.0, uMoonVis);
  float isM2 = uMode > 1.5 ? 1.0 : 0.0;
  float farLiftMax = uMode > 1.5 ? 0.0 : max(0.0, (-3.2 - uCloudY) * 0.82);
  float towerBaseY = uMode > 1.5 ? (uCloudY + 1.2) : (uCloudY + farLiftMax + 2.0);
  float azDrift = azP - uTime * 0.004;

  float trans = 1.0;
  vec3 accCol = vec3(0.0);

  // Ring 1 (near dark shadowed foreground cumulus bank at R=90m)
  float tR1 = rayExitCylLow(rayOrig.xz, rayDir.xz, 90.0);
  if (tR1 > 10.0 && tR1 < 220.0) {
    vec3 p = rayOrig + rayDir * tR1;
    vec3 r = evalRingLow(p, azDrift, towerBaseY - 1.5, mix(15.0, 10.5, isM2), mix(11.0, 8.5, isM2), 1.55, 1.3, -1.0);
    if (r.x > 0.01) {
      float hN = r.y, crev = r.z;
      float crevAo = mix(0.28, 1.0, crev);
      float directLit = mix(0.16, 0.42, crev) * smoothstep(0.22, 0.86, hN);
      vec3 cl = mix(ambBot, ambTop, mix(0.06, 0.88, smoothstep(0.10, 0.86, hN)) * crevAo) * 0.38 * ambScale;
      cl += keyCol * stormTopScale * (directLit * hgTotal * crevAo * 0.38 + silverLobe * 0.14 * smoothstep(0.55, 0.96, hN) * mix(0.35, 1.0, uMoonVis));
      float a = clamp(r.x * 0.92, 0.0, 0.96);
      accCol += (trans * a) * cl;
      trans *= (1.0 - a);
    }
  }
  // Ring 2 (mid brooding storm cumulonimbus range at R=148m)
  if (trans > 0.02) {
    float tR2 = rayExitCylLow(rayOrig.xz, rayDir.xz, 148.0);
    if (tR2 > 10.0 && tR2 < 260.0) {
      vec3 p = rayOrig + rayDir * tR2;
      vec3 r = evalRingLow(p, azDrift, towerBaseY - 1.5, mix(31.0, 22.0, isM2), mix(24.0, 19.0, isM2), 1.85, 4.25, isM2);
      if (r.x > 0.01) {
        float hN = r.y, crev = r.z;
        float crevAo = mix(0.28, 1.0, crev);
        float directLit = mix(0.18, 0.46, crev) * smoothstep(0.26, 0.84, hN);
        vec3 cl = mix(ambBot, ambTop, mix(0.06, 0.90, smoothstep(0.10, 0.86, hN)) * crevAo) * (0.45 + 0.55 * crev) * ambScale;
        cl += keyCol * stormTopScale * (directLit * hgTotal * crevAo * 0.42 + silverLobe * 0.22 * smoothstep(0.52, 0.95, hN) * mix(0.35, 1.0, uMoonVis));
        cl = mix(cl, airHorCol, 0.18);
        float a = clamp(r.x * 0.94, 0.0, 0.97);
        accCol += (trans * a) * cl;
        trans *= (1.0 - a);
      }
    }
  }
  // Continuous unbroken dark cumulus base ridge connecting all towers' feet (100% seam-free!)
  if (trans > 0.02) {
    float tBk = rayExitCylLow(rayOrig.xz, rayDir.xz, 138.0);
    if (tBk > 12.0 && tBk < 280.0) {
      vec3 p = rayOrig + rayDir * tBk;
      float w1 = billowDome(vnoise2(vec2(azDrift * 3.2 + 1.4, 2.0)));
      float w2 = billowDome(vnoise2(vec2(azDrift * 7.5 - 2.1, 4.0)));
      float bankH = mix(10.5, 7.5, isM2) + (w1 * 0.65 + w2 * 0.35) * mix(10.5, 7.2, isM2);
      float hBank = p.y - (towerBaseY - 3.5);
      float cov = smoothstep(-2.0, 2.2, hBank) * (1.0 - smoothstep(bankH - 4.0, bankH + 1.5, hBank));
      if (cov > 0.01) {
        float hBN = clamp(hBank / max(6.0, bankH), 0.0, 1.0) * 0.50;
        vec3 cl = mix(ambBot, ambTop, mix(0.06, 0.72, hBN) * (0.45 + 0.55 * w1)) * ambScale;
        cl = mix(cl, airHorCol, 0.24);
        float a = clamp(cov * 0.92, 0.0, 0.96);
        accCol += (trans * a) * cl;
        trans *= (1.0 - a);
      }
    }
  }
  // Ring 3 (far hazy horizon massif at R=234m)
  if (trans > 0.02) {
    float tR3 = rayExitCylLow(rayOrig.xz, rayDir.xz, 234.0);
    if (tR3 > 10.0 && tR3 < 340.0) {
      vec3 p = rayOrig + rayDir * tR3;
      vec3 r = evalRingLow(p, azDrift, towerBaseY - 2.0, mix(40.0, 28.0, isM2), mix(30.0, 23.0, isM2), 1.48, 8.85, isM2);
      if (r.x > 0.01) {
        float hN = r.y, crev = r.z;
        float crevAo = mix(0.30, 1.0, crev);
        float directLit = mix(0.16, 0.42, crev) * smoothstep(0.28, 0.86, hN);
        vec3 cl = mix(ambBot, ambTop, mix(0.08, 0.88, smoothstep(0.10, 0.86, hN)) * crevAo) * (0.48 + 0.52 * crev) * ambScale;
        cl += keyCol * stormTopScale * (directLit * hgTotal * crevAo * 0.36 + silverLobe * 0.16 * smoothstep(0.52, 0.95, hN) * mix(0.35, 1.0, uMoonVis));
        cl = mix(cl, airHorCol, 0.50);
        float a = clamp(r.x * 0.90, 0.0, 0.94);
        accCol += (trans * a) * cl;
        trans *= (1.0 - a);
      }
    }
  }
  // Continuous undulating storm cloud sea below horizon (respects Mode-2 rifts & terrace clearance so rifts stay open!)
  if (trans > 0.02 && rayDir.y < -0.008) {
    float seaY = uCloudY + 1.5;
    float tSea = (seaY - rayOrig.y) / rayDir.y;
    if (tSea > 14.0 && tSea < 340.0) {
      vec3 p = rayOrig + rayDir * tSea;
      float riftKeep = 1.0;
      float riftGlow = 0.0;
      if (isM2 > 0.5) {
        float mr = p2MinRiftLow(p);
        riftKeep = smoothstep(0.72, 1.24, mr);
        if (uFireGlow > 0.01) riftGlow = exp(-max(0.0, mr - 0.66) * 2.35);
      }
      if (riftKeep > 0.01) {
        vec2 pf = p.xz + vec2(-uTime * 1.45, uTime * 0.14);
        float w0 = billowDome(vnoise2(pf * 0.052)) * 0.64 + billowDome(vnoise2(pf * 0.125 + vec2(9.2, 4.7))) * 0.36;
        float w1 = billowDome(vnoise2((pf + lightDir.xz * 3.4) * 0.052)) * 0.64 + billowDome(vnoise2((pf + lightDir.xz * 3.4) * 0.125 + vec2(9.2, 4.7))) * 0.36;
        float slope = clamp(0.52 + (w0 - w1) * 1.45, 0.12, 1.25);
        vec3 cl = mix(ambBot, ambTop, smoothstep(0.12, 0.88, w0)) * slope * ambScale;
        cl += keyCol * stormTopScale * 0.12 * smoothstep(0.32, 0.92, w0) * slope;
        if (riftGlow > 0.01) cl += vec3(1.18, 0.42, 0.060) * uFireGlow * uFirePulse * riftGlow * (1.0 - w0 * 0.65) * 0.65;
        float aerial = 1.0 - exp(-max(0.0, tSea - 92.0) * 0.0036);
        cl = mix(cl, airHorCol, clamp(aerial * 0.52, 0.0, 0.62));
        float a = clamp(smoothstep(14.0, 26.0, tSea) * riftKeep * (0.80 + 0.20 * w0), 0.0, 0.96);
        accCol += (trans * a) * cl;
        trans *= (1.0 - a);
      }
    }
  }

  vec3 outRgb = max(vec3(0.0), accCol * uOpacity);
  float outA = clamp((1.0 - trans) * uOpacity, 0.0, 1.0);
  if (uEncodeSqrt > 0.5) {
    float td = triDither(gl_FragCoord.xy) * (0.85 / 255.0);
    outRgb = clamp(sqrt(outRgb) + vec3(td), 0.0, 1.0);
    outA = clamp(outA + td * 0.5, 0.0, 1.0);
  }
  gl_FragColor = vec4(outRgb, outA);
}
`;

// Dedicated ultra-lean top-down cloud sea baker for Low tier (compiles in <30ms instead of 55s!)
const BAKE_SEA_FS = CLOUD_COMMON_GLSL + `
float p2SeaCrest(vec2 xz) {
  vec2 pf = xz + vec2(-uTime * 1.45, uTime * 0.14);
  float n0 = vnoise2(pf * 0.052);
  float n1 = vnoise2(pf * 0.130 + vec2(9.2, 4.7));
  float dome = billowDome(n0) * 0.56 + billowDome(n1) * 0.30 + n0 * 0.14;
  return uCloudY - 2.6 + dome * 7.6;
}
float p2MinRift(vec3 p) {
  vec2 xz = p.xz + vec2(0.0, (p.y - uCloudY) * 0.82);
  vec2 pf = xz + vec2(-uTime * 0.38, 0.0);
  float w = (vnoise2(pf * 0.15) - 0.5) * 0.52;
  float r1 = length((xz - vec2( -9.5, -26.5)) / vec2(6.4, 5.2)) + w;
  float r2 = length((xz - vec2( 10.5, -27.5)) / vec2(6.6, 5.4)) + w;
  float r3 = length((xz - vec2(-22.8,  -5.5)) / vec2(4.8, 5.8)) + w;
  float r4 = length((xz - vec2( 23.0,  -5.5)) / vec2(4.8, 5.8)) + w;
  return min(min(r1, r2), min(r3, r4));
}
void main() {
  vec2 worldXZ = (vUv * 2.0 - 1.0) * 80.0;
  vec2 relP = worldXZ - uPillarXZ;
  float edgeWarp = (vnoise2(worldXZ * 0.11 + vec2(1.7, -2.3)) - 0.5) * 2.4;
  float terraceClear = smoothstep(12.0, 15.8, max(abs(relP.x), abs(relP.y + 0.5)) + edgeWarp);
  if (terraceClear <= 0.005) { gl_FragColor = vec4(0.0); return; }
  vec3 pMid = vec3(worldXZ.x, uCloudY, worldXZ.y);
  float minRift = p2MinRift(pMid);
  float holeMask = smoothstep(0.72, 1.24, minRift);
  if (holeMask <= 0.005) { gl_FragColor = vec4(0.0); return; }
  vec3 lightDir = normalize(uMoonDir);
  float cHere = p2SeaCrest(worldXZ);
  float cSun = p2SeaCrest(worldXZ + lightDir.xz * 3.4);
  float slope = clamp(0.50 + (cHere - cSun) * 0.34, 0.10, 1.26);
  float hN = clamp((cHere - (uCloudY - 3.0)) / 8.2, 0.0, 1.0);
  float stormTopScale = mix(0.52, 1.0, uMoonVis);
  float ambScale = mix(0.68, 1.0, uMoonVis);
  vec3 col = mix(vec3(0.004, 0.008, 0.016), vec3(0.105, 0.142, 0.198), smoothstep(0.10, 0.88, hN)) * slope * ambScale;
  col += vec3(0.45, 0.52, 0.64) * stormTopScale * smoothstep(0.38, 0.94, hN) * slope * 0.14;
  if (uFireGlow > 0.01) {
    float riftGlow = exp(-max(0.0, minRift - 0.66) * 2.35) * (1.0 - smoothstep(0.32, 0.94, hN));
    col += vec3(1.18, 0.42, 0.060) * uFireGlow * uFirePulse * riftGlow * 0.72;
  }
  float a = clamp(terraceClear * holeMask * (0.76 + 0.24 * hN), 0.0, 1.0);
  gl_FragColor = vec4(col * a, a);
}
`;

// ──────────────────────────────────────────────────────────────────────────
// SHADER B: HERO HOLD & PHASE 2 ABOVE CLOUDS (DISCRETE 3-LAYER CAULIFLOWER CUMULONIMBUS TOWERS + CONTINUOUS CLOUD SEA)
// ──────────────────────────────────────────────────────────────────────────
const CLOUD_TOP_FS_BODY = CLOUD_COMMON_GLSL + `
float p2SeaCrest(vec2 xz) {
  vec2 pf = xz + vec2(-uTime * 1.45, uTime * 0.14);
  float n0 = vnoise2(pf * 0.052);
  float n1 = vnoise2(pf * 0.130 + vec2(9.2, 4.7));
  float dome = billowDome(n0) * 0.56 + billowDome(n1) * 0.30 + n0 * 0.14;
  return uCloudY - 2.6 + dome * 7.6;
}

float holdSeaWave(vec2 pdxz) {
  return billowDome(vnoise2(pdxz * 0.022)) * 7.6 + billowDome(vnoise2(pdxz * 0.054 + vec2(7.3, 11.1))) * 3.4;
}

float p2MinRift(vec3 p) {
  vec2 xz = p.xz + vec2(0.0, (p.y - uCloudY) * 0.82);
  vec2 pf = xz + vec2(-uTime * 0.38, 0.0);
  float w = (vnoise2(pf * 0.15) - 0.5) * 0.52;
  float r1 = length((xz - vec2( -9.5, -26.5)) / vec2(6.4, 5.2)) + w;
  float r2 = length((xz - vec2( 10.5, -27.5)) / vec2(6.6, 5.4)) + w;
  float r3 = length((xz - vec2(-22.8,  -5.5)) / vec2(4.8, 5.8)) + w;
  float r4 = length((xz - vec2( 23.0,  -5.5)) / vec2(4.8, 5.8)) + w;
  return min(min(r1, r2), min(r3, r4));
}

vec4 evalCloudSlash(vec2 xz) {
  vec4 outV = vec4(0.0);
  if (uSlashParam.z > 0.005 && uSlashParam.x > 0.1) {
    vec2 a = uSlashAB.xy;
    vec2 b = uSlashAB.zw;
    vec2 ab = b - a;
    float len2 = max(1.0, dot(ab, ab));
    float lenAB = sqrt(len2);
    float rawT = dot(xz - a, ab) / len2;
    if (rawT >= -0.05 && rawT <= 1.05) {
      float alongT = clamp(rawT, 0.0, 1.0);
      vec2 dir = ab / lenAB;
      vec2 nrm = vec2(dir.y, -dir.x);
      float wobble = sin(alongT * 17.0 + 0.7) * 1.8 + sin(alongT * 37.0 - 1.2) * 0.8;
      float signedD = dot(xz - (a + ab * alongT), nrm) + wobble;
      float perpD = abs(signedD);
      float front = smoothstep(alongT - 0.08, alongT + 0.03, uSlashParam.y);
      float endTaper = smoothstep(-0.02, 0.12, rawT) * (1.0 - smoothstep(0.88, 1.02, rawT));
      float localOpen = uSlashParam.z * front * endTaper;
      if (localOpen > 0.005) {
        float hw = uSlashParam.x * (0.45 + 0.55 * localOpen) * (0.58 + 0.42 * sin(alongT * 3.14159));
        float cutAmt = (1.0 - smoothstep(hw * 0.42, hw * 1.15, perpD)) * localOpen;
        float ridgeLift = smoothstep(hw * 0.75, hw * 1.28, perpD) * (1.0 - smoothstep(hw * 1.42, hw * 2.65, perpD)) * localOpen;
        float litWall = smoothstep(hw * 0.55, hw * 1.10, signedD) * (1.0 - smoothstep(hw * 1.22, hw * 1.75, signedD));
        outV = vec4(cutAmt, ridgeLift, litWall * localOpen * uSlashParam.w, alongT);
      }
    }
  }
  return outV;
}

// Single-cell asymmetric 3-tier cauliflower cumulus massif (strictly contained inside its wide angular cell so ZERO cell-edge clipping!)
// Lower cellFreq (~1.1..1.35) means each tower slot spans 100-140m horizontally >> 35-55m height: broad flat dark base > height,
// leaning asymmetrically with wind, 3 distinct puff scales (broad base -> unequal mid shoulders -> smaller upper florets + attached wind-sheared crest), NO two towers alike!
vec2 evalCellTower(vec3 p, float az, float rDist, float cellFreq, float ringR, float ringW, float baseY, float hBase, float hVar, float seedOff, float isMode2) {
  float radialD = abs(rDist - ringR) / ringW;
  if (radialD > 1.38) return vec2(0.0, 0.5);

  float u = az * cellFreq + seedOff;
  float id = floor(u);
  float f = fract(u) - 0.5; // -0.5..+0.5 inside this wide cell

  // Smooth fade to 0 strictly before cell edge |f| = 0.5 -> GUARANTEES zero vertical cell-boundary slicing!
  float cellMask = smoothstep(0.49, 0.34, abs(f));
  if (cellMask <= 0.005) return vec2(0.0, 0.5);

  vec4 rnd = texture2D(tNoise, vec2(id * 0.137 + seedOff * 0.071, seedOff * 0.193 + 0.125));
  float r1 = rnd.r;
  float r2 = rnd.g;
  float r3 = rnd.b;
  float r4 = fract(rnd.r * 3.7 + rnd.g * 5.3);
  float r5 = fract(rnd.g * 4.1 + rnd.b * 2.9);

  float cellAz = (id + 0.5 - seedOff) / cellFreq;
  float uM = (cellAz + 0.30) / 0.24;
  float hD = (cellAz + 0.54) / 0.14;
  float rM = (cellAz - 0.44) / 0.58;
  float lM = (cellAz + 1.08) / 0.46;
  float underMoon   = exp(-uM * uM);
  float holdDip     = exp(-hD * hD);
  float rightMassif = exp(-rM * rM);
  float leftMassif  = exp(-lM * lM);
  float flankK = max(rightMassif, leftMassif * 0.90);

  // Height stays clearly LESS than base width (~100-140m wide vs ~24-52m tall -> true broad cumulus proportions!)
  float towerH = (hBase + hVar * (0.34 + 0.66 * r2))
               * (0.68 + 0.48 * flankK)
               * (1.0 - 0.40 * underMoon)
               * (1.0 - 0.32 * holdDip * (1.0 - max(0.0, isMode2) * 0.72));
  float h = p.y - baseY;
  if (h < -4.0 || h > towerH * 1.15) return vec2(0.0, 0.5);
  float hRawN = h / max(10.0, towerH);
  float hN = clamp(hRawN, 0.0, 1.0);

  // Broad horizontal footprint inside the cell (jitter kept modest so tower stays well inside cellMask)
  float jitterAz = (r1 - 0.5) * 0.10;
  float dx = (f - jitterAz) / (0.28 + 0.05 * r2);
  float dz = ((rDist - ringR) + (r3 - 0.5) * ringW * 0.30) / (ringW * 0.72);
  if (abs(dx) > 1.55 || abs(dz) > 1.40) return vec2(0.0, 0.5);

  // Consistent wind lean to the right (+dx) with per-tower variation
  float dxW = dx - (0.12 + 0.20 * r4) * hRawN;
  float side = r5 > 0.5 ? 1.0 : -1.0;

  // 4-lobe asymmetric cumulus massif (broad dark base + unequal mid shoulders + upper cauliflower crown)
  float hB1 = (hRawN - 0.20) / 0.30;
  float qBase = 1.0 - (dx * dx * 0.66 + dz * dz * 0.80 + hB1 * hB1);
  float xMA = (dxW - side * (0.22 + 0.14 * r3)) / (0.48 + 0.10 * r1);
  float hMA = (hRawN - (0.48 + 0.08 * r2)) / 0.28;
  float qMidA = 1.0 - (xMA * xMA + dz * dz * 1.05 + hMA * hMA);
  float xMB = (dxW + side * (0.34 + 0.14 * r5)) / (0.36 + 0.07 * r4);
  float hMB = (hRawN - (0.38 + 0.10 * r3)) / 0.23;
  float qMidB = 1.0 - (xMB * xMB + dz * dz * 1.18 + hMB * hMB);
  float xT = (dxW - side * (0.05 + 0.14 * r5)) / (0.33 + 0.07 * r2);
  float hT = (hRawN - (0.72 + 0.09 * r1)) / 0.24;
  float qTop = 1.0 - (xT * xT + dz * dz * 1.32 + hT * hT);

  float rawBlob = max(max(qBase, qTop), max(qMidA, qMidB));
  if (rawBlob <= -0.22) return vec2(0.0, 0.5);

  // Continuous world-space 3D cauliflower carving (single tap here; fine octaves added in cumulusDetail!)
  float lobe = billowDome(vnoise3(p * vec3(0.054, 0.062, 0.054) + vec3(seedOff * 2.3, 0.0, seedOff * 1.7)));
  float carved = rawBlob + (lobe - 0.46) * 0.52;
  if (carved <= 0.01) return vec2(0.0, 0.5);

  float botFlat = smoothstep(-0.02, 0.07, hRawN);
  float topRound = 1.0 - smoothstep(0.90, 1.14, hRawN);
  float env = clamp(carved * 1.46, 0.0, 1.30) * botFlat * topRound * cellMask;
  if (isMode2 < -0.5 && r3 < 0.34) env *= 0.22;
  return vec2(env, hN);
}

// 3-Layer Cumulonimbus Horizon Range: continuous connected dark cloud-base ridge + 3 rings of wide-base asymmetric cumulus towers!
vec3 evalHorizonTowers(vec3 p, vec3 pd, float seaBaseY, float isMode2) {
  float rDist = length(p.xz);
  if (rDist < 54.0 || rDist > 316.0) return vec3(0.0, 0.5, 0.5);
  float az = atan(pd.x, -pd.z);

  float bestEnv = 0.0;
  float bestH = 0.5;
  float bestTier = 0.5;

  // Continuous unbroken dark cumulus base bank connecting all towers' feet into the cloud sea (100% continuous in az & rDist -> ZERO seams!)
  if (rDist > 74.0 && rDist < 290.0 && p.y > seaBaseY - 4.0 && p.y < seaBaseY + 26.0) {
    float rBand = smoothstep(74.0, 108.0, rDist) * (1.0 - smoothstep(235.0, 290.0, rDist));
    float azW1 = vnoise2(vec2(az * 3.2 + 1.4, rDist * 0.014));
    float azW2 = vnoise2(vec2(az * 7.5 - 2.1, rDist * 0.028));
    float bankH = mix(10.5, 7.5, isMode2) + (billowDome(azW1) * 0.65 + billowDome(azW2) * 0.35) * mix(11.0, 7.5, isMode2);
    float hBank = p.y - (seaBaseY - 2.0);
    float hBN = clamp(hBank / max(6.0, bankH), 0.0, 1.0);
    float bankEnv = smoothstep(-2.0, 2.5, hBank) * (1.0 - smoothstep(bankH - 4.5, bankH + 1.5, hBank)) * rBand * 1.12;
    if (bankEnv > 0.01) {
      bestEnv = bankEnv;
      bestH = hBN * 0.52; // low dark shadowed base values so bright cumulus towers rise proudly above!
      bestTier = smoothstep(95.0, 210.0, rDist) * 0.85;
    }
  }

  // Single evalCellTower call selected by radial band (avoids 3x FXC inline blowup while preserving all 3 horizon rings!)
  if (rDist > 58.0 && rDist < 310.0) {
    float cFreq = 1.55;
    float rCent = 90.0;
    float rWid = 24.0;
    float bY = seaBaseY - 1.5;
    float hB = mix(15.0, 10.5, isMode2);
    float hV = mix(11.0, 8.5, isMode2);
    float sOff = 1.3;
    float m2Arg = -1.0;
    float rTier = 0.0;
    if (rDist >= 186.0) {
      cFreq = 1.48; rCent = 234.0; rWid = 48.0; bY = seaBaseY - 2.0;
      hB = mix(40.0, 28.0, isMode2); hV = mix(30.0, 23.0, isMode2);
      sOff = 8.85; m2Arg = isMode2; rTier = 1.0;
    } else if (rDist >= 112.0) {
      cFreq = 1.85; rCent = 148.0; rWid = 35.0; bY = seaBaseY - 1.5;
      hB = mix(31.0, 22.0, isMode2); hV = mix(24.0, 19.0, isMode2);
      sOff = 4.25; m2Arg = isMode2; rTier = 0.5;
    }
    vec2 tc = evalCellTower(p, az, rDist, cFreq, rCent, rWid, bY, hB, hV, sOff, m2Arg);
    if (tc.x > bestEnv) { bestEnv = tc.x; bestH = tc.y; bestTier = rTier; }
  }
  return vec3(bestEnv, bestH, bestTier);
}

// Compact top-stage macro evaluator (Mode 1 Hero Hold & Mode 2 Phase 2!)
// Returns vec4(macro, hN, tierOrNegSlash, slashRim)
vec4 evalTopMacro(vec3 p) {
  vec3 pd = p + vec3(-uTime * uDriftSpeed, 0.0, uTime * uDriftSpeed * 0.10);
  float macro = 0.0;
  float hOut = 0.5;
  float zTag = 0.5;
  float sRim = 0.0;
  float rDist = length(p.xz);

  float towerBaseY = uCloudY + 1.2;
  float isM2 = 1.0;
  if (uMode > 1.5) {
    // Mode 2: Continuous undulating moonlit cloud sea from terrace edge ALL THE WAY to the horizon & tower feet!
    // Gentle distant rolling swell rises slightly toward horizon (r = 55..260m) so low-cam sees a vast unbroken sea of clouds!
    float farSwell = smoothstep(42.0, 170.0, rDist) * (2.6 + 3.8 * billowDome(vnoise2(pd.xz * 0.015 + vec2(3.4, -1.9))));
    float seaTop = uCloudY + 5.8 + farSwell;
    float seaBot = uCloudY - 9.0;
    if (p.y <= seaTop + 2.0 && p.y >= seaBot - 1.5) {
      vec2 relP = p.xz - uPillarXZ;
      float edgeWarp = (vnoise2(pd.xz * 0.11 + vec2(1.7, -2.3)) - 0.5) * 2.4;
      float terraceClear = smoothstep(12.0, 15.8, max(abs(relP.x), abs(relP.y + 0.5)) + edgeWarp);
      if (terraceClear > 0.005) {
        float minRift = p2MinRift(p);
        float holeMask = smoothstep(0.72, 1.24, minRift);
        if (holeMask > 0.005) {
          float crest = p2SeaCrest(p.xz) + farSwell + smoothstep(0.72, 1.15, minRift) * (1.0 - smoothstep(1.15, 1.65, minRift)) * 1.25;
          hOut = clamp((p.y - seaBot) / max(1.0, crest - seaBot), 0.0, 1.0);
          float vert = smoothstep(seaBot, seaBot + 2.2, p.y) * (1.0 - smoothstep(crest - 1.6, crest + 0.7, p.y));
          macro = vert * terraceClear * holeMask * 1.20;
          zTag = mix(0.25, 0.55, smoothstep(85.0, 220.0, rDist));
        }
      }
    }
  } else {
    isM2 = 0.0;
    // Mode 1: Hero Hold continuous undulating cloud sea stretching ALL THE WAY to the horizon & merging into tower feet!
    // Gentle distant rise beyond r=55m keeps the sea visible as a vast rolling horizon plane behind the terrace wall in Hold & low angles!
    float holdFarLift = smoothstep(48.0, 165.0, rDist) * max(0.0, (-3.2 - uCloudY) * 0.82);
    float seaY = uCloudY + holdFarLift;
    if (p.y < seaY + 24.0 && p.y > seaY - 22.0) {
      float pillarR = length(p.xz - uPillarXZ);
      if (pillarR > 4.8) {
        float wave = holdSeaWave(pd.xz);
        float collarRing = smoothstep(9.0, 16.0, pillarR) * (1.0 - smoothstep(22.0, 44.0, pillarR));
        float collarWave = collarRing * 2.2;
        vec4 sl = evalCloudSlash(p.xz);
        float baseSeaTop = seaY + 1.5 + wave * 0.74 + collarWave + sl.y * 5.8 - sl.x * 11.5;
        float cDepth = clamp((baseSeaTop - p.y) / 20.0, 0.0, 1.0);
        float craterDist = length((p.xz - vec2(74.0, -6.0 + cDepth * 6.0)) / (vec2(62.0, 56.0) * (1.12 - 0.22 * cDepth)));
        float craterMask = smoothstep(0.78, 1.18, craterDist);
        float seaTop = baseSeaTop + smoothstep(0.78, 1.12, craterDist) * (1.0 - smoothstep(1.12, 1.65, craterDist)) * 4.0;
        float seaBot = seaY - 16.0 - sl.x * 3.0;
        float hN = clamp((p.y - seaBot) / max(1.0, seaTop - seaBot), 0.0, 1.0);
        float vert = smoothstep(seaBot, seaBot + 3.2, p.y) * (1.0 - smoothstep(seaTop - 2.6, seaTop + 0.9, p.y));
        float dSea = vert * smoothstep(4.8, 9.6, pillarR) * craterMask;
        if (dSea > 0.01) {
          macro = dSea * (1.16 + 0.14 * collarRing + 0.14 * sl.y);
          hOut = mix(hN, hN * 0.28, sl.x * 0.80);
          zTag = sl.x > 0.01 ? -sl.x : mix(0.22, 0.50, smoothstep(85.0, 220.0, rDist));
          sRim = sl.z * smoothstep(0.68, 0.96, hN);
        }
      }
    }
    towerBaseY = uCloudY + max(0.0, (-3.2 - uCloudY) * 0.82) + 2.0;
  }
  vec3 hr = evalHorizonTowers(p, pd, towerBaseY, isM2);
  if (hr.x > macro) { macro = hr.x; hOut = hr.y; zTag = hr.z; sRim = 0.0; }
  return vec4(clamp(macro, 0.0, 1.32), hOut, zTag, sRim);
}

// Distance along ray where |ro.xz + rd.xz * t| exits cylinder of radius R (returns 1e6 if vertical or misses)
float rayExitCyl(vec2 ro, vec2 rd, float R) {
  float a = dot(rd, rd);
  float res = 1e6;
  if (a > 0.00001) {
    float b = dot(ro, rd);
    float c = dot(ro, ro) - R * R;
    float disc = b * b - a * c;
    if (disc > 0.0) {
      res = (-b + sqrt(disc)) / a;
    }
  }
  return res;
}

void main() {
  if (uOpacity <= 0.01) { gl_FragColor = vec4(0.0); return; }

  vec3 rayOrig = uCamPos;
  vec3 rayDir;
  float sceneDist = 520.0;

#ifdef BAKE_PANO
  float azP = (vUv.x - 0.5) * 6.283185307;
  // Horizon-focused elevation mapping [-0.55, +1.15] rad (~97 deg) doubles vertical texel sharpness on clouds!
  float elP = mix(-0.55, 1.15, vUv.y);
  float cosEl = cos(elP);
  rayDir = normalize(vec3(sin(azP) * cosEl, sin(elP), -cos(azP) * cosEl));
#elif defined(BAKE_SEA)
  vec2 worldXZ = (vUv * 2.0 - 1.0) * 80.0;
  rayOrig = vec3(worldXZ.x, uCloudY + 12.0, worldXZ.y);
  rayDir = vec3(0.0, -1.0, 0.0);
  sceneDist = 28.0;
#else
  vec2 ndc = vUv * 2.0 - 1.0;
  rayDir = normalize(uCamFwd + uCamRight * (ndc.x * uTanHalfFov * uAspect) + uCamUp * ((ndc.y + uShiftY) * uTanHalfFov));
  float dC = linDepth(texture2D(tDepth, vUv).r);
  float viewCos = max(0.05, dot(rayDir, uCamFwd));
  sceneDist = (dC >= uFar * 0.94 ? 520.0 : dC) / viewCos;
#endif

  float p2LowRay = (uMode > 1.5 && rayDir.y > -0.22) ? 1.0 : 0.0;
  float farLiftMax = uMode > 1.5 ? 0.0 : max(0.0, (-3.2 - uCloudY) * 0.82);
  float towerBaseY = uMode > 1.5 ? (uCloudY + 1.2) : (uCloudY + farLiftMax + 2.0);
  float slashLift = uSlashParam.z > 0.005 ? 6.0 : 0.0;
  float seaNearTopY = uMode > 1.5 ? (uCloudY + 6.0) : (uCloudY + 11.8 + slashLift);
  float seaFarTopY  = uMode > 1.5 ? (uCloudY + 13.0) : (uCloudY + farLiftMax + 15.0 + slashLift);
  float ring1TopY = towerBaseY + (uMode > 1.5 ? 25.0 : 34.0);
  float ring2TopY = towerBaseY + (uMode > 1.5 ? 54.0 : 70.0);
  float ring3TopY = towerBaseY + (uMode > 1.5 ? 66.0 : 86.0);

  float yMin = uMode > 1.5 ? (uCloudY - (p2LowRay > 0.5 ? 12.0 : 9.5)) : (uCloudY - 24.0);
  float yMax = uMode > 1.5 ? (p2LowRay > 0.5 ? ring3TopY : (uCloudY + 6.8)) : ring3TopY;
  float tStart = 3.5;
  float tEnd = min(sceneDist, uMode > 1.5 ? (p2LowRay > 0.5 ? 345.0 : 120.0) : 345.0);

  if (abs(rayDir.y) > 0.0005) {
    float ty0 = (yMin - rayOrig.y) / rayDir.y;
    float ty1 = (yMax - rayOrig.y) / rayDir.y;
    tStart = max(tStart, min(ty0, ty1));
    tEnd = min(tEnd, max(ty0, ty1));
  } else if (rayOrig.y < yMin || rayOrig.y > yMax) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Analytical bounding-cylinder skips BEFORE the loop: jump empty air between camera and horizon rings in 0 steps!
  // Keeps 26-step Mid tier identical to 48-step High tier across Ring 1/2/3 towers, cuts open-sky cost to 0 steps, and compiles fast in WebGL1/FXC!
  if (uMode <= 1.5 || p2LowRay > 0.5) {
    float tCyl316 = rayExitCyl(rayOrig.xz, rayDir.xz, 316.0);
    if (tCyl316 > 0.0 && tCyl316 < 1e5) tEnd = min(tEnd, tCyl316);
    if (rayDir.y >= -0.001) {
      float tCyl52 = rayExitCyl(rayOrig.xz, rayDir.xz, 52.0);
      float tCyl102 = rayExitCyl(rayOrig.xz, rayDir.xz, 102.0);
      float tCyl172 = rayExitCyl(rayOrig.xz, rayDir.xz, 172.0);
      float yAtStart = rayOrig.y + rayDir.y * tStart;
      if (yAtStart > seaNearTopY && tCyl52 > tStart && tCyl52 < 1e5) {
        tStart = tCyl52;
      }
      float yAt52 = rayOrig.y + rayDir.y * tStart;
      if (yAt52 > ring1TopY && tCyl102 > tStart && tCyl102 < 1e5) {
        tStart = tCyl102;
      }
      float yAt102 = rayOrig.y + rayDir.y * tStart;
      if (yAt102 > ring2TopY && tCyl172 > tStart && tCyl172 < 1e5) {
        tStart = tCyl172;
      }
      if (rayOrig.y + rayDir.y * tStart > ring3TopY) {
        gl_FragColor = vec4(0.0);
        return;
      }
    }
  }
  if (tEnd <= tStart + 0.4) { gl_FragColor = vec4(0.0); return; }

  vec3 lightDir = normalize(uMoonDir);
  float cosTheta = dot(rayDir, lightDir);
  float hgTotal = mix(hgPhase(cosTheta, -0.18), hgPhase(cosTheta, 0.64), 0.38) * 2.35;
  float silverLobe = pow(clamp(cosTheta, 0.0, 1.0), 6.0);

  // Photographic Moonlit Cumulonimbus Palette (moon_over_cumulus_dusk.jpg + moon_broken_clouds_silver.jpg):
  // Lit cloud tops = bright silver-blue-white (CLEARLY brighter than sky & outer moon halo!)
  // Shadowed cloud undersides & near dark foreground cloud bank = deep slate-navy (CLEARLY darker than sky!)
  vec3 keyCol    = vec3(0.90, 0.99, 1.15);
  vec3 ambTop    = vec3(0.105, 0.142, 0.198);
  vec3 ambBot    = vec3(0.004, 0.008, 0.016);
  vec3 airHorCol = vec3(0.032, 0.048, 0.072);
  vec3 fireCol   = vec3(1.18, 0.42, 0.060);
  vec3 boltCol   = vec3(0.86, 1.05, 1.44);
  float stormTopScale = mix(0.52, 1.0, uMoonVis);
  float ambMoonScale = mix(0.68, 1.0, uMoonVis);
  float silverMoonScale = mix(0.35, 1.0, uMoonVis);
  float topBpK = mix(0.40, 0.65, uStormCap);
  float topLrMul = mix(0.58, 0.52, uStormCap);
  float topLrMin = mix(12.0, 11.0, uStormCap);
  float topLrMax = mix(32.0, 26.0, uStormCap);
  float topMaxRMul = mix(1.85, 1.75, uStormCap);
  vec3 topBoltCol = mix(boltCol, vec3(0.68, 0.80, 1.02), uStormCap);
  float topGain = mix(1.45, 0.58, uStormCap);
  float topRadExp = mix(2.2, 2.4, uStormCap);
  float topRadLo = mix(0.82, 0.78, uStormCap);
  float topBumpLo = mix(0.08, 0.10, uStormCap);
  float topBumpHi = mix(0.48, 0.50, uStormCap);
  float topCrevBase = mix(0.30, 0.24, uStormCap);
  float topCrevMul = mix(0.90, 0.82, uStormCap);

#if defined(BAKE_PANO) || defined(BAKE_SEA)
  float jitter = 0.5;
#else
  float jitter = r2Jitter(gl_FragCoord.xy);
#endif
  float trans = 1.0;
  vec3 accCol = vec3(0.0);
  float extScale = uMode > 1.5 ? (p2LowRay > 0.5 ? 0.25 : 0.32) : 0.26;

  // Adaptive two-stage raymarch with analytical empty-air skip & non-oscillating fine-mode entry!
  float t = tStart + jitter * 1.4;
  bool coarseMode = true;
  int emptyStreak = 0;
  float lastCoarse = 3.5;
#ifdef BAKE_PANO
  const float transCut = 0.035;
  for (int i = 0; i < 16; i++) {
#elif defined(MID_TIER)
  const float transCut = 0.035;
  for (int i = 0; i < 16; i++) {
#else
  const float transCut = 0.015;
  for (int i = 0; i < 32; i++) {
#endif
    if (i >= uSteps || t >= tEnd || trans < transCut) break;
    float fracT = clamp((t - tStart) / max(1.0, tEnd - tStart), 0.0, 1.0);
    vec3 p = rayOrig + rayDir * t;
    vec4 mOut = evalTopMacro(p);

#ifdef MID_TIER
    float stepLen = mix(3.0, 5.2, fracT);
#else
    float stepLen = mix(1.8, 3.4, fracT);
#endif
    if (mOut.x <= 0.02) {
      if (coarseMode) {
        float cStep = (p.y > seaFarTopY) ? mix(12.5, 22.0, fracT) : mix(6.5, 13.5, fracT);
        lastCoarse = cStep;
        t += cStep;
      } else {
        t += stepLen;
        emptyStreak++;
        if (emptyStreak >= 3) coarseMode = true;
      }
      continue;
    }
    if (coarseMode && i > 0) {
      t = max(tStart, t - min(lastCoarse * 0.65, 9.0));
      coarseMode = false;
      emptyStreak = 0;
      continue;
    }
    coarseMode = false;
    emptyStreak = 0;
    vec3 detailP = p + vec3(-uTime * uDriftSpeed, 0.0, uTime * uDriftSpeed * 0.10);
    float isSea = (uMode > 1.5 && length(p.xz) <= 58.0) ? 1.0 : 0.0;
    // Scale-2 Cauliflower Florets growing cleanly ON the primary lobes — soft yet crisp silhouette (NO furry wool fringe!)
    float dScale = isSea > 0.5 ? 0.078 : 0.068;
    vec3 dCoord = detailP * vec3(dScale, dScale * 1.12, dScale);
    vec2 cd = cumulusDetail(dCoord);
    float erode = (1.0 - cd.x) * mix(0.84, 0.34, smoothstep(0.52, 1.15, mOut.x));
    float d = smoothstep(0.06, 0.24, mOut.x - erode);

    if (d > 0.008) {
      float hN = mOut.y;
      float crev = cd.y;
      float slashDeep = mOut.z < -0.005 ? -mOut.z : 0.0;
      float slashRim = mOut.w;

      // Single-tap directional shadow march toward Moon + analytical lower-body self-occlusion (keeps FXC compile < 1.5s!)
      float shNear = isSea > 0.5 ? 1.8 : 3.4;
      vec3 shCoord = (detailP + lightDir * shNear) * vec3(dScale, dScale * 1.15, dScale);
      float shDetail = billowDome(vnoise3(shCoord));
      float shAcc = shDetail * (0.74 + 0.92 * mOut.x) + (1.0 - smoothstep(0.52, 1.0, hN)) * 0.45;

      float od = shAcc * 1.85;
      float beerDirect = exp(-od);
      float directVis  = max(beerDirect, exp(-od * 0.28) * 0.20);
      float powder     = 1.0 - 0.58 * exp(-d * 5.2);
      float directLit  = directVis * mix(1.0, powder * 1.45, 0.38);

      float crevAo = mix(0.30, 1.0, crev);
      float cavityAo = mix(0.06, 1.0, smoothstep(0.10, 0.86, hN)) * crevAo;
      float heightLit = mix(0.04, 1.0, smoothstep(0.24, 0.80, hN));

      // Tight silver lining along thin grazed rims facing the Moon (crisp edge, NOT furry white fringe!)
      float thinEdge = exp(-shAcc * 1.15) * (1.0 - smoothstep(0.22, 0.78, d)) * smoothstep(0.34, 0.90, hN);
      float silver = silverLobe * thinEdge * (0.80 + 0.45 * uDuskRim);

      // Undulating cloud sea directional slope shading derived from directional shadow contrast (zero redundant noise taps!)
      float seaShade = 1.0;
      if (uMode > 1.5 && p.y < uCloudY + 6.5) {
        float slope = clamp(0.62 + (cd.x - shDetail) * 0.85, 0.16, 1.24);
        seaShade = mix(0.18, 1.20, smoothstep(uCloudY - 3.0, uCloudY + 4.4, p.y) * slope);
      }

      // Near dark foreground ridge (Ring 1, tier 0) stays deeply shadowed so bright mid towers shine behind it (moon_over_cumulus_dusk.jpg!)
      float nearDarkK = (mOut.z >= 0.0 && mOut.z < 0.15) ? 0.38 : 1.0;

      vec3 localLight = mix(ambBot, ambTop, cavityAo) * (0.50 + 0.50 * directVis) * seaShade * nearDarkK * ambMoonScale;
      localLight += keyCol * stormTopScale * (directLit * hgTotal * heightLit * crevAo * seaShade * nearDarkK + silver * 1.45 * nearDarkK * silverMoonScale);

      if (slashDeep > 0.01) localLight *= (1.0 - slashDeep * 0.72);
      if (slashRim > 0.01) localLight += keyCol * slashRim * (0.35 + 0.55 * directVis);

      if (uFireGlow > 0.01) {
        float warmAmt = 0.0;
        if (uMode > 1.5) {
          float mr = p2MinRift(p);
          float riftGlow = exp(-max(0.0, mr - 0.66) * 2.35) * (1.0 - smoothstep(0.32, 0.94, hN));
          warmAmt = uFireGlow * uFirePulse * (riftGlow * 1.05 + (1.0 - smoothstep(0.0, 0.42, hN)) * 0.05) * (1.0 - p2LowRay * 0.60);
        } else {
          float cDepth = clamp((uCloudY + 6.0 - p.y) / 22.0, 0.0, 1.0);
          float cDist = length((p.xz - vec2(84.0, -10.0 + cDepth * 6.0)) / (vec2(48.0, 44.0) * (1.10 - 0.20 * cDepth)));
          float innerWall = exp(-max(0.0, cDist - 0.70) * 3.1);
          float underFace = (1.0 - smoothstep(0.08, 0.62, hN)) * 0.78 + smoothstep(0.05, 0.72, cDepth) * 0.52;
          warmAmt = uFireGlow * uFirePulse * min(0.68, innerWall * underFace * 0.50);
        }
        localLight += fireCol * warmAmt;
      }

#ifndef BAKE_PANO
      // Localized internal cloud lightning lantern (uStormCap=0 -> original 8409f94; uStormCap=1 -> Temple storm-capped pale grey)
      vec3 topBoltAccum = vec3(0.0);
      for (int li = 0; li < 2; li++) {
        float bpRaw = uBoltPow[li].x;
        if (bpRaw > 0.01) {
          float bp = bpRaw / (1.0 + bpRaw * topBpK);
          vec3 lp = uBoltPos[li].xyz;
          float lr = clamp(uBoltPos[li].w * topLrMul, topLrMin, topLrMax);
          vec3 toL = lp - p;
          float d2 = dot(toL, toL);
          float maxR = lr * topMaxRMul;
          if (d2 < maxR * maxR) {
            float dNorm = sqrt(d2) / lr;
            float radial = exp(-dNorm * dNorm * topRadExp) * (1.0 - smoothstep(topRadLo, topMaxRMul, dNorm));
            float bumpReveal = smoothstep(topBumpLo, topBumpHi, d) * (topCrevBase + topCrevMul * crev);
            topBoltAccum += topBoltCol * bp * radial * bumpReveal * topGain;
          }
        }
      }
      localLight += mix(topBoltAccum, topBoltAccum / (vec3(1.0) + topBoltAccum * 3.8), uStormCap);
#endif

      // 3-layer distance aerial perspective: Ring 1 dark/contrasty, Ring 2 crisp moonlit, Ring 3 paler/cooler/lower-contrast!
      float aerial = 1.0 - exp(-max(0.0, t - 92.0) * 0.0036);
      float tierBoost = mOut.z > 0.75 ? 0.30 : 0.0;
      localLight = mix(localLight, airHorCol, clamp(aerial * 0.54 + tierBoost, 0.0, 0.70));

      float sigma = d * extScale;
      float stepAlpha = 1.0 - exp(-sigma * stepLen);
      accCol += (trans * stepAlpha) * localLight;
      trans *= (1.0 - stepAlpha);
    }
    t += stepLen;
  }

  vec3 outRgb = max(vec3(0.0), accCol * uOpacity);
  float outA = clamp((1.0 - trans) * uOpacity, 0.0, 1.0);
  if (uEncodeSqrt > 0.5) {
    float td = triDither(gl_FragCoord.xy) * (0.85 / 255.0);
    outRgb = clamp(sqrt(outRgb) + vec3(td), 0.0, 1.0);
    outA = clamp(outA + td * 0.5, 0.0, 1.0);
  }
  gl_FragColor = vec4(outRgb, outA);
}
`;

// Edge-Preserving 5-Tap Cross Bilateral Filter -> cloudBlurRt (WebGL1 / GLSL ES 1.00)
const BLUR_FS = `
precision highp float;
uniform sampler2D tClouds;
uniform sampler2D tDepth;
uniform vec2 uCloudRes;
uniform float uNear, uFar;
varying vec2 vUv;

float linDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(0.0001, uFar + uNear - z * (uFar - uNear));
}

float depthWeight(float d0, float dn, float farCut) {
  if (d0 >= farCut && dn >= farCut) return 1.0;
  float diff = abs(dn - d0);
  return exp(-diff / max(1.0, min(d0, dn) * 0.12));
}

void main() {
  vec2 px = 0.90 / max(uCloudRes, vec2(1.0));
  float farCut = uFar * 0.90;
  float d0 = linDepth(texture2D(tDepth, vUv).r);

  vec4 c11 = texture2D(tClouds, vUv);
  float wSum = 2.6;
  vec4 acc = c11 * 2.6;

  vec2 uv10 = clamp(vUv + vec2(  0.0, -px.y), vec2(0.0), vec2(1.0));
  vec2 uv01 = clamp(vUv + vec2(-px.x,   0.0), vec2(0.0), vec2(1.0));
  vec2 uv21 = clamp(vUv + vec2( px.x,   0.0), vec2(0.0), vec2(1.0));
  vec2 uv12 = clamp(vUv + vec2(  0.0,  px.y), vec2(0.0), vec2(1.0));
  vec2 uv00 = clamp(vUv + vec2(-px.x, -px.y), vec2(0.0), vec2(1.0));
  vec2 uv20 = clamp(vUv + vec2( px.x, -px.y), vec2(0.0), vec2(1.0));
  vec2 uv02 = clamp(vUv + vec2(-px.x,  px.y), vec2(0.0), vec2(1.0));
  vec2 uv22 = clamp(vUv + vec2( px.x,  px.y), vec2(0.0), vec2(1.0));

  vec4 s10 = texture2D(tClouds, uv10);
  float w10 = 1.6 * depthWeight(d0, linDepth(texture2D(tDepth, uv10).r), farCut) * exp(-abs(s10.a - c11.a) * 0.65);
  acc += s10 * w10; wSum += w10;

  vec4 s01 = texture2D(tClouds, uv01);
  float w01 = 1.6 * depthWeight(d0, linDepth(texture2D(tDepth, uv01).r), farCut) * exp(-abs(s01.a - c11.a) * 0.65);
  acc += s01 * w01; wSum += w01;

  vec4 s21 = texture2D(tClouds, uv21);
  float w21 = 1.6 * depthWeight(d0, linDepth(texture2D(tDepth, uv21).r), farCut) * exp(-abs(s21.a - c11.a) * 0.65);
  acc += s21 * w21; wSum += w21;

  vec4 s12 = texture2D(tClouds, uv12);
  float w12 = 1.6 * depthWeight(d0, linDepth(texture2D(tDepth, uv12).r), farCut) * exp(-abs(s12.a - c11.a) * 0.65);
  acc += s12 * w12; wSum += w12;

  vec4 s00 = texture2D(tClouds, uv00);
  float w00 = 1.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv00).r), farCut) * exp(-abs(s00.a - c11.a) * 0.65);
  acc += s00 * w00; wSum += w00;

  vec4 s20 = texture2D(tClouds, uv20);
  float w20 = 1.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv20).r), farCut) * exp(-abs(s20.a - c11.a) * 0.65);
  acc += s20 * w20; wSum += w20;

  vec4 s02 = texture2D(tClouds, uv02);
  float w02 = 1.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv02).r), farCut) * exp(-abs(s02.a - c11.a) * 0.65);
  acc += s02 * w02; wSum += w02;

  vec4 s22 = texture2D(tClouds, uv22);
  float w22 = 1.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv22).r), farCut) * exp(-abs(s22.a - c11.a) * 0.65);
  acc += s22 * w22; wSum += w22;

  gl_FragColor = acc / max(0.001, wSum);
}
`;

// Clean 1-tap hardware-linear premultiplied composite onto targetRt (ZERO feedback loop!)
const COMP_FS = `
precision highp float;
uniform sampler2D tClouds;
uniform float uEncodeSqrt, uTarget8Bit;
varying vec2 vUv;
float triDither(vec2 p) {
  float a = fract(0.7548776662 * p.x + 0.5698402909 * p.y);
  float b = fract(0.7548776662 * (p.x + 37.0) + 0.5698402909 * (p.y + 19.0));
  return a + b - 1.0;
}
void main() {
  vec4 outC = texture2D(tClouds, vUv);
  if (outC.a <= 0.003) discard;
  if (uEncodeSqrt > 0.5) {
    outC.rgb = outC.rgb * outC.rgb;
  }
  if (uTarget8Bit > 0.5) {
    outC.rgb = max(vec3(0.0), outC.rgb + vec3(triDither(gl_FragCoord.xy) * (0.85 / 255.0)));
  }
  gl_FragColor = outC;
}
`;

// Low / WebGL1 Tier Unified Panorama Sky Composite (renders at z=0.99998 with hardware depthTest=true!)
// 5-tap micro-smooth on baked equirectangular panorama ensures zero jitter dots at 1024x512!
const PANO_COMP_FS = `
precision highp float;
uniform sampler2D tPano;
uniform vec2 uPanoRes;
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform float uTanHalfFov, uAspect, uShiftY, uOpacity, uDriftAz, uEncodeSqrt, uTarget8Bit, uStormCap;
uniform vec4 uBoltDir[4];
varying vec2 vUv;
float triDither(vec2 p) {
  float a = fract(0.7548776662 * p.x + 0.5698402909 * p.y);
  float b = fract(0.7548776662 * (p.x + 37.0) + 0.5698402909 * (p.y + 19.0));
  return a + b - 1.0;
}

void main() {
  if (uOpacity <= 0.01) discard;
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rayDir = normalize(
    uCamFwd
    + uCamRight * (ndc.x * uTanHalfFov * uAspect)
    + uCamUp * ((ndc.y + uShiftY) * uTanHalfFov)
  );
  float az = atan(rayDir.x, -rayDir.z) + uDriftAz;
  float el = asin(clamp(rayDir.y, -1.0, 1.0));
  float vEl = clamp((el - (-0.55)) / 1.70, 0.002, 0.998);
  vec2 pUv = vec2(fract(az / 6.283185307 + 0.5), vEl);
  vec2 px = 0.55 / max(uPanoRes, vec2(1.0));
  vec4 c = texture2D(tPano, pUv) * 0.52
         + texture2D(tPano, vec2(fract(pUv.x + px.x), pUv.y)) * 0.12
         + texture2D(tPano, vec2(fract(pUv.x - px.x), pUv.y)) * 0.12
         + texture2D(tPano, vec2(pUv.x, clamp(pUv.y + px.y, 0.002, 0.998))) * 0.12
         + texture2D(tPano, vec2(pUv.x, clamp(pUv.y - px.y, 0.002, 0.998))) * 0.12;
  if (c.a <= 0.004) discard;
  if (uEncodeSqrt > 0.5) {
    c.rgb = c.rgb * c.rgb;
  }

  float lum = dot(c.rgb, vec3(0.30, 0.40, 0.30));
  vec3 litAdd = vec3(0.0);
  vec3 panoCol = mix(vec3(0.34, 0.46, 0.68), vec3(0.22, 0.28, 0.40), uStormCap);
  for (int i = 0; i < 4; i++) {
    float pwr = uBoltDir[i].w;
    if (pwr > 0.01) {
      float cd = max(0.0, dot(rayDir, uBoltDir[i].xyz));
      float bp = pwr / (1.0 + pwr * 0.65);
      float spot = pow(cd, 44.0) * bp;
      litAdd += panoCol * spot * (mix(0.18, 0.16, uStormCap) + mix(0.62, 0.52, uStormCap) * clamp(lum * 3.0, 0.0, 1.0)) * c.a;
    }
  }
  litAdd = litAdd / (vec3(1.0) + litAdd * mix(0.85, 3.8, uStormCap));
  vec3 finalRgb = (c.rgb + litAdd) * uOpacity;
  if (uTarget8Bit > 0.5) {
    finalRgb = max(vec3(0.0), finalRgb + vec3(triDither(gl_FragCoord.xy) * (0.85 / 255.0)));
  }
  gl_FragColor = vec4(finalRgb, c.a * uOpacity);
}
`;

export class VolumetricCloudSystem implements VolumetricSkyHook {
  readonly cfg: VolumetricCloudConfig = {
    cloudY: 22.0,
    mode: 0,
    punchAmt: 0,
    breakout: 0,
    fireGlow: 0.85,
    duskRim: 0.45,
    opacity: 1.0,
    driftSpeed: 1.4,
    fireSeaY: -6.8,
    skyMood: 0,
    stars: 0.15,
    pillarX: 0,
    pillarZ: 0,
    tierOverride: 'auto',
    moonVis: 1.0,
    stormFlashCap: 0.0,
  };

  /** Optional world-space origin offset during 1-world T2 skyward ascent (0,0,0 in steady P1/P2 -> bit-identical!). */
  readonly worldOffset = new THREE.Vector3(0, 0, 0);

  private cloudRt: THREE.WebGLRenderTarget;
  private cloudBlurRt: THREE.WebGLRenderTarget;
  private panoRt: THREE.WebGLRenderTarget;
  private seaBakeRt: THREE.WebGLRenderTarget;
  private skyMat: THREE.ShaderMaterial;
  private cloudMatP1: THREE.ShaderMaterial;
  private cloudMatTop: THREE.ShaderMaterial;
  private cloudMatTopMid: THREE.ShaderMaterial | null = null;
  private bakePanoMatP1: THREE.ShaderMaterial | null = null;
  private bakePanoMatTop: THREE.ShaderMaterial | null = null;
  private bakeSeaMat: THREE.ShaderMaterial | null = null;
  private panoCompMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private quadGeo = new THREE.PlaneGeometry(2, 2);
  private skyScene = new THREE.Scene();
  private cloudMesh: THREE.Mesh;
  private cloudScene = new THREE.Scene();
  private bakeMesh: THREE.Mesh;
  private bakeScene = new THREE.Scene();
  private panoCompScene = new THREE.Scene();
  private lowSeaScene = new THREE.Scene();
  private lowSeaMesh: THREE.Mesh;
  private blurScene = new THREE.Scene();
  private compScene = new THREE.Scene();
  private orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  private bolts: CloudBoltLight[] = [];
  private autoFlashTimer = 1.8;
  private camRight = new THREE.Vector3();
  private camUp = new THREE.Vector3();
  private camFwd = new THREE.Vector3();
  private boltPosArr = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
  private boltPowArr = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
  private boltDirArr = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
  private slashAB = new THREE.Vector4(0, 0, 0, 0);
  private slashParam = new THREE.Vector4(0, 0, 0, 0);
  private slashState: {
    active: boolean;
    age: number;
    halfWidth: number;
    sweepDur: number;
    holdDur: number;
    closeDur: number;
  } = { active: false, age: 0, halfWidth: 11.5, sweepDur: 0.36, holdDur: 1.35, closeDur: 2.4 };
  private lastW = 0;
  private lastH = 0;
  private lastScale = 0;
  private halfFloatCap: boolean | null = null;
  private bakedPanoKey = '';
  private bakedPanoTime = 0;
  private bakedSeaDone = false;
  /** Optional soft-card cloud scene used on Low tier ONLY during the ~2s Cloud Punch interior! */
  lowCloudScene: THREE.Scene | null = null;
  private compiledMats = new Set<THREE.ShaderMaterial>();
  private compilingMats = new Set<THREE.ShaderMaterial>();
  private lastRenderPath: 'vol' | 'low' | null = null;
  private prewarmPromise: Promise<void> | null = null;
  lastPrewarmMs = 0;
  lastPrewarmAsync = false;

  private makeCloudUniforms(withDepth: boolean) {
    return {
      ...(withDepth ? { tDepth: { value: null as THREE.Texture | null } } : {}),
      tNoise: { value: getCloudNoiseTex() },
      uCloudRes: { value: new THREE.Vector2(640, 360) },
      uCamPos: { value: new THREE.Vector3() },
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
      uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
      uMoonDir: { value: TEMPLE_MOON_DIR.clone() },
      uTanHalfFov: { value: 0.5 },
      uAspect: { value: 16 / 9 },
      uShiftY: { value: 0 },
      uNear: { value: 0.1 },
      uFar: { value: 400 },
      uTime: { value: 0 },
      uCloudY: { value: 22.0 },
      uMode: { value: 0 },
      uPunchAmt: { value: 0 },
      uBreakout: { value: 0 },
      uFireGlow: { value: 0.85 },
      uDuskRim: { value: 0.45 },
      uOpacity: { value: 1.0 },
      uDriftSpeed: { value: 1.4 },
      uFireSeaY: { value: -6.8 },
      uSkyMood: { value: 0 },
      uEncodeSqrt: { value: 0 },
      uMoonVis: { value: 1.0 },
      uStormCap: { value: 0.0 },
      uPillarXZ: { value: new THREE.Vector2(0, 0) },
      uSteps: { value: 48 },
      uLightSteps: { value: 2 },
      uFirePulse: { value: 1.0 },
      uBoltPos: { value: this.boltPosArr },
      uBoltPow: { value: this.boltPowArr },
      uSlashAB: { value: this.slashAB },
      uSlashParam: { value: this.slashParam },
    };
  }

  constructor() {
    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
      type: THREE.UnsignedByteType,
    };
    this.cloudRt = new THREE.WebGLRenderTarget(16, 16, rtOpts);
    this.cloudBlurRt = new THREE.WebGLRenderTarget(16, 16, rtOpts);
    this.panoRt = new THREE.WebGLRenderTarget(1024, 512, {
      ...rtOpts,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    });
    this.seaBakeRt = new THREE.WebGLRenderTarget(256, 256, rtOpts);

    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VS,
      fragmentShader: SKY_FS,
      depthTest: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        uRes: { value: new THREE.Vector2(1280, 720) },
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 1, 0) },
        uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
        uMoonDir: { value: TEMPLE_MOON_DIR.clone() },
        uTanHalfFov: { value: 0.5 },
        uAspect: { value: 16 / 9 },
        uShiftY: { value: 0 },
        uSkyMood: { value: 0 },
        uStars: { value: 0.2 },
        uTime: { value: 0 },
        uBreakout: { value: 0 },
        uTarget8Bit: { value: 0 },
        uMoonVis: { value: 1.0 },
      },
    });
    const skyMesh = new THREE.Mesh(this.quadGeo, this.skyMat);
    skyMesh.frustumCulled = false;
    this.skyScene.add(skyMesh);

    this.cloudMatP1 = new THREE.ShaderMaterial({
      vertexShader: FULL_VS,
      fragmentShader: '#define MID_TIER 1\n' + CLOUD_P1_FS_BODY,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: this.makeCloudUniforms(true),
    });
    // 28f: Use the lean MID_TIER compile-time kernel for cloudMatTop so D3D11 FXC compiles in ~1.4s instead of 58s!
    // High tier keeps full 1/2 screen resolution & 30 steps; Mid tier shares the exact same compiled program at 1/3 res & 26 steps (0ms tier-drop switch!).
    this.cloudMatTop = new THREE.ShaderMaterial({
      vertexShader: FULL_VS,
      fragmentShader: '#define MID_TIER 1\n' + CLOUD_TOP_FS_BODY,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: this.makeCloudUniforms(true),
    });
    this.cloudMesh = new THREE.Mesh(this.quadGeo, this.cloudMatP1);
    this.cloudMesh.frustumCulled = false;
    this.cloudScene.add(this.cloudMesh);

    this.bakeMesh = new THREE.Mesh(this.quadGeo, this.cloudMatP1);
    this.bakeMesh.frustumCulled = false;
    this.bakeScene.add(this.bakeMesh);

    this.panoCompMat = new THREE.ShaderMaterial({
      vertexShader: PANO_VS,
      fragmentShader: PANO_COMP_FS,
      depthTest: true,
      depthWrite: false,
      transparent: true,
      fog: false,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      uniforms: {
        tPano: { value: this.panoRt.texture },
        uPanoRes: { value: new THREE.Vector2(1536, 768) },
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 1, 0) },
        uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
        uTanHalfFov: { value: 0.5 },
        uAspect: { value: 16 / 9 },
        uShiftY: { value: 0 },
        uOpacity: { value: 1.0 },
        uDriftAz: { value: 0 },
        uEncodeSqrt: { value: 0 },
        uTarget8Bit: { value: 0 },
        uStormCap: { value: 0.0 },
        uBoltDir: { value: this.boltDirArr },
      },
    });
    const panoCompMesh = new THREE.Mesh(this.quadGeo, this.panoCompMat);
    panoCompMesh.frustumCulled = false;
    this.panoCompScene.add(panoCompMesh);

    const lowSeaGeo = new THREE.PlaneGeometry(160, 160);
    lowSeaGeo.rotateX(-Math.PI / 2);
    const lowSeaMat = new THREE.MeshBasicMaterial({
      map: this.seaBakeRt.texture,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    this.lowSeaMesh = new THREE.Mesh(lowSeaGeo, lowSeaMat);
    this.lowSeaMesh.frustumCulled = false;
    this.lowSeaScene.add(this.lowSeaMesh);

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VS,
      fragmentShader: BLUR_FS,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        tClouds: { value: this.cloudRt.texture },
        tDepth: { value: null as THREE.Texture | null },
        uCloudRes: { value: new THREE.Vector2(640, 360) },
        uNear: { value: 0.1 },
        uFar: { value: 400 },
      },
    });
    const blurMesh = new THREE.Mesh(this.quadGeo, this.blurMat);
    blurMesh.frustumCulled = false;
    this.blurScene.add(blurMesh);

    this.compMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VS,
      fragmentShader: COMP_FS,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      fog: false,
      toneMapped: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      uniforms: {
        tClouds: { value: this.cloudBlurRt.texture },
        uEncodeSqrt: { value: 0 },
        uTarget8Bit: { value: 0 },
      },
    });
    const compMesh = new THREE.Mesh(this.quadGeo, this.compMat);
    compMesh.frustumCulled = false;
    this.compScene.add(compMesh);
  }

  getSkyMood(): number {
    return this.cfg.skyMood;
  }

  effectiveTier(): 'high' | 'mid' | 'low' {
    if (this.cfg.tierOverride !== 'auto') return this.cfg.tierOverride;
    const t: Tier = QUALITY.tier;
    if (t === 'ultra' || t === 'high') return 'high';
    if (t === 'mid') return 'mid';
    return 'low';
  }

  isVolumetricActive(renderer?: THREE.WebGLRenderer): boolean {
    if (this.effectiveTier() === 'low') return false;
    if (renderer) {
      const cap = renderer.capabilities;
      if (!cap.isWebGL2 && !renderer.extensions.has('WEBGL_depth_texture')) return false;
    }
    return true;
  }

  clearBolts() {
    this.bolts.length = 0;
  }

  flashAt(x: number, y: number, z: number, power = 1.9, radius = 48.0, life = 0.28) {
    let slot = this.bolts.find(b => b.age >= b.life);
    if (!slot) {
      if (this.bolts.length < 4) {
        slot = { x, y, z, radius, power, age: 0, life };
        this.bolts.push(slot);
        return;
      }
      slot = this.bolts.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    }
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.radius = radius;
    slot.power = power;
    slot.age = 0;
    slot.life = Math.max(0.08, life);
  }

  triggerCloudSlash(
    ax: number, az: number,
    bx: number, bz: number,
    halfWidth = 11.5,
    sweepDur = 0.36,
    holdDur = 1.4,
    closeDur = 2.4,
  ) {
    this.slashAB.set(ax, az, bx, bz);
    this.slashState = {
      active: true,
      age: 0,
      halfWidth,
      sweepDur: Math.max(0.08, sweepDur),
      holdDur: Math.max(0.1, holdDur),
      closeDur: Math.max(0.2, closeDur),
    };
    this.slashParam.set(halfWidth, 0.14, 1.0, 1.0);
  }

  clearCloudSlash() {
    this.slashState.active = false;
    this.slashState.age = 0;
    this.slashParam.set(0, 0, 0, 0);
  }

  update(dt: number) {
    for (const b of this.bolts) {
      if (b.age < b.life) b.age += dt;
    }
    if (this.slashState.active) {
      const s = this.slashState;
      s.age += dt;
      const total = s.sweepDur + s.holdDur + s.closeDur;
      if (s.age >= total) {
        this.clearCloudSlash();
      } else {
        const sweepU = Math.min(1.22, 0.14 + (s.age / s.sweepDur) * 1.08);
        let openAmt = 1.0;
        let rimAmt = 1.0;
        if (s.age > s.sweepDur + s.holdDur) {
          const cu = Math.min(1, (s.age - s.sweepDur - s.holdDur) / s.closeDur);
          const smoothC = cu * cu * (3 - 2 * cu);
          openAmt = 1.0 - smoothC;
          rimAmt = Math.max(0, 1.0 - cu * 1.25);
        }
        this.slashParam.set(s.halfWidth, sweepU, openAmt, rimAmt);
      }
    }
    this.autoFlashTimer -= dt;
    if (this.autoFlashTimer <= 0 && this.cfg.opacity > 0.15) {
      this.autoFlashTimer = 2.4 + Math.random() * 2.2;
      const cap = this.cfg.stormFlashCap ?? 0.0;
      const mixN = (a: number, b: number) => a + (b - a) * cap;
      if (this.cfg.mode > 1.5) {
        const fx = (Math.random() - 0.5) * 68;
        const fz = -24 - Math.random() * 28;
        this.flashAt(fx, this.cfg.cloudY + 1.0, fz, mixN(1.55, 0.82), mixN(22.0, 20.0), mixN(0.28, 0.26));
      } else if (this.cfg.mode > 0.5) {
        const rightPeak = Math.random() < 0.72;
        const fx = rightPeak ? 112 + (Math.random() - 0.5) * 30 : -118 + (Math.random() - 0.5) * 32;
        const fy = this.cfg.cloudY + 34 + Math.random() * 26;
        const fz = rightPeak ? -124 + (Math.random() - 0.5) * 20 : -140 + (Math.random() - 0.5) * 20;
        this.flashAt(fx, fy, fz, mixN(1.65, 0.92), mixN(30.0, 26.0), mixN(0.28, 0.26));
      } else {
        const fx = (Math.random() - 0.5) * 140;
        const fy = this.cfg.cloudY + 8 + Math.random() * 18;
        const fz = -75 - Math.random() * 85;
        this.flashAt(fx, fy, fz, mixN(1.95, 1.05), mixN(50.0, 38.0), mixN(0.30, 0.28));
      }
    }
  }

  private syncCloudUniforms(
    cu: Record<string, THREE.IUniform>,
    cw: number,
    ch: number,
    camPos: THREE.Vector3,
    tanHalfFov: number,
    aspect: number,
    shiftY: number,
    near: number,
    far: number,
    time: number,
    steps: number,
    lightSteps: number,
    firePulse: number,
  ) {
    (cu.uCloudRes.value as THREE.Vector2).set(cw, ch);
    (cu.uCamPos.value as THREE.Vector3).copy(camPos).sub(this.worldOffset);
    (cu.uCamRight.value as THREE.Vector3).copy(this.camRight);
    (cu.uCamUp.value as THREE.Vector3).copy(this.camUp);
    (cu.uCamFwd.value as THREE.Vector3).copy(this.camFwd);
    cu.uTanHalfFov.value = tanHalfFov;
    cu.uAspect.value = aspect;
    cu.uShiftY.value = shiftY;
    cu.uNear.value = near;
    cu.uFar.value = far;
    cu.uTime.value = time;
    cu.uCloudY.value = this.cfg.cloudY;
    cu.uMode.value = this.cfg.mode;
    cu.uPunchAmt.value = this.cfg.punchAmt;
    cu.uBreakout.value = this.cfg.breakout;
    cu.uFireGlow.value = this.cfg.fireGlow;
    cu.uDuskRim.value = this.cfg.duskRim;
    cu.uOpacity.value = this.cfg.opacity;
    cu.uDriftSpeed.value = this.cfg.driftSpeed;
    cu.uFireSeaY.value = this.cfg.fireSeaY;
    cu.uSkyMood.value = this.cfg.skyMood;
    cu.uMoonVis.value = this.cfg.moonVis ?? 1.0;
    cu.uStormCap.value = this.cfg.stormFlashCap ?? 0.0;
    (cu.uPillarXZ.value as THREE.Vector2).set(this.cfg.pillarX, this.cfg.pillarZ);
    cu.uSteps.value = steps;
    cu.uLightSteps.value = lightSteps;
    cu.uFirePulse.value = firePulse;
  }

  private getBakeMat(isTop: boolean): THREE.ShaderMaterial {
    if (isTop) {
      if (!this.bakePanoMatTop) {
        this.bakePanoMatTop = new THREE.ShaderMaterial({
          vertexShader: FULL_VS,
          fragmentShader: '#define BAKE_PANO 1\n' + BAKE_PANO_TOP_FS,
          depthTest: false, depthWrite: false, fog: false, toneMapped: false,
          uniforms: this.makeCloudUniforms(false),
        });
      }
      return this.bakePanoMatTop;
    }
    if (!this.bakePanoMatP1) {
      this.bakePanoMatP1 = new THREE.ShaderMaterial({
        vertexShader: FULL_VS,
        fragmentShader: '#define BAKE_PANO 1\n' + BAKE_PANO_P1_FS,
        depthTest: false, depthWrite: false, fog: false, toneMapped: false,
        uniforms: this.makeCloudUniforms(false),
      });
    }
    return this.bakePanoMatP1;
  }

  private ensureBakeSeaMat(): THREE.ShaderMaterial {
    if (!this.bakeSeaMat) {
      this.bakeSeaMat = new THREE.ShaderMaterial({
        vertexShader: FULL_VS,
        fragmentShader: '#define BAKE_SEA 1\n' + BAKE_SEA_FS,
        depthTest: false, depthWrite: false, fog: false, toneMapped: false,
        uniforms: this.makeCloudUniforms(false),
      });
    }
    return this.bakeSeaMat;
  }

  private compileMaterialsAsync(
    renderer: THREE.WebGLRenderer,
    targetRt: THREE.WebGLRenderTarget,
    mats: THREE.ShaderMaterial[],
  ): Promise<void> {
    const pending = mats.filter(m => !this.compiledMats.has(m) && !this.compilingMats.has(m));
    if (pending.length === 0) return Promise.resolve();
    const tmpScene = new THREE.Scene();
    for (const m of pending) {
      this.compilingMats.add(m);
      if (m.uniforms.tDepth && targetRt.depthTexture) m.uniforms.tDepth.value = targetRt.depthTexture;
      if (m.uniforms.tNoise) m.uniforms.tNoise.value = getCloudNoiseTex();
      const mesh = new THREE.Mesh(this.quadGeo, m);
      mesh.frustumCulled = false;
      tmpScene.add(mesh);
    }
    const prevRt = renderer.getRenderTarget();
    const hasPar = renderer.extensions.has('KHR_parallel_shader_compile');
    this.lastPrewarmAsync = hasPar;
    const t0 = performance.now();
    try {
      renderer.setRenderTarget(targetRt);
      if (hasPar) {
        const p = compileWarmup(renderer, tmpScene, this.orthoCam).then(() => {
          for (const m of pending) {
            this.compilingMats.delete(m);
            this.compiledMats.add(m);
          }
          this.lastPrewarmMs = +(performance.now() - t0).toFixed(1);
        }, () => {
          for (const m of pending) this.compilingMats.delete(m);
        });
        return p;
      }
      renderer.compile(tmpScene, this.orthoCam);
      // Force driver-side link completion inside the loading transition (scissor 1x1, opacity=0) so Frame 1 never stalls.
      const savedOp = pending.map(m => (m.uniforms.uOpacity ? m.uniforms.uOpacity.value : undefined));
      for (const m of pending) if (m.uniforms.uOpacity) m.uniforms.uOpacity.value = 0.0;
      const prevScissorTest = renderer.getScissorTest();
      renderer.setRenderTarget(this.seaBakeRt);
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, 1, 1);
      renderer.render(tmpScene, this.orthoCam);
      renderer.setScissorTest(prevScissorTest);
      for (let i = 0; i < pending.length; i++) {
        if (savedOp[i] !== undefined && pending[i].uniforms.uOpacity) pending[i].uniforms.uOpacity.value = savedOp[i];
        this.compilingMats.delete(pending[i]);
        this.compiledMats.add(pending[i]);
      }
      renderer.getContext().finish();
      this.lastPrewarmMs = +(performance.now() - t0).toFixed(1);
      return Promise.resolve();
    } finally {
      renderer.setRenderTarget(prevRt);
    }
  }

  /**
   * Precompile every cloud shader variant this room can use during the loading transition:
   * - Always precompiles skyMat + Low/panorama shaders (needed on Low/WebGL1 and if auto-quality drops mid-fight).
   * - On High/Mid with depth texture support, also precompiles the shared volumetric shaders (cloudMatP1, cloudMatTop, blurMat, compMat).
   * Uses KHR_parallel_shader_compile when present, or sync compile during loading otherwise.
   */
  prewarm(renderer: THREE.WebGLRenderer, targetRt: THREE.WebGLRenderTarget): Promise<void> {
    if (this.prewarmPromise) return this.prewarmPromise;
    const canDepth = (renderer.capabilities.isWebGL2 || renderer.extensions.has('WEBGL_depth_texture')) && !!targetRt.depthTexture;
    const tier = this.effectiveTier();
    const mats: THREE.ShaderMaterial[] = [
      this.skyMat,
      this.getBakeMat(false),
      this.getBakeMat(true),
      this.ensureBakeSeaMat(),
      this.panoCompMat,
    ];
    if (canDepth && tier !== 'low') {
      mats.push(this.cloudMatP1, this.cloudMatTop, this.blurMat, this.compMat);
    }
    this.prewarmPromise = this.compileMaterialsAsync(renderer, targetRt, mats).finally(() => {
      this.prewarmPromise = null;
    });
    return this.prewarmPromise;
  }

  private ensureLowPanoramaBaked(
    renderer: THREE.WebGLRenderer,
    targetRt: THREE.WebGLRenderTarget,
    camPos: THREE.Vector3,
    time: number,
    firePulse: number,
  ) {
    const isTop = this.cfg.mode > 0.5;
    const modeTag = this.cfg.mode > 1.5 ? 'p2' : isTop ? 'hold' : 'p1';
    const wantType = this.canHalfFloat(renderer) ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const useSqrt = wantType === THREE.UnsignedByteType ? 1.0 : 0.0;
    if (this.panoRt.texture.type !== wantType) {
      this.panoRt.dispose();
      this.panoRt = new THREE.WebGLRenderTarget(1024, 512, {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
        depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
        type: wantType, wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping,
      });
      this.seaBakeRt.dispose();
      this.seaBakeRt = new THREE.WebGLRenderTarget(256, 256, {
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
        depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
        type: wantType,
      });
      (this.lowSeaMesh.material as THREE.MeshBasicMaterial).map = this.seaBakeRt.texture;
      (this.lowSeaMesh.material as THREE.MeshBasicMaterial).needsUpdate = true;
      this.bakedPanoKey = '';
      this.bakedSeaDone = false;
    }

    const isPunchBake = !isTop && this.cfg.punchAmt >= 0.25;
    const key = isPunchBake
      ? `punch_${Math.round(this.cfg.punchAmt * 4)}_${Math.round(this.cfg.breakout * 4)}_${Math.floor(time * 2)}`
      : `${modeTag}_${Math.round(this.cfg.cloudY / 8)}_${Math.round(Math.max(1, Math.min(12, camPos.y)) / 6)}`;
    if (this.bakedPanoKey !== key) {
      this.bakedPanoKey = key;
      this.bakedPanoTime = time;
      const bakePos = new THREE.Vector3(
        Math.max(-10, Math.min(10, camPos.x)),
        Math.max(1.0, Math.min(12.0, camPos.y)),
        Math.max(-10, Math.min(14, camPos.z)),
      );
      const savedPows = this.boltPowArr.map(v => v.x);
      for (const bp of this.boltPowArr) bp.x = 0;

      const mat = this.getBakeMat(isTop);
      this.bakeMesh.material = mat;
      this.syncCloudUniforms(
        mat.uniforms,
        this.panoRt.width,
        this.panoRt.height,
        bakePos,
        0.5, 2.0, 0.0, 0.1, 400,
        time,
        24,
        1,
        firePulse,
      );
      mat.uniforms.uPunchAmt.value = isPunchBake ? this.cfg.punchAmt : 0;
      mat.uniforms.uEncodeSqrt.value = useSqrt;
      renderer.setRenderTarget(this.panoRt);
      renderer.clearColor();
      renderer.render(this.bakeScene, this.orthoCam);
      this.compiledMats.add(mat);

      for (let i = 0; i < 4; i++) this.boltPowArr[i].x = savedPows[i];
    }

    if (this.cfg.mode > 1.5 && !this.bakedSeaDone) {
      this.bakedSeaDone = true;
      const seaMat = this.ensureBakeSeaMat();
      const savedPows = this.boltPowArr.map(v => v.x);
      for (const bp of this.boltPowArr) bp.x = 0;
      this.bakeMesh.material = seaMat;
      this.syncCloudUniforms(
        seaMat.uniforms,
        this.seaBakeRt.width,
        this.seaBakeRt.height,
        camPos,
        0.5, 1.0, 0.0, 0.1, 400,
        time,
        24,
        2,
        firePulse,
      );
      seaMat.uniforms.uEncodeSqrt.value = 0.0;
      renderer.setRenderTarget(this.seaBakeRt);
      renderer.clearColor();
      renderer.render(this.bakeScene, this.orthoCam);
      this.compiledMats.add(seaMat);
      for (let i = 0; i < 4; i++) this.boltPowArr[i].x = savedPows[i];
    }
  }

  private canHalfFloat(renderer: THREE.WebGLRenderer): boolean {
    if (this.halfFloatCap === null) {
      this.halfFloatCap = !__WX__ && halfFloatOk(renderer);
    }
    return this.halfFloatCap;
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, targetRt: THREE.WebGLRenderTarget, time: number) {
    const tier = this.effectiveTier();
    const depthOk = !!targetRt.depthTexture && (renderer.capabilities.isWebGL2 || renderer.extensions.has('WEBGL_depth_texture'));
    const wantVol = this.isVolumetricActive(renderer) && this.cfg.opacity > 0.01 && depthOk;
    const hasPar = renderer.extensions.has('KHR_parallel_shader_compile') && !(globalThis as { __vt?: unknown }).__vt;
    const volMats = () => [this.cfg.mode > 0.5 ? this.cloudMatTop : this.cloudMatP1, this.blurMat, this.compMat];
    const lowMats = () => [this.getBakeMat(this.cfg.mode > 0.5), this.panoCompMat, ...(this.cfg.mode > 1.5 ? [this.ensureBakeSeaMat()] : [])];
    const matsReady = (list: THREE.ShaderMaterial[]) => list.every(m => this.compiledMats.has(m));
    let useVol = wantVol;
    let skipCloudPass = false;
    // Non-stalling async compilation guard: never block the main thread on first entry, phase shift, or auto-quality tier switch!
    if (hasPar) {
      if (!this.compiledMats.has(this.skyMat)) {
        void this.prewarm(renderer, targetRt);
        return;
      }
      if (this.cfg.opacity > 0.01) {
        const targetMats = wantVol ? volMats() : lowMats();
        if (!matsReady(targetMats)) {
          void this.prewarm(renderer, targetRt);
          void this.compileMaterialsAsync(renderer, targetRt, targetMats);
          // While target tier shaders compile asynchronously, keep rendering the previously compiled tier if ready!
          if (this.lastRenderPath === 'vol' && depthOk && matsReady(volMats())) {
            useVol = true;
          } else if (this.lastRenderPath === 'low' && matsReady(lowMats())) {
            useVol = false;
          } else {
            skipCloudPass = true;
          }
        }
      }
    }
    const target8Bit = targetRt.texture.type === THREE.UnsignedByteType ? 1.0 : 0.0;
    const cloudRtType = this.canHalfFloat(renderer) ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const useSqrt = cloudRtType === THREE.UnsignedByteType ? 1.0 : 0.0;

    const te = camera.matrixWorld.elements;
    this.camRight.set(te[0], te[1], te[2]).normalize();
    this.camUp.set(te[4], te[5], te[6]).normalize();
    this.camFwd.set(-te[8], -te[9], -te[10]).normalize();

    const pe = camera.projectionMatrix.elements;
    const tanHalfFov = 1.0 / Math.max(0.05, Math.abs(pe[5]));
    const aspect = Math.max(0.05, Math.abs(pe[5])) / Math.max(0.05, Math.abs(pe[0]));
    const shiftY = pe[9];

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    const su = this.skyMat.uniforms;
    (su.uRes.value as THREE.Vector2).set(targetRt.width, targetRt.height);
    (su.uCamRight.value as THREE.Vector3).copy(this.camRight);
    (su.uCamUp.value as THREE.Vector3).copy(this.camUp);
    (su.uCamFwd.value as THREE.Vector3).copy(this.camFwd);
    su.uTanHalfFov.value = tanHalfFov;
    su.uAspect.value = aspect;
    su.uShiftY.value = shiftY;
    su.uSkyMood.value = this.cfg.skyMood;
    su.uStars.value = this.cfg.stars;
    su.uTime.value = time;
    su.uBreakout.value = this.cfg.breakout;
    su.uTarget8Bit.value = target8Bit;
    su.uMoonVis.value = this.cfg.moonVis ?? 1.0;

    renderer.setRenderTarget(targetRt);
    renderer.render(this.skyScene, this.orthoCam);
    this.compiledMats.add(this.skyMat);

    const firePulse = 0.92 + 0.08 * Math.sin(time * 4.1) * Math.cos(time * 2.5 + 0.7);
    // Pack active bolts (strongest first) into slots 0..3 so lean 2-bolt raymarch loops always light the brightest bolts!
    const activeBolts: Array<{ b: CloudBoltLight; pwr: number }> = [];
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i];
      if (b && b.age < b.life) {
        const u = b.age / b.life;
        const env = u < 0.18 ? 1.0 : Math.pow(Math.max(0, 1.0 - (u - 0.18) / 0.82), 1.85);
        activeBolts.push({ b, pwr: b.power * env });
      }
    }
    if (activeBolts.length > 1) activeBolts.sort((a, b) => b.pwr - a.pwr);
    for (let i = 0; i < 4; i++) {
      const entry = activeBolts[i];
      if (entry) {
        const { b, pwr } = entry;
        this.boltPosArr[i].set(b.x, b.y, b.z, b.radius);
        this.boltPowArr[i].set(pwr, 0, 0, 0);
        const dx = b.x - camera.position.x;
        const dy = b.y - camera.position.y;
        const dz = b.z - camera.position.z;
        const len = Math.max(0.001, Math.hypot(dx, dy, dz));
        this.boltDirArr[i].set(dx / len, dy / len, dz / len, pwr);
      } else {
        this.boltPosArr[i].set(0, -9999, 0, 10);
        this.boltPowArr[i].set(0, 0, 0, 0);
        this.boltDirArr[i].set(0, 1, 0, 0);
      }
    }

    if (skipCloudPass) {
      renderer.autoClear = prevAutoClear;
      return;
    }

    if (useVol) {
      this.lastRenderPath = 'vol';
      const pxDiv = tier === 'high' ? 2 : 3;
      const cw = Math.max(64, Math.round(targetRt.width / pxDiv));
      const ch = Math.max(36, Math.round(targetRt.height / pxDiv));
      if (cw !== this.lastW || ch !== this.lastH || pxDiv !== this.lastScale || this.cloudRt.texture.type !== cloudRtType) {
        this.lastW = cw;
        this.lastH = ch;
        this.lastScale = pxDiv;
        if (this.cloudRt.texture.type !== cloudRtType) {
          this.cloudRt.dispose();
          this.cloudBlurRt.dispose();
          const rtOpts: THREE.RenderTargetOptions = {
            minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
            depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
            type: cloudRtType,
          };
          this.cloudRt = new THREE.WebGLRenderTarget(cw, ch, rtOpts);
          this.cloudBlurRt = new THREE.WebGLRenderTarget(cw, ch, rtOpts);
        } else {
          this.cloudRt.setSize(cw, ch);
          this.cloudBlurRt.setSize(cw, ch);
        }
      }

      // If entered without loadingBlade prewarm, trigger non-blocking background precompile of remaining variants so mid-fight shift/tier-drop never stalls!
      if (!this.compiledMats.has(this.cloudMatTop) && renderer.extensions.has('KHR_parallel_shader_compile')) {
        void this.prewarm(renderer, targetRt);
      }

      // High & Mid share the lean prewarmed cloudMatP1 & cloudMatTop programs (zero recompile if auto-quality drops mid-fight!)
      const activeMat: THREE.ShaderMaterial = this.cfg.mode > 0.5 ? this.cloudMatTop : this.cloudMatP1;
      this.cloudMesh.material = activeMat;
      const cu = activeMat.uniforms;
      cu.tDepth.value = targetRt.depthTexture;
      cu.uEncodeSqrt.value = useSqrt;
      this.syncCloudUniforms(
        cu, cw, ch, camera.position,
        tanHalfFov, aspect, shiftY, camera.near, camera.far,
        time,
        this.cfg.mode > 0.5 ? (tier === 'high' ? 16 : 14) : (tier === 'high' ? 24 : 20),
        tier === 'high' ? 2 : 1,
        firePulse,
      );

      renderer.setRenderTarget(this.cloudRt);
      renderer.clearColor();
      renderer.render(this.cloudScene, this.orthoCam);
      this.compiledMats.add(activeMat);

      const bu = this.blurMat.uniforms;
      bu.tClouds.value = this.cloudRt.texture;
      bu.tDepth.value = targetRt.depthTexture;
      (bu.uCloudRes.value as THREE.Vector2).set(cw, ch);
      bu.uNear.value = camera.near;
      bu.uFar.value = camera.far;
      renderer.setRenderTarget(this.cloudBlurRt);
      renderer.clearColor();
      renderer.render(this.blurScene, this.orthoCam);
      this.compiledMats.add(this.blurMat);

      this.compMat.uniforms.tClouds.value = this.cloudBlurRt.texture;
      this.compMat.uniforms.uEncodeSqrt.value = useSqrt;
      this.compMat.uniforms.uTarget8Bit.value = target8Bit;
      renderer.setRenderTarget(targetRt);
      renderer.render(this.compScene, this.orthoCam);
      this.compiledMats.add(this.compMat);
    } else if (this.cfg.opacity > 0.01) {
      this.lastRenderPath = 'low';
      // ── UNIFIED LOW / WebGL1 TIER: ANALYTICAL ZERO-LOOP PANORAMA & SEA BAKERS ──
      this.ensureLowPanoramaBaked(renderer, targetRt, camera.position, time, firePulse);
      if (!this.compiledMats.has(this.getBakeMat(true)) && renderer.extensions.has('KHR_parallel_shader_compile')) {
        void this.compileMaterialsAsync(renderer, targetRt, [this.getBakeMat(true), this.ensureBakeSeaMat()]);
      }
      const pu = this.panoCompMat.uniforms;
      pu.tPano.value = this.panoRt.texture;
      (pu.uPanoRes.value as THREE.Vector2).set(this.panoRt.width, this.panoRt.height);
      (pu.uCamRight.value as THREE.Vector3).copy(this.camRight);
      (pu.uCamUp.value as THREE.Vector3).copy(this.camUp);
      (pu.uCamFwd.value as THREE.Vector3).copy(this.camFwd);
      pu.uTanHalfFov.value = tanHalfFov;
      pu.uAspect.value = aspect;
      pu.uShiftY.value = shiftY;
      pu.uOpacity.value = this.cfg.opacity;
      pu.uDriftAz.value = this.cfg.punchAmt >= 0.25 ? 0 : (((time - this.bakedPanoTime) * 0.003) % 6.283185307);
      pu.uEncodeSqrt.value = useSqrt;
      pu.uTarget8Bit.value = target8Bit;
      pu.uStormCap.value = this.cfg.stormFlashCap ?? 0.0;

      renderer.setRenderTarget(targetRt);
      renderer.render(this.panoCompScene, this.orthoCam);
      this.compiledMats.add(this.panoCompMat);

      if (this.cfg.mode > 1.5 && camera.position.y > 5.0) {
        this.lowSeaMesh.position.set(this.cfg.pillarX, this.cfg.cloudY + 0.6, this.cfg.pillarZ);
        renderer.render(this.lowSeaScene, camera);
      }
      if (this.cfg.punchAmt >= 0.12 && this.lowCloudScene) {
        renderer.setRenderTarget(targetRt);
        renderer.render(this.lowCloudScene, camera);
      }
    }

    renderer.autoClear = prevAutoClear;
  }

  dispose() {
    if (VOLUMETRIC_SKY.active === this) VOLUMETRIC_SKY.active = null;
    this.cloudRt.dispose();
    this.cloudBlurRt.dispose();
    this.panoRt.dispose();
    this.seaBakeRt.dispose();
    this.quadGeo.dispose();
    this.skyMat.dispose();
    this.cloudMatP1.dispose();
    this.cloudMatTop.dispose();
    this.cloudMatTopMid?.dispose();
    this.bakePanoMatP1?.dispose();
    this.bakePanoMatTop?.dispose();
    this.bakeSeaMat?.dispose();
    this.panoCompMat.dispose();
    this.lowSeaMesh.geometry.dispose();
    (this.lowSeaMesh.material as THREE.Material).dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
  }
}
