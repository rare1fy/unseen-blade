// 第三关 · 下邳寒沼（xp_lane / xp_wall / xp_gate）专属建筑填充、远景寒雾山城天际线与街边微装饰：
// 1) 所有临水/外延建筑基座直探水底 y = -12（低于 -0.52m 洪水面），彻底消灭浮空；
// 2) 南侧靠镜头前景块（nearS）严格压低至 y ≤ 15（≤ 1.05m）并向场地内侧（z0）收口为湿石码头/女墙/沙袋，绝不遮挡战斗镜头、绝不留背对空墙；
// 3) 格窗暖光嵌于外立面 z 处并与木棂齐平（不被 XP.dark 埋住）；旗杆、缢绳、火盆严格避开屋檐、垛口与墙体，零穿模；
// 4) 中景水巷民居升级为精细 farHouse 规格（木柱、窗带、水渍线、黑瓦三阶顶），中段敌台配备木构箭棚、箭孔、覆霜木箱与火盆。
import type { Ctx } from '../../scenes/stage';
import { loc } from '../../scenes/k_village';
import { M, PLAY, SZ, hash } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import { addCardKind } from '../../scenes/cards';
import { ground } from '../../scenes/dress';
import { plot, tone } from '../../scenes/flora';
import type { Layout, Locale, Place, Rect } from '../types';
import type { FixedPlan } from '../roomShape';
import {
  XP, frame, up, capCol, plasterWall, icicles, grille, boardsX, crate, brazier, fireLight, sackRow, noose, deadWillow, bollard,
} from './xp_kit';
import { farHouse } from './xp_common';
import { naturalWaterClearRects, usesMixedWater } from '../riverBankLogic';

type ExitSpec = FixedPlan['exits'][number];
interface CellBox { x0: number; x1: number; z0: number; z1: number }

const INFILL_LIGHTS = new WeakMap<Ctx['w'], number>();
const MAX_INFILL_LIGHTS = 3;

function tryInfillLight(c: Ctx, fn: () => void) {
  if (typeof (c as Partial<Ctx>).light !== 'function') return;
  const used = INFILL_LIGHTS.get(c.w) ?? 0;
  if (used >= MAX_INFILL_LIGHTS) return;
  INFILL_LIGHTS.set(c.w, used + 1);
  fn();
}

addCardKind('xpstone', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  for (const [x, y, w2, h2] of [[1, 3, 6, 4], [9, 2, 5, 3], [3, 10, 7, 4], [11, 9, 4, 3]] as const) {
    r(x, y, w2, h2, '#5a6670'); r(x, y, w2, 1, '#9eb0be'); r(x, y + h2 - 1, w2, 1, '#2c343c');
  }
});
addCardKind('xpfrost', { kind: 'cross', w: 16, h: 16, sway: 0.04 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  const cols = ['#4a564f', '#5a675f', '#3d4742'];
  for (const [x, h, k] of [[2, 7, 0], [5, 10, 1], [8, 12, 2], [11, 9, 0], [13, 6, 1]] as const) {
    r(x, 16 - h, 2, h, cols[k]); r(x, 16 - h, 2, 1, '#9aaab6');
  }
  r(1, 14, 14, 2, '#2a3336');
});

function exitGateBoxes(exits: ExitSpec[] | undefined): CellBox[] {
  if (!exits?.length) return [];
  return exits.map(ex => {
    if (ex.side === 'back') return { x0: M(ex.x - 2.4), x1: M(ex.x + 2.4), z0: M(ex.z - 1.3), z1: M(ex.z + 0.5) };
    if (ex.side === 'left') return { x0: M(ex.x - 1.3), x1: M(ex.x + 0.5), z0: M(ex.z - 2.4), z1: M(ex.z + 2.4) };
    return { x0: M(ex.x - 0.5), x1: M(ex.x + 1.3), z0: M(ex.z - 2.4), z1: M(ex.z + 2.4) };
  });
}

function inAnyBox(boxes: CellBox[], wx: number, wz: number) {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (wx >= b.x0 && wx <= b.x1 && wz >= b.z0 && wz <= b.z1) return true;
  }
  return false;
}

function clearShapeWalls(w: Ctx['w'], q: Rect, wc: number, dc: number, exits?: ExitSpec[]) {
  const X0 = M(q.x0), Z0 = M(q.z0);
  const gates = exitGateBoxes(exits);
  if (!gates.length) {
    w.box(X0, 0, Z0, X0 + wc - 1, 74, Z0 + dc - 1, null);
  } else {
    for (let x = X0; x < X0 + wc; x++) {
      for (let z = Z0; z < Z0 + dc; z++) {
        const yMax = inAnyBox(gates, x, z) ? 48 : 74;
        for (let y = 0; y <= yMax; y++) w.set(x, y, z, null);
      }
    }
  }
  const trim = (wx: number, wz: number) => {
    if (inAnyBox(gates, wx, wz)) return;
    if (w.has(wx, 28, wz) || w.has(wx, 32, wz) || w.has(wx, 44, wz) || w.has(wx, 48, wz)) return;
    for (let y = 33; y <= 74; y++) w.set(wx, y, wz, null);
  };
  for (let x = -1; x <= wc; x++) { trim(X0 + x, Z0 - 1); trim(X0 + x, Z0 + dc); }
  for (let z = 0; z < dc; z++) { trim(X0 - 1, Z0 + z); trim(X0 + wc, Z0 + z); }
}

/** Grounded submerged masonry foundation skirt from y = -12 to y = -1 so flood-standing blocks never float over -0.52m water. */
function submergedSkirt(B: ReturnType<typeof frame>, x0: number, x1: number, z0: number, z1: number) {
  B(x0, -1, z0, x1, -1, z1, XP.stoneDD);
  if (x1 - x0 <= 12 || z1 - z0 <= 12) {
    B(x0, -12, z0, x1, -2, z1, XP.stoneDD);
    return;
  }
  B(x0, -12, z0, x1, -2, z0 + 2, XP.stoneDD);
  B(x0, -12, z1 - 2, x1, -2, z1, XP.stoneDD);
  B(x0, -12, z0, x0 + 2, -2, z1, XP.stoneDD);
  B(x1 - 2, -12, z0, x1, -2, z1, XP.stoneDD);
  // wet flood waterline stripe at y = -7 on exposed faces
  B(x0, -7, z0, x1, -7, z0, XP.shore);
  B(x0, -7, z1, x1, -7, z1, XP.shore);
  B(x0, -7, z0, x0, -7, z1, XP.shore);
  B(x1, -7, z0, x1, -7, z1, XP.shore);
}

/** Lattice window with warm glowing lantern core placed FLUSH at outer face z inside timber muntin cutouts (never buried!). */
function litLattice(
  B: ReturnType<typeof frame>, x0: number, x1: number, z: number, y0: number, y1: number,
  lit: boolean, glowCol = 0xd89c4a,
) {
  B(x0, y0, z, x1, y1, z, XP.dark);
  if (lit && x1 - x0 >= 2 && y1 - y0 >= 2) {
    B(x0 + 1, y0 + 1, z, x1 - 1, y1 - 1, z, glowCol, 1);
  }
  // crisp dark-timber muntin bars & transom flush at outer face z
  const my = Math.round((y0 + y1) / 2);
  if (y1 - y0 >= 5) B(x0 + 1, my, z, x1 - 1, my, z, XP.woodD);
  for (let x = x0 + 2; x < x1; x += 2) B(x, y0 + 1, z, x, y1 - 1, z, lit ? XP.woodD : XP.woodL);
  B(x0 - 1, y0 - 1, z, x1 + 1, y0 - 1, z, XP.woodD);
  B(x0 - 1, y1 + 1, z, x1 + 1, y1 + 1, z, XP.woodD);
}

/** Dark-charcoal pitched Xuzhou roof (shows crisp dark tile ribs with subtle snow/frost ridge, NOT a flat white block!) */
function xuzhouRoof(
  B: ReturnType<typeof frame>, x0: number, x1: number, z0: number, z1: number, y0: number,
  cap: number, tiers = 3, th = 4,
) {
  let ya = y0, a = x0, b = x1, c = z0, e = z1;
  for (let i = 0; i < tiers; i++) {
    if (i > 0) { a += 4; b -= 4; c += 5; e -= 5; }
    if (a + 3 >= b || c + 3 >= e) break;
    B(a, ya, c, b, ya + th - 1, e, XP.tile);
    if (i === 0) {
      B(a, ya, c, b, ya, c, XP.tileD); B(a, ya, e, b, ya, e, XP.tileD);
      B(a, ya, c, a, ya, e, XP.tileD); B(b, ya, c, b, ya, e, XP.tileD);
    }
    for (let x = a + 2; x <= b - 2; x += 5) B(x, ya + th - 1, c, x, ya + th - 1, e, XP.tileL);
    B(a, ya + th - 1, e, b, ya + th - 1, e, cap);
    B(a, ya + th - 1, c, b, ya + th - 1, c, cap);
    ya += th;
  }
  const mz = Math.round((c + e) / 2);
  B(a + 2, ya, mz - 2, b - 2, ya + 2, mz + 2, XP.tileD);
  B(a + 2, ya + 3, mz - 1, b - 2, ya + 3, mz + 1, cap);
  B(a, ya, mz - 2, a + 3, ya + 5, mz + 2, XP.tileD);
  B(b - 3, ya, mz - 2, b, ya + 5, mz + 2, XP.tileD);
  return ya + 6;
}

/** Camera-safe south foreground wet stone quay / low inward-facing parapet (strictly y <= 15 = 1.05m, grounded to y = -12). */
function southWetQuay(
  B: ReturnType<typeof frame>, wc: number, dc: number, cap: number, kind: 'lane' | 'wall' | 'gate', extS: number,
) {
  const z1 = dc - 1 + extS;
  submergedSkirt(B, 0, wc - 1, 0, z1);
  // Flood-stained masonry quay base (y = 0..6)
  B(0, 0, 0, wc - 1, 2, z1, XP.stoneDD);
  B(0, 3, 0, wc - 1, 5, z1, XP.brickW);
  B(0, 4, 0, wc - 1, 4, 0, XP.line);
  B(0, 6, 0, wc - 1, 6, z1, XP.stone);

  const U = up(B, 7); // U y = 0..8 => world y = 7..15 (strictly <= 15!)
  if (kind === 'lane') {
    // Inward-facing (z = 0..4) low frost-capped canal quay parapet + timber mooring bollards + dry quay crates
    if (dc >= 10) {
      for (let x = 2; x <= wc - 8; x += 14) {
        const xe = Math.min(wc - 3, x + 9);
        U(x, 0, 0, xe, 3, 3, XP.stoneD);
        U(x, 4, 0, xe, 4, 3, cap);
      }
      if (wc >= 24 && dc >= 16) {
        bollard(U, 8, Math.min(dc - 6, 9), 5); // top U y = 7 => world y = 14
        if (wc >= 42) crate(U, wc - 10, Math.min(dc - 6, 10), 2, 0); // top U y = 4 => world y = 11
      }
    }
    return;
  }

  // 'wall' | 'gate': inward-facing low breached battlement coping + sandbag breastwork along z = 0..6 (strictly y <= 14!)
  if (wc >= 14 && dc >= 10) {
    for (let x = 1; x <= wc - 7; x += 12) {
      const xe = Math.min(wc - 2, x + 6);
      U(x, 0, 0, xe, 4, 3, XP.stone);
      U(x, 5, 0, xe, 5, 3, cap);
    }
    if (dc >= 16 && wc >= 22) {
      sackRow(U, 4, Math.min(wc - 5, 28), 5, Math.min(dc - 3, 10), 2, cap); // top U y = 6 => world y = 13
    }
    if (wc >= 36 && dc >= 20) {
      const cx = wc - 10, cz = Math.min(dc - 7, 11);
      crate(U, cx, cz, 3, 0); // top U y = 6 => world y = 13
      U(cx - 3, 7, cz - 3, cx + 3, 7, cz + 3, cap); // frost dusting at world y = 14
    }
  }
}

/** 临水吊架。以岸沿为 z=0，绞盘朝镜头。闸口垂铁栅，货栈的两架吊盘则一升一降。 */
function floodHoist(
  B: ReturnType<typeof frame>, half: number, depth: number, cap: number, sluice: boolean, wheelSide: -1 | 1,
) {
  const edge = half - 2, rear = 2 - depth;
  boardsX(B, -edge, edge, rear, -1, 6);
  // 贴岸矮堤和仓垛。不要围合吊架，两侧留空能看见吊物与底板间的距离。
  const U = up(B, 7);
  sackRow(U, -edge, edge, rear, rear + 7, 3, cap);
  for (const s of [-1, 1]) {
    if (half >= 52) {
      bollard(U, s * (half - 8), -9);
      crate(U, s * (half - 10), -26, 6);
      B(s * (half - 10) - 6, 20, -32, s * (half - 10) + 6, 20, -20, cap);
    }
    if (depth >= 72) {
      for (const x of [s * 12, s * 28]) crate(U, x, rear + 17, 7);
      crate(U, s * 20, rear + 17, 6, 15);
      B(s * 20 - 6, 35, rear + 11, s * 20 + 6, 35, rear + 23, cap);
    }
  }
  // 石座双排柱、横枋、抱箍和绞筒。绳索贴着卷筒前沿落下。
  for (const x of [-25, 25]) {
    for (const z of [-27, -12]) {
      B(x - 5, 7, z - 5, x + 5, 10, z + 5, XP.brickW);
      B(x - 4, 11, z - 4, x + 4, 12, z + 4, XP.stoneL);
      B(x - 3, 13, z - 2, x + 3, 42, z + 2, XP.wood);
      for (const y of [14, 33, 38]) B(x - 3, y, z - 3, x + 3, y + 1, z + 3, XP.iron);
    }
    B(x - 3, 33, -31, x + 3, 38, -9, XP.woodD);
    B(x - 4, 41, -32, x + 4, 43, -6, XP.woodL);
    B(x - 4, 44, -32, x + 4, 44, -6, cap);
  }
  B(-31, 38, -29, 31, 42, -25, XP.wood);
  B(-31, 43, -29, 31, 43, -25, cap);
  B(-35, 35, -19, 35, 37, -15, XP.iron);
  B(-22, 32, -20, 22, 40, -14, XP.woodD);
  for (const x of [-14, 14]) {
    B(x - 4, 31, -21, x + 4, 41, -13, XP.ropeD);
    for (let dx = -3; dx <= 3; dx += 2) B(x + dx, 32, -22, x + dx, 40, -12, XP.rope);
  }
  // 辐条和转柄采取侧向剖面，西岸朝 -x，东岸朝 +x（局部坐标）。
  const a = wheelSide * 33;
  for (const s of [-1, 1]) {
    const y = 36 + s * 9, z = -17 + s * 9;
    B(a - 1, y - 1, -23, a + 1, y + 1, -11, XP.woodL);
    B(a - 1, 30, z - 1, a + 1, 42, z + 1, XP.woodL);
    for (const dz of [-7, 7]) B(a - 1, y - s * 2 - 1, -18 + dz, a + 1, y - s * 2 + 1, -16 + dz, XP.wood);
  }
  B(a - 1, 35, -25, a + 1, 37, -9, XP.wood);
  B(a - 1, 28, -18, a + 1, 44, -16, XP.wood);
  B(a - 2, 34, -19, a + 2, 38, -15, XP.ironL);
  B(a, 26, -18, wheelSide * 38, 28, -16, XP.woodL);
  if (sluice) {
    B(-20, 6, -27, 20, 6, 0, XP.water);
    B(-18, 6, -7, 6, 6, -3, XP.ice);
    B(-5, 6, -4, 15, 6, -2, XP.iceL);
    grille(B, -21, 21, -14, 7, 18);
    for (let y = 19; y <= 26; y += 4) {
      B(-22, y, -20, 22, y + 3, -13, XP.plank);
      B(-22, y, -13, 22, y, -13, XP.plankD);
    }
    for (const x of [-14, 14]) {
      B(x - 1, 16, -13, x + 1, 26, -11, XP.ironL);
      B(x, 27, -13, x + 1, 34, -12, XP.rope);
    }
    xuzhouRoof(B, -31, 31, -34, -4, 45, cap, 2, 3);
    icicles(B, -30, 30, -4, 44);
  } else {
    const y = wheelSide === 1 ? 10 : 17;
    B(-16, y, -23, 16, y + 2, -9, XP.woodD);
    for (const x of [-14, 14]) B(x - 1, y, -13, x, 34, -12, XP.rope);
    for (const x of [-6, 6]) crate(B, x, -16, 5, y + 3);
    for (const x of [-9, 9]) B(x - 2, y + 2, -11, x + 2, y + 13, -11, XP.red);
    B(-11, y + 14, -21, 11, y + 14, -11, cap);
  }
}

/** Exclusive Xiapi `#` infill: flooded canal halls, fortified rampart bastions, White Gate wings & low inward-facing south quays. */
export function xiapiInfill(kind: 'lane' | 'wall' | 'gate'): NonNullable<Locale['infill']> {
  return (c, { rect: q, shape, p, back, front }) => {
    const w = c.w, B = frame(w, q.x0, q.z0);
    const wc = M(q.x1) - M(q.x0), dc = M(q.z1) - M(q.z0);
    const W = q.x1 - q.x0, D = q.z1 - q.z0;
    const cap = capCol(p);
    const box = shape?.box;
    const exits = shape?.fixed?.exits;
    const roomId = shape?.fixed?.id;
    const touchesW = !!box && q.x0 <= box.x0 + 0.15, touchesE = !!box && q.x1 >= box.x1 - 0.15;
    const touchesN = !!box && q.z0 <= box.z0 + 0.15;
    const nearS = !front || (!!box && q.z1 >= box.z1 - 4.2);
    const lit = p.time !== 'day';

    clearShapeWalls(w, q, wc, dc, exits);

    // 0) Camera-side south foreground blocks ALWAYS stay low (y <= 15) & face cleanly inward toward the battle arena!
    if (nearS) {
      if (roomId === 'baimen') {
        // Low crenellated wet-brick south rampart corner battlements (max y = 13 => 0.91m, zero camera occlusion!)
        B(0, -1, 0, wc - 1, -1, dc - 1, XP.stoneDD);
        B(0, 0, 0, wc - 1, 6, dc - 1, XP.stoneD);
        B(0, 7, 0, wc - 1, 7, dc - 1, XP.brick);
        for (let x = 2; x <= wc - 6; x += 14) {
          B(x, 8, 0, Math.min(wc - 2, x + 8), 11, 5, XP.stone);
          B(x, 12, 0, Math.min(wc - 2, x + 8), 12, 5, cap);
        }
        return;
      }
      southWetQuay(B, wc, dc, cap, kind, !front ? 14 : 0);
      return;
    }

    const sluice = ((roomId === 'xp_sluice' || roomId === 'xp_zigzag') && touchesN && touchesE)
      || (roomId === 'xp_sluice' && touchesW && !touchesN && dc >= 96)
      || (roomId === 'xp_bellwall' && touchesW && !touchesN);
    const cargo = (roomId === 'xp_ferry' && touchesW && touchesN)
      || (roomId === 'xp_dockyard' && !touchesN && (touchesE || touchesW) && wc >= 80 && dc >= 80);
    const turned = !touchesN && roomId !== 'xp_bellwall';
    const width = turned ? dc : wc, depth = turned ? wc : dc;
    if ((sluice || cargo) && width >= 80 && depth >= 48) {
      submergedSkirt(B, 0, wc - 1, 0, dc - 1);
      B(0, 0, 0, wc - 1, 5, dc - 1, XP.brickW);
      B(0, 6, 0, wc - 1, 6, dc - 1, XP.stoneD);
      const half = Math.floor(width / 2);
      const x = M(q.x0) + (turned ? (touchesW ? wc - 1 : 0) : half);
      const z = M(q.z0) + (turned ? half : dc - 1);
      floodHoist(loc(w, x, z, turned ? (touchesW ? 1 : 3) : 0), half, depth, cap, sluice, touchesW ? -1 : 1);
      return;
    }

    // 0b) Baimen Boss City-Wall Architecture:
    //     - North-Center Monumental White Gate Tower (c6..12, r0..2): TRUE BRIGHT WHITE-LIME WALLS (+2 stops brighter than wall bricks!),
    //       stark black tiles, warm glowing windows & hanging eaves lanterns — podium & 1st floor clearly visible in 35° battle camera!
    //     - NE Bastion (c19..20, r0..1): Stone Flood-Sluice Pier flanking the destructible NE Ice-Dam Gate!
    //     - East 1-cell border strip: Low crenellated city-wall battlements!
    if (roomId === 'baimen') {
      // Narrow East parapet wall strip (c20, r2..9 / r11..13)
      if (W < 2.6 && touchesE) {
        B(0, -1, 0, wc - 1, -1, dc - 1, XP.stoneDD);
        B(0, 0, 0, wc - 1, 6, dc - 1, 0x6c7a86);
        B(0, 7, 0, wc - 1, 7, dc - 1, 0x8695a2);
        for (let z = 2; z <= dc - 6; z += 14) {
          B(wc - 6, 8, z, wc - 1, 11, Math.min(dc - 2, z + 8), 0x7c8b98);
          B(wc - 6, 12, z, wc - 1, 12, Math.min(dc - 2, z + 8), 0xc4d4e0);
        }
        return;
      }

      // NORTH-CENTER MONUMENTAL 3-STOREY WHITE GATE TOWER (白门楼: 真正白灰墙 + 黑瓦重檐 + 暖窗与檐下灯!)
      if (touchesN && !touchesE && W >= 9.0) {
        const x0 = 0, x1 = wc - 1, z0 = -36, z1 = dc - 1;
        // True bright lime-white plaster palette (+2 full stops brighter than medium cool-grey wall bricks!)
        const WHT   = 0xedf2f6;
        const WHT_S = 0xdce4ec;
        const WHT_D = 0xc6d0da;
        const POST  = 0x1c222a;
        const TILE  = 0x1c242c;
        const TILED = 0x121820;
        const TILEL = 0x2c3640;

        // Helper: bright whitewashed wall shell with crisp dark-timber bays
        const whiteWall = (ax0: number, ax1: number, az0: number, az1: number, y0: number, y1: number, bay = 22) => {
          B(ax0, y0, az0, ax1, y1, az1, WHT);
          B(ax0, y0, az0, ax1, y0 + 2, az1, WHT_S);
          for (let y = y0 + 10; y < y1; y += 12) {
            B(ax0, y, az1, ax1, y, az1, WHT_D);
            B(ax0, y, az0, ax1, y, az0, WHT_D);
          }
          // Dark timber corner columns & horizontal lintels framing the luminous white lime-plaster bays
          for (const px of [ax0, ax1 - 1]) {
            B(px, y0, az0, px + 1, y1, az0 + 1, POST);
            B(px, y0, az1 - 1, px + 1, y1, az1, POST);
          }
          for (let x = ax0 + bay; x <= ax1 - bay + 4; x += bay) {
            B(x, y0, az1 - 1, x + 1, y1, az1, POST);
            B(x, y0, az0, x + 1, y1, az0 + 1, POST);
          }
          B(ax0, y1 - 1, az0, ax1, y1, az1, POST);
          B(ax0, y0, az1, ax1, y0, az1, WHT_D);
        };

        // Helper: stark charcoal-black Xuzhou pitched roof with subtle frost ridge (high contrast against bright white walls!)
        const darkTowerRoof = (rx0: number, rx1: number, rz0: number, rz1: number, ry0: number, tiers = 2, th = 4) => {
          let ya = ry0, a = rx0, b = rx1, c0 = rz0, e = rz1;
          for (let i = 0; i < tiers; i++) {
            if (i > 0) { a += 4; b -= 4; c0 += 5; e -= 5; }
            if (a + 3 >= b || c0 + 3 >= e) break;
            B(a, ya, c0, b, ya + th - 1, e, TILE);
            if (i === 0) {
              B(a, ya, c0, b, ya, c0, TILED); B(a, ya, e, b, ya, e, TILED);
              B(a, ya, c0, a, ya, e, TILED); B(b, ya, c0, b, ya, e, TILED);
            }
            for (let x = a + 2; x <= b - 2; x += 5) B(x, ya + th - 1, c0, x, ya + th - 1, e, TILEL);
            ya += th;
          }
          if (tiers >= 3) {
            const mz = Math.round((c0 + e) / 2);
            B(a + 2, ya, mz - 2, b - 2, ya + 2, mz + 2, TILED);
            B(a + 2, ya + 3, mz - 1, b - 2, ya + 3, mz + 1, 0xcad8e4);
            B(a, ya, mz - 2, a + 3, ya + 5, mz + 2, TILED);
            B(b - 3, ya, mz - 2, b, ya + 5, mz + 2, TILED);
          }
        };

        // Grounded lower masonry podium extending down the exterior city cliff
        B(x0, -12, z0, x1, -1, z1, XP.stoneDD);
        // 1) Raised Carved Stone Tower Podium (台基, y = 0..16, bright limestone courses so podium reads cleanly in 35° combat!)
        B(x0, 0, z0, x1, 9, z1, 0x768592);
        for (let y = 3; y <= 9; y += 3) B(x0, y, z0, x1, y, z1, 0x5d6b77);
        B(x0, 10, z0, x1, 15, z1, 0x9aa9b6);
        B(x0, 16, z0, x1, 16, z1, 0xc2d0dc);
        // Low crenellated balustrade framing the podium edge facing south onto the boss plaza
        for (let x = 2; x <= x1 - 6; x += 14) {
          if (Math.abs(x - Math.floor(wc * 0.5)) < 16) continue; // open center ceremonial approach!
          B(x, 17, z1 - 3, Math.min(x1 - 1, x + 7), 20, z1, 0x9aa9b6);
          B(x, 21, z1 - 3, Math.min(x1 - 1, x + 7), 21, z1, 0xd4e0ea);
        }

        // 2) First Storey: Broad Luminous WHITE-LIME Gate Hall (白灰墙一层, y = 17..52) — prominently visible in 35° combat camera!
        const hx0 = x0 + 6, hx1 = x1 - 6, hz0 = z0 + 6, hz1 = z1 - 8;
        whiteWall(hx0, hx1, hz0, hz1, 17, 52, 24);
        // Grand recessed dark ceremonial gate portal right at center (y = 17..42)
        const gx = Math.floor((hx0 + hx1) * 0.5);
        B(gx - 12, 17, hz1 - 3, gx + 12, 41, hz1, XP.dark);
        B(gx - 14, 17, hz1 - 1, gx - 12, 43, hz1 + 1, POST);
        B(gx + 12, 17, hz1 - 1, gx + 14, 43, hz1 + 1, POST);
        B(gx - 15, 42, hz1 - 1, gx + 15, 44, hz1 + 2, POST);
        // Warm golden lantern-lit gate plaque & warm amber lattice windows on BOTH sides of the gate!
        B(gx - 8, 45, hz1 + 1, gx + 8, 50, hz1 + 2, POST);
        B(gx - 6, 46, hz1 + 2, gx + 6, 49, hz1 + 2, 0xd8a84e);
        for (const wx of [gx - 42, gx - 24, gx + 24, gx + 42]) {
          if (wx - 7 > hx0 + 3 && wx + 7 < hx1 - 3) {
            litLattice(B, wx - 7, wx + 7, hz1, 25, 39, lit, 0xffc048);
          }
        }
        // Side facade glowing windows (west & east white walls)
        for (const sx of [hx0, hx1]) {
          const wz = Math.floor((hz0 + hz1) * 0.62);
          B(sx, 26, wz - 6, sx, 38, wz + 6, XP.dark);
          B(sx, 27, wz - 5, sx, 37, wz + 5, 0xffbc44, 1);
          for (let z = wz - 4; z <= wz + 4; z += 3) B(sx, 27, z, sx, 37, z, POST);
          B(sx, 32, wz - 5, sx, 32, wz + 5, POST);
        }
        // First sweeping stark BLACK-TILE eave (一重黑瓦大檐, y = 53..61) + HANGING WARM EAVES LANTERNS (檐下灯!) + nooses!
        darkTowerRoof(hx0 - 8, hx1 + 8, hz0 - 6, hz1 + 9, 53, 2, 4);
        // Four warm glowing palace lanterns suspended beneath the front 1st-storey eave overhang!
        for (const lx of [gx - 52, gx - 18, gx + 18, gx + 52]) {
          if (lx > hx0 + 2 && lx < hx1 - 2) {
            B(lx, 50, hz1 + 6, lx, 52, hz1 + 6, POST); // suspension cord
            B(lx - 2, 44, hz1 + 4, lx + 2, 49, hz1 + 8, 0x8a2418); // red-lacquer lantern frame
            B(lx - 1, 45, hz1 + 5, lx + 1, 48, hz1 + 8, 0xffc444, 1); // warm glowing lantern core!
            B(lx - 2, 49, hz1 + 4, lx + 2, 49, hz1 + 8, POST);
            B(lx - 2, 44, hz1 + 4, lx + 2, 44, hz1 + 8, POST);
          }
        }
        for (const nx of [gx - 32, gx + 32]) {
          if (nx > hx0 + 6 && nx < hx1 - 6) noose(B, nx, hz1 + 7, 52, 22);
        }

        // 3) Second Storey: Stepped-In Luminous WHITE-LIME Pavilion (二层白灰重楼, y = 61..87)
        const s2x0 = hx0 + 16, s2x1 = hx1 - 16, s2z0 = hz0 + 10, s2z1 = hz1 - 8;
        whiteWall(s2x0, s2x1, s2z0, s2z1, 61, 87, 20);
        // Dark timber gallery rail + 3 warm glowing lattice windows across the 2nd floor
        B(s2x0 - 3, 61, s2z1 + 1, s2x1 + 3, 62, s2z1 + 5, POST);
        B(s2x0 - 3, 67, s2z1 + 4, s2x1 + 3, 67, s2z1 + 5, 0x564638);
        for (const wx of [gx - 28, gx, gx + 28]) {
          if (wx - 7 > s2x0 + 3 && wx + 7 < s2x1 - 3) {
            litLattice(B, wx - 7, wx + 7, s2z1, 69, 81, lit, 0xffc64c);
          }
        }
        darkTowerRoof(s2x0 - 8, s2x1 + 8, s2z0 - 7, s2z1 + 8, 88, 2, 4);

        // 4) Third Storey: Crowning White Belvedere & Stark Black Hip Roof (三层顶阁, top ~9.5m!)
        const s3x0 = s2x0 + 16, s3x1 = s2x1 - 16, s3z0 = s2z0 + 8, s3z1 = s2z1 - 8;
        if (s3x1 - s3x0 >= 22 && s3z1 - s3z0 >= 14) {
          whiteWall(s3x0, s3x1, s3z0, s3z1, 96, 114, 16);
          litLattice(B, gx - 8, gx + 8, s3z1, 100, 110, lit, 0xffca54);
          darkTowerRoof(s3x0 - 9, s3x1 + 9, s3z0 - 8, s3z1 + 8, 115, 3, 4);
        }

        // Flanking crimson war banners & warm braziers on SW & SE corners of the White Gate Tower podium
        for (const bx of [x0 + 6, x1 - 6]) {
          const dir = bx < gx ? 1 : -1;
          B(bx, 17, z1 - 5, bx + 1, 70, z1 - 4, POST);
          const f0 = Math.min(bx + dir * 2, bx + dir * 10), f1 = Math.max(bx + dir * 2, bx + dir * 10);
          B(f0, 52, z1 - 4, f1, 68, z1 - 4, XP.redD);
          B(f0, 66, z1 - 4, f1, 68, z1 - 4, XP.red);
        }
        for (const bx of [x0 + 16, x1 - 16]) {
          const bf = brazier(up(B, 17), bx, z1 - 5, lit, 5);
          if (lit) tryInfillLight(c, () => fireLight(c, p, [q.x0 + bf[0] * CELL, (17 + bf[1] + 4) * CELL, q.z0 + bf[2] * CELL], 1.25, 10.5));
        }
        return;
      }

      // NE Flood-Sluice Bastion Pier (c19..20, r0..1 — flanks the destructible NE Ice-Dam Sluice Gate!)
      if (touchesN && touchesE) {
        const x0 = 0, x1 = wc - 1 + 28, z0 = -24, z1 = dc - 1;
        B(x0, -12, z0, x1, 0, z1, XP.stoneDD);
        B(x0, 0, z0, x1, 14, z1, 0x62707c);
        B(x0, 15, z0, x1, 22, z1, 0x7a8996);
        B(x0, 23, z0, x1, 23, z1, 0xa8b8c4);
        B(0, 24, 0, 8, 34, Math.max(4, dc - 6), 0x6c7a86);
        B(0, 35, 0, 8, 35, Math.max(4, dc - 6), 0xc4d4e0);
        const bf = brazier(up(B, 24), 14, Math.max(4, dc - 10), lit, 5);
        if (lit) tryInfillLight(c, () => fireLight(c, p, [q.x0 + bf[0] * CELL, (24 + bf[1] + 3) * CELL, q.z0 + bf[2] * CELL], 0.9, 7.0));
        return;
      }
    }

    // 1) Narrow 1-cell partition strips: tall grounded wet brick rampart or canal wall (2.4m+, honest wall cap!)
    if (D < 2.6 || W < 2.6) {
      submergedSkirt(B, 0, wc - 1, 0, dc - 1);
      const alongX = W >= D;
      const H = 34;
      if (alongX) {
        const z0 = Math.max(2, Math.floor(dc / 2) - 5), z1 = Math.min(dc - 3, z0 + 10);
        B(0, 0, z0 - 1, wc - 1, 6, z1 + 1, XP.stoneD);
        B(0, 0, z0 - 1, wc - 1, 2, z1 + 1, XP.stoneDD);
        if (kind === 'lane') {
          plasterWall(B, 0, wc - 1, z0, z1, 7, H, { bay: 28 });
          B(-1, H + 1, z0 - 2, wc, H + 3, z1 + 2, XP.tile);
          B(0, H + 4, z0 - 1, wc - 1, H + 4, z1 + 1, cap);
        } else {
          B(0, 7, z0, wc - 1, H, z1, XP.stone);
          for (let y = 12; y < H; y += 6) B(0, y, z0, wc - 1, y, z1, XP.stoneD);
          for (let x = 0; x < wc; x += 14) {
            B(x, H + 1, z0, Math.min(wc - 1, x + 8), H + 6, z1, XP.stone);
            B(x, H + 7, z0, Math.min(wc - 1, x + 8), H + 7, z1, cap);
          }
        }
      } else {
        const x0 = Math.max(2, Math.floor(wc / 2) - 5), x1 = Math.min(wc - 3, x0 + 10);
        B(x0 - 1, 0, 0, x1 + 1, 6, dc - 1, XP.stoneD);
        B(x0, 7, 0, x1, H, dc - 1, kind === 'lane' ? XP.plaster : XP.stone);
        B(x0 - 1, H + 1, 0, x1 + 1, H + 3, dc - 1, XP.tile);
        B(x0, H + 4, 0, x1, H + 4, dc - 1, cap);
      }
      return;
    }

    // 2) Substantial blocks: bleed off-camera on touched perimeter edges (guarded against adjacent open exit gateFrames!)
    const blocksExitW = !!exits?.some(ex => ex.side === 'left' && ex.z >= q.z0 - 2.6 && ex.z <= q.z1 + 2.6);
    const blocksExitE = !!exits?.some(ex => ex.side === 'right' && ex.z >= q.z0 - 2.6 && ex.z <= q.z1 + 2.6);
    const blocksExitN = !!exits?.some(ex => ex.side === 'back' && ex.x >= q.x0 - 2.6 && ex.x <= q.x1 + 2.6);
    const extW = touchesW && !blocksExitW ? 64 : 0;
    const extE = touchesE && !blocksExitE ? 64 : 0;
    const extN = touchesN && !blocksExitN ? 56 : 0;
    const x0 = -extW, x1 = wc - 1 + extE, z0 = -extN, z1 = dc - 1;
    submergedSkirt(B, x0, x1, z0, z1);

    if (kind === 'lane') {
      // Flooded Xuzhou Canal House: 2-storey white-plaster + dark-timber hall standing on a grounded stone quay
      const isLandmark = touchesN && touchesW && !blocksExitN && !blocksExitW && wc >= 44 && dc >= 34;
      const H = isLandmark ? 54 : (back ? 42 : 48);
      // Flood-stained masonry quay base extending full footprint; recess house front wall 6 cells when dc >= 28 for a dry quay stoop!
      const recessS = dc >= 28 ? 6 : 0;
      const wz1 = z1 - recessS;
      B(x0, 0, z0, x1, 6, z1, XP.stoneDD);
      B(x0, 6, z0, x1, 6, z1, XP.stone);
      B(x0, 7, z0, x1, 10, wz1, XP.stoneD);
      B(x0, 11, z0, x1, 11, wz1, XP.line);
      plasterWall(B, x0, x1, z0, wz1, 12, H, { bay: 30 });
      // Ground-floor lattice windows with warm glowing lantern cores FLUSH at outer face wz1
      for (const wx of [Math.round(wc * 0.28), Math.round(wc * 0.72)].filter(v => v > 12 && v < wc - 12)) {
        litLattice(B, wx - 6, wx + 6, wz1, 18, 27, lit, 0xd89c4a);
      }
      // 2nd-storey waist eave (腰檐) & upper timber balcony windows when tall
      if (H >= 46) {
        B(x0 - 2, 31, z0 - 2, x1 + 2, 32, wz1 + 3, XP.woodD);
        B(x0 - 2, 33, wz1 + 1, x1 + 2, 34, wz1 + 4, XP.tile);
        B(x0 - 2, 35, wz1 + 2, x1 + 2, 35, wz1 + 4, cap);
        for (const wx of [Math.round(wc * 0.25), Math.round(wc * 0.55), Math.round(wc * 0.80)].filter(v => v > 10 && v < wc - 10)) {
          litLattice(B, wx - 5, wx + 5, wz1, 38, Math.min(H - 4, 46), lit, 0xd89c4a);
        }
      }
      const rTop = xuzhouRoof(B, x0 - (blocksExitW ? 0 : 3), x1 + (blocksExitE ? 0 : 3), z0 - (blocksExitN ? 0 : 3), wz1 + 3, H + 1, cap, H >= 46 ? 3 : 2, 5);
      icicles(B, Math.max(0, x0), Math.min(wc - 1, x1), wz1 + 3, H, 3);

      // Iconic 3-Storey Canal Watch-Pavilion Landmark on primary NW block (banner pole clear OUTSIDE roof eave!)
      if (isLandmark) {
        const tx = Math.min(wc - 26, Math.max(14, Math.floor(wc * 0.42)));
        const tz = Math.min(wz1 - 18, Math.max(10, Math.floor(dc * 0.36)));
        const baseY = rTop - 4;
        B(tx - 15, baseY - 2, tz - 14, tx + 15, baseY + 18, tz + 14, XP.plaster);
        for (const ax of [-15, 13]) for (const az of [-14, 12]) B(tx + ax, baseY - 2, tz + az, tx + ax + 2, baseY + 20, tz + az + 2, XP.woodD);
        litLattice(B, tx - 7, tx + 7, tz + 14, baseY + 4, baseY + 13, lit, 0xd8a04a);
        B(tx - 18, baseY + 19, tz - 17, tx + 18, baseY + 20, tz + 17, XP.woodD);
        xuzhouRoof(B, tx - 21, tx + 21, tz - 20, tz + 20, baseY + 21, cap, 2, 4);
        // Crimson winter fortress banner pole placed OUTSIDE the 3rd-tier roof eave (tx + 23 > tx + 21) & anchored on main roof deck!
        const bpx = tx + 23;
        if (bpx + 8 <= x1) {
          B(bpx, H + 1, tz + 8, bpx + 1, baseY + 36, tz + 9, XP.woodD);
          B(bpx + 2, baseY + 20, tz + 8, bpx + 9, baseY + 34, tz + 9, XP.redD);
          B(bpx + 2, baseY + 32, tz + 8, bpx + 9, baseY + 34, tz + 9, XP.red);
        }
      }
      // Supply crate resting cleanly OUTSIDE the recessed front wall on the dry stone quay (y = 0 on up(B, 7), zero wall burial!)
      if (recessS >= 6 && wc >= 36) {
        const Q = up(B, 7);
        const cx = 10, cz = dc - 4;
        crate(Q, cx, cz, 2, 0);
        Q(cx - 2, 5, cz - 2, cx + 2, 5, cz + 2, cap);
      }
      return;
    }

    // 3) Fortified City Rampart Bastions & White Gate Tower Wings (kind === 'wall' | 'gate')
    const isPrimaryBastion = touchesN && touchesW && !blocksExitN && !blocksExitW && wc >= 46 && dc >= 36;
    const isSecondaryBastion = touchesN && touchesE && !blocksExitN && !blocksExitE && wc >= 38 && dc >= 34;
    const baseH = isPrimaryBastion ? 42 : (isSecondaryBastion ? 36 : 30);

    // Solid flood-stained fortified masonry bastion base
    B(x0, 0, z0, x1, baseH, z1, XP.stone);
    B(x0, 0, z0, x1, 6, z1, XP.stoneDD);
    B(x0, 7, z0, x1, 14, z1, XP.brickW);
    B(x0, 15, z0, x1, 15, z1, XP.line);
    for (let y = 20; y < baseH; y += 5) B(x0, y, z0, x1, y, z1, XP.stoneD);

    // Recessed vertical arrow slits with stone lintels on arena-facing masonry walls of non-primary bastions
    if (!isPrimaryBastion && baseH >= 28 && wc >= 26) {
      for (let ax = 10; ax <= wc - 10; ax += 18) {
        B(ax - 1, 18, z1, ax + 1, 25, z1, XP.dark);
        B(ax - 2, 26, z1, ax + 2, 26, z1, XP.stoneL);
        B(ax - 2, 17, z1, ax + 2, 17, z1, XP.stoneD);
      }
    }

    // Crenellated battlements facing the street with crisp frost caps
    for (let x = x0; x <= x1; x += 14) {
      B(x, baseH + 1, z1 - 4, Math.min(x1, x + 8), baseH + 6, z1, XP.stone);
      B(x, baseH + 7, z1 - 4, Math.min(x1, x + 8), baseH + 7, z1, cap);
    }
    B(x0, baseH + 1, z0, x1, baseH + 1, z1 - 5, XP.stoneD);

    const U = up(B, baseH + 2);
    let brazierPos: [number, number] | null = null;

    if (isPrimaryBastion) {
      // Towering 2-storey Double-Eave Corner Watchtower recessed cleanly behind front merlons (real human scale: 34-cell lower + 22-cell upper!)
      const eastReserve = wc >= 74 && dc >= 40 ? 28 : 16;
      const px0 = Math.max(x0 + 8, -20), px1 = wc - eastReserve, pz0 = Math.max(z0 + 8, -16), pz1 = dc - 14;
      plasterWall(U, px0, px1, pz0, pz1, 0, 34, { bay: 20 });
      for (const wx of [Math.round((px0 + px1) * 0.35), Math.round((px0 + px1) * 0.72)]) {
        if (wx > px0 + 8 && wx < px1 - 8) {
          litLattice(U, wx - 6, wx + 6, pz1, 11, 24, lit, 0xd8a04a);
        }
      }
      xuzhouRoof(U, px0 - 5, px1 + 5, pz0 - 5, pz1 + 6, 35, cap, 2, 4);
      if (roomId === 'baimen' || kind === 'gate') {
        for (const nx of [Math.max(px0 + 6, px1 - 30), Math.max(px0 + 18, px1 - 12)]) {
          if (nx < px1 - 4) noose(U, nx, pz1 + 5, 34, 15);
        }
      }
      const u2x0 = Math.max(px0 + 10, 2), u2x1 = px1 - 8, u2z0 = Math.max(pz0 + 8, -6), u2z1 = pz1 - 6;
      if (u2x1 - u2x0 >= 22 && u2z1 - u2z0 >= 18) {
        plasterWall(U, u2x0, u2x1, u2z0, u2z1, 43, 64, { bay: 16 });
        const mx = Math.round((u2x0 + u2x1) / 2);
        litLattice(U, mx - 6, mx + 6, u2z1, 48, 59, lit, 0xd8a650);
        xuzhouRoof(U, u2x0 - 6, u2x1 + 6, u2z0 - 6, u2z1 + 6, 65, cap, 2, 4);
      }
      U(wc - 6, 0, dc - 9, wc - 5, 56, dc - 8, XP.woodD);
      U(wc - 16, 42, dc - 8, wc - 7, 55, dc - 8, XP.redD);
      U(wc - 16, 53, dc - 8, wc - 7, 55, dc - 8, XP.red);
      if (eastReserve >= 28) brazierPos = [wc - 14, dc - 16];
    } else if (isSecondaryBastion) {
      // Full-height open timber garrison arrow-shed (34 voxels = 2.38m clear headroom!) recessed for west brazier terrace
      const px0 = wc >= 46 ? 20 : 10, px1 = Math.min(x1 - 8, wc + 16), pz0 = Math.max(z0 + 8, -10), pz1 = dc - 15;
      for (const px of [px0, Math.round((px0 + px1) / 2), px1 - 2]) {
        for (const pz of [pz0, pz1 - 2]) U(px, 0, pz, px + 2, 34, pz + 2, XP.woodD);
      }
      plasterWall(U, px0, px1, pz0, pz0 + 3, 0, 33, { bay: 18 });
      xuzhouRoof(U, px0 - 4, px1 + 4, pz0 - 4, pz1 + 4, 35, cap, 2, 4);
      sackRow(U, Math.max(px0, 18), Math.min(wc - 8, px0 + 22), dc - 11, dc - 7, 2, cap);
      if (wc >= 46 && dc >= 34) brazierPos = [9, dc - 14];
    } else {
      // Enriched mid-flank bastion: ZERO tiny 1.1m dollhouse sheds! Real military bastion gear: crimson war banner + spear rack + sandbags + crates + brazier!
      if (wc >= 24 && dc >= 20) {
        sackRow(U, 6, Math.min(wc - 20, 24), dc - 10, dc - 6, 2, cap);
      }
      if (wc >= 32 && dc >= 24) {
        // Tall crimson garrison war banner pole rising cleanly from the bastion deck
        const fx = 9, fz = 8;
        U(fx - 2, 0, fz - 2, fx + 2, 3, fz + 2, XP.stoneD);
        U(fx, 4, fz, fx + 1, 46, fz + 1, XP.woodD);
        U(fx + 2, 32, fz, fx + 11, 45, fz + 1, XP.redD);
        U(fx + 2, 43, fz, fx + 11, 45, fz + 1, XP.red);
      }
      // Grounded frost-dusted supply crates in back-east quadrant (y = 0 on U, zero floating voxels!)
      if (wc >= 28 && dc >= 24) {
        const cx = wc - 9, cz = 9;
        crate(U, cx, cz, 3, 0);
        U(cx - 3, 7, cz - 3, cx + 3, 7, cz + 3, cap);
      }
      if (wc >= 38 && dc >= 36) {
        brazierPos = [wc - 10, dc - 14];
      }
    }

    // Warm lit iron fire brazier perched ONLY on verified unobstructed deck spot (strictly clear of merlons/walls/sheds, <= 3 lights/room)
    if (brazierPos) {
      const [bx, bz] = brazierPos;
      const bf = brazier(U, bx, bz, lit, 5);
      if (lit) {
        tryInfillLight(c, () => fireLight(c, p, [q.x0 + bf[0] * CELL, (baseH + 2 + bf[1] + 3) * CELL, q.z0 + bf[2] * CELL], 0.8, 5.5));
      }
    }
  };
}

/** Distant atmospheric misty river-fortress & snow-dusted Xuzhou mountain skyline + detailed flanking flooded canal houses */
export function xiapiDistantBackdrop(c: Ctx, f: { layout: Layout; p: Place; arena?: { shape?: import('../roomShape').ShapePlan } }, kind: 'lane' | 'wall' | 'gate') {
  const w = c.w, r = f.p.rnd, cap = capCol(f.p);
  const addMass = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, topC?: number, lowC?: number) => {
    plot(w).masses.push({
      x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0, y1, z0: Math.min(z0, z1), z1: Math.max(z0, z1),
      cx: 0, cz: 0, top: topC ?? tone(side, 1.12), side, low: lowC ?? tone(side, 0.76), band: 6,
    });
  };
  const farZ = Math.min(PLAY.z0 - 13, SZ(-22));

  // 1) Distant misty 3-storey Xuzhou city watchtowers & outer fortress silhouettes (grounded to y = -12 in flood bed!)
  for (const [cxM, dzM, wM, dM, tiers] of [
    [-32, -10, 14, 10, [[44, 0x4f5a64], [8, 0x2a3138], [30, 0x76828c], [8, 0x2a3138], [22, 0x6c7882], [9, 0x2a3138]]],
    [  0, -15, 22, 12, [[54, 0x55606a], [9, 0x2a3138], [36, 0x828e98], [9, 0x2a3138], [26, 0x76828c], [10, 0x2a3138]]],
    [ 34, -11, 15, 10, [[46, 0x4f5a64], [8, 0x2a3138], [32, 0x76828c], [8, 0x2a3138]]],
  ] as Array<[number, number, number, number, Array<[number, number]>]>) {
    const cx = M(cxM), cz = M(farZ + dzM);
    let hw = M(wM / 2), hd = M(dM / 2), y = -12;
    for (let ti = 0; ti < tiers.length; ti++) {
      const [hh, col] = tiers[ti];
      const isRoof = ti % 2 === 1;
      const rh = isRoof ? hw + 6 : hw, rd = isRoof ? hd + 5 : hd;
      const spanH = ti === 0 ? hh + 11 : hh;
      addMass(cx - rh, y, cz - rd, cx + rh, y + spanH, cz + rd, col, isRoof ? cap : tone(col, 1.08), tone(col, 0.75));
      y += spanH + 1;
      if (isRoof) { hw = Math.max(12, Math.round(hw * 0.78)); hd = Math.max(10, Math.round(hd * 0.78)); }
    }
  }
  // 2) (Receding winter mountain ridges & cold floodwater horizon line now built in 3-layer farHorizon.ts!)

  // 3) On drawn fixed rooms, populate flanking East & West outer flooded canal houses (farHouse-grade detail, grounded to y = -12!)
  const drawn = f.layout.drawn;
  if (!drawn) return;
  const blocksExit = (side: 'left' | 'right', z: number) => {
    const ex = drawn[side];
    return !!ex && Math.abs(z - ex.z) < 4.2;
  };
  const checkEmpty = (X0: number, Z0: number, X1: number, Z1: number) => {
    for (let x = X0; x <= X1; x += 6) for (let z = Z0; z <= Z1; z += 6) {
      if (w.has(x, 8, z) || w.has(x, 22, z)) return false;
    }
    return true;
  };
  const wClears = usesMixedWater(f.arena?.shape) ? naturalWaterClearRects(f.arena?.shape, 1.0) : [];
  for (const side of [-1, 1] as const) {
    const sideName = side < 0 ? 'left' : 'right';
    const edgeX = side < 0 ? PLAY.x0 : PLAY.x1;
    for (let i = 0; i < 3; i++) {
      const zc = PLAY.z0 + 3.2 + i * ((PLAY.z1 - PLAY.z0 - 7.5) / 2);
      if (zc > PLAY.z1 - 4.2) continue; // keep camera-side south water open
      if (blocksExit(sideName, zc)) continue;
      const xc = edgeX + side * (5.8 + (i % 2) * 1.4);
      if (wClears.some(rc => xc + 2.0 > rc.x0 && xc - 2.0 < rc.x1 && zc + 2.0 > rc.z0 && zc - 2.0 < rc.z1)) continue;
      const cx = M(xc), cz = M(zc);
      if (!checkEmpty(cx - 30, cz - 24, cx + 30, cz + 24)) continue;
      const hw = 24 + Math.floor(r(350 + i + (side > 0 ? 15 : 0)) * 5);
      const hd = 22 + Math.floor(r(370 + i + (side > 0 ? 15 : 0)) * 5);
      const hh = kind === 'lane' ? (32 + (i % 2) * 10) : (36 + (i % 2) * 10);
      farHouse(c, xc, zc, hw, hd, hh, cap, {
        cut: r(390 + i + (side > 0 ? 9 : 0)) < 0.25,
        stone: kind !== 'lane' && i % 2 === 1,
      });
      if (i === 1) deadWillow(c, xc + side * 3.8, zc + 1.4, 5.6, f.p.seed + 300 + i + (side > 0 ? 40 : 0));
    }
  }
}

/** Street-edge & quay micro-detail for all Xiapi rooms: refined frost reeds, wet stone chips & low wall-root sandbag/stone clusters */
export function xiapiEdgeDress(c: Ctx, f: { layout: Layout; p: Place }) {
  const w = c.w, sd = f.p.seed;
  const solidDryLand = (X: number, Z: number) => {
    if (w.has(X, 0, Z) || w.has(X, 1, Z) || w.has(X, 6, Z) || !w.has(X, -1, Z)) return false;
    // Require full solid ground footprint (±0.49m) so ZERO frost tufts ever land on bridges or hang off canal curbs/water!
    for (const dx of [-7, 0, 7]) for (const dz of [-7, 0, 7]) {
      if (!w.has(X + dx, -1, Z + dz)) return false;
    }
    return true;
  };
  const nearWall = (x: number, z: number) => {
    const X = M(x), Z = M(z);
    if (!solidDryLand(X, Z)) return false;
    return w.has(X + 9, 6, Z) || w.has(X - 9, 6, Z) || w.has(X, 6, Z + 9) || w.has(X, 6, Z - 9);
  };
  // Removed oversized flat 'xpstone' cardboard strips; keep only subtle frost tufts strictly tucked at dry wall roots
  for (const [kind, count, sMin, sMax, salt, yOff] of [
    ['xpfrost', 36, 0.34, 0.52, 13, 0],
  ] as const) {
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 24) {
      tries++;
      const x = PLAY.x0 + 0.45 + hash(tries, sd + salt, 7) * (PLAY.x1 - PLAY.x0 - 0.9);
      const z = PLAY.z0 + 0.45 + hash(tries, sd + salt, 11) * (PLAY.z1 - PLAY.z0 - 0.9);
      if (!nearWall(x, z)) continue;
      const y = ground(c, x, z); if (y == null || y > 0.06) continue;
      c.cards.add(kind, x, z, { y: y + yOff, s: sMin + hash(tries, sd, salt + 5) * (sMax - sMin), tint: 0xffffff });
      placed++;
    }
  }
}
