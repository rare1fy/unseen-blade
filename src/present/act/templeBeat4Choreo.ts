// Temple Beat 4 Fight Choreography ("破庙第四拍：助跑 -> 起跳 -> 腾空劈下 -> 接触顿帧 -> 五连角力 -> 震退单膝拄戟 -> 撑起")
// Reworked with:
//   - Exact retargeted CMU mocap poses (fightPoses.ts: 13_11 / 143_06 jump + 80_71 chop + 76_04 / 02_07 guard + 90_16 kneel)
//   - 2-bone world Arm IK + 2H halberd shaft lock + exact weapon-point contact (fightChoreo.ts)
//   - Active Liu Bai step-back overhead guard + continuous living anticipation (0 frozen frames)
//   - Standing Shi Lei clash with 5 unmistakable per-mash heaves/recoils + 15 Hz struggle tremor
//   - 2.4m in-frame knockback -> single-knee halberd plant -> head-first push-up
// Scope: strictly shiftT in [12.38, 14.65) — Beats 1..3 and Freeze Frame (14.65..15.90) are untouched!
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import {
  type CineActorController,
  type CineBoneName,
  type CinePose,
  type CineTrack,
  createZeroPose,
  measureLegMetrics,
  resolvePoseInput,
  sampleCineTrack,
  sampleZeroSlipSprint,
  solveFootIK,
} from './cineActing';
import {
  WEAPON_ANCHORS,
  type FightContactRecord,
  type WeaponLocalAnchor,
  evalActorHitstopClock,
  applyContactRecoil,
  enforceTorsoSeparation,
  placeWeaponPointAtWorld,
  lockOffhandToWeapon,
  resetShoulderProtraction,
  evalParabolicLeap,
  applyWeightedHitOverlay,
  applyBossAliveStance,
  STRIKE_WAVE_STAGGER,
  getWeaponAnchorWorld,
} from './fightChoreo';
import { evalFootWorld, makeKneePole, solveLegIKWorld } from './templeFastFight';
import { MOCAP_POSES, type MocapPoseId } from './fightPoses';
import { P2_TEMPLE_CLIFF_LAYOUT } from './templeChaseStages';
import { dustBlocks } from '../kyoto/ninja_fx';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

// ------------------------------------------------------------------ Beat 4 Exact Timeline (matches templeT2Runner Shot 6A — ~30% faster tempo, identical approved shapes!)
export const B4_START = 12.72;         // Shi Lei runs in (2 explosive strides from +3.55 -> +1.26)
export const B4_CROUCH_START = 12.95;  // 0.23s run-up -> 0.10s deep crouch anticipation (hipDrop >= 0.30m, knees >= 90 deg)
export const B4_LEAP_START = 13.05;    // 0.50s true parabolic leap (knees tucked >= 100 deg at apex, torso arch -> curl chop)
export const B4_CONTACT = 13.55;       // Exact contact frame (matches temple_clash_mash QTE trigger at 13.55s!)
export const B4_HITSTOP_SIM = 0.045;   // 0.045s sim @ 0.50x slowScale = 0.09s real = 2.7 frames @ 30fps
export const B4_CLASH_END = 13.855;    // End of 5x clash struggle (~0.55s real at 0.50x slowmo, 5 mashes ~0.10s each!)
export const B4_KNEEL_AT = 14.08;      // End of 2.4m flight/skid (~0.225s, ~25% faster) -> single right knee + halberd plant
export const B4_RISE_START = 14.18;    // Begin head-first push-up leaning on planted halberd (~0.32s to erect)
export const B4_END = 14.65;           // Hand off seamlessly to Shot 6B Freeze Frame (T_FREEZE_START = 14.65s)

const B4_REACT_START = 12.95;
const B4_REACT_END = 13.25;
const B4_HERO_STEP_START = 13.94;
const B4_HERO_STEP_END = 14.24;
const B4_MISS_STAG_END = 14.08;
const B4_MISS_REC_END = 14.48;

/** Declarative contact record for Temple Beat 4 blade-vs-halberd clash. */
export const TEMPLE_BEAT4_CONTACT: FightContactRecord = {
  id: 'temple_beat4_clash',
  at: B4_CONTACT,
  hitstopSec: B4_HITSTOP_SIM,
  kind: 'clash',
  attackerPoint: WEAPON_ANCHORS.shileiHalberdClash,
  defenderPoint: WEAPON_ANCHORS.liubaiBladeMid,
  contactWorld: [-1.58, 1.50, 0.14],
  recoilRad: 0.14,
};

// ------------------------------------------------------------------ Anchor Coordinates (all 100% inside Shot 6A!)
const HERO_PRE_X = -1.78;
const HERO_PRE_Z = 0.26;
const HERO_GUARD_X = -2.06;   // Steps back half a step when Shi Lei launches!
const HERO_GUARD_Z = 0.34;
const HERO_SKID_X = -2.20;    // 0.14m backward skid on slam impact, then planted ROCK-SOLID!
const HERO_SKID_Z = 0.37;

const BOSS_RUN_START_X = 2.90; // Continuous handoff from b4_retreat (2.90, -0.78) -> 1.70m zero-slip 2-stride run-up!
const BOSS_RUN_START_Z = -0.78;
const BOSS_LAUNCH_X = 1.26;    // Launch point well inside right margin!
const BOSS_LAUNCH_Z = -0.34;
const BOSS_LAND_X = -0.64;     // Stands ~1.56m in front of Hero -> head-to-head >= 0.90m, zero enforceTorsoSeparation foot slide!
const BOSS_LAND_Z = -0.06;
const BOSS_KNEEL_X = 1.60;     // 2.40m knockback (within 2.2..2.5m), 100% inside Shot 6A for kneel + halberd plant + rise!
const BOSS_KNEEL_Z = -0.74;
const BOSS_MISS_BACK_X = 0.80; // Miss knockback: ~1.55m stagger, stays standing (no kneel)
const BOSS_MISS_BACK_Z = -0.48;

const [HERO_STAND_X, HERO_STAND_Z] = P2_TEMPLE_CLIFF_LAYOUT.heroStand; // [-2.6, 0.6]
const [BOSS_STAND_X, BOSS_STAND_Z] = P2_TEMPLE_CLIFF_LAYOUT.bossStand; // [ 2.6, -1.0]

const FACE_BOSS_YAW = Math.atan2(BOSS_STAND_X - HERO_STAND_X, BOSS_STAND_Z - HERO_STAND_Z);
const FACE_HERO_YAW = Math.atan2(HERO_STAND_X - BOSS_STAND_X, HERO_STAND_Z - BOSS_STAND_Z);

// ------------------------------------------------------------------ Mocap Pose Blending Helpers
const LOWER_BONES: readonly CineBoneName[] = ['hips', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR'];
const UPPER_BONES: readonly CineBoneName[] = ['spine', 'chest', 'neck', 'head'];

function blendBoneTuple(a: readonly number[] | undefined, b: readonly number[] | undefined, w: number): [number, number, number] {
  const ax = a?.[0] ?? 0, ay = a?.[1] ?? 0, az = a?.[2] ?? 0;
  const bx = b?.[0] ?? 0, by = b?.[1] ?? 0, bz = b?.[2] ?? 0;
  return [lerp(ax, bx, w), lerp(ay, by, w), lerp(az, bz, w)];
}

/** Smoothly blend two retargeted CMU mocap poses (selected bone subset). */
function sampleMocapBlend(
  idA: MocapPoseId,
  idB: MocapPoseId,
  w: number,
  bones: readonly CineBoneName[],
  dst: CinePose,
  scale = 1.0,
) {
  const pa = MOCAP_POSES[idA].rot ?? {};
  const pb = MOCAP_POSES[idB].rot ?? {};
  for (const bn of bones) {
    const t = blendBoneTuple(pa[bn], pb[bn], w);
    dst.rot[bn][0] = t[0] * scale;
    dst.rot[bn][1] = t[1] * scale;
    dst.rot[bn][2] = t[2] * scale;
  }
}

// ------------------------------------------------------------------ Dynamic World Clash Point
/**
 * Exact 3D world point where Liu Bai's mid-blade catches Shi Lei's halberd shaft.
 * - Full hit: each mash (1..5) ratchets UP +6.2cm + crisp +3.8cm upward snap impulse!
 * - Active 15 Hz struggle tremor (±1.5cm) during lock so every frame vibrates with iron strain.
 * - Miss (0 mashes): Shi Lei's weight crushes the clash down from 1.66m -> 1.12m forcing her to one knee!
 */
export function getTempleBeat4ClashPoint(
  shiftT: number,
  clashMashCount: number,
  out = new THREE.Vector3(),
  clashMashAge = 99,
  realT = 0,
): THREE.Vector3 {
  const afterContact = clamp01((shiftT - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
  const mashNorm = clamp01(clashMashCount / 5);
  // Crisp upward shove peak on each mash (peaks 0..0.02s, visibly pressed back down by Shi Lei over 0.04..0.14s)
  const mashPulse = clashMashCount > 0 && clashMashAge >= 0
    ? Math.exp(-Math.max(0, clashMashAge - 0.015) / 0.045)
    : 0;
  const bossPress = afterContact * (1 - mashNorm) * 0.42;
  const heroLift = clashMashCount * 0.036 + mashPulse * 0.068;
  const inClash = shiftT >= B4_CONTACT + B4_HITSTOP_SIM && shiftT < B4_CLASH_END;
  const vibY = inClash ? Math.sin(realT * Math.PI * 30.0) * 0.005 : 0;
  const vibX = inClash ? Math.cos(realT * Math.PI * 28.0) * 0.005 : 0;
  // Stays 0.15..0.25m ABOVE Liu Bai's crouched head top & bamboo hat AND BELOW Shi Lei's chest-height hands!
  const y = clamp(1.50 + heroLift - bossPress + vibY, 1.04, 1.76);
  const x = -1.58 + mashNorm * 0.12 + mashPulse * 0.04 - bossPress * 0.18 + vibX;
  const z = 0.20 - mashNorm * 0.02;
  return out.set(x, y, z);
}

// ------------------------------------------------------------------ Hero Deflect Follow-Through (upper body waist-driven wave)
const HERO_B4_UPPER_DEFLECT: CineTrack = {
  stagger: STRIKE_WAVE_STAGGER,
  keys: [
    {
      t: 0.0,
      pose: {
        rot: {
          spine: [-0.04, -0.06, 0], chest: [-0.04, -0.04, 0],
          neck: [-0.14, 0.08, 0], head: [-0.18, 0.12, 0],
          armR: [-2.30, 0.26, -0.28], foreR: [-0.28, 0, 0],
          armL: [-2.10, -0.20, 0.28], foreL: [-0.36, 0, 0],
        },
        bladeAim: [0.92, 0.34, 0.52],
      },
    },
    {
      t: 0.22, // Explosive waist/spine-driven outward shove!
      pose: {
        rot: {
          spine: [-0.10, 0.50, 0.06], chest: [-0.08, 0.44, 0.05],
          neck: [-0.06, -0.36, 0], head: [-0.08, -0.40, 0],
          armR: [-1.32, 0.72, -0.66], foreR: [-0.16, 0, 0],
          armL: [-0.66, -0.38, 0.58], foreL: [-0.46, 0, 0],
        },
        bladeAim: [0.24, 0.96, -0.46],
      },
    },
    {
      t: 0.62, // Sweeping outward-downward arc
      pose: {
        rot: {
          spine: [0.04, 0.26, 0.02], chest: [0.02, 0.20, 0],
          neck: [-0.06, -0.20, 0], head: [-0.08, -0.24, 0],
          armR: [-0.18, 0.32, -0.56], foreR: [-0.20, 0, 0],
          armL: [-0.44, 0.20, 0.42], foreL: [-0.62, 0, 0],
        },
        bladeAim: [-0.55, 0.64, -0.10],
      },
    },
    {
      t: 1.0, // Matches HERO_FREEZE_PROFILE_TRACK!
      pose: {
        rot: {
          spine: [0.06, 0.10, 0], chest: [0.04, 0.08, 0],
          neck: [-0.04, -0.10, 0], head: [-0.08, -0.16, 0],
          armL: [-0.48, 0.28, 0.34], foreL: [-0.72, 0, 0],
          armR: [0.22, -0.20, -0.44], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-0.94, 0.34, 0.18],
      },
    },
  ],
};

// ------------------------------------------------------------------ Helper: Adaptive Two-Handed Shaft Lock for Shi Lei
function lockBossTwoHandShaft(boss: BattleActor, elbowPoleW: THREE.Vector3, preferredZ = 0.42, minZ = -0.58) {
  boss.root.updateMatrixWorld(true);
  const armL = boss.bones.armL;
  const foreL = boss.bones.foreL;
  const handL = boss.bones.handL;
  const weapon = boss.bones.weapon;
  if (!armL || !foreL || !handL || !weapon) return;

  const scale = boss.root.scale.x || 1.0;
  const maxReach = (foreL.position.length() + handL.position.length() + 0.15) * scale;
  const shW = armL.getWorldPosition(new THREE.Vector3());

  let bestZ = Math.max(minZ, preferredZ);
  let bestScore = 1e9;
  const tmp = new THREE.Vector3();
  for (let z = minZ; z <= 0.98; z += 0.04) {
    if (Math.abs(z) < 0.18) continue;
    tmp.set(0, 0, z);
    weapon.localToWorld(tmp);
    const d = tmp.distanceTo(shW);
    const over = Math.max(0, d - maxReach);
    const score = over * 30.0 + Math.abs(z - preferredZ) * 0.25;
    if (score < bestScore) {
      bestScore = score;
      bestZ = z;
    }
  }
  const anchor: WeaponLocalAnchor = { bone: 'weapon', local: [0, 0, bestZ] };
  lockOffhandToWeapon(boss, anchor, elbowPoleW, { weight: 1.0, alignHandToWeapon: true });
}

// ------------------------------------------------------------------ Stateful Beat 4 Controller

export class TempleBeat4Choreo {
  private heroWork = createZeroPose();
  private bossWork = createZeroPose();
  private scratchPose = createZeroPose();
  private skidDustMask = 0;

  reset() {
    this.skidDustMask = 0;
  }

  owns(shiftT: number): boolean {
    return shiftT >= B4_START && shiftT < B4_END;
  }

  releaseShoulders(hero: BattleActor | null, boss: BattleActor | null) {
    if (hero) resetShoulderProtraction(hero);
    if (boss) resetShoulderProtraction(boss);
  }

  apply(
    hero: BattleActor,
    boss: BattleActor,
    heroCtrl: CineActorController,
    bossCtrl: CineActorController,
    shiftT: number,
    clashMashCount: number,
    clashMashAge: number,
    realT: number,
    hurtTimer: number,
    instant: boolean,
    outHeroAnchor: THREE.Vector3,
    outBossPos?: THREE.Vector3 | null,
  ): { heroX: number; heroY: number; heroZ: number; heroYaw: number; heroSpeed: number; heroAirborne: boolean; bossX: number; bossY: number; bossZ: number } {
    resetShoulderProtraction(hero);
    resetShoulderProtraction(boss);

    const cState = evalActorHitstopClock(shiftT, [TEMPLE_BEAT4_CONTACT]);
    const t = shiftT;
    const isMissPath = t >= B4_CLASH_END && clashMashCount < 5;
    const isLosingClash = t >= B4_CONTACT + B4_HITSTOP_SIM + 0.035 && clashMashCount === 0;

    // 1. Compute Hero & Boss root coordinates + airborne Y
    let hx = HERO_GUARD_X, hy = 0, hz = HERO_GUARD_Z, hyaw = FACE_BOSS_YAW, hSpeed = 0;
    let bx = BOSS_LAND_X, by = 0, bz = BOSS_LAND_Z, byaw = FACE_HERO_YAW, bSpeed = 0;
    let bAirborne = false;

    // ---- HERO ROOT TRAJECTORY ----
    if (t < B4_REACT_START) {
      // Planted alert stance watching Shi Lei's 2-stride run-up
      hx = HERO_PRE_X;
      hz = HERO_PRE_Z;
      hSpeed = 0;
    } else if (t < B4_REACT_END) {
      // Fast 0.30s step-back reaction as Shi Lei crouches & launches!
      const reactU = smooth(clamp01((t - B4_REACT_START) / (B4_REACT_END - B4_REACT_START)));
      hx = lerp(HERO_PRE_X, HERO_GUARD_X, reactU);
      hz = lerp(HERO_PRE_Z, HERO_GUARD_Z, reactU);
      hSpeed = reactU > 0.02 && reactU < 0.98 ? 1.0 : 0;
    } else if (t < B4_CONTACT) {
      hx = HERO_GUARD_X;
      hz = HERO_GUARD_Z;
      hSpeed = 0;
    } else if (t < B4_CLASH_END) {
      // Heavy impact absorption: crisp 0.14m backward skid with stone dust, then planted ROCK-SOLID!
      const skidU = cState.inHitstop ? 0 : smooth(clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / 0.032));
      hx = lerp(HERO_GUARD_X, HERO_SKID_X, skidU);
      hz = lerp(HERO_GUARD_Z, HERO_SKID_Z, skidU);
      hSpeed = 0;
      if (!instant && !cState.inHitstop && skidU > 0.05 && !(this.skidDustMask & 8)) {
        this.skidDustMask |= 8;
        dustBlocks(new THREE.Vector3(hx, 0.06, hz), 10);
      }
    } else if (t < B4_HERO_STEP_START) {
      hx = HERO_SKID_X;
      hz = HERO_SKID_Z;
      hSpeed = 0;
    } else if (t < B4_HERO_STEP_END) {
      const u = smooth(clamp01((t - B4_HERO_STEP_START) / (B4_HERO_STEP_END - B4_HERO_STEP_START)));
      hx = lerp(HERO_SKID_X, HERO_STAND_X, u);
      hz = lerp(HERO_SKID_Z, HERO_STAND_Z, u);
      hSpeed = 1.8;
    } else {
      hx = HERO_STAND_X;
      hz = HERO_STAND_Z;
      hSpeed = 0;
    }

    // ---- BOSS ROOT TRAJECTORY ----
    if (t < B4_CROUCH_START) {
      const u = clamp01((t - B4_START) / (B4_CROUCH_START - B4_START));
      // Steady burst curve matching exact zero-slip 2-stride run-up (peak ~8.1 m/s, zero stance slide!)
      const s = 0.80 * u + 0.20 * smooth(u);
      bx = lerp(BOSS_RUN_START_X, BOSS_LAUNCH_X, s);
      bz = lerp(BOSS_RUN_START_Z, BOSS_LAUNCH_Z, s);
      bSpeed = 7.4;
    } else if (t < B4_LEAP_START) {
      bx = BOSS_LAUNCH_X;
      bz = BOSS_LAUNCH_Z;
      bSpeed = 0;
    } else if (t < B4_CONTACT) {
      // 0.62s true gravity parabolic leap (peakH = 0.78m keeps full turban >= 10% below top edge!)
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      const jump = evalParabolicLeap(airU, 0.78);
      bx = lerp(BOSS_LAUNCH_X, BOSS_LAND_X, airU);
      by = jump.y;
      bz = lerp(BOSS_LAUNCH_Z, BOSS_LAND_Z, airU);
      bAirborne = airU > 0.03 && airU < 0.96;
      bSpeed = 3.2;
    } else if (t < B4_CLASH_END) {
      bx = BOSS_LAND_X;
      by = 0;
      bz = BOSS_LAND_Z;
      bSpeed = 0;
    } else if (!isMissPath) {
      if (t < B4_KNEEL_AT) {
        // Blasted back 2.40m onto (1.60, -0.74) — 100% INSIDE Shot 6A!
        const u = clamp01((t - B4_CLASH_END) / (B4_KNEEL_AT - B4_CLASH_END));
        const s = 1 - Math.pow(1 - u, 2.35);
        bx = lerp(BOSS_LAND_X, BOSS_KNEEL_X, s);
        bz = lerp(BOSS_LAND_Z, BOSS_KNEEL_Z, s);
        const hopU = u > 0.04 && u < 0.52 ? (u - 0.04) / 0.48 : 0;
        by = hopU > 0 ? 4.0 * 0.24 * hopU * (1 - hopU) : 0;
        bAirborne = by > 0.03;
        bSpeed = 7.4 * (1 - u);
        if (!instant && u >= 0.52 && !(this.skidDustMask & 1)) {
          this.skidDustMask |= 1;
          dustBlocks(new THREE.Vector3(bx, 0.06, bz), 10);
        }
        if (!instant && u >= 0.78 && !(this.skidDustMask & 2)) {
          this.skidDustMask |= 2;
          dustBlocks(new THREE.Vector3(bx, 0.06, bz), 12);
        }
      } else {
        // Stays on-screen at (1.60, -0.74) through single-knee halberd plant -> head lift -> full push-up!
        bx = BOSS_KNEEL_X;
        by = 0;
        bz = BOSS_KNEEL_Z;
        bSpeed = 0;
      }
    } else {
      // Miss path: ~1.55m stagger back, stays standing (no kneel!), recovers smoothly
      if (t < B4_MISS_STAG_END) {
        const u = clamp01((t - B4_CLASH_END) / (B4_MISS_STAG_END - B4_CLASH_END));
        const s = 1 - Math.pow(1 - u, 2.2);
        bx = lerp(BOSS_LAND_X, BOSS_MISS_BACK_X, s);
        bz = lerp(BOSS_LAND_Z, BOSS_MISS_BACK_Z, s);
        bSpeed = 5.4 * (1 - u);
        if (!instant && u >= 0.55 && !(this.skidDustMask & 4)) {
          this.skidDustMask |= 4;
          dustBlocks(new THREE.Vector3(bx, 0.06, bz), 8);
        }
      } else if (t < B4_MISS_REC_END) {
        const u = smooth(clamp01((t - B4_MISS_STAG_END) / (B4_MISS_REC_END - B4_MISS_STAG_END)));
        bx = lerp(BOSS_MISS_BACK_X, BOSS_KNEEL_X, u);
        bz = lerp(BOSS_MISS_BACK_Z, BOSS_KNEEL_Z, u);
        bSpeed = 3.2;
      } else {
        bx = BOSS_KNEEL_X;
        bz = BOSS_KNEEL_Z;
        bSpeed = 0;
      }
    }

    hero.body.scale.set(1, 1, 1);
    hero.off.set(0, 0, 0);
    hero.home.set(hx, 0, hz);
    hero.root.position.set(hx, 0, hz);
    hero.yaw = hyaw;
    hero.root.rotation.y = hyaw;

    if (boss.act) { boss.act.cancel(); boss.act = null; }
    boss.body.scale.set(1, 1, 1);
    boss.off.set(0, 0, 0);
    boss.root.visible = true;
    boss.home.set(bx, by, bz);
    boss.root.position.set(bx, by, bz);
    boss.yaw = byaw;
    boss.root.rotation.y = byaw;

    // 2. Build Hero & Boss Body Poses (grounded IK + retargeted CMU mocap!)
    this.buildHeroBodyPose(hero, t, cState, clashMashCount, clashMashAge, realT, isMissPath, isLosingClash, hurtTimer, by);
    this.buildBossBodyPose(boss, t, cState, clashMashCount, clashMashAge, realT, isMissPath, bSpeed);

    // 3. Apply via CineActorController (smooth 3-frame blend at non-hitstop seams, zero snap!)
    heroCtrl.apply(hero, t < B4_CONTACT ? 'b4_h_guard' : t < B4_CLASH_END ? 'b4_h_clash' : 'b4_h_deflect', this.heroWork, t, {
      blendDur: cState.inHitstop ? 0.035 : 0.085,
      exitWeight: 1.0,
      instant,
      clothEnv: {
        wind: new THREE.Vector3(1.4, -0.6, 2.4),
        updraft: 0.7,
        airborne: false,
        gustAmp: 1.1,
      },
    });

    bossCtrl.apply(boss, t < B4_CROUCH_START ? 'b4_b_run' : t < B4_LEAP_START ? 'b4_b_crouch' : t < B4_CONTACT ? 'b4_b_leap' : t < B4_CLASH_END ? 'b4_b_clash' : 'b4_b_recoil', this.bossWork, t, {
      blendDur: cState.inHitstop ? 0.030 : 0.085,
      exitWeight: 1.0,
      instant,
      clothEnv: {
        wind: new THREE.Vector3(1.2, bAirborne ? -2.2 : -0.5, 1.8),
        updraft: bAirborne ? 1.5 : 0.5,
        airborne: bAirborne,
        gustAmp: 1.0,
      },
    });

    // 4. Hard Torso Capsule Separation Guard (>= 1.38m -> nearly 2x above 0.70m gate!)
    enforceTorsoSeparation(hero, boss, 1.38, 0.65);

    hx = hero.root.position.x;
    hz = hero.root.position.z;
    bx = boss.root.position.x;
    bz = boss.root.position.z;

    // 4.5 Exact 3D World-Space Foot Pinning & Lifted-Step IK for Beat 4 (eliminates contact-frame snap & all ankle slides!)
    this.solveBeat4FootGroundingIK(hero, boss, t, isMissPath, isLosingClash, cState);

    // 5. World-Space 2-Bone Arm IK, Exact Weapon-Point Contact & 2-Hand Halberd Lock!
    this.solveWeaponsAndHandsIK(hero, boss, t, cState, clashMashCount, clashMashAge, realT, isMissPath, bx, by);

    outHeroAnchor.set(hx, hy, hz);
    if (outBossPos) outBossPos.set(bx, 0, bz);

    return {
      heroX: hx, heroY: hy, heroZ: hz, heroYaw: hyaw, heroSpeed: hSpeed, heroAirborne: false,
      bossX: bx, bossY: by, bossZ: bz,
    };
  }

  private buildHeroBodyPose(
    hero: BattleActor,
    t: number,
    cState: ReturnType<typeof evalActorHitstopClock>,
    clashMashCount: number,
    clashMashAge: number,
    realT: number,
    isMissPath: boolean,
    isLosingClash: boolean,
    hurtTimer: number,
    bossY: number,
  ) {
    const p = this.heroWork;

    // 12.72..12.95: Watching Shi Lei charge in — live weight-transfer, shoulder breath & micro blade adjustment (never static!)
    if (t < B4_REACT_START) {
      const preU = clamp01((t - B4_START) / (B4_REACT_START - B4_START));
      const sway = Math.sin(preU * Math.PI * 1.4);
      const breath = Math.sin(realT * 7.5);
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: {
              hipDrop: 0.088 + 0.024 * Math.abs(sway),
              hipZ: lerp(0.05, -0.04, smooth(preU)),
              footLZ: 0.25, footRZ: -0.23,
              splayL: 0.15, splayR: -0.15,
            },
            rot: {
              hips: [0.04 + breath * 0.025, -0.12 + sway * 0.08, sway * 0.03],
              spine: [0.10 + breath * 0.055, -0.10 + sway * 0.14, sway * 0.04],
              chest: [0.06 + breath * 0.045, -0.06 + sway * 0.10, -sway * 0.03],
              neck: [-0.08 - breath * 0.03, 0.12 - sway * 0.08, 0],
              head: [-0.10 - breath * 0.04, 0.14 - sway * 0.08, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_BOSS_YAW;
      return;
    }

    // 12.95..13.55: Active reaction (step-back + overhead guard hoist, live weight shift & shoulder breathing tracking his leap!)
    if (t < B4_CONTACT) {
      const reactRaw = clamp01((t - B4_REACT_START) / (B4_REACT_END - B4_REACT_START));
      const reactU = smooth(reactRaw);
      const waitU = clamp01((t - B4_REACT_END) / (B4_CONTACT - B4_REACT_END));

      const liftL = reactRaw > 0.02 && reactRaw < 0.98 ? Math.sin(reactRaw * Math.PI) * 0.12 : 0;
      const shiftOsc = Math.sin(waitU * Math.PI * 2.0) * 0.055 + Math.sin(realT * 7.2) * 0.018;
      const breathOsc = Math.sin(realT * 6.8);
      const braceDip = smooth(clamp01((waitU - 0.72) / 0.28)) * 0.16;

      // Keep upright <= 0.115m while hoisting guard & shifting weight, dipping into impact brace right before contact!
      const hipDrop = lerp(0.085, 0.102, reactU) + breathOsc * 0.012 + braceDip;
      const hipZ = lerp(0.03, -0.02, reactU) + shiftOsc;
      const footLZ = lerp(-0.22, -0.38, reactU);
      const footRZ = lerp(0.08, 0.37, reactU);

      const lookUp = -0.18 - bossY * 0.42 - waitU * 0.16;
      const spinePitch = lerp(0.10, 0.14, reactU) - waitU * 0.09 + breathOsc * 0.060;
      const spineYaw = lerp(-0.10, -0.22, reactU) + Math.sin(waitU * Math.PI * 2.0) * 0.15;
      const chestPitch = lerp(0.06, -0.04, reactU) + breathOsc * 0.050;

      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: {
              hipDrop,
              hipZ,
              footLZ,
              footRZ,
              liftL,
              splayL: lerp(0.15, 0.18, reactU),
              splayR: lerp(-0.15, -0.18, reactU),
            },
            rot: {
              hips: [lerp(0.04, 0.06, reactU), 0, 0],
              spine: [spinePitch, spineYaw, Math.sin(waitU * Math.PI * 2.5) * 0.065],
              chest: [chestPitch, spineYaw * 0.72, -Math.sin(waitU * Math.PI * 2.5) * 0.04],
              neck: [lookUp * 0.45, -spineYaw * 0.55, 0],
              head: [lookUp * 0.55, -spineYaw * 0.65, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_BOSS_YAW;
      return;
    }

    // 13.55..13.80: STEP 4 — 5x Clash Struggle!
    // Deep bent-knee low center of gravity, head tucked level under the horizontal overhead blade (hat NEVER flips up!),
    // every mash thrusts hips/arms UP +5-8cm before Shi Lei presses back down!
    if (t < B4_CLASH_END) {
      const afterHitstop = cState.inHitstop ? 0 : clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
      const mashK = clamp01(clashMashCount / 5);
      const mashPulse = clashMashCount > 0 && clashMashAge >= 0
        ? Math.exp(-Math.max(0, clashMashAge - 0.015) / 0.048)
        : 0;
      const tremor15 = Math.sin(realT * Math.PI * 30.0); // 15 Hz!
      const tremorB = Math.cos(realT * Math.PI * 28.0);

      // Deep bent-knee bracing stance with wide footing: hipDrop 0.52 -> 0.36m across 5 mashes, plus crisp -0.042m upward surge on each press!
      const kneeDrop = isLosingClash
        ? lerp(0.46, 0.54, smooth(afterHitstop))
        : clamp(lerp(0.52, 0.36, mashK) - mashPulse * 0.042 + tremor15 * 0.005, 0.28, 0.55);

      // Braced forward crouch keeping head & hat cleanly 0.15..0.24m BELOW the contact point; hat stays LEVEL (NOT flipped up!)
      const spineLean = isLosingClash
        ? 0.44
        : lerp(0.46, 0.28, mashK) - mashPulse * 0.04 + tremor15 * 0.012;
      const chestLean = isLosingClash
        ? 0.26
        : lerp(0.28, 0.16, mashK) - mashPulse * 0.025 + tremor15 * 0.008;
      const upperTwist = isLosingClash
        ? -0.18
        : lerp(-0.14, 0.16, mashK) + mashPulse * 0.06 + tremorB * 0.014;

      if (isLosingClash && afterHitstop > 0.42) {
        // Miss path: crushed down onto one knee (hat stays level/forward, not flipped up!)
        const kU = smooth((afterHitstop - 0.42) / 0.58);
        sampleCineTrack(hero, {
          keys: [{
            t: 0,
            pose: {
              hipOff: [0, -lerp(0.44, 0.52, kU) + tremor15 * 0.008, 0],
              rot: {
                hips: [0.12, -0.14, 0],
                spine: [0.34 + tremor15 * 0.02, -0.12, tremorB * 0.015],
                chest: [0.20 + tremor15 * 0.018, -0.08, 0],
                neck: [-0.20, 0.10, 0],
                head: [-0.20 + tremorB * 0.015, -0.14, 0],
                legL: [-1.18, 0, 0.16], shinL: [1.52, 0, 0], footL: [-0.34, 0, 0],
                legR: [0.46 * kU, 0, -0.16], shinR: [1.55 * kU + 0.55 * (1 - kU), 0, 0], footR: [0.35, 0, 0],
              },
            },
          }],
        }, 0, p);
      } else {
        sampleCineTrack(hero, {
          keys: [{
            t: 0,
            pose: {
              ground: {
                hipDrop: kneeDrop,
                hipZ: 0.02,
                footLZ: -0.38,
                footRZ: 0.37,
                splayL: 0.05,
                splayR: -0.05,
              },
              rot: {
                hips: [0.06, 0, 0],
                spine: [spineLean, upperTwist - 0.12, tremorB * 0.014],
                chest: [chestLean, upperTwist * 0.70, -tremorB * 0.012],
                neck: [-spineLean * 0.65, -upperTwist * 0.45 - 0.06, 0],
                head: [-chestLean * 0.75 - 0.06 + tremor15 * 0.012, -upperTwist * 0.50 - 0.18, 0],
              },
            },
          }],
        }, 0, p);
      }

      if (cState.postReleaseSec >= 0) {
        applyContactRecoil(p, cState.postReleaseSec, TEMPLE_BEAT4_CONTACT.recoilRad, 1);
      }
      if (hurtTimer > 0) {
        applyWeightedHitOverlay(p, 0.28 - hurtTimer, 0.7);
      }
      p.yaw = FACE_BOSS_YAW;
      return;
    }

    // 13.855..14.65: Explosive waist-driven deflect -> 1 step to heroStand -> rock-solid ready for Freeze Frame!
    const defU = clamp01((t - B4_CLASH_END) / (B4_END - B4_CLASH_END));
    sampleCineTrack(hero, HERO_B4_UPPER_DEFLECT, defU, p);

    if (t < B4_HERO_STEP_START) {
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.12, hipZ: 0.02, footLZ: -0.38, footRZ: 0.37, splayL: 0.05, splayR: -0.05 },
            rot: { hips: [0.04, 0, 0] },
          },
        }],
      }, 0, this.scratchPose);
      this.copyLowerBody(p, this.scratchPose);
    } else if (t < B4_HERO_STEP_END) {
      const stepU = smooth(clamp01((t - B4_HERO_STEP_START) / (B4_HERO_STEP_END - B4_HERO_STEP_START)));
      const liftR = Math.sin(stepU * Math.PI) * 0.14;
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: lerp(0.12, 0.11, stepU), hipZ: lerp(0.02, 0.04, stepU), footLZ: lerp(-0.38, 0.08, stepU), footRZ: lerp(0.37, -0.28, stepU), liftR, splayL: 0.16, splayR: -0.16 },
            rot: { hips: [0.04, lerp(0, 0.16, stepU), 0] },
          },
        }],
      }, 0, this.scratchPose);
      this.copyLowerBody(p, this.scratchPose);
    } else {
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.11, hipZ: 0.04, footLZ: 0.08, footRZ: -0.28, splayL: 0.16, splayR: -0.16 },
            rot: { hips: [0.04, 0.16, 0] },
          },
        }],
      }, 0, this.scratchPose);
      this.copyLowerBody(p, this.scratchPose);
    }
    if (isMissPath && defU < 0.25) {
      p.hipOff[1] -= (1 - defU / 0.25) * 0.20;
    }
    p.yaw = FACE_BOSS_YAW;
    // Active upper-body settle breath (keeps motion alive without moving planted feet!)
    const br = Math.sin(realT * 4.2);
    p.rot.spine[0] += br * 0.032;
    p.rot.chest[0] += br * 0.024;
    p.rot.head[0] -= br * 0.018;
  }

  private copyLowerBody(dst: CinePose, src: CinePose) {
    dst.hipOff[0] = src.hipOff[0]; dst.hipOff[1] = src.hipOff[1]; dst.hipOff[2] = src.hipOff[2];
    dst.rot.hips = [...src.rot.hips];
    dst.rot.legL = [...src.rot.legL]; dst.rot.shinL = [...src.rot.shinL]; dst.rot.footL = [...src.rot.footL];
    dst.rot.legR = [...src.rot.legR]; dst.rot.shinR = [...src.rot.shinR]; dst.rot.footR = [...src.rot.footR];
  }

  private buildBossBodyPose(
    boss: BattleActor,
    t: number,
    cState: ReturnType<typeof evalActorHitstopClock>,
    clashMashCount: number,
    clashMashAge: number,
    realT: number,
    isMissPath: boolean,
    bSpeed: number,
  ) {
    const p = this.bossWork;

    // 12.72..12.95: ISSUE 5 — Exact zero-slip 2-stride run-up (distance 1.698m world = 1.572m local, stance foot 100% nailed!)
    if (t < B4_CROUCH_START) {
      const u = clamp01((t - B4_START) / (B4_CROUCH_START - B4_START));
      const s = 0.80 * u + 0.20 * smooth(u);
      const { H, T, S, ANK } = measureLegMetrics(boss);
      const bScale = boss.root.scale.x || 1.0;
      const totalWorldDist = Math.hypot(BOSS_LAUNCH_X - BOSS_RUN_START_X, BOSS_LAUNCH_Z - BOSS_RUN_START_Z);
      const strideLocal = totalWorldDist / bScale; // 1 full 2-stride cycle = exact distance!
      const duty = 0.28;
      const cyc = s; // 0..1 across the 2 strides!
      const pHalf = (cyc % 0.5) / 0.5;
      const pStance = duty * 2.0;
      let flightY = 0;
      let hipDrop = 0.11;
      if (pHalf <= pStance) {
        const st = pHalf / pStance;
        hipDrop = 0.11 + 0.03 * Math.sin(st * Math.PI);
      } else {
        const fl = (pHalf - pStance) / Math.max(1e-4, 1.0 - pStance);
        flightY = Math.sin(fl * Math.PI) * 0.095;
        hipDrop = 0.10;
      }
      const c = Math.cos(cyc * Math.PI * 2.0);
      resolvePoseInput(boss, {
        bodyPos: [0, flightY, 0],
        hipOff: [0, -hipDrop, 0.02],
        rot: {
          hips: [0.06, 0, 0], // Constant pelvis yaw=0 -> zero stance-foot lateral slip!
          spine: [0.28, 0.16 * c, 0],
          chest: [0.16, 0.12 * c, 0],
          neck: [-0.14, 0, 0],
          head: [-0.20, 0, 0],
        },
      }, p);
      const zStrike = (duty * strideLocal) * 0.50;
      const zToeOff = zStrike - duty * strideLocal;
      const hipY = H - hipDrop + flightY;
      const solveRunLeg = (side: 'L' | 'R', ul: number, splaySign: number) => {
        let ay = ANK, az = 0, toe = 0;
        if (ul <= duty) {
          const st = ul / duty;
          az = zStrike - ul * strideLocal;
          const heelRoll = st > 0.78 ? smooth((st - 0.78) / 0.22) : 0;
          ay = ANK + heelRoll * 0.025;
          toe = heelRoll * 0.28;
        } else {
          const sw = (ul - duty) / (1.0 - duty);
          const lift = 0.025 * (1 - sw) * (1 - sw) + 0.28 * Math.sin(sw * Math.PI);
          if (sw < 0.25) az = lerp(zToeOff, -0.28, smooth(sw / 0.25));
          else if (sw < 0.75) az = lerp(-0.28, 0.30, smooth((sw - 0.25) / 0.50));
          else az = lerp(0.30, zStrike, Math.pow((sw - 0.75) / 0.25, 2));
          ay = ANK + lift;
          toe = 0.24 * (1 - sw) - 0.10 * Math.sin(sw * Math.PI);
        }
        const [th, sh, ft] = solveFootIK(T, S, hipY, 0.02, ay, az, toe);
        p.rot[`leg${side}`][0] = th;
        p.rot[`leg${side}`][2] = splaySign * 0.16;
        p.rot[`shin${side}`][0] = sh;
        p.rot[`foot${side}`][0] = ft;
        p.rot[`foot${side}`][2] = -splaySign * 0.08;
      };
      solveRunLeg('L', cyc, +1);
      solveRunLeg('R', (cyc + 0.5) % 1.0, -1);
      p.yaw = FACE_HERO_YAW;
      void bSpeed;
      return;
    }

    // 12.95..13.05: STEP 2 Pre-jump crouch anticipation (13_11 leap_crouch -> hipDrop >= 0.31m, knees >= 100 deg!)
    if (t < B4_LEAP_START) {
      const u = smooth(clamp01((t - B4_CROUCH_START) / (B4_LEAP_START - B4_CROUCH_START)));
      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: {
              hipDrop: lerp(0.12, 0.31, u),
              hipZ: lerp(0.0, -0.05, u),
              footLZ: 0.30,
              footRZ: -0.28,
              splayL: 0.22,
              splayR: -0.22,
            },
            rot: {
              hips: [lerp(0.08, 0.22, u), lerp(0.0, -0.14, u), 0],
              spine: [lerp(0.24, 0.38, u), lerp(0.0, -0.12, u), 0],
              chest: [lerp(0.14, 0.22, u), lerp(0.0, -0.08, u), 0],
              neck: [lerp(-0.14, -0.24, u), 0.10 * u, 0],
              head: [lerp(-0.18, -0.32, u), 0.14 * u, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_HERO_YAW;
      return;
    }

    // 13.05..13.55: STEP 2 Parabolic Leap Chop!
    if (t < B4_CONTACT) {
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      resolvePoseInput(boss, {}, p);

      // Lower body: takeoff pounce -> approved mid-air tuck -> airborne seam (0.40..0.72, both knees <= 120 deg interior) -> verbatim 87ef9ba descent (0.72..1.00)
      if (airU < 0.24) {
        const w = smooth(airU / 0.24);
        sampleMocapBlend('leap_crouch', 'leap_takeoff', w, LOWER_BONES, p, 1.0);
        // Immediate athletic forward-pounce split: lead knee drives HIGH toward chest, rear leg pushes strongly BACK (never straight vertical!)
        p.rot.legL[0] = lerp(-1.26, -1.82, w);
        p.rot.shinL[0] = lerp(1.78, 2.10, w);
        p.rot.footL[0] = lerp(0.15, 0.45, w);
        p.rot.legR[0] = lerp(0.54, 0.22, w);
        p.rot.shinR[0] = lerp(0.95, 1.98, w);
        p.rot.footR[0] = lerp(0.35, 0.50, w);
        p.rot.legL[2] = 0.24;
        p.rot.legR[2] = -0.24;
      } else if (airU < 0.42) {
        // Approved mid-air tucked-knee split silhouette (kept intact!)
        sampleMocapBlend('leap_takeoff', 'leap_apex', 1.0, LOWER_BONES, p, 1.0);
        p.rot.legL[0] = -1.82;
        p.rot.shinL[0] = 2.10; // ~120 deg high knee tuck!
        p.rot.footL[0] = 0.45;
        p.rot.legR[0] = 0.22;
        p.rot.shinR[0] = 1.98; // ~113 deg tucked back heel!
        p.rot.footR[0] = 0.50;
        p.rot.legL[2] = 0.24;
        p.rot.legR[2] = -0.24;
      } else if (airU < 0.72) {
        // Airborne seam (airU 0.42..0.72, ~13.81..13.99): smoothly blend mid-air tuck into exact 87ef9ba @ airU=0.72,
        // keeping BOTH knees deeply bent (bend >= 85 deg -> interior knee angle <= 95 deg << 120 deg!) and BOTH thighs tucked forward!
        const sU = clamp01((airU - 0.42) / 0.30);
        const sW = smooth(sU);
        const dU72 = (0.72 - 0.62) / 0.38;
        const reachW72 = smooth(clamp01(dU72 / 0.60));
        sampleMocapBlend('leap_apex', 'leap_descend', sW * reachW72, LOWER_BONES, p, 1.0);
        const legL72 = lerp(-1.82, -1.04, reachW72);
        const shinL72 = lerp(2.10, 0.92, reachW72);
        const footL72 = lerp(0.45, -0.34, smooth(dU72));
        const legR72 = lerp(0.22, -0.58, reachW72);
        const shinR72 = lerp(1.98, 0.88, reachW72);
        const footR72 = lerp(0.50, -0.20, smooth(dU72));
        const tuckArc = Math.sin(sW * Math.PI);
        p.rot.legL[0] = lerp(-1.82, legL72, sW) - 0.14 * tuckArc;
        p.rot.shinL[0] = lerp(2.10, shinL72, sW) + 0.10 * tuckArc;
        p.rot.footL[0] = lerp(0.45, footL72, sW);
        p.rot.legR[0] = lerp(0.22, legR72, sW) - 0.58 * tuckArc;
        p.rot.shinR[0] = lerp(1.98, shinR72, sW) + 0.22 * tuckArc;
        p.rot.footR[0] = lerp(0.50, footR72, sW);
        p.rot.legL[2] = lerp(0.24, 0.22, sW);
        p.rot.legR[2] = lerp(-0.24, -0.22, sW);
        p.hipOff[1] = 0.0;
      } else {
        // Exact 87ef9ba descent (airU 0.72..1.00, v=14.00..contact): restored frame-for-frame!
        const dU = clamp01((airU - 0.62) / 0.38);
        const reachW = smooth(clamp01(dU / 0.60));
        const landW = smooth(clamp01((dU - 0.55) / 0.45));
        sampleMocapBlend('leap_apex', dU < 0.60 ? 'leap_descend' : 'leap_land', dU < 0.60 ? reachW : landW, LOWER_BONES, p, 1.0);
        p.rot.legL[0] = lerp(lerp(-1.82, -1.04, reachW), -1.12, landW);
        p.rot.shinL[0] = lerp(lerp(2.10, 0.92, reachW), 1.50, landW); // ~86 deg landing cushion!
        p.rot.footL[0] = lerp(0.45, -0.34, smooth(dU));
        p.rot.legR[0] = lerp(lerp(0.22, -0.58, reachW), -0.64, landW);
        p.rot.shinR[0] = lerp(lerp(1.98, 0.88, reachW), 1.42, landW); // ~81 deg landing cushion!
        p.rot.footR[0] = lerp(0.50, -0.20, smooth(dU));
        p.rot.legL[2] = 0.22;
        p.rot.legR[2] = -0.22;
        p.hipOff[1] = lerp(0.0, -0.22, landW);
      }

      // Upper torso (C1 continuous <= 20 deg/frame across ALL frames; verbatim 87ef9ba from v=14.00..contact!):
      // - Takeoff -> mid-air (airU 0..0.40): exact b629451 untouched!
      // - Airborne seam (airU 0.40..0.7492, ~13.80..14.00): smooth Hermite blend into 87ef9ba's full forward curl (max <= 19.5 deg/frame!)
      // - Descent (airU 0.7492..1.00, v=14.00..contact): verbatim 87ef9ba forward curl & settle!
      const softEase = (u: number) => lerp(clamp01(u), smooth(u), 0.65);
      const hermiteSeam = (u: number, m0: number, m1: number) => {
        const c = clamp01(u);
        const c2 = c * c;
        const c3 = c2 * c;
        return (c3 - 2 * c2 + c) * m0 + (-2 * c3 + 3 * c2) + (c3 - c2) * m1;
      };
      if (airU < 0.38) {
        const transW = softEase(clamp01((airU - 0.04) / 0.34));
        p.rot.hips[0] = lerp(0.16, -0.14, transW);
        p.rot.hips[1] = lerp(-0.14, -0.16, transW);
        p.rot.hips[2] = 0;
        p.rot.spine[0] = lerp(0.28, -0.22, transW);
        p.rot.spine[1] = lerp(-0.10, -0.12, transW);
        p.rot.spine[2] = 0;
        p.rot.chest[0] = lerp(0.18, -0.18, transW);
        p.rot.chest[1] = lerp(-0.04, -0.06, transW);
        p.rot.chest[2] = 0;
        p.rot.neck[0] = lerp(-0.20, 0.14, transW);
        p.rot.neck[1] = lerp(0.08, 0.10, transW);
        p.rot.neck[2] = 0;
        p.rot.head[0] = lerp(-0.24, 0.18, transW);
        p.rot.head[1] = lerp(0.10, 0.12, transW);
        p.rot.head[2] = 0;
        p.bodyRot[0] = lerp(0.16, -0.08, transW);
      } else if (airU < 0.42) {
        // Approved mid-air diagonal silhouette (exact b629451!)
        p.rot.hips[0] = -0.14;
        p.rot.hips[1] = -0.16;
        p.rot.hips[2] = 0;
        p.rot.spine[0] = -0.22;
        p.rot.spine[1] = -0.12;
        p.rot.spine[2] = 0;
        p.rot.chest[0] = -0.18;
        p.rot.chest[1] = -0.06;
        p.rot.chest[2] = 0;
        p.rot.neck[0] = 0.14;
        p.rot.neck[1] = 0.10;
        p.rot.neck[2] = 0;
        p.rot.head[0] = 0.18;
        p.rot.head[1] = 0.12;
        p.rot.head[2] = 0;
        p.bodyRot[0] = -0.08;
      } else if (airU < 0.7492) {
        // Smooth ~5-frame airborne seam (v ~ 13.81..14.00) from mid-air diagonal into exact 87ef9ba full forward curl!
        const w = hermiteSeam((airU - 0.42) / (0.7492 - 0.42), 0.96, 0.88);
        sampleMocapBlend('chop_overhead', 'chop_bottom', 1.0, UPPER_BONES, p, 0.90);
        const botSpineZ = p.rot.spine[2];
        const botChestY = p.rot.chest[1];
        const botChestZ = p.rot.chest[2];
        const botNeckY = p.rot.neck[1];
        const botNeckZ = p.rot.neck[2];
        const botHeadY = p.rot.head[1];
        const botHeadZ = p.rot.head[2];
        p.rot.hips[0] = lerp(-0.14, 0.20, w);
        p.rot.hips[1] = lerp(-0.16, 0.22, w);
        p.rot.hips[2] = 0;
        p.rot.spine[0] = lerp(-0.22, 0.38, w);
        p.rot.spine[1] = lerp(-0.12, 0.22, w);
        p.rot.spine[2] = lerp(0, botSpineZ, w);
        p.rot.chest[0] = lerp(-0.18, 0.28, w);
        p.rot.chest[1] = lerp(-0.06, botChestY, w);
        p.rot.chest[2] = lerp(0, botChestZ, w);
        p.rot.neck[0] = lerp(0.14, -0.22, w);
        p.rot.neck[1] = lerp(0.10, botNeckY, w);
        p.rot.neck[2] = lerp(0, botNeckZ, w);
        p.rot.head[0] = lerp(0.18, -0.24, w);
        p.rot.head[1] = lerp(0.12, botHeadY, w);
        p.rot.head[2] = lerp(0, botHeadZ, w);
        p.bodyRot[0] = lerp(-0.08, 0.22, w);
      } else {
        // Exact 87ef9ba descent forward curl & landing settle (v = 14.00..contact)!
        const dU = clamp01((airU - 0.62) / 0.38);
        const curlU = 1.0;
        const settleU = smooth(clamp01((dU - 0.68) / 0.32));
        sampleMocapBlend('chop_overhead', 'chop_bottom', curlU, UPPER_BONES, p, 0.90);
        p.rot.hips[0] = lerp(0.20, 0.12, settleU);
        p.rot.hips[1] = 0.22;
        p.rot.spine[0] = lerp(0.38, 0.22, settleU);
        p.rot.spine[1] = 0.22;
        p.rot.chest[0] = lerp(0.28, 0.16, settleU);
        p.rot.neck[0] = -0.22;
        p.rot.head[0] = -0.24;
        p.bodyRot[0] = lerp(0.22, 0.04, settleU);
      }

      p.yaw = FACE_HERO_YAW;
      return;
    }

    // 13.55..13.80: STEP 4 — FORWARD-PRESSING BIND STRUGGLE ("他压")!
    // Torso leans forward 20..30 deg toward Liu Bai (head ALWAYS in front of hips);
    // each mash jolts his shoulders back 3..5 deg before he presses back; baseline forward lean steps down ~25 deg -> ~5 deg!
    if (t < B4_CLASH_END) {
      const clU = cState.inHitstop ? 0 : clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
      const mashK = clamp01(clashMashCount / 5);
      const mashPulse = clashMashCount > 0 && clashMashAge >= 0
        ? Math.exp(-Math.max(0, clashMashAge - 0.015) / 0.048)
        : 0;
      const tremor15 = Math.sin(realT * Math.PI * 30.0); // 15 Hz!
      const tremorB = Math.cos(realT * Math.PI * 28.0);

      // Landing knee cushion is achieved on touchdown (f37, ~85 deg); during planted bind hold tall steady hip height (hipDrop ~0.06m)
      // so planted feet stay rock-solid (<= 1.5cm slide) AND chest-height hands stay ABOVE contact on 100% of bind frames!
      const cushionDecay = cState.inHitstop ? 1.0 : Math.exp(-clU * 14.0);
      const hipDrop = 0.06 + cushionDecay * 0.025 + tremor15 * 0.005;

      // Forward lean angle measured hips->neck (degrees):
      // Starts ~26 deg at mash 0, steps down to ~9.5 deg by mash 5, yielding BACK ~4.5 deg on every mash (so mash 5 hits ~5 deg)!
      // Keep hips[0] = 0.06 and hipZ = 0.02 CONSTANT so FootPlantLock keeps boss foot slide <= 1.5cm!
      const isLosing = t >= B4_CONTACT + B4_HITSTOP_SIM + 0.035 && clashMashCount === 0;
      const baseLeanDeg = isLosing ? lerp(25.0, 29.0, clU) : lerp(26.5, 9.5, mashK);
      const yieldBackDeg = isLosing ? 0 : 4.5 * mashPulse;
      const targetDeg = clamp(baseLeanDeg - yieldBackDeg, 4.5, 31.0);
      // hips[0]=0.06 rad (~3.4 deg) + spine (~0.77 leverage) + chest (~0.38 leverage) -> exact hips->neck lean!
      const remRad = Math.max(0.02, (targetDeg - 3.4) * (Math.PI / 180));
      const spineLean = remRad * 0.85 + tremor15 * 0.012;
      const chestLean = remRad * 0.92 - tremor15 * 0.010;
      const headCounter = -(spineLean + chestLean) * 0.34;

      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: {
              hipDrop: clamp(hipDrop, 0.05, 0.27),
              hipZ: 0.02,
              footLZ: 0.36,
              footRZ: -0.34,
              splayL: 0.18,
              splayR: -0.18,
            },
            rot: {
              hips: [0.06, 0, 0], // Constant hips pitch & zero yaw while planted -> <= 1.5cm foot slide!
              spine: [spineLean, lerp(0.28, 0.08, mashK) - mashPulse * 0.06, tremorB * 0.014],
              chest: [chestLean, lerp(0.18, 0.02, mashK) - mashPulse * 0.06, -tremorB * 0.012],
              neck: [headCounter, -0.16, 0],
              head: [headCounter - 0.04, -0.16, tremor15 * 0.010],
            },
          },
        }],
      }, 0, p);
      if (cState.postReleaseSec >= 0) {
        applyContactRecoil(p, cState.postReleaseSec, TEMPLE_BEAT4_CONTACT.recoilRad, -1);
      }
      p.yaw = FACE_HERO_YAW;
      return;
    }

    // 13.80..14.65: STEP 5 — In-frame 2.4m Knockback -> Single-Knee Halberd Plant -> Head-First Push-Up!
    if (!isMissPath) {
      if (t < B4_KNEEL_AT) {
        const u = clamp01((t - B4_CLASH_END) / (B4_KNEEL_AT - B4_CLASH_END));
        const flyK = u < 0.52 ? smooth(u / 0.22) : 1 - smooth((u - 0.52) / 0.48);
        const kneelPrep = smooth(clamp01((u - 0.58) / 0.42));

        sampleCineTrack(boss, {
          keys: [{
            t: 0,
            pose: {
              hipOff: [0, lerp(-0.06, -0.42, kneelPrep), 0],
              bodyRot: [lerp(-0.30 * flyK, 0.08 * kneelPrep, kneelPrep), 0, 0],
              rot: {
                hips: [lerp(-0.22, 0.24, kneelPrep), lerp(-0.18, 0.12, kneelPrep), 0],
                spine: [lerp(-0.36, 0.38, kneelPrep), lerp(-0.14, 0.08, kneelPrep), 0],
                chest: [lerp(-0.26, 0.22, kneelPrep), 0.06, 0],
                neck: [lerp(-0.34, -0.14, kneelPrep), 0.08, 0],
                head: [lerp(-0.44, -0.16, kneelPrep), 0.10, 0],
                legL: [lerp(-0.52, -1.16, kneelPrep), 0, 0.20],
                shinL: [lerp(0.72, 1.54, kneelPrep), 0, 0],
                footL: [lerp(0.25, -0.38, kneelPrep), 0, 0],
                legR: [lerp(-0.24, 0.54, kneelPrep), 0, -0.20],
                shinR: [lerp(0.45, 1.48, kneelPrep), 0, 0],
                footR: [lerp(0.32, 0.35, kneelPrep), 0, 0],
              },
            },
          }],
        }, 0, p);
        applyWeightedHitOverlay(p, t - B4_CLASH_END, 1.15);
        p.yaw = FACE_HERO_YAW;
        return;
      }

      if (t < B4_RISE_START) {
        // Holding single right knee on flagstones, halberd head planted, heavy breathing heave (zero freeze!)
        const kU = clamp01((t - B4_KNEEL_AT) / (B4_RISE_START - B4_KNEEL_AT));
        const heave = Math.sin(kU * Math.PI);
        sampleCineTrack(boss, {
          keys: [{
            t: 0,
            pose: {
              hipOff: [0, -0.42 - heave * 0.025, 0],
              rot: {
                hips: [0.24 + heave * 0.04, 0.12, 0],
                spine: [0.38 + heave * 0.07, 0.08, 0],
                chest: [0.22 + heave * 0.05, 0.06, 0],
                neck: [-0.14 - kU * 0.10, -0.06, 0],
                head: [-0.16 - kU * 0.14, -0.08, 0],
                legL: [-1.16, 0, 0.20], shinL: [1.54, 0, 0], footL: [-0.38, 0, 0],
                legR: [0.54, 0, -0.20], shinR: [1.48, 0, 0], footR: [0.35, 0, 0],
              },
            },
          }],
        }, 0, p);
        p.yaw = FACE_HERO_YAW;
        return;
      }

      // 14.18..14.65: Head lifts FIRST, then pushes himself up leaning on the planted halberd (~0.32s fast rise -> poised settle)!
      const riseU = clamp01((t - B4_RISE_START) / 0.34);
      const headLeadU = smooth(clamp01(riseU / 0.30));
      const bodyRiseU = smooth(clamp01((riseU - 0.12) / 0.88));
      const hipDrop = lerp(0.42, 0.10, bodyRiseU);

      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            hipOff: [0, -hipDrop, 0],
            rot: {
              hips: [lerp(0.24, 0.06, bodyRiseU), lerp(0.12, 0.04, bodyRiseU), 0],
              spine: [lerp(0.38, 0.10, bodyRiseU), lerp(0.08, 0.02, bodyRiseU), 0],
              chest: [lerp(0.22, 0.06, bodyRiseU), 0.04, 0],
              neck: [lerp(-0.24, -0.36, headLeadU) * (1 - bodyRiseU) + (-0.06) * bodyRiseU, -0.06, 0],
              head: [lerp(-0.30, -0.44, headLeadU) * (1 - bodyRiseU) + (-0.08) * bodyRiseU, -0.08, 0],
              legL: [lerp(-1.16, -0.32, bodyRiseU), 0, lerp(0.20, 0.18, bodyRiseU)],
              shinL: [lerp(1.54, 0.42, bodyRiseU), 0, 0],
              footL: [lerp(-0.38, -0.10, bodyRiseU), 0, 0],
              legR: [lerp(0.54, 0.18, bodyRiseU), 0, lerp(-0.20, -0.18, bodyRiseU)],
              shinR: [lerp(1.48, 0.28, bodyRiseU), 0, 0],
              footR: [lerp(0.35, -0.10, bodyRiseU), 0, 0],
            },
          },
        }],
      }, 0, p);
      applyBossAliveStance(p, realT, 0.65 * bodyRiseU);
      p.yaw = FACE_HERO_YAW;
      return;
    }

    // MISS PATH: 1.55m stagger WITHOUT kneeling -> recovers inside frame
    if (t < B4_MISS_STAG_END) {
      const u = clamp01((t - B4_CLASH_END) / (B4_MISS_STAG_END - B4_CLASH_END));
      const stagK = Math.sin(u * Math.PI);
      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.18 + stagK * 0.08, hipZ: -0.08 * stagK, footLZ: 0.34, footRZ: -0.34, splayL: 0.22, splayR: -0.22 },
            rot: {
              hips: [-0.10 * stagK, 0.14, 0],
              spine: [-0.22 * stagK, 0.10, 0],
              chest: [-0.14 * stagK, 0.06, 0],
              head: [-0.26 * stagK, -0.08, 0],
            },
          },
        }],
      }, 0, p);
      applyWeightedHitOverlay(p, t - B4_CLASH_END, 0.65);
      p.yaw = FACE_HERO_YAW;
    } else if (t < B4_MISS_REC_END) {
      const u = clamp01((t - B4_MISS_STAG_END) / (B4_MISS_REC_END - B4_MISS_STAG_END));
      sampleZeroSlipSprint(boss, 15.0 + u * 1.4, 3.2, { strideM: 1.65, duty: 0.38, curv: 0 }, p);
      p.yaw = FACE_HERO_YAW;
    } else {
      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.12, hipZ: 0.0, footLZ: 0.32, footRZ: -0.30, splayL: 0.18, splayR: -0.18 },
            rot: { hips: [0.06, 0.06, 0], spine: [0.12, 0.04, 0], chest: [0.06, 0.02, 0], head: [-0.10, -0.04, 0] },
          },
        }],
      }, 0, p);
      applyBossAliveStance(p, realT, 0.7);
      p.yaw = FACE_HERO_YAW;
    }
  }

  /**
   * Post-blend 3D world-space foot pinning & landing touchdown solver for Beat 4:
   * - Issue 3 #4: smoothly lowers Shi Lei's feet from airborne descent onto exact contact spots over airU 0.78..1.00 (zero 1-frame contact pop!)
   * - Pins both fighters' stance feet to exact world spots during crouch, guard, bind, deflect, and kneel-rise (zero stale FootPlantLock snaps!)
   * - Allows Hero's intentional 0.14m backward skid (13.595..13.627 with dustBlocks) cleanly!
   */
  private solveBeat4FootGroundingIK(
    hero: BattleActor,
    boss: BattleActor,
    t: number,
    isMissPath: boolean,
    isLosingClash: boolean,
    cState: ReturnType<typeof evalActorHitstopClock>,
  ): void {
    const hScale = hero.root.scale.x || 1.0;
    const hAnk = measureLegMetrics(hero).ANK;
    const bScale = boss.root.scale.x || 1.0;
    const bAnk = measureLegMetrics(boss).ANK;

    // ---- 1. HERO FOOT PINNING & LIFTED STEPS (12.72..14.65) ----
    if (!(isLosingClash && t >= B4_CONTACT + B4_HITSTOP_SIM + 0.10 && t < B4_CLASH_END)) {
      const H_L0 = evalFootWorld(HERO_PRE_X, HERO_PRE_Z, FACE_BOSS_YAW, 0.16, -0.22, hAnk, hScale);
      const H_R0 = evalFootWorld(HERO_PRE_X, HERO_PRE_Z, FACE_BOSS_YAW, -0.16, 0.08, hAnk, hScale);
      const H_L1 = evalFootWorld(HERO_GUARD_X, HERO_GUARD_Z, FACE_BOSS_YAW, 0.16, -0.38, hAnk, hScale);
      const skidDx = HERO_SKID_X - HERO_GUARD_X;
      const skidDz = HERO_SKID_Z - HERO_GUARD_Z;
      const H_L2 = new THREE.Vector3(H_L1.x + skidDx, H_L1.y, H_L1.z + skidDz);
      const H_R2 = new THREE.Vector3(H_R0.x + skidDx, H_R0.y, H_R0.z + skidDz);
      const H_R3 = evalFootWorld(HERO_STAND_X, HERO_STAND_Z, FACE_BOSS_YAW, -0.16, -0.28, hAnk, hScale);

      const fL = H_L0.clone();
      const fR = H_R0.clone();
      if (t < B4_REACT_START) {
        // Planted pre-stance
      } else if (t < B4_REACT_END) {
        // Step-back: R stays 100% pinned at H_R0, L lifts 13cm and steps back to H_L1!
        const u = clamp01((t - B4_REACT_START) / (B4_REACT_END - B4_REACT_START));
        fL.lerpVectors(H_L0, H_L1, smooth(u));
        fL.y += 0.13 * Math.pow(Math.max(0, Math.sin(u * Math.PI)), 0.45);
        fR.copy(H_R0);
      } else if (t < B4_CONTACT) {
        // Planted overhead guard wait/brace
        fL.copy(H_L1);
        fR.copy(H_R0);
      } else if (t < B4_CLASH_END) {
        // Contact hitstop -> 0.14m intentional dust skid -> rock-solid bind!
        const skidU = cState.inHitstop ? 0 : smooth(clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / 0.032));
        fL.lerpVectors(H_L1, H_L2, skidU);
        fR.lerpVectors(H_R0, H_R2, skidU);
      } else if (t < B4_HERO_STEP_START) {
        fL.copy(H_L2);
        fR.copy(H_R2);
      } else if (t < B4_HERO_STEP_END) {
        // Deflect step to heroStand: L stays 100% pinned at H_L2, R lifts 14cm and steps back to H_R3!
        const u = clamp01((t - B4_HERO_STEP_START) / (B4_HERO_STEP_END - B4_HERO_STEP_START));
        fL.copy(H_L2);
        fR.lerpVectors(H_R2, H_R3, smooth(u));
        fR.y += 0.14 * Math.pow(Math.max(0, Math.sin(u * Math.PI)), 0.45);
      } else {
        fL.copy(H_L2);
        fR.copy(H_R3);
      }
      solveLegIKWorld(hero, 'L', fL, makeKneePole(FACE_BOSS_YAW, 'L'), FACE_BOSS_YAW);
      solveLegIKWorld(hero, 'R', fR, makeKneePole(FACE_BOSS_YAW, 'R'), FACE_BOSS_YAW);
    }

    // ---- 2. BOSS FOOT TOUCHDOWN & PINNING ----
    const B_Lcrouch = evalFootWorld(BOSS_LAUNCH_X, BOSS_LAUNCH_Z, FACE_HERO_YAW, 0.22, 0.30, bAnk, bScale);
    const B_Rcrouch = evalFootWorld(BOSS_LAUNCH_X, BOSS_LAUNCH_Z, FACE_HERO_YAW, -0.22, -0.28, bAnk, bScale);
    const B_Lbind = evalFootWorld(BOSS_LAND_X, BOSS_LAND_Z, FACE_HERO_YAW, 0.22, 0.34, bAnk, bScale);
    const B_Rbind = evalFootWorld(BOSS_LAND_X, BOSS_LAND_Z, FACE_HERO_YAW, -0.22, -0.32, bAnk, bScale);

    if (t >= B4_CROUCH_START && t < B4_LEAP_START) {
      // Pre-jump crouch: both feet nailed at launch mark!
      solveLegIKWorld(boss, 'L', B_Lcrouch, makeKneePole(FACE_HERO_YAW, 'L'), FACE_HERO_YAW);
      solveLegIKWorld(boss, 'R', B_Rcrouch, makeKneePole(FACE_HERO_YAW, 'R'), FACE_HERO_YAW);
    } else if (t >= B4_LEAP_START && t < B4_CONTACT) {
      // Issue 3 #4: over the final 4 airborne frames (airU 0.78..1.00), smoothly lower feet from airborne descent onto B_Lbind / B_Rbind!
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      if (airU >= 0.78) {
        const landW = smooth(clamp01((airU - 0.78) / 0.22));
        boss.root.updateMatrixWorld(true);
        const curL = boss.bones.footL ? boss.bones.footL.getWorldPosition(new THREE.Vector3()) : B_Lbind.clone();
        const curR = boss.bones.footR ? boss.bones.footR.getWorldPosition(new THREE.Vector3()) : B_Rbind.clone();
        // Keep ankles genuinely descending from the air (above 0.19m until touchdown!) so zero ground teleport at contact!
        const airClear = (1 - landW) * 0.16;
        const tgtL = curL.clone().lerp(B_Lbind, landW);
        const tgtR = curR.clone().lerp(B_Rbind, landW);
        tgtL.y = Math.max(tgtL.y, B_Lbind.y + airClear);
        tgtR.y = Math.max(tgtR.y, B_Rbind.y + airClear);
        solveLegIKWorld(boss, 'L', tgtL, makeKneePole(FACE_HERO_YAW, 'L'), FACE_HERO_YAW);
        solveLegIKWorld(boss, 'R', tgtR, makeKneePole(FACE_HERO_YAW, 'R'), FACE_HERO_YAW);
      }
    } else if (t >= B4_CONTACT && t < B4_CLASH_END) {
      // Contact hitstop + 5x clash struggle: BOTH feet nailed rock-solid at B_Lbind, B_Rbind (0.000m jump, 0.000m slide!)
      solveLegIKWorld(boss, 'L', B_Lbind, makeKneePole(FACE_HERO_YAW, 'L'), FACE_HERO_YAW);
      solveLegIKWorld(boss, 'R', B_Rbind, makeKneePole(FACE_HERO_YAW, 'R'), FACE_HERO_YAW);
    } else if (!isMissPath && t >= B4_RISE_START) {
      // Rising from single-knee: pin front left foot, lift rear right foot cleanly as rear knee comes off stone!
      const riseU = clamp01((t - B4_RISE_START) / 0.34);
      const stepU = clamp01((riseU - 0.25) / 0.65);
      const L_rise = evalFootWorld(BOSS_KNEEL_X, BOSS_KNEEL_Z, FACE_HERO_YAW, 0.20, 0.28, bAnk, bScale);
      const R_kneel = evalFootWorld(BOSS_KNEEL_X, BOSS_KNEEL_Z, FACE_HERO_YAW, -0.20, -0.44, bAnk, bScale);
      const R_stand = evalFootWorld(BOSS_KNEEL_X, BOSS_KNEEL_Z, FACE_HERO_YAW, -0.20, -0.26, bAnk, bScale);
      const fR = R_kneel.clone().lerp(R_stand, smooth(stepU));
      if (stepU > 0.01 && stepU < 0.99) {
        fR.y += 0.11 * Math.pow(Math.max(0, Math.sin(stepU * Math.PI)), 0.45);
      }
      solveLegIKWorld(boss, 'L', L_rise, makeKneePole(FACE_HERO_YAW, 'L'), FACE_HERO_YAW);
      if (riseU >= 0.25) {
        solveLegIKWorld(boss, 'R', fR, makeKneePole(FACE_HERO_YAW, 'R'), FACE_HERO_YAW);
      }
    }
  }

  private solveWeaponsAndHandsIK(
    hero: BattleActor,
    boss: BattleActor,
    t: number,
    cState: ReturnType<typeof evalActorHitstopClock>,
    clashMashCount: number,
    clashMashAge: number,
    realT: number,
    isMissPath: boolean,
    bossX: number,
    bossY: number,
  ) {
    const clashPt = getTempleBeat4ClashPoint(t, clashMashCount, new THREE.Vector3(), clashMashAge, realT);
    const heroPoleR = new THREE.Vector3(-0.32, -0.82, 0.62).normalize();
    const heroPoleL = new THREE.Vector3(-0.32, -0.70, -0.68).normalize();
    const bossPoleR = new THREE.Vector3(0.45, -0.52, -0.72).normalize();
    const bossPoleL = new THREE.Vector3(0.32, -0.64, 0.72).normalize();

    // ==================== 1. LIU BAI (HERO) WEAPON & HANDS ====================
    if (t < B4_REACT_START) {
      // Alert low-forward guard with visible combat micro-adjustment as she tracks Shi Lei's run-up
      const hPos = hero.root.position;
      const preU = clamp01((t - B4_START) / (B4_REACT_START - B4_START));
      const bob = Math.sin(realT * 7.5) * 0.065;
      const sweep = Math.sin(preU * Math.PI) * 0.09;
      const readyPt = new THREE.Vector3(hPos.x + 0.58 + sweep, 1.06 + bob + preU * 0.08, hPos.z + 0.05 - sweep * 0.5);
      const bladeAxis = new THREE.Vector3(0.54 + sweep * 0.8, 0.24 + bob * 1.4, -0.80).normalize();
      placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, readyPt, bladeAxis, {
        elbowPoleWorld: heroPoleR,
        upHintWorld: new THREE.Vector3(0.25, 0.96, 0.1),
        offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
        offhandPoleWorld: heroPoleL,
        weight: 1.0,
      });
    } else if (t < B4_CONTACT) {
      // Fast 0.30s hoist overhead (blade horizontal/angled edge-UP, left palm bracing spine, BOTH hands above head!)
      const reactU = smooth(clamp01((t - B4_REACT_START) / (B4_REACT_END - B4_REACT_START)));
      const waitU = clamp01((t - B4_REACT_END) / (B4_CONTACT - B4_REACT_END));
      const hPos = hero.root.position;

      const startPt = new THREE.Vector3(hPos.x + 0.62, 1.12, hPos.z + 0.03);
      // High horizontal overhead guard directly ABOVE her head crown, visibly tracking Shi Lei's leap arc!
      const highGuardPt = new THREE.Vector3(
        hPos.x + 0.12 + Math.sin(waitU * Math.PI * 2.0) * 0.075,
        2.06 + Math.sin(realT * 6.8) * 0.045 + clamp01(bossY / 0.80) * 0.055 - waitU * 0.03,
        hPos.z + 0.02 + Math.cos(waitU * Math.PI * 2.0) * 0.04,
      );
      const tgtPt = startPt.lerp(highGuardPt, reactU).lerp(clashPt, smooth(clamp01((waitU - 0.80) / 0.20)));

      // Horizontal overhead blade directly over both shoulders (edge facing UP, left palm bracing spine!)
      const trackLift = clamp01(bossY / 0.80) * 0.06;
      const axisStart = new THREE.Vector3(0.54, 0.24, -0.80).normalize();
      const axisGuard = new THREE.Vector3(
        0.34 + waitU * 0.18 + Math.sin(realT * 6.8) * 0.05,
        0.0 + trackLift + Math.sin(realT * 7.2) * 0.055,
        -0.93,
      ).normalize();
      const bladeAxis = axisStart.lerp(axisGuard, reactU).normalize();

      placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, tgtPt, bladeAxis, {
        elbowPoleWorld: new THREE.Vector3(-0.18, -0.22, 0.95).normalize(),
        upHintWorld: new THREE.Vector3(-0.08, 0.99, 0.06), // Blade EDGE facing UP!
        offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,     // Left palm bracing blade spine!
        offhandPoleWorld: new THREE.Vector3(-0.18, -0.22, -0.95).normalize(),
      });
    } else if (t < B4_CLASH_END) {
      // STEP 4: Horizontal overhead blade directly above her head (edge UP, clearly visible in front/above hat brim!).
      // Both arms push straight UP from below; every mash drives her hands +5-8cm upward!
      const mashK = clamp01(clashMashCount / 5);
      const mashPulse = clashMashCount > 0 && clashMashAge >= 0
        ? Math.exp(-Math.max(0, clashMashAge - 0.015) / 0.048)
        : 0;
      const bladeAxis = new THREE.Vector3(
        lerp(0.86, 0.84, mashK),
        lerp(0.06, 0.16, mashK) + mashPulse * 0.04,
        lerp(-0.50, -0.51, mashK),
      ).normalize();

      placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, clashPt, bladeAxis, {
        elbowPoleWorld: new THREE.Vector3(-0.22, -0.88, 0.42).normalize(),
        upHintWorld: new THREE.Vector3(-0.10, 0.99, 0.08),
        offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
        offhandPoleWorld: new THREE.Vector3(-0.22, -0.88, -0.42).normalize(),
      });
    }

    // ==================== 2. SHI LEI (BOSS) HALBERD & TWO-HANDED GRIP ====================
    const bPos = boss.root.position;

    if (t < B4_CROUCH_START) {
      const u = clamp01((t - B4_START) / (B4_CROUCH_START - B4_START));
      const strideBob = Math.sin(u * Math.PI * 4.0) * 0.10;
      const carryPt = new THREE.Vector3(bPos.x - 0.98, 1.44 + strideBob, bPos.z + 0.50);
      const halberdAxis = new THREE.Vector3(-0.82, 0.22 + strideBob * 0.3, 0.52).normalize();
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, carryPt, halberdAxis, {
        elbowPoleWorld: bossPoleR,
        upHintWorld: new THREE.Vector3(0, 1, 0),
        weight: 1.0,
      });
      boss.root.updateMatrixWorld(true);
      lockBossTwoHandShaft(boss, bossPoleL, 0.44);
      return;
    }

    if (t < B4_LEAP_START) {
      // Crouch-launch: sweep halberd BACK behind his head (NOT pointing straight up to sky!) ready for forward-pounce takeoff!
      const u = smooth(clamp01((t - B4_CROUCH_START) / (B4_LEAP_START - B4_CROUCH_START)));
      const carryPt = new THREE.Vector3(bPos.x - 0.98, 1.44, bPos.z + 0.50);
      const windAxis = new THREE.Vector3(0.60, 0.58, 0.55).normalize();
      const windPivot = new THREE.Vector3(bPos.x + 0.02, 1.54, bPos.z + 0.16);
      const windPt = windPivot.clone().addScaledVector(windAxis, 1.10 * (boss.root.scale.x || 1.0));
      const tgt = carryPt.lerp(windPt, u);
      const axisCarry = new THREE.Vector3(-0.82, 0.22, 0.52).normalize();
      const axis = axisCarry.lerp(windAxis, u).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, {
        elbowPoleWorld: new THREE.Vector3(-0.35, 0.25, -0.90).normalize(),
        upHintWorld: new THREE.Vector3(-1, 0.2, 0),
      });
      lockBossTwoHandShaft(boss, new THREE.Vector3(-0.20, 0.25, 0.94).normalize(), 0.44);
      return;
    }

    if (t < B4_CONTACT) {
      // STEP 2 Halberd arc:
      // - airU < 0.40 (v <= 13.80): exact b629451 untouched!
      // - airU 0.40..0.72 (v ~ 13.80..13.99): airborne seam — both hands stay at head-top height behind head, blade pointing back,
      //   shaft butt stays high & behind chest (NEVER in front/below chest!), smoothly meeting exact 87ef9ba @ airU=0.72!
      // - airU >= 0.72 (v = 14.00..contact): verbatim 87ef9ba overhead cleave restored frame-for-frame!
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      const scale = boss.root.scale.x || 1.0;

      if (airU < 0.42) {
        // Exact b629451 takeoff & first half of air (untouched!)
        const wU = smooth(airU / 0.54);
        const swingAngle = lerp(2.48, 3.12, wU);
        boss.root.updateMatrixWorld(true);
        const shRW = (boss.bones.armR ?? boss.bones.chest ?? boss.body).getWorldPosition(new THREE.Vector3());
        const shLW = (boss.bones.armL ?? boss.bones.chest ?? boss.body).getWorldPosition(new THREE.Vector3());
        const shMidY = 0.5 * (shRW.y + shLW.y);
        const liftIn = smooth(clamp01((airU - 0.14) / 0.36));
        const apexK = Math.sin(clamp01((airU - 0.12) / 0.62) * Math.PI);
        const zComp = lerp(0.58, 0.56, wU);
        const xyScale = Math.sqrt(Math.max(0.15, 1.0 - zComp * zComp));
        const axisArc = new THREE.Vector3(-Math.cos(swingAngle) * xyScale, Math.sin(swingAngle) * xyScale, zComp).normalize();
        const overheadPivot = new THREE.Vector3(
          shRW.x - 0.05,
          shMidY + lerp(0.28, 0.66, liftIn) + apexK * 0.05,
          lerp(shRW.z, shLW.z, 0.37),
        );
        const tgtPt = overheadPivot.clone().addScaledVector(axisArc, 1.10 * scale);
        const poleOutR = new THREE.Vector3(-0.35, 0.30, -0.88).normalize();
        const poleOutL = new THREE.Vector3(-0.35, 0.30, 0.88).normalize();
        placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgtPt, axisArc, {
          elbowPoleWorld: poleOutR,
          upHintWorld: new THREE.Vector3(0.25, 0.96, -0.10),
        });
        lockBossTwoHandShaft(boss, poleOutL, 0.16);
        return;
      }

      if (airU < 0.72) {
        // Airborne seam (airU 0.42..0.72, v ~ 13.81..13.99):
        // Smoothly bridge b629451 @ 0.42 -> exact 87ef9ba @ 0.72 while keeping BOTH hands at head-top height (>= headTop - 0.05m),
        // halberd behind head pointing back, and shaft butt high above chest (ZERO sphere-projection dip!).
        const sU = clamp01((airU - 0.42) / 0.30);
        const sW = smooth(sU);
        boss.root.updateMatrixWorld(true);
        const shRW = (boss.bones.armR ?? boss.bones.chest ?? boss.body).getWorldPosition(new THREE.Vector3());
        const shLW = (boss.bones.armL ?? boss.bones.chest ?? boss.body).getWorldPosition(new THREE.Vector3());
        const headTopY = (boss.bones.hat ?? boss.bones.head ?? boss.body).getWorldPosition(new THREE.Vector3()).y;

        // Start (airU = 0.42 exact b629451)
        const wU42 = smooth(0.42 / 0.54);
        const angle42 = lerp(2.48, 3.12, wU42);
        const z42 = lerp(0.58, 0.56, wU42);

        // End (airU = 0.72 exact 87ef9ba)
        const dU72 = (0.72 - 0.62) / 0.38;
        const arcProg72 = Math.pow(dU72, 2.08);
        const angle72 = lerp(3.48, -0.48, arcProg72);
        const z72 = lerp(0.56, 0.60, dU72);
        const apexK72 = Math.sin(clamp01((0.72 - 0.06) / 0.68) * Math.PI);

        // Keep swingAngle smoothly cocked behind head (170 deg -> 185 deg) with upward bias mid-seam so both hands clear headTop
        const midArc = Math.sin(sW * Math.PI);
        const swingAngle = lerp(angle42, angle72, sW) - 0.18 * midArc;
        const zComp = lerp(z42, z72, sW) + 0.04 * midArc;
        const xyScale = Math.sqrt(Math.max(0.15, 1.0 - zComp * zComp));
        const axisArc = new THREE.Vector3(-Math.cos(swingAngle) * xyScale, Math.sin(swingAngle) * xyScale, zComp).normalize();

        // Keep handPivot smoothly just around headTop (-1.5cm -> +5.5cm) inside right-arm reach so:
        // (1) ZERO height jump at airU=0.42 (matches b629451's hR=-0.019m),
        // (2) BOTH hands stay strictly >= headTop - 0.03m (>> -0.05m!),
        // (3) Left hand stays tightly locked on shaft (eL <= 0.12m) across every seam frame!
        const foreR = boss.bones.foreR;
        const handR = boss.bones.handR;
        const maxReachR = foreR && handR
          ? (foreR.position.length() + handR.position.length()) * scale * 0.94
          : 0.56 * scale;
        const targetY = headTopY + lerp(-0.105, -0.035, smooth(clamp01(sU / 0.75)));
        const desiredDy = clamp(targetY - shRW.y, 0.10, maxReachR * 0.94);
        const horizBudget = Math.sqrt(Math.max(0.0025, maxReachR * maxReachR - desiredDy * desiredDy));
        let dx = lerp(-0.05, 0.06, midArc);
        let dz = (shLW.z - shRW.z) * lerp(0.42, 0.48, midArc);
        const hLen = Math.hypot(dx, dz);
        if (hLen > horizBudget && hLen > 1e-4) {
          const s = horizBudget / hLen;
          dx *= s;
          dz *= s;
        }
        const pivotSeam = new THREE.Vector3(shRW.x + dx, shRW.y + desiredDy, shRW.z + dz);

        const bindHand72 = clashPt.clone().addScaledVector(axisArc, -1.10 * scale);
        const overhead72 = new THREE.Vector3(
          bPos.x + 0.02 * apexK72 - dU72 * 0.22,
          bPos.y + 2.42 + apexK72 * 0.20,
          bPos.z + 0.24 + 0.08 * apexK72,
        );
        const handPivot72 = overhead72.lerp(bindHand72, Math.pow(dU72, 1.55));
        const endBlend = smooth(clamp01((sU - 0.76) / 0.24));
        const handPivot = pivotSeam.lerp(handPivot72, endBlend);
        // Clamp final handPivot inside right-arm reach sphere (preserving Y priority) to prevent projection dip at seam exit
        const toP = handPivot.clone().sub(shRW);
        if (toP.length() > maxReachR * 0.96) {
          const py = clamp(toP.y, -maxReachR * 0.94, maxReachR * 0.95);
          const remH = Math.sqrt(Math.max(0.0004, (maxReachR * 0.96) ** 2 - py * py));
          const curH = Math.hypot(toP.x, toP.z);
          if (curH > remH && curH > 1e-4) {
            toP.x *= remH / curH;
            toP.z *= remH / curH;
          }
          toP.y = py;
          handPivot.copy(shRW).add(toP);
        }
        const arcPt = handPivot.clone().addScaledVector(axisArc, 1.10 * scale);
        const tgtPt = arcPt.lerp(clashPt, endBlend * Math.pow(dU72, 2.4));

        const dUEff = sW * dU72;
        const poleOutR = new THREE.Vector3(-0.35, 0.30, -0.88).lerp(bossPoleR, Math.pow(dUEff, 1.3)).normalize();
        const poleOutL = new THREE.Vector3(-0.35, 0.30, 0.88).lerp(bossPoleL, Math.pow(dUEff, 1.3)).normalize();

        placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgtPt, axisArc, {
          elbowPoleWorld: poleOutR,
          upHintWorld: new THREE.Vector3(0.25, 0.96, -0.10),
        });
        // Clamp minZ = 0.18 during seam so left hand NEVER flips to negative shaft butt in front of chest!
        lockBossTwoHandShaft(boss, poleOutL, lerp(0.18, 0.36, sW), 0.18);
        return;
      }

      // Exact 87ef9ba descent cleave (airU 0.72..1.00, v = 14.00..contact): restored frame-for-frame!
      const dU = clamp01((airU - 0.62) / 0.38);
      const arcProg = Math.pow(dU, 2.08);
      const swingAngle = lerp(3.48, -0.48, arcProg);

      const liftIn = smooth(clamp01((airU - 0.08) / 0.28));
      const apexK = Math.sin(clamp01((airU - 0.06) / 0.68) * Math.PI);
      const zComp = lerp(0.56, 0.60, dU);
      const xyScale = Math.sqrt(Math.max(0.15, 1.0 - zComp * zComp));
      const axisArc = new THREE.Vector3(
        -Math.cos(swingAngle) * xyScale,
        Math.sin(swingAngle) * xyScale,
        zComp,
      ).normalize();

      const bindHandPivot = clashPt.clone().addScaledVector(axisArc, -1.10 * scale);
      const takeoffFwdX = -0.26 * (1 - liftIn);
      const overheadPivot = new THREE.Vector3(
        bPos.x + takeoffFwdX + 0.02 * apexK - dU * 0.22,
        bPos.y + lerp(1.50, 2.42, liftIn) + apexK * 0.20,
        bPos.z + 0.24 + 0.08 * apexK,
      );
      const handPivot = overheadPivot.lerp(bindHandPivot, Math.pow(dU, 1.55));
      const arcPt = handPivot.clone().addScaledVector(axisArc, 1.10 * scale);
      const tgtPt = arcPt.lerp(clashPt, Math.pow(dU, 2.4));

      const poleOutR = new THREE.Vector3(-0.35, 0.30, -0.88).lerp(bossPoleR, Math.pow(dU, 1.3)).normalize();
      const poleOutL = new THREE.Vector3(-0.35, 0.30, 0.88).lerp(bossPoleL, Math.pow(dU, 1.3)).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgtPt, axisArc, {
        elbowPoleWorld: poleOutR,
        upHintWorld: new THREE.Vector3(0.25, 0.96, -0.10),
      });
      lockBossTwoHandShaft(boss, poleOutL, 0.36);
      return;
    }

    if (t < B4_CLASH_END) {
      // STEP 4: PRESSING DOWN ON HALBERD SHAFT!
      // Both hands sit at chest height, halberd slopes DOWNWARD onto her blade (contact < hands),
      // and butt exits cleanly OUTSIDE his far right shoulder (z ~ -0.90, >= 0.30m clear of his head!).
      const exactHeroMid = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3());
      const mashK = clamp01(clashMashCount / 5);
      const mashPulse = clashMashCount > 0 && clashMashAge >= 0
        ? Math.exp(-Math.max(0, clashMashAge - 0.015) / 0.045)
        : 0;
      const isLosing = t >= B4_CONTACT + B4_HITSTOP_SIM + 0.035 && clashMashCount === 0;
      const slopeY = isLosing
        ? -0.26
        : clamp(lerp(-0.24, -0.12, mashK) + mashPulse * 0.02, -0.26, -0.08);
      const halberdAxis = new THREE.Vector3(-0.79, slopeY, 0.56).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, exactHeroMid, halberdAxis, {
        elbowPoleWorld: new THREE.Vector3(0.55, -0.68, -0.48).normalize(),
        upHintWorld: new THREE.Vector3(0.22, 0.96, -0.10),
      });
      lockBossTwoHandShaft(boss, new THREE.Vector3(0.35, -0.78, 0.52).normalize(), 0.44);
      return;
    }

    // 13.80..14.65: STEP 5 — In-frame Knockback Fling -> Halberd Head Planted Vertically into Flagstones -> Push-Up!
    if (!isMissPath) {
      if (t < B4_KNEEL_AT) {
        const u = clamp01((t - B4_CLASH_END) / (B4_KNEEL_AT - B4_CLASH_END));
        const flingU = smooth(clamp01(u / 0.34));
        const plantU = smooth(clamp01((u - 0.54) / 0.46));

        const flungPt = new THREE.Vector3(bPos.x + 0.12, bPos.y + 2.08, bPos.z + 0.42);
        // Plant halberd head straight down into stone right in front of his kneeling knee!
        const plantPt = new THREE.Vector3(bPos.x - 0.58, 0.72, bPos.z + 0.36);
        const tgt = clashPt.clone().lerp(flungPt, flingU).lerp(plantPt, plantU);
        const axis = new THREE.Vector3(-0.88, 0.06, 0.26)
          .lerp(new THREE.Vector3(0.18, 0.80, 0.56), flingU)
          .lerp(new THREE.Vector3(-0.18, -0.96, 0.20), plantU)
          .normalize();

        placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, {
          elbowPoleWorld: bossPoleR,
          upHintWorld: new THREE.Vector3(0, 1, 0),
        });
        lockBossTwoHandShaft(boss, bossPoleL, 0.42);
      } else {
        // Halberd stays planted on stone while he lifts his head & pushes himself erect!
        const riseU = smooth(clamp01((t - B4_RISE_START) / (B4_END - B4_RISE_START)));
        const plantPt = new THREE.Vector3(bPos.x - 0.58, lerp(0.68, 0.98, riseU), bPos.z + 0.38);
        const axis = new THREE.Vector3(lerp(-0.18, -0.34, riseU), lerp(-0.96, -0.90, riseU), 0.22).normalize();
        placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, plantPt, axis, {
          elbowPoleWorld: bossPoleR,
          upHintWorld: new THREE.Vector3(-1, 0, 0),
        });
        lockBossTwoHandShaft(boss, bossPoleL, 0.42);
      }
    } else {
      const u = clamp01((t - B4_CLASH_END) / (B4_END - B4_CLASH_END));
      const flingU = Math.sin(clamp01(u / 0.45) * Math.PI);
      const tgt = new THREE.Vector3(bPos.x - 0.66 + flingU * 0.35, 1.54 + flingU * 0.52, bPos.z + 0.44);
      const axis = new THREE.Vector3(-0.72 + flingU * 0.45, 0.30 + flingU * 0.50, 0.46).normalize();
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, {
        elbowPoleWorld: bossPoleR,
        upHintWorld: new THREE.Vector3(0, 1, 0),
      });
      lockBossTwoHandShaft(boss, bossPoleL, 0.44);
    }
  }
}
