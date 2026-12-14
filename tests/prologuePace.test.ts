import { afterEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import * as cues from '../src/audio/cues';
import * as time from '../src/present/engine/clock';
import * as fx from '../src/present/fx/fx';
import { EDEFS } from '../src/present/act/enemy';
import { ActShow, PRO_ROOM_IN, PRO_BRIDGE_IN, PRO_OUTER_IN, roomDefinition } from '../src/present/act/show';
import { FloorGrid } from '../src/present/asm/roomShape';
import { setStage, stageNow } from '../src/present/scenes/props';

afterEach(() => { vi.restoreAllMocks(); });

describe('序章断桥与外廊战斗', () => {
  it.each([2, 3])('第 %i 间的左右奖励路线和旧档都打完同一组接力，最后一波才结算', step => {
    const room = step === 2 ? PRO_BRIDGE_IN : PRO_OUTER_IN;
    const routes = (step === 2 ? PRO_ROOM_IN : PRO_BRIDGE_IN).nextRooms;
    const waves = room.plan!.waves;
    expect(waves).toHaveLength(step);
    expect(waves.every(w => w.length >= 2 && w.length <= 3)).toBe(true);
    expect(waves.flat()).toHaveLength(step === 2 ? 6 : 7);
    if (step === 2) {
      expect(waves[0]).toContain('hj_archer');
      expect(waves[1]).not.toContain('hj_archer');
    } else expect(waves[waves.length - 1]).toContain('cx_guard');

    const after = vi.spyOn(time, 'after').mockImplementation(() => {});
    vi.spyOn(time, 'slowmo').mockImplementation(() => {});
    for (const plan of [...routes, room.plan!]) {
      expect(plan.waves).toEqual(waves);
      const s: ActShow = Object.assign(Object.create(ActShow.prototype), {
        prologue: step, room: step - 1, plan, region: 0, phase: 'fight',
        wave: 0, waveGen: 1, stageOf: [], foes: [], log: [], banner: { show: vi.fn() },
        scheduleWaveBarks: vi.fn(), spawnEntry: vi.fn(() => ({})), roomClear: vi.fn(),
      });
      after.mockClear();
      s['spawnWave']();
      for (let i = 0; i < waves.length; i++) {
        const roster = waves[i];
        // 首人刚出场即倒下，待入场的人仍要打完。连锁击杀也只能推进一次。
        s['resolveWaveEnd'](false);
        expect(after).not.toHaveBeenCalled();
        for (let j = 1; j < roster.length; j++) s['drainWaveQueue'](.4);
        expect(vi.mocked(s['spawnEntry']).mock.calls.map(c => c[0])).toEqual(roster);
        vi.mocked(s['spawnEntry']).mockClear();
        s['resolveWaveEnd'](false);
        s['resolveWaveEnd'](false);
        expect(after).toHaveBeenCalledOnce();
        expect(s['roomClear']).not.toHaveBeenCalled();
        after.mock.calls[0][1]();
        after.mockClear();
      }
      expect(s['roomClear']).toHaveBeenCalledOnce();
    }
  });

  it.each([true, false])('断桥追兵按断口判岸，过桥后落到刘白所在岸（刘白在北岸 %s）', heroNorth => {
    vi.spyOn(cues, 'cue').mockImplementation(() => {});
    vi.spyOn(fx, 'fxSmoke').mockImplementation(() => {});
    const old = stageNow();
    try {
      const { arena } = roomDefinition(PRO_BRIDGE_IN);
      const shape = arena!.shape!, grid = new FloorGrid(shape);
      const [n, s] = [...shape.bridges].sort((a, b) => a.z0 - b.z0);
      const x = (n.x0 + n.x1) / 2;
      const north = new Vector3(x, 0, n.z1 - .8), south = new Vector3(x, 0, s.z0 + .8);
      const hero = { alive: true, pos: heroNorth ? north : south };
      const foe = { st: 'move', pos: heroNorth ? south : north, d: EDEFS.hj_blade, kind: 'hj_blade',
        role: 'blade', mem: { bridgeWaitT: 3.8 }, vel: new Vector3(), a: { setRunning() {} } };
      const game: ActShow = Object.assign(Object.create(ActShow.prototype), {
        prologue: 2, phase: 'fight', hero, foes: [foe], grid, pieces: grid, entering: [],
      });
      game['bridgeLeapStep'](1 / 60);
      expect(game['entering']).toHaveLength(1);
      const { from, land } = game['entering'][0];
      expect(grid.zoneAt(from.x, from.z)).not.toBe(grid.zoneAt(land.x, land.z));
      expect(grid.zoneAt(land.x, land.z)).toBe(grid.zoneAt(hero.pos.x, hero.pos.z));
      expect(grid.clear(land.x, land.z, .52)).toBe(true);
    } finally { setStage(old.big, old.k); }
  });
});
