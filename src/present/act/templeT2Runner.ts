// Ruined Temple Setpiece v3 ("破庙「升」：踩着崩落的大殿冲上云顶")
// 21.40s parkour-spectacle setpiece following setpiece v3 hard rules:
//   0.00..2.00s  Omen & Hall Split (perimeter lightning trace, Shi Lei single-hand overhead summon far north, 3 bolts cleave Main Hall)
//   2.00..4.00s  Liftoff (courtyard tears skyward, temple debris lifts & rotates, Shi Lei's taller rock spire rockets ahead/above, Liu Bai sprints & leaps onto first tilted roof chunk)
//   4.00..15.00s Spiral Parkour Ascent (+44.5m real climb across 11 ascending Han temple debris platforms; every jump has takeoff crouch >=2f, airborne leg tuck/extend, landing cushion >=2f; auto-dodges every ~1.2s; 3 in-motion QTEs: 6.80s Jump over sweeping beam, 9.60s Dash off lightning-warned slab, 12.70s Attack slash-arc splits giant bronze bell into 2 halves with blade kept sheathed!)
//   15.00..17.00s Cloud Punch (leaping through 70..95m volumetric thunderclouds in twin-bolt silhouettes)
//   17.00..19.00s Pillar-Top Standoff (moonlit clifftop altar, side medium shot, 6.65m separation, Liu Bai in coiled sheathed 藏锋 stillness, Shi Lei single-hand overhead thunder gather; QTE #4 hold-release Attack)
//   19.00..20.00s Flash Cross-Cut (single <=3f white flash, <=4f silhouette cross-over, cut to post-cross back-to-back at Phase-2 stands: Liu Bai sheaths blade, Shi Lei's halberd thunder scatters, shoulder armor plates clatter to stone, drops to one knee)
//   20.00..21.40s 1.0s Freeze Frame -> smooth 0.40s lift into Phase-2 combat camera (zero snap, same P2 layout/collisions/stats)
import * as THREE from 'three';
import { V3, camera as worldCamera, lightFocus } from '../engine/world';
import { FLOOR, type ShapePlan, type FloorGrid } from '../asm/roomShape';
import type { Solids, Solid } from './solids';
import type { BattleActor } from '../bestiary/battle';
import { CineShotPlayer, type CineShotImpulse, type CineShotKnot, type CineShotPose } from './cineShot';
import { CINE_LENS } from '../look/cineLens';
import { GRADE } from '../look/post';
import {
  SetpieceQteChain,
  type SetpieceQteHudState,
  type SetpieceQteInputSnap,
  type SetpieceQteMode,
  type SetpieceQteResult,
} from './setpieceQte';
import { DriftingBrickBatch, VoxelBoxBatch, type LightningSystem } from './elementFx';
import { Tele } from './tele';
import type { VolumetricCloudSystem } from '../look/volumetricClouds';
import {
  buildContinuousTempleChaseWorld,
  P2_TEMPLE_OFFSET_Y,
  P2_TEMPLE_OFFSET_Z,
  P2_TEMPLE_CLIFF_LAYOUT,
  type ContinuousTempleWorld,
} from './templeChaseStages';
import {
  buildSpiralDebrisPlatform,
  buildAmbientTempleFragment,
  buildShiLeiRockSpire,
  buildSweepingCrossbeam,
  buildFallingColumn,
  buildSplittableBronzeBell,
  buildHalberdVoxelLightning,
  type DebrisPlatformKind,
  type SplittableBronzeBell,
  type VoxelHalberdLightning,
} from './templeV3Props';
import {
  CineActorController,
  applyBreathOverlay,
  createZeroPose,
  sampleCineTrack,
  sampleZeroSlipSprint,
  overlayRunningHurt,
  CHASE_PUSHOFF_TRACK,
  CHASE_SLIDE_TRACK,
  CHASE_VAULT_TRACK,
  type CinePose,
  type CineTrack,
} from './cineActing';
import { followShadow } from '../scenes/stage';
import { slashArc } from './slashArc';
import { fxAfterimage } from '../fx/skillFx';
import { fxChips, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { dustBlocks } from '../kyoto/ninja_fx';
import { shake } from '../engine/clock';
import { cue, bindSetpieceAudioClock, syncSetpieceAudioEpoch } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { saySetpieceVoice } from '../../audio/voice';
import { TUNE } from './tune';

export type TempleBranchChoice = 'left' | 'right';

export interface TempleRiseSyncState {
  shiftT: number;
  riseDist: number;
  heroY?: number;
  midYOverride?: number;
  brakeOvershootY: number;
  hallSplit: boolean;
  perimeterTrace: boolean;
  fractureRimOn: boolean;
  stokeCrater: boolean;
  punchAmt: number;
  breakout: number;
  skyMood: number;
  stars: number;
  fireGlow: number;
  duskRim: number;
  cloudMode: 'p1' | 'hold' | 'p2';
  cloudY: number;
  rushAmt: number;
  stormRim: number;
  groundReflectAmt: number;
  coldRimOn: boolean;
  holdGlow: number;
  dt: number;
}

export const T2_SHIFT_DUR = 21.40;
const T_HALL_SPLIT = 1.55;
const T_LIFTOFF = 2.00;
const T_SPIRAL_START = 4.00;
const T_CLOUD_ENTER = 15.00;
const T_CLOUD_EXIT = 17.00;
const T_FLASH_START = 19.00;
const T_FLASH_WHITE_END = 19.067; // 2 frames pure white at 30fps
const T_FLASH_END = 19.167;       // +3 frames high-contrast silhouette at 30fps
const T_FREEZE_START = 20.00;
const T_FREEZE_END = 21.00;

const T_QTE1_BEAM = 6.80;
const T_QTE2_BOLT = 9.60;
const T_QTE3_BELL = 12.70;
const T_QTE4_PREP = 17.65;
const T_QTE4_REL = 18.85;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ------------------------------------------------------------------ Forward-Kinematic Hero Pose Tracks (ZERO Arm IK, Blade Quiet/Sheathed!)

/** Takeoff anticipation crouch (hipDrop >= 0.34m, knees deep, arms gathered close, blade quiet along side). */
const HERO_TAKEOFF_COIL_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.12, footLZ: 0.36, footRZ: -0.32, toeR: 0.30 },
        rot: {
          hips: [0.18, -0.10, 0], spine: [0.28, 0.08, 0], chest: [0.22, 0.08, 0], head: [-0.22, 0, 0],
          armL: [0.35, 0.14, 0.24], foreL: [-0.88, 0, 0],
          armR: [0.76, -0.18, -0.24], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.90, -0.24, 0.10],
      },
    },
    {
      t: 0.65,
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.14, footLZ: 0.34, footRZ: -0.34, toeR: 0.48 },
        rot: {
          hips: [0.30, -0.14, 0], spine: [0.38, 0.10, 0], chest: [0.30, 0.12, 0], head: [-0.32, 0, 0],
          armL: [0.68, 0.18, 0.28], foreL: [-0.96, 0, 0],
          armR: [0.88, -0.20, -0.26], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.94, -0.24, 0.10],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.18, footLZ: 0.42, footRZ: -0.44, toeR: 0.60 },
        rot: {
          hips: [0.08, -0.16, 0], spine: [0.16, 0.12, 0], chest: [0.14, 0.12, 0], head: [-0.14, 0, 0],
          armL: [-0.62, 0.16, 0.28], foreL: [-0.82, 0, 0],
          armR: [0.74, -0.22, -0.26], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.86, -0.24, 0.10],
      },
    },
  ],
};

/** Landing cushion absorption (hipDrop peaks at 0.38m immediately on touch -> elastic rebound into stride). */
const HERO_LAND_CUSHION_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.10, footLZ: 0.38, footRZ: -0.28, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.22, -0.08, 0], spine: [0.30, 0.06, 0], chest: [0.24, 0.06, 0], head: [-0.24, 0, 0],
          armL: [0.24, 0.16, 0.34], foreL: [-0.86, 0, 0],
          armR: [0.80, -0.22, -0.28], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.88, -0.24, 0.10],
      },
    },
    {
      t: 0.42,
      pose: {
        ground: { hipDrop: 0.40, hipZ: 0.14, footLZ: 0.42, footRZ: -0.34, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.32, -0.12, 0], spine: [0.40, 0.08, 0], chest: [0.32, 0.10, 0], head: [-0.34, 0, 0],
          armL: [0.54, 0.20, 0.38], foreL: [-0.96, 0, 0],
          armR: [0.92, -0.24, -0.30], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.94, -0.22, 0.10],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.14, footLZ: 0.46, footRZ: -0.40, toeR: 0.42 },
        rot: {
          hips: [0.24, -0.18, 0.03], spine: [0.32, 0.14, -0.02], chest: [0.26, 0.16, -0.02], head: [-0.24, 0, 0],
          armL: [-0.48, 0.16, 0.26], foreL: [-1.06, 0, 0],
          armR: [0.86, -0.20, -0.26], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.90, -0.22, 0.10],
      },
    },
  ],
};

/**
 * Airborne parkour jump arc (u = 0..1):
 *   0.00..0.24 Launch drive (trailing right leg extended, lead knee driving up)
 *   0.24..0.68 Compact mid-air tuck (BOTH knees folded high — unmistakable shin angle tuck!)
 *   0.68..1.00 Landing reach extension (legs straighten downward preparing for impact!)
 */
const HERO_PARKOUR_JUMP_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.018, head: 0.025, armL: 0.03, armR: 0.035, foreL: 0.045, foreR: 0.05 },
  keys: [
    {
      t: 0.0,
      pose: {
        bodyRot: [-0.08, 0, 0],
        rot: {
          hips: [-0.04, -0.14, 0], spine: [0.12, 0.10, 0], chest: [0.10, 0.10, 0], head: [-0.10, 0, 0],
          legL: [-0.98, 0, 0.08], shinL: [1.18, 0, 0], footL: [0.28, 0, 0],
          legR: [0.56, 0, -0.06], shinR: [0.22, 0, 0], footR: [0.58, 0, 0],
          armL: [-0.78, 0.18, 0.30], foreL: [-0.82, 0, 0],
          armR: [0.76, -0.22, -0.28], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.84, -0.26, 0.12],
      },
    },
    {
      t: 0.46, // Peak airborne tuck!
      pose: {
        bodyRot: [0.18, 0, 0.05],
        rot: {
          hips: [0.16, 0.12, -0.04], spine: [0.24, -0.08, 0.04], chest: [0.18, -0.10, 0.04], head: [-0.22, 0.04, 0],
          legL: [-1.26, 0, 0.12], shinL: [1.78, 0, 0], footL: [0.42, 0, 0],
          legR: [-0.88, 0, -0.10], shinR: [1.66, 0, 0], footR: [0.40, 0, 0],
          armL: [-0.24, 0.22, 0.46], foreL: [-0.96, 0, 0],
          armR: [0.88, -0.26, -0.34], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.92, -0.32, 0.14],
      },
    },
    {
      t: 0.78, // Reaching legs down toward next debris chunk!
      pose: {
        bodyRot: [0.10, 0, 0],
        rot: {
          hips: [0.10, 0.04, 0], spine: [0.16, 0, 0], chest: [0.14, 0, 0], head: [-0.14, 0, 0],
          legL: [-0.46, 0, 0.08], shinL: [0.42, 0, 0], footL: [-0.10, 0, 0],
          legR: [-0.14, 0, -0.08], shinR: [0.36, 0, 0], footR: [0.08, 0, 0],
          armL: [0.22, 0.18, 0.38], foreL: [-0.78, 0, 0],
          armR: [0.74, -0.22, -0.30], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.82, -0.26, 0.12],
      },
    },
    {
      t: 1.0,
      pose: {
        bodyRot: [0.06, 0, 0],
        rot: {
          hips: [0.14, 0, 0], spine: [0.22, 0, 0], chest: [0.18, 0, 0], head: [-0.18, 0, 0],
          legL: [-0.52, 0, 0.08], shinL: [0.58, 0, 0], footL: [-0.08, 0, 0],
          legR: [-0.20, 0, -0.08], shinR: [0.48, 0, 0], footR: [0.06, 0, 0],
          armL: [0.34, 0.18, 0.36], foreL: [-0.84, 0, 0],
          armR: [0.78, -0.22, -0.28], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.86, -0.24, 0.10],
      },
    },
  ],
};

/** Mid-air double-jump boost track for QTE #1 (断梁): crisp tight airborne tuck soaring over sweeping beam! */
const HERO_DOUBLE_JUMP_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyRot: [-0.12, 0, 0],
        rot: {
          hips: [-0.04, 0, 0], spine: [0.14, 0, 0], chest: [0.12, 0, 0], head: [-0.14, 0, 0],
          legL: [-1.18, 0, 0.12], shinL: [1.62, 0, 0], footL: [0.36, 0, 0],
          legR: [-0.42, 0, -0.10], shinR: [1.08, 0, 0], footR: [0.34, 0, 0],
          armL: [-0.72, 0.22, 0.42], foreL: [-0.90, 0, 0],
          armR: [0.84, -0.24, -0.32], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.90, -0.28, 0.12],
      },
    },
    {
      t: 0.48,
      pose: {
        bodyRot: [0.34, 0.12, -0.10],
        rot: {
          hips: [0.22, 0.10, -0.06], spine: [0.32, -0.06, 0.04], chest: [0.26, -0.08, 0.04], head: [-0.30, 0, 0],
          legL: [-1.36, 0, 0.14], shinL: [1.92, 0, 0], footL: [0.46, 0, 0],
          legR: [-1.18, 0, -0.12], shinR: [1.84, 0, 0], footR: [0.46, 0, 0],
          armL: [-0.18, 0.24, 0.52], foreL: [-1.02, 0, 0],
          armR: [0.94, -0.28, -0.36], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.96, -0.34, 0.16],
      },
    },
    {
      t: 1.0,
      pose: {
        bodyRot: [0.08, 0, 0],
        rot: {
          hips: [0.12, 0, 0], spine: [0.18, 0, 0], chest: [0.16, 0, 0], head: [-0.16, 0, 0],
          legL: [-0.48, 0, 0.08], shinL: [0.46, 0, 0], footL: [-0.08, 0, 0],
          legR: [-0.18, 0, -0.08], shinR: [0.40, 0, 0], footR: [0.08, 0, 0],
          armL: [0.28, 0.18, 0.36], foreL: [-0.82, 0, 0],
          armR: [0.78, -0.22, -0.28], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.86, -0.26, 0.12],
      },
    },
  ],
};

/** Standoff 17.25..19.00s: Poised upright 藏锋 (sheathed) readiness — hip stays >= 0.64m (hipDrop <= 0.11m, NEVER squatting!), right hand resting on hilt at left hip, blade hidden in scabbard! */
const HERO_STANDOFF_SHEATHED_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.08, hipZ: 0.02, footLZ: 0.24, footRZ: -0.22, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.06, -0.24, 0], spine: [0.10, 0.34, 0], chest: [0.06, 0.28, 0], head: [0.02, -0.26, 0],
          armR: [0.16, 0.28, -0.14], foreR: [-0.94, 0, 0],
          armL: [-0.08, 0.20, 0.14], foreL: [-0.58, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0, // Coils slightly tighter as QTE #4 charge fills while staying tall & poised (hipDrop = 0.11m <= 0.13m!)
      pose: {
        ground: { hipDrop: 0.11, hipZ: 0.04, footLZ: 0.28, footRZ: -0.26, toeR: 0.14, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.08, -0.28, 0], spine: [0.12, 0.40, 0], chest: [0.08, 0.32, 0], head: [0.04, -0.32, 0],
          armR: [0.18, 0.32, -0.12], foreR: [-1.02, 0, 0],
          armL: [-0.06, 0.22, 0.12], foreL: [-0.64, 0, 0],
        },
        bladeAim: [-0.28, 2.45, -1.24],
      },
    },
  ],
};

/** 19.00..19.12s: Blinding horizontal flash-streak silhouette pose! */
const HERO_FLASH_STREAK_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyRot: [0.28, 0, 0],
        rot: {
          hips: [0.26, -0.28, 0], spine: [0.34, 0.24, 0], chest: [0.26, 0.24, 0], head: [-0.28, -0.12, 0],
          legL: [-0.88, 0, 0.10], shinL: [0.94, 0, 0], footL: [0.20, 0, 0],
          legR: [0.68, 0, -0.10], shinR: [0.28, 0, 0], footR: [0.54, 0, 0],
          armL: [0.68, 0.18, 0.32], foreL: [-0.88, 0, 0],
          armR: [0.84, -0.46, -0.46], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-0.36, -1.48, 0.22],
      },
    },
  ],
};

/** 19.12..21.40s: Post-cross back-to-back sheathing flourish -> iconic composed moonlit Freeze Frame! */
const HERO_POSTFLASH_SHEATHE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // Just skidded to a stop behind Shi Lei, blade held low and horizontal out to right
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.06, footLZ: 0.42, footRZ: -0.36, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.10, -0.22, 0], spine: [0.14, 0.18, 0], chest: [0.08, 0.16, 0], head: [-0.10, -0.22, 0],
          armL: [-0.18, 0.24, 0.24], foreL: [-0.66, 0, 0],
          armR: [0.38, -0.34, -0.46], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.62, -1.10, 0.22],
      },
    },
    {
      t: 0.55, // Guiding blade smoothly back along left hip (收刀入鞘!)
      pose: {
        ground: { hipDrop: 0.18, hipZ: 0.04, footLZ: 0.34, footRZ: -0.30, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0.08, -0.26, 0], spine: [0.14, 0.40, 0], chest: [0.08, 0.32, 0], head: [-0.04, -0.32, 0],
          armR: [0.18, 0.28, -0.16], foreR: [-0.96, 0, 0],
          armL: [-0.12, 0.22, 0.16], foreL: [-0.66, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
    {
      t: 1.0, // Poised front-3/4 Freeze Frame (blade clicked home, red blindfold & white ponytail sharp in moonlight!)
      pose: {
        ground: { hipDrop: 0.14, hipZ: 0.02, footLZ: 0.30, footRZ: -0.28, splayL: 0.14, splayR: -0.14 },
        rot: {
          hips: [0.06, -0.20, 0], spine: [0.08, 0.26, 0], chest: [0.06, 0.22, 0], head: [-0.06, -0.28, 0],
          armR: [0.16, 0.24, -0.18], foreR: [-0.88, 0, 0],
          armL: [-0.12, 0.18, 0.18], foreL: [-0.58, 0, 0],
        },
        bladeAim: [-0.28, 2.32, -1.14],
      },
    },
  ],
};

// ------------------------------------------------------------------ Shi Lei Big-Silhouette Single-Hand Pose Tracks (ZERO Arm IK, ZERO Two-Hand Shaft Grip!)

/** Single-hand halberd raised high overhead summoning sky lightning (0..2s omen & 17.2..19.0s standoff thunder gather). */
const SHILEI_ONEHAND_RAISE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, -0.04, 0],
        rot: {
          hips: [0.04, -0.18, 0], spine: [-0.08, -0.12, 0], chest: [-0.08, -0.10, 0], head: [-0.14, 0.12, 0],
          legL: [-0.24, 0, 0.14], shinL: [0.30, 0, 0], legR: [0.20, 0, -0.14], shinR: [0.24, 0, 0],
          armR: [-2.42, 0.12, -0.18], foreR: [-0.20, 0, 0],
          armL: [-0.36, 0.16, 0.34], foreL: [-0.46, 0, 0],
        },
      },
    },
    {
      t: 0.55,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [-0.06, 0.10, 0], spine: [-0.16, 0.08, 0], chest: [-0.12, 0.06, 0], head: [-0.22, -0.06, 0],
          legL: [-0.22, 0, 0.14], shinL: [0.26, 0, 0], legR: [0.18, 0, -0.14], shinR: [0.20, 0, 0],
          armR: [-2.72, 0.06, -0.16], foreR: [-0.14, 0, 0],
          armL: [-0.62, 0.18, 0.44], foreL: [-0.42, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, -0.06, 0],
        rot: {
          hips: [0.06, -0.08, 0], spine: [-0.10, -0.06, 0], chest: [-0.08, -0.04, 0], head: [-0.16, 0.06, 0],
          legL: [-0.26, 0, 0.16], shinL: [0.34, 0, 0], legR: [0.22, 0, -0.16], shinR: [0.26, 0, 0],
          armR: [-2.62, 0.08, -0.18], foreR: [-0.18, 0, 0],
          armL: [-0.48, 0.16, 0.38], foreL: [-0.48, 0, 0],
        },
      },
    },
  ],
};

/** Big sweeping single-hand halberd waves atop his taller rock spire calling down lightning (4..17s). */
const SHILEI_SPIRE_COMMAND_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, -0.02, 0],
        rot: {
          hips: [-0.04, -0.34, 0], spine: [-0.12, -0.26, 0], chest: [-0.08, -0.20, 0], head: [-0.16, 0.24, 0],
          legL: [-0.26, 0, 0.16], shinL: [0.34, 0, 0], legR: [0.22, 0, -0.16], shinR: [0.26, 0, 0],
          armR: [-2.58, 0.18, -0.24], foreR: [-0.18, 0, 0],
          armL: [-0.52, 0.18, 0.42], foreL: [-0.46, 0, 0],
        },
      },
    },
    {
      t: 0.45, // Sweeping halberd downward/forward to launch lightning bolt!
      pose: {
        bodyPos: [0, -0.10, 0],
        rot: {
          hips: [0.16, 0.36, 0], spine: [0.24, 0.30, 0.04], chest: [0.16, 0.24, 0.04], head: [-0.14, -0.22, 0],
          legL: [-0.36, 0, 0.16], shinL: [0.48, 0, 0], legR: [0.28, 0, -0.16], shinR: [0.36, 0, 0],
          armR: [-0.88, -0.24, -0.32], foreR: [-0.20, 0, 0],
          armL: [0.24, 0.14, 0.42], foreL: [-0.52, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, -0.02, 0],
        rot: {
          hips: [-0.04, -0.34, 0], spine: [-0.12, -0.26, 0], chest: [-0.08, -0.20, 0], head: [-0.16, 0.24, 0],
          legL: [-0.26, 0, 0.16], shinL: [0.34, 0, 0], legR: [0.22, 0, -0.16], shinR: [0.26, 0, 0],
          armR: [-2.58, 0.18, -0.24], foreR: [-0.18, 0, 0],
          armL: [-0.52, 0.18, 0.42], foreL: [-0.46, 0, 0],
        },
      },
    },
  ],
};

/** 19.00..19.12s: Shi Lei forward lunge silhouette bringing lightning halberd down! */
const SHILEI_FLASH_LUNGE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyRot: [0.22, 0, 0],
        rot: {
          hips: [0.20, 0.24, 0], spine: [0.30, 0.22, 0], chest: [0.22, 0.18, 0], head: [-0.22, -0.14, 0],
          legL: [-0.66, 0, 0.14], shinL: [0.84, 0, 0], legR: [0.48, 0, -0.14], shinR: [0.36, 0, 0],
          armR: [-1.18, -0.16, -0.28], foreR: [-0.18, 0, 0],
          armL: [0.42, 0.16, 0.44], foreL: [-0.44, 0, 0],
        },
      },
    },
  ],
};

/** 19.12..21.40s: Post-flash staggered skid -> shoulder armor cracks off -> heavy drop onto ONE KNEE (破防)! */
const SHILEI_BROKEN_KNEEL_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // Back-to-back moment right after flash cross: frozen upright with halberd swung out
      pose: {
        bodyPos: [0, -0.06, 0],
        rot: {
          hips: [0.10, 0.14, 0], spine: [0.16, 0.12, 0], chest: [0.10, 0.08, 0], head: [-0.10, -0.08, 0],
          legL: [-0.30, 0, 0.16], shinL: [0.38, 0, 0], legR: [0.24, 0, -0.16], shinR: [0.30, 0, 0],
          armR: [-0.74, -0.12, -0.28], foreR: [-0.22, 0, 0],
          armL: [0.18, 0.16, 0.36], foreL: [-0.52, 0, 0],
        },
      },
    },
    {
      t: 0.35, // Hit registers: recoils slightly as armor plates shatter off shoulders!
      pose: {
        bodyPos: [0, -0.14, 0],
        rot: {
          hips: [-0.08, -0.14, 0], spine: [-0.16, -0.12, -0.04], chest: [-0.14, -0.08, -0.04], head: [0.20, 0.12, 0],
          legL: [-0.46, 0, 0.16], shinL: [0.64, 0, 0], legR: [0.32, 0, -0.16], shinR: [0.48, 0, 0],
          armR: [-0.95, 0.14, -0.34], foreR: [-0.28, 0, 0],
          armL: [-0.38, 0.18, 0.48], foreL: [-0.56, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Heavy one-knee drop (单膝跪地, 破防!) gripping halberd single-handed into flagstones!
      pose: {
        bodyPos: [0, -0.44, 0],
        rot: {
          hips: [0.26, -0.10, 0], spine: [0.40, -0.08, 0], chest: [0.22, -0.06, 0], head: [-0.32, 0.08, 0],
          legL: [-1.14, 0, 0.18], shinL: [1.54, 0, 0], legR: [0.62, 0, -0.18], shinR: [1.34, 0, 0],
          armR: [-0.88, 0.14, -0.24], foreR: [-0.26, 0, 0],
          armL: [-0.22, 0.18, 0.38], foreL: [-0.64, 0, 0],
        },
      },
    },
  ],
};

// ------------------------------------------------------------------ 13-Stone Ascending Spiral Definition (4..15s = +44.5m real climb!)

interface SpiralStoneSpec {
  id: number;
  kind: DebrisPlatformKind;
  tArr: number;
  tDep: number;
  arr: readonly [number, number, number];
  dep: readonly [number, number, number];
  arcH: number;
  yaw: number;
  tiltX: number;
  tiltZ: number;
  spinRate: number;
  dodgeStyle?: 'none' | 'weave_l' | 'vault' | 'slide';
  shatterAt?: number;
}

const SPIRAL_STONES: readonly SpiralStoneSpec[] = [
  // P0: first lifted Han roof chunk (arrives 3.85s at y=4.0m -> at t=4.0s hero is at y=4.1m!)
  { id: 0,  kind: 'roof',      tArr: 3.85,  tDep: 4.30,  arr: [-4.4,  4.0, -0.4], dep: [-4.8,  4.3, -2.4], arcH: 1.5, yaw:  0.18, tiltX:  0.06, tiltZ: -0.08, spinRate:  0.08, shatterAt: 4.55 },
  // P1: fractured courtyard slab
  { id: 1,  kind: 'slab',      tArr: 4.90,  tDep: 5.35,  arr: [-3.6,  8.2, -5.2], dep: [-2.0,  8.5, -6.4], arcH: 1.6, yaw:  0.90, tiltX: -0.05, tiltZ:  0.06, spinRate: -0.07, dodgeStyle: 'weave_l' },
  // P2: crimson timber beam deck (launches into QTE #1 mid-air beam!)
  { id: 2,  kind: 'beam_deck', tArr: 5.95,  tDep: 6.40,  arr: [ 0.8, 12.6, -7.2], dep: [ 2.6, 13.0, -6.2], arcH: 2.0, yaw:  1.15, tiltX:  0.04, tiltZ: -0.05, spinRate:  0.09 },
  // P3: landing after QTE #1 double-jump over sweeping beam (7.20s)
  { id: 3,  kind: 'roof',      tArr: 7.20,  tDep: 7.65,  arr: [ 4.8, 17.6, -4.2], dep: [ 5.2, 18.0, -2.0], arcH: 1.6, yaw:  0.10, tiltX: -0.06, tiltZ:  0.07, spinRate: -0.08 },
  // P4: broken pavilion corner (auto-vault over broken purlin & falling dougong!)
  { id: 4,  kind: 'pavilion',  tArr: 8.25,  tDep: 8.70,  arr: [ 4.0, 22.4,  0.2], dep: [ 2.2, 22.8,  1.0], arcH: 1.5, yaw: -1.10, tiltX:  0.05, tiltZ: -0.04, spinRate:  0.07, dodgeStyle: 'vault' },
  // P5: QTE #2 (9.60s) lightning-warned flagstone slab! (dash off before bolt obliterates it at 9.85s!)
  { id: 5,  kind: 'slab',      tArr: 9.25,  tDep: 9.75,  arr: [-0.2, 26.8,  0.8], dep: [-2.2, 27.1,  0.1], arcH: 1.6, yaw: -1.30, tiltX:  0.00, tiltZ:  0.00, spinRate:  0.04, shatterAt: 9.90 },
  // P6: Han roof chunk
  { id: 6,  kind: 'roof',      tArr: 10.30, tDep: 10.75, arr: [-4.6, 31.4, -1.6], dep: [-5.0, 31.8, -3.6], arcH: 1.6, yaw:  0.16, tiltX: -0.05, tiltZ:  0.07, spinRate: -0.08 },
  // P7: cloister roof deck (auto-slide underneath falling crimson column at 11.4..11.8s!)
  { id: 7,  kind: 'beam_deck', tArr: 11.35, tDep: 11.80, arr: [-3.2, 36.2, -6.0], dep: [-1.4, 36.6, -6.8], arcH: 1.6, yaw:  1.10, tiltX:  0.04, tiltZ: -0.05, spinRate:  0.06, dodgeStyle: 'slide' },
  // P8: QTE #3 (12.70s) wide ancient dais slab — giant bronze bell hurtles straight at her -> slash arc splits bell in two!
  { id: 8,  kind: 'slab',      tArr: 12.35, tDep: 12.90, arr: [ 1.4, 40.6, -6.4], dep: [ 3.4, 41.0, -5.2], arcH: 1.6, yaw:  1.05, tiltX:  0.00, tiltZ:  0.00, spinRate:  0.04 },
  // P9: eave deck offset cleanly East so it NEVER occludes QTE #3 splitting bronze bell on P8!
  { id: 9,  kind: 'pavilion',  tArr: 13.50, tDep: 13.95, arr: [ 6.2, 44.6, -4.2], dep: [ 5.4, 45.0, -2.0], arcH: 1.5, yaw: -0.35, tiltX:  0.06, tiltZ: -0.06, spinRate: -0.07, shatterAt: 14.15 },
  // P10: cloud-base crag (t = 15.00s -> y = 48.5m! 4..15s rise = 44.4m >= 40m!)
  { id: 10, kind: 'slab',      tArr: 14.55, tDep: 15.00, arr: [ 1.6, 48.2, -0.6], dep: [ 0.0, 48.5, -1.6], arcH: 2.2, yaw: -0.95, tiltX: -0.05, tiltZ:  0.05, spinRate:  0.08 },
  // P11: inside thundercloud (15..17s silhouettes!)
  { id: 11, kind: 'roof',      tArr: 15.65, tDep: 16.05, arr: [-2.4, 55.5, -3.6], dep: [-1.6, 56.0, -5.0], arcH: 2.2, yaw:  0.55, tiltX:  0.06, tiltZ: -0.06, spinRate: -0.09 },
  // P12: cloud-top crest crag -> bursts straight onto moonlit clifftop altar at 17.00s!
  { id: 12, kind: 'slab',      tArr: 16.60, tDep: 17.00, arr: [ 1.2, 62.5, -4.2], dep: [ 2.4, 64.0, -2.6], arcH: 1.6, yaw:  0.75, tiltX: -0.04, tiltZ:  0.04, spinRate:  0.06 },
];

// ------------------------------------------------------------------ Route Sample Types

export type HeroV3Mode =
  | 'sprint'
  | 'pushoff'
  | 'takeoff_crouch'
  | 'air_jump'
  | 'double_jump'
  | 'land_cushion'
  | 'slide'
  | 'vault'
  | 'weave_l'
  | 'standoff_sheathed'
  | 'flash_streak'
  | 'postflash_sheathe';

export interface TempleT2RouteSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  dist: number;
  airborne: boolean;
  zone: 1 | 2 | 3 | 4;
  mode: HeroV3Mode;
  modeU: number;
  jumpIdx: number;
}

export interface BossT2RouteSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  dist: number;
  airborne: boolean;
  mode: 'onehand_raise' | 'spire_command' | 'flash_lunge' | 'broken_kneel';
  modeU: number;
}

/** World-below sink distance (calibrated so 4..15s hero altitude above burning hall & 560m wheatfield fire-sea climbs smoothly 19m -> 89m like v2 live map!). */
export function evalAltarRiseDist(t: number): number {
  if (t <= T_LIFTOFF) return 0.0;
  if (t < T_SPIRAL_START) {
    const u = (t - T_LIFTOFF) / (T_SPIRAL_START - T_LIFTOFF);
    return 8.0 * u * u;
  }
  if (t < T_CLOUD_ENTER) {
    const u = (t - T_SPIRAL_START) / (T_CLOUD_ENTER - T_SPIRAL_START);
    return 8.0 + 26.0 * u;
  }
  if (t < T_CLOUD_EXIT) {
    const u = (t - T_CLOUD_ENTER) / (T_CLOUD_EXIT - T_CLOUD_ENTER);
    return 34.0 + 62.0 * u;
  }
  return 110.0;
}

function evalAltarTiltRoll(t: number): number {
  if (t <= T_LIFTOFF || t >= 2.75) return 0;
  const u = (t - T_LIFTOFF) / 0.75;
  return Math.sin(u * Math.PI) * (1 - u * 0.45) * 0.048;
}

const STANDOFF_HERO: readonly [number, number] = [3.4, 0.2];
const STANDOFF_BOSS: readonly [number, number] = [-3.4, -0.8]; // 6.87m separation (>= 6m!), balanced framing with zero edge clipping!

function evalHeroV3Route(t: number, doubleJumpBoost: boolean, dashBoost: boolean): TempleT2RouteSample {
  const [hxEnd, hzEnd] = P2_TEMPLE_CLIFF_LAYOUT.heroStand; // [-2.6, 0.6]
  const [bxEnd, bzEnd] = P2_TEMPLE_CLIFF_LAYOUT.bossStand; // [+2.6, -1.0]
  const faceBossEnd = Math.atan2(bxEnd - hxEnd, bzEnd - hzEnd);

  // 0.00..2.00s: Courtyard omen footwork (facing north toward Shi Lei & burning Main Hall)
  if (t < 2.00) {
    const u = clamp01(t / 2.00);
    const x = lerp(-1.8, -2.0, smooth(u)) + Math.sin(t * 2.1) * 0.22;
    const z = lerp(4.0, 3.3, smooth(u));
    return {
      x, y: 0, z,
      yaw: Math.PI + 0.16,
      speed: 1.4,
      dist: t * 1.4,
      airborne: false,
      zone: 1,
      mode: t > 1.55 ? 'pushoff' : 'sprint',
      modeU: t > 1.55 ? clamp01((t - 1.55) / 0.45) : (t * 0.7) % 1,
      jumpIdx: -1,
    };
  }

  // 2.00..3.15s: Liftoff look-up -> sprint across tearing courtyard -> takeoff crouch onto P0!
  if (t < 3.15) {
    const u = clamp01((t - 2.00) / 1.15);
    const x = lerp(-2.0, -2.8, smooth(u));
    const z = lerp(3.3, 1.0, smooth(u));
    const yaw = Math.atan2(-4.4 - (-2.0), -0.4 - 3.3);
    if (t < 2.35) {
      return { x, y: 0, z, yaw, speed: 2.2, dist: 2.8 + (t - 2.0) * 2.2, airborne: false, zone: 1, mode: 'pushoff', modeU: clamp01((t - 2.0) / 0.35), jumpIdx: -1 };
    }
    if (t >= 3.00) {
      return { x, y: 0, z, yaw, speed: 3.8, dist: 3.6 + (t - 2.35) * 4.5, airborne: false, zone: 1, mode: 'takeoff_crouch', modeU: clamp01((t - 3.00) / 0.15), jumpIdx: 0 };
    }
    return { x, y: 0, z, yaw, speed: 4.8, dist: 3.6 + (t - 2.35) * 4.8, airborne: false, zone: 1, mode: 'sprint', modeU: 0, jumpIdx: -1 };
  }

  // 3.15..3.85s: Leap 0 (courtyard -> P0 at y=4.0m!)
  if (t < SPIRAL_STONES[0].tArr) {
    const u = clamp01((t - 3.15) / (SPIRAL_STONES[0].tArr - 3.15));
    const p0 = SPIRAL_STONES[0].arr;
    const x = lerp(-2.8, p0[0], u);
    const z = lerp(1.0, p0[2], u);
    const y = lerp(0.0, p0[1], u) + 4.0 * 1.65 * u * (1 - u);
    return {
      x, y, z,
      yaw: Math.atan2(p0[0] - (-2.8), p0[2] - 1.0),
      speed: 8.8,
      dist: 7.0 + u * 5.8,
      airborne: true,
      zone: 1,
      mode: 'air_jump',
      modeU: u,
      jumpIdx: 0,
    };
  }

  // 3.85..17.00s: 13-Stone Continuous Spiral Parkour Ascent (y: 4.0m -> 48.5m @ 15s -> 64.0m @ 17s!)
  if (t < T_CLOUD_EXIT) {
    let distAcc = 12.8;
    for (let i = 0; i < SPIRAL_STONES.length; i++) {
      const st = SPIRAL_STONES[i];
      const runLen = Math.hypot(st.dep[0] - st.arr[0], st.dep[2] - st.arr[2]);

      // On-stone phase: landing cushion (>=3f) -> sprint / auto-dodge -> takeoff crouch (>=3f)!
      if (t <= st.tDep) {
        const dur = Math.max(0.05, st.tDep - st.tArr);
        const u = clamp01((t - st.tArr) / dur);
        const x = lerp(st.arr[0], st.dep[0], u);
        const y = lerp(st.arr[1], st.dep[1], u);
        const z = lerp(st.arr[2], st.dep[2], u);
        const yaw = Math.atan2(st.dep[0] - st.arr[0], st.dep[2] - st.arr[2]);
        const horizSpd = runLen / dur;
        const vertSpd = (st.dep[1] - st.arr[1]) / dur;
        const speed = Math.max(3.6, Math.hypot(horizSpd, vertSpd));
        const zone: 1 | 2 | 3 = t < 9.5 ? 2 : 3;

        let mode: HeroV3Mode = 'sprint';
        let modeU = u;
        if (u < 0.27) {
          mode = 'land_cushion';
          modeU = u / 0.27;
        } else if (u > 0.73) {
          mode = 'takeoff_crouch';
          modeU = (u - 0.73) / 0.27;
        } else if (st.dodgeStyle && st.dodgeStyle !== 'none') {
          mode = st.dodgeStyle;
          modeU = (u - 0.27) / 0.46;
        }
        return {
          x, y, z, yaw, speed,
          dist: distAcc + u * runLen,
          airborne: false,
          zone,
          mode,
          modeU,
          jumpIdx: i,
        };
      }
      distAcc += runLen;

      // Mid-air jump phase from stone i -> stone i+1
      const next = SPIRAL_STONES[i + 1];
      if (next && t < next.tArr) {
        const dur = Math.max(0.05, next.tArr - st.tDep);
        const u = clamp01((t - st.tDep) / dur);
        const dx = next.arr[0] - st.dep[0];
        const dy = next.arr[1] - st.dep[1];
        const dz = next.arr[2] - st.dep[2];
        const x = lerp(st.dep[0], next.arr[0], u);
        const z = lerp(st.dep[2], next.arr[2], u);
        let arc = 4.0 * st.arcH * u * (1 - u);
        let mode: HeroV3Mode = 'air_jump';
        let modeU = u;

        // QTE #1 (6.40..7.20s, i === 2): Mid-air double-jump boost soaring cleanly over the sweeping crossbeam!
        if (i === 2 && doubleJumpBoost && u >= 0.44) {
          const djU = clamp01((u - 0.44) / 0.56);
          arc += 4.0 * 2.25 * djU * (1 - djU);
          mode = 'double_jump';
          modeU = djU;
        }
        // QTE #2 (9.75..10.30s, i === 5): Explosive dash-boost leap off the lightning-struck slab!
        const dashExtra = i === 5 && dashBoost ? 1.25 : 1.0;
        const y = lerp(st.dep[1], next.arr[1], u) + arc;
        const vy = (dy / dur) + (4.0 * st.arcH * (1 - 2 * u) / dur);
        const speed = Math.hypot(dx / dur, vy, dz / dur) * dashExtra;
        const zone: 1 | 2 | 3 = t < 9.5 ? 2 : 3;

        return {
          x, y, z,
          yaw: Math.atan2(dx, dz),
          speed,
          dist: distAcc + u * Math.hypot(dx, dz),
          airborne: true,
          zone,
          mode,
          modeU,
          jumpIdx: i + 1,
        };
      }
      if (next) distAcc += Math.hypot(next.arr[0] - st.dep[0], next.arr[2] - st.dep[2]);
    }
  }

  // 17.00..17.30s: Burst out of cloud crest onto Moonlit Clifftop Altar (East side [+3.4, -0.4], landing cushion!)
  const faceStandoffBoss = Math.atan2(STANDOFF_BOSS[0] - STANDOFF_HERO[0], STANDOFF_BOSS[1] - STANDOFF_HERO[1]);
  if (t < 17.30) {
    const u = clamp01((t - T_CLOUD_EXIT) / 0.30);
    if (u < 0.50) {
      const airU = u / 0.50;
      const y = (1 - airU) * (1 - airU) * 1.45;
      return {
        x: lerp(STANDOFF_HERO[0] + 0.9, STANDOFF_HERO[0], airU),
        y,
        z: lerp(STANDOFF_HERO[1] - 0.6, STANDOFF_HERO[1], airU),
        yaw: faceStandoffBoss,
        speed: 5.5,
        dist: 82.0,
        airborne: y > 0.04,
        zone: 4,
        mode: 'air_jump',
        modeU: 0.72 + airU * 0.28,
        jumpIdx: 13,
      };
    }
    return {
      x: STANDOFF_HERO[0],
      y: 0,
      z: STANDOFF_HERO[1],
      yaw: faceStandoffBoss,
      speed: 0.6,
      dist: 83.0,
      airborne: false,
      zone: 4,
      mode: 'land_cushion',
      modeU: (u - 0.50) / 0.50,
      jumpIdx: 13,
    };
  }

  // 17.30..19.00s: Pillar-Top Standoff (1.7s coiled 藏锋 stillness facing Shi Lei 6.65m across moonlit altar!)
  if (t < T_FLASH_START) {
    const chargeU = clamp01((t - T_QTE4_PREP) / (T_FLASH_START - T_QTE4_PREP));
    return {
      x: STANDOFF_HERO[0],
      y: 0,
      z: STANDOFF_HERO[1],
      yaw: faceStandoffBoss,
      speed: 0,
      dist: 83.0,
      airborne: false,
      zone: 4,
      mode: 'standoff_sheathed',
      modeU: chargeU,
      jumpIdx: -1,
    };
  }

  // 19.00..19.167s: Blinding Cross-Over Flash Streak (2f pure white cross + 3f high-contrast silhouette staggered UPPER-LEFT foreground so zero overlap!)
  if (t < T_FLASH_END) {
    const u = clamp01((t - T_FLASH_START) / (T_FLASH_END - T_FLASH_START));
    if (t < T_FLASH_WHITE_END) {
      const wu = clamp01((t - T_FLASH_START) / (T_FLASH_WHITE_END - T_FLASH_START));
      return {
        x: lerp(STANDOFF_HERO[0], -1.0, wu),
        y: lerp(0.15, 1.45, wu),
        z: lerp(STANDOFF_HERO[1], 1.55, wu),
        yaw: Math.atan2(hxEnd - STANDOFF_HERO[0], hzEnd - STANDOFF_HERO[1]),
        speed: 52.0,
        dist: 83.0 + u * 6.1,
        airborne: true,
        zone: 4,
        mode: 'flash_streak',
        modeU: u,
        jumpIdx: -1,
      };
    }
    const su = clamp01((t - T_FLASH_WHITE_END) / (T_FLASH_END - T_FLASH_WHITE_END));
    return {
      x: lerp(-1.15, -2.25, su),
      y: lerp(1.48, 1.18, su),
      z: lerp(1.55, 1.15, su),
      yaw: Math.atan2(hxEnd - STANDOFF_HERO[0], hzEnd - STANDOFF_HERO[1]),
      speed: 44.0,
      dist: 83.0 + u * 6.1,
      airborne: true,
      zone: 4,
      mode: 'flash_streak',
      modeU: u,
      jumpIdx: -1,
    };
  }

  // 19.12..21.40s: Post-Cross Back-to-Back Sheathing -> 1.0s Moonlit Freeze Frame (20.00..21.00s) -> smooth turn to face Shi Lei!
  const freezeYaw = 0.88; // front-3/4 facing camera so red blindfold, white ponytail & sheathed blade read crisply!
  const postU = clamp01((t - T_FLASH_END) / (T_FREEZE_START - T_FLASH_END));
  const turnBackU = t <= T_FREEZE_END ? 0 : smooth((t - T_FREEZE_END) / (T2_SHIFT_DUR - T_FREEZE_END));
  const yaw = t < T_FREEZE_END ? lerp(-1.32, freezeYaw, smooth(clamp01(postU / 0.55))) : lerp(freezeYaw, faceBossEnd, turnBackU);

  return {
    x: hxEnd,
    y: 0,
    z: hzEnd,
    yaw,
    speed: 0,
    dist: 89.1,
    airborne: false,
    zone: 4,
    mode: 'postflash_sheathe',
    modeU: postU,
    jumpIdx: -1,
  };
}

/** Shi Lei's towering rock-spire & standoff choreography (strictly >= 6m away except <=2 frames during 19.00..19.12s flash cross!). */
function evalBossV3Route(t: number, heroSample: TempleT2RouteSample): BossT2RouteSample {
  const [hxEnd, hzEnd] = P2_TEMPLE_CLIFF_LAYOUT.heroStand;
  const [bxEnd, bzEnd] = P2_TEMPLE_CLIFF_LAYOUT.bossStand;
  const faceHeroEnd = Math.atan2(hxEnd - bxEnd, hzEnd - bzEnd);

  // 0.00..2.00s: Far north courtyard (~8.6m from Liu Bai), raising halberd single-handed to summon sky lightning!
  if (t < T_LIFTOFF) {
    const bx = 1.6, bz = -4.6;
    return {
      x: bx, y: 0, z: bz,
      yaw: Math.atan2(heroSample.x - bx, heroSample.z - bz),
      speed: 0, dist: 0, airborne: false,
      mode: 'onehand_raise',
      modeU: clamp01(t / T_LIFTOFF),
    };
  }

  // 2.00..17.00s: Standing atop his separate taller jagged rock spire ahead & 4.8..5.4m ABOVE Liu Bai!
  // Horizontal separation ALWAYS >= 7.2m (bossZ <= min(-13.4, heroZ - 7.2)) so Shi Lei's full silhouette stays cleanly in upper frame AND >= 7.2m away!
  if (t < T_CLOUD_EXIT) {
    const liftU = smooth(clamp01((t - T_LIFTOFF) / 1.8));
    const spireRiseAboveHero = lerp(1.0, 4.8, liftU);
    const by = Math.max(0, heroSample.y + spireRiseAboveHero);
    const bx = Math.max(-5.2, Math.min(5.2, -heroSample.x * 0.55 + Math.sin(t * 0.45) * 1.4));
    const bz = Math.min(-14.8, heroSample.z - 8.4);
    return {
      x: bx, y: by, z: bz,
      yaw: Math.atan2(heroSample.x - bx, heroSample.z - bz),
      speed: 2.0, dist: 0, airborne: false,
      mode: t < 3.6 ? 'onehand_raise' : 'spire_command',
      modeU: ((t - 2.0) * 0.72) % 1.0,
    };
  }

  // 17.00..19.00s: Pillar-Top Standoff (West side [-3.2, +0.4], 6.65m from Liu Bai!) — single-hand overhead thunder gather!
  if (t < T_FLASH_START) {
    const u = clamp01((t - T_CLOUD_EXIT) / (T_FLASH_START - T_CLOUD_EXIT));
    return {
      x: STANDOFF_BOSS[0],
      y: 0,
      z: STANDOFF_BOSS[1],
      yaw: Math.atan2(STANDOFF_HERO[0] - STANDOFF_BOSS[0], STANDOFF_HERO[1] - STANDOFF_BOSS[1]),
      speed: 0, dist: 0, airborne: false,
      mode: 'onehand_raise',
      modeU: 0.25 + u * 0.75,
    };
  }

  // 19.00..19.167s: Cross-Over Flash Lunge (staggered LOWER-RIGHT background during 3f silhouette so both silhouettes read 100% complete & un-overlapped!)
  if (t < T_FLASH_END) {
    const u = clamp01((t - T_FLASH_START) / (T_FLASH_END - T_FLASH_START));
    if (t < T_FLASH_WHITE_END) {
      const wu = clamp01((t - T_FLASH_START) / (T_FLASH_WHITE_END - T_FLASH_START));
      return {
        x: lerp(STANDOFF_BOSS[0], 1.15, wu),
        y: 0,
        z: lerp(STANDOFF_BOSS[1], -1.55, wu),
        yaw: Math.atan2(bxEnd - STANDOFF_BOSS[0], bzEnd - STANDOFF_BOSS[1]),
        speed: 48.0, dist: 0, airborne: false,
        mode: 'flash_lunge',
        modeU: u,
      };
    }
    const su = clamp01((t - T_FLASH_WHITE_END) / (T_FLASH_END - T_FLASH_WHITE_END));
    return {
      x: lerp(1.30, 2.35, su),
      y: 0,
      z: lerp(-1.55, -1.25, su),
      yaw: Math.atan2(bxEnd - STANDOFF_BOSS[0], bzEnd - STANDOFF_BOSS[1]),
      speed: 42.0, dist: 0, airborne: false,
      mode: 'flash_lunge',
      modeU: u,
    };
  }

  // 19.12..21.40s: Post-flash staggered halt -> shoulder plates shatter -> drops to ONE KNEE (破防) facing away/3-4!
  const kU = clamp01((t - T_FLASH_END) / (T_FREEZE_START - T_FLASH_END));
  const turnU = t <= T_FREEZE_END ? 0 : smooth((t - T_FREEZE_END) / (T2_SHIFT_DUR - T_FREEZE_END));
  const backYaw = Math.atan2(bxEnd - STANDOFF_BOSS[0], bzEnd - STANDOFF_BOSS[1]);
  const kneelYaw = lerp(backYaw, faceHeroEnd, clamp01(kU * 0.45 + turnU * 0.55));
  return {
    x: bxEnd,
    y: 0,
    z: bzEnd,
    yaw: kneelYaw,
    speed: 0, dist: 0, airborne: false,
    mode: 'broken_kneel',
    modeU: kU,
  };
}

// ------------------------------------------------------------------ Arm Seam Measurement Helper (<= 1.0 cm Gate!)

const SEAM_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['chest', 'armL'], ['armL', 'foreL'], ['foreL', 'handL'],
  ['chest', 'armR'], ['armR', 'foreR'], ['foreR', 'handR'],
];

const _seamA = new THREE.Vector3();
const _seamB = new THREE.Vector3();

function captureRestSeamDists(a: BattleActor): number[] {
  // Compute exact theoretical standing bone-origin distances directly from bone hierarchy rest positions!
  const b = a.bones;
  return SEAM_PAIRS.map(([pName, cName]) => {
    const p = b[pName], c = b[cName];
    if (!p || !c) return 0;
    // Walk up from c to p summing rest local positions (rest rotations are 0!)
    const acc = new THREE.Vector3();
    let cur: THREE.Object3D | null = c;
    let guard = 0;
    while (cur && cur !== p && guard++ < 8) {
      const rp = (cur as { rest?: { p: THREE.Vector3 } }).rest?.p ?? cur.position;
      acc.add(rp);
      cur = cur.parent;
    }
    return acc.length();
  });
}

function measureMaxSeamErrCm(a: BattleActor, restDists: number[] | null): number {
  if (!restDists) return 0;
  a.root.updateMatrixWorld(true);
  const b = a.bones;
  let maxCm = 0;
  for (let i = 0; i < SEAM_PAIRS.length; i++) {
    const p = b[SEAM_PAIRS[i][0]], c = b[SEAM_PAIRS[i][1]];
    if (!p || !c) continue;
    p.getWorldPosition(_seamA);
    c.getWorldPosition(_seamB);
    const errCm = Math.abs(_seamA.distanceTo(_seamB) - restDists[i]) * 100.0;
    if (errCm > maxCm) maxCm = errCm;
  }
  return +maxCm.toFixed(3);
}

// ------------------------------------------------------------------ Host Callbacks & Runner Class

export interface TempleT2HostCallbacks {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  heroActor: () => BattleActor | null;
  setHeroScriptPose: (fn: (() => void) | null) => void;
  placeHeroSafe: (x: number, z: number) => void;
  bossPos: () => THREE.Vector3 | null;
  bossActor: () => BattleActor | null;
  minions?: () => Array<{ id: number; a: BattleActor; pos: THREE.Vector3 }>;
  setHeroInv: (s: number) => void;
  onVibrate?: (level: 'light' | 'medium' | 'heavy') => void;
  onQteMissDamage?: (dmg: number) => void;
  onQteComplete?: (res: SetpieceQteResult) => void;
  onBossShout?: (which: 'cangtian' | 'huangtian', dur: number) => void;
  hideBossBanner?: () => void;
  onShiftStart?: () => void;
  onShiftEnd?: () => void;
}

interface AmbientFragRec {
  mesh: THREE.Group;
  basePos: [number, number, number];
  baseRot: [number, number, number];
  riseRate: number;
  swayPhase: number;
}

interface FgParallaxChunkRec {
  mesh: THREE.Group;
  t0: number;
  t1: number;
  side: -1 | 1;
  lat: number;
  depth: number;
  rot0: [number, number, number];
}

export class TempleT2Runner {
  readonly group = new THREE.Group();
  private chaseWorld: ContinuousTempleWorld | null = null;
  private spiralGroup = new THREE.Group();
  private stoneMeshes: THREE.Group[] = [];
  private ambientFrags: AmbientFragRec[] = [];
  private fgParallaxChunks: FgParallaxChunkRec[] = [];
  private shileiSpire: THREE.Group | null = null;
  private sweepingBeam: THREE.Group | null = null;
  private fallingColumn: THREE.Group | null = null;
  private bronzeBell: SplittableBronzeBell | null = null;
  private halberdLightning: VoxelHalberdLightning | null = null;
  private crossSlashGroup: THREE.Group | null = null;
  private heroScabbard: THREE.Group | null = null;

  private hazardBatch: DriftingBrickBatch;
  private cloudPassGroup = new THREE.Group();
  private cloudPassLayers: Array<{ mesh: THREE.Mesh; altY: number }> = [];
  private cloudPassTex: THREE.CanvasTexture | null = null;
  private passByGroup = new THREE.Group();
  private passByEave: THREE.Group | null = null;
  private passByTree: THREE.Group | null = null;
  private passByCrowBatch: DriftingBrickBatch | null = null;
  private fgCloudWisps: Array<{ mesh: THREE.Mesh; t0: number; t1: number; baseX: number; baseOp: number }> = [];
  private boltTele: Tele | null = null;
  private cineShot = new CineShotPlayer();
  private heroCtrl = new CineActorController();
  private bossCtrl = new CineActorController();
  private heroWork: CinePose = createZeroPose();
  private bossWork: CinePose = createZeroPose();
  private heroRestSeams: number[] | null = null;
  private bossRestSeams: number[] | null = null;

  active = false;
  shifted = false;
  shiftT = 0;
  pendingCameraCut = false;
  private lastShotId = -1;
  private frozenShiftT: number | null = null;

  forcedBranch: TempleBranchChoice | null = null;
  chosenBranch: TempleBranchChoice = 'left';
  private slowCamK = 0;
  private doubleJumpBoost = false;
  private dashBoost = false;
  private bellCleaved = false;
  private bellSplitT = -1;
  private flashHit = false;
  private hurtTimer = 0;
  private cloudFlashAcc = 0;
  private stormZapAcc = 0;
  private audioModAcc = 0;
  private fxMask = 0;
  private audioMask = 0;
  private shatteredStones = new Set<number>();
  private debrisChunks: Array<{ pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Vector3; rotVel: THREE.Vector3; sz: [number, number, number]; c0: number; c1: number; c2: number; life: number; floorY?: number }> = [];
  private lastHeroSample: TempleT2RouteSample = evalHeroV3Route(0, false, false);
  private lastBossSample: BossT2RouteSample = evalBossV3Route(0, this.lastHeroSample);
  private camHeroAnchor = new THREE.Vector3(-1.8, 0, 3.6);

  private baseSceneryRoots: Array<{ obj: THREE.Object3D; vis: boolean; baseY: number }> = [];
  private p1ArenaSolids: Solid[] = [];
  private p2ArenaSolids: Solid[] = [];
  private p2TopologyApplied = false;

  constructor(
    private host: TempleT2HostCallbacks,
    private qte: SetpieceQteChain | null,
    private lightning: LightningSystem,
    private volClouds: VolumetricCloudSystem,
    private setMoodState: (m: 'base' | 'omen' | 'cloud' | 'p2') => void,
    private hideP1TempleExtras: (hide: boolean) => void,
    private syncRiseVisuals: (s: TempleRiseSyncState) => void,
  ) {
    this.group.name = 'templeT2Runner';
    const skipNames = new Set([
      'templeSetpiece', 'templeVistaNear', 'templeVistaMid', 'templeVistaFar',
      'classicSkyDome', 'farVoxelSmoke',
    ]);
    for (const child of host.root.children) {
      if (skipNames.has(child.name) || child.name.startsWith('farHorizon') || (child as THREE.Light).isLight) continue;
      this.baseSceneryRoots.push({ obj: child, vis: child.visible, baseY: child.position.y });
    }
    this.p1ArenaSolids = host.solids.list.slice();

    this.hazardBatch = new DriftingBrickBatch(180, 'templeV3Debris');
    this.hazardBatch.mesh.visible = false;

    this.spiralGroup.name = 'templeV3SpiralGroup';
    this.spiralGroup.visible = false;

    this.buildCloudPassBanks();
    this.buildPassByObjects();

    // Pixel square ground telegraph (tele.ts — Rule 7: square ring, never smooth red circle!)
    this.boltTele = new Tele({ k: 'rect', len: 3.1, w: 3.1 }, { quiet: true, col: 0xffe478 });
    this.boltTele.g.visible = false;

    this.group.add(
      this.spiralGroup,
      this.hazardBatch.mesh,
      this.cloudPassGroup,
      this.passByGroup,
      this.boltTele.g,
    );
  }

  private buildPassByObjects() {
    this.passByGroup.name = 'templeForegroundPassBy';
    // 1) Torn burning hall eave corner sweeping downward past foreground during 2.15..3.20s
    const eave = new THREE.Group();
    const eRoof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.24, 1.5), new THREE.MeshLambertMaterial({ color: 0x3b4250 }));
    const eBeam = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.22, 0.28), new THREE.MeshLambertMaterial({ color: 0x4e3222 }));
    eBeam.position.set(0, -0.22, 0.35);
    const eR1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 1.8), new THREE.MeshLambertMaterial({ color: 0x1e1918 }));
    eR1.position.set(-0.7, -0.14, 0.2);
    const eR2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 1.9), new THREE.MeshLambertMaterial({ color: 0x1e1918 }));
    eR2.position.set(0.6, -0.14, 0.25);
    eave.add(eRoof, eBeam, eR1, eR2);
    eave.visible = false;
    this.passByEave = eave;

    // 2) Dark cypress treetop sweeping downward past foreground during 3.45..4.55s
    const tree = new THREE.Group();
    const tTrunk = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.2, 0.32), new THREE.MeshLambertMaterial({ color: 0x3a281d }));
    tTrunk.position.y = -1.1;
    const tMat1 = new THREE.MeshLambertMaterial({ color: 0x243426 });
    const tMat2 = new THREE.MeshLambertMaterial({ color: 0x1a271c });
    const l1 = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.72, 2.2), tMat2);
    const l2 = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.68, 1.6), tMat1); l2.position.y = 0.62;
    const l3 = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.60, 1.0), tMat1); l3.position.y = 1.18;
    tree.add(tTrunk, l1, l2, l3);
    tree.visible = false;
    this.passByTree = tree;

    // 3) Startled flock of dark flapping crows sweeping through foreground parallax
    this.passByCrowBatch = new DriftingBrickBatch(48, 'templePassByCrows');
    this.passByCrowBatch.mesh.visible = false;

    // 4) Soft translucent cloud wisps brushing straight past lens during 15.0..17.0s cloud punch!
    const makeSoftWispTex = () => {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 128;
      const g = c.getContext('2d');
      if (g) {
        g.clearRect(0, 0, 256, 128);
        const puffs: ReadonlyArray<readonly [number, number, number, number]> = [
          [72, 64, 58, 0.38], [128, 56, 68, 0.46], [184, 68, 56, 0.38],
          [102, 76, 48, 0.32], [156, 52, 52, 0.34],
        ];
        for (const [px, py, pr, a] of puffs) {
          const gr = g.createRadialGradient(px, py, 2, px, py, pr);
          gr.addColorStop(0.0, `rgba(148, 176, 212, ${a})`);
          gr.addColorStop(0.55, `rgba(98, 120, 152, ${a * 0.45})`);
          gr.addColorStop(1.0, 'rgba(72, 92, 122, 0.0)');
          g.fillStyle = gr;
          g.fillRect(0, 0, 256, 128);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      return tex;
    };
    const wispTex = makeSoftWispTex();
    const wispDefs: ReadonlyArray<readonly [number, number, number, number]> = [
      [15.05, 15.55, -1.2, 0.50],
      [15.60, 16.15,  1.4, 0.52],
      [16.20, 16.85, -0.6, 0.54],
    ];
    for (const [t0, t1, bx, op] of wispDefs) {
      const wm = new THREE.Mesh(
        new THREE.PlaneGeometry(8.8, 2.4),
        new THREE.MeshBasicMaterial({
          map: wispTex,
          color: new THREE.Color(0xa6c0df),
          transparent: true,
          opacity: op,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: true,
        }),
      );
      wm.frustumCulled = false;
      wm.renderOrder = 10;
      wm.visible = false;
      this.passByGroup.add(wm);
      this.fgCloudWisps.push({ mesh: wm, t0, t1, baseX: bx, baseOp: op });
    }

    this.passByGroup.add(eave, tree, this.passByCrowBatch.mesh);
  }

  private buildCloudPassBanks() {
    this.cloudPassGroup.name = 'templeCloudPassBanks';
    this.cloudPassGroup.visible = false;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    if (g) {
      g.clearRect(0, 0, 128, 128);
      const puffs: ReadonlyArray<readonly [number, number, number, number]> = [
        [24, 30, 32, 0.44], [96, 26, 36, 0.46], [18, 86, 34, 0.42], [104, 88, 34, 0.44],
        [56, 16, 34, 0.38], [68, 108, 32, 0.38], [14, 58, 28, 0.40], [112, 56, 30, 0.40],
      ];
      for (const [px, py, pr, a] of puffs) {
        const gr = g.createRadialGradient(px, py, 2, px, py, pr);
        gr.addColorStop(0.0, `rgba(26, 36, 54, ${a})`);
        gr.addColorStop(0.55, `rgba(20, 28, 44, ${a * 0.55})`);
        gr.addColorStop(1.0, 'rgba(16, 22, 34, 0.0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 128, 128);
      }
    }
    this.cloudPassTex = new THREE.CanvasTexture(c);
    // Cloud bank layers anchored in real world Y around 50..66m (pierced directly during 15.0..17.0s!)
    const alts = [49.0, 53.0, 57.0, 61.0, 65.0];
    for (let i = 0; i < alts.length; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(66, 66),
        new THREE.MeshBasicMaterial({
          map: this.cloudPassTex,
          color: new THREE.Color(i === 0 ? 0x1e2a3c : 0x2a3b54),
          transparent: true,
          opacity: 0.68,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: true,
        }),
      );
      m.rotation.x = -Math.PI * 0.5;
      m.rotation.z = i * 1.1;
      m.position.set(0, alts[i], -2.5);
      m.frustumCulled = false;
      m.renderOrder = 8;
      this.cloudPassGroup.add(m);
      this.cloudPassLayers.push({ mesh: m, altY: alts[i] });
    }
  }

  private ensureWorldBuilt() {
    if (!this.chaseWorld) {
      this.chaseWorld = buildContinuousTempleChaseWorld();
      this.group.add(this.chaseWorld.root);
    }
    if (this.stoneMeshes.length === 0) {
      // 1) Build the 13 walkable Han temple debris platforms
      for (let i = 0; i < SPIRAL_STONES.length; i++) {
        const st = SPIRAL_STONES[i];
        const m = buildSpiralDebrisPlatform(st.kind, i + 1);
        m.position.set(
          (st.arr[0] + st.dep[0]) * 0.5,
          (st.arr[1] + st.dep[1]) * 0.5,
          (st.arr[2] + st.dep[2]) * 0.5,
        );
        m.rotation.set(st.tiltX, st.yaw, st.tiltZ);
        this.spiralGroup.add(m);
        this.stoneMeshes.push(m);
      }
      // 2) Build 4 coherent architectural ruin clusters rising deliberately alongside the ascent (带瓦垄屋面、梁与斗拱、带柱础红柱、残墙 — ZERO scattered sky blocks!)
      const archClusterSpecs: ReadonlyArray<readonly [number, number, number, number, number, number, number, number]> = [
        // [kindIdx, x, y0, z, rx, ry, rz, riseRate]
        // Cluster A (low-mid west flank, y ≈ 8..18m)
        [0, -11.8,  7.0,  -5.5,  0.14,  0.42, -0.10, 0.95], // roof_eave
        [1, -10.4, 11.2,  -9.2, -0.08,  0.65,  0.12, 1.05], // beam_dougong
        [2, -13.2, 15.0,  -3.0,  0.12, -0.35, -0.18, 0.90], // column_plinth
        // Cluster B (mid east flank, y ≈ 17..28m)
        [3,  12.4, 16.5,  -7.5, -0.06, -0.52,  0.08, 1.00], // ruined_wall
        [0,  10.8, 22.0, -11.0,  0.12, -0.30,  0.10, 1.08], // roof_eave
        [1,  13.6, 26.0,  -4.2, -0.10,  0.48, -0.12, 0.96], // beam_dougong
        // Cluster C (upper-mid west flank, y ≈ 29..40m)
        [2, -12.0, 29.0,  -8.4, -0.14,  0.28,  0.16, 1.04], // column_plinth
        [3, -10.6, 34.5, -12.0,  0.08,  0.55, -0.08, 0.98], // ruined_wall
        [0, -13.4, 39.2,  -5.6, -0.10, -0.40,  0.12, 1.05], // roof_eave
        // Cluster D (high east flank near cloud base, y ≈ 41..51m)
        [1,  11.8, 41.5,  -9.5,  0.09, -0.45, -0.10, 1.02], // beam_dougong
        [2,  13.0, 46.0,  -4.8, -0.12,  0.32,  0.14, 0.95], // column_plinth
        [3,  10.5, 50.2, -11.4,  0.06, -0.25, -0.08, 1.06], // ruined_wall
      ];
      for (let k = 0; k < archClusterSpecs.length; k++) {
        const [kindIdx, bx, by, bz, rx, ry, rz, riseRate] = archClusterSpecs[k];
        const m = buildAmbientTempleFragment(kindIdx);
        this.spiralGroup.add(m);
        this.ambientFrags.push({
          mesh: m,
          basePos: [bx, by, bz],
          baseRot: [rx, ry, rz],
          riseRate,
          swayPhase: k * 1.15,
        });
      }
      // 2b) Fast foreground lens-edge architectural parallax chunks (roof eaves & beam-dougong whipping down past camera flanks during downward height shots!)
      const fgSpecs: ReadonlyArray<readonly [number, number, number, -1 | 1, number, number, [number, number, number]]> = [
        [0,  4.45,  5.85,  1, 3.6, 3.6, [ 0.18, -0.45, -0.14]], // Downward Shot #1 right foreground roof chunk
        [1,  7.75,  8.95, -1, 3.8, 3.7, [-0.14,  0.52,  0.18]], // Downward Shot #2 left foreground beam+dougong
        [2, 10.65, 11.95,  1, 3.8, 3.8, [ 0.22, -0.32, -0.20]], // Downward Shot #3 right foreground column+plinth
      ];
      for (let k = 0; k < fgSpecs.length; k++) {
        const [kindIdx, t0, t1, side, lat, depth, rot0] = fgSpecs[k];
        const m = buildAmbientTempleFragment(kindIdx);
        m.scale.setScalar(0.58);
        m.visible = false;
        this.passByGroup.add(m);
        this.fgParallaxChunks.push({ mesh: m, t0, t1, side, lat, depth, rot0 });
      }
      // 3) Shi Lei's natural layered geological rock cliff pillar with torn temple base corner
      this.shileiSpire = buildShiLeiRockSpire();
      this.shileiSpire.visible = false;
      this.spiralGroup.add(this.shileiSpire);

      // 4) QTE #1 sweeping charred vermilion crossbeam
      this.sweepingBeam = buildSweepingCrossbeam();
      this.sweepingBeam.visible = false;
      this.spiralGroup.add(this.sweepingBeam);

      // 5) Auto-dodge (11.1s) sheared falling crimson column
      this.fallingColumn = buildFallingColumn();
      this.fallingColumn.visible = false;
      this.spiralGroup.add(this.fallingColumn);

      // 6) QTE #3 (12.70s) splittable two-half Great Bronze Bell
      this.bronzeBell = buildSplittableBronzeBell();
      this.spiralGroup.add(this.bronzeBell.root);

      // 7) Standoff voxel lightning gather around Shi Lei's raised halberd tip (ZERO smooth white ball!)
      this.halberdLightning = buildHalberdVoxelLightning();
      this.group.add(this.halberdLightning.root);

      // 8) Dedicated opaque stepped voxel slash beam strictly for the 3f high-contrast silhouette cross (19.067..19.167s)!
      const csg = new THREE.Group();
      csg.name = 'templeV3SilhouetteSlash';
      const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 3.2, 2.0), toneMapped: false, fog: false });
      const edgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.45, 0.22), toneMapped: false, fog: false });
      // Tapered stepped horizontal-diagonal slash bar cutting edge-to-edge across the entire frame!
      const segs: ReadonlyArray<readonly [number, number, number, number]> = [
        [-6.6, 1.56, 2.8, 0.08],
        [-4.2, 1.50, 2.4, 0.14],
        [-1.8, 1.42, 2.6, 0.22],
        [ 0.6, 1.32, 2.6, 0.26],
        [ 3.0, 1.22, 2.4, 0.18],
        [ 5.4, 1.12, 2.8, 0.10],
      ];
      for (const [sx, sy, sw, sh] of segs) {
        const em = new THREE.Mesh(new THREE.BoxGeometry(sw, sh + 0.10, 0.12), edgeMat);
        em.position.set(sx, sy, 0.35);
        em.frustumCulled = false;
        const cm = new THREE.Mesh(new THREE.BoxGeometry(sw, sh * 0.56, 0.14), coreMat);
        cm.position.set(sx, sy, 0.42);
        cm.frustumCulled = false;
        csg.add(em, cm);
      }
      // Two razor-thin parallel speed-line slash echoes flanking the main blade cut
      const echo1 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.055, 0.10), edgeMat);
      echo1.position.set(-0.6, 1.72, 0.40);
      echo1.rotation.z = -0.04;
      const echo2 = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.055, 0.10), edgeMat);
      echo2.position.set(0.8, 1.00, 0.40);
      echo2.rotation.z = -0.04;
      csg.add(echo1, echo2);
      csg.visible = false;
      this.group.add(csg);
      this.crossSlashGroup = csg;
    }
  }

  setBranchOverride(b: TempleBranchChoice | null) {
    this.forcedBranch = b;
    if (b) this.chosenBranch = b;
  }

  private applyContinuousVisibility(t: number, riseDist: number, hr: TempleT2RouteSample, br: BossT2RouteSample) {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    const lifted = t >= T_LIFTOFF;
    const aboveClouds = t >= T_CLOUD_EXIT;
    const inSilhouetteCut = t >= T_FLASH_WHITE_END && t < T_FLASH_END;

    // Ground courtyard & burning collapsed Main Hall stay visible ALL the way through the spiral climb until cloud exit, shrinking far below!
    const showGroundCourtyard = !aboveClouds;
    for (const rec of this.baseSceneryRoots) {
      rec.obj.visible = showGroundCourtyard && rec.vis;
      rec.obj.position.y = rec.baseY - riseDist;
      if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
    }
    this.hideP1TempleExtras(aboveClouds);

    // Main cliff altar (zone4CliffAltar):
    //   0..2s: hidden under courtyard
    //   2.0..4.35s: lifts cleanly beneath Liu Bai's feet at y = 0 as she sprints & launches onto P0 (ZERO floating!)
    //   4.35..17.0s: HIDDEN so there is ZERO faint grey grid blocking the downward vista of the burning hall, wheatfield fire-sea, villages & river!
    //   17.0..21.4s: re-anchored flush at y = 0 for Pillar-Top Standoff, Freeze Frame & Phase-2 (hidden only during the 3f silhouette cut!)
    const showCliffAltar = !inSilhouetteCut && ((lifted && t < 4.35) || aboveClouds);
    cw.root.visible = showCliffAltar;
    cw.root.position.set(0, -P2_TEMPLE_OFFSET_Y, -P2_TEMPLE_OFFSET_Z);
    cw.zone1Ascent.visible = false;
    cw.zone2Branches.visible = false;
    cw.zone3CloudSteps.visible = false;
    cw.sweepingBeam.visible = false;

    const tiltRoll = evalAltarTiltRoll(t);
    cw.zone4CliffAltar.rotation.z = aboveClouds ? 0 : tiltRoll;
    cw.zone4CliffAltar.visible = showCliffAltar;
    for (const ch of cw.zone4CliffAltar.children) {
      if (ch.name === 'shadowTile' || ch === cw.forkChevrons || ch === cw.bianzhongRack || cw.bianzhongBells.includes(ch as THREE.Group)) {
        ch.visible = false;
      } else {
        ch.visible = showCliffAltar;
      }
    }

    cw.zone4CloudPeaks.visible = aboveClouds && !inSilhouetteCut;
    if (aboveClouds) {
      cw.zone4CloudPeaks.position.y = 0;
    }
    cw.altarLight.intensity = aboveClouds && !inSilhouetteCut ? 1.8 : 0;

    // Spiral debris platforms, ambient fragments, Shi Lei's rock spire, beam, column & splittable bell (2.0..17.0s)
    const showSpiral = lifted && !aboveClouds;
    this.spiralGroup.visible = showSpiral;
    if (showSpiral) {
      const liftProg = smooth(clamp01((t - T_LIFTOFF) / 1.45));
      // Only render platforms near the hero's current progression window AND never let future south-side chunks block camera sightline!
      const curIdx = hr.jumpIdx >= 0 ? hr.jumpIdx : 0;
      for (let i = 0; i < SPIRAL_STONES.length; i++) {
        const st = SPIRAL_STONES[i];
        const m = this.stoneMeshes[i];
        const shattered = this.shatteredStones.has(i);
        const cx = (st.arr[0] + st.dep[0]) * 0.5;
        const cy = (st.arr[1] + st.dep[1]) * 0.5;
        const cz = (st.arr[2] + st.dep[2]) * 0.5;
        const inWindow = i >= curIdx - 2 && i <= curIdx + 1;
        // Never allow an upcoming platform south of hero to overhang between camera and hero during mid-air QTE1 / QTE3!
        const blocksCam = i > curIdx && cz > hr.z + 0.5 && cy > hr.y + 1.2;
        const hideDuringQte3 = t >= 12.20 && t <= 13.15 && i > 8;
        m.visible = !shattered && inWindow && !blocksCam && !hideDuringQte3;
        if (m.visible) {
          // Level the stone gently as hero steps onto it so boots stay flush on top surface!
          const activeWeight = t >= st.tArr - 0.15 && t <= st.tDep + 0.10 ? 1.0 : 0.0;
          const riseOff = (1 - liftProg) * -4.5;
          const bob = (1 - activeWeight) * Math.sin(t * 1.6 + i * 1.1) * 0.18;
          m.position.set(cx, cy + riseOff + bob, cz);
          const tiltScale = 1 - activeWeight * 0.85;
          m.rotation.set(
            st.tiltX * tiltScale,
            st.yaw + (1 - activeWeight) * Math.sin(t * 0.55 + i) * st.spinRate * 1.8,
            st.tiltZ * tiltScale,
          );
        }
      }

      // Coherent grouped architectural ruins rising deliberately alongside the ascent (ZERO scattered sky blocks!)
      const dtLift = Math.max(0, t - T_LIFTOFF);
      for (let k = 0; k < this.ambientFrags.length; k++) {
        const f = this.ambientFrags[k];
        const fy = f.basePos[1] + dtLift * f.riseRate;
        f.mesh.visible = Math.abs(fy - hr.y) < 22.0;
        if (f.mesh.visible) {
          const sway = Math.sin(t * 0.55 + f.swayPhase) * 0.08;
          f.mesh.position.set(f.basePos[0], fy + Math.sin(t * 0.9 + f.swayPhase) * 0.25, f.basePos[2]);
          f.mesh.rotation.set(
            f.baseRot[0] + sway,
            f.baseRot[1] + dtLift * 0.04 * (k % 2 === 0 ? 1 : -1),
            f.baseRot[2] - sway * 0.7,
          );
        }
      }

      // Shi Lei's separate taller jagged rock spire right beneath his boots!
      if (this.shileiSpire) {
        this.shileiSpire.visible = true;
        this.shileiSpire.position.set(br.x, br.y, br.z);
        this.shileiSpire.rotation.y = Math.sin(t * 0.25) * 0.08;
      }

      // QTE #1 (6.80s 断梁): Massive burning vermilion crossbeam sweeps horizontally directly underneath Liu Bai's double-jump arc!
      if (this.sweepingBeam) {
        if (t >= 6.25 && t <= 7.45) {
          const bu = clamp01((t - 6.25) / 1.20);
          this.sweepingBeam.visible = true;
          // At t = 6.85..6.95s, beam sweeps cleanly through (3.6, 16.0, -5.2) RIGHT underneath Liu Bai's double-jump boots!
          this.sweepingBeam.position.set(lerp(8.2, -1.4, bu), lerp(16.6, 15.3, bu), lerp(-5.4, -4.8, bu));
          this.sweepingBeam.rotation.set(0.06, 0.24 + bu * 0.14, -0.04 + Math.sin(bu * Math.PI) * 0.05);
        } else {
          this.sweepingBeam.visible = false;
        }
      }

      // Auto-dodge (11.1s..12.0s): Sheared crimson lacquer column sweeping overhead as Liu Bai slides across P7!
      if (this.fallingColumn) {
        if (t >= 11.15 && t <= 12.10) {
          const cu = clamp01((t - 11.15) / 0.95);
          this.fallingColumn.visible = true;
          this.fallingColumn.position.set(lerp(-4.8, 0.2, cu), lerp(39.2, 37.3, cu), lerp(-7.8, -5.6, cu));
          this.fallingColumn.rotation.set(0.12, 0.35, -0.14 - cu * 0.25);
        } else {
          this.fallingColumn.visible = false;
        }
      }

      // QTE #3 (12.70s 铜钟): Great Bronze Bell hurtling prominently toward Liu Bai on P8 -> splits cleanly into TWO visible halves on hit!
      if (this.bronzeBell) {
        if (t >= 12.15 && t <= 13.75) {
          this.bronzeBell.root.visible = true;
          const u = clamp01((t - 12.15) / 1.50);
          // Passes directly in front/above Liu Bai at (2.5, 42.3, -5.6) right around t=12.70..12.85s so split halves frame her!
          const bx = lerp(4.2, 0.8, u);
          const by = lerp(46.2, 39.2, u);
          const bz = lerp(-9.8, -1.6, u);
          this.bronzeBell.root.position.set(bx, by, bz);
          this.bronzeBell.root.scale.setScalar(1.08);
          this.bronzeBell.root.rotation.set(0.22 + u * 0.28, -0.25, 0);

          if (this.bellCleaved && this.bellSplitT >= 0 && t >= this.bellSplitT) {
            const su = clamp01((t - this.bellSplitT) / 0.65);
            const sep = 0.55 + su * 4.4;
            const drop = su * su * 2.4;
            this.bronzeBell.leftHalf.position.set(-sep, -drop * 0.4, su * 0.9);
            this.bronzeBell.leftHalf.rotation.set(su * 1.1, -su * 1.5, su * 1.8);
            this.bronzeBell.rightHalf.position.set(sep, -drop * 0.3, su * 0.9);
            this.bronzeBell.rightHalf.rotation.set(-su * 1.0, su * 1.6, -su * 1.7);
          } else {
            this.bronzeBell.leftHalf.position.set(0, 0, 0);
            this.bronzeBell.leftHalf.rotation.set(0, 0, 0);
            this.bronzeBell.rightHalf.position.set(0, 0, 0);
            this.bronzeBell.rightHalf.rotation.set(0, 0, 0);
          }
        } else {
          this.bronzeBell.root.visible = false;
        }
      }
    }

    // Voxel lightning gather anchored directly on Shi Lei's raised halberd blade head (17.25..19.00s — ZERO smooth white ball!)
    if (this.halberdLightning) {
      if (t >= 17.25 && t < T_FLASH_START) {
        const gu = clamp01((t - 17.25) / (T_FLASH_START - 17.25));
        this.halberdLightning.root.visible = true;
        this.halberdLightning.root.position.set(br.x - 0.68, br.y + 2.58, br.z + 0.08);
        this.halberdLightning.update(t, gu);
      } else {
        this.halberdLightning.root.visible = false;
      }
    }
    if (this.crossSlashGroup) {
      this.crossSlashGroup.visible = inSilhouetteCut;
    }

    // Foreground pass-by objects dropping downward between camera & hero (3-layer parallax — strictly along outer edges!)
    if (this.passByEave) {
      if (t >= 2.15 && t <= 3.10) {
        const u = clamp01((t - 2.15) / 0.95);
        this.passByEave.visible = true;
        this.passByEave.position.set(lerp(4.4, 5.1, u), lerp(4.2, -5.8, u * u), lerp(3.4, 3.8, u));
        this.passByEave.rotation.set(0.18 + u * 0.55, 0.35, -0.14 - u * 0.42);
      } else {
        this.passByEave.visible = false;
      }
    }
    if (this.passByTree) {
      if (t >= 3.45 && t <= 4.65) {
        const u = clamp01((t - 3.45) / 1.20);
        this.passByTree.visible = true;
        // Sweep strictly along far-left outer edge so it NEVER crosses over Liu Bai!
        this.passByTree.position.set(lerp(-9.4, -10.2, u), lerp(6.8, -5.6, u), lerp(0.8, 0.6, u));
        this.passByTree.scale.setScalar(0.82);
        this.passByTree.rotation.set(0, 0.4, 0.08 * Math.sin(t * 7));
      } else {
        this.passByTree.visible = false;
      }
    }
    if (this.passByCrowBatch) {
      const showCrows = t >= 4.40 && t <= 6.20;
      if (showCrows) {
        this.passByCrowBatch.reset();
        const u = clamp01((t - 4.40) / 1.80);
        for (let i = 0; i < 7; i++) {
          const seed = i * 2.17;
          const cx = lerp(-9.0, 8.5, u) + Math.sin(seed * 2.1) * 2.6;
          const cy = hr.y + lerp(2.5, -6.5, u) + Math.cos(seed * 1.6) * 1.4;
          const cz = lerp(1.5, -5.5, u) + Math.sin(seed * 3.1) * 2.4;
          const flap = Math.sin(t * 22.0 + seed * 4.0) * 0.58;
          this.passByCrowBatch.pushTilted(cx, cy, cz, 0.13, 0.09, 0.28, 0.15, -0.5, 0, 0x14161c, 0x242832, 0x0a0c10);
          this.passByCrowBatch.pushTilted(cx - 0.18, cy + Math.sin(flap) * 0.09, cz, 0.26, 0.04, 0.12, 0, -0.5, flap, 0x101218, 0x20242e, 0x080a0e);
          this.passByCrowBatch.pushTilted(cx + 0.18, cy + Math.sin(flap) * 0.09, cz, 0.26, 0.04, 0.12, 0, -0.5, -flap, 0x101218, 0x20242e, 0x080a0e);
        }
        this.passByCrowBatch.mesh.visible = true;
        this.passByCrowBatch.commit();
      } else {
        this.passByCrowBatch.mesh.visible = false;
      }
    }

    // Cloud wisps brushing downward past lens during 15.0..17.0s cloud punch!
    const cp = worldCamera.position;
    const camQ = worldCamera.quaternion;
    const camFwd = V3(0, 0, -1).applyQuaternion(camQ).normalize();
    const camRight = V3(1, 0, 0).applyQuaternion(camQ).normalize();
    const camUp = V3(0, 1, 0).applyQuaternion(camQ).normalize();
    for (const w of this.fgCloudWisps) {
      if (t >= w.t0 && t <= w.t1) {
        const u = clamp01((t - w.t0) / Math.max(0.05, w.t1 - w.t0));
        w.mesh.visible = true;
        const yOff = lerp(3.4, -3.2, u);
        w.mesh.position.set(
          cp.x + camFwd.x * 3.4 + camRight.x * w.baseX + camUp.x * yOff,
          cp.y + camFwd.y * 3.4 + camRight.y * w.baseX + camUp.y * yOff,
          cp.z + camFwd.z * 3.4 + camRight.z * w.baseX + camUp.z * yOff,
        );
        w.mesh.quaternion.copy(camQ);
        (w.mesh.material as THREE.MeshBasicMaterial).opacity = w.baseOp * Math.sin(u * Math.PI);
      } else {
        w.mesh.visible = false;
      }
    }
    // Fast foreground architectural chunks whipping downward past outer camera edges during the 3 downward height shots (strong near/mid/far parallax!)
    for (const fg of this.fgParallaxChunks) {
      if (t >= fg.t0 && t <= fg.t1) {
        const u = clamp01((t - fg.t0) / Math.max(0.05, fg.t1 - fg.t0));
        fg.mesh.visible = true;
        const yOff = lerp(3.2, -3.6, u);
        fg.mesh.position.set(
          cp.x + camFwd.x * fg.depth + camRight.x * (fg.side * fg.lat) + camUp.x * yOff,
          cp.y + camFwd.y * fg.depth + camRight.y * (fg.side * fg.lat) + camUp.y * yOff,
          cp.z + camFwd.z * fg.depth + camRight.z * (fg.side * fg.lat) + camUp.z * yOff,
        );
        fg.mesh.rotation.set(fg.rot0[0] + u * 0.35, fg.rot0[1] + u * 0.25, fg.rot0[2] - u * 0.28);
      } else {
        fg.mesh.visible = false;
      }
    }

    // Physical cloud banks anchored around y = 49..65m (pierced cleanly during 14.5..17.0s!)
    const inCloudBand = !aboveClouds && hr.y >= 36.0;
    this.cloudPassGroup.visible = inCloudBand;
    if (inCloudBand) {
      for (const layer of this.cloudPassLayers) {
        const relY = layer.altY - hr.y;
        layer.mesh.position.y = layer.altY;
        const visFade = 1.0 - clamp01(Math.abs(relY) / 18.0);
        (layer.mesh.material as THREE.MeshBasicMaterial).opacity = 0.72 * visFade;
      }
    }
  }

  lockPermanentPhase2Arena() {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    for (const rec of this.baseSceneryRoots) {
      rec.obj.visible = false;
      rec.obj.position.y = rec.baseY;
      if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
    }
    this.hideP1TempleExtras(true);
    this.spiralGroup.visible = false;
    if (this.halberdLightning) this.halberdLightning.root.visible = false;
    if (this.crossSlashGroup) this.crossSlashGroup.visible = false;
    this.hazardBatch.mesh.visible = false;
    this.cloudPassGroup.visible = false;
    this.passByGroup.visible = false;
    if (this.boltTele) this.boltTele.g.visible = false;
    this.qte?.setBranchPrompt(null);

    for (const s of this.p1ArenaSolids) s.on = false;
    if (!this.p2TopologyApplied) {
      this.p2TopologyApplied = true;
      for (const sp of P2_TEMPLE_CLIFF_LAYOUT.solids) {
        this.p2ArenaSolids.push(this.host.solids.add({
          kind: 'cover', shape: 'box',
          x: sp.x, z: sp.z, hx: sp.hx, hz: sp.hz, maxY: sp.maxY, baseY: 0, slam: true,
        }));
      }
    } else {
      for (const s of this.p2ArenaSolids) s.on = true;
    }

    this.host.grid.setPit(this.host.sp.box, 'ditch');
    for (const r of P2_TEMPLE_CLIFF_LAYOUT.dryRects) {
      this.host.grid.set(r, FLOOR);
    }

    cw.root.visible = true;
    cw.root.position.set(0, -P2_TEMPLE_OFFSET_Y, -P2_TEMPLE_OFFSET_Z);
    cw.zone1Ascent.visible = false;
    cw.zone2Branches.visible = false;
    cw.zone3CloudSteps.visible = false;
    cw.zone4CliffAltar.rotation.z = 0;
    cw.zone4CliffAltar.visible = true;
    cw.zone4CloudPeaks.visible = true;
    cw.zone4CloudPeaks.position.y = 0;
    cw.sweepingBeam.visible = false;
    for (const ch of cw.zone4CliffAltar.children) {
      if (ch.name === 'shadowTile' || ch === cw.forkChevrons || ch === cw.bianzhongRack || cw.bianzhongBells.includes(ch as THREE.Group)) {
        ch.visible = false;
      } else {
        ch.visible = true;
      }
    }
    cw.altarLight.intensity = 1.8;
    this.volClouds.clearBolts();

    this.syncRiseVisuals({
      shiftT: T2_SHIFT_DUR,
      riseDist: 110.0,
      heroY: 0,
      midYOverride: -110.0,
      brakeOvershootY: 0,
      hallSplit: true,
      perimeterTrace: false,
      fractureRimOn: false,
      stokeCrater: true,
      punchAmt: 0,
      breakout: 0,
      skyMood: 2.0,
      stars: 0.72,
      fireGlow: 0.72,
      duskRim: 0.85,
      cloudMode: 'p2',
      cloudY: -4.2,
      rushAmt: 0,
      stormRim: 0,
      groundReflectAmt: 0,
      coldRimOn: false,
      holdGlow: 0,
      dt: 0.001,
    });
    this.setMoodState('p2');
    followShadow(0, 0);
    lightFocus.set(0, 0, 0);
  }

  restoreGroundForDescent() {
    this.qte?.setBranchPrompt(null);
    if (this.boltTele) this.boltTele.g.visible = false;
    this.spiralGroup.visible = false;
    if (this.halberdLightning) this.halberdLightning.root.visible = false;
    if (this.crossSlashGroup) this.crossSlashGroup.visible = false;
    this.cloudPassGroup.visible = false;
    if (this.chaseWorld) {
      this.chaseWorld.root.visible = false;
      this.chaseWorld.root.position.set(0, 0, 0);
      this.chaseWorld.zone4CliffAltar.rotation.z = 0;
    }
    this.volClouds.worldOffset.set(0, 0, 0);
    for (const s of this.p2ArenaSolids) s.on = false;
    for (const s of this.p1ArenaSolids) s.on = true;
    for (const rec of this.baseSceneryRoots) {
      rec.obj.visible = rec.vis;
      rec.obj.position.y = rec.baseY;
      if (!rec.obj.matrixAutoUpdate) rec.obj.updateMatrix();
    }
    this.host.grid.set(this.host.sp.box, FLOOR);
    this.host.refreshNav();
  }

  // ------------------------------------------------------------------ Camera Grammar (3-Layer Parallax + 3 Downward Height Vista Shots!)

  private resolveShotId(t: number): number {
    if (t < T_LIFTOFF) return 0;          // 0.00..2.00s: Omen & Hall Split
    if (t < T_SPIRAL_START) return 1;     // 2.00..4.00s: Liftoff & first leap onto roof chunk
    if (t < 6.20) return 20;              // 4.00..6.20s: Downward Height Shot #1 (shrinking burning hall & first wheatfield below feet!)
    if (t < 7.55) return 21;              // 6.20..7.55s: QTE #1 Crossbeam Double-Jump
    if (t < 9.05) return 22;              // 7.55..9.05s: Downward Height Shot #2 (burning wheatfield sea, villages & river opening below!)
    if (t < 10.45) return 23;             // 9.05..10.45s: QTE #2 Lightning-Warned Slab Dash
    if (t < 12.15) return 24;             // 10.45..12.15s: Downward Height Shot #3 (aerial wildfire live map far below feet!)
    if (t < T_CLOUD_ENTER) return 25;     // 12.15..15.00s: QTE #3 Great Bronze Bell Cleave against stormcloud belly
    if (t < T_CLOUD_EXIT) return 3;       // 15.00..17.00s: Cloud Punch low silhouette shot
    if (t < T_FLASH_WHITE_END) return 4;  // 17.00..19.067s: Pillar-Top Standoff side medium shot + 2f pure white flash!
    if (t < T_FLASH_END) return 41;       // 19.067..19.167s: 3f High-Contrast Staggered Silhouette Cross!
    return 5;                             // 19.167..21.40s: Post-cross back-to-back -> 1.0s Moonlit Freeze Frame -> Phase-2 cam!
  }

  private evalChaseCamFrame(t: number): { base: [number, number, number]; look: [number, number, number]; fov: number } {
    const sk = this.slowCamK;
    const hr = this.lastHeroSample;
    const br = this.lastBossSample;

    // Shot 0 (0.00..2.00s): Keep approved low behind-left-shoulder omen & hall split shot!
    if (t < T_LIFTOFF) {
      const u = smooth(t / T_LIFTOFF);
      return {
        base: [lerp(-3.95, -4.10, u), lerp(1.38, 1.44, u), lerp(6.65, 6.85, u)],
        look: [lerp(-0.05, 0.05, u), lerp(1.46, 1.75, u), lerp(-3.2, -4.4, u)],
        fov: lerp(48, 52, u),
      };
    }

    // Shot 1 (2.00..4.00s): Low shot past north rim as courtyard & burning hall sink -> pans smoothly up with Liu Bai's first leap onto P0!
    if (t < T_SPIRAL_START) {
      const u = smooth((t - T_LIFTOFF) / (T_SPIRAL_START - T_LIFTOFF));
      return {
        base: [lerp(-5.35, -7.2, u), lerp(1.52, hr.y + 1.85, u), lerp(6.25, hr.z + 6.8, u)],
        look: [lerp(-0.05, hr.x * 0.72, u), lerp(1.42, hr.y + 1.85, u), lerp(-4.8, hr.z - 2.6, u)],
        fov: lerp(48, 52, u),
      };
    }

    // Shot 2A (4.00..6.20s): DOWNWARD HEIGHT SHOT #1 — looks down over her boots onto the shrinking burning Main Hall & nearest burning wheatfield!
    if (t < 6.20) {
      const u = smooth((t - T_SPIRAL_START) / 2.20);
      return {
        base: [hr.x - lerp(4.0, 4.6, u), hr.y + lerp(4.6, 5.2, u), hr.z + lerp(6.2, 6.6, u)],
        look: [hr.x + lerp(0.5, 0.8, u), hr.y - lerp(2.0, 2.8, u), hr.z - lerp(5.5, 6.8, u)],
        fov: 58,
      };
    }

    // Shot 2B (6.20..7.55s): QTE #1 Crossbeam Double-Jump — dynamic high-side 3/4 showing sweeping beam, Shi Lei's natural rock cliff & fire horizon!
    if (t < 7.55) {
      return {
        base: [hr.x + 5.0 - sk * 0.4, hr.y + 2.25, hr.z + 6.8 - sk * 0.4],
        look: [lerp(hr.x, br.x, 0.22), hr.y + 0.85, hr.z - 2.6],
        fov: 54 - sk * 2.5,
      };
    }

    // Shot 2C (7.55..9.05s): DOWNWARD HEIGHT SHOT #2 — steeper look down over her boots at the burning Main Hall, vast wheatfield fire-sea, villages & river!
    if (t < 9.05) {
      const u = smooth((t - 7.55) / 1.50);
      return {
        base: [hr.x + lerp(4.2, 3.8, u), hr.y + lerp(5.4, 6.0, u), hr.z + lerp(6.6, 6.8, u)],
        look: [hr.x - lerp(0.8, 1.4, u), hr.y - lerp(3.2, 3.8, u), hr.z - lerp(7.2, 8.6, u)],
        fov: 60,
      };
    }

    // Shot 2D (9.05..10.45s): QTE #2 Lightning-Warned Slab Dash — high-angle 3/4 keeping square ground telegraph & burning valley below crystal-clear!
    if (t < 10.45) {
      return {
        base: [hr.x - 4.4 + sk * 0.3, hr.y + 3.45, hr.z + 6.6 - sk * 0.3],
        look: [lerp(hr.x, br.x, 0.16), hr.y - 0.35, hr.z - 2.8],
        fov: 55 - sk * 2.5,
      };
    }

    // Shot 2E (10.45..12.15s): DOWNWARD HEIGHT SHOT #3 — high-altitude steep aerial look past her sliding silhouette onto the full burning wildfire live map (hall + wheatfields + villages + river)!
    if (t < 12.15) {
      const u = smooth((t - 10.45) / 1.70);
      return {
        base: [hr.x - lerp(3.6, 4.0, u), hr.y + lerp(5.8, 6.4, u), hr.z + lerp(6.4, 6.6, u)],
        look: [hr.x + lerp(0.6, 1.0, u), hr.y - lerp(3.6, 4.4, u), hr.z - lerp(8.2, 9.6, u)],
        fov: 62,
      };
    }

    // Shot 2F (12.15..15.00s): QTE #3 Great Bronze Bell Cleave & approach to thundercloud ceiling — low upward framing showing split bell halves & lightning-lit stormclouds!
    if (t < T_CLOUD_ENTER) {
      return {
        base: [hr.x + 4.1 - sk * 0.3, hr.y + 1.15, hr.z + 6.8 - sk * 0.4],
        look: [lerp(hr.x, br.x, 0.22), hr.y + 2.15, hr.z - 2.6],
        fov: 54 - sk * 2.5,
      };
    }

    // Shot 3 (15.00..17.00s): Inside 70..95m volumetric thunderclouds — dramatic low upward silhouette follow!
    if (t < T_CLOUD_EXIT) {
      const u = smooth((t - T_CLOUD_ENTER) / (T_CLOUD_EXIT - T_CLOUD_ENTER));
      const camX = hr.x * 0.55 + lerp(-2.8, 2.2, u);
      const camY = hr.y + 0.75;
      const camZ = hr.z + 7.2;
      return {
        base: [camX, camY, camZ],
        look: [lerp(hr.x, br.x, 0.22), hr.y + 2.60, hr.z - 2.4],
        fov: 54,
      };
    }

    // Shot 4 (17.00..19.067s): Pillar-Top Standoff side medium shot — BOTH Shi Lei (including full raised halberd + voxel lightning, ZERO left/top clip!) & Liu Bai cleanly inside frame!
    if (t < T_FLASH_WHITE_END) {
      const u = smooth(clamp01((t - T_CLOUD_EXIT) / (T_FLASH_START - T_CLOUD_EXIT)));
      return {
        base: [lerp(-0.20, -0.26, u), lerp(1.66, 1.62, u), lerp(11.1, 10.6, u) - sk * 0.35],
        look: [lerp(-0.14, -0.18, u), lerp(1.62, 1.58, u), lerp(-0.45, -0.55, u)],
        fov: lerp(47, 46, u) - sk * 1.4,
      };
    }

    // Shot 4B (19.067..19.167s): 3-Frame High-Contrast Silhouette Cross — cleanly frames Liu Bai (upper-left foreground) & Shi Lei (lower-right background) + bold horizontal slash!
    if (t < T_FLASH_END) {
      return {
        base: [0.0, 1.48, 9.6],
        look: [0.0, 1.38, 0.0],
        fov: 48,
      };
    }

    // Shot 5 (19.167..21.40s): Iconic Post-Cross Back-to-Back -> 1.0s Moonlit Freeze Frame — BOTH Liu Bai (left third) & Shi Lei kneeling on one knee (right third) 100% uncropped!
    const fu = clamp01((t - T_FLASH_END) / (T_FREEZE_END - T_FLASH_END));
    return {
      base: [lerp(-1.52, -1.56, fu), lerp(1.06, 1.02, fu), lerp(6.15, 5.92, fu)],
      look: [lerp(0.18, 0.16, fu), lerp(1.24, 1.24, fu), lerp(-2.90, -2.95, fu)],
      fov: lerp(50, 49, fu),
    };
  }

  private startCineShot() {
    const H = () => this.camHeroAnchor;
    const focusHeroBox = () => {
      const h = H();
      return { min: [h.x - 2.0, h.y - 0.3, h.z - 2.2] as const, max: [h.x + 2.0, h.y + 2.7, h.z + 2.2] as const, margin: 0.14 };
    };
    const focusAltarBox = () => ({
      min: [-4.8, -0.3, -4.4] as const,
      max: [ 4.8,  3.5,  2.4] as const,
      margin: 0.16,
    });
    const cb = () => this.evalChaseCamFrame(this.shiftT).base;
    const cl = () => this.evalChaseCamFrame(this.shiftT).look;

    const knots: CineShotKnot[] = [
      { t: 0.00, cut: true, base: cb, look: cl, fov: 48, lens: { focusBox: focusHeroBox, aperture: 0.20, bgScale: 0.16, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0, letterbox: 0.5 } },
      { t: 0.35, base: cb, look: cl, fov: 49, lens: { focusBox: focusHeroBox, aperture: 0.22, bgScale: 0.16, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0, letterbox: 1.0 } },
      { t: T_LIFTOFF, cut: true, base: cb, look: cl, fov: 49, lens: { focusBox: focusHeroBox, aperture: 0.16, bgScale: 0.12, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0.04, letterbox: 1.0 } },
      { t: T_SPIRAL_START, cut: true, base: cb, look: cl, fov: 58, lens: { focusBox: focusHeroBox, aperture: 0.12, bgScale: 0.10, exposure: 1.0, halation: 0.12, grain: 0.07, vignette: 0.10, speedBlur: 0.05, letterbox: 1.0 } },
      { t: 6.20, cut: true, base: cb, look: cl, fov: 54, lens: { focusBox: focusHeroBox, aperture: 0.14, bgScale: 0.12, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.12, speedBlur: 0.06, letterbox: 1.0 } },
      { t: 7.55, cut: true, base: cb, look: cl, fov: 60, lens: { focusBox: focusHeroBox, aperture: 0.12, bgScale: 0.10, exposure: 1.0, halation: 0.12, grain: 0.07, vignette: 0.10, speedBlur: 0.05, letterbox: 1.0 } },
      { t: 9.05, cut: true, base: cb, look: cl, fov: 55, lens: { focusBox: focusHeroBox, aperture: 0.14, bgScale: 0.12, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.12, speedBlur: 0.06, letterbox: 1.0 } },
      { t: 10.45, cut: true, base: cb, look: cl, fov: 62, lens: { focusBox: focusHeroBox, aperture: 0.12, bgScale: 0.10, exposure: 1.0, halation: 0.12, grain: 0.07, vignette: 0.10, speedBlur: 0.06, letterbox: 1.0 } },
      { t: 12.15, cut: true, base: cb, look: cl, fov: 54, lens: { focusBox: focusHeroBox, aperture: 0.16, bgScale: 0.12, exposure: 1.0, halation: 0.15, grain: 0.08, vignette: 0.12, speedBlur: 0.06, letterbox: 1.0 } },
      { t: T_CLOUD_ENTER, cut: true, base: cb, look: cl, fov: 54, lens: { focusBox: focusHeroBox, aperture: 0.18, bgScale: 0.14, exposure: 1.0, halation: 0.18, grain: 0.10, vignette: 0.16, speedBlur: 0.08, letterbox: 1.0 } },
      { t: T_CLOUD_EXIT, cut: true, base: cb, look: cl, fov: 47, lens: { focusBox: focusAltarBox, aperture: 0.16, bgScale: 0.12, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_FLASH_START, cut: true, base: cb, look: cl, fov: 46, hold: true, lens: { focusBox: focusAltarBox, aperture: 0.0, bgScale: 0.0, exposure: 1.0, halation: 0.0, grain: 0.0, vignette: 0.0, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_FLASH_WHITE_END, cut: true, base: cb, look: cl, fov: 48, hold: true, lens: { focusBox: focusAltarBox, aperture: 0.0, bgScale: 0.0, exposure: 1.0, halation: 0.0, grain: 0.0, vignette: 0.0, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_FLASH_END, cut: true, base: cb, look: cl, fov: 49, hold: true, lens: { focusBox: focusHeroBox, aperture: 0.20, bgScale: 0.14, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_FREEZE_START, base: cb, look: cl, fov: 49, hold: true, lens: { focusBox: focusHeroBox, aperture: 0.20, bgScale: 0.14, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_FREEZE_END, base: cb, look: cl, fov: 48, hold: true, lens: { focusBox: focusHeroBox, aperture: 0.16, bgScale: 0.12, exposure: 1.0, halation: 0.12, grain: 0.06, vignette: 0.12, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T2_SHIFT_DUR, base: 'normal', look: 'normal', fov: 'normal', hold: true, lens: { aperture: 0, bgScale: 0, exposure: 1.0, halation: 0, grain: 0, vignette: 0, speedBlur: 0, letterbox: 0 } },
    ];

    const impulses: CineShotImpulse[] = [
      { kind: 'shockwave', at: 1.56, dur: 0.45, x: 0.50, y: 0.44, r0: 0.04, r1: 1.10, width: 0.08, amp: 0.045 },
      { kind: 'shockwave', at: 12.75, dur: 0.42, x: 0.50, y: 0.46, r0: 0.04, r1: 1.08, width: 0.08, amp: 0.040 },
      { kind: 'shockwave', at: 19.02, dur: 0.46, x: 0.50, y: 0.48, r0: 0.04, r1: 1.20, width: 0.09, amp: 0.055 },
    ];
    this.cineShot.start(knots, { impulses, skipAfter: 0.45, driveLens: true, holdUi: true });
  }

  start(qteMode: SetpieceQteMode) {
    if (this.shifted || this.active) return;
    this.active = true;
    this.shiftT = 0;
    this.frozenShiftT = null;
    this.slowCamK = 0;
    this.lastShotId = -1;
    this.doubleJumpBoost = false;
    this.dashBoost = false;
    this.bellCleaved = false;
    this.bellSplitT = -1;
    this.flashHit = false;
    this.hurtTimer = 0;
    this.cloudFlashAcc = 0;
    this.stormZapAcc = 0;
    this.audioModAcc = 0;
    this.fxMask = 0;
    this.audioMask = 0;
    this.shatteredStones.clear();
    this.debrisChunks = [];
    this.heroCtrl.reset();
    this.bossCtrl.reset();
    const ha = this.host.heroActor();
    const ba = this.host.bossActor();
    this.heroRestSeams = ha ? captureRestSeamDists(ha) : null;
    this.bossRestSeams = ba ? captureRestSeamDists(ba) : null;

    this.ensureWorldBuilt();
    this.passByGroup.visible = true;
    this.qte?.setBranchPrompt(null);
    if (this.boltTele) this.boltTele.g.visible = false;
    this.pendingCameraCut = true;

    this.host.hideBossBanner?.();
    this.host.onShiftStart?.();
    GRADE.setpieceHdr = true;
    GRADE.flashHold = false;
    this.host.setHeroInv(40);

    // 4-Beat QTE Chain (missDamage = 6 -> full miss = 100 - 4*6 = 76 HP):
    //   1. 6.80s Jump (tap): mid-air double-jump over sweeping crossbeam
    //   2. 9.60s Dash (tap): dash off lightning-warned stone slab before bolt shatters it
    //   3. 12.70s Attack (tap): slash arc splits hurtling bronze bell in two (blade stays sheathed!)
    //   4. 17.65s prep / 18.85s release Attack (hold_release): 藏锋 coil -> release white-flash cross-slash!
    if (this.qte) {
      this.qte.start(
        [
          {
            id: 'temple_v3_beam_jump',
            at: T_QTE1_BEAM,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.35,
            window: 0.90,
            color: 0x74d8ff,
            onHit: () => this.onQte1BeamHit(),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_v3_bolt_dash',
            at: T_QTE2_BOLT,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.35,
            window: 0.90,
            color: 0xffe478,
            onHit: () => this.onQte2DashHit(),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_v3_bell_cleave',
            at: T_QTE3_BELL,
            btn: 'attack',
            kind: 'tap',
            slowScale: 0.34,
            window: 0.95,
            color: 0xffd268,
            onHit: () => this.onQte3BellHit(),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_v3_flash_iai',
            prepAt: T_QTE4_PREP,
            at: T_QTE4_REL,
            btn: 'attack',
            kind: 'hold_release',
            slowScale: 0.32,
            window: 0.95,
            color: 0xe8f4ff,
            onHoldProgress: (charge) => {
              if (charge > 0.25 && Math.random() < 0.35) {
                fxSparks(V3(STANDOFF_HERO[0] - 0.15, 0.95, STANDOFF_HERO[1] + 0.15), 0xffe8a0, 3, 2.2, { life: 0.22 });
              }
            },
            onHit: () => this.onQte4FlashHit(),
            onMiss: () => this.triggerMissHurt(),
          },
        ],
        {
          seenKey: 'temple_v3_rise_parkour',
          slowScale: 0.35,
          hitstopDur: 0,
          defaultWindow: 0.92,
          firstWindow: 1.15,
          skipAfter: 0.45,
          missDamage: 6,
          onVibrate: this.host.onVibrate,
          onMissDamage: this.host.onQteMissDamage,
          onComplete: this.host.onQteComplete,
        },
      );
      if (qteMode !== null) this.qte.setDebugMode(qteMode);
    }

    this.host.setHeroScriptPose(null);
    this.startCineShot();
    bindSetpieceAudioClock(() => this.shiftT, true);
    this.host.onBossShout?.('cangtian', 1.25);
    saySetpieceVoice('chulei', 'sp_temple_cangtian', 0.95);
    cue('spThunderNear', 0.92);
    shake(0.28 * TUNE.shake);
  }

  private onQte1BeamHit() {
    this.doubleJumpBoost = true;
    const p = this.camHeroAnchor.clone();
    fxRing(p.clone().add(V3(0, 0.15, 0)), 0x8ce4ff, 3.0, { life: 0.34, width: 0.20, fill: 0.08 });
    fxSparks(p.clone().add(V3(0, 0.4, 0)), 0xa8ecff, 16, 5.4, { life: 0.32 });
    fxAfterimage(p, 1.4, 0x74d8ff, { life: 0.24 });
    cue('jump', 1.0);
    shake(0.18 * TUNE.shake);
  }

  private onQte2DashHit() {
    this.dashBoost = true;
    const p = this.camHeroAnchor.clone();
    dustBlocks(p.clone().add(V3(0, 0.08, 0)), 10);
    fxSparks(p.clone().add(V3(0, 0.7, 0)), 0xffe478, 18, 6.0, { life: 0.32 });
    fxAfterimage(p, 1.5, 0xffe478, { life: 0.24 });
    cue('dash', 1.0);
    shake(0.22 * TUNE.shake);
  }

  private onQte3BellHit() {
    this.bellCleaved = true;
    this.bellSplitT = this.shiftT;
    const bp = this.bronzeBell ? this.bronzeBell.root.position.clone() : this.camHeroAnchor.clone().add(V3(0, 1.4, -1.2));
    // Blade NEVER leaves sheath — pure iai slash arc cleaving the bronze bell down the middle!
    slashArc.scaledLine({
      a: bp.clone().add(V3(-2.6, -1.3, 0.6)),
      b: bp.clone().add(V3( 2.6,  1.6, -0.6)),
      palette: 'iai',
      cubeSize: 0.16,
      life: 0.34,
      hdrMul: 1.55,
    });
    fxFlare(bp, 0xffe478, 3.6, 0.34);
    fxRing(bp, 0xffdc70, 4.4, { life: 0.38, width: 0.24, fill: 0.08 });
    fxSparks(bp, 0xfff0a8, 28, 7.6, { life: 0.42 });
    this.spawnExplosionDebris(bp, 14, [0x43533d, 0xc29e4c, 0x285c4c], 7.4);
    cue('ultSlash', 1.0);
    cue('spBellShatter', 1.0, 0);
    shake(0.34 * TUNE.shake);
  }

  private onQte4FlashHit() {
    this.flashHit = true;
    cue('sheathe', 0.92);
    fxSparks(V3(STANDOFF_HERO[0], 1.1, STANDOFF_HERO[1]), 0xfff4c4, 18, 5.4, { life: 0.32 });
  }

  private triggerMissHurt() {
    this.hurtTimer = 0.32;
    fxSparks(this.camHeroAnchor.clone().add(V3(0, 1.0, 0)), 0xffaa60, 16, 5.0, { life: 0.32 });
    cue('hurt', 0.88);
    shake(0.24 * TUNE.shake);
  }

  private spawnExplosionDebris(center: THREE.Vector3, count: number, cols: [number, number, number], speed = 7.0, floorY?: number) {
    for (let k = 0; k < count; k++) {
      const ang = (k / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
      const sp = speed * (0.45 + Math.random() * 0.75);
      this.debrisChunks.push({
        pos: center.clone().add(V3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.5)),
        vel: V3(Math.cos(ang) * sp, 2.6 + Math.random() * 4.4, Math.sin(ang) * sp),
        rot: V3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        rotVel: V3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        sz: floorY !== undefined
          ? [0.14 + Math.random() * 0.08, 0.04 + Math.random() * 0.03, 0.16 + Math.random() * 0.08]
          : [0.18 + Math.random() * 0.24, 0.14 + Math.random() * 0.18, 0.20 + Math.random() * 0.24],
        c0: cols[0], c1: cols[1], c2: cols[2],
        life: floorY !== undefined ? 2.4 : (0.95 + Math.random() * 0.45),
        floorY,
      });
    }
  }

  private shatterStoneWithBolt(stoneIdx: number, seed: number) {
    if (this.shatteredStones.has(stoneIdx)) return;
    this.shatteredStones.add(stoneIdx);
    const st = SPIRAL_STONES[stoneIdx];
    const cx = (st.arr[0] + st.dep[0]) * 0.5;
    const cy = (st.arr[1] + st.dep[1]) * 0.5;
    const cz = (st.arr[2] + st.dep[2]) * 0.5;
    const tgt = V3(cx, cy, cz);
    const br = this.lastBossSample;
    this.lightning.strike({
      from: V3(br.x, br.y + 3.2, br.z),
      to: tgt,
      thickness: 0.22,
      branches: 3,
      restrikes: 2,
      groundArcs: false,
      conduct: false,
      screenFlash: false,
      sound: false,
      lightIntensity: 14,
      seed,
    });
    this.spawnExplosionDebris(tgt, 18, [0x505662, 0x7c3424, 0x32363e], 8.2);
    fxFlare(tgt, 0xd8ecff, 3.8, 0.34);
    fxSparks(tgt, 0xdceeff, 24, 7.2, { life: 0.42 });
    cue('spThunderNear', 0.94);
    shake(0.32 * TUNE.shake);
  }

  private updateDynamicHazardsAndFx(t: number, dt: number, hr: TempleT2RouteSample, br: BossT2RouteSample) {
    // 0) Omen perimeter shockwave (t = 0.62s)
    if (t >= 0.62 && !(this.fxMask & 1)) {
      this.fxMask |= 1;
      fxRing(V3(1.6, 0.08, -4.6), 0xffe478, 4.6, { life: 0.42, width: 0.24, fill: 0.06 });
      fxSparks(V3(1.6, 0.35, -4.6), 0xffe478, 18, 5.4, { life: 0.36 });
      cue('spArcZap', 0.90);
      shake(0.24 * TUNE.shake);
    }

    // 1) Hall-cleaving 3-bolt strike (t = 1.55s)
    if (t >= T_HALL_SPLIT && !(this.fxMask & 2)) {
      this.fxMask |= 2;
      this.volClouds.flashAt(0, 28, -22, 3.6, 56, 0.32);
      for (const sx of [-4.8, 0.0, 4.8]) {
        this.lightning.strike({
          from: V3(sx, 26, -12.5),
          to: V3(sx, 0.4, -12.5),
          thickness: sx === 0 ? 0.32 : 0.18,
          branches: 4,
          restrikes: 2,
          screenFlash: false,
          sound: false,
          lightIntensity: 14,
          seed: 155 + Math.abs(sx) * 19,
        });
      }
      this.spawnExplosionDebris(V3(0, 3.6, -12.0), 14, [0x4c4e56, 0x8a3424, 0x2a2c32], 8.6);
      fxChips(V3(0, 3.0, -11.0), [0x4c4e56, 0x7a3424, 0x363840], 26);
      fxSmoke(V3(0, 1.8, -11.0), 14, 5.6);
      cue('spRoofCrash', 1.0);
      cue('spThunderNear', 0.95);
      shake(0.52 * TUNE.shake);
    }

    // 2) Audio timeline choreography (21.4s setpiece!)
    if (this.frozenShiftT == null) {
      syncSetpieceAudioEpoch(t);
      if (t >= T_LIFTOFF && !(this.audioMask & 1)) {
        this.audioMask |= 1;
        cue('spRockTear', 1.0);
        audio.startLoop('rumble', 'ub_sp_rumble_loop_', { gain: 0.22, rate: 0.78, fadeIn: 0.35, followSlow: true });
        audio.startLoop('wind_rise', 'ub_sp_wind_rise_', { gain: 0.14, rate: 0.80, fadeIn: 0.45, followSlow: true, loop: true });
      }
      if (t >= T_SPIRAL_START && !(this.audioMask & 2)) {
        this.audioMask |= 2;
        audio.startLoop('firesea', 'ub_sp_firesea_loop_', { gain: 0.12, rate: 1.0, fadeIn: 0.65, followSlow: false });
      }
      if (t >= 6.45 && !(this.audioMask & 4)) {
        this.audioMask |= 4;
        cue('spBeamSweep', 0.94, 0.82);
      }
      if (t >= 2.20 && t < T_CLOUD_EXIT && dt > 0.0005) {
        this.audioModAcc += dt;
        if (this.audioModAcc >= 0.12) {
          this.audioModAcc = 0;
          const climbU = clamp01((t - 2.20) / (T_CLOUD_EXIT - 2.20));
          const inCloud = t >= T_CLOUD_ENTER;
          audio.modLoop('rumble', { gain: 0.22 + 0.42 * climbU + (inCloud ? 0.06 : 0), rate: 0.78 + 0.38 * climbU, ramp: 0.16 });
          audio.modLoop('wind_rise', { gain: 0.14 + 0.64 * climbU + (inCloud ? 0.08 : 0), rate: 0.80 + 0.36 * climbU, ramp: 0.16 });
          if (t >= T_SPIRAL_START && t < T_CLOUD_ENTER) {
            const fireFade = 1.0 - clamp01((t - T_SPIRAL_START) / (T_CLOUD_ENTER - T_SPIRAL_START));
            audio.modLoop('firesea', { gain: 0.03 + 0.09 * fireFade, ramp: 0.20 });
          }
        }
      }
      if (t >= T_CLOUD_ENTER && !(this.audioMask & 8)) {
        this.audioMask |= 8;
        cue('spCloudIn', 0.95);
        audio.stopLoop('firesea', 0.40);
      }
      if (t >= T_CLOUD_EXIT && !(this.audioMask & 16)) {
        this.audioMask |= 16;
        cue('spCloudOut', 0.88);
        audio.stopLoop('rumble', 0.02);
        audio.stopLoop('wind_rise', 0.02);
      }
      if (t >= 17.50 && !(this.audioMask & 32)) {
        this.audioMask |= 32;
        audio.startLoop('high_wind', 'ub_sp_high_wind_loop_', { gain: 0.14, rate: 1.0, fadeIn: 0.9, followSlow: false });
      }
    }

    // 3) Spiral Ascent scheduled lightning & falling hazards (every 1.0..1.5s!)
    //    4.55s: Lightning obliterates P0 right after takeoff!
    if (t >= 4.55 && !(this.fxMask & 4)) {
      this.fxMask |= 4;
      this.shatterStoneWithBolt(0, 455);
    }
    //    5.75s: Falling tile rain + spinning charred rafters near P1/P2!
    if (t >= 5.75 && !(this.fxMask & 8)) {
      this.fxMask |= 8;
      this.spawnExplosionDebris(V3(hr.x + 0.8, hr.y + 4.8, hr.z - 1.2), 14, [0x4c586d, 0x6b4832, 0x313949], 4.8);
      cue('spRoofCrash', 0.72);
    }
    //    8.35s: Tumbling dougong bracket & tile burst above P4!
    if (t >= 8.35 && !(this.fxMask & 16)) {
      this.fxMask |= 16;
      this.spawnExplosionDebris(V3(hr.x - 0.6, hr.y + 5.2, hr.z - 1.0), 12, [0x8a281e, 0x6b4832, 0x4c586d], 5.2);
      this.lightning.strike({
        from: V3(br.x, br.y + 3.0, br.z),
        to: V3(hr.x + 2.6, hr.y + 1.5, hr.z - 2.4),
        thickness: 0.16, branches: 2, restrikes: 1,
        groundArcs: false, conduct: false, screenFlash: false, sound: false, lightIntensity: 10, seed: 835,
      });
      cue('spArcZap', 0.84);
    }
    //    9.15..9.88s: QTE #2 pixel square ground telegraph (`tele.ts`) on P5!
    if (this.boltTele) {
      const showTele = t >= 9.15 && t < 9.88 && !this.shatteredStones.has(5);
      this.boltTele.g.visible = showTele;
      if (showTele) {
        const st5 = SPIRAL_STONES[5];
        const tx = (st5.arr[0] + st5.dep[0]) * 0.5;
        const ty = (st5.arr[1] + st5.dep[1]) * 0.5;
        const tz = (st5.arr[2] + st5.dep[2]) * 0.5;
        this.boltTele.set(tx, tz, st5.yaw, clamp01((t - 9.15) / 0.70));
        this.boltTele.g.position.y = ty + 0.08;
        this.boltTele.update(dt);
      }
    }
    //    9.90s: Lightning obliterates P5 right behind Liu Bai's dash!
    if (t >= 9.90 && !(this.fxMask & 32)) {
      this.fxMask |= 32;
      this.shatterStoneWithBolt(5, 990);
      this.volClouds.flashAt(-4, hr.y + 18, -18, 4.2, 64, 0.34);
    }
    //    14.15s: Trailing thunderbolt shatters P9 right behind her heel as she leaps toward the stormclouds!
    if (t >= 14.15 && !(this.fxMask & 64)) {
      this.fxMask |= 64;
      this.shatterStoneWithBolt(9, 1415);
      this.volClouds.flashAt(4, hr.y + 12, -16, 4.6, 68, 0.34);
    }

    //    Periodic internal thundercloud belly flashes during climb (4..15s) so night sky stays layered & storm-lit, NEVER pitch black!
    if (t >= T_SPIRAL_START && t < T_CLOUD_ENTER && dt > 0.0005) {
      this.cloudFlashAcc += dt;
      if (this.cloudFlashAcc >= 1.35) {
        this.cloudFlashAcc = 0;
        const side = Math.sin(t * 2.1) >= 0 ? 1 : -1;
        this.volClouds.flashAt(side * 14, hr.y + 16, -24, 3.4, 72, 0.42);
      }
    }

    // 4) Cloud Punch (15.0..17.0s): Twin lightning strobes illuminating silhouettes!
    if (t >= T_CLOUD_ENTER && t < T_CLOUD_EXIT && dt > 0.0005) {
      this.cloudFlashAcc += dt;
      if (this.cloudFlashAcc >= 0.36) {
        this.cloudFlashAcc = 0;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.volClouds.flashAt(side * 16, hr.y + 8, -22, 4.6, 62, 0.24);
        this.lightning.strike({
          from: V3(br.x, br.y + 3.2, br.z),
          to: V3(hr.x + side * 4.5, hr.y - 4.0, hr.z - 2.2),
          thickness: 0.18, branches: 3, restrikes: 1,
          groundArcs: false, conduct: false, screenFlash: false, sound: false, lightIntensity: 12,
          seed: Math.floor(t * 100) + 17,
        });
        this.lightning.strike({
          from: V3(-side * 8.0, hr.y + 18.0, -14.0),
          to: V3(-side * 5.5, hr.y - 6.0, -12.0),
          thickness: 0.14, branches: 2, restrikes: 1,
          groundArcs: false, conduct: false, screenFlash: false, sound: false, lightIntensity: 9,
          seed: Math.floor(t * 100) + 53,
        });
      }
    }

    // 5) Pillar-Top Standoff (17.3..19.0s): Jagged white-core + violet-white-edge sky bolts snapping straight into Shi Lei's raised halberd blade!
    if (t >= 17.30 && t < T_FLASH_START) {
      this.stormZapAcc += dt;
      const fireBolt = (dt > 0.0005 && this.stormZapAcc >= 0.16) || (this.frozenShiftT != null && !(this.fxMask & 1024));
      if (fireBolt) {
        this.stormZapAcc = 0;
        if (this.frozenShiftT != null) this.fxMask |= 1024;
        const tip = V3(br.x - 0.68, br.y + 2.58, br.z + 0.08);
        const skyOff = V3(this.frozenShiftT != null ? -1.4 : (Math.random() - 0.5) * 4.2, 10.5, (Math.random() - 0.5) * 2.2);
        this.lightning.strike({
          from: tip.clone().add(skyOff),
          to: tip,
          thickness: 0.14, branches: 3, restrikes: 1,
          groundArcs: false, conduct: false, screenFlash: false, sound: false, lightIntensity: 9,
          seed: Math.floor(t * 100) + 91,
        });
        fxSparks(tip, 0xd8ccff, 6, 3.0, { life: 0.18 });
      }
    }

    // 6) THE SINGLE FLASH-CROSS IMPACT: 2f pure white (19.00..19.067s) -> 3f high-contrast white-bg/black-figure silhouette + bold horizontal slash (19.067..19.167s)!
    if (t >= T_FLASH_START && !(this.fxMask & 128)) {
      this.fxMask |= 128;
      this.volClouds.flashAt(0, 12.0, -16.0, 5.5, 72.0, 0.26);

      // Massive descending thunderbolt meeting the cross-slash!
      this.lightning.strike({
        from: V3(0.0, 26.0, -0.2),
        to: V3(0.0, 0.2, 0.1),
        thickness: 0.26, branches: 4, restrikes: 2,
        groundArcs: false, conduct: false, screenFlash: false, sound: false, lightIntensity: 14,
        seed: 1900,
      });

      // Crisp short-lived iai slash arc (vanishes cleanly before 19.30s so k15 Plates Shatter has zero lingering dotted line!)
      slashArc.scaledLine({
        a: V3( 4.6, 1.18, 0.6),
        b: V3(-4.6, 1.52, 0.6),
        palette: 'iai',
        cubeSize: 0.18,
        life: 0.24,
        hdrMul: 2.2,
      });
      cue('ultSlash', 1.0);
      cue('spBoltSplit', 1.0);
      cue('spSlashGiant', 0.95);
      shake(0.46 * TUNE.shake);
    }

    // 7) Post-Cross Delayed Aftermath (t = 19.28s): Shi Lei's halberd thunder scatters, shoulder armor plates shatter & clatter to stone, drops to one knee!
    if (t >= 19.28 && !(this.fxMask & 256)) {
      this.fxMask |= 256;
      const bp = V3(P2_TEMPLE_CLIFF_LAYOUT.bossStand[0], 1.55, P2_TEMPLE_CLIFF_LAYOUT.bossStand[1]);
      // 10 crisp voxel shoulder armor plates (gold/iron/crimson trim) cracking off & landing on flagstones (floorY = 0.08)!
      this.spawnExplosionDebris(bp, 10, [0xc89b38, 0x454e5e, 0x8a281e], 4.2, 0.08);
      // Dissipating blue thunder sparks off his halberd!
      fxSparks(bp.clone().add(V3(0.2, 0.6, 0)), 0xa8dcff, 22, 5.6, { life: 0.48 });
      fxRing(V3(bp.x, 0.12, bp.z), 0xffe478, 3.8, { life: 0.40, width: 0.20, fill: 0.06 });
      dustBlocks(V3(bp.x, 0.08, bp.z), 12);
      this.host.onBossShout?.('huangtian', 1.75);
      saySetpieceVoice('chulei', 'sp_temple_huangtian', 0.95);
      cue('guardBreak', 0.95);
      shake(0.30 * TUNE.shake);
    }

    // 8) Liu Bai sheathe click glint (t = 19.60s)!
    if (t >= 19.60 && !(this.fxMask & 512)) {
      this.fxMask |= 512;
      const hp = V3(P2_TEMPLE_CLIFF_LAYOUT.heroStand[0], 1.02, P2_TEMPLE_CLIFF_LAYOUT.heroStand[1]);
      fxSparks(hp, 0xfff4c4, 10, 2.8, { life: 0.28 });
      cue('sheathe', 0.96);
    }

    // Step all voxel debris & armor plates
    this.hazardBatch.reset();
    for (let i = this.debrisChunks.length - 1; i >= 0; i--) {
      const c = this.debrisChunks[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.debrisChunks.splice(i, 1);
        continue;
      }
      if (c.floorY !== undefined && c.pos.y <= c.floorY && Math.abs(c.vel.y) < 0.8) {
        // Resting clattered shoulder armor plate on flagstones!
        c.pos.y = c.floorY;
        c.vel.multiplyScalar(0.82);
        c.rotVel.multiplyScalar(0.75);
      } else {
        c.vel.y -= 18.0 * dt;
        c.pos.addScaledVector(c.vel, dt);
        if (c.floorY !== undefined && c.pos.y < c.floorY) {
          c.pos.y = c.floorY;
          c.vel.y = -c.vel.y * 0.28;
          c.vel.x *= 0.62;
          c.vel.z *= 0.62;
        }
        c.rot.addScaledVector(c.rotVel, dt);
      }
      this.hazardBatch.pushTilted(c.pos.x, c.pos.y, c.pos.z, c.sz[0], c.sz[1], c.sz[2], c.rot.x, c.rot.y, c.rot.z, c.c0, c.c1, c.c2);
    }
    this.hazardBatch.mesh.visible = this.debrisChunks.length > 0 && !(t >= T_FLASH_WHITE_END && t < T_FLASH_END);
    this.hazardBatch.commit();
  }

  private ensureHeroHipScabbard(hero: BattleActor) {
    if (this.heroScabbard) return;
    const hips = hero.bones.hips;
    if (!hips) return;
    // Compact rectilinear Han dark-lacquer scabbard hung at left hip (detached cleanly on finishClean / dispose!)
    const sc = new THREE.Group();
    sc.name = 'templeV3TempScabbard';
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.72), new THREE.MeshLambertMaterial({ color: 0x1b191d }));
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.095, 0.07), new THREE.MeshLambertMaterial({ color: 0xb88c3e }));
    mouth.position.z = 0.34;
    const chape = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.090, 0.07), new THREE.MeshLambertMaterial({ color: 0xb88c3e }));
    chape.position.z = -0.34;
    const hiltStub = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.068, 0.16), new THREE.MeshLambertMaterial({ color: 0x4b3324 }));
    hiltStub.position.z = 0.45;
    const ring = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.10, 0.08), new THREE.MeshLambertMaterial({ color: 0xc29848 }));
    ring.position.z = 0.56;
    sc.add(body, mouth, chape, hiltStub, ring);
    sc.position.set(0.24, 0.04, -0.18);
    sc.rotation.set(0.22, 0.08, 0);
    sc.userData.noBatch = true;
    hips.add(sc);
    this.heroScabbard = sc;
  }

  private restoreHeroBladeAndScabbard() {
    const ha = this.host.heroActor();
    if (ha) {
      const b = ha.bones as Record<string, THREE.Object3D | undefined>;
      if (b.blade) b.blade.visible = true;
      if (b.weapon) b.weapon.visible = true;
    }
    if (this.heroScabbard) {
      this.heroScabbard.parent?.remove(this.heroScabbard);
      this.heroScabbard.traverse(o => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose();
          (o.material as THREE.Material)?.dispose();
        }
      });
      this.heroScabbard = null;
    }
  }

  private syncHeroSheathedState(hero: BattleActor, t: number) {
    this.ensureHeroHipScabbard(hero);
    const b = hero.bones as Record<string, THREE.Object3D | undefined>;
    // Rule 4: Blade stays 100% hidden in scabbard until the final flash strike (19.00s), then clicks back home at 19.58s!
    const bladeDrawn = t >= T_FLASH_START && t < 19.58;
    const handOnHilt = t >= 17.25;
    if (b.blade) b.blade.visible = bladeDrawn;
    if (b.weapon) b.weapon.visible = bladeDrawn || handOnHilt;
    if (this.heroScabbard) {
      this.heroScabbard.visible = true;
      // Hide protruding hilt stub on scabbard once right hand grips the real hilt or blade is drawn!
      const hiltStub = this.heroScabbard.children[3];
      const ring = this.heroScabbard.children[4];
      if (hiltStub) hiltStub.visible = !bladeDrawn && !handOnHilt;
      if (ring) ring.visible = !bladeDrawn && !handOnHilt;
    }
  }

  private resetArmBonePositions(a: BattleActor) {
    // Strictly restore shoulder/arm/forearm/hand rest positions (clears ninjaAct shoulder-drop offset so seam err === 0.00 cm!)
    const b = a.bones;
    for (const k of ['shL', 'armL', 'foreL', 'handL', 'shR', 'armR', 'foreR', 'handR'] as const) {
      const bn = b[k];
      if (bn?.rest) bn.position.copy(bn.rest.p);
    }
  }

  private applyHeroPose(hero: BattleActor, r: TempleT2RouteSample, t: number, instant: boolean) {
    hero.body.scale.set(1, 1, 1);
    hero.off.set(0, 0, 0);
    hero.home.set(r.x, r.y, r.z);
    hero.root.position.set(r.x, r.y, r.z);
    this.resetArmBonePositions(hero);

    let clipId = 'v3_sprint';
    let blendDur = 0.045;
    if (r.mode === 'pushoff') {
      clipId = 'v3_pushoff'; blendDur = 0.05;
      sampleCineTrack(hero, CHASE_PUSHOFF_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'takeoff_crouch') {
      clipId = 'v3_takeoff'; blendDur = 0.035;
      sampleCineTrack(hero, HERO_TAKEOFF_COIL_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'air_jump') {
      clipId = 'v3_jump'; blendDur = 0.04;
      sampleCineTrack(hero, HERO_PARKOUR_JUMP_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'double_jump') {
      clipId = 'v3_djump'; blendDur = 0.035;
      sampleCineTrack(hero, HERO_DOUBLE_JUMP_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'land_cushion') {
      clipId = 'v3_land'; blendDur = 0.035;
      sampleCineTrack(hero, HERO_LAND_CUSHION_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'slide') {
      clipId = 'v3_slide'; blendDur = 0.04;
      sampleCineTrack(hero, CHASE_SLIDE_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'vault') {
      clipId = 'v3_vault'; blendDur = 0.04;
      sampleCineTrack(hero, CHASE_VAULT_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'weave_l') {
      clipId = 'v3_sprint';
      sampleZeroSlipSprint(hero, r.dist, r.speed, { strideM: 1.85, duty: 0.34, weaveSign: 1, weaveAmt: Math.sin(r.modeU * Math.PI) }, this.heroWork);
    } else if (r.mode === 'standoff_sheathed') {
      clipId = 'v3_standoff'; blendDur = 0.06;
      sampleCineTrack(hero, HERO_STANDOFF_SHEATHED_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'flash_streak') {
      clipId = 'v3_flash'; blendDur = 0.02;
      sampleCineTrack(hero, HERO_FLASH_STREAK_TRACK, 0, this.heroWork);
    } else if (r.mode === 'postflash_sheathe') {
      clipId = 'v3_postflash'; blendDur = 0.05;
      sampleCineTrack(hero, HERO_POSTFLASH_SHEATHE_TRACK, clamp01(r.modeU), this.heroWork);
    } else {
      sampleZeroSlipSprint(hero, r.dist, r.speed, { strideM: 1.85, duty: 0.34, curv: 0 }, this.heroWork);
    }

    if (this.hurtTimer > 0) {
      overlayRunningHurt(this.heroWork, 1.0 - this.hurtTimer / 0.32);
    }

    // Liftoff seismic knee cushion (2.00..2.32s)
    if (t >= T_LIFTOFF && t < 2.32) {
      const ju = (t - T_LIFTOFF) / 0.32;
      this.heroWork.bodyPos[1] -= Math.sin(ju * Math.PI) * 0.14;
    }
    this.heroWork.yaw = r.yaw;
    const isQuiet = r.mode === 'standoff_sheathed' || r.mode === 'postflash_sheathe';
    applyBreathOverlay(this.heroWork, t, { amp: isQuiet ? 0.95 : 0.55, sway: isQuiet ? 0.12 : 0 });

    const exitStart = T2_SHIFT_DUR - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
    const rising = t >= T_LIFTOFF && t < T_CLOUD_EXIT;
    this.heroCtrl.apply(hero, clipId, this.heroWork, t, {
      blendDur,
      exitWeight,
      instant,
      clothEnv: {
        wind: V3(1.8, rising ? -4.2 : -0.6, 3.4),
        updraft: rising ? 3.4 : 0.9,
        airborne: r.airborne,
        gustAmp: rising ? 2.4 : 1.4,
      },
    });
    this.syncHeroSheathedState(hero, t);
  }

  private applyBossPose(ba: BattleActor, br: BossT2RouteSample, t: number, instant: boolean) {
    if (ba.act) { ba.act.cancel(); ba.act = null; }
    ba.body.scale.set(1, 1, 1);
    ba.off.set(0, 0, 0);
    ba.root.visible = true;
    ba.home.set(br.x, br.y, br.z);
    ba.root.position.set(br.x, br.y, br.z);
    ba.yaw = br.yaw;
    ba.root.rotation.y = br.yaw;
    this.resetArmBonePositions(ba);

    let clipId = 'shilei_raise';
    if (br.mode === 'spire_command') {
      clipId = 'shilei_cmd';
      sampleCineTrack(ba, SHILEI_SPIRE_COMMAND_TRACK, clamp01(br.modeU), this.bossWork);
    } else if (br.mode === 'flash_lunge') {
      clipId = 'shilei_lunge';
      sampleCineTrack(ba, SHILEI_FLASH_LUNGE_TRACK, 0, this.bossWork);
    } else if (br.mode === 'broken_kneel') {
      clipId = 'shilei_kneel';
      sampleCineTrack(ba, SHILEI_BROKEN_KNEEL_TRACK, clamp01(br.modeU), this.bossWork);
    } else {
      sampleCineTrack(ba, SHILEI_ONEHAND_RAISE_TRACK, clamp01(br.modeU), this.bossWork);
    }

    this.bossWork.yaw = br.yaw;
    applyBreathOverlay(this.bossWork, t + 0.4, { amp: 0.75 });
    const exitStart = T2_SHIFT_DUR - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
    this.bossCtrl.apply(ba, clipId, this.bossWork, t, {
      blendDur: 0.06, exitWeight, instant,
    });
  }

  private placeBossAt(x: number, y: number, z: number, yaw: number) {
    const bp = this.host.bossPos();
    if (bp) bp.set(x, 0, z);
    const ba = this.host.bossActor();
    if (ba) {
      ba.home.set(x, y, z);
      ba.root.position.set(x, y, z);
      ba.yaw = yaw;
      ba.root.rotation.y = yaw;
    }
  }

  private parkMinionsSafely() {
    const ms = this.host.minions?.();
    if (!ms?.length) return;
    const tail: ReadonlyArray<readonly [number, number]> = [[0, 12.6], [-2.8, 13.0], [2.8, 13.0], [0, 13.6]];
    for (let i = 0; i < ms.length; i++) {
      const [ax, az] = tail[i % tail.length];
      ms[i].a.root.visible = true;
      ms[i].pos.set(ax, 0, az);
      ms[i].a.place(ms[i].pos, 0);
    }
  }

  private updateVisuals(t: number, dt: number) {
    const shotId = this.resolveShotId(t);
    if (shotId !== this.lastShotId) {
      this.lastShotId = shotId;
      this.pendingCameraCut = true;
    }
    const rawSlow = this.qte?.slowAmount ?? 0;
    this.slowCamK += (rawSlow - this.slowCamK) * Math.min(1, Math.max(0.016, dt) * 6.5);

    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);

    const hr = evalHeroV3Route(t, this.doubleJumpBoost, this.dashBoost);
    const br = evalBossV3Route(t, hr);
    this.lastHeroSample = hr;
    this.lastBossSample = br;
    this.camHeroAnchor.set(hr.x, hr.y, hr.z);

    const riseDist = evalAltarRiseDist(t);
    this.applyContinuousVisibility(t, riseDist, hr, br);

    // Sync world-below altitude, 50..68m thundercloud layer & moonlit cloud sea!
    let punchAmt = 0, breakout = 0, skyMood = 0, stars = 0.15, fireGlow = 0.94, duskRim = 0.25, rushAmt = 0, stormRim = 0;
    let holdGlow = 0;
    let cloudMode: 'p1' | 'hold' | 'p2' = 'p1';
    let cloudY = 72.0;

    if (t < T_SPIRAL_START) {
      const u = clamp01((t - T_LIFTOFF) / (T_SPIRAL_START - T_LIFTOFF));
      cloudY = 72.0;
      skyMood = lerp(0.0, 0.16, u);
      fireGlow = 0.95;
      rushAmt = t >= T_LIFTOFF ? smooth(u) * 0.45 : 0;
      this.setMoodState(t >= 0.20 ? 'omen' : 'base');
    } else if (t < T_CLOUD_ENTER) {
      const u = clamp01((t - T_SPIRAL_START) / (T_CLOUD_ENTER - T_SPIRAL_START));
      // Keep volumetric thundercloud underside looming visibly overhead (lit by fire below + periodic internal lightning!)
      cloudY = hr.y + lerp(21.0, 5.5, u);
      punchAmt = u > 0.85 ? smooth((u - 0.85) / 0.15) * 0.35 : 0;
      skyMood = lerp(0.18, 0.58, u);
      fireGlow = lerp(0.98, 0.72, u);
      duskRim = 0.44;
      rushAmt = lerp(0.45, 0.80, u);
      stormRim = lerp(0.18, 0.34, u);
      this.setMoodState('omen');
    } else if (t < T_CLOUD_EXIT) {
      const u = clamp01((t - T_CLOUD_ENTER) / (T_CLOUD_EXIT - T_CLOUD_ENTER));
      cloudY = hr.y + lerp(8.0, -6.0, u);
      punchAmt = u < 0.18 ? lerp(0.35, 0.94, u / 0.18) : u < 0.82 ? 0.94 : lerp(0.94, 0.35, (u - 0.82) / 0.18);
      breakout = u > 0.78 ? smooth((u - 0.78) / 0.22) : 0;
      skyMood = u < 0.78 ? 1.0 : lerp(1.0, 1.85, (u - 0.78) / 0.22);
      stars = u > 0.80 ? smooth((u - 0.80) / 0.20) * 0.48 : 0.0;
      fireGlow = 0.10;
      duskRim = 0.20 + breakout * 0.58;
      rushAmt = 1.0;
      stormRim = 0.46;
      this.setMoodState(u < 0.84 ? 'cloud' : 'p2');
    } else {
      const settleU = t >= T_FREEZE_END ? smooth((t - T_FREEZE_END) / (T2_SHIFT_DUR - T_FREEZE_END)) : 0;
      const inSil = t >= T_FLASH_WHITE_END && t < T_FLASH_END;
      cloudMode = 'p2';
      cloudY = lerp(-5.8, -4.2, settleU);
      skyMood = inSil ? 0.0 : 2.0;
      stars = inSil ? 0.0 : 0.74;
      fireGlow = inSil ? 0.0 : 0.65;
      duskRim = inSil ? 0.0 : 0.85;
      rushAmt = 0;
      stormRim = 0;
      holdGlow = inSil ? 0.0 : (t >= T_FREEZE_START && t < T_FREEZE_END ? 0.42 : 0.18);
      this.setMoodState('p2');
    }

    // Deterministic Flash-Cross impact framing (ZERO semi-transparent milky fog!):
    //   19.000..19.067s (2f): crisp 100% pure white impact flash
    //   19.067..19.167s (3f): crisp high-contrast silhouette (white backdrop + black staggered figures + blazing horizontal slash)
    //   outside: GRADE.flash = 0, GRADE.impact = 0!
    if (t >= T_FLASH_START && t < T_FLASH_WHITE_END) {
      GRADE.flashCol.setHex(0xffffff);
      GRADE.flash = 1.0;
      GRADE.flashHold = true;
      GRADE.impact = 0;
    } else if (t >= T_FLASH_WHITE_END && t < T_FLASH_END) {
      GRADE.flash = 0;
      GRADE.flashHold = false;
      GRADE.impact = 2.0;
    } else {
      GRADE.flash = 0;
      GRADE.flashHold = false;
      GRADE.impact = 0;
    }

    this.syncRiseVisuals({
      shiftT: t,
      riseDist,
      heroY: hr.y,
      midYOverride: -riseDist,
      brakeOvershootY: 0,
      hallSplit: t >= T_HALL_SPLIT,
      perimeterTrace: t >= 0.62,
      fractureRimOn: t >= 1.56 && t < 3.40,
      stokeCrater: t >= T_CLOUD_EXIT,
      punchAmt,
      breakout,
      skyMood,
      stars,
      fireGlow,
      duskRim,
      cloudMode,
      cloudY,
      rushAmt,
      stormRim,
      groundReflectAmt: 0,
      coldRimOn: false,
      holdGlow,
      dt,
    });
    if (t >= T_FLASH_WHITE_END && t < T_FLASH_END) {
      this.volClouds.cfg.opacity = 0;
    }

    followShadow(hr.x, hr.z);
    lightFocus.set(hr.x, hr.y, hr.z);

    const hp = this.host.heroPos();
    hp.set(hr.x, hr.y, hr.z);
    const ha = this.host.heroActor();
    if (ha) {
      if (ha.act) { ha.act.cancel(); ha.act = null; }
      ha.body.scale.set(1, 1, 1);
      ha.off.set(0, 0, 0);
      ha.root.visible = true;
      ha.home.set(hr.x, hr.y, hr.z);
      ha.root.position.set(hr.x, hr.y, hr.z);
      ha.yaw = hr.yaw;
      ha.root.rotation.y = hr.yaw;
      this.applyHeroPose(ha, hr, t, this.frozenShiftT !== null);
    }

    const bp = this.host.bossPos();
    if (bp) bp.set(br.x, br.y, br.z);
    const ba = this.host.bossActor();
    if (ba) {
      this.applyBossPose(ba, br, t, this.frozenShiftT !== null);
    }

    this.updateDynamicHazardsAndFx(t, dt, hr, br);
  }

  step(realDt: number, qteInput?: SetpieceQteInputSnap): boolean {
    if (!this.active) return false;
    const dt = Math.min(0.05, Math.max(0, realDt));
    let simDt = dt;

    if (this.frozenShiftT != null) {
      this.shiftT = this.frozenShiftT;
      simDt = 0;
    } else if (this.qte?.active && qteInput) {
      const st = this.qte.step(realDt, this.shiftT, qteInput);
      if (st.skipped) {
        this.skip();
        return true;
      }
      simDt = st.simDt;
      this.shiftT += simDt;
    } else {
      if (qteInput?.skipHeld && this.shiftT > 0.45) {
        this.skip();
        return true;
      }
      this.shiftT += simDt;
    }

    this.host.setHeroInv(40);
    this.cineShot.setTime(this.shiftT);
    this.updateVisuals(this.shiftT, Math.max(0.001, simDt));

    if (this.frozenShiftT == null && this.shiftT >= T2_SHIFT_DUR) {
      this.finishClean(false);
      return true;
    }
    return false;
  }

  private finishClean(skipped: boolean) {
    this.qte?.setBranchPrompt(null);
    if (this.qte?.active) this.qte.finish(skipped);
    audio.stopLoop('rumble', 0.08);
    audio.stopLoop('wind_rise', 0.08);
    audio.stopLoop('firesea', 0.25);
    audio.startLoop('high_wind', 'ub_sp_high_wind_loop_', { gain: 0.12, rate: 1.0, fadeIn: 0.8, followSlow: false });
    bindSetpieceAudioClock(null);
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;
    GRADE.setpieceHdr = false;
    this.restoreHeroBladeAndScabbard();
    slashArc.clear();
    if (this.boltTele) this.boltTele.g.visible = false;
    this.host.setHeroScriptPose(null);
    this.heroCtrl.reset();
    this.bossCtrl.reset();

    this.lockPermanentPhase2Arena();
    this.host.refreshNav();
    const [hx, hz] = P2_TEMPLE_CLIFF_LAYOUT.heroStand;
    const [bx, bz] = P2_TEMPLE_CLIFF_LAYOUT.bossStand;
    this.host.placeHeroSafe(hx, hz);
    const ha = this.host.heroActor();
    if (ha) ha.body.position.set(0, 0, 0);
    this.placeBossAt(bx, 0, bz, Math.atan2(hx - bx, hz - bz));
    this.parkMinionsSafely();

    this.active = false;
    this.shifted = true;
    this.frozenShiftT = null;
    this.pendingCameraCut = skipped;
    this.host.onShiftEnd?.();
    this.host.setHeroInv(2.8);
  }

  skip() {
    if (!this.active) return;
    this.finishClean(true);
  }

  freezeAt(t: number | null, qteMode: SetpieceQteMode) {
    const prevT = this.shiftT;
    if (t != null) {
      if (!this.active) {
        this.shifted = false;
        this.start(qteMode);
      }
      this.frozenShiftT = t;
      if (Math.abs(t - prevT) > 0.18) {
        this.pendingCameraCut = true;
        slashArc.clear();
      }
      this.shiftT = Math.max(0, Math.min(T2_SHIFT_DUR - 0.02, t));
      this.cineShot.setTime(this.shiftT);
      this.updateVisuals(this.shiftT, 0.001);
      this.cineShot.syncLensNow();
    } else {
      this.frozenShiftT = null;
    }
  }

  camPose(normal: CineShotPose): CineShotPose | null {
    if (!this.active) return null;
    const cf = this.evalChaseCamFrame(this.shiftT);
    let normalForShot = normal;
    if (this.shiftT >= T_FREEZE_END - 0.05) {
      const [ex, ez] = P2_TEMPLE_CLIFF_LAYOUT.heroStand;
      const dy = normal.base.y - normal.look.y;
      const dz = normal.base.z - normal.look.z;
      const ly = normal.look.y;
      normalForShot = {
        base: V3(ex, ly + dy, ez - 0.8 + dz),
        look: V3(ex, ly, ez - 0.8),
        fov: normal.fov,
      };
    }
    return this.cineShot.camPose(normalForShot, (cam, ct) => {
      if (ct >= 0.0 && ct <= T_FREEZE_END) cam.fov = cf.fov;
      if (ct >= T_LIFTOFF && ct < 2.45) {
        const lu = (ct - T_LIFTOFF) / 0.45;
        const lurch = -Math.sin(lu * Math.PI * 2.0) * (1 - lu) * 0.22;
        cam.base.y += lurch;
        cam.look.y += lurch * 0.6;
      }
      const vib = ct >= 2.40 && ct < T_CLOUD_EXIT ? 0.020 : 0.0;
      if (vib > 0) {
        cam.base.x += Math.sin(ct * 52.0) * vib;
        cam.base.y += Math.cos(ct * 59.0) * vib * 0.8;
      }
    });
  }

  qteHudState(): SetpieceQteHudState | null {
    return this.active && this.qte?.active ? this.qte.hudState() : null;
  }

  measureState() {
    const ha = this.host.heroActor();
    const ba = this.host.bossActor();
    let heroHeadTopY: number | null = null, heroFootMinY: number | null = null, heroHipY: number | null = null;
    let heroScreenPct = 0, heroHeadMinEdgePct = -1, heroInView = false;
    let heroBossDist = 0, heroBossTorsoDist = 0;
    let bossScreenPct = 0, bossHeadMinEdgePct = -1, bossInView = false;
    let heroMaxSeamCm = 0, bossMaxSeamCm = 0;
    let heroShinL = 0, heroShinR = 0, heroHipDrop = 0;
    worldCamera.updateMatrixWorld(true);
    if (ha) {
      ha.root.updateMatrixWorld(true);
      heroMaxSeamCm = measureMaxSeamErrCm(ha, this.heroRestSeams);
      const b = ha.bones;
      if (b.shinL) heroShinL = +b.shinL.rotation.x.toFixed(3);
      if (b.shinR) heroShinR = +b.shinR.rotation.x.toFixed(3);
      if (b.hips?.rest) heroHipDrop = +(b.hips.rest.p.y - b.hips.position.y).toFixed(3);
      const hb = b.hat ?? b.head;
      const pts: THREE.Vector3[] = [];
      let headNdcX = 0, headNdcY = -2;
      if (hb) {
        const p = new THREE.Vector3(); hb.getWorldPosition(p);
        p.y += b.hat ? 0.22 : 0.28;
        heroHeadTopY = +p.y.toFixed(3);
        pts.push(p);
        const hp = p.clone().project(worldCamera); headNdcX = hp.x; headNdcY = hp.y;
      }
      if (b.hips) { const p = new THREE.Vector3(); b.hips.getWorldPosition(p); heroHipY = +p.y.toFixed(3); }
      if (b.footL) { const p = new THREE.Vector3(); b.footL.getWorldPosition(p); pts.push(p); heroFootMinY = +p.y.toFixed(3); }
      if (b.footR) { const p = new THREE.Vector3(); b.footR.getWorldPosition(p); pts.push(p); heroFootMinY = heroFootMinY == null ? +p.y.toFixed(3) : Math.min(heroFootMinY, +p.y.toFixed(3)); }
      let yMin = Infinity, yMax = -Infinity, xMin = Infinity, xMax = -Infinity, anyFront = false;
      for (const p of pts) {
        const ndc = p.clone().project(worldCamera);
        if (ndc.z > -1 && ndc.z < 1) anyFront = true;
        if (ndc.y < yMin) yMin = ndc.y; if (ndc.y > yMax) yMax = ndc.y;
        if (ndc.x < xMin) xMin = ndc.x; if (ndc.x > xMax) xMax = ndc.x;
      }
      heroScreenPct = anyFront ? +Math.max(0, Math.min(100, ((yMax - yMin) * 0.5) * 100)).toFixed(1) : 0;
      heroInView = anyFront && xMax > -1 && xMin < 1 && yMax > -1 && yMin < 1;
      const toPct = (v: number) => ((v + 1) * 0.5) * 100;
      heroHeadMinEdgePct = anyFront ? +Math.min(toPct(headNdcY), 100 - toPct(headNdcY), toPct(headNdcX), 100 - toPct(headNdcX)).toFixed(1) : -1;
    }
    if (ha && ba) {
      ba.root.updateMatrixWorld(true);
      bossMaxSeamCm = measureMaxSeamErrCm(ba, this.bossRestSeams);
      const hpW = new THREE.Vector3(), bpW = new THREE.Vector3();
      ha.body.getWorldPosition(hpW); ba.body.getWorldPosition(bpW);
      heroBossDist = +Math.hypot(hpW.x - bpW.x, hpW.z - bpW.z).toFixed(3);
      const hcW = new THREE.Vector3(), bcW = new THREE.Vector3();
      (ha.bones.chest ?? ha.body).getWorldPosition(hcW);
      (ba.bones.chest ?? ba.body).getWorldPosition(bcW);
      heroBossTorsoDist = +hcW.distanceTo(bcW).toFixed(3);
      const bpFoot = bpW.clone().project(worldCamera);
      const bpHead = bpW.clone().add(V3(0, 2.05, 0)).project(worldCamera);
      const bFront = bpHead.z > -1 && bpHead.z < 1 && bpFoot.z > -1 && bpFoot.z < 1;
      bossScreenPct = bFront ? +Math.max(0, Math.min(100, Math.abs(bpHead.y - bpFoot.y) * 50)).toFixed(1) : 0;
      bossInView = bFront && bpHead.x > -1 && bpHead.x < 1 && bpHead.y > -1 && bpFoot.y < 1;
      const toPct = (v: number) => ((v + 1) * 0.5) * 100;
      bossHeadMinEdgePct = bFront ? +Math.min(toPct(bpHead.y), 100 - toPct(bpHead.y), toPct(bpHead.x), 100 - toPct(bpHead.x)).toFixed(1) : -1;
    }

    const heroBladeVisible = !!(ha && (ha.bones as Record<string, THREE.Object3D | undefined>).blade?.visible);
    return {
      shiftActive: this.active,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      shiftTExact: this.shiftT,
      shiftDur: T2_SHIFT_DUR,
      platformY: +evalAltarRiseDist(this.shiftT).toFixed(2),
      activeZone: this.lastHeroSample.zone,
      branch: 'v3_spiral',
      heroPos: [+this.lastHeroSample.x.toFixed(3), +this.lastHeroSample.y.toFixed(3), +this.lastHeroSample.z.toFixed(3)],
      bossPos: [+this.lastBossSample.x.toFixed(3), +this.lastBossSample.y.toFixed(3), +this.lastBossSample.z.toFixed(3)],
      heroSpeed: +this.lastHeroSample.speed.toFixed(2),
      heroDist: +this.lastHeroSample.dist.toFixed(2),
      heroMode: this.lastHeroSample.mode,
      heroJumpIdx: this.lastHeroSample.jumpIdx,
      heroAirborne: this.lastHeroSample.airborne,
      heroBladeVisible,
      heroShinL,
      heroShinR,
      heroHipDrop,
      heroHeadTopY,
      heroFootMinY,
      heroHipY,
      heroScreenPct,
      heroHeadMinEdgePct,
      heroInView,
      bossScreenPct,
      bossHeadMinEdgePct,
      bossInView,
      heroBossDist,
      heroBossTorsoDist,
      heroMaxSeamCm,
      bossMaxSeamCm,
      doubleJumpBoost: this.doubleJumpBoost,
      dashBoost: this.dashBoost,
      bellCleaved: this.bellCleaved,
      flashHit: this.flashHit,
      qtePrompts: [
        { id: 'temple_v3_beam_jump', at: T_QTE1_BEAM, btn: 'jump', kind: 'tap', window: 0.90 },
        { id: 'temple_v3_bolt_dash', at: T_QTE2_BOLT, btn: 'dash', kind: 'tap', window: 0.90 },
        { id: 'temple_v3_bell_cleave', at: T_QTE3_BELL, btn: 'attack', kind: 'tap', window: 0.95 },
        { id: 'temple_v3_flash_iai', prepAt: T_QTE4_PREP, at: T_QTE4_REL, btn: 'attack', kind: 'hold_release', window: 0.95 },
      ],
    };
  }

  dispose() {
    this.qte?.setBranchPrompt(null);
    this.boltTele?.dispose();
    this.boltTele = null;
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    GRADE.flashHold = false;
    GRADE.impact = 0;
    GRADE.setpieceHdr = false;
    this.restoreHeroBladeAndScabbard();
    this.chaseWorld?.dispose();
    this.chaseWorld = null;
    this.hazardBatch.dispose();
    this.passByCrowBatch?.dispose();
    this.passByCrowBatch = null;
    this.halberdLightning?.dispose();
    this.halberdLightning = null;
    for (const grp of [this.spiralGroup, this.passByGroup, ...(this.crossSlashGroup ? [this.crossSlashGroup] : [])]) {
      grp.traverse(o => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose();
          const m = o.material;
          if (Array.isArray(m)) m.forEach(x => x.dispose());
          else m?.dispose();
        }
      });
    }
    this.crossSlashGroup = null;
    this.stoneMeshes = [];
    this.ambientFrags = [];
    this.fgParallaxChunks = [];
    this.shileiSpire = null;
    this.sweepingBeam = null;
    this.fallingColumn = null;
    this.bronzeBell = null;
    this.cloudPassTex?.dispose();
    this.cloudPassTex = null;
    for (const l of this.cloudPassLayers) {
      l.mesh.geometry.dispose();
      (l.mesh.material as THREE.Material).dispose();
    }
    this.cloudPassLayers = [];
    for (const s of this.p2ArenaSolids) s.on = false;
    this.volClouds.worldOffset.set(0, 0, 0);
  }
}
