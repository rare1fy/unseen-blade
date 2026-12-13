// 刀谱（彻底三层重划：操作与招式形态质变全归刀谱，每把名刀专属 4 本，共 16 本，零重复、零前置依赖）：
//   · 基础手感下放武器自带：冲刺不断连（原游身斩）、空中二段跳（原二段跳）全武器天生具备，不再占用稀缺刀谱坑；
//   · 秘传剥离出的全部动作/形态改造（刀芒、荡刃、透骨、追步、裂地、撒星、折返、错身、留影、崩劲、掠顶）按武器气质升级收编进刀谱；
//   · 单局拿 2~3 本，每本都是肉眼可见的演出质变 + 数值跃升，且对 Boss 霸体同样强势。
import type { Boon } from './boons';
import type { WeaponId } from './weapons';

export type MoveId =
  | 'hs_wave' | 'hs_twin' | 'hs_rift' | 'hs_cloud'
  | 'th_whirl' | 'th_bolt' | 'th_kick' | 'th_meteor'
  | 'fr_fan' | 'fr_return' | 'fr_mirage' | 'fr_chase'
  | 'bl_quake' | 'bl_flash2' | 'bl_shadow' | 'bl_cleave';

/** 两条路都经过崔府外廊，路牌和清场候选取自同一组刀谱。 */
export const PRO_MANUALS = {
  wave: { label: '刀芒裂地', moves: ['hs_wave', 'hs_rift'], color: '#74e0c4' },
  twin: { label: '追步断云', moves: ['hs_twin', 'hs_cloud'], color: '#f0c458' },
} satisfies Record<string, { label: string; moves: MoveId[]; color: string }>;

export type MoveKey = 'attack' | 'dash' | 'jump' | 'dart' | 'hold';
export type LinkCue = 'dartHit' | 'nearFoe';
export type MoveRel = 'new' | 'alt';

export interface Manual {
  id: MoveId;
  name: string;
  rel: MoveRel;
  weapons: WeaponId[];
  desc: [string, string];
  how: [MoveKey, ...MoveKey[]];
  air?: boolean;
  pauseAt?: number;
  needs?: MoveId;
  cue?: LinkCue;
}

export const MANUALS: Manual[] = [
  // ---------------------------------------------------------------- 寒山旧刀（剑道刀光 · 居合追击）
  {
    id: 'hs_wave', name: '月牙刀芒', rel: 'alt', weapons: ['hanshan'],
    how: ['attack', 'attack', 'attack'],
    desc: ['三刀大圈横扫，末刀甩出双层巨型月牙刀光', '横扫 +1.4 米 · 刀光 165% 伤贯通 14 米'],
  },
  {
    id: 'hs_twin', name: '追步双绝', rel: 'alt', weapons: ['hanshan'],
    how: ['hold'],
    desc: ['藏锋箭步斩冲完，立刻瞬身追出二段居合', '二段居合 145% 伤 · 重破架势'],
  },
  {
    id: 'hs_rift', name: '裂地劈山', rel: 'alt', weapons: ['hanshan'],
    how: ['attack'], air: true,
    desc: ['劈山落地轰出纵深地裂剑气，掀飞整排敌人', '裂隙长 8.5 米 · 190% 伤 · 重破架势'],
  },
  {
    id: 'hs_cloud', name: '升龙断云', rel: 'new', weapons: ['hanshan'],
    how: ['attack', 'jump', 'attack'],
    desc: ['挑空连斩砸地，遇霸体头目自动升龙强劈', '挑空 170% · 砸地 260% 伤 · 重破架势'],
  },

  // ---------------------------------------------------------------- 惊雷陌刀（霸体裂阵 · 雷霆重劈）
  {
    id: 'th_whirl', name: '八方雷旋', rel: 'new', weapons: ['thunder'],
    how: ['attack', 'attack', 'attack'], pauseAt: 2,
    desc: ['重斩与停顿斩化作超大圈雷光旋风清场', '半径 3.8 米 · 两圈各 175% 伤 · 雷弧击退'],
  },
  {
    id: 'th_bolt', name: '奔雷贯阵', rel: 'alt', weapons: ['thunder'],
    how: ['hold'],
    desc: ['二刀与裂阵斩轰出贯通雷枪，无视盾牌', '雷枪长 8.0 米 · 185% 伤 · 破盾贯通'],
  },
  {
    id: 'th_kick', name: '穿心雷踹', rel: 'new', weapons: ['thunder'],
    how: ['dash', 'jump'],
    desc: ['冲刺后接跳使出霸体雷踹轰飞敌人，撞墙炸雷重削架势', '220% 伤 · 撞墙雷爆 +140% · 重削架势'],
  },
  {
    id: 'th_meteor', name: '陨星掠地', rel: 'alt', weapons: ['thunder'],
    how: ['dash'], air: true,
    desc: ['疾冲化作雷柱俯冲炸雷，近敌跃起可踏顶', '俯冲 240% 伤 · 落地雷震 3.6 米'],
  },

  // ---------------------------------------------------------------- 霜鳞短刃（疾风影针 · 暗器瞬杀）
  {
    id: 'fr_fan', name: '满天撒星', rel: 'alt', weapons: ['frost'],
    how: ['dart'],
    desc: ['五枚霜镖宽扇齐射，攻击与冲刺随时可接镖', '一次 5 枚 · 攻击/冲刺随时接镖 · 命中钉影针'],
  },
  {
    id: 'fr_return', name: '回旋霜镖', rel: 'alt', weapons: ['frost'],
    how: ['dart'],
    desc: ['飞镖飞尽高速折返穿刺，回程翻倍并钉针', '回程 150% 伤 · 往返皆钉影针'],
  },
  {
    id: 'fr_mirage', name: '错身留影', rel: 'alt', weapons: ['frost'],
    how: ['dash'],
    desc: ['冲刺穿身顺斩沿途敌群，留寒影假身爆针', '穿身 125% 伤 · 假身嘲讽 1.6 秒 · 爆裂钉针'],
  },
  {
    id: 'fr_chase', name: '寻声牵红', rel: 'alt', weapons: ['frost'],
    how: ['dart', 'attack'], cue: 'dartHit',
    desc: ['中镖后瞬闪背刺大十字斩，续镖扯绳拉近', '瞬闪斩 240% 伤 · 必暴击 · 全图追袭'],
  },

  // ---------------------------------------------------------------- 无锋断刃（听声一闪 · 极简霸道）
  {
    id: 'bl_quake', name: '崩劲震岳', rel: 'alt', weapons: ['blunt'],
    how: ['hold'],
    desc: ['识破成功爆出巨型水墨震波，清箭震敌阵', '半径 4.8 米 · 180% 伤 · 清弹幕 + 重破势'],
  },
  {
    id: 'bl_flash2', name: '一闪连环', rel: 'alt', weapons: ['blunt'],
    how: ['hold'],
    desc: ['听声一闪命中后顺势追出二段赤金居合', '二段一闪 160% 伤 · 纵贯 6.5 米'],
  },
  {
    id: 'bl_shadow', name: '错身一闪', rel: 'alt', weapons: ['blunt'],
    how: ['dash'],
    desc: ['冲刺穿身顺斩并延长一闪时机，空中可俯冲斩', '穿身 135% 伤 · 空中俯冲 220% · 延长一闪时机'],
  },
  {
    id: 'bl_cleave', name: '断岳气斩', rel: 'alt', weapons: ['blunt'],
    how: ['attack'], air: true,
    desc: ['劈山与二段收刀轰出厚重气劲地裂波', '气浪长 8.0 米 · 200% 伤 · 重破架势'],
  },
];

const VALID_MOVE_IDS = new Set<string>(MANUALS.map(m => m.id));
/** Smooth migration for legacy run checkpoints created before the 16-manual rework. */
const LEGACY_MOVE_MAP: Record<string, MoveId> = {
  launch: 'hs_cloud', acut: 'hs_cloud',
  pause: 'th_whirl', kick: 'th_kick', swoop: 'th_meteor', stomp: 'th_meteor',
  cutDart: 'fr_fan', backDart: 'fr_fan', chase: 'fr_chase', reel: 'fr_chase',
};
export function migrateMoves(moves: Record<string, boolean> | undefined | null): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!moves) return out;
  for (const [k, on] of Object.entries(moves)) {
    if (!on) continue;
    if (VALID_MOVE_IDS.has(k)) out[k] = true;
    else if (LEGACY_MOVE_MAP[k]) out[LEGACY_MOVE_MAP[k]] = true;
  }
  return out;
}

export const ALL_MOVES: Record<string, boolean> = Object.fromEntries(MANUALS.map(m => [m.id, true]));
/** Moves unlocked for practicing a specific weapon in the hideout yard (focused 4-move pool). */
export function weaponMoves(weaponId?: WeaponId | null): Record<string, boolean> {
  if (!weaponId) return ALL_MOVES;
  return Object.fromEntries(MANUALS.filter(m => m.weapons.includes(weaponId)).map(m => [m.id, true]));
}
/** List the exclusive manuals belonging to a weapon (for UI hints / forge overview). */
export function manualsForWeapon(weaponId: WeaponId): Manual[] {
  return MANUALS.filter(m => m.weapons.includes(weaponId));
}
/** the scroll glyph the manual cards show (12 × 12, axis-aligned: two rollers and the slips between) */
export const SCROLL_GLYPH = ['............', '.##########.', '.#oooooooo#.', '..#d#d#d#d..', '..#d#d#d#d..', '..#d#d#d#d..', '..#d#d#d#d..', '..#d#d#d#d..', '..#d#d#d#d..', '.#oooooooo#.', '.##########.', '............'];
/** up to n manuals not learnt yet (filtered to `weaponId` when given, and whose `needs` is learnt), in a random order */
export function drawManuals(known: Record<string, boolean>, n: number, rnd: () => number, weaponId?: WeaponId | null) {
  return MANUALS
    .filter(m => (!weaponId || m.weapons.includes(weaponId)) && !known[m.id] && (!m.needs || known[m.needs]))
    .map(m => ({ m, k: rnd() }))
    .sort((a, b) => a.k - b.k)
    .slice(0, n)
    .map(o => o.m);
}
/** a manual dressed as a card (the card face draws school 'ms' in the scroll style) */
export function manualCard(m: Manual): Boon {
  return { id: 'ms_' + m.id, school: 'ms' as never, name: m.name, desc: [...m.desc], col: '#f0e0b0', glyph: SCROLL_GLYPH };
}
