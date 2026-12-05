// Player audio & comfort preferences (D1): persisted exclusively through platform.storage (works across Steam, web, WeChat, TapTap).
import { audio } from '../audio/audio';
import { FX } from '../present/engine/clock';
import type { Platform } from './index';

export type VolumePrefKey = 'masterVol' | 'musicVol' | 'sfxVol' | 'voiceVol';
export type PercentPrefKey = VolumePrefKey | 'shakePct';

export interface UserPrefs {
  /** 0..100 in 10% steps */
  masterVol: number;
  musicVol: number;
  sfxVol: number;
  voiceVol: number;
  /** 0..100 in 10% steps (scales FX.shakeScale independently from debug TUNE.shake) */
  shakePct: number;
  /** whether full-screen white/red impact flashes (GRADE.flash) are enabled */
  flashOn: boolean;
}

export const USER_PREFS_KEY = 'ub.userPrefs';
export const PREF_STEP = 10;

const DEFAULTS: UserPrefs = {
  masterVol: 100,
  musicVol: 100,
  sfxVol: 100,
  voiceVol: 100,
  shakePct: 100,
  flashOn: true,
};

let activeStorage: Platform['storage'] | null = null;

export const USER_PREFS: UserPrefs = { ...DEFAULTS };

function clampPct(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  const snapped = Math.round(n / PREF_STEP) * PREF_STEP;
  return Math.max(0, Math.min(100, snapped));
}

/** Push current USER_PREFS values into AudioEngine gain nodes and FX comfort flags. */
export function applyUserPrefs(prefs: UserPrefs = USER_PREFS): void {
  audio.setVolume('master', prefs.masterVol / 100);
  audio.setVolume('music', prefs.musicVol / 100);
  audio.setVolume('sfx', prefs.sfxVol / 100);
  audio.setVolume('voice', prefs.voiceVol / 100);
  FX.shakeScale = prefs.shakePct / 100;
  FX.flashOn = prefs.flashOn;
}

/** Load saved preferences from platform.storage (safe fallback to defaults) and apply immediately. */
export function initUserPrefs(platform?: Pick<Platform, 'storage'> | null): UserPrefs {
  activeStorage = platform?.storage ?? null;
  Object.assign(USER_PREFS, DEFAULTS);
  try {
    const raw = activeStorage?.get(USER_PREFS_KEY);
    if (raw && typeof raw === 'object') {
      const r = raw as Partial<UserPrefs>;
      USER_PREFS.masterVol = clampPct(r.masterVol, DEFAULTS.masterVol);
      USER_PREFS.musicVol = clampPct(r.musicVol, DEFAULTS.musicVol);
      USER_PREFS.sfxVol = clampPct(r.sfxVol, DEFAULTS.sfxVol);
      USER_PREFS.voiceVol = clampPct(r.voiceVol, DEFAULTS.voiceVol);
      USER_PREFS.shakePct = clampPct(r.shakePct, DEFAULTS.shakePct);
      if (typeof r.flashOn === 'boolean') USER_PREFS.flashOn = r.flashOn;
    }
  } catch { /* storage unavailable */ }
  applyUserPrefs(USER_PREFS);
  return USER_PREFS;
}

export function saveUserPrefs(): void {
  try {
    activeStorage?.set(USER_PREFS_KEY, { ...USER_PREFS });
  } catch { /* best effort */ }
}

/** Step a 0..100% setting by +/-10%. When wrap=true (single-button Enter/tap), wraps 100->0; arrows clamp cleanly at 0/100. */
export function stepPercentPref(key: PercentPrefKey, dir: -1 | 1, wrap = false): number {
  const cur = USER_PREFS[key];
  let next = cur + dir * PREF_STEP;
  if (wrap) {
    if (next > 100) next = 0;
    else if (next < 0) next = 100;
  } else {
    next = Math.max(0, Math.min(100, next));
  }
  USER_PREFS[key] = next;
  applyUserPrefs(USER_PREFS);
  saveUserPrefs();
  return next;
}

export function setPercentPref(key: PercentPrefKey, pct: number): number {
  USER_PREFS[key] = clampPct(pct, DEFAULTS[key]);
  applyUserPrefs(USER_PREFS);
  saveUserPrefs();
  return USER_PREFS[key];
}

export function toggleFlashPref(): boolean {
  USER_PREFS.flashOn = !USER_PREFS.flashOn;
  applyUserPrefs(USER_PREFS);
  saveUserPrefs();
  return USER_PREFS.flashOn;
}
