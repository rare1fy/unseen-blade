// Steamworks desktop bridge (talks to steam/preload.cjs when running inside Electron; safe no-op in plain browser).
import type { Profile } from '../present/act/profile';
import { bossesDown } from '../present/act/scripts';
import { WEAPON_ORDER, isWeaponUnlocked, weaponLevel } from '../present/act/weapons';
import { PLOT_COUNT } from '../present/act/garden';
import { PC_VIDEO, type DisplayModeChoice } from './edition';
import { HAS_DOM } from './index';

/** Canonical 40 Steam Achievement API IDs (10 original + 30 D4 expansions; matched by steam/README.md & C8 copy). */
export const STEAM_ACHIEVEMENTS = [
  // Story & Bosses (11)
  'ACH_BOSS_SHILEI',
  'ACH_BOSS_YANHU',
  'ACH_BOSS_FENGHAN',
  'ACH_BOSS_ZHOUMO',
  'ACH_CLEAR_SOUTH',
  'ACH_CLEAR_NORTH',
  'ACH_FIVE_FOES',
  'ACH_BOSS_LIFENG',
  'ACH_BOSS_YINDU',
  'ACH_BOSS_TIEZHEN',
  'ACH_TRUE_ENDING',
  // Weapons & Forging (6)
  'ACH_ALL_WEAPONS',
  'ACH_WIN_HANSHAN',
  'ACH_WIN_THUNDER',
  'ACH_WIN_FROST',
  'ACH_WIN_BLUNT',
  'ACH_WEAPON_MAX',
  // School Synergies — 3-piece 极势 (4)
  'ACH_SYN_BLOOD',
  'ACH_SYN_POISE',
  'ACH_SYN_SHADOW',
  'ACH_SYN_GALE',
  // Boss No-Hit (9)
  'ACH_NOHIT_SHILEI',
  'ACH_NOHIT_YANHU',
  'ACH_NOHIT_FENGHAN',
  'ACH_NOHIT_ZHOUMO',
  'ACH_NOHIT_CUIXUAN',
  'ACH_NOHIT_LIFENG',
  'ACH_NOHIT_YINDU',
  'ACH_NOHIT_TIEZHEN',
  'ACH_NOHIT_XIEYUAN',
  // Gauntlets, Solo & Hideout (4)
  'ACH_SOLO_BLADE',
  'ACH_FULL_GARDEN',
  'ACH_GAUNTLET_SOUTH',
  'ACH_GAUNTLET_NORTH',
  // Deaths & Niche Mastery (6)
  'ACH_DEATH_FIRST',
  'ACH_DEATH_TEN',
  'ACH_DEATH_ROOM1',
  'ACH_DEATH_HAZARD',
  'ACH_PARRY_ARROW',
  'ACH_CLASH_WIN_STREAK',
] as const;

export type SteamAchievementId = (typeof STEAM_ACHIEVEMENTS)[number];

export const SOUTH_NOHIT_ACH: readonly SteamAchievementId[] = [
  'ACH_NOHIT_SHILEI',
  'ACH_NOHIT_YANHU',
  'ACH_NOHIT_FENGHAN',
  'ACH_NOHIT_ZHOUMO',
  'ACH_NOHIT_CUIXUAN',
];

export const NORTH_NOHIT_ACH: readonly SteamAchievementId[] = [
  'ACH_NOHIT_LIFENG',
  'ACH_NOHIT_YINDU',
  'ACH_NOHIT_TIEZHEN',
  'ACH_NOHIT_XIEYUAN',
];

export const WEAPON_WIN_ACH: Record<'hanshan' | 'thunder' | 'frost' | 'blunt', SteamAchievementId> = {
  hanshan: 'ACH_WIN_HANSHAN',
  thunder: 'ACH_WIN_THUNDER',
  frost: 'ACH_WIN_FROST',
  blunt: 'ACH_WIN_BLUNT',
};

export const SCHOOL_SYN_ACH: Record<'blood' | 'poise' | 'shadow' | 'gale', SteamAchievementId> = {
  blood: 'ACH_SYN_BLOOD',
  poise: 'ACH_SYN_POISE',
  shadow: 'ACH_SYN_SHADOW',
  gale: 'ACH_SYN_GALE',
};

function bridge(): SteamBridgeApi | null {
  if (typeof GameGlobal !== 'undefined') return null;
  const w = (globalThis as { window?: { __ubSteam?: SteamBridgeApi } }).window;
  return w && w.__ubSteam ? w.__ubSteam : null;
}

export function isSteamDesktop(): boolean {
  return !!bridge()?.isElectron;
}

export function steamAvailable(): boolean {
  return !!bridge()?.steamReady;
}

/** Map Steam client's currentGameLanguage() ('schinese', 'tchinese', 'english', ...) to game language ('zh' | 'en'). */
export function mapSteamLanguage(raw: string | null | undefined): 'zh' | 'en' | null {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'schinese' || s === 'tchinese' || s.startsWith('zh')) return 'zh';
  return 'en';
}

export function steamClientLanguage(): 'zh' | 'en' | null {
  return mapSteamLanguage(bridge()?.language);
}

const unlockedSession = new Set<string>();

/** Reset per-session dedup cache (for unit tests). */
export function _resetSteamSessionForTest(): void {
  unlockedSession.clear();
}

/** Unlock a Steam Achievement (deduplicated per session; silent no-op outside Steam). */
export function steamUnlockAchievement(id: string): void {
  if (!id || unlockedSession.has(id)) return;
  const b = bridge();
  if (!b?.steamReady) return;
  unlockedSession.add(id);
  void b.unlockAchievement(id).catch(() => { unlockedSession.delete(id); });
}

/** Persist an earned achievement flag monotonically on Profile and trigger Steam unlock immediately if available. */
export function recordAchievement(p: Profile, id: SteamAchievementId): boolean {
  if (!p.ach) p.ach = {};
  const first = !p.ach[id];
  p.ach[id] = 1;
  steamUnlockAchievement(id);
  return first;
}

/** Compute the full set of achievements currently earned from Profile state (deterministic & testable offline). */
export function earnedSteamAchievements(p: Profile): SteamAchievementId[] {
  const earned = new Set<SteamAchievementId>();
  const down = bossesDown(p.seen ?? {});
  const southDone = !!(p.seen?.['ch5_boss_after'] || p.seen?.['cuixuan_dead'] || p.wins >= 1);
  const northDone = !!((p.northWins ?? 0) >= 1 || p.seen?.['north_after_4'] || p.seen?.['north_win']);

  // Story & Bosses
  if (p.seen?.['ch1_boss_after']) earned.add('ACH_BOSS_SHILEI');
  if (p.seen?.['ch2_boss_after']) earned.add('ACH_BOSS_YANHU');
  if (p.seen?.['ch3_boss_after']) earned.add('ACH_BOSS_FENGHAN');
  if (p.seen?.['ch4_boss_after']) earned.add('ACH_BOSS_ZHOUMO');
  if (southDone) earned.add('ACH_CLEAR_SOUTH');
  if (northDone) earned.add('ACH_CLEAR_NORTH');
  if (down >= 5) earned.add('ACH_FIVE_FOES');
  if (p.seen?.['north_after_1']) earned.add('ACH_BOSS_LIFENG');
  if (p.seen?.['north_after_2']) earned.add('ACH_BOSS_YINDU');
  if (p.seen?.['north_after_3']) earned.add('ACH_BOSS_TIEZHEN');
  if (p.seen?.['true_ending'] || (southDone && northDone)) earned.add('ACH_TRUE_ENDING');

  // Weapons & Forging
  if (WEAPON_ORDER.every(id => isWeaponUnlocked(p, id))) earned.add('ACH_ALL_WEAPONS');
  if (WEAPON_ORDER.some(id => weaponLevel(p, id) >= 3)) earned.add('ACH_WEAPON_MAX');

  // Solo, Garden & Counters
  if ((p.soloWins ?? 0) >= 1) earned.add('ACH_SOLO_BLADE');
  if ((p.garden?.unlocked ?? 0) >= PLOT_COUNT) earned.add('ACH_FULL_GARDEN');
  if ((p.deaths ?? 0) >= 1) earned.add('ACH_DEATH_FIRST');
  if ((p.deaths ?? 0) >= 10) earned.add('ACH_DEATH_TEN');
  if ((p.clashWins ?? 0) >= 5) earned.add('ACH_CLASH_WIN_STREAK');

  // Event-recorded achievements persisted in p.ach (weapon clears, school 极势, no-hit bosses, gauntlets, deaths, arrow deflect)
  if (p.ach) {
    for (const id of STEAM_ACHIEVEMENTS) {
      if (p.ach[id]) earned.add(id);
    }
  }
  return [...earned];
}

/** Sync all earned Steam achievements monotonically from current Profile state. */
export function syncSteamAchievements(p: Profile): void {
  const b = bridge();
  if (!b?.steamReady) return;
  for (const id of earnedSteamAchievements(p)) {
    steamUnlockAchievement(id);
  }
}

export function steamReportError(payload: SteamErrorReport): void {
  try {
    bridge()?.reportError?.(payload);
  } catch { /* isolate crash reporter */ }
}

export function steamOpenLogDir(): Promise<boolean> {
  const b = bridge();
  if (!b?.openLogDir) return Promise.resolve(false);
  return b.openLogDir().catch(() => false);
}

export function steamSetRichPresence(status: string): void {
  const b = bridge();
  if (!b?.steamReady) return;
  try {
    b.setRichPresence('steam_display', '#Status_Playing');
    b.setRichPresence('status', status);
  } catch { /* best effort */ }
}

export function steamCloudRead(name: string): Promise<string | null> {
  const b = bridge();
  if (!b) return Promise.resolve(null);
  return b.cloudRead(name).catch(() => null);
}

export function steamCloudWrite(name: string, content: string): Promise<boolean> {
  const b = bridge();
  if (!b) return Promise.resolve(false);
  return b.cloudWrite(name, content).catch(() => false);
}

export function steamCloudDelete(name: string): Promise<boolean> {
  const b = bridge();
  if (!b) return Promise.resolve(false);
  return b.cloudDelete(name).catch(() => false);
}

export function steamOnOverlay(cb: (active: boolean) => void): () => void {
  const b = bridge();
  if (!b) return () => {};
  return b.onOverlay(cb);
}

export function steamOnBeforeQuit(cb: () => void): () => void {
  const b = bridge();
  if (!b) return () => {};
  return b.onBeforeQuit(cb);
}

export async function steamInitDisplayMode(): Promise<DisplayModeChoice> {
  const b = bridge();
  if (b) {
    try {
      PC_VIDEO.displayMode = await b.getDisplayMode();
      return PC_VIDEO.displayMode;
    } catch { /* fallback */ }
  }
  return PC_VIDEO.displayMode;
}

const DISPLAY_ORDER: DisplayModeChoice[] = ['borderless', 'fullscreen', 'windowed'];

export async function steamCycleDisplayMode(): Promise<DisplayModeChoice> {
  const next = DISPLAY_ORDER[(DISPLAY_ORDER.indexOf(PC_VIDEO.displayMode) + 1) % DISPLAY_ORDER.length];
  PC_VIDEO.displayMode = next;
  const b = bridge();
  if (b) {
    try {
      PC_VIDEO.displayMode = await b.setDisplayMode(next);
    } catch { /* ignore */ }
  } else if (HAS_DOM) {
    try {
      if (next === 'windowed') {
        if (document.fullscreenElement) await document.exitFullscreen();
      } else if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
    } catch { /* browser gesture policy */ }
  }
  return PC_VIDEO.displayMode;
}

export function steamQuitApp(): void {
  bridge()?.quit();
}
