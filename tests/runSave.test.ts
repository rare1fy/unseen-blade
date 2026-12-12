import { fresh, newGame, profile, save, resetProfileCache } from '../src/present/act/profile';
import { beginStoryPreview, endStoryPreview } from '../src/present/act/storyPreview';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearRunSave, prepareYardProfile, hasRunSave, loadRunSave, prepareRunResume, RUN_SAVE_KEY, runSaveLabel, saveRunState, type RunSave } from '../src/present/act/runSave';
import { boonCapFor, boonCount, applyBoon, drawBoons, upgradableBoons } from '../src/present/act/boons';
import { drawManuals } from '../src/present/act/manuals';
import { canStartRun, claimChapterClear } from '../src/present/act/chapters';
import { bank, runReward } from '../src/present/act/meta';
import { firstRoom, freshRewardBag, onward, settleReward } from '../src/present/act/run';
import { roomsIn, roomsWorth, pursuitStreakMul } from '../src/present/act/flow';
import { regionsFor } from '../src/present/act/regions';

const mem = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => { mem.clear(); },
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
};

Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true, writable: true });

function sampleSave(over: Partial<RunSave> = {}): RunSave {
  return {
    v: 1,
    at: 1700000000000,
    region: 1,
    room: 3,
    locale: 'ly_street',
    plan: { type: 'elite', locale: 'ly_street', reward: { k: 'boon', arch: 'blood' }, waves: [['hj_blade', 'hj_mob']], region: 1 },
    nextRooms: [
      { type: 'shop', locale: 'ly_street', reward: null, waves: [], region: 1 },
      { type: 'fight', locale: 'ly_street', reward: { k: 'coins', n: 55 }, waves: [['hj_mob']], region: 1 },
    ],
    cleared: false,
    shopSpecial: 'satchel',
    spentStations: ['buy_heal'],
    mapId: 'ly_m1',
    roomSeed: 12345,
    hp: 74,
    maxHp: 115,
    qi: 1.5,
    intent: 2,
    intentVal: 2.3,
    coins: 128,
    perks: { moves: { hs_cloud: true, fr_chase: true }, owned: { bleed: 1, sunder: 0 } },
    kills: 27,
    eliteKills: 2,
    bosses: 1,
    bossKilled: true,
    defy: 1,
    usedRevive: false,
    wine: true,
    ksShield: 1,
    ksRevenge: false,
    divineSchoolRun: 'blood',
    visited: ['fight', 'fight', 'rest', 'elite'],
    maps: ['hj_m1', 'ly_m1'],
    shapes: ['square', 'map'],
    usedPoolBosses: ['hj_boss'],
    genBlessings: [],
    baseFoe: { hp: 30, dmg: 12, aggression: 0.95, calm: 0.5, attackers: 2 },
    mods: {
      dmgMul: 1.1, critBonus: 0.05, dartBonus: 1, startCoins: 20, hpBonus: 15, deathDefy: 1,
      startIntent: 0, windupMul: 1, startManual: false, poiseHeal: 0, firstStrikeBonus: 0,
      styleBonus: 0, dashCdMul: 1, counterBonus: 0, markedDmgBonus: 0, poiseDmgMul: 1,
      rareOddsBonus: 0, interestRate: 0.1,
    },
    startManualDone: true,
    ...over,
  };
}

describe('mid-run checkpoint save (runSave)', () => {
  beforeEach(() => {
    mem.clear();
  });

  it('restores both locked gate maps and remaining rewards without refilling an empty bag', () => {
    const s = sampleSave({ mode: 'gauntlet', startRegion: 0, cleared: true, rewardBag: ['coins', 'boon', 'heal'] });
    s.nextRooms[0].map = 'yard_2';
    s.nextRooms[1].map = 'ly_kiln';
    saveRunState(s);
    expect(loadRunSave()?.nextRooms).toEqual(s.nextRooms);
    expect(loadRunSave()?.rewardBag).toEqual(['coins', 'boon', 'heal']);
    saveRunState({ ...s, rewardBag: [] });
    expect(loadRunSave()?.rewardBag).toEqual([]);
  });

  it('migrates old nested mapId values while retaining the independent stage checkpoint', () => {
    const s = sampleSave({ mode: 'gauntlet', startRegion: 0 });
    mockStorage.setItem(RUN_SAVE_KEY, JSON.stringify({
      ...s, plan: { ...s.plan, mapId: 'fallen_hall' },
      nextRooms: [
        { ...s.nextRooms[0], mapId: 'yard_2' },
        { ...s.nextRooms[1], mapId: 'bronze_street', map: 'ly_kiln' },
      ],
    }));
    const loaded = loadRunSave()!;
    expect(loaded.mapId).toBe('ly_m1');
    expect(loaded.plan).toEqual({ ...s.plan, map: 'fallen_hall' });
    expect(loaded.nextRooms).toEqual([{ ...s.nextRooms[0], map: 'yard_2' }, { ...s.nextRooms[1], map: 'ly_kiln' }]);
    saveRunState(loaded);
    expect(JSON.parse(mockStorage.getItem(RUN_SAVE_KEY)!).plan).not.toHaveProperty('mapId');
  });

  it('round-trips a complete mid-run snapshot cleanly', () => {
    expect(hasRunSave()).toBe(false);
    const s = sampleSave({ cleared: true, treasureRoll: 0, claimedChests: [0, 2], fragileShield: 9, wardShield: 14 });
    saveRunState(s);
    expect(hasRunSave()).toBe(true);
    const loaded = loadRunSave();
    expect(loaded).not.toBeNull();
    expect(loaded!.region).toBe(1);
    expect(loaded!.room).toBe(3);
    expect(loaded!.cleared).toBe(true);
    expect(loaded!.hp).toBe(74);
    expect(loaded).toMatchObject({ treasureRoll: 0, claimedChests: [0, 2], fragileShield: 9, wardShield: 14 });
    expect(loaded!.maxHp).toBe(115);
    expect(loaded!.coins).toBe(128);
    expect(loaded!.perks.moves).toEqual({ hs_cloud: true, fr_chase: true });
    expect(loaded!.perks.owned).toEqual({ bleed: 1, sunder: 0 });
    expect(loaded!.nextRooms).toHaveLength(2);
    expect(loaded!.spentStations).toEqual(['buy_heal']);
    expect(loaded!.shopSpecial).toBe('satchel');
    expect(loaded!.mapId).toBe('ly_m1');
    expect(loaded!.roomSeed).toBe(12345);
  });

  it('保留奖励袋的次序与重复项，华佗的免死已用掉后不能靠读档重置', () => {
    const s = sampleSave({
      route: 'north', mode: 'gauntlet', startRegion: 0,
      rewardBag: ['coins', 'maxHp', 'coins', 'heal', 'boon', 'meta'],
      northBuffs: ['xuhuang', 'huatuo', 'zhangliao', 'xiahoudun'],
    });
    for (const huatuoPoisonSave of [true, false]) {
      saveRunState({ ...s, huatuoPoisonSave });
      expect(loadRunSave()).toMatchObject({ rewardBag: s.rewardBag, northBuffs: s.northBuffs, huatuoPoisonSave });
    }
    saveRunState({ ...s, rewardBag: [] });
    expect(loadRunSave()!.rewardBag).toEqual([]);
  });

  it('忽略旧档缺省值与无效奖励，北道效果不能带入南道', () => {
    saveRunState(sampleSave());
    expect(loadRunSave()!.rewardBag).toBeUndefined();
    const malformed = {
      ...sampleSave(), route: 'north', rewardBag: [null, 'bad', 1, 'heal', 'heal'],
      northBuffs: ['xuhuang', 'xuhuang', 0, 'unknown'], huatuoPoisonSave: true,
    };
    mem.set(RUN_SAVE_KEY, JSON.stringify(malformed));
    expect(loadRunSave()).toMatchObject({ rewardBag: ['heal', 'heal'], northBuffs: ['xuhuang'], huatuoPoisonSave: false });
    mem.set(RUN_SAVE_KEY, JSON.stringify({ ...malformed, northBuffs: ['huatuo'], huatuoPoisonSave: 'false' }));
    expect(loadRunSave()!.huatuoPoisonSave).toBe(false);
    mem.set(RUN_SAVE_KEY, JSON.stringify({ ...malformed, route: 'south', northBuffs: ['huatuo'] }));
    expect(loadRunSave()).toMatchObject({ northBuffs: [], huatuoPoisonSave: false });
  });

  it('旧追击续档保留本间、双门、起点、连战保底及构筑', () => {
    const p = fresh();
    for (const mode of ['chapter', 'gauntlet'] as const) {
      const saved = sampleSave({ mode, startRegion: 0, chaseDepth: 1, clearedFirstIron: 8, clearedFloorIron: 36 });
      saveRunState(saved);
      const loaded = loadRunSave()!;
      expect(prepareRunResume(p, loaded)).toEqual({
        ...loaded, mode: 'chapter', startRegion: 0, chaseDepth: 1,
      });
      expect(loaded.nextRooms).toHaveLength(2);
    }
  });

  it('已击破首领且已领强化的追击续档恢复同一座门，缺门可重建，不重复领奖', () => {
    const p = fresh();
    const saved = sampleSave({
      mode: 'gauntlet', room: 6, cleared: true, startRegion: 0, chaseDepth: 2,
      plan: { type: 'boss', locale: 'ly_furnace', waves: [], reward: null, region: 1 },
    });
    const next = prepareRunResume(p, saved);
    expect(next).toMatchObject({
      mode: 'chapter', startRegion: 0, region: 1, room: 6, cleared: true, chaseDepth: 2,
      nextRooms: [], hp: saved.hp, perks: saved.perks, coins: saved.coins,
    });
    const exits = onward(next.room, next.visited, next.region, { mode: next.mode, boons: 1, ups: 1 }, 'south');
    expect(exits).toMatchObject([{ type: 'fight', region: 2 }]);
    expect(prepareRunResume(p, { ...next, nextRooms: exits }).nextRooms).toEqual(exits);
  });

  it('从线性版续档只重抽缺失的分岔，保留当前房间、已领状态与剧情歇脚单门', () => {
    const p = fresh(), s = sampleSave({ route: 'south', mode: 'chapter', startRegion: 1, cleared: true });
    const old = { ...s, nextRooms: s.nextRooms.slice(0, 1) };
    expect(prepareRunResume(p, old)).toMatchObject({ plan: old.plan, cleared: true, nextRooms: [], chaseDepth: 0 });
    const camp = { ...old, room: 4, visited: ['fight' as const], nextRooms: [{ ...old.nextRooms[0], type: 'rest' as const }] };
    expect(prepareRunResume(p, camp).nextRooms).toEqual(camp.nextRooms);
  });

  it('已全通路线的真正连战保留随机分岔，中途开始的旧追击转回主线', () => {
    const p = fresh();
    p.wins = 1;
    const saved = sampleSave({ route: 'south', mode: 'gauntlet', startRegion: 0, chaseDepth: 1 });
    expect(prepareRunResume(p, saved)).toEqual(saved);
    expect(prepareRunResume(p, { ...saved, startRegion: 1 }).mode).toBe('chapter');
    expect(prepareRunResume(p, { ...saved, route: 'north' }).mode).toBe('chapter');
  });

  it('migrates legacy manual & boon IDs cleanly on loadRunSave()', () => {
    saveRunState(sampleSave({ perks: { moves: { launch: true, chase: true, dbl: true }, owned: { bleed: 1, bladeWind: 2, passCut: 0 } } }));
    const loaded = loadRunSave();
    expect(loaded).not.toBeNull();
    expect(loaded!.perks.moves).toEqual({ hs_cloud: true, fr_chase: true });
    expect(loaded!.perks.owned).toEqual({ bleed: 1, sunder: 2, counterEdge: 0 });
  });

  it('分章前南线第七间仍能通往首领，两条线旧首领的房号都映射到当前章尾', () => {
    const p = fresh();
    saveRunState(sampleSave({ room: 6 }));
    const entry = prepareRunResume(p, loadRunSave()!);
    const [boss] = onward(entry.room, entry.visited, entry.region, { mode: entry.mode, boons: 2, ups: 0 }, 'south');
    expect(boss?.type).toBe('boss');
    for (const route of ['south', 'north'] as const) {
      const region = 1, oldRoom = route === 'south' ? 7 : 5;
      const [plan] = onward(5, ['shop'], region, { mode: 'chapter', boons: 2, ups: 0 }, route);
      saveRunState(sampleSave({ route, region, plan, room: oldRoom }));
      expect(prepareRunResume(p, loadRunSave()!)).toMatchObject({ room: 6, plan, region, route });
    }
  });

  it('旧版千里独行没有起点和连战次数，按已跨过的章节恢复，未全通的另一条线恢复为主线追击', () => {
    const p = fresh();
    p.northWins = p.wins = 1;
    const legacy = sampleSave({ route: 'north', mode: 'gauntlet', region: 1 });
    saveRunState(legacy);
    expect(prepareRunResume(p, loadRunSave()!)).toMatchObject({ mode: 'gauntlet', startRegion: 0, chaseDepth: 1 });
    const [plan] = onward(5, ['shop'], 1, { mode: 'gauntlet', boons: 2, ups: 0 }, 'north');
    saveRunState({ ...legacy, plan, room: 6, cleared: true, nextRooms: [] });
    expect(prepareRunResume(p, loadRunSave()!)).toMatchObject({ mode: 'gauntlet', startRegion: 0, chaseDepth: 2 });
    saveRunState({ ...legacy, route: 'south' });
    expect(prepareRunResume(p, loadRunSave()!)).toMatchObject({ mode: 'chapter', startRegion: 0, chaseDepth: 1 });
  });

  it.each(['south', 'north'] as const)('%s 千里独行多种子逐间存读，跨章继承构筑，失败保底，终章结算一次', route => {
    const chapters = regionsFor(route);
    const other = route === 'south' ? 'north' : 'south';
    const paths = new Set<string>();
    for (let seed = 1; seed <= 32; seed++) {
      let state = seed;
      const random = () => (state = state * 16807 % 2147483647) / 2147483647;
      const p = fresh();
      for (let i = 0; i < chapters.length; i++) {
        expect(canStartRun(p, route, 0, 'gauntlet')).toBe(false);
        expect(claimChapterClear(p, route, i)).toBeTruthy();
      }
      expect(canStartRun(p, route, 0, 'gauntlet')).toBe(true);
      const mode = 'gauntlet', plan = firstRoom(random, route, 0, mode);
      let s = sampleSave({
        route, mode, plan, startRegion: 0, region: 0, room: 0, chaseDepth: 0,
        visited: [], rewardBag: freshRewardBag(mode), kills: 0, eliteKills: 0, bosses: 0, bossKilled: false,
        perks: { moves: {}, owned: {} }, coins: 0, defy: 0, mapId: null, spentStations: [], shopSpecial: null,
      });
      const path = [];
      for (let ri = 0; ri < chapters.length; ri++) {
        const n = roomsIn(ri, route);
        for (let room = 0; room < n; room++) {
          expect([s.plan.region, s.chaseDepth]).toEqual([ri, ri]);
          const boss = room === n - 1, final = boss && ri === chapters.length - 1;
          expect(s.plan.type === 'boss').toBe(boss);
          if (room === 0) expect(s.plan.type).toBe('fight');
          if (boss) expect(s.plan.waves.flat()).toContain(chapters[ri].boss);
          path.push(s.plan.type);
          s.region = ri; s.room = room; s.locale = s.plan.locale;
          s.visited = [...(room ? s.visited : []), s.plan.type];
          const ctx = () => ({
            mode, bag: s.rewardBag, boons: boonCount(s.perks), ups: upgradableBoons(s.perks).length,
            manuals: Object.keys(s.perks.moves).length, boonCap: boonCapFor(s.chaseDepth),
          } as const);
          s.nextRooms = onward(room, s.visited, ri, ctx(), route, random);
          expect(s.nextRooms).toHaveLength(final ? 0 : room >= n - 2 ? 1 : 2);
          s.kills += s.plan.waves.flat().length;
          s.eliteKills += s.plan.waves.flat().filter(k => k.endsWith('*')).length;
          const reward = s.plan.reward;
          if (reward?.k === 'coins') s.coins += reward.n;
          if (reward?.k === 'maxHp') s.maxHp += reward.n;
          if (boss) {
            s.bosses++; s.bossKilled = true;
            expect(claimChapterClear(p, route, ri)).toBeNull();
          }
          if (final) break;
          if (boss) {
            const stats = { rooms: roomsWorth(ri, room, true, route, mode) + 2 * ri,
              kills: s.kills, elites: s.eliteKills, boss: true, won: true };
            const floor = runReward(stats);
            s.clearedFloorIron = floor.iron; s.clearedFloorHerb = floor.herb;
            s.chaseDepth = ri + 1;
            const lost = runReward({ ...stats, won: false, chaseDepth: s.chaseDepth, floorIron: floor.iron, floorHerb: floor.herb });
            expect(lost.iron).toBeGreaterThanOrEqual(Math.round(floor.iron * 0.75));
            expect(lost.herb).toBeGreaterThanOrEqual(Math.round(floor.herb * 0.75));
            expect(boonCapFor(s.chaseDepth)).toBe(7 + 2 * (ri + 1));
          }
          if (reward?.k === 'manual' || (boss && !ri && !ctx().manuals)) {
            const picks = drawManuals(s.perks.moves, 3, random, 'hanshan');
            s.perks.moves[picks[0].id] = true;
          } else if (reward?.k === 'boon' || s.plan.type === 'boon' || boss) {
            const picks = drawBoons('any', 3, random, s.perks, undefined, null,
              reward?.k === 'boon' ? reward.arch : null, 'hanshan', ctx().boonCap);
            expect(picks).toHaveLength(3);
            const pick = picks[Math.floor(random() * 3)];
            applyBoon(s.perks, pick.boon.id, pick.tier);
            expect(ctx().boons).toBeLessThanOrEqual(ctx().boonCap);
          }
          for (const door of s.nextRooms) door.reward = settleReward(door, ctx());
          s.cleared = true;
          saveRunState(s);
          const resumed = prepareRunResume(p, loadRunSave()!);
          expect({ ...resumed, at: s.at }).toMatchObject(s);
          s = resumed;
          s.plan = s.nextRooms[Math.floor(random() * s.nextRooms.length)];
          s.cleared = false;
        }
      }
      paths.add(path.join());
      expect(s.bosses).toBe(chapters.length);
      expect(s.chaseDepth).toBe(chapters.length - 1);
      const rooms = roomsWorth(s.region, s.room, true, route, mode) + (s.bosses - 1) * 2;
      const before = p.iron, stats = { route, rooms, kills: s.kills, elites: s.eliteKills, boss: true, won: true, finalWin: true };
      const payout = bank(p, { ...stats, chaseDepth: s.chaseDepth });
      expect(p.iron - before).toBe(payout.iron);
      expect(Math.abs(payout.iron - runReward(stats).iron * pursuitStreakMul(s.chaseDepth))).toBeLessThanOrEqual(1);
      expect(p.wins).toBe(1);
      expect(canStartRun(p, other, 0, 'gauntlet')).toBe(false);
    }
    expect(paths.size).toBeGreaterThan(1);
  });

  it('rejects malformed, outdated, or dead-hero snapshots safely', () => {
    mem.set(RUN_SAVE_KEY, '{not-json');
    expect(loadRunSave()).toBeNull();

    mem.set(RUN_SAVE_KEY, JSON.stringify({ ...sampleSave(), v: 99 }));
    expect(loadRunSave()).toBeNull();

    mem.set(RUN_SAVE_KEY, JSON.stringify({ ...sampleSave(), hp: 0 }));
    expect(loadRunSave()).toBeNull();

    mem.set(RUN_SAVE_KEY, JSON.stringify({ ...sampleSave(), region: 99 }));
    expect(loadRunSave()).toBeNull();

    for (const over of [
      { region: 1.5 }, { room: -1 }, { mode: 'gauntlet', room: 6 },
      { plan: { ...sampleSave().plan, waves: [null] } },
      { region: 4, room: 6, cleared: true, plan: { ...sampleSave().plan, type: 'boss' } },
    ]) {
      mem.set(RUN_SAVE_KEY, JSON.stringify({ ...sampleSave(), ...over }));
      expect(loadRunSave()).toBeNull();
    }
  });

  it('clears mid-run checkpoint on clearRunSave() and newGame()', () => {
    saveRunState(sampleSave());
    expect(hasRunSave()).toBe(true);
    clearRunSave();
    expect(hasRunSave()).toBe(false);

    saveRunState(sampleSave());
    expect(hasRunSave()).toBe(true);
    newGame();
    expect(hasRunSave()).toBe(false);
  });

  it('formats concise room and boss checkpoint labels', () => {
    expect(runSaveLabel(sampleSave({ region: 0, room: 0, plan: { type: 'fight', locale: 'hj_village', reward: null, waves: [] } }))).toContain('第一间');
    expect(runSaveLabel(sampleSave({ region: 1, room: 7, plan: { type: 'boss', locale: 'ly_furnace', reward: null, waves: [] } }))).toContain('首领间');
  });
});

it('rehearsing a boss cannot erase seen scenes or replace a real checkpoint', () => {
  mem.clear();
  resetProfileCache();
  const real = profile();
  real.seen.boss_intro_xp_boss = 1;
  real.seen.ch3_boss = 1;
  save();
  saveRunState(sampleSave());
  const snapshot = [...mem];
  try {
    beginStoryPreview(real);
    expect(profile().seen.boss_intro_xp_boss).toBeUndefined();
    delete profile().seen.ch3_boss;
    profile().seen.boss_intro_nr1_boss = 1;
    save();
    clearRunSave();
    saveRunState(sampleSave({ room: 7 }));
    expect([...mem]).toEqual(snapshot);
    profile().iron += 250;
    expect(prepareYardProfile('story')).toBe(false);
    expect(profile().iron).toBe(real.iron + 250);
    expect(prepareYardProfile('play')).toBe(true);
    expect(profile()).toBe(real);
    expect([...mem]).toEqual(snapshot);
    profile().iron = 17;
    save();
  } finally {
    endStoryPreview();
  }
  expect(profile()).toBe(real);
  expect(profile().seen.ch3_boss).toBe(1);
  expect(profile().seen.boss_intro_nr1_boss).toBeUndefined();
  resetProfileCache();
  expect(profile().iron).toBe(17);
  expect(profile().seen.boss_intro_xp_boss).toBe(1);
  expect(loadRunSave()?.room).toBe(3);
});
