// Auto-generated retargeted keyframe pose table & CMU timing constants.
// Generated offline via tools/mocap/mocap_retarget.py (raw ASF/AMC data is NOT bundled).
import type { CinePoseInput } from './cineActing';

export interface MocapTimingSpec {
  /** Measured windup duration (seconds) before explosive strike. */
  chopWindupSec: number;
  /** Measured active downward chop burst duration (seconds). */
  chopBurstSec: number;
  /** Measured hip-to-shoulder kinematic wave lead (seconds, from golf swing 64_02). */
  hipLeadsShoulderSec: number;
  /** Measured shoulder-to-hand kinematic wave lead (seconds, from golf swing 64_02). */
  shoulderLeadsHandSec: number;
  /** Measured jump crouch anticipation duration (seconds). */
  jumpCrouchSec: number;
  /** Measured jump airborne duration (seconds). */
  jumpAirtimeSec: number;
  /** Measured landing knee-cushion duration (seconds). */
  jumpCushionSec: number;
  /** Measured loss-of-balance to ground-impact duration (seconds). */
  slipFallSec: number;
}

export const MOCAP_TIMING: MocapTimingSpec = {
  chopWindupSec: 0.658,
  chopBurstSec: 0.175,
  hipLeadsShoulderSec: 0.1,
  shoulderLeadsHandSec: 0.033,
  jumpCrouchSec: 0.167,
  jumpAirtimeSec: 0.267,
  jumpCushionSec: 0.125,
  slipFallSec: 1.633,
};

export type MocapPoseId =
  | 'chop_overhead'
  | 'chop_bottom'
  | 'swing_max_coil'
  | 'jump_crouch_low'
  | 'jump_airborne'
  | 'slip_pre_impact'
  | 'guard_low'
  | 'kneel_land';

/** Retargeted poses (CMU T-pose -> voxel I-pose, +20% angular exaggeration for short limbs). */
export const MOCAP_POSES: Record<MocapPoseId, CinePoseInput> = {
  // 80_71 chop overhead (frame 503)
  chop_overhead: {
    bodyPos: [0.0, 0.0, 0.0],
    hipOff: [0.0, 0.0168, 0.0],
    rot: {
      hips: [0.36, 0.4556, -0.3266],
      spine: [0.0832, 0.0659, 0.2503],
      chest: [-0.3674, 0.0084, 0.046],
      neck: [0.0154, -0.4534, 0.3566],
      head: [0.2111, -0.1188, 0.0874],
      shL: [0.0, 0.0, 0.0],
      armL: [-2.0401, -0.1648, -0.247],
      foreL: [-1.4757, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-2.0493, 0.1186, 0.4383],
      foreR: [-1.4402, 0.0, 0.0],
      handR: [0.0, 0.0, 0.0],
      legL: [-0.0818, -0.7375, 0.2982],
      shinL: [0.0677, 0.0, 0.0],
      footL: [0.3007, 0.0, 0.0],
      legR: [-0.0982, -0.0175, 0.2064],
      shinR: [0.0213, 0.0, 0.0],
      footR: [0.164, 0.0, 0.0],
    },
  },
  // 80_71 chop bottom (frame 527)
  chop_bottom: {
    bodyPos: [0.0, 0.0, 0.0],
    hipOff: [0.0, 0.0168, 0.0],
    rot: {
      hips: [0.6355, 0.111, -0.2605],
      spine: [0.2755, 0.0311, 0.2847],
      chest: [-0.324, -0.0149, 0.0763],
      neck: [-0.3256, -0.1283, 0.1512],
      head: [0.0983, -0.0295, -0.0004],
      shL: [0.0, 0.0, 0.0],
      armL: [-0.3854, 0.906, -0.6066],
      foreL: [-0.1167, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-0.5346, -0.5192, 0.4531],
      foreR: [-0.3066, 0.0, 0.0],
      handR: [0.0, 0.0, 0.0],
      legL: [-0.5081, -0.0958, 0.2041],
      shinL: [0.0124, 0.0, 0.0],
      footL: [0.1418, 0.0, 0.0],
      legR: [-0.5078, -0.0589, 0.1265],
      shinR: [0.001, 0.0, 0.0],
      footR: [0.2792, 0.0, 0.0],
    },
  },
  // 64_02 swing max coil (frame 302)
  swing_max_coil: {
    bodyPos: [0.0, 0.0, 0.0],
    hipOff: [0.0, -0.0019, 0.0],
    rot: {
      hips: [0.4504, -1.0345, 0.1984],
      spine: [-0.0772, -0.4782, -0.3262],
      chest: [-0.0094, -0.1377, 0.066],
      neck: [0.2203, 0.659, -0.3766],
      head: [0.1909, 0.2773, -0.0817],
      shL: [0.0, 0.0, 0.0],
      armL: [-2.497, -0.4991, -0.9566],
      foreL: [-0.7714, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-1.1618, -0.063, -0.9561],
      foreR: [-2.0047, 0.0, 0.0],
      handR: [0.0, 0.0, 0.0],
      legL: [-0.1341, 0.248, 0.5095],
      shinL: [0.5161, 0.0, 0.0],
      footL: [0.1475, 0.0, 0.0],
      legR: [-0.6997, 0.3049, 0.252],
      shinR: [0.6188, 0.0, 0.0],
      footR: [0.1281, 0.0, 0.0],
    },
  },
  // 02_04 jump crouch low (frame 74)
  jump_crouch_low: {
    bodyPos: [0.0, 0.0, 0.0],
    hipOff: [0.0, -0.2109, 0.0],
    rot: {
      hips: [0.5676, 0.1474, -0.0106],
      spine: [0.9652, -0.0637, 0.0979],
      chest: [-0.1115, -0.0266, -0.0293],
      neck: [-0.7462, 0.0378, -0.0538],
      head: [-0.1848, 0.0086, -0.0286],
      shL: [0.0, 0.0, 0.0],
      armL: [0.5694, 0.2741, 0.0412],
      foreL: [-0.5442, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [0.3947, -0.493, -0.0126],
      foreR: [-0.2412, 0.0, 0.0],
      handR: [0.0, 0.0, 0.0],
      legL: [-1.668, 0.1144, -0.1526],
      shinL: [2.0151, 0.0, 0.0],
      footL: [-0.3892, 0.0, 0.0],
      legR: [-1.7084, 0.0027, 0.0148],
      shinR: [2.0621, 0.0, 0.0],
      footR: [-0.3649, 0.0, 0.0],
    },
  },
  // 02_04 jump airborne (frame 142)
  jump_airborne: {
    bodyPos: [0.0, 0.2834, 0.0],
    hipOff: [0.0, 0.0699, 0.0],
    rot: {
      hips: [0.0149, -0.0462, -0.0444],
      spine: [0.0562, 0.0162, 0.0612],
      chest: [-0.1478, 0.0056, -0.0201],
      neck: [-0.0512, 0.1099, -0.0619],
      head: [0.0995, 0.0309, -0.0008],
      shL: [0.0, 0.0, 0.0],
      armL: [0.2262, 0.0673, -0.0027],
      foreL: [-0.6712, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [0.1421, 0.1926, 0.0364],
      foreR: [-0.9126, 0.0, 0.0],
      handR: [0.0, 0.0, 0.0],
      legL: [0.0154, 0.134, -0.0247],
      shinL: [0.5444, 0.0, 0.0],
      footL: [0.4074, 0.0, 0.0],
      legR: [0.0494, -0.0826, 0.0601],
      shinR: [0.4481, 0.0, 0.0],
      footR: [0.4125, 0.0, 0.0],
    },
  },
  // 90_17 slip pre-impact (frame 527)
  slip_pre_impact: {
    bodyPos: [0.0, 0.6764, 0.0],
    hipOff: [0.0, -0.38, 0.0],
    rot: {
      hips: [-1.4405, 0.0655, 0.6888],
      spine: [1.0452, -0.0387, -0.0195],
      chest: [0.0361, 0.0101, -0.0134],
      neck: [0.3815, -0.0965, 0.0431],
      head: [0.1248, -0.0275, -0.0024],
      shL: [0.0, 0.0, 0.0],
      armL: [0.0601, -0.097, 1.7753],
      foreL: [-0.3708, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-0.8657, -0.2229, -1.4761],
      foreR: [-0.356, 0.0, 0.0],
      handR: [0.0, 0.0, 0.0],
      legL: [-1.9818, -0.1817, 0.2314],
      shinL: [1.1803, 0.0, 0.0],
      footL: [0.3731, 0.0, 0.0],
      legR: [-1.9345, 0.2924, -0.3897],
      shinR: [1.1313, 0.0, 0.0],
      footR: [0.2327, 0.0, 0.0],
    },
  },
  // 76_04 defensive guard (frame 396)
  guard_low: {
    bodyPos: [0.0, 0.0, 0.0],
    hipOff: [0.0, -0.1793, 0.0],
    rot: {
      hips: [0.4981, -0.0895, 0.117],
      spine: [0.8922, 0.0074, -0.0623],
      chest: [-0.1964, -0.0065, 0.031],
      neck: [-0.6417, 0.3124, -0.1438],
      head: [-0.1028, 0.0617, -0.1016],
      shL: [0.0, 0.0, 0.0],
      armL: [-1.5956, -0.3993, -0.1262],
      foreL: [-2.2, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-1.9713, 0.5695, -0.1156],
      foreR: [-2.2, 0.0, 0.0],
      handR: [0.0, 0.0, 0.0],
      legL: [-1.706, -0.0733, 0.0606],
      shinL: [2.0755, 0.0, 0.0],
      footL: [-0.1773, 0.0, 0.0],
      legR: [-1.6445, 0.0578, -0.0599],
      shinR: [1.7939, 0.0, 0.0],
      footR: [-0.1985, 0.0, 0.0],
    },
  },
  // 90_16 kneel impact (frame 456)
  kneel_land: {
    bodyPos: [0.0, 0.3302, 0.0],
    hipOff: [0.0, -0.38, 0.0],
    rot: {
      hips: [0.607, -0.8162, 1.5285],
      spine: [-0.4185, -0.2979, 0.0648],
      chest: [0.0563, -0.0832, 0.1727],
      neck: [-0.4558, -0.6177, -0.1214],
      head: [-0.2283, -0.219, -0.0491],
      shL: [0.0, 0.0, 0.0],
      armL: [-1.2692, 0.0634, 1.5323],
      foreL: [-2.0537, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-1.2029, 0.2813, -1.3648],
      foreR: [-2.1544, 0.0, 0.0],
      handR: [0.0, 0.0, 0.0],
      legL: [-0.0907, -0.2029, 0.3827],
      shinL: [1.1745, 0.0, 0.0],
      footL: [0.9, 0.0, 0.0],
      legR: [0.0907, 0.13, -0.4513],
      shinR: [1.0764, 0.0, 0.0],
      footR: [0.9, 0.0, 0.0],
    },
  },
};
