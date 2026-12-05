// 第四关 · 乌林楼船（wl_flagship / wl_tower）赤壁连环战船阵与江夜火海远景：
//   纯体素大块面（零光滑火焰面片、零半透明雾片、零 45° 斜线阶梯），仅 4 个轻量网格（4 draw calls，WebGL1 兼容）：
//   1. 黑蓝长江水面（y = -2.2m，360° 封死地平线）+ 5 Hz 跳动碎方块火光倒影
//   2. 楼船与东侧僚舰高耸的焦油黑/朱漆船体外壁与桨孔（自甲板 y = 0 垂落至江面 y = -2.2m，营造居高临下的楼船压迫感）
//   3. 左右两舷及船头外排向天边的 22 艘铁索连环战船（近中远三层色阶，黑木舰体、朱漆舷带、暖黄灯窗船楼、高桅硬帆、铁索横连，其中数艘已燃起焦黑断桅）
//   4. 极远赤壁山崖与对岸火线剪影（与天空月夜火映云底无缝衔接）
//   注：所有起火战船的真火焰与随风飘散的烟柱由 FlagshipSetpiece 内的像素火 Blaze 统一渲染，彻底告别「红橙方块摞火」。
import * as THREE from 'three';
import { onUpdate } from '../../engine/world';
import { PLAY, hash } from '../../scenes/props';
import { MAP_CELL } from '../roomMaps';
import type { Rect } from '../types';
import type { Ctx } from '../../scenes/stage';
import { WL } from './wl_kit';

export const FLAGSHIP_WATER_Y = -2.2;

/** Single source of truth for all wl_flagship (21×19) two-ship coordinates derived strictly from `sp.box` (0.00m seam alignment!). */
export function flagshipLayout(box: Rect) {
  const X0 = box.x0, Z0 = box.z0, C = MAP_CELL;
  return {
    X0, Z0, C,
    // Main Flagship (cols 1..11 => 21.56m wide)
    mainX0: X0 + 1 * C,
    mainX1: X0 + 12 * C,
    mainCX: X0 + 6.5 * C,
    // Collapsible bow (rows 1..8) & Permanent stern (rows 9..17)
    bowZ0: Z0 + 1 * C,
    bowZ1: Z0 + 9 * C,
    sternZ0: Z0 + 9 * C,
    sternZ1: Z0 + 18 * C,
    // Open river channel between the two chained ships (col 12 => 1.96m wide)
    chanX0: X0 + 12 * C,
    chanX1: X0 + 13 * C,
    chanCX: X0 + 12.5 * C,
    // East Chained Warship (cols 13..19, rows 1..17)
    eastX0: X0 + 13 * C,
    eastX1: X0 + 20 * C,
    eastCX: X0 + 16.5 * C,
    eastZ0: Z0 + 1 * C,
    eastZ1: Z0 + 18 * C,
    // North prow exit apron (row 0, cols 13..17) & East exit apron (row 10, col 20)
    exitNX0: X0 + 13 * C, exitNX1: X0 + 18 * C, exitNZ0: Z0, exitNZ1: Z0 + 1 * C,
    exitEX0: X0 + 20 * C, exitEX1: X0 + 21 * C, exitEZ0: Z0 + 10 * C, exitEZ1: Z0 + 11 * C,
    // Towering West Watchtower Mast (col 3.0, row 11.2 — cleanly inside permanent stern!)
    mastX: X0 + 3.0 * C,
    mastZ: Z0 + 11.2 * C,
    // Boarding Gangplank (col 12, rows 13..14 — generous 2-cell Z crossing so players & bot cross effortlessly!)
    plankRect: { x0: X0 + 12 * C - 0.14, x1: X0 + 13 * C + 0.14, z0: Z0 + 13 * C, z1: Z0 + 15 * C } as Rect,
    plankPivotX: X0 + 13 * C + 0.06,
    plankZ: Z0 + 14.0 * C,
    // East Ship Stern Mast (col 18.8, row 16.6)
    eastMastX: X0 + 18.8 * C,
    eastMastZ: Z0 + 16.6 * C,
  };
}

/** World-space fire vents on burning exterior vista ships (fed into Blaze in FlagshipSetpiece for crisp pixel flames!). */
export const FLAGSHIP_VISTA_FIRES: ReadonlyArray<{ x: number; y: number; z: number; w: number; d: number; h: number; n: number }> = [
  // Port-side burning fire-ship (left flank, visible in combat & intro!)
  { x: -27.5, y: 0.45, z: -8.5, w: 2.6, d: 3.4, h: 3.6, n: 18 },
  // North-West chained warship blazing right off the flagship prow!
  { x: -16.5, y: 0.65, z: -29.0, w: 3.6, d: 2.6, h: 4.4, n: 22 },
  // North-Center burning vanguard warship straight ahead of the prow!
  { x:  1.5,  y: 0.55, z: -36.5, w: 4.0, d: 2.8, h: 4.8, n: 24 },
  // North-East burning fire-ship beyond the escort warship!
  { x:  24.5, y: 0.55, z: -28.0, w: 3.2, d: 2.6, h: 4.0, n: 18 },
  // Mid-distance blazing hulks further north along the Chibi fleet!
  { x: -34.0, y: 0.85, z: -48.0, w: 4.4, d: 3.0, h: 5.2, n: 18 },
  { x:  16.0, y: 0.85, z: -55.0, w: 4.6, d: 3.2, h: 5.4, n: 18 },
];

export const FLAGSHIP_VISTA_SMOKES: ReadonlyArray<[number, number, number]> = [
  [-27.5, 3.6, -8.5],
  [-16.5, 4.4, -29.0],
  [  1.5, 4.8, -36.5],
  [ 24.5, 4.0, -28.0],
  [-34.0, 5.2, -48.0],
  [ 16.0, 5.4, -55.0],
];

interface BoxRec {
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  col: number;
  topCol?: number;
}

const tmpC = new THREE.Color();
const tmpNight = new THREE.Color(0x162238); // cold Yangtze river night haze
const tmpFireHaze = new THREE.Color(0x3a2024); // warm fire-lit horizon glow

function riverTone(hex: number, t: number, warm = 0): number {
  tmpC.setHex(hex).lerp(tmpNight, Math.max(0, Math.min(0.68, t)));
  if (warm > 0) tmpC.lerp(tmpFireHaze, Math.min(0.45, warm));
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
    const mTop = shadeFaces ? 1.12 : 1.0;
    const mS = shadeFaces ? 1.00 : 1.0;
    const mN = shadeFaces ? 0.72 : 1.0;
    const mE = shadeFaces ? 0.88 : 1.0;
    const mW = shadeFaces ? 0.82 : 1.0;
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

/** Build the 360°-sealed Yangtze night river, chained Cao Wei armada, fire reflections & Red Cliff skyline (4 draw calls). */
export function buildFlagshipVista(c: Ctx, seed: number, box?: Rect) {
  const wy = FLAGSHIP_WATER_Y;
  const L = flagshipLayout(box ?? PLAY);
  c.earthHole?.(-220, -220, 220, 220);

  const staticBoxes: BoxRec[] = [];
  const glowBoxes: BoxRec[] = [];
  const waterBoxes: BoxRec[] = [];
  const reflBoxes: BoxRec[] = [];

  const addS = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    staticBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };
  const addG = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    glowBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };
  const addW = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, topCol?: number) => {
    waterBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol });
  };
  const addR = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    reflBoxes.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), col, topCol: col });
  };

  // ================================================================== 0. Continuous Dark Blue-Black Yangtze River (360° sealed to ±220m)
  // Deep cold indigo-black water so fire reflections and moonlit hulls pop cleanly!
  addW(-220, wy - 0.6, -220, 220, wy, 220, 0x071322, 0x09182b);
  // Subtle wide river current tonal bands (flush, zero sharp steps)
  addW(-120, wy, -52, 120, wy + 0.015, 32, 0x0b1c30, 0x0c1e34);
  addW(-150, wy, -110, 150, wy + 0.012, -58, 0x091728, 0x0a192c);

  // ================================================================== 1. Towering Hull Sides for OUR Two Playable Ships!
  // Flush inner channel faces (x = +2.94 & x = +4.90) keep the ENTIRE 1.96m dark-blue river channel gleaming wide open between the two hulls!
  const addShipHullWalls = (x0: number, x1: number, z0: number, z1: number, opts: { skipNorth?: boolean; flushEast?: boolean; flushWest?: boolean } = {}) => {
    const tW = opts.flushWest ? 0.06 : 0.36;
    const tE = opts.flushEast ? 0.06 : 0.36;
    const t = 0.36;
    // West flank
    addS(x0 - tW, wy - 0.35, z0 - t, x0 + 0.08, -0.55, z1 + t, WL.tar, WL.tarL);
    addS(x0 - tW, -0.55, z0 - t, x0 + 0.08, -0.06, z1 + t, WL.redD, WL.red);
    // East flank
    addS(x1 - 0.08, wy - 0.35, z0 - t, x1 + tE, -0.55, z1 + t, WL.tar, WL.tarL);
    addS(x1 - 0.08, -0.55, z0 - t, x1 + tE, -0.06, z1 + t, WL.redD, WL.red);
    // South stern transom
    addS(x0 - tW, wy - 0.35, z1 - 0.08, x1 + tE, -0.55, z1 + t, WL.tar, WL.tarL);
    addS(x0 - tW, -0.55, z1 - 0.08, x1 + tE, -0.06, z1 + t, WL.redD, WL.red);
    if (!opts.skipNorth) {
      addS(x0 - tW, wy - 0.35, z0 - t, x1 + tE, -0.55, z0 + 0.08, WL.tar, WL.tarL);
      addS(x0 - tW, -0.55, z0 - t, x1 + tE, -0.06, z0 + 0.08, WL.redD, WL.red);
    }
    // Timber oar-ports & vertical oak hull ribs along exterior flanks
    for (let z = z0 + 1.4; z <= z1 - 1.4; z += 3.2) {
      if (!opts.flushWest) {
        addS(x0 - tW - 0.14, wy + 0.1, z - 0.22, x0 - tW, -0.10, z + 0.22, WL.woodD, WL.wood);
        if (Math.round(z) % 2 === 0) addG(x0 - tW - 0.06, -1.35, z + 0.9, x0 - tW + 0.02, -0.95, z + 1.55, 0xd88828, 0xe8a438);
      }
      if (!opts.flushEast) {
        addS(x1 + tE, wy + 0.1, z - 0.22, x1 + tE + 0.14, -0.10, z + 0.22, WL.woodD, WL.wood);
        if (Math.round(z) % 2 === 0) addG(x1 + tE - 0.02, -1.35, z + 0.9, x1 + tE + 0.06, -0.95, z + 1.55, 0xd88828, 0xe8a438);
      }
    }
  };
  // Main Flagship permanent stern hull (exact sp.box alignment!)
  addShipHullWalls(L.mainX0, L.mainX1, L.sternZ0, L.sternZ1, { skipNorth: true, flushEast: true });
  // East Chained Warship full permanent hull (exact sp.box alignment!)
  addShipHullWalls(L.eastX0, L.eastX1, L.eastZ0, L.eastZ1, { flushWest: true });

  // East Chained Warship permanent stern mast & furled sail folded right into static vista (0 extra draw calls!)
  {
    const mx = L.eastMastX, mz = L.eastMastZ;
    addS(mx - 0.65, 0, mz - 0.65, mx + 0.65, 0.55, mz + 0.65, WL.tar, WL.iron);
    addS(mx - 0.24, 0.55, mz - 0.24, mx + 0.24, 7.4, mz + 0.24, WL.woodD, WL.wood);
    addS(mx - 2.0, 6.1, mz + 0.1, mx + 2.0, 6.35, mz + 0.35, WL.woodD);
    addS(mx - 1.8, 5.2, mz + 0.2, mx + 1.8, 6.05, mz + 0.50, WL.canvas, WL.canvasL);
    addS(mx + 0.25, 6.6, mz - 0.05, mx + 1.85, 7.25, mz + 0.08, WL.red, WL.redL);
    addG(mx - 0.45, 2.0, mz + 0.25, mx + 0.05, 2.55, mz + 0.65, WL.lamp, WL.lamp);
  }
  // Shimmering fire-light reflections inside the col-12 river channel & beneath the sunken flagship bow!
  for (let i = 0; i < 7; i++) {
    const rz = L.bowZ0 + 2.0 + i * 4.6;
    addR(L.chanCX - 0.55, wy + 0.04, rz - 0.35, L.chanCX + 0.55, wy + 0.08, rz + 0.35, rz < L.sternZ0 ? 0xc86418 : 0x8a4414);
  }
  for (const [dx, dz, rw] of [[-6.4, -7.2, 2.2], [-1.0, -9.8, 2.8], [3.4, -5.2, 2.4], [-3.8, -2.6, 3.0], [5.2, -1.8, 2.2]] as const) {
    const rx = L.mainCX + dx, rz = L.sternZ0 + dz;
    addR(rx - rw * 0.5, wy + 0.04, rz - 0.32, rx + rw * 0.5, wy + 0.08, rz + 0.32, 0xd8701c);
    addR(rx - rw * 0.35, wy + 0.04, rz + 0.65, rx + rw * 0.35, wy + 0.08, rz + 1.15, 0x9c4414);
  }

  // ================================================================== 2. Chunky Stepped Voxel Fire-Reflection Helper (碎方块倒影)
  const addWaterReflection = (cx: number, cz: number, spanX: number, lenZ: number, strong: boolean, s: number) => {
    const rows = strong ? 9 : 5;
    for (let i = 0; i < rows; i++) {
      const frac = i / Math.max(1, rows - 1);
      const rz = cz + 1.8 + i * (lenZ / rows);
      const rw = spanX * (1.0 - frac * 0.45) * (0.65 + hash(seed, s * 17 + i, 31) * 0.5);
      const ox = (hash(seed, s * 29 + i, 43) - 0.5) * spanX * 0.65;
      const col = strong
        ? (i < 2 ? 0xe8a030 : i < 5 ? 0xd2681a : 0x8a3812)
        : (i < 2 ? 0xc87c24 : 0x7a4218);
      addR(cx + ox - rw * 0.5, wy + 0.03, rz - 0.28, cx + ox + rw * 0.5, wy + 0.07, rz + 0.28, col);
    }
  };

  // ================================================================== 3. Surrounding Chained Warship Armada (连环战船阵)
  // Helper: authentic multi-tier Han Warship (斗舰 / 楼船) floating at river surface `wy`!
  const addWarship = (
    cx: number, cz: number, halfL: number, halfW: number, alongZ: boolean,
    opts: { burning?: boolean; haze?: number; tower?: boolean; mast?: boolean; seedIdx: number },
  ) => {
    const h = opts.haze ?? 0;
    const burn = !!opts.burning;
    const warm = burn ? 0.35 : 0;
    const cHull = riverTone(burn ? 0x201818 : 0x262832, h, warm);
    const cStrake = riverTone(burn ? 0x5c2218 : 0x7e2820, h, warm);
    const cDeck = riverTone(burn ? 0x2c221e : 0x444042, h, warm);
    const cWood = riverTone(burn ? 0x2a201c : 0x524238, h, warm);
    const cRoof = riverTone(0x282d38, h, warm * 0.5);
    const cRoofL = riverTone(0x3b4250, h, warm * 0.5);
    const cSail = riverTone(burn ? 0x3a2a24 : 0x9e9888, h, warm * 0.5);
    const cSailB = riverTone(0x3a2e26, h);

    // Local-to-world axis mapping (alongZ => length along Z, width along X)
    const box = (a0: number, y0: number, b0: number, a1: number, y1: number, b1: number, col: number, topCol?: number) => {
      if (alongZ) addS(cx + b0, wy + y0, cz + a0, cx + b1, wy + y1, cz + a1, col, topCol);
      else addS(cx + a0, wy + y0, cz + b0, cx + a1, wy + y1, cz + b1, col, topCol);
    };
    const gbox = (a0: number, y0: number, b0: number, a1: number, y1: number, b1: number, col: number) => {
      if (alongZ) addG(cx + b0, wy + y0, cz + a0, cx + b1, wy + y1, cz + a1, col, col);
      else addG(cx + a0, wy + y0, cz + b0, cx + a1, wy + y1, cz + b1, col, col);
    };

    // Tiered tarred hull stepping outward from waterline (y = 0..1.7m above river)
    box(-halfL * 0.88, -0.2, -halfW * 0.85, halfL * 0.88, 0.7, halfW * 0.85, cHull);
    box(-halfL, 0.7, -halfW, halfL, 1.45, halfW, cHull);
    box(-halfL, 1.45, -halfW, halfL, 1.85, halfW, cStrake, cDeck);
    // Raised prow & stern castles
    box(-halfL, 1.85, -halfW * 0.92, -halfL * 0.72, 2.55, halfW * 0.92, cHull, cDeck);
    box( halfL * 0.72, 1.85, -halfW * 0.92, halfL, 2.55, halfW * 0.92, cHull, cDeck);
    // Low timber breastworks along gunwales
    box(-halfL * 0.72, 1.85, -halfW, halfL * 0.72, 2.35, -halfW + 0.35, cWood);
    box(-halfL * 0.72, 1.85,  halfW - 0.35, halfL * 0.72, 2.35, halfW, cWood);

    // Amidships deckhouse / multi-storey tower cabin
    const dhL = halfL * 0.44, dhW = halfW * 0.72;
    const dhH = opts.tower ? 3.2 : 1.9;
    if (!burn) {
      box(-dhL, 1.85, -dhW, dhL, 1.85 + dhH, dhW, cWood);
      // Warm amber glowing cabin windows!
      for (const f of [-0.48, 0.0, 0.48]) {
        const wx = f * dhL;
        gbox(wx - 0.38, 2.45, dhW - 0.05, wx + 0.38, 3.25, dhW + 0.08, 0xe09634);
        gbox(wx - 0.38, 2.45, -dhW - 0.08, wx + 0.38, 3.25, -dhW + 0.05, 0xe09634);
      }
      // Stepped charcoal Han pagoda roof
      box(-dhL - 0.55, 1.85 + dhH, -dhW - 0.55, dhL + 0.55, 2.35 + dhH, dhW + 0.55, cRoof, cRoofL);
      box(-dhL - 0.15, 2.35 + dhH, -dhW * 0.6, dhL + 0.15, 2.80 + dhH, dhW * 0.6, cRoofL, cRoof);
      if (opts.tower) {
        // Second storey tower pavilion
        const tL = dhL * 0.62, tW = dhW * 0.65, ty = 2.80 + dhH;
        box(-tL, ty, -tW, tL, ty + 1.9, tW, cWood);
        gbox(-tL * 0.4, ty + 0.45, tW - 0.04, tL * 0.4, ty + 1.25, tW + 0.08, 0xeba43e);
        box(-tL - 0.5, ty + 1.9, -tW - 0.5, tL + 0.5, ty + 2.45, tW + 0.5, cRoof, cRoofL);
      }
      // Bow lantern pole + warm water reflection
      gbox(-halfL * 0.82 - 0.22, 2.9, -0.22, -halfL * 0.82 + 0.22, 3.5, 0.22, 0xeba438);
      if (cz > -65) addWaterReflection(cx, cz + (alongZ ? halfL * 0.3 : halfW), 1.4, 5.5, false, opts.seedIdx);
    } else {
      // Burning warship: charred breached deckhouse shell + recessed dark-ember bed (real pixel flames rendered by Blaze!)
      box(-dhL, 1.85, -dhW, -dhL * 0.25, 1.85 + dhH * 0.85, dhW, 0x1e1818);
      box( dhL * 0.35, 1.85, -dhW, dhL, 1.85 + dhH * 0.55, dhW, 0x1e1818);
      gbox(-dhL * 0.18, 1.88, -dhW * 0.45, dhL * 0.24, 2.08, dhW * 0.45, 0xb84812);
      // Vivid broken-block orange fire reflections shimmering across the dark river!
      addWaterReflection(cx, cz + (alongZ ? halfL * 0.25 : halfW), 3.6, 11.5, true, opts.seedIdx);
    }

    // Tall mast & ribbed bamboo-batten sail (硬帆) + Cao Wei red battle pennant
    if (opts.mast !== false) {
      const mPos = -halfL * 0.18;
      const mH = burn ? 6.4 : (opts.tower ? 11.2 : 9.2);
      box(mPos - 0.28, 1.85, -0.28, mPos + 0.28, 1.85 + mH, 0.28, burn ? 0x221b18 : cWood);
      if (!burn) {
        const sW = halfW * 1.15;
        const sy0 = 4.6, sy1 = mH - 0.9;
        // Yardarms
        box(mPos - 0.24, 1.85 + sy1, -sW, mPos + 0.24, 2.15 + sy1, sW, cSailB);
        box(mPos - 0.24, 1.85 + sy0, -sW * 0.92, mPos + 0.24, 2.05 + sy0, sW * 0.92, cSailB);
        // Stepped sail sheet with crisp horizontal bamboo battens & crimson Wei war stripe
        box(mPos + 0.14, 1.85 + sy0 + 0.2, -sW * 0.9, mPos + 0.34, 1.85 + sy1, sW * 0.9, cSail);
        for (let by = sy0 + 0.9; by < sy1 - 0.3; by += 1.1) {
          box(mPos + 0.10, 1.85 + by, -sW * 0.92, mPos + 0.40, 1.85 + by + 0.16, sW * 0.92, cSailB);
        }
        const midY = (sy0 + sy1) * 0.5;
        box(mPos + 0.16, 1.85 + midY - 0.4, -sW * 0.85, mPos + 0.38, 1.85 + midY + 0.4, sW * 0.85, cStrake);
        // Masthead crimson pennant
        box(mPos + 0.2, 1.85 + mH - 0.9, -0.1, mPos + 2.4, 1.85 + mH - 0.2, 0.1, cStrake);
      } else {
        // Charred broken cross-yard arm
        box(mPos - 0.2, 1.85 + mH - 1.4, -halfW * 0.7, mPos + 0.2, 1.85 + mH - 1.1, halfW * 0.55, 0x221b18);
      }
    }
  };

  // Helper: iron mooring chain spanning between two hulls at waterline + 1.2m
  const addChainLinkLine = (x0: number, z0: number, x1: number, z1: number, y: number) => {
    const steps = Math.max(4, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.95));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const z = z0 + (z1 - z0) * t;
      const sag = -Math.sin(t * Math.PI) * 0.45;
      addS(x - 0.22, y + sag - 0.12, z - 0.22, x + 0.22, y + sag + 0.12, z + 0.22, (i & 1) ? WL.iron : WL.ironD);
    }
  };

  // --- NEAR LAYER: Left (Port) & Right (Starboard) Chained Warships right alongside our battle decks! ---
  // Left flank (Port, x ≈ -27.5 & -36.5) — immediately visible over the port gunwale in combat & intro!
  addWarship(-27.5, -8.5, 7.6, 3.0, true,  { burning: true,  haze: 0.04, seedIdx: 1 });
  addWarship(-27.2,  8.8, 7.2, 2.9, true,  { burning: false, haze: 0.05, tower: true, seedIdx: 2 });
  addWarship(-37.5, -1.5, 8.0, 3.1, true,  { burning: false, haze: 0.12, seedIdx: 3 });
  addWarship(-38.0, 15.5, 7.4, 2.9, true,  { burning: false, haze: 0.14, seedIdx: 4 });
  // Iron chains mooring our Main Flagship to Port warships!
  addChainLinkLine(-18.6, -6.5, -24.5, -6.5, -0.6);
  addChainLinkLine(-18.6,  5.5, -24.3,  5.5, -0.6);
  addChainLinkLine(-18.6, 12.0, -24.3, 12.0, -0.6);

  // Right flank (Starboard beyond East Chained Warship, x ≈ +27.8 & +37.8, clear of row 10 east exit!)
  addWarship(27.8, -11.5, 7.4, 2.9, true, { burning: false, haze: 0.05, tower: true, seedIdx: 5 });
  addWarship(28.0,  11.8, 7.0, 2.8, true, { burning: false, haze: 0.06, seedIdx: 6 });
  addWarship(38.5,  -1.0, 8.0, 3.1, true, { burning: false, haze: 0.12, seedIdx: 7 });
  addChainLinkLine(18.6, -9.0, 24.9, -9.0, -0.6);
  addChainLinkLine(18.6, 10.5, 25.2, 10.5, -0.6);

  // --- NORTH LAYER 1 (z = -28 .. -39): First Vanguard Row of Chained Warships right ahead of the Flagship Prow! ---
  addWarship(-32.0, -29.5, 8.2, 3.1, false, { burning: false, haze: 0.10, tower: true, seedIdx: 8 });
  addWarship(-16.5, -29.0, 8.0, 3.0, false, { burning: true,  haze: 0.08, seedIdx: 9 });
  addWarship(  1.5, -36.5, 8.8, 3.2, false, { burning: true,  haze: 0.12, seedIdx: 10 });
  addWarship( 24.5, -28.0, 7.8, 3.0, false, { burning: true,  haze: 0.10, seedIdx: 11 });
  addWarship( 42.0, -31.5, 8.0, 3.0, false, { burning: false, haze: 0.16, tower: true, seedIdx: 12 });
  // Chained mooring lines connecting the vanguard warships into an unmistakable Chibi 连环船 barrier!
  addChainLinkLine(-23.8, -29.2, -24.5, -29.2, -0.6);
  addChainLinkLine(-8.4, -30.2, -7.2, -35.2, -0.6);
  addChainLinkLine(10.3, -35.5, 16.7, -28.8, -0.6);

  // --- NORTH LAYER 2 (z = -48 .. -68): Deep Chibi Armada Fleet Ranks Receding into the Night! ---
  addWarship(-56.0, -49.0, 9.0, 3.4, false, { burning: false, haze: 0.24, tower: true, seedIdx: 13 });
  addWarship(-34.0, -48.0, 9.2, 3.4, false, { burning: true,  haze: 0.22, seedIdx: 14 });
  addWarship(-13.5, -56.0, 9.6, 3.5, false, { burning: false, haze: 0.26, tower: true, seedIdx: 15 });
  addWarship( 16.0, -55.0, 9.4, 3.4, false, { burning: true,  haze: 0.24, seedIdx: 16 });
  addWarship( 38.5, -51.0, 8.8, 3.3, false, { burning: false, haze: 0.26, seedIdx: 17 });
  addWarship( 60.0, -54.0, 9.0, 3.3, false, { burning: false, haze: 0.30, seedIdx: 18 });

  // --- NORTH LAYER 3 (z = -78 .. -96): Far Armada Silhouettes + Distant Thin Horizontal Fire-Line Band on the Opposite Bank! ---
  const farFleet: ReadonlyArray<readonly [number, number, number, boolean]> = [
    [-76, -80, 10.5, false],
    [-46, -84, 11.2, true ],
    [-18, -88, 12.0, false],
    [  8, -82, 11.4, true ],
    [ 34, -86, 10.8, false],
    [ 64, -82, 11.0, true ],
    [ 92, -85, 10.2, false],
  ];
  for (let i = 0; i < farFleet.length; i++) {
    const [fx, fz, fl, fburn] = farFleet[i];
    addWarship(fx, fz, fl, 3.6, false, { burning: false, haze: 0.46, tower: (i % 2 === 0), seedIdx: 30 + i });
    if (fburn) {
      // Far horizon-line burning ship band (thin distant red-orange glow strip — permitted for far horizon fires!)
      addG(fx - fl * 0.45, wy + 2.2, fz - 0.6, fx + fl * 0.45, wy + 3.0, fz + 0.6, 0xd85818, 0xe88824);
      addR(fx - fl * 0.40, wy + 0.03, fz + 3.5, fx + fl * 0.40, wy + 0.07, fz + 5.2, 0x9c4014);
    }
  }

  // ================================================================== 4. Far Red Cliff (赤壁) Mountain Ridge & 360° Shoreline Horizon
  const cliffC = riverTone(0x1e2434, 0.56, 0.22);
  const cliffTop = riverTone(0x2b3042, 0.52, 0.18);
  const cliffs: ReadonlyArray<readonly [number, number, number, number]> = [
    [-145, -148, 42, 22],
    [ -92, -155, 36, 17],
    [ -36, -162, 34, 14], // lower valley ahead of prow so the glowing night sky & moon stay dramatic!
    [  24, -160, 38, 16],
    [  82, -154, 40, 21],
    [ 140, -146, 44, 24],
    // West & East far riverbanks sealing 360°
    [-156,  -55, 18, 16],
    [-158,   35, 18, 15],
    [ 156,  -55, 18, 16],
    [ 158,   35, 18, 15],
  ];
  for (const [cx, cz, hw, hh] of cliffs) {
    const alongX = Math.abs(cz) > 100;
    const rx = alongX ? hw : 12, rz = alongX ? 12 : hw;
    addS(cx - rx, wy - 0.5, cz - rz, cx + rx, wy + hh * 0.58, cz + rz, cliffC, cliffC);
    addS(cx - rx * 0.65, wy + hh * 0.58, cz - rz * 0.75, cx + rx * 0.65, wy + hh, cz + rz * 0.75, cliffC, cliffTop);
  }
  // Thin distant Red Cliff shoreline fireline glow (far horizon band at z = -134m)
  for (const [fx0, fx1] of [[-78, -52], [-22, -4], [26, 54], [74, 96]] as const) {
    addG(fx0, wy + 0.35, -134, fx1, wy + 1.05, -133, 0xb84614, 0xd8681c);
  }

  // ================================================================== Build & Attach (4 lightweight meshes!)
  const staticMesh = new THREE.Mesh(packBoxes(staticBoxes, true), new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }));
  staticMesh.name = 'flagshipVistaFleet';
  staticMesh.castShadow = false;
  staticMesh.receiveShadow = false;
  staticMesh.frustumCulled = false;
  c.add(staticMesh);

  const glowMesh = new THREE.Mesh(packBoxes(glowBoxes, false), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  glowMesh.name = 'flagshipVistaGlow';
  glowMesh.frustumCulled = false;
  c.add(glowMesh);

  const waterMesh = new THREE.Mesh(packBoxes(waterBoxes, false), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  waterMesh.name = 'flagshipVistaWater';
  waterMesh.frustumCulled = false;
  c.add(waterMesh);

  const reflMesh = new THREE.Mesh(packBoxes(reflBoxes, false), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  reflMesh.name = 'flagshipVistaRefl';
  reflMesh.frustumCulled = false;
  c.add(reflMesh);

  // Crisp 5 Hz stepped voxel shimmer on the dark river's fire reflections (zero shader cost!)
  let acc = 0;
  let beat = 0;
  onUpdate(dt => {
    if (!reflMesh.parent) return;
    acc += dt;
    if (acc < 0.20) return;
    acc -= 0.20;
    beat++;
    reflMesh.position.x = Math.sin(beat * 0.9) * 0.28;
    reflMesh.position.z = Math.cos(beat * 0.65) * 0.14;
  });
}
