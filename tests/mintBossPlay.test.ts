import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid, FLOOR, PIT } from '../src/present/asm/roomShape';
import { Solids } from '../src/present/act/solids';
import '../src/present/act/foes/ly_models';
import '../src/present/act/foes/ly_poses';
import { shatterYanHuArmor } from '../src/present/act/foes/ly_ai';
import { ROLE_AI } from '../src/present/act/foes/roles';
import { EDEFS, spawnFoe, updateFoe, bossGateFloor, type FoeWorld } from '../src/present/act/enemy';
import {
  MintSetpiece,
  MINT_CHAIN_BOLLARDS,
  MINT_HEAD_SUNK_POS,
} from '../src/present/act/mintSetpiece';
import mintSrc from '../src/present/act/mintSetpiece.ts?raw';
import { Input } from '../src/present/act/input';
import lyAiSrc from '../src/present/act/foes/ly_ai.ts?raw';

function makeMintHarness() {
  const m = MAP_BY_ID.mint;
  mapStage(m);
  const sp = mapShape(m);
  const grid = new FloorGrid(sp);
  const solids = new Solids();
  const root = new THREE.Group();
  const heroPos = new THREE.Vector3(-2.5, 0, 8.8);
  const boss = spawnFoe('ly_boss', new THREE.Vector3(0.0, 0, -9.2), heroPos);
  boss.yaw = 0;

  let navRefreshes = 0;
  const chainsBrokenEvents: number[] = [];
  let headHitBossCount = 0;
  let spawnReinforceCalls = 0;

  let spc: MintSetpiece;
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
    spawnReinforce: () => { spawnReinforceCalls++; return null; },
    onBossPhase2: f => {
      if (f.kind === 'ly_boss' && !spc.shifted) spc.startShift();
    },
    onMintBossStrike: (atk, origin, yaw, reach) => {
      spc.onBossStrike(atk, origin, yaw, reach);
    },
  };

  spc = new MintSetpiece({
    root,
    sp,
    grid,
    solids,
    blocks: {} as never,
    refreshNav: () => { navRefreshes++; },
    heroPos: () => heroPos,
    heroY: () => 0,
    heroDodging: () => false,
    placeHeroSafe: (x, z) => { heroPos.set(x, 0, z); },
    bossActor: () => boss.a,
    bossPos: () => (boss.st !== 'dead' ? boss.pos : null),
    placeBossSafe: (x, z) => { boss.pos.set(x, 0, z); boss.a.place(boss.pos, boss.yaw); },
    setHeroInv: () => {},
    onChainBroken: count => { chainsBrokenEvents.push(count); },
    onBronzeHeadHitBoss: () => {
      headHitBossCount++;
      shatterYanHuArmor(boss, world, true);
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
    getStats: () => ({ navRefreshes, chainsBrokenEvents, headHitBossCount, spawnReinforceCalls }),
    dispose: () => { spc.dispose(); boss.a.dispose(); },
  };
}

describe('Task 5 #1: Luoyang Mint (Yan Hu / ly_boss) progressive collapse & twin-chain bronze-head armor shatter', () => {
  it('removes legacy QTE prompt chain, z=+138 pit teleport, 30% minion shield, and preserves Yan Hu base stats', () => {
    expect(mintSrc).not.toContain('SetpieceQteChain');
    expect(mintSrc).not.toContain('mintQteChoreo');
    expect(mintSrc).not.toContain('mintChaseStages');
    expect(mintSrc).not.toContain('PIT_SHIFT_Z');
    expect(lyAiSrc).not.toContain('furnaceT');
    expect(lyAiSrc).not.toContain('barrier2Done');
    expect(EDEFS.ly_boss.hp).toBe(780);
    expect(EDEFS.ly_boss.poise).toBe(140);
    expect(EDEFS.ly_boss.speed).toBe(2.1);
  });

  it('plays Phase 1 armored -> 66% 3.2s in-place shift -> progressive slabs -> twin-chain sever -> bronze head armor shatter -> bare-chested Phase 3', () => {
    const h = makeMintHarness();
    const { spc, boss, world, grid, heroPos } = h;

    // 1. Phase 1 initial state: all 4 slab batches intact, chains cool, zero QTE HUD
    const st0 = spc.state();
    expect(st0.shifted).toBe(false);
    expect(st0.slabStates).toEqual(['intact', 'intact', 'intact', 'intact']);
    expect(st0.chainStates).toEqual(['cool', 'cool']);
    expect(st0.headState).toBe('perched');
    expect(spc.qteHudState()).toBeNull();

    // Frontal light attack against armored Yan Hu triggers heavy-armor guard (45% dmg); rear attack bypasses!
    const frontFrom = boss.pos.clone().add(new THREE.Vector3(0, 0, 2.5));
    const guarded = ROLE_AI.ly_boss.guard!(boss, 40, frontFrom, 'light');
    expect(boss.mem.armoredHit).toBe(1);
    expect(guarded).toBe(18); // Math.round(40 * 0.45)
    const backFrom = boss.pos.clone().add(new THREE.Vector3(0, 0, -2.5));
    expect(ROLE_AI.ly_boss.guard!(boss, 40, backFrom, 'light')).toBeUndefined();
    expect(bossGateFloor(boss)).toBe(Math.floor(boss.maxHp * 0.66));

    // Phase 1 chop rattles cool chains (foreshadowing) without severing
    spc.onBossStrike('chop', new THREE.Vector3(MINT_CHAIN_BOLLARDS[0][0], 0, MINT_CHAIN_BOLLARDS[0][1] + 1.0), Math.PI, 5.2);
    expect(spc.state().chainStates).toEqual(['cool', 'cool']);

    // 2. Drop Yan Hu to 65% HP -> triggers Phase 2 (KEEPS armor, ZERO impervious barrier!) & 3.20s in-place shift
    boss.hp = Math.floor(boss.maxHp * 0.65);
    updateFoe(boss, world, 1 / 60);
    expect(boss.phase).toBe(2);
    expect(boss.mem.barrier ?? 0).toBe(0);
    expect(boss.mem.armorBroken).toBeFalsy();
    expect(spc.shiftActive).toBe(true);
    expect(spc.qteHudState()).toBeNull();

    // Step 3.3s in-place shift: zero teleport off courtyard, Batch 0 sinks, both chains turn hot
    for (let i = 0; i < 200; i++) spc.update(1 / 60, false);
    const stShift = spc.state();
    expect(stShift.shiftActive).toBe(false);
    expect(stShift.shifted).toBe(true);
    expect(stShift.slabStates).toEqual(['sunk', 'intact', 'intact', 'intact']);
    expect(stShift.chainStates).toEqual(['hot', 'hot']);
    expect(Math.abs(heroPos.z)).toBeLessThan(20);
    expect(Math.abs(boss.pos.z)).toBeLessThan(20);

    // 3. Progressive shrinking arena: Batches 1 -> 2 -> 3 telegraph (2.2s) -> sink (0.8s) -> FloorGrid updates to PIT
    for (const expectedIdx of [1, 2, 3]) {
      expect(spc.triggerNextSlabBatch()).toBe(true);
      expect(spc.state().slabStates[expectedIdx]).toBe('telegraph');
      for (let i = 0; i < 195; i++) spc.update(1 / 60, false); // 3.25s covers 2.2s telegraph + 0.8s sink
      expect(spc.state().slabStates[expectedIdx]).toBe('sunk');
    }
    expect(spc.state().sunkBatches).toBe(4);
    expect(h.getStats().navRefreshes).toBeGreaterThanOrEqual(4);

    // Verify bridges & solid islands remain playable FLOOR while collapsed middle is molten PIT
    expect(grid.at(0, -9.2)).toBe(FLOOR);     // North deck
    expect(grid.at(0, 10.2)).toBe(FLOOR);     // South deck
    expect(grid.at(-6.86, 0.0)).toBe(FLOOR);  // West narrow stone bridge (col 7)
    expect(grid.at(6.86, 0.0)).toBe(FLOOR);   // East narrow stone bridge (col 14)
    expect(grid.at(0.0, -3.0)).toBe(PIT);     // Collapsed center-north molten sea

    // 4. Bait Yan Hu's axeChop near Left bollard -> severs Chain 1, bronze head tilts loose!
    const [bx0, bz0] = MINT_CHAIN_BOLLARDS[0];
    boss.pos.set(bx0 - 0.5, 0, bz0 + 1.8);
    const yaw0 = Math.atan2(bx0 - boss.pos.x, bz0 - boss.pos.z);
    spc.onBossStrike('chop', boss.pos.clone(), yaw0, 5.2);
    expect(spc.state().chainsBroken).toBe(1);
    expect(spc.state().headState).toBe('tilted');
    expect(h.getStats().chainsBrokenEvents).toEqual([1]);

    // 5. Bait Yan Hu near Right bollard -> severs Chain 2 -> Giant Bronze Head rolls & SMASHES his heavy armor!
    const [bx1, bz1] = MINT_CHAIN_BOLLARDS[1];
    boss.pos.set(bx1 - 0.6, 0, bz1 + 0.4);
    const yaw1 = Math.atan2(bx1 - boss.pos.x, bz1 - boss.pos.z);
    const hpBeforeHead = boss.hp;
    spc.onBossStrike('chop', boss.pos.clone(), yaw1, 5.2);
    expect(spc.state().chainsBroken).toBe(2);
    expect(spc.state().headState).toBe('telegraph');
    expect(h.getStats().chainsBrokenEvents).toEqual([1, 2]);

    // Step through 0.58s roll warning + 1.18s physical roll into center molten sea
    for (let i = 0; i < 120; i++) spc.update(1 / 60, false);

    const stEnd = spc.state();
    expect(stEnd.headState).toBe('sunk');
    expect(stEnd.headHitBoss).toBe(true);
    expect(stEnd.headPos[0]).toBeCloseTo(MINT_HEAD_SUNK_POS.x, 1);
    expect(stEnd.headPos[2]).toBeCloseTo(MINT_HEAD_SUNK_POS.z, 1);

    // Verify armor shatter climax rewards & bare-chested Phase 3
    expect(h.getStats().headHitBossCount).toBe(1);
    expect(boss.phase).toBe(3);
    expect(boss.mem.armorBroken).toBe(1);
    expect(hpBeforeHead - boss.hp).toBe(Math.round(boss.maxHp * 0.18));
    expect(boss.poise).toBe(0);
    expect(boss.st).toBe('stagger');
    expect(boss.dur).toBeCloseTo(3.5, 1);
    expect(boss.a.act?.name).toBe('mintCrush');
    for (let frame = 0; frame < 210; ++frame) {
      boss.a.update(1 / 60);
      expect(boss.a.chest().toArray().every(Number.isFinite)).toBe(true);
    }
    for (const boneName of ['armorChest', 'armorShL', 'armorShR', 'armorSkirt']) {
      const bone = boss.a.bones[boneName];
      if (bone) expect(bone.visible).toBe(false);
    }

    // Frontal light attacks now deal FULL unguarded damage (no armor sparks, no 30% gate clamp!)
    boss.st = 'move';
    boss.brokenT = 0;
    expect(ROLE_AI.ly_boss.guard!(boss, 40, boss.pos.clone().add(new THREE.Vector3(0, 0, 2.0)), 'light')).toBeUndefined();
    expect(boss.mem.armoredHit).toBe(0);
    expect(bossGateFloor(boss)).toBe(0);
    expect(h.getStats().spawnReinforceCalls).toBe(0);

    h.dispose();
  });

  it('leaves both fighters in place on an occupied slab and delays its warning until control returns', () => {
    const h = makeMintHarness();
    try {
      const { boss, heroPos, spc } = h;
      heroPos.set(0, 0, -5.88);
      const before = heroPos.clone();
      const bossBefore = boss.pos.clone();
      spc.startShift();
      expect(boss.a.act?.name).toBe('mintStomp');
      for (let i = 0; i < 200; ++i) {
        spc.update(1/60, false);
        boss.a.update(1/60);
        expect(boss.a.chest().toArray().every(Number.isFinite)).toBe(true);
      }
      expect(heroPos.equals(before)).toBe(true);
      expect(boss.pos.equals(bossBefore)).toBe(true);
      expect(spc.state().slabStates[0]).toBe('telegraph');
      expect(spc.shiftActive).toBe(false);
    } finally { h.dispose(); }
  });

  it('keeps the stomp after an isolated tap, then accepts a continuous skip hold', () => {
    const h = makeMintHarness();
    try {
      const { spc } = h, input = new Input();
      spc.startShift();
      const hold = { b: input.b, move: input.move, skipHeld: true };
      for (let i = 0; i < 40; i++) spc.update(1/60, false);
      spc.update(1/60, false, hold);
      spc.update(1/60, false);
      expect(spc.shiftActive).toBe(true);
      for (let i = 0; i < 24; i++) spc.update(1/60, false, hold);
      expect(spc.state()).toMatchObject({ shifted: true, shiftActive: false, chainStates: ['hot', 'hot'] });
    } finally { h.dispose(); }
  });

  it('only cuts in front, and never retargets the advertised lane on release', () => {
    const h = makeMintHarness();
    try {
      const { spc, boss, root } = h;
      expect(spc.severChain(0)).toBe(false);
      spc.startShift();
      spc.skipShift();
      const origin = new THREE.Vector3(1.65, 0, -9);
      spc.onBossStrike('chop', origin, 0, 5.2);
      expect(spc.state().chainsBroken).toBe(0);
      spc.onBossStrike('chop', origin, Math.PI, 5.2);
      const head = root.getObjectByName('mintColossusHead')!;
      const initial = head.position.clone();
      spc.update(1/60, false);
      expect(head.position.distanceTo(initial)).toBeLessThan(0.05);
      spc.severChain(1);
      const planned = spc.state().headPos;
      boss.pos.set(9, 0, 7);
      for (let i = 0; i < 120; ++i) spc.update(1/60, false);
      expect(spc.state().headHitBoss).toBe(false);
      expect(spc.state().headState).toBe('sunk');
      expect(spc.state().headPos).not.toEqual(planned);
    } finally { h.dispose(); }
  });

  it('never triggers a 30% impervious minion barrier and still shatters armor via hard-way fallback <= 32% HP', () => {
    const h = makeMintHarness();
    const { boss, world } = h;

    // Enter Phase 2 at 65% HP
    boss.hp = Math.floor(boss.maxHp * 0.65);
    updateFoe(boss, world, 1 / 60);
    expect(boss.phase).toBe(2);
    expect(boss.mem.barrier ?? 0).toBe(0);

    // Ignore chains completely and fight Yan Hu down to 30% HP -> hard-way shatter into Phase 3, ZERO minion barrier!
    boss.hp = Math.floor(boss.maxHp * 0.30);
    updateFoe(boss, world, 1 / 60);
    expect(boss.phase).toBe(3);
    expect(boss.mem.armorBroken).toBe(1);
    expect(boss.mem.barrier ?? 0).toBe(0);
    expect(h.getStats().spawnReinforceCalls).toBe(0);

    h.dispose();
  });
});

it('rematch restores the hot chains in place without staging the stomp', () => {
  const h = makeMintHarness();
  try {
    const hero = h.heroPos.clone(), boss = h.boss.pos.clone();
    h.spc.startShift(true);
    h.spc.startShift(true);
    expect(h.spc.state()).toMatchObject({ shiftActive: false, shifted: true, chainStates: ['hot', 'hot'], chainsBroken: 0 });
    expect(h.boss.a.act?.name).not.toBe('mintStomp');
    expect(h.heroPos.equals(hero)).toBe(true);
    expect(h.boss.pos.equals(boss)).toBe(true);
  } finally { h.dispose(); }
});
