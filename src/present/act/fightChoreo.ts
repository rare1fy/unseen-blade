// Reusable Fight Choreography Layer ("演出对打编排底盘")
// Layered cleanly alongside cineActing.ts (ZERO mutations to cineActing.ts existing behavior!):
//   1. Analytical 2-Bone World-Space Arm IK (solveArmIKWorld), 2-Handed Polearm/Hammer Lock
//      (lockOffhandToWeapon), and Exact Weapon-Point Contact Placement (placeWeaponPointAtWorld).
//   2. Declarative Contact Records (FightContactRecord) with actor-only 3-4 frame hitstop
//      (camera keeps moving) + reverse kinematic recoil wave (wrist -> elbow -> shoulder, 5-10 deg).
//   3. Model-Measured Torso Capsule Separation (enforceTorsoSeparation, default >= 0.70m).
//   4. Kinematic Wave Stagger ("力从腰出": hips -> torso -> shoulders -> elbows -> wrists/tip;
//      reversed on windup) + Slow-Windup / Fast-Burst / Hitstop / Follow-Through / Settle curves.
//   5. Grounded Combat Stance, Alive Boss Weight-Shift, Parabolic Leap Tuck->Extend, Foot-Plant
//      Anti-Slide Lock (<= 2cm), and Weighted Hit/Knockback/One-Knee Recovery helpers.
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import {
  type CineBoneGroup,
  type CinePose,
  type CineTrack,
  sampleCineTrack,
  solveFootIK,
  measureLegMetrics,
} from './cineActing';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

// Scratch math objects (zero hot-path allocations)
const _v0 = new THREE.Vector3();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _v5 = new THREE.Vector3();
const _axX = new THREE.Vector3();
const _axY = new THREE.Vector3();
const _axZ = new THREE.Vector3();
const _q0 = new THREE.Quaternion();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _m4 = new THREE.Matrix4();
const _eul = new THREE.Euler();

// ------------------------------------------------------------------ 1. Weapon Anchors & 2-Bone World Arm IK

export interface WeaponLocalAnchor {
  /** Bone name on the actor (typically 'weapon' or 'offhand'). */
  bone: 'weapon' | 'offhand';
  /** Point in the bone's local coordinates (metres, before actor root scale). */
  local: readonly [number, number, number];
}

/** Measured weapon anchors on the actual voxel models (heroineFine.ts & hj_models.ts). */
export const WEAPON_ANCHORS = {
  /** Liu Bai katana mid-blade (~0.70m along +Z from hilt grip origin). */
  liubaiBladeMid: { bone: 'weapon', local: [0, 0, 0.70] } as WeaponLocalAnchor,
  /** Liu Bai katana tip (~1.26m along +Z). */
  liubaiBladeTip: { bone: 'weapon', local: [0, 0, 1.26] } as WeaponLocalAnchor,
  /** Liu Bai left-palm brace point on back of blade/spine (~0.36m along +Z, slightly above spine). */
  liubaiBladeBrace: { bone: 'weapon', local: [0, 0.04, 0.38] } as WeaponLocalAnchor,
  /** Shi Lei halberd shaft clash point ~0.30m below the halberd head/socket (socket at +1.40m -> +1.10m local). */
  shileiHalberdClash: { bone: 'weapon', local: [0, 0, 1.10] } as WeaponLocalAnchor,
  /** Shi Lei halberd spearhead tip (56 cells * 0.035 = 1.96m local = 2.12m world at 1.08x). */
  shileiHalberdTip: { bone: 'weapon', local: [0, 0, 1.96] } as WeaponLocalAnchor,
  /** Shi Lei halberd rear-grip offhand point (forward on shaft ahead of right hand at z=0 -> +0.40m local). */
  shileiHalberdOffhandFwd: { bone: 'weapon', local: [0, 0, 0.40] } as WeaponLocalAnchor,
  /** Shi Lei halberd rear-butt offhand point (behind right hand toward butt cap at -0.66m -> -0.38m local). */
  shileiHalberdOffhandRear: { bone: 'weapon', local: [0, 0, -0.38] } as WeaponLocalAnchor,
} as const;

/** Evaluate the world-space position of any WeaponLocalAnchor on an actor. */
export function getWeaponAnchorWorld(
  actor: BattleActor,
  anchor: WeaponLocalAnchor,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  actor.root.updateMatrixWorld(true);
  const bn = actor.bones[anchor.bone] ?? actor.bones.handR ?? actor.body;
  out.set(anchor.local[0], anchor.local[1], anchor.local[2]);
  return bn.localToWorld(out);
}

export interface ArmIKResult {
  reached: boolean;
  residualM: number;
  handWorld: THREE.Vector3;
}

export interface ArmIKOpts {
  /** Blend weight 0..1 (default 1.0). */
  weight?: number;
  /** Optional desired world-space quaternion for the hand bone. */
  handWorldQuat?: THREE.Quaternion;
  /** Minimum elbow bend angle in radians (default 0.08 rad to avoid straight-lock pop). */
  minBendRad?: number;
  /** Maximum elbow bend angle in radians (default 2.45 rad ~ 140 deg). */
  maxBendRad?: number;
}

/** Restore shL/shR to their rest positions after IK protraction (call on clip exit). */
export function resetShoulderProtraction(actor: BattleActor): void {
  if (actor.bones.shL?.rest) actor.bones.shL.position.copy(actor.bones.shL.rest.p);
  if (actor.bones.shR?.rest) actor.bones.shR.position.copy(actor.bones.shR.rest.p);
}

/**
 * Exact analytical 2-bone world-space Arm IK for our I-pose voxel rig.
 * Given a world target position for `handL`/`handR` and a world-space elbow pole hint direction
 * (vector pointing where the elbow should bend toward), solves `arm{side}` and `fore{side}`
 * (and optionally `hand{side}` orientation). Automatically handles non-unit actor scale (e.g. Shi Lei 1.08x).
 */
export function solveArmIKWorld(
  actor: BattleActor,
  side: 'L' | 'R',
  targetWorld: THREE.Vector3,
  elbowPoleWorld: THREE.Vector3,
  opts?: ArmIKOpts,
): ArmIKResult {
  const b = actor.bones;
  const arm = b[`arm${side}`];
  const fore = b[`fore${side}`];
  const hand = b[`hand${side}`];
  const outHand = new THREE.Vector3();
  if (!arm || !fore || !hand || !arm.parent) {
    return { reached: false, residualM: 999, handWorld: outHand };
  }

  const weight = clamp01(opts?.weight ?? 1.0);
  if (weight <= 1e-4) {
    actor.root.updateMatrixWorld(true);
    hand.getWorldPosition(outHand);
    return { reached: false, residualM: outHand.distanceTo(targetWorld), handWorld: outHand };
  }

  actor.root.updateMatrixWorld(true);
  const parent = arm.parent;

  // Gentle anatomical scapular protraction for broad-chested voxel rigs (e.g. Shi Lei shoulders at ±0.79m):
  // when reaching across midline or far forward, protract shL/shR up to 0.14m toward target so 2H grips stay exact!
  const sh = b[`sh${side}`];
  if (sh && sh.rest && sh.parent && weight > 0.01) {
    sh.position.copy(sh.rest.p);
    sh.updateMatrixWorld(true);
    const L1r = fore.position.length();
    const L2r = hand.position.length();
    const tgtInShPar = _v0.copy(targetWorld);
    sh.parent.worldToLocal(tgtInShPar);
    const curS = _v1.copy(sh.rest.p).add(arm.position);
    const toTgt = _v2.copy(tgtInShPar).sub(curS);
    const rawD = toTgt.length();
    const comfy = (L1r + L2r) * 0.90;
    if (rawD > comfy && rawD > 1e-4) {
      const pull = Math.min(0.16, (rawD - comfy) * 0.85) * weight;
      sh.position.addScaledVector(toTgt.multiplyScalar(1 / rawD), pull);
      sh.updateMatrixWorld(true);
    }
  }

  // Convert target & elbow pole into arm.parent's local space (handles actor root scale automatically!)
  const tgtLoc = _v0.copy(targetWorld);
  parent.worldToLocal(tgtLoc);

  // Convert pole direction (world vector -> parent local direction)
  parent.getWorldQuaternion(_q0).invert();
  const poleLoc = _v1.copy(elbowPoleWorld).applyQuaternion(_q0);
  if (poleLoc.lengthSq() < 1e-6) poleLoc.set(side === 'L' ? 0.6 : -0.6, -0.8, -0.4);
  poleLoc.normalize();

  const S = arm.position; // shoulder pivot in arm.parent local space
  const delta = _v2.copy(tgtLoc).sub(S);
  const L1 = fore.position.length();
  const L2 = hand.position.length();
  const maxBend = opts?.maxBendRad ?? 2.45;
  const minBend = opts?.minBendRad ?? 0.06;
  const maxReach = Math.sqrt(Math.max(1e-6, L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(minBend)));
  const minReach = Math.sqrt(Math.max(1e-6, L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(maxBend)));
  const rawDist = delta.length();
  const d = clamp(rawDist, minReach, maxReach);
  const reached = rawDist <= maxReach + 0.025 && rawDist >= minReach - 0.01;

  const dir = _v3.copy(delta);
  if (rawDist > 1e-6) dir.multiplyScalar(1 / rawDist);
  else dir.set(0, -1, 0);

  // Orthogonalize elbow pole against shoulder->target direction
  const poleOrtho = _v4.copy(poleLoc).addScaledVector(dir, -poleLoc.dot(dir));
  if (poleOrtho.lengthSq() < 1e-6) {
    poleOrtho.set(side === 'L' ? 1 : -1, -0.5, -0.5).addScaledVector(dir, 0);
    poleOrtho.addScaledVector(dir, -poleOrtho.dot(dir));
  }
  poleOrtho.normalize();

  // Law of cosines for elbow position E in parent-local space
  const along = (L1 * L1 + d * d - L2 * L2) / (2 * d);
  const hSq = Math.max(0, L1 * L1 - along * along);
  const h = Math.sqrt(hSq);

  // v_upper = unit vector from S to E; v_fore = unit vector from E to W (= S + dir * d)
  const vUpper = _v5.copy(dir).multiplyScalar(along).addScaledVector(poleOrtho, h);
  const vFore = _axZ.copy(dir).multiplyScalar(d).sub(vUpper);
  vUpper.normalize();
  vFore.normalize();

  const cosBend = clamp(vUpper.dot(vFore), -1, 1);
  const bend = Math.acos(cosBend); // >= 0

  // Build exact orthonormal basis for `arm` so:
  //   -Y_arm = vUpper (since rest upper arm hangs down -Y)
  //   +Z_arm = bend-plane forward direction so fore.rotation.x = -bend maps (0,-1,0) -> vFore!
  _axY.copy(vUpper).negate();
  // Note: fore bends toward -poleOrtho relative to dir, i.e., component of vFore perp to vUpper
  _axZ.copy(vFore).addScaledVector(vUpper, -cosBend);
  if (_axZ.lengthSq() < 1e-6) {
    _axZ.copy(poleOrtho).negate();
    _axZ.addScaledVector(vUpper, -_axZ.dot(vUpper));
  }
  _axZ.normalize();
  _axX.crossVectors(_axY, _axZ).normalize();
  _axZ.crossVectors(_axX, _axY).normalize();

  _m4.makeBasis(_axX, _axY, _axZ);
  _q1.setFromRotationMatrix(_m4);

  if (weight >= 0.999) {
    arm.quaternion.copy(_q1);
    fore.rotation.set(-bend, 0, 0);
  } else {
    arm.quaternion.slerp(_q1, weight);
    _q2.setFromEuler(_eul.set(-bend, 0, 0, 'XYZ'));
    fore.quaternion.slerp(_q2, weight);
  }

  arm.updateMatrixWorld(true);

  if (opts?.handWorldQuat) {
    fore.getWorldQuaternion(_q0).invert();
    _q1.copy(_q0).multiply(opts.handWorldQuat);
    if (weight >= 0.999) hand.quaternion.copy(_q1);
    else hand.quaternion.slerp(_q1, weight);
    hand.updateMatrixWorld(true);
  }

  hand.getWorldPosition(outHand);
  return {
    reached,
    residualM: outHand.distanceTo(targetWorld),
    handWorld: outHand,
  };
}

/**
 * Lock an actor's offhand (left hand) onto a specific local point on the main weapon shaft
 * (e.g. halberd shaft for Shi Lei, hammer haft for Yan Hu, katana spine for Liu Bai).
 * Must be called AFTER the main hand & weapon have been posed/solved for the current frame.
 */
export function lockOffhandToWeapon(
  actor: BattleActor,
  shaftAnchor: WeaponLocalAnchor,
  elbowPoleWorld: THREE.Vector3,
  opts?: { weight?: number; alignHandToWeapon?: boolean },
): ArmIKResult {
  const tgt = getWeaponAnchorWorld(actor, shaftAnchor, new THREE.Vector3());
  let handQuat: THREE.Quaternion | undefined;
  if (opts?.alignHandToWeapon !== false && actor.bones.weapon) {
    handQuat = new THREE.Quaternion();
    actor.bones.weapon.getWorldQuaternion(handQuat);
  }
  // Offset wrist target so the palm/fist (`offhand` bone center) wraps directly around the shaft!
  const off = actor.bones.offhand;
  if (off && handQuat) {
    const scale = actor.root.scale.x || 1.0;
    const pOff = (off.rest ? off.rest.p : off.position).clone().multiplyScalar(scale).applyQuaternion(handQuat);
    tgt.sub(pOff);
  }
  return solveArmIKWorld(actor, 'L', tgt, elbowPoleWorld, {
    weight: opts?.weight ?? 1.0,
    handWorldQuat: handQuat,
  });
}

export interface WeaponPlacementOpts {
  /** World-space elbow pole direction for the right arm. */
  elbowPoleWorld: THREE.Vector3;
  /** Optional world-space up hint for weapon +Y (blade edge / halberd crescent direction). */
  upHintWorld?: THREE.Vector3;
  /** Optional left-hand shaft anchor to lock simultaneously after placing the weapon. */
  offhandAnchor?: WeaponLocalAnchor;
  /** World-space elbow pole direction for the left arm (when offhandAnchor is set). */
  offhandPoleWorld?: THREE.Vector3;
  /** Blend weight 0..1 (default 1.0). */
  weight?: number;
}

export interface WeaponPlacementResult {
  weaponPointWorld: THREE.Vector3;
  contactErrorM: number;
  rightIK: ArmIKResult;
  leftIK: ArmIKResult | null;
}

/**
 * Place a specific point on an actor's weapon (e.g. mid-blade or halberd shaft 0.3m below head)
 * directly onto `targetWorld` with the desired world-space weapon axis direction, solving `armR/foreR/handR`
 * (and optionally locking `armL/foreL/handL` onto the shaft).
 *
 * If the requested hand position slightly exceeds shoulder reach, automatically tilts the weapon axis
 * slightly toward the shoulder so the weapon contact point STILL hits `targetWorld` within < 0.02m!
 */
export function placeWeaponPointAtWorld(
  actor: BattleActor,
  anchor: WeaponLocalAnchor,
  targetWorld: THREE.Vector3,
  desiredWeaponAxisWorld: THREE.Vector3,
  opts: WeaponPlacementOpts,
): WeaponPlacementResult {
  const b = actor.bones;
  const armR = b.armR;
  const foreR = b.foreR;
  const handR = b.handR;
  const weapon = b[anchor.bone] ?? b.weapon;
  const outPt = new THREE.Vector3();

  if (!armR || !foreR || !handR || !weapon) {
    return {
      weaponPointWorld: outPt,
      contactErrorM: 999,
      rightIK: { reached: false, residualM: 999, handWorld: new THREE.Vector3() },
      leftIK: null,
    };
  }

  actor.root.updateMatrixWorld(true);
  const scale = actor.root.scale.x || 1.0;

  // Compute total local vector from handR pivot to weapon contact point (with weapon.quaternion = identity)
  const wOff = weapon.rest ? weapon.rest.p : weapon.position;
  const pLocal = new THREE.Vector3(
    wOff.x + anchor.local[0],
    wOff.y + anchor.local[1],
    wOff.z + anchor.local[2],
  );
  const pLenW = pLocal.length() * scale;

  // Build desired weapon world orientation Q_w (+Z = axis, +Y = orthogonalized upHint)
  const makeWeaponQuat = (axisW: THREE.Vector3, upHint: THREE.Vector3) => {
    const zA = axisW.clone().normalize();
    const uA = upHint.clone();
    uA.addScaledVector(zA, -uA.dot(zA));
    if (uA.lengthSq() < 1e-6) {
      uA.set(0, 1, 0).addScaledVector(zA, -zA.y);
      if (uA.lengthSq() < 1e-6) uA.set(1, 0, 0);
    }
    uA.normalize();
    const xA = new THREE.Vector3().crossVectors(uA, zA).normalize();
    uA.crossVectors(zA, xA).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA, uA, zA));
  };

  const upHint = opts.upHintWorld ?? new THREE.Vector3(0, 1, 0);
  let qWeapon = makeWeaponQuat(desiredWeaponAxisWorld, upHint);

  // Desired handR world position so weapon anchor hits targetWorld exactly:
  //   targetWorld = handR_world + qWeapon * (pLocal * scale)
  const pWorldVec = pLocal.clone().multiplyScalar(scale).applyQuaternion(qWeapon);
  let handTargetW = targetWorld.clone().sub(pWorldVec);

  // Check reach from right shoulder; if handTargetW is beyond arm reach, pull hand onto reachable sphere
  // while keeping weapon anchor LOCKED on targetWorld!
  const shWorld = armR.getWorldPosition(new THREE.Vector3());
  const maxArmReach = (foreR.position.length() + handR.position.length()) * scale * 0.97;
  const shToHand = handTargetW.clone().sub(shWorld);

  if (shToHand.length() > maxArmReach && pLenW > 0.05) {
    // Project handTargetW onto intersection of sphere(shWorld, maxArmReach) and sphere(targetWorld, pLenW)
    const shToTgt = targetWorld.clone().sub(shWorld);
    const D = shToTgt.length();
    if (D > 1e-4 && D < maxArmReach + pLenW - 0.01) {
      const uDir = shToTgt.clone().multiplyScalar(1 / D);
      // Distance from targetWorld along -uDir to circle plane
      const a = (pLenW * pLenW + D * D - maxArmReach * maxArmReach) / (2 * D);
      const rSq = Math.max(0, pLenW * pLenW - a * a);
      const r = Math.sqrt(rSq);
      const circleCenter = targetWorld.clone().addScaledVector(uDir, -a);
      // Keep hand as close as possible to original handTargetW on that circle
      const radial = handTargetW.clone().sub(circleCenter);
      radial.addScaledVector(uDir, -radial.dot(uDir));
      if (radial.lengthSq() < 1e-6) radial.copy(opts.elbowPoleWorld);
      radial.addScaledVector(uDir, -radial.dot(uDir));
      if (radial.lengthSq() < 1e-6) radial.set(0, -1, 0);
      radial.normalize();
      handTargetW = circleCenter.addScaledVector(radial, r);
      // Re-aim weapon axis from new handTargetW to targetWorld!
      const newAxis = targetWorld.clone().sub(handTargetW).normalize();
      qWeapon = makeWeaponQuat(newAxis, upHint);
      // Fine-correct for any transverse wOff (x, y) component
      const corrVec = pLocal.clone().multiplyScalar(scale).applyQuaternion(qWeapon);
      handTargetW = targetWorld.clone().sub(corrVec);
    }
  }

  // Keep weapon bone local rotation clean so handR drives the weapon orientation
  weapon.quaternion.identity();
  if (weapon.rest) weapon.position.copy(weapon.rest.p);

  const rightIK = solveArmIKWorld(actor, 'R', handTargetW, opts.elbowPoleWorld, {
    weight: opts.weight ?? 1.0,
    handWorldQuat: qWeapon,
  });

  // Re-verify actual weapon anchor world point after IK
  getWeaponAnchorWorld(actor, anchor, outPt);
  const contactErrorM = outPt.distanceTo(targetWorld);

  let leftIK: ArmIKResult | null = null;
  if (opts.offhandAnchor && opts.offhandPoleWorld) {
    leftIK = lockOffhandToWeapon(actor, opts.offhandAnchor, opts.offhandPoleWorld, {
      weight: opts.weight ?? 1.0,
      alignHandToWeapon: true,
    });
  }

  return {
    weaponPointWorld: outPt,
    contactErrorM,
    rightIK,
    leftIK,
  };
}

// ------------------------------------------------------------------ 2. Contact Event Record, Actor-Only Hitstop & Reverse Recoil Wave

export interface FightContactRecord {
  id: string;
  /** Setpiece/fight clock time when contact begins (seconds). */
  at: number;
  /** Actor-only hitstop duration in seconds (3-4 frames @ 30fps = 0.10..0.133s; camera keeps moving!). */
  hitstopSec: number;
  /** 'clash' = weapon meets weapon; 'hit' = weapon strikes target; 'whiff' = near-miss with clearance. */
  kind: 'clash' | 'hit' | 'whiff';
  attackerPoint: WeaponLocalAnchor;
  defenderPoint: WeaponLocalAnchor;
  /** World-space contact target (for 'clash'/'hit') or closest pass point (for 'whiff'). */
  contactWorld: readonly [number, number, number];
  /** Recoil kickback angle (rad, 5-10 deg = 0.087..0.175 rad) propagating wrist -> elbow -> shoulder. */
  recoilRad: number;
  /** For 'whiff': vertical clearance above defender head (metres). */
  clearanceM?: number;
}

export interface ContactEvalState {
  inHitstop: boolean;
  /** Local progress inside hitstop 0..1 (0 before, 1 after). */
  hitstopU: number;
  /** Actor-clock time (pauses during hitstop while camera clock continues!). */
  actorT: number;
  /** Time elapsed since hitstop ended (<0 before release). */
  postReleaseSec: number;
  /** True on the first instant contact begins (for sparking/audio). */
  atContact: boolean;
}

/**
 * Evaluate actor-only hitstop clock against a list of ordered FightContactRecords.
 * Actors & weapons freeze during [rec.at, rec.at + rec.hitstopSec] while the camera keeps moving smoothly!
 */
export function evalActorHitstopClock(
  clockT: number,
  contacts: readonly FightContactRecord[],
): ContactEvalState {
  let frozenAcc = 0;
  for (const c of contacts) {
    const start = c.at;
    const end = c.at + c.hitstopSec;
    if (clockT < start) {
      return {
        inHitstop: false,
        hitstopU: 0,
        actorT: clockT - frozenAcc,
        postReleaseSec: -1,
        atContact: false,
      };
    }
    if (clockT <= end) {
      const u = c.hitstopSec > 1e-4 ? clamp01((clockT - start) / c.hitstopSec) : 1;
      return {
        inHitstop: true,
        hitstopU: u,
        actorT: start - frozenAcc,
        postReleaseSec: -1,
        atContact: u < 0.25,
      };
    }
    frozenAcc += c.hitstopSec;
  }
  const last = contacts[contacts.length - 1];
  const post = last ? clockT - (last.at + last.hitstopSec) : -1;
  return {
    inHitstop: false,
    hitstopU: 1,
    actorT: clockT - frozenAcc,
    postReleaseSec: post,
    atContact: false,
  };
}

/**
 * Reverse kinematic recoil wave applied right after weapon contact:
 *   wrist kicks back FIRST (0.00s) -> elbow (+0.033s = 1 frame) -> shoulder (+0.066s = 2 frames)
 * by `recoilRad` (typically 0.10..0.17 rad = 6..10 deg), then damps cleanly back into the clash hold.
 */
export function applyContactRecoil(
  pose: CinePose,
  postReleaseSec: number,
  recoilRad = 0.14,
  dirSign: 1 | -1 = 1,
): void {
  if (postReleaseSec < 0 || postReleaseSec > 0.34) return;
  const pulse = (dt: number, peakT: number, decayT: number) => {
    if (dt <= 0) return 0;
    if (dt < peakT) return smoothstep(dt / peakT);
    return Math.exp(-((dt - peakT) / decayT));
  };
  const kWrist = pulse(postReleaseSec, 0.025, 0.075);
  const kElbow = pulse(postReleaseSec - 0.033, 0.030, 0.085);
  const kShldr = pulse(postReleaseSec - 0.066, 0.035, 0.095);

  // Wrist kicks back first
  pose.rot.handR[0] -= dirSign * recoilRad * 1.05 * kWrist;
  pose.rot.handL[0] -= dirSign * recoilRad * 0.85 * kWrist;
  // Elbow absorbs next
  pose.rot.foreR[0] -= dirSign * recoilRad * 0.85 * kElbow;
  pose.rot.foreL[0] -= dirSign * recoilRad * 0.70 * kElbow;
  // Shoulder + upper chest absorb last
  pose.rot.armR[0] -= dirSign * recoilRad * 0.65 * kShldr;
  pose.rot.armL[0] -= dirSign * recoilRad * 0.55 * kShldr;
  pose.rot.chest[0] -= dirSign * recoilRad * 0.30 * kShldr;
}

// ------------------------------------------------------------------ 3. Torso Capsule Anti-Interpenetration

export interface ActorTorsoCapsule {
  radius: number;
  yBot: number;
  yTop: number;
}

const TORSO_CAPSULE_CACHE = new WeakMap<object, ActorTorsoCapsule>();

/** Measure an actor's torso capsule radius & vertical span directly from their hips/chest voxel meshes. */
export function measureActorTorsoCapsule(actor: BattleActor): ActorTorsoCapsule {
  const cached = TORSO_CAPSULE_CACHE.get(actor.bones);
  if (cached) return cached;

  const scale = actor.root.scale.x || 1.0;
  const box = new THREE.Box3();
  let has = false;
  for (const name of ['hips', 'spine', 'chest'] as const) {
    const bn = actor.bones[name];
    if (!bn) continue;
    for (const ch of bn.children) {
      if (ch instanceof THREE.Mesh && ch.geometry) {
        ch.geometry.computeBoundingBox();
        if (ch.geometry.boundingBox && !ch.geometry.boundingBox.isEmpty()) {
          const b = ch.geometry.boundingBox.clone();
          b.min.add(ch.position);
          b.max.add(ch.position);
          box.union(b);
          has = true;
        }
      }
    }
  }

  let radius = 0.28 * scale;
  let yBot = 0.72 * scale;
  let yTop = 1.42 * scale;
  if (has) {
    const hx = (box.max.x - box.min.x) * 0.5 * scale;
    const hz = (box.max.z - box.min.z) * 0.5 * scale;
    // Use RMS horizontal half-extent clamped to reasonable body capsule bounds
    radius = clamp(Math.sqrt(0.5 * (hx * hx + hz * hz)), 0.22 * scale, 0.50 * scale);
    const hipY = (actor.bones.hips?.rest?.p.y ?? 0.75) * scale;
    const neckY = (actor.bones.neck?.rest?.p.y ?? 1.38) * scale;
    yBot = hipY;
    yTop = Math.max(hipY + 0.35, neckY);
  }
  const cap = { radius, yBot, yTop };
  TORSO_CAPSULE_CACHE.set(actor.bones, cap);
  return cap;
}

/** Measure horizontal center-to-center distance between two actors' world torso axes (mid-chest/hips). */
export function measureTorsoCapsuleDist(actorA: BattleActor, actorB: BattleActor): number {
  actorA.root.updateMatrixWorld(true);
  actorB.root.updateMatrixWorld(true);
  const pA = _v0;
  const pB = _v1;
  (actorA.bones.spine ?? actorA.bones.hips ?? actorA.body).getWorldPosition(pA);
  (actorB.bones.spine ?? actorB.bones.hips ?? actorB.body).getWorldPosition(pB);
  return Math.hypot(pA.x - pB.x, pA.z - pB.z);
}

/**
 * Enforce minimum torso capsule distance between two combatants (default >= 0.70m, or sum of radii).
 * Ensures weapons & outstretched arms occupy the space between them with ZERO body/hat interpenetration.
 * `biasB` controls who yields: 0 = only A moves, 1 = only B moves, 0.5 = split evenly.
 */
export function enforceTorsoSeparation(
  actorA: BattleActor,
  actorB: BattleActor,
  minDist = 0.72,
  biasB = 0.5,
): number {
  const capA = measureActorTorsoCapsule(actorA);
  const capB = measureActorTorsoCapsule(actorB);
  const req = Math.max(minDist, capA.radius + capB.radius + 0.04);

  actorA.root.updateMatrixWorld(true);
  actorB.root.updateMatrixWorld(true);
  const pA = _v0;
  const pB = _v1;
  (actorA.bones.spine ?? actorA.bones.hips ?? actorA.body).getWorldPosition(pA);
  (actorB.bones.spine ?? actorB.bones.hips ?? actorB.body).getWorldPosition(pB);

  let dx = pB.x - pA.x;
  let dz = pB.z - pA.z;
  let dist = Math.hypot(dx, dz);
  if (dist >= req) return dist;

  if (dist < 1e-4) {
    dx = 1;
    dz = 0;
    dist = 1;
  } else {
    dx /= dist;
    dz /= dist;
  }
  const push = req - dist;
  const moveA = push * (1 - clamp01(biasB));
  const moveB = push * clamp01(biasB);

  actorA.root.position.x -= dx * moveA;
  actorA.root.position.z -= dz * moveA;
  actorA.home.x = actorA.root.position.x;
  actorA.home.z = actorA.root.position.z;

  actorB.root.position.x += dx * moveB;
  actorB.root.position.z += dz * moveB;
  actorB.home.x = actorB.root.position.x;
  actorB.home.z = actorB.root.position.z;

  actorA.root.updateMatrixWorld(true);
  actorB.root.updateMatrixWorld(true);
  return req;
}

// ------------------------------------------------------------------ 4. Kinematic Wave ("力从腰出") & Slow-Fast Strike Curves ("先慢后快")

/** Outgoing strike stagger (1-2 frames @ 30fps per link): feet/hips -> torso -> shoulders -> elbows -> wrists/tip. */
export const STRIKE_WAVE_STAGGER: Partial<Record<CineBoneGroup, number>> = {
  root: 0.0,
  legs: 0.0,
  legL: 0.0,
  legR: 0.0,
  torso: 0.033,
  head: 0.018,
  armL: 0.066,
  armR: 0.066,
  foreL: 0.105,
  foreR: 0.115,
};

/** Reversed windup stagger: weapon tip & forearms pull back first, torso & hips finish coiling last! */
export const WINDUP_WAVE_STAGGER: Partial<Record<CineBoneGroup, number>> = {
  foreR: 0.0,
  foreL: 0.015,
  armR: 0.033,
  armL: 0.042,
  head: 0.025,
  torso: 0.066,
  root: 0.095,
  legs: 0.095,
};

/** Sample a CineTrack with explicit strike or windup kinematic wave staggering. */
export function sampleFightWave(
  actor: BattleActor,
  track: CineTrack,
  t: number,
  mode: 'strike' | 'windup',
  out: CinePose,
): CinePose {
  const waveTrack: CineTrack = {
    keys: track.keys,
    stagger: mode === 'strike' ? STRIKE_WAVE_STAGGER : WINDUP_WAVE_STAGGER,
  };
  return sampleCineTrack(actor, waveTrack, t, out);
}

export interface StrikePhaseSpec {
  /** Slow readable windup duration (0.30..0.50s). */
  windupSec: number;
  /** Explosive burst duration (3-5 frames @ 30fps = 0.10..0.167s). */
  burstSec: number;
  /** Contact hitstop freeze (3-4 frames = 0.10..0.133s). */
  hitstopSec: number;
  /** Inertial follow-through carrying torso past contact (0.12..0.22s). */
  followSec: number;
  /** Recovery back into combat stance (0.30..0.40s). */
  settleSec: number;
}

export type StrikeStage = 'windup' | 'burst' | 'hitstop' | 'follow' | 'settle';

export interface StrikePhaseEval {
  stage: StrikeStage;
  /** Non-linear shaped progress within the current stage (0..1). */
  stageU: number;
  /** Normalized weapon-swing progress 0 (start) -> 0.25 (max coil) -> 1.0 (contact/impact) -> 1.15 (follow overshoot) -> 0 (settle). */
  swingCoord: number;
}

/**
 * Evaluate a strict 5-stage non-linear strike timing curve (NEVER uniform linear interpolation!):
 *   windup (slow ease-out coil) -> burst (explosive quintic whip, peak/mean speed >= 4x!) ->
 *   hitstop (freeze) -> follow (damped overshoot) -> settle (smooth return to stance).
 */
export function evalStrikePhase(t: number, spec: StrikePhaseSpec): StrikePhaseEval {
  const t0 = 0;
  const t1 = t0 + spec.windupSec;
  const t2 = t1 + spec.burstSec;
  const t3 = t2 + spec.hitstopSec;
  const t4 = t3 + spec.followSec;
  const t5 = t4 + spec.settleSec;

  if (t <= t1) {
    const u = clamp01(t / Math.max(1e-4, spec.windupSec));
    // Slow-in, hold near top of coil so silhouette reads clearly!
    const shaped = 1 - Math.pow(1 - u, 2.2);
    return { stage: 'windup', stageU: shaped, swingCoord: -shaped };
  }
  if (t <= t2) {
    const u = clamp01((t - t1) / Math.max(1e-4, spec.burstSec));
    // Explosive late acceleration: weapon whips through the final 3-4 frames!
    const shaped = Math.pow(u, 2.8);
    return { stage: 'burst', stageU: shaped, swingCoord: -1 + 2 * shaped };
  }
  if (t <= t3) {
    const u = clamp01((t - t2) / Math.max(1e-4, spec.hitstopSec));
    return { stage: 'hitstop', stageU: u, swingCoord: 1.0 };
  }
  if (t <= t4) {
    const u = clamp01((t - t3) / Math.max(1e-4, spec.followSec));
    const shaped = 1 - Math.pow(1 - u, 2.6);
    return { stage: 'follow', stageU: shaped, swingCoord: 1.0 + 0.18 * shaped };
  }
  const u = clamp01((t - t4) / Math.max(1e-4, t5 - t4));
  const shaped = smoothstep(u);
  return { stage: 'settle', stageU: shaped, swingCoord: 1.18 * (1 - shaped) };
}

// ------------------------------------------------------------------ 5. Grounded Stance, Alive Boss Idle, Foot-Plant Anti-Slide & Knockback

/**
 * Add alive weight-shifting, micro foot-pressure modulation, and weapon-tip motion
 * so bosses and fighters NEVER look like stiff scarecrows while waiting or holding stance.
 */
export function applyBossAliveStance(
  pose: CinePose,
  t: number,
  amp = 1.0,
): void {
  const shift = Math.sin(t * 2.15);
  const breath = Math.sin(t * 3.10);
  const tipWave = Math.sin(t * 2.15 - 0.65);

  pose.hipOff[0] += shift * 0.045 * amp;
  pose.hipOff[1] -= Math.abs(shift) * 0.015 * amp + (0.5 + 0.5 * breath) * 0.018 * amp;
  pose.rot.hips[1] += shift * 0.065 * amp;
  pose.rot.spine[0] += breath * 0.045 * amp;
  pose.rot.chest[1] -= shift * 0.055 * amp;
  pose.rot.head[1] += shift * 0.040 * amp;
  // Weapon hand & shaft subtly breathe/heft out-of-phase with hips
  pose.rot.armR[0] += tipWave * 0.065 * amp;
  pose.rot.foreR[0] += tipWave * 0.055 * amp;
}

/**
 * Foot-plant anti-slide lock for grounded stances & landings:
 * Records the world-space position of each foot when planted, and solves 2-bone Foot IK
 * every frame so planted soles stay locked within <= 2cm of their touchdown point!
 */
export class FootPlantLock {
  private plantedL: THREE.Vector3 | null = null;
  private plantedR: THREE.Vector3 | null = null;

  reset() {
    this.plantedL = null;
    this.plantedR = null;
  }

  /** Lock or release each foot independently. Call AFTER root position & hipOff are set. */
  apply(
    actor: BattleActor,
    pose: CinePose,
    lockL: boolean,
    lockR: boolean,
    opts?: { splayL?: number; splayR?: number; maxReachPad?: number },
  ): void {
    const b = actor.bones;
    if (!b.footL || !b.footR) return;
    const scale = actor.root.scale.x || 1.0;
    const { H, T, S, ANK } = measureLegMetrics(actor);

    const solveSide = (
      side: 'L' | 'R',
      locked: boolean,
      stored: THREE.Vector3 | null,
      splay: number,
    ): THREE.Vector3 | null => {
      if (!locked) return null;
      const foot = b[`foot${side}`];
      const leg = b[`leg${side}`];
      if (!foot || !leg) return null;

      if (!stored) {
        actor.root.updateMatrixWorld(true);
        const p = foot.getWorldPosition(new THREE.Vector3());
        p.y = ANK * scale;
        stored = p;
      }

      // Convert stored world foot position into actor.root local space
      const loc = actor.root.worldToLocal(stored.clone());
      const hipY = H + pose.hipOff[1] + pose.bodyPos[1] / scale;
      const hipZ = pose.hipOff[2];
      const footZ = clamp(loc.z, hipZ - (T + S) * 0.88, hipZ + (T + S) * 0.88);
      const [thighRx, shinRx, footRx] = solveFootIK(T, S, hipY, hipZ, ANK, footZ, 0);
      pose.rot[`leg${side}`][0] = thighRx;
      pose.rot[`leg${side}`][2] = splay;
      pose.rot[`shin${side}`][0] = shinRx;
      pose.rot[`foot${side}`][0] = footRx;
      pose.rot[`foot${side}`][2] = -splay;
      return stored;
    };

    this.plantedL = solveSide('L', lockL, this.plantedL, opts?.splayL ?? 0.16);
    this.plantedR = solveSide('R', lockR, this.plantedR, opts?.splayR ?? -0.16);
  }
}

export interface ParabolicJumpState {
  /** World height Y above ground (exact parabola: 4 * peakH * u * (1 - u)). */
  y: number;
  /** Phase 0..1: 0..0.42 ascending leg-tuck, 0.42..0.58 apex hang, 0.58..1.0 descending leg-extension. */
  airU: number;
  /** Leg tuck weight 0..1 (peaks at apex, releases into reach-for-ground before landing!). */
  tuckK: number;
  /** Landing reach extension weight 0..1 (peaks just before touchdown!). */
  extendK: number;
}

/** Exact gravity parabolic trajectory + tuck-to-extend aerial phase evaluator. */
export function evalParabolicLeap(airU: number, peakH: number): ParabolicJumpState {
  const u = clamp01(airU);
  const y = 4.0 * peakH * u * (1.0 - u);
  // Tuck peaks around u = 0.45, then extends smoothly from 0.58 -> 0.96 so legs reach for the flagstones!
  const tuckK = u < 0.45 ? smoothstep(u / 0.45) : 1 - smoothstep((u - 0.45) / 0.35);
  const extendK = smoothstep((u - 0.56) / 0.38);
  return { y, airU: u, tuckK, extendK };
}

/**
 * Weighted hit/knockback overlay:
 *   head whips back FIRST -> spine/chest fold -> arms fly open -> legs skid backward.
 */
export function applyWeightedHitOverlay(
  pose: CinePose,
  hitAge: number,
  strength = 1.0,
): void {
  if (hitAge < 0 || hitAge > 0.45) return;
  const envHead = hitAge < 0.06 ? smoothstep(hitAge / 0.06) : Math.exp(-(hitAge - 0.06) / 0.12);
  const envTorso = hitAge < 0.03 ? 0 : hitAge < 0.11 ? smoothstep((hitAge - 0.03) / 0.08) : Math.exp(-(hitAge - 0.11) / 0.16);
  const envArms = hitAge < 0.05 ? 0 : hitAge < 0.14 ? smoothstep((hitAge - 0.05) / 0.09) : Math.exp(-(hitAge - 0.14) / 0.18);

  pose.rot.head[0] += -0.48 * strength * envHead;
  pose.rot.neck[0] += -0.22 * strength * envHead;
  pose.rot.spine[0] += -0.34 * strength * envTorso;
  pose.rot.chest[0] += -0.26 * strength * envTorso;
  pose.rot.armL[2] += 0.32 * strength * envArms;
  pose.rot.armR[2] -= 0.32 * strength * envArms;
}

// ------------------------------------------------------------------ 6. Quantitative Gate Measurement Helper

export interface FightGateFrameSample {
  t: number;
  shiftT: number;
  torsoCapsuleDistM: number;
  weaponContactDistM: number;
  headToHeadDistM: number;
  heroBladeMidWorld: [number, number, number];
  bossHalberdClashWorld: [number, number, number];
  bossHalberdTipWorld: [number, number, number];
  bossHandLToShaftM: number;
  bossHandRToShaftM: number;
  heroFootLWorld: [number, number, number];
  heroFootRWorld: [number, number, number];
  bossFootLWorld: [number, number, number];
  bossFootRWorld: [number, number, number];
  /** Posture measurements for Beat 4 pose gates. */
  bossHipY: number;
  bossHipDropM: number;
  bossKneeLDeg: number;
  bossKneeRDeg: number;
  bossHandLAboveHeadM: number;
  bossHandRAboveHeadM: number;
  heroHipY: number;
  heroHipDropM: number;
  heroHandLAboveHeadM: number;
  heroHandRAboveHeadM: number;
  /** Minimum distance (%) from head top/center to any of the 4 viewport edges (-1 if behind camera). */
  heroHeadMinEdgePct: number;
  bossHeadMinEdgePct: number;
  /** Local bone quaternions [x,y,z,w] for freeze detection (sum of per-bone angle deltas across frames). */
  heroBoneQuats: Record<string, [number, number, number, number]>;
  bossBoneQuats: Record<string, [number, number, number, number]>;
  /** Leap pillar & downswing arc telemetry (task 24a3). */
  bossTorsoFromVertDeg: number;
  bossTorsoForwardLeanDeg: number;
  bossThighLFromVertDeg: number;
  bossThighRFromVertDeg: number;
  bossHalberdFromVertDeg: number;
  bossHalberdProfileAngleDeg: number;
  /** Exact 3D torso orientation & halberd shaft direction for seam continuity checks (task 24a4). */
  bossTorsoWorldQuat: [number, number, number, number];
  bossTorsoYawDeg: number;
  bossHalberdShaftDirWorld: [number, number, number];
  /** Descent seam telemetry: interior knee angles (180 - bend) & shaft butt relative to chest (task 24a5). */
  bossKneeAngleLDeg: number;
  bossKneeAngleRDeg: number;
  bossHalberdButtAboveChestM: number;
  bossHalberdButtForwardOfChestM: number;
  /** Bind press/push & clearance telemetry (task 24a3). */
  bossHeadForwardOfHipsM: number;
  bossHandsAvgY: number;
  heroHandsAvgY: number;
  heroHeadTopY: number;
  heroHeadWorldPitchDeg: number;
  bossShaftToHeadMinDistM: number;
  clashPointScreenPx: [number, number];
  clashMashCount?: number;
  clashMashAge?: number;
}

const FREEZE_TRACK_BONES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR',
  'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR',
] as const;

function captureBoneQuats(actor: BattleActor): Record<string, [number, number, number, number]> {
  const out: Record<string, [number, number, number, number]> = {};
  for (const bn of FREEZE_TRACK_BONES) {
    const b = actor.bones[bn];
    if (!b) continue;
    const q = b.quaternion;
    out[bn] = [+q.x.toFixed(5), +q.y.toFixed(5), +q.z.toFixed(5), +q.w.toFixed(5)];
  }
  return out;
}

function measureKneeBendDeg(actor: BattleActor, side: 'L' | 'R'): number {
  const leg = actor.bones[`leg${side}`];
  const shin = actor.bones[`shin${side}`];
  const foot = actor.bones[`foot${side}`];
  if (!leg || !shin || !foot) return 0;
  const pH = leg.getWorldPosition(_v0);
  const pK = shin.getWorldPosition(_v1);
  const pA = foot.getWorldPosition(_v2);
  const v1 = _v3.copy(pK).sub(pH).normalize();
  const v2 = _v4.copy(pA).sub(pK).normalize();
  const c = clamp(v1.dot(v2), -1, 1);
  return +(Math.acos(c) * (180 / Math.PI)).toFixed(1);
}

function measureHeadTopY(actor: BattleActor): number {
  // Measure actual skull/head top (Hero hat pivot sits above skull at y=55; Boss hat/turban base sits at y=64)
  const hb = actor.bones.hat ?? actor.bones.head ?? actor.body;
  const p = hb.getWorldPosition(_v0);
  if (actor.bones.hat) {
    // Hero hat is a wide conical bamboo hat perched above the head; skull crown is ~0.04m below hat pivot.
    // Boss (scale > 1.02) turban starts at skull crown (hat pivot).
    const isBoss = (actor.root.scale.x || 1.0) > 1.03;
    return isBoss ? p.y : p.y - 0.04;
  }
  return p.y + 0.28;
}

function minEdgePctForPoint(p: THREE.Vector3, cam?: THREE.Camera): number {
  if (!cam) return -1;
  const ndc = _v5.copy(p).project(cam);
  if (ndc.z <= -1 || ndc.z >= 1) return -1;
  const px = (ndc.x + 1) * 50;
  const py = (ndc.y + 1) * 50;
  return +Math.min(px, 100 - px, py, 100 - py).toFixed(2);
}

/** Point-to-segment distance in 3D (used to verify both hands stay glued to the halberd shaft!). */
function distPointToSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const ab = _v2.copy(b).sub(a);
  const ap = _v3.copy(p).sub(a);
  const lenSq = ab.lengthSq();
  if (lenSq < 1e-8) return p.distanceTo(a);
  const t = clamp01(ap.dot(ab) / lenSq);
  const proj = _v4.copy(a).addScaledVector(ab, t);
  return p.distanceTo(proj);
}

/** Measure every quantitative gate metric for the current frame (used by gates.json verification). */
export function measureFightGateFrame(
  t: number,
  shiftT: number,
  hero: BattleActor,
  boss: BattleActor,
  cam?: THREE.Camera,
  extra?: { clashMashCount?: number; clashMashAge?: number },
): FightGateFrameSample {
  hero.root.updateMatrixWorld(true);
  boss.root.updateMatrixWorld(true);
  if (cam) cam.updateMatrixWorld(true);

  const r3 = (v: THREE.Vector3): [number, number, number] => [
    +v.x.toFixed(4),
    +v.y.toFixed(4),
    +v.z.toFixed(4),
  ];

  const torsoCapsuleDistM = +measureTorsoCapsuleDist(hero, boss).toFixed(4);
  const heroMid = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3());
  const bossClash = getWeaponAnchorWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, new THREE.Vector3());
  const bossTip = getWeaponAnchorWorld(boss, WEAPON_ANCHORS.shileiHalberdTip, new THREE.Vector3());
  const weaponContactDistM = +heroMid.distanceTo(bossClash).toFixed(4);

  // Halberd shaft segment: from butt (-0.66m) to socket (+1.47m) in boss.bones.weapon local coords
  const wb = boss.bones.weapon ?? boss.bones.handR ?? boss.body;
  const shaftA = wb.localToWorld(new THREE.Vector3(0, 0, -0.66));
  const shaftB = wb.localToWorld(new THREE.Vector3(0, 0, 1.47));
  const bossHandL = (boss.bones.offhand ?? boss.bones.handL ?? boss.body).getWorldPosition(new THREE.Vector3());
  const bossHandR = (boss.bones.weapon ?? boss.bones.handR ?? boss.body).getWorldPosition(new THREE.Vector3());
  const bossHandLToShaftM = +distPointToSegment(bossHandL, shaftA, shaftB).toFixed(4);
  const bossHandRToShaftM = +distPointToSegment(bossHandR, shaftA, shaftB).toFixed(4);

  const hFL = (hero.bones.footL ?? hero.body).getWorldPosition(new THREE.Vector3());
  const hFR = (hero.bones.footR ?? hero.body).getWorldPosition(new THREE.Vector3());
  const bFL = (boss.bones.footL ?? boss.body).getWorldPosition(new THREE.Vector3());
  const bFR = (boss.bones.footR ?? boss.body).getWorldPosition(new THREE.Vector3());

  // Head-to-head distance & posture measurements
  const hHeadW = (hero.bones.head ?? hero.body).getWorldPosition(new THREE.Vector3());
  const bHeadW = (boss.bones.head ?? boss.body).getWorldPosition(new THREE.Vector3());
  hHeadW.y += 0.22;
  bHeadW.y += 0.26;
  const headToHeadDistM = +hHeadW.distanceTo(bHeadW).toFixed(4);

  const bScale = boss.root.scale.x || 1.0;
  const hScale = hero.root.scale.x || 1.0;
  const bossStandHipY = (boss.bones.hips?.rest?.p.y ?? 0.70) * bScale;
  const heroStandHipY = (hero.bones.hips?.rest?.p.y ?? 0.77) * hScale;
  const bossHipW = (boss.bones.hips ?? boss.body).getWorldPosition(new THREE.Vector3());
  const heroHipW = (hero.bones.hips ?? hero.body).getWorldPosition(new THREE.Vector3());
  const bossHipY = +bossHipW.y.toFixed(4);
  const heroHipY = +heroHipW.y.toFixed(4);
  const bossHipDropM = +(bossStandHipY - bossHipY).toFixed(4);
  const heroHipDropM = +(heroStandHipY - heroHipY).toFixed(4);

  const bossHeadTopY = measureHeadTopY(boss);
  const heroHeadTopY = measureHeadTopY(hero);
  const heroHandLW = (hero.bones.offhand ?? hero.bones.handL ?? hero.body).getWorldPosition(new THREE.Vector3());
  const heroHandRW = (hero.bones.handR ?? hero.body).getWorldPosition(new THREE.Vector3());

  // Check both head center & head top for screen margin so turban/hat stays inside frame
  const heroHeadTopPt = (hero.bones.hat ?? hero.bones.head ?? hero.body).getWorldPosition(new THREE.Vector3());
  heroHeadTopPt.y += 0.08;
  const bossHeadTopPt = (boss.bones.hat ?? boss.bones.head ?? boss.body).getWorldPosition(new THREE.Vector3());
  bossHeadTopPt.y += 0.08;
  const heroHeadMinEdgePct = Math.min(minEdgePctForPoint(hHeadW, cam), minEdgePctForPoint(heroHeadTopPt, cam));
  const bossHeadMinEdgePct = Math.min(minEdgePctForPoint(bHeadW, cam), minEdgePctForPoint(bossHeadTopPt, cam));

  // ---- Task 24a3 telemetry: pillar detection, halberd arc, bind press/push ----
  const bNeckW = (boss.bones.neck ?? boss.bones.chest ?? boss.body).getWorldPosition(new THREE.Vector3());
  const torsoVec = bNeckW.clone().sub(bossHipW);
  const torsoLen = Math.max(1e-4, torsoVec.length());
  const bossTorsoFromVertDeg = +(Math.acos(clamp(Math.abs(torsoVec.y) / torsoLen, 0, 1)) * (180 / Math.PI)).toFixed(2);
  // Boss forward horizontal unit direction (from boss toward hero, or boss root +Z)
  const bossFwd = new THREE.Vector3(Math.sin(boss.root.rotation.y), 0, Math.cos(boss.root.rotation.y)).normalize();
  const torsoFwdComp = torsoVec.x * bossFwd.x + torsoVec.z * bossFwd.z;
  const bossTorsoForwardLeanDeg = +(Math.atan2(torsoFwdComp, Math.max(1e-4, torsoVec.y)) * (180 / Math.PI)).toFixed(2);
  const headDelta = bHeadW.clone().sub(bossHipW);
  const bossHeadForwardOfHipsM = +(headDelta.x * bossFwd.x + headDelta.z * bossFwd.z).toFixed(4);

  const thighFromVert = (side: 'L' | 'R') => {
    const leg = boss.bones[`leg${side}`];
    const shin = boss.bones[`shin${side}`];
    if (!leg || !shin) return 0;
    const d = shin.getWorldPosition(new THREE.Vector3()).sub(leg.getWorldPosition(new THREE.Vector3()));
    const l = Math.max(1e-4, d.length());
    return +(Math.acos(clamp(Math.abs(d.y) / l, 0, 1)) * (180 / Math.PI)).toFixed(2);
  };
  const bossThighLFromVertDeg = thighFromVert('L');
  const bossThighRFromVertDeg = thighFromVert('R');

  const shaftDir = shaftB.clone().sub(shaftA).normalize();
  const bossHalberdFromVertDeg = +(Math.acos(clamp(Math.abs(shaftDir.y), 0, 1)) * (180 / Math.PI)).toFixed(2);
  // Side-profile angle (deg): 0° = pointing straight toward Liu Bai (-X), +90° = straight UP (+Y), +180° = straight BACK (+X), -90° = straight DOWN (-Y)
  const bossHalberdProfileAngleDeg = +(Math.atan2(shaftDir.y, -shaftDir.x) * (180 / Math.PI)).toFixed(2);

  // Exact 3D torso world orientation (chest bone) + facing yaw (deg) for seam continuity gate (task 24a4)
  const bChestBone = boss.bones.chest ?? boss.bones.spine ?? boss.body;
  const bChestQ = bChestBone.getWorldQuaternion(new THREE.Quaternion());
  const bossTorsoWorldQuat: [number, number, number, number] = [
    +bChestQ.x.toFixed(5),
    +bChestQ.y.toFixed(5),
    +bChestQ.z.toFixed(5),
    +bChestQ.w.toFixed(5),
  ];
  const bChestFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(bChestQ);
  const bossTorsoYawDeg = +(Math.atan2(bChestFwd.x, bChestFwd.z) * (180 / Math.PI)).toFixed(2);
  const bossHalberdShaftDirWorld: [number, number, number] = [
    +shaftDir.x.toFixed(5),
    +shaftDir.y.toFixed(5),
    +shaftDir.z.toFixed(5),
  ];

  // Descent seam telemetry (task 24a5): interior knee angles & shaft butt relative to chest
  const bossKneeLDeg = measureKneeBendDeg(boss, 'L');
  const bossKneeRDeg = measureKneeBendDeg(boss, 'R');
  const bossKneeAngleLDeg = +(180 - bossKneeLDeg).toFixed(1);
  const bossKneeAngleRDeg = +(180 - bossKneeRDeg).toFixed(1);
  const bChestW = bChestBone.getWorldPosition(new THREE.Vector3());
  const buttDelta = shaftA.clone().sub(bChestW);
  const bossHalberdButtAboveChestM = +(shaftA.y - bChestW.y).toFixed(4);
  const bossHalberdButtForwardOfChestM = +(buttDelta.x * bossFwd.x + buttDelta.z * bossFwd.z).toFixed(4);

  // Hero head/hat world pitch (deg): 0 = level, + = pitched forward, - = tilted backward toward sky
  const heroFwd = new THREE.Vector3(Math.sin(hero.root.rotation.y), 0, Math.cos(hero.root.rotation.y)).normalize();
  const hHeadBone = hero.bones.head ?? hero.body;
  const hHeadUp = new THREE.Vector3(0, 1, 0).applyQuaternion(hHeadBone.getWorldQuaternion(new THREE.Quaternion())).normalize();
  const heroHeadWorldPitchDeg = +(Math.atan2(hHeadUp.x * heroFwd.x + hHeadUp.z * heroFwd.z, hHeadUp.y) * (180 / Math.PI)).toFixed(2);

  const bossShaftToHeadMinDistM = +distPointToSegment(bHeadW, shaftA, shaftB).toFixed(4);
  const bossHandsAvgY = +((bossHandL.y + bossHandR.y) * 0.5).toFixed(4);
  const heroHandsAvgY = +((heroHandLW.y + heroHandRW.y) * 0.5).toFixed(4);

  let clashPointScreenPx: [number, number] = [-1, -1];
  if (cam) {
    const ndc = heroMid.clone().project(cam);
    clashPointScreenPx = [+((ndc.x + 1) * 640).toFixed(1), +((1 - ndc.y) * 360).toFixed(1)];
  }

  return {
    t: +t.toFixed(4),
    shiftT: +shiftT.toFixed(4),
    torsoCapsuleDistM,
    weaponContactDistM,
    headToHeadDistM,
    heroBladeMidWorld: r3(heroMid),
    bossHalberdClashWorld: r3(bossClash),
    bossHalberdTipWorld: r3(bossTip),
    bossHandLToShaftM,
    bossHandRToShaftM,
    heroFootLWorld: r3(hFL),
    heroFootRWorld: r3(hFR),
    bossFootLWorld: r3(bFL),
    bossFootRWorld: r3(bFR),
    bossHipY,
    bossHipDropM,
    bossKneeLDeg,
    bossKneeRDeg,
    bossKneeAngleLDeg,
    bossKneeAngleRDeg,
    bossHalberdButtAboveChestM,
    bossHalberdButtForwardOfChestM,
    bossHandLAboveHeadM: +(bossHandL.y - bossHeadTopY).toFixed(4),
    bossHandRAboveHeadM: +(bossHandR.y - bossHeadTopY).toFixed(4),
    heroHipY,
    heroHipDropM,
    heroHandLAboveHeadM: +(heroHandLW.y - heroHeadTopY).toFixed(4),
    heroHandRAboveHeadM: +(heroHandRW.y - heroHeadTopY).toFixed(4),
    heroHeadMinEdgePct,
    bossHeadMinEdgePct,
    heroBoneQuats: captureBoneQuats(hero),
    bossBoneQuats: captureBoneQuats(boss),
    bossTorsoFromVertDeg,
    bossTorsoForwardLeanDeg,
    bossThighLFromVertDeg,
    bossThighRFromVertDeg,
    bossHalberdFromVertDeg,
    bossHalberdProfileAngleDeg,
    bossTorsoWorldQuat,
    bossTorsoYawDeg,
    bossHalberdShaftDirWorld,
    bossHeadForwardOfHipsM,
    bossHandsAvgY,
    heroHandsAvgY,
    heroHeadTopY: +heroHeadTopY.toFixed(4),
    heroHeadWorldPitchDeg,
    bossShaftToHeadMinDistM,
    clashPointScreenPx,
    clashMashCount: extra?.clashMashCount,
    clashMashAge: extra?.clashMashAge,
  };
}

// ------------------------------------------------------------------ 7. Anatomical Hard Joint Limits & Validator (24c)

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

export const JOINT_LIMITS = {
  elbowMinDeg: 0,
  elbowMaxDeg: 145,
  elbowOffAxisMaxDeg: 3,
  wristMaxDeg: 60,
  upperArmTwistMinDeg: -70, // internal rotation limit (deg)
  upperArmTwistMaxDeg: 90,  // external rotation limit (deg)
  handBehindTorsoMaxM: 0.10,
  torsoTwistMaxDeg: 45,
  headTwistMaxDeg: 60,
} as const;

export interface JointLimitViolation {
  bone: string;
  kind:
    | 'elbow_axis'
    | 'elbow_angle'
    | 'wrist_angle'
    | 'upper_arm_twist'
    | 'hand_behind_torso'
    | 'torso_twist'
    | 'head_twist';
  value: number;
  limit: number;
}

export interface JointLimitReport {
  ok: boolean;
  violations: JointLimitViolation[];
  elbowLDeg: number;
  elbowRDeg: number;
  wristLDeg: number;
  wristRDeg: number;
  weaponTiltDeg: number;
  armLTwistDeg: number;
  armRTwistDeg: number;
  handLBehindM: number;
  handRBehindM: number;
  torsoTwistDeg: number;
  headTwistDeg: number;
}

const _jQ0 = new THREE.Quaternion();
const _jQ1 = new THREE.Quaternion();
const _jQ2 = new THREE.Quaternion();
const _jQ3 = new THREE.Quaternion();
const _jV0 = new THREE.Vector3();
const _jV1 = new THREE.Vector3();
const _jV2 = new THREE.Vector3();
const _jV3 = new THREE.Vector3();
const _jV4 = new THREE.Vector3();
const _jEul = new THREE.Euler();
const _V_DOWN = new THREE.Vector3(0, -1, 0);
const _V_FWD = new THREE.Vector3(0, 0, 1);
const _V_UP = new THREE.Vector3(0, 1, 0);
const _Q_RAISE_90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

/** Quaternion total rotation angle in degrees [0..180]. */
function quatAngleDeg(q: THREE.Quaternion): number {
  const w = clamp(Math.abs(q.w), 0, 1);
  return 2 * Math.acos(w) * RAD2DEG;
}

/** Signed yaw (deg) of a local quaternion around +Y via twist extraction. */
function quatYawDeg(q: THREE.Quaternion): number {
  const s = Math.hypot(q.y, q.w);
  if (s < 1e-6) return 0;
  let ty = q.y / s;
  let tw = q.w / s;
  if (tw < 0) {
    ty = -ty;
    tw = -tw;
  }
  return 2 * Math.atan2(ty, tw) * RAD2DEG;
}

/**
 * Singularity-free anatomical axial twist (deg) of upper arm (`armL`/`armR`) relative to `chest`.
 * Sign convention: positive = external (outward) rotation, negative = internal (inward) rotation.
 * Safe anatomical range: [-70°, +90°].
 */
export function measureUpperArmTwistDeg(actor: BattleActor, side: 'L' | 'R'): number {
  const chest = actor.bones.chest ?? actor.bones.spine ?? actor.body;
  const arm = actor.bones[`arm${side}`];
  if (!chest || !arm) return 0;
  actor.root.updateMatrixWorld(true);
  chest.getWorldQuaternion(_jQ0).invert();
  arm.getWorldQuaternion(_jQ1);
  // Relative quaternion of arm in chest frame
  _jQ2.copy(_jQ0).multiply(_jQ1).normalize();

  // Upper arm bone direction u (rest = -Y) and flexion axis zCur (rest = +Z) in chest frame
  const u = _jV0.copy(_V_DOWN).applyQuaternion(_jQ2).normalize();
  const zCur = _jV1.copy(_V_FWD).applyQuaternion(_jQ2).normalize();

  // Reference zero-twist flexion axis zZero via continuous swing
  if (u.y < 0.88) {
    _jQ3.setFromUnitVectors(_V_DOWN, u);
  } else {
    // Overhead zone: swing (-Y -> +Z) then (+Z -> u), zero singularity straight overhead
    _jQ3.setFromUnitVectors(_V_FWD, u).multiply(_Q_RAISE_90);
  }
  const zZero = _jV2.copy(_V_FWD).applyQuaternion(_jQ3).normalize();
  // Project both onto plane perpendicular to u
  zZero.addScaledVector(u, -zZero.dot(u)).normalize();
  zCur.addScaledVector(u, -zCur.dot(u)).normalize();

  // Signed angle around local +Y (= -u)
  const axisY = _jV3.copy(u).negate();
  const cross = _jV4.crossVectors(zZero, zCur);
  const rawDeg = Math.atan2(cross.dot(axisY), clamp(zZero.dot(zCur), -1, 1)) * RAD2DEG;
  return +(side === 'L' ? rawDeg : -rawDeg).toFixed(2);
}

/** Measure how far a hand sits behind the torso plane (m, > 0 means behind torso; 0 if at/above chest height). */
function measureHandBehindTorsoM(actor: BattleActor, side: 'L' | 'R'): number {
  const chest = actor.bones.chest ?? actor.bones.spine ?? actor.body;
  const hips = actor.bones.hips ?? actor.body;
  const hand = actor.bones[`hand${side}`];
  if (!chest || !hand) return 0;
  const chestW = chest.getWorldPosition(_jV0);
  const hipsW = hips.getWorldPosition(_jV1);
  const handW = hand.getWorldPosition(_jV2);
  // Allow overhead/above-chest windups freely (rule: "手在胸口高度以下时，不许跑到躯干后面超过 10 厘米")
  if (handW.y >= chestW.y + 0.04) return 0;

  chest.getWorldQuaternion(_jQ0);
  const chestFwd = _jV3.copy(_V_FWD).applyQuaternion(_jQ0);
  chestFwd.y = 0;
  if (chestFwd.lengthSq() < 1e-5) {
    chestFwd.set(Math.sin(actor.root.rotation.y), 0, Math.cos(actor.root.rotation.y));
  }
  chestFwd.normalize();

  // Torso center at mid-spine horizontally
  const midX = (chestW.x + hipsW.x) * 0.5;
  const midZ = (chestW.z + hipsW.z) * 0.5;
  const fwdDist = (handW.x - midX) * chestFwd.x + (handW.z - midZ) * chestFwd.z;
  return fwdDist < 0 ? +(-fwdDist).toFixed(4) : 0;
}

/** Measure elbow flexion (deg) and off-axis error (deg) from foreL/foreR local quaternion. */
function measureElbowJoint(fore?: THREE.Object3D): { bendDeg: number; offAxisDeg: number } {
  if (!fore) return { bendDeg: 0, offAxisDeg: 0 };
  _jEul.setFromQuaternion(fore.quaternion, 'XYZ');
  const bendDeg = +(-_jEul.x * RAD2DEG).toFixed(2);
  const offAxisDeg = +(Math.max(Math.abs(_jEul.y), Math.abs(_jEul.z)) * RAD2DEG).toFixed(2);
  return { bendDeg, offAxisDeg };
}

/** Validate all 5 anatomical hard joint limits on any BattleActor for the current frame. */
export function validateActorJointLimits(actor: BattleActor): JointLimitReport {
  actor.root.updateMatrixWorld(true);
  const b = actor.bones;
  const violations: JointLimitViolation[] = [];

  // 1. Elbows: 1-axis hinge only, 0..145 deg
  const eL = measureElbowJoint(b.foreL);
  const eR = measureElbowJoint(b.foreR);
  for (const [nm, e] of [['foreL', eL], ['foreR', eR]] as const) {
    if (e.offAxisDeg > JOINT_LIMITS.elbowOffAxisMaxDeg) {
      violations.push({ bone: nm, kind: 'elbow_axis', value: e.offAxisDeg, limit: JOINT_LIMITS.elbowOffAxisMaxDeg });
    }
    if (e.bendDeg < JOINT_LIMITS.elbowMinDeg - 0.5 || e.bendDeg > JOINT_LIMITS.elbowMaxDeg + 0.5) {
      violations.push({ bone: nm, kind: 'elbow_angle', value: e.bendDeg, limit: JOINT_LIMITS.elbowMaxDeg });
    }
  }

  // 2. Wrists (handL, handR) & weapon wrist tilt <= 60 deg
  const wristLDeg = b.handL ? +quatAngleDeg(b.handL.quaternion).toFixed(2) : 0;
  const wristRDeg = b.handR ? +quatAngleDeg(b.handR.quaternion).toFixed(2) : 0;
  const weaponTiltDeg = b.weapon ? +quatAngleDeg(b.weapon.quaternion).toFixed(2) : 0;
  if (wristLDeg > JOINT_LIMITS.wristMaxDeg + 0.5) {
    violations.push({ bone: 'handL', kind: 'wrist_angle', value: wristLDeg, limit: JOINT_LIMITS.wristMaxDeg });
  }
  if (wristRDeg > JOINT_LIMITS.wristMaxDeg + 0.5) {
    violations.push({ bone: 'handR', kind: 'wrist_angle', value: wristRDeg, limit: JOINT_LIMITS.wristMaxDeg });
  }
  if (weaponTiltDeg > JOINT_LIMITS.wristMaxDeg + 0.5) {
    violations.push({ bone: 'weapon', kind: 'wrist_angle', value: weaponTiltDeg, limit: JOINT_LIMITS.wristMaxDeg });
  }

  // 3. Upper arm axial twist in [-70, +90] deg
  const armLTwistDeg = measureUpperArmTwistDeg(actor, 'L');
  const armRTwistDeg = measureUpperArmTwistDeg(actor, 'R');
  if (armLTwistDeg < JOINT_LIMITS.upperArmTwistMinDeg - 0.5 || armLTwistDeg > JOINT_LIMITS.upperArmTwistMaxDeg + 0.5) {
    violations.push({ bone: 'armL', kind: 'upper_arm_twist', value: armLTwistDeg, limit: armLTwistDeg < 0 ? JOINT_LIMITS.upperArmTwistMinDeg : JOINT_LIMITS.upperArmTwistMaxDeg });
  }
  if (armRTwistDeg < JOINT_LIMITS.upperArmTwistMinDeg - 0.5 || armRTwistDeg > JOINT_LIMITS.upperArmTwistMaxDeg + 0.5) {
    violations.push({ bone: 'armR', kind: 'upper_arm_twist', value: armRTwistDeg, limit: armRTwistDeg < 0 ? JOINT_LIMITS.upperArmTwistMinDeg : JOINT_LIMITS.upperArmTwistMaxDeg });
  }

  // 4. Hands below chest height must not go > 0.10m behind torso
  const handLBehindM = measureHandBehindTorsoM(actor, 'L');
  const handRBehindM = measureHandBehindTorsoM(actor, 'R');
  if (handLBehindM > JOINT_LIMITS.handBehindTorsoMaxM + 0.002) {
    violations.push({ bone: 'handL', kind: 'hand_behind_torso', value: handLBehindM, limit: JOINT_LIMITS.handBehindTorsoMaxM });
  }
  if (handRBehindM > JOINT_LIMITS.handBehindTorsoMaxM + 0.002) {
    violations.push({ bone: 'handR', kind: 'hand_behind_torso', value: handRBehindM, limit: JOINT_LIMITS.handBehindTorsoMaxM });
  }

  // 5. Torso twist (chest relative to hips <= 45 deg) & Head relative to chest <= 60 deg
  let torsoTwistDeg = 0;
  if (b.hips && b.chest) {
    b.hips.getWorldQuaternion(_jQ0).invert();
    b.chest.getWorldQuaternion(_jQ1);
    _jQ2.copy(_jQ0).multiply(_jQ1).normalize();
    torsoTwistDeg = +Math.abs(quatYawDeg(_jQ2)).toFixed(2);
    if (torsoTwistDeg > JOINT_LIMITS.torsoTwistMaxDeg + 0.5) {
      violations.push({ bone: 'chest', kind: 'torso_twist', value: torsoTwistDeg, limit: JOINT_LIMITS.torsoTwistMaxDeg });
    }
  }
  let headTwistDeg = 0;
  if (b.chest && b.head) {
    b.chest.getWorldQuaternion(_jQ0).invert();
    b.head.getWorldQuaternion(_jQ1);
    _jQ2.copy(_jQ0).multiply(_jQ1).normalize();
    headTwistDeg = +quatAngleDeg(_jQ2).toFixed(2);
    if (headTwistDeg > JOINT_LIMITS.headTwistMaxDeg + 0.5) {
      violations.push({ bone: 'head', kind: 'head_twist', value: headTwistDeg, limit: JOINT_LIMITS.headTwistMaxDeg });
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    elbowLDeg: eL.bendDeg,
    elbowRDeg: eR.bendDeg,
    wristLDeg,
    wristRDeg,
    weaponTiltDeg,
    armLTwistDeg,
    armRTwistDeg,
    handLBehindM,
    handRBehindM,
    torsoTwistDeg,
    headTwistDeg,
  };
}

/** Clamp a bone's local quaternion angle to at most maxDeg (preserves rotation axis). */
function clampBoneQuatAngle(bone: THREE.Object3D | undefined, maxDeg: number): void {
  if (!bone) return;
  const ang = quatAngleDeg(bone.quaternion);
  if (ang <= maxDeg) return;
  const q = bone.quaternion;
  if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
  const sinHalf = Math.hypot(q.x, q.y, q.z);
  if (sinHalf < 1e-6) return;
  const halfNew = (maxDeg * DEG2RAD) * 0.5;
  const s = Math.sin(halfNew) / sinHalf;
  q.set(q.x * s, q.y * s, q.z * s, Math.cos(halfNew)).normalize();
}

/**
 * Enforce all 5 anatomical hard joint limits in-place on any BattleActor, then return the verified report.
 * Every move in the Move Library passes through this every frame.
 */
export function clampActorJointLimits(actor: BattleActor): JointLimitReport {
  const b = actor.bones;

  // 1. Torso twist (chest relative to hips <= 44 deg)
  if (b.hips && b.spine && b.chest) {
    actor.root.updateMatrixWorld(true);
    b.hips.getWorldQuaternion(_jQ0).invert();
    b.chest.getWorldQuaternion(_jQ1);
    _jQ2.copy(_jQ0).multiply(_jQ1).normalize();
    const yawDeg = quatYawDeg(_jQ2);
    if (Math.abs(yawDeg) > 44) {
      const scale = 44 / Math.abs(yawDeg);
      _jEul.setFromQuaternion(b.spine.quaternion, 'XYZ');
      b.spine.rotation.set(_jEul.x, _jEul.y * scale, _jEul.z);
      _jEul.setFromQuaternion(b.chest.quaternion, 'XYZ');
      b.chest.rotation.set(_jEul.x, _jEul.y * scale, _jEul.z);
    }
  }

  // 2. Head relative to chest <= 58 deg
  if (b.chest && b.neck && b.head) {
    actor.root.updateMatrixWorld(true);
    b.chest.getWorldQuaternion(_jQ0).invert();
    b.head.getWorldQuaternion(_jQ1);
    _jQ2.copy(_jQ0).multiply(_jQ1).normalize();
    const ang = quatAngleDeg(_jQ2);
    if (ang > 58) {
      const k = 58 / ang;
      clampBoneQuatAngle(b.neck, quatAngleDeg(b.neck.quaternion) * k);
      clampBoneQuatAngle(b.head, quatAngleDeg(b.head.quaternion) * k);
    }
  }

  // 3. Elbows: strict 1-axis hinge, 0..144 deg
  for (const fn of ['foreL', 'foreR'] as const) {
    const f = b[fn];
    if (!f) continue;
    _jEul.setFromQuaternion(f.quaternion, 'XYZ');
    const bx = clamp(_jEul.x, -144 * DEG2RAD, 0);
    f.rotation.set(bx, 0, 0);
  }

  // 4. Upper arm axial twist into [-68, +88] deg (preserves elbow direction!)
  actor.root.updateMatrixWorld(true);
  for (const side of ['L', 'R'] as const) {
    const arm = b[`arm${side}`];
    if (!arm) continue;
    const tw = measureUpperArmTwistDeg(actor, side);
    const clamped = clamp(tw, -68, 88);
    if (Math.abs(clamped - tw) > 0.05) {
      const deltaExternalDeg = clamped - tw;
      const deltaLocalYRad = (side === 'L' ? deltaExternalDeg : -deltaExternalDeg) * DEG2RAD;
      _jQ0.setFromAxisAngle(_V_UP, deltaLocalYRad);
      arm.quaternion.multiply(_jQ0).normalize();
    }
  }

  // 5. Wrists & weapon local tilt <= 58 deg
  clampBoneQuatAngle(b.handL, 58);
  clampBoneQuatAngle(b.handR, 58);
  clampBoneQuatAngle(b.weapon, 58);

  // 6. Hands below chest height: if > 9.5cm behind torso, pull hand forward via IK and re-clamp arm
  actor.root.updateMatrixWorld(true);
  for (const side of ['L', 'R'] as const) {
    const behind = measureHandBehindTorsoM(actor, side);
    if (behind > 0.095) {
      const hand = b[`hand${side}`];
      const chest = b.chest ?? b.spine ?? actor.body;
      if (hand && chest) {
        const handW = hand.getWorldPosition(new THREE.Vector3());
        chest.getWorldQuaternion(_jQ0);
        const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(_jQ0);
        fwd.y = 0;
        if (fwd.lengthSq() < 1e-5) fwd.set(Math.sin(actor.root.rotation.y), 0, Math.cos(actor.root.rotation.y));
        fwd.normalize();
        const pushM = behind - 0.085;
        handW.addScaledVector(fwd, pushM);
        const sideDir = new THREE.Vector3(fwd.z, 0, -fwd.x).multiplyScalar(side === 'L' ? 1 : -1);
        const pole = new THREE.Vector3().copy(sideDir).multiplyScalar(0.6).addScaledVector(fwd, -0.4).add(new THREE.Vector3(0, -0.7, 0)).normalize();
        solveArmIKWorld(actor, side, handW, pole);
        const f = b[`fore${side}`];
        if (f) {
          _jEul.setFromQuaternion(f.quaternion, 'XYZ');
          f.rotation.set(clamp(_jEul.x, -144 * DEG2RAD, 0), 0, 0);
        }
        const tw2 = measureUpperArmTwistDeg(actor, side);
        const cl2 = clamp(tw2, -68, 88);
        if (Math.abs(cl2 - tw2) > 0.05 && b[`arm${side}`]) {
          const dRad = (side === 'L' ? (cl2 - tw2) : -(cl2 - tw2)) * DEG2RAD;
          b[`arm${side}`]!.quaternion.multiply(_jQ0.setFromAxisAngle(_V_UP, dRad)).normalize();
        }
      }
    }
  }

  return validateActorJointLimits(actor);
}

// ------------------------------------------------------------------ 8. World-Space 2-Bone Leg IK (for Move Library)

/** Exact world-space 2-bone leg IK: pins `footL`/`footR` to `targetWorld` with zero planted-foot slip. */
export function solveLegIKWorldRig(
  actor: BattleActor,
  side: 'L' | 'R',
  targetWorld: THREE.Vector3,
  kneePoleWorld: THREE.Vector3,
  footYawWorld?: number,
): void {
  const b = actor.bones;
  const leg = b[`leg${side}`];
  const shin = b[`shin${side}`];
  const foot = b[`foot${side}`];
  if (!leg || !shin || !foot || !leg.parent) return;

  actor.root.updateMatrixWorld(true);
  const parent = leg.parent;
  const tgtLoc = _v0.copy(targetWorld);
  parent.worldToLocal(tgtLoc);

  parent.getWorldQuaternion(_q0).invert();
  const poleLoc = _v1.copy(kneePoleWorld).applyQuaternion(_q0);
  if (poleLoc.lengthSq() < 1e-6) poleLoc.set(side === 'L' ? 0.15 : -0.15, 0, 1);
  poleLoc.normalize();

  const S = leg.position;
  const delta = _v2.copy(tgtLoc).sub(S);
  const L1 = shin.position.length();
  const L2 = foot.position.length();
  const maxReach = Math.sqrt(Math.max(1e-6, L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(0.05)));
  const minReach = Math.sqrt(Math.max(1e-6, L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(2.42)));
  const rawDist = delta.length();
  const d = clamp(rawDist, minReach, maxReach);

  const dir = _v3.copy(delta);
  if (rawDist > 1e-6) dir.multiplyScalar(1 / rawDist);
  else dir.set(0, -1, 0);

  const poleOrtho = _v4.copy(poleLoc).addScaledVector(dir, -poleLoc.dot(dir));
  if (poleOrtho.lengthSq() < 1e-6) {
    poleOrtho.set(0, 0, 1).addScaledVector(dir, -dir.z);
  }
  poleOrtho.normalize();

  const along = (L1 * L1 + d * d - L2 * L2) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - along * along));

  const vUpper = _v5.copy(dir).multiplyScalar(along).addScaledVector(poleOrtho, h).normalize();
  const vLower = _axZ.copy(dir).multiplyScalar(d).sub(_v5.clone().multiplyScalar(L1)).normalize();

  const cosBend = clamp(vUpper.dot(vLower), -1, 1);
  const bend = Math.acos(cosBend);

  _axY.copy(vUpper).negate();
  _axZ.copy(vUpper).multiplyScalar(cosBend).sub(vLower);
  if (_axZ.lengthSq() < 1e-6) {
    _axZ.copy(poleOrtho).addScaledVector(vUpper, -poleOrtho.dot(vUpper));
  }
  _axZ.normalize();
  _axX.crossVectors(_axY, _axZ).normalize();
  _axZ.crossVectors(_axX, _axY).normalize();

  _m4.makeBasis(_axX, _axY, _axZ);
  leg.quaternion.setFromRotationMatrix(_m4);
  shin.rotation.set(bend, 0, 0);
  leg.updateMatrixWorld(true);

  if (footYawWorld !== undefined) {
    shin.getWorldQuaternion(_q0).invert();
    _q1.setFromEuler(_eul.set(0, footYawWorld, 0, 'YXZ'));
    foot.quaternion.copy(_q0).multiply(_q1);
    foot.updateMatrixWorld(true);
  }
}
