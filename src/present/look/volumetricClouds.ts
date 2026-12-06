// Natural Cinematic Volumetric Thunderclouds & Smooth Atmospheric Sky (WebGL1 / GLSL ES 1.00 compatible)
// Art direction: "Brick/voxel miniature diorama placed inside a real-world cinematic atmosphere" (LEGO Movie / Horizon Adventures / Builder's Journey).
//   - Pass 1 (Raymarch -> half/third-res LinearFilter cloudRt):
//       Weather-field-driven 3D cumulonimbus raymarcher (zero geometric egg/mushroom domes, fast <4s FXC compile!),
//       quadratic near-biased step distribution + isotropic jitter (zero banding, zero diagonal hatching),
//       Nubis-style subtractive billowing FBM erosion, dual-lobe Henyey-Greenstein scattering (lunar silver lining),
//       multi-scatter Beer-Lambert + powder self-shadowing, per-stage Air Color ambient, smooth warm amber fire underlight,
//       localized lantern-like internal lightning scattering, and continuous distance aerial perspective.
//       ZERO color quantization, ZERO Bayer dithering, ZERO pixel outlines, ZERO 12-fps stepping.
//   - Pass 1b (Depth-Aware 9-Tap Bilateral Smooth Filter -> cloudBlurRt):
//       Separate RT from targetRt -> ZERO WebGL feedback loop; melts raymarch jitter into silky photographic clouds
//       while preserving razor-sharp foreground voxel silhouettes.
//   - Pass 2a (Natural Atmospheric Sky -> world rt, depthTest=true at z=0.99999):
//       Smooth vertical gradient per stage (Phase 1 smoky dark amber / Cloud interior lead-blue / Above-clouds moonlit cyan),
//       soft glowing Moon disc + atmospheric halo + lunar corona (月华), pinpoint stars, and volumetric light shafts with drifting dust.
//   - Pass 2b (1-Tap Hardware-Linear Premultiplied Composite -> world rt, preserving rt.a for silhouette outlines).
import * as THREE from 'three';
import { QUALITY, type Tier } from './quality';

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
  /** Sky & Air-Color mood: 0 = Phase 1 smoky dark amber storm, 1 = Cloud interior lead-blue, 2 = Above-clouds moonlit cyan night */
  skyMood: number;
  /** Natural pinpoint stars in upper clear night sky (0..1) */
  stars: number;
  /** Center XZ of the rising pillar / terrace */
  pillarX: number;
  pillarZ: number;
  /** Force tier override for QA tier comparison screenshots ('auto' follows QUALITY.tier) */
  tierOverride: 'auto' | 'high' | 'mid' | 'low';
}

export interface VolumetricSkyHook {
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, targetRt: THREE.WebGLRenderTarget, time: number): void;
  isVolumetricActive(renderer?: THREE.WebGLRenderer): boolean;
}

/** Global single active hook read by post.ts (null in every non-volumetric room -> 0 overhead). */
export const VOLUMETRIC_SKY: { active: VolumetricSkyHook | null } = { active: null };

export function setVolumetricSky(hook: VolumetricSkyHook | null) {
  VOLUMETRIC_SKY.active = hook;
}

/** Canonical Moon direction above the clouds (upper-left / NNW so it frames Hero Hold, Segment 7-8, and Phase-2 low-angle cleanly). */
export const TEMPLE_MOON_DIR = new THREE.Vector3(-0.32, 0.27, -0.91).normalize();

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

// Smooth Natural Atmospheric Sky (WebGL1 / GLSL ES 1.00)
const SKY_FS = `
precision highp float;
uniform vec2 uRes;
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform vec3 uMoonDir;
uniform float uTanHalfFov, uAspect, uShiftY, uSkyMood, uStars, uTime, uBreakout;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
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

  // ── 1. Deep Nocturnal Atmospheric Sky Gradients (calibrated for ACES + uExposure~1.6) ──
  // Phase 1: stormy wildfire night (smoky warm amber-crimson fire horizon rising into smoky twilight plum-slate)
  vec3 p1Ground = vec3(0.032, 0.015, 0.010);
  vec3 p1Hor    = vec3(0.185, 0.066, 0.024);
  vec3 p1Mid    = vec3(0.068, 0.034, 0.034);
  vec3 p1Top    = vec3(0.018, 0.018, 0.032);

  // Cloud interior: deep brooding lead-blue storm air
  vec3 clGround = vec3(0.005, 0.009, 0.018);
  vec3 clHor    = vec3(0.011, 0.019, 0.036);
  vec3 clMid    = vec3(0.008, 0.014, 0.028);
  vec3 clTop    = vec3(0.004, 0.008, 0.018);

  // Cloud top (Hold & Phase 2): clear deep moonlit night sky + cool luminous cyan horizon mist
  vec3 topGround = vec3(0.012, 0.024, 0.042);
  vec3 topHor    = vec3(0.050, 0.094, 0.136);
  vec3 topMid    = vec3(0.011, 0.026, 0.052);
  vec3 topZenith = vec3(0.003, 0.008, 0.020);

  vec3 cGround = p1Ground * p1W + clGround * cloudW + topGround * topW;
  vec3 cHor    = p1Hor    * p1W + clHor    * cloudW + topHor    * topW;
  vec3 cMid    = p1Mid    * p1W + clMid    * cloudW + topMid    * topW;
  vec3 cTop    = p1Top    * p1W + clTop    * cloudW + topZenith * topW;

  vec3 col = mix(cGround, cHor, smoothstep(-0.16, 0.01, y));
  col = mix(col, cMid, smoothstep(0.01, 0.22, y));
  col = mix(col, cTop, smoothstep(0.20, 0.68, y));

  float horBand = exp(-abs(y - 0.012) * 10.5);
  float northBias = smoothstep(-0.3, 0.9, -rayDir.z);
  col += p1W * vec3(0.125, 0.042, 0.012) * horBand * (0.50 + 0.50 * northBias);
  col += topW * vec3(0.028, 0.056, 0.082) * horBand * (0.55 + 0.45 * northBias);

  // Delicate high-altitude wispy veil clouds in clear moonlit sky
  if (topW > 0.05 && y > 0.04) {
    vec2 skyUv = rayDir.xz / max(0.14, y + 0.16);
    float wisp = fbm2(skyUv * 1.05 + vec2(-uTime * 0.010, uTime * 0.003));
    float wispMask = smoothstep(0.50, 0.82, wisp) * smoothstep(0.04, 0.20, y) * (1.0 - smoothstep(0.52, 0.88, y));
    float mCosW = max(0.0, dot(rayDir, uMoonDir));
    vec3 wispCol = mix(vec3(0.018, 0.036, 0.058), vec3(0.14, 0.22, 0.30), pow(mCosW, 3.0));
    col += wispCol * wispMask * topW * 0.45;
  }

  // ── 2. Natural pinpoint stars (smooth radial Gaussian sub-pixel dots, ZERO blocks!) ──
  float starVis = uStars * smoothstep(0.07, 0.34, y) * (1.0 - cloudW * 0.95) * (1.0 - p1W * 0.78);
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
      vec3 sCol = mix(vec3(0.62, 0.78, 1.00), vec3(1.00, 0.94, 0.84), hash21(sid + 77.1));
      col += sCol * dotGlow * twinkle * starVis * (0.55 + 1.05 * ((rnd - 0.966) / 0.034));
    }
  }

  // ── 3. Luminous Soft Moon Disc + Atmospheric Halo + Lunar Corona (月华) ──
  float moonVis = clamp(topW + uBreakout * 0.65, 0.0, 1.0);
  if (moonVis > 0.01) {
    float mCos = dot(rayDir, uMoonDir);
    float mAng = acos(clamp(mCos, -1.0, 1.0));
    float disc = 1.0 - smoothstep(0.020, 0.029, mAng);
    vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec3 mUp = cross(uMoonDir, mRight);
    vec2 mUv = vec2(dot(rayDir - uMoonDir, mRight), dot(rayDir - uMoonDir, mUp)) / 0.029;
    float mare = fbm2(mUv * 2.6 + vec2(3.1, 1.7));
    float limb = 1.0 - 0.16 * clamp(dot(mUv, mUv), 0.0, 1.0);
    vec3 discCol = vec3(1.52, 1.68, 1.86) * (0.78 + 0.22 * mare) * limb;
    float innerHalo = exp(-mAng * 16.5) * 0.42;
    float outerHalo = exp(-mAng * 4.2) * 0.12;
    float coronaIn  = exp(-pow((mAng - 0.078) / 0.026, 2.0));
    float coronaOut = exp(-pow((mAng - 0.132) / 0.042, 2.0));
    vec2 cUv = rayDir.xz / max(0.14, y + 0.18);
    float thinVeil = smoothstep(0.32, 0.74, fbm2(cUv * 1.55 + vec2(-uTime * 0.016, 0.0)));
    vec3 coronaCol = vec3(0.36, 0.30, 0.21) * coronaIn * 0.22 + vec3(0.12, 0.28, 0.44) * coronaOut * 0.16;

    vec3 moonLight = discCol * disc
      + vec3(0.58, 0.76, 0.94) * innerHalo
      + vec3(0.18, 0.34, 0.50) * outerHalo
      + coronaCol * (0.42 + 0.58 * thinVeil);
    col += moonLight * moonVis;
  }

  // ── 4. Smooth Volumetric Crepuscular Light Shafts (天光) + Floating Dust Motes ──
  float shaftVis = clamp(uBreakout * 0.92 + topW * 0.44, 0.0, 1.0);
  if (shaftVis > 0.02) {
    float mCos = max(0.0, dot(rayDir, uMoonDir));
    vec3 mRight = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
    vec3 mUp = cross(uMoonDir, mRight);
    vec2 mDelta = vec2(dot(rayDir, mRight), dot(rayDir, mUp));
    float rayAng = atan(mDelta.y, mDelta.x);
    float rayR = length(mDelta);
    float r1 = smoothstep(0.34, 0.88, vnoise2(vec2(rayAng * 4.6 + uTime * 0.030, 1.7)));
    float r2 = smoothstep(0.42, 0.92, vnoise2(vec2(rayAng * 9.8 - uTime * 0.022, 5.3)));
    float downward = smoothstep(0.24, -0.52, mDelta.y / max(0.08, rayR));
    float radialEnv = smoothstep(0.035, 0.15, rayR) * exp(-rayR * 2.05);
    float beam = (r1 * 0.58 + r2 * 0.42) * radialEnv * (0.28 + 0.72 * downward) * pow(mCos, 1.45);
    vec2 dustUv = ndc * vec2(uAspect, 1.0) * 18.0 + vec2(uTime * 0.12, -uTime * 0.18);
    float dust = pow(vnoise2(dustUv) * vnoise2(dustUv * 2.1 + vec2(7.1, 3.3)), 2.4);
    vec3 shaftCol = mix(vec3(0.22, 0.40, 0.56), vec3(0.48, 0.42, 0.34), uBreakout * 0.38);
    col += shaftCol * beam * (0.48 + 0.70 * dust) * shaftVis * (0.42 + 0.58 * uBreakout);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

// Weather-Field-Driven Natural Volumetric Cumulonimbus Raymarcher (WebGL1 / GLSL ES 1.00)
// Ultra-compact AST (only 3 vnoise3 in sampleCloud + 1 in sampleCloudFast -> compiles in ~3 seconds on D3D11 FXC!)
// Zero geometric mushroom domes -> continuous real-world convective weather map + billowing 3D cumulus erosion!
const CLOUD_FS = `
precision highp float;

uniform sampler2D tDepth;
uniform vec2 uCloudRes;
uniform vec3 uCamPos, uCamRight, uCamUp, uCamFwd;
uniform vec3 uMoonDir;
uniform float uTanHalfFov, uAspect, uShiftY, uNear, uFar;
uniform float uTime, uCloudY, uMode, uPunchAmt, uBreakout, uFireGlow, uDuskRim, uOpacity, uDriftSpeed, uFireSeaY, uSkyMood;
uniform vec2 uPillarXZ;
uniform int uSteps;
uniform int uLightSteps;
uniform float uFirePulse;
uniform vec4 uBoltPos[4]; // xyz = world pos, w = radius
uniform vec4 uBoltPow[4]; // x = power
uniform vec4 uSlashAB;    // xy = cloud-sea slash start XZ, zw = end XZ
uniform vec4 uSlashParam; // x = halfWidth, y = sweepProgress, z = openAmt, w = rimStrength

varying vec2 vUv;

float linDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(0.0001, uFar + uNear - z * (uFar - uNear));
}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

// Low-discrepancy R2 sequence jitter (mathematically optimal for 3x3 tent filter: zero white-noise stipple AND zero diagonal stripes!)
float r2Jitter(vec2 p) {
  return fract(0.7548776662 * p.x + 0.5698402909 * p.y);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  );
}

// 3-octave billowing cumulus FBM: genuine cauliflower cumulonimbus domes + frothy wispy edges
float cumulusFbm(vec3 p) {
  float n0 = vnoise3(p);
  float n1 = vnoise3(p * 2.18 + vec3(13.7, 5.2, 19.1));
  float n2 = vnoise3(p * 4.55 + vec3(29.3, 17.8, 7.4));
  float b0 = 1.0 - abs(n0 * 2.0 - 1.0);
  float b1 = 1.0 - abs(n1 * 2.0 - 1.0);
  float b2 = 1.0 - abs(n2 * 2.0 - 1.0);
  float billow = b0 * 0.54 + b1 * 0.30 + b2 * 0.16;
  float smoothN = n0 * 0.54 + n1 * 0.30 + n2 * 0.16;
  return mix(smoothN, billow, 0.62);
}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  float denom = max(0.08, 1.0 + g2 - 2.0 * g * cosTheta);
  return (1.0 - g2) / (4.0 * 3.14159265 * pow(denom, 1.5));
}

// Continuous 2D convective cumulonimbus weather map:
// Returns vec2(coverage 0..1, towerHeight 0..1) anywhere in the sky!
// Sculpted cauliflower cumulonimbus ranges framing the Moon with organic broken ridges (ZERO smooth rings!)
vec2 weatherField(vec2 xz) {
  float nA = vnoise2(xz * 0.0135 + vec2(1.4, -2.1));
  float nB = vnoise2(xz * 0.0310 + vec2(7.3,  4.8));
  float nC = vnoise2(xz * 0.0640 + vec2(-3.2, 9.5));
  float bA = 1.0 - abs(nA * 2.0 - 1.0);
  float bB = 1.0 - abs(nB * 2.0 - 1.0);
  float raw = (nA * 0.42 + bA * 0.18) + (nB * 0.18 + bB * 0.12) + nC * 0.10;

  // Composition framing: storm massifs on NW/W and NE/E flanks leaving a natural open moonlit corridor around uMoonDir!
  float dist = length(xz);
  vec2 dirXZ = xz / max(1.0, dist);
  vec2 moonXZ = normalize(uMoonDir.xz);
  float moonOpen = pow(clamp(dot(dirXZ, moonXZ), 0.0, 1.0), 4.2) * smoothstep(55.0, 130.0, dist);
  float eastBank = smoothstep(-0.08, 0.72, dirXZ.x) * smoothstep(-0.2, 0.65, -dirXZ.y) * smoothstep(60.0, 135.0, dist);
  float westBank = smoothstep(0.28, 0.88, -dirXZ.x) * smoothstep(-0.2, 0.65, -dirXZ.y) * smoothstep(65.0, 140.0, dist);

  float cov = clamp(raw + eastBank * 0.24 + westBank * 0.22 - moonOpen * 0.48, 0.0, 1.0);
  float hFac = clamp(smoothstep(0.28, 0.78, cov) * (0.48 + 0.62 * bB), 0.0, 1.0);
  return vec2(cov, hFac);
}

// Smooth undulating Phase-2 cloud sea crest heightfield
float p2SeaCrest(vec2 xz) {
  vec2 pf = xz + vec2(-uTime * 1.55, uTime * 0.15);
  float n0 = vnoise2(pf * 0.068);
  float n1 = vnoise2(pf * 0.145 + vec2(9.2, 4.7));
  float b0 = 1.0 - abs(n0 * 2.0 - 1.0);
  float dome = n0 * 0.36 + b0 * 0.42 + n1 * 0.22;
  return uCloudY - 3.0 + dome * 8.2;
}

// Smooth organic cloud breaks in Phase-2 combat sea (warm fire glow wells up through thin mist!)
float p2MinRift(vec3 p) {
  vec2 xz = p.xz + vec2(0.0, (p.y - uCloudY) * 0.82);
  vec2 pf = xz + vec2(-uTime * 0.38, 0.0);
  float w = (vnoise2(pf * 0.15) - 0.5) * 0.48 + (vnoise2(pf * 0.30 + 4.1) - 0.5) * 0.20;
  float r1 = length((xz - vec2( -9.5, -26.5)) / vec2(6.4, 5.2)) + w;
  float r2 = length((xz - vec2( 10.5, -27.5)) / vec2(6.6, 5.4)) + w;
  float r3 = length((xz - vec2(-22.8,  -5.5)) / vec2(4.8, 5.8)) + w;
  float r4 = length((xz - vec2( 23.0,  -5.5)) / vec2(4.8, 5.8)) + w;
  return min(min(r1, r2), min(r3, r4));
}

// Smooth Hero-Hold blade-wind cloud trench evaluator
vec4 evalCloudSlash(vec2 xz) {
  vec4 outV = vec4(0.0);
  if (uSlashParam.z > 0.005 && uSlashParam.x > 0.1) {
    vec2 a = uSlashAB.xy;
    vec2 b = uSlashAB.zw;
    vec2 ab = b - a;
    float len2 = max(1.0, dot(ab, ab));
    float lenAB = sqrt(len2);
    vec2 ap = xz - a;
    float rawT = dot(ap, ab) / len2;
    if (rawT >= -0.05 && rawT <= 1.05) {
      float alongT = clamp(rawT, 0.0, 1.0);
      vec2 dir = ab / lenAB;
      vec2 nrm = vec2(dir.y, -dir.x);
      vec2 diff = xz - (a + ab * alongT);
      float wobble = sin(alongT * 17.0 + 0.7) * 1.8 + sin(alongT * 37.0 - 1.2) * 0.8;
      float signedD = dot(diff, nrm) + wobble;
      float perpD = abs(signedD);
      float front = smoothstep(alongT - 0.08, alongT + 0.03, uSlashParam.y);
      float endTaper = smoothstep(-0.02, 0.12, rawT) * (1.0 - smoothstep(0.88, 1.02, rawT));
      float localOpen = uSlashParam.z * front * endTaper;
      if (localOpen > 0.005) {
        float hw = uSlashParam.x * (0.45 + 0.55 * localOpen) * (0.58 + 0.42 * sin(alongT * 3.14159));
        float cutAmt = (1.0 - smoothstep(hw * 0.42, hw * 1.15, perpD)) * localOpen;
        float ridgeWave = 0.82 + 0.18 * sin(alongT * 23.0 + signedD * 0.12);
        float ridgePeak = smoothstep(hw * 0.75, hw * 1.28, perpD) * (1.0 - smoothstep(hw * 1.42, hw * 2.65, perpD));
        float ridgeLift = ridgePeak * ridgeWave * localOpen;
        float litWall = smoothstep(hw * 0.55, hw * 1.10, signedD) * (1.0 - smoothstep(hw * 1.22, hw * 1.75, signedD));
        outV = vec4(cutAmt, ridgeLift, litWall * localOpen * uSlashParam.w, alongT);
      }
    }
  }
  return outV;
}

// Nubis-style cumulonimbus vertical profile: flat dark condensation base -> full billowing middle -> soft tapered rounded crown!
float cumulusProfile(float hNorm, float cov) {
  float bot = smoothstep(0.0, 0.14, hNorm);
  float top = 1.0 - smoothstep(0.55 + 0.25 * cov, 1.0, hNorm);
  // Subtle upper turret tapering so crowns look rounded and frothy, never flat cylinders!
  float taper = 1.0 - 0.35 * smoothstep(0.45, 0.96, hNorm);
  return bot * top * taper;
}

// Shared fast macro envelope (used by both sampleCloud & sampleCloudFast -> super fast FXC compile!)
// Returns vec4(macroBase 0..1, hNorm 0..1, slashDeep 0..1, slashRim 0..1)
vec4 evalMacro(vec3 p) {
  vec3 pd = p + vec3(-uTime * uDriftSpeed, 0.0, uTime * uDriftSpeed * 0.12);
  float macro = 0.0;
  float hOut = 0.5;
  float sDeep = 0.0;
  float sRim = 0.0;

  if (uMode > 1.5) {
    // ── MODE 2: Phase 2 Combat Flowing Cloud Sea + Continuous Horizon Thunderhead Range ──
    float seaTop = uCloudY + 4.8;
    float seaBot = uCloudY - 7.0;
    if (p.y <= seaTop + 1.8 && p.y >= seaBot - 1.5) {
      vec2 relP = p.xz - uPillarXZ;
      float terraceClear = smoothstep(13.6, 18.0, max(abs(relP.x), abs(relP.y + 0.5)));
      if (terraceClear > 0.005) {
        float minRift = p2MinRift(p);
        float holeMask = smoothstep(0.72, 1.28, minRift);
        if (holeMask > 0.005) {
          float crest = p2SeaCrest(p.xz);
          float rimLip = smoothstep(0.72, 1.15, minRift) * (1.0 - smoothstep(1.15, 1.65, minRift)) * 1.1;
          crest += rimLip;
          hOut = clamp((p.y - seaBot) / max(1.0, crest - seaBot), 0.0, 1.0);
          float vert = smoothstep(seaBot, seaBot + 2.4, p.y) * (1.0 - smoothstep(crest - 2.2, crest + 1.0, p.y));
          macro = vert * terraceClear * holeMask;
        }
      }
    }
    // Continuous distant boiling cumulonimbus range beyond noise-warped r > 62m (ZERO circular cylinder wall!)
    float rDist = length(p.xz);
    float rWarped = rDist + (vnoise2(pd.xz * 0.018 + vec2(5.1, -3.7)) - 0.5) * 68.0;
    if (rWarped > 62.0 && p.y > uCloudY - 10.0 && p.y < 76.0) {
      vec2 wf = weatherField(pd.xz);
      float ringFade = smoothstep(62.0, 138.0, rWarped) * (1.0 - smoothstep(230.0, 295.0, rDist));
      float baseY = uCloudY - 5.0;
      float topH = 16.0 + wf.y * 50.0;
      float hN = clamp((p.y - baseY) / max(10.0, topH), 0.0, 1.0);
      float prof = cumulusProfile(hN, wf.x);
      float peakEnv = smoothstep(0.38, 0.78, wf.x) * prof * ringFade * 1.25;
      if (peakEnv > macro) {
        macro = peakEnv;
        hOut = hN;
      }
    }
  } else if (uMode > 0.5) {
    // ── MODE 1: Hero Hold / Segment 7-8 Cloud Sea + Collar Mist + Continuous Boiling Thunderhead Range ──
    float seaY = uCloudY;
    // A) Cloud sea + collar wave hugging rock pillar + organic lower-right fire crater
    if (p.y < seaY + 30.0 && p.y > seaY - 28.0) {
      float wave = vnoise2(pd.xz * 0.018) * 10.5 + vnoise2(pd.xz * 0.048 + vec2(7.3, 11.1)) * 5.0;
      float pillarR = length(p.xz - uPillarXZ);
      float collarRing = smoothstep(7.5, 14.5, pillarR) * (1.0 - smoothstep(18.0, 38.0, pillarR));
      float collarFlank = 0.50 + 0.50 * smoothstep(14.0, -10.0, p.z - uPillarXZ.y);
      // Restrained soft collar mist hugging the pillar base without throwing a wall right behind Liu Bai's hat!
      float collarWave = collarRing * (2.5 + 4.5 * collarFlank + 2.2 * vnoise2(pd.xz * 0.088 + vec2(2.3, -4.1)));

      vec4 sl = evalCloudSlash(p.xz);
      float baseSeaTop = seaY + 2.8 + wave * 0.85 + collarWave + sl.y * 6.8 - sl.x * 11.5;
      float craterDepthT = clamp((baseSeaTop - p.y) / 20.0, 0.0, 1.0);
      vec2 craterCenter = vec2(74.0, -6.0 + craterDepthT * 6.0);
      float taper = 1.12 - 0.22 * craterDepthT;
      float cWarp = (vnoise2(pd.xz * 0.032 + vec2(3.1, -2.4)) - 0.5) * 0.42;
      float craterDist = length((p.xz - craterCenter) / (vec2(62.0, 56.0) * taper)) + cWarp;
      float craterMask = smoothstep(0.78, 1.18, craterDist);
      float rimBump = smoothstep(0.78, 1.12, craterDist) * (1.0 - smoothstep(1.12, 1.65, craterDist));

      float seaTop = baseSeaTop + rimBump * 4.2;
      float seaBot = seaY - 16.0 - sl.x * 3.0;
      float hN = clamp((p.y - seaBot) / max(1.0, seaTop - seaBot), 0.0, 1.0);
      float vert = smoothstep(seaBot, seaBot + 4.0, p.y) * (1.0 - smoothstep(seaTop - 4.4, seaTop + 1.6, p.y));
      float pillarMask = smoothstep(4.8, 9.6, pillarR);
      float dSea = vert * pillarMask * craterMask;
      if (dSea > 0.01) {
        macro = dSea * (1.05 + 0.14 * rimBump + 0.14 * collarRing + 0.14 * sl.y);
        hOut = mix(hN, hN * 0.28, sl.x * 0.80);
        sDeep = sl.x;
        sRim = sl.z * smoothstep(0.68, 0.96, hN);
      }
    }
    // B) Towering weather-field cumulonimbus range beyond noise-warped r > 62m (ZERO smooth cylinder arc!)
    float rDist = length(p.xz);
    float rWarped = rDist + (vnoise2(pd.xz * 0.018 + vec2(5.1, -3.7)) - 0.5) * 68.0;
    if (rWarped > 62.0 && p.y > seaY - 4.0 && p.y < 88.0) {
      vec2 wf = weatherField(pd.xz);
      float ringFade = smoothstep(62.0, 140.0, rWarped) * (1.0 - smoothstep(240.0, 310.0, rDist));
      float baseY = seaY + 1.0;
      float topH = 26.0 + wf.y * 62.0;
      float hN = clamp((p.y - baseY) / max(14.0, topH), 0.0, 1.0);
      float prof = cumulusProfile(hN, wf.x);
      float peakEnv = smoothstep(0.36, 0.76, wf.x) * prof * ringFade * 1.28;
      if (peakEnv > macro) {
        macro = peakEnv;
        hOut = hN;
        sDeep = 0.0;
        sRim = 0.0;
      }
    }
  } else {
    // ── MODE 0: Phase 1 Low Looming Storm Canopy + Boiling Backdrop -> High-Contrast Dark Cloud Punch -> Breakout ──
    vec3 camToP = p - uCamPos;
    float tRay = length(camToP);
    vec3 rayUnit = camToP / max(0.001, tRay);
    float ndcYEst = dot(rayUnit, uCamUp) / max(0.05, uTanHalfFov) - uShiftY;
    float viewUp = clamp((ndcYEst + 0.30) / 1.30, 0.0, 1.0);

    // A) Phase 1 & Liftoff: Sculpted brooding cumulonimbus storm rolls with dark heavy bellies & fiery open sky rifts!
    float deckKeep = (1.0 - smoothstep(0.38, 0.88, uPunchAmt)) * (1.0 - uBreakout * smoothstep(0.15, 0.82, viewUp));
    if (deckKeep > 0.01 && tRay > 20.0) {
      float pBaseY = uCloudY - 12.5;
      float hLow = p.y - pBaseY;
      if (hLow >= -10.0 && hLow <= 82.0) {
        float w1 = vnoise2(pd.xz * 0.022 + vec2(2.3, -1.8));
        float w2 = vnoise2(pd.xz * 0.048 + vec2(-4.1, 6.2));
        float b1 = 1.0 - abs(w1 * 2.0 - 1.0);
        float mam = 3.0 + (1.0 - abs(w2 * 2.0 - 1.0)) * 7.5 + b1 * 4.0;
        float topH = 26.0 + (w1 * 0.5 + b1 * 0.5) * 50.0;
        float hN = clamp((hLow + mam * 0.45) / max(18.0, topH), 0.0, 1.0);
        float botCut = smoothstep(-mam, 2.6, hLow);
        float topCut = 1.0 - smoothstep(topH - 9.0, topH + 6.0, hLow);
        float farFromCam = smoothstep(22.0, 48.0, tRay);
        // Distinct rolling thunderhead banks with wide fiery sky canyons between them!
        float cluster = w1 * 0.48 + b1 * 0.24 + w2 * 0.28;
        float deckCov = smoothstep(0.42, 0.68, cluster + 0.06 * smoothstep(85.0, 185.0, tRay));
        macro = botCut * topCut * farFromCam * deckCov * 1.65 * deckKeep;
        hOut = hN;
      }
    }

    // B) Cloud Punch-Through (uPunchAmt > 0): Turbulent boiling 3D storm cavern billows (ZERO smooth sine waves!)
    if (uPunchAmt > 0.01 && tRay > 14.0 && tRay < 195.0) {
      vec3 targetPt = vec3(uPillarXZ.x, 1.0, uPillarXZ.y);
      vec3 toT = targetPt - uCamPos;
      float segLen = length(toT);
      vec3 segDir = toT / max(1.0, segLen);
      float proj = dot(camToP, segDir);
      vec3 perpV = camToP - segDir * clamp(proj, 0.0, segLen);
      float perpR = length(vec2(perpV.x * 0.78, perpV.y * 0.92));

      float breakOpen = uBreakout * smoothstep(0.14, 0.86, viewUp);
      // Turbulent boiling upward-rushing storm billows around the terrace!
      vec3 pRush = p + vec3(-uTime * 2.4, uTime * 24.0, 0.0);
      float c1 = vnoise2(pRush.xy * 0.036 + vec2(pRush.z * 0.024, 0.0));
      float c2 = vnoise2(pRush.xz * 0.058 + vec2(0.0, pRush.y * 0.038));
      float cMacro = (1.0 - abs(c1 * 2.0 - 1.0)) * 0.56 + c2 * 0.44;
      float nearFlank = smoothstep(18.0, 34.0, tRay) * (1.0 - smoothstep(54.0, 80.0, tRay)) * smoothstep(3.5, 22.0, perpR + (c1 - 0.5) * 8.0);
      float deepWall  = smoothstep(28.0, 52.0, tRay) * (1.0 - smoothstep(155.0, 195.0, tRay));
      float zone = max(nearFlank * 0.72, deepWall);
      float cutT = mix(0.28, 0.74, breakOpen);
      float pEnv = smoothstep(cutT, cutT + 0.34, cMacro) * zone * smoothstep(0.06, 0.42, uPunchAmt) * 1.38;
      if (pEnv > macro) {
        macro = pEnv;
        hOut = clamp(0.10 + smoothstep(-6.0, 28.0, p.y) * 0.55 + (cMacro - 0.35) * 0.65, 0.04, 0.96);
      }
    }
  }

  return vec4(clamp(macro, 0.0, 1.35), hOut, sDeep, sRim);
}

// Single-return full volumetric density evaluator (ONLY ONE cumulusFbm call -> fast compile, deep cauliflower carving!)
vec4 sampleCloud(vec3 p) {
  vec4 m = evalMacro(p);
  float dens = 0.0;
  if (m.x > 0.015) {
    float isPunch = (uMode < 0.5 && uPunchAmt > 0.15) ? 1.0 : 0.0;
    vec3 detailP = isPunch > 0.5
      ? (p + vec3(-uTime * 2.4, uTime * 24.0, 0.0))
      : (p + vec3(-uTime * uDriftSpeed, 0.0, uTime * uDriftSpeed * 0.12));
    float dScale = uMode > 1.5 ? (length(p.xz) > 65.0 ? 0.028 : 0.062)
                 : uMode > 0.5 ? 0.027
                 : (isPunch > 0.5 ? 0.042 : 0.030);
    float fbm = cumulusFbm(detailP * vec3(dScale, dScale * 1.15, dScale));
    // Strong cauliflower erosion even inside dense cores so ZERO smooth eggs/cylinders EVER appear!
    float baseD = smoothstep(0.04, 0.88, m.x);
    float erode = (1.0 - fbm) * 0.82 * (1.0 - baseD * 0.34);
    dens = clamp((baseD - erode) / max(0.20, 1.0 - erode), 0.0, 1.0);
  }
  return vec4(dens, m.y, m.z, m.w);
}

// Fast shadow & internal-lightning absorption tap (single vnoise3 -> super fast compile & runtime!)
float sampleCloudFast(vec3 p) {
  vec4 m = evalMacro(p);
  float d = 0.0;
  if (m.x > 0.02) {
    vec3 detailP = p + vec3(-uTime * uDriftSpeed, (uMode < 0.5 && uPunchAmt > 0.15) ? uTime * 24.0 : 0.0, 0.0);
    float n = vnoise3(detailP * 0.030);
    float baseD = smoothstep(0.05, 0.92, m.x);
    float erode = (1.0 - n) * 0.72 * (1.0 - baseD * 0.24);
    d = clamp((baseD - erode) / max(0.24, 1.0 - erode), 0.0, 1.0);
  }
  return d;
}

void main() {
  if (uOpacity <= 0.01) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rayDir = normalize(
    uCamFwd
    + uCamRight * (ndc.x * uTanHalfFov * uAspect)
    + uCamUp * ((ndc.y + uShiftY) * uTanHalfFov)
  );

  // Exact center scene depth (bilateral depth-aware BLUR_FS prevents cloud bleed across edges without eating a halo around dark roofs!)
  float dC = linDepth(texture2D(tDepth, vUv).r);
  float viewCos = max(0.05, dot(rayDir, uCamFwd));
  float sceneDist = (dC >= uFar * 0.94 ? 520.0 : dC) / viewCos;

  float yMin0 = uPunchAmt > 0.01 ? min(uCloudY - 38.0, uCamPos.y - 95.0) : (uCloudY - 19.0);
  float yMax0 = uPunchAmt > 0.01 ? max(uCloudY + 76.0, uCamPos.y + 62.0) : (uCloudY + 50.0);
  float p2LowRay = (uMode > 1.5 && rayDir.y > -0.18) ? 1.0 : 0.0;
  float yMin = uMode > 1.5 ? (uCloudY - (p2LowRay > 0.5 ? 12.0 : 9.5)) : (uMode > 0.5 ? (uCloudY - 28.0) : yMin0);
  float yMax = uMode > 1.5 ? (p2LowRay > 0.5 ? 76.0 : (uCloudY + 6.5)) : (uMode > 0.5 ? 88.0 : yMax0);

  float tStart = 4.0;
  float maxRayDist = uMode > 1.5 ? (p2LowRay > 0.5 ? 300.0 : 115.0) : (uMode > 0.5 ? 320.0 : (uPunchAmt > 0.15 ? 195.0 : 265.0));
  float tEnd = min(sceneDist, maxRayDist);

  if (abs(rayDir.y) > 0.0005) {
    float ty0 = (yMin - uCamPos.y) / rayDir.y;
    float ty1 = (yMax - uCamPos.y) / rayDir.y;
    tStart = max(tStart, min(ty0, ty1));
    tEnd = min(tEnd, max(ty0, ty1));
  } else if (uCamPos.y < yMin || uCamPos.y > yMax) {
    gl_FragColor = vec4(0.0);
    return;
  }

  if (tEnd <= tStart + 0.5) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float cloudW = 1.0 - min(1.0, abs(uSkyMood - 1.0));
  float topW   = clamp(uSkyMood - 1.0, 0.0, 1.0);
  float p1W    = clamp(1.0 - uSkyMood, 0.0, 1.0);

  vec3 lightDir = normalize(mix(vec3(-0.38, 0.56, -0.73), uMoonDir, topW));
  float cosTheta = dot(rayDir, lightDir);
  float phaseFwd  = hgPhase(cosTheta, 0.72);
  float phaseBack = hgPhase(cosTheta, -0.25);
  float hgTotal   = mix(phaseBack, phaseFwd, 0.45) * 2.1;
  float silverLobe = pow(clamp(cosTheta, 0.0, 1.0), 8.0) * (0.35 + 0.65 * topW);

  // ── Nocturnal Storm Chiaroscuro Palette (restrained behind bright foreground heroes & lightning!) ──
  vec3 keyCol = vec3(0.20, 0.18, 0.24) * p1W
              + vec3(0.068, 0.108, 0.190) * cloudW
              + vec3(0.26, 0.38, 0.54) * topW;
  vec3 ambTop = vec3(0.044, 0.038, 0.058) * p1W
              + vec3(0.018, 0.032, 0.058) * cloudW
              + vec3(0.042, 0.078, 0.124) * topW;
  vec3 ambBot = vec3(0.010, 0.007, 0.010) * p1W   // deep brooding charcoal-umber storm cloud base
              + vec3(0.004, 0.008, 0.018) * cloudW // brooding dark lead-blue cavern shadow
              + vec3(0.006, 0.014, 0.028) * topW;  // deep moonlit indigo-cyan troughs
  vec3 airHorCol = vec3(0.082, 0.036, 0.020) * p1W
                 + vec3(0.010, 0.018, 0.036) * cloudW
                 + vec3(0.034, 0.064, 0.098) * topW;
  vec3 fireBounceCol = vec3(0.92, 0.30, 0.06);
  vec3 boltLightCol  = vec3(0.60, 0.88, 1.80);

  // Quadratic near-biased step distribution + R2 low-discrepancy jitter -> silky smooth clouds, zero grain or hatching!
  float jitter = r2Jitter(gl_FragCoord.xy);
  float span = tEnd - tStart;
  float invSteps = 1.0 / float(uSteps);

  float trans = 1.0;
  vec3 accCol = vec3(0.0);

  float extScale = uMode > 1.5 ? (p2LowRay > 0.5 ? 0.078 : 0.28) : (uMode > 0.5 ? 0.068 : (0.078 + 0.022 * uPunchAmt));
  float shBase = uMode > 1.5 ? (p2LowRay > 0.5 ? 6.5 : 2.0) : (uPunchAmt > 0.25 ? 5.5 : 7.5);
  float aerialRate = uMode > 1.5 ? 0.0024 : (uMode > 0.5 ? 0.0020 : 0.0018);

  float prevT = tStart;
  for (int i = 0; i < 44; i++) {
    if (i >= uSteps || trans < 0.015) break;
    float u1 = (float(i) + 1.0) * invSteps;
    float uMid = (float(i) + jitter) * invSteps;
    // Near-biased quadratic mapping: 2.2x finer steps on near clouds so zero slicing or hatching!
    float tNext = tStart + span * (0.45 * u1 + 0.55 * u1 * u1);
    float t     = tStart + span * (0.45 * uMid + 0.55 * uMid * uMid);
    float stepLen = max(0.25, tNext - prevT);
    prevT = tNext;
    if (t >= tEnd) break;

    vec3 p = uCamPos + rayDir * t;
    vec4 sc = sampleCloud(p);
    float d = sc.x;
    float hN = sc.y;

    if (d > 0.006) {
      float slashDeep = sc.z;
      float slashRim  = sc.w;

      // Multi-distance directional shadow march along Moon / storm key light
      float shAcc = sampleCloudFast(p + lightDir * shBase) * 1.25;
      if (uLightSteps >= 2) {
        shAcc += sampleCloudFast(p + lightDir * (shBase * 2.5)) * 1.15;
      }
      if (uLightSteps >= 3) {
        shAcc += sampleCloudFast(p + lightDir * (shBase * 5.2)) * 0.90;
      }

      float od = shAcc * (uMode > 1.5 ? 2.15 : 1.80);
      float beerDirect = exp(-od);
      float beerMulti  = exp(-od * 0.25) * 0.34;
      float directVis  = max(beerDirect, beerMulti);
      float powder     = 1.0 - 0.62 * exp(-d * 4.8);
      float directLit  = directVis * mix(1.0, powder * 1.48, 0.42);

      float cavityAo  = mix(0.16, 1.0, smoothstep(0.04, 0.90, hN));
      float heightLit = mix(0.14, 1.0, smoothstep(0.06, 0.88, hN));

      // Crisp lunar silver lining strictly on thin edges facing the Moon!
      float thinEdge = exp(-shAcc * 1.15) * smoothstep(0.30, 0.96, hN);
      float silver = silverLobe * thinEdge * (0.65 + 0.55 * uDuskRim);

      // In Mode 2 flat cloud sea, modulate by undulating crest height so sea has rich moonlit crests & deep indigo troughs!
      float seaShade = (uMode > 1.5 && p.y < uCloudY + 6.5) ? (0.20 + 0.80 * smoothstep(uCloudY - 3.2, uCloudY + 4.4, p.y)) : 1.0;

      vec3 localLight = mix(ambBot, ambTop, cavityAo) * (0.62 + 0.38 * directVis) * seaShade;
      localLight += keyCol * (directLit * hgTotal * heightLit * seaShade + silver * 1.05);

      if (slashDeep > 0.01) {
        localLight *= (1.0 - slashDeep * 0.72);
      }
      if (slashRim > 0.01) {
        localLight += keyCol * slashRim * (0.35 + 0.55 * directVis);
      }

      // ── Smooth Warm Amber Fire-Sea Underlight ──
      if (uFireGlow > 0.01) {
        float warmAmt = 0.0;
        if (uMode > 1.5) {
          float mr = p2MinRift(p);
          float riftGlow = exp(-max(0.0, mr - 0.66) * 2.35) * (1.0 - smoothstep(0.32, 0.94, hN));
          float lowBellies = (1.0 - smoothstep(0.0, 0.45, hN)) * 0.08;
          warmAmt = uFireGlow * uFirePulse * (riftGlow * 1.05 + lowBellies) * (1.0 - p2LowRay * 0.50);
        } else if (uMode > 0.5) {
          float cDepth = clamp((uCloudY + 6.0 - p.y) / 22.0, 0.0, 1.0);
          vec2 cCtr = vec2(74.0, -6.0 + cDepth * 6.0);
          float cTap = 1.12 - 0.22 * cDepth;
          float cDist = length((p.xz - cCtr) / (vec2(66.0, 60.0) * cTap));
          float innerWall = exp(-max(0.0, cDist - 0.76) * 2.1);
          float underFace = (1.0 - smoothstep(0.10, 0.76, hN)) * 0.80 + smoothstep(0.05, 0.75, cDepth) * 0.60;
          vec2 upRel = (p.xz - vec2(96.0, -78.0)) / vec2(84.0, 74.0);
          float overCrater = exp(-dot(upRel, upRel)) * smoothstep(uCloudY - 8.0, uCloudY + 8.0, p.y)
            * exp(-max(0.0, p.y - (uCloudY + 8.0)) * 0.032) * (1.0 - hN * 0.65) * 0.48;
          warmAmt = uFireGlow * uFirePulse * min(0.98, max(innerWall * underFace * 0.78, overCrater));
        } else {
          // Phase 1: brooding dark storm cloud cores with warm molten amber firelight catching ONLY thin underside rims!
          float pBaseY = uCloudY - 12.5;
          float distFireY = max(0.0, p.y - uFireSeaY);
          float vertFall = exp(-distFireY * 0.045);
          float bellyFace = (1.0 - smoothstep(-2.0, 7.5, p.y - pBaseY)) * (1.0 - smoothstep(0.02, 0.28, hN));
          float fireZone = smoothstep(130.0, -30.0, p.z);
          // Thin wispy rims glow warm orange while thick storm bellies stay deep brooding charcoal-slate!
          float edgeCatch = pow(clamp(1.0 - d, 0.0, 1.0), 2.1);
          warmAmt = uFireGlow * uFirePulse * vertFall * bellyFace * (0.40 + 0.60 * fireZone) * edgeCatch * 0.92;
        }
        localLight += fireBounceCol * warmAmt;
      }

      // ── Cloud-Top Breakout Smooth Volumetric Moonlit Glow ──
      if (uMode < 0.5 && uBreakout > 0.01) {
        float upView = clamp((ndc.y + 0.25) / 1.25, 0.0, 1.0);
        float topPart = smoothstep(0.16, 0.88, upView) * (0.35 + 0.65 * hN);
        localLight += vec3(0.22, 0.36, 0.50) * uBreakout * topPart * (0.45 + 0.55 * directVis);
      }

      // ── Localized Lantern-Like Internal Lightning Scattering (strictly illuminates ONE local cloud cluster, NEVER full-screen washout!) ──
      for (int li = 0; li < 4; li++) {
        float bpRaw = uBoltPow[li].x;
        if (bpRaw > 0.01) {
          // Soft physical shoulder so even high-power QTE strikes stay localized glowing cloud lanterns (zero whiteout!)
          float bp = bpRaw / (1.0 + bpRaw * 0.42);
          vec3 lp = uBoltPos[li].xyz;
          float lr = clamp(uBoltPos[li].w * 0.52, 8.0, 24.0);
          vec3 toL = lp - p;
          float d2 = dot(toL, toL);
          float maxR = lr * 1.75;
          if (d2 < maxR * maxR) {
            float dNorm = sqrt(d2) / lr;
            float cutoff = 1.0 - smoothstep(0.85, 1.75, dNorm);
            float radial = exp(-dNorm * dNorm * 2.45) * cutoff;
            float mMid = sampleCloudFast(mix(p, lp, 0.50));
            float inScatter = exp(-mMid * 2.55) * 0.86 + 0.14 * exp(-mMid * 0.55);
            localLight += boltLightCol * bp * radial * inScatter * (1.05 + 0.40 * (1.0 - d));
          }
        }
      }

      // Continuous distance aerial perspective (farther cloud towers smoothly fade cooler & lower-contrast!)
      float aerial = 1.0 - exp(-max(0.0, t - 65.0) * aerialRate);
      float aerialCap = mix(0.32, 0.66, topW + cloudW * 0.5);
      localLight = mix(localLight, airHorCol, clamp(aerial * aerialCap, 0.0, aerialCap));

      float sigma = d * extScale;
      float stepAlpha = 1.0 - exp(-sigma * stepLen);
      float w = trans * stepAlpha;
      accCol += w * localLight;
      trans *= (1.0 - stepAlpha);
    }
  }

  float finalAlpha = clamp((1.0 - trans) * uOpacity, 0.0, 1.0);
  gl_FragColor = vec4(accCol * uOpacity, finalAlpha);
}
`;

// Depth-Aware 9-Tap (3x3 Wide Tent) Smooth Bilateral Filter -> cloudBlurRt (WebGL1 / GLSL ES 1.00)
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
  return exp(-diff / max(1.2, min(d0, dn) * 0.14));
}

void main() {
  vec2 px = 0.95 / max(uCloudRes, vec2(1.0));
  float farCut = uFar * 0.90;
  float d0 = linDepth(texture2D(tDepth, vUv).r);

  vec2 uv00 = clamp(vUv + vec2(-px.x, -px.y), vec2(0.0), vec2(1.0));
  vec2 uv10 = clamp(vUv + vec2(  0.0, -px.y), vec2(0.0), vec2(1.0));
  vec2 uv20 = clamp(vUv + vec2( px.x, -px.y), vec2(0.0), vec2(1.0));
  vec2 uv01 = clamp(vUv + vec2(-px.x,   0.0), vec2(0.0), vec2(1.0));
  vec2 uv21 = clamp(vUv + vec2( px.x,   0.0), vec2(0.0), vec2(1.0));
  vec2 uv02 = clamp(vUv + vec2(-px.x,  px.y), vec2(0.0), vec2(1.0));
  vec2 uv12 = clamp(vUv + vec2(  0.0,  px.y), vec2(0.0), vec2(1.0));
  vec2 uv22 = clamp(vUv + vec2( px.x,  px.y), vec2(0.0), vec2(1.0));

  vec4 c11 = texture2D(tClouds, vUv);
  float wSum = 4.0;
  vec4 acc = c11 * 4.0;

  float w10 = 2.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv10).r), farCut);
  acc += texture2D(tClouds, uv10) * w10; wSum += w10;
  float w01 = 2.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv01).r), farCut);
  acc += texture2D(tClouds, uv01) * w01; wSum += w01;
  float w21 = 2.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv21).r), farCut);
  acc += texture2D(tClouds, uv21) * w21; wSum += w21;
  float w12 = 2.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv12).r), farCut);
  acc += texture2D(tClouds, uv12) * w12; wSum += w12;

  float w00 = 1.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv00).r), farCut);
  acc += texture2D(tClouds, uv00) * w00; wSum += w00;
  float w20 = 1.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv20).r), farCut);
  acc += texture2D(tClouds, uv20) * w20; wSum += w20;
  float w02 = 1.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv02).r), farCut);
  acc += texture2D(tClouds, uv02) * w02; wSum += w02;
  float w22 = 1.0 * depthWeight(d0, linDepth(texture2D(tDepth, uv22).r), farCut);
  acc += texture2D(tClouds, uv22) * w22; wSum += w22;

  gl_FragColor = acc / max(0.001, wSum);
}
`;

// Clean 1-tap hardware-linear premultiplied composite onto targetRt (ZERO feedback loop!)
const COMP_FS = `
precision highp float;
uniform sampler2D tClouds;
varying vec2 vUv;
void main() {
  vec4 outC = texture2D(tClouds, vUv);
  if (outC.a <= 0.003) discard;
  gl_FragColor = outC;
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
  };

  private cloudRt: THREE.WebGLRenderTarget;
  private cloudBlurRt: THREE.WebGLRenderTarget;
  private skyMat: THREE.ShaderMaterial;
  private cloudMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private quadGeo = new THREE.PlaneGeometry(2, 2);
  private skyScene = new THREE.Scene();
  private cloudScene = new THREE.Scene();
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
  /** Optional soft-card cloud scene rendered on Low / WebGL1 fallback directly OVER SKY_FS with hardware depthTest! */
  lowCloudScene: THREE.Scene | null = null;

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
      },
    });
    const skyMesh = new THREE.Mesh(this.quadGeo, this.skyMat);
    skyMesh.frustumCulled = false;
    this.skyScene.add(skyMesh);

    this.cloudMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VS,
      fragmentShader: CLOUD_FS,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        tDepth: { value: null as THREE.Texture | null },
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
        uPillarXZ: { value: new THREE.Vector2(0, 0) },
        uSteps: { value: 44 },
        uLightSteps: { value: 3 },
        uFirePulse: { value: 1.0 },
        uBoltPos: { value: this.boltPosArr },
        uBoltPow: { value: this.boltPowArr },
        uSlashAB: { value: this.slashAB },
        uSlashParam: { value: this.slashParam },
      },
    });
    const cloudMesh = new THREE.Mesh(this.quadGeo, this.cloudMat);
    cloudMesh.frustumCulled = false;
    this.cloudScene.add(cloudMesh);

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
      },
    });
    const compMesh = new THREE.Mesh(this.quadGeo, this.compMat);
    compMesh.frustumCulled = false;
    this.compScene.add(compMesh);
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

  /** Carve a progressive shader-driven blade trench across the Hero-Hold cloud sea (rips A->B, holds, then closes smoothly). */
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
      if (this.cfg.mode > 1.5) {
        const fx = (Math.random() - 0.5) * 68;
        const fz = -24 - Math.random() * 28;
        this.flashAt(fx, this.cfg.cloudY + 1.0, fz, 1.55, 20.0, 0.28);
      } else if (this.cfg.mode > 0.5) {
        const rightPeak = Math.random() < 0.72;
        const fx = rightPeak ? 112 + (Math.random() - 0.5) * 30 : -118 + (Math.random() - 0.5) * 32;
        const fy = this.cfg.cloudY + 34 + Math.random() * 26;
        const fz = rightPeak ? -124 + (Math.random() - 0.5) * 20 : -140 + (Math.random() - 0.5) * 20;
        this.flashAt(fx, fy, fz, 1.65, 28.0, 0.28);
      } else {
        const fx = (Math.random() - 0.5) * 160;
        const fy = this.cfg.cloudY + 14 + Math.random() * 24;
        const fz = -90 - Math.random() * 100;
        this.flashAt(fx, fy, fz, 1.85, 52.0, 0.30);
      }
    }
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, targetRt: THREE.WebGLRenderTarget, time: number) {
    const tier = this.effectiveTier();
    const canVol = this.isVolumetricActive(renderer) && this.cfg.opacity > 0.01 && !!targetRt.depthTexture;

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

    renderer.setRenderTarget(targetRt);
    renderer.render(this.skyScene, this.orthoCam);

    if (canVol) {
      const pxDiv = tier === 'high' ? 2 : 3;
      const cw = Math.max(64, Math.round(targetRt.width / pxDiv));
      const ch = Math.max(36, Math.round(targetRt.height / pxDiv));
      if (cw !== this.lastW || ch !== this.lastH || pxDiv !== this.lastScale) {
        this.lastW = cw;
        this.lastH = ch;
        this.lastScale = pxDiv;
        const wantType = targetRt.texture.type === THREE.HalfFloatType ? THREE.HalfFloatType : THREE.UnsignedByteType;
        if (this.cloudRt.texture.type !== wantType) {
          this.cloudRt.texture.type = wantType;
          this.cloudRt.dispose();
          this.cloudBlurRt.texture.type = wantType;
          this.cloudBlurRt.dispose();
        }
        this.cloudRt.setSize(cw, ch);
        this.cloudBlurRt.setSize(cw, ch);
      }

      const firePulse = 0.90 + 0.10 * Math.sin(time * 4.1) * Math.cos(time * 2.5 + 0.7);

      for (let i = 0; i < 4; i++) {
        const b = this.bolts[i];
        if (b && b.age < b.life) {
          const u = b.age / b.life;
          const env = u < 0.18 ? 1.0 : Math.pow(Math.max(0, 1.0 - (u - 0.18) / 0.82), 1.85);
          this.boltPosArr[i].set(b.x, b.y, b.z, b.radius);
          this.boltPowArr[i].set(b.power * env, 0, 0, 0);
        } else {
          this.boltPosArr[i].set(0, -9999, 0, 10);
          this.boltPowArr[i].set(0, 0, 0, 0);
        }
      }

      const cu = this.cloudMat.uniforms;
      cu.tDepth.value = targetRt.depthTexture;
      (cu.uCloudRes.value as THREE.Vector2).set(cw, ch);
      (cu.uCamPos.value as THREE.Vector3).copy(camera.position);
      (cu.uCamRight.value as THREE.Vector3).copy(this.camRight);
      (cu.uCamUp.value as THREE.Vector3).copy(this.camUp);
      (cu.uCamFwd.value as THREE.Vector3).copy(this.camFwd);
      cu.uTanHalfFov.value = tanHalfFov;
      cu.uAspect.value = aspect;
      cu.uShiftY.value = shiftY;
      cu.uNear.value = camera.near;
      cu.uFar.value = camera.far;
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
      (cu.uPillarXZ.value as THREE.Vector2).set(this.cfg.pillarX, this.cfg.pillarZ);
      cu.uSteps.value = tier === 'high' ? 44 : 24;
      cu.uLightSteps.value = tier === 'high' ? 3 : 2;
      cu.uFirePulse.value = firePulse;

      renderer.setRenderTarget(this.cloudRt);
      renderer.clearColor();
      renderer.render(this.cloudScene, this.orthoCam);

      const bu = this.blurMat.uniforms;
      bu.tClouds.value = this.cloudRt.texture;
      bu.tDepth.value = targetRt.depthTexture;
      (bu.uCloudRes.value as THREE.Vector2).set(cw, ch);
      bu.uNear.value = camera.near;
      bu.uFar.value = camera.far;
      renderer.setRenderTarget(this.cloudBlurRt);
      renderer.clearColor();
      renderer.render(this.blurScene, this.orthoCam);

      this.compMat.uniforms.tClouds.value = this.cloudBlurRt.texture;
      renderer.setRenderTarget(targetRt);
      renderer.render(this.compScene, this.orthoCam);
    } else if (this.lowCloudScene && this.cfg.opacity > 0.01) {
      renderer.setRenderTarget(targetRt);
      renderer.render(this.lowCloudScene, camera);
    }

    renderer.autoClear = prevAutoClear;
  }

  dispose() {
    if (VOLUMETRIC_SKY.active === this) VOLUMETRIC_SKY.active = null;
    this.cloudRt.dispose();
    this.cloudBlurRt.dispose();
    this.quadGeo.dispose();
    this.skyMat.dispose();
    this.cloudMat.dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
  }
}
