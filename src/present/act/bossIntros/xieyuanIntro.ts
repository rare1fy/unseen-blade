// Task 4 #9 · 首领登场：谢渊 · 函谷玄台（nr4_boss / nr4_boss_board）
// - 进屋前谢渊就背对刘白立在玄台高处的玄石棋台前，凝神俯看残局，玄台四周八盏青铜宫灯此刻全都熄灭在冷雪黑夜里；
// - 第一波清完后，他从容抬手将一枚黑子脆响落上棋盘（一声清脆落子声 + 金色声纹荡开）；
// - 随着落子，玄台四周八盏青铜宫灯自北向南一盏接一盏轰然点亮（连成一圈暖金灯阵，并常驻一阶段战场，直接接上二阶段「他亲手灭灯暗棋」的因果）；
// - 直到第八盏灯彻底燃起，谢渊才不疾不徐转过身来，步下三阶玄石台阶直面刘白，名牌亮起、开打；
// - 首次 4.55s / 重进 1.70s，纯前向 FK + 零倒走 + 零单帧大转身 + 零硬切平滑跟拍。
import { reachForProp } from './propContact';
import { plantStance } from '../foes/stageRig';
import * as THREE from 'three';
import { V3 } from '../../engine/world';
import { PADD } from '../../engine/particles';
import { VoxWorld } from '../../look/voxkit';
import { BattleActor } from '../../bestiary/battle';
import { resetPose } from '../../actors/rig';
import { cue } from '../../../audio/cues';
import { fxRing, fxEmbers, fxFlare } from '../../fx/fx';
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

// nr4_boss_board (19×15, MAP_CELL=1.96): B=(0, -9.80), S=(0, +7.84), vast inlaid Han-Wei Go terrace
export const XIEYUAN_DAIS_POS: readonly [number, number, number] = [0.0, 0.84, -10.25];
export const XIEYUAN_BOARD_POS: readonly [number, number, number] = [0.0, 0.84, -11.15];
export const XIEYUAN_STAND_POS: readonly [number, number, number] = [0.0, 0.0, -6.85];

interface TerraceLamp {
  pos: [number, number];
  flame: THREE.Group;
  pool: THREE.Group;
  lit: boolean;
}

/** 函谷玄台高石棋台（y = 0.84m + 3 级宽玄石阶）+ 汉魏围棋石案 + 四周八盏可依次点亮的青铜宫灯 */
function buildHanguChessStage(): {
  group: THREE.Group;
  placedStone: THREE.Mesh;
  lamps: TerraceLamp[];
  warmLightN: THREE.PointLight;
  warmLightS: THREE.PointLight;
} {
  const group = new THREE.Group();
  group.name = 'xieyuanHanguIntroStage';

  // 1. 玄石棋台（顶面 y = 6 => 0.84m）与三阶玄石宽阶（局部 z = +7..+21 => 世界 z = -9.27..-7.31）
  const w = new VoxWorld(0.14, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const OBS0 = 0x1a1e28; // 深玄青石基座
  const OBS1 = 0x2b3242; // 棋台石面
  const OBS2 = 0x454f64; // 阶沿亮石棱
  const GOLD = 0xc6a24e; // 古铜金嵌线
  const SNOW = 0xc8d8ee; // 边角覆雪

  // 主玄台座 (局部 z = -12..+7 => 世界 z = -11.93..-9.27，高 y = 0..5 => 0.84m)
  bx(-22, 0, -12, 22, 4, 7, OBS0);
  bx(-23, 5, -13, 23, 5, 8, OBS1);
  bx(-22, 5, -12, 22, 5, -12, GOLD);
  bx(-22, 5, 7, -10, 5, 7, GOLD);
  bx(10, 5, 7, 22, 5, 7, GOLD);
  // 台角薄积雪
  bx(-22, 6, -12, -16, 6, -8, SNOW);
  bx(16, 6, -12, 22, 6, -8, SNOW);

  // 3 级宽玄石台阶（直下至 y = 0）
  const stepH = [4, 2, 1];
  for (let i = 0; i < 3; i++) {
    const z0 = 8 + i * 4;
    const z1 = z0 + 3;
    const h = stepH[i];
    bx(-10, 0, z0, 10, h - 1, z1, OBS0);
    bx(-10, h, z0, 10, h, z1, OBS2);
    bx(-11, 0, z0, -10, h + 1, z1, GOLD);
    bx(10, 0, z0, 11, h + 1, z1, GOLD);
  }

  const dais = buildVoxGroup(w, true);
  dais.position.set(XIEYUAN_DAIS_POS[0], 0, XIEYUAN_DAIS_POS[2]);
  group.add(dais);

  // 2. 玄台高处汉魏围棋石案（位于 (0, 0.84, -11.15)，案面高 0.78m，自带清晰棋格与已落黑白残局！）
  const wb = new VoxWorld(0.055, true);
  const bxb = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    wb.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  // 玄黑石案底座
  bxb(-11, 0, -7, 11, 1, 7, 0x181a24);
  bxb(-9, 2, -5, -7, 11, 5, 0x222634);
  bxb(7, 2, -5, 9, 11, 5, 0x222634);
  bxb(-11, 12, -8, 11, 13, 8, 0x1d202c);
  // 温润楸木棋盘面（1.0m × 0.85m，清晰可辨！）
  bxb(-8, 14, -6, 8, 14, 6, 0xc8a462);
  bxb(-8, 14, -6, 8, 14, -6, 0x6c5228);
  bxb(-8, 14, 6, 8, 14, 6, 0x6c5228);
  // 盘上已有黑白残局棋子 + 两侧青玉棋笥
  for (const [sx, sz, white] of [
    [-5, -3, false], [-3, 2, true], [-1, -2, true], [3, -3, false], [4, 2, true], [2, 3, false], [-4, 3, false], [5, -1, true],
  ] as const) {
    wb.set(sx, 15, sz, white ? 0xf2f4fa : 0x14151c);
  }
  bxb(-11, 14, -1, -9, 15, 1, 0x2c363c); // 黑子笥
  bxb(9, 14, -1, 11, 15, 1, 0xd8dee8);   // 白子笥

  const boardMesh = buildVoxGroup(wb, true);
  boardMesh.position.set(XIEYUAN_BOARD_POS[0], XIEYUAN_BOARD_POS[1], XIEYUAN_BOARD_POS[2]);
  group.add(boardMesh);

  // 落下的关键一枚黑子（初始随手势悬于棋盘上方，落子瞬间拍上天元！）
  const placedStone = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.045, 0.11),
    new THREE.MeshStandardMaterial({ color: 0x12131a, roughness: 0.22, metalness: 0.35 }),
  );
  placedStone.visible = false;
  group.add(placedStone);

  // 3. 玄台四周八盏高挑青铜宫灯（自北向南对称环列整个围棋玄台，一盏接一盏点亮！）
  const lampCoords: Array<[number, number]> = [
    [-4.35, -9.60], [ 4.35, -9.60],
    [-6.65, -5.60], [ 6.65, -5.60],
    [-6.65, -1.20], [ 6.65, -1.20],
    [-4.35,  3.10], [ 4.35,  3.10],
  ];
  const outerPoolGeo = new THREE.BoxGeometry(1.56, 0.012, 1.56);
  const innerPoolGeo = new THREE.BoxGeometry(0.84, 0.016, 0.84);

  const lamps: TerraceLamp[] = lampCoords.map(([lx, lz], idx) => {
    // 铜灯底座 + 高杆 + 镂空六角灯笼框（纯体素）
    const wl = new VoxWorld(0.08, true);
    wl.box(-3, 0, -3, 3, 2, 3, 0x222630);
    wl.box(-2, 3, -2, 2, 4, 2, 0x3b3830);
    wl.box(-1, 5, -1, 1, 20, 1, 0x32302a);
    wl.box(-3, 20, -3, 3, 21, 3, GOLD); // 灯托金边
    // 灯笼四角柱与顶盖（熄灭时内部黑冷）
    for (const cx of [-3, 3]) {
      for (const cz of [-3, 3]) {
        wl.box(cx, 22, cz, cx, 26, cz, 0x26262c);
      }
    }
    wl.box(-4, 27, -4, 4, 28, 4, 0x1e2028);
    wl.box(-2, 29, -2, 2, 30, 2, GOLD);
    const stand = buildVoxGroup(wl, true);
    stand.position.set(lx, 0, lz);
    group.add(stand);

    // 点亮后的暖金体素灯芯火焰（初始熄灭 visible = false！）
    const wf = new VoxWorld(0.08, true);
    wf.box(-2, 22, -2, 2, 26, 2, 0xffb838, 1);
    wf.box(-1, 23, -1, 1, 25, 1, 0xfff0a4, 1);
    const flame = buildVoxGroup(wf, false);
    flame.position.set(lx, 0, lz);
    flame.visible = false;
    flame.name = `hanguLampFlame_${idx}`;
    group.add(flame);

    // 横平竖直双层克制暖灯地面光斑（绝不用圆形圆片，贴合玄石棋格！）
    const pool = new THREE.Group();
    const outerP = new THREE.Mesh(
      outerPoolGeo,
      new THREE.MeshBasicMaterial({ color: 0xffa83c, transparent: true, opacity: 0.21, depthWrite: false }),
    );
    const innerP = new THREE.Mesh(
      innerPoolGeo,
      new THREE.MeshBasicMaterial({ color: 0xffd268, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    pool.add(outerP, innerP);
    pool.position.set(lx, 0.012, lz);
    pool.visible = false;
    group.add(pool);

    return { pos: [lx, lz], flame, pool, lit: false };
  });

  // 2 盏共享暖金点光（初始 intensity = 0，随八灯点亮渐升照亮雪夜棋盘，远低于场景点光上限！）
  const warmLightN = new THREE.PointLight(0xffb44c, 0, 24, 1.3);
  warmLightN.position.set(0, 3.6, -7.8);
  const warmLightS = new THREE.PointLight(0xffa83c, 0, 22, 1.3);
  warmLightS.position.set(0, 3.4, -0.5);
  group.add(warmLightN, warmLightS);

  return { group, placedStone, lamps, warmLightN, warmLightS };
}

// ------------------------------------------------------------------ 纯 FK 姿态：背对观局 → 执子落下 → 静待八灯燃遍 → 从容转身下阶
function poseXieYuanStudyBoard(a: BattleActor, t: number, dropU: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const br = Math.sin(t * 1.6) * 0.012;
  mov(b.hips, 0, -.015, 0);
  mov(b.chest, 0, br, 0);
  plantStance(a, .02, .045);
  // 微微俯首凝视棋盘残局；右手轻持长剑垂侧，左手执黑子缓缓探向棋盘落下！
  const lift = dropU < 0.45 ? smooth(dropU / 0.45) : dropU < 0.72 ? 1.0 : 1 - smooth((dropU - 0.72) / 0.28);
  const tap = smooth((dropU - .46) / .22) * (1 - smooth((dropU - .78) / .22));
  rot(b.spine, 0.08 + 0.49 * tap, 0, 0);
  rot(b.chest, 0.04, 0, 0);
  // 目光先落、腕指点下、肘肩收回，落子后视线沿灯阵抬起。
  const release = smooth((dropU - .72) / .28);
  rot(b.head, .24 + .09 * lift - .16 * release, .11 * lift - .17 * release, .04 * lift);
  rot(b.shL, -.16 * lift, .1 * tap, .06 * lift);
  rot(b.handL, -.14 * lift + .32 * tap, .12 * lift, -.16 * tap);
  rot(b.handR, .08 * tap, -.11 * tap, 0);
  // 左手（offhand 捏黑子！）优雅抬起 → 精准轻叩棋盘落子
  rot(b.armL, lerp(-0.28, -1.08, lift) + 0.24 * tap, lerp(0.14, 0.24, lift), 0.16);
  rot(b.foreL, lerp(-0.55, -0.35, lift) - 0.15 * tap, 0, 0);
  // 右手负于身后/垂侧按剑，尽显太尉气度
  rot(b.armR, 0.24, -0.22, -0.18);
  rot(b.foreR, -0.58, 0, 0);
  rot(b.legL, -0.04, 0.05, 0.04); rot(b.shinL, 0.08);
  rot(b.legR, -0.04, -0.05, -0.04); rot(b.shinR, 0.08);
  if (b.cape) rot(b.cape, 0.12 + 0.06 * Math.sin(t * 2.8), 0, 0);
}

function poseXieYuanCalmDescend(a: BattleActor, walkPhase: number, walkWeight: number, poiseU: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const w = clamp(walkWeight, 0, 1);
  const s = Math.sin(walkPhase) * w;
  const p = smooth(clamp(poiseU, 0, 1));
  mov(b.hips, 0, Math.abs(Math.cos(walkPhase)) * 0.025 * w, 0);
  rot(b.spine, 0.02, -s * 0.06 - 0.08 * p, 0);
  rot(b.chest, 0.0, s * 0.05 + 0.08 * p, 0);
  rot(b.head, 0.04 - 0.06 * p, 0, 0);
  rot(b.legL, s * 0.42); rot(b.shinL, Math.max(0, -s) * 0.48);
  rot(b.legR, -s * 0.42); rot(b.shinR, Math.max(0, s) * 0.48);
  rot(b.footL, -.31 * Math.max(0, -s)); rot(b.footR, -.31 * Math.max(0, s));
  rot(b.handR, .12 * p, -.06 * s, .13 * p);
  rot(b.handL, -.15 * p, .18 * p, -.08 * p);
  // 左手轻捻黑子收于胸前，右手斜提玄铁太尉棋令长剑
  rot(b.armL, lerp(-0.22, -0.68, p) - s * 0.14, 0.22, 0.18);
  rot(b.foreL, lerp(-0.52, -0.88, p), 0, 0);
  rot(b.armR, lerp(0.18, -0.34, p) + s * 0.16, -0.18, -0.22);
  rot(b.foreR, lerp(-0.48, -0.62, p), 0, 0);
  if (b.cape) rot(b.cape, 0.18 + 0.08 * w, 0, 0);
  plantStance(a, .025, .045, (1 - w) * smooth((p - .55) / .45));
}

export class XieYuanBossIntro implements BossIntroChoreo {
  static readonly stages = new WeakMap<THREE.Object3D, XieYuanBossIntro>();
  readonly bossKind = 'nr4_boss' as const;
  readonly roomId = 'nr4_boss_board';
  readonly firstDur = 4.55;
  readonly repeatDur = 1.70;

  private stage: ReturnType<typeof buildHanguChessStage> | null = null;
  private daisSolid: Solid | null = null;
  private watcher: BattleActor | null = null;
  private watcherT = 0;

  private ctx: BossIntroStartCtx | null = null;
  private heroPlan = { start: new THREE.Vector3(), stop: new THREE.Vector3(), walkDur: 0 };
  private stoneClacked = false;
  private litCount = 0;
  private turnSfxFired = false;
  private bannerFired = false;

  private setLampLit(idx: number, lit: boolean, withFx: boolean) {
    if (!this.stage) return;
    const lamp = this.stage.lamps[idx];
    if (!lamp || lamp.lit === lit) return;
    lamp.lit = lit;
    lamp.flame.visible = lit;
    lamp.pool.visible = lit;
    if (lit && withFx) {
      cue('fire', 0.42);
      if (idx % 2 === 0) cue('reveal', 0.36);
      if (PADD) {
        const pt = V3(lamp.pos[0], 1.95, lamp.pos[1]);
        fxFlare(pt, 0xffd268, 1.5, 0.30);
        fxEmbers(pt, 0xffb844, 6, { r: 0.35, up: 1.6, life: 0.65 });
      }
    }
    const litTotal = this.stage.lamps.filter(l => l.lit).length;
    const frac = litTotal / this.stage.lamps.length;
    this.stage.warmLightN.intensity = frac * 6.5;
    this.stage.warmLightS.intensity = frac * 5.2;
  }

  get lampCount() { return this.stage?.lamps.length ?? 0; }
  get litLamps() { return this.stage?.lamps.filter(l => l.lit).length ?? 0; }
  snuff(idx: number, audible: boolean) {
    const lamp = this.stage?.lamps[idx];
    if (!lamp?.lit) return;
    this.setLampLit(idx, false, false);
    if (!audible) return;
    cue('clack', .28 + .04 * idx);
    if (PADD) {
      const p = V3(lamp.pos[0], 1.98, lamp.pos[1]);
      fxRing(p, 0x91b7e8, 1.4, { life: .36, width: .06 });
      fxEmbers(p, 0xffb850, 5, { r: .23, up: 1.5, life: .5 });
    }
  }

  mount(mctx: BossIntroMountCtx, battleOnly = false) {
    XieYuanBossIntro.stages.set(mctx.root, this);
    this.stage = buildHanguChessStage();
    mctx.root.add(this.stage.group);

    this.daisSolid = mctx.solids.add({
      kind: 'cover',
      shape: 'box',
      x: XIEYUAN_BOARD_POS[0],
      z: XIEYUAN_BOARD_POS[2],
      hx: 0.72,
      hz: 0.55,
      maxY: 1.8,
      baseY: 0,
      slam: false,
    });

    if (battleOnly) {
      this.stage.placedStone.visible = true;
      this.stage.placedStone.position.set(XIEYUAN_BOARD_POS[0], XIEYUAN_BOARD_POS[1] + .848, XIEYUAN_BOARD_POS[2]);
      for (let i = 0; i < this.lampCount; i++) this.setLampLit(i, true, false);
      return;
    }

    // Frame 0: 谢渊背对刘白立于玄台高处棋盘前，四周八盏青铜宫灯全部未点亮！
    const w = new BattleActor('nr4_boss');
    w.root.name = 'xieyuanBoardWatcher';
    w.home.set(XIEYUAN_DAIS_POS[0], XIEYUAN_DAIS_POS[1], XIEYUAN_DAIS_POS[2]);
    w.off.set(0, 0, 0);
    w.yaw = Math.PI; // 背对刘白（朝北凝视棋盘！）
    w.root.position.copy(w.home);
    w.root.rotation.y = Math.PI;
    w.setRunning(false);
    poseXieYuanStudyBoard(w, 0, 0);
    this.stage.group.add(w.root);
    this.watcher = w;
    this.watcherT = 0;
  }

  updateWatcher(dt: number, _heroPos: THREE.Vector3 | null, hiddenForShift: boolean) {
    if (this.stage) this.stage.group.visible = !hiddenForShift;
    if (this.daisSolid) this.daisSolid.on = !hiddenForShift;
    if (hiddenForShift) return;
    this.watcherT += dt;
    // 已点亮的宫灯在雪夜中保持轻微摇曳暖光（直到二阶段谢渊灭灯暗棋！）
    if (this.stage) {
      for (let i = 0; i < this.stage.lamps.length; i++) {
        const l = this.stage.lamps[i];
        if (!l.lit) continue;
        const fl = 0.94 + 0.08 * Math.sin(this.watcherT * 9.0 + i * 1.3);
        l.flame.scale.set(1, fl, 1);
      }
    }
    const w = this.watcher;
    if (!w || !w.root.visible) return;
    w.home.set(XIEYUAN_DAIS_POS[0], XIEYUAN_DAIS_POS[1], XIEYUAN_DAIS_POS[2]);
    w.off.set(0, 0, 0);
    w.update(dt);
    poseXieYuanStudyBoard(w, this.watcherT, 0);
    w.root.position.copy(w.home);
    w.root.rotation.y = Math.PI;
  }

  start(sctx: BossIntroStartCtx) {
    this.ctx = sctx;
    this.stoneClacked = false;
    this.litCount = 0;
    this.turnSfxFired = false;
    this.bannerFired = false;

    if (this.watcher) this.watcher.root.visible = false;
    if (this.stage) {
      this.stage.placedStone.visible = false;
      for (let i = 0; i < this.stage.lamps.length; i++) {
        this.setLampLit(i, false, false);
      }
    }

    this.heroPlan = planHeroSafeStop(sctx.heroPos, [XIEYUAN_STAND_POS[0], XIEYUAN_STAND_POS[2]], {
      repeat: sctx.repeat,
      minClearDist: 4.5,
      safeZ: 2.2,
      clampX: [-4.5, 4.5],
    });
    initHeroForIntro(
      sctx.heroActor,
      this.heroPlan.start,
      this.heroPlan.stop,
      this.heroPlan.walkDur,
      [XIEYUAN_DAIS_POS[0], XIEYUAN_DAIS_POS[2]],
    );

    sctx.bossPos.set(XIEYUAN_DAIS_POS[0], XIEYUAN_DAIS_POS[1], XIEYUAN_DAIS_POS[2]);
    sctx.bossActor.root.visible = true;
    sctx.bossActor.home.copy(sctx.bossPos);
    sctx.bossActor.off.set(0, 0, 0);
    sctx.bossActor.yaw = Math.PI; // 背对刘白起拍！
    sctx.bossActor.root.position.copy(sctx.bossPos);
    sctx.bossActor.root.rotation.y = Math.PI;
    sctx.bossActor.setRunning(false);
    poseXieYuanStudyBoard(sctx.bossActor, this.watcherT, 0);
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
    const tStoneDrop = rep ? 0.18 : 1.38;
    const tLampsDone = rep ? 0.62 : 2.68;
    const tTurnDone = rep ? 0.96 : 3.25;
    const tStepDone = rep ? 1.54 : 4.02;

    ba.setRunning(false);
    let phase = 'back_turned_stone';

    // 八盏青铜宫灯在落子之后一盏接一盏点亮（0.15s 间隔，由北向南连成暖金灯阵！）
    if (this.stage && t >= tStoneDrop) {
      const interval = rep ? 0.048 : 0.155;
      while (this.litCount < this.stage.lamps.length && t >= tStoneDrop + 0.08 + this.litCount * interval) {
        this.setLampLit(this.litCount, true, true);
        this.litCount++;
      }
      for (let i = 0; i < this.stage.lamps.length; i++) {
        const l = this.stage.lamps[i];
        if (!l.lit) continue;
        l.flame.scale.set(1, 0.94 + 0.08 * Math.sin((this.watcherT + t) * 10 + i), 1);
      }
    }

    if (t < tLampsDone) {
      phase = t < tStoneDrop ? 'back_turned_stone' : 'lamps_ignite';
      const dropU = t < tStoneDrop ? .7 * t / tStoneDrop : .7 + .3 * smooth((t - tStoneDrop) / .48);
      if (ba.bones.offhand) ba.bones.offhand.visible = t < tStoneDrop * .45;
      if (this.stage) {
        this.stage.placedStone.visible = t >= tStoneDrop * 0.45;
        const stoneY = t < tStoneDrop
          ? lerp(XIEYUAN_BOARD_POS[1] + 1.05, XIEYUAN_BOARD_POS[1] + 0.848, smooth((t - tStoneDrop * 0.45) / (tStoneDrop * 0.55)))
          : XIEYUAN_BOARD_POS[1] + 0.848;
        this.stage.placedStone.position.set(XIEYUAN_BOARD_POS[0], stoneY, XIEYUAN_BOARD_POS[2]);
      }
      if (!this.stoneClacked && t >= tStoneDrop) {
        this.stoneClacked = true;
        // 决定性一拍：清脆黑子落上棋盘！
        cue('clack', 1.0);
        if (PADD) {
          fxRing(V3(XIEYUAN_BOARD_POS[0], XIEYUAN_BOARD_POS[1] + 0.82, XIEYUAN_BOARD_POS[2]), 0xffe49c, 2.8, {
            life: 0.78, width: 0.07, bright: 1.4,
          });
        }
      }
      bp.set(XIEYUAN_DAIS_POS[0], XIEYUAN_DAIS_POS[1], XIEYUAN_DAIS_POS[2]);
      ba.yaw = Math.PI;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseXieYuanStudyBoard(ba, this.watcherT + t, dropU);
      ba.root.position.copy(bp);
      ba.root.rotation.y = Math.PI;
      if (this.stage && this.stage.placedStone.visible) {
        const contact = smooth((dropU - .32) / .25) * (1 - smooth((dropU - .72) / .27));
        const grip = this.stage.placedStone.localToWorld(V3(-.11, .14, .105));
        reachForProp(ba, 'L', grip, contact);
      }
    } else if (t < tTurnDone) {
      phase = 'calm_turn';
      if (!this.turnSfxFired) {
        this.turnSfxFired = true;
        cue('snowWind', 0.58);
      }
      const u = clamp((t - tLampsDone) / Math.max(0.05, tTurnDone - tLampsDone), 0, 1);
      // 直到八灯全部燃起才从容平滑转身 180°（零单帧大跳变！）
      bp.set(XIEYUAN_DAIS_POS[0], XIEYUAN_DAIS_POS[1], XIEYUAN_DAIS_POS[2]);
      ba.yaw = lerp(Math.PI, 0.0, smooth(u));
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseXieYuanCalmDescend(ba, 0, 0, u * 0.45);
      // 回头先于转身，左右脚依次抬跟换重心。
      const pivot = Math.sin(Math.PI * u);
      rot(ba.bones.head, .04, -.44 * pivot, 0);
      rot(ba.bones.chest, .02, -.23 * pivot, 0);
      for (const side of ['L', 'R'] as const) {
        const step = Math.sin(Math.PI * smooth(u * 2 - (side === 'L' ? 0 : 1)));
        rot(ba.bones['leg'+side], -.34 * step, 0, 0);
        rot(ba.bones['shin'+side], .58 * step);
        rot(ba.bones['foot'+side], -.24 * step);
      }
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    } else if (t < tStepDone) {
      phase = 'descend_dais';
      const u = clamp((t - tTurnDone) / Math.max(0.05, tStepDone - tTurnDone), 0, 1);
      const ease = smooth(u);
      const z = lerp(XIEYUAN_DAIS_POS[2], XIEYUAN_STAND_POS[2], ease);
      // 严丝合缝走下三阶玄石台阶 (z = -9.27 .. -7.31 => y: 0.84 -> 0)
      const stairK = clamp((z - -9.27) / (-7.31 - -9.27), 0, 1);
      const y = lerp(XIEYUAN_DAIS_POS[1], 0.0, stairK);
      bp.set(XIEYUAN_STAND_POS[0], y, z);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 4.5);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseXieYuanCalmDescend(ba, ease * Math.PI * 5.0, u < 0.88 ? 1.0 : (1 - u) / 0.12, 0.45 + 0.55 * ease);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    } else {
      phase = 'banner_confront';
      const u = clamp((t - tStepDone) / Math.max(0.05, dur - tStepDone), 0, 1);
      if (!this.bannerFired && u >= 0.12) {
        this.bannerFired = true;
        cue('bladeRing', 0.65);
        s.onBanner();
      }
      bp.set(XIEYUAN_STAND_POS[0], 0.0, XIEYUAN_STAND_POS[2]);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 5.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseXieYuanCalmDescend(ba, 0, 0, 1.0);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    }

    return phase;
  }

  camPose(normal: BossIntroCamPose, t: number, dur: number): BossIntroCamPose | null {
    const s = this.ctx;
    if (!s) return null;

    // 关键帧 0（东侧近中景拍棋台与背立谢渊）：看清他背对刘白抬手落下一枚黑子
    const k0Base = V3(-2.4, 3.55, -10.3);
    const k0Look = V3(0.0, 2.08, -10.78);
    const k0Fov = 42;

    // 关键帧 1（顺滑拉开俯览全景）：完整框住玄台四周八盏青铜宫灯自北向南依次亮成暖金灯阵！
    const k1Base = V3(0.0, 12.25, 8.65);
    const k1Look = V3(0.0, 0.74, -3.18);
    const k1Fov = 59;

    // 关键帧 2（转身下阶迎战 + 暖灯环绕 + 名牌定格）
    const k2Base = V3(2.28, 2.35 + s.bossPos.y, s.bossPos.z + 4.85);
    const k2Look = V3(0.0, s.bossPos.y + 1.17, s.bossPos.z);
    const k2Fov = 40;

    if (s.repeat) {
      if (t < 0.30) {
        const p = smooth(t / 0.30);
        return { base: normal.base.clone().lerp(k1Base, p), look: normal.look.clone().lerp(k1Look, p), fov: lerp(normal.fov, k1Fov, p) };
      }
      if (t < 1.22) {
        const p = smooth((t - 0.30) / 0.92);
        return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
      }
      const p = smooth((t - 1.22) / Math.max(0.05, dur - 1.22));
      return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
    }

    if (t < 0.55) {
      const p = smooth(t / 0.55);
      return { base: normal.base.clone().lerp(k0Base, p), look: normal.look.clone().lerp(k0Look, p), fov: lerp(normal.fov, k0Fov, p) };
    }
    if (t < 1.45) {
      return { base: k0Base.clone(), look: k0Look.clone(), fov: k0Fov };
    }
    if (t < 2.54) {
      const p = smooth((t - 1.45) / 1.05);
      return { base: k0Base.clone().lerp(k1Base, p), look: k0Look.clone().lerp(k1Look, p), fov: lerp(k0Fov, k1Fov, p) };
    }
    if (t < 3.95) {
      const p = smooth((t - 2.54) / 0.95);
      return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
    }
    const p = smooth((t - 3.95) / Math.max(0.05, dur - 3.95));
    return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
  }

  finishImmediate() {
    const s = this.ctx;
    if (!s) return;
    if (this.watcher) this.watcher.root.visible = false;
    if (this.stage) {
      this.stage.placedStone.visible = true;
      this.stage.placedStone.position.set(XIEYUAN_BOARD_POS[0], XIEYUAN_BOARD_POS[1] + 0.848, XIEYUAN_BOARD_POS[2]);
      for (let i = 0; i < this.stage.lamps.length; i++) {
        this.setLampLit(i, true, false);
      }
    }
    s.heroPos.copy(this.heroPlan.stop);
    s.heroActor.home.copy(s.heroPos);
    s.heroActor.off.set(0, 0, 0);
    s.bossPos.set(XIEYUAN_STAND_POS[0], 0, XIEYUAN_STAND_POS[2]);
    if (s.bossActor.bones.offhand) s.bossActor.bones.offhand.visible = true;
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
    if (this.stage?.group.parent) XieYuanBossIntro.stages.delete(this.stage.group.parent);
    if (this.daisSolid) {
      this.daisSolid.on = false;
      this.daisSolid = null;
    }
    if (this.watcher) {
      this.watcher.root.parent?.remove(this.watcher.root);
      this.watcher.dispose();
      this.watcher = null;
    }
    disposeThreeGroup(this.stage?.group);
    this.stage = null;
    this.ctx = null;
  }
}

registerBossIntro('nr4_boss', () => new XieYuanBossIntro());
