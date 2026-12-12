// Cinema Lens Optics Pipeline ("电影镜头档" — CineLens)
// Treats the crisp voxel miniature world as a physical set photographed through a real anamorphic cinema lens:
//   - HDR Pre-Pass (High / Mid):
//       1) Depth-based Circle of Confusion (CoC) + Half-res downsample
//       2) Separable Near-Field CoC Dilation (High only: true optical foreground blur bleeding over sharp background!)
//       3) Shaped Octagonal / Rounded-Square Ring-Weighted Bokeh Gather (24-tap High / 12-tap Mid; focused voxels stay 100% hard-edged!)
//       4) Dual-Tint Optical Halation (warm orange-red for fire, cold violet-white for lightning) + Anamorphic Horizontal Streak
//   - LDR Finish Pass (All tiers, native screen res):
//       5) Low-Tier Tilt-Shift Fallback (when QUALITY.tier === 'low' or no WEBGL_depth_texture)
//       6) Refractive Expanding Shockwave Ring
//       7) Pixel-Grid Stepped Heat Haze above fire (High only)
//       8) Edge-Masked Vertical Speed Blur (High only)
//       9) Edge Chromatic Aberration, 12fps Shadow-Weighted Film Grain, Ultra-Subtle Vignette, Eased Cinema Letterbox Bars
//
// ZERO-OVERHEAD IRON RULE:
//   When CINE_LENS.isActive() is false (default during combat), Post.render() executes its exact original code path
//   with zero extra FBOs, zero shader switches, and bit-identical pixel output.
// All shaders are pure GLSL ES 1.00 (WebGL1 + WebGL2 safe, zero derivatives, zero dynamic loop bounds, zero MRT).
import * as THREE from 'three';
import { compileWarmup } from '../engine/shaderWarmup';
import { QUALITY, type Tier } from './quality';
import { gpuMark } from '../engine/gpuTime';

export type CineTier = 'high' | 'mid' | 'low';

export interface CineLensParams {
  enabled: boolean;
  tierOverride: 'auto' | CineTier;
  // 1. Depth of Field & Polygonal Bokeh
  focusDist: number;
  /** Near/far bounds of the 100% sharp in-focus range (metres). When focusFar > focusNear > 0, overrides focusDist/focusRange! */
  focusNear: number;
  focusFar: number;
  aperture: number;
  focusRange: number;
  maxBlur: number;
  bokehShape: number;
  bokehRim: number;
  bokehHighlight: number;
  nearBoost: number;
  /** Per-shot background blur multiplier (0 = background stays crisp like Hero Hold vista; 0.32 = light-medium; 1.0 = full). */
  bgScale: number;
  // 2. Optical Halation
  halation: number;
  halationThreshold: number;
  // 3. Anamorphic Horizontal Streak
  anamorphic: number;
  anamorphicY: number;
  // 4. Exposure Adaptation
  exposure: number;
  // 5. Stepped Heat Haze
  heatHaze: number;
  // 6. Shockwave Refraction
  shockX: number;
  shockY: number;
  shockRadius: number;
  shockWidth: number;
  shockAmp: number;
  // 7. Vertical Speed Blur
  speedBlur: number;
  speedCenterX: number;
  speedCenterY: number;
  // 8. Grain, Subtle Vignette, Edge Chromatic Aberration
  grain: number;
  vignette: number;
  chroma: number;
  // 9. Cinema Letterbox Bars
  letterbox: number;
}

export const CINE_DEFAULTS: Readonly<CineLensParams> = Object.freeze({
  enabled: false,
  tierOverride: 'auto',
  focusDist: 45,
  focusNear: 0,
  focusFar: 0,
  aperture: 0,
  focusRange: 0.14,
  maxBlur: 14.0,
  bokehShape: 0.85,
  bokehRim: 0.55,
  bokehHighlight: 1.45,
  nearBoost: 1.35,
  bgScale: 1.0,
  halation: 0,
  halationThreshold: 1.35,
  anamorphic: 0,
  anamorphicY: -1,
  exposure: 1.0,
  heatHaze: 0,
  shockX: 0.5,
  shockY: 0.5,
  shockRadius: 0,
  shockWidth: 0.085,
  shockAmp: 0,
  speedBlur: 0,
  speedCenterX: 0.48,
  speedCenterY: 0.55,
  grain: 0,
  vignette: 0,
  chroma: 0,
  letterbox: 0,
});

export class CineLensState {
  readonly cfg: CineLensParams = { ...CINE_DEFAULTS };
  /** Manual override set by __dh.cine({...}); takes precedence over scripted timeline until cleared via __dh.cine(null). */
  manualOverride: Partial<CineLensParams> | null = null;
  /** Optional world-space focus target tracked automatically from active camera each frame. */
  focusTargetPos: THREE.Vector3 | null = null;
  /** Debug/QA toggle: when true, forces CineLens off even if a cutscene requests it (for on/off A/B comparison!). */
  forceOff = false;

  reset() {
    Object.assign(this.cfg, CINE_DEFAULTS);
    this.focusTargetPos = null;
  }

  /** Apply partial parameters cleanly (timeline or manual). */
  apply(patch: Partial<CineLensParams>) {
    Object.assign(this.cfg, patch);
  }

  /** Debug console entry point: __dh.cine({...}) / __dh.cine(null) / __dh.cine(false). */
  debugSet(arg?: Partial<CineLensParams> | boolean | null): CineLensParams {
    if (arg === null) {
      this.manualOverride = null;
      this.forceOff = false;
      this.reset();
      return { ...this.cfg };
    }
    if (arg === false) {
      this.manualOverride = null;
      this.forceOff = true;
      return { ...this.cfg };
    }
    if (arg === true) {
      this.forceOff = false;
      this.manualOverride = {
        enabled: true,
        aperture: 0.72,
        halation: 0.55,
        grain: 0.24,
        vignette: 0.22,
        letterbox: 1.0,
      };
      return this.effective();
    }
    if (arg && typeof arg === 'object') {
      this.forceOff = arg.enabled === false;
      this.manualOverride = { ...(this.manualOverride ?? {}), ...arg };
      if (arg.enabled === undefined && !this.forceOff) this.manualOverride.enabled = true;
      return this.effective();
    }
    return this.effective();
  }

  /** Effective parameters combining scripted cfg + manual __dh.cine override. */
  effective(): CineLensParams {
    if (this.forceOff) return { ...CINE_DEFAULTS };
    if (!this.manualOverride) return this.cfg;
    return { ...this.cfg, ...this.manualOverride };
  }

  /** True iff any cinema lens effect should run this frame. False => 0 overhead bit-identical bypass in Post! */
  isActive(): boolean {
    if (this.forceOff) return false;
    const p = this.manualOverride ? { ...this.cfg, ...this.manualOverride } : this.cfg;
    if (!p.enabled) return false;
    return (
      p.aperture > 0.002 ||
      p.halation > 0.002 ||
      p.anamorphic > 0.002 ||
      Math.abs(p.exposure - 1.0) > 0.002 ||
      p.heatHaze > 0.002 ||
      (p.shockAmp > 0.0005 && p.shockRadius > 0.001) ||
      p.speedBlur > 0.002 ||
      p.grain > 0.002 ||
      p.vignette > 0.002 ||
      p.chroma > 0.002 ||
      p.letterbox > 0.002
    );
  }

  effectiveTier(renderer?: THREE.WebGLRenderer): CineTier {
    const p = this.effective();
    if (renderer) {
      const cap = renderer.capabilities;
      const hasDepth = cap.isWebGL2 || renderer.extensions.has('WEBGL_depth_texture');
      if (!hasDepth) return 'low';
    }
    if (p.tierOverride !== 'auto') return p.tierOverride;
    const t: Tier = QUALITY.tier;
    if (t === 'ultra' || t === 'high') return 'high';
    if (t === 'mid') return 'mid';
    return 'low';
  }
}

export const CINE_LENS = new CineLensState();

/**
 * Registry of luminous 3D meshes (e.g. lightning bolts, electric arcs, staff sparks) that must render
 * AFTER Depth-of-Field (with hardware depthTest against scene geometry) when CineLens is active,
 * so thin electric lines are never erased by DOF blur and receive full halation & anamorphic flare!
 * Untouched when CINE_LENS is off (bit-identical zero-overhead bypass).
 */
export const POST_DOF_EMISSIVES = new Set<THREE.Object3D>();
export function registerPostDofLayer(obj: THREE.Object3D) {
  POST_DOF_EMISSIVES.add(obj);
}
export function unregisterPostDofLayer(obj: THREE.Object3D) {
  POST_DOF_EMISSIVES.delete(obj);
}

// ------------------------------------------------------------------ Shared GLSL ES 1.00 helpers
const FULL_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const COC_HELPER_GLSL = `
float linDepth(float d, float nearP, float farP) {
  float z = d * 2.0 - 1.0;
  return (2.0 * nearP * farP) / max(0.0001, farP + nearP - z * (farP - nearP));
}
vec3 safeHdr3(vec3 v) {
  return vec3(
    v.r >= 0.0 && v.r < 64.0 ? v.r : 0.0,
    v.g >= 0.0 && v.g < 64.0 ? v.g : 0.0,
    v.b >= 0.0 && v.b < 64.0 ? v.b : 0.0
  );
}
// Signed CoC in [-1, +1]: negative = near foreground (in front of focusNear), 0 = crisp subject range [focusNear, focusFar], positive = far background.
float computeCoC(float d, float focusNear, float focusFar, float aperture, float nearBoost, float bgScale, float farP) {
  if (aperture <= 0.002) return 0.0;
  if (d >= focusNear && d <= focusFar) return 0.0;
  if (d < focusNear) {
    float relNear = (focusNear - d) / max(focusNear * 0.58, 1.2);
    float raw = -smoothstep(0.0, 0.85, relNear) * nearBoost;
    return clamp(raw * aperture, -1.0, 0.0);
  }
  if (bgScale <= 0.002) return 0.0;
  float relFar = (d - focusFar) / max(d, 1.0);
  if (d >= farP * 0.88) relFar = max(relFar, 0.78);
  float raw = smoothstep(0.0, 0.78, relFar) * bgScale;
  return clamp(raw * aperture, 0.0, 1.0);
}
`;

// ------------------------------------------------------------------ Pass 1: Half-Res HDR + Signed CoC Downsample (with near-priority edge preservation)
const COC_DS_FS = `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uFullRes;
uniform float uNear, uFar, uFocusNear, uFocusFar, uAperture, uNearBoost, uBgScale;
varying vec2 vUv;
${COC_HELPER_GLSL}

void main() {
  vec2 hpx = 0.5 / max(uFullRes, vec2(1.0));
  vec2 uv0 = clamp(vUv + vec2(-hpx.x, -hpx.y), vec2(0.0), vec2(1.0));
  vec2 uv1 = clamp(vUv + vec2( hpx.x, -hpx.y), vec2(0.0), vec2(1.0));
  vec2 uv2 = clamp(vUv + vec2(-hpx.x,  hpx.y), vec2(0.0), vec2(1.0));
  vec2 uv3 = clamp(vUv + vec2( hpx.x,  hpx.y), vec2(0.0), vec2(1.0));

  vec3 c0 = safeHdr3(texture2D(tColor, uv0).rgb);
  vec3 c1 = safeHdr3(texture2D(tColor, uv1).rgb);
  vec3 c2 = safeHdr3(texture2D(tColor, uv2).rgb);
  vec3 c3 = safeHdr3(texture2D(tColor, uv3).rgb);

  float d0 = linDepth(texture2D(tDepth, uv0).r, uNear, uFar);
  float d1 = linDepth(texture2D(tDepth, uv1).r, uNear, uFar);
  float d2 = linDepth(texture2D(tDepth, uv2).r, uNear, uFar);
  float d3 = linDepth(texture2D(tDepth, uv3).r, uNear, uFar);

  float k0 = computeCoC(d0, uFocusNear, uFocusFar, uAperture, uNearBoost, uBgScale, uFar);
  float k1 = computeCoC(d1, uFocusNear, uFocusFar, uAperture, uNearBoost, uBgScale, uFar);
  float k2 = computeCoC(d2, uFocusNear, uFocusFar, uAperture, uNearBoost, uBgScale, uFar);
  float k3 = computeCoC(d3, uFocusNear, uFocusFar, uAperture, uNearBoost, uBgScale, uFar);

  // Preserve nearest foreground CoC so thin foreground objects bleed cleanly without disappearing on downsample
  float minK = min(min(k0, k1), min(k2, k3));
  float avgK = 0.25 * (k0 + k1 + k2 + k3);
  float outK = minK < -0.05 ? minK : avgK;

  // Weight foreground or peak highlights cleanly so small fire dots/embers survive into bokeh discs!
  float w0 = 1.0 + max(0.0, -k0) * 3.0 + min(3.0, max(c0.r, max(c0.g, c0.b)) * 0.65);
  float w1 = 1.0 + max(0.0, -k1) * 3.0 + min(3.0, max(c1.r, max(c1.g, c1.b)) * 0.65);
  float w2 = 1.0 + max(0.0, -k2) * 3.0 + min(3.0, max(c2.r, max(c2.g, c2.b)) * 0.65);
  float w3 = 1.0 + max(0.0, -k3) * 3.0 + min(3.0, max(c3.r, max(c3.g, c3.b)) * 0.65);
  vec3 avgCol = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(0.001, w0 + w1 + w2 + w3);

  gl_FragColor = vec4(avgCol, outK * 0.5 + 0.5);
}
`;

// ------------------------------------------------------------------ Pass 2a & 2b: Separable Near-Field CoC Dilation (1/4 res, High tier only!)
// Spreads foreground CoC outward by maxBlur so foreground blur bleeds naturally OVER crisp background objects!
const NEAR_DILATE_FS = `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uDir;     // (stepU, 0) or (0, stepV)
uniform float uFirst;  // 1.0 = read encoded CoC from halfRt.a; 0.0 = read dilated near from nearRtA.r
varying vec2 vUv;

float readNear(vec2 uv) {
  vec4 s = texture2D(tSrc, clamp(uv, vec2(0.0), vec2(1.0)));
  if (uFirst > 0.5) {
    float coc = s.a * 2.0 - 1.0;
    return max(0.0, -coc);
  }
  return s.r;
}

void main() {
  float m = 0.0;
  float avg = 0.0;
  float wSum = 0.0;
  for (int i = -4; i <= 4; i++) {
    float fi = float(i);
    float n = readNear(vUv + uDir * fi);
    float falloff = 1.0 - abs(fi) * 0.08;
    m = max(m, n * falloff);
    float w = 1.0 - abs(fi) / 5.0;
    avg += n * w;
    wSum += w;
  }
  gl_FragColor = vec4(m, avg / max(wSum, 0.001), 0.0, 1.0);
}
`;

// ------------------------------------------------------------------ Pass 3: IGN-Rotated Vogel Polygonal Bokeh Gather + Foreground Bleed (Full Art Res!)
// High tier: 40-tap golden-angle Vogel disk mapped onto screen-aligned octagon / rounded-square aperture
//   with per-pixel Interleaved Gradient Noise (IGN) phase rotation -> ZERO horizontal striping, ZERO ring ghosting,
//   crisp bright-rimmed octagonal bokeh discs on true pinpoint highlights!
// Mid tier:  18-tap IGN-rotated polygonal disk, no foreground near-bleed dilation.
const DOF_BOKEH_FS = `
precision highp float;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tHalf;
uniform sampler2D tNear;
uniform vec2 uRes;
uniform float uNear, uFar, uFocusNear, uFocusFar, uAperture, uNearBoost, uBgScale;
uniform float uMaxBlur, uBokehShape, uBokehRim, uBokehHi;
uniform float uHighTier;
varying vec2 vUv;
${COC_HELPER_GLSL}

// Interleaved Gradient Noise (blue-noise-like per-pixel phase break — completely eliminates horizontal stripes & rings!)
float ignNoise(vec2 xy) {
  return fract(52.9829189 * fract(dot(xy, vec2(0.06711056, 0.00583715))));
}

// Screen-aligned polygonal aperture boundary: for ANY angle, (cos(a), sin(a)) * r * rPol(a) lies inside the exact same screen-aligned octagon/rounded-square!
vec2 shapeOffset(float angle, float ringR) {
  float ca = cos(angle);
  float sa = sin(angle);
  float ax = abs(ca);
  float ay = abs(sa);
  float rSq = 1.0 / max(max(ax, ay), 0.001);
  rSq = mix(1.0, min(rSq, 1.24), 0.72);
  float rOct = 1.0 / max(max(ax, ay), (ax + ay) * 0.70710678);
  float rPol = mix(rSq, rOct, uBokehShape);
  return vec2(ca, sa) * (ringR * rPol);
}

void main() {
  vec4 rawC = texture2D(tColor, vUv);
  vec3 c0 = safeHdr3(rawC.rgb);
  float d0 = linDepth(texture2D(tDepth, vUv).r, uNear, uFar);
  float cCoc = computeCoC(d0, uFocusNear, uFocusFar, uAperture, uNearBoost, uBgScale, uFar);
  float nearDil = uHighTier > 0.5 ? texture2D(tNear, vUv).r : max(0.0, -cCoc);

  // IRON FOCUS SHARPNESS: pixels strictly inside [focusNear, focusFar] with zero nearby foreground blur stay 100% untouched hard-edged voxels!
  if (abs(cCoc) < 0.015 && nearDil < 0.015) {
    gl_FragColor = vec4(c0, 0.0);
    return;
  }

  float scale = max(uRes.y / 720.0, 0.5);
  vec2 px = 1.0 / max(uRes, vec2(1.0));
  float maxR = uMaxBlur * scale;
  float bgR = max(0.0, cCoc) * maxR;
  float fgR = max(nearDil, max(0.0, -cCoc)) * maxR * 1.15;
  float rot = ignNoise(gl_FragCoord.xy) * 6.2831853;

  // 1) Background / In-Focus layer
  vec3 bgCol = c0;
  if (bgR > 0.35) {
    vec3 bgAcc = vec3(0.0);
    float bgW = 0.0;
    float cWt = max(0.32, 0.90 - uBokehRim * 0.42);
    bgAcc += c0 * cWt;
    bgW += cWt;

    if (uHighTier > 0.5) {
      // High tier: 40-tap IGN-rotated Vogel spiral inside fixed screen-aligned octagonal/rounded-square aperture!
      for (int i = 0; i < 40; i++) {
        float fi = float(i);
        float r = sqrt((fi + 0.5) / 40.0);
        float ang = fi * 2.39996323 + rot;
        vec2 off = shapeOffset(ang, r) * bgR * px;
        vec4 s = texture2D(tHalf, clamp(vUv + off, vec2(0.0), vec2(1.0)));
        vec3 sc = safeHdr3(s.rgb);
        float sCoc = s.a * 2.0 - 1.0;
        float valid = smoothstep(0.01, 0.12, sCoc) * smoothstep(cCoc - 0.42, cCoc - 0.04, sCoc);
        float wRim = mix(0.84 - uBokehRim * 0.22, 1.0 + uBokehRim * 0.72, smoothstep(0.66, 0.96, r));
        float hi = max(sc.r, max(sc.g, sc.b));
        // Only true bright emitters (>1.08 HDR: village lamps, embers, fire peaks, cloud lightning) gain bokeh highlight punch!
        float hiBoost = smoothstep(1.08, 2.55, hi) * uBokehHi * mix(1.4, 3.4, smoothstep(0.65, 0.98, r));
        float w = valid * wRim * (1.0 + hiBoost);
        bgAcc += sc * w;
        bgW += w;
      }
    } else {
      // Mid tier: 18-tap IGN-rotated Vogel disk
      for (int i = 0; i < 18; i++) {
        float fi = float(i);
        float r = sqrt((fi + 0.5) / 18.0);
        float ang = fi * 2.39996323 + rot;
        vec2 off = shapeOffset(ang, r) * bgR * px;
        vec4 s = texture2D(tHalf, clamp(vUv + off, vec2(0.0), vec2(1.0)));
        vec3 sc = safeHdr3(s.rgb);
        float sCoc = s.a * 2.0 - 1.0;
        float valid = smoothstep(0.01, 0.14, sCoc) * smoothstep(cCoc - 0.42, cCoc - 0.05, sCoc);
        float wRim = mix(0.86 - uBokehRim * 0.18, 1.0 + uBokehRim * 0.52, smoothstep(0.66, 0.96, r));
        float hi = max(sc.r, max(sc.g, sc.b));
        float hiBoost = smoothstep(1.08, 2.55, hi) * uBokehHi * 2.2;
        float w = valid * wRim * (1.0 + hiBoost);
        bgAcc += sc * w;
        bgW += w;
      }
    }
    vec3 gathered = bgAcc / max(bgW, 0.001);
    bgCol = mix(c0, gathered, smoothstep(0.02, 0.16, cCoc));
  }

  // 2) Foreground Bleed Layer (High tier: 32-tap IGN-rotated Vogel disk bleeding cleanly OVER crisp focused subject!)
  vec3 finalCol = bgCol;
  if (fgR > 0.35 && (uHighTier > 0.5 || cCoc < -0.02)) {
    vec3 fgAcc = vec3(0.0);
    float fgW = 0.0;
    float fgCov = 0.0;
    float maxCov = 1.0;
    if (cCoc < -0.02) {
      float cw = clamp(-cCoc * 2.2, 0.0, 1.0);
      fgAcc += c0 * cw;
      fgW += cw;
      fgCov += cw;
    }

    if (uHighTier > 0.5) {
      for (int i = 0; i < 32; i++) {
        float fi = float(i);
        float r = sqrt((fi + 0.5) / 32.0);
        float ang = fi * 2.39996323 + rot + 1.1;
        vec2 off = shapeOffset(ang, r) * fgR * px;
        vec4 s = texture2D(tHalf, clamp(vUv + off, vec2(0.0), vec2(1.0)));
        vec3 sc = safeHdr3(s.rgb);
        float sCoc = s.a * 2.0 - 1.0;
        float isFg = smoothstep(-0.02, -0.18, sCoc);
        float hi = max(sc.r, max(sc.g, sc.b));
        float hiW = 1.0 + smoothstep(1.10, 2.50, hi) * uBokehHi * 1.6;
        float rW = mix(1.12, 0.92, r);
        fgAcc += sc * isFg * hiW * rW;
        fgW += isFg * hiW * rW;
        fgCov += isFg * rW;
        maxCov += rW;
      }
    } else {
      // Mid tier: blur foreground pixels themselves only (zero bleed over background)
      for (int i = 0; i < 12; i++) {
        float fi = float(i);
        float r = sqrt((fi + 0.5) / 12.0);
        float ang = fi * 2.39996323 + rot + 1.1;
        vec2 off = shapeOffset(ang, r) * fgR * px;
        vec4 s = texture2D(tHalf, clamp(vUv + off, vec2(0.0), vec2(1.0)));
        vec3 sc = safeHdr3(s.rgb);
        float sCoc = s.a * 2.0 - 1.0;
        float isFg = smoothstep(-0.02, -0.18, sCoc);
        fgAcc += sc * isFg;
        fgW += isFg;
        fgCov += isFg;
        maxCov += 1.0;
      }
    }

    if (fgW > 0.01) {
      vec3 fgCol = fgAcc / fgW;
      float alpha = clamp((fgCov / max(maxCov, 1.0)) * 2.15, 0.0, 1.0);
      float centerFg = smoothstep(-0.02, -0.22, cCoc);
      float bleedA = uHighTier > 0.5 ? max(centerFg, alpha * smoothstep(0.02, 0.24, nearDil)) : centerFg;
      finalCol = mix(bgCol, fgCol, clamp(bleedA, 0.0, 1.0));
    }
  }

  gl_FragColor = vec4(finalCol, clamp(max(abs(cCoc), nearDil), 0.0, 1.0));
}
`;

// ------------------------------------------------------------------ Pass 4a: True-Emitter Dual-Tint Halation + Anamorphic Bright Extract (1/4 res)
// STRICTLY selects real light sources ONLY (fire, embers, lamps, lightning bolts, lightning-lit cloud cores).
// Lit diffuse surfaces (sandstone, beige roof planks, rock pillar, sunlit cloud crests) produce ZERO halation!
const HALO_EXTRACT_FS = `
precision highp float;
uniform sampler2D tHdr;
uniform float uThresh;
uniform float uHaloStr;
uniform float uAnaStr;
uniform float uAnaY;
varying vec2 vUv;

vec3 safeHdr3(vec3 v) {
  return vec3(
    v.r >= 0.0 && v.r < 64.0 ? v.r : 0.0,
    v.g >= 0.0 && v.g < 64.0 ? v.g : 0.0,
    v.b >= 0.0 && v.b < 64.0 ? v.b : 0.0
  );
}

void main() {
  vec3 c = safeHdr3(texture2D(tHdr, vUv).rgb);
  float peak = max(c.r, max(c.g, c.b));
  float minCh = min(c.r, min(c.g, c.b));

  // 1) True warm light sources (fire fronts, flames, embers, village lanterns):
  //    Either vivid HDR warm peak (> uThresh) OR saturated fire-spectrum emitter (R >> B and R > G * 1.38).
  //    Lit beige roofs / lit stone have R ~ 0.8..1.25 and R/B ~ 1.4..2.0 -> strictly rejected!
  float warmRatio = c.r / max(c.b, 0.02);
  float rgRatio = c.r / max(c.g, 0.02);
  float isFireHigh = smoothstep(max(1.36, uThresh), max(1.90, uThresh + 0.55), c.r) * smoothstep(1.65, 2.80, warmRatio);
  float isFireChroma = smoothstep(1.12, 1.58, c.r) * smoothstep(4.2, 7.8, warmRatio) * smoothstep(1.38, 2.05, rgRatio);
  float warmSrc = max(isFireHigh, isFireChroma);

  // 2) True cold light sources (lightning bolts, ground arcs, staff tip, lightning-lit cloud cores):
  //    Either high HDR neutral/cool lightning core (peak > 1.48, B >= 0.92 * R) OR electric violet cloud core (B > 0.95, B > 2.0 * R).
  float coolRatio = c.b / max(c.r, 0.02);
  float isBoltCore = smoothstep(1.42, 1.95, peak) * smoothstep(0.90, 1.10, coolRatio);
  float isCloudCore = smoothstep(0.95, 1.75, c.b) * smoothstep(2.0, 3.6, coolRatio);
  float coolSrc = max(isBoltCore, isCloudCore);

  float srcGate = clamp(max(warmSrc, coolSrc), 0.0, 1.0);
  if (srcGate <= 0.002) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float energyBase = max(max(0.0, peak - 1.05), isFireChroma * max(0.0, c.r - 0.85) + isCloudCore * max(0.0, c.b - 0.72));
  // Give lightning bolts a rich cold-violet optical aura so Hero Hold & strike bolts visibly radiate cold light!
  float boltAuraBoost = 1.0 + isBoltCore * 1.15;
  float e = (energyBase / (1.0 + energyBase * 0.34)) * srcGate * boltAuraBoost;

  // Dual film halation tint: fire -> warm orange-red, lightning -> cold electric violet-white!
  float warmK = warmSrc / max(0.001, warmSrc + coolSrc);
  vec3 warmTint = vec3(1.24, 0.42, 0.10);
  vec3 coolTint = vec3(0.84, 0.78, 1.56);
  vec3 haloRgb = mix(coolTint, warmTint, warmK) * e * uHaloStr;

  // Alpha channel carries ultra-bright lightning bolt core ONLY (rejects lit clouds & warm fire!) for razor-thin anamorphic streak!
  float anaMask = 0.0;
  if (uAnaStr > 0.002) {
    float yGate = uAnaY < 0.0 ? 1.0 : exp(-pow((vUv.y - uAnaY) / 0.11, 2.0));
    float coolBolt = smoothstep(0.18, -0.02, (c.r - c.b) / max(peak, 0.001));
    float boltCore = smoothstep(0.85, 1.45, minCh) * smoothstep(1.25, 1.95, peak);
    anaMask = boltCore * coolBolt * yGate * uAnaStr;
  }
  gl_FragColor = vec4(haloRgb, clamp(anaMask, 0.0, 3.0));
}
`;

// ------------------------------------------------------------------ Pass 4b: Wide Soft Separable Blur for Halation + Long Thin Horizontal Anamorphic Streak (1/4 res)
const HALO_BLUR_FS = `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uStep;      // (du, 0) or (0, dv) for wide halation
uniform float uDoAna;    // 1.0 on Horizontal pass -> stretches alpha into a razor-thin long horizontal flare!
varying vec2 vUv;

void main() {
  // 13-tap wide Gaussian kernel for silky wide film halation
  vec3 acc = vec3(0.0);
  float wSum = 0.0;
  for (int i = -6; i <= 6; i++) {
    float fi = float(i);
    float w = exp(-(fi * fi) / 14.0);
    vec2 uv = clamp(vUv + uStep * (fi * 1.85), vec2(0.0), vec2(1.0));
    acc += texture2D(tSrc, uv).rgb * w;
    wSum += w;
  }
  vec3 halo = acc / max(wSum, 0.001);

  float ana = 0.0;
  if (uDoAna > 0.5) {
    // Stage-1 tight continuous horizontal pre-stretch (step 2.0 quarter-px = 100% overlap, ZERO dotted copies!)
    float aAcc = 0.0;
    float aW = 0.0;
    for (int i = -8; i <= 8; i++) {
      float fi = float(i);
      float w = exp(-abs(fi) * 0.24);
      vec2 uv = clamp(vUv + vec2(uStep.x * fi * 2.0, 0.0), vec2(0.0), vec2(1.0));
      aAcc += texture2D(tSrc, uv).a * w;
      aW += w;
    }
    ana = aAcc / max(aW, 0.001);
  } else {
    // Vertical pass keeps anamorphic streak razor-thin vertically (3 tight vertical taps!)
    float a0 = texture2D(tSrc, vUv).a;
    float aU = texture2D(tSrc, clamp(vUv + vec2(0.0, uStep.y * 0.55), vec2(0.0), vec2(1.0))).a;
    float aD = texture2D(tSrc, clamp(vUv - vec2(0.0, uStep.y * 0.55), vec2(0.0), vec2(1.0))).a;
    ana = a0 * 0.72 + (aU + aD) * 0.14;
  }

  gl_FragColor = vec4(halo, ana);
}
`;

// ------------------------------------------------------------------ Pass 4c: Additive Halation + Stage-2 Continuous Anamorphic Horizontal Streak Composite onto HDR buffer
const HALO_ADD_FS = `
precision highp float;
uniform sampler2D tHalo;
uniform float uHaloGain;
uniform float uAnaGain;
varying vec2 vUv;

void main() {
  vec4 h = texture2D(tHalo, vUv);
  // Stage-2 cascaded horizontal stretch across +/-28% screen width -> 100% smooth continuous razor-thin anamorphic flare (zero dotted gaps!)
  float anaStreak = 0.0;
  if (uAnaGain > 0.002) {
    float aSum = 0.0;
    for (int i = -6; i <= 6; i++) {
      float fi = float(i);
      float w = exp(-abs(fi) * 0.34);
      aSum += texture2D(tHalo, clamp(vUv + vec2(fi * 0.044, 0.0), vec2(0.0), vec2(1.0))).a * w;
    }
    anaStreak = aSum * 0.36;
  }
  vec3 anaCol = vec3(0.76, 0.72, 1.38) * anaStreak * uAnaGain;
  vec3 outCol = h.rgb * uHaloGain + anaCol;
  gl_FragColor = vec4(outCol, 0.0);
}
`;

// ------------------------------------------------------------------ Pass 5: Native-Res Cinema Lens Finish Pass (ALL Tiers!)
// Shockwave refraction, pixel-grid stepped heat haze, edge-masked vertical speed blur,
// low-tier tilt-shift fallback, radial edge chromatic aberration, 12fps shadow-weighted film grain,
// ultra-subtle corner vignette, and eased cinema letterbox bars.
const CINE_FINISH_FS = `
precision highp float;
uniform sampler2D tLdr;
uniform vec2 uRes;
uniform float uTime;
uniform float uTier;       // 2.0 = High, 1.0 = Mid, 0.0 = Low
uniform float uAperture;   // used by Low-tier screen-band tilt-shift fallback
uniform float uHeatHaze;
uniform vec4 uShock;       // xy = center UV, z = radius (in screen-height units), w = amp
uniform float uShockWidth;
uniform float uSpeedBlur;
uniform vec2 uSpeedCenter;
uniform float uGrain;
uniform float uVignette;
uniform float uChroma;
uniform float uLetterbox;
varying vec2 vUv;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  // 9. Eased Cinema Letterbox Bars (pure black crisp framing, 7.5% screen height <= 9% so hero & subject sit cleanly inside frame!)
  float barH = uLetterbox * 0.075;
  if (barH > 0.0005 && (vUv.y < barH || vUv.y > 1.0 - barH)) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec2 px = 1.0 / max(uRes, vec2(1.0));
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 uv = vUv;
  float shockRingMask = 0.0;

  // 6. Refractive Expanding Shockwave Ring (pushes image 1-3px outward/back as ring passes!)
  if (uShock.w > 0.0005 && uShock.z > 0.001) {
    vec2 diff = vUv - uShock.xy;
    vec2 diffAsp = vec2(diff.x * aspect, diff.y);
    float dist = length(diffAsp);
    float ringDelta = dist - uShock.z;
    float w = max(0.015, uShockWidth);
    float rw = ringDelta / w;
    float band = exp(-(rw * rw));
    if (band > 0.01) {
      vec2 dir = dist > 0.0001 ? (diffAsp / dist) : vec2(0.0, 1.0);
      // Push outward ahead of crest, pull slightly back behind crest (classic shock refraction wave!)
      float wave = sin(clamp(ringDelta / w, -1.57, 1.57) * 2.0) * band;
      vec2 offset = vec2(dir.x / aspect, dir.y) * (wave * uShock.w);
      uv = clamp(uv + offset, vec2(0.0), vec2(1.0));
      shockRingMask = band * clamp(uShock.w * 42.0, 0.0, 1.0);
    }
  }

  // 5. Pixel-Grid Stepped Heat Haze above Fire (High tier only — stepped on discrete pixel grid, NOT smooth water ripples!)
  if (uTier > 1.5 && uHeatHaze > 0.005) {
    float cellPx = max(2.0, floor(uRes.y / 260.0 + 0.5));
    vec2 cell = floor(gl_FragCoord.xy / cellPx);
    float tStep = floor(uTime * 12.0);
    // Probe color slightly below current pixel to gate heat shimmer strictly above glowing fire regions!
    vec3 belowA = texture2D(tLdr, clamp(uv - vec2(0.0, px.y * 14.0), vec2(0.0), vec2(1.0))).rgb;
    vec3 belowB = texture2D(tLdr, clamp(uv - vec2(0.0, px.y * 36.0), vec2(0.0), vec2(1.0))).rgb;
    float fireW = max(
      smoothstep(0.18, 0.55, belowA.r - belowA.b) * smoothstep(0.32, 0.72, belowA.r),
      smoothstep(0.18, 0.55, belowB.r - belowB.b) * smoothstep(0.32, 0.72, belowB.r) * 0.85
    );
    if (fireW > 0.04) {
      float nX = hash12(vec2(cell.x * 0.37, floor(cell.y * 0.5 - tStep * 0.9)));
      float nY = hash12(vec2(cell.x * 0.51 + 19.0, floor(cell.y * 0.5 - tStep * 1.1)));
      // Strictly discrete integer pixel-grid steps (-1, 0, +1 cell) -> crisp pixel shimmer!
      float dx = floor((nX * 2.0 - 1.0) * 1.65 + 0.5);
      float dy = floor((nY * 2.0 - 1.0) * 1.45 + 0.5);
      uv = clamp(uv + vec2(dx, dy) * px * cellPx * uHeatHaze * fireW, vec2(0.0), vec2(1.0));
    }
  }

  vec3 col = texture2D(tLdr, uv).rgb;

  // Low-Tier Tilt-Shift Fallback (upper & lower bands softly blurred, center band stays crisp!)
  if (uTier < 0.5 && uAperture > 0.01) {
    float band = smoothstep(0.20, 0.48, abs(vUv.y - 0.50)) * clamp(uAperture, 0.0, 1.0);
    if (band > 0.01) {
      float scale = max(uRes.y / 720.0, 0.5);
      vec2 br = px * (5.0 * scale * band);
      vec3 acc = col * 0.24;
      acc += texture2D(tLdr, clamp(uv + vec2( br.x,  0.0), vec2(0.0), vec2(1.0))).rgb * 0.11;
      acc += texture2D(tLdr, clamp(uv + vec2(-br.x,  0.0), vec2(0.0), vec2(1.0))).rgb * 0.11;
      acc += texture2D(tLdr, clamp(uv + vec2( 0.0,  br.y), vec2(0.0), vec2(1.0))).rgb * 0.11;
      acc += texture2D(tLdr, clamp(uv + vec2( 0.0, -br.y), vec2(0.0), vec2(1.0))).rgb * 0.11;
      acc += texture2D(tLdr, clamp(uv + vec2( br.x,  br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.08;
      acc += texture2D(tLdr, clamp(uv + vec2(-br.x,  br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.08;
      acc += texture2D(tLdr, clamp(uv + vec2( br.x, -br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.08;
      acc += texture2D(tLdr, clamp(uv + vec2(-br.x, -br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.08;
      col = mix(col, acc, band * 0.92);
    }
  }

  // 7. Edge-Masked Vertical Speed Blur (High tier only — periphery streaks vertically while central terrace & pillar stay sharp!)
  if (uTier > 1.5 && uSpeedBlur > 0.005) {
    vec2 sc = (vUv - uSpeedCenter) * vec2(1.18, 0.80);
    float edgeK = smoothstep(0.19, 0.58, length(sc)) * uSpeedBlur;
    if (edgeK > 0.01) {
      float spanY = px.y * (18.0 * max(uRes.y / 720.0, 0.5) * edgeK);
      vec3 acc = col * 0.22;
      acc += texture2D(tLdr, clamp(uv + vec2(0.0,  spanY * 0.25), vec2(0.0), vec2(1.0))).rgb * 0.14;
      acc += texture2D(tLdr, clamp(uv - vec2(0.0,  spanY * 0.25), vec2(0.0), vec2(1.0))).rgb * 0.14;
      acc += texture2D(tLdr, clamp(uv + vec2(0.0,  spanY * 0.52), vec2(0.0), vec2(1.0))).rgb * 0.11;
      acc += texture2D(tLdr, clamp(uv - vec2(0.0,  spanY * 0.52), vec2(0.0), vec2(1.0))).rgb * 0.11;
      acc += texture2D(tLdr, clamp(uv + vec2(0.0,  spanY * 0.80), vec2(0.0), vec2(1.0))).rgb * 0.08;
      acc += texture2D(tLdr, clamp(uv - vec2(0.0,  spanY * 0.80), vec2(0.0), vec2(1.0))).rgb * 0.08;
      acc += texture2D(tLdr, clamp(uv + vec2(0.0,  spanY * 1.10), vec2(0.0), vec2(1.0))).rgb * 0.06;
      acc += texture2D(tLdr, clamp(uv - vec2(0.0,  spanY * 1.10), vec2(0.0), vec2(1.0))).rgb * 0.06;
      col = mix(col, acc, clamp(edgeK * 1.15, 0.0, 0.92));
    }
  }

  // 8a. Radial Edge Chromatic Aberration (pulsed 1-2 frames on lightning impacts + subtle dispersion on shockwave crest!)
  float totalChroma = uChroma + shockRingMask * 0.22;
  if (totalChroma > 0.003) {
    vec2 fromC = vUv - 0.5;
    float edgeR = length(fromC * vec2(1.0, 0.92));
    float caMag = totalChroma * (0.25 + 1.35 * pow(clamp(edgeR * 1.85, 0.0, 1.0), 1.65));
    vec2 caOff = fromC * (caMag * 0.014);
    col.r = texture2D(tLdr, clamp(uv + caOff, vec2(0.0), vec2(1.0))).r;
    col.b = texture2D(tLdr, clamp(uv - caOff, vec2(0.0), vec2(1.0))).b;
  }

  // Subtle refractive catch-light along the expanding shockwave crest so the ring reads crisply in stills & motion
  if (shockRingMask > 0.05) {
    col = clamp(col + vec3(0.09, 0.085, 0.14) * shockRingMask * 0.55, 0.0, 1.0);
  }

  // 8b. Ultra-Subtle Cinema Corner Vignette (never clouds or grays out the frame!)
  if (uVignette > 0.002) {
    vec2 q = (vUv - 0.5) * vec2(aspect * 0.62, 1.0);
    float vig = smoothstep(0.42, 0.98, length(q));
    col *= 1.0 - uVignette * vig * 0.55;
  }

  // 8c. Fine 12-fps Shadow-Weighted Film Grain (more visible in shadows, minimal in highlights, zero muddy lift!)
  if (uGrain > 0.002) {
    float t12 = floor(uTime * 12.0);
    vec2 gPos = floor(gl_FragCoord.xy) + vec2(t12 * 17.3, t12 * 31.7);
    float g1 = hash12(gPos);
    float g2 = hash12(gPos + vec2(43.1, 19.7));
    float triNoise = (g1 + g2 - 1.0); // triangular [-1, +1] organic silver-halide distribution
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float shadowWeight = 1.0 - smoothstep(0.18, 0.88, lum) * 0.72;
    col = clamp(col + vec3(triNoise * uGrain * 0.055 * shadowWeight), 0.0, 1.0);
  } else {
    // Invisible sub-LSB triangular dither (< 1/255) breaks 8-bit dark-sky contour banding when grain is off
    float rA = fract(0.7548776662 * gl_FragCoord.x + 0.5698402909 * gl_FragCoord.y);
    float rB = fract(0.7548776662 * (gl_FragCoord.x + 37.0) + 0.5698402909 * (gl_FragCoord.y + 19.0));
    col = clamp(col + vec3((rA + rB - 1.0) * (0.85 / 255.0)), 0.0, 1.0);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

// ------------------------------------------------------------------ Pass 3b: Out-of-Focus-Only 3x3 Tent Micro-Smooth + Copy Blit (DOF -> srcRt, ZERO feedback loop!)
// Reads blurAmt from dofRt.a (written by DOF_BOKEH_FS) — NEVER binds srcRt.depthTexture while writing to srcRt!
// Strictly ZERO filtering on in-focus subject pixels (blurAmt < 0.05); neighbor-gated tent settles IGN grain in bokeh zones cleanly!
const COPY_FS = `
precision highp float;
uniform sampler2D tSrc;
uniform vec2 uRes;
uniform float uHighTier;
varying vec2 vUv;

void main() {
  vec4 c = texture2D(tSrc, vUv);
  if (uHighTier < 0.5 || c.a < 0.05) {
    gl_FragColor = vec4(c.rgb, 1.0);
    return;
  }
  vec2 px = 1.0 / max(uRes, vec2(1.0));
  vec3 acc = c.rgb * 0.36;
  float wSum = 0.36;

  vec4 s0 = texture2D(tSrc, clamp(vUv + vec2( px.x,  0.0), vec2(0.0), vec2(1.0))); float w0 = 0.10 * smoothstep(0.02, 0.14, s0.a); acc += s0.rgb * w0; wSum += w0;
  vec4 s1 = texture2D(tSrc, clamp(vUv + vec2(-px.x,  0.0), vec2(0.0), vec2(1.0))); float w1 = 0.10 * smoothstep(0.02, 0.14, s1.a); acc += s1.rgb * w1; wSum += w1;
  vec4 s2 = texture2D(tSrc, clamp(vUv + vec2( 0.0,  px.y), vec2(0.0), vec2(1.0))); float w2 = 0.10 * smoothstep(0.02, 0.14, s2.a); acc += s2.rgb * w2; wSum += w2;
  vec4 s3 = texture2D(tSrc, clamp(vUv + vec2( 0.0, -px.y), vec2(0.0), vec2(1.0))); float w3 = 0.10 * smoothstep(0.02, 0.14, s3.a); acc += s3.rgb * w3; wSum += w3;
  vec4 s4 = texture2D(tSrc, clamp(vUv + vec2( px.x,  px.y), vec2(0.0), vec2(1.0))); float w4 = 0.06 * smoothstep(0.02, 0.14, s4.a); acc += s4.rgb * w4; wSum += w4;
  vec4 s5 = texture2D(tSrc, clamp(vUv + vec2(-px.x,  px.y), vec2(0.0), vec2(1.0))); float w5 = 0.06 * smoothstep(0.02, 0.14, s5.a); acc += s5.rgb * w5; wSum += w5;
  vec4 s6 = texture2D(tSrc, clamp(vUv + vec2( px.x, -px.y), vec2(0.0), vec2(1.0))); float w6 = 0.06 * smoothstep(0.02, 0.14, s6.a); acc += s6.rgb * w6; wSum += w6;
  vec4 s7 = texture2D(tSrc, clamp(vUv + vec2(-px.x, -px.y), vec2(0.0), vec2(1.0))); float w7 = 0.06 * smoothstep(0.02, 0.14, s7.a); acc += s7.rgb * w7; wSum += w7;

  vec3 smoothCol = acc / max(wSum, 0.001);
  float k = smoothstep(0.06, 0.24, c.a) * 0.88;
  gl_FragColor = vec4(mix(c.rgb, smoothCol, k), 1.0);
}
`;

export class CineLensPass {
  private quadGeo = new THREE.PlaneGeometry(2, 2);
  private orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  private cocMat: THREE.ShaderMaterial;
  private nearMat: THREE.ShaderMaterial;
  private bokehMat: THREE.ShaderMaterial;
  private copyMat: THREE.ShaderMaterial;
  private haloExMat: THREE.ShaderMaterial;
  private haloBlurMat: THREE.ShaderMaterial;
  private haloAddMat: THREE.ShaderMaterial;
  private finishMat: THREE.ShaderMaterial;

  private cocScene = new THREE.Scene();
  private nearScene = new THREE.Scene();
  private bokehScene = new THREE.Scene();
  private copyScene = new THREE.Scene();
  private haloExScene = new THREE.Scene();
  private haloBlurScene = new THREE.Scene();
  private haloAddScene = new THREE.Scene();
  private finishScene = new THREE.Scene();

  private halfRt: THREE.WebGLRenderTarget | null = null;
  private nearRtA: THREE.WebGLRenderTarget | null = null;
  private nearRtB: THREE.WebGLRenderTarget | null = null;
  private dofRt: THREE.WebGLRenderTarget | null = null;
  private haloRtA: THREE.WebGLRenderTarget | null = null;
  private haloRtB: THREE.WebGLRenderTarget | null = null;
  private ldrRt: THREE.WebGLRenderTarget | null = null;

  private lastW = 0;
  private lastH = 0;
  private lastHdr = false;
  private upgradedWebGL2 = false;
  private ready = false;
  private prewarmPromise: Promise<void> | null = null;
  private camFwdTmp = new THREE.Vector3();
  private toTargetTmp = new THREE.Vector3();

  constructor() {
    const mk = (fs: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
      new THREE.ShaderMaterial({
        vertexShader: FULL_VS,
        fragmentShader: fs,
        depthTest: false,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        uniforms,
        ...extra,
      });

    this.cocMat = mk(COC_DS_FS, {
      tColor: { value: null },
      tDepth: { value: null },
      uFullRes: { value: new THREE.Vector2(1280, 720) },
      uNear: { value: 0.1 },
      uFar: { value: 400 },
      uFocusNear: { value: 38 },
      uFocusFar: { value: 52 },
      uAperture: { value: 0 },
      uNearBoost: { value: 1.35 },
      uBgScale: { value: 1.0 },
    });
    this.addQuad(this.cocScene, this.cocMat);

    this.nearMat = mk(NEAR_DILATE_FS, {
      tSrc: { value: null },
      uDir: { value: new THREE.Vector2() },
      uFirst: { value: 1 },
    });
    this.addQuad(this.nearScene, this.nearMat);

    this.bokehMat = mk(DOF_BOKEH_FS, {
      tColor: { value: null },
      tDepth: { value: null },
      tHalf: { value: null },
      tNear: { value: null },
      uRes: { value: new THREE.Vector2(1280, 720) },
      uNear: { value: 0.1 },
      uFar: { value: 400 },
      uFocusNear: { value: 38 },
      uFocusFar: { value: 52 },
      uAperture: { value: 0 },
      uNearBoost: { value: 1.35 },
      uBgScale: { value: 1.0 },
      uMaxBlur: { value: 14 },
      uBokehShape: { value: 0.85 },
      uBokehRim: { value: 0.55 },
      uBokehHi: { value: 1.45 },
      uHighTier: { value: 1 },
    });
    this.addQuad(this.bokehScene, this.bokehMat);

    this.copyMat = mk(COPY_FS, {
      tSrc: { value: null },
      uRes: { value: new THREE.Vector2(1280, 720) },
      uHighTier: { value: 1 },
    }, { blending: THREE.NoBlending });
    this.addQuad(this.copyScene, this.copyMat);

    this.haloExMat = mk(HALO_EXTRACT_FS, {
      tHdr: { value: null },
      uThresh: { value: 0.90 },
      uHaloStr: { value: 0 },
      uAnaStr: { value: 0 },
      uAnaY: { value: -1 },
    });
    this.addQuad(this.haloExScene, this.haloExMat);

    this.haloBlurMat = mk(HALO_BLUR_FS, {
      tSrc: { value: null },
      uStep: { value: new THREE.Vector2() },
      uDoAna: { value: 0 },
    });
    this.addQuad(this.haloBlurScene, this.haloBlurMat);

    this.haloAddMat = mk(HALO_ADD_FS, {
      tHalo: { value: null },
      uHaloGain: { value: 0.36 },
      uAnaGain: { value: 0.88 },
    }, {
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.AddEquation,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    this.addQuad(this.haloAddScene, this.haloAddMat);

    this.finishMat = mk(CINE_FINISH_FS, {
      tLdr: { value: null },
      uRes: { value: new THREE.Vector2(1280, 720) },
      uTime: { value: 0 },
      uTier: { value: 2 },
      uAperture: { value: 0 },
      uHeatHaze: { value: 0 },
      uShock: { value: new THREE.Vector4(0.5, 0.5, 0, 0) },
      uShockWidth: { value: 0.085 },
      uSpeedBlur: { value: 0 },
      uSpeedCenter: { value: new THREE.Vector2(0.48, 0.55) },
      uGrain: { value: 0 },
      uVignette: { value: 0 },
      uChroma: { value: 0 },
      uLetterbox: { value: 0 },
    });
    this.addQuad(this.finishScene, this.finishMat);
  }

  private addQuad(sc: THREE.Scene, mat: THREE.ShaderMaterial) {
    const m = new THREE.Mesh(this.quadGeo, mat);
    m.frustumCulled = false;
    sc.add(m);
  }

  /**
   * On WebGL2 (desktop ANGLE / D3D11 / FXC), upgrade loop-sampling shaders to GLSL3 `textureLod(..., 0.0)`
   * so FXC never emits `warning X3595: gradient instruction used in a loop with varying iteration`.
   * WebGL1 keeps the pure GLSL ES 1.00 path intact with zero extension requirement!
   */
  private upgradeWebGL2Shaders(renderer: THREE.WebGLRenderer) {
    if (this.upgradedWebGL2 || !renderer.capabilities.isWebGL2) return;
    this.upgradedWebGL2 = true;
    const vs3 = `out vec2 vUv;\nvoid main() {\n  vUv = uv;\n  gl_Position = vec4(position.xy, 0.0, 1.0);\n}`;
    const toGlsl3Lod = (fs1: string) => {
      let s = fs1
        .replace(/varying\s+vec2\s+vUv\s*;/, 'in vec2 vUv;\nout vec4 pc_fragColor;')
        .replace(/gl_FragColor/g, 'pc_fragColor')
        .replace(/texture2D\s*\(/g, 'texLod0(');
      const helper = 'vec4 texLod0(sampler2D s, vec2 uv) { return textureLod(s, uv, 0.0); }\n';
      s = s.replace(/precision\s+highp\s+float\s*;/, 'precision highp float;\n' + helper);
      return s;
    };
    for (const mat of [this.nearMat, this.bokehMat, this.haloBlurMat, this.haloAddMat, this.finishMat]) {
      mat.glslVersion = THREE.GLSL3;
      mat.vertexShader = vs3;
      mat.fragmentShader = toGlsl3Lod(mat.fragmentShader);
      mat.needsUpdate = true;
    }
  }

  /** Whether all CineLens shaders have finished compiling (async or sync). */
  isReady(): boolean {
    return this.ready;
  }

  /**
   * Precompile CineLens shaders ahead of the first cutscene so cutscene entry never stalls the main thread.
   * Uses KHR_parallel_shader_compile when available, falling back to sync compile during loading blade.
   */
  prewarm(renderer: THREE.WebGLRenderer, targetRt: THREE.WebGLRenderTarget, hdr: boolean): Promise<void> | void {
    if (this.ready) return;
    if (this.prewarmPromise) return this.prewarmPromise;
    this.upgradeWebGL2Shaders(renderer);
    this.ensureTargets(Math.max(4, targetRt.width), Math.max(4, targetRt.height), hdr);
    // Bind valid texture objects so WebGL shader compilation/validation has complete samplers.
    const tex = targetRt.texture;
    const dep = targetRt.depthTexture ?? tex;
    this.cocMat.uniforms.tColor.value = tex;
    this.cocMat.uniforms.tDepth.value = dep;
    this.nearMat.uniforms.tSrc.value = this.halfRt?.texture ?? tex;
    this.bokehMat.uniforms.tColor.value = tex;
    this.bokehMat.uniforms.tDepth.value = dep;
    this.bokehMat.uniforms.tHalf.value = this.halfRt?.texture ?? tex;
    this.bokehMat.uniforms.tNear.value = this.nearRtB?.texture ?? tex;
    this.copyMat.uniforms.tSrc.value = this.dofRt?.texture ?? tex;
    this.haloExMat.uniforms.tHdr.value = tex;
    this.haloBlurMat.uniforms.tSrc.value = this.haloRtA?.texture ?? tex;
    this.haloAddMat.uniforms.tHalo.value = this.haloRtA?.texture ?? tex;
    this.finishMat.uniforms.tLdr.value = this.ldrRt?.texture ?? tex;

    const tier = CINE_LENS.effectiveTier(renderer);
    const hasParallel = renderer.extensions.has('KHR_parallel_shader_compile');
    const rtScenes = hasParallel || tier !== 'low'
      ? [this.cocScene, this.nearScene, this.bokehScene, this.copyScene, this.haloExScene, this.haloBlurScene, this.haloAddScene]
      : [];
    const prev = renderer.getRenderTarget();
    try {
      const jobs: Array<Promise<unknown>> = [];
      // Render-target passes compile for srgb-linear (offscreen RT), whereas finishScene renders
      // directly to the screen (null target -> srgb outputColorSpace) so it MUST compile with null target!
      if (rtScenes.length > 0) {
        renderer.setRenderTarget(targetRt);
        for (const sc of rtScenes) {
          if (hasParallel) jobs.push(compileWarmup(renderer, sc, this.orthoCam));
          else renderer.compile(sc, this.orthoCam);
        }
      }
      renderer.setRenderTarget(null);
      if (hasParallel) jobs.push(compileWarmup(renderer, this.finishScene, this.orthoCam));
      else renderer.compile(this.finishScene, this.orthoCam);

      if (hasParallel) {
        this.prewarmPromise = Promise.all(jobs).then(
          () => { this.ready = true; },
          () => { this.ready = true; },
        );
        return this.prewarmPromise;
      }
      this.ready = true;
    } finally {
      renderer.setRenderTarget(prev);
    }
  }

  private ensureTargets(w: number, h: number, hdr: boolean) {
    if (this.dofRt && this.lastW === w && this.lastH === h && this.lastHdr === hdr) return;
    this.lastW = w;
    this.lastH = h;
    this.lastHdr = hdr;
    const type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const hw = Math.max(4, Math.round(w / 2));
    const hh = Math.max(4, Math.round(h / 2));
    const qw = Math.max(4, Math.round(w / 4));
    const qh = Math.max(4, Math.round(h / 4));

    const mkRt = (rw: number, rh: number, t: THREE.TextureDataType) =>
      new THREE.WebGLRenderTarget(rw, rh, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: false,
        stencilBuffer: false,
        generateMipmaps: false,
        type: t,
      });

    this.halfRt?.dispose();
    this.nearRtA?.dispose();
    this.nearRtB?.dispose();
    this.dofRt?.dispose();
    this.haloRtA?.dispose();
    this.haloRtB?.dispose();
    this.ldrRt?.dispose();

    this.halfRt = mkRt(hw, hh, type);
    this.nearRtA = mkRt(qw, qh, THREE.UnsignedByteType);
    this.nearRtB = mkRt(qw, qh, THREE.UnsignedByteType);
    this.dofRt = mkRt(w, h, type);
    this.haloRtA = mkRt(qw, qh, type);
    this.haloRtB = mkRt(qw, qh, type);
    this.ldrRt = mkRt(w, h, THREE.UnsignedByteType);
  }

  /** Resolve live focus distance (follows focusTargetPos if set, otherwise uses cfg.focusDist). */
  resolveFocusDist(camera: THREE.PerspectiveCamera, p: CineLensParams): number {
    if (CINE_LENS.focusTargetPos && !CINE_LENS.manualOverride?.focusDist) {
      camera.getWorldDirection(this.camFwdTmp);
      this.toTargetTmp.subVectors(CINE_LENS.focusTargetPos, camera.position);
      const proj = this.toTargetTmp.dot(this.camFwdTmp);
      if (proj > 0.5) return proj;
    }
    return Math.max(0.5, p.focusDist);
  }

  /** Resolve live crisp focus range [focusNear, focusFar] (uses explicit focusNear/focusFar band when set, else symmetric focusRange around focusDist). */
  resolveFocusBand(camera: THREE.PerspectiveCamera, p: CineLensParams): { focusNear: number; focusFar: number; focusDist: number } {
    const manualSingle = CINE_LENS.manualOverride?.focusDist != null && CINE_LENS.manualOverride?.focusNear == null && CINE_LENS.manualOverride?.focusFar == null;
    if (!manualSingle && p.focusNear > 0 && p.focusFar > p.focusNear) {
      return { focusNear: p.focusNear, focusFar: p.focusFar, focusDist: 0.5 * (p.focusNear + p.focusFar) };
    }
    const d = this.resolveFocusDist(camera, p);
    const half = Math.max(0.4, d * Math.max(0.02, p.focusRange));
    return { focusNear: Math.max(0.4, d - half), focusFar: d + half, focusDist: d };
  }

  /**
   * Stage A (HDR DOF Pre-Pass): runs Depth of Field + Shaped Polygonal Bokeh on `srcRt`,
   * then copies the DOF result back onto `srcRt` WITHOUT touching `srcRt`'s hardware depth buffer!
   * That allows Post.render() to draw post-DOF emissives (lightning bolts, arcs, staff glows)
   * onto `srcRt` with full hardware depth-testing before bloom & halation!
   */
  runDofPass(
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    srcRt: THREE.WebGLRenderTarget,
    hdr: boolean,
  ): { tier: CineTier; focusNear: number; focusFar: number; focusDist: number; params: CineLensParams; dofRan: boolean } {
    const p = CINE_LENS.effective();
    const tier = CINE_LENS.effectiveTier(renderer);
    const { focusNear, focusFar, focusDist } = this.resolveFocusBand(camera, p);
    const w = srcRt.width;
    const h = srcRt.height;
    this.upgradeWebGL2Shaders(renderer);
    this.ensureTargets(w, h, hdr);

    if (tier === 'low' || !srcRt.depthTexture || p.aperture <= 0.002) {
      return { tier: !srcRt.depthTexture ? 'low' : tier, focusNear, focusFar, focusDist, params: p, dofRan: false };
    }

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    const isHigh = tier === 'high';

    if (this.halfRt && this.nearRtA && this.nearRtB && this.dofRt) {
      gpuMark('cine_dof');
      const cu = this.cocMat.uniforms;
      cu.tColor.value = srcRt.texture;
      cu.tDepth.value = srcRt.depthTexture;
      (cu.uFullRes.value as THREE.Vector2).set(w, h);
      cu.uNear.value = camera.near;
      cu.uFar.value = camera.far;
      cu.uFocusNear.value = focusNear;
      cu.uFocusFar.value = focusFar;
      cu.uAperture.value = p.aperture;
      cu.uNearBoost.value = p.nearBoost;
      cu.uBgScale.value = p.bgScale;
      renderer.setRenderTarget(this.halfRt);
      renderer.render(this.cocScene, this.orthoCam);

      if (isHigh) {
        const scale = Math.max(h / 720, 0.5);
        const stepPx = (p.maxBlur * 1.18 * scale) / 4.0;
        const nu = this.nearMat.uniforms;
        nu.tSrc.value = this.halfRt.texture;
        nu.uFirst.value = 1;
        (nu.uDir.value as THREE.Vector2).set(stepPx / Math.max(1, w), 0);
        renderer.setRenderTarget(this.nearRtA);
        renderer.render(this.nearScene, this.orthoCam);

        nu.tSrc.value = this.nearRtA.texture;
        nu.uFirst.value = 0;
        (nu.uDir.value as THREE.Vector2).set(0, stepPx / Math.max(1, h));
        renderer.setRenderTarget(this.nearRtB);
        renderer.render(this.nearScene, this.orthoCam);
      }

      const bu = this.bokehMat.uniforms;
      bu.tColor.value = srcRt.texture;
      bu.tDepth.value = srcRt.depthTexture;
      bu.tHalf.value = this.halfRt.texture;
      bu.tNear.value = this.nearRtB.texture;
      (bu.uRes.value as THREE.Vector2).set(w, h);
      bu.uNear.value = camera.near;
      bu.uFar.value = camera.far;
      bu.uFocusNear.value = focusNear;
      bu.uFocusFar.value = focusFar;
      bu.uAperture.value = p.aperture;
      bu.uNearBoost.value = p.nearBoost;
      bu.uBgScale.value = p.bgScale;
      bu.uMaxBlur.value = p.maxBlur;
      bu.uBokehShape.value = p.bokehShape;
      bu.uBokehRim.value = p.bokehRim;
      bu.uBokehHi.value = p.bokehHighlight;
      bu.uHighTier.value = isHigh ? 1 : 0;
      renderer.setRenderTarget(this.dofRt);
      renderer.render(this.bokehScene, this.orthoCam);

      // Copy DOF color back onto srcRt (with out-of-focus-only micro-smooth on High tier, ZERO depth feedback loop!)
      const cpyU = this.copyMat.uniforms;
      cpyU.tSrc.value = this.dofRt.texture;
      (cpyU.uRes.value as THREE.Vector2).set(w, h);
      cpyU.uHighTier.value = isHigh ? 1 : 0;
      renderer.setRenderTarget(srcRt);
      renderer.render(this.copyScene, this.orthoCam);
    }

    renderer.autoClear = prevAutoClear;
    return { tier, focusNear, focusFar, focusDist, params: p, dofRan: true };
  }

  /**
   * Stage B (HDR Halation + Anamorphic Streak): runs AFTER post-DOF lightning bolts have been composited
   * onto `targetRt` so bolts, fire, embers & lamps all receive true dual-tint optical halation and anamorphic streak!
   */
  runHaloPass(
    renderer: THREE.WebGLRenderer,
    targetRt: THREE.WebGLRenderTarget,
    hdr: boolean,
    tier: CineTier,
    p: CineLensParams,
  ) {
    if (tier === 'low') return;
    if (p.halation <= 0.002 && p.anamorphic <= 0.002) return;
    this.upgradeWebGL2Shaders(renderer);
    this.ensureTargets(targetRt.width, targetRt.height, hdr);
    if (!this.haloRtA || !this.haloRtB) return;

    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    gpuMark('cine_halo');
    const qw = this.haloRtA.width;
    const qh = this.haloRtA.height;

    const eu = this.haloExMat.uniforms;
    eu.tHdr.value = targetRt.texture;
    eu.uThresh.value = p.halationThreshold;
    eu.uHaloStr.value = p.halation;
    eu.uAnaStr.value = p.anamorphic;
    eu.uAnaY.value = p.anamorphicY;
    renderer.setRenderTarget(this.haloRtA);
    renderer.render(this.haloExScene, this.orthoCam);

    const hu = this.haloBlurMat.uniforms;
    hu.tSrc.value = this.haloRtA.texture;
    (hu.uStep.value as THREE.Vector2).set(1 / Math.max(1, qw), 0);
    hu.uDoAna.value = 1;
    renderer.setRenderTarget(this.haloRtB);
    renderer.render(this.haloBlurScene, this.orthoCam);

    hu.tSrc.value = this.haloRtB.texture;
    (hu.uStep.value as THREE.Vector2).set(0, 1 / Math.max(1, qh));
    hu.uDoAna.value = 0;
    renderer.setRenderTarget(this.haloRtA);
    renderer.render(this.haloBlurScene, this.orthoCam);

    const au = this.haloAddMat.uniforms;
    au.tHalo.value = this.haloRtA.texture;
    au.uHaloGain.value = 0.54;
    au.uAnaGain.value = p.anamorphic > 0.002 ? 1.65 : 0.0;
    renderer.setRenderTarget(targetRt);
    renderer.render(this.haloAddScene, this.orthoCam);

    renderer.autoClear = prevAutoClear;
  }

  /** Intermediate LDR target that Post's final pass writes to when CineLens Finish Pass is active. */
  getLdrTarget(screenW: number, screenH: number, hdr: boolean): THREE.WebGLRenderTarget {
    this.ensureTargets(screenW, screenH, hdr);
    return this.ldrRt!;
  }

  /**
   * Native-Resolution LDR Finish Pass: shockwave, stepped heat haze, speed blur, low-tier tilt-shift,
   * edge chromatic aberration, 12fps shadow-weighted film grain, subtle vignette, and eased letterbox bars.
   */
  runFinishPass(
    renderer: THREE.WebGLRenderer,
    ldrTex: THREE.Texture,
    screenW: number,
    screenH: number,
    time: number,
    tier: CineTier,
    p: CineLensParams,
  ) {
    gpuMark('cine_finish');
    const fu = this.finishMat.uniforms;
    fu.tLdr.value = ldrTex;
    (fu.uRes.value as THREE.Vector2).set(screenW, screenH);
    fu.uTime.value = time % 1000;
    fu.uTier.value = tier === 'high' ? 2 : tier === 'mid' ? 1 : 0;
    fu.uAperture.value = p.aperture;
    fu.uHeatHaze.value = p.heatHaze;
    (fu.uShock.value as THREE.Vector4).set(p.shockX, p.shockY, p.shockRadius, p.shockAmp);
    fu.uShockWidth.value = p.shockWidth;
    fu.uSpeedBlur.value = p.speedBlur;
    (fu.uSpeedCenter.value as THREE.Vector2).set(p.speedCenterX, p.speedCenterY);
    fu.uGrain.value = p.grain;
    fu.uVignette.value = p.vignette;
    fu.uChroma.value = p.chroma;
    fu.uLetterbox.value = p.letterbox;

    renderer.setRenderTarget(null);
    renderer.render(this.finishScene, this.orthoCam);
  }

  dispose() {
    this.halfRt?.dispose();
    this.nearRtA?.dispose();
    this.nearRtB?.dispose();
    this.dofRt?.dispose();
    this.haloRtA?.dispose();
    this.haloRtB?.dispose();
    this.ldrRt?.dispose();
    this.quadGeo.dispose();
    this.cocMat.dispose();
    this.nearMat.dispose();
    this.bokehMat.dispose();
    this.copyMat.dispose();
    this.haloExMat.dispose();
    this.haloBlurMat.dispose();
    this.haloAddMat.dispose();
    this.finishMat.dispose();
  }
}
