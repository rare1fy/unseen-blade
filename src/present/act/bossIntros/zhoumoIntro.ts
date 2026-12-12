// Task 4 #4 · 首领登场：周默 · 楼船（wl_boss / wl_flagship）
// - 进屋前周默就站在主楼船北首的高层「督造阁」楼台上，怀里死死抱着装文家刀谱的铁匣，楼梯脚两侧列着四名执楯亲卫；
// - 第一波清完后，江浪涌来令楼船微微一歪，周默顺着倾斜的木舷梯步步小心地走下甲板；
// - 刚踏上主甲板，四名执楯亲卫立刻跨步上前举盾合围挡在他身前，周默缩在盾阵后面探头张望——「他躲在别人后面」；
// - 首次 4.55s / 重进 1.70s，纯前向 FK + 零倒走 + 零硬切平滑跟拍；二阶段沉船时由 hiddenForShift 整体退场绝不悬空。
import { reachForProp } from './propContact';
import { plantStance } from '../foes/stageRig';
import { supportStride } from '../captivePose';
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

// wl_flagship (21×19, MAP_CELL=1.96): main flagship center X = -7.84, bow Z ∈ [-16.66, -0.98], B = (-7.84, -11.76)
export const ZHOUMO_PAVILION_POS: readonly [number, number, number] = [-7.84, 2.10, -14.20];
export const ZHOUMO_STAIR_TOP: readonly [number, number, number] = [-7.84, 2.10, -13.15];
export const ZHOUMO_DECK_POS: readonly [number, number, number] = [-7.84, 0.0, -9.25];

interface GuardSlot {
  actor: BattleActor;
  idlePos: [number, number];
  ringPos: [number, number];
  idleYaw: number;
  ringYaw: number;
  pos: THREE.Vector3;
}

/** 装文家刀谱的铁匣（黑铁包角 + 黄铜锁扣 + 朱红封条） */
function buildIronManualBox(): THREE.Group {
  const w = new VoxWorld(0.055, true);
  // 黑铁匣体
  w.box(-4, -2, -2, 4, 2, 2, 0x262c34);
  w.box(-4, 2, -2, 4, 3, 2, 0x363e48);
  // 四角黄铜包边与前锁扣
  for (const sx of [-4, 4]) {
    w.box(sx, -2, -2, sx, 3, 2, 0xb88c3c);
  }
  w.box(-1, 0, 2, 1, 2, 2, 0xe2b852);
  // 中央朱红封签
  w.box(-1, 3, -1, 1, 3, 1, 0xc82820);
  const g = buildVoxGroup(w, true);
  g.name = 'zhoumoIronManualBox';
  return g;
}

/** 主楼船北首高层「督造阁」楼台 + 宽木舷梯 + 暖色船灯与朱红旌旗（纯横平竖直体素） */
function buildFlagshipPavilionStage(): {
  group: THREE.Group;
  tiltPivot: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = 'zhoumoFlagshipIntroStage';

  // 以主楼船中轴 (-7.84, 0, -13.6) 为摇摆支点，表现江浪涌来时船楼微微一歪！
  const tiltPivot = new THREE.Group();
  tiltPivot.position.set(ZHOUMO_PAVILION_POS[0], 0, -13.60);
  group.add(tiltPivot);

  const w = new VoxWorld(0.14, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };

  const WD0 = 0x342419; // 深桐油船木
  const WD1 = 0x5c3f29; // 中暖船板
  const WD2 = 0x86613e; // 浅暖栏杆与踏步面
  const RED0 = 0x98201a;
  const RED1 = 0xc82e24;
  const IRON = 0x3a424c;
  const GOLD = 0xd8a842;
  const LANTERN = 0xffd258;

  // 1. 督造阁底座舱壁（局部 z = -19..+3 => 世界 z = -16.26..-13.18，顶面 y = 14 => 2.10m！）
  bx(-24, 0, -19, 24, 13, 2, WD0);
  bx(-25, 13, -20, 25, 14, 3, WD1); // 宽敞阁台主地板 (y = 2.10m)
  bx(-24, 14, -19, 24, 14, 2, WD2);
  // 下层船舱木格窗（透露暖灯，一眼读出「顶层楼阁」）
  for (const wx of [-17, -9, 9, 17]) {
    bx(wx - 2, 5, 2, wx + 2, 10, 3, LANTERN, 1);
    bx(wx - 3, 4, 3, wx + 3, 4, 3, WD2);
    bx(wx - 3, 11, 3, wx + 3, 11, 3, WD2);
  }
  // 舱底铁箍加固带
  bx(-25, 1, -19, 25, 2, 3, IRON);
  bx(-25, 12, -20, 25, 12, 3, RED0);

  // 2. 督造阁二层朱柱、围栏与半敞飞檐顶棚（留足南向正面视野，周默站在中间清晰无遮挡！）
  for (const px of [-22, -10, 10, 22]) {
    bx(px - 1, 15, -18, px + 1, 36, -16, RED0);
    bx(px - 1, 15, 0, px + 1, 34, 2, RED1);
    bx(px - 1, 15, 0, px + 1, 17, 2, GOLD);
  }
  // 南侧左右护栏（中间 -7..+7 留出宽阔楼梯口！）
  bx(-24, 15, 2, -8, 19, 3, RED0);
  bx(-24, 20, 2, -8, 20, 3, WD2);
  bx(8, 15, 2, 24, 19, 3, RED0);
  bx(8, 20, 2, 24, 20, 3, WD2);
  // 东西两侧护栏
  bx(-25, 15, -19, -24, 20, 3, RED0);
  bx(24, 15, -19, 25, 20, 3, RED0);
  // 后背朱漆木屏（衬亮周默轮廓）
  bx(-23, 15, -19, 23, 34, -18, WD0);
  bx(-18, 18, -18, 18, 30, -17, RED0);
  bx(-8, 21, -17, 8, 27, -17, GOLD); // 督造匾额金框
  // 阁顶重檐木棚
  bx(-27, 35, -21, 27, 37, 4, WD0);
  bx(-25, 38, -19, 25, 40, 2, WD1);
  bx(-27, 35, 3, 27, 36, 4, RED1);

  // 阁前双挂暖黄船灯（为周默与铁匣打上暖黄高光）
  for (const lx of [-10, 10]) {
    bx(lx - 1, 28, 3, lx + 1, 32, 5, LANTERN, 1);
    bx(lx - 1, 33, 3, lx + 1, 34, 5, WD0);
    bx(lx - 1, 27, 3, lx + 1, 27, 5, WD0);
  }

  // 3. 宽木舷梯（从局部 z = +3, y = 14 逐级斜下至局部 z = +29, y = 0 => 世界 z = -13.18..-9.54，8 级横平竖直宽木阶！）
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const z0 = 3 + i * 3;
    const z1 = z0 + 3;
    const topY = Math.max(0, 14 - Math.round(((i + 1) / steps) * 14));
    bx(-7, 0, z0, 7, topY, z1, WD0);
    bx(-7, topY, z0, 7, topY, z1, i % 2 === 0 ? WD2 : WD1);
    // 两侧阶梯护栏桩
    bx(-8, topY, z0, -7, topY + 5, z0 + 1, RED0);
    bx(7, topY, z0, 8, topY + 5, z0 + 1, RED0);
    bx(-8, topY + 5, z0, -7, topY + 5, z1, WD2);
    bx(7, topY + 5, z0, 8, topY + 5, z1, WD2);
  }

  const pavMesh = buildVoxGroup(w, true);
  tiltPivot.add(pavMesh);

  return { group, tiltPivot };
}

// ------------------------------------------------------------------ 纯 FK 姿态：抱匣观望 → 船歪稳身 → 沿舷梯步步走下 → 亲卫盾后探头
function poseZhouMoHoldBox(a: BattleActor, t: number, sway = 0, walk = 0) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, sway * 0.45);
  const br = Math.sin(t * 2.4) * 0.02;
  const stride = smooth(walk / .2) * smooth((1 - walk) / .2);
  const phase = walk * Math.PI * 2;
  const weight = Math.sin(phase) * stride;
  mov(b.hips, .036 * weight, -.02 + br - .026 * Math.abs(weight), 0);
  rot(b.spine, 0.08, sway * 0.3, 0);
  rot(b.chest, 0.06, -sway * 0.2, 0);
  rot(b.head, 0.14, Math.sin(t * 1.1) * 0.14, 0); // 微微探头往下张望
  // 双臂屈肘紧抱胸前铁匣
  rot(b.armL, -0.82, 0.48, 0.24);
  rot(b.foreL, -0.95, 0, 0);
  rot(b.armR, -0.82, -0.48, -0.24);
  rot(b.foreR, -0.95, 0, 0);
  rot(b.legL, -.08 + .42 * weight, .08, .06); rot(b.shinL, .16 + .48 * stride * Math.max(0, -Math.cos(phase)));
  rot(b.legR, -.06 - .42 * weight, -.08, -.06); rot(b.shinR, .14 + .48 * stride * Math.max(0, Math.cos(phase)));
  plantStance(a, .075, -.05, 1 - stride);
}

function poseZhouMoDescendStairs(a: BattleActor, stepPhase: number, sway: number) {
  const b = a.bones;
  resetPose(b);
  const s = Math.sin(stepPhase);
  const c = Math.cos(stepPhase);
  a.body.rotation.set(0.08, 0, sway * 0.55);
  mov(b.hips, .036 * s, -0.06 + Math.abs(c) * 0.04, 0);
  rot(b.spine, 0.12, -s * 0.08, sway * 0.25);
  rot(b.chest, 0.08, s * 0.06, 0);
  rot(b.head, 0.20, -s * 0.08, 0); // 边下梯边盯着脚下与刘白
  // 双臂依旧死抱铁匣不敢松手
  rot(b.armL, -0.88, 0.52, 0.22);
  rot(b.foreL, -1.02, 0, 0);
  rot(b.armR, -0.88, -0.52, -0.22);
  rot(b.foreR, -1.02, 0, 0);
  // 下楼梯真实屈膝踩步周期
  const lLift = Math.max(0, s);
  const rLift = Math.max(0, -s);
  rot(b.legL, -0.22 - lLift * 0.52, 0.05, 0.04);
  rot(b.shinL, 0.30 + lLift * 0.68);
  rot(b.footL, -0.14 * lLift);
  rot(b.legR, -0.22 - rLift * 0.52, -0.05, -0.04);
  rot(b.shinR, 0.30 + rLift * 0.68);
  rot(b.footR, -0.14 * rLift);
}

function poseZhouMoBehindShields(a: BattleActor, u: number, t: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = smooth(clamp(u, 0, 1));
  const peek = Math.sin(t * 2.8) * 0.06;
  // 略微缩肩弓背藏在盾墙之后，左手仍死护铁匣，右手前指呼喝亲卫护驾！
  mov(b.hips, 0, -.02 - .12 * k, 0);
  rot(b.spine, .12 + .06 * k, (-.14 + peek) * k, 0);
  rot(b.chest, .08 + .02 * k, 0.10 * k, 0);
  rot(b.head, .20 - .26 * k, (.16 - peek) * k, 0);
  rot(b.armL, -0.88, 0.54, 0.24);
  rot(b.foreL, -1.02, 0, 0);
  // 右臂前伸指向前方指挥盾阵
  const cmd = clamp(u * 2.2, 0, 1);
  rot(b.armR, lerp(-0.85, -1.18, smooth(cmd)), lerp(-0.48, -0.12, smooth(cmd)), -0.22);
  rot(b.foreR, lerp(-0.98, -0.28, smooth(cmd)), 0, 0);
  rot(b.legL, -0.28 * k, 0.12, 0.10); rot(b.shinL, 0.50 * k);
  rot(b.legR, -0.22 * k, -0.12, -0.10); rot(b.shinR, 0.42 * k);
  plantStance(a, .06, -.09);
}

/** 亲卫执楯手：列阵待命 → 迈步合围 → 沉肩立盾结成铁壁 */
function poseGuardShieldWall(a: BattleActor, stride: number, phase: number, braced: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  // 行进中的最后一步跟着盾面一起收住，避免停步时整个人跳回站姿。
  const s = Math.sin(phase) * stride;
  const k = smooth(braced);
  const planted = 1 - stride;
  supportStride(a, phase, stride, .45);
  mov(b.hips, 0, -.14 * k * planted, 0);
  plantStance(a, .085, .12, planted);
  rot(b.spine, lerp(.18 * k, .12, stride), .14 * k * planted - .1 * s, 0);
  rot(b.head, lerp(-.08 * k, -.06, stride), -.1 * k * planted + .065 * s, 0);
  rot(b.armL, lerp(-.55 - .63 * k, -.95, stride), lerp(.18 + .48 * k, .35, stride), .16);
  rot(b.foreL, lerp(-.42 - .4 * k, -.75, stride));
  rot(b.armR, .24 + .04 * stride - .32 * s, -.25 + .1 * stride, lerp(-.16 - .35 * k, -.18, stride));
  rot(b.foreR, lerp(-.88, -.52, stride));
}

class ZhouMoBossIntro implements BossIntroChoreo {
  readonly bossKind = 'wl_boss' as const;
  readonly roomId = 'wl_flagship';
  readonly firstDur = 4.55;
  readonly repeatDur = 1.70;

  private stage: ReturnType<typeof buildFlagshipPavilionStage> | null = null;
  private pavSolid: Solid | null = null;
  private watcher: BattleActor | null = null;
  private boxMesh: THREE.Group | null = null;
  private guards: GuardSlot[] = [];
  private watcherT = 0;

  private ctx: BossIntroStartCtx | null = null;
  private heroPlan = { start: new THREE.Vector3(), stop: new THREE.Vector3(), walkDur: 0 };
  private rollSfxFired = false;
  private shieldOrderFired = false;
  private shieldLockFired = false;
  private bannerFired = false;
  private rollAngle = 0;

  private syncBoxToActor(a: BattleActor, show: boolean, release = 0) {
    if (!this.boxMesh) return;
    this.boxMesh.visible = show;
    if (!show) return;
    const chest = a.bones.chest;
    const anchor = chest.localToWorld(V3(.085 * release, -.13, .36));
    this.boxMesh.position.copy(this.boxMesh.parent!.worldToLocal(anchor));
    this.boxMesh.rotation.set(0.08, a.yaw, this.rollAngle * 0.45);
    reachForProp(a, 'L', this.boxMesh.localToWorld(V3(.30, -.045, -.02)));
    reachForProp(a, 'R', this.boxMesh.localToWorld(V3(-.30, -.045, -.02)), 1 - release);
  }

  mount(mctx: BossIntroMountCtx) {
    this.stage = buildFlagshipPavilionStage();
    mctx.root.add(this.stage.group);

    // 督造阁底座阻挡体（二阶段沉船由 hiddenForShift 关闭）
    this.pavSolid = mctx.solids.add({
      kind: 'cover',
      shape: 'box',
      x: ZHOUMO_PAVILION_POS[0],
      z: -14.80,
      hx: 3.4,
      hz: 1.5,
      maxY: 4.5,
      baseY: 0,
      slam: true,
    });

    this.boxMesh = buildIronManualBox();
    this.stage.group.add(this.boxMesh);

    // 4 名楼船执楯亲卫：进屋起即列守舷梯两侧，首领下梯时合围举盾挡在他身前！
    const guardSpecs: Array<{ idle: [number, number]; ring: [number, number]; idleYaw: number; ringYaw: number }> = [
      { idle: [-10.9, -11.4], ring: [-10.4, -8.93], idleYaw: 0.25, ringYaw: -0.35 },
      { idle: [-11.3, -9.6],  ring: [-9.12, -7.67], idleYaw: 0.18, ringYaw: -0.10 },
      { idle: [-4.4, -9.6],   ring: [-6.56, -7.67], idleYaw: -0.18, ringYaw: 0.10 },
      { idle: [-4.8, -11.4],  ring: [-5.28, -8.93], idleYaw: -0.25, ringYaw: 0.35 },
    ];
    this.guards = guardSpecs.map((spec, idx) => {
      const a = new BattleActor('wl_shield');
      a.root.name = `zhoumoIntroGuard_${idx}`;
      a.home.set(spec.idle[0], 0, spec.idle[1]);
      a.off.set(0, 0, 0);
      a.yaw = spec.idleYaw;
      a.root.position.copy(a.home);
      a.root.rotation.y = a.yaw;
      a.setRunning(false);
      poseGuardShieldWall(a, 0, 0, 0.25);
      this.stage!.group.add(a.root);
      return {
        actor: a,
        idlePos: spec.idle,
        ringPos: spec.ring,
        idleYaw: spec.idleYaw,
        ringYaw: spec.ringYaw,
        pos: V3(spec.idle[0], 0, spec.idle[1]),
      };
    });

    // Frame 0: 周默就在主楼船顶层督造阁，怀抱装刀谱的铁匣！
    const w = new BattleActor('wl_boss');
    w.root.name = 'zhoumoPavilionWatcher';
    w.home.set(ZHOUMO_PAVILION_POS[0], ZHOUMO_PAVILION_POS[1], ZHOUMO_PAVILION_POS[2]);
    w.off.set(0, 0, 0);
    w.yaw = 0;
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    w.setRunning(false);
    poseZhouMoHoldBox(w, 0, 0);
    this.stage.group.add(w.root);
    this.watcher = w;
    this.watcherT = 0;
    this.syncBoxToActor(w, true);
  }

  updateWatcher(dt: number, _heroPos: THREE.Vector3 | null, hiddenForShift: boolean) {
    if (this.stage) this.stage.group.visible = !hiddenForShift;
    if (this.pavSolid) this.pavSolid.on = !hiddenForShift;
    if (hiddenForShift) return;
    this.watcherT += dt;

    // 平时江面轻微涌浪晃动
    if (!this.ctx && this.stage) {
      const gentle = Math.sin(this.watcherT * 1.15) * 0.015;
      this.stage.tiltPivot.rotation.z = gentle;
      this.rollAngle = gentle;
    }

    const w = this.watcher;
    if (!w || !w.root.visible) return;
    w.home.set(ZHOUMO_PAVILION_POS[0], ZHOUMO_PAVILION_POS[1], ZHOUMO_PAVILION_POS[2]);
    w.off.set(0, 0, 0);
    w.update(dt);
    poseZhouMoHoldBox(w, this.watcherT, this.rollAngle);
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    this.syncBoxToActor(w, true);

    for (const g of this.guards) {
      if (!g.actor.root.visible) continue;
      g.actor.update(dt);
      poseGuardShieldWall(g.actor, 0, 0, 0.25);
      g.actor.root.position.copy(g.pos);
      g.actor.root.rotation.y = g.idleYaw;
    }
  }

  start(sctx: BossIntroStartCtx) {
    this.ctx = sctx;
    this.rollSfxFired = false;
    this.shieldOrderFired = false;
    this.shieldLockFired = false;
    this.bannerFired = false;
    this.rollAngle = 0;

    if (this.watcher) this.watcher.root.visible = false;
    for (const g of this.guards) {
      g.actor.root.visible = true;
      g.pos.set(g.idlePos[0], 0, g.idlePos[1]);
      g.actor.home.copy(g.pos);
      g.actor.yaw = g.idleYaw;
      g.actor.root.position.copy(g.pos);
      g.actor.root.rotation.y = g.idleYaw;
    }

    this.heroPlan = planHeroSafeStop(sctx.heroPos, [ZHOUMO_DECK_POS[0], ZHOUMO_DECK_POS[2] + 1.5], {
      repeat: sctx.repeat,
      minClearDist: 4.5,
      safeZ: -2.8,
      clampX: [-12.2, -3.4],
    });
    initHeroForIntro(
      sctx.heroActor,
      this.heroPlan.start,
      this.heroPlan.stop,
      this.heroPlan.walkDur,
      [ZHOUMO_PAVILION_POS[0], ZHOUMO_PAVILION_POS[2]],
    );

    const startP = sctx.repeat ? ZHOUMO_STAIR_TOP : ZHOUMO_PAVILION_POS;
    sctx.bossPos.set(startP[0], startP[1], startP[2]);
    sctx.bossActor.root.visible = true;
    sctx.bossActor.home.copy(sctx.bossPos);
    sctx.bossActor.off.set(0, 0, 0);
    sctx.bossActor.yaw = 0;
    sctx.bossActor.root.position.copy(sctx.bossPos);
    sctx.bossActor.root.rotation.y = 0;
    sctx.bossActor.setRunning(false);
    poseZhouMoHoldBox(sctx.bossActor, this.watcherT, 0);
    this.syncBoxToActor(sctx.bossActor, true);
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
    const tRollEnd = rep ? 0.22 : 1.05;
    const tStairsEnd = rep ? 0.92 : 2.55;
    const tShieldLock = rep ? 1.28 : 3.45;

    // 船体受江浪一歪（0.40s 起明显倾侧，随后随涌浪回摆）
    const rollStart = rep ? 0.0 : 0.35;
    const rollPeak = rep ? 0.065 : 0.095;
    if (t >= rollStart) {
      const ru = clamp((t - rollStart) / (rep ? 0.85 : 2.0), 0, 1);
      this.rollAngle = Math.sin(ru * Math.PI) * rollPeak * (1 - 0.25 * ru) + Math.sin(t * 2.2) * 0.014;
    } else {
      this.rollAngle = Math.sin(t * 1.4) * 0.015;
    }
    if (this.stage) {
      this.stage.tiltPivot.rotation.z = this.rollAngle;
    }

    ba.setRunning(false);
    let phase = 'pavilion_roll';

    if (t < tRollEnd) {
      phase = 'pavilion_roll';
      if (!this.rollSfxFired && t >= (rep ? 0.04 : 0.48)) {
        this.rollSfxFired = true;
        cue('land', 0.48);
        shake(0.08);
      }
      const u = clamp(t / Math.max(0.05, tRollEnd), 0, 1);
      // 顺着船倾迈步到舷梯口（纯前向推进）
      const z = lerp(rep ? ZHOUMO_STAIR_TOP[2] : ZHOUMO_PAVILION_POS[2], ZHOUMO_STAIR_TOP[2], smooth(u));
      const y = ZHOUMO_PAVILION_POS[1];
      bp.set(ZHOUMO_PAVILION_POS[0] - Math.sin(this.rollAngle) * y, Math.cos(this.rollAngle) * y, z);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseZhouMoHoldBox(ba, this.watcherT + t, this.rollAngle * 2.2, rep ? 0 : smooth(u));
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    } else if (t < tStairsEnd) {
      phase = 'gangway_descend';
      const u = clamp((t - tRollEnd) / Math.max(0.05, tStairsEnd - tRollEnd), 0, 1);
      const ease = smooth(u);
      const z = lerp(ZHOUMO_STAIR_TOP[2], ZHOUMO_DECK_POS[2], ease);
      // 紧贴 8 级倾斜木舷梯逐级走下，零悬空跳变
      const stairFrac = clamp((z - ZHOUMO_STAIR_TOP[2]) / (-9.54 - ZHOUMO_STAIR_TOP[2]), 0, 1);
      const y = lerp(ZHOUMO_STAIR_TOP[1], 0.0, stairFrac);
      bp.set(ZHOUMO_DECK_POS[0] - Math.sin(this.rollAngle) * y, Math.cos(this.rollAngle) * y, z);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 3.5);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseZhouMoDescendStairs(ba, ease * Math.PI * 8.0, this.rollAngle * 2.0);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    } else {
      phase = t < tShieldLock ? 'shield_encircle' : 'cower_banner';
      if (!this.shieldOrderFired) {
        this.shieldOrderFired = true;
        cue('roar', 0.42);
      }
      if (!this.shieldLockFired && t >= tShieldLock) {
        this.shieldLockFired = true;
        cue('parry', 0.78);
        shake(0.11);
        if (PADD) {
          for (const g of this.guards) {
            fxSparks(V3(g.ringPos[0], 0.95, g.ringPos[1] + 0.3), 0xffe49c, 6, 2.2, { life: 0.32 });
            fxSmoke(V3(g.ringPos[0], 0.12, g.ringPos[1]), 0x9c8872, 3, { r: 0.3, spd: 0.6, up: 0.25, s: 0.24, life: 0.45, alpha: 0.3 });
          }
        }
      }
      const u = clamp((t - tStairsEnd) / Math.max(0.05, dur - tStairsEnd), 0, 1);
      if (!this.bannerFired && t >= tShieldLock + (rep ? 0.08 : 0.20)) {
        this.bannerFired = true;
        s.onBanner();
      }
      bp.set(ZHOUMO_DECK_POS[0], 0.0, ZHOUMO_DECK_POS[2]);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 5.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseZhouMoBehindShields(ba, u, this.watcherT + t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    }

    // 同步手中铁匣（收尾退场前渐隐交给正式战斗）
    this.syncBoxToActor(ba, t < dur - 0.06, smooth((t - tStairsEnd) / .32));

    // 驱动 4 名执楯亲卫：周默下到楼梯中段起，亲卫大步跨出并在他身前合围立盾！
    const guardStart = rep ? 0.55 : 2.15;
    const guardEnd = tShieldLock;
    for (let i = 0; i < this.guards.length; i++) {
      const g = this.guards[i];
      const depart = guardStart + (rep || i === 1 || i === 2 ? 0 : .09);
      if (t < depart) {
        g.pos.set(g.idlePos[0], 0, g.idlePos[1]);
        g.actor.yaw = g.idleYaw;
        g.actor.update(dt);
        poseGuardShieldWall(g.actor, 0, 0, 0.30);
      } else if (t < guardEnd) {
        const gu = smooth(clamp((t - depart) / Math.max(0.05, guardEnd - depart), 0, 1));
        const nx = lerp(g.idlePos[0], g.ringPos[0], gu);
        const nz = lerp(g.idlePos[1], g.ringPos[1], gu);
        const wantYaw = Math.atan2(g.ringPos[0] - g.idlePos[0], g.ringPos[1] - g.idlePos[1]);
        g.pos.set(nx, 0, nz);
        g.actor.yaw = approachAngle(g.actor.yaw, gu > 0.78 ? g.ringYaw : wantYaw, dt * 8.0);
        g.actor.update(dt);
        const travel = Math.hypot(nx - g.idlePos[0], nz - g.idlePos[1]);
        const brace = smooth((gu - .73) / .27);
        const stride = smooth(gu / .11) * smooth((1 - gu) / .13);
        poseGuardShieldWall(g.actor, stride, travel * Math.PI / .60 + (i % 2) * Math.PI, .30 + .70 * brace);
        rot(g.actor.bones.handL, .80 * smooth(gu / .1) + .65 * brace, 0, 0);
      } else {
        const bu = clamp((t - guardEnd) / Math.max(0.05, dur - guardEnd), 0, 1);
        g.pos.set(g.ringPos[0], 0, g.ringPos[1]);
        g.actor.yaw = approachAngle(g.actor.yaw, g.ringYaw, dt * 7.0);
        g.actor.update(dt);
        poseGuardShieldWall(g.actor, 0, 0, 1.0);
        const catchWeight = Math.sin(Math.min(1, bu * 4) * Math.PI);
        rot(g.actor.bones.handL, 1.45 - .12 * catchWeight, 0, 0);
        mov(g.actor.bones.hips, 0, -.04 * catchWeight, 0);
        plantStance(g.actor, .085, .12);
        // 镜头拉回战斗前，装饰亲卫有序撤离，由正式第一波/亲卫机制接棒
        if (bu > 0.94) g.actor.root.visible = false;
      }
      g.actor.home.copy(g.pos);
      g.actor.root.position.copy(g.pos);
      g.actor.root.rotation.y = g.actor.yaw;
    }

    return phase;
  }

  camPose(normal: BossIntroCamPose, t: number, dur: number): BossIntroCamPose | null {
    const s = this.ctx;
    if (!s) return null;
    const bp = s.bossPos;

    // 关键帧 0（右舷低角仰拍督造阁）：周默怀抱铁匣站在红灯暖阁高处，江浪轻晃
    const k0Base = V3(-2.65, 3.65 + Math.sin(this.rollAngle) * 2.2, -7.85);
    const k0Look = V3(ZHOUMO_PAVILION_POS[0], 2.75, -14.15);
    const k0Fov = 44;

    // 关键帧 1（跟拍沿倾斜舷梯下到主甲板）
    const k1Base = V3(-2.55, 3.10, -5.15);
    const k1Look = V3(ZHOUMO_DECK_POS[0], bp.y * 0.65 + 1.05, lerp(-13.4, -9.2, smooth(clamp((t - 1.0) / 1.6, 0, 1))));
    const k1Fov = 43;

    // 关键帧 2（亲卫四面重盾锁死在他身前，周默缩在盾阵后面探头）
    const k2Base = V3(-7.35, 3.25, -2.45);
    const k2Look = V3(ZHOUMO_DECK_POS[0], 1.15, -8.45);
    const k2Fov = 42;

    if (s.repeat) {
      if (t < 0.35) {
        const p = smooth(t / 0.35);
        return { base: normal.base.clone().lerp(k1Base, p), look: normal.look.clone().lerp(k1Look, p), fov: lerp(normal.fov, k1Fov, p) };
      }
      if (t < 1.25) {
        const p = smooth((t - 0.35) / 0.90);
        return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
      }
      const p = smooth((t - 1.25) / Math.max(0.05, dur - 1.25));
      return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
    }

    if (t < 0.55) {
      const p = smooth(t / 0.55);
      return { base: normal.base.clone().lerp(k0Base, p), look: normal.look.clone().lerp(k0Look, p), fov: lerp(normal.fov, k0Fov, p) };
    }
    if (t < 2.60) {
      const p = smooth((t - 0.55) / 2.05);
      return { base: k0Base.clone().lerp(k1Base, p), look: k0Look.clone().lerp(k1Look, p), fov: lerp(k0Fov, k1Fov, p) };
    }
    if (t < 3.85) {
      const p = smooth((t - 2.60) / 1.25);
      return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
    }
    const p = smooth((t - 3.85) / Math.max(0.05, dur - 3.85));
    return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
  }

  finishImmediate() {
    const s = this.ctx;
    if (!s) return;
    if (this.watcher) this.watcher.root.visible = false;
    if (this.boxMesh) this.boxMesh.visible = false;
    if (this.stage) this.stage.tiltPivot.rotation.z = 0;
    for (const g of this.guards) g.actor.root.visible = false;
    s.heroPos.copy(this.heroPlan.stop);
    s.heroActor.home.copy(s.heroPos);
    s.heroActor.off.set(0, 0, 0);
    s.bossPos.set(ZHOUMO_DECK_POS[0], 0, ZHOUMO_DECK_POS[2]);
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
    if (this.pavSolid) {
      this.pavSolid.on = false;
      this.pavSolid = null;
    }
    if (this.watcher) {
      this.watcher.root.parent?.remove(this.watcher.root);
      this.watcher.dispose();
      this.watcher = null;
    }
    for (const g of this.guards) {
      g.actor.root.parent?.remove(g.actor.root);
      g.actor.dispose();
    }
    this.guards = [];
    this.boxMesh = null;
    disposeThreeGroup(this.stage?.group);
    this.stage = null;
    this.ctx = null;
  }
}

registerBossIntro('wl_boss', () => new ZhouMoBossIntro());
