import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid, FLOOR, PIT } from '../src/present/asm/roomShape';
import { Solids } from '../src/present/act/solids';
import '../src/present/act/foes/xp_models';
import '../src/present/act/foes/xp_poses';
import { revealFengHanByDrum, soakFengHanByFlood } from '../src/present/act/foes/xp_ai';
import { EDEFS, spawnFoe, updateFoe, bossGateFloor, type FoeWorld } from '../src/present/act/enemy';
import {
  BaimenSetpiece,
  BAIMEN_DRUM_POS,
  BAIMEN_WALLTOP_FLOES,
  BAIMEN_DRY_ANCHORS,
} from '../src/present/act/baimenSetpiece';
import baimenSrc from '../src/present/act/baimenSetpiece.ts?raw';
import xpAiSrc from '../src/present/act/foes/xp_ai.ts?raw';

function makeBaimenHarness() {
  const m = MAP_BY_ID.baimen;
  mapStage(m);
  const sp = mapShape(m);
  const grid = new FloorGrid(sp);
  const solids = new Solids();
  const root = new THREE.Group();
  const heroPos = new THREE.Vector3(-4.2, 0, 1.2); // Central Drum Dais (permanent dry bastion)
  const boss = spawnFoe('xp_boss', new THREE.Vector3(-0.98, 0, -9.80), heroPos);
  boss.yaw = 0;

  let navRefreshes = 0;
  const drumEvents: boolean[] = [];
  const soakEvents: boolean[] = [];
  const escapeEvents: boolean[] = [];
  let surgeTriggers = 0;

  let spc: BaimenSetpiece;
  const world: FoeWorld = {
    heroPos,
    heroR: 0.45,
    heroAlive: true,
    heroY: 0,
    heroDodge: false,
    hurtHero: () => {},
    killFoe: () => {},
    bleedDamage: () => 0,
    bleedSpill: () => {},
    foes: [boss],
    arrows: [],
    clamp: () => {},
    arrowHit: () => {},
    dodged: () => {},
    onBossPhase2: f => {
      if (f.kind === 'xp_boss' && !spc.shifted) spc.startShift();
    },
    onBaimenSurge: () => {
      surgeTriggers++;
      spc.triggerAftershockSurge();
    },
    baimenEscapeActive: () => spc.escapeActive,
  };

  spc = new BaimenSetpiece({
    root,
    sp,
    grid,
    solids,
    blocks: {} as never,
    refreshNav: () => { navRefreshes++; },
    heroPos: () => heroPos,
    heroY: () => world.heroY,
    heroDodging: () => world.heroDodge,
    placeHeroSafe: (x, z) => { heroPos.set(x, 0, z); },
    splashHeroToBank: (bx, bz) => { heroPos.set(bx, 0, bz); },
    ensureFoesDry: () => {
      for (const f of world.foes) {
        if (f.st === 'dead') continue;
        if (grid.pitAt(f.pos.x, f.pos.z) || grid.at(f.pos.x, f.pos.z) !== FLOOR) {
          let best = BAIMEN_DRY_ANCHORS[0], bd = Infinity;
          for (const a of BAIMEN_DRY_ANCHORS) {
            if (grid.pitAt(a[0], a[1]) || grid.at(a[0], a[1]) !== FLOOR) continue;
            const d = Math.hypot(a[0] - f.pos.x, a[1] - f.pos.z);
            if (d < bd) { bd = d; best = a; }
          }
          f.pos.set(best[0], 0, best[1]);
        }
      }
    },
    bossPos: () => (boss.st !== 'dead' ? boss.pos : null),
    setBossPos: (x, y, z, yaw) => {
      boss.pos.set(x, y, z);
      boss.yaw = yaw;
      boss.a.place(boss.pos, boss.yaw);
    },
    setHeroInv: () => {},
    onDrumSonar: (_pos, phase2) => {
      drumEvents.push(phase2);
      if (phase2) revealFengHanByDrum(boss, world);
    },
    onBossSoaked: (drySpot, fromFloe) => {
      soakEvents.push(fromFloe);
      soakFengHanByFlood(boss, world, drySpot);
    },
    onEscapeComplete: cleanDry => {
      escapeEvents.push(cleanDry);
    },
  }, false);

  return {
    sp,
    grid,
    solids,
    root,
    heroPos,
    boss,
    world,
    spc,
    getStats: () => ({ navRefreshes, drumEvents, soakEvents, escapeEvents, surgeTriggers }),
    dispose: () => {
      spc.dispose();
      for (const f of world.foes) f.a.dispose();
    },
  };
}

describe('Task 5 #2: Xiapi White Gate Tower (Feng Han / xp_boss) playable walltop flood escape, war-drum sonar & aftershock surges', () => {
  it('pulls back from the dam to include the current hero position without moving the hero', () => {
    const h = makeBaimenHarness();
    try {
      h.spc.startShift();
      for (let i = 0; i < 111; i++) h.spc.update(1 / 60, false);
      const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 200);
      for (const [x, z] of [[-12, 12], [10, -14], [0, 0], [12, 11]]) {
        h.heroPos.set(x, 0, z);
        const shot = h.spc.camPose({ base: new THREE.Vector3(), look: new THREE.Vector3(), fov: 54 })!;
        camera.position.copy(shot.base);
        camera.lookAt(shot.look);
        camera.updateMatrixWorld();
        for (const p of [h.heroPos.clone(), new THREE.Vector3(11.4, 1, -19.6)]) {
          p.project(camera);
          expect(Math.abs(p.x)).toBeLessThan(0.96);
          expect(Math.abs(p.y)).toBeLessThan(0.96);
          expect(p.z).toBeLessThan(1);
        }
        expect(h.heroPos.toArray()).toEqual([x, 0, z]);
      }
    } finally { h.dispose(); }
  });

  it('removes legacy 12-tap QTE chain, z=+152 octagon teleport, and 65%/32% impervious barriers while preserving Feng Han base stats', () => {
    expect(baimenSrc).not.toContain('SetpieceQteChain');
    expect(baimenSrc).not.toContain('BaimenQteChoreo');
    expect(baimenSrc).not.toContain('baimenChaseStages');
    expect(baimenSrc).not.toContain('P2_OFFSET_Z');
    expect(xpAiSrc).not.toContain('bossBarrierFx');
    expect(xpAiSrc).not.toContain('shatterBossBarrier');
    expect(xpAiSrc).not.toContain('barrier2Done');
    expect(EDEFS.xp_boss.hp).toBe(720);
    expect(EDEFS.xp_boss.poise).toBe(95);
    expect(EDEFS.xp_boss.speed).toBe(2.7);
  });

  it('plays Phase 1 -> 65% 2.5s breach omen -> 7.5s REAL PLAYABLE flood escape -> War-Drum sonar reveal -> floe sink -> 30% immediate Phase 3 surge', () => {
    const h = makeBaimenHarness();
    const { spc, boss, world, grid, heroPos } = h;

    // 1. Phase 1 initial state: all channels intact, floes hidden, zero QTE HUD
    const st0 = spc.state();
    expect(st0.shifted).toBe(false);
    expect(st0.bandsFlooded).toBe(0);
    expect(st0.damShattered).toBe(false);
    expect(st0.floeStates).toEqual(['hidden', 'hidden', 'hidden', 'hidden', 'hidden']);
    expect(spc.qteHudState()).toBeNull();
    expect(bossGateFloor(boss)).toBe(Math.floor(boss.maxHp * 0.65));

    // Phase 1 War-Drum foreshadowing: striking drum rings golden resonance without locking Phase-2 cooldown
    const drumStrikeFrom = BAIMEN_DRUM_POS.clone().add(new THREE.Vector3(0, 0, 1.35));
    expect(spc.tryHitDrumArc(drumStrikeFrom, Math.PI, 2.4, 0.9)).toBe(true);
    expect(h.getStats().drumEvents).toEqual([false]);
    expect(spc.state().drumCd).toBe(0);

    // 2. Drop Feng Han to 65% HP -> Phase 2 (ZERO impervious barrier!) + 2.50s breach omen camera
    boss.hp = Math.floor(boss.maxHp * 0.65);
    updateFoe(boss, world, 1 / 60);
    expect(boss.phase).toBe(2);
    expect(boss.a.act?.name).toBe('breachBrace');
    boss.a.update(0.22);
    expect(Math.abs(boss.a.bones.neck.rotation.y)).toBeGreaterThan(0.15);
    expect(boss.mem.barrier ?? 0).toBe(0);
    expect(boss.inv).toBe(0);
    expect(spc.shiftActive).toBe(true);
    expect(spc.locksInput).toBe(true);
    expect(spc.qteHudState()).toBeNull();

    // Step 2.55s breach omen -> NE ice-dam shatters & hands back 100% REAL CONTROL for 7.50s flood escape!
    for (let i = 0; i < 154; i++) spc.update(1 / 60, false);
    const stEscape = spc.state();
    expect(stEscape.damShattered).toBe(true);
    expect(stEscape.shiftActive).toBe(false);
    expect(stEscape.shifted).toBe(true);
    expect(stEscape.escapeActive).toBe(true);
    expect(spc.locksInput).toBe(false);
    expect(spc.freePhaseActive).toBe(true);
    expect(Math.abs(heroPos.z)).toBeLessThan(20);
    expect(Math.abs(boss.pos.z)).toBeLessThan(20);

    // 3. The drum platform survives but cannot provide a free no-hit bonus.
    for (let i = 0; i < 456; i++) spc.update(1 / 60, false);
    const stP2 = spc.state();
    expect(stP2.escapeActive).toBe(false);
    expect(stP2.bandsFlooded).toBe(3);
    expect(h.getStats().escapeEvents).toEqual([false]);
    expect(stP2.escapeHits).toBe(1);
    expect(h.getStats().navRefreshes).toBeGreaterThanOrEqual(4);
    expect(stP2.floeStates).toEqual(['ready', 'ready', 'ready', 'ready', 'ready']);

    // Verify walltop geometry: 5 dry bastions remain FLOOR, channels become water PIT, floe #0 bridges cleanly
    expect(grid.at(-4.2, 1.2)).toBe(FLOOR);     // Central Drum Dais
    expect(grid.at(-1.0, -9.8)).toBe(FLOOR);    // North Gatehouse Plinth
    expect(grid.at(11.5, 1.8)).toBe(FLOOR);     // East Merlon Rampart
    expect(grid.at(-17.8, 1.8)).toBe(FLOOR);    // West L-Rampart
    expect(grid.at(-1.0, 12.6)).toBe(FLOOR);    // South Ascent Platform
    expect(grid.at(0.0, -4.90)).toBe(PIT);      // Flooded North Channel (away from floe)
    expect(grid.pitAt(0.0, -4.90)).toBe('water');
    expect(grid.at(BAIMEN_WALLTOP_FLOES[0].x, BAIMEN_WALLTOP_FLOES[0].z)).toBe(FLOOR);
    expect(spc.onIceFloe(BAIMEN_WALLTOP_FLOES[0].x, BAIMEN_WALLTOP_FLOES[0].z)).toBe(true);

    // 4. Central Han War-Drum sonar breaks Feng Han's mist, locks vanish, damages poise, and reveals stealthed assassin!
    const assassin = spawnFoe('xp_assassin', new THREE.Vector3(2.0, 0, 2.0), heroPos);
    assassin.mem.revealT = 0;
    world.foes.push(assassin);
    boss.mem.mist = true;
    boss.inv = 1.0;
    boss.poise = 95;
    expect(spc.tryHitDrumArc(drumStrikeFrom, Math.PI, 2.4, 0.9)).toBe(true);
    expect(h.getStats().drumEvents).toEqual([false, true]);
    expect(boss.mem.mist).toBe(false);
    expect(boss.inv).toBe(0);
    expect(boss.mem.vanishLockT).toBeGreaterThanOrEqual(5.0);
    expect(boss.poise).toBe(57);
    expect(boss.a.act?.name).toBe('drumReel');
    boss.a.update(0.28);
    expect(boss.a.bones.foreR.rotation.x).toBeLessThan(-0.9);
    expect(boss.st).toBe('stagger');
    expect(assassin.mem.revealT).toBeGreaterThanOrEqual(5.0);
    expect(spc.state().drumCd).toBeGreaterThan(5.0);

    // 5. Luring Feng Han onto Ice Floe #0 for 2.0s cracks & sinks it -> soaks Feng Han (-10% HP, frost off, 2.5s stagger)!
    boss.st = 'move';
    boss.pos.set(BAIMEN_WALLTOP_FLOES[0].x, 0, BAIMEN_WALLTOP_FLOES[0].z);
    const hpBeforeFloe = boss.hp;
    for (let i = 0; i < 130; i++) spc.update(1 / 60, false);
    expect(spc.state().floeStates[0]).toBe('sunk');
    expect(h.getStats().soakEvents).toEqual([true]);
    expect(hpBeforeFloe - boss.hp).toBe(Math.round(boss.maxHp * 0.10));
    expect(boss.poise).toBe(0);
    expect(boss.st).toBe('stagger');
    expect(boss.dur).toBeCloseTo(2.5, 1);
    expect(boss.a.act?.name).toBe('floodReel');
    for (let i = 0; i < 9; i++) boss.a.update(0.08);
    expect(boss.a.bones.shinR.rotation.x).toBeGreaterThan(0.5);
    expect(boss.mem.frostOffT).toBeGreaterThan(5.0);
    expect(grid.pitAt(boss.pos.x, boss.pos.z)).toBeFalsy();

    // Ice Floe #0 respawns after 4.5s back to 'ready'
    for (let i = 0; i < 300; i++) spc.update(1 / 60, false);
    expect(spc.state().floeStates[0]).toBe('ready');

    // 6. Drop Feng Han to 30% HP -> IMMEDIATE Phase 3 Final Surge (ZERO 6.0s impervious waiting barrier!)
    boss.st = 'move';
    boss.mem.mist = false;
    boss.hp = Math.floor(boss.maxHp * 0.30);
    boss.pos.set(2.0, 0, -4.90); // standing in North Transverse Channel surge lane
    const hpBeforeSurge = boss.hp;
    updateFoe(boss, world, 1 / 60);
    expect(boss.phase).toBe(3);
    expect(boss.mem.barrier ?? 0).toBe(0);
    expect(boss.inv).toBe(0);
    expect(bossGateFloor(boss)).toBe(0);
    expect(h.getStats().surgeTriggers).toBe(1);
    expect(spc.state().surgeState).toBe('warn');

    // Step 3.25s through 1.80s warning + 1.35s East->West Aftershock Wave -> soaks Feng Han again!
    for (let i = 0; i < 195; i++) spc.update(1 / 60, false);
    expect(h.getStats().soakEvents).toEqual([true, false]);
    expect(hpBeforeSurge - boss.hp).toBe(Math.round(boss.maxHp * 0.10));
    expect(boss.st).toBe('stagger');
    expect(spc.state().surgeState).toBe('idle');

    h.dispose();
  });

  it.each(BAIMEN_DRY_ANCHORS)('no idle escape on bastion (%s, %s), no forced relocation', (x, z) => {
    const h = makeBaimenHarness();
    h.heroPos.set(x, 0, z);
    const start = h.heroPos.clone(), foe = h.boss.pos.clone();
    h.spc.startShift();
    h.spc.skipShift();
    expect(h.spc.locksInput).toBe(false);
    for (let i = 0; i < 230; i++) h.spc.update(1 / 30, false);
    expect(h.spc.state().escapeHits).toBe(1);
    expect(h.heroPos).toEqual(start);
    expect(h.boss.pos).toEqual(foe);
    expect(h.getStats().escapeEvents).toEqual([false]);
    h.dispose();
  });

  it.each(['jump', 'dash'])('allows one timed %s to clear the crest, keeps early final surge', action => {
    const h = makeBaimenHarness();
    h.spc.startShift();
    h.spc.skipShift();
    h.spc.triggerAftershockSurge();
    for (let i = 0; i < 230; i++) {
      const distance = h.heroPos.z - (h.spc.state().crestAtHero ?? -99);
      const react = distance < 1.6 && distance > 0;
      h.world.heroY = react && action === 'jump' ? 1.1 : 0;
      h.world.heroDodge = react && action === 'dash';
      h.spc.update(1 / 30, false);
    }
    expect(h.getStats().escapeEvents).toEqual([true]);
    expect(h.spc.state().surgeState).toBe('warn');
    h.dispose();
  });
});

it('rematch omits the breach shot but still plays the full escape exactly once', () => {
  const h = makeBaimenHarness();
  try {
    const hero = h.heroPos.clone();
    h.spc.startShift(true);
    expect(h.spc.state()).toMatchObject({ shiftActive: false, shifted: true, damShattered: true, escapeActive: true, bandsFlooded: 0 });
    expect(h.spc.locksInput).toBe(false);
    expect(h.heroPos.equals(hero)).toBe(true);
    for (let i = 0; i < 456; i++) {
      if (i === 240) h.spc.startShift(true);
      h.spc.update(1 / 60, false);
    }
    expect(h.spc.state()).toMatchObject({ bandsFlooded: 3, escapeActive: false, escapeHits: 1 });
    expect(h.getStats().escapeEvents).toEqual([false]);
  } finally { h.dispose(); }
});
