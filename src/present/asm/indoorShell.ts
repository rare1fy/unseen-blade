// 室内图通用壳（4C）：沿房间外框砌北/东/西三面厚墙（含石基、夯土层、贴墙木柱、石础、顶枋、墙头梁头截面、木门框），
// 南墙在普通层保留 2.38 m 剖口（深色平截面 + 柱截面 + 向里开着的双扇木门）、2.38..3.50 m 放剖开层 c.cut；
// 室内通高立柱（4×4 柱身 + 6×6 石础，3.50 m 以上进剖开层）；
// 两坡灰瓦屋顶全部建在剖开层按排分组 c.cutRow(i)（一榀抬梁屋架 + 檩条 + 椽子 + 望板 + 宽台阶瓦面 + 两端山墙 + 气窗木框）。
import { CELL } from '../bestiary/kit';
import { M } from '../scenes/props';
import type { Ctx } from '../scenes/stage';
import type { VoxWorld } from '../look/voxkit';
import { SOUTH_WALL_H, type ArenaPlan, type Gate } from './arena';
import type { IndoorPlan, IndoorVentPlan, ShapePlan } from './roomShape';
import { HV } from './hanmo/hj_village_kit';
import { PL } from './hanmo/hj_infill';

const MAP_CELL = 1.96;
const MAP_CELL_V = Math.round(MAP_CELL / CELL); // 28 voxels

/** 室内壳配色（沿用黄巾残村现成色板 HV / PL，只增深色剖口面） */
export interface IndoorShellPalette {
  stone: number;
  stoneD: number;
  stoneL: number;
  earth: number;
  earthS: number;
  cutCore: number;
  cutRim: number;
  wood: number;
  woodD: number;
  woodL: number;
  post: number;
  beamEnd: number;
  beamEndCore: number;
  tile: number;
  tileD: number;
  tileL: number;
  tileR: number;
  iron: number;
}

export const GRANARY_SHELL_PAL: IndoorShellPalette = {
  stone: PL.stone,
  stoneD: PL.stoneD,
  stoneL: PL.stoneL,
  earth: HV.earth,
  earthS: HV.earthS,
  cutCore: 0x4c3d2d,
  cutRim: 0x35291e,
  wood: HV.wood,
  woodD: HV.woodD,
  woodL: HV.woodL,
  post: HV.post,
  beamEnd: 0x241a13,
  beamEndCore: 0x5c422c,
  tile: PL.tile,
  tileD: PL.tileD,
  tileL: PL.tileL,
  tileR: PL.tileR,
  iron: HV.iron,
};

export interface IndoorShellLayout {
  ix0: number;
  ix1: number;
  iz0: number;
  iz1: number;
  wallT: number;
  hEaves: number;
  hSouth: number;
  hRidge: number;
  hDoor: number;
  zc: number;
  /** 屋顶各排 X 切片（体素坐标 [x0, x1] 与本排屋架 trussX） */
  rows: Array<{ index: number; x0: number; x1: number; trussX: number }>;
  /** 室内通高立柱世界坐标 [x, z]（粮窖四角） */
  pillars: Array<[number, number]>;
}

/** 根据地图的粮窖 / 坑四角计算室内通高立柱世界坐标 */
export function indoorPillarPositions(sp: ShapePlan): Array<[number, number]> {
  const gp = sp.pits.find(p => p.kind === 'grain');
  if (!gp) return [];
  return [
    [+gp.x0.toFixed(3), +gp.z0.toFixed(3)],
    [+gp.x1.toFixed(3), +gp.z0.toFixed(3)],
    [+gp.x0.toFixed(3), +gp.z1.toFixed(3)],
    [+gp.x1.toFixed(3), +gp.z1.toFixed(3)],
  ];
}

/** 规划屋顶按排分组（约 3 个地图格一排；自动避开气窗使任一气窗不跨排且不撞屋架） */
export function computeRoofRows(
  ix0: number,
  ix1: number,
  wallT: number,
  overGable: number,
  ind: IndoorPlan,
): Array<{ index: number; x0: number; x1: number; trussX: number }> {
  const spanCells = Math.max(1, Math.round((ix1 - ix0 + 1) / MAP_CELL_V));
  const nRows = Math.max(1, ind.roofRows ?? Math.max(3, Math.round(spanCells / 3)));
  const totalX0 = ix0 - wallT - overGable;
  const totalX1 = ix1 + wallT + overGable;
  const ventsV = ind.vents.map(v => ({ x0: M(v.x0) - 3, x1: M(v.x1) + 3 }));

  const avoidVent = (x: number, lo: number, hi: number): number => {
    let cur = Math.max(lo, Math.min(hi, Math.round(x)));
    for (let iter = 0; iter < 4; iter++) {
      const hit = ventsV.find(v => cur >= v.x0 && cur <= v.x1);
      if (!hit) break;
      const dl = Math.abs(cur - (hit.x0 - 2));
      const dr = Math.abs(cur - (hit.x1 + 2));
      const candL = hit.x0 - 2;
      const candR = hit.x1 + 2;
      if (dl <= dr && candL >= lo) cur = candL;
      else if (candR <= hi) cur = candR;
      else if (candL >= lo) cur = candL;
      else break;
    }
    return cur;
  };

  // Compute interior split seams between rows (avoiding vent openings)
  const seams: number[] = [totalX0];
  for (let i = 1; i < nRows; i++) {
    const raw = ix0 + Math.round(((ix1 - ix0 + 1) * i) / nRows);
    const prev = seams[i - 1] + 24;
    const maxS = ix1 - (nRows - i) * 24;
    seams.push(avoidVent(raw, prev, Math.max(prev, maxS)));
  }
  seams.push(totalX1 + 1);

  const rows: Array<{ index: number; x0: number; x1: number; trussX: number }> = [];
  for (let i = 0; i < nRows; i++) {
    const x0 = seams[i];
    const x1 = seams[i + 1] - 1;
    const inner0 = i === 0 ? ix0 + 12 : x0 + 8;
    const inner1 = i === nRows - 1 ? ix1 - 12 : x1 - 8;
    const mid = Math.round((inner0 + inner1) * 0.5);
    const trussX = avoidVent(mid, inner0, Math.max(inner0, inner1));
    rows.push({ index: i, x0, x1, trussX });
  }
  return rows;
}

/** 计算给定 z 的屋面外顶高（体素格，宽台阶每级 run=11、rise=3）与屋面底高 */
function makeRoofProfile(iz0: number, iz1: number, wallT: number, hEaves: number, hRidge: number) {
  const over = 10; // 0.70 m 出檐
  const zOuter0 = iz0 - wallT - over;
  const zOuter1 = iz1 + wallT + over;
  const zc = (iz0 + iz1) * 0.5;
  const half = (zOuter1 - zOuter0) * 0.5;
  const rise = 3;
  const totalRise = Math.max(rise, hRidge - hEaves);
  const tiers = Math.max(2, Math.round(totalRise / rise));
  const run = Math.max(6, Math.round(half / tiers));

  const distFromTip = (z: number) => Math.max(0, half - Math.abs(z - zc));
  const tierAt = (z: number) => Math.min(tiers, Math.floor(distFromTip(z) / run));
  /** 瓦面顶高度（格） */
  const tileTop = (z: number) => hEaves + tierAt(z) * rise;
  /** 屋面望板底高度（格，比瓦面低 3 格，保证从屋里看零漏光） */
  const boardBot = (z: number) => tileTop(z) - 3;
  return { zOuter0, zOuter1, zc, half, run, rise, tiers, distFromTip, tierAt, tileTop, boardBot };
}

/** 画一段夯土外墙（北/东/西墙：石基 4 格内凸 1 格 + 夯土横层 + 顶木枋 2 格 + 贴墙柱/石础 + 墙头梁头截面） */
function buildPerimeterWall(
  w: VoxWorld,
  axis: 'x' | 'z',
  /** 墙内侧面所在的体素坐标（房间内边缘外侧第一格） */
  innerLine: number,
  /** 墙厚向外延伸方向：北 -1、西 -1、东 +1 */
  outDir: -1 | 1,
  a0: number,
  a1: number,
  wallT: number,
  hEaves: number,
  hDoor: number,
  gaps: Array<{ c: number; half: number; open: boolean }>,
  postPositions: number[],
  pal: IndoorShellPalette,
) {
  const bIn = innerLine;
  const bOut = innerLine + outDir * (wallT - 1);
  const bMin = Math.min(bIn, bOut);
  const bMax = Math.max(bIn, bOut);
  const bProud = bIn - outDir; // 向屋里凸 1 格
  const bBeamEnd = bIn - outDir * 2; // 梁头截面凸出墙面 2 格

  const putBox = (u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, col: number | null) => {
    const ua = Math.min(u0, u1), ub = Math.max(u0, u1);
    const va = Math.min(v0, v1), vb = Math.max(v0, v1);
    if (axis === 'x') w.box(ua, y0, va, ub, y1, vb, col);
    else w.box(va, y0, ua, vb, y1, ub, col);
  };

  // 1) 基础墙体（整段先砌，再开洞）
  // 地基与石墙基（y = -1..3，高 4 格，内侧凸 1 格）
  putBox(a0, -1, bMin, a1, 3, bMax, pal.stoneD);
  putBox(a0, 2, bMin, a1, 3, bMax, pal.stone);
  putBox(a0, 0, bProud, a1, 2, bProud, pal.stone);
  putBox(a0, 3, bProud, a1, 3, bProud, pal.stoneL);

  // 夯土墙身（y = 4..hEaves - 2，每 6 格一道横夯层线，双阶色）
  putBox(a0, 4, bMin, a1, hEaves - 2, bMax, pal.earth);
  for (let y = 9; y <= hEaves - 3; y += 6) {
    putBox(a0, y, bMin, a1, y, bMax, pal.earthS);
  }

  // 顶上一道木枋（y = hEaves - 1..hEaves，2 格高，深色）
  putBox(a0, hEaves - 1, bMin, a1, hEaves, bMax, pal.woodD);
  putBox(a0, hEaves - 1, bProud, a1, hEaves, bProud, pal.woodD);

  // 2) 贴墙木柱（2 格宽、凸出墙面 1 格、石础 + 墙头 3×3 梁头深色截面凸出 2 格）
  const nearGap = (p: number) => gaps.some(g => Math.abs(p - g.c) <= g.half + 5);
  for (const p of postPositions) {
    if (p < a0 + wallT + 2 || p > a1 - wallT - 2 || nearGap(p)) continue;
    // 石础（4 格宽 × 凸出 2 格 × 高 3 格）
    putBox(p - 1, 0, bProud, p + 2, 2, bBeamEnd, pal.stoneD);
    putBox(p - 1, 2, bProud, p + 2, 2, bBeamEnd, pal.stoneL);
    // 贴墙木柱（2 格宽，嵌入墙面内层并凸出 1 格）
    putBox(p, 3, bIn, p + 1, hEaves, bProud, pal.post);
    // 墙头收口：梁头截面（3×3 格，凸出墙面 2 格，深色端面）
    putBox(p - 1, hEaves - 2, bProud, p + 1, hEaves, bBeamEnd, pal.beamEnd);
    putBox(p, hEaves - 1, bBeamEnd, p, hEaves - 1, bBeamEnd, pal.beamEndCore);
  }

  // 3) 出口门洞（木门框：两根立枋 + 一根横枋 + 门槛，门洞高 ≥ 2.4 m）
  for (const g of gaps) {
    const g0 = g.c - g.half;
    const g1 = g.c + g.half;
    // 掏空门洞（留 y = -1 地坪，挖空 y = 0..hDoor）
    putBox(g0, 0, Math.min(bMin, bBeamEnd), g1, hDoor, Math.max(bMax, bBeamEnd), null);
    // 石门槛底（y = -1）与木门槛（y = 0，墙中 2 格深）
    putBox(g0 - 3, -1, bMin - 1, g1 + 3, -1, bMax + 1, pal.stone);
    const bMid0 = Math.round((bMin + bMax) * 0.5);
    putBox(g0, 0, bMid0, g1, 0, bMid0 + 1, pal.woodD);
    // 两根立枋（宽 3 格，内外各凸 1 格）
    const fMin = bMin - 1, fMax = bMax + 1;
    putBox(g0 - 3, 0, fMin, g0 - 1, hDoor + 2, fMax, pal.post);
    putBox(g0 - 2, 0, fMin, g0 - 2, hDoor + 2, fMax, pal.woodD);
    putBox(g1 + 1, 0, fMin, g1 + 3, hDoor + 2, fMax, pal.post);
    putBox(g1 + 2, 0, fMin, g1 + 2, hDoor + 2, fMax, pal.woodD);
    // 横枋（门楣，高 3 格，左右各出头 3 格）
    putBox(g0 - 5, hDoor + 1, fMin, g1 + 5, hDoor + 3, fMax, pal.woodD);
    putBox(g0 - 4, hDoor + 2, bProud, g1 + 4, hDoor + 2, bProud, pal.wood);
    // 门洞上方补齐夯土墙与顶枋
    if (hDoor + 4 <= hEaves - 2) {
      putBox(g0, hDoor + 4, bMin, g1, hEaves - 2, bMax, pal.earth);
      for (let y = 9; y <= hEaves - 3; y += 6) {
        if (y >= hDoor + 4) putBox(g0, y, bMin, g1, y, bMax, pal.earthS);
      }
    }
    putBox(g0 - 3, hEaves - 1, bMin, g1 + 3, hEaves, bMax, pal.woodD);
    putBox(g0 - 3, hEaves - 1, bProud, g1 + 3, hEaves, bProud, pal.woodD);
  }
}

/** 画南墙：0..hSouth（2.38 m）在普通层带干净深色剖口 + 向里开着的双扇木门；hSouth+1..hEaves 在 c.cut */
function buildSouthCutawayWall(
  w: VoxWorld,
  cut: VoxWorld,
  ix0: number,
  ix1: number,
  iz1: number,
  wallT: number,
  hSouth: number,
  hEaves: number,
  hDoor: number,
  entX: number,
  postPositions: number[],
  pal: IndoorShellPalette,
) {
  const a0 = ix0 - wallT;
  const a1 = ix1 + wallT;
  const bIn = iz1 + 1;
  const bOut = iz1 + wallT;
  const bProud = iz1; // 向屋里凸 1 格
  const entC = M(entX);
  const entHalf = 19; // 2.66 m 门洞宽
  const g0 = entC - entHalf;
  const g1 = entC + entHalf;

  // --- 1) 普通层南墙（y = 0..hSouth = 2.38 m）---
  w.box(a0, -1, bIn, a1, 3, bOut, pal.stoneD);
  w.box(a0, 2, bIn, a1, 3, bOut, pal.stone);
  w.box(a0, 0, bProud, a1, 2, bProud, pal.stone);
  w.box(a0, 3, bProud, a1, 3, bProud, pal.stoneL);
  // 夯土墙身（y = 4..hSouth - 1）
  w.box(a0, 4, bIn, a1, hSouth - 1, bOut, pal.earth);
  for (let y = 9; y <= hSouth - 1; y += 6) {
    w.box(a0, y, bIn, a1, y, bOut, pal.earthS);
  }
  // 剖口顶面（y = hSouth，一条平的、连续的深色截面，显出 6 格墙厚）
  w.box(a0, hSouth, bIn, a1, hSouth, bOut, pal.cutCore);
  w.box(a0, hSouth, bIn, a1, hSouth, bIn, pal.cutRim);
  w.box(a0, hSouth, bOut, a1, hSouth, bOut, pal.cutRim);

  // 贴墙木柱（剖口处露出木色方截面）
  for (const p of postPositions) {
    if (p < a0 + wallT + 2 || p > a1 - wallT - 2 || Math.abs(p - entC) <= entHalf + 5) continue;
    w.box(p - 1, 0, bProud - 1, p + 2, 2, bProud, pal.stoneD);
    w.box(p - 1, 2, bProud - 1, p + 2, 2, bProud, pal.stoneL);
    w.box(p, 3, bProud, p + 1, hSouth - 1, bIn + 1, pal.post);
    // 柱子在剖口处的木色方截面
    w.box(p, hSouth, bProud, p + 1, hSouth, bIn + 1, pal.woodL);
  }

  // 南门洞（普通层下半截，剖到 hSouth）
  w.box(g0, 0, bProud - 1, g1, hSouth, bOut + 1, null);
  // 石地坪 + 木门槛
  w.box(g0 - 3, -1, bIn - 1, g1 + 3, -1, bOut + 1, pal.stone);
  const bMid = Math.round((bIn + bOut) * 0.5);
  w.box(g0, 0, bMid, g1, 0, bMid + 1, pal.woodD);
  // 两根立枋（剖到 hSouth，顶面木色方截面）
  w.box(g0 - 3, 0, bIn - 1, g0 - 1, hSouth - 1, bOut + 1, pal.post);
  w.box(g0 - 3, hSouth, bIn - 1, g0 - 1, hSouth, bOut + 1, pal.woodL);
  w.box(g1 + 1, 0, bIn - 1, g1 + 3, hSouth - 1, bOut + 1, pal.post);
  w.box(g1 + 1, hSouth, bIn - 1, g1 + 3, hSouth, bOut + 1, pal.woodL);

  // 两扇向里（-z）开着的木门（紧贴门洞左右立枋内缘，不挡通路）
  const leafLen = 17;
  const leafTop = hSouth - 1;
  for (const [lx0, lx1] of [[g0, g0 + 1], [g1 - 1, g1]] as const) {
    w.box(lx0, 1, bIn - leafLen, lx1, leafTop, bIn - 1, pal.wood);
    // 门框边条与三道横木带
    w.box(lx0, 1, bIn - leafLen, lx1, leafTop, bIn - leafLen, pal.woodD);
    w.box(lx0, 1, bIn - 1, lx1, leafTop, bIn - 1, pal.woodD);
    for (const by of [5, 16, 27]) {
      w.box(lx0, by, bIn - leafLen, lx1, by + 1, bIn - 1, pal.post);
    }
    // 铁合页
    for (const hy of [6, 26]) {
      w.box(lx0, hy, bIn - 3, lx1, hy + 1, bIn - 1, pal.iron);
    }
  }

  // --- 2) 剖开层南墙上半截（y = hSouth + 1 .. hEaves，放 c.cut 不分排）---
  cut.box(a0, hSouth + 1, bIn, a1, hEaves - 2, bOut, pal.earth);
  for (let y = 39; y <= hEaves - 3; y += 6) {
    cut.box(a0, y, bIn, a1, y, bOut, pal.earthS);
  }
  cut.box(a0, hEaves - 1, bIn, a1, hEaves, bOut, pal.woodD);
  cut.box(a0, hEaves - 1, bProud, a1, hEaves, bProud, pal.woodD);

  // 上半截贴墙柱与梁头
  for (const p of postPositions) {
    if (p < a0 + wallT + 2 || p > a1 - wallT - 2 || Math.abs(p - entC) <= entHalf + 5) continue;
    cut.box(p, hSouth + 1, bProud, p + 1, hEaves, bIn + 1, pal.post);
  }
  // 南门洞上方门楣（若 hDoor >= hSouth）
  if (hDoor > hSouth) {
    cut.box(g0, hSouth + 1, bIn, g1, hDoor, bOut, null);
    cut.box(g0 - 3, hSouth + 1, bIn - 1, g0 - 1, hDoor + 2, bOut + 1, pal.post);
    cut.box(g1 + 1, hSouth + 1, bIn - 1, g1 + 3, hDoor + 2, bOut + 1, pal.post);
  }
  cut.box(g0 - 5, hDoor + 1, bIn - 1, g1 + 5, hDoor + 3, bOut + 1, pal.woodD);
  cut.box(g0 - 4, hDoor + 2, bProud, g1 + 4, hDoor + 2, bProud, pal.wood);
}

/** 建屋顶单排（放入 c.cutRow(row.index)）：屋架 + 檩条 + 椽子 + 望板 + 宽台阶瓦面 + 两端山墙 + 气窗木框 */
function buildRoofRow(
  rw: VoxWorld,
  row: { index: number; x0: number; x1: number; trussX: number },
  rowCount: number,
  ix0: number,
  ix1: number,
  iz0: number,
  iz1: number,
  wallT: number,
  hEaves: number,
  hRidge: number,
  vents: IndoorVentPlan[],
  pillars: Array<[number, number]>,
  pal: IndoorShellPalette,
) {
  const prof = makeRoofProfile(iz0, iz1, wallT, hEaves, hRidge);
  const ventsV = vents.map(v => ({
    x0: M(v.x0),
    x1: M(v.x1),
    z0: M(v.z0),
    z1: M(v.z1),
  }));
  const inVent = (x: number, z: number) =>
    ventsV.some(v => x >= v.x0 && x <= v.x1 && z >= v.z0 && z <= v.z1);
  const inVentRim = (x: number, z: number) =>
    ventsV.some(
      v =>
        x >= v.x0 - 1 &&
        x <= v.x1 + 1 &&
        z >= v.z0 - 1 &&
        z <= v.z1 + 1 &&
        !(x >= v.x0 && x <= v.x1 && z >= v.z0 && z <= v.z1),
    );
  const nearVent = (x: number, z: number) =>
    ventsV.some(v => x >= v.x0 - 2 && x <= v.x1 + 2 && z >= v.z0 - 4 && z <= v.z1 + 4);

  // 1) 瓦面、望板、椽子、檩条
  for (let z = prof.zOuter0; z <= prof.zOuter1; z++) {
    const d = prof.distFromTip(z);
    const k = prof.tierAt(z);
    const topY = prof.tileTop(z);
    const botY = prof.boardBot(z);
    const localStep = d - k * prof.run;
    const isStepEdge = localStep < 1.0 && k > 0;
    const isOuterLip = localStep < 2.0;
    const isPurlinZ = z >= iz0 - 2 && z <= iz1 + 2 && Math.abs(localStep - Math.floor(prof.run * 0.5)) < 1.2 && k % 2 === 1;

    for (let x = row.x0; x <= row.x1; x++) {
      if (inVent(x, z)) continue;

      if (inVentRim(x, z)) {
        // 气窗四边紧贴木框（齐平屋面厚，不往下垂挡低机位视线）
        rw.box(x, botY, z, x, topY, z, pal.woodL);
        rw.set(x, topY + 1, z, pal.woodD);
        continue;
      }

      // 屋面望板（深色木板底，杜绝任何漏光）
      rw.box(x, botY, z, x, topY - 2, z, pal.woodD);

      // 宽台阶瓦面（每级 3 格高：深色立面 + 亮一阶瓦唇 + 瓦垄沟）
      if (isStepEdge) {
        rw.box(x, topY - prof.rise, z, x, topY - 1, z, pal.tileD);
        rw.set(x, topY, z, pal.tileL);
      } else {
        const rib = ((x - (ix0 - wallT)) % 4 + 4) % 4 === 0;
        const bodyCol = isOuterLip ? pal.tileL : rib ? pal.tileD : pal.tile;
        rw.box(x, topY - 1, z, x, topY, z, bodyCol);
      }

      // 椽子（沿南北每 10 格一根，2 格宽、2 格深；气窗紧邻区停断避免挡住透光口）
      const raf = ((x - (ix0 - wallT)) % 10 + 10) % 10;
      if (raf < 2 && z >= prof.zOuter0 + 2 && z <= prof.zOuter1 - 2 && !nearVent(x, z)) {
        rw.box(x, botY - 2, z, x, botY - 1, z, pal.wood);
      }

      // 檩条（沿东西贯通整排，每隔两级一道，3 格高；气窗紧邻区停断）
      if (isPurlinZ && !nearVent(x, z)) {
        rw.box(x, botY - 4, z, x, botY - 2, z, pal.post);
      }
    }
  }

  // 2) 屋脊（东西向整脊）
  const zcI = Math.round(prof.zc);
  const ridgeTop = prof.tileTop(zcI);
  rw.box(row.x0, ridgeTop + 1, zcI - 2, row.x1, ridgeTop + 3, zcI + 2, pal.tileR);
  rw.box(row.x0, ridgeTop + 3, zcI - 1, row.x1, ridgeTop + 3, zcI + 1, pal.tileD);
  // 脊檩（屋脊正下方大梁）
  rw.box(row.x0, prof.boardBot(zcI) - 4, zcI - 2, row.x1, prof.boardBot(zcI) - 1, zcI + 2, pal.post);
  // 两端脊吻（最西/最东排）
  if (row.index === 0) rw.box(row.x0, ridgeTop + 1, zcI - 2, row.x0 + 3, ridgeTop + 6, zcI + 2, pal.tileR);
  if (row.index === rowCount - 1) rw.box(row.x1 - 3, ridgeTop + 1, zcI - 2, row.x1, ridgeTop + 6, zcI + 2, pal.tileR);

  // 3) 本排屋架（一榀汉式抬梁屋架：下弦大梁 + 中柱 + 两侧瓜柱 + 上梁 + 宽台阶斜撑）
  const tx = row.trussX;
  if (tx >= row.x0 + 1 && tx <= row.x1 - 1) {
    // 下弦大梁（贯通南北墙，y = hEaves + 1 .. hEaves + 4）
    rw.box(tx - 1, hEaves + 1, iz0 - wallT + 1, tx + 1, hEaves + 4, iz1 + wallT - 1, pal.woodD);
    rw.box(tx - 1, hEaves + 1, iz0, tx + 1, hEaves + 1, iz1, pal.wood);
    // 中柱（立于大梁正中至脊檩）
    const kingTop = prof.boardBot(zcI) - 4;
    rw.box(tx - 1, hEaves + 5, zcI - 1, tx + 1, kingTop, zcI + 1, pal.post);
    // 两侧瓜柱（南北对称，距脊半跨处）与上梁（横跨两根瓜柱）
    const qOff = Math.round((iz1 - iz0) * 0.25);
    const zqN = zcI - qOff;
    const zqS = zcI + qOff;
    const qTop = Math.min(prof.boardBot(zqN), prof.boardBot(zqS)) - 2;
    for (const zq of [zqN, zqS]) {
      rw.box(tx - 1, hEaves + 5, zq - 1, tx + 1, qTop, zq + 1, pal.post);
    }
    const collarY = Math.min(qTop - 2, hEaves + Math.round((kingTop - hEaves) * 0.48));
    rw.box(tx - 1, collarY, zqN - 2, tx + 1, collarY + 3, zqS + 2, pal.woodD);
    rw.box(tx - 1, collarY, zqN, tx + 1, collarY, zqS, pal.wood);
    // 两根宽块斜撑（用三段宽横平竖直牛腿撑起，绝不做 1 格锯齿斜阶）
    for (const s of [-1, 1] as const) {
      for (let st = 0; st < 3; st++) {
        const yA = hEaves + 5 + st * 6;
        const yB = Math.min(collarY - 1, yA + 5);
        const zA = zcI + s * (2 + st * 14);
        const zB = zcI + s * (15 + st * 14);
        if (yA <= yB) rw.box(tx - 1, yA, Math.min(zA, zB), tx + 1, yB, Math.max(zA, zB), pal.wood);
      }
    }
    // 上方再立一对短撑柱接向檩条（从上梁到屋面底）
    const midOff = Math.round(qOff * 0.5);
    for (const zq of [zcI - midOff, zcI + midOff]) {
      const topU = prof.boardBot(zq) - 1;
      if (topU > collarY + 3) rw.box(tx - 1, collarY + 4, zq - 1, tx + 1, topU, zq + 1, pal.post);
    }
  }

  // 4) 东西山墙（3.5 m 以上三角部分，分别归入第 0 排与最后一排）
  const buildGable = (gx0: number, gx1: number) => {
    for (let z = iz0 - wallT; z <= iz1 + wallT; z++) {
      const topU = prof.boardBot(z) + 1;
      if (topU <= hEaves) continue;
      for (let y = hEaves + 1; y <= topU; y++) {
        const isSeam = (y - 3) % 6 === 0;
        const isStud = Math.abs(z - zcI) <= 1 || Math.abs(Math.abs(z - zcI) - 70) <= 1 || Math.abs(Math.abs(z - zcI) - 140) <= 1;
        const col = isStud ? pal.post : isSeam ? pal.earthS : pal.earth;
        rw.box(gx0, y, z, gx1, y, z, col);
      }
    }
  };
  if (row.index === 0) buildGable(ix0 - wallT, ix0 - 1);
  if (row.index === rowCount - 1) buildGable(ix1 + 1, ix1 + wallT);

  // 5) 落在这一排范围内的室内通高柱上半截（3.5 m 以上直顶屋面檩条）
  for (const [pxW, pzW] of pillars) {
    const px = M(pxW), pz = M(pzW);
    if (px < row.x0 || px > row.x1) continue;
    const topU = prof.boardBot(pz);
    if (topU > hEaves) {
      rw.box(px - 2, hEaves + 1, pz - 2, px + 1, topU, pz + 1, pal.post);
      // 柱头横枋（沿东西向连接至本排屋架或檩条）
      const link0 = Math.min(px - 2, row.trussX);
      const link1 = Math.max(px + 1, row.trussX);
      rw.box(link0, hEaves + 1, pz - 2, link1, hEaves + 4, pz + 1, pal.woodD);
    }
  }
}

/**
 * 建完整室内壳：三面厚墙 + 南墙剖口（与剖开层上半截）+ 室内通高立柱 + 按排分组屋顶。
 * 供 shapeBuild.ts 在 sp.fixed.indoor 存在时调用。
 */
export function buildIndoorShell(
  c: Ctx,
  sp: ShapePlan,
  plan: ArenaPlan,
  pal: IndoorShellPalette = GRANARY_SHELL_PAL,
): IndoorShellLayout {
  const ind = sp.fixed!.indoor!;
  const wallT = 6; // 6 体素格 = 0.42 m
  const hEaves = M(ind.eaves) - 1; // 49 -> 3.50 m
  const hSouth = M(SOUTH_WALL_H) - 1; // 33 -> 2.38 m
  const hRidge = M(ind.ridge); // 107 -> 7.49 m
  const hDoor = M(2.45); // 35 -> 2.45 m >= 2.4 m

  const ix0 = M(sp.box.x0);
  const ix1 = M(sp.box.x1) - 1;
  const iz0 = M(sp.box.z0);
  const iz1 = M(sp.box.z1) - 1;

  c.cutEaves(ind.eaves);

  const overGable = 6;
  const rows = computeRoofRows(ix0, ix1, wallT, overGable, ind);
  const pillars = indoorPillarPositions(sp);

  // 贴墙木柱位置：每隔 3 个地图格一根（对齐屋架 X 与南北柱距 Z）
  const xPosts = rows.map(r => r.trussX);
  const zPosts: number[] = [];
  for (let z = iz0 + Math.round(MAP_CELL_V * 1.5); z <= iz1 - 16; z += MAP_CELL_V * 3) {
    zPosts.push(z);
  }

  // 把 plan.gates 按北/西/东墙归类
  const toGap = (g: Gate) => ({
    c: M(g.along === 'x' ? g.x : g.z),
    half: Math.round(M(g.w) * 0.5),
    open: g.open,
  });
  const northGaps = plan.gates.filter(g => g.along === 'x' && g.out[1] < 0).map(toGap);
  const westGaps = plan.gates.filter(g => g.along === 'z' && g.out[0] < 0).map(toGap);
  const eastGaps = plan.gates.filter(g => g.along === 'z' && g.out[0] > 0).map(toGap);

  // 1) 北、西、东三面厚墙（普通层；北墙包住西北/东北角，西/东墙夹在南北墙之间避免角部体素重叠）
  buildPerimeterWall(c.w, 'x', iz0 - 1, -1, ix0 - wallT, ix1 + wallT, wallT, hEaves, hDoor, northGaps, xPosts, pal);
  buildPerimeterWall(c.w, 'z', ix0 - 1, -1, iz0, iz1, wallT, hEaves, hDoor, westGaps, zPosts, pal);
  buildPerimeterWall(c.w, 'z', ix1 + 1, 1, iz0, iz1, wallT, hEaves, hDoor, eastGaps, zPosts, pal);

  // 2) 南墙（普通层 2.38 m 剖口 + 向里开着的双扇木门；2.38..3.50 m 放 c.cut 不分排）
  buildSouthCutawayWall(c.w, c.cut, ix0, ix1, iz1, wallT, hSouth, hEaves, hDoor, sp.enter[0], xPosts, pal);

  // 3) 室内通高立柱（普通层 0..3.50 m，4×4 柱身 + 6×6 高 3 格石础）
  for (const [pxW, pzW] of pillars) {
    const px = M(pxW), pz = M(pzW);
    // 6×6 石础（高 3 格：y = 0..2）
    c.w.box(px - 3, 0, pz - 3, px + 2, 1, pz + 2, pal.stoneD);
    c.w.box(px - 3, 2, pz - 3, px + 2, 2, pz + 2, pal.stoneL);
    // 4×4 通高木柱（y = 3..hEaves）
    c.w.box(px - 2, 3, pz - 2, px + 1, hEaves, pz + 1, pal.post);
    c.w.box(px - 1, 3, pz - 2, px, hEaves, pz + 1, pal.woodD);
    c.w.box(px - 2, 3, pz - 1, px + 1, hEaves, pz, pal.woodD);
    // 墙顶柱头截面
    c.w.box(px - 2, hEaves, pz - 2, px + 1, hEaves, pz + 1, pal.beamEnd);
  }

  // 4) 屋顶（全部建在剖开层按排 c.cutRow(i)）
  for (const row of rows) {
    const rw = c.cutRow(row.index);
    buildRoofRow(rw, row, rows.length, ix0, ix1, iz0, iz1, wallT, hEaves, hRidge, ind.vents, pillars, pal);
  }

  return {
    ix0,
    ix1,
    iz0,
    iz1,
    wallT,
    hEaves,
    hSouth,
    hRidge,
    hDoor,
    zc: (iz0 + iz1) * 0.5,
    rows,
    pillars,
  };
}
