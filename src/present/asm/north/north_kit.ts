// 北出官道（第二入口 · 四大全新地貌）体素建筑与道具核心套件：
//   北一 · 荒驿官道 / 捉夫囚营（nr1_post / nr1_yard）：塞北夯土烽火楼、官驿木廊、捉夫囚笼、拴马桩、拒马、塞北枯杨
//   北二 · 毒雾药谷 / 百草丹炉台（nr2_mire / nr2_kiln）：青灰苔石、青铜三足炼丹炉、晾药竹棚、试药毒缸、垂藤谷树、竹灯
//   北三 · 铁甲军寨 / 虎贲点将台（nr3_camp / nr3_forge）：黑铁玄石、虎贲鎏金大纛、百辟刀兵架、重甲战鼓、炭砧、铁拒马
//   北四 · 函谷雪关 / 函谷玄台大棋盘（nr4_pass / nr4_board）：黑曜雄关城堞、汉白玉黑白巨石棋子柱、鎏金铜鹤灯、雪压孤松、石栏
// 严守 7cm 体素工艺铁律：横平竖直、2–3 阶结构配色、零斜线阶梯、零逐格碎点、零浮空体素。
import { CELL } from '../../bestiary/kit';
import { AREA, M, PLAY, hash, type W } from '../../scenes/props';
import { loc, locM, type P3 } from '../../scenes/k_village';
import type { Ctx } from '../../scenes/stage';
import type { Rect } from '../types';
import { northInfill } from './north_infill';

export { northInfill };

export type BoxFn = (
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  col: number | null, glow?: number,
) => void;

export const NR = {
  // 北一 荒驿官道（风沙天灰白黄土 + 深褐木构驿站/拒马 + 官军暗红旗）
  ochre: 0xaba496, ochreD: 0x868073, ochreL: 0xc4beb1,
  earthW: 0x9f988a, earthD: 0x767064, earthL: 0xb8b2a5,
  postWood: 0x543420, postWoodD: 0x362013, postWoodL: 0x70492e,
  flagRed: 0x9c2620, flagRedL: 0xc2382c, flagRedD: 0x661713,
  clayTile: 0x46484b, clayTileD: 0x2e3034, clayTileL: 0x606368,
  straw: 0xb6ad92, strawD: 0x8e866f, strawL: 0xccc5ac,
  // 北二 毒雾药谷（阴冷墨绿青石 + 荧光碧毒 + 青竹）
  mireStone: 0x3b4942, mireStoneD: 0x29342f, mireStoneL: 0x52645b,
  moss: 0x3e5c3c, mossD: 0x284028, mossL: 0x5a7e54,
  bronze: 0x4e6656, bronzeD: 0x324438, bronzeL: 0x72927c,
  venom: 0x2cb458, venomL: 0x66ef88, venomD: 0x165e2e,
  bamboo: 0x6a7848, bambooD: 0x485230, bambooL: 0x86965c,
  slateTile: 0x2c3634, slateTileD: 0x1c2422, slateTileL: 0x42504c,
  // 北三 铁甲军寨（沉铁玄石 + 虎贲鎏金 + 百辟亮钢）
  ironStone: 0x434650, ironStoneD: 0x2f323b, ironStoneL: 0x5a5e6b,
  iron: 0x383c46, ironL: 0x646b7a, ironD: 0x22252d,
  gold: 0xd8a83c, goldD: 0x9c7222, goldL: 0xf4cc68,
  steel: 0xd2dae6, steelD: 0x9ca6b6,
  clothDark: 0x2c2f3a, clothMid: 0x3e4252, clothL: 0x52586c,
  // 北四 函谷玄台（黑曜城石 + 汉白玉 + 寒雪 + 寒松）
  obs: 0x252730, obsL: 0x3b3e4c, obsD: 0x161820,
  marble: 0xc9d0da, marbleD: 0x9ea7b4, marbleL: 0xe6ecf4,
  snow: 0xdce4ee, snowD: 0xb2becd,
  pine: 0x23382e, pineD: 0x16261e, pineL: 0x355044,
  bark: 0x42352c, barkD: 0x2a211c,
  // 共通暖光 / 炉火
  fire: 0xffa842, fireL: 0xffdf88, ember: 0xd86226,
  lampWarm: 0xf2ba68, lampJade: 0x58e882,
};

// ------------------------------------------------------------------ 通用坐标框与安全封装
export function makeFrame(w: W, wx: number, wz: number, r = 0): BoxFn {
  return loc(w, M(wx), M(wz), r);
}
export const frame = makeFrame;
export const up = (B: BoxFn, dy: number): BoxFn =>
  (x0, y0, z0, x1, y1, z1, col, glow = 0) => B(x0, y0 + dy, z0, x1, y1 + dy, z1, col, glow);
export const faceOf = (s: number) => (s > 0 ? 3 : s < 0 ? 1 : 0);
export const orient = (p: { z: number; s: number }) => (p.z < -8.6 ? 0 : faceOf(p.s));
export const wp = (wx: number, wz: number, r: number, lx: number, y: number, lz: number): P3 =>
  locM(M(wx), M(wz), r, lx, y, lz);

export function safeLight(c: Ctx, pos: P3, col: number, intensity: number, dist: number) {
  if (typeof (c as Partial<Ctx>).light === 'function') c.light(pos, col, intensity, dist);
}
export function safeAmbient(c: Ctx, a: Parameters<Ctx['ambient']>[0]) {
  if (typeof (c as Partial<Ctx>).ambient === 'function') c.ambient(a);
}

export function clearRect(w: W, q: Rect) {
  const X0 = M(q.x0), Z0 = M(q.z0), X1 = M(q.x1) - 1, Z1 = M(q.z1) - 1;
  w.box(X0, 0, Z0, X1, 46, Z1, null);
}

/** Paint flat arena & outer ground voxels smoothly covering PLAY, AREA, wings, and far() structures so zero props float. */
export function paintGround(c: Ctx, fn: (X: number, Z: number, x: number, z: number) => number) {
  const x0 = M(Math.min(PLAY.x0 - 13, AREA.x0 - 7));
  const x1 = M(Math.max(PLAY.x1 + 13, AREA.x1 + 7));
  const z0 = M(Math.min(PLAY.z0 - 13, AREA.z0 - 7));
  const z1 = M(Math.max(PLAY.z1 + 12, AREA.z1 + 5));
  for (let X = x0; X <= x1; X++) {
    const x = (X + 0.5) * CELL;
    for (let Z = z0; Z <= z1; Z++) {
      c.w.set(X, -1, Z, fn(X, Z, x, (Z + 0.5) * CELL));
    }
  }
}

/** Calm running-bond stone paving (NO high-contrast checkerboard alternation — preserves crisp combat readability!). */
export function flagstone(X: number, Z: number, sx: number, sz: number, main: number, seam: number, alt?: number): number {
  const bz = Math.floor(Z / sz);
  const shift = (bz & 1) ? Math.floor(sx * 0.5) : 0;
  const xs = X + shift;
  const bx = Math.floor(xs / sx);
  const ox = ((xs % sx) + sx) % sx, oz = ((Z % sz) + sz) % sz;
  if (ox === 0 || oz === 0) return seam;
  if (alt != null && hash(bx, bz, 47) < 0.32) return alt;
  return main;
}

/** Axis-aligned multi-tier Han/regional hipped tile roof (zero diagonal stairs, 100% supported tiers). Returns top Y. */
export function tieredRoof(
  B: BoxFn,
  x0: number, x1: number, z0: number, z1: number, y0: number,
  pal: { body: number; dark: number; light: number; snow?: number; ridge?: number },
  o: { tiers?: number; th?: number; alongZ?: boolean; stepX?: number; stepZ?: number; finials?: boolean } = {},
): number {
  const tiers = o.tiers ?? 2;
  const th = o.th ?? 4;
  const alongZ = !!o.alongZ;
  let ya = y0;
  let a = Math.min(x0, x1), b = Math.max(x0, x1);
  let c = Math.min(z0, z1), e = Math.max(z0, z1);
  for (let i = 0; i < tiers; i++) {
    if (i > 0) {
      const sx = o.stepX ?? (alongZ ? 4 : 3);
      const sz = o.stepZ ?? (alongZ ? 3 : 4);
      a += sx; b -= sx; c += sz; e -= sz;
    }
    if (a + 2 > b || c + 2 > e) break;
    B(a, ya, c, b, ya + th - 1, e, pal.body);
    if (i === 0) {
      B(a, ya, c, b, ya, c, pal.dark);
      B(a, ya, e, b, ya, e, pal.dark);
      B(a, ya, c, a, ya, e, pal.dark);
      B(b, ya, c, b, ya, e, pal.dark);
    }
    if (alongZ) {
      for (let z = c + 2; z <= e - 2; z += 4) B(a, ya + th - 1, z, b, ya + th - 1, z, pal.light);
    } else {
      for (let x = a + 2; x <= b - 2; x += 4) B(x, ya + th - 1, c, x, ya + th - 1, e, pal.light);
    }
    if (pal.snow != null) {
      B(a, ya + th - 1, e, b, ya + th - 1, e, pal.snow);
      B(a, ya + th - 1, c, b, ya + th - 1, c, pal.snow);
    }
    ya += th;
  }
  const ridgeCol = pal.ridge ?? pal.dark;
  if (alongZ) {
    const mx = Math.round((a + b) / 2);
    B(mx - 1, ya, c + 1, mx + 1, ya + 2, e - 1, ridgeCol);
    B(mx, ya + 3, c + 2, mx, ya + 3, e - 2, pal.snow ?? pal.light);
    if (o.finials && e - c >= 8) {
      B(mx - 1, ya, c, mx + 1, ya + 4, c + 2, ridgeCol);
      B(mx - 1, ya, e - 2, mx + 1, ya + 4, e, ridgeCol);
    }
  } else {
    const mz = Math.round((c + e) / 2);
    B(a + 1, ya, mz - 1, b - 1, ya + 2, mz + 1, ridgeCol);
    B(a + 2, ya + 3, mz, b - 2, ya + 3, mz, pal.snow ?? pal.light);
    if (o.finials && b - a >= 8) {
      B(a, ya, mz - 1, a + 2, ya + 4, mz + 1, ridgeCol);
      B(b - 2, ya, mz - 1, b, ya + 4, mz + 1, ridgeCol);
    }
  }
  return ya + (o.finials ? 5 : 4);
}

// ------------------------------------------------------------------ 北一：荒驿官道建筑件
/** 捉夫囚车木笼（100% 落地连接） */
export function buildPrisonCage(B: BoxFn, x: number, z: number) {
  B(x - 10, 0, z - 7, x + 10, 2, z + 7, NR.postWoodD);
  B(x - 9, 3, z - 6, x + 9, 3, z + 6, NR.postWood);
  for (let dx = -9; dx <= 9; dx += 3) {
    B(x + dx, 4, z - 6, x + dx, 18, z - 6, NR.iron);
    B(x + dx, 4, z + 6, x + dx, 18, z + 6, NR.iron);
  }
  for (let dz = -4; dz <= 4; dz += 4) {
    B(x - 9, 4, z + dz, x - 9, 18, z + dz, NR.iron);
    B(x + 9, 4, z + dz, x + 9, 18, z + dz, NR.iron);
  }
  B(x - 10, 19, z - 7, x + 10, 20, z + 7, NR.postWood);
  B(x - 10, 21, z - 7, x + 10, 21, z + 7, NR.ochreL);
  // 两侧木车轮紧贴底框
  for (const s of [-1, 1]) {
    B(x - 5, 0, z + s * 8, x + 5, 6, z + s * 8, NR.postWoodD);
    B(x - 3, 1, z + s * 8, x + 3, 5, z + s * 8, NR.postWoodL);
    B(x - 1, 2, z + s * 8, x + 1, 4, z + s * 8, NR.ironD);
  }
}

/** 塞北烽火土墩与官军箭亭（带夯土层线、木枋与炽燃烽火盆） */
export function buildBeaconTower(
  c: Ctx, B: BoxFn, x: number, z: number, wx: number, wz: number,
  lit = true,
  o: { r?: number; tall?: number; light?: boolean; yBase?: number } = {},
) {
  const r = o.r ?? 14;
  const r2 = Math.max(8, r - 3);
  const h1 = Math.round((o.tall ?? 30) * 0.44);
  const h2 = o.tall ?? 30;
  const yb = o.yBase ?? 0;
  // 夯土阶梯台基
  B(x - r, 0, z - r, x + r, 3, z + r, NR.earthD);
  B(x - r, 4, z - r, x + r, h1, z + r, NR.earthW);
  for (let y = 7; y < h1; y += 4) B(x - r, y, z - r, x + r, y, z + r, NR.ochreD);
  // 上层收分土台 + 木枋挑檐
  B(x - r2, h1 + 1, z - r2, x + r2, h2, z + r2, NR.ochre);
  for (let y = h1 + 5; y < h2; y += 5) B(x - r2, y, z - r2, x + r2, y, z + r2, NR.ochreD);
  // 箭窗暗槽（正面 + 两侧）
  B(x - 2, h1 + 5, z + r2, x + 2, h1 + 10, z + r2, NR.postWoodD);
  B(x - r2, h1 + 5, z - 2, x - r2, h1 + 10, z + 2, NR.postWoodD);
  B(x + r2, h1 + 5, z - 2, x + r2, h1 + 10, z + 2, NR.postWoodD);
  // 顶层木楼挑台与垛口
  const rp = r2 + 1;
  B(x - rp, h2 + 1, z - rp, x + rp, h2 + 2, z + rp, NR.postWoodD);
  B(x - rp, h2 + 2, z - rp, x + rp, h2 + 2, z + rp, NR.postWoodL);
  const step = Math.max(5, Math.floor((rp * 2 - 3) / 3));
  for (let d = -rp; d <= rp - 2; d += step) {
    B(x + d, h2 + 3, z + rp - 2, x + Math.min(rp, d + 3), h2 + 7, z + rp, NR.earthW);
    B(x + d, h2 + 3, z - rp, x + Math.min(rp, d + 3), h2 + 7, z - rp + 2, NR.earthW);
    B(x + d, h2 + 7, z + rp - 2, x + Math.min(rp, d + 3), h2 + 7, z + rp, NR.ochreL);
  }
  for (let d = -rp + 3; d <= rp - 5; d += step) {
    B(x - rp, h2 + 3, z + d, x - rp + 2, h2 + 7, z + Math.min(rp, d + 3), NR.earthW);
    B(x + rp - 2, h2 + 3, z + d, x + rp, h2 + 7, z + Math.min(rp, d + 3), NR.earthW);
  }
  // 铁制烽火盆
  const br = Math.min(5, Math.max(3, Math.floor(r2 * 0.45)));
  B(x - br, h2 + 3, z - br, x + br, h2 + 6, z + br, NR.ironD);
  if (lit) {
    B(x - br + 1, h2 + 7, z - br + 1, x + br - 1, h2 + 9, z + br - 1, NR.fire, 1);
    B(x - Math.max(1, br - 2), h2 + 10, z - Math.max(1, br - 2), x + Math.max(1, br - 2), h2 + 12, z + Math.max(1, br - 2), NR.fireL, 1);
    if (o.light !== false) {
      safeLight(c, [wx + x * CELL, (yb + h2 + 13) * CELL, wz + z * CELL], 0xff9a3e, 3.2, 9.5);
    }
  }
}

/** 官军捉夫令旗杆 */
export function buildBannerPole(B: BoxFn, x: number, z: number, col: number, trim: number, h = 40) {
  B(x - 2, 0, z - 2, x + 2, 3, z + 2, NR.ironStoneD);
  B(x, 4, z, x + 1, h, z + 1, NR.postWoodD);
  B(x - 1, h + 1, z - 1, x + 2, h + 2, z + 2, trim);
  B(x + 2, h - 16, z, x + 11, h - 2, z + 1, col);
  B(x + 2, h - 2, z, x + 11, h - 2, z + 1, trim);
  B(x + 2, h - 16, z, x + 8, h - 15, z + 1, trim);
}

/** 驿站拴马桩与木水槽（矮体 y <= 14，适于近镜头 S 槽） */
export function buildHitchingPost(B: BoxFn, x: number, z: number) {
  for (const dx of [-8, 8]) {
    B(x + dx - 1, 0, z - 5, x + dx + 1, 13, z - 3, NR.postWoodD);
    B(x + dx - 1, 14, z - 5, x + dx + 1, 14, z - 3, NR.postWoodL);
  }
  B(x - 9, 9, z - 4, x + 9, 10, z - 4, NR.postWood);
  // 饮马木槽
  B(x - 7, 0, z + 1, x + 7, 2, z + 6, NR.postWoodD);
  B(x - 7, 3, z + 1, x + 7, 6, z + 2, NR.postWood);
  B(x - 7, 3, z + 5, x + 7, 6, z + 6, NR.postWood);
  B(x - 7, 3, z + 1, x - 6, 6, z + 6, NR.postWood);
  B(x + 6, 3, z + 1, x + 7, 6, z + 6, NR.postWood);
  B(x - 5, 3, z + 3, x + 5, 4, z + 4, 0x3b4e58);
  // 旁边草料捆
  B(x - 9, 0, z - 1, x - 3, 5, z + 0, NR.straw);
}

/** 边军辎重木车 */
export function buildFrontierCart(B: BoxFn, x: number, z: number) {
  // 车轮落地
  for (const s of [-1, 1]) {
    B(x - 6, 0, z + s * 8, x + 6, 10, z + s * 8 + s, NR.postWoodD);
    B(x - 4, 2, z + s * 8, x + 4, 8, z + s * 8 + s, NR.postWood);
    B(x - 1, 4, z + s * 8, x + 1, 6, z + s * 8 + s, NR.iron);
  }
  // 车厢底板与栏板
  B(x - 14, 6, z - 7, x + 12, 8, z + 7, NR.postWood);
  B(x - 14, 9, z - 7, x + 12, 13, z - 6, NR.postWoodD);
  B(x - 14, 9, z + 6, x + 12, 13, z + 7, NR.postWoodD);
  B(x - 14, 9, z - 7, x - 13, 13, z + 7, NR.postWoodD);
  // 车辕落地支架
  B(x + 12, 0, z - 5, x + 14, 7, z - 4, NR.postWoodD);
  B(x + 12, 0, z + 4, x + 14, 7, z + 5, NR.postWoodD);
  B(x + 12, 2, z - 5, x + 18, 3, z - 4, NR.postWood);
  B(x + 12, 2, z + 4, x + 18, 3, z + 5, NR.postWood);
  // 车内麻袋与木箱
  B(x - 12, 9, z - 5, x - 2, 16, z + 5, NR.straw);
  B(x - 11, 17, z - 4, x - 3, 18, z + 4, NR.strawL);
  B(x + 0, 9, z - 5, x + 10, 15, z + 5, NR.postWoodL);
  B(x + 0, 12, z - 5, x + 10, 12, z + 5, NR.ironD);
}

/** 塞北木刺拒马（矮体 y <= 11，近镜头安全） */
export function buildChevalN1(B: BoxFn, x: number, z: number, halfLen = 11) {
  for (const dx of [-halfLen + 2, halfLen - 2]) {
    B(x + dx - 1, 0, z - 4, x + dx + 1, 6, z + 4, NR.postWoodD);
  }
  B(x - halfLen, 5, z - 1, x + halfLen, 7, z + 1, NR.postWood);
  for (let dx = -halfLen + 2; dx <= halfLen - 2; dx += 4) {
    B(x + dx, 0, z - 6, x + dx + 1, 3, z - 4, NR.postWoodD);
    B(x + dx, 4, z - 5, x + dx + 1, 8, z + 5, NR.postWood);
    B(x + dx, 9, z + 3, x + dx + 1, 11, z + 6, NR.postWoodL);
    B(x + dx, 9, z - 6, x + dx + 1, 11, z - 3, NR.postWoodL);
  }
}

/** 塞北枯杨（胡杨）：直角苍劲枝干 + 稀疏秋黄叶簇（100% 连通零浮空） */
export function buildDeadPoplar(B: BoxFn, x: number, z: number, H = 44, seed = 1) {
  const dir = seed % 2 === 0 ? 1 : -1;
  // 树根与主干
  B(x - 4, 0, z - 3, x + 4, 3, z + 3, NR.barkD);
  B(x - 3, 0, z - 4, x + 3, 3, z + 4, NR.barkD);
  const k1 = Math.round(H * 0.42);
  const k2 = Math.round(H * 0.72);
  B(x - 2, 4, z - 2, x + 2, k1, z + 2, NR.postWoodD);
  // 中段直角折弯
  const mx = x + dir * 3;
  B(Math.min(x, mx) - 1, k1 - 1, z - 2, Math.max(x, mx) + 1, k1 + 2, z + 2, NR.postWoodD);
  B(mx - 1, k1, z - 1, mx + 1, k2, z + 1, NR.postWood);
  // 两条直角侧枝与干梢
  const b1x = mx + dir * 9;
  B(Math.min(mx, b1x), k1 + 6, z - 1, Math.max(mx, b1x), k1 + 8, z + 1, NR.postWoodD);
  B(b1x - 1, k1 + 6, z - 1, b1x + 1, k2 + 4, z + 1, NR.postWood);
  const b2x = mx - dir * 8;
  B(Math.min(mx, b2x), k2 - 3, z - 1, Math.max(mx, b2x), k2 - 1, z + 1, NR.postWoodD);
  B(b2x - 1, k2 - 3, z - 1, b2x + 1, H - 5, z + 1, NR.postWood);
  B(mx - 1, k2, z - 1, mx + 1, H, z + 1, NR.postWoodD);
  // 稀疏秋金叶簇紧贴枝梢
  B(mx - 6, H - 5, z - 5, mx + 6, H - 1, z + 5, NR.ochre);
  B(mx - 4, H, z - 4, mx + 4, H + 1, z + 4, NR.strawL);
  B(b1x - 5, k2 + 1, z - 4, b1x + 5, k2 + 5, z + 4, NR.ochreD);
  B(b1x - 3, k2 + 6, z - 3, b1x + 3, k2 + 6, z + 3, NR.straw);
  B(b2x - 4, H - 7, z - 4, b2x + 4, H - 4, z + 4, NR.ochre);
}

// ------------------------------------------------------------------ 北二：毒雾药谷建筑件
/** 青铜三足炼丹毒炉（冒荧光碧毒火焰与绿烟，100% 落地连接） */
export function buildAlchemyCauldron(
  c: Ctx, B: BoxFn, x: number, z: number, wx: number, wz: number,
  big = false,
  withLight = true,
  yBase = 0,
) {
  const r = big ? 13 : 8;
  const h = big ? 28 : 19;
  // 石基座 + 三足
  B(x - r - 2, 0, z - r - 2, x + r + 2, 3, z + r + 2, NR.mireStoneD);
  B(x - r - 1, 3, z - r - 1, x + r + 1, 3, z + r + 1, NR.mireStoneL);
  B(x - r, 4, z - r, x - r + 3, 10, z - r + 3, NR.bronzeD);
  B(x + r - 3, 4, z - r, x + r, 10, z - r + 3, NR.bronzeD);
  B(x - 2, 4, z + r - 3, x + 2, 10, z + r, NR.bronzeD);
  // 炉腹与青铜耳环
  B(x - r, 9, z - r, x + r, h, z + r, NR.bronze);
  B(x - r + 1, 13, z - r - 1, x + r - 1, 15, z + r + 1, NR.bronzeL);
  B(x - r, h - 1, z - r, x + r, h, z + r, NR.bronzeD);
  B(x - r - 2, h - 4, z - 2, x - r - 1, h + 3, z + 2, NR.bronzeL);
  B(x + r + 1, h - 4, z - 2, x + r + 2, h + 3, z + 2, NR.bronzeL);
  // 碧绿沸腾毒液炉口
  B(x - r + 2, h + 1, z - r + 2, x + r - 2, h + 2, z + r - 2, NR.venom, 1);
  const ir = Math.max(2, Math.floor(r * 0.55));
  B(x - ir, h + 3, z - ir, x + ir, h + 4, z + ir, NR.venomL, 1);
  const lx = wx + x * CELL, lz = wz + z * CELL;
  if (withLight) {
    safeLight(c, [lx, (yBase + h + 7) * CELL, lz], 0x4ae878, big ? 3.8 : 2.5, big ? 10.5 : 7.0);
  }
  safeAmbient(c, {
    kind: 'dust', color: 0x5ae87e, rate: big ? 3.0 : 1.5,
    area: { x0: lx - 0.9, x1: lx + 0.9, z0: lz - 0.9, z1: lz + 0.9 },
    y: [(yBase + h + 2) * CELL, (yBase + h + 24) * CELL],
  });
}

/** 毒谷试药陶缸群与竹晾药架 */
export function buildHerbRack(B: BoxFn, x: number, z: number) {
  for (const dx of [-10, 10]) {
    B(x + dx, 0, z - 2, x + dx + 1, 22, z - 1, NR.bambooD);
  }
  B(x - 11, 20, z - 3, x + 12, 21, z, NR.bamboo);
  B(x - 11, 13, z - 3, x + 12, 14, z, NR.bamboo);
  for (let dx = -8; dx <= 8; dx += 4) {
    B(x + dx, 15, z - 2, x + dx + 2, 19, z - 1, NR.venomD);
    B(x + dx, 8, z - 2, x + dx + 2, 12, z - 1, 0x3b4a26);
  }
  for (const dx of [-5, 5]) {
    buildPoisonVat(B, x + dx, z + 6, 3, 7);
  }
}

/** 单个釉绿渗毒陶缸 */
export function buildPoisonVat(B: BoxFn, x: number, z: number, r = 3, h = 7) {
  B(x - r, 0, z - r, x + r, 1, z + r, NR.mireStoneD);
  B(x - r, 2, z - r, x + r, h - 1, z + r, NR.mireStone);
  B(x - r, Math.floor(h * 0.55), z - r, x + r, Math.floor(h * 0.55), z + r, NR.bronzeD);
  B(x - r, h, z - r, x + r, h, z + r, NR.mireStoneL);
  B(x - Math.max(1, r - 1), h + 1, z - Math.max(1, r - 1), x + Math.max(1, r - 1), h + 1, z + Math.max(1, r - 1), NR.venom, 1);
}

/** 药谷垂藤苍木（苔根 + 折枝 + 墨绿冠层 + 垂藤，100% 连通零浮空） */
export function buildValleyTree(B: BoxFn, x: number, z: number, H = 48, seed = 1) {
  const dir = seed % 2 === 0 ? 1 : -1;
  B(x - 5, 0, z - 4, x + 5, 3, z + 4, NR.barkD);
  B(x - 4, 0, z - 5, x + 4, 3, z + 5, NR.barkD);
  B(x - 4, 3, z - 4, x + 4, 3, z + 4, NR.mossD);
  const k1 = Math.round(H * 0.45);
  const k2 = Math.round(H * 0.72);
  B(x - 3, 4, z - 3, x + 3, k1, z + 3, NR.bark);
  const mx = x + dir * 3;
  B(Math.min(x, mx) - 2, k1 - 2, z - 2, Math.max(x, mx) + 2, k1 + 2, z + 2, NR.barkD);
  B(mx - 2, k1, z - 2, mx + 2, k2, z + 2, NR.bark);
  // 双展侧枝
  const b1x = mx + dir * 10;
  const b2x = mx - dir * 9;
  B(Math.min(mx, b1x), k1 + 4, z - 1, Math.max(mx, b1x), k1 + 6, z + 1, NR.barkD);
  B(Math.min(mx, b2x), k2 - 4, z - 1, Math.max(mx, b2x), k2 - 2, z + 1, NR.barkD);
  // 三层墨绿药谷树冠 + 垂藤（每条藤顶接叶冠）
  const crown = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
    B(cx - rx, cy, cz - rz, cx + rx, cy + ry, cz + rz, NR.mossD);
    B(cx - rx + 2, cy + ry + 1, cz - rz + 2, cx + rx - 2, cy + ry + 3, cz + rz - 2, NR.moss);
    B(cx - rx + 4, cy + ry + 4, cz - rz + 3, cx + rx - 4, cy + ry + 4, cz + rz - 3, NR.mossL);
  };
  crown(mx, k2 - 2, z, 11, 5, 10);
  crown(b1x, k1 + 5, z + 2, 8, 4, 7);
  crown(b2x, k2 - 3, z - 2, 8, 4, 7);
  // 垂藤（由冠底向下垂落）
  for (const [vx, vy, vz, len] of [
    [mx - 8, k2 - 2, z + 7, 11],
    [mx + 7, k2 - 2, z + 8, 13],
    [b1x + dir * 4, k1 + 5, z + 6, 10],
    [b2x - dir * 3, k2 - 3, z + 3, 9],
  ] as const) {
    B(vx, Math.max(4, vy - len), vz, vx, vy, vz, NR.venomD);
  }
}

/** 药谷青苔怪石（矮体 y <= 15，适于 S 近镜头槽） */
export function buildMossBoulder(B: BoxFn, x: number, z: number, rx = 9, ry = 13, rz = 7) {
  B(x - rx, 0, z - rz, x + rx, Math.round(ry * 0.45), z + rz, NR.mireStoneD);
  B(x - rx + 2, Math.round(ry * 0.45) + 1, z - rz + 1, x + rx - 3, Math.round(ry * 0.8), z + rz - 1, NR.mireStone);
  B(x - rx + 4, Math.round(ry * 0.8) + 1, z - rz + 2, x + rx - 5, ry, z + rz - 2, NR.moss);
  B(x - rx + 5, ry + 1, z - rz + 3, x + rx - 6, ry + 1, z + rz - 3, NR.mossL);
  // 侧副岩块
  B(x + Math.round(rx * 0.4), 0, z + Math.round(rz * 0.3), x + rx + 2, Math.round(ry * 0.5), z + rz + 2, NR.mireStoneD);
  B(x + Math.round(rx * 0.4) + 1, Math.round(ry * 0.5) + 1, z + Math.round(rz * 0.3) + 1, x + rx + 1, Math.round(ry * 0.5) + 1, z + rz + 1, NR.moss);
}

/** 竹骨毒火石灯（矮体 y <= 16，适于 S 槽） */
export function buildBambooLantern(
  c: Ctx, B: BoxFn, x: number, z: number, wx: number, wz: number,
  lit = true,
  withLight = true,
  yBase = 0,
) {
  B(x - 4, 0, z - 4, x + 4, 2, z + 4, NR.mireStoneD);
  B(x - 2, 3, z - 2, x + 2, 8, z + 2, NR.bambooD);
  B(x - 4, 9, z - 4, x + 4, 10, z + 4, NR.mireStone);
  B(x - 2, 11, z - 2, x + 2, 13, z + 2, lit ? NR.lampJade : NR.mossD, lit ? 1 : 0);
  for (const a of [-3, 3]) for (const b of [-3, 3]) B(x + a, 11, z + b, x + a, 13, z + b, NR.bambooD);
  B(x - 5, 14, z - 5, x + 5, 15, z + 5, NR.slateTile);
  B(x - 3, 16, z - 3, x + 3, 16, z + 3, NR.mossL);
  if (lit && withLight) {
    safeLight(c, [wx + x * CELL, (yBase + 13) * CELL, wz + z * CELL], 0x4ae878, 1.8, 5.5);
  }
}

// ------------------------------------------------------------------ 北三：铁甲军寨建筑件
/** 寒山百辟刀兵架（亮钢环首刀列阵，100% 落地连接） */
export function buildBaipiRack(B: BoxFn, x: number, z: number) {
  B(x - 12, 0, z - 3, x + 12, 2, z + 3, NR.ironD);
  for (const dx of [-10, 10]) B(x + dx, 3, z - 1, x + dx + 1, 20, z + 1, NR.iron);
  B(x - 11, 9, z - 1, x + 11, 10, z + 1, NR.goldD);
  B(x - 11, 18, z - 1, x + 11, 19, z + 1, NR.gold);
  for (let dx = -7; dx <= 7; dx += 3) {
    B(x + dx, 3, z, x + dx, 23, z, NR.steel);
    B(x + dx, 10, z - 1, x + dx, 11, z + 1, NR.gold);
  }
}

/** 虎贲战鼓架 */
export function buildWarDrum(B: BoxFn, x: number, z: number) {
  B(x - 8, 0, z - 6, x + 8, 2, z + 6, NR.ironStoneD);
  for (const dx of [-6, 5]) B(x + dx, 3, z - 2, x + dx + 1, 16, z + 2, NR.postWoodD);
  B(x - 6, 8, z - 5, x + 6, 20, z + 5, NR.flagRedD);
  B(x - 5, 10, z + 6, x + 5, 18, z + 6, 0xd8c89c);
  B(x - 5, 10, z - 6, x + 5, 18, z - 6, 0xd8c89c);
  B(x - 6, 20, z - 5, x + 6, 21, z + 5, NR.gold);
}

/** 锻兵炭砧与淬火槽（矮体 y <= 13，近镜头安全） */
export function buildIronAnvil(B: BoxFn, x: number, z: number, lit = true) {
  // 铸铁砧座
  B(x - 10, 0, z - 4, x - 2, 4, z + 4, NR.postWoodD);
  B(x - 9, 5, z - 3, x - 3, 7, z + 3, NR.ironD);
  B(x - 11, 8, z - 2, x - 1, 10, z + 2, NR.ironL);
  // 炭火盘
  B(x + 2, 0, z - 4, x + 10, 5, z + 4, NR.ironStoneD);
  B(x + 3, 6, z - 3, x + 9, 8, z + 3, NR.ironD);
  B(x + 4, 9, z - 2, x + 8, 10, z + 2, lit ? NR.ember : NR.ironStone, lit ? 1 : 0);
  if (lit) B(x + 5, 11, z - 1, x + 7, 12, z + 1, NR.fire, 1);
}

/** 虎贲铁刺拒马（矮体 y <= 11，近镜头安全） */
export function buildIronCheval(B: BoxFn, x: number, z: number, halfLen = 12) {
  for (const dx of [-halfLen + 2, halfLen - 2]) {
    B(x + dx - 1, 0, z - 4, x + dx + 1, 6, z + 4, NR.ironD);
  }
  B(x - halfLen, 5, z - 1, x + halfLen, 7, z + 1, NR.iron);
  B(x - halfLen, 6, z - 1, x + halfLen, 6, z + 1, NR.goldD);
  for (let dx = -halfLen + 3; dx <= halfLen - 3; dx += 4) {
    B(x + dx, 0, z - 5, x + dx + 1, 3, z - 3, NR.ironD);
    B(x + dx, 4, z - 4, x + dx + 1, 8, z + 4, NR.iron);
    B(x + dx, 9, z + 3, x + dx + 1, 11, z + 5, NR.steel);
    B(x + dx, 9, z - 5, x + dx + 1, 11, z - 3, NR.steel);
  }
}

/** 玄铁包金军械箱（矮体 y <= 12，近镜头安全） */
export function buildArmoredChest(B: BoxFn, x: number, z: number) {
  B(x - 9, 0, z - 5, x + 1, 7, z + 5, NR.ironD);
  B(x - 9, 3, z - 5, x + 1, 4, z + 5, NR.ironL);
  B(x - 5, 4, z + 5, x - 3, 6, z + 5, NR.gold);
  B(x - 8, 8, z - 4, x + 0, 8, z + 4, NR.ironStoneL);
  // 侧叠小箱 + 倚靠铁盾
  B(x + 2, 0, z - 4, x + 9, 5, z + 4, NR.postWoodD);
  B(x + 2, 2, z - 4, x + 9, 2, z + 4, NR.iron);
  B(x + 3, 6, z - 3, x + 8, 9, z + 3, NR.ironD);
  B(x + 4, 10, z - 2, x + 7, 10, z + 2, NR.goldD);
}

/** 虎贲黑金营帐 */
export function buildHubenTent(B: BoxFn, hw: number, hd: number, H: number, lit = true, officer = false) {
  const h1 = Math.round(H * 0.45);
  const h2 = Math.round(H * 0.72);
  // 木地板台基
  B(-hw - 1, 0, -hd - 1, hw + 1, 1, hd + 1, NR.ironStoneD);
  // 三层阶梯黑金帐体
  B(-hw, 2, -hd, hw, h1, hd, NR.clothDark);
  B(-hw, 3, -hd, hw, 4, hd, NR.goldD);
  B(-hw + 2, h1 + 1, -hd, hw - 2, h2, hd, NR.clothMid);
  B(-hw + 4, h2 + 1, -hd, hw - 4, H - 1, hd, NR.clothL);
  B(-hw, h1, -hd, hw, h1, hd, NR.gold);
  // 顶脊梁
  B(-2, H, -hd - 1, 2, H + 1, hd + 1, NR.ironD);
  B(-1, H + 1, -hd - 1, 1, H + 1, hd + 1, NR.gold);
  // 正面帐门
  B(-4, 2, hd, 4, h1 - 1, hd, lit ? NR.fire : NR.obsD, lit ? 1 : 0);
  if (officer) {
    B(-1, H + 2, -1, 1, H + 14, 1, NR.ironD);
    B(2, H + 7, 0, 10, H + 13, 0, NR.ironD);
    B(2, H + 13, 0, 10, H + 13, 0, NR.gold);
    B(4, H + 9, 0, 8, H + 11, 0, NR.gold);
  }
}

// ------------------------------------------------------------------ 北四：函谷雪关建筑件
/** 黑白巨型石棋子柱（呼应「执棋乱世 · 众生为刍」，100% 落地） */
export function buildGoStonePillar(
  c: Ctx, B: BoxFn, x: number, z: number, wx: number, wz: number,
  white: boolean,
  withLight = true,
  yBase = 0,
) {
  const main = white ? NR.marble : NR.obs;
  const hi = white ? NR.marbleL : NR.obsL;
  const lo = white ? NR.marbleD : NR.obsD;
  B(x - 10, 0, z - 10, x + 10, 4, z + 10, NR.obsL);
  B(x - 9, 5, z - 9, x + 9, 5, z + 9, NR.goldD);
  B(x - 7, 6, z - 7, x + 7, 34, z + 7, main);
  B(x - 8, 12, z - 6, x + 8, 28, z + 6, main);
  B(x - 6, 12, z - 8, x + 6, 28, z + 8, main);
  B(x - 7, 35, z - 7, x + 7, 37, z + 7, hi);
  B(x - 5, 38, z - 5, x + 5, 39, z + 5, NR.snow);
  B(x - 8, 33, z - 8, x + 8, 33, z + 8, NR.gold, 0.5);
  B(x - 7, 6, z - 7, x + 7, 7, z + 7, lo);
  if (withLight) {
    safeLight(c, [wx + x * CELL, (yBase + 40) * CELL, wz + z * CELL], white ? 0xd8e8ff : 0xffc878, 2.0, 7.5);
  }
}

/** 鎏金铜鹤灯（矮体 y <= 16，适于近镜头 S 槽） */
export function buildBronzeCraneLamp(
  c: Ctx, B: BoxFn, x: number, z: number, wx: number, wz: number,
  lit = true,
  withLight = true,
  yBase = 0,
) {
  // 黑曜方座
  B(x - 4, 0, z - 4, x + 4, 3, z + 4, NR.obsD);
  B(x - 3, 4, z - 3, x + 3, 4, z + 3, NR.goldD);
  // 铜鹤足、身、修颈（直角优雅剪影）
  B(x - 1, 5, z - 1, x + 1, 8, z + 1, NR.goldD);
  B(x - 3, 8, z - 2, x + 2, 11, z + 2, NR.gold);
  B(x + 1, 11, z - 1, x + 2, 14, z + 1, NR.goldL);
  // 鹤喙衔莲花暖灯盏
  B(x + 2, 13, z - 2, x + 5, 14, z + 2, NR.goldD);
  B(x + 3, 15, z - 1, x + 5, 16, z + 1, lit ? NR.lampWarm : NR.marbleD, lit ? 1 : 0);
  if (lit && withLight) {
    safeLight(c, [wx + (x + 4) * CELL, (yBase + 16) * CELL, wz + z * CELL], 0xffd28a, 1.9, 5.5);
  }
}

/** 函谷雪压孤松（分层暗松针 + 清晰雪帽，100% 连通零浮空） */
export function buildCliffPine(B: BoxFn, x: number, z: number, H = 52, seed = 1) {
  const dir = seed % 2 === 0 ? 1 : -1;
  // 崖石根基
  B(x - 6, 0, z - 5, x + 6, 4, z + 5, NR.obsL);
  B(x - 5, 5, z - 4, x + 5, 5, z + 4, NR.snowD);
  // 苍劲松干
  const k1 = Math.round(H * 0.34);
  const k2 = Math.round(H * 0.62);
  B(x - 2, 4, z - 2, x + 2, k1, z + 2, NR.barkD);
  const mx = x + dir * 2;
  B(Math.min(x, mx) - 2, k1 - 1, z - 2, Math.max(x, mx) + 2, k1 + 1, z + 2, NR.bark);
  B(mx - 2, k1, z - 2, mx + 2, H - 6, z + 2, NR.barkD);
  // 横出松枝 + 三层雪压针叶台
  const b1x = mx + dir * 9;
  const b2x = mx - dir * 8;
  B(Math.min(mx, b1x), k1 + 4, z - 1, Math.max(mx, b1x), k1 + 6, z + 1, NR.barkD);
  B(Math.min(mx, b2x), k2, z - 1, Math.max(mx, b2x), k2 + 2, z + 1, NR.barkD);
  const bough = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
    B(cx - rx, cy, cz - rz, cx + rx, cy + ry, cz + rz, NR.pineD);
    B(cx - rx + 2, cy + ry + 1, cz - rz + 2, cx + rx - 2, cy + ry + 2, cz + rz - 2, NR.pine);
    B(cx - rx + 2, cy + ry + 3, cz - rz + 2, cx + rx - 2, cy + ry + 3, cz + rz - 2, NR.snow);
  };
  bough(b1x, k1 + 5, z + 2, 10, 3, 8);
  bough(b2x, k2 + 1, z - 1, 9, 3, 7);
  bough(mx, H - 8, z, 9, 3, 8);
  bough(mx, H - 2, z, 5, 2, 5);
}

/** 函谷雪关黑白石栏（矮体 y <= 13，近镜头安全） */
export function buildSnowBalustrade(B: BoxFn, x0: number, x1: number, z: number) {
  B(x0, 0, z - 3, x1, 2, z + 3, NR.obsD);
  B(x0, 3, z - 2, x1, 9, z + 2, NR.obs);
  B(x0 + 2, 5, z - 1, x1 - 2, 7, z + 1, NR.marbleD);
  B(x0, 10, z - 3, x1, 11, z + 3, NR.marble);
  B(x0, 12, z - 2, x1, 12, z + 2, NR.snow);
  for (const px of [x0 + 1, Math.round((x0 + x1) / 2), x1 - 2]) {
    B(px - 1, 0, z - 3, px + 2, 12, z + 3, NR.obsL);
    B(px - 1, 13, z - 3, px + 2, 13, z + 3, NR.snow);
  }
}

/** 函谷黑白石棋灯（矮体 y <= 13，用于近镜头雪关护栏） */
export function buildGoLantern(B: BoxFn, x: number, z: number, white: boolean, lit = true) {
  const stone = white ? NR.marble : NR.obsL;
  B(x - 3, 0, z - 3, x + 3, 2, z + 3, NR.obsD);
  B(x - 2, 3, z - 2, x + 2, 7, z + 2, stone);
  B(x - 3, 8, z - 3, x + 3, 8, z + 3, NR.goldD);
  B(x - 2, 9, z - 2, x + 2, 11, z + 2, lit ? NR.lampWarm : NR.marbleD, lit ? 1 : 0);
  for (const a of [-2, 2]) for (const b of [-2, 2]) B(x + a, 9, z + b, x + a, 11, z + b, NR.obsD);
  B(x - 3, 12, z - 3, x + 3, 12, z + 3, stone);
  B(x - 2, 13, z - 2, x + 2, 13, z + 2, NR.snow);
}

/** 覆雪玄石崖岩（矮体 y <= 15，近镜头安全） */
export function buildSnowBoulder(B: BoxFn, x: number, z: number, rx = 9, ry = 13, rz = 7) {
  B(x - rx, 0, z - rz, x + rx, Math.round(ry * 0.5), z + rz, NR.obsD);
  B(x - rx + 2, Math.round(ry * 0.5) + 1, z - rz + 1, x + rx - 2, ry - 1, z + rz - 1, NR.obsL);
  B(x - rx + 3, ry, z - rz + 2, x + rx - 3, ry + 1, z + rz - 2, NR.snow);
  B(x + Math.round(rx * 0.35), 0, z + Math.round(rz * 0.3), x + rx + 2, Math.round(ry * 0.45), z + rz + 2, NR.obs);
  B(x + Math.round(rx * 0.35) + 1, Math.round(ry * 0.45) + 1, z + Math.round(rz * 0.3) + 1, x + rx + 1, Math.round(ry * 0.45) + 1, z + rz + 1, NR.snow);
}

/** Deterministic local PRNG helper for north builds */
export const nrHash = (a: number, b: number, salt = 0) => hash(a * 41 + 17, b * 29 + 7, 7919 + salt);
