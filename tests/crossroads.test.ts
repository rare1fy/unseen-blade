// 分章独立肉鸽与山外双选关坪单测（feat/chapter-crossroads）：
// 覆盖 chapters.ts 进度/旧档兼容、meta.ts finalWin 保护、run.ts 7 间构筑加速节奏、
// 以及 crossroads.ts 双选关坪体素场景构建、封关实体阻挡、三态关口演进与实时动态氛围插值。
import { describe, expect, it, vi } from 'vitest';

const applyMoodSpy = vi.fn();
const ambientTickSpy = vi.fn();
const weatherSoundSpy = vi.fn();
const cueSpy = vi.fn();

vi.mock('../src/present/scenes/stage', () => ({
  applyMood: (...args: unknown[]) => applyMoodSpy(...args),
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
  currentTargetChapter, chapterState, markChapterCleared, firstClearBonus,
} from '../src/present/act/chapters';
import { bank } from '../src/present/act/meta';
import { shopPriceMul, roomsIn } from '../src/present/act/flow';
import { doorsFrom, firstRoom, freshRewardBag, RUN_ROOMS, type RoomType } from '../src/present/act/run';
import {
  crossroadsLayout, crossroadsScene, crossroadsSolids, buildCrossroadsGateStateMesh, CrossroadsAtmosphere,
} from '../src/present/act/crossroads';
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

describe('分章独立肉鸽进度（chapters.ts）', () => {
  it('全新存档仅开首章、逐章通关永久解封下一章、全章通关解封千里独行', () => {
    const p = freshProfile();
    expect(isChapterUnlocked(p, 'south', 0)).toBe(true);
    expect(isChapterUnlocked(p, 'south', 1)).toBe(false);
    expect(chapterState(p, 'south', 0)).toBe('active');
    expect(chapterState(p, 'south', 1)).toBe('locked');
    expect(currentTargetChapter(p, 'south')).toBe(0);
    expect(isGauntletUnlocked(p, 'south')).toBe(false);

    // Clear Chapter 0 first time → returns true, unlocks Chapter 1
    expect(markChapterCleared(p, 'south', 0)).toBe(true);
    expect(markChapterCleared(p, 'south', 0)).toBe(false); // repeat clear
    expect(chapterState(p, 'south', 0)).toBe('cleared');
    expect(chapterState(p, 'south', 1)).toBe('active');
    expect(chapterState(p, 'south', 2)).toBe('locked');
    expect(currentTargetChapter(p, 'south')).toBe(1);
    expect(clearedChapterCount(p, 'south')).toBe(1);

    // Clear remaining South chapters 1..4 → unlocks South gauntlet
    for (let i = 1; i < REGIONS.length; i++) expect(markChapterCleared(p, 'south', i)).toBe(true);
    expect(clearedChapterCount(p, 'south')).toBe(REGIONS.length);
    expect(isGauntletUnlocked(p, 'south')).toBe(true);
    expect(currentTargetChapter(p, 'south')).toBe(REGIONS.length - 1);

    // North route independent progression (4 chapters)
    expect(isChapterUnlocked(p, 'north', 0)).toBe(true);
    expect(isChapterUnlocked(p, 'north', 1)).toBe(false);
    expect(isGauntletUnlocked(p, 'north')).toBe(false);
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
    expect(isChapterCleared(pBest, 'south', 2)).toBe(false);

    const pWin = freshProfile({ wins: 1 });
    for (let i = 0; i < REGIONS.length; i++) expect(isChapterCleared(pWin, 'south', i)).toBe(true);
    expect(isGauntletUnlocked(pWin, 'south')).toBe(true);

    const pNorthWin = freshProfile({ northWins: 1 });
    for (let i = 0; i < NORTH_REGIONS.length; i++) expect(isChapterCleared(pNorthWin, 'north', i)).toBe(true);
    expect(isGauntletUnlocked(pNorthWin, 'north')).toBe(true);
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

  it('单章奖励袋秘传密度 50%，任何章节首间均给流派秘传，第 3 间与第 5 间保底给 2 本武器刀谱', () => {
    const chBag = freshRewardBag('chapter');
    expect(chBag.filter(k => k === 'boon').length / chBag.length).toBe(0.5);
    const gBag = freshRewardBag('gauntlet');
    expect(gBag.filter(k => k === 'boon').length / gBag.length).toBeLessThan(0.2);

    for (const route of ['south', 'north'] as const) {
      const len = route === 'south' ? REGIONS.length : NORTH_REGIONS.length;
      for (let ri = 0; ri < len; ri++) {
        const f = firstRoom(rng(17 + ri), route, ri);
        expect(f.type).toBe('fight');
        expect(f.reward?.k).toBe('boon');
        expect(f.reward?.k === 'boon' && !!f.reward.arch).toBe(true);

        // Room 3 (from=1 → next=2) guarantees Manual #1 in chapter mode
        const visited2: RoomType[] = ['fight', 'fight'];
        const d2 = doorsFrom(1, visited2, rng(31 + ri), ri, { boons: 1, ups: 0, manuals: 0, mode: 'chapter', bag: freshRewardBag('chapter') }, false, route);
        expect(d2.some(d => d.reward?.k === 'manual')).toBe(true);

        // Room 5 (from=3 → next=4) guarantees Manual #2 when manuals < 2
        const visited4: RoomType[] = ['fight', 'fight', 'fight', 'fight'];
        const d4 = doorsFrom(3, visited4, rng(47 + ri), ri, { boons: 3, ups: 0, manuals: 1, mode: 'chapter', bag: freshRewardBag('chapter') }, false, route);
        expect(d4.some(d => d.reward?.k === 'manual')).toBe(true);
      }
    }
  });

  it('商店物价在单章模式保持亲民，千里独行模式更高', () => {
    expect(shopPriceMul(0, 'chapter')).toBe(1.0);
    expect(shopPriceMul(4, 'chapter')).toBeLessThanOrEqual(1.25);
    expect(shopPriceMul(4, 'gauntlet')).toBeGreaterThan(shopPriceMul(4, 'chapter'));
  });
});

describe('山外双选关坪 3D 场景、阻挡与实时氛围（crossroads.ts）', () => {
  function mockCtx(w: VoxWorld) {
    return {
      w,
      cut: new VoxWorld(CELL),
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

  for (const route of ['south', 'north'] as const) {
    it(`${route === 'south' ? '嵩南五途古驿' : '北境四关官道'}：布局合法、体素场景成功构建、无孤立错误`, () => {
      const L = crossroadsLayout(route);
      expect(L.slots.length).toBe(route === 'south' ? 6 : 5);
      expect(new Set(L.slots.map(s => s.id)).size).toBe(L.slots.length);
      for (const s of L.slots) {
        expect(s.x).toBeGreaterThan(L.floor.x0);
        expect(s.x).toBeLessThan(L.floor.x1);
        expect(s.enterZ).toBeGreaterThan(s.gateZ);
        expect(s.enterZ).toBeLessThan(0);
      }

      const def = crossroadsScene(route);
      const w = new VoxWorld(CELL);
      def.build(mockCtx(w));
      const meshes = w.build({ rim: 0.2, edge: 0.12, ground: true });
      expect(meshes.length).toBeGreaterThan(0);
    });

    it(`${route} 封关阻挡盒仅在未解锁关口生效，三态关口叠加模型均可正常构建`, () => {
      const L = crossroadsLayout(route);
      const locked = new Set(L.slots.slice(1).map(s => s.id));
      const solidsLocked = crossroadsSolids(route, locked);
      const solidsOpen = crossroadsSolids(route, new Set());
      expect(solidsLocked.length).toBe(solidsOpen.length + locked.size);

      // Verify each locked slot has a barricade solid right at its gate mouth
      for (const s of L.slots.slice(1)) {
        const bar = solidsLocked.find(b => b.shape === 'box' && Math.abs(b.x - s.x) < 0.1 && Math.abs(b.z - s.gateZ) < 0.3);
        expect(bar, `barricade for ${s.id}`).toBeTruthy();
      }
      // Unlocked slot 0 must NOT have a barricade at its gate mouth
      const s0 = L.slots[0];
      expect(solidsLocked.find(b => b.shape === 'box' && Math.abs(b.x - s0.x) < 0.1 && Math.abs(b.z - s0.gateZ) < 0.3)).toBeFalsy();

      // Build locked / active / cleared overlays for all slots
      for (const s of L.slots) {
        for (const st of ['locked', 'active', 'cleared'] as const) {
          const grp = buildCrossroadsGateStateMesh(s, st);
          expect(grp.children.length).toBeGreaterThan(0);
        }
      }
    });

    it(`${route} 动态氛围控制器随刘白横向走位平滑切换主导关口且无 NaN`, () => {
      applyMoodSpy.mockClear();
      ambientTickSpy.mockClear();
      weatherSoundSpy.mockClear();
      const L = crossroadsLayout(route);
      const allUnlocked = new Set(L.slots.map(s => s.id));
      const atmo = new CrossroadsAtmosphere(route, 0);

      for (const s of L.slots) {
        // Walk near this gateway forecourt for ~2s
        for (let step = 0; step < 30; step++) {
          atmo.update(s.x, s.gateZ + 2.4, 0.08, allUnlocked);
        }
        expect(atmo.dominantSlot().id).toBe(s.id);
        const lastMood = applyMoodSpy.mock.calls[applyMoodSpy.mock.calls.length - 1][0];
        expect(Number.isFinite(lastMood.fogD)).toBe(true);
        expect(Number.isFinite(lastMood.hemiI)).toBe(true);
        expect(Number.isFinite(lastMood.moonI)).toBe(true);
        expect(Number.isFinite(lastMood.bg)).toBe(true);
      }
      expect(ambientTickSpy).toHaveBeenCalled();
      atmo.dispose();
    });
  }

  it('选关坪新增的所有中文字符均包含在烘焙字库 ui/font.js 中', () => {
    const glyphs = new Set((font as { chars: string }).chars);
    const missing: string[] = [];
    for (const route of ['south', 'north'] as const) {
      const L = crossroadsLayout(route);
      const texts = [
        L.name, L.bannerSub, L.returnZone.label,
        ...L.slots.flatMap(s => [s.title, s.boss, s.sub, s.lockHint]),
      ];
      for (const txt of texts) {
        for (const ch of txt) {
          if (/[\u4e00-\u9fff]/.test(ch) && !glyphs.has(ch) && !missing.includes(ch)) missing.push(ch);
        }
      }
    }
    // Also check new show.ts crossroads copy keys in en.json
    for (const k of ['封关未开', '步入出征', '步入重温', '步入连战', '千里独行', '本章破关', '破章首斩', '首斩重赏 · 已解封「{0}」', '首斩重赏 · 终局「千里独行」已解封']) {
      expect(EN[k as keyof typeof EN]).toBeTruthy();
      for (const ch of k) {
        if (/[\u4e00-\u9fff]/.test(ch) && !glyphs.has(ch) && !missing.includes(ch)) missing.push(ch);
      }
    }
    expect(missing).toEqual([]);
  });
});
