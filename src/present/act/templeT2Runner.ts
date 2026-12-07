// Ruined Temple T2 Setpiece Runner ("逆天登坛 · 左右择路破阵 + 空中雷返")
// Clean modular orchestrator plugged into TempleSetpiece (preserving 100% of Phase 1, VolumetricCloudSystem,
// PixelSkyCardRing, LivingFireSea, LightningSystem, AND Shi Lei's startDescent/snapToGround epilogue!).
//   - 1-World Continuous Skyward Ascent (22.40s · ~138m · y: 0 -> +26m · z: +2 -> -118m · 0 teleport cuts!)
//   - TRUE Left/Right Branching Route Choice (5.30..6.35s live A/D or __dh.templeBranch('left'|'right')):
//       Left  (-X = -7.5m): Swinging Giant Bronze Temple Bell + L×3 Ranged Willow-Leaf Darts shattering 3 Golden Thunder-Chimes!
//       Right (+X = +7.5m): Charred Burning Pagoda Spine + J×3 Lightning-Lance Deflections reflecting bolts into 3 Ritual Pillars!
//   - Volumetric Cloud Ceiling Punch-Through + Aerial Lightning Reversal (雷返 J×3 mash) + Freeze Frame (5.44m standoff)
//   - Permanent Structural Swap to Brand-New Clifftop Sky-Altar ("云海断崖雷坛") via lockPermanentPhase2Arena() (0px handoff!)
import * as THREE from 'three';
import { V3, camera as worldCamera, lightFocus } from '../engine/world';
import { FLOOR, type ShapePlan, type FloorGrid } from '../asm/roomShape';
import type { Solids, Solid } from './solids';
import type { BattleActor } from '../bestiary/battle';
import type { BtnName } from './input';
import { CineShotPlayer, type CineShotImpulse, type CineShotKnot, type CineShotPose } from './cineShot';
import { CINE_LENS } from '../look/cineLens';
import { GRADE } from '../look/post';
import {
  SetpieceQteChain,
  type SetpieceQteBeat,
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
  templeZone1FloorY,
  templeZone2FloorY,
  templeZone3FloorY,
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
  CHASE_PARAPET_LEAP_TRACK,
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

export const T2_SHIFT_DUR = 22.40;
const T_FORK_START = 5.20;
const T_FORK_LOCK = 6.05;
const T_REJOIN = 12.60;
const T_ALTAR_ARRIVE = 16.40;
const T_REVERSAL_START = 16.55;
const T_FREEZE_START = 19.65;
const T_FREEZE_END = 20.95;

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

// Athletic 3/4 baseball slide under plummeting charred temple crossbeam (hipY >= 0.48m, hatTopY <= 1.56m -> >= +0.42m open air gap under 1.98m beam!)
const TEMPLE_DEEP_SLIDE_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.012, head: 0.008, armL: 0.025, armR: 0.03, foreL: 0.045, foreR: 0.05 },
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.36, hipZ: 0.12, footLZ: 0.34, footRZ: -0.32, toeR: 0.42 },
        rot: {
          hips: [0.18, -0.14, 0], spine: [0.16, 0.08, 0], chest: [0.12, 0.10, 0], head: [-0.14, 0, 0],
          armL: [-0.24, 0.22, 0.40], foreL: [-0.85, 0, 0],
          armR: [0.84, -0.26, -0.34], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.86, -0.24, 0.12],
      },
    },
    {
      t: 0.16,
      pose: {
        bodyPos: [0, -0.10, 0.08],
        bodyRot: [-0.46, -0.30, -0.10],
        hipOff: [0, 0.02, 0],
        rot: {
          hips: [-0.08, -0.22, -0.06], spine: [-0.10, 0.16, 0.08], chest: [-0.08, 0.18, 0.06], head: [0.28, 0.16, 0.08],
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
        bodyPos: [0, -0.08, 0.10],
        bodyRot: [-0.42, -0.26, -0.08],
        hipOff: [0, 0.02, 0.02],
        rot: {
          hips: [-0.06, -0.18, -0.04], spine: [-0.08, 0.14, 0.06], chest: [-0.06, 0.16, 0.04], head: [0.24, 0.14, 0.06],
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
        ground: { hipDrop: 0.26, hipZ: 0.14, footLZ: 0.40, footRZ: -0.36, toeR: 0.44 },
        rot: {
          hips: [0.22, -0.16, 0], spine: [0.28, 0.12, 0], chest: [0.22, 0.12, 0], head: [-0.22, 0, 0],
          armL: [-0.44, 0.16, 0.28], foreL: [-1.00, 0, 0],
          armR: [0.82, -0.22, -0.26], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.84, -0.22, 0.10],
      },
    },
  ],
};

// Aerial Lightning Reversal (雷返) pose: leaps/channels thunder into raised blade -> whips full lightning bolt straight back at Shi Lei!
const TEMPLE_REVERSAL_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0, // Catch incoming overhead sky-bolt on raised blade!
      pose: {
        bodyPos: [0, 0.45, 0],
        bodyRot: [-0.14, -0.20, 0],
        rot: {
          hips: [0, -0.22, 0], spine: [-0.22, -0.18, 0], chest: [-0.14, -0.14, 0], head: [-0.28, 0.12, 0],
          legL: [-0.55, 0, 0.14], shinL: [0.85, 0, 0], legR: [0.35, 0, -0.14], shinR: [0.42, 0, 0],
          armR: [-2.15, 0.22, -0.35], foreR: [-0.32, 0, 0],
          armL: [-1.10, 0.28, 0.36], foreL: [-0.48, 0, 0],
        },
        bladeAim: [0.18, 1.35, -0.24],
      },
    },
    {
      t: 0.52, // Channels crackling gold-violet thunder downward through torso!
      pose: {
        bodyPos: [0, 0.65, 0],
        bodyRot: [0.10, 0.18, 0.06],
        rot: {
          hips: [0.10, 0.18, 0], spine: [0.20, 0.22, 0], chest: [0.12, 0.18, 0], head: [-0.18, -0.12, 0],
          legL: [-0.38, 0, 0.12], shinL: [0.58, 0, 0], legR: [-0.48, 0, -0.12], shinR: [0.76, 0, 0],
          armR: [-1.10, -0.25, -0.58], foreR: [-0.20, 0, 0],
          armL: [-0.48, -0.20, 0.45], foreL: [-0.52, 0, 0],
        },
        bladeAim: [0.48, 0.45, -0.68],
      },
    },
    {
      t: 1.0, // Lands crisply in heroic Freeze Frame 3/4 Standoff Guard!
      pose: {
        ground: { hipDrop: 0.22, hipZ: 0.06, footLZ: 0.28, footRZ: -0.28, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.06, 0.44, 0], spine: [0.16, 0.26, 0.03], chest: [0.06, 0.18, 0.02], head: [-0.12, -0.34, 0],
          armL: [0.22, -0.16, 0.38], foreL: [-0.48, 0, 0],
          armR: [0.24, 0.40, -0.40], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.36, -1.72, 0.10],
      },
    },
  ],
};

// Shi Lei Boss CineActing Tracks (upright heroic stance — ZERO knee/boot sinking into altar floor!)
const SHILEI_ASCEND_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [0, -0.12, 0], spine: [-0.10, -0.10, 0], chest: [-0.08, -0.06, 0], head: [-0.10, 0.08, 0],
          legL: [-0.14, 0, 0.08], shinL: [0.22, 0, 0], legR: [0.14, 0, -0.08], shinR: [0.16, 0, 0],
          armR: [-2.10, 0.14, -0.24], foreR: [-0.30, 0, 0],
          armL: [-0.65, 0.24, 0.34], foreL: [-0.56, 0, 0],
        },
      },
    },
    {
      t: 0.5,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [0, 0.14, 0], spine: [-0.08, 0.12, 0], chest: [-0.06, 0.10, 0], head: [-0.14, -0.08, 0],
          legL: [-0.12, 0, 0.08], shinL: [0.18, 0, 0], legR: [0.12, 0, -0.08], shinR: [0.18, 0, 0],
          armR: [-2.32, -0.12, -0.28], foreR: [-0.24, 0, 0],
          armL: [-1.15, 0.18, 0.42], foreL: [-0.42, 0, 0],
        },
      },
    },
    {
      t: 1.0,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [0, -0.12, 0], spine: [-0.10, -0.10, 0], chest: [-0.08, -0.06, 0], head: [-0.10, 0.08, 0],
          legL: [-0.14, 0, 0.08], shinL: [0.22, 0, 0], legR: [0.14, 0, -0.08], shinR: [0.16, 0, 0],
          armR: [-2.10, 0.14, -0.24], foreR: [-0.30, 0, 0],
          armL: [-0.65, 0.24, 0.34], foreL: [-0.56, 0, 0],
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
  mode: 'pushoff' | 'sprint' | 'slide' | 'leap' | 'reversal' | 'standoff';
  modeU: number;
}

function evalHeroT2Route(t: number, branch: TempleBranchChoice): TempleT2RouteSample {
  const Y4 = P2_TEMPLE_OFFSET_Y;
  const Z4 = P2_TEMPLE_OFFSET_Z;
  const [hxEnd, hzEnd] = P2_TEMPLE_CLIFF_LAYOUT.heroStand; // [-2.6, 0.6]
  const [bxEnd, bzEnd] = P2_TEMPLE_CLIFF_LAYOUT.bossStand; // [+2.6, -1.0]
  const faceBossYaw = Math.atan2(bxEnd - hxEnd, bzEnd - hzEnd);

  // Zone 1 (0.00..5.20s): Shattered Temple Courtyard -> Burning Roof Ridge Ascent (z: +2.0 -> -36.5, y: 0 -> +8.5m)
  if (t < 0.85) {
    return { x: 0.0, y: 0.0, z: 2.0, yaw: Math.PI, speed: 0, dist: 0, airborne: false, zone: 1, mode: 'pushoff', modeU: clamp01(t / 0.85) };
  }
  if (t < T_FORK_START) {
    const u = clamp01((t - 0.85) / (T_FORK_START - 0.85)); // 4.35s for 38.5m -> ~8.9 m/s!
    const z = lerp(2.0, -36.5, u);
    const baseY = templeZone1FloorY(z);
    let jumpY = 0;
    let airborne = false;
    let mode: TempleT2RouteSample['mode'] = 'sprint';
    let modeU = 0;
    // Beat 1: Leap over cracked burning censer (1.92..2.48s)
    if (t >= 1.92 && t < 2.48) {
      const lu = (t - 1.92) / 0.56;
      jumpY = Math.sin(lu * Math.PI) * 1.15;
      airborne = lu > 0.08 && lu < 0.92;
      mode = 'leap'; modeU = lu;
    } else if (t >= 2.98 && t < 3.86) {
      // Beat 2: Athletic 3/4 Baseball Slide under plummeting charred temple crossbeam (beamBottom = 1.98m above ridge @ z=-20.5, t=3.40s!)
      mode = 'slide'; modeU = (t - 2.98) / 0.88;
    } else if (t >= 4.40 && t < 5.02) {
      // Beat 3: Momentum leap onto Branch Fork Sanctuary Platform!
      const lu = (t - 4.40) / 0.62;
      jumpY = Math.sin(lu * Math.PI) * 1.25;
      airborne = lu > 0.08 && lu < 0.92;
      mode = 'leap'; modeU = lu;
    }
    return { x: 0.0, y: baseY + jumpY, z, yaw: Math.PI, speed: 8.9, dist: Math.abs(z - 2.0), airborne, zone: 1, mode, modeU };
  }

  // Zone 2 (5.20..12.60s): TRUE LEFT / RIGHT PHYSICAL BRANCHES (x = -7.5m Left Bell & Darts vs x = +7.5m Right Ridge & Deflects!)
  if (t < T_REJOIN) {
    const u = clamp01((t - T_FORK_START) / (T_REJOIN - T_FORK_START)); // 7.40s for ~54m -> ~7.5..9.5 m/s!
    const z = lerp(-36.5, -83.5, u);
    const baseY = templeZone2FloorY(z);
    const sideSign = branch === 'left' ? -1 : 1;
    // Stay centered on the Fork Sanctuary during live A/D choice (5.20..6.05s), then smoothly diverge to ±7.5m (6.05..7.10s), hold ±7.5m (7.10..11.10s), and converge back to 0 (11.10..12.60s)!
    let x = 0;
    let dxDt = 0;
    if (t < T_FORK_LOCK) {
      x = 0;
      dxDt = 0;
    } else if (t < 7.10) {
      const dur = 7.10 - T_FORK_LOCK;
      const s = clamp01((t - T_FORK_LOCK) / dur);
      x = sideSign * 7.5 * smooth(s);
      dxDt = sideSign * 7.5 * (6 * s * (1 - s)) / dur;
    } else if (t < 11.10) {
      x = sideSign * 7.5;
    } else {
      const dur = T_REJOIN - 11.10;
      const s = clamp01((t - 11.10) / dur);
      x = sideSign * 7.5 * (1 - smooth(s));
      dxDt = -sideSign * 7.5 * (6 * s * (1 - s)) / dur;
    }
    let jumpY = 0;
    let airborne = false;
    let mode: TempleT2RouteSample['mode'] = 'sprint';
    let modeU = 0;
    if (branch === 'left' && t >= 7.05 && t < 7.95) {
      // Left Branch: Vault onto Swinging Giant Bronze Temple Bell (lands at t=7.45s, z=-50.5, rings bell & rebounds!)
      const lu = (t - 7.05) / 0.90;
      jumpY = lu < 0.45 ? Math.sin((lu / 0.45) * Math.PI) * 1.35 : Math.sin(((lu - 0.45) / 0.55) * Math.PI) * 1.45;
      airborne = lu > 0.08 && lu < 0.92;
      mode = 'leap'; modeU = lu;
    } else if (branch === 'right' && t >= 7.15 && t < 7.75) {
      // Right Branch: Quick dash weave past plummeting blazing pagoda rafter!
      x += Math.sin(clamp01((t - 7.15) / 0.60) * Math.PI) * -1.15;
    }
    if (t >= 11.10 && t < 12.15) {
      // Rejoin soaring sky-leap across the cloud chasm back onto central cloud steps!
      const lu = (t - 11.10) / 1.05;
      jumpY = Math.sin(lu * Math.PI) * 1.95;
      airborne = lu > 0.06 && lu < 0.94;
      mode = 'leap'; modeU = lu;
    }
    const dzDt = -47.0 / (T_REJOIN - T_FORK_START);
    const yaw = Math.atan2(dxDt, dzDt);
    const speed = Math.hypot(dxDt, dzDt);
    return { x, y: baseY + jumpY, z, yaw, speed: Math.max(7.4, speed), dist: 38.5 + u * 54.0, airborne, zone: 2, mode, modeU };
  }

  // Zone 3 (12.60..16.40s): Dark Volumetric Thundercloud Ceiling Punch-Through Stepping Stones (z: -83.5 -> Z4 + 0.6, y: +19.2 -> +26.0m!)
  if (t < T_ALTAR_ARRIVE) {
    const u = clamp01((t - T_REJOIN) / (T_ALTAR_ARRIVE - T_REJOIN)); // 3.80s for 34.5m -> ~9.1 m/s!
    const z = lerp(-83.5, Z4 + hzEnd, u);
    const x = lerp(0.0, hxEnd, smooth(Math.max(0, (u - 0.65) / 0.35)));
    const baseY = templeZone3FloorY(z);
    let jumpY = 0;
    let airborne = false;
    let mode: TempleT2RouteSample['mode'] = 'sprint';
    let modeU = 0;
    if (t >= 13.45 && t < 14.30) {
      const lu = (t - 13.45) / 0.85;
      jumpY = Math.sin(lu * Math.PI) * 1.55;
      airborne = lu > 0.06 && lu < 0.94;
      mode = 'leap'; modeU = lu;
    } else if (t >= 15.10 && t < 16.05) {
      // Cloud ceiling breakout vault onto the Clifftop Sky-Altar!
      const lu = (t - 15.10) / 0.95;
      jumpY = Math.sin(lu * Math.PI) * 1.85;
      airborne = lu > 0.06 && lu < 0.94;
      mode = 'leap'; modeU = lu;
    }
    const yaw = u < 0.78 ? Math.PI : lerpAngle(Math.PI, faceBossYaw, smooth((u - 0.78) / 0.22));
    return { x, y: baseY + jumpY, z, yaw, speed: u > 0.92 ? lerp(9.2, 0.5, (u - 0.92) / 0.08) : 9.2, dist: 92.5 + u * 35.0, airborne, zone: 3, mode, modeU };
  }

  // Zone 4 (16.40..22.40s): Aerial Lightning Reversal (雷返 J×3) -> Freeze Frame Standoff on Clifftop Sky-Altar!
  if (t < T_FREEZE_START) {
    const ru = clamp01((t - T_REVERSAL_START) / (T_FREEZE_START - T_REVERSAL_START));
    return { x: hxEnd, y: Y4, z: Z4 + hzEnd, yaw: faceBossYaw, speed: 0, dist: 127.5, airborne: ru > 0.05 && ru < 0.72, zone: 4, mode: 'reversal', modeU: ru };
  }
  return { x: hxEnd, y: Y4, z: Z4 + hzEnd, yaw: faceBossYaw, speed: 0, dist: 127.5, airborne: false, zone: 4, mode: 'standoff', modeU: clamp01((t - T_FREEZE_START) / (T2_SHIFT_DUR - T_FREEZE_START)) };
}

function evalBossT2Route(t: number, reversalCount: number): { x: number; y: number; z: number; yaw: number; standoff: boolean } {
  const Y4 = P2_TEMPLE_OFFSET_Y;
  const Z4 = P2_TEMPLE_OFFSET_Z;
  const [hxEnd, hzEnd] = P2_TEMPLE_CLIFF_LAYOUT.heroStand;
  const [bxEnd, bzEnd] = P2_TEMPLE_CLIFF_LAYOUT.bossStand;
  const faceHeroEnd = Math.atan2(hxEnd - bxEnd, hzEnd - bzEnd);

  // Shi Lei ascends SKYWARD AHEAD of Liu Bai (always >= 8m ahead / above -> thrilling upward hunt!)
  if (t < T_FORK_START) {
    const u = smooth(t / T_FORK_START);
    return { x: lerp(0.8, 0.0, u), y: lerp(0.0, 12.5, u), z: lerp(-8.8, -46.0, u), yaw: 0, standoff: false };
  }
  if (t < T_REJOIN) {
    const u = smooth((t - T_FORK_START) / (T_REJOIN - T_FORK_START));
    return { x: Math.sin(u * Math.PI * 2) * 1.8, y: lerp(12.5, 23.0, u), z: lerp(-46.0, -96.0, u), yaw: 0, standoff: false };
  }
  if (t < T_ALTAR_ARRIVE) {
    const u = smooth((t - T_REJOIN) / (T_ALTAR_ARRIVE - T_REJOIN));
    return { x: lerp(0.0, 1.4, u), y: lerp(23.0, Y4 + 2.8, u), z: lerp(-96.0, Z4 - 3.6, u), yaw: faceHeroEnd, standoff: false };
  }
  if (t < T_FREEZE_START) {
    // Hovers channeling giant sky-bolt -> blasted back onto (bxEnd, Y4, Z4 + bzEnd) when Reversal completes!
    const u = clamp01((t - T_REVERSAL_START) / (T_FREEZE_START - T_REVERSAL_START));
    const blast = Math.max(reversalCount / 3, smooth(Math.max(0, (u - 0.65) / 0.35)));
    return {
      x: lerp(1.4, bxEnd, blast),
      y: lerp(Y4 + 2.8, Y4, blast),
      z: lerp(Z4 - 3.6, Z4 + bzEnd, blast),
      yaw: faceHeroEnd,
      standoff: false,
    };
  }
  return { x: bxEnd, y: Y4, z: Z4 + bzEnd, yaw: faceHeroEnd, standoff: true };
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

  // Branch selection (default 'left' showcases Swinging Bell + Ranged L×3 Darts; forced override via __dh.templeBranch!)
  forcedBranch: TempleBranchChoice | null = null;
  chosenBranch: TempleBranchChoice = 'left';
  private branchLocked = false;
  private branchBeatsRef: { first: SetpieceQteBeat; mash: SetpieceQteBeat } | null = null;

  // Multi-tap progress & FX state
  private branchMashCleared = 0;
  private reversalMashCount = 0;
  private hurtTimer = 0;
  private actionSlashTimer = 0;
  private fxMask = 0;
  private activeDarts: Array<{ from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number }> = [];
  private lastHeroSample: TempleT2RouteSample = evalHeroT2Route(0, 'left');
  private camHeroAnchor = new THREE.Vector3(0, 0, 2.0);

  // Topology snapshot for seamless P2 swap AND clean death-descent ground restoration!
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
    cw.root.visible = true;
    cw.root.position.set(0, 0, 0);

    const hideBase = t >= 2.60;
    for (const rec of this.baseSceneryRoots) rec.obj.visible = !hideBase && rec.vis;
    this.hideP1TempleExtras(hideBase);

    cw.zone1Ascent.visible = t < 11.5;
    cw.zone2Branches.visible = t >= 3.60 && t < 15.8;
    cw.zone3CloudSteps.visible = t >= 9.0 && t < 17.5;
    cw.zone4CliffAltar.visible = t >= 12.0;
    cw.altarLight.intensity = t >= 15.2 ? 3.8 : 0;
  }

  /** Permanently lock the brand-new Clifftop Sky-Altar ("云海断崖雷坛") at (0, 0, 0) (identical for played-through & skipped!). */
  lockPermanentPhase2Arena() {
    this.ensureWorldBuilt();
    const cw = this.chaseWorld!;
    for (const rec of this.baseSceneryRoots) rec.obj.visible = false;
    this.hideP1TempleExtras(true);
    this.hazardBatch.mesh.visible = false;
    this.dartBatch.mesh.visible = false;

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

    // Stamp sheer sky-drop pit around the T-shaped Clifftop Altar (ONLY dryRects are walkable!)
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
    cw.altarLight.intensity = 3.8;

    this.volClouds.worldOffset.set(0, 0, 0);
    this.volClouds.cfg.mode = 2;
    this.volClouds.cfg.cloudY = -4.2;
    this.volClouds.cfg.punchAmt = 0;
    this.volClouds.cfg.breakout = 0;
    this.volClouds.cfg.fireGlow = 0.92;
    this.volClouds.cfg.duskRim = 0.55;
    this.volClouds.cfg.skyMood = 2;
    this.volClouds.cfg.stars = 0.65;
    this.volClouds.cfg.opacity = 1.0;
    this.setMoodState('p2');

    followShadow(0, 0);
    lightFocus.set(0, 0, 0);
  }

  /** Called from TempleSetpiece.snapToGround() when Shi Lei dies — restores ground temple courtyard cleanly for execution & Han Yue wall vault! */
  restoreGroundForDescent() {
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

  private evalChaseCamFrame(t: number): { base: [number, number, number]; look: [number, number, number]; fov: number } {
    const h = this.camHeroAnchor;
    const Y4 = P2_TEMPLE_OFFSET_Y;
    const Z4 = P2_TEMPLE_OFFSET_Z;

    // Zone 1 & Zone 2 & Zone 3: Heroic LOW-TO-HIGH UPWARD PURSUIT CAMERA trailing behind (+Z) looking UP & NORTH (-Z) toward Shi Lei & storm clouds!
    if (t < 0.85) {
      return {
        base: [0.0, 2.35, 7.6],
        look: [0.2, 2.8, -8.0],
        fov: 52,
      };
    }
    if (t < T_ALTAR_ARRIVE) {
      const slideK = t >= 2.95 && t <= 4.30 ? Math.sin(clamp01((t - 2.95) / 1.35) * Math.PI) : 0;
      const cliffLift = t >= 14.20 && t <= 16.40 ? Math.sin(clamp01((t - 14.20) / 2.20) * Math.PI) * 1.45 : 0;
      const sideBias = Math.max(-1.65, Math.min(1.65, -h.x * 0.22 + (1 - Math.min(1, Math.abs(h.x) / 3.0)) * 1.15));
      // Smooth low-to-high upward pursuit camera (dips cleanly under crossbeam at 3.0..4.3s & cranes over south cliff lip at 14.2..16.4s!)
      return {
        base: [h.x + sideBias, h.y + 1.85 - slideK * 0.68 + cliffLift, h.z + 5.65],
        look: [h.x * 0.85, h.y + 2.35 - slideK * 0.30 + cliffLift * 0.45, h.z - 8.2],
        fov: 58 + slideK * 5,
      };
    }
    if (t < T_FREEZE_START) {
      // Polar exterior sweep cleanly along the South-Southwest altar rim (NEVER crossing through hero!) framing Aerial Lightning Reversal (雷返)!
      const u = smooth((t - T_ALTAR_ARRIVE) / (T_FREEZE_START - T_ALTAR_ARRIVE));
      return {
        base: [lerp(h.x + 1.15, -0.8, u), lerp(Y4 + 2.0, Y4 + 1.78, u), lerp(Z4 + 6.4, Z4 + 8.4, u)],
        look: [lerp(0.0, 0.0, u), lerp(Y4 + 2.4, Y4 + 1.95, u), lerp(Z4 - 5.0, Z4 - 3.6, u)],
        fov: lerp(56, 48, u),
      };
    }
    // Iconic Freeze Frame (19.65..20.95s): low angle framing BOTH Liu Bai & Shi Lei (5.44m standoff) atop the sheer Clifftop Sky-Altar with moonlit volumetric cloud sea & thunderheads filling the sky!
    const fu = clamp01((t - T_FREEZE_START) / (T_FREEZE_END - T_FREEZE_START));
    return {
      base: [lerp(-0.8, -0.4, fu), lerp(Y4 + 1.78, Y4 + 1.72, fu), lerp(Z4 + 8.4, Z4 + 7.8, fu)],
      look: [0.0, Y4 + 1.95, Z4 - 3.8],
      fov: lerp(48, 46.5, fu),
    };
  }

  private startCineShot() {
    const H = () => this.camHeroAnchor;
    const focusHeroBox = () => {
      const h = H();
      return { min: [h.x - 1.8, h.y - 0.3, h.z - 2.0] as const, max: [h.x + 1.8, h.y + 2.7, h.z + 2.0] as const, margin: 0.14 };
    };
    const focusAltarBox = () => ({
      min: [-4.4, P2_TEMPLE_OFFSET_Y - 0.3, P2_TEMPLE_OFFSET_Z - 3.6] as const,
      max: [ 4.4, P2_TEMPLE_OFFSET_Y + 3.0, P2_TEMPLE_OFFSET_Z + 2.4] as const,
      margin: 0.16,
    });
    const cb = () => this.evalChaseCamFrame(this.shiftT).base;
    const cl = () => this.evalChaseCamFrame(this.shiftT).look;

    const knots: CineShotKnot[] = [
      { t: 0.00, base: cb, look: cl, fov: 52, hold: true, lens: { focusBox: focusHeroBox, aperture: 0.22, bgScale: 0.24, exposure: 0.94, halation: 0.28, grain: 0.12, vignette: 0.20, speedBlur: 0, letterbox: 0.5 } },
      { t: 0.45, base: cb, look: cl, fov: 54, lens: { focusBox: focusHeroBox, aperture: 0.34, bgScale: 0.28, exposure: 0.90, halation: 0.36, grain: 0.14, vignette: 0.24, speedBlur: 0.12, letterbox: 1.0 } },
      { t: 3.40, base: cb, look: cl, fov: 63, lens: { focusBox: focusHeroBox, aperture: 0.38, bgScale: 0.32, exposure: 0.92, halation: 0.38, grain: 0.14, vignette: 0.26, speedBlur: 0.32, letterbox: 1.0 } },
      { t: 9.20, base: cb, look: cl, fov: 58, lens: { focusBox: focusHeroBox, aperture: 0.34, bgScale: 0.26, exposure: 0.92, halation: 0.36, grain: 0.14, vignette: 0.24, speedBlur: 0.22, letterbox: 1.0 } },
      { t: 14.00, base: cb, look: cl, fov: 60, lens: { focusBox: focusHeroBox, aperture: 0.38, bgScale: 0.30, exposure: 0.88, halation: 0.42, grain: 0.16, vignette: 0.28, speedBlur: 0.28, letterbox: 1.0 } },
      { t: T_REVERSAL_START, base: cb, look: cl, fov: 52, lens: { focusBox: focusAltarBox, aperture: 0.30, bgScale: 0.20, exposure: 0.96, halation: 0.38, grain: 0.13, vignette: 0.22, speedBlur: 0.04, letterbox: 1.0 } },
      { t: T_FREEZE_START, base: cb, look: cl, fov: 48, hold: true, lens: { focusBox: focusAltarBox, aperture: 0.24, bgScale: 0.14, exposure: 1.00, halation: 0.26, grain: 0.12, vignette: 0.18, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T_FREEZE_END, base: cb, look: cl, fov: 46.5, hold: true, lens: { focusBox: focusAltarBox, aperture: 0.22, bgScale: 0.14, exposure: 1.00, halation: 0.24, grain: 0.12, vignette: 0.16, speedBlur: 0.0, letterbox: 1.0 } },
      { t: T2_SHIFT_DUR, base: 'normal', look: 'normal', fov: 'normal', hold: true, lens: { aperture: 0, bgScale: 0, exposure: 1.0, halation: 0, grain: 0, vignette: 0, speedBlur: 0, letterbox: 0 } },
    ];

    const impulses: CineShotImpulse[] = [
      { kind: 'shockwave', at: 0.72, dur: 0.48, x: 0.50, y: 0.46, r0: 0.04, r1: 1.08, width: 0.08, amp: 0.050 },
      { kind: 'shockwave', at: 18.05, dur: 0.56, x: 0.50, y: 0.48, r0: 0.04, r1: 1.18, width: 0.09, amp: 0.058 },
      { kind: 'flare',     at: 18.05, dur: 0.46, anamorphic: 0.80, anamorphicY: 0.48, halationBoost: 0.32, chroma: 0.24 },
    ];
    this.cineShot.start(knots, { impulses, skipAfter: 0.45, driveLens: true, holdUi: true });
  }

  start(qteMode: SetpieceQteMode) {
    if (this.shifted || this.active) return;
    this.active = true;
    this.shiftT = 0;
    this.frozenShiftT = null;
    this.chosenBranch = this.forcedBranch ?? 'left';
    this.branchLocked = this.forcedBranch !== null;
    this.branchMashCleared = 0;
    this.reversalMashCount = 0;
    this.hurtTimer = 0;
    this.actionSlashTimer = 0;
    this.fxMask = 0;
    this.activeDarts = [];
    this.heroCtrl.reset();
    this.bossCtrl.reset();
    this.ensureWorldBuilt();
    this.resetBranchTargets();
    this.pendingCameraCut = true;

    this.host.hideBossBanner?.();
    this.host.onShiftStart?.();
    this.host.setHeroInv(35);

    // 9 High-Density Skyward Beats (13 tactile presses across 4 clusters, dynamically adapting branch button L vs J!)
    const branchFirst: SetpieceQteBeat = {
      id: 'temple_branch_move',
      at: 7.05,
      btn: this.chosenBranch === 'left' ? 'jump' : 'dash',
      kind: 'tap',
      slowScale: 0.68,
      window: 0.68,
      color: this.chosenBranch === 'left' ? 0xffe068 : 0xff9a38,
      onHit: () => {
        const hp = this.camHeroAnchor;
        if (this.chosenBranch === 'left') {
          cue('bell', 1.0);
          fxRing(V3(-7.5, 11.9, -50.5), 0xffe068, 4.2, { life: 0.50, width: 0.24, fill: 0.08 });
        } else {
          cue('dash', 0.95);
        }
        fxSparks(hp.clone().add(V3(0, 0.8, 0)), 0xffe070, 12, 4.6, { life: 0.28 });
        shake(0.20 * TUNE.shake);
      },
      onMiss: () => this.triggerMissHurt(),
    };
    const branchMash: SetpieceQteBeat = {
      id: 'temple_branch_mash',
      at: 8.65,
      btn: this.chosenBranch === 'left' ? 'special' : 'attack',
      kind: 'mash',
      mashTarget: 3,
      slowScale: 0.66,
      window: 1.15,
      color: this.chosenBranch === 'left' ? 0xffe478 : 0xc8b4ff,
      onMashStep: (step) => this.onBranchMashStep(step),
      onMiss: () => this.triggerMissHurt(),
    };
    this.branchBeatsRef = { first: branchFirst, mash: branchMash };

    if (this.qte) {
      this.qte.start(
        [
          // Zone 1: Burning Temple Roof Ridge Ascent
          {
            id: 'temple_censer_leap',
            at: 1.90,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.66,
            window: 0.68,
            color: 0x9cf8d8,
            onHit: () => this.quickHitFx('jump'),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_beam_slide',
            at: 2.98,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.66,
            window: 0.68,
            color: 0x74d8ff,
            onHit: () => this.quickHitFx('dash'),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_fork_leap',
            at: 4.38,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.66,
            window: 0.68,
            color: 0x9cf8d8,
            onHit: () => this.quickHitFx('jump'),
            onMiss: () => this.triggerMissHurt(),
          },
          // Zone 2: Dynamic Left (Bell + L×3 Darts) OR Right (Ridge + J×3 Deflects) Branch!
          branchFirst,
          branchMash,
          {
            id: 'temple_rejoin_leap',
            at: 11.08,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.66,
            window: 0.68,
            color: 0x9cf8d8,
            onHit: () => this.quickHitFx('jump'),
            onMiss: () => this.triggerMissHurt(),
          },
          // Zone 3: Volumetric Thundercloud Ceiling Punch-Through
          {
            id: 'temple_cloud_step',
            at: 13.42,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.66,
            window: 0.68,
            color: 0xb8dcff,
            onHit: () => this.quickHitFx('jump'),
            onMiss: () => this.triggerMissHurt(),
          },
          {
            id: 'temple_cloud_break',
            at: 15.05,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.66,
            window: 0.68,
            color: 0xc8b4ff,
            onHit: () => this.quickHitFx('dash'),
            onMiss: () => this.triggerMissHurt(),
          },
          // Zone 4: Iconic Aerial Lightning Reversal (雷返 J × 3 Mash!)
          {
            id: 'temple_lightning_reversal',
            at: 16.65,
            btn: 'attack',
            kind: 'mash',
            mashTarget: 3,
            slowScale: 0.36,
            window: 1.30,
            color: 0xffe478,
            onMashStep: (step) => this.onReversalMashStep(step),
            onMiss: () => this.triggerMissHurt(),
          },
        ],
        {
          seenKey: 'temple_t2_ascent',
          slowScale: 0.52,
          hitstopDur: 0,
          defaultWindow: 0.68,
          firstWindow: 0.96,
          skipAfter: 0.45,
          missDamage: 3,
          onVibrate: this.host.onVibrate,
          onMissDamage: this.host.onQteMissDamage,
          onComplete: this.host.onQteComplete,
        },
      );
      if (qteMode !== null) this.qte.setDebugMode(qteMode);
    }

    this.host.setHeroScriptPose(() => {
      const ha = this.host.heroActor();
      if (ha) this.applyHeroPose(ha, this.lastHeroSample, this.shiftT, this.frozenShiftT !== null);
    });

    this.startCineShot();
    this.host.onBossShout?.('cangtian', 1.3);
    cue('spThunderNear', 0.95);
    shake(0.32 * TUNE.shake);
  }

  private resetBranchTargets() {
    if (!this.chaseWorld) return;
    for (const c of this.chaseWorld.leftChimes) c.visible = true;
    for (const p of this.chaseWorld.rightPillars) p.visible = true;
  }

  private quickHitFx(kind: 'jump' | 'dash') {
    const p = this.camHeroAnchor;
    dustBlocks(p.clone().add(V3(0, 0.08, 0)), 7);
    fxSparks(p.clone().add(V3(0, 0.75, 0)), kind === 'jump' ? 0x9cf8d8 : 0xb8dcff, 10, 4.4, { life: 0.26 });
    fxAfterimage(p, 1.65, kind === 'jump' ? 0x9cf8d8 : 0xc8b4ff, { life: 0.22 });
    cue(kind, 0.92);
    shake(0.16 * TUNE.shake);
  }

  private triggerMissHurt() {
    this.hurtTimer = 0.28;
    fxSparks(this.camHeroAnchor.clone().add(V3(0, 1.0, 0)), 0xd0a8ff, 12, 4.6, { life: 0.30 });
    cue('hurt', 0.85);
    shake(0.26 * TUNE.shake);
  }

  private onBranchMashStep(step: number) {
    this.branchMashCleared = Math.max(this.branchMashCleared, step);
    this.actionSlashTimer = 0.24;
    const idx = Math.min(2, Math.max(0, step - 1));
    const hp = this.camHeroAnchor.clone().add(V3(0, 1.15, 0));

    if (this.chosenBranch === 'left') {
      // Left Branch: Ranged Willow-Leaf Dart (L) shatters Glowing Sky Thunder-Chime idx!
      const tp = LEFT_CHIME_POS[idx];
      const tgt = V3(tp[0], tp[1], tp[2]);
      this.activeDarts.push({ from: hp, to: tgt, t: 0, dur: 0.18 });
      if (this.chaseWorld?.leftChimes[idx]) this.chaseWorld.leftChimes[idx].visible = false;
      fxFlare(tgt, 0xffe478, 3.2, 0.32);
      fxRing(tgt, 0xffe068, 3.6, { life: 0.42, width: 0.22, fill: 0.08 });
      fxSparks(tgt, 0xfff0a0, 18, 6.2, { life: 0.38 });
      cue('dartThrow', 0.95);
      cue('bell', 0.95);
      shake(0.24 * TUNE.shake);
    } else {
      // Right Branch: Blade Deflect (J) reflects incoming Lightning Lance straight back into Ritual Pillar idx!
      const tp = RIGHT_PILLAR_POS[idx];
      const tgt = V3(tp[0], tp[1], tp[2]);
      this.lightning.strike({ from: hp, to: tgt, thickness: 0.24, branches: 2, restrikes: 2, screenFlash: false, sound: false, seed: 700 + step * 31 });
      if (this.chaseWorld?.rightPillars[idx]) this.chaseWorld.rightPillars[idx].visible = false;
      slashArc.scaledLine({
        a: hp.clone().add(V3(-1.2, -0.3, -0.8)),
        b: hp.clone().add(V3( 1.2,  0.4, -2.1)),
        palette: 'iai',
        cubeSize: 0.24,
        life: 0.28,
        hdrMul: 1.45,
      });
      fxFlare(tgt, 0xdcc8ff, 3.4, 0.34);
      fxChips(tgt, [0x6c6a64, 0xc8b4ff, 0xffe070], 10);
      cue('parry', 0.96);
      cue('spBoltSplit', 0.92);
      shake(0.28 * TUNE.shake);
    }
  }

  private onReversalMashStep(step: number) {
    this.reversalMashCount = Math.max(this.reversalMashCount, step);
    this.actionSlashTimer = 0.28;
    const hp = this.camHeroAnchor.clone().add(V3(0, 1.35, 0));
    const bp = evalBossT2Route(this.shiftT, this.reversalMashCount);
    const bossPt = V3(bp.x, bp.y + 1.45, bp.z);
    const isFinal = step >= 3;

    // Redirect full sky lightning bolt directly from Liu Bai's katana into Shi Lei!
    this.lightning.strike({
      from: hp,
      to: bossPt,
      thickness: isFinal ? 0.36 : 0.24,
      branches: isFinal ? 4 : 2,
      restrikes: isFinal ? 3 : 2,
      screenFlash: isFinal,
      flashStrength: isFinal ? 0.65 : 0,
      sound: false,
      lightIntensity: isFinal ? 16.0 : 10.0,
      seed: 900 + step * 47,
    });
    slashArc.scaledLine({
      a: hp.clone().add(V3(-1.1, -0.4, 0.4)),
      b: bossPt.clone().add(V3(0.4, 0.3, -0.2)),
      palette: 'iai',
      cubeSize: isFinal ? 0.30 : 0.22,
      life: isFinal ? 0.42 : 0.26,
      hdrMul: 1.5,
    });
    fxSparks(bossPt, 0xfff0a8, isFinal ? 28 : 14, isFinal ? 7.2 : 5.2, { life: isFinal ? 0.48 : 0.28 });
    fxRing(bossPt, isFinal ? 0xffe478 : 0xc8b4ff, isFinal ? 4.8 : 2.2, { life: isFinal ? 0.48 : 0.28, width: 0.26, fill: 0.08 });
    if (isFinal) {
      hitstop(0.04);
      fxFlare(bossPt, 0xfff0a8, 4.2, 0.36);
      this.host.onBossShout?.('huangtian', 1.4);
      cue('ultSlash', 1.0);
      cue('spBoltSplit', 1.0);
      cue('spThunderNear', 0.95);
      shake(0.52 * TUNE.shake);
    } else {
      cue('parry', 0.95);
      cue('spArcZap', 0.90);
      shake(0.24 * TUNE.shake);
    }
  }

  private updateDynamicHazardsAndFx(t: number, dt: number) {
    // 1) Swing the Giant Bronze Temple Bell gently on the Left Branch
    if (this.chaseWorld) {
      this.chaseWorld.swingingBell.rotation.z = Math.sin(t * 2.4) * 0.14;
      this.chaseWorld.swingingBell.rotation.x = Math.cos(t * 1.9) * 0.08;
    }

    // 2) Hair's-breadth gravity-slam hazards (1-DC DriftingBrickBatch)
    this.hazardBatch.reset();
    // (A) Zone 1 Cracked Burning Temple Bronze Censer @ z = -11.5 (top = 0.56m -> hero vaults cleanly at 1.92..2.48s with >= +0.85m clearance!)
    if (t >= 0.60 && t <= 3.20) {
      const baseY = templeZone1FloorY(-11.5);
      this.hazardBatch.pushTilted(0.0, baseY + 0.24, -11.5, 1.28, 0.22, 0.56, 0, 0, 0, 0x3e4e3a, 0x5a6c50, 0x1e261c);
      this.hazardBatch.pushTilted(0.0, baseY + 0.48, -11.5, 1.08, 0.08, 0.42, 0, 0, 0, 0xd86018, 0xffaa38, 0x702808);
    }
    // (B) Zone 1 ★ Plummeting Sculpted Charred Han Roof Ridge Beam @ z = -20.5 on LEVEL terrace (shatters behind Liu Bai at t=3.92s!)
    if (t >= 2.35 && t <= 3.92) {
      const baseY = templeZone1FloorY(-20.5);
      const f = clamp01((t - 2.68) / 0.70);
      const drop = f * f;
      const beamCenterY = lerp(baseY + 5.8, baseY + 2.50, drop);
      const tilt = lerp(-0.16, 0, drop);
      // Multi-part charred Han temple timber architrave + stepped grey tile eaves cap + 斗拱 wood brackets (exact 2.02m bottom!)
      this.hazardBatch.pushTilted(0.0, beamCenterY - 0.16, -20.5, 4.1, 0.32, 0.48, 0, tilt, 0, 0x382820, 0x5c3e2c, 0x1c1410);
      this.hazardBatch.pushTilted(0.0, beamCenterY + 0.24, -20.5, 4.3, 0.20, 0.76, 0, tilt, 0, 0x42444c, 0x626670, 0x22242a);
      this.hazardBatch.pushTilted(0.0, beamCenterY + 0.46, -20.5, 3.8, 0.14, 0.50, 0, tilt, 0, 0x32343a, 0x525660, 0x1a1c22);
      for (const bx of [-2.4, 0.0, 2.4]) {
        this.hazardBatch.pushTilted(bx, beamCenterY - 0.18, -20.5, 0.34, 0.22, 0.62, 0, tilt, 0, 0x6a2b21, 0x94402e, 0x321410);
      }
      // Carved crimson lacquer columns on stepped stone plinths framing ±3.9m terrace edge!
      for (const sx of [-3.9, 3.9]) {
        this.hazardBatch.pushTilted(sx, baseY + 0.24, -20.5, 0.56, 0.24, 0.60, 0, 0, 0, 0x6c6a64, 0x8e8b84, 0x3e3c38);
        this.hazardBatch.pushTilted(sx, baseY + 1.16, -20.5, 0.34, 0.72, 0.38, 0, 0, 0, 0x7c3224, 0x9c4632, 0x3e1812);
        this.hazardBatch.pushTilted(sx, baseY + 1.92, -20.5, 0.54, 0.14, 0.56, 0, 0, 0, 0x4a3828, 0x6a5039, 0x261c14);
      }
      if (t >= 3.38 && !(this.fxMask & 1)) {
        this.fxMask |= 1;
        fxSparks(V3(0, baseY + 0.5, -20.5), 0xffb848, 16, 5.2, { life: 0.36 });
        cue('spRoofCrash', 0.90);
        shake(0.32 * TUNE.shake);
      }
    }
    // (C) Right Branch Sculpted 3-Part Blazing Charred Pagoda Rafter @ x = +8.6, z = -51.5, t = 7.45s!
    if (this.chosenBranch === 'right' && t >= 6.45 && t <= 8.40) {
      const f = clamp01((t - 6.75) / 0.70);
      const y = lerp(18.5, 12.6, f * f);
      // Charred main timber beam + tilted Han dark tile eaves cap + glowing ember belly (NO plain yellow box!)
      this.hazardBatch.pushTilted(8.6, y,        -51.5, 0.65, 0.34, 1.90, 0.14, 0, 0.18, 0x2c201a, 0x543628, 0x16100e);
      this.hazardBatch.pushTilted(8.6, y + 0.38, -51.5, 0.92, 0.14, 2.02, 0.14, 0, 0.18, 0x383c42, 0x525862, 0x1e2228);
      this.hazardBatch.pushTilted(8.6, y - 0.12, -51.5, 0.38, 0.14, 1.45, 0.14, 0, 0.18, 0xd86018, 0xffa838, 0x8a3208);
    }
    this.hazardBatch.commit();
    this.hazardBatch.mesh.visible = t >= 0.60 && t <= 8.50;

    // 3) Gleaming Willow-Leaf Dart Trails (Left Branch L×3 shots!)
    this.dartBatch.reset();
    for (let i = this.activeDarts.length - 1; i >= 0; i--) {
      const d = this.activeDarts[i];
      d.t += dt;
      const u = clamp01(d.t / d.dur);
      const px = lerp(d.from.x, d.to.x, u);
      const py = lerp(d.from.y, d.to.y, u);
      const pz = lerp(d.from.z, d.to.z, u);
      this.dartBatch.push(px, py, pz, 0.10, 0.10, 0.95, 0xfff6c4);
      this.dartBatch.push(px, py, pz + 0.75, 0.06, 0.06, 0.65, 0xffe068);
      if (d.t >= d.dur) this.activeDarts.splice(i, 1);
    }
    this.dartBatch.commit();
    this.dartBatch.mesh.visible = this.activeDarts.length > 0;

    // 4) Iconic sky-bolt strikes during Omen, Cloud Punch-Through, and Altar Reversal!
    const fireBoltOnce = (bit: number, from: THREE.Vector3, to: THREE.Vector3) => {
      if (this.fxMask & (1 << bit)) return;
      this.fxMask |= (1 << bit);
      this.lightning.strike({ from, to, thickness: 0.30, branches: 3, restrikes: 2, screenFlash: false, sound: false, lightIntensity: 14.0, seed: 300 + bit * 53 });
      this.volClouds.flashAt(to.x, to.y + 4, to.z, 2.2, 58, 0.24);
      cue('spThunderMid', 0.88);
      shake(0.28 * TUNE.shake);
    };
    if (t >= 0.70) fireBoltOnce(2, V3(0.8, 22, -8.8), V3(0.8, 0.2, -8.8));
    if (t >= 13.80) fireBoltOnce(3, V3(-4.0, 38, -94), V3(-1.0, 21.5, -90));
    if (t >= 15.10) fireBoltOnce(4, V3(4.5, 42, -104), V3(1.5, 24.5, -100));
    if (t >= 16.55) fireBoltOnce(5, V3(1.4, P2_TEMPLE_OFFSET_Y + 22, P2_TEMPLE_OFFSET_Z - 3.6), V3(1.4, P2_TEMPLE_OFFSET_Y + 3.0, P2_TEMPLE_OFFSET_Z - 3.6));
  }

  private applyHeroPose(hero: BattleActor, r: TempleT2RouteSample, t: number, instant: boolean) {
    if (hero.act) { hero.act.cancel(); hero.act = null; }
    hero.body.scale.set(1, 1, 1);
    hero.off.set(0, 0, 0);
    hero.root.visible = true;
    hero.home.set(r.x, 0, r.z);
    hero.root.position.set(r.x, 0, r.z);

    let clipId = 't2_sprint';
    let blendDur = 0.04;
    if (r.mode === 'pushoff') {
      clipId = 't2_pushoff'; blendDur = 0.07;
      sampleCineTrack(hero, CHASE_PUSHOFF_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'slide') {
      clipId = 't2_slide'; blendDur = 0.04;
      sampleCineTrack(hero, TEMPLE_DEEP_SLIDE_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'leap') {
      clipId = 't2_leap'; blendDur = 0.04;
      sampleCineTrack(hero, CHASE_PARAPET_LEAP_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'reversal') {
      clipId = 't2_reversal'; blendDur = 0.05;
      sampleCineTrack(hero, TEMPLE_REVERSAL_TRACK, clamp01(r.modeU), this.heroWork);
    } else if (r.mode === 'standoff') {
      clipId = 't2_standoff'; blendDur = 0.07;
      sampleCineTrack(hero, TEMPLE_REVERSAL_TRACK, 1.0, this.heroWork);
    } else {
      sampleZeroSlipSprint(hero, r.dist, r.speed, { strideM: 2.20, duty: 0.32, curv: 0 }, this.heroWork);
    }

    if (this.actionSlashTimer > 0 && r.mode !== 'slide') {
      overlayRunningSlash(this.heroWork, 1.0 - this.actionSlashTimer / 0.28);
    }
    if (this.hurtTimer > 0 && r.mode !== 'slide') {
      overlayRunningHurt(this.heroWork, 1.0 - this.hurtTimer / 0.28);
    }

    this.heroWork.bodyPos[1] += r.y;
    this.heroWork.yaw = r.yaw;
    applyBreathOverlay(this.heroWork, t, { amp: r.mode === 'standoff' ? 1.15 : 0.65, sway: r.mode === 'standoff' ? 0.22 : 0 });

    const exitStart = T2_SHIFT_DUR - 0.35;
    const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
    this.heroCtrl.apply(hero, clipId, this.heroWork, t, {
      blendDur,
      exitWeight,
      instant,
      clothEnv: { wind: V3(1.4, -1.2, 4.2), updraft: r.airborne ? 2.8 : 1.4, airborne: r.airborne, gustAmp: 1.5 },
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
    // Park minions strictly on the far South Sky-Bridge Tail (>= 12m from center standoff!)
    const tail: ReadonlyArray<readonly [number, number]> = [[0, 12.6], [-2.8, 13.0], [2.8, 13.0], [0, 13.6]];
    for (let i = 0; i < ms.length; i++) {
      const [ax, az] = tail[i % tail.length];
      ms[i].pos.set(ax, 0, az);
      ms[i].a.place(ms[i].pos, 0);
    }
  }

  private updateVisuals(t: number, dt: number, qteInput?: SetpieceQteInputSnap) {
    // Live Left/Right Branch Choice during 5.20..6.30s! (move.x < -0.2 -> Left Bell/Darts; move.x > +0.2 -> Right Ridge/Deflects!)
    if (!this.branchLocked && t >= T_FORK_START && t < T_FORK_LOCK && qteInput) {
      if (qteInput.move.x < -0.22) this.chosenBranch = 'left';
      else if (qteInput.move.x > 0.22) this.chosenBranch = 'right';
    }
    if (!this.branchLocked && t >= T_FORK_LOCK) {
      this.branchLocked = true;
      if (this.branchBeatsRef) {
        this.branchBeatsRef.first.btn = this.chosenBranch === 'left' ? 'jump' : 'dash';
        this.branchBeatsRef.first.color = this.chosenBranch === 'left' ? 0xffe068 : 0xff9a38;
        this.branchBeatsRef.mash.btn = this.chosenBranch === 'left' ? 'special' : 'attack';
        this.branchBeatsRef.mash.color = this.chosenBranch === 'left' ? 0xffe478 : 0xc8b4ff;
      }
    }

    this.applyContinuousVisibility(t);
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (this.actionSlashTimer > 0) this.actionSlashTimer = Math.max(0, this.actionSlashTimer - dt);

    const hr = evalHeroT2Route(t, this.chosenBranch);
    this.lastHeroSample = hr;
    this.camHeroAnchor.set(hr.x, hr.y, hr.z);

    followShadow(hr.x, hr.z);
    lightFocus.set(hr.x, hr.y, hr.z);

    // Synchronize VolumetricCloudSystem seamlessly through Storm Ascent -> Dark Cloud Punch-Through -> Moonlit Cloud Sea!
    this.volClouds.worldOffset.set(hr.x * 0.25, hr.y, hr.z);
    if (t < 12.40) {
      this.volClouds.cfg.mode = 0;
      this.volClouds.cfg.cloudY = lerp(24.0, 2.5, clamp01(t / 12.40));
      this.volClouds.cfg.punchAmt = 0;
      this.volClouds.cfg.breakout = 0;
      this.volClouds.cfg.skyMood = 0;
      this.volClouds.cfg.stars = 0.15;
      this.setMoodState('omen');
    } else if (t < 15.80) {
      // Dramatic Volumetric Thundercloud Punch-Through!
      const pu = clamp01((t - 12.40) / 3.40);
      this.volClouds.cfg.mode = 0;
      this.volClouds.cfg.cloudY = lerp(2.5, -6.0, pu);
      this.volClouds.cfg.punchAmt = Math.sin(pu * Math.PI);
      this.volClouds.cfg.breakout = smooth((pu - 0.55) / 0.45);
      this.volClouds.cfg.skyMood = lerp(0.5, 1.5, pu);
      this.volClouds.cfg.stars = lerp(0.15, 0.50, pu);
      this.setMoodState('cloud');
    } else {
      // Burst out above the glowing Moonlit Volumetric Cloud Sea onto the Clifftop Sky-Altar!
      this.volClouds.cfg.mode = t >= T_FREEZE_END ? 2 : 1;
      this.volClouds.cfg.cloudY = t >= T_FREEZE_END ? -4.2 : -9.5;
      this.volClouds.cfg.punchAmt = 0;
      this.volClouds.cfg.breakout = 0;
      this.volClouds.cfg.fireGlow = 0.92;
      this.volClouds.cfg.duskRim = 0.58;
      this.volClouds.cfg.skyMood = 2;
      this.volClouds.cfg.stars = 0.65;
      this.volClouds.cfg.opacity = 1.0;
      this.setMoodState('p2');
    }

    const hp = this.host.heroPos();
    hp.set(hr.x, 0, hr.z);
    const ha = this.host.heroActor();
    if (ha) {
      ha.home.set(hr.x, 0, hr.z);
      ha.root.position.set(hr.x, 0, hr.z);
      ha.yaw = hr.yaw;
      ha.root.rotation.y = hr.yaw;
      if (this.frozenShiftT !== null) this.applyHeroPose(ha, hr, t, true);
    }

    const br = evalBossT2Route(t, this.reversalMashCount);
    this.placeBossAt(br.x, br.y, br.z, br.yaw);
    const ba = this.host.bossActor();
    if (ba) {
      if (ba.act) { ba.act.cancel(); ba.act = null; }
      ba.body.scale.set(1, 1, 1);
      ba.off.set(0, 0, 0);
      ba.root.visible = true;
      sampleCineTrack(ba, br.standoff ? SHILEI_STANDOFF_TRACK : SHILEI_ASCEND_TRACK, br.standoff ? 0 : (t * 0.85) % 1.0, this.bossWork);
      this.bossWork.yaw = br.yaw;
      applyBreathOverlay(this.bossWork, t + 0.5, { amp: 0.95 });
      const exitStart = T2_SHIFT_DUR - 0.35;
      const exitWeight = t < exitStart ? 1.0 : 1.0 - smooth((t - exitStart) / 0.35);
      this.bossCtrl.apply(ba, br.standoff ? 'shilei_standoff' : 'shilei_ascend', this.bossWork, t, {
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
    this.updateVisuals(this.shiftT, Math.max(0.001, simDt), qteInput);

    if (this.frozenShiftT == null && this.shiftT >= T2_SHIFT_DUR) {
      this.finishClean(false);
      return true;
    }
    return false;
  }

  private finishClean(skipped: boolean) {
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
        base: V3(ex, P2_TEMPLE_OFFSET_Y + ly + dy, ez - 0.8 + dz + P2_TEMPLE_OFFSET_Z),
        look: V3(ex, P2_TEMPLE_OFFSET_Y + ly, ez - 0.8 + P2_TEMPLE_OFFSET_Z),
        fov: normal.fov,
      };
    }
    return this.cineShot.camPose(normalForShot, (cam, ct) => {
      if (ct >= 0.45 && ct <= T_FREEZE_END) cam.fov = cf.fov;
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
      branch: this.chosenBranch,
      branchMashCleared: this.branchMashCleared,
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
