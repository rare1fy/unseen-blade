// White Gate Tower 4-Beat QTE Choreography ("下邳白门楼四拍：奔浪冲刺 / 踏冰跃涧 / 拨针破阵 / 蓄力劈浪")
// Uses CineActing (CineActorController, CineTrack, 2-bone Foot IK, world-space CineClothSim, living breath)
// for BOTH Liu Bai and Feng Han (strictly keeping Feng Han's boots inside his long robe!).
// Pure WebGL1 voxel projectiles (1 draw call for Omen dam-needles + Beat-3 7-needle fan volley).
import * as THREE from 'three';
import { V3 } from '../engine/world';
import type { BattleActor } from '../bestiary/battle';
import { slashArc } from './slashArc';
import { VoxelBoxBatch, type IceCrackAndShardSystem, type WaterSplashSystem } from './elementFx';
import { fxChips, fxFlare, fxRing, fxSparks } from '../fx/fx';
import { fxAfterimage, fxGather } from '../fx/skillFx';
import { dustBlocks } from '../kyoto/ninja_fx';
import { cue } from '../../audio/cues';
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
  CHASE_SKID_TURN_TRACK,
  CHASE_SLIDE_TRACK,
  CHASE_VAULT_TRACK,
  CHASE_PARAPET_LEAP_TRACK,
  CHASE_FLOE_STEP_TRACK,
  CHASE_ROLL_SPRINT_TRACK,
  type CinePose,
  type CineTrack,
} from './cineActing';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const ICE_SHARD_COLS = [0x6cd8f8, 0xb8eeff, 0xf2fdff, 0x3b86a8];

// ================================================================== Liu Bai CineActing Tracks (Kinematic Wave Stagger + Foot IK)

const HERO_OMEN_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.03, head: -0.02, armL: 0.04, armR: 0.05, foreL: 0.07, foreR: 0.08 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.14, footLZ: 0.22, footRZ: -0.22, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.06, 0.18, 0], spine: [0.10, 0.20, 0], chest: [0.08, 0.24, 0], head: [-0.06, 0.55, 0],
          armL: [0.18, 0.10, 0.24], foreL: [-0.52, 0, 0],
          armR: [0.22, -0.18, -0.22], foreR: [-0.40, 0, 0],
        },
        bladeAim: [-0.35, -0.30, 0.15],
      },
    },
    {
      t: 0.65,
      pose: {
        ground: { hipDrop: 0.22, hipZ: 0.06, footLZ: 0.28, footRZ: -0.26, toeR: 0.22 },
        rot: {
          hips: [0.14, 0.12, 0], spine: [0.20, 0.10, 0], chest: [0.16, 0.12, 0], head: [-0.10, 0.42, 0],
          armL: [0.32, 0.14, 0.28], foreL: [-0.72, 0, 0],
          armR: [0.42, -0.22, -0.26], foreR: [-0.55, 0, 0],
        },
        bladeAim: [-0.52, -0.45, 0.18],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.10, footLZ: 0.34, footRZ: -0.32, toeR: 0.38 },
        rot: {
          hips: [0.22, -0.08, 0], spine: [0.26, -0.06, 0], chest: [0.22, -0.05, 0], head: [-0.14, 0.05, 0],
          armL: [0.58, 0.18, 0.26], foreL: [-1.05, 0, 0],
          armR: [0.75, -0.24, -0.28], foreR: [-0.45, 0, 0],
        },
        bladeAim: [-0.75, -0.35, 0.10],
      },
    },
  ],
};

// Cyclic fast low wet-brick sprint (u in 0..1 = 2 full strides, head slightly glancing over shoulder periodically)
const HERO_SPRINT_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.025, head: 0.04, armL: 0.04, armR: 0.04, foreL: 0.065, foreR: 0.065 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.08, footLZ: 0.42, footRZ: -0.36, liftL: 0.04, liftR: 0.14, toeR: 0.42 },
        rot: {
          hips: [0.18, -0.18, 0.04], spine: [0.24, 0.14, -0.03], chest: [0.20, 0.16, -0.04], head: [-0.18, -0.06, 0],
          armL: [-0.45, 0.12, 0.24], foreL: [-1.10, 0, 0],
          armR: [0.82, -0.18, -0.26], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.85, -0.22, 0.12],
      },
    },
    {
      t: 0.25,
      pose: {
        ground: { hipDrop: 0.19, hipZ: 0.10, footLZ: 0.06, footRZ: 0.08, liftL: 0.0, liftR: 0.26, toeL: 0.12 },
        rot: {
          hips: [0.16, 0.0, 0.0], spine: [0.22, 0.0, 0], chest: [0.18, 0.0, 0], head: [-0.15, 0.02, 0],
          armL: [0.15, 0.10, 0.22], foreL: [-0.95, 0, 0],
          armR: [0.68, -0.18, -0.24], foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.78, -0.28, 0.10],
      },
    },
    {
      t: 0.50,
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.08, footLZ: -0.36, footRZ: 0.42, liftL: 0.14, liftR: 0.04, toeL: 0.42 },
        rot: {
          hips: [0.18, 0.18, -0.04], spine: [0.24, -0.14, 0.03], chest: [0.20, -0.16, 0.04], head: [-0.18, 0.10, 0],
          armL: [0.68, 0.14, 0.26], foreL: [-1.18, 0, 0],
          armR: [0.58, -0.22, -0.26], foreR: [-0.48, 0, 0],
        },
        bladeAim: [-0.72, -0.34, 0.14],
      },
    },
    {
      t: 0.75,
      pose: {
        ground: { hipDrop: 0.19, hipZ: 0.10, footLZ: 0.08, footRZ: 0.06, liftL: 0.26, liftR: 0.0, toeR: 0.12 },
        rot: {
          hips: [0.16, 0.0, 0.0], spine: [0.22, 0.0, 0], chest: [0.18, 0.0, 0], head: [-0.15, 0.0, 0],
          armL: [0.12, 0.10, 0.22], foreL: [-0.95, 0, 0],
          armR: [0.74, -0.18, -0.24], foreR: [-0.40, 0, 0],
        },
        bladeAim: [-0.80, -0.26, 0.10],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.08, footLZ: 0.42, footRZ: -0.36, liftL: 0.04, liftR: 0.14, toeR: 0.42 },
        rot: {
          hips: [0.18, -0.18, 0.04], spine: [0.24, 0.14, -0.03], chest: [0.20, 0.16, -0.04], head: [-0.18, -0.06, 0],
          armL: [-0.45, 0.12, 0.24], foreL: [-1.10, 0, 0],
          armR: [0.82, -0.18, -0.26], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.85, -0.22, 0.12],
      },
    },
  ],
};

// Beat 1: Low ground-skimming explosive dash across wet bricks -> front-foot brake (ribbons whip forward!)
const HERO_DASH_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: 0.04, armL: 0.035, armR: 0.035, foreL: 0.06, foreR: 0.06 },
  keys: [
    {
      t: 0.0, // Anticipation: deep low sprinter coil
      pose: {
        ground: { hipDrop: 0.34, hipZ: 0.10, footLZ: 0.38, footRZ: -0.38, toeR: 0.45 },
        rot: {
          hips: [0.26, -0.22, 0], spine: [0.34, 0.10, 0], chest: [0.28, 0.12, 0], head: [-0.26, 0.06, 0],
          armL: [0.52, 0.20, 0.32], foreL: [-1.20, 0, 0],
          armR: [0.92, -0.22, -0.30], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.92, -0.24, 0.08],
      },
    },
    {
      t: 0.28, // Peak explosive dash extension: torso streamlined near horizontal, trailing leg driven back
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.18, footLZ: 0.48, footRZ: -0.52, liftR: 0.18, toeR: 0.55 },
        rot: {
          hips: [0.36, -0.28, 0.06], spine: [0.44, 0.22, -0.04], chest: [0.36, 0.26, -0.04], head: [-0.38, -0.04, 0],
          armL: [-0.62, 0.22, 0.36], foreL: [-0.88, 0, 0],
          armR: [1.18, -0.28, -0.34], foreR: [-0.22, 0, 0],
        },
        bladeAim: [-1.08, -0.15, 0.04],
      },
    },
    {
      t: 0.72, // Sustained rush surge
      pose: {
        ground: { hipDrop: 0.34, hipZ: 0.14, footLZ: -0.38, footRZ: 0.48, liftL: 0.16, toeL: 0.48 },
        rot: {
          hips: [0.32, 0.22, -0.05], spine: [0.38, -0.16, 0.04], chest: [0.32, -0.18, 0.04], head: [-0.32, 0.04, 0],
          armL: [0.76, 0.16, 0.30], foreL: [-1.10, 0, 0],
          armR: [0.98, -0.24, -0.30], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.98, -0.24, 0.08],
      },
    },
    {
      t: 1.0, // Front-foot brake & transition to channel edge approach
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.06, footLZ: 0.36, footRZ: -0.30, toeR: 0.24 },
        rot: {
          hips: [0.20, -0.10, 0], spine: [0.24, 0.08, 0], chest: [0.18, 0.08, 0], head: [-0.18, 0, 0],
          armL: [0.18, 0.12, 0.24], foreL: [-0.92, 0, 0],
          armR: [0.68, -0.18, -0.26], foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.78, -0.28, 0.10],
      },
    },
  ],
};

// Beat 2: Crouch gather -> explosive launch -> continuous mid-air evolution -> deep landing compression absorbing Floe #2 dip -> spring off!
const HERO_JUMP_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.025, head: 0.04, armL: 0.04, armR: 0.045, foreL: 0.07, foreR: 0.075 },
  keys: [
    {
      t: 0.0, // Deep crouch gather at East Channel lip
      pose: {
        ground: { hipDrop: 0.36, hipZ: 0.08, footLZ: 0.26, footRZ: -0.26, toeR: 0.32 },
        rot: {
          hips: [0.28, 0, 0], spine: [0.32, 0, 0], chest: [0.26, 0, 0], head: [-0.24, 0, 0],
          armL: [0.74, 0.12, 0.28], foreL: [-0.75, 0, 0],
          armR: [0.86, -0.18, -0.28], foreR: [-0.45, 0, 0],
        },
        bladeAim: [-0.88, -0.24, 0.10],
      },
    },
    {
      t: 0.18, // Upward drive: lead knee lifts sharply, trailing leg pushes off
      pose: {
        bodyRot: [-0.08, 0, 0],
        hipOff: [0, -0.04, 0.04],
        rot: {
          hips: [-0.06, -0.16, 0], spine: [0.06, 0.12, 0], chest: [0.08, 0.14, 0], head: [-0.04, 0, 0],
          legL: [-0.95, 0, 0.08], shinL: [1.28, 0, 0], footL: [0.35, 0, 0],
          legR: [0.46, 0, -0.06], shinR: [0.28, 0, 0], footR: [0.55, 0, 0],
          armL: [-0.88, 0.18, 0.36], foreL: [-0.78, 0, 0],
          armR: [0.62, -0.26, -0.34], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.62, -0.35, 0.15],
      },
    },
    {
      t: 0.44, // Mid-air apex tuck over rushing water (continuous evolution, NEVER frozen!)
      pose: {
        bodyRot: [0.16, 0, 0.05],
        hipOff: [0, 0.04, 0.02],
        rot: {
          hips: [0.12, 0.14, -0.04], spine: [0.20, -0.10, 0.04], chest: [0.16, -0.12, 0.04], head: [-0.18, 0.06, 0],
          legL: [-1.18, 0, 0.14], shinL: [1.65, 0, 0], footL: [0.42, 0, 0],
          legR: [-0.52, 0, -0.10], shinR: [1.25, 0, 0], footR: [0.38, 0, 0],
          armL: [-0.35, 0.24, 0.56], foreL: [-0.92, 0, 0],
          armR: [0.85, -0.30, -0.44], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.78, -0.42, 0.22],
      },
    },
    {
      t: 0.62, // Reaching down for Floe #2 landing
      pose: {
        bodyRot: [0.06, 0, 0],
        hipOff: [0, -0.02, 0.02],
        rot: {
          hips: [0.10, 0.04, 0], spine: [0.14, 0, 0], chest: [0.12, 0, 0], head: [-0.12, 0, 0],
          legL: [-0.42, 0, 0.08], shinL: [0.48, 0, 0], footL: [-0.14, 0, 0],
          legR: [-0.18, 0, -0.08], shinR: [0.42, 0, 0], footR: [0.08, 0, 0],
          armL: [0.22, 0.16, 0.44], foreL: [-0.75, 0, 0],
          armR: [0.58, -0.22, -0.38], foreR: [-0.40, 0, 0],
        },
        bladeAim: [-0.65, -0.32, 0.12],
      },
    },
    {
      t: 0.74, // Deep landing compression absorbing Floe #2 buoyant dip!
      pose: {
        ground: { hipDrop: 0.40, hipZ: 0.06, footLZ: 0.28, footRZ: -0.24, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.26, -0.08, 0], spine: [0.32, 0.06, 0], chest: [0.28, 0.06, 0], head: [-0.24, 0, 0],
          armL: [0.58, 0.22, 0.48], foreL: [-0.88, 0, 0],
          armR: [0.84, -0.28, -0.40], foreR: [-0.46, 0, 0],
        },
        bladeAim: [-0.86, -0.35, 0.16],
      },
    },
    {
      t: 0.88, // Spring off Floe #2 onto Central Drum Dais!
      pose: {
        bodyRot: [0.10, 0, 0],
        hipOff: [0, 0.0, 0.04],
        rot: {
          hips: [0.06, -0.14, 0], spine: [0.16, 0.10, 0], chest: [0.14, 0.12, 0], head: [-0.14, 0, 0],
          legL: [-0.76, 0, 0.10], shinL: [0.95, 0, 0], footL: [0.24, 0, 0],
          legR: [0.38, 0, -0.08], shinR: [0.36, 0, 0], footR: [0.44, 0, 0],
          armL: [-0.48, 0.16, 0.34], foreL: [-0.88, 0, 0],
          armR: [0.76, -0.22, -0.30], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.78, -0.28, 0.10],
      },
    },
    {
      t: 1.0, // Clean landing into sprint on Central Drum Dais
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.08, footLZ: 0.36, footRZ: -0.32, toeR: 0.28 },
        rot: {
          hips: [0.18, -0.14, 0], spine: [0.22, 0.10, 0], chest: [0.18, 0.12, 0], head: [-0.16, 0, 0],
          armL: [-0.25, 0.12, 0.24], foreL: [-1.02, 0, 0],
          armR: [0.76, -0.20, -0.26], foreR: [-0.38, 0, 0],
        },
        bladeAim: [-0.80, -0.26, 0.12],
      },
    },
  ],
};

// Beat 3: Head turns to incoming ice-needle fan -> hip/torso coil -> wide horizontal blade sweep shattering all 7 needles!
const HERO_SWEEP_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.025, head: -0.03, armL: 0.04, armR: 0.045, foreL: 0.065, foreR: 0.075 },
  keys: [
    {
      t: 0.0, // Eyes lock on incoming needles, hips & blade coil back to left-rear
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.04, footLZ: 0.34, footRZ: -0.32, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.16, 0.42, 0], spine: [0.18, 0.38, 0], chest: [0.14, 0.46, 0], head: [-0.10, -0.35, 0],
          armL: [-0.42, 0.48, 0.42], foreL: [-0.95, 0, 0],
          armR: [-0.48, 0.72, -0.28], foreR: [-0.82, 0, 0],
        },
        bladeAim: [0.12, 1.35, -0.25],
      },
    },
    {
      t: 0.24, // Mid-sweep impact: blade cuts horizontally right through the needle fan!
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.12, footLZ: 0.44, footRZ: -0.38, toeR: 0.36 },
        rot: {
          hips: [0.16, -0.32, 0], spine: [0.18, -0.36, 0], chest: [0.14, -0.44, 0], head: [-0.08, 0.16, 0],
          armL: [0.46, -0.28, 0.56], foreL: [-0.65, 0, 0],
          armR: [-0.72, -0.58, -0.52], foreR: [-0.28, 0, 0],
        },
        bladeAim: [0.06, -0.78, 0.18],
      },
    },
    {
      t: 0.54, // Wide follow-through extension (blade fully across right flank)
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.10, footLZ: 0.38, footRZ: -0.36, toeR: 0.30 },
        rot: {
          hips: [0.14, -0.54, 0], spine: [0.16, -0.46, 0], chest: [0.12, -0.52, 0], head: [-0.08, 0.34, 0],
          armL: [0.58, -0.32, 0.48], foreL: [-0.72, 0, 0],
          armR: [-0.36, -0.96, -0.48], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-0.14, -1.55, 0.28],
      },
    },
    {
      t: 1.0, // Recover into grounded stride toward Drum Dais plant
      pose: {
        ground: { hipDrop: 0.22, hipZ: 0.04, footLZ: 0.28, footRZ: -0.26 },
        rot: {
          hips: [0.12, -0.10, 0], spine: [0.14, -0.08, 0], chest: [0.10, -0.06, 0], head: [-0.06, 0.05, 0],
          armL: [0.16, 0.12, 0.22], foreL: [-0.72, 0, 0],
          armR: [0.35, -0.22, -0.22], foreR: [-0.45, 0, 0],
        },
        bladeAim: [-0.52, -0.42, 0.12],
      },
    },
  ],
};

// Beat 4 Prep: Plant feet facing East -> deep 藏锋 iaijutsu low crouch gathering qi on blade!
const HERO_CHARGE_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.03, head: 0.01, armL: 0.05, armR: 0.05, foreL: 0.08, foreR: 0.08 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.22, footLZ: 0.30, footRZ: -0.28, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.14, 0.25, 0], spine: [0.16, 0.18, 0], chest: [0.14, 0.20, 0], head: [-0.10, -0.18, 0],
          armL: [-0.18, 0.36, 0.24], foreL: [-0.88, 0, 0],
          armR: [0.12, 0.45, -0.18], foreR: [-0.78, 0, 0],
        },
        bladeAim: [-0.30, 1.15, -0.18],
      },
    },
    {
      t: 0.55, // Deep coil 藏锋 low crouch
      pose: {
        ground: { hipDrop: 0.36, hipZ: -0.04, footLZ: 0.42, footRZ: -0.38, splayL: 0.16, splayR: -0.14, toeR: 0.22 },
        rot: {
          hips: [0.24, 0.48, 0], spine: [0.28, 0.34, 0], chest: [0.22, 0.38, 0], head: [-0.24, -0.46, 0],
          armL: [-0.32, 0.58, 0.18], foreL: [-1.18, 0, 0],
          armR: [-0.18, 0.88, -0.14], foreR: [-1.12, 0, 0],
        },
        bladeAim: [-0.22, 1.65, -0.22],
      },
    },
    {
      t: 1.0, // Maximum tension just before Beat 4 release!
      pose: {
        ground: { hipDrop: 0.40, hipZ: -0.06, footLZ: 0.46, footRZ: -0.42, splayL: 0.18, splayR: -0.16, toeR: 0.28 },
        rot: {
          hips: [0.28, 0.56, 0], spine: [0.32, 0.40, 0], chest: [0.26, 0.44, 0], head: [-0.28, -0.54, 0],
          armL: [-0.38, 0.64, 0.16], foreL: [-1.26, 0, 0],
          armR: [-0.22, 0.96, -0.12], foreR: [-1.22, 0, 0],
        },
        bladeAim: [-0.18, 1.78, -0.26],
      },
    },
  ],
};

// Beat 4 Release: Explosive wave-parting iaijutsu draw-slash -> decisive low guard hold in Freeze Frame!
const HERO_SPLIT_IAI_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: 0.03, armL: 0.035, armR: 0.04, foreL: 0.055, foreR: 0.065 },
  keys: [
    {
      t: 0.0, // Coiled launch
      pose: {
        ground: { hipDrop: 0.40, hipZ: -0.04, footLZ: 0.46, footRZ: -0.42, splayL: 0.18, splayR: -0.16, toeR: 0.30 },
        rot: {
          hips: [0.26, 0.56, 0], spine: [0.30, 0.40, 0], chest: [0.24, 0.44, 0], head: [-0.24, -0.52, 0],
          armL: [-0.34, 0.60, 0.18], foreL: [-1.20, 0, 0],
          armR: [-0.20, 0.92, -0.14], foreR: [-1.18, 0, 0],
        },
        bladeAim: [-0.15, 1.72, -0.22],
      },
    },
    {
      t: 0.16, // Explosive horizontal cleavage right down the wave wall!
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.16, footLZ: 0.52, footRZ: -0.44, splayL: 0.14, splayR: -0.14, toeR: 0.42 },
        rot: {
          hips: [0.20, -0.42, 0], spine: [0.22, -0.46, 0], chest: [0.18, -0.56, 0], head: [-0.14, 0.28, 0],
          armL: [0.56, -0.34, 0.62], foreL: [-0.62, 0, 0],
          armR: [-0.82, -0.84, -0.54], foreR: [-0.18, 0, 0],
        },
        bladeAim: [0.02, -1.18, 0.18],
      },
    },
    {
      t: 0.42, // Full follow-through whip (blade swept wide behind right hip, water split wide open!)
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.10, footLZ: 0.46, footRZ: -0.40, splayL: 0.14, splayR: -0.14, toeR: 0.24 },
        rot: {
          hips: [0.16, -0.58, 0], spine: [0.16, -0.50, 0], chest: [0.12, -0.54, 0], head: [-0.10, 0.42, 0],
          armL: [0.42, -0.22, 0.44], foreL: [-0.74, 0, 0],
          armR: [0.28, -1.12, -0.42], foreR: [-0.22, 0, 0],
        },
        bladeAim: [-0.24, -1.72, 0.24],
      },
    },
    {
      t: 1.0, // Settled iconic standoff guard in Freeze Frame facing Feng Han across the wet stone!
      pose: {
        ground: { hipDrop: 0.18, hipZ: 0.02, footLZ: 0.34, footRZ: -0.32, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.10, -0.22, 0], spine: [0.10, -0.14, 0], chest: [0.08, -0.16, 0], head: [-0.04, 0.22, 0],
          armL: [0.18, 0.18, 0.26], foreL: [-0.78, 0, 0],
          armR: [0.28, -0.34, -0.24], foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.44, -0.52, 0.12],
      },
    },
  ],
};

// Brief hurt/stumble track on QTE miss (keeps chase moving without stopping)
const HERO_HURT_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: 0.04, armL: 0.03, armR: 0.03, foreL: 0.05, foreR: 0.05 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.24, hipZ: -0.06, footLZ: 0.22, footRZ: -0.28 },
        rot: {
          hips: [-0.14, 0.18, -0.08], spine: [-0.24, 0.16, -0.06], chest: [-0.22, 0.14, -0.06], head: [-0.22, -0.12, 0],
          armL: [-0.52, 0.24, 0.58], foreL: [-0.65, 0, 0],
          armR: [-0.36, -0.22, -0.54], foreR: [-0.52, 0, 0],
        },
        bladeAim: [0.35, -0.20, 0.30],
      },
    },
    {
      t: 0.55,
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.0, footLZ: 0.28, footRZ: -0.30 },
        rot: {
          hips: [0.12, 0.08, 0], spine: [0.16, 0.06, 0], chest: [0.14, 0.04, 0], head: [-0.12, 0, 0],
          armL: [0.12, 0.14, 0.34], foreL: [-0.88, 0, 0],
          armR: [0.38, -0.18, -0.32], foreR: [-0.46, 0, 0],
        },
        bladeAim: [-0.45, -0.30, 0.12],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.06, footLZ: 0.34, footRZ: -0.28 },
        rot: {
          hips: [0.16, -0.08, 0], spine: [0.20, 0.04, 0], chest: [0.16, 0.04, 0], head: [-0.14, 0, 0],
          armL: [0.05, 0.12, 0.24], foreL: [-0.95, 0, 0],
          armR: [0.64, -0.18, -0.26], foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.72, -0.28, 0.12],
      },
    },
  ],
};

// ================================================================== Feng Han CineActing Tracks (STRICT Robe-Safe Leg Bounds: footLZ/RZ <= 0.16, hipDrop <= 0.12!)

const BOSS_FLICK_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.03, head: 0.01, armL: 0.04, armR: 0.045, foreL: 0.07, foreR: 0.08 },
  keys: [
    {
      t: 0.0, // Poised assassin stance on NE rampart eyeing the ice dam
      pose: {
        ground: { hipDrop: 0.06, footLZ: 0.12, footRZ: -0.12 },
        rot: {
          hips: [0.04, -0.18, 0], spine: [0.06, -0.14, 0], chest: [0.04, -0.16, 0], head: [-0.04, 0.18, 0],
          armL: [0.28, 0.16, 0.18], foreL: [-0.72, 0, 0],
          armR: [-0.36, 0.42, -0.18], foreR: [-1.10, 0, 0],
        },
      },
    },
    {
      t: 0.45, // Crisp right-wrist flick sending 3 silver needles straight into NE Ice-Dam!
      pose: {
        ground: { hipDrop: 0.08, footLZ: 0.14, footRZ: -0.14 },
        rot: {
          hips: [0.06, 0.22, 0], spine: [0.08, 0.26, 0], chest: [0.06, 0.30, 0], head: [-0.04, -0.16, 0],
          armL: [0.36, 0.12, 0.22], foreL: [-0.62, 0, 0],
          armR: [-1.22, -0.26, -0.24], foreR: [-0.14, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Cold aristocratic composure as cracks spread across dam
      pose: {
        ground: { hipDrop: 0.06, footLZ: 0.12, footRZ: -0.12 },
        rot: {
          hips: [0.04, 0.06, 0], spine: [0.04, 0.06, 0], chest: [0.04, 0.08, 0], head: [0, -0.06, 0],
          armL: [0.26, 0.14, 0.18], foreL: [-0.68, 0, 0],
          armR: [-0.52, -0.14, -0.20], foreR: [-0.38, 0, 0],
        },
      },
    },
  ],
};

const BOSS_FAN_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.025, head: 0.01, armL: 0.04, armR: 0.04, foreL: 0.065, foreR: 0.075 },
  keys: [
    {
      t: 0.0, // Standing high on White Gate Tower Podium drawing needle fan across chest
      pose: {
        ground: { hipDrop: 0.07, footLZ: 0.12, footRZ: -0.12 },
        rot: {
          hips: [0.04, 0.32, 0], spine: [0.06, 0.34, 0], chest: [0.04, 0.38, 0], head: [0.06, -0.34, 0],
          armL: [0.34, 0.20, 0.24], foreL: [-0.74, 0, 0],
          armR: [-0.78, 0.68, -0.22], foreR: [-1.05, 0, 0],
        },
      },
    },
    {
      t: 0.58, // Wide sweeping sleeve fling launching 7 cyan-silver ice needles toward Beat 3!
      pose: {
        ground: { hipDrop: 0.09, footLZ: 0.15, footRZ: -0.15 },
        rot: {
          hips: [0.08, -0.34, 0], spine: [0.10, -0.38, 0], chest: [0.08, -0.42, 0], head: [0.04, 0.30, 0],
          armL: [0.42, -0.18, 0.34], foreL: [-0.52, 0, 0],
          armR: [-1.18, -0.74, -0.44], foreR: [-0.12, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Follow-through watching Liu Bai from podium
      pose: {
        ground: { hipDrop: 0.07, footLZ: 0.12, footRZ: -0.12 },
        rot: {
          hips: [0.05, -0.18, 0], spine: [0.06, -0.18, 0], chest: [0.05, -0.20, 0], head: [0.04, 0.18, 0],
          armL: [0.28, 0.10, 0.24], foreL: [-0.66, 0, 0],
          armR: [-0.62, -0.48, -0.32], foreR: [-0.32, 0, 0],
        },
      },
    },
  ],
};

// Robe-safe parallel sprint-glide & needle-throw track for Feng Han (strictly footLZ/RZ <= 0.16, hipDrop <= 0.10!)
const BOSS_CHASE_FLING_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.025, head: 0.015, armL: 0.038, armR: 0.040, foreL: 0.062, foreR: 0.068 },
  keys: [
    {
      t: 0.0, // Swift gliding stride along podium, right sleeve drawing silver needles
      pose: {
        ground: { hipDrop: 0.08, footLZ: 0.15, footRZ: -0.14 },
        rot: {
          hips: [0.08, 0.22, 0], spine: [0.14, 0.24, 0], chest: [0.12, 0.28, 0], head: [-0.08, -0.26, 0],
          armL: [0.42, 0.18, 0.22], foreL: [-0.72, 0, 0],
          armR: [-0.58, 0.58, -0.22], foreR: [-1.06, 0, 0],
        },
      },
    },
    {
      t: 0.45, // Whipping right sleeve outward flinging needles onto Liu Bai's track!
      pose: {
        ground: { hipDrop: 0.10, footLZ: -0.14, footRZ: 0.15 },
        rot: {
          hips: [0.10, -0.28, 0], spine: [0.16, -0.32, 0], chest: [0.14, -0.36, 0], head: [-0.08, 0.22, 0],
          armL: [0.54, -0.16, 0.30], foreL: [-0.58, 0, 0],
          armR: [-1.24, -0.52, -0.38], foreR: [-0.12, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Seamless loop back into swift parallel pursuit
      pose: {
        ground: { hipDrop: 0.08, footLZ: 0.15, footRZ: -0.14 },
        rot: {
          hips: [0.08, 0.22, 0], spine: [0.14, 0.24, 0], chest: [0.12, 0.28, 0], head: [-0.08, -0.26, 0],
          armL: [0.42, 0.18, 0.22], foreL: [-0.72, 0, 0],
          armR: [-0.58, 0.58, -0.22], foreR: [-1.06, 0, 0],
        },
      },
    },
  ],
};

// Feng Han riding the oncoming flood crest blade-first toward Liu Bai (feet stay tucked neatly inside long robe!)
const BOSS_LUNGE_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.025, head: 0.03, armL: 0.035, armR: 0.035, foreL: 0.06, foreR: 0.06 },
  keys: [
    {
      t: 0.0,
      pose: {
        bodyRot: [0.14, 0, 0],
        hipOff: [0, -0.04, 0],
        rot: {
          hips: [0.08, 0.18, 0], spine: [0.14, 0.16, 0], chest: [0.12, 0.18, 0], head: [-0.14, -0.16, 0],
          legL: [-0.12, 0, 0.03], shinL: [0.16, 0, 0],
          legR: [0.10, 0, -0.03], shinR: [0.14, 0, 0],
          armL: [-0.95, 0.14, 0.18], foreL: [-0.22, 0, 0],
          armR: [0.46, -0.22, -0.28], foreR: [-0.52, 0, 0],
        },
      },
    },
    {
      t: 0.65, // Full forward lunge riding crest — left curved blade thrust forward, right needle hand ready!
      pose: {
        bodyRot: [0.22, 0, 0],
        hipOff: [0, -0.06, 0.04],
        rot: {
          hips: [0.12, -0.28, 0], spine: [0.18, -0.24, 0], chest: [0.16, -0.28, 0], head: [-0.22, 0.20, 0],
          legL: [-0.15, 0, 0.03], shinL: [0.18, 0, 0],
          legR: [0.12, 0, -0.03], shinR: [0.14, 0, 0],
          armL: [-1.42, -0.10, 0.12], foreL: [-0.08, 0, 0],
          armR: [-0.68, -0.28, -0.32], foreR: [-0.42, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Clash moment at Beat 4
      pose: {
        ground: { hipDrop: 0.11, footLZ: 0.16, footRZ: -0.16 },
        rot: {
          hips: [0.10, -0.32, 0], spine: [0.14, -0.28, 0], chest: [0.12, -0.32, 0], head: [-0.12, 0.24, 0],
          armL: [-1.28, -0.18, 0.18], foreL: [-0.18, 0, 0],
          armR: [-0.88, -0.34, -0.28], foreR: [-0.30, 0, 0],
        },
      },
    },
  ],
};

// Feng Han recoils half a pace after Beat 4 wave-split -> cold poised standoff in Freeze Frame
const BOSS_STANDOFF_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.025, head: 0.035, armL: 0.04, armR: 0.04, foreL: 0.065, foreR: 0.065 },
  keys: [
    {
      t: 0.0, // Recoil shock from Liu Bai's wave-parting slash
      pose: {
        ground: { hipDrop: 0.12, hipZ: -0.04, footLZ: 0.14, footRZ: -0.16 },
        rot: {
          hips: [-0.08, 0.24, 0], spine: [-0.14, 0.20, 0], chest: [-0.12, 0.22, 0], head: [-0.10, -0.18, 0],
          armL: [-0.65, 0.34, 0.42], foreL: [-0.62, 0, 0],
          armR: [-0.52, -0.36, -0.44], foreR: [-0.48, 0, 0],
        },
      },
    },
    {
      t: 0.45, // Steady recovery onto dry East Drum Dais
      pose: {
        ground: { hipDrop: 0.08, footLZ: 0.13, footRZ: -0.13 },
        rot: {
          hips: [0.04, -0.14, 0], spine: [0.06, -0.12, 0], chest: [0.04, -0.14, 0], head: [-0.04, 0.14, 0],
          armL: [-0.38, 0.18, 0.24], foreL: [-0.74, 0, 0],
          armR: [-0.28, -0.24, -0.24], foreR: [-0.64, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Iconic cold standoff facing Liu Bai in Freeze Frame
      pose: {
        ground: { hipDrop: 0.07, footLZ: 0.12, footRZ: -0.12 },
        rot: {
          hips: [0.04, -0.18, 0], spine: [0.05, -0.16, 0], chest: [0.04, -0.18, 0], head: [-0.02, 0.18, 0],
          armL: [-0.34, 0.16, 0.22], foreL: [-0.78, 0, 0],
          armR: [-0.22, -0.26, -0.22], foreR: [-0.68, 0, 0],
        },
      },
    },
  ],
};

// ================================================================== BaimenQteChoreo Class

export interface BaimenBeatTelemetry {
  beat1Hit: boolean | null;
  beat2Hit: boolean | null;
  beat3Hit: boolean | null;
  beat4Hit: boolean | null;
}

export interface BaimenHazardAnchor {
  id: string;
  tContact: number;
  x: number;
  z: number;
  yaw: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
  outX: number;
  outZ: number;
}

export interface BaimenHazardMap {
  eastGlacier: BaimenHazardAnchor;
  eastBreach: BaimenHazardAnchor;
  sePillar: BaimenHazardAnchor;
  beat1Roof: BaimenHazardAnchor;
  southRafter: BaimenHazardAnchor;
  swBreach: BaimenHazardAnchor;
  westWall: BaimenHazardAnchor;
  westLintel: BaimenHazardAnchor;
  nwTakeoff: BaimenHazardAnchor;
  nwFloe: BaimenHazardAnchor;
  northBeam: BaimenHazardAnchor;
  beat3Clash: BaimenHazardAnchor;
  eastPillar: BaimenHazardAnchor;
  eastRaft1: BaimenHazardAnchor;
  eastRaft2: BaimenHazardAnchor;
}

export class BaimenQteChoreo {
  readonly group = new THREE.Group();
  private heroCtrl = new CineActorController();
  private bossCtrl = new CineActorController();
  private workHeroPose: CinePose = createZeroPose();
  private workBossPose: CinePose = createZeroPose();

  // Single-draw-call batch for shimmering silver/ice needle projectiles (Omen dam needles + Beat-2 7-needle fan!)
  private needleBatch: VoxelBoxBatch;
  private beat1AfterimageT = 0;
  private beat3SlashFired = false;
  private beat3Shattered = false;
  private beat4GatherT = 0;
  private beat4SlashFired = false;
  private hurtTimer = 0;
  private hurtDur = 0.36;
  private dodgeFxMask = 0;
  private slideSprayT = 0;
  private breachGeyserT = 0;
  private lastStepIdx = -1;

  readonly outcomes: BaimenBeatTelemetry = {
    beat1Hit: null,
    beat2Hit: null,
    beat3Hit: null,
    beat4Hit: null,
  };

  constructor(
    private iceFx: IceCrackAndShardSystem,
    private waterSplash: WaterSplashSystem,
  ) {
    this.group.name = 'baimenQteChoreo';
    this.needleBatch = new VoxelBoxBatch(96, {
      name: 'baimenIceNeedles',
      emissive: true,
      shade: false,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      renderOrder: 8,
      toneMapped: false,
    });
    this.group.add(this.needleBatch.mesh);
  }

  reset() {
    this.heroCtrl.reset();
    this.bossCtrl.reset();
    this.beat1AfterimageT = 0;
    this.beat3SlashFired = false;
    this.beat3Shattered = false;
    this.beat4GatherT = 0;
    this.beat4SlashFired = false;
    this.hurtTimer = 0;
    this.dodgeFxMask = 0;
    this.slideSprayT = 0;
    this.breachGeyserT = 0;
    this.lastStepIdx = -1;
    this.outcomes.beat1Hit = null;
    this.outcomes.beat2Hit = null;
    this.outcomes.beat3Hit = null;
    this.outcomes.beat4Hit = null;
    this.needleBatch.reset();
    this.needleBatch.commit();
  }

  onBeatResolve(beatIdx: number, hit: boolean, hero: BattleActor | null, heroPos: THREE.Vector3) {
    // 4-Act Hollywood chase QTE order:
    //   0 = DASH (★ Beat 1: ankle-height slide under 6.5m collapsing South Gatehouse Roof & waterfall)
    //   1 = JUMP (★ Beat 2: soaring leap across shattered NW Chasm -> glowing NW Ice Floe)
    //   2 = SLASH (★ Beat 3: full-speed running cleave through Feng Han's 7-blade storm under White Gate Tower!)
    //   3 = HOLD-RELEASE (★ Beat 4: golden wave-split against 4.2m Tsunami Wall & plunging Feng Han!)
    if (beatIdx === 0) {
      this.outcomes.beat1Hit = hit;
      if (hit) {
        dustBlocks(heroPos.clone().setY(0.05), 8);
        this.waterSplash.emitSplash(heroPos.clone().setY(0.10), { count: 14, speed: 3.6, up: 3.0, spread: 0.45, waterY: 0.02 });
        cue('dash', 0.95);
      } else {
        this.triggerMissHurt(heroPos);
      }
    } else if (beatIdx === 1) {
      this.outcomes.beat2Hit = hit;
      if (hit) {
        dustBlocks(heroPos.clone().setY(0.05), 8);
        this.waterSplash.emitSplash(heroPos.clone().setY(0.08), { count: 14, speed: 3.6, up: 4.4, waterY: 0.02 });
        cue('jump', 0.95);
      } else {
        this.triggerMissHurt(heroPos);
      }
    } else if (beatIdx === 2) {
      this.outcomes.beat3Hit = hit;
      if (hit) {
        this.fireBeat3NeedleShatter(hero, heroPos);
      } else {
        this.triggerMissHurt(heroPos);
      }
    } else if (beatIdx === 3) {
      this.outcomes.beat4Hit = hit;
      if (hit) {
        this.fireBeat4WaveSplitSlash(hero, heroPos);
      } else {
        this.triggerMissHurt(heroPos);
      }
    }
  }

  private triggerMissHurt(heroPos: THREE.Vector3) {
    // Brief non-stopping graze stumble (0.30s) so Liu Bai immediately recovers and keeps sprinting!
    this.hurtDur = 0.30;
    this.hurtTimer = this.hurtDur;
    this.waterSplash.emitSplash(heroPos.clone().setY(0.85), { count: 12, speed: 3.8, up: 3.5, waterY: 0.02 });
    fxSparks(heroPos.clone().setY(1.0), 0x8ad8f2, 10, 4.2, { life: 0.34 });
    cue('hurt', 0.85);
    shake(0.28 * TUNE.shake);
  }

  private fireBeat3NeedleShatter(hero: BattleActor | null, heroPos: THREE.Vector3) {
    if (this.beat3Shattered) return;
    this.beat3Shattered = true;
    // Liu Bai runs East (+X) down North Corridor straight toward Feng Han (+3.9, -5.6) -> shatter erupts directly ahead-East!
    const hitPt = V3(heroPos.x + 1.15, 1.18, heroPos.z - 0.12);
    this.iceFx.burstShards(hitPt, {
      count: 20, speed: 4.6, up: 2.6, spread: 0.72, size: 0.085, floorY: 0.04,
      dir: V3(2.8, 0.55, 0.2),
    });
    fxChips(hitPt, ICE_SHARD_COLS, 9);
    fxFlare(hitPt, 0xd8f8ff, 3.2, 0.30);
    fxRing(hitPt, 0x9ceeff, 2.6, { life: 0.38, width: 0.24, fill: 0.09 });
    fxSparks(hitPt, 0xe8fbff, 16, 5.8, { life: 0.38 });
    if (hero) {
      slashArc.scaledLine({
        a: heroPos.clone().add(V3(-0.35, 1.12, 0.85)),
        b: heroPos.clone().add(V3(2.65, 1.28, -0.95)),
        palette: 'iai',
        cubeSize: 0.28,
        life: 0.46,
        hdrMul: 1.4,
      });
      slashArc.scaledLine({
        a: heroPos.clone().add(V3(-0.20, 1.18, 0.55)),
        b: heroPos.clone().add(V3(3.15, 1.24, -0.55)),
        palette: 'ice',
        cubeSize: 0.24,
        life: 0.42,
      });
      fxAfterimage(heroPos, 1.72, 0x9ceeff, { life: 0.28 });
    }
    cue('iceShatter', 1.0);
    cue('swingHeavy', 1.0);
    shake(0.38 * TUNE.shake);
  }

  private fireBeat4WaveSplitSlash(hero: BattleActor | null, heroPos: THREE.Vector3) {
    if (this.beat4SlashFired) return;
    this.beat4SlashFired = true;
    const p0 = V3(heroPos.x - 0.4, 1.12, heroPos.z + 0.65);
    const p1 = V3(heroPos.x + 6.4, 1.24, heroPos.z - 0.85);
    // Crisp high-impact cleave (0.42s life) -> completely clears into golden sparks WELL before Freeze Frame (18.55s)!
    slashArc.scaledLine({ a: p0, b: p1, palette: 'iai', cubeSize: 0.28, life: 0.42, hdrMul: 1.32 });
    slashArc.scaledLine({
      a: V3(heroPos.x - 0.2, 1.18, heroPos.z + 0.35),
      b: V3(heroPos.x + 7.0, 1.30, heroPos.z - 0.45),
      palette: 'ice',
      cubeSize: 0.22,
      life: 0.36,
    });
    if (hero) fxAfterimage(heroPos, 1.82, 0xffe070, { life: 0.34 });
    const mid = V3(heroPos.x + 2.4, 1.18, heroPos.z - 0.2);
    fxFlare(mid, 0xffe890, 3.6, 0.32);
    fxRing(V3(heroPos.x + 1.6, 0.14, heroPos.z - 0.1), 0xffe070, 4.2, { life: 0.44, width: 0.26, fill: 0.08 });
    fxSparks(mid, 0xfff0a0, 22, 6.8, { life: 0.44 });
    cue('ultSlash', 1.0);
    cue('hitIai', 1.0);
    cue('boom', 0.96);
    shake(0.50 * TUNE.shake);
  }

  /** Update 3D shimmering needle projectiles — Omen Ice-Dam sabotage + Beat-3 Close-Quarters 7-blade storm! */
  private updateProjectiles(
    t: number,
    dt: number,
    heroPos: THREE.Vector3,
    bossPos: THREE.Vector3,
    hazards?: BaimenHazardMap,
  ) {
    this.needleBatch.reset();

    // 1) Omen (0.28..0.95s): 3 bold glowing silver blades flicked by Feng Han atop NE Bastion straight into NE Ice-Dam!
    if (t >= 0.28 && t <= 0.95) {
      const u = clamp01((t - 0.28) / 0.50);
      const sx = bossPos.x, sy = bossPos.y + 1.48, sz = bossPos.z;
      const ex = 14.5, ey = 1.45, ez = -15.8;
      for (let k = -1; k <= 1; k++) {
        const uk = clamp01(u - Math.abs(k) * 0.05);
        const x = lerp(sx, ex + k * 0.55, uk);
        const y = lerp(sy, ey + k * 0.30, uk);
        const z = lerp(sz, ez, uk);
        this.needleBatch.push(x, y, z, 0.072, 0.072, 0.62, 0xf2feff);
        this.needleBatch.push(x, y, z + 0.58, 0.042, 0.042, 0.44, 0x7ce4ff);
      }
    }

    // 2) North Corridor ★ Beat 3 SLASH (12.60..13.70s): Feng Han stands DEAD AHEAD in the corridor launching a blinding 7-ice-blade storm!
    if (t >= 12.60 && t <= 13.70 && !this.beat3Shattered) {
      const u = clamp01((t - 12.60) / 0.72); // Arrives at exact chest plane right at t = 13.32s!
      const sx = bossPos.x, sy = bossPos.y + 1.42, sz = bossPos.z;
      const clash = hazards?.beat3Clash;
      const tx = clash ? clash.x : heroPos.x + 0.6;
      const tz = clash ? clash.z : heroPos.z;
      const rX = clash ? clash.rightX : 0;
      const rZ = clash ? clash.rightZ : 1;
      const fX = clash ? clash.fwdX : 1;
      const fZ = clash ? clash.fwdZ : 0;
      const ty = 1.15;
      for (let k = -3; k <= 3; k++) {
        const spread = k * 0.42;
        const arcOut = Math.sin(u * Math.PI) * 0.38;
        const x = lerp(sx, tx + rX * spread, u) - fX * (Math.abs(k) * 0.14 - arcOut * 0.18);
        const y = lerp(sy, ty + (k & 1 ? 0.12 : -0.06), u) + Math.sin(u * Math.PI) * 0.24;
        const z = lerp(sz, tz + rZ * spread, u) - fZ * (Math.abs(k) * 0.14 - arcOut * 0.18);
        const dx = (tx + rX * spread) - sx;
        const dz = (tz + rZ * spread) - sz;
        const dl = Math.hypot(dx, dz) || 1;
        const ux = dx / dl, uz = dz / dl;
        this.needleBatch.push(x, y, z, 0.09 + Math.abs(ux) * 0.34, 0.085, 0.09 + Math.abs(uz) * 0.34, 0xf6feff);
        this.needleBatch.push(x - ux * 0.48, y + 0.02, z - uz * 0.48, 0.055 + Math.abs(ux) * 0.26, 0.052, 0.055 + Math.abs(uz) * 0.26, 0x6cd8f8);
      }
    }

    this.needleBatch.commit();

    // Beat 4 qi gather spiral particles while holding 藏锋 charge (16.68..17.54s)
    if (t >= 16.68 && t < 17.54) {
      this.beat4GatherT -= dt;
      if (this.beat4GatherT <= 0) {
        this.beat4GatherT = 0.09;
        fxGather(V3(heroPos.x + 0.15, 0.92, heroPos.z + 0.10), 0xffe070, { r: 1.48, n: 10, life: 0.42 });
      }
    }
  }

  private fireOnce(bit: number, fn: () => void) {
    if (this.dodgeFxMask & (1 << bit)) return;
    this.dodgeFxMask |= (1 << bit);
    fn();
  }

  /** Step visual FX & Feng Han CineActing pose inside setpiece update. */
  update(
    t: number,
    dt: number,
    hero: BattleActor | null,
    boss: BattleActor | null,
    heroRoute: { x: number; y: number; z: number; yaw: number; speed?: number; dist?: number; curv?: number; airborne?: boolean },
    bossRoute: { x: number; y: number; z: number; yaw: number },
    opts: { frozen?: boolean; qteActive?: boolean; shiftDur?: number; hazards?: BaimenHazardMap } = {},
  ) {
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);

    const shiftDur = opts.shiftDur ?? 20.60;
    const hz = opts.hazards;
    const heroWorldPos = V3(heroRoute.x, heroRoute.y, heroRoute.z);
    const bossWorldPos = V3(bossRoute.x, bossRoute.y, bossRoute.z);
    this.updateProjectiles(t, dt, heroWorldPos, bossWorldPos, hz);

    // Tactile wet-stone boot splash on every real grounded foot-strike during zero-slip sprint!
    const dist = heroRoute.dist ?? 0;
    const inGroundedSprint = t >= 1.25 && t < 16.68
      && !(t >= 2.46 && t < 2.96)
      && !(t >= 4.89 && t < 5.56)
      && !(t >= 5.90 && t < 6.42)
      && !(t >= 7.06 && t < 7.54)
      && !(t >= 8.94 && t < 9.80)
      && !(t >= 10.35 && t < 11.34)
      && !(t >= 12.06 && t < 12.58)
      && !(t >= 15.36 && t < 16.68);
    if (inGroundedSprint && !opts.frozen) {
      const stepIdx = Math.floor(dist / 1.14);
      if (stepIdx > this.lastStepIdx && this.lastStepIdx >= 0) {
        this.waterSplash.emitSplash(V3(heroRoute.x, 0.05, heroRoute.z), {
          count: 3, speed: 1.8, up: 1.5, spread: 0.18, waterY: 0.01,
        });
      }
      this.lastStepIdx = stepIdx;
    }

    // ==================================================== Causal Hollywood Setpiece FX (Zero Isolated Props!)
    // 0) Feng Han's massive cyan ice-crescent slash tearing into NE Ice-Dam (0.78s -> detonates dam at 1.18s!)
    if (t >= 0.78) this.fireOnce(0, () => {
      slashArc.scaledLine({
        a: V3(12.2, 3.2, -16.2),
        b: V3(16.6, 1.0, -16.0),
        palette: 'ice',
        cubeSize: 0.34,
        life: 0.46,
        hdrMul: 1.55,
      });
      fxFlare(V3(14.5, 1.8, -16.0), 0x9ceeff, 3.4, 0.34);
      cue('swingHeavy', 0.95);
    });
    // 1) Act I: 3-Piece Ice-Dam Glacier & Sluice Avalanche slams down beside her outer-left flank (1.60s / 2.00s)
    if (t >= 1.60 && hz) this.fireOnce(1, () => {
      const b = hz.eastGlacier;
      const bx = lerp(15.2, b.x + b.outX * 0.96, 0.52);
      const bz = lerp(-14.6, b.z + b.outZ * 0.96, 0.52);
      this.iceFx.burstShards(V3(bx, 0.55, bz), { count: 12, speed: 3.6, up: 2.8, spread: 0.65, size: 0.085, floorY: 0.04 });
      fxRing(V3(bx, 0.08, bz), 0x9ceeff, 2.0, { life: 0.36, width: 0.18, fill: 0.07 });
      cue('iceShatter', 0.78);
    });
    if (t >= 2.02 && hz) this.fireOnce(2, () => {
      const b = hz.eastGlacier;
      const bx = b.x + b.outX * 0.96, bz = b.z + b.outZ * 0.96;
      this.iceFx.burstShards(V3(bx, 0.75, bz), { count: 14, speed: 4.0, up: 3.0, spread: 0.7, size: 0.09, floorY: 0.04 });
      dustBlocks(V3(bx, 0.12, bz), 8);
      cue('boom', 0.72);
      shake(0.26 * TUNE.shake);
    });
    // 2) East Flooded Spillway Breach boiling geyser telegraph (2.05..3.20s)
    if (t >= 2.05 && t <= 3.20 && hz) {
      this.breachGeyserT -= dt;
      if (this.breachGeyserT <= 0) {
        this.breachGeyserT = 0.14;
        const eb = hz.eastBreach;
        this.waterSplash.emitSplash(V3(eb.x, 0.14, eb.z), { count: 6, speed: 2.4, up: 4.2, spread: 0.85, waterY: 0.02 });
      }
      this.fireOnce(3, () => {
        const eb = hz.eastBreach;
        fxRing(V3(eb.x, 0.08, eb.z), 0x9ceeff, 2.4, { life: 0.45, width: 0.24, fill: 0.08 });
        cue('splash', 0.82);
      });
    }
    // 3) SE Collapsing Watchtower Pillar crashes inward (3.42s)
    if (t >= 3.42 && hz) this.fireOnce(4, () => {
      const p = hz.sePillar;
      const px = p.x + p.outX * 0.98, pz = p.z + p.outZ * 0.98;
      dustBlocks(V3(px, 0.14, pz), 10);
      this.waterSplash.emitSplash(V3(px, 0.6, pz), { count: 10, speed: 3.4, up: 3.2, spread: 0.8, waterY: 0.02 });
      cue('boom', 0.74);
      shake(0.28 * TUNE.shake);
    });
    // 4a) ★ Beat 1 Setup: Feng Han unleashes colossal cyan crescent slash SHEARING the 6.5m South Gatehouse Roof! (4.62s)
    if (t >= 4.62 && hz) this.fireOnce(5, () => {
      const rf = hz.beat1Roof;
      slashArc.scaledLine({
        a: V3(rf.x + 2.8, 3.2, rf.z - 1.2),
        b: V3(rf.x - 2.8, 1.4, rf.z + 2.2),
        palette: 'ice',
        cubeSize: 0.34,
        life: 0.48,
        hdrMul: 1.55,
      });
      fxFlare(V3(rf.x, 2.5, rf.z + 1.8), 0xa4f0ff, 3.2, 0.34);
      cue('swingHeavy', 0.95);
    });
    // 4b) 6.5m Gatehouse Roof SLAMS onto piers + roaring dust/water burst (5.02s!)
    if (t >= 5.02 && hz) this.fireOnce(6, () => {
      const rf = hz.beat1Roof;
      dustBlocks(V3(rf.x, 0.20, rf.z), 14);
      this.waterSplash.emitSplash(V3(rf.x, 1.35, rf.z), { count: 16, speed: 4.2, up: 3.4, spread: 1.8, waterY: 0.04 });
      fxRing(V3(rf.x, 0.12, rf.z), 0x9ceeff, 3.6, { life: 0.46, width: 0.26, fill: 0.08 });
      cue('boom', 0.96);
      shake(0.44 * TUNE.shake);
    });
    // 4c) ★ Beat 1 Ankle-Height Power Slide spray wake (4.92..5.54s)
    if (t >= 4.92 && t <= 5.54 && this.outcomes.beat1Hit !== false) {
      this.slideSprayT -= dt;
      if (this.slideSprayT <= 0) {
        this.slideSprayT = 0.08;
        this.waterSplash.emitSplash(heroWorldPos.clone().setY(0.12), { count: 8, speed: 3.2, up: 2.8, spread: 0.40, waterY: 0.02 });
      }
    }
    // 5) South Watchtower Rafter slams down (5.78s) + palm vault spark (6.09s)
    if (t >= 5.78 && hz) this.fireOnce(7, () => {
      const sr = hz.southRafter;
      dustBlocks(V3(sr.x, 0.12, sr.z), 9);
      this.iceFx.burstShards(V3(sr.x, 0.75, sr.z), { count: 8, speed: 3.0, up: 2.4, spread: 0.85, size: 0.075, floorY: 0.04 });
      cue('boom', 0.68);
      shake(0.26 * TUNE.shake);
    });
    if (t >= 6.09 && hz) this.fireOnce(8, () => {
      const sr = hz.southRafter;
      fxSparks(V3(sr.x, 0.94, sr.z), 0xc8f4ff, 7, 3.0, { life: 0.26 });
    });
    // 6) SW Flooded Chariot-Timber Breach splash burst (6.72s)
    if (t >= 6.72 && hz) this.fireOnce(9, () => {
      const sw = hz.swBreach;
      this.waterSplash.emitSplash(V3(sw.x, 0.15, sw.z), { count: 12, speed: 3.0, up: 3.8, spread: 0.9, waterY: 0.02 });
      fxRing(V3(sw.x, 0.08, sw.z), 0x9ceeff, 2.2, { life: 0.42, width: 0.20, fill: 0.07 });
      cue('splash', 0.80);
    });
    // 7) 3-Piece Collapsing West Battlement Wall Section slams inward (8.02s)
    if (t >= 8.02 && hz) this.fireOnce(10, () => {
      const ww = hz.westWall;
      const wx = ww.x + ww.outX * 0.96, wz = ww.z + ww.outZ * 0.96;
      dustBlocks(V3(wx, 0.14, wz), 11);
      this.waterSplash.emitSplash(V3(wx + ww.outX * 1.4, 1.3, wz + ww.outZ * 1.4), { count: 14, speed: 3.6, up: 3.4, spread: 0.9, waterY: 0.02 });
      cue('boom', 0.78);
      shake(0.32 * TUNE.shake);
    });
    // 8) Full-Width West Cross-Lintel slams dead-center (8.74s) + landing roll dust (9.38s)
    if (t >= 8.74 && hz) this.fireOnce(11, () => {
      const wl = hz.westLintel;
      dustBlocks(V3(wl.x, 0.12, wl.z), 10);
      fxRing(V3(wl.x, 0.08, wl.z), 0x9ceeff, 2.0, { life: 0.36, width: 0.18, fill: 0.06 });
      cue('boom', 0.68);
      shake(0.26 * TUNE.shake);
    });
    if (t >= 9.38) this.fireOnce(12, () => {
      dustBlocks(V3(heroRoute.x, 0.05, heroRoute.z), 8);
      this.waterSplash.emitSplash(V3(heroRoute.x, 0.08, heroRoute.z), { count: 8, speed: 2.8, up: 2.5, waterY: 0.02 });
    });
    // 9) ★ Beat 2 JUMP: NW Chasm washout telegraph (9.65s) + exact boot touchdown on NW Ice Floe (10.86s!)
    if (t >= 9.65 && hz) this.fireOnce(13, () => {
      const fl = hz.nwFloe;
      fxRing(V3(fl.x, 0.02, fl.z), 0xc4f4ff, 2.6, { life: 0.56, width: 0.28, fill: 0.08 });
      this.waterSplash.emitSplash(V3(fl.x, 0.08, fl.z), { count: 12, speed: 3.0, up: 3.8, spread: 0.95, waterY: -0.15 });
      cue('splash', 0.85);
    });
    if (t >= 10.86 && hz) this.fireOnce(14, () => {
      const fl = hz.nwFloe;
      this.waterSplash.emitSplash(V3(fl.x, 0.08, fl.z), { count: 16, speed: 3.8, up: 4.4, spread: 0.95, waterY: -0.15 });
      fxRing(V3(fl.x, 0.04, fl.z), 0xc4f4ff, 2.1, { life: 0.46, width: 0.24, fill: 0.07 });
      cue('splash', 0.92);
    });
    // 10) White Gate Tower Outer Gate Beam slams down (11.90s) + palm vault spark (12.25s)
    if (t >= 11.90 && hz) this.fireOnce(15, () => {
      const nb = hz.northBeam;
      dustBlocks(V3(nb.x, 0.12, nb.z), 9);
      this.iceFx.burstShards(V3(nb.x, 0.78, nb.z), { count: 8, speed: 2.8, up: 2.2, spread: 0.8, size: 0.075, floorY: 0.04 });
      cue('boom', 0.66);
      shake(0.24 * TUNE.shake);
    });
    if (t >= 12.25 && hz) this.fireOnce(16, () => {
      const nb = hz.northBeam;
      fxSparks(V3(nb.x, 0.94, nb.z), 0xc8f4ff, 7, 3.0, { life: 0.26 });
    });
    // 11) ★ Beat 3 SLASH: Feng Han lands in corridor & unleashes giant cyan crescent + 7-blade storm (12.60s!)
    if (t >= 12.60) this.fireOnce(17, () => {
      fxFlare(V3(bossRoute.x, bossRoute.y + 1.48, bossRoute.z), 0xb2f4ff, 3.0, 0.36);
      slashArc.scaledLine({
        a: V3(bossRoute.x - 0.2, 1.35, bossRoute.z - 1.5),
        b: V3(bossRoute.x - 1.2, 1.15, bossRoute.z + 1.5),
        palette: 'ice',
        cubeSize: 0.28,
        life: 0.42,
        hdrMul: 1.45,
      });
      cue('iceShatter', 0.72);
    });
    if (!opts.qteActive && t >= 13.32 && t <= 13.75 && !this.beat3Shattered) {
      this.fireBeat3NeedleShatter(hero, heroWorldPos);
    }
    // 12) East Battlement Tsunami Pillar slams inward (14.15s)
    if (t >= 14.15 && hz) this.fireOnce(18, () => {
      const ep = hz.eastPillar;
      const ex = ep.x + ep.outX * 0.96, ez = ep.z + ep.outZ * 0.96;
      dustBlocks(V3(ex, 0.14, ez), 10);
      this.waterSplash.emitSplash(V3(ex, 0.9, ez), { count: 12, speed: 3.4, up: 3.4, spread: 0.8, waterY: 0.02 });
      cue('boom', 0.72);
      shake(0.28 * TUNE.shake);
    });
    // 13) Real East Channel Rafts 1 & 2 rise (14.65s) + exact boot touchdown splashes (15.76s & 16.19s!)
    if (t >= 14.65 && hz) this.fireOnce(19, () => {
      for (const rf of [hz.eastRaft1, hz.eastRaft2]) {
        fxRing(V3(rf.x, 0.02, rf.z), 0xb8eeff, 2.0, { life: 0.48, width: 0.24, fill: 0.07 });
      }
      cue('splash', 0.78);
    });
    if (t >= 15.76 && hz) this.fireOnce(20, () => {
      const rf = hz.eastRaft1;
      this.waterSplash.emitSplash(V3(rf.x, 0.06, rf.z), { count: 12, speed: 3.2, up: 3.6, spread: 0.7, waterY: -0.1 });
      fxRing(V3(rf.x, 0.02, rf.z), 0xb8eeff, 1.6, { life: 0.40, width: 0.20, fill: 0.06 });
      cue('splash', 0.82);
    });
    if (t >= 16.19 && hz) this.fireOnce(21, () => {
      const rf = hz.eastRaft2;
      this.waterSplash.emitSplash(V3(rf.x, 0.06, rf.z), { count: 12, speed: 3.2, up: 3.6, spread: 0.7, waterY: -0.1 });
      fxRing(V3(rf.x, 0.02, rf.z), 0xb8eeff, 1.6, { life: 0.40, width: 0.20, fill: 0.06 });
      cue('splash', 0.82);
    });
    if (!opts.qteActive && t >= 17.54 && t <= 18.00 && !this.beat4SlashFired) {
      this.fireBeat4WaveSplitSlash(hero, heroWorldPos);
    }

    // Smooth exit blend over last 0.35s back into gameplay idle (zero pop!)
    const exitStart = shiftDur - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);

    if (hero && opts.frozen) {
      this.applyHeroPose(t, hero, heroRoute, exitWeight);
    }
    if (boss) {
      this.applyBossPose(t, boss, bossRoute, exitWeight);
    }
  }

  /** Called from host.setHeroScriptPose right after hero.a.update(dt) so CineActing owns hero bones cleanly. */
  applyHeroFrame(
    t: number,
    hero: BattleActor,
    heroRoute: { x: number; y: number; z: number; yaw: number; speed?: number; dist?: number; curv?: number; airborne?: boolean },
    shiftDur = 20.60,
  ) {
    const exitStart = shiftDur - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
    this.applyHeroPose(t, hero, heroRoute, exitWeight);
  }

  private applyHeroPose(
    t: number,
    hero: BattleActor,
    r: { x: number; y: number; z: number; yaw: number; speed?: number; dist?: number; curv?: number; airborne?: boolean },
    exitWeight: number,
  ) {
    if (hero.act) { hero.act.cancel(); hero.act = null; }
    hero.body.scale.set(1, 1, 1);
    hero.off.set(0, 0, 0);
    hero.root.visible = true;
    hero.home.set(r.x, 0, r.z);
    hero.root.position.set(r.x, 0, r.z);

    const spd = r.speed ?? 0;
    const dist = r.dist ?? 0;
    const curv = r.curv ?? 0;
    let airborne = !!r.airborne;
    let clipId = 'chase_sprint';
    let blendDur = 0.06;

    if (t < 1.25) {
      clipId = 'chase_pushoff';
      blendDur = 0.08;
      const u = t < 0.78 ? (t / 0.78) * 0.25 : 0.25 + ((t - 0.78) / 0.47) * 0.75;
      sampleCineTrack(hero, CHASE_PUSHOFF_TRACK, clamp01(u), this.workHeroPose);
    } else if (t >= 2.46 && t < 2.96) {
      // Act I: Athletic hurdle over collapsed East Spillway Breach & Geyser (peak 2.71s!)
      clipId = 'east_breach_hurdle';
      blendDur = 0.05;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 2.46) / 0.50), this.workHeroPose);
    } else if (t >= 4.89 && t < 5.56) {
      // ★ Beat 1 DASH: Ankle-height water-spraying power slide straight underneath the 6.5m collapsing South Gatehouse Roof!
      clipId = 'beat1_slide';
      blendDur = 0.05;
      sampleCineTrack(hero, CHASE_SLIDE_TRACK, clamp01((t - 4.89) / 0.67), this.workHeroPose);
    } else if (t >= 5.90 && t < 6.42) {
      // Act II: One-hand parkour vault cleanly over fallen South Watchtower Rafter (peak 6.09s!)
      clipId = 'south_rafter_vault';
      blendDur = 0.05;
      airborne = t >= 5.98 && t <= 6.32;
      sampleCineTrack(hero, CHASE_VAULT_TRACK, clamp01((t - 5.90) / 0.52), this.workHeroPose);
    } else if (t >= 7.06 && t < 7.54) {
      // Act IIb: Athletic hurdle over SW Flooded Chariot-Timber Breach (peak 7.30s!)
      clipId = 'sw_breach_hurdle';
      blendDur = 0.05;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 7.06) / 0.48), this.workHeroPose);
    } else if (t >= 8.94 && t < 9.36) {
      // Act IIIa: High athletic hurdle cleanly OVER fallen West Cross-Lintel (peak 9.15s!)
      clipId = 'west_lintel_hurdle';
      blendDur = 0.04;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 8.94) / 0.42), this.workHeroPose);
    } else if (t >= 9.36 && t < 9.80) {
      // Act IIIb: Landing shoulder half-roll on wet West Rampart stone past lintel -> pop straight into sprint!
      clipId = 'west_lintel_roll';
      blendDur = 0.04;
      sampleCineTrack(hero, CHASE_ROLL_SPRINT_TRACK, clamp01((t - 9.36) / 0.44), this.workHeroPose);
    } else if (t >= 10.35 && t < 10.86) {
      // ★ Beat 2a JUMP: Launch off broken NW West-lip -> soar +1.22m across open churning chasm!
      clipId = 'beat2_parapet_leap';
      blendDur = 0.05;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 10.35) / 0.51), this.workHeroPose);
    } else if (t >= 10.86 && t < 11.34) {
      // ★ Beat 2b: Touchdown dead-center on glowing NW Ice Floe (dips -0.28m) -> rebound onto North Corridor!
      clipId = 'beat2_floe_step';
      blendDur = 0.05;
      airborne = t >= 10.97 && t <= 11.28;
      sampleCineTrack(hero, CHASE_FLOE_STEP_TRACK, clamp01((t - 10.86) / 0.48), this.workHeroPose);
    } else if (t >= 12.06 && t < 12.58) {
      // Act IIIc: One-hand parkour vault over White Gate Tower fallen outer gate beam (peak 12.25s!)
      clipId = 'north_beam_vault';
      blendDur = 0.05;
      airborne = t >= 12.15 && t <= 12.48;
      sampleCineTrack(hero, CHASE_VAULT_TRACK, clamp01((t - 12.06) / 0.52), this.workHeroPose);
    } else if (t >= 15.36 && t < 15.76) {
      // Act IIId: Leap off East Rampart lip over flooded East Channel -> exact touchdown on Raft 1 (15.76s!)
      clipId = 'east_raft_leap';
      blendDur = 0.05;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 15.36) / 0.40), this.workHeroPose);
    } else if (t >= 15.76 && t < 16.19) {
      // Act IIIe: Absorb Raft 1 buoyant dip -> rebound leap -> exact touchdown on Raft 2 (16.19s!)
      clipId = 'dais_raft1_step';
      blendDur = 0.05;
      airborne = t >= 15.87 && t <= 16.14;
      sampleCineTrack(hero, CHASE_FLOE_STEP_TRACK, clamp01((t - 15.76) / 0.43), this.workHeroPose);
    } else if (t >= 16.19 && t < 16.68) {
      // Act IIIf: Absorb Raft 2 buoyant dip -> rebound landing onto Dry Central Drum Dais (16.68s!)
      clipId = 'dais_raft2_step';
      blendDur = 0.05;
      airborne = t >= 16.30 && t <= 16.62;
      sampleCineTrack(hero, CHASE_FLOE_STEP_TRACK, clamp01((t - 16.19) / 0.49), this.workHeroPose);
    } else if (t < 16.68) {
      // PURE ZERO-SLIP 3D KINEMATIC SPRINT + UPPER-BODY WEAVE / RUNNING-CLEAVE / HURT LAYERING!
      clipId = 'chase_sprint';
      blendDur = 0.03;
      let weaveSign = 0;
      let weaveAmt = 0;
      if (t >= 1.62 && t < 2.28) {
        // Sharp RIGHT lean-weave away from outer-left 3-piece Dam Glacier Avalanche!
        weaveSign = -1;
        weaveAmt = Math.sin(clamp01((t - 1.62) / 0.66) * Math.PI);
      } else if (t >= 3.42 && t < 4.08) {
        // Sharp RIGHT lean-weave away from collapsing SE Watchtower Pillar!
        weaveSign = -1;
        weaveAmt = Math.sin(clamp01((t - 3.42) / 0.66) * Math.PI);
      } else if (t >= 8.12 && t < 8.78) {
        // Sharp RIGHT lean-weave away from 3-piece collapsing West Battlement Wall Section!
        weaveSign = -1;
        weaveAmt = Math.sin(clamp01((t - 8.12) / 0.66) * Math.PI);
      } else if (t >= 14.22 && t < 14.88) {
        // Sharp RIGHT lean-weave away from collapsing East Battlement Tsunami Pillar!
        weaveSign = -1;
        weaveAmt = Math.sin(clamp01((t - 14.22) / 0.66) * Math.PI);
      }
      const hurtK = this.hurtTimer > 0 ? Math.sin(clamp01(1.0 - this.hurtTimer / this.hurtDur) * Math.PI) : 0;
      sampleZeroSlipSprint(hero, dist, spd, {
        strideM: 2.28,
        duty: 0.31,
        curv,
        weaveSign,
        weaveAmt,
        hipDropExtra: hurtK * 0.05,
      }, this.workHeroPose);
      if (t >= 13.18 && t < 13.86 && this.hurtTimer <= 0) {
        // ★ Beat 3 SLASH: Full-speed running horizontal katana cleave through Feng Han's 7-blade storm!
        overlayRunningSlash(this.workHeroPose, (t - 13.18) / 0.68);
      }
      if (this.hurtTimer > 0) {
        overlayRunningHurt(this.workHeroPose, 1.0 - this.hurtTimer / this.hurtDur);
      }
    } else if (t < 17.52) {
      // Act IVa: Spraying skid-turn East -> coiled 藏锋 iaijutsu crouch facing 4.2m Tsunami Wall & plunging Boss!
      clipId = 'chase_skid_turn';
      blendDur = 0.06;
      sampleCineTrack(hero, CHASE_SKID_TURN_TRACK, clamp01((t - 16.68) / 0.84), this.workHeroPose);
    } else {
      // Act IVb: ★ Beat 4 Golden Wave-Split draw-slash -> iconic standoff guard in Freeze Frame!
      clipId = 'beat4_split';
      blendDur = 0.04;
      sampleCineTrack(hero, HERO_SPLIT_IAI_TRACK, clamp01((t - 17.52) / 1.15), this.workHeroPose);
    }

    this.workHeroPose.bodyPos[1] += r.y;
    this.workHeroPose.yaw = r.yaw;

    const bladeTremor = t >= 17.65 && t <= 19.95 ? Math.max(0, 0.032 * (1 - (t - 17.65) / 2.30)) : 0;
    applyBreathOverlay(this.workHeroPose, t, {
      amp: t >= 18.60 ? 1.15 : 0.65,
      bladeTremor,
      sway: t >= 18.75 ? 0.24 : 0,
    });

    const vx = Math.sin(r.yaw) * spd;
    const vz = Math.cos(r.yaw) * spd;
    const gust = t >= 1.18 && t <= 19.65 ? 1.65 : 0.80;
    const windX = -vx * 1.22 - 2.8 * gust;
    const windZ = -vz * 1.22 + 0.7 * gust;
    this.heroCtrl.apply(hero, clipId, this.workHeroPose, t, {
      blendDur,
      exitWeight,
      clothEnv: {
        wind: V3(windX, 0.24 + Math.min(0.48, spd * 0.055), windZ),
        updraft: airborne ? 1.8 : (t >= 17.55 && t <= 18.45 ? 2.6 : 0.25),
        airborne,
        gustAmp: gust + spd * 0.14,
      },
    });
  }

  private applyBossPose(
    t: number,
    boss: BattleActor,
    r: { x: number; y: number; z: number; yaw: number },
    exitWeight: number,
  ) {
    if (boss.act) { boss.act.cancel(); boss.act = null; }
    boss.body.scale.set(1, 1, 1);
    boss.off.set(0, 0, 0);
    boss.root.visible = true;
    boss.home.set(r.x, r.y, r.z);
    boss.root.position.set(r.x, r.y, r.z);
    let clipId = 'boss_flick';
    let blendDur = 0.08;

    if (t < 1.35) {
      // Act I: Perched atop NE Ice-Dam Bastion slashing open the dam!
      clipId = 'boss_flick';
      sampleCineTrack(boss, BOSS_FLICK_TRACK, clamp01(t / 1.35), this.workBossPose);
    } else if (t < 11.60) {
      // Act II-III: Active stalking hunter gliding across crests & battlements, shearing Gatehouse Roof & hurling debris!
      clipId = 'boss_chase_fling';
      const u = ((t - 1.35) * 0.92) % 1.0;
      sampleCineTrack(boss, BOSS_CHASE_FLING_TRACK, u, this.workBossPose);
    } else if (t < 13.38) {
      // ★ Beat 3 Close-Quarters Ambush: Drops straight into North Corridor unleashing 7-blade storm!
      clipId = 'boss_fan';
      blendDur = 0.06;
      const u = clamp01((t - 12.10) / 1.22);
      sampleCineTrack(boss, BOSS_FAN_TRACK, u, this.workBossPose);
    } else if (t < 17.52) {
      // Blasted onto 4.2m East Tsunami Crest -> plunges blade-first DOWN from y=3.5m toward Drum Dais!
      clipId = 'boss_lunge';
      blendDur = 0.07;
      const u = t < 16.50 ? ((t - 13.38) / 3.12) * 0.42 : 0.42 + clamp01((t - 16.50) / 1.02) * 0.58;
      sampleCineTrack(boss, BOSS_LUNGE_TRACK, u, this.workBossPose);
    } else {
      // Beat 4 recoil -> cold aristocratic standoff on dry East Drum Dais!
      clipId = 'boss_standoff';
      blendDur = 0.06;
      sampleCineTrack(boss, BOSS_STANDOFF_TRACK, clamp01((t - 17.52) / 1.15), this.workBossPose);
    }

    this.workBossPose.yaw = r.yaw;
    applyBreathOverlay(this.workBossPose, t + 1.1, { amp: 0.9, sway: t >= 18.70 ? 0.22 : 0 });

    const gust = t >= 1.18 && t <= 19.65 ? 1.60 : 0.75;
    this.bossCtrl.apply(boss, clipId, this.workBossPose, t, {
      blendDur,
      exitWeight,
      clothEnv: {
        wind: V3(-5.2 * gust, 0.25, 1.4 * gust),
        updraft: (t >= 13.35 && t <= 17.55) ? 2.2 : 0.35,
        airborne: t >= 13.35 && t <= 17.50,
        gustAmp: gust,
      },
    });
  }

  dispose() {
    this.needleBatch.dispose();
    this.group.parent?.remove(this.group);
  }
}
