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
      hips: [0.3423, 0.4661, -0.308],
      spine: [0.0846, 0.0642, 0.2507],
      chest: [-0.3673, 0.0098, 0.0458],
      neck: [0.0007, -0.4544, 0.3513],
      head: [0.2101, -0.1204, 0.0853],
      shL: [0.0, 0.0, 0.0],
      armL: [-2.3869, -0.1928, -0.2889],
      foreL: [-1.7265, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-2.3976, 0.1388, 0.5128],
      foreR: [-1.685, 0.0, 0.0],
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
      hips: [0.6331, 0.1254, -0.2554],
      spine: [0.2764, 0.0246, 0.2856],
      chest: [-0.3241, -0.0129, 0.0768],
      neck: [-0.3269, -0.1243, 0.1547],
      head: [0.0983, -0.0295, -0.0007],
      shL: [0.0, 0.0, 0.0],
      armL: [-0.4509, 1.06, -0.7097],
      foreL: [-0.1365, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-0.6255, -0.6074, 0.5301],
      foreR: [-0.3587, 0.0, 0.0],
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
      hips: [0.3826, -1.0426, 0.12],
      spine: [-0.062, -0.4807, -0.3181],
      chest: [-0.0101, -0.1377, 0.066],
      neck: [0.3961, 0.75, -0.6159],
      head: [0.1881, 0.2787, -0.0768],
      shL: [0.0, 0.0, 0.0],
      armL: [-2.9215, -0.584, -1.1193],
      foreL: [-0.9025, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-1.3593, -0.0737, -1.1186],
      foreR: [-2.3455, 0.0, 0.0],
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
      hips: [0.5667, 0.1484, -0.0036],
      spine: [0.9645, -0.0722, 0.0935],
      chest: [-0.1114, -0.0269, -0.0291],
      neck: [-0.75, 0.0435, -0.0633],
      head: [-0.1848, 0.0081, -0.0287],
      shL: [0.0, 0.0, 0.0],
      armL: [0.6662, 0.3207, 0.0482],
      foreL: [-0.6367, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [0.4618, -0.5768, -0.0148],
      foreR: [-0.2822, 0.0, 0.0],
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
      hips: [0.0151, -0.0461, -0.0445],
      spine: [0.0563, 0.0159, 0.0612],
      chest: [-0.1478, 0.0054, -0.0202],
      neck: [-0.0517, 0.1096, -0.0623],
      head: [0.0995, 0.0309, -0.0006],
      shL: [0.0, 0.0, 0.0],
      armL: [0.2647, 0.0788, -0.0032],
      foreL: [-0.7853, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [0.1663, 0.2253, 0.0426],
      foreR: [-1.0678, 0.0, 0.0],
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
      hips: [-1.35, -0.3311, 1.0904],
      spine: [1.0452, -0.0374, -0.0231],
      chest: [0.0361, 0.0102, -0.0133],
      neck: [0.381, -0.098, 0.0401],
      head: [0.1248, -0.0275, -0.0026],
      shL: [0.0, 0.0, 0.0],
      armL: [0.0703, -0.1135, 2.0771],
      foreL: [-0.4339, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-1.0129, -0.2608, -1.727],
      foreR: [-0.4165, 0.0, 0.0],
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
      hips: [0.4971, -0.0946, 0.1135],
      spine: [0.8922, 0.0121, -0.0622],
      chest: [-0.1964, -0.006, 0.0311],
      neck: [-0.6417, 0.306, -0.1609],
      head: [-0.1033, 0.0609, -0.1022],
      shL: [0.0, 0.0, 0.0],
      armL: [-1.8668, -0.4671, -0.1477],
      foreL: [-2.35, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-2.3064, 0.6663, -0.1352],
      foreR: [-2.35, 0.0, 0.0],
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
      hips: [1.35, -0.2341, -1.35],
      spine: [-0.4178, -0.2961, 0.0753],
      chest: [0.0551, -0.084, 0.1723],
      neck: [-0.7049, -0.75, -0.2385],
      head: [-0.2267, -0.22, -0.0448],
      shL: [0.0, 0.0, 0.0],
      armL: [-1.4849, 0.0741, 1.7928],
      foreL: [-2.35, 0.0, 0.0],
      handL: [0.0, 0.0, 0.0],
      shR: [0.0, 0.0, 0.0],
      armR: [-1.4074, 0.3291, -1.5968],
      foreR: [-2.35, 0.0, 0.0],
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
