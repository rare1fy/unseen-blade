import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { NORTH_REGIONS } from '../src/present/act/regions';
import { assignWave0Posts, encounterPlanOf } from '../src/present/act/encounters';
import { classifyWaveKind } from '../src/present/act/encounterHost';
import { RoomPieces } from '../src/present/act/puzzles';
import { MAP_BY_ID, mapShape, mapStage, ROOM_MAPS } from '../src/present/asm/roomMaps';
import { FLOOR, FloorGrid } from '../src/present/asm/roomShape';
import { arenaPlan, styleOf } from '../src/present/asm/arena';
import { LAYOUTS } from '../src/present/asm/layouts';
import { stageLayout } from '../src/present/asm/assemble';
import { withExits, type ExitId } from '../src/present/asm/exits';

vi.mock('../src/audio/cues', () => ({ cue: vi.fn() }));
vi.mock('../src/present/fx/fx', () => ({ fxSmoke: vi.fn(), fxRing: vi.fn(), fxChips: vi.fn(), fxEmbers: vi.fn(), fxFlare: vi.fn() }));
vi.mock('../src/present/engine/particles', () => ({ PALPHA: { emit: vi.fn() }, TILE: { ring: 3 } }));

function pieces(id: string) {
  const m = MAP_BY_ID[id];
  mapStage(m);
  const sp = mapShape(m);
  // No optional treasure. A traversal aid must remain present on this roll.
  return new RoomPieces(new THREE.Group(), sp, new FloorGrid(sp), styleOf(m.locale), m.seed, false, 3);
}

describe('南北两线首波岗位', () => {
  const fights = ROOM_MAPS.filter(m => m.kind === 'fight' && !m.prologueOnly);
  it.each(fights)('$id 初始门禁和隐藏区关闭时，所有首波岗哨都能接敌', m => {
    const p = pieces(m.id), g = p.grid, fixed = p.sp.fixed!;
    try {
      const posts = fixed.posts ?? [];
      expect(posts.length).toBeGreaterThan(0);
      expect(posts.every(q => g.at(q.x, q.z) === FLOOR)).toBe(true);
      const unreachable = () => posts.filter(q => g.steps(...p.sp.enter, q.x, q.z) < 0);
      if (m.encounter?.enemyBridge) {
        const drops = p.raisedDrops();
        expect(drops.length).toBeGreaterThan(0);
        for (const d of drops) {
          expect(posts.some(q => q.kind === 'melee' && g.steps(q.x, q.z, ...d.post) >= 0)).toBe(true);
          expect(p.releaseDrop(d.idx)).toBe(true);
        }
        p.update(0.8, new THREE.Vector3(p.sp.enter[0], 0, p.sp.enter[1]), false);
      }
      expect(unreachable(), m.id).toEqual([]);
    } finally { p.dispose(); }
  }, 15000);
});

describe('北道战斗房', () => {
  for (const region of NORTH_REGIONS) {
    it(region.name + '至少五种打法，普通与精英首波全部就位且不穿模', () => {
      const rooms = ROOM_MAPS.filter(m => m.kind === 'fight' && region.locales.includes(m.locale) && !m.prologueOnly);
      expect(rooms.length).toBeGreaterThanOrEqual(5);
      expect(new Set(rooms.map(m => m.play)).size).toBe(rooms.length);
      for (const m of rooms) {
        mapStage(m);
        const sp = mapShape(m), g = new FloorGrid(sp), plan = encounterPlanOf(sp.fixed)!;
        expect(plan, m.id).toBeTruthy();
        if (m.stages > 1) expect(plan.crossZ, m.id).toBeUndefined();
        for (const p of plan.posts) {
          expect(g.at(p.x, p.z), m.id).toBe(FLOOR);
          expect(Math.hypot(p.x - sp.enter[0], p.z - sp.enter[1]), m.id).toBeGreaterThan(5);
          if (!plan.def.enemyBridge) expect(g.steps(...sp.enter, p.x, p.z), m.id).toBeGreaterThanOrEqual(0);
        }
        for (const exits of [['back'], ['left', 'right']] as ExitId[][]) {
          const layout = withExits(stageLayout(LAYOUTS.axis), exits, sp.fixed);
          const arena = arenaPlan(layout, exits, m.seed, m.locale, m.kind, sp);
          for (const p of plan.posts) {
            for (const c of arena.covers) {
              expect(Math.hypot(Math.max(0, Math.abs(c.x - p.x) - c.hx), Math.max(0, Math.abs(c.z - p.z) - c.hz)), m.id).toBeGreaterThan(0.55);
            }
            expect(arena.props.every(q => Math.hypot(q.x - p.x, q.z - p.z) > 1.0), m.id).toBe(true);
          }
        }
        for (let i = 0; i < region.rooms; i++) for (const type of ['fight', 'elite'] as const) for (const roll of [0, 0.99]) {
          const wave = region.waves(type, i, () => roll)[0];
          const staged = assignWave0Posts(wave, plan, sp.enter, classifyWaveKind);
          expect(staged.overflow, m.id).toHaveLength(0);
          expect(staged.staged, m.id).toHaveLength(wave.length);
        }
      }
    });
  }

  it.each(['nr1_rope_crossing', 'nr3_gantry'])('%s 守桩者能自行落桥，开桥后两岸全员可接敌', id => {
    const p = pieces(id), [drop] = p.raisedDrops(), g = p.grid;
    const posts = p.sp.fixed!.posts!;
    expect(g.steps(...p.sp.enter, ...drop.post)).toBe(-1);
    expect(posts.some(q => q.kind === 'melee' && g.steps(q.x, q.z, ...drop.post) >= 0)).toBe(true);
    expect(p.releaseDrop(drop.idx)).toBe(true);
    p.update(0.7, new THREE.Vector3(p.sp.enter[0], 0, p.sp.enter[1]), false);
    for (const q of posts) expect(g.steps(...p.sp.enter, q.x, q.z)).toBeGreaterThanOrEqual(0);
    p.dispose();
  });

  it('退毒渠不依赖宝箱，开闸前西桥可走，开闸后到吹箭岗的距离至少缩短一半', () => {
    const p = pieces('nr2_drain'), w = p.wheels[0];
    const post = p.sp.fixed!.posts!.find(a => a.kind === 'ranged')!;
    const path = () => p.grid.steps(...p.sp.enter, post.x, post.z);
    const before = path();
    expect(before).toBeGreaterThan(0);
    const hero = new THREE.Vector3(w.x, 0, w.z + 1);
    for (let i = 0; i < 3; i++) {
      p.strike({ k: 'circle', x: hero.x, z: hero.z, r: 1.2 });
      p.update(0.2, hero, false);
    }
    p.update(1.6, hero, false);
    expect(path()).toBeGreaterThan(0);
    expect(path()).toBeLessThan(before / 2);
    p.dispose();
  });

  it.each(['nr1_reed_lane', 'nr2_mortar', 'nr4_corner'])('%s 伏墙朝着可达的战场，第三击打开缺口', id => {
    const p = pieces(id), walls = p.ambushPieces();
    expect(walls).toHaveLength(2);
    for (const w of walls) {
      const x = (w.rect.x0 + w.rect.x1) / 2, z = (w.rect.z0 + w.rect.z1) / 2;
      const [dx, dz] = w.alleyDir!;
      const from = { x: x + dx * 1.9, z: z + dz * 1.9 };
      expect(p.grid.steps(...p.sp.enter, from.x, from.z)).toBeGreaterThan(0);
      for (let i = 0; i < 3; i++) p.strike({ k: 'circle', ...from, r: 1.4 });
      expect(p.grid.at(x, z)).toBe(FLOOR);
    }
    p.dispose();
  });
});
