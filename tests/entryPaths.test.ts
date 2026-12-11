import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { ROOM_MAPS, MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid, FLOOR, makeShape, SHAPE_K } from '../src/present/asm/roomShape';
import { arenaPlan, wallHOf, styleOf } from '../src/present/asm/arena';
import { LAYOUTS } from '../src/present/asm/layouts';
import { stageLayout } from '../src/present/asm/assemble';
import { withExits } from '../src/present/asm/exits';
import { Solids } from '../src/present/act/solids';
import {
  collectRealEntryCandidates,
  pickRealEntryPath,
  computeVaultTiming,
  evalVaultStep,
  queryRealGroundY,
  type RealEntryCtx,
} from '../src/present/act/entryPaths';

function makeRoomCtx(id: string, flags?: RealEntryCtx['flags']): { ctx: RealEntryCtx; target: THREE.Vector3; hero: THREE.Vector3 } {
  const m = MAP_BY_ID[id];
  mapStage(m);
  const sp = mapShape(m);
  const ex = m.kind === 'boss' ? ['back' as const] : (sp.fixed!.exits.slice(0, 2).map(e => e.side));
  const layout = withExits(stageLayout(LAYOUTS.axis), ex, sp.fixed);
  const arena = arenaPlan(layout, ex, m.seed, m.locale, m.kind, sp);
  const grid = new FloorGrid(sp);
  const solids = new Solids();
  for (const c of arena.covers) solids.add({ kind: 'cover', shape: 'box', x: c.x, z: c.z, hx: c.hx, hz: c.hz });
  const hero = new THREE.Vector3(sp.enter[0], grid.groundAt(sp.enter[0], sp.enter[1]), sp.enter[1]);
  const [tx, tz] = sp.fixed?.boss ?? sp.enter;
  const nf = grid.at(tx, tz) === FLOOR ? [tx, tz] : grid.nearestFloor(tx, tz);
  const target = new THREE.Vector3(nf[0], grid.groundAt(nf[0], nf[1]), nf[1]);
  return {
    ctx: { arena, grid, locale: m.locale, solids, stage: null, pieces: null, foes: [], wave: 1, flags },
    target,
    hero,
  };
}

describe('28n real entry paths & human-like wall vault kinematics', () => {
  it('verifies every combat and boss ROOM_MAP resolves strictly onto real ground/doors/walls with zero pit/cliff/water spawns', () => {
    const rooms = ROOM_MAPS.filter(m => m.kind === 'fight' || m.kind === 'boss');
    expect(rooms.length).toBeGreaterThanOrEqual(58);

    const zeroRooms: string[] = [];
    for (const m of rooms) {
      const { ctx, target, hero } = makeRoomCtx(m.id);
      const cands = collectRealEntryCandidates(ctx, target, -1, 0);
      if (!cands.length) zeroRooms.push(m.id);
    }
    if (zeroRooms.length) console.log('ZERO_CAND_ROOMS:', zeroRooms);

    for (const m of rooms) {
      const { ctx, target, hero } = makeRoomCtx(m.id);
      const cands = collectRealEntryCandidates(ctx, target, -1, 0);
      expect(cands.length, `${m.id} must have at least 1 real entry path`).toBeGreaterThan(0);

      for (let i = 0; i < 4; i++) {
        const w = pickRealEntryPath(ctx, target, hero, i);
        expect(w, `${m.id} idx=${i} must resolve a real entry`).not.toBeNull();
        if (!w) continue;

        // 1. Start sits on real ground (error < 0.05m, never over pit/water/cliff)
        const gy = queryRealGroundY(ctx, w.from.x, w.from.z);
        if (!ctx.arena?.shape?.fixed?.indoor) {
          expect(gy, `${m.id} ${w.entryKind} from=(${w.from.x.toFixed(2)},${w.from.z.toFixed(2)}) must have ground`).not.toBeNull();
          expect(Math.abs(w.from.y - gy!), `${m.id} start grounded`).toBeLessThan(0.05);
        }
        // 2. Landing is strictly walkable non-pit floor, and entry ends at `land` (ZERO post-landing teleport/glitch-sprint to far random target!)
        expect(ctx.grid!.at(w.land.x, w.land.z), `${m.id} land floor`).toBe(FLOOR);
        expect(ctx.grid!.pitAt(w.land.x, w.land.z), `${m.id} land not pit`).toBeNull();
        expect(w.to.distanceTo(w.land), `${m.id} ${w.entryKind} to===land (no post-landing sprint)`).toBeLessThan(1e-3);
        if (w.rush) {
          const rushDist = Math.hypot(w.to.x - w.from.x, w.to.z - w.from.z);
          const avgSpeed = rushDist / Math.max(0.1, w.rushDur ?? 1);
          expect(avgSpeed, `${m.id} ${w.entryKind} rush speed <= 4.6 m/s`).toBeLessThanOrEqual(4.6);
        }

        // 3. Vaults strictly honor physical wall height & timing
        if (!w.rush) {
          expect(w.wall, `${m.id} vault wall >= 0.45m`).toBeGreaterThanOrEqual(0.45);
          const leapDist = Math.hypot(w.land.x - w.crest.x, w.land.z - w.crest.z);
          const tm = computeVaultTiming(w.wall, w.fromGroundY, w.wallTopY, w.land.y, leapDist);
          expect(tm.climbAndMantleDur, `${m.id} climb+mantle >= 0.7s`).toBeGreaterThanOrEqual(0.7);
          let peakY = -999;
          for (let t = 0; t <= tm.totalBeforeRun + 0.01; t += 0.02) {
            const ev = evalVaultStep(tm, w.from, w.wallBase, w.crest, w.land, hero, t);
            if (ev.y > peakY) peakY = ev.y;
            if (t === 0) expect(Math.abs(ev.y - w.fromGroundY)).toBeLessThan(1e-4);
          }
          expect(peakY, `${m.id} peak <= wallTopY + 0.5m`).toBeLessThanOrEqual(w.wallTopY + 0.5);
        }
      }
    }
  });

  it('never vaults walls on wl_flagship (open Yangtze river) or indoor rooms (roofed halls)', () => {
    for (const id of ['wl_flagship', 'hj_granary']) {
      const { ctx, target, hero } = makeRoomCtx(id);
      const cands = collectRealEntryCandidates(ctx, target, -1, 0);
      expect(cands.length, `${id} has real rush entries`).toBeGreaterThan(0);
      for (const c of cands) {
        expect(c.rush, `${id} ${c.entryKind} must rush on ground/deck, never vault`).toBe(true);
        expect(c.wall, `${id} wall=0`).toBe(0);
      }
      const picked = pickRealEntryPath(ctx, target, hero, 0)!;
      expect(picked.mode === 'gangway' || picked.mode === 'door').toBe(true);
    }

    // wl_flagship Phase 2 uses warship gangways too
    const p2 = makeRoomCtx('wl_flagship', { flagshipShifted: true });
    const c2 = collectRealEntryCandidates(p2.ctx, p2.target, -1, 1);
    expect(c2.length).toBeGreaterThan(0);
    expect(c2.every(c => c.mode === 'gangway' && c.rush)).toBe(true);
  });

  it('never spawns over cliffs on mint, baimen, nr1_boss_yard, nr2_boss_kiln, or hj_boss_temple', () => {
    for (const id of ['mint', 'baimen', 'nr1_boss_yard', 'nr2_boss_kiln', 'hj_boss_temple']) {
      const { ctx, target } = makeRoomCtx(id);
      const b = ctx.arena!.shape!.box;
      const cands = collectRealEntryCandidates(ctx, target, -1, 0);
      expect(cands.length, `${id} has real entries`).toBeGreaterThan(0);
      for (const c of cands) {
        // North cliff is strictly forbidden on all 5 cliffside boss arenas
        expect(c.from.z, `${id} ${c.entryKind} must not spawn off north cliff`).toBeGreaterThanOrEqual(b.z0 - 0.05);
        if (id === 'nr1_boss_yard' || id === 'nr2_boss_kiln') {
          expect(c.from.x, `${id} must not spawn off west cliff`).toBeGreaterThanOrEqual(b.x0 - 0.05);
          expect(c.from.x, `${id} must not spawn off east cliff`).toBeLessThanOrEqual(b.x1 + 0.05);
        }
      }
    }
  });

  it('handles procedural room shapes without phantom wall jumps', () => {
    for (const kind of Object.keys(SHAPE_K) as Array<keyof typeof SHAPE_K>) {
      const sp = makeShape(kind, 123, { pit: 'water' });
      const layout = withExits(stageLayout(LAYOUTS.axis), ['back']);
      const arena = arenaPlan(layout, ['back'], 123, 'hj_village', 'fight', sp);
      const grid = new FloorGrid(sp);
      const ctx: RealEntryCtx = { arena, grid, locale: 'hj_village', solids: new Solids(), stage: null, foes: [], wave: 1 };
      const hero = new THREE.Vector3(sp.enter[0], 0, sp.enter[1]);
      const target = new THREE.Vector3(0, 0, 0);
      const w = pickRealEntryPath(ctx, target, hero, 0);
      expect(w, `procedural ${kind} resolves real entry`).not.toBeNull();
      if (w) {
        expect(grid.at(w.land.x, w.land.z)).toBe(FLOOR);
        expect(grid.pitAt(w.land.x, w.land.z)).toBeNull();
      }
    }
  });

  it('enforces 0.8-1.2s climb+mantle on 2.5-3.5m walls, >=0.7s on low parapets, and wall-hugged ascent', () => {
    for (const h of [2.45, 2.80, 3.10, 3.45]) {
      const tm = computeVaultTiming(h, 0, h, 0, 1.8);
      expect(tm.climbAndMantleDur, `h=${h}m climb+mantle`).toBeGreaterThanOrEqual(0.8);
      expect(tm.climbAndMantleDur, `h=${h}m climb+mantle`).toBeLessThanOrEqual(1.2);
      const from = new THREE.Vector3(10.8, 0, 0);
      const wallBase = new THREE.Vector3(10.8, 0, 0);
      const crest = new THREE.Vector3(10.0, h, 0);
      const land = new THREE.Vector3(8.2, 0, 0);
      const hero = new THREE.Vector3(0, 0, 0);
      let peakY = 0;
      for (let t = 0; t <= tm.totalBeforeRun + 0.01; t += 0.016) {
        const ev = evalVaultStep(tm, from, wallBase, crest, land, hero, t);
        if (ev.y > peakY) peakY = ev.y;
        // During vertical climb, X/Z stays flush at wallBase (hands on real wall)
        if (ev.phase === 'climb' && ev.y > 0.05) {
          expect(Math.hypot(ev.x - wallBase.x, ev.z - wallBase.z)).toBeLessThan(0.05);
        }
      }
      expect(peakY).toBeLessThanOrEqual(h + 0.36);
    }

    // Low parapet (0.65m): >= 0.7s, peak <= wall + 0.36m
    const lowTm = computeVaultTiming(0.65, 0, 0.65, 0, 1.6);
    expect(lowTm.climbAndMantleDur).toBeGreaterThanOrEqual(0.7);
    expect(wallHOf(styleOf('hj_village'))).toBeGreaterThan(2.0);
  });
});
