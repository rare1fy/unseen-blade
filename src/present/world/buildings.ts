// 大地图的建筑部件（汉式）：台基、夯土 / 粉墙、朱柱、两三层平板退台的瓦顶或草顶（不起翘、不出斜线）、城墙垛口、门楼、塔、栅栏、帐篷。
// 都在本地框里搭：u 横向、v 朝正面，r = 正面朝向（0 = +z 南，1 = +x 东，2 = −z 北，3 = −x 西）。返回碰撞方块（世界米）。
import { Geo } from './geo';

export const C = {
  stone: 0x8a8780, stoneD: 0x6c6a64, stoneL: 0xa4a19a, plaster: 0xd6cdb8, plasterD: 0xb8ae98, earth: 0xa88a60, earthD: 0x8a7350,
  brick: 0x7a7670, brickD: 0x5e5b56, red: 0x8e3b2c, redD: 0x6a2b21, wood: 0x6a5039, woodD: 0x48362a, woodL: 0x8a6c4c,
  tile: 0x4c4e55, tileD: 0x37393f, tileL: 0x60626a, thatch: 0x857660, thatchD: 0x5e523f, thatchL: 0x9e8e72,
  dark: 0x1e1814, cloth: 0xb8a882, clothD: 0x8e7f5e, flag: 0xa8342a, yel: 0xd2a832, cyp: 0x2f4a30, cypL: 0x3c5a38, pine: 0x34502e, pineL: 0x44623a,
  leafA: 0xb0702e, leafB: 0x8a8a3a, bark: 0x4a3a2c, glow: 0xff9a40,
};
export interface Box { x0: number; z0: number; x1: number; z1: number }
type R = 0 | 1 | 2 | 3;

/** a local frame at world (x, y, z) facing r */
export class Frame {
  constructor(readonly g: Geo, readonly x: number, readonly y: number, readonly z: number, readonly r: R, readonly hits: Box[]) {}
  private w(u: number, v: number): [number, number] {
    const { x, z, r } = this;
    return r === 0 ? [x + u, z + v] : r === 1 ? [x + v, z - u] : r === 2 ? [x - u, z - v] : [x - v, z + u];
  }
  /** a box in local metres (u, v from the frame's origin, y from its floor) */
  box(u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, col: number, o: { top?: number; hit?: boolean; unit?: number } = {}) {
    const [a, b] = this.w(u0, v0), [c, d] = this.w(u1, v1);
    this.g.box(Math.min(a, c), this.y + y0, Math.min(b, d), Math.max(a, c), this.y + y1, Math.max(b, d), col, { top: o.top, unit: o.unit });
    if (o.hit) this.hits.push({ x0: Math.min(a, c), z0: Math.min(b, d), x1: Math.max(a, c), z1: Math.max(b, d) });
  }
  at(du: number, dy: number, dv: number) { const [x, z] = this.w(du, dv); return new Frame(this.g, x, this.y + dy, z, this.r, dy < 1.5 ? this.hits : []); }
}

/** a flat roof in tiers stepping in front and back (and on the ends for `hip` tiers); returns the top */
export function roof(F: Frame, hw: number, hd: number, y: number, kind: 'tile' | 'thatch' | 'red', tiers = 2, hip = 1) {
  const body = kind === 'tile' ? C.tile : kind === 'thatch' ? C.thatch : C.tile, top = kind === 'tile' ? C.tileL : kind === 'thatch' ? C.thatchL : C.tileL;
  const edge = kind === 'thatch' ? C.thatchD : C.tileD, th = kind === 'thatch' ? 0.55 : 0.45;
  let iu = 0, iv = 0, ya = y;
  for (let i = 0; i < tiers; i++) {
    if (i > 0) { iv += hd * 0.3; if (i < hip) iu += hd * 0.3; }
    if (hd - iv < 0.5) break;
    F.box(-hw + iu, ya, -hd + iv, hw - iu, ya + th, hd - iv, i === 0 ? edge : body, { top: top });
    ya += th;
  }
  // the ridge, its ends raised one step (the Han ridge)
  F.box(-hw + iu + 0.4, ya, -0.35, hw - iu - 0.4, ya + 0.35, 0.35, edge);
  if (kind !== 'thatch') for (const s of [-1, 1]) F.box(s * (hw - iu - 0.4) - 0.35, ya, -0.4, s * (hw - iu - 0.4) + 0.35, ya + 0.7, 0.4, edge);
  return ya + 0.7;
}

export interface HallOpt { w: number; d: number; h: number; roof?: 'tile' | 'thatch'; wall?: number; base?: number; cols?: boolean; tiers?: number; hip?: number; door?: boolean; lit?: boolean; burnt?: boolean }
/** a hall / house: a stone footing, walls, a dark door and windows on the front, red columns along a porch, the stepped roof */
export function hall(F: Frame, o: HallOpt) {
  const hw = o.w / 2, hd = o.d / 2, b = o.base ?? 0.4, wall = o.wall ?? C.plaster, wd = wall === C.plaster ? C.plasterD : C.earthD;
  F.box(-hw - 0.5, -0.5, -hd - 0.5, hw + 0.5, b, hd + 0.5, C.stoneD, { top: C.stone, hit: true });
  const porch = o.cols ? 1.4 : 0;
  F.box(-hw, b, -hd, hw, b + o.h, hd - porch, wall, { hit: true });
  F.box(-hw, b, -hd, hw, b + 0.5, hd - porch + 0.02, wd);
  if (o.door !== false) F.box(-0.8, b, hd - porch, 0.8, b + Math.min(2.4, o.h - 0.3), hd - porch + 0.04, o.lit ? 0x6a3818 : C.dark);
  for (const s of [-1, 1]) if (hw > 2.6) F.box(s * hw * 0.55 - 0.55, b + 1.1, hd - porch, s * hw * 0.55 + 0.55, b + 2.0, hd - porch + 0.04, o.lit ? 0xc08848 : C.dark);
  if (o.cols) { const n = Math.max(2, Math.round(o.w / 3)); for (let i = 0; i <= n; i++) { const u = -hw + 0.2 + (o.w - 0.4) * i / n; F.box(u - 0.2, b, hd - 0.4, u + 0.2, b + o.h, hd, C.red); } F.box(-hw, b + o.h - 0.4, hd - 0.45, hw, b + o.h, hd, C.redD); }
  F.box(-hw - 0.1, b + o.h - 0.25, -hd - 0.1, hw + 0.1, b + o.h, hd + 0.1, C.woodD);
  if (o.burnt) return b + o.h;
  return roof(F, hw + 0.9, hd + 0.9, b + o.h, o.roof ?? 'tile', o.tiers ?? 2, o.hip ?? 1);
}
/** a stretch of wall along local u (from u0 to u1, centred on v = 0), t thick, h high; crenellated: merlons on the outer (−v) edge */
export function wall(F: Frame, u0: number, u1: number, t: number, h: number, o: { col?: number; cren?: boolean; cap?: 'tile' | 'none' } = {}) {
  const col = o.col ?? C.brick;
  F.box(u0, -0.5, -t / 2, u1, h, t / 2, col, { hit: true, top: o.cren ? C.stoneD : col });
  F.box(u0, -0.5, -t / 2 - 0.05, u1, 0.6, t / 2 + 0.05, C.stoneD);
  if (o.cren) for (let u = u0 + 0.4; u + 0.9 <= u1; u += 1.8) F.box(u, h, -t / 2, u + 0.9, h + 0.9, -t / 2 + 0.5, col);
  if (o.cap === 'tile') { F.box(u0 - 0.1, h, -t / 2 - 0.3, u1 + 0.1, h + 0.3, t / 2 + 0.3, C.tileD); F.box(u0, h + 0.3, -t / 2 + 0.1, u1, h + 0.5, t / 2 - 0.1, C.tile); }
}
/** a city / pass gate: two piers with a dark arch between them across a wall of thickness t, the gate tower on top */
export function gate(F: Frame, span: number, t: number, h: number, o: { open: number; arch: number; tower: 1 | 2 | 3; col?: number; lit?: boolean }) {
  const col = o.col ?? C.brick, ho = o.open / 2;
  F.box(-span / 2, -0.5, -t / 2, -ho, h, t / 2, col, { hit: true }); F.box(ho, -0.5, -t / 2, span / 2, h, t / 2, col, { hit: true });
  F.box(-ho, o.arch, -t / 2, ho, h, t / 2, col);
  F.box(-ho - 0.3, o.arch - 0.3, -t / 2 - 0.06, ho + 0.3, o.arch, t / 2 + 0.06, C.stoneD);
  F.box(-ho, -0.5, -t / 2 + 0.3, ho, o.arch, -t / 2 + 0.36, C.dark);   // (the far mouth of the passage, dark)
  for (let u = -span / 2 + 0.4; u + 0.9 <= span / 2; u += 1.8) { F.box(u, h, t / 2 - 0.5, u + 0.9, h + 0.9, t / 2, col); F.box(u, h, -t / 2, u + 0.9, h + 0.9, -t / 2 + 0.5, col); }
  // the tower: one to three storeys, each smaller, red columns, a roof between
  let y = h, w = Math.min(span - 2, o.open * 3.2), d = t - 1;
  for (let i = 0; i < o.tower; i++) {
    const T = F.at(0, y, 0), top = hall(T, { w, d, h: i === 0 ? 3.2 : 2.6, cols: true, base: 0.2, door: true, lit: o.lit, tiers: i === o.tower - 1 ? 3 : 1, hip: i === o.tower - 1 ? 2 : 1 });
    y += i === o.tower - 1 ? top : 0.2 + (i === 0 ? 3.2 : 2.6) + 0.5; w *= 0.78; d *= 0.8;
  }
  return y;
}
/** a square pagoda of n storeys: a stone base, each storey a little smaller with a wide eave slab, a spire */
export function pagoda(F: Frame, n: number, s: number) {
  F.box(-s / 2 - 1, -0.5, -s / 2 - 1, s / 2 + 1, 0.8, s / 2 + 1, C.stoneD, { top: C.stone, hit: true });
  let y = 0.8, k = s / 2;
  for (let i = 0; i < n; i++) {
    const hh = i === 0 ? 2.8 : 1.9;
    F.box(-k, y, -k, k, y + hh, k, C.plaster, { hit: i === 0 });
    F.box(-0.5, y + 0.2, k, 0.5, y + Math.min(1.6, hh - 0.3), k + 0.04, C.dark);
    y += hh; F.box(-k - 0.9, y, -k - 0.9, k + 0.9, y + 0.4, k + 0.9, C.tileD, { top: C.tile }); F.box(-k - 0.4, y + 0.4, -k - 0.4, k + 0.4, y + 0.7, k + 0.4, C.tile);
    y += 0.7; k *= 0.84;
  }
  F.box(-0.25, y, -0.25, 0.25, y + 2.2, 0.25, 0x8a7a4a); F.box(-0.5, y + 0.6, -0.5, 0.5, y + 0.9, 0.5, 0x8a7a4a);
}
/** a log palisade along local u: posts 0.4 wide with small gaps, pointed by a narrower top block */
export function palisade(F: Frame, u0: number, u1: number, h: number) {
  for (let u = u0; u + 0.4 <= u1; u += 0.5) { const hh = h + ((Math.round(u * 2) % 3) - 1) * 0.25; F.box(u, -0.3, -0.2, u + 0.4, hh, 0.2, C.wood, { top: C.woodL }); F.box(u + 0.1, hh, -0.1, u + 0.3, hh + 0.3, 0.1, C.woodD); }
}
/** a stepped tent (canvas in three flat tiers), a dark flap on the front */
export function tent(F: Frame, w: number, d: number) {
  F.box(-w / 2, 0, -d / 2, w / 2, 0.9, d / 2, C.cloth, { hit: true, top: C.clothD });
  F.box(-w / 2, 0.9, -d / 2 + d * 0.18, w / 2, 1.6, d / 2 - d * 0.18, C.cloth, { top: C.clothD });
  F.box(-w / 2, 1.6, -d * 0.12, w / 2, 2.1, d * 0.12, C.clothD);
  F.box(-0.5, 0, d / 2, 0.5, 1.2, d / 2 + 0.04, C.dark);
}
export function watchtower(F: Frame, h: number) {
  for (const [a, b] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) F.box(a - 0.18, -0.3, b - 0.18, a + 0.18, h, b + 0.18, C.wood, { hit: true });
  F.box(-1.6, h, -1.6, 1.6, h + 0.3, 1.6, C.woodD, { top: C.wood }); F.box(-1.6, h + 0.3, -1.6, 1.6, h + 1.0, -1.4, C.wood); F.box(-1.6, h + 0.3, 1.4, 1.6, h + 1.0, 1.6, C.wood);
  roof(F.at(0, h + 2.2, 0), 1.9, 1.9, 0, 'thatch', 2, 2);
  for (const [a, b] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) F.box(a - 0.1, h + 0.3, b - 0.1, a + 0.1, h + 2.2, b + 0.1, C.woodD);
}
export function banner(F: Frame, h: number, col = C.flag) {
  F.box(-0.08, 0, -0.08, 0.08, h, 0.08, C.woodD);
  F.box(0.08, h - 2.2, -0.05, 1.1, h - 0.2, 0.05, col);
}

// ------------------------------------------------------------------ trees and rocks (straight blocks, tiers stepping in)
export function cypress(g: Geo, x: number, y: number, z: number, s = 1) {
  g.box(x - 0.28 * s, y - 0.3, z - 0.28 * s, x + 0.28 * s, y + 2.4 * s, z + 0.28 * s, C.bark);
  g.box(x - 1.3 * s, y + 1.8 * s, z - 1.3 * s, x + 1.3 * s, y + 4.6 * s, z + 1.3 * s, C.cyp, { top: C.cypL });
  g.box(x - 1.0 * s, y + 4.6 * s, z - 1.0 * s, x + 1.0 * s, y + 7.2 * s, z + 1.0 * s, C.cyp, { top: C.cypL });
  g.box(x - 0.6 * s, y + 7.2 * s, z - 0.6 * s, x + 0.6 * s, y + 8.8 * s, z + 0.6 * s, C.cypL);
}
export function pine(g: Geo, x: number, y: number, z: number, s = 1, snow = false) {
  const L = snow ? 0xd8dee6 : C.pineL;
  g.box(x - 0.22 * s, y - 0.3, z - 0.22 * s, x + 0.22 * s, y + 2.2 * s, z + 0.22 * s, C.bark);
  g.box(x - 1.8 * s, y + 1.6 * s, z - 1.8 * s, x + 1.8 * s, y + 2.6 * s, z + 1.8 * s, C.pine, { top: L });
  g.box(x - 1.3 * s, y + 2.6 * s, z - 1.3 * s, x + 1.3 * s, y + 3.6 * s, z + 1.3 * s, C.pine, { top: L });
  g.box(x - 0.8 * s, y + 3.6 * s, z - 0.8 * s, x + 0.8 * s, y + 4.6 * s, z + 0.8 * s, C.pine, { top: L });
  g.box(x - 0.35 * s, y + 4.6 * s, z - 0.35 * s, x + 0.35 * s, y + 5.4 * s, z + 0.35 * s, C.pineL);
}
/** a broadleaf (autumn): a trunk and a wide crown of two blocks */
export function broadleaf(g: Geo, x: number, y: number, z: number, s = 1, col = C.leafA) {
  g.box(x - 0.3 * s, y - 0.3, z - 0.3 * s, x + 0.3 * s, y + 2.4 * s, z + 0.3 * s, C.bark);
  g.box(x - 2.0 * s, y + 2.2 * s, z - 1.7 * s, x + 2.0 * s, y + 3.8 * s, z + 1.7 * s, col);
  g.box(x - 1.3 * s, y + 3.8 * s, z - 1.3 * s, x + 1.3 * s, y + 4.6 * s, z + 1.3 * s, col);
}
export function rock(g: Geo, x: number, y: number, z: number, s: number) {
  g.box(x - s, y - 0.4, z - s * 0.8, x + s, y + s * 0.9, z + s * 0.8, 0x7e786e, { top: 0x9a948a });
  g.box(x - s * 0.5, y + s * 0.9, z - s * 0.4, x + s * 0.6, y + s * 1.4, z + s * 0.5, 0x8a8478);
}
