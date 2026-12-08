// Temple Beat 4 Fight Choreography ("破庙第四拍：助跑 -> 起跳 -> 腾空劈下 -> 接触顿帧 -> 五连拼刀 -> 掀开震退 -> 撑戟起身")
// Driven exclusively by fightChoreo.ts (2-bone world Arm IK, 2H halberd lock, exact weapon-point contact,
// actor-only 3-4 frame hitstop, reverse wrist->elbow->shoulder recoil, torso capsule separation, foot-plant lock)
// and CMU mocap timing rhythms from fightPoses.ts.
// Scope: strictly shiftT in [12.38, 14.65) — Beats 1..3 and Freeze Frame (14.65..15.90) are untouched!
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import {
  type CineActorController,
  type CinePose,
  createZeroPose,
  sampleCineTrack,
  sampleZeroSlipSprint,
  applyBreathOverlay,
  type CineTrack,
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
  evalParabolicLeap,
  applyWeightedHitOverlay,
  applyBossAliveStance,
  FootPlantLock,
  STRIKE_WAVE_STAGGER,
  getWeaponAnchorWorld,
} from './fightChoreo';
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
export const B4_START = 12.38;         // Start of Shi Lei's 2-stride run-up (~6m away)
export const B4_CROUCH_START = 12.78;  // 0.40s run-up -> 0.15s crouch-launch anticipation
export const B4_LEAP_START = 12.93;    // 0.62s true parabolic leap (0.6..0.8s!)
export const B4_CONTACT = 13.55;       // Exact contact frame (matches temple_clash_mash QTE trigger at 13.55s!)
export const B4_HITSTOP_SIM = 0.038;   // 0.038s sim @ 0.30x slowScale = 0.127s real = 3.8 frames @ 30fps!
export const B4_CLASH_END = 13.80;     // End of 5x clash mash -> explosive deflect!
export const B4_KNEEL_AT = 14.18;      // End of 3m flight/skid -> right knee hits flagstones
export const B4_RISE_START = 14.26;    // Begin 0.39s head-first push-up on halberd
export const B4_END = 14.65;           // Hand off seamlessly to T_FREEZE_START = 14.65s

/** Declarative contact record for Temple Beat 4 blade-vs-halberd clash. */
export const TEMPLE_BEAT4_CONTACT: FightContactRecord = {
  id: 'temple_beat4_clash',
  at: B4_CONTACT,
  hitstopSec: B4_HITSTOP_SIM,
  kind: 'clash',
  attackerPoint: WEAPON_ANCHORS.shileiHalberdClash, // halberd shaft 0.3m below head
  defenderPoint: WEAPON_ANCHORS.liubaiBladeMid,     // katana mid-blade
  contactWorld: [-1.28, 1.48, 0.16],
  recoilRad: 0.14, // ~8 deg reverse wave (wrist -> elbow -> shoulder)
};

// ------------------------------------------------------------------ Anchor Coordinates (aligned with Shot 6A side-profile camera)
const HERO_GUARD_X = -1.86;
const HERO_GUARD_Z = 0.28;
const HERO_SKID_X = -2.02;  // 0.16m backward foot skid on heavy impact absorption!
const HERO_SKID_Z = 0.33;

const BOSS_RUN_START_X = 3.92; // ~5.9m from Hero!
const BOSS_RUN_START_Z = -1.00;
const BOSS_LAUNCH_X = 1.76;
const BOSS_LAUNCH_Z = -0.40;
const BOSS_LAND_X = -0.36;    // Lands firmly ~1.68m center-to-center (~1.2m foot gap) in front of Hero!
const BOSS_LAND_Z = -0.10;
const BOSS_MISS_BACK_X = 1.12; // Miss knockback: ~1.52m back, stays standing (no kneel)
const BOSS_MISS_BACK_Z = -0.56;

const [HERO_STAND_X, HERO_STAND_Z] = P2_TEMPLE_CLIFF_LAYOUT.heroStand; // [-2.6, 0.6]
const [BOSS_STAND_X, BOSS_STAND_Z] = P2_TEMPLE_CLIFF_LAYOUT.bossStand; // [ 2.6, -1.0]

const FACE_BOSS_YAW = Math.atan2(BOSS_STAND_X - HERO_STAND_X, BOSS_STAND_Z - HERO_STAND_Z);
const FACE_HERO_YAW = Math.atan2(HERO_STAND_X - BOSS_STAND_X, HERO_STAND_Z - BOSS_STAND_Z);

// ------------------------------------------------------------------ Dynamic World Clash Point
/**
 * Exact 3D world point where Liu Bai's mid-blade catches Shi Lei's halberd shaft.
 * - Full hit: ratchets UP +6cm on every mash (1..5), driving his halberd higher until the 5th shove!
 * - Miss (0 mashes): Shi Lei's weight crushes the clash down from 1.46m -> 1.02m near her shoulder!
 */
export function getTempleBeat4ClashPoint(shiftT: number, clashMashCount: number, out = new THREE.Vector3()): THREE.Vector3 {
  const afterContact = clamp01((shiftT - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
  const mashNorm = clamp01(clashMashCount / 5);
  // Base impact height = 1.46m; each mash lifts +0.06m (up to +0.30m); unopposed boss pressure pushes down -0.44m!
  const bossPress = afterContact * (1 - mashNorm) * 0.44;
  const heroLift = clashMashCount * 0.062;
  const y = clamp(1.46 + heroLift - bossPress, 1.02, 1.78);
  // X shifts slightly toward Shi Lei as she pushes back (+0.14m), or back toward her shoulder on miss (-0.16m)
  const x = -1.28 + mashNorm * 0.14 - bossPress * 0.36;
  const z = 0.18 - mashNorm * 0.04;
  return out.set(x, y, z);
}

// ------------------------------------------------------------------ Hero Tracks (Body/Legs/Torso — Arms solved via 2-bone World IK during guard/clash!)

const HERO_B4_DEFLECT_TRACK: CineTrack = {
  stagger: STRIKE_WAVE_STAGGER, // Hips twist FIRST -> torso -> shoulders -> arms -> katana whips through arc!
  keys: [
    {
      t: 0.0, // Coiled at top of clash ready to explode through hips!
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.06, footLZ: 0.38, footRZ: -0.34, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.10, -0.26, 0], spine: [0.14, -0.20, 0], chest: [0.08, -0.14, 0],
          neck: [-0.12, 0.18, 0], head: [-0.14, 0.22, 0],
          armR: [-1.85, 0.25, -0.35], foreR: [-0.45, 0, 0],
          armL: [-1.65, -0.20, 0.32], foreL: [-0.45, 0, 0],
        },
        bladeAim: [0.75, 0.35, 0.55],
      },
    },
    {
      t: 0.26, // Explosive hip-driven outward shove!
      pose: {
        ground: { hipDrop: 0.16, hipZ: 0.16, footLZ: 0.42, footRZ: -0.32, toeR: 0.32, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [-0.06, 0.48, 0], spine: [-0.10, 0.44, 0.06], chest: [-0.08, 0.36, 0.05],
          neck: [-0.06, -0.36, 0], head: [-0.08, -0.38, 0],
          armR: [-1.30, 0.65, -0.62], foreR: [-0.16, 0, 0],
          armL: [-0.68, -0.36, 0.58], foreL: [-0.48, 0, 0],
        },
        bladeAim: [0.22, 0.92, -0.45],
      },
    },
    {
      t: 0.62, // Wide follow-through arc sweeping blade outward-downward
      pose: {
        ground: { hipDrop: 0.15, hipZ: 0.08, footLZ: 0.34, footRZ: -0.30, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.02, 0.34, 0], spine: [0.04, 0.26, 0.02], chest: [0.02, 0.20, 0],
          neck: [-0.06, -0.22, 0], head: [-0.08, -0.26, 0],
          armR: [-0.18, 0.32, -0.56], foreR: [-0.20, 0, 0],
          armL: [-0.44, 0.20, 0.42], foreL: [-0.62, 0, 0],
        },
        bladeAim: [-0.55, 0.64, -0.10],
      },
    },
    {
      t: 1.0, // Poised settle: katana tip angled diagonally toward flagstones (matches HERO_FREEZE_PROFILE_TRACK!)
      pose: {
        ground: { hipDrop: 0.14, hipZ: 0.04, footLZ: 0.30, footRZ: -0.28, splayL: 0.16, splayR: -0.16 },
        rot: {
          hips: [0.04, 0.16, 0], spine: [0.06, 0.10, 0], chest: [0.04, 0.08, 0],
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
/**
 * Lock Shi Lei's left fist onto the halberd shaft at the closest comfortable reach point
 * in z ∈ [+0.26, +0.48] so BOTH fists ALWAYS grip the wooden shaft with zero detachment!
 */
function lockBossTwoHandShaft(boss: BattleActor, elbowPoleW: THREE.Vector3, preferredZ = 0.38) {
  boss.root.updateMatrixWorld(true);
  const armL = boss.bones.armL;
  const foreL = boss.bones.foreL;
  const handL = boss.bones.handL;
  const weapon = boss.bones.weapon;
  if (!armL || !foreL || !handL || !weapon) return;

  const scale = boss.root.scale.x || 1.0;
  const maxReach = (foreL.position.length() + handL.position.length()) * scale * 0.94;
  const shW = armL.getWorldPosition(new THREE.Vector3());

  // Sample shaft segment [-0.46..+0.52] to find a grip point closest to preferredZ that is comfortably within shL's reach!
  let bestZ = preferredZ;
  let bestScore = 1e9;
  const tmp = new THREE.Vector3();
  for (let z = -0.42; z <= 0.52; z += 0.04) {
    if (Math.abs(z) < 0.20) continue; // keep distinct two-hand grip spread away from right fist at z=0!
    tmp.set(0, 0, z);
    weapon.localToWorld(tmp);
    const d = tmp.distanceTo(shW);
    const over = Math.max(0, d - maxReach);
    const score = over * 20.0 + Math.abs(z - preferredZ) * 0.5;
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
  private heroFootLock = new FootPlantLock();
  private bossFootLock = new FootPlantLock();
  private skidDustMask = 0;

  reset() {
    this.heroFootLock.reset();
    this.bossFootLock.reset();
    this.skidDustMask = 0;
  }

  /** Returns true if Beat 4 owns the current shiftT ([12.38, 14.65)). */
  owns(shiftT: number): boolean {
    return shiftT >= B4_START && shiftT < B4_END;
  }

  /**
   * Compute both Hero and Boss positions, body/leg/torso poses, 2-bone world Arm IK,
   * exact blade-vs-halberd contact placement, 2-hand halberd lock, and torso capsule separation.
   */
  apply(
    hero: BattleActor,
    boss: BattleActor,
    heroCtrl: CineActorController,
    bossCtrl: CineActorController,
    shiftT: number,
    clashMashCount: number,
    hurtTimer: number,
    instant: boolean,
    outHeroAnchor: THREE.Vector3,
    outBossPos?: THREE.Vector3 | null,
  ): { heroX: number; heroY: number; heroZ: number; heroYaw: number; heroSpeed: number; heroAirborne: boolean; bossX: number; bossY: number; bossZ: number } {
    // 1. Evaluate actor-only hitstop clock (camera keeps advancing while actors freeze 3-4 frames at contact!)
    const cState = evalActorHitstopClock(shiftT, [TEMPLE_BEAT4_CONTACT]);
    const t = shiftT;
    const isMissPath = t >= B4_CLASH_END && clashMashCount < 5;
    const isLosingClash = t >= B4_CONTACT + B4_HITSTOP_SIM + 0.04 && clashMashCount === 0;

    // 2. Compute Hero & Boss root coordinates + airborne Y
    let hx = HERO_GUARD_X, hy = 0, hz = HERO_GUARD_Z, hyaw = FACE_BOSS_YAW, hSpeed = 0;
    let bx = BOSS_LAND_X, by = 0, bz = BOSS_LAND_Z, byaw = FACE_HERO_YAW, bSpeed = 0;
    let bAirborne = false;

    // ---- HERO ROOT TRAJECTORY ----
    if (t < B4_CROUCH_START) {
      // Finish closing stride into guard mark (-2.08, 0.37) -> (-1.86, 0.28) then plant solid!
      const u = clamp01((t - B4_START) / 0.24);
      const s = smooth(u);
      hx = lerp(-2.12, HERO_GUARD_X, s);
      hz = lerp(0.38, HERO_GUARD_Z, s);
      hSpeed = u < 1 ? 1.4 : 0;
    } else if (t < B4_CONTACT) {
      // Planted rock-solid in low coiled guard stance watching him leap!
      hx = HERO_GUARD_X;
      hz = HERO_GUARD_Z;
      hSpeed = 0;
    } else if (t < B4_CLASH_END) {
      // Heavy impact absorption: 0.16m backward foot skid right after hitstop, then planted solid!
      const skidU = cState.inHitstop ? 0 : smooth(clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / 0.055));
      hx = lerp(HERO_GUARD_X, HERO_SKID_X, skidU);
      hz = lerp(HERO_GUARD_Z, HERO_SKID_Z, skidU);
      hSpeed = 0;
    } else if (t < 13.96) {
      // Explosive hip-driven deflect held firmly on planted feet
      hx = HERO_SKID_X;
      hz = HERO_SKID_Z;
      hSpeed = 0;
    } else if (t < 14.32) {
      // One crisp recovery step back onto heroStand (-2.6, 0.6)
      const u = smooth(clamp01((t - 13.96) / 0.36));
      hx = lerp(HERO_SKID_X, HERO_STAND_X, u);
      hz = lerp(HERO_SKID_Z, HERO_STAND_Z, u);
      hSpeed = 1.8;
    } else {
      // Planted rock-solid at heroStand ready for Freeze Frame!
      hx = HERO_STAND_X;
      hz = HERO_STAND_Z;
      hSpeed = 0;
    }

    // ---- BOSS ROOT TRAJECTORY ----
    if (t < B4_CROUCH_START) {
      // 0.40s heavy 2-stride run-up from ~6m away!
      const u = clamp01((t - B4_START) / (B4_CROUCH_START - B4_START));
      const s = smooth(u);
      bx = lerp(BOSS_RUN_START_X, BOSS_LAUNCH_X, s);
      bz = lerp(BOSS_RUN_START_Z, BOSS_LAUNCH_Z, s);
      bSpeed = 5.6;
    } else if (t < B4_LEAP_START) {
      // 0.15s planted crouch-launch anticipation (zero slide!)
      bx = BOSS_LAUNCH_X;
      bz = BOSS_LAUNCH_Z;
      bSpeed = 0;
    } else if (t < B4_CONTACT) {
      // 0.62s true gravity parabolic leap!
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      const jump = evalParabolicLeap(airU, 1.32);
      bx = lerp(BOSS_LAUNCH_X, BOSS_LAND_X, airU);
      by = jump.y;
      bz = lerp(BOSS_LAUNCH_Z, BOSS_LAND_Z, airU);
      bAirborne = airU > 0.03 && airU < 0.97;
      bSpeed = 3.5;
    } else if (t < B4_CLASH_END) {
      // Landed firmly in front of Hero (~1.68m center-to-center) — ZERO foot slide!
      bx = BOSS_LAND_X;
      by = 0;
      bz = BOSS_LAND_Z;
      bSpeed = 0;
    } else if (!isMissPath) {
      // FULL HIT: Blasted ~3.0m back to bossStand (+2.6, -1.0) with brief air lift -> skid -> one knee!
      if (t < B4_KNEEL_AT) {
        const u = clamp01((t - B4_CLASH_END) / (B4_KNEEL_AT - B4_CLASH_END));
        // Fast launch deceleration curve: covers 82% of distance in flight, last 18% skidding on boots!
        const s = 1 - Math.pow(1 - u, 2.35);
        bx = lerp(BOSS_LAND_X, BOSS_STAND_X, s);
        bz = lerp(BOSS_LAND_Z, BOSS_STAND_Z, s);
        // Feet lift briefly during initial knockback (u in 0.05..0.52), then touchdown & skid!
        const hopU = u > 0.04 && u < 0.54 ? (u - 0.04) / 0.50 : 0;
        by = hopU > 0 ? 4.0 * 0.22 * hopU * (1 - hopU) : 0;
        bAirborne = by > 0.03;
        bSpeed = 8.0 * (1 - u);
        // Kick up skid dust clouds on touchdown & skid!
        if (!instant && u >= 0.52 && !(this.skidDustMask & 1)) {
          this.skidDustMask |= 1;
          dustBlocks(new THREE.Vector3(bx, 0.06, bz), 10);
        }
        if (!instant && u >= 0.78 && !(this.skidDustMask & 2)) {
          this.skidDustMask |= 2;
          dustBlocks(new THREE.Vector3(bx, 0.06, bz), 12);
        }
      } else {
        // Planted at bossStand (+2.6, -1.0) kneeling -> pushing up!
        bx = BOSS_STAND_X;
        by = 0;
        bz = BOSS_STAND_Z;
        bSpeed = 0;
      }
    } else {
      // MISS PATH: Still deflected, but only knocked back ~1.5m (no kneel!), then strides back to bossStand!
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
        bx = lerp(BOSS_MISS_BACK_X, BOSS_STAND_X, u);
        bz = lerp(BOSS_MISS_BACK_Z, BOSS_STAND_Z, u);
        bSpeed = 3.5;
      } else {
        bx = BOSS_STAND_X;
        bz = BOSS_STAND_Z;
        bSpeed = 0;
      }
    }

    // Place actor roots cleanly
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

    // 3. Author Hero Base Pose (Legs/Torso/Head + Stance)
    this.buildHeroBodyPose(hero, t, cState, clashMashCount, isMissPath, isLosingClash, hurtTimer);

    // 4. Author Boss Base Pose (Legs/Torso/Head + Parabolic Tuck->Extend + Knockback/Kneel/Rise)
    this.buildBossBodyPose(boss, t, cState, isMissPath, bSpeed);

    // Apply body/leg/torso poses through CineActorController (preserves smooth cloth/ribbon physics!)
    const blendFast = cState.inHitstop ? 0.001 : 0.045;
    heroCtrl.apply(hero, t < B4_CONTACT ? 'b4_h_guard' : t < B4_CLASH_END ? 'b4_h_clash' : 'b4_h_deflect', this.heroWork, t, {
      blendDur: blendFast,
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
      blendDur: blendFast,
      exitWeight: 1.0,
      instant: instant || cState.inHitstop,
      clothEnv: {
        wind: new THREE.Vector3(1.2, bAirborne ? -2.2 : -0.5, 1.8),
        updraft: bAirborne ? 1.5 : 0.5,
        airborne: bAirborne,
        gustAmp: 1.0,
      },
    });

    // 5. Hard Torso Capsule Separation Guard (guarantees 0 frames < 0.70m, keeping clear weapon gap!)
    enforceTorsoSeparation(hero, boss, 1.32, 0.65);

    // Sync positions after any capsule correction
    hx = hero.root.position.x;
    hz = hero.root.position.z;
    bx = boss.root.position.x;
    bz = boss.root.position.z;

    // 6. World-Space 2-Bone Arm IK, Exact Weapon-Point Contact & 2-Hand Halberd Lock!
    this.solveWeaponsAndHandsIK(hero, boss, t, cState, clashMashCount, isMissPath);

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
    isMissPath: boolean,
    isLosingClash: boolean,
    hurtTimer: number,
  ) {
    const p = this.heroWork;
    const setZero = () => {
      const z = createZeroPose();
      p.bodyPos = z.bodyPos; p.bodyRot = z.bodyRot; p.hipOff = z.hipOff;
      p.yaw = FACE_BOSS_YAW; p.bladeAim = z.bladeAim; p.bladeAimW = 0;
      p.rot = z.rot;
    };

    if (t < B4_CROUCH_START) {
      const u = clamp01((t - B4_START) / 0.24);
      if (u < 0.92) {
        sampleZeroSlipSprint(hero, 23.6 + u * 0.4, 2.2, { strideM: 1.65, duty: 0.36, curv: 0 }, p);
        p.yaw = FACE_BOSS_YAW;
        this.heroFootLock.reset();
        return;
      }
      // Drop into low combat stance (left foot forward, rear knee bent, eyes locked on Shi Lei!)
      setZero();
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.22, hipZ: 0.04, footLZ: 0.34, footRZ: -0.32, splayL: 0.16, splayR: -0.16 },
            rot: {
              hips: [0.06, -0.22, 0], spine: [0.16, -0.14, 0], chest: [0.08, -0.10, 0],
              neck: [-0.10, 0.16, 0], head: [-0.14, 0.24, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_BOSS_YAW;
      this.heroFootLock.apply(hero, p, true, true);
      applyBreathOverlay(p, t, { amp: 0.7 });
      return;
    }

    if (t < B4_CONTACT) {
      // Crouch-prep -> deep braced guard tracking Shi Lei's aerial leap overhead!
      const prepU = clamp01((t - B4_CROUCH_START) / (B4_CONTACT - B4_CROUCH_START));
      const hipDrop = lerp(0.22, 0.30, smooth(prepU));
      const headPitch = lerp(-0.14, -0.38, smooth(prepU)); // looks UP tracking his leap!
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop, hipZ: 0.04, footLZ: 0.38, footRZ: -0.34, splayL: 0.18, splayR: -0.18 },
            rot: {
              hips: [0.10, -0.24, 0], spine: [0.18, -0.16, 0], chest: [0.10, -0.12, 0],
              neck: [headPitch * 0.4, 0.16, 0], head: [headPitch * 0.6, 0.24, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_BOSS_YAW;
      this.heroFootLock.apply(hero, p, true, true);
      applyBreathOverlay(p, t, { amp: 0.55 });
      return;
    }

    if (t < B4_CLASH_END) {
      // Contact impact drop (-0.20m extra knee sink -> 0.44m!) then push UP with each mash OR drop to ONE KNEE on miss!
      const afterHitstop = cState.inHitstop ? 0 : clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
      const mashK = clamp01(clashMashCount / 5);
      // On hit: deep impact buckle (0.44m) then drives upward as mash climbs (0.44 -> 0.24m)!
      // On miss: crushed down onto right knee (hipDrop 0.44 -> 0.50m)!
      const kneeDrop = isLosingClash
        ? lerp(0.42, 0.50, smooth(afterHitstop))
        : lerp(0.44, 0.24, mashK * 0.85 + afterHitstop * 0.15);

      const torsoTwist = isLosingClash ? -0.24 : lerp(-0.22, 0.18, mashK);
      const torsoLean = isLosingClash ? 0.34 : lerp(0.22, 0.10, mashK);

      if (isLosingClash && afterHitstop > 0.45) {
        // Explicit one-knee pin pose on miss!
        const kU = smooth((afterHitstop - 0.45) / 0.55);
        sampleCineTrack(hero, {
          keys: [{
            t: 0,
            pose: {
              hipOff: [0, -lerp(0.36, 0.46, kU), 0],
              rot: {
                hips: [0.18, -0.22, 0], spine: [0.28, -0.14, 0], chest: [0.18, -0.10, 0],
                neck: [-0.20, 0.14, 0], head: [-0.26, 0.20, 0],
                legL: [-1.18, 0, 0.16], shinL: [1.52, 0, 0], footL: [-0.34, 0, 0],
                legR: [0.45 * kU, 0, -0.16], shinR: [1.55 * kU + 0.55 * (1 - kU), 0, 0], footR: [0.35, 0, 0],
              },
            },
          }],
        }, 0, p);
      } else {
        sampleCineTrack(hero, {
          keys: [{
            t: 0,
            pose: {
              ground: { hipDrop: kneeDrop, hipZ: lerp(-0.04, 0.12, mashK), footLZ: 0.40, footRZ: -0.36, splayL: 0.20, splayR: -0.20 },
              rot: {
                hips: [0.12, torsoTwist, 0], spine: [torsoLean, torsoTwist * 0.8, 0], chest: [0.10, torsoTwist * 0.6, 0],
                neck: [-0.14, -torsoTwist * 0.6, 0], head: [-0.22, -torsoTwist * 0.7, 0],
              },
            },
          }],
        }, 0, p);
        // Reset foot lock during the 0.055s impact skid, then lock rock-solid!
        if (!cState.inHitstop && afterHitstop < 0.26) this.heroFootLock.reset();
        else this.heroFootLock.apply(hero, p, true, true);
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

    // 13.80..14.65: Explosive waist-driven deflect -> follow-through arc -> poised stand at heroStand!
    const defU = clamp01((t - B4_CLASH_END) / (B4_END - B4_CLASH_END));
    if (t >= 13.96 && t < 14.32) {
      // Crisp backward recovery step onto heroStand while upper body finishes katana follow-through!
      sampleCineTrack(hero, HERO_B4_DEFLECT_TRACK, defU, p);
      const stepU = clamp01((t - 13.96) / 0.36);
      const liftR = Math.sin(stepU * Math.PI) * 0.14;
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.18, hipZ: 0.04, footLZ: lerp(0.36, 0.30, stepU), footRZ: lerp(-0.34, -0.28, stepU), liftR, splayL: 0.16, splayR: -0.16 },
          },
        }],
      }, 0, this.bossWork); // borrow temp just for leg IK
      p.hipOff[1] = this.bossWork.hipOff[1];
      p.rot.legL = [...this.bossWork.rot.legL]; p.rot.shinL = [...this.bossWork.rot.shinL]; p.rot.footL = [...this.bossWork.rot.footL];
      p.rot.legR = [...this.bossWork.rot.legR]; p.rot.shinR = [...this.bossWork.rot.shinR]; p.rot.footR = [...this.bossWork.rot.footR];
      this.heroFootLock.reset();
    } else {
      sampleCineTrack(hero, HERO_B4_DEFLECT_TRACK, defU, p);
      if (t >= 14.32) this.heroFootLock.apply(hero, p, true, true);
    }
    if (isMissPath && defU < 0.25) {
      // Rising from one knee on miss shove
      p.hipOff[1] -= (1 - defU / 0.25) * 0.22;
    }
    p.yaw = FACE_BOSS_YAW;
    applyBreathOverlay(p, t, { amp: 0.65 });
  }

  private buildBossBodyPose(
    boss: BattleActor,
    t: number,
    cState: ReturnType<typeof evalActorHitstopClock>,
    isMissPath: boolean,
    bSpeed: number,
  ) {
    const p = this.bossWork;

    if (t < B4_CROUCH_START) {
      // Heavy 2-stride run-up: strong forward lean, stomping footsteps!
      const u = clamp01((t - B4_START) / (B4_CROUCH_START - B4_START));
      sampleZeroSlipSprint(boss, 9.6 + u * 2.25, Math.max(4.2, bSpeed), { strideM: 1.80, duty: 0.38, curv: 0 }, p);
      p.rot.spine[0] += 0.24;
      p.rot.chest[0] += 0.14;
      p.rot.head[0] -= 0.24;
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.reset();
      return;
    }

    if (t < B4_LEAP_START) {
      // 0.15s deep crouch-launch anticipation (inspired by CMU 02_04 & 143_06!)
      const u = smooth(clamp01((t - B4_CROUCH_START) / (B4_LEAP_START - B4_CROUCH_START)));
      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: lerp(0.14, 0.34, u), hipZ: -0.06, footLZ: 0.34, footRZ: -0.32, splayL: 0.20, splayR: -0.20 },
            rot: {
              hips: [0.16 * u, -0.22 * u, 0],
              spine: [0.32 * u, -0.18 * u, 0],
              chest: [0.18 * u, -0.12 * u, 0],
              neck: [-0.18 * u, 0.12 * u, 0],
              head: [-0.24 * u, 0.16 * u, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.apply(boss, p, true, true);
      return;
    }

    if (t < B4_CONTACT) {
      // 0.62s true parabolic leap:
      //   0.00..0.45: knees TUCK high, torso arches BACK coiling halberd overhead!
      //   0.45..0.72: apex hang -> legs UNFOLD extending toward ground, hips lead forward turn!
      //   0.72..1.00: EXPLOSIVE downward crunch!
      this.bossFootLock.reset();
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      const jump = evalParabolicLeap(airU, 1.32);
      const chopU = airU < 0.72 ? 0 : Math.pow((airU - 0.72) / 0.28, 2.2);

      // Continuous leg evolution: push-off -> tight tuck -> forward reach extension!
      const legL_rx = lerp(-0.35, -1.28, jump.tuckK) * (1 - jump.extendK) + (-0.52) * jump.extendK;
      const shinL_rx = lerp(0.45, 1.85, jump.tuckK) * (1 - jump.extendK) + 0.58 * jump.extendK;
      const legR_rx = lerp(0.55, -0.78, jump.tuckK) * (1 - jump.extendK) + 0.28 * jump.extendK;
      const shinR_rx = lerp(0.35, 1.65, jump.tuckK) * (1 - jump.extendK) + 0.42 * jump.extendK;

      // Torso arches BACK during windup coil, then whips FORWARD on the last 4 frames ("力从腰出" hips lead!)
      const hipPitch = lerp(-0.18, 0.22, smooth(clamp01((airU - 0.55) / 0.40)));
      const hipYaw = lerp(-0.32, 0.24, smooth(clamp01((airU - 0.58) / 0.36)));
      const spinePitch = lerp(-0.28, 0.34, chopU);
      const spineYaw = lerp(-0.24, 0.18, chopU);
      const chestPitch = lerp(-0.18, 0.22, chopU);

      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            bodyRot: [lerp(-0.16, 0.18, smooth(clamp01((airU - 0.50) / 0.45))), 0, 0],
            rot: {
              hips: [hipPitch, hipYaw, 0],
              spine: [spinePitch, spineYaw, 0],
              chest: [chestPitch, spineYaw * 0.7, 0],
              neck: [-spinePitch * 0.45, -hipYaw * 0.5, 0],
              head: [-spinePitch * 0.45, -hipYaw * 0.5, 0],
              legL: [legL_rx, 0, 0.18], shinL: [shinL_rx, 0, 0], footL: [0.35 * (1 - jump.extendK), 0, 0],
              legR: [legR_rx, 0, -0.18], shinR: [shinR_rx, 0, 0], footR: [0.40 * (1 - jump.extendK), 0, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_HERO_YAW;
      return;
    }

    if (t < B4_CLASH_END) {
      // Heavy landing cushion (-0.28m) + bodyweight pressing onto halberd shaft + shoulder tension tremble!
      const clU = cState.inHitstop ? 0 : clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
      const landBounce = Math.exp(-clU * 5.0) * 0.08;
      const hipDrop = 0.26 + landBounce;
      // Muscular tension strain in shoulders & upper back during the 5x clash (not frozen statue!)
      const strain = cState.inHitstop ? 0 : Math.sin(t * 42.0) * 0.032;

      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop, hipZ: 0.10, footLZ: 0.42, footRZ: -0.38, splayL: 0.22, splayR: -0.22 },
            rot: {
              hips: [0.16, 0.22, 0],
              spine: [0.30 + strain, 0.16, strain * 0.5],
              chest: [0.18 + strain, 0.10, -strain * 0.5],
              neck: [-0.20, -0.16, 0],
              head: [-0.24, -0.14, 0],
            },
          },
        }],
      }, 0, p);
      if (cState.postReleaseSec >= 0) {
        applyContactRecoil(p, cState.postReleaseSec, TEMPLE_BEAT4_CONTACT.recoilRad, -1);
      }
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.apply(boss, p, true, true, { splayL: 0.22, splayR: -0.22 });
      return;
    }

    // 13.80..14.65: Knockback -> One-Knee Drop (Hit) / Wide Stagger (Miss) -> Head-First Push-Up!
    if (!isMissPath) {
      if (t < B4_KNEEL_AT) {
        // 13.80..14.18: Knockback flight (head snaps back FIRST -> spine folds -> feet lift -> touchdown skid!)
        this.bossFootLock.reset();
        const u = clamp01((t - B4_CLASH_END) / (B4_KNEEL_AT - B4_CLASH_END));
        const flyK = u < 0.54 ? smooth(u / 0.22) : 1 - smooth((u - 0.54) / 0.46);
        const kneelPrep = smooth(clamp01((u - 0.62) / 0.38));

        sampleCineTrack(boss, {
          keys: [{
            t: 0,
            pose: {
              hipOff: [0, lerp(-0.08, -0.44, kneelPrep), 0],
              bodyRot: [lerp(-0.28 * flyK, 0.10 * kneelPrep, kneelPrep), 0, 0],
              rot: {
                hips: [lerp(-0.20, 0.24, kneelPrep), lerp(-0.24, -0.14, kneelPrep), 0],
                spine: [lerp(-0.34, 0.38, kneelPrep), lerp(-0.18, -0.10, kneelPrep), 0],
                chest: [lerp(-0.24, 0.22, kneelPrep), -0.10, 0],
                neck: [lerp(-0.32, -0.16, kneelPrep), 0.14, 0],
                head: [lerp(-0.42, -0.18, kneelPrep), 0.16, 0],
                legL: [lerp(-0.48, -1.16, kneelPrep), 0, 0.20],
                shinL: [lerp(0.68, 1.54, kneelPrep), 0, 0],
                footL: [lerp(0.25, -0.38, kneelPrep), 0, 0],
                legR: [lerp(-0.22, 0.52, kneelPrep), 0, -0.20],
                shinR: [lerp(0.42, 1.48, kneelPrep), 0, 0],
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
        // 14.18..14.26: One-knee impact settle (right knee planted on flagstones, braced on halberd!)
        sampleCineTrack(boss, {
          keys: [{
            t: 0,
            pose: {
              hipOff: [0, -0.44, 0],
              rot: {
                hips: [0.24, -0.14, 0], spine: [0.38, -0.10, 0], chest: [0.22, -0.06, 0],
                neck: [-0.14, 0.08, 0], head: [-0.16, 0.10, 0],
                legL: [-1.16, 0, 0.20], shinL: [1.54, 0, 0], footL: [-0.38, 0, 0],
                legR: [0.54, 0, -0.20], shinR: [1.48, 0, 0], footR: [0.35, 0, 0],
              },
            },
          }],
        }, 0, p);
        p.yaw = FACE_HERO_YAW;
        return;
      }

      // 14.26..14.65 (0.39s): Push up on halberd — HEAD LIFTS FIRST (glaring at Liu Bai), THEN torso & hips rise!
      const riseU = clamp01((t - B4_RISE_START) / (B4_END - B4_RISE_START));
      const headLeadU = smooth(clamp01(riseU / 0.34));           // Head lifts completely in first 0.13s!
      const bodyRiseU = smooth(clamp01((riseU - 0.16) / 0.84));  // Hips & legs push up smoothly after head!
      const hipDrop = lerp(0.44, 0.12, bodyRiseU);

      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            hipOff: [0, -hipDrop, 0],
            rot: {
              hips: [lerp(0.24, 0.06, bodyRiseU), -0.14, 0],
              spine: [lerp(0.38, 0.12, bodyRiseU), -0.10, 0],
              chest: [lerp(0.22, 0.06, bodyRiseU), -0.06, 0],
              // Head snaps up FIRST to lock eyes on Liu Bai while still down on one knee!
              neck: [lerp(-0.14, -0.32, headLeadU) * (1 - bodyRiseU) + (-0.06) * bodyRiseU, 0.08, 0],
              head: [lerp(-0.16, -0.40, headLeadU) * (1 - bodyRiseU) + (-0.08) * bodyRiseU, 0.10, 0],
              legL: [lerp(-1.16, -0.34, bodyRiseU), 0, lerp(0.20, 0.18, bodyRiseU)],
              shinL: [lerp(1.54, 0.44, bodyRiseU), 0, 0],
              footL: [lerp(-0.38, -0.10, bodyRiseU), 0, 0],
              legR: [lerp(0.54, 0.20, bodyRiseU), 0, lerp(-0.20, -0.18, bodyRiseU)],
              shinR: [lerp(1.48, 0.30, bodyRiseU), 0, 0],
              footR: [lerp(0.35, -0.12, bodyRiseU), 0, 0],
            },
          },
        }],
      }, 0, p);
      applyBossAliveStance(p, t, 0.6 * bodyRiseU);
      p.yaw = FACE_HERO_YAW;
      return;
    }

    // MISS PATH: Short 1.5m stagger WITHOUT kneeling -> brisk stride back to bossStand!
    if (t < 14.12) {
      const u = clamp01((t - B4_CLASH_END) / 0.32);
      const stagK = Math.sin(u * Math.PI);
      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.20 + stagK * 0.08, hipZ: -0.08 * stagK, footLZ: 0.36, footRZ: -0.36, splayL: 0.22, splayR: -0.22 },
            rot: {
              hips: [-0.10 * stagK, -0.20 * stagK, 0],
              spine: [-0.22 * stagK, -0.14 * stagK, 0],
              chest: [-0.14 * stagK, -0.10 * stagK, 0],
              head: [-0.26 * stagK, 0.12 * stagK, 0],
            },
          },
        }],
      }, 0, p);
      applyWeightedHitOverlay(p, t - B4_CLASH_END, 0.65);
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.reset();
    } else if (t < 14.56) {
      const u = clamp01((t - 14.12) / 0.44);
      sampleZeroSlipSprint(boss, 15.0 + u * 1.6, 3.6, { strideM: 1.75, duty: 0.38, curv: 0 }, p);
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.reset();
    } else {
      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.14, hipZ: 0.0, footLZ: 0.32, footRZ: -0.30, splayL: 0.18, splayR: -0.18 },
            rot: { hips: [0.06, -0.14, 0], spine: [0.12, -0.10, 0], chest: [0.06, -0.06, 0], head: [-0.10, 0.10, 0] },
          },
        }],
      }, 0, p);
      applyBossAliveStance(p, t, 0.7);
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.apply(boss, p, true, true);
    }
  }

  /**
   * Solve world-space 2-bone Arm IK for both Hero and Boss:
   * - Shi Lei ALWAYS holds the halberd with BOTH hands on the shaft during his run, leap, chop, clash & brace!
   * - During contact & clash (13.55..13.80), BOTH weapons are mathematically pinned to the EXACT same 3D `clashPt`
   *   (halberd shaft 0.3m below head meets katana mid-blade with < 0.01m error!).
   */
  private solveWeaponsAndHandsIK(
    hero: BattleActor,
    boss: BattleActor,
    t: number,
    cState: ReturnType<typeof evalActorHitstopClock>,
    clashMashCount: number,
    isMissPath: boolean,
  ) {
    const clashPt = getTempleBeat4ClashPoint(t, clashMashCount, new THREE.Vector3());
    // Camera-aware world elbow poles:
    //   Hero faces +X/-Z: right elbow naturally sits down-back-camera (+Z, -Y, -X); left elbow sits down-back-far (-Z, -Y, -X)
    const heroPoleR = new THREE.Vector3(-0.35, -0.85, 0.55).normalize();
    const heroPoleL = new THREE.Vector3(-0.35, -0.75, -0.65).normalize();
    //   Boss faces -X/+Z: right elbow sits down-back-far (+X, -Y, -Z); left elbow sits down-back-camera (+X, -Y, +Z)
    const bossPoleR = new THREE.Vector3(0.45, -0.60, -0.65).normalize();
    const bossPoleL = new THREE.Vector3(0.35, -0.75, 0.65).normalize();

    // ==================== 1. LIU BAI (HERO) WEAPON & HANDS ====================
    if (t < B4_CROUCH_START) {
      // Ready low horizontal guard across torso as Shi Lei charges!
      const u = clamp01((t - B4_START) / 0.24);
      if (u >= 0.85) {
        const w = smooth((u - 0.85) / 0.15);
        const hPos = hero.root.position;
        const readyPt = new THREE.Vector3(hPos.x + 0.56, 1.04, hPos.z - 0.06);
        const bladeAxis = new THREE.Vector3(0.42, 0.28, -0.86).normalize();
        placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, readyPt, bladeAxis, {
          elbowPoleWorld: heroPoleR,
          upHintWorld: new THREE.Vector3(0.3, 0.95, 0.1),
          offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
          offhandPoleWorld: heroPoleL,
          weight: w,
        });
      }
    } else if (t < B4_CONTACT) {
      // Crouch-prep -> raising katana horizontally overhead with left palm bracing blade spine!
      const u = smooth(clamp01((t - B4_CROUCH_START) / (B4_CONTACT - B4_CROUCH_START)));
      const hPos = hero.root.position;
      const startPt = new THREE.Vector3(hPos.x + 0.56, 1.04, hPos.z - 0.06);
      const tgtPt = startPt.lerp(clashPt, u);
      // Blade angles horizontally-diagonally overhead (right hilt toward camera/low-left, tip up-right-into-screen)
      const axisStart = new THREE.Vector3(0.42, 0.28, -0.86).normalize();
      const axisClash = new THREE.Vector3(0.55, 0.30, -0.78).normalize();
      const bladeAxis = axisStart.lerp(axisClash, u).normalize();

      placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, tgtPt, bladeAxis, {
        elbowPoleWorld: heroPoleR,
        upHintWorld: new THREE.Vector3(-0.35, 0.92, 0.15),
        offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
        offhandPoleWorld: heroPoleL,
      });
    } else if (t < B4_CLASH_END) {
      // EXACT CONTACT & 5x CLASH LOCK: katana mid-blade pinned directly to clashPt!
      const mashK = clamp01(clashMashCount / 5);
      // Slight recoil kick right after hitstop release (keeps blade touching halberd while wrists rock!)
      const jitter = cState.inHitstop ? 0 : Math.sin(t * 48.0) * 0.012;
      const lockedPt = clashPt.clone();
      lockedPt.y += jitter;
      // Blade rises from slightly defensive tilted catch -> strong upward drive as mash climbs!
      const bladeAxis = new THREE.Vector3(
        lerp(0.48, 0.64, mashK),
        lerp(0.24, 0.42, mashK),
        lerp(-0.84, -0.64, mashK),
      ).normalize();

      placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, lockedPt, bladeAxis, {
        elbowPoleWorld: heroPoleR,
        upHintWorld: new THREE.Vector3(-0.32, 0.94, 0.14),
        offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
        offhandPoleWorld: heroPoleL,
      });
    }
    // After 13.80s, HERO_B4_DEFLECT_TRACK's waist-driven bladeAim drives her sweeping follow-through arc into Freeze Frame!

    // ==================== 2. SHI LEI (BOSS) HALBERD & TWO-HANDED GRIP ====================
    const bPos = boss.root.position;

    if (t < B4_CROUCH_START) {
      // 0.40s heavy 2-stride run-up: BOTH hands carry halberd diagonally forward-low, bobbing with strides!
      const u = clamp01((t - B4_START) / (B4_CROUCH_START - B4_START));
      const strideBob = Math.sin(u * Math.PI * 4.0) * 0.10;
      const carryPt = new THREE.Vector3(bPos.x - 1.12, 1.38 + strideBob, bPos.z + 0.34);
      const halberdAxis = new THREE.Vector3(-0.88, 0.18 + strideBob * 0.4, 0.44).normalize();
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, carryPt, halberdAxis, {
        elbowPoleWorld: bossPoleR,
        upHintWorld: new THREE.Vector3(0, 1, 0),
      });
      lockBossTwoHandShaft(boss, bossPoleL, 0.38);
      return;
    }

    if (t < B4_LEAP_START) {
      // 0.15s crouch-launch anticipation: BOTH hands haul halberd UP and BACK behind his head (80_71 chop windup!)
      const u = smooth(clamp01((t - B4_CROUCH_START) / (B4_LEAP_START - B4_CROUCH_START)));
      const carryPt = new THREE.Vector3(bPos.x - 1.12, 1.38, bPos.z + 0.34);
      const windPt = new THREE.Vector3(bPos.x + 0.65, 2.75, bPos.z - 0.10);
      const tgt = carryPt.lerp(windPt, u);
      const axisCarry = new THREE.Vector3(-0.88, 0.18, 0.44).normalize();
      const axisWind = new THREE.Vector3(0.45, 0.88, -0.14).normalize();
      const axis = axisCarry.lerp(axisWind, u).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, {
        elbowPoleWorld: new THREE.Vector3(0.6, -0.3, -0.6).normalize(),
        upHintWorld: new THREE.Vector3(-1, 0.2, 0),
      });
      lockBossTwoHandShaft(boss, new THREE.Vector3(0.4, -0.3, 0.8).normalize(), 0.36);
      return;
    }

    if (t < B4_CONTACT) {
      // 0.62s parabolic leap:
      //   airU 0.00..0.72 (0.45s): slow readable overhead windup coil FAR behind his head!
      //   airU 0.72..1.00 (0.17s ≈ 5 frames!): EXPLOSIVE pow(u, 2.8) downward whip straight onto clashPt!
      //   Guarantees halberd tip peak/mean speed ratio >= 4.0 (actually ~8-12x)!
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      // Angle theta in the attack plane (from back-behind-head +2.45 rad -> overhead pi/2 -> plunging clash -0.32 rad!)
      let swingAngle: number;
      if (airU < 0.72) {
        // Slow readable coil further back behind head so silhouette reads clearly!
        const wU = smooth(airU / 0.72);
        swingAngle = lerp(1.12, 2.28, wU); // pulls back behind head (upward-right -> far back-right!)
      } else {
        // EXPLOSIVE DOWNWARD CHOP BURST (last ~5 frames)!
        const bU = clamp01((airU - 0.72) / 0.28);
        const burst = Math.pow(bU, 2.8);
        swingAngle = lerp(2.28, -0.32, burst); // whips 150 degrees straight down onto her blade!
      }

      // Compute exact halberd clash point along the overhead-to-target arc!
      const arcPivot = new THREE.Vector3(bPos.x - 0.12, bPos.y + 1.88, bPos.z + 0.02);
      const axisArc = new THREE.Vector3(
        -Math.cos(swingAngle) * 0.94,
        Math.sin(swingAngle),
        Math.cos(swingAngle) * 0.30,
      ).normalize();

      // Blend smoothly onto exact clashPt in the final 25% of the burst so frame t=13.55 lands with 0.00m error!
      const lockIn = airU < 0.78 ? 0 : Math.pow((airU - 0.78) / 0.22, 2.2);
      const arcPt = arcPivot.clone().addScaledVector(axisArc, 1.18);
      const tgtPt = arcPt.lerp(clashPt, lockIn);
      const finalAxis = axisArc.lerp(new THREE.Vector3(-0.90, -0.30, 0.31).normalize(), lockIn).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgtPt, finalAxis, {
        elbowPoleWorld: new THREE.Vector3(0.50, -0.45, -0.72).normalize(),
        upHintWorld: new THREE.Vector3(0.25, 0.96, -0.10),
      });
      lockBossTwoHandShaft(boss, new THREE.Vector3(0.35, -0.55, 0.75).normalize(), 0.38);
      return;
    }

    if (t < B4_CLASH_END) {
      // EXACT CONTACT & 5x CLASH LOCK: halberd shaft 0.3m below head pinned DIRECTLY to Hero's exact blade midpoint!
      // Read Liu Bai's actual solved mid-blade world point so the two points match within millimeters (< 0.01m)!
      const exactHeroMid = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3());
      const mashK = clamp01(clashMashCount / 5);
      // As she drives the clash upward, halberd shaft tilts from steep downward press -> forced flatter/higher!
      const halberdAxis = new THREE.Vector3(
        -0.91,
        lerp(-0.32, -0.06, mashK),
        0.28,
      ).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, exactHeroMid, halberdAxis, {
        elbowPoleWorld: bossPoleR,
        upHintWorld: new THREE.Vector3(0.18, 0.98, -0.06),
      });
      lockBossTwoHandShaft(boss, bossPoleL, 0.38);
      return;
    }

    // 13.80..14.65: Deflected skyward-back -> jammed into flagstones on one knee -> bracing as he pushes up!
    if (!isMissPath) {
      if (t < B4_KNEEL_AT) {
        // Halberd violently flung skyward-back during knockback flight, then swings down to plant on stone!
        const u = clamp01((t - B4_CLASH_END) / (B4_KNEEL_AT - B4_CLASH_END));
        const flingU = smooth(clamp01(u / 0.35));
        const plantU = smooth(clamp01((u - 0.55) / 0.45));

        const flungPt = new THREE.Vector3(bPos.x + 0.55, bPos.y + 2.45, bPos.z - 0.25);
        const plantPt = new THREE.Vector3(bPos.x - 0.58, 0.62, bPos.z + 0.26);
        const tgt = clashPt.clone().lerp(flungPt, flingU).lerp(plantPt, plantU);
        const axis = new THREE.Vector3(-0.90, -0.10, 0.28)
          .lerp(new THREE.Vector3(0.42, 0.86, -0.26), flingU)
          .lerp(new THREE.Vector3(-0.24, -0.96, 0.14), plantU)
          .normalize();

        placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, {
          elbowPoleWorld: bossPoleR,
          upHintWorld: new THREE.Vector3(0, 1, 0),
        });
        lockBossTwoHandShaft(boss, bossPoleL, 0.36);
      } else {
        // Kneeling -> pushing up on halberd planted firmly into flagstones (spearhead/butt bracing against stone!)
        const riseU = smooth(clamp01((t - B4_RISE_START) / (B4_END - B4_RISE_START)));
        // Halberd shaft angled steep down into stone at front-left of him, then lifts slightly into ready stance!
        const plantPt = new THREE.Vector3(bPos.x - 0.62, lerp(0.58, 0.92, riseU), bPos.z + 0.28);
        const axis = new THREE.Vector3(lerp(-0.22, -0.45, riseU), lerp(-0.96, -0.85, riseU), 0.18).normalize();
        placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, plantPt, axis, {
          elbowPoleWorld: bossPoleR,
          upHintWorld: new THREE.Vector3(-1, 0, 0),
        });
        lockBossTwoHandShaft(boss, bossPoleL, 0.38);
      }
    } else {
      // Miss path: deflected back upright, both hands stay on halberd shaft as he recovers!
      const u = clamp01((t - B4_CLASH_END) / (B4_END - B4_CLASH_END));
      const flingU = Math.sin(clamp01(u / 0.45) * Math.PI);
      const tgt = new THREE.Vector3(bPos.x - 0.72 + flingU * 0.45, 1.48 + flingU * 0.68, bPos.z + 0.22);
      const axis = new THREE.Vector3(-0.78 + flingU * 0.55, 0.35 + flingU * 0.52, 0.34).normalize();
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, {
        elbowPoleWorld: bossPoleR,
        upHintWorld: new THREE.Vector3(0, 1, 0),
      });
      lockBossTwoHandShaft(boss, bossPoleL, 0.38);
    }
  }
}
