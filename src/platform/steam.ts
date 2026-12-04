// Steamworks desktop bridge (talks to steam/preload.cjs when running inside Electron; safe no-op in plain browser).
import type { Profile } from '../present/act/profile';
import { bossesDown } from '../present/act/scripts';
import { WEAPON_ORDER, isWeaponUnlocked } from '../present/act/weapons';
import { PLOT_COUNT } from '../present/act/garden';
import { PC_VIDEO, type DisplayModeChoice } from './edition';

function bridge(): SteamBridgeApi | null {
  return typeof window !== 'undefined' && window.__ubSteam ? window.__ubSteam : null;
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

/** Unlock a Steam Achievement (deduplicated per session; silent no-op outside Steam). */
export function steamUnlockAchievement(id: string): void {
  if (!id || unlockedSession.has(id)) return;
  const b = bridge();
  if (!b?.steamReady) return;
  unlockedSession.add(id);
  void b.unlockAchievement(id).catch(() => { unlockedSession.delete(id); });
}

/** Sync all earned Steam achievements monotonically from current Profile state. */
export function syncSteamAchievements(p: Profile): void {
  const b = bridge();
  if (!b?.steamReady) return;
  const down = bossesDown(p.seen ?? {});
  if (p.seen?.['ch1_boss_after']) steamUnlockAchievement('ACH_BOSS_SHILEI');
  if (p.seen?.['ch2_boss_after']) steamUnlockAchievement('ACH_BOSS_YANHU');
  if (p.seen?.['ch3_boss_after']) steamUnlockAchievement('ACH_BOSS_FENGHAN');
  if (p.seen?.['ch4_boss_after']) steamUnlockAchievement('ACH_BOSS_ZHOUMO');
  if (p.seen?.['ch5_boss_after'] || p.wins >= 1) steamUnlockAchievement('ACH_CLEAR_SOUTH');
  if ((p.northWins ?? 0) >= 1) steamUnlockAchievement('ACH_CLEAR_NORTH');
  if (down >= 5) steamUnlockAchievement('ACH_FIVE_FOES');
  if ((p.soloWins ?? 0) >= 1) steamUnlockAchievement('ACH_SOLO_BLADE');
  if (WEAPON_ORDER.every(id => isWeaponUnlocked(p, id))) steamUnlockAchievement('ACH_ALL_WEAPONS');
  if ((p.garden?.unlocked ?? 0) >= PLOT_COUNT) steamUnlockAchievement('ACH_FULL_GARDEN');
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
  } else if (typeof document !== 'undefined') {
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
