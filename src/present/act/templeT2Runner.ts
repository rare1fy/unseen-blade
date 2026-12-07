// Ruined Temple T2 Setpiece Runner — Storyboard/Blocking Pass ("石台拔地、穿云而上")
// Single continuous rising stone altar (0m -> 110m, cloud layer 70m..95m, moonlit cloud sea above):
//   0.0..2.0s: Omen square lightning trace around both warriors + burning Main Hall collapse
//   2.0..4.5s: Platform jolts/tilts & lifts out of courtyard (hall roof sinks below rim); Beat 1 (3.15s Dash) low slide under sweeping timber beam
//   4.5..8.5s: High -38° downward altitude shot over shrinking hall/wheatfields/villages/river; Beat 2 (6.45s Special ×3) close-up darts shatter 3 Bianzhong bells, each recoiling Shi Lei
//   8.5..12.0s: Punch into 70..95m thundercloud (cloud banks sweep down, visibility ~15m, sideways rain); low upward shot; Beat 3 (10.95s Hold-Release Attack) cleave vertical lightning pillar back into clouds (only flash <= 3 frames)
//   12.0..14.5s: Emerge above cloud sea; low side-profile shot; Shi Lei runs 2 steps + gravity leap (0.55s) downward slam; Beat 4 (13.55s Attack ×5) clash & blast Shi Lei back 3m onto one knee
//   14.5..15.5s: 1.0s Freeze Frame (2/3 profile hero, Shi Lei rising on staff 5.4m away, moon, broken chime rack, cloud sea)
//   15.5..16.0s: Smooth lift into Phase-2 combat camera (zero snap back)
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
  LEFT_CHIME_POS,
  type ContinuousTempleWorld,
} from './templeChaseStages';
import {
  CineActorController,
  applyBreathOverlay,
  createZeroPose,
  sampleCineTrack,
  sampleZeroSlipSprint,
  overlayRunningSlash,
  overlayRunningHurt,
  CHASE_PUSHOFF_TRACK,
  CHASE_SLIDE_TRACK,
  type CinePose,
  type CineTrack,
} from './cineActing';
import { followShadow } from '../scenes/stage';
import { slashArc } from './slashArc';
import { fxAfterimage } from '../fx/skillFx';
import { fxChips, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { dustBlocks } from '../kyoto/ninja_fx';
import { shake, hitstop } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';

export type TempleBranchChoice = 'left' | 'right';

export interface TempleRiseSyncState {
  shiftT: number;
  riseDist: number;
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

export const T2_SHIFT_DUR = 16.00;
const T_HALL_SPLIT = 1.55;
const T_LIFTOFF = 2.00;
const T_SHOT3_START = 4.50;
const T_SHOT3_CLOSE = 6.15;
const T_SHOT3_WIDE2 = 7.55;
const T_CLOUD_ENTER = 8.50;
const T_CLOUD_EXIT = 12.00;
const T_FREEZE_START = 14.50;
const T_FREEZE_END = 15.50;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ------------------------------------------------------------------ Hero Pose Tracks

const HERO_DART_STANCE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.08, footLZ: 0.36, footRZ: -0.32, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.14, -0.46, 0], spine: [0.22, -0.26, 0], chest: [0.12, -0.20, 0], head: [-0.16, 0.42, 0],
          armL: [-1.35, 0.50, 0.44], foreL: [-0.42, 0, 0],
          armR: [0.50, 0.32, -0.42], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.36, -1.55, 0.20],
      },
    },
    {
      t: 0.45,
      pose: {
        ground: { hipDrop: 0.36, hipZ: 0.16, footLZ: 0.42, footRZ: -0.36, toeR: 0.30, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.18, 0.36, 0], spine: [0.28, 0.34, 0.06], chest: [0.16, 0.26, 0.06], head: [-0.18, -0.30, 0],
          armL: [-1.70, -0.28, 0.14], foreL: [-0.08, 0, 0],
          armR: [0.64, 0.30, -0.50], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-0.44, -1.42, 0.24],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.08, footLZ: 0.34, footRZ: -0.30, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.12, -0.38, 0], spine: [0.18, -0.20, 0], chest: [0.10, -0.16, 0], head: [-0.14, 0.34, 0],
          armL: [-1.18, 0.44, 0.36], foreL: [-0.46, 0, 0],
          armR: [0.40, 0.28, -0.36], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.34, -1.50, 0.18],
      },
    },
  ],
};

// Beat 3 (Hold-Release): Deep iai coil (藏锋) -> explosive upward vertical cleave splitting the lightning bolt back to sky!
const HERO_CLEAVE_BOLT_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.10, footLZ: 0.38, footRZ: -0.36, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.24, -0.44, 0], spine: [0.34, -0.28, 0], chest: [0.20, -0.22, 0], head: [-0.44, 0.34, 0],
          armR: [-0.48, 0.42, -0.48], foreR: [-0.72, 0, 0],
          armL: [-0.78, 0.46, 0.36], foreL: [-0.82, 0, 0],
        },
        bladeAim: [-0.62, -1.25, 0.25],
      },
    },
    {
      t: 0.48, // Maximum coiled tension right before release
      pose: {
        ground: { hipDrop: 0.48, hipZ: 0.14, footLZ: 0.44, footRZ: -0.40, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0.30, -0.56, 0], spine: [0.42, -0.34, 0], chest: [0.26, -0.28, 0], head: [-0.52, 0.46, 0],
          armR: [-0.36, 0.56, -0.58], foreR: [-0.88, 0, 0],
          armL: [-0.64, 0.58, 0.44], foreL: [-0.94, 0, 0],
        },
        bladeAim: [-0.78, -1.45, 0.30],
      },
    },
    {
      t: 0.68, // Explosive upward sky-splitting cleave!
      pose: {
        ground: { hipDrop: 0.18, hipZ: 0.22, footLZ: 0.46, footRZ: -0.38, toeR: 0.32, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [-0.14, 0.48, 0], spine: [-0.26, 0.36, -0.06], chest: [-0.22, 0.28, -0.06], head: [-0.38, -0.26, 0],
          armR: [-2.55, 0.18, -0.30], foreR: [-0.18, 0, 0],
          armL: [-1.45, 0.34, 0.46], foreL: [-0.40, 0, 0],
        },
        bladeAim: [1.42, 0.32, -0.18],
      },
    },
    {
      t: 1.0, // Follow-through recovery
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.12, footLZ: 0.38, footRZ: -0.32, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.08, 0.24, 0], spine: [0.16, 0.18, 0], chest: [0.10, 0.14, 0], head: [-0.22, -0.18, 0],
          armR: [-1.35, 0.32, -0.38], foreR: [-0.36, 0, 0],
          armL: [-0.88, 0.36, 0.38], foreL: [-0.54, 0, 0],
        },
        bladeAim: [0.46, 0.44, -0.22],
      },
    },
  ],
};

// Beat 4 (Clash Mash ×5): Two-handed overhead guard catching Shi Lei's descending slam -> driving upward to blast him back!
const HERO_CLASH_GUARD_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // Deep braced overhead guard (架住!)
      pose: {
        ground: { hipDrop: 0.42, hipZ: 0.06, footLZ: 0.42, footRZ: -0.38, splayL: 0.20, splayR: -0.20 },
        rot: {
          hips: [0.18, -0.22, 0], spine: [0.24, -0.16, 0], chest: [0.14, -0.12, 0], head: [-0.30, 0.18, 0],
          armR: [-2.18, 0.36, -0.26], foreR: [-0.56, 0, 0],
          armL: [-2.02, -0.32, 0.28], foreL: [-0.62, 0, 0],
        },
        bladeAim: [0.95, 0.48, 0.85],
      },
    },
    {
      t: 0.55, // Pushing forward & upward against staff (顶回去!)
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.18, footLZ: 0.46, footRZ: -0.36, toeR: 0.28, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.12, 0.18, 0], spine: [0.16, 0.22, 0], chest: [0.10, 0.18, 0], head: [-0.22, -0.16, 0],
          armR: [-1.85, 0.22, -0.36], foreR: [-0.26, 0, 0],
          armL: [-1.62, -0.18, 0.36], foreL: [-0.32, 0, 0],
        },
        bladeAim: [0.72, 0.35, 0.65],
      },
    },
    {
      t: 1.0, // Explosive upward-outward shove breaking Shi Lei's guard!
      pose: {
        ground: { hipDrop: 0.22, hipZ: 0.22, footLZ: 0.44, footRZ: -0.34, toeR: 0.34, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [-0.08, 0.44, 0], spine: [-0.14, 0.38, 0.06], chest: [-0.10, 0.28, 0.04], head: [-0.14, -0.32, 0],
          armR: [-1.20, 0.56, -0.58], foreR: [-0.16, 0, 0],
          armL: [-0.72, -0.28, 0.52], foreL: [-0.42, 0, 0],
        },
        bladeAim: [-0.12, 0.82, -0.54],
      },
    },
  ],
};

// Freeze Frame (14.5..15.5s): Crisp 2/3 side profile, katana tip angled diagonally toward the stone floor (刀尖斜指地)!
const HERO_FREEZE_PROFILE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.04, footLZ: 0.34, footRZ: -0.30, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.06, -0.26, 0], spine: [0.10, -0.18, 0], chest: [0.06, -0.12, 0], head: [-0.08, 0.34, 0],
          armL: [-0.52, 0.28, 0.34], foreL: [-0.66, 0, 0],
          armR: [0.34, 0.18, -0.36], foreR: [-0.18, 0, 0],
        },
        bladeAim: [-0.88, -0.38, 0.18],
      },
    },
  ],
};

// ------------------------------------------------------------------ Shi Lei (Boss) Acting Tracks

// Slam staff down onto flagstones -> raise staff to summon sky lightning
const SHILEI_SLAM_AND_SUMMON_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // Raise bronze staff high above head
      pose: {
        bodyPos: [0, 0, 0],
        rot: {
          hips: [-0.06, -0.18, 0], spine: [-0.14, -0.12, 0], chest: [-0.10, -0.08, 0], head: [-0.16, 0.10, 0],
          legL: [-0.22, 0, 0.14], shinL: [0.28, 0, 0], legR: [0.18, 0, -0.14], shinR: [0.20, 0, 0],
          armR: [-2.65, 0.16, -0.20], foreR: [-0.24, 0, 0],
          armL: [-1.45, 0.32, 0.34], foreL: [-0.42, 0, 0],
        },
      },
    },
    {
      t: 0.38, // Heavy staff slam straight down into flagstones (顿杖!)
      pose: {
        bodyPos: [0, -0.14, 0],
        rot: {
          hips: [0.22, 0.12, 0], spine: [0.34, 0.10, 0], chest: [0.20, 0.06, 0], head: [-0.24, -0.06, 0],
          legL: [-0.46, 0, 0.16], shinL: [0.64, 0, 0], legR: [0.32, 0, -0.16], shinR: [0.46, 0, 0],
          armR: [-0.72, -0.18, -0.14], foreR: [-0.28, 0, 0],
          armL: [-0.62, 0.28, 0.24], foreL: [-0.48, 0, 0],
        },
      },
    },
    {
      t: 0.72, // Swing staff skyward calling down lightning to cleave hall!
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [-0.08, 0.22, 0], spine: [-0.18, 0.18, 0], chest: [-0.14, 0.12, 0], head: [-0.28, -0.12, 0],
          legL: [-0.24, 0, 0.14], shinL: [0.28, 0, 0], legR: [0.20, 0, -0.14], shinR: [0.22, 0, 0],
          armR: [-2.52, -0.16, -0.32], foreR: [-0.18, 0, 0],
          armL: [-1.92, 0.26, 0.42], foreL: [-0.28, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Wrench platform upward with both arms!
      pose: {
        bodyPos: [0, -0.06, 0],
        rot: {
          hips: [0.10, -0.10, 0], spine: [0.12, -0.08, 0], chest: [0.06, -0.04, 0], head: [-0.18, 0.06, 0],
          legL: [-0.34, 0, 0.18], shinL: [0.48, 0, 0], legR: [0.28, 0, -0.18], shinR: [0.38, 0, 0],
          armR: [-2.18, 0.14, -0.36], foreR: [-0.32, 0, 0],
          armL: [-1.85, -0.16, 0.44], foreL: [-0.34, 0, 0],
        },
      },
    },
  ],
};

// Active channeling & pointing staff toward Bianzhong bells or sky lightning
const SHILEI_CHANNEL_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, -0.04, 0],
        rot: {
          hips: [0.08, -0.26, 0], spine: [0.14, -0.20, 0], chest: [0.08, -0.14, 0], head: [-0.12, 0.18, 0],
          legL: [-0.28, 0, 0.14], shinL: [0.36, 0, 0], legR: [0.22, 0, -0.14], shinR: [0.26, 0, 0],
          armR: [-2.28, 0.22, -0.28], foreR: [-0.24, 0, 0],
          armL: [-0.95, 0.26, 0.36], foreL: [-0.44, 0, 0],
        },
      },
    },
    {
      t: 0.5,
      pose: {
        bodyPos: [0, -0.10, 0],
        rot: {
          hips: [0.14, 0.28, 0], spine: [0.22, 0.24, 0], chest: [0.14, 0.18, 0], head: [-0.18, -0.16, 0],
          legL: [-0.34, 0, 0.14], shinL: [0.44, 0, 0], legR: [0.26, 0, -0.14], shinR: [0.32, 0, 0],
          armR: [-1.32, -0.24, -0.34], foreR: [-0.18, 0, 0],
          armL: [-1.38, 0.16, 0.42], foreL: [-0.32, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, -0.04, 0],
        rot: {
          hips: [0.08, -0.26, 0], spine: [0.14, -0.20, 0], chest: [0.08, -0.14, 0], head: [-0.12, 0.18, 0],
          legL: [-0.28, 0, 0.14], shinL: [0.36, 0, 0], legR: [0.22, 0, -0.14], shinR: [0.26, 0, 0],
          armR: [-2.28, 0.22, -0.28], foreR: [-0.24, 0, 0],
          armL: [-0.95, 0.26, 0.36], foreL: [-0.44, 0, 0],
        },
      },
    },
  ],
};

// Shi Lei recoiling when a bronze bell shatters or lightning pillar rebounds!
const SHILEI_STAGGER_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, -0.04, 0],
        rot: {
          hips: [-0.16, -0.26, 0], spine: [-0.30, -0.20, -0.06], chest: [-0.22, -0.14, -0.04], head: [0.28, 0.18, 0],
          legL: [-0.36, 0, 0.16], shinL: [0.48, 0, 0], legR: [0.26, 0, -0.16], shinR: [0.34, 0, 0],
          armR: [-2.35, -0.24, -0.48], foreR: [-0.34, 0, 0],
          armL: [-1.18, -0.20, 0.54], foreL: [-0.38, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, -0.06, 0],
        rot: {
          hips: [0.08, 0.12, 0], spine: [0.24, 0.08, 0], chest: [0.14, 0.06, 0], head: [-0.18, -0.06, 0],
          legL: [-0.28, 0, 0.14], shinL: [0.38, 0, 0], legR: [0.22, 0, -0.14], shinR: [0.28, 0, 0],
          armR: [-1.15, 0.18, -0.28], foreR: [-0.44, 0, 0],
          armL: [-0.56, 0.24, 0.36], foreL: [-0.54, 0, 0],
        },
      },
    },
  ],
};

// Shi Lei gravity leap & downward overhead cleave (13.00..13.55s) + landing buffer compression (13.55..13.80s)!
const SHILEI_LEAP_CLEAVE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // Launch off flagstones, both arms raising staff overhead!
      pose: {
        bodyPos: [0, 0, 0],
        bodyRot: [-0.14, 0, 0],
        rot: {
          hips: [-0.10, -0.14, 0], spine: [-0.22, -0.10, 0], chest: [-0.18, -0.08, 0], head: [0.16, 0.08, 0],
          legL: [-0.72, 0, 0.14], shinL: [1.02, 0, 0], legR: [0.44, 0, -0.14], shinR: [0.62, 0, 0],
          armR: [-2.78, 0.14, -0.20], foreR: [-0.24, 0, 0],
          armL: [-2.42, -0.14, 0.24], foreL: [-0.30, 0, 0],
        },
      },
    },
    {
      t: 0.55, // Apex descending overhead cleave!
      pose: {
        bodyPos: [0, 0, 0],
        bodyRot: [0.24, 0, 0],
        rot: {
          hips: [0.18, 0.10, 0], spine: [0.28, 0.10, 0], chest: [0.20, 0.08, 0], head: [-0.24, -0.06, 0],
          legL: [-0.48, 0, 0.14], shinL: [0.82, 0, 0], legR: [-0.18, 0, -0.14], shinR: [0.56, 0, 0],
          armR: [-1.45, 0.10, -0.18], foreR: [-0.18, 0, 0],
          armL: [-1.28, -0.10, 0.22], foreL: [-0.22, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Heavy landing buffer compression (落地有缓冲!) pressing staff onto Hero's guard!
      pose: {
        bodyPos: [0, -0.26, 0],
        bodyRot: [0.16, 0, 0],
        rot: {
          hips: [0.26, 0.14, 0], spine: [0.36, 0.12, 0], chest: [0.22, 0.08, 0], head: [-0.28, -0.08, 0],
          legL: [-0.66, 0, 0.16], shinL: [1.05, 0, 0], legR: [0.36, 0, -0.16], shinR: [0.68, 0, 0],
          armR: [-0.95, 0.14, -0.16], foreR: [-0.28, 0, 0],
          armL: [-0.88, -0.14, 0.18], foreL: [-0.32, 0, 0],
        },
      },
    },
  ],
};

// Shi Lei one-knee drop (单膝点地 at 14.25..14.50s) -> pushing up on bronze staff (撑着禅杖站起 at 14.50..15.50s)!
const SHILEI_KNEEL_TO_RISE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // One knee on flagstones, torso bowed, right hand bracing staff on ground
      pose: {
        bodyPos: [0, -0.44, 0],
        rot: {
          hips: [0.28, -0.12, 0], spine: [0.42, -0.08, 0], chest: [0.24, -0.06, 0], head: [-0.36, 0.08, 0],
          legL: [-1.15, 0, 0.18], shinL: [1.55, 0, 0], legR: [0.65, 0, -0.18], shinR: [1.35, 0, 0],
          armR: [-0.92, 0.18, -0.22], foreR: [-0.24, 0, 0],
          armL: [-0.35, 0.24, 0.42], foreL: [-0.68, 0, 0],
        },
      },
    },
    {
      t: 0.55, // Pushing half-way up leaning on staff
      pose: {
        bodyPos: [0, -0.20, 0],
        rot: {
          hips: [0.16, -0.14, 0], spine: [0.26, -0.10, 0], chest: [0.14, -0.06, 0], head: [-0.20, 0.10, 0],
          legL: [-0.62, 0, 0.14], shinL: [0.88, 0, 0], legR: [0.34, 0, -0.14], shinR: [0.62, 0, 0],
          armR: [-1.25, 0.14, -0.22], foreR: [-0.26, 0, 0],
          armL: [-0.42, 0.22, 0.34], foreL: [-0.60, 0, 0],
        },
      },
    },
    {
      t: 1.0, // Rising erect facing Hero across the moonlit altar, gripping bronze staff
      pose: {
        bodyPos: [0, 0, 0],
        rot: {
          hips: [0.06, -0.14, 0], spine: [0.12, -0.10, 0], chest: [0.06, -0.06, 0], head: [-0.10, 0.10, 0],
          legL: [-0.18, 0, 0.12], shinL: [0.22, 0, 0], legR: [0.18, 0, -0.12], shinR: [0.16, 0, 0],
          armR: [-1.58, 0.12, -0.22], foreR: [-0.30, 0, 0],
          armL: [-0.44, 0.22, 0.32], foreL: [-0.56, 0, 0],
        },
      },
    },
  ],
};

// ------------------------------------------------------------------ Altitude & Route Sampling

export interface TempleT2RouteSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  dist: number;
  airborne: boolean;
  zone: 1 | 2 | 3 | 4;
  mode: 'pushoff' | 'slide' | 'sprint' | 'dart_stance' | 'cleave_bolt' | 'clash_guard' | 'freeze_profile';
  modeU: number;
}

export interface BossT2RouteSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  dist: number;
  airborne: boolean;
  mode: 'slam_summon' | 'sprint' | 'channel' | 'leap_cleave' | 'kneel_rise';
  modeU: number;
}

/**
 * True physical stone-platform altitude H(t) in meters (0m -> 110m):
 *   0.0..2.0s: 0m (grounded in temple courtyard)
 *   2.0..2.4s: 0 -> 0.8m (heavy seismic jolt + slight tilt)
 *   2.4..4.5s: 0.8 -> 15.5m (accelerating smoothly to ~10.5 m/s)
 *   4.5..12.5s: 15.5 -> 101.9m (steady ~10.8 m/s climb; pierces cloud base 70m @ 9.55s & cloud top 95m @ 11.86s)
 *   12.5..14.5s: 101.9 -> 110.0m (smooth C1 deceleration to 0 m/s)
 *   14.5..16.0s: 110.0m (hovering steadily above the moonlit cloud sea)
 */
export function evalAltarRiseDist(t: number): number {
  if (t <= T_LIFTOFF) return 0.0;
  if (t <= 2.40) {
    const u = (t - T_LIFTOFF) / 0.40;
    return 0.8 * u * u;
  }
  if (t <= T_SHOT3_START) {
    const u = (t - 2.40) / (T_SHOT3_START - 2.40);
    return 0.8 + 7.35 * u + 7.35 * u * u;
  }
  if (t <= 12.50) {
    return 15.5 + (t - T_SHOT3_START) * 10.8;
  }
  if (t <= T_FREEZE_START) {
    const u = clamp01((t - 12.50) / (T_FREEZE_START - 12.50));
    // Exact C1 deceleration from v=10.8 m/s at t=12.5s to v=0 m/s at t=14.5s over 8.1m
    const ease = 2.6667 * u - 2.3333 * u * u + 0.6667 * u * u * u;
    return 101.9 + 8.1 * ease;
  }
  return 110.0;
}

/** Platform seismic tilt roll (rad) right at liftoff (2.0..2.65s: "先一顿、一歪"). */
function evalAltarTiltRoll(t: number): number {
  if (t <= T_LIFTOFF || t >= 2.70) return 0;
  const u = (t - T_LIFTOFF) / 0.70;
  return Math.sin(u * Math.PI) * (1 - u * 0.45) * 0.048;
}

function evalHeroT2Route(t: number): TempleT2RouteSample {
  const [hxEnd, hzEnd] = P2_TEMPLE_CLIFF_LAYOUT.heroStand; // [-2.6, 0.6]
  const [bxEnd, bzEnd] = P2_TEMPLE_CLIFF_LAYOUT.bossStand; // [+2.6, -1.0]
  const faceBossEnd = Math.atan2(bxEnd - hxEnd, bzEnd - hzEnd);
  const faceRackEast = Math.atan2(5.4 - (-1.2), -4.0 - (-1.0)); // ~1.14 rad (ENE toward 3 bells)

  const sprintSeg = (
    x0: number, z0: number, x1: number, z1: number,
    t0: number, t1: number, distBase: number, zone: 1 | 2 | 3 | 4,
    yawOverride?: number,
  ): TempleT2RouteSample => {
    const u = clamp01((t - t0) / Math.max(1e-4, t1 - t0));
    const s = smooth(u);
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const spd = Math.max(1.6, (6 * u * (1 - u)) * len / Math.max(1e-4, t1 - t0));
    return {
      x: lerp(x0, x1, s),
      y: 0.0,
      z: lerp(z0, z1, s),
      yaw: yawOverride ?? Math.atan2(dx, dz),
      speed: spd,
      dist: distBase + s * len,
      airborne: false,
      zone,
      mode: 'sprint',
      modeU: u,
    };
  };

  // Shot 0 (0.00..2.00s): Continuous combat footwork facing Shi Lei & burning Main Hall (never frozen > 0.6s!)
  if (t < 0.60) return sprintSeg(-2.1, 4.0, -1.5, 3.3, 0.00, 0.60, 0.0, 1);
  if (t < 1.15) return sprintSeg(-1.5, 3.3, -1.0, 2.9, 0.60, 1.15, 0.92, 1, Math.PI + 0.34);
  if (t < 1.55) return sprintSeg(-1.0, 2.9, -1.5, 3.2, 1.15, 1.55, 1.56, 1, Math.PI + 0.32);
  if (t < T_LIFTOFF) {
    const u = clamp01((t - 1.55) / 0.45);
    return {
      x: lerp(-1.5, -1.7, smooth(u)), y: 0, z: lerp(3.2, 3.4, smooth(u)),
      yaw: Math.PI + 0.32, speed: 0.8, dist: 2.15, airborne: false, zone: 1, mode: 'pushoff', modeU: u,
    };
  }

  // Shot 1 (2.00..4.50s): Liftoff stagger-step -> sprint -> Beat 1 (3.15s) LOW GROUND SLIDE under sweeping hall beam -> recover sprint!
  if (t < 2.55) return sprintSeg(-1.7, 3.4, -1.3, 2.6, 2.00, 2.55, 2.15, 1);
  if (t < 3.05) return sprintSeg(-1.3, 2.6, -1.5, 1.6, 2.55, 3.05, 3.05, 1);
  if (t < 3.70) {
    const u = clamp01((t - 3.05) / 0.65);
    const s = smooth(u);
    return {
      x: lerp(-1.5, 1.3, s), y: 0.0, z: lerp(1.6, 0.2, s),
      yaw: Math.atan2(2.8, -1.4), speed: 4.8, dist: 4.07 + s * 3.13,
      airborne: false, zone: 1, mode: 'slide', modeU: u,
    };
  }
  if (t < T_SHOT3_START) return sprintSeg(1.3, 0.2, -1.2, 1.4, 3.70, T_SHOT3_START, 7.20, 1);

  // Shot 2 & 3 & 4 (4.50..8.50s): Evade 3 bell arcs across rising platform -> Beat 2 (6.45s) 3-dart volley with active footwork -> sprint toward center!
  if (t < 5.30) return sprintSeg(-1.2, 1.4, -2.7, 0.3, 4.50, 5.30, 9.97, 2);
  if (t < T_SHOT3_CLOSE) return sprintSeg(-2.7, 0.3, -1.3, -0.7, 5.30, T_SHOT3_CLOSE, 11.83, 2);
  if (t < T_SHOT3_WIDE2) {
    // Active micro-stepped dart stance between the 3 throws (never static > 0.45s!)
    const u = clamp01((t - T_SHOT3_CLOSE) / (T_SHOT3_WIDE2 - T_SHOT3_CLOSE));
    const stepZ = lerp(-0.7, -2.0, smooth(u));
    const stepX = -1.3 + Math.sin(u * Math.PI * 3.0) * 0.16;
    return {
      x: stepX, y: 0.0, z: stepZ,
      yaw: faceRackEast, speed: 1.1, dist: 13.55 + u * 1.35,
      airborne: false, zone: 2, mode: 'dart_stance', modeU: (u * 3.0) % 1.0,
    };
  }
  if (t < T_CLOUD_ENTER) return sprintSeg(-1.3, -2.0, -0.8, 0.4, T_SHOT3_WIDE2, T_CLOUD_ENTER, 14.90, 2);

  // Shot 5 (8.50..12.00s): Inside 70..95m thundercloud -> evade precursor bolts -> Beat 3 (10.95s) Hold-Release Cleave -> sprint to West stand!
  if (t < 9.25) return sprintSeg(-0.8, 0.4, -0.2, -0.3, T_CLOUD_ENTER, 9.25, 17.35, 3);
  if (t < 9.95) return sprintSeg(-0.2, -0.3, 0.4, 0.3, 9.25, 9.95, 18.27, 3);
  if (t < 10.35) return sprintSeg(0.4, 0.3, -0.4, 0.4, 9.95, 10.35, 19.12, 3);
  if (t < 11.55) {
    const u = clamp01((t - 10.35) / 1.20);
    // Coiled stance (0..0.52) -> forward lunge on cleave release (0.52..1.0)!
    const lunge = u < 0.52 ? 0 : smooth((u - 0.52) / 0.32);
    return {
      x: lerp(-0.4, -0.1, lunge), y: 0.0, z: lerp(0.4, -0.5, lunge),
      yaw: Math.atan2(1.4 - (-0.4), -4.8 - 0.4), speed: lunge > 0 ? 3.0 : 0.8,
      dist: 19.93 + lunge * 0.95, airborne: false, zone: 3, mode: 'cleave_bolt', modeU: u,
    };
  }
  if (t < T_CLOUD_EXIT) return sprintSeg(-0.1, -0.5, -2.5, 0.5, 11.55, T_CLOUD_EXIT, 20.88, 3);

  // Shot 6 (12.00..14.50s): Above moonlit cloud sea — 100% GROUNDED (ZERO floating!), brace & meet Shi Lei's leap slam -> Beat 4 (13.55s) Mash ×5 clash -> step to heroStand!
  if (t < 12.65) return sprintSeg(-2.5, 0.5, -2.0, 0.35, T_CLOUD_EXIT, 12.65, 23.48, 4, faceBossEnd);
  if (t < 13.20) return sprintSeg(-2.0, 0.35, -1.75, 0.25, 12.65, 13.20, 24.00, 4, faceBossEnd);
  if (t < 14.15) {
    const u = clamp01((t - 13.20) / 0.95);
    // Brace low at impact (0..0.38) -> push forward into Shi Lei (0.38..1.0)!
    const push = u < 0.38 ? -0.18 * smooth(u / 0.38) : lerp(-0.18, 0.35, smooth((u - 0.38) / 0.62));
    return {
      x: -1.75 + push, y: 0.0, z: 0.25 - push * 0.25,
      yaw: faceBossEnd, speed: 1.2, dist: 24.28 + Math.abs(push),
      airborne: false, zone: 4, mode: 'clash_guard', modeU: u,
    };
  }
  if (t < T_FREEZE_START) return sprintSeg(-1.40, 0.16, hxEnd, hzEnd, 14.15, T_FREEZE_START, 24.85, 4, faceBossEnd);

  // Shot 7 (14.50..16.00s): 1.0s Freeze Frame (2/3 side profile, blade angled toward ground) -> smooth lift to battle cam!
  return {
    x: hxEnd, y: 0.0, z: hzEnd,
    yaw: faceBossEnd, speed: 0, dist: 26.15,
    airborne: false, zone: 4, mode: 'freeze_profile', modeU: clamp01((t - T_FREEZE_START) / (T_FREEZE_END - T_FREEZE_START)),
  };
}

/** 100% ACTIVE & PHYSICALLY GROUNDED Shi Lei choreography (NEVER stands idle > 1.0s; gravity leap = 0.55s <= 1.2s with landing buffer!). */
function evalBossT2Route(t: number, chimesCleared: number, clashMashCount: number): BossT2RouteSample {
  const [hxEnd, hzEnd] = P2_TEMPLE_CLIFF_LAYOUT.heroStand;
  const [bxEnd, bzEnd] = P2_TEMPLE_CLIFF_LAYOUT.bossStand;
  const faceHeroEnd = Math.atan2(hxEnd - bxEnd, hzEnd - bzEnd);

  const bossSprint = (
    x0: number, z0: number, x1: number, z1: number,
    t0: number, t1: number, distBase: number,
  ): BossT2RouteSample => {
    const u = clamp01((t - t0) / Math.max(1e-4, t1 - t0));
    const s = smooth(u);
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    return {
      x: lerp(x0, x1, s), y: 0.0, z: lerp(z0, z1, s),
      yaw: Math.atan2(dx, dz),
      speed: Math.max(2.2, (6 * u * (1 - u)) * len / Math.max(1e-4, t1 - t0)),
      dist: distBase + s * len,
      airborne: false, mode: 'sprint', modeU: u,
    };
  };

  // 0.00..2.00s: Raise staff -> slam flagstones -> summon hall bolt -> lift platform!
  if (t < T_LIFTOFF) {
    const u = clamp01(t / T_LIFTOFF);
    return {
      x: lerp(1.6, 1.2, smooth(clamp01(t / 0.65))),
      y: 0.0,
      z: lerp(-4.6, -4.0, smooth(clamp01(t / 0.65))),
      yaw: Math.atan2(-1.5 - 1.2, 3.2 - (-4.0)),
      speed: 0.8, dist: 0, airborne: false, mode: 'slam_summon', modeU: u,
    };
  }

  // 2.00..4.50s: Direct sweeping hall beam -> stride briskly over to the East Bianzhong rack -> start channeling bells!
  if (t < 2.65) {
    const u = clamp01((t - T_LIFTOFF) / 0.65);
    return {
      x: lerp(1.2, 1.7, smooth(u)), y: 0.0, z: lerp(-4.0, -4.3, smooth(u)),
      yaw: Math.atan2(-1.2 - 1.5, 1.8 - (-4.2)),
      speed: 1.0, dist: 0.6, airborne: false, mode: 'channel', modeU: u,
    };
  }
  if (t < 3.55) return bossSprint(1.7, -4.3, 2.8, -4.3, 2.65, 3.55, 0.6);
  if (t < T_SHOT3_START) {
    const u = clamp01((t - 3.55) / (T_SHOT3_START - 3.55));
    return {
      x: 2.8, y: 0.0, z: lerp(-4.3, -4.0, smooth(u)),
      yaw: Math.PI * 0.45, // Facing East toward the 3 bells
      speed: 0.6, dist: 1.7, airborne: false, mode: 'channel', modeU: u,
    };
  }

  // 4.50..7.55s: Channel lightning into Bells 1, 2, 3; recoil back each time a bell shatters!
  if (t < T_SHOT3_WIDE2) {
    const u = clamp01((t - T_SHOT3_START) / (T_SHOT3_WIDE2 - T_SHOT3_START));
    const recoilStep = Math.min(3, chimesCleared);
    const rx = 2.8 - recoilStep * 0.48;
    const rz = -4.0 - recoilStep * 0.45 + Math.sin(u * Math.PI * 4) * 0.14;
    const yaw = t < T_SHOT3_CLOSE ? (Math.PI * 0.35 - u * 0.45) : Math.atan2(-1.3 - rx, -1.0 - rz);
    return {
      x: rx, y: 0.0, z: rz,
      yaw, speed: 1.2, dist: 2.0 + u * 2.5,
      airborne: false, mode: 'channel', modeU: (t * 1.15) % 1.0,
    };
  }

  // 7.55..8.50s: Recover from bell backlash & stride back to North altar crown!
  if (t < T_CLOUD_ENTER) return bossSprint(1.36, -5.35, 1.4, -4.8, T_SHOT3_WIDE2, T_CLOUD_ENTER, 4.5);

  // 8.50..11.55s: Inside storm clouds — raise staff calling down vertical lightning pillar -> slammed by rebound!
  if (t < 11.55) {
    const u = clamp01((t - T_CLOUD_ENTER) / (11.55 - T_CLOUD_ENTER));
    const reb = t >= 11.00 ? smooth(clamp01((t - 11.00) / 0.45)) : 0;
    const bx = lerp(1.4, 2.3, reb) + Math.sin(u * Math.PI * 2) * 0.25;
    const bz = lerp(-4.8, -3.6, reb);
    return {
      x: bx, y: 0.0, z: bz,
      yaw: Math.atan2(-0.4 - bx, 0.4 - bz),
      speed: 1.0, dist: 5.5, airborne: false,
      mode: t >= 10.45 && t < 11.05 ? 'slam_summon' : 'channel',
      modeU: t >= 10.45 && t < 11.05 ? clamp01((t - 10.45) / 0.60) * 0.45 : (t * 0.95) % 1.0,
    };
  }

  // 11.55..12.50s: Stride out to East edge (+4.4, -1.0) to launch his run-up leap!
  if (t < 12.50) return bossSprint(2.3, -3.6, 4.4, -1.0, 11.55, 12.50, 6.2);

  // 12.50..13.00s: TWO HEAVY RUNNING STRIDES (跑两步!) toward Hero!
  if (t < 13.00) return bossSprint(4.4, -1.0, 1.7, -0.4, 12.50, 13.00, 9.5);

  // 13.00..13.55s: REAL GRAVITY PARABOLIC LEAP (0.55s <= 1.2s, peak 1.22m!) slashing downward!
  if (t < 13.55) {
    const u = clamp01((t - 13.00) / 0.55);
    const y = 4.0 * 1.22 * u * (1.0 - u);
    return {
      x: lerp(1.7, -0.35, u), y, z: lerp(-0.4, 0.05, u),
      yaw: faceHeroEnd, speed: 4.5, dist: 12.3,
      airborne: u > 0.04 && u < 0.96, mode: 'leap_cleave', modeU: u * 0.85,
    };
  }

  // 13.55..13.85s: Landing buffer compression & blade-to-staff clash!
  if (t < 13.85) {
    const u = clamp01((t - 13.55) / 0.30);
    return {
      x: lerp(-0.35, 0.05, u), y: 0.0, z: lerp(0.05, -0.05, u),
      yaw: faceHeroEnd, speed: 1.2, dist: 14.5,
      airborne: false, mode: 'leap_cleave', modeU: 0.85 + u * 0.15,
    };
  }

  // 13.85..14.30s: Blasted skidding backward ~3m onto bossStand (+2.6, -1.0)!
  if (t < 14.30) {
    const u = clamp01((t - 13.85) / 0.45);
    const s = 1 - Math.pow(1 - u, 2.2);
    const extra = clashMashCount >= 5 ? 1.0 : 0.96;
    return {
      x: lerp(0.05, bxEnd * extra, s), y: 0.0, z: lerp(-0.05, bzEnd * extra, s),
      yaw: faceHeroEnd, speed: 6.2 * (1 - u), dist: 14.9,
      airborne: false, mode: 'kneel_rise', modeU: 0.0,
    };
  }

  // 14.30..14.50s: Drops onto one knee (单膝点地) at bossStand!
  if (t < T_FREEZE_START) {
    return {
      x: bxEnd, y: 0.0, z: bzEnd,
      yaw: faceHeroEnd, speed: 0, dist: 17.8,
      airborne: false, mode: 'kneel_rise', modeU: 0.0,
    };
  }

  // 14.50..16.00s: Freeze Frame — pushes himself up leaning on bronze staff (撑着禅杖站起)!
  const riseU = smooth(clamp01((t - T_FREEZE_START) / (T_FREEZE_END - T_FREEZE_START)));
  return {
    x: bxEnd, y: 0.0, z: bzEnd,
    yaw: faceHeroEnd, speed: 0, dist: 17.8,
    airborne: false, mode: 'kneel_rise', modeU: riseU,
  };
}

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

export class TempleT2Runner {
  readonly group = new THREE.Group();
  private chaseWorld: ContinuousTempleWorld | null = null;
  private hazardBatch: DriftingBrickBatch;
  private dartBatch: VoxelBoxBatch;
  private cloudPassGroup = new THREE.Group();
  private cloudPassLayers: Array<{ mesh: THREE.Mesh; altY: number }> = [];
  private cloudPassTex: THREE.CanvasTexture | null = null;
  private boltTele: Tele | null = null;
  private cineShot = new CineShotPlayer();
  private heroCtrl = new CineActorController();
  private bossCtrl = new CineActorController();
  private heroWork: CinePose = createZeroPose();
  private bossWork: CinePose = createZeroPose();

  active = false;
  shifted = false;
  shiftT = 0;
  pendingCameraCut = false;
  private lastShotId = -1;
  private frozenShiftT: number | null = null;

  forcedBranch: TempleBranchChoice | null = null;
  chosenBranch: TempleBranchChoice = 'left';
  private slowCamK = 0;
  private chimesCleared = 0;
  private clashMashCount = 0;
  private boltCleaved = false;
  private hurtTimer = 0;
  private actionSlashTimer = 0;
  private dartThrowTimer = 0;
  private bossStaggerTimer = 0;
  private tetherAcc = 0;
  private cloudFlashAcc = 0;
  private fxMask = 0;
  private activeDarts: Array<{ from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number }> = [];
  private debrisChunks: Array<{ pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Vector3; rotVel: THREE.Vector3; sz: [number, number, number]; c0: number; c1: number; c2: number; life: number }> = [];
  private lastHeroSample: TempleT2RouteSample = evalHeroT2Route(0);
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

    this.hazardBatch = new DriftingBrickBatch(48, 'templeT2Hazards');
    this.hazardBatch.mesh.visible = false;
    this.dartBatch = new VoxelBoxBatch(48, {
      name: 'templeT2WillowDarts',
      emissive: true,
      shade: false,
      toneMapped: false,
    });
    this.dartBatch.mesh.visible = false;

    // Physical cloud-bottom & cloud-interior banks anchored at 70m..95m altitude (sweep downward past camera!)
    this.buildCloudPassBanks();

    // Pixel square ground telegraph (tele.ts — Rule 7: square ring, never smooth red circle!)
    this.boltTele = new Tele({ k: 'rect', len: 2.8, w: 2.8 }, { quiet: true, col: 0xffe478 });
    this.boltTele.g.visible = false;

    this.group.add(this.hazardBatch.mesh, this.dartBatch.mesh, this.cloudPassGroup);
  }

  private buildCloudPassBanks() {
    this.cloudPassGroup.name = 'templeCloudPassBanks';
    this.cloudPassGroup.visible = false;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    if (g) {
      g.clearRect(0, 0, 128, 128);
      // Soft wide irregular storm cloud puffs around the perimeter (no sharp circular ring!)
      const puffs: ReadonlyArray<readonly [number, number, number, number]> = [
        [24, 30, 32, 0.42], [96, 26, 36, 0.45], [18, 86, 34, 0.40], [104, 88, 34, 0.42],
        [56, 16, 34, 0.36], [68, 108, 32, 0.36], [14, 58, 28, 0.38], [112, 56, 30, 0.38],
      ];
      for (const [px, py, pr, a] of puffs) {
        const gr = g.createRadialGradient(px, py, 2, px, py, pr);
        gr.addColorStop(0.0, `rgba(26, 36, 52, ${a})`);
        gr.addColorStop(0.55, `rgba(20, 28, 42, ${a * 0.55})`);
        gr.addColorStop(1.0, 'rgba(16, 22, 34, 0.0)');
        g.fillStyle = gr;
        g.fillRect(0, 0, 128, 128);
      }
    }
    this.cloudPassTex = new THREE.CanvasTexture(c);
    const alts = [70.0, 76.0, 82.0, 88.0, 94.0];
    for (let i = 0; i < alts.length; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(58, 58),
        new THREE.MeshBasicMaterial({
          map: this.cloudPassTex,
          color: new THREE.Color(i === 0 ? 0x1e2838 : 0x2a384e),
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
          toneMapped: true,
        }),
      );
      m.rotation.x = -Math.PI * 0.5;
      m.rotation.z = i * 1.1;
      m.position.set(0, alts[i], -2.0);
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
  }

  setBranchOverride(b: TempleBranchChoice | null) {
    this.forcedBranch = b;
    if (b) this.chosenBranch = b;
  }

  private applyContinuousVisibility(t: number, riseDist: number) {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    const lifted = t >= T_LIFTOFF;
    const aboveClouds = t >= T_CLOUD_EXIT - 0.15;

    // Ground courtyard & crates sink downward at exact -riseDist once platform lifts off at 2.0s!
    // Hide baseSceneryRoots only after we are buried inside the clouds (>75m) so there's zero clutter above cloud sea.
    const showGroundCourtyard = riseDist < 76.0;
    for (const rec of this.baseSceneryRoots) {
      rec.obj.visible = showGroundCourtyard && rec.vis;
      rec.obj.position.y = rec.baseY - riseDist;
    }
    this.hideP1TempleExtras(aboveClouds);

    cw.root.visible = true;
    cw.root.position.set(0, -P2_TEMPLE_OFFSET_Y, -P2_TEMPLE_OFFSET_Z);
    cw.zone1Ascent.visible = false;
    cw.zone2Branches.visible = false;
    cw.zone3CloudSteps.visible = false;

    // Platform tilts slightly on liftoff jolt (2.0..2.7s: "先一顿、一歪")
    const tiltRoll = evalAltarTiltRoll(t);
    cw.zone4CliffAltar.rotation.z = tiltRoll;
    cw.zone4CliffAltar.visible = true;
    for (const ch of cw.zone4CliffAltar.children) {
      if (ch === cw.forkChevrons) {
        ch.visible = false;
      } else if (ch === cw.bianzhongRack) {
        // Bronze Bianzhong frame sits on the stone platform from 0.0s through 15.5s (remains as 碎钟架 after bells shatter!)
        ch.visible = true;
      } else if (cw.bianzhongBells.includes(ch as THREE.Group)) {
        const idx = cw.bianzhongBells.indexOf(ch as THREE.Group);
        ch.visible = this.chimesCleared <= idx && t < T_SHOT3_WIDE2 + 0.10;
      } else {
        // Stone altar deck & cliff skirt appear cleanly at liftoff (2.0s) as it tears free from the temple courtyard!
        ch.visible = lifted;
      }
    }

    // Cloud-sea perimeter peaks appear ONLY once we emerge above the clouds (11.8s+) and settle smoothly to y=0 at H=110m!
    cw.zone4CloudPeaks.visible = aboveClouds;
    if (aboveClouds) {
      cw.zone4CloudPeaks.position.y = Math.max(-18.0, 110.0 - riseDist);
    }

    // Sweeping burning hall roof beam (2.55..3.85s): sweeps diagonally NE -> W across Hero's path and tumbles off the West cliff edge (NEVER hits SW camera!)
    if (t >= 2.55 && t <= 3.85) {
      const bu = clamp01((t - 2.55) / 1.30);
      cw.sweepingBeam.visible = true;
      const dropY = bu > 0.78 ? -Math.pow((bu - 0.78) / 0.22, 2) * 5.2 : 0;
      cw.sweepingBeam.position.set(
        lerp(5.2, -13.5, bu),
        P2_TEMPLE_OFFSET_Y + 1.38 + dropY,
        P2_TEMPLE_OFFSET_Z + lerp(-4.2, 1.4, bu),
      );
      cw.sweepingBeam.rotation.set(0.05 * Math.sin(bu * Math.PI * 2), 0.42 - bu * 0.20, bu > 0.78 ? (bu - 0.78) * 1.8 : 0.04);
    } else {
      cw.sweepingBeam.visible = false;
    }

    // Physical cloud-bottom & cloud-interior banks anchored at 70..95m (sweep downward past camera!)
    const inCloudBand = riseDist >= 46.0 && riseDist <= 106.0;
    this.cloudPassGroup.visible = inCloudBand;
    if (inCloudBand) {
      for (const layer of this.cloudPassLayers) {
        const relY = layer.altY - riseDist;
        layer.mesh.position.y = relY;
        const visFade = 1.0 - clamp01(Math.abs(relY) / 24.0);
        (layer.mesh.material as THREE.MeshBasicMaterial).opacity = 0.68 * visFade;
      }
    }

    cw.altarLight.intensity = aboveClouds ? 1.8 : 0;
  }

  lockPermanentPhase2Arena() {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    for (const rec of this.baseSceneryRoots) {
      rec.obj.visible = false;
      rec.obj.position.y = rec.baseY;
    }
    this.hideP1TempleExtras(true);
    this.hazardBatch.mesh.visible = false;
    this.dartBatch.mesh.visible = false;
    this.cloudPassGroup.visible = false;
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
      if (ch === cw.forkChevrons || ch === cw.bianzhongRack || cw.bianzhongBells.includes(ch as THREE.Group)) {
        ch.visible = false;
      } else {
        ch.visible = true;
      }
    }
    cw.altarLight.intensity = 1.8;

    this.syncRiseVisuals({
      shiftT: T2_SHIFT_DUR,
      riseDist: 110.0,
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
    }
    this.host.grid.set(this.host.sp.box, FLOOR);
    this.host.refreshNav();
  }

  // ------------------------------------------------------------------ 7-Shot Director Camera Grammar

  private resolveShotId(t: number): number {
    if (t < T_LIFTOFF) return 0;      // 0.0..2.0s: Low behind Hero's left shoulder, both + burning hall in frame
    if (t < T_SHOT3_START) return 1;  // 2.0..4.5s: 2m outside rim, 1.5m high, hall roof sinks out behind Shi Lei; Beat 1 Dash
    if (t < T_SHOT3_CLOSE) return 2;  // 4.5..6.15s: High -38° downward altitude shot over shrinking world below
    if (t < T_SHOT3_WIDE2) return 3;  // 6.15..7.55s: Close-up Beat 2 (飞镖 ×3) on Hero + 3 bells + recoiling Shi Lei
    if (t < T_CLOUD_ENTER) return 4;  // 7.55..8.50s: Back to high -38° downward shot (world now far smaller!)
    if (t < T_CLOUD_EXIT) return 5;   // 8.5..12.0s: Low upward vertical composition inside thunderclouds; Beat 3 Cleave
    return 6;                         // 12.0..16.0s: Low side-profile cloud sea -> Shi Lei leap & Beat 4 Clash -> 1.0s Freeze -> lift to battle cam
  }

  private evalChaseCamFrame(t: number): { base: [number, number, number]; look: [number, number, number]; fov: number } {
    const sk = this.slowCamK;

    // Shot 0 (0.00..2.00s): 3.5m behind Hero's left shoulder, low; generous headroom (>15%), Hero foreground-right, Shi Lei 8m away, burning hall behind!
    if (t < T_LIFTOFF) {
      const u = smooth(t / T_LIFTOFF);
      return {
        base: [lerp(-3.95, -4.10, u), lerp(1.38, 1.44, u), lerp(6.65, 6.85, u)],
        look: [lerp(-0.05, 0.05, u), lerp(1.46, 1.75, u), lerp(-3.2, -4.4, u)],
        fov: lerp(48, 52, u),
      };
    }

    // Shot 1 (2.00..4.50s): Hugging 2m outside SW rim, 1.5m above deck, rising WITH platform; burning hall roof sinks out behind Shi Lei!
    if (t < T_SHOT3_START) {
      const u = smooth((t - T_LIFTOFF) / (T_SHOT3_START - T_LIFTOFF));
      const beamTight = t >= 2.85 && t <= 3.70 ? Math.sin(clamp01((t - 2.85) / 0.85) * Math.PI) : 0;
      return {
        base: [
          lerp(-4.85, -4.35, u) + beamTight * 0.45,
          lerp(1.58, 1.52, u) - beamTight * 0.14,
          lerp(5.55, 5.00, u) - beamTight * 0.35 - sk * 0.25,
        ],
        look: [lerp(0.15, 0.55, u), lerp(1.38, 1.18, u), lerp(-3.4, -4.2, u)],
        fov: lerp(47, 45, u) - beamTight * 3.0 - sk * 3.0,
      };
    }

    // Shot 2 (4.50..6.15s): High outside SW edge, pitched DOWN ~38° OVER the NE platform rim -> upper half shows shrinking burning hall, wheatfields, villages & river!
    if (t < T_SHOT3_CLOSE) {
      const u = smooth((t - T_SHOT3_START) / (T_SHOT3_CLOSE - T_SHOT3_START));
      return {
        base: [lerp(-13.2, -13.8, u), lerp(17.5, 18.4, u), lerp(9.4, 9.8, u)],
        look: [lerp(7.8, 8.6, u), lerp(-7.8, -8.8, u), lerp(-16.2, -17.6, u)],
        fov: lerp(56, 58, u),
      };
    }

    // Shot 3 (6.15..7.55s): Close-up cut for Beat 2 (飞镖 ×3)! Hero >= 38% screen height on left, 3 bronze bells & recoiling Shi Lei in front, valley visible past rim!
    if (t < T_SHOT3_WIDE2) {
      const u = smooth((t - T_SHOT3_CLOSE) / (T_SHOT3_WIDE2 - T_SHOT3_CLOSE));
      return {
        base: [lerp(-4.15, -3.95, u) + sk * 0.25, lerp(2.10, 1.95, u), lerp(1.35, 0.75, u)],
        look: [lerp(2.2, 2.5, u), lerp(1.30, 1.25, u), lerp(-3.2, -3.8, u)],
        fov: lerp(44, 42, u) - sk * 3.0,
      };
    }

    // Shot 4 (7.55..8.50s): Return to high -38° downward shot over NE rim (altitude ~50..59m: burning hall, wheatfield & river visibly far smaller!)
    if (t < T_CLOUD_ENTER) {
      const u = smooth((t - T_SHOT3_WIDE2) / (T_CLOUD_ENTER - T_SHOT3_WIDE2));
      return {
        base: [lerp(-14.2, -14.6, u), lerp(19.2, 20.0, u), lerp(10.0, 10.2, u)],
        look: [lerp(9.2, 9.8, u), lerp(-9.4, -10.2, u), lerp(-18.8, -20.0, u)],
        fov: lerp(58, 60, u),
      };
    }

    // Shot 5 (8.50..12.00s): Close, low, pitched UPWARD (+12°..+15°), vertical composition inside storm cloud: Hero full body in lower third above UI, Shi Lei mid-right, jagged lightning pillar plunging from top!
    if (t < T_CLOUD_EXIT) {
      const u = smooth((t - T_CLOUD_ENTER) / (T_CLOUD_EXIT - T_CLOUD_ENTER));
      return {
        base: [lerp(-2.45, -2.20, u) + sk * 0.16, lerp(0.96, 0.90, u), lerp(4.15, 3.80, u) - sk * 0.25],
        look: [lerp(0.25, 0.15, u), lerp(2.05, 2.30, u), lerp(-3.2, -2.9, u)],
        fov: lerp(54, 51, u) - sk * 3.0,
      };
    }

    // Shot 6A (12.00..14.50s): Low side-profile above moonlit cloud sea — Hero left, Shi Lei runs & leaps from right with full headroom, moonlit cloud sea & Moon behind!
    if (t < T_FREEZE_START) {
      const u = smooth((t - T_CLOUD_EXIT) / (T_FREEZE_START - T_CLOUD_EXIT));
      return {
        base: [lerp(-0.45, -1.08, u), lerp(1.16, 1.08, u), lerp(7.05, 6.15, u) - sk * 0.30],
        look: [lerp(0.25, -0.08, u), lerp(1.56, 1.48, u), lerp(-0.8, -2.5, u)],
        fov: lerp(47, 46, u) - sk * 2.5,
      };
    }

    // Shot 6B (14.50..15.50s): 1.0s Freeze Frame — gentle slow push-in framing 2/3 profile Hero (generous left margin), Shi Lei rising on staff 5.4m away, Moon upper-left, broken chime rack right!
    const fu = clamp01((t - T_FREEZE_START) / (T_FREEZE_END - T_FREEZE_START));
    return {
      base: [lerp(-1.08, -1.18, fu), lerp(1.08, 1.05, fu), lerp(6.15, 5.65, fu)],
      look: [lerp(-0.08, -0.12, fu), lerp(1.48, 1.50, fu), lerp(-2.5, -2.8, fu)],
      fov: lerp(46, 44, fu),
    };
  }

  private startCineShot() {
    const H = () => this.camHeroAnchor;
    const focusHeroBox = () => {
      const h = H();
      return { min: [h.x - 1.8, h.y - 0.3, h.z - 2.0] as const, max: [h.x + 1.8, h.y + 2.7, h.z + 2.0] as const, margin: 0.12 };
    };
    const focusAltarBox = () => ({
      min: [-4.4, -0.3, -4.6] as const,
      max: [ 5.4,  3.0,  2.4] as const,
      margin: 0.14,
    });
    const cb = () => this.evalChaseCamFrame(this.shiftT).base;
    const cl = () => this.evalChaseCamFrame(this.shiftT).look;

    // Blocking pass: clean sharp framing, restrained optical lens (no washed-out bloom or heavy fog blur)
    const knots: CineShotKnot[] = [
      { t: 0.00, cut: true, base: cb, look: cl, fov: 46, lens: { focusBox: focusHeroBox, aperture: 0.20, bgScale: 0.16, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0, letterbox: 0.5 } },
      { t: 0.35, base: cb, look: cl, fov: 47, lens: { focusBox: focusHeroBox, aperture: 0.22, bgScale: 0.18, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_LIFTOFF, cut: true, base: cb, look: cl, fov: 47, lens: { focusBox: focusHeroBox, aperture: 0.18, bgScale: 0.14, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0.04, letterbox: 1.0 } },
      { t: T_SHOT3_START, cut: true, base: cb, look: cl, fov: 48, lens: { focusBox: focusAltarBox, aperture: 0.10, bgScale: 0.08, exposure: 1.0, halation: 0.12, grain: 0.08, vignette: 0.12, speedBlur: 0.04, letterbox: 1.0 } },
      { t: T_SHOT3_CLOSE, cut: true, base: cb, look: cl, fov: 44, lens: { focusBox: focusHeroBox, aperture: 0.22, bgScale: 0.16, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0.04, letterbox: 1.0 } },
      { t: T_SHOT3_WIDE2, cut: true, base: cb, look: cl, fov: 50, lens: { focusBox: focusAltarBox, aperture: 0.10, bgScale: 0.08, exposure: 1.0, halation: 0.12, grain: 0.08, vignette: 0.12, speedBlur: 0.06, letterbox: 1.0 } },
      { t: T_CLOUD_ENTER, cut: true, base: cb, look: cl, fov: 52, lens: { focusBox: focusHeroBox, aperture: 0.18, bgScale: 0.14, exposure: 1.0, halation: 0.16, grain: 0.10, vignette: 0.16, speedBlur: 0.08, letterbox: 1.0 } },
      { t: T_CLOUD_EXIT, cut: true, base: cb, look: cl, fov: 46, lens: { focusBox: focusAltarBox, aperture: 0.16, bgScale: 0.12, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0.02, letterbox: 1.0 } },
      { t: T_FREEZE_START, base: cb, look: cl, fov: 45, hold: true, lens: { focusBox: focusAltarBox, aperture: 0.16, bgScale: 0.12, exposure: 1.0, halation: 0.14, grain: 0.08, vignette: 0.14, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_FREEZE_END, base: cb, look: cl, fov: 42, hold: true, lens: { focusBox: focusAltarBox, aperture: 0.14, bgScale: 0.10, exposure: 1.0, halation: 0.12, grain: 0.06, vignette: 0.12, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T2_SHIFT_DUR, base: 'normal', look: 'normal', fov: 'normal', hold: true, lens: { aperture: 0, bgScale: 0, exposure: 1.0, halation: 0, grain: 0, vignette: 0, speedBlur: 0, letterbox: 0 } },
    ];

    const impulses: CineShotImpulse[] = [
      { kind: 'shockwave', at: 1.56, dur: 0.45, x: 0.50, y: 0.44, r0: 0.04, r1: 1.10, width: 0.08, amp: 0.045 },
      { kind: 'shockwave', at: 11.00, dur: 0.48, x: 0.50, y: 0.46, r0: 0.04, r1: 1.18, width: 0.09, amp: 0.055 },
      { kind: 'shockwave', at: 13.85, dur: 0.45, x: 0.50, y: 0.48, r0: 0.04, r1: 1.10, width: 0.08, amp: 0.045 },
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
    this.chimesCleared = 0;
    this.clashMashCount = 0;
    this.boltCleaved = false;
    this.hurtTimer = 0;
    this.actionSlashTimer = 0;
    this.dartThrowTimer = 0;
    this.bossStaggerTimer = 0;
    this.tetherAcc = 0;
    this.cloudFlashAcc = 0;
    this.fxMask = 0;
    this.activeDarts = [];
    this.debrisChunks = [];
    this.heroCtrl.reset();
    this.bossCtrl.reset();
    this.ensureWorldBuilt();
    this.qte?.setBranchPrompt(null);
    if (this.boltTele) this.boltTele.g.visible = false;
    this.pendingCameraCut = true;

    this.host.hideBossBanner?.();
    this.host.onShiftStart?.();
    this.host.setHeroInv(35);

    // 4-Beat QTE Chain (missDamage = 6 -> full miss = 100 - 6*4 = 76 HP):
    //   1. ~3.2s Dash (tap): low slide under sweeping hall beam
    //   2. ~6.5s Special ×3 (mash 3): shatter 3 bronze bells, each recoiling Shi Lei
    //   3. ~11.0s Attack (hold_release): cleave vertical lightning pillar back into storm clouds
    //   4. ~13.6s Attack ×5 (mash 5): catch Shi Lei's leaping slam & blast him back 3m onto one knee
    if (this.qte) {
      this.qte.start(
        [
          {
            id: 'temple_beam_dash',
            at: 3.15,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.38,
            window: 0.85,
            color: 0x74d8ff,
            onHit: () => this.quickHitFx('dash'),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_dart_chimes',
            at: 6.45,
            btn: 'special',
            kind: 'mash',
            mashTarget: 3,
            slowScale: 0.34,
            window: 1.35,
            color: 0xffe478,
            onMashStep: (step) => this.onChimeDartStep(step),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_cleave_bolt',
            prepAt: 10.35,
            at: 10.95,
            btn: 'attack',
            kind: 'hold_release',
            slowScale: 0.32,
            window: 1.15,
            color: 0xd0e4ff,
            onHit: () => this.onCleaveBoltHit(),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_clash_mash',
            at: 13.55,
            btn: 'attack',
            kind: 'mash',
            mashTarget: 5,
            slowScale: 0.30,
            window: 1.35,
            color: 0xffe478,
            onMashStep: (step) => this.onClashMashStep(step),
            onMiss: () => this.triggerMissHurt(),
          },
        ],
        {
          seenKey: 'temple_t2_rise_v3',
          slowScale: 0.34,
          hitstopDur: 0,
          defaultWindow: 1.0,
          firstWindow: 1.25,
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
    this.host.onBossShout?.('cangtian', 1.2);
    cue('spThunderNear', 0.92);
    shake(0.28 * TUNE.shake);
  }

  private quickHitFx(kind: 'jump' | 'dash') {
    const p = this.camHeroAnchor;
    dustBlocks(p.clone().add(V3(0, 0.08, 0)), 8);
    fxSparks(p.clone().add(V3(0, 0.60, 0)), 0x74d8ff, 14, 4.8, { life: 0.28 });
    fxAfterimage(p, 1.45, 0x74d8ff, { life: 0.22 });
    cue(kind, 0.94);
    shake(0.18 * TUNE.shake);
  }

  private triggerMissHurt() {
    this.hurtTimer = 0.28;
    fxSparks(this.camHeroAnchor.clone().add(V3(0, 1.0, 0)), 0xffaa60, 14, 4.8, { life: 0.30 });
    cue('hurt', 0.85);
    shake(0.24 * TUNE.shake);
  }

  private spawnExplosionDebris(center: THREE.Vector3, count: number, cols: [number, number, number], speed = 7.0) {
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + Math.random() * 0.5;
      const sp = speed * (0.55 + Math.random() * 0.75);
      this.debrisChunks.push({
        pos: center.clone().add(V3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5)),
        vel: V3(Math.cos(ang) * sp, 2.8 + Math.random() * 4.8, Math.sin(ang) * sp),
        rot: V3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        rotVel: V3((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11),
        sz: [0.18 + Math.random() * 0.20, 0.14 + Math.random() * 0.16, 0.20 + Math.random() * 0.22],
        c0: cols[0], c1: cols[1], c2: cols[2],
        life: 0.85 + Math.random() * 0.40,
      });
    }
  }

  private onChimeDartStep(step: number) {
    this.chimesCleared = Math.max(this.chimesCleared, step);
    this.actionSlashTimer = 0.20;
    this.dartThrowTimer = 0.30;
    this.bossStaggerTimer = 0.44; // Each shattered bell jolts/recoils Shi Lei!
    const idx = Math.min(2, Math.max(0, step - 1));
    const hp = this.camHeroAnchor.clone().add(V3(0.35, 1.24, -0.15));
    const tp = LEFT_CHIME_POS[idx];
    const tgt = V3(tp[0], tp[1], tp[2]);
    for (let k = 0; k < 2; k++) {
      this.activeDarts.push({
        from: hp.clone().add(V3(0, (k - 0.5) * 0.14, (k - 0.5) * 0.12)),
        to: tgt.clone().add(V3(0, (k - 0.5) * 0.18, (k - 0.5) * 0.14)),
        t: -k * 0.02,
        dur: 0.14,
      });
    }
    if (this.chaseWorld?.bianzhongBells[idx]) this.chaseWorld.bianzhongBells[idx].visible = false;
    // Backlash lightning snapping from shattered bell into Shi Lei!
    const bp = evalBossT2Route(this.shiftT, this.chimesCleared, 0);
    this.lightning.strike({
      from: tgt,
      to: V3(bp.x, 1.45, bp.z),
      thickness: 0.14,
      branches: 2,
      restrikes: 1,
      screenFlash: false,
      sound: false,
      lightIntensity: 8,
      seed: 640 + step * 31,
    });
    this.spawnExplosionDebris(tgt, 8, [0x43533d, 0xb89648, 0x2b3729], 6.4);
    fxFlare(tgt, 0xffe478, 3.2, 0.32);
    fxRing(tgt, 0xffe068, 3.8, { life: 0.36, width: 0.24, fill: 0.08 });
    fxSparks(tgt, 0xfff0a0, 22, 6.8, { life: 0.38 });
    cue('dartThrow', 0.98);
    cue('bell', 1.0);
    shake(0.28 * TUNE.shake);
  }

  private onCleaveBoltHit() {
    this.boltCleaved = true;
    this.actionSlashTimer = 0.32;
    this.bossStaggerTimer = 0.65;
    const hp = this.camHeroAnchor.clone().add(V3(0, 1.25, -0.2));
    // Split descending lightning bolt into two forked halves + rebound straight back up into the clouds!
    this.lightning.strike({
      from: hp,
      to: V3(hp.x - 4.8, 22.0, hp.z - 5.5),
      thickness: 0.26,
      branches: 4,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      lightIntensity: 14,
      seed: 1101,
    });
    this.lightning.strike({
      from: hp,
      to: V3(hp.x + 5.2, 22.0, hp.z - 5.2),
      thickness: 0.26,
      branches: 4,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      lightIntensity: 14,
      seed: 1102,
    });
    // THE SINGLE FLASH OF THE ENTIRE SETPIECE (<= 3 frames, lights up the whole thundercloud!)
    GRADE.flashCol.setHex(0xeaf4ff);
    GRADE.flash = 0.42;
    this.volClouds.flashAt(0, 14.0, -18.0, 5.2, 68.0, 0.28);
    slashArc.scaledLine({
      a: hp.clone().add(V3(-0.9, -0.6, 0.2)),
      b: hp.clone().add(V3( 1.1,  1.2, -0.4)),
      palette: 'iai',
      cubeSize: 0.16,
      life: 0.28,
      hdrMul: 1.45,
    });
    fxSparks(hp, 0xdceeff, 28, 7.6, { life: 0.42 });
    fxRing(hp, 0xb8dcff, 4.8, { life: 0.40, width: 0.24, fill: 0.08 });
    if (this.boltTele) this.boltTele.g.visible = false;
    cue('ultSlash', 1.0);
    cue('spBoltSplit', 1.0);
    shake(0.42 * TUNE.shake);
  }

  private onClashMashStep(step: number) {
    this.clashMashCount = Math.max(this.clashMashCount, step);
    this.actionSlashTimer = 0.22;
    const isFinal = step >= 5;
    if (isFinal) this.bossStaggerTimer = 0.75;
    const hp = this.camHeroAnchor.clone().add(V3(0.65, 1.25, -0.10));
    const bp = evalBossT2Route(this.shiftT, this.chimesCleared, this.clashMashCount);
    const clashPt = V3((hp.x + bp.x) * 0.5, 1.32, (hp.z + bp.z) * 0.5);

    fxSparks(clashPt, isFinal ? 0xfff0a8 : 0xdce8ff, isFinal ? 30 : 14, isFinal ? 7.8 : 5.2, { life: isFinal ? 0.46 : 0.24 });
    fxRing(clashPt, isFinal ? 0xffe478 : 0xc8dcff, isFinal ? 4.4 : 2.2, { life: isFinal ? 0.38 : 0.22, width: 0.22, fill: 0.08 });
    dustBlocks(V3(bp.x, 0.08, bp.z), isFinal ? 12 : 4);
    if (isFinal) {
      slashArc.scaledLine({
        a: clashPt.clone().add(V3(-0.6, -0.4, 0.2)),
        b: clashPt.clone().add(V3( 0.9,  0.8, -0.3)),
        palette: 'iai',
        cubeSize: 0.16,
        life: 0.26,
        hdrMul: 1.40,
      });
      this.host.onBossShout?.('huangtian', 1.25);
      cue('parry', 1.0);
      cue('ultSlash', 0.95);
      shake(0.44 * TUNE.shake);
    } else {
      cue('parry', 0.88);
      shake(0.18 * TUNE.shake);
    }
  }

  private updateDynamicHazardsAndFx(t: number, dt: number) {
    // 0) Staff slam shockwave & square perimeter arcs (t = 0.62s) — ZERO screenFlash!
    if (t >= 0.62 && !(this.fxMask & 1)) {
      this.fxMask |= 1;
      fxRing(V3(1.2, 0.08, -4.0), 0xffe478, 4.6, { life: 0.42, width: 0.24, fill: 0.06 });
      fxSparks(V3(1.2, 0.35, -4.0), 0xffe478, 18, 5.4, { life: 0.36 });
      cue('spArcZap', 0.90);
      shake(0.24 * TUNE.shake);
    }

    // 1) Hall-Cleaving Sky-Bolt (t = 1.55s) — splits the real burning double-eave Main Hall (ZERO screenFlash!)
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

    // 2) Liftoff dirt clods & roots pouring off platform edges (t = 2.00..3.60s)
    if (t >= T_LIFTOFF && t < 3.60 && dt > 0.0005 && Math.random() < 0.65) {
      const side = Math.floor(Math.random() * 4);
      const ex = side === 0 ? -10.4 : side === 1 ? 10.4 : (Math.random() - 0.5) * 18;
      const ez = side === 2 ? -10.4 : side === 3 ? 4.3 : -10.0 + Math.random() * 14;
      const isRoot = Math.random() < 0.42;
      this.debrisChunks.push({
        pos: V3(ex, -0.15, ez),
        vel: V3((Math.random() - 0.5) * 2.4, -2.5 - Math.random() * 4.0, (Math.random() - 0.5) * 2.4),
        rot: V3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        rotVel: V3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6),
        sz: isRoot ? [0.10, 0.68, 0.10] : [0.28 + Math.random() * 0.25, 0.22, 0.28 + Math.random() * 0.25],
        c0: isRoot ? 0x5c3e26 : 0x6e5a46,
        c1: isRoot ? 0x744e30 : 0x867058,
        c2: isRoot ? 0x3a2618 : 0x4c3d30,
        life: 1.4,
      });
    }

    // 3) Act 3 (4.50..7.55s): Shi Lei channels lightning into Bells 1 -> 2 -> 3 & bells discharge arcs toward Hero!
    if (t >= T_SHOT3_START && t < T_SHOT3_WIDE2 && dt > 0.0005) {
      this.tetherAcc += dt;
      if (this.tetherAcc >= 0.46) {
        this.tetherAcc = 0;
        const activeIdx = Math.min(2, this.chimesCleared);
        if (this.chimesCleared < 3) {
          const bp = evalBossT2Route(t, this.chimesCleared, 0);
          const cp = LEFT_CHIME_POS[activeIdx];
          this.lightning.strike({
            from: V3(bp.x, 2.05, bp.z),
            to: V3(cp[0], cp[1] + 0.15, cp[2]),
            thickness: 0.14,
            branches: 2,
            restrikes: 1,
            screenFlash: false,
            sound: false,
            lightIntensity: 7,
            seed: Math.floor(t * 100) + activeIdx * 37,
          });
          // Bell discharges an arc toward Hero's nearby position!
          if (t < T_SHOT3_CLOSE + 0.25) {
            const hp = this.camHeroAnchor;
            this.lightning.strike({
              from: V3(cp[0] - 0.3, cp[1], cp[2]),
              to: V3(hp.x + (Math.random() - 0.5) * 1.4, 0.65, hp.z + (Math.random() - 0.5) * 1.4),
              thickness: 0.12,
              branches: 2,
              restrikes: 1,
              screenFlash: false,
              sound: false,
              lightIntensity: 6,
              seed: Math.floor(t * 100) + 19,
            });
          }
          fxSparks(V3(cp[0], cp[1], cp[2]), 0xffe478, 8, 3.6, { life: 0.26 });
        }
      }
    }

    // 4) Act 4 (8.50..12.00s): Inside thundercloud — internal cloud flashes + square pixel Tele warning + descending jagged vertical lightning pillar!
    if (t >= T_CLOUD_ENTER && t < T_CLOUD_EXIT && dt > 0.0005) {
      this.cloudFlashAcc += dt;
      if (this.cloudFlashAcc >= 0.52) {
        this.cloudFlashAcc = 0;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.volClouds.flashAt(side * (16 + Math.random() * 18), 10 + Math.random() * 8, -22 - Math.random() * 20, 3.8, 52, 0.26);
        if (t < 10.35) {
          this.lightning.strike({
            from: V3(side * 3.8, 22, -3.5),
            to: V3(side * 2.8, 0.2, -1.5),
            thickness: 0.18,
            branches: 3,
            restrikes: 1,
            screenFlash: false,
            sound: false,
            lightIntensity: 10,
            seed: Math.floor(t * 100) + 71,
          });
        }
      }
    }
    // Pixel square ground warning (tele.ts) at Hero's position during 9.85..11.00s!
    if (this.boltTele) {
      if (t >= 9.85 && t < 11.02 && !this.boltCleaved) {
        const prog = clamp01((t - 9.85) / 1.10);
        this.boltTele.g.visible = true;
        this.boltTele.set(-0.4, -1.0, 0, prog, Math.max(0, 10.95 - t));
        this.boltTele.update(dt);
      } else {
        this.boltTele.g.visible = false;
      }
    }
    // Descending vertical jagged thunderbolt column (10.55s & 10.88s) — thin bright jagged lightning, NOT a neon tube!
    if (t >= 10.55 && !(this.fxMask & 4)) {
      this.fxMask |= 4;
      this.lightning.strike({
        from: V3(-0.4, 24.0, 0.2),
        to: V3(-0.4, 1.65, 0.4),
        thickness: 0.30,
        branches: 5,
        restrikes: 3,
        screenFlash: false,
        sound: false,
        lightIntensity: 14,
        seed: 1055,
      });
      cue('spThunderNear', 0.98);
      shake(0.32 * TUNE.shake);
    }
    if (t >= 10.88 && !(this.fxMask & 16)) {
      this.fxMask |= 16;
      this.lightning.strike({
        from: V3(-0.2, 24.0, 0.1),
        to: V3(-0.4, 1.45, 0.4),
        thickness: 0.34,
        branches: 5,
        restrikes: 3,
        screenFlash: false,
        sound: false,
        lightIntensity: 14,
        seed: 1088,
      });
    }

    // 5) Shi Lei landing impact dust ring at 13.55s!
    if (t >= 13.55 && !(this.fxMask & 8)) {
      this.fxMask |= 8;
      dustBlocks(V3(-0.35, 0.08, 0.05), 14);
      fxRing(V3(-0.35, 0.10, 0.05), 0xffe478, 3.8, { life: 0.36, width: 0.22, fill: 0.08 });
      cue('parry', 0.96);
      shake(0.34 * TUNE.shake);
    }

    // 6) Flying Willow-Leaf Darts (Beat 2)
    this.dartBatch.reset();
    for (let i = this.activeDarts.length - 1; i >= 0; i--) {
      const d = this.activeDarts[i];
      d.t += dt;
      if (d.t < 0) continue;
      const u = clamp01(d.t / d.dur);
      const px = lerp(d.from.x, d.to.x, u);
      const py = lerp(d.from.y, d.to.y, u) + Math.sin(u * Math.PI) * 0.24;
      const pz = lerp(d.from.z, d.to.z, u);
      this.dartBatch.push(px, py, pz, 0.14, 0.06, 0.44, 0xffffff);
      const u1 = Math.max(0, u - 0.14);
      this.dartBatch.push(lerp(d.from.x, d.to.x, u1), lerp(d.from.y, d.to.y, u1) + Math.sin(u1 * Math.PI) * 0.24, lerp(d.from.z, d.to.z, u1), 0.09, 0.05, 0.30, 0xffe478);
      if (d.t >= d.dur) this.activeDarts.splice(i, 1);
    }
    this.dartBatch.mesh.visible = this.activeDarts.length > 0;
    this.dartBatch.commit();

    // 7) Falling Dirt Clods, Roots & Shattered Bell/Hall Debris
    this.hazardBatch.reset();
    for (let i = this.debrisChunks.length - 1; i >= 0; i--) {
      const c = this.debrisChunks[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.debrisChunks.splice(i, 1);
        continue;
      }
      c.vel.y -= 18.0 * dt;
      c.pos.addScaledVector(c.vel, dt);
      c.rot.addScaledVector(c.rotVel, dt);
      this.hazardBatch.pushTilted(c.pos.x, c.pos.y, c.pos.z, c.sz[0], c.sz[1], c.sz[2], c.rot.x, c.rot.y, c.rot.z, c.c0, c.c1, c.c2);
    }
    this.hazardBatch.mesh.visible = this.debrisChunks.length > 0;
    this.hazardBatch.commit();
  }

  private applyHeroPose(hero: BattleActor, r: TempleT2RouteSample, t: number, instant: boolean) {
    hero.body.scale.set(1, 1, 1);
    hero.off.set(0, 0, 0);
    hero.home.set(r.x, 0, r.z);
    hero.root.position.set(r.x, 0, r.z);

    let clipId = 't2_sprint';
    let blendDur = 0.05;
    if (r.mode === 'pushoff') {
      clipId = 't2_pushoff'; blendDur = 0.06;
      sampleCineTrack(hero, CHASE_PUSHOFF_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'slide') {
      clipId = 't2_slide'; blendDur = 0.04;
      sampleCineTrack(hero, CHASE_SLIDE_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'dart_stance') {
      clipId = 't2_dart'; blendDur = 0.05;
      const throwU = this.dartThrowTimer > 0 ? clamp01(1.0 - this.dartThrowTimer / 0.30) : clamp01(r.modeU);
      sampleCineTrack(hero, HERO_DART_STANCE_TRACK, throwU, this.heroWork);
    } else if (r.mode === 'cleave_bolt') {
      clipId = 't2_cleave'; blendDur = 0.05;
      sampleCineTrack(hero, HERO_CLEAVE_BOLT_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'clash_guard') {
      clipId = 't2_clash'; blendDur = 0.04;
      sampleCineTrack(hero, HERO_CLASH_GUARD_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'freeze_profile') {
      clipId = 't2_freeze'; blendDur = 0.07;
      sampleCineTrack(hero, HERO_FREEZE_PROFILE_TRACK, 0, this.heroWork);
    } else {
      sampleZeroSlipSprint(hero, r.dist, r.speed, { strideM: 1.72, duty: 0.34, curv: 0 }, this.heroWork);
    }

    if (this.actionSlashTimer > 0 && r.mode !== 'cleave_bolt') {
      overlayRunningSlash(this.heroWork, 1.0 - this.actionSlashTimer / 0.28);
    }
    if (this.hurtTimer > 0) {
      overlayRunningHurt(this.heroWork, 1.0 - this.hurtTimer / 0.28);
    }

    this.heroWork.bodyPos[1] += r.y;
    this.heroWork.yaw = r.yaw;
    applyBreathOverlay(this.heroWork, t, { amp: r.mode === 'freeze_profile' ? 0.95 : 0.65, sway: r.mode === 'freeze_profile' ? 0.14 : 0 });

    const exitStart = T2_SHIFT_DUR - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
    const rising = t >= T_LIFTOFF && t < T_FREEZE_START;
    this.heroCtrl.apply(hero, clipId, this.heroWork, t, {
      blendDur,
      exitWeight,
      instant,
      clothEnv: {
        wind: V3(1.6, rising ? -3.8 : -0.5, 3.2),
        updraft: rising ? 3.0 : 0.7,
        airborne: r.airborne,
        gustAmp: rising ? 2.2 : 1.1,
      },
    });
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

    const stagActive = this.bossStaggerTimer > 0 && br.mode !== 'leap_cleave' && br.mode !== 'kneel_rise';
    let clipId = 'shilei_channel';
    if (stagActive) {
      clipId = 'shilei_stagger';
      sampleCineTrack(ba, SHILEI_STAGGER_TRACK, clamp01(1.0 - this.bossStaggerTimer / 0.65), this.bossWork);
    } else if (br.mode === 'slam_summon') {
      clipId = 'shilei_slam';
      sampleCineTrack(ba, SHILEI_SLAM_AND_SUMMON_TRACK, clamp01(br.modeU), this.bossWork);
    } else if (br.mode === 'sprint') {
      clipId = 'shilei_sprint';
      sampleZeroSlipSprint(ba, br.dist, br.speed, { strideM: 1.85, duty: 0.36, curv: 0 }, this.bossWork);
    } else if (br.mode === 'leap_cleave') {
      clipId = 'shilei_leap';
      sampleCineTrack(ba, SHILEI_LEAP_CLEAVE_TRACK, clamp01(br.modeU), this.bossWork);
    } else if (br.mode === 'kneel_rise') {
      clipId = 'shilei_kneel_rise';
      sampleCineTrack(ba, SHILEI_KNEEL_TO_RISE_TRACK, clamp01(br.modeU), this.bossWork);
    } else {
      sampleCineTrack(ba, SHILEI_CHANNEL_TRACK, clamp01(br.modeU), this.bossWork);
    }

    this.bossWork.yaw = br.yaw;
    applyBreathOverlay(this.bossWork, t + 0.4, { amp: 0.80 });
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

    const riseDist = evalAltarRiseDist(t);
    this.applyContinuousVisibility(t, riseDist);

    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (this.actionSlashTimer > 0) this.actionSlashTimer = Math.max(0, this.actionSlashTimer - dt);
    if (this.dartThrowTimer > 0) this.dartThrowTimer = Math.max(0, this.dartThrowTimer - dt);
    if (this.bossStaggerTimer > 0) this.bossStaggerTimer = Math.max(0, this.bossStaggerTimer - dt);

    // Sync world-below altitude, 70..95m thundercloud band & 95m moonlit cloud sea!
    let punchAmt = 0, breakout = 0, skyMood = 0, stars = 0.15, fireGlow = 0.94, duskRim = 0.25, rushAmt = 0, stormRim = 0;
    let holdGlow = 0;
    let cloudMode: 'p1' | 'hold' | 'p2' = 'p1';
    let cloudY = Math.max(12.0, 70.0 - riseDist);

    if (t < T_SHOT3_START) {
      const u = clamp01((t - T_LIFTOFF) / (T_SHOT3_START - T_LIFTOFF));
      cloudY = Math.max(24.0, 70.0 - riseDist);
      skyMood = lerp(0.0, 0.18, u);
      fireGlow = 0.95;
      rushAmt = t >= T_LIFTOFF ? smooth(u) * 0.45 : 0;
      this.setMoodState(t >= 0.20 ? 'omen' : 'base');
    } else if (t < T_CLOUD_ENTER) {
      // High downward altitude view: keep punchAmt = 0 so ground hall/wheatfields/villages/river are 100% clear!
      const u = clamp01((t - T_SHOT3_START) / (T_CLOUD_ENTER - T_SHOT3_START));
      cloudY = 70.0 - riseDist; // drops from +54.5m to +11.3m overhead
      punchAmt = 0;
      skyMood = lerp(0.18, 0.45, u);
      fireGlow = 0.92;
      duskRim = 0.25;
      rushAmt = lerp(0.45, 0.68, u);
      stormRim = 0.20;
      this.setMoodState('omen');
    } else if (t < T_CLOUD_EXIT) {
      // Punching through 70..95m thundercloud layer! Visibility drops (~15m fog), sideways rain, internal flashes!
      const u = clamp01((t - T_CLOUD_ENTER) / (T_CLOUD_EXIT - T_CLOUD_ENTER));
      cloudY = 70.0 - riseDist; // passes from +11.3m through 0m down to -26.5m
      punchAmt = u < 0.22 ? lerp(0.15, 0.92, u / 0.22) : u < 0.80 ? 0.92 : lerp(0.92, 0.30, (u - 0.80) / 0.20);
      breakout = u > 0.78 ? smooth((u - 0.78) / 0.22) : 0;
      skyMood = u < 0.78 ? 1.0 : lerp(1.0, 1.85, (u - 0.78) / 0.22);
      stars = u > 0.82 ? smooth((u - 0.82) / 0.18) * 0.45 : 0.0;
      fireGlow = 0.12;
      duskRim = 0.20 + breakout * 0.55;
      rushAmt = 1.0;
      stormRim = 0.42;
      this.setMoodState(u < 0.84 ? 'cloud' : 'p2');
    } else {
      // Above 95m cloud top: calm moonlit night, billowing cloud sea spreading below platform rim!
      const decelU = clamp01((t - T_CLOUD_EXIT) / (T_FREEZE_START - T_CLOUD_EXIT));
      cloudMode = 'p2';
      // Cloud sea top is at world y=95m -> relative to altar, drops from -2.0m down to -6.8m (and settles to -4.2m for Phase 2)
      const settleU = t >= T_FREEZE_END ? smooth((t - T_FREEZE_END) / (T2_SHIFT_DUR - T_FREEZE_END)) : 0;
      cloudY = lerp(lerp(-2.0, -7.2, decelU), -4.2, settleU);
      skyMood = 2.0;
      stars = 0.72;
      fireGlow = 0.65;
      duskRim = 0.85;
      rushAmt = 0;
      stormRim = 0;
      holdGlow = t >= T_FREEZE_START && t < T_FREEZE_END ? 0.40 : 0.15;
      this.setMoodState('p2');
    }

    this.syncRiseVisuals({
      shiftT: t,
      riseDist,
      midYOverride: -riseDist,
      brakeOvershootY: 0,
      hallSplit: t >= T_HALL_SPLIT,
      perimeterTrace: t >= 0.62,
      fractureRimOn: t >= 1.56 && t < 3.20,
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

    const hr = evalHeroT2Route(t);
    this.lastHeroSample = hr;
    this.camHeroAnchor.set(hr.x, hr.y, hr.z);

    followShadow(hr.x, hr.z);
    lightFocus.set(hr.x, hr.y, hr.z);

    const hp = this.host.heroPos();
    hp.set(hr.x, 0, hr.z);
    const ha = this.host.heroActor();
    if (ha) {
      if (ha.act) { ha.act.cancel(); ha.act = null; }
      ha.body.scale.set(1, 1, 1);
      ha.off.set(0, 0, 0);
      ha.root.visible = true;
      ha.home.set(hr.x, 0, hr.z);
      ha.root.position.set(hr.x, 0, hr.z);
      ha.yaw = hr.yaw;
      ha.root.rotation.y = hr.yaw;
      this.applyHeroPose(ha, hr, t, this.frozenShiftT !== null);
    }

    const br = evalBossT2Route(t, this.chimesCleared, this.clashMashCount);
    const bp = this.host.bossPos();
    if (bp) bp.set(br.x, 0, br.z);
    const ba = this.host.bossActor();
    if (ba) {
      this.applyBossPose(ba, br, t, this.frozenShiftT !== null);
    }

    this.updateDynamicHazardsAndFx(t, dt);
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

    this.host.setHeroInv(35);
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
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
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
    // Smooth return on natural completion; instant cut only when skipped mid-cinematic!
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
      // Subtle liftoff seismic jolt at 2.00..2.45s
      if (ct >= T_LIFTOFF && ct < 2.45) {
        const lu = (ct - T_LIFTOFF) / 0.45;
        const lurch = -Math.sin(lu * Math.PI * 2.0) * (1 - lu) * 0.22;
        cam.base.y += lurch;
        cam.look.y += lurch * 0.6;
      }
      // Restrained stone micro-vibration during fast climb (2.4..12.2s)
      const vib = ct >= 2.40 && ct < 12.20 ? 0.022 : 0.0;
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
    let heroScreenPct = 0, heroHeadMinEdgePct = -1, heroInView = false, heroBossDist = 0;
    let footLWorld: [number, number, number] | null = null, footRWorld: [number, number, number] | null = null;
    if (ha) {
      ha.root.updateMatrixWorld(true);
      worldCamera.updateMatrixWorld(true);
      const b = ha.bones;
      const hb = b.hat ?? b.head;
      const pts: THREE.Vector3[] = [];
      let headNdcX = 0, headNdcY = -2;
      if (hb) {
        const p = new THREE.Vector3(); hb.getWorldPosition(p); p.y += b.hat ? 0.22 : 0.28;
        heroHeadTopY = +p.y.toFixed(3);
        pts.push(p);
        const hp = p.clone().project(worldCamera); headNdcX = hp.x; headNdcY = hp.y;
      }
      if (b.hips) { const p = new THREE.Vector3(); b.hips.getWorldPosition(p); heroHipY = +p.y.toFixed(3); }
      if (b.footL) { const p = new THREE.Vector3(); b.footL.getWorldPosition(p); footLWorld = [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]; pts.push(p); }
      if (b.footR) { const p = new THREE.Vector3(); b.footR.getWorldPosition(p); footRWorld = [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]; pts.push(p); }
      if (footLWorld && footRWorld) heroFootMinY = +Math.min(footLWorld[1], footRWorld[1]).toFixed(3);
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
      const hpW = new THREE.Vector3(), bpW = new THREE.Vector3();
      ha.body.getWorldPosition(hpW); ba.body.getWorldPosition(bpW);
      heroBossDist = +Math.hypot(hpW.x - bpW.x, hpW.z - bpW.z).toFixed(2);
    }
    const platformY = +evalAltarRiseDist(this.shiftT).toFixed(2);
    return {
      shiftActive: this.active,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      shiftTExact: this.shiftT,
      shiftDur: T2_SHIFT_DUR,
      platformY,
      cameraY: +(platformY + worldCamera.position.y).toFixed(2),
      cameraLocalY: +worldCamera.position.y.toFixed(2),
      activeZone: this.lastHeroSample.zone,
      branch: 'unified',
      chimesCleared: this.chimesCleared,
      pillarsCleared: this.boltCleaved ? 1 : 0,
      clashMashCount: this.clashMashCount,
      heroPos: [+this.lastHeroSample.x.toFixed(3), +this.lastHeroSample.y.toFixed(3), +this.lastHeroSample.z.toFixed(3)],
      heroSpeed: +this.lastHeroSample.speed.toFixed(2),
      heroDist: +this.lastHeroSample.dist.toFixed(2),
      heroHeadTopY,
      heroFootMinY,
      heroHipY,
      footLWorld,
      footRWorld,
      heroScreenPct,
      heroHeadMinEdgePct,
      heroInView,
      heroBossDist,
    };
  }

  dispose() {
    this.qte?.setBranchPrompt(null);
    this.boltTele?.dispose();
    this.boltTele = null;
    this.cineShot.stop();
    CINE_LENS.reset();
    this.chaseWorld?.dispose();
    this.chaseWorld = null;
    this.hazardBatch.dispose();
    this.dartBatch.dispose();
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
