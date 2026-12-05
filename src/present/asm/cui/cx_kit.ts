// 崔府场景共用的体素部件（汉魏建筑规制：平直深出檐黑瓦顶、厚重青石须弥台基、朱漆廊柱、环首刀架、汉式连枝铜灯）。
// 按实物划分材质，大面用整块颜色，绝无逐格随机碎点与斜线阶梯。
import type { Ctx, Mood } from '../../scenes/stage';
import { CELL } from '../../bestiary/kit';
import { AREA, M, type W } from '../../scenes/props';
import { loc, locM, type Bx, type P3 } from '../../scenes/k_village';

export const CX = {
  brickD: 0x4c4e54, plaster: 0xe6e0d4, plasterD: 0xc6bfb2, ink: 0x1c1a20, inkL: 0x2c2a30,
  tile: 0x30333a, tileD: 0x22252b, tileL: 0x484b54,
  red: 0xc23026, redD: 0x8e1e18, wood: 0x4a3626, woodD: 0x34261c,
  stone: 0x8c8f96, stoneD: 0x6c7078, stoneL: 0xa8acb2, bronze: 0x8a763e, bronzeD: 0x62522a, bronzeL: 0xb89a50,
  plum: 0x362420, plumD: 0x221614, blossom: 0xe4364a, blossomL: 0xfc6c7c, bamboo: 0x4a6a4a, bambooD: 0x34503a, bambooL: 0x6a8a5a,
  snow: 0xe0e7f0, steel: 0xd8dee8, steelD: 0x8a92a0, jade: 0x7a9a88, gold: 0xd6a844,
};
/** T4 场景观感（12-05 返工）：崔府「深宅、暖灯、红白」高对比雪夜：
 *  明净冷月衬出白雪与白粉墙，暖黄灯火正面补光让朱漆柱门栏与檐下暖灯笼鲜明跳出，与下邳青灰寒水彻底分开。 */
export const CX_NIGHT: Partial<Mood> = {
  bg: 0x0e111e, fog: 0x1c2030, fogD: 0.020,
  hemiSky: 0x8696c0, hemiGround: 0x988874, hemiI: 1.55,
  moon: 0xb6ccf8, moonI: 2.05, key: 0xffb874, keyI: 2.35,
  mist: 0x4a4c66, mistA: 0.045, exposure: 1.24, bloomT: 1.05,
  skyTop: 0x060a18, skyMid: 0x121b34, skyHor: 0x283656,
  skyDisc: [0.28, 0.21, -1], skyDiscCol: [1.0, 1.06, 1.16],
  skyStyle: {
    horGlow: 0x405274, groundCol: 0x3e485c,
    cloudCol: 0x1c2640, cloudTop: 0x344464, cloudLit: 0x4c6082,
    stars: 0.68, cloudCover: 0.52, discKind: 'moon', discSize: 0.034,
    glowAz: 0.26, glowFocus: 0.25, drift: 0.9,
  },
};
export const frame = (w: W, x: number, z: number, r = 0) => loc(w, M(x), M(z), r);
/** lift a local box writer vertically by `dy` cells so columns, bamboo & furniture stand cleanly on terraces */
export const up = (B: Bx, dy: number): Bx => (x0, y0, z0, x1, y1, z1, c, g) => B(x0, y0 + dy, z0, x1, y1 + dy, z1, c, g);
export const faceOf = (s: number) => (s > 0 ? 3 : s < 0 ? 1 : 0);
export const orient = (p: { z: number; s: number }) => (p.z < -8.6 ? 0 : faceOf(p.s));
export const wp = (x: number, z: number, r: number, lx: number, y: number, lz: number): P3 => locM(M(x), M(z), r, lx, y, lz);

export function paintFloor(c: Ctx, color: (X: number, Z: number, x: number, z: number) => number) {
  for (let X = M(AREA.x0 - 6); X <= M(AREA.x1 + 6); X++) for (let Z = M(AREA.z0 - 8); Z <= M(AREA.z1 + 4); Z++) {
    c.w.set(X, -1, Z, color(X, Z, (X + 0.5) * CELL, (Z + 0.5) * CELL));
  }
}

/** 宽板连续铺同色，每一板带一段横接缝，棋盘状的明暗会把木板看成小块砖。 */
export function planks(across: number, along: number, body: number, joint: number) {
  const board = Math.floor(across / 8);
  return across - board * 8 === 7 || (along + board * 21) % 42 === 0 ? joint : body;
}

/** a black tile roof over local [x0..x1] × [z0..z1] from y: tiers stepping in front and back (Han-Wei: flat, heavy, no upturned eaves),
 *  one dark ridge carries across the roof. Returns the top y */
export function roofK(B: Bx, x0: number, x1: number, z0: number, z1: number, y: number, tiers = 2) {
  const D = z1 - z0 + 1; let top = y;
  for (let i = 0; i < tiers; i++) { const k = Math.round(D * i * 0.24), a = z0 + k, b = z1 - k, ya = y + i * 3, yb = ya + 2;
    B(x0, ya, a, x1, yb, b, CX.tile); B(x0, yb, a, x1, yb, b, CX.tileL); B(x0, ya, a, x1, ya, a, CX.tileD); B(x0, ya, b, x1, ya, b, CX.tileD);
    top = yb; }
  const zc = Math.round((z0 + z1) / 2); B(x0, top + 1, zc - 2, x1, top + 2, zc + 2, CX.ink); for (const e of [x0, x1 - 2]) B(e, top + 1, zc - 2, e + 2, top + 4, zc + 2, CX.ink);
  return top + 4;
}

/** a red column on a stone base (a cross-section that reads round: a square with the corners cut), its top under a bracket block */
export function column(B: Bx, x: number, z: number, H: number) {
  B(x - 3, 0, z - 3, x + 3, 2, z + 3, CX.stone); B(x - 3, 2, z - 3, x + 3, 2, z + 3, CX.stoneL);
  B(x - 2, 3, z - 1, x + 2, H, z + 1, CX.red); B(x - 1, 3, z - 2, x + 1, H, z + 2, CX.red); B(x + 2, 3, z - 1, x + 2, H, z + 1, CX.redD);
  B(x - 3, H + 1, z - 3, x + 3, H + 2, z + 3, CX.wood);
}

/** an old plum tree: a dark crooked trunk in stepped offsets, three branches out flat, red blossom in small clumps on the branch tips
 *  (whole 2-cell clumps, never single cells), snow on the branches */
export function plum(B: Bx, x: number, z: number, H: number, seed: number) {
  const s = seed % 2 ? 1 : -1;
  B(x - 2, 0, z - 2, x + 2, Math.round(H * 0.4), z + 2, CX.plum); B(x - 2 + s * 2, Math.round(H * 0.4), z - 2, x + 2 + s * 2, Math.round(H * 0.7), z + 2, CX.plum);
  B(x - 1 + s * 3, Math.round(H * 0.7), z - 1, x + 1 + s * 3, H, z + 1, CX.plumD);
  const tips: Array<[number, number, number]> = [];
  for (const [dx, dz, y, L] of [[1, 0, 0.5, 14], [-1, 0, 0.75, 12], [0, 1, 0.9, 10], [0, -1, 0.62, 9]] as const) {
    const yy = Math.round(H * y), bx = x + s * 2, ex = bx + dx * L, ez = z + dz * L;
    B(Math.min(bx, ex), yy, Math.min(z, ez), Math.max(bx, ex), yy + 1, Math.max(z, ez), CX.plum); B(Math.min(bx, ex), yy + 2, Math.min(z, ez), Math.max(bx, ex), yy + 2, Math.max(z, ez), CX.snow);
    tips.push([ex, yy, ez]);
  }
  for (const [tx, ty, tz] of tips) { B(tx - 1, ty + 1, tz - 1, tx + 1, ty + 2, tz + 1, CX.blossom); B(tx, ty + 3, tz - 1, tx + 1, ty + 3, tz, CX.blossomL); }
}
/** a stand of bamboo: a row of straight culms with nodes every 6 cells, leaf clumps at the tops in two greens, a dusting of snow */
export function bamboo(B: Bx, x0: number, x1: number, z: number, H: number, seed: number) {
  for (let x = x0, i = 0; x <= x1; x += 4, i++) {
    const h = H - ((i * 7 + seed) % 3) * 6, zz = z + ((i * 5 + seed) % 3) - 1;
    B(x, 0, zz, x + 1, h, zz + 1, CX.bamboo); for (let y = 6; y < h; y += 6) B(x, y, zz, x + 1, y, zz + 1, CX.bambooD);
    B(x - 3, h - 8, zz - 3, x + 4, h - 3, zz + 4, CX.bambooD); B(x - 2, h - 3, zz - 2, x + 3, h + 1, zz + 3, CX.bambooL); B(x - 2, h + 2, zz - 2, x + 3, h + 2, zz + 3, CX.snow);
  }
}

/** the garden wall with a flat heavy Han-Wei roofed top (plaster on a substantial granite/brick foot, two-tier black coping) */
export function gardenWall(B: Bx, x0: number, x1: number, z: number, H: number) {
  B(x0, -1, z - 2, x1, 4, z + 2, CX.brickD); B(x0, 5, z - 2, x1, H, z + 2, CX.plaster); B(x0, 5, z - 2, x1, 5, z + 2, CX.plasterD);
  B(x0, H + 1, z - 4, x1, H + 1, z + 4, CX.tileD); B(x0, H + 2, z - 3, x1, H + 3, z + 3, CX.tile); B(x0, H + 4, z - 1, x1, H + 4, z + 1, CX.tileL);
}

/** a rack of Han ring-pommelled blades (环首刀架) along local x facing +z: two black lacquer posts, two rails, blades hanging point-down */
export function bladeRack(B: Bx, x0: number, x1: number, z: number, y0: number, n: number, seed: number) {
  B(x0, y0, z, x0 + 1, y0 + 30, z + 1, CX.ink); B(x1 - 1, y0, z, x1, y0 + 30, z + 1, CX.ink); B(x0, y0 + 27, z, x1, y0 + 28, z + 1, CX.inkL); B(x0, y0 + 8, z, x1, y0 + 9, z + 1, CX.inkL);
  const step = Math.max(3, Math.floor((x1 - x0 - 4) / n));
  for (let i = 0, x = x0 + 3; i < n && x < x1 - 2; i++, x += step) {
    if ((i * 7 + seed) % 5 === 4) continue;
    B(x - 1, y0 + 24, z + 2, x + 1, y0 + 27, z + 2, 0xc8ccd4); B(x, y0 + 25, z + 2, x, y0 + 26, z + 2, null);
    B(x, y0 + 21, z + 2, x, y0 + 23, z + 2, 0x2a1e18); B(x - 1, y0 + 20, z + 2, x + 1, y0 + 20, z + 2, 0x6a6e78);
    B(x, y0 + 4, z + 2, x, y0 + 19, z + 2, CX.steel); if (i % 2) B(x, y0 + 10, z + 2, x, y0 + 12, z + 2, CX.steelD);
    B(x + 1, y0 + 22, z + 3, x + 1, y0 + 24, z + 3, CX.red);
  }
}

/** Low horizontal Han ring-pommel blade display stand (矮式横置环首刀架, height 8 cells — camera-safe for south screens & indoor plinths!) */
export function lowBladeStand(B: Bx, x0: number, x1: number, z: number, y0: number) {
  if (x1 - x0 < 14) return;
  B(x0, y0, z, x1, y0 + 1, z + 3, CX.ink);
  for (const px of [x0 + 3, x1 - 4]) B(px, y0 + 2, z + 1, px + 1, y0 + 7, z + 2, CX.redD);
  // two tiered horizontal Han ring-pommel blades facing local +z
  for (const [ry, len] of [[y0 + 4, 0], [y0 + 7, 2]] as const) {
    const bx0 = x0 + 1 + len, bx1 = x1 - 1 - len;
    B(bx0, ry, z + 2, bx0 + 2, ry + 1, z + 2, CX.gold); // ring pommel
    B(bx0 + 3, ry, z + 2, bx0 + 5, ry, z + 2, 0x2a1e18); // cord-wrapped grip
    B(bx0 + 6, ry, z + 2, bx1, ry, z + 2, CX.steel);     // gleaming straight Han blade
  }
}

/** Han-Wei tall multi-branch bronze candelabra lamp (汉式连枝铜灯) — grounded pedestal, slender bronze stem, tiered branching lamp pans & warm flames */
export function bronzeLamp(B: Bx, x: number, y0: number, z: number, tall = 26, lit = true): P3 {
  B(x - 4, y0, z - 4, x + 4, y0 + 1, z + 4, CX.bronzeD);
  B(x - 3, y0 + 2, z - 3, x + 3, y0 + 3, z + 3, CX.bronze);
  B(x - 1, y0 + 4, z - 1, x + 1, y0 + tall, z + 1, CX.bronzeD);
  // lower pair of horizontal lamp branches
  const midY = y0 + Math.round(tall * 0.56);
  B(x - 7, midY, z - 1, x + 7, midY + 1, z + 1, CX.bronze);
  for (const s of [-6, 6]) {
    B(x + s - 1, midY + 2, z - 1, x + s + 1, midY + 2, z + 1, CX.bronzeL);
    if (lit) B(x + s, midY + 3, z, x + s, midY + 5, z, 0xf5b660, 1);
  }
  // upper pair + crowning central lamp pan
  const topY = y0 + tall;
  B(x - 5, topY - 3, z - 1, x + 5, topY - 2, z + 1, CX.bronze);
  for (const s of [-5, 5]) {
    B(x + s - 1, topY - 1, z - 1, x + s + 1, topY - 1, z + 1, CX.bronzeL);
    if (lit) B(x + s, topY, z, x + s, topY + 2, z, 0xf5b660, 1);
  }
  B(x - 2, topY + 1, z - 2, x + 2, topY + 1, z + 2, CX.bronzeL);
  if (lit) B(x - 1, topY + 2, z - 1, x + 1, topY + 4, z + 1, 0xffca72, 1);
  return [x, topY + 3, z];
}
