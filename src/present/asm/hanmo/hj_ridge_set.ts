// 麦坡断壕（hj_ridge）专属布景模块（2A–2F）
// 铁律：纯体素大块、横平竖直、只用黄巾现成色板（HC / HV / PL / PAL），不改碰撞和可走格，不动其它任何图。
import type { Ctx } from '../../scenes/stage';
import { M, PLAY } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import { wallHOf, type ArenaPlan } from '../arena';
import type { PlatformRect, RampRect, ShapePlan } from '../roomShape';
import type { Rect } from '../types';
import { HC } from './hj_field_kit';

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

/** 2A：壕底两排错开的削尖木桩（2×2 粗、10–14 格高 + 1×1 浅色退台尖，桩顶不高于 y = -4） */
function placeTrenchStakes(
  box: BoxFn,
  X0: number,
  X1: number,
  Z0: number,
  Z1: number,
  skip: Array<{ x0: number; x1: number; z0: number; z1: number }>,
) {
  const rowA = Z0 + 22;
  const rowB = Z1 - 24;
  const blocked = (x: number, z: number) =>
    skip.some(r => x + 1 >= r.x0 && x <= r.x1 && z + 1 >= r.z0 && z <= r.z1);
  // 固定节奏：每 14 格一根（每地图格 28 格约 4 根，两排错开 7 格），高度按周期 10..13 格错落
  const heights = [11, 13, 10, 12];
  let idx = 0;
  for (let x = X0 + 6; x <= X1 - 6; x += 14, idx++) {
    for (const [rowZ, off, phase] of [[rowA, 0, 0], [rowB, 7, 2]] as const) {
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
}

// 预留 2C 导出（在 2C 正式实现，此处占位暂未挂接）
export function ridgePlatformPlaceholder(_box: BoxFn, _q: PlatformRect, _sp: ShapePlan) { void PLAY; }
export function ridgeRampPlaceholder(_box: BoxFn, _q: RampRect) {}
