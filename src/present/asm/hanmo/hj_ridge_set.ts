// 麦坡断壕（hj_ridge）专属布景模块（2A–2F）
// 铁律：纯体素大块、横平竖直、只用黄巾现成色板（HC / HV / PL / PAL），不改碰撞和可走格，不动其它任何图。
import type { Ctx } from '../../scenes/stage';
import { M, AREA, PLAY, SX, SZ } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import { voxX, voxY, voxZ } from '../../look/worldGrid';
import { plot, tone, type Mass } from '../../scenes/flora';
import { wallHOf, type ArenaPlan } from '../arena';
import type { PlatformRect, RampRect, ShapePlan } from '../roomShape';
import type { Locale, Rect, SeasonId } from '../types';
import { HC, GRASS, STUBBLE, cropOf, wheatBed, smoke, thatch } from './hj_field_kit';
import { banner } from './hj_village_props';
import { PL } from './hj_infill';

export type BoxFn = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number | null, glow?: number) => void;

const TRENCH_BOT = -20; // -1.40 m，与原深沟一致（敌人掉进去会死不变）
export const RIDGE_TRENCH_EXT_M = 22.0; // 壕穿出东西墙外 22 m（远超 10 m，任何游戏镜头看不到断头）

/** 麦坡断壕沟槽在墙外延伸的矩形（供 hj_field 避让麦床与植被） */
export function ridgeTrenchRects(sp: ShapePlan): Rect[] {
  const ditch = sp.pits.find(p => p.kind === 'ditch');
  if (!ditch) return [];
  const ext = RIDGE_TRENCH_EXT_M;
  return [
    { x0: sp.box.x0 - ext - 4.0, x1: sp.box.x1 + ext + 4.0, z0: ditch.z0 - 0.5, z1: ditch.z1 + 0.5 },
    // 东西远端拐向北的一段
    { x0: sp.box.x0 - ext - 4.0, x1: sp.box.x0 - ext + 2.0, z0: ditch.z0 - 11.0, z1: ditch.z1 + 0.5 },
    { x0: sp.box.x1 + ext - 2.0, x1: sp.box.x1 + ext + 4.0, z0: ditch.z0 - 11.0, z1: ditch.z1 + 0.5 },
  ];
}

/** B2：按麦坡断壕墙外布景实际铺到的范围（断壕东西延伸+北拐、四级梯田带、上坡小路、远坡六条田带）再加四周 3 米，供远景第一层避让 */
export function ridgeHorizonInner(sp: ShapePlan): Rect {
  const pad = 3.0;
  const farW = sp.box.x0 - RIDGE_TRENCH_EXT_M - 3.5;
  const farE = sp.box.x1 + RIDGE_TRENCH_EXT_M + 3.5;
  // band4Z0 = sp.box.z0 - 12.6，其北六条远坡田带最北端再往北约 (4 + 5 * 26 + 18) * 0.07 ≈ 10.7 m
  const farN = sp.box.z0 - 23.4;
  const farS = sp.box.z1;
  return {
    x0: farW - pad,
    x1: farE + pad,
    z0: farN - pad,
    z1: farS + pad,
  };
}

/** 2A：生土断壕的南北断面（上 2 格踩亮壕沿 + 三道由浅到深的暖褐夯土色带 + 暖暗土平底，零石沿、零蓝黑） */
function carveRawEarthTrenchSpan(
  box: BoxFn,
  X0: number,
  X1: number,
  Z0: number,
  Z1: number,
  clearAboveY = 0,
) {
  if (X1 < X0 || Z1 < Z0) return;
  // 清空槽内体素
  box(X0, TRENCH_BOT + 1, Z0, X1, clearAboveY, Z1, null);
  // 壕底：暖暗土平底（HC.soilD = 0x4a3a26，绝不偏蓝）
  box(X0, TRENCH_BOT, Z0, X1, TRENCH_BOT, Z1, HC.soilD);

  // 北壁（游戏镜头正面直视）与南壁（俯视和跳石可见）：同样做三道暖褐大色带（黄昏背光下仍清晰分层、零偏蓝）
  for (const [za, zb, toeZ] of [
    [Z0, Z0 + 1, Z0 + 2],
    [Z1 - 1, Z1, Z1 - 2],
  ] as const) {
    // 最上 2 格：被踩亮的生土壕沿（比麦茬地面亮一档）
    box(X0, -2, za, X1, -1, zb, HC.straw);
    // 第一带（5 格高，y = -3..-7）：浅暖黄土
    box(X0, -7, za, X1, -3, zb, HC.ram);
    // 第二带（6 格高，y = -8..-13）：暖红褐生土（背光不发青灰）
    box(X0, -13, za, X1, -8, zb, HC.pot);
    // 第三带（6 格高，y = -14..-19）：深暖暗褐土
    box(X0, -19, za, X1, -14, zb, HC.potD);
    // 坡脚一格厚的落土基脚，让垂直断面接地更自然
    box(X0, -19, toeZ, X1, -15, toeZ, HC.soilD);
  }
}

/** 2A：壕底错开的削尖木桩（按壕宽自动排布 2–4 排；2×2 粗、10–13 格高 + 1×1 浅色退台尖，桩顶不高于 y = -4） */
function placeTrenchStakes(
  box: BoxFn,
  X0: number,
  X1: number,
  Z0: number,
  Z1: number,
  skip: Array<{ x0: number; x1: number; z0: number; z1: number }>,
) {
  const zMin = Z0 + 18;
  const zMax = Z1 - 20;
  const span = zMax - zMin;
  const rowCount = span >= 84 ? 4 : span >= 54 ? 3 : 2;
  const rows: number[] = [];
  for (let r = 0; r < rowCount; r++) {
    rows.push(Math.round(zMin + (span * r) / (rowCount - 1)));
  }
  const blocked = (x: number, z: number) =>
    skip.some(r => x + 1 >= r.x0 && x <= r.x1 && z + 1 >= r.z0 && z <= r.z1);
  // 固定节奏：每 14 格一根，相邻排错开 7 格，高度按周期 10..13 格错落
  const heights = [11, 13, 10, 12];
  let idx = 0;
  for (let x = X0 + 6; x <= X1 - 6; x += 14, idx++) {
    for (let r = 0; r < rows.length; r++) {
      const rowZ = rows[r];
      const off = (r & 1) === 0 ? 0 : 7;
      const phase = (r * 2) % heights.length;
      const sx = x + off;
      if (sx < X0 + 4 || sx + 1 > X1 - 4) continue;
      if (blocked(sx, rowZ)) continue;
      const h = heights[(idx + phase) % heights.length]; // 10..13 格桩身 + 2 格尖 = 12..15 格，最高到 y = -5（≤ -4）
      const bodyTop = TRENCH_BOT + h; // -10..-7
      const tipTop = Math.min(-5, bodyTop + 2);
      box(sx, TRENCH_BOT + 1, rowZ, sx + 1, TRENCH_BOT + 4, rowZ + 1, HC.post);
      box(sx, TRENCH_BOT + 5, rowZ, sx + 1, bodyTop, rowZ + 1, HC.woodD);
      // 1×1 浅色退台木尖（削尖截面）
      box(sx, bodyTop + 1, rowZ, sx, tipTop, rowZ, HC.woodL);
    }
  }
}

/** 2A：场内主断壕造型（由 shapeBuild.ts 在 pit 循环调用） */
export function ridgeTrench(c: Ctx, box: BoxFn, p: Rect, sp: ShapePlan) {
  const X0 = M(p.x0), X1 = M(p.x1) - 1, Z0 = M(p.z0), Z1 = M(p.z1) - 1;
  carveRawEarthTrenchSpan(box, X0, X1, Z0, Z1, -1);

  // 吊桥落点正下方（第 3–5 列）、两块跳石墩周围、以及东西跨壕原木栅附近留空
  const skip: Array<{ x0: number; x1: number; z0: number; z1: number }> = [];
  for (const s of sp.fixed?.sunk ?? []) {
    if (s.kind === 'drop') {
      skip.push({ x0: M(s.x0) - 4, x1: M(s.x1) + 3, z0: Z0 - 2, z1: Z1 + 2 });
    }
  }
  for (const st of sp.stones ?? []) {
    skip.push({ x0: M(st.x0) - 6, x1: M(st.x1) + 5, z0: M(st.z0) - 6, z1: M(st.z1) + 5 });
  }
  for (const mk of sp.fixed?.marks ?? []) {
    if (mk.kind === 'pier_rope') {
      const mx = M(mk.x), mz = M(mk.z);
      skip.push({ x0: mx - 12, x1: mx + 11, z0: mz - 12, z1: mz + 11 });
    }
  }
  skip.push({ x0: X0 - 2, x1: X0 + 22, z0: Z0 - 2, z1: Z1 + 2 });
  skip.push({ x0: X1 - 22, x1: X1 + 2, z0: Z0 - 2, z1: Z1 + 2 });

  placeTrenchStakes(box, X0, X1, Z0, Z1, skip);
  void c;
}

/** 2A：跳石改「挖壕时留下的夯土方墩」——从壕底起来、顶面齐平略亮、压旧木板，位置与大小不变 */
export function ridgeEarthPier(box: BoxFn, q: Rect) {
  const cx = Math.round(M((q.x0 + q.x1) / 2));
  const cz = Math.round(M((q.z0 + q.z1) / 2));
  const h = 10; // 20×20 格 = 1.40m × 1.40m，与原跳石一致
  // 夯土墩身，色带呼应生土壕壁
  box(cx - h, TRENCH_BOT, cz - h, cx + h - 1, -14, cz + h - 1, HC.potD);
  box(cx - h, -13, cz - h, cx + h - 1, -8, cz + h - 1, HC.pot);
  box(cx - h, -7, cz - h, cx + h - 1, -3, cz + h - 1, HC.ram);
  box(cx - h, -5, cz - h, cx + h - 1, -5, cz + h - 1, HC.earthD); // 夯层横缝
  // 顶面与地面齐平、比壕沿略亮
  box(cx - h, -2, cz - h, cx + h - 1, -1, cz + h - 1, HC.ramL);
  box(cx - h + 1, -1, cz - h + 1, cx + h - 2, -1, cz + h - 2, HC.yardL);
  // 顶上压一块旧木板（14×14 格，厚 1 格，y = 0，有板缝，一眼看出能站）
  box(cx - 7, 0, cz - 7, cx + 6, 0, cz + 6, HC.plank);
  for (let x = cx - 4; x <= cx + 4; x += 4) {
    box(x, 0, cz - 7, x, 0, cz + 6, HC.woodD);
  }
  box(cx - 7, 0, cz - 7, cx + 6, 0, cz - 7, HC.woodL);
  box(cx - 7, 0, cz + 6, cx + 6, 0, cz + 6, HC.woodL);
}

/** 2A：跨壕原木栅（清掉墙线处的编篱，立一排 3×3 原木留 1 格缝，高出两侧墙 4 格，上下两道横木拉住） */
function buildCrossTrenchPalisade(box: BoxFn, wallX: number, Z0: number, Z1: number, wallH: number) {
  // 先清掉 shapeBuild 原砌的编篱段（含壕槽内），再补回壕底和南北端壁
  box(wallX - 4, TRENCH_BOT + 1, Z0 + 2, wallX + 4, wallH + 14, Z1 - 2, null);
  box(wallX - 4, TRENCH_BOT, Z0, wallX + 4, TRENCH_BOT, Z1, HC.soilD);

  const logTop = wallH + 4; // 比两侧墙高 4 格
  let k = 0;
  for (let z = Z0 + 2; z + 2 <= Z1 - 2; z += 4, k++) {
    const top = logTop + (k % 2 === 0 ? 1 : 0);
    const col = k % 3 === 0 ? HC.post : k % 3 === 1 ? HC.woodD : HC.wood;
    // 3×3 方原木从壕底一直立到高出墙顶 4 格
    box(wallX - 1, TRENCH_BOT, z, wallX + 1, top, z + 2, col);
    // 顶部退台削尖（2×2 过渡 + 1×1 浅色木尖）
    box(wallX - 1, top + 1, z + 1, wallX, top + 1, z + 1, HC.woodL);
    // 上下两道横木处绑麻绳
    for (const ry of [10, wallH - 5]) {
      box(wallX - 2, ry, z, wallX + 2, ry + 1, z + 2, HC.rope);
    }
  }
  // 壕内下撑木 + 地上两道贯通横木（贴原木两侧夹住）
  for (const [y0, y1, col] of [
    [-11, -10, HC.post],
    [9, 11, HC.wood],
    [wallH - 6, wallH - 4, HC.wood],
  ] as const) {
    box(wallX - 2, y0, Z0, wallX - 2, y1, Z1, col);
    box(wallX + 2, y0, Z0, wallX + 2, y1, Z1, col);
    box(wallX - 2, y1, Z0, wallX - 2, y1, Z1, HC.woodL);
    box(wallX + 2, y1, Z0, wallX + 2, y1, Z1, HC.woodL);
  }
}

/** 2A：壕在东、西两头穿出墙外 ≥ 10 m（实延 15 m 并向北拐进土坎后，任何游戏镜头看不到断头）+ 跨壕原木栅 */
export function ridgePostBuild(c: Ctx, box: BoxFn, sp: ShapePlan, plan: ArenaPlan) {
  const ditch = sp.pits.find(p => p.kind === 'ditch');
  if (!ditch) return;
  const Z0 = M(ditch.z0), Z1 = M(ditch.z1) - 1;
  const XW = M(sp.box.x0), XE = M(sp.box.x1) - 1;
  const extCells = Math.round(RIDGE_TRENCH_EXT_M / CELL); // ~214 格 (15.0 m)
  const wallH = M(wallHOf(plan.style));

  // 西头延伸：从西墙外往西 22 m，远端拐向北，紧贴西墙也看不到断头
  const wx0 = XW - extCells;
  const wx1 = XW + 10;
  // 清掉西外沿原有编篱（含端柱）
  box(XW - 8, TRENCH_BOT + 1, Z0 + 2, XW + 6, wallH + 14, Z1 - 2, null);
  c.earthHole?.(ditch.x0 - RIDGE_TRENCH_EXT_M - 3.5, ditch.z0, ditch.x0 + 0.35, ditch.z1);
  carveRawEarthTrenchSpan(box, wx0, wx1, Z0, Z1, 68);
  placeTrenchStakes(box, wx0 + 18, XW - 4, Z0, Z1, []);
  // 西头尽头向北拐弯（宽 52 格、向北 140 格）
  const bendW = 52;
  c.earthHole?.(ditch.x0 - RIDGE_TRENCH_EXT_M - 3.5, ditch.z0 - 10.0, ditch.x0 - RIDGE_TRENCH_EXT_M + 1.2, ditch.z0 + 0.3);
  box(wx0 - 12, TRENCH_BOT + 1, Z0 - 140, wx0 + bendW, 68, Z0 - 1, null);
  box(wx0 - 12, TRENCH_BOT, Z0 - 140, wx0 + bendW, TRENCH_BOT, Z1, HC.soilD);
  for (const [xa, xb] of [[wx0 - 12, wx0 - 11], [wx0 + bendW - 1, wx0 + bendW]] as const) {
    box(xa, -2, Z0 - 140, xb, -1, Z0 - 1, HC.straw);
    box(xa, -7, Z0 - 140, xb, -3, Z0 - 1, HC.ram);
    box(xa, -13, Z0 - 140, xb, -8, Z0 - 1, HC.pot);
    box(xa, -19, Z0 - 140, xb, -14, Z0 - 1, HC.potD);
  }

  // 东头延伸：从东墙外往东 22 m，远端向北拐出视野
  const ex0 = XE - 10;
  const ex1 = XE + extCells;
  box(XE - 6, TRENCH_BOT + 1, Z0 + 2, XE + 8, wallH + 14, Z1 - 2, null);
  c.earthHole?.(ditch.x1 - 0.35, ditch.z0, ditch.x1 + RIDGE_TRENCH_EXT_M + 3.5, ditch.z1);
  carveRawEarthTrenchSpan(box, ex0, ex1, Z0, Z1, 68);
  placeTrenchStakes(box, XE + 4, ex1 - 18, Z0, Z1, []);
  c.earthHole?.(ditch.x1 + RIDGE_TRENCH_EXT_M - 1.2, ditch.z0 - 10.0, ditch.x1 + RIDGE_TRENCH_EXT_M + 3.5, ditch.z0 + 0.3);
  box(ex1 - bendW, TRENCH_BOT + 1, Z0 - 140, ex1 + 12, 68, Z0 - 1, null);
  box(ex1 - bendW, TRENCH_BOT, Z0 - 140, ex1 + 12, TRENCH_BOT, Z1, HC.soilD);
  for (const [xa, xb] of [[ex1 - bendW, ex1 - bendW + 1], [ex1 + 11, ex1 + 12]] as const) {
    box(xa, -2, Z0 - 140, xb, -1, Z0 - 1, HC.straw);
    box(xa, -7, Z0 - 140, xb, -3, Z0 - 1, HC.ram);
    box(xa, -13, Z0 - 140, xb, -8, Z0 - 1, HC.pot);
    box(xa, -19, Z0 - 140, xb, -14, Z0 - 1, HC.potD);
  }

  // 东西墙跨壕两处：立在墙体中心线（col 0 中心 XW+14、col 18 中心 XE-14），与南北两侧夯土墙严丝合缝对齐
  buildCrossTrenchPalisade(box, XW + 14, Z0, Z1, wallH);
  buildCrossTrenchPalisade(box, XE - 14, Z0, Z1, wallH);

  // 2E：北半场中间火塘（第 3 行第 8–9 列一带，高不过 2 格、不带碰撞：石圈 + 灰 + 炭木 + 一点余烬）
  ridgeNorthFirepit(c, box, sp);
}

/** 2E：北半场火塘（第 3 行第 8–9 列，高 ≤ 2 格、无碰撞） */
function ridgeNorthFirepit(c: Ctx, box: BoxFn, sp: ShapePlan) {
  const fx = sp.box.x0 + 8.85 * 1.96;
  const fz = sp.box.z0 + 3.55 * 1.96;
  const CX = M(fx), CZ = M(fz);
  // 石圈（八角大块，高仅 1–2 格 y = 0..1）
  box(CX - 9, 0, CZ - 6, CX + 9, 1, CZ + 6, PL.stoneD);
  box(CX - 6, 0, CZ - 9, CX + 6, 1, CZ + 9, PL.stoneD);
  box(CX - 8, 1, CZ - 5, CX + 8, 1, CZ + 5, PL.stone);
  box(CX - 5, 1, CZ - 8, CX + 5, 1, CZ + 8, PL.stone);
  // 内部掏空填灰（y = 0）+ 炭柴（y = 1）+ 几点余烬（glow = 1）
  box(CX - 6, 0, CZ - 4, CX + 6, 1, CZ + 4, null);
  box(CX - 4, 0, CZ - 6, CX + 4, 1, CZ + 6, null);
  box(CX - 6, 0, CZ - 4, CX + 6, 0, CZ + 4, HC.ash);
  box(CX - 4, 0, CZ - 6, CX + 4, 0, CZ + 6, HC.ash);
  box(CX - 4, 0, CZ - 4, CX + 4, 0, CZ + 4, HC.char);
  // 两截烧黑的柴（高 1 格 y = 1）
  box(CX - 5, 1, CZ - 1, CX + 3, 1, CZ, HC.charL);
  box(CX - 1, 1, CZ - 4, CX, 1, CZ + 4, HC.char);
  // 中心余烬（高 1 格，微亮不刺眼）
  box(CX - 2, 0, CZ - 2, CX + 2, 0, CZ + 2, 0xb84018, 1);
  box(CX - 1, 1, CZ - 1, CX + 1, 1, CZ + 1, HC.ember, 1);
  smoke(c, [fx, 0.35, fz], { rate: 1.0, col: 0x6e6862 });
}

/** 2E：西北角黄巾草棚营（贴北墙两间大小不同的茅草棚 + 棚前兵器架/粮袋/黄幡；贴西墙两格放柴垛草垛，绝不挡第 3 行西出口门框） */
export function ridgeNwCampInfill(
  c: Ctx,
  q: Rect,
  box: Rect,
  wc: number,
  dc: number,
  clearWalls: () => void,
) {
  const rowApprox = Math.round((q.z0 - box.z0) / 1.96);
  const X0 = M(q.x0), Z0 = M(q.z0);
  const B: BoxFn = (x0, y0, z0, x1, y1, z1, col, glow) => {
    c.w.box(X0 + Math.min(x0, x1), Math.min(y0, y1), Z0 + Math.min(z0, z1), X0 + Math.max(x0, x1), Math.max(y0, y1), Z0 + Math.max(z0, z1), col, glow);
  };

  // 第 1 行（cols 0..4）：已由第 0 行一并清墙建棚，此处跳过避免抹掉南半截草棚
  if (rowApprox === 1) return;

  // 第 2 行（cols 0..1，紧贴西出口北侧）：清掉石墙，摆草垛与柴垛，南沿给第 3 行西出口门框留足 12 格净空
  if (rowApprox === 2) {
    clearWalls();
    const safeZ1 = dc - 12; // 离西出口门框留出 0.84 m 净空
    B(0, -1, 0, wc - 1, -1, dc - 1, HC.earthD);
    // 贴西墙一垛大麦草垛（三级退台）
    B(2, 0, 2, 26, 10, safeZ1, HC.straw);
    B(2, 5, 2, 26, 5, safeZ1, HC.rope);
    B(5, 11, 5, 23, 16, safeZ1 - 3, HC.strawL);
    B(9, 17, 7, 19, 20, safeZ1 - 5, HC.strawL);
    // 旁边一垛码好的木柴垛
    for (let r = 0; r < 3; r++) {
      const ya = r * 3, yb = ya + 2;
      const xa = 30 + r * 2, xb = Math.min(wc - 3, 52 - r * 2);
      if (xb - xa < 6) break;
      for (let x = xa; x + 2 <= xb; x += 4) {
        B(x, ya, 3, x + 2, yb, safeZ1 - 1, ((x + r) & 1) === 0 ? HC.woodD : HC.wood);
        B(x + 1, ya + 1, safeZ1 - 1, x + 1, ya + 1, safeZ1 - 1, HC.woodL);
      }
      B(xa, ya, 7, xb, yb, 8, HC.rope);
    }
    return;
  }

  // 第 0 行（cols 0..5）：一并清掉第 0、1 行的原围墙（56 格深 × 140 格宽，第 0 行还多出 col 5 共 168 格宽）
  clearWalls();
  c.w.box(X0, 0, Z0, X0 + 139, 74, Z0 + 55, null);
  // 地面铺实黄土（两行深 + 向北延伸 28 格让草棚有真实进深）
  B(-12, -1, -30, 167, -1, 27, HC.earthD);
  B(-12, -1, 28, 139, -1, 55, HC.earthD);

  // 辅助：建一间朝南敞口、内部暗、檐高 2.4–3.0 m（34–42 格）、门洞 ≥ 1.7 m（≥ 25 格）的黄巾茅草棚
  const buildHut = (x0: number, x1: number, z0: number, z1: number, eaveH: number, roofTiers: Array<[number, number]>) => {
    // 地面略压暗土
    B(x0, -1, z0, x1, -1, z1, HC.soilD);
    // 后墙（北）与东西侧墙（夯土带横缝）
    B(x0, 0, z0, x1, eaveH, z0 + 3, HC.ram);
    B(x0, 0, z0, x0 + 3, eaveH, z1, HC.ram);
    B(x1 - 3, 0, z0, x1, eaveH, z1, HC.ram);
    for (let y = 5; y < eaveH; y += 6) {
      B(x0, y, z0, x1, y, z0 + 3, HC.ramD);
      B(x0, y, z0, x0 + 3, y, z1, HC.ramD);
      B(x1 - 3, y, z0, x1, y, z1, HC.ramD);
    }
    // 内部暗腔（朝南敞口一眼看进去是暗的，不显空心纸片）
    B(x0 + 4, 0, z0 + 4, x1 - 4, eaveH - 2, z1 - 8, HC.dark);
    B(x0 + 4, 0, z1 - 7, x1 - 4, 0, z1 - 1, HC.soilD);
    // 朝南敞口立柱 + 顶梁（门洞净高 = eaveH - 4 ≥ 29 格 ≈ 2.03 m ≥ 1.7 m）
    const posts = [x0 + 1, x1 - 2];
    if (x1 - x0 > 58) posts.push(Math.round((x0 + x1) / 2));
    for (const px of posts) {
      B(px - 1, 0, z1 - 2, px + 1, 2, z1, PL.stoneD);
      B(px, 3, z1 - 1, px + 1, eaveH, z1, HC.post);
    }
    B(x0, eaveH - 2, z1 - 2, x1, eaveH, z1, HC.woodD);
    // 现成 thatch 茅草顶
    thatch(B, x0 - 4, x1 + 3, z0 - 4, z1 + 4, eaveH + 1, roofTiers);
  };

  // 草棚一（西侧大营棚：宽 80 格 ≈ 5.6 m，檐高 38 格 = 2.66 m）
  buildHut(2, 82, -26, 38, 38, [[0, 5], [5, 5], [5, 4]]);
  // 草棚二（东侧小草棚：宽 48 格 ≈ 3.4 m，檐高 34 格 = 2.38 m，错落大小）
  buildHut(88, 136, -20, 36, 34, [[0, 4], [5, 4], [4, 4]]);
  // 第 0 行最东一格（col 5，x = 140..167）：矮夯土营墙 + 几袋粮 + 木箱收边
  B(140, 0, 0, 165, 22, 6, HC.ram);
  for (const y of [6, 12, 18]) B(140, y, 0, 165, y, 6, HC.ramD);
  B(140, 23, 0, 165, 24, 6, HC.ramL);
  B(143, 0, 10, 155, 8, 22, HC.wood);
  B(143, 4, 10, 155, 4, 22, HC.woodD);
  B(157, 0, 12, 165, 6, 22, HC.hemp);

  // 棚前道具（严格落在第 1 行南沿 z = 41..54 内，绝不侵占第 2 行可走格）：
  // 1) 兵器架（草棚一南前 x = 44..72）
  B(46, 0, 44, 48, 22, 46, HC.post);
  B(68, 0, 44, 70, 22, 46, HC.post);
  B(45, 7, 45, 71, 8, 46, HC.woodD);
  B(45, 17, 45, 71, 18, 46, HC.wood);
  for (const sx of [51, 56, 61, 65]) {
    B(sx, 1, 46, sx, 25, 46, HC.woodL);
    B(sx, 26, 46, sx, 29, 46, HC.ironL); // 枪头/刀刃
  }
  // 2) 几袋粮（草棚二南前 x = 90..124）
  B(91, 0, 43, 102, 7, 52, HC.hemp);
  B(93, 8, 44, 100, 11, 50, HC.hempD);
  B(95, 4, 43, 97, 4, 52, HC.rope);
  B(105, 0, 44, 116, 6, 53, HC.hempD);
  B(107, 7, 45, 115, 10, 51, HC.hemp);
  B(118, 0, 43, 126, 5, 51, HC.hemp);
  // 3) 一面黄幡（立在草棚二东南角 x = 132, z = 47）
  B(130, 0, 45, 134, 3, 49, PL.stoneD);
  B(131, 4, 46, 132, 48, 47, HC.post);
  banner(B, 133, 47, 45, 8, 22);
}

/** 2B：东北角 5×5 实心块的夯土烽燧（台基 40 格 + 三级退台燧身至 150 格 ≈ 10.5 m + 女墙/积薪火/高杆兜零黄幡 + 朝西木梯与脚下积薪垛） */
export function ridgeBeaconTower(
  c: Ctx,
  q: Rect,
  wc: number,
  dc: number,
  exS: boolean,
  clearWalls: () => void,
) {
  clearWalls();
  const X0 = M(q.x0), Z0 = M(q.z0);
  const B: BoxFn = (x0, y0, z0, x1, y1, z1, col, glow) => {
    c.w.box(X0 + Math.min(x0, x1), Math.min(y0, y1), Z0 + Math.min(z0, z1), X0 + Math.max(x0, x1), Math.max(y0, y1), Z0 + Math.max(z0, z1), col, glow);
  };
  const ring = (x0: number, z0: number, x1: number, z1: number, y: number, col: number) => {
    B(x0, y, z0, x1, y, z0, col); B(x0, y, z1, x1, y, z1, col);
    B(x0, y, z0, x0, y, z1, col); B(x1, y, z0, x1, y, z1, col);
  };
  const rammedTier = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    B(x0, y0, z0, x1, y1, z1, HC.ram);
    for (let y = y0 + 5; y < y1; y += 6) ring(x0, z0, x1, z1, y, HC.ramD);
    // 顶部收边土面（亮一档夯土，绝不用深色木板）
    B(x0, y1, z0, x1, y1, z1, HC.earthL);
    ring(x0, z0, x1, z1, y1, HC.ramL);
  };
  const firewoodStack = (x0: number, y0: number, z0: number, x1: number, z1: number, rows: number) => {
    for (let r = 0; r < rows; r++) {
      const ya = y0 + r * 3, yb = ya + 2;
      const za = z0 + r * 2, zb = z1 - r * 2;
      if (zb - za < 4) break;
      for (let z = za; z + 2 <= zb; z += 4) {
        const col = ((z + r) & 1) === 0 ? HC.woodD : HC.wood;
        B(x0, ya, z, x1, yb, z + 2, col);
        // 朝西切面露浅色木芯
        B(x0, ya + 1, z + 1, x0, ya + 1, z + 1, HC.woodL);
      }
      // 捆柴绳
      B(x0 + 2, ya, za, x0 + 3, yb, zb, HC.rope);
      if (x1 - x0 >= 6) B(x1 - 3, ya, za, x1 - 2, yb, zb, HC.rope);
    }
  };
  const westLadder = (wallX: number, y0: number, y1: number, zc: number) => {
    // 贴在朝西壁面外 2 格：两根立木 + 每 4 格一道横档
    B(wallX - 2, y0, zc - 5, wallX - 1, y1, zc - 4, HC.woodD);
    B(wallX - 2, y0, zc + 4, wallX - 1, y1, zc + 5, HC.woodD);
    for (let y = y0 + 3; y <= y1 - 2; y += 4) {
      B(wallX - 2, y, zc - 4, wallX - 1, y, zc + 4, HC.woodL);
    }
  };

  // 1) 夯土台基（占满 5×5，南沿给东出口门框让开 14 格；西沿留 10 格在 # 内摆梯脚栏和两垛积薪，不侵占第 13 列可走格）
  const px0 = 11, px1 = wc + 24, pz0 = -24, pz1 = dc - (exS ? 14 : 10);
  B(0, -1, pz0, px1, -1, dc - 1, HC.earthD);
  // 石基脚 + 夯土台基至 y = 39（40 格高，与墙齐）
  B(px0, 0, pz0, px1, 3, pz1, PL.stoneD);
  B(px0, 3, pz0, px1, 3, pz1, PL.stone);
  rammedTier(px0, 4, pz0, px1, 39, pz1);

  // 2) 燧身：三级退台夯土墩（下 84×84、中 68×68、上 52×52，总高 150 格 ≈ 10.5 m，全图最高）
  const cx = Math.min(wc - 14, Math.max(px0 + 46, Math.floor((px0 + wc) * 0.56)));
  const cz = Math.min(pz1 - 46, Math.max(26, Math.floor(pz1 * 0.50)));
  rammedTier(cx - 42, 40, cz - 42, cx + 41, 81, cz + 41);   // 下层 84×84，高 42 格 (y=40..81)
  rammedTier(cx - 34, 82, cz - 34, cx + 33, 117, cz + 33);  // 中层 68×68，高 36 格 (y=82..117)
  rammedTier(cx - 26, 118, cz - 26, cx + 25, 149, cz + 25); // 上层 52×52，高 32 格 (y=118..149)

  // 3) 燧顶：一圈矮女墙（每面两个宽垛口，大块体）
  const t0x = cx - 26, t1x = cx + 25, t0z = cz - 26, t1z = cz + 25;
  // 女墙基段 y = 150..153（厚 3 格）
  B(t0x, 150, t0z, t1x, 153, t0z + 2, HC.ram);
  B(t0x, 150, t1z - 2, t1x, 153, t1z, HC.ram);
  B(t0x, 150, t0z, t0x + 2, 153, t1z, HC.ram);
  B(t1x - 2, 150, t0z, t1x, 153, t1z, HC.ram);
  // 每面三座宽垛（中间留 2 个 8 格宽垛口），高 y = 154..158
  const merlonsX: Array<[number, number]> = [[t0x, t0x + 11], [cx - 6, cx + 5], [t1x - 11, t1x]];
  const merlonsZ: Array<[number, number]> = [[t0z, t0z + 11], [cz - 6, cz + 5], [t1z - 11, t1z]];
  for (const [a, b] of merlonsX) {
    B(a, 154, t0z, b, 158, t0z + 2, HC.ram); B(a, 158, t0z, b, 158, t0z + 2, HC.ramL);
    B(a, 154, t1z - 2, b, 158, t1z, HC.ram); B(a, 158, t1z - 2, b, 158, t1z, HC.ramL);
  }
  for (const [a, b] of merlonsZ) {
    B(t0x, 154, a, t0x + 2, 158, b, HC.ram); B(t0x, 158, a, t0x + 2, 158, b, HC.ramL);
    B(t1x - 2, 154, a, t1x, 158, b, HC.ram); B(t1x - 2, 158, a, t1x, 158, b, HC.ramL);
  }

  // 4) 顶心烧着的积薪：炭灰灶台 + 交叉薪柴 + 三层由深到浅发光火体素（高出女墙，一眼望见烽火）+ c.flame + 1 盏 c.light + smoke
  const fx = cx + 2, fz = cz + 2;
  B(fx - 9, 150, fz - 9, fx + 9, 151, fz + 9, HC.char);
  B(fx - 7, 151, fz - 7, fx + 7, 151, fz + 7, HC.ash);
  B(fx - 8, 152, fz - 6, fx + 8, 155, fz + 6, HC.woodD);
  B(fx - 6, 155, fz - 8, fx + 6, 158, fz + 8, HC.charL);
  // 三层由深到浅的发光体素火焰（高出女墙顶 y=158，清晰耀眼）
  B(fx - 6, 159, fz - 6, fx + 6, 162, fz + 6, 0xd84c1a, 1);
  B(fx - 4, 163, fz - 4, fx + 4, 167, fz + 4, HC.ember, 1);
  B(fx - 2, 168, fz - 2, fx + 2, 173, fz + 2, HC.emberL, 1);
  const wfx = (X0 + fx + 0.5) * CELL;
  const wfy = 170 * CELL;
  const wfz = (Z0 + fz + 0.5) * CELL;
  c.flame([wfx, wfy + 0.15, wfz], 0xff8a38, 0.42);
  c.light([wfx, wfy + 1.1, wfz], 0xff9a48, 2.2, 11);
  smoke(c, [wfx, wfy + 1.2, wfz], { rate: 3.0, col: 0x5c544c });

  // 5) 燧顶高杆 + 杆头兜零（方筐）+ 现成黄幡（立在西北角，不遮挡中央积薪火堆）
  const poleX = t0x + 7, poleZ = t0z + 8;
  B(poleX - 2, 150, poleZ - 2, poleX + 2, 153, poleZ + 2, PL.stoneD);
  B(poleX - 1, 154, poleZ - 1, poleX, 202, poleZ, HC.post);
  // 横挑杆向西挑出吊兜零方筐
  B(poleX - 15, 198, poleZ - 1, poleX + 2, 199, poleZ, HC.woodD);
  B(poleX - 13, 189, poleZ - 1, poleX - 12, 197, poleZ - 1, HC.rope);
  // 兜零方筐（7×7 空心木筐 + 炭火芯）
  B(poleX - 16, 181, poleZ - 4, poleX - 10, 182, poleZ + 2, HC.woodD);
  B(poleX - 16, 187, poleZ - 4, poleX - 10, 188, poleZ + 2, HC.wood);
  for (const dx of [-16, -10]) for (const dz of [-4, 2]) B(poleX + dx, 183, poleZ + dz, poleX + dx, 186, poleZ + dz, HC.woodD);
  B(poleX - 14, 183, poleZ - 2, poleX - 12, 186, poleZ, 0xd84c1a, 1);
  // 现成黄幡挂在杆上
  banner(B, poleX + 2, poleZ, 196, 10, 26);

  // 6) 朝西木梯（燧身三级各贴一架木梯，台基朝西靠一架短梯到地面；梯脚被矮木栏和一小垛积薪挡住，绝不显得能爬）
  westLadder(cx - 42, 40, 81, cz);
  westLadder(cx - 34, 82, 117, cz);
  westLadder(cx - 26, 118, 150, cz);
  const lowLadZ = cz + 12;
  westLadder(px0, 0, 40, lowLadZ);
  // 挡住短梯脚的矮木栏（留在 # 西缘 1..9 内，不侵占第 13 列）
  B(2, 0, lowLadZ - 9, 3, 11, lowLadZ - 8, HC.post);
  B(2, 0, lowLadZ + 8, 3, 11, lowLadZ + 9, HC.post);
  B(2, 4, lowLadZ - 8, 3, 5, lowLadZ + 8, HC.wood);
  B(2, 9, lowLadZ - 8, 3, 10, lowLadZ + 8, HC.woodL);
  // 梯脚内侧一小垛积薪
  firewoodStack(4, 0, lowLadZ - 6, 8, lowLadZ + 6, 3);

  // 7) 台基脚下（西沿 # 内紧贴第 13 列）：南北两垛码好的积薪
  firewoodStack(1, 0, 14, 9, 36, 4);
  firewoodStack(1, 0, pz1 - 24, 9, pz1 - 4, 4);
}

/** 2B：计算麦坡断壕烽燧顶世界坐标（供第二波点烽火星特效使用） */
export function ridgeBeaconTopPos(sp: ShapePlan): [number, number, number] {
  // NE 5×5 实心块：第 14–18 列、第 0–4 行（一格 1.96 m）
  const bx = sp.box.x0 + 16.7 * 1.96;
  const bz = sp.box.z0 + 2.1 * 1.96;
  const by = 164 * CELL;
  return [bx, by, bz];
}

/** 2C：麦坡断壕箭台——夯土台身（带夯层横缝）、纯土顶面、四周 2 格略深台沿，零木板面、零角柱、零挡箭物 */
export function ridgePlatform(box: BoxFn, q: PlatformRect, _sp: ShapePlan) {
  const X0 = M(q.x0), X1 = M(q.x1) - 1, Z0 = M(q.z0), Z1 = M(q.z1) - 1;
  const HP = M(q.h ?? 0.56) - 1; // 7（0.56 m 低台）
  // 夯土台身（y = -1..HP-1）+ 夯层横缝
  box(X0, -1, Z0, X1, HP - 1, Z1, HC.ram);
  box(X0, 0, Z0, X1, 0, Z1, HC.earthD);
  for (const y of [2, 5]) if (y < HP) box(X0, y, Z0, X1, y, Z1, HC.ramD);
  // 顶面：四周 2 格宽略深土边让人一眼看清台沿，中间是压实黄土面
  box(X0, HP, Z0, X1, HP, Z1, HC.ramD);
  box(X0 + 2, HP, Z0 + 2, X1 - 2, HP, Z1 - 2, HC.ramL);
  void PLAY;
}

/** 2F：麦坡断壕墙外梯田（按东西等高带往北逐级抬升 0 → 8 → 16 → 24 → 32 格，南向土坎 + 田埂 + 成行交替深浅麦垄 + 茬地 + 上坡小路） */
export function ridgeFarTerraces(c: Ctx, f: Parameters<NonNullable<Locale['far']>>[1]) {
  const sp = f.arena?.shape;
  if (!sp) return;
  const w = c.w;
  const se = f.p.season as SeasonId;
  const G = GRASS[se], S = STUBBLE[se];
  const palA = cropOf(se, 0), palB = cropOf(se, 1);
  const ditch = sp.pits.find(p => p.kind === 'ditch');
  const ditchZ0 = ditch ? ditch.z0 : -2.45;
  const ditchZ1 = ditch ? ditch.z1 : 3.43;

  // 场内保护区：仅含场地本体与围墙、东北烽燧外延、西北草棚外延（2A 墙外断壕体素全在 y ≤ -1，无需保护 y ≥ 0 或 flora mass，确保彻底清掉旧树/大草垛）
  const bx0 = sp.box.x0, bx1 = sp.box.x1, bz0 = sp.box.z0, bz1 = sp.box.z1;
  const inArenaOrInfill = (x: number, z: number) => {
    // 场地本体 + 围墙带（含跨壕原木栅）
    if (x >= bx0 - 0.6 && x <= bx1 + 0.6 && z >= bz0 - 0.6 && z <= bz1 + 0.6) return true;
    // 东北烽燧台基向东/向北延展区
    if (x >= bx1 - 10.2 && x <= bx1 + 2.4 && z >= bz0 - 2.4 && z <= bz0 + 10.2) return true;
    // 西北草棚向北延展区
    if (x >= bx0 - 1.4 && x <= bx0 + 12.2 && z >= bz0 - 2.6 && z <= bz0 + 4.4) return true;
    return false;
  };

  // 1) 清理落在墙外（含东西穿墙断壕上方及壕南麦田）的旧建筑组/树/大草垛/平顶麦块，绝不悬空、半埋或压壕（南墙外前景 z > bz1 + 0.6 保留不动）
  const shouldClearOuter = (x: number, z: number) => {
    if (inArenaOrInfill(x, z)) return false;
    if (z > bz1 + 0.6) return false; // 保留南缘前景
    return true;
  };
  for (const k of [...w.cells.keys()]) {
    const y = voxY(k);
    if (y < 0) continue;
    const x = (voxX(k) + 0.5) * CELL, z = (voxZ(k) + 0.5) * CELL;
    if (shouldClearOuter(x, z)) w.cells.delete(k);
  }
  const fp = plot(w);
  for (let i = fp.masses.length - 1; i >= 0; i--) {
    const m = fp.masses[i];
    const cx = ((m.x0 + m.x1) * 0.5) * CELL, cz = ((m.z0 + m.z1) * 0.5) * CELL;
    if (shouldClearOuter(cx, cz)) fp.masses.splice(i, 1);
  }

  // 辅助：添加低开销 bevelled 块体（合批进 flora 单网格，零额外 draw call）
  const addMass = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, o: Partial<Mass> = {}) => {
    const a0 = Math.min(x0, x1), a1 = Math.max(x0, x1);
    const b0 = Math.min(y0, y1), b1 = Math.max(y0, y1);
    const c0 = Math.min(z0, z1), c1 = Math.max(z0, z1);
    if (a1 < a0 || b1 < b0 || c1 < c0) return;
    fp.masses.push({ x0: a0, x1: a1, y0: b0, y1: b1, z0: c0, z1: c1, cx: 0, cz: 0, top: tone(side, 1.1), side, low: tone(side, 0.76), band: 0, ...o });
  };

  // 辅助：在一条东西向梯田带子上建土体 + 朝南深土色土坎（带夯层横缝）+ 坎顶 3 格宽 2 格高田埂 + 成行平行麦垄 / 茬地 / 上坡小路
  interface TerracePatch {
    x0: number; // 米
    x1: number; // 米
    kind: 'wheat' | 'stubble' | 'path';
    wheatH?: number;
  }
  const buildBand = (
    z0m: number,
    z1m: number,
    yTop: number, // 0, 8, 16, 24, 32
    ySouthBase: number,
    patches: TerracePatch[],
    drawSouthFace = true,
  ) => {
    const Z0 = M(z0m), Z1 = M(z1m) - 1;
    if (Z1 <= Z0 + 6) return;
    for (const pt of patches) {
      const X0 = M(pt.x0), X1 = M(pt.x1) - 1;
      if (X1 <= X0 + 6) continue;
      const topCol = pt.kind === 'path' ? HC.track : pt.kind === 'stubble' ? S[0] : HC.soilD;
      // 梯田主体土方（抬升带才建高台；yTop === 0 已有底层地面）
      if (yTop > 0) {
        addMass(X0, -1, Z0, X1, yTop - 1, Z1, HC.earthD, { top: topCol, low: HC.soilD, band: 2 });
        if (drawSouthFace && yTop > ySouthBase) {
          // 朝南深土色土坎立面 + 1–2 道夯层横缝
          const f0 = Math.max(0, ySouthBase);
          addMass(X0, f0, Z1 - 1, X1, yTop - 1, Z1, HC.potD, { top: HC.earthD, low: HC.soilD, band: 2 });
          const seam1 = Math.floor((f0 + yTop - 1) * 0.5);
          if (seam1 > f0 && seam1 < yTop - 1) {
            addMass(X0, seam1, Z1, X1, seam1, Z1, HC.soilD, { top: HC.soilD, low: HC.soilD });
          }
          if (yTop - f0 >= 10) {
            const seam2 = f0 + 3;
            addMass(X0, seam2, Z1, X1, seam2, Z1, HC.soilD, { top: HC.soilD, low: HC.soilD });
          }
          // 坎顶 3 格宽、2 格高田埂（小路穿过处留缺口、改成踏步土阶）
          if (pt.kind !== 'path') {
            addMass(X0, yTop, Z1 - 2, X1, yTop + 1, Z1, G[0], { top: G[2], low: HC.earthD, band: 1 });
          } else {
            // 上坡小路在土坎处的宽土阶（两级，贴着土坎南面顺着上来）
            const midY = Math.floor((f0 + yTop) * 0.5);
            addMass(X0 + 2, f0, Z1 + 1, X1 - 2, midY, Z1 + 7, HC.ram, { top: HC.track, low: HC.earthD });
            addMass(X0 + 2, midY, Z1 - 1, X1 - 2, yTop - 1, Z1 + 3, HC.ram, { top: HC.track, low: HC.earthD });
          }
        }
      }

      // 带面内容
      const zPadS = drawSouthFace && yTop > 0 && pt.kind !== 'path' ? 5 : 2;
      const zStart = Z0 + 3, zEnd = Z1 - zPadS;
      if (pt.kind === 'wheat') {
        // 成行平行东西向麦垄：每行 5 格宽、间隔 2 格深土垄沟，两种深浅麦色交替（俯视一眼看出一行行垄，绝非纯色平顶板）
        const H = pt.wheatH ?? 10;
        let rowIdx = 0;
        for (let z = zStart; z + 4 <= zEnd; z += 7, rowIdx++) {
          const pal = (rowIdx & 1) === 0 ? palA : palB;
          const h = H + (rowIdx % 2 === 0 ? 1 : 0);
          wheatBed(c, X0 + 2, z, X1 - 2, z + 4, h, pal, ['+z'], yTop);
        }
      } else if (pt.kind === 'stubble') {
        // 收割过的麦茬地：整片暖麦茬底土 + 柔和东西向矮茬垄（自然麦茬层次，不做黑白斑马条）
        addMass(X0 + 1, yTop, zStart, X1 - 1, yTop, zEnd, HC.earthL, { top: S[0], low: HC.earthD });
        for (let z = zStart + 1; z + 2 <= zEnd; z += 6) {
          addMass(X0 + 2, yTop + 1, z, X1 - 2, yTop + 1, z + 2, S[1], { top: S[1], low: S[0] });
        }
      } else {
        // 上坡土路：两条浅车辙/压实路心
        addMass(X0, yTop, Z0, X1, yTop, Z1, HC.track, { top: HC.track, low: HC.trackD });
        addMass(X0 + 5, yTop, Z0, X0 + 7, yTop, Z1, HC.trackD, { top: HC.trackD, low: HC.trackD });
        addMass(X1 - 7, yTop, Z0, X1 - 5, yTop, Z1, HC.trackD, { top: HC.trackD, low: HC.trackD });
      }
    }
  };

  // 辅助：在抬高的梯田带面上立几棵实心接地的乡野榆树（全用 mass 棱柱，脚底直接坐在 yTop 上，零悬空零半埋）
  const terraceTree = (xm: number, zm: number, yTop: number, trunkH: number) => {
    const CX = M(xm), CZ = M(zm);
    addMass(CX - 3, yTop, CZ - 3, CX + 3, yTop + 3, CZ + 3, HC.post, { top: HC.woodD, low: HC.post });
    addMass(CX - 2, yTop + 4, CZ - 2, CX + 2, yTop + trunkH, CZ + 2, HC.woodD, { top: HC.wood, low: HC.post });
    const cy = yTop + trunkH;
    const leafA = se === 'autumn' ? 0x9a8a2a : HC.leaf;
    const leafB = se === 'autumn' ? 0xc8b040 : HC.leafL;
    addMass(CX - 14, cy, CZ - 12, CX + 14, cy + 12, CZ + 12, leafA, { top: leafB, low: HC.leafD, band: 2, cx: 3, cz: 3 });
    addMass(CX - 10, cy + 13, CZ - 9, CX + 10, cy + 20, CZ + 9, leafB, { top: tone(leafB, 1.12), low: leafA, band: 1, cx: 2, cz: 2 });
  };
  // 梯田上的麦垛（坐在 yTop 上，实心接地）
  const terraceStack = (xm: number, zm: number, yTop: number) => {
    const CX = M(xm), CZ = M(zm);
    addMass(CX - 10, yTop, CZ - 8, CX + 10, yTop + 8, CZ + 8, HC.straw, { top: HC.strawL, low: HC.strawD, band: 2 });
    addMass(CX - 7, yTop + 9, CZ - 6, CX + 7, yTop + 14, CZ + 6, HC.strawL, { top: tone(HC.strawL, 1.06), low: HC.straw, band: 1 });
  };

  // 东西外展范围（紧贴东西墙外沿衔接，避开断壕东西尽头北拐段）
  const farW = bx0 - RIDGE_TRENCH_EXT_M - 3.5; // ≈ -43.6 m
  const innerW = bx0 - 0.5;                    // 紧贴西墙外
  const innerE = bx1 + 0.5;                    // 紧贴东墙外
  const farE = bx1 + RIDGE_TRENCH_EXT_M + 3.5; // ≈ +44.6 m
  const bendClearW = bx0 - RIDGE_TRENCH_EXT_M + 3.8; // 西端北拐壕东沿
  const bendClearE = bx1 + RIDGE_TRENCH_EXT_M - 3.8; // 东端北拐壕西沿

  const row5Z = bz0 + 5 * 1.96; // 第 5 行北沿 ≈ -12.25 m
  const band3Z0 = bz0 - 6.2;    // 北墙外第一带北沿 ≈ -28.25 m
  const band4Z0 = bz0 - 12.6;   // 北墙外第二带北沿 ≈ -34.65 m

  // --- 带 0：壕以南（第 13–20 行墙外，y = 0，保持平，纯黄平顶麦田全改成有垄麦行 + 一块茬地） ---
  buildBand(ditchZ1 + 0.3, bz1 - 0.5, 0, 0, [
    { x0: farW + 2, x1: innerW - 0.2, kind: 'wheat', wheatH: 10 },
    { x0: innerE + 0.2, x1: innerE + 9.0, kind: 'stubble' },
    { x0: innerE + 9.4, x1: farE - 2, kind: 'wheat', wheatH: 10 },
  ], false);

  // --- 带 1：壕以北到第 5 行（抬 8 格 = 0.56 m；正切在东西墙外断壕北侧，北坎高于南岸，「断壕」一目了然！） ---
  buildBand(row5Z, ditchZ0 - 0.15, 8, 0, [
    { x0: bendClearW, x1: innerW - 0.15, kind: 'wheat', wheatH: 10 },
    // 东侧紧挨东墙外留一条上坡小路，再往东是麦垄与一小块茬地
    { x0: innerE + 0.2, x1: innerE + 3.4, kind: 'path' },
    { x0: innerE + 3.8, x1: innerE + 13.4, kind: 'wheat', wheatH: 10 },
    { x0: innerE + 13.8, x1: bendClearE, kind: 'stubble' },
  ], true);

  // --- 带 2：第 4 行到北墙（抬 16 格 = 1.12 m；避开东北烽燧台基外延与西北草棚北延） ---
  buildBand(bz0 + 0.2, row5Z - 0.1, 16, 8, [
    { x0: farW + 2, x1: innerW - 0.15, kind: 'wheat', wheatH: 10 },
    { x0: innerE + 2.0, x1: innerE + 4.8, kind: 'path' },
    { x0: innerE + 5.2, x1: farE - 2, kind: 'wheat', wheatH: 10 },
  ], true);

  // --- 带 3：北墙外第一带（约 6 m 深，抬 24 格 = 1.68 m，贯通全宽；小路从北出口北侧斜接上坡） ---
  const pathX0 = bx0 + 9.4 * 1.96; // 正对北出口第 10 列一带 ≈ +0.3 m
  const pathX1 = pathX0 + 3.2;
  buildBand(band3Z0, bz0 - 2.2, 24, 16, [
    { x0: farW + 2, x1: bx0 - 2.0, kind: 'stubble' },
    { x0: bx0 - 1.6, x1: pathX0 - 0.4, kind: 'wheat', wheatH: 10 },
    { x0: pathX0, x1: pathX1, kind: 'path' },
    { x0: pathX1 + 0.4, x1: farE - 2, kind: 'wheat', wheatH: 10 },
  ], true);

  // --- 带 4：北墙外第二带（约 6.4 m 深，抬 32 格 = 2.24 m，贯通全宽，再往北接远景不动） ---
  buildBand(band4Z0, band3Z0 - 0.1, 32, 24, [
    { x0: farW + 2, x1: pathX0 - 4.0, kind: 'wheat', wheatH: 10 },
    { x0: pathX0 - 3.6, x1: pathX0 - 0.4, kind: 'stubble' },
    { x0: pathX0, x1: pathX1, kind: 'path' },
    { x0: pathX1 + 0.4, x1: bx1 + 2.0, kind: 'wheat', wheatH: 10 },
    { x0: bx1 + 2.4, x1: farE - 2, kind: 'stubble' },
  ], true);

  // 梯田带面上点缀几棵实心接地的榆树和麦垛（严格坐在所在带子的 yTop 上，零悬空零半埋）
  terraceTree(innerW - 7.5, row5Z + 4.5, 8, 22);
  terraceStack(innerE + 15.5, row5Z + 4.2, 8);
  terraceTree(innerE + 11.0, bz0 + 4.5, 16, 24);
  terraceTree(bx0 - 6.0, band3Z0 + 3.0, 24, 24);
  terraceStack(bx0 - 9.5, band3Z0 + 3.2, 24);
  terraceTree(bx1 + 6.5, band4Z0 + 3.0, 32, 24);
  terraceTree(bx0 + 3.5, band4Z0 + 3.0, 32, 24);

  // 外围底托地面（衔接 Band 4 以北和东西极远侧，绝不露虚空，也铺出远坡田垄过渡，避免纯色大平板）
  const X0 = Math.min(M(AREA.x0 - 12), M(SX(-24)));
  const X1 = Math.max(M(AREA.x1 + 12), M(SX(24)));
  const Z0 = Math.min(M(AREA.z0 - 13), M(SZ(-26)));
  const Z1 = Math.max(M(AREA.z1 + 4), M(SZ(14.5)));
  const FX0 = M(SX(-72)), FX1 = M(SX(72)), FZ0 = M(SZ(-64)), FZ1 = Math.max(Z1 + 36, M(SZ(18)));
  // 带 4 以北的缓坡台托（高 32 格无缝延续至远景边缘 + 几条远坡田埂/麦色带破开纯色）
  addMass(FX0, -2, FZ0, FX1, 31, M(band4Z0) - 1, HC.earthD, { top: S[0], low: HC.soilD });
  for (let i = 0; i < 6; i++) {
    const rz1 = M(band4Z0) - 4 - i * 26;
    const rz0 = rz1 - 18;
    if (rz0 < FZ0) break;
    const col = (i & 1) === 0 ? palA.body : palB.body;
    const top = (i & 1) === 0 ? palA.ear : palB.ear;
    addMass(FX0, 32, rz0, FX1, 35, rz1, col, { top, low: HC.soilD });
    addMass(FX0, 32, rz1 + 1, FX1, 33, rz1 + 3, G[0], { top: G[1], low: HC.earthD });
  }
  // 东西远侧外延地裙
  addMass(FX0, -2, M(band4Z0), M(farW) + 1, 15, M(ditchZ0) - 1, HC.earthD, { top: G[1], low: HC.soilD });
  addMass(M(farE) - 1, -2, M(band4Z0), FX1, 15, M(ditchZ0) - 1, HC.earthD, { top: G[1], low: HC.soilD });
  addMass(FX0, -2, M(ditchZ0), X0 - 1, -2, FZ1, G[1], { top: G[1], low: tone(G[1], 0.78) });
  addMass(X1 + 1, -2, M(ditchZ0), FX1, -2, FZ1, G[1], { top: G[1], low: tone(G[1], 0.78) });
  addMass(X0, -2, Z1 + 1, X1, -2, FZ1, G[1], { top: G[1], low: tone(G[1], 0.78) });
  void Z0;
}
export function ridgeRamp(box: BoxFn, q: RampRect) {
  const X0 = M(q.x0), X1 = M(q.x1) - 1, Z0 = M(q.z0), Z1 = M(q.z1) - 1;
  const h0 = q.h0 ?? 0, h1 = q.h1 ?? 0.56;
  const Y0 = M(h0), Y1 = M(h1) - 1;
  const rise = Math.max(4, Y1 - Y0 + 1);
  const steps = rise <= 9 ? 2 : 4;
  box(X0, -1, Z0, X1, Math.max(-1, Y0 - 1), Z1, HC.earthD);
  const alongZ = q.dir === 'n' || q.dir === 's';
  const span = alongZ ? (Z1 - Z0 + 1) : (X1 - X0 + 1);
  for (let s = 0; s < steps; s++) {
    const topY = Y0 + Math.round(((s + 1) / steps) * rise) - 1;
    const u0 = Math.floor((s / steps) * span), u1 = Math.floor(((s + 1) / steps) * span) - 1;
    if (alongZ) {
      const a0 = q.dir === 's' ? Z0 + u0 : Z1 - u1;
      const a1 = q.dir === 's' ? Z0 + u1 : Z1 - u0;
      const logA = q.dir === 's' ? a0 : Math.max(a0, a1 - 1);
      const logB = q.dir === 's' ? Math.min(a1, a0 + 1) : a1;
      // 夯土阶体 + 黄土踏面
      box(X0, 0, a0, X1, Math.max(0, topY - 1), a1, HC.ram);
      box(X0, topY, a0, X1, topY, a1, HC.ramL);
      // 每级前沿立面：一整根深色圆木挡土（2 格厚，顶缘略亮显出圆木感）
      box(X0, 0, logA, X1, topY, logB, HC.post);
      box(X0, topY, logA, X1, topY, logB, HC.woodD);
      // 两侧端头各打一根齐平木桩固定挡土原木
      box(X0, 0, logA, X0 + 1, topY, logB, HC.wood);
      box(X1 - 1, 0, logA, X1, topY, logB, HC.wood);
    } else {
      const a0 = q.dir === 'e' ? X0 + u0 : X1 - u1;
      const a1 = q.dir === 'e' ? X0 + u1 : X1 - u0;
      const logA = q.dir === 'e' ? a0 : Math.max(a0, a1 - 1);
      const logB = q.dir === 'e' ? Math.min(a1, a0 + 1) : a1;
      box(a0, 0, Z0, a1, Math.max(0, topY - 1), Z1, HC.ram);
      box(a0, topY, Z0, a1, topY, Z1, HC.ramL);
      box(logA, 0, Z0, logB, topY, Z1, HC.post);
      box(logA, topY, Z0, logB, topY, Z1, HC.woodD);
      box(logA, 0, Z0, logB, topY, Z0 + 1, HC.wood);
      box(logA, 0, Z1 - 1, logB, topY, Z1, HC.wood);
    }
  }
}
