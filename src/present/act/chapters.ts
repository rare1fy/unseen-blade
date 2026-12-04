// 分章独立肉鸽进度管理（feat/chapter-crossroads）：
//   · 普通出征默认为「单章模式（chapter）」：每章 7 间（6 间铺垫 + 1 间首领），斩杀本章首领即通关归窑并永久解封下一章关口，战败绝不倒退进度；
//   · 整条线全部章节打通后，在选关坪尽头解封「千里独行（gauntlet）」全线连战模式，保留原汁原味多关一命滚雪球挑战。
import type { Profile } from './profile';
import type { RouteId } from './regionDef';
import { regionsFor } from './regions';
import { BOSS_AFTER } from './scripts';

export type RunMode = 'chapter' | 'gauntlet';
export type ChapterState = 'locked' | 'active' | 'cleared';

function hasClearedIndex(arr: number[] | undefined, idx: number): boolean {
  return Array.isArray(arr) && arr.includes(idx);
}

/** Whether chapter `idx` on `route` has been cleared (backward-compatible with legacy full-run saves). */
export function isChapterCleared(p: Profile, route: RouteId, idx: number): boolean {
  const list = regionsFor(route);
  if (idx < 0 || idx >= list.length) return false;
  if (route === 'north') {
    return (
      hasClearedIndex(p.northCleared, idx) ||
      !!p.seen?.[`north_after_${idx + 1}`] ||
      !!p.seen?.['north_win'] ||
      (p.northWins ?? 0) > 0 ||
      (p.northBestRegion ?? 0) > idx
    );
  }
  return (
    hasClearedIndex(p.southCleared, idx) ||
    !!p.seen?.[BOSS_AFTER[idx]] ||
    p.wins > 0 ||
    (p.bestRegion ?? 0) > idx
  );
}

/** Whether chapter `idx` on `route` is unlocked and enterable at the crossroads. */
export function isChapterUnlocked(p: Profile, route: RouteId, idx: number, allUnlocked = false): boolean {
  const list = regionsFor(route);
  if (idx < 0 || idx >= list.length) return false;
  if (allUnlocked || idx === 0) return true;
  if (isChapterCleared(p, route, idx)) return true;
  if (isChapterCleared(p, route, idx - 1)) return true;
  const best = route === 'north' ? (p.northBestRegion ?? 0) : (p.bestRegion ?? 0);
  return best >= idx;
}

/** Count how many chapters on `route` have been cleared. */
export function clearedChapterCount(p: Profile, route: RouteId): number {
  const list = regionsFor(route);
  let n = 0;
  for (let i = 0; i < list.length; i++) if (isChapterCleared(p, route, i)) n++;
  return n;
}

/** Whether the end-game full-route continuous challenge (千里独行) is unlocked on `route`. */
export function isGauntletUnlocked(p: Profile, route: RouteId, allUnlocked = false): boolean {
  if (allUnlocked) return true;
  const list = regionsFor(route);
  return clearedChapterCount(p, route) >= list.length;
}

/** The lowest unlocked chapter on `route` not yet cleared (main quest spotlight), or the final chapter if all cleared. */
export function currentTargetChapter(p: Profile, route: RouteId, allUnlocked = false): number {
  const list = regionsFor(route);
  for (let i = 0; i < list.length; i++) {
    if (isChapterUnlocked(p, route, i, allUnlocked) && !isChapterCleared(p, route, i)) return i;
  }
  return list.length - 1;
}

/** Visual & physical gate state for chapter `idx` at the crossroads. */
export function chapterState(p: Profile, route: RouteId, idx: number, allUnlocked = false): ChapterState {
  if (!isChapterUnlocked(p, route, idx, allUnlocked)) return 'locked';
  return isChapterCleared(p, route, idx) ? 'cleared' : 'active';
}

/** Record chapter `idx` as cleared; returns true if this was the player's FIRST time clearing this chapter. */
export function markChapterCleared(p: Profile, route: RouteId, idx: number): boolean {
  const list = regionsFor(route);
  if (idx < 0 || idx >= list.length) return false;
  const wasCleared = isChapterCleared(p, route, idx);
  if (route === 'north') {
    if (!Array.isArray(p.northCleared)) p.northCleared = [];
    if (!p.northCleared.includes(idx)) p.northCleared.push(idx);
    p.northCleared.sort((a, b) => a - b);
  } else {
    if (!Array.isArray(p.southCleared)) p.southCleared = [];
    if (!p.southCleared.includes(idx)) p.southCleared.push(idx);
    p.southCleared.sort((a, b) => a - b);
  }
  return !wasCleared;
}

/** First-time chapter clear bonus (首斩重赏) scaled gently by chapter depth so every chapter fuels Hideout upgrades. */
export function firstClearBonus(route: RouteId, idx: number): { iron: number; herb: number } {
  const base = route === 'north' ? 12 : 8;
  const step = 3;
  const v = base + Math.max(0, idx) * step;
  return { iron: v, herb: v };
}
