// Task 4 #5 · 首领登场：崔玄 · 藏刀阁（cx_boss / cx_hall）
// - 进屋前崔玄就跪坐在满墙二十六柄文家巨刀正前的黑漆矮茶案后，独自提壶斟茶（案上另置一盏空杯，不动、不出声，一直在等她）；
// - 绝不放棋盘与棋子（棋局留给北四谢渊）；
// - 第一波清完后，镜头静推至满墙巨刀与茶案之间；他缓缓斟满茶后，保持静坐原位说完 ch5_before 全部对话；
// - 对话结束，他才不紧不慢端起青瓷茶盏喝完，一声极轻的瓷盏落案声后，从容起身绕案步出，名牌亮起、拔刀开打；
// - 首次 4.45s（不含对话停留时长）/ 重进 1.65s，纯前向 FK + 零兽吼 + 零硬切；二阶段崩壁露雪时茶案随 hiddenForShift 收起。
import { reachForProp } from './propContact';
import { plantStance } from '../foes/stageRig';
import * as THREE from 'three';
import { V3 } from '../../engine/world';
import { PADD } from '../../engine/particles';
import { VoxWorld } from '../../look/voxkit';
import { BattleActor } from '../../bestiary/battle';
import { resetPose } from '../../actors/rig';
import { cue } from '../../../audio/cues';
import { fxSmoke, fxRing } from '../../fx/fx';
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

// cx_hall (22×20, MAP_CELL=1.96): L.bossX = -0.98, L.bossZ = -12.74, northWallZ = -19.60 (26 giant Wen blades right behind!)
export const CUIXUAN_SEAT_POS: readonly [number, number, number] = [-0.98, 0.0, -12.95];
export const CUIXUAN_TABLE_POS: readonly [number, number, number] = [-0.98, 0.0, -12.02];
export const CUIXUAN_STAND_POS: readonly [number, number, number] = [0.22, 0.0, -11.20];

/** 藏刀阁黑漆矮茶案 + 织锦坐垫 + 铜炭小茶炉 + 执壶与两盏青瓷茶杯（绝无棋盘棋子！） */
function buildTeaTableStage(): {
  group: THREE.Group;
  teapot: THREE.Group;
  cuiCup: THREE.Group;
  teaStream: THREE.Mesh;
} {
  const group = new THREE.Group();
  group.name = 'cuixuanTeaIntroStage';

  // 1. 黑漆描金矮茶案（宽 1.18m × 深 0.62m × 高 0.44m）+ 北侧深红锦绣跪坐蒲团 + 西侧炭炉
  const w = new VoxWorld(0.055, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const LAC0 = 0x1b1514; // 深黑漆木
  const LAC1 = 0x2e211e; // 暗红褐漆面
  const GOLD = 0xc29a48; // 汉魏细金漆镶边
  const MAT0 = 0x5c2220; // 暗绛红织锦坐席
  const MAT1 = 0x7c342e;
  const CUP = 0x98b4a6;  // 温润越窑青瓷
  const CUP_L = 0xbfd4c8;
  const BRONZE = 0x3b3830;

  // 茶案四足与横枨
  for (const lx of [-10, 9]) {
    for (const lz of [-5, 4]) {
      bx(lx, 0, lz, lx + 1, 6, lz + 1, LAC0);
    }
  }
  bx(-10, 2, -5, 10, 2, 5, LAC0);
  // 案面（y = 7..8 => 高 0.44m）
  bx(-11, 7, -6, 11, 8, 6, LAC1);
  bx(-11, 8, -6, 11, 8, -6, GOLD);
  bx(-11, 8, 6, 11, 8, 6, GOLD);
  bx(-11, 8, -6, -11, 8, 6, GOLD);
  bx(11, 8, -6, 11, 8, 6, GOLD);
  // 漆茶盘（案面正中偏东）
  bx(-8, 9, -5, 6, 9, 4, LAC0);
  // 南侧第二盏青瓷空茶杯（专等刘白的一盏，静置不动）
  bx(2, 10, 2, 4, 11, 4, CUP);
  bx(2, 12, 2, 4, 12, 4, CUP_L);

  // 西端铜炭小炉（一缕微红炭火，衬出雪夜阁内的静气）
  bx(-10, 9, 0, -6, 11, 4, BRONZE);
  bx(-9, 12, 1, -7, 12, 3, 0xe85a1c, 1);

  // 北侧跪坐织锦席垫（局部 z = -22..-10 => 世界 z = -13.23..-12.57）
  bx(-12, 0, -23, 12, 0, -9, MAT0);
  bx(-10, 1, -21, 10, 1, -11, MAT1);

  const tableMesh = buildVoxGroup(w, true);
  tableMesh.position.set(CUIXUAN_TABLE_POS[0], 0, CUIXUAN_TABLE_POS[2]);
  group.add(tableMesh);

  // 2. 可动青瓷执壶（斟茶时由崔玄右手提起倾倒）
  const wp = new VoxWorld(0.045, true);
  wp.box(-2, 0, -2, 2, 3, 2, 0x3b4440);
  wp.box(-1, 4, -1, 1, 4, 1, 0x5c6862);
  wp.box(2, 1, 0, 4, 2, 0, 0x3b4440); // 壶嘴
  wp.box(-4, 1, 0, -3, 3, 0, 0x2b3230); // 壶把
  const teapot = buildVoxGroup(wp, true);
  teapot.name = 'cuixuanTeapot';
  group.add(teapot);

  // 3. 可动青瓷茶盏（崔玄端起饮尽后轻放回案面）
  const wc = new VoxWorld(0.042, true);
  wc.box(-1, 0, -1, 1, 1, 1, CUP);
  wc.box(-1, 2, -1, 1, 2, 1, CUP_L);
  const cuiCup = buildVoxGroup(wc, true);
  cuiCup.name = 'cuixuanCup';
  group.add(cuiCup);

  // 4. 极细一缕温热茶水线（仅在斟茶窗口显示，横平竖直细棱柱）
  const teaStream = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.24, 0.022),
    new THREE.MeshBasicMaterial({ color: 0xc2b274, transparent: true, opacity: 0.78 }),
  );
  teaStream.visible = false;
  group.add(teaStream);

  return { group, teapot, cuiCup, teaStream };
}

// ------------------------------------------------------------------ 纯 FK 姿态：静坐斟茶 → 静坐听话 → 举盏啜饮 → 轻落茶盏 → 从容起身步出
function poseCuiSeated(
  a: BattleActor,
  t: number,
  mode: 'pour' | 'idle' | 'sip' | 'set_down',
  u: number,
) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const br = Math.sin(t * 1.7) * 0.012;
  // 汉魏端正跪坐（腰背挺直沉稳，重心落于织锦坐垫上，绝不歪斜）
  mov(b.hips, 0, -.44, 0);
  rot(b.legL, -1.42, 0.14, 0.06); rot(b.shinL, 2.25); rot(b.footL, 0.45);
  rot(b.legR, -1.42, -0.14, -0.06); rot(b.shinR, 2.25); rot(b.footR, 0.45);
  rot(b.spine, .04 + br, 0, 0);
  rot(b.chest, 0.02, 0, 0);
  // 左手始终从容垂按膝畔
  rot(b.armL, -0.22, 0.18, 0.14);
  rot(b.foreL, -0.58, 0, 0);

  if (mode === 'pour') {
    const pourK = u < 0.22 ? smooth(u / 0.22) : u < 0.78 ? 1.0 : 1 - smooth((u - 0.78) / 0.22);
    rot(b.spine, 0.17 * pourK, -0.06 * pourK, 0);
    rot(b.head, .04 + .14 * pourK, -.14 * pourK + .07 * smooth((u - .69) / .25), 0); // 低眉凝视茶汤注杯，全然不抬头看客
    rot(b.armR, lerp(-0.32, -0.92, pourK), lerp(-0.18, -0.22, pourK), lerp(-0.12, -0.28, pourK));
    rot(b.foreR, lerp(-0.62, -0.42, pourK), 0, 0);
  } else if (mode === 'idle') {
    // 静坐等客 / 说 ch5_before 期间：目光平视刘白，双手安放在案边，不动不出声
    rot(b.head, -0.02, Math.sin(t * 0.7) * 0.04, 0);
    rot(b.armR, -0.34, -0.20, -0.14);
    rot(b.foreR, -0.68, 0, 0);
  } else if (mode === 'sip') {
    const lift = smooth(clamp(u, 0, 1));
    rot(b.spine, .04 + .32 * Math.sin(Math.PI * Math.min(1, u / .52)), 0, 0);
    rot(b.head, lerp(0.02, -0.14, lift), 0, 0); // 微微仰首抿尽余茶
    rot(b.armR, lerp(-0.34, -1.24, lift), lerp(-0.20, -0.34, lift), lerp(-0.14, -0.08, lift));
    rot(b.foreR, lerp(-0.68, -1.12, lift), 0, 0);
  } else {
    // 缓缓将茶盏轻放回黑漆茶案
    const put = smooth(clamp(u, 0, 1));
    rot(b.spine, .04 + .32 * Math.sin(Math.PI * Math.min(1, (1-u) / .52)), 0, 0);
    rot(b.head, lerp(-0.14, 0.14, put), 0, 0);
    rot(b.armR, lerp(-1.24, -0.58, put), lerp(-0.34, -0.18, put), lerp(-0.08, -0.12, put));
    rot(b.foreR, lerp(-1.12, -0.44, put), 0, 0);
  }
}

function poseCuiRiseSmooth(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = smooth(clamp(u, 0, 1));
  // Press forward over the first foot before uncoiling the hips.
  const push = Math.sin(Math.PI * k);
  mov(b.hips, .04 * push, lerp(-.44, -.018, k), .062 * push);
  rot(b.spine, lerp(.09, .02, k) + .14 * push, -.06 * push, 0);
  rot(b.chest, lerp(0.06, 0.0, k), 0, 0);
  rot(b.head, lerp(0.10, -0.02, k), 0, 0);
  rot(b.legL, lerp(-1.42, -0.06, k), lerp(0.14, 0.04, k), 0.04);
  rot(b.shinL, lerp(2.25, 0.10, k));
  rot(b.footL, lerp(0.45, 0.0, k));
  rot(b.legR, lerp(-1.42, -0.04, k), lerp(-0.14, -0.04, k), -0.04);
  rot(b.shinR, lerp(2.25, 0.08, k));
  rot(b.footR, lerp(0.45, 0.0, k));
  // 左手借力轻按膝头起身，右手渐垂身侧备拔文家刀
  rot(b.armL, lerp(-0.45, 0.14, k), 0.14, 0.12);
  rot(b.foreL, lerp(-0.62, -0.35, k), 0, 0);
  rot(b.armR, lerp(-0.36, 0.18, k), -0.16, -0.14);
  rot(b.foreR, lerp(-0.56, -0.42, k), 0, 0);
  plantStance(a, .03, .04, smooth((k - .34) / .66));
}

function poseCuiCalmStep(a: BattleActor, walkPhase: number, walkWeight: number, drawU: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const w = clamp(walkWeight, 0, 1);
  const s = Math.sin(walkPhase) * w;
  mov(b.hips, .032 * s, -.018 - Math.abs(s) * .037, 0);
  rot(b.spine, 0.02, -s * 0.06, 0);
  rot(b.head, -0.02, 0, 0);
  rot(b.legL, s * .42 - .09 * w); rot(b.shinL, Math.max(0, -Math.cos(walkPhase)) * .57 * w);
  rot(b.legR, -s * .42 - .09 * w); rot(b.shinR, Math.max(0, Math.cos(walkPhase)) * .57 * w);
  // 站定后右手缓缓按上剑柄拔刀，左手负于腰侧
  const d = smooth(clamp(drawU, 0, 1));
  rot(b.armL, 0.18 - s * 0.20, 0.16, 0.16);
  rot(b.foreL, -0.44, 0, 0);
  rot(b.armR, lerp(0.18, -0.32, d) + s * 0.18, lerp(-0.14, -0.22, d), lerp(-0.14, -0.26, d));
  rot(b.foreR, lerp(-0.42, -0.68, d), 0, 0);
  plantStance(a, .03, .04, 1-w);
}

class CuiXuanBossIntro implements BossIntroChoreo {
  readonly bossKind = 'cx_boss' as const;
  readonly roomId = 'cx_hall';
  readonly firstDur = 4.45;
  readonly repeatDur = 1.65;
  readonly talkHoldAt = 1.85;

  private stage: ReturnType<typeof buildTeaTableStage> | null = null;
  private tableSolid: Solid | null = null;
  private watcher: BattleActor | null = null;
  private watcherT = 0;

  private ctx: BossIntroStartCtx | null = null;
  private heroPlan = { start: new THREE.Vector3(), stop: new THREE.Vector3(), walkDur: 0 };
  private steamAcc = 0;
  private pourSfxFired = false;
  private cupClinkFired = false;
  private drawSfxFired = false;
  private bannerFired = false;

  private setWeaponsVisible(a: BattleActor, vis: boolean) {
    if (a.bones.blade) a.bones.blade.visible = vis;
    if (a.bones.fan) a.bones.fan.visible = vis;
  }

  private placeTeaWare(mode: 'rest' | 'pour' | 'sip' | 'set_down', u: number, bossPos: THREE.Vector3) {
    if (!this.stage) return;
    const tx = CUIXUAN_TABLE_POS[0];
    const tz = CUIXUAN_TABLE_POS[2];
    const tableTopY = 0.55;
    const potRest = V3(tx - 0.32, tableTopY, tz - 0.23);
    const cupRest = V3(tx - 0.09, tableTopY, tz - 0.23);

    if (mode === 'pour') {
      const k = smooth((u - .085) / .14) * smooth((.915 - u) / .14);
      this.stage.teapot.position.set(
        lerp(potRest.x, cupRest.x - .204, k),
        lerp(potRest.y, tableTopY + 0.28, k),
        lerp(potRest.z, cupRest.z, k),
      );
      this.stage.teapot.rotation.set(0, 0, -0.58 * k);
      this.stage.cuiCup.position.copy(cupRest);
      this.stage.cuiCup.rotation.set(0, 0, 0);
      const stream = smooth((u - .225) / .052) * smooth((.775 - u) / .052);
      const pouring = stream > 0;
      this.stage.teaStream.visible = pouring;
      if (pouring) {
        const lip = this.stage.teapot.localToWorld(V3(.216, .09, .018));
        this.stage.group.worldToLocal(lip);
        const height = Math.max(.001, lip.y - (tableTopY + .116));
        this.stage.teaStream.position.set(lip.x, lip.y - height / 2, lip.z);
        this.stage.teaStream.scale.set(stream, height / .24, stream);
      }
      const grip = this.stage.teapot.localToWorld(V3(-0.19, 0.12, -0.06));
      const actor = this.ctx?.bossActor ?? this.watcher;
      if (actor) reachForProp(actor, 'R', grip, smooth(u / .1) * smooth((1-u) / .1));
    } else if (mode === 'sip' || mode === 'set_down') {
      this.stage.teaStream.visible = false;
      this.stage.teapot.position.copy(potRest);
      this.stage.teapot.rotation.set(0, 0, 0);
      const sip = mode === 'sip';
      const k = sip ? smooth((u - .18) / .63) : 1 - smooth(u / .8);
      const cup = this.stage.cuiCup;
      const actor = this.ctx?.bossActor;
      const mouth = actor?.bones.head
        ? this.stage.group.worldToLocal(actor.bones.head.localToWorld(V3(-.028, .032, .27)))
        : bossPos.clone().add(V3(0, 1.08, .30));
      cup.position.copy(cupRest).lerp(mouth, k);
      cup.position.y += .07 * Math.sin(k * Math.PI);
      cup.rotation.set(-.40 * smooth((k - .76) / .24), 0, 0);
      if (actor) reachForProp(actor, 'R', cup.localToWorld(V3(-.12, .045, -.045)), smooth((sip ? u : 1 - u) / .18));
    } else {
      this.stage.teaStream.visible = false;
      this.stage.teapot.position.copy(potRest);
      this.stage.teapot.rotation.set(0, 0, 0);
      this.stage.cuiCup.position.copy(cupRest);
      this.stage.cuiCup.rotation.set(0, 0, 0);
    }
  }

  mount(mctx: BossIntroMountCtx) {
    this.stage = buildTeaTableStage();
    mctx.root.add(this.stage.group);

    this.tableSolid = mctx.solids.add({
      kind: 'cover',
      shape: 'box',
      x: CUIXUAN_TABLE_POS[0],
      z: CUIXUAN_TABLE_POS[2],
      hx: 0.62,
      hz: 0.34,
      maxY: 0.65,
      baseY: 0,
      slam: false,
    });

    // Frame 0: 崔玄就在满墙文家巨刀正前静坐斟茶（绝不缺席！）
    const w = new BattleActor('cx_boss');
    w.root.name = 'cuixuanTeaWatcher';
    w.home.set(CUIXUAN_SEAT_POS[0], 0, CUIXUAN_SEAT_POS[2]);
    w.off.set(0, 0, 0);
    w.yaw = 0;
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    w.setRunning(false);
    this.setWeaponsVisible(w, false);
    poseCuiSeated(w, 0, 'pour', 0.48);
    this.stage.group.add(w.root);
    this.watcher = w;
    this.watcherT = 0;
    this.placeTeaWare('pour', 0.48, w.home);
  }

  updateWatcher(dt: number, _heroPos: THREE.Vector3 | null, hiddenForShift: boolean) {
    if (this.stage) this.stage.group.visible = !hiddenForShift;
    if (this.tableSolid) this.tableSolid.on = !hiddenForShift;
    if (hiddenForShift) return;
    this.watcherT += dt;
    const w = this.watcher;
    if (!w || !w.root.visible) return;
    // 慢节奏循环：缓缓斟茶 → 静置片刻，不动不出声
    const cycle = (this.watcherT % 5.6) / 5.6;
    const pouring = cycle < 0.46;
    w.home.set(CUIXUAN_SEAT_POS[0], 0, CUIXUAN_SEAT_POS[2]);
    w.off.set(0, 0, 0);
    w.update(dt);
    this.setWeaponsVisible(w, false);
    poseCuiSeated(w, this.watcherT, pouring ? 'pour' : 'idle', pouring ? cycle / 0.46 : 0);
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    this.placeTeaWare(pouring ? 'pour' : 'rest', pouring ? cycle / 0.46 : 0, w.home);
  }

  start(sctx: BossIntroStartCtx) {
    this.ctx = sctx;
    this.steamAcc = 0;
    this.pourSfxFired = false;
    this.cupClinkFired = false;
    this.drawSfxFired = false;
    this.bannerFired = false;

    if (this.watcher) this.watcher.root.visible = false;

    this.heroPlan = planHeroSafeStop(sctx.heroPos, [CUIXUAN_STAND_POS[0], CUIXUAN_STAND_POS[2]], {
      repeat: sctx.repeat,
      minClearDist: 4.2,
      safeZ: -5.8,
      clampX: [-4.5, 4.5],
    });
    initHeroForIntro(
      sctx.heroActor,
      this.heroPlan.start,
      this.heroPlan.stop,
      this.heroPlan.walkDur,
      [CUIXUAN_SEAT_POS[0], CUIXUAN_SEAT_POS[2]],
    );

    sctx.bossPos.set(CUIXUAN_SEAT_POS[0], 0, CUIXUAN_SEAT_POS[2]);
    sctx.bossActor.root.visible = true;
    sctx.bossActor.home.copy(sctx.bossPos);
    sctx.bossActor.off.set(0, 0, 0);
    sctx.bossActor.yaw = 0;
    sctx.bossActor.root.position.copy(sctx.bossPos);
    sctx.bossActor.root.rotation.y = 0;
    sctx.bossActor.setRunning(false);
    this.setWeaponsVisible(sctx.bossActor, false);
    poseCuiSeated(sctx.bossActor, this.watcherT, sctx.repeat ? 'sip' : 'pour', 0);
    this.placeTeaWare(sctx.repeat ? 'sip' : 'pour', 0, sctx.bossPos);
  }

  onTalkFinished() {
    // ch5_before 刚说完，紧接着无缝接喝完茶→放杯→起身！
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

    // 茶杯始终飘起极淡温热白汽（静气）
    this.steamAcc += dt;
    if (PADD && this.steamAcc >= 0.34) {
      this.steamAcc = 0;
      fxSmoke(V3(this.stage!.cuiCup.position.x, this.stage!.cuiCup.position.y + .14, this.stage!.cuiCup.position.z), 0xede6d8, 1, {
        r: 0.04, spd: 0.08, up: 0.42, s: 0.14, life: 0.95, alpha: 0.24,
      });
    }

    const rep = s.repeat;
    const tPourEnd = rep ? 0.0 : 1.85;
    const tSipEnd = rep ? 0.36 : 2.55;
    const tSetEnd = rep ? 0.62 : 3.02;
    const tRiseEnd = rep ? 0.96 : 3.62;

    ba.setRunning(false);
    let phase = 'pour_tea';

    if (!rep && t < tPourEnd) {
      phase = 'pour_tea';
      if (!this.pourSfxFired && t >= 0.35) {
        this.pourSfxFired = true;
        cue('click', 0.22); // 极轻茶盖轻触声，衬托全场寂静
      }
      const u = clamp(t / Math.max(0.05, tPourEnd - 0.15), 0, 1);
      bp.set(CUIXUAN_SEAT_POS[0], 0, CUIXUAN_SEAT_POS[2]);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      this.setWeaponsVisible(ba, false);
      poseCuiSeated(ba, this.watcherT + t, u >= 0.98 ? 'idle' : 'pour', u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = 0;
      this.placeTeaWare(u >= 0.98 ? 'rest' : 'pour', u, bp);
    } else if (t < tSipEnd) {
      phase = 'sip_tea';
      const u = clamp((t - tPourEnd) / Math.max(0.05, tSipEnd - tPourEnd), 0, 1);
      bp.set(CUIXUAN_SEAT_POS[0], 0, CUIXUAN_SEAT_POS[2]);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      this.setWeaponsVisible(ba, false);
      poseCuiSeated(ba, this.watcherT + t, 'sip', u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = 0;
      this.placeTeaWare('sip', u, bp);
    } else if (t < tSetEnd) {
      phase = 'set_cup';
      const u = clamp((t - tSipEnd) / Math.max(0.05, tSetEnd - tSipEnd), 0, 1);
      if (!this.cupClinkFired && u >= 0.82) {
        this.cupClinkFired = true;
        // 决定性一拍：茶盏轻落黑漆案面，清脆一声瓷响（零兽吼、零震屏！）
        cue('click', 0.62);
        if (PADD) {
          fxRing(V3(CUIXUAN_TABLE_POS[0] - .09, .67, CUIXUAN_TABLE_POS[2] - .23), 0xf4dca0, 1.35, { life: 0.55, width: 0.04, bright: 1.1 });
        }
      }
      bp.set(CUIXUAN_SEAT_POS[0], 0, CUIXUAN_SEAT_POS[2]);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      this.setWeaponsVisible(ba, false);
      poseCuiSeated(ba, this.watcherT + t, 'set_down', u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = 0;
      this.placeTeaWare('set_down', u, bp);
    } else if (t < tRiseEnd) {
      phase = 'rise';
      const u = clamp((t - tSetEnd) / Math.max(0.05, tRiseEnd - tSetEnd), 0, 1);
      bp.set(CUIXUAN_SEAT_POS[0], 0, CUIXUAN_SEAT_POS[2]);
      ba.yaw = approachAngle(ba.yaw, .64 * smooth((u - .34) / .66), dt * 2.5);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      this.setWeaponsVisible(ba, u >= 0.72);
      poseCuiRiseSmooth(ba, u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
      this.placeTeaWare('rest', 0, bp);
    } else {
      phase = 'step_out';
      const u = clamp((t - tRiseEnd) / Math.max(0.05, dur - tRiseEnd), 0, 1);
      const stepU = clamp(u / (rep ? 0.86 : 0.74), 0, 1);
      const ease = smooth(stepU);
      // 沿茶案东侧平滑绕出（经过中间点 (0.22, -12.55) 绝不穿茶案！）
      const midX = CUIXUAN_STAND_POS[0];
      const midZ = CUIXUAN_SEAT_POS[2] + 0.40;
      let nx: number, nz: number;
      if (ease < 0.45) {
        const k = ease / 0.45;
        nx = lerp(CUIXUAN_SEAT_POS[0], midX, k);
        nz = lerp(CUIXUAN_SEAT_POS[2], midZ, k);
      } else {
        const k = (ease - 0.45) / 0.55;
        nx = lerp(midX, CUIXUAN_STAND_POS[0], k);
        nz = lerp(midZ, CUIXUAN_STAND_POS[2], k);
      }
      const prevX = bp.x, prevZ = bp.z;
      bp.set(nx, 0, nz);
      const moved = Math.hypot(bp.x - prevX, bp.z - prevZ);
      const faceHero = Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z);
      const walkYaw = moved > 1e-4 ? Math.atan2(bp.x - prevX, bp.z - prevZ) : faceHero;
      ba.yaw = approachAngle(ba.yaw, stepU < 0.80 ? walkYaw : faceHero, dt * 5.0);

      if (!this.drawSfxFired && u >= 0.42) {
        this.drawSfxFired = true;
        cue('snowWind', 0.45);
        cue('draw', 0.78);
      }
      if (!this.bannerFired && u >= 0.48) {
        this.bannerFired = true;
        s.onBanner();
      }
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      this.setWeaponsVisible(ba, true);
      poseCuiCalmStep(ba, ease * Math.PI * 4, smooth(stepU / .2) * smooth((1-stepU) / .18), (u - .42) / .45);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
      this.placeTeaWare('rest', 0, bp);
    }

    return phase;
  }

  camPose(normal: BossIntroCamPose, t: number, dur: number): BossIntroCamPose | null {
    const s = this.ctx;
    if (!s) return null;

    // 关键帧 0（右前低角平视）：满墙二十六柄文家巨刀作背景，崔玄在暖烛黑漆茶案后独自静坐斟茶
    const k0Base = V3(0.38, 1.76, -9.48);
    const k0Look = V3(CUIXUAN_SEAT_POS[0] - 0.05, 1.05, -12.65);
    const k0Fov = 42;

    // 关键帧 1（静推更近）：对话与啜饮放杯近景，清清楚楚看见茶盏抬起、抿尽、轻落案面
    const k1Base = V3(-0.26, 1.56, -9.52);
    const k1Look = V3(CUIXUAN_SEAT_POS[0], 1.05, -12.45);
    const k1Fov = 38;

    // 关键帧 2（从容起身步出 + 名牌定格，后景仍见二十六柄巨刀列）
    const k2Base = V3(2.35, 2.30, -6.45);
    const k2Look = V3(-0.35, 1.28, -11.95);
    const k2Fov = 41;

    if (s.repeat) {
      if (t < 0.32) {
        const p = smooth(t / 0.32);
        return { base: normal.base.clone().lerp(k1Base, p), look: normal.look.clone().lerp(k1Look, p), fov: lerp(normal.fov, k1Fov, p) };
      }
      if (t < 1.18) {
        const p = smooth((t - 0.32) / 0.86);
        return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
      }
      const p = smooth((t - 1.18) / Math.max(0.05, dur - 1.18));
      return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
    }

    if (t < 0.65) {
      const p = smooth(t / 0.65);
      return { base: normal.base.clone().lerp(k0Base, p), look: normal.look.clone().lerp(k0Look, p), fov: lerp(normal.fov, k0Fov, p) };
    }
    if (t < 2.85) {
      const p = smooth((t - 0.65) / 2.20);
      return { base: k0Base.clone().lerp(k1Base, p), look: k0Look.clone().lerp(k1Look, p), fov: lerp(k0Fov, k1Fov, p) };
    }
    if (t < 3.85) {
      const p = smooth((t - 2.85) / 1.00);
      return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
    }
    const p = smooth((t - 3.85) / Math.max(0.05, dur - 3.85));
    return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
  }

  finishImmediate() {
    const s = this.ctx;
    if (!s) return;
    if (this.watcher) this.watcher.root.visible = false;
    this.placeTeaWare('rest', 0, V3(CUIXUAN_SEAT_POS[0], 0, CUIXUAN_SEAT_POS[2]));
    s.heroPos.copy(this.heroPlan.stop);
    s.heroActor.home.copy(s.heroPos);
    s.heroActor.off.set(0, 0, 0);
    s.bossPos.set(CUIXUAN_STAND_POS[0], 0, CUIXUAN_STAND_POS[2]);
    s.bossActor.home.copy(s.bossPos);
    s.bossActor.off.set(0, 0, 0);
    s.bossActor.body.rotation.set(0, 0, 0);
    this.setWeaponsVisible(s.bossActor, true);
    s.bossActor.yaw = Math.atan2(s.heroPos.x - s.bossPos.x, s.heroPos.z - s.bossPos.z);
    s.bossActor.root.position.copy(s.bossPos);
    s.bossActor.root.rotation.y = s.bossActor.yaw;
    s.heroActor.yaw = Math.atan2(s.bossPos.x - s.heroPos.x, s.bossPos.z - s.heroPos.z);
    s.heroActor.root.rotation.y = s.heroActor.yaw;
  }

  dispose() {
    if (this.tableSolid) {
      this.tableSolid.on = false;
      this.tableSolid = null;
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

registerBossIntro('cx_boss', () => new CuiXuanBossIntro());
