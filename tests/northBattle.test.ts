import { afterEach, describe, expect, it, vi } from 'vitest';
import { DirectionalLight, Group, PointLight, Vector3 } from 'three';
import { FOE_AI, spawnFoe, type FoeWorld } from '../src/present/act/enemy';
import { NorthBattle, ChessCourt, ForgeWalls } from '../src/present/act/northBattle';
import { TieZhenBossIntro } from '../src/present/act/bossIntros/tiezhenIntro';
import { XieYuanBossIntro } from '../src/present/act/bossIntros/xieyuanIntro';
import { LightsOutReversal } from '../src/present/act/lightsOut';
import { Solids } from '../src/present/act/solids';
import { HEARD, heardGridInfo, HEARDU } from '../src/present/look/heardWorld';
import { FloorGrid } from '../src/present/asm/roomShape';
import { mapStage, mapShape, MAP_BY_ID } from '../src/present/asm/roomMaps';
import { setStage, stageNow } from '../src/present/scenes/props';
import type { Mood } from '../src/present/scenes/stage';
import '../src/present/act/foes/north_models';
import '../src/present/act/foes/north_ai';

const room = (kind: 'nr3_boss' | 'nr4_boss') => {
  const roomId = kind === 'nr3_boss' ? 'nr3_boss_forge' : 'nr4_boss_board';
  const saved = stageNow();
  mapStage(MAP_BY_ID[roomId]);
  cleanup.push(() => setStage(saved.big, saved.k));
  return { root: new Group(), solids: new Solids(), grid: new FloorGrid(mapShape(MAP_BY_ID[roomId])), roomId, bossKind: kind };
};
const night = { fogD: .01 } as Mood;
const cleanup: Array<() => void> = [];
afterEach(() => { while (cleanup.length) cleanup.pop()!(); });

describe('虎贲校场', () => {
  it('撞墙硬直的后半段仍屈膝落盾，最后一拍才起身', () => {
    const f = spawnFoe('nr3_boss', new Vector3(), new Vector3(0, 0, 4));
    cleanup.push(() => f.a.dispose());
    f.st = 'strike'; f.mem.wallSlam = 1;
    FOE_AI.nr3_boss!.tick!(f, {} as FoeWorld, .016);
    expect(f.a.act?.name).toBe('tigerReel');
    expect(f.a.act?.dur).toBeCloseTo(f.dur);
    for (let i = 0; i < 45; i++) f.a.update(1 / 30);
    const b = f.a.bones, hipY = b.hips.rest!.p.y;
    expect(b.hips.position.y).toBeLessThan(hipY - .13);
    for (let i = 0; i < 25; i++) f.a.update(1 / 30);
    expect(b.hips.position.y).toBeGreaterThan(hipY - .06);
  });

  it('厉锋尚有押差时，救出两笼人才解除无敌', () => {
    const f = spawnFoe('nr1_boss', new Vector3(), new Vector3(0, 0, 4));
    const guard = spawnFoe('nr_baipi', new Vector3(1, 0, 1), new Vector3());
    cleanup.push(() => { f.a.dispose(); guard.a.dispose(); });
    f.st = 'move'; f.inv = 99; f.mem.barrier = 1; f.mem.rescuedCages = 1;
    const w = { foes: [f, guard] } as FoeWorld;
    FOE_AI.nr1_boss!.tick!(f, w, .016);
    expect(f.mem.barrier).toBe(1);
    f.mem.rescuedCages = 2;
    FOE_AI.nr1_boss!.tick!(f, w, .016);
    expect(f.mem.barrier).toBe(0);
    expect(f.inv).toBe(0);
  });

  it('第一道障碍挡住亮墙。三拍锁向后只在真实冲撞时拆墙并释放导航', () => {
    const { root, solids } = room('nr3_boss');
    const stage = new TieZhenBossIntro();
    const beat = vi.spyOn(stage, 'chargeBeat').mockImplementation(() => {});
    const refresh = vi.fn(), once = vi.fn(() => true);
    const walls = new ForgeWalls(root, solids, refresh, once);
    const wall = walls.walls.find(w => w.nz === 1)!.s;
    const f = spawnFoe('nr3_boss', new Vector3(wall.x, 0, wall.z - 7), new Vector3());
    cleanup.push(() => { f.a.dispose(); walls.dispose(); });
    f.phase = 2; f.dur = .94; f.teleYaw = 0; f.st = 'windup'; f.atk = 'tigerCharge';
    const pillar = solids.add({ kind: 'prop', x: wall.x, z: wall.z - 3, shape: 'circle', r: .6 });
    walls.update(.01, f, stage);
    expect(walls.chargingAt).toBeNull();
    pillar.on = false;
    for (f.t = 0; f.t < f.dur; f.t += .016) walls.update(.016, f, stage);
    expect(beat.mock.calls.map(c => c[0])).toEqual([0, 1, 2]);
    expect(walls.chargingAt).toBe(wall);
    expect(walls.impact(f, 0, -.1)).toBe(false);
    f.st = 'strike';
    expect(walls.impact(f, 0, -.1)).toBe(false);
    f.pos.z = wall.z - .81;
    const pre = f.pos.z;
    solids.pushOut(f.pos, f.d.r);
    expect(walls.impact(f, 0, f.pos.z - pre)).toBe(true);
    expect(wall.on).toBe(false);
    expect(once.mock.calls).toEqual([['shift']]);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(solids.sweep(wall.x, wall.z - .77, wall.x, wall.z + .78, .4)).toBeNull();
    walls.update(1.9, f, stage);
    expect(root.getObjectByName('tigerCampBeaconWave')?.visible).toBe(true);
    const cam = { base: new Vector3(0, 11, 16), look: new Vector3(), fov: 45 };
    walls.camera(cam, false);
    expect(cam.fov).toBeGreaterThan(45);
    walls.dispose();
    expect(root.children).toHaveLength(0);
    expect(walls.walls.every(w => !w.s.on)).toBe(true);
  });

  it.each(['nr3_boss', 'nr4_boss'] as const)('%s 重试只还原实景，不重复创建登场替身', kind => {
    const ctx = room(kind);
    const arena = new NorthBattle(ctx, night, () => false, () => {});
    const [x, z] = ctx.grid.sp.fixed!.boss!;
    expect(ctx.solids.free(x, z, .7)).toBe(true);
    expect(ctx.root.getObjectByName('tiezhenTerraceWatcher')).toBeUndefined();
    expect(ctx.root.getObjectByName('xieyuanBoardWatcher')).toBeUndefined();
    if (kind === 'nr3_boss') expect(ctx.root.getObjectByName('tiezhenDrummer_0')).toBeDefined();
    else {
      expect(arena.chess?.lamps.litLamps).toBe(8);
      arena.chess?.extinguish();
      expect(arena.chess?.dark).toBe(true);
    }
    arena.dispose();
    expect(ctx.root.children).toHaveLength(0);
    expect(ctx.solids.list.every(s => !s.on)).toBe(true);
  });
});

describe('函谷玄台', () => {
  it.each([true, false])('八灯逐灭，跳过=%s。胜利逐步转成晨光，房间退出复原', skip => {
    const ctx = room('nr4_boss');
    const stage = new XieYuanBossIntro();
    stage.mount(ctx, true);
    const show = vi.fn(), first = vi.fn(() => true);
    const court = new ChessCourt(stage, night, first, show);
    court.extinguish(); court.extinguish();
    expect(stage.litLamps).toBe(7);
    court.update(.55, false);
    expect(stage.litLamps).toBe(4);
    court.update(skip ? .01 : 1.25, skip);
    expect(stage.litLamps).toBe(0);
    expect(court.dark).toBe(true);
    court.victory(); court.victory();
    expect(first.mock.calls).toEqual([['shift'], ['finale']]);
    court.update(.5, false);
    expect(court.dawnProgress).toBeGreaterThan(0);
    expect(court.dawnProgress).toBeLessThan(1);
    court.update(2, false);
    expect(court.dawnProgress).toBe(1);
    court.dispose(); stage.dispose();
    expect(show).toHaveBeenLastCalledWith(night);
    expect(ctx.root.children).toHaveLength(0);
  });

  it('66% 血触发暗棋，跨过原 9.55 秒上限和三阶段仍保留实时骨骼与警示，退出归还场景灯光', () => {
    const ctx = room('nr4_boss');
    const pos = new Vector3();
    const f = spawnFoe('nr4_boss', new Vector3(6, 0, 2), pos);
    const dark = vi.fn();
    const world = { heroPos: pos, dark, spawnReinforce: () => null } as unknown as FoeWorld;
    f.hp = Math.floor(f.maxHp * .66); f.st = 'move';
    FOE_AI.nr4_boss!.tick!(f, world, .016);
    expect(dark).toHaveBeenCalledWith(1);
    f.hp = Math.floor(f.maxHp * .31);
    FOE_AI.nr4_boss!.tick!(f, world, .016);
    expect(dark).toHaveBeenCalledTimes(1);
    const lamp = new PointLight(0xfffeb0, 1, 6), key = new DirectionalLight(0xffffff, 1.2);
    key.castShadow = true;
    ctx.root.add(lamp, key, f.a.root);
    const scene = new LightsOutReversal(ctx.root, ctx.root, 'chess', pos, true);
    cleanup.push(() => { scene.dispose(); f.a.dispose(); });
    const liveRig = f.a.root;
    for (let i = 0; i < 100; i++) {
      f.pos.x = i % 2 ? -6 : 6;
      scene.update(.12, pos, [f], []);
      expect(scene.stage).toBe('heard');
      expect(f.a.root).toBe(liveRig);
      expect(liveRig.visible).toBe(true);
      const { x0, z0, n, cell } = heardGridInfo();
      const idx = Math.floor((f.pos.z - z0) / cell) * n + Math.floor((f.pos.x - x0) / cell);
      expect(HEARDU.tHeard.value!.image.data[idx * 4]).toBe(255);
    }
    expect(scene.active).toBe(true);
    expect(HEARDU.uHeardAmbience.value).toBeGreaterThan(0);
    expect(key.intensity).toBe(0);
    scene.dispose();
    expect(HEARD.on).toBe(false);
    expect(HEARDU.uHeardAmbience.value).toBe(0);
    expect(lamp.distance).toBe(6);
    expect(key.intensity).toBeCloseTo(1.2);
    expect(liveRig.visible).toBe(true);
  });
});
