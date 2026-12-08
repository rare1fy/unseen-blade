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

/** World-space fire vents seated DIRECTLY on burning charred warship hulls (y = wy + 1.65 = -0.55m — ZERO fires floating over empty water!). */
export const FLAGSHIP_VISTA_FIRES: ReadonlyArray<{ x: number; y: number; z: number; w: number; d: number; h: number; n: number }> = [
  // Port-side burning fire-ship hull (seated directly on the -26.8 port burning hull!)
  { x: -26.8, y: -0.45, z: -8.5, w: 2.6, d: 3.4, h: 3.6, n: 18 },
  // North-West chained warship blazing right off the flagship prow!
  { x: -16.5, y: -0.45, z: -29.0, w: 3.6, d: 2.6, h: 4.4, n: 22 },
  // North-Center burning vanguard warship straight ahead of the prow!
  { x:  1.5,  y: -0.45, z: -36.5, w: 4.0, d: 2.8, h: 4.8, n: 24 },
  // North-East burning fire-ship beyond the escort warship!
  { x:  24.5, y: -0.45, z: -28.0, w: 3.2, d: 2.6, h: 4.0, n: 18 },
  // Mid-distance blazing hulks further north along the Chibi fleet!
  { x: -34.0, y: -0.35, z: -48.0, w: 4.4, d: 3.0, h: 5.2, n: 18 },
  { x:  16.0, y: -0.35, z: -55.0, w: 4.6, d: 3.2, h: 5.4, n: 18 },
];

export const FLAGSHIP_VISTA_SMOKES: ReadonlyArray<[number, number, number]> = [
  [-26.8, 3.0, -8.5],
  [-16.5, 3.8, -29.0],
  [  1.5, 4.2, -36.5],
  [ 24.5, 3.4, -28.0],
  [-34.0, 4.6, -48.0],
  [ 16.0, 4.8, -55.0],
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

  // ================================================================== 0. Continuous Deep Black-Blue Yangtze River (360° sealed to ±220m)
  // Noticeably darker black-blue than the wet-brown ship decks so water, decks, neighbor ships & mast separate cleanly into 4 value tiers!
  addW(-220, wy - 0.6, -220, 220, wy, 220, 0x030914, 0x040c1a);
  addW(-120, wy, -52, 120, wy + 0.015, 32, 0x050e1e, 0x061224);
  addW(-150, wy, -110, 150, wy + 0.012, -58, 0x040b18, 0x050f20);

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

  // East Chained Warship permanent stern mast & bright furled light-beige sail folded right into static vista (0 extra draw calls!)
  {
    const mx = L.eastMastX, mz = L.eastMastZ;
    addS(mx - 0.65, 0, mz - 0.65, mx + 0.65, 0.55, mz + 0.65, WL.tar, WL.iron);
    addS(mx - 0.24, 0.55, mz - 0.24, mx + 0.24, 7.4, mz + 0.24, 0x9e7a52, 0xb68e60);
    addS(mx - 2.2, 6.0, mz + 0.1, mx + 2.2, 6.35, mz + 0.38, 0x7c5c3c);
    addS(mx - 2.0, 5.1, mz + 0.2, mx + 2.0, 6.05, mz + 0.62, 0xe0d5be, 0xeee5d2);
    addS(mx + 0.25, 6.6, mz - 0.05, mx + 1.95, 7.25, mz + 0.08, 0xd42c22, 0xeb3c2e);
    addG(mx - 0.45, 2.0, mz + 0.25, mx + 0.05, 2.55, mz + 0.65, 0xffc44c, 0xffd260);
  }
  // Vivid broken-block orange fire reflections & warm lantern dots inside the col-12 river channel, WEST river gap, & beneath the sunken bow!
  for (let i = 0; i < 12; i++) {
    const rz = L.bowZ0 + 1.0 + i * 2.85;
    const wBar = 0.48 + (i % 3) * 0.18;
    const ox = ((i % 2 === 0) ? -0.18 : 0.18);
    addR(L.chanCX + ox - wBar, wy + 0.05, rz - 0.26, L.chanCX + ox + wBar, wy + 0.10, rz + 0.26, (i % 3 === 0) ? 0xffa430 : (rz < L.sternZ0 ? 0xe06e18 : 0xb85216));
  }
  // West gunwale open-water fire & lantern reflections (immediately reads as dark Yangtze river water in top-down combat cam!)
  for (let i = 0; i < 12; i++) {
    const rz = L.bowZ0 + 0.5 + i * 2.9;
    const rx = L.mainX0 - 2.6 - (i % 3) * 1.1;
    const rw = 0.8 + (i % 3) * 0.45;
    addR(rx - rw, wy + 0.05, rz - 0.26, rx + rw, wy + 0.10, rz + 0.26, (i % 3 === 0) ? 0xffaa36 : 0xdc6a18);
    if (i % 2 === 0) addR(rx - rw * 0.5, wy + 0.05, rz + 0.6, rx + rw * 0.5, wy + 0.10, rz + 0.95, 0x9c4214);
  }
  for (const [dx, dz, rw] of [[-6.4, -7.2, 2.6], [-1.0, -9.8, 3.0], [3.4, -5.2, 2.6], [-3.8, -2.6, 3.2], [5.2, -1.8, 2.4]] as const) {
    const rx = L.mainCX + dx, rz = L.sternZ0 + dz;
    addR(rx - rw * 0.5, wy + 0.05, rz - 0.34, rx + rw * 0.5, wy + 0.10, rz + 0.34, 0xf08020);
    addR(rx - rw * 0.35, wy + 0.05, rz + 0.65, rx + rw * 0.35, wy + 0.10, rz + 1.15, 0xb84c14);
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
    const cHull = riverTone(burn ? 0x1e1717 : 0x262832, h, warm);
    const cStrake = riverTone(burn ? 0x642418 : 0x8a2c22, h, warm);
    const cDeck = riverTone(burn ? 0x2c221e : 0x5c4a3c, h, warm);
    const cWood = riverTone(burn ? 0x2a201c : 0x6e5642, h, warm);
    const cRoof = riverTone(0x282d38, h, warm * 0.5);
    const cRoofL = riverTone(0x3b4250, h, warm * 0.5);
    const cSail = riverTone(burn ? 0x3a2a24 : 0xd8ccb4, h * 0.65, warm * 0.3);
    const cSailB = riverTone(0x523e2e, h);

    // Local-to-world axis mapping (alongZ => length along Z, width along X)
    const box = (a0: number, y0: number, b0: number, a1: number, y1: number, b1: number, col: number, topCol?: number) => {
      if (alongZ) addS(cx + b0, wy + y0, cz + a0, cx + b1, wy + y1, cz + a1, col, topCol);
      else addS(cx + a0, wy + y0, cz + b0, cx + a1, wy + y1, cz + b1, col, topCol);
    };
    const gbox = (a0: number, y0: number, b0: number, a1: number, y1: number, b1: number, col: number) => {
      if (alongZ) addG(cx + b0, wy + y0, cz + a0, cx + b1, wy + y1, cz + a1, col, col);
      else addG(cx + a0, wy + y0, cz + b0, cx + a1, wy + y1, cz + b1, col, col);
    };

    // Tiered tarred hull stepping outward from waterline (deck at wy + 1.55 = -0.65m, half a level LOWER than our y = 0 flagship!)
    box(-halfL * 0.88, -0.2, -halfW * 0.85, halfL * 0.88, 0.65, halfW * 0.85, cHull);
    box(-halfL, 0.65, -halfW, halfL, 1.25, halfW, cHull);
    box(-halfL, 1.25, -halfW, halfL, 1.55, halfW, cStrake, cDeck);
    // Raised prow & stern castles
    box(-halfL, 1.55, -halfW * 0.92, -halfL * 0.72, 2.20, halfW * 0.92, cHull, cDeck);
    box( halfL * 0.72, 1.55, -halfW * 0.92, halfL, 2.20, halfW * 0.92, cHull, cDeck);
    // Low timber breastworks + row of glowing warm gunwale lanterns!
    box(-halfL * 0.72, 1.55, -halfW, halfL * 0.72, 2.05, -halfW + 0.35, cWood);
    box(-halfL * 0.72, 1.55,  halfW - 0.35, halfL * 0.72, 2.05, halfW, cWood);
    if (!burn && h < 0.25) {
      for (const lf of [-0.55, 0.0, 0.55]) {
        const la = lf * halfL;
        gbox(la - 0.24, 2.15, halfW - 0.35, la + 0.24, 2.68, halfW + 0.15, 0xffbe48);
        gbox(la - 0.24, 2.15, -halfW - 0.15, la + 0.24, 2.68, -halfW + 0.35, 0xffbe48);
      }
    }

    // Amidships deckhouse / multi-storey tower cabin
    const dhL = halfL * 0.44, dhW = halfW * 0.72;
    const dhH = opts.tower ? 3.0 : 1.8;
    if (!burn) {
      box(-dhL, 1.55, -dhW, dhL, 1.55 + dhH, dhW, cWood);
      // Warm amber glowing cabin windows!
      for (const f of [-0.48, 0.0, 0.48]) {
        const wx = f * dhL;
        gbox(wx - 0.38, 2.15, dhW - 0.05, wx + 0.38, 2.95, dhW + 0.08, 0xf2a438);
        gbox(wx - 0.38, 2.15, -dhW - 0.08, wx + 0.38, 2.95, -dhW + 0.05, 0xf2a438);
      }
      // Stepped charcoal Han pagoda roof
      box(-dhL - 0.55, 1.55 + dhH, -dhW - 0.55, dhL + 0.55, 2.05 + dhH, dhW + 0.55, cRoof, cRoofL);
      box(-dhL - 0.15, 2.05 + dhH, -dhW * 0.6, dhL + 0.15, 2.50 + dhH, dhW * 0.6, cRoofL, cRoof);
      if (opts.tower) {
        const tL = dhL * 0.62, tW = dhW * 0.65, ty = 2.50 + dhH;
        box(-tL, ty, -tW, tL, ty + 1.8, tW, cWood);
        gbox(-tL * 0.4, ty + 0.40, tW - 0.04, tL * 0.4, ty + 1.20, tW + 0.08, 0xffb844);
        box(-tL - 0.5, ty + 1.8, -tW - 0.5, tL + 0.5, ty + 2.35, tW + 0.5, cRoof, cRoofL);
      }
      // Bow lantern pole + warm water reflection
      gbox(-halfL * 0.82 - 0.24, 2.6, -0.24, -halfL * 0.82 + 0.24, 3.25, 0.24, 0xffbe46);
      if (cz > -65) addWaterReflection(cx, cz + (alongZ ? halfL * 0.3 : halfW), 1.6, 5.5, false, opts.seedIdx);
    } else {
      // Burning warship: unmistakable charred wooden wreck ribs, broken prow/stern bulwarks & glowing ember hull bed directly under Blaze!
      box(-dhL, 1.55, -dhW, -dhL * 0.18, 1.55 + dhH * 0.95, dhW, 0x1b1514);
      box( dhL * 0.28, 1.55, -dhW, dhL, 1.55 + dhH * 0.70, dhW, 0x1b1514);
      // Protruding charred hull ribs rising up through the flames so NO fire ever appears to float on empty water!
      for (const rf of [-0.62, -0.22, 0.22, 0.62]) {
        const ra = rf * halfL;
        box(ra - 0.32, 1.55, -halfW - 0.12, ra + 0.32, 3.35, -halfW + 0.38, 0x1e1614);
        box(ra - 0.32, 1.55,  halfW - 0.38, ra + 0.32, 3.15,  halfW + 0.12, 0x1e1614);
      }
      gbox(-dhL * 0.48, 1.58, -dhW * 0.65, dhL * 0.48, 1.92, dhW * 0.65, 0xd45614);
      // Vivid broken-block orange fire reflections shimmering across the dark river!
      addWaterReflection(cx, cz + (alongZ ? halfL * 0.25 : halfW), 3.8, 11.5, true, opts.seedIdx);
    }

    // Tall mast & bright furled light-beige sail (收着的浅色帆!) + Cao Wei red battle pennant
    if (opts.mast !== false) {
      const mPos = -halfL * 0.18;
      const mH = burn ? 6.6 : (opts.tower ? 9.8 : 7.8);
      box(mPos - 0.28, 1.55, -0.28, mPos + 0.28, 1.55 + mH, 0.28, burn ? 0x221b18 : 0x8a6a48);
      if (!burn) {
        const sW = halfW * 1.15;
        const yYard = 1.55 + mH - 1.3;
        // Cross-yard & bulky BRIGHT LIGHT-BEIGE FURLED SAIL rolled along the yardarm (immediately readable from 35° combat cam!)
        box(mPos - 0.26, yYard, -sW, mPos + 0.26, yYard + 0.32, sW, cSailB);
        box(mPos - 0.48, yYard - 0.85, -sW * 0.92, mPos + 0.56, yYard + 0.05, sW * 0.92, cSail, 0xe8dec8);
        for (let bz = -sW * 0.72; bz <= sW * 0.72; bz += sW * 0.48) {
          box(mPos - 0.52, yYard - 0.88, bz - 0.12, mPos + 0.60, yYard + 0.10, bz + 0.12, cSailB);
        }
        // Lower folded sail drop + crimson stripe
        box(mPos + 0.14, yYard - 2.35, -sW * 0.78, mPos + 0.42, yYard - 0.85, sW * 0.78, cSail);
        box(mPos + 0.16, yYard - 1.75, -sW * 0.76, mPos + 0.44, yYard - 1.35, sW * 0.76, cStrake);
        // Masthead crimson pennant
        box(mPos + 0.2, 1.55 + mH - 0.8, -0.1, mPos + 2.4, 1.55 + mH - 0.15, 0.1, cStrake);
      } else {
        // Charred broken cross-yard arm & jagged mast stub rising through the fire
        box(mPos - 0.24, 1.55 + mH - 1.6, -halfW * 0.85, mPos + 0.24, 1.55 + mH - 1.2, halfW * 0.65, 0x221b18);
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
  // Left flank (Port, x ≈ -26.8 leaves ~5.5m of open dark-blue river outside our West gunwale while showing the lower neighbor ship's deck, bright furled beige sail & lantern row right in the left side of combat cam!)
  addWarship(-26.8, -8.5, 7.6, 3.0, true,  { burning: true,  haze: 0.03, seedIdx: 1 });
  addWarship(-26.6,  8.5, 7.2, 2.9, true,  { burning: false, haze: 0.03, tower: true, seedIdx: 2 });
  addWarship(-37.8, -1.5, 8.0, 3.1, true,  { burning: false, haze: 0.12, seedIdx: 3 });
  addWarship(-38.2, 15.5, 7.4, 2.9, true,  { burning: false, haze: 0.14, seedIdx: 4 });
  // Iron chains mooring our Main Flagship to Port warships across the dark water strip!
  addChainLinkLine(-18.6, -6.5, -23.8, -6.5, -0.7);
  addChainLinkLine(-18.6,  5.5, -23.6,  5.5, -0.7);
  addChainLinkLine(-18.6, 12.0, -23.6, 12.0, -0.7);

  // Right flank (Starboard beyond East Chained Warship, x ≈ +27.4 & +37.8, clear of row 10 east exit!)
  addWarship(27.4, -11.5, 7.4, 2.9, true, { burning: false, haze: 0.04, tower: true, seedIdx: 5 });
  addWarship(27.6,  11.8, 7.0, 2.8, true, { burning: false, haze: 0.05, seedIdx: 6 });
  addWarship(38.5,  -1.0, 8.0, 3.1, true, { burning: false, haze: 0.12, seedIdx: 7 });
  addChainLinkLine(18.6, -9.0, 24.5, -9.0, -0.6);
  addChainLinkLine(18.6, 10.5, 24.8, 10.5, -0.6);

  // --- NORTH LAYER 1 (z = -24 .. -36): First Vanguard Row of Chained Warships right ahead of the Flagship Prow (visible at top edge of combat cam!) ---
  addWarship(-31.5, -27.5, 8.2, 3.1, false, { burning: false, haze: 0.08, tower: true, seedIdx: 8 });
  addWarship(-16.5, -28.0, 8.0, 3.0, false, { burning: true,  haze: 0.07, seedIdx: 9 });
  addWarship( -3.5, -24.8, 7.4, 2.8, false, { burning: false, haze: 0.05, tower: false, seedIdx: 99 }); // bright beige furled sail & lantern row peeking right above prow!
  addWarship(  1.5, -36.5, 8.8, 3.2, false, { burning: true,  haze: 0.11, seedIdx: 10 });
  addWarship( 24.5, -28.0, 7.8, 3.0, false, { burning: true,  haze: 0.09, seedIdx: 11 });
  addWarship( 42.0, -31.5, 8.0, 3.0, false, { burning: false, haze: 0.15, tower: true, seedIdx: 12 });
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
