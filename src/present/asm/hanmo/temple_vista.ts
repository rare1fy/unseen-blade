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

/** Five staggered multi-zone fire fronts across the vast wheatfield sea (different locations & widths so aerial view reads as a living fire map!). */
export const TEMPLE_FIRE_LINES: ReadonlyArray<TempleFireLineSpec> = [
  { z: -31.5, y: TEMPLE_VALLEY_Y + 0.34, xMin: -54, xMax:  24, step: 4.2, hMin: 2.8, hMax: 4.2, w: 3.8, d: 1.3, n: 12, wavePhase: 0.4, advanceDir: 1 },
  { z: -44.5, y: TEMPLE_VALLEY_Y + 0.24, xMin: -28, xMax:  66, step: 4.6, hMin: 3.2, hMax: 4.8, w: 4.4, d: 1.4, n: 12, wavePhase: 2.1, advanceDir: -1 },
  { z: -60.0, y: TEMPLE_VALLEY_Y + 0.14, xMin: -82, xMax:  42, step: 5.4, hMin: 3.8, hMax: 5.6, w: 5.0, d: 1.6, n: 10, wavePhase: 3.7, advanceDir: 1 },
  { z: -78.0, y: TEMPLE_VALLEY_Y + 0.06, xMin: -46, xMax:  96, step: 6.2, hMin: 4.4, hMax: 6.2, w: 5.6, d: 1.8, n: 10, wavePhase: 5.1, advanceDir: -1 },
  { z: -98.0, y: TEMPLE_VALLEY_Y + 0.00, xMin: -108, xMax: 108, step: 7.4, hMin: 4.8, hMax: 6.8, w: 6.4, d: 2.0, n: 9, wavePhase: 1.4, advanceDir: 1 },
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
// Stepped atmospheric dusk-storm horizon tint (NO smooth fog planes!)
const TINT_MID = new THREE.Color(0x9a562c);
const TINT_FAR = new THREE.Color(0x52363c);

function gradeTier(hex: number, t: number, far = false): number {
  tmpC.setHex(hex).lerp(far ? TINT_FAR : TINT_MID, Math.max(0, Math.min(0.75, t)));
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
  c.earthHole?.(-140, -165, 140, PLAY.z1 + 26);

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
  // West, East, and South hill aprons around the temple terrace
  addNS(-92, valleyY, zEdge - 0.2, px0, -0.08, 42, 0x524838, 0x675b48);
  addNS(px1, valleyY, zEdge - 0.2,  92, -0.08, 42, 0x524838, 0x675b48);
  addNS(px0, valleyY, pz1,         px1, -0.08, 42, 0x524838, 0x675b48);
  // Broken cliff socket collar right around the stone terrace perimeter (visible sheared earth crater as terrace rises!)
  addNS(px0 - 1.2, -2.4, zEdge - 0.4, px0, 0.02, pz1 + 1.2, 0x3b3328, 0x4e4436);
  addNS(px1, -2.4, zEdge - 0.4, px1 + 1.2, 0.02, pz1 + 1.2, 0x3b3328, 0x4e4436);
  addNS(px0, -2.4, pz1, px1, 0.02, pz1 + 1.2, 0x3b3328, 0x4e4436);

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

  // ================================================================== LAYER 2: MID WHEATFIELD SEA & SCALE LANDMARKS (0.72× speed!)
  // Sweeping valley floor base reaching all the way to the distant mountain foothills (x = ±148, z = -150..+15)
  addMS(-152, valleyY - 1.8, -155, 152, valleyY, 18, 0x1e1611, 0x261c14);

  const wheatTops = [0xdba530, 0xcd9626, 0xe4b23c, 0xc08a22, 0xd49c2a];
  const wheatSides = [0x926518, 0x845a14, 0x9c6e1c, 0x7a5212];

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

  // Alternating vast swaths of golden autumn wheat & scorched black fire-scars (split unevenly E/W so aerial view looks organic, NOT uniform stripes!)
  const swaths: ReadonlyArray<SwathSpec> = [
    // Band 0 (-22..-31): golden wheat below the bluff
    { zSouth: -22.5, zNorth: -30.5, burnt: false, xMin: -78, xMax:  78, haze: 0.00, ridgePitch: 2.1, ridgeW: 1.4 },
    // Band 1 (-31..-44): west half burnt behind Fire Line 0, east half still golden ahead of Fire Line 1!
    { zSouth: -31.8, zNorth: -43.5, burnt: true,  xMin: -82, xMax:  18, haze: 0.05, ridgePitch: 2.3, ridgeW: 1.3 },
    { zSouth: -31.8, zNorth: -43.5, burnt: false, xMin:  20, xMax:  86, haze: 0.05, ridgePitch: 2.2, ridgeW: 1.45 },
    // Band 2 (-44..-59): west half golden ahead of Fire Line 2, east half huge scorched black burn behind Fire Line 1!
    { zSouth: -45.0, zNorth: -58.8, burnt: false, xMin: -96, xMax: -16, haze: 0.11, ridgePitch: 2.5, ridgeW: 1.6 },
    { zSouth: -45.0, zNorth: -58.8, burnt: true,  xMin: -14, xMax:  98, haze: 0.11, ridgePitch: 2.5, ridgeW: 1.45 },
    // Band 3 (-60..-77): west-center massive scorched scar behind Fire Line 2, east golden sea ahead of Fire Line 3!
    { zSouth: -60.5, zNorth: -76.8, burnt: true,  xMin: -108, xMax:  34, haze: 0.18, ridgePitch: 2.8, ridgeW: 1.65 },
    { zSouth: -60.5, zNorth: -76.8, burnt: false, xMin:  36, xMax: 112, haze: 0.18, ridgePitch: 2.8, ridgeW: 1.8 },
    // Band 4 (-78..-97): west golden expanse, east scorched plain
    { zSouth: -78.5, zNorth: -96.5, burnt: false, xMin: -118, xMax: -22, haze: 0.25, ridgePitch: 3.3, ridgeW: 2.1 },
    { zSouth: -78.5, zNorth: -96.5, burnt: true,  xMin: -20, xMax: 122, haze: 0.25, ridgePitch: 3.3, ridgeW: 1.9 },
    // Band 5 (-98..-122): far vast scorched & smoldering plain leading into mid-ground hills!
    { zSouth: -98.5, zNorth: -120.0, burnt: true, xMin: -132, xMax: 132, haze: 0.34, ridgePitch: 4.2, ridgeW: 2.5 },
  ];

  for (let si = 0; si < swaths.length; si++) {
    const sw = swaths[si];
    const soilSide = sw.burnt ? gradeTier(0x16110e, sw.haze) : gradeTier(0x3a2a14, sw.haze);
    const soilTop  = sw.burnt ? gradeTier(0x1d1612, sw.haze) : gradeTier(0x4a3518, sw.haze);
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
          const ashSide = gradeTier(r0 > 0.5 ? 0x1b1512 : 0x221a16, sw.haze);
          const ashTop = gradeTier(r1 > 0.5 ? 0x261e19 : 0x1e1713, sw.haze);
          addMS(ax0, valleyY + 0.10, z0, ax1, yTop, z1, ashSide, ashTop);
          // Chunky glowing ember seams left behind in the charred plain
          if (r0 > 0.52 && Math.abs(xm) < 110) {
            const ex = ax0 + (ax1 - ax0) * (0.2 + r1 * 0.6);
            const ew = 1.6 + r0 * 2.4;
            const colLow = r1 > 0.5 ? 0xb83804 : 0xd65406;
            const colHi  = r1 > 0.5 ? 0xe86c0a : 0xff9818;
            addMG(ex - ew * 0.5, yTop - 0.02, zc - 0.30, ex + ew * 0.5, yTop + 0.18, zc + 0.30, colLow, colHi);
          }
        }
      }
    }
  }

  // Glowing 3-band ember trenches under all 5 advancing fire fronts (bright yellow-white front + vivid orange + dark red!)
  for (let li = 0; li < TEMPLE_FIRE_LINES.length; li++) {
    const line = TEMPLE_FIRE_LINES[li];
    const segW = 7.5;
    const d = line.advanceDir;
    for (let x = line.xMin; x < line.xMax; x += segW) {
      const xm = x + segW * 0.5;
      const zc = fireLineZ(line, xm);
      const y0 = line.y - 0.14 + swellY(xm, zc) * 0.4;
      // Dark red trailing band
      addMG(x, y0, zc - d * 2.4, x + segW + 0.15, y0 + 0.24, zc - d * 0.9, 0x8e2206, 0xb83408);
      // Vivid orange core band
      addMG(x, y0 + 0.05, zc - d * 1.1, x + segW + 0.15, y0 + 0.36, zc + d * 0.3, 0xe8680e, 0xff981c);
      // Bright yellow-white advancing leading front!
      addMG(x + 0.4, y0 + 0.12, zc + d * 0.1, x + segW - 0.4, y0 + 0.46, zc + d * 0.85, 0xffe468, 0xfff8c8);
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

  // 4) Mid-ground stepped loess hills & dark cypress/pine forest belts (z = -114 .. -142m, crisp tonal separation!)
  const hillSide = gradeTier(0x3a2c24, 0.36);
  const hillTop  = gradeTier(0x4c3a2e, 0.36);
  const treeC    = gradeTier(0x202622, 0.38);
  const hills: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-118, -124, 34, 14, 11.5],
    [ -64, -128, 30, 14, 13.5],
    [ -12, -132, 28, 13, 10.0],
    [  44, -128, 34, 15, 14.5],
    [ 104, -122, 36, 15, 12.5],
  ];
  for (const [hx, hz, hw, hd, hh] of hills) {
    addMS(hx - hw, valleyY, hz - hd, hx + hw, valleyY + hh * 0.55, hz + hd, hillSide, hillTop);
    addMS(hx - hw * 0.68, valleyY + hh * 0.55, hz - hd * 0.72, hx + hw * 0.68, valleyY + hh, hz + hd * 0.72, hillSide, hillTop);
    // Dark forest belt along the foothill ridge
    for (let tx = hx - hw + 6; tx <= hx + hw - 6; tx += 8.5) {
      const th = 3.2 + hash(Math.round(tx), Math.round(hz), seed) * 2.8;
      addMS(tx - 2.2, valleyY + hh * 0.52, hz + hd - 4.0, tx + 2.2, valleyY + hh * 0.52 + th, hz + hd + 1.0, treeC, treeC);
    }
  }

  // ================================================================== LAYER 3: FAR HORIZON MOUNTAINS & FIRE-LIT LOW CLOUDS (0.36× speed!)
  const farBaseY = valleyY - 2.0;
  const mtnSide = gradeTier(0x282028, 0.60, true);
  const mtnTop  = gradeTier(0x382c36, 0.60, true);
  // Wide stepped distant mountain silhouettes wrapping NW -> N -> NE (wide flat mesas & tall peaks, zero diagonal stairs!)
  const peaks: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-160, -158, 44, 16, 28],
    [-108, -166, 40, 16, 36],
    [ -52, -172, 36, 16, 26],
    [   8, -175, 42, 16, 38],
    [  72, -168, 38, 16, 32],
    [ 132, -160, 44, 16, 30],
    [-156,  -88, 20, 46, 24],
    [ 156,  -88, 20, 46, 24],
  ];
  for (const [px, pz, hw, hd, ph] of peaks) {
    addFS(px - hw, farBaseY, pz - hd, px + hw, farBaseY + ph * 0.5, pz + hd, mtnSide, mtnTop);
    addFS(px - hw * 0.62, farBaseY + ph * 0.5, pz - hd * 0.7, px + hw * 0.62, farBaseY + ph * 0.82, pz + hd * 0.7, mtnSide, mtnTop);
    addFS(px - hw * 0.30, farBaseY + ph * 0.82, pz - hd * 0.45, px + hw * 0.30, farBaseY + ph, pz + hd * 0.45, mtnSide, mtnTop);
  }

  // Far horizon burning ribbons & fire-lit low storm cloud bands hovering over the inferno plain!
  addFG(-135, valleyY + 0.15, -106.0, 135, valleyY + 1.25, -104.2, 0xc44808, 0xee7812);
  addFG(-145, valleyY + 0.30, -118.0, 145, valleyY + 1.55, -116.0, 0xb43a08, 0xdc6210);
  // Fire-lit low cloud shelves suspended between the smoke plumes (undersides glowing amber-red!)
  const lowClouds: ReadonlyArray<readonly [number, number, number, number, number]> = [
    [-72,  6.5, -92, 24, 2.2],
    [-18,  8.0, -104, 28, 2.4],
    [ 46,  7.2, -96, 26, 2.2],
    [ 98,  6.8, -112, 24, 2.0],
  ];
  for (const [cx, cy, cz, hw, hh] of lowClouds) {
    addFS(cx - hw, cy, cz - 6, cx + hw, cy + hh, cz + 6, 0x2c2024, 0x382a30);
    addFG(cx - hw * 0.85, cy - 0.55, cz - 4.5, cx + hw * 0.85, cy + 0.15, cz + 4.5, 0xb84614, 0xd85c18);
  }

  // ================================================================== Attach 3 Parallax Groups (ONLY 6 draw calls total!)
  c.add(buildLayerGroup('templeVistaNear', nearS, nearG));
  c.add(buildLayerGroup('templeVistaMid',  midS,  midG));
  c.add(buildLayerGroup('templeVistaFar',  farS,  farG));
}
