// Task 4 #8 · 首领登场：铁镇 · 虎贲点将台（nr3_boss / nr3_boss_forge）
// - 进屋前铁镇就巍然立在北侧高耸的青石黑铁「点将台」上，两侧立着两面巨型汉军战鼓（鼓手擂鼓待命），台下石桥与校场列着四名虎贲甲兵；
// - 第一波清完后，满营擂鼓骤起，铁镇一级级沉稳踏下四级石阶——每一步靴底踏实都严丝合缝踩在一记惊雷般的重鼓点上（鼓面震颤 + 扬尘 + 镜头微震）；
// - 与此同时，台下四名虎贲重戟/百辟甲兵齐刷刷向左右两翼迈步退开，让出整片决战校场；
// - 铁镇踏抵桥头重顿虎头巨盾，号角与名牌齐出、衔接战前对白/开打；首次 4.35s / 重进 1.65s，纯前向 FK + 零倒走 + 零硬切。
import { plantStance } from '../foes/stageRig';
import * as THREE from 'three';
import { supportStride } from '../captivePose';
import { V3 } from '../../engine/world';
import { PADD } from '../../engine/particles';
import { VoxWorld } from '../../look/voxkit';
import { BattleActor } from '../../bestiary/battle';
import { resetPose } from '../../actors/rig';
import { cue } from '../../../audio/cues';
import { shake } from '../../engine/clock';
import { fxRing, fxSmoke, fxSparks } from '../../fx/fx';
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

// nr3_boss_forge (19×15, MAP_CELL=1.96): north terrace z ∈ [-12.74, -6.86], wide stone bridge cols 9..11 (x ∈ [-0.98, +4.90], center x = +1.60), southern yard z > -2.94
export const TIEZHEN_TOP_POS: readonly [number, number, number] = [1.60, 1.60, -10.10];
export const TIEZHEN_STEP_END: readonly [number, number, number] = [1.60, 0.0, -6.50];
export const TIEZHEN_LAND_POS: readonly [number, number, number] = [1.60, 0.0, -4.15];

interface GuardSlot {
  actor: BattleActor;
  startPos: [number, number];
  outPos: [number, number];
  sideSign: -1 | 1;
  pos: THREE.Vector3;
}

/** 虎贲高石点将台（y = 1.60m + 4 级宽石阶直落北桥头）+ 两侧巨型朱漆汉军战鼓 + 战旗火盆 */
function buildCommandTerraceStage(): {
  group: THREE.Group;
  drumL: THREE.Group;
  drumR: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = 'tiezhenTerraceIntroStage';

  // 1. 高石点将台与四级宽阔青石阶（纯横平竖直体素，精准对齐 x = 1.60 桥心）
  const w = new VoxWorld(0.14, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const ST0 = 0x262932; // 玄铁暗石台基
  const ST1 = 0x424856; // 枪铁青石面
  const ST2 = 0x626a7c; // 阶沿亮石边
  const GOLD = 0xc89a3c;
  const NAVY = 0x1a284e;
  const RED = 0xa8241e;
  const FIRE = 0xff9828;

  // 主台座（局部 z = -15..+6 => 世界 z = -12.2..-9.26，顶面 y = 11 => 1.60m！）
  bx(-28, 0, -15, 28, 10, 6, ST0);
  bx(-29, 10, -16, 29, 11, 7, ST1);
  bx(-28, 11, -15, 28, 11, 6, ST2);
  // 玄铁鎏金台檐护栏与两侧虎贲立柱旗杆
  bx(-29, 12, -16, 29, 15, -15, ST0);
  bx(-29, 15, -16, 29, 15, -15, GOLD);
  bx(-29, 12, 6, -12, 15, 7, ST0);
  bx(12, 12, 6, 29, 15, 7, ST0);
  bx(-29, 15, 6, -12, 15, 7, GOLD);
  bx(12, 15, 6, 29, 15, 7, GOLD);

  // 左右高耸深蓝鎏金虎贲帅旗 + 燃火青铜火盆
  for (const sx of [-24, 24]) {
    bx(sx - 1, 11, -12, sx + 1, 44, -10, 0x2b2420);
    // 大面深蓝金边虎贲帅旗
    const fx0 = sx < 0 ? sx + 1 : sx - 11;
    const fx1 = sx < 0 ? sx + 11 : sx - 1;
    bx(fx0, 26, -11, fx1, 42, -11, NAVY);
    bx(fx0, 26, -11, fx1, 27, -11, GOLD);
    bx(fx0, 41, -11, fx1, 42, -11, GOLD);
    bx(fx0 + 3, 31, -11, fx1 - 3, 37, -11, GOLD);
    // 台角火盆
    bx(sx - 3, 12, 2, sx + 3, 16, 6, ST0);
    bx(sx - 2, 17, 3, sx + 2, 19, 5, FIRE, 1);
  }

  // 4 级宽阔厚重青石阶（从局部 z = +7, y = 11 逐级下至局部 z = +26, y = 0 => 世界 z = -9.12..-6.46！）
  const stepH = [9, 6, 3, 1];
  for (let i = 0; i < 4; i++) {
    const z0 = 7 + i * 5;
    const z1 = z0 + 4;
    const h = stepH[i];
    bx(-11, 0, z0, 11, h - 1, z1, ST0);
    bx(-11, h, z0, 11, h, z1, ST2);
    // 阶侧矮石护栏
    bx(-13, 0, z0, -11, h + 3, z1, ST1);
    bx(11, 0, z0, 13, h + 3, z1, ST1);
    bx(-13, h + 3, z0, -11, h + 3, z1, GOLD);
    bx(11, h + 3, z0, 13, h + 3, z1, GOLD);
  }

  const terrace = buildVoxGroup(w, true);
  terrace.position.set(TIEZHEN_TOP_POS[0], 0, TIEZHEN_TOP_POS[2]);
  group.add(terrace);

  // 2. 两侧巨型朱漆汉军战鼓（独立子组，擂鼓时可见鼓身震弹脉动！）
  const buildWarDrum = (name: string): THREE.Group => {
    const wd = new VoxWorld(0.09, true);
    // 粗木鼓架
    wd.box(-6, 0, -4, -4, 9, 4, 0x3b2618);
    wd.box(4, 0, -4, 6, 9, 4, 0x3b2618);
    wd.box(-6, 1, -1, 6, 3, 1, 0x261a12);
    // 硕大朱红漆木鼓腹（宽 1.1m × 径 1.1m）
    wd.box(-6, 8, -6, 6, 19, 6, RED);
    wd.box(-7, 10, -5, 7, 17, 5, RED);
    wd.box(-6, 12, -7, 6, 15, 7, GOLD); // 鎏金铜鼓钉箍带
    // 朝南浅黄牛皮大鼓面（一眼认出是战鼓！）
    wd.box(-5, 9, 6, 5, 18, 7, 0xe8d4a6);
    wd.box(-3, 11, 7, 3, 16, 7, 0xd4b67c);
    const dg = buildVoxGroup(wd, true);
    dg.name = name;
    return dg;
  };

  const drumL = buildWarDrum('tiezhenWarDrumL');
  drumL.position.set(TIEZHEN_TOP_POS[0] - 2.35, 1.62, TIEZHEN_TOP_POS[2] - 0.15);
  drumL.rotation.y = 0.25;
  group.add(drumL);

  const drumR = buildWarDrum('tiezhenWarDrumR');
  drumR.position.set(TIEZHEN_TOP_POS[0] + 2.35, 1.62, TIEZHEN_TOP_POS[2] - 0.15);
  drumR.rotation.y = -0.25;
  group.add(drumR);

  return { group, drumL, drumR };
}

// ------------------------------------------------------------------ 纯 FK 姿态：高台按盾威立 → 踩鼓点一级级稳下石阶 → 桥头重顿虎盾立势
function poseTieZhenTerraceStand(a: BattleActor, t: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const br = Math.sin(t * 1.9) * 0.018;
  mov(b.hips, 0, -.025, 0);
  mov(b.chest, 0, br, 0);
  rot(b.spine, 0.02, 0, 0);
  rot(b.chest, -0.02, 0, 0);
  rot(b.head, 0.14, 0, 0); // 居高临下俯瞰校场
  // 左手稳擎虎头重盾立于身侧，右手按百辟斩马巨刀
  rot(b.handL, 1.15, 0, 0);
  rot(b.armL, -0.35, 0.22, 0.22); rot(b.foreL, -0.52, 0, 0);
  rot(b.armR, 0.24, -0.18, -0.22); rot(b.foreR, -0.58, 0, 0);
  rot(b.legL, -0.05, 0.08, 0.08); rot(b.shinL, 0.10);
  rot(b.legR, -0.05, -0.08, -0.08); rot(b.shinR, 0.10);
  plantStance(a, .08, .08);
  if (b.cape) rot(b.cape, 0.18 + 0.06 * Math.sin(t * 3.1), 0, 0);
}

function poseTieZhenHeavyMarch(a: BattleActor, stepIndex: number, stepFrac: number) {
  const b = a.bones;
  resetPose(b);
  const leftLead = (stepIndex & 1) === 0;
  // 0..0.65 抬腿重迈，0.65..1.00 重靴踩实（与鼓点 1:1 咬合，伴随微沉吸震！）
  const lift = stepFrac < 0.65 ? Math.sin((stepFrac / 0.65) * Math.PI) : 0;
  const stomp = stepFrac >= 0.65 ? Math.sin(((stepFrac - 0.65) / 0.35) * Math.PI) : 0;
  a.body.rotation.set(0.06 + 0.04 * stomp, 0, (leftLead ? 1 : -1) * 0.04 * lift);
  mov(b.hips, 0, 0.04 * lift - 0.11 * stomp, 0);
  rot(b.spine, 0.06 + 0.06 * stomp, (leftLead ? -0.10 : 0.10) * lift, 0);
  rot(b.chest, 0.02, (leftLead ? 0.08 : -0.08) * lift, 0);
  rot(b.head, 0.12 - 0.04 * stomp, 0, 0);

  const lAng = leftLead ? (-0.58 * lift - 0.18 * stomp) : (0.28 * lift - 0.12 * stomp);
  const rAng = !leftLead ? (-0.58 * lift - 0.18 * stomp) : (0.28 * lift - 0.12 * stomp);
  rot(b.legL, lAng, 0.08, 0.08); rot(b.shinL, Math.max(0.12, leftLead ? 0.78 * lift + 0.28 * stomp : 0.22 * stomp + 0.16));
  rot(b.legR, rAng, -0.08, -0.08); rot(b.shinR, Math.max(0.12, !leftLead ? 0.78 * lift + 0.28 * stomp : 0.22 * stomp + 0.16));

  // 虎头重盾稳护身左，斩马巨刀随沉重步伐微摆
  rot(b.handL, 1.15, 0, 0);
  rot(b.armL, -0.46 - 0.12 * stomp, 0.28, 0.22); rot(b.foreL, -0.62, 0, 0);
  rot(b.armR, 0.26 + (leftLead ? 0.22 : -0.22) * lift, -0.18, -0.24); rot(b.foreR, -0.58, 0, 0);
  if (b.cape) rot(b.cape, 0.30 + 0.14 * lift, 0, 0);
}

function poseTieZhenShieldSlam(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = clamp(u, 0, 1);
  // 0..0.38 提盾蓄力 → 0.38..0.62 重盾砸地/刀锋敲盾震慑 → 0.62..1.00 巍然铁壁立势
  const slam = smooth((k - .21) / .15);
  const raise = smooth(k / .21) * (1 - slam);
  const recoil = smooth((k - .34) / .07) * (1 - smooth((k - .41) / .26));
  rot(b.shL, -.25 * raise, .12 * raise, .14 * raise);
  rot(b.handL, 1.15 + .48 * raise - .2 * slam, 0, 0);
  rot(b.handR, .28 * recoil - .25 * raise, .18 * slam, 0);
  mov(b.hips, 0, -0.18 * recoil - 0.08 * slam, 0);
  rot(b.spine, 0.14 * recoil + 0.04 * slam, -0.12 * slam, 0);
  rot(b.chest, 0.06 * recoil, 0.12 * slam, 0);
  rot(b.head, -0.06 * slam, 0, 0);
  rot(b.legL, -0.26 * slam - 0.18 * recoil, 0.12, 0.12); rot(b.shinL, 0.42 * slam + 0.28 * recoil);
  rot(b.legR, 0.12 * slam - 0.12 * recoil, -0.12, -0.12); rot(b.shinR, 0.26 * slam + 0.22 * recoil);
  rot(b.armL, -.46 - .79 * raise - .17 * slam, 0.46 * slam + 0.15, 0.18); rot(b.foreL, -0.74, 0, 0);
  rot(b.armR, lerp(.26, -.44, slam) - .88 * raise, -0.32, -0.34); rot(b.foreR, -0.76, 0, 0);
  plantStance(a, .105, .115, smooth(k / .17));
  if (b.cape) rot(b.cape, 0.42 * recoil + 0.22 * slam, 0, 0);
}

/** 台上鼓手擂鼓动作（随每次鼓点挥槌猛击鼓面！） */
function poseDrummerBeat(a: BattleActor, beatPulse: number, alt: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const hit = smooth(clamp(beatPulse, 0, 1));
  const compress = hit * hit;
  mov(b.hips, .024 * alt * hit, -.04 * compress, 0);
  rot(b.spine, .08 * hit + .065 * compress, .12 * alt * hit, -.045 * alt * hit);
  rot(b.chest, .14 * hit, -.07 * alt * hit, 0);
  rot(b.head, .1 - .16 * compress, -.05 * alt * hit, 0);
  const flick = Math.sin(Math.PI * hit);
  rot(b.shL, -.15 * hit, .14 * hit, -.06 * flick);
  rot(b.shR, -.15 * hit, -.14 * hit, .06 * flick);
  rot(b.handR, -.34 * (1-hit) + .2 * flick, 0, 0);
  rot(b.handL, -.34 * (1-hit) + .2 * flick, 0, 0);
  plantStance(a, .082, .085);
  rot(b.armL, lerp(-1.55, -0.78, hit) + alt * 0.12, 0.22, 0.20); rot(b.foreL, -0.68, 0, 0);
  rot(b.armR, lerp(-1.45, -0.72, hit) - alt * 0.12, -0.22, -0.20); rot(b.foreR, -0.68, 0, 0);
}

/** 虎贲兵列阵与退开让场（纯前向齐步，零倒走！） */
function poseTigerGuard(a: BattleActor, marching: boolean, phase: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  if (marching) {
    const s = Math.sin(phase);
    supportStride(a, phase, 1, 0.52);
    rot(b.spine, 0.08, -s * 0.08, 0);
    rot(b.chest, .035, .09 * s, .035 * s);
    rot(b.head, -0.05, s * 0.06, 0);
    rot(b.armL, -s * 0.28 + 0.18, 0.12, 0.14); rot(b.foreL, -0.55);
    rot(b.armR, -0.35, -0.16, -0.18); rot(b.foreR, -0.72);
  } else {
    // 肃立持戟礼让
    rot(b.armL, 0.14, 0.12, 0.14); rot(b.foreL, -0.45);
    rot(b.armR, -0.42, -0.18, -0.18); rot(b.foreR, -0.78);
    rot(b.legL, -0.04, 0.06, 0.06); rot(b.shinL, 0.08);
    rot(b.legR, -0.04, -0.06, -0.06); rot(b.shinR, 0.08);
    plantStance(a, .035, .075);
  }
}

export class TieZhenBossIntro implements BossIntroChoreo {
  static readonly stages = new WeakMap<THREE.Object3D, TieZhenBossIntro>();
  readonly bossKind = 'nr3_boss' as const;
  readonly roomId = 'nr3_boss_forge';
  readonly firstDur = 4.35;
  readonly repeatDur = 1.65;

  private stage: ReturnType<typeof buildCommandTerraceStage> | null = null;
  private terraceSolid: Solid | null = null;
  private watcher: BattleActor | null = null;
  private drummers: BattleActor[] = [];
  private mallets: THREE.Group[] = [];
  private guards: GuardSlot[] = [];
  private watcherT = 0;

  private ctx: BossIntroStartCtx | null = null;
  private heroPlan = { start: new THREE.Vector3(), stop: new THREE.Vector3(), walkDur: 0 };
  private drumPulse = 0;
  private drumBeatsFired = 0;
  private slamFired = false;
  private bannerFired = false;

  private pulseDrum(intensity: number, pos?: THREE.Vector3) {
    this.drumPulse = 1.0;
    cue('boom', intensity);
    cue('wallSlam', intensity * 0.78);
    shake(0.10 + intensity * 0.08);
    if (PADD && this.stage) {
      fxRing(this.stage.drumL.position.clone().add(V3(0, 1.0, 0.6)), 0xffcf6e, 1.8, { life: 0.42, width: 0.07, bright: 1.3 });
      fxRing(this.stage.drumR.position.clone().add(V3(0, 1.0, 0.6)), 0xffcf6e, 1.8, { life: 0.42, width: 0.07, bright: 1.3 });
      if (pos) {
        fxSmoke(pos.clone().add(V3(0, 0.10, 0)), 0x9aa4b4, 5, { r: 0.42, spd: 1.2, up: 0.30, s: 0.28, life: 0.48, alpha: 0.38 });
      }
    }
  }

  /** 冲锋的预备、锁向和发力三拍与开场共用两位鼓手。 */
  chargeBeat(beat: number) {
    this.drumPulse = 1;
    cue('boom', .42 + .19 * beat);
    if (this.stage && PADD) for (const drum of [this.stage.drumL, this.stage.drumR]) {
      fxRing(drum.position.clone().add(V3(0, 1.1, .65)), 0xffc966, 1.45, { life: .26, width: .08 });
    }
  }

  mount(mctx: BossIntroMountCtx, battleOnly = false) {
    TieZhenBossIntro.stages.set(mctx.root, this);
    this.stage = buildCommandTerraceStage();
    mctx.root.add(this.stage.group);

    this.terraceSolid = mctx.solids.add({
      kind: 'cover',
      shape: 'box',
      x: TIEZHEN_TOP_POS[0],
      z: -10.80,
      hx: 3.8,
      hz: 1.5,
      maxY: 4.5,
      baseY: 0,
      slam: true,
    });

    // 2 名点将台鼓手（立在两面巨鼓后方，擂鼓与铁镇步伐 1:1 同拍！）
    this.drummers = ([-1, 1] as const).map((s, idx) => {
      const d = new BattleActor('nr_baipi');
      d.root.name = `tiezhenDrummer_${idx}`;
      d.home.set(TIEZHEN_TOP_POS[0] + s * 2.55, 1.60, TIEZHEN_TOP_POS[2] - 1.77);
      d.off.set(0, 0, 0);
      d.yaw = -s * 0.20;
      d.root.position.copy(d.home);
      d.root.rotation.y = d.yaw;
      d.setRunning(false);
      // 专用鼓槌挂在双手，去掉原兵种手中的制式刀，留足回槌距离。
      for (const side of ['L', 'R'] as const) {
        const kit = d.bones[side === 'R' ? 'weapon' : 'offhand'];
        if (kit) kit.visible = false;
        const drumstick = new VoxWorld(.028, true);
        drumstick.box(-1, -13, -1, 0, 0, 0, 0x6d3e24);
        drumstick.box(-2, -14, -2, 1, -11, 1, 0xb0371c);
        drumstick.box(-2, -13, -2, 1, -13, 1, 0xe4b157);
        const mallet = buildVoxGroup(drumstick);
        d.bones['hand' + side].add(mallet);
        this.mallets.push(mallet);
      }
      poseDrummerBeat(d, 0, s);
      this.stage!.group.add(d.root);
      return d;
    });

    if (battleOnly) return;

    // 4 名台下虎贲甲兵（开场列阵挡于南桥头校场，随铁镇下阶齐步退向东西两翼让出场地！）
    const gSpecs: Array<{ kind: 'nr_halberd' | 'nr_baipi'; start: [number, number]; out: [number, number]; s: -1 | 1 }> = [
      { kind: 'nr_halberd', start: [-0.25, -2.55], out: [-5.85, -1.80], s: -1 },
      { kind: 'nr_baipi',   start: [-0.95, -0.85], out: [-6.60,  0.40], s: -1 },
      { kind: 'nr_halberd', start: [ 3.45, -2.55], out: [ 8.85, -1.80], s:  1 },
      { kind: 'nr_baipi',   start: [ 4.15, -0.85], out: [ 9.55,  0.40], s:  1 },
    ];
    this.guards = gSpecs.map((sp, i) => {
      const a = new BattleActor(sp.kind);
      a.root.name = `tiezhenGuard_${i}`;
      const pos = V3(sp.start[0], 0, sp.start[1]);
      a.home.copy(pos);
      a.off.set(0, 0, 0);
      a.yaw = 0;
      a.root.position.copy(pos);
      a.root.rotation.y = 0;
      a.setRunning(false);
      poseTigerGuard(a, false, 0);
      this.stage!.group.add(a.root);
      return { actor: a, startPos: sp.start, outPos: sp.out, sideSign: sp.s, pos };
    });

    // Frame 0: 铁镇巍然立于虎贲点将台高处俯视全场！
    const w = new BattleActor('nr3_boss');
    w.root.name = 'tiezhenTerraceWatcher';
    w.home.set(TIEZHEN_TOP_POS[0], TIEZHEN_TOP_POS[1], TIEZHEN_TOP_POS[2]);
    w.off.set(0, 0, 0);
    w.yaw = 0;
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    w.setRunning(false);
    poseTieZhenTerraceStand(w, 0);
    this.stage.group.add(w.root);
    this.watcher = w;
    this.watcherT = 0;
  }

  updateWatcher(dt: number, _heroPos: THREE.Vector3 | null, hiddenForShift: boolean) {
    if (this.stage) this.stage.group.visible = !hiddenForShift;
    if (this.terraceSolid) this.terraceSolid.on = !hiddenForShift;
    if (hiddenForShift) return;
    this.watcherT += dt;
    this.drumPulse = Math.max(0, this.drumPulse - dt * 4.8);
    const idlePulse = this.watcher?.root.visible ? Math.max(0, Math.sin(this.watcherT * 3.8)) * .4 : 0;
    const pulse = Math.max(idlePulse, this.drumPulse);
    if (this.stage) for (const drum of [this.stage.drumL, this.stage.drumR]) {
      drum.scale.set(1 + pulse * .045, 1 + pulse * .045, 1 - pulse * .06);
    }
    for (let i = 0; i < this.drummers.length; i++) {
      const d = this.drummers[i];
      d.update(dt);
      poseDrummerBeat(d, pulse, i === 0 ? -1 : 1);
      d.root.position.copy(d.home);
      d.root.rotation.y = d.yaw;
    }
    const w = this.watcher;
    if (!w || !w.root.visible) return;
    w.home.set(TIEZHEN_TOP_POS[0], TIEZHEN_TOP_POS[1], TIEZHEN_TOP_POS[2]);
    w.off.set(0, 0, 0);
    w.update(dt);
    poseTieZhenTerraceStand(w, this.watcherT);
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    for (const g of this.guards) {
      if (!g.actor.root.visible) continue;
      g.actor.update(dt);
      poseTigerGuard(g.actor, false, 0);
      g.actor.root.position.copy(g.pos);
      g.actor.root.rotation.y = 0;
    }
  }

  start(sctx: BossIntroStartCtx) {
    this.ctx = sctx;
    this.drumPulse = 0;
    this.drumBeatsFired = 0;
    this.slamFired = false;
    this.bannerFired = false;

    if (this.watcher) this.watcher.root.visible = false;
    for (const g of this.guards) {
      g.actor.root.visible = true;
      g.pos.set(g.startPos[0], 0, g.startPos[1]);
      g.actor.home.copy(g.pos);
      g.actor.yaw = 0;
      g.actor.root.position.copy(g.pos);
      g.actor.root.rotation.y = 0;
    }

    this.heroPlan = planHeroSafeStop(sctx.heroPos, [TIEZHEN_LAND_POS[0], TIEZHEN_LAND_POS[2]], {
      repeat: sctx.repeat,
      minClearDist: 4.5,
      safeZ: 2.2,
      clampX: [-3.5, 6.5],
    });
    initHeroForIntro(
      sctx.heroActor,
      this.heroPlan.start,
      this.heroPlan.stop,
      this.heroPlan.walkDur,
      [TIEZHEN_TOP_POS[0], TIEZHEN_TOP_POS[2]],
    );

    const startY = sctx.repeat ? 0.80 : TIEZHEN_TOP_POS[1];
    const startZ = sctx.repeat ? -8.10 : TIEZHEN_TOP_POS[2];
    sctx.bossPos.set(TIEZHEN_TOP_POS[0], startY, startZ);
    sctx.bossActor.root.visible = true;
    sctx.bossActor.home.copy(sctx.bossPos);
    sctx.bossActor.off.set(0, 0, 0);
    sctx.bossActor.yaw = 0;
    sctx.bossActor.root.position.copy(sctx.bossPos);
    sctx.bossActor.root.rotation.y = 0;
    sctx.bossActor.setRunning(false);
    poseTieZhenTerraceStand(sctx.bossActor, this.watcherT);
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
    const tDrumOpenEnd = rep ? 0.14 : 0.88;
    const tStepsEnd = rep ? 1.05 : 3.12;

    // 鼓面震弹衰减
    this.drumPulse = Math.max(0, this.drumPulse - dt * 4.5);
    if (this.stage) {
      const sc = 1.0 + this.drumPulse * 0.08;
      this.stage.drumL.scale.set(sc, sc, 1.0 - this.drumPulse * 0.06);
      this.stage.drumR.scale.set(sc, sc, 1.0 - this.drumPulse * 0.06);
    }
    for (let i = 0; i < this.drummers.length; i++) {
      const d = this.drummers[i];
      d.update(dt);
      poseDrummerBeat(d, this.drumPulse, i === 0 ? -1 : 1);
      d.root.position.copy(d.home);
      d.root.rotation.y = d.yaw;
    }

    // The four 0.7 m treads end well before the confrontation point.
    // Give the bridge its own strides and use the same contact times for the drums.
    const strideCount = rep ? 3 : 7;
    const strideTime = (tStepsEnd - tDrumOpenEnd) / strideCount;
    const beatSchedule = rep
      ? [0.06, 0.42, 0.80]
      : [0.22, 0.66, ...Array.from({ length: strideCount }, (_, i) => tDrumOpenEnd + strideTime * (i + 0.68))];
    while (this.drumBeatsFired < beatSchedule.length && t >= beatSchedule[this.drumBeatsFired]) {
      const idx = this.drumBeatsFired;
      this.drumBeatsFired++;
      const vol = 0.72 + Math.min(0.28, idx * 0.05);
      this.pulseDrum(vol, idx >= 2 ? bp : undefined);
    }

    // 台下四名虎贲甲兵随铁镇下阶齐步向东西两翼退开让出校场（纯前向转体阔步，零倒走！）
    const guardStart = rep ? 0.18 : 1.15;
    const guardEnd = rep ? 1.15 : 3.05;
    for (let i = 0; i < this.guards.length; i++) {
      const g = this.guards[i];
      if (t < guardStart) {
        g.pos.set(g.startPos[0], 0, g.startPos[1]);
        g.actor.yaw = 0;
        g.actor.update(dt);
        poseTigerGuard(g.actor, false, 0);
      } else if (t < guardEnd) {
        const gu = smooth(clamp((t - guardStart) / Math.max(0.05, guardEnd - guardStart), 0, 1));
        const nx = lerp(g.startPos[0], g.outPos[0], gu);
        const nz = lerp(g.startPos[1], g.outPos[1], gu);
        const walkYaw = Math.atan2(g.outPos[0] - g.startPos[0], g.outPos[1] - g.startPos[1]);
        const saluteYaw = g.sideSign < 0 ? Math.PI * 0.35 : -Math.PI * 0.35;
        g.pos.set(nx, 0, nz);
        g.actor.yaw = approachAngle(g.actor.yaw, gu > 0.82 ? saluteYaw : walkYaw, dt * 8.5);
        g.actor.update(dt);
        const stride = Math.hypot(nx - g.startPos[0], nz - g.startPos[1]);
        poseTigerGuard(g.actor, gu < .98, stride * Math.PI / .89);
        // 先回望再立定，末步向外侧点地，避免最后一米站姿平移。
        const turn = smooth((gu - .77) / .22);
        rot(g.actor.bones.head, .045, -g.sideSign * .42 * Math.sin(turn * Math.PI), 0);
      } else {
        const su = clamp((t - guardEnd) / Math.max(0.05, dur - guardEnd), 0, 1);
        g.pos.set(g.outPos[0], 0, g.outPos[1]);
        g.actor.yaw = approachAngle(g.actor.yaw, g.sideSign < 0 ? Math.PI * 0.35 : -Math.PI * 0.35, dt * 6.0);
        g.actor.update(dt);
        poseTigerGuard(g.actor, false, 0);
        if (su > .82 && g.actor.root.visible) {
          if (PADD) fxSmoke(g.pos.clone().setY(.6), 0x676277, 8, { r: .46, spd: .85, up: .4, s: .48, life: .52, alpha: .45 });
          g.actor.root.visible = false;
        }
      }
      g.actor.home.copy(g.pos);
      g.actor.root.position.copy(g.pos);
      g.actor.root.rotation.y = g.actor.yaw;
    }

    ba.setRunning(false);
    let phase = 'terrace_drums';

    if (t < tDrumOpenEnd) {
      phase = 'terrace_drums';
      bp.set(TIEZHEN_TOP_POS[0], rep ? 0.80 : TIEZHEN_TOP_POS[1], rep ? -8.10 : TIEZHEN_TOP_POS[2]);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseTieZhenTerraceStand(ba, this.watcherT + t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = 0;
    } else if (t < tStepsEnd) {
      phase = 'descend_steps';
      const u = clamp((t - tDrumOpenEnd) / Math.max(0.05, tStepsEnd - tDrumOpenEnd), 0, 1);
      const stepFloat = u * strideCount;
      const stepIdx = Math.min(strideCount - 1, Math.floor(stepFloat));
      const stepFrac = stepFloat - stepIdx;
      const stepMove = smooth(clamp(stepFrac / 0.68, 0, 1));
      const zs = rep ? [-8.10, -7.12, -5.71, TIEZHEN_LAND_POS[2]]
        : [TIEZHEN_TOP_POS[2], -8.76, -8.10, -7.40, -6.70, -5.85, -5.0, TIEZHEN_LAND_POS[2]];
      const ys = rep ? [0.80, 0.42, 0, 0] : [TIEZHEN_TOP_POS[1], 1.33, 0.91, 0.49, 0.21, 0, 0, 0];
      const z = lerp(zs[stepIdx], zs[stepIdx + 1], stepMove);
      const y = lerp(ys[stepIdx], ys[stepIdx + 1], smooth((stepFrac - 0.19) / 0.49));
      bp.set(TIEZHEN_LAND_POS[0], y, z);
      ba.yaw = approachAngle(ba.yaw, 0, dt * 4.5);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseTieZhenHeavyMarch(ba, stepIdx, stepFrac);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    } else {
      phase = 'shield_banner';
      const u = clamp((t - tStepsEnd) / Math.max(0.05, dur - tStepsEnd), 0, 1);
      if (!this.slamFired && u >= 0.36) {
        this.slamFired = true;
        this.pulseDrum(1.0, bp);
        cue('warHorn', 0.85);
        cue('parry', 0.90);
        if (PADD) {
          fxRing(V3(TIEZHEN_LAND_POS[0], 0.10, TIEZHEN_LAND_POS[2]), 0xffc856, 3.6, { life: 0.72, width: 0.14, bright: 1.5 });
          fxSparks(V3(TIEZHEN_LAND_POS[0], 1.05, TIEZHEN_LAND_POS[2] + 0.4), 0xffe49c, 16, 4.5, { life: 0.42 });
        }
      }
      if (!this.bannerFired && u >= 0.42) {
        this.bannerFired = true;
        s.onBanner();
      }
      bp.set(TIEZHEN_LAND_POS[0], 0.0, TIEZHEN_LAND_POS[2]);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 5.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseTieZhenShieldSlam(ba, u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    }

    return phase;
  }

  camPose(normal: BossIntroCamPose, t: number, dur: number): BossIntroCamPose | null {
    const s = this.ctx;
    if (!s) return null;
    const bp = s.bossPos;

    // 关键帧 0（东侧低角仰拍点将台）：满营战鼓、帅旗火盆、高台铁镇与下方虎贲兵全入画
    const k0Base = V3(3.34, 2.95, -2.06);
    const k0Look = V3(TIEZHEN_TOP_POS[0], 2.25, -9.85);
    const k0Fov = 46;

    // 关键帧 1（跟拍一级级踩鼓走下石阶 + 两侧虎贲甲兵退开让场）
    const k1Base = V3(3.72, 1.58, .98);
    const k1Look = V3(TIEZHEN_LAND_POS[0], bp.y * 0.65 + 1.15, lerp(-9.4, -4.5, smooth(clamp((t - 0.85) / 2.2, 0, 1))));
    const k1Fov = 44;

    // 关键帧 2（桥头重顿虎头巨盾 + 名牌定格，后景仍见雄伟点将台与战鼓）
    const k2Base = V3(2.1, 1.02, .92);
    const k2Look = V3(TIEZHEN_LAND_POS[0], 1.25, -4.45);
    const k2Fov = 43;

    if (s.repeat) {
      if (t < 0.30) {
        const p = smooth(t / 0.30);
        return { base: normal.base.clone().lerp(k1Base, p), look: normal.look.clone().lerp(k1Look, p), fov: lerp(normal.fov, k1Fov, p) };
      }
      if (t < 1.15) {
        const p = smooth((t - 0.30) / 0.85);
        return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
      }
      const p = smooth((t - 1.15) / Math.max(0.05, dur - 1.15));
      return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
    }

    if (t < 0.50) {
      const p = smooth(t / 0.50);
      return { base: normal.base.clone().lerp(k0Base, p), look: normal.look.clone().lerp(k0Look, p), fov: lerp(normal.fov, k0Fov, p) };
    }
    if (t < 3.05) {
      const p = smooth((t - 0.50) / 2.55);
      return { base: k0Base.clone().lerp(k1Base, p), look: k0Look.clone().lerp(k1Look, p), fov: lerp(k0Fov, k1Fov, p) };
    }
    if (t < 3.75) {
      const p = smooth((t - 3.05) / 0.70);
      return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
    }
    const p = smooth((t - 3.75) / Math.max(0.05, dur - 3.75));
    return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
  }

  finishImmediate() {
    const s = this.ctx;
    if (!s) return;
    if (this.watcher) this.watcher.root.visible = false;
    for (const g of this.guards) g.actor.root.visible = false;
    if (this.stage) {
      this.stage.drumL.scale.set(1, 1, 1);
      this.stage.drumR.scale.set(1, 1, 1);
    }
    s.heroPos.copy(this.heroPlan.stop);
    s.heroActor.home.copy(s.heroPos);
    s.heroActor.off.set(0, 0, 0);
    s.bossPos.set(TIEZHEN_LAND_POS[0], 0, TIEZHEN_LAND_POS[2]);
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
    if (this.stage?.group.parent) TieZhenBossIntro.stages.delete(this.stage.group.parent);
    if (this.terraceSolid) {
      this.terraceSolid.on = false;
      this.terraceSolid = null;
    }
    if (this.watcher) {
      this.watcher.root.parent?.remove(this.watcher.root);
      this.watcher.dispose();
      this.watcher = null;
    }
    for (const mallet of this.mallets) disposeThreeGroup(mallet);
    this.mallets = [];
    for (const d of this.drummers) {
      d.root.parent?.remove(d.root);
      d.dispose();
    }
    this.drummers = [];
    for (const g of this.guards) {
      g.actor.root.parent?.remove(g.actor.root);
      g.actor.dispose();
    }
    this.guards = [];
    disposeThreeGroup(this.stage?.group);
    this.stage = null;
    this.ctx = null;
  }
}

registerBossIntro('nr3_boss', () => new TieZhenBossIntro());
