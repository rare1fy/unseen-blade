// 28i · 破庙转阶段专属物理破坏特效（WebGL1 / ES2015 兼容，进屋预编译零卡顿）：
//   1) Beat ① 雷劈殿：大殿劈裂时从屋脊与双坡滑落并重力加速砸落的瓦片与焦木梁块；
//   2) Beat ② 地裂：严格沿 P2 岩柱顶面边界（P2_TEMPLE_CLIFF_LAYOUT.dryRects）跑一圈的发黑变宽地裂缝、
//      沿裂口向上喷射的泥土块、从接缝断开往裂缝里翻转坠落的方砖，以及随回廊歪倒跌进裂缝的散落椽瓦；
//   所有活动块均严格服从重力加速度（vy < 0 加速下坠），绝不悬停、绝不在半空凭空消失（仅落入黑裂缝口或出画底后隐藏）。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxelBoxBatch } from './elementFx';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { fxChips, fxSmoke } from '../fx/fx';

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

interface CrackSegment {
  cx: number;
  cz: number;
  lenX: number;
  lenZ: number;
  dir: 'x' | 'z';
  /** Normalized arrival progress along the perimeter run [0..1] */
  uAt: number;
  /** Outward normal pointing away from the courtyard */
  outX: number;
  outZ: number;
  fxFired: boolean;
}

interface FlippingSlab {
  mesh: THREE.Mesh;
  x0: number;
  z0: number;
  /** Direction pointing into the black fissure (inward/across seam) */
  inX: number;
  inZ: number;
  uAt: number;
  rotAxis: 'x' | 'z';
  rotSign: number;
  vx: number;
  vz: number;
  vy0: number;
  g: number;
  lastY: number;
  lastVy: number;
}

interface DirtPlumeChunk {
  mesh: THREE.Mesh;
  x0: number;
  z0: number;
  vx: number;
  vy0: number;
  vz: number;
  g: number;
  uAt: number;
  rotVel: [number, number, number];
  lastY: number;
  lastVy: number;
}

interface HallSlideChunk {
  mesh: THREE.Mesh;
  x0: number;
  y0: number;
  z0: number;
  vx: number;
  vy0: number;
  vz: number;
  g: number;
  releaseT: number;
  floorY: number;
  rotVel: [number, number, number];
  landFxDone: boolean;
  lastY: number;
  lastVy: number;
}

interface CloisterPitChunk {
  mesh: THREE.Mesh;
  x0: number;
  y0: number;
  z0: number;
  vx: number;
  vy0: number;
  vz: number;
  g: number;
  releaseT: number;
  rotVel: [number, number, number];
  lastY: number;
  lastVy: number;
}

/** 严格贴合 P2_TEMPLE_CLIFF_LAYOUT.dryRects（岩柱顶面边界）的西半圈折点，从正北 (0,-13.2) 跑至正南 (0,14.2)。 */
const WEST_PERIMETER_PTS: ReadonlyArray<readonly [number, number]> = [
  [  0.0, -13.2],
  [ -6.8, -13.2],
  [ -6.8, -10.5],
  [-10.5, -10.5],
  [-10.5,  -7.5],
  [-12.6,  -7.5],
  [-12.6,   1.5],
  [-10.5,   1.5],
  [-10.5,   4.2],
  [ -4.2,   4.2],
  [ -4.2,  14.2],
  [  0.0,  14.2],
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
        // Approximate outward normal pointing away from courtyard interior (0, -2.5)
        let outX = 0, outZ = 0;
        if (isX) outZ = mz < -2.5 ? -1 : 1;
        else outX = mx < 0 ? -1 : 1;
        out.push({
          cx: mx,
          cz: mz,
          lenX: isX ? segLen + 0.38 : 0.0,
          lenZ: isX ? 0.0 : segLen + 0.38,
          dir: isX ? 'x' : 'z',
          uAt: clamp01(uAt),
          outX,
          outZ,
          fxFired: false,
        });
      }
      accLen += len;
    }
  };
  addBranch(-1);
  addBranch(1);
  return out;
}

export class TempleShiftCollapseFx {
  readonly group = new THREE.Group();
  private crackGroup = new THREE.Group();
  private crackMeshes: THREE.Mesh[] = [];
  private crackShoulderBatch: VoxelBoxBatch;
  private segments: CrackSegment[] = [];
  private flippingSlabs: FlippingSlab[] = [];
  private dirtChunks: DirtPlumeChunk[] = [];
  private hallSlideChunks: HallSlideChunk[] = [];
  private cloisterPitChunks: CloisterPitChunk[] = [];
  private sharedGeos: THREE.BufferGeometry[] = [];
  private sharedMats: THREE.Material[] = [];

  maxStationaryFloatObserved = 0;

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
      m.frustumCulled = false;
      m.userData.noBatch = true;
      this.crackGroup.add(m);
      this.crackMeshes.push(m);
    }

    // 裂缝外侧翻起的深褐夯土肩（动态随裂口跑圈显现，合批 1 draw call）
    this.crackShoulderBatch = new VoxelBoxBatch(this.segments.length * 2 + 8, {
      name: 'templeCrackShoulders',
      emissive: false,
      shade: true,
      toneMapped: true,
    });
    this.crackGroup.add(this.crackShoulderBatch.mesh);

    // 2) 接缝上断开并往里翻进裂缝的方砖块（赭灰院砖配色，真实重力旋转跌落进黑缝后消失）
    const slabGeo = new THREE.BoxGeometry(0.96, 0.22, 0.96);
    const slabMatA = new THREE.MeshLambertMaterial({ color: 0x847a68 });
    const slabMatB = new THREE.MeshLambertMaterial({ color: 0x706758 });
    this.sharedGeos.push(slabGeo);
    this.sharedMats.push(slabMatA, slabMatB);

    let rs = 28901;
    const rng = () => {
      rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0;
      return rs / 4294967296;
    };

    for (let i = 0; i < this.segments.length; i += 2) {
      const seg = this.segments[i];
      const mat = (i & 2) ? slabMatA : slabMatB;
      const m = new THREE.Mesh(slabGeo, mat);
      m.visible = false;
      m.frustumCulled = false;
      m.userData.noBatch = true;
      this.group.add(m);
      const offOut = 0.65;
      const x0 = seg.cx + seg.outX * offOut;
      const z0 = seg.cz + seg.outZ * offOut;
      const inX = -seg.outX;
      const inZ = -seg.outZ;
      this.flippingSlabs.push({
        mesh: m,
        x0,
        z0,
        inX,
        inZ,
        uAt: seg.uAt,
        rotAxis: seg.dir === 'x' ? 'x' : 'z',
        rotSign: seg.dir === 'x' ? (seg.outZ > 0 ? -1 : 1) : (seg.outX > 0 ? 1 : -1),
        vx: inX * (1.2 + rng() * 0.9) + (rng() - 0.5) * 0.6,
        vz: inZ * (1.2 + rng() * 0.9) + (rng() - 0.5) * 0.6,
        vy0: 1.8 + rng() * 1.6,
        g: 22.0 + rng() * 4.0,
        lastY: 0,
        lastVy: 0,
      });
    }

    // 3) 从黑裂缝往上喷出的泥土/碎石团（弹道上冲再受重力回落进黑裂缝，绝不悬停）
    const dirtGeo = new THREE.BoxGeometry(0.42, 0.34, 0.42);
    const dirtMatA = new THREE.MeshLambertMaterial({ color: 0x4c3a2b });
    const dirtMatB = new THREE.MeshLambertMaterial({ color: 0x3b2d21 });
    this.sharedGeos.push(dirtGeo);
    this.sharedMats.push(dirtMatA, dirtMatB);

    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      const m = new THREE.Mesh(dirtGeo, (i & 1) ? dirtMatA : dirtMatB);
      m.visible = false;
      m.frustumCulled = false;
      m.userData.noBatch = true;
      const sc = 0.75 + rng() * 0.85;
      m.scale.set(sc, sc * 0.85, sc);
      this.group.add(m);
      this.dirtChunks.push({
        mesh: m,
        x0: seg.cx + (rng() - 0.5) * 0.6,
        z0: seg.cz + (rng() - 0.5) * 0.6,
        vx: seg.outX * (1.0 + rng() * 2.2) + (rng() - 0.5) * 1.4,
        vy0: 6.2 + rng() * 4.4,
        vz: seg.outZ * (1.0 + rng() * 2.2) + (rng() - 0.5) * 1.4,
        g: 22.5,
        uAt: seg.uAt,
        rotVel: [(rng() - 0.5) * 7.5, (rng() - 0.5) * 6.5, (rng() - 0.5) * 7.5],
        lastY: 0,
        lastVy: 0,
      });
    }

    // 4) Beat ① 大殿屋脊劈开后顺坡滑落、加速砸地的瓦片与断梁（16 块）
    const tileGeo = new THREE.BoxGeometry(0.76, 0.24, 0.88);
    const beamGeo = new THREE.BoxGeometry(1.75, 0.28, 0.30);
    const tileMat = new THREE.MeshLambertMaterial({ color: HC.tile });
    const beamMat = new THREE.MeshLambertMaterial({ color: HC.woodD });
    this.sharedGeos.push(tileGeo, beamGeo);
    this.sharedMats.push(tileMat, beamMat);

    for (let i = 0; i < 16; i++) {
      const isBeam = i % 4 === 0;
      const side = (i & 1) ? 1 : -1;
      const m = new THREE.Mesh(isBeam ? beamGeo : tileGeo, isBeam ? beamMat : tileMat);
      m.visible = false;
      m.frustumCulled = false;
      m.userData.noBatch = true;
      this.group.add(m);
      this.hallSlideChunks.push({
        mesh: m,
        x0: side * (0.6 + (i % 5) * 1.35),
        y0: 6.8 - (i % 3) * 0.75,
        z0: -13.4 + (rng() - 0.5) * 2.4,
        vx: side * (2.6 + rng() * 2.8),
        vy0: -0.6 - rng() * 1.4,
        vz: 1.4 + rng() * 2.2,
        g: 19.5 + rng() * 3.5,
        releaseT: 0.42 + (i / 16) * 1.12,
        floorY: 0.22,
        rotVel: [side * (1.8 + rng() * 2.2), (rng() - 0.5) * 2.5, -side * (2.2 + rng() * 2.6)],
        landFxDone: false,
        lastY: 6.8,
        lastVy: 0,
      });
    }

    // 5) Beat ② 回廊歪倒时跌进黑裂缝的散落屋瓦与断木椽（10 块，落入裂缝深处消失）
    for (let i = 0; i < 10; i++) {
      const side = (i & 1) ? 1 : -1;
      const isBeam = i % 3 === 0;
      const m = new THREE.Mesh(isBeam ? beamGeo : tileGeo, isBeam ? beamMat : tileMat);
      m.visible = false;
      m.frustumCulled = false;
      m.userData.noBatch = true;
      this.group.add(m);
      this.cloisterPitChunks.push({
        mesh: m,
        x0: side * (13.2 + (rng() - 0.5) * 0.8),
        y0: 2.8 + rng() * 0.9,
        z0: -8.6 + (i / 10) * 6.4,
        vx: -side * (1.4 + rng() * 1.2), // 往内歪倒掉进边缘黑裂缝
        vy0: -1.2 - rng() * 1.0,
        vz: (rng() - 0.5) * 1.1,
        g: 21.0,
        releaseT: 2.72 + (i / 10) * 0.72,
        rotVel: [(rng() - 0.5) * 3.5, (rng() - 0.5) * 2.5, -side * (2.6 + rng() * 2.0)],
        lastY: 2.8,
        lastVy: 0,
      });
    }
  }

  reset() {
    this.maxStationaryFloatObserved = 0;
    for (const seg of this.segments) seg.fxFired = false;
    for (const m of this.crackMeshes) m.visible = false;
    this.crackShoulderBatch.reset();
    this.crackShoulderBatch.commit();
    for (const s of this.flippingSlabs) s.mesh.visible = false;
    for (const d of this.dirtChunks) d.mesh.visible = false;
    for (const h of this.hallSlideChunks) { h.mesh.visible = false; h.landFxDone = false; }
    for (const c of this.cloisterPitChunks) c.mesh.visible = false;
    this.group.visible = false;
  }

  update(t: number, crackProgress: number, riseDist: number, allowFx: boolean, hideGroundLayers: boolean) {
    if (hideGroundLayers || t <= 0.01) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    let stationaryCount = 0;

    // 1) Beat ① 大殿瓦片与断梁顺坡滑落、加速砸地扬尘
    for (const hc of this.hallSlideChunks) {
      if (t < hc.releaseT || riseDist > 12.0) {
        hc.mesh.visible = false;
        continue;
      }
      const age = t - hc.releaseT;
      const y = hc.y0 + hc.vy0 * age - 0.5 * hc.g * age * age;
      const vy = hc.vy0 - hc.g * age;
      if (y <= hc.floorY) {
        // 落地后化碎尘隐藏（避免停在地上穿模），首次砸地喷尘土与瓦片
        hc.mesh.visible = false;
        if (allowFx && !hc.landFxDone) {
          hc.landFxDone = true;
          const lx = hc.x0 + hc.vx * age;
          const lz = hc.z0 + hc.vz * age;
          fxChips(V3(lx, 0.25, lz), [HC.tile, HC.tileD, HC.char], 5, { speed: 3.6, up: 2.2, size: 0.10 });
          fxSmoke(V3(lx, 0.28, lz), 0x766c5e, 3, { r: 0.85, spd: 1.5, up: 0.8, s: 0.52, life: 0.72 });
        }
        continue;
      }
      hc.mesh.visible = true;
      hc.lastY = y;
      hc.lastVy = vy;
      hc.mesh.position.set(hc.x0 + hc.vx * age, y, hc.z0 + hc.vz * age);
      hc.mesh.rotation.set(hc.rotVel[0] * age, hc.rotVel[1] * age, hc.rotVel[2] * age);
      if (Math.abs(vy) < 0.35) stationaryCount++;
    }

    // 2) Beat ② 跑圈黑地裂（3.75s 院子离地后由真实深坑 pillarCrater 接管，无缝衔接）
    const showCrack = crackProgress > 0.001 && riseDist < 0.12;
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
        const width = 0.26 + 1.82 * Math.pow(local, 0.72);
        m.visible = true;
        m.position.set(seg.cx, 0.05, seg.cz);
        m.scale.set(
          seg.dir === 'x' ? seg.lenX : width,
          1,
          seg.dir === 'z' ? seg.lenZ : width,
        );
        // 裂缝外沿翻起的深暗夯土肩
        const shOff = width * 0.5 + 0.28;
        const sx = seg.cx + seg.outX * shOff;
        const sz = seg.cz + seg.outZ * shOff;
        const hx = seg.dir === 'x' ? seg.lenX * 0.45 : 0.34;
        const hz = seg.dir === 'z' ? seg.lenZ * 0.45 : 0.34;
        const shH = 0.12 + 0.34 * local;
        this.crackShoulderBatch.pushBounds(sx - hx, -0.05, sz - hz, sx + hx, shH, sz + hz, 0x3b2d21, 0x564231, 0x241b14);

        if (allowFx && !seg.fxFired && local >= 0.12) {
          seg.fxFired = true;
          if ((i & 1) === 0) {
            fxChips(V3(seg.cx, 0.18, seg.cz), [0x4c3a2b, 0x3b2d21, HC.slab, HC.stoneD], 6, { speed: 4.4, up: 4.8, size: 0.11 });
            fxSmoke(V3(seg.cx, 0.22, seg.cz), 0x625648, 3, { r: 0.8, spd: 1.6, up: 1.8, s: 0.56, life: 0.78 });
          }
        }
      }
    } else {
      for (const m of this.crackMeshes) m.visible = false;
    }
    this.crackShoulderBatch.commit();

    // 3) 接缝方砖断开、往裂缝里翻落并沉进黑坑消失（时间映射到 Beat ② 2.20..3.65s）
    const crackDur = 3.65 - 2.20;
    for (const sb of this.flippingSlabs) {
      const relT = 2.20 + sb.uAt * crackDur;
      if (t < relT || riseDist > 6.0) {
        sb.mesh.visible = false;
        continue;
      }
      const age = t - relT;
      const y = 0.04 + sb.vy0 * age - 0.5 * sb.g * age * age;
      const vy = sb.vy0 - sb.g * age;
      // 落到黑裂缝下方 (-2.8m) 才从裂缝深处消失，绝不在半空凭空消失！
      if (y <= -2.8) {
        sb.mesh.visible = false;
        continue;
      }
      sb.mesh.visible = true;
      sb.lastY = y;
      sb.lastVy = vy;
      sb.mesh.position.set(sb.x0 + sb.vx * age, y, sb.z0 + sb.vz * age);
      const tilt = sb.rotSign * Math.min(3.4, 2.2 * age + 2.8 * age * age);
      if (sb.rotAxis === 'x') sb.mesh.rotation.set(tilt, 0.18 * age, 0.12 * age);
      else sb.mesh.rotation.set(0.12 * age, 0.18 * age, tilt);
    }

    // 4) 裂缝往上喷出的泥土块（上冲后落回裂缝深处消失）
    for (const dc of this.dirtChunks) {
      const relT = 2.20 + dc.uAt * crackDur;
      if (t < relT || riseDist > 8.0) {
        dc.mesh.visible = false;
        continue;
      }
      const age = t - relT;
      const y = 0.08 + dc.vy0 * age - 0.5 * dc.g * age * age;
      const vy = dc.vy0 - dc.g * age;
      if (y <= -2.2) {
        dc.mesh.visible = false;
        continue;
      }
      dc.mesh.visible = true;
      dc.lastY = y;
      dc.lastVy = vy;
      dc.mesh.position.set(dc.x0 + dc.vx * age, y, dc.z0 + dc.vz * age);
      dc.mesh.rotation.set(dc.rotVel[0] * age, dc.rotVel[1] * age, dc.rotVel[2] * age);
    }

    // 5) 两侧回廊歪倒跌进黑裂缝的散落屋瓦与木椽
    for (const cp of this.cloisterPitChunks) {
      if (t < cp.releaseT || riseDist > 10.0) {
        cp.mesh.visible = false;
        continue;
      }
      const age = t - cp.releaseT;
      const y = cp.y0 + cp.vy0 * age - 0.5 * cp.g * age * age;
      const vy = cp.vy0 - cp.g * age;
      if (y <= -3.5) {
        cp.mesh.visible = false;
        continue;
      }
      cp.mesh.visible = true;
      cp.lastY = y;
      cp.lastVy = vy;
      cp.mesh.position.set(cp.x0 + cp.vx * age, y, cp.z0 + cp.vz * age);
      cp.mesh.rotation.set(cp.rotVel[0] * age, cp.rotVel[1] * age, cp.rotVel[2] * age);
      if (Math.abs(vy) < 0.35) stationaryCount++;
    }

    if (stationaryCount > this.maxStationaryFloatObserved) {
      this.maxStationaryFloatObserved = stationaryCount;
    }
  }

  dispose() {
    this.crackShoulderBatch.dispose();
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    this.sharedGeos = [];
    this.sharedMats = [];
    this.group.parent?.remove(this.group);
  }
}
