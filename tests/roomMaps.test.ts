// 定死的屋子（11-18，asm/roomMaps.ts）的检查，每张图都要满足——
//   图是方的（每行一样宽）、只用图例里的字、出口在外沿上、起点在地上；
//   门全开、机关全解开以后，每一格地、每个出口、每份赏、每个机关都能从起点走到；
//   门关着的时候，起点那一块没有出口（分段的屋子）、每一块都放得下一波敌人（离入口 5 米外至少 40 格地）；
//   人要走的地方至少 3 格宽（1.5 米）；建两次一模一样（掩体、可破坏物、出口）。
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { PLAY, GRID, M } from '../src/present/scenes/props';
import { CELL } from '../src/present/bestiary/kit';
import { TUNE } from '../src/present/act/tune';
import { VoxWorld } from '../src/present/look/voxkit';
import { WorldGrid, voxKey, voxX, voxY, voxZ } from '../src/present/look/worldGrid';
import type { Ctx } from '../src/present/scenes/stage';
import { LUOYANG_LOCALES } from '../src/present/asm/luoyang';
import { NORTH_LOCALES } from '../src/present/asm/north';
import { WULIN_LOCALES } from '../src/present/asm/wulin';
import { weatherAmbient } from '../src/present/asm/sky';
import { FloorGrid, FLOOR, PIT, OUT, LOW_PLAT_H, PLAT_H, type ShapePlan } from '../src/present/asm/roomShape';
import { ROOM_MAPS, MAP_BY_ID, mapShape, mapStage, MAP_CELL, drawnExits, pickMap } from '../src/present/asm/roomMaps';
import { REGIONS } from '../src/present/act/regions';
import { RoomPieces } from '../src/present/act/puzzles';
import { BreakLogic } from '../src/present/act/breakLogic';
import { fxRing, fxEmbers } from '../src/present/fx/fx';
import '../src/present/asm/luoyang/arena_palace';
import { arenaPlan, coverVox } from '../src/present/asm/arena';
import { buildShape } from '../src/present/asm/shapeBuild';
import { floatingCells } from '../src/present/asm/check';
import { LAYOUTS } from '../src/present/asm/layouts';
import { rndOf, stageLayout } from '../src/present/asm/assemble';
import { withExits, exitInfo, type ExitId } from '../src/present/asm/exits';

// Only the audio and globally pooled visual effects require booting the game.
vi.mock('../src/audio/cues', () => ({ cue: vi.fn() }));
vi.mock('../src/present/fx/fx', () => ({ fxSmoke: vi.fn(), fxRing: vi.fn(), fxChips: vi.fn(), fxEmbers: vi.fn(), fxFlare: vi.fn() }));
vi.mock('../src/present/engine/particles', () => ({ PALPHA: { emit: vi.fn() }, TILE: { ring: 3 } }));

const piecesFor = (id: string) => {
  const m = MAP_BY_ID[id]; mapStage(m);
  const sp = mapShape(m);
  return new RoomPieces(new THREE.Group(), sp, new FloorGrid(sp), m.locale.startsWith('ly_') ? 'palace' : 'wattle', m.seed);
};

/** the plan with every door, wall and barricade open and every sunk piece down */
const allOpen = (sp: ShapePlan): ShapePlan => ({ ...sp, pits: sp.pits.filter(p => !sp.fixed!.sunk.some(s => s.x0 <= p.x0 && s.x1 >= p.x1 && s.z0 <= p.z0 && s.z1 >= p.z1)), bridges: [...sp.bridges, ...sp.fixed!.sunk], fixed: { ...sp.fixed!, closed: [] } });
/** the cells reachable from (x, z) over the floor (4-neighbour walk) */
function reach(g: FloorGrid, x: number, z: number) {
  const seen = new Set<number>(), st = [[g.ix(x), g.iz(z)]];
  while (st.length) { const [i, j] = st.pop()!, k = j * g.nx + i; if (seen.has(k) || g.kind(i, j) !== FLOOR) continue; seen.add(k); st.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); }
  return seen;
}
/** cells reachable by walking OR leaping / jump+air-dashing across <= 4.9m (<= 10 subcell) pits/broken bridges */
function jumpReach(g: FloorGrid, x: number, z: number) {
  const seen = new Set<number>(), st = [[g.ix(x), g.iz(z)]];
  while (st.length) {
    const [i, j] = st.pop()!, k = j * g.nx + i;
    if (seen.has(k) || g.kind(i, j) !== FLOOR) continue;
    seen.add(k);
    st.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      for (let s = 2; s <= 10; s++) {
        const ni = i + di * s, nj = j + dj * s, nk = g.kind(ni, nj);
        if (nk === OUT) break;
        if (nk === FLOOR) { st.push([ni, nj]); break; }
      }
    }
  }
  return seen;
}
const cellOf = (g: FloorGrid, x: number, z: number) => g.iz(z) * g.nx + g.ix(x);

describe('drawn rooms', () => {
  it('places every threshing bell below and in front of the crown, clear along the battle-camera ray', () => {
    const room = piecesFor('threshing');
    for (const { g, bell, x, z } of room.bells) {
      g.updateMatrixWorld(true);
      const crown = new THREE.Box3(), v = new THREE.Vector3();
      // Read the upper tree vertices from the built frame, independently of the bell and its cord.
      for (const child of g.children) if (child !== bell && child instanceof THREE.Mesh) {
        const pos = child.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld);
          if (v.y >= 34 * CELL - 1e-5) crown.expandByPoint(v);
        }
      }
      expect(crown.isEmpty()).toBe(false);
      const bounds = new THREE.Box3().setFromObject(bell);
      const center = bounds.getCenter(new THREE.Vector3());
      const eye = new THREE.Vector3(x, TUNE.camH, z + TUNE.camD);
      expect(bounds.min.z).toBeGreaterThan(crown.max.z);
      expect(bounds.max.y).toBeLessThan(crown.min.y);
      expect(new THREE.Ray(eye, center.clone().sub(eye).normalize()).intersectsBox(crown)).toBe(false);
    }
    room.dispose();
  });

  it('fills at least 60% of each individual Luoyang # cell with above-foundation dressing', () => {
    for (const m of ROOM_MAPS.filter(m => m.locale.startsWith('ly_'))) {
      mapStage(m);
      const sp = mapShape(m), w = new VoxWorld(CELL, true);
      const locale = LUOYANG_LOCALES.find(l => l.id === m.locale)!;
      sp.solid.forEach((rect, i) => {
        const salt = 700 + i;
        locale.infill!({ w } as Ctx, { rect, shape: sp, layout: LAYOUTS.axis,
          back: rect.z0 > sp.box.z0 + 0.1, front: rect.z1 < sp.box.z1 - 0.1,
          p: { x: (rect.x0 + rect.x1) / 2, z: (rect.z0 + rect.z1) / 2, s: 0,
            seed: m.seed * 97 + salt, rnd: rndOf(m.seed, 1000 + salt),
            season: 'autumn', time: m.time!, weather: m.weather!, lamp: 1 } });
      });
      const n = M(MAP_CELL);
      m.rows.forEach((row, j) => [...row].forEach((ch, i) => {
        if (ch !== '#') return;
        const x = M(sp.box.x0) + i * n, z = M(sp.box.z0) + j * n;
        let covered = 0;
        for (let dx = 0; dx < n; dx++) for (let dz = 0; dz < n; dz++) {
          if (w.has(x + dx, 5, z + dz)) covered++;
        }
        expect(covered / (n * n), `${m.id} # (${i + 1},${j + 1})`).toBeGreaterThanOrEqual(0.6);
      }));
    }
  });
  for (const m of ROOM_MAPS) {
    it(`${m.name} (${m.id}): the map is sound`, () => {
      const W = m.rows[0].length;
      for (const r of m.rows) expect(r.length).toBe(W);
      for (const r of m.rows) for (const ch of r) expect('#.~=-wDG?XSEBCo0jt!brRWP$^/+:am,uHL').toContain(ch);
      expect(m.rows.join('').split('S').length - 1).toBe(1);
      mapStage(m);
      expect(PLAY.x1 - PLAY.x0).toBeCloseTo(W * MAP_CELL, 2); expect(PLAY.z1 - PLAY.z0).toBeCloseTo(m.rows.length * MAP_CELL, 2);
      const sp = mapShape(m);
      expect(sp.fixed!.exits.length).toBeGreaterThanOrEqual(m.kind === 'fight' ? 2 : 1);
      if (m.rows.join('').includes('b')) expect(sp.fixed!.marks.filter(q => q.kind === 'bell').length).toBe(3);
      if (sp.fixed!.sunk.some(s => s.kind === 'drop')) expect(sp.fixed!.marks.some(q => q.kind === 'rope')).toBe(true);
    });

    it(`${m.name}: everything is reachable once open, the zones hold a wave`, () => {
      mapStage(m);
      const sp = mapShape(m), fx = sp.fixed!, open = new FloorGrid(allOpen(sp));
      const walkFrom = reach(open, sp.enter[0], sp.enter[1]);
      const jumpFrom = jumpReach(open, sp.enter[0], sp.enter[1]);
      // every floor cell (including stepping-stone piers & jumpable canal banks) is reachable by walk + jump
      let lost = 0; for (let k = 0; k < open.c.length; k++) if (open.c[k] === FLOOR && !jumpFrom.has(k)) lost++;
      expect(lost).toBe(0);
      // main exits are reachable on foot (or via Jump+Air-Dash on intentional brokenBridge maps); rewards & marks reachable by walk/jump
      const exitReach = m.brokenBridge ? jumpFrom : walkFrom;
      for (const e of fx.exits) { const x = e.side === 'back' ? e.x : e.x + (e.side === 'left' ? 0.5 : -0.5), z = e.side === 'back' ? e.z + 0.5 : e.z; expect(exitReach.has(cellOf(open, x, z)), `exit ${e.side} ${e.x},${e.z}`).toBe(true); }
      for (const q of fx.marks) {
        if (q.kind === 'pier_rope') {
          // Pier rope posts ('R') intentionally sit in a pit cell (unwalkable) and must be reachable within 10m dart range from floor
          expect(open.at(q.x, q.z), `pier_rope ${q.x},${q.z} must be PIT`).toBe(PIT);
          let inDartRange = false;
          for (const k of jumpFrom) {
            const i = k % open.nx, j = (k - i) / open.nx;
            if (Math.hypot(open.cx(i) - q.x, open.cz(j) - q.z) <= 10.0) { inDartRange = true; break; }
          }
          expect(inDartRange, `pier_rope ${q.x},${q.z} reachable by dart`).toBe(true);
          continue;
        }
        const ok = [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].some(([dx, dz]) => jumpFrom.has(cellOf(open, q.x + dx, q.z + dz)));
        expect(ok, `${q.kind} ${q.x},${q.z}`).toBe(true);
      }
      // shut: S's piece has no exit when there are stages; each stage's piece has room for a wave
      const shut = new FloorGrid(sp), zs = shut.zones(), z0 = shut.zoneAt(sp.enter[0], sp.enter[1]);
      expect(z0).toBeGreaterThanOrEqual(0);
      if (fx.stages > 1) for (const e of fx.exits) { const x = e.side === 'back' ? e.x : e.x + (e.side === 'left' ? 0.5 : -0.5), z = e.side === 'back' ? e.z + 0.5 : e.z; expect(shut.zoneAt(x, z)).not.toBe(z0); }
      const room = new Map<number, number>();
      for (let k = 0; k < zs.length; k++) if (zs[k] >= 0) { const i = k % shut.nx, j = (k - i) / shut.nx; if (Math.hypot(shut.cx(i) - sp.enter[0], shut.cz(j) - sp.enter[1]) > 5 || zs[k] !== z0) room.set(zs[k], (room.get(zs[k]) ?? 0) + 1); }
      expect(room.get(z0) ?? 0).toBeGreaterThanOrEqual(40);
      if (fx.stages > 1) {
        const pieces = piecesFor(m.id), seen = [z0];
        while (seen.length < fx.stages) {
          const next = pieces.doorsOf(seen[seen.length - 1]).map(p => p.sides.find(z => !seen.includes(z))).find(z => z != null);
          expect(next).toBeDefined(); expect(room.get(next!) ?? 0).toBeGreaterThanOrEqual(40);
          seen.push(next!);
        }
        pieces.dispose();
      }
    });

    it(`${m.name}: the ways a body passes are at least 3 cells wide`, () => {
      mapStage(m);
      const sp = mapShape(m), g = new FloorGrid(allOpen(sp));
      const inStone = (x: number, z: number) => !!sp.stones?.some(q => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
      // every non-stepping-stone floor cell sits in some 3 × 3 block of floor (no 1- or 2-cell slivers)
      const thin: string[] = [];
      for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
        if (g.kind(i, j) !== FLOOR || inStone(g.cx(i), g.cz(j))) continue;
        let ok = false;
        for (let a = -2; a <= 0 && !ok; a++) for (let b = -2; b <= 0 && !ok; b++) { let all = true; for (let u = 0; u < 3 && all; u++) for (let v = 0; v < 3 && all; v++) if (g.kind(i + a + u, j + b + v) !== FLOOR) all = false; ok = all; }
        if (!ok) thin.push(`${i},${j}`);
      }
      expect(thin).toEqual([]);
    });

    it(`${m.name}: built twice, the same room; the exits sit on the floor's edge`, () => {
      const ids: ExitId[][] = [['left', 'right'], ['back']];
      for (const ex of ids) {
        const mk = () => { mapStage(m); const sp = mapShape(m), layout = withExits(stageLayout(LAYOUTS.axis), ex, sp.fixed); return { sp, layout, plan: arenaPlan(layout, ex, m.seed, m.locale, m.kind, sp) }; };
        const a = mk(), b = mk();
        expect(JSON.stringify(a.plan.covers)).toBe(JSON.stringify(b.plan.covers));
        expect(JSON.stringify(a.plan.props)).toBe(JSON.stringify(b.plan.props));
        expect(JSON.stringify(a.plan.gates)).toBe(JSON.stringify(b.plan.gates));
        // the open gates are this room's exits, the rest shut; each exit's road starts at the floor's edge
        const g = new FloorGrid(allOpen(a.sp));
        for (const id of ex) {
          const e = a.layout.drawn?.[id]; expect(e, id).toBeTruthy();
          const info = exitInfo(a.layout, id), mouth = info.walk[0];
          expect(g.at(mouth[0], mouth[1]), `${id} mouth`).toBe(FLOOR);
          expect(a.plan.gates.some(q => q.open && q.id === id)).toBe(true);
        }
        expect(a.plan.gates.filter(q => q.open).length).toBe(Math.min(ex.length, a.sp.fixed!.exits.length));
        expect(a.plan.gates.length).toBe(a.sp.fixed!.exits.length);
        // cover and breakables on the floor, never in the water
        for (const c of a.plan.covers) expect(g.at(c.x, c.z)).toBe(FLOOR);
        for (const p of a.plan.props) expect(g.at(p.x, p.z), `${p.kind} ${p.x},${p.z}`).toBe(FLOOR);
        if (m.kind === 'boss') expect(g.clear(...a.sp.fixed!.boss!, 0.9)).toBe(true);
        if (m.kind === 'calm') {
          const [cx, cz] = a.sp.fixed!.stations!;
          for (const dx of [-3.2, 0, 3.2]) {
            for (const dz of [-2.6, -1.4, -0.4]) expect(g.clear(cx + dx, cz + dz, 0.8)).toBe(true);
          }
          for (const p of a.plan.props) expect(p.x < cx - 4.5 || p.x > cx + 5.7 || p.z < cz - 3.5 || p.z > cz + 1.1).toBe(true);
        }
      }
    });
  }

  it('exhausts the regional fight deck every cycle, including around calm visits', () => {
    for (const r of REGIONS.slice(0, 2)) {
      const used: string[] = [], all = ROOM_MAPS.filter(m => m.kind === 'fight' && !m.prologueOnly && r.locales.includes(m.locale)).map(m => m.id).sort();
      let previous = '';
      for (let cycle = 0; cycle < 3; cycle++) {
        const draws: string[] = [];
        for (let i = 0; i < all.length; i++) {
          const m = pickMap(r, 'fight', used, i + cycle)!;
          expect(m.id).not.toBe(previous); draws.push(m.id); previous = m.id;
          used.push(m.id, pickMap(r, 'calm', used, 0)!.id);
        }
        expect(draws.sort()).toEqual(all);
      }
    }
    expect(pickMap(REGIONS[0], 'calm', [], 1)?.id).toBe('yard_1');
    expect(pickMap(REGIONS[1], 'calm', [], 1)?.id).toBe('yard_2');
    expect(pickMap(REGIONS[1], 'boss', [], 1)?.id).toBe('mint');
    expect(pickMap(REGIONS[0], 'boss', [], 1)?.id).toBe('hj_boss_temple');
    expect(pickMap(REGIONS[2], 'boss', [], 1)?.id).toBe('baimen');
    expect(pickMap(REGIONS[2], 'calm', [], 1)?.id).toBe('yard_3');
    expect(pickMap(REGIONS[3], 'fight', [], 1)).not.toBeNull();
    expect(pickMap(REGIONS[3], 'boss', [], 1)?.id).toBe('wl_flagship');
    expect(pickMap(REGIONS[3], 'calm', [], 1)?.id).toBe('yard_4');
    expect(pickMap(REGIONS[4], 'fight', [], 1)).not.toBeNull();
    expect(pickMap(REGIONS[4], 'boss', [], 1)?.id).toBe('cx_hall');
    expect(pickMap(REGIONS[4], 'calm', [], 1)?.id).toBe('yard_5');
  });
  it('requires aerial plunge slam (or fallen pillar) on ALL linked twin plates, then latches gate permanently open so secret rooms never trap the player', () => {
    const p = piecesFor('palace_road');
    const highPlate = p.plates.find(q => q.baseY > 0.5)!;
    const lowPlate = p.plates.find(q => q.baseY <= 0.5)!;
    expect(highPlate).toBeDefined();
    expect(lowPlate).toBeDefined();
    const g = lowPlate.gate;
    expect(highPlate.gate).toBe(g);
    const hero = new THREE.Vector3(lowPlate.x, 0, lowPlate.z), foe = { pos: new THREE.Vector3(highPlate.x + 5, 0, highPlate.z), r: 0.6 };
    const mid = g.g.position, atGate = () => p.grid.at(mid.x, mid.z);
    expect(atGate()).toBe(OUT);

    // Plain walking on a Heavy Slam Plate must NOT depress it or open the gate!
    p.update(0.1, hero, false, { foes: [foe], heroHeight: 0 });
    expect(lowPlate.down).toBe(false);
    expect(atGate()).toBe(OUT);

    // Slamming ONLY one of the two linked plates must NOT open the gate!
    expect(p.hitSlam(lowPlate.x, lowPlate.z, 2.0, 0)).toBe(1);
    p.update(0.1, hero, false, { foes: [foe], heroHeight: 0 });
    expect(atGate()).toBe(OUT);

    // If the player takes > 6.6s before slamming the second plate, the first plate's grace expires and gate stays shut
    hero.set(lowPlate.x + 3, 0, lowPlate.z);
    p.update(6.8, hero, false, { foes: [foe], heroHeight: 0 });
    expect(p.hitSlam(highPlate.x, highPlate.z, 2.0, PLAT_H)).toBe(1);
    p.update(0.1, hero, false, { foes: [foe], heroHeight: 0 });
    expect(atGate()).toBe(OUT);

    // Pin the lower plate with a fallen pillar + aerial plunge slam on the elevated plate -> gate opens AND latches permanently!
    const pillars: Array<[number, number, number, number]> = [[lowPlate.x, lowPlate.z + 2.5, lowPlate.x, lowPlate.z - 1.2]];
    hero.set(highPlate.x, PLAT_H, highPlate.z);
    p.hitSlam(highPlate.x, highPlate.z, 2.0, PLAT_H);
    p.update(0.1, hero, false, { foes: [foe], heroHeight: 0, pillars });
    expect(atGate()).toBe(FLOOR);

    // Hero enters deep inside the secret room and all plates are vacated for 10+ seconds -> gate MUST remain permanently open (zero soft-lock)!
    const rw = p.rewards[0];
    hero.set(rw ? rw.x : mid.x + 2.0, 0, rw ? rw.z : mid.z);
    p.update(10.0, hero, false, { foes: [foe], heroHeight: 0, pillars: [] });
    expect(atGate()).toBe(FLOOR);
    expect(g.open || g.t >= 0).toBe(true);
    p.dispose();
  });
  it('needs three blows within six seconds, then drains the causeway in 1.5 seconds', () => {
    const p = piecesFor('fallen_hall'), [wheel] = p.wheels, hero = new THREE.Vector3(wheel.x - 1, 0, wheel.z);
    const hit = () => p.strike({ k: 'arc', x: hero.x, z: hero.z, yaw: Math.PI / 2, range: 1.2, half: 0.5 });
    hit(); p.update(6.1, hero, true);
    for (let i = 0; i < 2; i++) { hit(); p.update(0.3, hero, true); }
    expect(wheel.drain).toBe(-1); hit(); p.update(1.49, hero, true);
    for (const { water } of wheel.paths) {
      expect(p.grid.at(water.position.x, water.position.z)).toBe(PIT);
      expect(water.position.y).toBeLessThan(-0.2); expect(water.material.opacity).toBeLessThan(0.9);
    }
    p.update(0.011, hero, true);
    for (const { water, rect } of wheel.paths) {
      expect(water.visible).toBe(false);
      for (let x = rect.x0 + 0.245; x < rect.x1; x += 0.49) for (let z = rect.z0 + 0.245; z < rect.z1; z += 0.49) expect(p.grid.at(x, z)).toBe(FLOOR);
    }
    p.dispose();
  });
  it('keeps both stone bridges walkable over the molten pit', () => {
    const m = MAP_BY_ID.mint; mapStage(m);
    const sp = mapShape(m), grid = new FloorGrid(sp), pit = sp.pits[0];
    expect(sp.bridges).toHaveLength(2);
    expect(grid.pitAt(pit.x0 + 0.8, pit.z0 + 0.8)).toBe('molten');
    for (const b of sp.bridges) expect(grid.clear((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 0.7)).toBe(true);
  });
  it('animates the copper seams out of phase and bursts bubbles between the bridges', () => {
    const room = piecesFor('mint'), hero = new THREE.Vector3(room.sp.enter[0], 0, room.sp.enter[1]);
    const surface = room.root.getObjectByName('moltenSurface') as THREE.Mesh;
    const colors = surface.geometry.getAttribute('color'), sample = () => Array.from(colors.array);
    vi.mocked(fxRing).mockClear(); vi.mocked(fxEmbers).mockClear();
    room.update(0.1, hero, false);
    const before = sample();
    room.update(0.625, hero, false);
    const changes = sample().map((n, i) => n - before[i]);
    expect(Math.min(...changes)).toBeLessThan(-0.05);
    expect(Math.max(...changes)).toBeGreaterThan(0.05);
    let since = 0.725, bursts = 0;
    for (let i = 0; i < 360; i++) {
      room.update(0.05, hero, false);
      since += 0.05;
      if (vi.mocked(fxRing).mock.calls.length === bursts) continue;
      const [at] = vi.mocked(fxRing).mock.calls[bursts++];
      expect(room.grid.pitAt(at.x, at.z)).toBe('molten');
      expect(at.y).toBeCloseTo(-0.58);
      expect(since).toBeGreaterThanOrEqual(1);
      expect(since).toBeLessThan(2.06);
      since = 0;
    }
    expect(bursts).toBeGreaterThanOrEqual(8);
    expect(fxEmbers).toHaveBeenCalledTimes(bursts);
    room.dispose();
  });
  it('fits the sideways camel inside its solid and leaves a three-cell lane around it', () => {
    const m = MAP_BY_ID.bronze_street; mapStage(m);
    const sp = mapShape(m), grid = new FloorGrid(sp);
    const layout = withExits(stageLayout(LAYOUTS.axis), ['back'], sp.fixed);
    const [cover] = arenaPlan(layout, ['back'], m.seed, m.locale, 'fight', sp).covers;
    expect(cover.kind).toBe('streetCamel');
    const bounds = new THREE.Box3();
    coverVox({ box(x0, y0, z0, x1, y1, z1) {
      bounds.expandByPoint(new THREE.Vector3(x0, y0, z0).multiplyScalar(CELL));
      bounds.expandByPoint(new THREE.Vector3(x1 + 1, y1 + 1, z1 + 1).multiplyScalar(CELL));
    } }, cover.kind, cover.rot);
    expect(bounds.max.x - bounds.min.x).toBeGreaterThanOrEqual(3.5);
    expect(bounds.max.y).toBeCloseTo(1.6, 1);
    expect(Math.max(-bounds.min.x, bounds.max.x)).toBeLessThanOrEqual(cover.hx + 1e-6);
    expect(Math.max(-bounds.min.z, bounds.max.z)).toBeLessThanOrEqual(cover.hz + 1e-6);
    for (let j = 0; j < grid.nz; j++) for (let i = 0; i < grid.nx; i++) {
      if (Math.abs(grid.cx(i) - cover.x) < cover.hx + 3 * GRID && Math.abs(grid.cz(j) - cover.z) < cover.hz + 3 * GRID)
        expect(grid.kind(i, j)).toBe(FLOOR);
    }
  });
  for (const id of ['threshing', 'fallen_hall', 'bronze_street']) {
    it(`${id}: the optional prize is sealed, its real input opens the way, and it pays once`, () => {
      const p = piecesFor(id), [sx, sz] = p.sp.enter, hero = new THREE.Vector3(sx, 0, sz), [prize] = p.rewards;
      const reachable = () => p.grid.reach(sx, sz).has(cellOf(p.grid, prize.x, prize.z));
      expect(reachable()).toBe(false);
      if (id === 'threshing') {
        p.update(1, hero, true); p.update(3.2, hero, true);
        const orderedBells = ((p as unknown as { order: number[] }).order).map(idx => p.bells[idx]);
        for (const b of orderedBells) {
          p.strike({ k: 'arc', x: b.x, z: b.z + 1, yaw: Math.PI, range: 1.4, half: 0.5 });
        }
      } else if (id === 'fallen_hall') {
        expect(p.isRewardHidden(prize)).toBe(true);
        expect(prize.beam.visible).toBe(false);
        expect(prize.xrayBeam.visible).toBe(false);
        const wall = p.pieces.find(q => q.kind === 'hollow')!;
        for (let i = 0; i < 3; i++) p.strike({ k: 'arc', x: wall.g.position.x, z: wall.rect.z1 + 0.6, yaw: Math.PI, range: 1.4, half: 0.5 });
      } else {
        const jarSpec = p.sp.fixed!.props.find(q => q.kind === 'oil')!;
        const barr = p.pieces.find(q => q.kind === 'barricade')!;
        expect(p.grid.zoneAt(jarSpec.x, jarSpec.z)).toBe(p.grid.zoneAt(sx, sz));
        // Jar sits > 4.5m back from barricade: bowling-kick it westward across the avenue into X!
        expect(Math.hypot(jarSpec.x - barr.g.position.x, jarSpec.z - barr.g.position.z)).toBeGreaterThan(4.5);
        const logic = new BreakLogic();
        const oil = logic.add('oil', jarSpec.x, jarSpec.z);
        logic.hit(oil, { src: 'hero', heavy: true, slide: true, dir: [-1, 0] });
        for (let step = 0; step < 25; step++) {
          const res = logic.update(0.04, [], (nx, nz) => p.grid.at(nx, nz) === OUT);
          for (const ev of res.events) if (ev.k === 'boom') p.boom(ev.x, ev.z, ev.r);
        }
      }
      p.update(1.21, hero, true); expect(reachable()).toBe(true);
      expect(prize.beam.visible).toBe(true);
      hero.set(prize.x, 0, prize.z);
      expect(p.update(0.1, hero, true).filter(e => e.k === 'reward')).toHaveLength(1);
      expect(p.update(0.1, hero, true)).toEqual([]);
      p.dispose();
    });
  }
  it('two exits: the pair farthest apart, left one first', () => {
    const m = ROOM_MAPS.find(q => q.id === 'crossroads')!; mapStage(m); const fx = mapShape(m).fixed!;
    const d = drawnExits(fx, ['left', 'right']);
    expect(d.left!.side).toBe('left'); expect(d.right!.side).toBe('right');
    expect(drawnExits(fx, ['back']).back!.side).toBe('back');
  });
  it('provides at least 8 distinct fight rooms per region and upgrades micro-puzzle feedback', () => {
    for (const r of REGIONS) {
      const fights = ROOM_MAPS.filter(m => m.kind === 'fight' && r.locales.includes(m.locale));
      expect(fights.length, r.id).toBeGreaterThanOrEqual(8);
    }
    // Verify cx_garden sluice wheel 3-pip gauge & center lotus reward reachability
    const g = piecesFor('cx_garden'), [sx, sz] = g.sp.enter, hero = new THREE.Vector3(sx, 0, sz);
    const [wheel] = g.wheels, [prize] = g.rewards;
    expect(wheel.pips).toHaveLength(3);
    expect(g.grid.reach(sx, sz).has(cellOf(g.grid, prize.x, prize.z))).toBe(false);
    hero.set(wheel.x - 0.8, 0, wheel.z);
    for (let i = 0; i < 3; i++) {
      g.strike({ k: 'arc', x: hero.x, z: hero.z, yaw: Math.PI / 2, range: 1.4, half: 0.6 });
      g.update(0.2, hero, true);
    }
    g.update(1.6, hero, true);
    expect(g.grid.reach(sx, sz).has(cellOf(g.grid, prize.x, prize.z))).toBe(true);
    expect(prize.beam.visible).toBe(true);
    expect(prize.gem.visible).toBe(true);
    g.dispose();
    // Verify per-visit random treasure roll varies spawn presence, couples puzzle mechanisms to rewards, and rolls both gold and mythic tiers
    const m = MAP_BY_ID.crossroads; mapStage(m);
    const sp = mapShape(m);
    let empties = 0, golds = 0, mythics = 0, zeroRew = 0;
    for (let roll = 1; roll <= 40; roll++) {
      const rp = new RoomPieces(new THREE.Group(), sp, new FloorGrid(sp), 'wattle', m.seed, false, roll * 7919);
      if (rp.rewards.length < 2) empties++;
      // Whenever a secret alcove has no reward, its puzzle mechanisms must NOT spawn!
      const puzBarriers = rp.pieces.filter(p => p.kind !== 'door').length;
      expect(puzBarriers).toBe(rp.rewards.length);
      if (rp.rewards.length === 0) {
        zeroRew++;
        expect(rp.plates.length).toBe(0);
        expect(rp.bells.length).toBe(0);
      }
      for (const r of rp.rewards) {
        const hidden = rp.isRewardHidden(r);
        expect(r.beam.visible && r.xrayBeam.visible && r.gem.visible).toBe(!hidden);
        if (r.tier === 'mythic') mythics++; else golds++;
      }
      rp.dispose();
    }
    expect(empties).toBeGreaterThan(0);
    expect(zeroRew).toBeGreaterThan(0);
    expect(golds).toBeGreaterThan(0);
    expect(mythics).toBeGreaterThan(0);
  });

  it('places drawbridge rope posts on far islands requiring ranged dart cut, and eliminates redundant bypass bridges', () => {
    for (const id of ['islands', 'ly_bridge', 'xp_dockyard', 'wl_chains', 'wl_ring', 'cx_pavilion']) {
      const p = piecesFor(id), [sx, sz] = p.sp.enter, hero = new THREE.Vector3(sx, 0, sz);
      const [drop] = p.drops;
      const prize = p.rewards.slice().sort((a, b) => Math.hypot(a.x - drop.post[0], a.z - drop.post[1]) - Math.hypot(b.x - drop.post[0], b.z - drop.post[1]))[0];
      expect(drop, `${id} dropBridge`).toBeDefined();
      // Rope post MUST NOT be walkable from S before the drawbridge drops!
      const initialWalk = p.grid.reach(sx, sz);
      expect(initialWalk.has(cellOf(p.grid, drop.post[0], drop.post[1])), `${id} rope post must sit on far bank`).toBe(false);
      expect(initialWalk.has(cellOf(p.grid, prize.x, prize.z)), `${id} island prize sealed`).toBe(false);

      // Firing a dart across the canal slices the far-shore rope post and drops the drawbridge!
      const shotA = new THREE.Vector3(drop.post[0] - 4, drop.postY + 0.9, drop.post[1] - 4);
      const shotB = new THREE.Vector3(drop.post[0] + 1, drop.postY + 0.9, drop.post[1] + 1);
      expect(p.hitByDart(shotA, shotB)).toBe(true);
      p.update(0.55, hero, true);
      expect(p.grid.reach(sx, sz).has(cellOf(p.grid, prize.x, prize.z)), `${id} bridge walkable after dart cut`).toBe(true);
      p.dispose();
    }

    // hj_mill: dry canal ('u') connects both banks initially, culvert bridge ('H') is always walkable floor, and no '$' reward boxes exist
    const mill = piecesFor('hj_mill'), [msx, msz] = mill.sp.enter;
    const fx = mill.sp.fixed!;
    expect(fx.canals?.length ?? 0).toBeGreaterThan(0);
    expect(fx.culverts?.length ?? 0).toBeGreaterThan(0);
    expect(fx.marks.filter(m => m.kind === 'reward')).toHaveLength(0);
    expect(mill.drops).toHaveLength(0);
    const reachDry = mill.grid.reach(msx, msz);
    // Both west and east banks (including wheel & all exits) are connected when canal is dry
    const wheelMark = fx.marks.find(m => m.kind === 'wheel')!;
    expect(reachDry.has(cellOf(mill.grid, wheelMark.x, wheelMark.z))).toBe(true);
    for (const culv of fx.culverts!) {
      expect(mill.grid.at((culv.x0 + culv.x1) * 0.5, (culv.z0 + culv.z1) * 0.5)).toBe(FLOOR);
    }
    // Even if all canal rects flood into water pits, culvert bridge keeps both banks connected
    for (const cRect of fx.canals!) mill.grid.setPit(cRect, 'water');
    for (const culv of fx.culverts!) {
      expect(mill.grid.at((culv.x0 + culv.x1) * 0.5, (culv.z0 + culv.z1) * 0.5)).toBe(FLOOR);
    }
    expect(mill.grid.reach(msx, msz).has(cellOf(mill.grid, wheelMark.x, wheelMark.z))).toBe(true);
    mill.dispose();
  });

  it('keeps all boss arenas pure flat, trims Z-axis terraces to <=25% compact edge shelves, and preserves voxel integrity', () => {
    const fights = ROOM_MAPS.filter(m => m.kind === 'fight');
    const bosses = ROOM_MAPS.filter(m => m.kind === 'boss');
    const widths = fights.map(m => m.rows[0].length);
    const heights = fights.map(m => m.rows.length);
    // Size diversity: must span compact S-tier (<=15) through expansive W/L/XL (>=22) while staying safely within voxel key bounds (<=24)
    expect(Math.min(...widths)).toBeLessThanOrEqual(15);
    expect(Math.max(...widths)).toBeGreaterThanOrEqual(22);
    expect(Math.max(...widths)).toBeLessThanOrEqual(24);
    expect(Math.min(...heights)).toBeLessThanOrEqual(14);
    expect(Math.max(...heights)).toBeGreaterThanOrEqual(22);
    expect(Math.max(...heights)).toBeLessThanOrEqual(23);

    // act-202: ALL boss arenas must be 100% flat (0 elevated platforms) so boss fights stay crisp and unobstructed
    for (const m of bosses) {
      mapStage(m);
      const sp = mapShape(m);
      const g = new FloorGrid(sp);
      expect(sp.platforms?.length ?? 0, `${m.id} boss must have 0 platforms`).toBe(0);
      if (sp.fixed?.boss) {
        const [bx, bz] = sp.fixed.boss;
        expect(g.groundAt(bx, bz), `${m.id} boss ground flat`).toBe(0);
      }
    }

    // act-202: Restrained Z-axis across fight rooms (~20% compact single-tier edge terraces, >=75% pure flat, 0 multi-tier slabs, <=8 platform cells per room)
    let flat = 0, singleTier = 0, multiTier = 0;
    for (const m of fights) {
      mapStage(m);
      const sp = mapShape(m);
      const hasLow = !!sp.platforms?.some(p => (p.h ?? PLAT_H) <= LOW_PLAT_H + 0.05);
      const hasHigh = !!sp.platforms?.some(p => (p.h ?? PLAT_H) > LOW_PLAT_H + 0.05);
      const platCells = m.rows.reduce((s, r) => s + [...r].filter(ch => ch === '+' || ch === '^').length, 0);
      expect(platCells, `${m.id} compact terrace cap`).toBeLessThanOrEqual(8);
      if (!hasLow && !hasHigh) flat++;
      else if (hasLow && hasHigh) multiTier++;
      else singleTier++;
    }
    expect(flat).toBeGreaterThanOrEqual(Math.ceil(fights.length * 0.75));
    expect(singleTier).toBeGreaterThanOrEqual(8);
    expect(singleTier).toBeLessThanOrEqual(14);
    expect(multiTier).toBe(0);

    // Voxel integrity & coordinate-bounds audit across all 5 regional styles, all bosses, and largest W/L/XL maps
    for (const id of ['hj_market', 'courtyards', 'fallen_hall', 'palace_road', 'mint', 'baimen', 'xp_bellwall', 'wl_chains', 'wl_flagship', 'cx_vault_wing', 'cx_lotus', 'cx_hall', 'nr2_alchemy_terrace', 'nr4_hangu_wall']) {
      const m = MAP_BY_ID[id]; mapStage(m);
      const sp = mapShape(m);
      const layout = withExits(stageLayout(LAYOUTS.axis), ['back'], sp.fixed);
      const plan = arenaPlan(layout, ['back'], m.seed, m.locale, m.kind, sp);
      const w = new VoxWorld(CELL, true);
      // Seed floor slab under PLAY so floatingCells checks every platform, stair, piling & wall voxel against ground
      w.box(M(PLAY.x0) - 8, -1, M(PLAY.z0) - 8, M(PLAY.x1) + 8, -1, M(PLAY.z1) + 8, 0x555555);
      const noopCtx = { w, cut: new VoxWorld(CELL, true), add() {}, ambient() {}, earthHole() {}, light() {}, flame() {}, water() {} } as unknown as Ctx;
      buildShape(noopCtx, sp, plan, m.seed);
      const fl = floatingCells(w.cells);
      expect(fl.count, `${id} floating cells: ${JSON.stringify(fl.sample)}`).toBe(0);
      // Verify PLAY & AREA stay safely within 12-bit VoxWorld [-2048, 2047] key bounds
      expect(Math.abs(M(PLAY.x0))).toBeLessThan(1600);
      expect(Math.abs(M(PLAY.x1))).toBeLessThan(1600);
      expect(Math.abs(M(PLAY.z0))).toBeLessThan(1600);
      expect(Math.abs(M(PLAY.z1))).toBeLessThan(1600);
    }
  });

  it('enforces scene quality invariants: 12-bit voxel keys, sealed puzzles, no snow over poison/Go board/Wulin, and no Japanese red maples on Chinese locales', () => {
    // 1) 12-bit voxel key round-trip across [-1800, 1800] (eliminating wraparound on W/L/XL maps)
    const wg = new WorldGrid();
    for (const [x, y, z] of [[-1800, -14, -1800], [-620, 42, -740], [0, 0, 0], [1750, 90, 1600]] as const) {
      const k = voxKey(x, y, z);
      expect([voxX(k), voxY(k), voxZ(k)]).toEqual([x, y, z]);
      wg.set(k, { c: 0xabcdef, g: 0 });
      expect(wg.get(k)?.c).toBe(0xabcdef);
    }

    // 2) Previously bypassed secret-reward puzzles genuinely seal their treasure '$' until solved (hj_alley overhauled to ambush walls without '$' alcove)
    for (const id of ['xp_rampart', 'xp_barbican', 'wl_drydock', 'nr2_alchemy_terrace']) {
      const p = piecesFor(id), [sx, sz] = p.sp.enter;
      expect(p.rewards.length, `${id} has reward`).toBeGreaterThan(0);
      const walk = p.grid.reach(sx, sz);
      for (const rw of p.rewards) {
        expect(walk.has(cellOf(p.grid, rw.x, rw.z)), `${id} reward must be sealed before solving puzzle`).toBe(false);
      }
      p.dispose();
    }

    // 3) Winter snow must never bury poison mire, Go board, or Wulin river
    for (const id of ['nr2_mire', 'nr2_kiln', 'nr4_board']) {
      const loc = NORTH_LOCALES.find(l => l.id === id)!;
      expect(loc.noSnow, `${id} must set noSnow`).toBe(true);
    }
    for (const loc of WULIN_LOCALES) {
      expect(loc.noSnow, `${loc.id} must set noSnow`).toBe(true);
      expect(loc.seasons, `${loc.id} must be winter`).toContain('winter');
    }

    // 4) Chinese locales (including nr1..nr4 & hs_) must never emit Japanese red maple leaves (0xd8482a)
    const cnAutumn = weatherAmbient('clear', 'autumn', 'dusk', true);
    expect(cnAutumn.some(a => a.kind === 'leaves' && a.color === 0xd8482a)).toBe(false);
  });

  it('handles trench-center pier rope post (R): pit cell not floor, 2 cuttable posts on bridge, cutting either drops bridge; maps without R keep 1 post', () => {
    // 1) hj_ridge has 'R' -> PIT cell (not FLOOR, not stepping stone), bridge has 2 posts (r + R)
    const p1 = piecesFor('hj_ridge');
    const pierMarks = p1.sp.fixed!.marks.filter(m => m.kind === 'pier_rope');
    expect(pierMarks).toHaveLength(1);
    const pr = pierMarks[0];
    expect(p1.grid.at(pr.x, pr.z)).toBe(PIT);
    expect(p1.grid.pitAt(pr.x, pr.z)).toBe('ditch');
    expect(p1.sp.stones?.some(s => pr.x >= s.x0 && pr.x <= s.x1 && pr.z >= s.z0 && pr.z <= s.z1)).toBe(false);
    expect(p1.drops).toHaveLength(1);
    expect(p1.drops[0].posts).toHaveLength(2);
    expect(p1.drops[0].posts[0].pier).toBeFalsy();
    expect(p1.drops[0].posts[1].pier).toBe(true);
    // raisedDrops() still reports only primary north-bank post 'r' for enemies
    const raised = p1.raisedDrops();
    expect(raised).toHaveLength(1);
    expect(raised[0].post).toEqual(p1.drops[0].posts[0].pos);
    // Cutting the pier post 'R' by dart drops the bridge and hides both ropes
    const [sx, sz] = p1.sp.enter;
    const hero = new THREE.Vector3(sx, 0, sz);
    const pPost = p1.drops[0].posts[1];
    expect(p1.hitByDart(new THREE.Vector3(pPost.pos[0], pPost.y + 1.0, pPost.pos[1] + 5), new THREE.Vector3(pPost.pos[0], pPost.y + 1.0, pPost.pos[1] - 0.5))).toBe(true);
    expect(p1.drops[0].posts.every(q => !q.rope.visible)).toBe(true);
    p1.update(0.7, hero, true);
    expect(p1.drops[0].down).toBe(true);
    expect(p1.grid.at((p1.drops[0].rect.x0 + p1.drops[0].rect.x1) / 2, (p1.drops[0].rect.z0 + p1.drops[0].rect.z1) / 2)).toBe(FLOOR);
    p1.dispose();

    // 2) Cutting the north-bank primary post 'r' by melee strike ALSO drops the bridge and hides both ropes
    const p2 = piecesFor('hj_ridge');
    const rPost = p2.drops[0].posts[0];
    p2.strike({ k: 'circle', x: rPost.pos[0], z: rPost.pos[1], r: 1.0 });
    expect(p2.drops[0].posts.every(q => !q.rope.visible)).toBe(true);
    p2.update(0.7, hero, true);
    expect(p2.drops[0].down).toBe(true);
    p2.dispose();

    // 3) Maps without 'R' still have exactly 1 post per drawbridge
    for (const id of ['islands', 'nr4_hangu_wall']) {
      const po = piecesFor(id);
      expect(po.drops.length).toBeGreaterThan(0);
      for (const d of po.drops) expect(d.posts).toHaveLength(1);
      po.dispose();
    }
  });

  it('converts indoor switch and vent coordinates cleanly, leaving outdoor maps undefined', () => {
    for (const m of ROOM_MAPS) {
      if (m.indoor) continue;
      mapStage(m);
      const sp = mapShape(m);
      expect(sp.fixed?.indoor, `${m.id} without indoor must keep FixedPlan.indoor undefined`).toBeUndefined();
    }
    const gm = MAP_BY_ID['hj_granary'];
    mapStage(gm);
    const sp = mapShape(gm);
    const ind = sp.fixed?.indoor;
    expect(ind).toBeDefined();
    expect(ind!.eaves).toBe(3.5);
    expect(ind!.ridge).toBe(7.5);
    expect(ind!.ridgeAxis).toBe('x');
    expect(ind!.vents).toHaveLength(4);
    expect(ind!.lamps).toHaveLength(4);
    const pit = sp.pits.find(p => p.kind === 'grain');
    expect(pit).toBeDefined();
    for (const v of ind!.vents) {
      expect(v.patch[0]).toBeGreaterThan(pit!.x0);
      expect(v.patch[0]).toBeLessThan(pit!.x1);
      expect(v.patch[1]).toBeGreaterThan(pit!.z0);
      expect(v.patch[1]).toBeLessThan(pit!.z1);
      expect(v.z0).toBeLessThan(v.patch[1]);
    }
    // North doorway has moon: true; south & west doorways have moon: false
    expect(ind!.openings.some(o => o.side === 'north' && o.moon)).toBe(true);
    expect(ind!.openings.filter(o => o.side !== 'north').every(o => !o.moon)).toBe(true);
  });

  it('guarantees 100% of barricades are destroyable by a single light oil-jar slash, and all ropes/wheels/plates stay within comfortable interactive distances', () => {
    let barricadeCount = 0, dropCount = 0, wheelCount = 0, twinPlateRooms = 0;
    for (const m of ROOM_MAPS) {
      mapStage(m);
      const sp = mapShape(m), fx = sp.fixed!;
      const pieces = piecesFor(m.id);
      const grid = pieces.grid;

      // 1) Barricades (X): real BreakLogic light-slash simulation from nearest oil jar must destroy EVERY barricade with clean unobstructed lane!
      const oils = fx.props.filter(q => q.kind === 'oil');
      for (const bar of pieces.pieces) {
        if (bar.kind !== 'barricade') continue;
        barricadeCount++;
        const bx = (bar.rect.x0 + bar.rect.x1) * 0.5, bz = (bar.rect.z0 + bar.rect.z1) * 0.5;
        expect(oils.length, `${m.id} barricade has oil jar`).toBeGreaterThan(0);
        const oil = oils.slice().sort((a, b) => Math.hypot(a.x - bx, a.z - bz) - Math.hypot(b.x - bx, b.z - bz))[0];
        const dist = Math.hypot(oil.x - bx, oil.z - bz);
        expect(dist, `${m.id} oil->barricade center dist <= 9.0m (was ${dist.toFixed(2)}m)`).toBeLessThanOrEqual(9.0);

        // Clear unobstructed bowling LOS from oil jar straight to barricade front face (zero intervening OUT wall cells!)
        const abx = bx - oil.x, abz = bz - oil.z, L2 = Math.max(1e-4, abx * abx + abz * abz), L = Math.sqrt(L2);
        const ux = abx / L, uz = abz / L;
        for (let d = 0.5; d < L - 1.25; d += 0.35) {
          expect(grid.at(oil.x + ux * d, oil.z + uz * d), `${m.id} clear LOS at d=${d.toFixed(2)}m before barricade`).not.toBe(OUT);
        }
        // No obstructing prop sitting right in the bowling lane segment
        for (const pr of fx.props) {
          if (pr === oil) continue;
          const t = ((pr.x - oil.x) * abx + (pr.z - oil.z) * abz) / L2;
          if (t > 0.08 && t < 0.92) {
            const perp = Math.hypot(pr.x - (oil.x + abx * t), pr.z - (oil.z + abz * t));
            expect(perp, `${m.id} prop ${pr.kind} blocks bomb lane`).toBeGreaterThan(0.85);
          }
        }

        // Simulate actual light hero slash (`heavy: false, slide: true`) using real FloorGrid OUT blocking
        const logic = new BreakLogic();
        const jar = logic.add('oil', oil.x, oil.z);
        logic.hit(jar, { src: 'hero', heavy: false, slide: true, dir: [abx, abz] }, []);
        let boomEv: { x: number; z: number; r: number } | null = null;
        for (let step = 0; step < 120 && !boomEv; step++) {
          const r = logic.update(1 / 60, [], (nx, nz) => grid.at(nx, nz) === OUT);
          const ev = r.events.find(e => e.k === 'boom');
          if (ev && ev.k === 'boom') boomEv = { x: ev.x, z: ev.z, r: ev.r };
        }
        expect(boomEv, `${m.id} oil jar explodes`).not.toBeNull();
        pieces.boom(boomEv!.x, boomEv!.z, boomEv!.r);
        expect(bar.open || bar.t >= 0, `${m.id} single light slash destroys barricade X`).toBe(true);
      }

      // 2) Drawbridges (-- + r): must span two distinct walkable zones, rope post <= 5.0m from bridge center & within dartRange from opposite shore
      for (const dr of pieces.drops) {
        dropCount++;
        const cx = (dr.rect.x0 + dr.rect.x1) * 0.5, cz = (dr.rect.z0 + dr.rect.z1) * 0.5;
        const dBridge = Math.hypot(dr.post[0] - cx, dr.post[1] - cz);
        // long bridges (麦坡断壕 five-cell trench, user 12-06) keep the post at the bridge head: near = within 5 m of the centre
        // or within 3 m of the bridge itself
        const dRect = Math.hypot(Math.max(dr.rect.x0 - dr.post[0], 0, dr.post[0] - dr.rect.x1), Math.max(dr.rect.z0 - dr.post[1], 0, dr.post[1] - dr.rect.z1));
        expect(Math.min(dBridge, dRect + 2.0), `${m.id} rope post near drawbridge (centre ${dBridge.toFixed(2)}m, bridge ${dRect.toFixed(2)}m)`).toBeLessThanOrEqual(5.0);
        const adjZones = new Set<number>();
        for (let x = dr.rect.x0 + 0.25; x < dr.rect.x1; x += 0.49) {
          for (const z of [dr.rect.z0 - 0.35, dr.rect.z1 + 0.35]) { const zn = pieces.zoneAt(x, z); if (zn >= 0) adjZones.add(zn); }
        }
        for (let z = dr.rect.z0 + 0.25; z < dr.rect.z1; z += 0.49) {
          for (const x of [dr.rect.x0 - 0.35, dr.rect.x1 + 0.35]) { const zn = pieces.zoneAt(x, z); if (zn >= 0) adjZones.add(zn); }
        }
        expect(adjZones.size, `${m.id} drawbridge connects 2 distinct shores`).toBeGreaterThanOrEqual(2);
        // any of the bridge's rope posts counts: on 麦坡断壕 the north-bank post is the enemies' and her dart takes the
        // trench-pier post (third draft, user 12-06)
        let minOppositeShore = Infinity;
        for (const post of (dr.posts?.length ? dr.posts.map(p => p.pos) : [dr.post])) {
          const ropeZone = pieces.zoneAt(post[0], post[1]);
          for (let j = 0; j < grid.nz; j++) for (let i = 0; i < grid.nx; i++) {
            if (grid.kind(i, j) !== FLOOR) continue;
            const x = grid.cx(i), z = grid.cz(j);
            const zn = pieces.zoneAt(x, z);
            if (zn >= 0 && zn !== ropeZone) {
              minOppositeShore = Math.min(minOppositeShore, Math.hypot(x - post[0], z - post[1]));
            }
          }
        }
        expect(minOppositeShore, `${m.id} rope reachable by dart from opposite shore (${minOppositeShore.toFixed(2)}m)`).toBeLessThanOrEqual(TUNE.dartRange - 1.5);
      }

      // 3) Sluice wheels (W -> www): wheel must overlook its flooded causeway within same-screen <= 9.0m
      for (const w of pieces.wheels) {
        wheelCount++;
        for (const path of w.paths) {
          const px = (path.rect.x0 + path.rect.x1) * 0.5, pz = (path.rect.z0 + path.rect.z1) * 0.5;
          const d = Math.hypot(w.x - px, w.z - pz);
          expect(d, `${m.id} sluice wheel same-screen distance (${d.toFixed(2)}m)`).toBeLessThanOrEqual(9.0);
        }
      }

      // 4) Twin pressure plates linked to the same gate must sit within <= 12.0m
      const byGate = new Map<unknown, Array<{ x: number; z: number }>>();
      for (const pl of pieces.plates) {
        const list = byGate.get(pl.gate) ?? [];
        list.push({ x: pl.x, z: pl.z });
        byGate.set(pl.gate, list);
      }
      for (const list of byGate.values()) {
        if (list.length < 2) continue;
        twinPlateRooms++;
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          const d = Math.hypot(list[i].x - list[j].x, list[i].z - list[j].z);
          expect(d, `${m.id} twin plate span (${d.toFixed(2)}m)`).toBeLessThanOrEqual(12.0);
        }
      }

      pieces.dispose();
    }
    expect(barricadeCount).toBeGreaterThanOrEqual(8);
    expect(dropCount).toBeGreaterThanOrEqual(4);
    expect(wheelCount).toBeGreaterThanOrEqual(5);
    expect(twinPlateRooms).toBeGreaterThanOrEqual(3);
  });
});
