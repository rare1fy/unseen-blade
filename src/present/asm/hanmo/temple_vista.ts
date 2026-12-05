// 黄巾破庙（hj_boss_temple / hj_temple）北侧高台悬崖与烧着的麦田远景（V2 返工精修）：
//   纯体素大块面 + 与 TempleSetpiece 中的 Blaze 像素火线精准对齐（仅 2 个静态网格 / 2 draw calls，WebGL1 兼容）：
//   1. 近层（台下 0～16 m）：6.8 m 破庙夯土青石悬崖护坡、断石阶、两侧焦黑残农舍
//   2. 中层（16～66 m）：成片的起伏金黄麦垄（长条麦垄 + 清晰深色垄沟 + 高低起伏，彻底去掉台板感），
//      与四道横推火线交错：火线前是还没烧到的金黄麦垄，火线后是烧过的焦黑茬地与零星余烬条
//   3. 远层（66～96 m）：暗剪影残村、望楼与天边数道红橙横带火线，无缝衔接 farHorizon 黄昏天际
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
}

export const TEMPLE_VALLEY_Y = -6.8;

/** Four staggered horizontal wind-swept fire fronts shared between wheatfield terrain (temple_vista) & Blaze pixel flames (templeSetpiece). */
export const TEMPLE_FIRE_LINES: ReadonlyArray<TempleFireLineSpec> = [
  { z: -31.2, y: TEMPLE_VALLEY_Y + 0.36, xMin: -44, xMax: 44, step: 3.3, hMin: 2.8, hMax: 4.1, w: 3.6, d: 1.2, n: 14, wavePhase: 0.4 },
  { z: -44.2, y: TEMPLE_VALLEY_Y + 0.24, xMin: -54, xMax: 54, step: 3.9, hMin: 3.4, hMax: 4.9, w: 4.2, d: 1.4, n: 14, wavePhase: 2.1 },
  { z: -58.2, y: TEMPLE_VALLEY_Y + 0.14, xMin: -64, xMax: 64, step: 4.8, hMin: 4.0, hMax: 5.7, w: 4.8, d: 1.7, n: 12, wavePhase: 3.9 },
  { z: -72.2, y: TEMPLE_VALLEY_Y + 0.04, xMin: -72, xMax: 72, step: 5.8, hMin: 4.6, hMax: 6.3, w: 5.6, d: 1.9, n: 12, wavePhase: 5.2 },
];

export function fireLineZ(line: TempleFireLineSpec, x: number): number {
  return line.z + Math.sin(x * 0.085 + line.wavePhase) * 1.15;
}

interface BoxRec {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  col: number;
  topCol?: number;
}

const tmpC = new THREE.Color();
const tmpFog = new THREE.Color(0xc87434); // warm golden-amber dusk atmospheric haze

function duskTone(hex: number, t: number): number {
  tmpC.setHex(hex).lerp(tmpFog, Math.max(0, Math.min(0.55, t)));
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

/** Gentle valley terrain swell (purely orthogonal stepped undulations, zero flat tabletop feel). */
function swellY(x: number, z: number): number {
  const s = Math.sin(x * 0.055 + z * 0.03) * 0.34 + Math.cos(x * 0.032 - z * 0.045) * 0.22;
  return Math.round(s / 0.14) * 0.14;
}

/** Build the 6.8m elevated broken-temple bluff and sweeping undulating golden/charred wheatfield ridges (2 draw calls). */
export function buildTempleVista(c: Ctx, seed: number) {
  const zEdge = PLAY.z0 - 0.55; // cliff lip just outside the north terrace curb (~ -17.21m)
  const valleyY = TEMPLE_VALLEY_Y;

  c.earthHole?.(-95, -116, 95, zEdge);

  const staticBoxes: BoxRec[] = [];
  const glowBoxes: BoxRec[] = [];
  const addS = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    staticBoxes.push({
      x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1),
      x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1),
      col, topCol,
    });
  };
  const addG = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    glowBoxes.push({
      x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1),
      x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1),
      col, topCol,
    });
  };

  // ================================================================== 0. Temple Bluff Retaining Cliff & Dark Loam Valley Floor
  // Deep dark furrow-soil base across the entire valley (the dark furrow troughs between golden ridges read right off this!)
  addS(-118, valleyY - 1.6, -120, 118, valleyY, zEdge + 1.5, 0x221811, 0x2a1e15);

  // Heavy weathered stone & rammed-earth temple bluff retaining wall (y = -6.8 .. -0.14)
  addS(-46, valleyY, zEdge - 1.5, 46, -0.14, zEdge + 0.45, 0x5c5346, 0x766c5c);
  addS(-46, valleyY, zEdge - 2.9, 46, -3.4, zEdge - 1.5, 0x4b4338, 0x615749);
  for (let bx = -36; bx <= 36; bx += 6.0) {
    addS(bx - 0.85, valleyY, zEdge - 3.3, bx + 0.85, -0.35, zEdge - 1.4, 0x685f52, 0x7e7464);
    addS(bx - 1.15, valleyY, zEdge - 4.0, bx + 1.15, -3.8, zEdge - 3.1, 0x4e463a, 0x62594b);
  }
  // Broken stone rear temple staircase descending into the valley
  for (let step = 0; step < 6; step++) {
    const sy1 = -0.5 - step * 1.05;
    const sz0 = zEdge - 1.6 - step * 1.15;
    addS(-3.2, valleyY, sz0, 3.2, sy1, sz0 + 1.35, 0x655f55, 0x7c7569);
  }

  // ================================================================== 1. Flanking Burnt Peasant Sheds (tucked to far sides so center vista is pure sweeping wheat!)
  const addBurntShed = (cx: number, cz: number, hw: number, hd: number, h: number) => {
    const y0 = valleyY + 0.15;
    addS(cx - hw, y0, cz - hd, cx + hw, y0 + h, cz - hd + 0.7, 0x4a3a2c, 0x382c22);
    addS(cx - hw, y0, cz - hd, cx - hw + 0.7, y0 + h * 0.75, cz + hd, 0x423426, 0x32271e);
    addS(cx + hw - 0.7, y0, cz - hd, cx + hw, y0 + h * 0.55, cz + hd * 0.4, 0x34281e, 0x261e18);
    addS(cx - hw - 0.5, y0 + h, cz - hd - 0.5, cx + hw * 0.25, y0 + h + 0.85, cz + hd + 0.5, 0x322820, 0x5c3618);
    addS(cx - hw + 0.6, y0 + h + 0.85, cz - hd + 0.5, cx + hw * 0.1, y0 + h + 1.45, cz + hd - 0.5, 0x26201b, 0x4a2e16);
    addG(cx - hw * 0.35, y0 + 0.05, cz - hd * 0.35, cx + hw * 0.5, y0 + 0.25, cz + hd * 0.4, 0xc24406, 0xee740c);
  };
  addBurntShed(-28.5, -26.5, 4.6, 2.8, 2.9);
  addBurntShed(29.5, -27.2, 5.0, 2.9, 3.0);

  // ================================================================== 2. Sweeping Undulating Wheat Ridges (成片的麦垄) & Charred Swaths
  // Ahead of each fire line: broad continuous golden wheat ridges with crisp dark furrows & varied crop height (有高低).
  // Behind each fire line: blackened scorched earth with charred stubble furrows & sparse glowing ember streaks (no per-cell noise!).
  const wheatTops = [0xdba530, 0xcd9626, 0xe4b23c, 0xc08a22, 0xd49c2a];
  const wheatSides = [0x926518, 0x845a14, 0x9c6e1c, 0x7a5212];

  interface SwathSpec {
    zSouth: number; // closer to temple (larger z, less negative)
    zNorth: number; // further from temple (smaller z, more negative)
    burnt: boolean;
    xSpan: number;
    haze: number;
    ridgePitch: number;
    ridgeW: number;
  }

  const swaths: ReadonlyArray<SwathSpec> = [
    // Ahead of Fire Line 0 (z = -31.2): lush near golden wheat ridges sweeping below the bluff!
    { zSouth: -23.4, zNorth: -30.2, burnt: false, xSpan: 56, haze: 0.00, ridgePitch: 1.85, ridgeW: 1.24 },
    // Behind Fire Line 0: freshly burned charred earth + glowing embers
    { zSouth: -31.8, zNorth: -36.8, burnt: true,  xSpan: 60, haze: 0.04, ridgePitch: 1.95, ridgeW: 1.15 },
    // Ahead of Fire Line 1 (z = -44.2): wide golden autumn wheatfield ridges with bold dark furrows
    { zSouth: -37.2, zNorth: -43.2, burnt: false, xSpan: 66, haze: 0.07, ridgePitch: 2.00, ridgeW: 1.32 },
    // Behind Fire Line 1: wide scorched black stubble band
    { zSouth: -44.8, zNorth: -50.6, burnt: true,  xSpan: 72, haze: 0.11, ridgePitch: 2.15, ridgeW: 1.20 },
    // Ahead of Fire Line 2 (z = -58.2): mid-field undulating golden wheat waves
    { zSouth: -51.0, zNorth: -57.2, burnt: false, xSpan: 78, haze: 0.15, ridgePitch: 2.20, ridgeW: 1.44 },
    // Behind Fire Line 2: blackened burnt-over field
    { zSouth: -58.8, zNorth: -65.0, burnt: true,  xSpan: 82, haze: 0.19, ridgePitch: 2.35, ridgeW: 1.30 },
    // Ahead of Fire Line 3 (z = -72.2): distant golden wheat ridges glowing in dusk light
    { zSouth: -65.4, zNorth: -71.2, burnt: false, xSpan: 86, haze: 0.24, ridgePitch: 2.40, ridgeW: 1.56 },
    // Behind Fire Line 3: distant charred plain leading into the dark village silhouettes
    { zSouth: -72.8, zNorth: -79.8, burnt: true,  xSpan: 92, haze: 0.30, ridgePitch: 2.60, ridgeW: 1.40 },
  ];

  for (let si = 0; si < swaths.length; si++) {
    const sw = swaths[si];
    // Continuous dark furrow floor sheet underneath each swath (darker soil in burnt swaths, warm umber furrow troughs in golden wheat!)
    const soilSide = sw.burnt ? duskTone(0x16110e, sw.haze) : duskTone(0x3a2a14, sw.haze);
    const soilTop = sw.burnt ? duskTone(0x1d1612, sw.haze) : duskTone(0x4a3518, sw.haze);
    addS(-sw.xSpan, valleyY - 0.1, sw.zNorth - 0.5, sw.xSpan, valleyY + 0.18, sw.zSouth + 0.5, soilSide, soilTop);

    let ri = 0;
    for (let zc = sw.zSouth - sw.ridgeW * 0.55; zc >= sw.zNorth + sw.ridgeW * 0.45; zc -= sw.ridgePitch, ri++) {
      // Break each long ridge into 3-4 long undulating 22-36m spans (natural gently stepped hills, NOT rectangular trays!)
      const spanLen = si <= 2 ? 18.0 : 24.0;
      const xOff = ((ri & 1) ? 5.5 : -3.0);
      for (let x0 = -sw.xSpan + xOff; x0 < sw.xSpan; x0 += spanLen) {
        const ax0 = Math.max(-sw.xSpan, x0);
        const ax1 = Math.min(sw.xSpan, x0 + spanLen - 0.35);
        if (ax1 - ax0 < 4.0) continue;
        // Keep rear stairs landing clear on the very first near ridge
        if (si === 0 && zc > -26.2 && ax0 < 4.5 && ax1 > -4.5) continue;
        // Keep flanking burnt shed footprints clear
        if (si === 0 && zc > -29.8 && ((ax0 < -23 && ax1 > -34) || (ax0 < 35 && ax1 > 24))) continue;

        const xm = (ax0 + ax1) * 0.5;
        const r0 = hash(seed, si * 73 + ri * 17 + Math.round(xm), 29);
        const r1 = hash(seed, si * 41 + ri * 23 + Math.round(xm), 53);
        const elev = swellY(xm, zc);
        const z0 = zc - sw.ridgeW * 0.5;
        const z1 = zc + sw.ridgeW * 0.5;

        if (!sw.burnt) {
          // Tall undulating golden wheat ridge with natural height variation along the row + crisp dark furrow gap between rows!
          const cropH = 0.78 + r0 * 0.56 + (ri % 3 === 1 ? 0.18 : 0);
          const yTop = valleyY + 0.18 + elev + cropH;
          const topC = duskTone(wheatTops[Math.floor(r1 * wheatTops.length)], sw.haze);
          const sideC = duskTone(wheatSides[Math.floor(r0 * wheatSides.length)], sw.haze);
          addS(ax0, valleyY + 0.12, z0, ax1, yTop, z1, sideC, topC);
          // Stepped upper wheat-ear crest on taller ridges for lush uneven height silhouette (有高低!)
          if (r0 > 0.38) {
            const c0 = ax0 + (ax1 - ax0) * (0.12 + r1 * 0.18);
            const c1 = ax1 - (ax1 - ax0) * (0.12 + (1 - r1) * 0.18);
            if (c1 - c0 > 3.5) {
              const crestTop = duskTone(wheatTops[(Math.floor(r0 * 5) + 2) % wheatTops.length], sw.haze);
              addS(c0, yTop, z0 + 0.18, c1, yTop + 0.28 + r1 * 0.18, z1 - 0.18, sideC, crestTop);
            }
          }
        } else {
          // Charred stubble ridge left behind after the fire passed: low dark charcoal ridges + sparse glowing ember streaks!
          const stubH = 0.20 + r0 * 0.24;
          const yTop = valleyY + 0.16 + elev * 0.5 + stubH;
          const ashSide = duskTone(r0 > 0.5 ? 0x1b1512 : 0x221a16, sw.haze);
          const ashTop = duskTone(r1 > 0.5 ? 0x261e19 : 0x1e1713, sw.haze);
          addS(ax0, valleyY + 0.10, z0, ax1, yTop, z1, ashSide, ashTop);
          // Sparse glowing ember patches along the scorched furrow (clamped, chunky strips — ZERO noisy scatter!)
          if (r0 > 0.58 && Math.abs(xm) < sw.xSpan * 0.78) {
            const ex = ax0 + (ax1 - ax0) * (0.2 + r1 * 0.6);
            const ew = 1.1 + r0 * 1.6;
            const colLow = r1 > 0.5 ? 0xb83804 : 0xd65406;
            const colHi = r1 > 0.5 ? 0xe86c0a : 0xff9818;
            addG(ex - ew * 0.5, yTop - 0.02, zc - 0.22, ex + ew * 0.5, yTop + 0.14, zc + 0.22, colLow, colHi);
          }
        }
      }
    }
  }

  // ================================================================== 2b. Glowing Scorched Ember Trenches under the 4 Blaze Fire Lines
  // Low smoldering ember beds tucked along each fire front so Blaze's living pixel fire tongues root into glowing scorched earth!
  for (let li = 0; li < TEMPLE_FIRE_LINES.length; li++) {
    const line = TEMPLE_FIRE_LINES[li];
    const segW = 8.0;
    for (let x = line.xMin; x < line.xMax; x += segW) {
      const xm = x + segW * 0.5;
      const zc = fireLineZ(line, xm);
      const y0 = line.y - 0.14 + swellY(xm, zc) * 0.4;
      addG(x, y0, zc - 0.85, x + segW + 0.1, y0 + 0.26, zc + 0.85, 0xb83604, 0xee6a08);
      addG(x + 0.8, y0 + 0.22, zc - 0.42, x + segW - 0.8, y0 + 0.38, zc + 0.42, 0xf2820c, 0xffb824);
    }
  }

  // ================================================================== 3. Far Dusk Horizon: Dark Village Silhouettes + Red-Orange Horizon Fire Bands
  const farY = valleyY - 0.4;
  const silMain = 0x2a1e18, silTop = 0x3b2a20, silRim = 0x864618;
  const addFarHouse = (cx: number, cz: number, hw: number, hd: number, h: number) => {
    addS(cx - hw, farY, cz - hd, cx + hw, farY + h, cz + hd, silMain, silTop);
    addS(cx - hw - 1.1, farY + h, cz - hd - 0.8, cx + hw + 1.1, farY + h + 1.1, cz + hd + 0.8, silMain, silRim);
    addS(cx - hw * 0.55, farY + h + 1.1, cz - hd * 0.5, cx + hw * 0.55, farY + h + 2.0, cz + hd * 0.5, silMain, silTop);
  };
  addFarHouse(-39, -85, 5.4, 2.8, 3.8);
  addFarHouse(-18, -87, 6.2, 3.0, 4.4);
  addFarHouse(24,  -86, 5.8, 2.8, 4.0);
  addFarHouse(47,  -84, 5.0, 2.6, 3.6);
  // Distant ruined watchtower silhouette on east-center ridge
  addS(6.8, farY, -88, 11.8, farY + 7.8, -84, silMain, silTop);
  addS(5.6, farY + 7.8, -89.0, 13.0, farY + 9.0, -83.0, silMain, silRim);
  addS(7.0, farY + 9.0, -87.8, 11.6, farY + 10.0, -84.2, silMain, silTop);

  // Clean horizontal red-orange horizon fire ribbons across the distant plains (天边的红橙横带)
  addG(-94, farY + 0.15, -80.8, 94, farY + 0.90, -79.4, 0xc44808, 0xe87610);
  addG(-100, farY + 0.25, -86.8, 100, farY + 1.25, -85.4, 0xb83c08, 0xdc6410);
  addG(-104, farY + 0.35, -92.0, 104, farY + 1.55, -90.6, 0xa8340a, 0xcc5812);

  // ================================================================== Build & Attach (ONLY 2 draw calls!)
  const staticGeo = packBoxes(staticBoxes, true);
  const staticMesh = new THREE.Mesh(staticGeo, new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
  staticMesh.name = 'templeVistaLand';
  staticMesh.castShadow = false;
  staticMesh.receiveShadow = false;
  staticMesh.frustumCulled = false;
  c.add(staticMesh);

  const glowGeo = packBoxes(glowBoxes, false);
  const glowMesh = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }));
  glowMesh.name = 'templeVistaGlow';
  glowMesh.frustumCulled = false;
  c.add(glowMesh);
}
