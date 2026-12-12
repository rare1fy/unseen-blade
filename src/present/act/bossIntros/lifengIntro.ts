// Task 4 #6 · 首领登场：厉锋 · 捉夫囚营（nr1_boss / nr1_boss_yard）
// - 进屋前厉锋就大马金刀坐在驿站粗木条凳上，脚边蹲缩着一串用冷灰铁索串连的捉夫民夫；
// - 第一波清完后，他猛地一把抖开脚边铁索，迸出清脆刺耳的铁链哗啦声与铁花，顺势甩上左肩；
// - 他起身迈步压前，三名被链住的民夫惊惧缩步退回北墙根蹲紧；名牌亮起、进入对白/开打；
// - 首次 4.20s / 重进 1.60s，纯前向 FK + 零倒走 + 零硬切平滑跟拍；二阶段望楼倒塌/滚木冲场时由 hiddenForShift 整体收起。
import { plantStance } from '../foes/stageRig';
import * as THREE from 'three';
import { V3 } from '../../engine/world';
import { PADD } from '../../engine/particles';
import { VoxWorld } from '../../look/voxkit';
import { BattleActor } from '../../bestiary/battle';
import { resetPose } from '../../actors/rig';
import { cue } from '../../../audio/cues';
import { shake } from '../../engine/clock';
import { fxSparks, fxSmoke } from '../../fx/fx';
import type { Solid } from '../solids';
import {
  registerBossIntro,
  buildVoxGroup,
  disposeThreeGroup,
  planHeroSafeStop,
  stepHeroForwardTo,
  initHeroForIntro,
  clamp,
  smooth,
  lerp,
  approachAngle,
  rot,
  mov,
  type BossIntroCamPose,
  type BossIntroChoreo,
  type BossIntroMountCtx,
  type BossIntroStartCtx,
} from '../bossIntroSystem';

// nr1_boss_yard (19×15, MAP_CELL=1.96): B=(0, -5.88), S=(0, +7.84), Tower=(-8.6,-3.6), LogPile=(6.4,-10.6)
export const LIFENG_BENCH_POS: readonly [number, number, number] = [0.0, 0.0, -6.50];
// The actor sits on the front lip. The visible plank and its collider use the same centre.
const BENCH_CENTRE_Z = LIFENG_BENCH_POS[2] - 0.27;
export const LIFENG_STAND_POS: readonly [number, number, number] = [0.0, 0.0, -4.45];

interface CaptiveSlot {
  actor: BattleActor;
  startPos: [number, number];
  wallPos: [number, number];
  pos: THREE.Vector3;
  yaw: number;
  baseYaw: number;
}

const CAPTIVE_KINDS = ['nr_captive_a', 'nr_captive_b', 'nr_captive_c'] as const;

/** 3.5cm 细体素被俘民夫纯 FK 蹲伏瑟缩姿态（双脚稳踩地面、微躬身抬眼惊惶张望、双腕带铐聚于胸前） */
function poseCaptiveCrouch(a: BattleActor, t: number, seed: number, terrified: number) {
  const b = a.bones;
  resetPose(b);
  const trem = Math.sin(t * (5.2 + seed * 0.7) + seed * 2.1) * (0.02 + 0.045 * terrified);
  a.body.rotation.set(0, 0, trem * 0.45);
  mov(b.hips, 0, -0.27, 0);
  rot(b.spine, 0.22 + 0.06 * terrified, trem * 0.5, 0);
  rot(b.chest, 0.14 + 0.04 * terrified, -trem * 0.35, 0);
  rot(b.head, 0.06 + 0.06 * terrified, Math.sin(t * 1.4 + seed * 1.9) * 0.16, trem * 0.6);
  rot(b.legL, -1.22, 0.18, 0.10); rot(b.shinL, 1.80); rot(b.footL, -0.58);
  rot(b.legR, -1.22, -0.18, -0.10); rot(b.shinR, 1.80); rot(b.footR, -0.58);
  // 双腕被铁铐锁在一起，抱于身前微抖
  rot(b.armL, -0.74, -0.28, -0.14); rot(b.foreL, -0.82 + trem, -0.24, 0);
  rot(b.armR, -0.74, 0.28, 0.14); rot(b.foreR, -0.82 - trem, 0.24, 0);
  plantStance(a, .055, .035);
}

/** 3.5cm 细体素被俘民夫带铐惊惶前奔姿态（纯前向 FK、双腕仍被铁铐束于胸前、零倒走） */
function poseCaptiveFlee(a: BattleActor, phase: number, weight: number, seed: number) {
  const b = a.bones;
  resetPose(b);
  const s = Math.sin(phase) * weight;
  a.body.rotation.set(0, 0, s * 0.05);
  mov(b.hips, 0, lerp(-.27, Math.abs(Math.cos(phase)) * .045 - .08, weight), 0);
  rot(b.spine, 0.28, -s * 0.10, 0);
  rot(b.chest, 0.16, s * 0.08, 0);
  // 被铁链扯起，最后一人回望，跑到墙边后腿先收再伏低。
  const glance = seed === 2 ? smooth((phase - 4) / 3) * smooth((14 - phase) / 4) : 0;
  rot(b.head, lerp(.12, -.10, weight), -.67 * glance, .08 * s);
  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? 1 : -1;
    const stride = s * sign;
    const flex = Math.max(0, -Math.cos(phase) * sign) * weight;
    rot(b['leg'+side], stride * .62 + lerp(-1.22, -.16, weight), .08 * sign, .06 * sign);
    rot(b['shin'+side], .89 * flex + lerp(1.8, .25, weight));
    rot(b['foot'+side], lerp(-.58, -.13, weight) - .2 * flex);
  }
  // 双腕戴铐抱于胸前随奔跑微晃
  rot(b.armL, -0.88 + s * 0.14, -0.30, -0.14); rot(b.foreL, -0.86, -0.24, 0);
  rot(b.armR, -0.88 - s * 0.14, 0.30, 0.14); rot(b.foreR, -0.86, 0.24, 0);
}

/** 粗木驿站条凳 + 栓链铁桩 + 荒驿残灯柱（横平竖直体素） */
function buildPostBenchStage(): {
  group: THREE.Group;
  peasants: CaptiveSlot[];
  whipChainLinks: THREE.Mesh[];
  peasantChainLinks: THREE.Mesh[];
  shoulderChain: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = 'lifengPostBenchIntroStage';

  // 1. 粗木条凳（长 2.45m × 深 0.65m × 高 0.50m）+ 东侧铁桩 + 西北侧驿站黄昏灯柱
  const w = new VoxWorld(0.08, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const WD0 = 0x3b2c1e; // 暗旧老木
  const WD1 = 0x6c4f32; // 风化松木凳面
  const WD2 = 0x947048; // 凳面浅木高光
  const IRON = 0x5d6772;
  const IRON_L = 0x8d9aa8;
  const LAMP = 0xffb24c;

  // 条凳厚木板面 (y = 5..6 => 0.48..0.56m)
  bx(-15, 5, -4, 15, 6, 4, WD1);
  bx(-14, 6, -3, 14, 6, 3, WD2);
  // 粗凳腿与横撑
  bx(-13, 0, -3, -10, 4, 3, WD0);
  bx(10, 0, -3, 13, 4, 3, WD0);
  bx(-11, 2, -1, 11, 3, 1, WD0);
  // 东侧栓民夫铁桩与铁环
  bx(17, 0, -1, 19, 10, 1, WD0);
  bx(16, 8, -2, 20, 9, 2, IRON);
  bx(17, 9, 2, 19, 10, 3, IRON_L);
  // 西北侧荒驿旧木灯杆（不挡视线，一眼定调「荒驿门口」）
  bx(-28, 0, -12, -26, 31, -10, WD0);
  bx(-26, 28, -11, -19, 29, -10, WD1);
  bx(-21, 22, -12, -18, 26, -9, LAMP, 1);
  bx(-21, 27, -12, -18, 27, -9, WD0);
  bx(-21, 21, -12, -18, 21, -9, WD0);

  const benchMesh = buildVoxGroup(w, true);
  benchMesh.position.set(LIFENG_BENCH_POS[0], 0, BENCH_CENTRE_Z);
  group.add(benchMesh);

  // 2. 三名被铁索串连的 3.5cm 细体素带骨骼民夫（粗麻补丁短褐 + 破草笠/汉代木枷/束发抹额 + 锻铁手铐）
  // 蹲在条凳西侧左前脚边（x <= -1.48，跑向北墙根时完全绕开条凳 x∈[-1.25,+1.25] 与厉锋，绝不穿凳穿人！）
  const pSpecs: Array<{ start: [number, number]; wall: [number, number] }> = [
    { start: [-3.35, -5.55], wall: [-3.55, -9.85] },
    { start: [-2.40, -5.20], wall: [-2.45, -10.15] },
    { start: [-1.52, -5.50], wall: [-1.48, -9.80] },
  ];
  const peasants: CaptiveSlot[] = pSpecs.map((sp, i) => {
    const actor = new BattleActor(CAPTIVE_KINDS[i % CAPTIVE_KINDS.length]);
    actor.root.name = `lifengCaptive_${i}`;
    const pos = V3(sp.start[0], 0, sp.start[1]);
    const baseYaw = 0.18 * (i - 1);
    actor.home.copy(pos);
    actor.off.set(0, 0, 0);
    actor.yaw = baseYaw;
    actor.root.position.copy(pos);
    actor.root.rotation.y = baseYaw;
    actor.setRunning(false);
    poseCaptiveCrouch(actor, 0, i, 0.25);
    group.add(actor.root);
    return { actor, startPos: sp.start, wallPos: sp.wall, pos, yaw: baseYaw, baseYaw };
  });

  // 3. 动态粗铁链（厉锋手中甩起的 14 节重铁链 + 民夫之间串连的 12 节冷灰铁链）
  const linkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.20);
  const linkMatA = new THREE.MeshStandardMaterial({ color: 0x5c6672, roughness: 0.45, metalness: 0.72 });
  const linkMatB = new THREE.MeshStandardMaterial({ color: 0x8e9ba8, roughness: 0.35, metalness: 0.80 });
  const whipChainLinks: THREE.Mesh[] = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(linkGeo, i % 2 === 0 ? linkMatA : linkMatB);
    m.castShadow = true;
    group.add(m);
    whipChainLinks.push(m);
  }
  const peasantChainLinks: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(linkGeo, i % 2 === 0 ? linkMatB : linkMatA);
    m.castShadow = true;
    group.add(m);
    peasantChainLinks.push(m);
  }

  // 4. 甩上左肩后的垂挂重铁索环（贴合厉锋左肩随身移动）
  const ws = new VoxWorld(0.055, true);
  ws.box(-2, 0, -3, 2, 1, 4, IRON);
  ws.box(-1, 1, -3, 1, 2, 4, IRON_L);
  ws.box(-2, -6, 3, 0, 0, 4, IRON_L);
  ws.box(0, -7, -4, 2, 0, -3, IRON);
  const shoulderChain = buildVoxGroup(ws, true);
  shoulderChain.visible = false;
  group.add(shoulderChain);

  return { group, peasants, whipChainLinks, peasantChainLinks, shoulderChain };
}

// ------------------------------------------------------------------ 纯 FK 姿态：条凳箕踞 → 猛抖铁索甩上肩 → 起身大步压前 → 铁链立势
// Keep the prop outside Li Feng's face as the torso turns toward the line of captives.
const shaftAxis = new THREE.Vector3();
const parentRotation = new THREE.Quaternion();
function clearLiFengSightline(a: BattleActor, weight: number) {
  const hand = a.bones.handR;
  if (!hand?.parent) return;
  hand.parent.getWorldQuaternion(parentRotation);
  shaftAxis.set(0, 0, 1).applyQuaternion(parentRotation.invert());
  hand.quaternion.premultiply(parentRotation.setFromAxisAngle(shaftAxis, 0.80 * weight));
}

function poseLiFengBenchLounge(a: BattleActor, t: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const br = Math.sin(t * 2.1) * 0.02;
  // 大马金刀坐于条凳上（双腿大开、身微前倾、左手抓着脚边铁索、右手按戟）
  mov(b.hips, 0, -0.31 + br, 0);
  rot(b.spine, 0.16, -0.06, 0);
  rot(b.chest, 0.08, 0.06, 0);
  rot(b.head, 0.06, Math.sin(t * 0.9) * 0.10, 0);
  rot(b.legL, -1.28, 0.34, 0.24); rot(b.shinL, 1.38); rot(b.footL, -0.08);
  rot(b.legR, -1.24, -0.34, -0.24); rot(b.shinR, 1.34); rot(b.footR, -0.08);
  // 左手下垂攥着民夫铁索，右手斜搭膝头握铁戟
  rot(b.armL, -0.45, 0.12, 0.22); rot(b.foreL, -0.38, 0, 0);
  rot(b.armR, -0.52, -0.12, -0.54); rot(b.foreR, -0.78, 0, 0);
  clearLiFengSightline(a, 1);
}

function poseLiFengWhipChain(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = clamp(u, 0, 1);
  // 0..0.42 猛然向右下扯链蓄力 -> 0.42..0.78 暴烈甩链过肩 -> 0.78..1.00 铁链落上左肩半起身
  const riseK = k < 0.55 ? 0 : smooth((k - 0.55) / 0.45);
  const swing = k < 0.40 ? smooth(k / 0.40) : 1 - smooth((k - 0.40) / 0.45);
  const overShoulder = k < 0.42 ? 0 : smooth((k - 0.42) / 0.38);

  mov(b.hips, 0, lerp(-0.31, -0.14, riseK), 0);
  rot(b.spine, lerp(0.24, -0.08, overShoulder), lerp(0.22, -0.28, overShoulder), 0);
  rot(b.chest, 0.08 * swing, lerp(0.16, -0.22, overShoulder), 0);
  rot(b.head, -0.06, lerp(-0.14, 0.12, overShoulder), 0);

  rot(b.legL, lerp(-1.28, -0.42, riseK), 0.24, 0.18); rot(b.shinL, lerp(1.38, 0.68, riseK));
  rot(b.legR, lerp(-1.24, -0.36, riseK), -0.24, -0.18); rot(b.shinR, lerp(1.34, 0.58, riseK));

  // 左臂猛甩铁链：由低猛挥向高空再搭落左肩！
  rot(b.armL, lerp(-0.35, -2.55, overShoulder) + 0.45 * swing, lerp(0.10, 0.42, overShoulder), lerp(0.22, 0.55, overShoulder));
  rot(b.foreL, lerp(-0.25, -1.25, overShoulder), 0, 0);
  // 右手提铁戟借势撑起
  rot(b.armR, lerp(-0.52, -0.28, riseK), -0.12, lerp(-0.56, -0.32, riseK));
  rot(b.foreR, -0.82, 0, 0);
  clearLiFengSightline(a, 1 - riseK);
}

function poseLiFengStepForward(a: BattleActor, phase: number, walkWeight: number, tauntU: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const w = clamp(walkWeight, 0, 1);
  const s = Math.sin(phase) * w;
  const tU = smooth(clamp(tauntU, 0, 1));
  mov(b.hips, 0, Math.abs(Math.cos(phase)) * 0.045 * w - 0.08 * tU, 0);
  rot(b.spine, 0.08 + 0.06 * tU, -s * 0.12 - 0.14 * tU, 0);
  rot(b.chest, 0.04, s * 0.08 + 0.12 * tU, 0);
  rot(b.head, -0.06 * tU, 0, 0);
  rot(b.legL, s * 0.54 - 0.16 * tU, 0.10, 0.08); rot(b.shinL, Math.max(0, -s) * 0.62 + 0.24 * tU);
  rot(b.legR, -s * 0.54 + 0.12 * tU, -0.10, -0.08); rot(b.shinR, Math.max(0, s) * 0.62 + 0.18 * tU);
  // 左手稳攥甩在左肩上的重铁索，右手横挺钩镰铁戟指向刘白
  rot(b.armL, -1.55 + 0.15 * Math.sin(tU * Math.PI), 0.35, 0.32);
  rot(b.foreL, -1.35, 0, 0);
  rot(b.armR, lerp(0.18, -0.82, tU) + s * 0.25, -0.22, -0.34);
  rot(b.foreR, lerp(-0.65, -0.45, tU), 0, 0);
  plantStance(a, .08, .095, 1 - w);
}

class LiFengBossIntro implements BossIntroChoreo {
  readonly bossKind = 'nr1_boss' as const;
  readonly roomId = 'nr1_boss_yard';
  readonly firstDur = 4.20;
  readonly repeatDur = 1.60;

  private stage: ReturnType<typeof buildPostBenchStage> | null = null;
  private benchSolid: Solid | null = null;
  private watcher: BattleActor | null = null;
  private watcherT = 0;

  private ctx: BossIntroStartCtx | null = null;
  private heroPlan = { start: new THREE.Vector3(), stop: new THREE.Vector3(), walkDur: 0 };
  private whipSfxFired = false;
  private clatterSfxFired = false;
  private stompSfxFired = false;
  private bannerFired = false;

  /** 沿折线把铁链各节均匀串在三名民夫胸前的铁手铐之间 */
  private layoutPeasantChain() {
    if (!this.stage) return;
    const ps = this.stage.peasants;
    const links = this.stage.peasantChainLinks;
    const half = Math.floor(links.length / 2);
    const group = this.stage.group;
    const wrists = ps.map(({ actor }) => {
      const l = actor.bones.handL.getWorldPosition(V3(0, 0, 0));
      const r = actor.bones.handR.getWorldPosition(V3(0, 0, 0));
      return group.worldToLocal(l.lerp(r, .5));
    });
    for (let i = 0; i < links.length; i++) {
      const seg = i < half ? 0 : 1;
      const frac = ((seg === 0 ? i : i - half) + 0.5) / (seg === 0 ? half : links.length - half);
      const {x: ax, z: az} = wrists[seg], {x: bx, z: bz} = wrists[seg + 1];
      const x = lerp(ax, bx, frac);
      const z = lerp(az, bz, frac);
      const y = lerp(wrists[seg].y, wrists[seg + 1].y, frac) - Math.sin(frac * Math.PI) * .24;
      links[i].position.set(x, y, z);
      links[i].rotation.set(0, Math.atan2(bx - ax, bz - az), (i % 2) * (Math.PI / 2));
    }
  }

  /** 厉锋手中铁索：在条凳上时垂连民夫 -> 甩链时飞扬画弧 -> 落肩后转为肩上盘索 */
  private layoutBossChain(mode: 'slack' | 'whip' | 'shoulder', u: number, bossPos: THREE.Vector3, bossYaw: number) {
    if (!this.stage) return;
    const links = this.stage.whipChainLinks;
    const sc = this.stage.shoulderChain;
    if (mode === 'shoulder') {
      for (const m of links) m.visible = false;
      sc.visible = true;
      const shoulder = (this.ctx?.bossActor ?? this.watcher)?.bones.shL;
      if (shoulder) {
        sc.position.copy(this.stage.group.worldToLocal(shoulder.localToWorld(V3(0, 0.05, 0))));
      } else {
        sc.position.set(bossPos.x + Math.cos(bossYaw) * 0.34, bossPos.y + 1.52, bossPos.z - Math.sin(bossYaw) * 0.34);
      }
      sc.rotation.set(0, bossYaw, 0);
      return;
    }
    sc.visible = false;
    const hand = (this.ctx?.bossActor ?? this.watcher)?.bones.handL;
    const handPt = hand ? this.stage.group.worldToLocal(hand.localToWorld(V3(0, -.08, 0))) : bossPos;
    const pMid = this.stage.peasants[1].pos;
    const tailPt = mode === 'slack'
      ? V3(pMid.x, 0.52, pMid.z)
      : V3(
        lerp(pMid.x, bossPos.x + 0.38, smooth(clamp(u, 0, 1))),
        lerp(0.52, 1.55, smooth(clamp(u, 0, 1))) + Math.sin(clamp(u, 0, 1) * Math.PI) * 1.15,
        lerp(pMid.z, bossPos.z - 0.15, smooth(clamp(u, 0, 1))),
      );

    for (let i = 0; i < links.length; i++) {
      const f = (i + 0.5) / links.length;
      const m = links[i];
      m.visible = true;
      const sag = mode === 'slack'
        ? -Math.sin(f * Math.PI) * 0.42
        : Math.sin(f * Math.PI) * (0.95 * Math.sin(clamp(u, 0, 1) * Math.PI));
      const x = lerp(handPt.x, tailPt.x, f) + (mode === 'whip' ? Math.sin(f * Math.PI * 2 + u * 6) * 0.22 * (1 - u) : 0);
      const y = Math.max(0.08, lerp(handPt.y, tailPt.y, f) + sag);
      const z = lerp(handPt.z, tailPt.z, f);
      m.position.set(x, y, z);
      m.rotation.set(0.35 * f, Math.atan2(tailPt.x - handPt.x, tailPt.z - handPt.z), (i % 2) * (Math.PI / 2));
    }
  }

  mount(mctx: BossIntroMountCtx) {
    this.stage = buildPostBenchStage();
    mctx.root.add(this.stage.group);

    this.benchSolid = mctx.solids.add({
      kind: 'cover',
      shape: 'box',
      x: LIFENG_BENCH_POS[0],
      z: BENCH_CENTRE_Z,
      hx: 1.25,
      hz: 0.36,
      maxY: 0.75,
      baseY: 0,
      slam: false,
    });

    // Frame 0: 厉锋就坐在驿站条凳上，脚边锁着一串民夫！
    const w = new BattleActor('nr1_boss');
    w.root.name = 'lifengBenchWatcher';
    w.home.set(LIFENG_BENCH_POS[0], 0, LIFENG_BENCH_POS[2]);
    w.off.set(0, 0, 0);
    w.yaw = 0;
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    w.setRunning(false);
    poseLiFengBenchLounge(w, 0);
    this.stage.group.add(w.root);
    this.watcher = w;
    this.watcherT = 0;

    this.layoutPeasantChain();
    this.layoutBossChain('slack', 0, w.home, 0);
  }

  updateWatcher(dt: number, _heroPos: THREE.Vector3 | null, hiddenForShift: boolean) {
    if (this.stage) this.stage.group.visible = !hiddenForShift;
    if (this.benchSolid) this.benchSolid.on = !hiddenForShift;
    if (hiddenForShift) return;
    this.watcherT += dt;
    if (this.stage) {
      // 3.5cm 细体素民夫在条凳旁蹲伏发抖（纯 FK 实时呼吸微颤）
      for (let i = 0; i < this.stage.peasants.length; i++) {
        const p = this.stage.peasants[i];
        p.actor.home.copy(p.pos);
        p.actor.off.set(0, 0, 0);
        p.actor.update(dt);
        poseCaptiveCrouch(p.actor, this.watcherT, i, 0.30);
        p.actor.root.position.copy(p.pos);
        p.actor.root.rotation.y = p.yaw;
      }
    }
    const w = this.watcher;
    if (!w || !w.root.visible) return;
    w.home.set(LIFENG_BENCH_POS[0], 0, LIFENG_BENCH_POS[2]);
    w.off.set(0, 0, 0);
    w.update(dt);
    poseLiFengBenchLounge(w, this.watcherT);
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    this.layoutPeasantChain();
    this.layoutBossChain('slack', 0, w.home, 0);
  }

  start(sctx: BossIntroStartCtx) {
    this.ctx = sctx;
    this.whipSfxFired = false;
    this.clatterSfxFired = false;
    this.stompSfxFired = false;
    this.bannerFired = false;

    if (this.watcher) this.watcher.root.visible = false;
    if (this.stage) {
      for (let i = 0; i < this.stage.peasants.length; i++) {
        const p = this.stage.peasants[i];
        p.pos.set(p.startPos[0], 0, p.startPos[1]);
        p.yaw = p.baseYaw;
        p.actor.home.copy(p.pos);
        p.actor.off.set(0, 0, 0);
        p.actor.yaw = p.yaw;
        p.actor.root.position.copy(p.pos);
        p.actor.root.rotation.y = p.yaw;
        p.actor.root.visible = true;
        poseCaptiveCrouch(p.actor, this.watcherT, i, 0.35);
      }
      this.layoutPeasantChain();
    }

    this.heroPlan = planHeroSafeStop(sctx.heroPos, [LIFENG_STAND_POS[0], LIFENG_STAND_POS[2]], {
      repeat: sctx.repeat,
      minClearDist: 4.4,
      safeZ: 0.6,
      clampX: [-4.5, 4.5],
    });
    initHeroForIntro(
      sctx.heroActor,
      this.heroPlan.start,
      this.heroPlan.stop,
      this.heroPlan.walkDur,
      [LIFENG_BENCH_POS[0], LIFENG_BENCH_POS[2]],
    );

    sctx.bossPos.set(LIFENG_BENCH_POS[0], 0, LIFENG_BENCH_POS[2]);
    sctx.bossActor.root.visible = true;
    sctx.bossActor.home.copy(sctx.bossPos);
    sctx.bossActor.off.set(0, 0, 0);
    sctx.bossActor.yaw = 0;
    sctx.bossActor.root.position.copy(sctx.bossPos);
    sctx.bossActor.root.rotation.y = 0;
    sctx.bossActor.setRunning(false);
    poseLiFengBenchLounge(sctx.bossActor, this.watcherT);
    this.layoutBossChain('slack', 0, sctx.bossPos, 0);
  }

  step(dt: number, t: number, dur: number): string {
    const s = this.ctx;
    if (!s) return 'done';
    const bp = s.bossPos;
    const ba = s.bossActor;

    stepHeroForwardTo(
      s.heroPos,
      s.heroActor,
      this.heroPlan.start,
      this.heroPlan.stop,
      t,
      this.heroPlan.walkDur,
      dt,
      bp,
    );

    const rep = s.repeat;
    const tLoungeEnd = rep ? 0.14 : 0.92;
    const tWhipEnd = rep ? 0.62 : 1.92;
    const tWalkEnd = rep ? 1.18 : 2.98;

    ba.setRunning(false);
    let phase = 'bench_lounge';

    // 驱动三名 3.5cm 民夫转身前奔至北墙根并抱膝蹲紧（纯前向 FK，零倒走！）
    if (this.stage) {
      const fleeStart = tLoungeEnd + (rep ? 0.08 : 0.35);
      const fleeEnd = tWalkEnd;

      for (let i = 0; i < this.stage.peasants.length; i++) {
        const p = this.stage.peasants[i];
        const delay = rep ? 0 : .065 * i;
        const run = clamp((t - fleeStart - delay) / Math.max(.1, fleeEnd - fleeStart - delay), 0, 1);
        const fu = smooth(run);
        p.pos.set(
          lerp(p.startPos[0], p.wallPos[0], fu),
          0,
          lerp(p.startPos[1], p.wallPos[1], fu),
        );
        const isFleeing = run > 0 && run < 1;
        const targetYaw = isFleeing
          ? Math.atan2(p.wallPos[0] - p.startPos[0], p.wallPos[1] - p.startPos[1])
          : p.baseYaw;
        p.yaw = approachAngle(p.yaw, targetYaw, dt * 11.0);
        p.actor.home.copy(p.pos);
        p.actor.off.set(0, 0, 0);
        p.actor.yaw = p.yaw;
        p.actor.update(dt);
        if (isFleeing) {
          const distance = Math.hypot(p.pos.x - p.startPos[0], p.pos.z - p.startPos[1]);
          poseCaptiveFlee(p.actor, distance * Math.PI / .65, smooth(run / .19) * smooth((1-run) / .22), i);
        } else {
          poseCaptiveCrouch(p.actor, this.watcherT + t, i, fu >= 0.96 ? 1.0 : 0.45);
        }
        p.actor.root.position.copy(p.pos);
        p.actor.root.rotation.y = p.yaw;
      }
      this.layoutPeasantChain();
    }

    if (t < tLoungeEnd) {
      phase = 'bench_lounge';
      bp.set(LIFENG_BENCH_POS[0], 0, LIFENG_BENCH_POS[2]);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseLiFengBenchLounge(ba, this.watcherT + t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = 0;
      this.layoutBossChain('slack', 0, bp, 0);
    } else if (t < tWhipEnd) {
      phase = 'whip_chain';
      const u = clamp((t - tLoungeEnd) / Math.max(0.05, tWhipEnd - tLoungeEnd), 0, 1);
      if (!this.whipSfxFired && u >= 0.18) {
        this.whipSfxFired = true;
        // 标志性特点：清脆刺耳的铁链猛抖与金属碰撞声！
        cue('parry', 0.88);
        cue('click', 0.95);
        shake(0.12);
        if (PADD) {
          fxSparks(V3(bp.x + 0.35, 1.15, bp.z + 0.55), 0xdbe6f4, 14, 4.2, { life: 0.42 });
        }
      }
      if (!this.clatterSfxFired && u >= 0.72) {
        this.clatterSfxFired = true;
        cue('parry', 0.65);
        cue('click', 0.85);
      }
      bp.set(LIFENG_BENCH_POS[0], 0, LIFENG_BENCH_POS[2] + smooth(u) * 0.28);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseLiFengWhipChain(ba, u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = 0;
      this.layoutBossChain(u < 0.82 ? 'whip' : 'shoulder', u / 0.82, bp, 0);
    } else if (t < tWalkEnd) {
      phase = 'rise_march';
      const u = clamp((t - tWhipEnd) / Math.max(0.05, tWalkEnd - tWhipEnd), 0, 1);
      const ease = smooth(u);
      const startZ = LIFENG_BENCH_POS[2] + 0.28;
      bp.set(LIFENG_STAND_POS[0], 0, lerp(startZ, LIFENG_STAND_POS[2], ease));
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 4.5);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseLiFengStepForward(ba, ease * Math.PI * 3.2, u < 0.90 ? 1.0 : (1 - u) / 0.10, 0);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
      this.layoutBossChain('shoulder', 1, bp, ba.yaw);
    } else {
      phase = 'stance_banner';
      const u = clamp((t - tWalkEnd) / Math.max(0.05, dur - tWalkEnd), 0, 1);
      if (!this.stompSfxFired) {
        this.stompSfxFired = true;
        cue('land', 0.72);
        cue('parry', 0.60);
        shake(0.14);
        if (PADD) {
          fxSmoke(V3(LIFENG_STAND_POS[0], 0.12, LIFENG_STAND_POS[2]), 0x8e8068, 7, { r: 0.55, spd: 1.4, up: 0.35, s: 0.32, life: 0.55, alpha: 0.4 });
        }
      }
      if (!this.bannerFired && u >= 0.22) {
        this.bannerFired = true;
        s.onBanner();
      }
      bp.set(LIFENG_STAND_POS[0], 0, LIFENG_STAND_POS[2]);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 5.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseLiFengStepForward(ba, 0, 0, u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
      // 镜头收尾前隐藏肩上装饰链（由正式铁钩锁链战斗技能接手）
      this.layoutBossChain('shoulder', 1, bp, ba.yaw);
      if (this.stage && u > 0.88) this.stage.shoulderChain.visible = false;
    }

    return phase;
  }

  camPose(normal: BossIntroCamPose, t: number, dur: number): BossIntroCamPose | null {
    const s = this.ctx;
    if (!s) return null;

    // 关键帧 0（正面偏低平拍）：条凳上大马金刀坐着的厉锋 + 脚边一串铁索民夫 + 驿站灯柱全入画
    const k0Base = V3(0.18, 2.23, -0.65);
    const k0Look = V3(-1.24, 1.05, -5.85);
    const k0Fov = 46;

    // 关键帧 1（抖链甩上肩近中景）：看清粗铁链飞甩上肩与民夫惊缩绕开条凳逃往墙根
    const k1Base = V3(-1.62, 2.48, -0.14);
    const k1Look = V3(-1.05, 1.10, -5.96);
    const k1Fov = 44;

    // 关键帧 2（迈步立势 + 民夫已缩至后景墙根 + 名牌定格）
    const k2Base = V3(-1.82, 2.40, 0.95);
    const k2Look = V3(-0.48, 1.18, -5.05);
    const k2Fov = 43;

    if (s.repeat) {
      if (t < 0.30) {
        const p = smooth(t / 0.30);
        return { base: normal.base.clone().lerp(k1Base, p), look: normal.look.clone().lerp(k1Look, p), fov: lerp(normal.fov, k1Fov, p) };
      }
      if (t < 1.12) {
        const p = smooth((t - 0.30) / 0.82);
        return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
      }
      const p = smooth((t - 1.12) / Math.max(0.05, dur - 1.12));
      return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
    }

    if (t < 0.50) {
      const p = smooth(t / 0.50);
      return { base: normal.base.clone().lerp(k0Base, p), look: normal.look.clone().lerp(k0Look, p), fov: lerp(normal.fov, k0Fov, p) };
    }
    if (t < 2.05) {
      const p = smooth((t - 0.50) / 1.55);
      return { base: k0Base.clone().lerp(k1Base, p), look: k0Look.clone().lerp(k1Look, p), fov: lerp(k0Fov, k1Fov, p) };
    }
    if (t < 3.50) {
      const p = smooth((t - 2.05) / 1.45);
      return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
    }
    const p = smooth((t - 3.50) / Math.max(0.05, dur - 3.50));
    return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
  }

  finishImmediate() {
    const s = this.ctx;
    if (!s) return;
    if (this.watcher) this.watcher.root.visible = false;
    if (this.stage) {
      this.stage.shoulderChain.visible = false;
      for (const m of this.stage.whipChainLinks) m.visible = false;
      for (let i = 0; i < this.stage.peasants.length; i++) {
        const p = this.stage.peasants[i];
        p.pos.set(p.wallPos[0], 0, p.wallPos[1]);
        p.yaw = p.baseYaw;
        p.actor.home.copy(p.pos);
        p.actor.off.set(0, 0, 0);
        p.actor.yaw = p.yaw;
        poseCaptiveCrouch(p.actor, this.watcherT, i, 1.0);
        p.actor.root.position.copy(p.pos);
        p.actor.root.rotation.y = p.yaw;
      }
      this.layoutPeasantChain();
    }
    s.heroPos.copy(this.heroPlan.stop);
    s.heroActor.home.copy(s.heroPos);
    s.heroActor.off.set(0, 0, 0);
    s.bossPos.set(LIFENG_STAND_POS[0], 0, LIFENG_STAND_POS[2]);
    s.bossActor.home.copy(s.bossPos);
    s.bossActor.off.set(0, 0, 0);
    s.bossActor.body.rotation.set(0, 0, 0);
    s.bossActor.yaw = Math.atan2(s.heroPos.x - s.bossPos.x, s.heroPos.z - s.bossPos.z);
    s.bossActor.root.position.copy(s.bossPos);
    s.bossActor.root.rotation.y = s.bossActor.yaw;
    s.heroActor.yaw = Math.atan2(s.bossPos.x - s.heroPos.x, s.bossPos.z - s.heroPos.z);
    s.heroActor.root.rotation.y = s.heroActor.yaw;
  }

  dispose() {
    if (this.benchSolid) {
      this.benchSolid.on = false;
      this.benchSolid = null;
    }
    if (this.watcher) {
      this.watcher.root.parent?.remove(this.watcher.root);
      this.watcher.dispose();
      this.watcher = null;
    }
    if (this.stage) {
      for (const p of this.stage.peasants) {
        p.actor.root.parent?.remove(p.actor.root);
        p.actor.dispose();
      }
    }
    disposeThreeGroup(this.stage?.group);
    this.stage = null;
    this.ctx = null;
  }
}

registerBossIntro('nr1_boss', () => new LiFengBossIntro());
