// 下邳白门楼（baimen / xp_gate）高城墙外景与深墨蓝淹城洪水远景（V2 返工精修）：
//   纯体素大块面，四档明暗彻底拉开（仅 3 个网格 / 3 draw calls，WebGL1 兼容）：
//   1. 近层（墙外 0～20 m）：8.5 m 高中等冷灰湿砖城墙外壁、石墩马面与暗水线
//   2. 中层（16～82 m）：明显更暗的深墨蓝冬洪水面 + 错落横向亮纹（二阶段三级抬升自 -6.2 m 漫过北垛口，逐级吞没墙外高低错落的白墙黑瓦屋顶与暖窗！）
//      + 漂浮湿木与高亮青白浮冰块（4 Hz 轻浮）
//   3. 远层（82～215 m）：下邳外城墙、三座城楼剪影与远山，压低仰角下让城楼与淹城占满上半画面
import * as THREE from 'three';
import { onUpdate } from '../../engine/world';
import { PLAY, hash } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';
import { XP } from './xp_kit';

interface BoxRec {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  col: number;
  topCol?: number;
}

const tmpC = new THREE.Color();
const tmpFog = new THREE.Color(0x4b6274);

function coldTone(hex: number, t: number): number {
  tmpC.setHex(hex).lerp(tmpFog, Math.max(0, Math.min(0.62, t)));
  return tmpC.getHex();
}

function packBoxes(boxes: BoxRec[], shadeFaces: boolean): THREE.BufferGeometry {
  const faceCount = boxes.length * 5;
  const vCount = faceCount * 4;
  const pos = new Float32Array(vCount * 3);
  const nrm = new Float32Array(vCount * 3);
  const col = new Float32Array(vCount * 3);
  const idx = vCount > 65535 ? new Uint32Array(faceCount * 6) : new Uint16Array(faceCount * 6);
  let vi = 0, ii = 0;

  const pushFace = (
    p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number],
    nx: number, ny: number, nz: number, hex: number, mul: number,
  ) => {
    tmpC.setHex(hex);
    const r = Math.min(1, tmpC.r * mul), g = Math.min(1, tmpC.g * mul), b = Math.min(1, tmpC.b * mul);
    const base = vi;
    const pts = [p0, p1, p2, p3];
    for (let k = 0; k < 4; k++) {
      const o = vi * 3;
      pos[o] = pts[k][0]; pos[o + 1] = pts[k][1]; pos[o + 2] = pts[k][2];
      nrm[o] = nx; nrm[o + 1] = ny; nrm[o + 2] = nz;
      col[o] = r; col[o + 1] = g; col[o + 2] = b;
      vi++;
    }
    idx[ii++] = base; idx[ii++] = base + 1; idx[ii++] = base + 2;
    idx[ii++] = base; idx[ii++] = base + 2; idx[ii++] = base + 3;
  };

  for (const b of boxes) {
    const { x0, y0, z0, x1, y1, z1 } = b;
    const topHex = b.topCol ?? b.col;
    const mTop = shadeFaces ? 1.08 : 1.0;
    const mS = shadeFaces ? 0.96 : 1.0;
    const mN = shadeFaces ? 0.72 : 1.0;
    const mE = shadeFaces ? 0.86 : 1.0;
    const mW = shadeFaces ? 0.80 : 1.0;
    pushFace([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, topHex, mTop);
    pushFace([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, b.col, mS);
    pushFace([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, b.col, mN);
    pushFace([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, b.col, mE);
    pushFace([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, b.col, mW);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/** Build the 8.5m Xiapi city-wall exterior drop and deep ink-blue flooded city panorama (3 draw calls total). */
export function buildBaimenVista(c: Ctx, seed: number) {
  const zEdge = PLAY.z0 - 0.55; // north city-wall cliff lip (~ -19.17m)
  const bedY = -8.6;            // submerged city street bed
  const p1WaterY = -6.2;        // Phase-1 floodwater surface (half-submerging the city below!)

  c.earthHole?.(-115, -135, 115, zEdge);

  const staticBoxes: BoxRec[] = [];
  const waterBoxes: BoxRec[] = [];
  const floatBoxes: BoxRec[] = [];

  const addS = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    staticBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };
  const addW = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    waterBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };
  const addF = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    floatBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };

  // ================================================================== 0. Massive Cool-Grey Wet-Brick City Wall Face (y = -8.6 .. -0.14)
  addS(-64, bedY, zEdge - 1.6, 64, -0.14, zEdge + 0.45, 0x626f7a, 0x768490);
  addS(-64, bedY, zEdge - 2.6, 64, -4.6, zEdge - 1.6, 0x3b4752, 0x4e5c68);
  addS(-64, -6.4, zEdge - 2.75, 64, -5.8, zEdge - 2.55, 0x16222c, 0x16222c);
  for (let bx = -49; bx <= 49; bx += 7.0) {
    addS(bx - 1.0, bedY, zEdge - 3.0, bx + 1.0, -0.35, zEdge - 1.5, 0x6a7884, 0x808f9c);
    addS(bx - 1.3, bedY, zEdge - 3.6, bx + 1.3, -4.8, zEdge - 2.9, 0x44515c, 0x586672);
  }
  // West & East continuation wings of the Xiapi city wall extending off-frame with merlons
  for (const side of [-1, 1] as const) {
    const x0 = side < 0 ? -92 : PLAY.x1 + 0.5;
    const x1 = side < 0 ? PLAY.x0 - 0.5 : 92;
    addS(x0, bedY, zEdge - 1.4, x1, 0.2, zEdge + 5.0, 0x606e7a, 0x7a8a96);
    for (let mx = x0 + 1; mx <= x1 - 2; mx += 2.6) {
      addS(mx, 0.2, zEdge - 1.4, mx + 1.4, 0.95, zEdge - 0.6, 0x768692, 0xc2d2de);
    }
  }
  // Outer horizon deep ink-blue sea collar sealing E/W/S edges out to ±215m
  const collarC = 0x0b1d2e;
  addS(-215, -3.2, zEdge + 0.4, -58, -2.6, 165, collarC, collarC);
  addS(  58, -3.2, zEdge + 0.4, 215, -2.6, 165, collarC, collarC);
  addS(-215, -3.2, 58, 215, -2.6, 215, collarC, collarC);

  // ================================================================== 1. Half-Submerged Xiapi City Roofs (z = -25..-76)
  // Staggered eave heights (-4.6m to -1.2m) so EACH of the 3 discrete flood-rise steps (-6.2 -> -4.2 -> -2.1 -> +0.25m) visibly swallows more roofs & warm windows!
  const addDrownedHouse = (cx: number, cz: number, hw: number, hd: number, eaveY: number, haze: number, tall = false) => {
    const wCol = coldTone(0xd4dee6, haze);
    const wDark = coldTone(0xb6c4ce, haze);
    const dampCol = coldTone(0x4a5864, haze);
    const roofC = coldTone(0x1f2a34, haze);
    const roofD = coldTone(0x141c24, haze);
    const capC = coldTone(0xa8becd, haze * 0.65);

    addS(cx - hw, bedY, cz - hd, cx + hw, eaveY - 2.2, cz + hd, dampCol, dampCol);
    addS(cx - hw, eaveY - 2.2, cz - hd, cx + hw, eaveY, cz + hd, wDark, wCol);
    // Stepped whitewashed gable ends (山墙)
    addS(cx - hw, eaveY, cz - hd * 0.68, cx - hw + 0.45, eaveY + 1.45, cz + hd * 0.68, wCol, wCol);
    addS(cx + hw - 0.45, eaveY, cz - hd * 0.68, cx + hw, eaveY + 1.45, cz + hd * 0.68, wCol, wCol);
    // 3-step pitched charcoal-black tile roof + ridge finials
    addS(cx - hw - 0.7, eaveY, cz - hd - 0.7, cx + hw + 0.7, eaveY + 0.75, cz + hd + 0.7, roofD, roofC);
    addS(cx - hw - 0.3, eaveY + 0.75, cz - hd * 0.68, cx + hw + 0.3, eaveY + 1.50, cz + hd * 0.68, roofC, roofD);
    addS(cx - hw - 0.1, eaveY + 1.50, cz - hd * 0.34, cx + hw + 0.1, eaveY + 2.15, cz + hd * 0.34, roofD, capC);
    addS(cx - hw - 0.35, eaveY + 2.15, cz - 0.32, cx + hw + 0.35, eaveY + 2.65, cz + 0.32, roofD, capC);
    addS(cx - hw - 0.55, eaveY + 2.55, cz - 0.35, cx - hw + 0.15, eaveY + 3.05, cz + 0.35, roofD, capC);
    addS(cx + hw - 0.15, eaveY + 2.55, cz - 0.35, cx + hw + 0.55, eaveY + 3.05, cz + 0.35, roofD, capC);

    if (tall) {
      const tw = hw * 0.54, td = hd * 0.56, ty = eaveY + 1.5;
      addS(cx - tw, ty, cz - td, cx + tw, ty + 2.35, cz + td, wCol, wCol);
      const wy0 = ty + 0.65, wy1 = ty + 1.55, wh = tw * 0.36;
      addS(cx - wh - 0.14, wy0 - 0.12, cz + td - 0.04, cx + wh + 0.14, wy1 + 0.12, cz + td + 0.12, roofD, roofD);
      addS(cx - wh, wy0, cz + td + 0.06, cx - 0.10, wy1, cz + td + 0.16, 0xeba844, 0xffca62);
      addS(cx + 0.10, wy0, cz + td + 0.06, cx + wh, wy1, cz + td + 0.16, 0xeba844, 0xffca62);
      addS(cx - tw - 0.85, ty + 2.35, cz - td - 0.85, cx + tw + 0.85, ty + 3.05, cz + td + 0.85, roofD, roofC);
      addS(cx - tw - 0.35, ty + 3.05, cz - td * 0.55, cx + tw + 0.35, ty + 3.70, cz + td * 0.55, roofC, capC);
      addS(cx - tw - 0.45, ty + 3.70, cz - 0.30, cx + tw + 0.45, ty + 4.15, cz + 0.30, roofD, capC);
    } else if (Math.abs(cx) < 34 && cz > -54) {
      addS(cx - 0.78, eaveY - 1.35, cz + hd - 0.04, cx + 0.78, eaveY - 0.42, cz + hd + 0.10, roofD, roofD);
      addS(cx - 0.62, eaveY - 1.24, cz + hd + 0.04, cx - 0.08, eaveY - 0.52, cz + hd + 0.14, 0xdc9838, 0xf2b850);
      addS(cx + 0.08, eaveY - 1.24, cz + hd + 0.04, cx + 0.62, eaveY - 0.52, cz + hd + 0.14, 0xdc9838, 0xf2b850);
    }
  };

  // Near flooded quarter (z = -26..-48): deliberately staggered eave heights (-4.5m -> -1.5m) so Level 1 (-4.2), Level 2 (-2.1), and Level 3 (+0.25) each swallow visible roofs!
  const nearHouses: ReadonlyArray<readonly [number, number, number, number, number, boolean]> = [
    [-35, -30, 4.8, 3.0, -3.2, false],
    [-19, -28, 4.4, 2.8, -4.1, false], // swallowed on Level 1 & 2!
    [ -6, -34, 5.2, 3.2, -1.6, true ], // tall attic stays above Level 3!
    [  9, -28, 4.6, 2.9, -4.3, false], // swallowed on Level 1 & 2!
    [ 22, -32, 5.0, 3.0, -2.5, true ], // lower roof swallowed on Level 2/3, attic survives!
    [ 38, -29, 4.5, 2.8, -3.6, false],
    [-44, -44, 5.4, 3.2, -2.2, false],
    [-25, -45, 5.0, 3.0, -1.8, true ],
    [-10, -46, 4.6, 2.8, -3.8, false],
    [  6, -43, 5.6, 3.3, -2.8, false],
    [ 20, -47, 4.8, 2.9, -3.9, false],
    [ 36, -44, 5.4, 3.1, -1.6, true ],
  ];
  for (const [cx, cz, hw, hd, eaveY, tall] of nearHouses) {
    addDrownedHouse(cx, cz, hw, hd, eaveY, 0.08, tall);
  }

  // Mid flooded city district (z = -56..-76)
  const midHouses: ReadonlyArray<readonly [number, number, number, number, number, boolean]> = [
    [-52, -60, 5.8, 3.2, -1.5, false],
    [-32, -62, 6.2, 3.4, -1.1, true ],
    [-14, -59, 5.4, 3.0, -2.6, false],
    [  3, -63, 6.4, 3.4, -1.2, true ],
    [ 21, -60, 5.6, 3.0, -2.4, false],
    [ 39, -62, 6.0, 3.2, -1.6, false],
    [ 56, -59, 5.4, 3.0, -2.2, false],
    [-23, -74, 6.0, 3.2, -1.4, false],
    [ 14, -75, 6.2, 3.2, -1.2, false],
  ];
  for (const [cx, cz, hw, hd, eaveY, tall] of midHouses) {
    addDrownedHouse(cx, cz, hw, hd, eaveY, 0.20, tall);
  }

  // ================================================================== 2. Distant Outer Xiapi City Wall & 3 Gate-Tower Silhouettes (z = -90..-96)
  const wallSil = coldTone(0x22303c, 0.34);
  const wallTop = coldTone(0x364756, 0.34);
  const wallCap = coldTone(0x88a0b0, 0.34);
  addS(-135, bedY, -95.0, 135, 3.2, -90.5, wallSil, wallTop);
  for (let mx = -126; mx <= 126; mx += 4.5) {
    addS(mx, 3.2, -94.8, mx + 2.3, 4.4, -90.7, wallSil, wallCap);
  }
  const addFarTower = (cx: number, cz: number, hw: number, hd: number, h: number) => {
    addS(cx - hw, 3.2, cz - hd, cx + hw, 3.2 + h, cz + hd, wallSil, wallTop);
    addS(cx - hw - 1.6, 3.2 + h, cz - hd - 1.2, cx + hw + 1.6, 3.2 + h + 1.2, cz + hd + 1.2, wallSil, wallCap);
    addS(cx - hw * 0.62, 3.2 + h + 1.2, cz - hd * 0.62, cx + hw * 0.62, 3.2 + h + 3.0, cz + hd * 0.62, wallSil, wallTop);
    addS(cx - hw * 0.85, 3.2 + h + 3.0, cz - hd * 0.85, cx + hw * 0.85, 3.2 + h + 4.1, cz + hd * 0.85, wallSil, wallCap);
  };
  addFarTower(-52, -93, 5.8, 3.4, 4.0);
  addFarTower(  8, -93, 7.2, 3.8, 4.8);
  addFarTower( 58, -93, 5.6, 3.4, 3.8);

  // ================================================================== 3. Far Snow-Dusted Winter Hills (z = -152..-180)
  const hillC = coldTone(0x283848, 0.50);
  const hillCap = coldTone(0x9ab2c2, 0.46);
  const hills: ReadonlyArray<readonly [number, number, number, number]> = [
    [-110, -162, 36, 15.0],
    [ -58, -168, 30, 12.0],
    [   6, -172, 28, 10.5],
    [  66, -166, 32, 13.5],
    [ 118, -160, 36, 15.5],
  ];
  for (const [hx, hz, hw, hh] of hills) {
    addS(hx - hw, bedY, hz - 12, hx + hw, hh * 0.58, hz + 12, hillC, hillC);
    addS(hx - hw * 0.62, hh * 0.58, hz - 9, hx + hw * 0.62, hh, hz + 9, hillC, hillCap);
    addS(hx - hw * 0.64, hh, hz - 9.2, hx + hw * 0.64, hh + 0.85, hz + 9.2, hillCap, hillCap);
  }

  // ================================================================== 4. Deep Ink-Blue Rising Floodwater Sea + Horizontal Winter-Flood Sheen Lines + Drifting Ice!
  // Built in local Y = 0 so BaimenSetpiece raises the ENTIRE ink-blue sea + sheen lines + ice floes together in 3 stepped surges!
  // Noticeably darker deep ink-blue (0x0a1c2e / 0x0d2236) -> stark tonal contrast against medium cool-grey wall bricks & bright cyan-white ice!
  addW(-215, -0.5, -215, 215, 0.0, zEdge + 0.5, 0x081726, 0x0b1e30);
  addW(-100, 0.0, -52, 100, 0.008, -22, 0x0c2135, 0x0e253b);
  addW(-130, 0.0, -90, 130, 0.008, -54, 0x091b2c, 0x0b1f32);

  // Staggered horizontal bright winter-flood water glints (横向的亮纹, classic winter-flood look — crisp staggered horizontal dashes so the rising waterline reads unmistakably!)
  for (let i = 0; i < 84; i++) {
    const r0 = hash(seed, i * 23 + 7, 101);
    const r1 = hash(seed, i * 31 + 13, 137);
    const r2 = hash(seed, i * 43 + 19, 173);
    const wx = -66 + r0 * 132;
    const wz = -19.8 - r1 * 68;
    const wLen = 3.5 + r2 * 7.5;
    const wDep = 0.24 + (i % 3) * 0.10;
    const col = (i % 3 === 0) ? 0x68b4d0 : (i % 3 === 1) ? 0x4284a4 : 0x2a5a78;
    addW(wx - wLen * 0.5, 0.015, wz - wDep * 0.5, wx + wLen * 0.5, 0.032, wz + wDep * 0.5, col, col);
  }
  // Crisp pale-cyan surge foam edge kissing the outer face of the city wall so the 3-step rising water level reads vividly!
  addW(-64, 0.02, zEdge - 2.3, 64, 0.08, zEdge - 1.5, 0x86cce4, 0xc8eefc);

  // Chunky drifting bright cyan-white winter ice floes (浮冰) & floating timber beams (漂木)
  for (let i = 0; i < 48; i++) {
    const r0 = hash(seed, i * 19 + 5, 41);
    const r1 = hash(seed, i * 29 + 11, 67);
    const r2 = hash(seed, i * 37 + 17, 83);
    const fx = -56 + r0 * 112;
    const fz = -21.8 - r1 * 58;
    if (i % 3 === 0) {
      const len = 1.9 + r2 * 2.5;
      addF(fx - len * 0.5, 0.0, fz - 0.32, fx + len * 0.5, 0.30, fz + 0.32, XP.woodD, XP.plank);
    } else {
      const sx = 1.5 + r2 * 2.2;
      const sz = 1.2 + (1 - r2) * 1.6;
      addF(fx - sx * 0.5, 0.0, fz - sz * 0.5, fx + sx * 0.5, 0.28, fz + sz * 0.5, 0x86c0d6, 0xe4f8ff);
    }
  }

  // ================================================================== Build & Attach (ONLY 3 lightweight meshes!)
  const staticGeo = packBoxes(staticBoxes, true);
  const staticMesh = new THREE.Mesh(staticGeo, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
  staticMesh.name = 'baimenVistaCity';
  staticMesh.castShadow = false;
  staticMesh.receiveShadow = false;
  staticMesh.frustumCulled = false;
  c.add(staticMesh);

  const floodGroup = new THREE.Group();
  floodGroup.name = 'baimenExteriorFlood';
  floodGroup.position.y = p1WaterY;

  const waterGeo = packBoxes(waterBoxes, false);
  const waterMesh = new THREE.Mesh(waterGeo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  waterMesh.name = 'baimenVistaWater';
  waterMesh.frustumCulled = false;
  floodGroup.add(waterMesh);

  const floatGeo = packBoxes(floatBoxes, true);
  const floatMesh = new THREE.Mesh(floatGeo, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
  floatMesh.name = 'baimenVistaFloat';
  floatMesh.castShadow = false;
  floatMesh.receiveShadow = false;
  floatMesh.frustumCulled = false;
  floatMesh.userData.driftSpeed = 0;
  floatMesh.userData.driftX = 0;
  floodGroup.add(floatMesh);

  // Distant outer-wall watchtower warm lanterns (5 beacons ordered East -> West, 1 merged draw call via BufferGeometry drawRange!)
  const watchSpecs: ReadonlyArray<readonly [number, number, number]> = [
    [ 58, 7.6, -89.2], // 0: East watchtower (goes out first!)
    [ 33, 5.2, -90.0], // 1: East-mid wall beacon
    [  8, 8.2, -89.0], // 2: Center outer gate tower
    [-22, 5.2, -90.0], // 3: West-mid wall beacon
    [-52, 7.6, -89.2], // 4: West watchtower (goes out last!)
  ];
  // Ordered West -> East in the buffer so reducing drawRange.count extinguishes East -> West in 1 single draw call!
  const watchBoxes: BoxRec[] = [];
  for (let i = watchSpecs.length - 1; i >= 0; i--) {
    const [wx, wy, wz] = watchSpecs[i];
    watchBoxes.push({ x0: wx - 0.85, y0: wy - 0.68, z0: wz - 0.42, x1: wx + 0.85, y1: wy + 0.68, z1: wz + 0.42, col: 0xffb848, topCol: 0xffe088 });
  }
  const watchGeo = packBoxes(watchBoxes, false);
  const watchMesh = new THREE.Mesh(watchGeo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }));
  watchMesh.name = 'baimenFarWatchLights';
  watchMesh.frustumCulled = false;
  watchMesh.userData.totalCount = watchSpecs.length;
  watchMesh.userData.indicesPerBox = 30; // 5 faces * 6 indices
  c.add(watchMesh);

  c.add(floodGroup);

  let acc = 0;
  let step = 0;
  onUpdate(dt => {
    if (!floodGroup.parent) return;
    // Unidirectional westward drift acceleration when sluice cracks & flood surges
    const driftSpeed = Number(floatMesh.userData.driftSpeed) || 0;
    if (Math.abs(driftSpeed) > 0.001) {
      let dx = (Number(floatMesh.userData.driftX) || 0) + driftSpeed * dt;
      if (dx < -28) dx += 56;
      floatMesh.userData.driftX = dx;
      floatMesh.position.x = dx;
    }
    acc += dt;
    if (acc < 0.25) return;
    acc -= 0.25;
    step++;
    floatMesh.position.y = Math.sin(step * 0.65) * 0.06;
    if (Math.abs(driftSpeed) <= 0.001) {
      floatMesh.position.x = (Number(floatMesh.userData.driftX) || 0) + Math.sin(step * 0.14) * 0.65;
    }
  });
}
