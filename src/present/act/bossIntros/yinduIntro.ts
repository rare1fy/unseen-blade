// Task 4 #7 · 首领登场：殷毒 · 百草丹炉台（nr2_boss / nr2_boss_kiln）
// - 进屋前大丹炉前翻涌着一团厚重墨绿体素毒雾块阵（纯横平竖直实心体素簇，零半透明雾片），殷毒藏身雾中完全看不见；
// - 第一波清完后，先听见青铜药铃由远及近三声脆响（每一声荡出一圈越来越近的翡翠声波环）——「先听见、后看见」；
// - 第三声药铃落定，周身 24 簇墨绿体素毒雾被一股无形气浪向外推开一圈并沉散，殷毒缓步走出雾心，举铃显身、名牌亮起；
// - 首次 4.35s（播完直接无缝衔接现成的杜五高潮三段演出）/ 重进 1.65s 直入开打，纯前向 FK + 零硬切平滑跟拍。
import * as THREE from 'three';
import { V3 } from '../../engine/world';
import { PADD } from '../../engine/particles';
import { VoxWorld } from '../../look/voxkit';
import { BattleActor } from '../../bestiary/battle';
import { resetPose } from '../../actors/rig';
import { cue } from '../../../audio/cues';
import { fxRing, fxSmoke, fxEmbers } from '../../fx/fx';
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

// nr2_boss_kiln (19×15): 3-story furnace at (0.49, -5.0), open bluestone center z ∈ [-1.5, +4.0], hero at (0, 0, +7.2)
export const YINDU_MIST_CENTER: readonly [number, number, number] = [0.49, 0.0, 0.45];
export const YINDU_HIDE_POS: readonly [number, number, number] = [0.49, 0.0, -0.10];
export const YINDU_STAND_POS: readonly [number, number, number] = [0.49, 0.0, 2.55];

interface MistPillar {
  mesh: THREE.Group;
  angle: number;
  baseR: number;
  partDist: number;
  phase: number;
  inner: boolean;
}

/** 层叠墨绿/翡翠实心体素毒雾簇（24 簇分内外两环，严守体素大块面规则，零软透明雾片！）+ 手持青铜药铃 */
function buildToxicMistStage(): {
  group: THREE.Group;
  pillars: MistPillar[];
  bellProp: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = 'yinduMistIntroStage';

  const pillars: MistPillar[] = [];
  const C0 = 0x10221c; // 极深墨潭影
  const C1 = 0x17362b; // 深墨绿毒雾主块
  const C2 = 0x225440; // 中段幽翠块
  const C3 = 0x2f7658; // 雾顶冷翠边
  const VEN = 0x1ee694; // 底部微亮翡翠毒气核

  const makeCluster = (wHalf: number, hVox: number, dHalf: number, seed: number, inner: boolean): THREE.Group => {
    const w = new VoxWorld(0.14, true);
    const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
      w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
    };
    // 宽厚底部压地（零悬空）
    bx(-wHalf, 0, -dHalf, wHalf, Math.max(3, Math.floor(hVox * 0.45)), dHalf, seed % 2 === 0 ? C0 : C1);
    // 中段阶梯收缩的厚实雾块
    const mw = Math.max(2, wHalf - 1);
    const md = Math.max(2, dHalf - 1);
    bx(-mw, Math.floor(hVox * 0.38), -md, mw, Math.floor(hVox * 0.78), md, C1);
    bx(-mw + 1, Math.floor(hVox * 0.74), -md + 1, mw - 1, hVox, md - 1, inner ? C2 : C3);
    // 顶冠一小簇微错落的体素云头
    if (hVox >= 12) {
      const ox = (seed % 3) - 1;
      bx(-2 + ox, hVox, -2, 2 + ox, hVox + 2, 2, C3);
    }
    // 底部偶尔透出一截亮翡翠毒光缝，强化「百草毒雾」质感
    if (seed % 3 === 0) {
      bx(-mw + 1, 1, md, mw - 1, 2, md, VEN, 1);
    }
    return buildVoxGroup(w, false);
  };

  // 内环 10 簇高厚墨绿毒雾柱（高 2.4~3.2m，围在 (0.49, 0.45) 正中完全罩死殷毒，进屋与前两声铃响完全看不见人！）
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + 0.18;
    const baseR = i < 3 ? 0.55 + (i * 0.25) : 1.05 + (i % 3) * 0.26;
    const hVox = 17 + (i % 4) * 2; // 2.38..3.22m，高过殷毒斗笠！
    const mesh = makeCluster(4 + (i % 2), hVox, 4, i, true);
    mesh.position.set(
      YINDU_MIST_CENTER[0] + Math.cos(angle) * baseR,
      0,
      YINDU_MIST_CENTER[2] + Math.sin(angle) * baseR * 0.85,
    );
    group.add(mesh);
    pillars.push({ mesh, angle, baseR, partDist: 3.8 + (i % 3) * 0.65, phase: i * 0.9, inner: true });
  }

  // 外环 14 簇低矮阶梯毒雾块（高 0.85~1.85m，自然过渡到青石台面）
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2 + 0.05;
    const baseR = 1.95 + (i % 3) * 0.38;
    const hVox = 6 + (i % 4) * 2; // 0.84..1.68m
    const mesh = makeCluster(4, hVox, 3 + (i % 2), i + 10, false);
    mesh.position.set(
      YINDU_MIST_CENTER[0] + Math.cos(angle) * baseR,
      0,
      YINDU_MIST_CENTER[2] + Math.sin(angle) * baseR * 0.85,
    );
    group.add(mesh);
    pillars.push({ mesh, angle, baseR, partDist: 3.4 + (i % 4) * 0.55, phase: i * 0.65 + 1.1, inner: false });
  }

  // 殷毒手中青铜药铃（金铜铃身 + 碧绿流苏）
  const wb = new VoxWorld(0.038, true);
  wb.box(0, 3, 0, 0, 6, 0, 0x3b2c1e); // 铃柄
  wb.box(-1, 2, -1, 1, 2, 1, 0xb88c3c); // 铃肩
  wb.box(-2, 0, -2, 2, 1, 2, 0xd8ad46); // 铜铃口
  wb.box(0, -1, 0, 0, -1, 0, VEN, 1); // 翡翠铃舌
  const bellProp = buildVoxGroup(wb, true);
  bellProp.visible = false;
  group.add(bellProp);

  return { group, pillars, bellProp };
}

// ------------------------------------------------------------------ 纯 FK 姿态：雾中潜行摇铃 → 破雾缓步走出 → 举药铃定格
function poseYinDuWalkOut(a: BattleActor, phase: number, walkWeight: number, bellLift: number, bellShake: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const w = clamp(walkWeight, 0, 1);
  const s = Math.sin(phase) * w;
  const lift = smooth(clamp(bellLift, 0, 1));
  mov(b.hips, 0, Math.abs(Math.cos(phase)) * 0.03 * w, 0);
  rot(b.spine, 0.06, -s * 0.08, 0);
  rot(b.chest, 0.04, s * 0.06, 0);
  rot(b.head, 0.08 - 0.12 * lift, Math.sin(bellShake * 0.4) * 0.06, 0); // 压低黑竹笠缓缓抬首
  rot(b.legL, s * 0.42); rot(b.shinL, Math.max(0, -s) * 0.48);
  rot(b.legR, -s * 0.42); rot(b.shinR, Math.max(0, s) * 0.48);
  // 左手缓缓举起青铜药铃微晃，右手斜拄淬毒蛇杖
  rot(b.armL, lerp(-0.38, -1.32, lift), lerp(0.18, 0.24, lift), lerp(0.14, 0.28 + Math.sin(bellShake * 18) * 0.14, lift));
  rot(b.foreL, lerp(-0.62, -0.78, lift), 0, 0);
  rot(b.armR, -0.24 + s * 0.16, -0.18, -0.18);
  rot(b.foreR, -0.58, 0, 0);
}

class YinDuBossIntro implements BossIntroChoreo {
  readonly bossKind = 'nr2_boss' as const;
  readonly roomId = 'nr2_boss_kiln';
  readonly firstDur = 4.35;
  readonly repeatDur = 1.65;

  private stage: ReturnType<typeof buildToxicMistStage> | null = null;
  private watcher: BattleActor | null = null;
  private watcherT = 0;

  private ctx: BossIntroStartCtx | null = null;
  private heroPlan = { start: new THREE.Vector3(), stop: new THREE.Vector3(), walkDur: 0 };
  private bellCount = 0;
  private partSfxFired = false;
  private finalBellFired = false;
  private bannerFired = false;
  private mistCleared = false;

  private updateMist(partFrac: number, timeS: number) {
    if (!this.stage) return;
    const p = smooth(clamp(partFrac, 0, 1));
    const gone = p >= 0.995;
    for (const pil of this.stage.pillars) {
      if (gone) {
        pil.mesh.visible = false;
        continue;
      }
      pil.mesh.visible = true;
      const r = pil.baseR + pil.partDist * p;
      const heave = Math.sin(timeS * 2.1 + pil.phase) * 0.08 * (1 - p);
      pil.mesh.position.set(
        YINDU_MIST_CENTER[0] + Math.cos(pil.angle) * r,
        heave - p * 0.35,
        YINDU_MIST_CENTER[2] + Math.sin(pil.angle) * r * 0.85,
      );
      const scaleY = Math.max(0.02, 1.0 - p * 0.96);
      const scaleXZ = 1.0 + p * 0.18;
      pil.mesh.scale.set(scaleXZ, scaleY, scaleXZ);
    }
  }

  private syncBellProp(bossPos: THREE.Vector3, bossYaw: number, lift: number, shakeT: number, show: boolean) {
    if (!this.stage) return;
    const bp = this.stage.bellProp;
    bp.visible = show;
    if (!show) return;
    const cosY = Math.cos(bossYaw);
    const sinY = Math.sin(bossYaw);
    const k = smooth(clamp(lift, 0, 1));
    const sw = Math.sin(shakeT * 18) * 0.18 * k;
    // 左手前方位置
    bp.position.set(
      bossPos.x + cosY * 0.44 + sinY * (0.42 + 0.16 * k),
      bossPos.y + lerp(0.95, 1.48, k),
      bossPos.z - sinY * 0.44 + cosY * (0.42 + 0.16 * k),
    );
    bp.rotation.set(sw, bossYaw, sw * 0.8);
  }

  mount(mctx: BossIntroMountCtx) {
    this.stage = buildToxicMistStage();
    mctx.root.add(this.stage.group);

    // Frame 0: 殷毒就藏在厚重墨绿体素毒雾阵内（先听见、后看见，但人从进屋起就在雾中！）
    const w = new BattleActor('nr2_boss');
    w.root.name = 'yinduMistWatcher';
    w.home.set(YINDU_HIDE_POS[0], 0, YINDU_HIDE_POS[2]);
    w.off.set(0, 0, 0);
    w.yaw = 0;
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
    w.setRunning(false);
    poseYinDuWalkOut(w, 0, 0, 0.25, 0);
    // 雾阵完全遮蔽他（视觉上真的看不见，只有翻涌的毒雾）
    this.stage.group.add(w.root);
    this.watcher = w;
    this.watcherT = 0;
    this.mistCleared = false;
    this.updateMist(0, 0);
  }

  updateWatcher(dt: number, _heroPos: THREE.Vector3 | null, hiddenForShift: boolean) {
    if (this.stage) this.stage.group.visible = !hiddenForShift && !this.mistCleared;
    if (hiddenForShift || this.mistCleared) return;
    this.watcherT += dt;
    this.updateMist(0, this.watcherT);
    const w = this.watcher;
    if (!w || !w.root.visible) return;
    w.home.set(YINDU_HIDE_POS[0], 0, YINDU_HIDE_POS[2]);
    w.off.set(0, 0, 0);
    w.update(dt);
    poseYinDuWalkOut(w, 0, 0, 0.25, 0);
    w.root.position.copy(w.home);
    w.root.rotation.y = 0;
  }

  start(sctx: BossIntroStartCtx) {
    this.ctx = sctx;
    this.bellCount = 0;
    this.partSfxFired = false;
    this.finalBellFired = false;
    this.bannerFired = false;
    this.mistCleared = false;

    if (this.stage) this.stage.group.visible = true;
    if (this.watcher) this.watcher.root.visible = false;

    this.heroPlan = planHeroSafeStop(sctx.heroPos, [YINDU_STAND_POS[0], YINDU_STAND_POS[2]], {
      repeat: sctx.repeat,
      minClearDist: 4.3,
      safeZ: 7.2,
      clampX: [-4.5, 4.5],
    });
    initHeroForIntro(
      sctx.heroActor,
      this.heroPlan.start,
      this.heroPlan.stop,
      this.heroPlan.walkDur,
      [YINDU_MIST_CENTER[0], YINDU_MIST_CENTER[2]],
    );

    const startZ = sctx.repeat ? 0.55 : YINDU_HIDE_POS[2];
    sctx.bossPos.set(YINDU_HIDE_POS[0], 0, startZ);
    sctx.bossActor.root.visible = true;
    sctx.bossActor.home.copy(sctx.bossPos);
    sctx.bossActor.off.set(0, 0, 0);
    sctx.bossActor.yaw = 0;
    sctx.bossActor.root.position.copy(sctx.bossPos);
    sctx.bossActor.root.rotation.y = 0;
    sctx.bossActor.setRunning(false);
    poseYinDuWalkOut(sctx.bossActor, 0, 0, 0.35, 0);
    this.updateMist(sctx.repeat ? 0.12 : 0, this.watcherT);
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
    const tPartStart = rep ? 0.28 : 1.92;
    const tPartEnd = rep ? 1.15 : 3.25;

    ba.setRunning(false);
    let phase = 'hidden_bells';

    if (t < tPartStart) {
      phase = 'hidden_bells';
      // 首次：三声由远及近的青铜药铃（0.35s / 1.05s / 1.72s），每声从雾里荡出越来越宽的翡翠声波环！
      const bellTimes = rep ? [0.12] : [0.35, 1.05, 1.72];
      while (this.bellCount < bellTimes.length && t >= bellTimes[this.bellCount]) {
        const idx = this.bellCount;
        this.bellCount++;
        const vol = rep ? 0.85 : [0.40, 0.70, 1.00][idx];
        const note = rep ? 2 : idx;
        cue('bell', vol, note);
        if (PADD) {
          const rad = rep ? 3.8 : [2.3, 3.5, 4.9][idx];
          fxRing(V3(YINDU_MIST_CENTER[0], 0.14 + idx * 0.06, YINDU_MIST_CENTER[2] + idx * 0.25), 0x4ef686, rad, {
            life: 0.72, width: 0.10, bright: 1.4,
          });
          fxEmbers(V3(YINDU_MIST_CENTER[0], 0.8, YINDU_MIST_CENTER[2]), 0x38e878, 5 + idx * 3, { r: 1.4, up: 1.5, life: 0.7 });
        }
      }

      // 雾中缓步贴近雾沿（依然被实心体素雾柱挡严实，真正「只闻其铃不见其人」）
      const creepU = smooth(clamp(t / Math.max(0.05, tPartStart), 0, 1));
      const z = lerp(rep ? 0.55 : YINDU_HIDE_POS[2], 0.75, creepU);
      bp.set(YINDU_HIDE_POS[0], 0, z);
      ba.yaw = 0;
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseYinDuWalkOut(ba, creepU * Math.PI * 1.4, 0.5, 0.55, t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = 0;
      this.updateMist(rep ? 0.12 + 0.10 * creepU : 0.06 * creepU, this.watcherT + t);
      this.syncBellProp(bp, 0, 0.55, t, false);
    } else if (t < tPartEnd) {
      phase = 'mist_part_emerge';
      if (!this.partSfxFired) {
        this.partSfxFired = true;
        cue('poison', 0.78);
        cue('whoosh', 0.62);
        if (PADD) {
          fxRing(V3(YINDU_MIST_CENTER[0], 0.18, YINDU_MIST_CENTER[2] + 0.5), 0x62ffa0, 5.8, { life: 0.85, width: 0.16, bright: 1.6 });
          fxSmoke(V3(YINDU_MIST_CENTER[0], 0.85, YINDU_MIST_CENTER[2] + 0.5), 0x266246, 12, { r: 2.0, spd: 3.2, up: 0.9, s: 0.52, life: 0.85, alpha: 0.45 });
        }
      }
      const u = clamp((t - tPartStart) / Math.max(0.05, tPartEnd - tPartStart), 0, 1);
      const ease = smooth(u);
      // 毒雾从他身边推开一圈并沉散，殷毒缓步踏出雾心！
      this.updateMist(clamp(0.10 + u * 0.92, 0, 1), this.watcherT + t);
      const z = lerp(0.75, YINDU_STAND_POS[2], ease);
      bp.set(YINDU_STAND_POS[0], 0, z);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 4.5);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseYinDuWalkOut(ba, ease * Math.PI * 3.0, u < 0.88 ? 1.0 : (1 - u) / 0.12, lerp(0.55, 0.95, ease), t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
      this.syncBellProp(bp, ba.yaw, lerp(0.55, 0.95, ease), t, u > 0.18);
    } else {
      phase = 'bell_banner';
      const u = clamp((t - tPartEnd) / Math.max(0.05, dur - tPartEnd), 0, 1);
      if (!this.finalBellFired) {
        this.finalBellFired = true;
        cue('bell', 0.92, 2);
        if (PADD) {
          fxRing(V3(YINDU_STAND_POS[0], 0.12, YINDU_STAND_POS[2]), 0x4ef686, 3.1, { life: 0.72, width: 0.09, bright: 1.4 });
        }
      }
      if (!this.bannerFired && u >= 0.18) {
        this.bannerFired = true;
        s.onBanner();
      }
      this.updateMist(1.0, this.watcherT + t);
      this.mistCleared = true;
      bp.set(YINDU_STAND_POS[0], 0, YINDU_STAND_POS[2]);
      ba.yaw = approachAngle(ba.yaw, Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z), dt * 5.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseYinDuWalkOut(ba, 0, 0, 1.0 - 0.15 * u, t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
      this.syncBellProp(bp, ba.yaw, 1.0 - 0.15 * u, t, u < 0.88);
    }

    return phase;
  }

  camPose(normal: BossIntroCamPose, t: number, dur: number): BossIntroCamPose | null {
    const s = this.ctx;
    if (!s) return null;

    // 关键帧 0（正南略偏东低拍）：浓密墨绿体素毒雾阵与后方三层高青铜大丹炉，声波环自雾中荡出
    const k0Base = V3(2.35, 2.35, 5.45);
    const k0Look = V3(YINDU_MIST_CENTER[0], 1.45, YINDU_MIST_CENTER[2] - 0.4);
    const k0Fov = 45;

    // 关键帧 1（推近破雾瞬间）：体素毒雾环向四周推开，黑竹笠与发光翡翠葫芦在炉火前现身
    const k1Base = V3(2.15, 2.15, 5.85);
    const k1Look = V3(YINDU_STAND_POS[0], 1.32, lerp(0.5, 2.2, smooth(clamp((t - 1.9) / 1.3, 0, 1))));
    const k1Fov = 41;

    // 关键帧 2（举药铃显身 + 名牌定格，后方巍峨青铜大丹炉完整入画）
    const k2Base = V3(2.45, 2.35, 6.75);
    const k2Look = V3(YINDU_STAND_POS[0], 1.38, 1.85);
    const k2Fov = 43;

    if (s.repeat) {
      if (t < 0.30) {
        const p = smooth(t / 0.30);
        return { base: normal.base.clone().lerp(k1Base, p), look: normal.look.clone().lerp(k1Look, p), fov: lerp(normal.fov, k1Fov, p) };
      }
      if (t < 1.18) {
        const p = smooth((t - 0.30) / 0.88);
        return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
      }
      const p = smooth((t - 1.18) / Math.max(0.05, dur - 1.18));
      return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
    }

    if (t < 0.55) {
      const p = smooth(t / 0.55);
      return { base: normal.base.clone().lerp(k0Base, p), look: normal.look.clone().lerp(k0Look, p), fov: lerp(normal.fov, k0Fov, p) };
    }
    if (t < 2.95) {
      const p = smooth((t - 0.55) / 2.40);
      return { base: k0Base.clone().lerp(k1Base, p), look: k0Look.clone().lerp(k1Look, p), fov: lerp(k0Fov, k1Fov, p) };
    }
    if (t < 3.70) {
      const p = smooth((t - 2.95) / 0.75);
      return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
    }
    const p = smooth((t - 3.70) / Math.max(0.05, dur - 3.70));
    return { base: k2Base.clone().lerp(normal.base, p), look: k2Look.clone().lerp(normal.look, p), fov: lerp(k2Fov, normal.fov, p) };
  }

  finishImmediate() {
    const s = this.ctx;
    if (!s) return;
    if (this.watcher) this.watcher.root.visible = false;
    this.mistCleared = true;
    this.updateMist(1.0, 0);
    if (this.stage) {
      this.stage.bellProp.visible = false;
      this.stage.group.visible = false;
    }
    s.heroPos.copy(this.heroPlan.stop);
    s.heroActor.home.copy(s.heroPos);
    s.heroActor.off.set(0, 0, 0);
    s.bossPos.set(YINDU_STAND_POS[0], 0, YINDU_STAND_POS[2]);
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

registerBossIntro('nr2_boss', () => new YinDuBossIntro());
