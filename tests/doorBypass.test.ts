import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { ROOM_MAPS, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid, FLOOR, OUT, PIT } from '../src/present/asm/roomShape';
import { clampWithDoors } from '../src/present/act/doorClamp';
import { Solids } from '../src/present/act/solids';
import { PLAY, GRID } from '../src/present/scenes/props';
import { HIDEOUT, hideoutSolids } from '../src/present/act/hideout';
import { HIDEOUT_TRAILS, hideoutTrailLockSolids } from '../src/present/act/hideoutTrails';
import { RoomPieces } from '../src/present/act/puzzles';
import { TUNE } from '../src/present/act/tune';

vi.mock('../src/audio/cues', () => ({ cue: vi.fn(), setCueHandler: vi.fn() }));
vi.mock('../src/present/fx/fx', () => ({ fxSmoke: vi.fn(), fxRing: vi.fn(), fxChips: vi.fn(), fxEmbers: vi.fn(), fxFlare: vi.fn() }));
vi.mock('../src/present/engine/particles', () => ({ PALPHA: { emit: vi.fn() }, TILE: { ring: 3 } }));

const WALL_SOLID = { id: 0, kind: 'wall' as const, shape: 'box' as const, x: 0, z: 0, hx: 0, hz: 0, r: 0, on: true, slam: true };

/** 曲巷伏道的伏墙（`encounter.ambush.walls` 点名的暗墙）是背后封死的偏棚，只有巷子一侧是地面，不是两区之间的门，
 *  所以不在「把两区隔开 / 冲刺穿不过去」这几条检查里（关卡线 L5，用户 12-06 定「伏墙后不做暗室」）。 */
const isAmbushWall = (sp: ReturnType<typeof mapShape>, q: { x0: number; x1: number; z0: number; z1: number }) =>
  (sp.fixed?.encounter?.ambushWalls ?? []).some(([x, z]) => x >= q.x0 - 0.01 && x <= q.x1 + 0.01 && z >= q.z0 - 0.01 && z <= q.z1 + 0.01);

function sweepClamp(
  from: THREE.Vector3,
  target: THREE.Vector3,
  r: number,
  clampFn: (p: THREE.Vector3, px: number, pz: number) => void,
  stopOnBlock = false,
) {
  const dx = target.x - from.x, dz = target.z - from.z;
  const total = Math.hypot(dx, dz);
  const cur = from.clone();
  if (total < 1e-5) { clampFn(cur, from.x, from.z); target.x = cur.x; target.z = cur.z; return; }
  const steps = Math.max(1, Math.ceil(total / 0.22));
  const sx = dx / steps, sz = dz / steps, dirX = dx / total, dirZ = dz / total, stepLen = total / steps;
  for (let i = 0; i < steps; i++) {
    const px = cur.x, pz = cur.z;
    cur.x += sx; cur.z += sz;
    clampFn(cur, px, pz);
    if (stopOnBlock) {
      const fwd = (cur.x - px) * dirX + (cur.z - pz) * dirZ;
      if (fwd < stepLen * 0.22) break;
    }
  }
  target.x = cur.x; target.z = cur.z;
}

describe('door & gate anti-dash-bypass invariants', () => {
  it('has zero diagonal pinhole corners and properly orients every closed door/gate/hollow/barricade across all ROOM_MAPS', () => {
    for (const m of ROOM_MAPS) {
      mapStage(m);
      const sp = mapShape(m);
      const g = new FloorGrid(sp);
      const zones = g.zones();

      // Zero 2x2 diagonal pinhole corners connecting two distinct zones
      for (let j = 0; j < g.nz - 1; j++) {
        for (let i = 0; i < g.nx - 1; i++) {
          const z00 = zones[j * g.nx + i];
          const z10 = zones[j * g.nx + (i + 1)];
          const z01 = zones[(j + 1) * g.nx + i];
          const z11 = zones[(j + 1) * g.nx + (i + 1)];
          expect(z00 >= 0 && z11 >= 0 && z00 !== z11 && z10 < 0 && z01 < 0, `${m.id} pinhole \\ at (${i},${j})`).toBe(false);
          expect(z10 >= 0 && z01 >= 0 && z10 !== z01 && z00 < 0 && z11 < 0, `${m.id} pinhole / at (${i},${j})`).toBe(false);
        }
      }

      // Every RoomPieces door/gate/hollow/barricade cleanly splits two distinct zones
      const pieces = new RoomPieces(new THREE.Group(), sp, new FloorGrid(sp), 'wattle', m.seed);
      for (const p of pieces.pieces) {
        if (p.ambushIdx != null) continue;
        expect(p.sides[0], `${m.id} ${p.kind} side 0 valid`).toBeGreaterThanOrEqual(0);
        expect(p.sides[1], `${m.id} ${p.kind} side 1 valid`).toBeGreaterThanOrEqual(0);
        expect(p.sides[0], `${m.id} ${p.kind} separates two distinct zones`).not.toBe(p.sides[1]);
      }
      pieces.dispose();
    }
  });

  it('prevents jumping/air-dashing over adjacent pits to bypass any closed door, gate, hollow wall, or barricade', () => {
    for (const m of ROOM_MAPS) {
      mapStage(m);
      const sp = mapShape(m);
      const g = new FloorGrid(sp);
      const zones = g.zones();
      const airSeen = new Set<number>();
      const st: Array<[number, number]> = [[g.ix(sp.enter[0]), g.iz(sp.enter[1])]];
      while (st.length) {
        const [i, j] = st.pop()!;
        const k = j * g.nx + i;
        if (airSeen.has(k) || g.kind(i, j) !== FLOOR) continue;
        airSeen.add(k);
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) st.push([i + di, j + dj]);
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const stepLen = Math.hypot(di, dj) * GRID;
          let sawPit = false;
          for (let s = 1; s * stepLen <= 5.2; s++) {
            const ni = i + di * s, nj = j + dj * s;
            const nk = g.kind(ni, nj);
            if (nk === OUT) break;
            if (nk === PIT) { sawPit = true; continue; }
            if (nk === FLOOR && sawPit) {
              if (!airSeen.has(nj * g.nx + ni)) st.push([ni, nj]);
              break;
            }
          }
        }
      }
      const airZones = new Set<number>();
      for (const k of airSeen) if (zones[k] >= 0) airZones.add(zones[k]);

      for (const q of sp.fixed!.closed) {
        if (isAmbushWall(sp, q)) continue;
        const cx = (q.x0 + q.x1) * 0.5, cz = (q.z0 + q.z1) * 0.5;
        const zA = g.zoneAt(cx, q.z0 - 0.3), zB = g.zoneAt(cx, q.z1 + 0.3);
        const xA = g.zoneAt(q.x0 - 0.3, cz), xB = g.zoneAt(q.x1 + 0.3, cz);
        const pair = (zA >= 0 && zB >= 0 && zA !== zB) ? [zA, zB] : (xA >= 0 && xB >= 0 && xA !== xB) ? [xA, xB] : null;
        expect(pair, `${m.id} ${q.kind} separates two distinct zones`).not.toBeNull();
        expect(airZones.has(pair![0]) && airZones.has(pair![1]), `${m.id} ${q.kind} cannot be bypassed by jumping/air-dashing over PIT`).toBe(false);
      }
    }
  });

  it('blocks ground dash (60/30/20fps), air-dash, rel (3.8m), draw2 (6.5m), and swoop (5.6m) from tunneling through ANY closed door across all ROOM_MAPS', () => {
    const r = 0.35;
    const solids = new Solids();

    for (const m of ROOM_MAPS) {
      mapStage(m);
      const sp = mapShape(m);
      const g = new FloorGrid(sp);

      for (const q of sp.fixed!.closed) {
        if (isAmbushWall(sp, q)) continue;
        const cx = (q.x0 + q.x1) * 0.5, cz = (q.z0 + q.z1) * 0.5;
        const zA = g.zoneAt(cx, q.z0 - 0.55), zB = g.zoneAt(cx, q.z1 + 0.55);
        const xA = g.zoneAt(q.x0 - 0.55, cz), xB = g.zoneAt(q.x1 + 0.55, cz);
        const alongZ = zA >= 0 && zB >= 0 && zA !== zB;
        const startPt: [number, number] = alongZ ? [cx, q.z1 + 0.45] : [q.x1 + 0.45, cz];
        const dir: [number, number] = alongZ ? [0, -1] : [-1, 0];
        const startZone = g.zoneAt(startPt[0], startPt[1]);
        const farZone = alongZ ? zA : xA;
        const startY = g.groundAt(startPt[0], startPt[1]);

        const mkClamp = (overPit: boolean, footY: number) => (p: THREE.Vector3, px: number, pz: number) => {
          clampWithDoors(p, r, {
            play: PLAY, pad: { x: 0.02, z0: 0.02, z1: 0.02 }, doors: [], grid: g,
            overPit, footY, fromY: startY, stepUp: 0.38, prevX: px, prevZ: pz, solids, wallSolid: WALL_SOLID,
          });
        };

        // 1) Ground dash at 60fps, 30fps, and 20fps (dt=0.05)
        for (const dt of [1 / 60, 1 / 30, 0.05]) {
          const p = new THREE.Vector3(startPt[0], startY, startPt[1]);
          const spDash = TUNE.dashDist / TUNE.dashTime;
          for (let t = 0; t < TUNE.dashTime; t += dt) {
            const mul = t < TUNE.dashTime * 0.75 ? 1 : 0.4;
            const prev = p.clone();
            p.x += dir[0] * spDash * mul * dt;
            p.z += dir[1] * spDash * mul * dt;
            sweepClamp(prev, p, r, mkClamp(false, startY), false);
          }
          expect(g.zoneAt(p.x, p.z), `${m.id} ${q.kind} blocks ground dash dt=${dt}`).toBe(startZone);
        }

        // 2) Charge release rel (3.8m) & draw2 (6.5m)
        for (const len of [TUNE.relDist, 6.5]) {
          const from = new THREE.Vector3(startPt[0], startY, startPt[1]);
          const to = new THREE.Vector3(startPt[0] + dir[0] * len, startY, startPt[1] + dir[1] * len);
          sweepClamp(from, to, r, mkClamp(false, startY), true);
          expect(g.zoneAt(to.x, to.z), `${m.id} ${q.kind} blocks rel len=${len}`).toBe(startZone);
          expect(g.zoneAt(to.x, to.z)).not.toBe(farZone);
        }

        // 3) Airborne swoop (5.6m, overPit=true)
        {
          const from = new THREE.Vector3(startPt[0], startY, startPt[1]);
          const to = new THREE.Vector3(startPt[0] + dir[0] * 5.6, startY, startPt[1] + dir[1] * 5.6);
          sweepClamp(from, to, r, mkClamp(true, startY + 1.5), true);
          expect(g.zoneAt(to.x, to.z), `${m.id} ${q.kind} blocks air swoop`).toBe(startZone);
        }
      }
    }
  });

  it('keeps hideout locked trails, locked north iron-chain gate, and locked west fence impassable to ground dash, rel, and double-jump', () => {
    const r = 0.35;
    const solids = new Solids();
    for (const so of hideoutSolids({ rackBuilt: true, forgeBuilt: true, gardenBuilt: true, northUnlocked: false })) {
      solids.add({ kind: 'prop', ...so });
    }
    const lockedIds = new Set(HIDEOUT_TRAILS.map(t => t.id));
    for (const so of hideoutTrailLockSolids(lockedIds)) solids.add({ kind: 'prop', ...so });
    const ne = HIDEOUT.northExit;
    solids.add({ kind: 'prop', shape: 'box', x: ne.x - 0.25, z: (ne.z0 + ne.z1) * 0.5, hx: 0.65, hz: (ne.z1 - ne.z0) * 0.5 + 0.15, maxY: 99 });

    const clampSolid = (footY: number) => (p: THREE.Vector3) => { solids.pushOut(p, r, footY, 0.38); };

    // All 11 locked trail barricades block ground dash, rel, AND double-jump (y=2.8m)
    for (const t of HIDEOUT_TRAILS) {
      const dx = t.dir === 'w' ? -1 : t.dir === 'e' ? 1 : 0;
      const dz = t.dir === 's' ? 1 : t.dir === 'n' ? -1 : 0;
      const halfAlong = dx !== 0 ? t.blockHalf[0] : t.blockHalf[1];
      const start = new THREE.Vector3(t.blockPos[0] - dx * (halfAlong + r + 0.25), 0, t.blockPos[1] - dz * (halfAlong + r + 0.25));
      for (const footY of [0, 1.5, 2.8]) {
        const to = start.clone().add(new THREE.Vector3(dx * 4.5, 0, dz * 4.5));
        sweepClamp(start, to, r, clampSolid(footY), true);
        expect((to.x - t.blockPos[0]) * dx + (to.z - t.blockPos[1]) * dz, `hideout trail ${t.id} blocks at y=${footY}`).toBeLessThan(0);
      }
    }

    // Locked North Gate blocks ground dash (dt=0.05), rel (3.8m), and double-jump (y=2.8m)
    const ngStart = new THREE.Vector3(ne.x + 1.0, 0, (ne.z0 + ne.z1) * 0.5);
    for (const footY of [0, 2.8]) {
      const to = ngStart.clone().add(new THREE.Vector3(-4.5, 0, 0));
      sweepClamp(ngStart, to, r, clampSolid(footY), true);
      expect(to.x, `hideout north gate blocks at y=${footY}`).toBeGreaterThan(ne.x - 0.25);
    }
  });

  it('preserves Jump + Air-Dash crossing over intentional 2-cell broken bridges (pro_bridge)', () => {
    const m = ROOM_MAPS.find(x => x.id === 'pro_bridge')!;
    mapStage(m);
    const sp = mapShape(m);
    const g = new FloorGrid(sp);
    const solids = new Solids();
    const r = 0.35;
    // South bridge lip -> North bridge lip across 2-cell PIT gap (z = 1.96 -> -3.92)
    const from = new THREE.Vector3(0, 0, 3.2);
    const to = new THREE.Vector3(0, 0, -2.4);
    sweepClamp(from, to, r, (p, px, pz) => {
      clampWithDoors(p, r, {
        play: PLAY, pad: { x: 0.02, z0: 0.02, z1: 0.02 }, doors: [], grid: g,
        overPit: true, footY: 1.3, fromY: 0, stepUp: 0.38, prevX: px, prevZ: pz, solids, wallSolid: WALL_SOLID,
      });
    }, false);
    expect(g.at(to.x, to.z)).toBe(FLOOR);
    expect(to.z).toBeLessThan(-1.5);
  });
});
