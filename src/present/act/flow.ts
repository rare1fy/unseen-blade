// 主线每章独立结算。全线通关后可从首章开启千里独行，带着构筑连续闯关。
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
/** Only a gauntlet crosses chapter boundaries within a run. */
export function afterBoss(ri: number, route: RouteId = 'south', mode: RunMode = 'chapter'): number | 'won' {
  if (mode === 'chapter') return 'won';
  return nextAfterBoss(ri, route);
}

/** 千里独行每跨一章，通关结算的残铁与药引加成提高 25 个百分点。 */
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

/** 各章兵种自带血量梯度。主线每章从零构筑，靠配队和攻防节奏加难；
 * 千里独行有跨章积累，多出的血量用来消化叠加的秘传和套装收益。 */
export interface RegionScale { hp: number; dmg: number; quick: number; calm: number; attackers: number }
const CHAPTER_SCALE: RegionScale[] = [
  { hp: 0.94, dmg: 0.82, quick: 0.94, calm:  0.14, attackers: 2 },
  { hp: 0.98, dmg: 0.91, quick: 0.98, calm:  0.06, attackers: 2 },
  { hp: 1.03, dmg: 1.00, quick: 1.02, calm:  0.00, attackers: 2 },
  { hp: 1.08, dmg: 1.09, quick: 1.06, calm: -0.06, attackers: 3 },
  { hp: 1.13, dmg: 1.18, quick: 1.10, calm: -0.12, attackers: 3 },
];
const CH_SHOP_MUL  = [1.0, 1.05, 1.10, 1.15, 1.20];

const GAUNTLET_SCALE: RegionScale[] = [
  { hp: 1.05, dmg: 1.04, quick: 1.02, calm:  0.00, attackers: 2 },
  { hp: 1.26, dmg: 1.16, quick: 1.07, calm: -0.06, attackers: 2 },
  { hp: 1.52, dmg: 1.28, quick: 1.12, calm: -0.12, attackers: 3 },
  { hp: 1.82, dmg: 1.40, quick: 1.17, calm: -0.18, attackers: 3 },
  { hp: 2.15, dmg: 1.52, quick: 1.22, calm: -0.24, attackers: 4 },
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
