// 黄巾破庙（hj_boss_temple）第二版三层视差远景与壮观麦田火海（WebGL1 / ES2015 兼容）：
//   三层独立命名的 THREE.Group，供 TempleSetpiece 垂直升降跟拍按不同速率反向移动，呈现真实高度视差：
//   1. 近层 `templeVistaNear`（1.00× 速率）：环绕石台的外围大地、6.8 m 破庙悬崖护坡、断石阶、被剪断的外围高墙体、崖脚小农舍
//   2. 中层 `templeVistaMid`（0.72× 速率）：一直铺到天边（z = -22..-145m, x = ±135m）的辽阔起伏麦田海（大片金黄 + 大片焦黑 + 五道错落推进火线基床）、
//      十余处作为尺度参照的小村舍 / 小望楼 / 小风车（有的在烧、有的已塌）、中景丘陵与深色林带（分级色阶隔开，零雾面片）
//   3. 远层 `templeVistaFar`（0.36× 速率）：天边宏阔的阶梯山影剪影、远方火线红橙横带与被火海映红的低空云带
import * as THREE from 'three';
import { PLAY, hash } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';

export interface TempleFireLineSpec {
  z: number;
  y: number;
  xMin: number;
  xMax: number;
  step: number;
  hMin: number;
  hMax: number;
  w: number;
  d: number;
  n: number;
  wavePhase: number;
  /** Advance direction along Z (+1 south toward temple, -1 north away) */
  advanceDir: 1 | -1;
}

export const TEMPLE_VALLEY_Y = -6.8;

/** Seven staggered multi-zone fire fronts across the vast wheatfield sea (different locations, widths & curved angles so 190m aerial view reads as a living wildfire map!). */
export const TEMPLE_FIRE_LINES: ReadonlyArray<TempleFireLineSpec> = [
  { z: -31.5, y: TEMPLE_VALLEY_Y + 0.34, xMin: -72, xMax:  38, step: 4.4, hMin: 2.8, hMax: 4.2, w: 3.8, d: 1.3, n: 11, wavePhase: 0.4, advanceDir: 1 },
  { z: -46.0, y: TEMPLE_VALLEY_Y + 0.24, xMin: -44, xMax:  92, step: 5.0, hMin: 3.2, hMax: 4.8, w: 4.4, d: 1.4, n: 10, wavePhase: 2.1, advanceDir: -1 },
  { z: -64.0, y: TEMPLE_VALLEY_Y + 0.14, xMin: -124, xMax:  54, step: 6.0, hMin: 3.8, hMax: 5.6, w: 5.2, d: 1.6, n: 9, wavePhase: 3.7, advanceDir: 1 },
  { z: -84.0, y: TEMPLE_VALLEY_Y + 0.06, xMin: -68, xMax: 144, step: 7.2, hMin: 4.4, hMax: 6.2, w: 5.8, d: 1.8, n: 9, wavePhase: 5.1, advanceDir: -1 },
  { z: -108.0, y: TEMPLE_VALLEY_Y + 0.00, xMin: -162, xMax: 148, step: 8.6, hMin: 4.8, hMax: 6.8, w: 6.6, d: 2.0, n: 8, wavePhase: 1.4, advanceDir: 1 },
  { z: -138.0, y: TEMPLE_VALLEY_Y - 0.06, xMin: -186, xMax: 186, step: 10.5, hMin: 5.2, hMax: 7.2, w: 7.4, d: 2.2, n: 7, wavePhase: 4.2, advanceDir: -1 },
  { z: -172.0, y: TEMPLE_VALLEY_Y - 0.12, xMin: -204, xMax: 204, step: 12.5, hMin: 5.4, hMax: 7.5, w: 8.0, d: 2.4, n: 7, wavePhase: 2.6, advanceDir: 1 },
];

export function fireLineZ(line: TempleFireLineSpec, x: number): number {
  // Organic sweeping curved & jagged orthogonal fire front (never a ruler-straight horizontal fence!)
  const tilt = (x - (line.xMin + line.xMax) * 0.5) * (line.advanceDir * 0.14);
  const bend = Math.sin(x * 0.062 + line.wavePhase) * 3.8 + Math.cos(x * 0.031 - line.wavePhase * 1.4) * 2.4;
  return line.z + Math.round((tilt + bend) / 0.85) * 0.85;
}

interface BoxRec {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  col: number;
  topCol?: number;
}

const tmpC = new THREE.Color();
// Stepped atmospheric royal indigo-violet distance grading (calibrated to stay true indigo-violet after Dunhuang grade!):
// FARTHER = LIGHTER & COOLER (NO fog haze, NO pure black!)
const TINT_MID = new THREE.Color(0x564c82);
const TINT_FAR = new THREE.Color(0x7266a4);

function gradeTier(hex: number, t: number, far = false): number {
  tmpC.setHex(hex).lerp(far ? TINT_FAR : TINT_MID, Math.max(0, Math.min(0.72, t)));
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
    const mTop = shadeFaces ? 1.10 : 1.0;
    const mS = shadeFaces ? 0.94 : 1.0;
    const mN = shadeFaces ? 0.68 : 1.0;
    const mE = shadeFaces ? 0.84 : 1.0;
    const mW = shadeFaces ? 0.78 : 1.0;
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

function buildLayerGroup(name: string, staticBoxes: BoxRec[], glowBoxes: BoxRec[]): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  if (staticBoxes.length) {
    const m = new THREE.Mesh(
      packBoxes(staticBoxes, true),
      new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }),
    );
    m.name = `${name}_land`;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    g.add(m);
  }
  if (glowBoxes.length) {
    const m = new THREE.Mesh(
      packBoxes(glowBoxes, false),
      new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true, fog: false }),
    );
    m.name = `${name}_glow`;
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    g.add(m);
  }
  return g;
}

function swellY(x: number, z: number): number {
  const s = Math.sin(x * 0.048 + z * 0.028) * 0.42 + Math.cos(x * 0.029 - z * 0.041) * 0.28;
  return Math.round(s / 0.14) * 0.14;
}

/** Build the 3-tier parallax grand vista for `hj_boss_temple` (Near bluff + Mid inferno plain + Far mountains). */
export function buildTempleVista(c: Ctx, seed: number) {
  const zEdge = PLAY.z0 - 0.56;
  const valleyY = TEMPLE_VALLEY_Y;

  // Cut out the engine's default ground plane across the entire outer valley so nothing clips through!
  c.earthHole?.(-240, -260, 240, PLAY.z1 + 88);

  const nearS: BoxRec[] = [], nearG: BoxRec[] = [];
  const midS: BoxRec[] = [], midG: BoxRec[] = [];
  const farS: BoxRec[] = [], farG: BoxRec[] = [];

  const pushTo = (arr: BoxRec[]) => (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    arr.push({
      x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1),
      x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1),
      col, topCol,
    });
  };
  const addNS = pushTo(nearS), addNG = pushTo(nearG);
  const addMS = pushTo(midS),  addMG = pushTo(midG);
  const addFS = pushTo(farS),  addFG = pushTo(farG);

  // ================================================================== LAYER 1: NEAR GROUND (1.0× descent speed!)
  // 1a. Outer earth apron surrounding W, E, S sides of the stone terrace (clean rectangular socket for the rising pillar!)
  const px0 = PLAY.x0 - 0.72, px1 = PLAY.x1 + 0.72;
  const pz1 = PLAY.z1 + 0.86;
  // West, East, and South hill aprons around the temple terrace (warm dark umber-ochre earth, never pure black!)
  addNS(-138, valleyY, zEdge - 0.2, px0, -0.08, 72, 0x5c4c3c, 0x705e4b);
  addNS(px1, valleyY, zEdge - 0.2, 138, -0.08, 72, 0x5c4c3c, 0x705e4b);
  addNS(px0, valleyY, pz1,         px1, -0.08, 72, 0x5c4c3c, 0x705e4b);
  // Broken cliff socket collar right around the stone terrace perimeter (visible sheared earth crater as terrace rises!)
  addNS(px0 - 1.8, -4.5, zEdge - 0.4, px0, 0.14, pz1 + 1.8, 0x4c3d32, 0x624e3f);
  addNS(px1, -4.5, zEdge - 0.4, px1 + 1.8, 0.14, pz1 + 1.8, 0x4c3d32, 0x624e3f);
  addNS(px0, -4.5, pz1, px1, 0.14, pz1 + 1.8, 0x4c3d32, 0x624e3f);
  // Sheared outer temple courtyard precinct walls & South Mountain Gate (山门) sitting on nearLayer outside the stone socket!
  // Kept below y=2.9m at z=pz1+2.2 so Phase-1 battle cam looks cleanly over them, while Liftoff (z=44) shows the south wall & gate torn away below the rising rock cliff!
  addNS(px1 + 1.4, -0.08, -14.0, px1 + 3.0, 2.35, -3.5, 0x625a4e, 0x7a7164);
  addNS(px1 + 1.2, 2.35, -14.2, px1 + 3.2, 2.75, -3.3, 0x4a5568, 0x64728a);
  addNS(px1 + 1.4, -0.08, 2.5, px1 + 3.0, 1.85, 12.2, 0x5c5346, 0x72695b);
  addNS(px0 - 3.0, -0.08, -12.0, px0 - 1.4, 2.25, 11.5, 0x5e5548, 0x766c5e);
  addNS(px0 - 3.2, 2.25, -12.2, px0 - 1.2, 2.65, 11.7, 0x4a5568, 0x64728a);
  // Sheared South Precinct Wall (west & east wings) + tile coping
  addNS(-15.5, -0.08, pz1 + 1.3, -4.6, 2.10, pz1 + 2.7, 0x8f826f, 0xa89b86);
  addNS(-15.7,  2.10, pz1 + 1.1, -4.4, 2.52, pz1 + 2.9, 0x4a5568, 0x64728a);
  addNS(  4.6, -0.08, pz1 + 1.3, 15.5, 1.95, pz1 + 2.7, 0x8a7d6a, 0xa29580);
  addNS(  4.4,  1.95, pz1 + 1.1, 15.7, 2.38, pz1 + 2.9, 0x4a5568, 0x64728a);
  // Sheared South Mountain Gate (山门) flanking twin Han gate piers & broken eave caps
  for (const gx of [-4.2, 4.2]) {
    addNS(gx - 1.25, -0.08, pz1 + 0.9, gx + 1.25, 2.65, pz1 + 3.2, 0x9c8e78, 0xb5a78f);
    addNS(gx - 1.45,  2.65, pz1 + 0.7, gx + 1.45, 3.05, pz1 + 3.4, 0x6b4a35, 0x855d42);
    addNS(gx - 1.65,  3.05, pz1 + 0.5, gx + 1.65, 3.48, pz1 + 3.6, 0x4a5568, 0x68758c);
  }
  // Broken timber lintel beam sheared across the west gate pier
  addNS(-4.8, 2.45, pz1 + 1.5, -0.8, 2.85, pz1 + 2.5, 0x6b4a35, 0x855d42);
  // Glowing cracked fissure glow right inside the torn socket lip (restrained amber-ember)
  addNG(px0 - 0.8, -0.12, zEdge - 0.2, px0 + 0.2, 0.16, pz1 + 0.8, 0xc2452e, 0xf08a3c);
  addNG(px1 - 0.2, -0.12, zEdge - 0.2, px1 + 0.8, 0.16, pz1 + 0.8, 0xc2452e, 0xf08a3c);
  addNG(px0 - 0.2, -0.12, pz1 - 0.2, px1 + 0.2, 0.16, pz1 + 0.8, 0xc2452e, 0xf08a3c);

  // 1b. Heavy weathered Han stone & rammed-earth bluff cliff wall dropping 6.8m down to the wheatfield valley!
  addNS(-62, valleyY, zEdge - 1.6, 62, -0.10, zEdge + 0.35, 0x5c5346, 0x766c5c);
  addNS(-62, valleyY, zEdge - 3.1, 62, -3.3,  zEdge - 1.6,  0x4b4338, 0x615749);
  for (let bx = -48; bx <= 48; bx += 6.0) {
    addNS(bx - 0.85, valleyY, zEdge - 3.5, bx + 0.85, -0.35, zEdge - 1.5, 0x685f52, 0x7e7464);
    addNS(bx - 1.15, valleyY, zEdge - 4.2, bx + 1.15, -3.7,  zEdge - 3.2, 0x4e463a, 0x62594b);
  }
  // Broken rear temple stone staircase descending into the valley
  for (let step = 0; step < 6; step++) {
    const sy1 = -0.5 - step * 1.05;
    const sz0 = zEdge - 1.6 - step * 1.15;
    addNS(-3.2, valleyY, sz0, 3.2, sy1, sz0 + 1.35, 0x655f55, 0x7c7569);
  }

  // 1c. Upper sheared compound walls (sit flush on top of the static knee-high terrace stubs in Phase 1, then drop cleanly with nearLayer!)
  // West & East outer backing brick walls (y = 0.77..2.15m)
  addNS(PLAY.x0 + 0.05, 0.77, PLAY.z0 + 2.2, PLAY.x0 + 0.62, 2.08, PLAY.z1 - 4.0, 0x625a4e, 0x7a7164);
  addNS(PLAY.x1 - 0.62, 0.77, PLAY.z0 + 2.2, PLAY.x1 - 0.05, 2.08, PLAY.z1 - 4.0, 0x625a4e, 0x7a7164);
  // Tile coping strips along the sheared upper walls
  addNS(PLAY.x0 - 0.08, 2.08, PLAY.z0 + 2.2, PLAY.x0 + 0.74, 2.26, PLAY.z1 - 4.0, 0x3b3a3e, 0x4e4d52);
  addNS(PLAY.x1 - 0.74, 2.08, PLAY.z0 + 2.2, PLAY.x1 + 0.08, 2.26, PLAY.z1 - 4.0, 0x3b3a3e, 0x4e4d52);

  // 1d. Small burnt peasant sheds tucked along the bluff base (small scale makes the wheatfield valley look vast!)
  const addSmallCottage = (
    destS: typeof addNS, destG: typeof addNG,
    cx: number, y0: number, cz: number, hw: number, hd: number, h: number,
    state: 'intact' | 'burning' | 'collapsed', haze: number,
  ) => {
    const wallC = gradeTier(state === 'intact' ? 0x5a4c3b : 0x2c221c, haze);
    const roofC = gradeTier(state === 'intact' ? 0x3a3634 : 0x1e1816, haze);
    const rimC  = gradeTier(0x7c3c18, haze);
    if (state === 'collapsed') {
      // Half-caved walls + slumped tile pile + glowing embers
      destS(cx - hw, y0, cz - hd, cx + hw * 0.4, y0 + h * 0.55, cz - hd + 0.5, wallC, roofC);
      destS(cx - hw, y0, cz - hd, cx - hw + 0.5, y0 + h * 0.45, cz + hd * 0.5, wallC, roofC);
      destS(cx - hw * 0.3, y0, cz - hd * 0.4, cx + hw, y0 + h * 0.32, cz + hd, roofC, wallC);
      destG(cx - hw * 0.2, y0 + 0.08, cz - hd * 0.2, cx + hw * 0.6, y0 + 0.34, cz + hd * 0.4, 0xc84608, 0xf27a12);
      return;
    }
    destS(cx - hw, y0, cz - hd, cx + hw, y0 + h, cz + hd, wallC, wallC);
    destS(cx - hw - 0.4, y0 + h, cz - hd - 0.4, cx + hw + 0.4, y0 + h + 0.65, cz + hd + 0.4, roofC, state === 'burning' ? rimC : roofC);
    destS(cx - hw * 0.55, y0 + h + 0.65, cz - hd * 0.55, cx + hw * 0.55, y0 + h + 1.25, cz + hd * 0.55, roofC, roofC);
    if (state === 'burning') {
      destG(cx - hw * 0.5, y0 + h + 0.45, cz - hd * 0.3, cx + hw * 0.4, y0 + h + 1.35, cz + hd * 0.3, 0xe8640e, 0xffc838);
      destG(cx - hw * 0.3, y0 + 0.3, cz + hd - 0.05, cx + hw * 0.3, y0 + h * 0.65, cz + hd + 0.12, 0xd8520a, 0xff981c);
    }
  };
  addSmallCottage(addNS, addNG, -28.0, valleyY + 0.15, -24.5, 3.2, 2.0, 2.2, 'burning', 0);
  addSmallCottage(addNS, addNG,  29.0, valleyY + 0.15, -25.2, 3.4, 2.1, 2.3, 'collapsed', 0);
  addSmallCottage(addNS, addNG, -36.5, valleyY + 0.15, -27.5, 2.4, 1.7, 1.8, 'intact', 0.04);

  // ================================================================== LAYER 2: MID WHEATFIELD SEA & SCALE LANDMARKS (0.90× speed -> drops 190m+!)
  // Vast valley floor base extending to z = -390, x = ±320 so Hero Hold lower-right crater is 100% filled with warm dark umber burned ground (#2e2420 -> #46332a)!
  addMS(-300, valleyY - 2.2, -390, 340, valleyY, 110, 0x42302a, 0x523b33);

  // Muted ochre-gold unburned wheat (#b8923e / #d1aa52 post-ACES — NEVER harsh lemon yellow!)
  const wheatTops = [0xb68f40, 0xc49c4c, 0xac863a, 0xbe9646, 0xb28b3e];
  const wheatSides = [0x826430, 0x765a2c, 0x8c6c34, 0x6e5328];

  interface SwathSpec {
    zSouth: number;
    zNorth: number;
    burnt: boolean;
    xMin: number;
    xMax: number;
    haze: number;
    ridgePitch: number;
    ridgeW: number;
  }

  // Alternating vast swaths of golden autumn wheat & scorched black fire-scars (split unevenly E/W so 190m aerial view looks like an authentic wildfire map!)
  const swaths: ReadonlyArray<SwathSpec> = [
    // Band 0 (-22..-31): golden wheat below the bluff
    { zSouth: -22.5, zNorth: -30.5, burnt: false, xMin: -120, xMax: 120, haze: 0.00, ridgePitch: 2.4, ridgeW: 1.5 },
    // Band 1 (-31..-45): west half burnt behind Fire Line 0, east half still golden ahead of Fire Line 1!
    { zSouth: -31.8, zNorth: -44.8, burnt: true,  xMin: -135, xMax:  24, haze: 0.04, ridgePitch: 2.8, ridgeW: 1.6 },
    { zSouth: -31.8, zNorth: -44.8, burnt: false, xMin:  26, xMax: 145, haze: 0.04, ridgePitch: 2.8, ridgeW: 1.7 },
    // Band 2 (-45..-63): west half golden ahead of Fire Line 2, east half huge scorched black burn behind Fire Line 1!
    { zSouth: -46.0, zNorth: -62.5, burnt: false, xMin: -155, xMax: -22, haze: 0.08, ridgePitch: 3.2, ridgeW: 1.9 },
    { zSouth: -46.0, zNorth: -62.5, burnt: true,  xMin: -20, xMax: 160, haze: 0.08, ridgePitch: 3.2, ridgeW: 1.8 },
    // Band 3 (-64..-83): west-center massive scorched scar behind Fire Line 2, east golden sea ahead of Fire Line 3!
    { zSouth: -64.0, zNorth: -82.5, burnt: true,  xMin: -175, xMax:  44, haze: 0.12, ridgePitch: 3.8, ridgeW: 2.2 },
    { zSouth: -64.0, zNorth: -82.5, burnt: false, xMin:  46, xMax: 180, haze: 0.12, ridgePitch: 3.8, ridgeW: 2.3 },
    // Band 4 (-84..-107): west golden expanse, east scorched plain
    { zSouth: -84.0, zNorth: -106.5, burnt: false, xMin: -195, xMax: -32, haze: 0.16, ridgePitch: 4.6, ridgeW: 2.8 },
    { zSouth: -84.0, zNorth: -106.5, burnt: true,  xMin: -30, xMax: 198, haze: 0.16, ridgePitch: 4.6, ridgeW: 2.6 },
    // Band 5 (-108..-137): west scorched sea, east bright golden wheat sea!
    { zSouth: -108.0, zNorth: -136.5, burnt: true,  xMin: -215, xMax:  28, haze: 0.21, ridgePitch: 5.8, ridgeW: 3.4 },
    { zSouth: -108.0, zNorth: -136.5, burnt: false, xMin:  30, xMax: 215, haze: 0.21, ridgePitch: 5.8, ridgeW: 3.6 },
    // Band 6 (-138..-172): vast distant wheat & burn patchwork reaching the foothills!
    { zSouth: -138.0, zNorth: -171.0, burnt: false, xMin: -225, xMax: -12, haze: 0.26, ridgePitch: 7.2, ridgeW: 4.4 },
    { zSouth: -138.0, zNorth: -171.0, burnt: true,  xMin: -10, xMax: 225, haze: 0.26, ridgePitch: 7.2, ridgeW: 4.2 },
    // Band 7 (-172..-206): far smoldering plain before mountain ridges
    { zSouth: -172.0, zNorth: -206.0, burnt: true,  xMin: -232, xMax: 232, haze: 0.30, ridgePitch: 9.0, ridgeW: 5.2 },
  ];

  for (let si = 0; si < swaths.length; si++) {
    const sw = swaths[si];
    // Warm dark umber burned soil (#2e2420 -> #46332a post-ACES) vs muted ochre-brown unburned furrow soil!
    const soilSide = sw.burnt ? gradeTier(0x3a2b24, sw.haze) : gradeTier(0x523e2a, sw.haze);
    const soilTop  = sw.burnt ? gradeTier(0x4c372d, sw.haze) : gradeTier(0x644c32, sw.haze);
    addMS(sw.xMin, valleyY - 0.1, sw.zNorth - 0.6, sw.xMax, valleyY + 0.18, sw.zSouth + 0.6, soilSide, soilTop);

    let ri = 0;
    for (let zc = sw.zSouth - sw.ridgeW * 0.55; zc >= sw.zNorth + sw.ridgeW * 0.45; zc -= sw.ridgePitch, ri++) {
      const spanLen = si <= 2 ? 22.0 : 32.0;
      const xOff = (ri & 1) ? 7.5 : -4.0;
      for (let x0 = sw.xMin + xOff; x0 < sw.xMax; x0 += spanLen) {
        const ax0 = Math.max(sw.xMin, x0);
        const ax1 = Math.min(sw.xMax, x0 + spanLen - 0.35);
        if (ax1 - ax0 < 5.0) continue;
        if (si === 0 && zc > -26.5 && ax0 < 4.5 && ax1 > -4.5) continue;

        const xm = (ax0 + ax1) * 0.5;
        const r0 = hash(seed, si * 73 + ri * 17 + Math.round(xm), 29);
        const r1 = hash(seed, si * 41 + ri * 23 + Math.round(xm), 53);
        const elev = swellY(xm, zc);
        const z0 = zc - sw.ridgeW * 0.5;
        const z1 = zc + sw.ridgeW * 0.5;

        if (!sw.burnt) {
          const cropH = 0.78 + r0 * 0.56 + (ri % 3 === 1 ? 0.18 : 0);
          const yTop = valleyY + 0.18 + elev + cropH;
          const topC = gradeTier(wheatTops[Math.floor(r1 * wheatTops.length)], sw.haze);
          const sideC = gradeTier(wheatSides[Math.floor(r0 * wheatSides.length)], sw.haze);
          addMS(ax0, valleyY + 0.12, z0, ax1, yTop, z1, sideC, topC);
        } else {
          const stubH = 0.20 + r0 * 0.24;
          const yTop = valleyY + 0.16 + elev * 0.5 + stubH;
          const ashSide = gradeTier(r0 > 0.5 ? 0x3e2e27 : 0x48352c, sw.haze);
          const ashTop = gradeTier(r1 > 0.5 ? 0x503b31 : 0x443229, sw.haze);
          addMS(ax0, valleyY + 0.10, z0, ax1, yTop, z1, ashSide, ashTop);
          // Delicate glowing ember seams (#c2452e -> #f08a3c) tucked inside the warm dark-umber scorched plain!
          if (r0 > 0.62 && Math.abs(xm) < 130) {
            const ex = ax0 + (ax1 - ax0) * (0.2 + r1 * 0.6);
            const ew = 1.4 + r0 * 2.0;
            const colLow = r1 > 0.5 ? 0xb43e2a : 0xc2452e;
            const colHi  = r1 > 0.5 ? 0xdc6e34 : 0xea8238;
            addMG(ex - ew * 0.5, yTop - 0.02, zc - 0.22, ex + ew * 0.5, yTop + 0.16, zc + 0.22, colLow, colHi);
          }
        }
      }
    }
  }

  // Crisp THIN 3-band glowing wildfire lines (small bright area, large warm dark-umber area — reads like real wildfire at night!):
  //   Ember trailing #c2452e -> Amber outer #f08a3c -> Narrow gold core #ffd27a!
  for (let li = 0; li < TEMPLE_FIRE_LINES.length; li++) {
    const line = TEMPLE_FIRE_LINES[li];
    const segW = li >= 4 ? 12.0 : 8.0;
    const d = line.advanceDir;
    const wMul = li >= 4 ? 0.92 : 0.68;
    for (let x = line.xMin; x < line.xMax; x += segW) {
      const xm = x + segW * 0.5;
      const zc = fireLineZ(line, xm);
      const y0 = line.y - 0.14 + swellY(xm, zc) * 0.4;
      // Ember trailing edge (#c2452e)
      addMG(x, y0, zc - d * 2.4 * wMul, x + segW + 0.15, y0 + 0.22, zc - d * 0.65 * wMul, 0xa83a26, 0xc2452e);
      // Warm amber outer band (#f08a3c)
      addMG(x, y0 + 0.06, zc - d * 0.72 * wMul, x + segW + 0.15, y0 + 0.36, zc + d * 0.32 * wMul, 0xde7a34, 0xf08a3c);
      // Very thin luminous gold leading core (#ffd27a)
      addMG(x + 0.6, y0 + 0.14, zc + d * 0.12 * wMul, x + segW - 0.6, y0 + 0.48, zc + d * 0.78 * wMul, 0xf6c468, 0xffd27a);
    }
  }
  // Additional thin glowing wildfire veins curving beneath & deep behind the lower-right Hero Hold crater (x = -120..+310, z = -340..+65)
  for (const [fx0, fx1, fz, fd] of [
    [-115, 290, -18,  1],
    [  18, 300,  -2, -1],
    [-125, -24,  12, -1],
    [  24, 300,  18,  1],
    [ -40, 290,  42, -1],
    [  10, 310, -225,  1],
    [  20, 310, -262, -1],
    [  15, 310, -305,  1],
    [  30, 310, -345, -1],
  ] as const) {
    for (let x = fx0; x < fx1; x += 14) {
      const zc = fz + Math.sin(x * 0.052 + fz * 0.1) * 5.8;
      addMG(x, valleyY + 0.04, zc - fd * 1.6, x + 14.2, valleyY + 0.24, zc - fd * 0.35, 0xae3e2c, 0xc84830);
      addMG(x, valleyY + 0.08, zc - fd * 0.48, x + 14.2, valleyY + 0.36, zc + fd * 0.48, 0xe47e36, 0xf28e3e);
      addMG(x + 1.0, valleyY + 0.16, zc + fd * 0.15, x + 13.0, valleyY + 0.48, zc + fd * 0.78, 0xf8c86c, 0xffd27a);
    }
  }

  // Scale reference landmarks scattered across the burning wheatfield sea (SMALL villages, watchtowers, windmills!)
  // 1) Small peasant hamlets (some burning, some collapsed, some intact!)
  addSmallCottage(addMS, addMG, -44, valleyY + 0.18, -40, 2.6, 1.7, 1.9, 'burning', 0.08);
  addSmallCottage(addMS, addMG, -37, valleyY + 0.18, -42, 2.2, 1.5, 1.7, 'collapsed', 0.08);
  addSmallCottage(addMS, addMG,  36, valleyY + 0.18, -50, 2.8, 1.8, 2.0, 'burning', 0.13);
  addSmallCottage(addMS, addMG,  43, valleyY + 0.18, -52, 2.3, 1.6, 1.7, 'intact', 0.14);
  addSmallCottage(addMS, addMG, -16, valleyY + 0.18, -68, 2.9, 1.9, 2.1, 'burning', 0.20);
  addSmallCottage(addMS, addMG, -64, valleyY + 0.18, -74, 3.0, 2.0, 2.2, 'collapsed', 0.22);
  addSmallCottage(addMS, addMG,  62, valleyY + 0.18, -82, 3.2, 2.0, 2.2, 'burning', 0.26);

  // 2) Small wooden Han watchtowers (望楼 — tiny silhouettes that make the field scale monumental!)
  const addWatchtower = (cx: number, cz: number, h: number, burning: boolean, collapsed: boolean, haze: number) => {
    const y0 = valleyY + 0.18;
    const body = gradeTier(burning || collapsed ? 0x261e1a : 0x42352a, haze);
    const roof = gradeTier(0x282426, haze);
    if (collapsed) {
      // Snapped tower stump + fallen upper timber cage beside it
      addMS(cx - 1.2, y0, cz - 1.2, cx + 1.2, y0 + h * 0.42, cz + 1.2, body, body);
      addMS(cx + 1.4, y0, cz - 1.0, cx + 1.4 + h * 0.55, y0 + 1.5, cz + 1.0, body, roof);
      addMG(cx + 0.6, y0 + 0.2, cz - 0.6, cx + 2.8, y0 + 0.9, cz + 0.6, 0xd8500a, 0xff981c);
      return;
    }
    addMS(cx - 1.1, y0, cz - 1.1, cx + 1.1, y0 + h, cz + 1.1, body, body);
    addMS(cx - 1.8, y0 + h, cz - 1.8, cx + 1.8, y0 + h + 0.9, cz + 1.8, body, roof);
    addMS(cx - 1.2, y0 + h + 0.9, cz - 1.2, cx + 1.2, y0 + h + 1.7, cz + 1.2, roof, roof);
    if (burning) {
      addMG(cx - 1.3, y0 + h + 0.5, cz - 1.3, cx + 1.3, y0 + h + 1.9, cz + 1.3, 0xe8640e, 0xffd040);
    }
  };
  addWatchtower(-22, -47, 5.4, true, false, 0.10);
  addWatchtower( 16, -63, 6.0, false, true, 0.18);
  addWatchtower( 52, -72, 6.4, true, false, 0.22);
  addWatchtower(-54, -88, 6.8, false, false, 0.28);

  // 3) Small wooden windmills (风车 — orthogonal voxel towers with crisp cross-blades!)
  const addWindmill = (cx: number, cz: number, burning: boolean, haze: number) => {
    const y0 = valleyY + 0.18;
    const base = gradeTier(burning ? 0x261e1a : 0x544434, haze);
    const sail = gradeTier(burning ? 0x3a2418 : 0xb89c68, haze);
    addMS(cx - 1.2, y0, cz - 1.2, cx + 1.2, y0 + 4.4, cz + 1.2, base, base);
    addMS(cx - 0.9, y0 + 4.4, cz - 0.9, cx + 0.9, y0 + 5.6, cz + 0.9, base, base);
    // Crisp orthogonal voxel windmill cross-sails (vertical + horizontal blades, ZERO diagonals!)
    addMS(cx - 0.28, y0 + 2.2, cz + 1.2, cx + 0.28, y0 + 7.4, cz + 1.5, sail, sail);
    addMS(cx - 2.6, y0 + 4.5, cz + 1.2, cx + 2.6, y0 + 5.1, cz + 1.5, sail, sail);
    if (burning) {
      addMG(cx - 0.9, y0 + 4.6, cz + 0.8, cx + 1.2, y0 + 6.4, cz + 1.6, 0xee6c10, 0xffd444);
    }
  };
  addWindmill( 26, -37, false, 0.06);
  addWindmill(-34, -64, true,  0.19);
  addWindmill(  6, -86, false, 0.27);

  // 4) Mid-ground stepped loess hills & cool slate-indigo cypress belts (farther = cooler & lighter!)
  const hillSide = gradeTier(0x4a4256, 0.34);
  const hillTop  = gradeTier(0x5e566e, 0.34);
  const treeC    = gradeTier(0x363a52, 0.36);
  const hills: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-195, -205, 48, 16, 15.0],
    [-112, -212, 46, 16, 17.5],
    [ -28, -216, 44, 15, 13.5],
    [  58, -212, 48, 16, 18.5],
    [ 148, -206, 50, 16, 16.0],
  ];
  for (const [hx, hz, hw, hd, hh] of hills) {
    addMS(hx - hw, valleyY, hz - hd, hx + hw, valleyY + hh * 0.55, hz + hd, hillSide, hillTop);
    addMS(hx - hw * 0.68, valleyY + hh * 0.55, hz - hd * 0.72, hx + hw * 0.68, valleyY + hh, hz + hd * 0.72, hillSide, hillTop);
    // Dark forest belt along the foothill ridge
    for (let tx = hx - hw + 8; tx <= hx + hw - 8; tx += 12.0) {
      const th = 4.2 + hash(Math.round(tx), Math.round(hz), seed) * 3.2;
      addMS(tx - 2.8, valleyY + hh * 0.52, hz + hd - 4.5, tx + 2.8, valleyY + hh * 0.52 + th, hz + hd + 1.5, treeC, treeC);
    }
  }

  // ================================================================== LAYER 3: FAR HORIZON MOUNTAINS & STEPPED FIRE-LIT LOW CLOUDS (0.52× speed!)
  const farBaseY = valleyY - 2.5;
  // Farther = lighter & cooler true indigo-violet (compensated for Dunhuang teal shift!)
  const mtnSide = gradeTier(0x4b4278, 0.45, true);
  const mtnTop  = gradeTier(0x645a98, 0.45, true);
  // Wide stepped distant mountain silhouettes wrapping NW -> N -> NE (wide flat mesas & tall peaks, zero diagonal stairs!)
  const peaks: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-230, -225, 58, 18, 36],
    [-145, -238, 56, 18, 48],
    [ -60, -244, 52, 18, 34],
    [  24, -246, 58, 18, 52],
    [ 114, -238, 54, 18, 42],
    [ 204, -225, 58, 18, 38],
    [-232, -110, 24, 72, 30],
    [ 232, -110, 24, 72, 30],
  ];
  for (const [px, pz, hw, hd, ph] of peaks) {
    addFS(px - hw, farBaseY, pz - hd, px + hw, farBaseY + ph * 0.5, pz + hd, mtnSide, mtnTop);
    addFS(px - hw * 0.62, farBaseY + ph * 0.5, pz - hd * 0.7, px + hw * 0.62, farBaseY + ph * 0.82, pz + hd * 0.7, mtnSide, mtnTop);
    addFS(px - hw * 0.30, farBaseY + ph * 0.82, pz - hd * 0.45, px + hw * 0.30, farBaseY + ph, pz + hd * 0.45, mtnSide, mtnTop);
  }

  // Thin far horizon burning veins (restrained amber-ember, NOT thick neon red stripes!)
  addFG(-220, valleyY + 0.25, -185.0, 220, valleyY + 1.15, -183.4, 0xb8462c, 0xe07c38);
  addFG(-225, valleyY + 0.35, -203.0, 225, valleyY + 1.25, -201.4, 0xa83c28, 0xc86434);
  // Multi-tier fire-lit low cloud shelves suspended between the smoke plumes (2-step muted amber-rose #b9714e -> #d99a5b underneath slate-violet body!)
  const lowClouds: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-115, 11.5, -155, 34, 2.8],
    [ -24, 13.0, -172, 38, 3.0],
    [  68, 12.2, -162, 36, 2.8],
    [ 152, 11.8, -178, 34, 2.6],
  ];
  for (const [cx, cy, cz, hw, hh] of lowClouds) {
    addFS(cx - hw, cy + 0.4, cz - 6, cx + hw, cy + hh * 0.65, cz + 6, 0x524880, 0x7268a4);
    addFS(cx - hw * 0.72, cy + hh * 0.65, cz - 4.5, cx + hw * 0.72, cy + hh * 1.15, cz + 4.5, 0x645a96, 0x867cb8);
    addFG(cx - hw * 0.92, cy - 0.10, cz - 5.2, cx + hw * 0.92, cy + 0.45, cz + 5.2, 0x865062, 0xb26a56);
    addFG(cx - hw * 0.68, cy - 0.45, cz - 3.8, cx + hw * 0.68, cy - 0.05, cz + 3.8, 0xb66d50, 0xd4925c);
  }

  // ================================================================== Attach 3 Parallax Groups (ONLY 6 draw calls total!)
  c.add(buildLayerGroup('templeVistaNear', nearS, nearG));
  c.add(buildLayerGroup('templeVistaMid',  midS,  midG));
  c.add(buildLayerGroup('templeVistaFar',  farS,  farG));
}
