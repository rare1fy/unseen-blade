// Mint Collapse 4-Beat QTE Choreography & Cinematic Character Acting ("铸钱场高光桥段四拍：闪石梁 / 跳铜柱 / 劈断链 / 藏锋接巨钺")
// Follows all 6 cineActing.ts rules:
//   1. Anticipation before every action;
//   2. Kinematic wave stagger (hips -> spine -> arms -> wrist/blade; head anticipates sound);
//   3. Continuous evolution on EVERY airborne/action frame (zero static sliding poses!);
//   4. 2-bone Foot IK grounding + cushioned deep landing absorption;
//   5. World-space spring cloth/ribbon chains (CineClothSim) driven by true velocity & heat updraft;
//   6. Seamless cross-fade blending on entry, between clips, and on exit back to combat idle.
// Yan Hu's giant yue (大钺) keeps local -Y blade edge strictly leading forward (matching ly_models.ts / ly_poses.ts!).
import * as THREE from 'three';
import { V3 } from '../engine/world';
import type { BattleActor } from '../bestiary/battle';
import { slashArc } from './slashArc';
import { fxAfterimage, fxGather } from '../fx/skillFx';
import { fxChips, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { dustBlocks } from '../kyoto/ninja_fx';
import { cue } from '../../audio/cues';
import { shake } from '../engine/clock';
import { TUNE } from './tune';
import {
  CineActorController,
  applyBreathOverlay,
  createZeroPose,
  sampleCineTrack,
  type CineTrack,
} from './cineActing';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

// ------------------------------------------------------------------ 1. Liu Bai (Hero) Multi-Stage Cinematic Tracks

/** Beat 1 (Dash across sinking stone slab/beam, 0.56s):
 *  rear-foot crouch coil -> explosive low dive with blade dragged behind -> alternating stride -> front-foot brake overshoot -> athletic settle. */
const HERO_DASH_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legs: 0,
    torso: 0.036,
    head: -0.026,
    armL: 0.055,
    armR: 0.062,
    foreL: 0.084,
    foreR: 0.098,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.28, hipZ: -0.10, footLZ: 0.14, footRZ: -0.28, toeR: 0.12, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.24, 0],
          spine: [0.40, -0.18, 0],
          chest: [0.16, -0.14, 0],
          neck: [-0.20, 0.14, 0],
          head: [-0.22, 0.16, 0],
          armL: [-0.46, -0.20, 0.24],
          foreL: [-0.90, 0, 0],
          armR: [0.62, 0.14, -0.34],
          foreR: [-0.48, 0, 0],
        },
        bladeAim: [-0.30, -2.08, 0.04],
      },
    },
    {
      t: 0.16,
      tension: 0.25,
      pose: {
        bodyPos: [0, 0.06, 0],
        bodyRot: [0.14, 0, -0.04],
        hipOff: [0, -0.24, 0.08],
        rot: {
          hips: [0, -0.20, 0],
          spine: [0.84, 0.14, 0],
          chest: [0.24, -0.24, 0],
          neck: [-0.38, 0.10, 0],
          head: [-0.36, 0.08, 0],
          legL: [-1.18, 0, 0.12],
          shinL: [1.34, 0, 0],
          footL: [-0.10, 0, 0],
          legR: [0.78, 0, -0.10],
          shinR: [0.20, 0, 0],
          footR: [0.46, 0, 0],
          armL: [-0.96, -0.24, 0.24],
          foreL: [-0.36, 0, 0],
          armR: [1.24, 0.18, -0.44],
          foreR: [-0.16, 0, 0],
        },
        bladeAim: [-0.36, -2.48, 0.10],
      },
    },
    {
      t: 0.46,
      tension: 0.30,
      pose: {
        bodyPos: [0, 0.09, 0],
        bodyRot: [0.10, 0, 0.04],
        hipOff: [0, -0.20, 0.06],
        rot: {
          hips: [0, 0.22, 0],
          spine: [0.70, -0.12, 0],
          chest: [0.20, 0.16, 0],
          neck: [-0.30, -0.08, 0],
          head: [-0.28, -0.06, 0],
          legL: [0.68, 0, 0.10],
          shinL: [0.36, 0, 0],
          footL: [0.38, 0, 0],
          legR: [-1.10, 0, -0.12],
          shinR: [1.22, 0, 0],
          footR: [-0.08, 0, 0],
          armL: [0.32, 0.12, 0.26],
          foreL: [-0.74, 0, 0],
          armR: [1.14, 0.16, -0.42],
          foreR: [-0.24, 0, 0],
        },
        bladeAim: [-0.32, -2.38, 0.08],
      },
    },
    {
      t: 0.76,
      tension: 0.30,
      pose: {
        ground: { hipDrop: 0.32, hipZ: 0.12, footLZ: 0.34, footRZ: -0.26, toeR: 0.16, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.28, 0],
          spine: [0.58, 0.20, 0.06],
          chest: [0.18, 0.14, 0.04],
          neck: [-0.24, -0.14, 0],
          head: [-0.26, -0.12, 0],
          armL: [-0.72, -0.18, 0.36],
          foreL: [-0.46, 0, 0],
          armR: [0.84, 0.10, -0.34],
          foreR: [-0.38, 0, 0],
        },
        bladeAim: [-0.26, -2.14, 0.06],
      },
    },
    {
      t: 1.00,
      tension: 0.45,
      pose: {
        ground: { hipDrop: 0.18, hipZ: 0.02, footLZ: 0.22, footRZ: -0.22, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0, -0.16, 0],
          spine: [0.22, 0.10, 0],
          chest: [0.08, 0.06, 0],
          neck: [-0.10, -0.06, 0],
          head: [-0.12, -0.04, 0],
          armL: [-0.24, -0.10, 0.22],
          foreL: [-0.58, 0, 0],
          armR: [0.36, 0.08, -0.24],
          foreR: [-0.46, 0, 0],
        },
        bladeAim: [-0.36, -1.68, 0.02],
      },
    },
  ],
};

/** Beat 2 (Leap over erupting molten copper column onto Colossus's giant palm, 0.78s):
 *  9 distinct stages so NO two consecutive 1/30s airborne frames share a pose!
 *  Squat coil -> explosive ankle/knee/hip push-off -> staggered rising knee tuck (L leads R) ->
 *  rising mid-twist -> tight apex hover over molten column -> descending reach (L reaches palm first) ->
 *  palm touch -> deep cushioned landing squat -> elastic recovery to alert palm stance! */
const HERO_PALM_LEAP_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legL: 0,
    legR: 0.036,
    torso: 0.026,
    head: -0.022,
    armL: 0.044,
    armR: 0.048,
    foreL: 0.072,
    foreR: 0.078,
  },
  keys: [
    {
      // 0.00: Deep pre-jump squat coil, arms swung back
      t: 0.00,
      tension: 0.30,
      pose: {
        ground: { hipDrop: 0.34, hipZ: -0.06, footLZ: 0.20, footRZ: -0.20, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.12, 0],
          spine: [0.52, -0.10, 0],
          chest: [0.18, -0.08, 0],
          neck: [-0.28, 0.08, 0],
          head: [-0.24, 0.10, 0],
          armL: [0.68, 0.10, 0.26],
          foreL: [-0.52, 0, 0],
          armR: [0.76, 0.14, -0.32],
          foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.24, -2.20, 0.06],
      },
    },
    {
      // 0.12: Explosive push-off extension, left arm drives skyward!
      t: 0.12,
      tension: 0.22,
      pose: {
        bodyPos: [0, 0.08, 0],
        bodyRot: [-0.14, 0, 0],
        hipOff: [0, 0.04, 0.04],
        rot: {
          hips: [0, 0.10, 0],
          spine: [-0.16, 0.12, 0],
          chest: [-0.08, 0.10, 0],
          neck: [0.12, -0.08, 0],
          head: [0.10, -0.08, 0],
          legL: [-0.36, 0, 0.10],
          shinL: [0.58, 0, 0],
          footL: [0.42, 0, 0],
          legR: [0.44, 0, -0.08],
          shinR: [0.18, 0, 0],
          footR: [0.52, 0, 0],
          armL: [-1.42, -0.16, 0.34],
          foreL: [-0.44, 0, 0],
          armR: [0.88, 0.16, -0.36],
          foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.32, -2.28, 0.08],
      },
    },
    {
      // 0.26: Ascending — left knee drives high, right leg trails and begins folding
      t: 0.26,
      tension: 0.25,
      pose: {
        bodyPos: [0, 0.16, 0],
        bodyRot: [0.06, -0.10, -0.06],
        hipOff: [0, -0.04, 0],
        rot: {
          hips: [0, -0.16, 0],
          spine: [0.26, -0.12, -0.05],
          chest: [0.14, -0.10, 0],
          neck: [-0.10, 0.16, 0],
          head: [-0.08, 0.18, 0],
          legL: [-1.32, 0, 0.16],
          shinL: [1.78, 0, 0],
          footL: [0.22, 0, 0],
          legR: [-0.38, 0, -0.12],
          shinR: [1.05, 0, 0],
          footR: [0.34, 0, 0],
          armL: [-1.05, -0.32, 0.56],
          foreL: [-0.68, 0, 0],
          armR: [0.64, 0.22, -0.48],
          foreR: [-0.54, 0, 0],
        },
        bladeAim: [-0.18, -2.06, 0.12],
      },
    },
    {
      // 0.44: Apex hover directly over molten column — both knees tucked tight, torso twists, left hand spreads wide for balance, head listens downward!
      t: 0.44,
      tension: 0.28,
      pose: {
        bodyPos: [0, 0.20, 0],
        bodyRot: [0.22, 0.14, 0.08],
        hipOff: [0, -0.08, 0],
        rot: {
          hips: [0, 0.24, 0],
          spine: [0.44, 0.18, 0.06],
          chest: [0.20, 0.16, 0.04],
          neck: [0.16, -0.26, -0.06],
          head: [0.20, -0.24, -0.04],
          legL: [-1.52, 0, 0.22],
          shinL: [2.12, 0, 0],
          footL: [0.18, 0, 0],
          legR: [-1.24, 0, -0.20],
          shinR: [1.88, 0, 0],
          footR: [0.26, 0, 0],
          armL: [-0.52, -0.26, 0.92],
          foreL: [-0.42, 0, 0],
          armR: [0.42, 0.12, -0.62],
          foreR: [-0.66, 0, 0],
        },
        bladeAim: [0.06, -1.78, 0.18],
      },
    },
    {
      // 0.62: Descending fast — left leg reaches down toward giant bronze palm, right leg still curled, arms counter-lift!
      t: 0.62,
      tension: 0.25,
      pose: {
        bodyPos: [0, 0.10, 0],
        bodyRot: [0.12, 0.04, -0.04],
        hipOff: [0, -0.04, 0.04],
        rot: {
          hips: [0, 0.06, 0],
          spine: [0.28, 0.04, 0],
          chest: [0.12, 0.04, 0],
          neck: [-0.08, -0.06, 0],
          head: [-0.04, -0.06, 0],
          legL: [-0.52, 0, 0.14],
          shinL: [0.56, 0, 0],
          footL: [0.28, 0, 0],
          legR: [-0.94, 0, -0.14],
          shinR: [1.34, 0, 0],
          footR: [0.20, 0, 0],
          armL: [-0.88, -0.18, 0.72],
          foreL: [-0.34, 0, 0],
          armR: [0.16, 0.10, -0.56],
          foreR: [-0.48, 0, 0],
        },
        bladeAim: [-0.14, -1.62, 0.08],
      },
    },
    {
      // 0.76: Palm touchdown — front foot plants, knees begin compressing
      t: 0.76,
      tension: 0.28,
      pose: {
        ground: { hipDrop: 0.20, hipZ: 0.08, footLZ: 0.28, footRZ: -0.22, liftR: 0.10, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0, -0.08, 0],
          spine: [0.36, -0.06, 0],
          chest: [0.14, -0.04, 0],
          neck: [-0.18, 0.06, 0],
          head: [-0.16, 0.06, 0],
          armL: [-0.62, -0.16, 0.50],
          foreL: [-0.54, 0, 0],
          armR: [0.46, 0.12, -0.40],
          foreR: [-0.46, 0, 0],
        },
        bladeAim: [-0.26, -1.78, 0.04],
      },
    },
    {
      // 0.87: Deep cushioned landing absorption on palm (compact 0.26m drop + chin raised so red blindfold stays readable!)
      t: 0.87,
      tension: 0.32,
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.10, footLZ: 0.26, footRZ: -0.24, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.46, -0.08, 0],
          chest: [0.16, -0.06, 0],
          neck: [-0.32, 0.08, 0],
          head: [-0.30, 0.08, 0],
          armL: [-0.44, -0.12, 0.42],
          foreL: [-0.74, 0, 0],
          armR: [0.58, 0.10, -0.34],
          foreR: [-0.52, 0, 0],
        },
        bladeAim: [-0.30, -1.94, 0.02],
      },
    },
    {
      // 1.00: Elastic rebound to alert palm stance listening toward the snapping chains!
      t: 1.00,
      tension: 0.45,
      pose: {
        ground: { hipDrop: 0.14, hipZ: 0.0, footLZ: 0.20, footRZ: -0.20, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0, -0.12, 0],
          spine: [0.16, 0.06, 0],
          chest: [0.06, 0.04, 0],
          neck: [-0.08, 0.12, 0],
          head: [-0.06, 0.14, 0],
          armL: [-0.18, -0.08, 0.20],
          foreL: [-0.52, 0, 0],
          armR: [0.30, 0.06, -0.22],
          foreR: [-0.44, 0, 0],
        },
        bladeAim: [-0.40, -1.36, 0.0],
      },
    },
  ],
};

/** Beat 3 (Cleave the snapping red-hot iron chain on the giant palm, 0.66s):
 *  head snaps toward chain -> coil hips & grip -> explosive hip->torso->arm->wrist twisting cleave -> blade drags torso past -> recovery. */
const HERO_CLEAVE_CHAIN_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legs: 0,
    torso: 0.032,
    head: -0.028,
    armL: 0.052,
    armR: 0.056,
    foreL: 0.080,
    foreR: 0.094,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.30,
      pose: {
        ground: { hipDrop: 0.26, hipZ: -0.08, footLZ: 0.18, footRZ: -0.28, splayL: 0.14, splayR: -0.16 },
        rot: {
          hips: [0, -0.52, 0],
          spine: [0.22, -0.44, -0.06],
          chest: [0.10, -0.32, 0],
          neck: [-0.12, 0.48, 0],
          head: [-0.14, 0.42, 0],
          armL: [-0.56, 0.24, 0.32],
          foreL: [-0.88, 0, 0],
          armR: [-1.18, -0.42, -0.46],
          foreR: [-0.72, 0, 0],
        },
        bladeAim: [0.85, -2.35, -0.22],
      },
    },
    {
      t: 0.24,
      tension: 0.22,
      pose: {
        ground: { hipDrop: 0.22, hipZ: 0.12, footLZ: 0.34, footRZ: -0.26, toeR: 0.18, splayL: 0.16, splayR: -0.14 },
        rot: {
          hips: [0, 0.46, 0],
          spine: [0.32, 0.48, 0.10],
          chest: [0.14, 0.34, 0.06],
          neck: [-0.16, -0.42, 0],
          head: [-0.14, -0.36, 0],
          armL: [0.38, -0.22, 0.56],
          foreL: [-0.42, 0, 0],
          armR: [-0.72, 0.62, -0.26],
          foreR: [-0.22, 0, 0],
        },
        bladeAim: [0.18, 0.62, 0.34],
      },
    },
    {
      t: 0.52,
      tension: 0.30,
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.14, footLZ: 0.34, footRZ: -0.22, splayL: 0.16, splayR: -0.14 },
        rot: {
          hips: [0, 0.64, 0],
          spine: [0.46, 0.58, 0.12],
          chest: [0.20, 0.36, 0.08],
          neck: [-0.24, -0.52, 0],
          head: [-0.20, -0.44, 0],
          armL: [0.64, -0.18, 0.62],
          foreL: [-0.36, 0, 0],
          armR: [0.18, 0.84, -0.14],
          foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.36, 1.18, 0.26],
      },
    },
    {
      t: 1.00,
      tension: 0.45,
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.02, footLZ: 0.22, footRZ: -0.20, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0, 0.12, 0],
          spine: [0.18, 0.14, 0],
          chest: [0.06, 0.08, 0],
          neck: [-0.08, -0.10, 0],
          head: [-0.06, -0.08, 0],
          armL: [-0.14, -0.06, 0.22],
          foreL: [-0.52, 0, 0],
          armR: [0.34, 0.10, -0.24],
          foreR: [-0.46, 0, 0],
        },
        bladeAim: [-0.38, -1.25, 0.04],
      },
    },
  ],
};

/** Beat 4 Release (藏锋松手破势 — catch & deflect Yan Hu's giant overhead yue chop, 1.05s):
 *  explosive rising draw-slash -> peak parry clash twist -> absorbed weight rebound -> poised settle into Hero Hold! */
const HERO_PARRY_RELEASE_TRACK: CineTrack = {
  stagger: {
    root: 0,
    legs: 0,
    torso: 0.028,
    head: -0.020,
    armL: 0.046,
    armR: 0.050,
    foreL: 0.072,
    foreR: 0.088,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.25,
      pose: {
        ground: { hipDrop: 0.36, hipZ: 0.06, footLZ: 0.26, footRZ: -0.28, toeR: 0.14, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, -0.46, 0],
          spine: [0.46, -0.34, 0],
          chest: [0.16, -0.22, 0],
          neck: [-0.26, 0.36, 0],
          head: [-0.22, 0.32, 0],
          armL: [-0.44, 0.42, 0.18],
          foreL: [-1.18, 0, 0],
          armR: [-0.16, 0.48, -0.20],
          foreR: [-1.14, 0, 0],
        },
        bladeAim: [-0.12, -2.55, -0.12],
      },
    },
    {
      t: 0.18,
      tension: 0.22,
      pose: {
        ground: { hipDrop: 0.20, hipZ: 0.14, footLZ: 0.36, footRZ: -0.28, toeR: 0.22, splayL: 0.16, splayR: -0.14 },
        rot: {
          hips: [0, 0.52, 0],
          spine: [0.16, 0.46, 0.10],
          chest: [0.06, 0.32, 0.06],
          neck: [-0.12, -0.44, 0],
          head: [-0.14, -0.38, 0],
          armL: [0.48, -0.26, 0.62],
          foreL: [-0.36, 0, 0],
          armR: [-1.22, 0.44, -0.34],
          foreR: [-0.24, 0, 0],
        },
        bladeAim: [0.78, 0.56, 0.28],
      },
    },
    {
      t: 0.44,
      tension: 0.30,
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.08, footLZ: 0.30, footRZ: -0.24, splayL: 0.15, splayR: -0.15 },
        rot: {
          hips: [0, 0.34, 0],
          spine: [0.24, 0.30, 0.06],
          chest: [0.10, 0.20, 0.04],
          neck: [-0.14, -0.28, 0],
          head: [-0.12, -0.24, 0],
          armL: [0.22, -0.14, 0.40],
          foreL: [-0.52, 0, 0],
          armR: [-0.58, 0.54, -0.28],
          foreR: [-0.38, 0, 0],
        },
        bladeAim: [0.26, 0.72, 0.18],
      },
    },
    {
      t: 0.78,
      tension: 0.42,
      pose: {
        ground: { hipDrop: 0.14, hipZ: 0.0, footLZ: 0.22, footRZ: -0.22, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0, -0.12, 0],
          spine: [0.16, 0.06, 0],
          chest: [0.06, 0.04, 0],
          neck: [-0.08, -0.06, 0],
          head: [-0.06, -0.04, 0],
          armL: [-0.14, -0.06, 0.20],
          foreL: [-0.46, 0, 0],
          armR: [0.28, 0.08, -0.24],
          foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.44, -1.24, 0.02],
      },
    },
    {
      t: 1.00,
      tension: 0.45,
      pose: {
        ground: { hipDrop: 0.12, hipZ: 0.0, footLZ: 0.20, footRZ: -0.20, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.12, 0.06, 0],
          chest: [0.04, 0.04, 0],
          neck: [-0.06, -0.04, 0],
          head: [-0.04, -0.04, 0],
          armL: [-0.10, -0.04, 0.18],
          foreL: [-0.38, 0, 0],
          armR: [0.26, 0.08, -0.22],
          foreR: [-0.38, 0, 0],
        },
        bladeAim: [-0.48, -1.32, 0.0],
      },
    },
  ],
};

/** Miss / hurt recoil track (0.52s): chest folds backward first, head/arms lag 3–4 frames, real step back with knee brace -> recover. */
const HERO_HURT_TRACK: CineTrack = {
  stagger: {
    root: 0.02,
    legs: 0.02,
    torso: 0,
    head: 0.056,
    armL: 0.064,
    armR: 0.070,
    foreL: 0.088,
    foreR: 0.092,
  },
  keys: [
    {
      t: 0.00,
      tension: 0.25,
      pose: {
        ground: { hipDrop: 0.20, hipZ: -0.08, footLZ: 0.14, footRZ: -0.24, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [-0.10, 0.18, 0],
          spine: [-0.32, 0.16, 0.08],
          chest: [-0.22, 0.12, 0.06],
          neck: [0.22, -0.14, 0],
          head: [0.26, -0.16, 0],
          armL: [-0.54, -0.22, 0.54],
          foreL: [-0.62, 0, 0],
          armR: [0.46, 0.18, -0.52],
          foreR: [-0.52, 0, 0],
        },
        bladeAim: [-0.28, -2.08, 0.12],
      },
    },
    {
      t: 0.36,
      tension: 0.30,
      pose: {
        ground: { hipDrop: 0.32, hipZ: -0.14, footLZ: 0.22, footRZ: -0.32, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.06, -0.14, 0],
          spine: [0.34, -0.10, 0],
          chest: [0.14, -0.08, 0],
          neck: [-0.18, 0.10, 0],
          head: [-0.14, 0.10, 0],
          armL: [-0.32, -0.14, 0.38],
          foreL: [-0.74, 0, 0],
          armR: [0.54, 0.12, -0.36],
          foreR: [-0.56, 0, 0],
        },
        bladeAim: [-0.32, -1.90, 0.04],
      },
    },
    {
      t: 1.00,
      tension: 0.45,
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.0, footLZ: 0.20, footRZ: -0.20, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0, -0.12, 0],
          spine: [0.18, 0.06, 0],
          chest: [0.06, 0.04, 0],
          neck: [-0.08, -0.04, 0],
          head: [-0.06, -0.04, 0],
          armL: [-0.16, -0.06, 0.22],
          foreL: [-0.48, 0, 0],
          armR: [0.30, 0.08, -0.22],
          foreR: [-0.44, 0, 0],
        },
        bladeAim: [-0.40, -1.42, 0.0],
      },
    },
  ],
};

// ------------------------------------------------------------------ 2. Yan Hu (Boss) Multi-Stage Cinematic Tracks
// NOTE: ly_boss yue (大钺) has haft along +Z and blade edge along local -Y!
// Keeping weapon.z = 0 (zero flip!) and pitching armR.x from -2.1 (raised overhead) -> -0.35 (slam/chop down)
// keeps the blade edge strictly leading forward & downward!

/** Omen (0.00..1.55s): Yan Hu lifts his heavy giant yue and slams it into the flagstones to trigger the molten upheaval! */
const BOSS_STOMP_YUE_TRACK: CineTrack = {
  stagger: {
    root: 0,
    torso: 0.030,
    head: -0.020,
    armL: 0.048,
    armR: 0.052,
    foreL: 0.072,
    foreR: 0.084,
  },
  keys: [
    {
      // 0.00: Inhale & lift heavy yue high
      t: 0.00,
      tension: 0.30,
      pose: {
        ground: { hipDrop: 0.14, hipZ: -0.08, footLZ: 0.18, footRZ: -0.22, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, -0.16, 0],
          spine: [-0.22, -0.14, 0],
          chest: [-0.10, -0.10, 0],
          neck: [-0.14, 0.14, 0],
          head: [-0.12, 0.12, 0],
          shR: [0, 0, -0.08],
          armR: [-1.88, -0.16, -0.18],
          foreR: [-0.52, 0, 0],
          weapon: [-0.62, 0, 0], // blade edge (-Y) aimed cleanly forward/down!
          shL: [0, 0, 0.08],
          armL: [-1.24, 0.24, 0.24],
          foreL: [-0.72, 0, 0],
        },
      },
    },
    {
      // 0.36: Slam yue down into North Island stone!
      t: 0.36,
      tension: 0.22,
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.10, footLZ: 0.28, footRZ: -0.26, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, 0.14, 0],
          spine: [0.42, 0.12, 0],
          chest: [0.16, 0.08, 0],
          neck: [-0.24, -0.10, 0],
          head: [-0.20, -0.08, 0],
          shR: [0, 0, -0.04],
          armR: [-0.42, 0.08, -0.14],
          foreR: [-0.34, 0, 0],
          weapon: [0.22, 0, 0], // vertical heavy slam, blade edge strictly forward!
          shL: [0, 0, 0.06],
          armL: [-0.54, 0.30, 0.20],
          foreL: [-0.64, 0, 0],
        },
      },
    },
    {
      // 1.00: Roaring heavy stance holding yue planted forward
      t: 1.00,
      tension: 0.42,
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.02, footLZ: 0.24, footRZ: -0.22, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, 0.08, 0],
          spine: [0.14, 0.06, 0],
          chest: [0.06, 0.04, 0],
          neck: [-0.08, -0.06, 0],
          head: [-0.06, -0.04, 0],
          armR: [-0.68, -0.10, -0.16],
          foreR: [-0.48, 0, 0],
          weapon: [-0.42, 0, 0],
          armL: [-0.42, 0.24, 0.22],
          foreL: [-0.62, 0, 0],
        },
      },
    },
  ],
};

/** Beat 4 Approach (7.45..8.82s): Yan Hu launches through heatwave -> airborne apex with giant yue raised overhead -> ferocious downward cleave (blade edge leading forward!). */
const BOSS_HEATWAVE_CHOP_TRACK: CineTrack = {
  stagger: {
    root: 0,
    torso: 0.028,
    head: -0.022,
    armL: 0.048,
    armR: 0.056,
    foreL: 0.074,
    foreR: 0.090,
  },
  keys: [
    {
      // 0.00: Takeoff launch through heatwave
      t: 0.00,
      tension: 0.28,
      pose: {
        bodyRot: [0.12, 0, 0],
        rot: {
          spine: [-0.14, -0.18, 0],
          chest: [-0.08, -0.12, 0],
          neck: [0.10, 0.14, 0],
          head: [0.08, 0.12, 0],
          legL: [-0.74, 0, 0.14],
          shinL: [1.02, 0, 0],
          legR: [0.42, 0, -0.12],
          shinR: [0.44, 0, 0],
          armR: [-1.72, -0.18, -0.22],
          foreR: [-0.56, 0, 0],
          weapon: [-0.72, 0, 0], // edge forward
          armL: [-1.18, 0.22, 0.28],
          foreL: [-0.64, 0, 0],
        },
      },
    },
    {
      // 0.45: Airborne apex — giant yue cocked way overhead, chest arched back, knees coiled!
      t: 0.45,
      tension: 0.25,
      pose: {
        bodyRot: [-0.10, 0, 0],
        rot: {
          spine: [-0.32, -0.14, 0],
          chest: [-0.18, -0.10, 0],
          neck: [0.22, 0.10, 0],
          head: [0.18, 0.08, 0],
          legL: [-1.05, 0, 0.18],
          shinL: [1.42, 0, 0],
          legR: [-0.68, 0, -0.16],
          shinR: [1.12, 0, 0],
          armR: [-2.28, -0.12, -0.20],
          foreR: [-0.62, 0, 0],
          weapon: [-0.88, 0, 0], // massive overhead windup, blade edge aimed strictly forward/down!
          armL: [-1.84, 0.28, 0.22],
          foreL: [-0.72, 0, 0],
        },
      },
    },
    {
      // 0.88: Landing at BOSS_LEAP_POS & driving heavy overhead yue cleave straight down!
      t: 0.88,
      tension: 0.22,
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.12, footLZ: 0.30, footRZ: -0.28, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, 0.14, 0],
          spine: [0.34, 0.10, 0],
          chest: [0.14, 0.08, 0],
          neck: [-0.20, -0.08, 0],
          head: [-0.16, -0.08, 0],
          armR: [-1.42, 0.06, -0.16],
          foreR: [-0.42, 0, 0],
          weapon: [-0.38, 0, 0], // blade edge descending directly onto Liu Bai's parry!
          armL: [-1.22, 0.26, 0.18],
          foreL: [-0.56, 0, 0],
        },
      },
    },
    {
      // 1.00: Peak clash moment right at t = 8.85s (synced with Beat 4 parry release)!
      t: 1.00,
      tension: 0.25,
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.16, footLZ: 0.34, footRZ: -0.28, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, 0.18, 0],
          spine: [0.48, 0.14, 0],
          chest: [0.20, 0.10, 0],
          neck: [-0.28, -0.12, 0],
          head: [-0.24, -0.10, 0],
          armR: [-0.52, 0.12, -0.14],
          foreR: [-0.24, 0, 0],
          weapon: [0.16, 0, 0], // full downward chop contact, blade edge leading!
          armL: [-0.58, 0.32, 0.18],
          foreL: [-0.46, 0, 0],
        },
      },
    },
  ],
};

/** Omen-to-Beat3 Background Acting (1.65..7.45s): Yan Hu stays on his own side across the sinking slabs (7-10m away)
 *  and acts in the background: raises giant yue & roars -> prowls along North Island -> whips head/torso back toward
 *  the giant bronze head when the iron chains snap at t=6.25s -> coils deep to launch southward! */
const BOSS_BACKGROUND_ACT_TRACK: CineTrack = {
  stagger: {
    root: 0,
    torso: 0.032,
    head: -0.024,
    armL: 0.048,
    armR: 0.056,
    foreL: 0.072,
    foreR: 0.088,
  },
  keys: [
    {
      // 0.00 (t=1.65s): Rising from Omen stomp into proud chest expansion
      t: 0.00,
      tension: 0.35,
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.02, footLZ: 0.24, footRZ: -0.22, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, 0.08, 0],
          spine: [0.10, 0.06, 0],
          chest: [0.04, 0.04, 0],
          neck: [-0.08, -0.04, 0],
          head: [-0.06, -0.04, 0],
          armR: [-0.74, -0.10, -0.16],
          foreR: [-0.48, 0, 0],
          weapon: [-0.42, 0, 0],
          armL: [-0.42, 0.24, 0.22],
          foreL: [-0.62, 0, 0],
        },
      },
    },
    {
      // 0.20 (t=2.80s): Raises massive giant yue high overhead & throws head back in a battle roar!
      t: 0.20,
      tension: 0.25,
      pose: {
        ground: { hipDrop: 0.10, hipZ: -0.06, footLZ: 0.26, footRZ: -0.26, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [-0.28, -0.10, 0],
          chest: [-0.16, -0.08, 0],
          neck: [-0.24, 0.08, 0],
          head: [-0.26, 0.06, 0],
          shR: [0, 0, -0.10],
          armR: [-2.18, -0.14, -0.22],
          foreR: [-0.42, 0, 0],
          weapon: [-0.68, 0, 0],
          shL: [0, 0, 0.10],
          armL: [-1.42, -0.22, 0.44],
          foreL: [-0.68, 0, 0],
        },
      },
    },
    {
      // 0.42 (t=4.10s): Drops yue into heavy forward ready-guard, leaning forward watching the molten eruption
      t: 0.42,
      tension: 0.30,
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.08, footLZ: 0.28, footRZ: -0.24, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, 0.18, 0],
          spine: [0.24, 0.14, 0],
          chest: [0.10, 0.10, 0],
          neck: [-0.14, -0.12, 0],
          head: [-0.12, -0.10, 0],
          armR: [-0.94, 0.06, -0.18],
          foreR: [-0.52, 0, 0],
          weapon: [-0.32, 0, 0],
          armL: [-0.52, 0.28, 0.26],
          foreL: [-0.74, 0, 0],
        },
      },
    },
    {
      // 0.68 (t=5.60s): Prowls slightly east, hefting yue up on shoulder, listening as the chains groan
      t: 0.68,
      tension: 0.30,
      pose: {
        ground: { hipDrop: 0.18, hipX: 0.08, footLZ: 0.22, footRZ: -0.26, splayL: 0.16, splayR: -0.18 },
        rot: {
          hips: [0, -0.22, 0],
          spine: [0.06, -0.18, 0],
          chest: [0.04, -0.12, 0],
          neck: [-0.06, -0.22, 0],
          head: [-0.04, -0.28, 0],
          armR: [-1.38, -0.16, -0.20],
          foreR: [-0.64, 0, 0],
          weapon: [-0.58, 0, 0],
          armL: [-0.36, 0.14, 0.28],
          foreL: [-0.56, 0, 0],
        },
      },
    },
    {
      // 0.82 (t=6.40s): Chains SNAP! Yan Hu whips head & upper torso back toward the giant bronze head tearing free!
      t: 0.82,
      tension: 0.24,
      pose: {
        ground: { hipDrop: 0.22, hipX: -0.06, footLZ: 0.26, footRZ: -0.24, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, -0.46, 0],
          spine: [-0.08, -0.42, -0.06],
          chest: [-0.06, -0.34, 0],
          neck: [-0.14, -0.48, 0],
          head: [-0.12, -0.52, 0],
          armR: [-1.12, -0.24, -0.24],
          foreR: [-0.54, 0, 0],
          weapon: [-0.46, 0, 0],
          armL: [-0.74, -0.18, 0.42],
          foreL: [-0.48, 0, 0],
        },
      },
    },
    {
      // 1.00 (t=7.45s): Deep crouch launch coil facing south toward Liu Bai across the molten sea!
      t: 1.00,
      tension: 0.25,
      pose: {
        ground: { hipDrop: 0.36, hipZ: 0.10, footLZ: 0.30, footRZ: -0.28, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, 0.12, 0],
          spine: [0.46, 0.10, 0],
          chest: [0.18, 0.08, 0],
          neck: [-0.28, -0.08, 0],
          head: [-0.24, -0.08, 0],
          armR: [-1.52, -0.14, -0.22],
          foreR: [-0.58, 0, 0],
          weapon: [-0.66, 0, 0],
          armL: [-0.94, 0.22, 0.30],
          foreL: [-0.66, 0, 0],
        },
      },
    },
  ],
};

/** Post-Beat 4 Recoil & Kneel Brace (8.85..9.75s): parry jolts Yan Hu backward 2.9m across the lip (low heavy stagger,
 *  NEVER flying into the sky!) -> plants giant yue & drops into a braced low kneel/lean panting across the bright copper! */
const BOSS_RECOIL_TRACK: CineTrack = {
  stagger: {
    root: 0.02,
    torso: 0,
    head: 0.048,
    armL: 0.062,
    armR: 0.072,
    foreL: 0.088,
    foreR: 0.098,
  },
  keys: [
    {
      // 0.00: Violent parry impact jolt — torso snaps back, heavy yue kicked upward!
      t: 0.00,
      tension: 0.22,
      pose: {
        ground: { hipDrop: 0.24, hipZ: -0.10, footLZ: 0.22, footRZ: -0.28, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [-0.10, -0.24, 0],
          spine: [-0.34, -0.22, -0.08],
          chest: [-0.22, -0.16, -0.06],
          neck: [0.22, 0.18, 0],
          head: [0.26, 0.18, 0],
          armR: [-1.48, -0.24, -0.24],
          foreR: [-0.56, 0, 0],
          weapon: [-0.72, 0, 0], // blade edge stays forward as weapon bounces up!
          armL: [-0.64, -0.18, 0.34],
          foreL: [-0.78, 0, 0],
        },
      },
    },
    {
      // 0.42: Heavy low back-skid hop (2.9m recoil, feet scraping low over molten slag)
      t: 0.42,
      tension: 0.28,
      pose: {
        bodyRot: [-0.14, 0, 0.04],
        rot: {
          spine: [-0.14, -0.12, 0],
          chest: [-0.08, -0.08, 0],
          neck: [0.12, 0.10, 0],
          head: [0.10, 0.10, 0],
          legL: [-0.58, 0, 0.16],
          shinL: [0.84, 0, 0],
          legR: [-0.24, 0, -0.14],
          shinR: [0.58, 0, 0],
          armR: [-1.05, -0.16, -0.22],
          foreR: [-0.48, 0, 0],
          weapon: [-0.42, 0, 0],
          armL: [-0.48, 0.10, 0.38],
          foreL: [-0.62, 0, 0],
        },
      },
    },
    {
      // 0.78: Hard landing arrest — drops deeply onto front leg & plants giant yue haft to stop his skid!
      t: 0.78,
      tension: 0.26,
      pose: {
        ground: { hipDrop: 0.46, hipZ: 0.08, footLZ: 0.36, footRZ: -0.34, toeR: 0.18, splayL: 0.22, splayR: -0.20 },
        rot: {
          hips: [0, -0.16, 0],
          spine: [0.46, -0.10, 0],
          chest: [0.20, -0.06, 0],
          neck: [-0.30, 0.12, 0],
          head: [-0.26, 0.10, 0],
          armR: [-0.34, 0.08, -0.16],
          foreR: [-0.26, 0, 0],
          weapon: [0.24, 0, 0], // yue planted firmly downward to brace weight!
          armL: [-0.32, 0.22, 0.32],
          foreL: [-0.74, 0, 0],
        },
      },
    },
    {
      // 1.00: Settles into heavy braced lean on planted giant yue, glaring up & panting across the bright molten copper!
      t: 1.00,
      tension: 0.42,
      pose: {
        ground: { hipDrop: 0.40, hipZ: 0.06, footLZ: 0.34, footRZ: -0.32, toeR: 0.16, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, -0.14, 0],
          spine: [0.38, -0.08, 0],
          chest: [0.16, -0.04, 0],
          neck: [-0.26, 0.10, 0],
          head: [-0.22, 0.08, 0],
          armR: [-0.42, 0.06, -0.16],
          foreR: [-0.32, 0, 0],
          weapon: [0.18, 0, 0],
          armL: [-0.28, 0.20, 0.28],
          foreL: [-0.68, 0, 0],
        },
      },
    },
  ],
};

/** Return-to-Battle Backward Vault (10.65..12.00s): visible crouch push-up -> clean airborne backward vault across molten sea -> heavy cushioned landing on North Island! */
const BOSS_RETURN_VAULT_TRACK: CineTrack = {
  stagger: {
    root: 0,
    torso: 0.026,
    head: -0.018,
    armL: 0.044,
    armR: 0.050,
    foreL: 0.068,
    foreR: 0.082,
  },
  keys: [
    {
      // 0.00 (10.65s): Deep crouch coil gathering legs to vault backward
      t: 0.00,
      tension: 0.28,
      pose: {
        ground: { hipDrop: 0.44, hipZ: 0.06, footLZ: 0.32, footRZ: -0.30, toeR: 0.16, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, -0.12, 0],
          spine: [0.44, -0.08, 0],
          chest: [0.18, -0.04, 0],
          neck: [-0.28, 0.08, 0],
          head: [-0.24, 0.08, 0],
          armR: [-0.52, 0.04, -0.16],
          foreR: [-0.42, 0, 0],
          weapon: [0.06, 0, 0],
          armL: [-0.38, 0.22, 0.28],
          foreL: [-0.74, 0, 0],
        },
      },
    },
    {
      // 0.18 (10.90s): Explosive backward push-off from molten slag!
      t: 0.18,
      tension: 0.22,
      pose: {
        bodyRot: [-0.18, 0, 0],
        rot: {
          spine: [-0.16, -0.08, 0],
          chest: [-0.08, -0.06, 0],
          neck: [0.12, 0.06, 0],
          head: [0.10, 0.06, 0],
          legL: [-0.28, 0, 0.14],
          shinL: [0.42, 0, 0],
          legR: [0.36, 0, -0.12],
          shinR: [0.22, 0, 0],
          armR: [-1.18, -0.14, -0.22],
          foreR: [-0.52, 0, 0],
          weapon: [-0.54, 0, 0],
          armL: [-0.76, 0.14, 0.36],
          foreL: [-0.54, 0, 0],
        },
      },
    },
    {
      // 0.46 (11.27s): Airborne apex over the molten copper — knees tucked, heavy yue held ready!
      t: 0.46,
      tension: 0.26,
      pose: {
        bodyRot: [-0.08, 0, 0.04],
        rot: {
          spine: [0.12, 0.06, 0],
          chest: [0.06, 0.04, 0],
          neck: [-0.06, -0.04, 0],
          head: [-0.04, -0.04, 0],
          legL: [-1.04, 0, 0.18],
          shinL: [1.44, 0, 0],
          legR: [-0.76, 0, -0.16],
          shinR: [1.18, 0, 0],
          armR: [-1.42, -0.16, -0.24],
          foreR: [-0.58, 0, 0],
          weapon: [-0.62, 0, 0],
          armL: [-0.58, 0.18, 0.42],
          foreL: [-0.62, 0, 0],
        },
      },
    },
    {
      // 0.74 (11.65s): Touchdown on North Island — deep cushioned knee bend!
      t: 0.74,
      tension: 0.26,
      pose: {
        ground: { hipDrop: 0.38, hipZ: -0.06, footLZ: 0.30, footRZ: -0.28, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0, -0.10, 0],
          spine: [0.38, -0.06, 0],
          chest: [0.16, -0.04, 0],
          neck: [-0.22, 0.06, 0],
          head: [-0.18, 0.06, 0],
          armR: [-0.62, -0.10, -0.18],
          foreR: [-0.46, 0, 0],
          weapon: [-0.34, 0, 0],
          armL: [-0.42, 0.22, 0.26],
          foreL: [-0.70, 0, 0],
        },
      },
    },
    {
      // 1.00 (12.00s): Recover cleanly into Phase-2 combat ready stance!
      t: 1.00,
      tension: 0.45,
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.0, footLZ: 0.24, footRZ: -0.22, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0, -0.08, 0],
          spine: [0.14, -0.04, 0],
          chest: [0.06, -0.02, 0],
          neck: [-0.08, 0.04, 0],
          head: [-0.06, 0.04, 0],
          armR: [-0.76, -0.14, -0.18],
          foreR: [-0.50, 0, 0],
          weapon: [-0.48, 0, 0],
          armL: [-0.34, 0.18, 0.22],
          foreL: [-0.58, 0, 0],
        },
      },
    },
  ],
};

// ------------------------------------------------------------------ 3. Choreographer Controller

export type MintHeroAction =
  | { kind: 'none' }
  | { kind: 'dash'; age: number; dur: number; nextGhostT: number; brakeKicked: boolean }
  | { kind: 'leap'; age: number; dur: number; landed: boolean }
  | { kind: 'cleave'; age: number; dur: number; prevRoot: THREE.Vector3 | null; prevTip: THREE.Vector3 | null; arcFired: boolean }
  | { kind: 'charge'; age: number; charge: number; ready: boolean }
  | { kind: 'parry'; age: number; dur: number; prevRoot: THREE.Vector3 | null; prevTip: THREE.Vector3 | null; clashFired: boolean }
  | { kind: 'hurt'; age: number; dur: number };

const _bladeRoot = new THREE.Vector3();
const _bladeTip = new THREE.Vector3();
const _heatWind = new THREE.Vector3();
const _zeroImpulse = new THREE.Vector3();

/** Sample live world-space blade hilt & tip directly from Liu Bai's real weapon bone for combat-identical slash trails. */
function sampleHeroBlade(a: BattleActor, outRoot: THREE.Vector3, outTip: THREE.Vector3): boolean {
  const wb = a.bones.weapon ?? a.bones.handR;
  if (!wb) return false;
  a.root.updateMatrixWorld(true);
  wb.localToWorld(outRoot.set(0, 0, 0.05));
  wb.localToWorld(outTip.set(0, 0, 1.15));
  return true;
}

export class MintQteChoreo {
  readonly heroCtrl = new CineActorController();
  readonly bossCtrl = new CineActorController();
  private heroWork = createZeroPose();
  private bossWork = createZeroPose();
  private heroAction: MintHeroAction = { kind: 'none' };
  private bossStompFxFired = false;
  private bossRecoilLandFxFired = false;
  private bossReturnLandFxFired = false;
  private lastSimT = 0;

  reset() {
    this.heroCtrl.reset();
    this.bossCtrl.reset();
    this.heroAction = { kind: 'none' };
    this.bossStompFxFired = false;
    this.bossRecoilLandFxFired = false;
    this.bossReturnLandFxFired = false;
    this.lastSimT = 0;
  }

  // ---- QTE Beat Trigger API (called from MintSetpiece QTE beat callbacks) ----

  triggerBeat1Dash(hit: boolean, at: THREE.Vector3) {
    if (hit) {
      this.heroAction = { kind: 'dash', age: 0, dur: 0.56, nextGhostT: 0, brakeKicked: false };
      dustBlocks(at.clone(), 8);
      cue('dash', 0.9);
      this.heroCtrl.cloth.kick(0, 0.4, 4.2);
    } else {
      this.heroAction = { kind: 'hurt', age: 0, dur: 0.52 };
      fxSparks(at.clone().add(V3(0, 0.8, 0)), 0xff8c28, 12, 4.8, { life: 0.38 });
      cue('hurt', 0.85);
      shake(0.28 * TUNE.shake);
    }
  }

  triggerBeat2Leap(hit: boolean, at: THREE.Vector3) {
    if (hit) {
      this.heroAction = { kind: 'leap', age: 0, dur: 0.78, landed: false };
      dustBlocks(at.clone(), 9);
      fxSmoke(at.clone().add(V3(0, 0.15, 0)), 0x7e766c, 6, { r: 0.55, spd: 1.8, up: 0.9, s: 0.42, life: 0.55 });
      cue('jump', 0.9);
      this.heroCtrl.cloth.kick(0, -3.5, 2.8);
    } else {
      this.heroAction = { kind: 'hurt', age: 0, dur: 0.52 };
      fxSparks(at.clone().add(V3(0, 1.0, 0)), 0xff9818, 16, 5.5, { life: 0.42 });
      cue('hurt', 0.85);
      shake(0.30 * TUNE.shake);
    }
  }

  triggerBeat3Cleave(hit: boolean, at: THREE.Vector3) {
    if (hit) {
      this.heroAction = { kind: 'cleave', age: 0, dur: 0.66, prevRoot: null, prevTip: null, arcFired: false };
      cue('swishHeavy', 0.95);
      cue('parry', 0.85);
      this.heroCtrl.cloth.kick(-3.2, 0.8, -2.4);
    } else {
      this.heroAction = { kind: 'hurt', age: 0, dur: 0.52 };
      fxSparks(at.clone().add(V3(0, 1.1, 0)), 0xffb830, 18, 6.2, { life: 0.45 });
      cue('hurt', 0.85);
      shake(0.32 * TUNE.shake);
    }
  }

  setBeat4Charge(charge: number, ready: boolean, at: THREE.Vector3) {
    if (this.heroAction.kind !== 'charge') {
      this.heroAction = { kind: 'charge', age: 0, charge, ready };
      cue('draw', 0.65);
    } else {
      this.heroAction.charge = charge;
      this.heroAction.ready = ready;
    }
    if (Math.random() < 0.35) {
      fxGather(at.clone().add(V3(0, 0.95, 0)), ready ? 0xffe478 : 0xffa828, { r: 1.4, n: 6, life: 0.32 });
    }
  }

  triggerBeat4Parry(hit: boolean, at: THREE.Vector3) {
    if (hit) {
      this.heroAction = { kind: 'parry', age: 0, dur: 1.05, prevRoot: null, prevTip: null, clashFired: false };
      cue('parry', 1.0);
      cue('swishHeavy', 0.95);
      shake(0.45 * TUNE.shake);
      fxFlare(at.clone().add(V3(0.2, 1.18, -1.6)), 0xffd860, 1.45, 0.20);
      fxSparks(at.clone().add(V3(0.25, 1.22, -1.6)), 0xffcf48, 34, 8.8, { life: 0.58 });
      fxChips(at.clone().add(V3(0.25, 1.15, -1.6)), [0xffe070, 0xff8c14, 0x424854], 16, { speed: 6.8, up: 4.5, size: 0.08, glow: 0.9 });
      fxRing(at.clone().add(V3(0.2, 0.14, -2.0)), 0xffcf48, 5.4, { life: 0.55, width: 0.24, fill: 0.05 } as never);
      this.heroCtrl.cloth.kick(0, 2.2, 5.5);
    } else {
      this.heroAction = { kind: 'hurt', age: 0, dur: 0.52 };
      fxSparks(at.clone().add(V3(0, 1.0, -0.6)), 0xff8824, 18, 6.2, { life: 0.45 });
      cue('hurt', 0.9);
      shake(0.38 * TUNE.shake);
    }
  }

  /** Advance active QTE action timers & combat-authentic FX (afterimages, dust, blade-bone slashArc) on the shared simDt clock. */
  step(simDt: number, shiftT: number, heroPos: THREE.Vector3, bossPos: THREE.Vector3, heroActor: BattleActor | null) {
    this.lastSimT = shiftT;

    // Omen Yan Hu yue stomp ground shockwave at t = 0.55s!
    if (!this.bossStompFxFired && shiftT >= 0.55) {
      this.bossStompFxFired = true;
      fxRing(bossPos.clone().setY(0.10), 0xff9a18, 3.8, { life: 0.55, width: 0.26, fill: 0.06 } as never);
      fxSparks(bossPos.clone().add(V3(0, 0.25, 0.6)), 0xffb830, 18, 5.8, { life: 0.45 });
      fxSmoke(bossPos.clone().add(V3(0, 0.20, 0.5)), 0x5a5e66, 8, { r: 1.0, spd: 2.0, up: 0.8, s: 0.48, life: 0.7 });
      cue('wallSlam', 0.95);
      shake(0.38 * TUNE.shake);
    }

    // Post-parry recoil knee-plant sparks on molten slag at t = 9.48s!
    if (!this.bossRecoilLandFxFired && shiftT >= 9.48) {
      this.bossRecoilLandFxFired = true;
      fxSparks(bossPos.clone().add(V3(0, 0.16, 0.2)), 0xffa828, 16, 5.2, { life: 0.45 });
      fxRing(bossPos.clone().setY(0.06), 0xff9818, 2.4, { life: 0.42, width: 0.20, fill: 0.05 } as never);
      cue('land', 0.85);
      shake(0.20 * TUNE.shake);
    }

    // Visible backward vault landing impact on North Island at t = 11.65s!
    if (!this.bossReturnLandFxFired && shiftT >= 11.65) {
      this.bossReturnLandFxFired = true;
      dustBlocks(bossPos.clone(), 10);
      fxSparks(bossPos.clone().add(V3(0, 0.20, 0)), 0xffb830, 14, 4.8, { life: 0.42 });
      cue('wallSlam', 0.72);
      shake(0.22 * TUNE.shake);
    }

    const act = this.heroAction;
    if (act.kind === 'none') return;
    act.age += simDt;

    if (act.kind === 'dash') {
      act.nextGhostT -= simDt;
      if (act.nextGhostT <= 0 && act.age < act.dur * 0.72) {
        act.nextGhostT = 0.055;
        fxAfterimage(heroPos.clone(), 1.85, 0x6ab8ff, { life: 0.24, glow: 0.35 });
      }
      if (!act.brakeKicked && act.age >= act.dur * 0.72) {
        act.brakeKicked = true;
        dustBlocks(heroPos.clone(), 7);
        this.heroCtrl.cloth.kick(0, 0.8, -5.2);
      }
      if (act.age >= act.dur) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'leap') {
      if (!act.landed && act.age >= act.dur * 0.76) {
        act.landed = true;
        dustBlocks(heroPos.clone(), 8);
        fxSparks(heroPos.clone().add(V3(0, 0.08, 0)), 0xd4a454, 10, 3.2, { life: 0.35 });
        cue('land', 0.75);
        this.heroCtrl.cloth.kick(0, -4.6, -2.0);
      }
      if (act.age >= act.dur) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'cleave') {
      const u = clamp01(act.age / act.dur);
      if (heroActor && u >= 0.14 && u <= 0.52) {
        if (sampleHeroBlade(heroActor, _bladeRoot, _bladeTip)) {
          if (act.prevRoot && act.prevTip) {
            slashArc.bladeStep(act.prevRoot, act.prevTip, _bladeRoot, _bladeTip, 'heavy');
          }
          act.prevRoot = _bladeRoot.clone();
          act.prevTip = _bladeTip.clone();
        }
      }
      if (!act.arcFired && u >= 0.22) {
        act.arcFired = true;
        // Bold golden-white cleave line slicing cleanly through the hot iron chain!
        slashArc.scaledLine({
          a: heroPos.clone().add(V3(-0.6, 1.55, -0.4)),
          b: heroPos.clone().add(V3(1.4, 0.75, 0.5)),
          cubeSize: 0.16,
          palette: 'iai',
          life: 0.28,
          hdrMul: 1.15,
        });
      }
      if (act.age >= act.dur) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'parry') {
      const u = clamp01(act.age / act.dur);
      if (heroActor && u >= 0.06 && u <= 0.42) {
        if (sampleHeroBlade(heroActor, _bladeRoot, _bladeTip)) {
          if (act.prevRoot && act.prevTip) {
            slashArc.bladeStep(act.prevRoot, act.prevTip, _bladeRoot, _bladeTip, 'iai');
          }
          act.prevRoot = _bladeRoot.clone();
          act.prevTip = _bladeTip.clone();
        }
      }
      if (!act.clashFired && u >= 0.14) {
        act.clashFired = true;
        slashArc.scaledLine({
          a: heroPos.clone().add(V3(-1.1, 0.65, -0.8)),
          b: heroPos.clone().add(V3(1.3, 1.95, -1.5)),
          cubeSize: 0.13,
          palette: 'iai',
          life: 0.24,
          hdrMul: 1.15,
        });
      }
      if (act.age >= act.dur) this.heroAction = { kind: 'none' };
    } else if (act.kind === 'hurt') {
      if (act.age >= act.dur) this.heroAction = { kind: 'none' };
    }
  }

  /** Drive Liu Bai's full CineActing skeleton + world-space spring ribbon chains (called inside scriptPose every frame!). */
  applyHeroPose(a: BattleActor, shiftT: number, shiftDur: number) {
    const act = this.heroAction;
    const w = this.heroWork;
    let clipId = 'idle_omen';
    let blendDur = 0.08;
    let airborne = false;
    let updraft = 1.6;
    _heatWind.set(-1.3, 0, 0.9);

    if (act.kind === 'dash') {
      clipId = 'beat1_dash';
      blendDur = 0.06;
      const u = clamp01(act.age / act.dur);
      sampleCineTrack(a, HERO_DASH_TRACK, u, w);
      airborne = u > 0.12 && u < 0.72;
      _heatWind.set(0.4, 0, 3.8);
    } else if (act.kind === 'leap') {
      clipId = 'beat2_leap';
      blendDur = 0.06;
      const u = clamp01(act.age / act.dur);
      sampleCineTrack(a, HERO_PALM_LEAP_TRACK, u, w);
      airborne = u > 0.10 && u < 0.74;
      updraft = u < 0.50 ? 4.2 : -1.5; // rising heat column presses ribbons, descent lifts them cleanly!
      _heatWind.set(-0.6, 0, 2.8);
    } else if (act.kind === 'cleave') {
      clipId = 'beat3_cleave';
      blendDur = 0.05;
      const u = clamp01(act.age / act.dur);
      sampleCineTrack(a, HERO_CLEAVE_CHAIN_TRACK, u, w);
      applyBreathOverlay(w, shiftT, { period: 2.4, amp: 0.6, bladeTremor: u > 0.60 ? (1 - u) * 0.06 : 0 });
    } else if (act.kind === 'charge') {
      clipId = 'beat4_charge';
      blendDur = 0.08;
      const ck = clamp01(act.charge);
      // Continuously sinks lower into coiled iai stance as hold charge fills 0 -> 1 (ZERO high-freq fake jitter!)
      sampleCineTrack(a, {
        keys: [
          {
            t: 0,
            pose: {
              ground: { hipDrop: 0.18 + ck * 0.20, hipZ: 0.04 + ck * 0.06, footLZ: 0.22 + ck * 0.06, footRZ: -0.22 - ck * 0.08, toeR: ck * 0.14, splayL: 0.14, splayR: -0.14 },
              rot: {
                hips: [0, -0.22 - ck * 0.26, 0],
                spine: [0.24 + ck * 0.24, -0.16 - ck * 0.20, 0],
                chest: [0.08 + ck * 0.10, -0.10 - ck * 0.14, 0],
                neck: [-0.14 - ck * 0.12, 0.18 + ck * 0.18, 0],
                head: [-0.12 - ck * 0.10, 0.16 + ck * 0.16, 0],
                armL: [-0.28 - ck * 0.18, 0.22 + ck * 0.22, 0.20],
                foreL: [-0.72 - ck * 0.44, 0, 0],
                armR: [0.16 - ck * 0.34, 0.24 + ck * 0.26, -0.22],
                foreR: [-0.62 - ck * 0.50, 0, 0],
              },
              bladeAim: [-0.26 + ck * 0.14, -1.85 - ck * 0.70, -0.10 * ck],
            },
          },
        ],
      }, 0, w);
      applyBreathOverlay(w, shiftT, { period: 3.6, amp: 0.7, deckShake: 0.015 });
      updraft = 2.6;
    } else if (act.kind === 'parry') {
      clipId = 'beat4_parry';
      blendDur = 0.05;
      const u = clamp01(act.age / act.dur);
      sampleCineTrack(a, HERO_PARRY_RELEASE_TRACK, u, w);
      applyBreathOverlay(w, shiftT, { period: 2.6, amp: 0.8, bladeTremor: u > 0.50 && u < 0.90 ? (0.90 - u) * 0.07 : 0 });
      updraft = 2.2;
    } else if (act.kind === 'hurt') {
      clipId = 'hero_hurt';
      blendDur = 0.05;
      const u = clamp01(act.age / act.dur);
      sampleCineTrack(a, HERO_HURT_TRACK, u, w);
    } else {
      // Staged living alert stances between beats (listening head turns, deck-shake knee absorption, asymmetric breath!)
      const isHold = shiftT >= 9.65 && shiftT < 10.75;
      clipId = isHold ? 'idle_hold' : (shiftT < 2.60 ? 'idle_omen' : shiftT < 5.35 ? 'idle_lip' : shiftT < 7.45 ? 'idle_palm' : 'idle_south');
      blendDur = isHold ? 0.11 : 0.09;
      const brace = shiftT < 2.60 ? 0.20 : shiftT < 7.45 ? 0.18 : isHold ? 0.20 : 0.16;
      // Listen head turns toward sound sources (Yan Hu stomp -> tilting floor -> surging column -> snapping chains -> Yan Hu!)
      const listenYaw = shiftT < 1.2 ? 0.16 : shiftT < 2.6 ? -0.18 : shiftT < 4.6 ? 0.10 : shiftT < 6.6 ? 0.28 : isHold ? -0.46 : 0.04;
      const listenPitch = shiftT > 1.3 && shiftT < 2.5 ? 0.18 : (shiftT > 4.1 && shiftT < 4.6 ? 0.12 : -0.04);

      if (isHold) {
        // Dramatic 3/4 side Hero Hold stance: post-parry follow-through momentum still humming (angled 3/4 profile, blade tip swept diagonally out to the right-low, ribbons drifting back!)
        const holdU = clamp01((shiftT - 9.65) / 1.05);
        sampleCineTrack(a, {
          keys: [
            {
              t: 0,
              pose: {
                ground: { hipDrop: 0.22 - holdU * 0.04, hipZ: 0.06, footLZ: 0.28, footRZ: -0.26, splayL: 0.16, splayR: -0.16 },
                rot: {
                  hips: [0, 0.62 - holdU * 0.08, 0],
                  spine: [0.18, 0.34 - holdU * 0.06, 0.04],
                  chest: [0.06, 0.22 - holdU * 0.04, 0.03],
                  neck: [-0.08, -0.46, 0],
                  head: [-0.06, -0.40, 0],
                  armL: [0.22, -0.18, 0.38],
                  foreL: [-0.48, 0, 0],
                  armR: [0.22, 0.48 - holdU * 0.06, -0.42],
                  foreR: [-0.28, 0, 0],
                },
                bladeAim: [-0.36, -1.78 + holdU * 0.14, 0.10],
              },
            },
          ],
        }, 0, w);
        applyBreathOverlay(w, shiftT, {
          period: 2.3,
          amp: 1.25,
          sway: 0.22,
          deckShake: 0.0,
          bladeTremor: (1 - holdU) * 0.055,
        });
        updraft = 2.6;
        // Trailing breeze sweeps ribbons & hair gently back across her shoulder in the 3/4 Hero Hold!
        _heatWind.set(-2.4 + holdU * 0.9, 0.4, 2.2 - holdU * 0.8);
      } else {
        sampleCineTrack(a, {
          keys: [
            {
              t: 0,
              pose: {
                ground: { hipDrop: brace, hipZ: 0.0, footLZ: 0.22, footRZ: -0.22, splayL: 0.13, splayR: -0.13 },
                rot: {
                  hips: [0, -0.14, 0],
                  spine: [0.20, 0.08, 0],
                  chest: [0.05, 0.05, 0],
                  neck: [-0.06, -0.04, 0],
                  head: [-0.04, -0.04, 0],
                  armL: [-0.14, -0.06, 0.20],
                  foreL: [-0.44, 0, 0],
                  armR: [0.28, 0.08, -0.22],
                  foreR: [-0.42, 0, 0],
                },
                bladeAim: [-0.38, -1.36, 0.0],
              },
            },
          ],
        }, 0, w);

        applyBreathOverlay(w, shiftT, {
          period: 2.2,
          amp: 0.9,
          sway: 0.40,
          deckShake: shiftT < 9.65 ? 0.022 : 0.0,
          listenHead: [listenPitch, listenYaw, 0],
        });
        updraft = 1.5;
        _heatWind.set(-1.0, 0, 0.7);
      }
    }

    // Smooth exit blend back to live gameplay idle over the final 0.18s (11.82..12.00s) -> ZERO pop!
    const exitWeight = shiftT >= shiftDur - 0.18 ? clamp01((shiftDur - shiftT) / 0.18) : 1.0;
    this.heroCtrl.apply(a, clipId, w, shiftT, {
      blendDur,
      exitWeight,
      clothEnv: { wind: _heatWind, updraft, gustAmp: 0.42, airborne, impulse: _zeroImpulse },
    });
  }

  /** Drive Yan Hu's CineActing skeleton across Omen stomp -> North Island vigilance -> Heatwave Overhead Leap -> Recoil -> Hero Hold! */
  applyBossPose(a: BattleActor, shiftT: number, shiftDur: number) {
    const w = this.bossWork;
    let clipId = 'boss_omen';
    let blendDur = 0.09;
    let airborne = false;

    if (shiftT < 1.65) {
      clipId = 'boss_stomp';
      const u = clamp01(shiftT / 1.65);
      sampleCineTrack(a, BOSS_STOMP_YUE_TRACK, u, w);
      applyBreathOverlay(w, shiftT, { period: 2.2, amp: 0.9 });
    } else if (shiftT < 7.45) {
      clipId = 'boss_bg_act';
      blendDur = 0.10;
      const u = clamp01((shiftT - 1.65) / 5.80);
      sampleCineTrack(a, BOSS_BACKGROUND_ACT_TRACK, u, w);
      applyBreathOverlay(w, shiftT, { period: 2.3, amp: 1.0, sway: 0.25 });
    } else if (shiftT < 8.85) {
      clipId = 'boss_heatwave_chop';
      blendDur = 0.07;
      const u = clamp01((shiftT - 7.45) / 1.40);
      sampleCineTrack(a, BOSS_HEATWAVE_CHOP_TRACK, u, w);
      airborne = u < 0.78;
    } else if (shiftT < 9.75) {
      clipId = 'boss_recoil';
      blendDur = 0.06;
      const u = clamp01((shiftT - 8.85) / 0.90);
      sampleCineTrack(a, BOSS_RECOIL_TRACK, u, w);
      airborne = u > 0.16 && u < 0.66;
    } else if (shiftT < 10.65) {
      clipId = 'boss_hold_kneel';
      blendDur = 0.10;
      // Heavy braced kneel/lean on planted giant yue, chest heaving with ragged breath across bright molten copper!
      sampleCineTrack(a, {
        keys: [
          {
            t: 0,
            pose: {
              ground: { hipDrop: 0.40, hipZ: 0.06, footLZ: 0.34, footRZ: -0.32, toeR: 0.16, splayL: 0.20, splayR: -0.20 },
              rot: {
                hips: [0, -0.14, 0],
                spine: [0.38, -0.08, 0],
                chest: [0.16, -0.04, 0],
                neck: [-0.26, 0.10, 0],
                head: [-0.22, 0.08, 0],
                armR: [-0.42, 0.06, -0.16],
                foreR: [-0.32, 0, 0],
                weapon: [0.18, 0, 0],
                armL: [-0.28, 0.20, 0.28],
                foreL: [-0.68, 0, 0],
              },
            },
          },
        ],
      }, 0, w);
      applyBreathOverlay(w, shiftT, { period: 1.35, amp: 2.1, sway: 0.18 });
    } else {
      clipId = 'boss_return_vault';
      blendDur = 0.06;
      const u = clamp01((shiftT - 10.65) / 1.35);
      sampleCineTrack(a, BOSS_RETURN_VAULT_TRACK, u, w);
      airborne = u > 0.18 && u < 0.72;
    }

    const exitWeight = shiftT >= shiftDur - 0.18 ? clamp01((shiftDur - shiftT) / 0.18) : 1.0;
    _heatWind.set(1.2, 0, -1.0);
    this.bossCtrl.apply(a, clipId, w, shiftT, {
      blendDur,
      exitWeight,
      clothEnv: { wind: _heatWind, updraft: 2.2, gustAmp: 0.4, airborne },
    });
  }

  get lastTime(): number {
    return this.lastSimT;
  }
}
