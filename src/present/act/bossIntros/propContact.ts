import * as THREE from 'three';
import type { BattleActor } from '../../bestiary/battle';
import { clamp } from '../bossIntroSystem';

/** Solve in shoulder space so model scale and arm lengths come from the actual rig.
 * The pole stays outside the torso and down. At full extension let the fingers
 * reach the last few cm, never stretch the upper arm or flip the elbow. */
export function reachForProp(actor: BattleActor, side: 'L' | 'R', world: THREE.Vector3, weight = 1) {
  const shoulder = actor.bones['arm' + side];
  const elbow = actor.bones['fore' + side];
  const wrist = actor.bones['hand' + side];
  if (!shoulder?.parent || !elbow || !wrist || weight <= 0) return;
  const upper = elbow.position.length();
  const lower = wrist.position.length();
  if (upper < 1e-5 || lower < 1e-5) return;
  const aim = shoulder.parent.worldToLocal(world.clone()).sub(shoulder.position);
  const dist = clamp(aim.length(), Math.abs(upper - lower) + 1e-4, upper + lower - 1e-4);
  if (aim.lengthSq() < 1e-8) return;
  aim.normalize();
  const along = (upper * upper + dist * dist - lower * lower) / (2 * dist);
  const pole = new THREE.Vector3(side === 'L' ? 0.55 : -0.55, -1, -0.32);
  pole.addScaledVector(aim, -pole.dot(aim)).normalize();
  const hinge = aim.clone().multiplyScalar(along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - along * along)));
  const armQ = new THREE.Quaternion().setFromUnitVectors(elbow.position.clone().normalize(), hinge.clone().normalize());
  const foreTarget = aim.multiplyScalar(dist).sub(hinge).applyQuaternion(armQ.clone().invert()).normalize();
  const foreQ = new THREE.Quaternion().setFromUnitVectors(wrist.position.clone().normalize(), foreTarget);
  shoulder.quaternion.slerp(armQ, weight);
  elbow.quaternion.slerp(foreQ, weight);
}
