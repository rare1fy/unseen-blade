// 28i/28k · 破庙转阶段专属物理破坏、真碰撞与穿模审计系统（WebGL1 / ES2015 兼容，进屋预编译零卡顿）：
//   1) Beat ① 雷劈殿：大殿屋顶沿梁断成数截，瓦片成片先顺坡滑落再翻滚砸地，梁头折断与红柱截断飞落；
//   2) Beat ② 地裂：严格沿 P2 岩柱顶面边界跑一圈发黑变宽地裂缝、喷土、接缝方砖翻落黑缝，回廊沿檩条分段崩断；
//   3) 全部碎块带真实刚体碰撞（地面 / 石灯 / 石碑 / 钟亭 / 汉阙 / 韩越墙 / 其他已落地碎块）与角色 0.6m 圆柱避让：
//      - 发射前按当时刘白与石雷真实位置自动规避轨迹；
//      - 碰地弹跳扬尘并停住成为永久残局（降落后位置/角度与转阶段结束严格 0 差）；
//      - 每帧实时审计所有碎块对人圆柱、静物包围盒、地面与碎块互穿的最大穿插深度（cm），写入 gates.json。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { batchActor, releaseActorBatch } from '../engine/rigidBatch';
import { VoxelBoxBatch } from './elementFx';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { fxChips, fxSmoke } from '../fx/fx';
import { TEMPLE_BELL_POS, TEMPLE_QUE_POS, TEMPLE_LANTERN_POS } from './templePlay';
import type { Solid } from './solids';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export interface StaticPropCollider {
  name: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface DebrisAuditBox {
  name: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  checkGround: boolean;
  checkDebrisPair: boolean;
}

export interface DebrisPenetrationStats {
  maxPenetrationCm: number;
  maxHeroPenCm: number;
  maxBossPenCm: number;
  maxPropPenCm: number;
  maxGroundPenCm: number;
  maxDebrisPairPenCm: number;
  worstDetail: string;
}

interface CrackSegment {
  cx: number;
  cz: number;
  lenX: number;
  lenZ: number;
  dir: 'x' | 'z';
  uAt: number;
  outX: number;
  outZ: number;
  internal: boolean;
  fxFired: boolean;
}

interface RigidDebrisSpec {
  name: string;
  mesh: THREE.Group;
  kind: 'tileSheet' | 'snappedBeam' | 'colDrum' | 'flipSlab' | 'dirtClod';
  /** 半尺寸（局部空间，单位米） */
  hx: number;
  hy: number;
  hz: number;
  x0: number;
  y0: number;
  z0: number;
  vx0: number;
  vy0: number;
  vz0: number;
  /** 屋瓦成片滑落阶段：先沿坡滑行 slideDur 秒再离坡翻滚坠落 */
  slideDur: number;
  slideVx: number;
  slideVy: number;
  slideVz: number;
  g: number;
  releaseT: number;
  rot0: [number, number, number];
  rotVel0: [number, number, number];
  /** true = 专落黑裂缝深处的砖/土块；false = 必须与地面/静物/碎块碰撞并停成残局 */
  fissureBound: boolean;
  // 动态运行态
  activated: boolean;
  settled: boolean;
  bounces: number;
  landFxDone: boolean;
  age: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
}

/** 严格贴合院子外沿（含方案 A 嵌合外沿块与内角块外边界，且避开北侧石灯）的西半圈折点，从正北 (0,-13.2) 跑至正南 (0,14.2)。 */
const WEST_PERIMETER_PTS: ReadonlyArray<readonly [number, number]> = [
  [  0.0, -13.2],
  [ -6.8, -13.2],
  [ -6.8, -11.1],
  [-10.5, -11.1],
  [-10.5,  -7.5],
  [-12.6,  -7.5],
  [-12.6,   4.4],
  [ -7.5,   4.4],
  [ -4.2,   4.4],
  [ -4.2,  14.2],
  [  0.0,  14.2],
];

/** 方案 A 内部裂纹：待石雷第 3 道追身落雷（3.66s）砸在台沿身后时顺势撕开外沿/内角砖缝，零高凸翻土肩、不提前剧透垮台！ */
const WEST_SLAB_SEAMS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [-12.6, 1.5, -10.5, 1.5, 0.74],
  [-10.5, 1.5, -10.5, 4.4, 0.78],
  [-10.5, 2.8,  -7.5, 2.8, 0.82],
  [ -7.5, 2.8,  -7.5, 4.4, 0.86],
];

function buildPerimeterSegments(): CrackSegment[] {
  const out: CrackSegment[] = [];
  const addBranch = (signX: -1 | 1) => {
    const pts = WEST_PERIMETER_PTS.map(([x, z]) => [x * signX, z] as const);
    let totalLen = 0;
    const edgeLens: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      edgeLens.push(len);
      totalLen += len;
    }
    let accLen = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = edgeLens[i];
      const isX = Math.abs(bx - ax) > Math.abs(bz - az);
      const subN = Math.max(1, Math.round(len / 2.2));
      for (let k = 0; k < subN; k++) {
        const t0 = k / subN;
        const t1 = (k + 1) / subN;
        const mx = ax + (bx - ax) * (t0 + t1) * 0.5;
        const mz = az + (bz - az) * (t0 + t1) * 0.5;
        const segLen = len / subN;
        const uAt = (accLen + len * (t0 + 0.35 / subN)) / Math.max(0.01, totalLen);
        let outX = 0, outZ = 0;
        if (isX) outZ = mz < -2.5 ? -1 : 1;
        else outX = mx < 0 ? -1 : 1;
        out.push({
          cx: mx,
          cz: mz,
          lenX: isX ? segLen + 0.08 : 0.0,
          lenZ: isX ? 0.0 : segLen + 0.08,
          dir: isX ? 'x' : 'z',
          uAt: clamp01(uAt),
          outX,
          outZ,
          internal: false,
          fxFired: false,
        });
      }
      accLen += len;
    }
    // 方案 A：在 outer/inner 两块即将撕裂的真实台面砖缝上画细黑裂口
    for (const [ax0, az0, bx0, bz0, uAt] of WEST_SLAB_SEAMS) {
      const ax = ax0 * signX;
      const bx = bx0 * signX;
      const isX = Math.abs(bx - ax) > Math.abs(bz0 - az0);
      const len = Math.hypot(bx - ax, bz0 - az0);
      out.push({
        cx: (ax + bx) * 0.5,
        cz: (az0 + bz0) * 0.5,
        lenX: isX ? len : 0.0,
        lenZ: isX ? 0.0 : len,
        dir: isX ? 'x' : 'z',
        uAt,
        outX: 0,
        outZ: 0,
        internal: true,
        fxFired: false,
      });
    }
  };
  addBranch(-1);
  addBranch(1);
  return out;
}

const _m4 = new THREE.Matrix4();

/** 精确计算旋转后盒体在世界空间的保守包围盒半尺寸。 */
function computeWorldHalfExtents(hx: number, hy: number, hz: number, rot: THREE.Euler): [number, number, number] {
  _m4.makeRotationFromEuler(rot);
  const e = _m4.elements;
  const wx = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz;
  const wy = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz;
  const wz = Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz;
  return [wx, wy, wz];
}

/** 计算轴对齐盒体与竖直圆柱 (cx, cz, r, [cy, cy+ch]) 的穿插深度（米，>0 表示穿模）。 */
function boxCylinderPenetration(
  minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number,
  cx: number, cy: number, cz: number, r: number, ch: number,
): number {
  const oy = Math.min(maxY, cy + ch) - Math.max(minY, cy);
  if (oy <= 0) return 0;
  const nearX = Math.max(minX, Math.min(cx, maxX));
  const nearZ = Math.max(minZ, Math.min(cz, maxZ));
  const dx = cx - nearX;
  const dz = cz - nearZ;
  const dist = Math.hypot(dx, dz);
  if (dist >= r) return 0;
  return Math.min(oy, r - dist);
}

/** 计算两个 AABB 的最小分离穿插深度（米，>0 表示穿模）。 */
function boxBoxPenetration(
  ax0: number, ax1: number, ay0: number, ay1: number, az0: number, az1: number,
  bx0: number, bx1: number, by0: number, by1: number, bz0: number, bz1: number,
): number {
  const ox = Math.min(ax1, bx1) - Math.max(ax0, bx0);
  if (ox <= 0) return 0;
  const oy = Math.min(ay1, by1) - Math.max(ay0, by0);
  if (oy <= 0) return 0;
  const oz = Math.min(az1, bz1) - Math.max(az0, bz0);
  if (oz <= 0) return 0;
  return Math.min(ox, oy, oz);
}

/** 构造带筒瓦垄的成片汉式屋瓦碎块（横平竖直体素大块，0 穿帮）。 */
function buildTileSheetMesh(
  tileMat: THREE.Material,
  ridgeMat: THREE.Material,
  woodMat: THREE.Material,
  geoms: THREE.BufferGeometry[],
): THREE.Group {
  const g = new THREE.Group();
  const baseGeo = new THREE.BoxGeometry(1.16, 0.14, 0.96);
  const rafterGeo = new THREE.BoxGeometry(1.08, 0.08, 0.14);
  const ridgeGeo = new THREE.BoxGeometry(0.12, 0.06, 0.94);
  geoms.push(baseGeo, rafterGeo, ridgeGeo);
  const base = new THREE.Mesh(baseGeo, tileMat);
  base.position.y = 0.02;
  g.add(base);
  for (const rz of [-0.30, 0.30]) {
    const raf = new THREE.Mesh(rafterGeo, woodMat);
    raf.position.set(0, -0.07, rz);
    g.add(raf);
  }
  for (const rx of [-0.42, -0.14, 0.14, 0.42]) {
    const rd = new THREE.Mesh(ridgeGeo, ridgeMat);
    rd.position.set(rx, 0.10, 0);
    g.add(rd);
  }
  return g;
}

/** 构造梁头折断焦黑木梁（两端不齐折断头 + 炭黑断面）。 */
function buildSnappedBeamMesh(
  woodMat: THREE.Material,
  charMat: THREE.Material,
  geoms: THREE.BufferGeometry[],
): THREE.Group {
  const g = new THREE.Group();
  const mainGeo = new THREE.BoxGeometry(1.48, 0.24, 0.26);
  const tipGeo = new THREE.BoxGeometry(0.28, 0.16, 0.22);
  geoms.push(mainGeo, tipGeo);
  const main = new THREE.Mesh(mainGeo, woodMat);
  const tipL = new THREE.Mesh(tipGeo, charMat);
  tipL.position.set(-0.80, -0.03, 0.01);
  const tipR = new THREE.Mesh(tipGeo, charMat);
  tipR.position.set(0.80, 0.03, -0.01);
  g.add(main, tipL, tipR);
  return g;
}

/** 构造折断朱漆柱段（红柱身 + 焦黑折断面）。 */
function buildColumnDrumMesh(
  redMat: THREE.Material,
  charMat: THREE.Material,
  geoms: THREE.BufferGeometry[],
): THREE.Group {
  const g = new THREE.Group();
  const shaftGeo = new THREE.BoxGeometry(0.36, 0.96, 0.36);
  const capGeo = new THREE.BoxGeometry(0.30, 0.16, 0.30);
  geoms.push(shaftGeo, capGeo);
  const shaft = new THREE.Mesh(shaftGeo, redMat);
  const cap = new THREE.Mesh(capGeo, charMat);
  cap.position.y = 0.54;
  g.add(shaft, cap);
  return g;
}

export class TempleShiftCollapseFx {
  readonly group = new THREE.Group();
  private crackGroup = new THREE.Group();
  private crackMeshes: THREE.Mesh[] = [];
  private crackShoulderBatch: VoxelBoxBatch;
  private segments: CrackSegment[] = [];
  private rigidPieces: RigidDebrisSpec[] = [];
  private staticColliders: StaticPropCollider[] = [];
  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];

  private lastSimT = 0;
  maxStationaryFloatObserved = 0;

  // 28k: 每帧穿模深度统计（厘米）
  private penStats: DebrisPenetrationStats = {
    maxPenetrationCm: 0,
    maxHeroPenCm: 0,
    maxBossPenCm: 0,
    maxPropPenCm: 0,
    maxGroundPenCm: 0,
    maxDebrisPairPenCm: 0,
    worstDetail: 'none',
  };

  constructor() {
    this.group.name = 'templeShiftCollapseFx';
    this.crackGroup.name = 'templePerimeterBlackFissure';
    this.group.add(this.crackGroup);

    this.segments = buildPerimeterSegments();

    // 1) 变宽发黑的边界地裂缝（纯黑深渊条，绝不发白/发亮）
    const crackMat = new THREE.MeshBasicMaterial({ color: 0x050609, fog: true });
    const crackUnitGeo = new THREE.BoxGeometry(1, 0.22, 1);
    this.sharedMats.push(crackMat);
    this.sharedGeos.push(crackUnitGeo);

    for (let i = 0; i < this.segments.length; i++) {
      const m = new THREE.Mesh(crackUnitGeo, crackMat);
      m.visible = false;
      this.crackGroup.add(m);
      this.crackMeshes.push(m);
    }

    this.crackShoulderBatch = new VoxelBoxBatch(this.segments.length * 2 + 8, {
      name: 'templeCrackShoulders',
      emissive: false,
      shade: true,
      toneMapped: true,
    });
    this.crackGroup.add(this.crackShoulderBatch.mesh);

    // 共享材质
    const tileMat = new THREE.MeshLambertMaterial({ color: HC.tile });
    const ridgeMat = new THREE.MeshLambertMaterial({ color: HC.tileL });
    const woodMat = new THREE.MeshLambertMaterial({ color: HC.woodD });
    const charMat = new THREE.MeshLambertMaterial({ color: HC.char });
    const redMat = new THREE.MeshLambertMaterial({ color: HC.redD });
    const slabMatA = new THREE.MeshLambertMaterial({ color: 0x847a68 });
    const slabMatB = new THREE.MeshLambertMaterial({ color: 0x706758 });
    const dirtMatA = new THREE.MeshLambertMaterial({ color: 0x4c3a2b });
    const dirtMatB = new THREE.MeshLambertMaterial({ color: 0x3b2d21 });
    this.sharedMats.push(tileMat, ridgeMat, woodMat, charMat, redMat, slabMatA, slabMatB, dirtMatA, dirtMatB);

    const slabGeo = new THREE.BoxGeometry(0.84, 0.20, 0.84);
    const dirtGeo = new THREE.BoxGeometry(0.38, 0.30, 0.38);
    this.sharedGeos.push(slabGeo, dirtGeo);

    let rs = 28917;
    const rng = () => {
      rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0;
      return rs / 4294967296;
    };

    const pushPiece = (p: Omit<RigidDebrisSpec, 'activated' | 'settled' | 'bounces' | 'landFxDone' | 'age' | 'pos' | 'vel' | 'rot' | 'rotVel'>) => {
      p.mesh.visible = false;
      this.group.add(p.mesh);
      this.rigidPieces.push({
        ...p,
        activated: false,
        settled: false,
        bounces: 0,
        landFxDone: false,
        age: 0,
        pos: V3(p.x0, p.y0, p.z0),
        vel: V3(p.vx0, p.vy0, p.vz0),
        rot: new THREE.Euler(p.rot0[0], p.rot0[1], p.rot0[2]),
        rotVel: V3(p.rotVel0[0], p.rotVel0[1], p.rotVel0[2]),
      });
    };

    // 2) Beat ① 大殿成片屋瓦滑落（12 片：先沿坡滑下再翻滚砸地弹跳停成残局，全落在北台基外缘绝不砸进灯柱/人）
    for (let i = 0; i < 12; i++) {
      const side = (i & 1) ? 1 : -1;
      const colIdx = Math.floor(i / 2);
      const mesh = buildTileSheetMesh(tileMat, ridgeMat, woodMat, this.sharedGeos);
      pushPiece({
        name: `hallTileSheet_${i}`,
        mesh,
        kind: 'tileSheet',
        hx: 0.58, hy: 0.13, hz: 0.48,
        x0: side * (1.2 + colIdx * 1.45),
        y0: 7.4 - (colIdx % 3) * 0.65,
        z0: -13.6 + (rng() - 0.5) * 0.6,
        slideDur: 0.24 + (i % 3) * 0.06,
        slideVx: side * (1.5 + rng() * 0.8),
        slideVy: -2.2,
        slideVz: 1.6 + rng() * 0.6,
        vx0: side * (1.6 + rng() * 1.4),
        vy0: -1.6 - rng() * 1.2,
        vz0: 1.2 + rng() * 0.9,
        g: 19.5,
        releaseT: 0.52 + (i / 12) * 0.95,
        rot0: [0.32, side * 0.12, -side * 0.18],
        rotVel0: [2.2 + rng() * 1.8, (rng() - 0.5) * 2.0, -side * (2.0 + rng() * 1.8)],
        fissureBound: false,
      });
    }

    // 3) Beat ① 大殿梁头折断飞落（6 根焦黑折断梁，碰地/碰石块弹开停住）
    for (let i = 0; i < 6; i++) {
      const side = (i & 1) ? 1 : -1;
      const mesh = buildSnappedBeamMesh(woodMat, charMat, this.sharedGeos);
      pushPiece({
        name: `hallSnappedBeam_${i}`,
        mesh,
        kind: 'snappedBeam',
        hx: 0.94, hy: 0.14, hz: 0.15,
        x0: side * (1.8 + Math.floor(i / 2) * 2.4),
        y0: 5.8 - (i % 2) * 0.7,
        z0: -13.2,
        slideDur: 0.14,
        slideVx: side * 1.1,
        slideVy: -1.4,
        slideVz: 0.9,
        vx0: side * (1.4 + rng() * 1.2),
        vy0: -1.2 - rng() * 1.0,
        vz0: 0.8 + rng() * 0.8,
        g: 20.5,
        releaseT: 0.68 + (i / 6) * 0.85,
        rot0: [0.12, side * 0.35, -side * 0.25],
        rotVel0: [(rng() - 0.5) * 3.0, (rng() - 0.5) * 2.5, -side * (2.4 + rng() * 1.6)],
        fissureBound: false,
      });
    }

    // 4) Beat ①/② 大殿与回廊折断红柱段（8 截，替代原无碰撞 blocks.collapse，带真实碰撞与停稳残局）
    const drumSpecs: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
      // [x0, y0, z0, vx, vz, releaseT]
      [ -9.8, 3.2, -13.1, -1.6,  0.5, 0.88],
      [ -5.8, 3.4, -13.1, -1.1,  0.6, 0.96],
      [  5.8, 3.4, -13.1,  1.1,  0.6, 0.96],
      [  9.8, 3.2, -13.1,  1.6,  0.5, 1.04],
      [-13.8, 2.5,  -8.4, -1.6, -0.3, 2.74],
      [-13.8, 2.5,  -4.2, -1.7,  0.4, 2.94],
      [ 13.8, 2.5,  -8.4,  1.6, -0.3, 2.78],
      [ 13.8, 2.5,  -4.2,  1.7,  0.4, 2.98],
    ];
    for (let i = 0; i < drumSpecs.length; i++) {
      const [x0, y0, z0, vx, vz, relT] = drumSpecs[i];
      const mesh = buildColumnDrumMesh(redMat, charMat, this.sharedGeos);
      pushPiece({
        name: `columnDrum_${i}`,
        mesh,
        kind: 'colDrum',
        hx: 0.20, hy: 0.56, hz: 0.20,
        x0, y0, z0,
        slideDur: 0, slideVx: 0, slideVy: 0, slideVz: 0,
        vx0: vx, vy0: -0.8, vz0: vz,
        g: 21.0,
        releaseT: relT,
        rot0: [0.10, i * 0.5, x0 < 0 ? 0.35 : -0.35],
        rotVel0: [(rng() - 0.5) * 2.4, (rng() - 0.5) * 1.8, x0 < 0 ? 3.2 : -3.2],
        fissureBound: false,
      });
    }

    // 5) Beat ② 回廊瓦片成片滑落 + 折断檩梁（10 件，朝外侧/沿裂口翻落，严守碰撞绝不穿灯柱/人）
    for (let i = 0; i < 10; i++) {
      const side = (i & 1) ? 1 : -1;
      const isBeam = i % 3 === 0;
      const mesh = isBeam
        ? buildSnappedBeamMesh(woodMat, charMat, this.sharedGeos)
        : buildTileSheetMesh(tileMat, ridgeMat, woodMat, this.sharedGeos);
      pushPiece({
        name: `cloisterDebris_${i}`,
        mesh,
        kind: isBeam ? 'snappedBeam' : 'tileSheet',
        hx: isBeam ? 0.94 : 0.58,
        hy: isBeam ? 0.14 : 0.13,
        hz: isBeam ? 0.15 : 0.48,
        x0: side * (14.4 + (rng() - 0.5) * 0.4),
        y0: 3.1 + rng() * 0.4,
        z0: -8.6 + (i / 10) * 6.2,
        slideDur: 0.18,
        slideVx: side * 1.4,
        slideVy: -1.8,
        slideVz: (rng() - 0.5) * 0.6,
        vx0: side * (1.8 + rng() * 1.1),
        vy0: -1.4 - rng() * 0.8,
        vz0: (rng() - 0.5) * 1.0,
        g: 20.5,
        releaseT: 2.70 + (i / 10) * 0.72,
        rot0: [0.10, Math.PI * 0.5, side * 0.25],
        rotVel0: [(rng() - 0.5) * 2.5, (rng() - 0.5) * 2.0, side * (2.4 + rng() * 1.5)],
        fissureBound: false,
      });
    }

    // 6) Beat ② 接缝方砖断开往黑裂缝翻落（专落黑缝，同样受角色圆柱与静物避让）
    const crackDur = 3.65 - 2.20;
    for (let i = 0; i < this.segments.length; i += 2) {
      const seg = this.segments[i];
      const m = new THREE.Mesh(slabGeo, (i & 2) ? slabMatA : slabMatB);
      const g = new THREE.Group();
      g.add(m);
      const x0 = seg.cx + seg.outX * 0.55;
      const z0 = seg.cz + seg.outZ * 0.55;
      const inX = -seg.outX;
      const inZ = -seg.outZ;
      pushPiece({
        name: `flipSlab_${i}`,
        mesh: g,
        kind: 'flipSlab',
        hx: 0.42, hy: 0.10, hz: 0.42,
        x0, y0: 0.12, z0,
        slideDur: 0, slideVx: 0, slideVy: 0, slideVz: 0,
        vx0: inX * (0.9 + rng() * 0.7),
        vy0: 1.9 + rng() * 1.3,
        vz0: inZ * (0.9 + rng() * 0.7),
        g: 22.5,
        releaseT: 2.20 + seg.uAt * crackDur,
        rot0: [0, 0, 0],
        rotVel0: [seg.dir === 'x' ? (seg.outZ > 0 ? -3.2 : 3.2) : 0.4, 0.3, seg.dir === 'z' ? (seg.outX > 0 ? 3.2 : -3.2) : 0.4],
        fissureBound: true,
      });
    }

    // 7) Beat ② 黑裂缝往上喷射的泥土块（向外侧抛落回黑缝，带角色与静物避让）
    for (let i = 0; i < this.segments.length; i += 2) {
      const seg = this.segments[i];
      const m = new THREE.Mesh(dirtGeo, (i & 2) ? dirtMatA : dirtMatB);
      const sc = 0.75 + rng() * 0.55;
      m.scale.set(sc, sc * 0.85, sc);
      const g = new THREE.Group();
      g.add(m);
      pushPiece({
        name: `dirtPlume_${i}`,
        mesh: g,
        kind: 'dirtClod',
        hx: 0.19 * sc, hy: 0.15 * sc, hz: 0.19 * sc,
        x0: seg.cx + seg.outX * 0.25,
        y0: 0.18,
        z0: seg.cz + seg.outZ * 0.25,
        slideDur: 0, slideVx: 0, slideVy: 0, slideVz: 0,
        vx0: seg.outX * (1.2 + rng() * 1.6) + (rng() - 0.5) * 0.8,
        vy0: 5.8 + rng() * 3.6,
        vz0: seg.outZ * (1.2 + rng() * 1.6) + (rng() - 0.5) * 0.8,
        g: 23.0,
        releaseT: 2.20 + seg.uAt * crackDur,
        rot0: [0, 0, 0],
        rotVel0: [(rng() - 0.5) * 7.0, (rng() - 0.5) * 6.0, (rng() - 0.5) * 7.0],
        fissureBound: true,
      });
    }

    // Each rigid box uses a single material. Remove BoxGeometry's six unused
    // face groups so the standard prop batch can follow every tumbling piece.
    // Without bone textures the original meshes keep rendering individually.
    for (const geo of this.sharedGeos) geo.clearGroups();
    this.crackShoulderBatch.mesh.userData.noBatch = true; // streamed vertices
    this.group.userData.propBatch = true;
    batchActor(this.group);
    this.setStaticColliders([]);
  }

  /** 收集当前破庙庭院内所有真实静物碰撞体（石灯、石碑、铜鼎、钟亭、双汉阙、韩越墙及场景实心物件）。 */
  setStaticColliders(solids: readonly Solid[]) {
    const out: StaticPropCollider[] = [
      { name: 'bellPavilion', minX: TEMPLE_BELL_POS[0] - 1.75, maxX: TEMPLE_BELL_POS[0] + 1.75, minY: 0, maxY: 3.6, minZ: TEMPLE_BELL_POS[1] - 1.25, maxZ: TEMPLE_BELL_POS[1] + 1.25 },
      { name: 'queW', minX: TEMPLE_QUE_POS[0][0] - 1.15, maxX: TEMPLE_QUE_POS[0][0] + 1.15, minY: 0, maxY: 5.5, minZ: TEMPLE_QUE_POS[0][1] - 1.15, maxZ: TEMPLE_QUE_POS[0][1] + 1.15 },
      { name: 'queE', minX: TEMPLE_QUE_POS[1][0] - 1.15, maxX: TEMPLE_QUE_POS[1][0] + 1.15, minY: 0, maxY: 5.5, minZ: TEMPLE_QUE_POS[1][1] - 1.15, maxZ: TEMPLE_QUE_POS[1][1] + 1.15 },
      { name: 'hanYueWall', minX: 7.3, maxX: 12.3, minY: 0, maxY: 2.4, minZ: -12.5, maxZ: -11.5 },
    ];
    for (let i = 0; i < TEMPLE_LANTERN_POS.length; i++) {
      const [lx, lz] = TEMPLE_LANTERN_POS[i];
      out.push({ name: `lantern_${i}`, minX: lx - 0.55, maxX: lx + 0.55, minY: 0, maxY: 2.5, minZ: lz - 0.55, maxZ: lz + 0.55 });
    }
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (!s.on) continue;
      // 仅收集庭院内和场边的真实静物（石碑、铜鼎、石灯等），排除大殿北墙基内 (z < -12.4) 与远外围墙体
      if (Math.abs(s.x) > 14.5 || s.z < -12.4 || s.z > 13.5) continue;
      const hx = s.shape === 'circle' ? (s.r ?? 0.6) : (s.hx ?? 0.6);
      const hz = s.shape === 'circle' ? (s.r ?? 0.6) : (s.hz ?? 0.6);
      if (hx > 3.5 || hz > 3.5) continue;
      out.push({
        name: `solid_${i}_${s.kind}`,
        minX: s.x - hx - 0.06,
        maxX: s.x + hx + 0.06,
        minY: s.baseY ?? 0,
        maxY: Math.max(1.5, s.maxY ?? 2.2),
        minZ: s.z - hz - 0.06,
        maxZ: s.z + hz + 0.06,
      });
    }
    this.staticColliders = out;
  }

  getStaticColliders(): readonly StaticPropCollider[] {
    return this.staticColliders;
  }

  getPenetrationStats(): DebrisPenetrationStats {
    return { ...this.penStats };
  }

  reset() {
    this.maxStationaryFloatObserved = 0;
    this.lastSimT = 0;
    this.penStats = {
      maxPenetrationCm: 0,
      maxHeroPenCm: 0,
      maxBossPenCm: 0,
      maxPropPenCm: 0,
      maxGroundPenCm: 0,
      maxDebrisPairPenCm: 0,
      worstDetail: 'none',
    };
    for (const seg of this.segments) seg.fxFired = false;
    for (const m of this.crackMeshes) m.visible = false;
    this.crackShoulderBatch.reset();
    this.crackShoulderBatch.commit();
    for (const p of this.rigidPieces) {
      p.activated = false;
      p.settled = false;
      p.bounces = 0;
      p.landFxDone = false;
      p.age = 0;
      p.pos.set(p.x0, p.y0, p.z0);
      p.vel.set(p.vx0, p.vy0, p.vz0);
      p.rot.set(p.rot0[0], p.rot0[1], p.rot0[2]);
      p.rotVel.set(p.rotVel0[0], p.rotVel0[1], p.rotVel0[2]);
      p.mesh.visible = false;
    }
    this.group.visible = false;
  }

  /** 发射前避人轨线预判：若预计落点靠近刘白或石雷 1.05m 内，自动将水平初速度偏离角色！ */
  private steerAwayFromActors(p: RigidDebrisSpec, heroPos: THREE.Vector3, bossPos: THREE.Vector3 | null) {
    const actors = bossPos ? [heroPos, bossPos] : [heroPos];
    const tFlight = Math.max(0.25, (p.vy0 + Math.sqrt(Math.max(0.1, p.vy0 * p.vy0 + 2 * p.g * Math.max(0.1, p.y0)))) / p.g);
    for (const ac of actors) {
      for (const frac of [0.35, 0.65, 1.0]) {
        const tf = tFlight * frac;
        const px = p.pos.x + p.vel.x * tf;
        const pz = p.pos.z + p.vel.z * tf;
        const dx = px - ac.x;
        const dz = pz - ac.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.15) {
          const nx = d > 1e-3 ? dx / d : (p.x0 < 0 ? -1 : 1);
          const nz = d > 1e-3 ? dz / d : -1;
          p.vel.x += nx * 2.8;
          p.vel.z += nz * 2.8;
        }
      }
    }
  }

  /** 单次刚体碰撞解析：地面、所有静物、角色 0.60m 圆柱、已落地碎块。 */
  private resolvePieceCollisions(
    p: RigidDebrisSpec,
    idx: number,
    heroPos: THREE.Vector3,
    bossPos: THREE.Vector3 | null,
    allowFx: boolean,
  ) {
    let [wx, wy, wz] = computeWorldHalfExtents(p.hx, p.hy, p.hz, p.rot);

    // 1) 地面碰撞（非裂缝坠落块绝不穿地；碰地弹跳扬尘并最终平放落定）
    if (!p.fissureBound && p.pos.y - wy < 0) {
      p.pos.y = wy;
      if (allowFx && !p.landFxDone) {
        p.landFxDone = true;
        const cols = p.kind === 'colDrum' ? [HC.redD, HC.char, HC.stone] : [HC.tile, HC.woodD, HC.char];
        fxChips(V3(p.pos.x, 0.20, p.pos.z), cols, 5, { speed: 3.4, up: 2.2, size: 0.09 });
        fxSmoke(V3(p.pos.x, 0.22, p.pos.z), 0x766c5e, 3, { r: 0.72, spd: 1.5, up: 0.8, s: 0.46, life: 0.68 });
      }
      if (Math.abs(p.vel.y) > 1.35 && p.bounces < 2) {
        p.vel.y = -p.vel.y * 0.22;
        p.vel.x *= 0.52;
        p.vel.z *= 0.52;
        p.rotVel.multiplyScalar(0.42);
        p.bounces++;
      } else {
        // 落定成平放残局（柱段横倒在地上，屋瓦/木梁平贴地面）
        if (p.kind === 'colDrum') {
          p.rot.set(Math.PI * 0.5, p.rot.y, 0);
        } else {
          p.rot.set(0, p.rot.y, 0);
        }
        [wx, wy, wz] = computeWorldHalfExtents(p.hx, p.hy, p.hz, p.rot);
        p.pos.y = wy;
        p.vel.set(0, 0, 0);
        p.rotVel.set(0, 0, 0);
        p.settled = true;
      }
    }

    // 2) 静物包围盒碰撞（石灯、石碑、铜鼎、钟亭、双汉阙、韩越墙）
    for (let s = 0; s < this.staticColliders.length; s++) {
      const sc = this.staticColliders[s];
      const ox = Math.min(p.pos.x + wx, sc.maxX) - Math.max(p.pos.x - wx, sc.minX);
      if (ox <= 0) continue;
      const oy = Math.min(p.pos.y + wy, sc.maxY) - Math.max(p.pos.y - wy, sc.minY);
      if (oy <= 0) continue;
      const oz = Math.min(p.pos.z + wz, sc.maxZ) - Math.max(p.pos.z - wz, sc.minZ);
      if (oz <= 0) continue;
      const cx = (sc.minX + sc.maxX) * 0.5;
      const cz = (sc.minZ + sc.maxZ) * 0.5;
      if (ox <= oz && ox <= oy + 0.25) {
        const dir = p.pos.x >= cx ? 1 : -1;
        p.pos.x += dir * (ox + 0.02);
        if (p.vel.x * dir < 0) p.vel.x = -p.vel.x * 0.38;
      } else if (oz <= oy + 0.25) {
        const dir = p.pos.z >= cz ? 1 : -1;
        p.pos.z += dir * (oz + 0.02);
        if (p.vel.z * dir < 0) p.vel.z = -p.vel.z * 0.38;
      } else {
        p.pos.y += oy + 0.02;
        if (p.vel.y < 0) p.vel.y = -p.vel.y * 0.28;
      }
    }

    // 3) 角色 0.60m 圆柱硬避让（按 0.66m 推离，保证对 0.60m 圆柱的穿插深度严格 = 0.0 cm！）
    const actors: ReadonlyArray<[THREE.Vector3, number]> = bossPos
      ? [[heroPos, 2.05], [bossPos, 2.45]]
      : [[heroPos, 2.05]];
    const clearR = 0.66;
    for (const [ac, ch] of actors) {
      if (p.pos.y + wy <= ac.y || p.pos.y - wy >= ac.y + ch) continue;
      const nearX = Math.max(p.pos.x - wx, Math.min(ac.x, p.pos.x + wx));
      const nearZ = Math.max(p.pos.z - wz, Math.min(ac.z, p.pos.z + wz));
      const dx = nearX - ac.x;
      const dz = nearZ - ac.z;
      const d = Math.hypot(dx, dz);
      if (d < clearR) {
        let nx: number, nz: number;
        if (d > 1e-4) {
          nx = dx / d;
          nz = dz / d;
        } else {
          const cdx = p.pos.x - ac.x;
          const cdz = p.pos.z - ac.z;
          const cl = Math.hypot(cdx, cdz) || 1;
          nx = cdx / cl;
          nz = cdz / cl;
        }
        const push = (clearR - d) + 0.04;
        p.pos.x += nx * push;
        p.pos.z += nz * push;
        const vn = p.vel.x * nx + p.vel.z * nz;
        if (vn < 1.5) {
          p.vel.x += nx * (1.8 - vn);
          p.vel.z += nz * (1.8 - vn);
        }
      }
    }

    // 4) 与其它非裂缝碎块互碰（碰已落地碎块则叠放其上或弹开，绝不互相插在一起！）
    if (!p.fissureBound) {
      for (let j = 0; j < this.rigidPieces.length; j++) {
        if (j === idx) continue;
        const q = this.rigidPieces[j];
        if (!q.activated || q.fissureBound || !q.mesh.visible) continue;
        const [qwx, qwy, qwz] = computeWorldHalfExtents(q.hx, q.hy, q.hz, q.rot);
        const ox = Math.min(p.pos.x + wx, q.pos.x + qwx) - Math.max(p.pos.x - wx, q.pos.x - qwx);
        if (ox <= 0) continue;
        const oy = Math.min(p.pos.y + wy, q.pos.y + qwy) - Math.max(p.pos.y - wy, q.pos.y - qwy);
        if (oy <= 0) continue;
        const oz = Math.min(p.pos.z + wz, q.pos.z + qwz) - Math.max(p.pos.z - wz, q.pos.z - qwz);
        if (oz <= 0) continue;

        // 若从上方落到已停稳碎块顶面则停于顶面，否则水平推开
        if (q.settled && p.pos.y > q.pos.y + qwy * 0.5 && oy <= Math.min(ox, oz) + 0.12) {
          p.pos.y = q.pos.y + qwy + wy + 0.005;
          if (Math.abs(p.vel.y) > 1.2 && p.bounces < 2) {
            p.vel.y = -p.vel.y * 0.2;
            p.bounces++;
          } else {
            if (p.kind === 'colDrum') p.rot.set(Math.PI * 0.5, p.rot.y, 0);
            else p.rot.set(0, p.rot.y, 0);
            [wx, wy, wz] = computeWorldHalfExtents(p.hx, p.hy, p.hz, p.rot);
            p.pos.y = q.pos.y + qwy + wy + 0.005;
            p.vel.set(0, 0, 0);
            p.rotVel.set(0, 0, 0);
            p.settled = true;
          }
        } else if (ox <= oz) {
          const dir = p.pos.x >= q.pos.x ? 1 : -1;
          const share = q.settled ? 1.0 : 0.55;
          p.pos.x += dir * (ox * share + 0.015);
          if (!q.settled) q.pos.x -= dir * (ox * (1 - share) + 0.015);
          if (p.vel.x * dir < 0) p.vel.x = -p.vel.x * 0.3;
        } else {
          const dir = p.pos.z >= q.pos.z ? 1 : -1;
          const share = q.settled ? 1.0 : 0.55;
          p.pos.z += dir * (oz * share + 0.015);
          if (!q.settled) q.pos.z -= dir * (oz * (1 - share) + 0.015);
          if (p.vel.z * dir < 0) p.vel.z = -p.vel.z * 0.3;
        }
      }
    }

    // 5) 夹挤逃逸收口：若步骤 3/4 将碎块挤回静物包围盒内（例如角色紧贴韩越墙或石灯），沿静物外法线推出并切向滑离角色！
    for (let s = 0; s < this.staticColliders.length; s++) {
      const sc = this.staticColliders[s];
      const ox = Math.min(p.pos.x + wx, sc.maxX) - Math.max(p.pos.x - wx, sc.minX);
      if (ox <= 0.001) continue;
      const oy = Math.min(p.pos.y + wy, sc.maxY) - Math.max(p.pos.y - wy, sc.minY);
      if (oy <= 0.001) continue;
      const oz = Math.min(p.pos.z + wz, sc.maxZ) - Math.max(p.pos.z - wz, sc.minZ);
      if (oz <= 0.001) continue;
      const cx = (sc.minX + sc.maxX) * 0.5;
      const cz = (sc.minZ + sc.maxZ) * 0.5;
      if (oz <= ox) {
        const dirZ = p.pos.z >= cz ? 1 : -1;
        p.pos.z += dirZ * (oz + 0.025);
        // 若沿 Z 推出后仍靠近某角色，改沿 Z 外侧再移开并切向远离角色
        for (const [ac] of actors) {
          if (Math.hypot(p.pos.x - ac.x, p.pos.z - ac.z) < 0.72 + Math.max(wx, wz)) {
            p.pos.z += dirZ * 0.35;
          }
        }
      } else {
        const dirX = p.pos.x >= cx ? 1 : -1;
        p.pos.x += dirX * (ox + 0.025);
        for (const [ac] of actors) {
          if (Math.hypot(p.pos.x - ac.x, p.pos.z - ac.z) < 0.72 + Math.max(wx, wz)) {
            const slideZ = p.pos.z >= ac.z ? 1 : -1;
            p.pos.z += slideZ * 0.45;
          }
        }
      }
    }

    // 6) 终极角色/静物双清零保障：若多物体夹挤导致仍与角色或静物重叠，按 8 个方位寻找最近的无碰撞落位
    const overlapsAny = (tx: number, tz: number): boolean => {
      for (const [ac, ch] of actors) {
        if (boxCylinderPenetration(tx - wx, tx + wx, p.pos.y - wy, p.pos.y + wy, tz - wz, tz + wz, ac.x, ac.y, ac.z, 0.64, ch) > 0.002) {
          return true;
        }
      }
      for (let s = 0; s < this.staticColliders.length; s++) {
        const sc = this.staticColliders[s];
        if (boxBoxPenetration(tx - wx, tx + wx, p.pos.y - wy, p.pos.y + wy, tz - wz, tz + wz, sc.minX, sc.maxX, sc.minY, sc.maxY, sc.minZ, sc.maxZ) > 0.002) {
          return true;
        }
      }
      if (!p.fissureBound) {
        for (let j = 0; j < this.rigidPieces.length; j++) {
          if (j === idx) continue;
          const q = this.rigidPieces[j];
          if (!q.activated || q.fissureBound || !q.mesh.visible) continue;
          const [qwx, qwy, qwz] = computeWorldHalfExtents(q.hx, q.hy, q.hz, q.rot);
          if (boxBoxPenetration(tx - wx, tx + wx, p.pos.y - wy, p.pos.y + wy, tz - wz, tz + wz, q.pos.x - qwx, q.pos.x + qwx, q.pos.y - qwy, q.pos.y + qwy, q.pos.z - qwz, q.pos.z + qwz) > 0.015) {
            return true;
          }
        }
      }
      return false;
    };
    if (overlapsAny(p.pos.x, p.pos.z)) {
      const dirs: ReadonlyArray<readonly [number, number]> = [
        [0, 1], [1, 0], [-1, 0], [0, -1],
        [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707],
      ];
      let found = false;
      for (const dist of [0.35, 0.70, 1.15, 1.65, 2.20]) {
        for (const [dx, dz] of dirs) {
          const cx = p.pos.x + dx * dist;
          const cz = p.pos.z + dz * dist;
          if (!overlapsAny(cx, cz)) {
            p.pos.x = cx;
            p.pos.z = cz;
            found = true;
            break;
          }
        }
        if (found) break;
      }
    }
  }

  /** 若转阶段被跳过，快速用确定性子步把所有残局碎块模拟到停稳态（确保跳过与正常流程残局一致）。 */
  settleAllToRuins(heroPos: THREE.Vector3, bossPos: THREE.Vector3 | null) {
    if (this.lastSimT < 4.5) {
      let simT = Math.max(0.5, this.lastSimT);
      while (simT < 4.6) {
        simT += 0.033;
        this.stepPieces(simT, 0.033, 0, heroPos, bossPos, false);
      }
      this.lastSimT = simT;
    }
    // 隐藏所有裂缝坠落临时块，只保留停稳在地面的屋瓦、断梁与柱段残局
    this.crackGroup.visible = false;
    for (const p of this.rigidPieces) {
      if (p.fissureBound) p.mesh.visible = false;
      else if (p.activated) p.mesh.visible = true;
    }
    this.group.visible = true;
  }

  private stepPieces(
    t: number,
    dt: number,
    riseDist: number,
    heroPos: THREE.Vector3,
    bossPos: THREE.Vector3 | null,
    allowFx: boolean,
  ) {
    let stationaryCount = 0;
    const subSteps = dt > 0.025 ? 2 : 1;
    const sdt = dt / subSteps;

    for (let step = 0; step < subSteps; step++) {
      for (let i = 0; i < this.rigidPieces.length; i++) {
        const p = this.rigidPieces[i];
        if (t < p.releaseT) {
          p.mesh.visible = false;
          continue;
        }
        if (!p.activated) {
          p.activated = true;
          p.settled = false;
          p.bounces = 0;
          p.age = 0;
          p.pos.set(p.x0, p.y0, p.z0);
          p.vel.set(p.vx0, p.vy0, p.vz0);
          p.rot.set(p.rot0[0], p.rot0[1], p.rot0[2]);
          p.rotVel.set(p.rotVel0[0], p.rotVel0[1], p.rotVel0[2]);
          this.steerAwayFromActors(p, heroPos, bossPos);
        }

        if (p.fissureBound && (riseDist > 8.0 || p.pos.y <= -2.4)) {
          p.mesh.visible = false;
          continue;
        }

        p.mesh.visible = true;
        if (!p.settled) {
          p.age += sdt;
          if (p.age <= p.slideDur) {
            // 瓦片成片先顺坡滑落
            p.pos.x += p.slideVx * sdt;
            p.pos.y += p.slideVy * sdt;
            p.pos.z += p.slideVz * sdt;
            p.rot.x += p.rotVel.x * 0.25 * sdt;
          } else {
            p.vel.y -= p.g * sdt;
            p.pos.addScaledVector(p.vel, sdt);
            p.rot.x += p.rotVel.x * sdt;
            p.rot.y += p.rotVel.y * sdt;
            p.rot.z += p.rotVel.z * sdt;
          }
          // 仅在地面仍贴近院子高度（riseDist < 0.8m）时对地面角色与静物解析碰撞
          const charHero = riseDist < 0.8 ? heroPos : V3(999, 999, 999);
          const charBoss = riseDist < 0.8 ? bossPos : null;
          this.resolvePieceCollisions(p, i, charHero, charBoss, allowFx);
          if (!p.settled && !p.fissureBound && Math.abs(p.vel.y) < 0.35 && p.pos.y > 0.6) {
            stationaryCount++;
          }
        } else if (riseDist < 0.8) {
          // 已停稳碎块若被移动中的角色走近 0.64m 内，轻踢滑开绝不穿人！
          const [wx, wy, wz] = computeWorldHalfExtents(p.hx, p.hy, p.hz, p.rot);
          const actors: ReadonlyArray<[THREE.Vector3, number]> = bossPos
            ? [[heroPos, 2.05], [bossPos, 2.45]]
            : [[heroPos, 2.05]];
          for (const [ac, ch] of actors) {
            if (p.pos.y + wy <= ac.y || p.pos.y - wy >= ac.y + ch) continue;
            const nearX = Math.max(p.pos.x - wx, Math.min(ac.x, p.pos.x + wx));
            const nearZ = Math.max(p.pos.z - wz, Math.min(ac.z, p.pos.z + wz));
            const dx = nearX - ac.x;
            const dz = nearZ - ac.z;
            const d = Math.hypot(dx, dz);
            if (d < 0.65) {
              const nx = d > 1e-4 ? dx / d : (p.pos.x >= ac.x ? 1 : -1);
              const nz = d > 1e-4 ? dz / d : -1;
              p.pos.x += nx * (0.68 - d);
              p.pos.z += nz * (0.68 - d);
              p.vel.set(nx * 2.0, 0, nz * 2.0);
              p.settled = false;
              this.resolvePieceCollisions(p, i, heroPos, bossPos, false);
            }
          }
        }
        if (!p.fissureBound) {
          const [, wyFinal] = computeWorldHalfExtents(p.hx, p.hy, p.hz, p.rot);
          if (p.pos.y < wyFinal) p.pos.y = wyFinal;
        }
        p.mesh.position.copy(p.pos);
        p.mesh.rotation.copy(p.rot);
      }
      // 多轮碎块互碰与静物/角色/地面收口（确保多块同时落地或靠墙夹挤时 0 残留互穿，debrisMaxPenetrationCm <= 2cm！）
      if (riseDist < 0.8) {
        for (let pass = 0; pass < 4; pass++) {
          for (let i = 0; i < this.rigidPieces.length; i++) {
            const p = this.rigidPieces[i];
            if (!p.activated || !p.mesh.visible) continue;
            this.resolvePieceCollisions(p, i, heroPos, bossPos, false);
            if (!p.fissureBound) {
              const [, wyF] = computeWorldHalfExtents(p.hx, p.hy, p.hz, p.rot);
              if (p.pos.y < wyF) p.pos.y = wyF;
            }
            p.mesh.position.copy(p.pos);
            p.mesh.rotation.copy(p.rot);
          }
        }
      }
    }

    if (stationaryCount > this.maxStationaryFloatObserved) {
      this.maxStationaryFloatObserved = stationaryCount;
    }
  }

  /** 28k 每帧穿模审计：计算全部碎块（含外部传入的大殿/回廊分段与岩柱落石）与人圆柱、静物、地面、碎块对的最大穿插深度（cm）。 */
  auditPenetrations(
    heroPos: THREE.Vector3,
    bossPos: THREE.Vector3 | null,
    riseDist: number,
    extraBoxes: readonly DebrisAuditBox[] = [],
  ) {
    // 院子升起后，地面残骸在 y = -riseDist 处，角色在 y = 0 处（只和同层物体比）
    const groundY = -riseDist;
    const boxes: DebrisAuditBox[] = [];

    for (const p of this.rigidPieces) {
      if (!p.activated || !p.mesh.visible) continue;
      const [wx, wy, wz] = computeWorldHalfExtents(p.hx, p.hy, p.hz, p.rot);
      boxes.push({
        name: p.name,
        minX: p.pos.x - wx, maxX: p.pos.x + wx,
        minY: p.pos.y + groundY - wy, maxY: p.pos.y + groundY + wy,
        minZ: p.pos.z - wz, maxZ: p.pos.z + wz,
        checkGround: !p.fissureBound,
        checkDebrisPair: !p.fissureBound,
      });
    }
    for (const eb of extraBoxes) boxes.push(eb);

    const record = (cm: number, cat: 'hero' | 'boss' | 'prop' | 'ground' | 'pair', detail: string) => {
      const v = +cm.toFixed(2);
      if (cat === 'hero' && v > this.penStats.maxHeroPenCm) this.penStats.maxHeroPenCm = v;
      if (cat === 'boss' && v > this.penStats.maxBossPenCm) this.penStats.maxBossPenCm = v;
      if (cat === 'prop' && v > this.penStats.maxPropPenCm) this.penStats.maxPropPenCm = v;
      if (cat === 'ground' && v > this.penStats.maxGroundPenCm) this.penStats.maxGroundPenCm = v;
      if (cat === 'pair' && v > this.penStats.maxDebrisPairPenCm) this.penStats.maxDebrisPairPenCm = v;
      if (v > this.penStats.maxPenetrationCm) {
        this.penStats.maxPenetrationCm = v;
        this.penStats.worstDetail = `${cat}:${detail}=${v}cm`;
      }
    };

    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      // 1) 地面穿透检查
      if (a.checkGround && a.minY < groundY - 0.005) {
        record((groundY - a.minY) * 100, 'ground', a.name);
      }
      // 2) 刘白 0.60m 圆柱检查
      const ph = boxCylinderPenetration(a.minX, a.maxX, a.minY, a.maxY, a.minZ, a.maxZ, heroPos.x, heroPos.y, heroPos.z, 0.60, 2.0);
      if (ph > 0.001) record(ph * 100, 'hero', a.name);
      // 3) 石雷 0.60m 圆柱检查
      if (bossPos) {
        const pb = boxCylinderPenetration(a.minX, a.maxX, a.minY, a.maxY, a.minZ, a.maxZ, bossPos.x, bossPos.y, bossPos.z, 0.60, 2.4);
        if (pb > 0.001) record(pb * 100, 'boss', a.name);
      }
      // 4) 静物（石灯、石碑、铜鼎、钟亭、汉阙、韩越墙）包围盒检查（仅地面未远沉前）
      if (riseDist < 0.8) {
        for (let s = 0; s < this.staticColliders.length; s++) {
          const sc = this.staticColliders[s];
          const pp = boxBoxPenetration(
            a.minX, a.maxX, a.minY, a.maxY, a.minZ, a.maxZ,
            sc.minX, sc.maxX, sc.minY + groundY, sc.maxY + groundY, sc.minZ, sc.maxZ,
          );
          if (pp > 0.001) record(pp * 100, 'prop', `${a.name}<->${sc.name}`);
        }
      }
      // 5) 碎块-碎块互穿检查
      if (a.checkDebrisPair) {
        for (let j = i + 1; j < boxes.length; j++) {
          const b = boxes[j];
          if (!b.checkDebrisPair) continue;
          const pp = boxBoxPenetration(
            a.minX, a.maxX, a.minY, a.maxY, a.minZ, a.maxZ,
            b.minX, b.maxX, b.minY, b.maxY, b.minZ, b.maxZ,
          );
          if (pp > 0.001) record(pp * 100, 'pair', `${a.name}<->${b.name}`);
        }
      }
    }
  }

  update(
    t: number,
    crackProgress: number,
    riseDist: number,
    allowFx: boolean,
    hideGroundLayers: boolean,
    heroPos: THREE.Vector3 = V3(99, 0, 99),
    bossPos: THREE.Vector3 | null = null,
    extraAuditBoxes: readonly DebrisAuditBox[] = [],
  ) {
    if (hideGroundLayers || t <= 0.01) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    // 若发生时间回跳（如 freezeAt 调试），从头确定性推演到 t
    if (t < this.lastSimT - 0.02) {
      const savedStats = this.penStats;
      this.reset();
      this.penStats = savedStats;
      this.group.visible = true;
    }
    let dtStep = Math.max(0, t - this.lastSimT);
    if (dtStep > 0.12) {
      // 大跨步快进（如 freezeAt 跳到某秒）：分 0.033s 子步积分保证碰撞确定性
      let cur = this.lastSimT;
      while (cur < t) {
        const d = Math.min(0.033, t - cur);
        cur += d;
        this.stepPieces(cur, d, riseDist, heroPos, bossPos, false);
      }
    } else if (dtStep > 0.0005) {
      this.stepPieces(t, dtStep, riseDist, heroPos, bossPos, allowFx);
    }
    this.lastSimT = t;

    // Beat ② 跑圈黑地裂（3.85s 院子离地瞬间交由真实深坑 pillarCrater 与方案 A 实切台面碎块无缝接管，绝无高凸棕条残留！）
    const showCrack = crackProgress > 0.001 && t < 3.85;
    this.crackGroup.visible = showCrack;
    this.crackShoulderBatch.reset();
    if (showCrack) {
      for (let i = 0; i < this.segments.length; i++) {
        const seg = this.segments[i];
        const m = this.crackMeshes[i];
        const local = clamp01((crackProgress - seg.uAt) / 0.16);
        if (local <= 0.001) {
          m.visible = false;
          continue;
        }
        const width = seg.internal
          ? (0.14 + 0.24 * Math.pow(local, 0.85))
          : (0.24 + 1.42 * Math.pow(local, 0.72));
        m.visible = true;
        m.position.set(seg.cx, seg.internal ? 0.025 : 0.04, seg.cz);
        m.scale.set(
          seg.dir === 'x' ? seg.lenX : width,
          seg.internal ? 0.45 : 0.85,
          seg.dir === 'z' ? seg.lenZ : width,
        );
        if (!seg.internal) {
          const shOff = width * 0.5 + 0.22;
          const sx = seg.cx + seg.outX * shOff;
          const sz = seg.cz + seg.outZ * shOff;
          const hx = seg.dir === 'x' ? seg.lenX * 0.38 : 0.24;
          const hz = seg.dir === 'z' ? seg.lenZ * 0.38 : 0.24;
          const shH = 0.05 + 0.13 * local;
          // 严格避开石灯座与方案 A 碎石块脚下区域（零穿石灯、零压脚面、零大十字块！）
          const hitsLantern = TEMPLE_LANTERN_POS.some(([lx, lz]) =>
            Math.abs(sx - lx) < hx + 0.55 && Math.abs(sz - lz) < hz + 0.55,
          );
          const hitsFractureZone = Math.abs(sx) >= 6.8 && Math.abs(sx) <= 13.4 && sz >= 1.0 && sz <= 5.2;
          if (!hitsLantern && !hitsFractureZone) {
            this.crackShoulderBatch.pushBounds(sx - hx, -0.04, sz - hz, sx + hx, shH, sz + hz, 0x2a2119, 0x3a2e23, 0x191410);
          }
        }

        if (allowFx && !seg.fxFired && local >= 0.12) {
          seg.fxFired = true;
          if ((i & 1) === 0 || seg.internal) {
            fxChips(V3(seg.cx, 0.18, seg.cz), [0x4c3a2b, 0x3b2d21, HC.slab, HC.stoneD], seg.internal ? 4 : 6, { speed: 4.0, up: 4.2, size: 0.10 });
            fxSmoke(V3(seg.cx, 0.20, seg.cz), 0x625648, 2, { r: 0.7, spd: 1.4, up: 1.6, s: 0.48, life: 0.68 });
          }
        }
      }
    } else {
      for (const m of this.crackMeshes) m.visible = false;
    }
    this.crackShoulderBatch.commit();

    // 每帧执行穿模深度审计
    this.auditPenetrations(heroPos, bossPos, riseDist, extraAuditBoxes);
  }

  dispose() {
    releaseActorBatch(this.group);
    this.crackShoulderBatch.dispose();
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    this.sharedGeos = [];
    this.sharedMats = [];
    this.group.parent?.remove(this.group);
  }
}
