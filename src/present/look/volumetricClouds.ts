// Pixel-Quantized Volumetric Thunderclouds & Banded Dusk Sky Pass (WebGL1 / GLSL ES 1.00 compatible)
// Reusable across all 9 boss rooms:
//   - Pass 1 (Raymarch -> low-res cloudRt, NearestFilter): 3D cumulonimbus + undulating stratus cloud sea,
//     flat sharp cloud base with hanging mammatus bulges, sculpted cauliflower anvil peaks with deep crevices,
//     organic fire craters, true fly-through cloud punch, internal lightning scattering, 12-fps fire underlight,
//     and crisp 5-step pixel-art palette with narrow 4x4 Bayer transition seams (solid clean color cores!).
//   - Pass 2a (Banded Dusk Sky -> world rt, depthTest=true at z=0.99999): narrow rose-gold horizon + 5 deep indigo sky bands + quiet stars.
//   - Pass 2b (Composite cloudRt -> world rt, NearestFilter, premultiplied alpha preserving rt.a for silhouette outlines).
//   - Quality tiers:
//       * ultra / high: 1/2 res (640x360 at 720p, 1 cloud px = 2x2 screen px), 48 raymarch steps, 3 directional shadow taps.
//       * mid:          1/4 res (320x180 at 720p), 24 raymarch steps, 2 shadow taps.
//       * low / no WEBGL_depth_texture: volumetric raymarch disabled (0 ms), crisp banded sky still runs, pixel cloud cards take over.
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
  /** World Y of the flat thundercloud base (moves down during ascent / cloud punch!) */
  cloudY: number;
  /** 0 = Phase 1 / Ascent / Cloud-Punch storm deck; 1 = Hero Hold cloud sea + giant thunderheads + crater; 2 = Phase 2 top-down receding cloud sea */
  mode: number;
  /** 0..1 intensity of fly-through cloud punch corridor around terrace + camera */
  punchAmt: number;
  /** 0..1 upper twilight rose-gold light breaking through the thinning cloud top right before exit */
  breakout: number;
  /** 0..1 warm fire-sea underlight strength */
  fireGlow: number;
  /** 0..1 dusk rose-gold rim light strength on upper cloud tops (strongest after punching through!) */
  duskRim: number;
  /** 0..1 cloud-sea density / visibility (fades cleanly to 0 during post-boss descent!) */
  opacity: number;
  /** Horizontal drift speed (m/s, stepped at 12 fps) */
  driftSpeed: number;
  /** World Y of the burning fire sea below (for accurate vertical falloff of warm underlight) */
  fireSeaY: number;
  /** Sky palette blend: 0 = Phase 1 stormy dusk, 1 = Cloud interior, 2 = Hero Hold / Phase 2 crisp twilight indigo + narrow rose-gold horizon */
  skyMood: number;
  /** Show quiet pixel stars in upper night sky (0..1) */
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

const FULL_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Sky backdrop placed at far clip plane (z = 0.99999) so hardware depthTest clips cleanly against every 3D voxel silhouette!
const SKY_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.99999, 1.0);
}
`;

// Shared WebGL1-safe 4x4 Bayer ordered dither matrix (0..15 / 16)
const BAYER4_GLSL = `
float bayer4(vec2 p) {
  vec2 c = mod(floor(p), 4.0);
  float x = c.x;
  float y = c.y;
  float v = 0.0;
  if (y < 0.5) {
    v = x < 0.5 ? 0.0 : x < 1.5 ? 8.0 : x < 2.5 ? 2.0 : 10.0;
  } else if (y < 1.5) {
    v = x < 0.5 ? 12.0 : x < 1.5 ? 4.0 : x < 2.5 ? 14.0 : 6.0;
  } else if (y < 2.5) {
    v = x < 0.5 ? 3.0 : x < 1.5 ? 11.0 : x < 2.5 ? 1.0 : 9.0;
  } else {
    v = x < 0.5 ? 15.0 : x < 1.5 ? 7.0 : x < 2.5 ? 13.0 : 5.0;
  }
  return (v + 0.5) / 16.0;
}
`;

// Crisp pixel-art banded dusk sky: narrow rose-gold horizon + 5 deep stepped indigo twilight bands + quiet stars.
// Uses clean solid bands with tight 4x4 Bayer transition seams (zero toothed zipper line at any FOV!).
const SKY_FS = `
precision highp float;
uniform vec2 uRes;
uniform vec3 uCamRight, uCamUp, uCamFwd;
uniform float uTanHalfFov, uAspect, uShiftY, uSkyMood, uStars, uTime, uPxStep, uBreakout;
varying vec2 vUv;

${BAYER4_GLSL}

float h2(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}

void main() {
  vec2 pxCell = floor(gl_FragCoord.xy / max(1.0, uPxStep));
  vec2 snapUv = ((pxCell + 0.5) * max(1.0, uPxStep)) / max(uRes, vec2(1.0));
  vec2 ndc = snapUv * 2.0 - 1.0;

  // Flat camera-horizontal elevation so every sky band stays strictly horizontal and level at any pitch/FOV
  float pitch = asin(clamp(uCamFwd.y, -1.0, 1.0));
  float yView = (ndc.y + uShiftY) * uTanHalfFov;
  float xView = ndc.x * uTanHalfFov * uAspect;
  float el = pitch + atan(yView);
  float az = atan(uCamFwd.x, -uCamFwd.z) + atan(xView);

  float b = bayer4(pxCell);

  // Calibrated in linear space for ACES + Dunhuang grade -> deep tranquil indigo night bands + narrow rose-gold horizon (#c98a6a)!
  vec3 cGround   = vec3(0.018, 0.014, 0.042); // deep warm indigo-umber below horizon
  vec3 cRoseGold = vec3(0.460, 0.145, 0.115); // narrow dusk rose-gold strip (#c98a6a post-ACES, NEVER flat yellow-orange!)
  vec3 cRoseDust = vec3(0.185, 0.075, 0.140); // twilight rose-mauve band
  vec3 cIndigo0  = vec3(0.056, 0.042, 0.148); // lower dusty indigo
  vec3 cIndigo1  = vec3(0.032, 0.025, 0.104); // mid twilight indigo
  vec3 cIndigo2  = vec3(0.018, 0.015, 0.068); // deep dusk indigo
  vec3 cIndigo3  = vec3(0.010, 0.009, 0.042); // high night indigo
  vec3 cZenith   = vec3(0.006, 0.006, 0.026); // zenith quiet night

  float cloudMix = 1.0 - min(1.0, abs(uSkyMood - 1.0));
  float holdMix = clamp(uSkyMood - 1.0, 0.0, 1.0);
  cRoseGold = mix(cRoseGold, vec3(0.075, 0.062, 0.165), cloudMix * 0.85);
  cRoseDust = mix(cRoseDust, vec3(0.055, 0.046, 0.132), cloudMix * 0.85);
  cIndigo0  = mix(cIndigo0,  vec3(0.048, 0.040, 0.122), cloudMix * 0.70);
  cIndigo1  = mix(cIndigo1,  vec3(0.036, 0.030, 0.095), cloudMix * 0.70);
  cRoseGold = mix(cRoseGold, vec3(0.540, 0.175, 0.125), holdMix * 0.45);

  float deg = el * 57.29578;
  // Tight Bayer seam between solid horizontal bands (crisp 2px pixel-art seam!)
  float d = deg + (b - 0.5) * 0.22;

  vec3 col = cGround;
  if (d < -2.6) {
    col = cGround;
  } else if (d < -0.4) {
    col = mix(cGround, cIndigo1, 0.55);
  } else if (d < 1.15) {
    col = cRoseGold;
  } else if (d < 2.25) {
    col = cRoseDust;
  } else if (d < 3.85) {
    col = cIndigo0;
  } else if (d < 6.10) {
    col = cIndigo1;
  } else if (d < 9.80) {
    col = cIndigo2;
  } else if (d < 16.00) {
    col = cIndigo3;
  } else {
    col = cZenith;
  }

  float azFocus = 0.86 + 0.14 * cos(az + 0.30);
  if (deg >= -0.4 && deg < 2.5) col *= azFocus;

  // Quiet sparse pixel stars in upper indigo night sky
  if (uStars > 0.05 && deg > 3.2 && cloudMix < 0.4) {
    vec2 sc = floor(vec2(az * 84.0, deg * 2.8));
    vec2 sf = fract(vec2(az * 84.0, deg * 2.8));
    if (sf.x < 0.32 && sf.y < 0.32) {
      float rnd = h2(sc);
      if (rnd > 0.985) {
        float pulse = 0.75 + 0.25 * sin(floor(uTime * 6.0) * 0.35 + rnd * 40.0);
        float altFade = smoothstep(3.2, 6.2, deg);
        vec3 sCol = rnd > 0.994 ? vec3(0.62, 0.60, 0.88) : vec3(0.32, 0.32, 0.56);
        col = mix(col, sCol * pulse, uStars * altFade * 0.85);
      }
    }
  }

  // During cloud-top breakout (t ~= 7.8-8.05s), twilight indigo-to-rose-gold sky + crisp slanted light shafts shine through the parting cloud cracks!
  if (uBreakout > 0.04) {
    float upGrad = clamp((ndc.y + 0.10) / 1.10, 0.0, 1.0);
    float bWave = sin((ndc.x * 3.0 - ndc.y * 1.10) * 5.2 + 0.35) * 0.5 + 0.5;
    float shaft = pow(bWave, 2.4) * smoothstep(0.05, 0.85, upGrad);
    vec3 skyBase = mix(vec3(0.082, 0.058, 0.178), vec3(0.380, 0.148, 0.142), smoothstep(0.08, 0.82, upGrad));
    vec3 rayCol = vec3(0.760, 0.340, 0.175);
    float qGlow = floor(clamp(upGrad * 0.45 + shaft * 0.72, 0.0, 1.0) * 6.0 + (b - 0.5) * 0.28) / 6.0;
    vec3 breakSky = mix(skyBase, rayCol, clamp(qGlow * 0.92, 0.0, 0.96));
    col = mix(col, breakSky, uBreakout * smoothstep(0.0, 0.52, upGrad) * 0.94);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

// Volumetric Pixel-Quantized Thundercloud Raymarcher (WebGL1 / GLSL ES 1.00)
const CLOUD_FS = `
precision highp float;

uniform sampler2D tDepth;
uniform vec2 uCloudRes;
uniform vec3 uCamPos, uCamRight, uCamUp, uCamFwd;
uniform float uTanHalfFov, uAspect, uShiftY, uNear, uFar;
uniform float uStepTime, uCloudY, uMode, uPunchAmt, uBreakout, uFireGlow, uDuskRim, uOpacity, uDriftSpeed, uFireSeaY;
uniform vec2 uPillarXZ;
uniform int uSteps;
uniform int uLightSteps;
uniform float uFirePulse;
uniform vec4 uBoltPos[4]; // xyz = world pos, w = radius
uniform vec4 uBoltPow[4]; // x = power (0..3)
uniform vec4 uSlashAB;    // xy = cloud-sea slash start XZ, zw = end XZ
uniform vec4 uSlashParam; // x = halfWidth, y = sweepProgress (0..1.2), z = openAmt (0..1), w = rimStrength (0..1)

varying vec2 vUv;

${BAYER4_GLSL}

// Narrow-seam Bayer quantization: floor(v * N + (b - 0.5) * w) with w ~= 0.30!
// ~70% of each tonal band is clean flat pixel-art color; only a narrow 2-3 cloud-px seam uses 4x4 Bayer between adjacent close tones.
float quantStep(float v, float maxIdx, float b, float w) {
  float x = clamp(v, 0.0, 1.0) * maxIdx + (b - 0.5) * w;
  return clamp(floor(x + 0.5), 0.0, maxIdx);
}

// Unified 13-level cool storm-indigo -> slate-blue -> muted grey-lavender -> cold electric violet-white palette (calibrated for ACES + Dunhuang!).
// Normal storm clouds occupy P0..P9 (10 closely-spaced levels, consecutive ratio <= 1.22x -> ZERO coarse dithering or bright-cream cliff jumps!).
// Lightning adds light BEFORE quantization to push smoothly into P10..P12 (cold electric violet-white #c9c4f0, NEVER blowing out to white!).
vec3 sampleCoolPalette(float idx) {
  if (idx < 0.5)  return vec3(0.011, 0.010, 0.038); // P0: deep storm indigo (#2a2f52)
  if (idx < 1.5)  return vec3(0.015, 0.014, 0.050); // P1: dark indigo shadow
  if (idx < 2.5)  return vec3(0.021, 0.020, 0.066); // P2: brooding indigo-slate
  if (idx < 3.5)  return vec3(0.028, 0.027, 0.086); // P3: shadow slate-violet
  if (idx < 4.5)  return vec3(0.038, 0.036, 0.112); // P4: mid-low slate-violet
  if (idx < 5.5)  return vec3(0.050, 0.048, 0.142); // P5: mid slate-violet (#474c78)
  if (idx < 6.5)  return vec3(0.065, 0.062, 0.176); // P6: lifted slate-blue billow
  if (idx < 7.5)  return vec3(0.082, 0.079, 0.214); // P7: soft lavender-slate bridge
  if (idx < 8.5)  return vec3(0.100, 0.097, 0.256); // P8: lit grey-lavender ridge
  if (idx < 9.5)  return vec3(0.120, 0.116, 0.300); // P9: bright grey-lavender crest (#7a7ea3, safely below Dunhuang cream jump!)
  if (idx < 10.5) return vec3(0.170, 0.152, 0.560); // P10: outer cold indigo-violet lightning scatter
  if (idx < 11.5) return vec3(0.295, 0.262, 1.040); // P11: mid cold electric violet-lavender
  return                 vec3(0.540, 0.485, 1.850); // P12: luminous cold violet-white lightning core (#c9c4f0 post-ACES, zero whiteout!)
}

// Matching warm fire-underlight palette (plum shadow -> dusty rose -> rich saturated amber-orange #d67638 -> molten amber #ea9c42)
vec3 sampleWarmPalette(float idx) {
  if (idx < 0.5) return vec3(0.042, 0.020, 0.052);
  if (idx < 1.5) return vec3(0.095, 0.036, 0.054);
  if (idx < 2.5) return vec3(0.185, 0.060, 0.048);
  if (idx < 3.5) return vec3(0.310, 0.096, 0.044);
  if (idx < 4.5) return vec3(0.460, 0.148, 0.044); // rich dusty amber
  if (idx < 5.5) return vec3(0.630, 0.212, 0.048); // saturated glowing amber (#d67c3c)
  if (idx < 6.5) return vec3(0.810, 0.295, 0.056); // deep molten fire-lit amber
  return                vec3(0.980, 0.380, 0.068); // warm crater-mouth amber (#ec9e46 post-ACES, rich not bleached yellow!)
}

float linDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / max(0.0001, uFar + uNear - z * (uFar - uNear));
}

// Fast pure-ALU 3D hash value noise (WebGL1 safe, zero 3D textures!)
float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);
  return mix(nxy0, nxy1, u.z);
}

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

// Cauliflower cumulonimbus 3-octave billowing FBM (rounded puffy domes + deep crisp valleys!)
float billowFbm(vec3 p) {
  float n0 = vnoise3(p);
  float n1 = vnoise3(p * 2.17 + vec3(13.7, 5.2, 19.1));
  float n2 = vnoise3(p * 4.41 + vec3(29.3, 17.8, 7.4));
  // Smooth rounded domes: push values toward plump billows separated by tight creases
  float b0 = 1.0 - abs(n0 * 2.0 - 1.0);
  float b1 = 1.0 - abs(n1 * 2.0 - 1.0);
  return n0 * 0.44 + b0 * 0.20 + n1 * 0.20 + b1 * 0.08 + n2 * 0.08;
}

// Sculpted puffy spherical dome lobe (building block of cauliflower cumulonimbus towers!)
float domeLobe(vec3 p, vec3 c, vec3 r) {
  vec3 q = (p - c) / r;
  return clamp(1.0 - dot(q, q), 0.0, 1.0);
}

// Fast 1-cell 3D cellular puffy cloud tuft generator (ZERO uniform fog, ZERO cell-edge clipping, organic cauliflower silhouette!)
// Returns vec2(density 0..1, localTopHeight 0..1)
vec2 evalPuffLayer(vec3 p, float cellSize, float fillChance, float puffR) {
  vec3 sc = p / cellSize;
  vec3 id = floor(sc);
  float rKeep = hash31(id);
  if (rKeep > fillChance) return vec2(0.0);
  vec3 f = fract(sc) - 0.5;
  vec3 off = (vec3(hash31(id + 17.3), hash31(id + 41.7), hash31(id + 83.1)) - 0.5) * 0.20;
  vec3 q = f - off;
  float sz = puffR * (0.82 + 0.30 * hash31(id + 59.1));
  vec3 rad = vec3(sz * 1.24, sz * 0.86, sz * 1.20);
  float dEll = length(q / rad);
  if (dEll > 1.32) return vec2(0.0);
  // 2-octave cauliflower bump breaks smooth egg shapes into fluffy painterly storm clouds!
  float nA = vnoise3(p * (2.6 / cellSize));
  float nB = vnoise3(p * (5.4 / cellSize) + vec3(11.3, 7.1, 19.7));
  float bump = (nA * 0.68 + nB * 0.32 - 0.5) * 0.62;
  float d = 1.0 - smoothstep(0.52, 1.05, dEll + bump);
  float hLoc = clamp((q.y / max(0.05, rad.y)) * 0.50 + 0.50 + (nA - 0.5) * 0.35, 0.0, 1.0);
  return vec2(d, hLoc);
}

// Multi-lobe cumulonimbus tower: flat cloud base + hanging mammatus + bulbous cauliflower turrets + broad anvil crown!
float evalCumulonimbus(vec3 p, vec2 center, float baseR, float baseY, float height, float anvilFlare) {
  float h = p.y - baseY;
  if (h < -9.0 || h > height + 10.0) return 0.0;
  vec2 d = p.xz - center;
  if (dot(d, d) > (baseR * 1.65) * (baseR * 1.65)) return 0.0;

  float hn = clamp(h / max(1.0, height), 0.0, 1.0);
  // Base deck + 3 ascending stacked cauliflower domes + flared flat-topped anvil!
  float core = domeLobe(p, vec3(center.x, baseY + height * 0.28, center.y), vec3(baseR * 0.95, height * 0.34, baseR * 0.88));
  float midL = domeLobe(p, vec3(center.x - baseR * 0.32, baseY + height * 0.56, center.y + baseR * 0.14), vec3(baseR * 0.62, height * 0.32, baseR * 0.58));
  float midR = domeLobe(p, vec3(center.x + baseR * 0.34, baseY + height * 0.52, center.y - baseR * 0.12), vec3(baseR * 0.58, height * 0.30, baseR * 0.55));
  float crown = domeLobe(p, vec3(center.x + baseR * 0.06, baseY + height * 0.80, center.y), vec3(baseR * (0.64 + anvilFlare), height * 0.24, baseR * (0.58 + anvilFlare * 0.7)));
  float anvil = domeLobe(p, vec3(center.x - baseR * 0.14, baseY + height * 0.90, center.y), vec3(baseR * (0.86 + anvilFlare), height * 0.14, baseR * (0.72 + anvilFlare * 0.6)));
  float env = max(max(core, max(midL, midR)), max(crown, anvil));
  if (env <= 0.01) return 0.0;

  // Flat sharp cloud base with hanging mammatus bulges underneath h = 0
  float mam = vnoise2(p.xz * 0.045 + center * 0.012) * 6.0;
  float botCut = smoothstep(-mam, 3.0, h);
  // Crisp flat anvil ceiling cut
  float topCut = 1.0 - smoothstep(height - 5.5, height + 2.5, h);
  return env * botCut * topCut;
}

// Shared Phase-2 billowing cloud-sea dome heightfield & ragged fire-rift distance (used in BOTH sampleCloud & sampleCloudFast for crisp 3D dome lighting!)
float p2SeaCrest(vec2 xz) {
  vec2 pf = xz + vec2(-uStepTime * 1.9, 0.0);
  float b0 = 1.0 - abs(vnoise2(pf * 0.088) * 2.0 - 1.0);
  float b1 = 1.0 - abs(vnoise2(pf * 0.175 + vec2(9.2, 4.7)) * 2.0 - 1.0);
  float b2 = vnoise2(pf * 0.044 + vec2(-3.1, 7.4));
  float dome = b0 * 0.54 + b1 * 0.28 + b2 * 0.18;
  return uCloudY - 2.6 + dome * 6.4;
}

float p2MinRift(vec3 p) {
  // Shear hole axis gently along the top-down combat viewing angle so the 45-deg sightline looks cleanly through to the live fire sea below!
  vec2 xz = p.xz + vec2(0.0, (p.y - uCloudY) * 0.95);
  vec2 pf = xz + vec2(-uStepTime * 0.45, 0.0);
  float w = (vnoise2(pf * 0.16) - 0.5) * 0.36;
  // 3-4 ragged fire-sea rifts positioned right inside the Phase-2 top-down combat sightline (N-W, N-E, West & East flanks!)
  float r1 = length((xz - vec2(-9.2, -22.0)) / vec2(5.2, 4.4)) + w;
  float r2 = length((xz - vec2(10.6, -22.5)) / vec2(5.6, 4.6)) + w;
  float r3 = length((xz - vec2(-21.2, -4.5)) / vec2(4.4, 5.4)) + w;
  float r4 = length((xz - vec2( 21.5, -5.0)) / vec2(4.4, 5.4)) + w;
  return min(min(r1, r2), min(r3, r4));
}

// Lightweight Hero-Hold cloud-sea blade trench evaluator (pure ALU, zero extra 2D/3D noise -> <3s FXC compile!).
// Returns vec4(cutAmt 0..1, ridgeLift 0..1, litEdge 0..1, alongT 0..1) along segment uSlashAB (A -> B).
vec4 evalCloudSlash(vec2 xz) {
  if (uSlashParam.z <= 0.005 || uSlashParam.x <= 0.1) return vec4(0.0);
  vec2 a = uSlashAB.xy;
  vec2 b = uSlashAB.zw;
  vec2 ab = b - a;
  float len2 = max(1.0, dot(ab, ab));
  float lenAB = sqrt(len2);
  vec2 ap = xz - a;
  float rawT = dot(ap, ab) / len2;
  if (rawT < -0.05 || rawT > 1.05) return vec4(0.0);
  float alongT = clamp(rawT, 0.0, 1.0);
  vec2 dir = ab / lenAB;
  // Normal pointing toward the north/far-left sunlit wall (facing upper-left dusk key & camera!)
  vec2 nrm = vec2(dir.y, -dir.x);
  vec2 closest = a + ab * alongT;
  vec2 diff = xz - closest;
  // Organic wavy cloud-edge wobble using cheap harmonics (no 3D/2D noise duplication -> fast compile!)
  float wobble = sin(alongT * 19.0 + 0.7) * 1.6 + sin(alongT * 41.0 - 1.2) * 0.75;
  float signedD = dot(diff, nrm) + wobble;
  float perpD = abs(signedD);

  // Rip open progressively from near A -> far B following the blade sweep!
  float front = smoothstep(alongT - 0.08, alongT + 0.03, uSlashParam.y);
  // Natural tapered ends at both tips of the cloud trench
  float endTaper = smoothstep(-0.02, 0.10, rawT) * (1.0 - smoothstep(0.90, 1.02, rawT));
  float localOpen = uSlashParam.z * front * endTaper;
  if (localOpen <= 0.005) return vec4(0.0);

  float hw = uSlashParam.x * (0.45 + 0.55 * localOpen) * (0.58 + 0.42 * sin(alongT * 3.14159));
  // Smooth continuous carved trench floor (clean lower surface, zero raymarch slicing bands!)
  float cutAmt = (1.0 - smoothstep(hw * 0.48, hw * 1.08, perpD)) * localOpen;
  // Continuous undulating ploughed cloud ridges on BOTH flanks of the trench (never isolated domes!)
  float ridgeWave = 0.80 + 0.20 * sin(alongT * 27.0 + signedD * 0.12);
  float ridgePeak = smoothstep(hw * 0.78, hw * 1.25, perpD) * (1.0 - smoothstep(hw * 1.38, hw * 2.50, perpD));
  float ridgeLift = ridgePeak * ridgeWave * localOpen;
  // Narrow crisp sunlit edge strictly on the far/light-facing crest lip (signedD > 0)
  float litWall = smoothstep(hw * 0.55, hw * 1.05, signedD) * (1.0 - smoothstep(hw * 1.18, hw * 1.62, signedD));
  float litEdge = litWall * localOpen * uSlashParam.w;
  return vec4(cutAmt, ridgeLift, litEdge, alongT);
}

// Returns vec4(density, normalizedHeight 0..1, slashDeep 0..1, slashRim 0..1)
vec4 sampleCloud(vec3 p) {
  vec3 pd = p + vec3(-uStepTime * uDriftSpeed, 0.0, 0.0);

  // ------------------------------------------------------------------ MODE 2: Phase 2 Combat Flowing Cloud Sea Tops + Ragged Fire Rifts!
  if (uMode > 1.5) {
    float seaTop = uCloudY + 4.4;
    float seaBot = uCloudY - 6.2;
    if (p.y > seaTop + 1.5 || p.y < seaBot - 1.5) return vec4(0.0);

    vec2 relP = p.xz - uPillarXZ;
    // Hug right up beneath the sheared stone cliff rim (zero flat empty blue moat!)
    float terraceClear = smoothstep(14.3, 16.5, max(abs(relP.x), abs(relP.y + 0.5)));
    if (terraceClear <= 0.01) return vec4(0.0);

    float minRift = p2MinRift(p);
    float holeMask = smoothstep(0.84, 1.12, minRift);
    if (holeMask <= 0.01) return vec4(0.0);

    float crest = p2SeaCrest(p.xz);
    // Subtle raised billow lip right around each fire-hole rim
    float rimLip = smoothstep(0.84, 1.12, minRift) * (1.0 - smoothstep(1.12, 1.55, minRift)) * 1.1;
    crest += rimLip;

    float hNorm = clamp((p.y - seaBot) / max(1.0, crest - seaBot), 0.0, 1.0);
    float vert = smoothstep(seaBot, seaBot + 2.2, p.y) * (1.0 - smoothstep(crest - 1.5, crest + 0.45, p.y));
    if (vert <= 0.01) return vec4(0.0);

    vec3 pFlow = p + vec3(-uStepTime * (1.5 + 1.2 * hNorm), 0.0, 0.0);
    float n = billowFbm(pFlow * vec3(0.075, 0.14, 0.075));
    float dens = vert * terraceClear * holeMask * smoothstep(0.22, 0.54, n + 0.16);
    return vec4(clamp(dens * 1.65, 0.0, 1.0), hNorm, 0.0, 0.0);
  }

  // ------------------------------------------------------------------ MODE 1: Hero Hold (Lowered Cloud Sea -> Long 35-40m Exposed Rock Pillar + Pushed-Up Collar Wave + Lower-Right Fire Crater + Colossal Thunderheads!)
  if (uMode > 0.5) {
    float seaY = uCloudY; // ~ -52m so ~36-40m of sculpted rock pillar rises dramatically out of the cloud sea!
    float dens = 0.0;
    float hOut = 0.5;
    float sDeepOut = 0.0;
    float sRimOut = 0.0;

    // A) Rich Undulating Stratus Cloud Sea + Sculpted Pushed-Up Collar Wave Ring + Deep Funnel Cloud Crater Wall!
    if (p.y < seaY + 28.0 && p.y > seaY - 27.0) {
      float wave = vnoise2(pd.xz * 0.018) * 11.5 + vnoise2(pd.xz * 0.048 + vec2(7.3, 11.1)) * 5.8;
      // Gently lower foreground swell well south of the pillar without exposing the pillar foot!
      vec2 fgRel = (p.xz - vec2(8.0, 84.0)) / vec2(44.0, 52.0);
      float fgDip = exp(-dot(fgRel, fgRel)) * 3.2;

      // Pushed-up ring of billowing cloud waves hugging & burying the rock pillar foot ALL around (ZERO gap, ZERO floating tip!)
      float pillarR = length(p.xz - uPillarXZ);
      float collarRing = smoothstep(5.5, 11.2, pillarR) * (1.0 - smoothstep(16.0, 32.0, pillarR));
      // Tall curling cloud waves on flanks (+10..+14m) AND substantial front-wrapping collar (+6..+9m) burying the pillar shaft cleanly!
      float collarFlank = 0.58 + 0.42 * smoothstep(18.0, -8.0, p.z - uPillarXZ.y);
      float collarNoise = vnoise2(pd.xz * 0.095 + vec2(2.3, -4.1));
      float collarWave = collarRing * (5.5 + 8.5 * collarFlank + 4.0 * collarNoise);

      // Giant ragged lower-right cloud-sea crater with THICK terraced 3D inner cloud wall & WIDE open fire-sea pit!
      float nWarp = billowFbm(pd * 0.028);
      vec4 sl = evalCloudSlash(p.xz);
      // Carve a smooth, continuous lower surface for the trench (lowering seaTop by 11.5m -> ZERO slicing bands!) and raise continuous flanking wave ridges (+6.8m)
      float baseSeaTop = seaY + 3.0 + wave - fgDip + collarWave + sl.y * 6.8 - sl.x * 11.5;
      float craterDepthT = clamp((baseSeaTop - p.y) / 20.0, 0.0, 1.0);
      // Positioned cleanly in the lower-right third (z = -6) with gentle funnel taper (1.12 -> 0.88) & floor strictly above fire sea (-74m)!
      vec2 craterCenter = vec2(74.0, -6.0 + craterDepthT * 6.0);
      float taper = 1.12 - 0.22 * craterDepthT;
      vec2 craterRel = (p.xz - craterCenter) / (vec2(62.0, 56.0) * taper);
      float craterDist = length(craterRel) + (nWarp - 0.5) * 0.36;
      float craterMask = smoothstep(0.84, 1.08, craterDist);
      // Raised rim lip around crater mouth + thick terraced cloud wall down to seaY - 20m (-72m, strictly above -74m fire sea!)
      float rimBump = smoothstep(0.84, 1.08, craterDist) * (1.0 - smoothstep(1.08, 1.52, craterDist));
      float wallZone = smoothstep(0.80, 1.04, craterDist) * (1.0 - smoothstep(1.22, 1.72, craterDist));

      float seaTop = baseSeaTop + rimBump * 4.5;
      float seaBot = seaY - 14.0 - wallZone * 6.0 - sl.x * 3.0;
      float hN = clamp((p.y - seaBot) / max(1.0, seaTop - seaBot), 0.0, 1.0);
      float vert = smoothstep(seaBot, seaBot + 3.5, p.y) * (1.0 - smoothstep(seaTop - 3.6, seaTop + 1.0, p.y));

      // Tight collar cutout matching the actual buried rock shaft (~8m radius) so the cloud wave presses directly against the stone!
      float pillarMask = smoothstep(5.5, 9.2, pillarR);

      float seaNoise = billowFbm(pd * vec3(0.032, 0.072, 0.032));
      float dSea = vert * pillarMask * craterMask * smoothstep(0.28 - rimBump * 0.12 - wallZone * 0.10 - collarRing * 0.14 - sl.y * 0.16 - sl.x * 0.18, 0.56, seaNoise + rimBump * 0.18 + wallZone * 0.16 + collarRing * 0.24 + sl.y * 0.22 + sl.x * 0.26);
      dens = max(dens, dSea * 1.56);
      hOut = mix(hN, hN * 0.25, sl.x * 0.85);
      sDeepOut = sl.x;
      // Thin crisp edge strictly at the very top of the sunlit ploughed cloud crest!
      sRimOut = sl.z * smoothstep(0.72, 0.96, hN);
    }

    // B) Colossal Sculpted Cumulonimbus Thunderhead Mountains (summit heights preserved at y=+52m above lowered seaY = -52m!):
    //    - Right colossal main tower preserved intact!
    //    - Far back-left 2 smaller distant cloud peaks + far distant cloud ridge line for epic thunderstorm depth!
    if (p.y > seaY - 4.0 && p.y < 72.0) {
      // Upper-right colossal cumulonimbus peak (same heroic skyline height!)
      float tMainR  = evalCumulonimbus(pd, vec2(126.0, -118.0), 56.0, seaY + 2.0, 102.0, 0.36);
      float tFlankR = evalCumulonimbus(pd, vec2(194.0,  -88.0), 50.0, seaY + 2.0,  88.0, 0.28);
      float tMidR   = evalCumulonimbus(pd, vec2( 78.0, -158.0), 42.0, seaY + 4.0,  66.0, 0.20);
      // Lower NW & far-W storm shoulder
      float tLeft1  = evalCumulonimbus(pd, vec2(-156.0, -152.0), 44.0, seaY + 2.0, 60.0, 0.18);
      float tFarW   = evalCumulonimbus(pd, vec2(-208.0, -114.0), 46.0, seaY + 2.0, 60.0, 0.18);
      // Far back-left smaller distant thunderhead mountains (paler & cooler by distance -> huge sense of scale!)
      float tFarL1  = evalCumulonimbus(pd, vec2(-96.0, -214.0), 34.0, seaY + 6.0, 80.0, 0.28);
      float tFarL2  = evalCumulonimbus(pd, vec2( -8.0, -236.0), 30.0, seaY + 8.0, 70.0, 0.22);
      // Low distant horizon cloud line linking the gaps between cloud towers beneath the rose-gold sky strip!
      float farLine = 0.0;
      if (pd.z < -185.0 && pd.z > -270.0 && p.y > seaY - 2.0 && p.y < seaY + 54.0) {
        float flW = vnoise2(pd.xz * 0.025 + vec2(4.2, -1.7));
        float flTop = seaY + 34.0 + flW * 16.0;
        farLine = smoothstep(-185.0, -210.0, pd.z) * (1.0 - smoothstep(-250.0, -270.0, pd.z))
          * smoothstep(seaY - 2.0, seaY + 4.0, p.y) * (1.0 - smoothstep(flTop - 5.0, flTop + 2.0, p.y)) * 0.72;
      }
      // Upper-left high thunder anvil lip from which Hero Hold lightning strikes Shi Lei's staff!
      float tAnvilL = evalCumulonimbus(pd, vec2(-46.0, -68.0), 34.0, 32.0, 26.0, 0.38);

      float env = max(max(max(tMainR, tFlankR), max(tMidR, tAnvilL)), max(max(tLeft1, tFarW), max(max(tFarL1, tFarL2), farLine)));
      if (env > 0.04) {
        // High-relief 3D cauliflower bump carving + deep vertical shadow clefts!
        float detail = billowFbm(pd * vec3(0.046, 0.054, 0.046));
        float fine = vnoise3(pd * vec3(0.11, 0.13, 0.11));
        float sculpt = detail * 0.78 + fine * 0.22;
        float carved = smoothstep(0.36, 0.64, env * 0.66 + sculpt * 0.62);
        float dPeak = carved * 1.48;
        if (dPeak > dens) {
          dens = dPeak;
          hOut = clamp((p.y - (seaY + 2.0)) / 98.0, 0.0, 1.0);
          sDeepOut = 0.0;
          sRimOut = 0.0;
        }
      }
    }

    return vec4(clamp(dens, 0.0, 1.0), hOut, sDeepOut, sRimOut);
  }

  // ------------------------------------------------------------------ MODE 0: Phase 1 Looming Thundercloud Wall -> Hanging Billowing Pouches -> Multi-Depth Cloud Punch -> Twilight Breakout!
  float h = p.y - uCloudY;
  float dens = 0.0;
  float hN = 0.35;
  float n3 = 0.5;

  vec3 camToP = p - uCamPos;
  float tRay = length(camToP);
  vec3 rayUnit = camToP / max(0.001, tRay);
  float ndcYEst = dot(rayUnit, uCamUp) / max(0.05, uTanHalfFov) - uShiftY;
  float viewUp = clamp((ndcYEst + 0.32) / 1.32, 0.0, 1.0);

  // Fade out the Phase-1 overhanging cloud deck cleanly once deep inside Cloud Punch so it NEVER wraps around the camera lens!
  float deckKeep = (1.0 - smoothstep(0.42, 0.90, uPunchAmt)) * (1.0 - uBreakout * smoothstep(0.15, 0.80, viewUp));
  if (deckKeep > 0.01 && h >= -42.0 && h <= 76.0 && tRay > 36.0) {
    // Bold sculpted hanging mammatus/cumulus pouches (distinct rounded lobes with dark crevices between them -> clear fire-lit ceiling canopy!)
    float pouchMacro = billowFbm(vec3(pd.x * 0.017, 0.35, pd.z * 0.017));
    float pouchMed = vnoise2(pd.xz * 0.044 + vec2(4.7, -2.9));
    float pouchLobes = 1.0 - abs(vnoise2(pd.xz * 0.030 + vec2(-2.1, 6.4)) * 2.0 - 1.0);
    float approachK = smoothstep(38.0, 14.0, uCloudY);
    // Dedicated hanging cloud pouch slightly left-center over the terrace + sculpted flanking lobes so the terrace visibly plunges into a fire-lit billowing canopy!
    vec2 tpRel = (p.xz - vec2(-4.0, 2.0)) / vec2(25.0, 22.0);
    float centerPouch = exp(-dot(tpRel, tpRel)) * 24.0 * approachK;
    vec2 lpRel = (p.xz - vec2(-58.0, -4.0)) / vec2(28.0, 26.0);
    vec2 rpRel = (p.xz - vec2( 58.0, -2.0)) / vec2(30.0, 26.0);
    vec2 farLRel = (p.xz - vec2(-108.0, -14.0)) / vec2(32.0, 28.0);
    vec2 farRRel = (p.xz - vec2( 108.0, -10.0)) / vec2(32.0, 28.0);
    float flankPouches = (exp(-dot(lpRel, lpRel)) * 24.0 + exp(-dot(rpRel, rpRel)) * 26.0 + exp(-dot(farLRel, farLRel)) * 22.0 + exp(-dot(farRRel, farRRel)) * 22.0) * approachK;
    float mam = 4.0 + pouchLobes * (10.0 + 18.0 * approachK) + pouchMacro * (7.0 + 14.0 * approachK) + pouchMed * (3.0 + 5.0 * approachK) + centerPouch + flankPouches;
    float botCut = smoothstep(-mam, 3.0, h);

    // Monumental sculpted cumulonimbus wall directly behind the ruined temple (Omen & Liftoff framing!)
    float tW1 = evalCumulonimbus(pd, vec2(-98.0, -126.0), 46.0, uCloudY - 4.0, 56.0, 0.30);
    float tW2 = evalCumulonimbus(pd, vec2(-18.0, -140.0), 54.0, uCloudY - 4.0, 66.0, 0.36);
    float tW3 = evalCumulonimbus(pd, vec2( 62.0, -132.0), 50.0, uCloudY - 4.0, 60.0, 0.32);
    float tW4 = evalCumulonimbus(pd, vec2(138.0, -120.0), 46.0, uCloudY - 4.0, 54.0, 0.26);
    float tNearL = evalCumulonimbus(pd, vec2(-68.0, -56.0), 36.0, uCloudY, 36.0, 0.24);
    float tNearR = evalCumulonimbus(pd, vec2( 72.0, -52.0), 36.0, uCloudY, 36.0, 0.24);
    float wallEnv = max(max(tW1, tW2), max(max(tW3, tW4), max(tNearL, tNearR)));

    // Sculpted overhanging storm canopy (keep foreground clear of the camera during entry so we clearly see the terrace poking into the fire-lit cloud ceiling!)
    float nearClearMin = mix(96.0, 36.0, smoothstep(0.20, 0.55, uPunchAmt));
    float farFromCam = smoothstep(nearClearMin, nearClearMin + 34.0, tRay);
    float deckLobe = smoothstep(0.24, 0.66, pouchLobes * 0.45 + pouchMacro * 0.42 + pouchMed * 0.20 + (centerPouch + flankPouches) * 0.025);
    float deckThick = 18.0 + 22.0 * pouchMacro;
    float deckEnv = botCut * (1.0 - smoothstep(deckThick - 4.0, deckThick + 4.0, h)) * deckLobe * farFromCam;

    float macroEnv = max(wallEnv * (1.0 - uPunchAmt * 0.88), deckEnv) * deckKeep;
    if (macroEnv > 0.04) {
      n3 = billowFbm(pd * vec3(0.038, 0.046, 0.038));
      dens = smoothstep(0.34, 0.62, macroEnv * 0.68 + n3 * 0.58) * botCut;
      hN = clamp((h + mam * 0.85) / max(18.0, wallEnv > deckEnv ? 58.0 : 34.0), 0.0, 1.0);
    }
  }

  // During Cloud Punch-Through (uPunchAmt > 0):
  // THREE discrete, unmistakable cellular 3D puffy cloud layers rushing downward at 12 fps (ZERO uniform fog soup!):
  //   1) Near-lens BIG & FAST discrete cloud tufts (t = 32..96m, 78 m/s rush — clear air between puffs, some graze across pillar/terrace!)
  //   2) Midground medium-speed cloud puffs (t = 88..172m, 44 m/s rush — puffy clusters streaming around the dark silhouette!)
  //   3) Deep storm backdrop BEHIND the terrace (sculpted billowing cauliflower cloud domes that upper-left lightning ignites from inside!)
  if (uPunchAmt > 0.01) {
    vec3 targetPt = vec3(uPillarXZ.x, -4.0, uPillarXZ.y);
    vec3 toT = targetPt - uCamPos;
    float segLen = length(toT);
    vec3 segDir = toT / max(1.0, segLen);
    float proj = dot(camToP, segDir);
    vec3 perpV = camToP - segDir * clamp(proj, 0.0, segLen);
    float perpR = length(vec2(perpV.x * 0.72, perpV.y * 0.90));

    // Breakout opens ragged billowing cloud-dome gaps cleanly from the TOP of the frame downward!
    float breakOpenTop = uBreakout * smoothstep(0.24, 0.88, viewUp);

    // Layer 1: Near-camera BIG & FAST isolated puffy cloud tufts (t = 34..94m, rush speed 78 m/s)
    // Pure cellular puffs -> 100% clear air between puffs, NEVER blocks background lightning or terrace silhouette!
    float dNear = 0.0;
    float hNear = 0.75;
    if (tRay > 30.0 && tRay < 98.0) {
      vec3 pNear = p + vec3(-uStepTime * 3.5, uStepTime * 78.0, 0.0);
      float nearZone = smoothstep(30.0, 44.0, tRay) * (1.0 - smoothstep(74.0, 98.0, tRay));
      // Keep ~46% fill on flanks and slightly sparser right on top of terrace so passing puffs graze across it without burying it!
      float fillN = (perpR < 16.0 ? 0.24 : 0.48) * (1.0 - breakOpenTop * 0.65);
      vec2 pfN = evalPuffLayer(pNear, 34.0, fillN, 0.30);
      dNear = pfN.x * nearZone * smoothstep(0.18, 0.68, uPunchAmt);
      hNear = clamp(0.48 + pfN.y * 0.52, 0.38, 1.0);
    }

    // Layer 2: Midground medium-scale, medium-speed rushing cloud tufts (t = 90..172m, rush speed 44 m/s)
    float dMid = 0.0;
    float hMid = 0.55;
    if (tRay > 86.0 && tRay < 176.0) {
      vec3 pMid = p + vec3(-uStepTime * 2.0, uStepTime * 44.0, 0.0);
      float midZone = smoothstep(86.0, 108.0, tRay) * (1.0 - smoothstep(150.0, 176.0, tRay));
      // Keep a cleaner window directly around terrace & upper-left lightning path while surrounding flanks teem with rushing puffs!
      float fillM = (perpR < 24.0 ? 0.18 : 0.64) * (1.0 - breakOpenTop * 0.68);
      vec2 pfM = evalPuffLayer(pMid, 42.0, fillM, 0.32);
      dMid = pfM.x * midZone * smoothstep(0.16, 0.64, uPunchAmt);
      hMid = clamp(0.28 + pfM.y * 0.62, 0.22, 0.90);
    }

    // Layer 3: Deep sculpted storm backdrop BEHIND the terrace (proj > segLen + 4m, slow rush 16 m/s)
    // Delayed until uPunchAmt > 0.54 so 7.1s Entering frame still reveals glowing fire-sea gaps between hanging pouches!
    float dBack = 0.0;
    float hBack = 0.18;
    float backGate = smoothstep(0.52, 0.88, uPunchAmt);
    if (backGate > 0.01 && proj > segLen + 2.0) {
      vec3 pBack = p + vec3(-uStepTime * 1.0, uStepTime * 16.0, 0.0);
      float backZone = smoothstep(segLen + 2.0, segLen + 20.0, proj);
      // Giant overlapping storm domes in the deep cloud wall behind the terrace
      float fillB = 0.88 * (1.0 - breakOpenTop * 0.82);
      vec2 pfB1 = evalPuffLayer(pBack, 64.0, fillB, 0.34);
      vec2 pfB2 = evalPuffLayer(pBack + vec3(32.0, 26.0, 28.0), 58.0, fillB * 0.92, 0.33);
      float domeD = max(pfB1.x, pfB2.x);
      float domeH = pfB1.x >= pfB2.x ? pfB1.y : pfB2.y;
      // Continuous dark storm veil behind gaps during 7.3-7.7s (swallows distant fire-sea horizon cleanly);
      // parts cleanly from the top during 7.9s breakout so REAL open sky cracks appear between sculpted puffy cloud domes!
      float veilCut = uBreakout > 0.05 ? (1.0 - smoothstep(0.16, 0.56, viewUp + (vnoise2(pBack.xy * 0.018) - 0.5) * 0.35)) : 1.0;
      float baseVeil = 0.42 * veilCut * (1.0 - uBreakout * 0.45);
      dBack = backZone * max(domeD, baseVeil) * backGate;
      hBack = domeD > 0.15 ? clamp(0.10 + domeH * 0.48, 0.05, 0.60) : 0.04;
    }

    float punchDens = max(max(dNear * 1.28, dMid * 1.18), dBack * 1.25);
    float punchH = (dNear >= dMid && dNear >= dBack) ? hNear : (dMid >= dBack ? hMid : hBack);

    if (punchDens > dens) {
      dens = punchDens;
      hN = punchH;
    }
  }

  return vec4(clamp(dens * 1.42, 0.0, 1.0), hN, 0.0, 0.0);
}

// Ultra-lightweight density tap for directional shadow & internal-lightning absorption (keeps FXC HLSL compile < 3s!)
float sampleCloudFast(vec3 p) {
  vec3 pd = p + vec3(-uStepTime * uDriftSpeed, 0.0, 0.0);
  if (uMode > 1.5) {
    float seaTop = uCloudY + 4.4;
    float seaBot = uCloudY - 6.2;
    if (p.y > seaTop + 1.2 || p.y < seaBot - 1.0) return 0.0;
    float crest = p2SeaCrest(p.xz);
    float holeMask = smoothstep(0.84, 1.12, p2MinRift(p));
    return smoothstep(seaBot, seaBot + 2.0, p.y) * (1.0 - smoothstep(crest - 1.4, crest + 0.4, p.y)) * holeMask * 0.92;
  }
  if (uMode > 0.5) {
    float seaY = uCloudY;
    float d = 0.0;
    if (p.y < seaY + 20.0 && p.y > seaY - 14.0) {
      d = smoothstep(seaY - 13.0, seaY - 9.0, p.y) * (1.0 - smoothstep(seaY + 4.0, seaY + 18.0, p.y)) * 0.62;
    }
    if (p.y > seaY - 4.0 && p.y < 72.0) {
      float tMainR  = evalCumulonimbus(pd, vec2(126.0, -118.0), 56.0, seaY + 2.0, 102.0, 0.36);
      float tFlankR = evalCumulonimbus(pd, vec2(194.0,  -88.0), 50.0, seaY + 2.0,  88.0, 0.28);
      float tMidR   = evalCumulonimbus(pd, vec2( 78.0, -158.0), 42.0, seaY + 4.0,  66.0, 0.20);
      float tLeft1  = evalCumulonimbus(pd, vec2(-156.0, -152.0), 44.0, seaY + 2.0, 60.0, 0.18);
      float tFarL1  = evalCumulonimbus(pd, vec2(-96.0, -214.0), 34.0, seaY + 6.0,  80.0, 0.28);
      float tFarL2  = evalCumulonimbus(pd, vec2( -8.0, -236.0), 30.0, seaY + 8.0,  70.0, 0.22);
      float tAnvilL = evalCumulonimbus(pd, vec2(-46.0, -68.0), 34.0, 32.0, 26.0, 0.38);
      float env = max(max(max(tMainR, tFlankR), max(tMidR, tAnvilL)), max(tLeft1, max(tFarL1, tFarL2)));
      if (env > 0.04) {
        float n = vnoise3(pd * vec3(0.052, 0.060, 0.052));
        d = max(d, smoothstep(0.32, 0.68, env * 0.70 + n * 0.52));
      }
    }
    return d;
  }
  if (uPunchAmt > 0.25) {
    // Lightweight billowing shadow/absorption inside cloud punch so rushing tufts & internal lightning sculpt real 3D domes!
    vec3 pFast = p + vec3(-uStepTime * 1.4, uStepTime * 28.0, 0.0);
    return smoothstep(0.34, 0.72, vnoise3(pFast * vec3(0.024, 0.022, 0.024))) * uPunchAmt * 0.85;
  }
  float h = p.y - uCloudY;
  if (h < -28.0 || h > 74.0) return 0.0;
  float botCut = smoothstep(-16.0, 3.0, h);
  float tW2 = evalCumulonimbus(pd, vec2(-18.0, -140.0), 54.0, uCloudY - 4.0, 66.0, 0.36);
  float tW3 = evalCumulonimbus(pd, vec2( 62.0, -132.0), 50.0, uCloudY - 4.0, 60.0, 0.32);
  float tW1 = evalCumulonimbus(pd, vec2(-98.0, -126.0), 46.0, uCloudY - 4.0, 56.0, 0.30);
  float deck = botCut * (1.0 - smoothstep(14.0, 26.0, h)) * 0.58;
  float env = max(max(tW1, max(tW2, tW3)), deck);
  if (env <= 0.04) return 0.0;
  float n = vnoise3(pd * vec3(0.048, 0.056, 0.048));
  return smoothstep(0.32, 0.68, env * 0.68 + n * 0.52) * botCut;
}

void main() {
  if (uOpacity <= 0.01) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 rayDir = normalize(uCamFwd + uCamRight * (ndc.x * uTanHalfFov * uAspect) + uCamUp * ((ndc.y + uShiftY) * uTanHalfFov));

  // Sample scene depth with min-cross guard so behind-pillar clouds NEVER bleed over foreground voxel silhouettes!
  vec2 texel = 1.0 / max(uCloudRes, vec2(1.0));
  float dC = linDepth(texture2D(tDepth, vUv).r);
  float dL = linDepth(texture2D(tDepth, clamp(vUv - vec2(texel.x * 0.45, 0.0), vec2(0.0), vec2(1.0))).r);
  float dR = linDepth(texture2D(tDepth, clamp(vUv + vec2(texel.x * 0.45, 0.0), vec2(0.0), vec2(1.0))).r);
  float dU = linDepth(texture2D(tDepth, clamp(vUv + vec2(0.0, texel.y * 0.45), vec2(0.0), vec2(1.0))).r);
  float dD = linDepth(texture2D(tDepth, clamp(vUv - vec2(0.0, texel.y * 0.45), vec2(0.0), vec2(1.0))).r);
  float dMin = min(dC, min(min(dL, dR), min(dU, dD)));
  float viewCos = max(0.05, dot(rayDir, uCamFwd));
  float sceneDist = (dMin >= uFar * 0.94 ? 650.0 : dMin) / viewCos;

  // Vertical slab AABB intersection to focus all march steps inside the active cloud altitude band!
  float yMin0 = uPunchAmt > 0.01 ? min(uCloudY - 42.0, uCamPos.y - 122.0) : (uCloudY - 42.0);
  float yMax0 = uPunchAmt > 0.01 ? max(uCloudY + 74.0, uCamPos.y + 62.0) : (uCloudY + 74.0);
  float yMin = uMode > 1.5 ? (uCloudY - 10.5) : (uMode > 0.5 ? (uCloudY - 28.0) : yMin0);
  float yMax = uMode > 1.5 ? (uCloudY + 6.0)  : (uMode > 0.5 ? 72.0 : yMax0);

  float tStart = 4.0;
  float tEnd = min(sceneDist, uMode > 1.5 ? 110.0 : 540.0);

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

  // Clean deterministic raymarch start (NO 4x4 Bayer jitter in t -> eliminates TV-snow & scattered sand-dot aliasing!)
  float b = bayer4(gl_FragCoord.xy);
  float span = tEnd - tStart;
  float stepLen = span / float(uSteps);
  float t = tStart + stepLen * 0.5;

  float trans = 1.0;
  float accLit = 0.0;
  float accWarm = 0.0;
  float accBolt = 0.0;
  float accBreak = 0.0;
  float accFar = 0.0;
  float accSlashRim = 0.0;
  float accSlashDeep = 0.0;
  float accWeight = 0.0;

  // Grazing top-crest silhouette detector for continuous 1-2 cloud-px amber dusk rim line (ZERO scattered dots!)
  float firstSegAlpha = 0.0;
  float firstSegMaxH = 0.0;
  float firstSegBeer = 0.0;
  float firstSegFar = 0.0;
  float firstSegY = -999.0;
  int segState = 0; // 0 = before first hit, 1 = inside first cloud lobe, 2 = exited first lobe into open air!

  // Upper-left-front dusk key direction (+Z so camera-facing cauliflower domes sculpt crisply in 3D against deep indigo clefts!)
  vec3 lightDir = normalize(vec3(-0.46, 0.74, 0.38));

  for (int i = 0; i < 48; i++) {
    if (i >= uSteps || t >= tEnd || trans < 0.03) break;
    vec3 p = uCamPos + rayDir * t;
    vec4 sc = sampleCloud(p);
    float d = sc.x;
    float hN = sc.y;
    float slashDeepSample = sc.z;
    float slashRimSample = sc.w;

    if (d > 0.03) {
      // Multi-distance directional shadow march using lightweight macro density (crisp cauliflower contrast + fast FXC compile!)
      float shAcc = 0.0;
      float shBase = uMode > 1.5 ? 2.4 : 8.5;
      shAcc += sampleCloudFast(p + lightDir * shBase) * 1.25;
      if (uLightSteps >= 2) {
        shAcc += sampleCloudFast(p + lightDir * (shBase * 2.45)) * 1.05;
      }
      // Beer-Lambert optical shadow with lush 3D cauliflower contrast across 8 smooth storm levels (P0..P7)!
      float beer = exp(-shAcc * (uMode > 1.5 ? 2.15 : (uMode > 0.5 ? 1.42 : 1.65)));
      float heightLift = uMode > 1.5
        ? (0.06 + 0.94 * smoothstep(0.22, 0.92, hN))
        : (uMode > 0.5
          ? (0.18 + 0.82 * smoothstep(0.08, 0.84, hN))
          : (0.14 + 0.86 * smoothstep(0.02, 0.92, hN)));
      // Mode 1 (Hero Hold) cloud sea sky-facing tops get a gentle 1-level slate-lavender lift while preserving rich dark valleys!
      float isHoldSea = (uMode > 0.5 && uMode < 1.5 && p.y < uCloudY + 26.0) ? 1.0 : 0.0;
      float seaTopLift = isHoldSea * smoothstep(0.50, 0.94, hN) * (0.10 + 0.16 * beer);
      float litSample = clamp(heightLift * (uMode > 1.5 ? (0.10 + 1.02 * beer) : (0.18 + 0.80 * beer)) + seaTopLift, 0.0, 1.0);

      // Inside thundercloud punch (uMode == 0 && uPunchAmt > 0):
      // Strictly DARK storm indigo (darkest 4 levels P0..P3), with CRISP 1-2 step brighter discrete rushing cloud tufts!
      float breakSample = 0.0;
      if (uMode < 0.5 && uPunchAmt > 0.01) {
        // Near & mid discrete puffs (t < 175m) read 1-2 steps brighter (P2..P3) while deep background storm domes stay P0..P1!
        float nearBoost = 1.0 - smoothstep(42.0, 178.0, t);
        float tuftLit = clamp(0.02 + hN * 0.34 + nearBoost * 0.24, 0.02, 0.54);
        litSample = mix(litSample, tuftLit, smoothstep(0.36, 0.82, uPunchAmt));
        // Subtle twilight glow & crisp slanted sky-light shafts streaming down through parting cloud cracks during breakout!
        if (uBreakout > 0.01) {
          float upView = clamp((ndc.y + 0.28) / 1.28, 0.0, 1.0);
          float bWave = sin((ndc.x * 3.0 - ndc.y * 1.10) * 5.2 + 0.35) * 0.5 + 0.5;
          float shaft = pow(bWave, 2.5) * smoothstep(0.04, 0.85, upView);
          float topGlow = smoothstep(0.24, 0.88, upView) * hN;
          breakSample = uBreakout * clamp(topGlow * 0.52 + shaft * 0.64, 0.0, 0.88);
        }
      }

      // Warm amber-rose fire-sea underlight on cloud bellies & deep crater inner walls (12 fps stepped, added BEFORE quantization!)
      float warmSample = 0.0;
      if (uMode > 1.5) {
        if (uFireGlow > 0.01) {
          float mr = p2MinRift(p);
          float rimRing = smoothstep(0.82, 1.05, mr) * (1.0 - smoothstep(1.05, 1.52, mr));
          warmSample = uFireGlow * uFirePulse * rimRing * (0.78 + 0.22 * (1.0 - hN));
        }
      } else if (uMode > 0.5 && uFireGlow > 0.01) {
        // Mode 1 (Hero Hold): thick crater inner cloud wall glows rich saturated amber on its fire-facing faces,
        // AND the cloud undersides & lower right thunderhead belly directly above the crater catch warm amber fire bounce!
        float cDepth = clamp((uCloudY + 4.0 - p.y) / 20.0, 0.0, 1.0);
        vec2 cCtr = vec2(74.0, -6.0 + cDepth * 6.0);
        float cTap = 1.12 - 0.22 * cDepth;
        float cDist = length((p.xz - cCtr) / (vec2(62.0, 56.0) * cTap));
        float innerWall = smoothstep(1.62, 0.86, cDist);
        // Upper lip stays dark indigo overhang; inner crater walls blaze rich amber from the fire pit below!
        float lowerFace = 1.0 - smoothstep(0.18, 0.78, hN);
        float deepGlow = smoothstep(0.06, 0.68, cDepth);
        float wallWarm = innerWall * clamp(lowerFace * 0.96 + deepGlow * 0.92, 0.0, 1.18);
        // Warm glow rising onto the cloud underside & lower thunderhead belly directly above/north of the fire hole!
        vec2 upRel = (p.xz - vec2(102.0, -82.0)) / vec2(76.0, 66.0);
        float overCraterXZ = exp(-dot(upRel, upRel));
        float overCraterY = smoothstep(uCloudY - 4.0, uCloudY + 8.0, p.y) * (1.0 - smoothstep(uCloudY + 18.0, uCloudY + 58.0, p.y));
        float canopyUnderWarm = overCraterXZ * overCraterY * (0.45 + 0.55 * (1.0 - hN)) * 0.68;
        warmSample = uFireGlow * uFirePulse * min(1.22, max(wallWarm, canopyUnderWarm));
      } else if (uFireGlow > 0.01) {
        // Mode 0 (Approach & Cloud Entry): downward-facing mammatus pouch bottoms glow amber-rose while crevices between lobes stay dark!
        // Pure cheap ALU modulation (ZERO extra sampleCloudFast -> fast <4s FXC compile!)
        vec3 pdW = p + vec3(-uStepTime * uDriftSpeed, 0.0, 0.0);
        float bulge = 1.0 - abs(vnoise2(pdW.xz * 0.030 + vec2(-2.1, 6.4)) * 2.0 - 1.0);
        float subBulge = 1.0 - abs(vnoise2(pdW.xz * 0.062 + vec2(5.3, -3.7)) * 2.0 - 1.0);
        // Bulge undersides = bright warm amber-rose; seams between bulges = crisp dark cool indigo!
        float pouchFace = smoothstep(0.38, 0.78, bulge * 0.68 + subBulge * 0.32);
        // Height relative to the cloud ceiling base: underside & lower flanks catch warm fire light while upper canopy stays cool storm indigo!
        float bellyY = 1.0 - smoothstep(-8.0, 19.0, p.y - uCloudY);
        float distFireY = max(0.0, p.y - uFireSeaY);
        float yFall = max(0.58, exp(-distFireY * 0.0035));
        float fireZone = smoothstep(150.0, 15.0, p.z);
        warmSample = uFireGlow * uFirePulse * bellyY * pouchFace * yFall * (0.50 + 0.50 * fireZone) * 1.28;
      }

      // Localized internal lightning point lights: crisp compact violet-white core stepping smoothly down to normal dark clouds!
      // Hard outer smoothstep cutoff prevents a single bolt from ever washing out distant cloud sea or cloud towers!
      float boltSample = 0.0;
      for (int li = 0; li < 4; li++) {
        float bp = uBoltPow[li].x;
        if (bp > 0.01) {
          vec3 lp = uBoltPos[li].xyz;
          float lr = max(8.0, uBoltPos[li].w);
          vec3 toL = lp - p;
          float d2 = dot(toL, toL);
          float maxR = lr * 2.15;
          if (d2 < maxR * maxR) {
            float dNorm = sqrt(d2) / maxR;
            float cutoff = 1.0 - smoothstep(0.32, 1.0, dNorm);
            float attK = (uMode < 0.5 && uPunchAmt > 0.25) ? 3.20 : 2.85;
            float att = (1.0 / (1.0 + (d2 / (lr * lr)) * attK)) * cutoff;
            float mMid = sampleCloudFast(mix(p, lp, 0.45));
            float inTrans = exp(-mMid * (uMode > 1.5 ? 1.25 : 2.25));
            float billowRelief = (uMode < 0.5 && uPunchAmt > 0.25) ? (0.48 + 0.52 * hN) : 1.0;
            float pBoost = (uMode < 0.5 && uPunchAmt > 0.25) ? 4.20 : (uMode > 1.5 ? 1.65 : 1.55);
            boltSample += bp * att * (0.22 + 0.78 * inTrans) * billowRelief * pBoost;
          }
        }
      }

      // Hero Hold blade-wind trench shading (reuses sampleCloud outputs — zero duplicate evaluation!)
      if (slashDeepSample > 0.01) {
        litSample *= (1.0 - slashDeepSample * 0.80);
      }
      if (slashRimSample > 0.01) {
        slashRimSample *= (0.45 + 0.55 * beer);
      }

      // Cool aerial perspective strictly on far-rear Hero Hold cloud mountains (p.z < -172m -> paler & cooler, clean edges!)
      float farDepth = (uMode > 0.5 && uMode < 1.5) ? smoothstep(-172.0, -212.0, p.z) : 0.0;
      float litAdj = mix(litSample, max(litSample, 0.36) + 0.16, farDepth * 0.85);

      float sigma = d * (uMode > 1.5 ? 0.24 : (0.056 + 0.028 * uPunchAmt));
      float stepAlpha = 1.0 - exp(-sigma * stepLen);
      float w = trans * stepAlpha;

      // Track first cloud lobe grazing profile for razor-clean 1-2 cloud-px crest contour rim line!
      if (segState == 0) {
        segState = 1;
        firstSegY = p.y;
      }
      if (segState == 1) {
        firstSegAlpha += w;
        firstSegMaxH = max(firstSegMaxH, hN);
        firstSegBeer = max(firstSegBeer, beer);
        firstSegFar = max(firstSegFar, farDepth);
      }

      accLit       += w * clamp(litAdj, 0.0, 1.0);
      accWarm      += w * warmSample;
      accBolt      += w * boltSample;
      accBreak     += w * breakSample;
      accFar       += w * farDepth;
      accSlashRim  += w * slashRimSample;
      accSlashDeep += w * slashDeepSample;
      accWeight    += w;
      trans        *= (1.0 - stepAlpha);
    } else if (segState == 1) {
      segState = 2;
    }

    t += stepLen;
  }

  float rawAlpha = clamp((1.0 - trans) * uOpacity, 0.0, 1.0);
  if (rawAlpha < 0.16) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Crisp pixel-art cloud silhouette (solid opaque interior, clean ~1px outer step -> ZERO coarse dot halo!)
  float outAlpha = step(0.28 + (b - 0.5) * 0.06, rawAlpha);
  if (outAlpha <= 0.01) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float invW = 1.0 / max(accWeight, 0.0001);
  float litVal       = clamp(accLit       * invW, 0.0, 1.0);
  float warmVal      = clamp(accWarm      * invW, 0.0, 1.0);
  float boltVal      = clamp(accBolt      * invW, 0.0, 3.2);
  float breakVal     = clamp(accBreak     * invW, 0.0, 1.0);
  float farVal       = clamp(accFar       * invW, 0.0, 1.0);
  float slashRimVal  = clamp(accSlashRim  * invW, 0.0, 1.0);
  float slashDeepVal = clamp(accSlashDeep * invW, 0.0, 1.0);

  // ── ALL LIGHTS ADDED BEFORE QUANTIZATION! ──
  // Normal storm clouds occupy levels P0..P9 (0.0..0.75 of the 0..12 ramp -> 10 closely spaced tones, zero coarse dithering!);
  // Localized lightning pushes brightness smoothly upward through P10..P12 (cold electric violet-white #c9c4f0) while distant clouds stay dark indigo-slate!
  float boltSoft = 1.0 - exp(-boltVal * 1.15);
  float vBase = litVal * 0.72 * (1.0 - slashDeepVal * 0.65);
  float vTotal = clamp(vBase + boltSoft * 0.44 + warmVal * 0.14 + breakVal * 0.22 + slashRimVal * 0.22, 0.0, 1.0);

  // Ultra-clean narrow-seam 4x4 Bayer quantization: w = 0.24 (~76% flat clean color blocks, 2px smooth seam between close tones!)
  float qIdx = quantStep(vTotal, 12.0, b, 0.24);
  vec3 col = sampleCoolPalette(qIdx);

  // Deepen the blade-carved cloud trench floor to a clean dark abyssal indigo (deeper layer visible inside the cleft!)
  if (slashDeepVal > 0.12) {
    float qDeep = quantStep(smoothstep(0.12, 0.72, slashDeepVal), 2.0, b, 0.20) / 2.0;
    col = mix(col, vec3(0.006, 0.006, 0.022), qDeep * 0.86);
  }
  // Thin crisp sunlit rim contour strictly along the top lip of the far ploughed cloud ridge (harmonized warm-gold / lavender-silver!)
  if (slashRimVal > 0.18) {
    float qRim = quantStep(smoothstep(0.18, 0.66, slashRimVal), 2.0, b, 0.16) / 2.0;
    vec3 slashLineCol = mix(vec3(0.220, 0.210, 0.420), vec3(0.560, 0.340, 0.220), step(0.60, qRim));
    col = mix(col, slashLineCol, qRim * 0.90);
  }

  // Far back-left cloud mountains: paler & cooler blue-lavender (smooth, ZERO Bayer checkerboard!)
  if (farVal > 0.02) {
    vec3 coolFar = vec3(col.r * 0.82, col.g * 0.96, col.b * 1.18) + vec3(0.014, 0.020, 0.048);
    col = mix(col, coolFar, farVal * 0.62);
  }

  // Warm fire-sea underlight hue shift (indexed by warmVal itself so exposed cloud bellies & crater inner walls hit rich saturated amber!)
  if (warmVal > 0.05) {
    float warmRaw = smoothstep(0.05, 0.74, warmVal) * (1.0 - boltSoft * 0.72);
    float qWarmMix = quantStep(warmRaw, 4.0, b, 0.28) / 4.0;
    float warmIdx = quantStep(clamp(warmVal * 1.18, 0.0, 1.0), 7.0, b, 0.28);
    vec3 warmCol = sampleWarmPalette(warmIdx);
    col = mix(col, warmCol, qWarmMix * 0.96);
  }

  // Rose-gold twilight breakout hue shift when emerging from the cloud top (subtle mauve -> rose-gold, never solid beige!)
  if (breakVal > 0.08) {
    float brkRaw = smoothstep(0.08, 0.88, breakVal) * (1.0 - boltSoft * 0.60);
    float qBrkMix = quantStep(brkRaw, 4.0, b, 0.28) / 4.0;
    vec3 brkCol = mix(vec3(0.115, 0.062, 0.135), vec3(0.460, 0.178, 0.132), clamp(vTotal * 1.10, 0.0, 1.0));
    col = mix(col, brkCol, qBrkMix * 0.72);
  }

  // Continuous thin 1-2 cloud-px amber dusk rim lines strictly from continuous raymarch grazing profiles (ZERO Bayer dots!)
  if (uDuskRim > 0.15 && uMode > 0.5 && uMode < 1.5 && farVal < 0.35) {
    bool isSeaCrest = (firstSegY < uCloudY + 26.0) && (firstSegY > uCloudY + 3.0) && (segState == 2) && (firstSegAlpha > 0.22) && (firstSegAlpha < 0.46) && (firstSegMaxH > 0.72) && (firstSegBeer > 0.48);
    bool isTowerTop = (firstSegY >= uCloudY + 26.0) && (firstSegAlpha > 0.24) && (firstSegAlpha < 0.44) && (firstSegMaxH > 0.74) && (firstSegBeer > 0.50);
    if (isSeaCrest || isTowerTop) {
      vec3 duskLineCol = vec3(0.560, 0.225, 0.115); // crisp 1-2px continuous amber-rose contour line (#d99a5b / #c98a6a post-ACES)
      col = mix(col, duskLineCol, uDuskRim * 0.90 * (1.0 - boltSoft * 0.65));
    }
  }
  gl_FragColor = vec4(col * outAlpha, outAlpha);
}
`;

// Fullscreen nearest-neighbor composite of low-res cloudRt onto the HDR world buffer
// Also draws a razor-clean 1-cloud-px continuous dusk-amber top contour strictly along sunlit sky-facing thunderhead crests & breakout cloud domes!
const COMP_FS = `
precision highp float;
uniform sampler2D tClouds;
uniform vec2 uCloudRes;
uniform float uDuskRim;
uniform float uMode;
uniform float uBreakout;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tClouds, vUv);
  if (c.a <= 0.005) discard;
  vec2 px = 1.0 / max(uCloudRes, vec2(1.0));
  if (uDuskRim > 0.20 && uMode > 0.5 && uMode < 1.5) {
    vec4 cUp1 = texture2D(tClouds, clamp(vUv + vec2(0.0, px.y), vec2(0.0), vec2(1.0)));
    float lum = dot(c.rgb, vec3(0.30, 0.35, 0.35));
    bool notLightning = c.b / max(0.001, c.r) < 3.4;
    // Continuous 1 cloud-px TOP silhouette contour strictly along true cloud-to-sky alpha edges (ZERO Bayer-boundary stipple dots!)
    if (cUp1.a < 0.5 && vUv.y > 0.42 && lum > 0.040 && lum < 0.26 && notLightning) {
      vec3 rimLine = vec3(0.580, 0.235, 0.118);
      c.rgb = mix(c.rgb, rimLine, uDuskRim * 0.88);
    }
  } else if (uMode < 0.5 && uBreakout > 0.15 && vUv.y > 0.28) {
    // Breakout parting cloud domes: crisp 1-2 cloud-px continuous bright twilight gold-rose rim along dome tops facing open sky!
    float aUp1 = texture2D(tClouds, clamp(vUv + vec2(0.0, px.y), vec2(0.0), vec2(1.0))).a;
    float aUp2 = texture2D(tClouds, clamp(vUv + vec2(0.0, px.y * 2.0), vec2(0.0), vec2(1.0))).a;
    if (aUp1 < 0.5) {
      vec3 rimLine = vec3(0.860, 0.420, 0.200);
      c.rgb = mix(c.rgb, rimLine, uBreakout * 0.94);
    } else if (aUp2 < 0.5) {
      vec3 rimLine2 = vec3(0.480, 0.210, 0.145);
      c.rgb = mix(c.rgb, rimLine2, uBreakout * 0.65);
    }
  }
  gl_FragColor = c;
}
`;

export class VolumetricCloudSystem implements VolumetricSkyHook {
  readonly cfg: VolumetricCloudConfig = {
    cloudY: 22.0,
    mode: 0,
    punchAmt: 0,
    breakout: 0,
    fireGlow: 0.85,
    duskRim: 0.25,
    opacity: 1.0,
    driftSpeed: 1.6,
    fireSeaY: -6.8,
    skyMood: 0,
    stars: 0.15,
    pillarX: 0,
    pillarZ: 0,
    tierOverride: 'auto',
  };

  private cloudRt: THREE.WebGLRenderTarget;
  private skyMat: THREE.ShaderMaterial;
  private cloudMat: THREE.ShaderMaterial;
  private compMat: THREE.ShaderMaterial;
  private quadGeo = new THREE.PlaneGeometry(2, 2);
  private skyScene = new THREE.Scene();
  private cloudScene = new THREE.Scene();
  private compScene = new THREE.Scene();
  private orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  private bolts: CloudBoltLight[] = [];
  private autoFlashTimer = 1.6;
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

  constructor() {
    this.cloudRt = new THREE.WebGLRenderTarget(16, 16, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
      type: THREE.UnsignedByteType,
    });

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
        uTanHalfFov: { value: 0.5 },
        uAspect: { value: 16 / 9 },
        uShiftY: { value: 0 },
        uSkyMood: { value: 0 },
        uStars: { value: 0.2 },
        uTime: { value: 0 },
        uPxStep: { value: 2.0 },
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
        uTanHalfFov: { value: 0.5 },
        uAspect: { value: 16 / 9 },
        uShiftY: { value: 0 },
        uNear: { value: 0.1 },
        uFar: { value: 400 },
        uStepTime: { value: 0 },
        uCloudY: { value: 22.0 },
        uMode: { value: 0 },
        uPunchAmt: { value: 0 },
        uBreakout: { value: 0 },
        uFireGlow: { value: 0.85 },
        uDuskRim: { value: 0.25 },
        uOpacity: { value: 1.0 },
        uDriftSpeed: { value: 1.6 },
        uFireSeaY: { value: -6.8 },
        uPillarXZ: { value: new THREE.Vector2(0, 0) },
        uSteps: { value: 48 },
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
        tClouds: { value: this.cloudRt.texture },
        uCloudRes: { value: new THREE.Vector2(640, 360) },
        uDuskRim: { value: 0.25 },
        uMode: { value: 0 },
        uBreakout: { value: 0 },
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
      this.autoFlashTimer = 2.2 + Math.random() * 2.0;
      if (this.cfg.mode > 1.5) {
        const fx = (Math.random() - 0.5) * 68;
        const fz = -24 - Math.random() * 28;
        this.flashAt(fx, this.cfg.cloudY + 1.0, fz, 1.45, 22.0, 0.26);
      } else if (this.cfg.mode > 0.5) {
        const rightPeak = Math.random() < 0.72;
        const fx = rightPeak ? 122 + (Math.random() - 0.5) * 34 : -118 + (Math.random() - 0.5) * 38;
        const fy = this.cfg.cloudY + 34 + Math.random() * 28;
        const fz = rightPeak ? -115 + (Math.random() - 0.5) * 22 : -134 + (Math.random() - 0.5) * 20;
        this.flashAt(fx, fy, fz, 1.55, 28.0, 0.26);
      } else {
        const fx = (Math.random() - 0.5) * 180;
        const fy = this.cfg.cloudY + 14 + Math.random() * 26;
        const fz = -90 - Math.random() * 110;
        this.flashAt(fx, fy, fz, 1.85, 58.0, 0.30);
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

    // ── Pass 2a: Banded Dusk Sky onto targetRt (hardware depthTest at z=0.99999, runs on ALL tiers!) ──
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
    su.uPxStep.value = Math.max(2.0, Math.round((targetRt.height / 360) * (tier === 'mid' ? 2.0 : 1.0)));
    su.uBreakout.value = this.cfg.breakout;

    renderer.setRenderTarget(targetRt);
    renderer.render(this.skyScene, this.orthoCam);

    // ── Pass 1 + Pass 2b: Low-Res Volumetric Pixel Cloud Raymarch (High & Mid tiers) ──
    if (canVol) {
      // High: 1/2 res (640x360 -> crisp 2x2 pixel-art cloud blocks); Mid: 1/4 res (320x180)
      const pxDiv = tier === 'high' ? 2 : 4;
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
        }
        this.cloudRt.setSize(cw, ch);
      }

      const stepTime = Math.floor(time * 12.0) / 12.0;
      const firePulse = 0.86 + 0.14 * Math.sin(stepTime * 5.2) * Math.cos(stepTime * 3.1 + 0.8);

      for (let i = 0; i < 4; i++) {
        const b = this.bolts[i];
        if (b && b.age < b.life) {
          const u = b.age / b.life;
          // Crisp 1-2 frame peak -> rapid drop to crevice residual glow (frame 3) -> smooth fade back to brooding dark!
          const env = u < 0.24 ? 1.0 : u < 0.54 ? 0.40 : Math.max(0, 1.0 - (u - 0.54) / 0.46) * 0.24;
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
      cu.uStepTime.value = stepTime;
      cu.uCloudY.value = this.cfg.cloudY;
      cu.uMode.value = this.cfg.mode;
      cu.uPunchAmt.value = this.cfg.punchAmt;
      cu.uBreakout.value = this.cfg.breakout;
      cu.uFireGlow.value = this.cfg.fireGlow;
      cu.uDuskRim.value = this.cfg.duskRim;
      cu.uOpacity.value = this.cfg.opacity;
      cu.uDriftSpeed.value = this.cfg.driftSpeed;
      cu.uFireSeaY.value = this.cfg.fireSeaY;
      (cu.uPillarXZ.value as THREE.Vector2).set(this.cfg.pillarX, this.cfg.pillarZ);
      cu.uSteps.value = tier === 'high' ? 48 : 24;
      cu.uLightSteps.value = tier === 'high' ? 3 : 2;
      cu.uFirePulse.value = firePulse;

      renderer.setRenderTarget(this.cloudRt);
      renderer.clearColor();
      renderer.render(this.cloudScene, this.orthoCam);

      this.compMat.uniforms.tClouds.value = this.cloudRt.texture;
      (this.compMat.uniforms.uCloudRes.value as THREE.Vector2).set(cw, ch);
      this.compMat.uniforms.uDuskRim.value = this.cfg.duskRim;
      this.compMat.uniforms.uMode.value = this.cfg.mode;
      this.compMat.uniforms.uBreakout.value = this.cfg.breakout;
      renderer.setRenderTarget(targetRt);
      renderer.render(this.compScene, this.orthoCam);
    }

    renderer.autoClear = prevAutoClear;
  }

  dispose() {
    if (VOLUMETRIC_SKY.active === this) VOLUMETRIC_SKY.active = null;
    this.cloudRt.dispose();
    this.quadGeo.dispose();
    this.skyMat.dispose();
    this.cloudMat.dispose();
    this.compMat.dispose();
  }
}
