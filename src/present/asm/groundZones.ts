// T4 场景观感（12-05）：地面分区的公共件。按屋子的形状（asm/roomShape.ts 的 0.49 米地面格）算出「离墙几格」「离水几格」，
// 各关的铺地拿它画墙根带（积雪、草带、青苔、灰烬、霜）和水边带。全是 0.49 米对齐的大块，宽窄按一长段一长段地变，
// 不逐格随机（用户：不许随机碎点）；只改 y = −1 的地面颜色或加一格高的矮件，不动可走格和门。
import { FloorGrid, OUT, FLOOR, PIT, type ShapePlan } from './roomShape';
import { GRID, hash } from '../scenes/props';
import type { Gate } from './arena';

export interface EdgeZones {
  grid: FloorGrid;
  /** 0 = 不是地面；1.. = 这格地面离最近的墙（屋外、围起来的实心块）有几格（0.49 米一格），最多数到 max，再远是 max + 1 */
  wall(x: number, z: number): number;
  /** 同上，离最近的坑（水、沟、熔池、毒沼）几格 */
  pit(x: number, z: number): number;
  /** 墙根带：离墙不超过这一长段的宽度（wMin..wMax 格，沿墙每 seg 格换一次宽度）就是 true；门口和进场口让开 */
  band(x: number, z: number, wMin: number, wMax: number, seg?: number, salt?: number): boolean;
  /** 两面墙夹着的角（两个方向 reach 格内都有墙） */
  corner(x: number, z: number, reach?: number): boolean;
  /** 这格是不是在门口 / 进场口前（墙根带在这里断开，门前是走出来的净地） */
  doorway(x: number, z: number): boolean;
}

/** shape = 这间屋的形状；gates = 这间屋的门（门前不堆东西）；seed = 这间屋的种子（宽窄变化定死） */
export function edgeZones(shape: ShapePlan, gates: Gate[] = [], seed = 1, max = 4): EdgeZones {
  // 关着的门、空心墙、木栅以后会开：按地面算（和 buildShape 一样），不在它们脚下堆东西
  const grid = new FloorGrid(shape.fixed ? { ...shape, fixed: { ...shape.fixed, closed: [] } } : shape, 2);
  const { nx, nz } = grid, n = nx * nz, far = max + 1;
  const dist = (from: number) => {
    const d = new Uint8Array(n).fill(far); let cur: number[] = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      if (grid.kind(i, j) !== FLOOR) continue;
      if (grid.kind(i - 1, j) === from || grid.kind(i + 1, j) === from || grid.kind(i, j - 1) === from || grid.kind(i, j + 1) === from) { d[j * nx + i] = 1; cur.push(j * nx + i); }
    }
    for (let s = 2; s <= max && cur.length; s++) {
      const next: number[] = [];
      for (const k of cur) { const i = k % nx, j = (k - i) / nx;
        for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]] as const) {
          if (grid.kind(a, b) !== FLOOR) continue; const q = b * nx + a; if (d[q] > s) { d[q] = s; next.push(q); }
        } }
      cur = next;
    }
    return d;
  };
  const dWall = dist(OUT), dPit = dist(PIT);
  const at = (d: Uint8Array, x: number, z: number) => { const i = grid.ix(x), j = grid.iz(z); return grid.kind(i, j) === FLOOR ? d[j * nx + i] : 0; };
  const ent = shape.enter;
  const doorway = (x: number, z: number) => (Math.abs(x - ent[0]) < 1.9 && z > shape.box.z1 - 3.4)
    || gates.some(g => g.along === 'x' ? Math.abs(x - g.x) < g.w / 2 + 0.5 && Math.abs(z - g.z) < 2.2 : Math.abs(z - g.z) < g.w / 2 + 0.5 && Math.abs(x - g.x) < 2.2)
    || !!shape.fixed?.closed.some(q => x > q.x0 - 0.75 && x < q.x1 + 0.75 && z > q.z0 - 0.75 && z < q.z1 + 0.75);
  const run = (i: number, j: number, di: number, dj: number, reach: number) => { for (let s = 1; s <= reach; s++) if (grid.kind(i + di * s, j + dj * s) === OUT) return s; return 0; };
  return {
    grid, doorway,
    wall: (x, z) => at(dWall, x, z),
    pit: (x, z) => at(dPit, x, z),
    band(x, z, wMin, wMax, seg = 6, salt = 0) {
      const d = at(dWall, x, z); if (!d || d > wMax) return false;
      if (doorway(x, z)) return false;
      if (d <= wMin) return true;
      // 这一长段的宽度：沿墙方向每 seg 格一段（墙在南北就按 x 分段，在东西就按 z 分段）
      const i = grid.ix(x), j = grid.iz(z);
      const ns = run(i, j, 0, -1, wMax) || run(i, j, 0, 1, wMax), ew = run(i, j, -1, 0, wMax) || run(i, j, 1, 0, wMax);
      const along = ns && (!ew || ns <= ew) ? Math.floor(i / seg) : Math.floor(j / seg);
      const w = wMin + Math.floor(hash(along, seed * 13 + salt, ns ? 71 : 73) * (wMax - wMin + 1));
      return d <= w;
    },
    corner(x, z, reach = 3) {
      const i = grid.ix(x), j = grid.iz(z); if (grid.kind(i, j) !== FLOOR || doorway(x, z)) return false;
      return !!(run(i, j, 0, -1, reach) || run(i, j, 0, 1, reach)) && !!(run(i, j, -1, 0, reach) || run(i, j, 1, 0, reach));
    },
  };
}

const mixHex = (a: number, b: number, k: number) => {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return (f(16) << 16) | (f(8) << 8) | f(0);
};
interface CellsLike { has(x: number, y: number, z: number): boolean; get(x: number, y: number, z: number): { c: number; g: number } | undefined; set(x: number, y: number, z: number, c: number | null, g?: number): unknown }

/** 「窗里的灯投在地上」：沿墙根找亮着的暖色格子（窗、灯笼、火盆：g > 0 而且偏暖），在它正前方的地面上画一块方的暖光——
 *  里圈亮、外圈淡的两层套着的矩形（按 0.49 米地面格，横平竖直，不做斜的台阶边）。画在地面的颜色里，不是灯：手机中低画质
 *  只有一两盏点光，暖光也照样在；高画质有真的点光时两者叠在一起，仍是同一处亮。
 *  cell = 场景体素边长（米）；tint = 光色；k = [里圈, 外圈] 混色比例；yBand = 找光源的高度范围（格）。返回画了几处 */
export function spillLight(w: CellsLike, ez: EdgeZones, cell: number, o: { tint?: number; k?: [number, number]; yBand?: [number, number]; reach?: number; depth?: [number, number] } = {}) {
  const tint = o.tint ?? 0xf4c88c, [k1, k2] = o.k ?? [0.5, 0.24], [y0, y1] = o.yBand ?? [10, 30], reach = o.reach ?? 20, [dIn, dOut] = o.depth ?? [2, 4];
  const g = ez.grid, G = GRID, n = Math.round(G / cell);
  const warm = (v: { c: number; g: number } | undefined) => !!v && v.g > 0 && ((v.c >> 16) & 255) > (v.c & 255) * 1.25;
  // 每个贴墙的地面格：朝墙的方向找光源
  const lit: Array<{ i: number; j: number; di: number; dj: number }> = [];
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    if (g.kind(i, j) !== FLOOR) continue;
    for (const [di, dj] of [[0, -1], [-1, 0], [1, 0]] as const) {   // 北墙、西墙、东墙（南墙背对镜头，不画）
      if (g.kind(i + di, j + dj) !== OUT) continue;
      const cx = Math.round(g.cx(i) / cell), cz = Math.round(g.cz(j) / cell); let hit = false;
      for (let s = Math.floor(n / 2); s <= reach && !hit; s++) for (let y = y0; y <= y1 && !hit; y += 2) for (let t = -2; t <= 2 && !hit; t += 2)
        hit = warm(w.get(cx + di * s + (di ? 0 : t), y, cz + dj * s + (dj ? 0 : t)));
      if (hit) lit.push({ i, j, di, dj });
    }
  }
  const k = new Float32Array(g.nx * g.nz);
  const put = (i: number, j: number, v: number) => { if (g.kind(i, j) === FLOOR) { const q = j * g.nx + i; if (v > k[q]) k[q] = v; } };
  for (const s of lit) {
    const ti = s.dj ? 1 : 0, tj = s.di ? 1 : 0;   // 沿墙方向
    for (let d = 0; d < dOut; d++) {
      const ci = s.i - s.di * d, cj = s.j - s.dj * d; if (g.kind(ci, cj) !== FLOOR) break;
      const inner = d < dIn;
      for (let t = -1; t <= 1; t++) put(ci + ti * t, cj + tj * t, inner && t === 0 ? k1 : k2);
      if (inner) put(ci, cj, k1);
    }
  }
  let cells = 0;
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const v = k[j * g.nx + i]; if (!v) continue;
    const X0 = Math.round((g.x0 + i * G) / cell), Z0 = Math.round((g.z0 + j * G) / cell);
    for (let X = X0; X < X0 + n; X++) for (let Z = Z0; Z < Z0 + n; Z++) for (const y of [-1, 0]) {
      const c0 = w.get(X, y, Z); if (!c0 || c0.g > 0 || (y === 0 && w.has(X, 1, Z))) continue;
      w.set(X, y, Z, mixHex(c0.c, tint, v), 0); cells++;
    }
  }
  return lit.length ? cells : 0;
}

/** 「冷夜里的暖光池」：扫描战斗区内外指定高度的所有暖色发光体素（火盆、灯笼、起火船骸），在每个火源周围的地面上
 *  画出一圈圈横平竖直的同心矩形暖光池（按 0.49 米地面格分三档，保留木板缝 / 砖缝的明暗层次）。
 *  画在地面的颜色里，全画质档可见，不耗额外点光预算。 */
export function firePools(
  w: CellsLike, ez: EdgeZones, cell: number,
  o: { tint?: number; seamTint?: number; k?: [number, number, number]; r?: [number, number, number]; yBand?: [number, number]; margin?: number } = {},
) {
  const tint = o.tint ?? 0xff9c3e, seamTint = o.seamTint ?? 0xb86222;
  const [k1, k2, k3] = o.k ?? [0.68, 0.42, 0.20];
  const [r1, r2, r3] = o.r ?? [2, 4, 5];
  const [y0, y1] = o.yBand ?? [3, 34];
  const pad = o.margin ?? 5;
  const g = ez.grid, G = GRID, n = Math.round(G / cell);
  const warm = (v: { c: number; g: number } | undefined) =>
    !!v && v.g > 0 && ((v.c >> 16) & 255) > (v.c & 255) * 1.28;
  // 按 0.49m 格收集所有含暖色光源的格子坐标（支持场内火盆、船舷火盆、临水起火船骸）
  const srcs: Array<[number, number]> = [];
  for (let j = -pad; j < g.nz + pad; j++) for (let i = -pad; i < g.nx + pad; i++) {
    const X0 = Math.round((g.x0 + i * G) / cell), Z0 = Math.round((g.z0 + j * G) / cell);
    let hit = false;
    for (let dx = 1; dx < n && !hit; dx += 2) for (let dz = 1; dz < n && !hit; dz += 2) {
      for (let y = y0; y <= y1 && !hit; y += 2) hit = warm(w.get(X0 + dx, y, Z0 + dz));
    }
    if (hit) srcs.push([i, j]);
  }
  if (!srcs.length) return 0;
  const k = new Float32Array(g.nx * g.nz);
  for (const [si, sj] of srcs) {
    const i0 = Math.max(0, si - r3), i1 = Math.min(g.nx - 1, si + r3);
    const j0 = Math.max(0, sj - r3), j1 = Math.min(g.nz - 1, sj + r3);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (g.kind(i, j) !== FLOOR) continue;
      const ai = Math.abs(i - si), aj = Math.abs(j - sj), cheb = Math.max(ai, aj), man = ai + aj;
      // 削掉最外圈四角使大块轮廓成规整八角像素池（每级都是完整 0.49m 大块，绝无单格斜梯）
      if (cheb === r3 && man >= r3 * 2 - 1) continue;
      let v = 0;
      if (cheb <= r1 && man <= r1 * 2 - 1) v = k1;
      else if (cheb <= r2 && man <= r2 * 2 - 1) v = k2;
      else v = k3;
      const q = j * g.nx + i;
      if (v > k[q]) k[q] = v;
    }
  }
  let cells = 0;
  for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
    const v = k[j * g.nx + i]; if (!v) continue;
    const X0 = Math.round((g.x0 + i * G) / cell), Z0 = Math.round((g.z0 + j * G) / cell);
    for (let X = X0; X < X0 + n; X++) for (let Z = Z0; Z < Z0 + n; Z++) {
      const c0 = w.get(X, -1, Z); if (!c0 || c0.g > 0) continue;
      const lum = (((c0.c >> 16) & 255) * 3 + ((c0.c >> 8) & 255) * 6 + (c0.c & 255)) / 10;
      const isSeam = lum < 68;
      w.set(X, -1, Z, mixHex(c0.c, isSeam ? seamTint : tint, isSeam ? v * 0.72 : v), 0);
      cells++;
    }
  }
  return cells;
}
export { GRID as ZONE_GRID };
