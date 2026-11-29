// 北出官道（第二入口 · 四大全新地貌）体素建筑套件：
//   北一 · 荒驿官道 / 捉夫囚营（nr1_post / nr1_yard）：秋暮塞北夯土官驿、烽火土墩、捉夫囚笼、拒马桩、猩红捉夫令旗
//   北二 · 毒雾药谷 / 百草丹炉台（nr2_mire / nr2_kiln）：青灰毒石、碧绿毒沼、青铜三足炼丹炉（冒绿烟）、晾药竹棚、试药陶缸
//   北三 · 铁甲军寨 / 虎贲点将台（nr3_camp / nr3_forge）：黑铁演武石坪、虎贲金纹大纛、寒山百辟刀兵架、重甲战鼓楼、铁拒马
//   北四 · 函谷雪关 / 函谷玄台大棋盘（nr4_pass / nr4_board）：黑曜雄关城堞、黑白大理石巨型围棋大坪、黑白巨石棋子柱、鎏金铜鹤灯
import { CELL } from '../../bestiary/kit';
import { M, PLAY, hash } from '../../scenes/props';
import type { Ctx } from '../../scenes/stage';
import type { Layout, Place, Rect } from '../types';
import type { ShapePlan } from '../roomShape';

export type BoxFn = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number | null, glow?: number) => void;

export const NR = {
  // 北一 荒驿官道（塞北苍黄秋土 + 官军黑铁红旗）
  ochre: 0x9b8258, ochreD: 0x7a6440, ochreL: 0xb69c70,
  earthW: 0x8e7754, earthD: 0x6a573c,
  postWood: 0x5c3e26, postWoodD: 0x3e2818, postWoodL: 0x7c5838,
  flagRed: 0xa42822, flagRedL: 0xcc3a2e, flagRedD: 0x6e1814,
  // 北二 毒雾药谷（阴冷墨绿青石 + 荧光碧毒）
  mireStone: 0x3b4942, mireStoneD: 0x29342f, mireStoneL: 0x52645b,
  bronze: 0x4e6656, bronzeD: 0x324438, bronzeL: 0x72927c,
  venom: 0x2cb458, venomL: 0x66ef88, venomD: 0x165e2e,
  bamboo: 0x6a7848, bambooD: 0x485230,
  // 北三 铁甲军寨（沉铁玄石 + 虎贲鎏金）
  ironStone: 0x434650, ironStoneD: 0x2f323b, ironStoneL: 0x5a5e6b,
  iron: 0x383c46, ironL: 0x646b7a, ironD: 0x22252d,
  gold: 0xd8a83c, goldD: 0x9c7222, goldL: 0xf4cc68,
  steel: 0xd2dae6,
  // 北四 函谷玄台（黑曜城石 + 汉白玉 + 寒雪）
  obs: 0x252730, obsL: 0x3b3e4c, obsD: 0x161820,
  marble: 0xc9d0da, marbleD: 0x9ea7b4, marbleL: 0xe6ecf4,
  snow: 0xdce4ee, snowD: 0xb2becd,
  fire: 0xffa842, fireL: 0xffdf88,
};

export function makeFrame(w: Ctx['w'], wx: number, wz: number): BoxFn {
  const ox = M(wx), oz = M(wz);
  return (x0, y0, z0, x1, y1, z1, col, glow = 0) => {
    w.box(ox + Math.min(x0, x1), Math.min(y0, y1), oz + Math.min(z0, z1),
      ox + Math.max(x0, x1), Math.max(y0, y1), oz + Math.max(z0, z1), col, glow);
  };
}

export function clearRect(w: Ctx['w'], q: Rect) {
  const X0 = M(q.x0), Z0 = M(q.z0), X1 = M(q.x1) - 1, Z1 = M(q.z1) - 1;
  w.box(X0, 0, Z0, X1, 46, Z1, null);
}

/** Paint flat arena & outer ground voxels cleanly */
export function paintGround(c: Ctx, fn: (X: number, Z: number, x: number, z: number) => number) {
  const x0 = M(PLAY.x0 - 16), x1 = M(PLAY.x1 + 16), z0 = M(PLAY.z0 - 16), z1 = M(PLAY.z1 + 14);
  for (let X = x0; X <= x1; X++) {
    const x = X * CELL;
    for (let Z = z0; Z <= z1; Z++) {
      c.w.set(X, -1, Z, fn(X, Z, x, Z * CELL));
    }
  }
}

export function flagstone(X: number, Z: number, sx: number, sz: number, main: number, seam: number, alt?: number): number {
  const bx = Math.floor(X / sx), bz = Math.floor(Z / sz);
  const ox = ((X % sx) + sx) % sx, oz = ((Z % sz) + sz) % sz;
  if (ox === 0 || oz === 0) return seam;
  if (alt != null && ((bx + bz) & 1) === 1) return alt;
  return main;
}

// ------------------------------------------------------------------ 北一：荒驿官道建筑件
/** 捉夫囚车木笼 */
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
}

/** 塞北烽火土墩与官军箭亭 */
export function buildBeaconTower(c: Ctx, B: BoxFn, x: number, z: number, wx: number, wz: number, lit = true) {
  B(x - 16, 0, z - 16, x + 16, 12, z + 16, NR.earthW);
  B(x - 16, 0, z - 16, x + 16, 3, z + 16, NR.earthD);
  B(x - 13, 13, z - 13, x + 13, 28, z + 13, NR.ochre);
  B(x - 14, 29, z - 14, x + 14, 30, z + 14, NR.postWoodD);
  // 垛口与火盆
  for (const dx of [-13, -5, 3, 11]) {
    B(x + dx, 31, z + 12, x + dx + 3, 35, z + 14, NR.earthW);
    B(x + dx, 31, z - 14, x + dx + 3, 35, z - 12, NR.earthW);
  }
  B(x - 5, 31, z - 5, x + 5, 34, z + 5, NR.ironD);
  if (lit) {
    B(x - 4, 35, z - 4, x + 4, 37, z + 4, NR.fire, 1);
    B(x - 2, 38, z - 2, x + 2, 40, z + 2, NR.fireL, 1);
    c.light([wx + x * CELL, 41 * CELL, wz + z * CELL], 0xff9a3e, 3.6, 10.5);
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

// ------------------------------------------------------------------ 北二：毒雾药谷建筑件
/** 青铜三足炼丹毒炉（冒荧光碧毒火焰与绿烟） */
export function buildAlchemyCauldron(c: Ctx, B: BoxFn, x: number, z: number, wx: number, wz: number, big = false) {
  const r = big ? 13 : 8;
  const h = big ? 28 : 19;
  // 石基座 + 三足
  B(x - r - 2, 0, z - r - 2, x + r + 2, 3, z + r + 2, NR.mireStoneD);
  B(x - r, 4, z - r, x - r + 3, 10, z - r + 3, NR.bronzeD);
  B(x + r - 3, 4, z - r, x + r, 10, z - r + 3, NR.bronzeD);
  B(x - 2, 4, z + r - 3, x + 2, 10, z + r, NR.bronzeD);
  // 炉腹与青铜耳环
  B(x - r, 9, z - r, x + r, h, z + r, NR.bronze);
  B(x - r + 1, 13, z - r - 1, x + r - 1, 15, z + r + 1, NR.bronzeL);
  B(x - r - 2, h - 4, z - 2, x - r - 1, h + 3, z + 2, NR.bronzeL);
  B(x + r + 1, h - 4, z - 2, x + r + 2, h + 3, z + 2, NR.bronzeL);
  // 碧绿沸腾毒液炉口
  B(x - r + 2, h + 1, z - r + 2, x + r - 2, h + 2, z + r - 2, NR.venom, 1);
  B(x - Math.floor(r * 0.55), h + 3, z - Math.floor(r * 0.55), x + Math.floor(r * 0.55), h + 4, z + Math.floor(r * 0.55), NR.venomL, 1);
  const lx = wx + x * CELL, lz = wz + z * CELL;
  c.light([lx, (h + 7) * CELL, lz], 0x4ae878, big ? 4.4 : 2.8, big ? 11.5 : 7.5);
  c.ambient({ kind: 'dust', color: 0x5ae87e, rate: big ? 3.5 : 1.8, area: { x0: lx - 0.9, x1: lx + 0.9, z0: lz - 0.9, z1: lz + 0.9 }, y: [(h + 2) * CELL, (h + 26) * CELL] });
}

/** 毒谷试药陶缸群与竹晾药架 */
export function buildHerbRack(B: BoxFn, x: number, z: number) {
  for (const dx of [-10, 10]) B(x + dx, 0, z - 2, x + dx + 1, 22, z - 1, NR.bambooD);
  B(x - 11, 20, z - 3, x + 12, 21, z, NR.bamboo);
  B(x - 11, 13, z - 3, x + 12, 14, z, NR.bamboo);
  for (let dx = -8; dx <= 8; dx += 4) {
    B(x + dx, 15, z - 2, x + dx + 2, 19, z - 1, NR.venomD);
    B(x + dx, 8, z - 2, x + dx + 2, 12, z - 1, 0x3b4a26);
  }
  // 脚边两只渗绿液药缸
  for (const dx of [-5, 5]) {
    B(x + dx - 3, 0, z + 3, x + dx + 3, 7, z + 9, NR.mireStoneD);
    B(x + dx - 2, 8, z + 4, x + dx + 2, 8, z + 8, NR.venom, 1);
  }
}

// ------------------------------------------------------------------ 北三：铁甲军寨建筑件
/** 寒山百辟刀兵架（亮钢环首刀列阵） */
export function buildBaipiRack(B: BoxFn, x: number, z: number) {
  B(x - 12, 0, z - 3, x + 12, 2, z + 3, NR.ironD);
  for (const dx of [-10, 10]) B(x + dx, 3, z - 1, x + dx + 1, 20, z + 1, NR.iron);
  B(x - 11, 9, z - 1, x + 11, 10, z + 1, NR.goldD);
  B(x - 11, 18, z - 1, x + 11, 19, z + 1, NR.gold);
  for (let dx = -7; dx <= 7; dx += 3) {
    B(x + dx, 4, z, x + dx, 23, z, NR.steel);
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

// ------------------------------------------------------------------ 北四：函谷玄台建筑件
/** 黑白巨型石棋子柱（呼应「执棋乱世 · 众生为刍」） */
export function buildGoStonePillar(c: Ctx, B: BoxFn, x: number, z: number, wx: number, wz: number, white: boolean) {
  const main = white ? NR.marble : NR.obs;
  const hi = white ? NR.marbleL : NR.obsL;
  const lo = white ? NR.marbleD : NR.obsD;
  // 方座
  B(x - 10, 0, z - 10, x + 10, 4, z + 10, NR.obsL);
  B(x - 9, 5, z - 9, x + 9, 5, z + 9, NR.goldD);
  // 棋子巨柱
  B(x - 7, 6, z - 7, x + 7, 34, z + 7, main);
  B(x - 8, 12, z - 6, x + 8, 28, z + 6, main);
  B(x - 6, 12, z - 8, x + 6, 28, z + 8, main);
  B(x - 7, 35, z - 7, x + 7, 37, z + 7, hi);
  B(x - 5, 38, z - 5, x + 5, 39, z + 5, NR.snow);
  // 顶冠金环微光
  B(x - 8, 33, z - 8, x + 8, 33, z + 8, NR.gold, 0.5);
  B(x - 7, 6, z - 7, x + 7, 7, z + 7, lo);
  if (white) c.light([wx + x * CELL, 40 * CELL, wz + z * CELL], 0xd8e8ff, 2.2, 8.0);
  else c.light([wx + x * CELL, 40 * CELL, wz + z * CELL], 0xffc878, 2.0, 8.0);
}

/** 通用北道实地建筑填充（根据四关主题在每个 `#` 块上构建截然不同的地貌建筑，严格遵守近镜头矮、远镜头高原则） */
export function northInfill(theme: 'n1' | 'n2' | 'n3' | 'n4') {
  return (c: Ctx, f: { rect: Rect; p: Place; shape: ShapePlan; layout: Layout; back: boolean; front: boolean }) => {
    const q = f.rect;
    clearRect(c.w, q);
    const w = q.x1 - q.x0, d = q.z1 - q.z0;
    const cx = (q.x0 + q.x1) * 0.5, cz = (q.z0 + q.z1) * 0.5;
    const B = makeFrame(c.w, cx, cz);
    const hw = Math.max(4, Math.floor(M(w) * 0.5) - 2);
    const hd = Math.max(4, Math.floor(M(d) * 0.5) - 2);
    const nearCam = f.front || q.z0 > PLAY.z1 - 6.5;
    const seed = Math.round(q.x0 * 37 + q.z0 * 73);
    const rnd = (k: number) => hash(seed * 41 + Math.round(cx * 7), Math.round(cz * 11) + k, 7919);

    // Base plinth matching each biome's distinct palette
    const baseCol = theme === 'n1' ? NR.earthW : theme === 'n2' ? NR.mireStone : theme === 'n3' ? NR.ironStone : NR.obs;
    const capCol = theme === 'n1' ? NR.ochreL : theme === 'n2' ? NR.mireStoneL : theme === 'n3' ? NR.ironL : NR.snow;
    const wallH = nearCam ? 12 : (w >= 4 && d >= 4 ? 24 : 16);
    B(-hw, 0, -hd, hw, wallH, hd, baseCol);
    B(-hw, wallH + 1, -hd, hw, wallH + 1, hd, capCol);
    if (nearCam) return;

    if (theme === 'n1') {
      if (hw >= 14 && hd >= 14 && rnd(1) < 0.55) {
        buildBeaconTower(c, B, 0, 0, cx, cz, true);
      } else if (hw >= 10 && hd >= 8) {
        B(-hw, 0, -hd, hw, 4, hd, NR.earthD);
        buildPrisonCage(B, 0, 0);
        buildBannerPole(B, -hw + 3, -hd + 3, NR.flagRed, NR.gold, 34);
      } else {
        buildBannerPole(B, 0, 0, NR.flagRed, NR.gold, 30);
      }
    } else if (theme === 'n2') {
      if (hw >= 11 && hd >= 11 && rnd(2) < 0.65) {
        B(-hw, 0, -hd, hw, 3, hd, NR.mireStoneD);
        buildAlchemyCauldron(c, B, 0, 0, cx, cz, hw >= 16);
      } else if (hw >= 10 && hd >= 7) {
        B(-hw, 0, -hd, hw, 2, hd, NR.mireStoneD);
        buildHerbRack(B, 0, 0);
      } else {
        B(-3, 0, -3, 3, 9, 3, NR.bronzeD);
        B(-2, 10, -2, 2, 11, 2, NR.venom, 1);
      }
    } else if (theme === 'n3') {
      if (hw >= 12 && hd >= 10 && rnd(3) < 0.55) {
        B(-hw, 0, -hd, hw, 5, hd, NR.ironStoneD);
        buildWarDrum(B, 0, 0);
        buildBannerPole(B, hw - 3, -hd + 3, NR.ironD, NR.gold, 38);
      } else if (hw >= 11 && hd >= 6) {
        B(-hw, 0, -hd, hw, 3, hd, NR.ironStoneD);
        buildBaipiRack(B, 0, 0);
      } else {
        buildBannerPole(B, 0, 0, NR.ironD, NR.gold, 36);
      }
    } else {
      if (hw >= 10 && hd >= 10) {
        B(-hw, 0, -hd, hw, 3, hd, NR.obsD);
        buildGoStonePillar(c, B, 0, 0, cx, cz, rnd(4) < 0.5);
      } else {
        // Snow-capped obsidian crenelation
        B(-hw, wallH + 2, -hd, hw, wallH + 5, hd, NR.obsL);
        B(-hw, wallH + 6, -hd, hw, wallH + 6, hd, NR.snow);
      }
    }
  };
}
