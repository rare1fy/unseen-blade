import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { audio } from '../src/audio/audio';
import * as cues from '../src/audio/cues';
import * as time from '../src/present/engine/clock';
import * as fx from '../src/present/fx/fx';
import * as wipe from '../src/present/scenes/transWipe';
import { chapterRoom } from '../src/present/act/campaign';
import { Coins } from '../src/present/act/coins';
import { profile, resetProfileCache } from '../src/present/act/profile';
import { loadRunSave } from '../src/present/act/runSave';
import { ActShow } from '../src/present/act/show';

const flights = new Set<Coins>();

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  resetProfileCache();
  vi.spyOn(cues, 'cue').mockImplementation(() => {});
  vi.spyOn(fx, 'fxSparks').mockImplementation(() => {});
  vi.spyOn(audio, 'stopSting').mockImplementation(() => {});
  vi.spyOn(time, 'after').mockImplementation((_, fn) => { fn(); });
  vi.spyOn(wipe, 'wipeTransit').mockImplementation(async swap => { await swap(); });
});

afterEach(() => {
  for (const coins of flights) coins.clear();
  flights.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetProfileCache();
});

function game(phase: 'fight' | 'doors' = 'doors', treasureRoll = 1) {
  const coinsFx = new Coins();
  flights.add(coinsFx);
  const plan = chapterRoom('south', 2, 1);
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    phase, room: 1, region: 2, startRegion: 2, route: 'south', runMode: 'chapter', prologue: 0,
    locale: plan.locale, plan, nextRooms: [chapterRoom('south', 2, 2)], coins: 100, coinsFx,
    hero: { hp: 70, maxHp: 100, pos: new Vector3(), vel: new Vector3() },
    hud: { flask: { heal: vi.fn() } }, banner: { show: vi.fn() }, feed: { push: vi.fn() },
    perks: { moves: {}, owned: {} }, mods: {}, baseFoe: {}, rewardBag: [], northBuffs: [],
    claimedChests: new Set(), visited: ['fight', 'fight'], maps: [], shapes: [], usedPoolBosses: [],
    genBlessings: [], pieces: { treasureRoll }, healFeed: vi.fn(), sharpenable: () => [],
    ahead: [], dropAhead: vi.fn(), doors: [{ ex: { dir: [0, -1] } }], hideWorldPlates: vi.fn(),
    buildRoom: () => coinsFx.clear(),
  });
  return { show, coinsFx };
}

describe('铜钱飞行与房间断点', () => {
  it.each([
    ['gold', 1, 40], ['gold', 0, 20], ['mythic', 1, 55],
  ] as const)('开箱后立即中断，%s 箱种子 %i 的 %i 钱随已开箱状态保存', (tier, seed, amount) => {
    const { show } = game('doors', seed);
    show['reward'](0, tier);
    show['flushRunSave']();
    expect(show.coins).toBe(100);
    resetProfileCache();
    expect(loadRunSave()).toMatchObject({ cleared: true, coins: 100 + amount, claimedChests: [0] });
  });

  it('部分铜钱飞抵后反复保存与过门，实得之和不变，纯展示铜钱不重复发放', () => {
    const { show, coinsFx } = game();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    coinsFx.drop(new Vector3(), 8, 4);
    coinsFx.drop(new Vector3(3, 0, 0), 4, 1);
    coinsFx.drop(new Vector3(), 10, 0);
    for (let i = 0; i < 120 && show.coins === 100; ++i) show.coins += coinsFx.update(1 / 60, show.hero.pos);
    expect(show.coins).toBeGreaterThan(100);
    expect(show.coins).toBeLessThan(136);
    for (let i = 0; i < 2; ++i) {
      show['flushRunSave']();
      expect(loadRunSave()?.coins).toBe(136);
    }
    // A last drop after the previous save must also survive interruption during the wipe.
    coinsFx.drop(new Vector3(), 3, 1);
    show['leave'](0);
    expect(loadRunSave()).toMatchObject({ room: 1, cleared: true, coins: 139 });
    expect(show.coins).toBe(139);
    expect(coinsFx.update(1 / 60, show.hero.pos)).toBe(0);
    expect(show.room).toBe(2);
  });

  it('序章跨门存档和直接过门保留相同金额', () => {
    const { show, coinsFx } = game();
    show['prologue'] = 1;
    coinsFx.drop(new Vector3(), 6, 1);
    show['leave'](0);
    resetProfileCache();
    expect(profile().proKit).toMatchObject({ coins: 106, door: 0 });
    expect(show.coins).toBe(106);
  });

  it('战斗中断仍回到入房余额，清场后飞完再过门不重复入账', () => {
    const { show, coinsFx } = game('fight');
    show['saveRunCheckpoint'](false, true);
    show['reward'](0, 'gold');
    show['flushRunSave']();
    expect(loadRunSave()).toMatchObject({ cleared: false, coins: 100 });
    for (let i = 0; i < 120; ++i) show.coins += coinsFx.update(1 / 60, show.hero.pos);
    expect(show.coins).toBe(140);
    show['flushRunSave']();
    expect(loadRunSave()?.coins).toBe(100);
    show.phase = 'doors';
    show['flushRunSave']();
    expect(loadRunSave()?.coins).toBe(140);
    show['leave'](0);
    expect(show.coins).toBe(140);
  });
});
