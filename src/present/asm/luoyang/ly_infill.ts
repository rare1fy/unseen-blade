// 第二关 · 洛阳余烬 建筑填充（ly_infill.ts）：
// 彻底取代 shapeBuild 的灰盒围墙，按地点（铜驼道 road / 焦梁坊 ward / 铸钱场 mint）与方位打造东汉废都洛阳的建筑群：
//  1) 铜驼道（road）：向场外延伸的焦朱重檐汉代宫殿、柱廊与三层大阙（严格落于完好半侧），内院断阁残台与剥落朱漆宫墙；
//  2) 焦梁坊（ward）：低矮密集的焦木夯土里坊民居、烧空商铺排屋与夯土坊墙（与高大朱漆宫殿一眼拉开）；
//  3) 铸钱场（mint）：黑砖铁箍冶炼工坊、高耸烟囱与炉前铜锭钱范平台；
//  4) 南侧靠镜头前景块（nearS）严格压低至 y ≤ 15（≤ 1.05m），永不遮挡战斗镜头，同时保护所有出口 gateFrame；
//  5) 硬性约束：rect 内每格在 y = 5 保持 100% 实心台基覆盖（满足 roomMaps.test.ts ≥ 60% 校验），零浮空体素，点光源 ≤ 4/间。
import type { Ctx } from '../../scenes/stage';
import { loc, type Bx } from '../../scenes/k_village';
import type { Locale, Place, Rect } from '../types';
import type { FixedPlan } from '../roomShape';
import { M } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import {
  frame, up, palaceWall, earthWall, charPost, ingots, qianfan, heap, rubble, emberHeap, fireBasin, smoke, fireLight, blastFurnace, LY,
} from './ly_kit';
import { smallFurnace } from './ly_mint_props';

type ExitSpec = FixedPlan['exits'][number];
interface CellBox { x0: number; x1: number; z0: number; z1: number }

const INFILL_LIGHTS = new WeakMap<Ctx['w'], number>();
const MAX_INFILL_LIGHTS = 4;

function tryInfillLight(c: Ctx, fn: () => void) {
  if (typeof (c as Partial<Ctx>).light !== 'function') return;
  const used = INFILL_LIGHTS.get(c.w) ?? 0;
  if (used >= MAX_INFILL_LIGHTS) return;
  INFILL_LIGHTS.set(c.w, used + 1);
  fn();
}

/** Conservative voxel-space bounding boxes around every drawn exit's gateFrame (posts, lintel & roof overhang). */
function exitGateBoxes(exits: ExitSpec[] | undefined): CellBox[] {
  if (!exits?.length) return [];
  return exits.map(ex => {
    if (ex.side === 'back') {
      return { x0: M(ex.x - 2.4), x1: M(ex.x + 2.4), z0: M(ex.z - 1.3), z1: M(ex.z + 0.5) };
    }
    if (ex.side === 'left') {
      return { x0: M(ex.x - 1.3), x1: M(ex.x + 0.5), z0: M(ex.z - 2.4), z1: M(ex.z + 2.4) };
    }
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

/** Clear shapeBuild's uniform perimeter wall cage (up to y = 74 for raised tall walls) without slicing open gateFrames. */
function clearShapeWalls(w: Ctx['w'], q: Rect, wc: number, dc: number, exits?: ExitSpec[]) {
  const X0 = M(q.x0), Z0 = M(q.z0);
  const gates = exitGateBoxes(exits);
  if (!gates.length) {
    w.box(X0, 0, Z0, X0 + wc - 1, 74, Z0 + dc - 1, null);
  } else {
    for (let x = X0; x < X0 + wc; x++) {
      for (let z = Z0; z < Z0 + dc; z++) {
        const yMax = inAnyBox(gates, x, z) ? 52 : 74;
        for (let y = 0; y <= yMax; y++) w.set(x, y, z, null);
      }
    }
  }
  const trimRim = (wx: number, wz: number) => {
    if (inAnyBox(gates, wx, wz)) return;
    if (w.has(wx, 28, wz) || w.has(wx, 32, wz) || w.has(wx, 44, wz) || w.has(wx, 48, wz)) return;
    for (let y = 33; y <= 74; y++) w.set(wx, y, wz, null);
  };
  for (let x = -1; x <= wc; x++) { trimRim(X0 + x, Z0 - 1); trimRim(X0 + x, Z0 + dc); }
  for (let z = 0; z < dc; z++) { trimRim(X0 - 1, Z0 + z); trimRim(X0 + wc, Z0 + z); }
}

/** Compute per-edge roof overhang allowance (0 on any side facing a nearby open exit so roofs never slice gateFrames). */
function roofOverhangs(q: Rect, exits?: ExitSpec[]) {
  const over = { w: 3, e: 3, n: 3, s: 3 };
  if (!exits?.length) return over;
  for (const ex of exits) {
    if (ex.side === 'back') {
      if (ex.z >= q.z0 - 2.6 && ex.z <= q.z1 + 2.6) {
        if (ex.x >= q.x1 - 0.2 && ex.x <= q.x1 + 2.6) over.e = 0;
        if (ex.x <= q.x0 + 0.2 && ex.x >= q.x0 - 2.6) over.w = 0;
      }
      if (ex.x >= q.x0 - 2.6 && ex.x <= q.x1 + 2.6 && ex.z <= q.z0 + 0.2) over.n = 0;
    } else if (ex.side === 'left') {
      if (ex.x >= q.x0 - 2.6 && ex.x <= q.x1 + 2.6) {
        if (ex.z >= q.z1 - 0.2 && ex.z <= q.z1 + 2.6) over.s = 0;
        if (ex.z <= q.z0 + 0.2 && ex.z >= q.z0 - 2.6) over.n = 0;
      }
      if (ex.z >= q.z0 - 2.6 && ex.z <= q.z1 + 2.6 && ex.x <= q.x0 + 0.2) over.w = 0;
    } else {
      if (ex.x >= q.x0 - 2.6 && ex.x <= q.x1 + 2.6) {
        if (ex.z >= q.z1 - 0.2 && ex.z <= q.z1 + 2.6) over.s = 0;
        if (ex.z <= q.z0 + 0.2 && ex.z >= q.z0 - 2.6) over.n = 0;
      }
      if (ex.z >= q.z0 - 2.6 && ex.z <= q.z1 + 2.6 && ex.x >= q.x1 - 0.2) over.e = 0;
    }
  }
  return over;
}

/** Heavy Han imperial ribbed charcoal-tile hip roof (supports ridge along X or Z, plus optional half-collapsed cut!) */
function imperialRoof(
  B: Bx, x0: number, x1: number, z0: number, z1: number, y0: number,
  o: { alongZ?: boolean; cutMin?: boolean; cutMax?: boolean; tiers?: number; th?: number; finials?: boolean } = {},
) {
  const tiers = o.tiers ?? 3, th = o.th ?? 4, finials = o.finials !== false;
  let ya = y0;
  let a = x0, b = x1, c = z0, e = z1;
  for (let i = 0; i < tiers; i++) {
    const step = i === 0 ? 0 : 5;
    if (o.alongZ) {
      a += step; b -= step;
      if (i > 0 && !o.cutMin) c += 3;
      if (i > 0 && !o.cutMax) e -= 3;
    } else {
      c += step; e -= step;
      if (i > 0 && !o.cutMin) a += 3;
      if (i > 0 && !o.cutMax) b -= 3;
    }
    if (a + 3 >= b || c + 3 >= e) break;
    B(a, ya, c, b, ya + th - 1, e, LY.tile);
    if (i === 0) {
      B(a, ya, c, b, ya, c, LY.tileD); B(a, ya, e, b, ya, e, LY.tileD);
      B(a, ya, c, a, ya, e, LY.tileD); B(b, ya, c, b, ya, e, LY.tileD);
    }
    if (o.alongZ) {
      for (let z = c + 2; z <= e - 2; z += 5) B(a, ya + th - 1, z, b, ya + th - 1, z, LY.tileL);
    } else {
      for (let x = a + 2; x <= b - 2; x += 5) B(x, ya + th - 1, c, x, ya + th - 1, e, LY.tileL);
    }
    ya += th;
  }
  if (o.alongZ) {
    const mx = Math.round((a + b) / 2);
    B(mx - 2, ya, c, mx + 2, ya + 2, e, LY.tileD);
    B(mx - 1, ya + 3, c, mx + 1, ya + 3, e, LY.tileL);
    if (finials) {
      if (!o.cutMin) B(mx - 2, ya + 3, c, mx + 2, ya + 6, c + 3, LY.tileD);
      if (!o.cutMax) B(mx - 2, ya + 3, e - 3, mx + 2, ya + 6, e, LY.tileD);
    }
    if (o.cutMin) for (let x = x0 + 4; x <= x1 - 4; x += 7) B(x, y0 + 1, z0 - 3, x + 1, y0 + 2, z0, LY.char);
    if (o.cutMax) for (let x = x0 + 4; x <= x1 - 4; x += 7) B(x, y0 + 1, z1, x + 1, y0 + 2, z1 + 3, LY.char);
  } else {
    const mz = Math.round((c + e) / 2);
    B(a, ya, mz - 2, b, ya + 2, mz + 2, LY.tileD);
    B(a, ya + 3, mz - 1, b, ya + 3, mz + 1, LY.tileL);
    if (finials) {
      if (!o.cutMin) B(a, ya + 3, mz - 2, a + 3, ya + 6, mz + 2, LY.tileD);
      if (!o.cutMax) B(b - 3, ya + 3, mz - 2, b, ya + 6, mz + 2, LY.tileD);
    }
    if (o.cutMin) for (let z = z0 + 4; z <= z1 - 4; z += 7) B(x0 - 3, y0 + 1, z, x0, y0 + 2, z + 1, LY.char);
    if (o.cutMax) for (let z = z0 + 4; z <= z1 - 4; z += 7) B(x1, y0 + 1, z, x1 + 3, y0 + 2, z + 1, LY.char);
  }
  return ya + 4;
}

/** Camera-safe south foreground plinth/ruin (strictly y <= 15 = 1.05m, 100% solid at y = 5 for roomMaps.test.ts). */
function southForegroundBlock(
  c: Ctx, q: Rect, B: Bx, wc: number, dc: number, p: Place,
  place: 'road' | 'ward' | 'mint', extS: number,
) {
  const az1 = dc - 1 + extS;
  const plinthC = place === 'mint' ? LY.brickD : place === 'ward' ? LY.earthD : LY.stoneD;
  const capC = place === 'mint' ? LY.charD : place === 'ward' ? LY.brickD : LY.stone;
  B(-1, -1, -1, wc, -1, az1 + 1, place === 'mint' ? LY.slag : LY.ashD);
  B(0, 0, 0, wc - 1, 5, az1, plinthC);
  B(0, 6, 0, wc - 1, 6, az1, capC);
  // plinth cornice molding along inward-facing north/side edges
  B(0, 3, 0, wc - 1, 3, 0, LY.stoneDD);
  B(0, 3, 0, 0, 3, dc - 1, LY.stoneDD);
  B(wc - 1, 3, 0, wc - 1, 3, dc - 1, LY.stoneDD);

  const U = up(B, 7); // U y = 0..8 => world y = 7..15 (strictly <= 15!)
  const cx = Math.floor(wc / 2), cz = Math.floor(dc / 2);

  if (place === 'mint') {
    // Low iron-banded slag parapet on the south lip + copper ingots, coin moulds & coal mound
    if (dc >= 16) {
      const pz0 = Math.max(2, dc - 7), pz1 = dc - 2;
      U(2, 0, pz0, wc - 3, 5, pz1, LY.brickD);
      U(2, 3, pz0, wc - 3, 3, pz1, LY.iron);
      U(2, 6, pz0, wc - 3, 6, pz1, LY.char);
    }
    if (wc >= 24 && dc >= 20) {
      ingots(U, Math.min(wc - 9, cx + 6), Math.max(8, cz - 2), 2);
      heap(U, Math.max(9, cx - 7), Math.max(8, cz - 2), 7, 6, 2, LY.slag, LY.charL);
      qianfan(U, cx, Math.min(dc - 10, cz + 4), 0, { bronze: true });
    } else if (wc >= 14 && dc >= 14) {
      ingots(U, cx, cz, 2);
    }
    return;
  }

  if (place === 'ward') {
    // Low broken rammed-earth house sill wall + charred rafters + brick rubble
    if (wc >= dc && dc >= 16) {
      const pz0 = Math.max(2, dc - 6), pz1 = dc - 2;
      U(2, 0, pz0, wc - 3, 4, pz1, LY.earth);
      U(2, 2, pz0, wc - 3, 2, pz1, LY.earthD);
      U(2, 5, pz0, wc - 3, 5, pz1, LY.charL);
    } else if (wc >= 16) {
      U(2, 0, 2, 6, 5, dc - 3, LY.earth);
      U(2, 5, 2, 6, 5, dc - 3, LY.charL);
    }
    if (wc >= 24 && dc >= 20) {
      rubble(U, cx, Math.max(8, cz - 2), Math.min(10, Math.floor(wc * 0.28)), Math.min(8, Math.floor(dc * 0.25)), 2, { beam: true });
      U(4, 0, 4, Math.min(wc - 5, 16), 1, 6, LY.char);
    }
    return;
  }

  // 'road': scorched imperial stone balustrade stub + snapped crimson column stumps (max y = 15) + rubble
  if (wc >= dc && dc >= 18) {
    const pz0 = Math.max(2, dc - 6), pz1 = dc - 2;
    U(2, 0, pz0, wc - 3, 5, pz1, LY.earth);
    U(2, 0, pz0, wc - 3, 4, pz0, LY.redD);
    U(2, 5, pz0, wc - 3, 6, pz1, LY.charL);
  }
  if (wc >= 26 && dc >= 22) {
    // Snapped column stumps inset >= 5 cells onto plinth; broken height 7 => U top 8 => world y = 15
    charPost(U, 6, Math.max(6, cz - 2), 7, { broken: true, charAt: 4 });
    if (wc >= 42) charPost(U, wc - 7, Math.max(6, cz - 2), 6, { broken: true, charAt: 3 });
    rubble(U, cx, Math.max(8, cz), Math.min(10, Math.floor(wc * 0.24)), Math.min(8, Math.floor(dc * 0.24)), 2, { beam: true });
  } else if (wc >= 16 && dc >= 16) {
    rubble(U, cx, cz, Math.min(6, Math.floor(wc * 0.28)), Math.min(6, Math.floor(dc * 0.28)), 2, { beam: true });
  }
  void c; void q; void p;
}

/** Monumental half-burned Han imperial palace hall bleeding off-camera on any touched perimeter edge (ly_road) */
function imperialHall(
  c: Ctx, q: Rect, B: Bx, wc: number, dc: number, p: Place,
  ext: { w: number; e: number; n: number; s: number; back: boolean; calm: boolean; over: { w: number; e: number; n: number; s: number } },
) {
  const ax0 = -ext.w, ax1 = wc - 1 + ext.e, az0 = -ext.n, az1 = dc - 1 + ext.s;
  const tw = ax1 - ax0 + 1, td = az1 - az0 + 1;
  const alongZ = td > tw * 1.15;
  const H = ext.calm
    ? (ext.back ? 28 : 34)
    : (ext.back ? 48 : (tw > 90 || td > 90 ? 60 : 54));

  // 1) Grounded imperial stone plinth across full footprint (y = -1..6 => 100% solid at y = 5!)
  B(ax0 - 1, -1, az0 - 1, ax1 + 1, -1, az1 + 1, LY.ashD);
  B(ax0, 0, az0, ax1, 5, az1, LY.stoneD);
  B(ax0, 6, az0, ax1, 6, az1, LY.stone);
  B(0, 3, 0, wc - 1, 3, 0, LY.stoneDD);
  B(0, 3, dc - 1, wc - 1, 3, dc - 1, LY.stoneDD);
  B(0, 3, 0, 0, 3, dc - 1, LY.stoneDD);
  B(wc - 1, 3, 0, wc - 1, 3, dc - 1, LY.stoneDD);

  const U = up(B, 7);
  const wallH = H - 7;
  const nwLandmark = !ext.calm && ext.n > 0 && ext.w > 0 && wc >= 38 && dc >= 34;
  // On primary NW landmark block keep the NW half intact so the 3-storey Que tower ALWAYS sits on solid intact masonry!
  const collapseHi = nwLandmark ? true : p.rnd(11) < 0.52;
  const splitFrac = nwLandmark ? 0.56 : (0.44 + p.rnd(12) * 0.16);

  const insetN = ext.n ? 0 : 7, insetS = ext.s ? 0 : 7, insetW = ext.w ? 0 : 7, insetE = ext.e ? 0 : 7;
  const wx0 = ax0 + insetW, wx1 = ax1 - insetE, wz0 = az0 + insetN, wz1 = az1 - insetS;
  let intactWall: CellBox | null = null;
  const ov = ext.over;

  if (alongZ) {
    const splitZ = Math.round(az0 + td * splitFrac);
    const intactZ0 = collapseHi ? az0 : splitZ;
    const intactZ1 = collapseHi ? splitZ : az1;
    const ruinZ0 = collapseHi ? splitZ + 1 : az0;
    const ruinZ1 = collapseHi ? az1 : splitZ - 1;

    // Intact half: enclosed vermilion palace hall + colonnade posts + heavy Han tiled roof (all in U so walls meet roof!)
    if (wx1 - wx0 >= 10 && intactZ1 - intactZ0 >= 16) {
      U(wx0, 0, intactZ0 + 2, wx1, wallH, intactZ1 - 2, LY.earthD);
      intactWall = { x0: wx0, x1: wx1, z0: intactZ0 + 2, z1: intactZ1 - 2 };
      for (const xf of [wx0, wx1]) {
        for (let z = intactZ0 + 2; z <= intactZ1 - 2; z += 14) {
          const ze = Math.min(intactZ1 - 2, z + 12);
          const redTop = Math.min(wallH - 4, Math.round(wallH * (0.55 + p.rnd(20 + z) * 0.35)));
          U(xf, 0, z, xf, redTop, ze, LY.red);
          U(xf, 0, z, xf, 2, ze, LY.redD);
          U(xf, Math.max(4, wallH - 4), z, xf, wallH, ze, LY.charL);
        }
      }
      // Tall crimson/charred colonnade inset >= 4 cells onto plinth so charPost ±4 bases never overhang or float!
      const colXs = ext.w && !ext.e ? [ax1 - 4] : ext.e && !ext.w ? [ax0 + 4] : [ax0 + 4, ax1 - 4];
      for (const cx of colXs) {
        for (let z = intactZ0 + 6; z <= intactZ1 - 6; z += 22) {
          charPost(U, cx, z, wallH, { charAt: Math.round(wallH * 0.62) });
        }
        U(cx - 1, wallH - 2, intactZ0 + 2, cx + 1, wallH, intactZ1 - 2, LY.char);
      }
      if (!ext.calm && wallH >= 44) {
        U(ax0 - Math.min(2, ov.w), 26, intactZ0, ax1 + Math.min(2, ov.e), 28, intactZ1, LY.tileD);
        U(ax0 - Math.min(1, ov.w), 29, intactZ0 + 1, ax1 + Math.min(1, ov.e), 29, intactZ1 - 1, LY.tile);
      }
      imperialRoof(U, ax0 - ov.w, ax1 + ov.e, intactZ0 - Math.min(2, ov.n), intactZ1 + Math.min(2, ov.s), wallH + 1, {
        alongZ: true, cutMin: !collapseHi, cutMax: collapseHi,
        tiers: ext.calm ? 2 : (tw >= 46 ? 3 : 2), th: ext.calm ? 3 : 5, finials: !ext.calm,
      });
    }

    // Collapsed burned half: snapped vermilion pillars, fallen charred beams, tile rubble & ember pit
    if (ruinZ1 - ruinZ0 >= 14) {
      const colXs = [ax0 + 6, ax1 - 6];
      for (const cx of colXs) {
        for (let z = ruinZ0 + 8; z <= ruinZ1 - 6; z += 22) {
          const bh = 12 + Math.floor(p.rnd(40 + cx + z) * 14);
          charPost(U, cx, z, Math.min(wallH - 4, bh), { broken: true, charAt: Math.min(bh - 4, 10) });
        }
      }
      const rx = Math.round((ax0 + ax1) / 2), rz = Math.round((ruinZ0 + ruinZ1) / 2);
      rubble(U, rx, rz, Math.min(16, Math.floor(tw * 0.32)), Math.min(14, Math.floor((ruinZ1 - ruinZ0) * 0.34)), 3, { beam: true });
      if (tw >= 32 && ruinZ1 - ruinZ0 >= 26) {
        const ex = Math.max(ax0 + 16, Math.min(ax1 - 12, rx));
        const ez = Math.max(ruinZ0 + 12, Math.min(ruinZ1 - 10, rz + 6));
        emberHeap(U, ex, ez, p.lamp > 0.25);
        if (typeof (c as Partial<Ctx>).add === 'function' && p.rnd(61) < 0.65) {
          smoke(c, [q.x0 + rx * CELL, 1.4, q.z0 + rz * CELL], { rate: 1.5, col: 0x544e4a });
        }
      }
    }
  } else {
    const splitX = Math.round(ax0 + tw * splitFrac);
    const intactX0 = collapseHi ? ax0 : splitX;
    const intactX1 = collapseHi ? splitX : ax1;
    const ruinX0 = collapseHi ? splitX + 1 : ax0;
    const ruinX1 = collapseHi ? ax1 : splitX - 1;

    // Intact half: monumental peeling-red imperial hall (all in U so walls connect flush to roof!)
    if (intactX1 - intactX0 >= 16 && wz1 - wz0 >= 10) {
      U(intactX0 + 2, 0, wz0, intactX1 - 2, wallH, wz1, LY.earthD);
      intactWall = { x0: intactX0 + 2, x1: intactX1 - 2, z0: wz0, z1: wz1 };
      palaceWall(U, intactX0 + 2, intactX1 - 2, wz0, Math.min(wz1, wz0 + 3), wallH - 2, { seed: p.seed + 3, plaster: 0.85 });
      palaceWall(U, intactX0 + 2, intactX1 - 2, Math.max(wz0, wz1 - 3), wz1, wallH - 2, { seed: p.seed + 9, plaster: 0.9 });
      // Front street-facing colonnade inset >= 4 cells onto plinth so charPost ±4 bases never overhang!
      const colZs = ext.n && !ext.s ? [az1 - 4] : ext.s && !ext.n ? [az0 + 4] : [az0 + 4, az1 - 4];
      for (const cz of colZs) {
        for (let x = intactX0 + 6; x <= intactX1 - 6; x += 22) {
          charPost(U, x, cz, wallH, { charAt: Math.round(wallH * 0.62) });
        }
        U(intactX0 + 2, wallH - 2, cz - 1, intactX1 - 2, wallH, cz + 1, LY.char);
      }
      if (!ext.calm && wallH >= 44) {
        U(intactX0, 26, az0 - Math.min(2, ov.n), intactX1, 28, az1 + Math.min(2, ov.s), LY.tileD);
        U(intactX0 + 1, 29, az0 - Math.min(1, ov.n), intactX1 - 1, 29, az1 + Math.min(1, ov.s), LY.tile);
      }
      imperialRoof(U, intactX0 - Math.min(2, ov.w), intactX1 + Math.min(2, ov.e), az0 - ov.n, az1 + ov.s, wallH + 1, {
        alongZ: false, cutMin: !collapseHi, cutMax: collapseHi,
        tiers: ext.calm ? 2 : (td >= 46 ? 3 : 2), th: ext.calm ? 3 : 5, finials: !ext.calm,
      });
    }

    // Collapsed burned half: broken colonnade, overturned crimson dougong bracket, rubble & embers
    if (ruinX1 - ruinX0 >= 14) {
      palaceWall(U, ruinX0 + 3, ruinX1 - 3, wz0, Math.min(wz1, wz0 + 3), Math.max(10, wallH - 14), {
        seed: p.seed + 17, plaster: 0.75,
        drops: [[Math.round((ruinX0 + ruinX1) * 0.45), ruinX1 - 3, 8]],
      });
      for (let x = ruinX0 + 8; x <= ruinX1 - 6; x += 22) {
        const bh = 12 + Math.floor(p.rnd(50 + x) * 14);
        charPost(U, x, az1 - 5, Math.min(wallH - 4, bh), { broken: true, charAt: Math.min(bh - 4, 10) });
      }
      const rx = Math.round((ruinX0 + ruinX1) / 2), rz = Math.round((az0 + az1) / 2);
      rubble(U, rx, rz, Math.min(16, Math.floor((ruinX1 - ruinX0) * 0.34)), Math.min(14, Math.floor(td * 0.32)), 3, { beam: true });
      const bz = Math.max(az0 + 8, az1 - 10);
      U(rx - 7, 0, bz - 2, rx + 7, 6, bz + 2, LY.redD);
      U(rx - 5, 7, bz - 1, rx + 5, 9, bz + 1, LY.red);
      if (ruinX1 - ruinX0 >= 32 && td >= 26) {
        const ex = Math.max(ruinX0 + 16, Math.min(ruinX1 - 12, rx + 6));
        const ez = Math.max(az0 + 12, Math.min(az1 - 10, rz));
        emberHeap(U, ex, ez, p.lamp > 0.25);
        if (typeof (c as Partial<Ctx>).add === 'function' && p.rnd(63) < 0.65) {
          smoke(c, [q.x0 + rx * CELL, 1.4, q.z0 + rz * CELL], { rate: 1.5, col: 0x544e4a });
        }
      }
    }
  }

  // Optional 3-Storey Imperial Que Watch-Pavilion Landmark: ONLY on intact half of primary NW block (never in yard_2!)
  if (nwLandmark && intactWall) {
    const iwW = intactWall.x1 - intactWall.x0;
    const iwD = intactWall.z1 - intactWall.z0;
    const qhw = Math.min(17, Math.floor(iwW * 0.42));
    const qhd = Math.min(15, Math.floor(iwD * 0.42));
    if (qhw >= 11 && qhd >= 10) {
      const qx = Math.max(intactWall.x0 + qhw + 1, Math.min(intactWall.x1 - qhw - 1, Math.floor(wc * 0.35)));
      const qz = Math.max(intactWall.z0 + qhd + 1, Math.min(intactWall.z1 - qhd - 1, Math.floor(dc * 0.35)));
      const baseY = wallH + 2;
      // 2nd-storey vermilion pavilion anchored solidly down into intact wall/roof (baseY - 4 = wallH - 2)
      U(qx - qhw, baseY - 4, qz - qhd, qx + qhw, baseY + 20, qz + qhd, LY.earthD);
      U(qx - qhw, baseY, qz + qhd, qx + qhw, baseY + 14, qz + qhd, LY.red);
      U(qx - qhw, baseY, qz - qhd, qx + qhw, baseY + 14, qz - qhd, LY.red);
      U(qx + qhw, baseY, qz - qhd, qx + qhw, baseY + 14, qz + qhd, LY.red);
      U(qx - Math.min(9, qhw - 4), baseY + 5, qz + qhd, qx + Math.min(9, qhw - 4), baseY + 13, qz + qhd + 1, LY.charD);
      for (const ax of [-qhw, qhw - 2]) for (const az of [-qhd, qhd - 2]) {
        U(qx + ax, baseY - 3, qz + az, qx + ax + 2, baseY + 21, qz + az + 2, LY.char);
      }
      imperialRoof(U, qx - qhw - 5, qx + qhw + 5, qz - qhd - 4, qz + qhd + 4, baseY + 21, { alongZ: false, tiers: 2, th: 4 });
      const topY = baseY + 29;
      const thw = Math.max(7, qhw - 5), thd = Math.max(6, qhd - 4);
      U(qx - thw, topY - 2, qz - thd, qx + thw, topY + 14, qz + thd, LY.redD);
      U(qx - Math.min(6, thw - 2), topY + 3, qz + thd, qx + Math.min(6, thw - 2), topY + 10, qz + thd + 1, LY.ember, 1);
      imperialRoof(U, qx - thw - 5, qx + thw + 5, qz - thd - 4, qz + thd + 4, topY + 15, { alongZ: false, tiers: 2, th: 4 });
      if (typeof (c as Partial<Ctx>).add === 'function') {
        smoke(c, [q.x0 + qx * CELL, (topY + 28) * CELL, q.z0 + qz * CELL], { rate: 1.8, col: 0x4c4642 });
      }
    }
  }

  // Optional warm lit bronze fire basin perched at a visible terrace corner (strictly capped <= 4 per room)
  if (p.rnd(77) < 0.55) {
    const fx = ext.w ? wc - 9 : 9, fz = ext.n ? dc - 9 : 9;
    if (fx >= 8 && fx <= wc - 8 && fz >= 8 && fz <= dc - 8) {
      const f = fireBasin(U, fx, fz, true, 7);
      tryInfillLight(c, () => fireLight(c, p, [q.x0 + f[0] * CELL, (f[1] + 9) * CELL, q.z0 + f[2] * CELL], 0.85, 5.5));
    }
  }
}

/** Lower, denser burnt timber-and-mud ward houses & shopfronts for 焦梁坊 (ly_ward), distinctly different from imperial halls! */
function wardCluster(
  c: Ctx, q: Rect, B: Bx, wc: number, dc: number, p: Place,
  ext: { w: number; e: number; n: number; s: number; back: boolean; over: { w: number; e: number; n: number; s: number } },
) {
  const ax0 = -ext.w, ax1 = wc - 1 + ext.e, az0 = -ext.n, az1 = dc - 1 + ext.s;
  const tw = ax1 - ax0 + 1, td = az1 - az0 + 1;
  const alongZ = td > tw * 1.15;
  const ov = ext.over;

  // 1) Grounded packed-earth & broken-brick tenement foundation (100% solid at y = 5!)
  B(ax0 - 1, -1, az0 - 1, ax1 + 1, -1, az1 + 1, LY.ashD);
  B(ax0, 0, az0, ax1, 5, az1, LY.earthD);
  B(ax0, 6, az0, ax1, 6, az1, LY.brickD);
  B(0, 2, 0, wc - 1, 2, 0, LY.stoneDD);
  B(0, 2, dc - 1, wc - 1, 2, dc - 1, LY.stoneDD);

  const U = up(B, 7);
  // Subdivide into 2-3 closely packed lower burnt timber-and-mud ward houses/shopfronts
  const span = alongZ ? td : tw;
  const nBays = span >= 110 ? 3 : span >= 54 ? 2 : 1;
  const gap = 3; // narrow charred alley gap between packed tenements

  for (let bi = 0; bi < nBays; bi++) {
    const t0 = Math.round((bi / nBays) * span) + (bi > 0 ? gap : 0);
    const t1 = Math.round(((bi + 1) / nBays) * span) - 1 - (bi < nBays - 1 ? 1 : 0);
    if (t1 - t0 < 16) continue;

    const bx0 = alongZ ? ax0 + (ext.w ? 0 : 4) : ax0 + t0;
    const bx1 = alongZ ? ax1 - (ext.e ? 0 : 4) : ax0 + t1;
    const bz0 = alongZ ? az0 + t0 : az0 + (ext.n ? 0 : 4);
    const bz1 = alongZ ? az0 + t1 : az1 - (ext.s ? 0 : 4);
    if (bx1 - bx0 < 12 || bz1 - bz0 < 12) continue;

    const burnedOut = (bi + Math.floor(p.rnd(30 + bi) * 2)) % 2 === 1;
    const bayH = (ext.back ? 34 : 38) + Math.floor(p.rnd(40 + bi) * 6); // world y ~41..50 (real human-scale Han tenements!)

    if (!burnedOut) {
      // Intact-shell charred timber & rammed-earth shopfront/house
      U(bx0, 0, bz0, bx1, bayH, bz1, LY.earth);
      // Horizontal rammed-earth layer courses + upper fire-soot band
      for (let y = 6; y < bayH - 4; y += 6) {
        U(bx0, y, bz0, bx1, y, bz0, LY.earthD);
        U(bx0, y, bz1, bx1, y, bz1, LY.earthD);
        U(bx0, y, bz0, bx0, y, bz1, LY.earthD);
        U(bx1, y, bz0, bx1, y, bz1, LY.earthD);
      }
      U(bx0, Math.max(4, bayH - 4), bz0, bx1, bayH, bz1, LY.charL);
      // Exposed charred timber corner posts & wall-plate beams
      for (const px of [bx0, bx1 - 1]) for (const pz of [bz0, bz1 - 1]) {
        U(px, 0, pz, px + 1, bayH, pz + 1, LY.char);
      }
      U(bx0, bayH - 1, bz0, bx1, bayH, bz0, LY.char);
      U(bx0, bayH - 1, bz1, bx1, bayH, bz1, LY.char);

      // Real-scale dark recessed burnt shopfront doorway (24 voxels + plinth ≈ 2.1m!) & timber counter facing the arena
      const mx = Math.round((bx0 + bx1) / 2), mz = Math.round((bz0 + bz1) / 2);
      if (!alongZ) {
        const fz = ext.n ? bz1 : bz0;
        const dw = Math.min(8, Math.floor((bx1 - bx0) * 0.25));
        U(mx - dw, 0, fz, mx + dw, Math.min(bayH - 6, 24), fz, LY.charD);
        U(mx - dw - 1, Math.min(bayH - 5, 25), fz, mx + dw + 1, Math.min(bayH - 4, 26), fz, LY.woodD);
        U(mx - dw, 0, fz, mx + dw, 5, fz, LY.wood);
      } else {
        const fx = ext.w ? bx1 : bx0;
        const dw = Math.min(8, Math.floor((bz1 - bz0) * 0.25));
        U(fx, 0, mz - dw, fx, Math.min(bayH - 6, 24), mz + dw, LY.charD);
        U(fx, Math.min(bayH - 5, 25), mz - dw - 1, fx, Math.min(bayH - 4, 26), mz + dw + 1, LY.woodD);
        U(fx, 0, mz - dw, fx, 5, mz + dw, LY.wood);
      }

      // Proportional 2-tier charcoal-tile ward roof (no monumental chiwei palace finials!)
      const rx0 = bx0 - (bi === 0 && !alongZ ? Math.min(2, ov.w) : 1);
      const rx1 = bx1 + (bi === nBays - 1 && !alongZ ? Math.min(2, ov.e) : 1);
      const rz0 = bz0 - (bi === 0 && alongZ ? Math.min(2, ov.n) : 1);
      const rz1 = bz1 + (bi === nBays - 1 && alongZ ? Math.min(2, ov.s) : 1);
      imperialRoof(U, rx0, rx1, rz0, rz1, bayH + 1, {
        alongZ, cutMax: p.rnd(55 + bi) < 0.45, tiers: 2, th: 4, finials: false,
      });
    } else {
      // Burned-down timber-and-mud ward house: stepped rammed-earth stub walls, charred frame skeleton, rubble & clay jars
      const stubH = Math.max(10, bayH - 8);
      U(bx0, 0, bz0, bx1, stubH, Math.min(bz1, bz0 + 3), LY.earth);
      U(bx0, Math.max(4, stubH - 3), bz0, bx1, stubH, Math.min(bz1, bz0 + 3), LY.charL);
      U(bx0, 0, bz0, Math.min(bx1, bx0 + 3), Math.max(8, stubH - 4), bz1, LY.earthD);
      // Charred timber frame posts & snapped cross-beam
      const postH = stubH + 6;
      U(bx0 + 2, 0, bz0 + 2, bx0 + 3, postH, bz0 + 3, LY.char);
      U(bx1 - 3, 0, bz0 + 2, bx1 - 2, postH - 4, bz0 + 3, LY.char);
      U(bx0 + 2, 0, bz1 - 3, bx0 + 3, postH - 3, bz1 - 2, LY.char);
      U(bx1 - 3, 0, bz1 - 3, bx1 - 2, Math.max(8, stubH - 5), bz1 - 2, LY.char);
      U(bx0 + 2, postH - 5, bz0 + 2, bx1 - 2, postH - 4, bz0 + 3, LY.charL);

      const rx = Math.round((bx0 + bx1) / 2), rz = Math.round((bz0 + bz1) / 2);
      rubble(U, rx, rz, Math.min(11, Math.floor((bx1 - bx0) * 0.3)), Math.min(10, Math.floor((bz1 - bz0) * 0.3)), 2, { beam: true });
      // Clay grain jars / brick stove stub tucked inside burned house
      const jx = Math.min(bx1 - 5, rx + 5), jz = Math.min(bz1 - 5, rz + 4);
      if (jx >= bx0 + 4 && jz >= bz0 + 4) {
        U(jx - 3, 0, jz - 3, jx + 3, 6, jz + 3, LY.clay);
        U(jx - 2, 7, jz - 2, jx + 2, 7, jz + 2, LY.clayD);
      }
      if (bi === 1 && bx1 - bx0 >= 32 && bz1 - bz0 >= 26 && p.rnd(66) < 0.7) {
        const ex = Math.max(bx0 + 16, Math.min(bx1 - 12, rx - 2));
        const ez = Math.max(bz0 + 12, Math.min(bz1 - 10, rz));
        const e = emberHeap(U, ex, ez, p.lamp > 0.25);
        if (p.lamp > 0.25) {
          tryInfillLight(c, () => fireLight(c, p, [q.x0 + e[0] * CELL, (e[1] + 8) * CELL, q.z0 + e[2] * CELL], 0.65, 4.5));
        }
        if (typeof (c as Partial<Ctx>).add === 'function') {
          smoke(c, [q.x0 + rx * CELL, 1.3, q.z0 + rz * CELL], { rate: 1.3, col: 0x544e4a });
        }
      }
    }
  }
}

/** Towering black-brick smelting foundry hall for Region 2 Boss Mint (ly_mint):
 *  - NW corner bastion (touchesW && touchesN): the monumental Blast Furnace (高炉) moved from center-north to the corner so the north cliff opens out!
 *  - NE corner bastion (touchesE && touchesN): bellows foundry shed, iron chain winch tower & broken palace wall stub framing the vista! */
function mintHall(
  c: Ctx, q: Rect, B: Bx, wc: number, dc: number, p: Place,
  ext: { w: number; e: number; n: number; s: number; back: boolean; nwFurnace?: boolean; neWinch?: boolean; over: { w: number; e: number; n: number; s: number } },
) {
  const ax0 = -ext.w, ax1 = wc - 1 + ext.e, az0 = -ext.n, az1 = dc - 1 + ext.s;
  B(ax0 - 1, -1, az0 - 1, ax1 + 1, -1, az1 + 1, LY.slag);
  B(ax0, 0, az0, ax1, 5, az1, LY.brickD);
  B(ax0, 6, az0, ax1, 6, az1, LY.charD);

  const U = up(B, 7);
  // NW Corner Bastion: the great Blast Furnace towering on the left-north corner, pouring molten copper toward the canal!
  if (ext.nwFurnace && wc >= 50 && dc >= 80) {
    const fx = Math.floor(wc * 0.45), fz = 56;
    const f = blastFurnace(U, fx, fz, true, Math.max(46, dc - fz - 4));
    tryInfillLight(c, () => c.light([q.x0 + f.mouth[0] * CELL, (f.mouth[1] + 7) * CELL, q.z0 + (f.mouth[2] + 6) * CELL], 0xff7a2a, 4.2, 11));
    tryInfillLight(c, () => c.light([q.x0 + f.top[0] * CELL, (f.top[1] + 10) * CELL, q.z0 + f.top[2] * CELL], 0xff9438, 2.8, 8));
    if (typeof (c as Partial<Ctx>).flame === 'function') {
      c.flame([q.x0 + fx * CELL, (98 + 7) * CELL, q.z0 + (fz - 4) * CELL], 0xff8a38, 0.26);
    }
    if (typeof (c as Partial<Ctx>).add === 'function') {
      smoke(c, [q.x0 + f.top[0] * CELL, (f.top[1] + 9) * CELL, q.z0 + f.top[2] * CELL], { rate: 3.0, col: 0x3e3a37 });
    }
    // Iron-banded furnace buttress & slag pile framing the western cliff rim
    heap(U, Math.max(ax0 + 16, fx - 44), fz + 44, 14, 12, 3, LY.slag, LY.charL);
    ingots(U, Math.min(wc - 10, fx + 34), Math.min(dc - 12, fz + 58), 4);
    return;
  }

  // NE Corner Bastion: charred bellows shed + heavy iron chain winch tower + broken Han palace wall squeezing the view north!
  if (ext.neWinch && wc >= 50 && dc >= 80) {
    const wx = Math.floor(wc * 0.5), wz = 48;
    // Heavy black-brick & iron winch tower (anchored solidly down to plinth y = 0)
    U(wx - 22, 0, wz - 22, wx + 22, 54, wz + 20, LY.brickD);
    for (let y = 8; y < 54; y += 9) U(wx - 23, y, wz - 23, wx + 23, y + 1, wz + 21, LY.iron);
    // Glowing crucible furnace mouth on the arena-facing west wall of the NE bastion
    U(wx - 23, 2, wz - 8, wx - 22, 14, wz + 8, LY.charD);
    U(wx - 23, 3, wz - 6, wx - 22, 12, wz + 6, LY.molten, 1);
    U(wx - 23, 4, wz - 4, wx - 22, 9, wz + 4, LY.moltenL, 1);
    tryInfillLight(c, () => c.light([q.x0 + (wx - 28) * CELL, 1.3, q.z0 + wz * CELL], 0xff7c28, 2.8, 8));
    // Heavy overhead iron winch drum & timber A-frame (visual anchor for the bronze colossus's chains!)
    U(wx - 26, 48, wz - 16, wx - 16, 62, wz + 16, LY.iron);
    U(wx - 28, 52, wz - 12, wx - 18, 58, wz + 12, LY.ironL);
    // Half-collapsed Han roof over the winch tower + tall soot chimney on outer east flank
    imperialRoof(U, wx - 26, wx + 26, wz - 26, wz + 24, 55, { alongZ: true, cutMin: true, tiers: 2, th: 4, finials: false });
    const chX = Math.min(ax1 - 10, wx + 28);
    U(chX - 7, 0, wz - 7, chX + 7, 74, wz + 7, LY.brickD);
    U(chX - 8, 34, wz - 8, chX + 8, 35, wz + 8, LY.iron);
    U(chX - 8, 58, wz - 8, chX + 8, 59, wz + 8, LY.iron);
    U(chX - 5, 75, wz - 5, chX + 5, 86, wz + 5, LY.char);
    U(chX - 3, 86, wz - 3, chX + 3, 86, wz + 3, LY.ember, 1);
    if (typeof (c as Partial<Ctx>).add === 'function') {
      smoke(c, [q.x0 + chX * CELL, 94 * CELL, q.z0 + wz * CELL], { rate: 2.0, col: 0x3a3432 });
    }
    // Scorched red Han palace wall stub on the front-south flank + coal pile & coin moulds
    palaceWall(U, 4, wc - 6, dc - 14, dc - 10, 26, { seed: p.seed + 11, plaster: 0.85, drops: [[4, 24, 14]] });
    heap(U, 18, dc - 30, 10, 8, 3, LY.charD, LY.charL);
    ingots(U, wc - 18, dc - 28, 3);
    return;
  }

  const H = ext.back ? 42 : 52;
  const wallH = H - 7;
  const midZ = Math.round((az0 + az1) * 0.45);
  const shZ0 = az0 + 2;
  const shZ1 = Math.max(midZ, az0 + 22);
  const ov = ext.over;

  if (shZ1 - shZ0 >= 14 && ax1 - ax0 >= 20) {
    // Solid black-brick workshop walls & iron bands in U coordinates (zero gap below roof!)
    U(ax0 + 2, 0, shZ0, ax1 - 2, wallH, shZ1, LY.brickD);
    for (let y = 6; y < wallH; y += 8) U(ax0 + 1, y, shZ0, ax1 - 1, y + 1, shZ1, LY.iron);
    // Glowing molten kiln mouth facing the battle floor
    const mx = Math.max(ax0 + 9, Math.min(ax1 - 9, Math.round(wc * 0.5))), mz = shZ1;
    U(mx - 6, 1, mz - 1, mx + 6, 11, mz + 1, LY.charD);
    U(mx - 4, 2, mz - 1, mx + 4, 9, mz + 1, LY.molten, 1);
    U(mx - 2, 3, mz - 1, mx + 2, 7, mz + 1, LY.moltenL, 1);
    tryInfillLight(c, () => c.light([q.x0 + mx * CELL, 1.2, q.z0 + (mz + 5) * CELL], 0xff7824, 2.2, 6.5));
    // Pitched charcoal-tile roof resting directly on y = wallH
    imperialRoof(U, ax0 - Math.min(2, ov.w), ax1 + Math.min(2, ov.e), shZ0 - Math.min(2, ov.n), shZ1 + Math.min(2, ov.s), wallH + 1, {
      alongZ: false, tiers: 2, th: 4, finials: false,
    });
    // Tall stepped brick chimney anchored solidly down into the brick workshop wall (y = wallH - 4)
    const wantChX = ext.w ? Math.max(ax0 + 12, -8) : Math.min(ax1 - 12, wc + 8);
    const chX = Math.max(ax0 + 10, Math.min(ax1 - 10, wantChX));
    const chZ = Math.max(shZ0 + 8, Math.min(shZ1 - 8, Math.round((shZ0 + shZ1) / 2)));
    if (ax1 - ax0 >= 22 && shZ1 - shZ0 >= 16) {
      U(chX - 7, Math.max(0, wallH - 4), chZ - 7, chX + 7, wallH + 20, chZ + 7, LY.brickD);
      U(chX - 8, wallH + 10, chZ - 8, chX + 8, wallH + 11, chZ + 8, LY.iron);
      U(chX - 5, wallH + 21, chZ - 5, chX + 5, wallH + 34, chZ + 5, LY.char);
      U(chX - 3, wallH + 34, chZ - 3, chX + 3, wallH + 34, chZ + 3, LY.ember, 1);
      if (typeof (c as Partial<Ctx>).add === 'function') {
        smoke(c, [q.x0 + chX * CELL, (wallH + 41) * CELL, q.z0 + chZ * CELL], { rate: 2.0, col: 0x3a3432 });
      }
    }
  }

  // Front terrace deck inside rect: small crucible furnace, coal/slag heap, copper ingots & coin moulds
  const fx = Math.floor(wc / 2), fz = Math.max(10, dc - 14);
  if (wc >= 36 && dc >= 30) {
    const side = p.rnd(1) < 0.5 ? -1 : 1;
    smallFurnace(U, Math.max(10, Math.min(wc - 10, fx + side * 12)), fz, true);
    heap(U, Math.max(10, Math.min(wc - 10, fx - side * 12)), fz, 9, 8, 3, LY.charD, LY.charL);
    ingots(U, fx, Math.max(8, fz - 10), 4);
    qianfan(U, fx - 4, Math.min(dc - 8, fz + 6), 0, { bronze: true });
  } else {
    ingots(U, fx, fz, 3);
    heap(U, Math.max(8, fx - 8), fz, 7, 7, 2, LY.slag, LY.charL);
  }
}

/** Interior medium ruin block: collapsed imperial pavilion (road) vs burned timber-and-mud ward house (ward) */
function innerPavilion(B: Bx, wc: number, dc: number, p: Place, back: boolean, place: 'road' | 'ward') {
  B(0, -1, 0, wc - 1, -1, dc - 1, LY.ashD);
  B(0, 0, 0, wc - 1, 5, dc - 1, place === 'ward' ? LY.earthD : LY.stoneD);
  B(0, 6, 0, wc - 1, 6, dc - 1, place === 'ward' ? LY.brickD : LY.stone);
  const U = up(B, 7);
  const cx = Math.floor(wc / 2), cz = Math.floor(dc / 2);

  if (place === 'ward') {
    const H = back ? 34 : 38;
    const split = Math.max(16, Math.round(wc * 0.58));
    U(3, 0, 3, split, H, 7, LY.earth);
    U(3, Math.max(4, H - 3), 3, split, H, 7, LY.charL);
    U(3, 0, 3, 6, H - 2, dc - 4, LY.earthD);
    for (const [px, pz, ph] of [[5, 5, H], [5, dc - 6, H], [split - 2, dc - 6, H], [wc - 6, 5, Math.round(H * 0.55)], [wc - 6, dc - 6, Math.round(H * 0.45)]] as const) {
      U(px - 1, 0, pz - 1, px + 1, ph, pz + 1, LY.char);
    }
    U(4, H - 1, dc - 7, split - 1, H, dc - 5, LY.charL);
    // Only roof substantial footprints (>= 46 cells wide) — smaller ruin islands read far better as burned timber-and-mud skeletons!
    if (wc >= 46 && dc >= 42) {
      imperialRoof(U, 1, split + 1, 1, dc - 2, H + 1, { alongZ: false, cutMax: true, tiers: 2, th: 4, finials: false });
    }
    rubble(U, Math.min(wc - 8, split + 7), cz, Math.max(5, Math.floor((wc - split) * 0.36)), Math.max(5, Math.floor(dc * 0.28)), 2, { beam: true });
    emberHeap(U, cx, cz, p.lamp > 0.3);
    return;
  }

  // 'road': monumental scorched imperial colonnade terrace (NO tiny umbrella roofs on small interior islands!)
  const H = back ? 44 : 48;
  charPost(U, 6, 6, H, { charAt: Math.round(H * 0.55) });
  charPost(U, 6, dc - 7, H, { charAt: Math.round(H * 0.55) });
  charPost(U, wc - 7, 6, Math.round(H * 0.65), { broken: true, charAt: 10 });
  charPost(U, wc - 7, dc - 7, Math.round(H * 0.48), { broken: true, charAt: 8 });
  palaceWall(U, 4, Math.round(wc * 0.64), 4, 8, H - 3, { seed: p.seed + 5, plaster: 0.9 });
  const split = Math.max(20, Math.round(wc * 0.62));
  if (wc >= 48 && dc >= 44) {
    imperialRoof(U, 0, split, 1, dc - 2, H + 1, { alongZ: false, cutMax: true, tiers: 2, th: 4 });
  } else {
    // Monumental charred tie-beam & open ruined colonnade frame (real palace scale, zero dollhouse mini-roof!)
    U(5, H - 2, 5, 7, H, dc - 6, LY.char);
    U(5, H - 2, 5, split, H, 7, LY.charL);
    fireBasin(U, cx, cz, p.lamp > 0.25, 7);
  }
  rubble(U, Math.min(wc - 8, split + 8), cz, Math.max(6, Math.floor((wc - split) * 0.36)), Math.max(6, Math.floor(dc * 0.28)), 2, { beam: true });
  emberHeap(U, cx, Math.min(dc - 8, cz + 4), p.lamp > 0.3);
}

/** Unified single-layer breached imperial wall (road) or rammed-earth ward wall (ward) for thin 1-cell # partitions */
function palaceDivider(B: Bx, wc: number, dc: number, p: Place, back: boolean, place: 'road' | 'ward', calm: boolean) {
  B(0, -1, 0, wc - 1, -1, dc - 1, LY.ashD);
  // 100% solid plinth at y = 0..5 so roomMaps.test.ts y = 5 coverage is always 100%!
  B(0, 0, 0, wc - 1, 5, dc - 1, place === 'ward' ? LY.earthD : LY.stoneD);
  B(0, 5, 0, wc - 1, 5, dc - 1, place === 'ward' ? LY.brickD : LY.stone);
  const U = up(B, 6);
  const H = calm ? 26 : place === 'ward' ? (back ? 28 : 32) : (back ? 32 : 36);

  if (wc >= dc) {
    const z0 = Math.max(2, Math.floor(dc / 2) - 4), z1 = Math.min(dc - 3, z0 + 7);
    const dropA = Math.floor(wc * 0.32), dropB = Math.floor(wc * 0.62);
    const drops: Array<[number, number, number]> = wc >= 40 ? [[dropA, dropB, Math.max(8, H - 10)]] : [];
    if (place === 'ward') {
      earthWall(U, 0, wc - 1, z0, z1, H, drops);
      if (wc >= 24) {
        U(3, 0, Math.floor(dc / 2) - 1, 5, H + 2, Math.floor(dc / 2) + 1, LY.char);
        U(wc - 6, 0, Math.floor(dc / 2) - 1, wc - 4, Math.max(10, H - 5), Math.floor(dc / 2) + 1, LY.char);
      }
    } else {
      palaceWall(U, 0, wc - 1, z0, z1, H, { seed: p.seed, plaster: 0.88, drops });
      if (wc >= 24) {
        charPost(U, 4, Math.floor(dc / 2), H + 2, { charAt: 12 });
        charPost(U, wc - 5, Math.floor(dc / 2), Math.max(12, H - 6), { broken: true, charAt: 10 });
      }
    }
  } else {
    const x0 = Math.max(2, Math.floor(wc / 2) - 4), x1 = Math.min(wc - 3, x0 + 7);
    U(x0, 0, 0, x1, H, dc - 1, LY.earth);
    if (place === 'ward') {
      for (let y = 5; y < H - 2; y += 5) {
        U(x0, y, 0, x0, y, dc - 1, LY.earthD);
        U(x1, y, 0, x1, y, dc - 1, LY.earthD);
      }
    } else {
      for (let z = 0; z < dc; z += 12) {
        const ze = Math.min(dc - 1, z + 11);
        const redH = Math.min(H - 3, 6 + Math.floor(p.rnd(15 + z) * (H - 8)));
        U(x0, 0, z, x0, redH, ze, LY.red);
        U(x1, 0, z, x1, redH, ze, LY.red);
      }
    }
    U(x0, Math.max(4, H - 4), 0, x1, H, dc - 1, LY.charL);
    U(x0 - 1, H + 1, 0, x1 + 1, H + 1, dc - 1, LY.tileD);
    U(x0, H + 2, 0, x1, H + 2, dc - 1, LY.tile);
    if (place !== 'ward') U(x0 + 1, H + 3, 0, x1 - 1, H + 3, dc - 1, LY.tileL);
  }
}

/** Luoyang infill: monumental imperial halls (road), lower burnt ward tenements (ward), foundry halls (mint), low south foregrounds. */
/** 堂前悬钟。倚重柱和出跳的斗拱承屋面，钟乳、合瓦形钟身和垂口在透空处读成一个轮廓。 */
function bellPavilion(B: Bx, chime: boolean) {
  for (const x of [-33, 33]) for (const z of [-37, -10]) {
    B(x - 5, 7, z - 5, x + 5, 9, z + 5, LY.stone);
    B(x - 4, 10, z - 4, x + 4, 11, z + 4, LY.stoneL);
    B(x - 3, 12, z - 2, x + 3, 42, z + 2, LY.redD);
    B(x - 2, 12, z - 3, x + 2, 42, z + 3, LY.red);
    for (const y of [13, 37]) B(x - 3, y, z - 3, x + 3, y + 1, z + 3, LY.bronzeD);
    B(x - 4, 41, z - 4, x + 4, 43, z + 4, LY.redL);
    B(x - 7, 44, z - 2, x + 7, 46, z + 2, LY.redD);
    B(x - 2, 44, z - 7, x + 2, 46, z + 7, LY.red);
    for (const dx of [-6, 6]) B(x + dx - 2, 47, z - 3, x + dx + 2, 49, z + 3, LY.coinD);
  }
  for (const x of [-33, 33]) B(x - 2, 41, -41, x + 2, 45, -7, LY.charL);
  B(-39, 40, -22, 39, 44, -16, LY.redD);
  B(-39, 43, -16, 39, 44, -16, LY.coin);
  // 大钟居中；钟台改为三枚高低相错的编钟，钟下留空，可看见后墙。
  for (const [x, r, lip] of chime ? [[-19, 8, 15], [0, 7, 18], [17, 6, 21]] : [[0, 13, 12]]) {
    B(x - 2, 34, -21, x + 2, 40, -17, LY.iron);
    B(x - 4, 32, -23, x + 4, 35, -15, LY.bronzeL);
    B(x - r + 3, lip + 3, -26, x + r - 3, 32, -12, LY.bronze);
    B(x - r + 1, lip + 2, -24, x + r - 1, 30, -14, LY.bronzeD);
    B(x - r, lip, -25, x + r, lip + 3, -13, LY.bronzeL);
    B(x - r + 2, lip, -27, x + r - 2, lip + 3, -11, LY.bronze);
    for (const y of [lip + 3, 29]) B(x - r + 2, y, -26, x + r - 2, y, -11, LY.coin);
    for (const dx of [-r + 4, 0, r - 4]) B(x + dx, 26, -12, x + dx, 27, -11, LY.coinL);
  }
  for (const z of [-39, -11]) {
    B(-43, 48, z - 2, 43, 50, z + 2, LY.redD);
    B(-43, 49, z + 3, 43, 49, z + 3, LY.redL);
  }
  imperialRoof(B, -46, 46, -48, -2, 51, { tiers: 3, th: 4, cutMin: !chime });
}

/** 回巷炼铜作坊。炉壁收进两次，暗红炉膛内退，铜液从出铜口落入分流槽。 */
function castingBay(B: Bx) {
  for (const [r, y, h] of [[17, 7, 19], [14, 26, 15], [10, 41, 14], [7, 55, 10]]) {
    B(-r, y, -30 - r + 4, r, y + h - 1, -30 + r - 4, LY.brickD);
    B(4 - r, y, -30 - r, r - 4, y + h - 1, -30 + r, LY.brick);
    B(-r - 1, y + h - 3, -30 - r + 3, r + 1, y + h - 2, -30 + r - 3, LY.iron);
    B(3 - r, y + h - 3, -31 - r, r - 3, y + h - 2, -29 + r, LY.ironL);
  }
  B(-4, 62, -34, 4, 65, -26, null);
  B(-4, 61, -34, 4, 61, -26, LY.ember, 1);
  B(-9, 13, -18, 9, 22, -12, LY.charD);
  B(-7, 13, -17, 7, 20, -12, null);
  B(-6, 13, -18, 6, 19, -18, LY.molten, 1);
  B(-4, 13, -18, 4, 16, -18, LY.flameL, 1);
  B(-5, 9, -15, 5, 12, -8, LY.slag);
  B(-3, 13, -17, 3, 13, -8, LY.moltenL, 1);
  B(-3, 8, -7, 3, 13, -7, LY.molten, 1);
  B(-30, 7, -8, 30, 8, -2, LY.brick);
  B(-27, 8, -6, 27, 8, -4, LY.molten, 1);
  // 两组风箱、陶管与金属箍；屋后加料平台的支柱贴住炉身。
  for (const s of [-1, 1]) {
    const x = s * 27;
    B(x - 6, 7, -41, x + 6, 16, -24, LY.wood);
    for (const z of [-39, -28]) B(x - 6, 7, z, x + 6, 17, z + 1, LY.iron);
    B(s * 16, 10, -34, s * 21, 14, -30, LY.clayL);
    B(x - 2, 17, -37, x + 2, 39, -34, LY.charL);
    B(x - 5, 40, -42, x + 5, 42, -31, LY.woodD);
    B(s * 8, 40, -39, x, 42, -35, LY.wood);
    qianfan(B, x, -16, 7, { bronze: true });
  }
}

export function burntInfill(place: 'road' | 'ward' | 'mint'): NonNullable<Locale['infill']> {
  return (c, { rect, shape, p, back, front }) => {
    const wc = M(rect.x1) - M(rect.x0), dc = M(rect.z1) - M(rect.z0);
    const exits = shape?.fixed?.exits;
    clearShapeWalls(c.w, rect, wc, dc, exits);
    const B = frame(c.w, rect.x0, rect.z0);

    const box = shape?.box;
    const isCalmYard = shape?.fixed?.id === 'yard_2';
    const touchesW = !!box && rect.x0 <= box.x0 + 0.15;
    const touchesE = !!box && rect.x1 >= box.x1 - 0.15;
    const touchesN = !!box && rect.z0 <= box.z0 + 0.15;
    const nearS = !front || (!!box && rect.z1 >= box.z1 - 4.2);

    // 0) Camera-side south foreground blocks ALWAYS stay low (y <= 15 = 1.05m) with 100% solid plinth at y = 5!
    if (nearS) {
      const extS = !front ? 16 : 0;
      southForegroundBlock(c, rect, B, wc, dc, p, place, extS);
      return;
    }

    // Clamp off-camera extensions so infill NEVER bleeds into adjacent open exit gateFrames
    const blocksExitW = !!exits?.some(ex => ex.side === 'left' && ex.z >= rect.z0 - 2.6 && ex.z <= rect.z1 + 2.6);
    const blocksExitE = !!exits?.some(ex => ex.side === 'right' && ex.z >= rect.z0 - 2.6 && ex.z <= rect.z1 + 2.6);
    const blocksExitN = !!exits?.some(ex => ex.side === 'back' && ex.x >= rect.x0 - 2.6 && ex.x <= rect.x1 + 2.6);
    const over = roofOverhangs(rect, exits);
    const touchesOuter = touchesW || touchesE || touchesN;

    // 1) Foundry Boss Room (ly_mint): NW corner Blast Furnace & NE corner winch bastion (n = 0 so nothing hangs past the north cliff rim!)
    if (place === 'mint') {
      const isBossMint = shape?.fixed?.id === 'mint';
      mintHall(c, rect, B, wc, dc, p, {
        w: touchesW && !blocksExitW ? 58 : 0,
        e: touchesE && !blocksExitE ? 58 : 0,
        n: touchesN && !blocksExitN && !isBossMint ? 48 : 0,
        s: 0,
        back,
        nwFurnace: isBossMint && touchesW && touchesN,
        neWinch: isBossMint && touchesE && touchesN,
        over,
      });
      return;
    }

    // 只用原有的外沿实地。钟台正对南面的街道，熔廊第二座炉的流槽朝东对准场中的铜池。
    const id = shape?.fixed?.id;
    const bell = touchesN && ((touchesE && (id === 'ly_altar' || id === 'ly_gatehouse' || id === 'bronze_street'))
      || (touchesW && id === 'palace_road'));
    const kiln = id === 'ly_kiln' && ((touchesN && touchesE) || (touchesW && !touchesN && dc >= 96));
    const turned = kiln && !touchesN;
    const width = turned ? dc : wc, depth = turned ? wc : dc;
    if ((bell || kiln) && width >= 104 && depth >= 52) {
      B(0, -1, 0, wc - 1, 5, dc - 1, kiln ? LY.brickD : LY.stoneD);
      B(0, 6, 0, wc - 1, 6, dc - 1, kiln ? LY.slag : LY.stone);
      const mid = Math.floor(width / 2);
      const frontX = M(rect.x0) + (turned ? wc - 1 : mid);
      const frontZ = M(rect.z0) + (turned ? dc - 1 - mid : dc - 1);
      const F = loc(c.w, frontX, frontZ, turned ? 1 : 0);
      // 背墙只封最深一排，旧宫墙断口、塌瓦与炉渣保留巷口通视。
      palaceWall(up(F, 7), -mid, width - mid - 1, 2 - depth, 5 - depth, kiln ? 19 : 32,
        { seed: p.seed, drops: [[-mid, -15, 12], [18, width - mid - 1, 18]] });
      for (const s of [-1, 1]) {
        const x = s * (mid - 10);
        heap(up(F, 7), x, -18, 8, 11, 3, kiln ? LY.slag : LY.tileD, kiln ? LY.charL : LY.tile);
        charPost(up(F, 7), x, -37, s > 0 ? 25 : 38, { broken: true });
      }
      if (kiln) {
        castingBay(F);
        const x = (frontX - (turned ? 10 : 0)) * CELL, z = (frontZ - (turned ? 0 : 10)) * CELL;
        tryInfillLight(c, () => c.light([x, 1.3, z], LY.moltenL, 2.6, 6.5));
        if (typeof (c as Partial<Ctx>).add === 'function') {
          smoke(c, [(frontX - (turned ? 30 : 0)) * CELL, 65 * CELL, (frontZ - (turned ? 0 : 30)) * CELL], { rate: 1.5, col: 0x413932 });
        }
      } else bellPavilion(F, id === 'ly_altar');
      return;
    }

    // 2) Outer-edge substantial blocks: imperial hall (road) vs lower packed burnt tenements/shopfronts (ward)
    if (touchesOuter && wc >= 24 && dc >= 24) {
      const ext = {
        w: touchesW && !blocksExitW ? (place === 'ward' ? 50 : 64) : 0,
        e: touchesE && !blocksExitE ? (place === 'ward' ? 50 : 64) : 0,
        n: touchesN && !blocksExitN ? (place === 'ward' ? 44 : 56) : 0,
        s: 0,
        back,
        over,
      };
      if (place === 'ward') {
        wardCluster(c, rect, B, wc, dc, p, ext);
      } else {
        imperialHall(c, rect, B, wc, dc, p, { ...ext, calm: isCalmYard });
      }
      return;
    }

    // 3) Interior medium blocks: collapsed imperial pavilion (road) or burned ward timber house (ward)
    if (wc >= 32 && dc >= 32) {
      innerPavilion(B, wc, dc, p, back, place);
      return;
    }

    // 4) Thin 1-cell walls & narrow strips: peeling crimson palace wall (road) or rammed-earth ward wall (ward)
    palaceDivider(B, wc, dc, p, back, place, isCalmYard);
  };
}
