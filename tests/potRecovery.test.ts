import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Group } from 'three';
import { Breakables } from '../src/present/act/breakables';
import { BreakLogic } from '../src/present/act/breakLogic';
import { Coins } from '../src/present/act/coins';
import { resetProfileCache } from '../src/present/act/profile';
import { loadRunSave, RUN_SAVE_KEY, type RunSave } from '../src/present/act/runSave';
import { ActShow, roomDefinition } from '../src/present/act/show';
import { Solids } from '../src/present/act/solids';

const cleanup: Array<() => void> = [];
beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  resetProfileCache();
});
afterEach(() => {
  cleanup.splice(0).forEach(dispose => dispose());
  resetProfileCache();
  vi.unstubAllGlobals();
});

// Build actual map props, resolve a real hit, and load the saved wallet. Only the drop roll is fixed.
function room(saved?: RunSave, roll = 0, map?: string, seed = 177) {
  const plan = saved?.plan ?? { type: 'fight' as const, locale: 'hj_village', waves: [['hj_mob']], reward: null, map };
  const input = { isYard: false, room: 1, locale: plan.locale, plan, recent: [], viewSpec: null, forceSpec: null,
    noArena: false, nextRooms: [plan, plan], seed: saved?.roomSeed ?? seed, map: saved?.mapId ?? map };
  const { spec, arena } = roomDefinition(input);
  const solids = new Solids(), props = new Breakables(new Group(), solids), coinsFx = new Coins();
  cleanup.push(() => { props.dispose(); coinsFx.clear(); });
  props.logic = new BreakLogic(() => roll);
  for (const _ of props.buildSteps(arena!.props, [], true)) { /* finish the build */ }
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    ...input, phase: 'doors', region: 0, route: 'south', runMode: 'chapter', startRegion: 0, spec, arena,
    coins: saved?.coins ?? 100, coinsFx, props, solids, hero: { hp: 70, maxHp: 100 }, refreshGridBlocks() {},
    perks: { moves: {}, owned: {} }, mods: {}, baseFoe: {}, rewardBag: [], northBuffs: [], claimedChests: new Set(),
    visited: ['fight', 'fight'], maps: [], shapes: [], usedPoolBosses: [], genBlessings: new Set(),
  });
  if (saved) show['restoreBrokenPots'](saved);
  const pots = props.logic.props.filter(p => p.kind === 'pot');
  const smash = (index: number) => {
    const outcome = props.logic.hit(pots[index], { src: 'hero', dir: [1, 0] });
    show['applyProps'](outcome, true);
    return outcome.events;
  };
  return { show, props, solids, pots, smash, coinsFx };
}

describe('清场断点中的陶罐', () => {
  it('固定地图反复续档，已经出钱的罐子不再出钱，原先没砸的仍可砸', () => {
    const live = room(undefined, 0, 'bronze_street');
    live.smash(0);
    live.show['flushRunSave']();
    expect(loadRunSave()?.coins).toBe(103);
    const next = room(loadRunSave()!);
    next.smash(0);
    next.show['flushRunSave']();
    expect(loadRunSave()?.coins).toBe(103);
    expect(next.solids.list.find(s => s.tag === next.pots[0])?.on).toBe(false);
    expect(next.props.root.children.some(g => g.position.x === next.pots[0].x && g.position.z === next.pots[0].z)).toBe(false);
    expect(next.pots[1].state).toBe('idle');
    next.smash(1);
    expect(loadRunSave()?.coins).toBe(106);
    const again = room(loadRunSave()!);
    expect(again.smash(0)).toEqual([]);
    expect(again.smash(1)).toEqual([]);
  });

  it('空罐不重抽，随机布景沿用实际种子，普通下一房可再次掉落', () => {
    const live = room(undefined, 0.9);
    live.smash(0);
    live.show['flushRunSave']();
    const save = loadRunSave()!;
    expect(save.roomSeed).toBe(177);
    const next = room(save, 0, undefined, 341);
    expect(next.pots.map(p => [p.x, p.z])).toEqual(live.pots.map(p => [p.x, p.z]));
    expect(next.smash(0)).toEqual([]);
    expect(next.coinsFx.pendingValue).toBe(0);
    const fresh = room();
    fresh.smash(0);
    expect(fresh.coinsFx.pendingValue).toBe(3);
  });

  it('战斗中断同时回退铜钱与陶罐，战中砸过的罐子清场后保持破碎', () => {
    const live = room();
    live.show.phase = 'fight';
    live.show['saveRunCheckpoint'](false, true);
    live.smash(0);
    live.show['flushRunSave']();
    expect(loadRunSave()).toMatchObject({ cleared: false, coins: 100 });
    const replay = room(loadRunSave()!);
    expect(replay.pots[0].state).toBe('idle');
    live.show.phase = 'doors';
    live.show['saveRunCheckpoint'](true);
    expect(loadRunSave()?.coins).toBe(103);
    expect(room(loadRunSave()!).pots[0].state).toBe('gone');
  });

  it('旧档、坏数据或地图已变更时不误删原地其他罐子', () => {
    const live = room(undefined, 0, 'hj_ridge');
    live.smash(0);
    live.show['flushRunSave']();
    const save = loadRunSave()!;
    for (const patch of [{ brokenPots: undefined }, { brokenPots: [null, 4, ['a', 2], [0]] }, { roomSeed: -1 }]) {
      localStorage.setItem(RUN_SAVE_KEY, JSON.stringify({ ...save, ...patch }));
      const resumed = room(loadRunSave()!);
      expect(resumed.show.coins).toBe(103);
      expect(resumed.pots.every(p => p.state === 'idle')).toBe(true);
    }
  });
});
