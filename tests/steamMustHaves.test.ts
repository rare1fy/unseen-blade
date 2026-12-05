// Steam Must-Haves (D1/D2/D4) unit tests: audio volume series multiplication, platform.storage userPrefs,
// local crashLog dedup/ring buffer, and 40-achievement monotonic Steam sync.
import { describe, it, expect, beforeEach } from 'vitest';
import { audio } from '../src/audio/audio';
import { FX, shake } from '../src/present/engine/clock';
import {
  USER_PREFS, USER_PREFS_KEY, initUserPrefs, stepPercentPref, setPercentPref, toggleFlashPref,
} from '../src/platform/userPrefs';
import { recordCrashError, getRecentErrors, _resetCrashLogForTest } from '../src/platform/crashLog';
import {
  STEAM_ACHIEVEMENTS, earnedSteamAchievements, recordAchievement,
  SOUTH_NOHIT_ACH, NORTH_NOHIT_ACH, WEAPON_WIN_ACH, SCHOOL_SYN_ACH,
} from '../src/platform/steam';
import { fresh } from '../src/present/act/profile';
import { PLOT_COUNT } from '../src/present/act/garden';

function mockStorage() {
  const map = new Map<string, unknown>();
  return {
    map,
    storage: {
      get: (k: string) => (map.has(k) ? map.get(k) : null),
      set: (k: string, v: unknown) => { map.set(k, v); },
    },
  };
}

describe('D1: 音量四分路、震屏强度与闪白开关', () => {
  beforeEach(() => {
    initUserPrefs(null);
    FX.trauma = 0;
  });

  it('通过 platform.storage 读写偏好并正确驱动 audio.vols 与 FX 舒适度标志', () => {
    const m = mockStorage();
    initUserPrefs(m);
    expect(USER_PREFS).toEqual({
      masterVol: 100, musicVol: 100, sfxVol: 100, voiceVol: 100, shakePct: 100, flashOn: true,
    });

    // Arrow stepping clamps cleanly at 0 and 100
    expect(stepPercentPref('masterVol', 1, false)).toBe(100);
    expect(stepPercentPref('musicVol', -1, false)).toBe(90);
    expect(setPercentPref('sfxVol', 40)).toBe(40);
    expect(setPercentPref('voiceVol', 70)).toBe(70);
    expect(setPercentPref('shakePct', 50)).toBe(50);
    expect(toggleFlashPref()).toBe(false);

    expect(audio.getVolume('master')).toBeCloseTo(1.0);
    expect(audio.getVolume('music')).toBeCloseTo(0.9);
    expect(audio.getVolume('sfx')).toBeCloseTo(0.4);
    expect(audio.getVolume('voice')).toBeCloseTo(0.7);
    expect(FX.shakeScale).toBeCloseTo(0.5);
    expect(FX.flashOn).toBe(false);

    // Reload from same platform.storage preserves all values
    expect(m.map.get(USER_PREFS_KEY)).toBeTruthy();
    initUserPrefs(null);
    expect(USER_PREFS.musicVol).toBe(100);
    initUserPrefs(m);
    expect(USER_PREFS).toEqual({
      masterVol: 100, musicVol: 90, sfxVol: 40, voiceVol: 70, shakePct: 50, flashOn: false,
    });
    expect(audio.getVolume('music')).toBeCloseTo(0.9);
    expect(FX.shakeScale).toBeCloseTo(0.5);
    expect(FX.flashOn).toBe(false);
  });

  it('单键循环模式在 100% 处回绕至 0%，震屏系数直接缩放 shake() trauma', () => {
    const m = mockStorage();
    initUserPrefs(m);
    expect(stepPercentPref('masterVol', 1, true)).toBe(0);
    expect(stepPercentPref('masterVol', -1, true)).toBe(100);

    setPercentPref('shakePct', 0);
    FX.trauma = 0;
    shake(0.5);
    expect(FX.trauma).toBe(0);

    setPercentPref('shakePct', 50);
    shake(0.5);
    expect(FX.trauma).toBeCloseTo(0.25);
  });
});

describe('D2: 本地崩溃与未捕获报错日志', () => {
  beforeEach(() => {
    _resetCrashLogForTest();
  });

  it('记录错误并去重短时间重复报错，环形缓冲封顶 30 条', () => {
    expect(recordCrashError({ kind: 'error', message: 'boom', source: 'a.js', line: 10 })).toBe(true);
    // Identical error within 2s is suppressed
    expect(recordCrashError({ kind: 'error', message: 'boom', source: 'a.js', line: 10 })).toBe(false);
    expect(getRecentErrors()).toHaveLength(1);

    // Distinct errors fill ring buffer up to 30 entries
    for (let i = 0; i < 40; i++) {
      recordCrashError({ kind: 'unhandledrejection', message: `err_${i}` });
    }
    expect(getRecentErrors()).toHaveLength(30);
    expect(getRecentErrors()[getRecentErrors().length - 1].message).toBe('err_39');
  });
});

describe('D4: Steam 40 项成就体系与单调同步', () => {
  it('保留原有 10 项 API 名，总计 40 项且唯一无重复', () => {
    expect(STEAM_ACHIEVEMENTS).toHaveLength(40);
    expect(new Set(STEAM_ACHIEVEMENTS).size).toBe(40);
    for (const legacy of [
      'ACH_BOSS_SHILEI', 'ACH_BOSS_YANHU', 'ACH_BOSS_FENGHAN', 'ACH_BOSS_ZHOUMO',
      'ACH_CLEAR_SOUTH', 'ACH_CLEAR_NORTH', 'ACH_FIVE_FOES', 'ACH_SOLO_BLADE',
      'ACH_ALL_WEAPONS', 'ACH_FULL_GARDEN',
    ]) {
      expect(STEAM_ACHIEVEMENTS).toContain(legacy);
    }
    expect(SOUTH_NOHIT_ACH).toHaveLength(5);
    expect(NORTH_NOHIT_ACH).toHaveLength(4);
    expect(Object.keys(WEAPON_WIN_ACH)).toEqual(['hanshan', 'thunder', 'frost', 'blunt']);
    expect(Object.keys(SCHOOL_SYN_ACH)).toEqual(['blood', 'poise', 'shadow', 'gale']);
  });

  it('从 Profile 状态与持久化 ach 标志单调推导全部 40 项成就', () => {
    const p = fresh();
    expect(earnedSteamAchievements(p)).toEqual([]);

    p.seen = {
      ch1_boss_after: 1, ch2_boss_after: 1, ch3_boss_after: 1, ch4_boss_after: 1, cuixuan_dead: 1,
      north_after_1: 1, north_after_2: 1, north_after_3: 1, north_after_4: 1, true_ending: 1,
    };
    p.wins = 1;
    p.northWins = 1;
    p.soloWins = 1;
    p.deaths = 10;
    p.clashWins = 5;
    p.weaponLv = { hanshan: 3 };
    p.garden = { unlocked: PLOT_COUNT, plots: [], seeds: {} } as unknown as typeof p.garden;

    for (const id of [...SOUTH_NOHIT_ACH, ...NORTH_NOHIT_ACH, ...Object.values(WEAPON_WIN_ACH), ...Object.values(SCHOOL_SYN_ACH)]) {
      recordAchievement(p, id);
    }
    recordAchievement(p, 'ACH_GAUNTLET_SOUTH');
    recordAchievement(p, 'ACH_GAUNTLET_NORTH');
    recordAchievement(p, 'ACH_DEATH_ROOM1');
    recordAchievement(p, 'ACH_DEATH_HAZARD');
    recordAchievement(p, 'ACH_PARRY_ARROW');

    const got = earnedSteamAchievements(p);
    expect(got).toHaveLength(40);
    expect(new Set(got)).toEqual(new Set(STEAM_ACHIEVEMENTS));
  });
});
