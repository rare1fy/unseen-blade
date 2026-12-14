import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Box3, CanvasTexture, Raycaster, Vector3 } from 'three';
import { ActShow, PRO_ROOM_IN, roomDefinition } from '../src/present/act/show';
import { Breakables } from '../src/present/act/breakables';
import { Solids } from '../src/present/act/solids';
import { Gates } from '../src/present/act/gates';
import { AMBUSH_WIDE, AMBUSH_CLOSE, sentryPaths, advanceSentry } from '../src/present/act/prologueEntry';
import { spawnFoe } from '../src/present/act/enemy';
import { collectRealEntryCandidates, type RealEntryCtx } from '../src/present/act/entryPaths';
import { HEARD_AHEAD, HEARD_PROPS, HEARD_WALK_DIST } from '../src/present/act/heardOpening';
import * as world from '../src/present/engine/world';
import { PLAY, SZ, setStage } from '../src/present/scenes/props';
import { prepareStage } from '../src/present/scenes/stage';

describe('雪村伏兵', () => {
  let ctx: RealEntryCtx, props: Breakables, hero: Vector3;
  beforeAll(() => {
    vi.spyOn(world, 'canvasTex').mockImplementation(() => new CanvasTexture({} as HTMLCanvasElement));
    const { arena, def, spec } = roomDefinition({ ...PRO_ROOM_IN, seed: HEARD_PROPS });
    const stage = prepareStage(def, { combat: true }).attach();
    const solids = new Solids();
    ctx = { arena, grid: null, stage, locale: spec.locale, solids, foes: [], wave: 0 };
    props = new Breakables(stage.root, solids);
    Array.from(props.buildSteps(arena!.props, arena!.covers, true));
    for (let [x, z] of [[PLAY.x0 + 1.6, PLAY.z0 + 1.8], [PLAY.x1 - 1.6, PLAY.z0 + 1.8], [PLAY.x0 + 1.6, PLAY.z1 - 3.2], [PLAY.x1 - 1.6, PLAY.z1 - 3.2]]) {
      for (let t = 0; t < 8 && !solids.free(x, z, .9); ++t) { x += x < 0 ? .7 : -.7; z += .4; }
      if (solids.free(x, z, .9)) solids.add({ kind: 'prop', shape: 'circle', x, z, r: .42 });
    }
    hero = new Vector3(0, 0, SZ(5) - HEARD_WALK_DIST);
  }, 100000);
  afterAll(() => {
    props?.dispose();
    ctx?.stage?.dispose();
    setStage(false);
    vi.restoreAllMocks();
  });
  it('三条跑道穿过真实北门，门槛、门柱和檐下都能容人通过', () => {
    const [north] = ctx.arena!.gates.filter(g => g.open);
    expect(north).toMatchObject({ id: 'back', along: 'x', x: 0, z: PLAY.z0 });
    const paths = sentryPaths(ctx, hero, HEARD_AHEAD);
    expect(paths).toHaveLength(3);
    expect(paths.map(p => Math.sign(p.gate.x))).toEqual([-1, 1, 0]);
    const terrain = ctx.stage!.root.children.filter(m => m.userData.stageTerrain);
    expect(terrain.length).toBeGreaterThan(0);
    ctx.stage!.root.updateMatrixWorld(true);
    for (const p of paths) {
      expect(p.from.z).toBeLessThan(north.z - 1);
      expect(p.gate.z).toBe(north.z);
      expect(Math.abs(p.gate.x - north.x) + .66).toBeLessThan(north.w / 2);
      // A ground ray alone misses a lintel. Sweep both shoulders and the head
      // through the built meshes, including the unseen side of the wall.
      for (const [dx, y] of [[-.42, 1.25], [.42, 1.25], [0, .4], [0, 1.94]]) {
        const start = new Vector3(p.from.x + dx, y, p.from.z);
        const ray = new Raycaster(start, new Vector3(0, 0, 1), 0, p.bend.v0.z - start.z);
        const hit = ray.intersectObjects(terrain, false)[0];
        expect(hit?.point.toArray(), `line ${start.toArray()}`).toBeUndefined();
      }
    }
  }, 30000);

  it('先左再右再中，跑入后减速收势，跳过与继续都落在同一站位', () => {
    const paths = sentryPaths(ctx, hero, HEARD_AHEAD);
    expect(paths).toHaveLength(3);
    const resumed = sentryPaths(ctx, hero, HEARD_AHEAD);
    const foes = paths.map((p, i) => spawnFoe((['hj_mob','hj_blade','hj_archer'] as const)[i], p.from, hero));
    const crossed: number[] = [], braking: number[] = [];
    const dt = 1 / 60;
    const gates = new Gates(ctx.stage!.root, ctx.arena!);
    try {
      expect(gates['villageLeaves']).toHaveLength(2);
      for (let frame = 0; frame <= (AMBUSH_WIDE + AMBUSH_CLOSE) * 60; frame++) {
        const t = frame * dt;
        gates.swingVillageGate(t);
        const leaves = gates['villageLeaves'].map(leaf => new Box3().setFromObject(leaf, true));
        for (const [i, f] of foes.entries()) {
          const p = paths[i], prev = f.pos.clone();
          const ev = advanceSentry(f, p, hero, t - p.t0, dt);
          if (ev.throughGate && !crossed.includes(i)) crossed.push(i);
          if (ev.braking && !braking.includes(i)) braking.push(i);
          const root = f.a.root.position;
          expect(root.distanceTo(prev)).toBeLessThan(.12);
          expect(root.y).toBeCloseTo(0);
          expect(root.z).toBeGreaterThanOrEqual(prev.z - 1e-5);
          if (t <= .52) expect(root.z).toBeLessThan(p.gate.z - .8);
          if (root.z < p.gate.z + 2.8) expect(root.x).toBeCloseTo(p.gate.x);
          for (const box of leaves) {
            expect(box.distanceToPoint(f.a.chest())).toBeGreaterThan(.6);
            expect(box.distanceToPoint(f.a.weapon())).toBeGreaterThan(.16);
          }
          if (ev.braking) expect(ev.throughGate).toBe(true);
          expect(ctx.solids.free(root.x, root.z, .5)).toBe(true);
        }
        for (const [i, f] of foes.entries()) {
          for (const other of foes.slice(i + 1)) expect(f.pos.distanceTo(other.pos)).toBeGreaterThan(1.15);
        }
      }
      expect(crossed).toEqual([0, 1, 2]);
      expect(braking).toEqual([0, 1, 2]);
      for (const [i, f] of foes.entries()) {
        expect(f.pos.distanceTo(paths[i].to)).toBeLessThan(.001);
        expect(f.pos.distanceTo(resumed[i].to)).toBeLessThan(.001);
        expect(f.a.running).toBe(false);
        expect(f.a.gaitSpeed).toBeLessThan(.08);
        expect(f.yaw).toBeCloseTo(Math.atan2(hero.x - f.pos.x, hero.z - f.pos.z));
      }
      expect(foes[0].pos.x).toBeLessThan(hero.x - 1.5);
      expect(foes[1].pos.x).toBeGreaterThan(hero.x + 1.5);
      expect(foes[1].pos.distanceTo(hero)).toBeGreaterThan(3.2);
      expect(foes[2].pos.distanceTo(hero)).toBeGreaterThan(5);
    } finally {
      gates.dispose();
      for (const f of foes) f.a.dispose();
    }
  }, 30000);

  it('hides only the village entry silhouette and restores it on the combat handoff', () => {
    const f = spawnFoe('hj_blade', new Vector3(), hero);
    const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
      foes: [f], npcs: [], phase: 'cine', prologue: 1, isSetpieceActive: () => false,
      combatSight: { begin() {}, finish() {} }, mayBeOccluded: () => true,
    });
    try {
      const outline = () => { show['seeThrough'](); return f.a.root.userData.occ; };
      expect(outline()).toBe(0);
      show.phase = 'fight';
      expect(outline()).toBe(0);
      f.st = 'move';
      expect(outline()).toBe(2);
      f.st = 'enter';
      show['prologue'] = 2;
      expect(outline()).toBe(2);
    } finally { f.a.dispose(); }
  });

  it('第二波的候选入口只有同一扇北门', () => {
    for (let i = 0; i < 3; i++) {
      const ways = collectRealEntryCandidates({ ...ctx, wave: 1 }, hero, .4, i);
      expect(ways).toHaveLength(1);
      expect(ways[0]).toMatchObject({ mode: 'door', side: 'back', rush: true, rushGateId: 'back' });
      expect(ctx.stage!.entryGroundAt!(ways[0].from.x, ways[0].from.z)).toBeCloseTo(ways[0].from.y);
    }
  });

  it('听声时走偏、早停，三人仍有从门外到对话站位的完整空路', () => {
    for (const x of [-9.5, -8, -5, -2.7, 0, 2.7, 5, 8, 9.5]) for (const z of [hero.z, hero.z + .65, SZ(5) - 6.5]) {
      const stop = new Vector3(x, 0, z);
      const paths = sentryPaths(ctx, stop, HEARD_AHEAD);
      expect(paths, `stop ${x}, ${z}`).toHaveLength(3);
      for (const p of paths) {
        expect(p.delay + p.runTime).toBeLessThan(AMBUSH_WIDE + AMBUSH_CLOSE);
        expect(p.to.distanceTo(stop)).toBeGreaterThanOrEqual(2.7);
        expect(ctx.solids.sweep(p.from.x, p.from.z, p.bend.v0.x, p.bend.v0.z, .5)).toBeNull();
        for (let i = 0; i <= 80; i++) {
          const q = p.bend.getPoint(i / 80);
          expect(ctx.solids.free(q.x, q.z, .5)).toBe(true);
          expect(ctx.stage!.entryGroundAt!(q.x, q.z)).toBeCloseTo(0);
        }
      }
      const rival = paths[1].to, step = rival.clone().lerp(stop, .95 / rival.distanceTo(stop));
      expect(ctx.solids.sweep(rival.x, rival.z, step.x, step.z, .45)).toBeNull();
    }
  });
  it('靠左右墙、折返后在保底距离停下也能进齐三人，互不抢道', () => {
    const foes = (['hj_mob','hj_blade','hj_archer'] as const).map(k => spawnFoe(k, new Vector3(), hero));
    try {
      for (const x of [PLAY.x0 + .4, -6, 6, PLAY.x1 - .4]) for (const z of [hero.z - .05, hero.z + .65]) {
        const stop = new Vector3(x, 0, z);
        const paths = sentryPaths(ctx, stop, HEARD_AHEAD);
        expect(paths, `stop ${x}, ${z}`).toHaveLength(3);
        expect(paths[1].to.distanceTo(stop)).toBeLessThanOrEqual(4.56);
        const order: number[] = [];
        const dt = 1 / 30;
        for (let t = 0; t < AMBUSH_WIDE + AMBUSH_CLOSE; t += dt) {
          for (const [i, f] of foes.entries()) {
            const ev = advanceSentry(f, paths[i], stop, t, dt);
            if (ev.throughGate && !order.includes(i)) order.push(i);
            expect(ctx.solids.free(f.pos.x, f.pos.z, .5)).toBe(true);
            for (let j = 0; j < i; j++) expect(f.pos.distanceTo(foes[j].pos), `stop ${x}, ${z}; t=${t}`).toBeGreaterThan(1.05);
          }
        }
        expect(order).toEqual([0, 1, 2]);
      }
    } finally { for (const f of foes) f.a.dispose(); }
  }, 30000);
  it('沿听声区横向取样，提前停步和走过停步线都能接住拔刀', () => {
    const gaps: number[][] = [], far: number[][] = [];
    const lines = [hero.z - .05, hero.z, hero.z + .3, hero.z + .65];
    for (let x = PLAY.x0 + .35; x <= PLAY.x1 - .35; x += .25) for (const z of lines) {
      if (!ctx.solids.free(x, z, .35)) continue;
      const stop = new Vector3(x, 0, z), paths = sentryPaths(ctx, stop, HEARD_AHEAD);
      if (paths.length !== 3) gaps.push([x, z]);
      else if (paths[1].to.distanceTo(stop) > 4.56) {
        const { x: bx, z: bz } = paths[1].to;
        far.push([x, z, bx, bz, paths[1].to.distanceTo(stop)]);
      }
    }
    expect(gaps).toEqual([]);
    expect(far).toEqual([]);
  }, 30000);
});
