// 分章出征与乘胜追击合流流程（B1 / B2 重构）：纯逻辑、不碰画面，单测直接测这里。
// 规则：每章固定 7 间（6 间铺垫 + 1 间首领）；
//   · 起点不变：可从任意已解封章节出发；
//   · 斩杀非终章首领后，可选择「归窑结算」或「乘胜追击」（携带整套构筑切入连战曲线、秘传上限 +2/章、结算享连战加成）；
//   · 追击途中战败不回退章节解锁，已通章节保底拿走 75% 基础收益（首斩重赏 100% 落袋），仅丢失连战加成；
//   · 从第一章一路追至终章即达成「千里独行」成就，无需单独前置解锁。
import { regionsFor } from './regions';
import type { RouteId } from './regionDef';
import type { RunMode } from './chapters';

/** how many rooms region ri has, its boss room included */
export const roomsIn = (ri: number, route: RouteId = 'south') => (regionsFor(route)[ri]?.rooms ?? 0) + 1;
/** the boss room of region ri is room roomsIn(ri) − 1 */
export const isBossRoom = (ri: number, room: number, route: RouteId = 'south') => room === roomsIn(ri, route) - 1;
/** Next chapter index on this route, or 'won' if `ri` is the final chapter (used by B1 乘胜追击 choice). */
export function nextAfterBoss(ri: number, route: RouteId = 'south'): number | 'won' {
  return ri + 1 < regionsFor(route).length ? ri + 1 : 'won';
}
/** Legacy mode-aware helper (chapter finishes at current boss unless player presses on; gauntlet advances automatically). */
export function afterBoss(ri: number, route: RouteId = 'south', mode: RunMode = 'chapter'): number | 'won' {
  if (mode === 'chapter') return 'won';
  return nextAfterBoss(ri, route);
}

/** B1 乘胜追击连战加成：每多追击一章，安全归窑结算残铁/药引 +25% */
export const pursuitStreakMul = (chaseDepth = 0) => 1 + Math.max(0, Math.floor(chaseDepth)) * 0.25;
/** B1 追击途中战败保底比例：已通章节基础收益保底带走 75%（首斩重赏另行 100% 保留） */
export const PURSUIT_FLOOR_RATIO = 0.75;

/** Per-room meta currency worth:
 *  - chapter mode: counts rooms cleared inside this chapter with escalating chapter multipliers.
 *  - gauntlet / pursuit mode: sums across all cleared prior regions from `startRegion` through current region. */
const CH_SOUTH_WORTH = [1.1, 1.45, 1.85, 2.3, 2.8];
const CH_NORTH_WORTH = [1.6, 2.05, 2.5, 3.0];
const GAUNTLET_SOUTH_WORTH = [1.0, 1.2, 1.4, 1.7, 2.0];
const GAUNTLET_NORTH_WORTH = [1.4, 1.7, 2.0, 2.4];

const worthOf = (ri: number, route: RouteId, mode: RunMode) => {
  const arr = mode === 'gauntlet'
    ? (route === 'north' ? GAUNTLET_NORTH_WORTH : GAUNTLET_SOUTH_WORTH)
    : (route === 'north' ? CH_NORTH_WORTH : CH_SOUTH_WORTH);
  return arr[Math.max(0, Math.min(arr.length - 1, ri))];
};

export function roomsWorth(
  region: number,
  room: number,
  won = false,
  route: RouteId = 'south',
  mode: RunMode = 'chapter',
  startRegion = 0,
): number {
  const curRooms = won ? roomsIn(region, route) : Math.max(0, room);
  if (mode === 'chapter') return curRooms * worthOf(region, route, 'chapter');
  const from = Math.max(0, Math.min(region, Math.floor(startRegion)));
  let n = 0;
  for (let i = from; i < region; i++) n += roomsIn(i, route) * worthOf(i, route, 'gauntlet');
  return n + curRooms * worthOf(region, route, 'gauntlet');
}

/** B2 Foe strength curve per chapter:
 *  - Regular mob base HPs are trimmed so foot soldiers die in 3–4 crisp hits while elites (×2.5) and bosses stay chunky.
 *  - Tension shifts from spongy HP bars to tighter attack cadence (`ATK_CAP`, `calm`) and real incoming threat (`dmg`).
 *  - `gauntlet` curve applies whenever pressing on (`乘胜追击`) or running full-route marathon. */
export interface RegionScale { hp: number; dmg: number; quick: number; calm: number; attackers: number }
const CH_HP_CURVE  = [1.00, 1.18, 1.38, 1.60, 1.85];
const CH_DMG_CURVE = [1.10, 1.24, 1.38, 1.54, 1.70];
const CH_SPD_CURVE = [1.00, 1.06, 1.12, 1.18, 1.24];
const CH_CALM_OFF  = [-0.04, -0.10, -0.16, -0.22, -0.28];
const CH_SHOP_MUL  = [1.0, 1.05, 1.10, 1.15, 1.20];

const G_HP_CURVE   = [1.05, 1.48, 1.95, 2.45, 3.00];
const G_DMG_CURVE  = [1.14, 1.40, 1.68, 1.96, 2.25];
const G_SPD_CURVE  = [1.00, 1.08, 1.16, 1.24, 1.32];
const G_CALM_OFF   = [-0.06, -0.14, -0.22, -0.30, -0.36];
const G_SHOP_MUL   = [1.0, 1.15, 1.30, 1.45, 1.60];

const ATK_CAP      = [2, 3, 3, 4, 4];

export function regionScale(ri: number, mode: RunMode = 'chapter'): RegionScale {
  const hpC = mode === 'gauntlet' ? G_HP_CURVE : CH_HP_CURVE;
  const dmgC = mode === 'gauntlet' ? G_DMG_CURVE : CH_DMG_CURVE;
  const spdC = mode === 'gauntlet' ? G_SPD_CURVE : CH_SPD_CURVE;
  const calmC = mode === 'gauntlet' ? G_CALM_OFF : CH_CALM_OFF;
  const n = Math.max(0, Math.floor(ri));
  const i = Math.min(hpC.length - 1, n), extra = Math.max(0, n - i);
  return {
    hp: hpC[i] + extra * (mode === 'gauntlet' ? 0.75 : 0.30),
    dmg: dmgC[i] + extra * (mode === 'gauntlet' ? 0.32 : 0.16),
    quick: spdC[i] + extra * 0.06,
    calm: calmC[i] - extra * 0.05,
    attackers: ATK_CAP[i],
  };
}

/** Shop price multiplier by chapter (stays affordable in fresh single-chapter starts; scales steeper when pressing on). */
export function shopPriceMul(ri: number, mode: RunMode = 'chapter'): number {
  const mul = mode === 'gauntlet' ? G_SHOP_MUL : CH_SHOP_MUL;
  const n = Math.max(0, Math.min(mul.length - 1, Math.floor(ri)));
  return mul[n];
}

/** the banner when she walks into region ri's first room: its name and its line */
export const regionBanner = (ri: number, route: RouteId = 'south') => {
  const r = regionsFor(route)[ri];
  return { title: r?.name ?? '', sub: r?.tag ?? '' };
};
/** the boss of the last region (the win card says it fell) */
export const lastBoss = (route: RouteId = 'south') => {
  const list = regionsFor(route);
  return list[list.length - 1].boss;
};
