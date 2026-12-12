// Task 4 #1 · 首领登场样板：石雷 · 破庙
// - 进屋前石雷就在场景里：赤脚立于大殿中央无头神像的断颈/肩头上，手举铜头戟；
// - 一道天雷劈在殿前积水里，他屈膝从两丈高的神像肩头纵身跃下，砸入积水，电弧顺着积水四散开来；
// - 首次进入完整演一遍（~4.35s，接名牌与战前对白）；以后再进直接开战；
// - 纯前向 FK 姿态 + 真重力抛物线 + 零硬切平滑跟拍，不穿模、不滑步、不单帧闪转。
import * as THREE from 'three';
import { V3, camera as worldCamera } from '../engine/world';
import { PADD } from '../engine/particles';
import { shake } from '../engine/clock';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { BattleActor } from '../bestiary/battle';
import { articulateArms, plantStance, StageContinuity } from './foes/stageRig';
import { resetPose } from '../actors/rig';
import { motionOf } from './ninjaAct';
import { resetWalk } from './heroWalk';
import { cue } from '../../audio/cues';
import { fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { fxBolt } from '../fx/skillFx';
import { addBlock } from '../fx/blocks';
import { flashSky } from '../scenes/stage';
import { TUNE } from './tune';

const HALL_VOX = 0.14;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smooth = (u: number) => {
  const k = clamp(u, 0, 1);
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 无头神像在破庙大殿中央的位置（位于主殿中开间，北退至 z=-14.7，远离二阶段永久崖沿 z=-13.2） */
export const TEMPLE_STATUE_POS: readonly [number, number, number] = [0.0, 0.0, -14.7];
/** 石雷赤脚踏立在无头神像断颈/肩台上的精确世界坐标（两丈高，约 3.92m，头顶达 6.2m，完整落于残殿破口内无梁遮挡） */
export const SHILEI_STATUE_PERCH: readonly [number, number, number] = [0.0, 3.92, -14.55];
/** 殿前积水中心及石雷跃落点（破庙中轴青石御道，避开大铜钟、双汉阙与四石灯） */
export const SHILEI_PUDDLE_LAND: readonly [number, number, number] = [0.0, 0.0, -7.8];

function finishVox(w: VoxWorld): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow: 1.0 })) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

/**
 * 搭建大殿中央风化汉代无头神像（横平竖直大块体素，无斜线阶梯、无随机碎点）：
 * - 阶梯青石底座（y = 0..0.84m）
 * - 盘坐石身与宽大垂袍肩甲（y = 0.84..3.78m）
 * - 平齐宽阔的断颈肩台（顶面严格对齐 y = 3.92m，供石雷赤脚稳立零穿模）
 * - 旁侧跌落碎裂的半埋石像残首（强化「无头神像」一眼可读的叙事细节）
 */
export function buildTempleHeadlessStatue(): THREE.Group {
  const w = new VoxWorld(HALL_VOX, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const S0 = HC.stoneDD;
  const S1 = HC.stoneD;
  const S2 = HC.stone;
  const S3 = HC.stoneL;
  const ROBE = 0x5c5b58;
  const ROBE_L = 0x76746f;
  const ROBE_D = 0x454442;
  const MOSS = 0x4e5b47;

  // 1. 两级厚重石须弥座（y = 0..5 => 0..0.84m）
  bx(-14, 0, -9, 14, 2, 9, S0);
  bx(-13, 3, -8, 13, 4, 8, S1);
  bx(-12, 5, -7, 12, 5, 7, S2);
  // 石座中缝与风化青苔边
  for (let x = -12; x <= 12; x += 6) bx(x, 0, 9, x, 2, 9, S1);
  bx(-14, 2, 9, -8, 2, 9, MOSS);
  bx(7, 2, 9, 13, 2, 9, MOSS);

  // 2. 盘膝莲座与宽大下袍（y = 6..15 => 0.84..2.24m）
  bx(-11, 6, -6, 11, 10, 6, ROBE_D);
  bx(-10, 11, -5, 10, 15, 6, ROBE);
  // 左/右石膝宽体与垂褶（横平竖直）
  bx(-11, 8, 2, -5, 13, 7, ROBE_L);
  bx(5, 8, 2, 11, 13, 7, ROBE_L);
  bx(-4, 7, 5, 4, 12, 7, S1);
  bx(-3, 8, 7, 3, 10, 7, ROBE_D);

  // 3. 魁梧神像躯干与交领石袍（y = 16..24 => 2.24..3.50m）
  bx(-9, 16, -5, 9, 24, 5, ROBE);
  bx(-8, 17, 5, 8, 23, 5, ROBE_L);
  // 宽阔垂袖与抱臂残手
  bx(-12, 15, -3, -9, 23, 4, ROBE_D);
  bx(9, 15, -3, 12, 23, 4, ROBE_D);
  bx(-11, 15, 4, -5, 19, 6, S2);
  bx(5, 15, 4, 11, 19, 6, S2);
  // 胸前破损斜裂与深槽
  bx(-2, 19, 5, 2, 24, 5, S0);
  bx(-6, 22, 5, -3, 24, 5, ROBE_D);
  bx(3, 22, 5, 6, 24, 5, ROBE_D);

  // 4. 宽阔两丈高双肩与断颈平台（y = 25..27 => 顶面精确 y = 28 * 0.14 = 3.92m！）
  // 双肩横跨 x = -12..12（约 3.36m 宽）
  bx(-12, 25, -4, 12, 26, 4, S1);
  bx(-11, 26, -4, 11, 26, 4, S2);
  bx(-10, 26, 3, 10, 26, 4, S3);
  // 断颈石茬（中心平齐 y = 27，顶面严格位于 28 * 0.14 = 3.92m，宽 1.4m × 深 1.1m 供石雷稳稳站立）
  bx(-5, 27, -4, 5, 27, 4, S2);
  bx(-4, 27, -3, 4, 27, 3, S3);
  // 仅在后侧外缘留 1 格参差断茬，不挡双脚
  bx(-5, 28, -4, -3, 28, -3, S1);
  bx(3, 28, -4, 5, 28, -3, S1);
  // 背部残破石背光残柱（左右对称短茬，衬托人物剪影而不遮挡镜头）
  bx(-11, 12, -7, -8, 25, -5, S0);
  bx(8, 12, -7, 11, 25, -5, S0);
  bx(-10, 25, -7, -8, 29, -5, S1);
  bx(8, 25, -7, 10, 27, -5, S1);

  // 5. 右前侧跌落碎裂的无头神像残首（局部 x = +13..+19, z = +7..+13 => 世界坐标约 (+2.2, 0, -13.3)）
  bx(13, 0, 7, 19, 5, 13, S1);
  bx(14, 1, 8, 18, 6, 12, S2);
  bx(15, 6, 9, 18, 6, 12, S3);
  // 残首眼窝凹槽与劈裂焦痕
  bx(14, 3, 13, 15, 4, 13, S0);
  bx(17, 3, 13, 18, 4, 13, S0);
  bx(16, 1, 13, 16, 5, 13, HC.char);
  // 散落石屑块
  bx(10, 0, 10, 12, 1, 12, S0);
  bx(-16, 0, 8, -13, 2, 10, S1);

  const g = finishVox(w);
  g.position.set(TEMPLE_STATUE_POS[0], TEMPLE_STATUE_POS[1], TEMPLE_STATUE_POS[2]);
  g.name = 'templeHeadlessStatue';
  return g;
}

/**
 * 殿前青石积水池（横平竖直体素拼块，零发光软雾片、零斜线阶梯）：
 * - 覆于中轴石板表面 y = 0.016m（带 polygonOffset 零闪面），雨夜深青湿润镜面反光；
 * - 天雷劈下或石雷落水时微微泛起冷蓝雷光映照。
 */
export function buildTempleRainPuddle(): {
  group: THREE.Group;
  setFlash: (k: number) => void;
  setOpacity: (a: number) => void;
} {
  const group = new THREE.Group();
  group.name = 'templeRainPuddle';
  group.position.set(SHILEI_PUDDLE_LAND[0], 0.016, SHILEI_PUDDLE_LAND[2]);

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x13202e,
    emissive: 0x26486e,
    emissiveIntensity: 0.24,
    roughness: 0.08,
    metalness: 0.35,
    transparent: true,
    opacity: 0.90,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x2a3540,
    emissive: 0x192e46,
    emissiveIntensity: 0.12,
    roughness: 0.32,
    metalness: 0.14,
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const sheenMat = new THREE.MeshBasicMaterial({
    color: 0x7cb6e8,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  // 严格横平竖直的阶梯状积水板块（避开钟亭/双阙/石灯，覆于中轴石板与两翼边缘）
  const waterPatches: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.0, 0.0, 4.8, 3.2],
    [-2.0, -0.5, 2.4, 2.1],
    [2.1, 0.4, 2.2, 1.9],
    [-0.4, 1.8, 3.0, 1.3],
    [0.5, -1.7, 2.8, 1.2],
  ];
  const rimPatches: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.0, 0.0, 5.6, 3.9],
    [-2.2, -0.5, 3.0, 2.6],
    [2.3, 0.4, 2.8, 2.4],
    [-0.4, 1.95, 3.6, 1.7],
    [0.5, -1.85, 3.4, 1.6],
  ];
  const sheenBars: ReadonlyArray<readonly [number, number, number, number]> = [
    [-0.8, -0.55, 1.9, 0.14],
    [0.9, 0.35, 1.6, 0.12],
    [-0.2, 1.15, 1.3, 0.10],
    [0.6, -1.25, 1.4, 0.10],
  ];

  for (const [x, z, w, d] of rimPatches) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), rimMat);
    m.position.set(x, 0.0, z);
    m.renderOrder = 1;
    group.add(m);
  }
  for (const [x, z, w, d] of waterPatches) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), waterMat);
    m.position.set(x, 0.004, z);
    m.renderOrder = 2;
    group.add(m);
  }
  for (const [x, z, w, d] of sheenBars) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), sheenMat);
    m.position.set(x, 0.008, z);
    m.renderOrder = 3;
    group.add(m);
  }

  let baseOpacity = 1.0;
  return {
    group,
    setFlash(k: number) {
      const f = clamp(k, 0, 1);
      waterMat.emissiveIntensity = (0.24 + f * 1.85) * baseOpacity;
      rimMat.emissiveIntensity = (0.12 + f * 0.85) * baseOpacity;
      sheenMat.opacity = (0.28 + f * 0.62) * baseOpacity;
      waterMat.color.setHex(f > 0.25 ? 0x4c84b8 : 0x13202e);
    },
    setOpacity(a: number) {
      baseOpacity = clamp(a, 0, 1);
      waterMat.opacity = 0.90 * baseOpacity;
      rimMat.opacity = 0.66 * baseOpacity;
      sheenMat.opacity = 0.28 * baseOpacity;
      group.visible = baseOpacity > 0.02;
    },
  };
}

/** 落水瞬间顺积水表面放射扩散的折线电弧群（纯 3D 体素细条折线，非软发光片） */
class PuddleSpreadArcs {
  readonly group = new THREE.Group();
  private segs: Array<{
    mesh: THREE.Mesh;
    angle: number;
    maxLen: number;
    delay: number;
    isFork: boolean;
    pts: Array<[number, number]>;
  }> = [];
  private matCore: THREE.MeshBasicMaterial;
  private matOuter: THREE.MeshBasicMaterial;
  private active = false;
  private t = 0;
  private dur = 0.72;
  private origin = new THREE.Vector3();

  constructor() {
    this.group.name = 'templeIntroWaterArcs';
    this.group.visible = false;
    this.matCore = new THREE.MeshBasicMaterial({ color: 0xf4fbff, transparent: true, opacity: 1, depthWrite: false });
    this.matOuter = new THREE.MeshBasicMaterial({ color: 0x7ad0ff, transparent: true, opacity: 0.9, depthWrite: false });

    const angles = [-2.65, -1.95, -1.05, -0.35, 0.42, 1.15, 1.98, 2.72];
    const geoUnit = new THREE.BoxGeometry(1, 0.046, 0.096);
    const geoFork = new THREE.BoxGeometry(1, 0.036, 0.064);
    for (let i = 0; i < angles.length; i++) {
      const ang = angles[i];
      const maxLen = 3.8 + (i % 3) * 0.85;
      const numSeg = 5;
      const pts: Array<[number, number]> = [[0, 0]];
      let px = 0, pz = 0;
      for (let s = 1; s <= numSeg; s++) {
        const r = (s / numSeg) * maxLen;
        const jag = ((s % 2 === 0 ? 1 : -1) * (0.20 + ((i * 7 + s * 13) % 5) * 0.045));
        px = Math.sin(ang) * r + Math.cos(ang) * jag;
        pz = Math.cos(ang) * r - Math.sin(ang) * jag;
        pts.push([px, pz]);
      }
      for (let s = 0; s < numSeg; s++) {
        const [x0, z0] = pts[s];
        const [x1, z1] = pts[s + 1];
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        const mesh = new THREE.Mesh(geoUnit, s < 3 ? this.matCore : this.matOuter);
        mesh.position.set((x0 + x1) * 0.5, 0.052, (z0 + z1) * 0.5);
        mesh.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
        mesh.scale.set(segLen, 1, 1);
        mesh.visible = false;
        this.group.add(mesh);
        this.segs.push({
          mesh,
          angle: ang,
          maxLen,
          delay: (s / numSeg) * 0.24 + (i % 2) * 0.02,
          isFork: false,
          pts,
        });
      }
      // 支叉电弧
      const [fx0, fz0] = pts[2];
      const fang = ang + (i % 2 === 0 ? 0.58 : -0.58);
      const flen = 1.15 + (i % 2) * 0.35;
      const fx1 = fx0 + Math.sin(fang) * flen;
      const fz1 = fz0 + Math.cos(fang) * flen;
      const fm = new THREE.Mesh(geoFork, this.matOuter);
      fm.position.set((fx0 + fx1) * 0.5, 0.050, (fz0 + fz1) * 0.5);
      fm.rotation.y = -Math.atan2(fz1 - fz0, fx1 - fx0);
      fm.scale.set(flen, 1, 1);
      fm.visible = false;
      this.group.add(fm);
      this.segs.push({ mesh: fm, angle: fang, maxLen: flen, delay: 0.16 + (i % 3) * 0.03, isFork: true, pts });
    }
  }

  trigger(x: number, z: number, dur = 0.72) {
    this.origin.set(x, 0, z);
    this.group.position.set(x, 0, z);
    this.group.visible = true;
    this.active = true;
    this.t = 0;
    this.dur = dur;
    for (const s of this.segs) s.mesh.visible = false;
  }

  triggerBolt(x: number, z: number) {
    this.group.position.set(x, 0, z);
    this.group.visible = true;
    // 伴随天雷劈入积水，先炸出一圈短促水面电纹
    this.active = true;
    this.t = 0;
    this.dur = 0.32;
    for (const s of this.segs) s.mesh.visible = false;
  }

  update(dt: number): number {
    if (!this.active) return 0;
    this.t += dt;
    if (this.t >= this.dur) {
      this.active = false;
      for (const s of this.segs) s.mesh.visible = false;
      this.group.visible = false;
      return 0;
    }
    const u = this.t / this.dur;
    const flicker = 0.72 + 0.28 * Math.sin(this.t * 78);
    const fade = u < 0.55 ? 1.0 : clamp(1.0 - (u - 0.55) / 0.45, 0, 1);
    this.matCore.opacity = fade * flicker;
    this.matOuter.opacity = fade * 0.88 * flicker;
    for (let i = 0; i < this.segs.length; i++) {
      const s = this.segs[i];
      const on = this.t >= s.delay && (fade > 0.04);
      const blink = ((Math.floor(this.t * 42) + i) % 5) !== 0;
      s.mesh.visible = on && (u < 0.35 || blink);
    }
    return fade * flicker;
  }

  clear() {
    this.active = false;
    this.group.visible = false;
  }

  dispose() {
    this.matCore.dispose();
    this.matOuter.dispose();
    const seenGeo = new Set<THREE.BufferGeometry>();
    for (const s of this.segs) {
      if (!seenGeo.has(s.mesh.geometry)) {
        seenGeo.add(s.mesh.geometry);
        s.mesh.geometry.dispose();
      }
    }
  }
}

// ------------------------------------------------------------------ 纯 FK 姿态：神像断颈伫立 → 蓄力 → 两丈纵跃 → 落水撑戟起身
const rot = (o: THREE.Object3D | undefined, x = 0, y = 0, z = 0) => { if (o) o.rotation.set(x, y, z); };
const mov = (o: THREE.Object3D | undefined, x = 0, y = 0, z = 0) => { if (o) o.position.set(o.position.x + x, o.position.y + y, o.position.z + z); };

/** 站在无头神像断颈上：赤脚稳踏，右手高擎铜头戟引雷，傲视殿前 */
export function poseShiLeiStatuePerch(a: BattleActor, t: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const breath = Math.sin(t * 2.6);
  const wind = Math.sin(t * 7.5);
  mov(b.hips, 0, -0.028 + 0.006 * breath, 0);
  rot(b.hips, 0, -0.14, 0);
  rot(b.spine, -0.06 + 0.02 * breath, 0.10, 0);
  rot(b.chest, -0.05, 0.14, 0);
  rot(b.neck, 0.06, -0.04, 0);
  rot(b.head, 0.16, -0.08, 0);
  // 双脚略微分立稳踩断颈石面
  rot(b.legL, -0.12, 0.10, 0.12); rot(b.shinL, 0.18); rot(b.footL, -0.06);
  rot(b.legR, 0.08, -0.10, -0.12); rot(b.shinR, 0.06); rot(b.footR, -0.10);
  // 右手高举铜头戟直指雷云
  rot(b.armR, -2.18 + 0.04 * breath, 0.16, -0.34);
  rot(b.foreR, -0.32, 0, 0);
  rot(b.weapon, 0.28, 0, 0);
  // 左手负于腰侧微张
  rot(b.armL, 0.24, -0.14, 0.30);
  plantStance(a, 0.055, 0.085);
  rot(b.foreL, -0.58, 0, 0);
  if (b.cape) rot(b.cape, 0.34 + 0.14 * wind, 0, 0.08 * wind);
}

/** 殿前雷落瞬间：在神像肩头深屈膝蓄力、铜戟斜收准备纵跃 */
export function poseShiLeiStatueCoil(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = smooth(u);
  mov(b.hips, 0, -0.026 - 0.215 * k, 0.06 * k);
  rot(b.hips, 0, -0.14 + 0.24 * k, 0);
  rot(b.spine, -0.06 + 0.44 * k, 0.10 - 0.16 * k, 0);
  rot(b.chest, -0.05 + 0.22 * k, 0.14 - 0.20 * k, 0);
  rot(b.head, 0.16 - 0.34 * k, -0.04 * (1 - k), 0);
  rot(b.legL, -0.12 - 0.84 * k, 0.08, 0.14);
  rot(b.shinL, 0.18 + 1.24 * k);
  rot(b.footL, -0.06 - 0.34 * k);
  rot(b.legR, 0.08 - 0.92 * k, -0.08, -0.14);
  rot(b.shinR, 0.06 + 1.32 * k);
  rot(b.footR, -0.10 - 0.28 * k);
  // 铜头戟由高举顺势下压斜蓄于右侧后方
  rot(b.armR, -2.18 + 2.56 * k, 0.16 + 0.16 * k, -0.34 - 0.18 * k);
  rot(b.foreR, -0.32 - 0.42 * k, 0, 0);
  rot(b.armL, 0.24 - 0.96 * k, -0.14, 0.30 + 0.22 * k);
  rot(b.foreL, -0.58 - 0.22 * k, 0, 0);
  rot(b.neck, -0.11 * k, 0.08 * k, 0);
  rot(b.handR, -0.28 * k, 0, 0);
  plantStance(a, 0.055, 0.085);
  if (b.cape) rot(b.cape, 0.48 + 0.26 * k, 0, 0);
}

/** 两丈高空俯冲纵跃：前倾剪步下坠、铜头戟斜曳身侧，落地前脚先探 */
export function poseShiLeiLeapArc(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  const k = clamp(u, 0, 1);
  const mid = Math.sin(k * Math.PI);
  a.body.rotation.set(0.24 * mid + 0.10 * k, 0, 0);
  mov(b.hips, 0, 0.05 * mid, 0);
  rot(b.spine, 0.32 - 0.10 * k, -0.14 * mid, 0);
  rot(b.chest, 0.16, 0.12 * mid, 0);
  rot(b.head, -0.18, 0, 0);
  // 前腿高折、下落时下探准备踩水；后腿向后舒展
  rot(b.legR, -0.94 * (1 - 0.46 * k), 0, -0.08);
  rot(b.shinR, 1.36 - 0.72 * k);
  rot(b.footR, -0.18 + 0.26 * k);
  rot(b.legL, 0.42 * (1 - k) - 0.34 * k, 0, 0.08);
  rot(b.shinL, 0.74 - 0.24 * k);
  rot(b.footL, 0.18 * (1 - k));
  // 右手执铜戟上提蓄砸，左臂外展平衡
  rot(b.armR, -1.15 - 0.65 * k, 0.22, -0.44);
  rot(b.foreR, -0.48, 0, 0);
  rot(b.armL, -0.54 + 0.44 * k, -0.18, 0.56);
  rot(b.foreL, -0.46, 0, 0);
  if (b.cape) rot(b.cape, 0.85 + 0.22 * mid, 0, 0);
}

/** 砸入积水三点深蹲吸震 → 缓起挺身扬戟（双脚稳踩零滑步） */
export function poseShiLeiPuddleLand(a: BattleActor, u: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const k = clamp(u, 0, 1);
  // 0..0.34 深蹲定势吸震，0.34..1.0 平滑起身挺胸
  const crouch = k < 0.34 ? smooth(k / 0.16) : 1.0 - smooth((k - 0.34) / 0.66);
  const rise = k < 0.45 ? 0 : smooth((k - 0.45) / 0.55);
  mov(b.hips, 0, -0.042 - 0.267 * crouch, -0.055 * crouch);
  rot(b.hips, 0, -0.12 * crouch, 0);
  rot(b.spine, 0.52 * crouch - 0.08 * rise, 0.14 * crouch, 0);
  rot(b.chest, 0.22 * crouch - 0.06 * rise, -0.08 * crouch, 0);
  rot(b.head, -0.26 * crouch + 0.06 * rise, 0, 0);
  rot(b.legL, -1.04 * crouch - 0.06 * rise, 0.10, 0.16 * crouch + 0.08);
  rot(b.shinL, 1.54 * crouch + 0.10 * rise);
  rot(b.footL, -0.46 * crouch);
  rot(b.legR, -0.92 * crouch + 0.04 * rise, -0.10, -0.16 * crouch - 0.08);
  rot(b.shinR, 1.38 * crouch + 0.08 * rise);
  rot(b.footR, -0.42 * crouch);
  // 落水时右戟顿地、起身时挥戟斜指前方
  rot(b.armR, -0.35 * crouch - 1.35 * rise, 0.20, -0.28 - 0.18 * rise);
  rot(b.foreR, -0.78 * crouch - 0.36 * rise, 0, 0);
  rot(b.armL, -0.82 * crouch + 0.22 * rise, -0.14, 0.48 * crouch + 0.24 * rise);
  rot(b.foreL, -0.52 * crouch - 0.48 * rise, 0, 0);
  // The staff follows the shoulders a beat after the knees take the load.
  const recoil = Math.sin(Math.PI * clamp((k - 0.08) / 0.29, 0, 1));
  rot(b.neck, 0.15 * recoil - 0.10 * rise);
  rot(b.handR, 0.30 * recoil - 0.23 * rise, 0.12 * rise);
  rot(b.jaw, 0.18 * rise);
  plantStance(a, 0.092, 0.14);
  if (b.cape) rot(b.cape, 0.60 * crouch + 0.25 * rise, 0, 0);
}

export interface TempleIntroAuditFrame {
  t: number;
  phase: 'perch' | 'coil' | 'leap' | 'land' | 'rise';
  hr: [number, number, number];
  hy: number;
  br: [number, number, number];
  by: number;
  hIn: boolean;
  bIn: boolean;
  hPct: number;
  bPct: number;
}

export interface TempleBossIntroCallbacks {
  onBoltStrike?: (x: number, z: number) => void;
  onImpact?: () => void;
  onBanner?: () => void;
  onFinish?: () => void;
}

/**
 * 破庙首领石雷专属登场控制器：
 * - 支持首次完整演出（4.35s）与重进快演（1.65s）；
 * - 零硬切平滑机位、零瞬移、零滑步、零单帧大转身，自带逐帧自检记录。
 */
export class TempleBossIntroController {
  private readonly continuity = new StageContinuity();
  active = false;
  t = 0;
  dur = 4.35;
  repeat = false;
  readonly waterArcs = new PuddleSpreadArcs();
  readonly auditFrames: TempleIntroAuditFrame[] = [];

  private heroPos: THREE.Vector3 | null = null;
  private heroActor: BattleActor | null = null;
  private bossPos: THREE.Vector3 | null = null;
  private bossActor: BattleActor | null = null;
  private perchWatcher: BattleActor | null = null;
  private watcherT = 0;
  private heroStart = new THREE.Vector3();
  private heroStop = new THREE.Vector3();
  private heroWalkDur = 0;
  private boltFired = false;
  private jumpDustFired = false;
  private landed = false;
  private bannerFired = false;
  private puddleFlash = 0;
  private cbs: TempleBossIntroCallbacks = {};

  private tBolt = 1.25;
  private tCoilEnd = 1.65;
  private tLand = 2.38;
  private tRiseEnd = 3.55;
  private v0y = 3.2;
  private grav = 24.5;

  /** 进破庙第一帧就把石雷摆在无头神像断颈上俯瞰庭院，直到第二波（石雷本尊）无缝接管 */
  mountPerchWatcher(parent: THREE.Object3D) {
    if (this.perchWatcher) return;
    const a = new BattleActor('hj_boss');
    a.root.name = 'shileiStatuePerchWatcher';
    a.home.set(SHILEI_STATUE_PERCH[0], SHILEI_STATUE_PERCH[1], SHILEI_STATUE_PERCH[2]);
    a.off.set(0, 0, 0);
    a.yaw = 0;
    a.root.position.copy(a.home);
    a.root.rotation.y = 0;
    a.setRunning(false);
    poseShiLeiStatuePerch(a, 0);
    parent.add(a.root);
    this.perchWatcher = a;
    this.watcherT = 0;
  }

  updateWatcher(dt: number, heroPos: THREE.Vector3 | null) {
    const w = this.perchWatcher;
    if (!w || !w.root.visible) return;
    this.watcherT += dt;
    if (heroPos) {
      const wantYaw = Math.atan2(heroPos.x - SHILEI_STATUE_PERCH[0], heroPos.z - SHILEI_STATUE_PERCH[2]);
      w.yaw = wrapAngle(w.yaw + wrapAngle(wantYaw - w.yaw) * Math.min(1, dt * 4));
    }
    w.home.set(SHILEI_STATUE_PERCH[0], SHILEI_STATUE_PERCH[1], SHILEI_STATUE_PERCH[2]);
    w.off.set(0, 0, 0);
    w.update(dt);
    poseShiLeiStatuePerch(w, this.watcherT);
    w.root.position.set(SHILEI_STATUE_PERCH[0], SHILEI_STATUE_PERCH[1], SHILEI_STATUE_PERCH[2]);
    w.root.rotation.y = w.yaw;
  }

  hideWatcher() {
    if (this.perchWatcher) this.perchWatcher.root.visible = false;
  }

  start(opts: {
    heroPos: THREE.Vector3;
    heroActor: BattleActor;
    bossPos: THREE.Vector3;
    bossActor: BattleActor;
    repeat: boolean;
    callbacks?: TempleBossIntroCallbacks;
  }) {
    this.hideWatcher();
    this.heroPos = opts.heroPos;
    this.heroActor = opts.heroActor;
    this.bossPos = opts.bossPos;
    this.bossActor = opts.bossActor;
    this.repeat = opts.repeat;
    this.cbs = opts.callbacks ?? {};
    this.active = true;
    this.t = 0;
    this.boltFired = false;
    this.jumpDustFired = false;
    this.landed = false;
    this.bannerFired = false;
    this.puddleFlash = 0;
    this.auditFrames.length = 0;
    this.waterArcs.clear();

    if (opts.repeat) {
      // 重进压缩版：1.65s（石雷已在神像上 → 0.14s 殿前劈雷 → 0.30–1.02s 两丈跃落积水 → 1.02–1.65s 雷散起身名牌）
      this.tBolt = 0.14;
      this.tCoilEnd = 0.30;
      this.tLand = 1.02;
      this.tRiseEnd = 1.48;
      this.dur = 1.65;
    } else {
      // 首次完整版：4.35s（仰望断颈神像上的石雷 → 1.25s 殿前劈雷 → 1.65–2.38s 两丈跃落积水 → 2.38–3.55s 雷散起身长啸 → 4.35s 顺滑接入对白/战斗）
      this.tBolt = 1.25;
      this.tCoilEnd = 1.65;
      this.tLand = 2.38;
      this.tRiseEnd = 3.55;
      this.dur = 4.35;
    }

    const airDur = this.tLand - this.tCoilEnd;
    // 精确解真重力初速度，使 t = tLand 时严格落到 y = 0（零穿地、零悬空）
    this.v0y = (0.5 * this.grav * airDur * airDur - SHILEI_STATUE_PERCH[1]) / airDur;

    this.heroStart.copy(opts.heroPos);
    const distToPuddle = Math.hypot(opts.heroPos.x - SHILEI_PUDDLE_LAND[0], opts.heroPos.z - SHILEI_PUDDLE_LAND[2]);
    if (distToPuddle < 3.6) {
      // 若主角刚清完第一波恰好站在积水落点内，提前朝前跑离水坑至安全观战位（全程面朝行进方向，绝不倒走）
      this.heroStop.set(clamp(opts.heroPos.x, -3.8, 3.8), 0, -3.3);
      const runDist = this.heroStart.distanceTo(this.heroStop);
      this.heroWalkDur = opts.repeat ? Math.min(0.45, runDist / 4.8) : Math.min(0.95, Math.max(0.45, runDist / 3.8));
    } else if (!opts.repeat && opts.heroPos.z > 2.4) {
      const walkDist = Math.min(1.8, opts.heroPos.z - 1.6);
      this.heroStop.set(opts.heroPos.x, 0, opts.heroPos.z - walkDist);
      this.heroWalkDur = 1.05;
    } else {
      this.heroStop.copy(opts.heroPos);
      this.heroWalkDur = 0;
    }

    // Frame 0: 石雷无缝接管无头神像断颈上的赤脚站位！
    this.bossPos.set(SHILEI_STATUE_PERCH[0], SHILEI_STATUE_PERCH[1], SHILEI_STATUE_PERCH[2]);
    this.bossActor.root.visible = true;
    this.bossActor.home.copy(this.bossPos);
    this.bossActor.off.set(0, 0, 0);
    this.bossActor.yaw = this.perchWatcher ? this.perchWatcher.yaw : Math.atan2(this.heroStop.x - this.bossPos.x, this.heroStop.z - this.bossPos.z);
    this.bossActor.root.position.copy(this.bossPos);
    this.bossActor.root.rotation.y = this.bossActor.yaw;
    this.bossActor.setRunning(false);
    poseShiLeiStatuePerch(this.bossActor, this.watcherT);

    resetWalk(this.heroActor);
    this.heroActor.yaw = this.heroWalkDur > 0
      ? Math.atan2(this.heroStop.x - this.heroStart.x, this.heroStop.z - this.heroStart.z)
      : Math.atan2(SHILEI_STATUE_PERCH[0] - this.heroStart.x, SHILEI_STATUE_PERCH[2] - this.heroStart.z);
    this.heroActor.home.copy(this.heroStart);
    this.heroActor.off.set(0, 0, 0);
  }

  getPuddleFlash(): number {
    return this.puddleFlash;
  }

  private sampleScreen(a: BattleActor, worldH: number): { inFrame: boolean; pct: number } {
    worldCamera.updateMatrixWorld(true);
    const base = a.root.position;
    const f = base.clone().project(worldCamera);
    const h = base.clone().add(V3(0, worldH, 0)).project(worldCamera);
    const inFrame = Math.abs(f.x) <= 0.96 && Math.abs(h.x) <= 0.96 && f.y >= -0.98 && h.y <= 0.98 && f.z >= -1 && f.z <= 1;
    const pct = Math.max(0, (h.y - f.y) * 50);
    return { inFrame, pct: +pct.toFixed(1) };
  }

  step(dt: number, skipPressed: boolean): boolean {
    const arcFlash = this.waterArcs.update(dt);
    this.puddleFlash = Math.max(arcFlash, Math.max(0, this.puddleFlash - dt * 2.6));
    if (!this.active || !this.heroPos || !this.heroActor || !this.bossPos || !this.bossActor) return false;

    this.t += dt;
    if (skipPressed && this.t > 0.65) {
      this.finishImmediate();
      return false;
    }

    const hp = this.heroPos;
    const ha = this.heroActor;
    const bp = this.bossPos;
    const ba = this.bossActor;

    // 1. 刘白稳步就位（零滑步梯形步频 + 始终朝向行进方向，停稳后再转向仰望石雷，绝不倒走）
    const walkDur = this.heroWalkDur;
    const m = motionOf(ha);
    if (walkDur > 0 && this.t < walkDur) {
      const u = clamp(this.t / walkDur, 0, 1);
      const ease = u < 0.80 ? (u / 0.80) * 0.88 : 0.88 + 0.12 * (1 - Math.pow(1 - (u - 0.80) / 0.20, 2));
      const prevX = hp.x, prevZ = hp.z;
      hp.set(lerp(this.heroStart.x, this.heroStop.x, ease), 0, lerp(this.heroStart.z, this.heroStop.z, ease));
      const moved = Math.hypot(hp.x - prevX, hp.z - prevZ);
      const wantYaw = Math.atan2(this.heroStop.x - this.heroStart.x, this.heroStop.z - this.heroStart.z);
      ha.yaw = wrapAngle(ha.yaw + wrapAngle(wantYaw - ha.yaw) * Math.min(1, dt * 10));
      m.run = u < 0.82 ? 0.34 : 0.34 * (1 - (u - 0.82) / 0.18);
      if (moved > 1e-5) m.phase += (moved / 0.96) * Math.PI * 2;
      ha.home.copy(hp);
      ha.off.set(0, 0, 0);
      ha.update(dt);
    } else {
      hp.copy(this.heroStop);
      m.run = 0;
      const lookYaw = Math.atan2(bp.x - hp.x, bp.z - hp.z);
      ha.yaw = wrapAngle(ha.yaw + wrapAngle(lookYaw - ha.yaw) * Math.min(1, dt * 7));
      ha.home.copy(hp);
      ha.off.set(0, 0, 0);
      ha.update(dt);
    }

    // 2. 殿前劈雷触发
    if (!this.boltFired && this.t >= this.tBolt) {
      this.boltFired = true;
      const lx = SHILEI_PUDDLE_LAND[0], lz = SHILEI_PUDDLE_LAND[2];
      this.waterArcs.triggerBolt(lx, lz);
      this.cbs.onBoltStrike?.(lx, lz);
      if (PADD) {
        flashSky(0.85);
        fxBolt(V3(lx + 0.55, 16.5, lz - 0.4), V3(lx, 0.04, lz), 0xf0f8ff, { width: 0.34, life: 0.34, bright: 0.85 });
        fxRing(V3(lx, 0.06, lz), 0xb8e6ff, 3.6, { life: 0.62, width: 0.13, bright: 1.5 });
        fxSparks(V3(lx, 0.22, lz), 0xd8f2ff, 20, 5.2);
      }
      cue('thunder', 0.95);
      shake(0.24 * TUNE.shake);
      this.puddleFlash = 1.0;
    }

    // 3. 石雷四段物理动作：断颈伫立 → 屈膝蓄力 → 两丈抛物线跃下 → 落水电弧四散并起身长啸
    let phase: TempleIntroAuditFrame['phase'] = 'perch';
    ba.setRunning(false);
    const faceHeroYaw = Math.atan2(hp.x - bp.x, hp.z - bp.z);
    ba.yaw = wrapAngle(ba.yaw + wrapAngle(faceHeroYaw - ba.yaw) * Math.min(1, dt * 8));

    if (this.t < this.tBolt) {
      phase = 'perch';
      bp.set(SHILEI_STATUE_PERCH[0], SHILEI_STATUE_PERCH[1], SHILEI_STATUE_PERCH[2]);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseShiLeiStatuePerch(ba, this.t);
      ba.root.position.copy(bp);
    } else if (this.t < this.tCoilEnd) {
      phase = 'coil';
      const u = (this.t - this.tBolt) / Math.max(0.05, this.tCoilEnd - this.tBolt);
      bp.set(SHILEI_STATUE_PERCH[0], SHILEI_STATUE_PERCH[1], SHILEI_STATUE_PERCH[2]);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseShiLeiStatueCoil(ba, u);
      ba.root.position.copy(bp);
    } else if (this.t < this.tLand) {
      phase = 'leap';
      if (!this.jumpDustFired) {
        this.jumpDustFired = true;
        cue('whoosh', 0.72);
        fxSmoke(V3(SHILEI_STATUE_PERCH[0], SHILEI_STATUE_PERCH[1] + 0.12, SHILEI_STATUE_PERCH[2]), 0x9b9588, 7, { r: 0.55, spd: 1.4, up: 0.55, s: 0.34, life: 0.55 });
      }
      const airT = this.t - this.tCoilEnd;
      const airDur = Math.max(0.05, this.tLand - this.tCoilEnd);
      const u = clamp(airT / airDur, 0, 1);
      const x = lerp(SHILEI_STATUE_PERCH[0], SHILEI_PUDDLE_LAND[0], u);
      const z = lerp(SHILEI_STATUE_PERCH[2], SHILEI_PUDDLE_LAND[2], u);
      const y = Math.max(0, SHILEI_STATUE_PERCH[1] + this.v0y * airT - 0.5 * this.grav * airT * airT);
      bp.set(x, y, z);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseShiLeiLeapArc(ba, u);
      ba.root.position.copy(bp);
    } else if (this.t < this.tRiseEnd) {
      phase = 'land';
      if (!this.landed) {
        this.landed = true;
        bp.set(SHILEI_PUDDLE_LAND[0], 0, SHILEI_PUDDLE_LAND[2]);
        cue('land', 0.92);
        cue('thunder', 0.78);
        shake(0.32 * TUNE.shake);
        // 雷顺积水四散：放射状水面电弧 + 双层冷蓝水波 + 26 颗体素飞溅水花与电星
        this.waterArcs.trigger(bp.x, bp.z, 0.92);
        if (PADD) {
          flashSky(0.55);
          fxRing(V3(bp.x, 0.06, bp.z), 0xdcf4ff, 4.4, { life: 0.75, width: 0.12, bright: 1.5 });
          fxRing(V3(bp.x, 0.05, bp.z), 0x76c6ff, 5.2, { life: 0.92, width: 0.09, bright: 1.25 });
          fxSparks(V3(bp.x, 0.25, bp.z), 0xd8f2ff, 22, 5.6);
          for (let k = 0; k < 26; k++) {
            const ang = (k / 26) * Math.PI * 2 + (k % 3) * 0.17;
            const spd = 2.0 + (k % 5) * 0.85;
            const isSpark = k % 4 === 0;
            addBlock(V3(bp.x + Math.cos(ang) * 0.35, 0.14, bp.z + Math.sin(ang) * 0.35), {
              size: isSpark ? 0.09 : 0.11 + (k % 3) * 0.03,
              col: isSpark ? 0xd8f4ff : (k % 2 === 0 ? 0x6f96b8 : 0xa6c4dc),
              bright: isSpark ? 1.5 : 0.95,
              life: 0.48 + (k % 4) * 0.10,
              shrink: 0.28,
              grav: 14.5,
              floor: 0.03,
              v: V3(Math.cos(ang) * spd, 2.4 + (k % 4) * 0.85, Math.sin(ang) * spd),
            });
          }
        }
        this.cbs.onImpact?.();
      }
      const u = clamp((this.t - this.tLand) / Math.max(0.05, this.tRiseEnd - this.tLand), 0, 1);
      bp.set(SHILEI_PUDDLE_LAND[0], 0, SHILEI_PUDDLE_LAND[2]);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.update(dt);
      poseShiLeiPuddleLand(ba, u);
      ba.root.position.copy(bp);
    } else {
      phase = 'rise';
      if (!this.bannerFired) {
        this.bannerFired = true;
        ba.roar();
        cue('roar', 0.85);
        this.cbs.onBanner?.();
      }
      bp.set(SHILEI_PUDDLE_LAND[0], 0, SHILEI_PUDDLE_LAND[2]);
      ba.home.copy(bp);
      ba.off.set(0, 0, 0);
      ba.body.rotation.set(0, 0, 0);
      ba.update(dt);
      ba.root.position.copy(bp);
    }

    if (phase !== 'rise') articulateArms(ba);
    this.continuity.apply(ba, dt);
    const hScr = this.sampleScreen(ha, 1.82);
    const bScr = this.sampleScreen(ba, 2.18);
    this.auditFrames.push({
      t: +this.t.toFixed(3),
      phase,
      hr: [+hp.x.toFixed(3), +hp.y.toFixed(3), +hp.z.toFixed(3)],
      hy: +ha.yaw.toFixed(3),
      br: [+bp.x.toFixed(3), +bp.y.toFixed(3), +bp.z.toFixed(3)],
      by: +ba.yaw.toFixed(3),
      hIn: hScr.inFrame,
      bIn: bScr.inFrame,
      hPct: hScr.pct,
      bPct: bScr.pct,
    });

    if (this.t >= this.dur) {
      this.finishImmediate();
      return false;
    }
    return true;
  }

  finishImmediate() {
    if (!this.active) return;
    this.active = false;
    if (this.heroPos && this.heroActor) {
      this.heroPos.copy(this.heroStop);
      motionOf(this.heroActor).run = 0;
      this.heroActor.home.copy(this.heroPos);
      this.heroActor.off.set(0, 0, 0);
      this.heroActor.yaw = Math.atan2(SHILEI_PUDDLE_LAND[0] - this.heroPos.x, SHILEI_PUDDLE_LAND[2] - this.heroPos.z);
    }
    if (this.bossPos && this.bossActor) {
      this.bossPos.set(SHILEI_PUDDLE_LAND[0], 0, SHILEI_PUDDLE_LAND[2]);
      this.bossActor.home.copy(this.bossPos);
      this.bossActor.off.set(0, 0, 0);
      this.bossActor.body.rotation.set(0, 0, 0);
      this.bossActor.root.position.copy(this.bossPos);
      this.bossActor.setRunning(false);
      if (this.heroPos) {
        this.bossActor.yaw = Math.atan2(this.heroPos.x - this.bossPos.x, this.heroPos.z - this.bossPos.z);
      }
      this.bossActor.root.rotation.y = this.bossActor.yaw;
    }
    if (!this.bannerFired) {
      this.bannerFired = true;
      this.cbs.onBanner?.();
    }
    this.cbs.onFinish?.();
  }

  /** 连续零硬切机位（恒走东侧 +X 开阔御道，绝不落到西侧 [-4.4,-3.6] 钟亭屋顶背后！）：
   *  平滑压低仰拍无头神像断颈上的赤脚石雷 → 兼收殿前劈雷与两丈纵跃 → 拍清砸水与 8 道电弧四散 → 平滑落回正常战斗镜头 */
  camPose(normal: { base: THREE.Vector3; look: THREE.Vector3; fov: number }): { base: THREE.Vector3; look: THREE.Vector3; fov: number } | null {
    if (!this.active || !this.heroPos || !this.bossPos) return null;
    const bx = this.bossPos.x, by = this.bossPos.y, bz = this.bossPos.z;

    // 关键帧 0（东侧低机位近景仰拍）：清晰拍全无头神像、断颈上赤脚持戟的石雷与地侧残首（零柱梁/钟亭遮挡）
    const k0Base = V3(2.15, 2.70, -2.35);
    const k0Look = V3(0.0, 3.95, -14.55);
    const k0Fov = 42;

    // 关键帧 1（东侧开阔位 · 殿前劈雷与神像蓄力起跳）：同时收进神像肩头与殿前积水天雷柱
    const k1Base = V3(3.95, 3.65, 0.45);
    const k1Look = V3(0.0, 2.35, -11.40);
    const k1Fov = 46;

    // 关键帧 2（东侧俯拍 · 砸入积水 & 雷顺积水四散）：完整拍清石雷落水、飞溅水花与 8 道放射水面电弧
    const k2Base = V3(4.25, 4.15, 1.25);
    const k2Look = V3(0.0, 1.05, -7.60);
    const k2Fov = 45;

    const holdBase = V3(3.85, 4.05, 1.65);
    const holdLook = V3(bx * 0.25, 1.20, -7.40);

    if (this.repeat) {
      // 重进快演（1.65s）：平滑切入 k1 → 追跃至 k2 落水电弧 → 平滑退回战斗镜头
      if (this.t < this.tCoilEnd) {
        const p = smooth(this.t / Math.max(0.05, this.tCoilEnd));
        return {
          base: normal.base.clone().lerp(k1Base, p),
          look: normal.look.clone().lerp(k1Look, p),
          fov: lerp(normal.fov, k1Fov, p),
        };
      }
      if (this.t < this.tLand) {
        const p = smooth((this.t - this.tCoilEnd) / Math.max(0.05, this.tLand - this.tCoilEnd));
        const look = k1Look.clone().lerp(k2Look, p);
        look.y = lerp(look.y, Math.max(1.0, by * 0.60 + 0.85), 0.35);
        look.z = lerp(look.z, bz * 0.5 + (-7.45) * 0.5, 0.25);
        return {
          base: k1Base.clone().lerp(k2Base, p),
          look,
          fov: lerp(k1Fov, k2Fov, p),
        };
      }
      if (this.t < this.tRiseEnd) {
        const p = smooth((this.t - this.tLand) / Math.max(0.05, this.tRiseEnd - this.tLand));
        return {
          base: k2Base.clone().lerp(holdBase, p),
          look: k2Look.clone().lerp(holdLook, p),
          fov: lerp(k2Fov, 44, p),
        };
      }
      const p = smooth((this.t - this.tRiseEnd) / Math.max(0.05, this.dur - this.tRiseEnd));
      return {
        base: holdBase.clone().lerp(normal.base, p),
        look: holdLook.clone().lerp(normal.look, p),
        fov: lerp(44, normal.fov, p),
      };
    }

    // 首次完整演（4.35s）：
    // 0.00..0.48s 平滑压镜进入 k0 低角度神像仰拍
    const tEnter = 0.48;
    if (this.t < tEnter) {
      const p = smooth(this.t / tEnter);
      return {
        base: normal.base.clone().lerp(k0Base, p),
        look: normal.look.clone().lerp(k0Look, p),
        fov: lerp(normal.fov, k0Fov, p),
      };
    }
    if (this.t < this.tBolt) {
      const p = smooth((this.t - tEnter) / Math.max(0.05, this.tBolt - tEnter));
      return {
        base: k0Base.clone().lerp(k1Base, p),
        look: k0Look.clone().lerp(k1Look, p),
        fov: lerp(k0Fov, k1Fov, p),
      };
    }
    if (this.t < this.tLand) {
      const p = smooth((this.t - this.tBolt) / Math.max(0.05, this.tLand - this.tBolt));
      const base = k1Base.clone().lerp(k2Base, p);
      // 实时微追空中石雷高度，确保两丈跃起高点与落水瞬间都在画内
      const look = k1Look.clone().lerp(k2Look, p);
      look.y = lerp(look.y, Math.max(1.0, by * 0.62 + 0.85), 0.38);
      look.z = lerp(look.z, bz * 0.55 + (-7.45) * 0.45, 0.28);
      return { base, look, fov: lerp(k1Fov, k2Fov, p) };
    }
    if (this.t < this.tRiseEnd) {
      const p = smooth((this.t - this.tLand) / Math.max(0.05, this.tRiseEnd - this.tLand));
      return {
        base: k2Base.clone().lerp(holdBase, p),
        look: k2Look.clone().lerp(holdLook, p),
        fov: lerp(k2Fov, 44, p),
      };
    }
    const p = smooth((this.t - this.tRiseEnd) / Math.max(0.05, this.dur - this.tRiseEnd));
    return {
      base: holdBase.clone().lerp(normal.base, p),
      look: holdLook.clone().lerp(normal.look, p),
      fov: lerp(44, normal.fov, p),
    };
  }

  dispose() {
    this.continuity.reset();
    this.waterArcs.dispose();
    if (this.perchWatcher) {
      this.perchWatcher.root.parent?.remove(this.perchWatcher.root);
      this.perchWatcher.dispose();
      this.perchWatcher = null;
    }
  }
}
