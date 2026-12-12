// Post pipeline: scene → HDR target (+ depth) → bloom (added in place) → final pass to screen:
// depth-edge ink outlines, colour grade, vignette, impact flash / chromatic split, ACES tone map, sRGB.
// Pixel look (look/pixel.ts): the HDR target is the low-res art buffer (CSS px / PX.size), the final pass writes a low-res LDR
// target with 1-art-pixel silhouette outlines, and a last pass blows it up to the screen with nearest sampling.
// At 1 CSS px per art pixel (the default since R5, "高清体素") and in the standard look the HDR target is multisampled (MSAA ×4 when the
// GPU can), and the bloom stays smooth. The UI-layer 3D scene is always drawn at native resolution on top (look/uiPass.ts).
import * as THREE from 'three';
import { compileWarmup } from '../engine/shaderWarmup';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { PX, PXU, UI3D, liftOverlays, drawOverlays } from './pixel';
import { UiPass } from './uiPass';
import { UI_SCENE_GLSL, uiSceneUniforms, updateUiSceneUniforms } from './uiLook';
import { PADD } from '../engine/particles';
import { gpuMark } from '../engine/gpuTime';
import { bloomMips, bloom8bit, halfFloatOk } from './bloomMips';
import { QUALITY, lowTargets, mobileTargets, tierNow } from './quality';
import { CRAFT, CRAFTU, DH_GRADE, PX_POLISH, syncCraftUniforms } from './craft';
import { FIELD } from './fieldLight';
import { syncActorCelLight } from './actorFace';
import { styleRigBegin, styleRigEnd, activePostProfile, activeRigName, RIG_STATE, LOOK_TUNER, LOOK_SNAPSHOT } from './styleRig';
import { syncWaterUniforms } from './water';
import { HEARD, HEARDU, HEARD_GLSL_DECL, HEARD_GLSL_MAIN, heardCamera } from './heardWorld';
import { VOLUMETRIC_SKY } from './volumetricClouds';
import { CINE_LENS, CineLensPass, POST_DOF_EMISSIVES } from './cineLens';
import { GROUND_FOG } from './groundFog';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BLIT_VS = `void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS = (pixel: boolean) => `
precision highp float;
uniform vec4 uField;
uniform vec3 uFieldSky, uFieldSun;
${pixel ? '#define PIXEL' : ''}
uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tBloom; uniform sampler2D tGroundFog; uniform vec2 uRes; uniform float uNear, uFar, uBloomCap, uGroundFogOn;
uniform vec3 uFog; uniform float uBands; uniform float uInk, uInkT, uInkStep, uExposure, uSat, uVig, uBloodVig, uFlash, uSplit, uImpact, uSetpieceHdr, uTime, uDesat, uCurve, uCraft, uPxPolish, uDhGrade, uCraftDof, uCraftGrain, uCinemaInk, uMemory, uFastPost, uAoStr, uAoHigh, uHazeStr, uSunGlow, uDayK, uDhContrast, uSmoothBloom; uniform vec3 uFlashCol, uLift, uGain, uInkCol, uAoCol, uHazeCol; uniform vec4 uDhFilterA, uDhFilterB, uPauseFocus, uCineFocus, uMintGrade, uMintAir;
varying vec2 vUv;
${HEARD_GLSL_DECL}
${UI_SCENE_GLSL}
float lin(float d){ float z = d * 2.0 - 1.0; return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear)); }
vec3 aces(vec3 x){ vec3 p = max(x, vec3(0.0)); const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14; return clamp((p*(a*p+b))/(p*(c*p+d)+e),0.0,1.0); }
vec3 toSRGB(vec3 c){ vec3 s = max(c, vec3(0.0)); return mix(s * 12.92, 1.055 * pow(max(s, vec3(1e-5)), vec3(1.0/2.4)) - 0.055, step(0.0031308, s)); }
vec3 safeHdr(vec3 v){ return vec3(v.r >= 0.0 && v.r < 64.0 ? v.r : 0.0, v.g >= 0.0 && v.g < 64.0 ? v.g : 0.0, v.b >= 0.0 && v.b < 64.0 ? v.b : 0.0); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
float dhHash(vec2 p){ p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float dhVNoise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(dhHash(i), dhHash(i + vec2(1.0, 0.0)), u.x), mix(dhHash(i + vec2(0.0, 1.0)), dhHash(i + vec2(1.0, 1.0)), u.x), u.y); }
float dhFbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { v += a * dhVNoise(p); p *= 2.07; a *= 0.5; } return v; }
vec3 dhRgb2Hsv(vec3 c){ vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g)); vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1.0e-10)), d / (q.x + 1.0e-10), q.x); }
float dhQuant(float x, float lv, float sh){ float sc = x * lv, idx = floor(sc); return (idx + smoothstep(0.5 - sh, 0.5 + sh, sc - idx)) / lv; }
// Reinhard soft-knee chroma restraint: tames harsh digital primaries into refined mineral pigments without erasing biome hues
vec3 restrainChroma(vec3 c, float satScale, float softCap) {
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 diff = c - vec3(l);
  float cMag = length(diff);
  float sc = cMag * satScale;
  float capped = (sc * softCap) / max(0.0001, softCap + sc);
  float ratio = cMag > 0.0001 ? (capped / cMag) : 1.0;
  return clamp(vec3(l) + diff * ratio, 0.0, 1.0);
}
vec3 applyDunhuangGrade(vec3 linCol, vec3 c0s, float d0, float quantAmt, float grainScale, float pxRefH, float localMix) {
  vec3 baseS = toSRGB(clamp(linCol, 0.0, 1.0));
  float dLum = dot(baseS, vec3(0.299, 0.587, 0.114));
  vec3 dhHsv = dhRgb2Hsv(baseS);
  float isRedHue = max(smoothstep(0.048, 0.0, dhHsv.x), smoothstep(0.92, 0.99, dhHsv.x));
  float redMask = isRedHue * clamp((baseS.r - max(baseS.g, baseS.b) * 1.18) * 3.2, 0.0, 1.0) * smoothstep(0.42, 0.72, dhHsv.y) * smoothstep(0.14, 0.36, dhHsv.z);
  float isGoldHue = smoothstep(0.055, 0.095, dhHsv.x) * (1.0 - smoothstep(0.145, 0.185, dhHsv.x));
  float hdrPk = max(c0s.r, max(c0s.g, c0s.b));
  float goldMask = isGoldHue * smoothstep(0.62, 0.82, dhHsv.y) * clamp(max(smoothstep(1.08, 1.55, hdrPk), smoothstep(0.84, 0.96, dhHsv.z) * smoothstep(0.70, 0.86, dhHsv.y)), 0.0, 1.0);
  float isGreen = smoothstep(0.24, 0.33, dhHsv.x) * (1.0 - smoothstep(0.46, 0.56, dhHsv.x));
  float poisonMask = isGreen * clamp(max(smoothstep(0.42, 0.72, dhHsv.y) * smoothstep(0.36, 0.70, dhHsv.z), clamp((c0s.g - max(c0s.r, c0s.b) * 1.12) * 1.6, 0.0, 1.0) * smoothstep(0.30, 0.85, c0s.g)), 0.0, 1.0);
  float focalMask = clamp(max(redMask, max(goldMask * 0.90, poisonMask)), 0.0, 1.0);
  vec2 fragPx = gl_FragCoord.xy * (pxRefH / max(uRes.y, 1.0));
  float gStr = grainScale * uCraftGrain;
  float chalkFine = (dhVNoise(fragPx * 0.42) - 0.5) * 0.09 * gStr;
  float plasterMottle = uFastPost > 0.5 ? 0.0 : (dhFbm(fragPx * 0.055) - 0.5) * 0.12 * gStr;
  // Chiaroscuro mineral tonal curve: rich lapis darks + warm sunlit parchment highlights (live-tunable via uDhContrast & uDhFilterA/B)
  float fMix = clamp(uDhFilterA.x, 0.0, 1.0);
  float fCyan = clamp(uDhFilterA.y, 0.0, 1.5);
  float fWarm = clamp(uDhFilterA.z, -0.35, 0.35);
  float fLift = clamp(uDhFilterA.w, -0.10, 0.14);
  float fQuant = clamp(uDhFilterB.x, 0.0, 1.0);
  float fSkyTint = clamp(uDhFilterB.y, 0.0, 1.0);
  float fAccent = clamp(uDhFilterB.z, 0.0, 1.8);
  // Natural volumetric sky/cloud rooms (uDhFilterB.w >= 1.0; natMood = uDhFilterB.w - 1.0 in [0..2]: 0=P1 warm fire, 1=Cloud Punch lead, 2=Above Clouds moonlight):
  // Disable 5-step luminance quantization & wall-plaster grain on air/sky/far cloud sea (beyond arena >44m), leaving voxel stage untouched.
  float isNatRoomG = step(0.5, uDhFilterB.w);
  float natMoodG = max(0.0, uDhFilterB.w - 1.0);
  float natCoolG = isNatRoomG * smoothstep(0.35, 1.55, natMoodG);
  float natAir = isNatRoomG * smoothstep(44.0, 72.0, d0);
  float natSky = isNatRoomG * step(uFar * 0.85, d0);
  float cPow = mix(1.0, 1.07, clamp(uDhContrast, 0.0, 2.0));
  float cGain = mix(1.0, 1.04, clamp(uDhContrast, 0.0, 2.0));
  float cLum = clamp(pow(max(dLum, 1e-4), cPow) * cGain, 0.0, 1.0);
  cLum = mix(cLum, cLum * cLum * (3.0 - 2.0 * cLum), clamp(0.18 * uDhContrast, 0.0, 0.45));
  cLum = clamp(cLum + fLift * (1.0 - cLum) * (1.0 - cLum), 0.0, 1.0);
  float qUse = quantAmt * (fQuant / 0.48) * (1.0 - natAir);
  float fLum = mix(cLum, dhQuant(cLum, 5.0, 0.14), clamp(qUse, 0.0, 1.0));
  vec3 lapisBase    = mix(vec3(0.115, 0.245, 0.365), vec3(0.072, 0.165, 0.265), clamp(uDhContrast, 0.0, 1.5));
  vec3 indigoBase   = mix(vec3(0.115, 0.150, 0.245), vec3(0.078, 0.105, 0.185), clamp(uDhContrast, 0.0, 1.5));
  vec3 lapisShadow  = mix(indigoBase, lapisBase, fCyan);
  vec3 malachiteMid = mix(vec3(0.36, 0.40, 0.44), vec3(0.30, 0.46, 0.43), fCyan);
  vec3 ochreWarm    = vec3(0.81, 0.55, 0.29);
  vec3 creamLight   = mix(vec3(0.94, 0.87, 0.72), vec3(0.97, 0.91, 0.76), clamp(uDhContrast, 0.0, 1.5));
  // Moonlit cloud-top / storm-interior stage: replace malachite-green & warm-parchment ramps with clean cool slate-blue moonlight (B > G > R, zero green/yellow/purple cast on stone!)
  lapisShadow  = mix(lapisShadow,  vec3(0.062, 0.092, 0.145), natCoolG);
  malachiteMid = mix(malachiteMid, vec3(0.37, 0.39, 0.42), natCoolG);
  creamLight   = mix(creamLight,   vec3(0.86, 0.89, 0.93), natCoolG);
  float warmth = mix(
    smoothstep(-0.08 - fWarm, 0.22 - fWarm, baseS.r - baseS.b),
    smoothstep(0.08, 0.30, baseS.r - baseS.b),
    natCoolG
  );
  vec3 midMineral = mix(malachiteMid, ochreWarm, warmth);
  vec3 frescoRamp = fLum < 0.45 ? mix(lapisShadow, midMineral, fLum / 0.45) : mix(midMineral, creamLight, (fLum - 0.45) / 0.55);
  // Protect crisp winter snow & white hair from turning muddy yellow while preserving antique xuan-silk harmony
  float isPureBright = (1.0 - smoothstep(0.05, 0.18, dhHsv.y)) * smoothstep(0.58, 0.86, dLum);
  vec3 cleanXuanSnow = mix(mix(vec3(0.73, 0.77, 0.84), vec3(0.70, 0.78, 0.84), fCyan), vec3(0.96, 0.94, 0.89), fLum);
  cleanXuanSnow = mix(cleanXuanSnow, vec3(0.95, 0.96, 0.98), natCoolG * smoothstep(0.68, 0.92, dLum));
  frescoRamp = mix(frescoRamp, cleanXuanSnow, isPureBright * 0.57);
  // Biome-respecting mineral harmony: preserve each chapter's 3D-lit palette (icy Xiapi / fiery Luoyang / sunlit Huangjin) with soft-knee chroma restraint
  vec3 mutedLocal = restrainChroma(baseS, 0.93, 0.39);
  // Gently anchor local shadow contrast to match fresco chiaroscuro without crushing shadow detail
  float localContrast = mix(mix(1.0, 0.86, clamp(uDhContrast, 0.0, 1.6)), mix(1.0, 1.03, clamp(uDhContrast, 0.0, 1.6)), smoothstep(0.06, 0.82, cLum));
  float effLocalMix = clamp(localMix + (0.46 - fMix), 0.0, 1.0);
  // Under moonlit night stage, keep low-chroma stone cool neutral-slate while leaving vivid actor hues (Shi Lei yellow, white hair, crimson ribbons) untouched!
  float neutralStoneK = natCoolG * (1.0 - focalMask) * (1.0 - smoothstep(0.20, 0.46, dhHsv.y)) * (1.0 - isPureBright * 0.85);
  vec3 localWarmTint = mix(vec3(1.03, 0.98, 0.90), vec3(0.98, 0.99, 1.02), neutralStoneK);
  float actorChromaKeep = natCoolG * max(smoothstep(0.32, 0.58, dhHsv.y), isPureBright * 0.85);
  vec3 pigment = mix(frescoRamp, clamp(mutedLocal * localWarmTint * localContrast, 0.0, 1.0), clamp(effLocalMix + 0.36 * focalMask + 0.28 * actorChromaKeep, 0.0, 0.96));
  pigment = clamp(pigment * vec3(1.0 + fWarm * 0.26, 1.0 + fWarm * 0.05, 1.0 - fWarm * 0.26), 0.0, 1.0);
  // Rich mineral cinnabar & lantern amber focal polish (never neon!)
  pigment = mix(pigment, vec3(0.80, 0.22, 0.16) * (0.64 + 0.47 * fLum), clamp(redMask * 0.35 * fAccent, 0.0, 0.55));
  pigment = mix(pigment, vec3(0.95, 0.71, 0.30) * (0.72 + 0.37 * fLum), clamp(goldMask * 0.29 * fAccent, 0.0, 0.48));
  // Preserve luminous emissives (blazing flames, glowing lanterns, full moon, sparks & slash VFX) so they pop like jewel highlights
  float fireEmissive = smoothstep(0.28, 0.65, baseS.r - baseS.b) * smoothstep(0.62, 0.92, baseS.r);
  float emissiveKeep = clamp(max(smoothstep(0.92, 1.48, hdrPk), fireEmissive * 0.85), 0.0, 1.0);
  pigment = mix(pigment, baseS, clamp(max(emissiveKeep * 0.78, natAir), 0.0, 1.0));
  // Natural volumetric sky & clouds (d0 >= uFar*0.85): 100% pure atmospheric colors (zero Dunhuang ramp/malachite/plaster banding!)
  pigment = mix(pigment, baseS, natSky);
  float grainKeep = (1.0 - emissiveKeep * 0.8) * (1.0 - natAir) * (1.0 - natSky);
  pigment = pigment * (0.98 + plasterMottle * grainKeep) + chalkFine * grainKeep;
  // Subtle mineral lapis tint on dark sky backdrop ONLY — never dim the moon, bright snow flakes, depthWrite:false flames, or natural volumetric sky!
  if (step(uFar * 0.85, d0) > 0.5 && natSky < 0.5) {
    float darkSkyOnly = (1.0 - smoothstep(0.26, 0.62, dLum)) * (1.0 - emissiveKeep);
    vec3 skyTarget = mix(vec3(0.075, 0.095, 0.155), vec3(0.085, 0.140, 0.200), fCyan);
    vec3 bgLapis = mix(pigment, mix(skyTarget, pigment, 0.54), darkSkyOnly * fSkyTint);
    pigment = bgLapis + (plasterMottle * 0.38 + chalkFine * 0.32) * darkSkyOnly * (0.35 + 0.65 * fSkyTint);
  }
  return pow(max(clamp(pigment, 0.0, 1.0), vec3(1e-5)), vec3(2.2));
}
void main(){
  vec2 px = 1.0 / uRes;
  vec4 c0 = texture2D(tColor, vUv);
  vec3 c0s = safeHdr(c0.rgb);
  // Mint-only distant & molten-copper heat shimmer (uMintAir.x > 0 strictly inside 'mint'; pure WebGL1 sin+noise, zero derivatives; NEVER distorts near actors or HUD!)
  if (uMintAir.x > 0.005) {
    float dSh0 = lin(texture2D(tDepth, vUv).r);
    float farSh = smoothstep(20.0, 44.0, dSh0) * (1.0 - smoothstep(0.76, 0.96, vUv.y));
    float isCopperHot = smoothstep(7.5, 13.5, dSh0) * smoothstep(0.24, 0.55, c0s.r - c0s.b) * smoothstep(0.42, 0.80, c0s.r) * (1.0 - smoothstep(0.56, 0.72, vUv.y));
    float shMask = clamp(max(farSh * 0.85, isCopperHot * 0.70), 0.0, 1.0) * uMintAir.x;
    if (shMask > 0.01) {
      float w1 = sin(vUv.y * 54.0 - uTime * 6.8 + vUv.x * 13.0);
      float w2 = dhVNoise(vec2(vUv.x * 16.0 - uTime * 0.6, vUv.y * 24.0 - uTime * 3.8)) * 2.0 - 1.0;
      vec2 shOff = vec2((w1 * 0.55 + w2 * 0.45) * 0.0017, w2 * 0.0009) * shMask;
      vec2 shUv = clamp(vUv + shOff, vec2(0.001), vec2(0.999));
      float dSh1 = lin(texture2D(tDepth, shUv).r);
      if (dSh1 > 12.5 || dSh1 >= dSh0 - 1.2) {
        c0s = safeHdr(texture2D(tColor, shUv).rgb);
      }
    }
  }
  vec3 col = c0s;
  // chromatic split on big impacts (radial; skipped on normal frames to save 2 full-screen color taps)
  if (uSplit > 0.001) {
    vec2 dir = (vUv - 0.5) * uSplit * 0.012;
#ifdef PIXEL
    dir = floor(dir * uRes + 0.5) * px;   // whole art pixels
#endif
    col.r = safeHdr(texture2D(tColor, vUv + dir).rgb).r;
    col.b = safeHdr(texture2D(tColor, vUv - dir).rgb).b;
  }
  bool hd2d = uCraft > 1.5 && uCraft < 2.5;
  // subtle diorama tilt-shift DOF in 1x craft modes (radius scaled by uRes.y / 720 for resolution independence)
  if (!hd2d && uCraft > 0.5 && uCraftDof > 0.01) {
    float dofBand = smoothstep(0.24, 0.52, abs(vUv.y - 0.48)) * uCraftDof;
    if (dofBand > 0.01) {
      vec2 br = px * (2.6 * max(uRes.y / 720.0, 0.5) * dofBand);
      vec3 acc = col * 0.2;
      acc += texture2D(tColor, vUv + vec2( br.x,  0.0)).rgb * 0.1;
      acc += texture2D(tColor, vUv + vec2(-br.x,  0.0)).rgb * 0.1;
      acc += texture2D(tColor, vUv + vec2( 0.0,  br.y)).rgb * 0.1;
      acc += texture2D(tColor, vUv + vec2( 0.0, -br.y)).rgb * 0.1;
      acc += texture2D(tColor, vUv + vec2( br.x,  br.y) * 0.72).rgb * 0.1;
      acc += texture2D(tColor, vUv + vec2(-br.x,  br.y) * 0.72).rgb * 0.1;
      acc += texture2D(tColor, vUv + vec2( br.x, -br.y) * 0.72).rgb * 0.1;
      acc += texture2D(tColor, vUv + vec2(-br.x, -br.y) * 0.72).rgb * 0.1;
      col = mix(col, acc, dofBand * 0.88);
    }
  }
#ifdef PIXEL
  // in HD-2D mode or when native smooth bloom override is on, smooth HDR bloom is composited at native screen resolution in BLIT_FS
  if (!hd2d && uSmoothBloom < 0.5 && uBloomCap > 0.001) {
    vec4 bt = texture2D(tBloom, vUv);   // UnrealBloom blends rgb × alpha (alpha = strength × mip weights), same here
    // Reject NaN/Inf bloom samples (in D3D11 HLSL, min(NaN, uBloomCap) returns uBloomCap!)
    vec3 bl = min(safeHdr(bt.rgb * bt.a), vec3(uBloomCap)); float bm = max(bl.r, max(bl.g, bl.b));
    if (uBands > 0.5) {
      float bq = floor(bm * uBands / uBloomCap + 0.5) / uBands * uBloomCap;   // rounded, so the halo keeps its energy
      bq = max(bq, min(bm, 0.5 * uBloomCap / uBands));                         // the faint outer haze stays smooth
      col += bl * bq / max(bm, 1e-4);
    } else col += bl;   // 1× art pixels: a smooth halo (stepped bands read as rings at full resolution)
  }
#endif
  float d0 = lin(texture2D(tDepth, vUv).r);
  vec2 st = px * uInkStep;
  float dl = lin(texture2D(tDepth, vUv - vec2(st.x,0.0)).r), dr = lin(texture2D(tDepth, vUv + vec2(st.x,0.0)).r);
  float du = lin(texture2D(tDepth, vUv + vec2(0.0,st.y)).r), dd = lin(texture2D(tDepth, vUv - vec2(0.0,st.y)).r);
#ifdef PIXEL
  // resolution-normalized silhouette outline (tracks nearest-surface UV for colored/tinted deep-ink outlines in classic 2x polish)
  float ink = 0.0, dn = d0;
  vec2 nearUv = vUv;
  for (int i = 0; i < 4; i++) {
    vec2 o = i == 0 ? vec2(-st.x, 0.0) : i == 1 ? vec2(st.x, 0.0) : i == 2 ? vec2(0.0, st.y) : vec2(0.0, -st.y);
    float d1 = i == 0 ? dl : i == 1 ? dr : i == 2 ? du : dd;
    if ((d0 - d1) / max(d1, 0.001) < uInkT) continue;
    float d2 = lin(texture2D(tDepth, vUv + 2.0 * o).r);
    if (abs(d2 - d1) < d1 * 0.06 && (uFastPost > 0.5 || abs(lin(texture2D(tDepth, vUv + 3.0 * o).r) - d1) < d1 * 0.1)) {
      ink = 1.0;
      if (d1 < dn) { dn = d1; nearUv = vUv + o; }
    }
  }
  float fogK = uFog.x > 0.0 ? 1.0 - exp(-uFog.x * uFog.x * dn * dn) : uFog.z > uFog.y ? smoothstep(uFog.y, uFog.z, dn) : 0.0;
  ink *= uInk * (1.0 - smoothstep(34.0, 64.0, dn)) * (1.0 - 0.85 * fogK);   // applied after the grade: a fixed near-black
  // When CineLens DOF is active (uCineFocus.z > 0), fade ink outlines smoothly on out-of-focus regions while keeping in-focus [x..y] subject 100% razor-sharp!
  if (uCineFocus.z > 0.002 && ink > 0.001) {
    float cRaw = 0.0;
    if (dn < uCineFocus.x) {
      cRaw = smoothstep(0.0, 0.85, (uCineFocus.x - dn) / max(uCineFocus.x * 0.58, 1.2)) * 1.5;
    } else if (dn > uCineFocus.y) {
      cRaw = smoothstep(0.0, 0.78, (dn - uCineFocus.y) / max(dn, 1.0)) * uCineFocus.w;
    }
    float cBlur = clamp(cRaw * uCineFocus.z, 0.0, 1.0);
    ink *= 1.0 - smoothstep(0.10, 0.42, cBlur);
  }
#else
  // ink outlines from linear depth discontinuities (relative, so far things get thin lines and near things bold ones)
  float edge = max(max(abs(dl - d0), abs(dr - d0)), max(abs(du - d0), abs(dd - d0))) / max(d0, 0.001);
  float ink = smoothstep(0.03, 0.09, edge) * uInk * (1.0 - smoothstep(30.0, 60.0, d0));
  col = mix(col, uInkCol * (0.6 + 0.4 * col), ink);
#endif
  // Tinted Screen-Space Voxel Contact AO (8-tap range-gated local crevice grounding: zero silhouette halos, skipped on mobile fastPost)
  float hdrPeakPre = max(c0s.r, max(c0s.g, c0s.b));
  float warmFirePre = smoothstep(0.32, 0.72, c0s.r - c0s.b) * smoothstep(0.35, 0.72, c0s.r);
  float glowGuard = 1.0 - max(smoothstep(0.95, 1.45, hdrPeakPre), warmFirePre) * 0.92;
  if (uFastPost < 0.5 && uAoStr > 0.01 && d0 < 48.0) {
    vec2 r1 = st * 2.0;
    vec2 r2 = st * 3.4;
    float occ = 0.0;
    float dA = lin(texture2D(tDepth, vUv + vec2( r1.x,  0.0)).r); occ += smoothstep(0.035, 0.14, d0 - dA) * (1.0 - smoothstep(0.45, 0.92, d0 - dA));
    float dB = lin(texture2D(tDepth, vUv + vec2(-r1.x,  0.0)).r); occ += smoothstep(0.035, 0.14, d0 - dB) * (1.0 - smoothstep(0.45, 0.92, d0 - dB));
    float dC = lin(texture2D(tDepth, vUv + vec2( 0.0,  r1.y)).r); occ += smoothstep(0.035, 0.14, d0 - dC) * (1.0 - smoothstep(0.45, 0.92, d0 - dC));
    float dD = lin(texture2D(tDepth, vUv + vec2( 0.0, -r1.y)).r); occ += smoothstep(0.035, 0.14, d0 - dD) * (1.0 - smoothstep(0.45, 0.92, d0 - dD));
    float dE = lin(texture2D(tDepth, vUv + vec2( r2.x,  r2.y) * 0.71).r); occ += 0.75 * smoothstep(0.05, 0.18, d0 - dE) * (1.0 - smoothstep(0.50, 1.05, d0 - dE));
    float dF = lin(texture2D(tDepth, vUv + vec2(-r2.x,  r2.y) * 0.71).r); occ += 0.75 * smoothstep(0.05, 0.18, d0 - dF) * (1.0 - smoothstep(0.50, 1.05, d0 - dF));
    float dG = lin(texture2D(tDepth, vUv + vec2( r2.x, -r2.y) * 0.71).r); occ += 0.75 * smoothstep(0.05, 0.18, d0 - dG) * (1.0 - smoothstep(0.50, 1.05, d0 - dG));
    float dH = lin(texture2D(tDepth, vUv + vec2(-r2.x, -r2.y) * 0.71).r); occ += 0.75 * smoothstep(0.05, 0.18, d0 - dH) * (1.0 - smoothstep(0.50, 1.05, d0 - dH));
    float aoDenom = 5.2;
    if (uAoHigh > 0.5) {
      // Steam Ultra 16-tap dual-ring Contact AO: extra rotated mid-ring eliminates 2K/4K sampling grain in voxel crevices
      vec2 r3 = st * 1.25;
      vec2 r4 = st * 4.8;
      float dI = lin(texture2D(tDepth, vUv + vec2( r3.x,  r3.y) * 0.71).r); occ += 0.85 * smoothstep(0.025, 0.11, d0 - dI) * (1.0 - smoothstep(0.38, 0.82, d0 - dI));
      float dJ = lin(texture2D(tDepth, vUv + vec2(-r3.x,  r3.y) * 0.71).r); occ += 0.85 * smoothstep(0.025, 0.11, d0 - dJ) * (1.0 - smoothstep(0.38, 0.82, d0 - dJ));
      float dK = lin(texture2D(tDepth, vUv + vec2( r3.x, -r3.y) * 0.71).r); occ += 0.85 * smoothstep(0.025, 0.11, d0 - dK) * (1.0 - smoothstep(0.38, 0.82, d0 - dK));
      float dL = lin(texture2D(tDepth, vUv + vec2(-r3.x, -r3.y) * 0.71).r); occ += 0.85 * smoothstep(0.025, 0.11, d0 - dL) * (1.0 - smoothstep(0.38, 0.82, d0 - dL));
      float dM = lin(texture2D(tDepth, vUv + vec2( r4.x,  0.0)).r); occ += 0.55 * smoothstep(0.06, 0.22, d0 - dM) * (1.0 - smoothstep(0.58, 1.25, d0 - dM));
      float dN = lin(texture2D(tDepth, vUv + vec2(-r4.x,  0.0)).r); occ += 0.55 * smoothstep(0.06, 0.22, d0 - dN) * (1.0 - smoothstep(0.58, 1.25, d0 - dN));
      float dO = lin(texture2D(tDepth, vUv + vec2( 0.0,  r4.y)).r); occ += 0.55 * smoothstep(0.06, 0.22, d0 - dO) * (1.0 - smoothstep(0.58, 1.25, d0 - dO));
      float dP = lin(texture2D(tDepth, vUv + vec2( 0.0, -r4.y)).r); occ += 0.55 * smoothstep(0.06, 0.22, d0 - dP) * (1.0 - smoothstep(0.58, 1.25, d0 - dP));
      aoDenom = 9.4;
    }
    float ao = clamp((occ / aoDenom) * uAoStr * (1.0 - smoothstep(26.0, 48.0, d0)) * glowGuard, 0.0, 0.62);
    // Tint crevices toward the style's rich shadow pigment (lapis / ink / twilight) instead of dead grey-black
    col = mix(col, col * (vec3(0.42) + uAoCol * 0.85), ao);
  }
  // Depth-driven atmospheric perspective haze + subtle directional key-corner atmospheric light veil (separates foreground arena from distant rooflines)
  // In volumetric-sky rooms (uDhFilterB.w > 0.5), vista/fireSea shaders already apply continuous atmospheric perspective BEFORE volumetric smoke is composited;
  // tapering post haze out beyond 42..74m prevents a hard grey veil cutoff across translucent smoke at d0 = uFar * 0.85!
  if (uHazeStr > 0.005 && d0 < uFar * 0.85) {
    float natHazeFade = 1.0 - step(0.5, uDhFilterB.w) * smoothstep(42.0, 74.0, d0);
    float distHaze = smoothstep(18.0, 54.0, d0) * uHazeStr * glowGuard * natHazeFade;
    col = mix(col, uHazeCol * (0.85 + 0.35 * uDayK), distHaze);
  }
  // Keep the near plane solid and the middle distance clear. Dissolve only the far silhouettes.
  // Use the same horizontal light bearing as the ground, mirrored when the key moves to the right.
  if (uField.w > 0.0 && uCraft > 3.5 && uPauseFocus.x < 0.001 && uImpact < 0.01) {
    float away = smoothstep(19.5, 36.0, d0) * (1.0 - smoothstep(uFar*0.65, uFar*0.85, d0));
    float depthAir = away * uField.w * glowGuard;
    float side = 0.5 + clamp(uFieldSun.x * 0.75, -0.42, 0.42);
    float key = max(0.0, 1.0 - length((vUv - vec2(side, 1.08)) * vec2(1.48, 1.24)));
    vec3 airCol = uFieldSky * (0.37 + 0.33*uDayK);
    col = mix(col, airCol, depthAir * 0.23);
    col += mix(airCol, vec3(1.0,0.67,0.31), uField.y) * key * key *
      (0.045 + 0.19*uField.y) * (0.28 + 0.72 * depthAir) * glowGuard;
    ink *= 1.0 - 0.43 * depthAir;
  } else if (uSunGlow > 0.002) {
    float sunCorner = pow(clamp(1.0 - length((vUv - vec2(0.14, 0.88)) * vec2(0.85, 1.05)), 0.0, 1.0), 2.2);
    vec3 beamCol = mix(vec3(0.18, 0.34, 0.50), vec3(0.95, 0.76, 0.44), uDayK);
    col += beamCol * sunCorner * uSunGlow * (0.45 + 0.55 * uDayK);
  }
  // grade
  col *= uExposure;
  if (uPauseFocus.x > 0.001) {
    // Pause freeze-frame depth grade: keep the heroine (at uPauseFocus.y depth on the right third) crisp & bright while darkening background & left menu side by ~1 stop
    float behind = smoothstep(uPauseFocus.y + 0.90, uPauseFocus.y + 2.50, d0);
    float nearFloor = smoothstep(uPauseFocus.y - 1.15, uPauseFocus.y - 2.60, d0);
    float leftMenu = 1.0 - smoothstep(0.28, 0.52, vUv.x);
    float bg = clamp(max(max(behind, nearFloor * 0.55), leftMenu * 0.85), 0.0, 1.0) * uPauseFocus.x;
    col *= mix(1.0, 0.44, bg);
    float pl0 = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(col, vec3(pl0), 0.22 * bg);
    float heroBand = (1.0 - bg) * smoothstep(0.45, 0.62, vUv.x) * uPauseFocus.x;
    col *= 1.0 + 0.08 * heroBand;
  }
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, uSat * (1.0 - uDesat));
  col = aces(col);
  // Natural volumetric sky/temple room (uDhFilterB.w >= 1.0; natMood = 0 P1, 1 Cloud Punch, 2 Above Clouds):
  // Stage-aware shadow lift: P1 stays neutral dark slate (warm fire, zero purple); Cloud Punch is lead blue-grey; Above Clouds is cool moonlit blue (B > G > R, zero purple!). Title Screen has uDhFilterB.w == 0 -> 100% untouched!
  float isNatRoom = step(0.5, uDhFilterB.w);
  float natMood = max(0.0, uDhFilterB.w - 1.0);
  float natP1W    = clamp(1.0 - natMood, 0.0, 1.0);
  float natCloudW = 1.0 - min(1.0, abs(natMood - 1.0));
  float natTopW   = clamp(natMood - 1.0, 0.0, 1.0);
  vec3 natStageLift = vec3(0.008, 0.010, 0.013) * natP1W
                    + vec3(0.008, 0.014, 0.022) * natCloudW
                    + vec3(0.007, 0.013, 0.022) * natTopW;
  vec3 effLift = mix(uLift, natStageLift * (1.0 - step(uFar * 0.85, d0)), isNatRoom);
  col = col * uGain + effLift * (1.0 - col);
  col = mix(col, col * col * (3.0 - 2.0 * col), uCurve);
  if (uCraft > 0.5) {
    float lm = dot(col, vec3(0.299, 0.587, 0.114));
    if (uCraft < 1.5) {
      // A · 国风版画: warm parchment highlight (no >1.0 boost), deep ink-indigo shadow, resolution-normalized Xuan-paper tooth
      col *= mix(vec3(0.93, 0.97, 1.06), vec3(1.00, 0.98, 0.93), smoothstep(0.12, 0.76, lm));
      vec2 pp = gl_FragCoord.xy * (720.0 / max(uRes.y, 1.0));
      float paper = sin(pp.x * 1.7 + sin(pp.y * 0.42) * 1.1) * cos(pp.y * 1.9);
      col *= 1.0 + paper * 0.017 * (1.0 - smoothstep(0.55, 0.95, lm));
    } else if (uCraft < 2.5) {
      // B · HD-2D 像素: Octopath-style rich indigo shadows + golden lantern highlights
      col *= mix(vec3(0.94, 0.98, 1.07), vec3(1.01, 0.98, 0.93), smoothstep(0.15, 0.78, lm));
    } else if (uCraft < 3.5) {
      // C · 精致微缩: crisp, airy, clean miniature color grade
      col *= mix(vec3(0.97, 1.00, 1.04), vec3(1.00, 0.99, 0.96), smoothstep(0.18, 0.80, lm));
    } else {
      // D · 敦煌壁画 (2x default flagship): 3D-rig-backed mineral harmony (baked 0.85 grain = 0.29)
      col = applyDunhuangGrade(col, c0s, d0, 0.48, 0.29, 720.0, 0.54);
    }
  } else if (uPxPolish > 0.5 && uDhGrade > 0.5) {
    // Classic 2x × Dunhuang Mineral Lighting & Harmony: 3D StyleRig carries the light/fog/bounce; post polishes pigment cleanly
    col = applyDunhuangGrade(col, c0s, d0, 0.30, 0.22, 360.0, 0.56);
  }
  // Mint-only stage-driven color grade (uMintGrade.x > 0.5 ONLY inside 'mint' -> 0 impact on temple/baimen/kiln/title!)
  // y = heat (0 cool P1 -> 1 molten heat), z = flash (0..1 Beat 4 catch peak), w = hold (0..1 Hero Hold dramatic split)
  if (uMintGrade.x > 0.5) {
    float mHeat  = clamp(uMintGrade.y, 0.0, 1.0);
    float mFlash = clamp(uMintGrade.z, 0.0, 1.0);
    float mHold  = clamp(uMintGrade.w, 0.0, 1.0);
    float isSkyPx = step(uFar * 0.85, d0);
    vec3 mS = toSRGB(clamp(col, 0.0, 1.0));
    float mLum = dot(mS, vec3(0.299, 0.587, 0.114));
    vec3 mHsv = dhRgb2Hsv(mS);
    float nearActor = 1.0 - smoothstep(14.0, 24.0, d0);
    // Strict actor-color guards: Liu Bai's white hair stays crisp white & crimson blindfold stays true red across EVERY stage!
    float whiteGuard = nearActor * (1.0 - smoothstep(0.08, 0.24, mHsv.y)) * smoothstep(0.45, 0.72, mLum);
    float isRedH = max(smoothstep(0.050, 0.0, mHsv.x), smoothstep(0.92, 0.99, mHsv.x));
    float redGuard = nearActor * isRedH * smoothstep(0.36, 0.66, mHsv.y) * smoothstep(0.12, 0.34, mS.r - max(mS.g, mS.b));
    float actorGuard = clamp(max(whiteGuard, redGuard), 0.0, 1.0);
    float fireHot = smoothstep(0.18, 0.46, mS.r - mS.b) * smoothstep(0.36, 0.70, mS.r) * (1.0 - redGuard);
    float botW = smoothstep(0.76, 0.04, vUv.y);
    float worldMask = 1.0 - isSkyPx;

    // 1) P1 / Pre-Omen COOL steel-slate grade (cool blue-grey stone, dark night, orange restricted to trench & distant fires!)
    float coolW = clamp(1.0 - mHeat * 1.65, 0.0, 1.0);
    float neutralStone = worldMask * (1.0 - fireHot) * (1.0 - actorGuard);
    col *= mix(vec3(1.0), vec3(0.80, 0.92, 1.15), coolW * neutralStone * 0.82);
    col += vec3(0.003, 0.007, 0.018) * (1.0 - smoothstep(0.12, 0.58, mLum)) * coolW * worldMask * (1.0 - fireHot);

    // 2) Omen -> Motion: bottom-up molten orange warmth + deep blue-black shadow crush + heightened contrast!
    float underWarmW = mHeat * botW * worldMask * (1.0 - actorGuard * 0.88);
    col *= mix(vec3(1.0), vec3(1.22, 0.90, 0.60), underWarmW * 0.72);
    col += vec3(0.048, 0.013, 0.002) * mHeat * pow(botW, 1.85) * worldMask * (1.0 - whiteGuard * 0.94) * (1.0 - redGuard * 0.80);
    float shadowW = (1.0 - smoothstep(0.06, 0.42, mLum)) * (1.0 - fireHot) * worldMask;
    col = mix(col, col * vec3(0.62, 0.72, 0.96) + vec3(0.002, 0.005, 0.017), shadowW * clamp(mHeat * 0.48 + mHold * 0.36, 0.0, 0.74));
    // Enrich molten copper & fire brilliance as stage heat intensifies
    col *= mix(vec3(1.0), vec3(1.18, 1.04, 0.84), fireHot * mHeat * 0.65 * worldMask);

    // 3) Hero Hold dramatic split: luminous molten bottom, brooding dark silhouette contrast, warm lower rim!
    if (mHold > 0.005) {
      float silW = worldMask * (1.0 - fireHot) * (1.0 - whiteGuard * 0.82) * (1.0 - redGuard * 0.76);
      col *= mix(1.0, mix(0.76, 0.94, botW), silW * mHold * 0.65);
      col *= mix(vec3(1.0), vec3(1.15, 1.05, 0.88), fireHot * mHold * 0.50 * worldMask);
      // Crisp warm bottom-up silhouette rim accent on lower half of characters & stone edges
      float lowerEdge = pow(botW, 1.35) * smoothstep(0.04, 0.36, mLum) * (1.0 - smoothstep(0.45, 0.75, mLum)) * worldMask * (1.0 - whiteGuard);
      col += vec3(0.042, 0.014, 0.002) * lowerEdge * mHold;
    }

    // 4) Beat 4 Catch Climax: brightest shockwave peak — ONLY molten copper core flashes incandescent gold-white (NEVER washes out stone or actors into pale gray-beige!)
    if (mFlash > 0.005) {
      float copperCore = fireHot * smoothstep(0.50, 0.84, mLum) * smoothstep(0.28, 0.56, mS.r - mS.b) * (1.0 - smoothstep(0.56, 0.74, vUv.y)) * worldMask;
      float copperEdge = fireHot * smoothstep(0.32, 0.64, mLum) * (1.0 - smoothstep(0.56, 0.76, vUv.y)) * worldMask;
      // Rich incandescent molten gold edge -> near-white golden core strictly on the hottest molten channels
      col = mix(col, vec3(1.00, 0.62, 0.14), copperEdge * mFlash * 0.42);
      col = mix(col, vec3(1.00, 0.90, 0.52), copperCore * mFlash * 0.74);
      // Warm upward shockwave bounce on lower surfaces while keeping dark crust & stone shadows crisp (zero washed-out grey!)
      col *= 1.0 + mFlash * (0.04 + 0.12 * botW * (0.35 + 0.65 * fireHot)) * (1.0 - isSkyPx * 0.65) * (1.0 - whiteGuard * 0.72);
      // Gentle upper-shoulder rolloff only above 0.82 linear so highlights glow incandescent without flat-white clipping or dull compression
      vec3 over = max(vec3(0.0), col - vec3(0.82));
      col = min(col, vec3(0.82)) + over / (vec3(1.0) + over * (2.6 * mFlash + 0.4));
    }

    // 5) Final crisp-white hair safeguard (allows subtle warm kiss, guarantees hair NEVER turns orange!)
    if (whiteGuard > 0.02) {
      float wLum = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 cleanHair = vec3(wLum * 1.03, wLum * 1.00, wLum * 0.97);
      col = mix(col, cleanHair, whiteGuard * 0.72);
    }
    col = clamp(col, 0.0, 1.0);
  }
#ifdef PIXEL
  // Never paint background geometry's dark depth-edge ink outline on top of transparent glowing flames/HDR emissives
  float hdrPeak = max(c0s.r, max(c0s.g, c0s.b));
  float warmFire = smoothstep(0.32, 0.72, c0s.r - c0s.b) * smoothstep(0.35, 0.72, c0s.r);
  float noInk = max(smoothstep(0.95, 1.45, hdrPeak), warmFire);
  ink *= (1.0 - noInk * 0.96);
  vec4 groundFog = vec4(0.0);
  if (uGroundFogOn > 0.5) {
    groundFog = texture2D(tGroundFog, vUv);
    // Attenuate depth-edge ink outlines behind dense ground fog so hidden landmarks never bleed outlines through mist
    ink *= pow(clamp(1.0 - groundFog.a, 0.0, 1.0), 1.8);
  }
  vec3 inkFinal = uInkCol * 0.25;
  if (uCraft > 3.5 && ink > 0.001) {
    // Deep cinnabar-umber iron-wire contour (linear equivalent of sRGB vec3(0.20, 0.09, 0.06))
    inkFinal = vec3(0.032, 0.006, 0.003);
  } else if (uCraft < 0.5 && uPxPolish > 0.5 && ink > 0.001) {
    // Eastward / Celeste style tinted deep-ink pixel outline (harmonized with cinnabar-umber in Dunhuang 2x mode)
    vec3 nb = aces(safeHdr(texture2D(tColor, nearUv).rgb) * uExposure);
    inkFinal = uDhGrade > 0.5
      ? mix(vec3(0.032, 0.008, 0.004), nb * vec3(0.24, 0.22, 0.28), 0.52)
      : mix(uInkCol * 0.22, nb * vec3(0.24, 0.26, 0.36), 0.72);
  }
  col = mix(col, inkFinal, ink);
#else
  vec4 groundFog = uGroundFogOn > 0.5 ? texture2D(tGroundFog, vUv) : vec4(0.0);
#endif
  // Smooth cinematic volumetric ground fog composite (post-ink & post-Dunhuang-quantize so mist stays velvety with ZERO bands or dithering;
  // skips purple shadow uLift/uGain so night/dawn air keeps its pure calibrated blue-grey / cyan-white hue)
  if (uGroundFogOn > 0.5 && groundFog.a > 0.001) {
    vec3 fg = safeHdr(groundFog.rgb / max(groundFog.a, 1e-4));
    fg *= uExposure;
    float fl = dot(fg, vec3(0.2126, 0.7152, 0.0722));
    fg = mix(vec3(fl), fg, 0.92 * (1.0 - uDesat));
    fg = aces(fg);
    fg = mix(fg, fg * fg * (3.0 - 2.0 * fg), uCurve * 0.25);
    col = mix(col, clamp(fg, 0.0, 1.0), clamp(groundFog.a, 0.0, 1.0));
  }
  // 2-frame graphic woodblock impact frame on 破势 / 拼刀胜出 / 一闪 highlights
  if (uImpact > 0.01 && uImpact < 1.5) {
    float il = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 imp = mix(vec3(0.05, 0.04, 0.09), vec3(1.0, 0.96, 0.86), step(0.38, il));
    col = mix(col, imp, uImpact * 0.76);
  }
  // act-139 A3: 剑戟片水墨滤镜 (Kurosawa / woodblock monochrome preserving vivid blood red & golden parry/lantern cues)
  if (uCinemaInk > 0.01) {
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    float hiLum = smoothstep(0.06, 0.88, lum);
    vec3 sumi = mix(vec3(0.06, 0.07, 0.09), vec3(0.95, 0.92, 0.86), hiLum);
    float redKeep = smoothstep(0.16, 0.34, col.r - max(col.g, col.b)) * smoothstep(0.18, 0.42, col.r);
    float goldKeep = smoothstep(0.18, 0.36, min(col.r, col.g * 1.1) - col.b) * smoothstep(0.34, 0.68, col.r);
    float keep = clamp(max(redKeep * 1.15, goldKeep * 0.92), 0.0, 1.0);
    vec3 vivid = mix(sumi, col * vec3(1.08, 1.02, 0.96), keep);
    col = mix(col, vivid, uCinemaInk);
  }
  // Opening CG stylized flashback filter (素雪墨卷 · 孤红劫火 — Pure Sumi-Ink B&W Memory × Strictly Fire & Crimson Red Only, uMemory 0..1):
  // Everything except emissive fire/embers and true crimson red (blood, red silk, red lacquer) is drained into pure,
  // crisp black-and-white Sumi-ink & Xuan-paper monochrome (zero beige/tan/wood/firelit-snow color leak!).
  if (uMemory > 0.001) {
    float ml = dot(col, vec3(0.2126, 0.7152, 0.0722));
    // Perceptual luminance with lifted shadow curve (clear brick/raider detail, crisp bright snow)
    float pl = pow(clamp(ml, 0.0, 1.0), 0.4545);
    float plCurve = smoothstep(0.0, 0.94, pow(pl, 0.84));
    // Soft 6-step Sumi woodblock tonal wash (stylized ink-print feel, smooth anti-aliased transitions)
    float plStep = (floor(plCurve * 6.0) + smoothstep(0.28, 0.72, fract(plCurve * 6.0))) / 6.0;
    float inkL = mix(plCurve, plStep, 0.44);
    // 100% pure neutral Black & White Sumi-ink -> Silver-ash -> Xuan-paper snow linear ramp (lifted airy shadows, zero crush!)
    vec3 inkDeep = vec3(0.017, 0.018, 0.020);   // 柔墨暗部 (soft lifted charcoal ink, sRGB ~#252629)
    vec3 inkMid  = vec3(0.112, 0.114, 0.118);   // 烟灰石墙 (readable sculpted dark bricks & eaves, sRGB ~#5e6062)
    vec3 inkMist = vec3(0.375, 0.378, 0.382);   // 银霜 (pure neutral silver grey)
    vec3 inkSnow = vec3(0.860, 0.860, 0.862);   // 素雪 (pure crisp white snow)
    vec3 sumi = mix(inkDeep, inkMid, smoothstep(0.02, 0.38, inkL));
    sumi = mix(sumi, inkMist, smoothstep(0.36, 0.70, inkL));
    sumi = mix(sumi, inkSnow, smoothstep(0.68, 0.96, inkL));
    // Strict selective color isolation on raw linear HDR c0 (BEFORE Dunhuang warm-accent boost):
    // Rejects ALL walls, red-lacquer pillars, clay bricks & firelit masonry so ONLY snow blood, red silk & real emissive fire draw the eye!
    // 1. Pure ruby-crimson focal red (ONLY snow blood pools & child's red hair ribbon):
    // Blood (0x761012/0x921618) & ribbon (0xb4161e) have raw linear R/max(G,B) > 14x with B >= G,
    // whereas red-lacquer Han pillars (0x8e3b2c), clay bricks & firelit masonry stay lower with warm G > B!
    float rawMaxGB = max(c0.g, c0.b);
    float rawRedRatio = c0.r / max(rawMaxGB, 0.002);
    float pureCrimsonHue = 1.0 - smoothstep(0.98, 1.24, c0.g / max(c0.b, 0.002));
    float bloodMask = smoothstep(9.5, 14.5, rawRedRatio) * smoothstep(0.022, 0.075, c0.r - rawMaxGB) * pureCrimsonHue;
    // 2. Strictly real HDR emissive flames, embers & sparks (never non-emissive firelit walls or bricks!)
    float hdrMax = max(c0.r, max(c0.g, c0.b));
    float hdrWarm = c0.r / max(c0.b, 0.02);
    float fireEmissive = smoothstep(0.92, 1.38, hdrMax) * smoothstep(1.50, 2.35, hdrWarm) * smoothstep(0.72, 1.12, c0.r);
    // Catch thin outer scarlet-orange flame tips (still emissive > 0.68, high R/B > 4.2, clean bright yellow-orange tongue)
    float fireTip = smoothstep(0.68, 1.02, c0.r) * smoothstep(4.2, 6.8, hdrWarm) * smoothstep(0.24, 0.52, c0.r - c0.g * 0.65);
    float fireMask = clamp(max(fireEmissive, fireTip), 0.0, 1.0);
    float keepColor = clamp(max(bloodMask * 1.18, fireMask * 1.15), 0.0, 1.0);
    // Vivid cinnabar-crimson blood & luminous vermilion-gold fire against pure B&W ink snow
    vec3 flameTone = col * vec3(1.18, 0.88, 0.52);
    vec3 bloodTone = col * vec3(1.32, 0.28, 0.28);
    vec3 vividAccent = mix(flameTone, bloodTone, bloodMask * (1.0 - fireMask * 0.82));
    vec3 stylized = mix(sumi, vividAccent, keepColor);
    // Crisp, delicate Sumi-ink brush contours (guarded strictly off flames & far snow mist)
    float noFireEdge = 1.0 - max(smoothstep(0.82, 1.32, hdrMax), fireMask) * 0.96;
    float dEdge = max(max(abs(dl - d0), abs(dr - d0)), max(abs(du - d0), abs(dd - d0))) / max(d0, 0.001);
    float sEdge = smoothstep(0.024, 0.070, dEdge) * (1.0 - smoothstep(32.0, 62.0, d0)) * noFireEdge;
    stylized = mix(stylized, vec3(0.010, 0.010, 0.012), clamp(sEdge * 0.58, 0.0, 0.60));
    // Ultra-fine organic Xuan-paper micro-grain (zero grid artifacts!)
    vec2 sp = floor(gl_FragCoord.xy * (720.0 / max(uRes.y, 1.0)) * 0.5);
    float paperGrain = (dhHash(sp) - 0.5) * 0.014 * (0.30 + 0.70 * pl);
    stylized = max(vec3(0.0), stylized + vec3(paperGrain));
    // Soft poetic Sumi-ink wash edge fade (pure neutral ink framing, never crushes shadow edges)
    vec2 mq = (vUv - 0.5) * vec2(1.06, 1.04);
    float memRad = length(mq);
    float softDream = smoothstep(0.40, 0.86, memRad);
    vec3 vividMem = mix(stylized, stylized * 0.60 + vec3(0.014, 0.014, 0.016), softDream * 0.50);
    col = mix(col, vividMem, uMemory);
  }
  // vignette + cinema-grade organic radial crimson low-HP pulse (in HD-2D, smooth native pass runs in BLIT_FS)
  if (!hd2d) {
    vec2 q = vUv - 0.5; q.x *= uRes.x / uRes.y * 0.75;
    float rq = length(q);
    col *= 1.0 - uVig * smoothstep(0.25, 0.85, rq);
    if (uBloodVig > 0.001) {
      vec2 eb = abs(vUv - 0.5) * 2.0;
      float ed = max(length(eb * vec2(0.86, 1.0)), max(eb.x, eb.y) * 0.94);
      float bv = smoothstep(0.42, 1.04, ed) * uBloodVig;
      float rim = smoothstep(0.74, 1.02, ed) * uBloodVig;
      col = mix(col, col * vec3(0.66, 0.14, 0.12) + vec3(0.28, 0.009, 0.007), clamp(bv * 0.82, 0.0, 0.78));
      col += vec3(0.26, 0.008, 0.006) * clamp(rim * 0.65, 0.0, 0.44);
    }
  }
  // 12-05 「听出来的世界」: only what she has heard is there (look/heardWorld.ts; one uniform branch when off)
${HEARD_GLSL_MAIN}
  // flash
  col = mix(col, uFlashCol, uFlash);
  col = toSRGB(clamp(col, 0.0, 1.0));
  if (uSetpieceHdr > 0.5 && uFlash >= 0.95) {
    col = toSRGB(clamp(uFlashCol, 0.0, 1.0));
  }
  if (uImpact > 1.5 && uImpact < 2.5) {
    // High-contrast silhouette impact frame (Temple: pure crisp white backdrop + ink-black figures + blazing crimson-gold horizontal slash — ZERO grey fog!)
    float slashCore = step(2.8, hdrPeakPre);
    float slashEdge = step(1.9, hdrPeakPre);
    if (slashEdge > 0.5) {
      col = slashCore > 0.5 ? vec3(1.0, 0.96, 0.72) : vec3(0.90, 0.14, 0.09);
    } else if (d0 < 14.5) {
      col = vec3(0.03, 0.035, 0.05);
    } else {
      col = vec3(0.99, 0.99, 1.0);
    }
  } else if (uImpact >= 2.5) {
    // High-contrast snow-night flash frame (CxHall: pitch-black backdrop + crisp white silhouettes + single thin white slash & sliced snowflakes — ZERO red, ZERO moon, ZERO floor block!)
    float fgWhite = step(d0, 22.0) * step(1.55, hdrPeakPre);
    col = fgWhite > 0.5 ? vec3(0.99, 0.995, 1.0) : vec3(0.010, 0.012, 0.018);
  }
  // Sub-LSB triangular-PDF dither (< 1/255, invisible) ONLY when natural volumetric sky is active: completely eliminates 8-bit dark-sky contour banding!
  if (uDhFilterB.w > 0.5) {
    float rA = fract(0.7548776662 * gl_FragCoord.x + 0.5698402909 * gl_FragCoord.y);
    float rB = fract(0.7548776662 * (gl_FragCoord.x + 37.0) + 0.5698402909 * (gl_FragCoord.y + 19.0));
    float triLsb = (rA + rB - 1.0) * (0.88 / 255.0);
    col = clamp(col + vec3(triLsb), 0.0, 1.0);
  }
  // occluded character silhouette outline (hero/ally: warm ivory-gold, foe: vermilion; zero cost on unoccluded pixels)
  float occA = c0.a;
  if (occA < 0.88) {
    vec2 os = px * max(1.0, floor(uRes.y / 420.0 + 0.5));
    float aL = texture2D(tColor, vUv - vec2(os.x, 0.0)).a;
    float aR = texture2D(tColor, vUv + vec2(os.x, 0.0)).a;
    float aU = texture2D(tColor, vUv + vec2(0.0, os.y)).a;
    float aD = texture2D(tColor, vUv - vec2(0.0, os.y)).a;
    float maxN = max(max(aL, aR), max(aU, aD));
    float minN = min(min(aL, aR), min(aU, aD));
    bool isHero = min(occA, minN) < 0.36;
    bool isEdge = maxN >= 0.88 || (isHero && maxN > 0.44) || (!isHero && minN < 0.36);
    vec3 occCol = isHero ? vec3(1.0, 0.90, 0.62) : vec3(1.0, 0.40, 0.32);
    vec3 occFill = isHero ? vec3(0.10, 0.12, 0.20) : vec3(0.28, 0.06, 0.06);
    float fade = 1.0 - uFlash * 0.7;
    col = isEdge ? mix(col, occCol, 0.92 * fade) : mix(col, occFill, 0.22 * fade);
  }
  if (!hd2d) {
    col = separateUiBackground(col, vUv);
    col += (hash(vUv * uRes + uTime) - 0.5) / 255.0;   // dither against banding
  }
  gl_FragColor = vec4(col, 1.0);
}`;
// the art buffer → screen: whole device pixels per art pixel, centred (the < 1 art px remainder is cropped evenly).
// In HD-2D mode (uHd2d > 0.5): razor-sharp 2x pixel world in the central combat band + native-resolution 12-tap optical bokeh
// tilt-shift + native-resolution velvety HDR bloom + native smooth vignette (Octopath Traveler pipeline).
const BLIT_FS = `precision highp float;
uniform sampler2D tLo; uniform sampler2D tBloom;
uniform vec2 uLoRes, uOff, uScreenRes; uniform float uK, uHd2d, uSmoothBloom, uCraftDof, uDofFast, uBloomCap, uVig, uBloodVig, uTime;
${UI_SCENE_GLSL}
float hash2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 p = floor((gl_FragCoord.xy - uOff) / uK);
  vec2 uvSnap = (clamp(p, vec2(0.0), uLoRes - 1.0) + 0.5) / uLoRes;
  vec3 col = texture2D(tLo, uvSnap).rgb;
  if (uHd2d < 0.5 && uSmoothBloom > 0.5 && uBloomCap > 0.001) {
    vec2 uvCont = clamp((gl_FragCoord.xy - uOff) / (uK * uLoRes), vec2(0.0), vec2(1.0));
    vec4 bt = texture2D(tBloom, uvCont);
    vec3 rBl = bt.rgb * bt.a;
    vec3 sBl = vec3(rBl.r >= 0.0 && rBl.r < 64.0 ? rBl.r : 0.0, rBl.g >= 0.0 && rBl.g < 64.0 ? rBl.g : 0.0, rBl.b >= 0.0 && rBl.b < 64.0 ? rBl.b : 0.0);
    vec3 bl = min(sBl, vec3(uBloomCap));
    vec3 glowSRGB = pow(max(bl, vec3(1e-5)), vec3(1.0 / 2.2));
    col = clamp(col + glowSRGB * (1.0 - col * 0.48) * 0.72, 0.0, 1.0);
  }
  if (uHd2d > 0.5) {
    vec2 uvCont = clamp((gl_FragCoord.xy - uOff) / (uK * uLoRes), vec2(0.0), vec2(1.0));
    // 1. native-resolution silky optical tilt-shift bokeh (middle combat zone stays 100% razor-sharp 2x pixels;
    //    radius normalized to 720p; mid tier uses lightweight 4-tap bokeh for WeChat mobile GPU safety)
    float dofBand = smoothstep(0.25, 0.54, abs(uvCont.y - 0.48)) * uCraftDof;
    if (dofBand > 0.01) {
      float scale = max(uScreenRes.y / 720.0, 0.5);
      vec2 br = (1.0 / max(uScreenRes, vec2(1.0))) * (5.2 * scale * dofBand);
      vec3 acc;
      if (uDofFast > 0.5) {
        acc = texture2D(tLo, uvCont).rgb * 0.24;
        acc += texture2D(tLo, clamp(uvCont + vec2( br.x,  br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.19;
        acc += texture2D(tLo, clamp(uvCont + vec2(-br.x,  br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.19;
        acc += texture2D(tLo, clamp(uvCont + vec2( br.x, -br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.19;
        acc += texture2D(tLo, clamp(uvCont + vec2(-br.x, -br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.19;
      } else {
        acc = texture2D(tLo, uvCont).rgb * 0.16;
        acc += texture2D(tLo, clamp(uvCont + vec2( br.x,  br.y) * 0.46, vec2(0.0), vec2(1.0))).rgb * 0.08;
        acc += texture2D(tLo, clamp(uvCont + vec2(-br.x,  br.y) * 0.46, vec2(0.0), vec2(1.0))).rgb * 0.08;
        acc += texture2D(tLo, clamp(uvCont + vec2( br.x, -br.y) * 0.46, vec2(0.0), vec2(1.0))).rgb * 0.08;
        acc += texture2D(tLo, clamp(uvCont + vec2(-br.x, -br.y) * 0.46, vec2(0.0), vec2(1.0))).rgb * 0.08;
        acc += texture2D(tLo, clamp(uvCont + vec2( br.x,  0.0), vec2(0.0), vec2(1.0))).rgb * 0.065;
        acc += texture2D(tLo, clamp(uvCont + vec2(-br.x,  0.0), vec2(0.0), vec2(1.0))).rgb * 0.065;
        acc += texture2D(tLo, clamp(uvCont + vec2( 0.0,  br.y), vec2(0.0), vec2(1.0))).rgb * 0.065;
        acc += texture2D(tLo, clamp(uvCont + vec2( 0.0, -br.y), vec2(0.0), vec2(1.0))).rgb * 0.065;
        acc += texture2D(tLo, clamp(uvCont + vec2( br.x,  br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.065;
        acc += texture2D(tLo, clamp(uvCont + vec2(-br.x,  br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.065;
        acc += texture2D(tLo, clamp(uvCont + vec2( br.x, -br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.065;
        acc += texture2D(tLo, clamp(uvCont + vec2(-br.x, -br.y) * 0.72, vec2(0.0), vec2(1.0))).rgb * 0.065;
      }
      col = mix(col, acc, smoothstep(0.0, 0.65, dofBand) * 0.90);
    }
    // 2. native-resolution velvety HDR bloom floating smoothly over crisp 2x pixels
    if (uBloomCap > 0.001) {
      vec4 bt = texture2D(tBloom, uvCont);
      vec3 rBl = bt.rgb * bt.a;
      vec3 sBl = vec3(rBl.r >= 0.0 && rBl.r < 64.0 ? rBl.r : 0.0, rBl.g >= 0.0 && rBl.g < 64.0 ? rBl.g : 0.0, rBl.b >= 0.0 && rBl.b < 64.0 ? rBl.b : 0.0);
      vec3 bl = min(sBl, vec3(uBloomCap));
      vec3 glowSRGB = pow(max(bl, vec3(1e-5)), vec3(1.0 / 2.2));
      col = clamp(col + glowSRGB * (1.0 - col * 0.48) * 0.80, 0.0, 1.0);
    }
    // 3. native-resolution smooth cinematic vignette + low-HP radial crimson pulse + UI background separation + fine native dither
    vec2 q = uvCont - 0.5; q.x *= uScreenRes.x / max(uScreenRes.y, 1.0) * 0.75;
    float rq = length(q);
    col *= 1.0 - uVig * smoothstep(0.28, 0.88, rq);
    if (uBloodVig > 0.001) {
      vec2 eb = abs(uvCont - 0.5) * 2.0;
      float ed = max(length(eb * vec2(0.86, 1.0)), max(eb.x, eb.y) * 0.94);
      float bv = smoothstep(0.42, 1.04, ed) * uBloodVig;
      float rim = smoothstep(0.74, 1.02, ed) * uBloodVig;
      col = mix(col, col * vec3(0.76, 0.20, 0.18) + vec3(0.44, 0.032, 0.028), clamp(bv * 0.80, 0.0, 0.78));
      col += vec3(0.46, 0.035, 0.025) * clamp(rim * 0.64, 0.0, 0.46);
    }
    col = separateUiBackground(col, uvCont);
    col += (hash2(gl_FragCoord.xy + uTime) - 0.5) / 255.0;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export const GRADE = {
  ink: 0.85, exposure: 1.05, sat: 1.12, vig: 0.55, bloodVig: 0, desat: 0, cinemaInk: 0, memory: 0, pauseDim: 0, pauseDepth: 6.8,
  lift: new THREE.Color(0.02, 0.015, 0.05), gain: new THREE.Color(1.0, 0.98, 1.02), inkCol: new THREE.Color(0.05, 0.03, 0.08),
  flash: 0, flashCol: new THREE.Color(1, 1, 1), split: 0, impact: 0,
  /** Setpiece-level HalfFloat render-target switch: enabled at setpiece start, disabled at end so mobile never rebuilds FBO mid-climax. */
  setpieceHdr: false,
  /** Hold GRADE.flash without decay strictly on Temple/CxHall pure-white flash frames; false everywhere else. */
  flashHold: false,
  bloomStrength: 0.85, bloomRadius: 0.55, bloomThreshold: 1.05,   // 2026-11-13: only real glows bloom, not white cloth
};

const uniforms = () => ({
  ...FIELD,
  ...uiSceneUniforms(),
  ...HEARDU,
  tColor: { value: null as THREE.Texture | null }, tDepth: { value: null as THREE.Texture | null }, tBloom: { value: null as THREE.Texture | null }, tGroundFog: { value: null as THREE.Texture | null }, uGroundFogOn: { value: 0 }, uBloomCap: { value: 0.7 }, uBands: { value: 6 }, uRes: { value: new THREE.Vector2(4, 4) }, uNear: { value: 0.1 }, uFar: { value: 400 },
  uInk: { value: 1 }, uInkT: { value: 0.05 }, uInkStep: { value: 1 }, uFog: { value: new THREE.Vector3() }, uExposure: { value: 1 }, uSat: { value: 1 }, uVig: { value: 0.5 }, uBloodVig: { value: 0 }, uFlash: { value: 0 }, uSplit: { value: 0 }, uImpact: { value: 0 }, uSetpieceHdr: { value: 0 }, uTime: { value: 0 }, uDesat: { value: 0 }, uCurve: { value: 0 }, uCraft: CRAFTU.uCraft, uPxPolish: CRAFTU.uPxPolish, uDhGrade: CRAFTU.uDhGrade, uCraftDof: CRAFTU.uCraftDof, uCraftGrain: CRAFTU.uCraftGrain, uCinemaInk: { value: 0 }, uMemory: { value: 0 }, uFastPost: { value: 0 }, uAoStr: { value: 0 }, uAoHigh: { value: 0 }, uHazeStr: { value: 0 }, uSunGlow: { value: 0 }, uDayK: { value: 0.5 }, uDhContrast: { value: 1 }, uSmoothBloom: { value: 0 },
  uFlashCol: { value: new THREE.Color() }, uLift: { value: new THREE.Color() }, uGain: { value: new THREE.Color(1, 1, 1) }, uInkCol: { value: new THREE.Color() }, uAoCol: { value: new THREE.Color(0.12, 0.24, 0.34) }, uHazeCol: { value: new THREE.Color(0x162e3c) },
  uDhFilterA: { value: new THREE.Vector4(0.46, 1.0, 0.0, 0.0) }, uDhFilterB: { value: new THREE.Vector4(0.48, 0.76, 1.0, 0.0) }, uPauseFocus: { value: new THREE.Vector4(0, 6.8, 0.66, 0.52) }, uCineFocus: { value: new THREE.Vector4(38, 52, 0, 1.0) }, uMintGrade: { value: new THREE.Vector4(0, 0, 0, 0) }, uMintAir: { value: new THREE.Vector4(0, 0, 0, 0) },
});

/** the art rows at pixel size 1 on a high-density screen (2× ≈ 450 rows, 3× ≈ 300): a 1080p desktop window's look */
export const PX_ROWS = 900;
export class Post {
  rt: THREE.WebGLRenderTarget; bloom: UnrealBloomPass | null = null; mat: THREE.ShaderMaterial; quad: THREE.Mesh; cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); qs = new THREE.Scene();
  /** pixel look: the final pass of the standard look and of the pixel look, the low-res LDR target and the upscale */
  matStd: THREE.ShaderMaterial; matPx: THREE.ShaderMaterial; lo: THREE.WebGLRenderTarget; blit: THREE.ShaderMaterial; bs = new THREE.Scene();
  /** art pixel size in CSS px (0 = standard look) */
  pixel = 0;
  /** MSAA samples the GPU allows on the HDR targets (0 = none: no WebGL2 / no float colour buffers) */
  readonly msaa: number;
  /** half-float targets drawable (else 8-bit, look/bloomMips.ts halfFloatOk) */
  readonly hdr: boolean;
  /** the UI-layer 3D scene at native resolution (look/uiPass.ts) */
  ui: UiPass;
  private size = { w: 4, h: 4, dpr: 1 };
  private bloomSize = { w: 256, h: 256 };
  /** true when pixel mode renders 1:1 at exact screen dimensions (k === 1, Wa === W, Ha === H) so non-HD2D can skip the intermediate lo FBO + blit pass */
  private directPix = false;
  /** Lazy-allocated Cinema Lens optical pipeline (never created or invoked while CINE_LENS is off). */
  private cinePass: CineLensPass | null = null;
  private cinePostReady = false;
  private cinePostPromise: Promise<void> | null = null;
  private ensureBloom(): UnrealBloomPass {
    if (this.bloom) return this.bloom;
    const b = new UnrealBloomPass(new THREE.Vector2(this.bloomSize.w, this.bloomSize.h), GRADE.bloomStrength, GRADE.bloomRadius, GRADE.bloomThreshold);
    if (!this.hdr) bloom8bit(b);
    // Preserve rt alpha (occluded character silhouette mask) when standard-mode bloom blends onto this.rt
    const bCopy = (b as unknown as { materialCopy?: THREE.Material }).materialCopy;
    if (bCopy) {
      bCopy.blending = THREE.CustomBlending;
      bCopy.blendEquation = THREE.AddEquation; bCopy.blendSrc = THREE.SrcAlphaFactor; bCopy.blendDst = THREE.OneFactor;
      bCopy.blendEquationAlpha = THREE.AddEquation; bCopy.blendSrcAlpha = THREE.ZeroFactor; bCopy.blendDstAlpha = THREE.OneFactor;
    }
    this.bloom = b;
    return b;
  }
  constructor(private renderer: THREE.WebGLRenderer) {
    const cap = renderer.capabilities, ext = renderer.extensions;
    // Mini-games (__WX__: WeChat / TapTap) stay strictly on 8-bit RGBA8 targets with no UnrealBloomPass:
    // avoids boot-time HalfFloat FBO probing, prevents 22× RGBA16F VRAM spikes if the player toggles 高画质 in Settings,
    // and eliminates TapTap Android libwebglhost.so SIGSEGV when reallocating HalfFloat FBOs at runtime.
    this.hdr = !__WX__ && halfFloatOk(renderer);
    // Disable offscreen WebGL2 MSAA FBOs on mini-games (__WX__): combining samples > 0 with RGBA16F + DepthTexture
    // triggers native Adreno/Mali glBlitFramebuffer driver crashes (闪退) on Redmi/HyperOS WeChat clients.
    this.msaa = !__WX__ && cap.isWebGL2 && this.hdr && ext.has('EXT_color_buffer_float') ? Math.min(4, cap.maxSamples || 0) : 0;
    // Use 8-bit RGBA8 when bloom is disabled on mobile tiers (halves framebuffer memory & tile GPU bandwidth).
    const rtType = this.hdr && !mobileTargets() ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: rtType, depthTexture: new THREE.DepthTexture(4, 4), samples: 0 });
    this.rt.depthTexture.type = THREE.UnsignedIntType;
    const mk = (pixel: boolean) => {
      const u = uniforms(); u.tColor.value = this.rt.texture; u.tDepth.value = this.rt.depthTexture; u.tGroundFog.value = this.rt.texture;
      return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS(pixel), depthTest: false, depthWrite: false, uniforms: u });
    };
    this.matStd = this.mat = mk(false); this.matPx = mk(true);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.quad.frustumCulled = false; this.qs.add(this.quad);
    this.lo = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false });
    this.blit = new THREE.ShaderMaterial({ vertexShader: BLIT_VS, fragmentShader: BLIT_FS, depthTest: false, depthWrite: false,
      uniforms: { ...uiSceneUniforms(), tLo: { value: this.lo.texture }, tBloom: { value: this.rt.texture as THREE.Texture | null }, uLoRes: { value: new THREE.Vector2(4, 4) }, uOff: { value: new THREE.Vector2() }, uScreenRes: { value: new THREE.Vector2(4, 4) }, uK: { value: 2 }, uHd2d: { value: 0 }, uSmoothBloom: { value: 0 }, uCraftDof: CRAFTU.uCraftDof, uDofFast: { value: 0 }, uBloomCap: { value: 0 }, uVig: { value: 0.4 }, uBloodVig: { value: 0 }, uTime: { value: 0 } } });
    const bq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blit); bq.frustumCulled = false; this.bs.add(bq);
    this.ui = new UiPass(renderer, this.msaa, this.hdr);
  }
  setSize(w: number, h: number, dpr: number) {
    this.size = { w, h, dpr };
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    // MSAA on the HDR target only where art pixels are screen pixels (1×, standard); chunky art pixels stay hard-edged
    // (high-DPI screens alias less and pay more per sample: ×2 there)
    // (11-18 微信帧率: the 中 / 低 tiers draw the world without MSAA)
    const T = tierNow(), msx = QUALITY.tier === 'ultra' ? this.msaa : dpr >= 1.75 ? Math.min(2, this.msaa) : this.msaa, ms = this.pixel <= 1 && T.worldMsaa ? msx : 0;
    const wantType = this.hdr && (!mobileTargets() || !!VOLUMETRIC_SKY.active || GRADE.setpieceHdr) ? THREE.HalfFloatType : THREE.UnsignedByteType;
    if (this.rt.samples !== ms || this.rt.texture.type !== wantType) { this.rt.samples = ms; this.rt.texture.type = wantType; this.rt.dispose(); }
    if (this.pixel > 0) {
      // art buffer: PX.size CSS px per art pixel (device px per art px = size × dpr), a little larger than the screen, centred
      // device px per art pixel. A plain screen (dpr < 1.5): whole multiples of the CSS pixel, as always. A high-density screen
      // (phones, 2× laptops): sized from the screen's height so the picture has PX_ROWS / size rows whatever the screen — the
      // same pixel feel as a desktop window (act-17 用户：「手机上看2x像素又太糊了，可以让我在电脑端和手机端看起来像素感一致吗」;
      // a phone is only ~390 CSS px tall, so 2 CSS px a pixel left it with ~195 rows)
      const pixel = lowTargets() && QUALITY.choice === 'auto' && QUALITY.reducedWorld ? this.pixel + 1 : this.pixel;
      // Always snap art-pixel scale k to an integer so BLIT_FS never produces fractional 2px/3px scanline stripes when panning.
      const rawK = dpr < 1.5 ? ((CRAFT.on || PX_POLISH.on) && pixel >= 2 ? H * pixel / PX_ROWS : pixel * dpr) : H * pixel / PX_ROWS;
      const k = Math.max(1, Math.round(rawK));
      const Wa = Math.max(1, Math.ceil(W / k)), Ha = Math.max(1, Math.ceil(H / k));
      this.directPix = k === 1 && Wa === W && Ha === H;
      this.rt.setSize(Wa, Ha);
      this.lo.setSize(this.directPix && CRAFT.mode !== 'hd2d' ? 4 : Wa, this.directPix && CRAFT.mode !== 'hd2d' ? 4 : Ha);
      this.bloomSize = { w: mobileTargets() || !this.hdr ? 32 : Wa, h: mobileTargets() || !this.hdr ? 32 : Ha };
      this.bloom?.setSize(this.bloomSize.w, this.bloomSize.h);
      (this.matPx.uniforms.uRes.value as THREE.Vector2).set(Wa, Ha);
      const bu = this.blit.uniforms; (bu.uLoRes.value as THREE.Vector2).set(Wa, Ha); bu.uK.value = k; (bu.uOff.value as THREE.Vector2).set((W - Wa * k) / 2, (H - Ha * k) / 2); (bu.uScreenRes.value as THREE.Vector2).set(W, H);
      PXU.uArtH.value = Ha;
    } else {
      this.rt.setSize(W, H);
      this.bloomSize = { w: Math.max(1, Math.round(W / 2)), h: Math.max(1, Math.round(H / 2)) };
      this.bloom?.setSize(this.bloomSize.w, this.bloomSize.h);
      PXU.uArtH.value = H;
    }
    (this.matStd.uniforms.uRes.value as THREE.Vector2).set(W, H);
    // the UI layer at no more than the tier's device px per CSS px (高 3 = native on any phone; 中 2; 低 1.5), drawn back over the
    // full-resolution frame with linear filtering
    const rawUiDpr = !mobileTargets() && QUALITY.tier !== 'high' && QUALITY.tier !== 'ultra' ? (QUALITY.tier === 'low' ? 1.5 : 2) : T.uiDpr;
    const uiDpr = QUALITY.phone ? Math.min(2, rawUiDpr) : rawUiDpr;
    const uk = Math.min(1, uiDpr / Math.max(1, dpr));
    this.ui.setSize(Math.max(1, Math.round(W * uk)), Math.max(1, Math.round(H * uk)), mobileTargets() ? 0 : msx);
  }
  /** switch the pixel look (0 = standard, else CSS px per art pixel) */
  setPixel(n: number) { if (n === this.pixel) return; this.pixel = n; this.setSize(this.size.w, this.size.h, this.size.dpr); }
  /** Queue the initial full-screen shader while the CPU builds the first room.
   * Only request the output space of the first pass. Pixel switches have their own warmup. */
  prewarmFirstFrame() {
    const r = this.renderer;
    if (!r.extensions.has('KHR_parallel_shader_compile')) return;
    const target = r.getRenderTarget(), material = this.quad.material;
    try {
      this.quad.material = this.pixel > 0 ? this.matPx : this.matStd;
      const smooth = !mobileTargets() && this.hdr && LOOK_TUNER.bloomMode === 'smooth';
      const blit = this.pixel > 0 && (!this.directPix || CRAFT.mode === 'hd2d' || smooth);
      r.setRenderTarget(blit ? this.lo : null);
      r.compile(this.qs, this.cam);
      if (blit) { r.setRenderTarget(null); r.compile(this.bs, this.cam); }
    } catch (error) {
      // An early submission is optional. Allow the normal render to retry.
      console.warn('[post] first-frame warmup failed', error);
    } finally {
      this.quad.material = material;
      r.setRenderTarget(target);
    }
  }
  /** Precompile CineLens shaders AND Post's offscreen-RT (`srgb-linear`) final pass ahead of cutscenes. */
  prewarmCine(renderer = this.renderer): Promise<void> | void {
    if (!this.cinePass) this.cinePass = new CineLensPass();
    if (this.cinePass.isReady() && this.cinePostReady) return;
    if (this.cinePostPromise) return this.cinePostPromise;
    const cineJob = this.cinePass.prewarm(renderer, this.rt, this.hdr);
    const hasParallel = renderer.extensions.has('KHR_parallel_shader_compile');
    const prevRt = renderer.getRenderTarget();
    const prevMat = this.quad.material;
    const jobs: Array<Promise<unknown>> = [];
    if (cineJob) jobs.push(cineJob);
    try {
      // When CineLens is active, Post renders `this.qs` (`matPx`/`matStd`) and `this.bs` (`blit`)
      // into `cineLdr` (offscreen RT -> srgb-linear), whereas normal play renders to `null` (srgb).
      // Precompile the srgb-linear variant here so Frame 1 of any cutscene/shift never stalls ~5s!
      const cineLdr = this.cinePass.getLdrTarget(
        Math.max(4, Math.round(this.size.w * this.size.dpr)),
        Math.max(4, Math.round(this.size.h * this.size.dpr)),
        this.hdr,
      );
      renderer.setRenderTarget(cineLdr);
      for (const m of [this.matPx, this.matStd]) {
        this.quad.material = m;
        if (hasParallel) jobs.push(compileWarmup(renderer, this.qs, this.cam));
        else renderer.compile(this.qs, this.cam);
      }
      if (hasParallel) jobs.push(compileWarmup(renderer, this.bs, this.cam));
      else renderer.compile(this.bs, this.cam);
    } finally {
      this.quad.material = prevMat;
      renderer.setRenderTarget(prevRt);
    }
    if (jobs.length > 0) {
      this.cinePostPromise = Promise.all(jobs).then(
        () => { this.cinePostReady = true; },
        () => { this.cinePostReady = true; },
      );
      return this.cinePostPromise;
    }
    this.cinePostReady = true;
  }
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, time: number) {
    syncCraftUniforms(time);
    const r = this.renderer, pix = this.pixel > 0, m = pix ? this.matPx : this.matStd, u = m.uniforms;
    const hardImpactFrame = GRADE.setpieceHdr && (GRADE.impact > 1.5 || GRADE.flash >= 0.90);
    updateUiSceneUniforms(u, !!UI3D.layer?.on && !hardImpactFrame);
    // busy screens (many additive particles) pull the bloom back on mobile/lower tiers; Steam Ultra preserves full HDR bloom punch
    const busy = pix && QUALITY.tier !== 'ultra' ? Math.min(1, Math.max(0, ((PADD?.n ?? 0) - 450) / 900)) : 0;
    const volSkyOn = !!VOLUMETRIC_SKY.active;
    const cineWant = CINE_LENS.isActive();
    const hasParallel = r.extensions.has('KHR_parallel_shader_compile');
    if ((volSkyOn || cineWant) && (!this.cinePass || !this.cinePass.isReady() || !this.cinePostReady) && hasParallel) {
      void this.prewarmCine(r);
    }
    const cineOn = cineWant && (!hasParallel || (!!this.cinePass?.isReady() && this.cinePostReady));
    const cineTierEarly = cineOn ? CINE_LENS.effectiveTier(r) : 'low';
    const deferForCine = cineOn && cineTierEarly !== 'low';
    const usePostDof = (volSkyOn || deferForCine) && POST_DOF_EMISSIVES.size > 0;
    const postDofObjs: THREE.Object3D[] = [];
    if (usePostDof) {
      for (const o of POST_DOF_EMISSIVES) {
        postDofObjs.push(o);
        o.layers.set(2);
      }
    }
    const renderPostDofEmissives = (applyCineBoost: boolean) => {
      if (postDofObjs.length === 0) return;
      const anyVis = postDofObjs.some(o => o.visible);
      if (anyVis) {
        // Draw lightning bolts, rain & acoustic rings AFTER sky/DOF onto this.rt using hardware depthTest against intact scene depth!
        // CRITICAL: temporarily null scene.background because Three.js WebGLBackground sets forceClear=true for Color backgrounds even when autoClear=false!
        const savedMats: Array<{ mat: THREE.MeshBasicMaterial; dw: boolean; r: number; g: number; b: number }> = [];
        for (const o of postDofObjs) {
          if (!o.visible) continue;
          const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
          if (m && m.color) {
            savedMats.push({ mat: m, dw: m.depthWrite, r: m.color.r, g: m.color.g, b: m.color.b });
            m.depthWrite = false;
            const boost = applyCineBoost ? (o.userData.cineHdrBoost as [number, number, number] | undefined) : undefined;
            if (boost) m.color.setRGB(boost[0], boost[1], boost[2]);
          }
        }
        const prevAuto = r.autoClear;
        const prevMask = camera.layers.mask;
        const prevBg = scene.background;
        r.autoClear = false;
        scene.background = null;
        camera.layers.set(2);
        r.setRenderTarget(this.rt);
        r.render(scene, camera);
        scene.background = prevBg;
        camera.layers.mask = prevMask;
        r.autoClear = prevAuto;
        for (const s of savedMats) {
          s.mat.depthWrite = s.dw;
          s.mat.color.setRGB(s.r, s.g, s.b);
        }
      }
      for (const o of postDofObjs) o.layers.set(0);
    };
    // Keep 16-bit HalfFloat precision across volumetric-sky rooms and active v3 setpieces (never switch mid-climax!).
    const wantRtType = this.hdr && (!mobileTargets() || !!VOLUMETRIC_SKY.active || GRADE.setpieceHdr) ? THREE.HalfFloatType : THREE.UnsignedByteType;
    if (this.rt.texture.type !== wantRtType) {
      this.rt.texture.type = wantRtType;
      this.rt.dispose();
    }
    gpuMark('world'); r.setRenderTarget(this.rt);
    if (r.getClearAlpha() !== 1) r.setClearAlpha(1);
    r.clear();
    const useRig = RIG_STATE.enabled && (pix || LOOK_TUNER.rigInStd);
    if (useRig) styleRigBegin(scene);
    if (pix) liftOverlays(scene);
    // Sync 3D smooth-normal actor face lighting & stylized water reflections AFTER styleRigBegin!
    syncActorCelLight(scene);
    syncWaterUniforms(RIG_STATE.fogColor, RIG_STATE.dayFactor, mobileTargets());
    GROUND_FOG.syncSceneFallback(scene, r, camera, this.rt.depthTexture);
    r.render(scene, camera);
    if (VOLUMETRIC_SKY.active) {
      gpuMark('clouds');
      VOLUMETRIC_SKY.active.render(r, camera, this.rt, time);
      // When volumetric sky is active and CineLens DOF is NOT deferring emissives, draw POST_DOF_EMISSIVES right after the sky so depthWrite:false lightning/rain are never overwritten by the sky!
      if (!deferForCine && usePostDof) {
        renderPostDofEmissives(false);
      }
    }
    if (HEARD.on || HEARDU.uMoonRim.value > 0.001) heardCamera(camera);
    const fog = scene.fog as (THREE.Fog & THREE.FogExp2) | null;   // x: exp2 density, y/z: linear near / far (captured while styleRig fog is active)
    (u.uFog.value as THREE.Vector3).set(fog && (fog as THREE.FogExp2).isFogExp2 ? fog.density : 0, fog && (fog as THREE.Fog).isFog ? fog.near : 0, fog && (fog as THREE.Fog).isFog ? fog.far : 0);
    // Volumetric ground fog pass (evaluated while styleRig lights & fog are active; returns null with zero cost on scenes without ground fog)
    let groundFogTex: THREE.Texture | null = null;
    if (GROUND_FOG.activeCount() > 0) {
      gpuMark('fog');
      groundFogTex = GROUND_FOG.renderPass(r, scene, camera, this.rt.depthTexture, this.rt.width, this.rt.height);
    }
    u.tGroundFog.value = groundFogTex ?? this.rt.texture;
    u.uGroundFogOn.value = groundFogTex ? 1 : 0;
    if (useRig) styleRigEnd();
    let cineRes: ReturnType<CineLensPass['runDofPass']> | null = null;
    if (cineOn) {
      if (!this.cinePass) this.cinePass = new CineLensPass();
      cineRes = this.cinePass.runDofPass(r, camera, this.rt, this.hdr);
      if (deferForCine && usePostDof) {
        renderPostDofEmissives(true);
      }
    }
    // pixel look: the bloom is not blended in place; the final pass reads the composite, caps it and (at ≥ 2× art pixels) steps it into bands
    // (11-18 微信帧率: the pixel look stops at the mips — its blend back over the frame had opacity 0)
    gpuMark('bloom');
    // 11-19：半分辨率泛光仍需十二次绘制；发光物本色保留在世界色缓冲中。
    const cMode = CRAFT.mode, isHd2d = pix && cMode === 'hd2d';
    const wantFilter = isHd2d ? THREE.LinearFilter : THREE.NearestFilter;
    if (this.lo.texture.magFilter !== wantFilter) { this.lo.texture.minFilter = this.lo.texture.magFilter = wantFilter; this.lo.texture.needsUpdate = true; }
    const sp = activePostProfile(this.pixel);
    const cBloomCap = sp.bloomCap;
    const bm = LOOK_TUNER.bloomMode;
    const skipBloom = mobileTargets() || !this.hdr || bm === 'off';
    const smoothOverPix = pix && !skipBloom && !isHd2d && bm === 'smooth';
    let bloomActual = 'off';
    if (skipBloom) { u.tBloom.value = this.rt.texture; u.uBloomCap.value = 0; u.uBands.value = 0; }
    else {
      const bloom = this.ensureBloom();
      bloom.strength = GRADE.bloomStrength * (1 - PX.busyDim * busy); bloom.radius = GRADE.bloomRadius; bloom.threshold = CRAFT.on ? Math.max(GRADE.bloomThreshold, 1.16) : PX_POLISH.on ? Math.max(GRADE.bloomThreshold, 1.12) : GRADE.bloomThreshold;
      if (pix) {
        u.tBloom.value = bloomMips(bloom, r, this.rt);
        u.uBloomCap.value = cBloomCap;
        const wantBands = bm === 'bands' ? PX.bands : bm === 'smooth' ? 0 : (!CRAFT.on && this.pixel >= 2 ? PX.bands : 0);
        u.uBands.value = wantBands;
        bloomActual = isHd2d || smoothOverPix ? 'smooth_native' : wantBands > 0 ? 'bands' : 'smooth_art';
      } else {
        (bloom as unknown as { copyUniforms: Record<string, THREE.IUniform> }).copyUniforms.opacity.value = 1;
        bloom.render(r, null as unknown as THREE.WebGLRenderTarget, this.rt, 0, false);
        bloomActual = 'smooth_native';
      }
    }
    // resolution-normalized outline thickness (matches UiPass's H / 720 scaling so small windows, 1080p, 2K & 4K look identical)
    const artRes = u.uRes.value as THREE.Vector2;
    const artH = artRes.y;
    const refH = this.pixel >= 2 ? 450 : 720;
    const resScale = artH / refH;
    const normRes = CRAFT.on || PX_POLISH.on;
    // Integer texel step avoids beat-pattern stripes when sampling NearestFilter depth textures.
    const inkStep = normRes ? Math.max(1, Math.round(resScale)) : 1;
    const inkSmallFade = normRes ? Math.min(1, Math.max(0.65, resScale)) : 1;
    const baseInk = pix ? sp.ink * (CRAFT.on ? CRAFT.ink : 1) : GRADE.ink;
    const cInk = baseInk * inkSmallFade * LOOK_TUNER.inkMul;
    const cInkT = sp.inkT;
    const cExp = (pix || useRig ? sp.exp : 1) * LOOK_TUNER.expMul;
    const cSat = (pix || useRig ? sp.sat : 1) * LOOK_TUNER.satMul;
    const cVig = pix || useRig ? sp.vig : 1;
    const cCur = (pix || useRig ? sp.curve : 0) * LOOK_TUNER.contrastMul;
    const cAo = useRig ? sp.aoStr * LOOK_TUNER.aoMul : 0;
    // Task 6 / Task 15: low-camera haze/skyTint relief only runs when an opt-in pixelSkyDome is active;
    // classic sky scenes (title, opening, prologue, hideout, default) preserve exact origin/main grading.
    const pixelSkyActive = scene.children.some(o => o.visible && o.name === 'pixelSkyDome');
    const lowCamK = pixelSkyActive ? Math.max(0, Math.min(1, (8.0 - camera.position.y) / 4.2)) : 0;
    const cHaze = (useRig ? sp.hazeStr * LOOK_TUNER.hazeMul : 0) * (1 - lowCamK * 0.68);
    const cDhContrast = sp.dhContrast * LOOK_TUNER.contrastMul;
    if (cineRes && this.cinePass) {
      this.cinePass.runHaloPass(r, this.rt, this.hdr, cineRes.tier, cineRes.params);
      u.tColor.value = this.rt.texture;
      (u.uCineFocus.value as THREE.Vector4).set(
        cineRes.focusNear,
        cineRes.focusFar,
        cineRes.tier === 'low' ? 0 : cineRes.params.aperture,
        cineRes.params.bgScale,
      );
    } else {
      u.tColor.value = this.rt.texture;
      (u.uCineFocus.value as THREE.Vector4).set(38, 52, 0, 1.0);
    }
    const cineExp = cineRes ? cineRes.params.exposure : 1.0;
    u.uNear.value = camera.near; u.uFar.value = camera.far; u.uInk.value = cInk; u.uInkT.value = cInkT; u.uInkStep.value = inkStep;
    u.uExposure.value = GRADE.exposure * cExp * cineExp; u.uSat.value = GRADE.sat * cSat; u.uVig.value = hardImpactFrame ? 0 : GRADE.vig * cVig; u.uBloodVig.value = hardImpactFrame ? 0 : GRADE.bloodVig; u.uCurve.value = cCur;
    u.uDhContrast.value = cDhContrast;
    (u.uDhFilterA.value as THREE.Vector4).set(LOOK_TUNER.dhFilterMix, LOOK_TUNER.dhCyan, LOOK_TUNER.dhWarmth, LOOK_TUNER.dhShadowLift);
    const natSkyVal = VOLUMETRIC_SKY.active
      ? 1.0 + Math.max(0, Math.min(2, VOLUMETRIC_SKY.active.getSkyMood?.() ?? 0))
      : 0;
    (u.uDhFilterB.value as THREE.Vector4).set(LOOK_TUNER.dhQuant, LOOK_TUNER.dhSkyTint * (1 - lowCamK * 0.65), LOOK_TUNER.dhAccent, natSkyVal);
    const mg = VOLUMETRIC_SKY.active?.getMintGrade?.();
    if (mg) (u.uMintGrade.value as THREE.Vector4).set(mg[0], mg[1], mg[2], mg[3]);
    else (u.uMintGrade.value as THREE.Vector4).set(0, 0, 0, 0);
    const ma = VOLUMETRIC_SKY.active?.getMintAir?.();
    if (ma) (u.uMintAir.value as THREE.Vector4).set(ma[0], ma[1], ma[2], ma[3]);
    else (u.uMintAir.value as THREE.Vector4).set(0, 0, 0, 0);
    (u.uPauseFocus.value as THREE.Vector4).set(GRADE.pauseDim, GRADE.pauseDepth, 0.66, 0.52);
    u.uSmoothBloom.value = smoothOverPix ? 1 : 0;
    u.uAoStr.value = cAo; u.uAoHigh.value = QUALITY.tier === 'ultra' ? 1 : 0; (u.uAoCol.value as THREE.Color).setRGB(sp.aoCol[0], sp.aoCol[1], sp.aoCol[2]);
    u.uHazeStr.value = cHaze; (u.uHazeCol.value as THREE.Color).copy(RIG_STATE.fogColor);
    u.uSunGlow.value = (useRig && !hardImpactFrame) ? sp.sunGlow : 0; u.uDayK.value = RIG_STATE.dayFactor;
    u.uFlash.value = GRADE.flash; u.uSplit.value = GRADE.split; u.uImpact.value = GRADE.impact; u.uSetpieceHdr.value = GRADE.setpieceHdr ? 1 : 0; u.uTime.value = time % 100; u.uDesat.value = GRADE.desat; u.uCinemaInk.value = GRADE.cinemaInk; u.uMemory.value = GRADE.memory; u.uFastPost.value = mobileTargets() ? 1 : 0;
    (u.uFlashCol.value as THREE.Color).copy(GRADE.flashCol); (u.uLift.value as THREE.Color).copy(GRADE.lift); (u.uGain.value as THREE.Color).copy(GRADE.gain); (u.uInkCol.value as THREE.Color).copy(GRADE.inkCol);
    // Record ground-truth active GPU parameters for debug readout & clipboard export
    LOOK_SNAPSHOT.craftMode = cMode;
    LOOK_SNAPSHOT.pixelSize = this.pixel;
    LOOK_SNAPSHOT.artRes = `${Math.round(artRes.x)}x${Math.round(artRes.y)}`;
    LOOK_SNAPSHOT.msaa = this.rt.samples || 0;
    LOOK_SNAPSHOT.rigActive = useRig;
    LOOK_SNAPSHOT.rigProfile = useRig ? activeRigName() : 'scene_raw';
    LOOK_SNAPSHOT.dhGradeActive = cMode === 'dunhuang' || (cMode === 'off' && PX_POLISH.on && DH_GRADE.on);
    LOOK_SNAPSHOT.pxPolishActive = cMode === 'off' && PX_POLISH.on;
    LOOK_SNAPSHOT.bloomActual = bloomActual;
    LOOK_SNAPSHOT.exposure = +(GRADE.exposure * cExp).toFixed(2);
    LOOK_SNAPSHOT.sat = +(GRADE.sat * cSat).toFixed(2);
    LOOK_SNAPSHOT.curve = +cCur.toFixed(2);
    LOOK_SNAPSHOT.contrastMul = +cDhContrast.toFixed(2);
    LOOK_SNAPSHOT.aoStr = +cAo.toFixed(2);
    LOOK_SNAPSHOT.ink = +cInk.toFixed(2);
    LOOK_SNAPSHOT.grain = +CRAFT.grain.toFixed(2);
    LOOK_SNAPSHOT.hazeStr = +cHaze.toFixed(2);
    LOOK_SNAPSHOT.vig = +(GRADE.vig * cVig).toFixed(2);
    LOOK_SNAPSHOT.dayFactor = +RIG_STATE.dayFactor.toFixed(2);
    LOOK_SNAPSHOT.keyMul = +LOOK_TUNER.keyMul.toFixed(2);
    LOOK_SNAPSHOT.hemiMul = +LOOK_TUNER.hemiMul.toFixed(2);
    LOOK_SNAPSHOT.dhFilterMix = +LOOK_TUNER.dhFilterMix.toFixed(2);
    LOOK_SNAPSHOT.dhCyan = +LOOK_TUNER.dhCyan.toFixed(2);
    LOOK_SNAPSHOT.dhWarmth = +LOOK_TUNER.dhWarmth.toFixed(2);
    LOOK_SNAPSHOT.dhShadowLift = +LOOK_TUNER.dhShadowLift.toFixed(2);
    LOOK_SNAPSHOT.dhQuant = +LOOK_TUNER.dhQuant.toFixed(2);
    LOOK_SNAPSHOT.dhSkyTint = +LOOK_TUNER.dhSkyTint.toFixed(2);
    LOOK_SNAPSHOT.dhAccent = +LOOK_TUNER.dhAccent.toFixed(2);
    if (hardImpactFrame) {
      u.uBloomCap.value = 0;
    }
    const bu = this.blit.uniforms;
    bu.uHd2d.value = isHd2d ? 1 : 0;
    bu.uSmoothBloom.value = smoothOverPix ? 1 : 0;
    if (isHd2d || smoothOverPix) {
      updateUiSceneUniforms(bu, !!UI3D.layer?.on && !hardImpactFrame);
      bu.tBloom.value = u.tBloom.value;
      bu.uBloomCap.value = hardImpactFrame || skipBloom || (HEARD.on && !HEARD.bloom) ? 0 : cBloomCap;   // (the heard world: no glow off what isn't there yet)
      bu.uDofFast.value = QUALITY.tier === 'mid' ? 1 : 0;
      bu.uVig.value = hardImpactFrame ? 0 : GRADE.vig * cVig;
      bu.uBloodVig.value = hardImpactFrame ? 0 : GRADE.bloodVig;
      bu.uTime.value = time % 100;
    }
    this.quad.material = m; gpuMark('final');
    const skipBlit = pix && this.directPix && !isHd2d && !smoothOverPix;
    if (cineRes && this.cinePass) {
      const screenW = Math.max(1, Math.round(this.size.w * this.size.dpr));
      const screenH = Math.max(1, Math.round(this.size.h * this.size.dpr));
      const cineLdr = this.cinePass.getLdrTarget(screenW, screenH, this.hdr);
      if (!pix || skipBlit) {
        r.setRenderTarget(cineLdr); r.render(this.qs, this.cam);
      } else {
        if (this.lo.width !== this.rt.width || this.lo.height !== this.rt.height) this.lo.setSize(this.rt.width, this.rt.height);
        r.setRenderTarget(this.lo); r.render(this.qs, this.cam);
        r.setRenderTarget(cineLdr); r.render(this.bs, this.cam);
      }
      this.cinePass.runFinishPass(r, cineLdr.texture, screenW, screenH, time, cineRes.tier, cineRes.params);
      if (pix) drawOverlays(r, scene, camera);
    } else if (!pix || skipBlit) {
      r.setRenderTarget(null); r.render(this.qs, this.cam);
      if (pix) drawOverlays(r, scene, camera);
    } else {
      if (this.lo.width !== this.rt.width || this.lo.height !== this.rt.height) this.lo.setSize(this.rt.width, this.rt.height);
      r.setRenderTarget(this.lo); r.render(this.qs, this.cam);
      r.setRenderTarget(null); r.render(this.bs, this.cam);
      drawOverlays(r, scene, camera);
    }
    // the UI-layer 3D scene: always at native resolution, over the finished world frame (with under-HUD world plates layered cleanly underneath)
    const L = UI3D.layer; if (L && L.on) { L.renderUnderUi?.(r); gpuMark('ui'); this.ui.render(L); }
  }
}
