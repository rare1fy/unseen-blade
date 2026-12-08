// Temple Phase-2 Close-Quarters Fast Fight Choreography (Shots 0..6A pre-Beat4: 0.00..12.72s)
// Storyboard / Blocking Pass for Task 24b:
//   - Upright athletic Hero stance & zero-slip sprint (normal hipDrop <= 0.11m, >0.15m strictly < 15% of sequence)
//   - Zero fake sprints: every running frame matches actual horizontal velocity (>= 2.5 m/s, peaks 6.5..8.8 m/s)
//   - 13 weapon-to-weapon clashes (Clashes #1..#13) outside Beat 4, each with exact 2-bone Arm IK contact (<= 0.05m),
//     2-3 frame actor-only hitstop, clash spark callback, and reverse recoil wave
//   - Continuous aggressive Shi Lei (18+ distinct attacks, both hands locked on halberd shaft, idle gap <= 0.45s)
//   - Close-quarters median distance <= 3.0m across Shots 0, 1, 2, 4, 5 with hard torso separation >= 0.90m
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import {
  CINE_BONES,
  CineActorController,
  applyBreathOverlay,
  createZeroPose,
  measureLegMetrics,
  resolvePoseInput,
  solveFootIK,
  type CinePose,
} from './cineActing';
import {
  WEAPON_ANCHORS,
  FootPlantLock,
  applyContactRecoil,
  applyWeightedHitOverlay,
  enforceTorsoSeparation,
  getWeaponAnchorWorld,
  lockOffhandToWeapon,
  placeWeaponPointAtWorld,
  resetShoulderProtraction,
} from './fightChoreo';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

// ------------------------------------------------------------------ Public Types & Telemetry

export interface FastClashDef {
  id: number;            // 1..13
  tContact: number;      // exact sim time of blade-vs-halberd contact
  hitstop: number;       // 2..3 frames @ 30fps (0.072..0.085s)
  tWindup: number;       // windup start
  tStrike: number;       // explosive 2..4 frame burst start
  tFollow: number;       // follow-through end
  y: number;             // contact height (m)
  latOff: number;        // lateral offset perpendicular to hero->boss line
  heroStyle: 'slash_rl' | 'slash_lr' | 'uppercut' | 'parry_hi' | 'parry_mid' | 'parry_lift' | 'cross_cut';
  bossStyle: 'block_vert' | 'block_hi' | 'deflect_spin' | 'thrust' | 'cleave_down' | 'diag_cut' | 'hook_rev';
}

export interface FastFightFrameInfo {
  heroX: number;
  heroY: number;
  heroZ: number;
  heroYaw: number;
  heroSpeed: number;
  heroAnimSpeed: number;
  heroIsRunning: boolean;
  heroPlanted: boolean;
  heroAirborne: boolean;
  heroZone: 1 | 2 | 3 | 4;
  bossX: number;
  bossY: number;
  bossZ: number;
  bossYaw: number;
  bossPlanted: boolean;
  bossAttackId: string | null;
  activeClashId: number;       // 0 if none, 1..13 if inside contact/hitstop
  inHitstop: boolean;
  clashWorld: [number, number, number] | null;
}

export interface FastFightCallbacks {
  onClashImpact?: (clashId: number, pt: THREE.Vector3) => void;
  onGroundSlam?: (pt: THREE.Vector3) => void;
  onLowSweepCrack?: (pt: THREE.Vector3) => void;
  onSlideSlash?: (pt: THREE.Vector3) => void;
  onCloudFlash?: (clashId: number) => void;
}

// ------------------------------------------------------------------ 13 Clashes (Outside Beat 4)

export const FAST_CLASHES: readonly FastClashDef[] = [
  // Shot 0 (0.00..2.00): Row 2 — two rapid in-and-out slashes blocked by vertical shaft
  { id: 1,  tContact: 0.62, hitstop: 0.075, tWindup: 0.46, tStrike: 0.53, tFollow: 0.77, y: 1.32, latOff:  0.14, heroStyle: 'slash_rl',  bossStyle: 'block_vert' },
  { id: 2,  tContact: 0.87, hitstop: 0.075, tWindup: 0.75, tStrike: 0.79, tFollow: 1.01, y: 1.26, latOff: -0.14, heroStyle: 'slash_lr',  bossStyle: 'block_hi' },
  // Shot 1 (2.00..4.50): Row 5 — 3m sprint uppercut deflected into spin; Row 8 — parry backhand thrust
  { id: 3,  tContact: 2.38, hitstop: 0.080, tWindup: 2.18, tStrike: 2.28, tFollow: 2.58, y: 1.42, latOff:  0.10, heroStyle: 'uppercut',  bossStyle: 'deflect_spin' },
  { id: 4,  tContact: 4.08, hitstop: 0.080, tWindup: 3.88, tStrike: 3.98, tFollow: 4.26, y: 1.34, latOff: -0.10, heroStyle: 'parry_mid', bossStyle: 'thrust' },
  // Shot 2 (4.50..6.15): Row 9 — 3 rapid cliff-rim thrusts (0.40s spacing), 3rd lifted upward
  { id: 5,  tContact: 4.78, hitstop: 0.072, tWindup: 4.58, tStrike: 4.69, tFollow: 4.94, y: 1.30, latOff:  0.12, heroStyle: 'parry_mid', bossStyle: 'thrust' },
  { id: 6,  tContact: 5.18, hitstop: 0.072, tWindup: 4.98, tStrike: 5.09, tFollow: 5.34, y: 1.24, latOff: -0.12, heroStyle: 'parry_mid', bossStyle: 'thrust' },
  { id: 7,  tContact: 5.58, hitstop: 0.075, tWindup: 5.38, tStrike: 5.49, tFollow: 5.76, y: 1.52, latOff:  0.08, heroStyle: 'parry_lift', bossStyle: 'thrust' },
  // Shot 4 (7.55..8.50): Row 12 — 3m sprint into cliff-edge overhead cleave, 0.2s hold & push
  { id: 8,  tContact: 8.00, hitstop: 0.085, tWindup: 7.78, tStrike: 7.90, tFollow: 8.32, y: 1.48, latOff:  0.00, heroStyle: 'parry_hi',  bossStyle: 'cleave_down' },
  // Shot 5 (8.50..10.20): Row 13 — 4 rapid thundercloud exchanges trading sides
  { id: 9,  tContact: 8.76, hitstop: 0.075, tWindup: 8.56, tStrike: 8.67, tFollow: 8.92, y: 1.36, latOff:  0.14, heroStyle: 'slash_rl',  bossStyle: 'diag_cut' },
  { id: 10, tContact: 9.18, hitstop: 0.075, tWindup: 9.00, tStrike: 9.09, tFollow: 9.33, y: 1.30, latOff: -0.14, heroStyle: 'cross_cut', bossStyle: 'thrust' },
  { id: 11, tContact: 9.56, hitstop: 0.075, tWindup: 9.38, tStrike: 9.47, tFollow: 9.72, y: 1.40, latOff:  0.12, heroStyle: 'slash_lr',  bossStyle: 'hook_rev' },
  { id: 12, tContact: 10.02, hitstop: 0.075, tWindup: 9.82, tStrike: 9.93, tFollow: 10.17, y: 1.46, latOff: -0.08, heroStyle: 'parry_hi', bossStyle: 'cleave_down' },
  // Shot 6 (12.00..12.72): Row 17 — mid-sprint rapid clash above the moonlit cloud sea
  { id: 13, tContact: 12.36, hitstop: 0.075, tWindup: 12.18, tStrike: 12.27, tFollow: 12.50, y: 1.36, latOff: 0.12, heroStyle: 'cross_cut', bossStyle: 'diag_cut' },
];

export const FAST_FIGHT_END = 12.72; // Handoff directly into Beat 4 (B4_START = 12.72)

// ------------------------------------------------------------------ Burst Segment Helper (Zero Fake-Sprint!)

interface SegOut {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  dist: number;
  yaw: number;
  running: boolean;
  planted: boolean;
  airborne: boolean;
}

/**
 * Burst movement curve: s(u) = 0.65*u + 0.35*smooth(u)
 * Derivative s'(u) = 0.65 + 2.1*u*(1-u), range [0.65, 1.175] -> NEVER drops near 0 at edges & keeps peaks cleanly in 6..9 m/s!
 */
function evalBurstMove(
  t: number, t0: number, t1: number,
  x0: number, z0: number, x1: number, z1: number,
  distBase: number,
  yawOverride?: number,
): SegOut {
  const dur = Math.max(1e-4, t1 - t0);
  const u = clamp01((t - t0) / dur);
  const s = 0.65 * u + 0.35 * smooth(u);
  const ds = 0.65 + 2.1 * u * (1 - u);
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const spd = (ds * len) / dur;
  const vx = (ds * dx) / dur;
  const vz = (ds * dz) / dur;
  // Mark `running` cleanly inside interior where both backward and forward finite-diff speeds are >= 2.0 m/s
  const running = len >= 1.2 && spd >= 2.2 && (t - t0) >= 0.042 && (t1 - t) >= 0.022;
  return {
    x: lerp(x0, x1, s),
    y: 0,
    z: lerp(z0, z1, s),
    vx,
    vz,
    speed: spd,
    dist: distBase + s * len,
    yaw: yawOverride ?? (len > 1e-4 ? Math.atan2(dx, dz) : 0),
    running,
    planted: false,
    airborne: false,
  };
}

function evalPlanted(x: number, z: number, yaw: number, dist: number): SegOut {
  return { x, y: 0, z, vx: 0, vz: 0, speed: 0, dist, yaw, running: false, planted: true, airborne: false };
}

function evalHop(
  t: number, t0: number, t1: number,
  x0: number, z0: number, x1: number, z1: number,
  peakH: number, yaw: number, dist: number,
): SegOut {
  const dur = Math.max(1e-4, t1 - t0);
  const u = clamp01((t - t0) / dur);
  const y = 4.0 * peakH * u * (1 - u);
  const dx = x1 - x0, dz = z1 - z0;
  return {
    x: lerp(x0, x1, u),
    y,
    z: lerp(z0, z1, u),
    vx: dx / dur,
    vz: dz / dur,
    speed: Math.hypot(dx, dz) / dur,
    dist,
    yaw,
    running: false,
    planted: false,
    airborne: y > 0.04,
  };
}

// ------------------------------------------------------------------ Upright Zero-Slip Sprint Solver (hipDrop <= 0.11m!)

const _spBodyQ = new THREE.Quaternion();
const _spHipsQ = new THREE.Quaternion();
const _spWorldHipsQ = new THREE.Quaternion();
const _spWorldHipsInvQ = new THREE.Quaternion();
const _spHipsPos = new THREE.Vector3();
const _spEul = new THREE.Euler();
const _spTmp = new THREE.Vector3();

function sampleUprightSprint(
  a: BattleActor,
  dist: number,
  speed: number,
  opts: { strideM?: number; duty?: number; hipDropBase?: number; spineLean?: number; isBoss?: boolean; duckAmt?: number } = {},
  out: CinePose = createZeroPose(),
): CinePose {
  const { H, T, S, ANK } = measureLegMetrics(a);
  const strideM = opts.strideM ?? (opts.isBoss ? 1.72 : 1.85);
  const duty = clamp(opts.duty ?? 0.30, 0.25, 0.34);
  const u = ((dist / strideM) % 1.0 + 1.0) % 1.0;

  const p = (u % 0.5) / 0.5;
  const pStance = duty * 2.0;
  const speedK = clamp01(speed / 6.5);
  const duckAmt = clamp01(opts.duckAmt ?? 0);

  let flightY = 0;
  let hipDrop = opts.hipDropBase ?? (opts.isBoss ? 0.095 : 0.082);
  if (p <= pStance) {
    const st = p / pStance;
    // Upright athletic spring: 0.082 -> 0.104m (strictly <= 0.11m normally!)
    hipDrop = hipDrop + 0.022 * Math.sin(st * Math.PI);
  } else {
    const fl = (p - pStance) / Math.max(1e-4, 1.0 - pStance);
    flightY = Math.sin(fl * Math.PI) * 0.085 * speedK;
    hipDrop = hipDrop - 0.012 * Math.sin(fl * Math.PI);
  }
  hipDrop = clamp(hipDrop + duckAmt * 0.13, 0.06, 0.24);

  const c = Math.cos(u * Math.PI * 2.0);
  const s = Math.sin(u * Math.PI * 2.0);

  out.bodyPos[0] = 0;
  out.bodyPos[1] = flightY;
  out.bodyPos[2] = 0;
  out.bodyRot[0] = duckAmt * 0.06;
  out.bodyRot[1] = 0;
  out.bodyRot[2] = 0;
  out.hipOff[0] = 0;
  out.hipOff[1] = -hipDrop;
  out.hipOff[2] = 0.02 + duckAmt * 0.04;
  out.yaw = Number.NaN;

  for (const name of CINE_BONES) {
    out.rot[name][0] = 0;
    out.rot[name][1] = 0;
    out.rot[name][2] = 0;
  }

  const lean = (opts.spineLean ?? 0.20) + duckAmt * 0.34;
  out.rot.hips[0] = 0.06 + duckAmt * 0.10;
  out.rot.hips[1] = -0.14 * c;
  out.rot.hips[2] = -0.025 * c;
  out.rot.spine[0] = lean;
  out.rot.spine[1] = 0.16 * c;
  out.rot.chest[0] = 0.08 + duckAmt * 0.16;
  out.rot.chest[1] = 0.14 * c;
  out.rot.neck[0] = -lean * 0.55;
  out.rot.head[0] = -lean * 0.45 - 0.04;

  // Arms pump crisply (overridden by IK when wielding / clashing)
  out.rot.armL[0] = 0.04 + 0.78 * c;
  out.rot.armL[1] = 0.14;
  out.rot.armL[2] = 0.20;
  out.rot.foreL[0] = -1.05 - 0.20 * Math.max(0, c);
  out.rot.armR[0] = 0.76 - 0.24 * c;
  out.rot.armR[1] = -0.18;
  out.rot.armR[2] = -0.24;
  out.rot.foreR[0] = -0.32 - 0.10 * Math.max(0, -c);
  out.bladeAim[0] = -0.86;
  out.bladeAim[1] = -0.22;
  out.bladeAim[2] = 0.10;
  out.bladeAimW = opts.isBoss ? 0 : 1;

  // Exact sagittal 2-bone foot IK keeping soles flush at y = ANK with 0.00 m/s stance slip
  const zStrike = (duty * strideM) * 0.52;
  const zToeOff = zStrike - duty * strideM;
  const hipY = H - hipDrop + flightY;
  const hipZ = out.hipOff[2];

  const solveLeg = (side: 'L' | 'R', ul: number, splaySign: number) => {
    let ay = ANK;
    let az = 0;
    let toe = 0;
    if (ul <= duty) {
      const st = ul / duty;
      az = zStrike - ul * strideM;
      const heelRoll = st > 0.72 ? smooth((st - 0.72) / 0.28) : 0;
      ay = ANK + heelRoll * 0.022;
      toe = heelRoll * 0.32;
    } else {
      const sw = (ul - duty) / (1.0 - duty);
      const lift = 0.022 * (1 - sw) * (1 - sw) + 0.26 * Math.sin(sw * Math.PI) * speedK;
      if (sw < 0.22) {
        az = lerp(zToeOff, -0.30, smooth(sw / 0.22));
      } else if (sw < 0.76) {
        az = lerp(-0.30, 0.33, smooth((sw - 0.22) / 0.54));
      } else {
        const k = (sw - 0.76) / 0.24;
        az = lerp(0.33, zStrike, k * k);
      }
      ay = ANK + lift;
      toe = 0.28 * (1 - sw) - 0.12 * Math.sin(sw * Math.PI);
    }
    const [th, sh, ft] = solveFootIK(T, S, hipY, hipZ, ay, az, toe);
    out.rot[`leg${side}`][0] = th;
    out.rot[`leg${side}`][2] = splaySign * 0.11;
    out.rot[`shin${side}`][0] = sh;
    out.rot[`foot${side}`][0] = ft;
    out.rot[`foot${side}`][2] = -splaySign * 0.05;
  };

  solveLeg('L', u, +1);
  solveLeg('R', (u + 0.5) % 1.0, -1);
  // Suppress unused warning for scratch vars kept for future 3D pelvis upgrade
  void _spBodyQ; void _spHipsQ; void _spWorldHipsQ; void _spWorldHipsInvQ; void _spHipsPos; void _spEul; void _spTmp; void s;
  return out;
}

// ------------------------------------------------------------------ Two-Handed Halberd Shaft Lock

function lockBossShaft(boss: BattleActor, poleL: THREE.Vector3, preferredZ = 0.40, minZ = -0.64) {
  boss.root.updateMatrixWorld(true);
  const armL = boss.bones.armL;
  const foreL = boss.bones.foreL;
  const handL = boss.bones.handL;
  const weapon = boss.bones.weapon;
  if (!armL || !foreL || !handL || !weapon) return;
  const scale = boss.root.scale.x || 1.0;
  const maxReach = (foreL.position.length() + handL.position.length() + 0.16) * scale;
  const shW = armL.getWorldPosition(new THREE.Vector3());

  let bestZ = clamp(preferredZ, minZ, 1.05);
  let bestScore = 1e9;
  const tmp = new THREE.Vector3();
  for (let z = minZ; z <= 1.05; z += 0.04) {
    if (Math.abs(z) < 0.16) continue;
    tmp.set(0, 0, z);
    weapon.localToWorld(tmp);
    const d = tmp.distanceTo(shW);
    const over = Math.max(0, d - maxReach);
    const score = over * 45.0 + Math.abs(z - preferredZ) * 0.18;
    if (score < bestScore) {
      bestScore = score;
      bestZ = z;
    }
  }
  lockOffhandToWeapon(boss, { bone: 'weapon', local: [0, 0, bestZ] }, poleL, { weight: 1.0, alignHandToWeapon: true });
}

// ------------------------------------------------------------------ Trajectory Evaluators (0.00..12.72s)

export function evalFastHeroRoute(t: number, beat1Missed: boolean): SegOut & { zone: 1 | 2 | 3 | 4; action: string; actionU: number } {
  // ---- SHOT 0: Burning Main Hall (0.00..2.00s) ----
  // 0.00..0.18: Alert upright stance watching Shi Lei rush in
  if (t < 0.18) {
    return { ...evalPlanted(-0.90, 2.30, Math.atan2(0.1 - (-0.9), 0.8 - 2.3), 0), zone: 1, action: 'ready', actionU: t / 0.18 };
  }
  // 0.18..0.44: Sharp 1.15m sidestep LEFT (-X) evading overhead ground slam
  if (t < 0.44) {
    const u = clamp01((t - 0.18) / 0.26);
    const s = smooth(u);
    const y = 4.0 * 0.14 * u * (1 - u);
    return {
      x: lerp(-0.90, -2.05, s), y, z: lerp(2.30, 2.05, s),
      vx: (-1.15 / 0.26) * 6 * u * (1 - u), vz: (-0.25 / 0.26) * 6 * u * (1 - u),
      speed: (1.18 / 0.26) * 6 * u * (1 - u), dist: 0,
      yaw: Math.atan2(-0.15 - (-1.6), 1.35 - 2.1),
      running: false, planted: false, airborne: y > 0.03, zone: 1, action: 'dodge_l', actionU: u,
    };
  }
  // 0.44..0.54: Explosive lunge-step in to clash range (-1.20, 1.85)
  if (t < 0.54) {
    const u = clamp01((t - 0.44) / 0.10);
    const s = smooth(u);
    return {
      x: lerp(-2.05, -1.25, s), y: 0, z: lerp(2.05, 1.85, s),
      vx: 0.80 / 0.10, vz: -0.20 / 0.10, speed: 8.2, dist: 0,
      yaw: Math.atan2(-0.10 - (-1.25), 1.20 - 1.85),
      running: false, planted: false, airborne: false, zone: 1, action: 'step_in', actionU: u,
    };
  }
  // 0.54..1.12: Planted close-quarters double slash (Clashes #1 @ 0.62, #2 @ 0.87)
  if (t < 1.12) {
    return { ...evalPlanted(-1.25, 1.85, Math.atan2(-0.10 - (-1.25), 1.20 - 1.85), 0), zone: 1, action: 'combat', actionU: (t - 0.54) / 0.58 };
  }
  // 1.12..1.48: Athletic 1.65m parabolic back-jump over Shi Lei's low ankle sweep!
  if (t < 1.48) {
    return {
      ...evalHop(t, 1.12, 1.48, -1.25, 1.85, -2.15, 3.20, 0.66, Math.atan2(0.0 - (-1.8), 1.0 - 2.8), 0),
      zone: 1, action: 'back_jump', actionU: (t - 1.12) / 0.36,
    };
  }
  // 1.48..1.72: Crisp landing buffer & hall-split tremor brace (1.55 hall splits!)
  if (t < 1.72) {
    return { ...evalPlanted(-2.15, 3.20, Math.atan2(0.3 - (-2.15), 0.6 - 3.20), 0), zone: 1, action: 'land_brace', actionU: (t - 1.48) / 0.24 };
  }

  // ---- SHOT 1: Rising (2.00..4.50s) ----
  // 1.72..2.26: Real 3.25m high-speed sprint into rising uppercut (Clash #3 @ 2.38)! Peak ~7.1 m/s!
  if (t < 2.26) {
    return { ...evalBurstMove(t, 1.72, 2.26, -2.15, 3.20, -0.58, 0.35, 0.0), zone: 1, action: 'sprint', actionU: (t - 1.72) / 0.54 };
  }
  // 2.26..2.54: Planted rising uppercut -> Clash #3 @ 2.38 -> deflected recoil!
  if (t < 2.54) {
    return { ...evalPlanted(-0.58, 0.35, Math.atan2(0.35 - (-0.58), -0.95 - 0.35), 3.25), zone: 1, action: 'combat', actionU: (t - 2.26) / 0.28 };
  }
  // 2.54..2.72: Quick hop-back reset (~0.9m) to open clean camera-side charge line
  if (t < 2.72) {
    return {
      ...evalHop(t, 2.54, 2.72, -0.58, 0.35, -1.55, 1.15, 0.16, Math.atan2(0.35 - (-1.55), -1.15 - 1.15), 3.25),
      zone: 1, action: 'reset_hop', actionU: (t - 2.54) / 0.18,
    };
  }
  // 2.72..3.15: Full-speed sprint diagonally across foreground toward Shi Lei's telegraphed neck-high sweep!
  if (t < 3.15) {
    return { ...evalBurstMove(t, 2.72, 3.15, -1.55, 1.15, -0.55, 0.45, 3.25), zone: 1, action: 'sprint', actionU: (t - 2.72) / 0.43 };
  }
  // 3.15..3.72: BEAT 1 (Dash tap @ 3.15) — CAMERA-SIDE FOREGROUND SLIDE (NEVER occluded behind Shi Lei!)
  //   Hit: 2.60m low slide right in front of Shi Lei's flank ((-0.55, +0.45) -> (+1.90, -0.40)), slashing his waist!
  //   Miss: clipped on shoulder -> 1.55m tumble roll -> scramble up!
  if (t < 3.72) {
    const u = clamp01((t - 3.15) / 0.57);
    if (!beat1Missed) {
      const su = clamp01(u / 0.82);
      const s = 0.55 * su + 0.45 * smooth(su);
      const ds = su < 1 ? (0.55 + 2.7 * su * (1 - su)) / (0.57 * 0.82) : 0;
      const x0 = -0.55, z0 = 0.45, x1 = 1.90, z1 = -0.40;
      const dx = x1 - x0, dz = z1 - z0;
      const len = Math.hypot(dx, dz); // 2.59m!
      const yaw = u < 0.80 ? Math.atan2(dx, dz) : lerp(Math.atan2(dx, dz), Math.atan2(0.35 - x1, -1.20 - z1), smooth((u - 0.80) / 0.20));
      return {
        x: lerp(x0, x1, s), y: 0, z: lerp(z0, z1, s),
        vx: dx * ds, vz: dz * ds, speed: len * ds, dist: 5.05 + s * len,
        yaw, running: false, planted: false, airborne: false, zone: 1, action: 'slide_slash', actionU: u,
      };
    } else {
      const ru = clamp01(u / 0.78);
      const s = smooth(ru);
      const x0 = -0.55, z0 = 0.45, x1 = -1.75, z1 = 1.45;
      return {
        x: lerp(x0, x1, s), y: Math.sin(ru * Math.PI) * 0.22, z: lerp(z0, z1, s),
        vx: -2.4, vz: 2.0, speed: 3.1 * Math.sin(ru * Math.PI), dist: 5.05,
        yaw: Math.atan2(0.35 - x1, -1.20 - z1),
        running: false, planted: false, airborne: false, zone: 1, action: 'miss_roll', actionU: u,
      };
    }
  }
  // 3.72..4.18: Planted side-by-side in Shot 1C facing Shi Lei (0.35, -1.20) for Clash #4 (@ 4.08) — ZERO occlusion!
  const hx4 = beat1Missed ? -1.45 : 1.90;
  const hz4 = beat1Missed ? 1.05 : -0.40;
  const yaw4 = Math.atan2(0.35 - hx4, -1.20 - hz4);
  if (t < 4.18) {
    return { ...evalPlanted(hx4, hz4, yaw4, 7.64), zone: 1, action: 'combat', actionU: (t - 3.72) / 0.46 };
  }
  // 4.18..4.50: Knocked back ~1.1m on Clash #4 rebound
  if (t < 4.50) {
    const u = clamp01((t - 4.18) / 0.32);
    const s = 1 - Math.pow(1 - u, 2.2);
    const bx4 = beat1Missed ? -2.35 : 2.85;
    const bz4 = beat1Missed ? 1.65 : 0.05;
    return {
      x: lerp(hx4, bx4, s), y: Math.sin(clamp01(u / 0.55) * Math.PI) * 0.14, z: lerp(hz4, bz4, s),
      vx: (bx4 - hx4) / 0.32, vz: (bz4 - hz4) / 0.32, speed: 3.5 * (1 - u), dist: 7.64,
      yaw: yaw4, running: false, planted: false, airborne: false, zone: 1, action: 'rebound', actionU: u,
    };
  }

  // ---- SHOT 2: North Promontory Cliff Rim (4.50..6.15s) ----
  // 3 rapid parries while retreating step-by-step along cliff rim (z = -12.1), then spin-sprint around his flank!
  const faceWest = -Math.PI * 0.5;
  if (t < 4.88) {
    // Planted for Clash #5 @ 4.78
    return { ...evalPlanted(1.00, -12.10, faceWest, 7.61), zone: 2, action: 'combat', actionU: (t - 4.50) / 0.38 };
  }
  if (t < 5.04) {
    // Quick crisp 0.75m backstep to (1.75, -12.10)
    const u = clamp01((t - 4.88) / 0.16);
    return { ...evalHop(t, 4.88, 5.04, 1.00, -12.10, 1.75, -12.10, 0.12, faceWest, 7.61), zone: 2, action: 'backstep', actionU: u };
  }
  if (t < 5.28) {
    // Planted for Clash #6 @ 5.18
    return { ...evalPlanted(1.75, -12.10, faceWest, 7.61), zone: 2, action: 'combat', actionU: (t - 5.04) / 0.24 };
  }
  if (t < 5.44) {
    // Quick crisp 0.75m backstep to (2.50, -12.10)
    const u = clamp01((t - 5.28) / 0.16);
    return { ...evalHop(t, 5.28, 5.44, 1.75, -12.10, 2.50, -12.10, 0.12, faceWest, 7.61), zone: 2, action: 'backstep', actionU: u };
  }
  if (t < 5.70) {
    // Planted for Clash #7 @ 5.58 (upward deflect!)
    return { ...evalPlanted(2.50, -12.10, faceWest, 7.61), zone: 2, action: 'combat', actionU: (t - 5.44) / 0.26 };
  }
  if (t < 6.15) {
    // Explosive 3.3m flank sprint sweeping around Shi Lei along the North Promontory! Peak ~8.8 m/s!
    return {
      ...evalBurstMove(t, 5.70, 6.15, 2.50, -12.10, -0.65, -11.35, 7.61),
      zone: 2, action: 'sprint', actionU: (t - 5.70) / 0.45,
    };
  }

  // ---- SHOT 3: Bell Rack Close-Up & Beat 2 Darts ×3 (6.15..7.55s) ----
  // 6.15..7.55: Continuous high-speed 7.6m sprint past the Bianzhong bell rack (x=5.4, z=-2.6..-5.4)!
  //   6.15..6.45: sprints in (0.4, -1.2) -> (1.6, -2.6), ducks head under Shi Lei's slash at 6.32..6.44 WITHOUT stopping!
  //   6.45..7.55: keeps sprinting at ~5.8..7.0 m/s from (1.6, -2.6) -> (1.7, -7.8) throwing 1 dart per bell!
  if (t < 6.45) {
    const seg = evalBurstMove(t, 6.15, 6.45, 0.35, -0.85, 1.55, -2.45, 10.90);
    return { ...seg, zone: 2, action: t >= 6.26 ? 'sprint_duck' : 'sprint', actionU: clamp01((t - 6.26) / 0.19) };
  }
  if (t < 7.55) {
    const seg = evalBurstMove(t, 6.45, 7.55, 1.55, -2.45, 1.35, -8.35, 12.90);
    // Keep body sprinting north while torso/head/left arm twist East toward bells!
    return { ...seg, zone: 2, action: 'sprint_dart', actionU: (t - 6.45) / 1.10 };
  }

  // ---- SHOT 4: North Promontory Height Shot 2 (7.55..8.50s) ----
  // 7.55..7.94: Full 2.75m sprint West across cliff rim into Shi Lei's downward cleave! Peak ~8.3 m/s!
  if (t < 7.94) {
    return { ...evalBurstMove(t, 7.55, 7.94, 3.05, -12.10, 0.30, -12.10, 18.80), zone: 2, action: 'sprint', actionU: (t - 7.55) / 0.39 };
  }
  // 7.94..8.26: Planted catching downward cleave (Clash #8 @ 8.00) + 0.20s lock & push!
  if (t < 8.26) {
    return { ...evalPlanted(0.30, -12.10, faceWest, 21.55), zone: 2, action: 'combat_lock', actionU: (t - 7.94) / 0.32 };
  }
  // 8.26..8.50: Pushes off sharply (~1.2m) as storm clouds swallow them
  if (t < 8.50) {
    return { ...evalHop(t, 8.26, 8.50, 0.30, -12.10, 1.50, -12.10, 0.18, faceWest, 21.55), zone: 2, action: 'rebound', actionU: (t - 8.26) / 0.24 };
  }

  // ---- SHOT 5: Inside Thundercloud (8.50..12.00s) ----
  // 8.50..8.84: Close-quarters clash #9 @ 8.76 on left side (-0.95, -0.75)
  if (t < 8.84) {
    return { ...evalPlanted(-0.95, -0.75, Math.atan2(0.75 - (-0.95), -1.05 - (-0.75)), 21.55), zone: 3, action: 'combat', actionU: (t - 8.50) / 0.34 };
  }
  // 8.84..9.14: Fast curved 2.55m cross-swap along FOREGROUND lane (z ~ -0.32) to right side (+1.30, -0.75) — peak ~8.5 m/s!
  if (t < 9.14) {
    const dur = 0.30;
    const u = clamp01((t - 8.84) / dur);
    const s = 0.65 * u + 0.35 * smooth(u);
    const ds = (0.65 + 2.1 * u * (1 - u)) / dur;
    const x = lerp(-0.95, 1.30, s);
    const z = -0.75 + Math.sin(u * Math.PI) * 0.42;
    const vx = 2.25 * ds;
    const vz = Math.cos(u * Math.PI) * Math.PI * 0.42 / dur;
    const spd = Math.hypot(vx, vz);
    return {
      x, y: 0, z, vx, vz, speed: spd, dist: 21.55 + u * 2.52,
      yaw: Math.atan2(vx, vz),
      running: (t - 8.84) >= 0.042 && (9.14 - t) >= 0.022,
      planted: false, airborne: false, zone: 3, action: 'sprint', actionU: u,
    };
  }
  // 9.14..9.64: Planted tight double exchange on right side (Clashes #10 @ 9.18, #11 @ 9.56)!
  if (t < 9.64) {
    return { ...evalPlanted(1.30, -0.75, Math.atan2(-0.25 - 1.30, -1.15 - (-0.75)), 24.07), zone: 3, action: 'combat', actionU: (t - 9.14) / 0.50 };
  }
  // 9.64..9.96: Fast curved 2.55m cross-swap along FOREGROUND lane (z ~ -0.35) back to left side (-1.05, -0.95) — peak ~8.5 m/s!
  if (t < 9.96) {
    const dur = 0.32;
    const u = clamp01((t - 9.64) / dur);
    const s = 0.65 * u + 0.35 * smooth(u);
    const ds = (0.65 + 2.1 * u * (1 - u)) / dur;
    const x = lerp(1.30, -1.05, s);
    const z = lerp(-0.75, -0.95, s) + Math.sin(u * Math.PI) * 0.44;
    const vx = -2.35 * ds;
    const vz = -0.20 * ds + Math.cos(u * Math.PI) * Math.PI * 0.44 / dur;
    const spd = Math.hypot(vx, vz);
    return {
      x, y: 0, z, vx, vz, speed: spd, dist: 24.07 + u * 2.60,
      yaw: Math.atan2(vx, vz),
      running: (t - 9.64) >= 0.042 && (9.96 - t) >= 0.022,
      planted: false, airborne: false, zone: 3, action: 'sprint', actionU: u,
    };
  }
  // 9.95..10.18: Planted Clash #12 @ 10.02!
  if (t < 10.18) {
    return { ...evalPlanted(-1.05, -0.95, Math.atan2(0.60 - (-1.05), -1.00 - (-0.95)), 27.10), zone: 3, action: 'combat', actionU: (t - 9.95) / 0.23 };
  }
  // 10.18..10.95: Planted upright iai charge stance at (-1.55, -0.95) watching Shi Lei leap back & summon lightning!
  if (t < 10.34) {
    return { ...evalHop(t, 10.18, 10.34, -1.05, -0.95, -1.55, -0.95, 0.12, Math.atan2(1.90 - (-1.55), -1.25 - (-0.95)), 27.10), zone: 3, action: 'backstep', actionU: (t - 10.18) / 0.16 };
  }
  if (t < 10.95) {
    return { ...evalPlanted(-1.55, -0.95, Math.atan2(1.90 - (-1.55), -1.25 - (-0.95)), 27.10), zone: 3, action: 'iai_charge', actionU: (t - 10.34) / 0.61 };
  }
  // 10.95..11.55: BEAT 3 (Hold-Release @ 10.95) — explosive vertical bolt-splitting cleave!
  if (t < 11.55) {
    const u = clamp01((t - 10.95) / 0.60);
    const lunge = smooth(clamp01((u - 0.12) / 0.34));
    const hopU = u > 0.14 && u < 0.56 ? (u - 0.14) / 0.42 : 0;
    const hopY = hopU > 0 ? 4.0 * 0.30 * hopU * (1 - hopU) : 0;
    return {
      x: lerp(-1.55, -1.10, lunge), y: hopY, z: lerp(-0.95, -0.80, lunge),
      vx: lunge > 0 && lunge < 1 ? 2.2 : 0, vz: 0, speed: lunge > 0 && lunge < 1 ? 2.2 : 0, dist: 27.10,
      yaw: Math.atan2(2.05 - (-1.3), -1.25 - (-0.88)),
      running: false, planted: u < 0.12 || u > 0.60, airborne: hopY > 0.04, zone: 3, action: 'cleave_bolt', actionU: u,
    };
  }
  // 11.55..12.00: Bursts forward 2.55m through the split lightning seam (foreground lane clear of Shi Lei at +2.15, -1.35)!
  if (t < 12.00) {
    return { ...evalBurstMove(t, 11.55, 12.00, -1.10, -0.80, 1.35, -0.25, 27.10), zone: 3, action: 'sprint', actionU: (t - 11.55) / 0.45 };
  }

  // ---- SHOT 6A pre-Beat4: Above Moonlit Cloud Sea (12.00..12.72s) ----
  // 12.00..12.33: Sprints 2.40m at Shi Lei (peak ~8.5 m/s!) for Clash #13 @ 12.36!
  if (t < 12.33) {
    return { ...evalBurstMove(t, 12.00, 12.33, -3.10, 0.52, -0.75, 0.06, 29.65), zone: 4, action: 'sprint', actionU: (t - 12.00) / 0.33 };
  }
  // 12.33..12.48: Clash #13 @ 12.36!
  if (t < 12.48) {
    return { ...evalPlanted(-0.75, 0.06, Math.atan2(0.85 - (-0.75), -0.26 - 0.06), 32.35), zone: 4, action: 'combat', actionU: (t - 12.33) / 0.15 };
  }
  // 12.48..12.72: Crisp back-hop into Beat 4 ready mark (-1.78, 0.26) — seamless handoff to B4_START = 12.72!
  return {
    ...evalHop(t, 12.48, 12.72, -0.75, 0.06, -1.78, 0.26, 0.16, Math.atan2(2.6 - (-2.6), -1.0 - 0.6), 32.35),
    zone: 4, action: 'b4_prep', actionU: clamp01((t - 12.48) / 0.24),
  };
}

export function evalFastBossRoute(
  t: number,
  chimesCleared: number,
  beat1Missed: boolean,
): SegOut & { attackId: string | null; action: string; actionU: number } {
  const faceTo = (bx: number, bz: number, hx: number, hz: number) => Math.atan2(hx - bx, hz - bz);

  // ---- SHOT 0: Burning Main Hall (0.00..2.00s) ----
  // 0.00..0.32: Two explosive strides charging forward + overhead two-handed slam! (Attack #1)
  if (t < 0.30) {
    return { ...evalBurstMove(t, 0.00, 0.30, 0.65, -0.75, -0.10, 1.20, 0.0), attackId: 'atk01_overhead_slam', action: 'sprint_slam', actionU: t / 0.30 };
  }
  if (t < 0.48) {
    return { ...evalPlanted(-0.10, 1.20, faceTo(-0.10, 1.20, -1.0, 2.2), 2.1), planted: false, attackId: 'atk01_overhead_slam', action: 'ground_slam', actionU: (t - 0.30) / 0.18 };
  }
  // 0.48..1.02: Vertical shaft double-parry against Hero's 2 slashes (Clashes #1 @ 0.62, #2 @ 0.87) (Attacks #2, #3)
  if (t < 0.76) {
    return { ...evalPlanted(-0.10, 1.20, faceTo(-0.10, 1.20, -1.25, 1.85), 2.1), planted: t >= 0.54, attackId: 'atk02_vert_block1', action: 'combat', actionU: (t - 0.48) / 0.28 };
  }
  if (t < 1.02) {
    return { ...evalPlanted(-0.10, 1.20, faceTo(-0.10, 1.20, -1.25, 1.85), 2.1), attackId: 'atk03_vert_block2', action: 'combat', actionU: (t - 0.76) / 0.26 };
  }
  // 1.02..1.52: Low ankle sweep carving cracking floor line into 1.55 hall split! (Attack #4)
  if (t < 1.52) {
    return { ...evalPlanted(-0.10, 1.20, faceTo(-0.10, 1.20, -1.5, 2.3), 2.1), planted: false, attackId: 'atk04_low_sweep', action: 'low_sweep', actionU: (t - 1.02) / 0.50 };
  }
  // 1.52..2.00: Hall splits -> half-step stagger, plants halberd butt into stone to steady himself (Action #5)
  if (t < 1.72) {
    return { ...evalHop(t, 1.52, 1.72, -0.10, 1.20, 0.30, 0.65, 0.08, faceTo(0.30, 0.65, -2.15, 3.20), 2.1), attackId: 'atk05_butt_brace', action: 'tremor_brace', actionU: (t - 1.52) / 0.20 };
  }
  if (t < 2.00) {
    return { ...evalPlanted(0.30, 0.65, faceTo(0.30, 0.65, -1.4, 1.8), 2.1), attackId: 'atk05_butt_brace', action: 'butt_plant', actionU: (t - 1.72) / 0.28 };
  }

  // ---- SHOT 1: Rising (2.00..4.50s) ----
  // 2.00..2.26: Steps into intercept position (0.35, -1.15) — slightly north so Hero slides cleanly IN FRONT of him!
  if (t < 2.26) {
    return { ...evalBurstMove(t, 2.00, 2.26, 0.30, 0.65, 0.35, -1.15, 2.1, faceTo(0.35, -1.15, -0.58, 0.35)), attackId: 'atk06_deflect_spin', action: 'step_in', actionU: (t - 2.00) / 0.26 };
  }
  // 2.26..2.80: Deflects Clash #3 (@ 2.38) -> spins smoothly into neck-high horizontal sweep windup!
  if (t < 2.80) {
    return { ...evalPlanted(0.35, -1.15, faceTo(0.35, -1.15, -0.58, 0.35), 3.1), planted: t >= 2.30 && t < 2.74, attackId: 'atk06_deflect_spin', action: 'combat', actionU: (t - 2.26) / 0.54 };
  }
  // 2.80..3.62: Clear 0.35s windup -> explosive neck-high horizontal halberd sweep at 3.15 right above Hero's foreground slide!
  if (t < 3.62) {
    return { ...evalPlanted(0.35, -1.15, faceTo(0.35, -1.15, 0.35, 0.15), 3.1), planted: t >= 2.86 && t < 3.56, attackId: 'atk07_neck_sweep', action: 'neck_sweep', actionU: (t - 2.80) / 0.82 };
  }
  // 3.62..4.18: Pivots to face Hero side-by-side at (+1.90, -0.40) -> rapid backhand thrust -> Clash #4 @ 4.08!
  const tgtHx4 = beat1Missed ? -1.45 : 1.90;
  const tgtHz4 = beat1Missed ? 1.05 : -0.40;
  if (t < 4.18) {
    return { ...evalPlanted(0.35, -1.15, faceTo(0.35, -1.15, tgtHx4, tgtHz4), 3.1), planted: t >= 3.70, attackId: 'atk08_backhand_thrust', action: 'combat', actionU: (t - 3.62) / 0.56 };
  }
  // 4.18..4.50: Rebound step back ~1.0m
  if (t < 4.50) {
    const rbX = beat1Missed ? 1.15 : -0.65;
    const rbZ = beat1Missed ? -1.85 : -1.70;
    return { ...evalHop(t, 4.18, 4.50, 0.35, -1.20, rbX, rbZ, 0.14, faceTo(rbX, rbZ, tgtHx4, tgtHz4), 3.1), attackId: 'atk08_backhand_thrust', action: 'rebound', actionU: (t - 4.18) / 0.32 };
  }

  // ---- SHOT 2: North Promontory Cliff Rim (4.50..6.15s) ----
  const faceEast = Math.PI * 0.5;
  // 3 rapid advancing thrusts (0.40s spacing: Clashes #5 @ 4.78, #6 @ 5.18, #7 @ 5.58), then back-leap!
  if (t < 4.88) {
    return { ...evalPlanted(-0.65, -12.10, faceEast, 3.1), attackId: 'atk09_cliff_thrust1', action: 'combat', actionU: (t - 4.50) / 0.38 };
  }
  if (t < 5.04) {
    return { ...evalHop(t, 4.88, 5.04, -0.65, -12.10, 0.10, -12.10, 0.10, faceEast, 3.1), attackId: 'atk10_cliff_thrust2', action: 'advance', actionU: (t - 4.88) / 0.16 };
  }
  if (t < 5.28) {
    return { ...evalPlanted(0.10, -12.10, faceEast, 3.1), attackId: 'atk10_cliff_thrust2', action: 'combat', actionU: (t - 5.04) / 0.24 };
  }
  if (t < 5.44) {
    return { ...evalHop(t, 5.28, 5.44, 0.10, -12.10, 0.85, -12.10, 0.10, faceEast, 3.1), attackId: 'atk11_cliff_thrust3', action: 'advance', actionU: (t - 5.28) / 0.16 };
  }
  if (t < 5.72) {
    return { ...evalPlanted(0.85, -12.10, faceEast, 3.1), attackId: 'atk11_cliff_thrust3', action: 'combat', actionU: (t - 5.44) / 0.28 };
  }
  // 5.72..6.15: Deflected upward -> parabolic back-leap ~3.1m retreating toward bell rack!
  if (t < 6.15) {
    return { ...evalHop(t, 5.72, 6.15, 0.85, -12.10, -2.25, -12.15, 0.56, faceEast, 3.1), attackId: 'atk11_cliff_thrust3', action: 'back_leap', actionU: (t - 5.72) / 0.43 };
  }

  // ---- SHOT 3: Bell Rack Close-Up & Beat 2 (6.15..7.55s) ----
  // 6.15..6.45: Raises halberd briefly (<= 0.3s) to summon bell thunder AND whips a horizontal slash at Hero! (Attack #12)
  if (t < 6.45) {
    return { ...evalPlanted(3.45, -4.60, faceTo(3.45, -4.60, 1.35, -2.10), 3.1), attackId: 'atk12_rack_slash', action: 'rack_summon_slash', actionU: (t - 6.15) / 0.30 };
  }
  // 6.45..7.55: Each shattered bell knocks him a real full step backward (smoothed dynamically by TempleFastFight, NOT planted!)
  if (t < 7.55) {
    const u = clamp01((t - 6.45) / 1.10);
    const k = Math.min(3, chimesCleared);
    const rx = 3.45 - k * 0.30;
    const rz = -4.60 - k * 1.05;
    const heroZApprox = lerp(-2.45, -8.35, u);
    const atkId = k > 0 ? `atk12_bell_recoil_${k}` : 'atk13_rack_channel_swing';
    return {
      x: rx, y: 0, z: rz, vx: 0, vz: 0, speed: 2.2, dist: 3.1,
      yaw: faceTo(rx, rz, 1.45, heroZApprox),
      running: false, planted: false, airborne: false,
      attackId: atkId, action: k > 0 ? 'bell_recoil' : 'rack_follow_swing', actionU: u,
    };
  }

  // ---- SHOT 4: North Promontory Height Shot 2 (7.55..8.50s) ----
  if (t < 7.82) {
    return { ...evalBurstMove(t, 7.55, 7.82, -2.65, -12.10, -1.30, -12.10, 3.1, faceEast), attackId: 'atk14_cliff_cleave', action: 'advance', actionU: (t - 7.55) / 0.27 };
  }
  if (t < 8.26) {
    return { ...evalPlanted(-1.30, -12.10, faceEast, 4.45), attackId: 'atk14_cliff_cleave', action: 'combat_lock', actionU: (t - 7.82) / 0.44 };
  }
  if (t < 8.50) {
    return { ...evalHop(t, 8.26, 8.50, -1.30, -12.10, -2.55, -12.10, 0.18, faceEast, 4.45), attackId: 'atk14_cliff_cleave', action: 'rebound', actionU: (t - 8.26) / 0.24 };
  }

  // ---- SHOT 5: Inside Thundercloud (8.50..12.00s) ----
  // 8.50..8.84: Clash #9 @ 8.76 on right side (+0.75, -1.05) (Attack #15)
  if (t < 8.84) {
    return { ...evalPlanted(0.75, -1.05, faceTo(0.75, -1.05, -0.95, -0.75), 4.45), attackId: 'atk15_cloud_diag', action: 'combat', actionU: (t - 8.50) / 0.34 };
  }
  // 8.84..9.14: Crosses left along BACKGROUND lane (z ~ -1.55) while Hero crosses FOREGROUND!
  if (t < 9.14) {
    const u = clamp01((t - 8.84) / 0.30);
    const zArc = -1.10 - Math.sin(u * Math.PI) * 0.45;
    return {
      x: lerp(0.75, -0.25, smooth(u)), y: 4.0 * 0.14 * u * (1 - u), z: zArc,
      vx: -3.4, vz: 0, speed: 3.6, dist: 4.45,
      yaw: faceTo(-0.25, -1.15, 1.30, -0.75),
      running: false, planted: false, airborne: u > 0.15 && u < 0.85,
      attackId: 'atk16_cloud_thrust', action: 'advance', actionU: u,
    };
  }
  // 9.14..9.64: Double close-quarters exchange (Clashes #10 @ 9.18, #11 @ 9.56) (Attacks #16, #17)
  if (t < 9.38) {
    return { ...evalPlanted(-0.25, -1.15, faceTo(-0.25, -1.15, 1.30, -0.75), 4.45), attackId: 'atk16_cloud_thrust', action: 'combat', actionU: (t - 9.14) / 0.24 };
  }
  if (t < 9.64) {
    return { ...evalPlanted(-0.25, -1.15, faceTo(-0.25, -1.15, 1.30, -0.75), 4.45), attackId: 'atk17_cloud_hook', action: 'combat', actionU: (t - 9.38) / 0.26 };
  }
  // 9.64..9.96: Pivots right along BACKGROUND lane (z ~ -1.55) while Hero crosses FOREGROUND!
  if (t < 9.96) {
    const u = clamp01((t - 9.64) / 0.32);
    const zArc = -1.08 - Math.sin(u * Math.PI) * 0.46;
    return {
      x: lerp(-0.25, 0.60, smooth(u)), y: 4.0 * 0.14 * u * (1 - u), z: zArc,
      vx: 2.7, vz: 0, speed: 2.9, dist: 4.45,
      yaw: faceTo(0.60, -1.00, -1.05, -0.95),
      running: false, planted: false, airborne: u > 0.15 && u < 0.85,
      attackId: 'atk18_cloud_chop', action: 'advance', actionU: u,
    };
  }
  // 9.95..10.18: Clash #12 @ 10.02! (Attack #18)
  if (t < 10.18) {
    return { ...evalPlanted(0.60, -1.00, faceTo(0.60, -1.00, -1.05, -0.95), 4.45), attackId: 'atk18_cloud_chop', action: 'combat', actionU: (t - 9.95) / 0.23 };
  }
  // 10.18..10.56: Parabolic back-leap ~1.5m to (+1.90, -1.25) — stays 100% INSIDE Shot 5 frame!
  if (t < 10.56) {
    return { ...evalHop(t, 10.18, 10.56, 0.60, -1.00, 1.90, -1.25, 0.52, faceTo(1.90, -1.25, -1.55, -0.95), 4.45), attackId: 'atk19_sky_pillar', action: 'back_leap', actionU: (t - 10.18) / 0.38 };
  }
  // 10.56..11.20: Raises halberd skyward two-handed summoning vertical lightning pillar (telegraph >0.3s before 10.95!) (Attack #19)
  if (t < 11.20) {
    return { ...evalPlanted(1.90, -1.25, faceTo(1.90, -1.25, -1.55, -0.95), 4.45), attackId: 'atk19_sky_pillar', action: 'summon_pillar', actionU: (t - 10.56) / 0.64 };
  }
  // 11.20..12.00: Driven backward slightly to (+2.30, -1.40) by rebounded split lightning (stays 100% inside right margin!)
  if (t < 12.00) {
    const u = clamp01((t - 11.20) / 0.80);
    const s = 1 - Math.pow(1 - u, 2.0);
    return {
      x: lerp(1.90, 2.30, s), y: 0, z: lerp(-1.25, -1.40, s),
      vx: 0.5, vz: -0.2, speed: 0.8 * (1 - u), dist: 4.45,
      yaw: faceTo(2.15, -1.35, 0.0, -0.6),
      running: false, planted: false, airborne: false, attackId: 'atk19_sky_pillar', action: 'bolt_pushback', actionU: u,
    };
  }

  // ---- SHOT 6A pre-Beat4: Above Moonlit Cloud Sea (12.00..12.72s) ----
  // 12.00..12.33: Advances to meet Hero at (+0.85, -0.26) for Clash #13 @ 12.36 (Attack #20)
  if (t < 12.33) {
    return { ...evalBurstMove(t, 12.00, 12.33, 2.45, -0.72, 0.85, -0.26, 4.45, faceTo(0.85, -0.26, -0.75, 0.06)), attackId: 'atk20_cloudsea_cut', action: 'advance', actionU: (t - 12.00) / 0.33 };
  }
  // 12.33..12.48: Clash #13 @ 12.36!
  if (t < 12.48) {
    return { ...evalPlanted(0.85, -0.26, faceTo(0.85, -0.26, -0.75, 0.06), 6.15), attackId: 'atk20_cloudsea_cut', action: 'combat', actionU: (t - 12.33) / 0.15 };
  }
  // 12.48..12.72: Vaults back to Beat 4 launch run-up start (+3.55, -0.96) (~5.3m from Hero!)
  return {
    ...evalHop(t, 12.48, 12.72, 0.85, -0.26, 3.55, -0.96, 0.42, faceTo(3.55, -0.96, -1.78, 0.26), 6.15),
    attackId: 'atk20_cloudsea_cut', action: 'b4_retreat', actionU: clamp01((t - 12.48) / 0.24),
  };
}

// ------------------------------------------------------------------ Stateful Fast Fight Choreographer

export class TempleFastFight {
  private heroWork = createZeroPose();
  private bossWork = createZeroPose();
  private heroFootLock = new FootPlantLock();
  private bossFootLock = new FootPlantLock();
  private firedClashMask = 0;
  private firedEventMask = 0;
  private lastBellStep = 0;
  private bellStepAge = 99;
  private lastBellT = -99;
  private bossBellCurX = 3.45;
  private bossBellCurZ = -4.60;
  private bossBellFromX = 3.45;
  private bossBellFromZ = -4.60;

  reset() {
    this.heroFootLock.reset();
    this.bossFootLock.reset();
    this.firedClashMask = 0;
    this.firedEventMask = 0;
    this.lastBellStep = 0;
    this.bellStepAge = 99;
    this.lastBellT = -99;
    this.bossBellCurX = 3.45;
    this.bossBellCurZ = -4.60;
    this.bossBellFromX = 3.45;
    this.bossBellFromZ = -4.60;
  }

  owns(shiftT: number): boolean {
    return shiftT >= 0 && shiftT < FAST_FIGHT_END;
  }

  /** Find active clash definition covering `t` (from windup through follow-through). */
  private findClash(t: number): FastClashDef | null {
    for (const c of FAST_CLASHES) {
      if (t >= c.tWindup && t <= c.tFollow) return c;
    }
    return null;
  }

  apply(
    hero: BattleActor,
    boss: BattleActor,
    heroCtrl: CineActorController,
    bossCtrl: CineActorController,
    t: number,
    realT: number,
    chimesCleared: number,
    dartThrowTimer: number,
    hurtTimer: number,
    beat1Missed: boolean,
    instant: boolean,
    cbs?: FastFightCallbacks,
  ): FastFightFrameInfo {
    resetShoulderProtraction(hero);
    resetShoulderProtraction(boss);

    if (chimesCleared > this.lastBellStep) {
      this.bossBellFromX = this.bossBellCurX;
      this.bossBellFromZ = this.bossBellCurZ;
      this.lastBellStep = chimesCleared;
      this.lastBellT = t;
    }
    this.bellStepAge = this.lastBellT >= 0 ? Math.max(0, t - this.lastBellT) : 99;

    const hr = evalFastHeroRoute(t, beat1Missed);
    const br = evalFastBossRoute(t, chimesCleared, beat1Missed);
    // Smooth real stagger step on each shattered bell (0.24s physical back-step instead of 1-frame snap!)
    if (br.action === 'bell_recoil') {
      const su = smooth(clamp01(this.bellStepAge / 0.24));
      br.x = lerp(this.bossBellFromX, br.x, su);
      br.z = lerp(this.bossBellFromZ, br.z, su);
      this.bossBellCurX = br.x;
      this.bossBellCurZ = br.z;
    } else if (t < 6.45) {
      this.bossBellCurX = 3.45;
      this.bossBellCurZ = -4.60;
    }
    const clash = this.findClash(t);
    const inHitstop = !!(clash && t >= clash.tContact && t <= clash.tContact + clash.hitstop);
    const activeClashId = inHitstop && clash ? clash.id : 0;

    // 1. Place roots
    if (hero.act) { hero.act.cancel(); hero.act = null; }
    hero.body.scale.set(1, 1, 1);
    hero.off.set(0, 0, 0);
    hero.root.visible = true;
    hero.home.set(hr.x, hr.y, hr.z);
    hero.root.position.set(hr.x, hr.y, hr.z);
    hero.yaw = hr.yaw;
    hero.root.rotation.y = hr.yaw;

    if (boss.act) { boss.act.cancel(); boss.act = null; }
    boss.body.scale.set(1, 1, 1);
    boss.off.set(0, 0, 0);
    boss.root.visible = true;
    boss.home.set(br.x, br.y, br.z);
    boss.root.position.set(br.x, br.y, br.z);
    boss.yaw = br.yaw;
    boss.root.rotation.y = br.yaw;

    // 2. Build Hero & Boss body poses (strictly upright hipDrop <= 0.11m normally!)
    this.buildHeroPose(hero, hr, clash, t, realT, dartThrowTimer, hurtTimer);
    this.buildBossPose(boss, br, clash, t, realT, chimesCleared);

    // 3. Apply via CineActorController
    const rising = t >= 2.0;
    const snapPlant = instant || inHitstop || t < 0.08;
    heroCtrl.apply(hero, `ff_h_${hr.action}`, this.heroWork, t, {
      blendDur: (inHitstop || hr.planted) ? 0.001 : 0.032,
      exitWeight: 1.0,
      instant: snapPlant,
      clothEnv: {
        wind: new THREE.Vector3(1.6, rising ? -3.2 : -0.5, 2.8),
        updraft: rising ? 2.6 : 0.6,
        airborne: hr.airborne,
        gustAmp: rising ? 1.8 : 1.0,
      },
    });

    bossCtrl.apply(boss, `ff_b_${br.action}`, this.bossWork, t, {
      blendDur: (inHitstop || br.planted) ? 0.001 : 0.032,
      exitWeight: 1.0,
      instant: snapPlant,
      clothEnv: {
        wind: new THREE.Vector3(1.4, rising ? -2.8 : -0.5, 2.4),
        updraft: rising ? 2.2 : 0.6,
        airborne: br.airborne,
        gustAmp: rising ? 1.6 : 1.0,
      },
    });

    // 4. Hard torso capsule anti-interpenetration (never < 0.90m; relaxed slightly only when Hero slides cleanly underneath!)
    const minSep = hr.action === 'slide_slash' ? 0.84 : 1.05;
    enforceTorsoSeparation(hero, boss, minSep, 0.5);

    const hx = hero.root.position.x;
    const hz = hero.root.position.z;
    const bx = boss.root.position.x;
    const bz = boss.root.position.z;

    // 5. World-space 2-Bone Arm IK for ALL 13 Clashes + ALL Shi Lei Two-Handed Attacks + Hero Strikes!
    const clashWorld = this.solveAllWeaponsIK(hero, boss, hr, br, clash, t, realT, inHitstop, beat1Missed, instant, cbs);

    return {
      heroX: hx,
      heroY: hr.y,
      heroZ: hz,
      heroYaw: hr.yaw,
      heroSpeed: hr.speed,
      heroAnimSpeed: hr.running ? hr.speed : 0,
      heroIsRunning: hr.running,
      heroPlanted: hr.planted,
      heroAirborne: hr.airborne,
      heroZone: hr.zone,
      bossX: bx,
      bossY: br.y,
      bossZ: bz,
      bossYaw: br.yaw,
      bossPlanted: br.planted,
      bossAttackId: br.attackId,
      activeClashId,
      inHitstop,
      clashWorld,
    };
  }

  private buildHeroPose(
    hero: BattleActor,
    hr: ReturnType<typeof evalFastHeroRoute>,
    clash: FastClashDef | null,
    t: number,
    realT: number,
    dartThrowTimer: number,
    hurtTimer: number,
  ) {
    const p = this.heroWork;

    // A) Upright high-speed sprint (including Beat 2 dart-throw sprint & Row 10 quick duck under slash!)
    if (hr.running || hr.action === 'sprint' || hr.action === 'sprint_dart' || hr.action === 'sprint_duck') {
      this.heroFootLock.reset();
      const duckAmt = hr.action === 'sprint_duck' ? Math.sin(clamp01(hr.actionU) * Math.PI) * 0.85 : 0;
      sampleUprightSprint(hero, hr.dist, hr.speed, { strideM: 1.85, duty: 0.30, hipDropBase: 0.082, spineLean: 0.20, duckAmt }, p);
      if (hr.action === 'sprint_dart') {
        // Twist torso & head East (+X) toward the 3 bells while legs sprint North!
        const throwU = dartThrowTimer > 0 ? clamp01(1.0 - dartThrowTimer / 0.28) : 0;
        const flick = Math.sin(throwU * Math.PI);
        p.rot.spine[1] += -0.34 + flick * 0.42;
        p.rot.chest[1] += -0.28 + flick * 0.38;
        p.rot.head[1] += -0.36;
        p.rot.armL[0] = lerp(-0.85, -1.55, flick);
        p.rot.armL[1] = lerp(0.45, -0.35, flick);
        p.rot.armL[2] = 0.28;
        p.rot.foreL[0] = lerp(-0.75, -0.10, flick);
      }
      p.yaw = hr.yaw;
      if (hurtTimer > 0) applyWeightedHitOverlay(p, 0.28 - hurtTimer, 0.6);
      return;
    }

    // B) Low baseball/ninja slide under Shi Lei's neck-high horizontal sweep (Beat 1 Hit!)
    if (hr.action === 'slide_slash') {
      this.heroFootLock.reset();
      const u = hr.actionU;
      const slideIn = smooth(clamp01(u / 0.16));
      const standUp = smooth(clamp01((u - 0.72) / 0.28));
      const k = slideIn * (1 - standUp);
      resolvePoseInput(hero, {
        hipOff: [0, -lerp(0.10, 0.44, k), 0],
        bodyRot: [-0.28 * k, 0, 0.12 * k],
        rot: {
          hips: [lerp(0.06, -0.36, k), lerp(0, 0.28, k), 0],
          spine: [lerp(0.14, -0.26, k), lerp(0, 0.32, k), 0],
          chest: [lerp(0.06, -0.18, k), lerp(0, 0.36, k), 0],
          neck: [0.18 * k, -0.24 * k, 0],
          head: [0.22 * k, -0.28 * k, 0],
          // Lead leg straight forward along ground, rear knee tucked underneath!
          legL: [lerp(-0.26, -1.28, k), 0, 0.16],
          shinL: [lerp(0.38, 0.24, k), 0, 0],
          footL: [lerp(-0.10, 0.45, k), 0, 0],
          legR: [lerp(0.22, -0.82, k), 0, -0.28],
          shinR: [lerp(0.32, 1.85, k), 0, 0],
          footR: [0.25, 0, 0],
          armL: [-0.55 * k, 0.25, 0.42],
          foreL: [-0.72, 0, 0],
          armR: [-0.45, 0.35 * k, -0.38],
          foreR: [-0.40, 0, 0],
        },
        bladeAim: [-0.20, -1.35 + 1.80 * smooth(clamp01((u - 0.28) / 0.34)), 0.18],
      }, p);
      p.yaw = hr.yaw;
      return;
    }

    // C) Beat 1 Miss tumble roll -> scramble up
    if (hr.action === 'miss_roll') {
      this.heroFootLock.reset();
      const u = hr.actionU;
      const rollK = Math.sin(clamp01(u / 0.78) * Math.PI);
      resolvePoseInput(hero, {
        hipOff: [0, -lerp(0.10, 0.38, rollK), 0],
        bodyRot: [lerp(0, Math.PI * 1.1, clamp01(u / 0.68)) * (u < 0.68 ? 1 : 0), 0, -0.22 * rollK],
        rot: {
          hips: [0.22 * rollK, 0, 0],
          spine: [0.42 * rollK, 0.18 * rollK, 0],
          chest: [0.28 * rollK, 0, 0],
          legL: [-1.10 * rollK - 0.25, 0, 0.14], shinL: [1.55 * rollK + 0.35, 0, 0],
          legR: [-0.85 * rollK + 0.20, 0, -0.14], shinR: [1.45 * rollK + 0.30, 0, 0],
          armL: [-0.80, 0.22, 0.36], foreL: [-0.95, 0, 0],
          armR: [-0.65, -0.22, -0.36], foreR: [-0.85, 0, 0],
        },
      }, p);
      p.yaw = hr.yaw;
      return;
    }

    // D) Athletic airborne back-jump (Row 3) or crisp combat hop/dodge/backstep
    if (hr.airborne || hr.action === 'back_jump' || hr.action === 'dodge_l' || hr.action === 'backstep' || hr.action === 'rebound' || hr.action === 'reset_hop' || hr.action === 'b4_prep' || hr.action === 'step_in') {
      this.heroFootLock.reset();
      const u = hr.actionU;
      const arc = Math.sin(u * Math.PI);
      const isBackJump = hr.action === 'back_jump';
      const isDodge = hr.action === 'dodge_l';
      const hipDrop = isDodge ? lerp(0.08, 0.21, arc) : isBackJump ? 0.08 : 0.095;
      resolvePoseInput(hero, {
        ground: isBackJump ? undefined : {
          hipDrop,
          hipZ: isDodge ? 0.04 : -0.02,
          footLZ: 0.24 - arc * 0.06,
          footRZ: -0.24 + arc * 0.06,
          liftL: arc * 0.12,
          liftR: arc * 0.08,
          splayL: 0.14,
          splayR: -0.14,
        },
        hipOff: isBackJump ? [0, -0.06, 0] : undefined,
        bodyRot: [isBackJump ? -0.16 * arc : 0.05 * arc, 0, isDodge ? -0.24 * arc : 0],
        rot: {
          hips: [0.06, isDodge ? 0.24 * arc : -0.12, 0],
          spine: [isDodge ? 0.26 * arc + 0.10 : 0.14, isDodge ? 0.20 * arc : -0.08, isDodge ? -0.14 * arc : 0],
          chest: [0.08, -0.06, 0],
          neck: [-0.10, 0.08, 0],
          head: [-0.12, 0.10, 0],
          ...(isBackJump ? {
            legL: [-1.18 * arc - 0.22, 0, 0.16], shinL: [1.65 * arc + 0.34, 0, 0], footL: [0.25 * arc, 0, 0],
            legR: [-0.72 * arc + 0.18, 0, -0.16], shinR: [1.45 * arc + 0.30, 0, 0], footR: [0.20 * arc, 0, 0],
          } : {}),
          armL: [-0.52, 0.22, 0.32], foreL: [-0.82, 0, 0],
          armR: [0.28, 0.16, -0.32], foreR: [-0.46, 0, 0],
        },
        bladeAim: [-0.48, -0.68, 0.10],
      }, p);
      p.yaw = hr.yaw;
      if (hurtTimer > 0) applyWeightedHitOverlay(p, 0.28 - hurtTimer, 0.6);
      return;
    }

    // E) Beat 3: Upright coiled iai charge (10.34..10.95) & explosive sky-splitting cleave (10.95..11.55)
    if (hr.action === 'iai_charge' || hr.action === 'cleave_bolt') {
      const u = hr.actionU;
      const isCharge = hr.action === 'iai_charge';
      const cleaveWhip = !isCharge ? smooth(clamp01((u - 0.10) / 0.24)) : 0;
      const cleaveFollow = !isCharge ? smooth(clamp01((u - 0.50) / 0.50)) : 0;
      const hipDrop = isCharge ? lerp(0.08, 0.115, smooth(u)) : lerp(0.115, 0.07, cleaveWhip) + cleaveFollow * 0.03;
      const twist = isCharge ? lerp(-0.18, -0.36, smooth(u)) : lerp(-0.36, 0.44, cleaveWhip) - cleaveFollow * 0.22;
      resolvePoseInput(hero, {
        ground: {
          hipDrop,
          hipZ: isCharge ? 0.02 : lerp(0.02, 0.10, cleaveWhip),
          footLZ: 0.28,
          footRZ: -0.26,
          splayL: 0.14,
          splayR: -0.14,
        },
        rot: {
          hips: [0.04, 0, 0], // Zero pelvis yaw while planted -> <= 1.5cm foot slide!
          spine: [isCharge ? 0.14 : lerp(0.16, -0.12, cleaveWhip), twist * 1.15, 0],
          chest: [isCharge ? 0.08 : lerp(0.08, -0.08, cleaveWhip), twist * 1.05, 0],
          neck: [-0.10, -twist * 0.75, 0],
          head: [-0.14, -twist * 0.80, 0],
          armL: [isCharge ? -0.56 : lerp(-0.56, -1.25, cleaveWhip), 0.36, 0.32],
          foreL: [isCharge ? -1.05 : lerp(-1.05, -0.42, cleaveWhip), 0, 0],
          armR: [isCharge ? -0.32 : lerp(-0.32, -2.52, cleaveWhip) + cleaveFollow * 1.25, 0.32, -0.34],
          foreR: [isCharge ? -0.96 : lerp(-0.96, -0.14, cleaveWhip), 0, 0],
        },
        bladeAim: isCharge ? [-0.36, 1.25, -0.14] : [lerp(-0.36, 1.38, cleaveWhip) - cleaveFollow * 0.85, lerp(1.25, -0.18, cleaveWhip), 0.18],
      }, p);
      if (hr.planted) this.heroFootLock.apply(hero, p, true, true, { splayL: 0.14, splayR: -0.14 });
      else this.heroFootLock.reset();
      p.yaw = hr.yaw;
      if (hurtTimer > 0) applyWeightedHitOverlay(p, 0.28 - hurtTimer, 0.7);
      return;
    }

    // F) Upright planted combat stance (hipDrop strictly 0.08..0.11m, feet nailed via FootPlantLock, torso/arms alive!)
    let spineYaw = Math.sin(realT * 6.0) * 0.08;
    let spinePitch = 0.10;
    let hipDrop = hr.action === 'land_brace' ? lerp(0.18, 0.095, smooth(hr.actionU)) : 0.092;
    if (clash) {
      if (t < clash.tStrike) {
        const wu = smooth(clamp01((t - clash.tWindup) / Math.max(0.02, clash.tStrike - clash.tWindup)));
        spineYaw = lerp(0, clash.heroStyle === 'slash_lr' ? 0.36 : -0.38, wu);
        spinePitch = lerp(0.10, 0.16, wu);
      } else if (t < clash.tContact) {
        const bu = Math.pow(clamp01((t - clash.tStrike) / Math.max(0.02, clash.tContact - clash.tStrike)), 2.2);
        const startY = clash.heroStyle === 'slash_lr' ? 0.36 : -0.38;
        const endY = clash.heroStyle === 'slash_lr' ? -0.36 : 0.38;
        spineYaw = lerp(startY, endY, bu);
        spinePitch = lerp(0.16, 0.10, bu);
      } else {
        const fu = clamp01((t - (clash.tContact + clash.hitstop)) / Math.max(0.03, clash.tFollow - (clash.tContact + clash.hitstop)));
        const peakY = clash.heroStyle === 'slash_lr' ? -0.36 : 0.38;
        spineYaw = lerp(peakY, 0.04, smooth(fu));
        hipDrop = hr.action === 'combat_lock' ? 0.105 : 0.095;
      }
    }

    resolvePoseInput(hero, {
      ground: {
        hipDrop,
        hipZ: 0.02,
        footLZ: 0.27,
        footRZ: -0.25,
        splayL: 0.14,
        splayR: -0.14,
      },
      rot: {
        hips: [0.05, 0, 0], // Zero pelvis yaw while planted -> <= 1.5cm foot slide!
        spine: [spinePitch, spineYaw, 0],
        chest: [0.06, spineYaw * 0.85, 0],
        neck: [-0.08, -spineYaw * 0.55, 0],
        head: [-0.10, -spineYaw * 0.65, 0],
        armL: [-0.52, 0.24, 0.28], foreL: [-0.84, 0, 0],
        armR: [-0.36, 0.18, -0.30], foreR: [-0.62, 0, 0],
      },
      bladeAim: [-0.32, 0.24, 0.08],
    }, p);

    if (clash && t > clash.tContact + clash.hitstop) {
      applyContactRecoil(p, t - (clash.tContact + clash.hitstop), 0.13, 1);
    }
    applyBreathOverlay(p, t, { amp: 0.30 });
    if (hr.planted) this.heroFootLock.apply(hero, p, true, true, { splayL: 0.14, splayR: -0.14 });
    else this.heroFootLock.reset();
    p.yaw = hr.yaw;
    if (hurtTimer > 0) applyWeightedHitOverlay(p, 0.28 - hurtTimer, 0.7);
  }

  private buildBossPose(
    boss: BattleActor,
    br: ReturnType<typeof evalFastBossRoute>,
    clash: FastClashDef | null,
    t: number,
    realT: number,
    chimesCleared: number,
  ) {
    const p = this.bossWork;

    // A) Boss charging sprint
    if (br.running || br.action === 'sprint_slam' || br.action === 'advance' || br.action === 'step_in') {
      this.bossFootLock.reset();
      sampleUprightSprint(boss, br.dist, Math.max(3.5, br.speed), { strideM: 1.72, duty: 0.30, hipDropBase: 0.10, spineLean: 0.22, isBoss: true }, p);
      p.yaw = br.yaw;
      return;
    }

    // B) Boss parabolic back-leap (Row 9, Row 14, Row 17 retreat)
    if (br.airborne || br.action === 'back_leap' || br.action === 'b4_retreat' || br.action === 'rebound' || br.action === 'tremor_brace') {
      this.bossFootLock.reset();
      const u = br.actionU;
      const arc = Math.sin(u * Math.PI);
      const isBigLeap = br.action === 'back_leap' || br.action === 'b4_retreat';
      resolvePoseInput(boss, {
        hipOff: [0, isBigLeap ? -0.06 : -0.12, 0],
        bodyRot: [isBigLeap ? 0.14 * arc : -0.10 * arc, 0, 0],
        rot: {
          hips: [0.06, -0.12, 0],
          spine: [0.18, -0.10, 0],
          chest: [0.10, -0.08, 0],
          neck: [-0.12, 0.08, 0],
          head: [-0.14, 0.10, 0],
          legL: [-0.95 * arc - 0.28, 0, 0.18], shinL: [1.35 * arc + 0.38, 0, 0], footL: [0.22 * arc, 0, 0],
          legR: [-0.45 * arc + 0.22, 0, -0.18], shinR: [1.15 * arc + 0.34, 0, 0], footR: [0.18 * arc, 0, 0],
          armR: [-1.45, 0.14, -0.24], foreR: [-0.36, 0, 0],
          armL: [-1.15, 0.22, 0.28], foreL: [-0.44, 0, 0],
        },
      }, p);
      p.yaw = br.yaw;
      return;
    }

    // C) Bell shatter recoil (Beat 2: each bell knocks him visibly backward with head whip + torso fold!)
    if (br.action === 'bell_recoil' || br.action === 'bolt_pushback') {
      const age = br.action === 'bell_recoil' ? this.bellStepAge : br.actionU * 0.45;
      const stagK = age < 0.36 ? Math.sin(clamp01(age / 0.36) * Math.PI) : 0;
      resolvePoseInput(boss, {
        ground: {
          hipDrop: 0.12 + stagK * 0.08,
          hipZ: -0.06 * stagK,
          footLZ: 0.32,
          footRZ: -0.32,
          splayL: 0.18,
          splayR: -0.18,
        },
        rot: {
          hips: [0.06 - stagK * 0.16, 0, 0],
          spine: [0.12 - stagK * 0.34, 0.12 * Math.sin(realT * 5.0), 0],
          chest: [0.06 - stagK * 0.24, 0.08, 0],
          neck: [-0.10 - stagK * 0.22, 0, 0],
          head: [-0.12 - stagK * 0.32, 0, 0],
        },
      }, p);
      applyWeightedHitOverlay(p, age, br.action === 'bell_recoil' ? 0.95 : 0.85);
      p.yaw = br.yaw;
      this.bossFootLock.reset();
      void chimesCleared;
      return;
    }

    // D) Grounded aggressive combat stance (slams, sweeps, clashes, summons!)
    let spineYaw = Math.sin(realT * 5.2) * 0.09;
    let spinePitch = 0.14;
    let hipDrop = 0.11;

    if (br.action === 'ground_slam') {
      const sU = smooth(clamp01(br.actionU / 0.45));
      spinePitch = lerp(-0.18, 0.36, sU);
      hipDrop = lerp(0.08, 0.24, sU);
    } else if (br.action === 'low_sweep') {
      const wU = smooth(clamp01(br.actionU / 0.30));
      const swU = Math.pow(clamp01((br.actionU - 0.30) / 0.34), 2.0);
      spineYaw = br.actionU < 0.30 ? lerp(0, -0.58, wU) : lerp(-0.58, 0.62, swU);
      spinePitch = 0.28;
      hipDrop = 0.20;
    } else if (br.action === 'neck_sweep') {
      // Clear 0.35s windup (u: 0..0.42), explosive horizontal sweep across u: 0.42..0.64!
      const wU = smooth(clamp01(br.actionU / 0.40));
      const swU = Math.pow(clamp01((br.actionU - 0.40) / 0.26), 2.1);
      spineYaw = br.actionU < 0.40 ? lerp(0.10, -0.74, wU) : lerp(-0.74, 0.72, swU);
      spinePitch = 0.14;
      hipDrop = 0.12;
    } else if (br.action === 'summon_pillar') {
      const upU = smooth(clamp01(br.actionU / 0.45));
      spinePitch = lerp(0.12, -0.18, upU);
      hipDrop = 0.10;
    } else if (clash) {
      if (t < clash.tStrike) {
        const wu = smooth(clamp01((t - clash.tWindup) / Math.max(0.02, clash.tStrike - clash.tWindup)));
        spineYaw = lerp(0, -0.34, wu);
        spinePitch = lerp(0.12, 0.06, wu);
      } else if (t < clash.tContact) {
        const bu = Math.pow(clamp01((t - clash.tStrike) / Math.max(0.02, clash.tContact - clash.tStrike)), 2.2);
        spineYaw = lerp(-0.34, 0.34, bu);
        spinePitch = lerp(0.06, 0.22, bu);
      } else {
        const fu = clamp01((t - (clash.tContact + clash.hitstop)) / Math.max(0.03, clash.tFollow - (clash.tContact + clash.hitstop)));
        spineYaw = lerp(0.34, 0.04, smooth(fu));
        spinePitch = lerp(0.22, 0.14, smooth(fu));
      }
    }

    resolvePoseInput(boss, {
      ground: {
        hipDrop,
        hipZ: 0.02,
        footLZ: 0.34,
        footRZ: -0.32,
        splayL: 0.18,
        splayR: -0.18,
      },
      rot: {
        hips: [0.06, 0, 0],
        spine: [spinePitch, spineYaw, 0],
        chest: [spinePitch * 0.55, spineYaw * 0.85, 0],
        neck: [-spinePitch * 0.45, -spineYaw * 0.55, 0],
        head: [-spinePitch * 0.45, -spineYaw * 0.65, 0],
      },
    }, p);

    if (clash && t > clash.tContact + clash.hitstop) {
      applyContactRecoil(p, t - (clash.tContact + clash.hitstop), 0.13, -1);
    }
    applyBreathOverlay(p, t + 0.4, { amp: 0.60 });
    if (br.planted) this.bossFootLock.apply(boss, p, true, true, { splayL: 0.18, splayR: -0.18 });
    else this.bossFootLock.reset();
    p.yaw = br.yaw;
  }

  private solveAllWeaponsIK(
    hero: BattleActor,
    boss: BattleActor,
    hr: ReturnType<typeof evalFastHeroRoute>,
    br: ReturnType<typeof evalFastBossRoute>,
    clash: FastClashDef | null,
    t: number,
    realT: number,
    inHitstop: boolean,
    beat1Missed: boolean,
    instant: boolean,
    cbs?: FastFightCallbacks,
  ): [number, number, number] | null {
    const hPos = hero.root.position;
    const bPos = boss.root.position;

    // Local basis from Hero -> Boss
    const fwd = new THREE.Vector3(bPos.x - hPos.x, 0, bPos.z - hPos.z);
    if (fwd.lengthSq() < 1e-4) fwd.set(1, 0, 0);
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x); // Hero's right-hand side
    const up = new THREE.Vector3(0, 1, 0);

    // Hero elbow poles (right elbow out-down-back, left elbow out-down)
    const heroPoleR = right.clone().multiplyScalar(0.60).addScaledVector(up, -0.72).addScaledVector(fwd, -0.35).normalize();
    const heroPoleL = right.clone().multiplyScalar(-0.62).addScaledVector(up, -0.72).addScaledVector(fwd, -0.32).normalize();
    // Boss elbow poles (facing -fwd; Boss right is -right, Boss left is +right)
    const bossPoleR = right.clone().multiplyScalar(-0.60).addScaledVector(up, -0.68).addScaledVector(fwd, 0.42).normalize();
    const bossPoleL = right.clone().multiplyScalar(0.62).addScaledVector(up, -0.70).addScaledVector(fwd, 0.36).normalize();

    // ==================== CASE 1: ACTIVE CLASH (#1..#13) ====================
    if (clash) {
      // Contact point sits 42% of the way from Hero to Boss (~0.72m from Hero, ~1.00m from Boss)
      const distHB = Math.hypot(bPos.x - hPos.x, bPos.z - hPos.z);
      const alongH = clamp(distHB * 0.43, 0.62, 0.92);
      const vib = inHitstop ? Math.sin(realT * 110.0) * 0.012 : 0;
      const clashPt = new THREE.Vector3(
        hPos.x + fwd.x * alongH + right.x * clash.latOff,
        clash.y + vib,
        hPos.z + fwd.z * alongH + right.z * clash.latOff,
      );

      // Compute Hero & Boss weapon trajectory across windup -> burst -> hitstop -> follow
      const stageHero = this.evalClashWeapon(clash, t, true, hPos, fwd, right, clashPt);
      const stageBoss = this.evalClashWeapon(clash, t, false, bPos, fwd, right, clashPt);

      // Place Hero's katana mid-blade via 2-bone IK (skip during sprint windup before tStrike so running arms stay crisp!)
      const heroIkW = hr.running && t < clash.tStrike ? smooth(clamp01((t - (clash.tStrike - 0.08)) / 0.08)) : 1.0;
      if (heroIkW > 0.02) {
        const useTwoHand = clash.heroStyle === 'parry_hi' || clash.heroStyle === 'parry_lift';
        placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, stageHero.pt, stageHero.axis, {
          elbowPoleWorld: heroPoleR,
          upHintWorld: up,
          offhandAnchor: useTwoHand ? WEAPON_ANCHORS.liubaiBladeBrace : undefined,
          offhandPoleWorld: useTwoHand ? heroPoleL : undefined,
          weight: heroIkW,
        });
      }

      // During contact & hitstop, snap Boss halberd clash point directly onto Hero's ACTUAL world mid-blade!
      const bossTgt = (t >= clash.tContact - 0.012 && t <= clash.tContact + clash.hitstop + 0.012)
        ? getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3())
        : stageBoss.pt;

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, bossTgt, stageBoss.axis, {
        elbowPoleWorld: bossPoleR,
        upHintWorld: up,
      });
      lockBossShaft(boss, bossPoleL, 0.40);

      // Fire clash sparks & cloud lightning flash ONCE at contact!
      const bit = 1 << clash.id;
      if (!instant && t >= clash.tContact && !(this.firedClashMask & bit)) {
        this.firedClashMask |= bit;
        const exactPt = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3());
        cbs?.onClashImpact?.(clash.id, exactPt);
        if (clash.id >= 9 && clash.id <= 12) {
          cbs?.onCloudFlash?.(clash.id);
        }
      }

      if (inHitstop) {
        const exactPt = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3());
        return [+exactPt.x.toFixed(3), +exactPt.y.toFixed(3), +exactPt.z.toFixed(3)];
      }
      return null;
    }

    // ==================== CASE 2: NON-CLASH SHI LEI ATTACKS (ALL TWO-HANDED!) ====================
    const scale = boss.root.scale.x || 1.0;

    if (br.action === 'sprint_slam' || br.action === 'ground_slam') {
      // Row 1 (0.00..0.48): Raises halberd high behind head while charging -> smashes flagstones right next to Hero's original spot!
      const slamPt = new THREE.Vector3(-0.92, 0.10, 2.15);
      let tgt: THREE.Vector3;
      let axis: THREE.Vector3;
      if (br.action === 'sprint_slam') {
        const u = smooth(br.actionU);
        tgt = new THREE.Vector3(bPos.x - 0.25, lerp(2.15, 2.85, u), bPos.z - 0.15);
        axis = new THREE.Vector3(-0.35, lerp(0.85, 0.94, u), 0.25).normalize();
      } else {
        // Explosive 3-frame downward chop (u: 0..0.45), holds impact in cracked stone (0.45..1.0)!
        const dropU = Math.pow(clamp01(br.actionU / 0.44), 2.4);
        const startPt = new THREE.Vector3(bPos.x - 0.25, 2.85, bPos.z - 0.15);
        tgt = startPt.lerp(slamPt, dropU);
        axis = new THREE.Vector3(-0.35, 0.94, 0.25).lerp(new THREE.Vector3(-0.55, -0.76, 0.48), dropU).normalize();
        if (!instant && br.actionU >= 0.42 && !(this.firedEventMask & 1)) {
          this.firedEventMask |= 1;
          cbs?.onGroundSlam?.(slamPt.clone());
        }
      }
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, { elbowPoleWorld: bossPoleR, upHintWorld: up });
      lockBossShaft(boss, bossPoleL, 0.38);
      return null;
    }

    if (br.action === 'low_sweep') {
      // Row 3 (1.02..1.52): Windup to Boss's right (u: 0..0.30) -> explosive low ankle sweep across Hero's jump path (0.30..0.66)!
      const u = br.actionU;
      const sweepAng = u < 0.30
        ? lerp(-0.5, -1.35, smooth(u / 0.30))
        : lerp(-1.35, 1.45, Math.pow(clamp01((u - 0.30) / 0.38), 2.1));
      const dir = fwd.clone().multiplyScalar(-Math.cos(sweepAng)).addScaledVector(right, -Math.sin(sweepAng));
      const axis = new THREE.Vector3(dir.x, -0.22, dir.z).normalize();
      const tgt = new THREE.Vector3(bPos.x + dir.x * 1.45, 0.34, bPos.z + dir.z * 1.45);
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, { elbowPoleWorld: bossPoleR, upHintWorld: up });
      lockBossShaft(boss, bossPoleL, 0.40);
      if (!instant && u >= 0.48 && !(this.firedEventMask & 2)) {
        this.firedEventMask |= 2;
        cbs?.onLowSweepCrack?.(tgt.clone());
      }
      return null;
    }

    if (br.action === 'butt_plant' || br.action === 'tremor_brace') {
      // Row 4 (1.52..2.00): Plants halberd shaft vertically into flagstones to steady himself during hall-split tremor!
      const tgt = new THREE.Vector3(bPos.x - fwd.x * 0.55 - right.x * 0.35, 1.35, bPos.z - fwd.z * 0.55 - right.z * 0.35);
      const axis = new THREE.Vector3(-fwd.x * 0.15, 0.98, -fwd.z * 0.15).normalize();
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, { elbowPoleWorld: bossPoleR, upHintWorld: fwd });
      lockBossShaft(boss, bossPoleL, 0.36);
      return null;
    }

    if (br.action === 'neck_sweep') {
      // Row 6 & Beat 1 (2.80..3.62): Clear 0.35s windup -> blazing neck-high horizontal sweep right over Hero's slide!
      const u = br.actionU;
      const sweepAng = u < 0.40
        ? lerp(-0.6, -1.55, smooth(u / 0.40))
        : lerp(-1.55, 1.55, Math.pow(clamp01((u - 0.40) / 0.30), 2.2));
      const dir = fwd.clone().multiplyScalar(-Math.cos(sweepAng)).addScaledVector(right, -Math.sin(sweepAng));
      const axis = new THREE.Vector3(dir.x, 0.04, dir.z).normalize();
      const tgt = new THREE.Vector3(bPos.x + dir.x * 1.48, 1.48, bPos.z + dir.z * 1.48);
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, { elbowPoleWorld: bossPoleR, upHintWorld: up });
      lockBossShaft(boss, bossPoleL, 0.40);
      // Fire Hero waist-slash spark as she slides underneath at t ~ 3.36 (Hit path only!)
      if (!instant && !beat1Missed && t >= 3.34 && !(this.firedEventMask & 4)) {
        this.firedEventMask |= 4;
        cbs?.onSlideSlash?.(new THREE.Vector3(bPos.x, 0.92, bPos.z));
      }
      return null;
    }

    if (br.action === 'rack_summon_slash') {
      // Row 10 (6.15..6.45): Brief sky raise (0..0.45) -> quick slashing cut at charging Hero (0.45..1.0)!
      const u = br.actionU;
      if (u < 0.42) {
        const upU = smooth(u / 0.42);
        const tgt = new THREE.Vector3(bPos.x + 0.15, lerp(1.90, 2.75, upU), bPos.z - 0.10);
        const axis = new THREE.Vector3(0.25, 0.96, -0.10).normalize();
        placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, { elbowPoleWorld: bossPoleR, upHintWorld: up });
      } else {
        const swU = Math.pow(clamp01((u - 0.42) / 0.48), 2.1);
        const ang = lerp(-1.15, 1.25, swU);
        const dir = fwd.clone().multiplyScalar(-Math.cos(ang)).addScaledVector(right, -Math.sin(ang));
        const tgt = new THREE.Vector3(bPos.x + dir.x * 1.42, 1.56, bPos.z + dir.z * 1.42);
        placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, new THREE.Vector3(dir.x, -0.05, dir.z).normalize(), { elbowPoleWorld: bossPoleR, upHintWorld: up });
      }
      lockBossShaft(boss, bossPoleL, 0.38);
      return null;
    }

    if (br.action === 'summon_pillar') {
      // Row 14 (10.56..11.20): Raises halberd overhead summoning descending lightning pillar!
      const u = smooth(clamp01(br.actionU / 0.45));
      const tgt = new THREE.Vector3(bPos.x - fwd.x * 0.25, lerp(1.95, 2.82, u), bPos.z - fwd.z * 0.25);
      const axis = new THREE.Vector3(-fwd.x * 0.22, 0.97, -fwd.z * 0.22).normalize();
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, { elbowPoleWorld: bossPoleR, upHintWorld: up });
      lockBossShaft(boss, bossPoleL, 0.36);
      return null;
    }

    // Default two-handed aggressive carry / follow-through / recoil (ensures 100% two-hand grip everywhere!)
    const bob = Math.sin(realT * 8.0) * 0.06;
    const carryFwd = br.action === 'bell_recoil' || br.action === 'bolt_pushback' ? -0.35 : -0.95;
    const carryY = br.action === 'bell_recoil' || br.action === 'bolt_pushback' ? 1.85 : 1.42 + bob;
    const tgt = new THREE.Vector3(
      bPos.x + fwd.x * carryFwd + right.x * 0.42,
      carryY + bPos.y,
      bPos.z + fwd.z * carryFwd + right.z * 0.42,
    );
    const axis = new THREE.Vector3(-fwd.x * 0.76 + right.x * 0.38, 0.32 + bob, -fwd.z * 0.76 + right.z * 0.38).normalize();
    placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, { elbowPoleWorld: bossPoleR, upHintWorld: up });
    lockBossShaft(boss, bossPoleL, 0.42);
    void scale;
    return null;
  }

  private evalClashWeapon(
    clash: FastClashDef,
    t: number,
    isHero: boolean,
    rootPos: THREE.Vector3,
    fwd: THREE.Vector3,
    right: THREE.Vector3,
    clashPt: THREE.Vector3,
  ): { pt: THREE.Vector3; axis: THREE.Vector3 } {
    const up = new THREE.Vector3(0, 1, 0);

    // Hero & Boss windup / contact / follow weapon poses in fighter-relative frame
    let windPt: THREE.Vector3;
    let windAxis: THREE.Vector3;
    let contactAxis: THREE.Vector3;
    let followPt: THREE.Vector3;
    let followAxis: THREE.Vector3;

    if (isHero) {
      const s = clash.heroStyle;
      if (s === 'slash_rl') {
        windPt = rootPos.clone().addScaledVector(fwd, 0.20).addScaledVector(right, 0.92).addScaledVector(up, 1.52);
        windAxis = right.clone().multiplyScalar(0.82).addScaledVector(up, 0.42).addScaledVector(fwd, -0.25).normalize();
        contactAxis = fwd.clone().multiplyScalar(0.45).addScaledVector(right, -0.78).addScaledVector(up, 0.42).normalize();
        followPt = clashPt.clone().addScaledVector(right, -0.45).addScaledVector(up, -0.18);
        followAxis = fwd.clone().multiplyScalar(0.35).addScaledVector(right, -0.88).addScaledVector(up, -0.20).normalize();
      } else if (s === 'slash_lr') {
        windPt = rootPos.clone().addScaledVector(fwd, 0.15).addScaledVector(right, -0.85).addScaledVector(up, 1.02);
        windAxis = right.clone().multiplyScalar(-0.84).addScaledVector(up, -0.26).addScaledVector(fwd, -0.20).normalize();
        contactAxis = fwd.clone().multiplyScalar(0.45).addScaledVector(right, 0.78).addScaledVector(up, 0.40).normalize();
        followPt = clashPt.clone().addScaledVector(right, 0.48).addScaledVector(up, 0.24);
        followAxis = fwd.clone().multiplyScalar(0.35).addScaledVector(right, 0.85).addScaledVector(up, 0.35).normalize();
      } else if (s === 'uppercut') {
        windPt = rootPos.clone().addScaledVector(fwd, 0.25).addScaledVector(right, 0.65).addScaledVector(up, 0.58);
        windAxis = fwd.clone().multiplyScalar(0.55).addScaledVector(right, 0.42).addScaledVector(up, -0.72).normalize();
        contactAxis = fwd.clone().multiplyScalar(0.42).addScaledVector(right, -0.35).addScaledVector(up, 0.82).normalize();
        followPt = clashPt.clone().addScaledVector(up, 0.36).addScaledVector(right, -0.30);
        followAxis = fwd.clone().multiplyScalar(0.25).addScaledVector(right, -0.45).addScaledVector(up, 0.85).normalize();
      } else if (s === 'parry_lift') {
        windPt = rootPos.clone().addScaledVector(fwd, 0.48).addScaledVector(right, 0.45).addScaledVector(up, 0.92);
        windAxis = right.clone().multiplyScalar(0.70).addScaledVector(up, -0.35).addScaledVector(fwd, 0.45).normalize();
        contactAxis = right.clone().multiplyScalar(-0.78).addScaledVector(up, 0.52).addScaledVector(fwd, 0.22).normalize();
        followPt = clashPt.clone().addScaledVector(up, 0.48).addScaledVector(right, -0.25);
        followAxis = right.clone().multiplyScalar(-0.62).addScaledVector(up, 0.75).addScaledVector(fwd, 0.15).normalize();
      } else if (s === 'parry_hi') {
        windPt = rootPos.clone().addScaledVector(fwd, 0.45).addScaledVector(right, 0.52).addScaledVector(up, 1.15);
        windAxis = right.clone().multiplyScalar(-0.60).addScaledVector(up, 0.45).addScaledVector(fwd, 0.50).normalize();
        contactAxis = right.clone().multiplyScalar(-0.88).addScaledVector(up, 0.18).addScaledVector(fwd, 0.38).normalize();
        followPt = clashPt.clone().addScaledVector(fwd, 0.25).addScaledVector(up, 0.18);
        followAxis = right.clone().multiplyScalar(-0.82).addScaledVector(up, 0.38).addScaledVector(fwd, 0.40).normalize();
      } else if (s === 'cross_cut') {
        windPt = rootPos.clone().addScaledVector(fwd, 0.10).addScaledVector(right, 0.88).addScaledVector(up, 1.65);
        windAxis = right.clone().multiplyScalar(0.75).addScaledVector(up, 0.58).addScaledVector(fwd, -0.22).normalize();
        contactAxis = fwd.clone().multiplyScalar(0.55).addScaledVector(right, -0.68).addScaledVector(up, -0.45).normalize();
        followPt = clashPt.clone().addScaledVector(right, -0.42).addScaledVector(up, -0.28);
        followAxis = fwd.clone().multiplyScalar(0.45).addScaledVector(right, -0.78).addScaledVector(up, -0.40).normalize();
      } else {
        // parry_mid
        windPt = rootPos.clone().addScaledVector(fwd, 0.42).addScaledVector(right, 0.56).addScaledVector(up, 1.05);
        windAxis = right.clone().multiplyScalar(0.45).addScaledVector(up, 0.72).addScaledVector(fwd, 0.42).normalize();
        contactAxis = right.clone().multiplyScalar(-0.42).addScaledVector(up, 0.82).addScaledVector(fwd, 0.34).normalize();
        followPt = clashPt.clone().addScaledVector(right, -0.26).addScaledVector(up, 0.14);
        followAxis = right.clone().multiplyScalar(-0.52).addScaledVector(up, 0.76).addScaledVector(fwd, 0.30).normalize();
      }
    } else {
      const s = clash.bossStyle;
      if (s === 'block_vert' || s === 'block_hi') {
        windPt = rootPos.clone().addScaledVector(fwd, -0.55).addScaledVector(right, s === 'block_vert' ? -0.55 : 0.55).addScaledVector(up, 1.72);
        windAxis = up.clone().multiplyScalar(0.86).addScaledVector(right, s === 'block_vert' ? -0.36 : 0.36).normalize();
        contactAxis = up.clone().multiplyScalar(0.92).addScaledVector(fwd, -0.24).addScaledVector(right, s === 'block_vert' ? 0.18 : -0.18).normalize();
        followPt = clashPt.clone().addScaledVector(fwd, 0.18).addScaledVector(up, 0.12);
        followAxis = contactAxis.clone();
      } else if (s === 'deflect_spin') {
        windPt = rootPos.clone().addScaledVector(fwd, -0.45).addScaledVector(right, -0.78).addScaledVector(up, 1.75);
        windAxis = fwd.clone().multiplyScalar(-0.45).addScaledVector(right, -0.75).addScaledVector(up, 0.45).normalize();
        contactAxis = fwd.clone().multiplyScalar(-0.55).addScaledVector(right, 0.65).addScaledVector(up, -0.48).normalize();
        followPt = rootPos.clone().addScaledVector(fwd, -0.35).addScaledVector(right, 0.95).addScaledVector(up, 1.48);
        followAxis = right.clone().multiplyScalar(0.90).addScaledVector(fwd, -0.25).addScaledVector(up, 0.12).normalize();
      } else if (s === 'thrust') {
        // Pull halberd back behind right flank, then spear straight forward to clashPt!
        windPt = rootPos.clone().addScaledVector(fwd, 0.25).addScaledVector(right, -0.52).addScaledVector(up, 1.32);
        windAxis = fwd.clone().multiplyScalar(-0.92).addScaledVector(right, 0.24).addScaledVector(up, 0.06).normalize();
        contactAxis = fwd.clone().multiplyScalar(-0.94).addScaledVector(right, 0.18).addScaledVector(up, 0.04).normalize();
        followPt = clashPt.clone().addScaledVector(fwd, 0.22).addScaledVector(up, 0.28);
        followAxis = fwd.clone().multiplyScalar(-0.82).addScaledVector(up, 0.52).normalize();
      } else if (s === 'cleave_down') {
        windPt = rootPos.clone().addScaledVector(fwd, 0.12).addScaledVector(right, -0.25).addScaledVector(up, 2.75);
        windAxis = fwd.clone().multiplyScalar(0.32).addScaledVector(up, 0.92).addScaledVector(right, -0.15).normalize();
        contactAxis = fwd.clone().multiplyScalar(-0.80).addScaledVector(up, -0.42).addScaledVector(right, 0.25).normalize();
        followPt = clashPt.clone().addScaledVector(fwd, 0.18).addScaledVector(up, 0.12);
        followAxis = fwd.clone().multiplyScalar(-0.84).addScaledVector(up, -0.28).addScaledVector(right, 0.25).normalize();
      } else if (s === 'hook_rev') {
        windPt = rootPos.clone().addScaledVector(fwd, -0.25).addScaledVector(right, 0.95).addScaledVector(up, 1.15);
        windAxis = right.clone().multiplyScalar(0.84).addScaledVector(fwd, -0.35).addScaledVector(up, -0.24).normalize();
        contactAxis = fwd.clone().multiplyScalar(-0.68).addScaledVector(right, -0.62).addScaledVector(up, 0.28).normalize();
        followPt = clashPt.clone().addScaledVector(right, -0.35).addScaledVector(up, 0.18);
        followAxis = fwd.clone().multiplyScalar(-0.55).addScaledVector(right, -0.78).addScaledVector(up, 0.22).normalize();
      } else {
        // diag_cut
        windPt = rootPos.clone().addScaledVector(fwd, 0.05).addScaledVector(right, -0.85).addScaledVector(up, 2.15);
        windAxis = right.clone().multiplyScalar(-0.68).addScaledVector(up, 0.68).addScaledVector(fwd, -0.22).normalize();
        contactAxis = fwd.clone().multiplyScalar(-0.76).addScaledVector(right, 0.45).addScaledVector(up, -0.38).normalize();
        followPt = clashPt.clone().addScaledVector(right, 0.36).addScaledVector(up, -0.18);
        followAxis = fwd.clone().multiplyScalar(-0.62).addScaledVector(right, 0.65).addScaledVector(up, -0.35).normalize();
      }
    }

    if (t < clash.tStrike) {
      // Windup (ease-out coil so silhouette holds clearly before burst!)
      const u = clamp01((t - clash.tWindup) / Math.max(0.02, clash.tStrike - clash.tWindup));
      const w = 1 - Math.pow(1 - u, 2.0);
      const startPt = rootPos.clone().addScaledVector(fwd, isHero ? 0.55 : -0.65).addScaledVector(up, 1.32);
      return {
        pt: startPt.lerp(windPt, w),
        axis: windAxis,
      };
    }
    if (t < clash.tContact) {
      // Explosive 2-4 frame strike burst (pow 2.5 -> high peak/mean tip speed ratio >= 6x!)
      const u = clamp01((t - clash.tStrike) / Math.max(0.02, clash.tContact - clash.tStrike));
      const b = Math.pow(u, 2.5);
      return {
        pt: windPt.clone().lerp(clashPt, b),
        axis: windAxis.clone().lerp(contactAxis, b).normalize(),
      };
    }
    if (t <= clash.tContact + clash.hitstop) {
      // 2-3 frame contact freeze!
      return { pt: clashPt.clone(), axis: contactAxis };
    }
    // Crisp recoil / follow-through
    const u = smooth(clamp01((t - (clash.tContact + clash.hitstop)) / Math.max(0.03, clash.tFollow - (clash.tContact + clash.hitstop))));
    return {
      pt: clashPt.clone().lerp(followPt, u),
      axis: contactAxis.clone().lerp(followAxis, u).normalize(),
    };
  }
}
