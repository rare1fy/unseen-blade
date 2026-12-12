// 水车麦渠（hj_mill）专属布景模块（3B 渠埂与涵桥 + 3E 水碓坊、大水车墩轴、水碓渠西延与石水口、
// 闸楼与联动横轴、南墙出水木栅与墙外南延、东半场贴墙营地件、墙外平地麦田与平行小水沟）。
// 铁律：横平竖直的大块体素、只用黄巾现成色板（HC / HV / PL / GRASS / STUBBLE / CROP）、不动光雾与其它任何图。
import type { Ctx } from '../../scenes/stage';
import { M, PLAY, AREA, SX, SZ } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import { voxX, voxY, voxZ } from '../../look/worldGrid';
import { plot, tone, type Mass } from '../../scenes/flora';
import { wallHOf, WALL, type ArenaPlan } from '../arena';
import type { ShapePlan } from '../roomShape';
import type { Locale, Rect, SeasonId } from '../types';
import { HC, GRASS, STUBBLE, cropOf, wheatBed, smoke } from './hj_field_kit';
import { HV } from './hj_village_kit';
import { PL, hallTileRoof } from './hj_infill';

export type MillBoxFn = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number | null, glow?: number) => void;

const MAP_CELL = 1.96;
/** 水碓渠穿过西墙向外延伸的距离（米），确保任何游戏镜头看不到断头 */
export const MILL_WEST_EXT_M = 14.5;
/** 干渠穿过南墙向外延伸的距离（米） */
export const MILL_SOUTH_EXT_M = 6.2;

/** 供 hj_field 麦田与草片避让的矩形（西延水碓渠+北拐、南延出水渠、水碓坊北延） */
export function millSkipRects(sp: ShapePlan): Rect[] {
  const bx0 = sp.box.x0, bz0 = sp.box.z0, bz1 = sp.box.z1;
  const canals = sp.fixed?.canals ?? [];
  const southC = canals[canals.length - 1];
  const out: Rect[] = [
    // 水碓渠西延（rows 2..3）及远端北拐段
    { x0: bx0 - MILL_WEST_EXT_M - 3.5, x1: bx0 + 0.4, z0: bz0 + 2 * MAP_CELL - 0.6, z1: bz0 + 4 * MAP_CELL + 0.6 },
    { x0: bx0 - MILL_WEST_EXT_M - 3.5, x1: bx0 - MILL_WEST_EXT_M + 3.0, z0: bz0 - 7.5, z1: bz0 + 4 * MAP_CELL + 0.6 },
    // 水碓坊向北和向西伸出的屋体
    { x0: bx0 - 3.2, x1: bx0 + 12 * MAP_CELL + 0.8, z0: bz0 - 2.6, z1: bz0 + 0.5 },
  ];
  if (southC) {
    out.push({
      x0: southC.x0 - 0.8,
      x1: southC.x1 + 0.8,
      z0: bz1 - 0.2,
      z1: bz1 + MILL_SOUTH_EXT_M + 1.0,
    });
  }
  return out;
}

/** 供 assemble.ts 远景第一层避让的边界（防止远景麦垄/树插进西延水碓渠与外围麦渠） */
export function millHorizonInner(sp: ShapePlan): Rect {
  return {
    x0: sp.box.x0 - MILL_WEST_EXT_M - 6.0,
    x1: sp.box.x1 + 17.0,
    z0: sp.box.z0 - 15.0,
    z1: sp.box.z1 + MILL_SOUTH_EXT_M + 4.0,
  };
}

/** 3E(1)：场内水碓渠石砌深槽（直上直下青石条石渠帮 + 不可见深黑渠底；水面由 hj_mill_rig.ts 真水网格负责） */
export function millHeadracePit(c: Ctx, box: MillBoxFn, p: Rect, sp: ShapePlan) {
  const X0 = M(p.x0), X1 = M(p.x1) - 1, Z0 = M(p.z0), Z1 = M(p.z1) - 1;
  box(X0, -15, Z0, X1, -1, Z1, null);
  box(X0, -16, Z0, X1, -16, Z1, 0x090d12);
  // 直上直下的青石条石南北渠岸与东头挡水壁（西边敞开接穿墙石水口）
  const wallStone = 0x525962, wallWet = 0x323a42, wallSub = 0x161c22, coping = 0x6c737c, copingL = 0x7e8690, mortar = 0x2c323a;
  for (const [za, zb, faceZ] of [[Z0, Z0 + 2, Z0 + 2], [Z1 - 2, Z1, Z1 - 2]] as const) {
    box(X0, -15, za, X1, -8, zb, wallSub);
    box(X0, -7, za, X1, -5, zb, wallWet);
    box(X0, -4, za, X1, -2, zb, wallStone);
    box(X0, -1, za, X1, -1, zb, coping);
    box(X0, -1, faceZ, X1, -1, faceZ, copingL);
    box(X0, -5, faceZ, X1, -5, faceZ, mortar);
    for (let x = Math.ceil(X0 / 14) * 14; x <= X1; x += 14) {
      box(x, -1, za, x, -1, zb, mortar);
      box(x, -4, faceZ, x, -2, faceZ, mortar);
    }
  }
  box(X1 - 2, -15, Z0, X1, -8, Z1, wallSub);
  box(X1 - 2, -7, Z0, X1, -5, Z1, wallWet);
  box(X1 - 2, -4, Z0, X1, -2, Z1, wallStone);
  box(X1 - 2, -1, Z0, X1, -1, Z1, coping);

  // 闸口位置（第 10–11 列南缘）：压平为深色石门槛，让水流从闸板下顺畅衔接干渠
  const northCanal = sp.fixed?.canals?.[0];
  if (northCanal) {
    const cx0 = M(northCanal.x0), cx1 = M(northCanal.x1) - 1;
    box(cx0, -15, Z1 - 2, cx1, -6, Z1, wallWet);
    box(cx0, -5, Z1 - 2, cx1, -1, Z1, HC.bedL);
  }
  void c;
}

/** 3E(3)：水碓坊（西北 12×2 实心块：长屋檐高 40 格 = 2.80 m，朝南敞着两间露石臼与碓杆，屋顶用 hallTileRoof） */
export function millHouseInfill(
  c: Ctx,
  q: Rect,
  wc: number,
  dc: number,
  clearWalls: () => void,
) {
  clearWalls();
  const X0 = M(q.x0), Z0 = M(q.z0);
  const B: MillBoxFn = (x0, y0, z0, x1, y1, z1, col, glow) => {
    c.w.box(
      X0 + Math.min(x0, x1),
      Math.min(y0, y1),
      Z0 + Math.min(z0, z1),
      X0 + Math.max(x0, x1),
      Math.max(y0, y1),
      Z0 + Math.max(z0, z1),
      col,
      glow,
    );
  };

  // 长屋跨度：向西微延出镜（-32 格），向北延出 24 格给出真实进深；东端齐第 11 列东缘（wc - 2）
  const x0 = -32;
  const x1 = wc - 2;
  const z0 = -24;
  const z1 = dc - 2;
  const H = 40; // 40 格 = 2.80 m，落在 2.6–3.0 m 规范区间内

  // 铺地基土与石台基（y = 0..4）
  B(x0 - 4, -1, z0 - 4, x1 + 2, -1, z1 + 1, HC.earthD);
  B(x0, 0, z0, x1, 4, z1, PL.stoneD);
  B(x0, 4, z0, x1, 4, z1, PL.stone);

  // 两间朝南敞开的碓房开间（对应第 5.8–9.8 列，局部 x = 158..274，正对两根动态碓杆 col 6.5 & 8.6！）
  const bayX0 = 158;
  const bayX1 = 274;
  const bayMid = Math.floor((bayX0 + bayX1) * 0.5); // 216

  // 1) 西段磨坊主体（x0..bayX0，在水车正后方，实墙 + 轴洞 + 高窗）
  B(x0, 5, z0, bayX0, H, z1, PL.wall);
  B(x0, 5, z0, bayX0, 7, z1, PL.stone);
  // 水平木枋与立柱节奏
  B(x0, 22, z0, bayX0, 24, z1, HV.woodD);
  B(x0, H - 2, z0, bayX0, H, z1, HV.woodD);
  for (let x = x0 + 6; x <= bayX0; x += 28) {
    B(x, 5, z1 - 2, x + 2, H, z1, HV.post);
  }
  // 水车主轴穿墙口（第 4–5 列交界：局部 x = 5 * 28 = 140，y = 26）
  const axleX = 5 * 28;
  B(axleX - 5, 21, z1 - 4, axleX + 5, 31, z1, PL.stoneD);
  B(axleX - 3, 23, z1 - 4, axleX + 3, 29, z1, HC.dark);
  // 磨坊高条窗（大水车西侧，x = 46..74）
  B(46, 26, z1 - 3, 74, 34, z1, HC.dark);
  B(45, 25, z1 - 1, 75, 25, z1 + 1, HV.woodD);
  B(45, 35, z1 - 1, 75, 35, z1 + 1, HV.woodD);
  for (let wx = 52; wx <= 68; wx += 8) B(wx, 26, z1, wx + 1, 34, z1, HV.wood);

  // 2) 中东段：两间朝南敞开的水碓间（bayX0..bayX1）——内部掏空成暗室，露出两座石臼与两根摆动的碓杆！
  // 后墙（北）、东隔墙（bayX1..x1）、西隔墙（已由西段闭口）
  B(bayX0, 5, z0, bayX1, H, z0 + 6, PL.wall);
  B(bayX0, 5, z0 + 7, bayX1, H - 3, z1 - 6, HC.dark); // 深色室内背景腔，衬出木碓杆剪影
  B(bayX0 + 3, 5, z0 + 7, bayX1 - 3, H - 3, z1, null); // 朝南敞开（保留后墙前 6 格暗腔，敞口进深大！）
  B(bayX0 + 3, 5, z0 + 7, bayX1 - 3, H - 3, z0 + 12, HC.dark); // 暗色背板墙
  // 室内压实土地面（y = 4）
  B(bayX0, 0, z0 + 7, bayX1, 4, z1, HC.soilD);
  // 朝南敞口三根大木柱 + 顶梁 + 下挑檐木（门洞净高 = 31 格 ≈ 2.17 m ≥ 1.7 m）
  for (const px of [bayX0, bayMid, bayX1]) {
    B(px - 2, 0, z1 - 3, px + 2, 4, z1, PL.stoneD);
    B(px - 1, 5, z1 - 2, px + 1, H, z1, HV.post);
  }
  B(bayX0, H - 4, z1 - 3, bayX1, H, z1, HV.woodD);
  B(bayX0, H - 4, z1, bayX1, H - 3, z1 + 1, HV.woodL);
  // 室内横向传力大轴（从水车穿墙口一直通进两间碓房后部，y = 14..16，给两根碓杆提供支撑感）
  B(bayX0 - 4, 13, z0 + 16, bayX1, 15, z0 + 18, HC.woodD);
  B(bayX0 - 4, 15, z0 + 16, bayX1, 15, z0 + 18, HC.woodL);

  // 两座石臼（正对 hj_mill_rig.ts 里两根碓杆的锤头落点：col 6.5 -> 局部 x = 182，col 8.6 -> 局部 x = 241，z = 44）
  for (const mx of [182, 241]) {
    const mz = 44;
    B(mx - 6, 4, mz - 6, mx + 5, 10, mz + 5, PL.stoneD);
    B(mx - 5, 10, mz - 5, mx + 4, 11, mz + 4, PL.stoneL);
    B(mx - 3, 8, mz - 3, mx + 2, 11, mz + 2, HC.dark); // 石臼凹窝
    // 臼旁一袋粮食
    B(mx + 8, 4, mz - 4, mx + 15, 9, mz + 3, HC.hemp);
    B(mx + 9, 10, mz - 3, mx + 14, 12, mz + 2, HC.hempD);
  }

  // 3) 东端小库房（bayX1..x1，连到第 11 列东缘，北靠闸楼）
  B(bayX1, 5, z0, x1, H, z1, PL.wall);
  B(bayX1, 22, z0, x1, 24, z1, HV.woodD);
  B(bayX1, H - 2, z0, x1, H, z1, HV.woodD);
  B(x1 - 3, 5, z1 - 2, x1, H, z1, HV.post);
  // 东山墙高通气窗
  B(x1 - 1, 26, 12, x1, 33, 34, HC.dark);
  for (let wz = 17; wz <= 29; wz += 6) B(x1, 26, wz, x1, 33, wz, HV.wood);

  // 4) 整排青灰瓦大屋顶（现成 hallTileRoof，出檐压住水碓坊与敞口碓间）
  hallTileRoof(
    (a, b, e, d, f, g, col) => B(a, b, e, d, f, g, col),
    x0 - 4,
    x1 + 3,
    z0 - 4,
    z1 + 4,
    H + 1,
    3,
    5,
  );
}

/** 3B / 3E(5)(6)：干渠湿泥底 + 两侧夯土渠埂（高 4 格、顶宽 6 格、内沿贴渠边）+ 涵桥大块石板与南北 4 格石桥栏（带 12×3 涵洞口） */
export function millCanalAndCulvert(c: Ctx, box: MillBoxFn, sp: ShapePlan) {
  const fx = sp.fixed;
  if (!fx) return;
  const G = GRASS.autumn;
  const canals = fx.canals ?? [];
  const culverts = fx.culverts ?? [];

  // 1) 干渠底：深色湿泥（比地面深两档，偏暖不偏蓝）+ 正中 2 格宽浅水痕 + 东西两道夯土渠埂（高 4 格 y=0..3，顶宽 6 格）
  for (const q of canals) {
    const X0 = M(q.x0), X1 = M(q.x1) - 1;
    const Z0 = M(q.z0), Z1 = M(q.z1) - 1;
    const midX = Math.floor((X0 + X1) * 0.5);
    // 渠底湿泥（y = -1，不往下挖）
    box(X0, -1, Z0, X1, -1, Z1, HC.soil);
    box(X0, -1, Z0, X0 + 2, -1, Z1, HC.soilD);
    box(X1 - 2, -1, Z0, X1, -1, Z1, HC.soilD);
    // 正中 2 格宽浅水痕
    box(midX, -1, Z0, midX + 1, -1, Z1, HC.bedL);

    // 东、西渠埂：高 4 格（y = 0..3，顶面 = 0.28 m）、顶宽 6 格、内侧贴紧渠格边线
    const leveeSpans: Array<[number, number]> = [
      [X0 - 6, X0 - 1],
      [X1 + 1, X1 + 6],
    ];
    for (const [lx0, lx1] of leveeSpans) {
      box(lx0, -1, Z0, lx1, -1, Z1, HC.earthD);
      box(lx0, 0, Z0, lx1, 1, Z1, HC.ramD);
      box(lx0, 2, Z0, lx1, 2, Z1, HC.ram);
      box(lx0, 3, Z0, lx1, 3, Z1, HC.ramL);
      // 埂顶固定间隔短草茬（1 格高、不随机、贴外侧边不挡脚感）
      const grassX = lx0 < X0 ? lx0 + 1 : lx1 - 1;
      for (let z = Z0 + 4; z <= Z1 - 4; z += 14) {
        box(grassX, 3, z, grassX, 3, z + 2, G[0]);
      }
    }
  }

  // 2) 涵桥（第 9–11 行、第 10–11 列）：齐平大块石板 + 南北两道 4 格高石桥栏 + 外侧面 12 格宽、3 格高深色涵洞口
  for (const culv of culverts) {
    const X0 = M(culv.x0), X1 = M(culv.x1) - 1;
    const Z0 = M(culv.z0), Z1 = M(culv.z1) - 1;
    const midX = Math.floor((X0 + X1) * 0.5);
    const barX0 = X0 - 6, barX1 = X1 + 6;
    // 桥面大块石板（y = -1，与地面齐平，横平竖直的石板缝）
    box(barX0, -1, Z0, barX1, -1, Z1, HC.stone);
    for (let z = Z0 + 14; z < Z1 - 6; z += 14) {
      box(barX0, -1, z, barX1, -1, z, HC.stoneD);
    }
    for (let x = X0 + 12; x < X1 - 6; x += 14) {
      box(x, -1, Z0 + 6, x, -1, Z1 - 6, HC.stoneD);
    }
    // 桥东西入口石槛边线
    box(barX0, -1, Z0 + 6, barX0 + 1, -1, Z1 - 6, HC.stoneL);
    box(barX1 - 1, -1, Z0 + 6, barX1, -1, Z1 - 6, HC.stoneL);

    // 南、北两道石桥栏（高 4 格 y = 0..3，宽 6 格，外侧面开 12 格宽 × 3 格高深色涵洞口）
    const parapets: Array<{ za: number; zb: number; outerZ: number; innerZ: number }> = [
      { za: Z0, zb: Z0 + 5, outerZ: Z0, innerZ: Z0 + 5 },
      { za: Z1 - 5, zb: Z1, outerZ: Z1, innerZ: Z1 - 5 },
    ];
    for (const pr of parapets) {
      box(barX0, 0, pr.za, barX1, 2, pr.zb, PL.stoneD);
      box(barX0, 3, pr.za, barX1, 3, pr.zb, PL.stoneL);
      // 栏顶石板接缝
      for (let x = barX0 + 14; x < barX1 - 6; x += 14) {
        box(x, 3, pr.za, x, 3, pr.zb, PL.stone);
      }
      // 四角石墩收头（同高 4 格，明暗分块）
      box(barX0, 0, pr.za, barX0 + 5, 3, pr.zb, PL.stone);
      box(barX0, 3, pr.za, barX0 + 5, 3, pr.zb, PL.stoneL);
      box(barX1 - 5, 0, pr.za, barX1, 3, pr.zb, PL.stone);
      box(barX1 - 5, 3, pr.za, barX1, 3, pr.zb, PL.stoneL);
      // 栏的外侧面开 12 格宽 × 3 格高（y = 0..2）的深色涵洞口（水从桥下穿出/穿入）
      const hx0 = midX - 5, hx1 = midX + 6;
      const inStep = pr.innerZ > pr.outerZ ? 1 : -1;
      const depthZ0 = Math.min(pr.outerZ, pr.outerZ + inStep * 2);
      const depthZ1 = Math.max(pr.outerZ, pr.outerZ + inStep * 2);
      box(hx0, 0, depthZ0, hx1, 2, depthZ1, HC.dark);
      box(hx0 - 1, 0, pr.outerZ, hx0 - 1, 2, pr.outerZ, PL.stone);
      box(hx1 + 1, 0, pr.outerZ, hx1 + 1, 2, pr.outerZ, PL.stone);
    }
  }
  void c;
}

/** 3E 后置布景（在 shapeBuild 砌完外墙后调用，绝不改砌墙循环）：
 *  - 水碓渠西墙外延 14.5 m + 北拐 + 西墙石砌进水口
 *  - 大水车南侧石墩与入屋主轴
 *  - 闸楼木架（双立柱 + 横梁 + 卷轴 + 瓦帽）+ 与闸轮 W 相连的看得见的横轴
 *  - 南墙脚 6 格高出水口 + 木栅 + 墙外南延 6 m 贴地出水渠
 *  - 东半场贴墙营地件（无碰撞：火塘、兵器架、粮袋） */
export function millPostBuild(c: Ctx, box: MillBoxFn, sp: ShapePlan, plan: ArenaPlan) {
  const fx = sp.fixed;
  if (!fx || fx.id !== 'hj_mill' || !fx.canals?.length) return;

  const bx0 = sp.box.x0, bx1 = sp.box.x1, bz0 = sp.box.z0, bz1 = sp.box.z1;
  const XW = M(bx0), XE = M(bx1) - 1, ZN = M(bz0), ZS = M(bz1);
  const T = M(WALL.thick);
  const wallH = M(wallHOf(plan.style));

  // ---- 1) 水碓渠穿过西墙往外延 14.5 m + 远端北拐 + 西墙处石砌进水口 ----
  const hZ0 = M(bz0 + 2 * MAP_CELL), hZ1 = M(bz0 + 4 * MAP_CELL) - 1;
  const extCells = Math.round(MILL_WEST_EXT_M / CELL);
  const wx0 = XW - extCells;
  c.earthHole?.(bx0 - MILL_WEST_EXT_M - 3.5, bz0 + 2 * MAP_CELL, bx0 + 0.35, bz0 + 4 * MAP_CELL);
  // 清出渠槽（含西墙脚 y = -15..10，西墙顶部 y = 11..wallH 保留并改为石水口过梁）
  box(wx0, -15, hZ0, XW + 1, 10, hZ1, null);
  box(wx0, -16, hZ0, XW + 1, -16, hZ1, 0x090d12);
  // 南北青石护岸延伸至墙外
  box(wx0, -15, hZ0, XW, -5, hZ0 + 2, 0x323a42);
  box(wx0, -4, hZ0, XW, -2, hZ0 + 2, 0x525962);
  box(wx0, -1, hZ0, XW, 0, hZ0 + 2, 0x6c737c);
  box(wx0, -15, hZ1 - 2, XW, -5, hZ1, 0x323a42);
  box(wx0, -4, hZ1 - 2, XW, -2, hZ1, 0x525962);
  box(wx0, -1, hZ1 - 2, XW, 0, hZ1, 0x6c737c);
  // 西墙远端向北拐弯（从任何镜头看不到断头）
  const bendX0 = wx0 - 16, bendX1 = wx0 + 36, bendZ0 = hZ0 - 100;
  c.earthHole?.(bx0 - MILL_WEST_EXT_M - 3.0, bz0 - 6.0, bx0 - MILL_WEST_EXT_M + 2.5, bz0 + 2 * MAP_CELL + 0.3);
  box(bendX0, -15, bendZ0, bendX1, 12, hZ0 - 1, null);
  box(bendX0, -16, bendZ0, bendX1, -16, hZ1, 0x090d12);
  box(bendX0, -15, bendZ0, bendX0 + 2, 0, hZ1, 0x525962);
  box(bendX1 - 2, -15, bendZ0, bendX1, 0, hZ0 - 1, 0x525962);

  // 西墙处的石砌水口（左右石墩从渠底立到墙顶 + 粗石过梁架在渠上）
  const archX0 = XW - T, archX1 = XW + 2;
  // 清除旧编篱，改砌完整石水口
  box(archX0, 0, hZ0 - 2, archX1, wallH + 2, hZ1 + 2, null);
  // 左右厚石墩（立在水碓渠南北石岸上，绝不悬空）
  box(archX0, -12, hZ0 - 4, archX1, wallH, hZ0 + 3, PL.stoneD);
  box(archX0, 0, hZ0 - 4, archX1, wallH - 2, hZ0 + 3, PL.stone);
  box(archX0, -12, hZ1 - 3, archX1, wallH, hZ1 + 4, PL.stoneD);
  box(archX0, 0, hZ1 - 3, archX1, wallH - 2, hZ1 + 4, PL.stone);
  // 水口上方粗石过梁与石垛（y = 14..wallH，洞口净高 14 格 = 0.98 m，水面一眼穿墙而出）
  box(archX0, 14, hZ0 - 2, archX1, 18, hZ1 + 2, PL.stoneD);
  box(archX0 - 1, 15, hZ0 + 2, archX1 + 1, 17, hZ1 - 2, PL.stoneL);
  box(archX0, 19, hZ0 - 2, archX1, wallH - 2, hZ1 + 2, PL.stone);
  box(archX0 - 1, wallH - 1, hZ0 - 4, archX1 + 1, wallH + 1, hZ1 + 4, PL.cap);
  // 水口木栅横挡（防杂物入渠，挂在水口上沿 y = 9..13，不挡水）
  for (let z = hZ0 + 8; z <= hZ1 - 8; z += 8) {
    box(archX0 + 2, 7, z, archX0 + 3, 13, z + 1, HC.post);
  }
  box(archX0 + 2, 10, hZ0 + 4, archX0 + 3, 11, hZ1 - 4, HC.woodD);

  // ---- 2) 大水车外侧石墩与入屋主轴（cols 4-5，对应 hj_mill_rig.ts 水车中心 wheelX = bx0 + 5*MAP_CELL） ----
  const wheelX = M(bx0 + 5.0 * MAP_CELL);
  const wheelZ = M(bz0 + 2.42 * MAP_CELL);
  const millSouthZ = M(bz0 + 2.0 * MAP_CELL) - 2;
  // 南侧承载石墩（从渠底 y = -13 立起，支撑水车外轴）
  const pierZ0 = wheelZ + 6, pierZ1 = wheelZ + 11;
  box(wheelX - 4, -13, pierZ0 - 1, wheelX + 4, -2, pierZ1 + 1, PL.stoneD);
  box(wheelX - 3, -1, pierZ0, wheelX + 3, 22, pierZ1, PL.stone);
  box(wheelX - 4, 23, pierZ0 - 1, wheelX + 4, 25, pierZ1 + 1, HC.woodD);
  box(wheelX - 2, 26, pierZ0, wheelX + 2, 28, pierZ1, HC.iron);
  // 贯通主轴（从南墩穿过水车轴心 y = 25..27 一直插进北边水碓坊墙洞！）
  box(wheelX - 2, 25, millSouthZ - 4, wheelX + 2, 27, pierZ1 + 1, HC.post);
  box(wheelX - 1, 27, millSouthZ - 4, wheelX + 1, 27, pierZ1 + 1, HC.woodL);

  // ---- 3) 闸楼（双立柱 + 横梁 + 卷轴 + 瓦帽）+ 与闸轮 W 相连的看得见的横轴 ----
  const northCanal = fx.canals[0];
  const cX0 = M(northCanal.x0), cX1 = M(northCanal.x1) - 1;
  const gateZ = M(northCanal.z0) - 1; // 与 hj_mill_rig.ts 闸板对齐
  // 左右粗立柱（立在渠埂北头，高 40 格 = 2.80 m）
  const postW0 = cX0 - 5, postW1 = cX0 - 1;
  const postE0 = cX1 + 1, postE1 = cX1 + 5;
  for (const [px0, px1] of [[postW0, postW1], [postE0, postE1]] as const) {
    box(px0 - 1, -2, gateZ - 4, px1 + 1, 5, gateZ + 3, PL.stoneD);
    box(px0, 6, gateZ - 3, px1, 38, gateZ + 2, HC.post);
    box(px0, 6, gateZ + 2, px1, 38, gateZ + 2, HC.woodD);
    // 上下铁箍
    box(px0 - 1, 16, gateZ - 3, px1 + 1, 17, gateZ + 2, HC.iron);
    box(px0 - 1, 32, gateZ - 3, px1 + 1, 33, gateZ + 2, HC.iron);
  }
  // 闸楼顶横梁 + 卷扬铁轴 + 简洁青灰瓦遮雨檐（y = 35..44）
  box(postW0 - 3, 35, gateZ - 4, postE1 + 3, 39, gateZ + 3, HC.woodD);
  box(postW0 - 3, 39, gateZ - 4, postE1 + 3, 39, gateZ + 3, HC.woodL);
  // 闸门提拉铁索/绞轴（居于横梁下）
  box(cX0, 32, gateZ - 1, cX1, 34, gateZ + 1, HC.iron);
  box(Math.floor((cX0 + cX1) * 0.5) - 2, 22, gateZ - 1, Math.floor((cX0 + cX1) * 0.5) + 1, 34, gateZ, HC.ironL);
  // 闸楼瓦帽（两级退台）
  box(postW0 - 6, 40, gateZ - 6, postE1 + 6, 42, gateZ + 5, PL.tile);
  box(postW0 - 6, 42, gateZ - 6, postE1 + 6, 42, gateZ + 5, PL.tileL);
  box(postW0 - 3, 43, gateZ - 3, postE1 + 3, 44, gateZ + 2, PL.tileR);

  // 闸轮 W（第 3 行第 12 列）与闸楼之间看得见的联动横轴（一眼读出「这个轮子管这块板」！）
  const wheelMark = fx.marks.find(m => m.kind === 'wheel');
  if (wheelMark) {
    const wx = M(wheelMark.x), wz = M(wheelMark.z);
    const axleY = 17; // 与闸轮中心高度（baseY + 1.22 m ≈ 17.4 格）齐平
    // 从闸轮中心一路向西伸到闸楼东柱正北的齿轮转角墩
    const cornerX = postE0 + 2;
    box(cornerX, axleY - 1, wz - 1, wx - 4, axleY + 1, wz + 1, HC.woodL);
    box(cornerX, axleY - 1, wz, wx - 4, axleY, wz, HC.woodD);
    // 轴上铁箍（每 5 格一道，清晰易读）
    for (let x = cornerX + 3; x <= wx - 5; x += 5) {
      box(x, axleY - 1, wz - 2, x + 1, axleY + 1, wz + 2, HC.iron);
    }
    // 转角支撑立柱 + 铁齿轮箱（立在水碓渠东沿，连接南北段横轴直通闸楼东柱！）
    box(cornerX - 2, -2, wz - 2, cornerX + 2, 3, wz + 2, PL.stoneD);
    box(cornerX - 1, 4, wz - 1, cornerX + 1, axleY - 2, wz + 1, HC.post);
    box(cornerX - 2, axleY - 2, wz - 2, cornerX + 2, axleY + 2, wz + 2, HC.iron);
    box(cornerX - 1, axleY + 2, wz - 1, cornerX + 1, axleY + 2, wz + 1, HC.ironL);
    // 南北联动轴：从转角铁齿轮箱一直连进闸楼东立柱（gateZ）
    box(cornerX - 1, axleY - 1, wz + 2, cornerX + 1, axleY + 1, gateZ, HC.woodL);
    for (let z = wz + 4; z < gateZ; z += 4) {
      box(cornerX - 2, axleY - 1, z, cornerX + 2, axleY + 1, z + 1, HC.iron);
    }
    // 沿东柱往上的铁连杆（连到顶横梁卷扬轴 y = 35）
    box(postE0 + 1, axleY + 2, gateZ - 1, postE0 + 3, 35, gateZ + 1, HC.ironL);
  }

  // ---- 4) 南墙下的出水口（6 格高洞口 + 一排木栅 + 墙外向南延伸 6 米、贴地 ≤ 4 格） ----
  const southCanal = fx.canals[fx.canals.length - 1];
  const sX0 = M(southCanal.x0), sX1 = M(southCanal.x1) - 1;
  const sMidX = Math.floor((sX0 + sX1) * 0.5);
  // 不改砌墙循环：在此把南墙脚渠宽那一段清出 6 格高口子（y = 0..5），上方压挑出石过梁
  box(sX0, 0, ZS - 1, sX1, 5, ZS + T + 1, null);
  box(sX0 - 3, 6, ZS - 1, sX1 + 3, 8, ZS + T, PL.stoneD);
  box(sX0 - 3, 8, ZS - 1, sX1 + 3, 8, ZS + T, PL.stoneL);
  // 口子底面延续湿泥底与水痕
  box(sX0, -1, ZS - 1, sX1, -1, ZS + T + 1, HC.soil);
  box(sMidX, -1, ZS - 1, sMidX + 1, -1, ZS + T + 1, HC.bedL);
  // 口子两侧石柱脚
  box(sX0 - 4, 0, ZS - 1, sX0 - 1, 8, ZS + T, PL.stoneD);
  box(sX1 + 1, 0, ZS - 1, sX1 + 4, 8, ZS + T, PL.stoneD);
  // 一排木栅（2×2 粗木条，每 6 格一根 + 一道铁横档）
  const grateZ = ZS + Math.floor(T / 2);
  for (let x = sX0 + 3; x <= sX1 - 3; x += 6) {
    box(x, 0, grateZ - 1, x + 1, 5, grateZ, HC.post);
    box(x, 0, grateZ, x + 1, 5, grateZ, HC.woodD);
  }
  box(sX0, 3, grateZ - 1, sX1, 3, grateZ + 1, HC.iron);

  // 墙外南延 6 米出水渠（贴地：渠底 y=-1，两侧低埂高 4 格 y=0..3，严守 ≤ 4 格 / R12 ≤ 15 格）
  const outZ0 = ZS + T;
  const outZ1 = outZ0 + Math.round(MILL_SOUTH_EXT_M / CELL);
  box(sX0, -1, outZ0, sX1, -1, outZ1, HC.soil);
  box(sX0, -1, outZ0, sX0 + 2, -1, outZ1, HC.soilD);
  box(sX1 - 2, -1, outZ0, sX1, -1, outZ1, HC.soilD);
  box(sMidX, -1, outZ0, sMidX + 1, -1, outZ1, HC.bedL);
  for (const [lx0, lx1] of [[sX0 - 5, sX0 - 1], [sX1 + 1, sX1 + 5]] as const) {
    box(lx0, -1, outZ0, lx1, -1, outZ1, HC.earthD);
    box(lx0, 0, outZ0, lx1, 1, outZ1, HC.ramD);
    box(lx0, 2, outZ0, lx1, 2, outZ1, HC.ram);
    box(lx0, 3, outZ0, lx1, 3, outZ1, HC.ramL);
  }

  // ---- 5) 东半场贴墙营地物件（零碰撞、绝不挡路：东北角矮火塘、贴北墙兵器架、贴东墙粮袋堆） ----
  // 5a) 矮石圈火塘（第 1.35 行第 18.5 列，高仅 2 格 y = 0..1，不带碰撞）
  const fpX = bx0 + 18.5 * MAP_CELL, fpZ = bz0 + 1.35 * MAP_CELL;
  const FX = M(fpX), FZ = M(fpZ);
  box(FX - 8, 0, FZ - 6, FX + 8, 1, FZ + 6, PL.stoneD);
  box(FX - 6, 0, FZ - 8, FX + 6, 1, FZ + 8, PL.stoneD);
  box(FX - 7, 1, FZ - 5, FX + 7, 1, FZ + 5, PL.stone);
  box(FX - 5, 0, FZ - 5, FX + 5, 1, FZ + 5, null);
  box(FX - 5, 0, FZ - 5, FX + 5, 0, FZ + 5, HC.ash);
  box(FX - 4, 0, FZ - 3, FX + 4, 0, FZ + 3, HC.char);
  box(FX - 4, 1, FZ - 1, FX + 3, 1, FZ, HC.charL);
  box(FX - 2, 0, FZ - 2, FX + 2, 0, FZ + 2, 0xb84018, 1);
  box(FX - 1, 1, FZ - 1, FX + 1, 1, FZ + 1, HC.ember, 1);
  smoke(c, [fpX, 0.32, fpZ], { rate: 1.0, col: 0x6e6862 });

  // 5b) 贴北墙兵器架（第 0 行北墙根，cols 13.4..14.6，仅贴墙 4 格深，零碰撞）
  const wrX0 = M(bx0 + 13.4 * MAP_CELL);
  const wrZ0 = ZN + 1;
  box(wrX0, 0, wrZ0, wrX0 + 2, 22, wrZ0 + 2, HC.post);
  box(wrX0 + 24, 0, wrZ0, wrX0 + 26, 22, wrZ0 + 2, HC.post);
  box(wrX0 - 1, 7, wrZ0 + 1, wrX0 + 27, 8, wrZ0 + 2, HC.woodD);
  box(wrX0 - 1, 17, wrZ0 + 1, wrX0 + 27, 18, wrZ0 + 2, HC.wood);
  for (const dx of [5, 10, 15, 20]) {
    box(wrX0 + dx, 1, wrZ0 + 2, wrX0 + dx, 25, wrZ0 + 2, HC.woodL);
    box(wrX0 + dx, 26, wrZ0 + 2, wrX0 + dx, 29, wrZ0 + 2, HC.ironL);
  }

  // 5c) 贴东墙粮袋堆（第 3.6 行与第 8.8 行东墙根，仅贴墙 6 格深，零碰撞，高度 ≤ 12 格）
  const eastWallInnerX = XE - 28; // col 20 东沿紧贴 col 21 东墙
  for (const row of [3.5, 8.7]) {
    const sz = M(bz0 + row * MAP_CELL);
    box(eastWallInnerX - 6, 0, sz - 10, eastWallInnerX - 1, 6, sz + 2, HC.hemp);
    box(eastWallInnerX - 5, 7, sz - 9, eastWallInnerX - 1, 10, sz + 1, HC.hempD);
    box(eastWallInnerX - 6, 3, sz - 6, eastWallInnerX - 1, 3, sz - 4, HC.rope);
    box(eastWallInnerX - 6, 0, sz + 4, eastWallInnerX - 1, 5, sz + 14, HC.hempD);
    box(eastWallInnerX - 5, 6, sz + 5, eastWallInnerX - 1, 8, sz + 13, HC.hemp);
  }
}

/** 3E(10)：墙外平地麦田与平行小水沟（不建斜坡！在东西北平地铺成行麦垄，并挖出 2–3 道与干渠平行的 1 格宽深色小水沟；
 *  南墙外前景严守 ≤ 4 格，成行麦茬配出水渠与平行浅沟，绝非纯色平顶板）。 */
export function millOuterFields(c: Ctx, f: Parameters<NonNullable<Locale['far']>>[1]) {
  const sp = f.arena?.shape;
  if (!sp || sp.fixed?.id !== 'hj_mill') return;

  const w = c.w;
  const se = f.p.season as SeasonId;
  const G = GRASS[se], S = STUBBLE[se];
  const palA = cropOf(se, 0), palB = cropOf(se, 1);
  const bx0 = sp.box.x0, bx1 = sp.box.x1, bz0 = sp.box.z0, bz1 = sp.box.z1;
  const fp = plot(w);

  // 1) 清理落在墙外西延水碓渠、南延出水渠和即将铺设的平地麦渠区域里的旧随机散块（绝不碰场内与水碓坊）
  const inArenaKeep = (x: number, z: number) =>
    (x >= bx0 - 0.8 && x <= bx1 + 0.8 && z >= bz0 - 0.8 && z <= bz1 + 0.8)
    || (x >= bx0 - 3.2 && x <= bx0 + 12 * MAP_CELL + 0.8 && z >= bz0 - 2.6 && z <= bz0 + 0.6)
    || (x >= bx0 - 1.0 && x <= bx0 + 0.5 && z >= bz0 + 2 * MAP_CELL - 0.6 && z <= bz0 + 4 * MAP_CELL + 0.6);

  for (const k of [...w.cells.keys()]) {
    const y = voxY(k);
    if (y < 0) continue;
    const x = (voxX(k) + 0.5) * CELL, z = (voxZ(k) + 0.5) * CELL;
    if (!inArenaKeep(x, z)) {
      // 保留南墙外贴地出水渠（y <= 3）
      const southC = sp.fixed.canals?.[sp.fixed.canals.length - 1];
      if (southC && y <= 3 && x >= southC.x0 - 0.5 && x <= southC.x1 + 0.5 && z >= bz1 && z <= bz1 + MILL_SOUTH_EXT_M + 0.5) continue;
      w.cells.delete(k);
    }
  }
  for (let i = fp.masses.length - 1; i >= 0; i--) {
    const m = fp.masses[i];
    const cx = ((m.x0 + m.x1) * 0.5) * CELL, cz = ((m.z0 + m.z1) * 0.5) * CELL;
    if (!inArenaKeep(cx, cz)) fp.masses.splice(i, 1);
  }

  const addMass = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, o: Partial<Mass> = {}) => {
    const a0 = Math.min(x0, x1), a1 = Math.max(x0, x1);
    const b0 = Math.min(y0, y1), b1 = Math.max(y0, y1);
    const c0 = Math.min(z0, z1), c1 = Math.max(z0, z1);
    if (a1 < a0 || b1 < b0 || c1 < c0) return;
    fp.masses.push({ x0: a0, x1: a1, y0: b0, y1: b1, z0: c0, z1: c1, cx: 0, cz: 0, top: tone(side, 1.1), side, low: tone(side, 0.76), band: 0, ...o });
  };

  // 与干渠平行的三道田间小水沟 X 坐标（西边两道 + 东边两道，南北贯通，1 格地图宽量级 ≈ 8–10 体素宽、深色湿土/暗水底）
  const ditchXs = [
    bx0 - 5.4,
    bx0 - 11.4,
    bx1 + 5.6,
    bx1 + 11.8,
  ];
  const farW = bx0 - MILL_WEST_EXT_M - 3.5;
  const farE = bx1 + 18.0;
  const farN = bz0 - 16.0;
  const farS = bz1 + MILL_SOUTH_EXT_M + 2.5;

  // 外围低开销平地基裙（严格在 y = -2，无任何 z-fighting）
  const skipRects = millSkipRects(sp);
  const hitsSkip = (x0: number, z0: number, x1: number, z1: number) =>
    skipRects.some(r => x0 < r.x1 + 0.3 && x1 > r.x0 - 0.3 && z0 < r.z1 + 0.3 && z1 > r.z0 - 0.3);

  // 辅助：在平地地块 [x0..x1] × [z0..z1] 上铺成行麦垄（南北行或东西行，绝非纯色平顶板）
  const layWheatPlot = (x0m: number, z0m: number, x1m: number, z1m: number, rowsAlongZ: boolean, h = 11) => {
    const X0 = M(x0m), X1 = M(x1m) - 1, Z0 = M(z0m), Z1 = M(z1m) - 1;
    if (X1 - X0 < 8 || Z1 - Z0 < 8) return;
    // 地块边缘一圈 2 格宽田埂
    addMass(X0, 0, Z0, X1, 0, Z0 + 1, G[0], { top: G[2], low: HC.earthD });
    addMass(X0, 0, Z1 - 1, X1, 0, Z1, G[0], { top: G[2], low: HC.earthD });
    if (rowsAlongZ) {
      let idx = 0;
      for (let x = X0 + 2; x + 4 <= X1 - 2; x += 7, idx++) {
        const pal = (idx & 1) === 0 ? palA : palB;
        wheatBed(c, x, Z0 + 2, x + 4, Z1 - 2, h + (idx % 2), pal, ['+z', '+x', '-x'], 0);
      }
    } else {
      let idx = 0;
      for (let z = Z0 + 2; z + 4 <= Z1 - 2; z += 7, idx++) {
        const pal = (idx & 1) === 0 ? palA : palB;
        wheatBed(c, X0 + 2, z, X1 - 2, z + 4, h + (idx % 2), pal, ['+z'], 0);
      }
    }
  };

  // 辅助：画一道与干渠平行的窄小水沟（深色暗水底 + 两侧 2 格湿土沿，不高于地面 1 格）
  const layIrrigationDitch = (xm: number, z0m: number, z1m: number) => {
    const CX = M(xm), Z0 = M(z0m), Z1 = M(z1m) - 1;
    if (Z1 <= Z0 + 4) return;
    // 中间 6 格深色暗水/湿沟底（贴地 y = 0 略压暗，俯视一眼读出平行麦渠）
    addMass(CX - 3, -1, Z0, CX + 3, 0, Z1, HC.bed, { top: HC.bedL, low: HC.bed });
    // 两侧 2 格深土埂沿（y = 0..1）
    addMass(CX - 5, 0, Z0, CX - 4, 1, Z1, HC.soilD, { top: G[1], low: HC.soilD });
    addMass(CX + 4, 0, Z0, CX + 5, 1, Z1, HC.soilD, { top: G[1], low: HC.soilD });
  };

  const headZ0 = bz0 + 2 * MAP_CELL - 0.6;
  const headZ1 = bz0 + 4 * MAP_CELL + 0.6;
  const westExitZ = sp.fixed.exits.find(e => e.side === 'left')?.z ?? (bz0 + 7.5 * MAP_CELL);
  const eastExitZ = sp.fixed.exits.find(e => e.side === 'right')?.z ?? (bz0 + 6.5 * MAP_CELL);
  const northExitX = sp.fixed.exits.find(e => e.side === 'back')?.x ?? (bx0 + 16.5 * MAP_CELL);

  // ---- 西翼平地麦田 + 两道平行小水沟 ----
  // 水碓渠以南、西出口以南（z = westExitZ + 2.2 .. bz1 - 0.4）
  layWheatPlot(bx0 - 4.7, westExitZ + 2.1, bx0 - 1.1, bz1 - 0.4, true, 10);
  layWheatPlot(bx0 - 10.6, westExitZ + 2.1, bx0 - 6.2, bz1 - 0.4, false, 11);
  layWheatPlot(farW + 1.5, headZ1 + 0.8, bx0 - 12.2, bz1 - 0.4, true, 11);
  // 水碓渠以南、西出口以北的窄条麦田（z = headZ1 + 0.6 .. westExitZ - 2.1）
  layWheatPlot(bx0 - 4.7, headZ1 + 0.6, bx0 - 1.1, westExitZ - 2.1, true, 10);
  layWheatPlot(bx0 - 10.6, headZ1 + 0.6, bx0 - 6.2, westExitZ - 2.1, true, 10);
  // 水碓渠以北（z = farN + 1.5 .. headZ0 - 0.8，避开水碓坊西延与远端北拐）
  layWheatPlot(bx0 - 10.6, farN + 1.5, bx0 - 4.0, headZ0 - 0.8, false, 11);
  // 西翼两道平行小水沟（从水碓渠往南引水灌溉麦田，跨过西出口路时留平桥缺口）
  for (const dx of [ditchXs[0], ditchXs[1]]) {
    layIrrigationDitch(dx, headZ1 + 0.2, westExitZ - 1.8);
    layIrrigationDitch(dx, westExitZ + 1.8, farS - 1.0);
  }

  // ---- 东翼平地麦田 + 两道平行小水沟 ----
  // 东出口以北（z = bz0 + 0.4 .. eastExitZ - 2.1）
  layWheatPlot(bx1 + 1.1, bz0 + 0.4, bx1 + 4.8, eastExitZ - 2.1, true, 11);
  layWheatPlot(bx1 + 6.4, bz0 + 0.4, bx1 + 11.0, eastExitZ - 2.1, false, 11);
  layWheatPlot(bx1 + 12.6, bz0 + 0.4, farE - 1.0, eastExitZ - 2.1, true, 11);
  // 东出口以南（z = eastExitZ + 2.1 .. bz1 - 0.4）
  layWheatPlot(bx1 + 1.1, eastExitZ + 2.1, bx1 + 4.8, bz1 - 0.4, false, 10);
  layWheatPlot(bx1 + 6.4, eastExitZ + 2.1, bx1 + 11.0, bz1 - 0.4, true, 11);
  layWheatPlot(bx1 + 12.6, eastExitZ + 2.1, farE - 1.0, bz1 - 0.4, false, 10);
  // 东翼两道平行小水沟（从北贯通到南，东出口路处留缺口）
  for (const dx of [ditchXs[2], ditchXs[3]]) {
    layIrrigationDitch(dx, farN + 1.5, eastExitZ - 1.8);
    layIrrigationDitch(dx, eastExitZ + 1.8, farS - 1.0);
  }

  // ---- 北墙外平地麦田（避开北出口大路与水碓坊） ----
  layWheatPlot(bx0 + 1.0, farN + 1.5, northExitX - 2.4, bz0 - 3.2, false, 11);
  layWheatPlot(northExitX + 2.4, farN + 1.5, bx1 + 4.8, bz0 - 1.2, true, 11);
  layWheatPlot(bx1 + 6.4, farN + 1.5, farE - 1.0, bz0 - 1.2, false, 11);

  // ---- 南墙外前景（R12 严守 ≤ 4 格：割过的麦茬行 + 平行浅水沟，绝非纯色平顶板） ----
  const southC = sp.fixed.canals?.[sp.fixed.canals.length - 1];
  const scX0 = southC ? southC.x0 - 0.8 : -2.0;
  const scX1 = southC ? southC.x1 + 0.8 : 2.0;
  const laySouthStubble = (x0m: number, x1m: number) => {
    const X0 = M(x0m), X1 = M(x1m) - 1;
    const Z0 = M(bz1 + 0.9), Z1 = M(farS - 0.6);
    if (X1 - X0 < 10 || Z1 - Z0 < 10) return;
    // 暖麦茬底面 + 成行低矮麦茬垄（高仅 1 格 y = 0..1）
    addMass(X0, -1, Z0, X1, -1, Z1, S[0], { top: S[0], low: HC.earthD });
    for (let x = X0 + 2; x + 3 <= X1 - 2; x += 8) {
      addMass(x, 0, Z0 + 2, x + 2, 0, Z1 - 2, S[1], { top: S[1], low: S[0] });
    }
  };
  laySouthStubble(bx0 - 4.7, scX0 - 0.4);
  laySouthStubble(scX1 + 0.4, bx1 + 4.8);
  laySouthStubble(bx0 - 10.6, bx0 - 6.2);
  laySouthStubble(bx1 + 6.4, bx1 + 11.0);

  // 外围田野点缀几棵实心接地的乡野榆树（避开所有出口、水沟、水碓渠、南墙外前景）
  const leafA = se === 'autumn' ? 0x9a8a2a : HC.leaf;
  const leafB = se === 'autumn' ? 0xc8b040 : HC.leafL;
  const fieldTree = (xm: number, zm: number, trunkH: number) => {
    if (hitsSkip(xm - 1.5, zm - 1.5, xm + 1.5, zm + 1.5)) return;
    const CX = M(xm), CZ = M(zm);
    addMass(CX - 3, 0, CZ - 3, CX + 3, 3, CZ + 3, HC.post, { top: HC.woodD, low: HC.post });
    addMass(CX - 2, 4, CZ - 2, CX + 2, trunkH, CZ + 2, HC.woodD, { top: HC.wood, low: HC.post });
    addMass(CX - 14, trunkH, CZ - 12, CX + 14, trunkH + 12, CZ + 12, leafA, { top: leafB, low: HC.leafD, band: 2, cx: 3, cz: 3 });
    addMass(CX - 10, trunkH + 13, CZ - 9, CX + 10, trunkH + 20, CZ + 9, leafB, { top: tone(leafB, 1.12), low: leafA, band: 1, cx: 2, cz: 2 });
  };
  fieldTree(bx0 - 8.2, bz0 - 5.2, 24);
  fieldTree(bx1 + 8.6, bz0 - 5.8, 28);
  fieldTree(bx1 + 15.2, bz0 + 2.8, 25);
  fieldTree(bx0 - 14.2, bz0 + 13.5, 22);

  // 外围平地基裙（严格落在 floorBounds 外侧 y = -2，零 z-fighting、零虚空缝，带远方田埂麦条破开纯色）
  const X0 = Math.min(M(AREA.x0 - 12), M(SX(-24)));
  const X1 = Math.max(M(AREA.x1 + 12), M(SX(24)));
  const Z0 = Math.min(M(AREA.z0 - 13), M(SZ(-26)));
  const Z1 = Math.max(M(AREA.z1 + 4), M(SZ(14.5)));
  const FX0 = M(SX(-72)), FX1 = M(SX(72)), FZ0 = M(SZ(-64)), FZ1 = Math.max(Z1 + 36, M(SZ(18)));
  addMass(FX0, -2, FZ0, FX1, -2, Z0 - 1, G[1], { top: S[0], low: tone(G[1], 0.78) });
  addMass(FX0, -2, Z0, X0 - 1, -2, FZ1, G[1], { top: G[1], low: tone(G[1], 0.78) });
  addMass(X1 + 1, -2, Z0, FX1, -2, FZ1, G[1], { top: G[1], low: tone(G[1], 0.78) });
  addMass(X0, -2, Z1 + 1, X1, -2, FZ1, G[1], { top: G[1], low: tone(G[1], 0.78) });
  // 远北外缘几道低矮麦垄带与田埂，让远景衔接自然无平板感
  for (let i = 0; i < 6; i++) {
    const rz1 = Math.min(Z0 - 4, M(farN) - 2) - i * 26;
    const rz0 = rz1 - 18;
    if (rz0 < FZ0) break;
    const col = (i & 1) === 0 ? palA.body : palB.body;
    const top = (i & 1) === 0 ? palA.ear : palB.ear;
    addMass(FX0, -1, rz0, FX1, 2, rz1, col, { top, low: HC.soilD });
    addMass(FX0, -1, rz1 + 1, FX1, 0, rz1 + 3, G[0], { top: G[1], low: HC.earthD });
  }
  void PLAY;
}
