import { describe, it, expect } from 'vitest';
import { MAP_BY_ID, mapShape, mapStage } from '../src/present/asm/roomMaps';
import { FloorGrid } from '../src/present/asm/roomShape';
import {
  AMBUSH_HEAR_DIST,
  AMBUSH_PASS_DIST,
  AMBUSH_LINGER_DIST,
  AMBUSH_LINGER_SEC,
  AMBUSH_FALLBACK_SEC,
  AMBUSH_WARN_SEC,
  AMBUSH_BREAK_MOUTH_DELAY,
  computePathDistField,
  wallFrontFarDist,
  createAmbushRuntime,
  stepAmbushRuntime,
  strikeAmbushWall,
  forceAmbushWall,
  hasUnfinishedAmbush,
  type AmbushWallSpec,
} from '../src/present/act/ambushLogic';

function makeSpecs(): AmbushWallSpec[] {
  return [
    {
      index: 0,
      rect: { x0: 10, x1: 12, z0: 4, z1: 10 },
      alleyDir: [-1, 0],
      inside: ['hj_blade', 'hj_hound'],
      mouth: [],
      frontFarDist: 8.0,
    },
    {
      index: 1,
      rect: { x0: -2, x1: 4, z0: -4, z1: -2 },
      alleyDir: [0, 1],
      inside: ['hj_mob'],
      mouth: ['hj_jar'],
      frontFarDist: 20.0,
    },
    {
      index: 2,
      rect: { x0: -6, x1: -4, z0: -16, z1: -10 },
      alleyDir: [-1, 0],
      inside: [],
      mouth: [],
      frontFarDist: 34.0,
    },
  ];
}

describe('ambushLogic (pure state machine & shortest-path distance)', () => {
  it('tracks quiet <-> heard transitions and intensity level = 1 - d / 6', () => {
    const rt = createAmbushRuntime(makeSpecs(), true);
    expect(rt.walls[0].state).toBe('quiet');
    expect(rt.walls[1].state).toBe('quiet');
    expect(rt.walls[2].state).toBe('inert');

    // Hero at 7 m away from wall 0 (x = 3, z = 7 -> rect x0=10 => d=7)
    stepAmbushRuntime(rt, { activeCombat: true, heroX: 3, heroZ: 7, heroPathDist: 1, aliveFoes: 2, pendingFoes: 0 }, 0.1);
    expect(rt.walls[0].state).toBe('quiet');
    expect(rt.walls[0].level).toBe(0);

    // Hero at 3 m away (x = 7, z = 7 -> d=3 => level = 0.5)
    stepAmbushRuntime(rt, { activeCombat: true, heroX: 7, heroZ: 7, heroPathDist: 4, aliveFoes: 2, pendingFoes: 0 }, 0.1);
    expect(rt.walls[0].state).toBe('heard');
    expect(rt.walls[0].discovered).toBe(true);
    expect(rt.walls[0].level).toBeCloseTo(1 - 3 / AMBUSH_HEAR_DIST, 5);

    // Hero walks back beyond 6 m -> returns to quiet, level = 0, discovered remains true
    stepAmbushRuntime(rt, { activeCombat: true, heroX: 2, heroZ: 7, heroPathDist: 1, aliveFoes: 2, pendingFoes: 0 }, 0.1);
    expect(rt.walls[0].state).toBe('quiet');
    expect(rt.walls[0].level).toBe(0);
    expect(rt.walls[0].discovered).toBe(true);
  });

  it('breaks preemptively on 3rd strike — including during the 0.7s warn window', () => {
    const rt = createAmbushRuntime(makeSpecs(), true);
    // Enter warn on wall 1 by passing it (heroPathDist >= 20 + 2.4)
    const warnEvs = stepAmbushRuntime(rt, { activeCombat: true, heroX: -4, heroZ: 0, heroPathDist: 23.0, aliveFoes: 2, pendingFoes: 0 }, 0.1);
    expect(warnEvs).toContainEqual({ kind: 'warn', wallIndex: 1, reason: 'passed' });
    expect(rt.walls[1].state).toBe('warn');

    // Advance 0.5 s inside the 0.7 s warn window
    const midEvs = stepAmbushRuntime(rt, { activeCombat: true, heroX: 1, heroZ: -1, heroPathDist: 23.0, aliveFoes: 2, pendingFoes: 0 }, 0.5);
    expect(midEvs).toHaveLength(0);
    expect(rt.walls[1].state).toBe('warn');

    // 3 strikes before warn expires -> still counts as preemptive break!
    expect(strikeAmbushWall(rt, 1)).toBeNull();
    expect(strikeAmbushWall(rt, 1)).toBeNull();
    const brk = strikeAmbushWall(rt, 1);
    expect(brk).toEqual({ kind: 'broken', wallIndex: 1, reason: 'break', inside: ['hj_mob'], mouth: ['hj_jar'] });
    expect(rt.walls[1].state).toBe('broken');
    expect(rt.pendingMouths).toHaveLength(1);
    expect(rt.pendingMouths[0].delay).toBeCloseTo(AMBUSH_BREAK_MOUTH_DELAY, 5);

    // Waiting 3.0 s fires delayed mouthReady
    const e1 = stepAmbushRuntime(rt, { activeCombat: true, heroX: 1, heroZ: -1, heroPathDist: 20, aliveFoes: 1, pendingFoes: 0 }, 2.5);
    expect(e1.filter(e => e.kind === 'mouthReady')).toHaveLength(0);
    const e2 = stepAmbushRuntime(rt, { activeCombat: true, heroX: 1, heroZ: -1, heroPathDist: 20, aliveFoes: 1, pendingFoes: 0 }, 0.6);
    expect(e2).toContainEqual({ kind: 'mouthReady', wallIndex: 1, kinds: ['hj_jar'], fromAhead: false });
  });

  it('triggers warn -> burst after 0.7s when passed by >= 2.4 m along path distance', () => {
    const rt = createAmbushRuntime(makeSpecs(), true);
    // Slightly below threshold (8.0 + 2.3 = 10.3 < 10.4): stays quiet/heard
    stepAmbushRuntime(rt, { activeCombat: true, heroX: 5, heroZ: 2, heroPathDist: 8.0 + AMBUSH_PASS_DIST - 0.1, aliveFoes: 2, pendingFoes: 0 }, 0.1);
    expect(rt.walls[0].state).not.toBe('warn');

    // At threshold (8.0 + 2.4 = 10.4): enters warn with reason 'passed'
    const ev1 = stepAmbushRuntime(rt, { activeCombat: true, heroX: 5, heroZ: 2, heroPathDist: 8.0 + AMBUSH_PASS_DIST, aliveFoes: 2, pendingFoes: 0 }, 0.1);
    expect(ev1).toContainEqual({ kind: 'warn', wallIndex: 0, reason: 'passed' });
    expect(rt.walls[0].state).toBe('warn');
    expect(rt.walls[0].level).toBe(0);

    // 0.69s later: still warn
    const ev2 = stepAmbushRuntime(rt, { activeCombat: true, heroX: 5, heroZ: 2, heroPathDist: 11, aliveFoes: 2, pendingFoes: 0 }, AMBUSH_WARN_SEC - 0.01);
    expect(ev2).toHaveLength(0);
    expect(rt.walls[0].state).toBe('warn');

    // +0.02s -> burst!
    const ev3 = stepAmbushRuntime(rt, { activeCombat: true, heroX: 5, heroZ: 2, heroPathDist: 11, aliveFoes: 2, pendingFoes: 0 }, 0.02);
    expect(ev3).toContainEqual({ kind: 'burst', wallIndex: 0, reason: 'passed', inside: ['hj_blade', 'hj_hound'], mouth: [] });
    expect(rt.walls[0].state).toBe('burst');
  });

  it('accumulates linger time within 3.0 m without resetting on leaving or striking', () => {
    const rt = createAmbushRuntime(makeSpecs(), true);
    // Spend 2.5 s within 3 m (d = 2.0 m)
    stepAmbushRuntime(rt, { activeCombat: true, heroX: 10 - AMBUSH_LINGER_DIST + 1.0, heroZ: 7, heroPathDist: 5, aliveFoes: 2, pendingFoes: 0 }, 2.5);
    expect(rt.walls[0].lingerT).toBeCloseTo(2.5, 5);
    expect(rt.walls[0].state).toBe('heard');

    // Walk away > 6 m -> lingerT does NOT reset
    stepAmbushRuntime(rt, { activeCombat: true, heroX: 0, heroZ: 7, heroPathDist: 2, aliveFoes: 2, pendingFoes: 0 }, 2.0);
    expect(rt.walls[0].lingerT).toBeCloseTo(2.5, 5);

    // Strike twice -> lingerT does NOT reset
    strikeAmbushWall(rt, 0);
    strikeAmbushWall(rt, 0);
    expect(rt.walls[0].lingerT).toBeCloseTo(2.5, 5);

    // Spend another 2.5 s within 3 m -> hits 5.0 s -> warn ('linger')
    const ev = stepAmbushRuntime(rt, { activeCombat: true, heroX: 8, heroZ: 7, heroPathDist: 5, aliveFoes: 2, pendingFoes: 0 }, AMBUSH_LINGER_SEC - 2.5);
    expect(ev).toContainEqual({ kind: 'warn', wallIndex: 0, reason: 'linger' });
    expect(rt.walls[0].state).toBe('warn');
  });

  it('fires fallback after 3.0s of empty arena and picks nearest wall by path distance (out-of-order safe)', () => {
    const rt = createAmbushRuntime(makeSpecs(), true);
    // Keep hero far (> 6 m) from all walls so linger/passed do not interfere
    // Arena has alive foes -> fallbackT stays 0
    stepAmbushRuntime(rt, { activeCombat: true, heroX: -20, heroZ: 20, heroPathDist: 5, aliveFoes: 1, pendingFoes: 0 }, 5.0);
    expect(rt.fallbackT).toBe(0);

    // Arena empty for 2.9 s -> no warn yet
    const e1 = stepAmbushRuntime(
      rt,
      { activeCombat: true, heroX: -20, heroZ: 20, heroPathDist: 5, aliveFoes: 0, pendingFoes: 0, wallDistToHero: i => (i === 1 ? 4.0 : 12.0) },
      AMBUSH_FALLBACK_SEC - 0.1,
    );
    expect(e1).toHaveLength(0);

    // +0.2 s -> picks wall 1 (nearest by path distance, even out of order!)
    const e2 = stepAmbushRuntime(
      rt,
      { activeCombat: true, heroX: -20, heroZ: 20, heroPathDist: 5, aliveFoes: 0, pendingFoes: 0, wallDistToHero: i => (i === 1 ? 4.0 : 12.0) },
      0.2,
    );
    expect(e2).toContainEqual({ kind: 'warn', wallIndex: 1, reason: 'fallback' });
    expect(rt.walls[1].state).toBe('warn');

    // Wall 1 bursts -> still unfinished because wall 0 hasn't opened yet
    const e3 = stepAmbushRuntime(
      rt,
      { activeCombat: true, heroX: -20, heroZ: 20, heroPathDist: 5, aliveFoes: 0, pendingFoes: 0 },
      AMBUSH_WARN_SEC + 0.05,
    );
    expect(e3.some(e => e.kind === 'burst' && e.wallIndex === 1)).toBe(true);
    expect(hasUnfinishedAmbush(rt)).toBe(true);

    // Wall 0 forced break -> now all occupied walls released, unfinished becomes false
    const b0 = forceAmbushWall(rt, 0, 'break');
    expect(b0?.kind).toBe('broken');
    expect(hasUnfinishedAmbush(rt)).toBe(false);

    // Re-forcing or re-striking already released wall never double-fires
    expect(forceAmbushWall(rt, 0, 'burst')).toBeNull();
    expect(strikeAmbushWall(rt, 1)).toBeNull();
  });

  it('stays completely inactive outside combat or when active=false', () => {
    const inactive = createAmbushRuntime(makeSpecs(), false);
    expect(inactive.active).toBe(false);
    expect(inactive.walls.every(w => w.state === 'inert')).toBe(true);
    expect(hasUnfinishedAmbush(inactive)).toBe(false);

    const active = createAmbushRuntime(makeSpecs(), true);
    const ev = stepAmbushRuntime(active, { activeCombat: false, heroX: 9, heroZ: 7, heroPathDist: 50, aliveFoes: 0, pendingFoes: 0 }, 10);
    expect(ev).toHaveLength(0);
    expect(active.walls[0].state).toBe('quiet');
    expect(active.walls[0].lingerT).toBe(0);
  });

  it('computes strictly increasing shortest-path distances along the real hj_alley Z-corridor', () => {
    const m = MAP_BY_ID['hj_alley'];
    mapStage(m);
    const sp = mapShape(m);
    const grid = new FloorGrid(sp);
    const field = computePathDistField(grid, sp.enter[0], sp.enter[1]);
    expect(field.at(sp.enter[0], sp.enter[1])).toBeCloseTo(0, 3);

    const ambushPts = sp.fixed!.encounter!.ambushWalls!;
    const rects = ambushPts.map(([ax, az]) =>
      sp.fixed!.closed.find(q => q.kind === 'hollow' && ax >= q.x0 && ax <= q.x1 && az >= q.z0 && az <= q.z1)!,
    );
    const dirs: Array<[number, number]> = [[-1, 0], [0, 1], [-1, 0]];
    const d0 = wallFrontFarDist(field, rects[0], dirs[0]);
    const d1 = wallFrontFarDist(field, rects[1], dirs[1]);
    const d2 = wallFrontFarDist(field, rects[2], dirs[2]);

    expect(d0).toBeGreaterThan(5);
    expect(d1).toBeGreaterThan(d0 + 6);
    expect(d2).toBeGreaterThan(d1 + 8);
  });
});
