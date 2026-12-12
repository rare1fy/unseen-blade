import { Quaternion, Vector3 } from 'three';
import type { BattleActor } from '../../bestiary/battle';
import type { Bone } from '../../actors/rig';
import { limitAnatomicalWrist } from './foe_motion';

const sides = ['L', 'R'] as const;
const q = new Quaternion(), inv = new Quaternion();
const xAxis = new Vector3(1, 0, 0), yAxis = new Vector3(0, 1, 0);
const down = new Vector3(0, -1, 0);
const along = new Vector3(), across = new Vector3(), kneeDir = new Vector3();
const clamp = (v: number) => Math.max(0, Math.min(1, v));

// The shoulder and upper arm share a pivot. Give the shoulder pad a fraction
// of the lift, and send axial hand roll back through the forearm. In both
// cases the child's inverse keeps the hand and its prop in the authored pose.
function shareRotation(parent: Bone, child: Bone, axis: Vector3, angle: number) {
  q.setFromAxisAngle(axis, angle);
  parent.quaternion.multiply(q);
  child.quaternion.premultiply(inv.copy(q).invert());
}

export function articulateArms(a: BattleActor) {
  const b = a.bones;
  for (const side of sides) {
    const sh = b['sh' + side], arm = b['arm' + side];
    const fore = b['fore' + side], hand = b['hand' + side];
    if (sh && arm?.parent === sh && arm.position.lengthSq() < 1e-8) {
      const lift = Math.max(0, -arm.rotation.x - 0.55);
      if (lift > 0) shareRotation(sh, arm, xAxis, -Math.min(0.46, lift * 0.24));
    }
    if (fore && hand?.parent === fore && Math.hypot(hand.position.x, hand.position.z) < 1e-5) {
      const roll = 2 * Math.atan2(hand.quaternion.y, hand.quaternion.w);
      shareRotation(fore, hand, yAxis, Math.max(-0.78, Math.min(0.78, Math.atan2(Math.sin(roll), Math.cos(roll)) * 0.68)));
      limitAnatomicalWrist(hand, side === 'R' ? b.weapon : b.offhand);
    }
  }
}

// Fixed floor contact in the actor's local space for stationary, weight-bearing
// poses. Derive leg lengths and sole height from this model, including short
// extras. The knee bends toward the toe, never past a straight leg.
export function plantStance(a: BattleActor, width: number, stagger: number, weight = 1) {
  const b = a.bones, pelvis = b.hips;
  if (!pelvis?.rest || weight <= 0) return;
  const w = clamp(weight);
  for (const side of sides) {
    const leg = b['leg' + side], shin = b['shin' + side], foot = b['foot' + side];
    if (!leg?.rest || !shin?.rest || !foot?.rest || leg.parent !== pelvis) continue;
    const upper = -shin.rest.p.y, lower = -foot.rest.p.y;
    if (upper < 0.01 || lower < 0.01) continue;
    const s = Math.sign(leg.rest.p.x) || (side === 'L' ? 1 : -1);
    const ankle = pelvis.rest.p.y + leg.rest.p.y - upper - lower;
    along.set(leg.rest.p.x + s * width, ankle, s * stagger);
    inv.copy(pelvis.quaternion).invert();
    along.sub(pelvis.position).applyQuaternion(inv).sub(leg.position);
    const d = Math.max(Math.abs(upper - lower) + 1e-5, Math.min(upper + lower, along.length()));
    if (along.lengthSq() < 1e-10) continue;
    along.normalize();
    const projection = (upper * upper + d * d - lower * lower) / (2 * d);
    across.set(s * 0.20, 0, 1).applyQuaternion(inv);
    across.addScaledVector(along, -across.dot(along)).normalize();
    kneeDir.copy(along).multiplyScalar(projection)
      .addScaledVector(across, Math.sqrt(Math.max(0, upper * upper - projection * projection)));
    const hipQ = q.setFromUnitVectors(down, kneeDir.normalize());
    leg.quaternion.slerp(hipQ, w);
    across.copy(along).multiplyScalar(d).addScaledVector(kneeDir, -upper).normalize().applyQuaternion(hipQ.invert());
    shin.quaternion.slerp(q.setFromUnitVectors(down, across), w);
    inv.copy(pelvis.quaternion).multiply(leg.quaternion).multiply(shin.quaternion).invert();
    foot.quaternion.slerp(inv.multiply(q.setFromAxisAngle(yAxis, s * 0.12)), w);
  }
}

// Authored clips reset the skeleton each frame. Limit discontinuities at
// clip boundaries, without slowing regular curves or extrapolating root motion.
export class StageContinuity {
  private readonly joints: { bone: Bone; last: Quaternion; speed: number }[] = [];
  private actor?: BattleActor;
  reset() { this.joints.length = 0; this.actor = undefined; }
  apply(a: BattleActor, dt: number) {
    if (this.actor !== a) {
      this.reset();
      this.actor = a;
      for (const [name, bone] of Object.entries(a.bones)) {
        if (!/^(?:hips|spine|chest|neck|head|jaw|(?:arm|sh|fore|hand|leg|shin|foot)[LR])$/.test(name)) continue;
        const speed = /^(neck|head|spine|hips|chest)/.test(name) ? 7 : 15;
        this.joints.push({ bone, last: bone.quaternion.clone(), speed });
      }
      return;
    }
    for (const { bone, last, speed } of this.joints) {
      last.rotateTowards(bone.quaternion, speed * Math.max(0, dt));
      bone.quaternion.copy(last);
    }
  }
}
