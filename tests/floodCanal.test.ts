import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid, FLOOR, PIT } from '../src/present/asm/roomShape';
import { RoomPieces } from '../src/present/act/puzzles';
import { pickRopePostTarget } from '../src/present/act/hero';
import {
  FLOOD_CFG,
  createFloodCanal,
  strikeFloodWheel,
  stepFloodCanal,
  stepFloodSweeps,
  computeEliteWaveDamage,
  floodVisualState,
  isFloodWheelReady,
  isInCanal,
  beginFloodEntryReveal,
} from '../src/present/act/floodCanal';

vi.mock('../src/audio/cues', () => ({ cue: vi.fn() }));
vi.mock('../src/present/fx/fx', () => ({ fxSmoke: vi.fn(), fxRing: vi.fn(), fxChips: vi.fn(), fxEmbers: vi.fn(), fxFlare: vi.fn(), fxSparks: vi.fn() }));
vi.mock('../src/present/engine/particles', () => ({ PALPHA: { emit: vi.fn() }, TILE: { ring: 3 } }));

function setupMill() {
  const m = MAP_BY_ID['hj_mill'];
  mapStage(m);
  const sp = mapShape(m);
  const grid = new FloorGrid(sp);
  const rt = createFloodCanal(sp.fixed)!;
  return { sp, grid, rt };
}

describe('floodCanal (hj_mill reversible flood sluice)', () => {
  it('progresses cleanly through every timeline phase (warn -> surge N-to-S -> full 6s -> recede 1s -> cooldown -> 14s ready) while keeping culvert H walkable', () => {
    const { sp, grid, rt } = setupMill();
    expect(rt).not.toBeNull();
    const northCanal = sp.fixed!.canals![0];
    const southCanal = sp.fixed!.canals![1];
    const culvert = sp.fixed!.culverts![0];
    const midX = (northCanal.x0 + northCanal.x1) * 0.5;
    const northSampleZ = northCanal.z0 + 0.5;
    const southSampleZ = southCanal.z1 - 0.5;
    const culvertZ = (culvert.z0 + culvert.z1) * 0.5;

    // Initially dry & walkable
    expect(rt.phase).toBe('idle');
    expect(grid.at(midX, northSampleZ)).toBe(FLOOR);
    expect(grid.at(midX, southSampleZ)).toBe(FLOOR);
    expect(grid.at(midX, culvertZ)).toBe(FLOOR);

    // 3 hits trigger warn phase
    expect(strikeFloodWheel(rt)).toBe('charged');
    expect(strikeFloodWheel(rt)).toBe('charged');
    expect(strikeFloodWheel(rt)).toBe('triggered');
    expect(rt.phase).toBe('warn');

    // During 0..1.2 s warn: canal is still walkable FLOOR
    stepFloodCanal(rt, 0.6, grid, false);
    expect(rt.phase).toBe('warn');
    expect(grid.at(midX, northSampleZ)).toBe(FLOOR);
    expect(grid.at(midX, southSampleZ)).toBe(FLOOR);
    expect(floodVisualState(rt).warnProgress).toBeCloseTo(0.5, 2);

    // Advance into surge (t = 1.2 + 0.8 = 2.0 s -> front ~7.2 m south of zStart): north canal flooded, south canal still dry, culvert FLOOR
    stepFloodCanal(rt, 1.4, grid, false);
    expect(rt.phase).toBe('surge');
    expect(grid.at(midX, northSampleZ)).toBe(PIT);
    expect(grid.pitAt(midX, northSampleZ)).toBe('water');
    expect(grid.at(midX, culvertZ)).toBe(FLOOR);
    expect(grid.at(midX, southSampleZ)).toBe(FLOOR);

    // Finish surge (total ~3.9 s): full canal is water PIT, culvert still FLOOR, pathfinding routes over culvert bridge
    stepFloodCanal(rt, 2.0, grid, false);
    expect(rt.phase).toBe('full');
    expect(grid.at(midX, northSampleZ)).toBe(PIT);
    expect(grid.at(midX, southSampleZ)).toBe(PIT);
    expect(grid.at(midX, culvertZ)).toBe(FLOOR);
    // West bank -> East bank still reachable via culvert bridge!
    expect(grid.steps(sp.enter[0], sp.enter[1], midX + 5.0, northSampleZ)).toBeGreaterThan(0);

    // Hold full for 5.5 s -> still full; then +0.6 s enters recede
    stepFloodCanal(rt, 5.5, grid, false);
    expect(rt.phase).toBe('full');
    stepFloodCanal(rt, 0.6, grid, false);
    expect(rt.phase).toBe('recede');

    // Halfway through 1.0 s recede: north canal back to FLOOR, south canal still PIT
    stepFloodCanal(rt, 0.5, grid, false);
    expect(rt.phase).toBe('recede');
    expect(grid.at(midX, northSampleZ)).toBe(FLOOR);
    expect(grid.at(midX, southSampleZ)).toBe(PIT);

    // Complete 1.0 s recede -> enters cooldown (all canal cells dry FLOOR, wheel still locked until cycleT >= 14 s)
    stepFloodCanal(rt, 0.55, grid, false);
    expect(rt.phase).toBe('cooldown');
    expect(grid.at(midX, northSampleZ)).toBe(FLOOR);
    expect(grid.at(midX, southSampleZ)).toBe(FLOOR);
    expect(isFloodWheelReady(rt)).toBe(false);
    expect(strikeFloodWheel(rt)).toBe('locked');

    // Finish remaining cooldown past 14.0 s -> idle, 3 pips off, ready for second flood cycle!
    stepFloodCanal(rt, 4.0, grid, false);
    expect(rt.phase).toBe('idle');
    expect(isFloodWheelReady(rt)).toBe(true);
    expect(floodVisualState(rt).pipsLit).toBe(0);
    expect(floodVisualState(rt).wheelSpeedMul).toBeCloseTo(1.0, 2);
    expect(strikeFloodWheel(rt)).toBe('charged');
  });

  it('never expires partial hits in flood mode (charge 2 hits, wait 60 s, 3rd hit triggers flood)', () => {
    const { grid, rt } = setupMill();
    expect(strikeFloodWheel(rt)).toBe('charged');
    expect(strikeFloodWheel(rt)).toBe('charged');
    expect(rt.hits).toBe(2);
    // Wait a full minute in idle — hits must NOT decay!
    for (let i = 0; i < 60; i++) stepFloodCanal(rt, 1.0, grid, false);
    expect(rt.hits).toBe(2);
    expect(floodVisualState(rt).pipsLit).toBe(2);
    expect(strikeFloodWheel(rt)).toBe('triggered');
    expect(rt.phase).toBe('warn');
  });

  it('rejects strikes during active flood and cooldown', () => {
    const { grid, rt } = setupMill();
    strikeFloodWheel(rt);
    strikeFloodWheel(rt);
    strikeFloodWheel(rt);
    // Locked during warn, surge, full, recede, cooldown
    for (let i = 0; i < 13; i++) {
      expect(strikeFloodWheel(rt)).toBe('locked');
      stepFloodCanal(rt, 1.0, grid, false);
    }
    expect(rt.phase).toBe('cooldown');
    expect(strikeFloodWheel(rt)).toBe('locked');
    stepFloodCanal(rt, 1.5, grid, false);
    expect(rt.phase).toBe('idle');
    expect(strikeFloodWheel(rt)).toBe('charged');
  });

  it('recedes immediately on room clear (1s) and permanently locks the wheel afterwards', () => {
    const { sp, grid, rt } = setupMill();
    strikeFloodWheel(rt);
    strikeFloodWheel(rt);
    strikeFloodWheel(rt);
    stepFloodCanal(rt, FLOOD_CFG.warnDur + 3.0, grid, false);
    expect(rt.phase).toBe('full');

    // Room clears while canal is full -> immediately transitions to recede
    const r = stepFloodCanal(rt, 0.05, grid, true);
    expect(r.justEnteredRecede).toBe(true);
    expect(rt.phase).toBe('recede');
    expect(rt.cleared).toBe(true);

    // 1.0 s later all strips are FLOOR again and all 3 exits are reachable
    stepFloodCanal(rt, 1.05, grid, true);
    expect(rt.phase).toBe('idle');
    expect(rt.strips.every(s => !s.flooded)).toBe(true);
    for (const ex of sp.fixed!.exits) {
      const ix = ex.side === 'left' ? ex.x + 0.6 : ex.side === 'right' ? ex.x - 0.6 : ex.x;
      const iz = ex.side === 'back' ? ex.z + 0.6 : ex.z;
      expect(grid.steps(sp.enter[0], sp.enter[1], ix, iz)).toBeGreaterThanOrEqual(0);
    }
    // Wheel permanently locked after clear
    expect(isFloodWheelReady(rt)).toBe(false);
    expect(strikeFloodWheel(rt)).toBe('locked');
  });

  it('sweeps grunts once, deals non-lethal 30% max-HP damage to elites and carries them ashore, sweeps hero once, and spares bosses & culvert', () => {
    const { sp, grid, rt } = setupMill();
    const midX = rt.midX;
    const northZ = sp.fixed!.canals![0].z0 + 1.5;
    const culvertZ = (sp.fixed!.culverts![0].z0 + sp.fixed!.culverts![0].z1) * 0.5;

    // Non-lethal helper checks (never kills elite even at 1 HP or 10 HP)
    expect(computeEliteWaveDamage(200, 200)).toEqual({ dmg: 60, newHp: 140 });
    expect(computeEliteWaveDamage(10, 200)).toEqual({ dmg: 9, newHp: 1 });
    expect(computeEliteWaveDamage(1, 200)).toEqual({ dmg: 0, newHp: 1 });

    // Culvert is NOT considered inside canal
    expect(isInCanal(rt, midX, culvertZ)).toBe(false);
    expect(isInCanal(rt, midX, northZ)).toBe(true);

    strikeFloodWheel(rt);
    strikeFloodWheel(rt);
    strikeFloodWheel(rt);
    stepFloodCanal(rt, FLOOD_CFG.warnDur, grid, false);

    const foes = [
      { uid: 1, x: midX, z: northZ, y: 0, groundY: 0, hp: 48, maxHp: 48, elite: false, boss: false, dummy: false, dead: false },
      { uid: 2, x: midX - 0.5, z: northZ + 0.2, y: 0, groundY: 0, hp: 20, maxHp: 120, elite: true, boss: false, dummy: false, dead: false },
      { uid: 3, x: midX, z: culvertZ, y: 0, groundY: 0, hp: 48, maxHp: 48, elite: false, boss: false, dummy: false, dead: false },
      { uid: 4, x: midX, z: northZ, y: 0, groundY: 0, hp: 400, maxHp: 400, elite: false, boss: true, dummy: false, dead: false },
    ];
    const hero = { x: midX + 0.3, z: northZ + 0.3, y: 0, groundY: 0, alive: true };

    // Step wave past northZ
    stepFloodCanal(rt, 0.35, grid, false);
    const sw1 = stepFloodSweeps(rt, foes, hero);
    expect(sw1.grunts).toEqual([1]);
    expect(sw1.elites).toHaveLength(1);
    expect(sw1.elites[0].uid).toBe(2);
    expect(sw1.elites[0].newHp).toBe(1); // 20 - 36 clamped to 1 (never killed!)
    expect(sw1.heroSwept).toBe(true);

    // Second step across same zone never double-settles grunt/elite/hero, and culvert grunt #3 is untouched
    stepFloodCanal(rt, 1.5, grid, false);
    const sw2 = stepFloodSweeps(rt, foes, hero);
    expect(sw2.grunts).toEqual([]);
    expect(sw2.elites).toEqual([]);
    expect(sw2.heroSwept).toBe(false);

    // Wave reaches south end -> carried elite washes ashore onto west bank with 1.2 s stagger
    stepFloodCanal(rt, 1.5, grid, false);
    const sw3 = stepFloodSweeps(rt, foes, hero);
    const wash = sw3.carriedUpdates.find(u => u.uid === 2);
    expect(wash?.washedAshore).toBe(true);
    expect(wash?.staggerDur).toBe(FLOOD_CFG.eliteStaggerDur);
    expect(wash!.x).toBeLessThan(rt.x0);
  });

  it('supports 3D entry reveal (full calm water -> guard closes gate -> 1 s recede -> ready dry idle)', () => {
    const { grid, rt } = setupMill();
    beginFloodEntryReveal(rt);
    expect(rt.entryReveal).toBe(true);
    expect(floodVisualState(rt).hasWater).toBe(true);
    expect(floodVisualState(rt).gateLift01).toBe(1);
    expect(floodVisualState(rt).pipsLit).toBe(3);
    expect(isFloodWheelReady(rt)).toBe(false);

    stepFloodCanal(rt, FLOOD_CFG.revealCloseAt + 0.02, grid, false);
    expect(rt.phase).toBe('recede');
    stepFloodCanal(rt, FLOOD_CFG.revealRecedeDur + 0.05, grid, false);
    expect(rt.entryReveal).toBe(false);
    expect(rt.phase).toBe('idle');
    expect(isFloodWheelReady(rt)).toBe(true);
    expect(floodVisualState(rt).pipsLit).toBe(0);
    expect(floodVisualState(rt).hasWater).toBe(false);
  });

  it('keeps drain wheels one-way, allows aim assist on combat sluices and keeps the mill reversible', () => {
    const legacyDrainIds = [
      'fallen_hall', 'ly_canal', 'xp_rampart', 'xp_sluice',
      'wl_sluice', 'cx_garden', 'cx_lotus', 'nr2_alchemy_terrace', 'nr2_drain',
    ];
    for (const id of legacyDrainIds) {
      const m = MAP_BY_ID[id];
      mapStage(m);
      const sp = mapShape(m);
      expect(createFloodCanal(sp.fixed), `${id} must not create FloodCanal`).toBeNull();
      const rp = new RoomPieces(new THREE.Group(), sp, new FloorGrid(sp), 'wattle', m.seed);
      expect(rp.wheels.length, `${id} wheel count`).toBeGreaterThan(0);
      for (const w of rp.wheels) expect(w.mode, `${id} wheel mode`).toBe('drain');
      if (id === 'xp_sluice') {
        expect(rp.floodWheelTargets()).toHaveLength(2);
        rp.solve(rp.list().findIndex(p => p.kind === 'wheel'));
        expect(rp.floodWheelTargets()).toHaveLength(1);
      } else if (id === 'nr2_drain' || id === 'nr2_alchemy_terrace') {
        const [w] = rp.wheels;
        expect(rp.floodWheelTargets()).toEqual([[w.x, w.baseY + 1.15, w.z]]);
        rp.solve(rp.list().findIndex(p => p.kind === 'wheel'));
        expect(rp.floodWheelTargets()).toEqual([]);
        expect(w.mode).toBe('drain');
      } else expect(rp.floodWheelTargets()).toEqual([]);
      rp.dispose();
    }

    // hj_mill spawns 1 wheel in 'flood' mode and exposes dart targeting within ±12°
    const m = MAP_BY_ID['hj_mill'];
    mapStage(m);
    const sp = mapShape(m);
    const rp = new RoomPieces(new THREE.Group(), sp, new FloorGrid(sp), 'wattle', m.seed);
    expect(rp.wheels).toHaveLength(1);
    expect(rp.wheels[0].mode).toBe('flood');
    const targets = rp.floodWheelTargets();
    expect(targets).toHaveLength(1);
    const [wx, , wz] = targets[0];
    // Standing at NE corner of west bank (row 4 col 9), facing wheel -> dart locks onto flood wheel
    const hx = sp.box.x0 + 9.5 * 1.96;
    const hz = sp.box.z0 + 4.5 * 1.96;
    const dirX = wx - hx, dirZ = wz - hz;
    expect(pickRopePostTarget(hx, hz, dirX, dirZ, 10, targets, [])).toEqual(targets[0]);
    // Facing away (south) -> dart does NOT target wheel
    expect(pickRopePostTarget(hx, hz, 0, 1, 10, targets, [])).toBeNull();
    // Closer foe directly on the line -> dart prioritizes foe over wheel
    expect(pickRopePostTarget(hx, hz, dirX, dirZ, 10, targets, [{ x: (hx + wx) * 0.5, z: (hz + wz) * 0.5, r: 0.45 }])).toBeNull();
    rp.dispose();
  });
});
