// Full-chain per-style 3D Lighting, Atmosphere, Rim, Contact AO & Aerial Depth Rig.
// Adapts real 3D scene lights (directional key/fill color & intensity, hemisphere sky/ground bounce,
// warm lantern point-light pools + radius), fog, background, sky dome gradient, ground mist and rim light
// every frame cleanly via save/restore — zero scene mutation leaks, zero per-frame allocations, instant live switching.
import * as THREE from 'three';
import { CRAFT, DH_GRADE, PX_POLISH, type CraftMode } from './craft';
import { PX } from './pixel';
import { RIM, setRim } from './toon';

export interface StylePostProfile {
  /** Tinted screen-space voxel Contact AO strength (0..1) */
  aoStr: number;
  /** Tinted shadow pigment for Contact AO crevices (linear RGB) */
  aoCol: [number, number, number];
  /** Depth-driven atmospheric perspective haze strength (0..1) */
  hazeStr: number;
  /** Subtle directional atmospheric corner light warmth (0..0.12) */
  sunGlow: number;
  /** Style exposure multiplier */
  exp: number;
  /** Style saturation multiplier */
  sat: number;
  /** Style vignette multiplier */
  vig: number;
  /** Style S-curve contrast */
  curve: number;
  /** Dunhuang mineral chiaroscuro curve multiplier (1.0 default) */
  dhContrast: number;
  /** Outline strength multiplier (before CRAFT.ink & resolution fade) */
  ink: number;
  /** Depth edge threshold */
  inkT: number;
  /** Bloom energy cap */
  bloomCap: number;
}

interface RigProfile {
  /** Shadow-casting key light intensity multiplier + warm/cool color target & blend (day vs night) */
  keyMul: number;
  keyDayCol: THREE.Color; keyDayMix: number;
  keyNightCol: THREE.Color; keyNightMix: number;
  /** Non-shadow fill directional light multiplier + tint */
  fillMul: number;
  fillCol: THREE.Color; fillMix: number;
  /** Hemisphere sky & ground bounce multipliers + color targets */
  hemiMul: number;
  hemiSkyDay: THREE.Color; hemiSkyNight: THREE.Color; hemiSkyMix: number;
  hemiGndCol: THREE.Color; hemiGndMix: number;
  /** Warm point lights (lanterns, braziers, kiln fires): intensity & radius boost + warm ember tint */
  pointMul: number;
  pointDistMul: number;
  pointWarmCol: THREE.Color; pointWarmMix: number;
  /** Fog & background & mist harmony */
  fogDensityMul: number;
  fogDayCol: THREE.Color; fogNightCol: THREE.Color; fogMix: number;
  mistAlphaMul: number;
  /** Sky dome zenith & horizon tinting */
  skyTopCol: THREE.Color; skyTopMix: number;
  skyHorCol: THREE.Color; skyHorMix: number;
  /** Character/world rim light */
  rimCol: THREE.Color; rimStrength: number;
  /** Post-pass AO, aerial haze, exposure, outline & bloom tuning */
  post: StylePostProfile;
}

const C = (hex: number) => new THREE.Color(hex);

const RIGS: Record<'dunhuang2x' | 'dunhuang' | 'ink' | 'hd2d' | 'diorama', RigProfile> = {
  // Steam Signature Flagship: Classic 2x Pixel-Voxel × Dunhuang Mineral Chiaroscuro & Atmosphere
  dunhuang2x: {
    keyMul: 1.35,
    keyDayCol: C(0xffe1ad), keyDayMix: 0.36,
    keyNightCol: C(0xc3d9ef), keyNightMix: 0.24,
    fillMul: 0.37,
    fillCol: C(0x5c8399), fillMix: 0.35,
    hemiMul: 0.76,
    hemiSkyDay: C(0x6da6af), hemiSkyNight: C(0x3a6b81), hemiSkyMix: 0.41,
    hemiGndCol: C(0x664127), hemiGndMix: 0.46,
    pointMul: 1.80, pointDistMul: 1.36,
    pointWarmCol: C(0xff9c39), pointWarmMix: 0.33,
    fogDensityMul: 1.12,
    fogDayCol: C(0x5d7a83), fogNightCol: C(0x122937), fogMix: 0.35,
    mistAlphaMul: 1.15,
    skyTopCol: C(0x0a1c2b), skyTopMix: 0.32,
    skyHorCol: C(0xc9a574), skyHorMix: 0.23,
    rimCol: C(0xf9c663), rimStrength: 0.68,
    post: {
      aoStr: 0.58, aoCol: [0.08, 0.17, 0.27],
      hazeStr: 0.19, sunGlow: 0.062,
      exp: 1.03, sat: 1.06, vig: 0.82, curve: 0.10, dhContrast: 1.00,
      ink: 0.81, inkT: 0.046, bloomCap: 1.14,
    },
  },
  // Default Flagship Preset: 1x Pixel-Voxel Tang/Han Mogao Grotto Mineral Fresco. act-266: these are the colour-mix weights every
  // battle room, boss arena and set piece was tuned and reviewed under (art overhaul, level line); the user-locked screens use
  // DUNHUANG_LOCKED below (main's 12-05 calibration, 59df42a)
  dunhuang: {
    keyMul: 1.30,
    keyDayCol: C(0xffe1ad), keyDayMix: 0.37,
    keyNightCol: C(0xbfd7ec), keyNightMix: 0.26,
    fillMul: 0.42,
    fillCol: C(0x5e8398), fillMix: 0.35,
    hemiMul: 0.78,
    hemiSkyDay: C(0x6ea5ad), hemiSkyNight: C(0x3b6b80), hemiSkyMix: 0.41,
    hemiGndCol: C(0x674329), hemiGndMix: 0.47,
    pointMul: 1.76, pointDistMul: 1.34,
    pointWarmCol: C(0xff9b3a), pointWarmMix: 0.32,
    fogDensityMul: 1.14,
    fogDayCol: C(0x5d7a83), fogNightCol: C(0x112735), fogMix: 0.37,
    mistAlphaMul: 1.18,
    skyTopCol: C(0x0a1c2b), skyTopMix: 0.34,
    skyHorCol: C(0xcba674), skyHorMix: 0.25,
    rimCol: C(0xf8c15b), rimStrength: 0.64,
    post: {
      aoStr: 0.60, aoCol: [0.08, 0.16, 0.26],
      hazeStr: 0.23, sunGlow: 0.064,
      exp: 0.87, sat: 1.25, vig: 0.82, curve: 0.096, dhContrast: 1.20,
      ink: 0.36, inkT: 0.042, bloomCap: 1.08,
    },
  },
  // High-Res 1x Ming Woodblock Print (国风版画)
  ink: {
    keyMul: 1.26,
    keyDayCol: C(0xfff4e0), keyDayMix: 0.24,
    keyNightCol: C(0xc4d4ff), keyNightMix: 0.20,
    fillMul: 0.46,
    fillCol: C(0x6274a4), fillMix: 0.32,
    hemiMul: 0.86,
    hemiSkyDay: C(0x889ec4), hemiSkyNight: C(0x4a5d8e), hemiSkyMix: 0.32,
    hemiGndCol: C(0x282c3e), hemiGndMix: 0.38,
    pointMul: 1.38, pointDistMul: 1.18,
    pointWarmCol: C(0xff9c3c), pointWarmMix: 0.22,
    fogDensityMul: 1.08,
    fogDayCol: C(0x78849a), fogNightCol: C(0x161d32), fogMix: 0.28,
    mistAlphaMul: 1.05,
    skyTopCol: C(0x0c1022), skyTopMix: 0.26,
    skyHorCol: C(0xd6ccb8), skyHorMix: 0.18,
    rimCol: C(0xa6c2ff), rimStrength: 0.58,
    post: {
      aoStr: 0.56, aoCol: [0.10, 0.12, 0.22],
      hazeStr: 0.18, sunGlow: 0.045,
      exp: 0.95, sat: 1.10, vig: 0.88, curve: 0.11, dhContrast: 1.00,
      ink: 0.68, inkT: 0.045, bloomCap: 1.05,
    },
  },
  // Octopath-Style Dramatic HD-2D 2x
  hd2d: {
    keyMul: 1.26,
    keyDayCol: C(0xffd28c), keyDayMix: 0.32,
    keyNightCol: C(0x9cb8ff), keyNightMix: 0.26,
    fillMul: 0.52,
    fillCol: C(0x526498), fillMix: 0.34,
    hemiMul: 0.78,
    hemiSkyDay: C(0x6c88bc), hemiSkyNight: C(0x364476), hemiSkyMix: 0.40,
    hemiGndCol: C(0x262030), hemiGndMix: 0.42,
    pointMul: 1.88, pointDistMul: 1.40,
    pointWarmCol: C(0xff9630), pointWarmMix: 0.36,
    fogDensityMul: 1.20,
    fogDayCol: C(0x5c7298), fogNightCol: C(0x111830), fogMix: 0.38,
    mistAlphaMul: 1.32,
    skyTopCol: C(0x080c20), skyTopMix: 0.36,
    skyHorCol: C(0xd69c62), skyHorMix: 0.26,
    rimCol: C(0xffce74), rimStrength: 0.68,
    post: {
      aoStr: 0.54, aoCol: [0.08, 0.10, 0.22],
      hazeStr: 0.24, sunGlow: 0.085,
      exp: 0.96, sat: 1.14, vig: 0.90, curve: 0.14, dhContrast: 1.00,
      ink: 0.50, inkT: 0.05, bloomCap: 1.25,
    },
  },
  // Tunic / The Touryst Airy Artisan Diorama 1x
  diorama: {
    keyMul: 1.16,
    keyDayCol: C(0xfff6e6), keyDayMix: 0.20,
    keyNightCol: C(0xcce0ff), keyNightMix: 0.20,
    fillMul: 0.74,
    fillCol: C(0x94b8dc), fillMix: 0.24,
    hemiMul: 1.06,
    hemiSkyDay: C(0x98c4eb), hemiSkyNight: C(0x5c7eb0), hemiSkyMix: 0.34,
    hemiGndCol: C(0x8e7c66), hemiGndMix: 0.36,
    pointMul: 1.26, pointDistMul: 1.16,
    pointWarmCol: C(0xffbe68), pointWarmMix: 0.18,
    fogDensityMul: 0.86,
    fogDayCol: C(0x96b8d8), fogNightCol: C(0x22304c), fogMix: 0.26,
    mistAlphaMul: 0.80,
    skyTopCol: C(0x203c68), skyTopMix: 0.22,
    skyHorCol: C(0xe6dcc8), skyHorMix: 0.20,
    rimCol: C(0xeef5ff), rimStrength: 0.48,
    post: {
      aoStr: 0.46, aoCol: [0.26, 0.34, 0.48],
      hazeStr: 0.14, sunGlow: 0.04,
      exp: 0.97, sat: 1.14, vig: 0.70, curve: 0.09, dhContrast: 1.00,
      ink: 0.08, inkT: 0.08, bloomCap: 1.15,
    },
  },
};

const RAW_CLASSIC_POST: StylePostProfile = {
  aoStr: 0.0, aoCol: [0.16, 0.18, 0.26],
  hazeStr: 0.0, sunGlow: 0.0,
  exp: PX.exposure, sat: PX.sat, vig: PX.vig, curve: PX.curve, dhContrast: 1.00,
  ink: PX.ink, inkT: PX.inkT, bloomCap: PX.bloomCap,
};

/** act-266: main's 12-05 calibration (59df42a, restrained colour-mix weights) for the user-locked screens — title, opening, cold
 *  open, prologue, hideout (the hideout mist was signed off under it). A scene opts in through Mood.rigLocked (scenes/stage.ts
 *  applyMood sets scene.userData.rigLocked); only the light / fog / sky mixing differs, the post profile is shared. */
const DUNHUANG_LOCKED: RigProfile = {
  ...RIGS.dunhuang,
  keyMul: 1.28,
  keyDayMix: 0.22, keyNightMix: 0.14,
  fillMul: 0.56, fillMix: 0.18,
  hemiMul: 0.90, hemiSkyMix: 0.20, hemiGndMix: 0.22,
  pointWarmMix: 0.28,
  fogDensityMul: 1.08, fogMix: 0.20,
  mistAlphaMul: 1.12,
  skyTopMix: 0.24, skyHorMix: 0.18,
};

/** Resolve active full-chain rig profile (null = raw unadapted classic 2x baseline for A/B). */
function activeRig(): RigProfile | null {
  const m: CraftMode = CRAFT.mode;
  if (m === 'off') return PX_POLISH.on && DH_GRADE.on ? RIGS.dunhuang2x : null;
  return RIGS[m];
}

export function activePostProfile(pixelSize: number): StylePostProfile {
  const r = activeRig();
  if (r) return r.post;
  return {
    ...RAW_CLASSIC_POST,
    exp: pixelSize >= 2 ? PX.exposure : PX.exposure1,
    ink: pixelSize >= 2 ? PX.ink : PX.ink1,
  };
}

/** Shared live uniform state written by styleRigBegin so post.ts always matches the active adapted fog & daylight level. */
export const RIG_STATE = {
  fogColor: new THREE.Color(0x162e3c),
  dayFactor: 0.5,
  enabled: true,
};

export type BloomMode = 'auto' | 'smooth' | 'bands' | 'off';

/** Live dev-panel overrides (neutral defaults so shipped presets are untouched until tweaked). */
export const LOOK_TUNER = {
  /** When true, StyleRig 3D lighting & Contact AO also run in native smooth (pixel = 0) mode. */
  rigInStd: false,
  /** Override bloom presentation: auto | smooth (native silky HDR) | bands (pixel stepped) | off. */
  bloomMode: 'auto' as BloomMode,
  expMul: 1,
  contrastMul: 1,
  satMul: 1,
  aoMul: 1,
  inkMul: 1,
  hazeMul: 1,
  /** Live 3D light overrides (multipliers on active StyleRig key/hemi) */
  keyMul: 1,
  hemiMul: 1,
  /** Live Dunhuang mineral filter parameters */
  dhFilterMix: 0.46,    // 1 - localMix: 0 = pure 3D colors, 0.46 = default Dunhuang blend, 1 = pure fresco ramp
  dhCyan: 1.0,          // 0 = neutral indigo-slate (no green-cyan cast), 1 = default mineral malachite/lapis teal
  dhWarmth: 0.0,        // -0.30 (cooler) .. +0.30 (warmer ochre)
  dhShadowLift: 0.0,    // -0.08 (deeper blacks) .. +0.12 (lifted soft darks)
  dhQuant: 0.48,        // 0 = smooth painterly, 0.48 = default fresco tone bands, 1 = crisp posterized
  dhSkyTint: 0.76,      // 0 = pure scene sky color, 0.76 = default lapis sky wash
  dhAccent: 1.0,        // 0..1.8 mineral cinnabar red & gold accent boost
};

export function resetLookTuner() {
  LOOK_TUNER.rigInStd = false;
  LOOK_TUNER.bloomMode = 'auto';
  LOOK_TUNER.expMul = 1;
  LOOK_TUNER.contrastMul = 1;
  LOOK_TUNER.satMul = 1;
  LOOK_TUNER.aoMul = 1;
  LOOK_TUNER.inkMul = 1;
  LOOK_TUNER.hazeMul = 1;
  LOOK_TUNER.keyMul = 1;
  LOOK_TUNER.hemiMul = 1;
  LOOK_TUNER.dhFilterMix = 0.46;
  LOOK_TUNER.dhCyan = 1.0;
  LOOK_TUNER.dhWarmth = 0.0;
  LOOK_TUNER.dhShadowLift = 0.0;
  LOOK_TUNER.dhQuant = 0.48;
  LOOK_TUNER.dhSkyTint = 0.76;
  LOOK_TUNER.dhAccent = 1.0;
  CRAFT.grain = 1;
  CRAFT.ink = 1;
  CRAFT.dof = 1;
  CRAFT.spec = 1;
  RIG_STATE.enabled = true;
}

/** Exact ground-truth active GPU rendering parameters recorded every frame by post.ts (read by the debug panel & clipboard copy). */
export const LOOK_SNAPSHOT = {
  craftMode: 'off' as CraftMode,
  pixelSize: 2,
  artRes: '640x360',
  msaa: 0,
  rigActive: true,
  rigProfile: 'dunhuang2x',
  dhGradeActive: true,
  pxPolishActive: true,
  bloomActual: 'bands',
  exposure: 1,
  sat: 1,
  curve: 0,
  contrastMul: 1,
  aoStr: 0,
  ink: 0,
  grain: 1,
  hazeStr: 0,
  vig: 0,
  dayFactor: 0.5,
  keyMul: 1,
  hemiMul: 1,
  dhFilterMix: 0.46,
  dhCyan: 1.0,
  dhWarmth: 0.0,
  dhShadowLift: 0.0,
  dhQuant: 0.48,
  dhSkyTint: 0.76,
  dhAccent: 1.0,
};

/** Resolve active rig name for diagnostics & debug panel readout. */
export function activeRigName(): string {
  const m: CraftMode = CRAFT.mode;
  if (m === 'off') return PX_POLISH.on && DH_GRADE.on ? 'dunhuang2x' : 'raw_classic';
  return m;
}

// Reusable zero-allocation save/restore records
interface SavedDir { light: THREE.DirectionalLight; intensity: number; r: number; g: number; b: number; }
interface SavedHemi { light: THREE.HemisphereLight; intensity: number; r: number; g: number; b: number; gr: number; gg: number; gb: number; }
interface SavedPt { light: THREE.PointLight; intensity: number; distance: number; r: number; g: number; b: number; }
interface SavedMist { mat: THREE.MeshBasicMaterial; opacity: number; r: number; g: number; b: number; }

const sDirs: SavedDir[] = [];
const sHemis: SavedHemi[] = [];
const sPts: SavedPt[] = [];
const sMists: SavedMist[] = [];
let sFog: { fog: THREE.FogExp2; density: number; r: number; g: number; b: number } | null = null;
let sBg: { col: THREE.Color; r: number; g: number; b: number } | null = null;
let sSky: { top: THREE.Color; hor: THREE.Color; tr: number; tg: number; tb: number; hr: number; hg: number; hb: number } | null = null;
let sRim: { r: number; g: number; b: number; strength: number } | null = null;

const _tmpCol = new THREE.Color();

/** Apply per-style 3D lighting, fog, sky, ground mist & rim adaptation before rendering the world scene. */
export function styleRigBegin(scene: THREE.Scene) {
  sDirs.length = 0; sHemis.length = 0; sPts.length = 0; sMists.length = 0;
  sFog = null; sBg = null; sSky = null; sRim = null;

  const rig0 = RIG_STATE.enabled ? activeRig() : null;
  const rig = rig0 === RIGS.dunhuang && scene.userData.rigLocked ? DUNHUANG_LOCKED : rig0;

  // Estimate scene's natural day/night brightness from its hemisphere + fog so daytime/winter/night each adapt gracefully
  let skyLum = 0.35;
  for (let i = 0; i < scene.children.length; i++) {
    const o = scene.children[i] as THREE.HemisphereLight;
    if (o.isHemisphereLight && o.visible) {
      skyLum = 0.299 * o.color.r + 0.587 * o.color.g + 0.114 * o.color.b;
      break;
    }
  }
  const dayK = THREE.MathUtils.clamp((skyLum - 0.16) / 0.44, 0, 1);
  RIG_STATE.dayFactor = dayK;

  if (!rig) {
    // Raw unadapted classic baseline (preserves exact original pxLightsBegin behavior for A/B comparison)
    for (let i = 0; i < scene.children.length; i++) {
      const L = scene.children[i] as THREE.Light;
      if (!L.isLight || !L.visible) continue;
      if ((L as THREE.DirectionalLight).isDirectionalLight) {
        const dl = L as THREE.DirectionalLight, c = dl.color;
        const k = c.r > c.b * 1.08 ? PX.warmK : c.b > c.r * 1.08 ? PX.coolK : 1;
        if (k !== 1) { sDirs.push({ light: dl, intensity: dl.intensity, r: c.r, g: c.g, b: c.b }); dl.intensity *= k; }
      } else if ((L as THREE.HemisphereLight).isHemisphereLight) {
        const hl = L as THREE.HemisphereLight;
        if (PX.hemiK !== 1) {
          sHemis.push({ light: hl, intensity: hl.intensity, r: hl.color.r, g: hl.color.g, b: hl.color.b, gr: hl.groundColor.r, gg: hl.groundColor.g, gb: hl.groundColor.b });
          hl.intensity *= PX.hemiK;
        }
      } else if ((L as THREE.PointLight).isPointLight) {
        const pl = L as THREE.PointLight;
        if (PX.pointK !== 1) {
          sPts.push({ light: pl, intensity: pl.intensity, distance: pl.distance, r: pl.color.r, g: pl.color.g, b: pl.color.b });
          pl.intensity *= PX.pointK;
        }
      }
    }
    const f = scene.fog as THREE.FogExp2 | null;
    if (f?.isFogExp2) RIG_STATE.fogColor.copy(f.color);
    return;
  }

  // 1. Adapt 3D Scene Lights (Directional Key / Fill, Hemisphere Sky + Ground Bounce, Warm Point Light Pools)
  for (let i = 0; i < scene.children.length; i++) {
    const obj = scene.children[i];
    if (!obj.visible) continue;
    const L = obj as THREE.Light;
    if (L.isLight) {
      if ((L as THREE.DirectionalLight).isDirectionalLight) {
        const dl = L as THREE.DirectionalLight;
        sDirs.push({ light: dl, intensity: dl.intensity, r: dl.color.r, g: dl.color.g, b: dl.color.b });
        if (dl.castShadow) {
          // Gently taper strong key boost on bright daylight/snow scenes so high-contrast key never blows out highlights
          dl.intensity *= rig.keyMul * (1 - 0.10 * dayK) * LOOK_TUNER.keyMul;
          _tmpCol.copy(rig.keyNightCol).lerp(rig.keyDayCol, dayK);
          dl.color.lerp(_tmpCol, THREE.MathUtils.lerp(rig.keyNightMix, rig.keyDayMix, dayK));
        } else {
          dl.intensity *= rig.fillMul;
          dl.color.lerp(rig.fillCol, rig.fillMix * Math.min(1, LOOK_TUNER.dhCyan));
        }
      } else if ((L as THREE.HemisphereLight).isHemisphereLight) {
        const hl = L as THREE.HemisphereLight;
        sHemis.push({ light: hl, intensity: hl.intensity, r: hl.color.r, g: hl.color.g, b: hl.color.b, gr: hl.groundColor.r, gg: hl.groundColor.g, gb: hl.groundColor.b });
        hl.intensity *= rig.hemiMul * LOOK_TUNER.hemiMul;
        _tmpCol.copy(rig.hemiSkyNight).lerp(rig.hemiSkyDay, dayK);
        hl.color.lerp(_tmpCol, rig.hemiSkyMix * Math.min(1, LOOK_TUNER.dhCyan));
        hl.groundColor.lerp(rig.hemiGndCol, rig.hemiGndMix);
      } else if ((L as THREE.PointLight).isPointLight) {
        const pl = L as THREE.PointLight;
        if (pl.intensity <= 0.001) continue;
        sPts.push({ light: pl, intensity: pl.intensity, distance: pl.distance, r: pl.color.r, g: pl.color.g, b: pl.color.b });
        pl.intensity *= rig.pointMul;
        if (pl.distance > 0) pl.distance *= rig.pointDistMul;
        // Enrich warm lanterns/fires/braziers without hijacking cool magic/frost/poison lights
        if (pl.color.r > pl.color.b * 1.12) pl.color.lerp(rig.pointWarmCol, rig.pointWarmMix);
      }
    } else if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material as THREE.ShaderMaterial & THREE.MeshBasicMaterial;
      if (mesh.visible && mat && mat.isShaderMaterial && mat.uniforms?.uTop && mat.uniforms?.uHor && !sSky) {
        const top = mat.uniforms.uTop.value as THREE.Color;
        const hor = mat.uniforms.uHor.value as THREE.Color;
        const tint = mat.uniforms.uTint?.value as THREE.Color | undefined;
        const invT = tint && tint.r > 1e-4 && tint.r < 0.99 ? 1 / tint.r : 1;
        sSky = { top, hor, tr: top.r, tg: top.g, tb: top.b, hr: hor.r, hg: hor.g, hb: hor.b };
        const isPixelDome = mesh.name === 'pixelSkyDome';
        const topK = isPixelDome ? rig.skyTopMix * 0.28 : rig.skyTopMix;
        const horK = isPixelDome ? rig.skyHorMix * 0.25 : rig.skyHorMix;
        _tmpCol.copy(rig.skyTopCol).multiplyScalar(invT);
        top.lerp(_tmpCol, topK * (1 - 0.35 * dayK));
        _tmpCol.copy(rig.skyHorCol).multiplyScalar(invT);
        hor.lerp(_tmpCol, horK);
      } else if (mesh.renderOrder === 3 && mat && mat.isMeshBasicMaterial && mat.transparent && mat.alphaMap) {
        sMists.push({ mat, opacity: mat.opacity, r: mat.color.r, g: mat.color.g, b: mat.color.b });
        _tmpCol.copy(rig.fogNightCol).lerp(rig.fogDayCol, dayK);
        mat.color.lerp(_tmpCol, rig.fogMix);
        mat.opacity = Math.min(0.24, mat.opacity * rig.mistAlphaMul);
      }
    }
  }

  // 2. Adapt 3D Fog & Background color for genuine depth harmony (cyan intensity scales with LOOK_TUNER.dhCyan)
  const fog = scene.fog as THREE.FogExp2 | null;
  const fogCyanMix = rig.fogMix * Math.min(1.2, LOOK_TUNER.dhCyan);
  _tmpCol.copy(rig.fogNightCol).lerp(rig.fogDayCol, dayK);
  if (fog?.isFogExp2) {
    sFog = { fog, density: fog.density, r: fog.color.r, g: fog.color.g, b: fog.color.b };
    fog.color.lerp(_tmpCol, Math.min(0.85, fogCyanMix));
    fog.density *= rig.fogDensityMul;
    RIG_STATE.fogColor.copy(fog.color);
  } else {
    RIG_STATE.fogColor.copy(_tmpCol);
  }
  const bg = scene.background as THREE.Color | null;
  if (bg?.isColor) {
    sBg = { col: bg, r: bg.r, g: bg.g, b: bg.b };
    bg.lerp(_tmpCol, rig.fogMix);
  }

  // 3. Adapt shared character/scenery rim light color & strength
  sRim = { r: RIM.color.r, g: RIM.color.g, b: RIM.color.b, strength: RIM.strength };
  setRim(rig.rimCol, rig.rimStrength);
}

/** Restore exact original scene lights, fog, sky, mist & rim after the world pass finishes. */
export function styleRigEnd() {
  for (let i = 0; i < sDirs.length; i++) {
    const s = sDirs[i]; s.light.intensity = s.intensity; s.light.color.setRGB(s.r, s.g, s.b);
  }
  for (let i = 0; i < sHemis.length; i++) {
    const s = sHemis[i]; s.light.intensity = s.intensity; s.light.color.setRGB(s.r, s.g, s.b); s.light.groundColor.setRGB(s.gr, s.gg, s.gb);
  }
  for (let i = 0; i < sPts.length; i++) {
    const s = sPts[i]; s.light.intensity = s.intensity; s.light.distance = s.distance; s.light.color.setRGB(s.r, s.g, s.b);
  }
  for (let i = 0; i < sMists.length; i++) {
    const s = sMists[i]; s.mat.opacity = s.opacity; s.mat.color.setRGB(s.r, s.g, s.b);
  }
  if (sFog) { sFog.fog.density = sFog.density; sFog.fog.color.setRGB(sFog.r, sFog.g, sFog.b); sFog = null; }
  if (sBg) { sBg.col.setRGB(sBg.r, sBg.g, sBg.b); sBg = null; }
  if (sSky) { sSky.top.setRGB(sSky.tr, sSky.tg, sSky.tb); sSky.hor.setRGB(sSky.hr, sSky.hg, sSky.hb); sSky = null; }
  if (sRim) { RIM.color.setRGB(sRim.r, sRim.g, sRim.b); setRim(RIM.color, sRim.strength); sRim = null; }
  sDirs.length = 0; sHemis.length = 0; sPts.length = 0; sMists.length = 0;
}
