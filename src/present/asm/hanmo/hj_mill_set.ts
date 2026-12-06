// 水车麦渠（hj_mill）专属布景模块（3B 渠埂与涵桥 + 3E 水碓坊、大水车、闸楼、出水口、营地、麦田水沟）
// 铁律：横平竖直的大块体素、只用黄巾现成色板（HC / PL）、不动其它任何图。
import type { Ctx } from '../../scenes/stage';
import { M } from '../../scenes/props';
import type { ShapePlan } from '../roomShape';
import { HC, GRASS } from './hj_field_kit';
import { PL } from './hj_infill';

export type MillBoxFn = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number | null, glow?: number) => void;

/** 3E：水碓渠深石槽（不发射静态水面——水面由 hj_mill_rig.ts 的单张可升降合并水网格负责） */
export function millHeadracePit(c: Ctx, box: MillBoxFn, p: { x0: number; x1: number; z0: number; z1: number }, sp: ShapePlan) {
  const X0 = M(p.x0), X1 = M(p.x1) - 1, Z0 = M(p.z0), Z1 = M(p.z1) - 1;
  box(X0, -12, Z0, X1, -1, Z1, null);
  box(X0, -13, Z0, X1, -13, Z1, HC.bed);
  // 石砌南北渠岸与东头挡水壁（西边敞开接穿墙进水口）
  box(X0, -12, Z0, X1, -2, Z0 + 1, PL.stoneD);
  box(X0, -1, Z0, X1, -1, Z0 + 1, PL.stoneL);
  box(X0, -12, Z1 - 1, X1, -2, Z1, PL.stoneD);
  box(X0, -1, Z1 - 1, X1, -1, Z1, PL.stoneL);
  box(X1 - 1, -12, Z0, X1, -2, Z1, PL.stoneD);
  box(X1 - 1, -1, Z0, X1, -1, Z1, PL.stoneL);
  void c; void sp;
}

/** 3B / 3E：干渠湿泥底 + 两侧夯土渠埂（高 4 格、顶宽 6 格、内沿贴渠边）+ 涵桥大块石板与南北 4 格石桥栏（带 12×3 涵洞口） */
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
    // 内侧两格略深的潮泥边带
    box(X0, -1, Z0, X0 + 2, -1, Z1, HC.soilD);
    box(X1 - 2, -1, Z0, X1, -1, Z1, HC.soilD);
    // 正中 2 格宽浅水痕（略带青灰反光，不偏亮蓝）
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
      // 四角栏墩略强调（同高 4 格，浅石色收头）
      box(barX0, 0, pr.za, barX0 + 5, 3, pr.zb, PL.stone);
      box(barX0, 3, pr.za, barX0 + 5, 3, pr.zb, PL.stoneL);
      box(barX1 - 5, 0, pr.za, barX1, 3, pr.zb, PL.stone);
      box(barX1 - 5, 3, pr.za, barX1, 3, pr.zb, PL.stoneL);
      // 栏的外侧面开 12 格宽 × 3 格高（y = 0..2）的深色涵洞口（水从桥下穿出/穿入的通道）
      const hx0 = midX - 5, hx1 = midX + 6;
      const depthZ0 = Math.min(pr.outerZ, pr.outerZ + (pr.innerZ > pr.outerZ ? 1 : -1));
      const depthZ1 = Math.max(pr.outerZ, pr.outerZ + (pr.innerZ > pr.outerZ ? 1 : -1));
      box(hx0, 0, depthZ0, hx1, 2, depthZ1, HC.dark);
      // 涵洞石过梁（y = 3 保持完整石顶，洞口两侧一格深石边框）
      box(hx0 - 1, 0, pr.outerZ, hx0 - 1, 2, pr.outerZ, PL.stone);
      box(hx1 + 1, 0, pr.outerZ, hx1 + 1, 2, pr.outerZ, PL.stone);
    }
  }
  void c;
}
