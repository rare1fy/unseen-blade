import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Foe } from '../src/present/act/enemy';
import { RoomPieces } from '../src/present/act/puzzles';
import { MAP_BY_ID, MAP_CELL, ROOM_MAPS, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FLOOR, FloorGrid } from '../src/present/asm/roomShape';
import { styleOf } from '../src/present/asm/arena';

vi.mock('../src/audio/cues', () => ({ cue: vi.fn() }));
vi.mock('../src/present/fx/fx', () => ({ fxSmoke: vi.fn(), fxRing: vi.fn(), fxChips: vi.fn(), fxEmbers: vi.fn(), fxFlare: vi.fn() }));
vi.mock('../src/present/engine/particles', () => ({ PALPHA: { emit: vi.fn() }, TILE: { ring: 3 } }));

const created: RoomPieces[] = [];
afterEach(() => { for (const p of created.splice(0)) p.dispose(); });

function setup(id: string) {
  const m = MAP_BY_ID[id]; mapStage(m);
  const sp = mapShape(m), grid = new FloorGrid(sp);
  const p = new RoomPieces(new THREE.Group(), sp, grid, styleOf(m.locale), m.seed, false, 3);
  created.push(p);
  const g = p.ground!;
  const at = (c: number, r: number) => new THREE.Vector3(sp.box.x0 + (c + .5) * MAP_CELL, 0, sp.box.z0 + (r + .5) * MAP_CELL);
  const frame = {
    hero: new THREE.Vector3(sp.enter[0], 0, sp.enter[1]), air: false, fight: true, alive: () => true,
    foes: [] as Foe[], pools: [] as { x0: number; x1: number; z0: number; z1: number }[],
    nav: vi.fn(), fall: vi.fn(), rescue: vi.fn(), hit: vi.fn(), burn: vi.fn(), reveal: vi.fn(), ring: vi.fn(),
  };
  const foe = (kind: string, c: number, r: number) => {
    const f = { kind, mem: {}, pos: at(c, r), st: 'move', d: {} } as Foe;
    frame.foes.push(f); return f;
  };
  g?.enter(frame.pools, false);
  return { g, p, grid, frame, foe, at, tick: (dt: number) => g.step(dt, frame) };
}

describe('战斗房的机关与实际落脚面', () => {
  it('穿过院门第一步不会撞上铜铃、绳桩、转轮或摆件', () => {
    for (const m of ROOM_MAPS.filter(m => m.kind === 'fight')) {
      m.rows.forEach((row, i) => [...row].forEach((ch, j) => {
        if (ch !== 'D') return;
        for (const t of [i - 1, i + 1]) expect(m.rows[t]?.[j] ?? '', m.id).not.toMatch(/[brWojt]/);
      }));
    }
  });

  it('保留火船中桥，斩链预警结束才落水，两个边桥仍可通行', () => {
    const { g, p, grid, frame, at, foe, tick } = setup('wl_fireship');
    const [x, , z] = g.target()!;
    expect(p.floodWheelTargets()).toContainEqual(g.target());
    frame.hero.copy(at(9, 5));
    const victim = foe('wl_spear', 10, 5);
    foe('wl_spear', 10, 5).airV = 1;
    p.strike({ k: 'circle', x, z, r: .8 });
    tick(.22);
    expect(grid.at(frame.hero.x, frame.hero.z)).toBe(FLOOR);
    expect(g.trigger()).toBe(false);
    tick(.2); tick(.7);
    expect(grid.at(frame.hero.x, frame.hero.z)).not.toBe(FLOOR);
    expect(frame.nav).toHaveBeenCalledOnce();
    expect(frame.fall).toHaveBeenCalledOnce();
    expect(frame.fall).toHaveBeenCalledWith(victim);
    expect(frame.rescue).toHaveBeenCalledOnce();
    for (const r of [2, 9]) {
      const a = at(8, r), b = at(11, r);
      expect(grid.steps(a.x, a.z, b.x, b.z)).toBeGreaterThan(0);
    }
  });

  it('断链后倒地暂停落桥，原地复活才能结算桥上最后一敌', () => {
    const { g, frame, tick, foe } = setup('wl_fireship');
    const last = foe('wl_spear', 10, 5);
    expect(g.trigger()).toBe(true);
    tick(.2);
    frame.alive = () => false;
    tick(2);
    expect(frame.fall).not.toHaveBeenCalled();
    expect(frame.nav).not.toHaveBeenCalled();
    frame.alive = () => true;
    tick(.2);
    expect(frame.fall).toHaveBeenCalledOnce();
    expect(frame.fall).toHaveBeenCalledWith(last);
  });

  it('双闸非宝箱局照常出场，南闸驱水鬼，北闸只扫北岸一次', () => {
    const { p, frame, tick, foe, at, grid } = setup('xp_sluice');
    const diver = foe('xp_diver', 7, 8); diver.mem.under = true;
    const guard = foe('xp_chain', 8, 5);
    const east = at(11, 8);
    expect(grid.at(east.x, east.z)).not.toBe(FLOOR);
    const wheels = p.wheels.slice().sort((a, b) => b.z - a.z);
    expect(wheels).toHaveLength(2);
    for (const w of wheels) {
      for (let j = 0; j < 3; j++) p.strike({ k: 'circle', x: w.x, z: w.z, r: .7 });
      tick(.1);
      if (w === wheels[0]) {
        expect(diver.mem.under).toBe(false);
        expect(frame.pools).toHaveLength(0);
        expect(frame.hit).toHaveBeenCalledOnce();
      }
    }
    p.update(1.6, frame.hero, false);
    expect(grid.at(east.x, east.z)).toBe(FLOOR);
    for (let i = 0; i < 25; i++) tick(.1);
    expect(frame.hit.mock.calls.map(call => call[0])).toEqual([diver, guard]);
    expect(p.floodWheelTargets()).toHaveLength(0);
  });

  it('抢天元必须落地，冲击只生效一次且不波及远端', () => {
    const { frame, at, foe, tick } = setup('nr4_chess_court');
    const near = foe('nr_chess_w', 9, 6);
    foe('nr_chess_b', 9, 3);
    frame.hero.copy(at(9, 7)); frame.air = true; tick(.1);
    expect(frame.hit).not.toHaveBeenCalled();
    frame.air = false; tick(.1); tick(.1);
    expect(frame.hit.mock.calls.map(call => call[0])).toEqual([near]);
  });

  it('炉火先预警，交替换道，可跳过也可引敌入火', () => {
    const { frame, at, foe, tick } = setup('ly_kiln');
    frame.hero.copy(at(5, 8));
    foe('ly_looter', 5, 8);
    tick(3.6);
    expect(frame.burn).not.toHaveBeenCalled();
    frame.air = true; tick(1); tick(.4);
    expect(frame.hit).toHaveBeenCalledOnce();
    expect(frame.burn).not.toHaveBeenCalled();
    frame.air = false; frame.hero.copy(at(14, 8));
    tick(2.5); tick(1.1);
    expect(frame.burn).toHaveBeenCalledOnce();
  });

  it('同一道炉火击倒玩家时保留末敌，复活后下一道预警持续一秒以上', () => {
    const { frame, at, foe, tick, g } = setup('ly_kiln');
    frame.hero.copy(at(5, 8));
    const last = foe('ly_looter', 5, 8);
    frame.burn.mockImplementation(() => { frame.alive = () => false; });
    for (let i = 0; i < 46; i++) tick(.1);
    expect(frame.burn).toHaveBeenCalledOnce();
    expect(frame.hit).not.toHaveBeenCalled();
    frame.alive = () => true;
    last.pos.copy(at(14, 8));
    for (let i = 0; i < 28; i++) tick(.1);
    expect(g.state().lane).toBe(1);
    tick(1);
    expect(frame.hit).not.toHaveBeenCalled();
    tick(.2);
    expect(frame.hit).toHaveBeenCalledOnce();
  });

  it.each(['cx_archive', 'wl_drumcamp'])('%s 声源独立于宝箱，冷却期间不重复触发', id => {
    const { g, frame, tick, foe, p } = setup(id);
    const shade = foe('cx_shade', 8, id === 'cx_archive' ? 10 : 14);
    shade.mem.hidden = true;
    expect(p.bells).toHaveLength(0);
    expect([...p.obstacles()]).toHaveLength(1);
    expect(g.trigger()).toBe(true);
    tick(.1); tick(.2);
    expect(frame.hit).toHaveBeenCalledOnce();
    expect(frame.reveal).toHaveBeenCalledTimes(id === 'cx_archive' ? 1 : 0);
    expect(g.trigger()).toBe(false);
    tick(7.8);
    expect(g.trigger()).toBe(true);
  });
});
