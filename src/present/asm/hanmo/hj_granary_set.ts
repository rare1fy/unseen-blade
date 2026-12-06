// 回字粮仓（hj_granary）室内布景模块（4A 占位气氛 + 4C 墙外台基院地小件 + 4D 室内木地板/粮窖/板仓/粮袋堆/木梯/掩体）。
// 铁律：横平竖直的大块体素、两三阶结构色线、零逐格随机碎点、墙外所有物件严格 ≤ 15 格。
import { CELL } from '../../bestiary/kit';
import { M } from '../../scenes/props';
import type { Ctx, Mood } from '../../scenes/stage';
import type { VoxWorld } from '../../look/voxkit';
import type { ArenaPlan, CoverBox } from '../arena';
import { moodFor } from '../sky';
import type { Rect } from '../types';
import type { ShapePlan } from '../roomShape';
import { HV } from './hj_village_kit';
import { PL } from './hj_infill';

const MAP_CELL = 1.96;
const MAP_CELL_V = Math.round(MAP_CELL / CELL); // 28 voxels
const WALL_T = 6; // 0.42 m

/** 粮仓木构与粟米色板（沿用黄巾残村色系） */
export const GRANARY_PAL = {
  plankA: 0x72563c,
  plankB: 0x624830,
  plankSeam: 0x453221,
  earthFloor: 0x7e684b,
  earthFloorD: 0x6a573d,
  entryStone: 0x9b9487,
  entryStoneL: 0xaea799,
  entryStoneD: 0x787268,
  binWood: 0x7a5c3f,
  binWoodD: 0x543e29,
  binWoodL: 0x927150,
  post: HV.post,
  iron: HV.iron,
  millet: 0xd4ad42,
  milletL: 0xe3c260,
  milletD: 0xb68f2c,
  milletWall: 0x5c422c,
  sack: 0xbda982,
  sackD: 0x998763,
  sackL: 0xd1bf9b,
  rope: HV.rope,
};

const nightBase = moodFor('night', 'winter', 'clear');

/**
 * 室内图气氛值（照 asm/cui/cx_vault.ts 抄一份）：
 * 占位，美术线会换。
 */
export const GRANARY_PLACEHOLDER_MOOD: Mood = {
  ...nightBase,
  sky: false,
  bg: 0x1e1614,
  fog: 0x2a1d18,
  fogD: 0.015,
  earth: [0x2a2220, 0x2c2422, 0x261f1d],
  mistA: 0,
  hemiSky: 0xb69c84,
  hemiGround: 0x74584c,
  hemiI: 1.55,
  moon: 0xf2d0aa,
  moonI: 1.25,
  key: 0xffb878,
  keyI: 2.6,
  exposure: 1.28,
  bloomT: 1.15,
};

/** 按室内 look 名称取占位气氛（占位，美术线会换） */
export function indoorMoodFor(look: string): Mood {
  void look;
  return { ...GRANARY_PLACEHOLDER_MOOD };
}

/** 室内地面（4D）+ 墙外石台基、院地、车辙与低矮小件（4C，全 ≤ 15 格） */
export function buildGranaryFloorAndYard(c: Ctx, sp: ShapePlan, plan: ArenaPlan) {
  const w = c.w;
  const ix0 = M(sp.box.x0), ix1 = M(sp.box.x1) - 1;
  const iz0 = M(sp.box.z0), iz1 = M(sp.box.z1) - 1;
  const ox0 = ix0 - WALL_T, ox1 = ix1 + WALL_T;
  const oz0 = iz0 - WALL_T, oz1 = iz1 + WALL_T;

  // 1) 墙外夯土院地（东西各 ≥ 18 m、北面 ≥ 16 m 接月光、南面 ≥ 18 m 到画面底，任何镜头不露底板）
  const yX0 = ox0 - 260, yX1 = ox1 + 260;
  const yZ0 = oz0 - 230, yZ1 = oz1 + 260;
  w.box(yX0, -1, yZ0, yX1, -1, yZ1, HV.loess);
  // 宽大柔和的院地夯土分区（非等距条纹，杜绝斑马感）
  w.box(yX0, -1, yZ0, ox0 - 50, -1, oz0 + 40, HV.loessD);
  w.box(ox1 + 56, -1, oz0 - 30, yX1, -1, oz1 - 60, HV.loessD);
  w.box(yX0, -1, oz1 + 90, ox0 + 80, -1, yZ1, HV.loessD);
  w.box(ox1 - 70, -1, oz1 + 110, yX1, -1, yZ1, HV.loessD);
  w.box(ox0 - 40, -1, yZ0, ox1 + 60, -1, oz0 - 95, HV.loessD);
  // 院中宽夯土车道与车辙（南门向外、北门向北、西门向西）
  const entX = M(sp.enter[0]);
  w.box(entX - 30, -1, oz1 + 1, entX + 30, -1, yZ1, HV.track);
  for (const rx of [entX - 18, entX + 16]) {
    w.box(rx, -1, oz1 + 28, rx + 2, -1, yZ1, HV.rut);
  }
  // 磨旧石板带（南门院道）
  for (let z = oz1 + 34; z <= yZ1 - 14; z += 22) {
    w.box(entX - 11, -1, z, entX + 11, -1, z + 13, PL.stoneD);
    w.box(entX - 10, -1, z + 1, entX + 10, -1, z + 12, PL.stone);
  }
  for (const g of plan.gates) {
    if (g.along === 'x' && g.out[1] < 0) {
      // 北门外月光院地（直铺 ≥ 10 m）
      const gx = M(g.x);
      w.box(gx - 34, -1, yZ0, gx + 34, -1, oz0 - 1, HV.track);
      for (const rx of [gx - 18, gx + 16]) w.box(rx, -1, yZ0, rx + 2, -1, oz0 - 28, HV.rut);
    } else if (g.along === 'z' && g.out[0] < 0) {
      // 西门外车辙道
      const gz = M(g.z);
      w.box(yX0, -1, gz - 24, ox0 - 1, -1, gz + 24, HV.track);
      for (const rz of [gz - 14, gz + 12]) w.box(yX0, -1, rz, ox0 - 28, -1, rz + 2, HV.rut);
    }
  }

  // 2) 石台基（往外伸 1 个地图格 = 28 格，高 3 格 y = 0..2）
  const pX0 = ox0 - MAP_CELL_V, pX1 = ox1 + MAP_CELL_V;
  const pZ0 = oz0 - MAP_CELL_V, pZ1 = oz1 + MAP_CELL_V;
  const plinthStrip = (x0: number, z0: number, x1: number, z1: number) => {
    w.box(x0, 0, z0, x1, 1, z1, PL.stoneD);
    w.box(x0, 2, z0, x1, 2, z1, PL.stone);
  };
  // 四条外台基带（不覆盖室内）
  plinthStrip(pX0, pZ0, pX1, oz0 - 1);
  plinthStrip(pX0, oz1 + 1, pX1, pZ1);
  plinthStrip(pX0, oz0, ox0 - 1, oz1);
  plinthStrip(ox1 + 1, oz0, pX1, oz1);
  // 台基外沿亮石压边
  w.box(pX0, 2, pZ0, pX1, 2, pZ0 + 1, PL.stoneL);
  w.box(pX0, 2, pZ1 - 1, pX1, 2, pZ1, PL.stoneL);
  w.box(pX0, 2, pZ0, pX0 + 1, 2, pZ1, PL.stoneL);
  w.box(pX1 - 1, 2, pZ0, pX1, 2, pZ1, PL.stoneL);

  // 门外石台阶（削平并顺级下院地）
  // 南门台阶
  w.box(entX - 24, 0, oz1 + 1, entX + 24, 2, pZ1, null);
  w.box(entX - 24, 0, oz1 + 1, entX + 24, 1, oz1 + 12, PL.stone);
  w.box(entX - 24, 0, oz1 + 13, entX + 24, 0, oz1 + 22, PL.stoneL);
  // 北门与西门台阶
  for (const g of plan.gates) {
    if (g.along === 'x' && g.out[1] < 0) {
      const gx = M(g.x);
      w.box(gx - 22, 0, pZ0, gx + 22, 2, oz0 - 1, null);
      w.box(gx - 22, 0, oz0 - 12, gx + 22, 1, oz0 - 1, PL.stone);
      w.box(gx - 22, 0, oz0 - 22, gx + 22, 0, oz0 - 13, PL.stoneL);
    } else if (g.along === 'z' && g.out[0] < 0) {
      const gz = M(g.z);
      w.box(pX0, 0, gz - 22, ox0 - 1, 2, gz + 22, null);
      w.box(ox0 - 12, 0, gz - 22, ox0 - 1, 1, gz + 22, PL.stone);
      w.box(ox0 - 22, 0, gz - 22, ox0 - 13, 0, gz + 22, PL.stoneL);
    }
  }

  // 3) 室内地面：木地板（横向长条双阶）+ 窖口四周 1 格夯土 + 进门磨亮石板
  for (let z = iz0; z <= iz1; z++) {
    const rowIdx = Math.floor((z - iz0) / 5);
    const localZ = (z - iz0) % 5;
    const baseCol = rowIdx % 2 === 0 ? GRANARY_PAL.plankA : GRANARY_PAL.plankB;
    const col = localZ === 4 ? GRANARY_PAL.plankSeam : baseCol;
    w.box(ix0, -1, z, ix1, -1, z, col);
    // 木板错缝端缝
    if (localZ < 4) {
      const off = (rowIdx * 17) % 36;
      for (let x = ix0 + off; x <= ix1; x += 36) {
        w.set(x, -1, z, GRANARY_PAL.plankSeam);
      }
    }
  }
  // 窖口四周 1 个地图格：踩实的夯土
  const gp = sp.pits.find(p => p.kind === 'grain');
  if (gp) {
    const px0 = Math.max(ix0, M(gp.x0) - MAP_CELL_V);
    const px1 = Math.min(ix1, M(gp.x1) - 1 + MAP_CELL_V);
    const pz0 = Math.max(iz0, M(gp.z0) - MAP_CELL_V);
    const pz1 = Math.min(iz1, M(gp.z1) - 1 + MAP_CELL_V);
    w.box(px0, -1, pz0, px1, -1, pz1, GRANARY_PAL.earthFloor);
    // 夯土区外框暗边 2 格
    w.box(px0, -1, pz0, px1, -1, pz0 + 1, GRANARY_PAL.earthFloorD);
    w.box(px0, -1, pz1 - 1, px1, -1, pz1, GRANARY_PAL.earthFloorD);
    w.box(px0, -1, pz0, px0 + 1, -1, pz1, GRANARY_PAL.earthFloorD);
    w.box(px1 - 1, -1, pz0, px1, -1, pz1, GRANARY_PAL.earthFloorD);
  }
  // 进门处磨亮石板（南门正内侧 2.8 × 2.4 m）
  const sx0 = entX - 20, sx1 = entX + 20, sz0 = iz1 - 34, sz1 = iz1;
  w.box(sx0, -1, sz0, sx1, -1, sz1, GRANARY_PAL.entryStone);
  w.box(sx0 + 2, -1, sz0 + 2, sx1 - 2, -1, sz1 - 2, GRANARY_PAL.entryStoneL);
  w.box(sx0, -1, sz0, sx1, -1, sz0, GRANARY_PAL.entryStoneD);
  w.box(sx0, -1, sz0, sx0, -1, sz1, GRANARY_PAL.entryStoneD);
  w.box(sx1, -1, sz0, sx1, -1, sz1, GRANARY_PAL.entryStoneD);

  // 4) 墙外零星小件（全部严格 ≤ 15 格，无一整片空白平板）
  buildExteriorYardProps(w, pX0, pX1, pZ0, pZ1, ox0, ox1, oz0, oz1, entX);
}

/** 矮粮袋堆辅助（宽 w×d，高 ≤ 10 格，严格横平竖直） */
function putSackPile(w: VoxWorld, cx: number, cz: number, layers: number, baseY = 0) {
  const lay = Math.min(3, Math.max(1, layers));
  for (let l = 0; l < lay; l++) {
    const shrink = l * 2;
    const y0 = baseY + l * 3;
    const y1 = y0 + 2;
    const hw = 9 - shrink, hd = 6 - Math.min(2, l);
    w.box(cx - hw, y0, cz - hd, cx + hw, y1, cz + hd, l % 2 === 0 ? GRANARY_PAL.sack : GRANARY_PAL.sackD);
    w.box(cx - hw, y1, cz - hd, cx + hw, y1, cz + hd, GRANARY_PAL.sackL);
    // 麻袋口捆绳与袋间分缝
    w.box(cx, y0, cz - hd, cx, y1, cz + hd, GRANARY_PAL.sackD);
    for (const rx of [cx - hw + 2, cx + hw - 2]) {
      w.box(rx, y0, cz - hd, rx, y1, cz + hd, GRANARY_PAL.rope);
    }
  }
}

/** 墙外一辆装袋粮车（高 13 格 ≤ 15 格） */
function putGrainCart(w: VoxWorld, cx: number, cz: number, alongX = true) {
  const put = (a0: number, y0: number, b0: number, a1: number, y1: number, b1: number, col: number) => {
    if (alongX) w.box(cx + a0, y0, cz + b0, cx + a1, y1, cz + b1, col);
    else w.box(cx + b0, y0, cz + a0, cx + b1, y1, cz + a1, col);
  };
  // 两侧木轮（实心八角方轮，高 0..9）
  for (const s of [-1, 1]) {
    const bz0 = s < 0 ? -11 : 9, bz1 = s < 0 ? -9 : 11;
    put(-4, 0, bz0, 4, 9, bz1, HV.woodD);
    put(-5, 2, bz0, 5, 7, bz1, HV.woodD);
    put(-2, 3, bz0, 2, 6, bz1, HV.wood);
    put(-1, 4, bz0 - s, 1, 5, bz1 + s, HV.iron);
  }
  // 车轴与车厢底板（y = 4..6）
  put(-1, 4, -10, 1, 5, 10, HV.post);
  put(-15, 5, -8, 15, 6, 8, HV.wood);
  // 车帮护栏（y = 7..10）
  put(-15, 7, -8, 15, 10, -7, HV.woodD);
  put(-15, 7, 7, 15, 10, 8, HV.woodD);
  put(-15, 7, -8, -14, 10, 8, HV.woodD);
  put(14, 7, -8, 15, 10, 8, HV.woodD);
  // 车辕（向 +a 伸出，落地）
  for (const s of [-6, 6]) {
    put(16, 4, s, 26, 5, s + 1, HV.woodD);
    put(25, 0, s, 26, 4, s + 1, HV.woodD);
  }
  // 车上码着两层麻袋（最高 y = 13 <= 15）
  put(-12, 7, -6, 12, 10, 6, GRANARY_PAL.sack);
  put(-10, 11, -5, 8, 13, 5, GRANARY_PAL.sackL);
  put(-2, 7, -6, -2, 13, 6, GRANARY_PAL.rope);
  put(6, 7, -6, 6, 10, 6, GRANARY_PAL.rope);
}

/** 墙外院地低矮物件（全部 ≤ 15 格） */
function buildExteriorYardProps(
  w: VoxWorld,
  pX0: number, pX1: number, pZ0: number, pZ1: number,
  _ox0: number, _ox1: number, _oz0: number, _oz1: number,
  entX: number,
) {
  // 西院（西墙台基外，shell_wall_w & shell_out 可见）
  putGrainCart(w, pX0 - 44, 52, false);
  putSackPile(w, pX0 - 38, -108, 3);
  putSackPile(w, pX0 - 62, -92, 2);
  putSackPile(w, pX0 - 24, 122, 2);
  // 西院石拴马墩与木托盘
  w.box(pX0 - 26, 0, -34, pX0 - 22, 7, -30, PL.stoneD);
  w.box(pX0 - 26, 8, -34, pX0 - 22, 8, -30, PL.stoneL);
  w.box(pX0 - 50, 0, 10, pX0 - 30, 2, 28, HV.woodD);
  w.box(pX0 - 48, 3, 12, pX0 - 32, 6, 24, GRANARY_PAL.sack);

  // 东院（东墙台基外，shell_wall_e & shell_out 可见，不与西院镜像）
  putSackPile(w, pX1 + 36, -64, 3);
  putSackPile(w, pX1 + 58, -48, 2);
  putGrainCart(w, pX1 + 48, 86, true);
  // 东院木箱与柴垛（高 9 格）
  w.box(pX1 + 24, 0, 12, pX1 + 38, 8, 26, HV.wood);
  w.box(pX1 + 24, 8, 12, pX1 + 38, 8, 26, HV.woodL);
  w.box(pX1 + 40, 0, 16, pX1 + 52, 6, 28, HV.woodD);
  w.box(pX1 + 22, 0, -124, pX1 + 42, 4, -108, HV.straw);

  // 南院（南墙台基外到画面底，shell_south / shell_fight_s / shell_out 可见）
  putSackPile(w, entX - 78, pZ1 + 32, 2);
  putSackPile(w, entX - 102, pZ1 + 48, 3);
  putSackPile(w, entX + 86, pZ1 + 36, 2);
  // 南院东侧一只矮木斗 + 木箱（高 9 格）
  w.box(entX + 58, 0, pZ1 + 26, entX + 70, 7, pZ1 + 38, HV.wood);
  w.box(entX + 60, 7, pZ1 + 28, entX + 68, 7, pZ1 + 36, GRANARY_PAL.millet);
  // 南院石墩（立在南门道两侧）
  for (const bx of [entX - 36, entX + 34]) {
    w.box(bx - 2, 0, pZ1 + 14, bx + 2, 7, pZ1 + 18, PL.stoneD);
    w.box(bx - 2, 8, pZ1 + 14, bx + 2, 8, pZ1 + 18, PL.stoneL);
  }
  // 南院西侧远处一辆卸货小车（高 12 格）
  putGrainCart(w, entX - 134, pZ1 + 72, true);

  // 北院（北门外两侧远端，门前中道留足 ≥ 10 m 空地承接月光）
  putSackPile(w, pX0 + 40, pZ0 - 36, 2);
  putSackPile(w, pX1 - 46, pZ0 - 42, 2);
  w.box(pX0 + 18, 0, pZ0 - 20, pX0 + 82, 5, pZ0 - 16, HV.woodD);
  w.box(pX1 - 84, 0, pZ0 - 20, pX1 - 20, 5, pZ0 - 16, HV.woodD);
}

/** 4D 粮窖（'grain' 坑）：四周 3 格宽×3 格高木板窖沿 + 竖木板窖壁 + 低 5 格粟米面 + 靠南沿两处铲低凹口 */
export function buildGrainPit(c: Ctx, p: Rect) {
  const w = c.w;
  const X0 = M(p.x0), X1 = M(p.x1) - 1;
  const Z0 = M(p.z0), Z1 = M(p.z1) - 1;
  // 1) 挖空地坪到 y = -6，铺深色窖底
  w.box(X0, -6, Z0, X1, -1, Z1, null);
  w.box(X0, -7, Z0, X1, -7, Z1, GRANARY_PAL.milletWall);

  // 2) 竖木板窖壁（沿坑内侧 1 格，y = -6..-1）
  for (let x = X0; x <= X1; x++) {
    const col = ((x - X0) % 4 === 0) ? GRANARY_PAL.binWoodD : GRANARY_PAL.milletWall;
    w.box(x, -6, Z0, x, -1, Z0, col);
    w.box(x, -6, Z1, x, -1, Z1, col);
  }
  for (let z = Z0; z <= Z1; z++) {
    const col = ((z - Z0) % 4 === 0) ? GRANARY_PAL.binWoodD : GRANARY_PAL.milletWall;
    w.box(X0, -6, z, X0, -1, z, col);
    w.box(X1, -6, z, X1, -1, z, col);
  }

  // 3) 粟米粮面：主体低 5 格（y = -5），上面做几块大的缓台阶（铲过的痕迹），绝不逐格随机
  w.box(X0 + 1, -6, Z0 + 1, X1 - 1, -5, Z1 - 1, GRANARY_PAL.millet);
  // 中北部略堆高 1–2 格的宽缓台（粟米堆向北、向中心略厚）
  w.box(X0 + 10, -4, Z0 + 8, X1 - 10, -4, Z1 - 24, GRANARY_PAL.milletL);
  w.box(X0 + 26, -3, Z0 + 14, X1 - 28, -3, Z0 + 46, GRANARY_PAL.milletL);
  // 东侧略高一块缓坡台（不对称）
  w.box(X1 - 44, -4, Z0 + 28, X1 - 8, -4, Z1 - 16, GRANARY_PAL.millet);
  // 靠南沿两处被铲低的凹口（正对第 9 行第 6、8 列的两个铲粮兵！）
  const spanX = X1 - X0 + 1;
  const scoop1X = X0 + Math.round(spanX * 0.30); // col ~6.5
  const scoop2X = X0 + Math.round(spanX * 0.70); // col ~8.5
  for (const sx of [scoop1X, scoop2X]) {
    // 凹口下沉到 y = -6（比主粮面再低 1 格），宽 22 格、深 18 格
    w.box(sx - 11, -5, Z1 - 18, sx + 11, -3, Z1 - 2, null);
    w.box(sx - 11, -6, Z1 - 18, sx + 11, -6, Z1 - 2, GRANARY_PAL.milletD);
    // 凹口旁被铲出来堆高的小埂（1 格高）
    w.box(sx - 14, -4, Z1 - 14, sx - 12, -4, Z1 - 4, GRANARY_PAL.milletL);
  }

  // 4) 窖口一圈木板沿（高 3 格 y = 0..2、宽 3 格向外贴着窖边，脚能踩上去，配合 bumps）
  const rim = (rx0: number, rz0: number, rx1: number, rz1: number) => {
    w.box(rx0, 0, rz0, rx1, 1, rz1, GRANARY_PAL.binWoodD);
    w.box(rx0, 2, rz0, rx1, 2, rz1, GRANARY_PAL.binWood);
    // 内缘亮棱
  };
  rim(X0 - 3, Z0 - 3, X1 + 3, Z0 - 1);
  rim(X0 - 3, Z1 + 1, X1 + 3, Z1 + 3);
  rim(X0 - 3, Z0, X0 - 1, Z1);
  rim(X1 + 1, Z0, X1 + 3, Z1);
  // 窖沿顶面横板接缝与木钉（每 14 格一道缝）
  for (let x = X0; x <= X1; x += 14) {
    w.box(x, 2, Z0 - 3, x, 2, Z0 - 1, GRANARY_PAL.plankSeam);
    w.box(x, 2, Z1 + 1, x, 2, Z1 + 3, GRANARY_PAL.plankSeam);
  }
  for (let z = Z0; z <= Z1; z += 14) {
    w.box(X0 - 3, 2, z, X0 - 1, 2, z, GRANARY_PAL.plankSeam);
    w.box(X1 + 1, 2, z, X1 + 3, 2, z, GRANARY_PAL.plankSeam);
  }
}

/** 4D 室内 `#` 实心大件：贴墙板仓（高到 3.5 m，西门南边第 5–7 行敞口矮仓 ≤ 1.05 m）+ 第 12–13 行两头矮粮袋堆（≤ 1.05 m） */
export function buildGranaryInfill(c: Ctx, rc: Rect, sp: ShapePlan, idx: number) {
  const w = c.w;
  const X0 = M(rc.x0), X1 = M(rc.x1) - 1;
  const Z0 = M(rc.z0), Z1 = M(rc.z1) - 1;
  const row0 = Math.round((rc.z0 - sp.box.z0) / MAP_CELL);
  const row1 = Math.round((rc.z1 - sp.box.z0) / MAP_CELL) - 1;
  const col0 = Math.round((rc.x0 - sp.box.x0) / MAP_CELL);
  const col1 = Math.round((rc.x1 - sp.box.x0) / MAP_CELL) - 1;
  const maxCol = Math.round((sp.box.x1 - sp.box.x0) / MAP_CELL) - 1;

  // 情况 A：第 12–13 行两头（靠南墙）→ 不高过 1.05 m（15 格）的粮袋堆
  if (row0 >= 12) {
    buildSouthSackBlock(w, X0, Z0, X1, Z1);
    return;
  }

  // 情况 B：第 0 列、第 5–11 行（包含西门第 4 行南边的第 5–7 行！）
  // 西门南边那三格（第 5–7 行）只做到 1.05 m（15 格）高的敞口矮仓、露出金黄粟米面，别把门挡死；
  // 其余贴墙板仓高到檐口 3.50 m（49 格）
  if (col0 === 0 && col1 === 0 && row0 <= 7 && row1 >= 5) {
    // 把矩形沿 row 5..7 切出来单独做 1.05 m 敞口矮仓，超出 row 7 的行（row 8..11）仍做通高板仓
    const lowZ0 = Math.max(Z0, M(sp.box.z0 + 5 * MAP_CELL));
    const lowZ1 = Math.min(Z1, M(sp.box.z0 + 8 * MAP_CELL) - 1);
    buildLowOpenBin(w, X0, lowZ0, X1, lowZ1, 'east');
    if (Z0 < lowZ0) buildTallPlankBin(w, X0, Z0, X1, lowZ0 - 1, 'east', idx);
    if (Z1 > lowZ1) buildTallPlankBin(w, X0, lowZ1 + 1, X1, Z1, 'east', idx + 1);
    return;
  }

  // 其余所有贴墙 `#`（第 0 行两头角仓、第 0 列北段、第 14 列整排）：高到檐口 3.5 m 的板仓
  const face: 'east' | 'west' | 'south' =
    row0 === 0 && col1 - col0 >= 1 ? 'south' : col0 === 0 ? 'east' : col1 === maxCol ? 'west' : 'south';
  buildTallPlankBin(w, X0, Z0, X1, Z1, face, idx);
}

/** 贴墙通高板仓（y = 0..49 = 3.50 m）：横木板 + 立柱 + 抽板闸口 + 部分闸口漏出粟米小堆 */
function buildTallPlankBin(w: VoxWorld, X0: number, Z0: number, X1: number, Z1: number, face: 'east' | 'west' | 'south', idx: number) {
  const H = 49; // 3.50 m 檐口
  // 底座石垫（y = 0..2）
  w.box(X0, 0, Z0, X1, 2, Z1, PL.stoneD);
  // 主体木板仓（y = 3..H）
  w.box(X0, 3, Z0, X1, H, Z1, GRANARY_PAL.binWood);
  // 朝屋里一面的横木板缝（每 5 格一道深缝）与竖向结构木柱（每 1 个地图格一根）
  for (let y = 7; y <= H - 2; y += 5) {
    if (face === 'east') w.box(X1, y, Z0, X1, y, Z1, GRANARY_PAL.binWoodD);
    else if (face === 'west') w.box(X0, y, Z0, X0, y, Z1, GRANARY_PAL.binWoodD);
    else w.box(X0, y, Z1, X1, y, Z1, GRANARY_PAL.binWoodD);
  }
  // 顶沿封边梁（y = H-1..H）
  w.box(X0, H - 1, Z0, X1, H, Z1, GRANARY_PAL.binWoodD);

  if (face === 'east' || face === 'west') {
    const fx = face === 'east' ? X1 : X0;
    const out = face === 'east' ? 1 : -1;
    // 每格一根立柱框
    for (let z = Z0; z <= Z1; z += MAP_CELL_V) {
      w.box(fx - 1, 3, z, fx + (out > 0 ? 0 : 0), H, Math.min(Z1, z + 2), GRANARY_PAL.post);
    }
    w.box(fx, 3, Z1 - 2, fx, H, Z1, GRANARY_PAL.post);
    // 每格一个抽板闸口（y = 4..16，宽 10 格）；间隔开启露出粟米与小堆
    const nBins = Math.max(1, Math.round((Z1 - Z0 + 1) / MAP_CELL_V));
    for (let b = 0; b < nBins; b++) {
      const zc = Z0 + b * MAP_CELL_V + Math.floor(MAP_CELL_V * 0.5);
      if (zc - 6 < Z0 + 2 || zc + 6 > Z1 - 2) continue;
      // 闸口木框
      w.box(fx, 3, zc - 6, fx, 17, zc - 5, GRANARY_PAL.post);
      w.box(fx, 3, zc + 5, fx, 17, zc + 6, GRANARY_PAL.post);
      w.box(fx, 16, zc - 6, fx, 17, zc + 6, GRANARY_PAL.post);
      const open = (b + idx) % 2 === 0;
      if (open) {
        // 抽板拉起一半，露出金黄粟米，并在口前漏出一小堆（仅凸 2 格不占走道）
        w.box(fx, 10, zc - 4, fx, 15, zc + 4, GRANARY_PAL.binWoodL);
        w.box(fx, 3, zc - 4, fx, 9, zc + 4, GRANARY_PAL.millet);
        w.box(fx + out, 0, zc - 4, fx + out * 2, 2, zc + 4, GRANARY_PAL.milletL);
        w.box(fx + out, 3, zc - 3, fx + out, 4, zc + 3, GRANARY_PAL.millet);
      } else {
        // 关着的抽板 + 铁拉环
        w.box(fx, 3, zc - 4, fx, 15, zc + 4, GRANARY_PAL.binWoodL);
        w.box(fx, 9, zc - 1, fx, 10, zc + 1, GRANARY_PAL.iron);
      }
    }
  } else {
    // 朝南的墙角板仓
    for (let x = X0; x <= X1; x += MAP_CELL_V) {
      w.box(x, 3, Z1 - 1, Math.min(X1, x + 2), H, Z1, GRANARY_PAL.post);
    }
    w.box(X1 - 2, 3, Z1 - 1, X1, H, Z1, GRANARY_PAL.post);
    const xc = Math.floor((X0 + X1) * 0.5);
    if (xc - 6 > X0 + 2 && xc + 6 < X1 - 2) {
      w.box(xc - 6, 3, Z1, xc - 5, 17, Z1, GRANARY_PAL.post);
      w.box(xc + 5, 3, Z1, xc + 6, 17, Z1, GRANARY_PAL.post);
      w.box(xc - 6, 16, Z1, xc + 6, 17, Z1, GRANARY_PAL.post);
      w.box(xc - 4, 3, Z1, xc + 4, 15, Z1, GRANARY_PAL.binWoodL);
      w.box(xc - 1, 9, Z1, xc + 1, 10, Z1, GRANARY_PAL.iron);
    }
  }
}

/** 西门南边第 5–7 行的敞口矮仓（高 1.05 m = 15 格，露出金黄粟米面，绝不挡门） */
function buildLowOpenBin(w: VoxWorld, X0: number, Z0: number, X1: number, Z1: number, face: 'east' | 'west') {
  const H = 14; // y = 0..14 -> 15 格 = 1.05 m
  // 四周矮板仓壁（厚 3 格）
  w.box(X0, 0, Z0, X1, 2, Z1, PL.stoneD);
  w.box(X0, 3, Z0, X1, H, Z1, GRANARY_PAL.binWood);
  // 掏出中间露出满满的金黄粟米面（y = 11..13）
  const inX0 = X0 + 3, inX1 = X1 - 3, inZ0 = Z0 + 3, inZ1 = Z1 - 3;
  if (inX1 >= inX0 && inZ1 >= inZ0) {
    w.box(inX0, 11, inZ0, inX1, H, inZ1, null);
    w.box(inX0, 10, inZ0, inX1, 12, inZ1, GRANARY_PAL.millet);
    w.box(inX0 + 3, 13, inZ0 + 6, inX1 - 3, 13, inZ1 - 6, GRANARY_PAL.milletL);
  }
  // 朝屋里一面的横木板缝与竖柱
  const fx = face === 'east' ? X1 : X0;
  for (const y of [6, 10, 14]) w.box(fx, y, Z0, fx, y, Z1, GRANARY_PAL.binWoodD);
  for (let z = Z0; z <= Z1; z += MAP_CELL_V) {
    w.box(fx - 1, 3, z, fx, H, Math.min(Z1, z + 2), GRANARY_PAL.post);
  }
  w.box(fx - 1, 3, Z1 - 2, fx, H, Z1, GRANARY_PAL.post);
}

/** 第 12–13 行两头的矮粮袋堆（三四层麻袋，严格 ≤ 15 格 = 1.05 m，横平竖直） */
function buildSouthSackBlock(w: VoxWorld, X0: number, Z0: number, X1: number, Z1: number) {
  // 木垫板（y = 0..1）
  w.box(X0 + 1, 0, Z0 + 1, X1 - 1, 1, Z1 - 1, GRANARY_PAL.binWoodD);
  // 三层整码的麻袋（y = 2..13，最高 14 格 < 1.05 m）
  const cols = Math.max(1, Math.round((X1 - X0 + 1) / 14));
  const rows = Math.max(1, Math.round((Z1 - Z0 + 1) / 14));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bx0 = X0 + 2 + c * 14;
      const bx1 = Math.min(X1 - 2, bx0 + 11);
      const bz0 = Z0 + 2 + r * 14;
      const bz1 = Math.min(Z1 - 2, bz0 + 11);
      if (bx1 - bx0 < 4 || bz1 - bz0 < 4) continue;
      // 底层
      w.box(bx0, 2, bz0, bx1, 5, bz1, (r + c) % 2 === 0 ? GRANARY_PAL.sack : GRANARY_PAL.sackD);
      w.box(bx0, 5, bz0, bx1, 5, bz1, GRANARY_PAL.sackL);
      // 中层（错半格或微收 1 格）
      w.box(bx0 + 1, 6, bz0 + 1, bx1 - 1, 9, bz1 - 1, (r + c) % 2 === 0 ? GRANARY_PAL.sackD : GRANARY_PAL.sack);
      w.box(bx0 + 1, 9, bz0 + 1, bx1 - 1, 9, bz1 - 1, GRANARY_PAL.sackL);
      // 顶层（部分叠到第 3 层 y = 10..13，做出错落层次但不超 14 格）
      if ((r + c) % 2 === 0) {
        w.box(bx0 + 2, 10, bz0 + 2, bx1 - 2, 13, bz1 - 2, GRANARY_PAL.sack);
        w.box(bx0 + 2, 13, bz0 + 2, bx1 - 2, 13, bz1 - 2, GRANARY_PAL.sackL);
      }
      // 捆袋麻绳
      const mx = Math.floor((bx0 + bx1) * 0.5);
      w.box(mx, 2, bz0, mx, 9, bz1, GRANARY_PAL.rope);
    }
  }
}

/** 4D 靠北墙立两架上板仓的木梯（贴北墙、仅凸 2 格不占可走格） */
export function buildGranaryNorthLadders(c: Ctx, sp: ShapePlan) {
  const w = c.w;
  const iz0 = M(sp.box.z0);
  // 放在北墙第 3.5 列与第 11.2 列（避开第 9 列北门与两头 ### 板仓）
  for (const col of [3.5, 11.2]) {
    const cx = M(sp.box.x0 + col * MAP_CELL);
    const lz0 = iz0, lz1 = iz0 + 1;
    // 两根竖梯杆（高 44 格 ≈ 3.08 m，斜贴北墙但体素竖直）
    w.box(cx - 5, 0, lz0, cx - 4, 44, lz1, GRANARY_PAL.post);
    w.box(cx + 4, 0, lz0, cx + 5, 44, lz1, GRANARY_PAL.post);
    // 每 5 格一根横踏棍
    for (let y = 4; y <= 41; y += 5) {
      w.box(cx - 4, y, lz1, cx + 4, y, lz1, GRANARY_PAL.binWoodL);
    }
  }
}

// ------------------------------------------------------------------ 4D 粮仓四种不重样矮掩体（均 ≤ 1.05 m = 15 格）

/** 1) 量粮大斗（dou）：方木大斗 + 铁角包边 + 满斗粟米 + 平粮木刮板 */
export function coverGranaryDou(bx: CoverBox) {
  bx(-8, 0, -8, 8, 2, 8, GRANARY_PAL.post);
  bx(-7, 3, -7, 7, 11, 7, GRANARY_PAL.binWood);
  bx(-8, 11, -8, 8, 12, 8, GRANARY_PAL.binWoodD);
  // 铁角包边
  for (const sx of [-8, 7]) for (const sz of [-8, 7]) bx(sx, 3, sz, sx + 1, 12, sz + 1, GRANARY_PAL.iron);
  // 满斗金黄粟米 + 横架刮粮木尺
  bx(-6, 11, -6, 6, 13, 6, GRANARY_PAL.millet);
  bx(-4, 14, -4, 4, 14, 4, GRANARY_PAL.milletL);
  bx(-9, 13, -1, 9, 13, 1, GRANARY_PAL.binWoodL);
}

/** 2) 矮木柜（cabinet）：带抽屉/对开门与铜拉手的账房量粮矮柜（高 14 格） */
export function coverGranaryCabinet(bx: CoverBox) {
  // 四脚与底框
  for (const sx of [-11, 9]) for (const sz of [-6, 4]) bx(sx, 0, sz, sx + 2, 2, sz + 2, GRANARY_PAL.post);
  bx(-11, 2, -6, 11, 12, 6, GRANARY_PAL.binWoodD);
  bx(-10, 3, -5, 10, 11, 6, GRANARY_PAL.binWood);
  // 正面对开门分缝与两枚铁/铜扣
  bx(0, 3, 6, 0, 11, 6, GRANARY_PAL.post);
  bx(-3, 7, 6, -2, 8, 6, GRANARY_PAL.iron);
  bx(2, 7, 6, 3, 8, 6, GRANARY_PAL.iron);
  // 宽台面（y = 13..14）+ 一摞账簿与算盘
  bx(-12, 13, -7, 12, 13, 7, GRANARY_PAL.binWoodL);
  bx(-9, 14, -3, -2, 14, 3, GRANARY_PAL.sackL);
  bx(3, 14, -2, 9, 14, 4, GRANARY_PAL.post);
}

/** 3) 簸箕压木箱（winnowBox）：坚实木货箱上叠放一摞宽沿竹簸箕（高 14 格） */
export function coverGranaryWinnowBox(bx: CoverBox) {
  // 下层木箱（y = 0..9）
  bx(-9, 0, -7, 9, 9, 7, GRANARY_PAL.binWood);
  bx(-9, 0, -7, 9, 1, 7, GRANARY_PAL.binWoodD);
  bx(-9, 9, -7, 9, 9, 7, GRANARY_PAL.binWoodD);
  for (const sx of [-9, 8]) bx(sx, 0, -7, sx + 1, 9, 7, GRANARY_PAL.post);
  bx(-9, 4, -7, 9, 5, 7, GRANARY_PAL.binWoodD);
  // 上层叠两只浅宽竹簸箕（y = 10..14）
  bx(-10, 10, -8, 10, 11, 8, HV.strawD);
  bx(-9, 11, -7, 9, 11, 7, HV.straw);
  bx(-8, 12, -6, 8, 13, 6, HV.strawL);
  bx(-6, 13, -4, 6, 13, 4, GRANARY_PAL.millet);
  // 簸箕后沿微翘（y = 14）
  bx(-8, 14, -6, 8, 14, -5, HV.strawD);
}

/** 4) 翻倒的独轮粮车（barrow）：侧翻独轮木推车 + 倾洒出来的粟米与麻袋（高 13 格） */
export function coverGranaryBarrow(bx: CoverBox) {
  // 侧躺的木车架（沿 x 轴）
  bx(-12, 0, -5, 8, 7, 5, GRANARY_PAL.binWood);
  bx(-12, 0, -5, 8, 2, 5, GRANARY_PAL.binWoodD);
  // 朝上的单木轮（居中偏前，y = 4..12）
  bx(-5, 4, -6, 3, 12, -4, GRANARY_PAL.post);
  bx(-4, 5, -6, 2, 11, -4, GRANARY_PAL.binWoodD);
  bx(-2, 7, -7, 0, 9, -3, GRANARY_PAL.iron);
  // 两根伸出的木把手
  bx(9, 1, -4, 15, 2, -3, GRANARY_PAL.post);
  bx(9, 4, 3, 15, 5, 4, GRANARY_PAL.post);
  // 翻出来的麻袋与一小片洒落粟米
  bx(-13, 0, 3, -3, 5, 8, GRANARY_PAL.sack);
  bx(-12, 5, 4, -4, 5, 7, GRANARY_PAL.sackL);
  bx(-2, 0, 4, 7, 1, 8, GRANARY_PAL.millet);
  bx(0, 2, 5, 5, 2, 7, GRANARY_PAL.milletL);
}
