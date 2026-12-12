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

// Stylish athletic 3/4 side-angled baseball slide: hips & chest stay strictly ABOVE y >= +0.30m (ZERO cobblestone ground-clip!)
// while bamboo hat crown stays <= 1.32m -> >= +0.46m unmistakable open air below 1.78m Tavern Archway beam!
const HERO_DEEP_SLIDE_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.012, head: 0.008, armL: 0.025, armR: 0.03, foreL: 0.045, foreR: 0.05 },
  keys: [
    {
      t: 0.0, // Fast low crouch entry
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
      t: 0.13, // Athletic 3/4 baseball slide — full silhouette (back, red sash, blade, legs) cleanly ABOVE cobblestones, hat <= 1.32m!
      pose: {
        bodyPos: [0, -0.36, 0.08],
        bodyRot: [-0.56, -0.34, -0.14],
        hipOff: [0, -0.02, 0],
        rot: {
          hips: [-0.10, -0.22, -0.06], spine: [-0.12, 0.16, 0.08], chest: [-0.10, 0.18, 0.06], head: [0.36, 0.16, 0.08],
          legL: [-0.96, 0, 0.12], shinL: [0.22, 0, 0], footL: [0.44, 0, 0],
          legR: [-0.24, 0, -0.28], shinR: [1.68, 0, 0], footR: [0.36, 0, 0],
          armL: [0.54, 0.36, 0.70], foreL: [-0.32, 0, 0],
          armR: [0.78, -0.46, -0.60], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.42, -1.26, 0.30],
      },
    },
    {
      t: 0.78, // Hold athletic 3/4 slide cleanly ALL THE WAY PAST the 1.78m tavern beam before rising!
      pose: {
        bodyPos: [0, -0.34, 0.10],
        bodyRot: [-0.50, -0.28, -0.10],
        hipOff: [0, -0.02, 0.02],
        rot: {
          hips: [-0.08, -0.18, -0.04], spine: [-0.10, 0.14, 0.06], chest: [-0.08, 0.16, 0.04], head: [0.32, 0.14, 0.06],
          legL: [-1.04, 0, 0.10], shinL: [0.44, 0, 0], footL: [0.32, 0, 0],
          legR: [-0.06, 0, -0.24], shinR: [1.56, 0, 0], footR: [0.42, 0, 0],
          armL: [0.34, 0.28, 0.62], foreL: [-0.46, 0, 0],
          armR: [0.86, -0.38, -0.52], foreR: [-0.26, 0, 0],
        },
        bladeAim: [-0.54, -1.04, 0.22],
      },
    },
    {
      t: 0.90, // Crisp drive up AFTER fully clearing the overhanging tavern beam
      pose: {
        ground: { hipDrop: 0.36, hipZ: 0.18, footLZ: 0.44, footRZ: -0.42, liftR: 0.16, toeR: 0.54 },
        rot: {
          hips: [0.30, -0.22, 0.04], spine: [0.38, 0.16, -0.03], chest: [0.32, 0.18, -0.03], head: [-0.32, -0.04, 0],
          armL: [-0.60, 0.18, 0.32], foreL: [-1.10, 0, 0],
          armR: [1.02, -0.24, -0.30], foreR: [-0.26, 0, 0],
        },
        bladeAim: [-0.98, -0.20, 0.10],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.14, footLZ: -0.44, footRZ: 0.48, liftL: 0.20, toeL: 0.52 },
        rot: {
          hips: [0.26, 0.22, -0.04], spine: [0.34, -0.16, 0.03], chest: [0.28, -0.20, 0.03], head: [-0.28, 0.04, 0],
          armL: [0.80, 0.18, 0.30], foreL: [-1.22, 0, 0],
          armR: [0.78, -0.24, -0.28], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.84, -0.26, 0.12],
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
  s1Glacier: BaimenHazardAnchor;
  s1Breach: BaimenHazardAnchor;
  s1Pillar: BaimenHazardAnchor;
  s2Tavern: BaimenHazardAnchor;
  s2Cart: BaimenHazardAnchor;
  s2Balcony: BaimenHazardAnchor;
  s2Lintel: BaimenHazardAnchor;
  s2QuayLip: BaimenHazardAnchor;
  s3Barge0: BaimenHazardAnchor;
  s3IceFloe: BaimenHazardAnchor;
  s3BridgeBeam: BaimenHazardAnchor;
  s3BossClash: BaimenHazardAnchor;
  s3Barge1: BaimenHazardAnchor;
  s3Barge2: BaimenHazardAnchor;
  s4Raft1: BaimenHazardAnchor;
  s4Raft2: BaimenHazardAnchor;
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
  private beat3MashStep = 0;
  private beat4GatherT = 0;
  private beat4SlashFired = false;
  private hurtTimer = 0;
  private hurtDur = 0.36;
  private dodgeFxMask = 0;
  private slideSprayT = 0;
  private breachGeyserT = 0;
  private lastStepIdx = -1;
  private jumpAge = 1;
  private dashAge = 1;
  private slashAge = 1;

  setRunningActions(jumpAge: number, dashAge: number, slashAge: number) {
    this.jumpAge = jumpAge;
    this.dashAge = dashAge;
    this.slashAge = slashAge;
  }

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
    this.beat3MashStep = 0;
    this.beat4GatherT = 0;
    this.beat4SlashFired = false;
    this.hurtTimer = 0;
    this.dodgeFxMask = 0;
    this.slideSprayT = 0;
    this.breachGeyserT = 0;
    this.lastStepIdx = -1;
    this.setRunningActions(1, 1, 1);
    this.outcomes.beat1Hit = null;
    this.outcomes.beat2Hit = null;
    this.outcomes.beat3Hit = null;
    this.outcomes.beat4Hit = null;
    this.needleBatch.reset();
    this.needleBatch.commit();
  }

  /** Snap ONLY cloth/ribbon physics across stage-switch cuts (NEVER wipes activeClip into idle entry blend!). */
  snapClothOnCut() {
    this.heroCtrl.cloth.reset();
    this.bossCtrl.cloth.reset();
  }

  /** Quick tactile dodge/vault beat feedback inside high-density chase combo clusters! */
  onQuickDodgeResolve(kind: 'jump' | 'dash', hit: boolean, heroPos: THREE.Vector3) {
    if (hit) {
      if (kind === 'jump') {
        dustBlocks(heroPos.clone().setY(0.05), 6);
        this.waterSplash.emitSplash(heroPos.clone().setY(0.08), { count: 10, speed: 3.2, up: 3.8, waterY: 0.02 });
        fxSparks(heroPos.clone().setY(0.45), 0x9cf8d8, 8, 3.6, { life: 0.24 });
        fxAfterimage(heroPos, 1.65, 0x8cf4c8, { life: 0.22 });
        cue('jump', 0.90);
      } else {
        dustBlocks(heroPos.clone().setY(0.05), 7);
        this.waterSplash.emitSplash(heroPos.clone().setY(0.10), { count: 10, speed: 3.4, up: 2.6, spread: 0.42, waterY: 0.02 });
        fxSparks(heroPos.clone().setY(0.75), 0x8ad8ff, 8, 4.0, { life: 0.24 });
        fxAfterimage(heroPos, 1.65, 0x74d8ff, { life: 0.22 });
        cue('dash', 0.92);
      }
      shake(0.14 * TUNE.shake);
    } else {
      this.triggerMissHurt(heroPos);
    }
  }

  /** Multi-tap rapid katana cleave steps during Stage-3 Stone Bridge 7-blade storm (J -> J -> J)! */
  onBeat3MashStep(step: number, hero: BattleActor | null, heroPos: THREE.Vector3) {
    this.beat3MashStep = Math.max(this.beat3MashStep, step);
    if (step >= 3) return; // Final step fires full fireBeat3NeedleShatter via onBeatResolve(2, true)!
    const sign = step === 1 ? 1 : -1;
    const hitPt = V3(heroPos.x + sign * 0.65, 1.18, heroPos.z + 1.20);
    this.iceFx.burstShards(hitPt, {
      count: 9, speed: 4.2, up: 2.4, spread: 0.65, size: 0.08, floorY: 0.04,
      dir: V3(sign * 1.4, 0.45, 2.4),
    });
    fxSparks(hitPt, 0xdcf8ff, 11, 5.2, { life: 0.28 });
    fxRing(hitPt, 0x8ae8ff, 1.75, { life: 0.26, width: 0.18, fill: 0.06 });
    if (hero) {
      slashArc.scaledLine({
        a: heroPos.clone().add(V3(-sign * 1.25, 0.96, 0.55)),
        b: heroPos.clone().add(V3( sign * 1.25, 1.42, 2.05)),
        palette: step === 1 ? 'ice' : 'iai',
        cubeSize: 0.23,
        life: 0.30,
        hdrMul: 1.35,
      });
      fxAfterimage(heroPos, 1.68, 0x9ceeff, { life: 0.20 });
    }
    cue(step === 1 ? 'swingHeavy' : 'hitIai', 0.92);
    cue('iceShatter', 0.78);
    shake(0.20 * TUNE.shake);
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
    // Stage 3 Han Stone Arch Bridge: Liu Bai sprints straight South (+Z) toward Feng Han (0, 0, +114.6) -> shatter erupts directly ahead-South!
    const hitPt = V3(heroPos.x, 1.18, heroPos.z + 1.35);
    this.iceFx.burstShards(hitPt, {
      count: 20, speed: 4.8, up: 2.6, spread: 0.78, size: 0.085, floorY: 0.04,
      dir: V3(0.0, 0.55, 3.0),
    });
    fxChips(hitPt, ICE_SHARD_COLS, 9);
    fxFlare(hitPt, 0xd8f8ff, 3.2, 0.30);
    fxRing(hitPt, 0x9ceeff, 2.6, { life: 0.38, width: 0.24, fill: 0.09 });
    fxSparks(hitPt, 0xe8fbff, 16, 5.8, { life: 0.38 });
    if (hero) {
      slashArc.scaledLine({
        a: heroPos.clone().add(V3(-1.35, 1.12, 0.45)),
        b: heroPos.clone().add(V3( 1.35, 1.28, 2.35)),
        palette: 'iai',
        cubeSize: 0.28,
        life: 0.44,
        hdrMul: 1.4,
      });
      slashArc.scaledLine({
        a: heroPos.clone().add(V3(-1.05, 1.20, 0.75)),
        b: heroPos.clone().add(V3( 1.05, 1.24, 2.85)),
        palette: 'ice',
        cubeSize: 0.24,
        life: 0.40,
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

    // 2) Stage 3 Han Stone Arch Bridge ★ Beat 3 SLASH (12.66..13.72s): Feng Han stands DEAD AHEAD on the bridge launching a blinding 7-ice-blade storm!
    if (t >= 12.66 && t <= 13.72 && !this.beat3Shattered) {
      const u = clamp01((t - 12.66) / 0.72); // Arrives at exact chest plane right at t = 13.38s!
      const sx = bossPos.x, sy = bossPos.y + 1.42, sz = bossPos.z;
      const clash = hazards?.s3BossClash;
      const tx = clash ? clash.x : heroPos.x;
      const tz = clash ? clash.z : heroPos.z + 0.6;
      const rX = clash ? clash.rightX : -1;
      const rZ = clash ? clash.rightZ : 0;
      const fX = clash ? clash.fwdX : 0;
      const fZ = clash ? clash.fwdZ : 1;
      const ty = 1.15;
      for (let k = -3; k <= 3; k++) {
        if (this.beat3MashStep >= 1 && Math.abs(k) >= 3) continue;
        if (this.beat3MashStep >= 2 && Math.abs(k) >= 2) continue;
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

    // Beat 4 qi gather spiral particles while holding 藏锋 charge (16.88..17.62s)
    if (t >= 16.88 && t < 17.62) {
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

    // Tactile wet-stone boot splash on every real grounded foot-strike during zero-slip sprint across all 4 stages!
    const dist = heroRoute.dist ?? 0;
    const inGroundedSprint = t >= 1.18 && t < 16.88
      && !(t >= 2.44 && t < 2.94)
      && !(t >= 5.06 && t < 5.96)
      && !(t >= 6.76 && t < 7.26)
      && !(t >= 8.94 && t < 9.76)
      && !(t >= 10.02 && t < 10.42)
      && !(t >= 10.76 && t < 11.98)
      && !(t >= 12.28 && t < 12.78)
      && !(t >= 14.18 && t < 15.80)
      && !(t >= 16.02 && t < 16.88);
    if (inGroundedSprint && !heroRoute.airborne && !opts.frozen) {
      const stepIdx = Math.floor(dist / 1.14);
      if (stepIdx > this.lastStepIdx && this.lastStepIdx >= 0) {
        this.waterSplash.emitSplash(V3(heroRoute.x, 0.05, heroRoute.z), {
          count: 3, speed: 1.8, up: 1.5, spread: 0.18, waterY: 0.01,
        });
      }
      this.lastStepIdx = stepIdx;
    }

    // ==================================================== 4-Stage Multi-Environment Causal Setpiece FX
    // STAGE 1: White Gate Tower NE Ice-Dam Breach -> Straight South Gatehouse Escape (0.00..4.65s)
    if (t >= 0.78 && t < 4.65) this.fireOnce(0, () => {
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
    if (t >= 1.56 && t < 4.65 && hz) this.fireOnce(1, () => {
      const b = hz.s1Glacier;
      const bx = b.x + b.outX * 1.10, bz = b.z + b.outZ * 1.10;
      this.iceFx.burstShards(V3(bx, 0.65, bz), { count: 14, speed: 4.0, up: 3.0, spread: 0.70, size: 0.09, floorY: 0.04 });
      dustBlocks(V3(bx, 0.12, bz), 8);
      cue('iceShatter', 0.80);
      shake(0.24 * TUNE.shake);
    });
    if (t >= 2.05 && t <= 3.25 && hz) {
      this.breachGeyserT -= dt;
      if (this.breachGeyserT <= 0) {
        this.breachGeyserT = 0.14;
        const eb = hz.s1Breach;
        this.waterSplash.emitSplash(V3(eb.x, 0.14, eb.z), { count: 6, speed: 2.4, up: 4.2, spread: 0.85, waterY: 0.02 });
      }
      this.fireOnce(2, () => {
        const eb = hz.s1Breach;
        fxRing(V3(eb.x, 0.08, eb.z), 0x9ceeff, 2.4, { life: 0.45, width: 0.24, fill: 0.08 });
        cue('splash', 0.84);
      });
    }
    if (t >= 3.25 && t < 4.65 && hz) this.fireOnce(3, () => {
      const p = hz.s1Pillar;
      const px = p.x + p.outX * 1.05, pz = p.z + p.outZ * 1.05;
      dustBlocks(V3(px, 0.14, pz), 10);
      this.waterSplash.emitSplash(V3(px, 0.6, pz), { count: 10, speed: 3.4, up: 3.2, spread: 0.8, waterY: 0.02 });
      cue('boom', 0.74);
      shake(0.28 * TUNE.shake);
    });

    // STAGE 2: Flooded Xiapi Market Street Canyon (4.65..10.40s, continuous +Z!)
    // ★ Beat 1 Setup: Feng Han perches on left (+X) inn balcony & slashes the 2-storey Xiapi Timber Tavern Archway cables (4.92s -> slams 5.26s!)
    if (t >= 4.92 && t < 10.40 && hz) this.fireOnce(4, () => {
      const tv = hz.s2Tavern;
      slashArc.scaledLine({
        a: V3(tv.x + 4.2, 4.1, tv.z - 0.8),
        b: V3(tv.x - 3.6, 1.8, tv.z + 0.8),
        palette: 'ice',
        cubeSize: 0.34,
        life: 0.46,
        hdrMul: 1.55,
      });
      fxFlare(V3(tv.x, 3.0, tv.z), 0xffc864, 3.2, 0.34);
      cue('swingHeavy', 0.95);
    });
    if (t >= 5.26 && t < 10.40 && hz) this.fireOnce(5, () => {
      const tv = hz.s2Tavern;
      dustBlocks(V3(tv.x, 0.20, tv.z), 14);
      this.waterSplash.emitSplash(V3(tv.x, 1.35, tv.z), { count: 16, speed: 4.2, up: 3.4, spread: 2.2, waterY: 0.04 });
      fxRing(V3(tv.x, 0.12, tv.z), 0xffb864, 3.6, { life: 0.46, width: 0.26, fill: 0.08 });
      cue('boom', 0.96);
      shake(0.42 * TUNE.shake);
    });
    if (!opts.frozen && t >= 5.22 && t <= 5.88 && this.outcomes.beat1Hit !== false) {
      this.slideSprayT -= dt;
      if (this.slideSprayT <= 0) {
        this.slideSprayT = 0.08;
        this.waterSplash.emitSplash(heroWorldPos.clone().setY(0.12), { count: 8, speed: 3.2, up: 2.8, spread: 0.40, waterY: 0.02 });
      }
    }
    // Contact occurs on the rising edge, before the centre of mass clears.
    if (t >= 6.92 && t < 10.40 && hz) this.fireOnce(6, () => {
      const ct = hz.s2Cart;
      if (Math.abs(heroRoute.x - ct.x) < .56) {
        fxSparks(V3(ct.x + .86, .86, ct.z + .10), 0xffd078, 6, 2.6, { life: .19 });
        cue('clack', .44);
      }
    });
    // Collapsing Left (+X) Inn Balcony slam (7.75s)
    if (t >= 7.75 && t < 10.40 && hz) this.fireOnce(7, () => {
      const bl = hz.s2Balcony;
      dustBlocks(V3(bl.x + 1.4, 0.18, bl.z), 12);
      this.waterSplash.emitSplash(V3(bl.x + 1.4, 0.9, bl.z), { count: 14, speed: 3.6, up: 3.4, spread: 1.0, waterY: 0.02 });
      cue('boom', 0.80);
      shake(0.32 * TUNE.shake);
    });
    // Fallen Street Crossbeam slam (8.32s) + landing roll splash (9.40s)
    if (t >= 8.32 && t < 10.40 && hz) this.fireOnce(8, () => {
      const lt = hz.s2Lintel;
      dustBlocks(V3(lt.x, 0.14, lt.z), 10);
      cue('boom', 0.68);
      shake(0.26 * TUNE.shake);
    });
    if (t >= 9.40 && t < 10.40) this.fireOnce(9, () => {
      dustBlocks(V3(heroRoute.x, 0.05, heroRoute.z), 8);
      this.waterSplash.emitSplash(V3(heroRoute.x, 0.08, heroRoute.z), { count: 8, speed: 2.8, up: 2.5, waterY: 0.02 });
    });

    // STAGE 3: Frozen Si River Gorge & Shattered Han Stone Arch Viaduct (10.40..15.80s)
    // ★ Beat 2 JUMP: Giant Glowing Cyan River Ice Floe impact (11.45s!)
    if (t >= 10.65 && t < 15.80 && hz) this.fireOnce(10, () => {
      const fl = hz.s3IceFloe;
      fxRing(V3(fl.x, 0.02, fl.z), 0xc4f4ff, 2.8, { life: 0.56, width: 0.28, fill: 0.08 });
      this.waterSplash.emitSplash(V3(fl.x, 0.08, fl.z), { count: 14, speed: 3.2, up: 4.0, spread: 1.0, waterY: -0.25 });
      cue('splash', 0.85);
    });
    if (t >= 11.45 && t < 15.80 && hz) this.fireOnce(11, () => {
      const fl = hz.s3IceFloe;
      this.waterSplash.emitSplash(V3(fl.x, 0.08, fl.z), { count: 18, speed: 4.0, up: 4.6, spread: 1.1, waterY: -0.25 });
      this.iceFx.burstShards(V3(fl.x, 0.18, fl.z), { count: 12, speed: 3.4, up: 2.6, spread: 0.85, size: 0.08, floorY: -0.20 });
      fxRing(V3(fl.x, 0.04, fl.z), 0xc4f4ff, 2.4, { life: 0.46, width: 0.24, fill: 0.07 });
      cue('splash', 0.94);
    });
    // Stone strikes only once, on the actual drop. The dust trails the
    // slab. Her palm catches the capstone before her legs clear the gap.
    if (t >= 12.42 && t < 15.80 && hz) this.fireOnce(12, () => {
      const bb = hz.s3BridgeBeam;
      dustBlocks(V3(bb.x, .12, bb.z), 9);
    });
    if (t >= 12.44 && t < 15.80 && hz) this.fireOnce(13, () => {
      const bb = hz.s3BridgeBeam;
      if (Math.abs(heroRoute.x - bb.x) < .56) {
        fxSparks(V3(bb.x + .86, .88, bb.z + .10), 0xc8f4ff, 6, 2.6, { life: .19 });
      }
    });
    // ★ Beat 3 SLASH: Feng Han lands dead-center on bridge & unleashes 7-blade frost storm North toward Liu Bai (12.66s!)
    if (t >= 12.66 && t < 15.80) this.fireOnce(14, () => {
      fxFlare(V3(bossRoute.x, bossRoute.y + 1.48, bossRoute.z), 0xb2f4ff, 3.2, 0.36);
      slashArc.scaledLine({
        a: V3(bossRoute.x - 1.6, 1.35, bossRoute.z - 0.5),
        b: V3(bossRoute.x + 1.6, 1.15, bossRoute.z - 1.2),
        palette: 'ice',
        cubeSize: 0.28,
        life: 0.42,
        hdrMul: 1.45,
      });
      cue('iceShatter', 0.78);
    });
    if (!opts.qteActive && t >= 13.38 && t <= 13.80 && !this.beat3Shattered) {
      this.fireBeat3NeedleShatter(hero, heroWorldPos);
    }
    // River War-Barges 1 & 2 boot touchdown splashes (14.74s & 15.28s)
    if (t >= 14.74 && t < 15.80 && hz) this.fireOnce(15, () => {
      const b1 = hz.s3Barge1;
      this.waterSplash.emitSplash(V3(b1.x, 0.06, b1.z), { count: 14, speed: 3.4, up: 3.8, spread: 0.9, waterY: -0.25 });
      fxRing(V3(b1.x, 0.02, b1.z), 0xb8eeff, 2.0, { life: 0.42, width: 0.22, fill: 0.06 });
      cue('splash', 0.84);
    });
    if (t >= 15.28 && t < 15.80 && hz) this.fireOnce(16, () => {
      const b2 = hz.s3Barge2;
      this.waterSplash.emitSplash(V3(b2.x, 0.06, b2.z), { count: 14, speed: 3.4, up: 3.8, spread: 0.9, waterY: -0.25 });
      fxRing(V3(b2.x, 0.02, b2.z), 0xb8eeff, 2.0, { life: 0.42, width: 0.22, fill: 0.06 });
      cue('splash', 0.84);
    });

    // STAGE 4: Return to Flooded White Gate Tower Drum Dais (15.80..20.60s)
    if (t >= 16.22 && hz) this.fireOnce(17, () => {
      const rf = hz.s4Raft1;
      this.waterSplash.emitSplash(V3(rf.x, 0.06, rf.z), { count: 12, speed: 3.2, up: 3.6, spread: 0.7, waterY: -0.1 });
      fxRing(V3(rf.x, 0.02, rf.z), 0xb8eeff, 1.6, { life: 0.40, width: 0.20, fill: 0.06 });
      cue('splash', 0.82);
    });
    if (t >= 16.56 && hz) this.fireOnce(18, () => {
      const rf = hz.s4Raft2;
      this.waterSplash.emitSplash(V3(rf.x, 0.06, rf.z), { count: 12, speed: 3.2, up: 3.6, spread: 0.7, waterY: -0.1 });
      fxRing(V3(rf.x, 0.02, rf.z), 0xb8eeff, 1.6, { life: 0.40, width: 0.20, fill: 0.06 });
      cue('splash', 0.82);
    });
    if (!opts.qteActive && t >= 17.62 && t <= 18.08 && !this.beat4SlashFired) {
      this.fireBeat4WaveSplitSlash(hero, heroWorldPos);
    }

    // Smooth exit blend over last 0.35s back into gameplay idle (zero pop!)
    const exitStart = shiftDur - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);

    if (hero && opts.frozen) {
      this.applyHeroPose(t, hero, heroRoute, exitWeight, true);
    }
    if (boss) {
      this.applyBossPose(t, boss, bossRoute, exitWeight, !!opts.frozen);
    }
  }

  /** Called from host.setHeroScriptPose right after hero.a.update(dt) so CineActing owns hero bones cleanly. */
  applyHeroFrame(
    t: number,
    hero: BattleActor,
    heroRoute: { x: number; y: number; z: number; yaw: number; speed?: number; dist?: number; curv?: number; airborne?: boolean },
    shiftDur = 20.60,
    frozen = false,
  ) {
    const exitStart = shiftDur - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
    this.applyHeroPose(t, hero, heroRoute, exitWeight, frozen);
  }

  private applyHeroPose(
    t: number,
    hero: BattleActor,
    r: { x: number; y: number; z: number; yaw: number; speed?: number; dist?: number; curv?: number; airborne?: boolean },
    exitWeight: number,
    instant = false,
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

    if (t < 1.18) {
      clipId = 'chase_pushoff';
      blendDur = 0.08;
      const u = t < 0.72 ? (t / 0.72) * 0.25 : 0.25 + ((t - 0.72) / 0.46) * 0.75;
      sampleCineTrack(hero, CHASE_PUSHOFF_TRACK, clamp01(u), this.workHeroPose);
    } else if (t >= 2.44 && t < 2.94) {
      // Stage 1: Athletic hurdle over collapsed East Spillway Breach (peak 2.68s)
      clipId = 's1_breach_hurdle';
      blendDur = 0.05;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 2.44) / 0.50), this.workHeroPose);
    } else if (t >= 5.06 && t < 5.96) {
      // Stage 2 ★ Beat 1 DASH: Deep low baseball slide (hat crown <= 0.92m -> >= 0.62m visible air gap under 1.56m Tavern Archway!)
      clipId = 'beat1_slide';
      blendDur = 0.04;
      sampleCineTrack(hero, HERO_DEEP_SLIDE_TRACK, clamp01((t - 5.06) / 0.90), this.workHeroPose);
    } else if (t >= 6.81 && t < 7.31) {
      // Stage 2: One-hand parkour vault cleanly over skidding Ox-Cart (u=0.34 apex lands EXACTLY at 6.98s -> >= 0.45m boot clearance!)
      clipId = 's2_cart_vault';
      blendDur = 0.04;
      airborne = t >= 6.86 && t <= 7.24;
      sampleCineTrack(hero, CHASE_VAULT_TRACK, clamp01((t - 6.81) / 0.50), this.workHeroPose);
    } else if (t >= 8.94 && t < 9.40) {
      // Stage 2: High athletic hurdle over fallen street crossbeam (peak 9.18s, >= 0.65m boot clearance!)
      clipId = 's2_lintel_hurdle';
      blendDur = 0.04;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 8.94) / 0.46), this.workHeroPose);
    } else if (t >= 9.40 && t < 9.76) {
      // Stage 2: Shoulder half-roll on flooded street cobblestones -> sprint toward waterfront quay cliff!
      clipId = 's2_lintel_roll';
      blendDur = 0.04;
      sampleCineTrack(hero, CHASE_ROLL_SPRINT_TRACK, clamp01((t - 9.40) / 0.36), this.workHeroPose);
    } else if (t >= 10.02 && t < 10.42) {
      // Stage 2 -> Stage 3: Soaring cliff-edge plunge off shattered Xiapi Waterfront Quay!
      clipId = 's2_quay_plunge';
      blendDur = 0.05;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 10.02) / 0.40), this.workHeroPose);
    } else if (t >= 10.76 && t < 11.45) {
      // Stage 3 ★ Beat 2a JUMP: Launch off broken river pier -> soar +1.35m across churning Si River rapids!
      clipId = 'beat2_river_leap';
      blendDur = 0.05;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 10.76) / 0.69), this.workHeroPose);
    } else if (t >= 11.45 && t < 11.98) {
      // Stage 3 ★ Beat 2b: Touchdown dead-center on Giant Glowing Cyan River Ice Floe -> rebound onto Stone Arch Bridge!
      clipId = 'beat2_floe_step';
      blendDur = 0.05;
      airborne = t >= 11.58 && t <= 11.92;
      sampleCineTrack(hero, CHASE_FLOE_STEP_TRACK, clamp01((t - 11.45) / 0.53), this.workHeroPose);
    } else if (t >= 12.33 && t < 12.83) {
      // Stage 3: One-hand parkour vault over fallen bridge stone crossbeam (u=0.34 apex lands EXACTLY at 12.50s -> >= 0.45m boot clearance!)
      clipId = 's3_bridge_vault';
      blendDur = 0.04;
      airborne = t >= 12.38 && t <= 12.75;
      sampleCineTrack(hero, CHASE_VAULT_TRACK, clamp01((t - 12.33) / 0.50), this.workHeroPose);
    } else if (t >= 14.18 && t < 14.74) {
      // Stage 3: Leap off collapsing North end of stone bridge -> War-Barge 1 (14.74s)
      clipId = 's3_bridge_off_leap';
      blendDur = 0.05;
      airborne = true;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 14.18) / 0.56), this.workHeroPose);
    } else if (t >= 14.74 && t < 15.28) {
      // Stage 3: Pitching War-Barge 1 dip -> rebound leap -> War-Barge 2 (15.28s)
      clipId = 's3_barge1_step';
      blendDur = 0.05;
      airborne = t >= 14.86 && t <= 15.22;
      sampleCineTrack(hero, CHASE_FLOE_STEP_TRACK, clamp01((t - 14.74) / 0.54), this.workHeroPose);
    } else if (t >= 15.28 && t < 15.96) {
      // Zone 3 -> Zone 4: Pitching War-Barge 2 explosive vault CLEANLY OVER Ruined North Water-Gate Arch Sill onto dry North Bridgehead Pier!
      clipId = 's3_barge2_launch';
      blendDur = 0.05;
      airborne = t >= 15.40 && t <= 15.90;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 15.28) / 0.68), this.workHeroPose);
    } else if (t >= 16.12 && t < 16.50) {
      // Zone 4: Leap off dry North Bridgehead Pier onto real floating North Ice Floe #0 (0.0, P2_OFFSET_Z - 8.5)!
      clipId = 's4_floe0_leap';
      blendDur = 0.05;
      airborne = t >= 16.18 && t <= 16.44;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01((t - 16.12) / 0.38), this.workHeroPose);
    } else if (t >= 16.50 && t < 16.92) {
      // Zone 4: Rebound off North Ice Floe #0 -> Central Octagonal River Pavilion touchdown!
      clipId = 's4_floe0_step';
      blendDur = 0.05;
      airborne = t >= 16.60 && t <= 16.86;
      sampleCineTrack(hero, CHASE_FLOE_STEP_TRACK, clamp01((t - 16.50) / 0.42), this.workHeroPose);
    } else if (t < 16.92) {
      // PURE ZERO-SLIP 3D KINEMATIC SPRINT + UPPER-BODY WEAVE / RUNNING-CLEAVE / HURT LAYERING!
      clipId = 'chase_sprint';
      blendDur = 0.03;
      let weaveSign = 0;
      let weaveAmt = 0;
      if (t >= 1.58 && t < 2.24) {
        weaveSign = -1;
        weaveAmt = Math.sin(clamp01((t - 1.58) / 0.66) * Math.PI);
      } else if (t >= 3.28 && t < 3.92) {
        weaveSign = -1;
        weaveAmt = Math.sin(clamp01((t - 3.28) / 0.64) * Math.PI);
      } else if (t >= 7.78 && t < 8.48) {
        // Stage 2 (running +Z): Lean RIGHT (-X) away from collapsing left (+X) 2nd-storey inn balcony!
        weaveSign = -1;
        weaveAmt = Math.sin(clamp01((t - 7.78) / 0.70) * Math.PI);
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
      if (t >= 13.02 && t < 13.88 && this.hurtTimer <= 0) {
        // Stage 3 ★ Beat 3 SLASH (3-tap rapid cleave!): rapid triple katana slashes shattering Feng Han's 7-blade storm wave-by-wave!
        const slashU = t < 13.42 ? (((t - 13.02) * 3.2) % 1.0) : clamp01((t - 13.42) / 0.46);
        overlayRunningSlash(this.workHeroPose, slashU);
      }
      if (this.hurtTimer > 0) {
        overlayRunningHurt(this.workHeroPose, 1.0 - this.hurtTimer / this.hurtDur);
      }
    } else if (t < 17.60) {
      // Stage 4: Spraying skid-turn East -> coiled 藏锋 iaijutsu crouch facing 3.6m Tsunami Wall & plunging Boss!
      clipId = 'chase_skid_turn';
      blendDur = 0.06;
      sampleCineTrack(hero, CHASE_SKID_TURN_TRACK, clamp01((t - 16.92) / 0.68), this.workHeroPose);
    } else {
      // Stage 4: ★ Beat 4 Golden Wave-Split draw-slash -> iconic standoff guard in Freeze Frame!
      clipId = 'beat4_split';
      blendDur = 0.04;
      sampleCineTrack(hero, HERO_SPLIT_IAI_TRACK, clamp01((t - 17.60) / 1.15), this.workHeroPose);
    }

    // Blend live input back to the authored contacts. Keep both hands on the
    // cart and the low silhouette underneath the tavern lintel.
    if (clipId === 'chase_sprint') {
      if (this.jumpAge < 0.74) {
        clipId = 'running_jump';
        airborne = true;
        sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, this.jumpAge / 0.74, this.workHeroPose);
      } else if (this.dashAge < 0.48) {
        clipId = 'running_dash';
        sampleCineTrack(hero, HERO_DASH_TRACK, this.dashAge / 0.48, this.workHeroPose);
      }
    }
    if (this.slashAge < 0.38 && t > 1.18 && t < 16.85 && clipId !== 'beat1_slide' && !clipId.includes('vault')) {
      overlayRunningSlash(this.workHeroPose, this.slashAge / 0.38);
    }
    // The path already supplies the ballistic arc. Keep the small vertical
    // accent from the supporting hand without adding a second whole jump.
    if (clipId === 's2_cart_vault' || clipId === 's3_bridge_vault') {
      this.workHeroPose.bodyPos[1] *= .28;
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
      instant,
      clothEnv: {
        wind: V3(windX, 0.24 + Math.min(0.48, spd * 0.055), windZ),
        updraft: airborne ? 1.8 : (t >= 17.55 && t <= 18.45 ? 2.6 : 0.25),
        airborne,
        gustAmp: Math.min(1.15, gust * .52 + spd * .032),
        trailUnderBrim: true,
      },
    });
  }

  private applyBossPose(
    t: number,
    boss: BattleActor,
    r: { x: number; y: number; z: number; yaw: number },
    exitWeight: number,
    instant = false,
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
      clipId = 'boss_flick';
      sampleCineTrack(boss, BOSS_FLICK_TRACK, clamp01(t / 1.35), this.workBossPose);
    } else if (t < 12.10) {
      clipId = 'boss_chase_fling';
      const u = ((t - 1.35) * 0.92) % 1.0;
      sampleCineTrack(boss, BOSS_CHASE_FLING_TRACK, u, this.workBossPose);
    } else if (t < 13.45) {
      // Stage 3 ★ Beat 3 Close-Quarters Bridge Ambush: Stands dead-center on Stone Arch Bridge unleashing 7-blade storm!
      clipId = 'boss_fan';
      blendDur = 0.06;
      const u = clamp01((t - 12.20) / 1.22);
      sampleCineTrack(boss, BOSS_FAN_TRACK, u, this.workBossPose);
    } else if (t < 17.60) {
      // Blasted backward off bridge -> surfs tsunami crest -> plunges blade-first DOWN onto White Gate Tower Drum Dais!
      clipId = 'boss_lunge';
      blendDur = 0.07;
      const u = t < 16.70 ? ((t - 13.45) / 3.25) * 0.42 : 0.42 + clamp01((t - 16.70) / 0.90) * 0.58;
      sampleCineTrack(boss, BOSS_LUNGE_TRACK, u, this.workBossPose);
    } else {
      clipId = 'boss_standoff';
      blendDur = 0.06;
      sampleCineTrack(boss, BOSS_STANDOFF_TRACK, clamp01((t - 17.60) / 1.15), this.workBossPose);
    }

    this.workBossPose.yaw = r.yaw;
    applyBreathOverlay(this.workBossPose, t + 1.1, { amp: 0.9, sway: t >= 18.70 ? 0.22 : 0 });

    const gust = t >= 1.18 && t <= 19.65 ? 1.60 : 0.75;
    this.bossCtrl.apply(boss, clipId, this.workBossPose, t, {
      blendDur,
      exitWeight,
      instant,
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
