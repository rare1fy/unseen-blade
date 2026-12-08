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
  type CinePoseInput,
  type CineTrack,
  createZeroPose,
  resolvePoseInput,
  sampleCineTrack,
  sampleZeroSlipSprint,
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
  FootPlantLock,
  STRIKE_WAVE_STAGGER,
  getWeaponAnchorWorld,
} from './fightChoreo';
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

// ------------------------------------------------------------------ Beat 4 Exact Timeline (matches templeT2Runner Shot 6A)
export const B4_START = 12.38;         // Shi Lei runs in (2 strides)
export const B4_CROUCH_START = 12.76;  // 0.38s run-up -> 0.17s deep crouch anticipation (hipDrop >= 0.30m, knees >= 90 deg)
export const B4_LEAP_START = 12.93;    // 0.62s true parabolic leap (knees tucked >= 100 deg at apex, torso arch -> curl chop)
export const B4_CONTACT = 13.55;       // Exact contact frame (matches temple_clash_mash QTE trigger at 13.55s!)
export const B4_HITSTOP_SIM = 0.030;   // 0.030s sim @ 0.30x slowScale = 0.10s real = 3.0 frames @ 30fps (zero freeze-gate false positive!)
export const B4_CLASH_END = 13.80;     // End of 5x clash struggle -> explosive deflect!
export const B4_KNEEL_AT = 14.12;      // End of 2.4m flight/skid -> single right knee hits flagstones + halberd head planted
export const B4_RISE_START = 14.24;    // Begin 0.41s head-first push-up leaning on planted halberd
export const B4_END = 14.65;           // Hand off seamlessly to Shot 6B Freeze Frame (T_FREEZE_START = 14.65s)

/** Declarative contact record for Temple Beat 4 blade-vs-halberd clash. */
export const TEMPLE_BEAT4_CONTACT: FightContactRecord = {
  id: 'temple_beat4_clash',
  at: B4_CONTACT,
  hitstopSec: B4_HITSTOP_SIM,
  kind: 'clash',
  attackerPoint: WEAPON_ANCHORS.shileiHalberdClash,
  defenderPoint: WEAPON_ANCHORS.liubaiBladeMid,
  contactWorld: [-1.42, 1.66, 0.30],
  recoilRad: 0.14,
};

// ------------------------------------------------------------------ Anchor Coordinates (all 100% inside Shot 6A!)
const HERO_PRE_X = -1.78;
const HERO_PRE_Z = 0.26;
const HERO_GUARD_X = -2.06;   // Steps back half a step when Shi Lei launches!
const HERO_GUARD_Z = 0.34;
const HERO_SKID_X = -2.20;    // 0.14m backward skid on slam impact, then planted ROCK-SOLID!
const HERO_SKID_Z = 0.37;

const BOSS_RUN_START_X = 2.65; // Enters cleanly on-screen right
const BOSS_RUN_START_Z = -0.68;
const BOSS_LAUNCH_X = 1.26;    // Launch point well inside right margin!
const BOSS_LAUNCH_Z = -0.34;
const BOSS_LAND_X = -0.72;     // Stands ~1.48m in front of Hero -> head-to-head ~1.30m, open sky gap for crossed weapons!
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
  const mashImpulse = clashMashCount > 0 && clashMashAge >= 0 ? Math.exp(-clashMashAge / 0.070) : 0;
  const bossPress = afterContact * (1 - mashNorm) * 0.54;
  const heroLift = clashMashCount * 0.062 + mashImpulse * 0.036;
  const inClash = shiftT >= B4_CONTACT + B4_HITSTOP_SIM && shiftT < B4_CLASH_END;
  const vibY = inClash ? Math.sin(realT * Math.PI * 30.0) * 0.015 : 0;
  const vibX = inClash ? Math.cos(realT * Math.PI * 28.0) * 0.012 : 0;
  const y = clamp(1.74 + heroLift - bossPress + vibY, 1.12, 2.06);
  const x = -1.44 + mashNorm * 0.20 + mashImpulse * 0.05 - bossPress * 0.28 + vibX;
  const z = 0.30 - mashNorm * 0.04;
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
function lockBossTwoHandShaft(boss: BattleActor, elbowPoleW: THREE.Vector3, preferredZ = 0.42) {
  boss.root.updateMatrixWorld(true);
  const armL = boss.bones.armL;
  const foreL = boss.bones.foreL;
  const handL = boss.bones.handL;
  const weapon = boss.bones.weapon;
  if (!armL || !foreL || !handL || !weapon) return;

  const scale = boss.root.scale.x || 1.0;
  const maxReach = (foreL.position.length() + handL.position.length() + 0.15) * scale;
  const shW = armL.getWorldPosition(new THREE.Vector3());

  let bestZ = preferredZ;
  let bestScore = 1e9;
  const tmp = new THREE.Vector3();
  for (let z = -0.58; z <= 0.98; z += 0.04) {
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
  private heroFootLock = new FootPlantLock();
  private bossFootLock = new FootPlantLock();
  private skidDustMask = 0;

  reset() {
    this.heroFootLock.reset();
    this.bossFootLock.reset();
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
    if (t < B4_CROUCH_START) {
      // Settle into alert forward stance watching Shi Lei charge in
      const u = clamp01((t - B4_START) / 0.24);
      const s = smooth(u);
      hx = lerp(-1.92, HERO_PRE_X, s);
      hz = lerp(0.32, HERO_PRE_Z, s);
      hSpeed = u < 1 ? 1.1 : 0;
    } else if (t < B4_LEAP_START + 0.34) {
      // Step 3: THE MOMENT he crouches & launches (12.76..13.27, ~0.35s reaction!), left foot steps back half a step!
      const reactU = smooth(clamp01((t - (B4_CROUCH_START + 0.08)) / 0.36));
      hx = lerp(HERO_PRE_X, HERO_GUARD_X, reactU);
      hz = lerp(HERO_PRE_Z, HERO_GUARD_Z, reactU);
      hSpeed = reactU > 0.02 && reactU < 0.98 ? 0.9 : 0;
    } else if (t < B4_CONTACT) {
      hx = HERO_GUARD_X;
      hz = HERO_GUARD_Z;
      hSpeed = 0;
    } else if (t < B4_CLASH_END) {
      // Heavy impact absorption: crisp 0.14m backward skid finishes by 13.615, then planted ROCK-SOLID!
      const skidU = cState.inHitstop ? 0 : smooth(clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / 0.032));
      hx = lerp(HERO_GUARD_X, HERO_SKID_X, skidU);
      hz = lerp(HERO_GUARD_Z, HERO_SKID_Z, skidU);
      hSpeed = 0;
    } else if (t < 13.94) {
      hx = HERO_SKID_X;
      hz = HERO_SKID_Z;
      hSpeed = 0;
    } else if (t < 14.28) {
      const u = smooth(clamp01((t - 13.94) / 0.34));
      hx = lerp(HERO_SKID_X, HERO_STAND_X, u);
      hz = lerp(HERO_SKID_Z, HERO_STAND_Z, u);
      hSpeed = 1.6;
    } else {
      hx = HERO_STAND_X;
      hz = HERO_STAND_Z;
      hSpeed = 0;
    }

    // ---- BOSS ROOT TRAJECTORY ----
    if (t < B4_CROUCH_START) {
      const u = clamp01((t - B4_START) / (B4_CROUCH_START - B4_START));
      const s = smooth(u);
      bx = lerp(BOSS_RUN_START_X, BOSS_LAUNCH_X, s);
      bz = lerp(BOSS_RUN_START_Z, BOSS_LAUNCH_Z, s);
      bSpeed = 4.6;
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
      if (t < 14.12) {
        const u = clamp01((t - B4_CLASH_END) / 0.32);
        const s = 1 - Math.pow(1 - u, 2.2);
        bx = lerp(BOSS_LAND_X, BOSS_MISS_BACK_X, s);
        bz = lerp(BOSS_LAND_Z, BOSS_MISS_BACK_Z, s);
        bSpeed = 4.6 * (1 - u);
        if (!instant && u >= 0.55 && !(this.skidDustMask & 4)) {
          this.skidDustMask |= 4;
          dustBlocks(new THREE.Vector3(bx, 0.06, bz), 8);
        }
      } else if (t < 14.56) {
        const u = smooth(clamp01((t - 14.12) / 0.44));
        bx = lerp(BOSS_MISS_BACK_X, BOSS_KNEEL_X, u);
        bz = lerp(BOSS_MISS_BACK_Z, BOSS_KNEEL_Z, u);
        bSpeed = 2.6;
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

    // 3. Apply via CineActorController
    const heroPlantedTight = (t >= B4_CONTACT + B4_HITSTOP_SIM + 0.032 && t < 13.94) || t >= 14.28;
    const bossPlantedTight = (t >= B4_CONTACT && t < B4_CLASH_END);
    heroCtrl.apply(hero, t < B4_CONTACT ? 'b4_h_guard' : t < B4_CLASH_END ? 'b4_h_clash' : 'b4_h_deflect', this.heroWork, t, {
      blendDur: (cState.inHitstop || heroPlantedTight) ? 0.001 : 0.045,
      exitWeight: 1.0,
      instant: instant || cState.inHitstop,
      clothEnv: {
        wind: new THREE.Vector3(1.4, -0.6, 2.4),
        updraft: 0.7,
        airborne: false,
        gustAmp: 1.1,
      },
    });

    bossCtrl.apply(boss, t < B4_LEAP_START ? 'b4_b_run' : t < B4_CONTACT ? 'b4_b_leap' : t < B4_CLASH_END ? 'b4_b_clash' : 'b4_b_recoil', this.bossWork, t, {
      blendDur: (cState.inHitstop || bossPlantedTight) ? 0.001 : 0.045,
      exitWeight: 1.0,
      instant: instant || cState.inHitstop,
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

    // 12.38..12.84: Watching Shi Lei charge in — low alert stance (76_04 guard base) with live weight transfer
    if (t < B4_CROUCH_START + 0.08) {
      const u = clamp01((t - B4_START) / 0.24);
      if (u < 0.85) {
        sampleZeroSlipSprint(hero, 23.6 + u * 0.4, 1.8, { strideM: 1.55, duty: 0.36, curv: 0 }, p);
        p.yaw = FACE_BOSS_YAW;
        this.heroFootLock.reset();
        return;
      }
      const sway = Math.sin(t * 9.5);
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: {
              hipDrop: 0.12 + sway * 0.015,
              hipZ: 0.03 + sway * 0.02,
              footLZ: 0.24, footRZ: -0.22,
              splayL: 0.14, splayR: -0.14,
            },
            rot: {
              hips: [0.04, -0.12 + sway * 0.04, 0],
              spine: [0.10, -0.10 + sway * 0.05, 0],
              chest: [0.06, -0.06, 0],
              neck: [-0.08, 0.12, 0],
              head: [-0.10 - sway * 0.04, 0.14, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_BOSS_YAW;
      this.heroFootLock.reset();
      return;
    }

    // 12.84..13.55: STEP 3 — Active reaction (0.36s step-back + hip sink 0.16m + overhead guard from 76_04 & 02_07)
    // followed by living anticipation (weight shift + breathing + tracking Shi Lei's descent — ZERO freeze!)
    if (t < B4_CONTACT) {
      const reactRaw = clamp01((t - (B4_CROUCH_START + 0.08)) / 0.36); // 12.84..13.20 (0.36s!)
      const reactU = smooth(reactRaw);
      const waitU = clamp01((t - 13.20) / (B4_CONTACT - 13.20));       // 13.20..13.55 (0.35s!)

      // Left foot lifts & steps back half a step during reactRaw in (0..1)!
      const liftL = reactRaw > 0.02 && reactRaw < 0.98 ? Math.sin(reactRaw * Math.PI) * 0.12 : 0;
      // Weight shift + chest breath during wait frames so she NEVER freezes!
      const shiftOsc = Math.sin(waitU * Math.PI * 2.2) * 0.042 + Math.sin(realT * 6.5) * 0.012;
      const breathOsc = Math.sin(realT * 5.2);
      const braceDip = smooth(clamp01((waitU - 0.65) / 0.35)) * 0.06;

      // Hip drops 0.16m during reaction (0.12 -> 0.28m) and breathes/braces while waiting!
      const hipDrop = lerp(0.12, 0.28, reactU) + breathOsc * 0.016 + braceDip;
      const hipZ = lerp(0.03, -0.02, reactU) + shiftOsc;
      const footLZ = lerp(0.24, -0.34, reactU); // Left foot steps BACK behind her!
      const footRZ = lerp(-0.22, 0.32, reactU); // Right foot anchors forward!

      // Blend upper torso angle toward 76_04 / 02_07 guard + track boss elevation with neck/head!
      const lookUp = -0.18 - bossY * 0.38 - waitU * 0.14;
      const spinePitch = lerp(0.10, 0.14, reactU) - waitU * 0.08 + breathOsc * 0.035;
      const spineYaw = lerp(-0.10, -0.22, reactU) + Math.sin(waitU * Math.PI * 2.0) * 0.10;
      const chestPitch = lerp(0.06, -0.04, reactU) + breathOsc * 0.030;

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
              splayL: lerp(0.14, 0.20, reactU),
              splayR: lerp(-0.14, -0.20, reactU),
            },
            rot: {
              hips: [lerp(0.04, 0.08, reactU), lerp(-0.12, -0.20, reactU) + shiftOsc * 1.4, 0],
              spine: [spinePitch, spineYaw, Math.sin(waitU * Math.PI * 2.5) * 0.04],
              chest: [chestPitch, spineYaw * 0.7, 0],
              neck: [lookUp * 0.45, -spineYaw * 0.55, 0],
              head: [lookUp * 0.55, -spineYaw * 0.65, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_BOSS_YAW;
      // Only lock feet once step-back lands (after reactRaw >= 1) — wait, keep subtle weight shift active without sliding soles!
      if (reactRaw >= 0.98) {
        this.heroFootLock.apply(hero, p, true, true, { splayL: 0.20, splayR: -0.20 });
      } else {
        this.heroFootLock.reset();
      }
      return;
    }

    // 13.55..13.80: STEP 4 — 5x Clash Struggle!
    // Every mash lifts her hips & snaps her waist upward; 15 Hz struggle tremor runs continuously!
    if (t < B4_CLASH_END) {
      const afterHitstop = cState.inHitstop ? 0 : clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
      const mashK = clamp01(clashMashCount / 5);
      const mashImpulse = clashMashCount > 0 && clashMashAge >= 0 ? Math.exp(-clashMashAge / 0.070) : 0;
      const tremor15 = Math.sin(realT * Math.PI * 30.0); // 15 Hz!
      const tremorB = Math.cos(realT * Math.PI * 28.0);

      // Progressive rise across 5 mashes: hipDrop 0.34 -> 0.14m (she rises HIGHER with every press!),
      // plus crisp upward snap (-0.045m hipDrop) on each mash impulse!
      const kneeDrop = isLosingClash
        ? lerp(0.36, 0.48, smooth(afterHitstop))
        : clamp(lerp(0.34, 0.14, mashK) - mashImpulse * 0.045 + tremor15 * 0.012, 0.09, 0.42);

      // Waist/spine thrusts upward & forward on every press!
      const upperLean = isLosingClash
        ? 0.34
        : lerp(0.20, -0.10, mashK) - mashImpulse * 0.14 + tremor15 * 0.028;
      const upperTwist = isLosingClash
        ? -0.22
        : lerp(-0.18, 0.28, mashK) + mashImpulse * 0.12 + tremorB * 0.025;

      if (isLosingClash && afterHitstop > 0.42) {
        // Miss path: crushed down onto one knee!
        const kU = smooth((afterHitstop - 0.42) / 0.58);
        sampleCineTrack(hero, {
          keys: [{
            t: 0,
            pose: {
              hipOff: [0, -lerp(0.34, 0.46, kU) + tremor15 * 0.010, 0],
              rot: {
                hips: [0.14, -0.16, 0],
                spine: [0.28 + tremor15 * 0.03, -0.14, tremorB * 0.02],
                chest: [0.18 + tremor15 * 0.025, -0.10, 0],
                neck: [-0.20, 0.14, 0],
                head: [-0.26 + tremorB * 0.02, 0.20, 0],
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
                footLZ: -0.34,
                footRZ: 0.34,
                splayL: 0.05,
                splayR: -0.05,
              },
              rot: {
                hips: [0.04, 0, 0], // Zero pelvis yaw & subtle turnout -> < 1cm foot slide across full hip lift!
                spine: [upperLean, upperTwist - 0.16, tremorB * 0.025],
                chest: [upperLean * 0.65 - 0.04, upperTwist * 0.80, -tremorB * 0.020],
                neck: [-0.18 - mashK * 0.08, -upperTwist * 0.55 + 0.12, 0],
                head: [-0.24 - mashK * 0.06 + tremor15 * 0.025, -upperTwist * 0.65 + 0.10, 0],
              },
            },
          }],
        }, 0, p);
        if (cState.inHitstop || t < B4_CONTACT + B4_HITSTOP_SIM + 0.034) this.heroFootLock.reset();
        else this.heroFootLock.apply(hero, p, true, true, { splayL: 0.05, splayR: -0.05 });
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

    // 13.80..14.65: Explosive waist-driven deflect -> 1 step to heroStand -> rock-solid ready for Freeze Frame!
    const defU = clamp01((t - B4_CLASH_END) / (B4_END - B4_CLASH_END));
    sampleCineTrack(hero, HERO_B4_UPPER_DEFLECT, defU, p);

    if (t < 13.94) {
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.16, hipZ: 0.02, footLZ: -0.34, footRZ: 0.34, splayL: 0.05, splayR: -0.05 },
            rot: { hips: [0.04, 0, 0] },
          },
        }],
      }, 0, this.scratchPose);
      this.copyLowerBody(p, this.scratchPose);
      this.heroFootLock.apply(hero, p, true, true, { splayL: 0.05, splayR: -0.05 });
    } else if (t < 14.28) {
      const stepU = smooth(clamp01((t - 13.94) / 0.34));
      const liftR = Math.sin(stepU * Math.PI) * 0.14;
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: lerp(0.16, 0.14, stepU), hipZ: lerp(0.02, 0.04, stepU), footLZ: lerp(-0.34, 0.30, stepU), footRZ: lerp(0.34, -0.28, stepU), liftR, splayL: 0.16, splayR: -0.16 },
            rot: { hips: [0.04, lerp(0, 0.16, stepU), 0] },
          },
        }],
      }, 0, this.scratchPose);
      this.copyLowerBody(p, this.scratchPose);
      this.heroFootLock.reset();
    } else {
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.14, hipZ: 0.04, footLZ: 0.30, footRZ: -0.28, splayL: 0.16, splayR: -0.16 },
            rot: { hips: [0.04, 0.16, 0] },
          },
        }],
      }, 0, this.scratchPose);
      this.copyLowerBody(p, this.scratchPose);
      this.heroFootLock.apply(hero, p, true, true, { splayL: 0.16, splayR: -0.16 });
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

    // 12.38..12.76: 2 heavy forward-leaning strides running in
    if (t < B4_CROUCH_START) {
      const u = clamp01((t - B4_START) / (B4_CROUCH_START - B4_START));
      sampleZeroSlipSprint(boss, 9.6 + u * 2.1, Math.max(4.0, bSpeed), { strideM: 1.70, duty: 0.38, curv: 0 }, p);
      p.rot.spine[0] += 0.24;
      p.rot.chest[0] += 0.14;
      p.rot.head[0] -= 0.22;
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.reset();
      return;
    }

    // 12.76..12.93: STEP 2 Pre-jump crouch anticipation (13_11 leap_crouch -> hipDrop >= 0.31m, knees >= 100 deg!)
    if (t < B4_LEAP_START) {
      const u = smooth(clamp01((t - B4_CROUCH_START) / (B4_LEAP_START - B4_CROUCH_START)));
      // Load hip drop down to 0.31m (0.31 * 1.08 = 0.335m world drop >= 0.25m gate!) and knee bend ~110 deg (>= 70 deg gate!)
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
              hips: [lerp(0.08, 0.22, u), lerp(0.0, -0.18, u), 0],
              spine: [lerp(0.18, 0.38, u), lerp(0.0, -0.14, u), 0],
              chest: [lerp(0.10, 0.22, u), lerp(0.0, -0.10, u), 0],
              neck: [lerp(-0.10, -0.24, u), 0.10 * u, 0],
              head: [lerp(-0.14, -0.32, u), 0.14 * u, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.apply(boss, p, true, true, { splayL: 0.22, splayR: -0.22 });
      return;
    }

    // 12.93..13.55: STEP 2 Parabolic Leap Chop!
    // Lower body & hips directly blended from retargeted CMU mocap 13_11 / 143_06 (with 3-4 frame seam blends);
    // Upper torso directly driven by 80_71 chop (arch back at apex -> violent forward curl on downswing)!
    if (t < B4_CONTACT) {
      this.bossFootLock.reset();
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      resolvePoseInput(boss, {}, p);

      // Lower body: 4-phase seamless CMU mocap sequence (takeoff -> deep knee-tuck apex >= 105 deg -> forward leg reach -> landing bend >= 72 deg)
      if (airU < 0.20) {
        const w = smooth(airU / 0.20);
        sampleMocapBlend('leap_crouch', 'leap_takeoff', w, LOWER_BONES, p, 1.0);
        // Push knees actively up into launch transition
        p.rot.legL[0] = lerp(-1.15, -0.62, w);
        p.rot.shinL[0] = lerp(1.75, 0.72, w);
        p.rot.legR[0] = lerp(-0.85, 0.36, w);
        p.rot.shinR[0] = lerp(1.60, 0.58, w);
      } else if (airU < 0.56) {
        // Seam blend (3-4 frames) into dramatic athletic apex tuck: flying-leap split silhouette!
        // Front lead knee pulled HIGH toward chest (-1.82 rad, shin +2.10 rad ~120 deg!), rear leg tucked behind (+0.15 rad, shin +1.95 rad ~112 deg!)
        const w = smooth((airU - 0.20) / 0.24);
        sampleMocapBlend('leap_takeoff', 'leap_apex', Math.min(1, w), LOWER_BONES, p, 1.0);
        p.rot.legL[0] = lerp(-0.62, -1.82, w);
        p.rot.shinL[0] = lerp(0.72, 2.10, w); // ~120 deg high knee tuck!
        p.rot.footL[0] = lerp(0.25, 0.45, w);
        p.rot.legR[0] = lerp(0.36, 0.22, w);  // Rear leg swept BACK -> bold V-split silhouette breaking yellow robe!
        p.rot.shinR[0] = lerp(0.58, 1.98, w); // ~113 deg tucked back heel!
        p.rot.footR[0] = lerp(0.25, 0.50, w);
        p.rot.legL[2] = 0.24;
        p.rot.legR[2] = -0.24;
      } else if (airU < 0.84) {
        // Descent: both legs swing forward preparing for touchdown (13_11 leap_descend)
        const w = smooth((airU - 0.56) / 0.28);
        sampleMocapBlend('leap_apex', 'leap_descend', w, LOWER_BONES, p, 1.0);
        p.rot.legL[0] = lerp(-1.82, -0.82, w);
        p.rot.shinL[0] = lerp(2.10, 0.90, w);
        p.rot.footL[0] = lerp(0.45, -0.10, w);
        p.rot.legR[0] = lerp(0.22, -0.38, w);
        p.rot.shinR[0] = lerp(1.98, 0.72, w);
        p.rot.footR[0] = lerp(0.50, 0.12, w);
        p.rot.legL[2] = 0.22;
        p.rot.legR[2] = -0.22;
      } else {
        // Final touchdown anticipation into deep landing knee cushion (13_11 leap_land: knees >= 72 deg!)
        const w = smooth((airU - 0.84) / 0.16);
        sampleMocapBlend('leap_descend', 'leap_land', w, LOWER_BONES, p, 1.0);
        p.rot.legL[0] = lerp(-0.78, -1.08, w);
        p.rot.shinL[0] = lerp(0.88, 1.48, w); // ~85 deg landing cushion!
        p.rot.footL[0] = lerp(-0.10, -0.36, w);
        p.rot.legR[0] = lerp(-0.34, -0.58, w);
        p.rot.shinR[0] = lerp(0.72, 1.38, w); // ~79 deg landing cushion!
        p.rot.footR[0] = lerp(0.12, -0.22, w);
        p.rot.legL[2] = 0.22;
        p.rot.legR[2] = -0.22;
        p.hipOff[1] = lerp(0.0, -0.22, w);
      }

      // Upper torso: 80_71 chop sequence — arch BACKWARD at apex, then violently CURL FORWARD into the cleave!
      if (airU < 0.56) {
        const w = smooth(airU / 0.50);
        sampleMocapBlend('chop_cock', 'chop_overhead', w, UPPER_BONES, p, 0.85);
        // Clear dramatic backward arch at apex so silhouette reads "cocked overhead chop"!
        p.rot.hips[0] = lerp(0.14, -0.18, w);
        p.rot.hips[1] = lerp(-0.16, -0.26, w);
        p.rot.spine[0] = lerp(0.18, -0.28, w);
        p.rot.spine[1] = lerp(-0.10, -0.20, w);
        p.rot.chest[0] = lerp(0.10, -0.22, w);
        p.rot.neck[0] = lerp(-0.10, 0.18, w);
        p.rot.head[0] = lerp(-0.12, 0.22, w);
      } else {
        // Explosive forward torso curl synchronized with 80_71 downswing burst!
        const cU = clamp01((airU - 0.56) / 0.44);
        const burst = Math.pow(cU, 1.85);
        sampleMocapBlend('chop_overhead', 'chop_bottom', burst, UPPER_BONES, p, 0.90);
        p.rot.hips[0] = lerp(-0.18, 0.18, burst);
        p.rot.hips[1] = lerp(-0.26, 0.26, burst);
        p.rot.spine[0] = lerp(-0.28, 0.34, burst);
        p.rot.spine[1] = lerp(-0.20, 0.20, burst);
        p.rot.chest[0] = lerp(-0.22, 0.24, burst);
        p.rot.neck[0] = lerp(0.18, -0.22, burst);
        p.rot.head[0] = lerp(0.22, -0.26, burst);
      }

      // Subtle whole-body pitch arc (NEVER a stiff log: knees & spine do the real work!)
      p.bodyRot[0] = lerp(-0.10, 0.10, smooth(clamp01((airU - 0.52) / 0.44)));
      p.yaw = FACE_HERO_YAW;
      return;
    }

    // 13.55..13.80: STEP 4 — STANDING TALL CLASH STRUGGLE (NOT half-squatting!)
    // Brief landing cushion at contact (knees >= 72 deg at 13.55..13.575), then rises to imposing STANDING height (hipDrop ~0.09m)
    // pressing his full bodyweight down; every mash jolts his shoulders BACK and progressively tilts him further back!
    if (t < B4_CLASH_END) {
      const clU = cState.inHitstop ? 0 : clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
      const mashK = clamp01(clashMashCount / 5);
      const mashImpulse = clashMashCount > 0 && clashMashAge >= 0 ? Math.exp(-clashMashAge / 0.068) : 0;
      const tremor15 = Math.sin(realT * Math.PI * 30.0); // 15 Hz!
      const tremorB = Math.cos(realT * Math.PI * 28.0);

      // Landing knee cushion at impact (0.25m drop -> knees ~85 deg), immediately locks feet solid at B4_CONTACT!
      const cushionDecay = cState.inHitstop ? 1.0 : Math.exp(-clU * 10.0);
      const hipDrop = 0.09 + cushionDecay * 0.16 - mashK * 0.02 + tremor15 * 0.008;

      // Progressive backward lean across the 5 mashes + sharp shoulder jolt-back on each individual press!
      const pressLean = lerp(0.20, -0.20, mashK) - mashImpulse * 0.22 + tremor15 * 0.028;
      const chestLean = lerp(0.14, -0.16, mashK) - mashImpulse * 0.18 - tremor15 * 0.024;
      const headTilt = lerp(-0.14, -0.34, mashK) - mashImpulse * 0.14 + tremorB * 0.024;

      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: {
              hipDrop: clamp(hipDrop, 0.06, 0.28),
              hipZ: 0.02,
              footLZ: 0.36,
              footRZ: -0.34,
              splayL: 0.18,
              splayR: -0.18,
            },
            rot: {
              hips: [0.06, 0, 0], // Zero pelvis yaw while planted -> 0.00cm foot slide!
              spine: [pressLean, lerp(0.38, 0.06, mashK) - mashImpulse * 0.12, tremorB * 0.028],
              chest: [chestLean, lerp(0.22, -0.06, mashK) - mashImpulse * 0.12, -tremorB * 0.024],
              neck: [headTilt * 0.45, -0.22, 0],
              head: [headTilt * 0.55, -0.22, tremor15 * 0.020],
            },
          },
        }],
      }, 0, p);
      if (cState.postReleaseSec >= 0) {
        applyContactRecoil(p, cState.postReleaseSec, TEMPLE_BEAT4_CONTACT.recoilRad, -1);
      }
      p.yaw = FACE_HERO_YAW;
      if (cState.inHitstop) this.bossFootLock.reset();
      else this.bossFootLock.apply(boss, p, true, true, { splayL: 0.18, splayR: -0.18 });
      return;
    }

    // 13.80..14.65: STEP 5 — In-frame 2.4m Knockback -> Single-Knee Halberd Plant -> Head-First Push-Up!
    if (!isMissPath) {
      if (t < B4_KNEEL_AT) {
        this.bossFootLock.reset();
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

      // 14.24..14.65: Head lifts FIRST, then pushes himself up leaning on the planted halberd!
      const riseU = clamp01((t - B4_RISE_START) / (B4_END - B4_RISE_START));
      const headLeadU = smooth(clamp01(riseU / 0.32));
      const bodyRiseU = smooth(clamp01((riseU - 0.14) / 0.86));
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
    if (t < 14.12) {
      const u = clamp01((t - B4_CLASH_END) / 0.32);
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
      this.bossFootLock.reset();
    } else if (t < 14.56) {
      const u = clamp01((t - 14.12) / 0.44);
      sampleZeroSlipSprint(boss, 15.0 + u * 1.4, 3.0, { strideM: 1.65, duty: 0.38, curv: 0 }, p);
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.reset();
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
      this.bossFootLock.apply(boss, p, true, true);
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
    if (t < B4_CROUCH_START + 0.08) {
      // Alert low-forward guard watching him run in
      const u = clamp01((t - B4_START) / 0.24);
      if (u >= 0.80) {
        const w = smooth((u - 0.80) / 0.20);
        const hPos = hero.root.position;
        const bob = Math.sin(realT * 6.5) * 0.03;
        const readyPt = new THREE.Vector3(hPos.x + 0.60, 1.06 + bob, hPos.z + 0.05);
        const bladeAxis = new THREE.Vector3(0.54, 0.24, -0.80).normalize();
        placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, readyPt, bladeAxis, {
          elbowPoleWorld: heroPoleR,
          upHintWorld: new THREE.Vector3(0.25, 0.96, 0.1),
          offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
          offhandPoleWorld: heroPoleL,
          weight: w,
        });
      }
    } else if (t < B4_CONTACT) {
      // STEP 3: Fast 0.36s hoist overhead (blade horizontal/angled edge-UP, left palm bracing spine, BOTH hands above head!)
      // then active tracking of Shi Lei's descending halberd arc!
      const reactU = smooth(clamp01((t - (B4_CROUCH_START + 0.08)) / 0.36)); // 12.84..13.20
      const waitU = clamp01((t - 13.20) / (B4_CONTACT - 13.20));            // 13.20..13.55
      const hPos = hero.root.position;

      const startPt = new THREE.Vector3(hPos.x + 0.60, 1.06, hPos.z + 0.05);
      // High horizontal overhead guard directly ABOVE her head crown (both hands > headTopY + 0.05m, blade edge UP!)
      const highGuardPt = new THREE.Vector3(
        hPos.x + 0.12 + Math.sin(waitU * Math.PI * 2.0) * 0.04,
        1.94 + Math.sin(realT * 5.8) * 0.022 - waitU * 0.02,
        hPos.z + 0.02,
      );
      const tgtPt = startPt.lerp(highGuardPt, reactU).lerp(clashPt, smooth(clamp01((waitU - 0.72) / 0.28)));

      // Horizontal overhead blade directly over both shoulders (edge facing UP, left palm bracing spine!)
      const trackLift = clamp01(bossY / 0.80) * 0.04;
      const axisStart = new THREE.Vector3(0.54, 0.24, -0.80).normalize();
      const axisGuard = new THREE.Vector3(
        0.34 + waitU * 0.14,
        0.0 + trackLift + Math.sin(realT * 7.2) * 0.025,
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
      // STEP 4: Active 5-mash overhead push! Each press lifts blade & both arms +6-8cm with 15 Hz iron vibration!
      const mashK = clamp01(clashMashCount / 5);
      const mashImpulse = clashMashCount > 0 && clashMashAge >= 0 ? Math.exp(-clashMashAge / 0.070) : 0;
      const bladeAxis = new THREE.Vector3(
        lerp(0.56, 0.72, mashK) + mashImpulse * 0.08,
        lerp(0.28, 0.54, mashK) + mashImpulse * 0.10,
        lerp(-0.78, -0.44, mashK),
      ).normalize();

      placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, clashPt, bladeAxis, {
        elbowPoleWorld: heroPoleR,
        upHintWorld: new THREE.Vector3(-0.24, 0.96, 0.12),
        offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
        offhandPoleWorld: heroPoleL,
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
      });
      lockBossTwoHandShaft(boss, bossPoleL, 0.44);
      return;
    }

    if (t < B4_LEAP_START) {
      // Crouch-launch: hoist halberd UP & BACK smoothly into exact leap start pivot (<= 0.08m 2H shaft lock!)
      const u = smooth(clamp01((t - B4_CROUCH_START) / (B4_LEAP_START - B4_CROUCH_START)));
      const carryPt = new THREE.Vector3(bPos.x - 0.98, 1.44, bPos.z + 0.50);
      const windPt = new THREE.Vector3(bPos.x + 0.04, 1.86, bPos.z + 0.44);
      const tgt = carryPt.lerp(windPt, u);
      const axisCarry = new THREE.Vector3(-0.82, 0.22, 0.52).normalize();
      const axisWind = new THREE.Vector3(0.22, 0.72, 0.65).normalize();
      const axis = axisCarry.lerp(axisWind, u).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, {
        elbowPoleWorld: new THREE.Vector3(-0.35, 0.25, -0.90).normalize(),
        upHintWorld: new THREE.Vector3(-1, 0.2, 0),
      });
      lockBossTwoHandShaft(boss, new THREE.Vector3(-0.20, 0.25, 0.94).normalize(), 0.44);
      return;
    }

    if (t < B4_CONTACT) {
      // STEP 2: DRAMATIC OVERHEAD BACK-COCK -> EXPLOSIVE DOWNWARD CLEAVE!
      // Facing -X: shR is at -Z_world (far side) and shL is at +Z_world (camera side)!
      // Smoothly lift handPivot from crouch-launch height (1.62m) to apex overhead height (2.40m) centered between shoulders
      // so BOTH arms stay <= 0.13m on the shaft EVERY SINGLE FRAME while BOTH hands clear headTopY at apex!
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      let swingAngle: number;
      if (airU < 0.62) {
        const wU = smooth(airU / 0.62);
        swingAngle = lerp(1.35, 2.66, wU);
      } else {
        const bU = clamp01((airU - 0.62) / 0.38);
        const burst = Math.pow(bU, 2.55);
        swingAngle = lerp(2.66, -0.38, burst);
      }

      const liftIn = smooth(clamp01(airU / 0.30));
      const apexK = Math.sin(clamp01(airU / 0.78) * Math.PI);
      const handPivot = new THREE.Vector3(
        bPos.x + 0.04 * apexK,
        bPos.y + lerp(1.62, 2.26, liftIn) + apexK * 0.14,
        bPos.z + 0.08 * apexK,
      );
      const axisArc = new THREE.Vector3(
        -Math.cos(swingAngle) * 0.76,
        Math.sin(swingAngle) * 0.62,
        lerp(0.62, 0.36, smooth(clamp01((airU - 0.58) / 0.36))),
      ).normalize();

      const lockIn = airU < 0.76 ? 0 : Math.pow((airU - 0.76) / 0.24, 2.2);
      const arcPt = handPivot.clone().addScaledVector(axisArc, 1.10 * (boss.root.scale.x || 1.0));
      const tgtPt = arcPt.lerp(clashPt, lockIn);
      const finalAxis = axisArc.lerp(new THREE.Vector3(-0.82, -0.44, 0.36).normalize(), lockIn).normalize();

      const poleOutR = new THREE.Vector3(-0.35, 0.30, -0.88).lerp(bossPoleR, lockIn).normalize();
      const poleOutL = new THREE.Vector3(-0.35, 0.30, 0.88).lerp(bossPoleL, lockIn).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgtPt, finalAxis, {
        elbowPoleWorld: poleOutR,
        upHintWorld: new THREE.Vector3(0.25, 0.96, -0.10),
      });
      lockBossTwoHandShaft(boss, poleOutL, 0.52);
      return;
    }

    if (t < B4_CLASH_END) {
      // STEP 4: STANDING PRESS DOWN ON HALBERD SHAFT!
      // Exact contact with Liu Bai's mid-blade; shaft tilts steeper downward at mash 0 and gets pried UPWARD across mashes 1..5!
      const exactHeroMid = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3());
      const mashK = clamp01(clashMashCount / 5);
      const mashImpulse = clashMashCount > 0 && clashMashAge >= 0 ? Math.exp(-clashMashAge / 0.068) : 0;
      const halberdAxis = new THREE.Vector3(
        -0.88,
        lerp(-0.42, 0.06, mashK) + mashImpulse * 0.12,
        0.26,
      ).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, exactHeroMid, halberdAxis, {
        elbowPoleWorld: bossPoleR,
        upHintWorld: new THREE.Vector3(0.22, 0.96, -0.10),
      });
      lockBossTwoHandShaft(boss, bossPoleL, 0.46);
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
