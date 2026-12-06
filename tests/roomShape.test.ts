// 屋子形态（11-18）的检查：每种形状 × 多个种子 × 两个地点的构图 × 出口组合，都要满足——
//   能走的地连成一片（不会有走不到的角落）；主角进场的点、每个开着的门洞口、头目的站位都在这片地上；
//   出界坑里没有能走的格子，桥把坑两边连起来；可破坏物件和掩体都站在地上（不在水里、桥上、被围起来的实地里）；
//   刷怪点（场地上随机挑、离墙离坑 0.7 米）能找到，而且走得到主角跟前；
//   格子图挡人：从坑边往坑里推的身体被挡在坑沿（主角）、被允许进坑（被打飞的敌人）。
// 不建体素（快），体素拼装的检查在 asm.test.ts。
import { describe, expect, it } from 'vitest';
import { setStage, PLAY, SZ } from '../src/present/scenes/props';
import { makeShape, pickShape, FloorGrid, SHAPE_K, FLOOR, PIT, OUT, PLAT_H, BUMP_MAX_H, BUMP_SLOPE_M, type ShapeId, type ShapePlan } from '../src/present/asm/roomShape';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { arenaPlan } from '../src/present/asm/arena';
import { LAYOUTS } from '../src/present/asm/layouts';
import { stageLayout, mirrorLayout } from '../src/present/asm/assemble';
import { withExits, exitInfo, type ExitId } from '../src/present/asm/exits';
import { outline } from '../src/present/asm/shapeBuild';

const SHAPES: ShapeId[] = ['ell', 'cloister', 'neck', 'bridge', 'pond'];
const LAYS = ['axis', 'offset', 'pair', 'garden'];
const EXITS: ExitId[][] = [['left', 'right'], ['back'], []];

describe('room shapes', () => {
  for (const id of SHAPES) for (const pit of ['water', 'ditch'] as const) {
    if ((id === 'ell' || id === 'cloister' || id === 'neck') && pit === 'ditch') continue;
    it(`${id} (${pit}): one floor, the ways in and out on it, props on the floor`, () => {
      const bad: string[] = [];
      for (let s = 0; s < 24; s++) {
        const seed = 1000 + s * 37, lay = LAYS[s % LAYS.length], ex = EXITS[s % EXITS.length], mir = s % 2 === 1;
        setStage(true, SHAPE_K[id]);
        const layout = withExits(mir ? mirrorLayout(stageLayout(LAYOUTS[lay])) : stageLayout(LAYOUTS[lay]), ex);
        const sp = makeShape(id, seed, { layout, pit });
        const plan = arenaPlan(layout, ex, seed, 'hj_village', 'fight', sp), g = new FloorGrid(sp);
        const tag = `${id}/${pit} #${seed} ${lay}${mir ? '~' : ''} [${ex.join(',')}]`;
        // the box: at most 30 × 40 m
        if (sp.box.x1 - sp.box.x0 > 30.5 || sp.box.z1 - sp.box.z0 > 40.5) bad.push(`${tag}: box ${(sp.box.x1 - sp.box.x0).toFixed(1)} × ${(sp.box.z1 - sp.box.z0).toFixed(1)}`);
        // one piece of floor from the way in
        const [ex0, ez0] = sp.enter, reach = g.reach(ex0, SZ(5.0));
        if (g.at(ex0, SZ(5.0)) !== FLOOR) bad.push(`${tag}: the way in (${ex0}, ${SZ(5.0)}) is not floor`);
        if (reach.size !== g.floorCount()) bad.push(`${tag}: ${g.floorCount() - reach.size} floor cells cut off`);
        void ez0;
        // the gates' mouths (just inside each gate) and the boss's mark are on that floor
        for (const q of plan.gates) {
          const mx = q.along === 'x' ? q.x : q.x - q.out[0] * 0.6, mz = q.along === 'x' ? q.z + 0.6 : q.z;
          if (!reach.has(g.iz(mz) * g.nx + g.ix(mx))) bad.push(`${tag}: gate ${q.id} @(${q.x.toFixed(1)}, ${q.z.toFixed(1)}) not reached`);
        }
        for (const e of ex) { const w = exitInfo(layout, e).walk[0]; if (!reach.has(g.iz(w[1]) * g.nx + g.ix(w[0]))) bad.push(`${tag}: exit ${e}'s first walk point off the floor`); }
        if (!reach.has(g.iz(SZ(-4.6)) * g.nx + g.ix(0))) bad.push(`${tag}: the boss's mark off the floor`);
        // pits: no floor inside them except the bridges; with a river across (bridge), the bridge joins both banks (reach covered it)
        for (const p of sp.pits) { const i = g.ix((p.x0 + p.x1) / 2), j = g.iz((p.z0 + p.z1) / 2); if (g.kind(i, j) !== PIT && !sp.bridges.some(b => (p.x0 + p.x1) / 2 > b.x0 && (p.x0 + p.x1) / 2 < b.x1)) bad.push(`${tag}: pit middle is ${g.kind(i, j)}`); }
        // cover and props stand on the floor, clear of the pits by their size
        for (const c of plan.covers) if (!g.clear(c.x, c.z, Math.max(c.hx, c.hz) + 0.2)) bad.push(`${tag}: cover ${c.kind} @(${c.x}, ${c.z}) off the floor`);
        for (const p of plan.props) if (g.at(p.x, p.z) !== FLOOR) bad.push(`${tag}: prop ${p.kind} @(${p.x}, ${p.z}) off the floor`);
        // spawn points: 30 random tries find a spot 0.7 m clear that walks to the hero
        let ok = 0; for (let t = 0; t < 30; t++) { const x = PLAY.x0 + 1.5 + ((t * 7919 + seed) % 997) / 997 * (PLAY.x1 - PLAY.x0 - 3), z = PLAY.z0 + 1.5 + ((t * 104729 + seed) % 991) / 991 * (PLAY.z1 - PLAY.z0 - 4); if (g.clear(x, z, 0.7) && g.steps(x, z, ex0, SZ(5.0)) >= 0) ok++; }
        if (ok < 10) bad.push(`${tag}: only ${ok}/30 spawn tries usable`);
        // the walls: some, and every run has length
        const runs = outline(g); if (!runs.length) bad.push(`${tag}: no walls`);
      }
      expect(bad.slice(0, 12)).toEqual([]);
    });
  }
  it('the grid holds the hero at a pit\'s edge and lets a thrown foe in', () => {
    setStage(true, SHAPE_K.pond); const sp = makeShape('pond', 7, { pit: 'water' }), g = new FloorGrid(sp), p = sp.pits[0];
    // a body just off the pit's near (+z) edge, pushed into it
    const hero = { x: (p.x0 + p.x1) / 2, z: p.z1 - 0.2 };
    const push = g.clamp(hero, 0.38, false);
    expect(push?.pit).toBe(true);
    expect(g.at(hero.x, hero.z)).toBe(FLOOR);
    expect(hero.z).toBeGreaterThanOrEqual(p.z1 + 0.37);
    const foe = { x: (p.x0 + p.x1) / 2, z: p.z1 - 0.2 };
    g.clamp(foe, 0.4, true);
    expect(g.pitAt(foe.x, foe.z)).toBe('water');
  });
  it('the way round goes round a walled-off block, not into it', () => {
    setStage(true, SHAPE_K.cloister); const sp = makeShape('cloister', 3), g = new FloorGrid(sp), b = sp.solid[0];
    // in front of the block, the hero behind it
    const fx = (b.x0 + b.x1) / 2, fz = b.z1 + 1.2, hx = fx, hz = b.z0 - 1.2;
    expect(g.lineOpen(fx, fz, hx, hz, 0.4)).toBe(false);
    const w = g.way(fx, fz, hx, hz, 0.4)!; expect(w).not.toBeNull();
    // the first step goes sideways (round a corner), not straight at the block
    expect(Math.abs(w[0])).toBeGreaterThan(0.3);
    // walk it: follow the way for 20 s at 3 m/s, never inside the block, and arrive
    let x = fx, z = fz; for (let i = 0; i < 400 && Math.hypot(x - hx, z - hz) > 0.6; i++) { const d = g.way(x, z, hx, hz, 0.4) ?? (([a, c]) => { const l = Math.hypot(a, c); return [a / l, c / l]; })([hx - x, hz - z]); x += d[0] * 0.15; z += d[1] * 0.15; const q = { x, z }; g.clamp(q, 0.4); x = q.x; z = q.z; expect(g.at(x, z)).not.toBe(OUT); }
    expect(Math.hypot(x - hx, z - hz)).toBeLessThan(0.8);
  });
  it('the way round also goes round a blocked cart on the floor, and still arrives', () => {
    setStage(true, SHAPE_K.cloister); const sp = makeShape('cloister', 3), g = new FloorGrid(sp), b = sp.solid[0];
    // a cart across the corridor beside the block, a man's width of floor left past it
    const lane = { x0: sp.box.x0 + 0.8, x1: b.x0 - 0.2, z0: b.z1 - 3.5, z1: b.z1 - 2.6 };
    g.block([lane]);
    const fx = (b.x0 + b.x1) / 2, fz = b.z1 + 1.2, hx = fx, hz = b.z0 - 1.2;
    let x = fx, z = fz, inCart = 0;
    for (let i = 0; i < 500 && Math.hypot(x - hx, z - hz) > 0.6; i++) { const d = g.way(x, z, hx, hz, 0.4) ?? (([a, c]) => { const l = Math.hypot(a, c); return [a / l, c / l]; })([hx - x, hz - z]); x += d[0] * 0.15; z += d[1] * 0.15; const q = { x, z }; g.clamp(q, 0.4); x = q.x; z = q.z; if (x > lane.x0 && x < lane.x1 && z > lane.z0 && z < lane.z1) inCart++; }
    expect(Math.hypot(x - hx, z - hz)).toBeLessThan(0.8);
    expect(inCart).toBe(0);
  });
  it('a fight room picks among its shapes, never the last two again; boss and calm rooms stay square', () => {
    const list: ShapeId[] = ['ell', 'cloister', 'neck', 'bridge', 'pond'], got: ShapeId[] = [];
    for (let i = 0; i < 12; i++) { const s = pickShape(list, 'fight', 50 + i * 13, got); expect(got.slice(-2)).not.toContain(s); got.push(s); }
    expect(new Set(got).size).toBeGreaterThanOrEqual(4);
    expect(pickShape(list, 'boss', 1, [])).toBe('square'); expect(pickShape(list, 'calm', 1, [])).toBe('square'); expect(pickShape(undefined, 'fight', 1, [])).toBe('square');
  });

  it('supports 3D PLAT_H terraces, ramps, sheer-cliff jump mounting, and stepping stones over pits', () => {
    setStage(true);
    const sp: ShapePlan = {
      id: 'map',
      k: { x: 1, z: 1 },
      box: { x0: -5.88, x1: 5.88, z0: -5.88, z1: 5.88 },
      solid: [],
      pits: [{ x0: -1.96, x1: 1.96, z0: 0, z1: 1.96, kind: 'water' }],
      bridges: [],
      stones: [{ x0: -0.98, x1: 0.98, z0: 0, z1: 1.96 }],
      platforms: [{ x0: -3.92, x1: 0, z0: -3.92, z1: -1.96 }],
      ramps: [{ x0: 0, x1: 1.96, z0: -3.92, z1: -1.96, dir: 'w' }],
      enter: [0, 4],
    };
    const g = new FloorGrid(sp);
    expect(g.groundAt(-2.5, -3.0)).toBeCloseTo(PLAT_H, 2);
    expect(g.groundAt(0.98, -3.0)).toBeCloseTo(PLAT_H * 0.5, 1);
    expect(g.groundAt(3.0, 3.0)).toBe(0);

    // Sheer south cliff of platform at z = -1.96 blocks walking at ground (worldY = 0), opens when jumping (worldY = 1.05)
    const walkCliff = { x: -2.0, z: -2.05 };
    const push = g.clamp(walkCliff, 0.38, false, { worldY: 0, fromY: 0 });
    expect(push?.ledge).toBe(true);
    expect(walkCliff.z).toBeGreaterThan(-1.62);

    const jumpCliff = { x: -2.0, z: -2.2 };
    expect(g.clamp(jumpCliff, 0.38, true, { worldY: 1.05, fromY: 0.95 })).toBeNull();
    expect(jumpCliff.z).toBeCloseTo(-2.2, 2);

    // Perched ranged foe with holdHigh stays on the terrace
    const archer = { x: -2.0, z: -1.85 };
    g.clamp(archer, 0.35, false, { worldY: PLAT_H, fromY: PLAT_H, holdHigh: true });
    expect(archer.z).toBeLessThan(-2.25);

    // Stepping stone center is FLOOR surrounded by a PIT moat: walking stops on shore, jumping lands on stone!
    expect(g.at(0, 0.98)).toBe(FLOOR);
    expect(g.at(0, 0.12)).toBe(PIT);
    const walkShore = { x: 0, z: 2.15 };
    expect(g.clamp(walkShore, 0.38, false)?.pit).toBe(true);
    expect(walkShore.z).toBeGreaterThan(2.3);
    const airHop = { x: 0, z: 0.98 };
    expect(g.clamp(airHop, 0.38, true)).toBeNull();
  });

  it('supports sp.bumps (ground undulations <= 0.38 m) without altering cell kind, elevation tier, or pathfinding', () => {
    setStage(true);
    const baseSp: ShapePlan = {
      id: 'map',
      k: { x: 1, z: 1 },
      box: { x0: -5.88, x1: 5.88, z0: -5.88, z1: 5.88 },
      solid: [],
      pits: [],
      bridges: [],
      enter: [0, 4],
    };
    const bumpSp: ShapePlan = {
      ...baseSp,
      bumps: [
        { x0: -0.42, x1: 0, z0: -3.92, z1: 3.92, h: 0.28 },
        { x0: 2.0, x1: 2.42, z0: -1.0, z1: 1.0, h: 0.99 }, // must clamp to BUMP_MAX_H (0.38 m)
      ],
    };
    const gBase = new FloorGrid(baseSp);
    const gBump = new FloorGrid(bumpSp);
    // Inside bump rect: returns h
    expect(gBump.groundAt(-0.21, 0)).toBeCloseTo(0.28, 6);
    // Halfway along the 0.21 m linear skirt outside rect: returns 0.5 * h
    expect(gBump.groundAt(-0.42 - BUMP_SLOPE_M * 0.5, 0)).toBeCloseTo(0.14, 6);
    expect(gBump.groundAt(BUMP_SLOPE_M * 0.5, 0)).toBeCloseTo(0.14, 6);
    // Beyond 0.21 m outside rect: returns 0
    expect(gBump.groundAt(-0.42 - BUMP_SLOPE_M - 0.01, 0)).toBe(0);
    // Clamped to BUMP_MAX_H = 0.38 m
    expect(gBump.groundAt(2.21, 0)).toBeCloseTo(BUMP_MAX_H, 6);
    // Cell kind, elevation tier, and pathfinding remain identical
    expect(gBump.at(-0.21, 0)).toBe(FLOOR);
    expect(gBump.elevAt(gBump.ix(-0.21), gBump.iz(0))).toBe(0);
    expect(gBump.steps(-3, 0, 3, 0)).toBe(gBase.steps(-3, 0, 3, 0));
    expect(gBump.way(-3, 0, 3, 0, 0.4)).toEqual(gBase.way(-3, 0, 3, 0, 0.4));
  });

  it('keeps groundAt() bitwise identical across 200 sample points on 3 existing maps without bumps', () => {
    const legacyGroundAt = (sp: ShapePlan, x: number, z: number): number => {
      if (sp.ramps) {
        for (const r of sp.ramps) {
          if (x >= r.x0 - 0.02 && x <= r.x1 + 0.02 && z >= r.z0 - 0.02 && z <= r.z1 + 0.02) {
            const t = r.dir === 'n' ? (r.z1 - z) / Math.max(0.01, r.z1 - r.z0)
              : r.dir === 's' ? (z - r.z0) / Math.max(0.01, r.z1 - r.z0)
              : r.dir === 'e' ? (x - r.x0) / Math.max(0.01, r.x1 - r.x0)
              : (r.x1 - x) / Math.max(0.01, r.x1 - r.x0);
            const h0 = r.h0 ?? 0, h1 = r.h1 ?? PLAT_H;
            return h0 + Math.max(0, Math.min(1, t)) * (h1 - h0);
          }
        }
      }
      if (sp.platforms) {
        for (const p of sp.platforms) {
          if (x >= p.x0 - 0.05 && x <= p.x1 + 0.05 && z >= p.z0 - 0.05 && z <= p.z1 + 0.05) return p.h ?? PLAT_H;
        }
      }
      return 0;
    };
    for (const id of ['crossroads', 'hj_ridge', 'hj_market']) {
      const m = MAP_BY_ID[id];
      mapStage(m);
      const sp = mapShape(m);
      expect(sp.bumps).toBeUndefined();
      const g = new FloorGrid(sp);
      const { x0, x1, z0, z1 } = sp.box;
      for (let i = 0; i < 200; i++) {
        const u = ((i * 7919 + 17) % 997) / 997;
        const v = ((i * 104729 + 31) % 991) / 991;
        const x = x0 + u * (x1 - x0);
        const z = z0 + v * (z1 - z0);
        expect(Object.is(g.groundAt(x, z), legacyGroundAt(sp, x, z))).toBe(true);
      }
    }
  });

  it('supports grain pit kind and walkable timber rim bumps on hj_granary', () => {
    const m = MAP_BY_ID['hj_granary'];
    mapStage(m);
    const sp = mapShape(m);
    const g = new FloorGrid(sp);
    const gp = sp.pits.find(p => p.kind === 'grain')!;
    expect(gp).toBeDefined();
    const cx = (gp.x0 + gp.x1) * 0.5, cz = (gp.z0 + gp.z1) * 0.5;
    expect(g.at(cx, cz)).toBe(PIT);
    expect(g.pitAt(cx, cz)).toBe('grain');
    // Pit rim bump raises groundAt slightly (~0.21 m) while remaining walkable FLOOR
    expect(g.at(cx, gp.z1 + 0.10)).toBe(FLOOR);
    expect(g.groundAt(cx, gp.z1 + 0.10)).toBeCloseTo(0.21, 2);
    // Floor away from rim stays at y = 0
    expect(g.groundAt(sp.enter[0], sp.enter[1])).toBe(0);
    // setPit('grain') round-trips cleanly
    const rect = { x0: sp.enter[0] - 0.5, x1: sp.enter[0] + 0.5, z0: sp.enter[1] - 0.5, z1: sp.enter[1] + 0.5 };
    g.setPit(rect, 'grain');
    expect(g.pitAt(sp.enter[0], sp.enter[1])).toBe('grain');
  });
});
