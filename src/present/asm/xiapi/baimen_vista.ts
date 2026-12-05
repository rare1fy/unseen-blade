// 下邳白门楼（baimen / xp_gate）高城墙外景与淹城洪水远景：
//   纯体素大块面（零光滑雾面片、零斜线阶梯、零平行条纹百叶窗），仅 3 个网格（3 draw calls，WebGL1 兼容）：
//   1. 近层（墙外 0～20 m）：8.5 m 高冷灰湿砖城墙外壁、石墩马面与暗黑水线
//   2. 中层（16～82 m）：平阔深沉的寒冬淹城洪水（二阶段演出自 -6.2 m 逐浪涨至 -0.45 m 齐平北垛口！）、
//      露出水面的白灰山墙与阶梯黑瓦屋顶（点缀孤灯暖窗）、漂浮湿木与青白浮冰块（4 Hz 轻浮）
//   3. 远层（82～215 m）：下邳外城墙与三座城楼剪影、极远低矮雪顶寒山，把上半天际彻底让给清冷冬暮天空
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
const tmpFog = new THREE.Color(0x4b6274); // crisp cold winter twilight horizon tone

function coldTone(hex: number, t: number): number {
  tmpC.setHex(hex).lerp(tmpFog, Math.max(0, Math.min(0.68, t)));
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

/** Build the 8.5m Xiapi city-wall exterior drop and vast 360°-sealed flooded city panorama (3 draw calls total). */
export function buildBaimenVista(c: Ctx, seed: number) {
  const zEdge = PLAY.z0 - 0.55; // north city-wall cliff lip (~ -19.17m)
  const bedY = -8.6;            // submerged city street bed
  const p1WaterY = -6.2;        // Phase-1 floodwater surface (half-submerging the city below the wall!)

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

  // ================================================================== 0. Massive Wet-Brick City Wall Face (y = -8.6 .. -0.14)
  addS(-64, bedY, zEdge - 1.6, 64, -0.14, zEdge + 0.45, 0x4b545c, 0x5c6670);
  addS(-64, bedY, zEdge - 2.6, 64, -4.6, zEdge - 1.6, 0x343d44, 0x454e56);
  addS(-64, -6.4, zEdge - 2.75, 64, -5.8, zEdge - 2.55, 0x20282e, 0x20282e);
  for (let bx = -49; bx <= 49; bx += 7.0) {
    addS(bx - 1.0, bedY, zEdge - 3.0, bx + 1.0, -0.35, zEdge - 1.5, 0x535c64, 0x68727c);
    addS(bx - 1.3, bedY, zEdge - 3.6, bx + 1.3, -4.8, zEdge - 2.9, 0x3b444c, 0x4d5760);
  }
  // West & East continuation wings of the Xiapi city wall extending off-frame with merlons
  for (const side of [-1, 1] as const) {
    const x0 = side < 0 ? -92 : PLAY.x1 + 0.5;
    const x1 = side < 0 ? PLAY.x0 - 0.5 : 92;
    addS(x0, bedY, zEdge - 1.4, x1, 0.2, zEdge + 5.0, 0x4b545c, 0x626c76);
    for (let mx = x0 + 1; mx <= x1 - 2; mx += 2.6) {
      addS(mx, 0.2, zEdge - 1.4, mx + 1.4, 0.95, zEdge - 0.6, 0x5d6770, XP.frost);
    }
  }
  // Outer horizon dark winter sea collar sealing E/W/S edges out to ±215m (zero world edge from any camera bearing!)
  const collarC = coldTone(0x1b303e, 0.40);
  addS(-215, -3.2, zEdge + 0.4, -58, -2.6, 165, collarC, collarC);
  addS(  58, -3.2, zEdge + 0.4, 215, -2.6, 165, collarC, collarC);
  addS(-215, -3.2, 58, 215, -2.6, 215, collarC, collarC);

  // ================================================================== 1. Half-Submerged Xiapi City Roofs (z = -25..-76)
  // Authentic Xuzhou white-plaster gables + stepped pitched charcoal-tile roofs + warm amber attic lanterns!
  // Positioned so in Phase 1 (y=-6.2) the full flooded houses show, AND in Phase 2 (y=-0.45) dramatic pitched roofs & warm windows still poke above the swollen sea!
  const addDrownedHouse = (cx: number, cz: number, hw: number, hd: number, eaveY: number, haze: number, tall = false) => {
    const wCol = coldTone(XP.plaster, haze);
    const wDark = coldTone(XP.plasterD, haze);
    const dampCol = coldTone(XP.dampD, haze);
    const roofC = coldTone(0x28323c, haze);
    const roofD = coldTone(0x1b232b, haze);
    const capC = coldTone(0x9ab0be, haze * 0.72);
    // Submerged lower wall & whitewashed upper storey wall
    addS(cx - hw, bedY, cz - hd, cx + hw, eaveY - 2.0, cz + hd, dampCol, dampCol);
    addS(cx - hw, eaveY - 2.0, cz - hd, cx + hw, eaveY, cz + hd, wDark, wCol);
    // Stepped whitewashed gable ends (山墙) rising under the pitched roof
    addS(cx - hw, eaveY, cz - hd * 0.68, cx - hw + 0.45, eaveY + 1.45, cz + hd * 0.68, wCol, wCol);
    addS(cx + hw - 0.45, eaveY, cz - hd * 0.68, cx + hw, eaveY + 1.45, cz + hd * 0.68, wCol, wCol);
    // 3-step pitched black-tile Xuzhou gable roof (unmistakably a traditional roof, never a flat square box!)
    addS(cx - hw - 0.7, eaveY, cz - hd - 0.7, cx + hw + 0.7, eaveY + 0.75, cz + hd + 0.7, roofD, roofC);
    addS(cx - hw - 0.3, eaveY + 0.75, cz - hd * 0.68, cx + hw + 0.3, eaveY + 1.50, cz + hd * 0.68, roofC, roofD);
    addS(cx - hw - 0.1, eaveY + 1.50, cz - hd * 0.34, cx + hw + 0.1, eaveY + 2.15, cz + hd * 0.34, roofD, capC);
    // Crisp overhanging roof ridge beam + upturned ridge-end finials (正脊 + 翘角)
    addS(cx - hw - 0.35, eaveY + 2.15, cz - 0.32, cx + hw + 0.35, eaveY + 2.65, cz + 0.32, roofD, capC);
    addS(cx - hw - 0.55, eaveY + 2.55, cz - 0.35, cx - hw + 0.15, eaveY + 3.05, cz + 0.35, roofD, capC);
    addS(cx + hw - 0.15, eaveY + 2.55, cz - 0.35, cx + hw + 0.55, eaveY + 3.05, cz + 0.35, roofD, capC);

    if (tall) {
      // Second-storey watch pavilion / attic dormer rising high above even the Phase-2 flood with framed warm lantern windows!
      const tw = hw * 0.54, td = hd * 0.56, ty = eaveY + 1.5;
      addS(cx - tw, ty, cz - td, cx + tw, ty + 2.35, cz + td, wCol, wCol);
      // Dark timber window frame + warm amber lantern panes split by a crisp vertical timber mullion (reads as real Han lattice window!)
      const wy0 = ty + 0.65, wy1 = ty + 1.55, wh = tw * 0.36;
      addS(cx - wh - 0.14, wy0 - 0.12, cz + td - 0.04, cx + wh + 0.14, wy1 + 0.12, cz + td + 0.12, roofD, roofD);
      addS(cx - wh, wy0, cz + td + 0.06, cx - 0.10, wy1, cz + td + 0.16, 0xdfa244, 0xf0be62);
      addS(cx + 0.10, wy0, cz + td + 0.06, cx + wh, wy1, cz + td + 0.16, 0xdfa244, 0xf0be62);
      // Steep upper black-tile pavilion roof + ridge
      addS(cx - tw - 0.85, ty + 2.35, cz - td - 0.85, cx + tw + 0.85, ty + 3.05, cz + td + 0.85, roofD, roofC);
      addS(cx - tw - 0.35, ty + 3.05, cz - td * 0.55, cx + tw + 0.35, ty + 3.70, cz + td * 0.55, roofC, capC);
      addS(cx - tw - 0.45, ty + 3.70, cz - 0.30, cx + tw + 0.45, ty + 4.15, cz + 0.30, roofD, capC);
    } else if (Math.abs(cx) < 30 && cz > -50) {
      // Subtle framed dim lantern window under the eaves of select foreground houses
      addS(cx - 0.72, eaveY - 1.30, cz + hd - 0.04, cx + 0.72, eaveY - 0.40, cz + hd + 0.10, roofD, roofD);
      addS(cx - 0.58, eaveY - 1.20, cz + hd + 0.04, cx - 0.08, eaveY - 0.50, cz + hd + 0.14, 0xc88c38, 0xc88c38);
      addS(cx + 0.08, eaveY - 1.20, cz + hd + 0.04, cx + 0.58, eaveY - 0.50, cz + hd + 0.14, 0xc88c38, 0xc88c38);
    }
  };

  // Near flooded quarter (z = -27..-46): pitched roofs rising cleanly above both Phase-1 (-6.2) and Phase-2 (-0.45) water!
  const nearHouses: ReadonlyArray<readonly [number, number, number, number, number, boolean]> = [
    [-35, -31, 4.8, 3.0, -1.8, false],
    [-19, -29, 4.4, 2.8, -2.3, false],
    [ -6, -34, 5.2, 3.2, -1.5, true ],
    [ 10, -30, 4.6, 2.9, -2.2, false],
    [ 24, -33, 5.0, 3.0, -1.7, true ],
    [ 39, -30, 4.5, 2.8, -2.0, false],
    [-44, -44, 5.4, 3.2, -1.3, false],
    [-25, -45, 5.0, 3.0, -1.6, true ],
    [-10, -47, 4.6, 2.8, -2.1, false],
    [  5, -44, 5.6, 3.3, -1.5, false],
    [ 20, -47, 4.8, 2.9, -2.0, false],
    [ 36, -45, 5.4, 3.1, -1.4, true ],
  ];
  for (const [cx, cz, hw, hd, eaveY, tall] of nearHouses) {
    addDrownedHouse(cx, cz, hw, hd, eaveY, 0.10, tall);
  }

  // Mid flooded city district (z = -56..-76)
  const midHouses: ReadonlyArray<readonly [number, number, number, number, number, boolean]> = [
    [-52, -60, 5.8, 3.2, -1.1, false],
    [-32, -62, 6.2, 3.4, -0.9, true ],
    [-14, -59, 5.4, 3.0, -1.6, false],
    [  3, -63, 6.4, 3.4, -1.0, true ],
    [ 21, -60, 5.6, 3.0, -1.5, false],
    [ 39, -62, 6.0, 3.2, -1.1, false],
    [ 56, -59, 5.4, 3.0, -1.4, false],
    [-23, -74, 6.0, 3.2, -1.2, false],
    [ 14, -75, 6.2, 3.2, -1.0, false],
  ];
  for (const [cx, cz, hw, hd, eaveY, tall] of midHouses) {
    addDrownedHouse(cx, cz, hw, hd, eaveY, 0.24, tall);
  }

  // ================================================================== 2. Distant Outer Xiapi City Wall & 3 Gate-Tower Silhouettes (z = -90..-96)
  const wallSil = coldTone(0x26323e, 0.36);
  const wallTop = coldTone(0x3a4958, 0.36);
  const wallCap = coldTone(0x8298a8, 0.36);
  // Continuous distant crenellated outer city wall running across the flooded horizon!
  addS(-135, bedY, -95.0, 135, 2.2, -90.5, wallSil, wallTop);
  for (let mx = -126; mx <= 126; mx += 4.5) {
    addS(mx, 2.2, -94.8, mx + 2.3, 3.4, -90.7, wallSil, wallCap);
  }
  // Three refined, proportional distant outer watchtowers (keeping upper sky wide open!)
  const addFarTower = (cx: number, cz: number, hw: number, hd: number, h: number) => {
    addS(cx - hw, 2.2, cz - hd, cx + hw, 2.2 + h, cz + hd, wallSil, wallTop);
    addS(cx - hw - 1.6, 2.2 + h, cz - hd - 1.2, cx + hw + 1.6, 2.2 + h + 1.2, cz + hd + 1.2, wallSil, wallCap);
    addS(cx - hw * 0.62, 2.2 + h + 1.2, cz - hd * 0.62, cx + hw * 0.62, 2.2 + h + 3.0, cz + hd * 0.62, wallSil, wallTop);
    addS(cx - hw * 0.85, 2.2 + h + 3.0, cz - hd * 0.85, cx + hw * 0.85, 2.2 + h + 4.1, cz + hd * 0.85, wallSil, wallCap);
  };
  addFarTower(-52, -93, 5.8, 3.4, 3.8);
  addFarTower(  6, -93, 7.2, 3.8, 4.6);
  addFarTower( 58, -93, 5.6, 3.4, 3.6);

  // ================================================================== 3. Far Low Snow-Dusted Winter Hills (z = -152..-180, leaves upper 60% sky OPEN!)
  const hillC = coldTone(0x2d3c4a, 0.56);
  const hillCap = coldTone(0x96aebc, 0.52);
  const hills: ReadonlyArray<readonly [number, number, number, number]> = [
    [-110, -162, 34, 11.5],
    [ -58, -168, 28,  8.5],
    [   8, -172, 26,  7.2], // low valley pass in the center so the pale winter sky glows behind the outer tower!
    [  66, -166, 30,  9.8],
    [ 118, -160, 34, 12.2],
  ];
  for (const [hx, hz, hw, hh] of hills) {
    addS(hx - hw, bedY, hz - 12, hx + hw, hh * 0.58, hz + 12, hillC, hillC);
    addS(hx - hw * 0.62, hh * 0.58, hz - 9, hx + hw * 0.62, hh, hz + 9, hillC, hillCap);
    addS(hx - hw * 0.64, hh, hz - 9.2, hx + hw * 0.64, hh + 0.75, hz + 9.2, hillCap, hillCap);
  }

  // ================================================================== 4. Calm Rising Floodwater Sea + Drifting Timber & Ice Floes!
  // Built in local Y = 0 so BaimenSetpiece elevates the ENTIRE flood sea + drifting logs/ice seamlessly during Phase 2!
  // Clean unified dark blue-grey winter floodwater sheet (ZERO corrugated horizontal stripes!) extending to the horizon!
  addW(-215, -0.5, -215, 215, 0.0, zEdge + 0.5, 0x162936, 0x1a303f);
  // Just 4 subtle wide calm-water tonal basins (flush at y=0.01, zero vertical ledges) for quiet depth variation
  addW(-90, 0.0, -48, 90, 0.01, -24, 0x1b3343, 0x1d3647);
  addW(-120, 0.0, -90, 120, 0.01, -54, 0x182d3b, 0x19303f);

  // Chunky drifting pale cyan-white winter ice floes (浮冰) & floating timber beams (漂木) resting on the flood surface!
  for (let i = 0; i < 46; i++) {
    const r0 = hash(seed, i * 19 + 5, 41);
    const r1 = hash(seed, i * 29 + 11, 67);
    const r2 = hash(seed, i * 37 + 17, 83);
    const fx = -56 + r0 * 112;
    const fz = -21.8 - r1 * 58;
    if (i % 3 === 0) {
      // Drifting dark wet timber log / broken beam
      const len = 1.9 + r2 * 2.5;
      addF(fx - len * 0.5, 0.0, fz - 0.32, fx + len * 0.5, 0.30, fz + 0.32, XP.woodD, XP.plank);
    } else {
      // Pale cyan-white drifting winter ice floe block (crisp contrast against dark blue-grey floodwater!)
      const sx = 1.5 + r2 * 2.2;
      const sz = 1.2 + (1 - r2) * 1.6;
      addF(fx - sx * 0.5, 0.0, fz - sz * 0.5, fx + sx * 0.5, 0.28, fz + sz * 0.5, 0x7cb0c4, 0xd4eff8);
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

  // Rising floodwater group (contains water plane + floating logs/ice so BOTH rise seamlessly together in Phase 2!)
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
  floodGroup.add(floatMesh);

  c.add(floodGroup);

  // Subtle 4 Hz stepped voxel drift & bobbing on floating ice floes & logs (zero GPU shader overhead!)
  let acc = 0;
  let step = 0;
  onUpdate(dt => {
    if (!floodGroup.parent) return;
    acc += dt;
    if (acc < 0.25) return;
    acc -= 0.25;
    step++;
    floatMesh.position.y = Math.sin(step * 0.65) * 0.06;
    floatMesh.position.x = Math.sin(step * 0.14) * 0.65;
  });
}
