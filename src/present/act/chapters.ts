// 两条路线各自按章推进。通关一条路线后，才能从该线第一章开始「千里独行」。
import type { Profile } from './profile';
import type { RouteId } from './regionDef';
import { regionsFor } from './regions';
import { BOSS_AFTER } from './scripts';
import { previewProfile } from './storyPreview';

export type RunMode = 'chapter' | 'gauntlet';
export type ChapterState = 'locked' | 'active' | 'cleared';

function hasClearedIndex(arr: number[] | undefined, idx: number): boolean {
  return Array.isArray(arr) && arr.includes(idx);
}

/** wins counts both routes. Legacy solo runs may only have the counter or an ending flag. */
export function hasSouthWin(p: Profile): boolean {
  // A missing route counter makes the total ambiguous once a northern finale is recorded.
  const byCount = p.northWins != null ? p.wins > p.northWins : p.wins > 0
    && !p.seen?.north_win && !p.seen?.north_after_4
    && !regionsFor('north').every((_, i) => hasClearedIndex(p.northCleared, i));
  return byCount
    || !!(p.seen?.cuixuan_dead || p.seen?.ch5_boss_after || p.seen?.ending_a || p.seen?.ending_b || p.seen?.ending_c)
    || regionsFor('south').every((_, i) => hasClearedIndex(p.southCleared, i));
}

/** Whether chapter `idx` on `route` has been cleared (backward-compatible with legacy full-run saves). */
export function isChapterCleared(p: Profile, route: RouteId, idx: number): boolean {
  const list = regionsFor(route);
  if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) return false;
  // A watermark proves earlier chapters only. Dying in the final chapter cannot unlock the challenge.
  const best = route === 'north' ? p.northBestRegion : p.bestRegion;
  const reachedLater = best != null && Number.isInteger(best) && best > idx && best < list.length;
  if (route === 'north') {
    return (
      hasClearedIndex(p.northCleared, idx) ||
      !!p.seen?.[`north_after_${idx + 1}`] ||
      !!p.seen?.['north_win'] ||
      (p.northWins ?? 0) > 0 ||
      reachedLater
    );
  }
  return (
    hasClearedIndex(p.southCleared, idx) ||
    !!p.seen?.[BOSS_AFTER[idx]] ||
    hasSouthWin(p) ||
    reachedLater
  );
}

/** Whether chapter `idx` on `route` is unlocked and enterable at the crossroads. */
export function isChapterUnlocked(p: Profile, route: RouteId, idx: number, allUnlocked = false): boolean {
  const list = regionsFor(route);
  if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) return false;
  if (allUnlocked || idx === 0) return true;
  if (isChapterCleared(p, route, idx)) return true;
  for (let i = 0; i < idx; i++) if (!isChapterCleared(p, route, i)) return false;
  return true;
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

/** Older saves can prove the gate was opened by clearing the first northern chapter.
 *  Rehearsals deliberately reset the chain without erasing the player's chapter history. */
export function isNorthUnlocked(p: Profile): boolean {
  return !!p.seen?.north_unlocked || !!p.seen?.duwu_dead
    || (p !== previewProfile && isChapterCleared(p, 'north', 0));
}

/** Check a fresh departure before consuming any provisions or changing the current scene. */
export function canStartRun(p: Profile, route: RouteId, region: number, mode: RunMode, allUnlocked = false): boolean {
  if (route === 'north' && !allUnlocked && !isNorthUnlocked(p)) return false;
  if (mode === 'gauntlet') return region === 0 && isGauntletUnlocked(p, route, allUnlocked);
  return isChapterUnlocked(p, route, region, allUnlocked);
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
  if (!Number.isInteger(idx) || idx < 0 || idx >= list.length) return false;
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

/** Persist the reward together with the clear flag, before playing the ending. */
export function claimChapterClear(p: Profile, route: RouteId, idx: number) {
  if (!markChapterCleared(p, route, idx)) return null;
  const reward = firstClearBonus(route, idx);
  p.iron += reward.iron;
  p.herb += reward.herb;
  return reward;
}
