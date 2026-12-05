// 麦坡断壕（hj_ridge）专属布景模块（2A–2F）
// 铁律：纯体素大块、横平竖直、只用黄巾现成色板（HC / HV / PL / PAL），不改碰撞和可走格，不动其它任何图。
import type { Ctx } from '../../scenes/stage';
import { M, PLAY } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import { wallHOf, type ArenaPlan } from '../arena';
import type { PlatformRect, RampRect, ShapePlan } from '../roomShape';
import type { Rect } from '../types';
import { HC, smoke } from './hj_field_kit';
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

/** 2C：原木挡土的土阶——每级立面是一根深色原木，踏面是压实土 */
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
