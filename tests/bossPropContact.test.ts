import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BattleActor } from '../src/present/bestiary/battle';
import '../src/present/act/foes/north_models';
import '../src/present/act/foes/r45_models';
import { reachForProp } from '../src/present/act/bossIntros/propContact';

describe('Boss props follow actual forearm and wrist joints', () => {
  for (const [kind, side] of [['cx_boss', 'R'], ['nr4_boss', 'L'], ['wl_boss', 'L']] as const) {
    it(kind + ' touches a reachable prop without stretching toward a distant one', () => {
      const a = new BattleActor(kind);
      a.root.position.set(5, 1, -7);
      a.root.rotation.y = 1.37;
      const upper = a.bones['arm' + side];
      const elbow = a.bones['fore' + side];
      const wrist = a.bones['hand' + side];
      const shoulder = upper.getWorldPosition(new THREE.Vector3());
      const joint = elbow.getWorldPosition(new THREE.Vector3());
      const length = joint.distanceTo(shoulder) + joint.distanceTo(wrist.getWorldPosition(new THREE.Vector3()));
      const offset = new THREE.Vector3(.7, -.25, .46).normalize();
      const target = shoulder.clone().addScaledVector(offset, length * .84);
      reachForProp(a, side, target);
      expect(wrist.getWorldPosition(new THREE.Vector3()).distanceTo(target)).toBeLessThan(.01);
      reachForProp(a, side, shoulder.clone().addScaledVector(offset, length * 4));
      expect(wrist.getWorldPosition(new THREE.Vector3()).distanceTo(shoulder)).toBeLessThanOrEqual(length + .001);
      a.dispose();
    });
  }
});
