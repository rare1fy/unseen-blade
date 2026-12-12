import { describe, expect, it, vi } from 'vitest';
import { Group, Vector3 } from 'three';
import { campRoomIndex, chapterRoom } from '../src/present/act/campaign';
import { prepareEncounterWave0, stageEncounterWave0, type EncounterHost } from '../src/present/act/encounterHost';
import { ENEMY_BRIDGE_DELAY, stepEnemyBridge } from '../src/present/act/encounters';
import { EDEFS, isRangedFoe } from '../src/present/act/enemy';
// The game registers these two regions through show.ts.
import '../src/present/act/foes/ly_ai';
import '../src/present/act/foes/xp_ai';
import { RoomPieces } from '../src/present/act/puzzles';
import { regionsFor } from '../src/present/act/regions';
import { doorsFrom, firstRoom, kindOr, type RoomPlan } from '../src/present/act/run';
import { styleOf } from '../src/present/asm/arena';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid } from '../src/present/asm/roomShape';

vi.mock('../src/audio/cues', () => ({ cue: vi.fn() }));
vi.mock('../src/present/fx/fx', () => ({ fxSmoke: vi.fn(), fxRing: vi.fn(), fxChips: vi.fn(), fxEmbers: vi.fn(), fxFlare: vi.fn() }));
vi.mock('../src/present/engine/particles', () => ({ PALPHA: { emit: vi.fn() }, TILE: { ring: 3 } }));
vi.mock('../src/present/bestiary/battle', () => ({
  BattleActor: class {
    root = new Group();
    home = new Vector3();
    place(at: Vector3) { this.home.copy(at); }
    faceToward() {}
    setRunning() {}
  },
}));

const chapters = (['south', 'north'] as const).flatMap(route => regionsFor(route).map((region, i) => ({
  route, region, i, plans: Array.from({ length: 7 }, (_, j) => chapterRoom(route, i, j)),
})));
const battles = chapters.flatMap(ch => ch.plans.filter(p => p.type === 'fight' || p.type === 'elite'));

describe('九章主线', () => {
  it.each(chapters)('$region.name 主线单门直达，剧情休整、奖励、商店和首领顺序固定', ({ route, region, i, plans }) => {
    const rest = route === 'south' && (i === 1 || i === 4) ? 3 : 2;
    expect(campRoomIndex(route, i)).toBe(rest);
    const random = vi.fn(() => 0.5);
    expect(firstRoom(random, route, i)).toEqual(plans[0]);
    plans.forEach((p, j) => {
      const m = MAP_BY_ID[p.map!];
      const type = j === 6 ? 'boss' : j === 5 ? 'shop' : j === 4 ? 'elite' : j === rest ? 'rest' : 'fight';
      expect(p.type).toBe(type);
      expect(p.locale).toBe(m.locale);
      expect(m.kind).toBe(type === 'boss' ? 'boss' : type === 'shop' || type === 'rest' ? 'calm' : 'fight');
      expect(p.reward?.k).toBe(j === 0 ? 'manual' : m.kind === 'fight' ? 'boon' : undefined);
      if (m.kind === 'calm') expect(p.waves).toEqual([]);
      if (type === 'elite') expect(p.waves.flat().some(k => k.endsWith('*'))).toBe(true);
      for (const raw of p.waves.flat()) {
        const { kind, elite } = kindOr(raw);
        expect(kind).toBe(raw.replace(/\*$/, ''));
        if (elite) expect(EDEFS[kind].elite, raw).toBeTruthy();
      }
      expect(doorsFrom(j, plans.slice(0, j + 1).map(room => room.type), random, i, undefined, route)).toEqual(plans.slice(j + 1, j + 2));
    });
    expect(random).not.toHaveBeenCalled();
    expect(plans[6].waves).toEqual([[region.boss]]);
  });

  it('每章四场战斗均不重样，南线招牌机关及北道十二张新地图从主线可达', () => {
    const maps = battles.map(p => p.map);
    expect(new Set(maps).size).toBe(36);
    expect(maps).toEqual(expect.arrayContaining([
      'ly_kiln', 'xp_sluice', 'wl_fireship', 'wl_drumcamp', 'cx_archive',
      'nr1_cartway', 'nr1_reed_lane', 'nr1_rope_crossing', 'nr2_herb_banks', 'nr2_mortar', 'nr2_drain',
      'nr3_cinder', 'nr3_gantry', 'nr3_pincer', 'nr4_stars', 'nr4_corner', 'nr4_eyes',
    ]));
  });
});

function stage(plan: RoomPlan, reverse = false) {
  const m = MAP_BY_ID[plan.map!];
  mapStage(m);
  const shape = mapShape(m), grid = new FloorGrid(shape);
  const pos = new Vector3(shape.enter[0], 0, shape.enter[1]);
  const pieces = m.stages > 1 || m.encounter?.enemyBridge
    ? new RoomPieces(new Group(), shape, grid, styleOf(m.locale), m.seed, false, 3) : null;
  const host = {
    plan, arena: { shape }, grid, hero: { pos }, foes: [],
    pieces: m.id === 'nr4_chess_court' ? { ground: { state: () => ({ reverse }) } } : pieces,
  } as unknown as EncounterHost;
  prepareEncounterWave0(host, false);
  stageEncounterWave0(host, { skipReveal: true });
  return { host, pieces, grid, pos, shape, m };
}

describe('按主线实编兵种布阵', () => {
  it.each(battles)('$map 首波有岗、伏兵不丢失、分院和落桥后均能接战', plan => {
    const { host, pieces, grid, pos, shape, m } = stage(plan);
    try {
      const enc = host.encState!;
      expect(enc.overflowWave0).toHaveLength(0);
      expect(host.foes.map(f => f.kind)).toEqual(plan.waves[0].map(raw => kindOr(raw).kind));
      expect(host.foes.every(f => f.mem.staged && f.mem.entryKind === 'post')).toBe(true);
      expect(host.plan!.waves.flat().sort()).toEqual(plan.waves.flat().sort());
      if (m.encounter?.ambush) {
        expect(enc.ambushPlan?.active).toBe(true);
        expect(enc.ambushPlan?.walls.map(w => w.inside.length)).toEqual([2, 1]);
      }
      if (m.encounter?.enemyBridge) {
        const [d] = pieces!.raisedDrops();
        const canCut = host.foes.some(f => !isRangedFoe(f) && grid.steps(...shape.enter, f.pos.x, f.pos.z) < 0
          && grid.steps(f.pos.x, f.pos.z, ...d.post) >= 0);
        expect(stepEnemyBridge(enc, ENEMY_BRIDGE_DELAY, true, canCut, true)).toBe(true);
        expect(pieces!.releaseDrop(d.idx)).toBe(true);
        pieces!.update(0.8, pos, false);
      }
      for (const f of host.foes) expect(grid.steps(...shape.enter, f.pos.x, f.pos.z)).toBeGreaterThanOrEqual(0);
      if (m.stages > 1) {
        expect(enc.plan.crossZ).toBeUndefined();
        expect(plan.waves).toHaveLength(m.stages);
        let zone = pieces!.zoneAt(...shape.enter);
        for (let i = 1; i < m.stages; i++) {
          const door = pieces!.doorsOf(zone)[0];
          expect(door).toBeDefined();
          zone = door.sides.find(z => z !== zone)!;
          expect(zone).toBeGreaterThanOrEqual(0);
          const at = pieces!.spawnInZone(zone, pos.x, pos.z);
          expect(pieces!.zoneAt(...at)).toBe(zone);
          expect(grid.steps(...shape.enter, ...at)).toBe(-1);
          pieces!.openPiece(door);
          pieces!.update(1.2, pos, false);
          expect(grid.steps(...shape.enter, ...at)).toBeGreaterThan(0);
        }
      }
    } finally { pieces?.dispose(); }
  }, 15000);

  it('玄台反手局互换黑白守岗，下一局恢复原序', () => {
    const plan = battles.find(p => p.map === 'nr4_chess_court')!;
    expect(stage(plan, true).host.foes.map(f => f.kind)).toEqual(['nr_chess_b', 'nr_chess_w', 'nr_chess_b']);
    expect(stage(plan).host.foes.map(f => f.kind)).toEqual(['nr_chess_w', 'nr_chess_b', 'nr_chess_w']);
  });
});
