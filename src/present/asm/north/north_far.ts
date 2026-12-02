// 北出官道（N1–N4）远景背景墙、远山天际线剪影（nr1Far..nr4Far）与地域地面微装饰（nr1Dress..nr4Dress）：
// 1) 四关北侧远景长墙均按所有北向出口（arena.gates / layout.drawn / layout.path）切出宽阔门洞（±28 格 = 3.92m），零封门；
// 2) 所有侧翼远景严格避让东西向出口（距离 >= 5.2m）与两翼道具组，BLOCKED_GATE === 0；
// 3) 首领场台基先筑后置（up(B, 7)），彻底消灭埋炉/埋刀架/浮空火炬与浮空龙灯；
// 4) 远景城墙随 PLAY 宽度自适应拉宽至 [PLAY.x0 - 12 .. PLAY.x1 + 12]，并配多层 plot(w).masses 远山/峡谷/雄关剪影，零空洞地平线！
import { CELL } from '../../bestiary/kit';
import { AREA, M, PLAY, hash } from '../../scenes/props';
import { addCardKind } from '../../scenes/cards';
import { ground } from '../../scenes/dress';
import { plot, tone } from '../../scenes/flora';
import type { Ctx } from '../../scenes/stage';
import type { ArenaPlan } from '../arena';
import type { Layout, Place, Rect } from '../types';
import {
  NR, makeFrame, up, safeLight, safeAmbient, tieredRoof,
  buildBeaconTower, buildPrisonCage, buildBannerPole,
  buildAlchemyCauldron, buildHerbRack,
  buildBaipiRack, buildWarDrum,
  buildGoStonePillar,
} from './north_kit';

// ------------------------------------------------------------------ 定制像素地面贴花（横平竖直，零斜线）
addCardKind('nr1dust', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  r(1, 3, 7, 3, '#8a724e'); r(2, 3, 5, 1, '#b69c70'); r(8, 10, 6, 3, '#745e3e');
  r(3, 11, 4, 2, '#9b8258'); r(11, 4, 3, 2, '#624f34');
});
addCardKind('nr2spore', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  r(2, 2, 6, 4, '#24482c'); r(3, 3, 4, 2, '#3a8c4e'); r(4, 3, 2, 1, '#66ef88');
  r(9, 9, 5, 4, '#1c3a24'); r(10, 10, 3, 2, '#2cb458');
});
addCardKind('nr3slag', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  r(1, 3, 6, 3, '#282a32'); r(2, 3, 4, 1, '#4a4e5c'); r(8, 9, 6, 4, '#22242c');
  r(10, 10, 2, 2, '#c85822'); r(3, 11, 3, 2, '#5a5e6b');
});
addCardKind('nr4frost', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  r(1, 2, 7, 3, '#b8c4d4'); r(2, 2, 5, 1, '#dce4ee');
  r(8, 10, 6, 3, '#9eaab8'); r(9, 10, 4, 1, '#dce4ee');
});

export interface FarArg {
  layout: Layout;
  p: Place;
  arena?: ArenaPlan;
}

/** Collect all north exit world X coordinates so far walls cleanly cut gateways for EVERY north exit. */
function northGateXs(f: FarArg): number[] {
  const xs: number[] = [];
  const push = (x: number) => {
    if (!xs.some(v => Math.abs(v - x) < 1.4)) xs.push(x);
  };
  if (f.arena) {
    for (const g of f.arena.gates) {
      if (g.along === 'x') push(g.x);
    }
    return xs.sort((a, b) => a - b);
  }
  if (f.layout.drawn?.back) {
    push(f.layout.drawn.back.x);
    return xs;
  }
  for (const r of f.layout.path) {
    if (r.z0 < PLAY.z0 - 0.5 && r.z1 > PLAY.z0 - 0.5) {
      push((r.x0 + r.x1) * 0.5);
    }
  }
  return xs.sort((a, b) => a - b);
}

/** Collect all east/west exit world Z coordinates on a given side (-1 = left/west, +1 = right/east). */
function sideGateZs(f: FarArg, side: -1 | 1): number[] {
  const zs: number[] = [];
  const push = (z: number) => {
    if (!zs.some(v => Math.abs(v - z) < 1.4)) zs.push(z);
  };
  if (f.arena) {
    for (const g of f.arena.gates) {
      if (g.along === 'z' && Math.sign(g.out[0]) === side) push(g.z);
    }
  }
  const dk = side < 0 ? f.layout.drawn?.left : f.layout.drawn?.right;
  if (dk) push(dk.z);
  const edge = side < 0 ? PLAY.x0 : PLAY.x1;
  for (const r of f.layout.path) {
    if ((side < 0 && r.x0 < edge - 0.5 && r.x1 >= edge - 0.5) || (side > 0 && r.x1 > edge + 0.5 && r.x0 <= edge + 0.5)) {
      push((r.z0 + r.z1) * 0.5);
    }
  }
  return zs;
}

/** Split [a0, a1] (cells) into contiguous wall spans leaving ±gapHalf openings around every north gate. */
function wallSpans(a0: number, a1: number, gateCells: number[], gapHalf = 28): Array<[number, number]> {
  const cuts = gateCells.filter(g => g + gapHalf > a0 && g - gapHalf < a1).sort((p, q) => p - q);
  const out: Array<[number, number]> = [];
  let cur = a0;
  for (const g of cuts) {
    const e = g - gapHalf;
    if (e - cur >= 6) out.push([cur, e]);
    cur = Math.max(cur, g + gapHalf);
  }
  if (a1 - cur >= 6) out.push([cur, a1]);
  return out;
}

/** Check if a voxel footprint around (wx, wz) is empty at y = 6..20 so far props never overwrite wing groups. */
function spotFree(w: Ctx['w'], wx: number, wz: number, hwCells: number, hdCells: number): boolean {
  const cx = M(wx), cz = M(wz);
  for (let x = cx - hwCells; x <= cx + hwCells; x += 5) {
    for (let z = cz - hdCells; z <= cz + hdCells; z += 5) {
      if (w.has(x, 6, z) || w.has(x, 18, z)) return false;
    }
  }
  return true;
}

/** Record an atmospheric distant silhouette prism into plot(w).masses (fast, zero per-cell overhead). */
function addMass(
  w: Ctx['w'],
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  side: number, topC?: number, lowC?: number,
) {
  plot(w).masses.push({
    x0: Math.min(x0, x1), x1: Math.max(x0, x1),
    y0, y1,
    z0: Math.min(z0, z1), z1: Math.max(z0, z1),
    cx: 0, cz: 0,
    top: topC ?? tone(side, 1.12),
    side,
    low: lowC ?? tone(side, 0.72),
    band: 6,
  });
}

/** Compute safe north far wall Z behind landmarks / corner slots (always on painted floor!). */
function farWallZ(f: FarArg): number {
  return f.layout.landmark ? PLAY.z0 - 8.4 : PLAY.z0 - 5.2;
}

/** Ensure ground bed y = -1 covers the full width of the far wall & flanking features so zero far voxels float. */
function padFarGround(c: Ctx, x0Cells: number, x1Cells: number, zBack: number, col: number) {
  const zc = M(zBack);
  c.w.box(x0Cells - 8, -1, zc - 28, x1Cells + 8, -1, zc + 24, col);
}

// ================================================================== 1. 北一 · 荒驿官道 / 捉夫囚营 远景
export function nr1Far(boss: boolean) {
  return (c: Ctx, f: FarArg) => {
    const zBack = farWallZ(f);
    const B = makeFrame(c.w, 0, zBack);
    const x0 = M(PLAY.x0 - 12), x1 = M(PLAY.x1 + 12);
    const gateXs = northGateXs(f);
    const gateCells = gateXs.map(x => M(x));
    const clearOfGates = (cx: number, pad: number) => gateCells.every(g => Math.abs(cx - g) >= pad);

    padFarGround(c, x0, x1, zBack, NR.earthD);

    // 1) 塞北官驿夯土长墙（真实尺度 2.7m 墙体 + 3.1m 雉堞，按北向出口切出门洞，绝不封路！）
    for (const [s0, s1] of wallSpans(x0, x1, gateCells, 28)) {
      B(s0, 0, -14, s1, 6, 4, NR.earthD);
      B(s0, 7, -14, s1, 36, 4, NR.earthW);
      for (let y = 13; y < 36; y += 7) B(s0, y, -14, s1, y, 4, NR.ochreD);
      B(s0, 37, -15, s1, 38, 5, NR.ochreL);
      for (let x = s0 + 6; x <= s1 - 10; x += 22) {
        B(x, 39, -14, x + 8, 43, -8, NR.earthW);
        B(x, 44, -14, x + 8, 44, -8, NR.ochreL);
      }
    }

    // 2) 每个北向出口上方搭起高阔官驿牌楼过门（门柱站在门洞外侧 ±31，横枋高架 y = 44..55，下通无阻！）
    const archCenters = gateCells.length ? gateCells : [M((PLAY.x0 + PLAY.x1) * 0.5)];
    for (const gx of archCenters) {
      for (const s of [-1, 1]) {
        const px = gx + s * 31;
        B(px - 3, 0, -2, px + 3, 6, 6, NR.earthD);
        B(px - 2, 7, 0, px + 2, 52, 4, NR.postWoodD);
        B(px - 3, 53, -1, px + 3, 54, 5, NR.postWoodL);
      }
      B(gx - 38, 44, -1, gx + 38, 48, 5, NR.postWood);
      B(gx - 42, 49, -2, gx + 42, 52, 6, NR.flagRedD);
      B(gx - 38, 53, -1, gx + 38, 54, 5, NR.ochreL);
      // 牌楼外侧令旗
      for (const s of [-1, 1]) {
        const bx = gx + s * 46;
        if (bx > x0 + 16 && bx < x1 - 16 && clearOfGates(bx, 38)) {
          buildBannerPole(B, bx, 6, NR.flagRed, NR.gold, 48);
        }
      }
    }

    // 3) 两侧塞北烽火土墩（避让所有出口，对称矗立于长墙双肩）
    const midX = M((PLAY.x0 + PLAY.x1) * 0.5);
    const towerOff = Math.max(88, Math.round((x1 - x0) * 0.24));
    for (const s of [-1, 1]) {
      const tx = midX + s * towerOff;
      if (tx - 16 >= x0 && tx + 16 <= x1 && clearOfGates(tx, 46)) {
        buildBeaconTower(c, B, tx, -6, 0, zBack, true, { r: 15, tall: 44, light: true, yBase: 0 });
      }
    }

    // 4) 首领场捉夫囚营专属：两侧对称落地木囚笼 + 熊熊火盆（位于门洞两侧外延，绝不挡门！）
    if (boss) {
      const refX = archCenters[0];
      for (const s of [-1, 1]) {
        const cx = refX + s * 62;
        if (cx - 12 > x0 && cx + 12 < x1 && clearOfGates(cx, 44)) {
          buildPrisonCage(B, cx, 10);
        }
        const fx = refX + s * 39;
        if (clearOfGates(fx, 33)) {
          B(fx - 3, 0, 10, fx + 3, 5, 16, NR.ironD);
          B(fx - 2, 6, 11, fx + 2, 10, 15, NR.fire, 1);
          safeLight(c, [fx * CELL, 12 * CELL, zBack + 13 * CELL], 0xff983c, 2.8, 8.5);
        }
      }
    }

    // 5) 东西两侧远景官驿令旗与边哨（严格在两翼之外且距离东西出口 >= 5.2m！）
    for (const side of [-1, 1] as const) {
      const exitZs = sideGateZs(f, side);
      const lx = side < 0 ? PLAY.x0 - 8.2 : PLAY.x1 + 8.2;
      for (const zc of [PLAY.z0 + 3.5, PLAY.z1 - 5.2]) {
        if (exitZs.some(ez => Math.abs(zc - ez) < 5.2)) continue;
        if (!spotFree(c.w, lx, zc, 12, 12)) continue;
        const S = makeFrame(c.w, lx, zc);
        S(-12, -1, -12, 12, -1, 12, NR.earthD);
        buildBannerPole(S, -4, 0, NR.flagRed, NR.gold, 38);
      }
    }

    // 6) 塞北黄土远山、边城箭楼与大漠烽烟天际线（零空洞地平线！）
    const farZ = zBack - 12;
    const spanL = PLAY.x0 - 68, spanR = PLAY.x1 + 68;
    // 远景黄土山脊与边塞长城剪影
    addMass(c.w, M(spanL), -2, M(farZ - 26), M(PLAY.x0 + 4), 118, M(farZ - 12), 0x5c4632, 0x866848, 0x3b2c20);
    addMass(c.w, M(PLAY.x1 - 4), -2, M(farZ - 28), M(spanR), 132, M(farZ - 14), 0x56412e, 0x7e6244, 0x382a1e);
    addMass(c.w, M(spanL + 14), -2, M(farZ - 48), M(spanR - 14), 196, M(farZ - 28), 0x453426, 0x6c523a, 0x2c2018);
    // 远方两座边关烽火台剪影
    for (const bxM of [PLAY.x0 - 16, PLAY.x1 + 16]) {
      const bx = M(bxM), bz = M(farZ - 10);
      addMass(c.w, bx - 22, -2, bz - 16, bx + 22, 62, bz + 16, 0x6a523c, 0x8a6d4e, 0x443426);
      addMass(c.w, bx - 16, 63, bz - 12, bx + 16, 86, bz + 12, 0x584230, 0x7c6044, 0x3a2c20);
    }
  };
}

// ================================================================== 2. 北二 · 毒雾药谷 / 百草丹炉台 远景
export function nr2Far(boss: boolean) {
  return (c: Ctx, f: FarArg) => {
    const zBack = farWallZ(f);
    const B = makeFrame(c.w, 0, zBack);
    const x0 = M(PLAY.x0 - 12), x1 = M(PLAY.x1 + 12);
    const gateXs = northGateXs(f);
    const gateCells = gateXs.map(x => M(x));
    const clearOfGates = (cx: number, pad: number) => gateCells.every(g => Math.abs(cx - g) >= pad);

    padFarGround(c, x0, x1, zBack, NR.mireStoneD);

    // 1) 阴森青灰药谷石崖背墙（真实尺度 3.1m 石崖，按所有北向出口切出幽谷通道，绝不封门！）
    for (const [s0, s1] of wallSpans(x0, x1, gateCells, 28)) {
      B(s0, 0, -22, s1, 24, 2, NR.mireStoneD);
      B(s0, 25, -20, s1, 42, 3, NR.mireStone);
      B(s0, 43, -18, s1, 44, 3, NR.moss);
    }

    // 2) 为每个北向出口立双侧青铜药灯崖柱（站在门洞外 ±31，保持门道完全畅通！）
    for (const gx of gateCells) {
      for (const s of [-1, 1]) {
        const px = gx + s * 31;
        B(px - 3, 0, -4, px + 3, 30, 4, NR.mireStoneD);
        B(px - 2, 31, -3, px + 2, 34, 3, NR.bronze);
        B(px - 1, 35, -2, px + 1, 37, 2, NR.venomL, 1);
      }
    }

    // 3) 巨型青铜炼丹炉阵与晾药竹棚：一律先筑石坛再建炉架（up(B, 7)），彻底杜绝埋炉与堵门！
    const midX = M((PLAY.x0 + PLAY.x1) * 0.5);
    if (boss) {
      // 首领场百草丹炉台：左右双侧对称黑青石丹坛（避开正中北门 ±28！）+ 巨鼎 + 落地碧焰铜柱！
      for (const s of [-1, 1]) {
        const tx = midX + s * 66;
        if (tx - 24 < x0 || tx + 24 > x1 || !clearOfGates(tx, 50)) continue;
        // 先筑石坛 y = 0..6
        B(tx - 24, 0, -8, tx + 24, 5, 16, NR.mireStoneD);
        B(tx - 22, 6, -6, tx + 22, 6, 14, NR.mireStoneL);
        const U = up(B, 7);
        // 坛上正中立巨型炼丹炉（完全露足，零埋没！）
        buildAlchemyCauldron(c, U, tx, 4, 0, zBack, true, true, 7);
        // 坛角落地碧焰铜柱（从 U y = 0 牢牢生根，零浮空！）
        const px = tx - s * 19;
        U(px - 2, 0, 9, px + 2, 18, 13, NR.bronzeD);
        U(px - 3, 18, 8, px + 3, 19, 14, NR.bronzeL);
        U(px - 2, 20, 9, px + 2, 23, 13, NR.venomL, 1);
      }
      // 更外侧双晾药竹架
      for (const s of [-1, 1]) {
        const rx = midX + s * 116;
        if (rx - 14 >= x0 && rx + 14 <= x1 && clearOfGates(rx, 42)) {
          buildHerbRack(B, rx, 8);
        }
      }
    } else {
      // 非首领房：按出口安全间隙错落排布青铜炼丹炉与晾药竹架
      const cSpots = [midX - 58, midX + 58, midX - 116, midX + 116];
      let litCount = 0;
      for (const cx of cSpots) {
        if (cx - 14 < x0 || cx + 14 > x1 || !clearOfGates(cx, 44)) continue;
        buildAlchemyCauldron(c, B, cx, 8, 0, zBack, litCount === 0, litCount < 2, 0);
        litCount++;
      }
      for (const rx of [midX - 88, midX + 88]) {
        if (rx - 12 >= x0 && rx + 12 <= x1 && clearOfGates(rx, 42)) {
          buildHerbRack(B, rx, 10);
        }
      }
    }

    // 4) 幽绿毒雾药谷远景绝壁峰峦与悬崖丹阁剪影
    const farZ = zBack - 12;
    const spanL = PLAY.x0 - 68, spanR = PLAY.x1 + 68;
    addMass(c.w, M(spanL), -2, M(farZ - 26), M(PLAY.x0 + 2), 148, M(farZ - 10), 0x20322a, 0x3b5848, 0x121d18);
    addMass(c.w, M(PLAY.x1 - 2), -2, M(farZ - 28), M(spanR), 156, M(farZ - 12), 0x1e3028, 0x385446, 0x101c16);
    addMass(c.w, M(spanL + 12), -2, M(farZ - 48), M(spanR - 12), 224, M(farZ - 28), 0x162620, 0x2c4438, 0x0c1612);
    // 远崖采药丹楼剪影
    for (const pxM of [PLAY.x0 - 14, PLAY.x1 + 14]) {
      const px = M(pxM), pz = M(farZ - 12);
      addMass(c.w, px - 22, -2, pz - 14, px + 22, 46, pz + 14, 0x263830, 0x3a5244, 0x16221c);
      addMass(c.w, px - 28, 47, pz - 18, px + 28, 54, pz + 18, 0x1c2824, 0x3c5846, 0x121a18);
    }

    // 5) 全场幽绿毒雾微粒氛围
    safeAmbient(c, {
      kind: 'dust', color: 0x5ae87e, rate: 4.0,
      area: { x0: PLAY.x0 - 3, x1: PLAY.x1 + 3, z0: PLAY.z0 - 3, z1: PLAY.z1 + 3 },
      y: [0.15, 2.2],
    });
  };
}

// ================================================================== 3. 北三 · 铁甲军寨 / 虎贲点将台 远景
export function nr3Far(boss: boolean) {
  return (c: Ctx, f: FarArg) => {
    const zBack = farWallZ(f);
    const B = makeFrame(c.w, 0, zBack);
    const x0 = M(PLAY.x0 - 12), x1 = M(PLAY.x1 + 12);
    const gateXs = northGateXs(f);
    const gateCells = gateXs.map(x => M(x));
    const clearOfGates = (cx: number, pad: number) => gateCells.every(g => Math.abs(cx - g) >= pad);

    padFarGround(c, x0, x1, zBack, NR.ironStoneD);

    // 1) 玄铁重甲军寨辕门城垣（真实尺度 3.4m 雄城，按所有北向出口切出门洞！）
    for (const [s0, s1] of wallSpans(x0, x1, gateCells, 28)) {
      B(s0, 0, -18, s1, 35, 4, NR.ironStoneD);
      B(s0, 36, -18, s1, 39, 5, NR.iron);
      B(s0, 40, -18, s1, 41, 5, NR.goldD);
      for (let x = s0 + 6; x <= s1 - 10; x += 18) {
        B(x, 42, -2, x + 7, 47, 5, NR.ironD);
        B(x, 48, -2, x + 7, 48, 5, NR.goldD);
      }
    }

    // 2) 每个北向出口高架铁金辕门过梁（门柱立于 ±31 外侧，下方 3.0m 高门道通畅无阻）
    for (const gx of gateCells) {
      for (const s of [-1, 1]) {
        const px = gx + s * 31;
        B(px - 3, 0, -4, px + 3, 48, 6, NR.ironD);
        B(px - 4, 42, -5, px + 4, 44, 7, NR.goldD);
      }
      B(gx - 36, 44, -4, gx + 36, 48, 6, NR.iron);
      B(gx - 38, 49, -5, gx + 38, 51, 7, NR.goldD);
    }

    // 3) 虎贲点将帅台 / 百辟刀架 / 战鼓 / 黑金大纛：全部先建台基再置 props（up(B, 7)），彻底杜绝埋没、大黄块与堵门！
    const midX = M((PLAY.x0 + PLAY.x1) * 0.5);
    if (boss) {
      for (const s of [-1, 1]) {
        const tx = midX + s * 64;
        if (tx - 24 < x0 || tx + 24 > x1 || !clearOfGates(tx, 50)) continue;
        // 双翼黑铁点将台（沉稳玄铁台面 + 1 格暗金描边，绝不铺整片亮黄！）
        B(tx - 22, 0, -8, tx + 22, 5, 16, NR.ironD);
        B(tx - 20, 6, -6, tx + 20, 6, 14, NR.goldD);
        B(tx - 19, 6, -5, tx + 19, 6, 13, NR.iron);
        const U = up(B, 7);
        buildBaipiRack(U, tx, 4);
        buildBannerPole(U, tx + s * 14, -4, NR.ironD, NR.gold, 42);
        // 落地烈焰铁炬（从 U y = 0 牢靠生根！）
        const fx = tx - s * 16;
        U(fx - 3, 0, 8, fx + 3, 14, 14, NR.ironL);
        U(fx - 2, 15, 9, fx + 2, 19, 13, NR.fire, 1);
        safeLight(c, [fx * CELL, (7 + 21) * CELL, zBack + 11 * CELL], 0xffa642, 3.4, 10.5);
      }
      // 外侧双战鼓台
      for (const s of [-1, 1]) {
        const dx = midX + s * 114;
        if (dx - 12 >= x0 && dx + 12 <= x1 && clearOfGates(dx, 42)) {
          buildWarDrum(B, dx, 10);
        }
      }
    } else {
      for (const s of [-1, 1]) {
        const rx = midX + s * 56;
        if (rx - 14 >= x0 && rx + 14 <= x1 && clearOfGates(rx, 44)) {
          buildBaipiRack(B, rx, 10);
        }
        const bx = midX + s * 86;
        if (bx - 12 >= x0 && bx + 12 <= x1 && clearOfGates(bx, 42)) {
          buildBannerPole(B, bx, 8, NR.ironD, NR.gold, 46);
        }
        const dx = midX + s * 116;
        if (dx - 10 >= x0 && dx + 10 <= x1 && clearOfGates(dx, 42)) {
          buildWarDrum(B, dx, 10);
        }
      }
    }

    // 4) 铁甲军寨远景玄石峻岭与连营望楼剪影
    const farZ = zBack - 12;
    const spanL = PLAY.x0 - 68, spanR = PLAY.x1 + 68;
    addMass(c.w, M(spanL), -2, M(farZ - 28), M(PLAY.x0 + 4), 140, M(farZ - 12), 0x262834, 0x3c4052, 0x161820);
    addMass(c.w, M(PLAY.x1 - 4), -2, M(farZ - 30), M(spanR), 152, M(farZ - 14), 0x242632, 0x383c4e, 0x15171e);
    addMass(c.w, M(spanL + 10), -2, M(farZ - 50), M(spanR - 10), 218, M(farZ - 28), 0x1c1e28, 0x2e3240, 0x101218);
    // 远景军寨重甲箭楼剪影
    for (const txM of [PLAY.x0 - 16, 0, PLAY.x1 + 16]) {
      const tx = M(txM), tz = M(farZ - 14);
      addMass(c.w, tx - 20, -2, tz - 14, tx + 20, 56, tz + 14, 0x2d303c, 0x454a5c, 0x1a1c24);
      addMass(c.w, tx - 26, 57, tz - 18, tx + 26, 65, tz + 18, 0x20222c, 0x5c4824, 0x14161c);
    }
  };
}

// ================================================================== 4. 北四 · 函谷雪关 / 函谷玄台大棋盘 远景
export function nr4Far(boss: boolean) {
  return (c: Ctx, f: FarArg) => {
    const zBack = farWallZ(f);
    const B = makeFrame(c.w, 0, zBack);
    const x0 = M(PLAY.x0 - 12), x1 = M(PLAY.x1 + 12);
    const gateXs = northGateXs(f);
    const gateCells = gateXs.map(x => M(x));
    const clearOfGates = (cx: number, pad: number) => gateCells.every(g => Math.abs(cx - g) >= pad);

    padFarGround(c, x0, x1, zBack, NR.obsD);

    // 1) 函谷雄关雪压黑曜石长垣与雉堞（按所有北向出口切出雄关门洞，零封门！）
    for (const [s0, s1] of wallSpans(x0, x1, gateCells, 28)) {
      B(s0, 0, -22, s1, 36, 4, NR.obs);
      B(s0, 37, -22, s1, 39, 4, NR.snow);
      for (let x = s0 + 4; x <= s1 - 12; x += 20) {
        B(x, 40, -2, x + 10, 46, 4, NR.obsL);
        B(x, 47, -2, x + 10, 48, 4, NR.snow);
      }
    }

    // 2) 北向雄关大门：门洞高架玄台城阙 + 落地鎏金龙灯柱（彻底消除浮空龙灯与堵门！）
    const midX = M((PLAY.x0 + PLAY.x1) * 0.5);
    const passCenters = gateCells.length ? gateCells : [midX];
    for (let gi = 0; gi < passCenters.length; gi++) {
      const gx = passCenters[gi];
      // 双侧落地玄石门阙（站在 ±31 门洞外侧）
      for (const s of [-1, 1]) {
        const px = gx + s * 32;
        B(px - 6, 0, -10, px + 6, 42, 8, NR.obsD);
        B(px - 7, 34, -11, px + 7, 36, 9, NR.gold);
        // 门阙前侧落地鎏金龙灯柱（正对门阙中轴，从 y = 0 牢牢落地，绝不浮空且绝不侵占 ±28 门洞！）
        const lx = px;
        B(lx - 2, 0, 9, lx + 2, 18, 13, NR.obsL);
        B(lx - 3, 19, 8, lx + 3, 21, 14, NR.goldD);
        B(lx - 2, 22, 9, lx + 2, 27, 13, NR.fireL, 1);
        B(lx - 3, 28, 8, lx + 3, 29, 14, NR.obsD);
        B(lx - 2, 30, 9, lx + 2, 30, 13, NR.snow);
        if (boss && gi === 0) {
          safeLight(c, [lx * CELL, 29 * CELL, zBack + 13 * CELL], 0xffd28a, 3.2, 11.0);
        }
      }
      // 跨门高耸函谷城楼过梁（y = 38..62，下方 3.9m × 2.6m 关门完全畅通！）
      B(gx - 38, 38, -10, gx + 38, 45, 8, NR.obs);
      B(gx - 40, 44, -11, gx + 40, 46, 9, NR.gold);
      if (boss && gi === 0) {
        // 终局首领玄台主阙重檐雪顶
        B(gx - 28, 47, -8, gx + 28, 56, 6, NR.obsD);
        B(gx - 12, 49, 6, gx + 12, 54, 6, NR.lampWarm, 1);
        tieredRoof(B, gx - 34, gx + 34, -12, 10, 57, {
          body: NR.obsL, dark: NR.obsD, light: NR.marbleD, snow: NR.snow, ridge: NR.gold,
        }, { tiers: 2, th: 4, finials: true });
      } else {
        tieredRoof(B, gx - 42, gx + 42, -13, 11, 47, {
          body: NR.obsL, dark: NR.obsD, light: NR.marbleD, snow: NR.snow, ridge: NR.goldD,
        }, { tiers: 2, th: 3, finials: true });
      }
    }

    // 3) 四尊黑白巨石棋子柱对称拱卫（严格避让所有北向出口！）
    const pillarSpots: Array<[number, boolean]> = [
      [midX - 66, false],
      [midX + 66, true],
      [midX - 116, true],
      [midX + 116, false],
    ];
    let pLights = 0;
    for (const [px, white] of pillarSpots) {
      if (px - 12 < x0 || px + 12 > x1 || !clearOfGates(px, 48)) continue;
      buildGoStonePillar(c, B, px, 10, 0, zBack, white, !boss && pLights < 2, 0);
      pLights++;
    }

    // 4) 函谷雪关深谷峻峰与雄关群楼月夜剪影（零空洞地平线！）
    const farZ = zBack - 14;
    const spanL = PLAY.x0 - 70, spanR = PLAY.x1 + 70;
    // 左右夹峙函谷绝壁雪峰（正中留出一线苍穹峡口！）
    addMass(c.w, M(spanL), -2, M(farZ - 26), M(PLAY.x0 + 6), 178, M(farZ - 10), 0x222938, 0xa8bcd4, 0x131722);
    addMass(c.w, M(PLAY.x1 - 6), -2, M(farZ - 28), M(spanR), 186, M(farZ - 12), 0x202736, 0xa4b8d0, 0x121620);
    // 远景绵延雪脊
    addMass(c.w, M(spanL + 10), -2, M(farZ - 52), M(spanR - 10), 248, M(farZ - 32), 0x181f2c, 0x7e92ac, 0x0e121a);
    // 远方雄关雪顶敌楼剪影
    for (const kxM of [PLAY.x0 - 18, PLAY.x1 + 18]) {
      const kx = M(kxM), kz = M(farZ - 12);
      addMass(c.w, kx - 22, -2, kz - 14, kx + 22, 62, kz + 14, 0x252a38, 0x3b4254, 0x161822);
      addMass(c.w, kx - 28, 63, kz - 18, kx + 28, 72, kz + 18, 0x1c202c, NR.snow, 0x12151e);
    }
  };
}

// ================================================================== 四关专属地面微装饰（dress）
function scatterNorthCards(
  c: Ctx, f: { layout: Layout; p: Place; clear: Rect[] },
  o: {
    outerKinds: Array<{ kind: string; tint: number; sMin: number; sMax: number }>;
    outerCount: number;
    innerDecal: string;
    innerCount: number;
    skipInnerPlay?: boolean;
  },
) {
  const sd = f.p.seed;
  const isClear = (x: number, z: number) =>
    f.clear.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);

  // 1) Outer wing vegetation / stones (strictly outside PLAY & clear paths)
  let placed = 0, tries = 0;
  while (placed < o.outerCount && tries < o.outerCount * 24) {
    tries++;
    const x = AREA.x0 - 2 + hash(tries, sd, 31) * (AREA.x1 - AREA.x0 + 4);
    const z = AREA.z0 - 2 + hash(tries, sd, 37) * (AREA.z1 - AREA.z0 + 2);
    if (x > PLAY.x0 - 0.8 && x < PLAY.x1 + 0.8 && z > PLAY.z0 - 0.8 && z < PLAY.z1 + 0.8) continue;
    if (isClear(x, z)) continue;
    const y = ground(c, x, z);
    if (y == null || y > 0.08) continue;
    const pick = o.outerKinds[placed % o.outerKinds.length];
    const s = pick.sMin + hash(tries, sd, 43) * (pick.sMax - pick.sMin);
    c.cards.add(pick.kind, x, z, { y, s, tint: pick.tint });
    placed++;
  }

  // 2) Subtle flat ground decals along inner PLAY margins (skipped on nr4_board so Go grid stays spotless!)
  if (o.skipInnerPlay) return;
  let dPlaced = 0, dTries = 0;
  while (dPlaced < o.innerCount && dTries < o.innerCount * 20) {
    dTries++;
    const x = PLAY.x0 + 0.5 + hash(dTries, sd, 61) * (PLAY.x1 - PLAY.x0 - 1.0);
    const z = PLAY.z0 + 0.5 + hash(dTries, sd, 67) * (PLAY.z1 - PLAY.z0 - 1.0);
    if (isClear(x, z)) continue;
    const X = M(x), Z = M(z);
    if (!c.w.has(X, -1, Z) || c.w.has(X, 1, Z)) continue;
    const nearWall = c.w.has(X + 9, 5, Z) || c.w.has(X - 9, 5, Z) || c.w.has(X, 5, Z + 9) || c.w.has(X, 5, Z - 9);
    if (!nearWall) continue;
    const y = ground(c, x, z);
    if (y == null || y > 0.08) continue;
    c.cards.add(o.innerDecal, x, z, { y: y + 0.012, s: 0.78 + hash(dTries, sd, 71) * 0.42, tint: 0xffffff });
    dPlaced++;
  }
}

export function nr1Dress(c: Ctx, f: { layout: Layout; p: Place; clear: Rect[] }) {
  scatterNorthCards(c, f, {
    outerKinds: [
      { kind: 'weeds', tint: 0xb69c70, sMin: 0.45, sMax: 0.78 },
      { kind: 'grass', tint: 0x9b8258, sMin: 0.35, sMax: 0.62 },
      { kind: 'pebbles', tint: 0x8e7754, sMin: 0.65, sMax: 1.05 },
    ],
    outerCount: 110,
    innerDecal: 'nr1dust',
    innerCount: 54,
  });
  safeAmbient(c, {
    kind: 'dust', color: 0xd4b27c, rate: 1.6,
    area: { x0: PLAY.x0 - 4, x1: PLAY.x1 + 4, z0: PLAY.z0 - 4, z1: PLAY.z1 + 2 },
    y: [0.2, 2.6],
  });
}

export function nr2Dress(c: Ctx, f: { layout: Layout; p: Place; clear: Rect[] }) {
  scatterNorthCards(c, f, {
    outerKinds: [
      { kind: 'reeds', tint: 0x4c7a48, sMin: 0.55, sMax: 0.92 },
      { kind: 'fern', tint: 0x3b6e42, sMin: 0.42, sMax: 0.72 },
      { kind: 'shroom', tint: 0x62f088, sMin: 0.36, sMax: 0.58 },
    ],
    outerCount: 120,
    innerDecal: 'nr2spore',
    innerCount: 58,
  });
  safeAmbient(c, {
    kind: 'dust', color: 0x5ae87e, rate: 2.2,
    area: { x0: PLAY.x0 - 4, x1: PLAY.x1 + 4, z0: PLAY.z0 - 4, z1: PLAY.z1 + 2 },
    y: [0.15, 2.0],
  });
}

export function nr3Dress(c: Ctx, f: { layout: Layout; p: Place; clear: Rect[] }) {
  scatterNorthCards(c, f, {
    outerKinds: [
      { kind: 'pebbles', tint: 0x434650, sMin: 0.68, sMax: 1.08 },
      { kind: 'weeds', tint: 0x685a48, sMin: 0.35, sMax: 0.58 },
      { kind: 'crack', tint: 0x2f323b, sMin: 0.75, sMax: 1.15 },
    ],
    outerCount: 95,
    innerDecal: 'nr3slag',
    innerCount: 52,
  });
  safeAmbient(c, {
    kind: 'embers', color: 0xff9a38, rate: 1.5,
    area: { x0: PLAY.x0 - 5, x1: PLAY.x1 + 5, z0: PLAY.z0 - 6, z1: PLAY.z1 + 1 },
    y: [0.25, 3.2],
  });
}

export function nr4Dress(isBoard: boolean) {
  return (c: Ctx, f: { layout: Layout; p: Place; clear: Rect[] }) => {
    scatterNorthCards(c, f, {
      outerKinds: [
        { kind: 'pebbles', tint: 0x525868, sMin: 0.65, sMax: 1.05 },
        { kind: 'weeds', tint: 0x9aa8b8, sMin: 0.35, sMax: 0.55 },
        { kind: 'nr4frost', tint: 0xffffff, sMin: 0.75, sMax: 1.2 },
      ],
      outerCount: 90,
      innerDecal: 'nr4frost',
      innerCount: 48,
      skipInnerPlay: isBoard,
    });
    // Crisp drifting winter snow-sparkle dust
    safeAmbient(c, {
      kind: 'dust', color: 0xd8e8ff, rate: 1.2,
      area: { x0: PLAY.x0 - 4, x1: PLAY.x1 + 4, z0: PLAY.z0 - 4, z1: PLAY.z1 + 2 },
      y: [0.4, 3.4],
    });
  };
}
