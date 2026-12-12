import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid, FLOOR, PIT } from '../src/present/asm/roomShape';
import { Solids } from '../src/present/act/solids';
import { Hero } from '../src/present/act/hero';
import { FINE_WHITE } from '../src/present/act/heroineFine';
import '../src/present/act/foes/xp_models';
import '../src/present/act/foes/xp_poses';
import { revealFengHanByDrum, soakFengHanByFlood } from '../src/present/act/foes/xp_ai';
import { EDEFS, spawnFoe, updateFoe, bossGateFloor, type FoeWorld } from '../src/present/act/enemy';
import {
  BaimenSetpiece,
  BAIMEN_DRUM_POS,
  BAIMEN_PAVILION_DRUM,
  evalHeroRoute,
  BAIMEN_DRY_ANCHORS,
} from '../src/present/act/baimenSetpiece';
import { P2_OCTAGON_LAYOUT, P2_OFFSET_Z } from '../src/present/act/baimenChaseStages';
import type { SetpieceQteInputSnap } from '../src/present/act/setpieceQte';
import baimenSrc from '../src/present/act/baimenSetpiece.ts?raw';
import xpAiSrc from '../src/present/act/foes/xp_ai.ts?raw';

// The headless harness has no renderer particle buffers.
vi.mock('../src/present/fx/skillFx', async original => ({
  ...await original<typeof import('../src/present/fx/skillFx')>(), fxAfterimage: vi.fn(), fxGather: vi.fn(),
}));

function makeBaimenHarness(hero?: Hero) {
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
    heroActor: () => hero?.a ?? null,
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

function controls(moveX = 0, action = ''): SetpieceQteInputSnap {
  const btn = (name: string) => ({ down: name === action, pressed: name === action, held: 0, released: false });
  return {
    move: { x: moveX, y: 0 }, skipHeld: action === 'skip',
    b: { jump: btn('jump'), dash: btn('dash'), attack: btn('attack'), special: btn('special'), ult: btn('ult') },
  };
}

describe('Xiapi chase and pavilion battle', () => {
  it('刘白撑车沿和断梁时左手接触支点，路线和骨架不重复抬升', () => {
    const actor = new Hero(new THREE.Vector3(), FINE_WHITE);
    const h = makeBaimenHarness(actor);
    try {
      h.spc.startShift();
      for (const [t, x, y, z] of [[6.92, .68, .855, 44.1], [12.44, .85, .87, 99.1]]) {
        h.spc.freezeShiftAt(t);
        h.spc.update(0, false);
        actor.a.root.updateMatrixWorld(true);
        const palm = actor.a.bones.handL!.localToWorld(new THREE.Vector3(0,-.14,0));
        expect(Math.abs(palm.x-x)).toBeLessThan(.44);
        expect(Math.abs(palm.y-y)).toBeLessThan(.10);
        expect(Math.abs(palm.z-z)).toBeLessThan(.32);
        h.spc.freezeShiftAt(t+.06);
        expect(actor.a.body.position.y).toBeLessThan(.96);
      }
    } finally { h.dispose(); actor.a.dispose(); }
  });

  it('keeps forward travel continuous through all four stages and leaves evasions to the player', () => {
    const h = makeBaimenHarness();
    try {
      const stages = new Set<number>();
      h.spc.startShift();
      let prev = h.heroPos.clone(), maxHeight = 0;
      while (h.spc.shiftActive && h.spc.shiftT < 21) {
        const t = h.spc.shiftT;
        const action = t >= 1.55 && t < 1.60 ? 'jump' : t >= 3.24 && t < 3.29 ? 'dash' :
          t >= 13.08 && t < 13.13 ? 'attack' : '';
        h.spc.update(1 / 30, false, controls(t > 7.5 && t < 8.35 ? 1 : 0, action));
        const state = h.spc.state();
        stages.add(state.activeStage);
        expect(h.spc.qteHudState()?.targetBtn ?? null).toBeNull();
        expect(h.spc.tryHitDrumPoint(BAIMEN_DRUM_POS.x, BAIMEN_DRUM_POS.z, 0)).toBe(false);
        const actual = h.heroPos.clone();
        if (state.shifted) actual.z += P2_OFFSET_Z;
        expect(actual.distanceTo(prev)).toBeLessThan(1.2);
        prev = actual;
        if (t >= 1.55 && t < 2.15) maxHeight = Math.max(maxHeight, state.heroPos[1]);
        if (t >= 8.0 && t < 8.2) expect(state.heroPos[0]).toBeLessThan(evalHeroRoute(state.shiftT).x - 1);
      }
      expect(stages).toEqual(new Set([1, 2, 3, 4]));
      expect(maxHeight).toBeGreaterThan(1.3);
      expect(h.spc.state()).toMatchObject({ shiftT: 20.6, clears: 4, grazes: 0, shifted: true });
    } finally { h.dispose(); }
  });

  it('keeps Feng Han base stats and has no mandatory input chain or barrier', () => {
    expect(baimenSrc).not.toContain('SetpieceQteChain');
    expect(xpAiSrc).not.toContain('bossBarrierFx');
    expect(xpAiSrc).not.toContain('shatterBossBarrier');
    expect(xpAiSrc).not.toContain('barrier2Done');
    expect(EDEFS.xp_boss.hp).toBe(720);
    expect(EDEFS.xp_boss.poise).toBe(95);
    expect(EDEFS.xp_boss.speed).toBe(2.7);
  });

  it('runs the chase unassisted and resumes the live fight with sonar, ice and the 30% surge', () => {
    const h = makeBaimenHarness();
    const { spc, boss, world, grid, heroPos } = h;

    // 1. Phase 1 initial state: all channels intact, floes hidden, zero QTE HUD
    const st0 = spc.state();
    expect(st0.shifted).toBe(false);
    expect(st0.damShattered).toBe(false);
    expect(st0.floeStates).toEqual(['hidden', 'hidden', 'hidden', 'hidden', 'hidden']);
    expect(spc.qteHudState()).toBeNull();
    expect(bossGateFloor(boss)).toBe(Math.floor(boss.maxHp * 0.65));

    // Phase 1 War-Drum foreshadowing: striking drum rings golden resonance without locking Phase-2 cooldown
    const drumStrikeFrom = BAIMEN_DRUM_POS.clone().add(new THREE.Vector3(0, 0, 1.35));
    expect(spc.tryHitDrumArc(drumStrikeFrom, Math.PI, 2.4, 0.9)).toBe(true);
    expect(h.getStats().drumEvents).toEqual([false]);
    expect(spc.state().drumCd).toBe(0);

    // 2. Drop Feng Han to 65% HP -> Phase 2 (ZERO impervious barrier!) + the continuous chase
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
    for (let i = 0; i < 619; i++) spc.update(1 / 30, false);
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
    expect(stP2.activeStage).toBe(4);
    expect(h.getStats().escapeEvents).toEqual([false]);
    expect(stP2.escapeHits).toBe(1);
    expect(h.getStats().navRefreshes).toBeGreaterThanOrEqual(3);
    expect(stP2.floeStates).toEqual(['ready', 'ready', 'ready', 'ready', 'ready']);

    for (const [x, z] of BAIMEN_DRY_ANCHORS) expect(grid.at(x,z)).toBe(FLOOR);
    expect(grid.at(5, -8)).toBe(PIT);
    expect(grid.pitAt(5, -8)).toBe('water');
    for (const fl of P2_OCTAGON_LAYOUT.floes) {
      expect(grid.at(fl.x, fl.z)).toBe(FLOOR);
      expect(spc.onIceFloe(fl.x, fl.z)).toBe(true);
    }
    expect(spc.tryHitDrumPoint(BAIMEN_DRUM_POS.x, BAIMEN_DRUM_POS.z, 0)).toBe(false);
    drumStrikeFrom.copy(BAIMEN_PAVILION_DRUM).add(new THREE.Vector3(0, 0, 1.35));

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
    boss.pos.set(P2_OCTAGON_LAYOUT.floes[0].x, 0, P2_OCTAGON_LAYOUT.floes[0].z);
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

  it('reaches the same board and actors on skip and repeat, with no scene re-entry', () => {
    for (const repeat of [false, true]) {
      const h = makeBaimenHarness();
      try {
        h.spc.startShift(repeat);
        if (!repeat) {
          for (let i = 0; i < 225; i++) h.spc.update(1 / 30, false);
          expect(h.spc.state().activeStage).toBe(2);
          for (let i = 0; i < 19; i++) h.spc.update(1 / 30, false, controls(0, 'skip'));
        }
        expect(h.spc.state()).toMatchObject({ shifted: true, shiftActive: false, activeStage: 4, damShattered: true });
        expect(h.spc.locksInput).toBe(false);
        expect(h.spc.onIceFloe(0, -8.5)).toBe(true);
        expect(h.heroPos.x).toBeCloseTo(P2_OCTAGON_LAYOUT.heroStand[0]);
        expect(h.heroPos.z).toBeCloseTo(P2_OCTAGON_LAYOUT.heroStand[1]);
        expect(h.boss.pos.x).toBeCloseTo(P2_OCTAGON_LAYOUT.bossStand[0]);
        expect(h.boss.pos.z).toBeCloseTo(P2_OCTAGON_LAYOUT.bossStand[1]);
        const count = h.solids.list.filter(s => s.on).length;
        expect(count).toBe(P2_OCTAGON_LAYOUT.solids.length + 1);
        expect(h.solids.list.some(s => s.on && s.x === BAIMEN_PAVILION_DRUM.x && s.z === BAIMEN_PAVILION_DRUM.z)).toBe(true);
        h.spc.startShift(true);
        h.spc.skipShift();
        expect(h.solids.list.filter(s => s.on).length).toBe(count);
        h.heroPos.set(0, 0, 13.2);
        for (let i = 0; i < 180; i++) h.spc.update(1 / 30, false);
        expect(h.heroPos.toArray()).toEqual([0, 0, 13.2]);
        expect(h.getStats().escapeEvents).toEqual([false]);
      } finally { h.dispose(); }
    }
  });

  it.each(['jump', 'dash'])('allows one timed %s to clear the crest, keeps early final surge', action => {
    const h = makeBaimenHarness();
    h.spc.startShift(true);
    h.spc.triggerAftershockSurge();
    for (let i = 0; i < 168; i++) {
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
