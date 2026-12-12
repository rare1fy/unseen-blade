import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CanvasTexture, Vector3 } from 'three';
import { ActShow, PRO_ROOM_IN, roomDefinition } from '../src/present/act/show';
import { Breakables } from '../src/present/act/breakables';
import { Solids } from '../src/present/act/solids';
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
  it('moves all three actor roots above the measured wall caps and reaches the same marks without a cut', () => {
    const paths = sentryPaths(ctx, hero, HEARD_AHEAD);
    expect(paths.map(p => p.side)).toEqual(['left','right','back']);
    const resumed = sentryPaths(ctx, hero, HEARD_AHEAD);
    expect(resumed.map(p => p.to.toArray())).toEqual(paths.map(p => p.to.toArray()));
    for (const [i, p] of paths.entries()) {
      const f = spawnFoe((['hj_mob','hj_blade','hj_archer'] as const)[i], p.from, hero);
      const prev = p.from.clone();
      expect(p.crest.z).toBeLessThan(hero.z - HEARD_AHEAD);
      expect(p.from.y).toBeCloseTo(0);
      f.a.root.visible = false;
      const wall = ctx.stage!.entryWallHeightAt!;
      expect(wall(p.from.x, p.from.z)).toBeLessThan(.4);
      const mid = p.crest.clone().lerp(p.from, .25);
      expect(wall(mid.x, mid.z)).toBeCloseTo(p.wallTopY);
      let peak = 0, planted = 0;
      const dt = 1 / 60;
      for (let t = 0; t < AMBUSH_WIDE + AMBUSH_CLOSE - p.t0; t += dt) {
        const ev = advanceSentry(f, p, hero, t, dt);
        const root = f.a.root.position;
        expect(Math.hypot(root.x - prev.x, root.z - prev.z)).toBeLessThan(.14);
        prev.copy(root);
        if (wall(root.x, root.z) > 2) expect(root.y).toBeGreaterThanOrEqual(p.wallTopY - .025);
        peak = Math.max(peak, root.y);
        if (ev.landedNow) expect(ctx.solids.free(root.x, root.z, f.d.r)).toBe(true);
        if (ev.phase === 'land' && ev.phaseU < .45) {
          for (const foot of ['footL', 'footR']) {
            expect(Math.abs(f.a.bonePos(foot, 0, -.14).y)).toBeLessThan(.025);
          }
          ++planted;
        }
      }
      expect(planted).toBeGreaterThan(1);
      expect(peak).toBeGreaterThanOrEqual(p.wallTopY);
      expect(peak).toBeLessThanOrEqual(p.wallTopY + .35);
      expect(f.pos.distanceTo(p.to)).toBeLessThan(.001);
      f.a.dispose();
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

  it('keeps the second wave and side arrivals on real ground and off the gatehouse', () => {
    const ways = collectRealEntryCandidates({ ...ctx, wave: 1 }, hero, -1, 0).filter(p => !p.rush);
    expect(ways.length).toBeGreaterThan(4);
    for (const p of ways) {
      expect(ctx.stage!.entryGroundAt!(p.from.x, p.from.z)).toBeCloseTo(p.from.y);
      expect(p.wallTopY).toBeLessThan(4);
    }
    for (const x of [-8, -5, -2.7, 0, 2.7, 5, 8]) {
      const stop = new Vector3(x, 0, hero.z);
      const paths = sentryPaths(ctx, stop, HEARD_AHEAD);
      expect(paths).toHaveLength(3);
      for (const p of paths) {
        expect(ctx.solids.sweep(p.land.x, p.land.z, p.to.x, p.to.z, .44)).toBeNull();
        expect(p.t0 + p.timing.totalBeforeRun + p.runTime).toBeLessThan(AMBUSH_WIDE + AMBUSH_CLOSE);
      }
    }
  });
});
