import { Euler, MathUtils, Quaternion } from 'three';
import type { BattleActor } from '../bestiary/battle';
import type { Bone } from '../actors/rig';
import { plantStance } from './foes/stageRig';

const { smoothstep, clamp } = MathUtils;
const angle = new Euler(), target = new Quaternion(), tassel = new Quaternion();
function aim(b: Bone, w: number, x: number, y = 0, z = 0) {
  if (b) b.quaternion.slerp(target.setFromEuler(angle.set(x, y, z)), w);
}

// Both gestures layer over the actor's freshly evaluated pose. The sequence
// owns facing and translation. Keep the model's grip anchors and all props.
export function poseStoneCaller(a: BattleActor, u: number) {
  const settle = smoothstep(u, 0, .26);
  if (!settle) return;
  const b = a.bones;
  const lift = smoothstep(u, .14, .55), turn = smoothstep(u, .34, .64);
  const drop = smoothstep(u, .64, .80), release = smoothstep(u, .81, 1);
  const tip = smoothstep(u, .69, .81) - release;
  // The eyes lead the sleeve. The right hand retains the existing fan or blade.
  aim(b.hips, settle, 0, -.055 * lift);
  if (b.hips.rest) b.hips.position.lerp(b.hips.rest.p, settle);
  plantStance(a, 0, 0, settle);
  aim(b.spine, settle, -.045 + .10 * drop, -.14 * turn);
  aim(b.chest, settle, .015 * drop, -.06 * turn, -.04 * lift + .08 * drop);
  aim(b.neck, settle, .09 - .14 * lift + .17 * drop, .21 * turn, -.075 * (1 - drop));
  aim(b.shR, settle, 0, 0, -.04);
  aim(b.armR, settle, -.47, 0, -.14);
  aim(b.foreR, settle, -1.06);
  aim(b.shL, settle, -.27 * lift + .18 * drop);
  aim(b.armL, settle, -.16 - 1.21 * lift + .48 * drop + .08 * release, -.16 * lift, .24 + .13 * lift);
  aim(b.foreL, settle, -.88 - .58 * lift + 1.01 * drop - .10 * release, .47 * turn);
  aim(b.handL, settle, -.15 * lift + .56 * tip, .24 * turn, .08 * drop);
}

// First hear the stone, then close the guard. Weight transfers to the rear leg
// after impact (.58). The real courtyard can inherit the held pose and fade it.
export function poseStoneBrace(a: BattleActor, u: number, weight = 1) {
  const w = clamp(weight, 0, 1), plant = smoothstep(u, 0, .28) * w;
  if (!plant) return;
  const b = a.bones;
  const listen = smoothstep(u, 0, .18) - smoothstep(u, .22, .46);
  const guard = smoothstep(u, .14, .48);
  const hit = smoothstep(u, .58, .68), yieldK = smoothstep(u, .58, .76);
  const recover = smoothstep(u, .77, .97), press = hit - .28 * recover;
  const down = .065 + .041 * guard + .126 * yieldK - .047 * recover;
  const hips = b.hips, p = hips.position, rest = hips.rest?.p;
  if (!rest) return;
  // Keep the hanging silk's wind and gravity from the live cloth simulation.
  const hasTassel = b.swTassel && b.swTassel.parent === b.weapon;
  if (hasTassel) b.swTassel.getWorldQuaternion(tassel);
  p.x += (rest.x - .039 * press - p.x) * plant;
  p.y += (rest.y - down - p.y) * plant;
  p.z += (rest.z - .035 - .084 * press - p.z) * plant;
  aim(hips, plant, 0, -.18);
  // Solve the knees ahead of the weight shift. Reusing the same blend for
  // both the lowered pelvis and the solver would push the feet into the snow.
  plantStance(a, .067, .153, 1 - Math.pow(1 - plant, 6));
  aim(b.spine, plant, .055 + .11 * guard + .14 * press, .11 + .17 * guard, .045 * press);
  aim(b.chest, plant, -.055 - .085 * guard + .05 * press, .07 * guard);
  aim(b.neck, plant, -.17 * listen - .19 * guard + .10 * press, -.31 * listen - .17 * guard, .21 * listen - .09 * guard);
  aim(b.head, plant, -.085 * guard + .16 * press, .03 * press);
  // The shoulders lift before the wrists turn. Keep the cross-guard ahead of
  // the wide brim, even as the chest folds under the weight.
  const arms = guard * w, shoulders = smoothstep(u, .08, .39) * w;
  aim(b.shL, shoulders, -.28 + .08 * press);
  aim(b.armL, arms, -.94 + .20 * press, -.16, .30);
  aim(b.foreL, arms, -1.16 - .08 * press, -.20);
  aim(b.handL, arms, -.10, -.52);
  aim(b.shR, shoulders, -.32 + .10 * press);
  aim(b.armR, arms, -1.04 + .19 * press, .05, -.26);
  aim(b.foreR, arms, -1.14 - .10 * press, .58);
  aim(b.handR, arms, -.05, .97);
  aim(b.weapon, smoothstep(u, 0, .16) * w, 0);
  if (hasTassel) b.swTassel.quaternion.copy(b.weapon.getWorldQuaternion(target).invert().multiply(tassel));
}
