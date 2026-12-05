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
uniform float uTanHalfFov, uAspect, uShiftY, uSkyMood, uStars, uTime, uPxStep;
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
  if (deg < -0.4) {
    float sub = smoothstep(-4.5, -0.4, deg);
    col = mix(cGround, cRoseDust * 0.45, step(b, sub * 0.45));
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

varying vec2 vUv;

${BAYER4_GLSL}

// Clean pixel-art banding: clean flat color cores with 4x4 Bayer dithering ONLY along a narrow 2px seam!
float quantBayer(float val, float steps, float b) {
  float s = clamp(val * steps, 0.0, steps - 0.0001);
  float idx = floor(s);
  float f = s - idx;
  float seam = smoothstep(0.44, 0.56, f);
  return idx + step(b, seam);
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

// Returns vec2(density, normalizedHeight 0..1)
vec2 sampleCloud(vec3 p) {
  vec3 pd = p + vec3(-uStepTime * uDriftSpeed, 0.0, 0.0);

  // ------------------------------------------------------------------ MODE 2: Phase 2 Combat Receding Flowing Cloud Sea
  if (uMode > 1.5) {
    float seaTop = uCloudY + 4.8;
    float seaBot = uCloudY - 12.5;
    if (p.y > seaTop + 3.0 || p.y < seaBot - 2.0) return vec2(0.0);

    vec2 relP = p.xz - uPillarXZ;
    float terraceClear = smoothstep(16.0, 21.5, max(abs(relP.x), abs(relP.y + 0.5)));
    if (terraceClear <= 0.01) return vec2(0.0);

    float hNorm = clamp((p.y - seaBot) / (seaTop - seaBot), 0.0, 1.0);
    vec3 pFlow = p + vec3(-uStepTime * (1.2 + 2.2 * hNorm), 0.0, 0.0);
    float n = billowFbm(pFlow * vec3(0.046, 0.11, 0.046));

    float crest = seaBot + 7.2 + 9.2 * n;
    float vert = smoothstep(seaBot, seaBot + 2.8, p.y) * (1.0 - smoothstep(crest - 3.2, crest + 1.0, p.y));

    // 5 organic ragged fire-sea rifts visible right along the Phase-2 top-down combat sightline (including z = -22..-34!)
    float warp = (n - 0.5) * 8.5;
    float r1 = length((p.xz - vec2(-12.0, -25.0)) / vec2(7.5, 5.2)) + warp * 0.045;
    float r2 = length((p.xz - vec2( 11.0, -26.0)) / vec2(8.0, 5.5)) + warp * 0.045;
    float r3 = length((p.xz - vec2( -2.0, -37.0)) / vec2(9.5, 6.8)) + warp * 0.045;
    float r4 = length((p.xz - vec2(-24.0, -14.0)) / vec2(6.5, 7.5)) + warp * 0.045;
    float r5 = length((p.xz - vec2( 24.0, -14.0)) / vec2(6.5, 7.5)) + warp * 0.045;
    float minRift = min(min(r1, r2), min(r3, min(r4, r5)));
    float holeMask = smoothstep(0.84, 1.18, minRift);

    float dens = vert * terraceClear * holeMask * smoothstep(0.36, 0.64, n);
    return vec2(clamp(dens * 1.45, 0.0, 1.0), hNorm);
  }

  // ------------------------------------------------------------------ MODE 1: Hero Hold (Undulating Cloud Sea + Lower-Right Fire Crater + Colossal Upper-Right Thunderheads!)
  if (uMode > 0.5) {
    float seaY = uCloudY; // ~ -32m
    float dens = 0.0;
    float hOut = 0.5;

    // A) Rich Undulating Stratus Cloud Sea (rolling billowing swells + valleys across the entire lower frame!)
    if (p.y < seaY + 24.0 && p.y > seaY - 16.0) {
      float wave = vnoise2(pd.xz * 0.017) * 12.0 + vnoise2(pd.xz * 0.048 + vec2(7.3, 11.1)) * 6.5;
      float seaTop = seaY + 2.5 + wave;
      float seaBot = seaY - 13.0;
      float hN = clamp((p.y - seaBot) / max(1.0, seaTop - seaBot), 0.0, 1.0);
      float vert = smoothstep(seaBot, seaBot + 3.5, p.y) * (1.0 - smoothstep(seaTop - 4.8, seaTop + 1.2, p.y));

      // Tight collar around rock pillar so rock pillar punches cleanly out of billowing clouds
      float pillarR = length(p.xz - uPillarXZ);
      float pillarMask = smoothstep(14.5, 22.0, pillarR);

      // Giant ragged lower-right cloud-sea crater showing the living fire sea far below!
      float nWarp = billowFbm(pd * 0.028);
      vec2 craterRel = (p.xz - vec2(62.0, -6.0)) / vec2(50.0, 56.0);
      float craterDist = length(craterRel) + (nWarp - 0.5) * 0.44;
      float craterMask = smoothstep(0.86, 1.16, craterDist);
      float rimBump = smoothstep(0.86, 1.06, craterDist) * (1.0 - smoothstep(1.06, 1.44, craterDist));

      float seaNoise = billowFbm(pd * vec3(0.032, 0.072, 0.032));
      float dSea = vert * pillarMask * craterMask * smoothstep(0.34 - rimBump * 0.10, 0.62, seaNoise + rimBump * 0.16);
      dens = max(dens, dSea * 1.45);
      hOut = hN;
    }

    // B) Colossal Sculpted Cumulonimbus Thunderhead Mountains (upper-right giant + upper-left lightning anvil + lower NW range!)
    if (p.y > seaY - 4.0 && p.y < 72.0) {
      // Upper-right colossal cumulonimbus peak (tallest silhouette in frame, multi-turret cauliflower crown + flat anvil!)
      float tMainR  = evalCumulonimbus(pd, vec2(126.0, -118.0), 56.0, seaY + 2.0, 82.0, 0.36);
      float tFlankR = evalCumulonimbus(pd, vec2(194.0,  -88.0), 50.0, seaY + 2.0, 68.0, 0.28);
      float tMidR   = evalCumulonimbus(pd, vec2( 78.0, -158.0), 42.0, seaY + 4.0, 46.0, 0.20);
      // Lower NW & far-North storm ridges (kept cleanly below horizon so narrow rose-gold + deep indigo night sky breathe above terrace!)
      float tLeft1  = evalCumulonimbus(pd, vec2(-136.0, -148.0), 48.0, seaY + 2.0, 42.0, 0.20);
      float tFarW   = evalCumulonimbus(pd, vec2(-198.0, -108.0), 48.0, seaY + 2.0, 42.0, 0.18);
      // Upper-left high thunder anvil lip from which Hero Hold lightning strikes Shi Lei's staff!
      float tAnvilL = evalCumulonimbus(pd, vec2(-46.0, -68.0), 34.0, 32.0, 26.0, 0.38);

      float env = max(max(tMainR, tFlankR), max(max(tMidR, tLeft1), max(tFarW, tAnvilL)));
      if (env > 0.04) {
        // High-relief 3D cauliflower bump carving + deep vertical shadow clefts!
        float detail = billowFbm(pd * vec3(0.046, 0.054, 0.046));
        float fine = vnoise3(pd * vec3(0.11, 0.13, 0.11));
        float sculpt = detail * 0.78 + fine * 0.22;
        float carved = smoothstep(0.36, 0.64, env * 0.66 + sculpt * 0.62);
        float dPeak = carved * 1.48;
        if (dPeak > dens) {
          dens = dPeak;
          hOut = clamp((p.y - (seaY + 2.0)) / 78.0, 0.0, 1.0);
        }
      }
    }

    return vec2(clamp(dens, 0.0, 1.0), hOut);
  }

  // ------------------------------------------------------------------ MODE 0: Phase 1 Looming Thundercloud Wall -> Accel Belly -> True Cloud Punch-Through!
  float h = p.y - uCloudY;
  float dens = 0.0;
  float hN = 0.35;
  float n3 = 0.5;

  if (h >= -12.0 && h <= 76.0) {
    // Flat sharp cloud base with hanging bulbous mammatus pouches underneath h = 0!
    float mam = vnoise2(pd.xz * 0.052) * 7.8 + vnoise2(pd.xz * 0.115 + 5.1) * 2.6;
    float botCut = smoothstep(-mam, 2.0, h);

    // Monumental sculpted cumulonimbus wall directly behind the ruined temple (Omen & Liftoff framing!)
    float tW1 = evalCumulonimbus(pd, vec2(-98.0, -126.0), 46.0, uCloudY - 4.0, 56.0, 0.30);
    float tW2 = evalCumulonimbus(pd, vec2(-18.0, -140.0), 54.0, uCloudY - 4.0, 66.0, 0.36);
    float tW3 = evalCumulonimbus(pd, vec2( 62.0, -132.0), 50.0, uCloudY - 4.0, 60.0, 0.32);
    float tW4 = evalCumulonimbus(pd, vec2(138.0, -120.0), 46.0, uCloudY - 4.0, 54.0, 0.26);
    float tNearL = evalCumulonimbus(pd, vec2(-68.0, -56.0), 36.0, uCloudY, 36.0, 0.24);
    float tNearR = evalCumulonimbus(pd, vec2( 72.0, -52.0), 36.0, uCloudY, 36.0, 0.24);
    float wallEnv = max(max(tW1, tW2), max(max(tW3, tW4), max(tNearL, tNearR)));

    // Overhanging flat-bottomed storm ceiling (h = 0..22m) that presses down during Accel and surrounds camera during Cloud Punch!
    float deckNoise = vnoise2(pd.xz * 0.022 + vec2(3.1, -2.4));
    float deckThick = 12.0 + 16.0 * deckNoise;
    float deckEnv = botCut * (1.0 - smoothstep(deckThick - 4.0, deckThick + 3.0, h)) * smoothstep(0.22, 0.58, deckNoise + 0.14);

    float macroEnv = max(wallEnv, deckEnv * (0.76 + 0.24 * uPunchAmt));
    if (macroEnv > 0.04) {
      n3 = billowFbm(pd * vec3(0.042, 0.052, 0.042));
      dens = smoothstep(0.36, 0.66, macroEnv * 0.66 + n3 * 0.62) * botCut;
      hN = clamp(h / max(16.0, wallEnv > deckEnv ? 56.0 : 24.0), 0.0, 1.0);
    }
  }

  // During Cloud Punch-Through (uPunchAmt > 0):
  // Sculpted dark storm-cloud billows rushing past the camera — ZERO circular bubble, ZERO uniform fog wall!
  // Uses a crisp billow threshold so distinct 3D cloud masses & wisps sweep around the terrace with irregular openings
  // along the sightline (applied to BOTH deckEnv and punchDens!), while dense dark clouds behind the terrace swallow the background!
  if (uPunchAmt > 0.01) {
    vec3 pPunch = p + vec3(-uStepTime * uDriftSpeed * 0.85, uStepTime * 34.0, 0.0);
    float wispN = billowFbm(pPunch * vec3(0.022, 0.024, 0.022));
    float fineW = vnoise3(pPunch * vec3(0.054, 0.048, 0.054));
    float rawBillow = wispN * 0.72 + fineW * 0.28;

    // Vertical storm layer centered near the cloud deck (finite vertical slab + billowing tops/bottoms!)
    float slabY = p.y - (uCloudY + 12.0);
    float slabMask = smoothstep(-28.0, -4.0, slabY) * (1.0 - smoothstep(22.0, 48.0, slabY));

    vec3 targetPt = vec3(uPillarXZ.x, -4.0, uPillarXZ.y);
    vec3 toT = targetPt - uCamPos;
    float segLen = length(toT);
    vec3 segDir = toT / max(1.0, segLen);
    float proj = dot(p - uCamPos, segDir);
    float betweenCamAndTerrace = smoothstep(segLen + 6.0, segLen - 30.0, proj) * smoothstep(-4.0, 22.0, proj);
    vec3 perpV = (p - uCamPos) - segDir * clamp(proj, 0.0, segLen);

    // Irregular asymmetric noise warp so clouds weave organically across the sightline (NEVER a round hole!)
    float irrWarp = (wispN - 0.5) * 52.0 + (fineW - 0.5) * 26.0;
    float anisoDist = length(vec2(perpV.x * 0.56, perpV.y * 1.15)) + irrWarp;
    float sightClear = betweenCamAndTerrace * (1.0 - smoothstep(4.0, 68.0, anisoDist));

    // Apply irregular sightline thinning to base deck too so it never smothers the terrace in a solid blue sheet!
    dens *= (1.0 - sightClear * uPunchAmt * 0.86);

    // Raise the billow threshold gently in front of the terrace so only torn wisps cross it, while outer billows stay thick!
    float threshShift = sightClear * 0.28;
    // Overhead clouds open first during rose-gold breakout (uBreakout -> 1)!
    float breakLift = uBreakout * smoothstep(-8.0, 26.0, p.y - uCamPos.y + 8.0) * 0.36;
    // Crisp sculpted cloud threshold (distinct billowing cloud masses, NOT uniform screen-wide fog!)
    float loT = 0.45 + threshShift + breakLift - uPunchAmt * 0.13;
    float hiT = loT + 0.20;
    float medium = smoothstep(loT, hiT, rawBillow);

    // Behind the terrace (proj > segLen): thick dark storm backdrop swallows the distant fire sea rapidly!
    float behindWall = smoothstep(segLen - 14.0, segLen + 36.0, proj) * smoothstep(0.30, 0.56, rawBillow) * uPunchAmt * (1.0 - uBreakout * 0.78);
    float nearLens = smoothstep(14.0, 34.0, length(p - uCamPos));
    float punchDens = max(medium * slabMask * uPunchAmt * 1.15, behindWall) * nearLens;

    if (punchDens > dens * (1.0 - uBreakout * 0.40)) {
      dens = punchDens;
      hN = clamp((rawBillow - 0.30) * 1.40 + (p.y - uCloudY) * 0.012, 0.0, 1.0);
    } else {
      dens *= (1.0 - uBreakout * 0.40) * nearLens;
    }
  }

  return vec2(clamp(dens * 1.42, 0.0, 1.0), hN);
}

// Ultra-lightweight density tap for directional shadow & internal-lightning absorption (keeps FXC HLSL compile < 3s!)
float sampleCloudFast(vec3 p) {
  vec3 pd = p + vec3(-uStepTime * uDriftSpeed, 0.0, 0.0);
  if (uMode > 1.5) {
    float seaTop = uCloudY + 4.8;
    float seaBot = uCloudY - 12.5;
    if (p.y > seaTop + 2.0 || p.y < seaBot - 1.0) return 0.0;
    return smoothstep(seaBot, seaBot + 3.0, p.y) * (1.0 - smoothstep(seaTop - 3.0, seaTop + 1.0, p.y)) * 0.65;
  }
  if (uMode > 0.5) {
    float seaY = uCloudY;
    float d = 0.0;
    if (p.y < seaY + 20.0 && p.y > seaY - 14.0) {
      d = smoothstep(seaY - 13.0, seaY - 9.0, p.y) * (1.0 - smoothstep(seaY + 4.0, seaY + 18.0, p.y)) * 0.62;
    }
    if (p.y > seaY - 4.0 && p.y < 72.0) {
      float tMainR  = evalCumulonimbus(pd, vec2(126.0, -118.0), 56.0, seaY + 2.0, 82.0, 0.36);
      float tFlankR = evalCumulonimbus(pd, vec2(194.0,  -88.0), 50.0, seaY + 2.0, 68.0, 0.28);
      float tMidR   = evalCumulonimbus(pd, vec2( 78.0, -158.0), 42.0, seaY + 4.0, 46.0, 0.20);
      float tLeft1  = evalCumulonimbus(pd, vec2(-136.0, -148.0), 48.0, seaY + 2.0, 42.0, 0.20);
      float tAnvilL = evalCumulonimbus(pd, vec2(-46.0, -68.0), 34.0, 32.0, 26.0, 0.38);
      float env = max(max(tMainR, tFlankR), max(max(tMidR, tLeft1), tAnvilL));
      if (env > 0.04) {
        float n = vnoise3(pd * vec3(0.052, 0.060, 0.052));
        d = max(d, smoothstep(0.32, 0.68, env * 0.70 + n * 0.52));
      }
    }
    return d;
  }
  float h = p.y - uCloudY;
  if (h < -10.0 || h > 74.0) return 0.0;
  float botCut = smoothstep(-5.0, 2.0, h);
  float tW2 = evalCumulonimbus(pd, vec2(-18.0, -140.0), 54.0, uCloudY - 4.0, 66.0, 0.36);
  float tW3 = evalCumulonimbus(pd, vec2( 62.0, -132.0), 50.0, uCloudY - 4.0, 60.0, 0.32);
  float tW1 = evalCumulonimbus(pd, vec2(-98.0, -126.0), 46.0, uCloudY - 4.0, 56.0, 0.30);
  float deck = botCut * (1.0 - smoothstep(14.0, 24.0, h)) * 0.58;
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
  float yMin0 = uPunchAmt > 0.01 ? min(uCloudY - 12.0, uCamPos.y - 54.0) : (uCloudY - 12.0);
  float yMax0 = uPunchAmt > 0.01 ? max(uCloudY + 74.0, uCamPos.y + 46.0) : (uCloudY + 74.0);
  float yMin = uMode > 1.5 ? (uCloudY - 14.0) : (uMode > 0.5 ? (uCloudY - 16.0) : yMin0);
  float yMax = uMode > 1.5 ? (uCloudY + 8.0)  : (uMode > 0.5 ? 72.0 : yMax0);

  float tStart = 4.0;
  float tEnd = min(sceneDist, uMode > 1.5 ? 120.0 : 480.0);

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

  // Pixel-grid-locked Bayer start offset (ZERO shimmer when camera holds still!)
  float b = bayer4(gl_FragCoord.xy);
  float span = tEnd - tStart;
  float stepLen = span / float(uSteps);
  float t = tStart + stepLen * b;

  float trans = 1.0;
  float accLit = 0.0;
  float accWarm = 0.0;
  float accRim = 0.0;
  float accBolt = 0.0;
  float accBreak = 0.0;
  float accWeight = 0.0;

  // Upper-left-front dusk key direction (+Z so camera-facing cauliflower domes sculpt crisply in 3D against deep indigo clefts!)
  vec3 lightDir = normalize(vec3(-0.46, 0.74, 0.38));

  for (int i = 0; i < 48; i++) {
    if (i >= uSteps || t >= tEnd || trans < 0.04) break;
    vec3 p = uCamPos + rayDir * t;
    vec2 sc = sampleCloud(p);
    float d = sc.x;
    float hN = sc.y;

    if (d > 0.03) {
      // Multi-distance directional shadow march using lightweight macro density (crisp cauliflower contrast + fast FXC compile!)
      float shAcc = 0.0;
      float shBase = uMode > 1.5 ? 3.2 : 8.5;
      shAcc += sampleCloudFast(p + lightDir * shBase) * 1.25;
      if (uLightSteps >= 2) {
        shAcc += sampleCloudFast(p + lightDir * (shBase * 2.45)) * 1.05;
      }
      // Beer-Lambert optical shadow with lush cauliflower contrast (self-shadowed bellies -> P0/P1, upper-left domes -> P3/P5!)
      float beer = exp(-shAcc * (uMode > 1.5 ? 1.45 : 1.70));
      float heightLift = 0.14 + 0.86 * smoothstep(0.02, 0.92, hN);
      float litSample = clamp(heightLift * (0.18 + 0.82 * beer), 0.0, 1.0);

      // Inside thundercloud punch (uMode == 0 && uPunchAmt > 0): DARK indigo gloom with sculpted billowing wisp layers!
      float breakSample = 0.0;
      if (uMode < 0.5 && uPunchAmt > 0.01) {
        // Distinct 3D dark-indigo cloud billows: deep P0/P1 bellies, P2/P3 sculpted edges on nearest wisps!
        float nearWisp = 1.0 - smoothstep(22.0, 118.0, t);
        float distGloom = mix(1.0, exp(-max(0.0, t - 36.0) * 0.011), uPunchAmt * (1.0 - uBreakout * 0.55));
        float wispRelief = clamp(0.06 + hN * 0.36 + beer * 0.34 + nearWisp * 0.24, 0.0, 0.78);
        float inCloudLit = wispRelief * (0.58 + 0.34 * uBreakout) * distGloom;
        litSample = mix(litSample, clamp(inCloudLit, 0.02, 0.62), uPunchAmt);
        // Rose-gold twilight light breaking through OVERHEAD thin cloud ceiling just before emerging!
        if (uBreakout > 0.01) {
          float upperRay = smoothstep(-0.01, 0.14, rayDir.y);
          breakSample = uBreakout * upperRay * (0.58 + 0.42 * (1.0 - d * 0.65));
        }
      }

      // Dusk rose-gold rim light kissing thin upper anvil tops after punching through!
      float rimSample = uDuskRim * smoothstep(0.66, 0.96, hN) * smoothstep(0.32, 0.88, beer) * (1.0 - smoothstep(0.42, 0.92, d));

      // Warm amber-rose fire-sea underlight on cloud bellies & fire-crater rims (12 fps stepped!)
      float warmSample = 0.0;
      if (uFireGlow > 0.01 && hN < 0.48) {
        float distFireY = max(0.0, p.y - uFireSeaY);
        float yFall = exp(-distFireY * (uMode > 1.5 ? 0.024 : 0.015));
        float belly = 1.0 - smoothstep(0.02, 0.45, hN);
        float fireZone = uMode > 0.5 && uMode < 1.5
          ? smoothstep(138.0, 28.0, length(p.xz - vec2(62.0, -6.0)))
          : smoothstep(32.0, -45.0, p.z);
        float belowOpen = 0.35 + 0.65 * (1.0 - smoothstep(0.0, 0.35, hN)) * (1.0 - d * 0.45);
        warmSample = uFireGlow * uFirePulse * belly * yFall * (0.28 + 0.72 * fireZone) * belowOpen;
      }

      // Internal lightning point lights: illuminates cloud towers FROM THE INSIDE!
      // Lightweight mid-path absorption preserves 3D cauliflower fold contrast while keeping HLSL compile super fast!
      float boltSample = 0.0;
      for (int li = 0; li < 4; li++) {
        float bp = uBoltPow[li].x;
        if (bp > 0.01) {
          vec3 lp = uBoltPos[li].xyz;
          float lr = max(8.0, uBoltPos[li].w);
          vec3 toL = lp - p;
          float d2 = dot(toL, toL);
          float maxD2 = lr * lr * 6.5;
          if (d2 < maxD2) {
            float att = 1.0 / (1.0 + (d2 / (lr * lr)) * 2.1);
            float mMid = sampleCloudFast(mix(p, lp, 0.44));
            float inTrans = exp(-mMid * 2.15);
            // Multi-scatter relief: ridges & crevices facing the bolt core blaze brightly while thick bumps preserve silhouette contrast!
            float ridgeGlow = 0.38 + 0.62 * (1.0 - smoothstep(0.35, 1.0, d));
            boltSample += bp * att * (0.18 + 0.82 * inTrans) * ridgeGlow * 1.60;
          }
        }
      }

      // Subtle cool aerial perspective on farthest peaks
      float farLift = smoothstep(160.0, 420.0, t) * 0.08;

      float sigma = d * (uMode > 1.5 ? 0.18 : (0.052 + 0.028 * uPunchAmt));
      float stepAlpha = 1.0 - exp(-sigma * stepLen);
      float w = trans * stepAlpha;

      accLit    += w * clamp(litSample + farLift, 0.0, 1.0);
      accWarm   += w * warmSample;
      accRim    += w * rimSample;
      accBolt   += w * boltSample;
      accBreak  += w * breakSample;
      accWeight += w;
      trans     *= (1.0 - stepAlpha);
    }

    t += stepLen;
  }

  float rawAlpha = clamp((1.0 - trans) * uOpacity, 0.0, 1.0);
  if (rawAlpha < 0.08) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float invW = 1.0 / max(accWeight, 0.0001);
  float litVal   = clamp(accLit   * invW, 0.0, 1.0);
  float warmVal  = clamp(accWarm  * invW, 0.0, 1.0);
  float rimVal   = clamp(accRim   * invW, 0.0, 1.0);
  float boltVal  = clamp(accBolt  * invW, 0.0, 2.8);
  float breakVal = clamp(accBreak * invW, 0.0, 1.0);

  // ── 6-STEP INDIGO-VIOLET PIXEL-ART CLOUD PALETTE (calibrated for ACES + Dunhuang!) ──
  // Clean flat color cores with narrow 2-3px Bayer seams; P5 stays cool lavender-slate (#7a7ea3), NEVER cream-white!
  vec3 P0 = vec3(0.011, 0.010, 0.038);
  vec3 P1 = vec3(0.020, 0.018, 0.066);
  vec3 P2 = vec3(0.036, 0.032, 0.105);
  vec3 P3 = vec3(0.058, 0.054, 0.155);
  vec3 P4 = vec3(0.086, 0.082, 0.212);
  vec3 P5 = vec3(0.118, 0.114, 0.268);

  float qLit = quantBayer(litVal, 5.0, b);
  vec3 col = qLit < 0.5 ? P0
    : qLit < 1.5 ? P1
    : qLit < 2.5 ? P2
    : qLit < 3.5 ? P3
    : qLit < 4.5 ? P4 : P5;

  // 4-step Bayer-quantized warm amber-rose fire underlight (clean flat bands, narrow 2px seams!)
  if (warmVal > 0.08) {
    float qWarm = quantBayer(clamp(warmVal * 1.12, 0.0, 1.0), 4.0, b);
    vec3 W1 = vec3(0.072, 0.036, 0.072); // muted plum shadow bounce
    vec3 W2 = vec3(0.165, 0.062, 0.064); // dusty rose-umber
    vec3 W3 = vec3(0.340, 0.122, 0.064); // amber-rose (#b9714e)
    vec3 W4 = vec3(0.560, 0.220, 0.082); // fire-lit amber (#d99a5b)
    if (qWarm >= 3.5) col = mix(col, W4, 0.92);
    else if (qWarm >= 2.5) col = mix(col, W3, 0.88);
    else if (qWarm >= 1.5) col = mix(col, W2, 0.82);
    else if (qWarm >= 0.5) col = mix(col, W1, 0.72);
  }

  // Rose-gold twilight light pouring down through thinning cloud top during breakout!
  if (breakVal > 0.10) {
    float qBrk = quantBayer(clamp(breakVal * 1.15, 0.0, 1.0), 3.0, b);
    vec3 R1 = vec3(0.160, 0.078, 0.135); // twilight mauve-rose veil
    vec3 R2 = vec3(0.350, 0.138, 0.128); // warm rose-gold bleed
    vec3 R3 = vec3(0.520, 0.195, 0.135); // bright rose-gold twilight break (#c98a6a)
    if (qBrk >= 2.5) col = mix(col, R3, 0.90);
    else if (qBrk >= 1.5) col = mix(col, R2, 0.82);
    else if (qBrk >= 0.5) col = mix(col, R1, 0.70);
  }

  // Crisp narrow dusk rose-gold rim edge on upper thunderhead crests
  if (rimVal > 0.18) {
    float qRim = step(b, smoothstep(0.22, 0.36, rimVal));
    vec3 duskCol = vec3(0.460, 0.165, 0.125);
    col = mix(col, duskCol, qRim * 0.84);
  }

  // 4-step Bayer-quantized internal lightning illumination (clean flat bands with narrow 2px seams, pure electric violet-white #c9c4f0!)
  if (boltVal > 0.06) {
    float boltSoft = 1.0 - exp(-boltVal * 1.30);
    float qBolt = quantBayer(clamp(boltSoft, 0.0, 1.0), 4.0, b);
    vec3 B1 = vec3(0.064, 0.060, 0.195); // deep electric indigo outer scatter
    vec3 B2 = vec3(0.135, 0.128, 0.370); // rich violet-lavender mid scatter
    vec3 B3 = vec3(0.255, 0.245, 0.660); // luminous #c9c4f0 internal glow!
    vec3 B4 = vec3(0.420, 0.410, 1.080); // intense cold electric violet-white bolt-heart (never warm beige!)
    if (qBolt >= 3.5) col = mix(col, B4, 0.94);
    else if (qBolt >= 2.5) col = mix(col, B3, 0.90);
    else if (qBolt >= 1.5) col = mix(col, B2, 0.84);
    else if (qBolt >= 0.5) col = mix(col, B1, 0.74);
  }

  // Crisp pixel-art cloud silhouette (solid opaque interior, tight 2px Bayer feather strictly along outer rim!)
  float outAlpha = 0.0;
  if (rawAlpha > 0.40) outAlpha = 1.0;
  else if (rawAlpha > 0.24) {
    float aEdge = smoothstep(0.24, 0.40, rawAlpha);
    outAlpha = step(b, aEdge);
  }

  if (outAlpha <= 0.01) {
    gl_FragColor = vec4(0.0);
    return;
  }

  gl_FragColor = vec4(col * outAlpha, outAlpha);
}
`;

// Fullscreen nearest-neighbor composite of low-res cloudRt onto the HDR world buffer
const COMP_FS = `
precision highp float;
uniform sampler2D tClouds;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tClouds, vUv);
  if (c.a <= 0.005) discard;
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

  update(dt: number) {
    for (const b of this.bolts) {
      if (b.age < b.life) b.age += dt;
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
        const fx = rightPeak ? 122 + (Math.random() - 0.5) * 44 : -118 + (Math.random() - 0.5) * 48;
        const fy = this.cfg.cloudY + 26 + Math.random() * 32;
        const fz = rightPeak ? -115 + (Math.random() - 0.5) * 28 : -134 + (Math.random() - 0.5) * 24;
        this.flashAt(fx, fy, fz, 2.0, 56.0, 0.30);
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
          const env = u < 0.22 ? 1.0 : u < 0.45 ? 0.56 : u < 0.65 ? 0.68 : Math.max(0, 1.0 - (u - 0.65) / 0.35) * 0.44;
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
