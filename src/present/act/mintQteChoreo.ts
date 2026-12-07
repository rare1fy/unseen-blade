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
      t: 0.78,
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

// Finale 5-Tap Halberd Blade-Lock Clash (u = 0..1 drives her pushing Yan Hu's giant yue upward and back!)
const MINT_CLASH_LOCK_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.015, head: 0.01, armL: 0.02, armR: 0.02, foreL: 0.03, foreR: 0.03 },
  keys: [
    {
      t: 0.0, // Deep braced low guard absorbing the massive downward halberd slam!
      pose: {
        ground: { hipDrop: 0.36, hipZ: -0.06, footLZ: 0.34, footRZ: -0.34, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.14, -0.24, 0], spine: [0.28, 0.14, -0.04], chest: [0.18, 0.12, -0.04], head: [-0.28, 0.04, 0],
          armL: [-0.96, 0.34, 0.26], foreL: [-0.72, 0, 0],
          armR: [-1.18, -0.28, -0.22], foreR: [-0.66, 0, 0],
        },
        bladeAim: [-0.20, 0.42, -0.68],
      },
    },
    {
      t: 0.55, // Straining forward surging upward as mash taps build!
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.08, footLZ: 0.38, footRZ: -0.36, toeR: 0.24, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.18, -0.14, 0], spine: [0.22, 0.08, 0], chest: [0.12, 0.06, 0], head: [-0.20, 0.02, 0],
          armL: [-1.24, 0.26, 0.22], foreL: [-0.52, 0, 0],
          armR: [-1.42, -0.20, -0.18], foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.14, 0.65, -0.52],
      },
    },
    {
      t: 1.0, // Explosive upward-forward blade burst blowing Yan Hu's halberd skyward!
      pose: {
        ground: { hipDrop: 0.22, hipZ: 0.16, footLZ: 0.40, footRZ: -0.36, toeR: 0.34, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.12, 0.36, 0], spine: [0.16, 0.28, 0.04], chest: [0.10, 0.22, 0.04], head: [-0.16, -0.34, 0],
          armL: [0.24, -0.22, 0.42], foreL: [-0.52, 0, 0],
          armR: [0.18, 0.48, -0.46], foreR: [-0.26, 0, 0],
        },
        bladeAim: [-0.36, -1.78, 0.12],
      },
    },
  ],
};

// Iconic Freeze Frame 3/4 Standoff Guard inside the Annular Molten Crucible
const MINT_STANDOFF_TRACK: CineTrack = {
  keys: [
    {
      t: 0.0,
      pose: {
        ground: { hipDrop: 0.22, hipZ: 0.06, footLZ: 0.28, footRZ: -0.28, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.06, 0.48, 0], spine: [0.16, 0.28, 0.04], chest: [0.06, 0.18, 0.03], head: [-0.12, -0.38, 0],
          armL: [0.20, -0.16, 0.38], foreL: [-0.48, 0, 0],
          armR: [0.24, 0.42, -0.40], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.36, -1.74, 0.10],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.19, hipZ: 0.04, footLZ: 0.26, footRZ: -0.26, splayL: 0.15, splayR: -0.15 },
        rot: {
          hips: [0.05, 0.42, 0], spine: [0.14, 0.24, 0.03], chest: [0.05, 0.16, 0.02], head: [-0.10, -0.34, 0],
          armL: [0.18, -0.14, 0.34], foreL: [-0.50, 0, 0],
          armR: [0.22, 0.38, -0.36], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.36, -1.66, 0.08],
      },
    },
  ],
};

// Yan Hu Boss CineActing Tracks (giant yue weapon bone keeps -Y blade strictly leading forward!)
const YANHU_SMASH_TRACK: CineTrack = {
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

export interface MintHeroPoseState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  dist: number;
  curv: number;
  airborne: boolean;
  mode: 'pushoff' | 'sprint' | 'free' | 'slide' | 'chain_surf' | 'vault' | 'leap' | 'clash' | 'standoff';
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
      fxRing(hitTarget.clone().setY(hitTarget.y + 0.3), 0xffb838, 1.85, { life: 0.28, width: 0.18, fill: 0.06 });
      shake(0.20 * TUNE.shake);
    }
  }

  onChainMashStep(step: number, heroPos: THREE.Vector3) {
    this.chainSlashTimer = 0.24;
    const sign = (step & 1) ? 1 : -1;
    const hitPt = heroPos.clone().add(V3(sign * 0.55, 1.12, 1.55));
    slashArc.scaledLine({
      a: heroPos.clone().add(V3(-sign * 1.25, 0.90, 0.65)),
      b: heroPos.clone().add(V3( sign * 1.25, 1.38, 2.25)),
      palette: step >= 3 ? 'iai' : 'iron',
      cubeSize: step >= 3 ? 0.26 : 0.21,
      life: 0.30,
      hdrMul: 1.45,
    });
    fxSparks(hitPt, 0xffc844, step >= 3 ? 20 : 12, 6.0, { life: 0.34 });
    fxChips(hitPt, [0x4c525e, 0xff8c18, 0xffd24a], step >= 3 ? 10 : 6);
    fxRing(hitPt, 0xffa828, step >= 3 ? 2.4 : 1.6, { life: 0.30, width: 0.20, fill: 0.06 });
    fxAfterimage(heroPos, 1.68, 0xffb838, { life: 0.22 });
    cue(step >= 3 ? 'parry' : 'bladeRing', 0.95);
    shake((step >= 3 ? 0.34 : 0.18) * TUNE.shake);
  }

  onClashMashStep(step: number, total: number, heroPos: THREE.Vector3, bossPos: THREE.Vector3) {
    const mid = heroPos.clone().lerp(bossPos, 0.5).setY(1.25);
    const isFinal = step >= total;
    fxSparks(mid, isFinal ? 0xfff0a0 : 0xffc238, isFinal ? 28 : 14, isFinal ? 7.4 : 5.2, { life: isFinal ? 0.48 : 0.26 });
    fxRing(mid, isFinal ? 0xffe478 : 0xff9a20, isFinal ? 4.2 : 1.7 + step * 0.35, { life: isFinal ? 0.46 : 0.24, width: 0.22, fill: 0.07 });
    if (isFinal) {
      slashArc.scaledLine({
        a: heroPos.clone().add(V3(-0.4, 0.85, -0.5)),
        b: bossPos.clone().add(V3( 0.6, 1.85,  0.4)),
        palette: 'iai',
        cubeSize: 0.28,
        life: 0.42,
        hdrMul: 1.5,
      });
      fxFlare(mid, 0xffe070, 3.8, 0.34);
      fxAfterimage(heroPos, 1.82, 0xffe070, { life: 0.32 });
      cue('ultSlash', 1.0);
      cue('guardBreak', 0.95);
      cue('boom', 0.90);
      shake(0.50 * TUNE.shake);
    } else {
      cue('parry', 0.92);
      cue('bladeRing', 0.85);
      shake(0.20 * TUNE.shake);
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
    hero.home.set(st.x, 0, st.z);
    hero.root.position.set(st.x, 0, st.z);

    let clipId = 'mint_sprint';
    let blendDur = 0.05;
    let airborne = st.airborne;

    if (st.mode === 'pushoff') {
      clipId = 'mint_pushoff';
      blendDur = 0.08;
      sampleCineTrack(hero, CHASE_PUSHOFF_TRACK, clamp01(st.modeU), this.heroWork);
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

    this.heroWork.bodyPos[1] += st.y;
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
    this.heroCtrl.apply(hero, clipId, this.heroWork, t, {
      blendDur,
      exitWeight,
      instant,
      clothEnv: {
        wind: V3(-vx * 1.15 - 1.6, 0.45 + Math.min(0.6, st.speed * 0.06), -vz * 1.15 + 0.8),
        updraft: airborne ? 2.4 : (st.mode === 'clash' ? 3.2 : 1.4),
        airborne,
        gustAmp: 1.3 + st.speed * 0.12,
      },
    });
  }

  applyBossPose(
    boss: BattleActor,
    pos: { x: number; y: number; z: number; yaw: number; mode: 'smash' | 'pursuit' | 'clash' | 'standoff'; u: number; airborne: boolean },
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
    } else if (pos.mode === 'clash') {
      clipId = 'boss_clash';
      blendDur = 0.05;
      sampleCineTrack(boss, YANHU_CLASH_PRESS_TRACK, clamp01(pos.u), this.bossWork);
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
