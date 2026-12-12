// Task 4 #2 · 首领登场：阎虎 · 铸钱场（ly_boss / mint）
// - 进屋前阎虎就在高炉与铜巨像前的铜锭堆上坐着，背对门口，拿抢来的百辟刀削烤肉吃；
// - 听见刘白脚步也不回头，慢条斯理吃完那口才起身提巨钺转身；
// - 一脚踢翻炉前盛满熔铜的铁水槽，滚烫铜水顺地沟一路奔涌向南，在门口横封出一道炽烈火线（「他根本不急；退路没了」）；
// - 首次进入完整演 4.55s，重进压缩为 1.70s，纯前向 FK 姿态 + 零硬切平滑跟拍。
import { reachForProp } from './propContact';
import { plantStance } from '../foes/stageRig';
import * as THREE from 'three';
import { V3 } from '../../engine/world';
import { PADD } from '../../engine/particles';
import { shake } from '../../engine/clock';
import { VoxWorld } from '../../look/voxkit';
import { BattleActor } from '../../bestiary/battle';
import { resetPose } from '../../actors/rig';
import { cue } from '../../../audio/cues';
import { fxEmbers, fxRing, fxSmoke, fxSparks } from '../../fx/fx';
import { addBlock } from '../../fx/blocks';
import { TUNE } from '../tune';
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

export const YANHU_INGOT_POS: readonly [number, number, number] = [-1.0, 0.0, -10.8];
export const YANHU_SEAT_POS: readonly [number, number, number] = [-1.0, .34, -10.55];
export const YANHU_TROUGH_POS: readonly [number, number, number] = [-1.0, 0.0, -7.78];
export const YANHU_END_POS: readonly [number, number, number] = [-1.0, 0.0, -9.25];
export const YANHU_GATE_LINE_Z = 7.4;

/** 铜锭堆 + 倚放一旁的未提巨钺架（横平竖直汉代铸钱场大块体素） */
function buildCopperIngotPile(): THREE.Group {
  const w = new VoxWorld(0.14, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const BZ0 = 0x423526;
  const BZ1 = 0x7a5c32;
  const BZ2 = 0xb0843c;
  const BZ3 = 0xd6a64c;
  const SLAG = 0x2a2420;
  const EMBER = 0xf27018;

  // 底层焦黑石垫与余烬碎渣（y = 0..1）
  bx(-9, 0, -6, 9, 1, 6, SLAG);
  bx(-8, 0, -5, -6, 0, -4, EMBER, 1);
  bx(6, 0, 4, 8, 0, 5, EMBER, 1);
  // 叠放整齐的铸铜大锭垛（北侧留出双膝，坐面顶沿 6 × .14 = .84m）
  bx(-8, 2, -1, 8, 4, 5, BZ0);
  bx(-7, 2, -1, -1, 5, 4, BZ1);
  bx(1, 2, -1, 7, 5, 4, BZ1);
  bx(-6, 5, -1, 6, 5, 3, BZ2);
  // 侧面错落高堆的铜锭靠背与扶手
  bx(-9, 2, -5, -6, 8, 2, BZ1);
  bx(-8, 8, -4, -6, 9, 1, BZ3);
  bx(6, 2, -5, 9, 7, 1, BZ2);
  bx(7, 7, -4, 8, 8, 0, BZ3);

  const g = buildVoxGroup(w, true);
  g.name = 'yanhuCopperIngotPile';
  g.position.set(YANHU_INGOT_POS[0], YANHU_INGOT_POS[1], YANHU_INGOT_POS[2]);
  return g;
}

/** 盛满滚烫熔铜的铸铁水槽（底沿为转轴，踢翻时顺 +Z 向前倾倒 95°） */
function buildMoltenCopperTrough(): {
  pivot: THREE.Group;
  moltenFill: THREE.Mesh;
  spillLight: THREE.PointLight;
} {
  const pivot = new THREE.Group();
  pivot.name = 'yanhuMoltenTrough';
  // 将转轴设在铁槽南侧底缘，踢翻时自然绕前底沿倾覆倒出铜水
  pivot.position.set(YANHU_TROUGH_POS[0], 0.0, YANHU_TROUGH_POS[2] + 0.55);

  const w = new VoxWorld(0.12, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const IR0 = 0x262426;
  const IR1 = 0x3e3b3e;
  const IR2 = 0x56504e;
  // 相对 pivot 的槽身（向 -Z 延伸 1.1m，宽 2.2m，高 0.72m）
  bx(-9, 0, -9, -7, 1, -1, IR0);
  bx(7, 0, -9, 9, 1, -1, IR0);
  bx(-10, 2, -9, 10, 2, 0, IR0);
  // 四壁厚铁槽
  bx(-10, 3, -9, 10, 6, -8, IR1);
  bx(-10, 3, -1, 10, 6, 0, IR1);
  bx(-10, 3, -8, -9, 6, -1, IR1);
  bx(9, 3, -8, 10, 6, -1, IR1);
  bx(-10, 6, -9, 10, 6, -8, IR2);
  bx(-10, 6, -1, 10, 6, 0, IR2);

  const body = buildVoxGroup(w, true);
  pivot.add(body);

  // 槽内炽亮液态熔铜面
  const moltenMat = new THREE.MeshBasicMaterial({ color: 0xffa628 });
  const moltenFill = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.14, 0.84), moltenMat);
  moltenFill.position.set(0, 0.64, -0.54);
  pivot.add(moltenFill);

  const spillLight = new THREE.PointLight(0xff7818, 2.2, 11, 1.5);
  spillLight.position.set(0, 1.1, -0.5);
  pivot.add(spillLight);

  return { pivot, moltenFill, spillLight };
}

/** 阎虎坐着削肉时手里拿着的烤肉块与抢来的百辟短刀（起身后收起换回大钺） */
function buildCarveMeatAndKnife(): { meat: THREE.Group; knife: THREE.Group } {
  const wm = new VoxWorld(0.045, true);
  wm.box(-2, 0, -2, 2, 4, 2, 0x7c3820);
  wm.box(-1, 1, -1, 2, 3, 2, 0xa85630);
  wm.box(0, 4, 0, 1, 6, 1, 0xe8dcc4); // 骨头把
  const meat = buildVoxGroup(wm, false);
  meat.name = 'yanhuRoastMeat';

  const wk = new VoxWorld(0.038, true);
  // 抢来的文家百辟短刃（银白刃 + 朱红缠柄环首）
  wk.box(0, 0, -2, 0, 1, 2, 0x8e241c);
  wk.box(0, 0, 3, 0, 1, 13, 0xdbe6f2);
  wk.box(0, 1, 3, 0, 1, 14, 0xffffff, 1);
  const knife = buildVoxGroup(wk, false);
  knife.name = 'yanhuBaipiKnife';

  return { meat, knife };
}

/** 铜水顺地沟奔流并把南门口封成一道炽烈火线（纯 3D 阶梯体素铜流 + 跃动体素火舌，零软片） */
class MoltenTrenchFireLine {
  readonly group = new THREE.Group();
  private segs: Array<{ batch: number; x: number; y: number; z: number; sx: number; sy: number; sz: number; revealAt: number; isFlame: boolean; phase: number }> = [];
  private batches: THREE.InstancedMesh[] = [];
  private transform = new THREE.Matrix4();
  private matFlow: THREE.MeshBasicMaterial;
  private matCore: THREE.MeshBasicMaterial;
  private matFlame: THREE.MeshBasicMaterial;
  private matCrust: THREE.MeshStandardMaterial;
  private light: THREE.PointLight;
  private progress = 0;
  private t = 0;

  constructor() {
    this.group.name = 'yanhuMoltenFireLine';
    this.matFlow = new THREE.MeshBasicMaterial({ color: 0xff8018 });
    this.matCore = new THREE.MeshBasicMaterial({ color: 0xffdc64 });
    this.matFlame = new THREE.MeshBasicMaterial({ color: 0xffa828 });
    this.matCrust = new THREE.MeshStandardMaterial({ color: 0x3b241a, roughness: 0.9 });
    this.light = new THREE.PointLight(0xff6c14, 0, 16, 1.4);
    this.light.position.set(0, 1.3, YANHU_GATE_LINE_Z);
    this.group.add(this.light);

    const addSeg = (x: number, y: number, z: number, sx: number, sy: number, sz: number, mat: THREE.Material, revealAt: number, isFlame = false, phase = 0) => {
      const batch = mat === this.matFlow ? 0 : mat === this.matCore ? 1 : mat === this.matCrust ? 2 : 3;
      this.segs.push({ batch, x, y, z, sx, sy, sz, revealAt, isFlame, phase: isFlame ? phase : x * 3.41 + z * 5.12 });
    };

    // 1. 炉前铜槽泼洒口（z = -7.8 → -6.5）与东西横向引流槽（横平竖直连续直角石沟，零断格虚线！）
    addSeg(YANHU_TROUGH_POS[0], 0.045, YANHU_TROUGH_POS[2] + 1.05, 2.6, 0.07, 1.8, this.matFlow, 0.01);
    addSeg(YANHU_TROUGH_POS[0], 0.078, YANHU_TROUGH_POS[2] + 1.05, 1.8, 0.05, 1.2, this.matCore, 0.02);

    const feedZ = YANHU_TROUGH_POS[2] + 1.75;
    const armSteps = 6;
    for (let i = 0; i < armSteps; i++) {
      const u = (i + 0.5) / armSteps;
      const rev = 0.04 + u * 0.14;
      const xW = lerp(YANHU_TROUGH_POS[0] - 0.8, -6.7, u);
      const xE = lerp(YANHU_TROUGH_POS[0] + 0.8,  6.7, u);
      const segW = 1.28;
      for (const x of [xW, xE]) {
        addSeg(x, 0.032, feedZ, segW, 0.05, 0.72, this.matCrust, rev);
        addSeg(x, 0.056, feedZ, segW, 0.055, 0.46, this.matFlow, rev);
        addSeg(x, 0.080, feedZ, segW, 0.04, 0.22, this.matCore, rev + 0.015);
      }
    }

    // 2. 沿东/西两条连续笔直贴地石沟（x = ±6.7）一路南下至南门口（每节重叠 0.15m，完全连贯无断点！）
    const runners = 14;
    const zSpan = YANHU_GATE_LINE_Z - feedZ;
    const segLen = zSpan / runners + 0.16;
    for (let i = 0; i < runners; i++) {
      const u = (i + 0.5) / runners;
      const z = feedZ + u * zSpan;
      const rev = 0.18 + u * 0.42;
      for (const x of [-6.7, 6.7]) {
        addSeg(x, 0.032, z, 0.72, 0.05, segLen, this.matCrust, rev);
        addSeg(x, 0.056, z, 0.46, 0.055, segLen, this.matFlow, rev);
        addSeg(x, 0.080, z, 0.22, 0.04, segLen, this.matCore, rev + 0.015);
      }
    }

    // 3. 门口横向火线封死退路（z = 7.4，横跨 x = -6.8 .. +6.8，两侧向中心合拢封门！）
    const barN = 13;
    for (let i = 0; i < barN; i++) {
      const x = lerp(-6.6, 6.6, i / (barN - 1));
      const distFromEdge = Math.abs(x) / 6.6; // 1 = 边缘先燃，0 = 中央合拢
      const rev = 0.58 + (1 - distFromEdge) * 0.34;
      addSeg(x, 0.04, YANHU_GATE_LINE_Z, 1.18, 0.07, 0.92, this.matCrust, rev);
      addSeg(x, 0.072, YANHU_GATE_LINE_Z, 1.12, 0.08, 0.64, this.matFlow, rev);
      addSeg(x, 0.105, YANHU_GATE_LINE_Z, 1.04, 0.06, 0.30, this.matCore, rev + 0.02);
      // 横平竖直体素火舌块
      addSeg(x, 0.42, YANHU_GATE_LINE_Z, 0.34, 0.68, 0.34, this.matFlame, rev + 0.04, true, i * 1.3);
      addSeg(x + 0.28, 0.30, YANHU_GATE_LINE_Z - 0.12, 0.22, 0.46, 0.22, this.matCore, rev + 0.06, true, i * 2.1 + 0.8);
    }
    // 铜液从两条槽边漫出，窄亮的热流被暗渣打断。按材质合并，动态浪头和余火共四次绘制。
    const flow = this.segs.filter(s => s.batch === 0);
    for (const seg of flow) {
      const side = Math.sin(seg.phase) > 0 ? 1 : -1;
      const alongZ = seg.sz > seg.sx;
      const x = seg.x + (alongZ ? .29 : .12) * side;
      const z = seg.z + (alongZ ? .12 : .29) * side;
      const span = .24 + .15 * Math.cos(seg.phase * .72);
      addSeg(x, .046, z, alongZ ? span : .6, .065, alongZ ? .62 : span, this.matFlow, seg.revealAt + .022);
      addSeg(seg.x, .117, seg.z, alongZ ? .18 : span, .044, alongZ ? span : .17, this.matCrust, seg.revealAt + .048);
      addSeg(x, .24, z, .17, .38, .17, this.matFlame, seg.revealAt + .035, true, seg.phase);
    }
    this.batches = [this.matFlow, this.matCore, this.matCrust, this.matFlame].map((mat, i) => {
      const batch = new THREE.InstancedMesh(new THREE.BoxGeometry(), mat, this.segs.filter(s => s.batch === i).length);
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      batch.frustumCulled = false;
      batch.userData.noBatch = true;
      batch.count = 0;
      this.group.add(batch);
      return batch;
    });
  }

  setProgress(p: number, dt: number) {
    this.progress = clamp(p, 0, 1);
    this.t += dt;
    this.group.visible = this.progress > 0.005;
    if (!this.group.visible) return;
    this.light.intensity = this.progress > 0.55 ? (2.6 + 0.6 * Math.sin(this.t * 14)) * smooth((this.progress - 0.55) / 0.45) : 0;
    for (const batch of this.batches) batch.count = 0;
    for (const s of this.segs) {
      const age = this.progress - s.revealAt;
      if (age < 0) continue;
      const pulse = Math.sin(this.t * 8 + s.phase);
      const crest = Math.max(0, 1 - age * 12);
      const swell = s.isFlame
        ? .67 + .32 * pulse + .22 * Math.cos(s.phase + this.t * 19) + .86 * crest
        : s.batch === 2 ? 1 : 1 + .075 * pulse + .75 * crest;
      const spread = smooth(age / .035) * (s.batch === 1 ? .84 + .15 * pulse : 1);
      const batch = this.batches[s.batch];
      this.transform.makeScale(s.sx * (s.sx < s.sz ? spread : 1), s.sy * swell, s.sz * (s.sx >= s.sz ? spread : 1));
      this.transform.setPosition(s.x, s.y * swell, s.z);
      batch.setMatrixAt(batch.count++, this.transform);
    }
    for (const batch of this.batches) batch.instanceMatrix.needsUpdate = true;
  }

  setVisible(v: boolean) {
    this.group.visible = v && this.progress > 0.005;
  }

  dispose() {
    for (const batch of this.batches) batch.dispose();
    disposeThreeGroup(this.group);
  }
}

// ------------------------------------------------------------------ 纯前向 FK 姿态：铜锭堆坐姿削肉 → 慢起提钺 → 踢翻铜水槽 → 扬钺咆哮
function poseYanHuSeatedCarve(a: BattleActor, t: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  // 坐于铜锭堆顶（臀部下压、双腿前屈自然垂放）
  mov(b.hips, 0, -0.34, 0.04);
  rot(b.spine, 0.14, -0.08, 0);
  rot(b.chest, 0.12, -0.10, 0);
  const chew = Math.sin(t * 3.8);
  const slice = Math.sin(t * 2.4);
  const listen = smooth((t % 3.8 - 1.14) / .68) * smooth((3.8 - t % 3.8) / .55);
  rot(b.head, .18 + .06 * Math.max(0, chew) - .21 * listen, -.1 - .44 * listen, -.06 * listen);
  rot(b.jaw, .045 + .04 * chew);
  // 双腿坐姿屈膝
  rot(b.legL, -1.28, 0.16, 0.16); rot(b.shinL, 1.32); rot(b.footL, -0.05);
  rot(b.legR, -1.24, -0.16, -0.16); rot(b.shinR, 1.28); rot(b.footR, -0.05);
  // 左手举烤肉凑近嘴边，右手握百辟短刀来回削肉
  rot(b.armL, -0.95 + 0.10 * Math.max(0, chew), 0.36, 0.22);
  rot(b.foreL, -1.05 - 0.16 * Math.max(0, chew), 0, 0);
  rot(b.armR, -0.82 + 0.22 * slice, -0.38, -0.18);
  rot(b.foreR, -0.95 + 0.28 * slice, 0, 0);
  // Both props live in the wrists. Fold the elbows toward the same point
  // rather than swinging the hands away from each other.
  const bite = Math.max(0, chew);
  reachForProp(a, 'L', b.chest.localToWorld(V3(.15, .22 + .07 * bite, .52 - .06 * bite)));
  reachForProp(a, 'R', b.chest.localToWorld(V3(-.25 + .065 * slice, .17, .50)));
  const knife = b.handR.getObjectByName('yanhuBaipiKnife');
  const meat = b.handL.getObjectByName('yanhuRoastMeat');
  if (knife && meat) {
    const contact = meat.localToWorld(V3(-.045, .11 + .045 * slice, .02));
    knife.quaternion.setFromUnitVectors(V3(0, 0, 1), b.handR.worldToLocal(contact).normalize());
  }
  if (b.cape) rot(b.cape, 0.42, 0, 0);
}

function poseYanHuStandUp(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = smooth(u);
  const sit = 1 - k;
  const transfer = Math.sin(Math.PI * k);
  mov(b.hips, .05 * transfer, -.34 * sit - .05 * transfer, .04 * sit + .08 * transfer);
  rot(b.spine, 0.22 * Math.sin(k * Math.PI) + 0.14 * sit, 0, 0);
  rot(b.chest, 0.10 * sit - 0.06 * k, 0, 0);
  rot(b.head, 0.14 * sit - 0.04 * k, 0, 0);
  rot(b.legL, -1.28 * sit - 0.10 * k, 0.12, 0.12);
  rot(b.shinL, 1.32 * sit + 0.14 * k);
  rot(b.legR, -1.24 * sit + 0.08 * k, -0.12, -0.12);
  rot(b.shinR, 1.28 * sit + 0.08 * k);
  // 右手顺势抄起大钺扛肩/斜提
  rot(b.armR, -0.75 * sit - 0.48 * k, 0.14 * k, -0.22 - 0.12 * k);
  rot(b.foreR, -0.88 * sit - 0.38 * k, 0, 0);
  rot(b.armL, -0.78 * sit + 0.18 * k, -0.10, 0.22);
  rot(b.foreL, -0.85 * sit - 0.32 * k, 0, 0);
  if (b.cape) rot(b.cape, 0.38 - 0.16 * k, 0, 0);
  plantStance(a, .07, -.065, smooth((k - .52) / .48));
}

function poseYanHuKickTrough(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = clamp(u, 0, 1);
  // Keep knee flexed until the boot accelerates into the lip at k=.39, then recoil.
  const drive = smooth((k - .24) / .15);
  const wind = smooth(k / .24) * (1 - drive);
  const strike = drive * (1 - smooth((k - .46) / .48));
  const recover = smooth((k - .45) / .14) * (1 - smooth((k - .59) / .35));
  const load = smooth(k / .23) * (1 - smooth((k - .55) / .4));
  mov(b.hips, .105 * load, -.032 - .05 * wind - .025 * strike, .11 * strike);
  rot(b.shL, 0, .14 * wind - .1 * strike, .19 * wind);
  rot(b.spine, -0.16 * strike + 0.12 * wind, -0.26 * wind + 0.28 * strike, 0);
  rot(b.chest, -0.10 * strike, -0.18 * wind + 0.22 * strike, 0);
  rot(b.head, 0.08 * strike, -0.12 * strike, 0);
  // 支撑左腿稳踩石板，右腿前踹铁槽！
  plantStance(a, .07, -.065);
  const free = smooth(k / .13) * (1 - smooth((k - .76) / .2));
  b.legR.rotation.set(lerp(b.legR.rotation.x, -1.06 * wind - 1.08 * strike - .17 * recover, free),
    lerp(b.legR.rotation.y, -.1, free), lerp(b.legR.rotation.z, -.08, free));
  b.shinR.rotation.x = lerp(b.shinR.rotation.x, 1.38 * wind + .12 * strike + .58 * recover, free);
  b.footR.rotation.x = lerp(b.footR.rotation.x, -.2 * wind + .68 * strike - .25 * recover, free);
  // 右手横提重钺稳住重心，左臂外展平衡
  rot(b.armR, -0.52 - 0.35 * strike, 0.24, -0.45);
  rot(b.foreR, -0.42, 0, 0);
  rot(b.armL, -0.35 + 0.65 * strike, -0.20, 0.52);
  rot(b.foreL, -0.58, 0, 0);
  if (b.cape) rot(b.cape, 0.25 + 0.45 * strike, 0, 0);
}

function poseYanHuRoarStance(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = smooth(u);
  const peak = Math.sin(k * Math.PI);
  mov(b.hips, 0, -.032 - .06 * peak, 0);
  rot(b.spine, -0.14 * peak, -0.12 * k, 0);
  rot(b.chest, -0.12 * peak, 0.16 * peak, 0);
  rot(b.head, -0.18 * peak, 0, 0);
  rot(b.legL, -0.16, 0.12, 0.14); rot(b.shinL, 0.22);
  rot(b.legR, 0.10, -0.12, -0.14); rot(b.shinR, 0.10);
  // 右手单臂高举巨钺斜指天空咆哮，左手张开下压
  rot(b.armR, -1.95 * k - 0.45 * (1 - k), 0.18, -0.36);
  rot(b.foreR, -0.30, 0, 0);
  rot(b.armL, lerp(-.35, .25, k), -.18, .32 * peak + lerp(.52, .22, k));
  rot(b.foreL, -0.52, 0, 0);
  if (b.cape) rot(b.cape, 0.36 + 0.28 * peak, 0, 0);
  plantStance(a, .09, -.085);
}

class YanHuBossIntro implements BossIntroChoreo {
  readonly bossKind = 'ly_boss' as const;
  readonly roomId = 'mint';
  readonly firstDur = 4.55;
  readonly repeatDur = 1.70;

  private rootGroup: THREE.Group | null = null;
  private ingotPile: THREE.Group | null = null;
  private trough: ReturnType<typeof buildMoltenCopperTrough> | null = null;
  private fireLine: MoltenTrenchFireLine | null = null;
  private carveProps: { meat: THREE.Group; knife: THREE.Group } | null = null;
  private ingotSolid: Solid | null = null;
  private watcher: BattleActor | null = null;
  private watcherT = 0;

  private ctx: BossIntroStartCtx | null = null;
  private heroPlan = { start: new THREE.Vector3(), stop: new THREE.Vector3(), walkDur: 0 };
  private troughTipped = false;
  private bannerFired = false;
  private fireProgress = 0;
  private emberAcc = 0;

  mount(mctx: BossIntroMountCtx) {
    const g = new THREE.Group();
    g.name = 'yanhuBossIntroProps';
    this.ingotPile = buildCopperIngotPile();
    this.trough = buildMoltenCopperTrough();
    this.fireLine = new MoltenTrenchFireLine();
    g.add(this.ingotPile, this.trough.pivot, this.fireLine.group);
    mctx.root.add(g);
    this.rootGroup = g;

    this.ingotSolid = mctx.solids.add({
      kind: 'cover',
      shape: 'box',
      x: YANHU_INGOT_POS[0],
      z: YANHU_INGOT_POS[2],
      hx: 1.35,
      hz: 0.92,
      maxY: 1.2,
      baseY: 0,
      slam: true,
    });

    // Frame 0: 阎虎已经背对门口坐在铜锭堆上拿抢来的百辟刀削烤肉吃！
    const w = new BattleActor('ly_boss');
    w.root.name = 'yanhuSeatedWatcher';
    w.home.set(YANHU_SEAT_POS[0], YANHU_SEAT_POS[1], YANHU_SEAT_POS[2]);
    w.off.set(0, 0, 0);
    w.yaw = Math.PI; // 背对南门口！
    w.root.position.copy(w.home);
    w.root.rotation.y = w.yaw;
    w.setRunning(false);
    if (w.bones.weapon) w.bones.weapon.visible = false;
    this.carveProps = buildCarveMeatAndKnife();
    w.bones.handL?.add(this.carveProps.meat);
    w.bones.handR?.add(this.carveProps.knife);
    poseYanHuSeatedCarve(w, 0);
    g.add(w.root);
    this.watcher = w;
    this.watcherT = 0;
  }

  updateWatcher(dt: number, _heroPos: THREE.Vector3 | null, hiddenForShift: boolean) {
    if (this.rootGroup) this.rootGroup.visible = !hiddenForShift;
    if (this.ingotSolid) this.ingotSolid.on = !hiddenForShift;
    if (!hiddenForShift && this.fireLine && this.fireProgress > 0) {
      this.fireLine.setProgress(this.fireProgress, dt);
    }
    const w = this.watcher;
    if (!w || !w.root.visible || hiddenForShift) return;
    this.watcherT += dt;
    w.home.set(YANHU_SEAT_POS[0], YANHU_SEAT_POS[1], YANHU_SEAT_POS[2]);
    w.off.set(0, 0, 0);
    w.yaw = Math.PI;
    w.update(dt);
    poseYanHuSeatedCarve(w, this.watcherT);
    w.root.position.copy(w.home);
    w.root.rotation.y = Math.PI;
  }

  start(sctx: BossIntroStartCtx) {
    this.ctx = sctx;
    this.troughTipped = false;
    this.bannerFired = false;
    this.fireProgress = 0;
    this.emberAcc = 0;

    if (this.watcher) this.watcher.root.visible = false;
    if (this.trough) {
      this.trough.pivot.rotation.x = 0;
      this.trough.moltenFill.visible = true;
    }

    // 把削肉与百辟短刀挂到真阎虎手上，起身后再隐藏并亮出重钺
    if (this.carveProps) {
      sctx.bossActor.bones.handL?.add(this.carveProps.meat);
      sctx.bossActor.bones.handR?.add(this.carveProps.knife);
      this.carveProps.meat.visible = true;
      this.carveProps.knife.visible = true;
    }
    if (sctx.bossActor.bones.weapon) sctx.bossActor.bones.weapon.visible = false;

    this.heroPlan = planHeroSafeStop(sctx.heroPos, [YANHU_TROUGH_POS[0], YANHU_TROUGH_POS[2]], {
      repeat: sctx.repeat,
      minClearDist: 4.0,
      safeZ: -3.2,
      clampX: [-4.5, 4.5],
    });
    initHeroForIntro(sctx.heroActor, this.heroPlan.start, this.heroPlan.stop, this.heroPlan.walkDur, [YANHU_SEAT_POS[0], YANHU_SEAT_POS[2]]);

    // Frame 0 无缝接管铜锭堆背对坐姿
    sctx.bossPos.set(YANHU_SEAT_POS[0], YANHU_SEAT_POS[1], YANHU_SEAT_POS[2]);
    sctx.bossActor.root.visible = true;
    sctx.bossActor.home.copy(sctx.bossPos);
    sctx.bossActor.off.set(0, 0, 0);
    sctx.bossActor.yaw = Math.PI;
    sctx.bossActor.root.position.copy(sctx.bossPos);
    sctx.bossActor.root.rotation.y = Math.PI;
    sctx.bossActor.setRunning(false);
    poseYanHuSeatedCarve(sctx.bossActor, this.watcherT);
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
    const tEatEnd = rep ? 0.18 : 1.35;
    const tStandEnd = rep ? 0.52 : 2.25;
    const tKickHit = rep ? 0.72 : 2.68;
    const tKickEnd = rep ? 1.12 : 3.35;

    ba.setRunning(false);
    let phase = 'carve';

    if (t < tEatEnd) {
      phase = 'carve';
      bp.set(YANHU_SEAT_POS[0], YANHU_SEAT_POS[1], YANHU_SEAT_POS[2]);
      ba.yaw = Math.PI; // 听见脚步也不回头
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseYanHuSeatedCarve(ba, this.watcherT + t);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    } else if (t < tStandEnd) {
      phase = 'stand';
      const u = clamp((t - tEatEnd) / Math.max(0.05, tStandEnd - tEatEnd), 0, 1);
      // 吃完那口收刀亮钺、下踩铜锭堆并从容转回面向南门
      if (u >= 0.35) {
        if (this.carveProps) {
          this.carveProps.meat.visible = false;
          this.carveProps.knife.visible = false;
        }
        if (ba.bones.weapon) ba.bones.weapon.visible = true;
      }
      const stepU = smooth(clamp((u - 0.18) / 0.82, 0, 1));
      bp.set(
        lerp(YANHU_SEAT_POS[0], YANHU_END_POS[0], stepU),
        lerp(YANHU_SEAT_POS[1], 0.0, smooth(clamp(u / 0.65, 0, 1))),
        lerp(YANHU_SEAT_POS[2], YANHU_END_POS[2], stepU),
      );
      const wantYaw = Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z);
      // 分段平滑转身（控制每帧角速度 <= 18°）
      ba.yaw = approachAngle(ba.yaw, wantYaw, dt * (rep ? 12.0 : 5.4));
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseYanHuStandUp(ba, u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    } else if (t < tKickEnd) {
      phase = 'kick';
      if (this.carveProps) {
        this.carveProps.meat.visible = false;
        this.carveProps.knife.visible = false;
      }
      if (ba.bones.weapon) ba.bones.weapon.visible = true;
      const u = clamp((t - tStandEnd) / Math.max(0.05, tKickEnd - tStandEnd), 0, 1);
      bp.set(YANHU_END_POS[0], 0.0, YANHU_END_POS[2]);
      const toward = Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z);
      const wantYaw = toward * smooth((u - .52) / .48);
      ba.yaw = approachAngle(ba.yaw, wantYaw, dt * 8.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseYanHuKickTrough(ba, u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;

      if (!this.troughTipped && t >= tKickHit) {
        this.troughTipped = true;
        cue('wallSlam', 0.92);
        cue('burn', 0.85);
        shake(0.30 * TUNE.shake);
        if (PADD) {
          fxRing(V3(YANHU_TROUGH_POS[0], 0.12, YANHU_TROUGH_POS[2] + 0.6), 0xff9424, 3.8, { life: 0.72, width: 0.14, bright: 1.5 });
          fxSparks(V3(YANHU_TROUGH_POS[0], 0.55, YANHU_TROUGH_POS[2] + 0.4), 0xffd060, 26, 6.2);
          fxEmbers(V3(YANHU_TROUGH_POS[0], 0.40, YANHU_TROUGH_POS[2] + 0.8), 0xff8020, 16, { r: 1.2, up: 1.4, life: 1.1 });
          fxSmoke(V3(YANHU_TROUGH_POS[0], 0.35, YANHU_TROUGH_POS[2] + 0.9), 0x423026, 8, { r: 0.9, spd: 1.4, up: 1.1, s: 0.55, life: 0.95 });
          for (let k = 0; k < 22; k++) {
            const ang = -0.9 + (k / 21) * 1.8;
            const spd = 2.8 + (k % 4) * 1.1;
            addBlock(V3(YANHU_TROUGH_POS[0] + Math.sin(ang) * 0.5, 0.35, YANHU_TROUGH_POS[2] + 0.55), {
              size: 0.11 + (k % 3) * 0.03,
              col: k % 2 === 0 ? 0xff9820 : 0xffdf68,
              bright: 1.5,
              life: 0.52 + (k % 3) * 0.12,
              shrink: 0.25,
              grav: 13.5,
              floor: 0.04,
              v: V3(Math.sin(ang) * spd, 2.2 + (k % 3) * 0.9, Math.cos(ang) * spd + 1.4),
            });
          }
        }
      }
      if (this.troughTipped && this.trough) {
        const tipU = smooth((t - tKickHit) / Math.max(0.08, rep ? 0.22 : 0.34));
        this.trough.pivot.rotation.x = tipU * (Math.PI * 0.52);
        if (tipU > 0.45) this.trough.moltenFill.visible = false;
      }
    } else {
      phase = 'roar';
      if (!this.bannerFired) {
        this.bannerFired = true;
        ba.roar();
        cue('roar', 0.88);
        s.onBanner();
      }
      if (this.trough) {
        this.trough.pivot.rotation.x = Math.PI * 0.52;
        this.trough.moltenFill.visible = false;
      }
      const u = clamp((t - tKickEnd) / Math.max(0.05, dur - tKickEnd), 0, 1);
      bp.set(YANHU_END_POS[0], 0.0, YANHU_END_POS[2]);
      const wantYaw = Math.atan2(s.heroPos.x - bp.x, s.heroPos.z - bp.z);
      ba.yaw = approachAngle(ba.yaw, wantYaw, dt * 8.0);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseYanHuRoarStance(ba, u);
      ba.root.position.copy(bp);
      ba.root.rotation.y = ba.yaw;
    }

    // 铜水顺地沟一路奔流封死南门口
    if (this.troughTipped && this.fireLine) {
      const flowDur = rep ? 0.52 : 1.08;
      this.fireProgress = clamp((t - tKickHit) / flowDur, 0, 1);
      this.fireLine.setProgress(this.fireProgress, dt);
      this.emberAcc += dt;
      if (PADD && this.fireProgress > 0.6 && this.emberAcc >= 0.14) {
        this.emberAcc = 0;
        fxEmbers(V3((Math.random() - 0.5) * 9.0, 0.25, YANHU_GATE_LINE_Z), 0xff8c24, 4, { r: 0.6, up: 1.3, life: 0.7 });
      }
    }

    return phase;
  }

  camPose(normal: BossIntroCamPose, t: number, dur: number): BossIntroCamPose | null {
    const s = this.ctx;
    if (!s) return null;

    // 关键帧 0（东侧偏前低角度特写）：拍清高炉与铜巨像前背对门口坐于铜锭堆削肉的阎虎与身前炽亮铜水槽
    const k0Base = V3(3.65, 2.35, -7.85);
    const k0Look = V3(-1.05, 1.55, -10.55);
    const k0Fov = 41;

    // 关键帧 1（起身提钺、脚踹铜槽）：略后撤拉宽，完整拍清重靴踢翻铁槽与泼出的滚烫铜浪
    const k1Base = V3(4.85, 3.15, -4.65);
    const k1Look = V3(-0.95, 1.35, -9.05);
    const k1Fov = 45;

    // 关键帧 2（高斜全景 · 铜水顺双沟涌向南门封成炽烈火线，南门火线、刘白与阎虎全部同框！）：
    const k2Base = V3(6.80, 7.20, 16.40);
    const k2Look = V3(-0.60, 0.80, 0.80);
    const k2Fov = 50;

    // 关键帧 3（回拉高举巨钺长啸定格，随后顺滑落回战斗机位）
    const k3Base = V3(3.85, 4.10, -2.10);
    const k3Look = V3(-1.00, 1.45, -9.25);
    const k3Fov = 44;

    if (s.repeat) {
      if (t < 0.35) {
        const p = smooth(t / 0.35);
        return { base: normal.base.clone().lerp(k1Base, p), look: normal.look.clone().lerp(k1Look, p), fov: lerp(normal.fov, k1Fov, p) };
      }
      if (t < 1.15) {
        const p = smooth((t - 0.35) / 0.80);
        return { base: k1Base.clone().lerp(k2Base, p * 0.72), look: k1Look.clone().lerp(k2Look, p * 0.72), fov: lerp(k1Fov, k2Fov, p * 0.72) };
      }
      const p = smooth((t - 1.15) / Math.max(0.05, dur - 1.15));
      const holdB = k1Base.clone().lerp(k2Base, 0.72);
      const holdL = k1Look.clone().lerp(k2Look, 0.72);
      return { base: holdB.lerp(normal.base, p), look: holdL.lerp(normal.look, p), fov: lerp(lerp(k1Fov, k2Fov, 0.72), normal.fov, p) };
    }

    if (t < 0.55) {
      const p = smooth(t / 0.55);
      return { base: normal.base.clone().lerp(k0Base, p), look: normal.look.clone().lerp(k0Look, p), fov: lerp(normal.fov, k0Fov, p) };
    }
    if (t < 2.25) {
      const p = smooth((t - 0.55) / 1.70);
      return { base: k0Base.clone().lerp(k1Base, p), look: k0Look.clone().lerp(k1Look, p), fov: lerp(k0Fov, k1Fov, p) };
    }
    if (t < 3.45) {
      const p = smooth((t - 2.67) / .78);
      return { base: k1Base.clone().lerp(k2Base, p), look: k1Look.clone().lerp(k2Look, p), fov: lerp(k1Fov, k2Fov, p) };
    }
    if (t < 4.05) {
      const p = smooth((t - 3.45) / 0.60);
      return { base: k2Base.clone().lerp(k3Base, p), look: k2Look.clone().lerp(k3Look, p), fov: lerp(k2Fov, k3Fov, p) };
    }
    const p = smooth((t - 4.05) / Math.max(0.05, dur - 4.05));
    return { base: k3Base.clone().lerp(normal.base, p), look: k3Look.clone().lerp(normal.look, p), fov: lerp(k3Fov, normal.fov, p) };
  }

  finishImmediate() {
    const s = this.ctx;
    if (!s) return;
    if (this.watcher) this.watcher.root.visible = false;
    if (this.carveProps) {
      this.carveProps.meat.visible = false;
      this.carveProps.knife.visible = false;
      this.carveProps.meat.parent?.remove(this.carveProps.meat);
      this.carveProps.knife.parent?.remove(this.carveProps.knife);
    }
    if (s.bossActor.bones.weapon) s.bossActor.bones.weapon.visible = true;
    if (this.trough) {
      this.trough.pivot.rotation.x = Math.PI * 0.52;
      this.trough.moltenFill.visible = false;
    }
    if (this.fireLine) {
      this.fireProgress = 1.0;
      this.fireLine.setProgress(1.0, 0.016);
    }
    s.heroPos.copy(this.heroPlan.stop);
    s.heroActor.home.copy(s.heroPos);
    s.heroActor.off.set(0, 0, 0);
    s.bossPos.set(YANHU_END_POS[0], 0, YANHU_END_POS[2]);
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
    if (this.ingotSolid) {
      this.ingotSolid.on = false;
      this.ingotSolid = null;
    }
    if (this.watcher) {
      this.watcher.root.parent?.remove(this.watcher.root);
      this.watcher.dispose();
      this.watcher = null;
    }
    if (this.carveProps) {
      disposeThreeGroup(this.carveProps.meat);
      disposeThreeGroup(this.carveProps.knife);
      this.carveProps = null;
    }
    this.fireLine?.dispose();
    this.fireLine = null;
    disposeThreeGroup(this.rootGroup);
    this.rootGroup = null;
    this.ingotPile = null;
    this.trough = null;
    this.ctx = null;
  }
}

registerBossIntro('ly_boss', () => new YanHuBossIntro());
