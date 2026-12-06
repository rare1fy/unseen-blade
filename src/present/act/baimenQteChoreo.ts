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
  CHASE_PUSHOFF_TRACK,
  CHASE_SPRINT_TRACK,
  CHASE_SKID_TURN_TRACK,
  CHASE_SIDESTEP_L_TRACK,
  CHASE_SIDESTEP_R_TRACK,
  CHASE_DUCK_TRACK,
  CHASE_SLIDE_TRACK,
  CHASE_SLAB_HOP_TRACK,
  CHASE_VAULT_TRACK,
  CHASE_PARAPET_LEAP_TRACK,
  CHASE_FLOE_STEP_TRACK,
  CHASE_ROLL_SPRINT_TRACK,
  CHASE_RUN_SWEEP_TRACK,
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

export class BaimenQteChoreo {
  readonly group = new THREE.Group();
  private heroCtrl = new CineActorController();
  private bossCtrl = new CineActorController();
  private workHeroPose: CinePose = createZeroPose();
  private workBossPose: CinePose = createZeroPose();

  // Single-draw-call batch for shimmering silver/ice needle projectiles (Omen dam needles + Beat 3 7-needle fan!)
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
    this.outcomes.beat1Hit = null;
    this.outcomes.beat2Hit = null;
    this.outcomes.beat3Hit = null;
    this.outcomes.beat4Hit = null;
    this.needleBatch.reset();
    this.needleBatch.commit();
  }

  onBeatResolve(beatIdx: number, hit: boolean, hero: BattleActor | null, heroPos: THREE.Vector3) {
    // New chase beat order: 0 = Dash (NE slide), 1 = Slash (Mid-North needle fan), 2 = Jump (NW breach leap), 3 = Hold-Release (Drum Dais wave split)!
    if (beatIdx === 0) {
      this.outcomes.beat1Hit = hit;
      if (hit) {
        dustBlocks(heroPos.clone().setY(0.05), 7);
        this.waterSplash.emitSplash(heroPos.clone().setY(0.10), { count: 12, speed: 3.4, up: 2.8, spread: 0.45, waterY: 0.02 });
        cue('dash', 0.95);
      } else {
        this.triggerMissHurt(heroPos);
      }
    } else if (beatIdx === 1) {
      this.outcomes.beat2Hit = hit;
      if (hit) {
        this.fireBeat3NeedleShatter(hero, heroPos);
      } else {
        this.triggerMissHurt(heroPos);
      }
    } else if (beatIdx === 2) {
      this.outcomes.beat3Hit = hit;
      if (hit) {
        dustBlocks(heroPos.clone().setY(0.05), 8);
        this.waterSplash.emitSplash(heroPos.clone().setY(0.08), { count: 12, speed: 3.4, up: 4.2, waterY: 0.02 });
        cue('jump', 0.95);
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
    const hitPt = V3(heroPos.x - 0.55, 1.18, heroPos.z - 0.55);
    this.iceFx.burstShards(hitPt, {
      count: 14, speed: 4.0, up: 2.2, spread: 0.65, size: 0.075, floorY: 0.04,
      dir: V3(-2.0, 0.4, -1.6),
    });
    fxChips(hitPt, ICE_SHARD_COLS, 6);
    fxFlare(hitPt, 0xc8f6ff, 2.2, 0.24);
    fxRing(hitPt, 0x9ceeff, 1.8, { life: 0.34, width: 0.20, fill: 0.08 });
    if (hero) {
      slashArc.scaledLine({
        a: heroPos.clone().add(V3(0.4, 1.15, 0.7)),
        b: heroPos.clone().add(V3(-1.4, 1.25, -1.2)),
        palette: 'ice',
        cubeSize: 0.24,
        life: 0.42,
      });
    }
    cue('iceShatter', 1.0);
    cue('swingHeavy', 0.95);
    shake(0.32 * TUNE.shake);
  }

  private fireBeat4WaveSplitSlash(hero: BattleActor | null, heroPos: THREE.Vector3) {
    if (this.beat4SlashFired) return;
    this.beat4SlashFired = true;
    const p0 = V3(heroPos.x - 0.4, 1.12, heroPos.z + 0.65);
    const p1 = V3(heroPos.x + 5.8, 1.22, heroPos.z - 0.75);
    slashArc.scaledLine({ a: p0, b: p1, palette: 'iai', cubeSize: 0.34, life: 0.62, hdrMul: 1.5 });
    slashArc.scaledLine({
      a: V3(heroPos.x - 0.2, 1.18, heroPos.z + 0.35),
      b: V3(heroPos.x + 6.4, 1.28, heroPos.z - 0.45),
      palette: 'ice',
      cubeSize: 0.24,
      life: 0.54,
    });
    if (hero) fxAfterimage(heroPos, 1.80, 0xffe070, { life: 0.36 });
    const mid = V3(heroPos.x + 2.2, 1.18, heroPos.z - 0.2);
    fxFlare(mid, 0xffe890, 3.8, 0.36);
    fxRing(V3(heroPos.x + 1.4, 0.14, heroPos.z - 0.1), 0xffe070, 3.8, { life: 0.48, width: 0.28, fill: 0.08 });
    fxSparks(mid, 0xfff0a0, 18, 6.2, { life: 0.45 });
    cue('ultSlash', 1.0);
    cue('hitIai', 0.95);
    cue('boom', 0.92);
    shake(0.46 * TUNE.shake);
  }

  /** Update 3D shimmering needle projectiles (Omen dam needles + North/West pinned barrages + Beat-2 7-needle cyan-silver fan!). */
  private updateProjectiles(t: number, dt: number, heroPos: THREE.Vector3, bossPos: THREE.Vector3) {
    this.needleBatch.reset();

    // Helper: draw one flying/pinned cyan-silver needle row
    const pushPinnedRow = (
      tFly0: number, tImpact: number, tEnd: number,
      srcX: number, srcZ: number,
      pts: ReadonlyArray<readonly [number, number]>,
    ) => {
      if (t < tFly0 || t > tEnd) return;
      for (let i = 0; i < pts.length; i++) {
        const [tx, tz] = pts[i];
        const delay = i * 0.04;
        if (t < tImpact + delay) {
          const u = clamp01((t - (tFly0 + delay)) / Math.max(0.08, tImpact - tFly0));
          const x = lerp(srcX, tx, u);
          const y = lerp(1.55, 0.25, u) + Math.sin(u * Math.PI) * 0.28;
          const z = lerp(srcZ, tz, u);
          this.needleBatch.push(x, y, z, 0.045, 0.045, 0.44, 0xf0fdff);
          this.needleBatch.push(x, y + 0.04, z - 0.36, 0.028, 0.028, 0.28, 0x6cd8f8);
        } else {
          // Sticking upright in the wet stone bricks with faint ice-cyan gleam!
          this.needleBatch.push(tx, 0.34, tz, 0.036, 0.34, 0.036, 0xe8fbff);
          this.needleBatch.push(tx, 0.66, tz, 0.055, 0.08, 0.055, 0x76e0ff);
        }
      }
    };

    // 1) Omen (0.36..0.88s): 3 silver needles flicked by Feng Han straight into NE Ice-Dam!
    if (t >= 0.36 && t <= 0.88) {
      const u = clamp01((t - 0.36) / 0.46);
      const sx = bossPos.x, sy = 1.45, sz = bossPos.z;
      const ex = 14.4, ey = 1.35, ez = -15.9;
      for (let k = -1; k <= 1; k++) {
        const uk = clamp01(u - Math.abs(k) * 0.06);
        const x = lerp(sx, ex + k * 0.48, uk);
        const y = lerp(sy, ey + k * 0.28, uk);
        const z = lerp(sz, ez, uk);
        this.needleBatch.push(x, y, z, 0.048, 0.048, 0.46, 0xecfbff);
        this.needleBatch.push(x, y, z + 0.52, 0.028, 0.028, 0.32, 0x7ce4ff);
      }
    }

    // 2) North Needle Barrage #1 (6.00..7.30s): pins right beside her left flank as she jukes RIGHT (6.20..6.75s)!
    pushPinnedRow(5.95, 6.22, 7.45, bossPos.x, bossPos.z, [
      [5.5, -5.0], [4.5, -4.8], [3.6, -4.6], [2.8, -4.5],
    ]);

    // 3) North Needle Barrage #2 (6.80..8.10s): pins right beside her right flank as she jukes LEFT (7.05..7.60s)!
    pushPinnedRow(6.78, 7.06, 8.20, bossPos.x, bossPos.z, [
      [2.0, -6.7], [1.2, -6.6], [0.4, -6.6], [-0.4, -6.5],
    ]);

    // 4) Mid-North ★ Beat 2 SLASH (7.95..8.95s): Feng Han's 7-needle cyan-silver fan sealing the path right in front of White Gate Tower!
    if (t >= 7.95 && t <= 8.95 && !this.beat3Shattered) {
      const u = clamp01((t - 7.95) / 0.65);
      const sx = bossPos.x, sy = 1.55, sz = bossPos.z;
      const tx = heroPos.x - 0.55, ty = 1.18, tz = heroPos.z - 0.10;
      for (let k = -3; k <= 3; k++) {
        const spread = k * 0.38;
        const x = lerp(sx, tx + spread * 0.72, u) + spread * Math.sin(u * Math.PI) * 0.42;
        const y = lerp(sy, ty + Math.abs(k) * 0.07, u) + Math.sin(u * Math.PI) * 0.16;
        const z = lerp(sz, tz + spread * 0.22, u);
        this.needleBatch.push(x, y, z, 0.058, 0.058, 0.58, 0xf4feff);
        this.needleBatch.push(x - 0.08, y + 0.02, z - 0.48, 0.036, 0.036, 0.38, 0x6cd8f8);
      }
    }

    // 5) West Rampart Needle Barrage #3 (12.50..13.90s): pins into West bricks as she jukes RIGHT (12.80..13.40s)!
    pushPinnedRow(12.50, 12.82, 14.00, bossPos.x, bossPos.z, [
      [-16.4, -6.2], [-16.5, -5.1], [-16.4, -4.0], [-16.5, -2.9],
    ]);

    // 6) South Apron Needle Barrage #4 (16.20..17.60s): streaks across South Apron as she ducks low (16.50..17.10s)!
    pushPinnedRow(16.20, 16.52, 17.60, bossPos.x, bossPos.z, [
      [-4.2, 13.8], [-2.8, 14.1], [-1.4, 14.2], [0.0, 13.9],
    ]);

    this.needleBatch.commit();

    // Beat 4 qi gather spiral particles while holding charge (18.80..19.58s)
    if (t >= 18.80 && t < 19.58) {
      this.beat4GatherT -= dt;
      if (this.beat4GatherT <= 0) {
        this.beat4GatherT = 0.10;
        fxGather(V3(heroPos.x + 0.15, 0.92, heroPos.z + 0.10), 0xffe070, { r: 1.35, n: 8, life: 0.42 });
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
    opts: { frozen?: boolean; qteActive?: boolean; shiftDur?: number } = {},
  ) {
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);

    const shiftDur = opts.shiftDur ?? 23.45;
    const heroWorldPos = V3(heroRoute.x, heroRoute.y, heroRoute.z);
    const bossWorldPos = V3(bossRoute.x, bossRoute.y, bossRoute.z);
    this.updateProjectiles(t, dt, heroWorldPos, bossWorldPos);

    // Tactile ground/splash/spark feedback synced to each automatic dodge & stunt!
    if (t >= 2.65) this.fireOnce(0, () => {
      // Millstone ice boulder impact spray right beside her sidestep!
      this.iceFx.burstShards(V3(16.2, 0.65, -1.6), { count: 10, speed: 3.6, up: 2.8, spread: 0.65, size: 0.08, floorY: 0.04 });
      fxRing(V3(16.2, 0.08, -1.6), 0x9ceeff, 1.9, { life: 0.36, width: 0.18, fill: 0.06 });
      cue('iceShatter', 0.72);
    });
    if (t >= 3.65) this.fireOnce(1, () => {
      dustBlocks(V3(heroRoute.x, 0.06, heroRoute.z), 5);
      this.waterSplash.emitSplash(V3(heroRoute.x, 0.08, heroRoute.z), { count: 6, speed: 2.2, up: 2.4, waterY: 0.02 });
    });
    if (t >= 4.05) this.fireOnce(2, () => {
      this.waterSplash.emitSplash(V3(heroRoute.x, 0.08, heroRoute.z), { count: 6, speed: 2.4, up: 2.6, waterY: 0.02 });
    });
    // NE corner slide spray wake (4.98..5.62s)
    if (t >= 4.98 && t <= 5.62 && this.outcomes.beat1Hit !== false) {
      this.slideSprayT -= dt;
      if (this.slideSprayT <= 0) {
        this.slideSprayT = 0.11;
        this.waterSplash.emitSplash(heroWorldPos.clone().setY(0.10), { count: 5, speed: 2.8, up: 2.4, spread: 0.35, waterY: 0.02 });
      }
    }
    if (t >= 6.24) this.fireOnce(3, () => {
      fxSparks(V3(4.5, 0.25, -4.8), 0x9ceeff, 8, 3.6, { life: 0.28 });
    });
    if (t >= 7.08) this.fireOnce(4, () => {
      fxSparks(V3(0.6, 0.25, -6.6), 0x9ceeff, 8, 3.6, { life: 0.28 });
    });
    if (t >= 8.20) this.fireOnce(5, () => {
      // One-hand vault landing spray!
      dustBlocks(V3(heroRoute.x, 0.05, heroRoute.z), 6);
      this.waterSplash.emitSplash(V3(heroRoute.x, 0.08, heroRoute.z), { count: 7, speed: 2.5, up: 2.4, waterY: 0.02 });
    });
    // Mid-North Beat 2 running sweep visual trigger (when QTE not gating it, e.g. Step 2 preview or frozen inspection!)
    if (!opts.qteActive && t >= 8.55 && !this.beat3Shattered) {
      this.fireBeat3NeedleShatter(hero, heroWorldPos);
    }
    if (t >= 11.35) this.fireOnce(6, () => {
      // NW breach rising floe touchdown splash!
      this.waterSplash.emitSplash(V3(-14.8, 0.08, -16.2), { count: 14, speed: 3.6, up: 4.0, spread: 0.9, waterY: -0.15 });
      fxRing(V3(-14.8, 0.04, -16.2), 0xc4f4ff, 1.8, { life: 0.44, width: 0.22, fill: 0.07 });
      cue('splash', 0.85);
    });
    if (t >= 12.84) this.fireOnce(7, () => {
      fxSparks(V3(-16.4, 0.25, -4.8), 0x9ceeff, 8, 3.6, { life: 0.28 });
    });
    if (t >= 15.20) this.fireOnce(8, () => {
      // West Rampart roll-to-sprint spray!
      dustBlocks(V3(heroRoute.x, 0.05, heroRoute.z), 7);
      this.waterSplash.emitSplash(V3(heroRoute.x, 0.08, heroRoute.z), { count: 8, speed: 2.8, up: 2.6, waterY: 0.02 });
    });
    if (t >= 17.95) this.fireOnce(9, () => {
      // Drifting brick #1 step splash!
      this.waterSplash.emitSplash(V3(2.2, 0.06, 6.0), { count: 10, speed: 3.0, up: 3.4, spread: 0.65, waterY: -0.1 });
      fxRing(V3(2.2, 0.02, 6.0), 0xb8eeff, 1.4, { life: 0.38, width: 0.18, fill: 0.06 });
      cue('splash', 0.72);
    });
    if (t >= 18.50) this.fireOnce(10, () => {
      // Drifting brick #2 step splash!
      this.waterSplash.emitSplash(V3(0.0, 0.06, 3.6), { count: 10, speed: 3.0, up: 3.4, spread: 0.65, waterY: -0.1 });
      fxRing(V3(0.0, 0.02, 3.6), 0xb8eeff, 1.4, { life: 0.38, width: 0.18, fill: 0.06 });
      cue('splash', 0.72);
    });
    // Beat 4 wave-split visual trigger (when QTE not gating it!)
    if (!opts.qteActive && t >= 19.62 && !this.beat4SlashFired) {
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
    shiftDur = 23.45,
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

    if (this.hurtTimer > 0) {
      clipId = 'hurt';
      blendDur = 0.05;
      const u = 1.0 - this.hurtTimer / this.hurtDur;
      sampleCineTrack(hero, HERO_HURT_TRACK, u, this.workHeroPose);
    } else if (t < 1.45) {
      clipId = 'chase_pushoff';
      blendDur = 0.08;
      const u = t < 0.85 ? (t / 0.85) * 0.25 : 0.25 + ((t - 0.85) / 0.60) * 0.75;
      sampleCineTrack(hero, CHASE_PUSHOFF_TRACK, clamp01(u), this.workHeroPose);
    } else if (t >= 2.45 && t < 3.10) {
      // Dodge 1: Sidestep LEFT past crashing millstone ice boulder!
      clipId = 'dodge_boulder_L';
      sampleCineTrack(hero, CHASE_SIDESTEP_L_TRACK, clamp01((t - 2.45) / 0.65), this.workHeroPose);
    } else if (t >= 3.55 && t < 4.40) {
      // Dodge 2: 3-step high-knee tap-hop across 3 buckling tilted brick slabs!
      clipId = 'dodge_slabs_hop';
      airborne = (t >= 3.66 && t <= 3.82) || (t >= 3.98 && t <= 4.18);
      sampleCineTrack(hero, CHASE_SLAB_HOP_TRACK, clamp01((t - 3.55) / 0.85), this.workHeroPose);
    } else if (t >= 4.95 && t < 5.75) {
      // Beat 1: Low power slide underneath NE battlement cascading water arch -> pop-up!
      clipId = 'beat1_slide';
      blendDur = 0.05;
      sampleCineTrack(hero, CHASE_SLIDE_TRACK, clamp01((t - 4.95) / 0.80), this.workHeroPose);
    } else if (t >= 6.20 && t < 6.75) {
      // Dodge 3: Sidestep RIGHT past Feng Han's needle barrage #1!
      clipId = 'dodge_needles_R';
      sampleCineTrack(hero, CHASE_SIDESTEP_R_TRACK, clamp01((t - 6.20) / 0.55), this.workHeroPose);
    } else if (t >= 7.05 && t < 7.60) {
      // Dodge 4: Sidestep LEFT past Feng Han's needle barrage #2!
      clipId = 'dodge_needles_L';
      sampleCineTrack(hero, CHASE_SIDESTEP_L_TRACK, clamp01((t - 7.05) / 0.55), this.workHeroPose);
    } else if (t >= 7.75 && t < 8.35) {
      // Dodge 5: Athletic one-hand vault over fallen watchtower timber crossbeam!
      clipId = 'dodge_vault_beam';
      blendDur = 0.05;
      airborne = t >= 7.88 && t <= 8.18;
      sampleCineTrack(hero, CHASE_VAULT_TRACK, clamp01((t - 7.75) / 0.60), this.workHeroPose);
    } else if (t >= 8.45 && t < 9.20) {
      // Beat 2: Full-speed running horizontal katana sweep shattering 7-needle fan (White Gate Tower behind!)
      clipId = 'beat2_run_sweep';
      blendDur = 0.05;
      sampleCineTrack(hero, CHASE_RUN_SWEEP_TRACK, clamp01((t - 8.45) / 0.75), this.workHeroPose);
    } else if (t >= 9.70 && t < 10.30) {
      // Dodge 6: Streamlined low-head duck underneath swinging splintered eave spar!
      clipId = 'dodge_duck_spar';
      sampleCineTrack(hero, CHASE_DUCK_TRACK, clamp01((t - 9.70) / 0.60), this.workHeroPose);
    } else if (t >= 10.85 && t < 11.35) {
      // Beat 3a: Kick off NW breach parapet lip into long athletic leap!
      clipId = 'beat3_parapet_leap';
      blendDur = 0.05;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 10.85) / 0.50), this.workHeroPose);
    } else if (t >= 11.35 && t < 11.85) {
      // Beat 3b: Touch down on rising NW ice floe -> absorb dip -> instant rebound onto West Rampart!
      clipId = 'beat3_floe_step';
      blendDur = 0.05;
      airborne = t >= 11.48 && t <= 11.78;
      sampleCineTrack(hero, CHASE_FLOE_STEP_TRACK, clamp01((t - 11.35) / 0.50), this.workHeroPose);
    } else if (t >= 12.80 && t < 13.40) {
      // Dodge 7: Sidestep RIGHT past West Rampart needle volley #3!
      clipId = 'dodge_west_needles_R';
      sampleCineTrack(hero, CHASE_SIDESTEP_R_TRACK, clamp01((t - 12.80) / 0.60), this.workHeroPose);
    } else if (t >= 13.95 && t < 14.65) {
      // Dodge 8: Slim shoulder-turn thread right between twin upheaved West stone slabs!
      clipId = 'dodge_west_slabs_thread';
      sampleCineTrack(hero, CHASE_SIDESTEP_L_TRACK, clamp01((t - 13.95) / 0.70), this.workHeroPose);
    } else if (t >= 15.05 && t < 15.85) {
      // Dodge 9: Vault & shoulder half-roll over SW flood lip straight back into sprint!
      clipId = 'dodge_west_roll';
      blendDur = 0.05;
      sampleCineTrack(hero, CHASE_ROLL_SPRINT_TRACK, clamp01((t - 15.05) / 0.80), this.workHeroPose);
    } else if (t >= 16.50 && t < 17.10) {
      // Dodge 10: Low-head duck sprint under South Apron ice spray & needle pins!
      clipId = 'dodge_south_duck';
      sampleCineTrack(hero, CHASE_DUCK_TRACK, clamp01((t - 16.50) / 0.60), this.workHeroPose);
    } else if (t >= 17.75 && t < 18.28) {
      // Dodge 11a: Bound off bobbing drifting brick #1!
      clipId = 'dais_brick1_step';
      blendDur = 0.05;
      airborne = t >= 17.88 && t <= 18.22;
      sampleCineTrack(hero, CHASE_FLOE_STEP_TRACK, clamp01((t - 17.75) / 0.53), this.workHeroPose);
    } else if (t >= 18.28 && t < 18.85) {
      // Dodge 11b: Bound off bobbing drifting brick #2 onto Central Drum Dais!
      clipId = 'dais_brick2_step';
      blendDur = 0.05;
      airborne = t >= 18.40 && t <= 18.78;
      sampleCineTrack(hero, CHASE_FLOE_STEP_TRACK, clamp01((t - 18.28) / 0.57), this.workHeroPose);
    } else if (t < 18.85) {
      // Pure full-speed zero-slip distance-coupled sprint!
      clipId = 'chase_sprint';
      blendDur = 0.06;
      const strideU = ((dist / 2.30) % 1.0 + 1.0) % 1.0;
      sampleCineTrack(hero, CHASE_SPRINT_TRACK, strideU, this.workHeroPose);
      const bankRoll = Math.max(-0.24, Math.min(0.24, -curv * spd * 0.028));
      this.workHeroPose.bodyRot[2] += bankRoll;
      this.workHeroPose.rot.spine[2] += bankRoll * 0.45;
    } else if (t < 19.60) {
      clipId = 'chase_skid_turn';
      blendDur = 0.06;
      sampleCineTrack(hero, CHASE_SKID_TURN_TRACK, clamp01((t - 18.85) / 0.75), this.workHeroPose);
    } else {
      clipId = 'beat4_split';
      blendDur = 0.04;
      sampleCineTrack(hero, HERO_SPLIT_IAI_TRACK, clamp01((t - 19.60) / 1.55), this.workHeroPose);
    }

    // Route elevation + yaw always respected cleanly
    this.workHeroPose.bodyPos[1] += r.y;
    this.workHeroPose.yaw = r.yaw;

    // Living breath & subtle post-slash blade micro-tremor so freeze frame stays alive!
    const bladeTremor = t >= 19.65 && t <= 22.0 ? Math.max(0, 0.028 * (1 - (t - 19.65) / 2.35)) : 0;
    applyBreathOverlay(this.workHeroPose, t, {
      amp: t >= 21.0 ? 1.15 : 0.65,
      bladeTremor,
      sway: t >= 21.2 ? 0.24 : 0,
    });

    // Relative airflow directly opposite running velocity + ambient cold flood wind -> ribbons stream taut behind her at all headings!
    const vx = Math.sin(r.yaw) * spd;
    const vz = Math.cos(r.yaw) * spd;
    const gust = t >= 1.50 && t <= 21.3 ? 1.45 : 0.75;
    const windX = -vx * 1.15 - 2.6 * gust;
    const windZ = -vz * 1.15 + 0.6 * gust;
    this.heroCtrl.apply(hero, clipId, this.workHeroPose, t, {
      blendDur,
      exitWeight,
      clothEnv: {
        wind: V3(windX, 0.20 + Math.min(0.45, spd * 0.05), windZ),
        updraft: airborne ? 1.6 : (t >= 19.60 && t <= 20.50 ? 2.4 : 0.2),
        airborne,
        gustAmp: gust + spd * 0.12,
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
    let blendDur = 0.09;

    if (t < 1.60) {
      clipId = 'boss_flick';
      sampleCineTrack(boss, BOSS_FLICK_TRACK, clamp01(t / 1.60), this.workBossPose);
    } else if (t < 7.80) {
      clipId = 'boss_chase_fling';
      // Swift parallel pursuit along Tower Podium flinging needle rows (strictly robe-safe leg bounds!)
      const u = ((t - 1.60) * 0.95) % 1.0;
      sampleCineTrack(boss, BOSS_CHASE_FLING_TRACK, u, this.workBossPose);
    } else if (t < 10.60) {
      clipId = 'boss_fan';
      const u = clamp01((t - 7.80) / 1.35);
      sampleCineTrack(boss, BOSS_FAN_TRACK, u, this.workBossPose);
    } else if (t < 19.60) {
      clipId = 'boss_lunge';
      blendDur = 0.08;
      const u = t < 15.8 ? ((t - 10.60) / 5.20) * 0.45 : 0.45 + clamp01((t - 15.8) / 3.80) * 0.55;
      sampleCineTrack(boss, BOSS_LUNGE_TRACK, u, this.workBossPose);
    } else {
      clipId = 'boss_standoff';
      blendDur = 0.06;
      sampleCineTrack(boss, BOSS_STANDOFF_TRACK, clamp01((t - 19.60) / 1.55), this.workBossPose);
    }

    this.workBossPose.yaw = r.yaw;
    applyBreathOverlay(this.workBossPose, t + 1.1, { amp: 0.9, sway: t >= 21.1 ? 0.20 : 0 });

    const gust = t >= 1.55 && t <= 21.3 ? 1.45 : 0.7;
    this.bossCtrl.apply(boss, clipId, this.workBossPose, t, {
      blendDur,
      exitWeight,
      clothEnv: {
        wind: V3(-4.8 * gust, 0.2, 1.2 * gust),
        updraft: t >= 15.5 && t <= 19.6 ? 1.8 : 0.3,
        airborne: t >= 15.5 && t <= 19.5,
        gustAmp: gust,
      },
    });
  }

  dispose() {
    this.needleBatch.dispose();
    this.group.parent?.remove(this.group);
  }
}
