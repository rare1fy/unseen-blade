// 分章独立肉鸽与断碑古窑无缝自然分岔山道单测（feat/chapter-crossroads）：
// 覆盖 chapters.ts 进度/旧档兼容、meta.ts finalWin 保护、run.ts 7 间构筑加速节奏、
// 以及 hideoutTrails.ts + hideout.ts 无缝拓宽地形、实体环境路障、三态里程界碑与院内↔岔路实时气候插值。
import { describe, expect, it, vi } from 'vitest';

const applyMoodSpy = vi.fn();
const ambientTickSpy = vi.fn();
const weatherSoundSpy = vi.fn();
const cueSpy = vi.fn();

vi.mock('../src/present/scenes/stage', () => ({
  applyMood: (...args: unknown[]) => applyMoodSpy(...args),
  showStage: vi.fn(),
  currentStage: vi.fn(),
  followShadow: vi.fn(),
}));
vi.mock('../src/present/scenes/cards', () => ({
  ambientTick: (...args: unknown[]) => ambientTickSpy(...args),
  addCardKind: vi.fn(),
}));
vi.mock('../src/present/look/post', () => ({
  GRADE: { exposure: 1.2, bloomThreshold: 1.18 },
}));
vi.mock('../src/audio/audio', () => ({
  audio: { setWeatherSound: (...args: unknown[]) => weatherSoundSpy(...args) },
}));
vi.mock('../src/audio/cues', () => ({
  cue: (...args: unknown[]) => cueSpy(...args),
}));
vi.mock('../src/present/fx/fx', () => ({
  trailSeg: vi.fn(), fxRing: vi.fn(), fxSparks: vi.fn(), fxSmoke: vi.fn(), fxGlow: vi.fn(), fxEmbers: vi.fn(), fxFlare: vi.fn(), fxImpact: vi.fn(), fxChips: vi.fn(),
}));
vi.mock('../src/present/fx/skillFx', () => ({ fxAfterimage: vi.fn(), fxBolt: vi.fn(), fxShock: vi.fn() }));
vi.mock('../src/present/fx/blocks', () => ({ addBlock: vi.fn() }));
vi.mock('../src/present/bestiary/battle', () => ({ BattleActor: class {} }));
vi.mock('../src/present/ronin/models', () => ({}));

import * as THREE from 'three';
import { VoxWorld } from '../src/present/look/voxkit';
import { CELL } from '../src/present/bestiary/kit';
import { REGIONS, NORTH_REGIONS } from '../src/present/act/regions';
import { BOSS_AFTER } from '../src/present/act/scripts';
import type { Profile } from '../src/present/act/profile';
import {
  isChapterCleared, isChapterUnlocked, clearedChapterCount, isGauntletUnlocked,
  currentTargetChapter, chapterState, markChapterCleared, firstClearBonus, claimChapterClear, canStartRun, hasSouthWin,
} from '../src/present/act/chapters';
import { bank } from '../src/present/act/meta';
import { shopPriceMul, roomsIn } from '../src/present/act/flow';
import { doorsFrom, firstRoom, freshRewardBag, onward, RUN_ROOMS, type RoomType } from '../src/present/act/run';
import { hideoutProgress, recordStageProgress } from '../src/present/act/hideoutProgress';
import { beginStoryPreview, endStoryPreview, previewProfile } from '../src/present/act/storyPreview';
import { HIDEOUT, hideoutScene, hideoutSolids } from '../src/present/act/hideout';
import {
  HIDEOUT_TRAILS, HideoutTrailAtmosphere, TrailMistVeil, buildTrailStateMesh, hideoutTrailLockSolids, isOnHideoutTrail,
} from '../src/present/act/hideoutTrails';
import { GROUND_FOG } from '../src/present/look/groundFog';
import { clampWithDoors } from '../src/present/act/doorClamp';
import { Solids, type Solid } from '../src/present/act/solids';
import { LOCALES } from '../src/present/asm/registry';
import type { Locale } from '../src/present/asm/types';
import font from '../ui/font.js';
import EN from '../src/present/act/en.json';

for (const r of [...REGIONS, ...NORTH_REGIONS]) {
  for (const id of [...r.locales, r.bossLocale]) {
    LOCALES[id] ??= { id, name: id, theme: 'test', layouts: [], landmarks: [], groups: [], floor() {} } as Locale;
  }
}

const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function freshProfile(patch: Partial<Profile> = {}): Profile {
  return {
    v: 1, iron: 0, herb: 0, runs: 0, wins: 0, deaths: 0, bestRegion: 0,
    perks: {}, mirror: {}, seen: {}, bonds: {}, at: 0,
    ...patch,
  };
}

describe('主线分章进度与通关后的千里独行（chapters.ts）', () => {
  it('首通过场前即入账，读档再战不重复发放', () => {
    const p = freshProfile();
    const reward = firstClearBonus('south', 0);
    expect(claimChapterClear(p, 'south', 0)).toEqual(reward);
    const resumed = JSON.parse(JSON.stringify(p));
    expect(claimChapterClear(resumed, 'south', 0)).toBeNull();
    expect(resumed).toMatchObject({ ...reward, southCleared: [0] });
  });
  it('全新存档仅开首章、逐章通关永久解封下一章、全章通关解封千里独行', () => {
    const p = freshProfile();
    expect(isChapterUnlocked(p, 'south', 0)).toBe(true);
    expect(isChapterUnlocked(p, 'south', 1)).toBe(false);
    expect(chapterState(p, 'south', 0)).toBe('active');
    expect(chapterState(p, 'south', 1)).toBe('locked');
    expect(currentTargetChapter(p, 'south')).toBe(0);
    expect(isGauntletUnlocked(p, 'south')).toBe(false);

    expect(markChapterCleared(p, 'south', 0)).toBe(true);
    expect(markChapterCleared(p, 'south', 0)).toBe(false);
    expect(chapterState(p, 'south', 0)).toBe('cleared');
    expect(chapterState(p, 'south', 1)).toBe('active');
    expect(chapterState(p, 'south', 2)).toBe('locked');
    expect(currentTargetChapter(p, 'south')).toBe(1);
    expect(clearedChapterCount(p, 'south')).toBe(1);

    for (let i = 1; i < REGIONS.length; i++) expect(markChapterCleared(p, 'south', i)).toBe(true);
    expect(clearedChapterCount(p, 'south')).toBe(REGIONS.length);
    expect(isGauntletUnlocked(p, 'south')).toBe(true);

    expect(isChapterUnlocked(p, 'north', 0)).toBe(true);
    expect(isChapterUnlocked(p, 'north', 1)).toBe(false);
    for (let i = 0; i < NORTH_REGIONS.length; i++) expect(markChapterCleared(p, 'north', i)).toBe(true);
    expect(isGauntletUnlocked(p, 'north')).toBe(true);
  });

  it('旧版一命五关存档平滑兼容（seen / bestRegion / wins / northWins）', () => {
    const pSeen = freshProfile({ seen: { [BOSS_AFTER[0]]: 1 } });
    expect(isChapterCleared(pSeen, 'south', 0)).toBe(true);
    expect(isChapterUnlocked(pSeen, 'south', 1)).toBe(true);
    expect(isChapterUnlocked(pSeen, 'south', 2)).toBe(false);

    const pBest = freshProfile({ bestRegion: 2 });
    expect(isChapterCleared(pBest, 'south', 0)).toBe(true);
    expect(isChapterCleared(pBest, 'south', 1)).toBe(true);
    expect(isChapterUnlocked(pBest, 'south', 2)).toBe(true);

    const pWin = freshProfile({ wins: 1 });
    for (let i = 0; i < REGIONS.length; i++) expect(isChapterCleared(pWin, 'south', i)).toBe(true);
    expect(isGauntletUnlocked(pWin, 'south')).toBe(true);

    const pNorthWin = freshProfile({ northWins: 1 });
    for (let i = 0; i < NORTH_REGIONS.length; i++) expect(isChapterCleared(pNorthWin, 'north', i)).toBe(true);
    expect(isGauntletUnlocked(pNorthWin, 'north')).toBe(true);
  });

  it('北道老档缺少斩链标记时，古窑铁锁和出发条件认同一份通关进度', () => {
    const proofs: Partial<Profile>[] = [
      { northCleared: [0] }, { seen: { north_after_1: 1 } }, { northBestRegion: 1 },
      { northCleared: [0, 1, 2, 3] }, { seen: { north_win: 1 } }, { wins: 1, northWins: 1 },
    ];
    for (const proof of proofs) {
      const p = freshProfile(proof);
      expect(hideoutProgress(p)).toMatchObject({ northReady: true, northUnlocked: true });
      expect(canStartRun(p, 'north', 0, 'chapter')).toBe(true);
      expect(canStartRun(p, 'north', 1, 'chapter')).toBe(true);
      expect(canStartRun(p, 'north', 0, 'gauntlet')).toBe(isChapterCleared(p, 'north', 3));
      expect(canStartRun(p, 'south', 1, 'chapter')).toBe(false);
      expect(p.seen.north_unlocked).toBeUndefined();
    }
  });

  it('新档要先完成杜五的空车剧情，尝试次数和无效进度不能代替斩链', () => {
    const p = freshProfile({ northRuns: 5, northCleared: [-1, 99], northBestRegion: 99 });
    expect(hideoutProgress(p)).toMatchObject({ northReady: false, northUnlocked: false });
    p.bestRegion = 2;
    p.bonds.duwu = 1;
    expect(hideoutProgress(p).northReady).toBe(false);
    p.seen.duwu_road_1 = 1;
    expect(hideoutProgress(p)).toMatchObject({ northReady: true, northUnlocked: false });
    expect(canStartRun(p, 'north', 0, 'chapter')).toBe(false);
    for (const flag of ['north_unlocked', 'duwu_dead']) {
      const after = freshProfile({ seen: { [flag]: 1, duwu_missing: 1 } });
      expect(hideoutProgress(after).northUnlocked).toBe(true);
      expect(hideoutProgress(after).visibleNpcs).not.toContain('duwu');
      expect(canStartRun(after, 'north', 0, 'chapter')).toBe(true);
    }
  });

  it('南道旧档只保留前两章通关记录时仍需羁绊并等斩链', () => {
    const p = freshProfile({ southCleared: [0, 1] });
    expect(hideoutProgress(p).northReady).toBe(false);
    p.bonds.duwu = 2;
    expect(hideoutProgress(p)).toMatchObject({ northReady: true, northUnlocked: false });
    expect(canStartRun(p, 'north', 0, 'chapter')).toBe(false);
    p.southCleared = [1];
    expect(hideoutProgress(p).northReady).toBe(false);
  });

  it('北道旧档缺失分线胜场计数时不把总胜场算作南道胜场', () => {
    for (const old of [
      freshProfile({ wins: 1, seen: { north_win: 1 } }),
      freshProfile({ wins: 2, northCleared: [0, 1, 2, 3] }),
    ]) {
      expect(isGauntletUnlocked(old, 'north')).toBe(true);
      expect(isGauntletUnlocked(old, 'south')).toBe(false);
      expect(isGauntletUnlocked({ ...old, seen: { ...old.seen, ending_b: 1 } }, 'south')).toBe(true);
    }
  });

  it('剧情试映可以在已通北道的副本里回看斩链，同时保留玩家原档的通路', () => {
    const real = freshProfile({ northCleared: [0], bestRegion: 2, bonds: { duwu: 2 } });
    beginStoryPreview(real);
    try {
      expect(hideoutProgress(previewProfile!)).toMatchObject({ northReady: true, northUnlocked: false });
      previewProfile!.seen.north_unlocked = 1;
      expect(hideoutProgress(previewProfile!).northUnlocked).toBe(true);
      expect(hideoutProgress(real).northUnlocked).toBe(true);
      expect(real.seen.north_unlocked).toBeUndefined();
    } finally {
      endStoryPreview();
    }
  });

  it('各路线只有全通后才可从第一章开始千里独行，失败或重打不改变门禁', () => {
    for (const route of ['south', 'north'] as const) {
      const p = freshProfile();
      if (route === 'north') {
        expect(canStartRun(p, route, 0, 'chapter')).toBe(false);
        p.seen.north_unlocked = 1;
      }
      const list = route === 'south' ? REGIONS : NORTH_REGIONS;
      for (let i = 0; i < list.length; i++) {
        expect(canStartRun(p, route, i, 'chapter')).toBe(true);
        expect(canStartRun(p, route, i + 1, 'chapter')).toBe(false);
        expect(canStartRun(p, route, 0, 'gauntlet')).toBe(false);
        recordStageProgress(p, i, roomsIn(i, route) - 1, route);
        bank(p, { route, rooms: 6, kills: 18, elites: 1, boss: false, won: false });
        expect(canStartRun(p, route, 0, 'gauntlet')).toBe(false);
        expect(markChapterCleared(p, route, i)).toBe(true);
        expect(markChapterCleared(p, route, i)).toBe(false);
        bank(p, { route, rooms: 7, kills: 20, elites: 1, boss: true, won: true, finalWin: i === list.length - 1 });
      }
      expect(canStartRun(p, route, 0, 'gauntlet')).toBe(true);
      expect(canStartRun(p, route, 1, 'gauntlet')).toBe(false);
      expect(canStartRun(p, route === 'south' ? 'north' : 'south', 0, 'gauntlet')).toBe(false);
      expect(p.wins).toBe(1);
      expect(hasSouthWin(p)).toBe(route === 'south');
      expect(p.northWins ?? 0).toBe(route === 'north' ? 1 : 0);
      expect(p.northRuns ?? 0).toBe(route === 'north' ? list.length * 2 : 0);
    }
  });

  it('旧档北线计入总胜也不解锁南线，旧版结局与南线胜场仍然有效', () => {
    const p = freshProfile({ wins: 1, northWins: 1, southCleared: [0, 1] });
    expect(hasSouthWin(p)).toBe(false);
    expect(isGauntletUnlocked(p, 'south')).toBe(false);
    expect(isGauntletUnlocked(p, 'north')).toBe(true);
    expect(currentTargetChapter(p, 'south')).toBe(2);
    expect(isGauntletUnlocked({ ...p, wins: 2 }, 'south')).toBe(true);
    expect(isGauntletUnlocked({ ...p, seen: { ending_b: 1 } }, 'south')).toBe(true);
    expect(isGauntletUnlocked(freshProfile({ bestRegion: 99 }), 'south')).toBe(false);
    expect(canStartRun(freshProfile({ southCleared: [3] }), 'south', 4, 'chapter')).toBe(false);
  });

  it('首斩重赏随章节递增，且北线高于南线', () => {
    for (let i = 1; i < 5; i++) {
      expect(firstClearBonus('south', i).iron).toBeGreaterThan(firstClearBonus('south', i - 1).iron);
    }
    expect(firstClearBonus('north', 0).iron).toBeGreaterThan(firstClearBonus('south', 0).iron);
  });

  it('bank() 仅在终章/全线通关（finalWin）时自增 p.wins，避免首章过关误开北线剧情门', () => {
    const p = freshProfile();
    bank(p, { rooms: 7, kills: 20, elites: 1, boss: true, won: true, finalWin: false });
    expect(p.chapterWins).toBe(1);
    expect(p.wins).toBe(0);

    bank(p, { rooms: 7, kills: 25, elites: 1, boss: true, won: true, finalWin: true });
    expect(p.chapterWins).toBe(2);
    expect(p.wins).toBe(1);
  });
});

describe('单章 7 间构筑加速节奏（run.ts + flow.ts）', () => {
  it('南线 5 章与北线 4 章统一为 7 间（6 间 + 1 间首领）', () => {
    expect(RUN_ROOMS).toBe(7);
    for (let i = 0; i < REGIONS.length; i++) expect(roomsIn(i, 'south')).toBe(7);
    for (let i = 0; i < NORTH_REGIONS.length; i++) expect(roomsIn(i, 'north')).toBe(7);
  });

  it('九章首战从流派起步，三五间能选刀谱，首领后有追击出口，终章不越界', () => {
    for (const route of ['south', 'north'] as const) {
      const list = route === 'south' ? REGIONS : NORTH_REGIONS;
      for (const [ri, region] of list.entries()) for (let seed = 1; seed <= 64; seed++) {
        const random = rng(3793 * seed + ri);
        const f = firstRoom(random, route, ri);
        expect(f.type).toBe('fight');
        expect(f.reward).toMatchObject({ k: 'boon', arch: expect.any(String) });
        const ctx = { mode: 'chapter' as const, boons: 1, ups: 1, manuals: 0, bag: freshRewardBag() };
        const visited: RoomType[] = [f.type];
        for (let room = 0; room < 6; room++) {
          const pair = onward(room, visited, ri, ctx, route, random);
          expect(pair).toHaveLength(room === 5 ? 1 : 2);
          if (room === 5) expect(pair[0].waves.flat()).toContain(region.boss);
          else {
            expect(pair[0].type).not.toBe(pair[1].type);
            expect(pair.some(p => p.type === 'fight' || p.type === 'elite')).toBe(true);
          }
          if (room === 1 || room === 3) expect(pair.some(p => p.reward?.k === 'manual')).toBe(true);
          const chosen = pair[Math.floor(random() * pair.length)];
          if (chosen.reward?.k === 'manual') ctx.manuals++;
          if (['rest', 'shop', 'boon'].includes(visited[room])) expect(['fight', 'elite', 'boss']).toContain(chosen.type);
          visited.push(chosen.type);
        }
        const next = onward(6, visited, ri, ctx, route, random);
        if (ri === list.length - 1) expect(next).toEqual([]);
        else expect(next).toMatchObject([{ type: 'fight', region: ri + 1 }]);
      }
    }
  });

  it('剧情歇脚能兜底，前一间不会接行商，刀谱满时改给流派且不消耗奖励袋', () => {
    for (const route of ['south', 'north'] as const) for (let seed = 1; seed <= 100; seed++) {
      const random = rng(seed * 3911);
      const ctx = { boons: 1, ups: 1, manuals: 2, storyRest: true, bag: freshRewardBag() };
      const seen: RoomType[] = ['fight', 'fight', 'shop', 'fight'];
      const fifth = doorsFrom(3, seen, random, 0, ctx, route);
      expect(fifth.map(p => p.type).sort()).toEqual(['elite', 'fight']);
      expect(fifth[0].reward).toMatchObject({ k: 'boon', arch: expect.any(String) });
      expect(ctx.bag.length).toBe(fifth[0].type === 'fight' ? 8 : 7);
      expect(doorsFrom(4, [...seen, fifth[0].type], random, 0, ctx, route)).toMatchObject([{ type: 'rest' }]);
      expect(doorsFrom(4, [...seen, 'rest'], random, 0, ctx, route).map(p => p.type).sort()).toEqual(['elite', 'fight']);
      const chasing = { ...ctx, pursuing: true };
      expect(doorsFrom(5, [...seen, 'fight', 'rest'], random, 0, chasing, route)[0].waves).toEqual([[(route === 'north' ? NORTH_REGIONS : REGIONS)[0].boss]]);
    }
  });

  it('千里独行固定刀谱不消耗奖励袋，下一次普通战仍能抽到袋内最后一张秘传', () => {
    const ctx = { mode: 'gauntlet' as const, boons: 1, ups: 1, bag: freshRewardBag('gauntlet').slice(0, 1) };
    const doors = onward(1, ['fight', 'fight'], 0, ctx, 'south', () => 0);
    expect(doors[0]).toMatchObject({ type: 'fight', reward: { k: 'manual' } });
    expect(ctx.bag).toEqual(['boon']);
    const next = onward(2, ['fight', 'fight', 'fight'], 0, ctx, 'south', () => 0);
    expect(next[0]).toMatchObject({ type: 'fight', reward: { k: 'boon' } });
    expect(ctx.bag).toEqual([]);
  });

  it('商店物价在单章模式保持亲民，千里独行模式更高', () => {
    expect(shopPriceMul(0, 'chapter')).toBe(1.0);
    expect(shopPriceMul(4, 'chapter')).toBeLessThanOrEqual(1.25);
    expect(shopPriceMul(4, 'gauntlet')).toBeGreaterThan(shopPriceMul(4, 'chapter'));
  });
});

describe('断碑古窑无缝自然分岔山道（hideout.ts + hideoutTrails.ts）', () => {
  function mockCtx(w: VoxWorld) {
    return {
      w,
      cut: new VoxWorld(CELL),
      cutRow: () => new VoxWorld(CELL),
      root: new THREE.Group(),
      light: vi.fn(),
      flame: vi.fn(),
      smoke: vi.fn(),
      mist: vi.fn(),
      shaft: vi.fn(),
      ribbon: vi.fn(),
      glow: vi.fn(),
      water: vi.fn(),
      ambient: vi.fn(),
      rune: vi.fn(),
      onPhase: vi.fn(),
      add: vi.fn(),
      cutEaves: vi.fn(),
      earthHole: vi.fn(),
      cards: { add: vi.fn() },
    } as never;
  }

  it('11 条自然分岔山道（嵩南 4 + 东岸药田水路 2 + 北出 5）全部位于拓宽古窑边界内，且首章拉近、互不重叠', () => {
    expect(HIDEOUT_TRAILS.length).toBe(11);
    expect(HIDEOUT_TRAILS.filter(t => t.route === 'south').length).toBe(6);
    expect(HIDEOUT_TRAILS.filter(t => t.route === 'north').length).toBe(5);
    expect(HIDEOUT_TRAILS.filter(t => t.wing === 'south').length).toBe(4);
    expect(HIDEOUT_TRAILS.filter(t => t.wing === 'east').length).toBe(2);
    expect(HIDEOUT_TRAILS.filter(t => t.wing === 'north').length).toBe(5);
    expect(new Set(HIDEOUT_TRAILS.map(t => t.id)).size).toBe(11);

    // Chapter 1 (s0) exit must sit close outside South Gate (~10m) so players spot it immediately!
    const s0 = HIDEOUT_TRAILS.find(t => t.id === 's0')!;
    expect(Math.hypot(s0.exitPos[0] - 0.4, s0.exitPos[1] - 11.4)).toBeLessThan(11.5);

    for (const t of HIDEOUT_TRAILS) {
      const cx = (t.corridor.x0 + t.corridor.x1) * 0.5;
      const cz = (t.corridor.z0 + t.corridor.z1) * 0.5;
      expect(isOnHideoutTrail(cx, cz)).toBe(true);
      expect(cx).toBeGreaterThanOrEqual(HIDEOUT.floor.x0);
      expect(cx).toBeLessThanOrEqual(HIDEOUT.floor.x1);
      expect(cz).toBeGreaterThanOrEqual(HIDEOUT.floor.z0);
      expect(cz).toBeLessThanOrEqual(HIDEOUT.floor.z1);
      expect(t.mistBounds.x1).toBeGreaterThan(t.mistBounds.x0 + 2);
      expect(t.mistBounds.z1).toBeGreaterThan(t.mistBounds.z0 + 2);
      // Native GateGlow exit center must lie inside floor bounds and trigger box so stepping onto the glow triggers departure
      const [ex, ez] = t.exitPos;
      expect(ex).toBeGreaterThanOrEqual(HIDEOUT.floor.x0);
      expect(ex).toBeLessThanOrEqual(HIDEOUT.floor.x1);
      expect(ez).toBeGreaterThanOrEqual(HIDEOUT.floor.z0);
      expect(ez).toBeLessThanOrEqual(HIDEOUT.floor.z1);
      expect(ex).toBeGreaterThanOrEqual(t.trigger.x0);
      expect(ex).toBeLessThanOrEqual(t.trigger.x1);
      expect(ez).toBeGreaterThanOrEqual(t.trigger.z0);
      expect(ez).toBeLessThanOrEqual(t.trigger.z1);
      expect(t.exitWidth).toBeGreaterThanOrEqual(2.4);
    }
    // Every pair of branching trails must be geometrically disjoint (zero crossing corridors!)
    for (let i = 0; i < HIDEOUT_TRAILS.length; i++) {
      for (let j = i + 1; j < HIDEOUT_TRAILS.length; j++) {
        const a = HIDEOUT_TRAILS[i].corridor, b = HIDEOUT_TRAILS[j].corridor;
        const overlapX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        const overlapZ = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
        expect(overlapX > 0.05 && overlapZ > 0.05, `${HIDEOUT_TRAILS[i].id} overlaps ${HIDEOUT_TRAILS[j].id}`).toBe(false);
      }
    }

    // Walk smoothly from Herb Garden (20.0, 0.4) through opened East Garden Gateway (x=23.5) onto BOTH East Waterway exits (s2 & s3)!
    const solids = new Solids();
    for (const so of hideoutSolids({ rackBuilt: true, forgeBuilt: true, gardenBuilt: true })) solids.add({ kind: 'prop', ...so });
    const wallSolid: Solid = { id: 0, kind: 'wall', shape: 'box', x: 0, z: 0, hx: 0, hz: 0, r: 0, on: true, slam: true };
    const walk = (from: [number, number], to: [number, number]) => {
      const p = { x: from[0], z: from[1] };
      const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.12));
      for (let i = 0; i < steps; i++) {
        p.x += (to[0] - from[0]) / steps;
        p.z += (to[1] - from[1]) / steps;
        clampWithDoors(p, 0.38, { play: HIDEOUT.floor, pad: { x: 0, z0: 0, z1: 0 }, doors: [], grid: null, overPit: false, solids, wallSolid });
      }
      return p;
    };
    const bank = walk([20.0, 0.4], [25.6, 0.4]);
    expect(bank.x).toBeGreaterThan(25.4);
    const s2Approach = walk([bank.x, bank.z], [25.6, -4.8]);
    const s2End = walk([s2Approach.x, s2Approach.z], [35.4, -4.8]);
    expect(s2End.x).toBeGreaterThan(35.0);
    const s3Approach = walk([bank.x, bank.z], [25.6, 4.8]);
    const s3End = walk([s3Approach.x, s3Approach.z], [34.6, 4.8]);
    expect(s3End.x).toBeGreaterThan(34.2);

    // Expanded Hideout builds cleanly into VoxWorld with zero errors
    const w = new VoxWorld(CELL);
    hideoutScene({ time: 'dusk', weather: 'clear' }).build(mockCtx(w));
    const meshes = w.build({ rim: 0.2, edge: 0.12, ground: true });
    expect(meshes.length).toBeGreaterThan(0);
    expect(hideoutSolids().length).toBeGreaterThan(20);
  });

  it('实体环境路障仅阻挡未解锁岔路，三态地景叠加与多层像素山雾遮罩（TrailMistVeil）均可正常构建与销毁', () => {
    const lockedIds = new Set(HIDEOUT_TRAILS.filter(t => t.id !== 's0').map(t => t.id));
    const locks = hideoutTrailLockSolids(lockedIds);
    expect(locks.length).toBe(lockedIds.size);
    expect(hideoutTrailLockSolids(new Set()).length).toBe(0);

    const parent = new THREE.Group();
    for (const t of HIDEOUT_TRAILS) {
      for (const st of ['locked', 'active', 'cleared'] as const) {
        const grp = buildTrailStateMesh(t, st);
        expect(grp.children.length).toBeGreaterThan(0);
      }
      const mist = new TrailMistVeil(parent, t, 0x8c7b6c);
      expect(GROUND_FOG.activeCount()).toBe(1);
      mist.update(0.16);
      mist.setDissolve(0.5);
      expect(GROUND_FOG.activeCount()).toBe(1);
      mist.dispose();
      expect(GROUND_FOG.activeCount()).toBe(0);
    }
    expect(parent.children.length).toBe(0);
  });

  it('院内保持古窑原本氛围，走入南/北任意分岔山道后平滑切换对应气候且无 NaN，折返进院柔和回暖', () => {
    applyMoodSpy.mockClear();
    ambientTickSpy.mockClear();
    const baseMood = hideoutScene({ time: 'dusk', weather: 'clear' }).mood;
    const allUnlocked = new Set(HIDEOUT_TRAILS.map(t => t.id));
    const atmo = new HideoutTrailAtmosphere(baseMood, 'none');

    // Inside Hideout courtyard -> stays on base mood (no dominant trail)
    atmo.update(0.4, 2.0, 0.08, allUnlocked);
    expect(atmo.dominantTrail()).toBeNull();

    // Walk down every South and North trail -> smooth dominant trail switch & finite mood numbers
    for (const t of HIDEOUT_TRAILS) {
      const tx = (t.corridor.x0 + t.corridor.x1) * 0.5;
      const tz = (t.corridor.z0 + t.corridor.z1) * 0.5;
      for (let i = 0; i < 32; i++) atmo.update(tx, tz, 0.08, allUnlocked);
      expect(atmo.dominantTrail()?.id).toBe(t.id);
      const lastMood = applyMoodSpy.mock.calls[applyMoodSpy.mock.calls.length - 1][0];
      expect(Number.isFinite(lastMood.fogD)).toBe(true);
      expect(Number.isFinite(lastMood.hemiI)).toBe(true);
      expect(Number.isFinite(lastMood.bg)).toBe(true);
    }

    // Walk back into Hideout courtyard -> dominant trail clears back to null
    for (let i = 0; i < 32; i++) atmo.update(0.4, 2.0, 0.08, allUnlocked);
    expect(atmo.dominantTrail()).toBeNull();
    expect(ambientTickSpy).toHaveBeenCalled();
    atmo.dispose();
  });

  it('所有分岔山道与文案新增汉字均包含在烘焙字库 ui/font.js 中', () => {
    const glyphs = new Set((font as { chars: string }).chars);
    const missing: string[] = [];
    const texts = [
      ...HIDEOUT_TRAILS.flatMap(t => [t.title, t.boss, t.sub, t.lockHint]),
      '嵩南古道', '药田水路', '浓雾锁道', '雾深难行', '顺路出征', '顺路重温', '顺路连战', '千里独行', '本章破关', '破章首斩',
    ];
    for (const txt of texts) {
      if (EN[txt as keyof typeof EN] !== undefined) expect(EN[txt as keyof typeof EN]).toBeTruthy();
      for (const ch of txt) {
        if (/[\u4e00-\u9fff]/.test(ch) && !glyphs.has(ch) && !missing.includes(ch)) missing.push(ch);
      }
    }
    expect(missing).toEqual([]);
  });
});
