// act-36 (用户：「三选一的强化怎么还是以前那种low low的ui」): the pick cards as iron things in the UI layer, the same make as the
// title's plaques and the skill buttons — a framed board of merged blocks (an iron back, a metal frame with a lit upper lip, a lacquer
// panel, bronze rivets), a recessed socket on the left with a thick voxel badge floating over it (dicehero3d's models3d, like the
// buttons' pictures), and on the lacquer the name cut in the pixel font with its tier tag and two lines of description. The tier is the
// frame's metal, not a coloured sticker: 凡品 iron, 珍品 bronze (corner brackets), 绝品 gold (corner brackets and a crest). Every block
// is axis-aligned (no stair-step diagonals).
import * as THREE from 'three';
import { mergeBoxes, IRON_D, IRON, LACQ, LACQ_L } from './title';
import { customIcon3D, type Model3D } from '../ui3d/models3d';
import { Mask, pillow, box } from '../ui3d/models3dArt';
import { drawPix, pixW, PIX_H } from '../v2/pix';
import { bodyText, bodyW } from '../ui3d/bodyFont';
import { t } from './i18n';
import { makeCanvas } from '../../platform/index';
import { drawMiniIcon, drawCostChip, richLine } from './uiPlate';
import { buildHeroBladeMesh, type WeaponId } from './weapons';
import { SKIN } from './skin';
export { richLine };

export type CardStyle = 'boon' | 'manual' | 'manualRow' | 'forge' | 'medic' | 'meal' | 'mirror' | 'keepsake' | 'weapon' | 'shop' | 'workRow' | 'arcana' | 'lantern';
/** the board's height in units of its width */
export const CARD_H = 0.24;
interface Metal { d: number; m: number; l: number; glow: number }
// 通用品质色阶（蓝 → 紫 → 金，遵循 灰/绿/蓝/紫/金/红 通用认知）
const METAL: Metal[] = [
  { d: 0x162b4d, m: 0x2e64b0, l: 0x6ac0ff, glow: 0x5cb8ff },   // 凡品: 精蓝 (Rare Blue)
  { d: 0x38185c, m: 0x7e3cc8, l: 0xd088ff, glow: 0xc874ff },   // 珍品: 瑰紫 (Epic Purple)
  { d: 0x6b3e06, m: 0xd89018, l: 0xffe45c, glow: 0xffce30 },   // 绝品: 鎏金 (Legendary Gold)
];
const BOON_PANEL: Array<[number, number]> = [
  [0x101826, 0x1c2c44],   // 凡品蓝底漆
  [0x1c112a, 0x2e1c46],   // 珍品紫底漆
  [0x271a0b, 0x3e2a12],   // 绝品金底漆
];
export const TIER_HEX = [0x5cb8ff, 0xc874ff, 0xffd23c] as const;
const LOCKED_METAL: Metal = { d: 0x15171c, m: 0x2c303a, l: 0x484e5c, glow: 0x70788a };
/** the other kinds of card: bamboo-scroll for 刀谱 (distinct from forged iron 秘传), iron+ember for smith, jade for healer, obsidian-violet for 碑铭潜能 */
const STYLE_METAL: Record<Exclude<CardStyle, 'boon'>, Metal> = {
  manual: { d: 0x6a4b1f, m: 0xb88a42, l: 0xf4d68c, glow: 0xffe49a },
  manualRow: { d: 0x3a2c18, m: 0x9c7838, l: 0xecc464, glow: 0xffd878 },
  meal: { d: 0x3a2814, m: 0x6e5030, l: 0xb08850, glow: 0xffd890 },
  forge: { d: 0x32241a, m: 0x7c542c, l: 0xd4964c, glow: 0xffa44a },
  medic: { d: 0x1e3a2c, m: 0x3e7a5a, l: 0x86c8a0, glow: 0x9af0c0 },
  mirror: { d: 0x2e2444, m: 0x685496, l: 0xc4b0f0, glow: 0xd8c4ff },
  keepsake: { d: 0x30261c, m: 0x785d36, l: 0xd8b060, glow: 0xffe28a },
  weapon: { d: 0x3a2518, m: 0x845830, l: 0xe6b45a, glow: 0xffd878 },
  shop: { d: 0x422a18, m: 0x865a34, l: 0xdca45c, glow: 0xffd27a },
  workRow: { d: 0x2e2218, m: 0x76502c, l: 0xd4964c, glow: 0xffae52 },
  arcana: { d: 0x282c36, m: 0x9c7c3a, l: 0xe6be62, glow: 0xffe088 },
  lantern: { d: 0x4a2c14, m: 0xb67a2e, l: 0xffda78, glow: 0xffca60 },
};
const PANEL: Record<CardStyle, [number, number]> = {
  boon: [0x0e0e14, 0x14141c], manual: [0x3b2d1a, 0x544024], manualRow: [0x0d0c10, 0x1a1510], meal: [0x2c2216, 0x3a2c1c],
  forge: [0x221d1b, 0x302724], medic: [0x15221c, 0x1f3128], mirror: [0x1b1628, 0x2a223e],
  keepsake: [0x18151f, 0x272234], weapon: [0x1b1412, 0x2a1f1c], shop: [0x362417, 0x4a3320],
  workRow: [0x101014, 0x1c1712], arcana: [0x131418, 0x1e1a12], lantern: [0x1b1410, 0x2c1f16],
};
const RIVET = 0xb07a3a, RIVET_D = 0x6a4622;
export const TIER_TXT = ['#68c4ff', '#d690ff', '#ffe45e'];
const NAME_TXT = ['#eef6ff', '#f4dcff', '#fff4b0'];

// the layout in board units (width 1, height CARD_H, front toward +z)
/** 11-18 (用户：「强化卡片也难以辨认都是干嘛的」): the skill cards are taller — the icon on the left, the name, the presses and the effect on
 *  the right (three rows); the hideout's lists keep the short board */
export const SKILL_H = 0.3;
/** act-118: vertical bamboo-scroll layout for 刀谱 (3 side-by-side upright scrolls vs 3 stacked horizontal iron 秘传 plaques!) */
export function scrollLayout(H: number) {
  const SOCK = Math.min(0.42, H * 0.28);
  const SY = H / 2 - 0.11 - SOCK / 2;
  const DIV = SY - SOCK / 2 - 0.03;
  const y0 = -H / 2 + 0.095, y1 = DIV - 0.015;
  return { H, SOCK, SX: 0, SY, DIV, shape: 'scroll' as const, vertical: true as const, FACE: { x0: -0.43, x1: 0.43, y0, y1, h: y1 - y0, cy: (y0 + y1) / 2 }, SOCKET: { x: 0, y: SY, size: SOCK } };
}
/** act-118: 2×2 carved stone stele layout for 复仇碑 · 碑铭潜能 (tall stepped Han stone crown + wide granite pedestal base!) */
export function steleLayout(H: number) {
  const SOCK = Math.min(0.24, H * 0.46), SX = -0.5 + 0.06 + SOCK / 2, DIV = SX + SOCK / 2 + 0.025;
  const y0 = -H / 2 + 0.078, y1 = H / 2 - 0.042;
  return { H, SOCK, SX, SY: (y0 + y1) / 2, DIV, shape: 'stele' as const, vertical: false as const, FACE: { x0: DIV + 0.018, x1: 0.5 - 0.048, y0, y1, h: y1 - y0, cy: (y0 + y1) / 2 }, SOCKET: { x: SX, y: (y0 + y1) / 2, size: SOCK } };
}
export function boardLayout(H: number) {
  const SOCK = Math.min(H - 0.072, 0.28), SX = -0.5 + FR + 0.018 + SOCK / 2, DIV = SX + SOCK / 2 + 0.02;
  return { H, SOCK, SX, SY: 0, DIV, shape: 'plaque' as const, vertical: false as const, FACE: { x0: DIV + 0.016, x1: 0.5 - FR - 0.014, y0: -(H - 2 * FR - 0.014) / 2, y1: (H - 2 * FR - 0.014) / 2, h: H - 2 * FR - 0.014, cy: 0 }, SOCKET: { x: SX, y: 0, size: SOCK } };
}
/** act-136: compact 4×2 Keepsake showcase tray layout — prominent top medallion socket + clean bottom nameplate & stars */
export function keepsakeLayout(H: number) {
  const SOCK = Math.min(0.56, H * 0.54);
  const SY = H / 2 - 0.055 - SOCK / 2;
  const DIV = SY - SOCK / 2 - 0.022;
  const y0 = -H / 2 + 0.036, y1 = DIV - 0.012;
  return { H, SOCK, SX: 0, SY, DIV, shape: 'keepsake' as const, vertical: true as const, FACE: { x0: -0.45, x1: 0.45, y0, y1, h: Math.max(0.18, y1 - y0), cy: (y0 + y1) / 2 }, SOCKET: { x: 0, y: SY, size: SOCK } };
}
/** act-149: upright lacquered blade-rack stand layout (文家刀廊) — large upper 3D blade showcase + clean bottom nameplate & 3 forge diamonds */
export function weaponLayout(H: number) {
  const SOCK = Math.min(0.76, H * 0.54);
  const SY = H / 2 - 0.08 - SOCK / 2;
  const DIV = SY - SOCK / 2 - 0.028;
  const y0 = -H / 2 + 0.072, y1 = DIV - 0.016;
  return { H, SOCK, SX: 0, SY, DIV, shape: 'weapon' as const, vertical: true as const, FACE: { x0: -0.44, x1: 0.44, y0, y1, h: Math.max(0.24, y1 - y0), cy: (y0 + y1) / 2 }, SOCKET: { x: 0, y: SY, size: SOCK } };
}
/** act-149 / act-205: Matte Obsidian-Ink Merchant Slab layout (行商货摊) — full-height face with radial aura + upper 3D ware + bottom coin bar */
export function shopLayout(H: number) {
  const SOCK = Math.min(0.50, H * 0.34);
  const SY = H * 0.19;
  const DIV = 0;
  return { H, SOCK, SX: 0, SY, DIV, shape: 'shop' as const, vertical: true as const, FACE: { x0: -0.495, x1: 0.495, y0: -H / 2 + 0.005, y1: H / 2 - 0.005, h: H - 0.01, cy: 0 }, SOCKET: { x: 0, y: SY, size: SOCK } };
}
/** act-199: Matte Obsidian-Ink Vertical Slab layout for 流派秘传 (v3_02 — 274×408 unfocused, 388×474 focused) */
export function boonSlabLayout(H: number, focused = false) {
  const SOCK = focused ? 0.39 : 0.49;
  const SY = H * (focused ? 0.205 : 0.185);
  const DIV = 0;
  return {
    H, SOCK, SX: 0, SY, DIV, shape: 'boonSlab' as const, vertical: true as const,
    FACE: { x0: -0.495, x1: 0.495, y0: -H / 2 + 0.005, y1: H / 2 - 0.005, h: H - 0.01, cy: 0 },
    SOCKET: { x: 0, y: SY, size: SOCK },
  };
}
/** act-199: Pure 1-line Smoked-Bamboo Index Row layout for 遗卷刀谱 left column (v3_01 — 386×86) */
export function manualRowLayout(H: number) {
  const SOCK = Math.min(H * 0.68, 0.155);
  const SX = -0.5 + 0.16;
  const DIV = SX + SOCK / 2 + 0.02;
  return {
    H, SOCK, SX, SY: 0, DIV, shape: 'manualRow' as const, vertical: false as const,
    FACE: { x0: -0.495, x1: 0.495, y0: -H / 2, y1: H / 2, h: H, cy: 0 },
    SOCKET: { x: SX, y: 0, size: SOCK },
  };
}
/** act-149 / act-199: Pure 1-line Console Index Row layout (古窑锻坊 v3_06 — 388×68) */
export function workRowLayout(H: number) {
  const SOCK = Math.min(H * 0.88, 0.165);
  const SX = -0.5 + 0.155;
  const DIV = SX + SOCK / 2 + 0.02;
  return {
    H, SOCK, SX, SY: 0, DIV, shape: 'workRow' as const, vertical: false as const,
    FACE: { x0: -0.495, x1: 0.495, y0: -H / 2, y1: H / 2, h: H, cy: 0 },
    SOCKET: { x: SX, y: 0, size: SOCK },
  };
}
/** act-149 / act-199: Matte Obsidian-Ink 3×3 悟性牌阵 tile layout (v3_05 — 148×158) */
export function arcanaLayout(H: number) {
  const SOCK = Math.min(0.54, H * 0.50);
  const SY = H * 0.04;
  const DIV = SY - SOCK / 2 - 0.02;
  return { H, SOCK, SX: 0, SY, DIV, shape: 'arcana' as const, vertical: true as const, FACE: { x0: -0.48, x1: 0.48, y0: -H / 2 + 0.02, y1: H / 2 - 0.02, h: H - 0.04, cy: 0 }, SOCKET: { x: 0, y: SY, size: SOCK } };
}
/** act-185: Hanging Han-style paper-lantern showcase plaque (古窑长明灯) — bronze roof eaves + big 3D display bay + minimal bottom nameplate */
export function lanternLayout(H: number) {
  const SOCK = Math.min(0.68, H * 0.50);
  const SY = H / 2 - 0.14 - SOCK / 2;
  const DIV = SY - SOCK / 2 - 0.026;
  const y0 = -H / 2 + 0.075, y1 = DIV - 0.014;
  return { H, SOCK, SX: 0, SY, DIV, shape: 'lantern' as const, vertical: true as const, FACE: { x0: -0.42, x1: 0.42, y0, y1, h: Math.max(0.22, y1 - y0), cy: (y0 + y1) / 2 }, SOCKET: { x: 0, y: SY, size: SOCK } };
}
const FR = 0.024;
const H = CARD_H, SOCK = H - 0.072, SX = -0.5 + FR + 0.018 + SOCK / 2, DIV = SX + SOCK / 2 + 0.02;
/** the face (text) area on the lacquer: left edge, right edge, height */
export const FACE = { x0: DIV + 0.016, x1: 0.5 - FR - 0.012, h: H - 2 * FR - 0.014 };

/** act-118 / act-128: 3D voxel vertical bamboo scroll (刀谱) — animated top & bottom sandalwood rollers with bronze caps, real vertical bamboo slats, crimson silk cords */
export function scrollBoard(Hh: number) {
  const M = STYLE_METAL.manual, lay = scrollLayout(Hh), H = lay.H, SOCK = lay.SOCK, SY = lay.SY, DIV = lay.DIV;
  const p: Parameters<typeof mergeBoxes>[0] = [], b: Parameters<typeof mergeBoxes>[0] = [], rBoxes: Parameters<typeof mergeBoxes>[0] = [];
  // backing spine + 9 individual 3D vertical bamboo slats across the full width
  p.push({ w: 0.96, h: H - 0.08, d: 0.04, x: 0, y: 0, z: -0.004, c: 0x3a2a14 });
  const slats = 9, sw = 0.94 / slats;
  const slatCols = [0xd4b97c, 0xc7aa6c, 0xdcc388];
  for (let i = 0; i < slats; i++) {
    const sx = -0.47 + (i + 0.5) * sw;
    p.push({ w: sw - 0.012, h: H - 0.10, d: 0.052, x: sx, y: 0, z: 0.002, c: slatCols[i % 3] });
  }
  // dark ink-lacquered reading parchment cleanly inset over the lower slats for crisp legibility
  p.push({ w: 0.88, h: lay.FACE.h + 0.025, d: 0.058, x: 0, y: lay.FACE.cy, z: 0.005, c: 0x241a10 });
  // crimson silk binding cords across top & bottom
  for (const cy of [H / 2 - 0.088, DIV + 0.008, -H / 2 + 0.082]) {
    b.push({ w: 0.96, h: 0.016, d: 0.068, x: 0, y: cy, z: 0.006, c: 0xb63228 });
  }
  // protruding heavy sandalwood scroll roller + turned bronze endcaps (built around local y = 0 so each roller spins cleanly while unfurling!)
  rBoxes.push({ w: 1.06, h: 0.066, d: 0.088, x: 0, y: 0, z: 0.01, c: 0x56391c });
  rBoxes.push({ w: 1.04, h: 0.018, d: 0.092, x: 0, y: 0.022, z: 0.01, c: 0x8a5e32 });
  for (const sx of [-1, 1]) {
    rBoxes.push({ w: 0.058, h: 0.082, d: 0.098, x: sx * 0.545, y: 0, z: 0.01, c: M.m });
    rBoxes.push({ w: 0.024, h: 0.09, d: 0.104, x: sx * 0.576, y: 0, z: 0.01, c: M.l });
  }
  // top-center square medallion socket framing the 3D skill icon
  const r = 0.016, sd = 0.072;
  b.push({ w: SOCK + 2 * r, h: r, d: sd, x: 0, y: SY + SOCK / 2 + r / 2, z: 0.008, c: M.l }, { w: SOCK + 2 * r, h: r, d: sd, x: 0, y: SY - SOCK / 2 - r / 2, z: 0.008, c: M.d });
  b.push({ w: r, h: SOCK, d: sd, x: -SOCK / 2 - r / 2, y: SY, z: 0.008, c: M.m }, { w: r, h: SOCK, d: sd, x: SOCK / 2 + r / 2, y: SY, z: 0.008, c: M.d });
  p.push({ w: SOCK, h: SOCK, d: 0.03, x: 0, y: SY, z: 0.022, c: 0x16110c });

  const frameMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: M.glow, emissiveIntensity: 0 });
  const panelMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), frameMat);
  const body = new THREE.Group();
  const bodyFrame = new THREE.Mesh(mergeBoxes(b), frameMat); bodyFrame.renderOrder = 30; body.add(bodyFrame);
  const panel = new THREE.Mesh(mergeBoxes(p), panelMat); panel.renderOrder = 30; body.add(panel);
  mesh.add(body);
  const halfH = H / 2 - 0.032;
  const topRoller = new THREE.Mesh(mergeBoxes(rBoxes), frameMat); topRoller.position.y = halfH; topRoller.renderOrder = 31;
  const botRoller = new THREE.Mesh(mergeBoxes(rBoxes), frameMat); botRoller.position.y = -halfH; botRoller.renderOrder = 31;
  mesh.add(topRoller, botRoller);
  mesh.userData.scrollAnim = { body, topRoller, botRoller, halfH };
  return { mesh, metal: M };
}

/** act-118 / act-149: 3D voxel carved stone stele (复仇碑 · 碑铭潜能) — 3-tier Han stone arch crown, distinct Yang (warm golden sandstone) vs Yin (obsidian violet) granite */
export function steleBoard(Hh: number, accentHex?: number, yin = false) {
  const lay = steleLayout(Hh), H = lay.H, SOCK = lay.SOCK, SX = lay.SX, SY = lay.SY, DIV = lay.DIV;
  const ST_D = yin ? 0x262038 : 0x423628;
  const ST_M = yin ? 0x4a3e6c : 0x725e44;
  const ST_L = yin ? 0x7e6cb0 : 0xa88c64;
  const ST_FACE = yin ? 0x161224 : 0x201a12;
  const jewel = accentHex ?? (yin ? 0xc29eff : 0xffd268);
  const M: Metal = { d: ST_D, m: ST_M, l: ST_L, glow: jewel };
  const p: Parameters<typeof mergeBoxes>[0] = [], b: Parameters<typeof mergeBoxes>[0] = [];
  // carved sandstone (Yang) or obsidian-violet (Yin) slab + recessed dark chiseled inscription face
  p.push({ w: 0.96, h: H - 0.04, d: 0.068, x: 0, y: 0.01, z: 0, c: ST_D });
  p.push({ w: 0.88, h: H - 0.11, d: 0.072, x: 0, y: SY, z: 0.004, c: ST_FACE });
  // chiseled stone pillar columns on left & right edges + top lintel
  for (const sx of [-1, 1]) {
    b.push({ w: 0.046, h: H - 0.03, d: 0.082, x: sx * 0.468, y: 0.01, z: 0.006, c: sx < 0 ? ST_M : ST_D });
    b.push({ w: 0.014, h: H - 0.05, d: 0.086, x: sx * 0.486, y: 0.01, z: 0.007, c: ST_L });
  }
  b.push({ w: 0.98, h: 0.036, d: 0.086, x: 0, y: H / 2 - 0.012, z: 0.008, c: ST_M });
  b.push({ w: 0.96, h: 0.012, d: 0.09, x: 0, y: H / 2 + 0.004, z: 0.009, c: ST_L });
  // iconic 3-tier Han stone stele arch crown (碑额) rising tall above the slab + glowing Yang/Yin jewel
  b.push({ w: 0.66, h: 0.034, d: 0.084, x: 0, y: H / 2 + 0.022, z: 0.006, c: ST_M });
  b.push({ w: 0.44, h: 0.030, d: 0.088, x: 0, y: H / 2 + 0.052, z: 0.007, c: ST_L });
  b.push({ w: 0.22, h: 0.024, d: 0.092, x: 0, y: H / 2 + 0.078, z: 0.008, c: ST_M });
  b.push({ w: 0.08, h: 0.046, d: 0.10, x: 0, y: H / 2 + 0.042, z: 0.012, c: jewel });
  // wide stepped granite pedestal base (碑座) anchoring the stele firmly at the bottom
  b.push({ w: 1.02, h: 0.038, d: 0.096, x: 0, y: -H / 2 + 0.032, z: 0.01, c: ST_M });
  b.push({ w: 1.08, h: 0.034, d: 0.108, x: 0, y: -H / 2 - 0.002, z: 0.012, c: ST_D });
  b.push({ w: 1.02, h: 0.010, d: 0.10, x: 0, y: -H / 2 + 0.049, z: 0.011, c: ST_L });
  // carved stone socket on left with Yang/Yin accent bar
  const r = 0.014, sd = 0.08;
  b.push({ w: SOCK + 2 * r, h: r, d: sd, x: SX, y: SY + SOCK / 2 + r / 2, z: 0.008, c: ST_L }, { w: SOCK + 2 * r, h: r, d: sd, x: SX, y: SY - SOCK / 2 - r / 2, z: 0.008, c: ST_D });
  b.push({ w: r, h: SOCK, d: sd, x: SX - SOCK / 2 - r / 2, y: SY, z: 0.008, c: ST_M }, { w: r, h: SOCK, d: sd, x: SX + SOCK / 2 + r / 2, y: SY, z: 0.008, c: ST_D });
  p.push({ w: SOCK, h: SOCK, d: 0.03, x: SX, y: SY, z: 0.018, c: yin ? 0x0e0b1a : 0x16110b });
  b.push({ w: 0.016, h: H * 0.64, d: 0.084, x: DIV, y: SY, z: 0.01, c: jewel });
  const mesh = new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: jewel, emissiveIntensity: 0 }));
  const panel = new THREE.Mesh(mergeBoxes(p), new THREE.MeshLambertMaterial({ vertexColors: true })); panel.renderOrder = 30; mesh.add(panel);
  return { mesh, metal: M };
}

/** act-149: 3D voxel upright lacquered blade-rack stand (文家刀廊) — dark walnut/iron legs, bronze crossbar, recessed blade niche, crimson seal bar */
export function weaponBoard(Hh: number, tier: number, locked = false, accentHex?: number) {
  const lay = weaponLayout(Hh), H = lay.H, SOCK = lay.SOCK, SY = lay.SY, DIV = lay.DIV;
  const M = locked ? LOCKED_METAL : tier >= 2 ? METAL[2] : STYLE_METAL.weapon;
  const woodD = locked ? 0x1c1e24 : 0x382216;
  const woodM = locked ? 0x2b2f38 : 0x563524;
  const woodL = locked ? 0x424754 : 0x7c4e32;
  const p: Parameters<typeof mergeBoxes>[0] = [], b: Parameters<typeof mergeBoxes>[0] = [];
  // dark lacquer upright display slab
  p.push({ w: 0.94, h: H - 0.08, d: 0.056, x: 0, y: 0.02, z: 0, c: locked ? 0x14151b : 0x1b1412 });
  // deep recessed upper blade showcase niche
  p.push({ w: 0.84, h: SOCK + 0.02, d: 0.042, x: 0, y: SY, z: 0.014, c: locked ? 0x0b0c10 : 0x100c0b });
  // lacquered wooden side pillars with bronze caps
  for (const sx of [-1, 1]) {
    b.push({ w: 0.048, h: H - 0.02, d: 0.078, x: sx * 0.47, y: 0.0, z: 0.008, c: sx < 0 ? woodM : woodD });
    b.push({ w: 0.016, h: H - 0.04, d: 0.082, x: sx * 0.486, y: 0.0, z: 0.009, c: woodL });
    // notched rack feet at bottom
    b.push({ w: 0.11, h: 0.052, d: 0.104, x: sx * 0.39, y: -H / 2 + 0.014, z: 0.012, c: woodD });
    b.push({ w: 0.08, h: 0.016, d: 0.108, x: sx * 0.39, y: -H / 2 + 0.044, z: 0.014, c: M.m });
  }
  // top lintel beam with bronze crest bar (extra protruding gilded finials when equipped)
  b.push({ w: 1.04, h: 0.052, d: 0.088, x: 0, y: H / 2 - 0.018, z: 0.01, c: woodM });
  b.push({ w: 1.02, h: 0.016, d: 0.092, x: 0, y: H / 2 + 0.012, z: 0.011, c: M.l });
  if (!locked && tier >= 2) {
    b.push({ w: 0.28, h: 0.028, d: 0.094, x: 0, y: H / 2 + 0.028, z: 0.012, c: M.l });
    b.push({ w: 0.05, h: 0.028, d: 0.10, x: 0, y: H / 2 + 0.028, z: 0.015, c: 0xc23228 });
  }
  // bottom cross-rail
  b.push({ w: 0.96, h: 0.036, d: 0.086, x: 0, y: -H / 2 + 0.044, z: 0.01, c: M.d });
  // blade accent divider bar
  b.push({ w: 0.86, h: 0.018, d: 0.078, x: 0, y: DIV, z: 0.01, c: locked ? 0x363a44 : (accentHex ?? M.l) });
  // corner bronze rivets
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    b.push({ w: 0.024, h: 0.024, d: 0.026, x: sx * 0.445, y: sy * (H / 2 - 0.05), z: 0.048, c: locked ? 0x4a4e5a : (tier >= 2 ? M.l : RIVET) });
  }
  const mesh = new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: M.glow, emissiveIntensity: 0 }));
  const panel = new THREE.Mesh(mergeBoxes(p), new THREE.MeshLambertMaterial({ vertexColors: true })); panel.renderOrder = 30; mesh.add(panel);
  return { mesh, metal: M };
}

/** act-149 / act-205: Matte Obsidian-Ink & Antique-Gold Merchant Slab (行商货摊) — replaces legacy brown wood plank */
export function shopBoard(Hh: number, locked = false, accentHex?: number) {
  const lay = shopLayout(Hh), H = lay.H;
  const M: Metal = locked ? LOCKED_METAL : { d: 0x523b18, m: 0xc69844, l: 0xf4cf76, glow: accentHex ?? 0xffd27a };
  const fr = 0.010;
  const p: Parameters<typeof mergeBoxes>[0] = [], b: Parameters<typeof mergeBoxes>[0] = [];
  p.push({ w: 1, h: H, d: 0.028, x: 0, y: 0, z: 0, c: 0x0b0b10 });
  p.push({ w: 1 - fr * 2, h: H - fr * 2, d: 0.032, x: 0, y: 0, z: 0.002, c: locked ? 0x111217 : 0x121219 });
  b.push({ w: 1, h: fr * 1.4, d: 0.038, x: 0, y: H / 2 - fr * 0.7, z: 0.004, c: locked ? 0x464a56 : M.l });
  b.push({ w: 1, h: fr * 0.8, d: 0.036, x: 0, y: -H / 2 + fr * 0.4, z: 0.003, c: locked ? 0x2a2c34 : 0x36302a });
  for (const sx of [-1, 1]) {
    b.push({ w: fr * 0.8, h: H, d: 0.036, x: sx * (0.5 - fr * 0.4), y: 0, z: 0.003, c: locked ? 0x2a2c34 : 0x36302a });
  }
  const mesh = new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: M.glow, emissiveIntensity: 0 }));
  const panel = new THREE.Mesh(mergeBoxes(p), new THREE.MeshLambertMaterial({ vertexColors: true })); panel.renderOrder = 30; mesh.add(panel);
  return { mesh, metal: M };
}

/** act-199: Matte Obsidian-Ink Vertical Slab for 流派秘传 (v3_02) — deep charcoal slab + 1px mineral-pigment hairline (2D canvas draws crisp fretwork & radial aura). */
export function boonSlabBoard(Hh: number, tier: number) {
  const ti = Math.max(0, Math.min(2, tier));
  const M = METAL[ti];
  const p: Parameters<typeof mergeBoxes>[0] = [], b: Parameters<typeof mergeBoxes>[0] = [];
  const fr = 0.008;
  p.push({ w: 1, h: Hh, d: 0.028, x: 0, y: 0, z: 0, c: 0x0c0c11 });
  p.push({ w: 1 - fr * 2, h: Hh - fr * 2, d: 0.032, x: 0, y: 0, z: 0.002, c: 0x101016 });
  const edgeCol = ti === 0 ? 0x5a9ad6 : ti === 1 ? 0xa876dc : 0xdfb454;
  b.push({ w: 1, h: fr * 1.3, d: 0.038, x: 0, y: Hh / 2 - fr * 0.65, z: 0.004, c: edgeCol });
  b.push({ w: 1, h: fr * 0.7, d: 0.036, x: 0, y: -Hh / 2 + fr * 0.35, z: 0.003, c: 0x2a2832 });
  for (const s of [-1, 1]) b.push({ w: fr * 0.7, h: Hh, d: 0.036, x: s * (0.5 - fr * 0.35), y: 0, z: 0.003, c: 0x2a2832 });
  const mesh = new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: M.glow, emissiveIntensity: 0 }));
  const panel = new THREE.Mesh(mergeBoxes(p), new THREE.MeshLambertMaterial({ vertexColors: true })); panel.renderOrder = 30; mesh.add(panel);
  return { mesh, metal: M };
}

/** act-199: Flat Matte Console Index Strip for 遗卷刀谱 (v3_01) & 古窑锻坊 (v3_06) — 2D canvas face paints exact 1px hairlines & focused gold bar! */
export function consoleRowBoard(Hh: number) {
  const M = STYLE_METAL.manualRow;
  const p: Parameters<typeof mergeBoxes>[0] = [], b: Parameters<typeof mergeBoxes>[0] = [];
  p.push({ w: 1, h: Hh, d: 0.018, x: 0, y: 0, z: 0, c: 0x0c0b0f });
  b.push({ w: 1, h: 0.004, d: 0.020, x: 0, y: -Hh / 2 + 0.002, z: 0.002, c: 0x3c3226 });
  const mesh = new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: M.glow, emissiveIntensity: 0 }));
  const panel = new THREE.Mesh(mergeBoxes(p), new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.76 })); panel.renderOrder = 30; mesh.add(panel);
  return { mesh, metal: M };
}

/** act-149 / act-199: 1-line console index strip for 古窑锻坊 (v3_06) */
export function workRowBoard(Hh: number, _theme: 'forge' | 'medic', _tier: number, _locked = false) {
  return consoleRowBoard(Hh);
}

/** act-149: wrap a real 3.5cm fine-voxel Wen-family blade (`buildHeroBladeMesh`) with handle + ring-pommel as a diagonal gallery Model3D */
export function weaponUiModel(id: WeaponId, locked = false): Model3D {
  const root = new THREE.Group() as Model3D;
  const pivot = new THREE.Group();
  const blade = buildHeroBladeMesh(id);
  // Add segmented dark-cord grip wraps + authentic hollow Han ring-pommel (环首) behind the guard so the standalone display blade reads as a museum piece
  const hiltMat = new THREE.MeshLambertMaterial({ color: locked ? 0x262830 : 0x3b281c });
  const wrapMat = new THREE.MeshLambertMaterial({ color: locked ? 0x1d1f26 : 0x261912 });
  const pommelMat = new THREE.MeshLambertMaterial({ color: locked ? 0x3c404c : 0xc69442 });
  const hiltGrp = new THREE.Group();
  const gripCore = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.058, 0.21), hiltMat);
  gripCore.position.set(-0.02, -0.04, -0.135);
  hiltGrp.add(gripCore);
  for (let wi = 0; wi < 4; wi++) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.066, 0.024), wrapMat);
    band.position.set(-0.02, -0.04, -0.055 - wi * 0.048);
    hiltGrp.add(band);
  }
  // Hollow square-beveled Han ring-pommel (环首)
  for (const [pw, ph, pd, py, pz] of [
    [0.058, 0.022, 0.088,  0.036, -0.275],
    [0.058, 0.022, 0.088, -0.036, -0.275],
    [0.058, 0.094, 0.024,  0.0,   -0.242],
    [0.058, 0.094, 0.024,  0.0,   -0.308],
  ]) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pd), pommelMat);
    seg.position.set(-0.02, -0.04 + py, pz);
    hiltGrp.add(seg);
  }
  blade.add(hiltGrp);
  const mats: THREE.MeshLambertMaterial[] = [];
  const origColors: number[] = [];
  blade.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.MeshLambertMaterial;
    const mat = src.clone();
    if (locked) {
      mat.color.setHex(0x3a3e48);
      mat.emissive.setHex(0x161820);
      mat.emissiveIntensity = 0.25;
    }
    m.material = mat;
    mats.push(mat);
    origColors.push(mat.color.getHex());
  });
  hiltMat.dispose(); wrapMat.dispose(); pommelMat.dispose();
  // Orient blade along +X so its broad flat side faces +Z (the camera) cleanly
  const holder = new THREE.Group();
  const bb = new THREE.Box3().setFromObject(blade);
  const center = new THREE.Vector3(), sz = new THREE.Vector3();
  bb.getCenter(center);
  bb.getSize(sz);
  const maxDim = Math.max(0.01, sz.x, sz.y, sz.z);
  const norm = 1.24 / maxDim;
  blade.position.set(-center.x * norm, -center.y * norm, -center.z * norm);
  blade.scale.setScalar(norm);
  holder.add(blade);
  holder.rotation.y = Math.PI / 2;
  // Heroic ~24° forge-showcase diagonal tilt (bottom-left ring-pommel → top-right tip, matching v3_06!)
  pivot.add(holder);
  pivot.rotation.set(0.12, 0, Math.PI * 0.135);
  root.add(pivot);
  root.size = [sz.z * norm, sz.y * norm, sz.x * norm];
  root.setGlow = (k: number) => {
    for (const mat of mats) {
      if (locked) { mat.emissive.setHex(0x282c38); mat.emissiveIntensity = Math.max(0, (k - 0.6) * 0.35); }
      else { mat.emissive.setHex(0xffe0a0); mat.emissiveIntensity = Math.max(0, (k - 1) * 0.42); }
    }
    return root;
  };
  root.setDim = (k: number) => {
    const f = Math.max(0.28, 1 - k * 0.65);
    mats.forEach((mat, i) => mat.color.setHex(origColors[i]).multiplyScalar(f));
    return root;
  };
  root.setOpacity = (a: number) => {
    for (const mat of mats) { mat.transparent = a < 0.999; mat.opacity = a; mat.depthWrite = a >= 0.999; }
    return root;
  };
  root.idle = (t: number, bob = 0.025, sway = 0.35) => {
    pivot.position.y = Math.sin(t * 2.1) * bob;
    // Gentle museum showcase sway keeping the broad gleaming blade side always facing the viewer
    pivot.rotation.y = Math.sin(t * (1.2 + sway * 0.5)) * 0.42;
  };
  root.dispose = () => {
    root.parent?.remove(root);
    hiltGrp.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); });
    for (const mat of mats) mat.dispose();
  };
  return root;
}

/** act-136: 3D voxel keepsake showcase tray (4×2 grid) — gold frame when equipped, bronze when unlocked, muted dark iron when locked */
export function keepsakeBoard(Hh: number, tier: number, locked = false, accentHex?: number) {
  const lay = keepsakeLayout(Hh), H = lay.H, SOCK = lay.SOCK, SY = lay.SY, DIV = lay.DIV;
  const M = locked ? LOCKED_METAL : tier >= 2 ? METAL[2] : STYLE_METAL.keepsake;
  const [pc, pl] = locked ? [0x141319, 0x1e1d26] : PANEL.keepsake;
  const fr = 0.03;
  const p: Parameters<typeof mergeBoxes>[0] = [], b: Parameters<typeof mergeBoxes>[0] = [];
  p.push({ w: 1, h: H, d: 0.052, x: 0, y: 0, z: 0, c: IRON_D });
  p.push({ w: 1 - 2 * fr, h: H - 2 * fr, d: 0.058, x: 0, y: 0, z: 0.002, c: pc });
  p.push({ w: 1 - 2 * fr, h: 0.016, d: 0.06, x: 0, y: H / 2 - fr - 0.008, z: 0.003, c: pl });
  // frame rails
  b.push({ w: 1, h: fr, d: 0.068, x: 0, y: H / 2 - fr / 2, z: 0.004, c: M.m });
  b.push({ w: 0.99, h: 0.01, d: 0.072, x: 0, y: H / 2 - 0.005, z: 0.005, c: M.l });
  b.push({ w: 1, h: fr, d: 0.068, x: 0, y: -H / 2 + fr / 2, z: 0.004, c: M.d });
  for (const s of [-1, 1]) b.push({ w: fr, h: H, d: 0.07, x: s * (0.5 - fr / 2), y: 0, z: 0.004, c: s < 0 ? M.m : M.d });
  // recessed top icon socket
  const r = 0.018, sd = 0.074;
  b.push({ w: SOCK + 2 * r, h: r, d: sd, x: 0, y: SY + SOCK / 2 + r / 2, z: 0.006, c: M.l }, { w: SOCK + 2 * r, h: r, d: sd, x: 0, y: SY - SOCK / 2 - r / 2, z: 0.006, c: M.d });
  b.push({ w: r, h: SOCK, d: sd, x: -SOCK / 2 - r / 2, y: SY, z: 0.006, c: M.m }, { w: r, h: SOCK, d: sd, x: SOCK / 2 + r / 2, y: SY, z: 0.006, c: M.d });
  p.push({ w: SOCK, h: SOCK, d: 0.03, x: 0, y: SY, z: 0.018, c: locked ? 0x0c0b10 : 0x110e17 });
  // divider strip tinted with keepsake color when unlocked
  b.push({ w: 0.88, h: 0.014, d: 0.068, x: 0, y: DIV, z: 0.006, c: locked ? 0x2c2e38 : (accentHex ?? M.l) });
  // corner rivets (plus gold brackets when equipped)
  const rv = 0.022, rz = 0.042;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    b.push({ w: rv, h: rv, d: 0.022, x: sx * (0.5 - fr / 2), y: sy * (H / 2 - fr / 2), z: rz, c: locked ? 0x464a56 : (tier >= 2 ? M.l : RIVET) });
    if (!locked && tier >= 2) {
      const cx = sx * (0.5 - 0.004), cy = sy * (H / 2 - 0.004), L = 0.11, T = 0.018;
      b.push({ w: L, h: T, d: 0.078, x: cx - sx * L / 2, y: cy, z: 0.006, c: M.l }, { w: T, h: L, d: 0.078, x: cx, y: cy - sy * L / 2, z: 0.006, c: M.l });
    }
  }
  const mesh = new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: M.glow, emissiveIntensity: 0 }));
  const panel = new THREE.Mesh(mergeBoxes(p), new THREE.MeshLambertMaterial({ vertexColors: true })); panel.renderOrder = 30; mesh.add(panel);
  return { mesh, metal: M };
}

/** act-199 / act-229: Matte Obsidian-Ink 3×3 悟性牌阵 tile:
 *  Active = warm antique-gold rim + amber wash; Unlocked-Off = crisp celadon-jade rim + slate-jade panel; Locked = deep recessed ash-iron. */
export function arcanaBoard(Hh: number, active: boolean, unlocked: boolean, awakening = false, _accentHex?: number) {
  const lay = arcanaLayout(Hh), H = lay.H;
  const M: Metal = !unlocked
    ? { d: 0x101216, m: 0x222630, l: 0x323846, glow: 0x464e5e }
    : active
      ? (awakening ? { d: 0x6a4c18, m: 0xd4a442, l: 0xf4cf74, glow: 0xffe080 } : { d: 0x5c441c, m: 0xc69840, l: 0xeac468, glow: 0xffdc78 })
      : { d: 0x244034, m: 0x5e9478, l: 0x8cc8a6, glow: 0xa4e2be };
  const pc = !unlocked ? 0x0b0c10 : active ? 0x211b12 : 0x131b19;
  const pl = !unlocked ? 0x101218 : active ? 0x342916 : 0x22362d;
  const fr = 0.013;
  const p: Parameters<typeof mergeBoxes>[0] = [], b: Parameters<typeof mergeBoxes>[0] = [];
  p.push({ w: 1, h: H, d: 0.032, x: 0, y: 0, z: 0, c: 0x090a0e });
  p.push({ w: 1 - 2 * fr, h: H - 2 * fr, d: 0.036, x: 0, y: 0, z: 0.002, c: pc });
  p.push({ w: 1 - 2 * fr, h: 0.011, d: 0.038, x: 0, y: H / 2 - fr - 0.0055, z: 0.003, c: pl });
  b.push({ w: 1, h: fr, d: 0.044, x: 0, y: H / 2 - fr / 2, z: 0.004, c: active ? M.l : unlocked ? M.l : M.m });
  b.push({ w: 1, h: fr, d: 0.044, x: 0, y: -H / 2 + fr / 2, z: 0.004, c: M.m });
  for (const s of [-1, 1]) b.push({ w: fr, h: H, d: 0.044, x: s * (0.5 - fr / 2), y: 0, z: 0.004, c: M.m });
  const mesh = new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: M.glow, emissiveIntensity: active ? 0.14 : unlocked ? 0.04 : 0 }));
  const panel = new THREE.Mesh(mergeBoxes(p), new THREE.MeshLambertMaterial({ vertexColors: true })); panel.renderOrder = 30; mesh.add(panel);
  return { mesh, metal: M };
}

/** act-185: 3D voxel Han hanging lantern showcase card (古窑长明灯) — tiered bronze roof eaves, hanging loop, warm candle bay, crimson bottom tassel. */
export function lanternBoard(Hh: number, active: boolean, unlocked: boolean, accentHex?: number) {
  const lay = lanternLayout(Hh), H = lay.H, SOCK = lay.SOCK, SY = lay.SY, DIV = lay.DIV;
  const M: Metal = !unlocked
    ? LOCKED_METAL
    : active
      ? { d: 0x744614, m: 0xd89834, l: 0xffe88c, glow: 0xffd868 }
      : { d: 0x3a2a1e, m: 0x7c5a38, l: 0xd2a462, glow: 0xffc668 };
  const pc = !unlocked ? 0x111015 : active ? 0x281a10 : 0x181416;
  const bayBg = !unlocked ? 0x0a090e : active ? 0x1d1208 : 0x100e14;
  const p: Parameters<typeof mergeBoxes>[0] = [], b: Parameters<typeof mergeBoxes>[0] = [];
  p.push({ w: 0.88, h: H - 0.14, d: 0.048, x: 0, y: -0.01, z: 0, c: pc });
  for (const sx of [-1, 1]) {
    b.push({ w: 0.032, h: H - 0.14, d: 0.068, x: sx * 0.44, y: -0.01, z: 0.005, c: sx < 0 ? M.m : M.d });
  }
  b.push({ w: 1.02, h: 0.038, d: 0.088, x: 0, y: H / 2 - 0.072, z: 0.008, c: M.m });
  b.push({ w: 1.00, h: 0.012, d: 0.092, x: 0, y: H / 2 - 0.052, z: 0.01, c: M.l });
  b.push({ w: 0.72, h: 0.036, d: 0.082, x: 0, y: H / 2 - 0.036, z: 0.007, c: M.d });
  b.push({ w: 0.22, h: 0.036, d: 0.072, x: 0, y: H / 2 - 0.004, z: 0.007, c: M.l });
  b.push({ w: 0.055, h: 0.055, d: 0.052, x: 0, y: H / 2 + 0.032, z: 0.006, c: M.m });
  b.push({ w: 0.96, h: 0.036, d: 0.084, x: 0, y: -H / 2 + 0.058, z: 0.008, c: M.d });
  b.push({ w: 0.66, h: 0.026, d: 0.076, x: 0, y: -H / 2 + 0.03, z: 0.006, c: M.m });
  b.push({ w: 0.044, h: 0.07, d: 0.044, x: 0, y: -H / 2 - 0.018, z: 0.008, c: !unlocked ? 0x463236 : active ? 0xe04234 : 0x982a24 });
  const r = 0.015, sd = 0.072;
  b.push({ w: SOCK + 2 * r, h: r, d: sd, x: 0, y: SY + SOCK / 2 + r / 2, z: 0.008, c: M.l }, { w: SOCK + 2 * r, h: r, d: sd, x: 0, y: SY - SOCK / 2 - r / 2, z: 0.008, c: M.d });
  b.push({ w: r, h: SOCK, d: sd, x: -SOCK / 2 - r / 2, y: SY, z: 0.008, c: M.m }, { w: r, h: SOCK, d: sd, x: SOCK / 2 + r / 2, y: SY, z: 0.008, c: M.d });
  p.push({ w: SOCK, h: SOCK, d: 0.028, x: 0, y: SY, z: 0.02, c: bayBg });
  b.push({ w: 0.78, h: 0.014, d: 0.072, x: 0, y: DIV, z: 0.008, c: !unlocked ? 0x2c2e38 : (accentHex ?? M.l) });
  const mesh = new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: M.glow, emissiveIntensity: active ? 0.14 : 0 }));
  const panel = new THREE.Mesh(mergeBoxes(p), new THREE.MeshLambertMaterial({ vertexColors: true })); panel.renderOrder = 30; mesh.add(panel);
  return { mesh, metal: M };
}

/** the board itself: one merged mesh (vertex colours), its emissive used for the focus glow; Hh = the board's height (CARD_H / SKILL_H) */
export function cardBoard(style: CardStyle, tier: number, Hh = CARD_H, skill = false, accentHex?: number, locked = false, extra?: { yin?: boolean; theme?: 'forge' | 'medic'; active?: boolean; awakening?: boolean; upgrade?: boolean; boonSlab?: boolean }) {
  if (extra?.boonSlab) return boonSlabBoard(Hh, tier);
  if (style === 'manualRow') return consoleRowBoard(Hh);
  if (style === 'manual') return scrollBoard(Hh);
  if (style === 'mirror') return steleBoard(Hh, accentHex, !!extra?.yin);
  if (style === 'keepsake') return keepsakeBoard(Hh, tier, locked, accentHex);
  if (style === 'weapon') return weaponBoard(Hh, tier, locked, accentHex);
  if (style === 'shop') return shopBoard(Hh, locked, accentHex);
  if (style === 'workRow') return workRowBoard(Hh, extra?.theme ?? 'forge', tier, locked);
  if (style === 'arcana') return arcanaBoard(Hh, !!extra?.active, !locked, !!extra?.awakening, accentHex);
  if (style === 'lantern') return lanternBoard(Hh, !!extra?.active, !locked, accentHex);
  const skin = SKIN.id;
  const ti = Math.max(0, Math.min(2, tier));
  const baseM = locked ? LOCKED_METAL : (style === 'boon' ? METAL[ti] : tier >= 2 ? METAL[2] : STYLE_METAL[style]);
  // 秘传卡面始终保留「蓝→紫→金」通用品质色金属框与底漆，不被皮肤覆成灰棕！
  const M: Metal = locked ? LOCKED_METAL
    : style === 'boon'
      ? baseM
      : skin === 'lacquer'
        ? (tier >= 2 ? { d: 0x5c1814, m: 0xd0982a, l: 0xffe27a, glow: 0xffd268 } : tier === 1 ? { d: 0x5a1a16, m: 0xb87e28, l: 0xf4cc68, glow: 0xffb858 } : { d: 0x481210, m: 0x9e7026, l: 0xe2b658, glow: 0xf0be5c })
        : skin === 'bamboo'
          ? (tier >= 2 ? { d: 0x5a3e1c, m: 0xc8a44c, l: 0xfbe296, glow: 0xffe490 } : tier === 1 ? { d: 0x563c20, m: 0xb49250, l: 0xebd088, glow: 0xf0cf78 } : { d: 0x4e361c, m: 0x9e8048, l: 0xd8bc78, glow: 0xdcc07a })
          : baseM;
  const [pc, pl] = locked
    ? [0x15141a, 0x201e28]
    : style === 'boon'
      ? BOON_PANEL[ti]
      : skin === 'lacquer'
        ? [0x1c0d10, 0x441618]
        : skin === 'bamboo'
          ? [0x342614, 0x543e22]
          : PANEL[style];
  const backCol = style === 'boon' ? M.d : skin === 'lacquer' ? 0x12090b : skin === 'bamboo' ? 0x3a2814 : IRON_D;
  const rivetCol = style === 'boon' ? M.l : skin === 'lacquer' ? 0xd2342a : skin === 'bamboo' ? 0xb42a22 : RIVET;
  const rivetDark = style === 'boon' ? M.m : skin === 'lacquer' ? 0x7c1c16 : skin === 'bamboo' ? 0x6e1a14 : RIVET_D;
  const { H, SOCK, SX, DIV } = boardLayout(Hh);
  // (two meshes: the panel never glows — only the metal warms in focus; act-36 first try tinted the whole lacquer orange)
  const p: Parameters<typeof mergeBoxes>[0] = [], b: Parameters<typeof mergeBoxes>[0] = [];
  p.push({ w: 1, h: H, d: 0.05, x: 0, y: 0, z: 0, c: backCol });                                                // the back
  p.push({ w: 1 - 2 * FR, h: H - 2 * FR, d: 0.056, x: 0, y: 0, z: 0.002, c: pc });                            // the panel
  p.push({ w: 1 - 2 * FR, h: 0.012, d: 0.058, x: 0, y: H / 2 - FR - 0.006, z: 0.002, c: pl });                 // its lit top band
  if (skin === 'lacquer' && !locked) {
    p.push({ w: 1 - 2 * FR - 0.012, h: 0.006, d: 0.059, x: 0, y: -H / 2 + FR + 0.008, z: 0.003, c: 0x8e221c });
  } else if (skin === 'bamboo' && !locked) {
    for (let sx = -0.44; sx <= 0.44; sx += 0.11) {
      p.push({ w: 0.085, h: 0.01, d: 0.059, x: sx, y: -H / 2 + FR + 0.008, z: 0.003, c: 0x5c4424 });
    }
  }
  // the frame: top (with a lit lip) and bottom bars, the two ends
  b.push({ w: 1, h: FR, d: 0.064, x: 0, y: H / 2 - FR / 2, z: 0.004, c: M.m }, { w: 1 - 0.01, h: 0.007, d: 0.066, x: 0, y: H / 2 - 0.0035, z: 0.004, c: M.l });
  b.push({ w: 1, h: FR, d: 0.064, x: 0, y: -H / 2 + FR / 2, z: 0.004, c: M.d });
  for (const s of [-1, 1]) b.push({ w: FR, h: H, d: 0.066, x: s * (0.5 - FR / 2), y: 0, z: 0.004, c: s < 0 ? M.m : M.d });
  // The skill picture sits over a dark insert. Its front clears the lacquer but stays below the narrow iron walls.
  const r = skill ? 0.01 : 0.016, sd = 0.07, dark = skill ? backCol : M.d;
  b.push({ w: SOCK + 2 * r, h: r, d: sd, x: SX, y: SOCK / 2 + r / 2, z: 0.006, c: skill ? (skin === 'iron' ? IRON : M.m) : M.l }, { w: SOCK + 2 * r, h: r, d: sd, x: SX, y: -SOCK / 2 - r / 2, z: 0.006, c: dark });
  b.push({ w: r, h: SOCK, d: sd, x: SX - SOCK / 2 - r / 2, y: 0, z: 0.006, c: skill ? (skin === 'iron' ? 0x26282e : M.d) : M.m }, { w: r, h: SOCK, d: sd, x: SX + SOCK / 2 + r / 2, y: 0, z: 0.006, c: dark });
  p.push({ w: SOCK, h: SOCK, d: 0.03, x: SX, y: 0, z: skill ? 0.019 : -0.006, c: skill ? (skin === 'lacquer' ? 0x300e0e : 0x111217) : 0x0b090a });
  b.push({ w: 0.01, h: H - 2 * FR, d: 0.06, x: DIV, y: 0, z: 0.003, c: M.d });
  // act-118: 秘传 iron plaques wear stepped armor lugs + a glowing archetype-colored voxel inlay strip on the divider so they read as forged talisman armor
  if (style === 'boon') {
    for (const sx of [-1, 1]) {
      b.push({ w: 0.022, h: H * 0.42, d: 0.078, x: sx * 0.506, y: 0, z: 0.006, c: M.m });
      b.push({ w: 0.014, h: H * 0.24, d: 0.084, x: sx * 0.514, y: 0, z: 0.008, c: M.l });
    }
    if (accentHex != null) {
      b.push({ w: 0.014, h: H * 0.68, d: 0.076, x: DIV, y: 0, z: 0.008, c: accentHex });
      b.push({ w: 0.022, h: 0.022, d: 0.082, x: -0.506, y: 0, z: 0.01, c: accentHex });
    }
  }
  // rivets / corner seals: the four corners of the frame, then along the top and bottom bars
  const rv = 0.016, rz = 0.04;
  for (const [x, y] of [[-0.5 + FR / 2, H / 2 - FR / 2], [0.5 - FR / 2, H / 2 - FR / 2], [-0.5 + FR / 2, -H / 2 + FR / 2], [0.5 - FR / 2, -H / 2 + FR / 2]]) b.push({ w: rv, h: rv, d: 0.02, x, y, z: rz, c: rivetCol });
  for (let x = DIV + 0.1; x < 0.5 - 0.06; x += 0.13) for (const y of [H / 2 - FR / 2, -H / 2 + FR / 2]) b.push({ w: rv * 0.8, h: rv * 0.8, d: 0.018, x, y, z: rz, c: y > 0 ? rivetCol : rivetDark });
  // the tier: corner brackets + amethyst jewel from 珍品 (Purple), grand imperial gold crest + ruby core for 绝品 (Gold)
  if (style === 'boon' && tier >= 1) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const cx = sx * (0.5 - 0.004), cy = sy * (H / 2 - 0.004), L = tier >= 2 ? 0.082 : 0.064, T = tier >= 2 ? 0.015 : 0.012;
      b.push({ w: L, h: T, d: 0.078, x: cx - sx * L / 2, y: cy, z: 0.006, c: M.l }, { w: T, h: L * 0.72, d: 0.078, x: cx, y: cy - sy * L * 0.36, z: 0.006, c: M.l });
      b.push({ w: 0.018, h: 0.018, d: 0.084, x: cx - sx * 0.012, y: cy - sy * 0.012, z: 0.01, c: tier >= 2 ? 0xfff6a8 : 0xeab8ff });
    }
    if (tier === 1 && !extra?.upgrade) {
      // 珍品紫玉顶徽
      b.push({ w: 0.14, h: 0.014, d: 0.068, x: 0.04, y: H / 2 + 0.007, z: 0.004, c: M.m });
      b.push({ w: 0.024, h: 0.024, d: 0.078, x: 0.04, y: H / 2 + 0.014, z: 0.008, c: 0xebb8ff });
    }
  }
  if (style === 'boon' && extra?.upgrade) {
    // Distinct jade-gold upward chevron crest on top of the plaque so stat-upgrade cards read immediately at a glance
    b.push({ w: 0.24, h: 0.016, d: 0.074, x: 0, y: H / 2 + 0.008, z: 0.006, c: 0x58c888 });
    b.push({ w: 0.16, h: 0.014, d: 0.078, x: 0, y: H / 2 + 0.022, z: 0.007, c: 0x86f6b8 });
    b.push({ w: 0.07, h: 0.016, d: 0.082, x: 0, y: H / 2 + 0.036, z: 0.009, c: 0xffe478 });
  }
  if (style === 'boon' && tier >= 2 && !extra?.upgrade) {
    // 绝品鎏金双层冠徽 + 赤玉主石
    b.push({ w: 0.24, h: 0.018, d: 0.07, x: 0.04, y: H / 2 + 0.009, z: 0.004, c: M.m }, { w: 0.15, h: 0.016, d: 0.074, x: 0.04, y: H / 2 + 0.024, z: 0.005, c: M.l });
    b.push({ w: 0.07, h: 0.014, d: 0.078, x: 0.04, y: H / 2 + 0.038, z: 0.006, c: 0xfff6a8 });
    b.push({ w: 0.028, h: 0.028, d: 0.086, x: 0.04, y: H / 2 + 0.022, z: 0.01, c: 0xff3e36 });
  }
  const mesh = new THREE.Mesh(mergeBoxes(b), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: M.glow, emissiveIntensity: 0 }));
  const panel = new THREE.Mesh(mergeBoxes(p), new THREE.MeshLambertMaterial({ vertexColors: true })); panel.renderOrder = 30; mesh.add(panel);
  return { mesh, metal: M };
}
/** where the badge floats (board units) */
export const SOCKET = { x: SX, y: 0, size: SOCK };

/** a card's picture as a thick voxel badge: '#' body in the card's colour, 'o' raised and lit, 'd' sunk dark (axis-aligned) */
export function glyphIcon3D(key: string, rows: string[], col: number): Model3D {
  return customIcon3D('card:' + key, set => {
    const m = new Mask(), Hh = rows.length;
    rows.forEach((row, py) => { for (let px = 0; px < row.length; px++) if (row[px] !== '.') m.rect(px * 2, (Hh - 1 - py) * 2, px * 2 + 1, (Hh - 1 - py) * 2 + 1); });
    const c = (k: number) => { const r = (col >> 16) & 255, g = (col >> 8) & 255, bl = col & 255, f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1)))); return (f(r) << 16) | (f(g) << 8) | f(bl); };
    pillow(set, m, -1, 0, c(0.45), c(1), 1, c(1.4), 1);
    rows.forEach((row, py) => { for (let px = 0; px < row.length; px++) {
      const y = (Hh - 1 - py) * 2;
      if (row[px] === 'o') box(set, px * 2, y, 2, px * 2 + 1, y + 1, 2, c(1.75), 1);
      else if (row[px] === 'd') box(set, px * 2, y, 1, px * 2 + 1, y + 1, 1, c(0.3));
    } });
  });
}

// ---------------------------------------------------------------- the face: name, tier tag, two lines
export interface FaceSpec { name: string; tag: string; desc: string[]; tier: number; style: CardStyle; locked?: boolean; altBadge?: string }
/** paint the face for an on-screen size of w × h CSS px (the text area), at the screen's device pixels */
export function paintFace(f: FaceSpec, w: number, h: number, dpr: number) {
  const W = Math.max(8, Math.round(w * dpr)), Hh = Math.max(8, Math.round(h * dpr)), c = makeCanvas(W, Hh), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  const padX = Math.round(6 * dpr);
  const maxW = W - padX * 2;
  // Auto-fit pixel title scale so name + tag NEVER clip off the right edge!
  let S = Math.max(1, Math.floor((Hh * 0.27) / PIX_H));
  const tagText = f.tag || '';
  const altText = f.altBadge || '';
  const pillW = (txt: string, sc: number) => {
    const pad = Math.max(2, sc * 3);
    return pixW(txt) * sc + pad * 2;
  };
  while (S > 1) {
    const s2 = Math.max(1, Math.round(S * 0.56));
    const need = pixW(f.name) * S + (tagText ? pillW(tagText, s2) + Math.round(10 * dpr) : 0) + (altText ? pillW(altText, s2) + Math.round(8 * dpr) : 0);
    if (need <= maxW) break;
    S--;
  }
  const nameCol = f.locked ? '#a8a29a' : (f.style === 'boon' ? NAME_TXT[f.tier] ?? NAME_TXT[0] : f.tier >= 2 ? '#fff2c4' : '#f4e6c8');
  const topY = Math.round(Hh * 0.08);
  drawPix(g, f.name, padX, topY, { scale: S, color: nameCol, outline: '#0a0708', align: 'left' });
  const s2 = Math.max(1, Math.round(S * 0.56));
  const padP = Math.max(2, s2 * 3);
  const drawPill = (txt: string, rxRight: number, tc: string, bgCol = '#0d0a0b') => {
    const tw = pixW(txt) * s2, pw = tw + padP * 2, ph = PIX_H * s2 + padP * 2;
    const tx = Math.round(rxRight - pw), ty = Math.round(topY + (PIX_H * S - ph) / 2);
    g.fillStyle = tc; g.fillRect(tx, ty, pw, ph);
    g.fillStyle = bgCol; g.fillRect(tx + s2, ty + s2, pw - 2 * s2, ph - 2 * s2);
    drawPix(g, txt, tx + padP, ty + padP, { scale: s2, color: tc, outline: null, align: 'left' });
    return tx;
  };
  // Right-align badges cleanly so they never collide with or overflow past the right edge
  let rightEdge = W - padX;
  if (altText) {
    rightEdge = drawPill(altText, rightEdge, '#d8c4ff', '#1c152c') - Math.round(7 * dpr);
  }
  if (tagText) {
    const tc = f.locked ? '#c4746a' : (f.style === 'boon' ? TIER_TXT[f.tier] ?? TIER_TXT[0] : f.tier >= 2 ? '#ffe08a' : '#e0c890');
    drawPill(tagText, rightEdge, tc);
  }
  // Subtle horizontal divider rule separating header from description
  const divY = Math.round(topY + PIX_H * S + Hh * 0.07);
  g.fillStyle = f.locked ? '#2c2934' : '#3a3242';
  g.fillRect(padX, divY, maxW, Math.max(1, Math.round(dpr)));

  // Two clean lines of description (no noisy misaligned inline 7x7 mini-icons on meta/shop cards)
  const availH = Hh - divY - Math.round(6 * dpr);
  const basePx = Math.max(Math.round(13 * dpr), Math.min(Math.round(Hh * 0.22), Math.round(availH * 0.44)));
  const y0 = divY + Math.round(Math.max(4 * dpr, (availH - basePx * 2.45) * 0.35));
  const showIco = f.style === 'boon' || f.style === 'manual';
  f.desc.slice(0, 2).forEach((l, i) => {
    if (!l) return;
    let p = basePx;
    const baseCol = f.locked
      ? (i === 1 ? '#ff9484' : '#9c9694')
      : (i === 1 && /消耗|点击|免费|可切|佩戴|使用/.test(l) ? '#f0d89e' : '#ebe2d2');
    const numCol = f.locked ? (i === 1 ? '#ffb8ac' : '#c0b8b0') : '#ffffff';
    while (p > Math.round(11 * dpr) && richLine(null, l, 0, 0, p, baseCol, numCol, !f.locked, showIco) > maxW) p -= 1;
    richLine(g, l, padX, y0 + i * Math.round(basePx * 1.38), p, baseCol, numCol, !f.locked, showIco);
  });
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
/** act-136: paint the bottom nameplate & star row of a 4×2 Keepsake showcase tray */
export function paintKeepsakeFace(
  spec: { name: string; stars: number; unlocked: boolean; equipped: boolean; col: string },
  w: number, h: number, dpr: number,
) {
  const W = Math.max(8, Math.round(w * dpr)), Hh = Math.max(8, Math.round(h * dpr)), c = makeCanvas(W, Hh), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  const maxW = W - Math.round(8 * dpr);
  let S = Math.max(1, Math.floor((Hh * 0.46) / PIX_H));
  while (S > 1 && pixW(spec.name) * S > maxW) S--;
  const col = !spec.unlocked ? '#8c8690' : spec.equipped ? '#fff2b0' : '#f2e8d6';
  const yName = Math.round(Hh * 0.08);
  drawPix(g, spec.name, W / 2, yName, { scale: S, color: col, outline: '#08060c', align: 'center' });
  const row2Y = Math.round(yName + PIX_H * S + (Hh - (yName + PIX_H * S)) * 0.5);
  if (!spec.unlocked) {
    const s2 = Math.max(1, Math.floor((Hh * 0.30) / PIX_H));
    drawPix(g, '未获赠', W / 2, Math.round(row2Y - (PIX_H * s2) / 2), { scale: s2, color: '#8e8490', outline: '#08060c', align: 'center' });
  } else {
    const stSz = Math.max(Math.round(9 * dpr), Math.round(Hh * 0.34));
    const stGap = Math.round(4 * dpr);
    const totalW = 3 * stSz + 2 * stGap;
    let sx = Math.round((W - totalW) / 2 + stSz / 2);
    for (let i = 0; i < 3; i++) {
      drawMiniIcon(g, i < spec.stars ? 'star' : 'starOff', sx, row2Y, stSz);
      sx += stSz + stGap;
    }
  }
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crisp axis-aligned pixel diamond (lit or dark socket) for forge/stele levels */
function drawDiamond(g: CanvasRenderingContext2D, cx: number, cy: number, sz: number, fill: string, rim: string, lit = true) {
  const u = Math.max(1, Math.round(sz / 5));
  const x = Math.round(cx), y = Math.round(cy);
  const R = (dx: number, dy: number, w: number, h: number, col: string) => {
    g.fillStyle = col; g.fillRect(x + dx * u, y + dy * u, w * u, h * u);
  };
  R(-2, -1, 5, 3, rim); R(-1, -2, 3, 5, rim);
  R(-1, -1, 3, 3, fill);
  if (lit) R(0, -1, 1, 1, '#fff8dc');
}

/** act-149: upright blade-rack nameplate (文家刀廊) — large name + crimson 佩 seal + 3 forge diamonds */
export function paintWeaponStandFace(
  spec: { name: string; lv: number; unlocked: boolean; equipped: boolean; col: string },
  w: number, h: number, dpr: number,
) {
  const W = Math.max(8, Math.round(w * dpr)), Hh = Math.max(8, Math.round(h * dpr)), c = makeCanvas(W, Hh), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  const maxW = W - Math.round(10 * dpr);
  let S = Math.max(1, Math.floor((Hh * 0.44) / PIX_H));
  const nm = t(spec.name);
  while (S > 1 && pixW(nm) * S > maxW) S--;
  const yName = Math.round(Hh * 0.12);
  const col = !spec.unlocked ? '#8a8690' : spec.equipped ? '#fff2b0' : '#f4ead8';
  drawPix(g, nm, W / 2, yName, { scale: S, color: col, outline: '#08060c', align: 'center' });
  const row2Y = Math.round(yName + PIX_H * S + (Hh - (yName + PIX_H * S)) * 0.54);
  if (!spec.unlocked) {
    const s2 = Math.max(1, Math.floor((Hh * 0.28) / PIX_H));
    const tH2 = PIX_H * s2, icoSz = Math.round(tH2 * 1.02), gap = Math.round(4 * dpr);
    const lbl = t('未夺回');
    const tot = icoSz + gap + pixW(lbl) * s2;
    const x0 = Math.round((W - tot) / 2);
    drawMiniIcon(g, 'lock', x0 + icoSz / 2, row2Y, icoSz);
    drawPix(g, lbl, x0 + icoSz + gap, Math.round(row2Y - tH2 / 2), { scale: s2, color: '#96909c', outline: '#08060c', align: 'left' });
  } else {
    const dSz = Math.max(Math.round(9 * dpr), Math.round(Hh * 0.28));
    const dGap = Math.round(6 * dpr);
    const sealS = Math.max(1, Math.floor((Hh * 0.25) / PIX_H));
    const sealW = spec.equipped ? pixW('已佩') * sealS + Math.round(10 * dpr) : 0;
    const totalW = 3 * dSz + 2 * dGap + (sealW ? sealW + Math.round(8 * dpr) : 0);
    let cx = Math.round((W - totalW) / 2);
    if (spec.equipped) {
      const sh = PIX_H * sealS + Math.round(6 * dpr);
      const sy = Math.round(row2Y - sh / 2);
      g.fillStyle = '#e04838'; g.fillRect(cx, sy, sealW, sh);
      g.fillStyle = '#240b09'; g.fillRect(cx + Math.max(1, Math.round(dpr)), sy + Math.max(1, Math.round(dpr)), sealW - Math.max(2, Math.round(2 * dpr)), sh - Math.max(2, Math.round(2 * dpr)));
      drawPix(g, '已佩', cx + Math.round(5 * dpr), sy + Math.round(3 * dpr), { scale: sealS, color: '#ffd898', outline: null, align: 'left' });
      cx += sealW + Math.round(8 * dpr);
    }
    cx += Math.round(dSz / 2);
    for (let i = 0; i < 3; i++) {
      drawDiamond(g, cx, row2Y, dSz, i < spec.lv ? '#ffd260' : '#3a3438', i < spec.lv ? '#7a4a16' : '#18151a', i < spec.lv);
      cx += dSz + dGap;
    }
  }
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** act-149 / act-205: Matte Obsidian-Ink Merchant Slab Face (行商货摊) — mineral gold aura behind 3D ware + crisp title + effect + 1px coin bar */
export function paintShopTagFace(
  spec: { name: string; effect: string; price: number; poor: boolean; disabled?: boolean; note?: string; focused?: boolean },
  w: number, h: number, rawDpr: number,
) {
  const dpr = Math.max(1.5, Math.min(2.5, rawDpr || 1));
  const W = Math.max(16, Math.round(w * dpr)), Hh = Math.max(16, Math.round(h * dpr));
  const c = makeCanvas(W, Hh), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = true;
  const b = Math.max(1, Math.round(dpr));
  const locked = spec.poor || !!spec.disabled;
  const focused = !!spec.focused;

  // 1. Matte obsidian ink base + warm antique-gold aura behind the upper 3D ware
  g.fillStyle = focused ? 'rgba(16, 16, 23, 0.95)' : 'rgba(12, 13, 19, 0.92)';
  g.fillRect(0, 0, W, Hh);

  const auraCy = Math.round(Hh * 0.30);
  const auraR = Math.round(W * 0.44);
  const aura = g.createRadialGradient(W / 2, auraCy, Math.round(auraR * 0.1), W / 2, auraCy, auraR);
  aura.addColorStop(0, locked ? 'rgba(110, 114, 128, 0.16)' : focused ? 'rgba(232, 184, 88, 0.28)' : 'rgba(206, 158, 72, 0.18)');
  aura.addColorStop(1, 'rgba(12, 13, 19, 0)');
  g.fillStyle = aura;
  g.fillRect(0, Math.max(0, auraCy - auraR), W, Math.min(Hh, auraR * 2));

  // Subtle 1px hairline border + top micro-label
  const rimCol = locked ? 'rgba(90, 92, 108, 0.65)' : focused ? '#eab85c' : 'rgba(182, 144, 78, 0.62)';
  g.strokeStyle = rimCol;
  g.lineWidth = b;
  g.strokeRect(Math.round(b * 2), Math.round(b * 2), W - Math.round(b * 4), Hh - Math.round(b * 4));

  const padX = Math.round(W * 0.08), maxW = W - padX * 2;
  const topPx = Math.max(Math.round(12 * dpr), Math.round(Hh * 0.046));
  bodyText(g, t('行商奇货'), padX, Math.round(Hh * 0.045), topPx, locked ? '#8e8880' : '#d6c8aa', 'left', '#07060a');

  // 2. Centered Ware Name + Hairline Divider
  const nm = t(spec.name);
  let namePx = Math.max(Math.round(16 * dpr), Math.round(Hh * 0.078));
  while (namePx > Math.round(12 * dpr) && bodyW(nm, namePx) > maxW) namePx--;
  const nameY = Math.round(Hh * 0.542);
  bodyText(g, nm, W / 2, nameY, namePx, locked ? '#a8a098' : '#faf2e2', 'center', '#07060a');

  const divY = Math.round(Hh * 0.642);
  g.fillStyle = locked ? 'rgba(96, 96, 112, 0.35)' : 'rgba(208, 168, 92, 0.38)';
  g.fillRect(padX + Math.round(W * 0.06), divY, maxW - Math.round(W * 0.12), b);

  // 3. Crisp short benefit line(s)
  const eff = t(spec.effect);
  let px = Math.max(Math.round(13 * dpr), Math.round(Hh * 0.054));
  const split = eff.length > 8 && richLine(null, eff, 0, 0, px, '#f2e8d4', '#fff4b0', true, true) > maxW ? (() => {
    const idx = eff.search(/[，·、 ]/);
    if (idx > 1 && idx < eff.length - 1) return [eff.slice(0, idx), eff.slice(idx + 1)];
    const mid = Math.ceil(eff.length / 2);
    return [eff.slice(0, mid), eff.slice(mid)];
  })() : [eff];
  for (const ln of split) {
    while (px > Math.round(10.5 * dpr) && richLine(null, ln, 0, 0, px, '#f2e8d4', '#fff4b0', true, true) > maxW) px -= 1;
  }
  const lineGap = Math.round(px * 1.28);
  const effAreaTop = Math.round(Hh * 0.668);
  const effAreaH = Math.round(Hh * 0.162);
  const startY = effAreaTop + Math.max(0, Math.round((effAreaH - split.length * lineGap) / 2));
  split.forEach((ln, i) => {
    richLine(g, ln, W / 2, startY + i * lineGap, px, locked ? '#aaa094' : '#f0e7d8', locked ? '#ccc2b4' : '#fff4b8', true, true, 'center');
  });

  // 4. Sleek 1px-rimmed Coin Price Bar at bottom
  const barH = Math.round(Hh * 0.118);
  const barY = Hh - barH - Math.round(Hh * 0.042);
  g.fillStyle = spec.disabled ? 'rgba(18, 18, 24, 0.88)' : spec.poor ? 'rgba(38, 16, 16, 0.88)' : focused ? 'rgba(48, 36, 18, 0.92)' : 'rgba(20, 17, 13, 0.88)';
  g.fillRect(padX, barY, maxW, barH);
  g.strokeStyle = spec.disabled ? '#54505c' : spec.poor ? '#c44a3c' : focused ? '#ffe28c' : '#c89642';
  g.lineWidth = b;
  g.strokeRect(padX, barY, maxW, barH);

  const midY = Math.round(barY + barH / 2);
  const pPx = Math.max(Math.round(13.5 * dpr), Math.round(barH * 0.56));
  if (spec.disabled && spec.note) {
    const nt = t(spec.note);
    let np = pPx;
    while (np > Math.round(9 * dpr) && bodyW(nt, np) > maxW - Math.round(10 * dpr)) np--;
    bodyText(g, nt, W / 2, Math.round(midY - np * 0.55), np, '#a8a09c', 'center', '#07060a');
  } else {
    const pTxt = `${spec.price}`;
    const coinSz = Math.round(pPx * 0.96);
    const gap = Math.round(6 * dpr);
    const tot = coinSz + gap + Math.ceil(bodyW(pTxt, pPx));
    const x0 = Math.round((W - tot) / 2);
    g.imageSmoothingEnabled = false;
    drawMiniIcon(g, 'coin', x0 + coinSz / 2, midY, coinSz);
    g.imageSmoothingEnabled = true;
    bodyText(g, pTxt, x0 + coinSz + gap, Math.round(midY - pPx * 0.55), pPx, spec.poor ? '#ff8474' : '#ffe694', 'left', '#07060a');
  }
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** act-199: 1-line Smoked-Bamboo Index Row face for 遗卷刀谱 left column (v3_01 — 386×86) */
export function paintManualRowFace(
  spec: { name: string; tagText: string; isNew: boolean; focused: boolean },
  w: number, h: number, rawDpr: number,
) {
  const dpr = Math.max(2, Math.round(rawDpr || 1));
  const W = Math.max(8, Math.round(w * dpr)), Hh = Math.max(8, Math.round(h * dpr)), c = makeCanvas(W, Hh), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  const s = Math.max(0.48, Math.min(2.8, Math.min(w / 386, h / 86)));
  const b = Math.max(1, Math.round(dpr));
  if (spec.focused) {
    g.fillStyle = 'rgba(58, 42, 22, 0.90)';
    g.fillRect(0, 0, W, Hh);
    g.fillStyle = 'rgba(92, 66, 30, 0.28)';
    g.fillRect(0, 0, Math.round(W * 0.56), Hh);
    const barW = Math.max(3, Math.round(5 * s * dpr));
    g.fillStyle = '#f4ce6e';
    g.fillRect(0, 0, barW, Hh);
    g.fillStyle = '#c49c50';
    g.fillRect(barW, 0, W - barW, b);
    g.fillRect(barW, Hh - b, W - barW, b);
    g.fillRect(W - b, 0, b, Hh);
    const pad = Math.max(3, Math.round(6 * s * dpr)), cr = Math.max(4, Math.round(8 * s * dpr));
    g.fillStyle = '#f0d68a';
    for (const [cx, cy, sx, sy] of [
      [barW + pad, pad, 1, 1],
      [W - pad, pad, -1, 1],
      [barW + pad, Hh - pad, 1, -1],
      [W - pad, Hh - pad, -1, -1],
    ]) {
      g.fillRect(sx > 0 ? cx : cx - cr, sy > 0 ? cy : cy - b, cr, b);
      g.fillRect(sx > 0 ? cx : cx - b, sy > 0 ? cy : cy - cr, b, cr);
    }
  } else {
    g.fillStyle = 'rgba(11, 11, 16, 0.72)';
    g.fillRect(0, 0, W, Hh);
    g.fillStyle = 'rgba(104, 86, 62, 0.62)';
    g.fillRect(0, Hh - b, W, b);
  }
  const nmRaw = t(spec.name);
  const nm = nmRaw.length === 2 && !nmRaw.includes(' ') && !/[a-zA-Z]/.test(nmRaw) ? `${nmRaw[0]}  ${nmRaw[1]}` : nmRaw;
  const ts = s < 0.92 ? Math.pow(s, 0.56) : s;
  const textX = Math.round(W * 0.288);
  const midY = Math.round(Hh / 2);
  let namePx = Math.max(Math.round(16 * dpr), Math.round(25 * ts * dpr));
  while (namePx > Math.round(12.5 * dpr) && bodyW(nm, namePx) > W * 0.45) namePx--;
  bodyText(g, nm, textX, Math.round(midY - namePx * 0.56), namePx, spec.focused ? '#fff9ea' : '#e6ddd0', 'left', '#07060a');
  if (spec.tagText) {
    const tagLoc = t(spec.tagText);
    const tp = Math.max(Math.round(13 * dpr), Math.round(17.5 * ts * dpr));
    bodyText(g, tagLoc, W - Math.round(14 * s * dpr), Math.round(midY - tp * 0.56), tp, spec.isNew ? '#8ae6ca' : '#eec062', 'right', '#07060a');
  }
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** act-149 / act-199 / act-201: Proportionally-scaled 1-line Console Index Row face for 古窑锻坊 (v3_06 — 388×68) */
export function paintWorkRowFace(
  spec: { name: string; lv: number; maxLv: number; cost: number | null; have?: number; cur: 'iron' | 'herb'; canAfford: boolean; unlocked?: boolean; equipped?: boolean; rented?: boolean; weaponId?: WeaponId; focused?: boolean },
  w: number, h: number, rawDpr: number,
) {
  const dpr = Math.min(2.5, Math.max(1.5, rawDpr || 1));
  const s = Math.max(0.48, Math.min(2.8, Math.min(w / 388, h / 68.5)));
  const W = Math.max(8, Math.round(w * dpr)), Hh = Math.max(8, Math.round(h * dpr)), c = makeCanvas(W, Hh), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  const b = Math.max(1, Math.round(dpr));
  const unlocked = spec.unlocked !== false;
  const focused = !!spec.focused;
  if (focused) {
    g.fillStyle = 'rgba(54, 38, 18, 0.90)';
    g.fillRect(0, 0, W, Hh);
    g.fillStyle = 'rgba(92, 64, 28, 0.24)';
    g.fillRect(0, 0, Math.round(W * 0.54), Hh);
    const barW = Math.max(3, Math.round(4 * s * dpr));
    g.fillStyle = '#f4ce6e';
    g.fillRect(0, 0, barW, Hh);
    g.fillStyle = '#c49c50';
    g.fillRect(barW, 0, W - barW, b);
    g.fillRect(barW, Hh - b, W - barW, b);
    g.fillRect(W - b, 0, b, Hh);
    const pad = Math.max(3, Math.round(5 * s * dpr)), cr = Math.max(4, Math.round(7 * s * dpr));
    g.fillStyle = '#f0d68a';
    for (const [cx, cy, sx, sy] of [
      [barW + pad, pad, 1, 1],
      [W - pad, pad, -1, 1],
      [barW + pad, Hh - pad, 1, -1],
      [W - pad, Hh - pad, -1, -1],
    ]) {
      g.fillRect(sx > 0 ? cx : cx - cr, sy > 0 ? cy : cy - b, cr, b);
      g.fillRect(sx > 0 ? cx : cx - b, sy > 0 ? cy : cy - cr, b, cr);
    }
  } else {
    g.fillStyle = 'rgba(10, 11, 16, 0.68)';
    g.fillRect(0, 0, W, Hh);
    g.fillStyle = 'rgba(92, 76, 54, 0.58)';
    g.fillRect(0, Hh - b, W, b);
  }

  const nmRaw = t(spec.name);
  const nm = nmRaw.length <= 4 && !nmRaw.includes(' ') && !/[a-zA-Z]/.test(nmRaw) ? [...nmRaw].join(' ') : nmRaw;
  const ts = s < 0.92 ? Math.pow(s, 0.56) : s;
  const textX = Math.round(W * 0.298);
  const midY = Math.round(Hh / 2);
  let namePx = Math.max(Math.round(14.5 * dpr), Math.round(20.5 * ts * dpr));
  while (namePx > Math.round(11.5 * dpr) && bodyW(nm, namePx) > W * 0.42) namePx--;
  bodyText(g, nm, textX, Math.round(midY - namePx * 0.56), namePx, !unlocked ? '#9c958c' : focused ? '#fff9ea' : '#ebe2d4', 'left', '#07060a');

  const rightEnd = W - Math.round(12 * s * dpr);
  const ep = Math.max(Math.round(12.5 * dpr), Math.round(16.5 * ts * dpr));
  if (spec.weaponId) {
    if (!unlocked) {
      bodyText(g, t('未夺回'), rightEnd, Math.round(midY - ep * 0.56), ep, '#9c948a', 'right', '#07060a');
    } else if (spec.rented) {
      bodyText(g, t('借试中'), rightEnd, Math.round(midY - ep * 0.56), ep, '#f0be64', 'right', '#07060a');
    } else {
      const dSz = Math.max(Math.round(6 * dpr), Math.round(10 * s * dpr));
      const dGap = Math.max(Math.round(3 * dpr), Math.round(5.5 * s * dpr));
      let dx = rightEnd - Math.round(dSz / 2);
      for (let i = 2; i >= 0; i--) {
        const lit = i < spec.lv;
        if (lit) {
          drawDiamond(g, dx, midY, dSz, '#f0d274', '#5c4218', true);
        } else {
          const half = Math.round(dSz / 2);
          g.fillStyle = '#927f60';
          g.fillRect(dx - half, midY - half, dSz, b);
          g.fillRect(dx - half, midY + half - b, dSz, b);
          g.fillRect(dx - half, midY - half, b, dSz);
          g.fillRect(dx + half - b, midY - half, b, dSz);
        }
        dx -= dSz + dGap;
      }
      if (spec.equipped) {
        bodyText(g, t('已佩'), dx - Math.round(6 * s * dpr), Math.round(midY - ep * 0.56), ep, '#ecc872', 'right', '#07060a');
      } else {
        bodyText(g, t('可佩'), dx - Math.round(6 * s * dpr), Math.round(midY - ep * 0.56), ep, '#9ae2ba', 'right', '#07060a');
      }
    }
  } else {
    const pipSz = Math.max(Math.round(5 * dpr), Math.round(8.5 * s * dpr)), pipGap = Math.max(Math.round(3 * dpr), Math.round(4.5 * s * dpr));
    let rx = rightEnd;
    if (spec.cost == null) {
      bodyText(g, t('圆满'), rx, Math.round(midY - ep * 0.56), ep, '#ecc872', 'right', '#07060a');
      rx -= Math.ceil(bodyW(t('圆满'), ep)) + Math.round(10 * s * dpr);
    } else {
      const cStr = String(spec.cost);
      const isz = Math.max(Math.round(11 * dpr), Math.round(17 * s * dpr));
      const cw = Math.ceil(bodyW(cStr, ep));
      bodyText(g, cStr, rx, Math.round(midY - ep * 0.56), ep, spec.canAfford ? '#f6e4a0' : '#ff8072', 'right', '#07060a');
      drawMiniIcon(g, spec.cur, rx - cw - Math.round(4 * s * dpr) - isz / 2, midY, isz);
      rx -= cw + Math.round(4 * s * dpr) + isz + Math.round(10 * s * dpr);
    }
    const maxP = Math.min(4, Math.max(1, spec.maxLv));
    for (let i = maxP - 1; i >= 0; i--) {
      const lit = i < spec.lv;
      const px0 = rx - pipSz;
      const py0 = Math.round(midY - pipSz / 2);
      if (lit) {
        g.fillStyle = '#eec86a';
        g.fillRect(px0, py0, pipSz, pipSz);
      } else {
        g.fillStyle = '#786e60';
        g.fillRect(px0, py0, pipSz, b); g.fillRect(px0, py0 + pipSz - b, pipSz, b);
        g.fillRect(px0, py0, b, pipSz); g.fillRect(px0 + pipSz - b, py0, b, pipSz);
      }
      rx -= pipSz + pipGap;
    }
  }
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** act-149 / act-151: clean carved stele face (复仇碑) — inline keyword icons + Hades-2 `[icon] have/need` chip */
export function paintSteleFace(
  spec: {
    name: string; yin: boolean; lv: number; effect: string; cost: number | null; have: number;
    cur: 'iron' | 'herb'; altName: string; altBadge: string;
  },
  w: number, h: number, dpr: number,
) {
  const W = Math.max(8, Math.round(w * dpr)), Hh = Math.max(8, Math.round(h * dpr)), c = makeCanvas(W, Hh), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  const padX = Math.round(7 * dpr), maxW = W - padX * 2;
  const canAfford = spec.cost != null && spec.have >= spec.cost;
  const isMax = spec.cost == null;
  const sideCol = spec.yin ? '#c6a8ff' : '#ffd87a';

  // Row 1: Crisp talent name + 3 diamonds + top-right [Q 切阴/阳] pill
  const nm = t(spec.name);
  let S = Math.max(1, Math.floor((Hh * 0.23) / PIX_H));
  const sPill = Math.max(1, Math.round(S * 0.56));
  const padP = Math.max(2, sPill * 3);
  const altPillW = pixW(spec.altBadge) * sPill + padP * 2;
  const dSz = Math.max(Math.round(8 * dpr), Math.round(Hh * 0.14));
  const dBlockW = 3 * dSz + Math.round(10 * dpr);
  while (S > 1 && pixW(nm) * S + dBlockW + altPillW + Math.round(16 * dpr) > maxW) S--;
  const topY = Math.round(Hh * 0.07);
  drawPix(g, nm, padX, topY, { scale: S, color: spec.yin ? '#ede2ff' : '#fff0c8', outline: '#08060c', align: 'left' });
  // 3 level diamonds directly next to name
  let dx = padX + pixW(nm) * S + Math.round(10 * dpr) + dSz / 2;
  const dCy = Math.round(topY + (PIX_H * S) / 2);
  for (let i = 0; i < 3; i++) {
    drawDiamond(g, dx, dCy, dSz, i < spec.lv ? sideCol : '#3a3444', i < spec.lv ? '#1c1428' : '#120f18', i < spec.lv);
    dx += dSz + Math.round(4 * dpr);
  }
  // Clickable top-right Yang/Yin flip badge
  const pH = PIX_H * sPill + padP * 2;
  const pX = W - padX - altPillW, pY = Math.round(topY + (PIX_H * S - pH) / 2);
  const flipCol = spec.yin ? '#ffd880' : '#c6a8ff';
  g.fillStyle = flipCol; g.fillRect(pX, pY, altPillW, pH);
  g.fillStyle = spec.yin ? '#282012' : '#1e1632'; g.fillRect(pX + sPill, pY + sPill, altPillW - 2 * sPill, pH - 2 * sPill);
  drawPix(g, spec.altBadge, pX + padP, pY + padP, { scale: sPill, color: flipCol, outline: null, align: 'left' });

  // Crisp divider bar
  const divY = Math.round(topY + PIX_H * S + Hh * 0.06);
  g.fillStyle = spec.yin ? '#483a6c' : '#645238';
  g.fillRect(padX, divY, maxW, Math.max(1, Math.round(dpr)));

  // Row 2: Big clear effect + stat line WITH inline pixel icons
  const effY = divY + Math.round(Hh * 0.08);
  let px = Math.max(Math.round(12 * dpr), Math.round(Hh * 0.21));
  while (px > Math.round(10 * dpr) && richLine(null, spec.effect, 0, 0, px, '#f4ecd8', '#fff4b0', true, true) > maxW) px -= 1;
  richLine(g, spec.effect, padX, effY, px, '#f4ecd8', '#fff4b0', true, true);

  // Row 3: Hades-2 `[icon] have/need` chip (left) + subtle alt-side name (right)
  const botY = Math.round(Hh * 0.72);
  const s3 = Math.max(1, Math.floor((Hh * 0.175) / PIX_H));
  const tH3 = PIX_H * s3;
  const botMid = Math.round(botY + tH3 / 2);
  if (isMax) {
    const icoSz = Math.round(tH3 * 1.0);
    drawMiniIcon(g, 'star', padX + icoSz / 2, botMid, icoSz);
    drawPix(g, '已臻满级', padX + icoSz + Math.round(4 * dpr), botY, { scale: s3, color: '#ffe082', outline: '#08060c', align: 'left' });
  } else if (spec.cost != null) {
    const cw = drawCostChip(g, spec.cur, spec.cost, spec.have, padX, botMid, s3, dpr);
    if (canAfford) {
      drawPix(g, '参悟', padX + cw + Math.round(6 * dpr), botY, { scale: s3, color: '#ffe694', outline: '#08060c', align: 'left' });
    }
  }
  const altHint = `${spec.yin ? '阳' : '阴'}：${t(spec.altName)}`;
  const altPx = Math.max(Math.round(10 * dpr), Math.round(Hh * 0.145));
  bodyText(g, altHint, W - padX, Math.round(botY + (tH3 - altPx) / 2), altPx, '#aba2b8', 'right', '#08060c');

  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** act-199 / act-201 / act-229: Proportionally-scaled Matte Obsidian-Ink 3×3 悟性牌阵 tile face:
 *  Clear 3-state separation: Active (warm gold glow + ●) vs Unlocked-Off (celadon-jade halo + bright title) vs Locked (recessed dark-iron diagonal seal hatch + dim ash title). */
export function paintArcanaFace(
  spec: {
    short: string; grasp: number; rank: number; active: boolean; unlockCost: number; have?: number; canUnlock: boolean; awakening?: boolean;
  },
  w: number, h: number, rawDpr: number,
) {
  const dpr = Math.min(2.5, Math.max(1.5, rawDpr || 1));
  const s = Math.max(0.46, Math.min(2.8, Math.min(w / 148, h / 158)));
  const W = Math.max(8, Math.round(w * dpr)), Hh = Math.max(8, Math.round(h * dpr)), c = makeCanvas(W, Hh), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  const unlocked = spec.rank > 0;
  const pad = Math.max(Math.round(5 * dpr), Math.round(10 * s * dpr));
  const b = Math.max(1, Math.round(dpr));

  if (spec.active) {
    g.fillStyle = 'rgba(58, 44, 18, 0.48)';
    g.fillRect(0, 0, W, Hh);
    g.fillStyle = 'rgba(210, 162, 72, 0.16)';
    g.fillRect(0, 0, W, Math.round(Hh * 0.36));
    const rg = g.createRadialGradient(W * 0.5, Hh * 0.48, W * 0.06, W * 0.5, Hh * 0.48, W * 0.48);
    rg.addColorStop(0, 'rgba(250, 210, 108, 0.24)');
    rg.addColorStop(1, 'rgba(250, 210, 108, 0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, W, Hh);
  } else if (unlocked) {
    // Subtle celadon-jade illumination behind unlocked-off 3D relics so owned tiles read as alive & ready!
    const rg = g.createRadialGradient(W * 0.5, Hh * 0.48, W * 0.05, W * 0.5, Hh * 0.48, W * 0.46);
    rg.addColorStop(0, 'rgba(104, 198, 148, 0.20)');
    rg.addColorStop(1, 'rgba(104, 198, 148, 0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, W, Hh);
  } else {
    // Deep recessed obsidian-ash veil + subtle 45° iron hatch lines so locked tiles look immediately sealed
    g.fillStyle = 'rgba(4, 5, 8, 0.80)';
    g.fillRect(0, 0, W, Hh);
    g.save();
    g.strokeStyle = 'rgba(116, 126, 148, 0.11)';
    g.lineWidth = Math.max(1, Math.round(1.2 * dpr));
    const step = Math.max(8, Math.round(11 * s * dpr));
    g.beginPath();
    for (let x = -Hh; x < W + Hh; x += step) {
      g.moveTo(x, Hh);
      g.lineTo(x + Hh, 0);
    }
    g.stroke();
    g.restore();
    // Subtle recessed inner iron frame
    const ins = Math.max(3, Math.round(4 * s * dpr));
    g.fillStyle = 'rgba(78, 86, 104, 0.26)';
    g.fillRect(ins, ins, W - ins * 2, b);
    g.fillRect(ins, Hh - ins - b, W - ins * 2, b);
    g.fillRect(ins, ins, b, Hh - ins * 2);
    g.fillRect(W - ins - b, ins, b, Hh - ins * 2);
  }

  // 1. Top-left clean unboxed ◆grasp
  const ts = s < 0.92 ? Math.pow(s, 0.56) : s;
  const gPx = Math.max(Math.round(12.5 * dpr), Math.round(17 * ts * dpr));
  const gMidY = pad + Math.round(gPx * 0.48);
  const dR = Math.max(3, Math.round(5 * s * dpr));
  const dCx = pad + dR;
  g.fillStyle = !unlocked ? '#4c525e' : spec.awakening ? '#f2cf6a' : '#8ef0b2';
  for (let dy = -dR; dy <= dR; dy++) {
    const sp = dR - Math.abs(dy);
    g.fillRect(dCx - sp, gMidY + dy, sp * 2 + 1, 1);
  }
  const gTxt = String(spec.grasp);
  bodyText(g, gTxt, dCx + dR + Math.round(5 * s * dpr), Math.round(gMidY - gPx * 0.56), gPx, !unlocked ? '#626876' : '#f4eee0', 'left', '#07060a');

  // 2. Top-right: warm gold dot ● when Active, crisp jade open ring ○ when Unlocked-Off (Locked uses prominent foreground padlock medallion!)
  if (spec.active) {
    const dotR = Math.max(3, Math.round(4.8 * s * dpr));
    const cx = W - pad - dotR, cy = gMidY;
    g.fillStyle = '#fae082';
    for (let dy = -dotR; dy <= dotR; dy++) {
      const sp = Math.round(Math.sqrt(Math.max(0, dotR * dotR - dy * dy)));
      g.fillRect(cx - sp, cy + dy, sp * 2 + 1, 1);
    }
  } else if (unlocked) {
    const dotR = Math.max(3, Math.round(4.4 * s * dpr));
    const cx = W - pad - dotR, cy = gMidY;
    g.strokeStyle = '#7ec89e';
    g.lineWidth = Math.max(1.4, 1.5 * dpr);
    g.beginPath();
    g.arc(cx, cy, dotR, 0, Math.PI * 2);
    g.stroke();
  }

  // 3. Bottom centered 2-char name
  const nm = t(spec.short);
  let namePx = Math.max(Math.round(14 * dpr), Math.round(19.5 * ts * dpr));
  while (namePx > Math.round(11 * dpr) && bodyW(nm, namePx) > W - Math.round(8 * dpr)) namePx--;
  const yName = Hh - Math.round(namePx * 1.12) - Math.max(Math.round(4 * dpr), Math.round(7 * s * dpr));
  const nameCol = !unlocked ? '#646a76' : spec.active ? '#fff8e4' : '#edf2ea';
  bodyText(g, nm, W / 2, yName, namePx, nameCol, 'center', '#07060a');

  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** act-229: Foreground pixel-art forged-iron padlock medallion rendered IN FRONT OF locked 3D arcana relics so sealed state reads in 0.1s! */
export function paintArcanaLockOverlay(canUnlock: boolean, w: number, h: number, rawDpr: number) {
  const dpr = Math.min(2.5, Math.max(1.5, rawDpr || 1));
  const s = Math.max(0.46, Math.min(2.8, Math.min(w / 148, h / 158)));
  const W = Math.max(8, Math.round(w * dpr)), Hh = Math.max(8, Math.round(h * dpr));
  const c = makeCanvas(W, Hh), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  const b = Math.max(1, Math.round(dpr));

  // Center of the 3D icon socket (slightly above vertical center, matching arcanaLayout SY = 0.04)
  const cx = Math.round(W * 0.5);
  const cy = Math.round(Hh * 0.47);

  // Subtle horizontal sealed-iron wing lines flanking the central padlock medallion
  const medW = Math.max(Math.round(28 * dpr), Math.round(42 * s * dpr));
  const medH = Math.max(Math.round(30 * dpr), Math.round(44 * s * dpr));
  const wingLen = Math.round(W * 0.16);
  const wingY = cy;
  g.fillStyle = canUnlock ? 'rgba(116, 218, 156, 0.42)' : 'rgba(130, 140, 162, 0.34)';
  g.fillRect(Math.round(cx - medW * 0.5 - wingLen - 3 * dpr), wingY, wingLen, b);
  g.fillRect(Math.round(cx + medW * 0.5 + 3 * dpr), wingY, wingLen, b);

  // Compact chamfered obsidian medallion backing behind the padlock
  const mx = Math.round(cx - medW * 0.5);
  const my = Math.round(cy - medH * 0.5);
  const ch = Math.max(3, Math.round(5 * s * dpr));
  g.beginPath();
  g.moveTo(mx + ch, my);
  g.lineTo(mx + medW - ch, my);
  g.lineTo(mx + medW, my + ch);
  g.lineTo(mx + medW, my + medH - ch);
  g.lineTo(mx + medW - ch, my + medH);
  g.lineTo(mx + ch, my + medH);
  g.lineTo(mx, my + medH - ch);
  g.lineTo(mx, my + ch);
  g.closePath();
  g.fillStyle = 'rgba(8, 9, 14, 0.88)';
  g.fill();
  g.strokeStyle = canUnlock ? '#7ce2a4' : '#8c96ab';
  g.lineWidth = Math.max(1.5, 1.6 * dpr);
  g.stroke();

  // Bold crisp 11×13 pixel-art forged-iron padlock centered inside the medallion
  const u = Math.max(2, Math.round((medH * 0.64) / 13));
  const x0 = Math.round(cx - 5.5 * u);
  const y0 = Math.round(cy - 6.5 * u);
  const R = (rx: number, ry: number, rw: number, rh: number, col: string) => {
    g.fillStyle = col;
    g.fillRect(x0 + rx * u, y0 + ry * u, rw * u, rh * u);
  };
  const shackleHi = canUnlock ? '#c8ffe0' : '#d6dfee';
  const shackleMid = canUnlock ? '#74d89c' : '#96a2b8';
  const bodyHi = canUnlock ? '#a4ecc0' : '#bcc6d8';
  const bodyMid = canUnlock ? '#4e9c70' : '#788296';
  const bodyLo = canUnlock ? '#2c5c42' : '#4a5060';
  // Outer ink outline
  R(2, 0, 7, 6, '#07080c');
  R(0, 5, 11, 8, '#07080c');
  // Shackle arch
  R(3, 1, 5, 1, shackleHi);
  R(2, 2, 2, 4, shackleMid);
  R(7, 2, 2, 4, shackleMid);
  R(2, 2, 1, 3, shackleHi);
  R(4, 2, 3, 3, '#0a0b10');
  // Padlock body
  R(1, 6, 9, 6, bodyMid);
  R(1, 6, 9, 1, bodyHi);
  R(1, 7, 1, 4, bodyHi);
  R(1, 11, 9, 1, bodyLo);
  R(9, 7, 1, 4, bodyLo);
  // Crisp keyhole
  R(5, 8, 1, 2, '#0c0d14');
  R(4, 8, 3, 1, '#0c0d14');
  R(5, 10, 1, 1, '#1a1e28');

  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** act-185: Ultra-clean Ancient Lantern showcase plaque face — ONLY item name + minimal status badge (已用 / 试穿 / dot / 🔥N). Zero prose clutter! */
export function paintLanternFace(
  spec: { name: string; unlocked: boolean; active: boolean; trial?: boolean; lanternAt: number; col: string },
  w: number, h: number, dpr: number,
) {
  const W = Math.max(8, Math.round(w * dpr)), Hh = Math.max(8, Math.round(h * dpr)), c = makeCanvas(W, Hh), g = c.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;
  const maxW = W - Math.round(10 * dpr);
  const nm = t(spec.name);
  let S = Math.max(1, Math.floor((Hh * 0.42) / PIX_H));
  while (S > 1 && pixW(nm) * S > maxW) S--;
  const yName = Math.round(Hh * 0.14);
  const nameCol = !spec.unlocked && !spec.trial ? '#8c848c' : spec.active ? '#fff2b0' : '#f4e8d2';
  drawPix(g, nm, W / 2, yName, { scale: S, color: nameCol, outline: '#08060c', align: 'center' });

  const row2Y = Math.round(yName + PIX_H * S + (Hh - (yName + PIX_H * S)) * 0.54);
  const s2 = Math.max(1, Math.floor((Hh * 0.28) / PIX_H));
  const tH2 = PIX_H * s2;
  const bdr = Math.max(1, Math.round(dpr));

  if (spec.active) {
    const lbl = t(spec.trial ? '试穿' : '已用');
    const pw = pixW(lbl) * s2 + Math.round(12 * dpr);
    const ph = tH2 + Math.round(5 * dpr);
    const px = Math.round((W - pw) / 2), py = Math.round(row2Y - ph / 2);
    g.fillStyle = spec.trial ? '#ffd868' : '#e4523c';
    g.fillRect(px, py, pw, ph);
    g.fillStyle = spec.trial ? '#32220c' : '#2a0d0a';
    g.fillRect(px + bdr, py + bdr, pw - 2 * bdr, ph - 2 * bdr);
    drawPix(g, lbl, W / 2, Math.round(row2Y - tH2 / 2), { scale: s2, color: spec.trial ? '#fff2a8' : '#ffe0a8', outline: null, align: 'center' });
  } else if (spec.unlocked) {
    const dot = Math.max(4, Math.round(6 * dpr));
    g.fillStyle = '#08060c'; g.fillRect(Math.round(W / 2 - dot / 2) - 1, Math.round(row2Y - dot / 2) - 1, dot + 2, dot + 2);
    g.fillStyle = '#78e8a8'; g.fillRect(Math.round(W / 2 - dot / 2), Math.round(row2Y - dot / 2), dot, dot);
  } else {
    const num = String(spec.lanternAt);
    const fSz = Math.round(tH2 * 1.05);
    const gap = Math.round(4 * dpr);
    const tot = fSz + gap + pixW(num) * s2;
    const x0 = Math.round((W - tot) / 2);
    drawMiniIcon(g, 'fire', x0 + fSz / 2, row2Y, fSz);
    drawPix(g, num, x0 + fSz + gap, Math.round(row2Y - tH2 / 2), { scale: s2, color: '#d8b478', outline: '#08060c', align: 'left' });
  }
  const tex = new THREE.CanvasTexture(c as HTMLCanvasElement); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
