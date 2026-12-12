import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActShow } from '../src/present/act/show';
import { profile, resetProfileCache } from '../src/present/act/profile';
import { loadRunSave, prepareRunResume, type RunSave } from '../src/present/act/runSave';
import { sceneKey, watched } from '../src/present/act/bossScenes';
import { regionsFor } from '../src/present/act/regions';
import { roomOf } from '../src/present/act/run';
import type { EKind } from '../src/present/act/enemy';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  resetProfileCache();
});
afterEach(() => { resetProfileCache(); vi.unstubAllGlobals(); });

const scenes = {
  hj_boss: 'templeSetpiece', ly_boss: 'mintSetpiece', xp_boss: 'baimenSetpiece',
  wl_boss: 'flagshipSetpiece', cx_boss: 'cxHallSetpiece', nr1_boss: 'yardSetpiece',
  nr2_boss: 'kilnSetpiece', nr3_boss: null, nr4_boss: null,
} as const;

// Run the same checkpoint writes as the room builder. Only replace the 3D stage.
function fight(kind: keyof typeof scenes, saved?: RunSave) {
  const route = kind.startsWith('nr') ? 'north' : 'south';
  const list = regionsFor(route), region = list.findIndex(r => r.boss === kind), room = list[region].rooms;
  const plan = saved?.plan ?? roomOf('boss', room, () => .5, region, undefined, route);
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    phase: 'fight', runMode: 'chapter', region, room, route, startRegion: region,
    plan, locale: plan.locale, nextRooms: [], visited: ['boss'], maps: [], shapes: [],
    runEntrySave: saved ?? null, hero: { hp: 90, maxHp: 100 }, perks: { moves: {}, owned: {} },
    mods: {}, baseFoe: {}, rewardBag: [], northBuffs: [], claimedChests: [], usedPoolBosses: [],
    genBlessings: [], duel: { abort: vi.fn() }, arrows: [],
  });
  show['saveRunCheckpoint'](false, true);
  return show;
}

function trigger(show: ActShow, kind: keyof typeof scenes) {
  const slot = scenes[kind];
  // The two interactive northern battles use this decision on impact / lights out.
  if (!slot) return !show['restoreBossShift'](kind);
  const scene = {
    shiftActive: false, shifted: false, startShift() { this.shiftActive = true; },
    skipShift() { this.shiftActive = false; this.shifted = true; },
  };
  Object.assign(show, { [slot]: scene });
  show['startBossShift'](kind);
  show['startBossShift'](kind);
  expect(show['duel'].abort).toHaveBeenCalledOnce();
  return scene.shiftActive;
}

describe('首领转折与房间断点', () => {
  it.each(Object.keys(scenes) as (keyof typeof scenes)[])('%s 不因旧档、重开或中断而错过，完成后只在本房续战时还原', kind => {
    const { seen } = profile();
    seen[sceneKey(kind, 'shift')] = seen[sceneKey(kind, 'intro')] = 1;
    const first = fight(kind);
    expect(trigger(first, kind)).toBe(true);
    const resume = () => fight(kind, prepareRunResume(profile(), loadRunSave()!));
    const interrupted = resume();
    expect(trigger(interrupted, kind)).toBe(true);
    interrupted.hero.hp = 10;
    interrupted['rememberBeat'](kind, 'shift');
    expect(loadRunSave()).toMatchObject({ bossShiftSeen: kind, hp: 90 });
    const retry = resume();
    expect(trigger(retry, kind)).toBe(false);
    expect(loadRunSave()?.bossShiftSeen).toBe(kind);
    const other: EKind = kind === 'ly_boss' ? 'hj_boss' : 'ly_boss';
    expect(retry['restoreBossShift'](other)).toBe(false);
    const fresh = fight(kind);
    expect(trigger(fresh, kind)).toBe(true);
    expect(watched(seen, kind, 'intro')).toBe(true);
    fresh.runMode = 'gauntlet';
    expect(fresh['restoreBossShift'](kind)).toBe(true);
  });

  it.each([true, false])('触屏退杆、按斩、拖动和取消均不算跳过，追逐操控=%s', controls => {
    const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
      phase: 'fight', L: { w: 844, h: 390 }, setpieceSkipPtrId: null,
      hud: { on: false, setpieceQteActive: controls, pointer: () => false, lift() {} },
      inp: { releaseAll() {} }, pause: {}, timeline: {}, dialogue: {}, cards: {}, demo: {}, establishShot: {},
      [controls ? 'baimenSetpiece' : 'templeSetpiece']: { shiftActive: true },
    });
    const finger = (type: string, id: number, x: number, y: number) => show['pointer'](type, id, x, y, true);
    finger('down', 1, 110, 270);
    finger('down', 2, 740, 300);
    finger('move', 2, 740, 30);
    expect(show['setpieceSkipPtrId']).toBeNull();
    finger('down', 0, 740, 30);
    finger('up', 1, 110, 270);
    expect(show['setpieceSkipPtrId']).toBe(0);
    finger('move', 0, 740, 290);
    expect(show['setpieceSkipPtrId']).toBeNull();
    finger('down', 3, 740, 30);
    finger('cancel', 3, 740, 30);
    expect(show['setpieceSkipPtrId']).toBeNull();
  });
});
