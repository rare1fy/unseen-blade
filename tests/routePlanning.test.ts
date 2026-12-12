import { describe, expect, it } from 'vitest';
import { roomDefinition } from '../src/present/act/show';
import { MAP_BY_ID, ROOM_MAPS } from '../src/present/asm/roomMaps';
import { regionsFor } from '../src/present/act/regions';
import { boardSub, MAP_CLUE, mapClueLine } from '../src/present/act/runBoard';
import { setLanguage, t } from '../src/present/act/i18n';
import {
  doorsFrom, firstRoom, roomExitCount, freshRewardBag, lockRoomMaps, roomOf, settleReward,
  wavesFor, type RoomType, type RunCtx,
} from '../src/present/act/run';

const rng = (seed: number) => () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
const routes = ['south', 'north'] as const;

describe('固定地图、门牌和奖励的同一份计划', () => {
  it('中英切换时门牌地名和战斗线索分别翻译，门签保留完整地点', () => {
    try {
      setLanguage('en');
      for (const map of ROOM_MAPS) {
        expect(t(map.name)).not.toMatch(/\p{Script=Han}/u);
        if (MAP_CLUE[map.id]) expect(mapClueLine(map.id, map.name)).not.toMatch(/\p{Script=Han}/u);
      }
      expect(mapClueLine('xp_sluice', '双闸分水口')).toBe('Twin Sluices · Unleash a surge');
    } finally {
      setLanguage('zh');
    }
    expect(mapClueLine('xp_sluice', '双闸分水口')).toBe('双闸分水口 · 双闸引浪');
  });

  it('战斗门、地名和预加载指向同一张地图，另一个种子或历史不应改变已锁定的路', () => {
    const rng1 = rng(2609);
    for (const route of routes) for (const [region, def] of regionsFor(route).entries()) {
      const plans = lockRoomMaps([roomOf('fight', 1, rng1, region, undefined, route),
        roomOf('elite', 1, rng1, region, undefined, route)], route, 1, [], ROOM_MAPS, rng1);
      expect(plans[0].map).not.toBe(plans[1].map);
      for (const plan of plans) {
        const pin = { isYard: false, room: 1, region, route, regionSpec: def.spec, recent: [], locale: plan.locale,
          plan, viewSpec: null, forceSpec: null, noArena: false };
        const pre = roomDefinition({ ...pin, seed: 177, previewExits: 2, nextRooms: [] });
        const live = roomDefinition({ ...pin, seed: 341, maps: [plan.map!], nextRooms: plans });
        for (const stage of [pre, live]) {
          expect(stage.spec.exits).toEqual(['left', 'right']);
          expect(stage.arena?.shape?.fixed?.id).toBe(plan.map);
          expect(stage.spec.locale).toBe(plan.locale);
        }
      }
    }
  }, 30000);

  it('千里独行九章首两间有标志图备选，战斗图用尽才回访，重访不连抽，序章不混入', () => {
    const feature = ['hj_ridge', 'ly_kiln', 'xp_sluice', 'wl_fireship', 'cx_archive',
      'nr1_reed_lane', 'nr2_drain', 'nr3_cinder', 'nr4_chess_court'];
    const pool = ROOM_MAPS.filter(m => m.kind === 'fight' && !m.prologueOnly);
    expect(Object.keys(MAP_CLUE).sort()).toEqual(pool.map(m => m.id).sort());
    for (const route of routes) for (const [ri, def] of regionsFor(route).entries()) {
      const capacity = pool.filter(m => def.locales.includes(m.locale)).length;
      for (let seed = 1; seed <= 32; seed++) {
        const r = rng(seed * 17891);
        const start = lockRoomMaps([firstRoom(r, route, ri, 'gauntlet')], route, 0, [], ROOM_MAPS, r)[0];
        const used = [start.map!];
        for (let d = 1; d < def.rooms; d++) {
          const pair = lockRoomMaps([roomOf('fight', d, r, ri, undefined, route), roomOf('elite', d, r, ri, undefined, route)], route, d, used, ROOM_MAPS, r);
          if (d === 1) expect([...used, ...pair.map(p => p.map)]).toContain(feature[ri + (route === 'north' ? 5 : 0)]);
          if (used.length + 1 < capacity) expect(pair[0].map).not.toBe(pair[1].map);
          for (const plan of pair) {
            const map = MAP_BY_ID[plan.map!];
            expect(map.prologueOnly).not.toBe(true);
            expect(map.locale).toBe(plan.locale);
            expect(map.id).not.toBe(used[used.length - 1]);
            if (used.length < capacity) expect(used).not.toContain(map.id);
          }
          used.push(pair[r() < 0.5 ? 0 : 1].map!);
        }
        expect(new Set(used).size).toBe(Math.min(capacity, def.rooms));
      }
    }
  });

  it('主线逐间锁定分岔地图与预加载出口，预览不消耗奖励', () => {
    const roll = rng(4189);
    for (const route of routes) for (const [ri, def] of regionsFor(route).entries()) {
      const ctx: RunCtx = { boons: 0, ups: 0, mode: 'chapter', bag: freshRewardBag() };
      const visited: RoomType[] = [];
      let plan = lockRoomMaps([firstRoom(roll, route, ri)], route, 0, [], ROOM_MAPS, roll)[0];
      const used: string[] = [];
      for (let room = 0; room <= def.rooms; room++) {
        used.push(plan.map!);
        const count = roomExitCount(room, ri, 'chapter', route);
        visited.push(plan.type);
        const nextRooms = lockRoomMaps(doorsFrom(room, visited, roll, ri, ctx, route), route, room + 1, used, ROOM_MAPS, roll);
        const remain = [...ctx.bag!];
        expect(nextRooms).toHaveLength(count);
        const pin = { isYard: false, room, region: ri, route, regionSpec: def.spec, recent: [], locale: plan.locale,
          plan, viewSpec: null, forceSpec: null, noArena: false };
        const pre = roomDefinition({ ...pin, seed: 177, previewExits: count, nextRooms: [] });
        const live = roomDefinition({ ...pin, seed: 341, maps: [plan.map!], nextRooms });
        expect(pre.arena?.shape?.fixed?.id).toBe(plan.map);
        expect(live.arena?.shape?.fixed?.id).toBe(plan.map);
        expect(pre.spec.exits).toEqual(live.spec.exits);
        expect(ctx.bag).toEqual(remain);
        if (room < def.rooms) plan = nextRooms[0];
      }
    }
  }, 30000);

  it('千里独行第一章第三间可选刀谱，预览出口数量不消耗奖励袋，首领前单门', () => {
    for (const route of routes) for (const [ri] of regionsFor(route).entries()) {
      for (let i = 0; i < 36; i++) {
        const r = rng(19091 * i), ctx: RunCtx = { boons: 1, ups: 1, manuals: 0, mode: 'gauntlet', bag: freshRewardBag('gauntlet') };
        const visited: RoomType[] = ['fight'];
        for (let from = 0; from < 6; from++) {
          const untouched = [...ctx.bag!];
          const count = roomExitCount(from, ri, 'gauntlet', route);
          expect(ctx.bag).toEqual(untouched);
          const pair = doorsFrom(from, visited, r, ri, ctx, route);
          expect(pair).toHaveLength(count);
          expect(count).toBe(from === 5 ? 1 : 2);
          if (ri === 0 && from === 1) {
            expect(pair.some(p => p.reward?.k === 'manual')).toBe(true);
            for (const p of pair.filter(p => p.reward?.k === 'manual')) expect(boardSub(p, '')).toBe('刀谱');
          }
          const chosen = pair[Math.floor(r() * pair.length)];
          visited.push(chosen.type);
          if (chosen.reward?.k === 'manual') ctx.manuals!++;
        }
        expect(roomExitCount(6, ri, 'gauntlet', route)).toBe(0);
        expect(visited[6]).toBe('boss');
      }
    }
    const elite = { ...roomOf('elite', 2, rng(51)), reward: { k: 'manual' as const } };
    expect(boardSub(elite, '')).toBe('刀谱');
    expect(settleReward(elite, { boons: 1, ups: 1, outOfManuals: true })).toEqual({ k: 'boon' });
  });

  it('各章第 4–6 间有三种不同节奏，保持原有敌兵和精英总数，末波仍有精英', () => {
    for (const route of routes) for (const [ri, def] of regionsFor(route).entries()) {
      const beats = new Set<string>();
      for (const d of [3, 4, 5]) {
        const planned = wavesFor('fight', d, rng(928), ri, route);
        expect(planned.flat().sort()).toEqual(def.waves('fight', d, rng(928)).flat().sort());
        expect(planned[planned.length - 1].some(k => k.endsWith('*'))).toBe(true);
        expect(planned.every(w => w.length >= 2 && w.length <= 6)).toBe(true);
        beats.add(planned.map(w => w.length).join('-'));
      }
      expect(beats.size).toBe(3);
    }
  });
});
