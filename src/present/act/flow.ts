// 出征每章可收手，也可选择追击。独行自动连战。
import { regionsFor } from './regions';
import type { RouteId } from './regionDef';
import type { RunMode } from './chapters';

/** how many rooms region ri has, its boss room included */
export const roomsIn = (ri: number, route: RouteId = 'south') => (regionsFor(route)[ri]?.rooms ?? 0) + 1;
/** the boss room of region ri is room roomsIn(ri) − 1 */
export const isBossRoom = (ri: number, room: number, route: RouteId = 'south') => room === roomsIn(ri, route) - 1;
/** Next chapter index on this route, or 'won' if this is the final chapter. */
export function nextAfterBoss(ri: number, route: RouteId = 'south'): number | 'won' {
  return ri + 1 < regionsFor(route).length ? ri + 1 : 'won';
}
/** Default outcome before a player elects to pursue. */
export function afterBoss(ri: number, route: RouteId = 'south', mode: RunMode = 'chapter'): number | 'won' {
  if (mode === 'chapter') return 'won';
  return nextAfterBoss(ri, route);
}

/** 连战每跨一章，通关结算的残铁与药引加成提高 25 个百分点。 */
export const pursuitStreakMul = (chaseDepth = 0) => 1 + Math.max(0, Math.floor(chaseDepth)) * 0.25;
/** 按将要进入的连战深度算。第一次跨章保留原缓冲，第二、三次各少回五个百分点。 */
export function pursuitHealPct(nextDepth: number, mode: RunMode) {
  const steps = Math.max(0, Math.min(2, Math.floor(nextDepth) - 1));
  return (mode === 'chapter' ? 30 : 25) - 5 * steps;
}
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

/** 从古窑独立起步用单章数值。乘胜追击或独行时携带已有构筑，按目的地所属章节取连战数值。 */
export interface RegionScale { hp: number; dmg: number; quick: number; calm: number; attackers: number }
const CHAPTER_SCALE: RegionScale[] = [
  { hp: 1.00, dmg: 1.10, quick: 1.00, calm: -0.04, attackers: 2 },
  { hp: 1.18, dmg: 1.24, quick: 1.06, calm: -0.10, attackers: 3 },
  { hp: 1.38, dmg: 1.38, quick: 1.12, calm: -0.16, attackers: 3 },
  { hp: 1.60, dmg: 1.54, quick: 1.18, calm: -0.22, attackers: 4 },
  { hp: 1.85, dmg: 1.70, quick: 1.24, calm: -0.28, attackers: 4 },
];
const CH_SHOP_MUL  = [1.0, 1.05, 1.10, 1.15, 1.20];

const GAUNTLET_SCALE: RegionScale[] = [
  { hp: 1.05, dmg: 1.14, quick: 1.00, calm: -0.06, attackers: 2 },
  { hp: 1.48, dmg: 1.40, quick: 1.08, calm: -0.14, attackers: 3 },
  { hp: 1.95, dmg: 1.68, quick: 1.16, calm: -0.22, attackers: 3 },
  { hp: 2.45, dmg: 1.96, quick: 1.24, calm: -0.30, attackers: 4 },
  { hp: 3.00, dmg: 2.25, quick: 1.32, calm: -0.36, attackers: 4 },
];
const G_SHOP_MUL   = [1.0, 1.15, 1.30, 1.45, 1.60];

export function regionScale(ri: number, mode: RunMode = 'chapter'): RegionScale {
  const curve = mode === 'gauntlet' ? GAUNTLET_SCALE : CHAPTER_SCALE;
  const i = Math.max(0, Math.min(curve.length - 1, Math.floor(ri)));
  return { ...curve[i] };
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
