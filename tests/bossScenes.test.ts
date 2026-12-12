import { describe, it, expect } from 'vitest';
import { Vector3, Quaternion } from 'three';
import { BattleActor } from '../src/present/bestiary/battle';
import '../src/present/act/foes/hj_models';
import '../src/present/act/foes/ly_models';
import '../src/present/act/foes/xp_models';
import '../src/present/act/foes/r45_models';
import '../src/present/act/foes/north_models';
import { resetPose } from '../src/present/actors/rig';
import { beginBossTransition, watched, sceneKey } from '../src/present/act/bossScenes';
import { articulateArms, plantStance, StageContinuity } from '../src/present/act/foes/stageRig';
import { signal, type Signal } from '../src/present/act/foes/bossSignal';

const bosses = ['hj_boss','ly_boss','xp_boss','wl_boss','cx_boss','nr1_boss','nr2_boss','nr3_boss','nr4_boss'];
describe('one-time boss scenes', () => {
  it.each([...bosses, 'pb_heishan', 'pb_feixiong', 'pb_xianzhen', 'pb_yingge', 'pb_tiebi', 'pb_daowei'])('%s records only reached beats across retries', kind => {
    const seen: Record<string, number> = {};
    expect(watched(seen, kind, 'room')).toBe(false);
    seen[sceneKey(kind, 'room')] = 1;
    expect(watched(seen, kind, 'intro')).toBe(false);
    seen[sceneKey(kind, 'intro')] = 1;
    const restored = JSON.parse(JSON.stringify(seen));
    expect(watched(restored, kind, 'room')).toBe(true);
    expect(watched(restored, kind, 'intro')).toBe(true);
    expect(watched(restored, kind, 'shift')).toBe(false);
    expect(watched(restored, kind, 'finale')).toBe(false);
    expect(watched({}, kind, 'intro')).toBe(false);
  });
  it('honours old records without consuming another room or a later beat', () => {
    const old = { temple_shift: 1, boss_intro_ly_boss: 1 };
    expect(watched(old, 'hj_boss', 'shift')).toBe(true);
    expect(watched(old, 'hj_boss', 'descent')).toBe(false);
    expect(watched(old, 'ly_boss', 'room')).toBe(true);
    expect(watched(old, 'xp_boss', 'room')).toBe(false);
  });
  it.each([true,false])('replays gameplay setup once, never plays a shortened camera on repeat=%s', repeat => {
    const calls: string[] = [];
    const scene = {shiftActive: false, shifted: false,
      startShift(silent?: boolean) { this.shiftActive = true; calls.push(silent ? 'restore' : 'prepare'); },
      skipShift() { this.shifted = true; this.shiftActive = false; calls.push('phase2'); },
    };
    beginBossTransition(scene, repeat);
    beginBossTransition(scene, repeat);
    expect(calls).toEqual(repeat ? ['restore','phase2'] : ['prepare']);
    expect(scene.shiftActive).toBe(!repeat);
  });
});

describe('full size boss rigs', () => {
  it.each(bosses)('%s keeps the ankles planted during a loaded turn and preserves grip', id => {
    const actor = new BattleActor(id), b = actor.bones;
    try {
      resetPose(b);
      const local = (name: string) => b.hips.parent!.worldToLocal(b[name].getWorldPosition(new Vector3()));
      const foot = local('footL');
      b.hips.position.y -= 0.19;
      b.hips.rotation.set(0.07, 0.34, 0.04);
      plantStance(actor, 0.05, 0.09);
      const side = Math.sign(foot.x);
      expect(local('footL').distanceTo(foot.add(new Vector3(side * 0.05,0,side * 0.09)))).toBeLessThan(0.001);
      b.armR.rotation.x = -2.1;
      b.handR.rotation.y = 0.85;
      const grip = local('handR');
      const facing = b.handR.getWorldQuaternion(new Quaternion());
      articulateArms(actor);
      expect(local('handR').distanceTo(grip)).toBeLessThan(0.0001);
      expect(facing.angleTo(b.handR.getWorldQuaternion(new Quaternion()))).toBeLessThan(0.001);
      const transition = new StageContinuity();
      transition.apply(actor, 0);
      const from = b.armR.quaternion.clone();
      b.armR.rotation.x = 0.25;
      transition.apply(actor, 1/60);
      expect(from.angleTo(b.armR.quaternion)).toBeLessThan(0.26);
    } finally { actor.dispose(); }
  });

  const clips: [string, Signal][] = [
    ['wl_boss','volley'], ['wl_boss','closeRanks'], ['cx_boss','extinguish'],
    ['nr1_boss','encircle'], ['nr2_boss','raiseVessel'], ['nr2_boss','spillVenom'],
    ['nr3_boss','shieldWall'], ['nr3_boss','bladeRain'], ['nr4_boss','pincer'], ['nr4_boss','snuffLamps'],
  ];
  it.each(clips)('%s plays %s through the combat animator without changing limb lengths', (id, clip) => {
    const a = new BattleActor(id), b = a.bones;
    try {
      a.play(signal(clip, 1));
      a.update(0);
      const start = b.handL.getWorldPosition(new Vector3());
      let travel = 0;
      for (let i = 0; i < 60; ++i) {
        a.update(1/60);
        travel = Math.max(travel, start.distanceTo(b.handL.getWorldPosition(new Vector3())));
        expect(b.foreL.position.length()).toBeCloseTo(b.foreL.rest!.p.length(), 4);
        expect(b.handL.position.length()).toBeCloseTo(b.handL.rest!.p.length(), 4);
      }
      expect(travel).toBeGreaterThan(0.12);
      expect(a.act).toBeNull();
    } finally { a.dispose(); }
  });
});
