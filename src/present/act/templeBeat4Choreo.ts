// Temple Beat 4 Fight Choreography ("破庙第四拍：助跑 -> 起跳 -> 腾空劈下 -> 接触顿帧 -> 五连拼刀 -> 掀开震退 -> 撑戟起身")
// Driven exclusively by fightChoreo.ts (2-bone world Arm IK, 2H halberd lock, exact weapon-point contact,
// actor-only 3-4 frame hitstop, reverse wrist->elbow->shoulder recoil, torso capsule separation, foot-plant lock)
// and CMU mocap timing rhythms from fightPoses.ts.
// Scope: strictly shiftT in [12.38, 14.65) — Beats 1..3 and Freeze Frame (14.65..15.90) are untouched!
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import {
  type CineActorController,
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
  resetShoulderProtraction,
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
  contactWorld: [-1.26, 1.66, 0.34],
  recoilRad: 0.14, // ~8 deg reverse wave (wrist -> elbow -> shoulder)
};

// ------------------------------------------------------------------ Anchor Coordinates (aligned with Shot 6A side-profile camera)
const HERO_GUARD_X = -1.96;
const HERO_GUARD_Z = 0.28;
const HERO_SKID_X = -2.12;  // 0.16m backward foot skid on heavy impact absorption!
const HERO_SKID_Z = 0.33;

const BOSS_RUN_START_X = 3.92; // ~5.9m from Hero!
const BOSS_RUN_START_Z = -1.00;
const BOSS_LAUNCH_X = 1.76;
const BOSS_LAUNCH_Z = -0.40;
const BOSS_LAND_X = -0.32;    // Lands firmly ~1.85m center-to-center (clear open sky window between bodies!)
const BOSS_LAND_Z = -0.10;
const BOSS_MISS_BACK_X = 1.14; // Miss knockback: ~1.52m back, stays standing (no kneel)
const BOSS_MISS_BACK_Z = -0.56;

const [HERO_STAND_X, HERO_STAND_Z] = P2_TEMPLE_CLIFF_LAYOUT.heroStand; // [-2.6, 0.6]
const [BOSS_STAND_X, BOSS_STAND_Z] = P2_TEMPLE_CLIFF_LAYOUT.bossStand; // [ 2.6, -1.0]

const FACE_BOSS_YAW = Math.atan2(BOSS_STAND_X - HERO_STAND_X, BOSS_STAND_Z - HERO_STAND_Z);
const FACE_HERO_YAW = Math.atan2(HERO_STAND_X - BOSS_STAND_X, HERO_STAND_Z - BOSS_STAND_Z);

// ------------------------------------------------------------------ Dynamic World Clash Point
/**
 * Exact 3D world point where Liu Bai's mid-blade catches Shi Lei's halberd shaft.
 * Raised cleanly above Liu Bai's bamboo hat brim (1.64..1.92m) in the open sky gap between them!
 * - Full hit: ratchets UP +5.5cm on every mash (1..5), driving his halberd skyward!
 * - Miss (0 mashes): Shi Lei's weight crushes the clash down from 1.64m -> 1.08m forcing her to one knee!
 */
export function getTempleBeat4ClashPoint(shiftT: number, clashMashCount: number, out = new THREE.Vector3()): THREE.Vector3 {
  const afterContact = clamp01((shiftT - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
  const mashNorm = clamp01(clashMashCount / 5);
  const bossPress = afterContact * (1 - mashNorm) * 0.56;
  const heroLift = clashMashCount * 0.056;
  const y = clamp(1.64 + heroLift - bossPress, 1.08, 1.94);
  const x = -1.26 + mashNorm * 0.14 - bossPress * 0.34;
  // Slightly camera-side (+Z=0.34) so Shi Lei's halberd shaft crosses smoothly past his left shoulder -> 2H lock exact!
  const z = 0.34 - mashNorm * 0.03;
  return out.set(x, y, z);
}

// ------------------------------------------------------------------ Hero Deflect Follow-Through (upper body waist-driven wave; hips locked when feet planted!)
const HERO_B4_UPPER_DEFLECT: CineTrack = {
  stagger: STRIKE_WAVE_STAGGER,
  keys: [
    {
      t: 0.0,
      pose: {
        rot: {
          spine: [0.10, -0.12, 0], chest: [0.06, -0.10, 0],
          neck: [-0.10, 0.14, 0], head: [-0.14, 0.18, 0],
          armR: [-2.10, 0.28, -0.32], foreR: [-0.36, 0, 0],
          armL: [-1.85, -0.22, 0.30], foreL: [-0.42, 0, 0],
        },
        bladeAim: [0.85, 0.35, 0.55],
      },
    },
    {
      t: 0.24, // Explosive waist/spine-driven outward shove!
      pose: {
        rot: {
          spine: [-0.08, 0.48, 0.06], chest: [-0.06, 0.42, 0.05],
          neck: [-0.06, -0.34, 0], head: [-0.08, -0.38, 0],
          armR: [-1.35, 0.68, -0.64], foreR: [-0.16, 0, 0],
          armL: [-0.68, -0.36, 0.58], foreL: [-0.48, 0, 0],
        },
        bladeAim: [0.24, 0.94, -0.46],
      },
    },
    {
      t: 0.60, // Sweeping outward-downward arc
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
/**
 * Lock Shi Lei's left fist (`offhand`) onto the halberd shaft at the closest comfortable point
 * in z ∈ [-0.56, +0.96] (excluding |z| < 0.18 around right fist) so BOTH fists STAY GLUED to the shaft!
 */
function lockBossTwoHandShaft(boss: BattleActor, elbowPoleW: THREE.Vector3, preferredZ = 0.42) {
  boss.root.updateMatrixWorld(true);
  const armL = boss.bones.armL;
  const foreL = boss.bones.foreL;
  const handL = boss.bones.handL;
  const weapon = boss.bones.weapon;
  if (!armL || !foreL || !handL || !weapon) return;

  const scale = boss.root.scale.x || 1.0;
  // Include 0.16m scapular protraction headroom when evaluating reachability!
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

  /** Cleanly restore rest shoulder positions once Beat 4 exits into Freeze Frame / Phase 2. */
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
    hurtTimer: number,
    instant: boolean,
    outHeroAnchor: THREE.Vector3,
    outBossPos?: THREE.Vector3 | null,
  ): { heroX: number; heroY: number; heroZ: number; heroYaw: number; heroSpeed: number; heroAirborne: boolean; bossX: number; bossY: number; bossZ: number } {
    resetShoulderProtraction(hero);
    resetShoulderProtraction(boss);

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
      const u = clamp01((t - B4_START) / 0.24);
      const s = smooth(u);
      hx = lerp(-2.12, HERO_GUARD_X, s);
      hz = lerp(0.38, HERO_GUARD_Z, s);
      hSpeed = u < 1 ? 1.4 : 0;
    } else if (t < B4_CONTACT) {
      hx = HERO_GUARD_X;
      hz = HERO_GUARD_Z;
      hSpeed = 0;
    } else if (t < B4_CLASH_END) {
      // Heavy impact absorption: 0.16m backward skid right after hitstop (13.588..13.64), then planted ROCK-SOLID!
      const skidU = cState.inHitstop ? 0 : smooth(clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / 0.050));
      hx = lerp(HERO_GUARD_X, HERO_SKID_X, skidU);
      hz = lerp(HERO_GUARD_Z, HERO_SKID_Z, skidU);
      hSpeed = 0;
    } else if (t < 13.94) {
      // Explosive waist-driven deflect held firmly on planted feet (ZERO slide!)
      hx = HERO_SKID_X;
      hz = HERO_SKID_Z;
      hSpeed = 0;
    } else if (t < 14.32) {
      // One crisp recovery step back onto heroStand (-2.6, 0.6)
      const u = smooth(clamp01((t - 13.94) / 0.38));
      hx = lerp(HERO_SKID_X, HERO_STAND_X, u);
      hz = lerp(HERO_SKID_Z, HERO_STAND_Z, u);
      hSpeed = 1.6;
    } else {
      // Planted ROCK-SOLID at heroStand ready for Freeze Frame!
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
      bSpeed = 5.6;
    } else if (t < B4_LEAP_START) {
      bx = BOSS_LAUNCH_X;
      bz = BOSS_LAUNCH_Z;
      bSpeed = 0;
    } else if (t < B4_CONTACT) {
      // 0.62s true gravity parabolic leap (peakH = 0.96m keeps full head & turban cleanly inside camera!)
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      const jump = evalParabolicLeap(airU, 0.96);
      bx = lerp(BOSS_LAUNCH_X, BOSS_LAND_X, airU);
      by = jump.y;
      bz = lerp(BOSS_LAUNCH_Z, BOSS_LAND_Z, airU);
      bAirborne = airU > 0.03 && airU < 0.97;
      bSpeed = 3.5;
    } else if (t < B4_CLASH_END) {
      bx = BOSS_LAND_X;
      by = 0;
      bz = BOSS_LAND_Z;
      bSpeed = 0;
    } else if (!isMissPath) {
      if (t < B4_KNEEL_AT) {
        const u = clamp01((t - B4_CLASH_END) / (B4_KNEEL_AT - B4_CLASH_END));
        const s = 1 - Math.pow(1 - u, 2.35);
        bx = lerp(BOSS_LAND_X, BOSS_STAND_X, s);
        bz = lerp(BOSS_LAND_Z, BOSS_STAND_Z, s);
        const hopU = u > 0.04 && u < 0.54 ? (u - 0.04) / 0.50 : 0;
        by = hopU > 0 ? 4.0 * 0.22 * hopU * (1 - hopU) : 0;
        bAirborne = by > 0.03;
        bSpeed = 8.0 * (1 - u);
        if (!instant && u >= 0.52 && !(this.skidDustMask & 1)) {
          this.skidDustMask |= 1;
          dustBlocks(new THREE.Vector3(bx, 0.06, bz), 10);
        }
        if (!instant && u >= 0.78 && !(this.skidDustMask & 2)) {
          this.skidDustMask |= 2;
          dustBlocks(new THREE.Vector3(bx, 0.06, bz), 12);
        }
      } else {
        bx = BOSS_STAND_X;
        by = 0;
        bz = BOSS_STAND_Z;
        bSpeed = 0;
      }
    } else {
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

    // 3. Author Hero & Boss Body/Leg/Torso Poses
    this.buildHeroBodyPose(hero, t, cState, clashMashCount, isMissPath, isLosingClash, hurtTimer);
    this.buildBossBodyPose(boss, t, cState, isMissPath, bSpeed);

    // Apply via CineActorController (keeps smooth ribbon/cloth physics alive; crisp instant when planted to prevent crossfade foot drift!)
    const heroPlantedTight = (t >= B4_CONTACT + B4_HITSTOP_SIM + 0.05 && t < 13.94) || t >= 14.33;
    const bossPlantedTight = (t >= B4_CONTACT && t < B4_CLASH_END);
    heroCtrl.apply(hero, t < B4_CONTACT ? 'b4_h_guard' : t < B4_CLASH_END ? 'b4_h_clash' : 'b4_h_deflect', this.heroWork, t, {
      blendDur: (cState.inHitstop || heroPlantedTight) ? 0.001 : 0.040,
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
      blendDur: (cState.inHitstop || bossPlantedTight) ? 0.001 : 0.040,
      exitWeight: 1.0,
      instant: instant || cState.inHitstop,
      clothEnv: {
        wind: new THREE.Vector3(1.2, bAirborne ? -2.2 : -0.5, 1.8),
        updraft: bAirborne ? 1.5 : 0.5,
        airborne: bAirborne,
        gustAmp: 1.0,
      },
    });

    // 4. Hard Torso Capsule Separation Guard (1.65m floor -> HUGE clean moonlit gap between bodies!)
    enforceTorsoSeparation(hero, boss, 1.65, 0.65);

    hx = hero.root.position.x;
    hz = hero.root.position.z;
    bx = boss.root.position.x;
    bz = boss.root.position.z;

    // 5. World-Space 2-Bone Arm IK, Exact Weapon-Point Contact & 2-Hand Halberd Lock!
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

    if (t < B4_CROUCH_START) {
      const u = clamp01((t - B4_START) / 0.24);
      if (u < 0.92) {
        sampleZeroSlipSprint(hero, 23.6 + u * 0.4, 2.2, { strideM: 1.65, duty: 0.36, curv: 0 }, p);
        p.yaw = FACE_BOSS_YAW;
        this.heroFootLock.reset();
        return;
      }
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.22, hipZ: 0.04, footLZ: 0.34, footRZ: -0.32, splayL: 0.16, splayR: -0.16 },
            rot: {
              hips: [0.06, -0.18, 0], spine: [0.16, -0.14, 0], chest: [0.08, -0.10, 0],
              neck: [-0.10, 0.16, 0], head: [-0.14, 0.22, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_BOSS_YAW;
      this.heroFootLock.apply(hero, p, true, true);
      applyBreathOverlay(p, t, { amp: 0.5 });
      return;
    }

    if (t < B4_CONTACT) {
      const prepU = clamp01((t - B4_CROUCH_START) / (B4_CONTACT - B4_CROUCH_START));
      const hipDrop = lerp(0.22, 0.28, smooth(prepU));
      const headPitch = lerp(-0.14, -0.36, smooth(prepU));
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop, hipZ: 0.04, footLZ: 0.36, footRZ: -0.34, splayL: 0.18, splayR: -0.18 },
            rot: {
              hips: [0.08, -0.18, 0], spine: [0.16, -0.14, 0], chest: [0.08, -0.10, 0],
              neck: [headPitch * 0.4, 0.14, 0], head: [headPitch * 0.6, 0.20, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_BOSS_YAW;
      this.heroFootLock.apply(hero, p, true, true);
      return;
    }

    if (t < B4_CLASH_END) {
      // Keep hips.rotation FIXED at [0.08, -0.16, 0] while feet are planted so feet NEVER slide (0.00cm drift)!
      // All clash upward-drive twist runs through spine + chest + knees!
      const afterHitstop = cState.inHitstop ? 0 : clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
      const mashK = clamp01(clashMashCount / 5);
      const kneeDrop = isLosingClash
        ? lerp(0.40, 0.48, smooth(afterHitstop))
        : lerp(0.40, 0.20, mashK * 0.85 + afterHitstop * 0.15);

      const upperTwist = isLosingClash ? -0.22 : lerp(-0.18, 0.26, mashK);
      const upperLean = isLosingClash ? 0.34 : lerp(0.18, 0.04, mashK);

      if (isLosingClash && afterHitstop > 0.45) {
        // Explicit one-knee pin pose on miss!
        const kU = smooth((afterHitstop - 0.45) / 0.55);
        sampleCineTrack(hero, {
          keys: [{
            t: 0,
            pose: {
              hipOff: [0, -lerp(0.36, 0.46, kU), 0],
              rot: {
                hips: [0.14, -0.16, 0], spine: [0.28, -0.14, 0], chest: [0.18, -0.10, 0],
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
              ground: { hipDrop: kneeDrop, hipZ: 0.04, footLZ: 0.38, footRZ: -0.34, splayL: 0.18, splayR: -0.18 },
              rot: {
                hips: [0.06, -0.16, 0], // LOCKED pelvis yaw while planted -> ZERO foot slide!
                spine: [upperLean, upperTwist, 0],
                chest: [0.08, upperTwist * 0.8, 0],
                neck: [-0.14, -upperTwist * 0.6, 0],
                head: [-0.22, -upperTwist * 0.7, 0],
              },
            },
          }],
        }, 0, p);
        if (!cState.inHitstop && afterHitstop < 0.24) this.heroFootLock.reset();
        else this.heroFootLock.apply(hero, p, true, true, { splayL: 0.18, splayR: -0.18 });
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

    // 13.80..14.65: Explosive waist-driven deflect (planted 13.80..13.94 -> 1 step 13.94..14.32 -> ROCK-SOLID stand 14.32..14.65!)
    const defU = clamp01((t - B4_CLASH_END) / (B4_END - B4_CLASH_END));
    sampleCineTrack(hero, HERO_B4_UPPER_DEFLECT, defU, p);

    if (t < 13.94) {
      // Planted feet during explosive deflect shove (ZERO slide: exact same hips.rot & foot positions as clash!)
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.18, hipZ: 0.04, footLZ: 0.38, footRZ: -0.34, splayL: 0.18, splayR: -0.18 },
            rot: { hips: [0.06, -0.16, 0] },
          },
        }],
      }, 0, this.bossWork);
      p.hipOff = [...this.bossWork.hipOff];
      p.rot.hips = [...this.bossWork.rot.hips];
      p.rot.legL = [...this.bossWork.rot.legL]; p.rot.shinL = [...this.bossWork.rot.shinL]; p.rot.footL = [...this.bossWork.rot.footL];
      p.rot.legR = [...this.bossWork.rot.legR]; p.rot.shinR = [...this.bossWork.rot.shinR]; p.rot.footR = [...this.bossWork.rot.footR];
      this.heroFootLock.apply(hero, p, true, true, { splayL: 0.18, splayR: -0.18 });
    } else if (t < 14.32) {
      // Crisp 1-step recovery onto heroStand (hips rotate smoothly from -0.16 -> +0.16 during step!)
      const stepU = smooth(clamp01((t - 13.94) / 0.38));
      const liftR = Math.sin(stepU * Math.PI) * 0.14;
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: lerp(0.18, 0.14, stepU), hipZ: 0.04, footLZ: lerp(0.38, 0.30, stepU), footRZ: lerp(-0.34, -0.28, stepU), liftR, splayL: 0.16, splayR: -0.16 },
            rot: { hips: [lerp(0.06, 0.04, stepU), lerp(-0.16, 0.16, stepU), 0] },
          },
        }],
      }, 0, this.bossWork);
      p.hipOff = [...this.bossWork.hipOff];
      p.rot.hips = [...this.bossWork.rot.hips];
      p.rot.legL = [...this.bossWork.rot.legL]; p.rot.shinL = [...this.bossWork.rot.shinL]; p.rot.footL = [...this.bossWork.rot.footL];
      p.rot.legR = [...this.bossWork.rot.legR]; p.rot.shinR = [...this.bossWork.rot.shinR]; p.rot.footR = [...this.bossWork.rot.footR];
      this.heroFootLock.reset();
    } else {
      // Settled ROCK-SOLID at heroStand (EXACT same lower body as HERO_FREEZE_PROFILE_TRACK -> 0.00cm foot slide!)
      sampleCineTrack(hero, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.14, hipZ: 0.04, footLZ: 0.30, footRZ: -0.28, splayL: 0.16, splayR: -0.16 },
            rot: { hips: [0.04, 0.16, 0] },
          },
        }],
      }, 0, this.bossWork);
      p.hipOff = [...this.bossWork.hipOff];
      p.rot.hips = [...this.bossWork.rot.hips];
      p.rot.legL = [...this.bossWork.rot.legL]; p.rot.shinL = [...this.bossWork.rot.shinL]; p.rot.footL = [...this.bossWork.rot.footL];
      p.rot.legR = [...this.bossWork.rot.legR]; p.rot.shinR = [...this.bossWork.rot.shinR]; p.rot.footR = [...this.bossWork.rot.footR];
      this.heroFootLock.apply(hero, p, true, true, { splayL: 0.16, splayR: -0.16 });
    }
    if (isMissPath && defU < 0.25) {
      p.hipOff[1] -= (1 - defU / 0.25) * 0.20;
    }
    p.yaw = FACE_BOSS_YAW;
    // Upper-body-only subtle breath (no hip/foot shift during settled stand!)
    const br = Math.sin(t * 2.4);
    p.rot.spine[0] += br * 0.025;
    p.rot.chest[0] += br * 0.018;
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
      const u = smooth(clamp01((t - B4_CROUCH_START) / (B4_LEAP_START - B4_CROUCH_START)));
      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: lerp(0.14, 0.34, u), hipZ: -0.06, footLZ: 0.34, footRZ: -0.32, splayL: 0.20, splayR: -0.20 },
            rot: {
              hips: [0.16 * u, -0.18 * u, 0],
              spine: [0.30 * u, -0.14 * u, 0],
              chest: [0.16 * u, -0.10 * u, 0],
              neck: [-0.18 * u, 0.10 * u, 0],
              head: [-0.24 * u, 0.14 * u, 0],
            },
          },
        }],
      }, 0, p);
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.apply(boss, p, true, true);
      return;
    }

    if (t < B4_CONTACT) {
      this.bossFootLock.reset();
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      const jump = evalParabolicLeap(airU, 0.96);
      const chopU = airU < 0.72 ? 0 : Math.pow((airU - 0.72) / 0.28, 2.2);

      const legL_rx = lerp(-0.35, -1.25, jump.tuckK) * (1 - jump.extendK) + (-0.52) * jump.extendK;
      const shinL_rx = lerp(0.45, 1.82, jump.tuckK) * (1 - jump.extendK) + 0.58 * jump.extendK;
      const legR_rx = lerp(0.55, -0.75, jump.tuckK) * (1 - jump.extendK) + 0.28 * jump.extendK;
      const shinR_rx = lerp(0.35, 1.62, jump.tuckK) * (1 - jump.extendK) + 0.42 * jump.extendK;

      const hipPitch = lerp(-0.16, 0.20, smooth(clamp01((airU - 0.55) / 0.40)));
      const hipYaw = lerp(-0.24, 0.28, smooth(clamp01((airU - 0.58) / 0.36)));
      const spinePitch = lerp(-0.24, 0.32, chopU);
      const spineYaw = lerp(-0.18, 0.22, chopU);
      const chestPitch = lerp(-0.14, 0.20, chopU);

      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            bodyRot: [lerp(-0.14, 0.16, smooth(clamp01((airU - 0.50) / 0.45))), 0, 0],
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
      // Heavy landing cushion + bodyweight pressing down; hips.rotation FIXED for ZERO foot slide!
      // Slight right-shoulder-forward twist (+0.28 hips, +0.20 spine) brings BOTH shoulders comfortably onto the halberd shaft!
      const clU = cState.inHitstop ? 0 : clamp01((t - (B4_CONTACT + B4_HITSTOP_SIM)) / (B4_CLASH_END - (B4_CONTACT + B4_HITSTOP_SIM)));
      const landBounce = Math.exp(-clU * 6.0) * 0.06;
      const hipDrop = 0.24 + landBounce;
      const strain = cState.inHitstop ? 0 : Math.sin(t * 42.0) * 0.030;

      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop, hipZ: 0.08, footLZ: 0.42, footRZ: -0.38, splayL: 0.22, splayR: -0.22 },
            rot: {
              hips: [0.14, 0.30, 0],
              spine: [0.26 + strain, 0.22, strain * 0.5],
              chest: [0.16 + strain, 0.14, -strain * 0.5],
              neck: [-0.20, -0.24, 0],
              head: [-0.22, -0.22, 0],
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

    if (!isMissPath) {
      if (t < B4_KNEEL_AT) {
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
                hips: [lerp(-0.20, 0.24, kneelPrep), lerp(-0.18, 0.12, kneelPrep), 0],
                spine: [lerp(-0.34, 0.38, kneelPrep), lerp(-0.14, 0.08, kneelPrep), 0],
                chest: [lerp(-0.24, 0.22, kneelPrep), 0.06, 0],
                neck: [lerp(-0.32, -0.16, kneelPrep), 0.08, 0],
                head: [lerp(-0.42, -0.18, kneelPrep), 0.10, 0],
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
        sampleCineTrack(boss, {
          keys: [{
            t: 0,
            pose: {
              hipOff: [0, -0.44, 0],
              rot: {
                hips: [0.24, 0.12, 0], spine: [0.38, 0.08, 0], chest: [0.22, 0.06, 0],
                neck: [-0.14, -0.06, 0], head: [-0.16, -0.08, 0],
                legL: [-1.16, 0, 0.20], shinL: [1.54, 0, 0], footL: [-0.38, 0, 0],
                legR: [0.54, 0, -0.20], shinR: [1.48, 0, 0], footR: [0.35, 0, 0],
              },
            },
          }],
        }, 0, p);
        p.yaw = FACE_HERO_YAW;
        return;
      }

      const riseU = clamp01((t - B4_RISE_START) / (B4_END - B4_RISE_START));
      const headLeadU = smooth(clamp01(riseU / 0.34));
      const bodyRiseU = smooth(clamp01((riseU - 0.16) / 0.84));
      const hipDrop = lerp(0.44, 0.12, bodyRiseU);

      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            hipOff: [0, -hipDrop, 0],
            rot: {
              hips: [lerp(0.24, 0.06, bodyRiseU), lerp(0.12, 0.04, bodyRiseU), 0],
              spine: [lerp(0.38, 0.12, bodyRiseU), lerp(0.08, 0.02, bodyRiseU), 0],
              chest: [lerp(0.22, 0.06, bodyRiseU), 0.04, 0],
              neck: [lerp(-0.14, -0.32, headLeadU) * (1 - bodyRiseU) + (-0.06) * bodyRiseU, -0.06, 0],
              head: [lerp(-0.16, -0.40, headLeadU) * (1 - bodyRiseU) + (-0.08) * bodyRiseU, -0.08, 0],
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
      applyBossAliveStance(p, t, 0.5 * bodyRiseU);
      p.yaw = FACE_HERO_YAW;
      return;
    }

    // MISS PATH: 1.5m stagger WITHOUT kneeling -> stride back to bossStand
    if (t < 14.12) {
      const u = clamp01((t - B4_CLASH_END) / 0.32);
      const stagK = Math.sin(u * Math.PI);
      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.20 + stagK * 0.08, hipZ: -0.08 * stagK, footLZ: 0.36, footRZ: -0.36, splayL: 0.22, splayR: -0.22 },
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
      sampleZeroSlipSprint(boss, 15.0 + u * 1.6, 3.6, { strideM: 1.75, duty: 0.38, curv: 0 }, p);
      p.yaw = FACE_HERO_YAW;
      this.bossFootLock.reset();
    } else {
      sampleCineTrack(boss, {
        keys: [{
          t: 0,
          pose: {
            ground: { hipDrop: 0.14, hipZ: 0.0, footLZ: 0.32, footRZ: -0.30, splayL: 0.18, splayR: -0.18 },
            rot: { hips: [0.06, 0.06, 0], spine: [0.12, 0.04, 0], chest: [0.06, 0.02, 0], head: [-0.10, -0.04, 0] },
          },
        }],
      }, 0, p);
      applyBossAliveStance(p, t, 0.6);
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
    isMissPath: boolean,
  ) {
    const clashPt = getTempleBeat4ClashPoint(t, clashMashCount, new THREE.Vector3());
    const heroPoleR = new THREE.Vector3(-0.35, -0.82, 0.58).normalize();
    const heroPoleL = new THREE.Vector3(-0.35, -0.72, -0.66).normalize();
    const bossPoleR = new THREE.Vector3(0.45, -0.58, -0.68).normalize();
    const bossPoleL = new THREE.Vector3(0.32, -0.72, 0.68).normalize();

    // ==================== 1. LIU BAI (HERO) WEAPON & HANDS ====================
    if (t < B4_CROUCH_START) {
      const u = clamp01((t - B4_START) / 0.24);
      if (u >= 0.85) {
        const w = smooth((u - 0.85) / 0.15);
        const hPos = hero.root.position;
        const readyPt = new THREE.Vector3(hPos.x + 0.62, 1.12, hPos.z + 0.02);
        const bladeAxis = new THREE.Vector3(0.42, 0.30, -0.85).normalize();
        placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, readyPt, bladeAxis, {
          elbowPoleWorld: heroPoleR,
          upHintWorld: new THREE.Vector3(0.3, 0.95, 0.1),
          offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
          offhandPoleWorld: heroPoleL,
          weight: w,
        });
      }
    } else if (t < B4_CONTACT) {
      const u = smooth(clamp01((t - B4_CROUCH_START) / (B4_CONTACT - B4_CROUCH_START)));
      const hPos = hero.root.position;
      const startPt = new THREE.Vector3(hPos.x + 0.62, 1.12, hPos.z + 0.02);
      const tgtPt = startPt.lerp(clashPt, u);
      const axisStart = new THREE.Vector3(0.42, 0.30, -0.85).normalize();
      // Overhead cross-guard angled cleanly above her bamboo hat into open sky!
      const axisClash = new THREE.Vector3(0.58, 0.44, -0.68).normalize();
      const bladeAxis = axisStart.lerp(axisClash, u).normalize();

      placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, tgtPt, bladeAxis, {
        elbowPoleWorld: heroPoleR,
        upHintWorld: new THREE.Vector3(-0.35, 0.92, 0.15),
        offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
        offhandPoleWorld: heroPoleL,
      });
    } else if (t < B4_CLASH_END) {
      const mashK = clamp01(clashMashCount / 5);
      const jitter = cState.inHitstop ? 0 : Math.sin(t * 48.0) * 0.012;
      const lockedPt = clashPt.clone();
      lockedPt.y += jitter;
      const bladeAxis = new THREE.Vector3(
        lerp(0.56, 0.68, mashK),
        lerp(0.38, 0.52, mashK),
        lerp(-0.74, -0.52, mashK),
      ).normalize();

      placeWeaponPointAtWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, lockedPt, bladeAxis, {
        elbowPoleWorld: heroPoleR,
        upHintWorld: new THREE.Vector3(-0.32, 0.94, 0.14),
        offhandAnchor: WEAPON_ANCHORS.liubaiBladeBrace,
        offhandPoleWorld: heroPoleL,
      });
    }

    // ==================== 2. SHI LEI (BOSS) HALBERD & TWO-HANDED GRIP ====================
    // Halberd shaft always passes across chest from right hand (-Z) past left shoulder (+Z) so BOTH hands stay <= 0.03m on shaft!
    const bPos = boss.root.position;

    if (t < B4_CROUCH_START) {
      const u = clamp01((t - B4_START) / (B4_CROUCH_START - B4_START));
      const strideBob = Math.sin(u * Math.PI * 4.0) * 0.10;
      const carryPt = new THREE.Vector3(bPos.x - 1.05, 1.42 + strideBob, bPos.z + 0.52);
      const halberdAxis = new THREE.Vector3(-0.82, 0.18 + strideBob * 0.3, 0.54).normalize();
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, carryPt, halberdAxis, {
        elbowPoleWorld: bossPoleR,
        upHintWorld: new THREE.Vector3(0, 1, 0),
      });
      lockBossTwoHandShaft(boss, bossPoleL, 0.44);
      return;
    }

    if (t < B4_LEAP_START) {
      // Crouch-launch: pull halberd UP overhead (centered above shoulders so BOTH hands stay glued to shaft!)
      const u = smooth(clamp01((t - B4_CROUCH_START) / (B4_LEAP_START - B4_CROUCH_START)));
      const carryPt = new THREE.Vector3(bPos.x - 1.05, 1.42, bPos.z + 0.52);
      const windPt = new THREE.Vector3(bPos.x + 0.28, 2.52, bPos.z + 0.24);
      const tgt = carryPt.lerp(windPt, u);
      const axisCarry = new THREE.Vector3(-0.82, 0.18, 0.54).normalize();
      const axisWind = new THREE.Vector3(0.32, 0.88, 0.34).normalize();
      const axis = axisCarry.lerp(axisWind, u).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, {
        elbowPoleWorld: new THREE.Vector3(0.5, -0.3, -0.7).normalize(),
        upHintWorld: new THREE.Vector3(-1, 0.2, 0),
      });
      lockBossTwoHandShaft(boss, new THREE.Vector3(0.3, -0.3, 0.85).normalize(), 0.42);
      return;
    }

    if (t < B4_CONTACT) {
      // Parabolic leap: slow overhead coil (0..0.72) -> EXPLOSIVE downward whip (0.72..1.00, last ~5 frames!)
      const airU = clamp01((t - B4_LEAP_START) / (B4_CONTACT - B4_LEAP_START));
      let swingAngle: number;
      if (airU < 0.72) {
        const wU = smooth(airU / 0.72);
        swingAngle = lerp(1.18, 2.15, wU);
      } else {
        const bU = clamp01((airU - 0.72) / 0.28);
        const burst = Math.pow(bU, 2.8);
        swingAngle = lerp(2.15, -0.34, burst);
      }

      const arcPivot = new THREE.Vector3(bPos.x - 0.08, bPos.y + 1.86, bPos.z + 0.14);
      const axisArc = new THREE.Vector3(
        -Math.cos(swingAngle) * 0.86,
        Math.sin(swingAngle),
        0.38 + Math.cos(swingAngle) * 0.14,
      ).normalize();

      const lockIn = airU < 0.78 ? 0 : Math.pow((airU - 0.78) / 0.22, 2.2);
      const arcPt = arcPivot.clone().addScaledVector(axisArc, 1.14);
      const tgtPt = arcPt.lerp(clashPt, lockIn);
      const finalAxis = axisArc.lerp(new THREE.Vector3(-0.80, -0.38, 0.46).normalize(), lockIn).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgtPt, finalAxis, {
        elbowPoleWorld: new THREE.Vector3(0.45, -0.42, -0.76).normalize(),
        upHintWorld: new THREE.Vector3(0.25, 0.96, -0.10),
      });
      lockBossTwoHandShaft(boss, new THREE.Vector3(0.30, -0.48, 0.82).normalize(), 0.44);
      return;
    }

    if (t < B4_CLASH_END) {
      // EXACT CONTACT & 5x CLASH LOCK: halberd plunges at crisp 30-35° downward angle onto Liu Bai's exact mid-blade!
      const exactHeroMid = getWeaponAnchorWorld(hero, WEAPON_ANCHORS.liubaiBladeMid, new THREE.Vector3());
      const mashK = clamp01(clashMashCount / 5);
      // Camera-side angled shaft (-0.78, -0.44 -> -0.16, +0.46) puts shaft RIGHT across both fists!
      const halberdAxis = new THREE.Vector3(
        -0.78,
        lerp(-0.44, -0.14, mashK),
        0.46,
      ).normalize();

      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, exactHeroMid, halberdAxis, {
        elbowPoleWorld: bossPoleR,
        upHintWorld: new THREE.Vector3(0.22, 0.96, -0.10),
      });
      lockBossTwoHandShaft(boss, bossPoleL, 0.46);
      return;
    }

    // 13.80..14.65: Knockback fling -> one-knee halberd brace -> push-up (BOTH hands stay on shaft!)
    if (!isMissPath) {
      if (t < B4_KNEEL_AT) {
        const u = clamp01((t - B4_CLASH_END) / (B4_KNEEL_AT - B4_CLASH_END));
        const flingU = smooth(clamp01(u / 0.35));
        const plantU = smooth(clamp01((u - 0.55) / 0.45));

        const flungPt = new THREE.Vector3(bPos.x + 0.15, bPos.y + 2.38, bPos.z + 0.22);
        const plantPt = new THREE.Vector3(bPos.x - 0.52, 0.66, bPos.z + 0.42);
        const tgt = clashPt.clone().lerp(flungPt, flingU).lerp(plantPt, plantU);
        const axis = new THREE.Vector3(-0.78, -0.14, 0.46)
          .lerp(new THREE.Vector3(0.22, 0.88, 0.42), flingU)
          .lerp(new THREE.Vector3(-0.22, -0.94, 0.24), plantU)
          .normalize();

        placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, {
          elbowPoleWorld: bossPoleR,
          upHintWorld: new THREE.Vector3(0, 1, 0),
        });
        lockBossTwoHandShaft(boss, bossPoleL, 0.42);
      } else {
        const riseU = smooth(clamp01((t - B4_RISE_START) / (B4_END - B4_RISE_START)));
        const plantPt = new THREE.Vector3(bPos.x - 0.54, lerp(0.62, 0.96, riseU), bPos.z + 0.44);
        const axis = new THREE.Vector3(lerp(-0.22, -0.40, riseU), lerp(-0.94, -0.84, riseU), 0.28).normalize();
        placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, plantPt, axis, {
          elbowPoleWorld: bossPoleR,
          upHintWorld: new THREE.Vector3(-1, 0, 0),
        });
        lockBossTwoHandShaft(boss, bossPoleL, 0.42);
      }
    } else {
      const u = clamp01((t - B4_CLASH_END) / (B4_END - B4_CLASH_END));
      const flingU = Math.sin(clamp01(u / 0.45) * Math.PI);
      const tgt = new THREE.Vector3(bPos.x - 0.66 + flingU * 0.35, 1.52 + flingU * 0.55, bPos.z + 0.44);
      const axis = new THREE.Vector3(-0.72 + flingU * 0.45, 0.30 + flingU * 0.50, 0.46).normalize();
      placeWeaponPointAtWorld(boss, WEAPON_ANCHORS.shileiHalberdClash, tgt, axis, {
        elbowPoleWorld: bossPoleR,
        upHintWorld: new THREE.Vector3(0, 1, 0),
      });
      lockBossTwoHandShaft(boss, bossPoleL, 0.44);
    }
  }
}
