// Task 4 #3 · 首领登场：封寒 · 白门楼（xp_boss / baimen）
// - 进屋前封寒就在半淹的城楼门洞前：单手悬吊在横梁垂下的铁链高处（深水正上方），一旁石柱上捆着杜五；
// - 第一波清完后，他顺着铁链无声滑下，脚尖轻点水面浮木（浮木微微压沉荡出一圈极轻涟漪），借力轻巧落上湿石阶；
// - 落地没有声音（零踏地音、零震屏、零兽吼），刘白微侧耳辨听却毫无声息——「落地没有声音，她听不到他」；
// - 首次 4.30s / 重进 1.65s，纯前向 FK + 零硬切平滑跟拍。
import { reachForProp } from './propContact';
import { plantStance } from '../foes/stageRig';
import * as THREE from 'three';
import { V3 } from '../../engine/world';
import { PADD } from '../../engine/particles';
import { VoxWorld } from '../../look/voxkit';
import { BattleActor } from '../../bestiary/battle';
import { resetPose } from '../../actors/rig';
import { cue } from '../../../audio/cues';
import { fxRing, fxSmoke } from '../../fx/fx';
import { HIDEOUT_PEOPLE } from '../hideout';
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

export const FENGHAN_CHAIN_POS: readonly [number, number, number] = [-1.8, 3.25, -10.8];
export const FENGHAN_LOG_POS: readonly [number, number, number] = [-1.8, 0.14, -9.25];
export const FENGHAN_LAND_POS: readonly [number, number, number] = [-1.8, 0.0, -7.35];
export const DUWU_PILLAR_POS: readonly [number, number, number] = [2.35, 0.0, -10.55];

/** 城楼门前横梁铁链架 + 湿冷深水池 + 捆杜五的石柱（横平竖直体素） */
function buildBaimenChainStage(): {
  group: THREE.Group;
  chainMesh: THREE.Group;
  floatingLog: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = 'fenghanBaimenIntroStage';

  // 1. 两侧湿冷石墩 + 横跨深水上方的残梁铁环（y = 5.95m，不挡平视视线）
  const w = new VoxWorld(0.14, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const ST0 = 0x3b444e;
  const ST1 = 0x56626e;
  const ST2 = 0x768490;
  const WD0 = 0x2f2926;
  const WD1 = 0x483c34;
  const ICE = 0x9ec0d4;

  // 西侧立柱 (local x = -22..-18 => -3.08..-2.52m) 与 东侧捆杜五石柱 (local x = +28..+32 => +3.92..+4.48m，相对 -1.8 即世界 +2.35!)
  bx(-21, 0, -2, -17, 42, 2, ST0);
  bx(-22, 0, -3, -16, 4, 3, ST1);
  bx(-20, 42, -2, -18, 43, 2, ICE);

  // 东侧石柱（捆绑杜五处）
  bx(28, 0, -2, 32, 42, 2, ST0);
  bx(27, 0, -3, 33, 4, 3, ST1);
  bx(28, 8, -3, 32, 14, 3, ST2); // 石柱中段浅色冻石
  // 捆绳横匝（麻绳绕柱）
  bx(27, 6, -3, 33, 6, 3, 0x9c8256);
  bx(27, 9, -3, 33, 9, 3, 0x8a7046);
  bx(27, 12, -3, 33, 12, 3, 0x9c8256);

  // 横跨顶梁（y = 40..43 => 5.60..6.02m）
  bx(-22, 40, -2, 33, 42, 2, WD0);
  bx(-21, 42, -1, 32, 43, 1, WD1);
  bx(-2, 39, -2, 2, 42, 2, 0x262a30); // 中央铁环挂座

  // 湿滑青石阶沿两侧护石（中央落脚处用贴地 2.4cm 薄青石板，确保靴底严丝合缝踩在石面上不埋脚踝）
  bx(-17, 0, 21, -14, 1, 27, ST1);
  bx(14, 0, 21, 17, 1, 27, ST1);

  const frame = buildVoxGroup(w, true);
  frame.position.set(FENGHAN_CHAIN_POS[0], 0, FENGHAN_CHAIN_POS[2]);
  group.add(frame);

  // 贴地湿润青石落脚阶（顶面 y = 0.024m，靴底完全踩在石面上，切入战斗零高度落差）
  const slabMat = new THREE.MeshStandardMaterial({ color: 0x5c6a78, roughness: 0.34, metalness: 0.14 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(3.96, 0.024, 1.04), slabMat);
  slab.position.set(FENGHAN_LAND_POS[0], 0.012, FENGHAN_LAND_POS[2]);
  slab.receiveShadow = true;
  group.add(slab);
  const wetRimMat = new THREE.MeshStandardMaterial({ color: 0x7c8e9e, roughness: 0.22, metalness: 0.22 });
  const wetRim = new THREE.Mesh(new THREE.BoxGeometry(3.64, 0.008, 0.72), wetRimMat);
  wetRim.position.set(FENGHAN_LAND_POS[0], 0.026, FENGHAN_LAND_POS[2]);
  wetRim.receiveShadow = true;
  group.add(wetRim);

  // 2. 垂吊铁链（从横梁 y = 5.75m 垂直垂至水面 y = 0.25m）
  const wc = new VoxWorld(0.07, true);
  for (let y = 4; y <= 82; y += 2) {
    const flip = ((y >> 1) & 1) === 0;
    if (flip) {
      wc.box(-1, y, 0, 1, y + 1, 0, 0x282e36);
      wc.box(0, y, 0, 0, y + 1, 0, 0x525e6c);
    } else {
      wc.box(0, y, -1, 0, y + 1, 1, 0x242a32);
      wc.box(0, y, 0, 0, y + 1, 0, 0x485460);
    }
  }
  const chainMesh = buildVoxGroup(wc, true);
  chainMesh.position.set(FENGHAN_CHAIN_POS[0] + .37, 0, FENGHAN_CHAIN_POS[2] + .12);
  group.add(chainMesh);

  // 3. 城楼下半淹深黑冰水池（覆于 z = -11.4 .. -8.0）
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x0d1c28,
    emissive: 0x163044,
    emissiveIntensity: 0.22,
    roughness: 0.10,
    metalness: 0.36,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 3.6).rotateX(-Math.PI / 2), waterMat);
  pool.position.set(FENGHAN_CHAIN_POS[0], 0.018, -9.65);
  pool.renderOrder = 2;
  group.add(pool);

  // 冷灰水面反光横条（横平竖直）
  const glMat = new THREE.MeshBasicMaterial({ color: 0x86aec4, transparent: true, opacity: 0.26, depthWrite: false });
  for (const [gx, gz, gw] of [[-0.9, -10.3, 1.8], [0.8, -9.8, 1.4], [-0.4, -8.8, 1.5]]) {
    const gm = new THREE.Mesh(new THREE.PlaneGeometry(gw, 0.12).rotateX(-Math.PI / 2), glMat);
    gm.position.set(FENGHAN_CHAIN_POS[0] + gx, 0.024, gz);
    gm.renderOrder = 3;
    group.add(gm);
  }

  // 4. 水面漂浮的湿黑断梁浮木（供封寒脚尖轻点借力，受踩时会真实下压回弹！）
  const wl = new VoxWorld(0.09, true);
  wl.box(-10, 0, -2, 10, 2, 2, 0x362d26);
  wl.box(-9, 2, -2, 9, 2, 1, 0x52453a);
  wl.box(-10, 0, -2, -8, 2, 2, 0x221d1a);
  wl.box(8, 0, -2, 10, 2, 2, 0x221d1a);
  const floatingLog = buildVoxGroup(wl, true);
  floatingLog.position.set(FENGHAN_LOG_POS[0], 0.04, FENGHAN_LOG_POS[2]);
  group.add(floatingLog);

  return { group, chainMesh, floatingLog };
}

// ------------------------------------------------------------------ 纯 FK 姿态：悬吊铁链 → 顺链滑降 → 脚尖点木轻跃 → 无声落地静立
function gripChain(a: BattleActor, slide: number) {
  const socket = a.bones.armL.getWorldPosition(V3(0, 0, 0));
  // 让链沿左肩外侧通过，握点跟住同一列链环。松手前屈肘制动。
  const anchor = V3(FENGHAN_CHAIN_POS[0] + .38, socket.y + .68 - .28 * slide, FENGHAN_CHAIN_POS[2] + .14);
  reachForProp(a, 'L', anchor, 1 - smooth((slide - .84) / .16));
  if (a.bones.offhand) a.bones.offhand.visible = false;
}

function poseFengHanHangChain(a: BattleActor, t: number) {
  const b = a.bones;
  resetPose(b);
  const sway = Math.sin(t * 2.1) * 0.05;
  a.body.rotation.set(0.06, 0, sway);
  mov(b.hips, 0, 0.08, 0);
  rot(b.spine, -0.06, 0.12, sway * 0.5);
  rot(b.chest, -0.04, 0.10, 0);
  rot(b.head, 0.24, -0.14, 0); // 低头冷眼俯视下方
  // 左手高攀紧扣铁链，右手下垂蓄着寒针/袖刃
  rot(b.armL, -2.85, 0.12, 0.22);
  rot(b.foreL, -0.35, 0, 0);
  rot(b.armR, 0.28, -0.16, -0.24);
  rot(b.foreR, -0.58, 0, 0);
  // 双腿一屈一勾轻缠铁链，悬于深水上方
  rot(b.legL, -0.78, 0.12, 0.10); rot(b.shinL, 1.42); rot(b.footL, 0.35);
  rot(b.legR, -0.24, -0.12, -0.08); rot(b.shinR, 0.62); rot(b.footR, 0.28);
  if (b.cape) rot(b.cape, 0.28 + 0.10 * Math.sin(t * 4.5), 0, sway * 1.4);
}

function poseFengHanSlideChain(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  const k = clamp(u, 0, 1);
  a.body.rotation.set(0.04, 0, 0);
  mov(b.hips, 0, 0.04, 0);
  rot(b.spine, 0.12 * k, 0.08, 0);
  rot(b.head, 0.28, -0.06, 0);
  // 双手轻夹铁链丝滑下溜
  rot(b.armL, -2.55 + 0.35 * k, 0.22, 0.18);
  rot(b.foreL, -0.62, 0, 0);
  rot(b.armR, -1.85 + 0.55 * k, -0.28, -0.18);
  rot(b.foreR, -0.78, 0, 0);
  rot(b.legL, -0.92, 0.08, 0.08); rot(b.shinL, 1.55); rot(b.footL, 0.22);
  rot(b.legR, -0.45, -0.08, -0.08); rot(b.shinR, 0.95); rot(b.footR, 0.18);
  if (b.cape) rot(b.cape, 0.72 + 0.20 * k, 0, 0);
}

function poseFengHanToeTapArc(a: BattleActor, u: number, firstArc: boolean) {
  const b = a.bones;
  resetPose(b);
  const k = clamp(u, 0, 1);
  const mid = Math.sin(k * Math.PI);
  if (b.offhand) b.offhand.visible = true;
  const contact = firstArc ? smooth((k - .74) / .26) : 1 - smooth(k / .21);
  const reach = firstArc ? 0 : smooth((k - .65) / .35);
  a.body.rotation.set(.17 * mid + .08 * contact, 0, -.065 * contact);
  mov(b.hips, 0, -.055 * contact + .025 * mid, 0);
  rot(b.spine, 0.24, -0.12 * mid, 0);
  rot(b.head, -0.12, 0.06, 0);
  // 轻灵点水身法：右足足尖向下轻点，左腿微收后展，双袖展开如寒鸦掠水
  rot(b.legR, -.15 - .17 * contact, 0, -0.06);
  rot(b.shinR, .23 + .35 * contact);
  rot(b.footR, .35 + .13 * contact - .26 * reach); // 足尖绷直轻点！
  rot(b.legL, -.5 - .28 * mid + .38 * reach, 0.10, 0.12);
  rot(b.shinL, .83 + .51 * mid - .56 * reach);
  rot(b.footL, .25 - .35 * reach);
  rot(b.armL, -.35, -.15, .72 + .34 * mid - .26 * reach);
  rot(b.foreL, -0.42, 0, 0);
  rot(b.armR, -.25, .15, -.72 - .26 * mid + .26 * reach);
  rot(b.foreR, -0.48, 0, 0);
  if (b.cape) rot(b.cape, 0.85, 0, 0);
}

function poseFengHanSilentLand(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = clamp(u, 0, 1);
  // 极轻极稳的吸震浅蹲 → 缓缓直起身形（全无重落地感）
  const dip = k < 0.32 ? smooth(k / 0.18) : 1 - smooth((k - 0.32) / 0.68);
  const poise = k < 0.40 ? 0 : smooth((k - 0.40) / 0.60);
  const trail = 1 - smooth(k / .30);
  mov(b.hips, 0, -.12 * dip, 0);
  rot(b.spine, .24 * trail + .26 * dip - 0.04 * poise, -0.10 * poise, 0);
  rot(b.chest, 0.10 * dip, 0.12 * poise, 0);
  rot(b.head, -.12 * trail - .14 * dip + 0.04 * poise, -0.04 * poise, 0);
  rot(b.legL, -0.62 * dip - 0.06 * poise, 0.10, 0.10);
  rot(b.shinL, 1.05 * dip + 0.08 * poise);
  rot(b.footL, -0.35 * dip);
  rot(b.legR, -0.54 * dip + 0.06 * poise, -0.10, -0.10);
  rot(b.shinR, 0.92 * dip + 0.08 * poise);
  rot(b.footR, -0.32 * dip);
  // 落地收袖按于身侧，右手微抬寒针指尖
  rot(b.armR, -.25 * trail - .45 * poise + .20 * dip, -.18, -.46 * trail - .32 * dip - .18 * poise);
  rot(b.foreR, -0.72 * poise - 0.35 * dip, 0, 0);
  rot(b.armL, -.35 * trail + .18 * poise + .15 * dip, .12, .46 * trail + .35 * dip + .14 * poise);
  rot(b.foreL, -0.48, 0, 0);
  plantStance(a, .045, -.065, smooth(k / .17));
  if (b.cape) rot(b.cape, .85 * trail + .36 * dip + .14 * poise, 0, 0);
}

/** 杜五被绑在石柱上的微颤挣扎姿态 */
function poseDuWuBound(a: BattleActor, t: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  // 反绑下只能用胸口喘气。抬眼求助先于背脊挺起，气泄后歪向一边。
  const breath = Math.sin(t * 3.8) + 0.24 * Math.sin(t * 7.6);
  const look = Math.max(0, Math.sin(t * 1.35 + 0.8)) ** 3;
  const strain = Math.max(0, Math.sin(t * 1.35 + 0.49)) ** 3;
  mov(b.hips, 0, -0.36, 0);
  rot(b.spine, 0.22 - 0.13 * strain, 0.035 * breath, -0.045 * (1 - strain));
  rot(b.chest, 0.14 + 0.04 * breath, -0.02 * breath, 0);
  rot(b.head, 0.31 - 0.48 * look + 0.034 * breath, 0.16 * look, -0.08 * (1 - look));
  // 双臂反绑于石柱后
  rot(b.armL, 0.65, -0.42, 0.18); rot(b.foreL, -0.92, 0, 0);
  rot(b.armR, 0.65, 0.42, -0.18); rot(b.foreR, -0.92, 0, 0);
  // 双膝跪坐石座旁
  rot(b.legL, -1.25, 0.12, 0.10); rot(b.shinL, 1.38);
  rot(b.legR, -1.22, -0.12, -0.10); rot(b.shinR, 1.35);
}

class FengHanBossIntro implements BossIntroChoreo {
  readonly bossKind = 'xp_boss' as const;
  readonly roomId = 'baimen';
  readonly firstDur = 4.30;
  readonly repeatDur = 1.65;

  private stage: ReturnType<typeof buildBaimenChainStage> | null = null;
  private pillarSolid: Solid | null = null;
  private watcher: BattleActor | null = null;
  private boundDuwu: BattleActor | null = null;
  private watcherT = 0;

  private ctx: BossIntroStartCtx | null = null;
  private heroPlan = { start: new THREE.Vector3(), stop: new THREE.Vector3(), walkDur: 0 };
  private slideSfxFired = false;
  private logTapped = false;
  private silentLanded = false;
  private bannerFired = false;
  private logDip = 0;

  mount(mctx: BossIntroMountCtx) {
    this.stage = buildBaimenChainStage();
    mctx.root.add(this.stage.group);

    this.pillarSolid = mctx.solids.add({
      kind: 'cover',
      shape: 'box',
      x: DUWU_PILLAR_POS[0],
      z: DUWU_PILLAR_POS[2],
      hx: 0.72,
      hz: 0.72,
      maxY: 4.5,
      baseY: 0,
      slam: true,
    });

    // 杜五捆在东侧石柱上（从进屋第一帧起就看得见！）
    const dw = new BattleActor(HIDEOUT_PEOPLE.duwu);
    dw.root.name = 'baimenBoundDuwu';
    dw.home.set(DUWU_PILLAR_POS[0], 0, DUWU_PILLAR_POS[2] + 0.56);
    dw.off.set(0, 0, 0);
    dw.yaw = 0;
    dw.root.position.copy(dw.home);
    dw.root.rotation.y = 0;
    poseDuWuBound(dw, 0);
    this.stage.group.add(dw.root);
    this.boundDuwu = dw;

    // Frame 0: 封寒单手悬吊在横梁铁链上，悬于深水正上方！
    const w = new BattleActor('xp_boss');
    w.root.name = 'fenghanChainWatcher';
    w.home.set(FENGHAN_CHAIN_POS[0], FENGHAN_CHAIN_POS[1], FENGHAN_CHAIN_POS[2]);
    w.off.set(0, 0, 0);
    w.yaw = 0;
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    w.setRunning(false);
    poseFengHanHangChain(w, 0);
    gripChain(w, 0);
    this.stage.group.add(w.root);
    this.watcher = w;
    this.watcherT = 0;
  }

  updateWatcher(dt: number, _heroPos: THREE.Vector3 | null, hiddenForShift: boolean) {
    if (this.stage) this.stage.group.visible = !hiddenForShift;
    if (this.pillarSolid) this.pillarSolid.on = !hiddenForShift;
    if (hiddenForShift) return;
    this.watcherT += dt;
    if (this.boundDuwu) {
      this.boundDuwu.update(dt);
      poseDuWuBound(this.boundDuwu, this.watcherT);
      this.boundDuwu.root.position.set(DUWU_PILLAR_POS[0], 0, DUWU_PILLAR_POS[2] + 0.56);
    }
    if (this.stage) {
      // 浮木随冷水微微起伏
      this.stage.floatingLog.position.y = 0.04 + Math.sin(this.watcherT * 2.2) * 0.025;
      this.stage.floatingLog.rotation.z = Math.sin(this.watcherT * 1.7) * 0.03;
    }
    const w = this.watcher;
    if (!w || !w.root.visible) return;
    w.home.set(FENGHAN_CHAIN_POS[0], FENGHAN_CHAIN_POS[1], FENGHAN_CHAIN_POS[2]);
    w.off.set(0, 0, 0);
    w.update(dt);
    poseFengHanHangChain(w, this.watcherT);
    gripChain(w, 0);
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
  }

  start(sctx: BossIntroStartCtx) {
    this.ctx = sctx;
    this.slideSfxFired = false;
    this.logTapped = false;
    this.silentLanded = false;
    this.bannerFired = false;
    this.logDip = 0;

    if (this.watcher) this.watcher.root.visible = false;

    this.heroPlan = planHeroSafeStop(sctx.heroPos, [FENGHAN_LAND_POS[0], FENGHAN_LAND_POS[2]], {
      repeat: sctx.repeat,
      minClearDist: 4.0,
      safeZ: -2.2,
      clampX: [-4.5, 4.5],
    });
    initHeroForIntro(sctx.heroActor, this.heroPlan.start, this.heroPlan.stop, this.heroPlan.walkDur, [FENGHAN_CHAIN_POS[0], FENGHAN_CHAIN_POS[2]]);

    sctx.bossPos.set(FENGHAN_CHAIN_POS[0], FENGHAN_CHAIN_POS[1], FENGHAN_CHAIN_POS[2]);
    sctx.bossActor.root.visible = true;
    sctx.bossActor.home.copy(sctx.bossPos);
    sctx.bossActor.off.set(0, 0, 0);
    sctx.bossActor.yaw = 0;
    sctx.bossActor.root.position.copy(sctx.bossPos);
    sctx.bossActor.root.rotation.y = 0;
    sctx.bossActor.setRunning(false);
    poseFengHanHangChain(sctx.bossActor, this.watcherT);
    gripChain(sctx.bossActor, 0);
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

    if (this.boundDuwu) {
      this.boundDuwu.update(dt);
      poseDuWuBound(this.boundDuwu, this.watcherT + t);
      this.boundDuwu.root.position.set(DUWU_PILLAR_POS[0], 0, DUWU_PILLAR_POS[2] + 0.56);
    }

    const rep = s.repeat;
    const tHangEnd = rep ? 0.16 : 1.10;
    const tSlideEnd = rep ? 0.58 : 1.92;
    const tLogHit = rep ? 0.84 : 2.30;
    const tLand = rep ? 1.12 : 2.75;

    ba.setRunning(false);
    let phase = 'hang';

    if (t < tHangEnd) {
      phase = 'hang';
      bp.set(FENGHAN_CHAIN_POS[0], FENGHAN_CHAIN_POS[1], FENGHAN_CHAIN_POS[2]);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseFengHanHangChain(ba, this.watcherT + t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = 0;
      gripChain(ba, 0);
    } else if (t < tSlideEnd) {
      phase = 'slide';
      if (!this.slideSfxFired) {
        this.slideSfxFired = true;
        // 仅极轻的一声铁链微擦，凸显下坠无声
        cue('click', 0.24);
      }
      const u = clamp((t - tHangEnd) / Math.max(0.05, tSlideEnd - tHangEnd), 0, 1);
      const y = lerp(FENGHAN_CHAIN_POS[1], 1.15, smooth(u));
      bp.set(FENGHAN_CHAIN_POS[0], y, FENGHAN_CHAIN_POS[2]);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseFengHanSlideChain(ba, u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
      gripChain(ba, u);
    } else if (t < tLogHit) {
      phase = 'hop';
      const u = clamp((t - tSlideEnd) / Math.max(0.05, tLogHit - tSlideEnd), 0, 1);
      const x = lerp(FENGHAN_CHAIN_POS[0], FENGHAN_LOG_POS[0], u);
      const z = lerp(FENGHAN_CHAIN_POS[2], FENGHAN_LOG_POS[2], u);
      const y = lerp(1.15, FENGHAN_LOG_POS[1], u) + 4 * u * (1-u) * .34;
      bp.set(x, y, z);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 5.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseFengHanToeTapArc(ba, u, true);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    } else if (t < tLand) {
      phase = 'hop';
      if (!this.logTapped) {
        this.logTapped = true;
        this.logDip = 1.0;
        // 脚尖点浮木只荡起一圈细薄无声水纹（刻意不播重水花音！）
        if (PADD) {
          fxRing(V3(FENGHAN_LOG_POS[0], 0.04, FENGHAN_LOG_POS[2]), 0x9ed0e4, 1.85, { life: 0.72, width: 0.05, bright: 1.0 });
        }
      }
      const u = clamp((t - tLogHit) / Math.max(0.05, tLand - tLogHit), 0, 1);
      const x = lerp(FENGHAN_LOG_POS[0], FENGHAN_LAND_POS[0], u);
      const z = lerp(FENGHAN_LOG_POS[2], FENGHAN_LAND_POS[2], u);
      const y = lerp(FENGHAN_LOG_POS[1], 0.0, u) + 4 * u * (1-u) * .64;
      bp.set(x, y, z);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 6.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseFengHanToeTapArc(ba, u, false);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    } else {
      phase = 'silent_land';
      if (!this.silentLanded) {
        this.silentLanded = true;
        // 核心特点：落地完全没有声音！不震屏、不吼叫、只浮一缕寒雾
        if (PADD) {
          fxSmoke(V3(FENGHAN_LAND_POS[0], 0.12, FENGHAN_LAND_POS[2]), 0xa8c6d8, 4, { r: 0.35, spd: 0.45, up: 0.25, s: 0.26, life: 0.65, alpha: 0.32 });
        }
      }
      const u = clamp((t - tLand) / Math.max(0.05, dur - tLand), 0, 1);
      if (!this.bannerFired && u >= 0.35) {
        this.bannerFired = true;
        s.onBanner();
      }
      bp.set(FENGHAN_LAND_POS[0], 0.0, FENGHAN_LAND_POS[2]);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 6.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseFengHanSilentLand(ba, u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    }

    // 浮木受踩下沉与轻晃回弹
    if (this.stage) {
      this.logDip = Math.max(0, this.logDip - dt * 2.4);
      const wave = Math.sin((this.watcherT + t) * 3.0) * 0.025;
      this.stage.floatingLog.position.y = 0.04 + wave - 0.13 * Math.sin(this.logDip * Math.PI);
      this.stage.floatingLog.rotation.x = 0.14 * this.logDip;
    }

    return phase;
  }

  camPose(normal: BossIntroCamPose, t: number, dur: number): BossIntroCamPose | null {
    const s = this.ctx;
    if (!s) return null;
    const bp = s.bossPos;

    // 关键帧 0（东侧低角仰拍）：完整同框铁链上悬吊的封寒、下方冰水浮木，以及右柱捆着的杜五！
    const k0Base = V3(2.85, 2.35, -3.45);
    const k0Look = V3(-0.35, 2.85, -10.70);
    const k0Fov = 45;

    // 关键帧 1（顺链滑降 + 点木掠水）：随人物下落平滑下压，拍清足尖轻点浮木与石阶无声落脚
    const k1Base = V3(3.45, 2.65, -2.60);
    const k1Look = V3(-1.45, Math.max(0.85, bp.y * 0.55 + 0.75), lerp(-10.4, -7.8, smooth(clamp((t - 1.1) / 1.7, 0, 1))));
    const k1Fov = 43;

    // 关键帧 2（石阶无声定格 + 杜五仍在后景石柱，随后平滑落回战斗镜头）
    const k2Base = V3(2.40, 2.55, -2.05);
    const k2Look = V3(-1.10, 1.15, -7.85);
    const k2Fov = 42;

    if (s.repeat) {
      if (t < 0.35) {
        const p = smooth(t / 0.35);
        return { base: normal.base.clone().lerp(k1Base, p), look: normal.look.clone().lerp(k1Look, p), fov: lerp(normal.fov, k1Fov, p) };
      }
      if (t < 1.15) {
        const p = smooth((t - 0.35) / 0.80);
        return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
      }
      const p = smooth((t - 1.15) / Math.max(0.05, dur - 1.15));
      return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
    }

    if (t < 0.50) {
      const p = smooth(t / 0.50);
      return { base: normal.base.clone().lerp(k0Base, p), look: normal.look.clone().lerp(k0Look, p), fov: lerp(normal.fov, k0Fov, p) };
    }
    if (t < 2.75) {
      const p = smooth((t - 0.50) / 2.25);
      return { base: k0Base.clone().lerp(k1Base, p), look: k0Look.clone().lerp(k1Look, p), fov: lerp(k0Fov, k1Fov, p) };
    }
    if (t < 3.65) {
      const p = smooth((t - 2.75) / 0.90);
      return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
    }
    const p = smooth((t - 3.65) / Math.max(0.05, dur - 3.65));
    return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
  }

  finishImmediate() {
    const s = this.ctx;
    if (!s) return;
    if (this.watcher) this.watcher.root.visible = false;
    s.heroPos.copy(this.heroPlan.stop);
    s.heroActor.home.copy(s.heroPos);
    s.heroActor.off.set(0, 0, 0);
    s.bossPos.set(FENGHAN_LAND_POS[0], 0, FENGHAN_LAND_POS[2]);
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
    if (this.pillarSolid) {
      this.pillarSolid.on = false;
      this.pillarSolid = null;
    }
    if (this.watcher) {
      this.watcher.root.parent?.remove(this.watcher.root);
      this.watcher.dispose();
      this.watcher = null;
    }
    if (this.boundDuwu) {
      this.boundDuwu.root.parent?.remove(this.boundDuwu.root);
      this.boundDuwu.dispose();
      this.boundDuwu = null;
    }
    disposeThreeGroup(this.stage?.group);
    this.stage = null;
    this.ctx = null;
  }
}

registerBossIntro('xp_boss', () => new FengHanBossIntro());
