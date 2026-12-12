import { describe, expect, it } from 'vitest';
import { Line3, Quaternion, Vector3 } from 'three';
import { BattleActor } from '../src/present/bestiary/battle';
import '../src/present/act/foes/r45_models';
import '../src/present/act/foes/r45_pose';
import { FINE_HAT, FINE_WHITE } from '../src/present/act/heroineFine';
import { bladeSpan } from '../src/present/act/ninjaAct';
import { poseStoneBrace, poseStoneCaller } from '../src/present/act/stoneActing';

const pose = (a: BattleActor) => Object.values(a.bones).map(b => [
  ...b.position.toArray(), ...b.quaternion.toArray(), ...b.scale.toArray(), b.visible,
]);

describe('崔府雪夜 · 捻子与接势', () => {
  it('崔玄定身再点下左手，右手的道具始终留在原有握点', () => {
    const a = new BattleActor('cx_boss');
    try {
      a.t = 0;
      a.update(1 / 60);
      const idle = pose(a);
      poseStoneCaller(a, 0);
      expect(pose(a)).toEqual(idle);
      const left = (u: number) => {
        a.update(1 / 60);
        const grip = a.bones.weapon.position.clone();
        poseStoneCaller(a, u);
        expect(a.bones.weapon.position.distanceTo(grip)).toBeLessThan(1e-6);
        for (const foot of ['footL', 'footR']) expect(a.bonePos(foot, 0, -.14).y).toBeCloseTo(0, 3);
        return a.bonePos('offhand');
      };
      const ready = left(.26), high = left(.55), strike = left(.80), stop = left(1);
      expect(high.y - ready.y).toBeGreaterThan(.4);
      expect(high.y - strike.y).toBeGreaterThan(.45);
      expect(strike.z - high.z).toBeGreaterThan(.25);
      expect(stop.distanceTo(strike)).toBeLessThan(.08);
    } finally { a.dispose(); }
  });

  for (const model of [FINE_HAT, FINE_WHITE]) it(model.name + '从辨声、承压到回撑，双足不滑，交回实景时能退掉整层动作', () => {
    const a = new BattleActor(model);
    try {
      a.t = 0;
      a.home.set(-1.4, .24, 4.2);
      a.yaw = 1.23;
      const sample = (u: number, weight = 1) => {
        a.update(1 / 60);
        const fringe = a.bones.swTassel;
        const before = fringe.getWorldQuaternion(new Quaternion());
        poseStoneBrace(a, u, weight);
        expect(before.angleTo(fringe.getWorldQuaternion(new Quaternion()))).toBeLessThan(.001);
        return a.bonePos('weapon');
      };
      sample(.17);
      expect(a.bones.neck.rotation.z).toBeGreaterThan(.1);
      sample(.31);
      const feet = ['footL', 'footR'].map(n => a.bonePos(n));
      const guard = sample(.54);
      for (let i = 55; i <= 100; i++) {
        sample(i / 100);
        for (const [j, foot] of ['footL', 'footR'].entries()) {
          expect(a.bonePos(foot).distanceTo(feet[j])).toBeLessThan(.001);
          expect(a.bonePos(foot, 0, -.14).y).toBeCloseTo(a.home.y, 3);
        }
        const { root, tip } = bladeSpan(a), head = a.bonePos('head', 0, .15);
        expect(new Line3(root, tip).closestPointToPoint(head, true, new Vector3()).distanceTo(head)).toBeGreaterThan(.4);
      }
      const sink = sample(.76), held = sample(1);
      expect(guard.y - sink.y).toBeGreaterThan(.24);
      expect(held.y - sink.y).toBeGreaterThan(.06);
      expect(held.y).toBeLessThan(guard.y);
      for (let i = 9; i > 0; i--) {
        sample(1, i / 10);
        for (const foot of ['footL', 'footR']) expect(Math.abs(a.bonePos(foot, 0, -.14).y - a.home.y)).toBeLessThan(.025);
      }
      a.update(1 / 60);
      const idle = pose(a);
      poseStoneBrace(a, 1, 0);
      poseStoneBrace(a, 0);
      expect(pose(a)).toEqual(idle);
    } finally { a.dispose(); }
  });
});
