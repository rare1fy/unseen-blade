// Natural Burning-Luoyang Night Sky & Volumetric Pyrocumulus Fire-Smoke Plumes for Mint Boss Arena (`ly_mint` / `mint`)
// Pure GLSL ES 1.00 (WebGL1 + WebGL2 safe: zero derivatives, fixed loop upper bounds, zero MRT).
// Reference benchmark: `fire_smoke_column_night.jpg` — deep indigo-to-blue-black zenith with sparse pinpoint stars
// peeking through smoke rifts, warm dark-orange fire-lit northern horizon, and monumental volumetric pyrocumulus
// smoke plumes with crisp 3D cauliflower billows (blazing fiery orange-red throat -> warm ember-lit umber folds ->
// sculpted ash-lit cauliflower crowns vs deep blue-black shadowed crevices, brighter AND darker than the sky behind).
import * as THREE from 'three';
import { QUALITY, type Tier } from './quality';
import { halfFloatOk } from './bloomMips';
import { VOLUMETRIC_SKY, type VolumetricSkyHook } from './volumetricClouds';

/** Semantic drama stages for Mint Boss Arena (decoupled from hardcoded timeline seconds!). */
export type MintDramaStage = 'p1' | 'omen' | 'motion' | 'catch' | 'hold' | 'p2';

/** Optional live physical overrides passed alongside a semantic stage transition. */
export interface MintStageExtra {
  /** 0..1 molten copper surface rise (defaults to stage curve) */
  copperRise?: number;
  /** 0..1 Nanggong Palace roof collapse progress (defaults to stage curve) */
  nanggongSurge?: number;
  /** 0..1 Beat-4 parry shockwave flash intensity (defaults to stage curve) */
  flash?: number;
}

export interface MintSkyConfig {
  /** 0 = Phase 1 calm burning city; 0..1 = Setpiece agitation & copper-lit undersides */
  copperGlow: number;
  /** 0 = intact Nanggong Palace; 0..1 = Roof collapse hero smoke plume surge & flare */
  nanggongSurge: number;
  /** 1.0 in Phase 1, ramps up to ~2.4 during setpiece turmoil, settles ~1.4 in Phase 2 */
  billowSpeed: number;
  /** 0..1 subtle hot haze wisps rising over the molten copper lake */
  lakeHaze: number;
  /** 0..1 overall opacity (1.0 in mint) */
  opacity: number;
  /** Stage color-grading driver for post.ts (Step 2):
   *  x = enabled (0 or 1), y = heat (0 P1 cool -> 1 molten heat), z = flash (0..1 Beat 4 peak), w = hold (0..1 Hero Hold) */
  gradeEnabled: number;
  gradeHeat: number;
  gradeFlash: number;
  gradeHold: number;
  /** 0..1 distant & copper-lake heat-shimmer strength (Step 2) */
  heatShimmer: number;
  /** Current semantic drama stage + 0..1 progress within that stage */
  stage: MintDramaStage;
  stageProgress: number;
  /** 0..1 pit-bottom overhead pit-mouth burning sky & fire-smoke glow (0 in P1 & other rooms!) */
  pitMouthGlow: number;
  /** QA tier override ('auto' follows QUALITY.tier) */
  tierOverride: 'auto' | 'high' | 'mid' | 'low';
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

// ── 1. Smooth Natural Burning-Luoyang Night Sky (Full-Res, depthTest:true @ z=0.99999) ──
const MINT_SKY_FS = `
precision highp float;
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform float uTanHalfFov, uAspect, uShiftY, uTime;
uniform float uCopperGlow, uNanggongSurge, uPitMouthGlow, uTarget8Bit;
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

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rayDir = normalize(
    uCamFwd
    + uCamRight * (ndc.x * uTanHalfFov * uAspect)
    + uCamUp * ((ndc.y + uShiftY) * uTanHalfFov)
  );
  float y = rayDir.y;
  float az = atan(rayDir.x, -rayDir.z);

  float northW = smoothstep(-0.32, 0.86, -rayDir.z);
  float surgeK = clamp(uCopperGlow * 0.42 + uNanggongSurge * 0.58, 0.0, 1.0);

  // Deep nocturnal indigo -> blue-black zenith -> clean dark charcoal transition (ZERO purple/magenta!) -> fire-lit dark orange horizon
  vec3 cZenith = vec3(0.0025, 0.0055, 0.018);
  vec3 cUpper  = vec3(0.0060, 0.0115, 0.032);
  vec3 cMid    = mix(vec3(0.011, 0.013, 0.022), vec3(0.022, 0.015, 0.015), northW * (0.38 + 0.62 * surgeK));
  vec3 cHorS   = vec3(0.022, 0.012, 0.010);
  vec3 cHorN   = mix(vec3(0.115, 0.034, 0.004), vec3(0.240, 0.072, 0.007), surgeK);
  vec3 cHor    = mix(cHorS, cHorN, northW);
  vec3 cBelow  = mix(vec3(0.008, 0.009, 0.012), vec3(0.068, 0.020, 0.004), northW);

  vec3 col = mix(cBelow, cHor, smoothstep(-0.14, 0.008, y));
  col = mix(col, cMid, smoothstep(0.004, 0.16, y));
  col = mix(col, cUpper, smoothstep(0.13, 0.36, y));
  col = mix(col, cZenith, smoothstep(0.36, 0.78, y));

  // Localized warm firelight glow hugging the burning Luoyang skyline (strongest north at Nanggong, secondary embers around East/West wards!)
  float fPulse = 0.94 + 0.06 * sin(uTime * 3.1 + az * 2.4);
  float gCenter = exp(-pow((az - 0.02) / 0.32, 2.0)) * (0.56 + 1.08 * uNanggongSurge);
  float gWest   = exp(-pow((az + 0.56) / 0.26, 2.0)) * (0.40 + 0.24 * uCopperGlow);
  float gEast   = exp(-pow((az - 0.58) / 0.26, 2.0)) * (0.36 + 0.24 * uCopperGlow);
  float gFarE   = exp(-pow((az - 1.52) / 0.36, 2.0)) * (0.28 + 0.26 * uCopperGlow);
  float gFarSE  = exp(-pow((az - 2.38) / 0.34, 2.0)) * (0.20 + 0.22 * uCopperGlow);
  float gFarW   = exp(-pow((az + 1.62) / 0.36, 2.0)) * (0.22 + 0.20 * uCopperGlow);
  float domeAz  = (gCenter + gWest + gEast) * northW + (gFarE + gFarSE + gFarW) * (0.65 + 0.35 * surgeK);
  float domeEl  = exp(-pow(max(0.0, y + 0.012) / (0.095 + 0.038 * uNanggongSurge + 0.020 * uCopperGlow), 1.80)) * smoothstep(-0.16, 0.004, y);
  float airWisp = 0.92 + 0.08 * vnoise2(vec2(az * 3.6 - uTime * 0.02, y * 5.0));
  col += vec3(0.26, 0.072, 0.006) * domeAz * domeEl * airWisp * fPulse;

  // Pit-bottom overhead night sky atmosphere (only when uPitMouthGlow > 0!):
  // Keeps Task B's deep nocturnal indigo sky & stars intact while adding soft upward firelight scatter from burning Luoyang — ZERO flat orange/yellow slabs!
  if (uPitMouthGlow > 0.01) {
    float pitHorizonHaze = exp(-pow(max(0.0, y - 0.14) / 0.34, 1.75)) * smoothstep(0.02, 0.22, y);
    float azGlow = 0.55 + 0.45 * northW + 0.22 * exp(-pow((az - 0.10) / 0.58, 2.0));
    col += vec3(0.18, 0.048, 0.007) * pitHorizonHaze * azGlow * fPulse * uPitMouthGlow;
  }

  // Sparse natural pinpoint stars ONLY in the upper indigo sky gaps (zero blocks!)
  float starMask = smoothstep(0.16, 0.38, y);
  if (starMask > 0.01) {
    float el = asin(clamp(y, -1.0, 1.0));
    vec2 sp = vec2(az * 76.0, el * 76.0);
    vec2 sid = floor(sp);
    vec2 sf = fract(sp) - 0.5;
    float rnd = hash21(sid);
    if (rnd > 0.982) {
      vec2 j = (vec2(hash21(sid + 13.7), hash21(sid + 41.3)) - 0.5) * 0.56;
      float d2 = dot(sf - j, sf - j);
      float mag = (rnd - 0.982) / 0.018;
      float sz = mix(0.0020, 0.0068, mag);
      float dotGlow = exp(-d2 / max(0.0006, sz));
      float twinkle = 0.74 + 0.26 * sin(uTime * (1.4 + rnd * 2.2) + rnd * 58.0);
      vec3 sCol = mix(vec3(0.72, 0.84, 1.00), vec3(1.00, 0.93, 0.82), hash21(sid + 77.1));
      col += sCol * dotGlow * twinkle * starMask * (0.28 + 0.88 * mag * mag);
    }
  }

  if (uTarget8Bit > 0.5) {
    col = max(vec3(0.0), col + vec3(triDither(gl_FragCoord.xy) * (0.85 / 255.0)));
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

// ── 2. Volumetric Pyrocumulus Smoke Plumes + High Smoke Veil + Thin Copper-Lake Heat Smoke ──
const MINT_SMOKE_FS_BODY = `
precision highp float;

#ifndef BAKE_PANO
uniform sampler2D tDepth;
#endif
uniform vec2 uSmokeRes;
uniform vec3 uCamPos, uCamRight, uCamUp, uCamFwd;
uniform float uTanHalfFov, uAspect, uShiftY, uNear, uFar;
uniform float uTime, uSmokePhase, uCopperGlow, uNanggongSurge, uLakeHaze, uPitMouthGlow, uOpacity, uEncodeSqrt;
uniform int uSteps;
varying vec2 vUv;

#ifndef BAKE_PANO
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

float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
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
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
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

// Plump rounded cauliflower dome shaping (C1-smooth: zero sharp abs-ridge lines, crisp rounded cloud florets!)
float billowDome(float n) {
  float s = n * n * (3.0 - 2.0 * n);
  return smoothstep(0.10, 0.90, s);
}

// Multi-scale 3D billowing cauliflower smoke FBM:
// x = solid density sculpt (0..1), y = fine puff/crevice height (0 = deep recessed crease, 1 = rounded outward floret)
vec2 smokeBillow(vec3 p) {
  float n0 = vnoise3(p);
  float n1 = vnoise3(p * 2.15 + vec3(13.7, 5.2, 19.1));
  float p0 = billowDome(n0);
  float p1 = billowDome(n1);
#ifdef MID_TIER
  return vec2(p0 * 0.56 + p1 * 0.44, clamp(p0 * 0.46 + p1 * 0.54, 0.0, 1.0));
#else
  float n2 = vnoise3(p * 4.45 + vec3(29.3, 17.8, 7.4));
  float p2 = billowDome(n2);
  return vec2(p0 * 0.46 + p1 * 0.36 + p2 * 0.18, clamp(p0 * 0.34 + p1 * 0.40 + p2 * 0.26, 0.0, 1.0));
#endif
}

// Fast 2-octave shadow estimator for directional self-shadowing inside billowing cauliflower lobes
float smokeShadowTap(vec3 dp) {
  float a = billowDome(vnoise3(dp));
  float b = billowDome(vnoise3(dp * 2.15 + vec3(13.7, 5.2, 19.1)));
  return a * 0.58 + b * 0.42;
}

// Sculpted multi-lobe asymmetric pyrocumulus plume (fire_smoke_column_night.jpg):
// Narrow fiery throat -> asymmetric billowing cauliflower shoulders -> rounded mushroom crown + wind-sheared downwind tail.
// Returns vec3(macroDensity, hNorm, radialFrac)
vec3 evalPyroPlume(
  vec3 p, vec2 rootXZ, float baseY, float spanH,
  float rBot, float rCrown, float windLean, float anvilDrift, float seedOff, float isHero
) {
  float hRaw = p.y - baseY;
  if (hRaw < -2.5 || hRaw > spanH + 10.0) return vec3(0.0, 0.5, 1.0);
  float hN = clamp(hRaw / max(10.0, spanH), 0.0, 1.0);

  // Rises steeply from fire throat, then bends & drifts downwind (+X) in upper crown
  float leanX = hRaw * windLean + pow(hN, 1.65) * anvilDrift;
  vec2 cMain = vec2(rootXZ.x + leanX, rootXZ.y - hRaw * 0.03);

  float boundR = rCrown * 1.45 + anvilDrift * 0.55;
  vec2 dB = p.xz - cMain;
  if (dot(dB, dB) > boundR * boundR * 2.2) return vec3(0.0, hN, 1.0);

  // Multi-lobe asymmetric cauliflower massif (NEVER a smooth tube or symmetric snowman!):
  // 1) Fiery rising throat & central stem
  float rStem = mix(rBot, rCrown * 0.72, smoothstep(0.0, 0.55, hN));
  float qStem = 1.0 - (dot((p.xz - cMain) / vec2(rStem, rStem * 0.88), (p.xz - cMain) / vec2(rStem, rStem * 0.88)) + pow((hN - 0.34) / 0.44, 2.0));

  // 2) Upwind (-X) lower-mid billowing shoulder
  vec2 cShL = cMain + vec2(-rCrown * (0.46 + 0.10 * isHero), rCrown * 0.14);
  float rShL = rCrown * 0.62;
  float qShL = 1.0 - (dot((p.xz - cShL) / vec2(rShL, rShL * 0.86), (p.xz - cShL) / vec2(rShL, rShL * 0.86)) + pow((hN - 0.54) / 0.30, 2.0));

  // 3) Downwind (+X) higher billowing shoulder & anvil lobe
  vec2 cShR = cMain + vec2(rCrown * (0.50 + 0.14 * isHero), -rCrown * 0.08);
  float rShR = rCrown * 0.68;
  float qShR = 1.0 - (dot((p.xz - cShR) / vec2(rShR * 1.15, rShR * 0.84), (p.xz - cShR) / vec2(rShR * 1.15, rShR * 0.84)) + pow((hN - 0.66) / 0.28, 2.0));

  // 4) Plump twin asymmetric cauliflower dome crown (classic rolling pyrocumulus head — ZERO narrow cactus spire!)
  vec2 cTop = cMain + vec2(rCrown * (0.08 - 0.14 * isHero), rCrown * 0.10);
  float rTop = rCrown * (0.68 + 0.08 * isHero);
  float qTop = 1.0 - (dot((p.xz - cTop) / vec2(rTop * 1.08, rTop * 0.90), (p.xz - cTop) / vec2(rTop * 1.08, rTop * 0.90)) + pow((hN - 0.74) / 0.26, 2.0));

  // 5) Secondary broad shoulder dome + wind-sheared downwind tail streamer (merged seamlessly into crown, ZERO detached blobs!)
  vec2 cTurret = cMain + vec2(-rCrown * 0.32, rCrown * 0.14);
  float rTur = rCrown * 0.56;
  float qTur = 1.0 - (dot((p.xz - cTurret) / vec2(rTur, rTur * 0.88), (p.xz - cTurret) / vec2(rTur, rTur * 0.88)) + pow((hN - 0.78) / 0.21, 2.0));

  vec2 cTail = cMain + vec2(rCrown * 0.96 + anvilDrift * 0.38, -rCrown * 0.08);
  float qTail = 1.0 - (dot((p.xz - cTail) / vec2(rCrown * 0.96, rCrown * 0.56), (p.xz - cTail) / vec2(rCrown * 0.96, rCrown * 0.56)) + pow((hN - 0.69) / 0.21, 2.0));

  float rawMass = max(max(qStem, max(qShL, qShR)), max(max(qTop, qTur), qTail * 0.88));
  if (rawMass < -0.26) return vec3(0.0, hN, 1.0);

  // Strong 3D macro cauliflower sculpting strictly gated inside the plume body (ZERO detached floating blobs!)
  vec3 wp = vec3(p.x * 0.068 - uSmokePhase * 0.14, p.y * 0.076 - uSmokePhase * 0.46, p.z * 0.068) + vec3(seedOff * 5.3, seedOff * 1.9, seedOff * 3.7);
  float t0 = billowDome(vnoise3(wp));
  float t1 = billowDome(vnoise3(wp * 2.20 + vec3(7.1, 13.4, 2.9)));
  float bodyGate = smoothstep(-0.24, 0.22, rawMass);
  float lobeDisp = (t0 * 0.60 + t1 * 0.40 - 0.46) * 0.52 * bodyGate;

  float vEnv = smoothstep(-2.0, 2.2, hRaw) * (1.0 - smoothstep(0.90, 1.06, hN));
  float carved = rawMass + lobeDisp;
  float env = smoothstep(-0.02, 0.66, carved) * 1.46 * vEnv;
  float radFrac = clamp(length(p.xz - cMain) / max(3.0, rCrown), 0.0, 1.4);
  return vec3(env, hN, radFrac);
}

// Returns vec4(macroDensity, hNorm, fireWeight, kind: 0=plume, 0.5=canopy, 1.0=lakeHaze)
vec4 evalMintSmokeMacro(vec3 p, float tRay) {
  float macro = 0.0;
  float hOut = 0.5;
  float fireW = 0.6;
  float kind = 0.0;
  float baseY = -9.6;
  float sBoost = uNanggongSurge;
  float cBoost = uCopperGlow;

  // ── A) Four Distinct Asymmetric Pyrocumulus Smoke Plumes over Burning North Luoyang (z = -54 .. -128) ──
  // Clean deep-indigo night sky rifts remain open between columns so each plume reads as a monumental 3D cloud!
  if (p.z < -40.0 && p.z > -148.0 && p.y > -12.0 && p.y < 76.0) {
    // Plume 0: Nanggong Palace Hero Pyrocumulus (x = 1.5, z = -84) — centerpiece monumental cauliflower head!
    // P1: stately 38m column; Shift Mid: swells with copper heat; Nanggong Collapse (Hold/P2): surges to 57m & flares intensely!
    vec3 p0 = evalPyroPlume(
      p, vec2(1.5, -84.0), baseY,
      37.0 + cBoost * 6.0 + sBoost * 17.0,
      6.4 + sBoost * 2.2,
      19.5 + cBoost * 2.2 + sBoost * 7.2,
      0.08, 10.5 + sBoost * 5.0, 1.3, 1.0
    );
    float e0 = p0.x * (1.28 + sBoost * 0.18);
    if (e0 > macro) {
      macro = e0;
      hOut = p0.y;
      fireW = 0.96 + cBoost * 0.28 + sBoost * 0.85;
      kind = 0.0;
    }

    // Plume 1: West Ward Conflagration (x = -36, z = -66) — medium asymmetric wind-leaning column
    vec3 p1 = evalPyroPlume(
      p, vec2(-36.0, -66.0), baseY + 1.2,
      26.5 + cBoost * 4.8 + sBoost * 3.0,
      4.4, 12.2 + cBoost * 1.4,
      0.16, 9.0, 6.1, 0.0
    );
    float e1 = p1.x * 1.20;
    if (e1 > macro) {
      macro = e1;
      hOut = p1.y;
      fireW = 0.82 + cBoost * 0.30;
      kind = 0.0;
    }

    // Plume 2: East Official Quarter Blaze (x = 37, z = -64) — shorter, wind-bent east flank plume
    vec3 p2 = evalPyroPlume(
      p, vec2(37.0, -64.0), baseY + 1.0,
      23.0 + cBoost * 4.2 + sBoost * 2.5,
      4.0, 11.0 + cBoost * 1.4,
      0.20, 9.5, 12.7, 0.0
    );
    float e2 = p2.x * 1.16;
    if (e2 > macro) {
      macro = e2;
      hOut = p2.y;
      fireW = 0.78 + cBoost * 0.28;
      kind = 0.0;
    }

    // Plume 3: Far-West Outer Ward Plume (x = -72, z = -94) — distant depth accent
    vec3 p3 = evalPyroPlume(
      p, vec2(-72.0, -94.0), baseY + 0.8,
      29.5 + cBoost * 3.0,
      5.2, 13.8,
      0.14, 8.0, 19.4, 0.0
    );
    float e3 = p3.x * 1.10;
    if (e3 > macro) {
      macro = e3;
      hOut = p3.y;
      fireW = 0.68 + cBoost * 0.22;
      kind = 0.0;
    }
  }

  // ── A2) East & South-East Burning Luoyang Flanking Plumes (so orbit camera Beats 2-4 & t=4.7s NEVER stare at a bare empty sky!) ──
  if (p.x > 42.0 && p.x < 142.0 && p.z > -46.0 && p.z < 96.0 && p.y > -12.0 && p.y < 64.0) {
    // Plume 4: East Foundry District Blaze (x = 84, z = -10) — clearly visible behind Beats 2 & 3!
    vec3 p4 = evalPyroPlume(
      p, vec2(84.0, -10.0), baseY + 0.6,
      30.0 + cBoost * 7.0 + sBoost * 4.0,
      5.4, 15.2 + cBoost * 2.0,
      0.06, 8.5, 25.3, 0.0
    );
    float e4 = p4.x * 1.18;
    if (e4 > macro) {
      macro = e4;
      hOut = p4.y;
      fireW = 0.80 + cBoost * 0.36;
      kind = 0.0;
    }

    // Plume 5: South-East Outer City Fire (x = 76, z = 44) — frames Beat 3 & Catch orbit arc!
    vec3 p5 = evalPyroPlume(
      p, vec2(76.0, 44.0), baseY + 1.0,
      25.5 + cBoost * 6.5 + sBoost * 3.5,
      4.8, 13.6 + cBoost * 1.8,
      0.05, 7.2, 31.8, 0.0
    );
    float e5 = p5.x * 1.14;
    if (e5 > macro) {
      macro = e5;
      hOut = p5.y;
      fireW = 0.74 + cBoost * 0.34;
      kind = 0.0;
    }
  }

  // ── A3) West & South-West Flanking Plume (completes 360° burning-city continuity!) ──
  if (p.x < -44.0 && p.x > -142.0 && p.z > -38.0 && p.z < 88.0 && p.y > -12.0 && p.y < 62.0) {
    vec3 p6 = evalPyroPlume(
      p, vec2(-84.0, 26.0), baseY + 0.8,
      26.0 + cBoost * 5.5,
      4.8, 13.5 + cBoost * 1.5,
      0.10, 8.0, 38.2, 0.0
    );
    float e6 = p6.x * 1.12;
    if (e6 > macro) {
      macro = e6;
      hOut = p6.y;
      fireW = 0.70 + cBoost * 0.28;
      kind = 0.0;
    }
  }

  // ── B) Continuous Downwind Horizon Smoke Veil (strictly anchored in the lower-mid downwind lee, ZERO detached floating sky worms!) ──
  if (p.y > 14.0 && p.y < 38.0 && p.z < -42.0 && p.z > -128.0 && tRay > 44.0) {
    float cBase = 14.0;
    float cTop  = 36.0 + uNanggongSurge * 4.0;
    float hC = clamp((p.y - cBase) / max(8.0, cTop - cBase), 0.0, 1.0);
    // Smooth continuous wind-sheared blanket stretching downwind (+X) from the burning north wards (leaves high zenith clean & starry!)
    float leeSpan = smoothstep(-28.0, 22.0, p.x) * (1.0 - smoothstep(68.0, 118.0, p.x));
    float zBand = smoothstep(-42.0, -64.0, p.z) * (1.0 - smoothstep(-105.0, -128.0, p.z));
    vec2 windUv = vec2(p.x * 0.012 - uSmokePhase * 0.032, p.z * 0.018);
    float w0 = vnoise2(windUv + vec2(3.1, -2.4));
    float w1 = vnoise2(windUv * 2.05 + vec2(-5.7, 8.2));
    float covNoise = w0 * 0.68 + w1 * 0.32;
    float cMask = smoothstep(0.32, 0.78, covNoise) * leeSpan * zBand;
    float botCut = smoothstep(cBase, cBase + 6.0, p.y);
    float topCut = 1.0 - smoothstep(cTop - 9.0, cTop, p.y);
    float cEnv = cMask * botCut * topCut * (0.48 + 0.22 * uNanggongSurge);
    if (cEnv > 0.015) {
      float blendK = smoothstep(macro * 0.58, macro * 1.15 + 0.10, cEnv);
      macro = max(macro, cEnv);
      hOut = mix(hOut, 0.56 + hC * 0.38, blendK);
      fireW = mix(fireW, 0.36 + uNanggongSurge * 0.32 + uCopperGlow * 0.24, blendK);
      kind = mix(kind, 0.5, blendK);
    }
  }

  // ── D) Pit-Bottom Overhead Burning-Luoyang Volumetric Pyrocumulus Sky + Rim-Spill Smoke (ONLY when uPitMouthGlow > 0.01!) ──
  // Brings Task B's sculpted fire-underlit 3D cauliflower smoke plumes into the overhead pit opening (el ~24°..60°)
  // so looking up through the pit mouth at any camera tilt shows real 3D volumetric fire-smoke & starry night sky rifts,
  // with soft volumetric smoke curling slightly inward over the pit rim!
  if (uPitMouthGlow > 0.01) {
    // D1) Monumental overhead pyrocumulus plumes rising over burning Luoyang beyond the pit opening
    //     Framed so BOTH blazing fiery orange undersides AND dark sculpted ash cauliflower crowns + starry indigo sky rifts show through the pit mouth!
    if (p.z < -22.0 && p.z > -126.0 && p.y > 4.0 && p.y < 104.0) {
      // North-Center-East hero cauliflower massif (clearly shows sculpted ash dome crowns & fiery undersides in Shot 4 & Shot 5!)
      vec3 o0 = evalPyroPlume(
        p, vec2(8.0, -58.0), 4.0,
        44.0 + sBoost * 4.0,
        9.0, 19.5,
        0.10, 11.5, 43.7, 1.0
      );
      float oe0 = o0.x * 1.24 * uPitMouthGlow;
      if (oe0 > macro) {
        macro = oe0;
        hOut = o0.y;
        fireW = 0.88 + cBoost * 0.20 + sBoost * 0.24;
        kind = 0.0;
      }

      // North-West flanking cauliflower plume (leaves deep indigo starry sky rift between N-NW & N-NE!)
      vec3 o1 = evalPyroPlume(
        p, vec2(-28.0, -54.0), 6.0,
        40.0 + cBoost * 3.0,
        7.5, 16.5,
        0.14, 10.0, 51.3, 0.0
      );
      float oe1 = o1.x * 1.18 * uPitMouthGlow;
      if (oe1 > macro) {
        macro = oe1;
        hOut = o1.y;
        fireW = 0.80 + cBoost * 0.18;
        kind = 0.0;
      }

      // North-East outer blaze plume (frames right sky opening in Shot 5 NNE freeze frame!)
      vec3 o2 = evalPyroPlume(
        p, vec2(36.0, -48.0), 5.0,
        40.0 + cBoost * 3.5,
        7.8, 17.0,
        0.08, 9.5, 63.1, 0.0
      );
      float oe2 = o2.x * 1.18 * uPitMouthGlow;
      if (oe2 > macro) {
        macro = oe2;
        hOut = o2.y;
        fireW = 0.82 + cBoost * 0.20;
        kind = 0.0;
      }
    }

    // D2) Soft volumetric fire-lit smoke curling gently inward over the North/NW/NE pit mouth lip
    if (p.y > 9.8 && p.y < 21.5 && p.z > -27.5 && p.z < -13.2 && abs(p.x) < 26.0) {
      float ySpill = smoothstep(10.0, 12.8, p.y) * (1.0 - smoothstep(16.2, 21.2, p.y));
      float zSpill = smoothstep(-27.0, -21.6, p.z) * (1.0 - smoothstep(-17.8, -13.5, p.z));
      float xSpill = 1.0 - smoothstep(15.5, 25.5, abs(p.x));
      vec3 sp = vec3(p.x * 0.14 - uSmokePhase * 0.18, p.y * 0.18 - uSmokePhase * 0.22, p.z * 0.16 - uSmokePhase * 0.20);
      float sn0 = billowDome(vnoise3(sp));
      float sn1 = billowDome(vnoise3(sp * 2.15 + vec3(9.4, -3.7, 5.1)));
      float sField = sn0 * 0.62 + sn1 * 0.38;
      float spillEnv = smoothstep(0.32, 0.78, sField) * ySpill * zSpill * xSpill * 0.68 * uPitMouthGlow;
      if (spillEnv > macro) {
        macro = spillEnv;
        hOut = clamp((p.y - 9.8) / 11.0, 0.0, 1.0);
        fireW = 0.78 + cBoost * 0.20;
        kind = 0.35;
      }
    }
  }

  // ── C) Thin Translucent Hot Heat-Smoke over the Molten Copper Lake (subtle arena atmosphere!) ──
#ifndef BAKE_PANO
  if (uLakeHaze > 0.02 && tRay > 5.0 && tRay < 40.0 && p.y > -0.6 && p.y < 4.2 && abs(p.x) < 17.0 && p.z > -14.5 && p.z < 13.5) {
    float hL = clamp((p.y + 0.4) / 4.2, 0.0, 1.0);
    float vL = smoothstep(-0.5, 0.35, p.y) * (1.0 - smoothstep(0.28, 1.0, hL));
    float xzL = (1.0 - smoothstep(10.0, 16.5, abs(p.x))) * (1.0 - smoothstep(8.5, 13.5, abs(p.z + 0.5)));
    vec3 lp = vec3(p.x * 0.26 - uSmokePhase * 0.30, p.y * 0.38 - uSmokePhase * 0.85, p.z * 0.26);
    float ln = vnoise3(lp);
    float wisp = smoothstep(0.46, 0.84, ln) * vL * xzL * uLakeHaze * 0.22;
    if (wisp > macro) {
      macro = wisp;
      hOut = hL;
      fireW = 1.0;
      kind = 1.0;
    }
  }
#endif

  return vec4(clamp(macro, 0.0, 1.50), hOut, fireW, kind);
}

void main() {
  if (uOpacity <= 0.01) { gl_FragColor = vec4(0.0); return; }

  vec3 rayOrig = uCamPos;
  vec3 rayDir;
  float sceneDist = 420.0;

#ifdef BAKE_PANO
  float azP = (vUv.x - 0.5) * 6.283185307;
  float elP = mix(-0.42, 1.08, vUv.y);
  float cosEl = cos(elP);
  rayDir = normalize(vec3(sin(azP) * cosEl, sin(elP), -cos(azP) * cosEl));
#else
  vec2 ndc = vUv * 2.0 - 1.0;
  rayDir = normalize(uCamFwd + uCamRight * (ndc.x * uTanHalfFov * uAspect) + uCamUp * ((ndc.y + uShiftY) * uTanHalfFov));
  float dC = linDepth(texture2D(tDepth, vUv).r);
  float viewCos = max(0.05, dot(rayDir, uCamFwd));
  sceneDist = (dC >= uFar * 0.94 ? 420.0 : dC) / viewCos;
#endif

  float yMin = -12.0;
  float yMax = uPitMouthGlow > 0.01 ? 114.0 : 72.0;
#ifdef BAKE_PANO
  float tStart = uPitMouthGlow > 0.01 ? 18.0 : 24.0;
#else
  float tStart = uLakeHaze > 0.02 ? 5.0 : 28.0;
#endif
  float tEnd = min(sceneDist, 205.0);

  if (abs(rayDir.y) > 0.0005) {
    float ty0 = (yMin - rayOrig.y) / rayDir.y;
    float ty1 = (yMax - rayOrig.y) / rayDir.y;
    tStart = max(tStart, min(ty0, ty1));
    tEnd = min(tEnd, max(ty0, ty1));
  } else if (rayOrig.y < yMin || rayOrig.y > yMax) {
    gl_FragColor = vec4(0.0);
    return;
  }
  if (tEnd <= tStart + 0.5) { gl_FragColor = vec4(0.0); return; }

#ifdef BAKE_PANO
  float jitter = 0.5;
#else
  float jitter = r2Jitter(gl_FragCoord.xy);
#endif

  float trans = 1.0;
  vec3 accCol = vec3(0.0);
  float firePulse = 0.95 + 0.05 * sin(uTime * 3.7) * cos(uTime * 2.1 + 0.9);
  float copperLift = 0.94 + 0.48 * uCopperGlow;

  float t = tStart + jitter * 1.05;
  bool coarseMode = true;
  int emptyStreak = 0;
  float lastCoarse = 3.4;

  // Fixed upper bound 64 (WebGL1-safe); uSteps = 54 High, 44 Mid, 60 Low-bake
  for (int i = 0; i < 64; i++) {
    if (i >= uSteps || t >= tEnd || trans < 0.015) break;
    float fracT = clamp((t - tStart) / max(1.0, tEnd - tStart), 0.0, 1.0);
    vec3 p = rayOrig + rayDir * t;
    vec4 mOut = evalMintSmokeMacro(p, t);

    float isLake = smoothstep(0.75, 0.95, mOut.w);
    float fineStep = mix(mix(1.22, 2.02, fracT), 1.35, isLake);

    if (mOut.x <= 0.018) {
      if (coarseMode) {
        float cStep = mix(3.8, 7.2, fracT);
        lastCoarse = cStep;
        t += cStep;
      } else {
        t += fineStep;
        emptyStreak++;
        if (emptyStreak >= 3) coarseMode = true;
      }
      continue;
    }

    if (coarseMode && i > 0) {
      t = max(tStart, t - lastCoarse * 0.74);
      coarseMode = false;
      emptyStreak = 0;
      continue;
    }
    coarseMode = false;
    emptyStreak = 0;

    float hN = mOut.y;
    float fireW = mOut.z;
    float isCanopy = smoothstep(0.25, 0.55, mOut.w) * (1.0 - isLake);

    // 3D billowing detail advection (rising + shearing east with wind!)
    vec3 detailP = p + vec3(-uSmokePhase * (1.3 + isCanopy * 1.7), -uSmokePhase * (2.6 - isCanopy * 1.9), 0.0);
    float dScale = mix(0.104, 0.052, isCanopy);
    vec3 dCoord = detailP * vec3(dScale, dScale * 1.12, dScale);
    vec2 bd = smokeBillow(dCoord);

    // Crisp plump cauliflower lobes: dense solid core + carved rounded outer bumps + wispy translucent canopy!
    float erodeAmt = (1.0 - bd.x) * mix(mix(0.86, 0.26, smoothstep(0.42, 1.18, mOut.x)), 0.38, isCanopy);
    float d = isLake > 0.5
      ? mOut.x
      : smoothstep(0.03, mix(0.34, 0.48, isCanopy), mOut.x - erodeAmt);

    if (d > 0.008) {
      float crev = bd.y; // 0 = deep dark crease between lobes, 1 = bulging outward cauliflower floret

      // 1) Directional self-shadowing TOWARD THE FIRE BELOW (-Y, slightly +Z toward front):
      //    Carves blazing fire-lit undersides & bright hollows contrasting sharply against shadowed back-lobes!
      float shDown1 = smokeShadowTap(dCoord + vec3(0.0, -0.40, 0.14));
      float shDown2 = smokeShadowTap(dCoord + vec3(-0.08, -0.84, 0.24));
      float underOcc = (shDown1 * 0.62 + shDown2 * 0.38) * (0.72 + 0.95 * d);
      float underVis = exp(-underOcc * 2.15);

      // 2) Directional upper-front sky / moonlight relief (+Y, -X, +Z toward camera/moon sky):
      //    Sculpts the upper cauliflower domes with crisp ash ridges vs deep blue-black shadowed valleys!
      float shUp = smokeShadowTap(dCoord + vec3(-0.24, 0.40, 0.24));
      float upSlope = clamp(bd.x - shUp + 0.30, 0.0, 1.0);
      float skyVis = exp(-shUp * 1.55) * (0.30 + 0.95 * upSlope);

      // 3) Crevice AO (deep dark pockets between adjoining cauliflower puffs!)
      float crevAo = mix(0.14, 1.0, pow(crev, 1.45));

      // Authentic Pyrocumulus Value & Color Hierarchy (fire_smoke_column_night.jpg):
      // - Deep creases / back faces: dark soot-umber -> deep blue-black (DARKER than sky & orange horizon!)
      // - Mid-body: dark burnt-umber + warm ember-lit cauliflower undersides
      // - Upper lit cauliflower crowns: sculpted dusty warm-ash / warm-slate domes (clearly readable even in P1 & 1/4 thumbnail!)
      // - Fiery throat (0..45%): blazing orange-red fire core peeking between dark foreground puffs!
      float crownEnergy = 0.86 + 0.22 * uCopperGlow + 0.34 * uNanggongSurge;
      vec3 deepCrease = mix(vec3(0.008, 0.005, 0.005), vec3(0.003, 0.005, 0.012), smoothstep(0.30, 0.84, hN));
      vec3 midAsh     = mix(vec3(0.068, 0.044, 0.036), vec3(0.052, 0.054, 0.066), smoothstep(0.36, 0.84, hN)) * crownEnergy;
      vec3 crownLit   = mix(vec3(0.145, 0.104, 0.088), vec3(0.105, 0.108, 0.125), smoothstep(0.46, 0.88, hN)) * crownEnergy;

      // Combine shadowed crevices + lit cauliflower faces + crisp upper-ridge relief
      vec3 smokeBody = mix(deepCrease, midAsh, crevAo * (0.24 + 0.76 * skyVis));
      float crownMask = smoothstep(0.24, 0.86, hN) * (1.0 - isCanopy * 0.75);
      smokeBody += crownLit * crownMask * pow(skyVis, 1.15) * pow(crev, 1.48) * (0.60 + 0.40 * (1.0 - d * 0.38));

      // Brooding dark blue-black wind-sheared canopy with subtle warm under-reflection
      smokeBody = mix(smokeBody, mix(vec3(0.004, 0.007, 0.015), vec3(0.028, 0.024, 0.034), crevAo * skyVis), isCanopy * 0.76);

      // Multi-band Fire Under-Lighting (climbs organically up the carved undersides & bright hollows — readable even in P1!)
      float rootZone    = pow(clamp(1.0 - hN * 2.15, 0.0, 1.0), 1.42);            // 0..46% intense fiery throat!
      float midFoldZone = pow(clamp(1.0 - hN * 1.25, 0.0, 1.0), 1.50);            // 0..80% warm glowing cauliflower undersides!
      float canopyBelly = isCanopy * pow(clamp(1.0 - (hN - 0.50) * 2.1, 0.0, 1.0), 1.7) * underVis;

      // Backlit translucent ember rim on thin edges near the fire
      float rimEdge = pow(clamp(1.0 - d * 0.72, 0.0, 1.0), 1.50) * midFoldZone;

      // Rich blazing fiery orange-red throat + glowing ember-terracotta folds (like fire_smoke_column_night.jpg!)
      vec3 colRoot   = vec3(2.45, 0.56, 0.020) * rootZone * (0.20 + 1.52 * underVis) * (0.34 + 0.66 * crev);
      vec3 colFolds  = vec3(0.96, 0.26, 0.024) * midFoldZone * pow(crev, 1.25) * (0.12 + 1.42 * underVis);
      vec3 colRim    = vec3(1.05, 0.31, 0.018) * rimEdge * (0.24 + 0.96 * underVis);
      vec3 colCanopy = vec3(0.28, 0.078, 0.009) * canopyBelly * (0.40 + 0.60 * uCopperGlow + 0.60 * uNanggongSurge);

      vec3 fireAdd = (colRoot + colFolds + colRim + colCanopy) * fireW * copperLift * firePulse;
      // Soft-knee compress fire bounce so fiery cavities stay rich blazing orange-red (never clipped flat yellow!)
      fireAdd = fireAdd / (vec3(1.0) + fireAdd * 0.42);

      vec3 plumeCol = smokeBody + fireAdd;

      // Thin hot copper-lake haze wisps (subtle warm amber-orange steam over arena copper)
      vec3 lakeCol = vec3(0.55, 0.18, 0.020) * (0.45 + 0.65 * (1.0 - hN)) * (0.55 + 0.55 * uCopperGlow);
      vec3 localLight = mix(plumeCol, lakeCol, isLake);

      // Gentle distance aerial blend
      float aerial = 1.0 - exp(-max(0.0, t - 115.0) * 0.0018);
      vec3 farAir = mix(vec3(0.024, 0.013, 0.011), vec3(0.007, 0.011, 0.022), smoothstep(0.18, 0.62, hN));
      localLight = mix(localLight, farAir, clamp(aerial * 0.24, 0.0, 0.26));

      float sigma = isLake > 0.5 ? (d * 0.042) : (d * mix(0.28, 0.14, isCanopy));
      float stepAlpha = 1.0 - exp(-sigma * fineStep);
      accCol += (trans * stepAlpha) * localLight;
      trans *= (1.0 - stepAlpha);
    }

    t += fineStep;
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

// ── 3. Crisp Depth-Aware Bilateral Smooth (smooths sub-pixel jitter WITHOUT blurring cauliflower detail!) ──
const BLUR_FS = `
precision highp float;
uniform sampler2D tSmoke;
uniform sampler2D tDepth;
uniform vec2 uSmokeRes;
uniform float uNear, uFar;
varying vec2 vUv;

float linDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(0.0001, uFar + uNear - z * (uFar - uNear));
}

void main() {
  vec2 px = 1.0 / max(uSmokeRes, vec2(1.0));
  vec4 c0 = texture2D(tSmoke, vUv);
  float d0 = linDepth(texture2D(tDepth, vUv).r);
  float isSky0 = step(uFar * 0.88, d0);

  vec4 acc = c0 * 0.56;
  float wSum = 0.56;

  vec2 offs[4];
  offs[0] = vec2( px.x,  0.0);
  offs[1] = vec2(-px.x,  0.0);
  offs[2] = vec2( 0.0,  px.y);
  offs[3] = vec2( 0.0, -px.y);

  for (int i = 0; i < 4; i++) {
    vec2 uv1 = clamp(vUv + offs[i], vec2(0.0), vec2(1.0));
    float d1 = linDepth(texture2D(tDepth, uv1).r);
    float isSky1 = step(uFar * 0.88, d1);
    float dMatch = (isSky0 > 0.5 && isSky1 > 0.5)
      ? 1.0
      : exp(-abs(d1 - d0) / max(3.5, d0 * 0.16));
    float w = 0.11 * dMatch;
    acc += texture2D(tSmoke, uv1) * w;
    wSum += w;
  }

  gl_FragColor = acc / max(0.001, wSum);
}
`;

// ── 4. Premultiplied Alpha Composite over Scene + Sky ──
const COMP_FS = `
precision highp float;
uniform sampler2D tSmoke;
uniform float uEncodeSqrt, uTarget8Bit;
varying vec2 vUv;

float triDither(vec2 p) {
  float a = fract(0.7548776662 * p.x + 0.5698402909 * p.y);
  float b = fract(0.7548776662 * (p.x + 37.0) + 0.5698402909 * (p.y + 19.0));
  return a + b - 1.0;
}

void main() {
  vec4 s = texture2D(tSmoke, vUv);
  vec3 rgb = uEncodeSqrt > 0.5 ? (s.rgb * s.rgb) : s.rgb;
  if (uTarget8Bit > 0.5) {
    rgb = max(vec3(0.0), rgb + vec3(triDither(gl_FragCoord.xy) * (0.75 / 255.0)));
  }
  gl_FragColor = vec4(rgb, clamp(s.a, 0.0, 1.0));
}
`;

// ── 5. Low-Tier Unified Panorama Composite ──
const PANO_COMP_FS = `
precision highp float;
uniform sampler2D tPano;
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform float uTanHalfFov, uAspect, uShiftY, uOpacity, uDriftAz, uEncodeSqrt, uTarget8Bit;
varying vec2 vUv;

float triDither(vec2 p) {
  float a = fract(0.7548776662 * p.x + 0.5698402909 * p.y);
  float b = fract(0.7548776662 * (p.x + 37.0) + 0.5698402909 * (p.y + 19.0));
  return a + b - 1.0;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rayDir = normalize(
    uCamFwd
    + uCamRight * (ndc.x * uTanHalfFov * uAspect)
    + uCamUp * ((ndc.y + uShiftY) * uTanHalfFov)
  );
  float az = atan(rayDir.x, -rayDir.z) - uDriftAz;
  float el = asin(clamp(rayDir.y, -1.0, 1.0));
  float u = fract(az / 6.283185307 + 0.5);
  float v = clamp((el - (-0.42)) / (1.08 - (-0.42)), 0.0, 1.0);
  vec4 s = texture2D(tPano, vec2(u, v));
  vec3 rgb = uEncodeSqrt > 0.5 ? (s.rgb * s.rgb) : s.rgb;
  if (uTarget8Bit > 0.5) {
    rgb = max(vec3(0.0), rgb + vec3(triDither(gl_FragCoord.xy) * (0.75 / 255.0)));
  }
  gl_FragColor = vec4(rgb * uOpacity, clamp(s.a * uOpacity, 0.0, 1.0));
}
`;

export class MintSkySystem implements VolumetricSkyHook {
  readonly cfg: MintSkyConfig = {
    copperGlow: 0.0,
    nanggongSurge: 0.0,
    billowSpeed: 1.0,
    lakeHaze: 0.14,
    opacity: 1.0,
    gradeEnabled: 1.0,
    gradeHeat: 0.0,
    gradeFlash: 0.0,
    gradeHold: 0.0,
    heatShimmer: 0.0,
    stage: 'p1',
    stageProgress: 0.0,
    pitMouthGlow: 0.0,
    tierOverride: 'auto',
  };

  private quadGeo = new THREE.PlaneGeometry(2, 2);
  private orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  private skyScene = new THREE.Scene();
  private smokeScene = new THREE.Scene();
  private bakeScene = new THREE.Scene();
  private blurScene = new THREE.Scene();
  private compScene = new THREE.Scene();
  private panoCompScene = new THREE.Scene();

  private skyMat: THREE.ShaderMaterial;
  private smokeMatHigh: THREE.ShaderMaterial;
  private smokeMatMid: THREE.ShaderMaterial | null = null;
  private bakePanoMat: THREE.ShaderMaterial | null = null;
  private blurMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private panoCompMat: THREE.ShaderMaterial;

  private smokeMesh: THREE.Mesh;
  private bakeMesh: THREE.Mesh;

  private smokeRt: THREE.WebGLRenderTarget;
  private smokeBlurRt: THREE.WebGLRenderTarget;
  private panoRt: THREE.WebGLRenderTarget;

  private camRight = new THREE.Vector3();
  private camUp = new THREE.Vector3();
  private camFwd = new THREE.Vector3();

  /** Optional world-space origin offset during 1-world Mint traversal (0,0,0 in steady P1/P2 -> bit-identical to Task B!). */
  readonly worldOffset = new THREE.Vector3(0, 0, 0);

  private smokePhase = 0;
  private lastW = 0;
  private lastH = 0;
  private lastScale = 0;
  private halfFloatCap: boolean | null = null;
  private bakedPanoKey = '';
  private bakedPanoPhase = 0;

  private makeSmokeUniforms(withDepth: boolean) {
    return {
      ...(withDepth ? { tDepth: { value: null as THREE.Texture | null } } : {}),
      uSmokeRes: { value: new THREE.Vector2(640, 360) },
      uCamPos: { value: new THREE.Vector3() },
      uCamRight: { value: new THREE.Vector3(1, 0, 0) },
      uCamUp: { value: new THREE.Vector3(0, 1, 0) },
      uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
      uTanHalfFov: { value: 0.5 },
      uAspect: { value: 16 / 9 },
      uShiftY: { value: 0 },
      uNear: { value: 0.1 },
      uFar: { value: 400 },
      uTime: { value: 0 },
      uSmokePhase: { value: 0 },
      uCopperGlow: { value: 0 },
      uNanggongSurge: { value: 0 },
      uLakeHaze: { value: 0.14 },
      uPitMouthGlow: { value: 0 },
      uOpacity: { value: 1.0 },
      uEncodeSqrt: { value: 0 },
      uSteps: { value: 50 },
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
    this.smokeRt = new THREE.WebGLRenderTarget(16, 16, rtOpts);
    this.smokeBlurRt = new THREE.WebGLRenderTarget(16, 16, rtOpts);
    this.panoRt = new THREE.WebGLRenderTarget(1536, 768, {
      ...rtOpts,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    });

    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VS,
      fragmentShader: MINT_SKY_FS,
      depthTest: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 1, 0) },
        uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
        uTanHalfFov: { value: 0.5 },
        uAspect: { value: 16 / 9 },
        uShiftY: { value: 0 },
        uTime: { value: 0 },
        uCopperGlow: { value: 0 },
        uNanggongSurge: { value: 0 },
        uPitMouthGlow: { value: 0 },
        uTarget8Bit: { value: 0 },
      },
    });
    const skyMesh = new THREE.Mesh(this.quadGeo, this.skyMat);
    skyMesh.frustumCulled = false;
    this.skyScene.add(skyMesh);

    this.smokeMatHigh = new THREE.ShaderMaterial({
      vertexShader: FULL_VS,
      fragmentShader: MINT_SMOKE_FS_BODY,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: this.makeSmokeUniforms(true),
    });
    this.smokeMesh = new THREE.Mesh(this.quadGeo, this.smokeMatHigh);
    this.smokeMesh.frustumCulled = false;
    this.smokeScene.add(this.smokeMesh);

    this.bakeMesh = new THREE.Mesh(this.quadGeo, this.smokeMatHigh);
    this.bakeMesh.frustumCulled = false;
    this.bakeScene.add(this.bakeMesh);

    this.blurMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VS,
      fragmentShader: BLUR_FS,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: {
        tSmoke: { value: this.smokeRt.texture },
        tDepth: { value: null as THREE.Texture | null },
        uSmokeRes: { value: new THREE.Vector2(640, 360) },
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
        tSmoke: { value: this.smokeBlurRt.texture },
        uEncodeSqrt: { value: 0 },
        uTarget8Bit: { value: 0 },
      },
    });
    const compMesh = new THREE.Mesh(this.quadGeo, this.compMat);
    compMesh.frustumCulled = false;
    this.compScene.add(compMesh);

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
      },
    });
    const panoCompMesh = new THREE.Mesh(this.quadGeo, this.panoCompMat);
    panoCompMesh.frustumCulled = false;
    this.panoCompScene.add(panoCompMesh);
  }

  getSkyMood(): number {
    return 0;
  }

  getMintGrade(): [number, number, number, number] {
    return [this.cfg.gradeEnabled, this.cfg.gradeHeat, this.cfg.gradeFlash, this.cfg.gradeHold];
  }

  getMintAir(): [number, number, number, number] {
    return [this.cfg.heatShimmer, this.cfg.copperGlow, this.cfg.nanggongSurge, 0];
  }

  /**
   * Stage-driven atmosphere & color-grading driver (decoupled from timeline duration).
   * Call on every update with the current semantic stage (`p1` -> `omen` -> `motion` -> `catch` -> `hold` -> `p2`)
   * and normalized 0..1 progress within that stage. Works identically for today's 12s arc and future 20-28s arcs.
   */
  setDramaStage(stage: MintDramaStage, progress: number, extra?: MintStageExtra) {
    const p = Math.max(0, Math.min(1, progress));
    const s = p * p * (3 - 2 * p);
    const c = this.cfg;
    c.stage = stage;
    c.stageProgress = p;
    c.gradeEnabled = 1.0;

    if (stage === 'p1') {
      c.gradeHeat = 0.0;
      c.gradeFlash = 0.0;
      c.gradeHold = 0.0;
      c.copperGlow = extra?.copperRise ?? 0.0;
      c.nanggongSurge = extra?.nanggongSurge ?? 0.0;
      c.billowSpeed = 1.0;
      c.lakeHaze = 0.10;
      c.heatShimmer = 0.16;
    } else if (stage === 'omen') {
      c.gradeHeat = 0.06 + s * 0.28;
      c.gradeFlash = 0.0;
      c.gradeHold = 0.0;
      c.copperGlow = extra?.copperRise ?? (s * 0.55);
      c.nanggongSurge = extra?.nanggongSurge ?? 0.0;
      c.billowSpeed = 1.08 + s * 0.52;
      c.lakeHaze = 0.14 + s * 0.24;
      c.heatShimmer = 0.22 + s * 0.30;
    } else if (stage === 'motion') {
      c.gradeHeat = 0.34 + s * 0.62;
      c.gradeFlash = 0.0;
      c.gradeHold = 0.0;
      const cRise = extra?.copperRise ?? (0.55 + s * 0.40);
      const nSurge = extra?.nanggongSurge ?? Math.max(0, Math.min(1, (p - 0.62) / 0.28));
      c.copperGlow = cRise;
      c.nanggongSurge = nSurge;
      c.billowSpeed = 1.60 + cRise * 0.65 + nSurge * 0.42;
      c.lakeHaze = 0.36 + cRise * 0.38;
      c.heatShimmer = 0.52 + s * 0.38;
    } else if (stage === 'catch') {
      // Peaks incandescent right at parry impact (~p=0.52) then eases smoothly into Hero Hold
      const defaultFlash = Math.exp(-Math.pow((p - 0.52) / 0.18, 2));
      const fl = Math.max(0, Math.min(1, extra?.flash ?? defaultFlash));
      c.gradeHeat = 0.96 + 0.04 * fl;
      c.gradeFlash = fl;
      c.gradeHold = Math.max(0, Math.min(1, (p - 0.68) / 0.32)) * 0.55;
      c.copperGlow = extra?.copperRise ?? 1.0;
      c.nanggongSurge = extra?.nanggongSurge ?? 1.0;
      c.billowSpeed = 2.45;
      c.lakeHaze = 0.76;
      c.heatShimmer = 0.92;
    } else if (stage === 'hold') {
      c.gradeHeat = 0.90;
      c.gradeFlash = Math.max(0, 1 - p * 4.5) * 0.10;
      c.gradeHold = 1.0;
      c.copperGlow = extra?.copperRise ?? 0.95;
      c.nanggongSurge = extra?.nanggongSurge ?? 1.0;
      c.billowSpeed = 1.85;
      c.lakeHaze = 0.68;
      c.heatShimmer = 0.72;
    } else {
      // 'p2': eases smoothly from Hero Hold (p=0) into steady Phase-2 molten-lake combat (p=1)
      c.gradeHeat = 0.90 + (0.54 - 0.90) * s;
      c.gradeFlash = 0.0;
      c.gradeHold = 1.0 - s;
      c.copperGlow = extra?.copperRise ?? (0.95 + (0.62 - 0.95) * s);
      c.nanggongSurge = extra?.nanggongSurge ?? 1.0;
      c.billowSpeed = 1.85 + (1.35 - 1.85) * s;
      c.lakeHaze = 0.68 + (0.28 - 0.68) * s;
      c.heatShimmer = 0.72 + (0.40 - 0.72) * s;
    }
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

  update(dt: number) {
    this.smokePhase += Math.max(0, Math.min(0.05, dt)) * this.cfg.billowSpeed;
  }

  private canHalfFloat(renderer: THREE.WebGLRenderer): boolean {
    if (this.halfFloatCap === null) {
      this.halfFloatCap = !__WX__ && halfFloatOk(renderer);
    }
    return this.halfFloatCap;
  }

  private syncSmokeUniforms(
    u: Record<string, THREE.IUniform>,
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
  ) {
    (u.uSmokeRes.value as THREE.Vector2).set(cw, ch);
    (u.uCamPos.value as THREE.Vector3).copy(camPos).sub(this.worldOffset);
    (u.uCamRight.value as THREE.Vector3).copy(this.camRight);
    (u.uCamUp.value as THREE.Vector3).copy(this.camUp);
    (u.uCamFwd.value as THREE.Vector3).copy(this.camFwd);
    u.uTanHalfFov.value = tanHalfFov;
    u.uAspect.value = aspect;
    u.uShiftY.value = shiftY;
    u.uNear.value = near;
    u.uFar.value = far;
    u.uTime.value = time;
    u.uSmokePhase.value = this.smokePhase;
    u.uCopperGlow.value = this.cfg.copperGlow;
    u.uNanggongSurge.value = this.cfg.nanggongSurge;
    u.uLakeHaze.value = this.cfg.lakeHaze;
    u.uPitMouthGlow.value = this.cfg.pitMouthGlow;
    u.uOpacity.value = this.cfg.opacity;
    u.uSteps.value = steps;
  }

  private ensureLowPanoramaBaked(
    renderer: THREE.WebGLRenderer,
    camPos: THREE.Vector3,
    time: number,
  ) {
    const wantType = this.canHalfFloat(renderer) ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const useSqrt = wantType === THREE.UnsignedByteType ? 1.0 : 0.0;
    if (this.panoRt.texture.type !== wantType) {
      this.panoRt.dispose();
      this.panoRt = new THREE.WebGLRenderTarget(1536, 768, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
        type: wantType,
        wrapS: THREE.RepeatWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
      });
      this.bakedPanoKey = '';
    }

    const cgB = Math.round(this.cfg.copperGlow * 4);
    const ngB = Math.round(this.cfg.nanggongSurge * 4);
    const pmB = Math.round(this.cfg.pitMouthGlow * 2);
    const lx = camPos.x - this.worldOffset.x;
    const ly = camPos.y - this.worldOffset.y;
    const lz = camPos.z - this.worldOffset.z;
    const camXB = Math.round(Math.max(-12, Math.min(12, lx)) / 6);
    const camYB = Math.round(Math.max(1, Math.min(18, ly)) / 4);
    const camZB = Math.round(Math.max(-10, Math.min(18, lz)) / 6);
    const key = `${cgB}_${ngB}_${pmB}_${camXB}_${camYB}_${camZB}`;
    if (this.bakedPanoKey !== key) {
      this.bakedPanoKey = key;
      this.bakedPanoPhase = this.smokePhase;
      if (!this.bakePanoMat) {
        this.bakePanoMat = new THREE.ShaderMaterial({
          vertexShader: FULL_VS,
          fragmentShader: '#define BAKE_PANO 1\n' + MINT_SMOKE_FS_BODY,
          depthTest: false,
          depthWrite: false,
          fog: false,
          toneMapped: false,
          uniforms: this.makeSmokeUniforms(false),
        });
      }
      const bakePos = new THREE.Vector3(
        Math.max(-10, Math.min(10, lx)) + this.worldOffset.x,
        Math.max(1.2, Math.min(14.0, ly)) + this.worldOffset.y,
        Math.max(-8, Math.min(14, lz)) + this.worldOffset.z,
      );
      this.bakeMesh.material = this.bakePanoMat;
      this.syncSmokeUniforms(
        this.bakePanoMat.uniforms,
        this.panoRt.width,
        this.panoRt.height,
        bakePos,
        0.5, 2.0, 0.0, 0.1, 400,
        time,
        60,
      );
      this.bakePanoMat.uniforms.uEncodeSqrt.value = useSqrt;
      renderer.setRenderTarget(this.panoRt);
      renderer.clearColor();
      renderer.render(this.bakeScene, this.orthoCam);
    }
  }

  render(
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    targetRt: THREE.WebGLRenderTarget,
    time: number,
  ) {
    const tier = this.effectiveTier();
    const canVol = this.isVolumetricActive(renderer) && this.cfg.opacity > 0.01 && !!targetRt.depthTexture;
    const target8Bit = targetRt.texture.type === THREE.UnsignedByteType ? 1.0 : 0.0;
    const smokeRtType = this.canHalfFloat(renderer) ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const useSqrt = smokeRtType === THREE.UnsignedByteType ? 1.0 : 0.0;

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

    // 1. Smooth burning-Luoyang night sky
    const su = this.skyMat.uniforms;
    (su.uCamRight.value as THREE.Vector3).copy(this.camRight);
    (su.uCamUp.value as THREE.Vector3).copy(this.camUp);
    (su.uCamFwd.value as THREE.Vector3).copy(this.camFwd);
    su.uTanHalfFov.value = tanHalfFov;
    su.uAspect.value = aspect;
    su.uShiftY.value = shiftY;
    su.uTime.value = time;
    su.uCopperGlow.value = this.cfg.copperGlow;
    su.uNanggongSurge.value = this.cfg.nanggongSurge;
    su.uPitMouthGlow.value = this.cfg.pitMouthGlow;
    su.uTarget8Bit.value = target8Bit;

    renderer.setRenderTarget(targetRt);
    renderer.render(this.skyScene, this.orthoCam);

    // 2. Volumetric smoke plumes + high smoke veil (+ thin lake haze on High/Mid)
    if (canVol) {
      const pxDiv = tier === 'high' ? 2 : 3;
      const cw = Math.max(64, Math.round(targetRt.width / pxDiv));
      const ch = Math.max(36, Math.round(targetRt.height / pxDiv));
      if (cw !== this.lastW || ch !== this.lastH || pxDiv !== this.lastScale || this.smokeRt.texture.type !== smokeRtType) {
        this.lastW = cw;
        this.lastH = ch;
        this.lastScale = pxDiv;
        if (this.smokeRt.texture.type !== smokeRtType) {
          this.smokeRt.dispose();
          this.smokeBlurRt.dispose();
          const rtOpts: THREE.RenderTargetOptions = {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            depthBuffer: false,
            stencilBuffer: false,
            generateMipmaps: false,
            type: smokeRtType,
          };
          this.smokeRt = new THREE.WebGLRenderTarget(cw, ch, rtOpts);
          this.smokeBlurRt = new THREE.WebGLRenderTarget(cw, ch, rtOpts);
        } else {
          this.smokeRt.setSize(cw, ch);
          this.smokeBlurRt.setSize(cw, ch);
        }
      }

      let activeMat = this.smokeMatHigh;
      if (tier === 'mid') {
        if (!this.smokeMatMid) {
          this.smokeMatMid = new THREE.ShaderMaterial({
            vertexShader: FULL_VS,
            fragmentShader: '#define MID_TIER 1\n' + MINT_SMOKE_FS_BODY,
            depthTest: false,
            depthWrite: false,
            fog: false,
            toneMapped: false,
            uniforms: this.makeSmokeUniforms(true),
          });
        }
        activeMat = this.smokeMatMid;
      }

      this.smokeMesh.material = activeMat;
      const u = activeMat.uniforms;
      u.tDepth.value = targetRt.depthTexture;
      u.uEncodeSqrt.value = useSqrt;
      this.syncSmokeUniforms(
        u, cw, ch, camera.position,
        tanHalfFov, aspect, shiftY, camera.near, camera.far,
        time,
        tier === 'high' ? 54 : 44,
      );

      renderer.setRenderTarget(this.smokeRt);
      renderer.clearColor();
      renderer.render(this.smokeScene, this.orthoCam);

      const bu = this.blurMat.uniforms;
      bu.tSmoke.value = this.smokeRt.texture;
      bu.tDepth.value = targetRt.depthTexture;
      (bu.uSmokeRes.value as THREE.Vector2).set(cw, ch);
      bu.uNear.value = camera.near;
      bu.uFar.value = camera.far;
      renderer.setRenderTarget(this.smokeBlurRt);
      renderer.clearColor();
      renderer.render(this.blurScene, this.orthoCam);

      this.compMat.uniforms.tSmoke.value = this.smokeBlurRt.texture;
      this.compMat.uniforms.uEncodeSqrt.value = useSqrt;
      this.compMat.uniforms.uTarget8Bit.value = target8Bit;
      renderer.setRenderTarget(targetRt);
      renderer.render(this.compScene, this.orthoCam);
    } else if (this.cfg.opacity > 0.01) {
      this.ensureLowPanoramaBaked(renderer, camera.position, time);
      const pu = this.panoCompMat.uniforms;
      pu.tPano.value = this.panoRt.texture;
      (pu.uCamRight.value as THREE.Vector3).copy(this.camRight);
      (pu.uCamUp.value as THREE.Vector3).copy(this.camUp);
      (pu.uCamFwd.value as THREE.Vector3).copy(this.camFwd);
      pu.uTanHalfFov.value = tanHalfFov;
      pu.uAspect.value = aspect;
      pu.uShiftY.value = shiftY;
      pu.uOpacity.value = this.cfg.opacity;
      pu.uDriftAz.value = ((this.smokePhase - this.bakedPanoPhase) * 0.0014) % 6.283185307;
      pu.uEncodeSqrt.value = useSqrt;
      pu.uTarget8Bit.value = target8Bit;

      renderer.setRenderTarget(targetRt);
      renderer.render(this.panoCompScene, this.orthoCam);
    }

    renderer.autoClear = prevAutoClear;
  }

  dispose() {
    if (VOLUMETRIC_SKY.active === this) VOLUMETRIC_SKY.active = null;
    this.smokeRt.dispose();
    this.smokeBlurRt.dispose();
    this.panoRt.dispose();
    this.quadGeo.dispose();
    this.skyMat.dispose();
    this.smokeMatHigh.dispose();
    this.smokeMatMid?.dispose();
    this.bakePanoMat?.dispose();
    this.blurMat.dispose();
    this.compMat.dispose();
    this.panoCompMat.dispose();
  }
}
