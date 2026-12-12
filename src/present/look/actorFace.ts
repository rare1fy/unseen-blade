/**
 * Production Japanese Cel-Shaded Smooth-Normal Voxel Actor Pipeline & 2× Animated Face Engine.
 *
 * Approved look (act-196):
 * - 0% corner vertex deformation (preserves crisp, authentic 3.5 cm voxel silhouette)
 * - 100% smooth averaged vertex normals + 100% Japanese 2.5-step hue-shifted cel shading
 *   (warm peach skin shadow, cool periwinkle hair/cloth shadow, soft anime rim light, zero tile jitter)
 * - Compatible with Three.js RigidBatch SkinnedMesh skinning (1 opaque draw call per actor!) & per-actor uEmissive hit flash
 * - Conformal 2× pixel-art animated faces for ALL humanoids (heroine skins, hideout NPCs, prologue, 4 generals, 5 bosses, 45+ soldiers):
 *   natural blinking, live dialogue lip-sync, battle rage/grit, hurt wince, plus slimmed Liu Bai jaw & sculpted beards/eyepatch!
 */
import * as THREE from 'three';
import { finishBuild } from '../engine/buildSteps';
import { OPT } from '../engine/perfOpts';
import { glowMat, type VoxChar } from './voxkit';
import { OCC_ORDER } from './occlude';
import type { Bone } from '../actors/rig';
import { makeCanvas, recycleCanvas } from '../../platform/index';
import { ACTOR_ENV, CEL_ENV_GLSL, syncCelEnvironment } from './actorLighting';
import { paintPrincipal, type Principal } from './principalFaces';

export type FaceExpr = 'idle' | 'talk' | 'battle' | 'hurt' | 'soft';

export interface FaceAnimHandle {
  update: (t: number, expr: FaceExpr) => void;
  dispose: () => void;
}

export type FaceFactory = (bones: Record<string, Bone>) => FaceAnimHandle | null;

/** Shared live-game lighting uniforms (synced per frame to active scene mood & brightness). */
const _defaultCelLight = new THREE.Vector3(0.45, 0.72, 0.52).normalize();
export const ACTOR_CEL_LIGHT = { value: _defaultCelLight.clone() };
export const ACTOR_CEL_TINT = { value: new THREE.Color(0.95, 0.94, 0.96) };
export const ACTOR_CEL_SHADOW = { value: new THREE.Color(0.74, 0.78, 0.94) };

export interface ActorCelOverride {
  tint?: [number, number, number];
  dir?: [number, number, number];
  shadow?: [number, number, number];
  /** Optional blend weight 0..1 from scene-derived cel lighting to override (default 1). */
  weight?: number;
}

let _celOverride: ActorCelOverride | null = null;
const _ovCol = new THREE.Color();
const _ovDir = new THREE.Vector3();

/** Override shared actor cel-lighting uniforms during cinematic setpieces; pass null to restore default scene sync. */
export function setActorCelOverride(override: ActorCelOverride | null) {
  if (!override) {
    _celOverride = null;
    ACTOR_CEL_LIGHT.value.copy(_defaultCelLight);
    return;
  }
  _celOverride = {
    tint: override.tint ? [override.tint[0], override.tint[1], override.tint[2]] : undefined,
    dir: override.dir ? [override.dir[0], override.dir[1], override.dir[2]] : undefined,
    shadow: override.shadow ? [override.shadow[0], override.shadow[1], override.shadow[2]] : undefined,
    weight: override.weight,
  };
}

export function getActorCelOverride(): ActorCelOverride | null {
  return _celOverride;
}

const _accCol = new THREE.Color();
const _shCol = new THREE.Color();
const _baseCool = new THREE.Color(0.74, 0.78, 0.94);
const _whiteCol = new THREE.Color(1, 1, 1);

/** Sync character cel-shading brightness & mood color temperature with the active Three.js scene lights (zero allocations). */
export function syncActorCelLight(scene: THREE.Scene) {
  ACTOR_CEL_LIGHT.value.copy(_defaultCelLight);
  let key: THREE.DirectionalLight | null = null, hemi: THREE.HemisphereLight | null = null;
  let r = 0, g = 0, b = 0, wSum = 0;
  let sr = 0, sg = 0, sb = 0, sSum = 0;
  for (let i = 0; i < scene.children.length; i++) {
    const o = scene.children[i] as THREE.Light;
    if (!o.isLight || !o.visible) continue;
    const inten = o.intensity;
    if (inten <= 0.001) continue;
    if ((o as THREE.DirectionalLight).isDirectionalLight) {
      if (!key || o.castShadow) key = o as THREE.DirectionalLight;
      const k = inten * 0.42;
      r += o.color.r * k; g += o.color.g * k; b += o.color.b * k; wSum += k;
    } else if ((o as THREE.HemisphereLight).isHemisphereLight) {
      const hl = o as THREE.HemisphereLight;
      hemi = hl;
      const k = inten * 0.55;
      r += hl.color.r * k; g += hl.color.g * k; b += hl.color.b * k; wSum += k;
      sr += hl.groundColor.r * k; sg += hl.groundColor.g * k; sb += hl.groundColor.b * k; sSum += k;
    }
  }
  if (wSum <= 0.001) {
    ACTOR_CEL_TINT.value.setRGB(0.92, 0.92, 0.94);
    ACTOR_CEL_SHADOW.value.copy(_baseCool);
  } else {
    const lum = (0.299 * r + 0.587 * g + 0.114 * b);
    const bright = Math.max(0.64, Math.min(1.02, 0.44 + lum * 0.36));
    const inv = 1 / Math.max(0.001, Math.max(r, Math.max(g, b)));
    _accCol.setRGB(r * inv, g * inv, b * inv);
    ACTOR_CEL_TINT.value.copy(_whiteCol).lerp(_accCol, 0.34).multiplyScalar(bright);
    if (sSum > 0.001) {
      const sInv = 1 / Math.max(0.001, Math.max(sr, Math.max(sg, sb)));
      _shCol.setRGB(0.45 + sr * sInv * 0.45, 0.45 + sg * sInv * 0.45, 0.52 + sb * sInv * 0.46);
      ACTOR_CEL_SHADOW.value.copy(_baseCool).lerp(_shCol, 0.30);
    } else {
      ACTOR_CEL_SHADOW.value.copy(_baseCool);
    }
  }
  const w = _celOverride ? THREE.MathUtils.clamp(_celOverride.weight ?? 1, 0, 1) : 0;
  syncCelEnvironment(scene, key, hemi, ACTOR_CEL_LIGHT.value, scene.userData.rigLocked ? 0 : 1 - w);
  if (_celOverride) {
    if (w > 0) {
      if (_celOverride.tint) {
        if (w >= 1) ACTOR_CEL_TINT.value.setRGB(_celOverride.tint[0], _celOverride.tint[1], _celOverride.tint[2]);
        else ACTOR_CEL_TINT.value.lerp(_ovCol.setRGB(_celOverride.tint[0], _celOverride.tint[1], _celOverride.tint[2]), w);
      }
      if (_celOverride.dir) {
        _ovDir.set(_celOverride.dir[0], _celOverride.dir[1], _celOverride.dir[2]);
        if (_ovDir.lengthSq() > 1e-8) {
          _ovDir.normalize();
          if (w >= 1) ACTOR_CEL_LIGHT.value.copy(_ovDir);
          else ACTOR_CEL_LIGHT.value.lerp(_ovDir, w).normalize();
        }
      }
      if (_celOverride.shadow) {
        if (w >= 1) ACTOR_CEL_SHADOW.value.setRGB(_celOverride.shadow[0], _celOverride.shadow[1], _celOverride.shadow[2]);
        else ACTOR_CEL_SHADOW.value.lerp(_ovCol.setRGB(_celOverride.shadow[0], _celOverride.shadow[1], _celOverride.shadow[2]), w);
      }
    }
  }
}

/** Active dialogue speaker state written by dialogue.ts so 3D faces lip-sync live during cutscenes & hideout talks. */
export const ACTIVE_TALK = { who: '', typing: false };

const SPEAKER_MATCH: Record<string, RegExp> = {
  jiangjin: /^fine_(white|hat|snow|obsidian|crimson|hat_classic|white_classic|travel|reed|cinema)$/,
  duwu: /^npc_duwu$/,
  sunao: /^npc_sunao$/,
  fengtiebi: /^npc_fengtiebi$/,
  luzhao: /^npc_luzhao$/,
  huanyue: /^npc_huanyue$/,
  chulei: /^(hj_boss|killer_big)$/,
  yanhu: /^ly_boss$/,
  fengzhen: /^xp_boss$/,
  zhouan: /^wl_boss$/,
  cuixuan: /^cx_boss$/,
  zhaoyun: /^gen_zhaoyun$/,
  lubu: /^gen_lubu$/,
  xiahoudun: /^gen_xiahoudun$/,
  luxun: /^gen_luxun$/,
  huatuo: /^gen_huatuo$/,
  zhangliao: /^gen_zhangliao$/,
  lifeng: /^nr1_boss$/,
  yindu: /^nr2_boss$/,
  tiezhen: /^nr3_boss$/,
  xieyuan: /^nr4_boss$/,
};

export function matchesActiveSpeaker(modelId: string, speakerWho: string): boolean {
  if (!speakerWho) return false;
  const re = SPEAKER_MATCH[speakerWho];
  return re ? re.test(modelId) : false;
}

// ------------------------------------------------------------------ Color & Spec Types
type EyeStyle =
  | 'bright' | 'innocent' | 'noble'
  | 'grim' | 'cold' | 'sinister' | 'shrewd' | 'sunao' | 'masked';

type BrowStyle = 'friendly' | 'stern' | 'sword' | 'fierce' | 'delicate' | 'thick' | 'soft' | 'sinister';
type MouthStyle = 'none' | 'stoic' | 'smile' | 'stern' | 'smirk' | 'fierce' | 'dainty' | 'small';
type Beard2xStyle = 'none' | 'full_silver' | 'full_dark' | 'trim_dark' | 'thin_sinister' | 'long_grey' | 'five_strand' | 'stubble';

type PxFn = (x: number, y: number, col: string, w?: number, h?: number) => void;

export interface CharFaceSpec {
  principal?: Principal;
  stonePortrait?: boolean;
  x0: number; x1: number; y0: number; y1: number; zFace: number;
  skin: number;
  skinShade: number;
  clearNose?: [number, number, number, number];
  clearFrontZ?: [number, number, number, number];
  clearSkinY: [number, number];
  blindfolded?: boolean;
  resScale?: number;
  microNose?: boolean | { yTop: number; yWing: number; yTip: number; yBase: number; halfW?: number; out?: number };
  sleekEyepatch?: boolean;
  maskedLower?: boolean;
  beard2x?: Beard2xStyle;
  beardCol?: string;
  beardColLight?: string;
  browY: number;
  eyeY: number;
  noseY: number;
  mouthY: number;
  eyeStyle: EyeStyle;
  browStyle: BrowStyle;
  mouthStyle: MouthStyle;
  browCol: string;
  irisCol: string;
  irisBounce?: string;
  lipCol: string;
  blushCol?: string;
  topShadowCol?: string;
  extraDetail?: (px: PxFn, w: number, h: number, expr: FaceExpr) => void;
}

function isWarmSkin(hex: number): boolean {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  const isYellowCloth = r > 180 && g > 150 && b < 95 && (g - b) > 70;
  if (isYellowCloth) return false;
  return r >= 145 && g >= 92 && b >= 62 && (r - g) >= 14 && (g - b) >= 8 && (r - b) >= 24 && (r - b) < 130;
}

function isPaleOrFrostSkin(hex: number): boolean {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  return r >= 110 && g >= 120 && b >= 110 && r <= 235 && g <= 240 && b <= 235 && Math.abs(r - g) <= 28 && Math.abs(g - b) <= 28 && (b - r) < 24;
}

/** Normalize live-game ModelDef.id (e.g. 'fine_white', 'npc_duwu', 'gen_zhaoyun') to canonical spec key. */
function canonicalId(modelId: string): string {
  if (/^fine_(white|hat|snow|obsidian|crimson|hat_classic|white_classic|travel|reed|cinema)$/.test(modelId)) return 'heroine';
  if (modelId === 'npc_duwu') return 'duwu';
  if (modelId === 'npc_sunao') return 'sunao';
  if (modelId === 'npc_fengtiebi') return 'fengtiebi';
  if (modelId === 'npc_luzhao') return 'luzhao';
  if (modelId === 'npc_huanyue') return 'huanyue';
  if (modelId === 'npc_merchant') return 'merchant';
  if (modelId.startsWith('child_wenjiao')) return 'child';
  if (modelId === 'wen_father') return 'father';
  if (modelId === 'gen_zhaoyun') return 'zhaoyun';
  if (modelId === 'gen_lubu') return 'lubu';
  if (modelId === 'gen_xiahoudun') return 'xiahoudun';
  if (modelId === 'gen_luxun') return 'luxun';
  if (modelId === 'gen_huatuo') return 'huatuo';
  if (modelId === 'gen_zhangliao') return 'zhangliao';
  return modelId;
}

const NAMED_SPECS: Record<string, CharFaceSpec> = {
  heroine: {
    x0: -4, x1: 4, y0: 40, y1: 46, zFace: 6,
    skin: 0xf4d2b8, skinShade: 0xe4b496,
    clearSkinY: [40, 45],
    blindfolded: true,
    resScale: 4,
    microNose: true,
    browY: 0, eyeY: 0, noseY: 8, mouthY: 13,
    eyeStyle: 'noble', browStyle: 'delicate', mouthStyle: 'stoic',
    browCol: '#4a4a56', irisCol: '#241a20', lipCol: '#c66d68',
    topShadowCol: 'rgba(152, 54, 52, 0.24)',
  },
  duwu: {
    x0: -4, x1: 4, y0: 41, y1: 50, zFace: 6,
    skin: 0xf0be90, skinShade: 0xd89d6e,
    clearNose: [-1, 0, 44, 44],
    clearSkinY: [42, 49],
    microNose: true,
    browY: 3, eyeY: 6, noseY: 10, mouthY: 13,
    eyeStyle: 'bright', browStyle: 'friendly', mouthStyle: 'smile',
    browCol: '#3d281f', irisCol: '#2c1b15', irisBounce: '#7e4d2e', lipCol: '#96503c',
    blushCol: 'rgba(232, 114, 90, 0.30)',
    topShadowCol: 'rgba(155, 100, 68, 0.28)',
  },
  sunao: {
    x0: -4, x1: 4, y0: 39, y1: 48, zFace: 6,
    skin: 0xe5b790, skinShade: 0xc89570,
    clearSkinY: [39, 47],
    microNose: true,
    browY: 4, eyeY: 7, noseY: 11, mouthY: 14,
    eyeStyle: 'sunao', browStyle: 'stern', mouthStyle: 'stern',
    browCol: '#695e66', irisCol: '#1b1113', lipCol: '#80473f',
    topShadowCol: 'rgba(130, 88, 70, 0.24)',
    extraDetail: (px) => {
      px(7, 5, 'rgba(148, 96, 72, 0.50)', 1, 2);
      px(1, 11, 'rgba(164, 104, 78, 0.34)', 2, 2);
      px(13, 11, 'rgba(164, 104, 78, 0.34)', 2, 2);
    },
  },
  fengtiebi: {
    x0: -4, x1: 4, y0: 44, y1: 55, zFace: 6,
    skin: 0xe2a576, skinShade: 0xbd8054,
    clearNose: [-1, 0, 47, 49],
    clearFrontZ: [-5, 4, 52, 52],
    clearSkinY: [44, 54],
    microNose: true,
    beard2x: 'full_silver',
    beardCol: '#968f8a',
    beardColLight: '#bfb8b2',
    browY: 4, eyeY: 7, noseY: 11, mouthY: 15,
    eyeStyle: 'grim', browStyle: 'thick', mouthStyle: 'stern',
    browCol: '#241a18', irisCol: '#171110', lipCol: '#7b4538',
    topShadowCol: 'rgba(116, 82, 62, 0.25)',
    extraDetail: (px) => {
      px(11, 10, 'rgba(154, 72, 52, 0.80)', 1, 1);
      px(12, 11, 'rgba(154, 72, 52, 0.88)', 1, 1);
      px(13, 12, 'rgba(154, 72, 52, 0.72)', 1, 1);
      px(12, 10, 'rgba(246, 206, 178, 0.38)', 1, 1);
    },
  },
  luzhao: {
    x0: -4, x1: 4, y0: 40, y1: 50, zFace: 6,
    skin: 0xf6dac4, skinShade: 0xdcb49c,
    clearSkinY: [40, 49],
    resScale: 4,
    microNose: { yTop: 44.78, yWing: 44.04, yTip: 44.02, yBase: 43.86, halfW: 0.25, out: 0.26 },
    browY: 11, eyeY: 14, noseY: 24, mouthY: 29,
    eyeStyle: 'noble', browStyle: 'delicate', mouthStyle: 'dainty',
    browCol: '#2a1826', irisCol: '#241422', irisBounce: '#683e60', lipCol: '#a63e4e',
    blushCol: 'rgba(236, 136, 142, 0.16)',
    topShadowCol: 'rgba(64, 34, 56, 0.22)',
    extraDetail: (px) => {
      // Signature right-cheek muted crimson tear mole (泪痣), positioned cleanly below outer right eye (luzhao.png)
      px(6, 20, '#842c3a', 1, 1);
      px(6, 21, 'rgba(132, 44, 58, 0.24)', 1, 1);
    },
  },
  huanyue: {
    x0: -4, x1: 4, y0: 43, y1: 51, zFace: 6,
    skin: 0xf2caa4, skinShade: 0xd4a47e,
    clearNose: [-1, 0, 45, 46],
    clearSkinY: [43, 50],
    microNose: true,
    browY: 2, eyeY: 5, noseY: 9, mouthY: 12,
    eyeStyle: 'bright', browStyle: 'sword', mouthStyle: 'smirk',
    browCol: '#1f1820', irisCol: '#22151a', irisBounce: '#6e3438', lipCol: '#965448',
    topShadowCol: 'rgba(62, 46, 54, 0.30)',
  },
  merchant: {
    x0: -4, x1: 4, y0: 42, y1: 50, zFace: 6,
    skin: 0xecb98c, skinShade: 0xd0986a,
    clearNose: [-1, 0, 44, 44],
    clearSkinY: [42, 49],
    microNose: true,
    browY: 3, eyeY: 6, noseY: 10, mouthY: 13,
    eyeStyle: 'shrewd', browStyle: 'friendly', mouthStyle: 'smile',
    browCol: '#4a362a', irisCol: '#2a1c16', lipCol: '#9a5440',
    blushCol: 'rgba(228, 122, 92, 0.22)',
    topShadowCol: 'rgba(130, 92, 62, 0.34)',
  },
  child: {
    x0: -4, x1: 4, y0: 31, y1: 38, zFace: 6,
    skin: 0xf4d2b6, skinShade: 0xdcb092,
    clearSkinY: [31, 37],
    microNose: true,
    browY: 1, eyeY: 4, noseY: 8, mouthY: 11,
    eyeStyle: 'innocent', browStyle: 'soft', mouthStyle: 'small',
    browCol: '#26222c', irisCol: '#1c1824', irisBounce: '#4c4660', lipCol: '#b06c64',
    blushCol: 'rgba(238, 134, 126, 0.22)',
    topShadowCol: 'rgba(64, 54, 68, 0.24)',
  },
  father: {
    x0: -3, x1: 3, y0: 42, y1: 50, zFace: 5,
    skin: 0xd8a57e, skinShade: 0xb4805c,
    clearNose: [-1, 0, 46, 47],
    clearFrontZ: [-4, 3, 42, 48],
    clearSkinY: [42, 49],
    microNose: true,
    beard2x: 'trim_dark',
    beardCol: '#262020',
    beardColLight: '#403838',
    browY: 1, eyeY: 3, noseY: 8, mouthY: 11,
    eyeStyle: 'grim', browStyle: 'soft', mouthStyle: 'stoic',
    browCol: '#1e1a20', irisCol: '#181214', lipCol: '#804c3e',
    topShadowCol: 'rgba(72, 54, 44, 0.24)',
  },
  zhaoyun: {
    x0: -4, x1: 4, y0: 40, y1: 48, zFace: 6,
    skin: 0xf0c29a, skinShade: 0xd29c74,
    clearNose: [-1, 0, 43, 44],
    clearSkinY: [40, 47],
    microNose: true,
    browY: 2, eyeY: 5, noseY: 9, mouthY: 12,
    eyeStyle: 'bright', browStyle: 'sword', mouthStyle: 'stoic',
    browCol: '#222430', irisCol: '#1e2234', irisBounce: '#4d648c', lipCol: '#9e5c52',
    topShadowCol: 'rgba(64, 74, 96, 0.34)',
  },
  lubu: {
    x0: -4, x1: 4, y0: 40, y1: 49, zFace: 6,
    skin: 0xe6b084, skinShade: 0xc2885e,
    clearNose: [-1, 0, 43, 44],
    clearSkinY: [40, 48],
    microNose: true,
    browY: 3, eyeY: 6, noseY: 10, mouthY: 13,
    eyeStyle: 'grim', browStyle: 'fierce', mouthStyle: 'fierce',
    browCol: '#161218', irisCol: '#181010', lipCol: '#7e423a',
    topShadowCol: 'rgba(66, 36, 36, 0.26)',
    extraDetail: (px) => {
      px(7, 4, 'rgba(130, 74, 52, 0.55)', 2, 1);
      px(2, 10, 'rgba(148, 86, 62, 0.32)', 2, 1);
      px(12, 10, 'rgba(148, 86, 62, 0.32)', 2, 1);
    },
  },
  xiahoudun: {
    x0: -4, x1: 4, y0: 41, y1: 50, zFace: 6,
    skin: 0xe0a476, skinShade: 0xb97e56,
    clearNose: [-1, 0, 44, 45],
    clearFrontZ: [-5, 4, 41, 49],
    clearSkinY: [41, 49],
    microNose: true,
    sleekEyepatch: true,
    beard2x: 'full_dark',
    beardCol: '#1d1616',
    beardColLight: '#362c2c',
    browY: 4, eyeY: 7, noseY: 10, mouthY: 14,
    eyeStyle: 'grim', browStyle: 'fierce', mouthStyle: 'stern',
    browCol: '#1a1416', irisCol: '#161010', lipCol: '#683832',
    topShadowCol: 'rgba(54, 34, 30, 0.22)',
  },
  luxun: {
    x0: -3, x1: 3, y0: 41, y1: 49, zFace: 6,
    skin: 0xf4ccb0, skinShade: 0xd8a888,
    clearNose: [-1, 0, 43, 44],
    clearSkinY: [41, 48],
    microNose: true,
    browY: 3, eyeY: 6, noseY: 10, mouthY: 13,
    eyeStyle: 'noble', browStyle: 'sword', mouthStyle: 'smirk',
    browCol: '#222028', irisCol: '#1c2628', irisBounce: '#4c8076', lipCol: '#a25c54',
    topShadowCol: 'rgba(54, 72, 68, 0.20)',
  },
  hj_boss: {
    stonePortrait: true, resScale: 4, x0: -6, x1: 6, y0: 49, y1: 59, zFace: 7,
    skin: 0xe78154, skinShade: 0xa54930, clearSkinY: [49,58],
    microNose: { yTop: 55, yWing: 52.2, yTip: 52.5, yBase: 51.8, halfW: .95, out: .84 },
    browY: 7, eyeY: 14, noseY: 25, mouthY: 33,
    eyeStyle: 'grim', browStyle: 'fierce', mouthStyle: 'fierce',
    browCol: '#361719', irisCol: '#150d13', lipCol: '#772515',
  },
  hj_boss_old: {
    x0: -5, x1: 5, y0: 49, y1: 60, zFace: 7,
    skin: 0xe07e58, skinShade: 0xb45436,
    clearNose: [-1, 0, 51, 53],
    clearSkinY: [49, 59],
    microNose: true,
    beard2x: 'full_dark',
    beardCol: '#b83c22',
    beardColLight: '#d85636',
    browY: 6, eyeY: 10, noseY: 14, mouthY: 18,
    eyeStyle: 'grim', browStyle: 'fierce', mouthStyle: 'fierce',
    browCol: '#321810', irisCol: '#16100e', lipCol: '#743e34',
    topShadowCol: 'rgba(136, 86, 28, 0.34)',
    extraDetail: (px) => {
      // 对齐 chulei.png 左颊黑色旋纹刺青
      px(14, 13, '#1e1210', 3, 1); px(16, 14, '#1e1210', 1, 3); px(14, 16, '#1e1210', 2, 1); px(14, 15, '#1e1210', 1, 1);
    },
  },
  ly_boss: {
    x0: -5, x1: 5, y0: 47, y1: 57, zFace: 7,
    skin: 0xdda276, skinShade: 0xb77a52,
    clearNose: [-1, 0, 49, 51],
    clearFrontZ: [-4, 3, 49, 49],
    clearSkinY: [47, 56],
    microNose: true,
    beard2x: 'full_dark',
    beardCol: '#1c1514',
    beardColLight: '#382c2a',
    browY: 3, eyeY: 6, noseY: 11, mouthY: 15,
    eyeStyle: 'grim', browStyle: 'fierce', mouthStyle: 'fierce',
    browCol: '#181212', irisCol: '#161010', lipCol: '#703a32',
    topShadowCol: 'rgba(56, 48, 52, 0.36)',
    extraDetail: (px) => {
      // 对齐 yanhu.png：左眉斜疤 + 左颊十字交叉刀疤
      px(13, 2, 'rgba(168, 36, 36, 0.92)', 1, 4); px(12, 4, 'rgba(168, 36, 36, 0.92)', 1, 2);
      px(13, 11, 'rgba(168, 36, 36, 0.90)', 4, 1); px(14, 10, 'rgba(168, 36, 36, 0.90)', 1, 4);
    },
  },
  xp_boss: {
    x0: -4, x1: 4, y0: 42, y1: 52, zFace: 6,
    skin: 0xedc8a8, skinShade: 0xc49878,
    clearNose: [-1, 0, 45, 47],
    clearSkinY: [43, 51],
    microNose: true,
    beard2x: 'thin_sinister',
    beardCol: '#1a1820',
    beardColLight: '#363240',
    browY: 4, eyeY: 7, noseY: 11, mouthY: 16,
    eyeStyle: 'sinister', browStyle: 'sinister', mouthStyle: 'smirk',
    browCol: '#18161e', irisCol: '#161c22', lipCol: '#86504a',
    topShadowCol: 'rgba(62, 54, 46, 0.24)',
    extraDetail: (px) => {
      px(2, 10, 'rgba(146, 106, 86, 0.38)', 4, 1);
      px(10, 10, 'rgba(146, 106, 86, 0.38)', 4, 1);
      px(1, 12, 'rgba(154, 114, 92, 0.32)', 2, 2);
      px(13, 12, 'rgba(154, 114, 92, 0.32)', 2, 2);
    },
  },
  wl_boss: {
    x0: -4, x1: 4, y0: 41, y1: 49, zFace: 6,
    skin: 0xdc9e72, skinShade: 0xb47a52,
    clearNose: [-1, 0, 43, 44],
    clearSkinY: [41, 48],
    microNose: true,
    beard2x: 'thin_sinister',
    beardCol: '#201a1e',
    beardColLight: '#3c3238',
    browY: 3, eyeY: 6, noseY: 10, mouthY: 13,
    eyeStyle: 'cold', browStyle: 'stern', mouthStyle: 'stern',
    browCol: '#201a1e', irisCol: '#1c1818', lipCol: '#7c4840',
    topShadowCol: 'rgba(54, 42, 48, 0.30)',
    extraDetail: (px) => {
      px(7, 4, 'rgba(130, 88, 66, 0.45)', 2, 2);
      px(2, 9, 'rgba(130, 88, 66, 0.34)', 3, 1);
      px(11, 9, 'rgba(130, 88, 66, 0.34)', 3, 1);
    },
  },
  cx_boss: {
    x0: -4, x1: 4, y0: 42, y1: 51, zFace: 6,
    skin: 0xe6be96, skinShade: 0xbd906c,
    clearNose: [-1, 0, 44, 45],
    clearSkinY: [42, 50],
    microNose: true,
    beard2x: 'five_strand',
    beardCol: '#1d1a20',
    beardColLight: '#b8bcc6',
    browY: 4, eyeY: 7, noseY: 11, mouthY: 15,
    eyeStyle: 'cold', browStyle: 'sword', mouthStyle: 'stoic',
    browCol: '#1e1a22', irisCol: '#17151e', lipCol: '#804842',
    topShadowCol: 'rgba(54, 52, 64, 0.26)',
  },
  huatuo: {
    x0: -4, x1: 4, y0: 40, y1: 48, zFace: 6,
    skin: 0xdfaa7c, skinShade: 0xb47e54,
    clearNose: [-1, 0, 43, 44],
    clearFrontZ: [-4, 3, 39, 42],
    clearSkinY: [40, 47],
    microNose: true,
    beard2x: 'full_silver',
    beardCol: '#cfd6de',
    beardColLight: '#edf2f7',
    browY: 2, eyeY: 5, noseY: 9, mouthY: 12,
    eyeStyle: 'noble', browStyle: 'soft', mouthStyle: 'smile',
    browCol: '#c4ccd6', irisCol: '#1e1b20', lipCol: '#985c52',
    topShadowCol: 'rgba(72, 108, 102, 0.24)',
  },
  zhangliao: {
    x0: -4, x1: 4, y0: 40, y1: 48, zFace: 6,
    skin: 0xdfaa7c, skinShade: 0xb47e54,
    clearNose: [-1, 0, 43, 44],
    clearFrontZ: [-4, 3, 39, 41],
    clearSkinY: [40, 47],
    microNose: true,
    beard2x: 'trim_dark',
    beardCol: '#1c181a',
    beardColLight: '#362f32',
    browY: 2, eyeY: 5, noseY: 9, mouthY: 12,
    eyeStyle: 'bright', browStyle: 'sword', mouthStyle: 'stern',
    browCol: '#181418', irisCol: '#1a1c26', irisBounce: '#5c6c90', lipCol: '#8a4c42',
    topShadowCol: 'rgba(74, 82, 106, 0.32)',
  },
  nr1_boss: {
    x0: -4, x1: 4, y0: 40, y1: 48, zFace: 6,
    skin: 0xdfaa7c, skinShade: 0xb47e54,
    clearNose: [-1, 0, 43, 44],
    clearSkinY: [40, 47],
    microNose: true,
    beard2x: 'stubble',
    beardCol: '#241a18',
    beardColLight: '#3e302c',
    browY: 2, eyeY: 5, noseY: 9, mouthY: 12,
    eyeStyle: 'grim', browStyle: 'fierce', mouthStyle: 'fierce',
    browCol: '#1a1412', irisCol: '#181010', lipCol: '#7a4036',
    topShadowCol: 'rgba(64, 48, 38, 0.34)',
    extraDetail: (px) => {
      px(5, 7, 'rgba(154, 62, 48, 0.86)', 2, 1);
      px(7, 8, 'rgba(154, 62, 48, 0.90)', 2, 1);
      px(9, 9, 'rgba(154, 62, 48, 0.84)', 2, 1);
    },
  },
  nr2_boss: {
    x0: -4, x1: 4, y0: 44, y1: 50, zFace: 6,
    skin: 0xd2d6c8, skinShade: 0xa2a898,
    clearSkinY: [45, 49],
    maskedLower: true,
    browY: 2, eyeY: 5, noseY: 8, mouthY: 10,
    eyeStyle: 'sinister', browStyle: 'sinister', mouthStyle: 'none',
    browCol: '#161a18', irisCol: '#12281c', irisBounce: '#42b86e', lipCol: '#344038',
    topShadowCol: 'rgba(26, 48, 38, 0.38)',
  },
  nr3_boss: {
    x0: -4, x1: 4, y0: 40, y1: 48, zFace: 6,
    skin: 0xdfaa7c, skinShade: 0xb47e54,
    clearNose: [-1, 0, 43, 44],
    clearFrontZ: [-5, 4, 38, 42],
    clearSkinY: [40, 47],
    microNose: true,
    beard2x: 'trim_dark',
    beardCol: '#7e8490',
    beardColLight: '#aab0bc',
    browY: 2, eyeY: 5, noseY: 9, mouthY: 12,
    eyeStyle: 'grim', browStyle: 'thick', mouthStyle: 'stern',
    browCol: '#6e727c', irisCol: '#161418', lipCol: '#7e483c',
    topShadowCol: 'rgba(56, 48, 42, 0.34)',
  },
  nr4_boss: {
    x0: -4, x1: 4, y0: 40, y1: 49, zFace: 6,
    skin: 0xdcc4a8, skinShade: 0xb69c7e,
    clearNose: [-1, 0, 43, 44],
    clearFrontZ: [-4, 3, 39, 42],
    clearSkinY: [40, 48],
    microNose: true,
    beard2x: 'long_grey',
    beardCol: '#cfd5de',
    beardColLight: '#eef2f8',
    browY: 3, eyeY: 6, noseY: 10, mouthY: 13,
    eyeStyle: 'cold', browStyle: 'sword', mouthStyle: 'stoic',
    browCol: '#bfc6d2', irisCol: '#18141e', lipCol: '#824d46',
    topShadowCol: 'rgba(46, 38, 62, 0.30)',
  },
  xp_assassin: {
    x0: -4, x1: 4, y0: 45, y1: 48, zFace: 6,
    skin: 0xc29e88, skinShade: 0x9c7a66,
    clearSkinY: [45, 47],
    maskedLower: true,
    browY: 0, eyeY: 2, noseY: 5, mouthY: 6,
    eyeStyle: 'masked', browStyle: 'sinister', mouthStyle: 'none',
    browCol: '#16141a', irisCol: '#141820', irisBounce: '#426a7a', lipCol: '#583834',
    topShadowCol: 'rgba(22, 24, 32, 0.42)',
  },
  xp_assassin_e: {
    x0: -4, x1: 4, y0: 45, y1: 48, zFace: 6,
    skin: 0xc29e88, skinShade: 0x9c7a66,
    clearSkinY: [45, 47],
    maskedLower: true,
    browY: 0, eyeY: 2, noseY: 5, mouthY: 6,
    eyeStyle: 'masked', browStyle: 'sinister', mouthStyle: 'none',
    browCol: '#161822', irisCol: '#14242c', irisBounce: '#5ec8e0', lipCol: '#583834',
    topShadowCol: 'rgba(22, 32, 42, 0.45)',
  },
};

function hexToCss(hex: number): string {
  return '#' + hex.toString(16).padStart(6, '0');
}

function liftHexCss(hex: number, k = 1.28, add = 18): string {
  const r = Math.min(255, Math.round(((hex >> 16) & 255) * k + add));
  const g = Math.min(255, Math.round(((hex >> 8) & 255) * k + add));
  const b = Math.min(255, Math.round((hex & 255) * k + add));
  return hexToCss((r << 16) | (g << 8) | b);
}

const RAW_MOUTH_HEX = new Set([0x4a2a1c, 0x4e2a1c, 0x5a2a20, 0xf2ece0]);

function detectRawEyes(vc: VoxChar, matchSkin: (hex: number) => boolean): { z: number; yMin: number; yMax: number } | null {
  const hits: Array<{ y: number; z: number }> = [];
  for (const c of vc.cells.values()) {
    if (c.part !== 'head' || c.z < 3 || c.x < 1 || c.x > 4) continue;
    const m = vc.get(-1 - c.x, c.y, c.z);
    if (!m || m.part !== 'head' || m.c !== c.c) continue;
    if (vc.get(c.x, c.y, c.z + 1)) continue;
    const r = (c.c >> 16) & 255, g = (c.c >> 8) & 255, b = c.c & 255;
    const isDarkEye = r <= 24 && g <= 20 && b <= 20;
    const isSpecialEye = c.c === 0xd8c890 || c.c === 0xe4eef4 || (c.g > 0 && c.y <= 49);
    if (!isDarkEye && !isSpecialEye) continue;
    let adjSkin = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0, -2]]) {
      const nb = vc.get(c.x + dx, c.y + dy, c.z);
      if (nb && nb.part === 'head' && (matchSkin(nb.c) || nb.c === 0xeaeef5)) { adjSkin = true; break; }
    }
    if (adjSkin) hits.push({ y: c.y, z: c.z });
  }
  if (!hits.length) return null;
  const byZ = new Map<number, number[]>();
  for (const h of hits) {
    let arr = byZ.get(h.z);
    if (!arr) { arr = []; byZ.set(h.z, arr); }
    arr.push(h.y);
  }
  let bestZ = -1, bestYs: number[] = [];
  for (const [z, ys] of byZ) {
    if (ys.length > bestYs.length || (ys.length === bestYs.length && z > bestZ)) { bestZ = z; bestYs = ys; }
  }
  return { z: bestZ, yMin: Math.min(...bestYs), yMax: Math.max(...bestYs) };
}

function sampleDominantJawBeardHex(vc: VoxChar): number | null {
  const counts = new Map<number, number>();
  for (const c of vc.cells.values()) {
    if (c.part !== 'jaw' || RAW_MOUTH_HEX.has(c.c)) continue;
    counts.set(c.c, (counts.get(c.c) ?? 0) + 1);
  }
  let bestHex: number | null = null, bestN = 0;
  for (const [hex, n] of counts) {
    if (n > bestN) { bestN = n; bestHex = hex; }
  }
  return bestHex;
}

function isPaleSkinModel(id: string): boolean {
  return id.startsWith('xp_diver') || id.startsWith('nr_potter') || id.startsWith('nr_blowdart');
}

function buildAutoSoldierSpec(vc: VoxChar, id: string): CharFaceSpec | null {
  if (id.startsWith('nr_chess_b')) return null;
  const isFrost = isPaleSkinModel(id);
  const matchSkin = (hex: number) => (isFrost ? (isWarmSkin(hex) || isPaleOrFrostSkin(hex)) : isWarmSkin(hex));

  const rawEye = detectRawEyes(vc, matchSkin);
  let zSkin = rawEye ? rawEye.z : -999;
  if (zSkin === -999) {
    const countByZ = new Map<number, number>();
    for (const c of vc.cells.values()) {
      if (c.part !== 'head' || !matchSkin(c.c)) continue;
      if (vc.get(c.x, c.y, c.z + 1)) continue;
      countByZ.set(c.z, (countByZ.get(c.z) ?? 0) + 1);
    }
    let bestCount = 0;
    for (const [z, n] of countByZ) {
      if (n > bestCount || (n === bestCount && z > zSkin)) { bestCount = n; zSkin = z; }
    }
    if (zSkin === -999 || bestCount < 2) return null;
  }

  let xMin = 999, xMax = -999, yMin = 999, yMax = -999;
  let skinCount = 0, rSum = 0, gSum = 0, bSum = 0;
  for (const c of vc.cells.values()) {
    if (c.part !== 'head' || c.z !== zSkin || !matchSkin(c.c)) continue;
    const front = vc.get(c.x, c.y, zSkin + 1);
    if (front && front.part === 'head' && !matchSkin(front.c)) continue;
    if (c.x < xMin) xMin = c.x;
    if (c.x > xMax) xMax = c.x;
    if (c.y < yMin) yMin = c.y;
    if (c.y > yMax) yMax = c.y;
    rSum += (c.c >> 16) & 255; gSum += (c.c >> 8) & 255; bSum += c.c & 255;
    skinCount++;
  }
  if (!skinCount) return null;
  for (let y = yMin; y <= yMax; y++) {
    let covered = 0;
    for (let x = -2; x <= 1; x++) if (vc.get(x, y, zSkin + 1)?.part === 'head') covered++;
    if (covered >= 3 && y >= yMin + 3) { yMax = y - 1; break; }
  }

  const halfW = Math.max(3, Math.min(6, Math.max(-xMin, xMax + 1)));
  const x0 = -halfW, x1 = halfW;

  const isExplicitMasked =
    id === 'killer_cloak' || id === 'xp_assassin' || id === 'xp_assassin_e' ||
    id.startsWith('xp_frost') || id === 'xp_conscript_b' ||
    id === 'wl_oil' || id === 'wl_oil_e' ||
    id.startsWith('nr_potter') || id.startsWith('nr_blowdart');

  let eyMin = yMin, eyMax = yMax;
  for (const c of vc.cells.values()) {
    if (c.part !== 'head' || c.z !== zSkin || c.x < x0 || c.x >= x1) continue;
    if (vc.get(c.x, c.y, zSkin + 1)?.part === 'head') continue;
    if (c.y >= yMin - 1 && c.y <= yMax) {
      if (!isExplicitMasked && c.y < eyMin && c.y >= yMin - 1 && (matchSkin(c.c) || RAW_MOUTH_HEX.has(c.c))) eyMin = c.y;
      if (c.y > eyMax) eyMax = c.y;
    }
  }
  // Cap top edge above bald scalps / exposed tall foreheads using exact rawEye landmark
  const headBoneY = vc.bonesAbs.get('head')?.p.y ?? eyMin;
  const y0 = eyMin;
  const rawTopCap = rawEye ? rawEye.yMax + 4 : eyMax + 1;
  const y1 = Math.min(eyMax + 1, Math.max(y0 + 3, rawTopCap));
  const spanY = y1 - y0, ch = spanY * 2;
  const isMasked = isExplicitMasked || spanY <= 3;

  let hasJawBeard = false;
  for (const c of vc.cells.values()) { if (c.part === 'jaw' && c.z >= zSkin) { hasJawBeard = true; break; } }
  const jawBeardHex = hasJawBeard ? sampleDominantJawBeardHex(vc) : null;

  const ar = Math.min(242, Math.round((rSum / skinCount) * 1.07));
  const ag = Math.min(220, Math.round((gSum / skinCount) * 1.06));
  const ab = Math.min(200, Math.round((bSum / skinCount) * 1.05));
  const skin = (ar << 16) | (ag << 8) | ab;
  const skinShade = (Math.round(ar * 0.83) << 16) | (Math.round(ag * 0.80) << 8) | Math.round(ab * 0.78);

  const isOccult = id.startsWith('hj_taoist') || id.startsWith('xp_frost') || id.startsWith('xp_diver') || id.startsWith('wl_diver') || id.startsWith('nr_potter') || id.startsWith('nr_blowdart');
  const isCold = id.startsWith('cx_sword') || id.startsWith('cx_shade') || id.startsWith('cx_zhu') || id.startsWith('nr_chess_w') || id.startsWith('xp_needle');
  const isElderly = id.startsWith('cx_zhu') || id.startsWith('hj_taoist');
  const isRough = id.startsWith('hj_brute') || id.startsWith('hj_blade') || id.startsWith('ly_') || id === 'killer_big' || id.startsWith('xp_chain') || id.startsWith('wl_shield') || id.startsWith('cx_guard') || id.startsWith('nr_jailer') || id.startsWith('nr_halberd') || id.startsWith('nr_baipi');

  const eyeStyle: EyeStyle = isMasked ? 'masked' : (isOccult ? 'sinister' : (isCold ? 'cold' : 'grim'));
  const browStyle: BrowStyle = isOccult ? 'sinister' : (isRough ? 'fierce' : (isCold ? 'sword' : 'stern'));
  const mouthStyle: MouthStyle = isMasked ? 'none' : (isRough ? 'fierce' : 'stern');

  // Anchor brows/eyes/nose/mouth directly to the model's true anatomical rawEye landmark (never drifting onto bald scalps or 3D beards!)
  let browY: number, eyeY: number, noseY: number, mouthY: number;
  if (rawEye) {
    const rawEyeMid = (rawEye.yMin + rawEye.yMax + 1) / 2;
    const eyeCenterPx = Math.round((y1 - rawEyeMid) * 2);
    if (isMasked) {
      const minEyeY = ch >= 10 ? 2 : 1;
      const maxEyeY = ch >= 10 ? Math.max(minEyeY, ch - 5) : Math.max(minEyeY, ch - 3);
      eyeY = Math.max(minEyeY, Math.min(maxEyeY, eyeCenterPx - 2));
      browY = Math.max(0, eyeY - (ch >= 10 ? 3 : 2));
    } else {
      const maxEyeY = Math.max(2, ch - 6);
      eyeY = Math.max(2, Math.min(maxEyeY, eyeCenterPx - 2));
      browY = Math.max(0, eyeY - 3);
    }
    noseY = Math.min(ch - 4, eyeY + 4);
    const beardBottomPad = hasJawBeard ? (ch >= 20 ? 5 : 4) : 3;
    mouthY = Math.min(ch - 2, Math.max(noseY + 2, ch - beardBottomPad));
  } else {
    browY = isMasked ? (ch >= 10 ? Math.max(1, Math.floor(ch * 0.16)) : Math.max(0, Math.floor(ch * 0.14))) : Math.max(1, Math.floor(ch * 0.20));
    eyeY = isMasked ? (ch >= 10 ? Math.min(ch - 5, browY + 2) : Math.min(ch - 3, browY + 2)) : Math.min(ch - 6, browY + 3);
    noseY = Math.min(ch - 4, eyeY + 4);
    mouthY = Math.min(ch - 2, noseY + 3);
  }

  const beard2x: Beard2xStyle =
    isMasked ? 'none' :
    hasJawBeard ? (isElderly ? 'long_grey' : 'full_dark') :
    (id === 'wl_spear_b' || id === 'cx_club' || (isRough && !id.startsWith('hj_mob')) ? 'stubble' : 'none');

  const beardCol = jawBeardHex !== null ? hexToCss(jawBeardHex) : (isElderly ? '#7c7874' : '#221a16');
  const beardColLight = jawBeardHex !== null ? liftHexCss(jawBeardHex) : (isElderly ? '#a6a09a' : '#3c302a');
  const clearTopY = Math.max(y1 - 1, Math.min(eyMax, rawEye ? rawEye.yMax + 2 : eyMax));
  void headBoneY;

  return {
    x0, x1, y0, y1, zFace: zSkin + 1,
    skin, skinShade,
    clearNose: [-1, 0, isMasked ? y0 : y0 + 1, Math.min(clearTopY - 1, y0 + 5)],
    clearSkinY: [y0, clearTopY],
    maskedLower: isMasked,
    beard2x,
    beardCol,
    beardColLight,
    browY, eyeY, noseY, mouthY,
    eyeStyle, browStyle, mouthStyle,
    browCol: isElderly ? '#7a7672' : '#1b1514',
    irisCol: isOccult ? '#182226' : '#151010',
    lipCol: '#78443a',
    topShadowCol: 'rgba(42, 30, 28, 0.34)',
  };
}

function slimHeroineLowerFace(vc: VoxChar): void {
  // New sculpted Liu Bai head already builds a clean tapered oval jawline (x=-4..3 at y=41, -5..4 at y=42..44)
  // with snug hairL/hairR side-locks; only trim legacy extra-wide cheek blocks (x <= -6 || x >= 5) if present.
  const toDelete: Array<[number, number, number]> = [];
  for (const c of vc.cells.values()) {
    if (c.part !== 'head' || !isWarmSkin(c.c) || c.y >= 46) continue;
    if (c.y >= 42 && c.y <= 45 && (c.x <= -6 || c.x >= 5)) toDelete.push([c.x, c.y, c.z]);
    if (c.y === 41 && (c.x <= -5 || c.x >= 4)) toDelete.push([c.x, c.y, c.z]);
  }
  if (!toDelete.length) return;
  vc.part('head');
  for (const [x, y, z] of toDelete) vc.set(x, y, z, null);
}

function refineBeardAndEyepatch(vc: VoxChar, cid: string, spec: CharFaceSpec): void {
  if (cid === 'fengtiebi') {
    vc.part('head');
    for (let x = -5; x <= 4; x++) for (let y = 41; y <= 46; y++) vc.set(x, y, 6, null);
    const BD = 0x9c9590, BD_D = 0x76706c;
    for (let x = -4; x <= 3; x++) for (let z = 3; z <= 5; z++) vc.set(x, 43, z, BD);
    for (let x = -3; x <= 2; x++) for (let z = 3; z <= 5; z++) vc.set(x, 42, z, BD);
    for (let x = -2; x <= 1; x++) for (let z = 4; z <= 5; z++) vc.set(x, 41, z, BD_D);
    for (let x = -4; x <= 3; x++) for (let y = 44; y <= 46; y++) { const c = vc.get(x, y, 5); if (c && c.part === 'head') c.c = spec.skin; }
    return;
  }
  if (cid === 'xiahoudun') {
    vc.part('head');
    for (let x = -5; x <= 4; x++) for (let y = 40; y <= 49; y++) vc.set(x, y, 6, null);
    for (let x = -4; x <= 3; x++) for (let y = 41; y <= 49; y++) { const c = vc.get(x, y, 5); if (c && c.part === 'head') c.c = spec.skin; }
    const BD = 0x1d1616, BD_D = 0x120e0e;
    for (let x = -4; x <= 3; x++) for (let z = 2; z <= 5; z++) vc.set(x, 40, z, BD);
    for (let x = -3; x <= 2; x++) for (let z = 3; z <= 5; z++) vc.set(x, 39, z, BD_D);
    vc.box(4, 45, -3, 5, 47, 5, null);
    vc.box(4, 46, -3, 5, 46, 4, 0x18151c);
    return;
  }
  if (cid === 'xp_boss') {
    vc.part('jaw');
    for (let x = -3; x <= 2; x++) vc.set(x, 44, 6, null);
    vc.set(-1, 42, 6, null).set(0, 42, 6, null);
    vc.set(-1, 41, 5, 0x1a1820).set(0, 41, 5, 0x1a1820);
    return;
  }
  if (cid === 'father') {
    vc.part('head');
    for (let x = -4; x <= 3; x++) for (let y = 42; y <= 48; y++) vc.set(x, y, 5, null);
    for (let x = -3; x <= 2; x++) for (let z = 2; z <= 4; z++) vc.set(x, 42, z, 0x221c1c);
    return;
  }
  if (cid === 'hj_boss_old') { vc.part('jaw'); for (let x = -4; x <= 3; x++) { vc.set(x, 50, 7, null); vc.set(x, 49, 7, null); } return; }
  if (cid === 'ly_boss') { vc.part('jaw'); for (let x = -4; x <= 3; x++) vc.set(x, 48, 7, null); return; }
  if (cid === 'wl_boss') { vc.part('jaw'); for (let x = -3; x <= 2; x++) vc.set(x, 42, 5, null); return; }
  if (cid === 'cx_boss') {
    vc.part('jaw');
    for (let x = -3; x <= 2; x++) { vc.set(x, 42, 5, null); vc.set(x, 42, 6, null); }
    vc.set(-1, 41, 6, null).set(0, 41, 6, null);
    return;
  }
  if (spec.beard2x && spec.beard2x !== 'none') {
    const zF = spec.zFace;
    const domBeard = sampleDominantJawBeardHex(vc);
    const toRemove: Array<[number, number, number]> = [];
    for (const c of vc.cells.values()) {
      if (c.part !== 'jaw') continue;
      if (domBeard !== null && RAW_MOUTH_HEX.has(c.c)) c.c = domBeard;
      if (c.z === zF && c.y >= spec.y0 + 1 && c.x >= spec.x0 && c.x < spec.x1) toRemove.push([c.x, c.y, c.z]);
    }
    if (toRemove.length) { vc.part('jaw'); for (const [x, y, z] of toRemove) vc.set(x, y, z, null); }
  }
}

export function prepareActorFaceModel(vc: VoxChar, modelId: string, previousLook = false): CharFaceSpec | null {
  const cid = canonicalId(modelId);
  const spec = NAMED_SPECS[cid] ?? buildAutoSoldierSpec(vc, cid);
  if (!spec) return null;
  const isNamed = cid in NAMED_SPECS;

  if (cid === 'heroine') slimHeroineLowerFace(vc);
  refineBeardAndEyepatch(vc, cid, spec);

  vc.part('head');
  if (spec.clearNose) {
    const [nx0, nx1, ny0, ny1] = spec.clearNose;
    for (let x = nx0; x <= nx1; x++) for (let y = ny0; y <= ny1; y++) {
      const c = vc.get(x, y, spec.zFace);
      if (!c || c.part !== 'head') continue;
      const r = (c.c >> 16) & 255, g = (c.c >> 8) & 255, b = c.c & 255;
      const looksLikeNose = isNamed || isWarmSkin(c.c) || isPaleOrFrostSkin(c.c) || (r > 105 && g > 65 && (r - g) >= 14 && (r - g) < 62 && r >= g && g >= b);
      if (looksLikeNose) vc.set(x, y, spec.zFace, null);
    }
  }
  if (spec.clearFrontZ) {
    const [fx0, fx1, fy0, fy1] = spec.clearFrontZ;
    for (let x = fx0; x <= fx1; x++) for (let y = fy0; y <= fy1; y++) vc.set(x, y, spec.zFace, null);
  }

  const headY = vc.bonesAbs.get('head')?.p.y ?? spec.y0;
  const isFrost = isPaleSkinModel(cid);
  vc.paint((c) => {
    if (c.part !== 'head' && c.part !== 'neck') return null;
    const match = isFrost ? (isWarmSkin(c.c) || isPaleOrFrostSkin(c.c)) : isWarmSkin(c.c);
    if (!match) return null;
    if (c.part === 'neck') {
      if (cid === 'heroine' || cid === 'luzhao') return c.y <= 39 ? spec.skinShade : spec.skin;
      return c.y <= headY - 2 ? spec.skinShade : spec.skin;
    }
    if (cid === 'luzhao' && c.y <= 42 && (c.x <= -5 || c.x >= 4)) return null;
    if (cid === 'heroine' || cid === 'luzhao') return spec.skin;
    return c.y <= headY + 1 ? spec.skinShade : spec.skin;
  });

  const zSkin = spec.zFace - 1;
  const [cy0, cy1] = spec.clearSkinY;
  if (cid === 'zhaoyun') {
    for (const bx of [-5, 4]) { const c = vc.get(bx, 47, zSkin); if (c && c.part === 'head') c.c = spec.skin; }
  }
  for (let x = spec.x0; x < spec.x1; x++) {
    for (let y = cy0; y <= cy1; y++) {
      const cell = vc.get(x, y, zSkin);
      if (!cell || cell.part !== 'head') continue;
      if (cid === 'luxun' && y >= 47 && (x === -4 || x === 2)) continue;
      if (cid === 'luzhao' && (x <= -5 || x >= 4 || (y >= 48 && (x === -4 || x === 3)) || (y >= 49 && (x <= -3 || x >= 2)))) continue;
      if (cid === 'xp_boss' && y >= 51 && (x === -1 || x === 0)) continue;
      if (vc.get(x, y, spec.zFace)?.part === 'head') continue;
      if (spec.maskedLower && !isWarmSkin(cell.c) && !isPaleOrFrostSkin(cell.c)) {
        const r = (cell.c >> 16) & 255, g = (cell.c >> 8) & 255, b = cell.c & 255;
        const isEyeOrBrow = (r < 55 && g < 50 && b < 50) || (r > 210 && g > 210 && b > 210) || cell.g > 0;
        if (!isEyeOrBrow) continue;
      }
      cell.c = spec.skin;
      cell.g = 0;
    }
  }
  // Wipe stray 1-cell outer brow tips (e.g. brows:[2,4] landing on x=spec.x0-1 / spec.x1 on xp_frost & xp_conscript_b)
  if (!isNamed) {
    for (const bx of [spec.x0 - 1, spec.x1]) {
      const inX = bx < 0 ? bx + 1 : bx - 1;
      for (let y = cy0 + 2; y <= cy1; y++) {
        const cell = vc.get(bx, y, zSkin);
        if (!cell || cell.part !== 'head') continue;
        if (vc.get(bx, y, spec.zFace)?.part === 'head') continue;
        const r = (cell.c >> 16) & 255, g = (cell.c >> 8) & 255, b = cell.c & 255;
        if (r >= 55 || g >= 50 || b >= 50) continue;
        const below = vc.get(bx, y - 1, zSkin);
        const inward = vc.get(inX, y, zSkin);
        if (below?.part === 'head' && below.c === spec.skin && inward?.part === 'head' && inward.c === spec.skin) {
          cell.c = spec.skin;
          cell.g = 0;
        }
      }
    }
  }
  if (!previousLook && (cid==='zhaoyun'||cid==='lubu'||cid==='huatuo'||cid==='nr2_boss'||cid==='hj_boss')) {
    return { ...spec, principal:cid };
  }
  return spec;
}

// ------------------------------------------------------------------ 2× Animated Face Painter
// 半格笔触仍然贴着原有脸面。沿用每个角色的眼位、表情与面饰锚点。
function detailedEyes(px:PxFn, spec:CharFaceSpec, expr:FaceExpr, blink:number, talkStep:number,
  left:number, right:number, width:number) {
  const type=spec.eyeStyle, brow=spec.browStyle, angry=expr==='battle'||expr==='hurt';
  const soft=expr==='soft', child=type==='innocent', mild=brow==='friendly'||brow==='soft';
  const hard=brow==='thick'||brow==='fierce', sly=type==='sinister'||type==='shrewd';
  const cold=type==='cold'||type==='sinister', warrior=brow==='sword'||brow==='fierce';
  const white=cold?'#c8d1ce':child?'#ffe7d4':'#eddac4', iris=spec.irisCol, bc=spec.browCol;
  const eyeDepth=cold?'rgba(60,40,57,.30)':'rgba(93,45,31,.30)';
  for(const r of [false,true]){
    if(r&&spec.sleekEyepatch)continue;
    const n=width*2;
    // 内眼角指向鼻梁，右眼反向绘制。眉弓、眼窝和虹膜使用同一局部坐标。
    const mark=(x:number,y:number,c:string,w=1,h=1)=>px((r?right:left)+(r?x:n-x-w)/2,y/2,c,w/2,h/2);
    const lift=expr==='talk'&&talkStep===2?1:0;
    const ey=spec.eyeY*2, blind=type==='sunao'&&r;
    const slant=angry?3:soft?-1:brow==='fierce'?3:brow==='thick'?1:brow==='sinister'?2:
      brow==='sword'||brow==='stern'?2:mild?-1:0;
    const by=Math.max(0,spec.browY*2+(hard?1:0)-lift+(r&&sly?-1:0));
    for(let i=-1;i<=n;i++) {
      const t=i/n;
      const y=by+Math.round(slant*(.68-t)-Math.sin(Math.PI*t)*(mild?1.5:.7));
      const thick=(hard?4:warrior?3:2)-(i<0||i>=n-1?1:0);
      mark(i,y+thick,eyeDepth,1,1);
      mark(i,y,bc,1,thick);
    }
    const half=blink===1, shut=blink>=2||expr==='hurt'||(soft&&(type==='bright'||child||type==='shrewd'));
    const y=ey+(half?1:0);
    if(shut){
      mark(0,ey+2,iris,n,2); mark(1,ey+(soft?1:3),iris,n-2);
      continue;
    }
    const h=half?1:child?6:angry||sly||type==='masked'?2:type==='bright'?5:type==='noble'?3:4;
    mark(0,y-1,eyeDepth,n,3);mark(1,y+1,white,n-1,h);
    const iw=child?5:Math.max(3,Math.min(4,n-4)), xx=Math.max(1,Math.floor((n-iw)/2)+(r&&sly?-1:0));
    if(blind){
      mark(0,y+1,'#d4c9b8',n,h);mark(xx,y+1,'#a49d95',iw,h);
      mark(xx+1,y+1,'#e9e4d8',iw-1,2);
    } else {
      mark(xx,y+1,iris,iw,h);
      mark(xx,y+h,spec.irisBounce??(cold?'#405260':'#724333'),iw,1);
      if(h>=3)mark(xx+1,y+1,'#fff3d5',1,1);
    }
    mark(0,y,bc,n,1);mark(Math.floor(n/2),y-1,bc,Math.ceil(n/2)+1);
    if(warrior||hard)mark(n-2,y-2,bc,3,1);
    if(slant>0)mark(0,y+1,bc,2,1);
    mark(1,y+h+1,eyeDepth,n-2,1);
    if(type==='sunao'||spec.beard2x==='full_silver'||brow==='thick'){
      mark(n-2,y+h+2,eyeDepth,3);mark(n,y+h+1,eyeDepth,2);
    }
    if(!spec.maskedLower&&type!=='masked')mark(2,y+h+2,'rgba(255,200,150,.25)',3);
  }
}

function paintFaceFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  spec: CharFaceSpec,
  expr: FaceExpr,
  blink: number,
  talkStep: number,
  density: number,
): void {
  ctx.clearRect(0, 0, w*density, h*density);
  const px: PxFn = (x, y, col, rw = 1, rh = 1) => {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(x*density), Math.round(y*density), Math.round(rw*density), Math.round(rh*density));
  };
  const mid = Math.floor(w / 2);

  if (spec.principal && !spec.stonePortrait) {
    paintPrincipal(spec.principal, (x,y,c,rw=1,rh=1)=>px(x/2,y/2,c,rw/2,rh/2), expr, blink, talkStep);
    return;
  }
  if (spec.stonePortrait) {
    // 石雷的 48 × 40 表情。眼尾上扬、咬牙，左颊的旋纹避开下眼睑。
    const ink='#35181a', deep='#832515', shade='#b04a2d', light='#ffab71';
    const shut=blink>.42||expr==='hurt', anger=expr==='battle'||expr==='hurt';
    px(0,0,'#a54125',48,2); px(1,2,'#cc5933',46,2);
    px(17,6,'#bf562c',5);px(25,5,'#bf562c',7);px(21,8,light,6);
    for (const right of [false,true]) {
      const d=right?0:1, y=(anger?12:11)+d-(spec.principal && !anger && !right ? 2 : 0);
      const mark=(x:number,yy:number,c:string,ww:number,hh=1)=>px(right?48-x-ww:x,yy,c,ww,hh);
      mark(0,4,shade,3,19);mark(3,8,'#d46539',3,13);
      mark(5,y+3,shade,15,6);mark(8,y+6,'#cf643f',12,4);
      mark(3,y-5,ink,5,3);mark(6,y-4,ink,6,4);mark(10,y-2,ink,6,4);
      mark(14,y,ink,6,4);mark(18,y+2,ink,4,3);mark(20,y+1,ink,1,3);
      mark(7,y-3,'#6e2818',5);mark(12,y-1,'#6e2818',4);
      mark(6,y+3,ink,7,2);mark(12,y+4,ink,7,2);
      if(!shut){
        mark(8,y+5,'#ffe1b7',6,3);mark(12,y+6,'#ffe1b7',6,2);
        mark(13,y+5,'#2b1611',4,4);mark(14,y+5,'#170e0e',2,3);
        mark(15,y+5,'#ffd787',1);mark(8,y+8,'#86341d',11);
      } else mark(9,y+5,ink,9,1);
      mark(10,y+10,light,7);mark(15,y+11,shade,4);
      mark(20,22,shade,2,4);mark(18,25,deep,4,2);
      mark(3,29,'#ad3017',7,10);mark(1,26,deep,3,14);
      mark(8,29,deep,7,8);mark(12,28,deep,9,5);mark(17,27,'#b93117',6,4);
      mark(7,32,'#d6451b',6,4);mark(12,30,'#e45120',6,2);
      mark(10,36,'#b6321b',7,4);mark(16,38,deep,8,2);
    }
    px(23,20,light,2,5);px(22,25,light,5);px(23,27,shade,3);
    px(34,22,ink,9,2);px(41,24,ink,3,7);px(35,30,ink,7,2);
    px(33,25,ink,2,6);px(35,25,ink,5,2);px(38,27,ink,2,2);
    px(15,32,ink,18,4);px(18,31,ink,12,1);px(14,34,deep,2,4);px(32,34,deep,2,4);
    const gap=expr==='talk'?[0,2,4,1][talkStep%4]:anger?2:0;
    px(17,32,'#ffdfae',14,2);px(15,33,'#e4b08a',2);px(31,33,'#e4b08a',2);
    px(17,34,ink,14,1+gap);px(19,35+gap,deep,10);px(21,36+gap,light,6);
    if(spec.principal) {
      // A notch in the arched brow, warm cheek planes and a chipped incisor.
      px(9,anger?9:7,'#d77a47',1,3);px(10,anger?8:6,'#d77a47',1,2);
      px(4,22,'#aa462d',7);px(6,23,'#f5975c',8);px(9,24,'#ffb481',4);
      px(17,32,'#aa5736',1);px(20,33,'#6f3126',2);px(27,32,'#d09b67',1,2);
      if(!anger && expr==='idle'){px(26,31,ink,5);px(31,32,ink,2);}
    }
    return;
  }

  if (spec.topShadowCol && (spec.resScale ?? 2) < 4) {
    px(1, 0, spec.topShadowCol, w - 2, 1);
    px(2, 1, spec.topShadowCol.replace(/[\d.]+\)$/, (m) => `${(parseFloat(m) * 0.45).toFixed(2)})`), w - 4, 1);
  }

  if (spec.blindfolded) {
    if ((spec.resScale ?? 2) >= 4) {
      // 4× youthful wuxia heroine face (32×24 crisp pixel art aligned to jiangjin.png + petite 3D nose)
      // Soft red blindfold lower-edge cast shadow seamlessly spanning full cheek width (vy=45.0 -> canvas y=4..5)
      px(0, 4, 'rgba(154, 58, 54, 0.22)', w, 1);
      px(0, 5, 'rgba(170, 86, 76, 0.08)', w, 1);
      if (expr === 'battle') {
        px(0, 4, 'rgba(136, 40, 42, 0.22)', w, 1);
        px(0, 5, 'rgba(146, 54, 54, 0.12)', w, 1);
      } else if (expr === 'soft') {
        px(5, 8, 'rgba(238, 138, 130, 0.16)', 4, 2);
        px(w - 9, 8, 'rgba(238, 138, 130, 0.16)', 4, 2);
      }

      // Delicate warm-peach cast shadow right beneath the petite 3D nose tip (clean, airy, zero harsh dark dots)
      const ny = spec.noseY;
      px(mid - 1, ny + 1, 'rgba(176, 112, 96, 0.24)', 2, 1);
      px(mid - 2, ny, 'rgba(182, 118, 102, 0.14)', 1, 1);
      px(mid + 1, ny, 'rgba(182, 118, 102, 0.14)', 1, 1);

      // Fresh, youthful coral-rose lips positioned at short-lower-face golden ratio (6px refined width, zero dark-plum aging)
      const my = spec.mouthY;
      const drawCupidBow = (alpha = 0.36) => {
        px(mid - 2, my - 1, `rgba(208, 126, 118, ${alpha.toFixed(2)})`, 1, 1);
        px(mid + 1, my - 1, `rgba(208, 126, 118, ${alpha.toFixed(2)})`, 1, 1);
        px(mid - 1, my - 1, `rgba(218, 146, 136, ${(alpha * 0.52).toFixed(2)})`, 2, 1);
      };

      if (expr === 'idle') {
        // Cool, fresh, youthful wuxia lips: soft coral-pink M-curve, clean rose-terracotta seam, dewy lower lip + soft pearl gloss
        drawCupidBow(0.38);
        px(mid - 3, my, 'rgba(186, 106, 100, 0.42)', 1, 1);
        px(mid - 2, my, 'rgba(170, 88, 84, 0.74)', 1, 1);
        px(mid - 1, my, 'rgba(148, 68, 68, 0.84)', 2, 1);
        px(mid + 1, my, 'rgba(170, 88, 84, 0.74)', 1, 1);
        px(mid + 2, my, 'rgba(186, 106, 100, 0.42)', 1, 1);
        // Dewy youthful lower lip + soft warm highlight
        px(mid - 2, my + 1, 'rgba(218, 138, 128, 0.56)', 4, 1);
        px(mid - 1, my + 1, 'rgba(250, 204, 192, 0.58)', 2, 1);
        // Whisper-light warm chin crease
        px(mid - 1, my + 2, 'rgba(180, 120, 104, 0.16)', 2, 1);
      } else if (expr === 'talk') {
        if (talkStep === 0) {
          drawCupidBow(0.36);
          px(mid - 3, my, 'rgba(182, 102, 98, 0.44)', 6, 1);
          px(mid - 2, my, 'rgba(164, 82, 80, 0.78)', 4, 1);
          px(mid - 1, my, 'rgba(148, 68, 68, 0.84)', 2, 1);
          px(mid - 2, my + 1, 'rgba(218, 138, 128, 0.52)', 4, 1);
          px(mid - 1, my + 2, 'rgba(180, 120, 104, 0.15)', 2, 1);
        } else if (talkStep === 1) {
          drawCupidBow(0.42);
          px(mid - 3, my, 'rgba(188, 104, 98, 0.62)', 6, 1);
          px(mid - 2, my, 'rgba(116, 48, 52, 0.86)', 4, 1);
          px(mid - 2, my + 1, 'rgba(216, 134, 124, 0.64)', 4, 1);
          px(mid - 1, my + 1, 'rgba(248, 198, 186, 0.50)', 2, 1);
          px(mid - 1, my + 2, 'rgba(180, 120, 104, 0.16)', 2, 1);
        } else if (talkStep === 2) {
          drawCupidBow(0.46);
          px(mid - 3, my, 'rgba(188, 102, 98, 0.68)', 6, 1);
          px(mid - 2, my, 'rgba(98, 40, 46, 0.90)', 4, 2);
          px(mid - 1, my, 'rgba(246, 232, 224, 0.56)', 2, 1);
          px(mid - 3, my + 1, 'rgba(196, 110, 104, 0.50)', 1, 1);
          px(mid + 2, my + 1, 'rgba(196, 110, 104, 0.50)', 1, 1);
          px(mid - 2, my + 2, 'rgba(216, 134, 124, 0.66)', 4, 1);
          px(mid - 1, my + 2, 'rgba(248, 198, 186, 0.48)', 2, 1);
          px(mid - 1, my + 3, 'rgba(180, 120, 104, 0.16)', 2, 1);
        } else {
          drawCupidBow(0.42);
          px(mid - 2, my, 'rgba(190, 104, 98, 0.64)', 4, 1);
          px(mid - 1, my, 'rgba(104, 44, 50, 0.88)', 2, 2);
          px(mid - 2, my + 1, 'rgba(202, 116, 110, 0.46)', 1, 1);
          px(mid + 1, my + 1, 'rgba(202, 116, 110, 0.46)', 1, 1);
          px(mid - 1, my + 2, 'rgba(218, 138, 128, 0.60)', 2, 1);
          px(mid - 1, my + 3, 'rgba(180, 120, 104, 0.14)', 2, 1);
        }
      } else if (expr === 'battle') {
        // Cool determined press (warm rose-crimson, crisp not grim-aged)
        drawCupidBow(0.32);
        px(mid - 3, my, 'rgba(148, 64, 66, 0.84)', 6, 1);
        px(mid - 1, my, 'rgba(128, 52, 56, 0.90)', 2, 1);
        px(mid - 4, my + 1, 'rgba(164, 84, 82, 0.34)', 1, 1);
        px(mid + 3, my + 1, 'rgba(164, 84, 82, 0.34)', 1, 1);
        px(mid - 2, my + 1, 'rgba(210, 128, 120, 0.50)', 4, 1);
        px(mid - 1, my + 2, 'rgba(176, 116, 100, 0.20)', 2, 1);
      } else if (expr === 'hurt') {
        // Restrained wince + crisp subtle crimson trickle at lip corner (matching jiangjin_hurt.png)
        drawCupidBow(0.34);
        px(mid - 3, my, 'rgba(148, 62, 66, 0.88)', 6, 1);
        px(mid - 2, my + 1, 'rgba(206, 122, 116, 0.56)', 4, 1);
        px(mid - 1, my + 1, 'rgba(126, 52, 56, 0.54)', 2, 1);
        px(mid - 3, my + 1, 'rgba(168, 32, 36, 0.88)', 1, 2);
        px(mid - 3, my + 3, 'rgba(168, 32, 36, 0.42)', 1, 1);
      } else {
        // Gentle serene smile lift at outer corners
        drawCupidBow(0.38);
        px(mid - 3, my - 1, 'rgba(190, 108, 102, 0.42)', 1, 1);
        px(mid + 2, my - 1, 'rgba(190, 108, 102, 0.42)', 1, 1);
        px(mid - 2, my, 'rgba(166, 84, 82, 0.80)', 4, 1);
        px(mid - 1, my, 'rgba(148, 68, 68, 0.86)', 2, 1);
        px(mid - 2, my + 1, 'rgba(224, 144, 134, 0.58)', 4, 1);
        px(mid - 1, my + 1, 'rgba(252, 210, 198, 0.60)', 2, 1);
        px(mid - 1, my + 2, 'rgba(180, 120, 104, 0.14)', 2, 1);
      }
      return;
    }

    px(mid - 1, spec.noseY, 'rgba(196, 138, 114, 0.28)', 2, 1);
    if (expr === 'soft') {
      px(mid - 5, 2, 'rgba(232, 134, 128, 0.22)', 2, 1);
      px(mid + 3, 2, 'rgba(232, 134, 128, 0.22)', 2, 1);
    } else if (expr === 'battle') {
      px(1, 1, 'rgba(140, 44, 46, 0.24)', w - 2, 1);
    }
    const my = spec.mouthY;
    if (expr === 'idle') {
      px(mid - 1, my, 'rgba(154, 82, 82, 0.84)', 2, 1);
      px(mid - 2, my, 'rgba(154, 82, 82, 0.36)', 1, 1);
      px(mid + 1, my, 'rgba(154, 82, 82, 0.36)', 1, 1);
      px(mid - 1, my + 1, 'rgba(184, 126, 116, 0.22)', 2, 1);
    } else if (expr === 'talk') {
      if (talkStep === 0) {
        px(mid - 1, my, 'rgba(154, 82, 82, 0.84)', 2, 1);
        px(mid - 2, my, 'rgba(154, 82, 82, 0.36)', 1, 1);
        px(mid + 1, my, 'rgba(154, 82, 82, 0.36)', 1, 1);
      } else if (talkStep === 1) {
        px(mid - 2, my, 'rgba(148, 76, 74, 0.55)', 4, 1);
        px(mid - 1, my, 'rgba(92, 42, 46, 0.88)', 2, 1);
        px(mid - 1, my + 1, 'rgba(176, 108, 102, 0.52)', 2, 1);
      } else if (talkStep === 2) {
        px(mid - 2, my, 'rgba(142, 68, 68, 0.65)', 4, 1);
        px(mid - 1, my, 'rgba(78, 34, 38, 0.92)', 2, 2);
        px(mid - 1, my + 2, 'rgba(176, 110, 104, 0.40)', 2, 1);
      } else {
        px(mid - 1, my, 'rgba(84, 38, 42, 0.90)', 2, 2);
        px(mid - 2, my, 'rgba(156, 84, 82, 0.45)', 1, 1);
        px(mid + 1, my, 'rgba(156, 84, 82, 0.45)', 1, 1);
      }
    } else if (expr === 'battle') {
      // Determined stoic lip press (no chibi white teeth bar)
      px(mid - 2, my, 'rgba(130, 56, 58, 0.88)', 4, 1);
      px(mid - 3, my + 1, 'rgba(138, 68, 68, 0.46)', 1, 1);
      px(mid + 2, my + 1, 'rgba(138, 68, 68, 0.46)', 1, 1);
    } else if (expr === 'hurt') {
      // Restrained grim wince (tense closed-crimson press, no cartoon teeth)
      px(mid - 2, my, 'rgba(122, 48, 52, 0.90)', 4, 1);
      px(mid - 1, my + 1, 'rgba(84, 34, 38, 0.78)', 2, 1);
      px(mid - 3, my + 1, 'rgba(128, 58, 60, 0.52)', 1, 1);
      px(mid + 2, my + 1, 'rgba(128, 58, 60, 0.52)', 1, 1);
    } else {
      px(mid - 1, my, 'rgba(166, 86, 84, 0.82)', 2, 1);
      px(mid - 2, my - 1, 'rgba(166, 86, 84, 0.48)', 1, 1);
      px(mid + 1, my - 1, 'rgba(166, 86, 84, 0.48)', 1, 1);
      px(mid - 1, my + 1, 'rgba(210, 134, 126, 0.30)', 2, 1);
    }
    return;
  }

  if ((spec.resScale ?? 2) >= 4) {
    // 4× crisp Han noblewoman pixel-art face (32×40 NearestFilter aligned to luzhao.png + petite 3D micro-nose)
    // Soft hairline cast shadow following her curved center-parted bangs (y=49 arch x=8..23, y=48 arch x=4..27)
    if (spec.topShadowCol) {
      px(8, 0, spec.topShadowCol, w - 16, 1);
      px(4, 4, 'rgba(64, 34, 56, 0.20)', 4, 1);
      px(w - 8, 4, 'rgba(64, 34, 56, 0.20)', 4, 1);
      px(0, 8, 'rgba(64, 34, 56, 0.16)', 4, 1);
      px(w - 4, 8, 'rgba(64, 34, 56, 0.16)', 4, 1);
    }

    const by = spec.browY, ey = spec.eyeY, ny = spec.noseY, my = spec.mouthY;
    // Expressive, graceful 9px wide Han phoenix/almond eyes (lx=3..11, rx=20..28, clean 8px bridge)
    const lx = 3, rx = w - 12;

    // 1) Graceful classical Han willow-leaf arched brows (柳叶眉, 8px sweep matching luzhao.png)
    const drawBrow4x = (x0: number, isRightSide: boolean) => {
      const innerShift = expr === 'battle' ? 1 : expr === 'hurt' ? -1 : 0;
      if (!isRightSide) {
        // Viewer-left brow (x0..x0+8 = 3..11): outer taper -> graceful arch -> poised inner head
        px(x0 + 2, by + 1, 'rgba(84, 52, 68, 0.16)', 5, 1);
        px(x0 + 2, by, spec.browCol, 5, 1);
        px(x0 + 7, by + 1 + innerShift, spec.browCol, 2, 1);
        px(x0 + 1, by + 1, 'rgba(48, 28, 44, 0.80)', 1, 1);
        px(x0, by + 1, 'rgba(58, 34, 52, 0.38)', 1, 1);
      } else {
        // Viewer-right brow (x0..x0+8 = 20..28): mirror
        px(x0 + 2, by + 1, 'rgba(84, 52, 68, 0.16)', 5, 1);
        px(x0 + 2, by, spec.browCol, 5, 1);
        px(x0, by + 1 + innerShift, spec.browCol, 2, 1);
        px(x0 + 7, by + 1, 'rgba(48, 28, 44, 0.80)', 1, 1);
        px(x0 + 8, by + 1, 'rgba(58, 34, 52, 0.38)', 1, 1);
      }
    };
    drawBrow4x(lx, false);
    drawBrow4x(rx, true);

    // 2) Expressive noble almond eyes (9×5 px: lush arched upper lash with winged tail, 4×3 luminous plum-obsidian iris, crisp catchlight)
    const drawEye4x = (x0: number, isRightSide: boolean) => {
      // Soft rose-taupe upper eyelid crease
      px(x0 + 2, ey - 1, 'rgba(172, 110, 110, 0.26)', 5, 1);
      if (blink > 0.55) {
        // Graceful curved closed lash line
        px(x0 + 1, ey + 3, '#1e101a', 7, 1);
        px(x0, ey + 2, 'rgba(38, 20, 34, 0.72)', 1, 1);
        px(x0 + 8, ey + 2, 'rgba(38, 20, 34, 0.72)', 1, 1);
        px(x0 + 2, ey + 4, 'rgba(148, 94, 102, 0.22)', 5, 1);
        return;
      }
      // Lush arched upper lash line (double-weight center + crisp winged outer tail)
      px(x0 + 2, ey, '#1a0e18', 5, 1);
      px(x0 + 1, ey + 1, '#241420', 7, 1);
      if (!isRightSide) {
        px(x0, ey, 'rgba(32, 18, 28, 0.78)', 2, 1);
        px(x0, ey + 1, 'rgba(38, 22, 34, 0.52)', 1, 1);
        px(x0 + 7, ey, 'rgba(44, 24, 38, 0.65)', 1, 1);
      } else {
        px(x0 + 7, ey, 'rgba(32, 18, 28, 0.78)', 2, 1);
        px(x0 + 8, ey + 1, 'rgba(38, 22, 34, 0.52)', 1, 1);
        px(x0 + 1, ey, 'rgba(44, 24, 38, 0.65)', 1, 1);
      }

      // Clean warm-ivory sclera (rows ey+1..ey+3, width 7px: x0+1..x0+7)
      px(x0 + 1, ey + 2, '#fcf6f2', 7, 2);
      // Soft top lash cast shadow on sclera corners
      px(x0 + 1, ey + 2, '#e4d6d4', 1, 1);
      px(x0 + 7, ey + 2, '#e4d6d4', 1, 1);

      // Rich 4×3 plum-obsidian iris (slightly inner-centered for composed poised gaze!)
      const ix = isRightSide ? x0 + 2 : x0 + 3;
      px(ix, ey + 1, '#1e101c', 4, 1);
      px(ix, ey + 2, spec.irisCol, 4, 1);
      px(ix, ey + 3, spec.irisBounce ?? '#683e60', 4, 1);
      px(ix + 1, ey + 2, '#160a14', 2, 1);
      px(ix + 1, ey + 3, '#7e4e72', 2, 1);
      // Crisp specular upper-left catchlight + subtle lower-right gleam
      px(ix, ey + 2, 'rgba(255, 250, 248, 0.94)', 1, 1);
      px(ix + 3, ey + 3, 'rgba(240, 210, 224, 0.42)', 1, 1);

      // Delicate lower lash rim
      px(x0 + 2, ey + 4, 'rgba(130, 82, 92, 0.30)', 5, 1);
      if (expr === 'battle') {
        px(x0 + 1, ey + 2, 'rgba(28, 16, 26, 0.42)', 7, 1);
      } else if (expr === 'hurt') {
        px(x0 + 1, ey + 2, 'rgba(28, 16, 26, 0.24)', 7, 1);
      }
    };
    drawEye4x(lx, false);
    drawEye4x(rx, true);

    // Subtle poised cheek blush (warmer in soft expression)
    const blushA = expr === 'soft' ? 0.20 : 0.08;
    px(3, ey + 6, `rgba(236, 134, 142, ${blushA.toFixed(2)})`, 5, 2);
    px(w - 8, ey + 6, `rgba(236, 134, 142, ${blushA.toFixed(2)})`, 5, 2);

    // 3) Delicate warm-peach cast shadow beneath petite 3D nose tip (reads crisply even in 2× pixel mode)
    px(mid - 1, ny + 1, 'rgba(170, 106, 98, 0.30)', 2, 1);
    px(mid - 2, ny, 'rgba(180, 114, 106, 0.16)', 1, 1);
    px(mid + 1, ny, 'rgba(180, 114, 106, 0.16)', 1, 1);

    // 4) Aristocratic Han coral-crimson dainty lips (6px refined width matching luzhao.png + 5-state expressions)
    const drawCupidBow = (alpha = 0.40) => {
      px(mid - 2, my - 1, `rgba(204, 106, 114, ${alpha.toFixed(2)})`, 1, 1);
      px(mid + 1, my - 1, `rgba(204, 106, 114, ${alpha.toFixed(2)})`, 1, 1);
      px(mid - 1, my - 1, `rgba(218, 132, 136, ${(alpha * 0.50).toFixed(2)})`, 2, 1);
    };

    if (expr === 'idle') {
      drawCupidBow(0.42);
      px(mid - 3, my, 'rgba(184, 92, 98, 0.40)', 1, 1);
      px(mid - 2, my, 'rgba(166, 68, 80, 0.76)', 1, 1);
      px(mid - 1, my, 'rgba(144, 50, 64, 0.88)', 2, 1);
      px(mid + 1, my, 'rgba(166, 68, 80, 0.76)', 1, 1);
      px(mid + 2, my, 'rgba(184, 92, 98, 0.40)', 1, 1);
      px(mid - 2, my + 1, 'rgba(216, 118, 124, 0.58)', 4, 1);
      px(mid - 1, my + 1, 'rgba(252, 206, 202, 0.56)', 2, 1);
      px(mid - 1, my + 2, 'rgba(178, 116, 108, 0.15)', 2, 1);
    } else if (expr === 'talk') {
      if (talkStep === 0) {
        drawCupidBow(0.40);
        px(mid - 3, my, 'rgba(180, 88, 96, 0.42)', 6, 1);
        px(mid - 2, my, 'rgba(162, 66, 78, 0.78)', 4, 1);
        px(mid - 1, my, 'rgba(144, 50, 64, 0.88)', 2, 1);
        px(mid - 2, my + 1, 'rgba(216, 118, 124, 0.54)', 4, 1);
        px(mid - 1, my + 2, 'rgba(178, 116, 108, 0.14)', 2, 1);
      } else if (talkStep === 1) {
        drawCupidBow(0.46);
        px(mid - 3, my, 'rgba(184, 88, 96, 0.60)', 6, 1);
        px(mid - 2, my, 'rgba(110, 38, 50, 0.88)', 4, 1);
        px(mid - 2, my + 1, 'rgba(214, 114, 122, 0.64)', 4, 1);
        px(mid - 1, my + 1, 'rgba(250, 202, 198, 0.50)', 2, 1);
        px(mid - 1, my + 2, 'rgba(178, 116, 108, 0.15)', 2, 1);
      } else if (talkStep === 2) {
        drawCupidBow(0.48);
        px(mid - 3, my, 'rgba(184, 86, 96, 0.66)', 6, 1);
        px(mid - 2, my, 'rgba(94, 32, 44, 0.90)', 4, 2);
        px(mid - 1, my, 'rgba(248, 234, 230, 0.54)', 2, 1);
        px(mid - 3, my + 1, 'rgba(194, 98, 106, 0.48)', 1, 1);
        px(mid + 2, my + 1, 'rgba(194, 98, 106, 0.48)', 1, 1);
        px(mid - 2, my + 2, 'rgba(214, 114, 122, 0.66)', 4, 1);
        px(mid - 1, my + 2, 'rgba(250, 202, 198, 0.46)', 2, 1);
        px(mid - 1, my + 3, 'rgba(178, 116, 108, 0.15)', 2, 1);
      } else {
        drawCupidBow(0.44);
        px(mid - 2, my, 'rgba(186, 90, 98, 0.62)', 4, 1);
        px(mid - 1, my, 'rgba(100, 36, 48, 0.88)', 2, 2);
        px(mid - 2, my + 1, 'rgba(198, 102, 110, 0.44)', 1, 1);
        px(mid + 1, my + 1, 'rgba(198, 102, 110, 0.44)', 1, 1);
        px(mid - 1, my + 2, 'rgba(216, 118, 124, 0.60)', 2, 1);
        px(mid - 1, my + 3, 'rgba(178, 116, 108, 0.14)', 2, 1);
      }
    } else if (expr === 'battle') {
      drawCupidBow(0.36);
      px(mid - 3, my, 'rgba(142, 48, 62, 0.86)', 6, 1);
      px(mid - 1, my, 'rgba(122, 38, 52, 0.90)', 2, 1);
      px(mid - 2, my + 1, 'rgba(208, 112, 118, 0.52)', 4, 1);
      px(mid - 1, my + 2, 'rgba(174, 112, 104, 0.18)', 2, 1);
    } else if (expr === 'hurt') {
      drawCupidBow(0.34);
      px(mid - 3, my, 'rgba(144, 48, 62, 0.88)', 6, 1);
      px(mid - 2, my + 1, 'rgba(204, 108, 116, 0.56)', 4, 1);
      px(mid - 1, my + 1, 'rgba(116, 40, 52, 0.52)', 2, 1);
    } else {
      // Poised gentle smile lift at outer corners
      drawCupidBow(0.42);
      px(mid - 3, my - 1, 'rgba(186, 94, 102, 0.46)', 1, 1);
      px(mid + 2, my - 1, 'rgba(186, 94, 102, 0.46)', 1, 1);
      px(mid - 2, my, 'rgba(162, 66, 78, 0.82)', 4, 1);
      px(mid - 1, my, 'rgba(144, 50, 64, 0.88)', 2, 1);
      px(mid - 2, my + 1, 'rgba(222, 124, 128, 0.60)', 4, 1);
      px(mid - 1, my + 1, 'rgba(252, 212, 206, 0.60)', 2, 1);
      px(mid - 1, my + 2, 'rgba(178, 116, 108, 0.14)', 2, 1);
    }

    if (spec.extraDetail) spec.extraDetail(px, w, h, expr);
    return;
  }

  const wide = w >= 20;
  const eyeW = wide ? 5 : (w <= 12 ? 3 : 4);
  const eyeGap = wide ? 3 : (w <= 12 ? 1 : 2);
  const leftX = mid - eyeGap - eyeW;
  const rightX = mid + eyeGap;
  const by = spec.browY, ey = spec.eyeY;

  const isGrimCast =
    spec.eyeStyle === 'grim' || spec.eyeStyle === 'cold' ||
    spec.eyeStyle === 'sinister' || spec.eyeStyle === 'masked' || spec.eyeStyle === 'shrewd';

  const drawBrow = (bx: number, isRightViewer: boolean) => {
    const bc = spec.browCol;
    const thick = spec.browStyle === 'thick' || spec.browStyle === 'fierce' ? 2 : 1;
    const innerX = isRightViewer ? bx : bx + eyeW - 1;
    const outerX = isRightViewer ? bx + eyeW - 1 : bx;
    const dir = isRightViewer ? 1 : -1;
    let innerDy = 0, outerDy = 0;
    if (expr === 'battle') { innerDy = 1; outerDy = -1; }
    else if (expr === 'hurt') {
      // Serious clenched furrow (no cute puppy-dog sad brows on soldiers/bosses)
      if (isGrimCast) { innerDy = 1; outerDy = 0; }
      else { innerDy = 0; outerDy = 1; }
    } else if (expr === 'soft') { innerDy = -1; outerDy = 0; }
    else {
      if (spec.browStyle === 'friendly') { innerDy = -1; outerDy = 1; }
      else if (spec.browStyle === 'stern' || spec.browStyle === 'fierce' || spec.browStyle === 'sinister') { innerDy = 1; outerDy = -1; }
      else if (spec.browStyle === 'sword') { innerDy = 0; outerDy = -1; }
    }
    const talkLift = expr === 'talk' && talkStep === 2 ? -1 : 0;
    px(innerX, by + innerDy + talkLift, bc, 1, thick);
    for (let i = 1; i < eyeW - 1; i++) {
      const t = i / (eyeW - 1);
      px(innerX + dir * i, by + Math.round(innerDy + (outerDy - innerDy) * t) + talkLift, bc, 1, thick);
    }
    px(outerX, by + outerDy + talkLift, bc, 1, 1);
  };

  if(density===1){
    drawBrow(leftX, false);
    if (!spec.sleekEyepatch) drawBrow(rightX, true);
  }
  // Deep glabella tension crease between furrowed brows for grim warriors/enemies in combat or pain
  if (isGrimCast && (expr === 'hurt' || expr === 'battle')) {
    px(mid - 1, by + 1, 'rgba(42, 22, 18, 0.56)', 2, 1);
  }

  const drawEye = (ex: number, isRightViewer: boolean) => {
    const isBlindLeft = spec.eyeStyle === 'sunao' && isRightViewer;

    if (expr === 'hurt') {
      // Serious martial-arts pain wince: heavy socket shadow + clenched straight dark eye slit (ZERO chibi `><` eyes!)
      const c = isBlindLeft ? '#54464a' : '#191110';
      px(ex, ey, isGrimCast ? 'rgba(30, 16, 14, 0.55)' : 'rgba(64, 38, 32, 0.34)', eyeW, 1);
      px(ex, ey + 1, c, eyeW, 1);
      if (isGrimCast) {
        // Hard inner-corner squint + tense lower-lid crease
        px(isRightViewer ? ex : ex + eyeW - 1, ey + 2, '#1f1312', 1, 1);
        px(ex + 1, ey + 2, 'rgba(84, 48, 38, 0.48)', Math.max(1, eyeW - 2), 1);
      } else {
        px(ex + 1, ey + 2, 'rgba(116, 72, 58, 0.32)', Math.max(1, eyeW - 2), 1);
      }
      return;
    }

    if (blink === 2 || (expr === 'soft' && (spec.eyeStyle === 'bright' || spec.eyeStyle === 'shrewd' || spec.eyeStyle === 'innocent'))) {
      const lash = isBlindLeft ? '#5c4e52' : '#221614';
      if (expr === 'soft') {
        px(ex + 1, ey + 1, lash, Math.max(2, eyeW - 2), 1); px(ex, ey + 2, lash, 1, 1); px(ex + eyeW - 1, ey + 2, lash, 1, 1);
      } else {
        px(ex, ey + 1, lash, eyeW, 1);
      }
      return;
    }

    if (blink === 1) {
      px(ex, ey + 1, isBlindLeft ? '#58484c' : '#221614', eyeW, 1);
      px(ex + 1, ey + 2, isBlindLeft ? '#cdd4da' : spec.irisCol, Math.max(1, eyeW - 2), 1);
      return;
    }

    if (isGrimCast) {
      const yTop = ey;
      // Deeper brow-bone socket shadow + crisp readable 2× sticker eyes (muted sclera, 2-row dark iris, ZERO watery anime sparkle!)
      px(ex, yTop, expr === 'battle' ? 'rgba(24, 13, 12, 0.56)' : 'rgba(30, 16, 14, 0.42)', eyeW, 1);
      px(ex, yTop + 1, '#160f0f', eyeW, 1);
      if (spec.eyeStyle === 'shrewd') {
        px(ex, yTop + 2, '#c8beb0', eyeW, 1);
        px(ex + Math.floor(eyeW / 2) - 1, yTop + 2, spec.irisCol, 2, 1);
        return;
      }
      const eyeH = (spec.eyeStyle === 'masked' && h < 10) ? 1 : (expr === 'battle' && !wide ? 1 : 2);
      const sclera = spec.eyeStyle === 'sinister' ? '#c2ccc8' : (spec.eyeStyle === 'cold' ? '#cbd0d6' : '#d6c8b8');
      px(ex, yTop + 2, sclera, eyeW, eyeH);
      const irisW = eyeW >= 5 ? 3 : 2;
      const irisX = ex + Math.floor((eyeW - irisW) / 2);
      px(irisX, yTop + 2, spec.irisCol, irisW, eyeH);
      if (eyeH >= 2) {
        const irisLow = spec.irisBounce ?? (spec.eyeStyle === 'sinister' ? '#364a4c' : (spec.eyeStyle === 'cold' ? '#343846' : '#4a2e26'));
        px(irisX, yTop + 3, irisLow, irisW, 1);
      }
      px(ex, yTop + 2 + eyeH, 'rgba(92, 54, 42, 0.42)', eyeW, 1);
      return;
    }

    const lash = isBlindLeft ? '#5a4a4e' : '#221514';
    const narrow = expr === 'battle' || spec.eyeStyle === 'noble' || spec.eyeStyle === 'sunao';
    const eyeH = spec.eyeStyle === 'innocent' ? 3 : (narrow ? 2 : 3);
    const yTop = narrow ? ey + 1 : ey;
    px(ex, yTop, lash, eyeW, 1);
    if (expr === 'battle') px(isRightViewer ? ex : ex + eyeW - 1, yTop + 1, lash, 1, 1);
    px(ex, yTop + 1, isBlindLeft ? '#ece7e0' : '#faf2e6', eyeW, eyeH);
    const irisW = eyeW >= 5 ? 3 : 2;
    const irisX = ex + Math.floor((eyeW - irisW) / 2);
    if (isBlindLeft) {
      px(irisX, yTop + 1, '#cfd7de', irisW, eyeH);
      px(irisX, yTop + 1, '#f4f6f8', 1, 1);
    } else {
      px(irisX, yTop + 1, spec.irisCol, irisW, eyeH);
      if (spec.irisBounce && eyeH >= 2) px(irisX, yTop + eyeH, spec.irisBounce, irisW, 1);
      if (spec.eyeStyle === 'sunao') px(irisX, yTop + 1, '#ddd4cc', 1, 1);
      else {
        px(irisX, yTop + 1, '#ffffff', 1, 1);
        if (spec.eyeStyle === 'innocent' && irisW >= 2 && eyeH >= 3) px(irisX + irisW - 1, yTop + eyeH - 1, 'rgba(255,255,255,0.75)', 1, 1);
      }
    }
    px(ex, yTop + 1 + eyeH, 'rgba(156, 100, 78, 0.32)', eyeW, 1);
  };

  if(density===2) detailedEyes(px,spec,expr,blink,talkStep,leftX,rightX,eyeW);
  else {
    drawEye(leftX, false);
    if (!spec.sleekEyepatch) drawEye(rightX, true);
  }

  if (spec.sleekEyepatch) {
    for (let x = 0; x <= 10; x++) {
      const sy = Math.round(1 + (x / 10) * 5);
      px(x, sy, '#19161d', 1, 1);
      px(x, sy + 1, 'rgba(60, 44, 42, 0.32)', 1, 1);
    }
    px(10, 6, '#2e2a34', 4, 1);
    px(9, 7, '#151319', 6, 3);
    px(10, 10, '#151319', 4, 1);
    px(15, 7, '#19161d', 1, 2);
    px(11, 7, '#34303c', 2, 1);
    px(12, 11, '#8c2228', 1, 1);
    px(13, 12, 'rgba(140, 34, 40, 0.65)', 1, 1);
    px(6, 6, 'rgba(128, 74, 54, 0.52)', 1, 2);
  }

  if (spec.maskedLower) return;

  px(mid, spec.noseY, 'rgba(255, 238, 220, 0.34)', 1, 1);
  px(mid - 1, spec.noseY + 1, 'rgba(156, 100, 74, 0.46)', 2, 1);

  if (spec.blushCol) {
    px(Math.max(1, leftX - 1), spec.noseY, spec.blushCol, 3, 2);
    px(Math.min(w - 4, rightX + eyeW - 2), spec.noseY, spec.blushCol, 3, 2);
  }

  spec.extraDetail?.(px, w, h, expr);

  const my = spec.mouthY;
  if (spec.beard2x && spec.beard2x !== 'none') {
    const bc = spec.beardCol ?? '#201816', bl = spec.beardColLight ?? '#3c3230';
    if (spec.beard2x === 'full_silver' || spec.beard2x === 'full_dark') {
      const sw = 2;
      px(0, my - 1, bc, sw, h - (my - 1));
      px(w - sw, my - 1, bc, sw, h - (my - 1));
      px(sw, my, bc, 1, h - my);
      px(w - sw - 1, my, bc, 1, h - my);
      px(0, my + 2, bc, w, Math.max(1, h - (my + 2)));
      px(mid - 2, my + 2, bl, 4, 1);
      const mw = wide ? 5 : 4;
      px(mid - mw, my - 1, bc, mw * 2, 1);
      if (wide) px(mid - mw + 1, my - 2, bl, (mw - 1) * 2, 1);
      else px(mid - mw + 1, my - 1, bl, (mw - 1) * 2, 1);
      px(mid - mw - 1, my, bc, 2, 2);
      px(mid + mw - 1, my, bc, 2, 2);
    } else if (spec.beard2x === 'trim_dark') {
      px(0, my, bc, 2, h - my);
      px(w - 2, my, bc, 2, h - my);
      px(1, my + 2, bc, w - 2, Math.max(1, h - (my + 2)));
      px(mid - 3, my - 1, bc, 6, 1);
      px(mid - 2, my - 1, bl, 4, 1);
    } else if (spec.beard2x === 'thin_sinister') {
      px(mid - 3, my - 2, bc, 2, 1); px(mid + 1, my - 2, bc, 2, 1);
      px(mid - 5, my - 1, bc, 2, 1); px(mid + 3, my - 1, bc, 2, 1);
      px(mid - 6, my - 2, bl, 1, 1); px(mid + 5, my - 2, bl, 1, 1);
    } else if (spec.beard2x === 'long_grey' || spec.beard2x === 'five_strand') {
      const mw = wide ? 5 : 4;
      px(mid - mw, my - 1, bc, mw * 2, 1);
      px(mid - mw + 1, my - 1, bl, (mw - 1) * 2, 1);
      px(mid - mw - 1, my, bc, 2, h - my);
      px(mid + mw - 1, my, bc, 2, h - my);
      px(mid - 2, my + 2, bc, 4, Math.max(1, h - (my + 2)));
    } else if (spec.beard2x === 'stubble') {
      px(1, my + 1, 'rgba(54, 38, 30, 0.30)', w - 2, Math.max(1, h - (my + 1)));
      px(mid - 3, my - 1, 'rgba(54, 38, 30, 0.24)', 6, 1);
    }
  }

  if (spec.mouthStyle !== 'none') {
    const lc = spec.lipCol;
    if (expr === 'talk') {
      if (talkStep === 0) px(mid - 2, my, lc, 4, 1);
      else if (talkStep === 1) { px(mid - 2, my, lc, 4, 1); px(mid - 1, my, '#4e2224', 2, 1); px(mid - 1, my + 1, lc, 2, 1); }
      else if (talkStep === 2) { px(mid - 2, my, lc, 4, 1); px(mid - 1, my, '#441c20', 2, 2); }
      else { px(mid - 1, my, '#4a2024', 2, 2); px(mid - 2, my, lc, 1, 1); px(mid + 1, my, lc, 1, 1); }
    } else if (expr === 'battle') {
      // Serious fierce scowl / dark shout (ZERO bright white cartoon teeth!)
      if (isGrimCast && wide && talkStep % 2 === 1) {
        px(mid - 2, my, '#2e1416', 4, 2);
        px(mid - 3, my + 1, lc, 1, 1); px(mid + 2, my + 1, lc, 1, 1);
      } else {
        px(mid - 2, my, isGrimCast ? '#38191a' : lc, 4, 1);
        px(mid - 3, my + 1, lc, 1, 1); px(mid + 2, my + 1, lc, 1, 1);
      }
    } else if (expr === 'hurt') {
      // Serious clenched grimace (no open chibi mouth or bright white teeth)
      px(mid - 2, my, isGrimCast ? '#361818' : lc, 4, 1);
      px(mid - 3, my + 1, lc, 1, 1); px(mid + 2, my + 1, lc, 1, 1);
      px(mid - 1, my + 1, 'rgba(68, 30, 28, 0.55)', 2, 1);
    } else if (expr === 'soft') {
      px(mid - 2, my + 1, lc, 4, 1); px(mid - 3, my, lc, 1, 1); px(mid + 2, my, lc, 1, 1);
    } else {
      if (spec.mouthStyle === 'smile') { px(mid - 2, my + 1, lc, 4, 1); px(mid - 3, my, lc, 1, 1); px(mid + 2, my, lc, 1, 1); }
      else if (spec.mouthStyle === 'stern' || spec.mouthStyle === 'fierce') { px(mid - 2, my, lc, 4, 1); px(mid - 3, my + 1, lc, 1, 1); px(mid + 2, my + 1, lc, 1, 1); }
      else if (spec.mouthStyle === 'smirk') { px(mid - 2, my + 1, lc, 3, 1); px(mid + 1, my, lc, 2, 1); }
      else if (spec.mouthStyle === 'dainty' || spec.mouthStyle === 'small') {
        px(mid - 1, my, lc, 2, 1); px(mid - 2, my, 'rgba(176, 86, 90, 0.35)', 1, 1); px(mid + 1, my, 'rgba(176, 86, 90, 0.35)', 1, 1);
      } else px(mid - 2, my, lc, 4, 1);
    }
  }
}

// ------------------------------------------------------------------ 100% Smooth-Normal + 100% Japanese Cel-Shading Material (RigidBatch SkinnedMesh Ready!)
let sharedActorCelMat: THREE.ShaderMaterial | null = null;

export function createActorCelMaterial(): THREE.ShaderMaterial {
  const uEmissive = { value: new THREE.Color(0, 0, 0) };
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...ACTOR_ENV,
      uLightDir: ACTOR_CEL_LIGHT,
      uSceneTint: ACTOR_CEL_TINT,
      uSceneShadow: ACTOR_CEL_SHADOW,
      uEmissive,
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec3 aSmoothN;
      attribute float aSkin;
      attribute float aAo;
      varying vec3 vCelWorld;
      varying vec3 vColor;
      varying vec3 vWorldN;
      varying vec3 vViewDir;
      varying float vSkin;
      varying float vAo;
      void main() {
        vColor = color;
        vSkin = aSkin;
        vAo = aAo;
        vec3 objectNormal = aSmoothN;
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        vec3 transformed = position;
        #include <skinning_vertex>
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vCelWorld = wp.xyz;
        vec3 wn = mat3(modelMatrix) * objectNormal;
        vWorldN = dot(wn, wn) > 1e-6 ? normalize(wn) : vec3(0.0, 1.0, 0.0);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      ${CEL_ENV_GLSL}
      uniform vec3 uLightDir;
      uniform vec3 uSceneTint;
      uniform vec3 uSceneShadow;
      uniform vec3 uEmissive;
      varying vec3 vColor;
      varying vec3 vWorldN;
      varying vec3 vViewDir;
      varying float vSkin;
      varying float vAo;
      void main() {
        vec3 N = dot(vWorldN, vWorldN) > 1e-6 ? normalize(vWorldN) : vec3(0.0, 1.0, 0.0);
        vec3 V = normalize(vViewDir);
        vec3 L = normalize(uLightDir);
        float ndl = dot(N, L);
        float wrap = ndl * 0.5 + 0.5;
        float band1 = smoothstep(0.36, 0.52, wrap);
        float band2 = smoothstep(0.68, 0.84, wrap);
        float lit = mix(0.54, 0.90, band1) + 0.12 * band2;
        float shadowK = 1.0 - band1;
        vec3 skinShadow = vec3(0.90, 0.69, 0.67);
        vec3 hueShift = mix(vec3(1.0), mix(uSceneShadow, skinShadow, vSkin), shadowK * 0.52);
        float aoFactor = mix(vAo, mix(1.0, vAo, 0.25), vSkin);
        float skyBounce = (N.y * 0.5 + 0.5) * 0.07;
        float fres = pow(max(1.0 - max(dot(N, V), 0.0), 1e-4), 2.6);
        float rimMask = smoothstep(0.40, 0.74, fres) * smoothstep(-0.2, 0.55, ndl + 0.35);
        vec3 rimCol = mix(vec3(0.84, 0.90, 0.98), vec3(0.98, 0.92, 0.85), vSkin);
        vec3 base = vColor * hueShift * (lit * aoFactor + skyBounce);
        base += vColor * (0.04 * vSkin);
        base += rimCol * (rimMask * (0.16 + 0.06 * (1.0 - vSkin)));
        base *= uSceneTint;
        base = celEnvironment(base, vColor, N, ndl, dot(N, V), aoFactor, vSkin);
        base += uEmissive;
        gl_FragColor = vec4(base, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    vertexColors: true,
  });
  mat.userData.uEmissive = uEmissive;
  return mat;
}

function baseActorCelMat(): THREE.ShaderMaterial {
  if (!sharedActorCelMat) sharedActorCelMat = createActorCelMaterial();
  return sharedActorCelMat;
}

const ACTOR_CEL_ATLAS_VS = /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>
  attribute vec4 aUvPair;
  attribute vec4 aColorRect;
  varying vec3 vCelWorld;
  varying vec4 vUvPair;
  varying vec4 vColorRect;
  varying vec3 vBoneX;
  varying vec3 vBoneY;
  varying vec3 vBoneZ;
  varying vec3 vViewDir;
  void main() {
    vUvPair = aUvPair;
    vColorRect = aColorRect;
    vec3 objectNormal = normal;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    vec3 transformed = position;
    #include <skinning_vertex>
    vec4 wp = modelMatrix * vec4(transformed, 1.0);
    vCelWorld = wp.xyz;
    mat3 worldBasis = mat3(modelMatrix);
    #ifdef USE_SKINNING
      vBoneX = worldBasis * (skinMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz;
      vBoneY = worldBasis * (skinMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
      vBoneZ = worldBasis * (skinMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
    #else
      vBoneX = worldBasis[0];
      vBoneY = worldBasis[1];
      vBoneZ = worldBasis[2];
    #endif
    vViewDir = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ACTOR_CEL_ATLAS_FS = /* glsl */ `
  ${CEL_ENV_GLSL}
  uniform sampler2D uColorAtlas;
  uniform sampler2D uNormAoAtlas;
  uniform vec2 uColorInvSize;
  uniform vec3 uLightDir;
  uniform vec3 uSceneTint;
  uniform vec3 uSceneShadow;
  uniform vec3 uEmissive;
  varying vec4 vUvPair;
  varying vec4 vColorRect;
  varying vec3 vBoneX;
  varying vec3 vBoneY;
  varying vec3 vBoneZ;
  varying vec3 vViewDir;
  vec3 srgbToLinear(vec3 c) {
    vec3 lo = c / 12.92;
    vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
    return mix(lo, hi, step(vec3(0.04045), c));
  }
  void main() {
    vec2 cell = clamp(floor(vUvPair.xy), vec2(0.0), vColorRect.zw - 1.0);
    vec2 colUv = (vColorRect.xy + cell + 0.5) * uColorInvSize;
    vec4 colSample = texture2D(uColorAtlas, colUv);
    vec3 vColor = srgbToLinear(colSample.rgb);
    float vSkin = colSample.a;

    vec4 naSample = texture2D(uNormAoAtlas, vUvPair.zw);
    vec3 nObj = naSample.rgb * (255.0 / 127.0) - 1.0;
    float vAo = naSample.a;

    vec3 nWorld = vBoneX * nObj.x + vBoneY * nObj.y + vBoneZ * nObj.z;
    vec3 N = dot(nWorld, nWorld) > 1e-6 ? normalize(nWorld) : vec3(0.0, 1.0, 0.0);
    vec3 V = normalize(vViewDir);
    vec3 L = normalize(uLightDir);
    float ndl = dot(N, L);
    float wrap = ndl * 0.5 + 0.5;
    float band1 = smoothstep(0.36, 0.52, wrap);
    float band2 = smoothstep(0.68, 0.84, wrap);
    float lit = mix(0.54, 0.90, band1) + 0.12 * band2;
    float shadowK = 1.0 - band1;
    vec3 skinShadow = vec3(0.90, 0.69, 0.67);
    vec3 hueShift = mix(vec3(1.0), mix(uSceneShadow, skinShadow, vSkin), shadowK * 0.52);
    float aoFactor = mix(vAo, mix(1.0, vAo, 0.25), vSkin);
    float skyBounce = (N.y * 0.5 + 0.5) * 0.07;
    float fres = pow(max(1.0 - max(dot(N, V), 0.0), 1e-4), 2.6);
    float rimMask = smoothstep(0.40, 0.74, fres) * smoothstep(-0.2, 0.55, ndl + 0.35);
    vec3 rimCol = mix(vec3(0.84, 0.90, 0.98), vec3(0.98, 0.92, 0.85), vSkin);
    vec3 base = vColor * hueShift * (lit * aoFactor + skyBounce);
    base += vColor * (0.04 * vSkin);
    base += rimCol * (rimMask * (0.16 + 0.06 * (1.0 - vSkin)));
    base *= uSceneTint;
    base = celEnvironment(base, vColor, N, ndl, dot(N, V), aoFactor, vSkin);
    base += uEmissive;
    gl_FragColor = vec4(base, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Atlas-backed smooth-cel material (Route A): samples pixel-crisp voxel albedo+skin from a NearestFilter RGBA8 atlas
 * and bilinear-interpolated per-corner smooth normals + AO from a LinearFilter RGBA8 atlas.
 * Overrides clone() so per-actor cloning (Actor.finish / fade.ts) shares the template atlases with zero GPU texture duplication.
 */
export function createActorCelAtlasMaterial(
  colorAtlas: THREE.DataTexture,
  normAoAtlas: THREE.DataTexture,
  colorInvSize: THREE.Vector2 = new THREE.Vector2(1 / colorAtlas.image.width, 1 / colorAtlas.image.height),
): THREE.ShaderMaterial {
  const uEmissive = { value: new THREE.Color(0, 0, 0) };
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...ACTOR_ENV,
      uColorAtlas: { value: colorAtlas },
      uNormAoAtlas: { value: normAoAtlas },
      uColorInvSize: { value: colorInvSize },
      uLightDir: ACTOR_CEL_LIGHT,
      uSceneTint: ACTOR_CEL_TINT,
      uSceneShadow: ACTOR_CEL_SHADOW,
      uEmissive,
    },
    vertexShader: ACTOR_CEL_ATLAS_VS,
    fragmentShader: ACTOR_CEL_ATLAS_FS,
  });
  mat.userData.uEmissive = uEmissive;
  mat.customProgramCacheKey = () => 'actorCelAtlas';
  mat.clone = function () {
    const c = createActorCelAtlasMaterial(colorAtlas, normAoAtlas, colorInvSize);
    c.transparent = this.transparent;
    c.opacity = this.opacity;
    c.depthWrite = this.depthWrite;
    c.depthTest = this.depthTest;
    c.side = this.side;
    c.visible = this.visible;
    (c.uniforms.uEmissive.value as THREE.Color).copy(this.uniforms.uEmissive.value as THREE.Color);
    return c;
  };
  return mat;
}

class BytePool {
  buf: Uint8Array;
  len = 0;
  constructor(initial = 16384) { this.buf = new Uint8Array(initial); }
  alloc(bytes: number): number {
    const off = this.len;
    const need = off + bytes;
    if (need > this.buf.length) {
      let cap = this.buf.length;
      while (cap < need) cap <<= 1;
      const next = new Uint8Array(cap);
      next.set(this.buf.subarray(0, off));
      this.buf = next;
    }
    this.len = need;
    return off;
  }
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

function packRectsPOT(widths: Int32Array, heights: Int32Array, count: number) {
  let totalArea = 0, maxW = 1;
  const order = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    order[i] = i;
    totalArea += widths[i] * heights[i];
    if (widths[i] > maxW) maxW = widths[i];
  }
  order.sort((a, b) => (heights[b] - heights[a]) || (widths[b] - widths[a]));

  const minW = Math.max(16, nextPow2(maxW));
  const idealW = Math.max(minW, nextPow2(Math.ceil(Math.sqrt(totalArea * 1.08))));
  const candidates: number[] = [];
  if ((idealW >> 1) >= minW) candidates.push(idealW >> 1);
  candidates.push(idealW);
  if ((idealW << 1) <= 2048) candidates.push(idealW << 1);

  const tryPack = (W: number) => {
    const px = new Int32Array(count);
    const py = new Int32Array(count);
    const shelfY: number[] = [];
    const shelfX: number[] = [];
    const avail: number[] = [];
    let totalH = 0;
    for (let oi = 0; oi < count; oi++) {
      const idx = order[oi];
      const rw = widths[idx], rh = heights[idx];
      let placed = false;
      const scanLo = Math.max(0, avail.length - 32);
      for (let ai = avail.length - 1; ai >= scanLo; ai--) {
        const s = avail[ai];
        if (W - shelfX[s] >= rw) {
          px[idx] = shelfX[s];
          py[idx] = shelfY[s];
          shelfX[s] += rw;
          if (shelfX[s] >= W) avail.splice(ai, 1);
          placed = true;
          break;
        }
      }
      if (!placed) {
        const s = shelfY.length;
        shelfY.push(totalH);
        shelfX.push(rw);
        px[idx] = 0;
        py[idx] = totalH;
        totalH += rh;
        if (rw < W) avail.push(s);
      }
    }
    const H = Math.max(16, nextPow2(totalH));
    return { width: W, height: H, x: px, y: py };
  };

  let best = tryPack(candidates[0]);
  for (let i = 1; i < candidates.length; i++) {
    const cur = tryPack(candidates[i]);
    const bestArea = best.width * best.height;
    const curArea = cur.width * cur.height;
    if (curArea < bestArea || (curArea === bestArea && Math.max(cur.width, cur.height) < Math.max(best.width, best.height))) {
      best = cur;
    }
  }
  return best;
}

function makeAtlasTexture(data: Uint8Array, width: number, height: number, linear: boolean): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
  tex.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const DIRS: Array<[number, number, number]> = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const FACE_VERTS: number[][][] = [
  [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]],
  [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]],
  [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
];
const TAN_UV: Array<[[number, number, number], [number, number, number]]> = [
  [[0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, -1]], [[1, 0, 0], [0, 0, -1]],
  [[1, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]],
];
const CORNER_S: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const AO_VALS = [1.0, 0.88, 0.76, 0.64];
const FACE_STEP_U: Array<[number, number, number]> = [[0, 1, 0], [0, 1, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0], [-1, 0, 0]];
const FACE_STEP_V: Array<[number, number, number]> = [[0, 0, 1], [0, 0, -1], [0, 0, -1], [0, 0, 1], [0, 1, 0], [0, 1, 0]];

interface SmoothSealBox {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  c: number;
  part: string;
}

const SEAL_DOWN_JOINTS = new Set(['foreL', 'foreR', 'handL', 'handR', 'shinL', 'shinR', 'footL', 'footR', 'legL', 'legR']);
const SEAL_UP_JOINTS = new Set(['spine', 'chest', 'neck', 'head']);
const SEAL_SIDE_JOINTS = new Set(['armL', 'armR']);

/**
 * Automatic recessed ball-and-socket joint seals for 3.5 cm smooth-cel humanoids (build-time only; never mutates vc.cells).
 * Each seal sits strictly inside voxels already occupied by the neighboring bone and is inset by 14% on cross-section axes,
 * making it 100% invisible at rest (zero z-fighting, zero silhouette bloat) while keeping neck↔head, chest↔neck, torso,
 * shoulders, elbows, and knees completely seamless even under 45°–65° combat bends!
 */
function computeSmoothJointSeals(
  vc: VoxChar,
  byPart: Map<string, Array<{ x: number; y: number; z: number; c: number; g: number }>>,
): Map<string, SmoothSealBox[]> {
  const out = new Map<string, SmoothSealBox[]>();
  if (vc.bonesAbs.size < 4 || vc.s > 0.06) return out;
  const parentWithCells = (name: string): string | null => {
    let cur = vc.bonesAbs.get(name)?.parent ?? null;
    while (cur && cur !== 'root') {
      if (byPart.get(cur)?.length) return cur;
      cur = vc.bonesAbs.get(cur)?.parent ?? null;
    }
    return null;
  };
  const modeColor = (list: Array<{ c: number }>) => {
    const counts = new Map<number, number>();
    let best = list[0].c, bestN = 0;
    for (const item of list) {
      const n = (counts.get(item.c) ?? 0) + 1;
      counts.set(item.c, n);
      if (n > bestN) { bestN = n; best = item.c; }
    }
    return best;
  };
  const push = (box: SmoothSealBox) => {
    let arr = out.get(box.part);
    if (!arr) { arr = []; out.set(box.part, arr); }
    arr.push(box);
  };
  const INSET = 0.14;
  const TIP_INSET = 0.05;

  for (const [part, list] of byPart) {
    if (!list.length) continue;
    const isDown = SEAL_DOWN_JOINTS.has(part);
    const isUp = SEAL_UP_JOINTS.has(part);
    const isSide = SEAL_SIDE_JOINTS.has(part);
    if (!isDown && !isUp && !isSide) continue;
    const par = parentWithCells(part);
    if (!par) continue;
    const bp = vc.bonesAbs.get(part)?.p;
    if (!bp) continue;

    if (isDown) {
      // Find seam layer nearest bp.y where `part` meets `par` above
      let bestY = NaN, bestValid: typeof list = [];
      const py = Math.round(bp.y);
      for (let y = py - 3; y <= py + 2; y++) {
        const vld = list.filter(c => c.y === y && Math.abs(c.x + 0.5 - bp.x) <= 5.5 && Math.abs(c.z + 0.5 - bp.z) <= 5.5 && vc.get(c.x, y + 1, c.z)?.part === par);
        if (vld.length > bestValid.length) { bestValid = vld; bestY = y; }
      }
      if (!bestValid.length) continue;
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const c of bestValid) { if (c.x < x0) x0 = c.x; if (c.x > x1) x1 = c.x; if (c.z < z0) z0 = c.z; if (c.z > z1) z1 = c.z; }
      let maxD = 1;
      let ok2 = true;
      for (let x = x0; x <= x1 && ok2; x++) for (let z = z0; z <= z1 && ok2; z++) {
        if (vc.get(x, bestY + 2, z)?.part !== par) ok2 = false;
      }
      if (ok2) maxD = 2;
      const ix = Math.min(INSET, (x1 - x0 + 1) * 0.22);
      const iz = Math.min(INSET, (z1 - z0 + 1) * 0.22);
      push({ x0: x0 + ix, y0: bestY + 1 - TIP_INSET, z0: z0 + iz, x1: x1 + 1 - ix, y1: bestY + 1 + maxD - TIP_INSET, z1: z1 + 1 - iz, c: modeColor(bestValid), part });
    } else if (isUp) {
      // Anchor near bp.y (immune to hanging hair/beards dipping below head pivot!)
      let bestY = NaN, bestValid: typeof list = [];
      const py = Math.round(bp.y);
      const rad = part === 'head' || part === 'neck' ? 4.5 : 6.5;
      for (let y = py - 2; y <= py + 2; y++) {
        const vld = list.filter(c => c.y === y && Math.abs(c.x + 0.5 - bp.x) <= rad && Math.abs(c.z + 0.5 - bp.z) <= rad && vc.get(c.x, y - 1, c.z)?.part === par);
        if (vld.length > bestValid.length) { bestValid = vld; bestY = y; }
      }
      if (!bestValid.length) continue;
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const c of bestValid) { if (c.x < x0) x0 = c.x; if (c.x > x1) x1 = c.x; if (c.z < z0) z0 = c.z; if (c.z > z1) z1 = c.z; }
      const ix = Math.min(INSET, (x1 - x0 + 1) * 0.22);
      const iz = Math.min(INSET, (z1 - z0 + 1) * 0.22);
      const parRim = bestValid.map(c => vc.get(c.x, bestY - 1, c.z)!);

      if (part === 'neck') {
        // Embed neck 2 cells DOWN into chest (rotates with neck so even -56° crouch pitch NEVER opens a throat/nape crack!)
        let maxDown = 1;
        let ok2 = true;
        for (let x = x0; x <= x1 && ok2; x++) for (let z = z0; z <= z1 && ok2; z++) {
          const below2 = vc.get(x, bestY - 2, z);
          if (!below2 || (below2.part !== par && below2.part !== 'spine')) ok2 = false;
        }
        if (ok2) maxDown = 2;
        push({ x0: x0 + ix, y0: bestY - maxDown + TIP_INSET, z0: z0 + iz, x1: x1 + 1 - ix, y1: bestY + TIP_INSET, z1: z1 + 1 - iz, c: modeColor(bestValid), part: 'neck' });
      } else {
        // Ball-and-socket column on `par` extending 1–2 cells UP into `part` (keeps head/chest Box3 untouched!)
        let maxUp = 1;
        let ok2 = true;
        for (let x = x0; x <= x1 && ok2; x++) for (let z = z0; z <= z1 && ok2; z++) {
          if (vc.get(x, bestY + 1, z)?.part !== part) ok2 = false;
        }
        if (ok2) maxUp = 2;
        const sealCol = part === 'head' ? modeColor(parRim) : modeColor(parRim);
        push({ x0: x0 + ix, y0: bestY - TIP_INSET, z0: z0 + iz, x1: x1 + 1 - ix, y1: bestY + maxUp - TIP_INSET, z1: z1 + 1 - iz, c: sealCol, part: par });
      }
    } else if (isSide) {
      const inward = part === 'armL' ? -1 : 1;
      let yMax = -1e9;
      for (const c of list) if (c.y > yMax) yMax = c.y;
      const upper = list.filter(c => c.y >= Math.floor(bp.y) - 4 && c.y <= yMax && Math.abs(c.z + 0.5 - bp.z) <= 4.5);
      if (!upper.length) continue;
      let xInner = inward < 0 ? 1e9 : -1e9;
      for (const c of upper) if (inward < 0 ? c.x < xInner : c.x > xInner) xInner = c.x;
      const rim = upper.filter(c => c.x === xInner && vc.get(xInner + inward, c.y, c.z)?.part === par);
      if (!rim.length) continue;
      let y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const c of rim) { if (c.y < y0) y0 = c.y; if (c.y > y1) y1 = c.y; if (c.z < z0) z0 = c.z; if (c.z > z1) z1 = c.z; }
      let maxD = 1;
      for (const d of [2, 3]) {
        let ok = true;
        for (let y = y0; y <= y1 && ok; y++) for (let z = z0; z <= z1 && ok; z++) {
          if (vc.get(xInner + inward * d, y, z)?.part !== par) ok = false;
        }
        if (ok) maxD = d;
        else break;
      }
      const iy = Math.min(INSET, (y1 - y0 + 1) * 0.22);
      const iz = Math.min(INSET, (z1 - z0 + 1) * 0.22);
      const xA = inward < 0 ? xInner - maxD + TIP_INSET : xInner + 1 - TIP_INSET;
      const xB = inward < 0 ? xInner + TIP_INSET : xInner + 1 + maxD - TIP_INSET;
      push({ x0: xA, y0: y0 + iy, z0: z0 + iz, x1: xB, y1: y1 + 1 - iy, z1: z1 + 1 - iz, c: modeColor(rim), part });
    }
  }
  return out;
}

/**
 * Build a live-game humanoid rig with 0% corner deformation, 100% smooth averaged vertex normals,
 * 100% Japanese cel shading (1 shared RigidBatch-ready material + glowMat for emissive cells),
 * lossless coplanar flat-quad merging, zero string allocations, and 16ms frame-slicing support!
 */
export function buildSmoothCelRig(
  vc: VoxChar,
  faceSpec: CharFaceSpec | null,
  o: { glow?: number } = {},
) {
  return finishBuild(buildSmoothCelRigSteps(vc, faceSpec, o));
}

export function* buildSmoothCelRigSteps(
  vc: VoxChar,
  faceSpec: CharFaceSpec | null,
  o: { glow?: number } = {},
) {
  const s = vc.s;
  const bones: Record<string, Bone> = {};
  for (const [name, b] of vc.bonesAbs) {
    const o3 = new THREE.Object3D() as Bone;
    o3.name = name;
    const par = b.parent ? vc.bonesAbs.get(b.parent)!.p : new THREE.Vector3();
    o3.position.copy(b.p).sub(par).multiplyScalar(s);
    bones[name] = o3;
  }
  for (const [name, b] of vc.bonesAbs) if (b.parent) bones[b.parent].add(bones[name]);

  let gx0 = 1e9, gx1 = -1e9, gy0 = 1e9, gy1 = -1e9, gz0 = 1e9, gz1 = -1e9;
  const byPart = new Map<string, Array<{ x: number; y: number; z: number; c: number; g: number }>>();
  const partIds = new Map<string, number>();
  for (const c of vc.cells.values()) {
    if (c.x < gx0) gx0 = c.x; if (c.x > gx1) gx1 = c.x;
    if (c.y < gy0) gy0 = c.y; if (c.y > gy1) gy1 = c.y;
    if (c.z < gz0) gz0 = c.z; if (c.z > gz1) gz1 = c.z;
    let arr = byPart.get(c.part);
    if (!arr) { arr = []; byPart.set(c.part, arr); partIds.set(c.part, partIds.size + 1); }
    arr.push({ x: c.x, y: c.y, z: c.z, c: c.c, g: c.g });
  }

  const pad = 2;
  const ox = gx0 - pad, oy = gy0 - pad, oz = gz0 - pad;
  const nx = gx1 >= gx0 ? gx1 - gx0 + 2 + pad * 2 : 1;
  const ny = gy1 >= gy0 ? gy1 - gy0 + 2 + pad * 2 : 1;
  const nz = gz1 >= gz0 ? gz1 - gz0 + 2 + pad * 2 : 1;
  const sX = ny * nz;
  const gridVol = nx * ny * nz;
  const occGrid = new Uint8Array(gridVol);
  for (const [part, list] of byPart) {
    const pid = partIds.get(part)!;
    for (const c of list) {
      occGrid[(c.x - ox) * sX + (c.y - oy) * nz + (c.z - oz)] = pid;
    }
  }
  const occ = (x: number, y: number, z: number) => occGrid[(x - ox) * sX + (y - oy) * nz + (z - oz)] !== 0;
  const normBuf = new Float32Array(gridVol * 3);
  const normMark = new Int32Array(gridVol);
  let markTag = 0;

  const tmpCol = new THREE.Color();
  const meshes: THREE.Mesh[] = [];
  const useAtlas = OPT.atlasActors;
  const compact = OPT.actorScratch, atlasOnly = compact && useAtlas;
  const matSolidLegacy = useAtlas ? null : baseActorCelMat();
  const matGlow = glowMat(o.glow ?? 1.35);
  let headNormCopy: Float32Array | null = null;
  let headMarkCopy: Int32Array | null = null;
  let headTag = 0;

  interface AtlasRect {
    w: number;
    h: number;
    v0x: number; v0y: number; v0z: number;
    ux: number; uy: number; uz: number;
    vx: number; vy: number; vz: number;
    nx: number; ny: number; nz: number;
    colOff: number;
    normOff: number;
  }
  const partAtlasEntries: Array<{ part: string; bp: THREE.Vector3; rectIndices: number[] }> = [];
  const allRects: AtlasRect[] = [];
  const colPool = useAtlas ? new BytePool(32768) : null;
  const normPool = useAtlas ? new BytePool(65536) : null;
  let aoSumScratch = new Float32Array(256);
  let aoCntScratch = new Uint8Array(256);

  const sealsByPart = computeSmoothJointSeals(vc, byPart);

  let stepBudget = 0;
  for (const [part, list] of byPart) {
    const bp = vc.bonesAbs.get(part)!.p;
    const pid = partIds.get(part)!;
    const tag = ++markTag;
    const touched: number[] = [];

    interface Quad {
      cx: number; cy: number; cz: number; d: number;
      vIdx: [number, number, number, number] | null;
      verts: Array<[number, number, number]>;
      n: [number, number, number];
      col: [number, number, number];
      cHex: number;
      skin: number;
      aos: [number, number, number, number];
      glow: boolean;
    }
    const quads: Quad[] = [];

    for (const c of list) {
      if ((++stepBudget & 511) === 0) yield;
      tmpCol.setHex(c.c);
      const col: [number, number, number] = [tmpCol.r, tmpCol.g, tmpCol.b];
      const skin = (isWarmSkin(c.c) || isPaleOrFrostSkin(c.c)) ? 1.0 : 0.0;
      const isGlow = c.g > 0;
      for (let d = 0; d < 6; d++) {
        const [dx, dy, dz] = DIRS[d];
        if (occGrid[(c.x + dx - ox) * sX + (c.y + dy - oy) * nz + (c.z + dz - oz)] === pid) continue;
        const fv = FACE_VERTS[d];
        const [tu, tv] = TAN_UV[d];
        const verts: Array<[number, number, number]> = [];
        // Atlas rectangles use only the first corner. The other corners still
        // contribute to smooth normals and AO, but need no retained coordinates.
        const vIdx: Quad['vIdx'] = atlasOnly ? null : [0, 0, 0, 0];
        const aos: [number, number, number, number] = [1, 1, 1, 1];
        for (let i = 0; i < 4; i++) {
          const vx = c.x + fv[i][0], vy = c.y + fv[i][1], vz = c.z + fv[i][2];
          if (!atlasOnly || !i) verts.push([vx, vy, vz]);
          const vi = (vx - ox) * sX + (vy - oy) * nz + (vz - oz);
          if (vIdx) vIdx[i] = vi;
          const vi3 = vi * 3;
          if (normMark[vi] !== tag) {
            normMark[vi] = tag;
            normBuf[vi3] = dx; normBuf[vi3 + 1] = dy; normBuf[vi3 + 2] = dz;
            touched.push(vi);
          } else {
            normBuf[vi3] += dx; normBuf[vi3 + 1] += dy; normBuf[vi3 + 2] += dz;
          }
          const [su, sv] = CORNER_S[i];
          const nx0 = c.x + dx, ny0 = c.y + dy, nz0 = c.z + dz;
          const s1 = occ(nx0 + tu[0] * su, ny0 + tu[1] * su, nz0 + tu[2] * su) ? 1 : 0;
          const s2 = occ(nx0 + tv[0] * sv, ny0 + tv[1] * sv, nz0 + tv[2] * sv) ? 1 : 0;
          const cr = s1 && s2 ? 1 : (occ(nx0 + tu[0] * su + tv[0] * sv, ny0 + tu[1] * su + tv[1] * sv, nz0 + tu[2] * su + tv[2] * sv) ? 1 : 0);
          aos[i] = AO_VALS[s1 + s2 + cr];
        }
        quads.push({ cx: c.x, cy: c.y, cz: c.z, d, vIdx, verts, n: DIRS[d], col, cHex: c.c, skin, aos, glow: isGlow });
      }
    }
    if (!quads.length) continue;

    for (let i = 0; i < touched.length; i++) {
      const vi3 = touched[i] * 3;
      const len = Math.hypot(normBuf[vi3], normBuf[vi3 + 1], normBuf[vi3 + 2]) || 1;
      normBuf[vi3] /= len; normBuf[vi3 + 1] /= len; normBuf[vi3 + 2] /= len;
    }
    if (part === 'head' && faceSpec) {
      // Later parts reuse the normal grid. The face only samples its front plane,
      // including the far row and column of corners, never the full character volume.
      if (compact) {
        const { x0, x1, y0, y1, zFace } = faceSpec;
        const count = (x1 - x0 + 1) * (y1 - y0 + 1);
        headNormCopy = new Float32Array(count * 3);
        headMarkCopy = new Int32Array(count);
        let out = 0;
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++, out++) {
          const vi = (x - ox) * sX + (y - oy) * nz + (zFace - oz);
          headMarkCopy[out] = normMark[vi];
          for (let k = 0; k < 3; k++) headNormCopy[out * 3 + k] = normBuf[vi * 3 + k];
        }
      } else {
        headNormCopy = new Float32Array(normBuf);
        headMarkCopy = new Int32Array(normMark);
      }
      headTag = tag;
    }

    const qCount = quads.length;
    const visited = new Uint8Array(qCount);
    const qStrideD = gridVol;

    if (useAtlas) {
      // Route A: canonical 2D greedy merge of ALL coplanar exposed non-glow cells per (part, dir, slice),
      // baking per-cell albedo+skin and per-corner smoothN+AO into compact per-template RGBA8 atlases.
      // Moving-joint inter-bone seam faces are intentionally preserved so animation tuning never exposes holes.
      const solidMap = new Map<number, number>();
      const solidSlices = new Map<number, number[]>();
      const glowMap = new Map<number, number>();
      const glowSlices = new Map<number, number[]>();
      for (let qi = 0; qi < qCount; qi++) {
        const q = quads[qi];
        const ci = (q.cx - ox) * sX + (q.cy - oy) * nz + (q.cz - oz);
        const [dx, dy, dz] = q.n;
        const slCoord = q.cx * dx + q.cy * dy + q.cz * dz;
        const sk = q.d * 4096 + (slCoord + 2048);
        if (q.glow) {
          glowMap.set(q.d * qStrideD + ci, qi);
          let arr = glowSlices.get(sk);
          if (!arr) { arr = []; glowSlices.set(sk, arr); }
          arr.push(qi);
        } else {
          solidMap.set(q.d * qStrideD + ci, qi);
          let arr = solidSlices.get(sk);
          if (!arr) { arr = []; solidSlices.set(sk, arr); }
          arr.push(qi);
        }
      }

      const rectIndices: number[] = [];
      for (const sliceQis of solidSlices.values()) {
        const d0 = quads[sliceQis[0]].d;
        const [ux, uy, uz] = FACE_STEP_U[d0];
        const [vxS, vyS, vzS] = FACE_STEP_V[d0];
        const dBase = d0 * qStrideD;
        if (sliceQis.length > 1) {
          sliceQis.sort((a, b) => {
            const qa = quads[a], qb = quads[b];
            const va = qa.cx * vxS + qa.cy * vyS + qa.cz * vzS;
            const vb = qb.cx * vxS + qb.cy * vyS + qb.cz * vzS;
            if (va !== vb) return va - vb;
            return (qa.cx * ux + qa.cy * uy + qa.cz * uz) - (qb.cx * ux + qb.cy * uy + qb.cz * uz);
          });
        }
        for (let si = 0; si < sliceQis.length; si++) {
          const qi = sliceQis[si];
          if (visited[qi]) continue;
          const q = quads[qi];
          let w = 1, h = 1;
          while (true) {
            const nci = (q.cx + ux * w - ox) * sX + (q.cy + uy * w - oy) * nz + (q.cz + uz * w - oz);
            const nqi = solidMap.get(dBase + nci);
            if (nqi === undefined || visited[nqi]) break;
            w++;
          }
          growAtlasH: while (true) {
            for (let ix = 0; ix < w; ix++) {
              const nci = (q.cx + ux * ix + vxS * h - ox) * sX + (q.cy + uy * ix + vyS * h - oy) * nz + (q.cz + uz * ix + vzS * h - oz);
              const nqi = solidMap.get(dBase + nci);
              if (nqi === undefined || visited[nqi]) break growAtlasH;
            }
            h++;
          }

          const nw = w + 1, nh = h + 1, nCount = nw * nh;
          if (aoSumScratch.length < nCount) {
            let cap = aoSumScratch.length;
            while (cap < nCount) cap <<= 1;
            aoSumScratch = new Float32Array(cap);
            aoCntScratch = new Uint8Array(cap);
          }
          aoSumScratch.fill(0, 0, nCount);
          aoCntScratch.fill(0, 0, nCount);

          const colOff = colPool!.alloc(w * h * 4);
          const colBuf = colPool!.buf;
          for (let iy = 0; iy < h; iy++) {
            for (let ix = 0; ix < w; ix++) {
              const nci = (q.cx + ux * ix + vxS * iy - ox) * sX + (q.cy + uy * ix + vyS * iy - oy) * nz + (q.cz + uz * ix + vzS * iy - oz);
              const nqi = solidMap.get(dBase + nci)!;
              visited[nqi] = 1;
              const cq = quads[nqi];
              const p = colOff + (iy * w + ix) * 4;
              colBuf[p] = (cq.cHex >> 16) & 255;
              colBuf[p + 1] = (cq.cHex >> 8) & 255;
              colBuf[p + 2] = cq.cHex & 255;
              colBuf[p + 3] = cq.skin > 0.5 ? 255 : 0;

              const k0 = iy * nw + ix;
              const k1 = k0 + 1;
              const k2 = k0 + nw + 1;
              const k3 = k0 + nw;
              aoSumScratch[k0] += cq.aos[0]; aoCntScratch[k0]++;
              aoSumScratch[k1] += cq.aos[1]; aoCntScratch[k1]++;
              aoSumScratch[k2] += cq.aos[2]; aoCntScratch[k2]++;
              aoSumScratch[k3] += cq.aos[3]; aoCntScratch[k3]++;
            }
          }

          const normOff = normPool!.alloc(nCount * 4);
          const normBytes = normPool!.buf;
          const v0x = q.verts[0][0], v0y = q.verts[0][1], v0z = q.verts[0][2];
          for (let iy = 0; iy <= h; iy++) {
            for (let ix = 0; ix <= w; ix++) {
              const vx = v0x + ux * ix + vxS * iy;
              const vy = v0y + uy * ix + vyS * iy;
              const vz = v0z + uz * ix + vzS * iy;
              const vi3 = ((vx - ox) * sX + (vy - oy) * nz + (vz - oz)) * 3;
              const k = iy * nw + ix;
              const p = normOff + k * 4;
              let snx = normBuf[vi3], sny = normBuf[vi3 + 1], snz = normBuf[vi3 + 2];
              if (snx * snx + sny * sny + snz * snz < 1e-6) {
                snx = q.n[0]; sny = q.n[1]; snz = q.n[2];
              }
              let r = Math.round(snx * 127 + 127);
              let g = Math.round(sny * 127 + 127);
              let b = Math.round(snz * 127 + 127);
              if (r < 0) r = 0; else if (r > 254) r = 254;
              if (g < 0) g = 0; else if (g > 254) g = 254;
              if (b < 0) b = 0; else if (b > 254) b = 254;
              const ao = aoCntScratch[k] > 0 ? aoSumScratch[k] / aoCntScratch[k] : 1.0;
              let a = Math.round(ao * 255);
              if (a < 0) a = 0; else if (a > 255) a = 255;
              normBytes[p] = r;
              normBytes[p + 1] = g;
              normBytes[p + 2] = b;
              normBytes[p + 3] = a;
            }
          }

          const rIdx = allRects.length;
          allRects.push({
            w, h,
            v0x, v0y, v0z,
            ux, uy, uz,
            vx: vxS, vy: vyS, vz: vzS,
            nx: q.n[0], ny: q.n[1], nz: q.n[2],
            colOff, normOff,
          });
          rectIndices.push(rIdx);
        }
      }
      const partSeals = sealsByPart.get(part);
      if (partSeals) {
        for (const sb of partSeals) {
          const sx = sb.x1 - sb.x0, sy = sb.y1 - sb.y0, sz = sb.z1 - sb.z0;
          if (sx <= 0.05 || sy <= 0.05 || sz <= 0.05) continue;
          const isSk = (isWarmSkin(sb.c) || isPaleOrFrostSkin(sb.c)) ? 255 : 0;
          const cr = (sb.c >> 16) & 255, cg = (sb.c >> 8) & 255, cb = sb.c & 255;
          const faces: Array<[number, number, number, number, number, number, number, number, number, number, number, number]> = [
            [sb.x1, sb.y0, sb.z0, 0, sy, 0, 0, 0, sz, 1, 0, 0],
            [sb.x0, sb.y0, sb.z1, 0, sy, 0, 0, 0, -sz, -1, 0, 0],
            [sb.x0, sb.y1, sb.z1, sx, 0, 0, 0, 0, -sz, 0, 1, 0],
            [sb.x0, sb.y0, sb.z0, sx, 0, 0, 0, 0, sz, 0, -1, 0],
            [sb.x0, sb.y0, sb.z1, sx, 0, 0, 0, sy, 0, 0, 0, 1],
            [sb.x1, sb.y0, sb.z0, -sx, 0, 0, 0, sy, 0, 0, 0, -1],
          ];
          for (const [v0x, v0y, v0z, ux, uy, uz, vx, vy, vz, nx2, ny2, nz2] of faces) {
            const colOff = colPool!.alloc(4);
            const colBuf = colPool!.buf;
            colBuf[colOff] = cr; colBuf[colOff + 1] = cg; colBuf[colOff + 2] = cb; colBuf[colOff + 3] = isSk;
            const normOff = normPool!.alloc(16);
            const nb = normPool!.buf;
            const nr = Math.max(0, Math.min(254, Math.round(nx2 * 127 + 127)));
            const ng = Math.max(0, Math.min(254, Math.round(ny2 * 127 + 127)));
            const nbl = Math.max(0, Math.min(254, Math.round(nz2 * 127 + 127)));
            for (let k = 0; k < 16; k += 4) { nb[normOff + k] = nr; nb[normOff + k + 1] = ng; nb[normOff + k + 2] = nbl; nb[normOff + k + 3] = 224; }
            const rIdx = allRects.length;
            allRects.push({ w: 1, h: 1, v0x, v0y, v0z, ux, uy, uz, vx, vy, vz, nx: nx2, ny: ny2, nz: nz2, colOff, normOff });
            rectIndices.push(rIdx);
          }
        }
      }
      if (rectIndices.length) partAtlasEntries.push({ part, bp, rectIndices });

      const GP: number[] = [], GN: number[] = [], GC: number[] = [], GI: number[] = [];
      for (const sliceQis of glowSlices.values()) {
        const d0 = quads[sliceQis[0]].d;
        const [ux, uy, uz] = FACE_STEP_U[d0];
        const [vxS, vyS, vzS] = FACE_STEP_V[d0];
        const dBase = d0 * qStrideD;
        if (sliceQis.length > 1) {
          sliceQis.sort((a, b) => {
            const qa = quads[a], qb = quads[b];
            const va = qa.cx * vxS + qa.cy * vyS + qa.cz * vzS;
            const vb = qb.cx * vxS + qb.cy * vyS + qb.cz * vzS;
            if (va !== vb) return va - vb;
            return (qa.cx * ux + qa.cy * uy + qa.cz * uz) - (qb.cx * ux + qb.cy * uy + qb.cz * uz);
          });
        }
        for (let si = 0; si < sliceQis.length; si++) {
          const qi = sliceQis[si];
          if (visited[qi]) continue;
          const q = quads[qi];
          const cHex = q.cHex;
          let w = 1, h = 1;
          while (true) {
            const nci = (q.cx + ux * w - ox) * sX + (q.cy + uy * w - oy) * nz + (q.cz + uz * w - oz);
            const nqi = glowMap.get(dBase + nci);
            if (nqi === undefined || visited[nqi] || quads[nqi].cHex !== cHex) break;
            w++;
          }
          growGlowH: while (true) {
            for (let ix = 0; ix < w; ix++) {
              const nci = (q.cx + ux * ix + vxS * h - ox) * sX + (q.cy + uy * ix + vyS * h - oy) * nz + (q.cz + uz * ix + vzS * h - oz);
              const nqi = glowMap.get(dBase + nci);
              if (nqi === undefined || visited[nqi] || quads[nqi].cHex !== cHex) break growGlowH;
            }
            h++;
          }
          for (let iy = 0; iy < h; iy++) {
            for (let ix = 0; ix < w; ix++) {
              const nci = (q.cx + ux * ix + vxS * iy - ox) * sX + (q.cy + uy * ix + vyS * iy - oy) * nz + (q.cz + uz * ix + vzS * iy - oz);
              visited[glowMap.get(dBase + nci)!] = 1;
            }
          }
          const v0 = q.verts[0];
          const mVerts: Array<[number, number, number]> = [
            v0,
            [v0[0] + ux * w, v0[1] + uy * w, v0[2] + uz * w],
            [v0[0] + ux * w + vxS * h, v0[1] + uy * w + vyS * h, v0[2] + uz * w + vzS * h],
            [v0[0] + vxS * h, v0[1] + vyS * h, v0[2] + vzS * h],
          ];
          const base = GP.length / 3;
          for (let i = 0; i < 4; i++) {
            GP.push((mVerts[i][0] - bp.x) * s, (mVerts[i][1] - bp.y) * s, (mVerts[i][2] - bp.z) * s);
            GN.push(q.n[0], q.n[1], q.n[2]);
            GC.push(q.col[0], q.col[1], q.col[2]);
          }
          GI.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
      if (GI.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(GP, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(GN, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(GC, 3));
        geo.setIndex(GI);
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, matGlow);
        mesh.name = part + '_glow';
        bones[part].add(mesh);
        meshes.push(mesh);
      }
      yield;
      continue;
    }

    // Legacy path (OPT.atlasActors === false): lossless coplanar flat-quad merge with per-vertex attributes.
    const flatMap = new Map<number, number>(); // cell+dir index -> quad index
    const isFlat = new Uint8Array(qCount);
    for (let qi = 0; qi < qCount; qi++) {
      const q = quads[qi];
      if (q.glow) continue;
      const a0 = q.aos[0];
      if (q.aos[1] !== a0 || q.aos[2] !== a0 || q.aos[3] !== a0) continue;
      const [dx, dy, dz] = q.n;
      let flatN = true;
      for (let i = 0; i < 4; i++) {
        const vi3 = q.vIdx![i] * 3;
        if (Math.abs(normBuf[vi3] - dx) > 1e-4 || Math.abs(normBuf[vi3 + 1] - dy) > 1e-4 || Math.abs(normBuf[vi3 + 2] - dz) > 1e-4) {
          flatN = false;
          break;
        }
      }
      if (!flatN) continue;
      isFlat[qi] = 1;
      const ci = (q.cx - ox) * sX + (q.cy - oy) * nz + (q.cz - oz);
      flatMap.set(q.d * qStrideD + ci, qi);
    }

    const P: number[] = [], N: number[] = [], C: number[] = [], SN: number[] = [], SK: number[] = [], AO: number[] = [], I: number[] = [];
    const GP: number[] = [], GN: number[] = [], GC: number[] = [], GI: number[] = [];
    for (let qi = 0; qi < qCount; qi++) {
      if (visited[qi]) continue;
      const q = quads[qi];
      if (q.glow) {
        const base = GP.length / 3;
        for (let i = 0; i < 4; i++) {
          const [vx, vy, vz] = q.verts[i];
          GP.push((vx - bp.x) * s, (vy - bp.y) * s, (vz - bp.z) * s);
          GN.push(q.n[0], q.n[1], q.n[2]);
          GC.push(q.col[0], q.col[1], q.col[2]);
        }
        GI.push(base, base + 1, base + 2, base, base + 2, base + 3);
        continue;
      }

      if (isFlat[qi]) {
        const [ux, uy, uz] = FACE_STEP_U[q.d];
        const [vxS, vyS, vzS] = FACE_STEP_V[q.d];
        const dBase = q.d * qStrideD;
        const cHex = q.cHex, ao0 = q.aos[0];
        let w = 1, h = 1;
        let rightQ = q, topRightQ = q, topLeftQ = q;
        while (true) {
          const nci = (q.cx + ux * w - ox) * sX + (q.cy + uy * w - oy) * nz + (q.cz + uz * w - oz);
          const nqi = flatMap.get(dBase + nci);
          if (nqi === undefined || visited[nqi]) break;
          const nq = quads[nqi];
          if (nq.cHex !== cHex || nq.aos[0] !== ao0) break;
          rightQ = nq;
          w++;
        }
        topRightQ = rightQ;
        growH: while (true) {
          let rowLeft = q, rowRight = q;
          for (let ix = 0; ix < w; ix++) {
            const nci = (q.cx + ux * ix + vxS * h - ox) * sX + (q.cy + uy * ix + vyS * h - oy) * nz + (q.cz + uz * ix + vzS * h - oz);
            const nqi = flatMap.get(dBase + nci);
            if (nqi === undefined || visited[nqi]) break growH;
            const nq = quads[nqi];
            if (nq.cHex !== cHex || nq.aos[0] !== ao0) break growH;
            if (ix === 0) rowLeft = nq;
            if (ix === w - 1) rowRight = nq;
          }
          topLeftQ = rowLeft;
          topRightQ = rowRight;
          h++;
        }
        for (let iy = 0; iy < h; iy++) {
          for (let ix = 0; ix < w; ix++) {
            const nci = (q.cx + ux * ix + vxS * iy - ox) * sX + (q.cy + uy * ix + vyS * iy - oy) * nz + (q.cz + uz * ix + vzS * iy - oz);
            visited[flatMap.get(dBase + nci)!] = 1;
          }
        }
        const mVerts = [q.verts[0], rightQ.verts[1], topRightQ.verts[2], topLeftQ.verts[3]];
        const base = P.length / 3;
        for (let i = 0; i < 4; i++) {
          const [vx, vy, vz] = mVerts[i];
          P.push((vx - bp.x) * s, (vy - bp.y) * s, (vz - bp.z) * s);
          N.push(q.n[0], q.n[1], q.n[2]);
          SN.push(q.n[0], q.n[1], q.n[2]);
          C.push(q.col[0], q.col[1], q.col[2]);
          SK.push(q.skin);
          AO.push(ao0);
        }
        I.push(base, base + 1, base + 2, base, base + 2, base + 3);
        continue;
      }

      visited[qi] = 1;
      const base = P.length / 3;
      for (let i = 0; i < 4; i++) {
        const [vx, vy, vz] = q.verts[i];
        const vi3 = q.vIdx![i] * 3;
        P.push((vx - bp.x) * s, (vy - bp.y) * s, (vz - bp.z) * s);
        N.push(q.n[0], q.n[1], q.n[2]);
        const snx = normBuf[vi3], sny = normBuf[vi3 + 1], snz = normBuf[vi3 + 2];
        if (snx * snx + sny * sny + snz * snz < 1e-6) SN.push(q.n[0], q.n[1], q.n[2]);
        else SN.push(snx, sny, snz);
        C.push(q.col[0], q.col[1], q.col[2]);
        SK.push(q.skin);
        AO.push(q.aos[i]);
      }
      I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    const legSeals = sealsByPart.get(part);
    if (legSeals) {
      for (const sb of legSeals) {
        const sx = sb.x1 - sb.x0, sy = sb.y1 - sb.y0, sz = sb.z1 - sb.z0;
        if (sx <= 0.05 || sy <= 0.05 || sz <= 0.05) continue;
        tmpCol.setHex(sb.c);
        const sk = (isWarmSkin(sb.c) || isPaleOrFrostSkin(sb.c)) ? 1.0 : 0.0;
        const faces: Array<[number, number, number, number, number, number, number, number, number, number, number, number]> = [
          [sb.x1, sb.y0, sb.z0, 0, sy, 0, 0, 0, sz, 1, 0, 0],
          [sb.x0, sb.y0, sb.z1, 0, sy, 0, 0, 0, -sz, -1, 0, 0],
          [sb.x0, sb.y1, sb.z1, sx, 0, 0, 0, 0, -sz, 0, 1, 0],
          [sb.x0, sb.y0, sb.z0, sx, 0, 0, 0, 0, sz, 0, -1, 0],
          [sb.x0, sb.y0, sb.z1, sx, 0, 0, 0, sy, 0, 0, 0, 1],
          [sb.x1, sb.y0, sb.z0, -sx, 0, 0, 0, sy, 0, 0, 0, -1],
        ];
        for (const [v0x, v0y, v0z, ux, uy, uz, vx, vy, vz, nx2, ny2, nz2] of faces) {
          const base = P.length / 3;
          const pts: Array<[number, number, number]> = [
            [v0x, v0y, v0z],
            [v0x + ux, v0y + uy, v0z + uz],
            [v0x + ux + vx, v0y + uy + vy, v0z + uz + vz],
            [v0x + vx, v0y + vy, v0z + vz],
          ];
          for (const [px2, py2, pz2] of pts) {
            P.push((px2 - bp.x) * s, (py2 - bp.y) * s, (pz2 - bp.z) * s);
            N.push(nx2, ny2, nz2);
            SN.push(nx2, ny2, nz2);
            C.push(tmpCol.r, tmpCol.g, tmpCol.b);
            SK.push(sk);
            AO.push(0.88);
          }
          I.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }

    if (I.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      geo.setAttribute('aSmoothN', new THREE.Float32BufferAttribute(SN, 3));
      geo.setAttribute('aSkin', new THREE.Float32BufferAttribute(SK, 1));
      geo.setAttribute('aAo', new THREE.Float32BufferAttribute(AO, 1));
      geo.setIndex(I);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, matSolidLegacy!);
      mesh.castShadow = true;
      mesh.name = part;
      bones[part].add(mesh);
      meshes.push(mesh);
    }
    if (GI.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(GP, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(GN, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(GC, 3));
      geo.setIndex(GI);
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, matGlow);
      mesh.name = part + '_glow';
      bones[part].add(mesh);
      meshes.push(mesh);
    }
    yield;
  }

  let textures: THREE.Texture[] | undefined;
  let material: THREE.Material | undefined;
  if (useAtlas && allRects.length > 0) {
    yield;
    const rc = allRects.length;
    const cW = new Int32Array(rc), cH = new Int32Array(rc);
    const nW = new Int32Array(rc), nH = new Int32Array(rc);
    for (let i = 0; i < rc; i++) {
      const r = allRects[i];
      cW[i] = r.w; cH[i] = r.h;
      nW[i] = r.w + 1; nH[i] = r.h + 1;
    }
    const cPack = packRectsPOT(cW, cH, rc);
    const nPack = packRectsPOT(nW, nH, rc);
    const colorData = new Uint8Array(cPack.width * cPack.height * 4);
    const normData = new Uint8Array(nPack.width * nPack.height * 4);
    const colSrc = colPool!.buf;
    const normSrc = normPool!.buf;

    for (let i = 0; i < rc; i++) {
      const r = allRects[i];
      const cx0 = cPack.x[i], cy0 = cPack.y[i];
      const rowBytesC = r.w * 4;
      for (let iy = 0; iy < r.h; iy++) {
        const srcOff = r.colOff + iy * rowBytesC;
        const dstOff = ((cy0 + iy) * cPack.width + cx0) * 4;
        colorData.set(colSrc.subarray(srcOff, srcOff + rowBytesC), dstOff);
      }
      const nx0 = nPack.x[i], ny0 = nPack.y[i];
      const rowBytesN = (r.w + 1) * 4;
      for (let iy = 0; iy <= r.h; iy++) {
        const srcOff = r.normOff + iy * rowBytesN;
        const dstOff = ((ny0 + iy) * nPack.width + nx0) * 4;
        normData.set(normSrc.subarray(srcOff, srcOff + rowBytesN), dstOff);
      }
    }

    const colorAtlas = makeAtlasTexture(colorData, cPack.width, cPack.height, false);
    const normAoAtlas = makeAtlasTexture(normData, nPack.width, nPack.height, true);
    const matAtlas = createActorCelAtlasMaterial(colorAtlas, normAoAtlas);
    textures = [colorAtlas, normAoAtlas];
    material = matAtlas;

    const invNW = 1 / nPack.width;
    const invNH = 1 / nPack.height;
    for (let pi = 0; pi < partAtlasEntries.length; pi++) {
      const { part, bp, rectIndices } = partAtlasEntries[pi];
      const numR = rectIndices.length;
      const P = new Float32Array(numR * 12);
      const N = new Float32Array(numR * 12);
      const UVP = new Float32Array(numR * 16);
      const CR = new Float32Array(numR * 16);
      const I = numR * 4 > 65535 ? new Uint32Array(numR * 6) : new Uint16Array(numR * 6);
      let p3 = 0, p4 = 0, pi6 = 0;
      for (let j = 0; j < numR; j++) {
        const ri = rectIndices[j];
        const r = allRects[ri];
        const cx0 = cPack.x[ri], cy0 = cPack.y[ri];
        const nx0 = nPack.x[ri], ny0 = nPack.y[ri];
        const u0 = (nx0 + 0.5) * invNW, u1 = (nx0 + r.w + 0.5) * invNW;
        const v0 = (ny0 + 0.5) * invNH, v1 = (ny0 + r.h + 0.5) * invNH;

        const x0 = (r.v0x - bp.x) * s, y0 = (r.v0y - bp.y) * s, z0 = (r.v0z - bp.z) * s;
        const dux = r.ux * r.w * s, duy = r.uy * r.w * s, duz = r.uz * r.w * s;
        const dvx = r.vx * r.h * s, dvy = r.vy * r.h * s, dvz = r.vz * r.h * s;

        P[p3] = x0;                 P[p3 + 1] = y0;                 P[p3 + 2] = z0;
        P[p3 + 3] = x0 + dux;       P[p3 + 4] = y0 + duy;       P[p3 + 5] = z0 + duz;
        P[p3 + 6] = x0 + dux + dvx; P[p3 + 7] = y0 + duy + dvy; P[p3 + 8] = z0 + duz + dvz;
        P[p3 + 9] = x0 + dvx;       P[p3 + 10] = y0 + dvy;      P[p3 + 11] = z0 + dvz;

        N[p3] = r.nx;     N[p3 + 1] = r.ny;  N[p3 + 2] = r.nz;
        N[p3 + 3] = r.nx; N[p3 + 4] = r.ny;  N[p3 + 5] = r.nz;
        N[p3 + 6] = r.nx; N[p3 + 7] = r.ny;  N[p3 + 8] = r.nz;
        N[p3 + 9] = r.nx; N[p3 + 10] = r.ny; N[p3 + 11] = r.nz;

        UVP[p4] = 0;       UVP[p4 + 1] = 0;   UVP[p4 + 2] = u0;  UVP[p4 + 3] = v0;
        UVP[p4 + 4] = r.w; UVP[p4 + 5] = 0;   UVP[p4 + 6] = u1;  UVP[p4 + 7] = v0;
        UVP[p4 + 8] = r.w; UVP[p4 + 9] = r.h; UVP[p4 + 10] = u1; UVP[p4 + 11] = v1;
        UVP[p4 + 12] = 0;  UVP[p4 + 13] = r.h; UVP[p4 + 14] = u0; UVP[p4 + 15] = v1;

        for (let k = 0; k < 16; k += 4) {
          CR[p4 + k] = cx0; CR[p4 + k + 1] = cy0; CR[p4 + k + 2] = r.w; CR[p4 + k + 3] = r.h;
        }

        const base = j * 4;
        I[pi6] = base; I[pi6 + 1] = base + 1; I[pi6 + 2] = base + 2;
        I[pi6 + 3] = base; I[pi6 + 4] = base + 2; I[pi6 + 5] = base + 3;
        p3 += 12; p4 += 16; pi6 += 6;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      geo.setAttribute('aUvPair', new THREE.BufferAttribute(UVP, 4));
      geo.setAttribute('aColorRect', new THREE.BufferAttribute(CR, 4));
      geo.setIndex(new THREE.BufferAttribute(I, 1));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, matAtlas);
      mesh.castShadow = true;
      mesh.name = part;
      bones[part].add(mesh);
      meshes.push(mesh);
    }
  }

  for (const b of Object.values(bones)) b.rest = { p: b.position.clone(), r: b.rotation.clone(), s: b.scale.clone() };

  // Pre-build reusable conformal face geometry once on the template; each spawned actor gets its own animated 16×18 canvas!
  let faceFactory: FaceFactory | undefined;
  let faceGeo: THREE.BufferGeometry | undefined;
  const headAbs = vc.bonesAbs.get('head');
  if (faceSpec && headAbs && headNormCopy && headMarkCopy) {
    const spanX = faceSpec.x1 - faceSpec.x0;
    const spanY = faceSpec.y1 - faceSpec.y0;
    const FP: number[] = [], FSN: number[] = [], FUV: number[] = [], FNOSE: number[] = [], FI: number[] = [];
    const corners: Array<[number, number]> = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (let x = faceSpec.x0; x < faceSpec.x1; x++) {
      for (let y = faceSpec.y0; y < faceSpec.y1; y++) {
        const cell = vc.get(x, y, faceSpec.zFace - 1);
        if (!cell || cell.part !== 'head') continue;
        if (vc.get(x, y, faceSpec.zFace)?.part === 'head') continue;
        const base = FP.length / 3;
        for (const [cxO, cyO] of corners) {
          const vx = x + cxO, vy = y + cyO, vz = faceSpec.zFace;
          const vi = compact ? (vx - faceSpec.x0) * (spanY + 1) + (vy - faceSpec.y0)
            : (vx - ox) * sX + (vy - oy) * nz + (vz - oz);
          const hasSn = headMarkCopy[vi] === headTag;
          const vi3 = vi * 3;
          FP.push((vx - headAbs.p.x) * s, (vy - headAbs.p.y) * s, (vz - headAbs.p.z) * s);
          FSN.push(hasSn ? headNormCopy[vi3] : 0, hasSn ? headNormCopy[vi3 + 1] : 0, hasSn ? headNormCopy[vi3 + 2] : 1);
          FUV.push((vx - faceSpec.x0) / spanX, (vy - faceSpec.y0) / spanY);
          FNOSE.push(0);
        }
        FI.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    if (faceSpec.microNose && !faceSpec.maskedLower && FI.length) {
      // Liu-Bai-spec petite smooth-shaded 3D micro-nose (supports custom object coords for Lu Zhao, exact hand-tuned coords for Liu Bai, and auto-aligned noseY for named cast)
      const z0 = faceSpec.zFace + 0.0024 / s;
      const isHeroine = Boolean(faceSpec.blindfolded && (faceSpec.resScale ?? 2) >= 4);
      const scale = faceSpec.resScale ?? 2;
      const mn = typeof faceSpec.microNose === 'object' ? faceSpec.microNose : null;
      const yTip = mn ? mn.yTip : (isHeroine ? 43.96 : (faceSpec.y1 - (faceSpec.noseY + 0.35) / scale));
      const yTop = mn ? mn.yTop : (isHeroine ? 44.62 : (yTip + 0.66));
      const yWing = mn ? mn.yWing : (isHeroine ? 43.98 : (yTip + 0.02));
      const yBase = mn ? mn.yBase : (isHeroine ? 43.80 : (yTip - 0.16));
      const hw = mn?.halfW ?? 0.25;
      const dz = mn?.out ?? (isHeroine ? 0.24 : 0.22);
      const verts: Array<[number, number, number]> = [
        [ 0.00, yTop,  z0],        // 0: T (root melting flush into upper cheek/bridge)
        [-hw,   yWing, z0],        // 1: BL (left soft wing base flush on face)
        [ hw,   yWing, z0],        // 2: BR (right soft wing base flush on face)
        [ 0.00, yTip,  z0 + dz],   // 3: NT (dainty petite tip!)
        [ 0.00, yBase, z0],        // 4: UM (soft underside base)
      ];
      // Smooth blended normals so the petite nose melts organically into the face plane without hard witchy polygon creases
      const norms: Array<[number, number, number]> = [
        [ 0.00,  0.12,  0.99],     // 0: T (flush with face)
        [-0.36,  0.04,  0.93],     // 1: BL (soft wrap into left cheek)
        [ 0.36,  0.04,  0.93],     // 2: BR (soft wrap into right cheek)
        [ 0.00,  0.22,  0.97],     // 3: NT (bright dainty tip catching key light)
        [ 0.00, -0.58,  0.81],     // 4: UM (gentle warm-peach cel shadow beneath tip)
      ];
      const pushSoftTri = (ia: number, ib: number, ic: number, flatUnder = false) => {
        const base = FP.length / 3;
        for (const idx of [ia, ib, ic]) {
          const p = verts[idx];
          const n = flatUnder ? [idx === 1 ? -0.22 : idx === 2 ? 0.22 : 0, -0.68, 0.70] : norms[idx];
          const len = Math.hypot(n[0], n[1], n[2]) || 1;
          FP.push((p[0] - headAbs.p.x) * s, (p[1] - headAbs.p.y) * s, (p[2] - headAbs.p.z) * s);
          FSN.push(n[0] / len, n[1] / len, n[2] / len);
          FUV.push(0.5, Math.max(0, Math.min(1, (p[1] - yBase) / (yTop - yBase))));
          FNOSE.push(1);
        }
        FI.push(base, base + 1, base + 2);
      };
      // Left & right gentle nose slopes
      pushSoftTri(0, 1, 3, false);
      pushSoftTri(0, 3, 2, false);
      // Petite warm-shaded underside
      pushSoftTri(1, 4, 3, true);
      pushSoftTri(3, 4, 2, true);
    }
    if (FI.length) {
      const sharedGeo = new THREE.BufferGeometry();
      faceGeo = sharedGeo;
      sharedGeo.setAttribute('position', new THREE.Float32BufferAttribute(FP, 3));
      sharedGeo.setAttribute('aSmoothN', new THREE.Float32BufferAttribute(FSN, 3));
      sharedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(FUV, 2));
      sharedGeo.setAttribute('aNose', new THREE.Float32BufferAttribute(FNOSE, 1));
      sharedGeo.setIndex(FI);
      const scale = faceSpec.resScale ?? 2;
      const cw = spanX * scale, ch = spanY * scale;
      const density=scale===2&&faceSpec!==NAMED_SPECS.hj_boss_old?2:1;
      const specRef = faceSpec;
      const skinColLin = new THREE.Color(specRef.skin);

      faceFactory = (actorBones: Record<string, Bone>): FaceAnimHandle | null => {
        const hb = actorBones.head;
        if (!hb) return null;
        let cv: HTMLCanvasElement;
        let ctx: CanvasRenderingContext2D | null;
        try {
          cv = makeCanvas(cw*density, ch*density) as HTMLCanvasElement;
          cv.width = cw*density; cv.height = ch*density;
          ctx = cv.getContext('2d');
        } catch {
          return null; // Headless Node Vitest without DOM canvas
        }
        if (!ctx) return null;
        const tex = new THREE.CanvasTexture(cv);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.SRGBColorSpace;

        const mat = new THREE.ShaderMaterial({
          uniforms: {
            ...ACTOR_ENV,
            uMap: { value: tex },
            uLightDir: ACTOR_CEL_LIGHT,
            uSceneTint: ACTOR_CEL_TINT,
            uSkinCol: { value: skinColLin },
          },
          vertexShader: /* glsl */ `
            attribute vec3 aSmoothN;
            attribute float aNose;
            varying vec3 vCelWorld;
            varying vec2 vUv;
            varying vec3 vWorldN;
            varying vec3 vViewDir;
            varying float vNose;
            void main() {
              vUv = uv;
              vNose = aNose;
              vec3 nLocal = dot(aSmoothN, aSmoothN) > 1e-6 ? normalize(aSmoothN) : vec3(0.0, 0.0, 1.0);
              vec3 pos = position + nLocal * (0.0024 * (1.0 - aNose));
              vec4 wp = modelMatrix * vec4(pos, 1.0);
              vCelWorld = wp.xyz;
              vec3 wn = mat3(modelMatrix) * nLocal;
              vWorldN = dot(wn, wn) > 1e-6 ? normalize(wn) : vec3(0.0, 0.0, 1.0);
              vViewDir = normalize(cameraPosition - wp.xyz);
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: /* glsl */ `
            ${CEL_ENV_GLSL}
            uniform sampler2D uMap;
            uniform vec3 uLightDir;
            uniform vec3 uSceneTint;
            uniform vec3 uSkinCol;
            varying vec2 vUv;
            varying vec3 vWorldN;
            varying vec3 vViewDir;
            varying float vNose;
            void main() {
              vec3 N = dot(vWorldN, vWorldN) > 1e-6 ? normalize(vWorldN) : vec3(0.0, 0.0, 1.0);
              vec3 L = normalize(uLightDir);
              float ndl = dot(N, L);
              float wrap = ndl * 0.5 + 0.5;
              float band1 = smoothstep(0.36, 0.52, wrap);
              float band2 = smoothstep(0.68, 0.84, wrap);
              float lit = mix(0.54, 0.90, band1) + 0.12 * band2;
              float shadowK = 1.0 - band1;
              if (vNose > 0.5) {
                float skyBounce = (N.y * 0.5 + 0.5) * 0.07;
                vec3 hueShift = mix(vec3(1.0), vec3(0.90, 0.69, 0.67), shadowK * 0.52);
                vec3 V = normalize(vViewDir);
                float fres = pow(max(1.0 - max(dot(N, V), 0.0), 1e-4), 2.6);
                float rimMask = smoothstep(0.40, 0.74, fres) * smoothstep(-0.2, 0.55, ndl + 0.35);
                vec3 rimCol = vec3(0.98, 0.92, 0.85);
                float bridgeBoost = smoothstep(0.88, 0.99, N.z) * 0.022;
                float underDim = mix(1.0, 0.96, smoothstep(-0.32, -0.70, N.y));
                vec3 base = uSkinCol * hueShift * (lit * underDim + skyBounce);
                base += uSkinCol * (0.04 + bridgeBoost);
                base += rimCol * (rimMask * 0.16);
                base *= uSceneTint;
                base = celEnvironment(base, uSkinCol, N, ndl, dot(N, V), 1.0, 1.0);
                gl_FragColor = vec4(base, 1.0);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                return;
              }
              vec4 texel = texture2D(uMap, vUv);
              if (texel.a < 0.04) discard;
              vec3 hueShift = mix(vec3(1.0), vec3(0.90, 0.69, 0.67), shadowK * 0.45);
              vec3 painted = texel.rgb * hueShift * (lit + 0.04) * uSceneTint;
              gl_FragColor = vec4(celEnvironment(painted, texel.rgb, N, ndl, dot(N, normalize(vViewDir)), 1.0, 1.0), texel.a);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }
          `,
          transparent: true,
          depthWrite: false,
          blending: THREE.CustomBlending,
          blendEquation: THREE.AddEquation,
          blendSrc: THREE.SrcAlphaFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
          blendEquationAlpha: THREE.AddEquation,
          blendSrcAlpha: THREE.ZeroFactor,
          blendDstAlpha: THREE.OneFactor,
        });
        mat.customProgramCacheKey = () => 'actorFace2x';

        const mesh = new THREE.Mesh(sharedGeo, mat);
        mesh.name = 'face2x';
        mesh.userData.noBatch = true;
        mesh.renderOrder = OCC_ORDER.body + 1;
        hb.add(mesh);

        const blinkOffset = Math.random() * 3.0;
        const TALK_SEQ = [1, 2, 1, 3, 2, 0, 1, 2, 0, 1, 3, 1];
        let lastKey = '';

        const update = (t: number, expr: FaceExpr) => {
          let blink = 0;
          if (expr === 'idle' || expr === 'talk') {
            const cyc = (t + blinkOffset) % 3.6;
            if (cyc > 3.44 && cyc < 3.48) blink = 1;
            else if (cyc >= 3.48 && cyc < 3.55) blink = 2;
            else if (cyc >= 3.55 && cyc < 3.59) blink = 1;
          }
          const talkStep = expr === 'talk'
            ? TALK_SEQ[Math.floor(t * 7.5) % TALK_SEQ.length]
            : (expr === 'battle' ? (Math.floor(t * 1.4) % 2) : 0);
          const key = `${expr}|${blink}|${talkStep}`;
          if (key === lastKey) return;
          lastKey = key;
          paintFaceFrame(ctx!, cw, ch, specRef, expr, blink, talkStep,density);
          tex.needsUpdate = true;
        };
        update(0, 'idle');

        return {
          update,
          dispose: () => {
            hb.remove(mesh);
            (tex as { image?: unknown }).image = null;
            tex.dispose();
            recycleCanvas(cv);
            mat.dispose();
          },
        };
      };
    }
  }

  return { bones, meshes, root: bones.root, faceFactory, faceGeo, textures, material };
}
