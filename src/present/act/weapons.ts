// 文家四柄名刀系统（act-125，11-21 用户拍板）：
//   每柄名刀改变：① 3.5cm 精细体素刀身模型与刀光配色 ② 普攻连段节奏/段数/范围/霸体/击退 ③ 藏锋拔刀或飞镖联动特技 ④ 冯铁臂处 1→3 阶淬炼机制。
//   所有名刀与现有 4 基础键（斩/冲/跳/镖）和 12 本局内刀谱完全兼容。
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { CELL } from '../bestiary/kit';
import type { Profile } from './profile';

export type WeaponId = 'hanshan' | 'thunder' | 'frost' | 'blunt';
export type CutPose = 'k1' | 'k2' | 'k3' | 'k4' | 'k5';
export type StanceMode = 'dash' | 'cleave' | 'detonate' | 'flash';

export interface WeaponCut {
  /** which existing hero pose animation drives this step */
  pose: CutPose;
  durMul: number;
  dmgMul: number;
  rangeAdd: number;
  halfMul: number;
  knockMul: number;
  lungeMul: number;
  poiseMul: number;
  qiMul: number;
  heavy: boolean;
  /** cannot be staggered during active swing */
  hyperArmor?: boolean;
  /** frost blade: automatically plants an ice shadow-pin on struck enemies */
  pin?: boolean;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  title: string;
  /** story boss flag required to unlock, or null if unlocked from the start */
  unlockBoss: string | null;
  unlockHint: string;
  summary: string;
  special: string;
  ult: { name: string; seal: string; summary: string };
  forgeCosts: [number, number, number];
  forgeDesc: [string, string, string];
  col: string;
  hex: number;
  glyph: string[];
  stanceMode: StanceMode;
  parryWinMul: number;
  zeroCancelCharge?: boolean;
  /** Whether this blade natively grants aerial double jump (寒山 / 霜鳞) */
  doubleJump: boolean;
  /** Whether dashing mid-combo natively preserves the combo chain (霜鳞 / 无锋) */
  keepComboDash: boolean;
  /** Damage reduction ratio while executing hyper-armored swings (e.g. 0.35 = -35% dmg) */
  armorDr?: number;
  pal: { light: string; heavy: string; iai: string };
  cuts: WeaponCut[];
}

export const WEAPON_ORDER: WeaponId[] = ['hanshan', 'thunder', 'frost', 'blunt'];

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  hanshan: {
    id: 'hanshan',
    name: '寒山旧刀',
    title: '五段连环 · 二段轻功',
    unlockBoss: null,
    unlockHint: '初始佩刀',
    summary: '五段连环均衡，自带空中二段跳',
    special: '藏锋蓄势出箭步斩，迎敌可借势破招',
    ult: { name: '不见刀', seal: '寒山', summary: '烟身残影穿梭群敌，收刀八段齐爆' },
    forgeCosts: [25, 50, 85],
    forgeDesc: ['末刀自带窄月牙刀光', '识破成功额外回半格真气', '全招积攒杀意 +20%'],
    col: '#e8e0d0',
    hex: 0xd8d0c0,
    glyph: [
      '........##',
      '.......###',
      '......###.',
      '.....###..',
      '....###...',
      '...###....',
      '..o##.....',
      '.oo#......',
      'oo........',
      'o.........',
    ],
    stanceMode: 'dash',
    parryWinMul: 1,
    doubleJump: true,
    keepComboDash: false,
    pal: { light: 'light', heavy: 'heavy', iai: 'iai' },
    cuts: [
      { pose: 'k1', durMul: 1.08, dmgMul: 1.05, rangeAdd: 0, halfMul: 1, knockMul: 1, lungeMul: 1, poiseMul: 1, qiMul: 1, heavy: false },
      { pose: 'k2', durMul: 1.08, dmgMul: 1.05, rangeAdd: 0, halfMul: 1, knockMul: 1, lungeMul: 1, poiseMul: 1, qiMul: 1, heavy: false },
      { pose: 'k3', durMul: 1.06, dmgMul: 1.06, rangeAdd: 0, halfMul: 1, knockMul: 1, lungeMul: 1, poiseMul: 1, qiMul: 1, heavy: false },
      { pose: 'k4', durMul: 1.06, dmgMul: 1.06, rangeAdd: 0, halfMul: 1, knockMul: 1, lungeMul: 1, poiseMul: 1, qiMul: 1, heavy: false },
      { pose: 'k5', durMul: 1.08, dmgMul: 1.08, rangeAdd: 0, halfMul: 1, knockMul: 1, lungeMul: 1, poiseMul: 1, qiMul: 1, heavy: true },
    ],
  },
  thunder: {
    id: 'thunder',
    name: '惊雷陌刀',
    title: '三段霸体 · 沉重裂阵',
    unlockBoss: 'ch1_boss_after',
    unlockHint: '斩第一关石雷夺回',
    summary: '三段沉重裂阵，后两刀霸体减伤且强击飞',
    special: '藏锋变招「裂阵斩」：原地劈出六米雷裂冲击波破盾',
    ult: { name: '天雷裂岳', seal: '惊雷', summary: '纵身重劈裂地成渊，三道落雷碎盾破势' },
    forgeCosts: [28, 56, 95],
    forgeDesc: ['重斩击飞撞墙伤害翻倍', '裂阵斩命中额外召天雷轰击', '藏锋蓄力期间受到伤害 -40%'],
    col: '#ffd066',
    hex: 0xf4b838,
    glyph: [
      '.......###',
      '......####',
      '.....####.',
      '....####..',
      '...####...',
      '..####....',
      '.oo##.....',
      'ooo.......',
      'oo........',
      '..........',
    ],
    stanceMode: 'cleave',
    parryWinMul: 1,
    doubleJump: false,
    keepComboDash: false,
    armorDr: 0.35,
    pal: { light: 'thunder_light', heavy: 'thunder_heavy', iai: 'thunder_heavy' },
    cuts: [
      { pose: 'k1', durMul: 1.42, dmgMul: 1.32, rangeAdd: 0.65, halfMul: 1.24, knockMul: 1.65, lungeMul: 0.90, poiseMul: 1.55, qiMul: 1.25, heavy: true },
      { pose: 'k2', durMul: 1.48, dmgMul: 1.48, rangeAdd: 0.75, halfMul: 1.30, knockMul: 1.85, lungeMul: 0.96, poiseMul: 1.80, qiMul: 1.38, heavy: true, hyperArmor: true },
      { pose: 'k5', durMul: 1.32, dmgMul: 1.62, rangeAdd: 0.88, halfMul: 1.35, knockMul: 2.40, lungeMul: 1.18, poiseMul: 2.15, qiMul: 1.55, heavy: true, hyperArmor: true },
    ],
  },
  frost: {
    id: 'frost',
    name: '霜鳞短刃',
    title: '六段疾风 · 轻功游身',
    unlockBoss: 'ch2_boss_after',
    unlockHint: '斩第二关阎虎夺回',
    summary: '六段疾风快刀，自带二段跳且冲刺不断连',
    special: '藏锋变招「追霜」：瞬穿引爆沿途所有影针与飞镖',
    ult: { name: '千霜影杀', seal: '霜鳞', summary: '十二影针成网钉敌，寒影瞬斩齐爆霜晶' },
    forgeCosts: [28, 56, 95],
    forgeDesc: ['飞镖装填速度 +25%', '引爆影针附带寒气减速', '单次引爆三枚以上立刻刷新冲刺'],
    col: '#88e8ff',
    hex: 0x62d6f8,
    glyph: [
      '.........#',
      '........##',
      '.......##.',
      '......##..',
      '.....##...',
      '....##....',
      '...o#.....',
      '..oo......',
      '.o........',
      '..........',
    ],
    stanceMode: 'detonate',
    parryWinMul: 1,
    doubleJump: true,
    keepComboDash: true,
    pal: { light: 'frost_light', heavy: 'frost_heavy', iai: 'frost_heavy' },
    cuts: [
      { pose: 'k1', durMul: 0.78, dmgMul: 0.78, rangeAdd: -0.08, halfMul: 0.96, knockMul: 0.65, lungeMul: 1.05, poiseMul: 0.85, qiMul: 0.85, heavy: false },
      { pose: 'k2', durMul: 0.78, dmgMul: 0.80, rangeAdd: -0.08, halfMul: 0.96, knockMul: 0.65, lungeMul: 1.05, poiseMul: 0.85, qiMul: 0.85, heavy: false },
      { pose: 'k4', durMul: 0.82, dmgMul: 0.84, rangeAdd: 0.14, halfMul: 0.95, knockMul: 0.70, lungeMul: 1.14, poiseMul: 0.95, qiMul: 1.0, heavy: false, pin: true },
      { pose: 'k1', durMul: 0.76, dmgMul: 0.82, rangeAdd: -0.04, halfMul: 1.0, knockMul: 0.65, lungeMul: 1.08, poiseMul: 0.85, qiMul: 0.85, heavy: false },
      { pose: 'k3', durMul: 0.80, dmgMul: 0.90, rangeAdd: 0.12, halfMul: 1.0, knockMul: 0.88, lungeMul: 0.82, poiseMul: 1.0, qiMul: 1.0, heavy: false },
      { pose: 'k5', durMul: 0.82, dmgMul: 1.02, rangeAdd: 0.16, halfMul: 1.0, knockMul: 1.1, lungeMul: 1.15, poiseMul: 1.15, qiMul: 1.15, heavy: true, pin: true },
    ],
  },
  blunt: {
    id: 'blunt',
    name: '无锋断刃',
    title: '厚重两式 · 游身一闪',
    unlockBoss: 'ch3_boss_after',
    unlockHint: '斩第三关封寒夺回',
    summary: '两段厚重劈斩，冲刺不断连且出刀随时可藏锋',
    special: '识破判定加宽 40%，识破或完美闪避立得赤金「听声一闪」',
    ult: { name: '听声 · 一念斩', seal: '无锋', summary: '黑白水墨凝滞一瞬，心眼锁定满倍一字居合' },
    forgeCosts: [30, 60, 100],
    forgeDesc: ['识破成功震慑周身敌兵失衡', '一闪斩杀立续下一次一闪', '绝技伤害 +25%'],
    col: '#ff9668',
    hex: 0xf2683c,
    glyph: [
      '......####',
      '.....#####',
      '....#####.',
      '...#####..',
      '..#####...',
      '.oo###....',
      'ooo#......',
      'oo........',
      '..........',
      '..........',
    ],
    stanceMode: 'flash',
    parryWinMul: 1.4,
    zeroCancelCharge: true,
    doubleJump: false,
    keepComboDash: true,
    pal: { light: 'blunt_light', heavy: 'blunt_flash', iai: 'blunt_flash' },
    cuts: [
      { pose: 'k1', durMul: 1.16, dmgMul: 1.02, rangeAdd: 0.08, halfMul: 1.02, knockMul: 0.82, lungeMul: 0.92, poiseMul: 1.25, qiMul: 1.25, heavy: false },
      { pose: 'k2', durMul: 1.18, dmgMul: 1.14, rangeAdd: 0.14, halfMul: 1.10, knockMul: 1.05, lungeMul: 0.86, poiseMul: 1.45, qiMul: 1.40, heavy: true },
    ],
  },
};

export function weaponDef(id?: string | null): WeaponDef {
  return (id && id in WEAPONS ? WEAPONS[id as WeaponId] : WEAPONS.hanshan);
}

export function isWeaponUnlocked(p: Profile, id: WeaponId, allUnlocked = false): boolean {
  if (allUnlocked || id === 'hanshan') return true;
  const w = WEAPONS[id];
  if (!w.unlockBoss) return true;
  if (p.seen[w.unlockBoss] || p.wins > 0) return true;
  if ((p.weaponLv?.[id] ?? 0) > 0) return true;
  return false;
}

export function weaponLevel(p: Profile, id: WeaponId): number {
  return Math.max(0, Math.min(3, Math.floor(p.weaponLv?.[id] ?? 0)));
}

export function weaponNextCost(p: Profile, id: WeaponId): number | null {
  const lv = weaponLevel(p, id);
  return WEAPONS[id].forgeCosts[lv] ?? null;
}

export function canForgeWeapon(p: Profile, id: WeaponId, allUnlocked = false): boolean {
  if (!isWeaponUnlocked(p, id, allUnlocked)) return false;
  const cost = weaponNextCost(p, id);
  return cost !== null && p.iron >= cost;
}

export function hasAnyWeaponForgeable(p: Profile, allUnlocked = false): boolean {
  return WEAPON_ORDER.some(id => canForgeWeapon(p, id, allUnlocked));
}

export function forgeWeapon(p: Profile, id: WeaponId, allUnlocked = false): boolean {
  if (!canForgeWeapon(p, id, allUnlocked)) return false;
  const cost = weaponNextCost(p, id)!;
  p.iron -= cost;
  if (!p.weaponLv) p.weaponLv = {};
  p.weaponLv[id] = weaponLevel(p, id) + 1;
  return true;
}

export function equippedWeapon(p: Profile, allUnlocked = false): WeaponId {
  const cur = (p.weapon && p.weapon in WEAPONS ? p.weapon : 'hanshan') as WeaponId;
  return isWeaponUnlocked(p, cur, allUnlocked) ? cur : 'hanshan';
}

export function equipWeapon(p: Profile, id: WeaponId, allUnlocked = false): boolean {
  if (!isWeaponUnlocked(p, id, allUnlocked)) return false;
  p.weapon = id;
  return true;
}

/** Steam buy-to-play: Hades-style 「淬锋契机」 (Dark Thirst) rotating +25% iron/herb bonus among unlocked weapons once 2+ blades are reclaimed. */
export function thirstWeapon(p: Profile, allUnlocked = false): WeaponId | null {
  const unlocked = WEAPON_ORDER.filter(id => isWeaponUnlocked(p, id, allUnlocked));
  if (unlocked.length < 2) return null;
  const idx = Math.abs(Math.floor(p.runs ?? 0)) % unlocked.length;
  return unlocked[idx];
}

export interface WeaponVoxelPalette {
  gripDark: number;
  gripWrap: number;
  metalDark: number;
  metalMid: number;
  metalLight: number;
  tasselDark: number;
  tasselMid: number;
  tasselLight: number;
}

/**
 * Canonical 3.5 cm fine-voxel hilt, ring-pommel & silk-tassel palettes for all 4 Wen-family blades.
 * `hanshan` matches Liu Bai's in-hand blade (`heroineFine.ts` / `vox/fine_white.vox` / `vox/fine_hat.vox`) voxel-for-voxel.
 */
export const WEAPON_VOXEL_PALETTE: Record<WeaponId, WeaponVoxelPalette> = {
  hanshan: {
    gripDark: 0x181922, gripWrap: 0x2c2f3f,
    metalDark: 0x2a2e38, metalMid: 0x464c5a, metalLight: 0x6c7486,
    tasselDark: 0x7c1c1a, tasselMid: 0xbc322b, tasselLight: 0xdc4a3e,
  },
  thunder: {
    gripDark: 0x1e1916, gripWrap: 0x8c6226,
    metalDark: 0x7a541c, metalMid: 0xc89234, metalLight: 0xffe07a,
    tasselDark: 0x8e2c18, tasselMid: 0xd88824, tasselLight: 0xffdc72,
  },
  frost: {
    gripDark: 0x1c2836, gripWrap: 0x3f647e,
    metalDark: 0x6b92a8, metalMid: 0xb8dde8, metalLight: 0xebfcff,
    tasselDark: 0x2b6288, tasselMid: 0x6cd8f8, tasselLight: 0xe6fcff,
  },
  blunt: {
    gripDark: 0x1a171c, gripWrap: 0x6b281c,
    metalDark: 0x28262e, metalMid: 0x48444a, metalLight: 0x7a7682,
    tasselDark: 0x541816, tasselMid: 0xa83222, tasselLight: 0xe86c42,
  },
};

type BoxWriter = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => void;

/** Paint 3.5 cm hilt (cord grip + hollow Han ring-pommel + blade collar) in `weapon`-bone local space (-7, 19, 1). */
export function paintWeaponHilt(box: BoxWriter, id: WeaponId) {
  const p = WEAPON_VOXEL_PALETTE[id];
  // Cord-wrapped grip (z = -4..2 in weapon-bone local space; world z = -3..3)
  box(-1, -1, -4, -1, 0, 2, p.gripDark);
  box(-1, -1, -2, -1, 0, -2, p.gripWrap);
  box(-1, -1, 0, -1, 0, 0, p.gripWrap);
  // Hollow square Han ring-pommel (`环首`, z = -8..-5; world z = -7..-4)
  box(-1, -2, -8, -1, -2, -5, p.metalDark);
  box(-1, 1, -8, -1, 1, -5, p.metalLight);
  box(-1, -1, -8, -1, 0, -8, p.metalMid);
  box(-1, -1, -5, -1, 0, -5, p.metalMid);
  // Heavy-blade reinforcement on pommel ring for 惊雷陌刀 & 无锋断刃
  if (id === 'thunder') {
    box(-1, -2, -9, -1, 1, -9, p.metalMid);
    box(-1, 1, -9, -1, 1, -9, p.metalLight);
  } else if (id === 'blunt') {
    box(-1, -2, -8, 0, -2, -5, p.metalDark);
    box(-1, 1, -8, 0, 1, -5, p.metalMid);
    box(0, -1, -8, 0, 0, -8, p.metalDark);
    box(0, -1, -5, 0, 0, -5, p.metalDark);
  }
  // Collar (`吞口`, z = 3; world z = 4, flush against blade guard at weapon z = 4 / blade z = -1)
  box(-1, -2, 3, -1, -2, 3, p.metalDark);
  box(-1, -1, 3, -1, 0, 3, p.metalMid);
  box(-1, 1, 3, -1, 1, 3, p.metalLight);
}

/** Paint 3.5 cm cross-guard + blade in `blade`-bone local space (-7, 19, 6). */
export function paintWeaponBlade(box: BoxWriter, id: WeaponId) {
  const p = WEAPON_VOXEL_PALETTE[id];
  if (id === 'hanshan') {
    // 寒山旧刀: exact match to heroineFine.ts / fine_white.vox / fine_hat.vox (3×5 dark-iron guard + 3-tone cold steel chisel blade)
    box(-2, -3, -1, 0, -3, -1, p.metalDark);
    box(-2, -2, -1, 0, 0, -1, p.metalMid);
    box(-2, 1, -1, 0, 1, -1, p.metalLight);
    box(-1, -2, 0, -1, -2, 26, 0xf4f8ff);
    box(-1, -1, 0, -1, -1, 26, 0xbecad8);
    box(-1, 0, 0, -1, 0, 26, 0x525c6e);
    box(-1, -1, 27, -1, 0, 28, 0xf4f8ff);
    box(-1, 0, 29, -1, 0, 29, 0xf4f8ff);
  } else if (id === 'thunder') {
    // 惊雷陌刀: longer (42 cells = 1.47m) & wider heavy dark-iron blade with golden lightning spine & gilded bronze guard
    box(-2, -3, -1, 1, -3, -1, p.metalDark);
    box(-2, -2, -1, 1, 0, -1, p.metalMid);
    box(-2, 1, -1, 1, 1, -1, p.metalLight);
    box(-1, -3, 0, -1, -2, 42, 0xfdf6d8);
    box(-1, -1, 0, -1, 0, 41, 0x3b3f52);
    box(-1, 1, 0, -1, 1, 38, 0xe8b238);
    for (let z = 6; z <= 34; z += 7) box(-1, 0, z, -1, 0, z + 1, 0xffe07a);
    box(-1, -2, 42, -1, 0, 43, 0xfff8e2);
  } else if (id === 'frost') {
    // 霜鳞短刃: sleek shorter (24 cells = 0.84m) icy-cyan jade-guard swift blade
    box(-1, -2, -1, 0, -2, -1, p.metalDark);
    box(-1, -1, -1, 0, -1, -1, p.metalMid);
    box(-1, 0, -1, 0, 0, -1, p.metalLight);
    box(-1, -2, 0, -1, -2, 24, 0xebfcff);
    box(-1, -1, 0, -1, -1, 23, 0x6cd8f8);
    box(-1, 0, 0, -1, 0, 20, 0x2b6288);
    box(-1, -1, 24, -1, -1, 25, 0xffffff);
  } else {
    // 无锋断刃: thick heavy squared-off broken iron slab (27 cells) with deep crimson-gold fuller glint
    box(-2, -3, -1, 1, -3, -1, p.metalDark);
    box(-2, -2, -1, 1, 0, -1, p.metalMid);
    box(-2, 1, -1, 1, 1, -1, p.metalLight);
    box(-1, -3, 0, 0, 1, 25, 0x36343c);
    box(-1, -3, 0, -1, -2, 26, 0x625e6a);
    box(-1, 1, 0, 0, 1, 24, 0x4a4854);
    box(-1, -3, 26, -1, 0, 27, 0x7a7682);
    box(-1, -1, 3, -1, -1, 22, 0xd86238);
  }
}

/** Paint 3.5 cm silk tassel hanging off the ring-pommel in `weapon`-bone local space (-7, 19, 1). */
export function paintWeaponTassel(box: BoxWriter, id: WeaponId, mode: 'hand' | 'rack' | 'flat' = 'hand') {
  const p = WEAPON_VOXEL_PALETTE[id];
  if (mode === 'rack') {
    // Upright rack display: blade stands along +Y (weapon +Z → world +Y), so tassel drapes cleanly over the cradle side
    box(-1, -3, -7, -1, -3, -6, p.tasselLight);
    box(-1, -4, -8, -1, -4, -7, p.tasselMid);
    box(-1, -5, -9, -1, -4, -8, p.tasselMid);
    box(-1, -5, -10, -1, -5, -9, p.tasselDark);
    return;
  }
  if (mode === 'flat') {
    // Laid flat on flagstones: tassel trails gently off the ring-pommel on the stone plane
    box(-1, -3, -8, -1, -3, -7, p.tasselLight);
    box(-1, -4, -9, -1, -3, -8, p.tasselMid);
    box(-1, -5, -10, -1, -4, -9, p.tasselDark);
    return;
  }
  // Exact match to heroineFine.ts `swTassel` (world x=-8, y=12..16, z=-6..-5 → weapon local x=-1, y=-7..-3, z=-7..-6)
  box(-1, -7, -7, -1, -7, -6, p.tasselDark);
  box(-1, -6, -7, -1, -5, -6, p.tasselMid);
  box(-1, -4, -7, -1, -3, -6, p.tasselLight);
}

const HERO_BLADE_CACHE = new Map<WeaponId, THREE.Mesh[]>();
const HERO_HILT_CACHE = new Map<WeaponId, THREE.Mesh[]>();
const HERO_TASSEL_CACHE = new Map<WeaponId, THREE.Mesh[]>();
const FULL_WEAPON_CACHE = new Map<string, THREE.Mesh[]>();

function cloneCachedGroup(ms: THREE.Mesh[], name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  for (const m of ms) {
    const c = new THREE.Mesh(m.geometry, m.material);
    c.castShadow = true;
    g.add(c);
  }
  return g;
}

const WEAPON_MAT_OPTS = { rim: 0.72, self: 0.14, edge: 0.10, ground: false } as const;

/** Build a 3.5 cm fine-voxel blade replacement mesh in the exact local space of heroineFine's `blade` bone (-7, 19, 6). */
export function buildHeroBladeMesh(id: WeaponId): THREE.Group {
  let ms = HERO_BLADE_CACHE.get(id);
  if (!ms) {
    const w = new VoxWorld(CELL / 2);
    paintWeaponBlade((x0, y0, z0, x1, y1, z1, c) => w.box(x0, y0, z0, x1, y1, z1, c), id);
    ms = w.build(WEAPON_MAT_OPTS);
    HERO_BLADE_CACHE.set(id, ms);
  }
  return cloneCachedGroup(ms, 'customWeaponBlade');
}

/** Build a 3.5 cm fine-voxel hilt + hollow ring-pommel + collar mesh in the exact local space of heroineFine's `weapon` bone (-7, 19, 1). */
export function buildHeroHiltMesh(id: WeaponId): THREE.Group {
  let ms = HERO_HILT_CACHE.get(id);
  if (!ms) {
    const w = new VoxWorld(CELL / 2);
    paintWeaponHilt((x0, y0, z0, x1, y1, z1, c) => w.box(x0, y0, z0, x1, y1, z1, c), id);
    ms = w.build(WEAPON_MAT_OPTS);
    HERO_HILT_CACHE.set(id, ms);
  }
  return cloneCachedGroup(ms, 'customWeaponHilt');
}

/** Build a 3.5 cm fine-voxel silk tassel mesh in the exact local space of heroineFine's `swTassel` bone (-7.5, 17, -5.5). */
export function buildHeroTasselMesh(id: WeaponId): THREE.Group {
  let ms = HERO_TASSEL_CACHE.get(id);
  if (!ms) {
    const w = new VoxWorld(CELL / 2);
    const p = WEAPON_VOXEL_PALETTE[id];
    // Cells (0, -5..-1, 0..1) shifted by (-0.5, 0, -0.5) cells match world (-8, 12..16, -6..-5) around pivot (-7.5, 17, -5.5)
    w.box(0, -5, 0, 0, -5, 1, p.tasselDark);
    w.box(0, -4, 0, 0, -3, 1, p.tasselMid);
    w.box(0, -2, 0, 0, -1, 1, p.tasselLight);
    ms = w.build(WEAPON_MAT_OPTS);
    const S = CELL / 2;
    for (const m of ms) m.geometry.translate(-0.5 * S, 0, -0.5 * S);
    HERO_TASSEL_CACHE.set(id, ms);
  }
  return cloneCachedGroup(ms, 'customWeaponTassel');
}

/**
 * Build the complete unified 3.5 cm fine-voxel Wen-family blade (hilt + hollow ring-pommel + collar + guard + blade + silk tassel)
 * in `weapon`-bone space (+Z tip, -Z pommel ring, +Y spine, -Y edge, -X broad face).
 * Shared directly by UI showcase (`weaponUiModel`), Courtyard Weapon Rack (`buildCourtyardWeaponRack`), and Ending B (`buildLaidBlades`)!
 */
export function buildFullWeaponMesh(
  id: WeaponId,
  opts: { tassel?: 'hand' | 'rack' | 'flat' | 'none' } = {},
): THREE.Group {
  const tasselMode = opts.tassel ?? 'hand';
  const key = `${id}|${tasselMode}`;
  let ms = FULL_WEAPON_CACHE.get(key);
  if (!ms) {
    const w = new VoxWorld(CELL / 2);
    const add: BoxWriter = (x0, y0, z0, x1, y1, z1, c) => w.box(x0, y0, z0, x1, y1, z1, c);
    paintWeaponHilt(add, id);
    // Blade bone sits at +5 fine cells along Z relative to weapon bone (6 - 1 = 5)
    paintWeaponBlade((x0, y0, z0, x1, y1, z1, c) => w.box(x0, y0, z0 + 5, x1, y1, z1 + 5, c), id);
    if (tasselMode !== 'none') paintWeaponTassel(add, id, tasselMode);
    ms = w.build(WEAPON_MAT_OPTS);
    FULL_WEAPON_CACHE.set(key, ms);
  }
  return cloneCachedGroup(ms, `fullWeapon_${id}`);
}

/** Build the interactive 3D voxel 文家刀廊 (4-slot blade rack for the expanded hideout courtyard, mounting the real 1:1 fine-voxel Wen-family blades). */
export function buildCourtyardWeaponRack(unlocked: Record<WeaponId, boolean>, active: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const w = new VoxWorld(CELL);
  const WD = 0x3c2818, WM = 0x583c24, WL = 0x765236, ST = 0x68645e, STL = 0x86817a, GOLD = 0xd8a848;
  // Stone plinth + timber frame (3.2m wide × ~2.55m tall eaves so true 1:1 惊雷陌刀 fits cleanly underneath with zero clipping)
  w.box(-22, 0, -5, 22, 2, 5, ST);
  w.box(-22, 3, -5, 22, 3, 5, STL);
  // Four upright posts + low eaves canopy (y = 36 beam = 2.52m underside clearance so true 1:1 惊雷陌刀 sits cleanly beneath eaves)
  for (const x of [-20, 19]) {
    w.box(x, 4, -3, x + 1, 36, -2, WD);
    w.box(x, 4, 2, x + 1, 36, 3, WD);
  }
  // Horizontal display bars (behind the blades at z = -2..-1 so blades sit cleanly in front at z = 0)
  w.box(-19, 10, -2, 18, 11, -1, WM);
  w.box(-19, 21, -2, 18, 22, -1, WM);
  w.box(-19, 36, -3, 18, 37, 3, WL);
  // Sloped stepped voxel roof tiles (axis-aligned broad eaves)
  w.box(-23, 38, -6, 22, 39, 6, 0x3c4048);
  w.box(-21, 40, -4, 20, 41, 4, 0x4c525c);
  w.box(-19, 42, -2, 18, 42, 2, 0x5c626e);

  // 4 vertical blade slots evenly spaced along x
  const xs = [-13, -4, 5, 14];
  const S = CELL / 2;
  WEAPON_ORDER.forEach((id, idx) => {
    const cx = xs[idx];
    const isActive = unlocked[id] && active === id;
    // Slot cradle (active equipped weapon gets warm antique-gold inlay trim on its cradle)
    w.box(cx - 2, 4, -2, cx + 2, 4, 2, isActive ? GOLD : WM);
    if (!unlocked[id]) {
      // Empty recessed iron peg showing the slot awaits its reclaimed blade
      w.box(cx, 5, 0, cx, 9, 0, 0x383a42);
      return;
    }
    // Mount the exact 1:1 3.5 cm fine-voxel Wen-family blade upright (flat side facing +Z toward the courtyard!)
    const blade = buildFullWeaponMesh(id, { tassel: 'rack' });
    const holder = new THREE.Group();
    // Weapon-bone space: +Z tip, +Y spine, -Y edge, -X broad face.
    // Rotate Y by +90° (tip→+X, flat→+Z), then Z by +90° (tip→+Y UP, spine→-X, bright cutting edge→+X, flat→+Z!)
    const inner = new THREE.Group();
    inner.rotation.y = Math.PI / 2;
    inner.add(blade);
    holder.rotation.z = Math.PI / 2;
    holder.add(inner);
    // Ring bottom sits at weapon z = -8 (or -9 for thunder) → place lowest metal cell right atop the y = 5 cradle (+1 fine cell lift if active)
    const minZ = id === 'thunder' ? -9 : -8;
    const baseY = 5 * CELL + (isActive ? S : 0) - minZ * S;
    // Center the blade's flat thickness (-1..0 in local x → local z after Y=+90°: 0..-1) on z = 0.05m clear of the horizontal rail
    holder.position.set((cx + 0.5) * CELL, baseY, 0.05);
    g.add(holder);
  });

  for (const m of w.build({ rim: 0.25, edge: 0.14 })) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}
