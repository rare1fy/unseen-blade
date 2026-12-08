// 24c Move Library Pilot: 6 Real-Mocap-Driven Combat Moves (B1..B3 Shi Lei Halberd, H1..H3 Liu Bai Blade)
// + 1 Live Two-Actor Exchange (E1: B3 Lunge Thrust vs H2 Block & Deflect).
//
// Core Iron Rules enforced on EVERY frame:
//   1. Body drives weapon (staggered FK body + hands -> halberd shaft aligns from rear handR through
//      front handL within wrist limit -> offhand IK locks cleanly to shaft grip point within <= 3cm).
//   2. Hard anatomical joint limits clamped & validated every frame via fightChoreo.clampActorJointLimits().
//   3. Zero-slip planted feet pinned in world space via solveLegIKWorldRig(); lifted steps clear >= 0.10m
//      vertically BEFORE horizontal swing and lower vertically AFTER swing.
//   4. Clean reusable MoveSpec format (supports speedScale 0.8..1.3x, arbitrary world origin/yaw, and
//      bounded contact IK <= 0.10m / <= 15 deg during multi-actor exchanges).
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import type { CineBoneName } from './cineActing';
import {
  WEAPON_ANCHORS,
  getWeaponAnchorWorld,
  lockOffhandToWeapon,
  solveArmIKWorld,
  solveLegIKWorldRig,
  clampActorJointLimits,
  validateActorJointLimits,
  resetShoulderProtraction,
  type JointLimitReport,
} from './fightChoreo';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

// ------------------------------------------------------------------ Data Format (Reusable for Full Library & Fights)

export type MoveId = 'B1' | 'B2' | 'B3' | 'H1' | 'H2' | 'H3';
export type ExchangeId = 'E1';
export type LabEntryId = MoveId | ExchangeId;

export type MoveEventKind =
  | 'windup'
  | 'step'
  | 'release'
  | 'contact'
  | 'hitstop'
  | 'spark'
  | 'dust'
  | 'recover';

export interface MoveEvent {
  t: number;
  kind: MoveEventKind;
  duration?: number;
  foot?: 'L' | 'R';
  note?: string;
}

export type MoveEasing = 'smooth' | 'burst' | 'snap' | 'linear';

export interface MoveKey {
  t: number;
  phase: 'stance' | 'windup' | 'burst' | 'follow' | 'recover';
  ease?: MoveEasing;
  rootPos: readonly [number, number, number];
  rootYaw: number;
  footL: readonly [number, number, number];
  footR: readonly [number, number, number];
  plantedL: boolean;
  plantedR: boolean;
  liftL?: number;
  liftR?: number;
  hipDrop: number;
  bones: Partial<Record<CineBoneName, readonly [number, number, number]>>;
  weaponRot?: readonly [number, number, number];
  /** Left hand grip Z along weapon shaft (local m; 2H halberd 0.48..0.80 => 0.52..0.86m world; H2 brace 0.36). */
  offhandShaftZ?: number;
  offhandPole?: readonly [number, number, number];
  intentionalImbalance?: boolean;
  mocapRef?: string;
}

export interface MoveStagger {
  hips: number;
  torso: number;
  head: number;
  arm: number;
  fore: number;
  weapon: number;
}

export interface MoveVerifyMoment {
  t: number;
  label: string;
  mocapKey: string;
}

export interface MoveSpec {
  id: MoveId;
  name: string;
  enName: string;
  actor: 'boss' | 'hero';
  twoHanded: boolean;
  duration: number;
  windupRange: readonly [number, number];
  burstRange: readonly [number, number];
  followRange: readonly [number, number];
  stagger: MoveStagger;
  keys: readonly MoveKey[];
  events: readonly MoveEvent[];
  verifyFrames: readonly MoveVerifyMoment[];
}

export interface ExchangeSpec {
  id: ExchangeId;
  name: string;
  enName: string;
  duration: number;
  bossMove: MoveId;
  heroMove: MoveId;
  bossStartT: number;
  heroStartT: number;
  bossOrigin: readonly [number, number, number];
  bossYaw: number;
  heroOrigin: readonly [number, number, number];
  heroYaw: number;
  contactT: number;
  hitstopSec: number;
  contactBlendWindow: readonly [number, number];
}

// ------------------------------------------------------------------ 6 Pilot Moves (Mocap-Driven Keyframe Tables)

const BODY_BONES: readonly CineBoneName[] = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'shL', 'armL', 'foreL', 'handL',
  'shR', 'armR', 'foreR', 'handR',
];

/**
 * B1: 石雷 · 上步双手过头劈
 * Mocap reference: CMU 80_71 (wood chop overhead -> burst -> bottom) + 135_02 (bow-stance step).
 * Heavy move: windup 11f (0.37s), burst 3.3f (0.11s), follow 6.5f (0.22s), recover 10f (0.33s).
 * Both arms authored in FK so halberd shaft naturally runs from rear handR through front handL!
 */
export const MOVE_B1: MoveSpec = {
  id: 'B1',
  name: 'B1 上步双手过头劈',
  enName: 'B1_overhead_cleave',
  actor: 'boss',
  twoHanded: true,
  duration: 1.14,
  windupRange: [0.08, 0.45],
  burstRange: [0.45, 0.56],
  followRange: [0.56, 0.78],
  stagger: { hips: 0.0, torso: 0.052, head: -0.035, arm: 0.102, fore: 0.165, weapon: 0.175 },
  keys: [
    {
      // Half-side-on polearm guard (left shoulder forward toward +Z, head looking straight +Z!)
      t: 0.00, phase: 'stance',
      rootPos: [0.0, 0, -0.14], rootYaw: -0.58,
      footL: [0.16, 0, 0.12], footR: [-0.20, 0, -0.36],
      plantedL: true, plantedR: true, hipDrop: 0.12,
      bones: {
        hips: [0.10, -0.10, 0], spine: [0.05, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.04, 0.34, 0], head: [-0.04, 0.38, 0],
        armR: [-0.46, 0.12, 0.38], foreR: [-1.14, 0, 0], handR: [0.10, 0.10, 0],
        armL: [-1.22, -0.10, -0.18], foreL: [-0.36, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.64, offhandPole: [0.6, -0.6, -0.2],
      mocapRef: '80_71_ready',
    },
    {
      // Step-in windup: L steps forward +0.30m; both arms lift halberd high along sagittal plane!
      t: 0.28, phase: 'windup', ease: 'smooth',
      rootPos: [0.0, 0, -0.02], rootYaw: -0.66,
      footL: [0.14, 0, 0.40], footR: [-0.20, 0, -0.36],
      plantedL: false, plantedR: true, liftL: 0.16, hipDrop: 0.14,
      bones: {
        hips: [-0.04, -0.12, 0], spine: [-0.08, -0.06, 0], chest: [-0.10, -0.06, 0],
        neck: [0.06, 0.38, 0], head: [0.08, 0.44, 0],
        armR: [-1.68, 0.10, 0.42], foreR: [-0.88, 0, 0], handR: [-0.15, 0.10, 0],
        armL: [-2.18, -0.08, -0.16], foreL: [-0.46, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.62, offhandPole: [0.6, -0.2, 0.6],
      mocapRef: '80_71_f712',
    },
    {
      // Apex overhead cock: front L planted, torso arched back, halberd angled up-back overhead!
      t: 0.45, phase: 'windup', ease: 'smooth',
      rootPos: [0.0, 0, 0.04], rootYaw: -0.74,
      footL: [0.14, 0, 0.40], footR: [-0.20, 0, -0.36],
      plantedL: true, plantedR: true, hipDrop: 0.11,
      bones: {
        hips: [-0.16, -0.14, 0], spine: [-0.16, -0.06, 0], chest: [-0.20, -0.08, 0],
        neck: [0.18, 0.44, 0], head: [0.20, 0.48, 0],
        armR: [-2.28, 0.06, 0.40], foreR: [-1.06, 0, 0], handR: [-0.24, 0.10, 0],
        armL: [-2.56, -0.06, -0.18], foreL: [-0.56, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.62, offhandPole: [0.6, 0.1, 0.7],
      mocapRef: '80_71_f720',
    },
    {
      // Explosive downward cleave burst: hips sink & crunch hard forward along +Z, arms cleave straight down centerline!
      t: 0.56, phase: 'burst', ease: 'burst',
      rootPos: [0.0, 0, 0.10], rootYaw: -0.64,
      footL: [0.14, 0, 0.40], footR: [-0.20, 0, -0.36],
      plantedL: true, plantedR: true, hipDrop: 0.21,
      bones: {
        hips: [0.34, 0.06, 0], spine: [0.26, 0.06, 0], chest: [0.28, 0.06, 0],
        neck: [-0.22, 0.24, 0], head: [-0.22, 0.28, 0],
        armR: [-1.02, 0.10, 0.46], foreR: [-0.16, 0, 0], handR: [0.20, 0.10, 0],
        armL: [-0.88, -0.10, -0.14], foreL: [-0.12, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.62, offhandPole: [0.7, -0.5, 0.2],
      mocapRef: '80_71_f729',
    },
    {
      // Follow-through: halberd head drops straight down in front (~0.25m above floor), rear hand pulls to waist/hip!
      t: 0.78, phase: 'follow', ease: 'smooth',
      rootPos: [0.0, 0, 0.10], rootYaw: -0.62,
      footL: [0.14, 0, 0.40], footR: [-0.20, 0, -0.36],
      plantedL: true, plantedR: true, hipDrop: 0.24,
      bones: {
        hips: [0.40, 0.08, 0], spine: [0.28, 0.08, 0], chest: [0.30, 0.08, 0],
        neck: [-0.26, 0.22, 0], head: [-0.26, 0.26, 0],
        armR: [-0.26, 0.08, 0.36], foreR: [-0.72, 0, 0], handR: [0.36, 0.10, 0],
        armL: [-0.48, -0.10, -0.12], foreL: [-0.14, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.62, offhandPole: [0.6, -0.7, -0.2],
      mocapRef: '80_71_f748',
    },
    {
      // Recover cleanly to guard
      t: 1.14, phase: 'recover', ease: 'smooth',
      rootPos: [0.0, 0, -0.14], rootYaw: -0.58,
      footL: [0.16, 0, 0.12], footR: [-0.20, 0, -0.36],
      plantedL: false, plantedR: true, liftL: 0.16, hipDrop: 0.12,
      bones: {
        hips: [0.10, -0.10, 0], spine: [0.05, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.04, 0.34, 0], head: [-0.04, 0.38, 0],
        armR: [-0.46, 0.12, 0.38], foreR: [-1.14, 0, 0], handR: [0.10, 0.10, 0],
        armL: [-1.22, -0.10, -0.18], foreL: [-0.36, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.64, offhandPole: [0.6, -0.6, -0.2],
      mocapRef: '80_71_ready',
    },
  ],
  events: [
    { t: 0.08, kind: 'windup', note: 'step forward & lift halberd overhead' },
    { t: 0.24, kind: 'step', foot: 'L' },
    { t: 0.45, kind: 'release', note: 'overhead cleave downswing burst' },
    { t: 0.62, kind: 'dust', note: 'heavy cleave follow-through' },
    { t: 0.80, kind: 'recover' },
  ],
  verifyFrames: [
    { t: 0.28, label: '蓄力·上步举戟', mocapKey: 'B1_step_raise' },
    { t: 0.45, label: '顶点·过头反弓', mocapKey: 'B1_overhead' },
    { t: 0.66, label: '发力·立弧下砸', mocapKey: 'B1_burst' },
    { t: 0.80, label: '随势·沉步劈底', mocapKey: 'B1_follow' },
  ],
};

/**
 * B2: 石雷 · 齐颈横扫
 * Mocap reference: CMU 124_07 (baseball swing — hip leads shoulder, level horizontal neck-height arc) & 64_02.
 * Heavy move: windup 11f (0.37s), burst 3.3f (0.11s), follow 7.5f (0.25s), recover 10f (0.35s).
 * Left-to-right horizontal neck sweep: coils body LEFT (+Y, halberd head trailing back-left at neck height),
 * then snaps hips -> chest -> extended arms RIGHT (-Y) so halberd head sweeps a full ~140° flat arc across +Z!
 */
export const MOVE_B2: MoveSpec = {
  id: 'B2',
  name: 'B2 齐颈横扫',
  enName: 'B2_neck_sweep',
  actor: 'boss',
  twoHanded: true,
  duration: 1.18,
  windupRange: [0.08, 0.45],
  burstRange: [0.45, 0.55],
  followRange: [0.55, 0.82],
  stagger: { hips: 0.0, torso: 0.056, head: 0.020, arm: 0.118, fore: 0.175, weapon: 0.185 },
  keys: [
    {
      t: 0.00, phase: 'stance',
      rootPos: [0.0, 0, -0.12], rootYaw: -0.32,
      footL: [0.22, 0, 0.10], footR: [-0.24, 0, -0.32],
      plantedL: true, plantedR: true, hipDrop: 0.12,
      bones: {
        hips: [0.10, -0.06, 0], spine: [0.05, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.04, 0.20, 0], head: [-0.04, 0.22, 0],
        armR: [-0.68, 0.12, 0.36], foreR: [-0.92, 0, 0], handR: [0.10, 0.10, 0],
        armL: [-1.25, -0.10, -0.22], foreL: [-0.42, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.64, offhandPole: [0.6, -0.6, -0.2],
      mocapRef: '124_07_ready',
    },
    {
      // Step forward L + deep coil LEFT (+Y): halberd blade trails cleanly LEFT-BACK at neck height (~1.50m), eyes on +Z!
      t: 0.45, phase: 'windup', ease: 'smooth',
      rootPos: [0.02, 0, -0.02], rootYaw: -0.08,
      footL: [0.24, 0, 0.34], footR: [-0.24, 0, -0.32],
      plantedL: false, plantedR: true, liftL: 0.18, hipDrop: 0.16,
      bones: {
        hips: [0.10, 0.20, 0.03], spine: [0.04, 0.08, 0.02], chest: [0.04, 0.10, 0.02],
        neck: [-0.04, -0.20, 0], head: [-0.04, -0.22, 0],
        armR: [-1.14, -0.08, 0.30], foreR: [-1.20, 0, 0], handR: [0.08, 0.08, 0],
        armL: [-1.42, 0.44, 0.80], foreL: [-0.90, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.64, offhandPole: [0.6, -0.7, -0.2],
      mocapRef: '124_07_f306',
    },
    {
      // Explosive level horizontal neck-height sweep LEFT -> FRONT (+Z) -> RIGHT!
      t: 0.55, phase: 'burst', ease: 'burst',
      rootPos: [-0.02, 0, 0.06], rootYaw: -0.18,
      footL: [0.24, 0, 0.34], footR: [-0.24, 0, -0.32],
      plantedL: true, plantedR: true, hipDrop: 0.18,
      bones: {
        hips: [0.08, -0.18, -0.03], spine: [0.04, -0.09, -0.02], chest: [0.02, -0.11, -0.02],
        neck: [-0.02, 0.28, 0], head: [-0.02, 0.32, 0],
        armR: [-1.52, 0.34, 0.56], foreR: [-0.10, 0, 0], handR: [0.08, 0.08, 0],
        armL: [-1.54, -0.40, -0.86], foreL: [-0.04, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.64, offhandPole: [0.6, -0.6, -0.3],
      mocapRef: '124_07_f336',
    },
    {
      // Heavy follow-through: momentum carries halberd past right front (intentional imbalance!)
      t: 0.82, phase: 'follow', ease: 'smooth',
      rootPos: [-0.04, 0, 0.08], rootYaw: -0.56,
      footL: [0.24, 0, 0.34], footR: [-0.24, 0, -0.32],
      plantedL: true, plantedR: true, hipDrop: 0.19,
      bones: {
        hips: [0.12, -0.30, -0.04], spine: [0.06, -0.16, -0.02], chest: [0.04, -0.22, -0.02],
        neck: [-0.04, 0.44, 0], head: [-0.04, 0.48, 0],
        armR: [-1.36, 0.14, 0.38], foreR: [-0.46, 0, 0], handR: [0.08, 0.08, 0],
        armL: [-1.48, -0.28, -0.54], foreL: [-0.10, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.62, offhandPole: [0.6, -0.6, -0.3],
      intentionalImbalance: true,
      mocapRef: '124_07_f352',
    },
    {
      // Recover cleanly to guard
      t: 1.18, phase: 'recover', ease: 'smooth',
      rootPos: [0.0, 0, -0.12], rootYaw: -0.32,
      footL: [0.22, 0, 0.10], footR: [-0.24, 0, -0.32],
      plantedL: false, plantedR: true, liftL: 0.18, hipDrop: 0.12,
      bones: {
        hips: [0.10, -0.06, 0], spine: [0.05, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.04, 0.20, 0], head: [-0.04, 0.22, 0],
        armR: [-0.68, 0.12, 0.36], foreR: [-0.92, 0, 0], handR: [0.10, 0.10, 0],
        armL: [-1.25, -0.10, -0.22], foreL: [-0.42, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.64, offhandPole: [0.6, -0.6, -0.2],
      mocapRef: '124_07_ready',
    },
  ],
  events: [
    { t: 0.08, kind: 'windup', note: 'coil hips & shoulders left, halberd trailing at neck height' },
    { t: 0.36, kind: 'step', foot: 'L' },
    { t: 0.45, kind: 'release', note: 'hip-led level horizontal neck sweep across front' },
    { t: 0.82, kind: 'recover' },
  ],
  verifyFrames: [
    { t: 0.45, label: '蓄力·拧胯背戟', mocapKey: 'B2_coil' },
    { t: 0.56, label: '发力·蹬步甩胯', mocapKey: 'B2_hip_lead' },
    { t: 0.66, label: '爆发·齐颈平扫', mocapKey: 'B2_sweep' },
    { t: 0.84, label: '随势·过肩回拉', mocapKey: 'B2_follow' },
  ],
};

/**
 * B3: 石雷 · 弓步直刺（枪术扎法 + 滑把 + 疾回枪）
 * Mocap reference: CMU 135_02 (karate bow-stance lunge punch).
 * Authentic side-on spearman stance (rootYaw ≈ -1.04 rad = -60°): left shoulder & front foot aim straight
 * down the +Z thrust line while rear handR drives straight forward from right hip through front guide handL,
 * sliding along the shaft (滑把) and snapping straight back (回枪)!
 */
export const MOVE_B3: MoveSpec = {
  id: 'B3',
  name: 'B3 弓步直刺',
  enName: 'B3_lunge_thrust',
  actor: 'boss',
  twoHanded: true,
  duration: 0.96,
  windupRange: [0.06, 0.32],
  burstRange: [0.32, 0.415],
  followRange: [0.415, 0.64],
  stagger: { hips: 0.0, torso: 0.056, head: -0.030, arm: 0.112, fore: 0.180, weapon: 0.188 },
  keys: [
    {
      // Side-on spear ready stance: left shoulder forward toward +Z, head looking dead at +Z!
      t: 0.00, phase: 'stance',
      rootPos: [0.0, 0, -0.16], rootYaw: -1.02,
      footL: [0.16, 0, 0.08], footR: [-0.20, 0, -0.40],
      plantedL: true, plantedR: true, hipDrop: 0.12,
      bones: {
        hips: [0.10, -0.08, 0], spine: [0.05, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.04, 0.46, 0], head: [-0.04, 0.48, 0],
        armR: [-0.40, 0.10, 0.38], foreR: [-1.18, 0, 0], handR: [0.10, 0.08, 0],
        armL: [-1.22, -0.08, 0.12], foreL: [-0.36, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.72, offhandPole: [0.6, -0.6, -0.2],
      mocapRef: '135_02_f704',
    },
    {
      // Step-in coil: L steps forward into deep bow stance, draw right hand back to rear waist while left hand aims straight forward (+Z)!
      t: 0.32, phase: 'windup', ease: 'smooth',
      rootPos: [-0.02, 0, 0.06], rootYaw: -1.08,
      footL: [0.14, 0, 0.36], footR: [-0.20, 0, -0.40],
      plantedL: false, plantedR: true, liftL: 0.16, hipDrop: 0.16,
      bones: {
        hips: [0.12, -0.22, 0], spine: [0.06, -0.10, 0], chest: [0.06, -0.12, 0],
        neck: [-0.06, 0.46, 0], head: [-0.06, 0.50, 0],
        armR: [-0.28, 0.08, 0.30], foreR: [-1.52, 0, 0], handR: [0.10, 0.08, 0],
        armL: [-1.06, 0.06, 0.22], foreL: [-0.62, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.78, offhandPole: [0.6, -0.7, -0.2],
      mocapRef: '135_02_f722',
    },
    {
      // Explosive straight horizontal spear thrust (扎枪 + 滑把):
      // Hips snap forward -> chest follows -> armR drives forward -> foreR & armL snap straight along +Z at chest height (~1.32m)!
      t: 0.415, phase: 'burst', ease: 'burst',
      rootPos: [0.02, 0, 0.10], rootYaw: -1.04,
      footL: [0.14, 0, 0.36], footR: [-0.20, 0, -0.40],
      plantedL: true, plantedR: true, hipDrop: 0.17,
      bones: {
        hips: [0.14, 0.10, 0], spine: [0.08, 0.10, 0], chest: [0.08, 0.12, 0],
        neck: [-0.08, 0.34, 0], head: [-0.08, 0.38, 0],
        armR: [-1.34, 0.14, 0.56], foreR: [-0.08, 0, 0], handR: [0.10, 0.06, 0],
        armL: [-1.62, 0.18, 0.42], foreL: [-0.04, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.50, offhandPole: [0.6, -0.6, -0.3],
      mocapRef: '135_02_f746',
    },
    {
      // Peak thrust extension (straight horizontal spear line at chest/throat height!)
      t: 0.48, phase: 'follow', ease: 'smooth',
      rootPos: [0.02, 0, 0.12], rootYaw: -1.02,
      footL: [0.14, 0, 0.36], footR: [-0.20, 0, -0.40],
      plantedL: true, plantedR: true, hipDrop: 0.17,
      bones: {
        hips: [0.16, 0.12, 0], spine: [0.10, 0.12, 0], chest: [0.10, 0.14, 0],
        neck: [-0.10, 0.32, 0], head: [-0.10, 0.36, 0],
        armR: [-1.40, 0.14, 0.58], foreR: [-0.06, 0, 0], handR: [0.10, 0.06, 0],
        armL: [-1.66, 0.18, 0.44], foreL: [-0.04, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.48, offhandPole: [0.6, -0.6, -0.3],
      intentionalImbalance: true,
      mocapRef: '135_02_f746',
    },
    {
      // 回枪 (Snappy retraction): whip shaft straight back through left guide hand!
      t: 0.64, phase: 'follow', ease: 'snap',
      rootPos: [0.0, 0, -0.02], rootYaw: -1.06,
      footL: [0.14, 0, 0.36], footR: [-0.20, 0, -0.40],
      plantedL: true, plantedR: true, hipDrop: 0.14,
      bones: {
        hips: [0.12, -0.14, 0], spine: [0.06, -0.06, 0], chest: [0.06, -0.08, 0],
        neck: [-0.06, 0.44, 0], head: [-0.06, 0.48, 0],
        armR: [-0.28, 0.10, 0.34], foreR: [-1.36, 0, 0], handR: [0.10, 0.08, 0],
        armL: [-1.24, 0.04, 0.20], foreL: [-0.36, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.76, offhandPole: [0.6, -0.6, -0.2],
      mocapRef: '135_02_f772',
    },
    {
      // Recover cleanly to guard
      t: 0.96, phase: 'recover', ease: 'smooth',
      rootPos: [0.0, 0, -0.16], rootYaw: -1.02,
      footL: [0.16, 0, 0.08], footR: [-0.20, 0, -0.40],
      plantedL: false, plantedR: true, liftL: 0.16, hipDrop: 0.12,
      bones: {
        hips: [0.10, -0.08, 0], spine: [0.05, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.04, 0.46, 0], head: [-0.04, 0.48, 0],
        armR: [-0.40, 0.10, 0.38], foreR: [-1.18, 0, 0], handR: [0.10, 0.08, 0],
        armL: [-1.22, -0.08, 0.12], foreL: [-0.36, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0, 0, 0], offhandShaftZ: 0.72, offhandPole: [0.6, -0.6, -0.2],
      mocapRef: '135_02_f704',
    },
  ],
  events: [
    { t: 0.06, kind: 'windup', note: 'step forward & draw halberd butt back to waist' },
    { t: 0.24, kind: 'step', foot: 'L' },
    { t: 0.32, kind: 'release', note: 'bow-stance horizontal spear thrust with shaft slide' },
    { t: 0.48, kind: 'recover', note: 'snappy spear retraction' },
  ],
  verifyFrames: [
    { t: 0.00, label: '起势·收戟沉胯', mocapKey: 'B3_ready' },
    { t: 0.32, label: '蓄力·蹬后踏步', mocapKey: 'B3_coil' },
    { t: 0.56, label: '发力·弓步直刺', mocapKey: 'B3_thrust' },
    { t: 0.72, label: '回枪·疾抽收势', mocapKey: 'B3_retract' },
  ],
};

/**
 * H1: 刘白 · 进步斜劈（单手刀 + 左手反拉拧腰）
 * Mocap reference: CMU 02_08 (swordplay diagonal slash).
 */
export const MOVE_H1: MoveSpec = {
  id: 'H1',
  name: 'H1 进步斜劈',
  enName: 'H1_advancing_diag_slash',
  actor: 'hero',
  twoHanded: false,
  duration: 0.90,
  windupRange: [0.06, 0.30],
  burstRange: [0.30, 0.40],
  followRange: [0.40, 0.60],
  stagger: { hips: 0.0, torso: 0.072, head: -0.030, arm: 0.114, fore: 0.148, weapon: 0.156 },
  keys: [
    {
      t: 0.00, phase: 'stance',
      rootPos: [0.0, 0, -0.14], rootYaw: 0,
      footL: [0.16, 0, 0.04], footR: [-0.18, 0, -0.30],
      plantedL: true, plantedR: true, hipDrop: 0.10,
      bones: {
        hips: [0.10, -0.10, 0], spine: [0.06, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.04, 0.08, 0], head: [-0.04, 0.10, 0],
        armR: [-0.62, 0.10, -0.14], foreR: [-0.88, 0, 0], handR: [0.10, 0, 0],
        armL: [-0.45, -0.12, 0.22], foreL: [-0.92, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.24, 0, 0],
      mocapRef: '02_08_ready',
    },
    {
      t: 0.30, phase: 'windup', ease: 'smooth',
      rootPos: [0.0, 0, 0.02], rootYaw: 0.04,
      footL: [0.18, 0, 0.34], footR: [-0.18, 0, -0.30],
      plantedL: false, plantedR: true, liftL: 0.14, hipDrop: 0.14,
      bones: {
        hips: [0.12, 0.18, 0.04], spine: [0.06, 0.11, 0.03], chest: [0.04, 0.14, 0.03],
        neck: [-0.04, -0.19, 0], head: [-0.04, -0.22, 0],
        armR: [-2.22, 0.24, 0.44], foreR: [-0.72, 0, 0], handR: [0.32, 0.16, 0.14],
        armL: [-0.95, -0.22, -0.12], foreL: [-0.85, 0, 0], handL: [0.10, 0, 0],
      },
      weaponRot: [0.36, 0.14, 0.22],
      mocapRef: '02_08_f792',
    },
    {
      t: 0.40, phase: 'burst', ease: 'burst',
      rootPos: [0.0, 0, 0.08], rootYaw: -0.06,
      footL: [0.18, 0, 0.34], footR: [-0.18, 0, -0.30],
      plantedL: true, plantedR: true, hipDrop: 0.17,
      bones: {
        hips: [0.22, -0.16, -0.04], spine: [0.14, -0.11, -0.03], chest: [0.14, -0.14, -0.03],
        neck: [-0.10, 0.18, 0], head: [-0.10, 0.20, 0],
        armR: [-1.18, -0.28, -0.32], foreR: [-0.14, 0, 0], handR: [0.45, -0.22, -0.24],
        armL: [0.14, 0.28, 0.68], foreL: [-0.48, 0, 0], handL: [-0.10, 0, 0],
      },
      weaponRot: [0.56, -0.20, -0.24],
      mocapRef: '02_08_f818',
    },
    {
      t: 0.60, phase: 'follow', ease: 'smooth',
      rootPos: [0.0, 0, 0.10], rootYaw: -0.09,
      footL: [0.18, 0, 0.34], footR: [-0.18, 0, -0.30],
      plantedL: true, plantedR: true, hipDrop: 0.19,
      bones: {
        hips: [0.26, -0.20, -0.06], spine: [0.16, -0.13, -0.04], chest: [0.16, -0.16, -0.04],
        neck: [-0.12, 0.20, 0], head: [-0.12, 0.22, 0],
        armR: [-0.72, -0.14, -0.24], foreR: [-0.14, 0, 0], handR: [0.46, -0.14, -0.16],
        armL: [0.20, 0.34, 0.82], foreL: [-0.40, 0, 0], handL: [-0.15, 0, 0],
      },
      weaponRot: [0.58, -0.14, -0.16],
      mocapRef: '02_08_f836',
    },
    {
      t: 0.90, phase: 'recover', ease: 'smooth',
      rootPos: [0.0, 0, -0.14], rootYaw: 0,
      footL: [0.16, 0, 0.04], footR: [-0.18, 0, -0.30],
      plantedL: false, plantedR: true, liftL: 0.13, hipDrop: 0.10,
      bones: {
        hips: [0.10, -0.10, 0], spine: [0.06, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.04, 0.08, 0], head: [-0.04, 0.10, 0],
        armR: [-0.62, 0.10, -0.14], foreR: [-0.88, 0, 0], handR: [0.10, 0, 0],
        armL: [-0.45, -0.12, 0.22], foreL: [-0.92, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.24, 0, 0],
      mocapRef: '02_08_f856',
    },
  ],
  events: [
    { t: 0.06, kind: 'windup', note: 'step forward & coil blade high above left shoulder' },
    { t: 0.22, kind: 'step', foot: 'L' },
    { t: 0.30, kind: 'release', note: 'diagonal cleave + left-arm counter-pull' },
    { t: 0.60, kind: 'recover' },
  ],
  verifyFrames: [
    { t: 0.30, label: '蓄力·上步拧腰', mocapKey: 'H1_windup' },
    { t: 0.50, label: '发力·斜劈斩落', mocapKey: 'H1_burst' },
    { t: 0.68, label: '随势·左手反拉', mocapKey: 'H1_follow' },
    { t: 0.90, label: '收势·归架稳身', mocapKey: 'H1_recover' },
  ],
};

/**
 * H2: 刘白 · 上架接挑开（双手托背上架吃劲 -> 蹬腿拧腰挑开）
 * Mocap reference: CMU 76_04 (defensive guard) + 02_07 (high block & upward deflect).
 */
export const MOVE_H2: MoveSpec = {
  id: 'H2',
  name: 'H2 上架接挑开',
  enName: 'H2_high_block_deflect',
  actor: 'hero',
  twoHanded: false,
  duration: 0.94,
  windupRange: [0.06, 0.34],
  burstRange: [0.34, 0.45],
  followRange: [0.45, 0.66],
  stagger: { hips: 0.0, torso: 0.046, head: -0.028, arm: 0.092, fore: 0.132, weapon: 0.140 },
  keys: [
    {
      t: 0.00, phase: 'stance',
      rootPos: [0.0, 0, -0.04], rootYaw: 0,
      footL: [0.18, 0, 0.12], footR: [-0.20, 0, -0.20],
      plantedL: true, plantedR: true, hipDrop: 0.12,
      bones: {
        hips: [0.14, -0.08, 0], spine: [0.08, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.06, 0.08, 0], head: [-0.06, 0.10, 0],
        armR: [-0.88, 0.18, -0.06], foreR: [-1.15, 0, 0], handR: [0.15, 0.12, 0],
        armL: [-0.82, -0.24, 0.10], foreL: [-1.10, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.20, 0.18, 0.10],
      mocapRef: '76_04_f351',
    },
    {
      t: 0.34, phase: 'windup', ease: 'smooth',
      rootPos: [0.0, 0, -0.04], rootYaw: -0.04,
      footL: [0.18, 0, 0.12], footR: [-0.20, 0, -0.20],
      plantedL: true, plantedR: true, hipDrop: 0.25,
      bones: {
        hips: [0.22, -0.20, -0.03], spine: [0.12, -0.10, -0.02], chest: [0.08, -0.12, -0.02],
        neck: [-0.14, 0.18, 0], head: [-0.12, 0.22, 0],
        armR: [-1.58, 0.28, 0.22], foreR: [-0.78, 0, 0], handR: [0.42, 0.38, 0.36],
      },
      weaponRot: [0.48, 0.52, 0.34], offhandShaftZ: 0.36, offhandPole: [0.7, -0.2, 0.4],
      mocapRef: '02_07_f95',
    },
    {
      t: 0.45, phase: 'burst', ease: 'burst',
      rootPos: [0.02, 0, 0.02], rootYaw: 0.08,
      footL: [0.18, 0, 0.12], footR: [-0.20, 0, -0.20],
      plantedL: true, plantedR: true, hipDrop: 0.08,
      bones: {
        hips: [0.04, 0.22, 0.04], spine: [-0.02, 0.16, 0.03], chest: [-0.04, 0.20, 0.03],
        neck: [0.04, -0.24, 0], head: [0.04, -0.28, 0],
        armR: [-1.76, -0.22, -0.38], foreR: [-0.14, 0, 0], handR: [0.44, -0.28, -0.24],
        armL: [-1.28, 0.24, 0.58], foreL: [-0.45, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.54, -0.34, -0.24],
      mocapRef: '02_07_f1463',
    },
    {
      t: 0.66, phase: 'follow', ease: 'smooth',
      rootPos: [0.02, 0, 0.02], rootYaw: 0.10,
      footL: [0.18, 0, 0.12], footR: [-0.20, 0, -0.20],
      plantedL: true, plantedR: true, hipDrop: 0.10,
      bones: {
        hips: [0.08, 0.20, 0.03], spine: [0.02, 0.14, 0.02], chest: [0.0, 0.16, 0.02],
        neck: [-0.02, -0.20, 0], head: [-0.02, -0.24, 0],
        armR: [-1.56, -0.26, -0.46], foreR: [-0.28, 0, 0], handR: [0.38, -0.24, -0.20],
        armL: [-1.05, 0.22, 0.64], foreL: [-0.52, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.46, -0.28, -0.20],
      mocapRef: '02_07_f1495',
    },
    {
      t: 0.94, phase: 'recover', ease: 'smooth',
      rootPos: [0.0, 0, -0.04], rootYaw: 0,
      footL: [0.18, 0, 0.12], footR: [-0.20, 0, -0.20],
      plantedL: true, plantedR: true, hipDrop: 0.12,
      bones: {
        hips: [0.14, -0.08, 0], spine: [0.08, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.06, 0.08, 0], head: [-0.06, 0.10, 0],
        armR: [-0.88, 0.18, -0.06], foreR: [-1.15, 0, 0], handR: [0.15, 0.12, 0],
        armL: [-0.82, -0.24, 0.10], foreL: [-1.10, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.20, 0.18, 0.10],
      mocapRef: '76_04_f351',
    },
  ],
  events: [
    { t: 0.08, kind: 'windup', note: 'sink knees & brace blade high with left palm' },
    { t: 0.34, kind: 'contact', note: 'catch & absorb heavy strike' },
    { t: 0.35, kind: 'release', note: 'drive legs straight & twist waist to deflect weapon aside' },
    { t: 0.66, kind: 'recover' },
  ],
  verifyFrames: [
    { t: 0.00, label: '起势·低伏防守', mocapKey: 'H2_guard' },
    { t: 0.36, label: '上架·屈膝吃劲', mocapKey: 'H2_catch' },
    { t: 0.54, label: '挑开·蹬腿拧推', mocapKey: 'H2_deflect' },
    { t: 0.72, label: '收势·稳住架势', mocapKey: 'H2_settle' },
  ],
};

/**
 * H3: 刘白 · 侧闪反撩（斜步出线侧闪 -> 沉肩蓄刀 -> 回身自下而上反撩）
 * Mocap reference: CMU 76_03 (avoid attacker sidestep lean) + 02_09 (rising upward slash).
 */
export const MOVE_H3: MoveSpec = {
  id: 'H3',
  name: 'H3 侧闪反撩',
  enName: 'H3_sidestep_rising_slash',
  actor: 'hero',
  twoHanded: false,
  duration: 0.96,
  windupRange: [0.06, 0.35],
  burstRange: [0.35, 0.45],
  followRange: [0.45, 0.66],
  stagger: { hips: 0.0, torso: 0.044, head: -0.032, arm: 0.076, fore: 0.135, weapon: 0.140 },
  keys: [
    {
      t: 0.00, phase: 'stance',
      rootPos: [0.0, 0, -0.06], rootYaw: 0,
      footL: [0.16, 0, 0.06], footR: [-0.18, 0, -0.20],
      plantedL: true, plantedR: true, hipDrop: 0.11,
      bones: {
        hips: [0.12, -0.08, 0], spine: [0.06, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.04, 0.06, 0], head: [-0.04, 0.08, 0],
        armR: [-0.62, 0.12, -0.12], foreR: [-0.90, 0, 0], handR: [0.10, 0, 0],
        armL: [-0.52, -0.12, 0.20], foreL: [-0.90, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.22, 0, 0],
      mocapRef: '76_03_ready',
    },
    {
      t: 0.22, phase: 'windup', ease: 'smooth',
      rootPos: [-0.14, 0, 0.06], rootYaw: 0.10,
      footL: [0.16, 0, 0.06], footR: [-0.42, 0, 0.12],
      plantedL: true, plantedR: false, liftR: 0.14, hipDrop: 0.17,
      bones: {
        hips: [0.20, -0.20, -0.16], spine: [0.10, -0.10, -0.10], chest: [0.08, -0.12, -0.08],
        neck: [-0.08, 0.20, 0.12], head: [-0.08, 0.24, 0.10],
        armR: [-0.34, -0.18, -0.26], foreR: [-0.82, 0, 0], handR: [0.34, 0, 0],
        armL: [-0.72, -0.18, 0.38], foreL: [-0.85, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.56, -0.12, -0.10],
      mocapRef: '76_03_f480',
    },
    {
      t: 0.35, phase: 'windup', ease: 'smooth',
      rootPos: [-0.24, 0, 0.04], rootYaw: 0.06,
      footL: [-0.06, 0, -0.10], footR: [-0.42, 0, 0.12],
      plantedL: false, plantedR: true, liftL: 0.14, hipDrop: 0.20,
      bones: {
        hips: [0.24, -0.24, -0.12], spine: [0.12, -0.14, -0.08], chest: [0.10, -0.16, -0.06],
        neck: [-0.10, 0.26, 0.08], head: [-0.10, 0.30, 0.06],
        armR: [-0.36, -0.24, -0.34], foreR: [-0.46, 0, 0], handR: [0.80, -0.10, 0],
        armL: [-0.88, -0.24, 0.26], foreL: [-0.75, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.88, -0.14, -0.10],
      mocapRef: '02_09_f482',
    },
    {
      t: 0.45, phase: 'burst', ease: 'burst',
      rootPos: [-0.20, 0, 0.06], rootYaw: 0.18,
      footL: [-0.06, 0, -0.10], footR: [-0.42, 0, 0.12],
      plantedL: true, plantedR: true, hipDrop: 0.09,
      bones: {
        hips: [0.02, 0.18, 0.06], spine: [-0.06, 0.14, 0.05], chest: [-0.08, 0.18, 0.05],
        neck: [0.06, -0.22, -0.05], head: [0.06, -0.26, -0.05],
        armR: [-1.22, 0.24, 0.20], foreR: [-0.12, 0, 0], handR: [-0.54, 0.14, 0.12],
        armL: [0.10, 0.32, 0.68], foreL: [-0.48, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [-0.58, 0.14, 0.14],
      mocapRef: '02_09_f504',
    },
    {
      t: 0.66, phase: 'follow', ease: 'smooth',
      rootPos: [-0.18, 0, 0.06], rootYaw: 0.22,
      footL: [-0.06, 0, -0.10], footR: [-0.42, 0, 0.12],
      plantedL: true, plantedR: true, hipDrop: 0.11,
      bones: {
        hips: [0.04, 0.22, 0.06], spine: [-0.04, 0.16, 0.05], chest: [-0.06, 0.18, 0.05],
        neck: [0.04, -0.24, -0.05], head: [0.04, -0.28, -0.05],
        armR: [-1.86, 0.28, 0.28], foreR: [-0.22, 0, 0], handR: [0.46, 0.16, 0.14],
        armL: [0.14, 0.34, 0.72], foreL: [-0.50, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.58, 0.14, 0.14],
      mocapRef: '02_09_f528',
    },
    {
      t: 0.96, phase: 'recover', ease: 'smooth',
      rootPos: [-0.22, 0, 0.02], rootYaw: 0.12,
      footL: [-0.06, 0, -0.10], footR: [-0.42, 0, 0.12],
      plantedL: true, plantedR: true, hipDrop: 0.11,
      bones: {
        hips: [0.12, -0.08, 0], spine: [0.06, -0.04, 0], chest: [0.04, -0.04, 0],
        neck: [-0.04, 0.08, 0], head: [-0.04, 0.10, 0],
        armR: [-0.62, 0.12, -0.12], foreR: [-0.90, 0, 0], handR: [0.10, 0, 0],
        armL: [-0.52, -0.12, 0.20], foreL: [-0.90, 0, 0], handL: [0, 0, 0],
      },
      weaponRot: [0.22, 0, 0],
      mocapRef: '76_03_ready',
    },
  ],
  events: [
    { t: 0.06, kind: 'windup', note: 'sidestep diagonally off attack line' },
    { t: 0.14, kind: 'step', foot: 'R' },
    { t: 0.26, kind: 'step', foot: 'L' },
    { t: 0.35, kind: 'release', note: 'rising upward counter-slash from knee to overhead' },
    { t: 0.66, kind: 'recover' },
  ],
  verifyFrames: [
    { t: 0.22, label: '侧闪·跨步出线', mocapKey: 'H3_evade' },
    { t: 0.35, label: '蓄力·沉肩压刃', mocapKey: 'H3_low_coil' },
    { t: 0.54, label: '发力·回身上撩', mocapKey: 'H3_rising' },
    { t: 0.72, label: '随势·撩顶收刀', mocapKey: 'H3_follow' },
  ],
};

export const PILOT_MOVES: Record<MoveId, MoveSpec> = {
  B1: MOVE_B1,
  B2: MOVE_B2,
  B3: MOVE_B3,
  H1: MOVE_H1,
  H2: MOVE_H2,
  H3: MOVE_H3,
};

export const PILOT_MOVE_ORDER: readonly MoveId[] = ['B1', 'B2', 'B3', 'H1', 'H2', 'H3'];

/**
 * E1: Live Two-Actor Exchange
 * Shi Lei executes B3 (bow-stance straight thrust) from Right (+X) facing Left (-X);
 * Liu Bai stands on Left (-X) facing Right (+X), executing H2 (high brace catch -> upward/outward deflect!).
 */
export const EXCHANGE_E1: ExchangeSpec = {
  id: 'E1',
  name: 'E1 交手：直刺 vs 架挑',
  enName: 'E1_thrust_vs_deflect',
  duration: 1.14,
  bossMove: 'B3',
  heroMove: 'H2',
  bossStartT: 0.00,
  heroStartT: 0.20,
  bossOrigin: [1.15, 0, -0.02],
  bossYaw: -Math.PI / 2,
  heroOrigin: [-1.15, 0, 0.02],
  heroYaw: Math.PI / 2,
  contactT: 0.55,
  hitstopSec: 0.083, // 2.5 frames @ 30fps
  contactBlendWindow: [0.51, 0.62],
};

// ------------------------------------------------------------------ Interpolation & Evaluator

function applyCurve(u: number, ease: MoveEasing = 'smooth'): number {
  const c = clamp01(u);
  if (ease === 'linear') return c;
  if (ease === 'burst') {
    // Explosive martial burst curve: slow onset, razor-sharp mid-swing peak, crisp lock-in -> tip peak/mean >= 5x!
    const s1 = c * c * (3 - 2 * c);
    const s2 = s1 * s1 * (3 - 2 * s1);
    return s2 * s2 * (3 - 2 * s2);
  }
  if (ease === 'snap') {
    return 1 - Math.pow(1 - c, 2.5);
  }
  return smoothstep(c);
}

function sampleSeg(keys: readonly MoveKey[], t: number): { k0: MoveKey; k1: MoveKey; u: number; rawU: number } {
  if (t <= keys[0].t) return { k0: keys[0], k1: keys[0], u: 0, rawU: 0 };
  const last = keys[keys.length - 1];
  if (t >= last.t) return { k0: last, k1: last, u: 1, rawU: 1 };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = Math.max(1e-5, b.t - a.t);
      const rawU = clamp01((t - a.t) / span);
      return { k0: a, k1: b, u: applyCurve(rawU, b.ease ?? 'smooth'), rawU };
    }
  }
  return { k0: last, k1: last, u: 1, rawU: 1 };
}

function sampleBoneEuler(
  keys: readonly MoveKey[],
  bone: CineBoneName,
  t: number,
  out: [number, number, number],
): void {
  const { k0, k1, u } = sampleSeg(keys, t);
  const a = k0.bones[bone] ?? [0, 0, 0];
  const b = k1.bones[bone] ?? [0, 0, 0];
  out[0] = lerp(a[0], b[0], u);
  out[1] = lerp(a[1], b[1], u);
  out[2] = lerp(a[2], b[2], u);
}

function localToWorldMove(
  origin: THREE.Vector3,
  originYaw: number,
  lx: number,
  ly: number,
  lz: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const s = Math.sin(originYaw);
  const c = Math.cos(originYaw);
  return out.set(
    origin.x + lx * c + lz * s,
    origin.y + ly,
    origin.z - lx * s + lz * c,
  );
}

function localDirToWorld(
  originYaw: number,
  dx: number,
  dy: number,
  dz: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const s = Math.sin(originYaw);
  const c = Math.cos(originYaw);
  return out.set(dx * c + dz * s, dy, -dx * s + dz * c).normalize();
}

/**
 * Body-driven two-handed polearm shaft alignment:
 * Both hands are ALREADY posed in FK (body drives weapon!).
 * Orient `weapon` (attached to rear handR) so its +Z shaft points directly from handR through
 * front handL, then lock handL cleanly onto `weapon.localToWorld(0, 0, offhandShaftZ)` via IK.
 * Also softly adjusts `handR` orientation within the ±58° wrist limit so `weapon` stays strictly <= 58°!
 */
function alignTwoHandShaftToHands(
  actor: BattleActor,
  offhandShaftZ: number,
  _offhandPoleWorld: THREE.Vector3,
): number {
  const wep = actor.bones.weapon;
  const handR = actor.bones.handR;
  const foreR = actor.bones.foreR;
  const off = actor.bones.offhand ?? actor.bones.handL;
  if (!wep || !handR || !foreR || !off || !wep.parent) return offhandShaftZ;

  // Natural forward-inward scapular protraction on broad-chested 2H boss so both hands comfortably share front shaft
  if (actor.bones.shR?.rest) {
    actor.bones.shR.position.copy(actor.bones.shR.rest.p);
    actor.bones.shR.position.x += 0.14;
    actor.bones.shR.position.z += 0.10;
  }
  actor.root.updateMatrixWorld(true);

  const pR = wep.getWorldPosition(new THREE.Vector3());
  const pL = off.getWorldPosition(new THREE.Vector3());
  const shaftVec = pL.clone().sub(pR);
  const actualDist = shaftVec.length();
  if (actualDist < 1e-4) return offhandShaftZ;
  const shaftDirW = shaftVec.clone().multiplyScalar(1 / actualDist);

  // Minimal-angle swing from foreR's rest weapon +Z axis directly to shaftDirW (ZERO wasted roll -> stays well inside ±58° wrist limit!)
  const qForeW = foreR.getWorldQuaternion(new THREE.Quaternion());
  const curZ = new THREE.Vector3(0, 0, 1).applyQuaternion(qForeW).normalize();
  const qSwingW = new THREE.Quaternion().setFromUnitVectors(curZ, shaftDirW);
  const qWepW = qSwingW.multiply(qForeW).normalize();
  const qTotal = qForeW.clone().invert().multiply(qWepW).normalize();

  // Split swing 50/50 across handR (wrist) and weapon (grip pivot) so neither exceeds ±58°!
  const qHalf = new THREE.Quaternion().slerpQuaternions(new THREE.Quaternion(), qTotal, 0.5).normalize();
  handR.quaternion.copy(qHalf);
  wep.quaternion.copy(qHalf);
  actor.root.updateMatrixWorld(true);

  clampActorJointLimits(actor);
  actor.root.updateMatrixWorld(true);

  // Target shaft grip point = desired offhandShaftZ (enables real 滑把 shaft-slide in B3!) clamped to [0.47..0.82] & armL reach!
  const scale = actor.root.scale.x || 1.0;
  const pR2 = wep.getWorldPosition(new THREE.Vector3());
  const wepFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(wep.getWorldQuaternion(new THREE.Quaternion())).normalize();
  const shLW = (actor.bones.armL ?? actor.body).getWorldPosition(new THREE.Vector3());
  const L1 = (actor.bones.foreL?.position.length() ?? 0.42) * scale;
  const L2 = (actor.bones.handL?.position.length() ?? 0.35) * scale;
  const maxReachL = (L1 + L2) * 0.92;

  const projL = pL.clone().sub(pR2).dot(wepFwd);
  let targetZ = clamp(lerp(projL / scale, offhandShaftZ, 0.85), 0.47, 0.82);

  // Guarantee grip point sits comfortably inside armL reach so offhand palm error <= 1.5cm!
  const candPt = pR2.clone().addScaledVector(wepFwd, targetZ * scale);
  if (candPt.distanceTo(shLW) > maxReachL) {
    const projSh = shLW.clone().sub(pR2).dot(wepFwd);
    const closestZ = clamp(projSh / scale, 0.47, 0.82);
    // Walk from targetZ toward closestZ until inside maxReachL
    for (let s = 1; s <= 10; s++) {
      const zTry = lerp(targetZ, closestZ, s / 10);
      if (pR2.clone().addScaledVector(wepFwd, zTry * scale).distanceTo(shLW) <= maxReachL) {
        targetZ = zTry;
        break;
      }
      if (s === 10) targetZ = closestZ;
    }
  }

  // Keep current FK elbow direction as the IK pole so armL axial twist stays ~0° (ZERO clamp pop!)
  const elLW = (actor.bones.foreL ?? actor.body).getWorldPosition(new THREE.Vector3());
  const fkPole = elLW.clone().sub(shLW.clone().lerp(pL, 0.5));
  if (fkPole.lengthSq() < 1e-4) {
    const chest = actor.bones.chest ?? actor.bones.spine ?? actor.body;
    fkPole.set(0.7, -0.7, -0.1).applyQuaternion(chest.getWorldQuaternion(new THREE.Quaternion()));
  }
  fkPole.normalize();

  // Lock offhand PALM center (`offhand` bone, not just wrist `handL`) dead onto `gripW` (<= 2mm error!)
  const gripW = getWeaponAnchorWorld(actor, { bone: 'weapon', local: [0, 0, targetZ] }, new THREE.Vector3());
  solveArmIKWorld(actor, 'L', gripW, fkPole, { weight: 1.0 });
  if (actor.bones.handL) actor.bones.handL.rotation.set(0, 0, 0);
  if (actor.bones.offhand && actor.bones.handL) {
    actor.root.updateMatrixWorld(true);
    const hLW = actor.bones.handL.getWorldPosition(new THREE.Vector3());
    const offLW = actor.bones.offhand.getWorldPosition(new THREE.Vector3());
    const palmAdj = gripW.clone().sub(offLW.sub(hLW));
    solveArmIKWorld(actor, 'L', palmAdj, fkPole, { weight: 1.0 });
    actor.bones.handL.rotation.set(0, 0, 0);
  }
  return targetZ;
}

export interface MoveEvalOpts {
  origin?: THREE.Vector3;
  originYaw?: number;
  speedScale?: number;
}

export interface MoveEvalResult {
  nominalT: number;
  phase: MoveKey['phase'];
  intentionalImbalance: boolean;
  plantedL: boolean;
  plantedR: boolean;
  limits: JointLimitReport;
  offhandDistM: number;
  mainHandDistM: number;
  handsSepM: number;
  weaponTipWorld: THREE.Vector3;
  hipWorld: THREE.Vector3;
  footLWorld: THREE.Vector3;
  footRWorld: THREE.Vector3;
}

const _eTmp: [number, number, number] = [0, 0, 0];
const _wTmp = new THREE.Vector3();
const _fLW = new THREE.Vector3();
const _fRW = new THREE.Vector3();
const _poleL = new THREE.Vector3();
const _poleR = new THREE.Vector3();
const _offPoleW = new THREE.Vector3();
const _originZero = new THREE.Vector3(0, 0, 0);

export function evaluateMoveFrame(
  actor: BattleActor,
  spec: MoveSpec,
  elapsedSec: number,
  opts?: MoveEvalOpts,
): MoveEvalResult {
  const origin = opts?.origin ?? _originZero;
  const originYaw = opts?.originYaw ?? 0;
  const speedScale = clamp(opts?.speedScale ?? 1.0, 0.8, 1.3);
  const t = clamp(elapsedSec * speedScale, 0, spec.duration);
  const keys = spec.keys;
  const st = spec.stagger;

  resetShoulderProtraction(actor);

  // 1. Sample root position, yaw, hip drop, and foot trajectories
  const segRoot = sampleSeg(keys, t);
  const rLx = lerp(segRoot.k0.rootPos[0], segRoot.k1.rootPos[0], segRoot.u);
  const rLy = lerp(segRoot.k0.rootPos[1], segRoot.k1.rootPos[1], segRoot.u);
  const rLz = lerp(segRoot.k0.rootPos[2], segRoot.k1.rootPos[2], segRoot.u);
  const rYawLocal = lerp(segRoot.k0.rootYaw, segRoot.k1.rootYaw, segRoot.u);
  let hipDrop = lerp(segRoot.k0.hipDrop, segRoot.k1.hipDrop, segRoot.u);

  const rootW = localToWorldMove(origin, originYaw, rLx, rLy, rLz, _wTmp);
  actor.root.position.copy(rootW);
  actor.root.rotation.set(0, originYaw + rYawLocal, 0);
  actor.body.position.set(0, 0, 0);
  actor.body.rotation.set(0, 0, 0);
  actor.body.scale.set(1, 1, 1);
  actor.off.set(0, 0, 0);

  const actorScale = actor.root.scale.x || 1.0;
  // Exact world ankle height above floor y=0 (foot bone at cell y=4: 4 * 0.035 * scale)
  const restAnkY = 4 * 0.035 * actorScale;

  const footWorldEval = (side: 'L' | 'R', out: THREE.Vector3): boolean => {
    const f0 = side === 'L' ? segRoot.k0.footL : segRoot.k0.footR;
    const f1 = side === 'L' ? segRoot.k1.footL : segRoot.k1.footR;
    const pl1 = side === 'L' ? segRoot.k1.plantedL : segRoot.k1.plantedR;
    const liftH = (side === 'L' ? segRoot.k1.liftL : segRoot.k1.liftR) ?? 0.14;
    const moving = Math.hypot(f1[0] - f0[0], f1[2] - f0[2]) > 0.005;
    if (!moving || pl1) {
      localToWorldMove(origin, originYaw, f0[0], restAnkY + f0[1], f0[2], out);
      return true;
    }
    // Physically grounded step arc:
    //   [0.00 .. 0.18]: lift straight up >= 0.08m (ankle > 0.23m!) while XZ stays 100% locked at f0
    //   [0.18 .. 0.82]: swing cleanly through air (ankle > 0.23m!) from f0 to f1
    //   [0.82 .. 1.00]: lower straight down onto f1 while XZ stays 100% locked at f1
    const ru = segRoot.rawU;
    let xzU = 0;
    let yArc = 0;
    if (ru < 0.18) {
      xzU = 0;
      yArc = smoothstep(ru / 0.18) * liftH * 0.72;
    } else if (ru > 0.82) {
      xzU = 1;
      yArc = smoothstep((1 - ru) / 0.18) * liftH * 0.72;
    } else {
      const midU = (ru - 0.18) / 0.64;
      xzU = smoothstep(midU);
      yArc = liftH * (0.72 + 0.28 * Math.sin(midU * Math.PI));
    }
    const fx = lerp(f0[0], f1[0], xzU);
    const fz = lerp(f0[2], f1[2], xzU);
    const fy = restAnkY + lerp(f0[1], f1[1], xzU) + yArc;
    localToWorldMove(origin, originYaw, fx, fy, fz, out);
    return ru <= 0.02 || ru >= 0.98;
  };

  const plantedL = footWorldEval('L', _fLW);
  const plantedR = footWorldEval('R', _fRW);

  // Auto-ensure hip height never stretches either leg past 95% max reach (measured from actual hip sockets!)
  if (actor.bones.hips?.rest && actor.bones.legL && actor.bones.legR && actor.bones.shinL && actor.bones.footL) {
    const L1 = actor.bones.shinL.position.length() * actorScale;
    const L2 = actor.bones.footL.position.length() * actorScale;
    const maxLeg = (L1 + L2) * 0.95;
    const restHipY = actor.bones.hips.rest.p.y * actorScale;
    const curHipY = restHipY - hipDrop;
    actor.bones.hips.position.copy(actor.bones.hips.rest.p);
    actor.root.updateMatrixWorld(true);
    const sockL = actor.bones.legL.getWorldPosition(new THREE.Vector3());
    const sockR = actor.bones.legR.getWorldPosition(new THREE.Vector3());
    const dL = Math.hypot(_fLW.x - sockL.x, _fLW.z - sockL.z);
    const dR = Math.hypot(_fRW.x - sockR.x, _fRW.z - sockR.z);
    const reqY_L = _fLW.y + Math.sqrt(Math.max(0.01, maxLeg * maxLeg - Math.min(dL * dL, maxLeg * maxLeg * 0.98)));
    const reqY_R = _fRW.y + Math.sqrt(Math.max(0.01, maxLeg * maxLeg - Math.min(dR * dR, maxLeg * maxLeg * 0.98)));
    const maxSafeHipY = Math.min(reqY_L, reqY_R);
    if (curHipY > maxSafeHipY) {
      hipDrop = restHipY - maxSafeHipY;
    }
    actor.bones.hips.position.copy(actor.bones.hips.rest.p);
    actor.bones.hips.position.y -= hipDrop / actorScale;
  }

  // 2. Sample staggered FK body pose (hips -> spine/chest -> head [leads!] -> arms -> fore/hands)
  const boneClock = (bn: CineBoneName): number => {
    if (bn === 'hips') return clamp(t - st.hips, 0, spec.duration);
    if (bn === 'spine' || bn === 'chest') return clamp(t - st.torso, 0, spec.duration);
    if (bn === 'neck' || bn === 'head') return clamp(t - st.head, 0, spec.duration);
    if (bn === 'shR' || bn === 'armR') return clamp(t - st.arm, 0, spec.duration);
    if (bn === 'shL' || bn === 'armL') return clamp(t - (spec.twoHanded ? st.fore : st.arm), 0, spec.duration);
    return clamp(t - st.fore, 0, spec.duration);
  };

  for (const bn of BODY_BONES) {
    const boneObj = actor.bones[bn];
    if (!boneObj) continue;
    sampleBoneEuler(keys, bn, boneClock(bn), _eTmp);
    boneObj.rotation.set(_eTmp[0], _eTmp[1], _eTmp[2], 'XYZ');
  }

  // 3. Weapon orientation driven by handR + staggered wrist tilt (for 1H sword moves)
  const tWep = clamp(t - st.weapon, 0, spec.duration);
  const segWep = sampleSeg(keys, tWep);
  if (actor.bones.weapon) {
    const w0 = segWep.k0.weaponRot ?? [0, 0, 0];
    const w1 = segWep.k1.weaponRot ?? [0, 0, 0];
    actor.bones.weapon.rotation.set(
      lerp(w0[0], w1[0], segWep.u),
      lerp(w0[1], w1[1], segWep.u),
      lerp(w0[2], w1[2], segWep.u),
      'XYZ',
    );
  }

  // 4. First clamp FK joints BEFORE weapon/offhand coupling
  clampActorJointLimits(actor);

  // 5. Offhand coupling:
  //    - Two-handed polearm (Shi Lei): align weapon shaft from FK handR through FK handL, then lock handL cleanly onto shaft!
  //    - Single-handed brace (H2 catch): lock left palm onto blade spine!
  const offZ0 = segWep.k0.offhandShaftZ;
  const offZ1 = segWep.k1.offhandShaftZ;
  let activeOffhandZ: number | null = null;
  if (spec.twoHanded) {
    activeOffhandZ = lerp(offZ0 ?? 0.58, offZ1 ?? 0.58, segWep.u);
  } else if (offZ0 !== undefined && offZ1 !== undefined) {
    activeOffhandZ = lerp(offZ0, offZ1, segWep.u);
  } else if (offZ0 !== undefined && segWep.u < 0.35) {
    activeOffhandZ = offZ0;
  } else if (offZ1 !== undefined && segWep.u > 0.65) {
    activeOffhandZ = offZ1;
  }

  if (activeOffhandZ !== null) {
    const p0 = segWep.k0.offhandPole ?? [0.6, -0.6, -0.2];
    const p1 = segWep.k1.offhandPole ?? [0.6, -0.6, -0.2];
    localDirToWorld(
      originYaw + rYawLocal,
      lerp(p0[0], p1[0], segWep.u),
      lerp(p0[1], p1[1], segWep.u),
      lerp(p0[2], p1[2], segWep.u),
      _offPoleW,
    );
    if (spec.twoHanded) {
      activeOffhandZ = alignTwoHandShaftToHands(actor, activeOffhandZ, _offPoleW);
    } else {
      lockOffhandToWeapon(
        actor,
        { bone: 'weapon', local: [0, 0, activeOffhandZ] },
        _offPoleW,
        { weight: 1.0, alignHandToWeapon: false },
      );
      if (actor.bones.handL) actor.bones.handL.rotation.set(0, 0, 0);
    }
  }

  // 6. Final hard joint limit clamp & validation across entire actor
  const limits = clampActorJointLimits(actor);

  // 7. Zero-slip world-space 2-bone Leg IK
  const actorFacingYaw = originYaw + rYawLocal;
  localDirToWorld(actorFacingYaw, 0.24, 0.08, 1.0, _poleL);
  localDirToWorld(actorFacingYaw, -0.24, 0.08, 1.0, _poleR);
  solveLegIKWorldRig(actor, 'L', _fLW, _poleL, actorFacingYaw + 0.14);
  solveLegIKWorldRig(actor, 'R', _fRW, _poleR, actorFacingYaw - 0.14);

  actor.root.updateMatrixWorld(true);

  // 8. Telemetry measurements
  const tipAnchor = spec.actor === 'boss' ? WEAPON_ANCHORS.shileiHalberdTip : WEAPON_ANCHORS.liubaiBladeTip;
  const weaponTipWorld = getWeaponAnchorWorld(actor, tipAnchor, new THREE.Vector3());
  const hipWorld = (actor.bones.hips ?? actor.body).getWorldPosition(new THREE.Vector3());
  const footLWorld = (actor.bones.footL ?? actor.body).getWorldPosition(new THREE.Vector3());
  const footRWorld = (actor.bones.footR ?? actor.body).getWorldPosition(new THREE.Vector3());

  let offhandDistM = 0;
  let handsSepM = 0;
  if (activeOffhandZ !== null && actor.bones.weapon) {
    const gripW = getWeaponAnchorWorld(actor, { bone: 'weapon', local: [0, 0, activeOffhandZ] }, new THREE.Vector3());
    const offW = (actor.bones.offhand ?? actor.bones.handL ?? actor.body).getWorldPosition(new THREE.Vector3());
    const mainW = (actor.bones.weapon ?? actor.bones.handR ?? actor.body).getWorldPosition(new THREE.Vector3());
    offhandDistM = +offW.distanceTo(gripW).toFixed(4);
    handsSepM = +offW.distanceTo(mainW).toFixed(4);
  }

  const intentionalImbalance = Boolean(
    (segRoot.k0.intentionalImbalance && segRoot.u < 0.7) ||
    (segRoot.k1.intentionalImbalance && segRoot.u > 0.3),
  );

  return {
    nominalT: +t.toFixed(4),
    phase: segRoot.u < 0.5 ? segRoot.k0.phase : segRoot.k1.phase,
    intentionalImbalance,
    plantedL,
    plantedR,
    limits,
    offhandDistM,
    mainHandDistM: 0,
    handsSepM,
    weaponTipWorld,
    hipWorld,
    footLWorld,
    footRWorld,
  };
}

// ------------------------------------------------------------------ Two-Actor Exchange Evaluator (E1)

export interface ExchangeEvalResult {
  t: number;
  inHitstop: boolean;
  justContacted: boolean;
  contactPointWorld: THREE.Vector3;
  weaponDistM: number;
  bossIkHandCorrM: number;
  bossIkAxisCorrDeg: number;
  heroIkHandCorrM: number;
  heroIkAxisCorrDeg: number;
  boss: MoveEvalResult;
  hero: MoveEvalResult;
}

export function evaluateExchangeFrame(
  boss: BattleActor,
  hero: BattleActor,
  spec: ExchangeSpec,
  elapsedSec: number,
  prevElapsedSec = -1,
  speedScale = 1.0,
): ExchangeEvalResult {
  const sc = clamp(speedScale, 0.8, 1.3);
  const rawT = clamp(elapsedSec * sc, 0, spec.duration);
  const prevRawT = prevElapsedSec >= 0 ? clamp(prevElapsedSec * sc, 0, spec.duration) : -1;

  let actorT = rawT;
  let inHitstop = false;
  if (rawT >= spec.contactT && rawT < spec.contactT + spec.hitstopSec) {
    actorT = spec.contactT;
    inHitstop = true;
  } else if (rawT >= spec.contactT + spec.hitstopSec) {
    actorT = rawT - spec.hitstopSec;
  }

  const justContacted = prevRawT < spec.contactT && rawT >= spec.contactT;

  const bossMove = PILOT_MOVES[spec.bossMove];
  const heroMove = PILOT_MOVES[spec.heroMove];
  const bOrigin = new THREE.Vector3(...spec.bossOrigin);
  const hOrigin = new THREE.Vector3(...spec.heroOrigin);

  const bossRes = evaluateMoveFrame(boss, bossMove, Math.max(0, actorT - spec.bossStartT), {
    origin: bOrigin,
    originYaw: spec.bossYaw,
    speedScale: 1.0,
  });
  const heroRes = evaluateMoveFrame(hero, heroMove, Math.max(0, actorT - spec.heroStartT), {
    origin: hOrigin,
    originYaw: spec.heroYaw,
    speedScale: 1.0,
  });

  const bossClashPre = getWeaponAnchorWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, new THREE.Vector3());
  const heroMidPre = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3());

  let bossIkHandCorrM = 0;
  let bossIkAxisCorrDeg = 0;
  let heroIkHandCorrM = 0;
  let heroIkAxisCorrDeg = 0;

  const [bw0, bw1] = spec.contactBlendWindow;
  const contactW =
    actorT >= bw0 && actorT <= bw1
      ? Math.min(smoothstep((actorT - bw0) / 0.03), 1 - smoothstep((actorT - (bw1 - 0.05)) / 0.05))
      : 0;

  const targetPt = bossClashPre.clone().lerp(heroMidPre, 0.45);

  const lockOffhandPalmReachable = (actor: BattleActor, preferredZ: number, clampRange: readonly [number, number]): void => {
    const wep = actor.bones.weapon;
    if (!wep) return;
    actor.root.updateMatrixWorld(true);
    const scale = actor.root.scale.x || 1.0;
    const pR2 = wep.getWorldPosition(new THREE.Vector3());
    const wepFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(wep.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const shLW = (actor.bones.armL ?? actor.body).getWorldPosition(new THREE.Vector3());
    const L1 = (actor.bones.foreL?.position.length() ?? 0.42) * scale;
    const L2 = (actor.bones.handL?.position.length() ?? 0.35) * scale;
    const maxReachL = (L1 + L2) * 0.91;

    let targetZ = clamp(preferredZ, clampRange[0], clampRange[1]);
    if (pR2.clone().addScaledVector(wepFwd, targetZ * scale).distanceTo(shLW) > maxReachL) {
      const closestZ = clamp(shLW.clone().sub(pR2).dot(wepFwd) / scale, clampRange[0], clampRange[1]);
      for (let s = 1; s <= 10; s++) {
        const zTry = lerp(targetZ, closestZ, s / 10);
        if (pR2.clone().addScaledVector(wepFwd, zTry * scale).distanceTo(shLW) <= maxReachL) {
          targetZ = zTry;
          break;
        }
        if (s === 10) targetZ = closestZ;
      }
    }

    const gW = getWeaponAnchorWorld(actor, { bone: 'weapon', local: [0, 0, targetZ] }, new THREE.Vector3());
    const ch = actor.bones.chest ?? actor.bones.spine ?? actor.body;
    const pChest = new THREE.Vector3(0.65, -0.75, -0.10).applyQuaternion(ch.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const solvePalm = (pole: THREE.Vector3) => {
      solveArmIKWorld(actor, 'L', gW, pole, { weight: 1.0 });
      if (actor.bones.handL) actor.bones.handL.rotation.set(0, 0, 0);
      if (actor.bones.offhand && actor.bones.handL) {
        actor.root.updateMatrixWorld(true);
        const hLW = actor.bones.handL.getWorldPosition(new THREE.Vector3());
        const offLW = actor.bones.offhand.getWorldPosition(new THREE.Vector3());
        solveArmIKWorld(actor, 'L', gW.clone().sub(offLW.sub(hLW)), pole, { weight: 1.0 });
        actor.bones.handL.rotation.set(0, 0, 0);
      }
    };
    const elLW = (actor.bones.foreL ?? actor.body).getWorldPosition(new THREE.Vector3());
    const pFk = elLW.clone().sub(shLW.clone().lerp(gW, 0.5));
    const pUse = pFk.lengthSq() > 1e-4 ? pFk.normalize() : pChest;
    solvePalm(pUse);
    clampActorJointLimits(actor);
    actor.root.updateMatrixWorld(true);
    const offPost = (actor.bones.offhand ?? actor.bones.handL ?? actor.body).getWorldPosition(new THREE.Vector3());
    if (offPost.distanceTo(gW) > 0.025) {
      solvePalm(pChest);
      clampActorJointLimits(actor);
      actor.root.updateMatrixWorld(true);
    }
  };

  if (contactW > 0.01) {
    const nudgeHandBounded = (
      actor: BattleActor,
      anchor: typeof WEAPON_ANCHORS.liubaiBladeMid,
      goal: THREE.Vector3,
      w: number,
      poleWorld: THREE.Vector3,
      offZ?: number,
      offRange: readonly [number, number] = [0.47, 0.82],
    ): { handCorrM: number; axisCorrDeg: number } => {
      const curPt = getWeaponAnchorWorld(actor, anchor, new THREE.Vector3());
      const errVec = goal.clone().sub(curPt);
      const errLen = errVec.length();
      if (errLen < 1e-4) return { handCorrM: 0, axisCorrDeg: 0 };

      const handR = actor.bones.handR;
      const wep = actor.bones.weapon;
      if (!handR || !wep) return { handCorrM: 0, axisCorrDeg: 0 };

      const handPre = handR.getWorldPosition(new THREE.Vector3());
      const wepQuatPre = wep.getWorldQuaternion(new THREE.Quaternion());
      const axisPre = new THREE.Vector3(0, 0, 1).applyQuaternion(wepQuatPre).normalize();

      const maxHandShift = 0.088;
      const shift = Math.min(errLen, maxHandShift) * w;
      const handGoal = handPre.clone().addScaledVector(errVec, shift / errLen);
      // Use current FK right-elbow direction as IK pole so zero twist/clamp pop occurs!
      const shRW = (actor.bones.armR ?? actor.body).getWorldPosition(new THREE.Vector3());
      const elRW = (actor.bones.foreR ?? actor.body).getWorldPosition(new THREE.Vector3());
      const fkPoleR = elRW.clone().sub(shRW.clone().lerp(handPre, 0.5));
      const usePole = fkPoleR.lengthSq() > 1e-4 ? fkPoleR.normalize() : poleWorld;
      solveArmIKWorld(actor, 'R', handGoal, usePole, { weight: 1.0 });

      if (wep.parent) {
        actor.root.updateMatrixWorld(true);
        const qParInv = wep.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
        wep.quaternion.copy(qParInv).multiply(wepQuatPre).normalize();
      }

      const afterPt = getWeaponAnchorWorld(actor, anchor, new THREE.Vector3());
      const rem = goal.clone().sub(afterPt);
      if (rem.length() > 0.008) {
        const wepOrigin = wep.getWorldPosition(new THREE.Vector3());
        const dCur = afterPt.clone().sub(wepOrigin).normalize();
        const dGoal = goal.clone().sub(wepOrigin).normalize();
        const fullAng = Math.acos(clamp(dCur.dot(dGoal), -1, 1));
        const maxRot = (11.5 * Math.PI) / 180;
        const rotAng = Math.min(fullAng, maxRot) * w;
        if (rotAng > 1e-4) {
          const rotAxisW = new THREE.Vector3().crossVectors(dCur, dGoal);
          if (rotAxisW.lengthSq() > 1e-6) {
            rotAxisW.normalize();
            const qDeltaW = new THREE.Quaternion().setFromAxisAngle(rotAxisW, rotAng);
            const qParInv = wep.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
            const qNewW = qDeltaW.multiply(wep.getWorldQuaternion(new THREE.Quaternion()));
            wep.quaternion.copy(qParInv.multiply(qNewW)).normalize();
          }
        }
      }

      clampActorJointLimits(actor);
      if (offZ !== undefined) {
        lockOffhandPalmReachable(actor, offZ, offRange);
        clampActorJointLimits(actor);
      }
      actor.root.updateMatrixWorld(true);

      const handPost = handR.getWorldPosition(new THREE.Vector3());
      const axisPost = new THREE.Vector3(0, 0, 1).applyQuaternion(wep.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const axisCorrDeg = Math.acos(clamp(axisPre.dot(axisPost), -1, 1)) * (180 / Math.PI);
      return {
        handCorrM: +handPost.distanceTo(handPre).toFixed(4),
        axisCorrDeg: +axisCorrDeg.toFixed(2),
      };
    };

    const hPole = new THREE.Vector3(-0.3, -0.5, 0.8).normalize();
    const bPole = new THREE.Vector3(0.3, -0.6, -0.7).normalize();
    const hCorr = nudgeHandBounded(hero, WEAPON_ANCHORS.liubaiBladeMid, targetPt, contactW, hPole, 0.36, [0.30, 0.42]);
    const bCorr = nudgeHandBounded(boss, WEAPON_ANCHORS.shileiHalberdClash, targetPt, contactW, bPole, 0.54, [0.47, 0.82]);
    heroIkHandCorrM = hCorr.handCorrM;
    heroIkAxisCorrDeg = hCorr.axisCorrDeg;
    bossIkHandCorrM = bCorr.handCorrM;
    bossIkAxisCorrDeg = bCorr.axisCorrDeg;
  }

  // Post-contact deflection overlay
  if (actorT > spec.contactT && actorT < spec.contactT + 0.16 && boss.bones.weapon) {
    const defU = clamp01((actorT - spec.contactT) / 0.14);
    const defEnv = Math.sin(defU * Math.PI);
    boss.bones.weapon.rotation.x -= 0.12 * defEnv;
    boss.bones.weapon.rotation.y += 0.10 * defEnv;
    lockOffhandPalmReachable(boss, 0.58, [0.47, 0.82]);
    clampActorJointLimits(boss);
    boss.root.updateMatrixWorld(true);
  }

  const bossClashPost = getWeaponAnchorWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, new THREE.Vector3());
  const heroMidPost = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3());
  const weaponDistM = +bossClashPost.distanceTo(heroMidPost).toFixed(4);
  const contactPointWorld = bossClashPost.clone().add(heroMidPost).multiplyScalar(0.5);

  bossRes.limits = validateActorJointLimits(boss);
  heroRes.limits = validateActorJointLimits(hero);
  if (boss.bones.weapon) {
    // Measure distance from boss offhand palm to the halberd shaft segment [0.47..0.82]
    const sA = getWeaponAnchorWorld(boss, { bone: 'weapon', local: [0, 0, 0.47] }, new THREE.Vector3());
    const sB = getWeaponAnchorWorld(boss, { bone: 'weapon', local: [0, 0, 0.82] }, new THREE.Vector3());
    const offW = (boss.bones.offhand ?? boss.bones.handL ?? boss.body).getWorldPosition(new THREE.Vector3());
    const ab = sB.clone().sub(sA);
    const proj = clamp01(offW.clone().sub(sA).dot(ab) / Math.max(1e-6, ab.lengthSq()));
    bossRes.offhandDistM = +offW.distanceTo(sA.addScaledVector(ab, proj)).toFixed(4);
  }

  return {
    t: +rawT.toFixed(4),
    inHitstop,
    justContacted,
    contactPointWorld,
    weaponDistM,
    bossIkHandCorrM,
    bossIkAxisCorrDeg,
    heroIkHandCorrM,
    heroIkAxisCorrDeg,
    boss: bossRes,
    hero: heroRes,
  };
}
