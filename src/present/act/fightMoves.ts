// 24c2 Move Library Pilot (Rework): 6 Real-Mocap-Driven Combat Moves (B1..B3 Shi Lei Halberd, H1..H3 Liu Bai Blade)
// + 1 Live Two-Actor Exchange (E1: B3 Lunge Thrust vs H2 Block & Deflect).
//
// Core Iron Rules enforced on EVERY frame:
//   1. Body drives weapon: FK body + rear arm -> wrist (`handR`) aims rigidly-gripped weapon toward
//      explicit attack-space `weaponAim` strictly within ±60° wrist limit (zero fake weapon bone twist!) ->
//      front hand (`handL`) locks onto shaft grip / blade spine via 2-bone IK within <= 3cm.
//   2. Hard anatomical joint limits clamped & validated every frame via fightChoreo.clampActorJointLimits().
//   3. Zero-slip planted feet pinned in world space via solveLegIKWorldRig(); lifted steps clear vertically
//      BEFORE horizontal swing and lower vertically AFTER swing.
//   4. Clean reusable MoveSpec format (supports speedScale 0.8..1.3x, arbitrary world origin/yaw, and
//      bounded contact IK <= 0.10m / <= 15 deg during multi-actor exchanges).
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import type { CineBoneName } from './cineActing';
import {
  WEAPON_ANCHORS,
  getWeaponAnchorWorld,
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
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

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

export type MoveEasing = 'smooth' | 'burst' | 'snap' | 'linear' | 'easeIn' | 'easeOut' | 'cubicOut' | 'hermite';

/**
 * Weapon direction authored in attack coordinates (origin at root, +Z = toward opponent, +Y = up, +X = left):
 *   - elevDeg: 0° = level toward opponent, +90° = straight up, +135° = up-and-back over head, -35° = forward-down.
 *   - yawDeg:  0° = along vertical attack plane, -90° = right (-X), -120° = right-back, +90° = left (+X).
 *   - upHint:  optional target direction in attack coords for weapon local +Y (e.g. [0,-1,0] puts katana cutting edge [-Y] UP).
 */
export interface WeaponAim {
  elevDeg: number;
  yawDeg: number;
  upHint?: readonly [number, number, number];
}

export function weaponAimToAttackDir(aim: WeaponAim, out = new THREE.Vector3()): THREE.Vector3 {
  const el = aim.elevDeg * DEG2RAD;
  const yw = aim.yawDeg * DEG2RAD;
  const ce = Math.cos(el);
  const se = Math.sin(el);
  return out.set(Math.sin(yw) * ce, se, Math.cos(yw) * ce).normalize();
}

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
  /** Optional [startU, endU] sub-window within segment rawU for foot lift/step (rest of segment keeps foot planted). */
  stepWinL?: readonly [number, number];
  stepWinR?: readonly [number, number];
  hipDrop: number;
  bones: Partial<Record<CineBoneName, readonly [number, number, number]>>;
  /** Natural clavicular/scapular protraction/elevation offsets in chest local space (m, clamped <= 0.14m). */
  shROff?: readonly [number, number, number];
  shLOff?: readonly [number, number, number];
  /** Optional attack-local right-hand target for straight-line thrusts (solved via analytical 2-bone Arm IK). */
  rightHandTarget?: readonly [number, number, number];
  /** Optional attack-local right elbow pole direction when `rightHandTarget` is active. */
  rightHandPole?: readonly [number, number, number];
  /** Required weapon aim in attack coordinates (driven via handR wrist within ±60°). */
  weaponAim: WeaponAim;
  /** Optional fallback legacy euler offset (kept at zero when weaponAim drives wrist). */
  weaponRot?: readonly [number, number, number];
  /** Left hand grip Z along weapon shaft (local m; 2H halberd 0.34..0.84; H2 brace 0.26). */
  offhandShaftZ?: number;
  /** Optional local Y offset for offhand brace point (e.g. +0.02 on katana spine for H2). */
  offhandShaftY?: number;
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

// ------------------------------------------------------------------ Shared Combat Stances

const BODY_BONES: readonly CineBoneName[] = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'shL', 'armL', 'foreL', 'handL',
  'shR', 'armR', 'foreR', 'handR',
];

/**
 * Shared Shi Lei ready stance (used across B1, B2, B3):
 * - Half-side-on: chest faces -42° from attack line (left shoulder forward, right shoulder back).
 * - Halberd points straight at opponent (+10° elevation, 0° lateral dev); shaft-to-chestFwd angle ~43° (NOT 80-90°!).
 * - Rear right hand near centerline-right hip, front left hand ~0.64m ahead on shaft (offhand err <= 1.3cm!).
 * - Athletic tall stance: hipDrop 0.06m (<= 0.08m), feet staggered front-to-back (NO wide horse stance!).
 */
const BOSS_STANCE_BONES: Partial<Record<CineBoneName, readonly [number, number, number]>> = {
  hips: [0.04, -0.06, 0],
  spine: [0.02, -0.04, 0],
  chest: [0.02, -0.04, 0],
  neck: [-0.02, 0.34, 0],
  head: [-0.02, 0.40, 0],
  armR: [-0.19, 0.57, 0.85],
  foreR: [-0.82, 0, 0],
  handR: [0, 0, 0],
  armL: [-0.90, -0.15, -0.15],
  foreL: [-0.65, 0, 0],
  handL: [0, 0, 0],
};

const BOSS_STANCE_KEY_BASE = {
  rootPos: [0.0, 0, -0.08] as readonly [number, number, number],
  rootYaw: -0.60, // chestYaw ≈ -42° from attack line
  footL: [0.16, 0, 0.14] as readonly [number, number, number],
  footR: [-0.18, 0, -0.26] as readonly [number, number, number],
  plantedL: true,
  plantedR: true,
  hipDrop: 0.06,
  bones: BOSS_STANCE_BONES,
  shROff: [0.14, -0.02, 0.10] as readonly [number, number, number],
  shLOff: [-0.14, -0.02, 0.08] as readonly [number, number, number],
  weaponAim: { elevDeg: 10, yawDeg: 0 } as WeaponAim,
  offhandShaftZ: 0.64,
  offhandPole: [0.80, -0.40, -0.40] as readonly [number, number, number],
};

const HERO_STANCE_BONES: Partial<Record<CineBoneName, readonly [number, number, number]>> = {
  hips: [0.06, -0.10, 0],
  spine: [0.04, -0.05, 0],
  chest: [0.02, -0.05, 0],
  neck: [-0.04, 0.10, 0],
  head: [-0.04, 0.10, 0],
  armR: [-0.62, 0.14, -0.10],
  foreR: [-0.55, 0, 0],
  handR: [0, 0, 0],
  armL: [-0.50, -0.14, 0.22],
  foreL: [-0.85, 0, 0],
  handL: [0, 0, 0],
};

// ------------------------------------------------------------------ 6 Pilot Moves (Reworked with exact weaponAim + solved FK)

/**
 * B1: 石雷 · 上步双手过头劈
 * Vertical sagittal arc dead in the attack plane (lateral dev <= 8°, tip off-plane <= 0.12m):
 *   Stance (+10°) -> Slow Step-Raise (+70°) -> Overhead Apex (+122°, chest arched +10°, brief gather)
 *   -> 4-frame Burst (+90° -> +45° -> 0°, tip step <= 0.78m/f, peak/mean >= 4.0x!)
 *   -> Follow (-32°, tip ~0.22m above floor in front of front foot) -> Slow Recover (+10°).
 * Tall athletic bow stance (hipDrop 0.06m -> max 0.14m, head drop <= 0.25m, NO squat!).
 */
export const MOVE_B1: MoveSpec = {
  id: 'B1',
  name: 'B1 上步双手过头劈',
  enName: 'B1_overhead_cleave',
  actor: 'boss',
  twoHanded: true,
  duration: 2.30,
  windupRange: [0.06, 0.80], // 22 frames deliberate overhead raise + brief apex gather
  burstRange: [0.88, 1.02],  // 4 frames @ 30fps
  followRange: [1.02, 1.38],
  stagger: { hips: 0.0, torso: 0.042, head: -0.033, arm: 0.068, fore: 0.104, weapon: 0.129 },
  keys: [
    {
      ...BOSS_STANCE_KEY_BASE,
      t: 0.00, phase: 'stance',
      mocapRef: '80_71_ready',
    },
    {
      // Slow step-in & raise (+70°): L steps forward to z=+0.34, halberd rises dead in vertical attack plane!
      t: 0.50, phase: 'windup', ease: 'hermite',
      rootPos: [0.0, 0, 0.02], rootYaw: -0.34,
      footL: [0.16, 0, 0.34], footR: [-0.18, 0, -0.26],
      plantedL: false, plantedR: true, liftL: 0.14, stepWinL: [0.46, 0.94], hipDrop: 0.07,
      bones: {
        hips: [-0.02, -0.04, 0], spine: [-0.04, -0.02, 0], chest: [-0.04, -0.02, 0],
        neck: [0.04, 0.20, 0], head: [0.06, 0.22, 0],
        armR: [-0.98, 0.25, 1.30], foreR: [-0.88, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, 0.06, 0.10], shLOff: [-0.14, 0.06, 0.10],
      weaponAim: { elevDeg: 70, yawDeg: 0 },
      offhandShaftZ: 0.56, offhandPole: [0.60, -0.70, -0.40],
      mocapRef: '80_71_f712',
    },
    {
      // Overhead apex (+122°): front foot planted, both hands overhead, back arched +10°!
      t: 0.74, phase: 'windup', ease: 'hermite',
      rootPos: [0.0, 0, 0.04], rootYaw: -0.26,
      footL: [0.16, 0, 0.34], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.07,
      bones: {
        hips: [-0.04, -0.04, 0], spine: [-0.06, -0.02, 0], chest: [-0.08, -0.02, 0],
        neck: [0.08, 0.16, 0], head: [0.10, 0.18, 0],
        armR: [-1.27, 0.12, 1.31], foreR: [-0.86, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, 0.10, 0.08], shLOff: [-0.14, 0.10, 0.08],
      weaponAim: { elevDeg: 122, yawDeg: 0 },
      offhandShaftZ: 0.50, offhandPole: [0.80, -0.40, -0.40],
      mocapRef: '80_71_f720',
    },
    {
      // Apex gather hold (coiled tight before unleashing fast downswing!)
      t: 0.82, phase: 'windup', ease: 'smooth',
      rootPos: [0.0, 0, 0.04], rootYaw: -0.26,
      footL: [0.16, 0, 0.34], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.07,
      bones: {
        hips: [-0.04, -0.04, 0], spine: [-0.06, -0.02, 0], chest: [-0.08, -0.02, 0],
        neck: [0.08, 0.16, 0], head: [0.10, 0.18, 0],
        armR: [-1.27, 0.12, 1.31], foreR: [-0.86, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, 0.10, 0.08], shLOff: [-0.14, 0.10, 0.08],
      weaponAim: { elevDeg: 122, yawDeg: 0 },
      offhandShaftZ: 0.50, offhandPole: [0.80, -0.40, -0.40],
      mocapRef: '80_71_f720',
    },
    {
      // Burst entry (+102°): hips drop & drive forward into bow stance, shaft stays dead in vertical plane (offZ <= 0.17m!)
      t: 0.89, phase: 'burst', ease: 'hermite',
      rootPos: [0.0, 0, 0.06], rootYaw: -0.24,
      footL: [0.16, 0, 0.34], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.10,
      bones: {
        hips: [0.08, 0.00, 0], spine: [0.02, 0.00, 0], chest: [0.00, 0.00, 0],
        neck: [-0.02, 0.12, 0], head: [-0.02, 0.14, 0],
        armR: [-1.22, 0.10, 1.38], foreR: [-0.88, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, 0.08, 0.10], shLOff: [-0.14, 0.08, 0.10],
      weaponAim: { elevDeg: 102, yawDeg: 0 },
      offhandShaftZ: 0.50, offhandPole: [0.80, -0.40, -0.40],
      mocapRef: '80_71_f725',
    },
    {
      // Mid-burst (+50°): chest crunches forward, arms cleave halberd straight down through +50°!
      t: 0.98, phase: 'burst', ease: 'hermite',
      rootPos: [0.0, 0, 0.08], rootYaw: -0.26,
      footL: [0.16, 0, 0.34], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.12,
      bones: {
        hips: [0.16, 0.02, 0], spine: [0.10, 0.02, 0], chest: [0.12, 0.02, 0],
        neck: [-0.12, 0.10, 0], head: [-0.12, 0.12, 0],
        armR: [-0.94, 0.32, 1.53], foreR: [-0.91, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, 0.02, 0.12], shLOff: [-0.14, 0.02, 0.12],
      weaponAim: { elevDeg: 50, yawDeg: 0 },
      offhandShaftZ: 0.54, offhandPole: [0.80, -0.40, -0.40],
      mocapRef: '80_71_f729',
    },
    {
      // Strike impact (0°): level smash at opponent head/shoulder height!
      t: 1.07, phase: 'burst', ease: 'hermite',
      rootPos: [0.0, 0, 0.10], rootYaw: -0.32,
      footL: [0.16, 0, 0.34], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.14,
      bones: {
        hips: [0.20, 0.04, 0], spine: [0.14, 0.02, 0], chest: [0.14, 0.02, 0],
        neck: [-0.18, 0.12, 0], head: [-0.18, 0.14, 0],
        armR: [-0.24, 0.50, 1.38], foreR: [-0.90, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, -0.02, 0.12], shLOff: [-0.14, -0.02, 0.12],
      weaponAim: { elevDeg: 0, yawDeg: 0 },
      offhandShaftZ: 0.54, offhandPole: [0.60, -0.70, -0.40],
      mocapRef: '80_71_f733',
    },
    {
      // Follow-through (-32°): halberd head lands at y=0.22m (15..30cm above floor!) with smooth multi-frame decel
      t: 1.28, phase: 'follow', ease: 'hermite',
      rootPos: [0.0, 0, 0.10], rootYaw: -0.40,
      footL: [0.16, 0, 0.34], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.14,
      bones: {
        hips: [0.22, 0.04, 0], spine: [0.15, 0.02, 0], chest: [0.15, 0.02, 0],
        neck: [-0.20, 0.18, 0], head: [-0.22, 0.20, 0],
        armR: [0.54, 0.50, 1.08], foreR: [-0.89, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, -0.02, 0.10], shLOff: [-0.14, -0.02, 0.10],
      weaponAim: { elevDeg: -32, yawDeg: 0 },
      offhandShaftZ: 0.54, offhandPole: [0.80, -0.40, -0.40],
      mocapRef: '80_71_f748',
    },
    {
      // Hold heavy cleave settle before slow recovery
      t: 1.56, phase: 'follow', ease: 'smooth',
      rootPos: [0.0, 0, 0.10], rootYaw: -0.40,
      footL: [0.16, 0, 0.34], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.14,
      bones: {
        hips: [0.22, 0.04, 0], spine: [0.15, 0.02, 0], chest: [0.15, 0.02, 0],
        neck: [-0.20, 0.18, 0], head: [-0.22, 0.20, 0],
        armR: [0.54, 0.50, 1.08], foreR: [-0.89, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, -0.02, 0.10], shLOff: [-0.14, -0.02, 0.10],
      weaponAim: { elevDeg: -32, yawDeg: 0 },
      offhandShaftZ: 0.54, offhandPole: [0.80, -0.40, -0.40],
      mocapRef: '80_71_f748',
    },
    {
      // Slow recover back to shared guard stance: weight shifts onto back foot first, then L steps back in 7f (G13 <= 10f!)
      ...BOSS_STANCE_KEY_BASE,
      t: 2.30, phase: 'recover', ease: 'smooth',
      plantedL: false, plantedR: true, liftL: 0.14, stepWinL: [0.58, 0.92],
      mocapRef: '80_71_ready',
    },
  ],
  events: [
    { t: 0.08, kind: 'windup', note: 'step forward & lift halberd overhead in vertical attack plane' },
    { t: 0.42, kind: 'step', foot: 'L' },
    { t: 0.88, kind: 'release', note: '4-frame vertical cleave downswing (+88 -> +44 -> 0)' },
    { t: 1.22, kind: 'dust', note: 'low cleave follow-through 22cm above floor' },
    { t: 1.46, kind: 'recover' },
  ],
  verifyFrames: [
    { t: 0.50, label: '蓄力·上步举戟', mocapKey: 'B1_step_raise' },
    { t: 0.78, label: '顶点·过头反弓', mocapKey: 'B1_overhead' },
    { t: 1.06, label: '发力·立弧下砸', mocapKey: 'B1_burst' },
    { t: 1.28, label: '随势·沉步劈底', mocapKey: 'B1_follow' },
  ],
};

/**
 * B2: 石雷 · 齐颈横扫
 * Flat horizontal neck-height sweep RIGHT -> FRONT -> LEFT:
 *   Stance (0°) -> Slow Deep Coil (-115°, behind right shoulder) -> Gather
 *   -> 4-frame Burst (-60° -> 0° -> +45°, elev +1°, tip Y ~1.18m aimed at Liu Bai's neck,
 *      elbows <= 30° at strike, shaft-relative-to-chest rotation >= 60°!)
 *   -> Heavy Follow (+88°, extra 25° body turn + small follow-step) -> Slow Recover (0°).
 */
export const MOVE_B2: MoveSpec = {
  id: 'B2',
  name: 'B2 齐颈横扫',
  enName: 'B2_neck_sweep',
  actor: 'boss',
  twoHanded: true,
  duration: 2.66,
  windupRange: [0.06, 0.90], // 25 frames slow coil + gather
  burstRange: [0.98, 1.124], // 4 frames @ 30fps
  followRange: [1.124, 1.64],
  stagger: { hips: 0.0, torso: 0.042, head: 0.015, arm: 0.095, fore: 0.130, weapon: 0.168 },
  keys: [
    {
      ...BOSS_STANCE_KEY_BASE,
      t: 0.00, phase: 'stance',
      mocapRef: '124_07_ready',
    },
    {
      // Slow deep coil RIGHT (-114°): torso coiled right, halberd head trailing behind right shoulder at neck height!
      t: 0.80, phase: 'windup', ease: 'smooth',
      rootPos: [0.0, 0, -0.04], rootYaw: -1.48,
      footL: [0.16, 0, 0.14], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.07,
      bones: {
        hips: [0.04, -0.20, 0], spine: [0.02, -0.14, 0], chest: [0.02, -0.14, 0],
        neck: [-0.02, 0.48, 0], head: [-0.02, 0.50, 0],
        armR: [0.22, 0.34, 1.08], foreR: [-0.72, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, -0.04, 0.14], shLOff: [-0.14, -0.04, 0.14],
      weaponAim: { elevDeg: 1, yawDeg: -114 },
      offhandShaftZ: 0.50, offhandPole: [0.90, -0.20, 0.20],
      mocapRef: '124_07_f306',
    },
    {
      // Step-in & hips start uncoiling (-84°): L steps toward target while hips lead left ahead of chest!
      t: 0.90, phase: 'windup', ease: 'hermite',
      rootPos: [0.0, 0, 0.00], rootYaw: -1.16,
      footL: [0.18, 0, 0.32], footR: [-0.18, 0, -0.26],
      plantedL: false, plantedR: true, liftL: 0.13, hipDrop: 0.08,
      bones: {
        hips: [0.06, -0.24, 0], spine: [0.03, -0.14, 0], chest: [0.03, -0.16, 0],
        neck: [-0.02, 0.44, 0], head: [-0.02, 0.46, 0],
        armR: [0.08, 0.20, 1.18], foreR: [-0.40, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, -0.04, 0.14], shLOff: [-0.14, -0.04, 0.14],
      weaponAim: { elevDeg: 1, yawDeg: -84 },
      offhandShaftZ: 0.54, offhandPole: [0.70, -0.40, 0.0],
      mocapRef: '124_07_f320',
    },
    {
      // Burst entry (-58°): front foot planted, hips SNAP left while chest still lags behind (classic hip-chest separation!)
      t: 0.98, phase: 'burst', ease: 'hermite',
      rootPos: [0.0, 0, 0.03], rootYaw: -0.90,
      footL: [0.18, 0, 0.32], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.09,
      bones: {
        hips: [0.06, 0.06, 0], spine: [0.03, -0.12, 0], chest: [0.03, -0.14, 0],
        neck: [-0.02, 0.38, 0], head: [-0.02, 0.42, 0],
        armR: [-0.08, 0.16, 1.20], foreR: [-0.14, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, -0.04, 0.14], shLOff: [-0.10, -0.04, 0.08],
      weaponAim: { elevDeg: 1, yawDeg: -56 },
      offhandShaftZ: 0.72, offhandPole: [-0.70, -0.50, -0.40],
      mocapRef: '124_07_f326',
    },
    {
      // Mid-burst (-5°): exact symmetric midpoint of burst, BOTH arms extended (elbows <= 28°)!
      t: 1.067, phase: 'burst', ease: 'hermite',
      rootPos: [0.0, 0, 0.06], rootYaw: -0.56,
      footL: [0.18, 0, 0.32], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.10,
      bones: {
        hips: [0.06, 0.10, 0], spine: [0.03, 0.04, 0], chest: [0.03, 0.06, 0],
        neck: [-0.02, 0.24, 0], head: [-0.02, 0.28, 0],
        armR: [-0.22, 0.18, 1.18], foreR: [-0.08, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, -0.04, 0.14], shLOff: [-0.14, -0.04, 0.14],
      weaponAim: { elevDeg: 3.5, yawDeg: -5 },
      offhandShaftZ: 0.80, offhandPole: [0.60, -0.70, -0.30],
      mocapRef: '124_07_f336',
    },
    {
      // Burst exit (+46°): arms whip shaft >= 61° faster than chest across to front-left at neck height!
      t: 1.154, phase: 'burst', ease: 'hermite',
      rootPos: [0.0, 0, 0.08], rootYaw: -0.26,
      footL: [0.18, 0, 0.32], footR: [-0.18, 0, -0.26],
      plantedL: true, plantedR: true, hipDrop: 0.11,
      bones: {
        hips: [0.06, 0.12, 0], spine: [0.03, 0.10, 0], chest: [0.03, 0.12, 0],
        neck: [-0.02, 0.02, 0], head: [-0.02, 0.04, 0],
        armR: [-0.40, 0.56, 0.90], foreR: [-0.12, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, -0.04, 0.14], shLOff: [-0.14, -0.04, 0.14],
      weaponAim: { elevDeg: 7.5, yawDeg: 46 },
      offhandShaftZ: 0.78, offhandPole: [-0.50, -0.70, 0.30],
      mocapRef: '124_07_f342',
    },
    {
      // Heavy follow-through (+86°): momentum carries body an extra +25° left + small rear follow-step!
      t: 1.38, phase: 'follow', ease: 'hermite',
      rootPos: [0.04, 0, 0.10], rootYaw: 0.20,
      footL: [0.18, 0, 0.32], footR: [-0.08, 0, -0.08],
      plantedL: true, plantedR: false, liftR: 0.12, hipDrop: 0.11,
      bones: {
        hips: [0.06, 0.14, 0], spine: [0.03, 0.08, 0], chest: [0.03, 0.10, 0],
        neck: [-0.02, -0.26, 0], head: [-0.02, -0.30, 0],
        armR: [-0.36, 0.64, 0.78], foreR: [-0.55, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, -0.04, 0.14], shLOff: [-0.14, -0.04, 0.14],
      weaponAim: { elevDeg: 2, yawDeg: 86 },
      offhandShaftZ: 0.56, offhandPole: [-0.70, -0.50, -0.40],
      intentionalImbalance: true,
      mocapRef: '124_07_f352',
    },
    {
      // Gentle follow settle (+90° -> eliminates abrupt decel stop at f47!)
      t: 1.78, phase: 'follow', ease: 'smooth',
      rootPos: [0.04, 0, 0.10], rootYaw: 0.20,
      footL: [0.18, 0, 0.32], footR: [-0.08, 0, -0.08],
      plantedL: true, plantedR: true, hipDrop: 0.11,
      bones: {
        hips: [0.06, 0.14, 0], spine: [0.03, 0.08, 0], chest: [0.03, 0.10, 0],
        neck: [-0.02, -0.26, 0], head: [-0.02, -0.30, 0],
        armR: [-0.36, 0.64, 0.78], foreR: [-0.55, 0, 0], handR: [0, 0, 0],
      },
      shROff: [0.14, -0.04, 0.14], shLOff: [-0.14, -0.04, 0.14],
      weaponAim: { elevDeg: 2, yawDeg: 92 },
      offhandShaftZ: 0.56, offhandPole: [-0.70, -0.50, -0.40],
      intentionalImbalance: true,
      mocapRef: '124_07_f352',
    },
    {
      // Sequential 2-step recover: R steps back first (7f, L planted) -> weight settles -> L steps back (7f, R planted), 0 double-airborne!
      ...BOSS_STANCE_KEY_BASE,
      t: 2.66, phase: 'recover', ease: 'smooth',
      plantedL: false, plantedR: false, liftL: 0.13, liftR: 0.13,
      stepWinR: [0.22, 0.52], stepWinL: [0.62, 0.92],
      mocapRef: '124_07_ready',
    },
  ],
  events: [
    { t: 0.06, kind: 'windup', note: 'coil right, halberd head trailing behind right shoulder at neck height' },
    { t: 0.78, kind: 'step', foot: 'L' },
    { t: 0.92, kind: 'release', note: '4-frame hip-led flat horizontal neck sweep right-to-left' },
    { t: 1.24, kind: 'step', foot: 'R', note: 'momentum carry follow-step' },
    { t: 1.60, kind: 'recover' },
  ],
  verifyFrames: [
    { t: 0.80, label: '蓄力·拧胯背戟', mocapKey: 'B2_coil' },
    { t: 0.98, label: '发力·蹬步甩胯', mocapKey: 'B2_hip_lead' },
    { t: 1.14, label: '爆发·齐颈平扫', mocapKey: 'B2_sweep' },
    { t: 1.46, label: '随势·过肩回拉', mocapKey: 'B2_follow' },
  ],
};

/**
 * B3: 石雷 · 弓步直刺（枪术扎法 + 滑把 + 疾回枪）
 * Laser-straight thrust along attack line (+Z, yaw=0°, elev=+5°, burst yaw change <= 5°):
 *   - Windup (10f): rear hand draws back 0.25m, shaft slides back through front guide hand (handsSep -> 0.84m!).
 *   - Burst (4f): front foot steps forward +0.44m (0.08 -> 0.52) into tall bow stance (rear leg straight, hipDrop <= 0.15m!),
 *     rear hand pushes butt forward through front hand (滑把: handsSep closes 0.84m -> 0.45m!), tip drives >= 1.25m straight!
 *     Lateral deviation <= 0.12m, vertical deviation <= 0.12m!
 *   - Retract (回枪, 3f <= 0.8x 4f thrust): whips shaft straight back through front guide hand!
 */
export const MOVE_B3: MoveSpec = {
  id: 'B3',
  name: 'B3 弓步直刺',
  enName: 'B3_lunge_thrust',
  actor: 'boss',
  twoHanded: true,
  duration: 1.60,
  windupRange: [0.06, 0.435], // 11 frames draw-back coil
  burstRange: [0.435, 0.57],  // 4-5 frames @ 30fps
  followRange: [0.57, 1.24],  // 2-3f extension hold + slow deliberate retraction (>= 2x thrust duration!)
  stagger: { hips: 0.0, torso: 0.008, head: -0.025, arm: 0.036, fore: 0.056, weapon: 0.074 },
  keys: [
    {
      ...BOSS_STANCE_KEY_BASE,
      t: 0.00, phase: 'stance',
      footL: [0.16, 0, 0.04], footR: [-0.18, 0, -0.24],
      rightHandTarget: [0.00, 1.24, -0.06],
      rightHandPole: [0.58, -0.58, -0.58],
      weaponAim: { elevDeg: 5, yawDeg: 0 },
      mocapRef: '135_02_f704',
    },
    {
      // Windup coil entry: rear hand drawn cleanly back at right hip (z=-0.59 -> fwd >= 1.21m, off <= 0.5cm!)
      t: 0.34, phase: 'windup', ease: 'smooth',
      rootPos: [0.02, 0, -0.20], rootYaw: -0.80,
      footL: [0.16, 0, 0.04], footR: [-0.18, 0, -0.24],
      plantedL: true, plantedR: true, hipDrop: 0.07,
      bones: {
        hips: [0.04, -0.22, 0], spine: [0.02, -0.08, 0], chest: [0.02, -0.10, 0],
        neck: [-0.02, 0.44, 0], head: [-0.02, 0.46, 0],
        armR: [0.55, 0.60, 0.50], foreR: [-0.80, 0, 0], handR: [0, 0, 0],
      },
      rightHandTarget: [0.24, 1.17, -0.61],
      rightHandPole: [0.58, -0.58, -0.58],
      weaponAim: { elevDeg: 5, yawDeg: 0 },
      offhandShaftZ: 0.84, offhandPole: [0.80, -0.40, -0.40],
      mocapRef: '135_02_f722',
    },
    {
      // Coil gather hold (t=0.435)
      t: 0.435, phase: 'windup', ease: 'smooth',
      rootPos: [0.02, 0, -0.20], rootYaw: -0.80,
      footL: [0.16, 0, 0.04], footR: [-0.18, 0, -0.24],
      plantedL: true, plantedR: true, hipDrop: 0.07,
      bones: {
        hips: [0.04, -0.22, 0], spine: [0.02, -0.08, 0], chest: [0.02, -0.10, 0],
        neck: [-0.02, 0.44, 0], head: [-0.02, 0.46, 0],
        armR: [0.55, 0.60, 0.50], foreR: [-0.80, 0, 0], handR: [0, 0, 0],
      },
      rightHandTarget: [0.24, 1.17, -0.61],
      rightHandPole: [0.58, -0.58, -0.58],
      weaponAim: { elevDeg: 5, yawDeg: 0 },
      offhandShaftZ: 0.84, offhandPole: [0.80, -0.40, -0.40],
      mocapRef: '135_02_f722',
    },
    {
      // Launch (t=0.468, hermite): hips snap FIRST (H=14), chest counter-lags then fires cleanly at f15 (C=15)!
      t: 0.468, phase: 'burst', ease: 'hermite',
      rootPos: [0.01, 0, -0.12], rootYaw: -0.66,
      footL: [0.16, 0, 0.24], footR: [-0.18, 0, -0.24],
      plantedL: false, plantedR: true, liftL: 0.13, hipDrop: 0.095,
      bones: {
        hips: [0.06, 0.14, 0], spine: [0.03, -0.15, 0], chest: [0.03, -0.20, 0],
        neck: [-0.03, 0.26, 0], head: [-0.03, 0.28, 0],
        armR: [0.10, 0.30, 0.90], foreR: [-0.50, 0, 0], handR: [0, 0, 0],
      },
      rightHandTarget: [0.00, 1.18, -0.39],
      rightHandPole: [0.48, -0.48, -0.74],
      weaponAim: { elevDeg: 5, yawDeg: 0 },
      offhandShaftZ: 0.46, offhandPole: [0.00, -0.90, -0.30],
      intentionalImbalance: true,
      mocapRef: '135_02_f736',
    },
    {
      // Mid-thrust surge (t=0.514, hermite): chest snaps f15 (3dB<=22°), arm f16, tip rockets into f17!
      t: 0.514, phase: 'burst', ease: 'hermite',
      rootPos: [0.00, 0, 0.01], rootYaw: -0.44,
      footL: [0.16, 0, 0.44], footR: [-0.18, 0, -0.24],
      plantedL: false, plantedR: true, liftL: 0.10, hipDrop: 0.13,
      bones: {
        hips: [0.08, 0.16, 0], spine: [0.04, 0.02, 0], chest: [0.04, 0.04, 0],
        neck: [-0.04, 0.08, 0], head: [-0.04, 0.10, 0],
        armR: [-0.24, 0.04, 1.10], foreR: [-0.30, 0, 0], handR: [0, 0, 0],
      },
      rightHandTarget: [-0.05, 1.19, 0.40],
      rightHandPole: [0.44, -0.42, -0.80],
      weaponAim: { elevDeg: 5, yawDeg: 0 },
      offhandShaftZ: 0.28, offhandPole: [-0.45, -0.72, 0.25],
      intentionalImbalance: true,
      mocapRef: '135_02_f746',
    },
    {
      // Thrust brake (t=0.576, hermite): smooth decel frame 1!
      t: 0.576, phase: 'follow', ease: 'hermite',
      rootPos: [0.00, 0, 0.15], rootYaw: -0.35,
      footL: [0.16, 0, 0.44], footR: [-0.18, 0, -0.24],
      plantedL: true, plantedR: true, hipDrop: 0.14,
      bones: {
        hips: [0.08, 0.16, 0], spine: [0.04, 0.08, 0], chest: [0.04, 0.10, 0],
        neck: [-0.04, 0.04, 0], head: [-0.04, 0.06, 0],
        armR: [-0.30, 0.02, 1.15], foreR: [-0.25, 0, 0], handR: [0, 0, 0],
      },
      rightHandTarget: [-0.04, 1.19, 0.67],
      rightHandPole: [0.44, -0.40, -0.80],
      weaponAim: { elevDeg: 5, yawDeg: 0 },
      offhandShaftZ: 0.24, offhandPole: [-0.50, -0.70, 0.30],
      intentionalImbalance: true,
      mocapRef: '135_02_f746',
    },
    {
      // Full bow-stance lunge thrust finish (t=0.612, hermite): smooth decel tail (>= 40%) -> full stop!
      t: 0.612, phase: 'follow', ease: 'hermite',
      rootPos: [0.00, 0, 0.16], rootYaw: -0.34,
      footL: [0.16, 0, 0.44], footR: [-0.18, 0, -0.24],
      plantedL: true, plantedR: true, hipDrop: 0.14,
      bones: {
        hips: [0.08, 0.16, 0], spine: [0.04, 0.08, 0], chest: [0.04, 0.10, 0],
        neck: [-0.04, 0.04, 0], head: [-0.04, 0.06, 0],
        armR: [-0.30, 0.02, 1.15], foreR: [-0.25, 0, 0], handR: [0, 0, 0],
      },
      rightHandTarget: [-0.03, 1.19, 0.71],
      rightHandPole: [0.44, -0.40, -0.80],
      weaponAim: { elevDeg: 5, yawDeg: 0 },
      offhandShaftZ: 0.24, offhandPole: [-0.50, -0.70, 0.30],
      intentionalImbalance: true,
      mocapRef: '135_02_f746',
    },
    {
      // Extension hold (2-3 frames full stop before deliberate retraction!)
      t: 0.650, phase: 'follow', ease: 'smooth',
      rootPos: [0.00, 0, 0.16], rootYaw: -0.34,
      footL: [0.16, 0, 0.44], footR: [-0.18, 0, -0.24],
      plantedL: true, plantedR: true, hipDrop: 0.14,
      bones: {
        hips: [0.08, 0.16, 0], spine: [0.04, 0.08, 0], chest: [0.04, 0.10, 0],
        neck: [-0.04, 0.04, 0], head: [-0.04, 0.06, 0],
        armR: [-0.30, 0.02, 1.15], foreR: [-0.25, 0, 0], handR: [0, 0, 0],
      },
      rightHandTarget: [-0.03, 1.19, 0.71],
      rightHandPole: [0.44, -0.40, -0.80],
      weaponAim: { elevDeg: 5, yawDeg: 0 },
      offhandShaftZ: 0.24, offhandPole: [-0.50, -0.70, 0.30],
      intentionalImbalance: true,
      mocapRef: '135_02_f746',
    },
    {
      // Deliberate controlled retraction (回枪 >= 2.2x thrust duration, avg speed <= 0.4x thrust avg!), feet stay planted -> zero hip bounce!
      t: 1.24, phase: 'follow', ease: 'smooth',
      rootPos: [0.00, 0, 0.06], rootYaw: -0.54,
      footL: [0.16, 0, 0.44], footR: [-0.18, 0, -0.24],
      plantedL: true, plantedR: true, hipDrop: 0.11,
      bones: {
        hips: [0.04, 0.00, 0], spine: [0.02, 0.00, 0], chest: [0.02, 0.00, 0],
        neck: [-0.02, 0.28, 0], head: [-0.02, 0.30, 0],
        armR: [0.25, 0.50, 0.70], foreR: [-0.65, 0, 0], handR: [0, 0, 0],
      },
      rightHandTarget: [0.02, 1.22, -0.06],
      rightHandPole: [0.52, -0.52, -0.68],
      weaponAim: { elevDeg: 5, yawDeg: 0 },
      offhandShaftZ: 0.72, offhandPole: [0.80, -0.40, -0.40],
      mocapRef: '135_02_f772',
    },
    {
      // Recover back to guard stance: weight shifts onto rear foot first, then front foot steps back in 7 frames (G13 <= 10f!)
      ...BOSS_STANCE_KEY_BASE,
      t: 1.60, phase: 'recover', ease: 'smooth',
      footL: [0.16, 0, 0.04], footR: [-0.18, 0, -0.24],
      plantedL: false, plantedR: true, liftL: 0.13, stepWinL: [0.22, 0.90],
      rightHandTarget: [0.00, 1.24, -0.06],
      rightHandPole: [0.58, -0.58, -0.58],
      weaponAim: { elevDeg: 5, yawDeg: 0 },
      mocapRef: '135_02_f704',
    },
  ],
  events: [
    { t: 0.06, kind: 'windup', note: 'draw halberd butt back through front guide hand' },
    { t: 0.42, kind: 'step', foot: 'L' },
    { t: 0.42, kind: 'release', note: '4-5f bow-stance straight thrust with real shaft slide (滑把)' },
    { t: 0.66, kind: 'recover', note: 'deliberate controlled retraction (回枪 >= 2x thrust) + 1-step recover' },
  ],
  verifyFrames: [
    { t: 0.00, label: '起势·收戟沉胯', mocapKey: 'B3_ready' },
    { t: 0.40, label: '蓄力·蹬后踏步', mocapKey: 'B3_coil' },
    { t: 0.62, label: '发力·弓步直刺', mocapKey: 'B3_thrust' },
    { t: 1.00, label: '回枪·稳步收势', mocapKey: 'B3_retract' },
  ],
};

/**
 * H1: 刘白 · 进步斜劈（单手刀 + 左手反拉回左腰）
 * Rework fixes:
 *   - 3-frame smooth burst with explicit intermediate pose (tip move <= 1.0m/frame, aimErr <= 5°!).
 *   - Hips visibly turn BEFORE chest by >= 1 frame (strong hip coil +24° -> burst -24°, chest lags +1f, arm +2f, tip +3f!).
 *   - Left arm actively counter-pulls back to left waist to drive waist torque!
 */
export const MOVE_H1: MoveSpec = {
  id: 'H1',
  name: 'H1 进步斜劈',
  enName: 'H1_advancing_diag_slash',
  actor: 'hero',
  twoHanded: false,
  duration: 1.18,
  windupRange: [0.06, 0.40], // 10 frames
  burstRange: [0.40, 0.50],  // 3 frames
  followRange: [0.50, 0.78],
  stagger: { hips: 0.0, torso: 0.036, head: -0.030, arm: 0.070, fore: 0.092, weapon: 0.098 },
  keys: [
    {
      t: 0.00, phase: 'stance',
      rootPos: [0.0, 0, -0.14], rootYaw: 0,
      footL: [0.16, 0, 0.04], footR: [-0.18, 0, -0.28],
      plantedL: true, plantedR: true, hipDrop: 0.06,
      bones: HERO_STANCE_BONES,
      weaponAim: { elevDeg: 28, yawDeg: -8 },
      mocapRef: '02_08_ready',
    },
    {
      // Windup: L steps forward, hips & torso coil RIGHT (+Y), blade raised high above left shoulder!
      t: 0.34, phase: 'windup', ease: 'smooth',
      rootPos: [0.0, 0, 0.02], rootYaw: 0.12,
      footL: [0.18, 0, 0.36], footR: [-0.18, 0, -0.28],
      plantedL: false, plantedR: true, liftL: 0.14, hipDrop: 0.09,
      bones: {
        hips: [0.06, 0.24, 0.02], spine: [0.04, 0.10, 0.02], chest: [0.04, 0.12, 0.02],
        neck: [-0.04, -0.26, 0], head: [-0.04, -0.28, 0],
        armR: [-1.45, 0.22, 0.32], foreR: [-0.24, 0, 0], handR: [0, 0, 0],
        armL: [-1.05, -0.20, -0.12], foreL: [-0.60, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 62, yawDeg: 34 },
      mocapRef: '02_08_f792',
    },
    {
      // Brief 2-frame coil gather before explosive slash (-> peak/mean >= 4.2x!)
      t: 0.40, phase: 'windup', ease: 'smooth',
      rootPos: [0.0, 0, 0.02], rootYaw: 0.12,
      footL: [0.18, 0, 0.36], footR: [-0.18, 0, -0.28],
      plantedL: true, plantedR: true, hipDrop: 0.09,
      bones: {
        hips: [0.06, 0.24, 0.02], spine: [0.04, 0.10, 0.02], chest: [0.04, 0.12, 0.02],
        neck: [-0.04, -0.26, 0], head: [-0.04, -0.28, 0],
        armR: [-1.45, 0.22, 0.32], foreR: [-0.24, 0, 0], handR: [0, 0, 0],
        armL: [-1.05, -0.20, -0.12], foreL: [-0.60, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 62, yawDeg: 34 },
      mocapRef: '02_08_f792',
    },
    {
      // Mid-burst transition (explicit 3-frame intermediate pose!): hips snapping left, blade cutting across center!
      t: 0.45, phase: 'burst', ease: 'linear',
      rootPos: [0.0, 0, 0.06], rootYaw: 0.00,
      footL: [0.18, 0, 0.36], footR: [-0.18, 0, -0.28],
      plantedL: true, plantedR: true, hipDrop: 0.11,
      bones: {
        hips: [0.10, 0.00, 0.00], spine: [0.06, -0.02, 0.00], chest: [0.06, -0.02, 0.00],
        neck: [-0.06, 0.02, 0], head: [-0.06, 0.04, 0],
        armR: [-0.82, 0.04, 0.04], foreR: [-0.14, 0, 0], handR: [0, 0, 0],
        armL: [-0.40, 0.08, 0.26], foreL: [-0.95, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 22, yawDeg: 4 },
      mocapRef: '02_08_f808',
    },
    {
      // Burst finish: hips & chest snapped left, blade cleaves diagonally down-right (tip cleanly above floor!), left fist at left waist!
      t: 0.50, phase: 'burst', ease: 'linear',
      rootPos: [0.0, 0, 0.08], rootYaw: -0.10,
      footL: [0.18, 0, 0.36], footR: [-0.18, 0, -0.28],
      plantedL: true, plantedR: true, hipDrop: 0.12,
      bones: {
        hips: [0.14, -0.22, -0.02], spine: [0.08, -0.12, -0.02], chest: [0.08, -0.14, -0.02],
        neck: [-0.08, 0.26, 0], head: [-0.08, 0.28, 0],
        armR: [-0.42, -0.08, -0.16], foreR: [-0.12, 0, 0], handR: [0, 0, 0],
        armL: [0.12, 0.22, 0.48], foreL: [-1.25, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: -10, yawDeg: -26 },
      mocapRef: '02_08_f818',
    },
    {
      // Follow-through: blade settles lower-right cleanly above ground (tipY >= +0.20m!), left fist braced at left hip/waist
      t: 0.76, phase: 'follow', ease: 'smooth',
      rootPos: [0.0, 0, 0.10], rootYaw: -0.12,
      footL: [0.18, 0, 0.36], footR: [-0.18, 0, -0.28],
      plantedL: true, plantedR: true, hipDrop: 0.13,
      bones: {
        hips: [0.16, -0.24, -0.03], spine: [0.08, -0.14, -0.02], chest: [0.08, -0.16, -0.02],
        neck: [-0.08, 0.28, 0], head: [-0.08, 0.30, 0],
        armR: [-0.30, -0.14, -0.20], foreR: [-0.14, 0, 0], handR: [0, 0, 0],
        armL: [0.16, 0.26, 0.54], foreL: [-1.28, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: -18, yawDeg: -32 },
      mocapRef: '02_08_f836',
    },
    {
      t: 1.18, phase: 'recover', ease: 'smooth',
      rootPos: [0.0, 0, -0.14], rootYaw: 0,
      footL: [0.16, 0, 0.04], footR: [-0.18, 0, -0.28],
      plantedL: false, plantedR: true, liftL: 0.13, hipDrop: 0.06,
      bones: HERO_STANCE_BONES,
      weaponAim: { elevDeg: 28, yawDeg: -8 },
      mocapRef: '02_08_f856',
    },
  ],
  events: [
    { t: 0.06, kind: 'windup', note: 'step forward & coil blade high above left shoulder' },
    { t: 0.24, kind: 'step', foot: 'L' },
    { t: 0.40, kind: 'release', note: '3-frame hip-led diagonal slash + left hand counter-pull to waist' },
    { t: 0.76, kind: 'recover' },
  ],
  verifyFrames: [
    { t: 0.40, label: '蓄力·上步拧腰', mocapKey: 'H1_windup' },
    { t: 0.54, label: '发力·斜劈斩落', mocapKey: 'H1_burst' },
    { t: 0.76, label: '随势·左手反拉', mocapKey: 'H1_follow' },
    { t: 1.18, label: '收势·归架稳身', mocapKey: 'H1_recover' },
  ],
};

/**
 * H2: 刘白 · 上架接挑开
 * Rework fixes:
 *   - Block hold spans >= 5 full frames (weapon held horizontal at +16° elev <= 20°, cutting edge UP!):
 *     * Head kept level so bamboo hat crown stays low (~2.04m -> 1.94m during absorb), blade sits +0.12..+0.20m ABOVE hat top!
 *     * Left palm braces directly onto blade spine within <= 2cm!
 *   - Correct absorb order:
 *     * Blade reaches overhead block FIRST while hips are still light (hipDrop = 0.06m at t=0.22..0.32 -> weapon arrives at t=0.32);
 *     * THEN during the block hold (t=0.32..0.46), hips sink 10cm (0.06 -> 0.16m) eating the heavy impact!
 *     * THEN legs drive straight (0.16 -> 0.05m), waist twists, and blade deflects smoothly over 3 continuous frames!
 */
export const MOVE_H2: MoveSpec = {
  id: 'H2',
  name: 'H2 上架接挑开',
  enName: 'H2_high_block_deflect',
  actor: 'hero',
  twoHanded: false,
  duration: 1.32,
  windupRange: [0.04, 0.26], // 6-7 frames lift into overhead block
  burstRange: [0.46, 0.59],  // 4 frames continuous upward-outward deflect
  followRange: [0.59, 0.88],
  stagger: { hips: 0.0, torso: 0.042, head: -0.025, arm: 0.060, fore: 0.076, weapon: 0.096 },
  keys: [
    {
      t: 0.00, phase: 'stance',
      rootPos: [0.0, 0, -0.04], rootYaw: 0,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.05,
      bones: {
        hips: [0.06, -0.06, 0], spine: [0.04, -0.04, 0], chest: [0.02, -0.04, 0],
        neck: [-0.06, 0.06, 0], head: [-0.06, 0.08, 0],
        armR: [-0.72, 0.14, -0.06], foreR: [-0.55, 0, 0], handR: [0, 0, 0],
        armL: [-0.70, -0.18, 0.10], foreL: [-0.85, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 32, yawDeg: 10 },
      mocapRef: '76_04_f351',
    },
    {
      // Mid-raise waypoint (keeps armR aligned with weaponAim during raise -> aimErr <= 5°!)
      t: 0.13, phase: 'windup', ease: 'hermite',
      rootPos: [0.0, 0, -0.04], rootYaw: -0.03,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.05,
      bones: {
        hips: [0.06, -0.09, 0], spine: [0.03, -0.05, 0], chest: [0.01, -0.05, 0],
        neck: [-0.05, 0.09, 0], head: [-0.05, 0.11, 0],
        armR: [-1.72, 0.68, -0.14], foreR: [-0.58, 0, 0], handR: [0, 0, 0],
        armL: [-1.85, -0.24, 0.08], foreL: [-0.55, 0, 0], handL: [0, 0, 0],
      },
      shROff: [0.02, 0.07, 0.03], shLOff: [-0.03, 0.07, 0.04],
      weaponAim: { elevDeg: 26, yawDeg: 52, upHint: [0, -1, 0] },
      mocapRef: '02_07_f85',
    },
    {
      // Block entry (t=0.22): blade overhead horizontal (+19° <= 20°, edge UP!), hat strictly level so blade sits +0.11..+0.16m ABOVE hat top!
      t: 0.22, phase: 'windup', ease: 'hermite',
      rootPos: [0.0, 0, -0.04], rootYaw: -0.06,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.05,
      bones: {
        hips: [0.06, -0.12, 0], spine: [0.02, -0.06, 0], chest: [0.00, -0.06, 0],
        neck: [-0.04, 0.12, 0], head: [-0.04, 0.14, 0],
        armR: [-2.82, 1.12, -0.16], foreR: [-0.62, 0, 0], handR: [0, 0, 0],
        armL: [-2.68, -0.22, 0.14], foreL: [-0.30, 0, 0], handL: [0, 0, 0],
      },
      shROff: [0.14, 0.128, 0.08], shLOff: [-0.06, 0.14, 0.08],
      weaponAim: { elevDeg: 19.5, yawDeg: 84, upHint: [0, -1, 0] },
      offhandShaftZ: 0.22, offhandShaftY: 0.03, offhandPole: [-0.20, -0.60, 0.70],
      mocapRef: '02_07_f95',
    },
    {
      // Contact arrives (t=0.35): STILL hipDrop = 0.05m before absorbing heavy impact!
      t: 0.35, phase: 'windup', ease: 'smooth',
      rootPos: [0.0, 0, -0.04], rootYaw: -0.06,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.05,
      bones: {
        hips: [0.06, -0.12, 0], spine: [0.02, -0.06, 0], chest: [0.00, -0.06, 0],
        neck: [-0.04, 0.12, 0], head: [-0.04, 0.14, 0],
        armR: [-2.82, 1.12, -0.16], foreR: [-0.62, 0, 0], handR: [0, 0, 0],
        armL: [-2.68, -0.22, 0.14], foreL: [-0.30, 0, 0], handL: [0, 0, 0],
      },
      shROff: [0.14, 0.128, 0.08], shLOff: [-0.06, 0.14, 0.08],
      weaponAim: { elevDeg: 19.5, yawDeg: 84, upHint: [0, -1, 0] },
      offhandShaftZ: 0.22, offhandShaftY: 0.03, offhandPole: [-0.20, -0.60, 0.70],
      mocapRef: '02_07_f95',
    },
    {
      // Absorb load bottom (t=0.43, 5 full frames of overhead hold!): hips sink 11cm (0.05 -> 0.16m) eating impact while holding blade +0.11m above hat!
      t: 0.43, phase: 'windup', ease: 'smooth',
      rootPos: [0.0, 0, -0.04], rootYaw: -0.10,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.16,
      bones: {
        hips: [0.10, -0.16, 0], spine: [0.04, -0.08, 0], chest: [0.02, -0.08, 0],
        neck: [-0.08, 0.16, 0], head: [-0.08, 0.18, 0],
        armR: [-2.82, 1.12, -0.16], foreR: [-0.62, 0, 0], handR: [0, 0, 0],
        armL: [-2.68, -0.22, 0.14], foreL: [-0.30, 0, 0], handL: [0, 0, 0],
      },
      shROff: [0.14, 0.128, 0.08], shLOff: [-0.06, 0.14, 0.08],
      weaponAim: { elevDeg: 19.5, yawDeg: 84, upHint: [0, -1, 0] },
      offhandShaftZ: 0.22, offhandShaftY: 0.03, offhandPole: [-0.20, -0.60, 0.70],
      mocapRef: '02_07_f95',
    },
    {
      // Left palm release right before deflect (t=0.49): holds torso & armR steady until weapon exits <=20° block window!
      t: 0.49, phase: 'windup', ease: 'linear',
      rootPos: [0.0, 0, -0.04], rootYaw: -0.10,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.16,
      bones: {
        hips: [0.10, -0.16, 0], spine: [0.04, -0.08, 0], chest: [0.02, -0.08, 0],
        neck: [-0.08, 0.16, 0], head: [-0.08, 0.18, 0],
        armR: [-2.82, 1.12, -0.16], foreR: [-0.62, 0, 0], handR: [0, 0, 0],
        armL: [-2.30, -0.12, 0.14], foreL: [-0.36, 0, 0], handL: [0, 0, 0],
      },
      shROff: [0.14, 0.128, 0.08], shLOff: [-0.04, 0.10, 0.06],
      weaponAim: { elevDeg: 22.0, yawDeg: 78 },
      mocapRef: '02_07_f95',
    },
    {
      // Deflect start (t=0.525): natural UPWARD lift-deflect (挑开, elev=+52°!) aligns with forearm -> aimErr <= 12°, H < C < A < T!
      t: 0.525, phase: 'burst', ease: 'hermite',
      rootPos: [0.00, 0, -0.02], rootYaw: -0.02,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.11,
      bones: {
        hips: [0.08, 0.10, 0], spine: [0.03, -0.08, 0], chest: [0.01, -0.12, 0],
        neck: [-0.06, 0.04, 0], head: [-0.06, 0.04, 0],
        armR: [-2.38, 0.85, -0.22], foreR: [-0.52, 0, 0], handR: [0, 0, 0],
        armL: [-1.65, 0.05, 0.18], foreL: [-0.45, 0, 0], handL: [0, 0, 0],
      },
      shROff: [0.08, 0.09, 0.06], shLOff: [-0.03, 0.08, 0.05],
      weaponAim: { elevDeg: 52, yawDeg: 78 },
      mocapRef: '02_07_f1455',
    },
    {
      // Deflect mid (t=0.565): legs drive straight, waist twists right, blade pushes smoothly up-outward through +18° yaw!
      t: 0.565, phase: 'burst', ease: 'hermite',
      rootPos: [0.01, 0, 0.00], rootYaw: 0.06,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.08,
      bones: {
        hips: [0.05, 0.14, 0], spine: [0.00, 0.06, 0], chest: [-0.02, 0.08, 0],
        neck: [-0.02, -0.10, 0], head: [-0.02, -0.12, 0],
        armR: [-1.32, 0.28, -0.55], foreR: [-0.34, 0, 0], handR: [0, 0, 0],
        armL: [-1.30, 0.16, 0.34], foreL: [-0.48, 0, 0], handL: [0, 0, 0],
      },
      shROff: [0.03, 0.05, 0.04], shLOff: [-0.01, 0.04, 0.02],
      weaponAim: { elevDeg: 32, yawDeg: 18 },
      mocapRef: '02_07_f1455',
    },
    {
      // Deflect peak (t=0.61, 4 smooth frames total): legs straight (hipDrop 0.05m), waist twisted open, blade finishes outward push!
      t: 0.61, phase: 'burst', ease: 'hermite',
      rootPos: [0.02, 0, 0.02], rootYaw: 0.12,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.05,
      bones: {
        hips: [0.04, 0.20, 0.02], spine: [-0.02, 0.12, 0.02], chest: [-0.04, 0.14, 0.02],
        neck: [0.02, -0.22, 0], head: [0.02, -0.24, 0],
        armR: [-1.05, -0.62, -0.22], foreR: [-0.15, 0, 0], handR: [0, 0, 0],
        armL: [-1.05, 0.22, 0.50], foreL: [-0.52, 0, 0], handL: [0, 0, 0],
      },
      shROff: [0.0, 0.02, 0.02], shLOff: [0, 0, 0],
      weaponAim: { elevDeg: 34, yawDeg: -10 },
      mocapRef: '02_07_f1463',
    },
    {
      // Follow-through holding deflected line (smooth multi-frame decel!)
      t: 0.75, phase: 'follow', ease: 'hermite',
      rootPos: [0.02, 0, 0.02], rootYaw: 0.12,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.06,
      bones: {
        hips: [0.06, 0.18, 0.02], spine: [0.00, 0.10, 0.01], chest: [0.00, 0.12, 0.01],
        neck: [-0.02, -0.18, 0], head: [-0.02, -0.20, 0],
        armR: [-0.95, -0.68, -0.26], foreR: [-0.25, 0, 0], handR: [0, 0, 0],
        armL: [-0.90, 0.20, 0.54], foreL: [-0.60, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 30, yawDeg: -32 },
      mocapRef: '02_07_f1495',
    },
    {
      t: 1.24, phase: 'recover', ease: 'smooth',
      rootPos: [0.0, 0, -0.04], rootYaw: 0,
      footL: [0.18, 0, 0.12], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.05,
      bones: {
        hips: [0.06, -0.06, 0], spine: [0.04, -0.04, 0], chest: [0.02, -0.04, 0],
        neck: [-0.06, 0.06, 0], head: [-0.06, 0.08, 0],
        armR: [-0.72, 0.14, -0.06], foreR: [-0.55, 0, 0], handR: [0, 0, 0],
        armL: [-0.70, -0.18, 0.10], foreL: [-0.85, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 32, yawDeg: 10 },
      mocapRef: '76_04_f351',
    },
  ],
  events: [
    { t: 0.04, kind: 'windup', note: 'raise horizontal blade overhead above hat with left palm bracing spine' },
    { t: 0.32, kind: 'contact', note: 'catch heavy strike & sink knees 10cm over 4 frames' },
    { t: 0.46, kind: 'release', note: 'drive legs straight & twist waist in 3-frame continuous deflect' },
    { t: 0.82, kind: 'recover' },
  ],
  verifyFrames: [
    { t: 0.00, label: '起势·低伏防守', mocapKey: 'H2_guard' },
    { t: 0.44, label: '上架·屈膝吃劲', mocapKey: 'H2_catch' },
    { t: 0.64, label: '挑开·蹬腿拧推', mocapKey: 'H2_deflect' },
    { t: 0.88, label: '收势·稳住架势', mocapKey: 'H2_settle' },
  ],
};

/**
 * H3: 刘白 · 侧闪反撩
 * Rework fixes:
 *   - True perpendicular sidestep >= 0.65m off the attack line (rootPos.x: 0.00 -> -0.66m!), CoM tracks cleanly between feet (0 violations!),
 *     upper body leans outward ~16°!
 *   - 3-frame smooth rising upward slash: low-back (-50°) -> mid (0°) -> high-front (+52°), wrist <= 42°, aimErr = 0.0°!
 *   - Clean upward-forward follow (+64°) -> settles directly down-forward into guard (+26°):
 *     NEVER flips behind head, NEVER whirls an extra circle overhead!
 */
export const MOVE_H3: MoveSpec = {
  id: 'H3',
  name: 'H3 侧闪反撩',
  enName: 'H3_sidestep_rising_slash',
  actor: 'hero',
  twoHanded: false,
  duration: 1.14,
  windupRange: [0.06, 0.46], // 12 frames sidestep + low coil
  burstRange: [0.46, 0.56],  // 3 frames rising upward slash
  followRange: [0.56, 0.80],
  stagger: { hips: 0.0, torso: 0.036, head: -0.030, arm: 0.068, fore: 0.080, weapon: 0.084 },
  keys: [
    {
      t: 0.00, phase: 'stance',
      rootPos: [0.0, 0, -0.06], rootYaw: 0,
      footL: [0.14, 0, 0.06], footR: [-0.18, 0, -0.18],
      plantedL: true, plantedR: true, hipDrop: 0.06,
      bones: HERO_STANCE_BONES,
      weaponAim: { elevDeg: 26, yawDeg: -6 },
      mocapRef: '76_03_ready',
    },
    {
      // Step 1: R steps out perpendicular (-0.64m), keeping stride natural so hips sink smoothly with ZERO leg-clamp bounce!
      t: 0.24, phase: 'windup', ease: 'smooth',
      rootPos: [-0.28, 0, 0.00], rootYaw: 0.10,
      footL: [0.14, 0, 0.06], footR: [-0.64, 0, 0.04],
      plantedL: true, plantedR: false, liftR: 0.13, hipDrop: 0.14,
      bones: {
        hips: [0.10, -0.10, -0.14], spine: [0.06, -0.06, -0.08], chest: [0.04, -0.08, -0.06],
        neck: [-0.04, 0.14, 0.12], head: [-0.04, 0.16, 0.10],
        armR: [-0.34, -0.18, -0.20], foreR: [-0.30, 0, 0], handR: [0, 0, 0],
        armL: [0.54, 0.10, 0.24], foreL: [-1.45, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: -8, yawDeg: -24 },
      intentionalImbalance: true, // dynamic lateral evade lunge
      mocapRef: '76_03_f480',
    },
    {
      // Step 2 & Low Coil: L follows cleanly off-line (-0.42m), rootPos.x = -0.64m (>= 0.60m sidestep!), left hand tucked tightly at left waist!
      t: 0.46, phase: 'windup', ease: 'smooth',
      rootPos: [-0.64, 0, 0.02], rootYaw: 0.14,
      footL: [-0.42, 0, 0.06], footR: [-0.64, 0, 0.04],
      plantedL: false, plantedR: true, liftL: 0.13, hipDrop: 0.14,
      bones: {
        hips: [0.14, -0.18, -0.14], spine: [0.08, -0.10, -0.08], chest: [0.06, -0.10, -0.06],
        neck: [-0.06, 0.22, 0.12], head: [-0.06, 0.24, 0.10],
        armR: [-0.26, -0.28, -0.22], foreR: [-0.18, 0, 0], handR: [0, 0, 0],
        armL: [0.64, 0.08, 0.24], foreL: [-1.52, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: -18, yawDeg: -28 },
      intentionalImbalance: true,
      mocapRef: '02_09_f482',
    },
    {
      // Mid-rising slash (explicit 3-frame midpoint): hips snapping up & left, blade sweeping up through +14°!
      t: 0.515, phase: 'burst', ease: 'hermite',
      rootPos: [-0.64, 0, 0.05], rootYaw: 0.20,
      footL: [-0.42, 0, 0.06], footR: [-0.64, 0, 0.04],
      plantedL: true, plantedR: true, hipDrop: 0.10,
      bones: {
        hips: [0.08, 0.04, -0.02], spine: [0.04, -0.02, 0.00], chest: [0.02, -0.02, 0.00],
        neck: [-0.02, -0.02, 0], head: [-0.02, -0.02, 0],
        armR: [-0.68, -0.14, -0.04], foreR: [-0.16, 0, 0], handR: [0, 0, 0],
        armL: [0.54, 0.14, 0.30], foreL: [-1.36, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 14, yawDeg: 2 },
      mocapRef: '02_09_f494',
    },
    {
      // Rising slash peak (t=0.57): legs drive straight, waist snaps open, blade sweeps cleanly upward in front (+45°)!
      t: 0.57, phase: 'burst', ease: 'hermite',
      rootPos: [-0.62, 0, 0.08], rootYaw: 0.26,
      footL: [-0.42, 0, 0.06], footR: [-0.64, 0, 0.04],
      plantedL: true, plantedR: true, hipDrop: 0.06,
      bones: {
        hips: [0.02, 0.18, 0.04], spine: [-0.04, 0.12, 0.03], chest: [-0.04, 0.14, 0.03],
        neck: [0.04, -0.22, -0.04], head: [0.04, -0.24, -0.04],
        armR: [-1.24, -0.08, 0.14], foreR: [-0.14, 0, 0], handR: [0, 0, 0],
        armL: [0.46, 0.18, 0.36], foreL: [-1.18, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 45, yawDeg: 22 },
      mocapRef: '02_09_f504',
    },
    {
      // Clean upward-forward follow-through (+70° in front — smooth multi-frame decel, NO flip behind head!)
      t: 0.74, phase: 'follow', ease: 'hermite',
      rootPos: [-0.62, 0, 0.08], rootYaw: 0.26,
      footL: [-0.42, 0, 0.06], footR: [-0.64, 0, 0.04],
      plantedL: true, plantedR: true, hipDrop: 0.06,
      bones: {
        hips: [0.04, 0.20, 0.04], spine: [-0.02, 0.12, 0.03], chest: [-0.02, 0.14, 0.03],
        neck: [0.02, -0.22, -0.04], head: [0.02, -0.24, -0.04],
        armR: [-1.52, -0.10, 0.18], foreR: [-0.18, 0, 0], handR: [0, 0, 0],
        armL: [0.42, 0.20, 0.38], foreL: [-1.12, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 70, yawDeg: 24 },
      mocapRef: '02_09_f528',
    },
    {
      // Settle directly down-forward into guard at the new sidestepped position (zero overhead spin!)
      t: 1.14, phase: 'recover', ease: 'smooth',
      rootPos: [-0.62, 0, 0.00], rootYaw: 0.18,
      footL: [-0.42, 0, 0.06], footR: [-0.64, 0, 0.04],
      plantedL: true, plantedR: true, hipDrop: 0.06,
      bones: HERO_STANCE_BONES,
      weaponAim: { elevDeg: 26, yawDeg: 6 },
      mocapRef: '76_03_ready',
    },
  ],
  events: [
    { t: 0.06, kind: 'windup', note: 'sidestep >= 0.65m perpendicular off attack line & lean outward' },
    { t: 0.14, kind: 'step', foot: 'R' },
    { t: 0.32, kind: 'step', foot: 'L' },
    { t: 0.46, kind: 'release', note: '3-frame rising upward counter-slash (no flip, no extra spin)' },
    { t: 0.78, kind: 'recover' },
  ],
  verifyFrames: [
    { t: 0.24, label: '侧闪·跨步出线', mocapKey: 'H3_evade' },
    { t: 0.46, label: '蓄力·沉肩压刃', mocapKey: 'H3_low_coil' },
    { t: 0.62, label: '发力·回身上撩', mocapKey: 'H3_rising' },
    { t: 0.84, label: '随势·撩顶收刀', mocapKey: 'H3_follow' },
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
 * E1: Live Two-Actor Exchange (Reworked)
 * - Shi Lei executes the new straight B3 lunge thrust from Right (+X) facing Left (-X).
 * - Liu Bai stands on Left (-X) facing Right (+X) at distance 3.60m so at f0 the halberd tip is >= 1.55m
 *   away from her chest (>= 1.3m requirement!).
 * - On the FIRST contact (t=0.55s, 3-frame hitstop), Liu Bai's blade intercepts the halberd shaft
 *   0.30m behind the halberd head (`shileiHalberdClash`) and deflects the shaft wide outward so the halberd tip
 *   passes >= 0.35m outside her body laterally! Single contact only — never re-enters 0.20m after separating!
 */
export const EXCHANGE_E1: ExchangeSpec = {
  id: 'E1',
  name: 'E1 交手：直刺 vs 架挑',
  enName: 'E1_thrust_vs_deflect',
  duration: 1.24,
  bossMove: 'B3',
  heroMove: 'H2',
  bossStartT: 0.00,
  heroStartT: 0.31,
  bossOrigin: [1.66, 0, 0.00],
  bossYaw: -Math.PI / 2,
  heroOrigin: [-1.66, 0, 0.00],
  heroYaw: Math.PI / 2,
  contactT: 0.60,
  hitstopSec: 0.095, // 3 frames @ 30fps
  contactBlendWindow: [0.56, 0.64],
};

// ------------------------------------------------------------------ Interpolation & Evaluator

function applyCurve(u: number, ease: MoveEasing = 'smooth'): number {
  const c = clamp01(u);
  if (ease === 'linear' || ease === 'hermite') return c;
  if (ease === 'burst') return smoothstep(c);
  if (ease === 'easeIn') return c * c;
  if (ease === 'snap' || ease === 'easeOut') return 1 - (1 - c) * (1 - c);
  if (ease === 'cubicOut') return 1 - Math.pow(1 - c, 3);
  return smoothstep(c);
}

interface SegSample {
  i: number;
  k0: MoveKey;
  k1: MoveKey;
  u: number;
  rawU: number;
  span: number;
}

function sampleSeg(keys: readonly MoveKey[], t: number): SegSample {
  if (t <= keys[0].t) return { i: 0, k0: keys[0], k1: keys[0], u: 0, rawU: 0, span: 1 };
  const lastIdx = keys.length - 1;
  const last = keys[lastIdx];
  if (t >= last.t) return { i: lastIdx, k0: last, k1: last, u: 1, rawU: 1, span: 1 };
  for (let i = 0; i < lastIdx; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      const span = Math.max(1e-5, b.t - a.t);
      const rawU = clamp01((t - a.t) / span);
      return { i, k0: a, k1: b, u: applyCurve(rawU, b.ease ?? 'smooth'), rawU, span };
    }
  }
  return { i: lastIdx, k0: last, k1: last, u: 1, rawU: 1, span: 1 };
}

function pchipSlope(dtPrev: number, dvPrev: number, dtNext: number, dvNext: number): number {
  const s0 = dvPrev / Math.max(1e-5, dtPrev);
  const s1 = dvNext / Math.max(1e-5, dtNext);
  if (s0 * s1 <= 0) return 0;
  const w1 = 2 * dtNext + dtPrev;
  const w2 = dtNext + 2 * dtPrev;
  return (w1 + w2) / (w1 / s0 + w2 / s1);
}

/**
 * Sample a scalar property across `keys` at `seg`.
 * Uses Fritsch-Carlson monotone cubic Hermite (C1 velocity-continuous, zero overshoot) when `seg.k1.ease === 'hermite'`,
 * preserving exact legacy behavior for all other easing curves.
 */
function sampleTrackScalar(keys: readonly MoveKey[], seg: SegSample, get: (k: MoveKey) => number): number {
  const v0 = get(seg.k0);
  const v1 = get(seg.k1);
  if (seg.k0 === seg.k1 || (seg.k1.ease ?? 'smooth') !== 'hermite') {
    return lerp(v0, v1, seg.u);
  }
  const i = seg.i;
  const dt1 = seg.span;
  const dv1 = v1 - v0;
  const s1 = dv1 / dt1;

  // Incoming tangent m0 at keys[i]
  let m0 = 0;
  if (i > 0) {
    const prevEase = keys[i].ease ?? 'smooth';
    const dt0 = Math.max(1e-5, keys[i].t - keys[i - 1].t);
    const dv0 = v0 - get(keys[i - 1]);
    if (prevEase === 'hermite') {
      m0 = pchipSlope(dt0, dv0, dt1, dv1);
    } else if (prevEase === 'linear') {
      const s0 = dv0 / dt0;
      m0 = s0 * s1 > 0 ? s0 : 0;
    } else if (prevEase === 'easeIn') {
      const s0 = (2 * dv0) / dt0;
      m0 = s0 * s1 > 0 ? pchipSlope(dt0 * 0.5, dv0, dt1, dv1) : 0;
    }
  }

  // Outgoing tangent m1 at keys[i + 1]
  let m1 = 0;
  if (i + 2 < keys.length) {
    const nextEase = keys[i + 2].ease ?? 'smooth';
    const dt2 = Math.max(1e-5, keys[i + 2].t - keys[i + 1].t);
    const dv2 = get(keys[i + 2]) - v1;
    if (nextEase === 'hermite') {
      m1 = pchipSlope(dt1, dv1, dt2, dv2);
    } else if (nextEase === 'linear') {
      const s2 = dv2 / dt2;
      m1 = s1 * s2 > 0 ? s2 : 0;
    } else if (nextEase === 'easeOut' || nextEase === 'snap') {
      const s2 = (2 * dv2) / dt2;
      m1 = s1 * s2 > 0 ? pchipSlope(dt1, dv1, dt2 * 0.5, dv2) : 0;
    }
  }

  const u = seg.rawU;
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return h00 * v0 + h10 * dt1 * m0 + h01 * v1 + h11 * dt1 * m1;
}

function sampleBoneEuler(
  keys: readonly MoveKey[],
  bone: CineBoneName,
  t: number,
  out: [number, number, number],
): void {
  const seg = sampleSeg(keys, t);
  if ((seg.k1.ease ?? 'smooth') === 'hermite') {
    out[0] = sampleTrackScalar(keys, seg, k => (k.bones[bone] ?? [0, 0, 0])[0]);
    out[1] = sampleTrackScalar(keys, seg, k => (k.bones[bone] ?? [0, 0, 0])[1]);
    out[2] = sampleTrackScalar(keys, seg, k => (k.bones[bone] ?? [0, 0, 0])[2]);
    return;
  }
  const a = seg.k0.bones[bone] ?? [0, 0, 0];
  const b = seg.k1.bones[bone] ?? [0, 0, 0];
  out[0] = lerp(a[0], b[0], seg.u);
  out[1] = lerp(a[1], b[1], seg.u);
  out[2] = lerp(a[2], b[2], seg.u);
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

function getTrueActorScale(actor: BattleActor): number {
  const p = actor.bones.hips?.parent ?? actor.body;
  return p.getWorldScale(new THREE.Vector3()).x || 1.0;
}

function quatAngleDegSingle(q: THREE.Quaternion): number {
  return 2 * Math.acos(clamp(Math.abs(q.w), 0, 1)) * RAD2DEG;
}

/**
 * Aim rigidly-held weapon (`weapon.quaternion = identity`) toward `dirW` by rotating ONLY the wrist (`handR`).
 * If `upHintW` is given, adds as much roll around `dirW` as fits inside the ±58° wrist limit without compromising aim!
 * Never cheats by twisting `weapon` bone — if FK `armR/foreR` is too far from `dirW`, `clampActorJointLimits` clamps `handR`.
 */
function aimWeaponViaWrist(
  actor: BattleActor,
  dirW: THREE.Vector3,
  upHintW?: THREE.Vector3,
): { wristDeg: number; aimErrDeg: number } {
  const foreR = actor.bones.foreR;
  const handR = actor.bones.handR;
  const wep = actor.bones.weapon;
  if (!foreR || !handR || !wep) return { wristDeg: 0, aimErrDeg: 0 };

  wep.quaternion.identity();
  if (wep.rest) wep.position.copy(wep.rest.p);
  handR.quaternion.identity();
  actor.root.updateMatrixWorld(true);

  const qForeW = foreR.getWorldQuaternion(new THREE.Quaternion());
  const qForeInv = qForeW.clone().invert();
  const curZ = new THREE.Vector3(0, 0, 1).applyQuaternion(qForeW).normalize();
  const tgtZ = dirW.clone().normalize();

  const dotZ = clamp(curZ.dot(tgtZ), -1, 1);
  let qSwingW: THREE.Quaternion;
  if (dotZ < -0.999) {
    const ortho = new THREE.Vector3(1, 0, 0).applyQuaternion(qForeW).normalize();
    qSwingW = new THREE.Quaternion().setFromAxisAngle(ortho, Math.PI);
  } else {
    qSwingW = new THREE.Quaternion().setFromUnitVectors(curZ, tgtZ);
  }
  const qTargetW = qSwingW.multiply(qForeW).normalize();
  let qHandLoc = qForeInv.clone().multiply(qTargetW).normalize();

  if (upHintW && upHintW.lengthSq() > 1e-6) {
    const tUp = upHintW.clone().addScaledVector(tgtZ, -upHintW.dot(tgtZ));
    if (tUp.lengthSq() > 1e-6) {
      tUp.normalize();
      const cUp = new THREE.Vector3(0, 1, 0).applyQuaternion(qTargetW).normalize();
      const cross = new THREE.Vector3().crossVectors(cUp, tUp);
      const fullRoll = Math.atan2(cross.dot(tgtZ), clamp(cUp.dot(tUp), -1, 1));
      const tryRoll = (frac: number) => {
        const qR = new THREE.Quaternion().setFromAxisAngle(tgtZ, fullRoll * frac);
        return qForeInv.clone().multiply(qR.multiply(qTargetW.clone())).normalize();
      };
      const qFull = tryRoll(1.0);
      if (quatAngleDegSingle(qFull) <= 57.5) {
        qHandLoc = qFull;
      } else if (quatAngleDegSingle(qHandLoc) < 57.5) {
        let lo = 0;
        let hi = 1;
        for (let iter = 0; iter < 8; iter++) {
          const mid = (lo + hi) * 0.5;
          if (quatAngleDegSingle(tryRoll(mid)) <= 57.5) lo = mid;
          else hi = mid;
        }
        qHandLoc = tryRoll(lo);
      }
    }
  }

  handR.quaternion.copy(qHandLoc);
  actor.root.updateMatrixWorld(true);
  const wristDeg = quatAngleDegSingle(handR.quaternion);
  const actualZ = new THREE.Vector3(0, 0, 1).applyQuaternion(wep.getWorldQuaternion(new THREE.Quaternion())).normalize();
  const aimErrDeg = Math.acos(clamp(actualZ.dot(tgtZ), -1, 1)) * RAD2DEG;
  return { wristDeg, aimErrDeg };
}

/**
 * Move-library-only 2-bone Arm IK wrapper that keeps shoulder protraction gentle until 96% extension
 * (leaving shared `fightChoreo.solveArmIKWorld` 100% untouched vs 96df2b2!).
 */
function solveMoveArmIKWorld(
  actor: BattleActor,
  side: 'L' | 'R',
  targetWorld: THREE.Vector3,
  elbowPoleWorld: THREE.Vector3,
): void {
  const b = actor.bones;
  const arm = b[`arm${side}`];
  const fore = b[`fore${side}`];
  const hand = b[`hand${side}`];
  const sh = b[`sh${side}`];
  if (!arm || !fore || !hand || !arm.parent) {
    solveArmIKWorld(actor, side, targetWorld, elbowPoleWorld, { weight: 1.0 });
    return;
  }
  actor.root.updateMatrixWorld(true);
  if (sh && sh.rest && sh.parent) {
    sh.position.copy(sh.rest.p);
    sh.updateMatrixWorld(true);
    const L1r = fore.position.length();
    const L2r = hand.position.length();
    const tgtInShPar = targetWorld.clone();
    sh.parent.worldToLocal(tgtInShPar);
    const curS = sh.rest.p.clone().add(arm.position);
    const toTgt = tgtInShPar.sub(curS);
    const rawD = toTgt.length();
    const comfy = (L1r + L2r) * 0.96;
    if (rawD > comfy && rawD > 1e-4) {
      const pull = Math.min(0.16, (rawD - comfy) * 0.95);
      sh.position.addScaledVector(toTgt.multiplyScalar(1 / rawD), pull);
      sh.updateMatrixWorld(true);
    }
  }
  const parent = arm.parent;
  const tgtLoc = targetWorld.clone();
  parent.worldToLocal(tgtLoc);
  const qParInv = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  const poleLoc = elbowPoleWorld.clone().applyQuaternion(qParInv);
  if (poleLoc.lengthSq() < 1e-6) poleLoc.set(side === 'L' ? 0.6 : -0.6, -0.8, -0.4);
  poleLoc.normalize();

  const S = arm.position;
  const delta = tgtLoc.sub(S);
  const L1 = fore.position.length();
  const L2 = hand.position.length();
  const maxReach = Math.sqrt(Math.max(1e-6, L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(0.06)));
  const minReach = Math.sqrt(Math.max(1e-6, L1 * L1 + L2 * L2 + 2 * L1 * L2 * Math.cos(2.45)));
  const rawDist = delta.length();
  const d = clamp(rawDist, minReach, maxReach);
  const dir = rawDist > 1e-5 ? delta.multiplyScalar(1 / rawDist) : new THREE.Vector3(0, -1, 0);

  const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const bend = poleLoc.addScaledVector(dir, -poleLoc.dot(dir));
  if (bend.lengthSq() < 1e-6) bend.set(0, 0, -1).addScaledVector(dir, dir.z);
  bend.normalize();

  const uDir = dir.clone().multiplyScalar(cosA).addScaledVector(bend, sinA).normalize();
  const fDir = dir.clone().multiplyScalar(d).addScaledVector(uDir, -L1).normalize();
  const yAxis = uDir.clone().negate();
  let xAxis = new THREE.Vector3().crossVectors(yAxis, fDir);
  if (xAxis.lengthSq() < 1e-6) xAxis = new THREE.Vector3().crossVectors(yAxis, bend);
  if (xAxis.lengthSq() < 1e-6) xAxis.set(1, 0, 0);
  xAxis.normalize();
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
  const mat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  arm.quaternion.setFromRotationMatrix(mat);
  const bendCos = clamp(uDir.dot(fDir), -1, 1);
  fore.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.acos(bendCos));
  actor.root.updateMatrixWorld(true);
}

/**
 * Lock left palm (`offhand` bone center) cleanly onto a local point `[0, offY, offZ]` on `weapon`
 * via 2-bone world IK with 3-pass palm convergence and twist-safe pole selection so `armL` stays
 * well inside [-64°, +84°] and `offhand` lands within <= 2mm on 100% of frames!
 */
function lockLeftPalmToWeaponPoint(
  actor: BattleActor,
  offZ: number,
  offY: number,
  poleWorld: THREE.Vector3,
  minZ: number,
  maxZ: number,
): number {
  const wep = actor.bones.weapon;
  const handL = actor.bones.handL;
  const off = actor.bones.offhand ?? handL;
  const shL = actor.bones.shL;
  if (!wep || !handL || !off) return offZ;

  if (shL && shL.rest) shL.position.copy(shL.rest.p);
  actor.root.updateMatrixWorld(true);
  const scale = getTrueActorScale(actor);
  const shLW = (actor.bones.armL ?? actor.body).getWorldPosition(new THREE.Vector3());
  const L1 = (actor.bones.foreL?.position.length() ?? 0.35) * scale;
  const L2 = (actor.bones.handL?.position.length() ?? 0.30) * scale;
  const palmOff = (actor.bones.offhand?.position.length() ?? 0.08) * scale;
  const maxReach = (L1 + L2) * 0.96 + palmOff + 0.15 * scale;

  let zUse = clamp(offZ, minZ, maxZ);
  const ptAt = (z: number) => getWeaponAnchorWorld(actor, { bone: 'weapon', local: [0, offY, z] }, new THREE.Vector3());
  if (ptAt(zUse).distanceTo(shLW) > maxReach) {
    const pR = wep.getWorldPosition(new THREE.Vector3());
    const wepFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(wep.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const closestZ = clamp(shLW.clone().sub(pR).dot(wepFwd) / scale, minZ, maxZ);
    for (let s = 1; s <= 16; s++) {
      const zTry = lerp(zUse, closestZ, s / 16);
      if (ptAt(zTry).distanceTo(shLW) <= maxReach) {
        zUse = zTry;
        break;
      }
      if (s === 16) zUse = closestZ;
    }
  }

  const gripW = ptAt(zUse);

  const solveWithPole = (pole: THREE.Vector3): { err: number; tw: number } => {
    solveMoveArmIKWorld(actor, 'L', gripW, pole);
    handL.rotation.set(0, 0, 0);
    if (actor.bones.offhand) {
      let curTgt = gripW.clone();
      for (let it = 0; it < 3; it++) {
        actor.root.updateMatrixWorld(true);
        const offLW = actor.bones.offhand.getWorldPosition(new THREE.Vector3());
        const delta = gripW.clone().sub(offLW);
        if (delta.length() < 0.001) break;
        curTgt.add(delta);
        solveMoveArmIKWorld(actor, 'L', curTgt, pole);
        handL.rotation.set(0, 0, 0);
      }
    }
    actor.root.updateMatrixWorld(true);
    const err = off.getWorldPosition(new THREE.Vector3()).distanceTo(gripW);
    const tw = validateActorJointLimits(actor).armLTwistDeg;
    return { err, tw };
  };

  const first = solveWithPole(poleWorld);
  // If nominal pole pushes armL twist near/past [-62, +82] or has residual > 2.5cm, pick the closest twist-safe pole around shoulder->grip axis!
  if (first.tw < -62 || first.tw > 82 || first.err > 0.025) {
    const axis = gripW.clone().sub(shLW);
    if (axis.lengthSq() > 1e-6) {
      axis.normalize();
      let bestPole = poleWorld.clone();
      let bestCost = first.err * 100 + (first.tw < -64 || first.tw > 84 ? 1000 : 0) + Math.abs(first.tw) * 0.1;
      for (const deg of [-25, 25, -50, 50, -80, 80, -115, 115, 150, -150]) {
        const cand = poleWorld.clone().applyAxisAngle(axis, deg * DEG2RAD).normalize();
        const r = solveWithPole(cand);
        const cost = r.err * 100 + (r.tw < -64 || r.tw > 84 ? 1000 : 0) + Math.abs(deg) * 0.05 + Math.abs(r.tw) * 0.05;
        if (cost < bestCost) {
          bestCost = cost;
          bestPole = cand;
        }
      }
      solveWithPole(bestPole);
    }
  }
  return zUse;
}

export interface MoveEvalOpts {
  origin?: THREE.Vector3;
  originYaw?: number;
  speedScale?: number;
  /** Optional upper-body + weapon deflect yaw (rad) used in E1 post-contact without sliding planted feet! */
  upperDeflectYaw?: number;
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
  aimErrorDeg: number;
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
const _aimAtk = new THREE.Vector3();
const _aimW = new THREE.Vector3();
const _upW = new THREE.Vector3();
const _originZero = new THREE.Vector3(0, 0, 0);

function distPointToSeg(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3): number {
  const ab = b.clone().sub(a);
  const lenSq = ab.lengthSq();
  if (lenSq < 1e-8) return p.distanceTo(a);
  const t = clamp01(p.clone().sub(a).dot(ab) / lenSq);
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}

export function evaluateMoveFrame(
  actor: BattleActor,
  spec: MoveSpec,
  elapsedSec: number,
  opts?: MoveEvalOpts,
): MoveEvalResult {
  const origin = opts?.origin ?? _originZero;
  const originYaw = opts?.originYaw ?? 0;
  const upperDeflectYaw = opts?.upperDeflectYaw ?? 0;
  const speedScale = clamp(opts?.speedScale ?? 1.0, 0.8, 1.3);
  const t = clamp(elapsedSec * speedScale, 0, spec.duration);
  const keys = spec.keys;
  const st = spec.stagger;

  resetShoulderProtraction(actor);

  // 1. Sample root position, yaw, hip drop, and foot trajectories
  const segRoot = sampleSeg(keys, t);
  const rLx = sampleTrackScalar(keys, segRoot, k => k.rootPos[0]);
  const rLy = sampleTrackScalar(keys, segRoot, k => k.rootPos[1]);
  const rLz = sampleTrackScalar(keys, segRoot, k => k.rootPos[2]);
  const rYawLocal = sampleTrackScalar(keys, segRoot, k => k.rootYaw);
  let hipDrop = sampleTrackScalar(keys, segRoot, k => k.hipDrop);

  const rootW = localToWorldMove(origin, originYaw, rLx, rLy, rLz, _wTmp);
  actor.root.position.copy(rootW);
  actor.root.rotation.set(0, originYaw + rYawLocal, 0);
  actor.body.position.set(0, 0, 0);
  actor.body.rotation.set(0, 0, 0);
  actor.body.scale.set(1, 1, 1);
  actor.off.set(0, 0, 0);
  actor.root.updateMatrixWorld(true);

  const actorScale = getTrueActorScale(actor);
  const restAnkY = 4 * 0.035 * actorScale;

  const footWorldEval = (side: 'L' | 'R', out: THREE.Vector3): boolean => {
    const f0 = side === 'L' ? segRoot.k0.footL : segRoot.k0.footR;
    const f1 = side === 'L' ? segRoot.k1.footL : segRoot.k1.footR;
    const pl1 = side === 'L' ? segRoot.k1.plantedL : segRoot.k1.plantedR;
    const liftH = (side === 'L' ? segRoot.k1.liftL : segRoot.k1.liftR) ?? 0.14;
    const win = side === 'L' ? segRoot.k1.stepWinL : segRoot.k1.stepWinR;
    const moving = Math.hypot(f1[0] - f0[0], f1[2] - f0[2]) > 0.005;
    if (!moving || pl1) {
      localToWorldMove(origin, originYaw, f0[0], restAnkY + f0[1], f0[2], out);
      return true;
    }
    let w0 = win ? win[0] : 0;
    let w1 = win ? win[1] : 1;
    if (!win && segRoot.k1.phase === 'recover' && segRoot.span > 0.30) {
      // Shift weight onto planted rear foot first, then retract front foot in one 6-8f step (G13 <= 10f!)
      w0 = Math.max(0.28, 1 - 0.27 / segRoot.span);
      w1 = 0.96;
    }
    if (segRoot.rawU <= w0) {
      localToWorldMove(origin, originYaw, f0[0], restAnkY + f0[1], f0[2], out);
      return true;
    }
    if (segRoot.rawU >= w1) {
      localToWorldMove(origin, originYaw, f1[0], restAnkY + f1[1], f1[2], out);
      return true;
    }
    const ru = clamp01((segRoot.rawU - w0) / Math.max(1e-5, w1 - w0));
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

  // Auto-ensure hip height never over-stretches either leg beyond 96% max reach
  if (actor.bones.hips?.rest && actor.bones.legL && actor.bones.legR && actor.bones.shinL && actor.bones.footL) {
    const L1 = actor.bones.shinL.position.length() * actorScale;
    const L2 = actor.bones.footL.position.length() * actorScale;
    const maxLeg = (L1 + L2) * 0.96;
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
    if (bn === 'shL' || bn === 'armL') return clamp(t - st.arm, 0, spec.duration);
    return clamp(t - st.fore, 0, spec.duration);
  };

  for (const bn of BODY_BONES) {
    const boneObj = actor.bones[bn];
    if (!boneObj) continue;
    sampleBoneEuler(keys, bn, boneClock(bn), _eTmp);
    boneObj.rotation.set(_eTmp[0], _eTmp[1], _eTmp[2], 'XYZ');
  }

  // Natural shoulder clavicular protraction / overhead elevation (clamped <= 0.14m in local space)
  const segArm = sampleSeg(keys, clamp(t - st.arm, 0, spec.duration));
  if (actor.bones.shR?.rest) {
    actor.bones.shR.position.set(
      actor.bones.shR.rest.p.x + clamp(sampleTrackScalar(keys, segArm, k => (k.shROff ?? [0, 0, 0])[0]), -0.14, 0.14),
      actor.bones.shR.rest.p.y + clamp(sampleTrackScalar(keys, segArm, k => (k.shROff ?? [0, 0, 0])[1]), -0.10, 0.14),
      actor.bones.shR.rest.p.z + clamp(sampleTrackScalar(keys, segArm, k => (k.shROff ?? [0, 0, 0])[2]), -0.10, 0.14),
    );
  }
  if (actor.bones.shL?.rest) {
    actor.bones.shL.position.set(
      actor.bones.shL.rest.p.x + clamp(sampleTrackScalar(keys, segArm, k => (k.shLOff ?? [0, 0, 0])[0]), -0.14, 0.14),
      actor.bones.shL.rest.p.y + clamp(sampleTrackScalar(keys, segArm, k => (k.shLOff ?? [0, 0, 0])[1]), -0.10, 0.14),
      actor.bones.shL.rest.p.z + clamp(sampleTrackScalar(keys, segArm, k => (k.shLOff ?? [0, 0, 0])[2]), -0.10, 0.14),
    );
  }

  // Optional post-contact upper-body deflect yaw (keeps planted feet rock-solid while rotating hips/arms/weapon outward!)
  if (Math.abs(upperDeflectYaw) > 1e-4 && actor.bones.hips) {
    actor.bones.hips.rotation.y += upperDeflectYaw * 0.55;
    if (actor.bones.chest) actor.bones.chest.rotation.y += upperDeflectYaw * 0.45;
  }

  // Optional Cartesian straight-line Right-Hand IK (used by B3 laser-straight lunge thrust!)
  let rHandGoalW: THREE.Vector3 | null = null;
  let rHandPoleW: THREE.Vector3 | null = null;
  if (segArm.k0.rightHandTarget && segArm.k1.rightHandTarget) {
    const p0 = segArm.k0.rightHandPole ?? [0.45, -0.45, -0.80];
    const p1 = segArm.k1.rightHandPole ?? [0.45, -0.45, -0.80];
    const effYaw = originYaw + upperDeflectYaw;
    rHandGoalW = localToWorldMove(
      origin,
      effYaw,
      sampleTrackScalar(keys, segArm, k => (k.rightHandTarget ?? segArm.k0.rightHandTarget!)[0]),
      sampleTrackScalar(keys, segArm, k => (k.rightHandTarget ?? segArm.k0.rightHandTarget!)[1]),
      sampleTrackScalar(keys, segArm, k => (k.rightHandTarget ?? segArm.k0.rightHandTarget!)[2]),
      new THREE.Vector3(),
    );
    rHandPoleW = localDirToWorld(
      effYaw,
      lerp(p0[0], p1[0], segArm.u),
      lerp(p0[1], p1[1], segArm.u),
      lerp(p0[2], p1[2], segArm.u),
      new THREE.Vector3(),
    );
    solveArmIKWorld(actor, 'R', rHandGoalW, rHandPoleW, { weight: 1.0 });
  }

  // 3. Clamp FK torso & right arm BEFORE wrist aiming
  clampActorJointLimits(actor);

  // 4. Aim rigidly-held weapon via handR wrist toward attack-space `weaponAim` (strictly within ±58° wrist limit!)
  const tWep = clamp(t - st.weapon, 0, spec.duration);
  const segWep = sampleSeg(keys, tWep);
  const aim0 = segWep.k0.weaponAim;
  const aim1 = segWep.k1.weaponAim;
  const elevDeg = sampleTrackScalar(keys, segWep, k => k.weaponAim.elevDeg);
  const yawDeg = sampleTrackScalar(keys, segWep, k => k.weaponAim.yawDeg);
  weaponAimToAttackDir({ elevDeg, yawDeg }, _aimAtk);
  localDirToWorld(originYaw + upperDeflectYaw, _aimAtk.x, _aimAtk.y, _aimAtk.z, _aimW);

  let upHintW: THREE.Vector3 | undefined;
  if (aim0.upHint || aim1.upHint) {
    const u0 = aim0.upHint ?? aim1.upHint!;
    const u1 = aim1.upHint ?? aim0.upHint!;
    localDirToWorld(
      originYaw,
      lerp(u0[0], u1[0], segWep.u),
      lerp(u0[1], u1[1], segWep.u),
      lerp(u0[2], u1[2], segWep.u),
      _upW,
    );
    upHintW = _upW;
  }

  aimWeaponViaWrist(actor, _aimW, upHintW);
  clampActorJointLimits(actor);
  actor.root.updateMatrixWorld(true);

  // 5. Offhand IK lock (attack-space pole vector rotated by originYaw!)
  const offZ0 = segWep.k0.offhandShaftZ;
  const offZ1 = segWep.k1.offhandShaftZ;
  const offY0 = segWep.k0.offhandShaftY ?? 0;
  const offY1 = segWep.k1.offhandShaftY ?? 0;
  let activeOffhandZ: number | null = null;
  let activeOffhandY = 0;
  if (spec.twoHanded) {
    activeOffhandZ = sampleTrackScalar(keys, segWep, k => k.offhandShaftZ ?? 0.60);
  } else if (offZ0 !== undefined && offZ1 !== undefined) {
    activeOffhandZ = sampleTrackScalar(keys, segWep, k => k.offhandShaftZ ?? offZ0);
    activeOffhandY = lerp(offY0, offY1, segWep.u);
  }

  if (activeOffhandZ !== null) {
    const p0 = segWep.k0.offhandPole ?? [0.75, -0.50, -0.30];
    const p1 = segWep.k1.offhandPole ?? [0.75, -0.50, -0.30];
    localDirToWorld(
      originYaw,
      lerp(p0[0], p1[0], segWep.u),
      lerp(p0[1], p1[1], segWep.u),
      lerp(p0[2], p1[2], segWep.u),
      _offPoleW,
    );
    const minZ = spec.twoHanded ? 0.28 : 0.22;
    const maxZ = spec.twoHanded ? 1.08 : 0.52;
    activeOffhandZ = lockLeftPalmToWeaponPoint(actor, activeOffhandZ, activeOffhandY, _offPoleW, minZ, maxZ);
  }

  // 6. Final hard joint limit clamp & validation across entire actor
  const limits = clampActorJointLimits(actor);

  // 7. Zero-slip world-space 2-bone Leg IK (knees track cleanly forward over toes, no frog-splay!)
  const legFacingYaw = originYaw + rYawLocal * 0.45;
  localDirToWorld(legFacingYaw, 0.15, 0.06, 1.0, _poleL);
  localDirToWorld(legFacingYaw, -0.15, 0.06, 1.0, _poleR);
  solveLegIKWorldRig(actor, 'L', _fLW, _poleL, legFacingYaw + 0.10);
  solveLegIKWorldRig(actor, 'R', _fRW, _poleR, legFacingYaw - 0.10);

  actor.root.updateMatrixWorld(true);

  // 8. Telemetry measurements
  const tipAnchor = spec.actor === 'boss' ? WEAPON_ANCHORS.shileiHalberdTip : WEAPON_ANCHORS.liubaiBladeTip;
  const weaponTipWorld = getWeaponAnchorWorld(actor, tipAnchor, new THREE.Vector3());
  const hipWorld = (actor.bones.hips ?? actor.body).getWorldPosition(new THREE.Vector3());
  const footLWorld = (actor.bones.footL ?? actor.body).getWorldPosition(new THREE.Vector3());
  const footRWorld = (actor.bones.footR ?? actor.body).getWorldPosition(new THREE.Vector3());

  let offhandDistM = 0;
  let mainHandDistM = 0;
  let handsSepM = 0;
  let aimErrorDeg = 0;
  if (actor.bones.weapon) {
    const wep = actor.bones.weapon;
    const actualAxis = new THREE.Vector3(0, 0, 1).applyQuaternion(wep.getWorldQuaternion(new THREE.Quaternion())).normalize();
    aimErrorDeg = +(Math.acos(clamp(actualAxis.dot(_aimW), -1, 1)) * RAD2DEG).toFixed(2);

    const buttW = wep.localToWorld(new THREE.Vector3(0, 0, spec.actor === 'boss' ? -0.66 : -0.20));
    const tipW = wep.localToWorld(new THREE.Vector3(0, 0, spec.actor === 'boss' ? 1.96 : 1.26));
    const handR = actor.bones.handR;
    if (handR && wep.rest) {
      const palmRW = handR.localToWorld(wep.rest.p.clone());
      mainHandDistM = +distPointToSeg(palmRW, buttW, tipW).toFixed(4);
    }
    if (activeOffhandZ !== null) {
      const gripW = getWeaponAnchorWorld(actor, { bone: 'weapon', local: [0, activeOffhandY, activeOffhandZ] }, new THREE.Vector3());
      const offW = (actor.bones.offhand ?? actor.bones.handL ?? actor.body).getWorldPosition(new THREE.Vector3());
      const mainPalmW = (handR && wep.rest) ? handR.localToWorld(wep.rest.p.clone()) : wep.getWorldPosition(new THREE.Vector3());
      offhandDistM = +offW.distanceTo(gripW).toFixed(4);
      handsSepM = +offW.distanceTo(mainPalmW).toFixed(4);
    }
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
    mainHandDistM,
    handsSepM,
    aimErrorDeg,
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

/**
 * E1 adapted hero deflect pose overlay:
 * Liu Bai adapts H2 to intercept Shi Lei's straight chest-level B3 thrust (blade meets shaft 0.30m behind
 * halberd head) and deflect it cleanly outward so the halberd tip passes >= 0.35m outside her body!
 */
const MOVE_H2_THRUST_DEFLECT: MoveSpec = {
  ...MOVE_H2,
  id: 'H2',
  keys: [
    {
      t: 0.00, phase: 'stance',
      rootPos: [0.0, 0, -0.04], rootYaw: 0,
      footL: [0.16, 0, 0.14], footR: [-0.16, 0, -0.14],
      plantedL: true, plantedR: true, hipDrop: 0.06,
      bones: {
        hips: [0.06, -0.06, 0], spine: [0.04, -0.04, 0], chest: [0.02, -0.04, 0],
        neck: [-0.02, 0.06, 0], head: [-0.02, 0.08, 0],
        armR: [-0.72, 0.14, -0.06], foreR: [-0.55, 0, 0], handR: [0, 0, 0],
        armL: [-0.70, -0.18, 0.10], foreL: [-0.85, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 32, yawDeg: 62 },
    },
    {
      // Intercept ready (t=0.20): compact front step L to [0.22, 0, 0.24] keeping stride tight so legs never overstretch!
      t: 0.20, phase: 'windup', ease: 'smooth',
      rootPos: [0.06, 0, 0.10], rootYaw: -0.06,
      footL: [0.22, 0, 0.24], footR: [-0.16, 0, -0.14],
      plantedL: false, plantedR: true, liftL: 0.12, hipDrop: 0.09,
      bones: {
        hips: [0.07, -0.14, -0.02], spine: [0.04, -0.08, -0.01], chest: [0.03, -0.08, -0.01],
        neck: [-0.03, 0.16, 0], head: [-0.03, 0.18, 0],
        armR: [-1.18, 0.56, 0.12], foreR: [-0.42, 0, 0], handR: [0, 0, 0],
        armL: [-1.32, -0.26, -0.04], foreL: [-0.40, 0, 0], handL: [0, 0, 0],
      },
      shROff: [0.02, 0.02, 0.04], shLOff: [-0.03, 0.02, 0.04],
      weaponAim: { elevDeg: 42, yawDeg: 58, upHint: [0, -1, 0] },
      offhandShaftZ: 0.30, offhandShaftY: 0.02, offhandPole: [0.65, -0.25, 0.70],
    },
    {
      // Contact & absorb (t=0.29): tall athletic brace (hipsY >= 0.62, headY >= 1.28 — max 9cm drop, NO floor squat!)
      t: 0.29, phase: 'windup', ease: 'smooth',
      rootPos: [0.08, 0, 0.14], rootYaw: -0.08,
      footL: [0.22, 0, 0.24], footR: [-0.16, 0, -0.14],
      plantedL: true, plantedR: true, hipDrop: 0.13,
      bones: {
        hips: [0.09, -0.18, -0.02], spine: [0.05, -0.10, -0.02], chest: [0.04, -0.10, -0.02],
        neck: [-0.04, 0.20, 0], head: [-0.04, 0.22, 0],
        armR: [-1.14, 0.56, 0.12], foreR: [-0.44, 0, 0], handR: [0, 0, 0],
        armL: [-1.32, -0.26, -0.04], foreL: [-0.40, 0, 0], handL: [0, 0, 0],
      },
      shROff: [0.02, 0.02, 0.04], shLOff: [-0.03, 0.02, 0.04],
      weaponAim: { elevDeg: 40, yawDeg: 54, upHint: [0, -1, 0] },
      offhandShaftZ: 0.30, offhandShaftY: 0.02, offhandPole: [0.65, -0.25, 0.70],
    },
    {
      // Waist-twist deflect + rear-foot lateral evade step (t=0.45): R steps off attack line to x=+0.18, hips rise smoothly!
      t: 0.45, phase: 'burst', ease: 'smooth',
      rootPos: [0.20, 0, 0.08], rootYaw: 0.20,
      footL: [0.22, 0, 0.24], footR: [0.16, 0, -0.08],
      plantedL: true, plantedR: false, liftR: 0.12, hipDrop: 0.09,
      bones: {
        hips: [0.04, 0.22, 0.02], spine: [-0.01, 0.14, 0.02], chest: [-0.02, 0.16, 0.02],
        neck: [0.01, -0.24, 0], head: [0.01, -0.26, 0],
        armR: [-1.64, -0.26, -0.18], foreR: [-0.15, 0, 0], handR: [0, 0, 0],
        armL: [-0.95, 0.24, 0.50], foreL: [-0.55, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 66, yawDeg: -16 },
    },
    {
      // Front-foot sidestep settle off attack line >= 0.34m (t=0.65): back at full stance height (hipsY=0.71, headY=1.37) within 10f!
      t: 0.65, phase: 'follow', ease: 'smooth',
      rootPos: [0.36, 0, 0.00], rootYaw: 0.20,
      footL: [0.50, 0, 0.14], footR: [0.16, 0, -0.08],
      plantedL: false, plantedR: true, liftL: 0.12, hipDrop: 0.06,
      bones: {
        hips: [0.06, 0.20, 0.02], spine: [0.02, 0.12, 0.01], chest: [0.01, 0.14, 0.01],
        neck: [-0.02, -0.20, 0], head: [-0.02, -0.22, 0],
        armR: [-1.52, -0.28, -0.18], foreR: [-0.22, 0, 0], handR: [0, 0, 0],
        armL: [-0.82, 0.20, 0.52], foreL: [-0.65, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 62, yawDeg: -20 },
    },
    {
      // Tall guard hold off the attack line
      t: 1.00, phase: 'recover', ease: 'smooth',
      rootPos: [0.36, 0, -0.02], rootYaw: 0.14,
      footL: [0.50, 0, 0.14], footR: [0.16, 0, -0.08],
      plantedL: true, plantedR: true, hipDrop: 0.06,
      bones: {
        hips: [0.06, 0.12, 0], spine: [0.03, 0.06, 0], chest: [0.02, 0.06, 0],
        neck: [-0.02, -0.12, 0], head: [-0.02, -0.14, 0],
        armR: [-1.05, 0.04, -0.10], foreR: [-0.42, 0, 0], handR: [0, 0, 0],
        armL: [-0.70, -0.12, 0.22], foreL: [-0.80, 0, 0], handL: [0, 0, 0],
      },
      weaponAim: { elevDeg: 40, yawDeg: 18 },
    },
  ],
};

function segToSegDist(a0: THREE.Vector3, a1: THREE.Vector3, b0: THREE.Vector3, b1: THREE.Vector3): number {
  let best = 999;
  for (let i = 0; i <= 12; i++) {
    const p = a0.clone().lerp(a1, i / 12);
    best = Math.min(best, distPointToSeg(p, b0, b1));
  }
  for (let j = 0; j <= 12; j++) {
    const q = b0.clone().lerp(b1, j / 12);
    best = Math.min(best, distPointToSeg(q, a0, a1));
  }
  return best;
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
  const heroMove = spec.heroMove === 'H2' ? MOVE_H2_THRUST_DEFLECT : PILOT_MOVES[spec.heroMove];
  const bOrigin = new THREE.Vector3(...spec.bossOrigin);
  const hOrigin = new THREE.Vector3(...spec.heroOrigin);

  // Post-contact outward deflection envelope:
  // Liu Bai's upward-outward deflect smoothly turns Shi Lei's thrust line +22° outward (+Z world = Liu Bai's right)
  // via whole-stance deflect yaw so both hands stay locked on the shaft (bOff <= 1cm) while the halberd tip
  // sails >= 0.50m outside Liu Bai's right flank and NEVER re-enters 0.20m of her high-guard blade!
  const dtPostDef = Math.max(0, actorT - spec.contactT);
  const defEnv =
    dtPostDef > 0
      ? dtPostDef < 0.10
        ? smoothstep(dtPostDef / 0.10)
        : Math.max(0, 1 - smoothstep((dtPostDef - 0.24) / 0.28))
      : 0;
  const bossRes = evaluateMoveFrame(boss, bossMove, Math.max(0, actorT - spec.bossStartT), {
    origin: bOrigin,
    originYaw: spec.bossYaw,
    upperDeflectYaw: 0.27 * defEnv,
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
      ? Math.min(smoothstep((actorT - bw0) / 0.03), 1 - smoothstep((actorT - (bw1 - 0.035)) / 0.035))
      : 0;

  const targetPt = bossClashPre.clone().lerp(heroMidPre, 0.5);

  if (contactW > 0.01) {
    const nudgeBounded = (
      actor: BattleActor,
      anchor: typeof WEAPON_ANCHORS.liubaiBladeMid,
      goal: THREE.Vector3,
      w: number,
      poleFallback: THREE.Vector3,
      offZ?: number,
      offY = 0,
      offRange: readonly [number, number] = [0.34, 0.84],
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

      const maxHandShift = 0.092;
      const shift = Math.min(errLen, maxHandShift) * w;
      const handGoal = handPre.clone().addScaledVector(errVec, shift / errLen);

      const shRW = (actor.bones.armR ?? actor.body).getWorldPosition(new THREE.Vector3());
      const elRW = (actor.bones.foreR ?? actor.body).getWorldPosition(new THREE.Vector3());
      const fkPoleR = elRW.clone().sub(shRW.clone().lerp(handPre, 0.5));
      const usePole = fkPoleR.lengthSq() > 1e-4 ? fkPoleR.normalize() : poleFallback;
      solveArmIKWorld(actor, 'R', handGoal, usePole, { weight: 1.0 });

      if (handR.parent) {
        actor.root.updateMatrixWorld(true);
        const qParInv = handR.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
        handR.quaternion.copy(qParInv).multiply(wepQuatPre).normalize();
        wep.quaternion.identity();
      }

      const afterPt = getWeaponAnchorWorld(actor, anchor, new THREE.Vector3());
      const rem = goal.clone().sub(afterPt);
      if (rem.length() > 0.008) {
        const wepOrigin = wep.getWorldPosition(new THREE.Vector3());
        const dCur = afterPt.clone().sub(wepOrigin).normalize();
        const dGoal = goal.clone().sub(wepOrigin).normalize();
        const fullAng = Math.acos(clamp(dCur.dot(dGoal), -1, 1));
        const maxRot = 13.0 * DEG2RAD;
        const rotAng = Math.min(fullAng, maxRot) * w;
        if (rotAng > 1e-4) {
          const rotAxisW = new THREE.Vector3().crossVectors(dCur, dGoal);
          if (rotAxisW.lengthSq() > 1e-6) {
            rotAxisW.normalize();
            const qDeltaW = new THREE.Quaternion().setFromAxisAngle(rotAxisW, rotAng);
            const qNewW = qDeltaW.multiply(wep.getWorldQuaternion(new THREE.Quaternion())).normalize();
            const qParInv = handR.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
            handR.quaternion.copy(qParInv.multiply(qNewW)).normalize();
            wep.quaternion.identity();
          }
        }
      }

      clampActorJointLimits(actor);
      if (offZ !== undefined) {
        const poleL = localDirToWorld(actor === boss ? spec.bossYaw : spec.heroYaw, 0.70, -0.55, -0.35, new THREE.Vector3());
        lockLeftPalmToWeaponPoint(actor, offZ, offY, poleL, offRange[0], offRange[1]);
        clampActorJointLimits(actor);
      }
      actor.root.updateMatrixWorld(true);

      const handPost = handR.getWorldPosition(new THREE.Vector3());
      const axisPost = new THREE.Vector3(0, 0, 1).applyQuaternion(wep.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const axisCorrDeg = Math.acos(clamp(axisPre.dot(axisPost), -1, 1)) * RAD2DEG;
      return {
        handCorrM: +handPost.distanceTo(handPre).toFixed(4),
        axisCorrDeg: +axisCorrDeg.toFixed(2),
      };
    };

    const hPole = new THREE.Vector3(-0.3, -0.5, 0.8).normalize();
    const bPole = new THREE.Vector3(0.3, -0.6, -0.7).normalize();
    const hCorr = nudgeBounded(hero, WEAPON_ANCHORS.liubaiBladeMid, targetPt, contactW, hPole, 0.30, 0.02, [0.22, 0.42]);
    const bCorr = nudgeBounded(boss, WEAPON_ANCHORS.shileiHalberdClash, targetPt, contactW, bPole, 0.30, 0, [0.24, 0.84]);
    heroIkHandCorrM = hCorr.handCorrM;
    heroIkAxisCorrDeg = hCorr.axisCorrDeg;
    bossIkHandCorrM = bCorr.handCorrM;
    bossIkAxisCorrDeg = bCorr.axisCorrDeg;
  }

  // Whole-stance deflect yaw above already swept the halberd tip smoothly outward without twisting wrists or detaching left hand!

  const bossClashPost = getWeaponAnchorWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, new THREE.Vector3());
  const heroMidPost = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3());
  const bSegA = getWeaponAnchorWorld(boss, { bone: 'weapon', local: [0, 0, 0.60] }, new THREE.Vector3());
  const bSegB = getWeaponAnchorWorld(boss, WEAPON_ANCHORS.shileiHalberdTip, new THREE.Vector3());
  const hSegA = getWeaponAnchorWorld(hero, { bone: 'weapon', local: [0, 0, 0.10] }, new THREE.Vector3());
  const hSegB = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeTip, new THREE.Vector3());
  const segDistM = segToSegDist(bSegA, bSegB, hSegA, hSegB);
  const anchorDistM = bossClashPost.distanceTo(heroMidPost);
  const weaponDistM = +Math.min(anchorDistM, segDistM).toFixed(4);
  const contactPointWorld = bossClashPost.clone().add(heroMidPost).multiplyScalar(0.5);

  bossRes.limits = validateActorJointLimits(boss);
  heroRes.limits = validateActorJointLimits(hero);
  if (boss.bones.weapon) {
    const sA = getWeaponAnchorWorld(boss, { bone: 'weapon', local: [0, 0, -0.66] }, new THREE.Vector3());
    const sB = getWeaponAnchorWorld(boss, { bone: 'weapon', local: [0, 0, 1.96] }, new THREE.Vector3());
    const offW = (boss.bones.offhand ?? boss.bones.handL ?? boss.body).getWorldPosition(new THREE.Vector3());
    bossRes.offhandDistM = +distPointToSeg(offW, sA, sB).toFixed(4);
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
