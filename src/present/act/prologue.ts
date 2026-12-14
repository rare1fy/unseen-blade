// 开篇（act-29，用户选方案 1：「方案1开做吧」；设计见 docs/DESIGN.md「故事开篇与对话演出」「按钮说明、界面优化、开篇方案 1 开工」）。
// 那一夜（寒山坞，冷开场）→「七年后」→ 雪夜残村（序章第一间，一个人打几个黄巾哨兵）→ 雪夜破庙见褚雷，两三句后开打，他打不死，
// 到时候一杖把她砸倒 → 倒在雪里，镜头升高、雪往下落 → 天亮：收尸的杜五牵驴扒死人鞋，摸到她还有气，犹豫，把她拖走 → 破窑醒来。
// 这里只放演出的镜头（timeline 只交代事和氛围，台词走立绘对话，show.ts 在镜头之间插 talk()）。全是中远景，没有特写。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { Action, resetPose, rot, mov } from '../actors/rig';
import { fxRing, fxSparks, fxImpact, fxGlow, fxSmoke } from '../fx/fx';
import { addBlock } from '../fx/blocks';
import { fxBolt } from '../fx/skillFx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { setHurtBreath } from '../../audio/voice';
import { flashSky, currentStage } from '../scenes/stage';
import { PLAY } from '../scenes/props';
import { toon, glow } from '../look/toon';
import { onUpdate } from '../engine/world';
import { motionOf, bladeTip, bladeSpan } from './ninjaAct';
import { poseStoneBrace } from './stoneActing';
import { grip } from './foes/weapon_pose';
import { plantStance } from './foes/stageRig';
import { blood } from './blood';
import type { Foe, EKind } from './enemy';
import type { CineShot, V } from './timeline';
import type { BattleActor } from '../bestiary/battle';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface PrologueHost {
  hero: { a: BattleActor; pos: THREE.Vector3 };
  /** 11-18: her pose from the blow until she is lifted onto the donkey (Kneel) */
  kneel: Kneel;
  /** a person placed in the scene for the cutscene (杜五, the donkey); the host updates and removes them */
  person(id: 'duwu' | 'donkey', x: number, z: number, yaw: number): BattleActor;
  puppet(kind: EKind, x: number, z: number, faceX: number, faceZ: number): Foe;
  /** 11-19: a body held off the walls and the props (the game's clamp) — 石雷 walking off, not through the wall */
  hold?(p: THREE.Vector3, r: number): void;
}

/** 11-18 (用户：「第一个剧情杀，主角被打倒以后的动作太搞笑了，直接侧躺在地上，做成单膝跪地胸口持续溅血的idle效果」): struck down by
 *  石雷 she goes down on her right knee (the left foot planted ahead, the front shin near upright, the back toes tucked), bent over, the
 *  left hand pressed to the wound in her chest. The blow knocks the sabre out of her hand onto the snow ahead of her; at the line where
 *  her fingers reach for its hilt the right arm stretches toward it, shaking. She breathes in heaves; each one jolts her and the wound
 *  spurts, and it runs the whole time (drops from under her hand, a pool spreading in the snow). At dawn (dawn()) the bleeding has
 *  stopped, a dark pool is left and she has the sabre again, clutched to her (杜五：「怀里还抱着把好刀」): her fist on the hilt before her
 *  chest, the blade down along her right side, its point resting in the snow behind her, her head down.
 *  frame(a) runs every frame after a.update(dt) (the cutscene ticks, and as the hero's scriptPose through the talks). */
let HIP_H = -1;
const KNEE_Y = 0.055, FOOT_AHEAD = 0.4, BREATH = 1.7;
/** the arms' angles (x / y / z offsets on the rest pose): the left hand on the wound, the right one reaching, the right fist at dawn —
 *  fitted by measuring the hand against the wound on the lab floor (__dh.labPose.kneel, __dh.kneelArms) */
export const KNEEL_ARMS = { armL: [-0.02, -0.85, -0.48], foreL: [-1.77, 0, 0], handL: [0.2, 0, 0.25], armR: [-0.28, 0, -0.1], foreR: [-0.3, 0, 0], reachR: [-0.95, 0, -0.12], reachF: [0.15, 0, 0], gripR: [0.28, 0.64, -0.71], gripF: [-2.02, 0, 0] };
const smK = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// The chest follows her spine. The generic combat target is root-relative.
function woundPoint(a: BattleActor) { return a.bonePos('chest', -.02, .06, .16); }
export class Kneel {
  private on = false; private a: BattleActor | null = null; private lastT = 0; private t = 0;
  /** 0 → 1: her right arm going out toward the hilt on the snow (reachWant is where it is headed) */
  reach = 0; reachWant = 0;
  /** the wound still bleeding (spurts and drops); off at dawn */
  fresh = true;
  /** dawn: the sabre clutched to her, its point in the snow behind */
  grip = false;
  /** 11-19 (用户：「说完话以后主角应该要体力不支趴下，这样等杜五出现的时候才会感觉是死人」): she gives way after his words — 0 kneeling →
   *  1 face down in the snow (slumpWant is where it is headed; the fall takes ~0.9 s); at dawn she is found lying so */
  slump = 0; slumpWant = 0;
  private beat = 0; private jerk = 0; private dripT = 0; private pooled = false;
  private sword: {
    g: THREE.Object3D; p0: THREE.Vector3; q0: THREE.Quaternion; p1: THREE.Vector3; q1: THREE.Quaternion;
    t: number; dur: number; arc: number; spins: number; stab: boolean; vibT: number; sparkT: number; spinAxis: THREE.Vector3;
  } | null = null;
  private bladeLen = 0;
  private snap: Array<[THREE.Object3D, THREE.Vector3, THREE.Euler]> = [];
  /** the blow lands: from here she sinks onto the knee (over ~0.6 s, out of the hit she is playing). Keep already-launched spinning sword if present! */
  start(keepSword = false) {
    this.on = true; this.lying = false; this.slump = this.slumpWant = 0; this.t = 0;
    this.reach = this.reachWant = 0; this.fresh = true; this.grip = false; this.pooled = false;
    this.beat = 0.9; this.jerk = 0; this.a = null;
    if (!keepSword) this.dropSword();
  }
  /** the next morning (a new hero actor, the same place): lying still, the blood stopped, the sabre by her hand */
  dawn() { this.on = true; this.t = 99; this.fresh = false; this.grip = false; this.lying = true; this.reach = this.reachWant = 0; this.slump = this.slumpWant = 1; this.pooled = false; this.jerk = 0; this.a = null; this.dropSword(); }
  /** dawn: she has lain there all night — the sabre lies in the snow by her hand (laid there, not thrown), nothing moves */
  private lying = false;
  get active() { return this.on; }
  /** done with it (she is lifted onto the donkey): the loose sabre goes */
  stop() { this.on = false; this.dropSword(); }
  private dropSword() { if (this.sword) { this.sword.g.removeFromParent(); this.sword = null; } }
  /** act-156: disarm launch — knocks her sabre high into the air, spinning two full rotations end-over-end before stabbing point-first into the snow and quivering! */
  launchSword(a: BattleActor, hold?: (p: THREE.Vector3, r: number) => void, recoil = 0) {
    this.dropSword();
    const w = a.bones.weapon, parent = currentStage()?.root ?? a.root.parent; if (!w || !parent) return;
    a.root.updateMatrixWorld(true);
    const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3(); w.matrixWorld.decompose(p0, q0, s0);
    w.visible = false;
    const g = w.clone(true); g.visible = true; g.traverse(o => { if (!o.userData.weaponBaseHidden) o.visible = true; });
    const f = V3(Math.sin(a.yaw), 0, Math.cos(a.yaw)), right = V3(-f.z, 0, f.x);
    const p1 = a.home.clone().addScaledVector(f, 0.95 - recoil).addScaledVector(right, 0.95).setY(0);
    hold?.(p1, 0.35);
    // Point-first steep diagonal stab (~74° downward into the snow, hilt & crimson tassel angled clearly above snow)
    const dir = f.clone().multiplyScalar(0.24).addScaledVector(right, 0.14).add(V3(0, -0.96, 0)).normalize();
    const side = V3(0, 1, 0).cross(dir);
    if (side.lengthSq() < 1e-4) side.copy(right); else side.normalize();
    const up = dir.clone().cross(side).normalize();
    const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, dir));
    g.position.copy(p1); g.quaternion.copy(q1); g.scale.copy(s0); parent.add(g); g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g);
    p1.y += -0.10 - box.min.y;
    g.position.copy(p0); g.quaternion.copy(q0);
    this.sword = { g, p0, q0, p1, q1, t: 0, dur: .62, arc: 1.54, spins: 2, stab: true, vibT: 0, sparkT: 0, spinAxis: side.clone() };
  }
  /** Skipping goes straight to the grounded pose. Never replay a missed
   * disarm, impact, or blade landing over the first line of dialogue. */
  settleFall(a: BattleActor, hold?: PrologueHost['hold']) {
    if (!this.on) this.start(true);
    if (!this.sword) this.launchSword(a, hold);
    const s = this.sword;
    if (s) {
      s.t = 1; s.vibT = 0;
      s.g.position.copy(s.p1); s.g.quaternion.copy(s.q1);
    }
    this.t = Math.max(this.t, .72);
    this.frame(a);
  }
  /** advance the spinning/quivering sword even before kneel starts (during the disarm shot) */
  tickSword(dt: number) { this.flySword(dt); }
  frame(a: BattleActor) {
    if (!this.on) return;
    if (a !== this.a) { this.a = a; this.lastT = a.t; }
    const dt = Math.max(0, Math.min(0.1, a.t - this.lastT)); this.lastT = a.t; this.t += dt;
    const e = smK((this.t - 0.1) / 0.55);
    const reachSpd = this.reachWant > this.reach ? 6.8 : 3.4;
    this.reach += (this.reachWant - this.reach) * Math.min(1, dt * reachSpd);
    // (the fall forward: slow to start — she sways — then all at once, the last of it a heavy drop into the snow)
    if (this.slumpWant > this.slump) { const was = this.slump; this.slump = Math.min(1, this.slump + dt / 0.9); if (was < 0.7 && this.slump >= 0.7) { setHurtBreath(false); cue('bodyFall', 0.7); snowPuff(a.home.clone().addScaledVector(V3(Math.sin(a.yaw), 0, Math.cos(a.yaw)), 0.6).setY(0.05)); } }
    if (e < 1) { this.snap.length = 0; for (const b of Object.values(a.bones)) if (b) this.snap.push([b, b.position.clone(), b.rotation.clone()]); }
    this.pose(a, dt);
    if (this.slump > 0) this.prone(a, this.slump);
    if (e < 1) for (const [b, p, r] of this.snap) { b.position.lerpVectors(p, b.position, e); b.rotation.set(r.x + (b.rotation.x - r.x) * e, r.y + (b.rotation.y - r.y) * e, r.z + (b.rotation.z - r.z) * e); }
    // the ponytail and the blindfold's tails hang down her back (stiff chains: with the head bowed they'd stick up)
    const f = V3(Math.sin(a.yaw), 0, Math.cos(a.yaw)), side = V3(Math.cos(a.yaw), 0, -Math.sin(a.yaw));
    hangChains(a, (n) => V3(0, -1, 0).addScaledVector(f, n.startsWith('hr') ? -0.45 : -0.3).addScaledVector(side, n.startsWith('bfA') ? 0.18 : n.startsWith('bfB') ? -0.18 : 0), e);
    if (this.grip) this.plant(a);
    if (this.t > 0.15 && !this.sword && !this.grip) {
      if (this.lying) { this.knockSword(a); const sw = this.sword as { t: number } | null; if (sw) sw.t = 1; }
      else this.launchSword(a);
    }
    this.flySword(dt);
    this.bleed(a, dt);
  }
  private pose(a: BattleActor, dt: number) {
    const b = a.bones; resetPose(b);
    a.root.position.copy(a.home).setY(0); a.root.rotation.set(0, a.yaw, 0); a.body.position.set(0, 0, 0); a.body.rotation.set(0, 0, 0); a.body.scale.set(1, 1, 1);
    if (b.weapon) b.weapon.visible = this.grip;
    const H = hipHeight(a), T = b.shinL ? b.shinL.position.length() : 0.35, S = b.footL ? b.footL.position.length() : 0.28, ANK = H - T - S;
    // breathing in heaves; a spurt is a jolt (the shoulders hunch, the head drops) that eases off
    const live = this.grip ? 0.25 : 1, br = Math.sin((this.t / BREATH) * Math.PI * 2) * live;
    this.jerk = Math.max(0, this.jerk - dt / 0.4); const jk = this.jerk > 0 ? Math.sin(Math.PI * this.jerk) : 0;
    // the right knee on the snow: the thigh a little ahead of upright, the shin back and up to the tucked toes
    const tR = -0.12, hipY = KNEE_Y + T * Math.cos(tR), hz = -0.04;
    mov(b.hips, 0, hipY - H + 0.006 * br, hz);
    rot(b.legR, tR, 0, -0.07); rot(b.shinR, Math.PI / 2 + 0.3 - tR); rot(b.footR, 0);
    // the left foot flat on the snow ahead (two-bone IK in the leg's plane: the knee up, the shin near upright)
    { const dz = FOOT_AHEAD - hz, dy = ANK - hipY, L = Math.min(T + S - 1e-4, Math.hypot(dz, dy));
      const al = Math.acos(Math.max(-1, Math.min(1, (T * T + L * L - S * S) / (2 * T * L)))), be = Math.atan2(dz, -dy);
      const tL = -(be + al), sL = Math.PI - Math.acos(Math.max(-1, Math.min(1, (T * T + S * S - L * L) / (2 * T * S))));
      rot(b.legL, tL, 0, 0.1); rot(b.shinL, sL); rot(b.footL, -(tL + sL)); }
    // bent over the wound; turned a little toward the sabre as she reaches; lower and stiller by morning
    const r = this.reach, dawn = this.grip ? 1 : 0;
    rot(b.spine, 0.32 + 0.2 * r + 0.06 * dawn + 0.03 * br + 0.1 * jk, -0.14 * r - 0.1 * dawn, -0.05 * r);
    rot(b.chest, 0.14 + 0.04 * dawn - 0.03 * br + 0.12 * jk, -0.06 * r);
    // (the head bowed ~50° in all, ~60° by morning — more and the top of her head faces the camera)
    rot(b.neck, 0.08 + 0.04 * dawn + 0.05 * jk); rot(b.head, 0.12 + 0.06 * dawn + 0.1 * jk - 0.12 * r, 0.06 * Math.sin(this.t * 0.7) * live, 0.05 * Math.sin(this.t * 0.9) * live);
    // the left hand pressed to the wound (harder in each jolt)
    const K = KNEEL_ARMS;
    rot(b.armL, K.armL[0] - 0.08 * jk, K.armL[1], K.armL[2]); rot(b.foreL, K.foreL[0] - 0.1 * jk, K.foreL[1], K.foreL[2]); rot(b.handL, K.handL[0], K.handL[1], K.handL[2]);
    // the right arm: hanging; or out for the hilt, shaking; or (dawn) its fist on the planted sabre
    const shake = r * (0.04 * Math.sin(this.t * 31) + 0.025 * Math.sin(this.t * 53 + 1.3)) * (this.fresh ? 1 : 0.2);
    if (this.grip) { rot(b.armR, K.gripR[0], K.gripR[1], K.gripR[2]); rot(b.foreR, K.gripF[0], K.gripF[1], K.gripF[2]); }
    else { rot(b.armR, K.armR[0] + K.reachR[0] * r + shake, K.armR[1] + K.reachR[1] * r, K.armR[2] + K.reachR[2] * r); rot(b.foreR, K.foreR[0] + K.reachF[0] * r + shake * 0.6, K.foreR[1] + K.reachF[1] * r, K.foreR[2] + K.reachF[2] * r); rot(b.handR, 0.35 * r); }
  }
  /** she gives way (k 0 → 1): from the kneel, the trunk pitches forward past the knee, the hands come off the wound and out to break
   *  nothing, and she lies face down in the snow — the body pivots at the knee on the ground, the head turned to one side, the legs
   *  straightening out behind. Laid over the kneel pose (k = 1: the kneel is gone) */
  private prone(a: BattleActor, k: number) {
    const b = a.bones, e = k < 0.45 ? 0.35 * (k / 0.45) ** 2 : 0.35 + 0.65 * (1 - (1 - (k - 0.45) / 0.55) ** 2);
    // the whole body pitches forward about the knee on the snow (it is ~0.5 m ahead of the hips' ground point when she kneels)
    const pitch = (Math.PI / 2 - 0.08) * e, piv = 0.06;
    a.body.rotation.set(pitch, 0, 0.12 * e); a.body.position.set(0, piv * Math.sin(pitch) * 0.3 + 0.1 * e, (1 - Math.cos(pitch)) * 0.15 + 0.32 * e);
    // the hips back to their standing height as she goes (the kneel dropped them ~0.3 m; left there, the straightened legs reached
    //  below the root and the feet sank into the snow once she lay down)
    { const hp = b.hips as (THREE.Object3D & { rest?: { p: THREE.Vector3 } }) | undefined; if (hp?.rest) { hp.position.y += (hp.rest.p.y - hp.position.y) * e; hp.position.z += (hp.rest.p.z - hp.position.z) * e; } }
    // the legs: from the kneel to lying straight behind her (the knees undo, the feet lie on their tops)
    const back = e;
    for (const s of ['L', 'R'] as const) {
      const leg = b['leg' + s], shin = b['shin' + s], ft = b['foot' + s]; if (!leg || !shin || !ft) continue;
      leg.rotation.x *= 1 - back; shin.rotation.x *= 1 - back * 0.9; ft.rotation.x = ft.rotation.x * (1 - back) + 0.9 * back;
      leg.rotation.z += (s === 'L' ? 0.08 : -0.1) * back;
    }
    // the trunk straightens along the snow; the head turned to her right, cheek down (lifts slightly when grabbing Du Wu's wrist!)
    const grab = this.lying ? smK(this.reach) : 0;
    if (b.spine) { b.spine.rotation.x *= 1 - e; if (grab > 0) b.spine.rotation.y -= 0.18 * grab; }
    if (b.chest) { b.chest.rotation.x *= 1 - e; if (grab > 0) b.chest.rotation.y -= 0.14 * grab; }
    if (b.neck) b.neck.rotation.x = b.neck.rotation.x * (1 - e) - 0.25 * e - 0.16 * grab;
    if (b.head) { b.head.rotation.x = b.head.rotation.x * (1 - e) - 0.1 * e - 0.24 * grab; b.head.rotation.y = b.head.rotation.y * (1 - e) + (1.05 - 0.35 * grab) * e; }
    // the arms: off the wound, flung out ahead and to the side as she goes down, lying slack in the snow;
    // during PRO_DAWN 「扣住他手腕」, `this.reach` (0 -> 1) snaps her pale right arm straight UP off the snow to lock onto Du Wu's wrist!
    for (const [arm, fore, sx] of [[b.armL, b.foreL, 1], [b.armR, b.foreR, -1]] as const) {
      if (!arm || !fore) continue;
      if (sx < 0 && grab > 0.005) {
        const gShiver = 0.025 * Math.sin(this.t * 44) * grab;
        arm.rotation.set(
          arm.rotation.x * (1 - e) - (2.55 + 1.52 * grab) * e + gShiver,
          arm.rotation.y * (1 - e) + 0.26 * grab * e,
          arm.rotation.z * (1 - e) + (sx * 0.5 + 0.38 * grab) * e,
        );
        fore.rotation.x = fore.rotation.x * (1 - e) - (0.35 + 0.58 * grab) * e;
      } else {
        arm.rotation.set(arm.rotation.x * (1 - e) - 2.55 * e, arm.rotation.y * (1 - e), arm.rotation.z * (1 - e) + sx * 0.5 * e);
        fore.rotation.x = fore.rotation.x * (1 - e) - 0.35 * e;
      }
    }
  }
  /** her sabre knocked out of her hand by the blow: it flies a little and lands flat on the snow ahead of her, to her right */
  private knockSword(a: BattleActor) {
    const w = a.bones.weapon, parent = currentStage()?.root ?? a.root.parent; if (!w || !parent) return;
    a.root.updateMatrixWorld(true);
    const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3(); w.matrixWorld.decompose(p0, q0, s0);
    const g = w.clone(true); g.visible = true; g.traverse(o => { if (!o.userData.weaponBaseHidden) o.visible = true; });
    const f = V3(Math.sin(a.yaw), 0, Math.cos(a.yaw)), right = V3(-f.z, 0, f.x);
    const dir = f.clone().multiplyScalar(0.55).addScaledVector(right, 0.84).normalize();   // (the blade across her front-right, the hilt nearest her hand)
    const q1 = new THREE.Quaternion().setFromRotationMatrix(flatBasis(dir));
    const p1 = a.home.clone().addScaledVector(f, 0.72).addScaledVector(right, 0.12).setY(0);
    g.position.copy(p1); g.quaternion.copy(q1); g.scale.copy(s0); parent.add(g); g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g); p1.y += 0.006 - box.min.y;
    g.position.copy(p0); g.quaternion.copy(q0);
    this.sword = { g, p0, q0, p1, q1, t: 0, dur: 0.42, arc: 0.45, spins: 0, stab: false, vibT: 0, sparkT: 0, spinAxis: right.clone() };
  }
  private flySword(dt: number) {
    const s = this.sword; if (!s) return;
    if (s.t < 1) {
      s.t = Math.min(1, s.t + dt / Math.max(0.1, s.dur)); const u = s.t;
      s.g.position.lerpVectors(s.p0, s.p1, u).add(V3(0, s.arc * 4 * u * (1 - u), 0));
      if (s.spins > 0) {
        // Spin two full rotations end-over-end around the blade's side axis, landing cleanly on q1 at u = 1
        const qBase = new THREE.Quaternion().slerpQuaternions(s.q0, s.q1, Math.min(1, u * 1.15));
        const qSpin = new THREE.Quaternion().setFromAxisAngle(s.spinAxis, (1 - u) * Math.PI * 2 * s.spins);
        s.g.quaternion.copy(qSpin).multiply(qBase);
        s.sparkT -= dt;
        if (s.sparkT <= 0 && u < 0.94) {
          s.sparkT = 0.045;
          addBlock(s.g.position.clone(), { size: 0.06, col: 0xfff6dc, bright: 1.9, life: 0.22, shrink: 0.15, grav: 1.5, v: V3((Math.random() - 0.5) * 1.2, 0.4, (Math.random() - 0.5) * 1.2) });
        }
      } else {
        s.g.quaternion.slerpQuaternions(s.q0, s.q1, Math.min(1, u * 1.3));
      }
      if (u >= 1) {
        s.g.position.copy(s.p1); s.g.quaternion.copy(s.q1);
        cue(s.stab ? 'bladeRing' : 'parry', s.stab ? 0.9 : 0.22);
        if (s.stab) {
          cue('land', 0.52); s.vibT = 0.72;
          const impactAt = V3(s.p1.x, 0.06, s.p1.z);
          snowPuff(impactAt);
          for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2 + Math.random() * 0.4;
            addBlock(impactAt.clone(), { size: 0.075, col: 0xeef4fc, bright: 1.1, life: 0.45, shrink: 0.2, grav: 9.5, floor: 0.04, v: V3(Math.cos(ang) * 1.6, 1.8 + Math.random() * 1.1, Math.sin(ang) * 1.6) });
          }
        } else {
          snowPuff(s.p1.clone().setY(0.05));
        }
      }
    } else if (s.stab && s.vibT > 0) {
      // Quiver/twang cleanly after stabbing point-first into the snow
      s.vibT = Math.max(0, s.vibT - dt);
      const el = 0.72 - s.vibT;
      const amp = Math.sin(el * 46) * Math.exp(-el * 4.8) * 0.13;
      const qVib = new THREE.Quaternion().setFromAxisAngle(s.spinAxis, amp);
      s.g.quaternion.copy(qVib).multiply(s.q1);
    }
  }
  /** dawn: the sabre held to her — from her fist before the chest the blade runs down past her right hip to the snow behind her */
  private plant(a: BattleActor) {
    const w = a.bones.weapon; if (!w || !w.parent) return;
    a.root.updateMatrixWorld(true);
    const grip = new THREE.Vector3(); w.getWorldPosition(grip);
    if (!this.bladeLen) this.bladeLen = Math.max(0.3, bladeTip(a).distanceTo(grip));
    const f = V3(Math.sin(a.yaw), 0, Math.cos(a.yaw)), right = V3(-f.z, 0, f.x), h = Math.max(0, grip.y - 0.02);
    const out = f.clone().multiplyScalar(-0.72).addScaledVector(right, 0.7).normalize(), d = Math.sqrt(Math.max(0, this.bladeLen * this.bladeLen - h * h));
    const dir = out.multiplyScalar(d).add(V3(0, -h, 0)).normalize();
    const side = V3(0, 1, 0).cross(dir).normalize();   // (the flat of the blade faces sideways, the edge forward)
    const qw = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, dir.clone().cross(side), dir));
    const qp = new THREE.Quaternion(); w.parent.getWorldQuaternion(qp); w.quaternion.copy(qp.invert().multiply(qw)); w.updateMatrixWorld(true);
  }
  private bleed(a: BattleActor, dt: number) {
    const c = a.bones.chest; if (!c) return;
    const f = V3(Math.sin(a.yaw), 0, Math.cos(a.yaw));
    if (!this.pooled && this.t > (this.fresh ? 1.0 : 0)) { this.pooled = true; const p = a.home.clone().addScaledVector(f, 0.22); blood.pool(p.x, p.z, this.fresh ? 0.7 : 1.1, this.fresh ? 120 : 600); }
    if (!this.fresh || this.t < 0.3) return;
    const wound = woundPoint(a);
    // it runs all the time (from under her hand) …
    this.dripT -= dt; while (this.dripT <= 0) { this.dripT += 0.09; blood.drip(wound); }
    // … and with each heave it spurts and she jolts
    this.beat -= dt; if (this.beat <= 0) { this.beat += BREATH; this.jerk = 1; blood.spray(wound, f.clone().add(V3(0, -0.4, 0)).normalize(), 9, 0.45); }
  }
}
/** a basis whose +z runs along dir on the ground and whose +x (the blade's thickness) points up: a sabre lying flat */
function flatBasis(dir: THREE.Vector3) { const x = V3(0, 1, 0), z = dir.clone().setY(0).normalize(), y = z.clone().cross(x); return new THREE.Matrix4().makeBasis(x, y, z); }
/** her hips' height standing (the rig at rest, measured once) */
function hipHeight(a: BattleActor) {
  const hips = a.bones.hips as (THREE.Object3D & { rest?: { p: THREE.Vector3 } }) | undefined;
  if (HIP_H < 0 && hips) {
    const r = a.root.position.clone(), rr = a.root.rotation.clone(), bp = a.body.position.clone(), brot = a.body.rotation.clone(), hp0 = hips.position.clone();
    if (hips.rest) hips.position.copy(hips.rest.p);
    a.body.rotation.set(0, 0, 0); a.body.position.set(0, 0, 0); a.root.position.set(0, 0, 0); a.root.rotation.set(0, 0, 0); a.root.updateMatrixWorld(true);
    const hp = new THREE.Vector3(); hips.getWorldPosition(hp); HIP_H = Math.max(0.4, hp.y);
    hips.position.copy(hp0); a.root.position.copy(r); a.root.rotation.copy(rr); a.body.position.copy(bp); a.body.rotation.copy(brot); a.root.updateMatrixWorld(true);
  }
  return HIP_H > 0 ? HIP_H : 0.75;
}

/** act-40 (用户：「刘白被驼走的动画，人就这么粘在骡子旁边……僵硬过头了」): her body slung across the donkey's back — face down, the waist
 *  on its spine, the trunk and arms hanging down one side, the legs down the other, everything limp and swinging a little with the
 *  stride (ph = the donkey's walk phase). (x, y, z) is the top of its back, yaw its heading */
export function drapeOver(a: BattleActor, x: number, y: number, z: number, yaw: number, ph: number) {
  // (act-44 用户：「人还是没有被驮着，纯是头顶地面，腰部没有弯曲挂在骡子背上」: measured on the heroine's rig — the hips 0.75 m up;
  //  a positive spine angle bends forward, a positive thigh angle swings the leg BACK (so the legs hang with a negative one; the last
  //  version had them backward and stood her on her head); every bone starts from its rest pose so nothing of the fall is left in)
  const b = a.bones; resetPose(b);
  if (b.weapon) b.weapon.visible = false;   // (杜五 has her sabre: 「在火堆边烤着呢」 — she gets it back at the end of the wake)
  if (HIP_H < 0 && b.hips) { a.body.rotation.set(0, 0, 0); a.body.position.set(0, 0, 0); a.root.position.set(0, 0, 0); a.root.rotation.set(0, 0, 0); a.root.updateMatrixWorld(true); const hp = new THREE.Vector3(); b.hips.getWorldPosition(hp); HIP_H = Math.max(0.4, hp.y); }
  const sw = Math.sin(ph), sw2 = Math.sin(ph * 2 + 0.6);
  a.root.position.set(x, y + Math.abs(sw) * 0.02, z); a.root.rotation.set(0, yaw + Math.PI / 2, 0);
  // face down across the back (head toward the root's +z), the hips on the root a hand above the back
  a.body.rotation.set(Math.PI / 2, 0, 0.04 * sw); a.body.position.set(0, 0.13, -HIP_H);
  // the trunk folds down over the far side, the head hangs; the arms hang on past the head toward the ground, swinging
  rot(b.spine, 1.0 + 0.04 * sw2); rot(b.chest, 0.45); rot(b.neck, 0.2); rot(b.head, 0.3, 0.12 * sw);
  rot(b.armL, -2.7 + 0.1 * sw, 0, 0.12); rot(b.foreL, -0.25); rot(b.armR, -2.7 - 0.1 * sw, 0, -0.12); rot(b.foreR, -0.3);
  // the legs hang down the near side, the knees a little bent, out of step with the arms
  rot(b.legL, -1.35 + 0.06 * sw2, 0, 0.05); rot(b.shinL, 0.35); rot(b.footL, 0.25); rot(b.legR, -1.35 - 0.06 * sw2, 0, -0.05); rot(b.shinR, 0.4); rot(b.footR, 0.25);
  // the ponytail's knot and the blindfold's knot hang a hand off the ground: the tails lie out along the ground, away from the donkey's
  // flank, the two blindfold tails a little apart, trailing a touch behind with the step
  a.root.updateMatrixWorld(true); const hd = new THREE.Vector3(); (b.head ?? b.hips)!.getWorldPosition(hd);
  const out = V3(hd.x - x, 0, hd.z - z); if (out.lengthSq() < 1e-4) out.set(Math.cos(yaw), 0, -Math.sin(yaw)); out.normalize();
  const fw = V3(Math.sin(yaw), 0, Math.cos(yaw));
  hangChains(a, (n) => out.clone().add(fw.clone().multiplyScalar((n.startsWith('bfA') ? 0.45 : n.startsWith('bfB') ? -0.45 : 0) - 0.25 + 0.1 * sw)).setY(-0.12));
}

/** act-44 (用户：「躺着那个更扯，头都插进墙了，起来的时候直接以足底为圆心旋转」): lying on her back (k = 0) and getting up (k → 1)
 *  with the hips as the pivot — up on her elbows, sitting with the legs out along the ground, rocking forward onto her feet into a
 *  squat, standing. The root is where her hips are (her head toward the root's −z, her feet +z); the feet stay put from the squat
 *  on, so she ends standing `GETUP_STEP` m ahead of the root (the caller moves her there and clears the body offset). */
export const GETUP_STEP = 0.45;
/** her hips' height lying and sitting on 孙媪's mat (the mat is one 7 cm cell of straw; the pelvis rests on it) */
const MAT_HIP = 0.18, MAT_TOP = 0.07;
export function getUpPose(a: BattleActor, k: number, jolt = 0, turnAway = 0) {
  const b = a.bones; resetPose(b);
  if (b.weapon) b.weapon.visible = false;
  if (HIP_H < 0 && b.hips) { const r = a.root.position.clone(), ry = a.root.rotation.y; a.body.rotation.set(0, 0, 0); a.body.position.set(0, 0, 0); a.root.position.set(0, 0, 0); a.root.rotation.set(0, 0, 0); a.root.updateMatrixWorld(true); const hp = new THREE.Vector3(); b.hips.getWorldPosition(hp); HIP_H = Math.max(0.4, hp.y); a.root.position.copy(r); a.root.rotation.y = ry; }
  const H = HIP_H > 0 ? HIP_H : 0.75, sm = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)), seg = (a0: number, a1: number) => sm((k - a0) / (a1 - a0));
  // 1 on her back → up on her elbows → 2 sitting, legs out → 3a the knees drawn up (the feet slide back) → 3b rocking forward over the
  // feet into a squat → 4 standing up on them
  const u1 = seg(0, 0.2), u2 = seg(0.2, 0.45), u3a = seg(0.45, 0.58), u3 = seg(0.58, 0.74), u4 = seg(0.74, 1);
  const T = b.shinL ? b.shinL.position.length() : 0.35, S = b.footL ? b.footL.position.length() : 0.28, ANK = H - T - S;
  // the trunk's tilt about the hips (−π/2 = flat; lying, the shoulders a little up — her neck on the mat's wooden headrest)
  const th = -Math.PI / 2 + 0.12 + 0.45 * u1 + (Math.PI / 2 - 0.57) * u2;
  const SQ = 0.225, hy = MAT_HIP + (0.31 - MAT_HIP) * u3 + (H - 0.31) * u4, hz = SQ * u3 + (GETUP_STEP - SQ) * u4;
  a.body.rotation.set(th, 0, 0); a.body.position.set(0, hy - H * Math.cos(th), hz - H * Math.sin(th));
  // the legs: flat along the mat while she lies and sits up (against the trunk's tilt, the knees easing up a little); from sitting
  // on, two-bone IK on an ankle spot — slid back as the knees come up, then nailed GETUP_STEP ahead while she rocks over her feet
  // and stands (the soles flat, never sliding; on the straw, sinking into it as her weight comes on)
  let thigh: number, shin: number, foot: number;
  if (k < 0.45) { thigh = -(th + Math.PI / 2) - 0.25 * u2; shin = 0.62 * u2; foot = 0; }
  else {
    const az = 0.6 - (0.6 - GETUP_STEP) * u3a, ay = ANK + MAT_TOP * (1 - u4);
    const dz = az - hz, dy = ay - hy, L = Math.min(T + S - 1e-4, Math.hypot(dz, dy));
    const al = Math.acos(Math.max(-1, Math.min(1, (T * T + L * L - S * S) / (2 * T * L)))), be = Math.atan2(dz, -dy);
    thigh = -(be + al); shin = Math.PI - Math.acos(Math.max(-1, Math.min(1, (T * T + S * S - L * L) / (2 * T * S)))); foot = -(thigh + shin) * Math.max(u3a, u3);
  }
  const spread = 0.05 * (1 - u4);
  rot(b.legL, thigh, 0, spread); rot(b.legR, thigh, 0, -spread); rot(b.shinL, shin); rot(b.shinR, shin); rot(b.footL, foot); rot(b.footR, foot);
  // the trunk and head: the head rolled aside on the headrest while she lies, chin up on the elbows, a lean forward to rise;
  // wake jolt lifts head/chest sharply & reaches right hand to empty hip; turnAway averts face sharply toward kiln wall
  const j = jolt * (1 - u1);
  rot(b.spine, 0.2 * u2 * (1 - u3) + 0.55 * u3 * (1 - u4) + 0.26 * j); rot(b.chest, 0.1 * u3 * (1 - u4) + 0.14 * j);
  rot(b.head, -0.15 * u1 * (1 - u2) - 0.18 * j, 0.4 * (1 - u1) + 0.72 * turnAway * (1 - u2), 0.1 * (1 - u1) - 0.14 * turnAway * (1 - u2));
  // the arms: limp at her sides; back as props on the elbows; hands down beside the hips sitting; reaching forward to rise
  const prop = u1 * (1 - u2), sit = u2 * (1 - u3), rise = u3 * (1 - u4);
  for (const [arm, fore, sx] of [[b.armL, b.foreL, 1], [b.armR, b.foreR, -1]] as const) {
    const grabHip = sx < 0 ? j : 0;
    rot(arm, 0.75 * prop + 0.35 * sit - 0.7 * rise - 0.52 * grabHip, 0.35 * grabHip, sx * (0.18 * (1 - u1) + 0.12 * sit - 0.1 * grabHip));
    rot(fore, -1.3 * prop - 0.15 * sit - 0.5 * rise - 0.85 * grabHip);
  }
  // the ponytail and the blindfold's tails: fanned out sideways on the mat by her head while she lies (not out past the mat's end),
  // falling back down her back as she sits up
  // (all to her right, away from 孙媪's medicine stove — by its fire the white hair glared)
  const up = 1 - u2; if (up > 0) hangChains(a, (n) => V3(-1, -0.08 - 0.9 * u1, n.startsWith('hr') ? 0.1 : n.startsWith('bfA') ? -0.6 : -0.25), up);
}

/** act-44: the ponytail (hrA…) and the blindfold's tails (bfA…, bfB…) turned so each chain's line points along dir(name) in the
 *  world (gravity, or spread on a mat) — they are stiff chains hung off the head, so with the head upside down they'd stand up;
 *  w < 1 = only part of the way */
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3(), _id = new THREE.Quaternion();
export function hangChains(a: BattleActor, dir: (name: string) => THREE.Vector3, w = 1) {
  a.root.updateMatrixWorld(true);
  for (const [name, b] of Object.entries(a.bones)) {
    if (!b || !b.parent || !/^(hr|bf)[A-Z]1$/.test(name)) continue;
    const base = name.slice(0, -1), end = a.bones[base + '3'] ?? a.bones[base + '2']; if (!end) continue;
    b.getWorldPosition(_p0); end.getWorldPosition(_p1); const cur = _p1.sub(_p0); if (cur.lengthSq() < 1e-6) continue;
    _q.setFromUnitVectors(cur.normalize(), dir(name).normalize()); if (w < 1) _q.slerp(_id, 1 - w);
    b.getWorldQuaternion(_q2); _q.multiply(_q2); b.parent.getWorldQuaternion(_q2); b.quaternion.copy(_q2.invert().multiply(_q)); b.updateMatrixWorld(true);
  }
}

/** act-37 (用户：「人物的动作也很僵硬，也有很多穿模的问题」): a cutscene camera stays over the yard — inside the walls left, right and
 *  behind (the 2x stage's court), free to stand back in front (the open side), never lower than a man's head — so a shot set relative
 *  to where she fell can't end up inside the buildings beyond the wall */
export function inYard(v: V): V { return [Math.max(PLAY.x0 + 0.8, Math.min(PLAY.x1 - 0.8, v[0])), Math.max(2.5, v[1]), Math.max(PLAY.z0 + 0.8, Math.min(PLAY.z1 + 12, v[2]))]; }
const camKey = (k: { pos: V; look: V; fov: number }) => ({ ...k, pos: inYard(k.pos) });
/** act-37 (用户：「开场的战斗不是雪夜吗，光影上明明就是大白天」): the snowy night's warm points — iron braziers on three legs, a fire
 *  of glowing blocks that dances and a warm light that flickers with it; they are things in the yard (a solid round each) */
const BRAZIERS = new Set<{ g: THREE.Group; light: THREE.PointLight; flames: THREE.Mesh[]; s: number }>();
/** the fire of the brazier (or the paper of the lantern) this light belongs to (12-05 the black walk: a lamp is out until the
 *  last sweep lights it) */
export function brazierFlames(light: THREE.PointLight) { for (const b of BRAZIERS) if (b.light === light) return b.flames; return LANTERNS.get(light) ?? null; }
const LANTERNS = new WeakMap<THREE.PointLight, THREE.Mesh[]>();
/** 12-05 (the black walk's last frame wanted lamps further off than the yard's four braziers): a hanging lantern of blocks —
 *  dark caps, a paper body that glows, a red tassel — its body at (x, y, z); `arm` is the way to what holds it (a wall
 *  bracket), and with `pole` (the ground's height there) a post stands at the arm's end. `noLight` builds the voxel lantern
 *  without adding its own PointLight (so nearby lanterns can share one light within the mobile 6-light budget). */
export function lantern(x: number, y: number, z: number, o: { arm: [number, number]; pole?: number; roof?: boolean; scale?: number; noLight?: boolean; lightOff?: [number, number, number]; lightI?: number; lightD?: number; lightDecay?: number }) {
  const g = new THREE.Group(), wood = toon(0x2a221c), s = o.scale ?? 1;
  const box = (w: number, h: number, d: number, m: THREE.Material, px: number, py: number, pz: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(px, py, pz); b.castShadow = true; g.add(b); return b; };
  const body = box(0.28 * s, 0.35 * s, 0.28 * s, glow(0xffb45a, 2.3), 0, y, 0); body.castShadow = false;
  box(0.35 * s, 0.07 * s, 0.35 * s, wood, 0, y + 0.21 * s, 0); box(0.35 * s, 0.07 * s, 0.35 * s, wood, 0, y - 0.21 * s, 0);
  box(0.07 * s, 0.21 * s, 0.07 * s, wood, 0, y + 0.35 * s, 0); box(0.07 * s, 0.21 * s, 0.07 * s, toon(0xa8302a), 0, y - 0.35 * s, 0);
  const [ax, az] = o.arm, len = Math.hypot(ax, az) + 0.14;
  box(Math.abs(ax) > Math.abs(az) ? len : 0.1, 0.1, Math.abs(ax) > Math.abs(az) ? 0.1 : len, wood, ax / 2, y + 0.49 * s, az / 2);
  if (o.roof) {
    const tile = toon(0x303642);
    box(0.70 * s, 0.07, 0.56 * s, tile, ax * 0.2, y + 0.58 * s, az * 0.2);
    box(0.49 * s, 0.07, 0.42 * s, tile, ax * 0.2, y + 0.65 * s, az * 0.2);
  }
  if (o.pole != null) { const h = y + 0.56 * s - o.pole; box(0.14, h, 0.14, wood, ax, o.pole + h / 2, az); box(0.35, 0.14, 0.35, toon(0x4a4a50), ax, o.pole + 0.07, az); }
  let light: THREE.PointLight | null = null;
  if (!o.noLight) {
    light = new THREE.PointLight(0xffa048, o.lightI ?? 5.6, o.lightD ?? 10, o.lightDecay ?? 1.5);
    const [lx, ly, lz] = o.lightOff ?? [-ax * 0.4, 0, -az * 0.4];
    light.position.set(lx, y + ly, lz); g.add(light);
    LANTERNS.set(light, [body]);
  }
  g.position.set(x, 0, z);
  return { g, light, body };
}
let brazT = 0;
onUpdate((dt) => {
  brazT += dt;
  for (const b of BRAZIERS) {
    if (!b.g.parent) { BRAZIERS.delete(b); continue; }
    const k = 1 + Math.sin(brazT * 9 + b.s) * 0.12 + Math.sin(brazT * 23 + b.s * 2) * 0.07;
    b.light.intensity = 4.2 * k;
    b.flames.forEach((f, i) => { const q = 1 + Math.sin(brazT * (7 + i) + b.s + i) * 0.18; f.scale.set(q, 1.1 * q + 0.15 * Math.sin(brazT * 11 + i), q); });
  }
});
export function brazier(x: number, z: number) {
  const g = new THREE.Group(), iron = toon(0x2a2a30), ironL = toon(0x4a4a54);
  const box = (w: number, h: number, d: number, m: THREE.Material, px: number, py: number, pz: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(px, py, pz); o.castShadow = true; g.add(o); return o; };
  for (const [lx, lz] of [[-0.22, -0.22], [0.22, -0.22], [0, 0.26]]) box(0.06, 0.8, 0.06, iron, lx, 0.4, lz);
  box(0.66, 0.1, 0.66, iron, 0, 0.82, 0); box(0.72, 0.16, 0.08, ironL, 0, 0.92, 0.33); box(0.72, 0.16, 0.08, ironL, 0, 0.92, -0.33); box(0.08, 0.16, 0.72, ironL, 0.33, 0.92, 0); box(0.08, 0.16, 0.72, ironL, -0.33, 0.92, 0);
  box(0.5, 0.08, 0.5, toon(0x3a1a10), 0, 0.92, 0);   // coals
  const flames: THREE.Mesh[] = [];
  for (const [fx, fz, h, c] of [[0, 0, 0.36, 0xffb040], [-0.12, 0.08, 0.24, 0xff7a2a], [0.12, -0.06, 0.26, 0xff8a30], [0.02, -0.12, 0.18, 0xffd070]] as Array<[number, number, number, number]>) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, 0.14).translate(0, h / 2, 0), glow(c, 2.2)); f.position.set(fx, 0.96, fz); g.add(f); flames.push(f);
  }
  const light = new THREE.PointLight(0xff9a4a, 4.2, 8, 1.6); light.position.set(0, 1.4, 0); g.add(light);
  g.position.set(x, 0, z); BRAZIERS.add({ g, light, flames, s: x * 1.7 + z });
  return g;
}

/** act-36 (用户：「timeline里面的死人堆，就那么几个，算啥死人堆」): a field of the dead that costs a few draw calls — each body is posed once
 *  (on its side, its back or face down, limbs thrown out), then every visible mesh of every body is baked into world space and merged by
 *  material; the actors themselves are thrown away. The pile never moves again (the dead do not breathe). */
export function bakeStill(roots: THREE.Object3D[], parent: THREE.Object3D) {
  const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const r of roots) {
    r.updateMatrixWorld(true);
    r.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh || !m.visible || Array.isArray(m.material)) return;
      let vis = true; for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) { vis = false; break; }
      if (!vis) return;
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld); const key = m.material as THREE.Material;
      (groups.get(key) ?? groups.set(key, []).get(key)!).push(g);
    });
  }
  const out: THREE.Mesh[] = [];
  for (const [mat, gs] of groups) {
    // (geometries with a different attribute set than the first are merged on their own — never dropped)
    const sets = new Map<string, THREE.BufferGeometry[]>();
    for (const g of gs) { const k = Object.keys(g.attributes).sort().join(',') + (g.index ? '|i' : ''); (sets.get(k) ?? sets.set(k, []).get(k)!).push(g); }
    for (const list of sets.values()) {
      const merged = mergeGeometries(list, false); for (const g of list) g.dispose(); if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; parent.add(mesh); out.push(mesh);
    }
  }
  return out;
}
/** the dead in the temple yard at dawn: the ones given first (he stops at them), then heaps and strays around (deterministic) */
function deadField(ox: number, oz: number, named: Array<[EKind, number, number]>) {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const kinds: EKind[] = ['hj_mob', 'hj_mob', 'hj_blade', 'hj_mob', 'hj_archer', 'hj_blade', 'hj_mob'];
  const out: Array<{ k: EKind; x: number; z: number; y: number; yaw: number; how: 0 | 1 | 2; r: () => number }> = [];
  const free = (x: number, z: number) => Math.hypot(x - ox, z - oz) > 1.6 && out.every(o => Math.hypot(o.x - x, o.z - z) > 0.9 || o.y > 0);
  for (const [k, x, z] of named) out.push({ k, x, z, y: 0, yaw: rnd() * 6.28, how: 0, r: rnd });
  // heaps: two or three bodies, the upper ones lying across the lower (raised, turned)
  const heaps: Array<[number, number, number]> = [[-5.5, -2.5, 3], [4.8, -3.6, 3], [-3.2, -6.4, 2], [6.2, 2.8, 2], [-7.4, 3.2, 3], [2.6, -7.8, 2], [-1.6, 6.8, 2], [7.6, -7.0, 2], [-8.6, -6.0, 2]];
  for (const [hx, hz, n] of heaps) {
    const x0 = ox + hx, z0 = oz + hz; if (!free(x0, z0)) continue;
    for (let i = 0; i < n; i++) out.push({ k: kinds[Math.floor(rnd() * kinds.length)], x: x0 + (rnd() - 0.5) * 0.5, z: z0 + (rnd() - 0.5) * 0.5, y: i * 0.24, yaw: rnd() * 6.28, how: (i === 0 ? 0 : Math.floor(rnd() * 3)) as 0 | 1 | 2, r: rnd });
  }
  // strays: alone, face down or on their backs, across the yard
  for (let t = 0; t < 60 && out.length < 34; t++) {
    const x = ox + (rnd() - 0.5) * 18, z = oz + (rnd() - 0.5) * 16; if (!free(x, z)) continue;
    out.push({ k: kinds[Math.floor(rnd() * kinds.length)], x, z, y: 0, yaw: rnd() * 6.28, how: Math.floor(rnd() * 3) as 0 | 1 | 2, r: rnd });
  }
  return out;
}
/** pose a body as it fell: 0 on its side, 1 on its back, 2 face down; arms and legs thrown out (a little different each one) */
export function layDead(a: BattleActor, how: 0 | 1 | 2, r: () => number) {
  const b = a.bones, rz = (n: string, v: number) => { if (b[n]) b[n].rotation.z = v; }, rx = (n: string, v: number) => { if (b[n]) b[n].rotation.x = v; };
  a.body.rotation.set(0, 0, 0); a.body.position.set(0, 0, 0);
  if (how === 0) { a.body.rotation.z = Math.PI / 2; a.body.rotation.y = (r() - 0.5) * 0.6; a.body.position.set(0.12, 0.12, 0); }
  else if (how === 1) { a.body.rotation.x = -Math.PI / 2; a.body.position.set(0, 0.1, -0.05); }
  else { a.body.rotation.x = Math.PI / 2; a.body.position.set(0, 0.1, 0.05); }
  rz('armL', 0.5 + r() * 1.1); rz('armR', -(0.4 + r() * 1.2)); rx('armL', (r() - 0.5) * 1.2); rx('armR', (r() - 0.5) * 1.2);
  rx('legL', (r() - 0.3) * 0.9); rx('legR', (r() - 0.7) * 0.9); rz('legL', 0.05 + r() * 0.25); rz('legR', -(0.05 + r() * 0.25));
  if (b.head) { b.head.rotation.y = (r() - 0.5) * 1.2; b.head.rotation.z = (r() - 0.5) * 0.5; }
}

// Four short transfers under the robe. Each support foot has a fixed mark
// in the courtyard while the hips travel over it. The last one closes the stance.
const CUI_REACH = 1.35, FALL_RETREAT = .54;
export function snapFall(h: PrologueHost, boss: Foe, origin: THREE.Vector3) {
  const hero = h.hero.a, foe = boss.a;
  const axis = origin.clone().sub(boss.pos).setY(0).normalize();
  h.hero.pos.copy(origin).addScaledVector(axis, FALL_RETREAT);
  boss.pos.copy(origin).addScaledVector(axis, -CUI_REACH);
  for (const actor of [hero, foe]) {
    actor.act?.cancel(); actor.act = null; actor.warp = null;
    actor.off.set(0, 0, 0); actor.setRunning(false);
    actor.home.copy(actor === hero ? h.hero.pos : boss.pos);
    actor.root.position.copy(actor.home);
    actor.update(0);
  }
  h.kneel.settleFall(hero, h.hold);
  setHurtBreath(true);
}

const CUI_MARKS = [0, 0, .29, .71, 1, 1];
function cuiClosingSteps(a: BattleActor, u: number, distance: number) {
  const b = a.bones, hips = b.hips;
  const k = Math.min(3, Math.floor(u * 4)), swing = u * 4 - k;
  const s = smK(u), lift = Math.sin(Math.PI * swing) ** 2;
  const travel = distance / a.root.scale.z;
  const fixed = (CUI_MARKS[k + 1] - s) * travel;
  const free = (THREE.MathUtils.lerp(CUI_MARKS[k], CUI_MARKS[k + 2], smK(swing)) - s) * travel;
  const thigh = -b.shinL.rest!.p.y, shin = -b.footL.rest!.p.y;
  const len = thigh + shin, z = Math.max(Math.abs(fixed), Math.abs(free));
  const sink = len - Math.sqrt(Math.max(0, len ** 2 - z ** 2)) + .012 * Math.sin(Math.PI * u);
  hips.position.copy(hips.rest!.p); hips.position.y -= sink;
  hips.rotation.set(0, 0, 0);
  // Give the hem room to fold as the knees flex.
  if (b.robe1) b.robe1.position.y = b.robe1.rest!.p.y + .8 * sink;
  for (const side of ['L', 'R'] as const) {
    const planted = (k % 2 ? 'R' : 'L') === side;
    const [hip, knee, ankle] = solveFootIK(thigh, shin, len - sink, 0, planted ? 0 : .06 * lift, planted ? fixed : free);
    b['leg' + side].rotation.set(hip, 0, 0);
    b['shin' + side].rotation.set(knee, 0, 0);
    b['foot' + side].rotation.set(ankle, 0, 0);
  }
}

/** Keep the crossed blades, open palm and falling knee on the same side of the axis. */
export function fallShots(h: PrologueHost, boss: Foe, onSettled?: () => void): CineShot[] {
  const hp = () => h.hero.pos, b = () => boss.pos;
  const cui = boss.kind === 'cx_boss', start = b().clone(), axis = hp().clone().sub(start).setY(0);
  const distance = Math.max(0, axis.length() - CUI_REACH);
  axis.normalize();
  const hero = h.hero.a, foe = boss.a;
  const mark = hp().clone(), recoil = cui ? FALL_RETREAT : 0;
  let disarmed = false, struck = false, down = false;
  const close = (t: number, dt: number) => {
    const u = THREE.MathUtils.clamp((t - .04) / .60, 0, 1);
    if (cui) {
      const d = distance * smK(u);
      const speed = distance * 6 * u * (1 - u) / .60;
      boss.pos.copy(start).addScaledVector(axis, d);
      foe.home.copy(boss.pos);
      foe.setRunning(speed > .05, speed, foe.yaw);
    }
    hero.update(dt); foe.update(dt);
    if (cui) {
      if (u < 1) cuiClosingSteps(foe, u, distance);
      // Keep her braced as the light comes back. The sound of his boots
      // draws her chin round before her guard opens.
      const listen = smK((t - .08) / .18) - smK((t - .30) / .26);
      if (!disarmed) {
        poseStoneBrace(hero, 1);
        rot(hero.bones.neck, -.12 * listen, .18 * listen, -.11 * listen);
        // Meet the upturned edge while the sabre is still in her grip.
        const span = bladeSpan(hero), bind = span.root.lerp(span.tip, .34);
        const target = foe.bones.root.worldToLocal(bind.clone());
        const k = smK((t - .54) / .24);
        const dx = target.x + .43, dz = target.z - .49;
        grip(foe.bones, 'R', -.43, .79, .49,
          -Math.atan2(target.y - .79 + .04, Math.hypot(dx, dz)), Math.atan2(dx, dz), k);
        if (t >= .78) {
          disarmed = true;
          fxSparks(bind, 0xfff6d0, 16, 4.5);
          cue('parry', .94); cue('bladeRing', .77); shake(.18);
          h.kneel.launchSword(hero, h.hold, recoil);
          hero.play(new Action('hurt', .37, .12, { power: 1.1 }));
        }
      } else {
        const follow = smK((t - .78) / .16);
        grip(foe.bones, 'R', -.43 + .55 * follow, .79 + .7 * follow, .49,
          -.36 - .67 * follow, .93, 1 - smK((t - .94) / .18));
      }
    }
    h.kneel.tickSword(dt);
  };
  const basis = () => {
    const mx = (hp().x + b().x) / 2, mz = (hp().z + b().z) / 2;
    let dx = b().x - hp().x, dz = b().z - hp().z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    return { mx, mz, dx, dz, nx: -dz, nz: dx };
  };
  const steps: NonNullable<CineShot['at']> = cui ? [
    [.19, () => cue('land', .27)],
    [.34, () => cue('land', .33)],
    [.49, () => { cue('land', .4); foe.play(new Action('attack', .58, .5)); }],
    [.64, () => { cue('land', .53); snowPuff(foe.bonePos('footL')); }],
  ] : [];
  return [
    // Shot 1: the hooked sabre leaves her hand.
    { dur: cui ? 1.22 : 0.82, ease: 'out',
      from: () => { const { mx, mz, nx, nz } = basis(); return camKey({ pos: [mx + nx * 6.1, 3.0, mz + nz * 6.1] as V, look: [mx, 1.25, mz] as V, fov: 36 }); },
      to: () => { const { mx, mz, nx, nz } = basis(); return camKey({ pos: [mx + nx * 5.65, 2.85, mz + nz * 5.65] as V, look: [mx, 1.35, mz] as V, fov: 35 }); },
      at: [
        [0, () => {
          foe.root.visible = true; foe.body.visible = true;
          boss.yaw = foe.yaw = Math.atan2(axis.x, axis.z);
          hero.yaw = Math.atan2(-axis.x, -axis.z);
          if (!cui) return;
          for (const a of [hero, foe]) {
            a.act?.cancel(); a.act = null; a.warp = null;
            a.walkK = 0; a.setRunning(false, 0, a.yaw);
            a.off.set(0, 0, 0); a.knock.v = a.knock.x = 0;
          }
          Object.assign(motionOf(hero), { run: 0, charge: 0, air: 0, land: 0, flip: 0, dart: 0,
            brake: 0, skid: 0, squat: 0, coil: 0, ready: .8 });
        }],
        [0.10, () => { if (!cui) foe.roar(); cue(boss.kind === 'hj_boss' ? 'roar' : 'draw', .74); }],
        ...steps,
        [.48, () => {
          if (cui) return;
          if (boss.kind === 'hj_boss') {
            flashSky(1); fxBolt(V3(b().x, 24, b().z), V3(b().x, 3.4, b().z), 0xd8c8ff, { width: 0.5, life: 0.4, bright: 0.7 }); cue('thunder', 1);
          } else {
            foe.play(new Action('atk2', 0.44, 0.22));
            fxSparks(h.hero.a.chest().add(V3(0, 0.25, 0)), 0xfff6d0, 22, 5.2);
            fxRing(h.hero.a.chest().add(V3(0, 0.15, 0)), 0xffe4a0, 2.0, { life: 0.4 } as never);
            cue('parry', 1); cue('bladeRing', 0.85); shake(0.28);
            h.kneel.launchSword(h.hero.a, h.hold);
            h.hero.a.play(new Action('hurt', 0.35, 0.12, { power: 1.2 }));
          }
        }],
      ],
      tick: close },
    // Shot 2: let the loose sabre land before the palm arrives. Hold contact
    // for a beat, then separate the silhouettes as her boots skid in the snow.
    { dur: 1.02, ease: 'out',
      from: () => { const { mx, mz, dx, dz, nx, nz } = basis(); return camKey({ pos: [mx + nx * 5.55 - dx * 1.24, 2.62, mz + nz * 5.55 - dz * 1.24] as V, look: [mx, 1.15, mz] as V, fov: 35 }); },
      to: () => { const { mx, mz, dx, dz, nx, nz } = basis(); return camKey({ pos: [mx + nx * 5.32 - dx * 1.14, 2.52, mz + nz * 5.32 - dz * 1.14] as V, look: [mx, 1.10, mz] as V, fov: 35 }); },
      at: [[.23, () => cue('whoosh', .74)]],
      tick: (t, dt) => {
        const retreat = smK((t - .45) / .32);
        if (cui && retreat > 0) {
          hp().copy(mark).addScaledVector(axis, recoil * retreat);
          hero.home.copy(hp());
        }
        hero.update(dt); foe.update(dt);
        if (cui) {
          const load = smK(t / .18) - smK((t - .18) / .18);
          const drive = smK((t - .18) / .18) - smK((t - .48) / .38);
          const b = foe.bones;
          mov(b.hips, 0, -.048 * drive, .115 * drive);
          rot(b.spine, -.09 * load + .39 * drive, .14 * load - .59 * drive);
          rot(b.neck, -.26 * drive, .43 * drive);
          plantStance(foe, .012, .04, drive);
          const p = b.root.worldToLocal(woundPoint(hero));
          grip(b, 'L', .43 + (p.x - .43) * drive, 1.24 + (p.y - 1.24) * drive,
            .33 + (Math.min(1.13, p.z - .055) - .33) * drive, -.25, -.42, load + drive);
        }
        if (!struck && t >= .36) {
          struck = true;
          const p = woundPoint(hero);
          fxImpact(p, 0xffedc1, 1.15, { stop: false });
          fxSparks(p, 0xffe5b4, 8, 2.7);
          cue('hitKick', 1); shake(.26);
        }
        if (struck && !down && t >= .45) {
          down = true;
          hero.play(new Action('hurt', .58, .1, { power: 2 }));
          cue('hurt', .86); cue('skid', .92);
          snowPuff(hero.bonePos('footR'));
          h.kneel.start(true); setHurtBreath(true);
        }
        if (down) h.kneel.frame(hero); else h.kneel.tickSword(dt);
      } },
    // Shot 3: HARD CUT to intimate low angle on kneeling Liu Bai — knee hits snow, chest spurts blood, quivering blade beside her!
    { dur: 1.15, ease: 'out',
      from: () => { const { dx, dz, nx, nz } = basis(); return camKey({ pos: [hp().x + nx * 4.50 - dx * .72, 2.24, hp().z + nz * 4.50 - dz * .72] as V, look: [hp().x + dx * .35, .96, hp().z + dz * .35] as V, fov: 37 }); },
      to: () => { const { dx, dz, nx, nz } = basis(); return camKey({ pos: [hp().x + nx * 4.16 - dx * .48, 1.98, hp().z + nz * 4.16 - dz * .48] as V, look: [hp().x + dx * .27, .82, hp().z + dz * .27] as V, fov: 36 }); },
      at: [
        [.10, () => { cue('land', .73); snowPuff(hero.bonePos('shinR')); blood.spray(woundPoint(hero), V3(Math.sin(h.hero.a.yaw), -0.3, Math.cos(h.hero.a.yaw)).normalize(), 18, 0.8); }],
        [.50, () => onSettled?.()],
      ],
      tick: (_t, dt) => { h.hero.a.update(dt); if (down) h.kneel.frame(h.hero.a); else h.kneel.tickSword(dt); boss.a.update(dt); } },
  ];
}
/** after his line (act-169 3-cut montage): collapse into snow -> low over-body cut as Cui Xuan walks coldly away -> soaring crane-up isolation */
export function snowShots(h: PrologueHost, boss: Foe): CineShot[] {
  const p = h.hero.pos.clone();
  const away = (() => { const dx = boss.pos.x - p.x, dz = boss.pos.z - p.z, l = Math.hypot(dx, dz) || 1; const ax = dx / l * 0.5, az = dz / l * 0.5 + 1; const m = Math.hypot(ax, az) || 1; return { x: ax / m, z: az / m }; })();
  const stepBoss = (dt: number) => {
    const was = boss.pos.clone(); boss.pos.x += away.x * dt * 1.3; boss.pos.z += away.z * dt * 1.3; h.hold?.(boss.pos, boss.d.r);
    const mx = boss.pos.x - was.x, mz = boss.pos.z - was.z, v = Math.hypot(mx, mz) / Math.max(1e-4, dt);
    if (v > 0.05) boss.a.yaw = Math.atan2(mx, mz); boss.a.setRunning(v > 0.4, v);
  };
  return [
    // Shot 1: Intimate low cut as her strength fails and she pitches face-down into the snow
    { dur: 1.85, ease: 'inOut',
      from: camKey({ pos: [p.x + 2.8, 2.25, p.z + 3.6], look: [p.x, 0.42, p.z], fov: 34 }),
      to: camKey({ pos: [p.x + 2.5, 2.35, p.z + 3.8], look: [p.x, 0.22, p.z + 0.25], fov: 33 }),
      at: [[0.15, () => { h.kneel.slumpWant = 1; }]],
      tick: (_t, dt) => { h.hero.a.update(dt); h.kneel.frame(h.hero.a); boss.a.update(dt); } },
    // Shot 2: HARD CUT to low over-her-body reverse angle watching Cui Xuan turn & walk coldly off into the dark court
    { dur: 2.25, ease: 'out',
      from: camKey({ pos: [p.x - away.x * 3.0 + 1.4, 2.25, p.z - away.z * 3.0 + 1.4], look: [boss.pos.x, 1.05, boss.pos.z], fov: 35 }),
      to: camKey({ pos: [p.x - away.x * 3.4 + 1.2, 2.45, p.z - away.z * 3.4 + 1.6], look: [boss.pos.x + away.x * 1.6, 1.0, boss.pos.z + away.z * 1.6], fov: 36 }),
      at: [[0.12, () => { boss.a.yaw = Math.atan2(away.x, away.z); }]],
      tick: (t, dt) => { h.hero.a.update(dt); h.kneel.frame(h.hero.a); if (t > 0.25) stepBoss(dt); boss.a.update(dt); } },
    // Shot 3: HARD CUT to soaring high isolation crane-out as snow buries the silent courtyard
    { dur: 3.35, ease: 'inOut',
      from: camKey({ pos: [p.x + 1.8, 6.8, p.z + 5.8], look: [p.x, 0.2, p.z - 0.5], fov: 38 }),
      to: camKey({ pos: [p.x + 1.0, 13.0, p.z + 7.2], look: [p.x, 0, p.z - 1.0], fov: 40 }),
      tick: (_t, dt) => { h.hero.a.update(dt); h.kneel.frame(h.hero.a); stepBoss(dt); boss.a.update(dt); } },
  ];
}
/** act-30 (用户：「人物的动画、穿模那些问题必须好好解决一下了，不然看起来太滑稽了」): the people really walk (legs, arms, bob — the
 *  hooks read walkPh), crouch over what they pick at, and the dead and the unconscious do not move at all (their poses are set once
 *  and never updated again) */
type Walker = BattleActor & { walkPh?: number; kneel?: number };
const place = (a: BattleActor, x: number, z: number, yaw: number) => { a.home.set(x, 0, z); a.yaw = yaw; a.root.position.set(x, 0, z); a.root.rotation.y = yaw; };
/** dawn: the snow has stopped; a lean man with a grey donkey picks over the dead (boots, coins) and comes to her */
export function dawnShots(h: PrologueHost, at: { x: number; z: number }, dead: Array<[EKind, number, number]>, out: { duwu: BattleActor | null; donkey: BattleActor | null }): CineShot[] {
  const ox = at.x, oz = at.z;
  let duwu: Walker | null = null, donkey: Walker | null = null; const corpses: Foe[] = [];
  // where he goes: in from the left, a stop (crouched) at each body, then to her
  // (11-18: she kneels now, facing where she fell — he comes to stand a step in front of her, a little to her right where the sabre is,
  //  not into her: the old end point was beside a body lying flat)
  const hy = h.hero.a.yaw, stop: [number, number, number] = [ox + Math.sin(hy) * 1.15 - Math.cos(hy) * 0.35, oz + Math.cos(hy) * 1.15 + Math.sin(hy) * 0.35, 0];
  const way: Array<[number, number, number]> = [[ox - 9.2, oz + 5.2, 0], ...dead.slice(0, 2).map(([, x, z]) => [x + 0.8, z + 0.5, 0.85] as [number, number, number]), stop];
  let seg = 0, segT = 0, dwell = 0, crouch = 0, heading = 0;
  const fx = { x: ox - 3.6, z: oz + 2.6 };
  const cam = () => { const d = duwu as Walker | null; if (d) { fx.x += ((d.home.x + ox) / 2 - fx.x) * 0.08; fx.z += ((d.home.z + oz) / 2 - fx.z) * 0.08; }
    return camKey({ pos: [fx.x + 5.0, 4.4, fx.z + 6.0] as V, look: [fx.x, 0.6, fx.z] as V, fov: 38 }); };
  const step = (dt: number) => {
    if (!duwu || !donkey) return;
    if (dwell > 0) {
      dwell -= dt; crouch = Math.min(1, crouch + dt * 4); if (dwell < 0.28) crouch = Math.max(0, crouch - dt * 7);
      duwu.walkPh = undefined; donkey.walkPh = undefined; duwu.kneel = crouch; if (dwell <= 0) { duwu.kneel = 0; crouch = 0; }
    } else if (seg < way.length - 1) {
      const [x0, z0] = way[seg], [x1, z1, d1] = way[seg + 1], L = Math.hypot(x1 - x0, z1 - z0), dur = Math.max(0.25, L / 1.9); segT += dt;
      const k = Math.min(1, segT / dur); heading = Math.atan2(x1 - x0, z1 - z0);
      duwu.walkPh = (duwu.walkPh ?? 0) + dt * 8.6; donkey.walkPh = (donkey.walkPh ?? 0) + dt * 7.4; duwu.kneel = 0;
      place(duwu, x0 + (x1 - x0) * k, z0 + (z1 - z0) * k, heading);
      if (k >= 1) { seg++; segT = 0; if (d1 > 0) { dwell = d1; cue('coin', 0.25); } }
    } else { duwu.walkPh = undefined; donkey.walkPh = undefined; duwu.kneel = 0; duwu.yaw = Math.atan2(ox - duwu.home.x, oz - duwu.home.z); }
    // the donkey keeps a pace behind him, on his line
    const bx = duwu.home.x - Math.sin(heading) * 1.9, bz = duwu.home.z - Math.cos(heading) * 1.9;
    place(donkey, donkey.home.x + (bx - donkey.home.x) * Math.min(1, dt * 3.5), donkey.home.z + (bz - donkey.home.z) * Math.min(1, dt * 3.5), heading);
    duwu.update(dt); donkey.update(dt);
  };
  return [
    // Shot 1: Wide dawn establishing — frozen corpses across the snowy ditch; Du Wu & grey donkey enter far-left
    { dur: 2.7, ease: 'out', from: camKey({ pos: [ox + 9.2, 8.6, oz + 12.6], look: [ox - 2.0, 0.25, oz + 1.0], fov: 40 }), to: camKey({ pos: [ox + 7.6, 7.6, oz + 11.2], look: [ox - 2.0, 0.25, oz + 1.2], fov: 38 }),
      at: [[0, () => {
        const roots: THREE.Object3D[] = [];
        for (const d of deadField(ox, oz, dead)) {
          const f = h.puppet(d.k, d.x, d.z, d.x + Math.sin(d.yaw), d.z + Math.cos(d.yaw)); f.a.update(0.016); layDead(f.a, d.how, d.r);
          f.a.root.position.set(d.x, d.y, d.z); f.a.root.rotation.y = d.yaw; f.a.root.userData.still = true; roots.push(f.a.root); corpses.push(f);
        }
        const st = currentStage(); if (st) { bakeStill(roots, st.root); for (const r of roots) r.visible = false; }
        duwu = h.person('duwu', way[0][0], way[0][1], 0) as Walker; donkey = h.person('donkey', way[0][0] - 1.9, way[0][1], 0) as Walker; out.duwu = duwu; out.donkey = donkey;
      }]],
      tick: (_t, dt) => { step(dt); h.hero.a.update(dt); h.kneel.frame(h.hero.a); } },
    // Shot 2: HARD CUT to low ground-level medium following Du Wu looting the fallen soldiers
    { dur: 2.9, ease: 'linear',
      from: () => camKey({ pos: [dead[0][1] + 4.4, 2.85, dead[0][2] + 4.6] as V, look: [dead[0][1] + 0.5, 0.65, dead[0][2] + 0.3] as V, fov: 36 }),
      to: () => camKey({ pos: [dead[1][1] + 4.2, 2.75, dead[1][2] + 4.4] as V, look: [dead[1][1] + 0.4, 0.65, dead[1][2] + 0.2] as V, fov: 35 }),
      tick: (_t, dt) => { step(dt); h.hero.a.update(dt); h.kneel.frame(h.hero.a); } },
    // Shot 3: HARD CUT to low over-Liu-Bai-in-foreground shot as Du Wu & donkey approach and halt beside her bright sabre!
    { dur: 3.1, ease: 'out',
      from: () => camKey({ pos: [ox + 4.2, 2.55, oz + 4.6] as V, look: [ox - 0.6, 0.55, oz + 0.3] as V, fov: 36 }),
      to: () => camKey({ pos: [ox + 3.8, 2.45, oz + 4.2] as V, look: [ox - 0.2, 0.50, oz + 0.2] as V, fov: 35 }),
      tick: (_t, dt) => { step(dt); h.hero.a.update(dt); h.kneel.frame(h.hero.a); } },
  ];
}
/** act-114 skip-safety for dawnShots: guarantees duwu & donkey are spawned and parked cleanly beside Liu Bai even if player skipped */
export function snapDawn(h: PrologueHost, at: { x: number; z: number }, out: { duwu: BattleActor | null; donkey: BattleActor | null }) {
  const hy = h.hero.a.yaw;
  const sx = at.x + Math.sin(hy) * 1.15 - Math.cos(hy) * 0.35, sz = at.z + Math.cos(hy) * 1.15 + Math.sin(hy) * 0.35;
  const faceYaw = Math.atan2(at.x - sx, at.z - sz);
  if (!out.duwu) out.duwu = h.person('duwu', sx, sz, faceYaw);
  if (!out.donkey) out.donkey = h.person('donkey', sx - Math.sin(faceYaw) * 1.9, sz - Math.cos(faceYaw) * 1.9, faceYaw);
  const d = out.duwu as Walker, k = out.donkey as Walker;
  d.walkPh = undefined; d.kneel = 0; k.walkPh = undefined;
  place(d, sx, sz, faceYaw);
  place(k, sx - Math.sin(faceYaw) * 1.9, sz - Math.cos(faceYaw) * 1.9, faceYaw);
  d.update(0.016); k.update(0.016);
}
/** after his words: he kneels to her, looks round; then (a cut) she lies across the donkey's back and he leads it away */
/** the top of the grey donkey's back (m) */
const DONKEY_BACK = 1.02;
export function loadShots(h: PrologueHost, who: { duwu: BattleActor | null; donkey: BattleActor | null }): CineShot[] {
  const duwu = who.duwu as Walker | null, donkey = who.donkey as Walker | null, p = h.hero.pos.clone();
  let crouch = 0; const dir = Math.atan2(-1, 0.35);   // away to the left, toward the yard's way out
  return [
    { dur: 2.6, ease: 'inOut', from: camKey({ pos: [p.x + 4.2, 2.8, p.z + 4.6], look: [p.x, 0.5, p.z], fov: 34 }),
      at: [[1.0, () => { if (duwu) duwu.yaw += 0.6; }], [1.6, () => { if (duwu) duwu.yaw -= 1.1; }], [2.1, () => cue('land', 0.3)]],
      tick: (_t, dt) => { h.hero.a.update(dt); h.kneel.frame(h.hero.a); if (!duwu) return; crouch = Math.min(1, crouch + dt * 2.5); duwu.kneel = crouch; duwu.walkPh = undefined; duwu.update(dt); donkey?.update(dt); } },
    // she is across the donkey's back now; he leads it off, she rides along limp
    { dur: 5.5, ease: 'linear', from: camKey({ pos: [p.x + 7.5, 5.2, p.z + 8.5], look: [p.x - 2.5, 0.6, p.z + 1.5], fov: 38 }),
      at: [[0, () => {
        h.kneel.stop();
        if (!duwu || !donkey) return;
        place(donkey, p.x - 0.6, p.z + 0.9, dir); place(duwu, p.x - 0.6 + Math.sin(dir) * 1.5, p.z + 0.9 + Math.cos(dir) * 1.5, dir); duwu.kneel = 0;
      }]],
      tick: (t, dt) => {
        if (!duwu || !donkey) return;
        const v = 1.0 * Math.min(1, t * 1.5);
        duwu.walkPh = (duwu.walkPh ?? 0) + dt * 6.5 * Math.min(1, t * 1.5); donkey.walkPh = (donkey.walkPh ?? 0) + dt * 6 * Math.min(1, t * 1.5);
        place(duwu, duwu.home.x + Math.sin(dir) * v * dt, duwu.home.z + Math.cos(dir) * v * dt, dir);
        place(donkey, donkey.home.x + Math.sin(dir) * v * dt, donkey.home.z + Math.cos(dir) * v * dt, dir);
        // her: slung across its back, limp, swinging with its stride (act-40)
        drapeOver(h.hero.a, donkey.home.x, DONKEY_BACK, donkey.home.z, dir, donkey.walkPh ?? 0);
        duwu.update(dt); donkey.update(dt);
      } },
  ];
}
/** snow in the air for the snow shots (the room's weather does it in play; the cutscenes add a little more near the camera) */
export function snowPuff(p: THREE.Vector3) { fxSmoke(p.clone().setY(0.2), 0xe8eef8, 2, { r: 0.4, spd: 0.4, up: 0.3, s: 0.3, life: 0.8, alpha: 0.4 }); fxGlow(p, 0xffffff, 0.3, 0.2, 0.5); fxSparks(p, 0xffffff, 2, 1); }

/** act-114 (pro_fall): Cui Xuan approaches the kneeling heroine, half-crouches (robe-safe: 3-tier silk robe folds neatly onto snow
 *  without floor sink or boot poke-through), extends his right hand gently toward her white blindfold, pauses, and stands back up. */
export class CuiInspect {
  private on = false;
  private boss: Foe | null = null;
  private target = new THREE.Vector3();
  private heroPos = new THREE.Vector3();
  private crouch = 0; private crouchWant = 0;
  private reach = 0; private reachWant = 0;
  private hold?: (p: THREE.Vector3, r: number) => void;
  start(boss: Foe, heroPos: THREE.Vector3, hold?: (p: THREE.Vector3, r: number) => void) {
    this.on = true; this.boss = boss; this.heroPos.copy(heroPos); this.hold = hold;
    this.crouch = this.crouchWant = 0; this.reach = this.reachWant = 0;
    const dx = boss.pos.x - heroPos.x, dz = boss.pos.z - heroPos.z, l = Math.hypot(dx, dz) || 1;
    this.target.set(heroPos.x + (dx / l) * 1.98, 0, heroPos.z + (dz / l) * 1.98);
    this.hold?.(this.target, boss.d.r);
  }
  setStage(stage: 'approach' | 'reach' | 'stand') {
    if (stage === 'approach') { this.crouchWant = 0.65; this.reachWant = 0; }
    else if (stage === 'reach') { this.crouchWant = 1; this.reachWant = 1; }
    else { this.crouchWant = 0; this.reachWant = 0; }
  }
  stop() { this.on = false; this.boss = null; }
  get active() { return this.on; }
  frame(dt: number) {
    const f = this.boss; if (!this.on || !f) return;
    const a = f.a, b = a.bones;
    const dx = this.target.x - f.pos.x, dz = this.target.z - f.pos.z, dist = Math.hypot(dx, dz);
    if (dist > 0.08 && this.crouchWant > 0) {
      const spd = Math.min(dist / Math.max(0.016, dt), 1.65);
      f.pos.x += (dx / dist) * spd * dt; f.pos.z += (dz / dist) * spd * dt;
      this.hold?.(f.pos, f.d.r);
      a.home.copy(f.pos); a.root.position.copy(f.pos);
      a.yaw = Math.atan2(this.heroPos.x - f.pos.x, this.heroPos.z - f.pos.z);
      a.setRunning(true, spd);
      a.update(dt);
      return;
    }
    a.setRunning(false, 0);
    a.yaw = Math.atan2(this.heroPos.x - f.pos.x, this.heroPos.z - f.pos.z);
    a.update(dt);
    this.crouch += (this.crouchWant - this.crouch) * Math.min(1, dt * 3.8);
    this.reach += (this.reachWant - this.reach) * Math.min(1, dt * 3.2);
    const c = this.crouch, r = this.reach;
    if (c < 0.01 && r < 0.01) return;
    resetPose(b);
    a.root.position.copy(f.pos).setY(0); a.root.rotation.set(0, a.yaw, 0);
    // Robe-safe aristocratic half-crouch: moderate hip drop (-0.21 local) + folded 3-tier silk hem so robe3 sits flush on snow,
    // while legs bend modestly INSIDE the wide bell robe (zero boot poke-through!)
    mov(b.hips, 0, -0.21 * c, 0);
    rot(b.legL, -0.28 * c, 0, 0.06 * c); rot(b.shinL, 0.56 * c); rot(b.footL, -0.28 * c);
    rot(b.legR, -0.22 * c, 0, -0.06 * c); rot(b.shinR, 0.44 * c); rot(b.footR, -0.22 * c);
    mov(b.robe1, 0, 0.05 * c, 0); rot(b.robe1, 0.18 * c);
    mov(b.robe2, 0, 0.07 * c, 0); rot(b.robe2, -0.36 * c);
    mov(b.robe3, 0, 0.07 * c, 0); rot(b.robe3, -0.28 * c);
    rot(b.spine, 0.16 * c + 0.05 * r, -0.05 * r, 0);
    rot(b.chest, 0.08 * c + 0.04 * r, -0.04 * r, 0);
    rot(b.neck, 0.06 * c); rot(b.head, 0.12 * c, 0.04 * Math.sin(a.t * 1.4), 0);
    // Left hand tucked calmly behind back / holding folded fan; right hand gently reaches out toward her white blindfold (clear of her hat brim!)
    rot(b.armL, 0.25 * c, 0, 0.12 * c); rot(b.foreL, -0.45 * c);
    rot(b.armR, -0.30 * c - 0.82 * r, 0.12 * r, -0.06 * r);
    rot(b.foreR, -0.22 * c - 0.12 * r, 0, 0);
  }
}

/** act-114 (Ch5 ending choice): Cui Xuan kneeling in defeat on the vault flagstones — weapon gone, ivory silk robe spread cleanly
 *  around his knees without floor clipping or boot poke-through, breathing heavily. */
export function cuiKneelDefeatPose(a: BattleActor, t: number) {
  const b = a.bones; resetPose(b);
  a.root.position.copy(a.home).setY(0); a.root.rotation.set(0, a.yaw, 0);
  a.body.position.set(0, 0, 0); a.body.rotation.set(0, 0, 0); a.body.scale.set(1, 1, 1);
  if (b.weapon) b.weapon.visible = false;
  if (b.offhand) b.offhand.visible = false;
  const br = Math.sin(t * 2.4);
  // Lower hips onto knees (-0.30 local) while draping robe1/2/3 cleanly above floor y>=0.02
  mov(b.hips, 0, -0.30 + 0.005 * br, 0);
  rot(b.legL, -0.14, 0, 0.08); rot(b.shinL, 1.38); rot(b.footL, 0.25);
  rot(b.legR, -0.14, 0, -0.08); rot(b.shinR, 1.38); rot(b.footR, 0.25);
  mov(b.robe1, 0, 0.08, 0); rot(b.robe1, 0.26);
  mov(b.robe2, 0, 0.11, 0); rot(b.robe2, -0.52);
  mov(b.robe3, 0, 0.11, 0); rot(b.robe3, -0.42);
  rot(b.spine, 0.14 + 0.025 * br, 0, 0);
  rot(b.chest, 0.08 - 0.02 * br, 0, 0);
  rot(b.neck, 0.06); rot(b.head, 0.10 + 0.03 * br, 0.04 * Math.sin(t * 0.9), 0);
  rot(b.armL, -0.38, -0.22, 0.12); rot(b.foreL, -0.52);
  rot(b.armR, -0.38, 0.22, -0.12); rot(b.foreR, -0.52);
}

/** act-137 (Boss first-kill defeat): universal wounded-kneel pose for Ch1–Ch5 story bosses (石雷 / 阎虎 / 封寒 / 周默 / 崔玄).
 *  Smoothly drops onto one knee over 0.42s after the finishing blow, disarmed, chest heaving with ragged breath, ready for the
 *  CH_AFTER confrontation and mid-dialogue execution slash. */
export function bossKneelDefeatPose(a: BattleActor, t: number) {
  const b = a.bones; resetPose(b);
  a.root.position.copy(a.home).setY(0); a.root.rotation.set(0, a.yaw, 0);
  a.body.position.set(0, 0, 0); a.body.rotation.set(0, 0, 0); a.body.scale.set(1, 1, 1);
  if (b.weapon) b.weapon.visible = false;
  if (b.offhand) b.offhand.visible = false;
  const s = smK(Math.min(1, t / 0.42)), br = Math.sin(t * 2.7);
  if (b.robe1) {
    // Robed bosses (封寒 / 周默 / 崔玄): fold knees cleanly inside silk robe tiers with zero boot poke-through
    mov(b.hips, 0, (-0.30 + 0.006 * br) * s, 0);
    rot(b.legL, -0.14 * s, 0, 0.08 * s); rot(b.shinL, 1.38 * s); rot(b.footL, 0.25 * s);
    rot(b.legR, -0.14 * s, 0, -0.08 * s); rot(b.shinR, 1.38 * s); rot(b.footR, 0.25 * s);
    mov(b.robe1, 0, 0.08 * s, 0); rot(b.robe1, 0.26 * s);
    mov(b.robe2, 0, 0.11 * s, 0); rot(b.robe2, -0.52 * s);
    mov(b.robe3, 0, 0.11 * s, 0); rot(b.robe3, -0.42 * s);
    rot(b.spine, (0.20 + 0.03 * br) * s, 0, 0);
    rot(b.chest, (0.10 - 0.02 * br) * s, 0, 0);
    rot(b.neck, 0.08 * s); rot(b.head, (0.16 + 0.035 * br) * s, 0.05 * Math.sin(t * 0.95), 0);
    rot(b.armL, -0.42 * s, -0.22 * s, 0.14 * s); rot(b.foreL, -0.56 * s);
    rot(b.armR, -0.54 * s, 0.30 * s, -0.12 * s); rot(b.foreR, -0.82 * s);
  } else {
    // Armored / martial bosses (石雷 / 阎虎): authentic one-knee kneel — left knee planted, right foot bracing forward, right hand clutching wound
    mov(b.hips, 0, (-0.34 + 0.008 * br) * s, 0);
    rot(b.legL, 0.20 * s, 0, 0.06 * s); rot(b.shinL, 1.46 * s); rot(b.footL, 0.42 * s);
    rot(b.legR, -1.14 * s, 0, -0.08 * s); rot(b.shinR, 1.36 * s); rot(b.footR, -0.22 * s);
    rot(b.spine, (0.26 + 0.035 * br) * s, -0.06 * s, 0);
    rot(b.chest, (0.14 - 0.025 * br) * s, 0.04 * s, 0);
    rot(b.neck, 0.10 * s); rot(b.head, (0.20 + 0.04 * br) * s, 0.05 * Math.sin(t * 0.9), 0);
    rot(b.armL, -0.44 * s, -0.16 * s, 0.14 * s); rot(b.foreL, -0.34 * s);
    rot(b.armR, -0.58 * s, 0.34 * s, -0.10 * s); rot(b.foreR, -0.88 * s);
  }
}

/** act-169 (Ch2 Yan Hu defiant defeat): refuses to kneel begging — wide wounded stagger bracing left hand on bent thigh,
 *  severed right arm hung low, chin tilted UP glaring straight into Liu Bai's blade! */
export function bossDefiantPose(a: BattleActor, t: number) {
  const b = a.bones; resetPose(b);
  a.root.position.copy(a.home).setY(0); a.root.rotation.set(0, a.yaw, 0);
  a.body.position.set(0, 0, 0); a.body.rotation.set(0, 0, 0); a.body.scale.set(1, 1, 1);
  if (b.weapon) b.weapon.visible = false;
  if (b.offhand) b.offhand.visible = false;
  const s = smK(Math.min(1, t / 0.38)), br = Math.sin(t * 3.1);
  // Staggered upright brace (only slight -0.14 hip drop, NEVER kneeling!)
  mov(b.hips, 0, (-0.14 + 0.01 * br) * s, 0);
  rot(b.legL, -0.42 * s, 0, 0.14 * s); rot(b.shinL, 0.64 * s); rot(b.footL, -0.22 * s);
  rot(b.legR, 0.28 * s, 0, -0.16 * s); rot(b.shinR, 0.32 * s); rot(b.footR, -0.45 * s);
  rot(b.spine, (0.14 + 0.03 * br) * s, -0.16 * s, 0);
  rot(b.chest, (0.06 - 0.02 * br) * s, -0.08 * s, 0);
  // Chin lifted defiantly glaring straight at her!
  rot(b.neck, -0.12 * s); rot(b.head, (-0.18 + 0.03 * br) * s, 0.14 * s, 0.05 * Math.sin(t * 1.2));
  // Left hand braced firmly on bent front knee; right arm slumped wounded at side
  rot(b.armL, -0.58 * s, -0.12 * s, 0.22 * s); rot(b.foreL, -0.32 * s);
  rot(b.armR, 0.24 * s, 0.10 * s, -0.26 * s); rot(b.foreR, -0.28 * s);
}

export type VaultPhase = 'climb' | 'perch' | 'leap' | 'land' | 'hurdle';

/** act-137: articulated martial-arts parkour wall-vault pose applied after a.update(dt) — replaces stiff ghost-elevator hops with
 *  alternating wall-climb, spring-coiled crest mantle, scissor-tucked ballistic leap, and shock-absorbing landing crouch. */
export function poseWallVault(a: BattleActor, phase: VaultPhase, u: number) {
  const b = a.bones;
  const k = Math.max(0, Math.min(1, u));
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  if (a.def.kind === 'quad') {
    if (phase === 'climb') {
      const s = Math.sin(k * Math.PI * 3);
      a.body.rotation.x = -0.56;
      rot(b.legL, -0.45 + 0.45 * s); rot(b.legR, -0.45 - 0.45 * s);
      rot(b.armL, -0.55 - 0.45 * s); rot(b.armR, -0.55 + 0.45 * s);
    } else if (phase === 'perch') {
      mov(b.hips, 0, -0.10, 0); a.body.rotation.x = 0.06;
    } else if (phase === 'leap' || phase === 'hurdle') {
      a.body.rotation.x = -0.32 + 0.68 * k;
      rot(b.armL, -0.65); rot(b.armR, -0.65);
      rot(b.legL, 0.55); rot(b.legR, 0.55);
    } else if (phase === 'land') {
      const c = Math.sin(k * Math.PI);
      mov(b.hips, 0, -0.14 * c, 0); a.body.rotation.x = 0.14 * c;
    }
    return;
  }
  const hasRobe = !!b.robe1;
  if (phase === 'climb') {
    const alt = Math.sin(k * Math.PI * 2.5);
    mov(b.hips, 0, -0.06 + 0.04 * Math.abs(alt), 0);
    rot(b.hips, 0, 0, 0.07 * alt);
    rot(b.spine, 0.36, 0.08 * alt, 0); rot(b.chest, 0.16, -0.06 * alt, 0);
    rot(b.neck, -0.14); rot(b.head, -0.22, 0, 0);
    rot(b.armL, -1.78 + 0.42 * alt, -0.12, 0.16); rot(b.foreL, -0.68 - 0.24 * alt);
    rot(b.armR, -1.78 - 0.42 * alt, 0.12, -0.16); rot(b.foreR, -0.68 + 0.24 * alt);
    rot(b.legL, -0.76 - 0.34 * alt); rot(b.shinL, 1.12 + 0.34 * alt); rot(b.footL, -0.30);
    rot(b.legR, -0.76 + 0.34 * alt); rot(b.shinR, 1.12 - 0.34 * alt); rot(b.footR, -0.30);
    if (hasRobe) { mov(b.robe1, 0, 0.06, 0); rot(b.robe1, 0.18); rot(b.robe2, -0.26); rot(b.robe3, -0.22); }
  } else if (phase === 'perch') {
    const sq = smK(Math.min(1, k * 1.4));
    mov(b.hips, 0, -0.22 * sq, 0);
    rot(b.spine, 0.44 * sq, -0.06, 0); rot(b.chest, 0.18 * sq, 0, 0);
    rot(b.neck, -0.14 * sq); rot(b.head, -0.18 * sq, 0, 0);
    rot(b.legL, -0.92 * sq, 0, 0.08); rot(b.shinL, 1.40 * sq); rot(b.footL, -0.40 * sq);
    rot(b.legR, -0.96 * sq, 0, -0.08); rot(b.shinR, 1.44 * sq); rot(b.footR, -0.42 * sq);
    rot(b.armL, -0.88 * sq, -0.14, 0.20); rot(b.foreL, -0.44 * sq);
    rot(b.armR, 0.32 * sq, 0.16, -0.18); rot(b.foreR, -0.58 * sq);
    if (hasRobe) { mov(b.robe1, 0, 0.08 * sq, 0); rot(b.robe1, 0.24 * sq); rot(b.robe2, -0.42 * sq); rot(b.robe3, -0.34 * sq); }
  } else if (phase === 'leap') {
    const tuck = Math.sin(k * Math.PI);
    a.body.rotation.x = 0.18 * tuck;
    mov(b.hips, 0, 0.06 * tuck, 0);
    rot(b.spine, 0.36 - 0.20 * k, -0.10 * tuck, 0); rot(b.chest, 0.14, 0.08 * tuck, 0);
    rot(b.neck, -0.10); rot(b.head, -0.14, 0, 0);
    // Scissor-tucked martial leap: right lead knee tucked high, left trail leg swept back, opening cleanly for touchdown
    rot(b.legR, -0.96 * (1 - 0.42 * k), 0, -0.06); rot(b.shinR, 1.34 - 0.56 * k); rot(b.footR, -0.22);
    rot(b.legL, 0.44 * (1 - k) - 0.32 * k, 0, 0.06); rot(b.shinL, 0.78 - 0.24 * k); rot(b.footL, 0.18 * (1 - k));
    rot(b.armL, -0.56 + 0.36 * k, -0.18, 0.42 * tuck + 0.14); rot(b.foreL, -0.46);
    rot(b.armR, 0.28 - 0.52 * k, 0.18, -0.26); rot(b.foreR, -0.62);
    if (hasRobe) { mov(b.robe1, 0, 0.07 * tuck, 0); rot(b.robe1, -0.16 * tuck); rot(b.robe2, -0.28 * tuck); rot(b.robe3, -0.34 * tuck); }
  } else if (phase === 'hurdle') {
    const air = Math.sin(k * Math.PI);
    a.body.rotation.x = 0.12 * air;
    rot(b.spine, 0.30); rot(b.chest, 0.12); rot(b.head, -0.14);
    rot(b.legR, -0.84 * air); rot(b.shinR, 1.14 * air); rot(b.footR, -0.24 * air);
    rot(b.legL, 0.54 * air); rot(b.shinL, 0.66 * air);
    rot(b.armL, -0.64 * air, 0, 0.24 * air); rot(b.foreL, -0.52 * air);
    rot(b.armR, 0.42 * air, 0, -0.18 * air); rot(b.foreR, -0.58 * air);
  } else if (phase === 'land') {
    // Front-loaded shock-absorption landing crouch starting already pre-flexed on frame 0 (no ramrod-straight touchdown snap)
    const raw = k < 0.18 ? 0.48 + 0.52 * (k / 0.18) : Math.max(0, 1 - (k - 0.18) / 0.82);
    const c = smK(raw);
    mov(b.hips, 0, -0.26 * c, 0);
    rot(b.spine, 0.42 * c, -0.06 * c, 0); rot(b.chest, 0.16 * c, 0, 0);
    rot(b.neck, -0.12 * c); rot(b.head, -0.18 * c, 0, 0);
    rot(b.legL, -0.78 * c, 0, 0.10 * c); rot(b.shinL, 1.34 * c); rot(b.footL, -0.52 * c);
    rot(b.legR, -0.92 * c, 0, -0.10 * c); rot(b.shinR, 1.44 * c); rot(b.footR, -0.48 * c);
    rot(b.armL, -0.62 * c, -0.18 * c, 0.24 * c); rot(b.foreL, -0.36 * c);
    rot(b.armR, 0.44 * c, 0.16 * c, -0.20 * c); rot(b.foreR, -0.56 * c);
    if (hasRobe) { mov(b.robe1, 0, 0.08 * c, 0); rot(b.robe1, 0.22 * c); rot(b.robe2, -0.42 * c); rot(b.robe3, -0.32 * c); }
  }
}

interface HeroVaultKey {
  bodyRx: number; bodyRz: number;
  hipY: number; hipZ: number; hipRy: number;
  spX: number; spY: number; spZ: number;
  chX: number; chY: number;
  nkX: number; nkY: number;
  hdX: number; hdY: number; hdZ: number;
  aLx: number; aLy: number; aLz: number; fLx: number;
  aRx: number; aRy: number; aRz: number; fRx: number;
  // Legs: either explicit joint angles (airborne) or foot-planted 2-bone IK offsets (grounded on crest/snow)
  lLx: number; lLz: number; sLx: number; ftLx: number;
  lRx: number; lRz: number; sRx: number; ftRx: number;
}
function lerpVault(a: HeroVaultKey, b: HeroVaultKey, k: number): HeroVaultKey {
  const m = (x: number, y: number) => x + (y - x) * k;
  return {
    bodyRx: m(a.bodyRx, b.bodyRx), bodyRz: m(a.bodyRz, b.bodyRz),
    hipY: m(a.hipY, b.hipY), hipZ: m(a.hipZ, b.hipZ), hipRy: m(a.hipRy, b.hipRy),
    spX: m(a.spX, b.spX), spY: m(a.spY, b.spY), spZ: m(a.spZ, b.spZ),
    chX: m(a.chX, b.chX), chY: m(a.chY, b.chY),
    nkX: m(a.nkX, b.nkX), nkY: m(a.nkY, b.nkY),
    hdX: m(a.hdX, b.hdX), hdY: m(a.hdY, b.hdY), hdZ: m(a.hdZ, b.hdZ),
    aLx: m(a.aLx, b.aLx), aLy: m(a.aLy, b.aLy), aLz: m(a.aLz, b.aLz), fLx: m(a.fLx, b.fLx),
    aRx: m(a.aRx, b.aRx), aRy: m(a.aRy, b.aRy), aRz: m(a.aRz, b.aRz), fRx: m(a.fRx, b.fRx),
    lLx: m(a.lLx, b.lLx), lLz: m(a.lLz, b.lLz), sLx: m(a.sLx, b.sLx), ftLx: m(a.ftLx, b.ftLx),
    lRx: m(a.lRx, b.lRx), lRz: m(a.lRz, b.lRz), sRx: m(a.sRx, b.sRx), ftRx: m(a.ftRx, b.ftRx),
  };
}
/** Solve 2-bone leg IK for a foot planted at zOffset relative to root, keeping sole flush with ground/crest. */
function solveFootIK(T: number, S: number, hipY: number, hipZ: number, ankY: number, footZ: number): [number, number, number] {
  const dz = footZ - hipZ;
  const dy = ankY - hipY;
  const L = Math.min(T + S - 1e-4, Math.max(Math.abs(T - S) + 1e-3, Math.hypot(dz, dy)));
  const al = Math.acos(Math.max(-1, Math.min(1, (T * T + L * L - S * S) / (2 * T * L))));
  const be = Math.atan2(dz, -dy);
  const thigh = -(be + al);
  const shin = Math.PI - Math.acos(Math.max(-1, Math.min(1, (T * T + S * S - L * L) / (2 * T * S))));
  const foot = -(thigh + shin);
  return [thigh, shin, foot];
}
/** Smoothly blend a HeroVaultKey onto Liu Bai's live rig (when weight < 1, blends cleanly into her walk/idle pose for zero pop!). */
function applyVaultKey(a: BattleActor, K: HeroVaultKey, weight = 1) {
  const b = a.bones;
  const w = Math.max(0, Math.min(1, weight));
  const bx = (o: THREE.Object3D | undefined, rx: number, ry = 0, rz = 0) => {
    if (!o) return;
    if (w >= 0.999) { o.rotation.set(rx, ry, rz); return; }
    o.rotation.x = o.rotation.x * (1 - w) + rx * w;
    o.rotation.y = o.rotation.y * (1 - w) + ry * w;
    o.rotation.z = o.rotation.z * (1 - w) + rz * w;
  };
  if (w >= 0.999) {
    resetPose(b);
    a.body.rotation.set(K.bodyRx, 0, K.bodyRz);
    mov(b.hips, 0, K.hipY, K.hipZ);
  } else {
    a.body.rotation.x = a.body.rotation.x * (1 - w) + K.bodyRx * w;
    a.body.rotation.z = a.body.rotation.z * (1 - w) + K.bodyRz * w;
    if (b.hips) {
      const rest = (b.hips.userData.rest as THREE.Vector3 | undefined);
      if (rest) {
        b.hips.position.y = b.hips.position.y * (1 - w) + (rest.y + K.hipY) * w;
        b.hips.position.z = b.hips.position.z * (1 - w) + (rest.z + K.hipZ) * w;
      }
    }
  }
  bx(b.hips, 0, K.hipRy, 0);
  bx(b.spine, K.spX, K.spY, K.spZ);
  bx(b.chest, K.chX, K.chY, 0);
  bx(b.neck, K.nkX, K.nkY, 0);
  bx(b.head, K.hdX, K.hdY, K.hdZ);
  bx(b.armL, K.aLx, K.aLy, K.aLz); bx(b.foreL, K.fLx, 0, 0);
  bx(b.armR, K.aRx, K.aRy, K.aRz); bx(b.foreR, K.fRx, 0, 0);
  bx(b.legL, K.lLx, 0, K.lLz); bx(b.shinL, K.sLx, 0, 0); bx(b.footL, K.ftLx, 0, 0);
  bx(b.legR, K.lRx, 0, K.lRz); bx(b.shinR, K.sRx, 0, 0); bx(b.footR, K.ftRx, 0, 0);
}

/**
 * Fluid, zero-snap wuxia wall-vault choreography for Liu Bai (pro_boss 3.85m snowy Cui Mansion crest):
 *  - 'perch' (0..1): asymmetric listening eaves crouch (2-bone foot IK) -> spring-loaded anticipation coil -> explosive push-off extension
 *  - 'leap'  (0..1): seamless continuation from launch extension -> diagonal wuxia aerial tuck -> sleek descent glide -> pre-flexed touchdown reach
 *  - 'land'  (0..1): zero-snap compression straight from touchdown reach -> deep 3-point snow-hand landing hold -> fluid rise blending into live gait
 */
export function poseHeroWallVault(
  a: BattleActor,
  phase: 'perch' | 'leap' | 'land',
  u: number,
  env: { t: number; vx?: number; vy?: number } = { t: 0 },
) {
  const k = Math.max(0, Math.min(1, u));
  const b = a.bones;
  const H = hipHeight(a);
  const T = b.shinL ? b.shinL.position.length() : 0.35;
  const S = b.footL ? b.footL.position.length() : 0.28;
  const ANK = H - T - S;
  const br = Math.sin(env.t * 3.1);

  // Grounded 2-bone IK poses (exact boot-to-crest / boot-to-snow contact)
  const mkGrounded = (
    hipDrop: number, hipZ: number, footLZ: number, footRZ: number,
    base: Omit<HeroVaultKey, 'hipY' | 'hipZ' | 'lLx' | 'sLx' | 'ftLx' | 'lRx' | 'sRx' | 'ftRx'>,
  ): HeroVaultKey => {
    const hipY = H - hipDrop;
    const [lLx, sLx, ftLx] = solveFootIK(T, S, hipY, hipZ, ANK, footLZ);
    const [lRx, sRx, ftRx] = solveFootIK(T, S, hipY, hipZ, ANK, footRZ);
    return { ...base, hipY: -hipDrop, hipZ, lLx, sLx, ftLx, lRx, sRx, ftRx };
  };

  // Shared boundary poses guarantee 100% C0/C1 continuity across perch -> leap -> land!
  const PERCH_POISE = mkGrounded(0.24 - 0.006 * br, -0.04, 0.16, -0.18, {
    bodyRx: 0.04, bodyRz: 0, hipRy: -0.12,
    spX: 0.44 + 0.02 * br, spY: -0.14, spZ: -0.03,
    chX: 0.18, chY: -0.06,
    nkX: -0.16, nkY: 0.14, hdX: -0.24 + 0.02 * br, hdY: 0.16, hdZ: -0.05,
    // Left fingertips steadying lightly on the snowy eaves; right hand calm on sabre hilt behind hip
    aLx: -1.04, aLy: -0.18, aLz: 0.16, fLx: -0.34,
    aRx: 0.42, aRy: 0.22, aRz: -0.20, fRx: -0.56,
    lLz: 0.10, lRz: -0.10,
  });

  const PERCH_COIL = mkGrounded(0.32, 0.02, 0.18, -0.16, {
    bodyRx: 0.08, bodyRz: 0, hipRy: -0.18,
    spX: 0.58, spY: -0.20, spZ: -0.04,
    chX: 0.22, chY: -0.08,
    nkX: -0.22, nkY: 0.14, hdX: -0.30, hdY: 0.14, hdZ: -0.04,
    aLx: -0.78, aLy: -0.22, aLz: 0.24, fLx: -0.68,
    aRx: 0.56, aRy: 0.24, aRz: -0.26, fRx: -0.66,
    lLz: 0.11, lRz: -0.11,
  });

  const LAUNCH: HeroVaultKey = {
    bodyRx: -0.10, bodyRz: -0.02,
    hipY: 0.03, hipZ: 0.05, hipRy: -0.08,
    spX: 0.24, spY: -0.10, spZ: 0,
    chX: 0.08, chY: -0.04,
    nkX: -0.10, nkY: 0.06, hdX: -0.12, hdY: 0.04, hdZ: 0,
    aLx: -1.04, aLy: -0.16, aLz: 0.36, fLx: -0.54,
    aRx: 0.72, aRy: 0.16, aRz: -0.44, fRx: -0.26,
    // Front leg driving forward-up; back leg extending crisply off the snowy wall ridge
    lLx: -0.64, lLz: 0.06, sLx: 0.92, ftLx: -0.18,
    lRx: 0.44, lRz: -0.06, sRx: 0.24, ftRx: 0.28,
  };

  const APEX_TUCK: HeroVaultKey = {
    bodyRx: 0.28, bodyRz: -0.06,
    hipY: 0.10, hipZ: 0.03, hipRy: 0.16,
    spX: 0.38, spY: -0.18, spZ: 0.05,
    chX: 0.16, chY: 0.12,
    nkX: -0.18, nkY: 0.06, hdX: -0.20, hdY: 0.06, hdZ: 0.04,
    aLx: -0.58, aLy: -0.36, aLz: 0.48, fLx: -0.88,
    aRx: 0.78, aRy: 0.16, aRz: -0.52, fRx: -0.24,
    // Crisp agile wuxia aerial scissor tuck: right knee tucked high, left leg swept cleanly back, blade swept clear outside hip
    lLx: 0.62, lLz: 0.08, sLx: 0.72, ftLx: 0.26,
    lRx: -1.30, lRz: -0.08, sRx: 1.75, ftRx: -0.22,
  };

  const DIVE_GLIDE: HeroVaultKey = {
    bodyRx: 0.30, bodyRz: 0.03,
    hipY: 0.05, hipZ: 0.01, hipRy: -0.08,
    spX: 0.36, spY: -0.12, spZ: -0.02,
    chX: 0.14, chY: 0.06,
    nkX: -0.14, nkY: 0.04, hdX: -0.12, hdY: 0.02, hdZ: 0,
    aLx: -0.74, aLy: -0.20, aLz: 0.38, fLx: -0.52,
    aRx: 0.74, aRy: 0.14, aRz: -0.48, fRx: -0.26,
    lLx: 0.36, lLz: 0.08, sLx: 0.74, ftLx: 0.18,
    lRx: -0.92, lRz: -0.08, sRx: 1.24, ftRx: -0.18,
  };

  const TOUCHDOWN_PREP: HeroVaultKey = {
    bodyRx: 0.14, bodyRz: 0,
    hipY: -0.06, hipZ: 0.02, hipRy: -0.12,
    spX: 0.36, spY: -0.12, spZ: 0,
    chX: 0.14, chY: -0.04,
    nkX: -0.12, nkY: 0.06, hdX: -0.12, hdY: 0.04, hdZ: 0,
    aLx: -0.92, aLy: -0.18, aLz: 0.24, fLx: -0.30,
    aRx: 0.68, aRy: 0.16, aRz: -0.42, fRx: -0.30,
    // Pre-flexed knees opening toward the snow so touchdown compresses naturally with zero snap!
    lLx: 0.10, lLz: 0.09, sLx: 0.54, ftLx: -0.12,
    lRx: -0.60, lRz: -0.09, sRx: 0.80, ftRx: -0.18,
  };

  const DEEP_IMPACT = mkGrounded(0.34, -0.02, -0.22, 0.24, {
    bodyRx: 0.08, bodyRz: 0, hipRy: -0.20,
    spX: 0.56, spY: -0.22, spZ: -0.04,
    chX: 0.22, chY: -0.08,
    nkX: -0.14, nkY: 0.12, hdX: -0.06, hdY: 0.10, hdZ: -0.04,
    // Classic 3-point wuxia snow landing: left fingertips brace the snow, right sabre swept clear back-out
    aLx: -1.24, aLy: -0.22, aLz: 0.16, fLx: -0.20,
    aRx: 0.74, aRy: 0.28, aRz: -0.34, fRx: -0.42,
    lLz: 0.12, lRz: -0.12,
  });

  const IMPACT_LOOK = mkGrounded(0.31, -0.02, -0.22, 0.24, {
    bodyRx: 0.06, bodyRz: 0, hipRy: -0.16,
    spX: 0.48, spY: -0.16, spZ: -0.02,
    chX: 0.18, chY: -0.04,
    nkX: -0.20, nkY: 0.14, hdX: -0.28, hdY: 0.14, hdZ: -0.02,
    aLx: -1.16, aLy: -0.18, aLz: 0.16, fLx: -0.24,
    aRx: 0.66, aRy: 0.24, aRz: -0.28, fRx: -0.48,
    lLz: 0.12, lRz: -0.12,
  });

  const READY_STAND = mkGrounded(0.03, 0, 0.08, -0.08, {
    bodyRx: 0, bodyRz: 0, hipRy: -0.14,
    spX: 0.06, spY: 0.06, spZ: 0,
    chX: 0.04, chY: 0,
    nkX: -0.02, nkY: 0.06, hdX: -0.02, hdY: 0.04, hdZ: 0,
    aLx: -0.04, aLy: -0.04, aLz: 0.14, fLx: -0.32,
    aRx: 0.16, aRy: 0.06, aRz: -0.18, fRx: -0.22,
    lLz: 0.05, lRz: -0.05,
  });

  let pose: HeroVaultKey;
  let weight = 1;
  if (phase === 'perch') {
    if (k < 0.50) {
      pose = PERCH_POISE;
    } else if (k < 0.78) {
      pose = lerpVault(PERCH_POISE, PERCH_COIL, smK((k - 0.50) / 0.28));
    } else {
      const e = (k - 0.78) / 0.22;
      pose = lerpVault(PERCH_COIL, LAUNCH, e * e); // explosive acceleration into takeoff
    }
  } else if (phase === 'leap') {
    if (k < 0.24) {
      pose = lerpVault(LAUNCH, APEX_TUCK, smK(k / 0.24));
    } else if (k < 0.70) {
      pose = lerpVault(APEX_TUCK, DIVE_GLIDE, smK((k - 0.24) / 0.46));
    } else {
      pose = lerpVault(DIVE_GLIDE, TOUCHDOWN_PREP, smK((k - 0.70) / 0.30));
    }
  } else {
    // 'land': fast compression into 3-point impact -> poised gaze hold -> fluid rise blending into live gait
    if (k < 0.18) {
      const e = 1 - Math.pow(1 - k / 0.18, 3);
      pose = lerpVault(TOUCHDOWN_PREP, DEEP_IMPACT, e);
    } else if (k < 0.42) {
      pose = lerpVault(DEEP_IMPACT, IMPACT_LOOK, smK((k - 0.18) / 0.24));
    } else {
      const up = smK((k - 0.42) / 0.58);
      pose = lerpVault(IMPACT_LOOK, READY_STAND, up);
      // Over the final 24% of the rise, blend seamlessly back into BattleActor's live idle/walk rig
      if (k > 0.76) weight = 1 - smK((k - 0.76) / 0.24);
    }
  }

  applyVaultKey(a, pose, weight);

  // Expressive hair & blindfold ribbon streaming driven by wind & real airborne velocity
  const fwd = V3(Math.sin(a.yaw), 0, Math.cos(a.yaw));
  const side = V3(Math.cos(a.yaw), 0, -Math.sin(a.yaw));
  const gust = Math.sin(env.t * 4.6) * 0.14;
  if (phase === 'leap') {
    const vy = env.vy ?? 0;
    const vx = env.vx ?? 4.2;
    // Trail opposite to flight velocity (streams backward on launch, sweeps dramatically upward during steep drop!)
    const dragDir = V3(-vx * 0.22, -vy * 0.22 - 0.35, 0)
      .addScaledVector(side, gust * 1.4);
    if (dragDir.lengthSq() < 1e-4) dragDir.set(0, 1, 0);
    hangChains(a, () => dragDir.clone(), 0.92);
  } else if (phase === 'perch') {
    hangChains(a, () => V3(0, -0.78, 0).addScaledVector(fwd, -0.55 - gust).addScaledVector(side, 0.22 + gust), 0.85);
  } else {
    const settle = k < 0.25 ? 0.95 : 0.85 * weight;
    if (settle > 0.05) {
      const whip = k < 0.22 ? 0.35 * (1 - k / 0.22) : 0;
      hangChains(a, () => V3(0, -0.92, 0).addScaledVector(fwd, -0.32 + whip).addScaledVector(side, 0.16 + gust), settle);
    }
  }
}

/** act-114 (Ch5 ending choice): Liu Bai standing opposite kneeling Cui Xuan, extending her bright sabre level so its tip hovers
 *  just short of his throat with a subtle controlled tremble — world-space quaternion aim guarantees ZERO neck clipping. */
export function heroHoldThroatPose(a: BattleActor, targetWorld: THREE.Vector3, t: number) {
  const b = a.bones; resetPose(b);
  a.root.position.copy(a.home).setY(0); a.root.rotation.set(0, a.yaw, 0);
  a.body.position.set(0, 0, 0); a.body.rotation.set(0, 0, 0); a.body.scale.set(1, 1, 1);
  if (b.weapon) b.weapon.visible = true;
  const br = Math.sin(t * 2.1), tr = 0.012 * Math.sin(t * 17) + 0.008 * Math.sin(t * 29);
  rot(b.legL, -0.14, 0, 0.08); rot(b.shinL, 0.16); rot(b.footL, -0.02);
  rot(b.legR, 0.16, 0, -0.08); rot(b.shinR, 0.12); rot(b.footR, -0.28);
  rot(b.spine, 0.05 + 0.015 * br, -0.22, 0);
  rot(b.chest, 0.04, -0.14, 0);
  rot(b.neck, 0.04, 0.18); rot(b.head, 0.06, 0.18, 0);
  // Left hand poised on scabbard; right arm extended forward holding blade steady
  rot(b.armL, 0.16, 0.2, 0.18); rot(b.foreL, -0.82);
  rot(b.armR, -1.24 + tr, 0.16, -0.06); rot(b.foreR, -0.22 + tr * 0.5);
  // Aim weapon strictly toward targetWorld (throat stop point) so the blade flat & tip align cleanly without piercing him
  const w = b.weapon;
  if (w && w.parent) {
    a.root.updateMatrixWorld(true);
    const grip = new THREE.Vector3(); w.getWorldPosition(grip);
    const dir = targetWorld.clone().sub(grip);
    if (dir.lengthSq() > 1e-4) {
      dir.normalize();
      const side = V3(0, 1, 0).cross(dir);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0); else side.normalize();
      const qw = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, dir.clone().cross(side), dir));
      const qp = new THREE.Quaternion(); w.parent.getWorldQuaternion(qp);
      w.quaternion.copy(qp.invert().multiply(qw)); w.updateMatrixWorld(true);
    }
  }
}

/** act-114 helper: smoothly hide/show the crimson blindfold band baked into heroine's head mesh vertex colors for Ending C */
function setHeadUnblind(head: THREE.Object3D | undefined, unblind: boolean) {
  if (!head) return;
  head.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh || !m.geometry) return;
    const col = m.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!col || !pos) return;
    if (m.userData._unblindState === unblind) return;
    if (!m.userData._origColors) {
      const saved = new Float32Array(col.count * 3);
      for (let i = 0; i < col.count; i++) { saved[i * 3] = col.getX(i); saved[i * 3 + 1] = col.getY(i); saved[i * 3 + 2] = col.getZ(i); }
      m.userData._origColors = saved;
    }
    const orig = m.userData._origColors as Float32Array;
    if (!unblind) {
      for (let i = 0; i < col.count; i++) col.setXYZ(i, orig[i * 3], orig[i * 3 + 1], orig[i * 3 + 2]);
    } else {
      const skin = new THREE.Color(0xf6c9a5), hair = new THREE.Color(0xf1ede9), eye = new THREE.Color(0x281e24);
      for (let i = 0; i < col.count; i++) {
        const r = orig[i * 3], g = orig[i * 3 + 1], bl = orig[i * 3 + 2];
        // Match crimson blindfold band vertices (works for both Uint8 normalized & Float32 sRGB/linear!)
        if (r > 0.25 && r > g * 2.2 && r > bl * 2.2) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          if (z > 0.08) {
            const isEye = y > 0.06 && y < 0.14 && ((x > 0.04 && x < 0.13) || (x < -0.04 && x > -0.13));
            const c = isEye ? eye : skin;
            col.setXYZ(i, c.r, c.g, c.b);
          } else {
            col.setXYZ(i, hair.r, hair.g, hair.b);
          }
        }
      }
    }
    col.needsUpdate = true;
    m.userData._unblindState = unblind;
  });
}

/** act-114 (Ending C): Liu Bai seated solidly ON Du Wu's wooden bench beside the warm cook-fire, unarmed, hands warming by the fire;
 *  when `unblind` is true both the head blindfold band and trailing ribbons come off cleanly in 3D! */
export function heroSitFirePose(a: BattleActor, t: number, unblind: boolean) {
  const b = a.bones; resetPose(b);
  a.root.position.copy(a.home).setY(0); a.root.rotation.set(0, a.yaw, 0);
  a.body.position.set(0, 0, 0); a.body.rotation.set(0, 0, 0); a.body.scale.set(1, 1, 1);
  if (b.weapon) b.weapon.visible = false;
  if (b.hat) b.hat.visible = false;
  for (const n of ['bfA1', 'bfA2', 'bfA3', 'bfB1', 'bfB2', 'bfB3']) if (b[n]) b[n].visible = !unblind;
  setHeadUnblind(b.head, unblind);
  const H = hipHeight(a), br = Math.sin(t * 1.6);
  // Seated squarely on Du Wu's wooden bench (seat top ≈ 0.42m -> hip center ≈ 0.46m; soles planted on ground!)
  mov(b.hips, 0, 0.46 - H + 0.004 * br, 0);
  rot(b.legL, -1.46, 0.12, 0.10); rot(b.shinL, 1.48); rot(b.footL, -0.02);
  rot(b.legR, -1.46, -0.12, -0.10); rot(b.shinR, 1.48); rot(b.footR, -0.02);
  rot(b.spine, 0.08 + 0.02 * br); rot(b.chest, 0.04 - 0.015 * br);
  rot(b.neck, 0.04); rot(b.head, 0.05 + 0.025 * Math.sin(t * 0.8), 0.07 * Math.sin(t * 0.55), 0);
  // Hands cupped gently toward the warmth of the cook-fire
  rot(b.armL, -0.58, -0.26, 0.12); rot(b.foreL, -0.82);
  rot(b.armR, -0.58, 0.26, -0.12); rot(b.foreR, -0.82);
  const f = V3(Math.sin(a.yaw), 0, Math.cos(a.yaw));
  hangChains(a, () => V3(0, -1, 0).addScaledVector(f, -0.35), 1);
}

/** act-114 (Ending C): Du Wu / Sun Ao seated or crouched warmly around the cook-fire */
export function npcWarmPose(a: BattleActor, t: number, kneelAmt = 0.62) {
  const w = a as Walker;
  w.walkPh = undefined;
  w.kneel = kneelAmt + 0.03 * Math.sin(t * 1.4);
  a.update(0.016);
}

/** act-154 (Du Wu tragic sacrifice at Xiapi White Gate): curled weakly on his side beside spilled poison dregs in the snow;
 *  while alive (`dead === false`) he shivers painfully and clutches the warm flatbread inside his inner coat;
 *  once `dead === true` his right arm slips flat onto the snow and all movement ceases. Grounded at y = 0, zero floor sink. */
export function duwuPoisonPose(a: BattleActor, t: number, dead: boolean) {
  const b = a.bones; resetPose(b);
  a.root.position.copy(a.home).setY(0); a.root.rotation.set(0, a.yaw, 0);
  const shv = dead ? 0 : Math.sin(t * 24) * 0.024 + Math.sin(t * 15) * 0.014;
  a.body.rotation.set(0, 0, Math.PI / 2 - 0.14 + shv * 0.4);
  a.body.position.set(0.14, 0.14, 0);
  a.body.scale.set(1, 1, 1);
  // Legs curled tightly against poison & cold
  rot(b.legL, -0.78, 0, 0.12); rot(b.shinL, 1.05); rot(b.footL, 0.25);
  rot(b.legR, -0.56, 0, -0.10); rot(b.shinR, 0.85); rot(b.footR, 0.25);
  // Trunk hunched weakly; head lifts slightly toward Liu Bai while alive, drops limp when dead
  rot(b.spine, 0.26 + shv * 0.6, 0.14, 0);
  rot(b.chest, 0.16 - shv * 0.4);
  rot(b.neck, dead ? 0.18 : -0.12 + shv);
  rot(b.head, dead ? 0.28 : -0.16, dead ? -0.35 : 0.42, dead ? 0.22 : -0.08);
  // Left hand clutches inner coat (protecting the warm flatbread); right hand pushes weakly or slips limp onto the snow
  rot(b.armL, -0.72, -0.58, -0.25); rot(b.foreL, -1.35);
  if (dead) {
    rot(b.armR, -0.25, 0.2, -0.95); rot(b.foreR, -0.18);
  } else {
    rot(b.armR, -0.95 + shv * 1.4, 0.35, -0.38); rot(b.foreR, -0.45);
  }
}

/** act-154 (Du Wu tragic sacrifice at Xiapi White Gate): 2-shot discovery & rush-in before Feng Han boss fight.
 *  All camera keys clamped cleanly inside the yard via camKey() — zero wall clipping. */
export function duwuDieShots(
  h: { hero: { a: BattleActor; pos: THREE.Vector3 }; hold?: (p: THREE.Vector3, r: number) => void }, duwu: BattleActor, donkey: BattleActor, boss: Foe, dPos: THREE.Vector3,
): CineShot[] {
  const fromPos = h.hero.pos.clone();
  const toPos = V3(dPos.x + 1.15, 0, dPos.z + 0.55);
  h.hold?.(toPos, 0.38);
  const rushYaw = Math.atan2(toPos.x - fromPos.x, toPos.z - fromPos.z);
  const faceDuwuYaw = Math.atan2(dPos.x - toPos.x, dPos.z - toPos.z);
  const m = motionOf(h.hero.a);
  let tAcc = 0;
  const tickCommon = (dt: number) => {
    tAcc += dt;
    duwu.update(dt); duwuPoisonPose(duwu, tAcc, false);
    donkey.update(dt);
    boss.a.yaw = Math.atan2(dPos.x - boss.pos.x, dPos.z - boss.pos.z);
    boss.a.update(dt);
  };
  return [
    // Shot 1: Wide reveal of snowy Xiapi yard — curled Du Wu & anxious donkey at the edge, cold Feng Han nearby
    {
      dur: 2.1, ease: 'inOut',
      from: camKey({ pos: [dPos.x + 5.8, 5.2, dPos.z + 7.2], look: [dPos.x + 1.2, 0.7, dPos.z - 0.5], fov: 40 }),
      to: camKey({ pos: [dPos.x + 3.2, 3.0, dPos.z + 4.4], look: [dPos.x, 0.45, dPos.z], fov: 36 }),
      at: [[0.1, () => { cue('snowWind', 0.6); }]],
      tick: (_t, dt) => { tickCommon(dt); h.hero.a.update(dt); },
    },
    // Shot 2: Liu Bai rushes into the snow beside Du Wu, dropping into a tense two-shot
    {
      dur: 1.75, ease: 'out',
      from: camKey({ pos: [dPos.x + 3.5, 3.2, dPos.z + 4.8], look: [dPos.x + 0.4, 0.55, dPos.z + 0.15], fov: 36 }),
      to: camKey({ pos: [dPos.x + 3.3, 3.15, dPos.z + 4.5], look: [dPos.x + 0.35, 0.55, dPos.z + 0.05], fov: 36 }),
      at: [[0, () => { m.run = 0.85; }]],
      tick: (t, dt) => {
        tickCommon(dt);
        const u = Math.min(1, t / 1.15);
        h.hero.pos.lerpVectors(fromPos, toPos, u);
        h.hold?.(h.hero.pos, 0.36);
        h.hero.a.home.copy(h.hero.pos);
        h.hero.a.root.position.copy(h.hero.pos);
        h.hero.a.yaw = u < 0.96 ? rushYaw : faceDuwuYaw;
        m.run = u < 0.94 ? 0.88 : 0;
        m.phase += dt * 11;
        h.hero.a.update(dt);
      },
    },
  ];
}

/** act-156 / act-157 (pro_ambush / pro_cuixuan / duwu_die): coiled blind-swordsman ready stance — chin tilted slightly to listen,
 *  right hand gripping hilt low beside hip with blade angled cleanly downward-forward (ZERO conical-hat clipping!), left hand poised near guard */
export function heroHandOnHiltPose(a: BattleActor, t: number, coil = 0) {
  const b = a.bones; resetPose(b);
  const c = Math.max(0, Math.min(1, coil));
  const jitter = c > 0.15 ? Math.sin(t * 42) * 0.012 * c : 0;
  a.root.position.copy(a.home).setY(0); a.root.rotation.set(0, a.yaw, 0);
  a.body.position.set(0, -0.14 * c, 0.06 * c); a.body.rotation.set(0, 0, 0); a.body.scale.set(1, 1, 1);
  if (b.weapon) b.weapon.visible = true;
  const br = Math.sin(t * 2.2);
  rot(b.legL, -0.14 - 0.24 * c, 0, 0.08 + 0.05 * c); rot(b.shinL, 0.18 + 0.42 * c); rot(b.footL, -0.04 - 0.16 * c);
  rot(b.legR, 0.16 + 0.18 * c, 0, -0.08 - 0.05 * c); rot(b.shinR, 0.14 + 0.34 * c); rot(b.footR, -0.30 - 0.18 * c);
  rot(b.spine, 0.08 + 0.18 * c + 0.015 * br, -0.20 - 0.28 * c + jitter, 0);
  rot(b.chest, 0.05 + 0.10 * c - 0.01 * br, -0.12 - 0.18 * c, 0);
  // Subtle listening head tilt ("微偏下颌"), locking forward onto foe as draw-coil deepens
  rot(b.neck, 0.05 - 0.08 * c, 0.18 * (1 - c * 0.65));
  rot(b.head, 0.06 - 0.10 * c, (0.18 + 0.03 * Math.sin(t * 1.1)) * (1 - c * 0.65), -0.11 * (1 - c * 0.55));
  // Left hand poised forward-low in martial guard; right hand coils tighter back at right hip as player slides to unsheathe!
  rot(b.armL, -0.34 - 0.22 * c, -0.32 - 0.18 * c, 0.18 + 0.10 * c); rot(b.foreL, -0.78 - 0.24 * c);
  rot(b.armR, 0.16 + 0.30 * c, 0.10 + 0.22 * c, -0.22 - 0.14 * c); rot(b.foreR, -0.28 - 0.46 * c);
  const w = b.weapon;
  if (w && w.parent) {
    a.root.updateMatrixWorld(true);
    const f = V3(Math.sin(a.yaw), 0, Math.cos(a.yaw)), right = V3(-f.z, 0, f.x);
    // Low angled martial readiness sweeping back toward ready-to-slash horizontal coil as `c` approaches 1
    const dir = f.clone().multiplyScalar(0.68 - 0.28 * c).addScaledVector(right, 0.24 + 0.48 * c).add(V3(0, -0.69 + 0.34 * c, 0)).normalize();
    const side = V3(0, 1, 0).cross(dir);
    if (side.lengthSq() < 1e-4) side.copy(right); else side.normalize();
    const qw = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, dir.clone().cross(side), dir));
    const qp = new THREE.Quaternion(); w.parent.getWorldQuaternion(qp);
    w.quaternion.copy(qp.invert().multiply(qw)); w.updateMatrixWorld(true);
  }
}

/** act-165 (hideout departure): crisp 3D put-on-hat ceremony (k: 0 -> 1) before triggering run loading —
 *  both hands lift the conical bamboo hat cleanly from chest-front up above her white hair dome, lower & seat it squarely onto
 *  her crown (exact rest transform), press the front-right brim with a subtle resolute nod, then settle smoothly into ready stance.
 *  Zero head/hair/arm/weapon clipping. */
export function heroPutHatPose(a: BattleActor, k: number) {
  const b = a.bones; resetPose(b);
  a.root.position.copy(a.home).setY(0); a.root.rotation.set(0, a.yaw, 0);
  a.body.position.set(0, 0, 0); a.body.rotation.set(0, 0, 0); a.body.scale.set(1, 1, 1);
  const t = Math.max(0, Math.min(1, k));
  const lerp = (x0: number, x1: number, u: number) => x0 + (x1 - x0) * u;
  // Blade stays sheathed at hip during the two-handed hat donning so the sword never clips the brim
  if (b.weapon) b.weapon.visible = t >= 0.96;
  if (b.hat) b.hat.visible = true;

  // 4-beat piecewise weights:
  //  0.00..0.38: lift conical hat from in front of chest up clear above hair crown
  //  0.38..0.70: lower & seat conical hat squarely onto crown (exact rest 0,0,0)
  //  0.70..0.86: left arm drops to side; right hand presses front-right brim with a crisp nod
  //  0.86..1.00: right hand drops cleanly to ready stance; chin lifts resolutely toward the pass
  const u1 = smK(t / 0.38);
  const u2 = smK((t - 0.38) / 0.32);
  const u3 = smK((t - 0.70) / 0.16);
  const u4 = smK((t - 0.86) / 0.14);

  let hatY = 0, hatZ = 0, hatRx = 0, hatRz = 0;
  let headX = 0, headY = 0, spineX = 0, chestX = 0;
  let armLx = 0, armLy = 0, armLz = 0, foreLx = 0;
  let armRx = 0, armRy = 0, armRz = 0, foreRx = 0;

  if (t < 0.38) {
    hatY = lerp(-0.62, 0.22, u1);
    hatZ = lerp(0.42, 0.16, u1);
    hatRx = lerp(0.34, 0.10, u1);
    hatRz = lerp(-0.04, 0, u1);
    spineX = lerp(0.06, -0.03, u1);
    chestX = lerp(0.04, -0.02, u1);
    headX = lerp(0.12, -0.06, u1);
    // Wide outer-brim grip: palms hold the left & right brim edges cleanly with zero forearm poke-through
    armLx = lerp(-0.66, -2.26, u1); armLy = lerp(-0.08, -0.08, u1); armLz = lerp(0.56, 0.48, u1); foreLx = lerp(-0.42, -0.44, u1);
    armRx = lerp(-0.66, -2.26, u1); armRy = lerp(0.08, 0.08, u1); armRz = lerp(-0.56, -0.48, u1); foreRx = lerp(-0.42, -0.44, u1);
  } else if (t < 0.70) {
    hatY = lerp(0.22, 0, u2);
    hatZ = lerp(0.16, 0, u2);
    hatRx = lerp(0.10, 0, u2);
    spineX = lerp(-0.03, 0.04, u2);
    chestX = lerp(-0.02, 0.03, u2);
    headX = lerp(-0.06, 0.10, u2);
    armLx = lerp(-2.26, -1.70, u2); armLy = lerp(-0.08, -0.10, u2); armLz = lerp(0.48, 0.50, u2); foreLx = lerp(-0.44, -0.74, u2);
    armRx = lerp(-2.26, -1.70, u2); armRy = lerp(0.08, 0.10, u2); armRz = lerp(-0.48, -0.50, u2); foreRx = lerp(-0.44, -0.74, u2);
  } else if (t < 0.86) {
    spineX = lerp(0.04, 0.05, u3);
    chestX = lerp(0.03, 0.03, u3);
    headX = lerp(0.10, 0.12, u3);
    headY = lerp(0, -0.06, u3);
    // Left arm lowers naturally to side while right hand lingers cleanly on the outer right brim edge
    armLx = lerp(-1.70, -0.06, u3); armLy = lerp(-0.10, 0, u3); armLz = lerp(0.50, 0.08, u3); foreLx = lerp(-0.74, -0.16, u3);
    armRx = lerp(-1.70, -1.48, u3); armRy = lerp(0.10, 0.14, u3); armRz = lerp(-0.50, -0.38, u3); foreRx = lerp(-0.74, -0.80, u3);
  } else {
    spineX = lerp(0.05, 0.02, u4);
    chestX = lerp(0.03, 0.01, u4);
    headX = lerp(0.12, 0.02, u4);
    headY = lerp(-0.06, 0, u4);
    armLx = lerp(-0.06, -0.04, u4); armLz = 0.08; foreLx = -0.16;
    armRx = lerp(-1.48, 0.06, u4); armRy = lerp(0.14, 0, u4); armRz = lerp(-0.38, -0.08, u4); foreRx = lerp(-0.80, -0.18, u4);
  }

  rot(b.legL, -0.08, 0, 0.06); rot(b.shinL, 0.10); rot(b.footL, -0.02);
  rot(b.legR, 0.10, 0, -0.06); rot(b.shinR, 0.08); rot(b.footR, -0.18);
  rot(b.spine, spineX); rot(b.chest, chestX);
  rot(b.neck, headX * 0.35); rot(b.head, headX, headY, 0);
  rot(b.armL, armLx, armLy, armLz); rot(b.foreL, foreLx);
  rot(b.armR, armRx, armRy, armRz); rot(b.foreR, foreRx);
  if (b.hat) {
    mov(b.hat, 0, hatY, hatZ);
    rot(b.hat, hatRx, 0, hatRz);
  }
}

/** act-156 (duwu_die): Liu Bai drops onto one knee in the snow leaning tenderly down beside dying Du Wu, both hands reaching to steady his sleeve */
export function heroKneelBesidePose(a: BattleActor, t: number, blend = 1) {
  const b = a.bones; resetPose(b);
  a.root.position.copy(a.home).setY(0); a.root.rotation.set(0, a.yaw, 0);
  a.body.position.set(0, 0, 0); a.body.rotation.set(0, 0, 0); a.body.scale.set(1, 1, 1);
  if (b.weapon) b.weapon.visible = false;
  const k = smK(Math.max(0, Math.min(1, blend)));
  const H = hipHeight(a), T = b.shinL ? b.shinL.position.length() : 0.35, S = b.footL ? b.footL.position.length() : 0.28, ANK = H - T - S;
  const br = Math.sin(t * 2.8);
  const tR = -0.10, hipY = KNEE_Y + T * Math.cos(tR), hz = -0.04;
  mov(b.hips, 0, (hipY - H + 0.005 * br) * k, hz * k);
  rot(b.legR, tR * k, 0, -0.06 * k); rot(b.shinR, (Math.PI / 2 + 0.28 - tR) * k); rot(b.footR, 0);
  {
    const dz = FOOT_AHEAD - hz, dy = ANK - hipY, L = Math.min(T + S - 1e-4, Math.hypot(dz, dy));
    const al = Math.acos(Math.max(-1, Math.min(1, (T * T + L * L - S * S) / (2 * T * L)))), be = Math.atan2(dz, -dy);
    const tL = -(be + al), sL = Math.PI - Math.acos(Math.max(-1, Math.min(1, (T * T + S * S - L * L) / (2 * T * S))));
    rot(b.legL, tL * k, 0, 0.1 * k); rot(b.shinL, sL * k); rot(b.footL, -(tL + sL) * k);
  }
  rot(b.spine, (0.42 + 0.025 * br) * k, 0, 0);
  rot(b.chest, (0.18 - 0.02 * br) * k, 0, 0);
  rot(b.neck, 0.16 * k); rot(b.head, (0.28 + 0.02 * br) * k, 0, 0);
  // Both hands reaching forward & downward gently holding Du Wu's sleeve
  rot(b.armL, -0.92 * k, -0.22 * k, 0.14 * k); rot(b.foreL, -0.42 * k);
  rot(b.armR, -0.96 * k, 0.22 * k, -0.14 * k); rot(b.foreR, -0.46 * k);
  const f = V3(Math.sin(a.yaw), 0, Math.cos(a.yaw));
  hangChains(a, () => V3(0, -1, 0).addScaledVector(f, -0.35), k);
}

/** act-156 (pro_dawn): Du Wu reaches down to pry the hilt, then recoils sharply backward in shock when her freezing hand grabs his wrist */
export function duwuRecoilPose(a: BattleActor, recoil: number) {
  const b = a.bones;
  const k = smK(Math.max(0, Math.min(1, recoil)));
  if (k <= 0.01) return;
  resetPose(b);
  a.body.rotation.set(-0.24 * k, 0, 0.06 * k);
  a.body.position.set(0, -0.04 * k, 0);
  rot(b.spine, -0.22 * k, 0, 0);
  rot(b.head, -0.18 * k, 0, 0);
  rot(b.armL, -1.25 * k, -0.25 * k, 0.45 * k); rot(b.foreL, -0.65 * k);
  rot(b.armR, -1.35 * k, 0.25 * k, -0.45 * k); rot(b.foreR, -0.75 * k);
  rot(b.legL, -0.32 * k, 0, 0.12 * k); rot(b.shinL, 0.45 * k);
  rot(b.legR, 0.28 * k, 0, -0.12 * k); rot(b.shinR, 0.35 * k);
}

const _blkFwd = new THREE.Vector3();
const _blkLeft = new THREE.Vector3();
const _blkDir = new THREE.Vector3();
const _blkSide = new THREE.Vector3();
const _blkUp = new THREE.Vector3();
const _blkBack = new THREE.Vector3();
const _blkMat = new THREE.Matrix4();
const _blkQw = new THREE.Quaternion();
const _blkQp = new THREE.Quaternion();

/** Opening draw-clash enemy cross-parry pose (横刀接刃 + 受震击退，不掉血):
 *  layers cleanly over `a.update(dt)` by weight `w` (0..1) so transitions in & out of idle are seamless.
 *  `recoil` (0..1) drives impact lean-back, high-frequency blade shudder, and dug-in snow-skid bracing. */
export function poseFoeBladeBlock(a: BattleActor, w: number, recoil: number, t: number) {
  const k = smK(Math.max(0, Math.min(1, w)));
  if (k <= 0.005) return;
  const r = Math.max(0, Math.min(1, recoil));
  const vib = r > 0.02 ? Math.sin(t * 108) * 0.055 * r : 0;
  const b = a.bones;

  // Low braced horse-stance absorbing the horizontal draw-slash while skidding backward across snow
  mov(b.hips, 0, -(0.11 + 0.05 * r) * k, -(0.04 + 0.08 * r) * k);
  rot(b.hips, (-0.06 - 0.10 * r) * k, (-0.18 + 0.26 * r) * k, (0.04 * r) * k);
  rot(b.spine, (0.10 - 0.30 * r) * k, (-0.14 + 0.24 * r) * k, (0.05 * r) * k);
  rot(b.chest, (0.06 - 0.16 * r) * k, (-0.08 + 0.14 * r) * k, 0);
  rot(b.neck, (-0.06 - 0.10 * r) * k, (0.16 - 0.18 * r) * k, 0);
  rot(b.head, (-0.04 - 0.10 * r) * k, (0.14 - 0.14 * r) * k, -0.05 * r * k);

  // Planted front boot digging into snow + braced rear drive leg
  const legL = (-0.42 - 0.16 * r) * k, shinL = (0.64 + 0.20 * r) * k;
  const legR = (0.28 + 0.14 * r) * k, shinR = (0.46 + 0.16 * r) * k;
  rot(b.legL, legL, 0, 0.10 * k); rot(b.shinL, shinL, 0, 0); rot(b.footL, -(legL + shinL) * 0.82, 0, 0);
  rot(b.legR, legR, 0, -0.10 * k); rot(b.shinR, shinR, 0, 0); rot(b.footR, -(legR + shinR) * 0.78, 0, 0);

  // Right arm holds ring-pommel sabre cleanly at lower-chest height IN FRONT of torso (never blocking face or turban!);
  // left arm reaches forward-across to brace behind the blade guard
  rot(b.armR, (-0.78 + 0.14 * r + vib) * k, (0.24 - 0.10 * r) * k, (0.22 + 0.08 * r) * k);
  rot(b.foreR, (-0.56 - 0.14 * r - vib) * k, 0, 0);
  rot(b.armL, (-0.82 + 0.14 * r - vib) * k, (-0.28 + 0.08 * r) * k, (-0.34 - 0.06 * r) * k);
  rot(b.foreL, (-0.68 - 0.12 * r + vib) * k, 0, 0);

  // World-space cross-guard sabre aim: blade projects FORWARD and diagonally UP-LEFT cleanly OUT IN FRONT of chest
  // so it visibly intercepts Liu Bai's horizontal draw-slash with zero face/turban clipping!
  const weapon = b.weapon;
  if (weapon && weapon.parent) {
    a.root.updateMatrixWorld(true);
    _blkFwd.set(Math.sin(a.yaw), 0, Math.cos(a.yaw));
    _blkLeft.set(_blkFwd.z, 0, -_blkFwd.x);
    _blkDir
      .set(0, 0.56 - 0.10 * r + vib * 0.5, 0)
      .addScaledVector(_blkLeft, 0.58 + 0.06 * r)
      .addScaledVector(_blkFwd, 0.59 - 0.12 * r)
      .normalize();
    _blkBack.copy(_blkFwd).negate();
    _blkSide.crossVectors(_blkBack, _blkDir);
    if (_blkSide.lengthSq() < 1e-4) _blkSide.copy(_blkLeft);
    else _blkSide.normalize();
    _blkUp.crossVectors(_blkDir, _blkSide).normalize();
    _blkMat.makeBasis(_blkSide, _blkUp, _blkDir);
    _blkQw.setFromRotationMatrix(_blkMat);
    weapon.parent.getWorldQuaternion(_blkQp);
    _blkQp.invert().multiply(_blkQw);
    weapon.quaternion.slerp(_blkQp, k);
    weapon.updateMatrixWorld(true);
  }
}

/** act-114 (Endings A & B): reusable smooth exit walk shot — heroine walks steadily away from `from` to `to` (clamped inside room),
 *  never walking backwards or clipping walls, with crisp zero-slide stride animation. */
export function endingWalkShots(
  hero: { a: BattleActor; pos: THREE.Vector3 },
  from: [number, number], to: [number, number], dur: number,
  camFrom: { pos: V; look: V; fov: number }, camTo: { pos: V; look: V; fov: number },
  opts?: { hold?: (p: THREE.Vector3, r: number) => void; tickExtra?: (t: number, dt: number) => void; at?: Array<[number, () => void]> },
): CineShot[] {
  const yaw = Math.atan2(to[0] - from[0], to[1] - from[1]);
  const dist = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const spd = dist / Math.max(0.5, dur);
  const m = motionOf(hero.a);
  return [{
    dur, ease: 'inOut',
    from: camKey(camFrom), to: camKey(camTo),
    at: [[0, () => {
      hero.pos.set(from[0], 0, from[1]); hero.a.home.copy(hero.pos); hero.a.root.position.copy(hero.pos);
      hero.a.yaw = yaw; m.run = 0.42;
    }], ...(opts?.at ?? [])],
    tick: (t, dt) => {
      const u = Math.min(1, t / Math.max(0.1, dur));
      hero.pos.set(from[0] + (to[0] - from[0]) * u, 0, from[1] + (to[1] - from[1]) * u);
      opts?.hold?.(hero.pos, 0.35);
      hero.a.home.copy(hero.pos); hero.a.root.position.copy(hero.pos); hero.a.yaw = yaw;
      m.run = u < 0.96 ? 0.44 : 0; m.phase += dt * Math.max(4.5, spd * 3.8);
      hero.a.update(dt);
      opts?.tickExtra?.(t, dt);
    },
  }];
}
