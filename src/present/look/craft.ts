// Visual style presets ("画面风格"):
//   off      (0): Classic 2x toon-pixel look (with Dunhuang mineral color grading via DH_GRADE)
//   ink      (1): Ink Print (国风版画) — 1x sharp graphic ink outlines (matches 3D iron UI), crisp 2-step cel + warm terminator rim, sliced anime specular, resolution-normalized Xuan-paper tooth
//   hd2d     (2): HD-2D — 2x crisp voxel pixel world + native-resolution silky HDR bloom, optical tilt-shift bokeh (tier-scaled), deep indigo shadows, warm lantern pools & drifting cloud dapple
//   diorama  (3): Diorama (精致微缩) — 1x pristine noiseless artisan lacquer blocks, crisp micro-chamfers, airy sky/ground bounce GI, satin clearcoat & diorama tilt-shift
//   dunhuang (4): Dunhuang Fresco (敦煌壁画) — 1x restrained Tang/Han mineral pigment gamut (lapis shadow + malachite/ochre mid + xuan-cream light), burnished gold-leaf rim, subtle plaster tooth (0.38) & thin iron-umber wire contours (0.68)
// Controlled purely via shared uniforms (zero shader recompilation on switch) and WebGL1-safe.
import * as THREE from 'three';
import type { Platform } from '../../platform/index';
import { msg } from '../act/i18n';
import { setPixel } from './pixel';
import { QUALITY } from './quality';
import { attachWater } from './water';

export type CraftMode = 'off' | 'ink' | 'dunhuang' | 'hd2d' | 'diorama';
export const CRAFT_ORDER: CraftMode[] = ['dunhuang', 'off', 'ink', 'hd2d', 'diorama'];
const MODE_ID: Record<CraftMode, number> = { off: 0, ink: 1, hd2d: 2, diorama: 3, dunhuang: 4 };
const STYLE_NAME: Record<CraftMode, string> = {
  off: '经典',
  ink: '国风版画',
  dunhuang: '敦煌壁画',
  hd2d: 'HD-2D',
  diorama: '精致微缩',
};

export const PX_POLISH = {
  /** Classic 2x pixel-voxel craft upgrades (hue-shifted 4-step cel, tinted 1px ink, wall-base grounding, pixel water, figure-ground calm, anti-bloom cap) */
  on: true,
};

export const DH_GRADE = {
  /** Optional Dunhuang mineral color grading overlay on Classic 2x mode (off by default now that Dunhuang 2x is the standalone default preset) */
  on: false,
};

export const CRAFT = {
  mode: 'dunhuang' as CraftMode,
  get on() { return this.mode !== 'off'; },
  /** live-tunable multipliers */
  dof: 1.0,
  ink: 1.0,
  grain: 1.0,
  spec: 1.0,
};

/** Shared shader uniforms updated live without recompiling materials */
export const CRAFTU = {
  /** 0 = off, 1 = ink, 2 = hd2d, 3 = diorama, 4 = dunhuang */
  uCraft: { value: 4 },
  /** 1 = classic 2x pixel polish active (when uCraft == 0) */
  uPxPolish: { value: 1 },
  /** 1 = Dunhuang mineral color grading active on classic 2x (when uCraft == 0) */
  uDhGrade: { value: 0 },
  uCraftDof: { value: 0 },
  uCraftGrain: { value: 1 },
  uCraftSpec: { value: 1 },
  uCraftTime: { value: 0 },
};

export function setPxPolish(on: boolean): boolean {
  PX_POLISH.on = !!on;
  CRAFTU.uPxPolish.value = PX_POLISH.on ? 1 : 0;
  return PX_POLISH.on;
}

export function setDhGrade(on: boolean): boolean {
  DH_GRADE.on = !!on;
  CRAFTU.uDhGrade.value = DH_GRADE.on ? 1 : 0;
  return DH_GRADE.on;
}

let P: Platform | null = null;

function parseMode(v: CraftMode | boolean | number | string): CraftMode {
  if (v === false || v === 0 || v === '0' || v === 'off' || v === 'false') return 'off';
  if (v === true || v === 1 || v === '1' || v === 'a' || v === 'A' || v === 'ink') return 'ink';
  if (v === 2 || v === '2' || v === 'b' || v === 'B' || v === 'hd2d') return 'hd2d';
  if (v === 3 || v === '3' || v === 'c' || v === 'C' || v === 'diorama') return 'diorama';
  if (v === 4 || v === '4' || v === 'd' || v === 'D' || v === 'dunhuang' || v === 'fresco') return 'dunhuang';
  return 'off';
}

export function setCraft(target: CraftMode | boolean | number | string, keepPixel = false, persist = true): CraftMode {
  const next = parseMode(target);
  CRAFT.mode = next;
  CRAFTU.uCraft.value = MODE_ID[next];
  if (!keepPixel) {
    // always lock each preset to its canonical pixel size so earlier pixel settings never contaminate the chosen look
    if (next === 'off' || next === 'hd2d') setPixel(true, 2);
    else setPixel(true, 1);
  }
  if (persist) {
    try { P?.storage?.set('ub.craft2', next); } catch { /* storage blocked */ }
  }
  return next;
}

export function cycleCraft(): CraftMode {
  const idx = CRAFT_ORDER.indexOf(CRAFT.mode);
  return setCraft(CRAFT_ORDER[(idx + 1) % CRAFT_ORDER.length]);
}

export function syncCraftUniforms(time: number) {
  const m = MODE_ID[CRAFT.mode];
  CRAFTU.uCraft.value = m;
  CRAFTU.uPxPolish.value = PX_POLISH.on ? 1 : 0;
  CRAFTU.uDhGrade.value = DH_GRADE.on ? 1 : 0;
  // low quality tier disables tilt-shift DOF automatically for WeChat mobile GPU safety
  const dofTier = QUALITY.tier === 'low' ? 0 : 1;
  CRAFTU.uCraftDof.value = (m === 2 ? 0.62 : m === 3 ? 0.84 : 0) * CRAFT.dof * dofTier;
  CRAFTU.uCraftGrain.value = CRAFT.grain;
  CRAFTU.uCraftSpec.value = CRAFT.spec;
  CRAFTU.uCraftTime.value = time;
}

export function readCraftFlag(query: (k: string) => string | null): CraftMode | null {
  const q = query('craft');
  if (q == null) return null;
  return parseMode(q);
}

/** Default visual style preset: locked 2x Dunhuang Fresco (mobile-safe via 2x pixel buffer + uFastPost). */
export function defaultCraftMode(_platform: Platform): CraftMode {
  return 'dunhuang';
}

/** Restore the player's saved visual style (all platforms: web, WeChat Mini-Game, CrazyGames), or apply platform default (PC: 国风版画, mobile: 经典). */
export function initCraft(platform: Platform, urlOverride: CraftMode | null = null, keepPixel = false) {
  P = platform;
  if (urlOverride != null) {
    setCraft(urlOverride, keepPixel, false);
    return;
  }
  let saved: string | null = null;
  try { saved = platform.storage?.get('ub.craft2') ?? null; } catch { /* storage blocked */ }
  if (saved != null && saved !== '') {
    setCraft(saved, keepPixel, false);
    return;
  }
  setCraft(defaultCraftMode(platform), keepPixel, false);
}

export const craftLabel = () => msg`画面风格：${STYLE_NAME[CRAFT.mode]}`;

/** Backwards-compatible entry point delegating to Steam-grade stylized water shader (look/water.ts). */
export function attachCraftWater(mat: THREE.MeshStandardMaterial) {
  return attachWater(mat);
}
