import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audio } from '../src/audio/audio';
import * as cues from '../src/audio/cues';
import * as time from '../src/present/engine/clock';
import { ActShow, PRO_ROOM_IN, PRO_BRIDGE_IN, PRO_OUTER_IN, PRO_BOSS_IN, roomDefinition } from '../src/present/act/show';
import { Group, Vector3 } from 'three';
import { Gates, villageLanes } from '../src/present/act/gates';
import { chapterRoom } from '../src/present/act/campaign';
import { firstClearBonus } from '../src/present/act/chapters';
import { drawBoons, newPerks } from '../src/present/act/boons';
import { isBossKind, onward } from '../src/present/act/run';
import { runMods } from '../src/present/act/meta';
import { ensureGarden, totalSeeds } from '../src/present/act/garden';
import { equipKeepsake, keepsakeRooms, unlockKeepsake } from '../src/present/act/keepsakes';
import { profile, resetProfileCache, save } from '../src/present/act/profile';
import { clearRunSave, loadRunSave, prepareRunResume, saveRunState, type RunSave } from '../src/present/act/runSave';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  vi.spyOn(cues, 'cue').mockImplementation(() => {});
  vi.spyOn(audio, 'duckMusic').mockImplementation(() => {});
  vi.spyOn(time, 'after').mockImplementation((_, fn) => { fn(); });
  resetProfileCache();
  const p = profile();
  p.wins = 1;
  unlockKeepsake(p, 'duwu');
  equipKeepsake(p, 'duwu');
  ensureGarden(p).state.plots[0] = { seed: 'xuanzhi', rooms: 0, plantedAt: Date.now() };
  save();
});
afterEach(() => {
  resetProfileCache();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Keep the live checkpoint, inventory and clear code. Replace the scene, sound and menus.
function combat(entry?: RunSave) {
  const plan = entry?.plan ?? chapterRoom('south', 2, 1);
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    phase: 'fight', room: entry?.room ?? 1, region: 2, route: 'south', runMode: entry?.mode ?? 'chapter',
    startRegion: entry?.startRegion ?? 2, locale: plan.locale, plan, nextRooms: entry?.nextRooms ?? [],
    coins: 100, hero: { hp: 80, maxHp: 100 }, hud: {}, perks: { moves: {}, owned: {} },
    mods: runMods(profile()), baseFoe: {}, rewardBag: [], northBuffs: [], claimedChests: [],
    visited: ['fight', 'fight'], maps: [], shapes: [], usedPoolBosses: [], genBlessings: [],
    arrows: [], feed: { push: vi.fn() }, banner: { show: vi.fn() },
    finishRoomFightLog: vi.fn(), cancelQte: vi.fn(), queueAhead: vi.fn(),
    runEntrySave: entry ?? null, boonPick: vi.fn(), openDoors: vi.fn(),
  });
  show['saveRunCheckpoint'](false, true);
  return show;
}

describe('序章的两次分路', () => {
  it('残村同门分路、断桥双门，遭遇相同，外廊合流赴雪庭', () => {
    const route = [PRO_ROOM_IN, PRO_BRIDGE_IN, PRO_OUTER_IN, PRO_BOSS_IN];
    expect(route.map(input => input.nextRooms.length)).toEqual([2, 2, 1, 0]);
    for (const input of route.slice(0, 2)) {
      const { spec, arena } = roomDefinition(input);
      const exits = input === PRO_ROOM_IN ? ['back'] : ['left', 'right'];
      expect(spec.exits).toEqual(exits);
      expect(arena!.gates.filter(g => g.open).map(g => g.id).sort()).toEqual(exits);
      expect(input.nextRooms[0].waves).toEqual(input.nextRooms[1].waves);
    }
  });

  it.each([0, 1])('残村门槛第 %i 路只在清场后生效，原地与中线不误选', i => {
    const { arena } = roomDefinition(PRO_ROOM_IN);
    expect(arena!.gates).toHaveLength(1);
    const [g] = arena!.gates, lanes = villageLanes(g);
    const gates = new Gates(new Group(), arena!);
    try {
      const p = new Vector3(lanes[i].walk[0][0], 0, g.z + 1.5);
      const selected = () => lanes.filter(ex => gates.onGlow(p, ex.id)).map(ex => ex.id);
      gates.swingVillageGate(2);
      expect(selected()).toEqual([]);
      gates.open(p); gates.update(1);
      expect(selected()).toEqual([]);
      p.x = g.x;
      expect(selected()).toEqual([]);
      p.x = lanes[i].walk[0][0];
      expect(selected()).toEqual([i ? 'right' : 'left']);
      expect(gates.targets()[i].x).toBeCloseTo(p.x);
      expect(lanes[i].dir).toEqual([0, -1]);
    } finally { gates.dispose(); }
  });

  it.each([0, 1])('从第 %i 扇门进入后，直接清场与读档清场得到同一方向的奖励', async door => {
    for (const step of [2, 3] as const) {
      const plan = (step === 2 ? PRO_ROOM_IN : PRO_BRIDGE_IN).nextRooms[door];
      const show = combat();
      Object.assign(show, { prologue: step, plan, nextRooms: [], tut: { reset() {} }, buildRoom: vi.fn(),
        pickManuals: vi.fn(), manualPick: vi.fn(), hero: { hp: 67, maxHp: 100, weaponId: 'hanshan' } });
      show['savePrologueStep'](step === 2 ? 'bridge' : 'outer', door);
      resetProfileCache();
      for (const reload of [false, true]) {
        if (reload) {
          Object.assign(show, { plan: null, phase: 'fight' });
          await show['resumePrologueRoom'](step);
          expect(show.hero.hp).toBe(67);
        }
        await show['roomClear']();
        if (step === 2) {
          expect(show['boonPick']).toHaveBeenLastCalledWith(undefined, door === 0 ? 'blood' : 'poise');
        } else {
          const cards = vi.mocked(show['pickManuals']).mock.lastCall![0];
          expect(cards.map(m => m.id)).toEqual(door === 0 ? ['hs_wave', 'hs_rift'] : ['hs_twin', 'hs_cloud']);
        }
        expect(show['openDoors']).toHaveBeenCalledTimes(reload ? 2 : 1);
      }
    }
  });
  it('单门旧档沿用通用池，不替玩家选左路', async () => {
    const show = combat();
    Object.assign(show, { tut: { reset() {} }, buildRoom: vi.fn(), manualPick: vi.fn() });
    profile().proKit = { coins: 24, hp: 62, perks: newPerks() };
    for (const step of [2, 3] as const) {
      await show['resumePrologueRoom'](step);
      show.phase = 'fight';
      await show['roomClear']();
      expect(show.coins).toBe(24);
    }
    expect(show['boonPick']).toHaveBeenCalledWith(undefined, undefined);
    expect(show['manualPick']).toHaveBeenCalledOnce();
  });
});

describe('room recovery and permanent progression', () => {
  it.each([0.01, 0.99])('replaying after a disconnect grants the local choice again, but advances the garden and keepsake once (roll %f)', async roll => {
    vi.spyOn(Math, 'random').mockReturnValue(roll);
    const before = totalSeeds(profile());
    const show = combat();
    await show['roomClear']();
    show['flushRunSave']();
    resetProfileCache();
    expect(profile().garden?.plots[0]?.rooms).toBe(1);
    expect(totalSeeds(profile())).toBe(before + Number(roll < 0.3));
    const entry = prepareRunResume(profile(), loadRunSave()!);
    expect(entry.cleared).toBe(false);
    const replay = combat(entry);
    await replay['roomClear']();
    expect(replay['boonPick']).toHaveBeenCalledOnce();
    expect(keepsakeRooms(profile(), 'duwu')).toBe(1);
    expect(profile().garden?.plots[0]?.rooms).toBe(1);
    expect(totalSeeds(profile())).toBe(before + Number(roll < 0.3));
    replay['saveRunCheckpoint'](true);
    replay['phase'] = 'fight';
    replay['room']++;
    replay['saveRunCheckpoint'](false, true);
    await replay['roomClear']();
    expect(keepsakeRooms(profile(), 'duwu')).toBe(2);
  });

  it('cannot repay a gauntlet material door after interruption before the exits appear', async () => {
    const show = combat();
    show['runMode'] = 'gauntlet';
    show['startRegion'] = 0;
    show['plan']!.reward = { k: 'meta', iron: 6, herb: 6 };
    show['saveRunCheckpoint'](false, true);
    const { iron, herb } = profile();
    await show['roomClear']();
    resetProfileCache();
    const replay = combat(prepareRunResume(profile(), loadRunSave()!));
    await replay['roomClear']();
    expect(profile()).toMatchObject({ iron: iron + 6, herb: herb + 6 });
    expect(replay['boonPick']).not.toHaveBeenCalled();
    expect(replay['openDoors']).toHaveBeenCalledOnce();
  });

  it('a suspended purchase keeps the pre-payment save until a choice is made', () => {
    const show = combat();
    show['room'] = 5;
    show['plan'] = chapterRoom('south', 2, 5);
    const station = { id: 'buy_boon', done: false };
    Object.assign(show, { stations: { list: [station] } });
    show['phase'] = 'doors';
    show['saveRunCheckpoint'](true);
    show['phase'] = 'pick';
    station.done = true;
    show['coins'] -= 55;
    show['flushRunSave']();
    expect(loadRunSave()).toMatchObject({ cleared: true, spentStations: [], coins: 100 });
    show['perks'].owned.bleed = 0;
    show['phase'] = 'doors';
    show['saveRunCheckpoint'](true);
    expect(loadRunSave()).toMatchObject({ cleared: true, spentStations: ['buy_boon'], coins: 45, perks: { owned: { bleed: 0 } } });
  });

  it('title and post-victory transitions cannot reopen a cleared or settled combat room', () => {
    const show = combat();
    show['saveRunCheckpoint'](true);
    show['phase'] = 'title';
    show['flushRunSave']();
    expect(loadRunSave()?.cleared).toBe(true);
    clearRunSave();
    show['phase'] = 'pick';
    show['flushRunSave']();
    expect(loadRunSave()).toBeNull();
  });

  it.each([0, 1])('首领后按选择追击或归窑，沿用已生成的门和剧情模式 (%i)', async choice => {
    const p = profile(), show = combat();
    p.wins = 0;
    p.seen.ch3_boss_after = 1;
    const plan = chapterRoom('south', 2, 6);
    const exits = onward(6, ['boss'], 2, { mode: 'chapter', boons: 1, ups: 1 }, 'south');
    const pick = vi.fn(async () => choice);
    const bank = vi.fn();
    Object.assign(show, {
      room: 6, plan, nextRooms: exits, bosses: 0, bossHitTaken: true, chaseDepth: 0,
      eliteKills: 1, kills: 25, hero: { hp: 50, maxHp: 100 }, clearedFloorIron: 0, clearedFloorHerb: 0,
      clearedFirstIron: 0, clearedFirstHerb: 0, banner: { show: vi.fn(), hide: vi.fn() },
      cards: { open: pick }, hud: { flask: { heal: vi.fn() } }, end: bank,
      syncHeroMods: vi.fn(), healFeed: vi.fn(), currentWeaponId: () => 'hanshan',
    });
    await show['roomClear']();
    expect(pick).toHaveBeenCalledOnce();
    expect(show['nextRooms']).toBe(exits);
    expect(show['hero'].hp).toBe(choice ? 50 : 80);
    expect(show['currentBoonCap']()).toBe(choice ? 7 : 9);
    expect(show['runMode']).toBe('chapter');
    expect(show['scaleMode']).toBe(choice ? 'chapter' : 'gauntlet');
    expect(show['boonPick']).toHaveBeenCalledTimes(1 - choice);
    expect(show['openDoors']).toHaveBeenCalledTimes(1 - choice);
    expect(bank).toHaveBeenCalledTimes(choice);
    if (!choice) {
      show['saveRunCheckpoint'](true);
      expect(prepareRunResume(p, loadRunSave()!)).toMatchObject({
        mode: 'chapter', nextRooms: exits, cleared: true, chaseDepth: 1, startRegion: 2, hp: 80,
      });
    }
  });

  it('the interactive Cui finale grants boss progress once even when interrupted before the final choice', () => {
    const p = profile();
    p.wins = 0;
    const initialSeeds = totalSeeds(p), initialIron = p.iron;
    const play = (show: ActShow) => {
      Object.assign(show, {
        room: 6, region: 4, startRegion: 4, plan: chapterRoom('south', 4, 6), bosses: 0,
        cxHallSetpiece: { startFinale: vi.fn() }, cxRetreatFoes: [], foes: [],
        duel: { abort: vi.fn() }, banner: { hide: vi.fn() }, bossHitTaken: true,
      });
      show['saveRunCheckpoint'](false, true);
      show['startCxHallFinale'](Object.assign(Object.create(null), {
        mem: {}, extra: [], a: { root: {}, body: {}, setRunning: vi.fn() }, vel: { set: vi.fn() }, pos: {},
      }));
      expect(show['cxHallSetpiece']!.startFinale).toHaveBeenCalledOnce();
    };
    play(combat());
    resetProfileCache();
    play(combat(prepareRunResume(profile(), loadRunSave()!)));
    expect(totalSeeds(profile())).toBe(initialSeeds + 1);
    expect(profile().garden?.plots[0]?.rooms).toBe(1);
    expect(keepsakeRooms(profile(), 'duwu')).toBe(1);
    expect(profile().iron).toBe(initialIron + firstClearBonus('south', 4).iron);
  });
});

describe('repair of interrupted or outdated combat plans', () => {
  it.each(['south', 'north'] as const)('%s restores a missing encounter without rerolling its map or reward', route => {
    combat();
    const plan = chapterRoom(route, 2, 1), entry = loadRunSave()!;
    for (const waves of [[], [[]], [['dummy']]]) {
      saveRunState({ ...entry, route, plan: { ...plan, waves } });
      expect(prepareRunResume(profile(), loadRunSave()!).plan).toEqual(plan);
    }
    const boss = chapterRoom(route, 2, 6);
    saveRunState({ ...entry, route, room: 6, plan: { ...boss, waves: plan.waves } });
    expect(prepareRunResume(profile(), loadRunSave()!).plan).toEqual(boss);
  });

  it('a stale fork cannot bypass a boss or skip regions, and a damaged roster keeps its locked map', () => {
    combat();
    const entry = { ...loadRunSave()!, mode: 'gauntlet' as const, startRegion: 0, room: 5, cleared: true };
    const [boss] = onward(5, ['fight'], 2, { mode: 'gauntlet', boons: 1, ups: 1 }, 'south');
    const p = profile();
    expect(prepareRunResume(p, { ...entry, nextRooms: [entry.plan] }).nextRooms).toEqual([]);
    const repaired = prepareRunResume(p, { ...entry, nextRooms: [{ ...boss, map: 'baimen', waves: [] }] });
    expect(repaired.nextRooms[0].waves.flat().some(isBossKind)).toBe(true);
    expect(repaired.nextRooms[0].map).toBe('baimen');
    const clearedBoss = { ...entry, room: 6, plan: boss };
    expect(prepareRunResume(p, { ...clearedBoss, nextRooms: [chapterRoom('south', 4, 0)] }).nextRooms).toEqual([]);
    const next = chapterRoom('south', 3, 0);
    expect(prepareRunResume(p, { ...clearedBoss, nextRooms: [next] }).nextRooms).toEqual([next]);
  });
});

it('the gauntlet opening school offers a usable starter and no effects requiring an absent setup', () => {
  const openers = {
    blood: ['bleed', 'arteryCut'], poise: ['sunder', 'heavyEdge'],
    shadow: ['pin', 'shadowMark'], gale: ['swiftWind', 'wardQi', 'counterEdge'],
  };
  const dormant = ['bloodlust', 'bloodMist', 'clotBurst', 'crimsonStep', 'shadowEcho', 'darkSnare', 'windShield'];
  for (const school of ['blood', 'poise', 'shadow', 'gale'] as const) {
    for (let i = 0; i < 64; i++) {
      const picks = drawBoons('any', 3, () => i / 64, newPerks(), undefined, null, school);
      expect(new Set(picks.map(x => x.boon.id)).size).toBe(3);
      expect(picks.every(x => x.boon.arch === school && !dormant.includes(x.boon.id))).toBe(true);
      expect(picks.some(x => openers[school].includes(x.boon.id))).toBe(true);
    }
  }
});
