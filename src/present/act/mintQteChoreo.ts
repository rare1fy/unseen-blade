// Luoyang Mint M2 Choreography ("踏像拆链 · 自由砍锁 + 拼刀角力")
// Drives Liu Bai & Yan Hu with full CineActing (2-bone Foot IK, zero-slip 3D sprint, world-space CineClothSim,
// real free-control slash combo on the upper catwalk, iron-chain grind multi-slash, rolling bronze head vault,
// zero-clip low truss slide, and 5-tap halberd blade-lock mash clash!).
import * as THREE from 'three';
import { V3 } from '../engine/world';
import type { BattleActor } from '../bestiary/battle';
import { slashArc } from './slashArc';
import { fxAfterimage } from '../fx/skillFx';
import { fxChips, fxFlare, fxRing, fxSparks } from '../fx/fx';
import { dustBlocks } from '../kyoto/ninja_fx';
import { cue } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { shake } from '../engine/clock';
import { TUNE } from './tune';
import {
  CineActorController,
  applyBreathOverlay,
  createZeroPose,
  sampleCineTrack,
  sampleZeroSlipSprint,
  overlayRunningSlash,
  overlayRunningHurt,
  CHASE_PUSHOFF_TRACK,
  CHASE_VAULT_TRACK,
  CHASE_PARAPET_LEAP_TRACK,
  CHASE_FLOE_STEP_TRACK,
  type CinePose,
  type CineTrack,
} from './cineActing';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

// Athletic 3/4 baseball slide under plummeting cast-iron foundry beam:
// hips & chest stay >= +0.65m above bridge floor (ZERO floor clip!) while bamboo hat crown stays <= 1.62m (>= +0.36m air gap under 1.98m beam!).
const MINT_DEEP_SLIDE_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.012, head: 0.008, armL: 0.025, armR: 0.03, foreL: 0.045, foreR: 0.05 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.40, hipZ: 0.12, footLZ: 0.36, footRZ: -0.34, toeR: 0.45 },
        rot: {
          hips: [0.18, -0.14, 0], spine: [0.16, 0.08, 0], chest: [0.12, 0.10, 0], head: [-0.14, 0, 0],
          armL: [-0.24, 0.22, 0.40], foreL: [-0.85, 0, 0],
          armR: [0.84, -0.26, -0.34], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.86, -0.24, 0.12],
      },
    },
    {
      t: 0.14,
      pose: {
        bodyPos: [0, -0.22, 0.08],
        bodyRot: [-0.48, -0.32, -0.12],
        hipOff: [0, 0.02, 0],
        rot: {
          hips: [-0.08, -0.22, -0.06], spine: [-0.10, 0.16, 0.08], chest: [-0.08, 0.18, 0.06], head: [0.30, 0.16, 0.08],
          legL: [-0.96, 0, 0.12], shinL: [0.22, 0, 0], footL: [0.44, 0, 0],
          legR: [-0.24, 0, -0.28], shinR: [1.68, 0, 0], footR: [0.36, 0, 0],
          armL: [0.54, 0.36, 0.70], foreL: [-0.32, 0, 0],
          armR: [0.78, -0.46, -0.60], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.42, -1.26, 0.30],
      },
    },
    {
      t: 0.78,
      pose: {
        bodyPos: [0, -0.20, 0.10],
        bodyRot: [-0.44, -0.28, -0.10],
        hipOff: [0, 0.02, 0.02],
        rot: {
          hips: [-0.06, -0.18, -0.04], spine: [-0.08, 0.14, 0.06], chest: [-0.06, 0.16, 0.04], head: [0.26, 0.14, 0.06],
          legL: [-1.04, 0, 0.10], shinL: [0.44, 0, 0], footL: [0.32, 0, 0],
          legR: [-0.06, 0, -0.24], shinR: [1.56, 0, 0], footR: [0.42, 0, 0],
          armL: [0.34, 0.28, 0.62], foreL: [-0.46, 0, 0],
          armR: [0.86, -0.38, -0.52], foreR: [-0.26, 0, 0],
        },
        bladeAim: [-0.54, -1.04, 0.22],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.14, footLZ: 0.42, footRZ: -0.38, liftR: 0.14, toeR: 0.48 },
        rot: {
          hips: [0.24, -0.18, 0], spine: [0.30, 0.12, 0], chest: [0.24, 0.14, 0], head: [-0.24, 0, 0],
          armL: [-0.46, 0.16, 0.28], foreL: [-1.02, 0, 0],
          armR: [0.86, -0.22, -0.26], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.88, -0.22, 0.10],
      },
    },
  ],
};

// High-speed iron winch-chain surfing/grinding pose (low balanced wide surf crouch, boots locked onto forged chain links, sword poised!)
const MINT_CHAIN_SURF_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: 0.01, armL: 0.03, armR: 0.035, foreL: 0.05, foreR: 0.055 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.34, hipZ: 0.04, footLZ: 0.32, footRZ: -0.34, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.16, -0.44, 0.08], spine: [0.22, 0.34, -0.06], chest: [0.16, 0.24, -0.05], head: [-0.22, -0.12, 0],
          armL: [-0.34, 0.24, 0.56], foreL: [-0.52, 0, 0],
          armR: [0.68, -0.32, -0.44], foreR: [-0.46, 0, 0],
        },
        bladeAim: [-0.55, -0.78, 0.18],
      },
    },
    {
      t: 0.5,
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.06, footLZ: 0.34, footRZ: -0.36, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.18, -0.38, 0.10], spine: [0.24, 0.30, -0.08], chest: [0.18, 0.22, -0.06], head: [-0.24, -0.10, 0],
          armL: [-0.42, 0.28, 0.64], foreL: [-0.46, 0, 0],
          armR: [0.74, -0.28, -0.48], foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.48, -0.86, 0.20],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.32, hipZ: 0.04, footLZ: 0.32, footRZ: -0.32, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.14, -0.42, 0.06], spine: [0.20, 0.32, -0.04], chest: [0.14, 0.22, -0.04], head: [-0.20, -0.10, 0],
          armL: [-0.30, 0.22, 0.52], foreL: [-0.56, 0, 0],
          armR: [0.64, -0.30, -0.42], foreR: [-0.48, 0, 0],
        },
        bladeAim: [-0.58, -0.74, 0.16],
      },
    },
  ],
};

// Alert ready guard during free-control idle pauses on the Upper Smelting Catwalk
const MINT_FREE_IDLE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.20, hipZ: 0.02, footLZ: 0.24, footRZ: -0.24, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0.04, -0.18, 0], spine: [0.16, 0.12, 0], chest: [0.08, 0.08, 0], head: [-0.10, -0.04, 0],
          armL: [-0.22, -0.08, 0.24], foreL: [-0.62, 0, 0],
          armR: [0.34, 0.12, -0.28], foreR: [-0.46, 0, 0],
        },
        bladeAim: [-0.42, -1.42, 0.06],
      },
    },
  ],
};

// Finale 5-Tap Halberd Blade-Lock Clash (u = 0..1 drives Liu Bai HOISTING her katana high crosswise against Yan Hu's descending war halberd, then blowing him back!)
const MINT_CLASH_LOCK_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.015, head: 0.01, armL: 0.02, armR: 0.02, foreL: 0.03, foreR: 0.03 },
  keys: [
    {
      t: 0.0, // Deep braced horse-stance hoisting katana HIGH crosswise with BOTH hands right into Yan Hu's giant halberd blade!
      pose: {
        ground: { hipDrop: 0.44, hipZ: -0.04, footLZ: 0.40, footRZ: -0.38, splayL: 0.22, splayR: -0.22 },
        rot: {
          hips: [0.18, -0.28, 0], spine: [0.30, 0.16, -0.06], chest: [0.18, 0.14, -0.04], head: [-0.34, 0.06, 0],
          armL: [-1.52, -0.28, 0.22], foreL: [-0.56, 0, 0],
          armR: [-1.78, 0.28, -0.22], foreR: [-0.46, 0, 0],
        },
        bladeAim: [0.76, 1.05, -0.46],
      },
    },
    {
      t: 0.55, // Surging forward & driving her blade sharply UPWARD as J×5 mash overpowers Yan Hu!
      pose: {
        ground: { hipDrop: 0.34, hipZ: 0.12, footLZ: 0.44, footRZ: -0.40, toeR: 0.32, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0.22, -0.14, 0], spine: [0.24, 0.10, 0], chest: [0.14, 0.08, 0], head: [-0.24, 0.02, 0],
          armL: [-1.72, -0.18, 0.18], foreL: [-0.38, 0, 0],
          armR: [-2.02, 0.20, -0.18], foreR: [-0.30, 0, 0],
        },
        bladeAim: [1.02, 0.78, -0.36],
      },
    },
    {
      t: 1.0, // Explosive upward-forward katana blowback follow-through sending Yan Hu skidding across the anvil!
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.20, footLZ: 0.46, footRZ: -0.40, toeR: 0.42, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.16, 0.44, 0], spine: [0.20, 0.36, 0.06], chest: [0.12, 0.26, 0.04], head: [-0.20, -0.38, 0],
          armL: [0.34, -0.26, 0.56], foreL: [-0.46, 0, 0],
          armR: [-0.42, 0.68, -0.54], foreR: [-0.20, 0, 0],
        },
        bladeAim: [-0.16, 1.48, -0.28],
      },
    },
  ],
};

// Freeze Frame Front 3/4 Standoff Guard (face & red blindfold clearly visible, blade tip angled diagonally across frame!)
const MINT_STANDOFF_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: -0.015, armL: 0.03, armR: 0.035, foreL: 0.05, foreR: 0.06 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.20, hipZ: 0.05, footLZ: 0.30, footRZ: -0.28, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.05, 0.24, 0], spine: [0.10, 0.10, 0.02], chest: [0.04, 0.08, 0.01], head: [-0.26, -0.44, 0],
          armL: [-0.22, 0.18, 0.42], foreL: [-0.76, 0, 0],
          armR: [-0.52, 0.48, -0.58], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.22, 0.92, 0.12],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.18, hipZ: 0.04, footLZ: 0.28, footRZ: -0.26, splayL: 0.17, splayR: -0.17 },
        rot: {
          hips: [0.04, 0.20, 0], spine: [0.08, 0.08, 0.01], chest: [0.04, 0.06, 0.01], head: [-0.24, -0.40, 0],
          armL: [-0.20, 0.16, 0.38], foreL: [-0.72, 0, 0],
          armR: [-0.48, 0.46, -0.54], foreR: [-0.38, 0, 0],
        },
        bladeAim: [-0.20, 0.88, 0.10],
      },
    },
  ],
};

// Yan Hu Boss CineActing Tracks (giant yue weapon bone keeps -Y blade strictly leading forward! With kinematic wave stagger!)
const YANHU_SMASH_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.025, head: 0.015, armL: 0.04, armR: 0.045, foreL: 0.065, foreR: 0.075 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.24, footLZ: 0.28, footRZ: -0.28, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0, -0.26, 0], spine: [-0.22, -0.18, 0], chest: [-0.16, -0.12, 0], head: [0.12, 0.14, 0],
          armR: [-2.15, 0.12, -0.24], foreR: [-0.38, 0, 0], weapon: [0.22, 0, 0],
          armL: [-1.45, 0.24, 0.28], foreL: [-0.42, 0, 0],
        },
      },
    },
    {
      t: 0.55,
      pose: {
        ground: { hipDrop: 0.42, hipZ: 0.12, footLZ: 0.36, footRZ: -0.34, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0.14, 0.28, 0], spine: [0.46, 0.22, 0], chest: [0.24, 0.16, 0], head: [-0.24, -0.14, 0],
          armR: [-0.22, -0.14, -0.18], foreR: [-0.24, 0, 0], weapon: [0.18, 0, 0],
          armL: [-0.36, 0.20, 0.34], foreL: [-0.56, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.06, footLZ: 0.30, footRZ: -0.30, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.06, 0.12, 0], spine: [0.24, 0.08, 0], chest: [0.12, 0.06, 0], head: [-0.14, -0.06, 0],
          armR: [-0.54, 0.06, -0.20], foreR: [-0.34, 0, 0], weapon: [0.16, 0, 0],
          armL: [-0.32, 0.18, 0.30], foreL: [-0.62, 0, 0],
        },
      },
    },
  ],
};

const YANHU_PURSUIT_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.24, footLZ: 0.32, footRZ: -0.30, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.10, -0.20, 0], spine: [0.24, 0.14, 0], chest: [0.14, 0.10, 0], head: [-0.14, -0.06, 0],
          armR: [-0.88, -0.12, -0.28], foreR: [-0.46, 0, 0], weapon: [0.20, 0, 0],
          armL: [-0.44, 0.22, 0.32], foreL: [-0.68, 0, 0],
        },
      },
    },
    {
      t: 0.5,
      pose: {
        ground: { hipDrop: 0.32, footLZ: -0.28, footRZ: 0.34, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.14, 0.22, 0], spine: [0.28, -0.14, 0], chest: [0.18, -0.10, 0], head: [-0.16, 0.06, 0],
          armR: [-1.42, 0.14, -0.30], foreR: [-0.40, 0, 0], weapon: [0.24, 0, 0],
          armL: [-0.84, 0.20, 0.36], foreL: [-0.52, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.24, footLZ: 0.32, footRZ: -0.30, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.10, -0.20, 0], spine: [0.24, 0.14, 0], chest: [0.14, 0.10, 0], head: [-0.14, -0.06, 0],
          armR: [-0.88, -0.12, -0.28], foreR: [-0.46, 0, 0], weapon: [0.20, 0, 0],
          armL: [-0.44, 0.22, 0.32], foreL: [-0.68, 0, 0],
        },
      },
    },
  ],
};

const YANHU_CLASH_PRESS_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: 0.012, armL: 0.032, armR: 0.036, foreL: 0.05, foreR: 0.055 },
  keys: [
    {
      t: 0.0, // Pressing massive halberd down onto Liu Bai!
      pose: {
        ground: { hipDrop: 0.34, hipZ: 0.10, footLZ: 0.36, footRZ: -0.34, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0.14, 0.18, 0], spine: [0.36, 0.14, 0], chest: [0.20, 0.10, 0], head: [-0.24, -0.08, 0],
          armR: [-0.82, 0.08, -0.16], foreR: [-0.36, 0, 0], weapon: [0.18, 0, 0],
          armL: [-0.94, 0.26, 0.22], foreL: [-0.50, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Forced backward as Liu Bai's 5-tap mash overpowers his halberd!
      pose: {
        ground: { hipDrop: 0.28, hipZ: -0.14, footLZ: 0.32, footRZ: -0.36, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [-0.12, -0.24, 0], spine: [-0.22, -0.18, 0], chest: [-0.14, -0.12, 0], head: [0.18, 0.14, 0],
          armR: [-1.85, -0.18, -0.34], foreR: [-0.42, 0, 0], weapon: [0.24, 0, 0],
          armL: [-1.25, -0.14, 0.38], foreL: [-0.48, 0, 0],
        },
      },
    },
  ],
};

const YANHU_STANDOFF_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.36, hipZ: 0.04, footLZ: 0.34, footRZ: -0.32, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0.06, -0.16, 0], spine: [0.32, -0.08, 0], chest: [0.14, -0.04, 0], head: [-0.22, 0.10, 0],
          armR: [-0.46, 0.06, -0.18], foreR: [-0.34, 0, 0], weapon: [0.18, 0, 0],
          armL: [-0.30, 0.20, 0.28], foreL: [-0.66, 0, 0],
        },
      },
    },
  ],
};

// Expressive Act 1 Close-Quarters Wuxia Duck-Weave under Yan Hu's sweeping war halberd (kinematic wave stagger + anticipation!)
const MINT_DUEL_DUCK_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: -0.016, armL: 0.032, armR: 0.036, foreL: 0.05, foreR: 0.055 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.36, hipZ: -0.04, footLZ: 0.36, footRZ: -0.34, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.18, -0.34, -0.08], spine: [0.34, -0.18, -0.08], chest: [0.22, -0.14, -0.06], head: [-0.32, 0.26, 0.06],
          armL: [-0.25, 0.30, 0.56], foreL: [-0.52, 0, 0],
          armR: [0.76, -0.34, -0.52], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.54, -1.16, 0.18],
      },
    },
    {
      t: 0.25, // Deep low coiled duck-weave leaning sharply away from the horizontal halberd blade!
      pose: {
        ground: { hipDrop: 0.52, hipZ: -0.12, footLZ: 0.44, footRZ: -0.40, toeR: 0.38, splayL: 0.22, splayR: -0.22 },
        rot: {
          hips: [0.26, -0.48, -0.18], spine: [0.52, -0.26, -0.14], chest: [0.32, -0.18, -0.10], head: [-0.52, 0.38, 0.12],
          armL: [0.28, 0.38, 0.72], foreL: [-0.38, 0, 0],
          armR: [0.96, -0.44, -0.62], foreR: [-0.22, 0, 0],
        },
        bladeAim: [-0.64, -1.02, 0.26],
      },
    },
    {
      t: 0.72,
      pose: {
        ground: { hipDrop: 0.48, hipZ: -0.08, footLZ: 0.42, footRZ: -0.38, toeR: 0.34, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0.22, -0.42, -0.14], spine: [0.44, -0.22, -0.10], chest: [0.26, -0.14, -0.08], head: [-0.46, 0.32, 0.08],
          armL: [0.16, 0.32, 0.62], foreL: [-0.46, 0, 0],
          armR: [0.84, -0.38, -0.54], foreR: [-0.26, 0, 0],
        },
        bladeAim: [-0.58, -1.08, 0.22],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.06, footLZ: 0.32, footRZ: -0.30, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.12, -0.22, 0], spine: [0.22, 0.12, 0], chest: [0.12, 0.10, 0], head: [-0.22, -0.06, 0],
          armL: [-0.95, 0.32, 0.28], foreL: [-0.62, 0, 0],
          armR: [-1.18, -0.24, -0.22], foreR: [-0.54, 0, 0],
        },
        bladeAim: [-0.22, 0.52, -0.64],
      },
    },
  ],
};

// Expressive Act 1 Heavy Two-Handed Katana Parry (kinematic wave stagger) -> Explosive Counter-Slash!
const MINT_DUEL_PARRY_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.022, head: -0.014, armL: 0.034, armR: 0.038, foreL: 0.055, foreR: 0.06 },
  keys: [
    {
      t: 0.0, // Deep braced overhead steel block hoisting katana HIGH crosswise to catch Yan Hu's war halberd!
      pose: {
        ground: { hipDrop: 0.44, hipZ: -0.04, footLZ: 0.40, footRZ: -0.38, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0.18, -0.28, 0], spine: [0.30, 0.16, -0.06], chest: [0.18, 0.14, -0.04], head: [-0.34, 0.06, 0],
          armL: [-1.56, -0.26, 0.22], foreL: [-0.52, 0, 0],
          armR: [-1.84, 0.28, -0.22], foreR: [-0.42, 0, 0],
        },
        bladeAim: [0.84, 1.08, -0.48],
      },
    },
    {
      t: 0.44, // Holding steel lock leaning hard into the halberd impact!
      pose: {
        ground: { hipDrop: 0.40, hipZ: 0.06, footLZ: 0.42, footRZ: -0.38, toeR: 0.26, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0.20, -0.20, 0], spine: [0.28, 0.12, -0.04], chest: [0.16, 0.10, -0.04], head: [-0.30, 0.04, 0],
          armL: [-1.66, -0.20, 0.20], foreL: [-0.46, 0, 0],
          armR: [-1.96, 0.22, -0.18], foreR: [-0.36, 0, 0],
        },
        bladeAim: [0.96, 0.92, -0.42],
      },
    },
    {
      t: 0.65, // Coiling into explosive counter-cleave!
      pose: {
        ground: { hipDrop: 0.32, hipZ: 0.12, footLZ: 0.42, footRZ: -0.38, toeR: 0.30, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.18, -0.48, 0], spine: [0.28, -0.26, 0], chest: [0.18, -0.20, 0], head: [-0.24, 0.36, 0],
          armL: [-0.58, 0.28, 0.50], foreL: [-0.50, 0, 0],
          armR: [-2.12, 0.36, -0.48], foreR: [-0.28, 0, 0],
        },
        bladeAim: [1.18, 0.42, -0.24],
      },
    },
    {
      t: 1.0, // Follow-through full-power diagonal counter-slash!
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.20, footLZ: 0.46, footRZ: -0.40, toeR: 0.42, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.18, 0.48, 0], spine: [0.26, 0.42, 0.08], chest: [0.16, 0.32, 0.06], head: [-0.22, -0.42, 0],
          armL: [0.34, -0.26, 0.54], foreL: [-0.44, 0, 0],
          armR: [-0.40, 0.66, -0.54], foreR: [-0.20, 0, 0],
        },
        bladeAim: [-0.18, 1.48, -0.30],
      },
    },
  ],
};

// Expressive Act 3 Acrobatic Wuxia Vertical Plunge Breakfall Twist -> Heroic Meteor Landing Brace!
const MINT_PLUNGE_BREAKFALL_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // Dropping backward-tucked aerial dive
      pose: {
        bodyPos: [0, 0, 0],
        bodyRot: [0.42, -0.24, 0.12],
        rot: {
          hips: [0.18, -0.18, 0], spine: [0.28, -0.12, 0], chest: [0.18, -0.10, 0], head: [-0.34, 0.14, 0],
          legL: [-0.74, 0, 0.16], shinL: [1.18, 0, 0], legR: [-0.22, 0, -0.16], shinR: [0.68, 0, 0],
          armL: [-1.42, 0.36, 0.58], foreL: [-0.48, 0, 0],
          armR: [-1.18, -0.32, -0.54], foreR: [-0.42, 0, 0],
        },
        bladeAim: [0.34, 1.05, -0.36],
      },
    },
    {
      t: 0.55, // Crisp mid-air breakfall twist balancing sword outward!
      pose: {
        bodyPos: [0, 0, 0],
        bodyRot: [0.24, 0.38, -0.10],
        rot: {
          hips: [0.12, 0.24, 0], spine: [0.20, 0.20, 0], chest: [0.14, 0.16, 0], head: [-0.26, -0.20, 0],
          legL: [-0.52, 0, 0.18], shinL: [0.84, 0, 0], legR: [-0.64, 0, -0.18], shinR: [0.96, 0, 0],
          armL: [-0.88, 0.42, 0.72], foreL: [-0.36, 0, 0],
          armR: [0.42, -0.44, -0.68], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.52, -1.12, 0.28],
      },
    },
    {
      t: 1.0, // Heroic three-point landing crouch brace!
      pose: {
        bodyPos: [0, 0, 0],
        bodyRot: [0.14, 0.08, 0],
        rot: {
          hips: [0.22, -0.16, 0], spine: [0.34, 0.10, 0], chest: [0.20, 0.08, 0], head: [-0.38, -0.06, 0],
          legL: [-0.82, 0, 0.16], shinL: [1.14, 0, 0], legR: [0.18, 0, -0.16], shinR: [0.86, 0, 0],
          armL: [-0.34, 0.24, 0.52], foreL: [-0.48, 0, 0],
          armR: [0.58, -0.22, -0.44], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.46, -1.36, 0.12],
      },
    },
  ],
};

// Yan Hu meteor overhead plunging halberd dive!
const YANHU_PLUNGE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, 0, 0],
        bodyRot: [0.22, -0.16, 0],
        rot: {
          hips: [0.10, -0.18, 0], spine: [-0.18, -0.12, 0], chest: [-0.14, -0.08, 0], head: [0.18, 0.10, 0],
          legL: [-0.52, 0, 0.18], shinL: [0.76, 0, 0], legR: [0.24, 0, -0.18], shinR: [0.48, 0, 0],
          armR: [-2.42, 0.14, -0.22], foreR: [-0.28, 0, 0], weapon: [0.28, 0, 0],
          armL: [-1.85, 0.28, 0.26], foreL: [-0.36, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, 0, 0],
        bodyRot: [0.32, 0.12, 0],
        rot: {
          hips: [0.16, 0.14, 0], spine: [0.34, 0.10, 0], chest: [0.20, 0.08, 0], head: [-0.28, -0.08, 0],
          legL: [-0.64, 0, 0.18], shinL: [0.92, 0, 0], legR: [-0.12, 0, -0.18], shinR: [0.64, 0, 0],
          armR: [-1.62, -0.10, -0.20], foreR: [-0.22, 0, 0], weapon: [0.22, 0, 0],
          armL: [-1.20, 0.22, 0.28], foreL: [-0.40, 0, 0],
        },
      },
    },
  ],
};

// Grounded low plunge brace on the 20°-tilted casting deck: both boots planted, katana jammed downward into deck seam!
const MINT_DECK_BRACE_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.015, head: 0.01, armL: 0.02, armR: 0.02, foreL: 0.03, foreR: 0.03 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.46, hipZ: -0.04, footLZ: 0.42, footRZ: -0.38, splayL: 0.22, splayR: -0.22 },
        rot: {
          hips: [0.24, -0.24, -0.06], spine: [0.42, 0.16, 0.04], chest: [0.22, 0.14, 0.04], head: [-0.46, 0.10, 0],
          armL: [-0.52, 0.24, 0.56], foreL: [-0.44, 0, 0],
          armR: [-0.88, -0.22, -0.20], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-1.18, 0.15, 0.08],
      },
    },
    {
      t: 0.5,
      pose: {
        ground: { hipDrop: 0.50, hipZ: 0.02, footLZ: 0.44, footRZ: -0.40, splayL: 0.24, splayR: -0.24 },
        rot: {
          hips: [0.28, -0.18, -0.08], spine: [0.46, 0.14, 0.05], chest: [0.26, 0.12, 0.04], head: [-0.50, 0.06, 0],
          armL: [-0.60, 0.28, 0.62], foreL: [-0.38, 0, 0],
          armR: [-0.94, -0.18, -0.16], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-1.24, 0.10, 0.06],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.44, hipZ: -0.02, footLZ: 0.42, footRZ: -0.38, splayL: 0.22, splayR: -0.22 },
        rot: {
          hips: [0.22, -0.22, -0.06], spine: [0.40, 0.16, 0.04], chest: [0.20, 0.14, 0.04], head: [-0.44, 0.08, 0],
          armL: [-0.48, 0.22, 0.54], foreL: [-0.46, 0, 0],
          armR: [-0.86, -0.20, -0.20], foreR: [-0.38, 0, 0],
        },
        bladeAim: [-1.16, 0.14, 0.08],
      },
    },
  ],
};

// Yan Hu anchored on the 20°-tilted plunging casting deck: both boots planted wide, halberd blade driven straight down into the deck!
const YANHU_DECK_ANCHOR_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.44, hipZ: 0.08, footLZ: 0.40, footRZ: -0.38, splayL: 0.24, splayR: -0.24 },
        rot: {
          hips: [0.20, -0.14, 0.04], spine: [0.46, 0.12, -0.04], chest: [0.24, 0.10, -0.04], head: [-0.42, 0.04, 0],
          armR: [-0.42, 0.18, -0.14], foreR: [-0.28, 0, 0], weapon: [0.85, 0, 0],
          armL: [-0.62, -0.22, 0.24], foreL: [-0.44, 0, 0],
        },
      },
    },
    {
      t: 0.5,
      pose: {
        ground: { hipDrop: 0.48, hipZ: 0.10, footLZ: 0.42, footRZ: -0.40, splayL: 0.26, splayR: -0.26 },
        rot: {
          hips: [0.24, -0.10, 0.06], spine: [0.50, 0.10, -0.05], chest: [0.26, 0.08, -0.04], head: [-0.46, 0.02, 0],
          armR: [-0.36, 0.20, -0.12], foreR: [-0.24, 0, 0], weapon: [0.92, 0, 0],
          armL: [-0.68, -0.20, 0.22], foreL: [-0.40, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.44, hipZ: 0.08, footLZ: 0.40, footRZ: -0.38, splayL: 0.24, splayR: -0.24 },
        rot: {
          hips: [0.20, -0.14, 0.04], spine: [0.46, 0.12, -0.04], chest: [0.24, 0.10, -0.04], head: [-0.42, 0.04, 0],
          armR: [-0.42, 0.18, -0.14], foreR: [-0.28, 0, 0], weapon: [0.85, 0, 0],
          armL: [-0.62, -0.22, 0.24], foreL: [-0.44, 0, 0],
        },
      },
    },
  ],
};

// Yan Hu empty-handed rising from one knee in the 14.5..15.5s freeze frame (5m away from Liu Bai!)
const YANHU_KNEEL_DISARMED_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.025, head: 0.015, armL: 0.04, armR: 0.045, foreL: 0.06, foreR: 0.065 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.56, hipZ: -0.06, footLZ: 0.42, footRZ: -0.46, toeR: 0.65, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.16, -0.18, 0], spine: [0.44, 0.12, 0], chest: [0.22, 0.08, 0], head: [-0.46, 0.06, 0],
          armR: [-0.22, -0.14, -0.42], foreR: [-0.52, 0, 0], weapon: [0.15, 0, 0],
          armL: [-0.68, 0.18, 0.22], foreL: [-0.48, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.46, hipZ: 0.02, footLZ: 0.38, footRZ: -0.40, toeR: 0.45, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.12, -0.14, 0], spine: [0.34, 0.08, 0], chest: [0.16, 0.06, 0], head: [-0.36, 0.04, 0],
          armR: [-0.34, -0.10, -0.36], foreR: [-0.44, 0, 0], weapon: [0.15, 0, 0],
          armL: [-0.52, 0.22, 0.26], foreL: [-0.56, 0, 0],
        },
      },
    },
  ],
};

export interface MintHeroPoseState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  dist: number;
  curv: number;
  airborne: boolean;
  mode: 'pushoff' | 'sprint' | 'duel_duck' | 'duel_parry' | 'deck_brace' | 'free' | 'slide' | 'chain_surf' | 'vault' | 'leap' | 'plunge' | 'clash' | 'standoff';
  modeU: number;
  weaveSign: number;
  weaveAmt: number;
  clashPush: number;
}

export class MintQteChoreo {
  private heroCtrl = new CineActorController();
  private bossCtrl = new CineActorController();
  private heroWork: CinePose = createZeroPose();
  private bossWork: CinePose = createZeroPose();

  private freeSlashTimer = 0;
  private freeSlashDur = 0.26;
  private freeSlashCombo = 0;
  private chainSlashTimer = 0;
  private hurtTimer = 0;
  private hurtDur = 0.28;

  reset() {
    this.heroCtrl.reset();
    this.bossCtrl.reset();
    this.freeSlashTimer = 0;
    this.freeSlashCombo = 0;
    this.chainSlashTimer = 0;
    this.hurtTimer = 0;
  }

  triggerFreeSlash(heroPos: THREE.Vector3, yaw: number, hitTarget?: THREE.Vector3 | null) {
    this.freeSlashCombo = (this.freeSlashCombo + 1) % 3;
    this.freeSlashTimer = this.freeSlashDur;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = -fz, rz = fx;
    const sign = (this.freeSlashCombo & 1) ? -1 : 1;
    const base = hitTarget ? hitTarget.clone() : heroPos.clone().add(V3(fx * 1.45, 1.05, fz * 1.45));
    slashArc.scaledLine({
      a: base.clone().add(V3(-rx * 1.15 * sign, -0.35 * sign, -rz * 1.15 * sign)),
      b: base.clone().add(V3( rx * 1.15 * sign,  0.42 * sign,  rz * 1.15 * sign)),
      palette: this.freeSlashCombo === 2 ? 'iai' : 'iron',
      cubeSize: 0.22,
      life: 0.24,
      hdrMul: 1.4,
    });
    fxSparks(base, 0xffd24a, 14, 5.4, { life: 0.30 });
    cue(this.freeSlashCombo === 2 ? 'cutHeavy' : 'swingHeavy', 0.92);
    if (hitTarget) {
      cue('bladeRing', 0.95);
      fxFlare(hitTarget.clone().setY(hitTarget.y + 0.2), 0xffd24a, 0.18, 0.11);
      shake(0.20 * TUNE.shake);
    }
  }

  onChainMashStep(step: number, heroPos: THREE.Vector3, aimPos?: THREE.Vector3 | null) {
    this.chainSlashTimer = 0.26;
    const sign = (step & 1) ? 1 : -1;
    const hitPt = aimPos ? aimPos.clone() : heroPos.clone().add(V3(sign * 0.55, 1.12, 1.55));
    slashArc.scaledLine({
      a: hitPt.clone().add(V3(-sign * 1.15, -0.45, -0.55)),
      b: hitPt.clone().add(V3( sign * 1.15,  0.65,  0.55)),
      palette: step >= 3 ? 'iai' : 'iron',
      cubeSize: step >= 3 ? 0.24 : 0.19,
      life: 0.28,
      hdrMul: 1.45,
    });
    fxSparks(hitPt, 0xffc844, step >= 3 ? 22 : 12, 6.2, { life: 0.32 });
    fxChips(hitPt, [0x4c525e, 0xff8c18, 0xffd24a], step >= 3 ? 10 : 6);
    fxFlare(hitPt, 0xffd24a, 0.20, 0.12);
    fxAfterimage(heroPos, 1.68, 0xffb838, { life: 0.20 });
    audio.playSetpiece('ub_sp_mint_lock_hit_', { gain: 0.88, rate: 1.12, pickIdx: step % 2, note: `chain_cleave_${step}` });
    cue(step >= 3 ? 'parry' : 'bladeRing', 0.90);
    shake((step >= 3 ? 0.34 : 0.18) * TUNE.shake);
  }

  onDuelParrySlash(step: number, heroPos: THREE.Vector3, bossPos: THREE.Vector3) {
    this.chainSlashTimer = 0.28;
    const mid = heroPos.clone().lerp(bossPos, 0.52).add(V3(0, 1.24, 0));
    const isCounter = step >= 2;
    slashArc.scaledLine({
      a: mid.clone().add(V3(isCounter ? -0.95 : -0.65, isCounter ? -0.65 : 0.55, 0.45)),
      b: mid.clone().add(V3(isCounter ?  1.05 :  0.75, isCounter ?  0.85 : -0.45, -0.45)),
      palette: isCounter ? 'iai' : 'iron',
      cubeSize: isCounter ? 0.22 : 0.17,
      life: isCounter ? 0.34 : 0.26,
      hdrMul: 1.55,
    });
    fxFlare(mid, isCounter ? 0xffe478 : 0xffb840, 0.20, 0.12);
    fxSparks(mid, isCounter ? 0xfff0a0 : 0xffc844, isCounter ? 24 : 16, isCounter ? 7.2 : 5.8, { life: 0.36 });
    fxAfterimage(heroPos, 1.68, 0xffc844, { life: 0.22 });
    dustBlocks(heroPos.clone().setY(heroPos.y + 0.06), 8);
    cue(isCounter ? 'ultSlash' : 'parry', 0.98);
    cue('bladeRing', 0.95);
    shake((isCounter ? 0.42 : 0.28) * TUNE.shake);
  }

  onClashMashStep(step: number, total: number, heroPos: THREE.Vector3, bossPos: THREE.Vector3) {
    // True close-quarters steel intersection RIGHT between locked katana & war halberd (ZERO stretched horizontal bar across an empty gap!)
    const mid = heroPos.clone().lerp(bossPos, 0.48).setY(1.26);
    const isFinal = step >= total;
    fxSparks(mid, isFinal ? 0xfff4b0 : 0xffc840, isFinal ? 34 : 18, isFinal ? 8.2 : 5.8, { life: isFinal ? 0.42 : 0.28 });
    fxFlare(mid, isFinal ? 0xfff0a0 : 0xffb838, isFinal ? 0.22 : 0.16, 0.12);
    if (isFinal) {
      fxRing(mid, 0xffe478, 2.2, { life: 0.24, width: 0.14, fill: 0.04 });
    }
    dustBlocks(bossPos.clone().setY(0.06), isFinal ? 12 : 5);
    // Localized crisp steel-clash glint tightly around the locked weapon intersection (never covers characters!)
    const sign = (step & 1) ? 1 : -1;
    slashArc.scaledLine({
      a: mid.clone().add(V3(-0.46 * sign, -0.42,  0.22)),
      b: mid.clone().add(V3( 0.52 * sign,  0.54, -0.22)),
      palette: isFinal ? 'iai' : 'iron',
      cubeSize: isFinal ? 0.16 : 0.11,
      life: isFinal ? 0.22 : 0.14,
      hdrMul: isFinal ? 1.40 : 1.25,
    });
    if (step === 1) {
      audio.playSetpiece('ub_sp_mint_blade_clash_', { gain: 0.98, note: 'pit_clash_lock_start' });
    }
    if (isFinal) {
      fxAfterimage(heroPos, 1.82, 0xffe070, { life: 0.34 });
      audio.playSetpiece('ub_sp_slash_giant_', { gain: 0.96, note: 'pit_clash_disarm' });
      cue('guardBreak', 0.98);
      shake(0.56 * TUNE.shake);
    } else {
      cue('parry', 0.96);
      cue('bladeRing', 0.90);
      shake(0.24 * TUNE.shake);
    }
  }

  onQuickResolve(kind: 'jump' | 'dash', hit: boolean, heroPos: THREE.Vector3) {
    if (hit) {
      dustBlocks(heroPos.clone().setY(heroPos.y + 0.06), 7);
      fxSparks(heroPos.clone().setY(heroPos.y + 0.65), kind === 'jump' ? 0xffd268 : 0xff9a28, 10, 4.2, { life: 0.26 });
      fxAfterimage(heroPos, 1.65, kind === 'jump' ? 0xffe070 : 0xffa838, { life: 0.22 });
      cue(kind === 'jump' ? 'jump' : 'dash', 0.92);
      shake(0.16 * TUNE.shake);
    } else {
      this.triggerMissHurt(heroPos);
    }
  }

  triggerMissHurt(heroPos: THREE.Vector3) {
    this.hurtTimer = this.hurtDur;
    fxSparks(heroPos.clone().setY(heroPos.y + 1.0), 0xff7820, 12, 4.5, { life: 0.32 });
    cue('hurt', 0.88);
    shake(0.28 * TUNE.shake);
  }

  stepTimers(dt: number) {
    if (this.freeSlashTimer > 0) this.freeSlashTimer = Math.max(0, this.freeSlashTimer - dt);
    if (this.chainSlashTimer > 0) this.chainSlashTimer = Math.max(0, this.chainSlashTimer - dt);
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
  }

  applyHeroPose(hero: BattleActor, st: MintHeroPoseState, t: number, shiftDur: number, instant = false) {
    if (hero.act) { hero.act.cancel(); hero.act = null; }
    hero.body.scale.set(1, 1, 1);
    hero.off.set(0, 0, 0);
    hero.root.visible = true;
    hero.home.set(st.x, st.y, st.z);
    hero.root.position.set(st.x, st.y, st.z);

    let clipId = 'mint_sprint';
    let blendDur = 0.05;
    let airborne = st.airborne;

    if (st.mode === 'pushoff') {
      clipId = 'mint_pushoff';
      blendDur = 0.08;
      sampleCineTrack(hero, CHASE_PUSHOFF_TRACK, clamp01(st.modeU), this.heroWork);
    } else if (st.mode === 'duel_duck') {
      clipId = 'mint_duel_duck';
      blendDur = 0.05;
      sampleCineTrack(hero, MINT_DUEL_DUCK_TRACK, clamp01(st.modeU), this.heroWork);
    } else if (st.mode === 'duel_parry') {
      clipId = 'mint_duel_parry';
      blendDur = 0.05;
      sampleCineTrack(hero, MINT_DUEL_PARRY_TRACK, clamp01(st.modeU), this.heroWork);
      if (this.chainSlashTimer > 0) {
        overlayRunningSlash(this.heroWork, 1.0 - this.chainSlashTimer / 0.28);
      }
    } else if (st.mode === 'deck_brace') {
      clipId = 'mint_deck_brace';
      blendDur = 0.06;
      sampleCineTrack(hero, MINT_DECK_BRACE_TRACK, (t * 1.4) % 1.0, this.heroWork);
      if (this.chainSlashTimer > 0) {
        overlayRunningSlash(this.heroWork, 1.0 - this.chainSlashTimer / 0.26);
      }
    } else if (st.mode === 'plunge') {
      clipId = 'mint_plunge';
      blendDur = 0.05;
      sampleCineTrack(hero, MINT_PLUNGE_BREAKFALL_TRACK, clamp01(st.modeU), this.heroWork);
    } else if (st.mode === 'slide') {
      clipId = 'mint_slide';
      blendDur = 0.04;
      sampleCineTrack(hero, MINT_DEEP_SLIDE_TRACK, clamp01(st.modeU), this.heroWork);
    } else if (st.mode === 'chain_surf') {
      clipId = 'mint_chain_surf';
      blendDur = 0.05;
      sampleCineTrack(hero, MINT_CHAIN_SURF_TRACK, (t * 2.2) % 1.0, this.heroWork);
      if (this.chainSlashTimer > 0) {
        overlayRunningSlash(this.heroWork, 1.0 - this.chainSlashTimer / 0.24);
      }
    } else if (st.mode === 'vault') {
      clipId = 'mint_vault';
      blendDur = 0.04;
      sampleCineTrack(hero, CHASE_VAULT_TRACK, clamp01(st.modeU), this.heroWork);
    } else if (st.mode === 'leap') {
      clipId = 'mint_leap';
      blendDur = 0.05;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01(st.modeU), this.heroWork);
    } else if (st.mode === 'clash') {
      clipId = 'mint_clash';
      blendDur = 0.04;
      sampleCineTrack(hero, MINT_CLASH_LOCK_TRACK, clamp01(st.clashPush), this.heroWork);
    } else if (st.mode === 'standoff') {
      clipId = 'mint_standoff';
      blendDur = 0.07;
      sampleCineTrack(hero, MINT_STANDOFF_TRACK, clamp01(st.modeU), this.heroWork);
    } else if (st.mode === 'free') {
      if (st.speed > 0.65) {
        clipId = 'mint_free_run';
        blendDur = 0.04;
        sampleZeroSlipSprint(hero, st.dist, st.speed, { strideM: 2.15, duty: 0.34, curv: st.curv }, this.heroWork);
      } else {
        clipId = 'mint_free_idle';
        blendDur = 0.07;
        sampleCineTrack(hero, MINT_FREE_IDLE_TRACK, 0, this.heroWork);
      }
      if (this.freeSlashTimer > 0) {
        overlayRunningSlash(this.heroWork, 1.0 - this.freeSlashTimer / this.freeSlashDur);
      }
    } else {
      // Zero-slip 3D sprint!
      clipId = 'mint_sprint';
      blendDur = 0.03;
      const hurtK = this.hurtTimer > 0 ? Math.sin(clamp01(1.0 - this.hurtTimer / this.hurtDur) * Math.PI) : 0;
      sampleZeroSlipSprint(hero, st.dist, st.speed, {
        strideM: 2.25,
        duty: 0.31,
        curv: st.curv,
        weaveSign: st.weaveSign,
        weaveAmt: st.weaveAmt,
        hipDropExtra: hurtK * 0.05,
      }, this.heroWork);
    }

    if (this.hurtTimer > 0 && st.mode !== 'slide') {
      overlayRunningHurt(this.heroWork, 1.0 - this.hurtTimer / this.hurtDur);
    }

    this.heroWork.yaw = st.yaw;
    applyBreathOverlay(this.heroWork, t, {
      amp: st.mode === 'standoff' ? 1.2 : 0.65,
      bladeTremor: st.mode === 'standoff' ? 0.025 : 0,
      sway: st.mode === 'standoff' ? 0.22 : 0,
    });

    const exitStart = shiftDur - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
    const vx = Math.sin(st.yaw) * st.speed;
    const vz = Math.cos(st.yaw) * st.speed;
    const isPlunging = st.mode === 'plunge' || st.mode === 'deck_brace';
    this.heroCtrl.apply(hero, clipId, this.heroWork, t, {
      blendDur,
      exitWeight,
      instant,
      clothEnv: {
        wind: V3(-vx * 1.15 - 1.6, isPlunging ? 8.5 : (0.45 + Math.min(0.6, st.speed * 0.06)), -vz * 1.15 + 0.8),
        updraft: isPlunging ? 9.5 : (airborne ? 2.4 : (st.mode === 'clash' ? 3.8 : 1.6)),
        airborne,
        gustAmp: isPlunging ? 3.6 : (1.3 + st.speed * 0.12),
      },
    });
  }

  applyBossPose(
    boss: BattleActor,
    pos: { x: number; y: number; z: number; yaw: number; mode: 'smash' | 'pursuit' | 'deck_anchor' | 'plunge' | 'clash' | 'kneel_disarmed' | 'standoff'; u: number; airborne: boolean },
    t: number,
    shiftDur: number,
    instant = false,
  ) {
    if (boss.act) { boss.act.cancel(); boss.act = null; }
    boss.body.scale.set(1, 1, 1);
    boss.off.set(0, 0, 0);
    boss.root.visible = true;
    boss.home.set(pos.x, pos.y, pos.z);
    boss.root.position.set(pos.x, pos.y, pos.z);

    let clipId = 'boss_pursuit';
    let blendDur = 0.07;
    if (pos.mode === 'smash') {
      clipId = 'boss_smash';
      sampleCineTrack(boss, YANHU_SMASH_TRACK, clamp01(pos.u), this.bossWork);
    } else if (pos.mode === 'deck_anchor') {
      clipId = 'boss_deck_anchor';
      blendDur = 0.06;
      sampleCineTrack(boss, YANHU_DECK_ANCHOR_TRACK, (t * 1.3) % 1.0, this.bossWork);
    } else if (pos.mode === 'plunge') {
      clipId = 'boss_plunge';
      blendDur = 0.05;
      sampleCineTrack(boss, YANHU_PLUNGE_TRACK, clamp01(pos.u), this.bossWork);
    } else if (pos.mode === 'clash') {
      clipId = 'boss_clash';
      blendDur = 0.05;
      sampleCineTrack(boss, YANHU_CLASH_PRESS_TRACK, clamp01(pos.u), this.bossWork);
    } else if (pos.mode === 'kneel_disarmed') {
      clipId = 'boss_kneel_disarmed';
      blendDur = 0.07;
      sampleCineTrack(boss, YANHU_KNEEL_DISARMED_TRACK, clamp01(pos.u), this.bossWork);
    } else if (pos.mode === 'standoff') {
      clipId = 'boss_standoff';
      blendDur = 0.08;
      sampleCineTrack(boss, YANHU_STANDOFF_TRACK, 0, this.bossWork);
    } else {
      clipId = 'boss_pursuit';
      sampleCineTrack(boss, YANHU_PURSUIT_TRACK, pos.u % 1.0, this.bossWork);
    }
    this.bossWork.yaw = pos.yaw;
    applyBreathOverlay(this.bossWork, t + 0.8, { amp: pos.mode === 'standoff' ? 1.8 : 0.85, sway: pos.mode === 'standoff' ? 0.18 : 0 });

    const exitStart = shiftDur - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
    this.bossCtrl.apply(boss, clipId, this.bossWork, t, {
      blendDur,
      exitWeight,
      instant,
      clothEnv: { wind: V3(1.8, 0.6, -1.6), updraft: pos.airborne ? 2.6 : 1.6, airborne: pos.airborne, gustAmp: 1.2 },
    });
  }
}
