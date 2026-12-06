import { describe, it, expect } from 'vitest';
import {
  createEncounterRuntime,
  encounterPlanOf,
  supplementWaveRanged,
  assignWave0Posts,
  shouldReleasePost,
  postHoldSteer,
  clampToPost,
  checkCrossLine,
  stepEnemyBridge,
  pickBridgeCutter,
  pickPostBankCutter,
  stepBridgeCutterPatience,
  createRevealState,
  stepRevealCam,
  pickEncounterEntrySide,
  createIndoorDoorQueue,
  pickIndoorDoorSide,
  reserveIndoorDoorSlot,
  INDOOR_DOOR_MAX_ABREAST,
  INDOOR_DOOR_QUEUE_GAP,
  RANGED_POST_MAX_DIST,
  ENEMY_BRIDGE_DELAY,
  type FoeClassifier,
  type EncounterPlan,
} from '../src/present/act/encounters';
import { ROOM_MAPS, mapStage, mapShape } from '../src/present/asm/roomMaps';
import { pickRopePostTarget } from '../src/present/act/hero';

const mockClassify: FoeClassifier = (raw) => {
  const elite = raw.endsWith('*');
  const k = elite ? raw.slice(0, -1) : raw;
  return {
    ranged: k === 'hj_archer' || k === 'hj_taoist' || k === 'hj_jar',
    elite,
    boss: k === 'hj_boss',
  };
};

describe('encounters pure logic', () => {
  describe('supplementWaveRanged (needRanged)', () => {
    it('replaces trailing non-elite melee when ranged count is below n, keeping total count', () => {
      const wave = ['hj_blade', 'hj_archer', 'hj_sickle', 'hj_mob'];
      const out = supplementWaveRanged(wave, { n: 2, kind: 'hj_archer' }, mockClassify);
      expect(out).toEqual(['hj_blade', 'hj_archer', 'hj_sickle', 'hj_archer']);
      expect(out.length).toBe(wave.length);
    });

    it('leaves wave untouched when ranged count already meets n', () => {
      const wave = ['hj_blade', 'hj_archer', 'hj_taoist', 'hj_mob'];
      const out = supplementWaveRanged(wave, { n: 2, kind: 'hj_archer' }, mockClassify);
      expect(out).toEqual(wave);
    });

    it('never replaces elite melee foes', () => {
      const wave = ['hj_blade*', 'hj_brute*', 'hj_archer', 'hj_mob'];
      // 3 melee (2 elites + 1 non-elite) -> replaces hj_mob only, leaving both elites intact
      const out = supplementWaveRanged(wave, { n: 3, kind: 'hj_archer' }, mockClassify);
      expect(out).toEqual(['hj_blade*', 'hj_brute*', 'hj_archer', 'hj_archer']);

      // All melee are elites -> cannot replace any
      const allElites = ['hj_blade*', 'hj_brute*', 'hj_hound*', 'hj_archer'];
      const out2 = supplementWaveRanged(allElites, { n: 2, kind: 'hj_archer' }, mockClassify);
      expect(out2).toEqual(allElites);
    });

    it('never reduces melee count below 2', () => {
      const wave = ['hj_blade', 'hj_sickle', 'hj_mob']; // 0 ranged, 3 melee
      const out = supplementWaveRanged(wave, { n: 3, kind: 'hj_archer' }, mockClassify);
      // Only 1 melee can be swapped so 2 melee remain
      expect(out).toEqual(['hj_blade', 'hj_sickle', 'hj_archer']);
      expect(out.filter(k => !mockClassify(k).ranged).length).toBe(2);
    });

    it('preserves total enemy count in all cases', () => {
      for (const w of [
        ['hj_blade', 'hj_mob'],
        ['hj_blade', 'hj_sickle', 'hj_mob', 'hj_hound'],
        ['hj_blade*', 'hj_archer', 'hj_sickle', 'hj_mob'],
      ]) {
        const out = supplementWaveRanged(w, { n: 2, kind: 'hj_archer' }, mockClassify);
        expect(out.length).toBe(w.length);
      }
    });
  });

  describe('assignWave0Posts', () => {
    it('fills ranged posts closest to crossRow first and gives melee posts varied facing angles', () => {
      const plan: EncounterPlan = {
        def: { needRanged: { n: 2, kind: 'hj_archer' }, crossRow: 9 },
        crossZ: -2.0,
        posts: [
          { kind: 'ranged', x: -8, z: -6.0 }, // 4m from crossZ
          { kind: 'ranged', x: 0, z: -2.5 },  // 0.5m from crossZ (closest!)
          { kind: 'ranged', x: 8, z: -4.0 },  // 2m from crossZ (2nd closest!)
          { kind: 'melee', x: -4, z: 6.0 },
          { kind: 'melee', x: 2, z: 7.0 },
          { kind: 'melee', x: 6, z: 8.0 },
        ],
      };
      const res = assignWave0Posts(
        ['hj_blade', 'hj_taoist', 'hj_sickle', 'hj_mob'],
        plan,
        [0, 14],
        mockClassify,
      );
      expect(res.overflow).toEqual([]);
      const rangedStaged = res.staged.filter(s => s.postKind === 'ranged');
      const meleeStaged = res.staged.filter(s => s.postKind === 'melee');
      expect(rangedStaged.length).toBe(2);
      expect(meleeStaged.length).toBe(2);
      // Closest to crossZ (-2.0) filled first: postIndex 1 (z=-2.5), then postIndex 2 (z=-4.0)
      expect(rangedStaged.map(s => s.postIndex)).toEqual([1, 2]);
      // Ranged posts face toward hero enterAt [0, 14] (positive z -> yaw near 0)
      for (const rs of rangedStaged) {
        expect(Math.cos(rs.yaw)).toBeGreaterThan(0.5);
        expect(rs.tether).toEqual({ x: rs.x, z: rs.z, maxDist: RANGED_POST_MAX_DIST, hold: true });
      }
      // Melee posts do not all share the exact same yaw
      expect(Math.abs(meleeStaged[0].yaw - meleeStaged[1].yaw)).toBeGreaterThan(0.2);
    });

    it('puts excess enemies beyond available posts into overflow without duplication', () => {
      const plan: EncounterPlan = {
        def: {},
        crossZ: 0,
        posts: [{ kind: 'ranged', x: 0, z: -3 }, { kind: 'melee', x: 0, z: 5 }],
      };
      const res = assignWave0Posts(['hj_blade', 'hj_archer', 'hj_mob', 'hj_taoist'], plan, [0, 12], mockClassify);
      expect(res.staged.length).toBe(2);
      expect(res.overflow.length).toBe(2);
      const allIndices = [...res.staged.map(s => s.waveIndex), ...res.overflow.map(o => o.waveIndex)].sort((a, b) => a - b);
      expect(allIndices).toEqual([0, 1, 2, 3]);
    });
  });

  describe('ranged post holding & release', () => {
    it('clamps walking ranged foe within 1.2 m of post and steers back when drifting', () => {
      const tether = { x: 2, z: -4, maxDist: 1.2, hold: true };
      const inside = clampToPost(2.5, -4.3, tether);
      expect(inside.clamped).toBe(false);
      const outside = clampToPost(5.0, -4.0, tether);
      expect(outside.clamped).toBe(true);
      expect(Math.hypot(outside.x - tether.x, outside.z - tether.z)).toBeCloseTo(1.2, 5);

      const steerNear = postHoldSteer(2.1, -4.0, tether);
      expect(steerNear.dx).toBe(0);
      expect(steerNear.dz).toBe(0);
      const steerFar = postHoldSteer(3.1, -4.0, tether);
      expect(steerFar.dx).toBeLessThan(-0.9);
    });

    it('releases post only when hero is on connected ground within 6 m OR foe is hit by melee', () => {
      const tether = { x: 0, z: -4, maxDist: 1.2, hold: true };
      // Across trench (not connected), even within 6 m -> stays holding
      expect(shouldReleasePost(tether, 0, -4, 0, 1, false, false)).toBe(false);
      // Connected but > 6 m away -> stays holding
      expect(shouldReleasePost(tether, 0, -4, 0, 3, true, false)).toBe(false);
      // Connected and <= 6 m -> releases
      expect(shouldReleasePost(tether, 0, -4, 0, 1.5, true, false)).toBe(true);
      // Hit by melee regardless of distance/connectivity -> releases
      expect(shouldReleasePost(tether, 0, -4, 0, 8, false, true)).toBe(true);
    });
  });

  describe('crossRow wave trigger', () => {
    it('triggers next wave exactly once when hero steps onto ground at or north of crossZ', () => {
      const rt = createEncounterRuntime({
        id: 'test', closed: [], sunk: [], exits: [], covers: [], props: [], marks: [], stages: 1,
        encounter: { def: { crossRow: 9 }, crossZ: 0 },
      })!;
      // Still south of crossZ
      expect(checkCrossLine(rt, 0, 2, 2.5, true, true).trigger).toBe(false);
      // Airborne over crossZ -> does not trigger until standing on ground
      expect(checkCrossLine(rt, 0, 2, -0.5, false, false).trigger).toBe(false);
      // Lands on ground at/north of crossZ -> triggers wave 1!
      const r1 = checkCrossLine(rt, 0, 2, -0.5, true, true);
      expect(r1).toEqual({ trigger: true, nextWave: 1 });
      // Second call never triggers again
      expect(checkCrossLine(rt, 0, 2, -2.0, true, true).trigger).toBe(false);
    });

    it('does not double-trigger when wave 1 was already advanced by same-frame wave clear', () => {
      const rt = createEncounterRuntime({
        id: 'test', closed: [], sunk: [], exits: [], covers: [], props: [], marks: [], stages: 1,
        encounter: { def: { crossRow: 9 }, crossZ: 0 },
      })!;
      rt.triggeredWaves.add(1);
      expect(checkCrossLine(rt, 0, 2, -1.0, true, true).trigger).toBe(false);
    });
  });

  describe('enemyBridge timer & cutter picker', () => {
    it('triggers after 2.5 s of blocked melee foes and resets if path opens', () => {
      const rt = createEncounterRuntime({
        id: 'test', closed: [], sunk: [], exits: [], covers: [], props: [], marks: [], stages: 1,
        encounter: { def: { enemyBridge: true } },
      })!;
      expect(stepEnemyBridge(rt, 1.5, true, true, true)).toBe(false);
      expect(rt.noPathT).toBeCloseTo(1.5, 5);
      // Path temporarily opens -> resets timer
      expect(stepEnemyBridge(rt, 0.1, true, false, true)).toBe(false);
      expect(rt.noPathT).toBe(0);
      // Blocked again for 2.5s
      expect(stepEnemyBridge(rt, 1.2, true, true, true)).toBe(false);
      expect(stepEnemyBridge(rt, 0.4, true, true, false)).toBe(false); // hero mid-air pauses timer without reset
      expect(stepEnemyBridge(rt, ENEMY_BRIDGE_DELAY - 1.2, true, true, true)).toBe(true);
      // Only drops once
      expect(stepEnemyBridge(rt, 3.0, true, true, true)).toBe(false);
    });

    it('picks closest melee foe to rope post and only swings if within 6 m', () => {
      const near = pickBridgeCutter([{ id: 'a', x: 5, z: 0 }, { id: 'b', x: 12, z: 0 }], 0, 0);
      expect(near?.foe.id).toBe('a');
      expect(near?.shouldSwing).toBe(true);

      const far = pickBridgeCutter([{ id: 'a', x: 8, z: 0 }], 0, 0);
      expect(far?.foe.id).toBe('a');
      expect(far?.shouldSwing).toBe(false);
    });

    it('pickPostBankCutter: prefers closest alive melee on the post bank, ignoring opposite-bank foes', () => {
      const cands = [
        { uid: 1, x: 0.5, z: 4, ranged: false, onPostBank: false }, // opposite bank, closer in raw Euclidean dist — must NOT be chosen
        { uid: 2, x: 2.0, z: -2, ranged: true, onPostBank: true },  // same bank archer, closer
        { uid: 3, x: 6.0, z: -2, ranged: false, onPostBank: true }, // same bank melee — preferred over archer
        { uid: 4, x: 11.0, z: -2, ranged: false, onPostBank: true }, // same bank melee, farther
      ];
      expect(pickPostBankCutter(cands, 0, -2)?.uid).toBe(3);
      // Excluding timed-out uid 3 falls back to next closest same-bank melee (uid 4)
      expect(pickPostBankCutter(cands, 0, -2, new Set([3]))?.uid).toBe(4);
    });

    it('pickPostBankCutter: falls back to closest same-bank archer when no melee is on the post bank', () => {
      const cands = [
        { uid: 1, x: 0, z: 5, ranged: false, onPostBank: false }, // opposite bank melee — excluded
        { uid: 2, x: 8, z: -2, ranged: true, onPostBank: true },  // same bank archer farther
        { uid: 3, x: 3, z: -2, ranged: true, onPostBank: true },  // same bank archer closer
      ];
      expect(pickPostBankCutter(cands, 0, -2)?.uid).toBe(3);
    });

    it('pickPostBankCutter: returns null when nobody is alive on the post bank', () => {
      const cands = [
        { uid: 1, x: 0, z: 4, ranged: false, onPostBank: false },
        { uid: 2, x: 2, z: 5, ranged: true, onPostBank: false },
      ];
      expect(pickPostBankCutter(cands, 0, -2)).toBeNull();
      expect(pickPostBankCutter([], 0, -2)).toBeNull();
    });

    it('stepBridgeCutterPatience: does not replace a cutter that keeps closing in toward the post', () => {
      const bc = { waitT: 0, totalT: 0, bestDist: 12.0 };
      let replaced = false;
      // Walks steadily at 1.2 m/s for 8 s (12 m -> 2.4 m): well past 6 s, but closing in every 0.3 m
      for (let i = 1; i <= 80; i++) {
        const dist = 12.0 - i * 0.12;
        if (stepBridgeCutterPatience(bc, dist, 0.1)) { replaced = true; break; }
      }
      expect(replaced).toBe(false);
      expect(bc.totalT).toBeCloseTo(8.0, 4);
      expect(bc.waitT).toBeLessThan(1.0);
    });

    it('stepBridgeCutterPatience: replaces a cutter stuck in place after 6 s without >= 0.3 m progress', () => {
      const bc = { waitT: 0, totalT: 0, bestDist: 7.5 };
      let replacedAt = -1;
      for (let i = 1; i <= 30; i++) {
        // Oscillates within 0.2 m of 7.5 m -> never achieves >= 0.3 m progress
        const dist = 7.5 - (i % 2) * 0.2;
        if (stepBridgeCutterPatience(bc, dist, 0.25)) { replacedAt = +(i * 0.25).toFixed(2); break; }
      }
      expect(replacedAt).toBeCloseTo(6.0, 2);
    });

    it('stepBridgeCutterPatience: replaces a cutter creeping too slowly once total time exceeds 14 s', () => {
      const bc = { waitT: 0, totalT: 0, bestDist: 15.0 };
      let replacedAt = -1;
      // Creeps only 0.4 m every 2.0 s (resets 6 s stall timer repeatedly, but hits 14 s hard cap)
      for (let i = 1; i <= 64; i++) {
        const dist = 15.0 - Math.floor(i / 8) * 0.4;
        if (stepBridgeCutterPatience(bc, dist, 0.25)) { replacedAt = +(i * 0.25).toFixed(2); break; }
      }
      expect(replacedAt).toBeCloseTo(14.0, 2);
      expect(bc.waitT).toBeLessThan(6.0);
    });
  });

  describe('reveal camera easing & entry side', () => {
    it('starts smoothly at reveal cell and settles onto hero target with zero jump', () => {
      const rev = createRevealState(2, -8, 0.2, 1.0);
      const p0 = stepRevealCam(rev, 0, 0, 10);
      expect(p0).toEqual({ x: 2, z: -8, done: false });
      const pHold = stepRevealCam(rev, 0.15, 0, 10);
      expect(pHold).toEqual({ x: 2, z: -8, done: false });
      const pMid = stepRevealCam(rev, 0.45, 0, 10); // t=0.6 -> u=0.5 -> e=0.5
      expect(pMid.x).toBeCloseTo(1, 5);
      expect(pMid.z).toBeCloseTo(1, 5);
      expect(pMid.done).toBe(false);
      const pEnd = stepRevealCam(rev, 0.5, 0, 10);
      expect(pEnd).toEqual({ x: 0, z: 10, done: true });
    });

    it('cycles encounter entry sides deterministically', () => {
      const from: Array<'back' | 'left' | 'right'> = ['back', 'left', 'right'];
      expect(pickEncounterEntrySide(from, 0, 1)).toBe('left');
      expect(pickEncounterEntrySide(from, 1, 1)).toBe('right');
      expect(pickEncounterEntrySide(from, 2, 1)).toBe('back');
      expect(pickEncounterEntrySide(undefined, 0, 1)).toBeNull();
    });
  });

  describe('legacy non-encounter map invariance', () => {
    it('all maps without `encounter` return null from encounter hooks without mutating behavior', () => {
      const legacyMaps = ROOM_MAPS.filter(m => !m.encounter);
      expect(legacyMaps.length).toBeGreaterThanOrEqual(64);
      // Spot-check parsing via mapStage + mapShape on several legacy maps
      for (const id of ['crossroads', 'courtyards', 'ly_bridge', 'cx_garden']) {
        const m = ROOM_MAPS.find(x => x.id === id)!;
        mapStage(m);
        const sp = mapShape(m);
        expect(encounterPlanOf(sp.fixed)).toBeNull();
        expect(createEncounterRuntime(sp.fixed)).toBeNull();
        expect(sp.fixed?.posts).toBeUndefined();
      }
    });

    it('assigns strongest melee / elite to the priority melee post closest to priorityMeleeNear while keeping default unchanged', () => {
      const m = ROOM_MAPS.find(x => x.id === 'hj_mill')!;
      mapStage(m);
      const sp = mapShape(m);
      const plan = encounterPlanOf(sp.fixed)!;
      expect(plan).not.toBeNull();
      const wheel = sp.fixed!.marks.find(mk => mk.kind === 'wheel')!;
      const classify = (k: string) => ({
        ranged: k.includes('archer'),
        elite: k.endsWith('*'),
        boss: false,
        strength: k.includes('brute') ? 115 : k.includes('blade') ? 48 : 20,
      });
      const wave = ['hj_mob', 'hj_blade', 'hj_brute', 'hj_blade*', 'hj_archer', 'hj_archer'];
      const withPrio = assignWave0Posts(wave, plan, sp.enter, classify, { priorityMeleeNear: [wheel.x, wheel.z] });
      const wheelGuard = withPrio.staged
        .filter(s => s.postKind === 'melee')
        .sort((a, b) => Math.hypot(a.x - wheel.x, a.z - wheel.z) - Math.hypot(b.x - wheel.x, b.z - wheel.z))[0];
      expect(wheelGuard.rawKind).toBe('hj_blade*');

      // Without elite, highest strength melee (hj_brute) takes the guard post
      const waveNoElite = ['hj_mob', 'hj_blade', 'hj_brute', 'hj_mob', 'hj_archer', 'hj_archer'];
      const withPrio2 = assignWave0Posts(waveNoElite, plan, sp.enter, classify, { priorityMeleeNear: [wheel.x, wheel.z] });
      const wheelGuard2 = withPrio2.staged
        .filter(s => s.postKind === 'melee')
        .sort((a, b) => Math.hypot(a.x - wheel.x, a.z - wheel.z) - Math.hypot(b.x - wheel.x, b.z - wheel.z))[0];
      expect(wheelGuard2.rawKind).toBe('hj_brute');

      // Default (no opts): first melee foe takes first melee post as before
      const def = assignWave0Posts(waveNoElite, plan, sp.enter, classify);
      const firstMelee = def.staged.find(s => s.postKind === 'melee')!;
      expect(firstMelee.rawKind).toBe('hj_mob');
    });
  });

  describe('pickRopePostTarget (±12° combat dart-rope rule)', () => {
    it('targets an uncut rope post within ±12° and range when foes are off the line', () => {
      const post: [number, number, number] = [0, 1.35, -8];
      const offLineFoes = [{ x: 4.5, z: -2, r: 0.45 }, { x: -5, z: -8, r: 0.45 }];
      expect(pickRopePostTarget(0, 0, 0, -1, 10, [post], offLineFoes)).toEqual(post);
      // 10° off center -> still inside ±12°
      const a10 = (10 * Math.PI) / 180;
      expect(pickRopePostTarget(0, 0, Math.sin(a10), -Math.cos(a10), 10, [post], offLineFoes)).toEqual(post);
      // 15° off center -> outside ±12°, falls back to normal foe auto-aim
      const a15 = (15 * Math.PI) / 180;
      expect(pickRopePostTarget(0, 0, Math.sin(a15), -Math.cos(a15), 10, [post], offLineFoes)).toBeNull();
    });

    it('yields to a closer foe standing on the same line', () => {
      const post: [number, number, number] = [0, 1.35, -8];
      // Foe directly between hero and rope post (dist 4 < 8)
      expect(pickRopePostTarget(0, 0, 0, -1, 10, [post], [{ x: 0.2, z: -4, r: 0.45 }])).toBeNull();
      // Foe further behind the rope post (dist 9.5 > 8) does NOT block targeting the rope
      expect(pickRopePostTarget(0, 0, 0, -1, 10, [post], [{ x: 0, z: -9.5, r: 0.45 }])).toEqual(post);
    });

    it('ignores posts beyond dart range', () => {
      const farPost: [number, number, number] = [0, 1.35, -11.5];
      expect(pickRopePostTarget(0, 0, 0, -1, 10, [farPost], [])).toBeNull();
    });
  });

  describe('indoor door entry & 2-abreast queue (4F)', () => {
    it('cycles encounter.from exits (or all exits when from is omitted) and never falls back to vault', () => {
      const granary = ROOM_MAPS.find(m => m.id === 'hj_granary')!;
      const sp = mapShape(granary);
      const exits = sp.fixed!.exits;
      expect(exits.map(e => e.side)).toEqual(['back', 'left']);

      // Wave 2 (wave=1) with from: ['back', 'left'] alternates back, left, back, left
      const seqW1 = [0, 1, 2, 3].map(i => pickIndoorDoorSide(exits, granary.encounter?.from, i, 1));
      expect(seqW1).toEqual(['back', 'left', 'back', 'left']);

      // Without `from`, cycles all exits cleanly
      const seqNoFrom = [0, 1, 2, 3].map(i => pickIndoorDoorSide(exits, undefined, i, 1));
      expect(seqNoFrom).toEqual(['back', 'left', 'back', 'left']);
    });

    it('limits same-door simultaneous entrants to 2 abreast and queues extras by 0.35s', () => {
      expect(INDOOR_DOOR_MAX_ABREAST).toBe(2);
      expect(INDOOR_DOOR_QUEUE_GAP).toBeCloseTo(0.35, 5);
      const q = createIndoorDoorQueue();
      const s0 = reserveIndoorDoorSlot(q, 'back', 10.0);
      const s1 = reserveIndoorDoorSlot(q, 'back', 10.0);
      const s2 = reserveIndoorDoorSlot(q, 'back', 10.0);
      const s3 = reserveIndoorDoorSlot(q, 'back', 10.0);
      const s4 = reserveIndoorDoorSlot(q, 'back', 10.0);

      // First 2 enter abreast immediately on distinct lanes (-0.52 / +0.52)
      expect(s0.delay).toBe(0);
      expect(s1.delay).toBe(0);
      expect(s0.lane).toBe(0);
      expect(s1.lane).toBe(1);
      expect(Math.abs(s1.lateralOffset - s0.lateralOffset)).toBeGreaterThan(0.9);

      // Next 2 wait 0.35s outside; 5th waits 0.70s
      expect(s2.delay).toBeCloseTo(0.35, 5);
      expect(s3.delay).toBeCloseTo(0.35, 5);
      expect(s4.delay).toBeCloseTo(0.70, 5);

      // Separate door ('left') has its own independent queue starting immediately
      const w0 = reserveIndoorDoorSlot(q, 'left', 10.0);
      expect(w0.delay).toBe(0);
      expect(w0.lane).toBe(0);
    });
  });
});
