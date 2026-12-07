// Ruined Temple T2 Setpiece Runner — High-Impact Vertical Rising Stone Altar ("石台拔起冲雷云 · 飞镖破钟 + 劈雷柱 + 轻功雷返")
// Fuses last night's breathtaking vertical-ascent visual impact (3-tier parallax plunging temple hall + 560m wildfire valley +
// pitch-black thundercloud punch-through + rushing rain/cloud streaks + cold electric-cyan storm rim + hard-cut movie lenses)
// with unified sequential multi-mechanic combat (NO fork choice — BOTH L×3 willow-dart chimes AND J×3 close-range thunder-steles
// PLUS J×3 Sekiro-style grounded parabolic wuxia leap Lightning Reversal!) and 100% GROUNDED Shi Lei (ZERO floating deity!).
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
import type { VolumetricCloudSystem } from '../look/volumetricClouds';
import {
  buildContinuousTempleChaseWorld,
  P2_TEMPLE_OFFSET_Y,
  P2_TEMPLE_OFFSET_Z,
  P2_TEMPLE_CLIFF_LAYOUT,
  LEFT_CHIME_POS,
  RIGHT_PILLAR_POS,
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

export const T2_SHIFT_DUR = 17.20;
const T_HALL_SPLIT = 1.50;
const T_ACT2_DARTS = 3.60;
const T_ACT3_PILLARS = 7.60;
const T_CLOUD_BREAK = 11.80;
const T_REVERSAL_START = 12.20;
const T_FREEZE_START = 14.70;
const T_FREEZE_END = 16.05;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const lerpAngle = (a: number, b: number, t: number) => a + wrapAngle(b - a) * clamp01(t);

// Grounded Martial Wuxia Lightning Reversal Pose (Sekiro-style: deep crouch -> soaring 1.95m sky-bolt catch -> mid-air lightning whip-slash -> crisp Phase-2 guard!)
const TEMPLE_REVERSAL_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.44, hipZ: 0.12, footLZ: 0.30, footRZ: -0.32, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.28, -0.24, 0], spine: [0.34, -0.18, 0], chest: [0.20, -0.14, 0], head: [-0.34, 0.18, 0],
          armR: [-0.55, 0.24, -0.34], foreR: [-0.46, 0, 0],
          armL: [-0.62, 0.30, 0.38], foreL: [-0.68, 0, 0],
        },
        bladeAim: [-0.52, -0.82, 0.22],
      },
    },
    {
      t: 0.35, // Soaring 1.95m mid-air sky-bolt catch — BOTH arms & katana thrust skyward into the lightning!
      pose: {
        bodyPos: [0, 0.0, 0],
        bodyRot: [-0.18, -0.34, -0.08],
        rot: {
          hips: [0, -0.24, 0], spine: [-0.24, -0.22, -0.05], chest: [-0.18, -0.16, -0.04], head: [-0.26, 0.18, 0],
          legL: [-0.88, 0, 0.16], shinL: [1.28, 0, 0], legR: [0.38, 0, -0.16], shinR: [0.76, 0, 0],
          armR: [-2.48, 0.20, -0.28], foreR: [-0.22, 0, 0],
          armL: [-1.72, 0.36, 0.34], foreL: [-0.36, 0, 0],
        },
        bladeAim: [1.36, 0.28, -0.20],
      },
    },
    {
      t: 0.62, // Explosive mid-air lightning-whip redirection slash blasting Shi Lei across the flagstones!
      pose: {
        bodyPos: [0, 0.0, 0],
        bodyRot: [0.22, 0.46, 0.12],
        rot: {
          hips: [0.12, 0.30, 0], spine: [0.26, 0.34, 0.06], chest: [0.16, 0.26, 0.05], head: [-0.20, -0.24, 0],
          legL: [-0.45, 0, 0.14], shinL: [0.68, 0, 0], legR: [-0.74, 0, -0.14], shinR: [1.05, 0, 0],
          armR: [-0.82, 0.58, -0.52], foreR: [-0.14, 0, 0],
          armL: [0.32, -0.28, 0.56], foreL: [-0.46, 0, 0],
        },
        bladeAim: [-0.28, 0.92, -0.84],
      },
    },
    {
      t: 1.0, // Crisp grounded wuxia standoff stance facing Shi Lei across the moonlit cloud-sea!
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.08, footLZ: 0.36, footRZ: -0.34, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.10, 0.34, 0], spine: [0.18, 0.24, 0.03], chest: [0.08, 0.18, 0.02], head: [-0.16, -0.30, 0],
          armL: [-0.84, 0.42, 0.30], foreL: [-0.62, 0, 0],
          armR: [-0.52, 0.22, -0.32], foreR: [-0.36, 0, 0],
        },
        bladeAim: [0.16, 0.38, -0.18],
      },
    },
  ],
};

// Beat 1 (K): Sharp low martial diagonal side-dash evading Shi Lei's roaring ground lightning bolt!
const HERO_DASH_EVADE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.10, footLZ: 0.32, footRZ: -0.30, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.22, -0.36, 0], spine: [0.30, -0.22, -0.12], chest: [0.16, -0.18, -0.08], head: [-0.26, 0.32, 0],
          armL: [-0.88, 0.38, 0.48], foreL: [-0.52, 0, 0],
          armR: [0.42, 0.30, -0.44], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.30, -1.55, 0.22],
      },
    },
    {
      t: 0.48,
      pose: {
        ground: { hipDrop: 0.44, hipZ: 0.22, footLZ: 0.46, footRZ: -0.42, toeR: 0.36, splayL: 0.20, splayR: -0.18 },
        rot: {
          hips: [0.28, -0.52, -0.16], spine: [0.42, -0.28, -0.20], chest: [0.24, -0.20, -0.14], head: [-0.32, 0.46, 0.12],
          armL: [-1.18, 0.48, 0.68], foreL: [-0.28, 0, 0],
          armR: [0.72, 0.36, -0.60], foreR: [-0.22, 0, 0],
        },
        bladeAim: [-0.28, -1.72, 0.34],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.10, footLZ: 0.36, footRZ: -0.32, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.14, -0.18, 0], spine: [0.22, -0.12, 0], chest: [0.12, -0.10, 0], head: [-0.18, 0.18, 0],
          armL: [-0.94, 0.34, 0.36], foreL: [-0.46, 0, 0],
          armR: [0.28, 0.24, -0.38], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.22, -1.35, 0.18],
      },
    },
  ],
};

// Act 3 (J×3): Aggressive dashing cross-cleaves splitting the 3 giant East stone Thunder-Steles inside pitch-black storm clouds!
const HERO_STELE_CLEAVE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // Deep coiled draw-back hoisting katana high over right shoulder
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.10, footLZ: 0.38, footRZ: -0.36, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.16, -0.54, 0], spine: [0.24, -0.34, -0.06], chest: [0.14, -0.26, -0.06], head: [-0.20, 0.48, 0],
          armR: [-2.28, -0.25, -0.38], foreR: [-0.42, 0, 0],
          armL: [-1.15, 0.35, 0.32], foreL: [-0.52, 0, 0],
        },
        bladeAim: [1.18, -0.42, -0.18],
      },
    },
    {
      t: 0.46, // Explosive lunging diagonal cross-cleave slicing straight through the rune stele!
      pose: {
        ground: { hipDrop: 0.42, hipZ: 0.24, footLZ: 0.46, footRZ: -0.44, toeR: 0.36, splayL: 0.20, splayR: -0.18 },
        rot: {
          hips: [0.20, 0.52, 0.08], spine: [0.30, 0.44, 0.08], chest: [0.18, 0.36, 0.06], head: [-0.22, -0.38, 0],
          armR: [-0.62, 0.72, -0.46], foreR: [-0.14, 0, 0],
          armL: [0.52, -0.32, 0.56], foreL: [-0.36, 0, 0],
        },
        bladeAim: [-0.24, 1.05, -0.82],
      },
    },
    {
      t: 1.0, // Crisp follow-through pivoting toward the next Thunder-Stele
      pose: {
        ground: { hipDrop: 0.32, hipZ: 0.14, footLZ: 0.40, footRZ: -0.36, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.14, 0.24, 0], spine: [0.22, 0.18, 0.04], chest: [0.12, 0.14, 0.04], head: [-0.16, -0.18, 0],
          armR: [-1.42, 0.18, -0.38], foreR: [-0.34, 0, 0],
          armL: [-0.74, 0.26, 0.42], foreL: [-0.48, 0, 0],
        },
        bladeAim: [0.68, 0.18, -0.36],
      },
    },
  ],
};

const HERO_DART_STANCE_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.32, hipZ: 0.08, footLZ: 0.38, footRZ: -0.34, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.14, -0.52, 0], spine: [0.22, -0.28, 0], chest: [0.12, -0.22, 0], head: [-0.18, 0.44, 0],
          armL: [-1.38, 0.54, 0.46], foreL: [-0.44, 0, 0],
          armR: [0.52, 0.34, -0.44], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.36, -1.58, 0.20],
      },
    },
    {
      t: 0.46, // Crisp wuxia dart-whip follow-through leaning hard forward with outstretched knife-hand!
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.18, footLZ: 0.44, footRZ: -0.38, toeR: 0.34, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.18, 0.38, 0], spine: [0.28, 0.36, 0.06], chest: [0.16, 0.28, 0.06], head: [-0.20, -0.32, 0],
          armL: [-1.72, -0.32, 0.14], foreL: [-0.08, 0, 0],
          armR: [0.68, 0.32, -0.52], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-0.48, -1.42, 0.26],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.08, footLZ: 0.36, footRZ: -0.32, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.12, -0.42, 0], spine: [0.18, -0.22, 0], chest: [0.10, -0.18, 0], head: [-0.14, 0.36, 0],
          armL: [-1.22, 0.46, 0.38], foreL: [-0.48, 0, 0],
          armR: [0.42, 0.30, -0.38], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.34, -1.52, 0.18],
      },
    },
  ],
};

// Grounded Shi Lei recoiling & skidding backward as Liu Bai's Lightning Reversal slams into him!
const SHILEI_STAGGER_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [-0.14, -0.24, 0], spine: [-0.28, -0.18, -0.06], chest: [-0.22, -0.14, -0.04], head: [0.26, 0.16, 0],
          legL: [-0.34, 0, 0.16], shinL: [0.44, 0, 0], legR: [0.24, 0, -0.16], shinR: [0.30, 0, 0],
          armR: [-2.35, -0.22, -0.48], foreR: [-0.34, 0, 0],
          armL: [-1.15, -0.18, 0.52], foreL: [-0.38, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [0.08, 0.12, 0], spine: [0.24, 0.08, 0], chest: [0.14, 0.06, 0], head: [-0.18, -0.06, 0],
          legL: [-0.26, 0, 0.14], shinL: [0.36, 0, 0], legR: [0.22, 0, -0.14], shinR: [0.28, 0, 0],
          armR: [-1.10, 0.18, -0.28], foreR: [-0.46, 0, 0],
          armL: [-0.52, 0.24, 0.36], foreL: [-0.58, 0, 0],
        },
      },
    },
  ],
};

const SHILEI_CHANNEL_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [0.04, -0.14, 0], spine: [0.06, -0.10, 0], chest: [0.04, -0.06, 0], head: [-0.08, 0.08, 0],
          legL: [-0.18, 0, 0.12], shinL: [0.22, 0, 0], legR: [0.18, 0, -0.12], shinR: [0.18, 0, 0],
          armR: [-2.12, 0.14, -0.24], foreR: [-0.28, 0, 0],
          armL: [-0.62, 0.24, 0.34], foreL: [-0.52, 0, 0],
        },
      },
    },
    {
      t: 0.5,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [0.08, 0.16, 0], spine: [0.12, 0.14, 0], chest: [0.08, 0.10, 0], head: [-0.12, -0.08, 0],
          legL: [-0.20, 0, 0.12], shinL: [0.24, 0, 0], legR: [0.20, 0, -0.12], shinR: [0.20, 0, 0],
          armR: [-1.45, -0.18, -0.32], foreR: [-0.22, 0, 0],
          armL: [-0.95, 0.18, 0.40], foreL: [-0.40, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [0.04, -0.14, 0], spine: [0.06, -0.10, 0], chest: [0.04, -0.06, 0], head: [-0.08, 0.08, 0],
          legL: [-0.18, 0, 0.12], shinL: [0.22, 0, 0], legR: [0.18, 0, -0.12], shinR: [0.18, 0, 0],
          armR: [-2.12, 0.14, -0.24], foreR: [-0.28, 0, 0],
          armL: [-0.62, 0.24, 0.34], foreL: [-0.52, 0, 0],
        },
      },
    },
  ],
};

const SHILEI_STANDOFF_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [0.04, -0.16, 0], spine: [0.12, -0.10, 0], chest: [0.08, -0.06, 0], head: [-0.10, 0.10, 0],
          legL: [-0.16, 0, 0.10], shinL: [0.20, 0, 0], legR: [0.18, 0, -0.10], shinR: [0.14, 0, 0],
          armR: [-1.85, 0.10, -0.22], foreR: [-0.32, 0, 0],
          armL: [-0.38, 0.22, 0.32], foreL: [-0.58, 0, 0],
        },
      },
    },
  ],
};

export interface TempleT2RouteSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  dist: number;
  airborne: boolean;
  zone: 1 | 2 | 3 | 4;
  mode: 'pushoff' | 'dash_evade' | 'sprint' | 'dart_stance' | 'stele_cleave' | 'reversal' | 'standoff';
  modeU: number;
}

/** Monotonic vertical ascent curve (0m -> 225m): slow seismic liftoff -> rapid wildfire climb -> pitch-black cloud punch -> hard cloud-top brake! */
function evalAltarRiseDist(t: number): number {
  if (t <= 1.80) return 0;
  if (t <= 3.60) {
    // Heavy seismic liftoff (0 -> 26m)
    const u = (t - 1.80) / 1.80;
    return 26.0 * (u * u);
  }
  if (t <= 7.60) {
    // High-velocity wildfire ascent during L×3 Willow-Leaf Darts (26 -> 114m)
    const u = (t - 3.60) / 4.00;
    return lerp(26.0, 114.0, u);
  }
  if (t <= 11.80) {
    // Pitch-black thundercloud punch-through during J×3 Pillar Slashes (114 -> 214m)
    const u = (t - 7.60) / 4.20;
    return lerp(114.0, 214.0, u);
  }
  if (t <= 12.60) {
    // Dramatic hard-brake cloud-top overshoot & settle (214 -> 225m!)
    const u = smooth((t - 11.80) / 0.80);
    return lerp(214.0, 225.0, u);
  }
  return 225.0;
}

/** Unified non-fork grounded martial route ON the vertically rocketing stone altar (y = 0 except the single 1.45m Sekiro-style leap!). */
function evalHeroT2Route(t: number): TempleT2RouteSample {
  const [hxEnd, hzEnd] = P2_TEMPLE_CLIFF_LAYOUT.heroStand; // [-2.6, 0.6]
  const [bxEnd, bzEnd] = P2_TEMPLE_CLIFF_LAYOUT.bossStand; // [+2.6, -1.0]
  const faceBossYaw = Math.atan2(bxEnd - hxEnd, bzEnd - hzEnd);

  // Act 1 (0.00..3.60s): Grounded stance -> Beat 1 sharp side-dash dodging Shi Lei's roaring ground lightning bolt as the altar rips into the sky!
  if (t < 2.25) {
    return { x: -1.8, y: 0.0, z: 3.0, yaw: Math.PI + 0.14, speed: 0, dist: 0, airborne: false, zone: 1, mode: 'pushoff', modeU: clamp01(t / 2.25) };
  }
  if (t < T_ACT2_DARTS) {
    const u = clamp01((t - 2.25) / (T_ACT2_DARTS - 2.25));
    const dash = Math.sin(u * Math.PI);
    return {
      x: lerp(-1.8, -3.7, dash),
      y: 0.0,
      z: lerp(3.0, 2.0, u),
      yaw: Math.PI - dash * 0.42,
      speed: dash > 0.1 ? 8.4 : 0,
      dist: u * 4.2,
      airborne: false,
      zone: 1,
      mode: 'dash_evade',
      modeU: u,
    };
  }

  // Act 2 (3.60..7.60s): MECHANIC #1 — Move to West firing flank & unleash L×3 Willow-Leaf Darts shattering 3 hanging Bianzhong chimes!
  if (t < T_ACT3_PILLARS) {
    if (t < 4.35) {
      const u = smooth((t - T_ACT2_DARTS) / 0.75);
      const x = lerp(-1.8, -2.0, u);
      const z = lerp(2.0, 0.8, u);
      return { x, y: 0.0, z, yaw: Math.atan2(-7.8 - x, -1.2 - z), speed: 5.2, dist: 4.2 + u * 2.2, airborne: false, zone: 2, mode: 'sprint', modeU: u };
    }
    const u = clamp01((t - 4.35) / (T_ACT3_PILLARS - 4.35));
    const z = lerp(0.8, -2.6, smooth(u));
    const x = -2.0 - Math.sin(u * Math.PI) * 0.45;
    const aimYaw = Math.atan2(-7.8 - x, -1.8 - z);
    return { x, y: 0.0, z, yaw: aimYaw, speed: 1.6, dist: 6.4 + u * 3.6, airborne: false, zone: 2, mode: 'dart_stance', modeU: u };
  }

  // Act 3 (7.60..11.80s): MECHANIC #2 (INSIDE PITCH-BLACK CLOUDS!) — Sprint across altar to East flank & J×3 close-range dash-slashes splitting 3 stone Thunder-Steles!
  if (t < T_CLOUD_BREAK) {
    if (t < 8.45) {
      const u = smooth((t - T_ACT3_PILLARS) / 0.85);
      const x = lerp(-2.0, 4.9, u);
      const z = lerp(-2.6, 1.4, u);
      return { x, y: 0.0, z, yaw: Math.atan2(4.9 - (-2.0), 1.4 - (-2.6)), speed: 9.2, dist: 10.0 + u * 8.0, airborne: false, zone: 3, mode: 'sprint', modeU: u };
    }
    const u = clamp01((t - 8.45) / (T_CLOUD_BREAK - 8.45));
    const x = 4.9 + Math.sin(u * Math.PI * 3) * 0.65;
    const z = lerp(1.4, -5.0, smooth(u));
    const facePillarYaw = Math.atan2(7.5 - x, -0.6);
    return { x, y: 0.0, z, yaw: lerpAngle(Math.PI, facePillarYaw, 0.72), speed: 6.8, dist: 18.0 + u * 7.2, airborne: false, zone: 3, mode: 'stele_cleave', modeU: u };
  }

  // Act 4A (11.80..12.20s): Hard cloud-top brake sprint back to center-west showdown mark (-2.6, 0, +0.6)!
  if (t < T_REVERSAL_START) {
    const u = smooth((t - T_CLOUD_BREAK) / (T_REVERSAL_START - T_CLOUD_BREAK));
    const x = lerp(4.9, hxEnd, u);
    const z = lerp(-5.0, hzEnd, u);
    return {
      x, y: 0.0, z,
      yaw: u < 0.65 ? Math.atan2(hxEnd - 4.9, hzEnd - (-5.0)) : lerpAngle(Math.atan2(hxEnd - 4.9, hzEnd - (-5.0)), faceBossYaw, (u - 0.65) / 0.35),
      speed: 8.6, dist: 25.2 + u * 5.2, airborne: false, zone: 4, mode: 'sprint', modeU: u,
    };
  }

  // Act 4B (12.20..14.70s): MECHANIC #3 — Grounded Wuxia Leap Lightning Reversal (Sekiro-style 1.95m parabolic leap apex right over 12.60..13.90s, landing crisply on boots!)
  if (t < T_FREEZE_START) {
    const ru = clamp01((t - T_REVERSAL_START) / (T_FREEZE_START - T_REVERSAL_START));
    let leapY = 0;
    let airborne = false;
    if (ru >= 0.05 && ru <= 0.78) {
      const lu = (ru - 0.05) / 0.73;
      leapY = Math.sin(lu * Math.PI) * 1.95;
      airborne = lu > 0.05 && lu < 0.95;
    }
    return { x: hxEnd, y: leapY, z: hzEnd, yaw: faceBossYaw, speed: 0, dist: 30.4, airborne, zone: 4, mode: 'reversal', modeU: ru };
  }

  // Act 4C (14.70..17.20s): Iconic Ultra-Low Moonlit Cloud-Sea Hero Standoff -> Phase-2!
  return { x: hxEnd, y: 0.0, z: hzEnd, yaw: faceBossYaw, speed: 0, dist: 27.8, airborne: false, zone: 4, mode: 'standoff', modeU: clamp01((t - T_FREEZE_START) / (T2_SHIFT_DUR - T_FREEZE_START)) };
}

/** 100% GROUNDED Shi Lei Boss Route (y === 0.0 on EVERY SINGLE FRAME — ZERO floating deity!) */
function evalBossT2Route(t: number, reversalCount: number): { x: number; y: number; z: number; yaw: number; standoff: boolean } {
  const [hxEnd, hzEnd] = P2_TEMPLE_CLIFF_LAYOUT.heroStand;
  const [bxEnd, bzEnd] = P2_TEMPLE_CLIFF_LAYOUT.bossStand;
  const faceHeroEnd = Math.atan2(hxEnd - bxEnd, hzEnd - bzEnd);

  if (t < T_ACT2_DARTS) {
    // Stands planted solidly before the burning main hall calling down the sky-bolt that rips the stone altar out of the mountain!
    const u = smooth(clamp01((t - 1.50) / 1.50));
    return { x: lerp(0.8, 0.2, u), y: 0.0, z: lerp(-8.2, -6.6, u), yaw: 0.0, standoff: false };
  }
  if (t < T_ACT3_PILLARS) {
    // Grounded on North altar flagstones channeling storm arcs while Liu Bai shatters West Bianzhong chimes!
    const u = smooth(clamp01((t - T_ACT2_DARTS) / 1.0));
    return { x: lerp(0.2, -1.2, u), y: 0.0, z: -6.4, yaw: -0.22, standoff: false };
  }
  if (t < T_CLOUD_BREAK) {
    // Shifts solidly across North flagstones facing East as Liu Bai cleaves the 3 Stone Thunder-Steles inside the storm clouds!
    const u = smooth(clamp01((t - T_ACT3_PILLARS) / 1.0));
    return { x: lerp(-1.2, 1.4, u), y: 0.0, z: -6.2, yaw: 0.38, standoff: false };
  }
  if (t < T_REVERSAL_START) {
    const u = smooth((t - T_CLOUD_BREAK) / (T_REVERSAL_START - T_CLOUD_BREAK));
    const x = lerp(1.4, 1.2, u);
    const z = lerp(-6.2, -2.8, u);
    return { x, y: 0.0, z, yaw: Math.atan2(hxEnd - x, hzEnd - z), standoff: false };
  }
  if (t < T_FREEZE_START) {
    // 100% GROUNDED! Blasted & skidded backward across the flagstones to bossStand (+2.6, 0, -1.0) as Reversal lands!
    const u = clamp01((t - T_REVERSAL_START) / (T_FREEZE_START - T_REVERSAL_START));
    const blast = Math.max(reversalCount / 3, smooth(Math.max(0, (u - 0.62) / 0.38)));
    return {
      x: lerp(1.2, bxEnd, blast),
      y: 0.0,
      z: lerp(-2.8, bzEnd, blast),
      yaw: faceHeroEnd,
      standoff: false,
    };
  }
  return { x: bxEnd, y: 0.0, z: bzEnd, yaw: faceHeroEnd, standoff: true };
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
  private cineShot = new CineShotPlayer();
  private heroCtrl = new CineActorController();
  private bossCtrl = new CineActorController();
  private heroWork: CinePose = createZeroPose();
  private bossWork: CinePose = createZeroPose();

  active = false;
  shifted = false;
  shiftT = 0;
  pendingCameraCut = false;
  private frozenShiftT: number | null = null;

  // Kept for API compatibility (unified flow runs BOTH mechanics sequentially!)
  forcedBranch: TempleBranchChoice | null = null;
  chosenBranch: TempleBranchChoice = 'left';
  private slowCamK = 0;
  private chimesCleared = 0;
  private pillarsCleared = 0;
  private reversalMashCount = 0;
  private hurtTimer = 0;
  private actionSlashTimer = 0;
  private dartThrowTimer = 0;
  private bossStaggerTimer = 0;
  private brakeOvershootY = 0;
  private tetherAcc = 0;
  private cloudFlashAcc = 0;
  private fxMask = 0;
  private activeDarts: Array<{ from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number }> = [];
  private debrisChunks: Array<{ pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Vector3; rotVel: THREE.Vector3; sz: [number, number, number]; c0: number; c1: number; c2: number; life: number }> = [];
  private lastHeroSample: TempleT2RouteSample = evalHeroT2Route(0);
  private camHeroAnchor = new THREE.Vector3(-1.8, 0, 3.0);

  private baseSceneryRoots: Array<{ obj: THREE.Object3D; vis: boolean }> = [];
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
    for (const child of host.root.children) {
      if (child.name === 'templeSetpiece') continue;
      this.baseSceneryRoots.push({ obj: child, vis: child.visible });
    }
    this.p1ArenaSolids = host.solids.list.slice();

    this.hazardBatch = new DriftingBrickBatch(36, 'templeT2Hazards');
    this.hazardBatch.mesh.visible = false;
    this.dartBatch = new VoxelBoxBatch(48, {
      name: 'templeT2WillowDarts',
      emissive: true,
      shade: false,
      toneMapped: false,
    });
    this.dartBatch.mesh.visible = false;
    this.group.add(this.hazardBatch.mesh, this.dartBatch.mesh);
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

  private applyContinuousVisibility(t: number) {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    // Keep original burning temple courtyard + 3-tier parallax plunging hall/fire-sea throughout the ENTIRE vertical ascent (0..12.15s)!
    // At Cloud Breakout (t >= 12.15s), unveil the permanent brand-new T-shaped "云海断崖雷坛" right under both warriors' boots!
    const brokenOut = t >= T_REVERSAL_START - 0.15;
    for (const rec of this.baseSceneryRoots) rec.obj.visible = !brokenOut && rec.vis;
    this.hideP1TempleExtras(brokenOut);

    cw.root.visible = t >= T_ACT2_DARTS - 0.15;
    cw.root.position.set(0, -P2_TEMPLE_OFFSET_Y, -P2_TEMPLE_OFFSET_Z);
    cw.zone1Ascent.visible = false;
    cw.zone2Branches.visible = false;
    cw.zone3CloudSteps.visible = false;
    // Show ONLY the hanging chimes (Act 2) & stone Thunder-Steles (Act 3) while rising on the old courtyard, then reveal full Zone 4 Clifftop Altar on breakout!
    cw.zone4CliffAltar.visible = true;
    for (const ch of cw.zone4CliffAltar.children) {
      if (ch === cw.forkChevrons) {
        ch.visible = false;
      } else if (cw.leftChimes.includes(ch as THREE.Group)) {
        const idx = cw.leftChimes.indexOf(ch as THREE.Group);
        ch.visible = t >= T_ACT2_DARTS - 0.10 && t < T_ACT3_PILLARS + 0.15 && this.chimesCleared <= idx;
      } else if (cw.rightPillars.includes(ch as THREE.Group)) {
        const idx = cw.rightPillars.indexOf(ch as THREE.Group);
        ch.visible = t >= T_ACT3_PILLARS - 0.10 && t < T_CLOUD_BREAK + 0.15 && this.pillarsCleared <= idx;
      } else {
        // The Clifftop Altar deck & perimeter architecture appear cleanly on Cloud Breakout!
        ch.visible = brokenOut;
      }
    }
    cw.altarLight.intensity = brokenOut ? 3.8 : 0;
  }

  lockPermanentPhase2Arena() {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    for (const rec of this.baseSceneryRoots) rec.obj.visible = false;
    this.hideP1TempleExtras(true);
    this.hazardBatch.mesh.visible = false;
    this.dartBatch.mesh.visible = false;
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
    cw.zone4CliffAltar.visible = true;
    for (const ch of cw.zone4CliffAltar.children) {
      if (ch === cw.forkChevrons || cw.leftChimes.includes(ch as THREE.Group) || cw.rightPillars.includes(ch as THREE.Group)) {
        ch.visible = false;
      } else {
        ch.visible = true;
      }
    }
    cw.altarLight.intensity = 3.8;

    this.syncRiseVisuals({
      shiftT: T2_SHIFT_DUR,
      riseDist: 225.0,
      midYOverride: -44.0,
      brakeOvershootY: 0,
      hallSplit: true,
      perimeterTrace: false,
      fractureRimOn: false,
      stokeCrater: true,
      punchAmt: 0,
      breakout: 0,
      skyMood: 2.0,
      stars: 0.72,
      fireGlow: 0.92,
      duskRim: 0.96,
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
    if (this.chaseWorld) {
      this.chaseWorld.root.visible = false;
      this.chaseWorld.root.position.set(0, 0, 0);
    }
    this.volClouds.worldOffset.set(0, 0, 0);
    for (const s of this.p2ArenaSolids) s.on = false;
    for (const s of this.p1ArenaSolids) s.on = true;
    for (const rec of this.baseSceneryRoots) rec.obj.visible = rec.vis;
    this.host.grid.set(this.host.sp.box, FLOOR);
    this.host.refreshNav();
  }

  /** High-Impact Hard-Cut Movie Camera Grammar matching last night's iconic vertical-ascent angles + sharp slow-mo FOV compression! */
  private evalChaseCamFrame(t: number): { base: [number, number, number]; look: [number, number, number]; fov: number } {
    const h = this.camHeroAnchor;
    const sk = this.slowCamK;

    // Shot 1 (0.00..1.50s): Last night's iconic right-rear over-shoulder low angle framing Hero + Shi Lei + burning double-eave main hall!
    if (t < T_HALL_SPLIT) {
      const u = smooth(t / T_HALL_SPLIT);
      return {
        base: [lerp(0.6, 0.2, u), lerp(1.48, 1.32, u), lerp(5.8, 5.1, u)],
        look: [lerp(-0.2, 0.3, u), lerp(1.75, 2.35, u), lerp(-5.0, -9.2, u)],
        fov: lerp(42, 38, u),
      };
    }

    // Shot 2 (1.50..2.25s): Dramatic SE corner low wide framing ENTIRE double-eave hall splitting apart under lightning & altar ripping upward!
    if (t < 2.25) {
      const u = smooth((t - T_HALL_SPLIT) / 0.75);
      return {
        base: [lerp(10.2, 8.8, u), lerp(2.05, 2.35, u), lerp(9.2, 7.8, u)],
        look: [-0.4, lerp(3.4, 2.8, u), -9.6],
        fov: lerp(50, 46, u),
      };
    }

    // Shot 3 (2.25..3.60s): Ultra-low hero front-3/4 close-up as temple & fire-sea plunge below + slow-mo FOV punch on Beat 1 lightning dash!
    if (t < T_ACT2_DARTS) {
      const u = smooth((t - 2.25) / (T_ACT2_DARTS - 2.25));
      const dashPulse = t >= 2.25 && t <= 3.30 ? Math.sin(clamp01((t - 2.25) / 1.05) * Math.PI) : 0;
      const zK = Math.max(sk, dashPulse * 0.85);
      return {
        base: [h.x + lerp(2.6, 1.8, u), lerp(1.75, 1.25, u) - zK * 0.20, h.z + lerp(4.8, 5.2, u) - zK * 0.85],
        look: [h.x - 0.5, lerp(1.25, 1.75, u), h.z - 2.5],
        fov: 46 - zK * 11,
      };
    }

    // Shot 4 (3.60..7.60s): MECHANIC #1 — Dramatic opening valley-plunge shot looking OVER the NW rim down at the shrinking 560m burning wheatfield fire-sea, then whipping into low over-shoulder L×3 sniper shot!
    if (t < T_ACT3_PILLARS) {
      const u = smooth((t - T_ACT2_DARTS) / (T_ACT3_PILLARS - T_ACT2_DARTS));
      const glanceDip = t < T_ACT2_DARTS + 0.85 ? Math.sin(clamp01((t - T_ACT2_DARTS) / 0.85) * Math.PI) : 0;
      const dartPulse = t >= 4.25 && t <= 7.20 ? Math.sin(clamp01((t - 4.25) / 2.95) * Math.PI) : 0;
      const zK = Math.max(sk, dartPulse * 0.84);
      return {
        base: [lerp(2.4, 1.45, u) + glanceDip * 1.4 - zK * 0.45, lerp(2.25, 1.12, u) + glanceDip * 1.55 - zK * 0.14, lerp(4.8, 0.8, u) + glanceDip * 1.6 - zK * 0.40],
        look: [lerp(-6.0, -7.8, u) + glanceDip * 1.2, lerp(1.75, 2.30, u) - glanceDip * 4.8, lerp(0.5, -2.8, u) - glanceDip * 11.5],
        fov: 49 - zK * 12 + glanceDip * 6,
      };
    }

    // Shot 5 (7.60..11.80s): MECHANIC #2 (INSIDE PITCH-BLACK CLOUDS!) — Ultra-low kinetic East-tracking close-up with storm-rim glow & rushing rain/cloud wisps during J×3 pillar cleave!
    if (t < T_CLOUD_BREAK) {
      const u = smooth((t - T_ACT3_PILLARS) / (T_CLOUD_BREAK - T_ACT3_PILLARS));
      const slashPulse = t >= 8.40 && t <= 11.40 ? Math.sin(clamp01((t - 8.40) / 3.00) * Math.PI) : 0;
      const zK = Math.max(sk, slashPulse * 0.85);
      return {
        base: [lerp(-0.6, 1.15, u) + zK * 0.40, lerp(1.38, 1.04, u) - zK * 0.14, lerp(4.4, -1.6, u)],
        look: [lerp(5.8, 7.2, u), lerp(1.45, 2.05, u), lerp(0.6, -3.4, u)],
        fov: 48 - zK * 13,
      };
    }

    // Shot 6 (11.80..14.70s): Cloud Breakout + Ultra-Low Diagonal Hero Shot framing BOTH leaping Liu Bai (left-third, tracking her 1.95m soaring apex!) & skidding grounded Shi Lei (right-third) against starry moonlit cloud sea!
    if (t < T_FREEZE_START) {
      const u = smooth((t - T_CLOUD_BREAK) / (T_FREEZE_START - T_CLOUD_BREAK));
      const revPulse = t >= T_REVERSAL_START && t <= 14.35 ? Math.sin(clamp01((t - T_REVERSAL_START) / 2.15) * Math.PI) : 0;
      const zK = Math.max(sk, revPulse * 0.86);
      return {
        base: [lerp(0.8, -0.45, u) - zK * 0.35, lerp(1.35, 0.96, u) - zK * 0.06, lerp(8.6, 8.2, u) - zK * 0.95],
        look: [lerp(0.1, -0.25, u), lerp(1.55, 2.25, zK) + h.y * 0.42, lerp(-2.2, -1.5, u)],
        fov: lerp(49, 46, u) - zK * 6,
      };
    }

    // Shot 7 (14.70..16.05s): Iconic Ultra-Low Upward Moonlit Cloud-Sea Hero Hold (matching last night's Shot 8 dramatic silhouette!)
    const fu = clamp01((t - T_FREEZE_START) / (T_FREEZE_END - T_FREEZE_START));
    return {
      base: [lerp(-0.65, -0.25, fu), lerp(0.98, 1.08, fu), lerp(8.4, 7.8, fu)],
      look: [0.0, 2.15, -2.6],
      fov: lerp(44, 41.5, fu),
    };
  }

  private startCineShot() {
    const H = () => this.camHeroAnchor;
    const focusHeroBox = () => {
      const h = H();
      return { min: [h.x - 1.8, h.y - 0.3, h.z - 2.0] as const, max: [h.x + 1.8, h.y + 2.7, h.z + 2.0] as const, margin: 0.12 };
    };
    const focusAltarBox = () => ({
      min: [-4.4, -0.3, -3.6] as const,
      max: [ 4.4,  3.2,  2.4] as const,
      margin: 0.14,
    });
    const cb = () => this.evalChaseCamFrame(this.shiftT).base;
    const cl = () => this.evalChaseCamFrame(this.shiftT).look;

    // Hard-cut high-impact movie shot list (shallow DoF, speed blur during ascent, crisp anamorphic flares!)
    const knots: CineShotKnot[] = [
      { t: 0.00, cut: true, base: cb, look: cl, fov: 42, lens: { focusBox: focusHeroBox, aperture: 0.52, bgScale: 0.44, exposure: 0.96, halation: 0.38, grain: 0.16, vignette: 0.22, speedBlur: 0, letterbox: 0.4 } },
      { t: 0.35, base: cb, look: cl, fov: 40, lens: { focusBox: focusHeroBox, aperture: 0.56, bgScale: 0.48, exposure: 0.94, halation: 0.44, grain: 0.16, vignette: 0.24, speedBlur: 0.06, letterbox: 1.0 } },
      { t: T_HALL_SPLIT, cut: true, base: cb, look: cl, fov: 50, lens: { focusBox: focusAltarBox, aperture: 0.42, bgScale: 0.38, exposure: 0.96, halation: 0.48, grain: 0.18, vignette: 0.22, speedBlur: 0.12, letterbox: 1.0 } },
      { t: 2.25, cut: true, base: cb, look: cl, fov: 46, lens: { focusBox: focusHeroBox, aperture: 0.58, bgScale: 0.52, exposure: 0.94, halation: 0.46, grain: 0.18, vignette: 0.24, speedBlur: 0.20, letterbox: 1.0 } },
      { t: T_ACT2_DARTS, cut: true, base: cb, look: cl, fov: 48, lens: { focusBox: focusHeroBox, aperture: 0.56, bgScale: 0.50, exposure: 0.92, halation: 0.46, grain: 0.18, vignette: 0.24, speedBlur: 0.26, letterbox: 1.0 } },
      { t: T_ACT3_PILLARS, cut: true, base: cb, look: cl, fov: 48, lens: { focusBox: focusHeroBox, aperture: 0.58, bgScale: 0.52, exposure: 0.86, halation: 0.50, grain: 0.20, vignette: 0.28, speedBlur: 0.34, letterbox: 1.0 } },
      { t: T_CLOUD_BREAK, cut: true, base: cb, look: cl, fov: 46, lens: { focusBox: focusAltarBox, aperture: 0.44, bgScale: 0.34, exposure: 0.96, halation: 0.42, grain: 0.15, vignette: 0.22, speedBlur: 0.10, letterbox: 1.0 } },
      { t: T_FREEZE_START, cut: true, base: cb, look: cl, fov: 44, hold: true, lens: { focusBox: focusAltarBox, aperture: 0.30, bgScale: 0.18, exposure: 1.00, halation: 0.28, grain: 0.13, vignette: 0.18, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_FREEZE_END, base: cb, look: cl, fov: 42, hold: true, lens: { focusBox: focusAltarBox, aperture: 0.26, bgScale: 0.16, exposure: 1.00, halation: 0.26, grain: 0.12, vignette: 0.16, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T2_SHIFT_DUR, base: 'normal', look: 'normal', fov: 'normal', hold: true, lens: { aperture: 0, bgScale: 0, exposure: 1.0, halation: 0, grain: 0, vignette: 0, speedBlur: 0, letterbox: 0 } },
    ];

    const impulses: CineShotImpulse[] = [
      { kind: 'shockwave', at: 1.52, dur: 0.56, x: 0.50, y: 0.44, r0: 0.04, r1: 1.22, width: 0.10, amp: 0.062 },
      { kind: 'flare',     at: 1.52, dur: 0.44, anamorphic: 0.84, anamorphicY: 0.44, halationBoost: 0.36, chroma: 0.24 },
      { kind: 'shockwave', at: 12.05, dur: 0.50, x: 0.50, y: 0.46, r0: 0.04, r1: 1.15, width: 0.09, amp: 0.052 },
      { kind: 'shockwave', at: 13.55, dur: 0.58, x: 0.50, y: 0.48, r0: 0.04, r1: 1.22, width: 0.09, amp: 0.060 },
      { kind: 'flare',     at: 13.55, dur: 0.48, anamorphic: 0.86, anamorphicY: 0.48, halationBoost: 0.36, chroma: 0.26 },
    ];
    this.cineShot.start(knots, { impulses, skipAfter: 0.45, driveLens: true, holdUi: true });
  }

  start(qteMode: SetpieceQteMode) {
    if (this.shifted || this.active) return;
    this.active = true;
    this.shiftT = 0;
    this.frozenShiftT = null;
    this.slowCamK = 0;
    this.chimesCleared = 0;
    this.pillarsCleared = 0;
    this.reversalMashCount = 0;
    this.hurtTimer = 0;
    this.actionSlashTimer = 0;
    this.dartThrowTimer = 0;
    this.bossStaggerTimer = 0;
    this.brakeOvershootY = 0;
    this.tetherAcc = 0;
    this.cloudFlashAcc = 0;
    this.fxMask = 0;
    this.activeDarts = [];
    this.debrisChunks = [];
    this.heroCtrl.reset();
    this.bossCtrl.reset();
    this.ensureWorldBuilt();
    this.qte?.setBranchPrompt(null);
    this.pendingCameraCut = true;

    this.host.hideBossBanner?.();
    this.host.onShiftStart?.();
    this.host.setHeroInv(35);

    // Unified 4-Cluster Escalating Combat (10 tactile presses — NO fork choice, BOTH L×3 darts AND J×3 pillars AND J×3 reversal!)
    if (this.qte) {
      this.qte.start(
        [
          {
            id: 'temple_liftoff_dash',
            at: 2.38,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.36,
            window: 0.85,
            color: 0x74d8ff,
            onHit: () => this.quickHitFx('dash'),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_darts_chimes',
            at: 4.30,
            btn: 'special',
            kind: 'mash',
            mashTarget: 3,
            slowScale: 0.36,
            window: 2.35,
            color: 0xffe478,
            onMashStep: (step) => this.onChimeDartStep(step),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_slash_pillars',
            at: 8.15,
            btn: 'attack',
            kind: 'mash',
            mashTarget: 3,
            slowScale: 0.34,
            window: 2.45,
            color: 0xc8b4ff,
            onMashStep: (step) => this.onPillarSlashStep(step),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_lightning_reversal',
            at: 12.50,
            btn: 'attack',
            kind: 'mash',
            mashTarget: 3,
            slowScale: 0.30,
            window: 1.55,
            color: 0xffe478,
            onMashStep: (step) => this.onReversalMashStep(step),
            onMiss: () => this.triggerMissHurt(),
          },
        ],
        {
          seenKey: 'temple_t2_unified_rise',
          slowScale: 0.36,
          hitstopDur: 0,
          defaultWindow: 0.85,
          firstWindow: 1.05,
          skipAfter: 0.45,
          missDamage: 4,
          onVibrate: this.host.onVibrate,
          onMissDamage: this.host.onQteMissDamage,
          onComplete: this.host.onQteComplete,
        },
      );
      if (qteMode !== null) this.qte.setDebugMode(qteMode);
    }

    // Drive hero bones directly every frame inside updateVisuals() (runs AFTER h.a.update(dt) & immune to external scriptPose=null wipes!).
    this.host.setHeroScriptPose(null);

    this.startCineShot();
    this.host.onBossShout?.('cangtian', 1.3);
    cue('spThunderNear', 0.95);
    shake(0.34 * TUNE.shake);
  }

  private quickHitFx(kind: 'jump' | 'dash') {
    const p = this.camHeroAnchor;
    dustBlocks(p.clone().add(V3(0, 0.08, 0)), 8);
    fxSparks(p.clone().add(V3(0, 0.75, 0)), 0x74d8ff, 14, 5.0, { life: 0.30 });
    fxAfterimage(p, 1.65, 0x74d8ff, { life: 0.24 });
    cue(kind, 0.94);
    shake(0.20 * TUNE.shake);
  }

  private triggerMissHurt() {
    this.hurtTimer = 0.28;
    fxSparks(this.camHeroAnchor.clone().add(V3(0, 1.0, 0)), 0xd0a8ff, 14, 4.8, { life: 0.30 });
    cue('hurt', 0.85);
    shake(0.28 * TUNE.shake);
  }

  private spawnExplosionDebris(center: THREE.Vector3, count: number, cols: [number, number, number], speed = 7.5) {
    for (let k = 0; k < count; k++) {
      const ang = (k / count) * Math.PI * 2 + Math.random() * 0.5;
      const sp = speed * (0.55 + Math.random() * 0.75);
      this.debrisChunks.push({
        pos: center.clone().add(V3((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.7)),
        vel: V3(Math.cos(ang) * sp, 3.2 + Math.random() * 5.4, Math.sin(ang) * sp),
        rot: V3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        rotVel: V3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12),
        sz: [0.22 + Math.random() * 0.24, 0.16 + Math.random() * 0.18, 0.24 + Math.random() * 0.28],
        c0: cols[0], c1: cols[1], c2: cols[2],
        life: 0.95 + Math.random() * 0.45,
      });
    }
  }

  private onChimeDartStep(step: number) {
    this.chimesCleared = Math.max(this.chimesCleared, step);
    this.actionSlashTimer = 0.22;
    this.dartThrowTimer = 0.34;
    const idx = Math.min(2, Math.max(0, step - 1));
    const hp = this.camHeroAnchor.clone().add(V3(-0.35, 1.24, 0));
    const tp = LEFT_CHIME_POS[idx];
    const tgt = V3(tp[0], tp[1] + 0.15, tp[2]);
    // 3-dart staggered willow-leaf volley fanning crisply into the bronze bell!
    for (let k = 0; k < 3; k++) {
      this.activeDarts.push({
        from: hp.clone().add(V3(0, (k - 1) * 0.16, (k - 1) * 0.12)),
        to: tgt.clone().add(V3(0, (k - 1) * 0.22, (k - 1) * 0.18)),
        t: -k * 0.025,
        dur: 0.15,
      });
    }
    if (this.chaseWorld?.leftChimes[idx]) this.chaseWorld.leftChimes[idx].visible = false;
    this.spawnExplosionDebris(tgt, 9, [0x43533d, 0xffe068, 0x8a281e], 6.8);
    fxFlare(tgt, 0xffe478, 4.4, 0.42);
    fxRing(tgt, 0xffe068, 5.4, { life: 0.48, width: 0.30, fill: 0.12 });
    fxSparks(tgt, 0xfff0a0, 28, 7.6, { life: 0.46 });
    fxAfterimage(this.camHeroAnchor, 1.65, 0xffe078, { life: 0.20 });
    cue('dartThrow', 0.98);
    cue('bell', 1.0);
    shake(0.32 * TUNE.shake);
  }

  private onPillarSlashStep(step: number) {
    this.pillarsCleared = Math.max(this.pillarsCleared, step);
    this.actionSlashTimer = 0.30;
    const idx = Math.min(2, Math.max(0, step - 1));
    const hp = this.camHeroAnchor.clone().add(V3(0, 1.15, 0));
    const tp = RIGHT_PILLAR_POS[idx];
    const tgt = V3(tp[0], tp[1] + 0.85, tp[2]);
    this.lightning.strike({ from: hp, to: tgt, thickness: 0.32, branches: 4, restrikes: 2, screenFlash: false, sound: false, lightIntensity: 14, seed: 700 + step * 31 });
    this.volClouds.flashAt(tgt.x * 2.2, 8.0, tgt.z - 22.0, 3.8, 42.0, 0.22);
    if (this.chaseWorld?.rightPillars[idx]) this.chaseWorld.rightPillars[idx].visible = false;
    slashArc.scaledLine({
      a: hp.clone().add(V3(-0.6, -0.30, 0.8)),
      b: tgt.clone().add(V3(-0.3, 0.55, -0.3)),
      palette: 'iai',
      cubeSize: 0.22,
      life: 0.30,
      hdrMul: 1.55,
    });
    this.spawnExplosionDebris(tgt, 12, [0x4c525c, 0x8cd8ff, 0x2a2e36], 8.4);
    fxFlare(tgt, 0xb8dcff, 4.6, 0.40);
    fxRing(tgt, 0x7cd8ff, 4.8, { life: 0.44, width: 0.28, fill: 0.10 });
    fxChips(tgt, [0x6c6a64, 0x8cd8ff, 0xffe070], 18);
    fxAfterimage(this.camHeroAnchor, 1.68, 0x7cd8ff, { life: 0.26 });
    hitstop(0.025);
    cue('parry', 0.98);
    cue('spBoltSplit', 0.98);
    shake(0.38 * TUNE.shake);
  }

  private onReversalMashStep(step: number) {
    this.reversalMashCount = Math.max(this.reversalMashCount, step);
    this.actionSlashTimer = 0.30;
    this.bossStaggerTimer = step >= 3 ? 1.15 : 0.48;
    const hp = this.camHeroAnchor.clone().add(V3(0.45, 1.25, -0.15));
    const bp = evalBossT2Route(this.shiftT, this.reversalMashCount);
    const bossPt = V3(bp.x, bp.y + 1.32, bp.z);
    const isFinal = step >= 3;

    // Dual jagged multi-branched golden-white sky lightning bolts whipping cleanly from leaping Liu Bai's katana into grounded Shi Lei (ZERO opaque white box bar blocking hero!)
    this.lightning.strike({
      from: hp,
      to: bossPt,
      thickness: isFinal ? 0.36 : 0.24,
      branches: isFinal ? 5 : 3,
      restrikes: isFinal ? 3 : 2,
      screenFlash: isFinal,
      flashStrength: isFinal ? 0.58 : 0,
      sound: false,
      lightIntensity: isFinal ? 18.0 : 11.0,
      seed: 900 + step * 47,
    });
    this.lightning.strike({
      from: hp.clone().add(V3(0, 0.25, 0)),
      to: bossPt.clone().add(V3(0, -0.25, 0)),
      thickness: isFinal ? 0.20 : 0.14,
      branches: 3,
      restrikes: 2,
      screenFlash: false,
      sound: false,
      lightIntensity: 8.0,
      seed: 960 + step * 53,
    });
    // Crisp localized katana-catch crescent arc strictly around Liu Bai's blade tip (keeps her leaping wuxia silhouette 100% readable!)
    slashArc.scaledLine({
      a: hp.clone().add(V3(-0.65, -0.55, 0.35)),
      b: hp.clone().add(V3( 0.85,  0.65, -0.35)),
      palette: 'iai',
      cubeSize: 0.16,
      life: 0.26,
      hdrMul: 1.45,
    });
    this.volClouds.flashAt(bossPt.x * 3.0, -6.0, bossPt.z - 28.0, isFinal ? 4.4 : 2.2, 54.0, 0.26);
    dustBlocks(V3(bp.x, 0.08, bp.z), isFinal ? 14 : 7);
    fxSparks(bossPt, 0xfff0a8, isFinal ? 36 : 18, isFinal ? 8.2 : 5.8, { life: isFinal ? 0.54 : 0.30 });
    fxRing(bossPt, isFinal ? 0xffe478 : 0xc8b4ff, isFinal ? 5.6 : 2.6, { life: isFinal ? 0.50 : 0.30, width: 0.28, fill: 0.10 });
    fxAfterimage(this.camHeroAnchor, 1.65, 0xffe478, { life: 0.26 });
    if (isFinal) {
      hitstop(0.045);
      fxFlare(bossPt, 0xfff0a8, 5.0, 0.42);
      this.host.onBossShout?.('huangtian', 1.45);
      cue('ultSlash', 1.0);
      cue('spBoltSplit', 1.0);
      cue('spThunderNear', 1.0);
      shake(0.58 * TUNE.shake);
    } else {
      cue('parry', 0.96);
      cue('spArcZap', 0.92);
      shake(0.26 * TUNE.shake);
    }
  }

  private updateDynamicHazardsAndFx(t: number, dt: number) {
    // 0) Three Far-to-Near Omen Sky-Bolts lighting the volumetric storm clouds from INSIDE before the hall splits!
    if (t >= 0.22 && !(this.fxMask & 32)) {
      this.fxMask |= 32;
      this.volClouds.flashAt(-40, 32, -88, 2.4, 56, 0.32);
      this.lightning.strike({ from: V3(-38, 24, -84), to: V3(-38, -2, -84), thickness: 0.34, branches: 3, restrikes: 2, screenFlash: false, sound: false, seed: 3101 });
      shake(0.18 * TUNE.shake);
    }
    if (t >= 0.68 && !(this.fxMask & 64)) {
      this.fxMask |= 64;
      this.volClouds.flashAt(30, 30, -54, 2.8, 52, 0.32);
      this.lightning.strike({ from: V3(28, 24, -52), to: V3(28, -2, -52), thickness: 0.34, branches: 3, restrikes: 2, screenFlash: true, flashStrength: 0.22, sound: false, lightIntensity: 8, seed: 3102 });
      shake(0.26 * TUNE.shake);
    }
    if (t >= 1.10 && !(this.fxMask & 128)) {
      this.fxMask |= 128;
      this.volClouds.flashAt(-10, 28, -28, 3.2, 48, 0.30);
      this.lightning.strike({ from: V3(-10, 24, -26), to: V3(-10, 0.2, -26), thickness: 0.32, branches: 3, restrikes: 2, screenFlash: true, flashStrength: 0.26, sound: false, lightIntensity: 11, seed: 3103 });
      shake(0.32 * TUNE.shake);
    }

    // 1) Act 1 Hall-Cleaving Sky-Bolt (t = 1.50s) — splits the real burning double-eave hall & rips the stone altar upward!
    if (t >= T_HALL_SPLIT && !(this.fxMask & 1)) {
      this.fxMask |= 1;
      this.volClouds.flashAt(0, 28, -22, 4.6, 62, 0.36);
      for (const sx of [-5.5, 0.0, 5.5]) {
        this.lightning.strike({
          from: V3(sx, 26, -11.0),
          to: V3(sx, 0.4, -11.0),
          thickness: sx === 0 ? 0.48 : 0.30,
          branches: 4,
          restrikes: 3,
          screenFlash: sx === 0,
          flashStrength: 0.80,
          sound: false,
          lightIntensity: 18,
          seed: 150 + Math.abs(sx) * 19,
        });
      }
      this.spawnExplosionDebris(V3(0, 3.6, -10.5), 14, [0x4c4e56, 0x8a3424, 0x2a2c32], 9.2);
      fxChips(V3(0, 3.0, -9.5), [0x4c4e56, 0x7a3424, 0x363840], 30);
      fxSmoke(V3(0, 1.8, -9.5), 16, 6.2);
      cue('bell', 1.0);
      cue('spRoofCrash', 1.0);
      cue('spThunderNear', 1.0);
      shake(0.66 * TUNE.shake);
    }

    // 2) Beat 1 Ground Lightning Bolt across the rising stone courtyard (t = 2.26s)
    if (t >= 2.26 && !(this.fxMask & 2)) {
      this.fxMask |= 2;
      this.lightning.strike({
        from: V3(0.4, 1.4, -6.8),
        to: V3(-1.8, 0.9, 3.8),
        thickness: 0.34,
        branches: 3,
        restrikes: 3,
        screenFlash: false,
        sound: false,
        lightIntensity: 12,
        seed: 226,
      });
      fxSparks(V3(-1.8, 0.8, 3.0), 0x74d8ff, 22, 6.2, { life: 0.46 });
      cue('spBoltSplit', 0.98);
      shake(0.32 * TUNE.shake);
    }

    // 2B) Act 2 Live Ritual Tether Bolts from grounded Shi Lei's staff to remaining West Bianzhong Chimes + internal storm cloud flashes!
    if (t >= T_ACT2_DARTS && t < T_ACT3_PILLARS && dt > 0.0005) {
      this.tetherAcc += dt;
      if (this.tetherAcc >= 0.52) {
        this.tetherAcc = 0;
        const nextIdx = Math.min(2, this.chimesCleared);
        if (this.chimesCleared < 3) {
          const bp = evalBossT2Route(t, 0);
          const cp = LEFT_CHIME_POS[nextIdx];
          this.lightning.strike({
            from: V3(bp.x, 2.2, bp.z),
            to: V3(cp[0], cp[1] + 0.2, cp[2]),
            thickness: 0.16,
            branches: 2,
            restrikes: 1,
            screenFlash: false,
            sound: false,
            lightIntensity: 7,
            seed: Math.floor(t * 100) + nextIdx * 37,
          });
          fxSparks(V3(cp[0], cp[1], cp[2]), 0xffe478, 8, 3.6, { life: 0.28 });
        }
        this.volClouds.flashAt((Math.random() - 0.5) * 90, 14, -46 - Math.random() * 44, 2.2, 50, 0.28);
      }
    }

    // 3) Act 3 Cloud-Interior Thunder Strobe as the 3 Monumental Stone Thunder-Steles slam in + periodic storm flashes inside the black clouds!
    if (t >= 7.68 && !(this.fxMask & 4)) {
      this.fxMask |= 4;
      this.volClouds.flashAt(18, 12, -26, 4.8, 52, 0.26);
      for (let i = 0; i < RIGHT_PILLAR_POS.length; i++) {
        const p = RIGHT_PILLAR_POS[i];
        this.lightning.strike({
          from: V3(p[0], 24, p[2]),
          to: V3(p[0], 0.5, p[2]),
          thickness: 0.32,
          branches: 3,
          restrikes: 2,
          screenFlash: i === 1,
          flashStrength: 0.45,
          sound: false,
          lightIntensity: 14,
          seed: 768 + i * 29,
        });
      }
      cue('spThunderNear', 0.98);
      shake(0.46 * TUNE.shake);
    }
    if (t >= T_ACT3_PILLARS && t < T_CLOUD_BREAK && dt > 0.0005) {
      this.cloudFlashAcc += dt;
      if (this.cloudFlashAcc >= 0.48) {
        this.cloudFlashAcc = 0;
        const side = Math.random() < 0.5 ? -1 : 1;
        this.volClouds.flashAt(side * (22 + Math.random() * 22), 10 + Math.random() * 8, -28 - Math.random() * 26, 4.6, 58, 0.28);
        const p = RIGHT_PILLAR_POS[Math.min(2, this.pillarsCleared)];
        this.lightning.strike({
          from: V3(p[0] + side * 4.2, 22, p[2] - 2.4),
          to: V3(p[0] + (this.pillarsCleared >= 3 ? side * 2.5 : 0), this.pillarsCleared >= 3 ? 0.6 : 2.2, p[2]),
          thickness: 0.24,
          branches: 3,
          restrikes: 2,
          screenFlash: false,
          sound: false,
          lightIntensity: 12,
          seed: Math.floor(t * 100) + 71,
        });
      }
    }

    // 4) Act 4 Cloud-Breakout Flash, Incoming Sky-Bolt & Hero-Hold Sky-to-Staff Thunderbolts!
    if (t >= 12.05 && !(this.fxMask & 8)) {
      this.fxMask |= 8;
      GRADE.flash = Math.max(GRADE.flash, 0.62);
      this.volClouds.flashAt(0, -10, -34, 4.8, 68, 0.32);
      fxRing(V3(0, 0.2, -1.0), 0xb8dcff, 12.0, { life: 0.58, width: 0.36, fill: 0.10 });
      cue('spThunderNear', 1.0);
      shake(0.48 * TUNE.shake);
    }
    if (t >= 12.38 && !(this.fxMask & 16)) {
      this.fxMask |= 16;
      this.lightning.strike({
        from: V3(1.2, 22.0, -2.8),
        to: V3(1.2, 1.9, -2.8),
        thickness: 0.36,
        branches: 3,
        restrikes: 2,
        screenFlash: false,
        sound: false,
        lightIntensity: 15,
        seed: 1238,
      });
      this.lightning.strike({
        from: V3(1.2, 1.5, -2.8),
        to: V3(-2.6, 1.75, 0.6),
        thickness: 0.30,
        branches: 2,
        restrikes: 3,
        screenFlash: false,
        sound: false,
        lightIntensity: 11,
        seed: 1244,
      });
      cue('spBoltSplit', 0.98);
      shake(0.36 * TUNE.shake);
    }
    // Iconic Hero Hold Sky-to-Staff Thunderbolts illuminating Shi Lei's raised bronze staff against the moonlit cloud sea!
    if (t >= 14.88 && !(this.fxMask & 256)) {
      this.fxMask |= 256;
      const [bx, bz] = P2_TEMPLE_CLIFF_LAYOUT.bossStand;
      this.volClouds.flashAt(bx * 2.5, -12, bz - 32, 3.8, 64, 0.30);
      this.lightning.strike({
        from: V3(bx + 2.6, 22.0, bz - 3.5),
        to: V3(bx + 0.25, 2.35, bz),
        thickness: 0.26,
        branches: 3,
        restrikes: 2,
        screenFlash: false,
        sound: false,
        lightIntensity: 14,
        seed: 1488,
      });
      fxSparks(V3(bx + 0.25, 2.35, bz), 0xdce8ff, 18, 5.2, { life: 0.42 });
      shake(0.24 * TUNE.shake);
    }
    if (t >= 15.46 && !(this.fxMask & 512)) {
      this.fxMask |= 512;
      const [bx, bz] = P2_TEMPLE_CLIFF_LAYOUT.bossStand;
      this.volClouds.flashAt(-18, -14, -46, 3.4, 62, 0.28);
      this.lightning.strike({
        from: V3(bx - 1.8, 22.0, bz - 4.0),
        to: V3(bx + 0.25, 2.35, bz),
        thickness: 0.22,
        branches: 2,
        restrikes: 2,
        screenFlash: false,
        sound: false,
        lightIntensity: 12,
        seed: 1546,
      });
      fxSparks(V3(bx + 0.25, 2.35, bz), 0xffe890, 14, 4.6, { life: 0.36 });
    }

    // 5) Flying Gleaming Steel-Silver & Gold-Trail Willow-Leaf Darts (Act 2 L×3)
    this.dartBatch.reset();
    for (let i = this.activeDarts.length - 1; i >= 0; i--) {
      const d = this.activeDarts[i];
      d.t += dt;
      if (d.t < 0) continue;
      const u = clamp01(d.t / d.dur);
      const px = lerp(d.from.x, d.to.x, u);
      const py = lerp(d.from.y, d.to.y, u) + Math.sin(u * Math.PI) * 0.32;
      const pz = lerp(d.from.z, d.to.z, u);
      // Bright silver-white leaf blade head + two tapering golden-cyan wake streaks
      this.dartBatch.push(px, py, pz, 0.14, 0.06, 0.48, 0xffffff);
      const u1 = Math.max(0, u - 0.12);
      this.dartBatch.push(lerp(d.from.x, d.to.x, u1), lerp(d.from.y, d.to.y, u1) + Math.sin(u1 * Math.PI) * 0.32, lerp(d.from.z, d.to.z, u1), 0.10, 0.05, 0.36, 0xffe478);
      const u2 = Math.max(0, u - 0.24);
      this.dartBatch.push(lerp(d.from.x, d.to.x, u2), lerp(d.from.y, d.to.y, u2) + Math.sin(u2 * Math.PI) * 0.32, lerp(d.from.z, d.to.z, u2), 0.07, 0.04, 0.26, 0x7cd8ff);
      if (d.t >= d.dur) this.activeDarts.splice(i, 1);
    }
    this.dartBatch.mesh.visible = this.activeDarts.length > 0;
    this.dartBatch.commit();

    // 6) Spinning Shattered Hall Roof / Bronze Bell / Thunder-Stele Monolith Debris Chunks!
    this.hazardBatch.reset();
    for (let i = this.debrisChunks.length - 1; i >= 0; i--) {
      const c = this.debrisChunks[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.debrisChunks.splice(i, 1);
        continue;
      }
      c.vel.y -= 18.5 * dt;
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
      clipId = 't2_pushoff'; blendDur = 0.07;
      sampleCineTrack(hero, CHASE_PUSHOFF_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'dash_evade') {
      clipId = 't2_dash'; blendDur = 0.05;
      sampleCineTrack(hero, HERO_DASH_EVADE_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'dart_stance') {
      clipId = 't2_dart'; blendDur = 0.05;
      const throwU = this.dartThrowTimer > 0 ? clamp01(1.0 - this.dartThrowTimer / 0.34) : ((r.modeU * 3.0) % 1.0);
      sampleCineTrack(hero, HERO_DART_STANCE_TRACK, throwU, this.heroWork);
    } else if (r.mode === 'stele_cleave') {
      clipId = 't2_cleave'; blendDur = 0.04;
      const cleaveU = this.actionSlashTimer > 0 ? clamp01(1.0 - this.actionSlashTimer / 0.30) : ((r.modeU * 3.0) % 1.0);
      sampleCineTrack(hero, HERO_STELE_CLEAVE_TRACK, cleaveU, this.heroWork);
    } else if (r.mode === 'reversal') {
      clipId = 't2_reversal'; blendDur = 0.05;
      sampleCineTrack(hero, TEMPLE_REVERSAL_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'standoff') {
      clipId = 't2_standoff'; blendDur = 0.07;
      sampleCineTrack(hero, TEMPLE_REVERSAL_TRACK, 1.0, this.heroWork);
    } else {
      sampleZeroSlipSprint(hero, r.dist, r.speed, { strideM: 2.10, duty: 0.34, curv: 0 }, this.heroWork);
    }

    if (this.actionSlashTimer > 0) {
      overlayRunningSlash(this.heroWork, 1.0 - this.actionSlashTimer / 0.28);
    }
    if (this.hurtTimer > 0) {
      overlayRunningHurt(this.heroWork, 1.0 - this.hurtTimer / 0.28);
    }

    this.heroWork.bodyPos[1] += r.y;
    this.heroWork.yaw = r.yaw;
    applyBreathOverlay(this.heroWork, t, { amp: r.mode === 'standoff' ? 1.15 : 0.72, sway: r.mode === 'standoff' ? 0.22 : 0 });

    const exitStart = T2_SHIFT_DUR - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
    const rising = t >= 1.80 && t < T_CLOUD_BREAK + 0.4;
    this.heroCtrl.apply(hero, clipId, this.heroWork, t, {
      blendDur,
      exitWeight,
      instant,
      clothEnv: {
        wind: V3(1.8, rising ? -4.2 : -0.6, 3.8),
        updraft: r.airborne ? 2.8 : (rising ? 3.4 : 0.8),
        airborne: r.airborne,
        gustAmp: rising ? 2.4 : 1.3,
      },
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
    const rawSlow = this.qte?.slowAmount ?? 0;
    this.slowCamK += (rawSlow - this.slowCamK) * Math.min(1, dt * 8.0);

    this.applyContinuousVisibility(t);
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (this.actionSlashTimer > 0) this.actionSlashTimer = Math.max(0, this.actionSlashTimer - dt);
    if (this.dartThrowTimer > 0) this.dartThrowTimer = Math.max(0, this.dartThrowTimer - dt);
    if (this.bossStaggerTimer > 0) this.bossStaggerTimer = Math.max(0, this.bossStaggerTimer - dt);

    // Sync last night's jaw-dropping 3-tier vertical rising stone platform, fire-sea valley, cloud punch-through, rush FX, wet reflections, cold storm rim & moonlit cloud-sea collar!
    let riseDist = evalAltarRiseDist(t);
    this.brakeOvershootY = 0;
    if (t >= T_CLOUD_BREAK && t < 12.60) {
      const bu = (t - T_CLOUD_BREAK) / 0.80;
      this.brakeOvershootY = Math.sin(bu * Math.PI * 1.45) * (1 - bu) * 1.9;
      riseDist += this.brakeOvershootY;
    }

    let punchAmt = 0, breakout = 0, skyMood = 0, stars = 0.15, fireGlow = 0.94, duskRim = 0.28, rushAmt = 0, stormRim = 0;
    let groundReflectAmt = 0, coldRimOn = false, holdGlow = 0;
    let cloudMode: 'p1' | 'hold' | 'p2' = 'p1';
    let cloudY = 20.0;
    let midYOverride: number | undefined;

    if (t < T_ACT2_DARTS) {
      const u = clamp01((t - 1.80) / (T_ACT2_DARTS - 1.80));
      cloudY = 20.0 - u * 4.5;
      skyMood = lerp(0.0, 0.24, u);
      fireGlow = 0.94 - u * 0.20;
      rushAmt = t >= 1.80 ? smooth(u) * 0.60 : 0;
      this.setMoodState(t >= 0.20 ? 'omen' : 'base');
    } else if (t < T_ACT3_PILLARS) {
      const u = clamp01((t - T_ACT2_DARTS) / (T_ACT3_PILLARS - T_ACT2_DARTS));
      cloudY = lerp(15.5, 6.2, u);
      punchAmt = 0.14 + smooth(u) * 0.48;
      skyMood = lerp(0.24, 0.78, u);
      fireGlow = Math.max(0.08, 0.72 * Math.pow(1.0 - u, 1.25));
      duskRim = 0.24 * (1.0 - u * 0.7);
      rushAmt = lerp(0.62, 0.92, u);
      stormRim = lerp(0.22, 0.88, u);
      groundReflectAmt = smooth((u - 0.35) / 0.65) * 0.45;
      this.setMoodState(u > 0.55 ? 'cloud' : 'omen');
    } else if (t < T_CLOUD_BREAK) {
      // Pitch-black Thundercloud Punch-Through with internal lightning strobes, saturated cold electric-cyan rim, wet flagstone reflections & rushing feathered cloud wisps!
      const u = clamp01((t - T_ACT3_PILLARS) / (T_CLOUD_BREAK - T_ACT3_PILLARS));
      cloudY = u < 0.28 ? lerp(6.2, -4.8, u / 0.28) : lerp(-4.8, -22.5, (u - 0.28) / 0.72);
      punchAmt = u < 0.16 ? lerp(0.62, 1.0, u / 0.16) : u < 0.78 ? 1.0 : lerp(1.0, 0.38, (u - 0.78) / 0.22);
      breakout = u > 0.74 ? smooth((u - 0.74) / 0.26) : 0;
      skyMood = u < 0.74 ? 1.0 : lerp(1.0, 1.85, (u - 0.74) / 0.26);
      stars = u > 0.78 ? smooth((u - 0.78) / 0.22) * 0.45 : 0.0;
      fireGlow = u > 0.78 ? lerp(0.04, 0.65, (u - 0.78) / 0.22) : 0.03;
      duskRim = u > 0.76 ? smooth((u - 0.76) / 0.24) * 0.72 : 0.0;
      rushAmt = 1.0;
      stormRim = 1.40 + punchAmt * 0.55;
      groundReflectAmt = 0.85 * (1 - breakout * 0.7);
      coldRimOn = u > 0.15 && u < 0.82;
      this.setMoodState(u < 0.80 ? 'cloud' : 'p2');
    } else {
      // Cloud Breakout into Last Night's Iconic Moonlit Cloud-Sea Collar (NEAR_HOLD_CLOUD_Y = -24.5 -> ZERO bright white dome behind Shi Lei!)
      const inPushBack = t >= T_FREEZE_END;
      skyMood = 2.0;
      stars = 0.72;
      fireGlow = 0.92;
      duskRim = 0.96;
      rushAmt = t < 12.60 ? (1 - (t - T_CLOUD_BREAK) / 0.80) * 0.45 : 0;
      stormRim = t < T_FREEZE_START ? 0.35 : 0;
      holdGlow = t >= T_FREEZE_START && t < T_FREEZE_END + 0.35
        ? Math.max(0.58, Math.exp(-Math.pow((t - 14.92) / 0.30, 2)), Math.exp(-Math.pow((t - 15.50) / 0.28, 2)))
        : (t < T_FREEZE_START ? 0.35 : 0);
      if (!inPushBack) {
        cloudMode = 'hold';
        cloudY = -24.5 - this.brakeOvershootY * 0.35;
        midYOverride = -58.0;
      } else {
        const pu = clamp01((t - T_FREEZE_END) / (T2_SHIFT_DUR - T_FREEZE_END));
        cloudMode = pu < 0.55 ? 'hold' : 'p2';
        cloudY = pu < 0.55 ? lerp(-24.5, -13.0, smooth(pu / 0.55)) : -4.2;
        midYOverride = lerp(-58.0, -44.0, smooth(pu));
      }
      this.setMoodState('p2');
    }

    this.syncRiseVisuals({
      shiftT: t,
      riseDist,
      midYOverride,
      brakeOvershootY: this.brakeOvershootY,
      hallSplit: t >= T_HALL_SPLIT,
      perimeterTrace: t >= 0.42,
      fractureRimOn: t >= 1.52 && t < 3.45,
      stokeCrater: t >= T_CLOUD_BREAK,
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
      groundReflectAmt,
      coldRimOn,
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
      // Apply full-body martial choreography directly EVERY frame (runs after h.a.update(dt) & immune to external scriptPose=null wipes!).
      this.applyHeroPose(ha, hr, t, this.frozenShiftT !== null);
    }

    const br = evalBossT2Route(t, this.reversalMashCount);
    this.placeBossAt(br.x, br.y, br.z, br.yaw);
    const ba = this.host.bossActor();
    if (ba) {
      if (ba.act) { ba.act.cancel(); ba.act = null; }
      ba.body.scale.set(1, 1, 1);
      ba.off.set(0, 0, 0);
      ba.root.visible = true;
      const stagActive = this.bossStaggerTimer > 0 && !br.standoff;
      const bossTrack = stagActive ? SHILEI_STAGGER_TRACK : (br.standoff ? SHILEI_STANDOFF_TRACK : SHILEI_CHANNEL_TRACK);
      const bossU = stagActive ? clamp01(1.0 - this.bossStaggerTimer / 1.15) : (br.standoff ? 0 : (t * 0.85) % 1.0);
      sampleCineTrack(ba, bossTrack, bossU, this.bossWork);
      this.bossWork.yaw = br.yaw;
      applyBreathOverlay(this.bossWork, t + 0.5, { amp: 0.95 });
      const exitStart = T2_SHIFT_DUR - 0.35;
      const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
      this.bossCtrl.apply(ba, stagActive ? 'shilei_stagger' : (br.standoff ? 'shilei_standoff' : 'shilei_channel'), this.bossWork, t, {
        blendDur: 0.08, exitWeight, instant: this.frozenShiftT !== null,
      });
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
    this.pendingCameraCut = true;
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
      // Calibrated stone-tremor micro-vibration during high-velocity vertical ascent (palpable seismic momentum without jarring close-ups!)
      const speedVib = ct < 1.80 ? 0.0
        : ct < 3.60 ? 0.024 * smooth((ct - 1.80) / 0.5)
        : ct < 7.60 ? 0.032 + 0.014 * ((ct - 3.60) / 4.0)
        : ct < T_CLOUD_BREAK ? 0.044 * (1 - 0.25 * ((ct - 7.60) / (T_CLOUD_BREAK - 7.60)))
        : 0.0;
      if (speedVib > 0.001) {
        cam.base.x += Math.sin(ct * 56.0) * speedVib;
        cam.base.y += Math.cos(ct * 63.0) * speedVib * 0.85;
      }
      // Palpable vertical liftoff platform lurch at 2.25..2.65s!
      if (ct >= 2.25 && ct < 2.65) {
        const lu = (ct - 2.25) / 0.40;
        const lurch = -Math.sin(lu * Math.PI * 2.0) * (1 - lu) * 0.24;
        cam.base.y += lurch;
        cam.look.y += lurch * 0.65;
      }
      // Palpable hard-brake vertical spring overshoot at Cloud Breakout (11.80..12.60s)!
      if (Math.abs(this.brakeOvershootY) > 0.01) {
        cam.base.y -= this.brakeOvershootY * 0.22;
        cam.look.y -= this.brakeOvershootY * 0.14;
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
    return {
      shiftActive: this.active,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      shiftTExact: this.shiftT,
      shiftDur: T2_SHIFT_DUR,
      activeZone: this.lastHeroSample.zone,
      branch: 'unified',
      chimesCleared: this.chimesCleared,
      pillarsCleared: this.pillarsCleared,
      branchMashCleared: this.chimesCleared + this.pillarsCleared,
      reversalMashCount: this.reversalMashCount,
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
    this.cineShot.stop();
    CINE_LENS.reset();
    this.chaseWorld?.dispose();
    this.chaseWorld = null;
    this.hazardBatch.dispose();
    this.dartBatch.dispose();
    for (const s of this.p2ArenaSolids) s.on = false;
    this.volClouds.worldOffset.set(0, 0, 0);
  }
}
