// 第五关 · 许都雪 · 崔府（cx_court / cx_gallery / cx_vault）深度精修版（汉魏建筑规制）：
// 平直深出檐黑瓦顶（绝无明清飞檐翘角）、厚重青石台基、东西厢房向内院开窗挂灯（绝无 23 米白粉盲墙）、
// 露地红梅树坛（绝不埋入墙体）、南侧镜头前景严控低矮（y ≤ 15）、藏刀阁纯室内朱漆环首刀廊与连枝铜灯。
import type { Ctx } from '../../scenes/stage';
import { M, PLAY, SZ, hash } from '../../scenes/props';
import { addCardKind } from '../../scenes/cards';
import { ground } from '../../scenes/dress';
import { plot, tone } from '../../scenes/flora';
import type { Layout, Locale, Place, Rect } from '../types';
import type { ArenaPlan } from '../arena';
import { edgeZones, spillLight } from '../groundZones';
import { CELL } from '../../bestiary/kit';
import { CX, frame, up, plum, bamboo, bladeRack, lowBladeStand, bronzeLamp, column, wp } from './cx_kit';

addCardKind('cxpetal', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  for (const [x, y, c] of [[2, 2, '#d84a5a'], [9, 3, '#f08090'], [5, 8, '#c23a4a'], [12, 9, '#e66474'], [3, 13, '#f08090'], [10, 13, '#d84a5a']] as const) {
    r(x, y, 2, 2, c);
  }
});
addCardKind('cxsnow', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  r(1, 2, 7, 4, '#c8d0dc'); r(2, 2, 5, 1, '#e6ecf4'); r(1, 5, 7, 1, '#8c96a6');
  r(9, 8, 6, 4, '#bcc6d4'); r(10, 8, 4, 1, '#e6ecf4'); r(3, 11, 4, 3, '#6c707a');
});
addCardKind('cxincense', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  r(2, 4, 6, 2, '#5a3a26'); r(9, 10, 5, 2, '#6c4830'); r(4, 11, 3, 2, '#9e7c3e'); r(10, 4, 3, 2, '#4a2820');
});

type Bx = ReturnType<typeof frame>;

function clearShapeWalls(w: Ctx['w'], q: Rect, wc: number, dc: number, touchesS = false) {
  const X0 = M(q.x0), Z0 = M(q.z0);
  w.box(X0, 0, Z0, X0 + wc - 1, 74, Z0 + dc - 1, null);
  // Trim 2-cell plaster coping overhangs (arena.ts b0-2..b1+2) along all 4 rims + corners so zero coping floats!
  const trim = (wx: number, wz: number) => {
    if (w.has(wx, 32, wz) || w.has(wx, 28, wz) || w.has(wx, 44, wz)) return;
    for (let y = 33; y <= 74; y++) w.set(wx, y, wz, null);
  };
  for (let x = -2; x <= wc + 1; x++) {
    for (const dz of [-2, -1, dc, dc + 1]) trim(X0 + x, Z0 + dz);
  }
  for (let z = 0; z < dc; z++) {
    for (const dx of [-2, -1, wc, wc + 1]) trim(X0 + dx, Z0 + z);
  }
  // When a `#` block touches the south perimeter (touchesS), clip any full-height N-S wall corner stub above SOUTH_WALL_H (34 cells)
  if (touchesS) {
    w.box(X0, 35, Z0 + dc, X0 + wc - 1, 74, Z0 + dc + 9, null);
    for (const dx of [-2, -1, wc, wc + 1]) {
      for (let dz = dc; dz <= dc + 9; dz++) {
        for (let y = 39; y <= 74; y++) w.set(X0 + dx, y, Z0 + dz, null);
      }
    }
  }
}

/** Stately Han-Wei flat-overhanging charcoal-tile roof (汉魏深出檐平直黑瓦顶 — heavy flat eaves, bold tile ribs, clean snow rim, ZERO upturned flying corners!) */
export function manorRoof(
  B: Bx, x0: number, x1: number, z0: number, z1: number, y0: number,
  tiers = 3, th = 4, o: { alongZ?: boolean } = {},
) {
  let ya = y0, a = x0, b = x1, c = z0, e = z1;
  const alongZ = !!o.alongZ;
  for (let i = 0; i < tiers; i++) {
    if (i > 0) {
      if (alongZ) { a += 5; b -= 5; c += 3; e -= 3; }
      else { a += 3; b -= 3; c += 5; e -= 5; }
    }
    if (a + 3 >= b || c + 3 >= e) break;
    B(a, ya, c, b, ya + th - 1, e, CX.tile);
    if (i === 0) {
      // deep heavy flat Han-Wei under-eave shadow band along all four overhangs
      B(a, ya, c, b, ya, c, CX.tileD); B(a, ya, e, b, ya, e, CX.tileD);
      B(a, ya, c, a, ya, e, CX.tileD); B(b, ya, c, b, ya, e, CX.tileD);
      B(a, ya + 1, c, b, ya + 1, c, CX.tileD); B(a, ya + 1, e, b, ya + 1, e, CX.tileD);
      B(a, ya + 1, c, a, ya + 1, e, CX.tileD); B(b, ya + 1, c, b, ya + 1, e, CX.tileD);
      // Exposed straight eaves. Keep all bracket arms under the existing snow edge.
      const length = alongZ ? e - c : b - a;
      const n = Math.min(7, Math.max(1, Math.floor(length / 24)));
      for (let j = 0; j < n; j++) {
        const u = Math.round((j + .5) * length / n);
        if (alongZ) {
          for (const x of [a + 3, b - 3]) {
            B(x - 1, ya - 4, c + u - 2, x + 1, ya - 3, c + u + 2, CX.redD);
            B(x - 2, ya - 2, c + u - 5, x + 2, ya - 1, c + u + 5, CX.wood);
            B(x - 2, ya - 1, c + u - 1, x + 2, ya, c + u + 1, CX.bronzeL);
          }
        } else {
          B(a + u - 2, ya - 4, e - 6, a + u + 2, ya - 3, e - 3, CX.redD);
          B(a + u - 5, ya - 2, e - 6, a + u + 5, ya - 1, e - 1, CX.wood);
          B(a + u - 1, ya - 1, e - 7, a + u + 1, ya, e, CX.bronzeL);
        }
      }
    }
    if (alongZ) {
      for (let z = c + 2; z <= e - 2; z += 5) B(a, ya + th - 1, z, b, ya + th - 1, z, CX.tileL);
      B(a, ya + th - 1, c, a, ya + th - 1, e, CX.snow);
      B(b, ya + th - 1, c, b, ya + th - 1, e, CX.snow);
    } else {
      for (let x = a + 2; x <= b - 2; x += 5) B(x, ya + th - 1, c, x, ya + th - 1, e, CX.tileL);
      B(a, ya + th - 1, e, b, ya + th - 1, e, CX.snow);
      B(a, ya + th - 1, c, b, ya + th - 1, c, CX.snow);
    }
    ya += th;
  }
  // flat heavy Han-Wei roof ridge & restrained stepped end-caps
  if (alongZ) {
    const mx = Math.round((a + b) / 2);
    B(mx - 2, ya, c + 1, mx + 2, ya + 2, e - 1, CX.tileD);
    B(mx - 1, ya + 3, c + 2, mx + 1, ya + 3, e - 2, CX.snow);
    B(mx - 2, ya, c, mx + 2, ya + 4, c + 2, CX.tileD);
    B(mx - 2, ya, e - 2, mx + 2, ya + 4, e, CX.tileD);
  } else {
    const mz = Math.round((c + e) / 2);
    B(a + 1, ya, mz - 2, b - 1, ya + 2, mz + 2, CX.tileD);
    B(a + 2, ya + 3, mz - 1, b - 2, ya + 3, mz + 1, CX.snow);
    B(a, ya, mz - 2, a + 2, ya + 4, mz + 2, CX.tileD);
    B(b - 2, ya, mz - 2, b, ya + 4, mz + 2, CX.tileD);
  }
  return ya;
}

/** Sculptural gnarled crimson winter plum tree with full layered blossom clouds (傲雪老红梅, 100% solid connected boughs) */
export function lushPlumTree(B: Bx, x: number, y: number, z: number, H: number, seed: number) {
  const dir = seed % 2 === 0 ? 1 : -1;
  B(x - 2, y, z - 2, x + 2, y + 6, z + 2, CX.ink);
  B(x - 1, y + 7, z - 1, x + 2, y + Math.floor(H * 0.45), z + 1, CX.ink);
  const mx = x + dir * 3, my = y + Math.floor(H * 0.45);
  B(Math.min(x, mx) - 1, my - 2, z - 1, Math.max(x, mx) + 1, my + 2, z + 1, CX.ink);
  B(mx - 1, my, z - 1, mx + 1, y + Math.floor(H * 0.8), z + 1, CX.ink);
  const b1x = mx + dir * 10, b1y = y + Math.floor(H * 0.68), b1z = z + 3;
  B(Math.min(mx, b1x), b1y - 2, z - 1, Math.max(mx, b1x), b1y, b1z, CX.ink);
  const b2x = mx - dir * 10, b2y = y + Math.floor(H * 0.58), b2z = z - 3;
  B(Math.min(mx, b2x), b2y - 2, b2z, Math.max(mx, b2x), b2y, z + 1, CX.ink);
  const canopy = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
    B(cx - rx, cy, cz - rz, cx + rx, cy + ry, cz + rz, CX.blossom);
    B(cx - rx + 2, cy + ry + 1, cz - rz + 1, cx + rx - 2, cy + ry + 2, cz + rz - 1, CX.blossomL);
    B(cx - rx + 3, cy + ry + 3, cz - rz + 2, cx + rx - 3, cy + ry + 3, cz + rz - 2, CX.snow);
  };
  canopy(mx, y + Math.floor(H * 0.78), z, 11, 5, 9);
  canopy(b1x, b1y, b1z, 9, 4, 8);
  canopy(b2x, b2y, b2z, 8, 4, 7);
}

/** Sculptural carved Taihu scholar's rockery (太湖假山石) + snow cap */
export function taihuRock(B: Bx, x: number, y: number, z: number, scale = 1) {
  const s = (v: number) => Math.max(1, Math.round(v * scale));
  B(x - s(10), y, z - s(7), x + s(10), y + s(7), z + s(7), CX.stoneD);
  B(x - s(8), y + s(8), z - s(5), x + s(6), y + s(16), z + s(5), CX.stone);
  B(x - s(3), y + s(10), z - s(2), x + s(2), y + s(13), z + s(2), null);
  B(x - s(6), y + s(17), z - s(4), x + s(9), y + s(24), z + s(4), CX.stone);
  B(x - s(5), y + s(25), z - s(3), x + s(8), y + s(25), z + s(3), CX.snow);
  B(x + s(6), y + s(8), z - s(4), x + s(12), y + s(13), z + s(4), CX.stoneD);
  B(x + s(7), y + s(14), z - s(3), x + s(11), y + s(14), z + s(3), CX.snow);
}

/** Glowing carved stone garden lantern (庭院石灯笼) */
export function stoneLantern(c: Ctx, q: Rect, B: Bx, x: number, y: number, z: number, addLight = true, low = false) {
  const shaft = low ? 5 : 12;
  B(x - 4, y, z - 4, x + 4, y + 1, z + 4, CX.stoneD);
  B(x - 2, y + 2, z - 2, x + 2, y + shaft, z + 2, CX.stone);
  B(x - 4, y + shaft + 1, z - 4, x + 4, y + shaft + 2, z + 4, CX.stoneD);
  const ly0 = y + shaft + 3, ly1 = ly0 + (low ? 2 : 4);
  B(x - 2, ly0, z - 2, x + 2, ly1, z + 2, 0xf0be78, 1);
  for (const a of [-3, 3]) for (const b of [-3, 3]) B(x + a, ly0, z + b, x + a, ly1, z + b, CX.stoneD);
  B(x - 5, ly1 + 1, z - 5, x + 5, ly1 + 2, z + 5, CX.stone);
  B(x - 3, ly1 + 3, z - 3, x + 3, ly1 + 3, z + 3, CX.snow);
  if (addLight && typeof (c as Partial<Ctx>).light === 'function') {
    c.light(wp(q.x0, q.z0, 0, x, ly0 + 1, z + 4), 0xffbe7e, 2.0, 5.5);
  }
}

/** Warm candlelit lattice window helper on a south-facing Cui Manor wall (+z) */
export function manorWindow(B: Bx, wx: number, y0: number, y1: number, zf: number) {
  B(wx - 6, y0, zf - 2, wx + 6, y1, zf, null);
  B(wx - 6, y0, zf - 3, wx + 6, y1, zf - 3, 0xe2b068, 1);
  const cy = Math.round((y0 + y1) * .5);
  for (const dx of [-5, -2, 2, 5]) B(wx + dx, y0, zf - 1, wx + dx, y1, zf - 1, CX.woodD);
  for (const dy of [-2, 2]) B(wx - 6, cy + dy, zf - 1, wx + 6, cy + dy, zf - 1, CX.woodD);
  B(wx - 1, cy - 1, zf - 1, wx + 1, cy + 1, zf - 1, CX.bronzeD);
  B(wx, cy, zf, wx, cy, zf, CX.gold);
  B(wx - 7, y0 - 1, zf, wx + 7, y0 - 1, zf + 1, CX.woodD);
  B(wx - 7, y1 + 1, zf, wx + 7, y1 + 1, zf + 1, CX.woodD);
}

/** Warm candlelit lattice window on an east (+1) or west (-1) courtyard-facing Cui Manor wall */
function manorWindowZ(B: Bx, xf: number, outDir: 1 | -1, y0: number, y1: number, wz: number) {
  const in1 = xf - outDir, in2 = xf - outDir * 2, in3 = xf - outDir * 3;
  B(Math.min(xf, in2), y0, wz - 6, Math.max(xf, in2), y1, wz + 6, null);
  B(in3, y0, wz - 6, in3, y1, wz + 6, 0xe2b068, 1);
  for (const dz of [-5, -2, 2, 5]) B(in1, y0, wz + dz, in1, y1, wz + dz, CX.woodD);
  const cy = Math.round((y0 + y1) * .5);
  for (const dy of [-2, 2]) B(in1, cy + dy, wz - 6, in1, cy + dy, wz + 6, CX.woodD);
  B(in1, cy - 1, wz - 1, in1, cy + 1, wz + 1, CX.bronzeD);
  B(Math.min(xf, xf + outDir), y0 - 1, wz - 7, Math.max(xf, xf + outDir), y0 - 1, wz + 7, CX.woodD);
  B(Math.min(xf, xf + outDir), y1 + 1, wz - 7, Math.max(xf, xf + outDir), y1 + 1, wz + 7, CX.woodD);
}

/** Hanging glowing warm-amber & vermilion palace silk lantern under eaves (3 clean boxes for greedy-mesh efficiency) */
export function eaveLantern(B: Bx, x: number, y: number, z: number) {
  B(x, y + 5, z, x, y + 8, z, CX.redD);
  B(x - 2, y, z - 2, x + 2, y + 4, z + 2, CX.red);
  B(x - 1, y + 1, z - 2, x + 1, y + 3, z + 2, 0xffcc5e, 1);
  B(x - 2, y + 1, z - 1, x + 2, y + 3, z + 1, 0xffcc5e, 1);
  B(x - 1, y - 1, z - 1, x + 1, y, z + 1, CX.bronzeL);
  B(x, y - 4, z, x, y - 2, z, CX.red);
}

/** Substantial Han-Wei two-tier dressed granite plinth (厚重汉魏青石须弥台基) */
function hanPlinth(B: Bx, x0: number, z0: number, x1: number, z1: number, topY = 6) {
  B(x0, 0, z0, x1, topY - 2, z1, CX.brickD);
  B(x0, 1, z0, x1, 1, z1, CX.inkL);
  B(x0, topY - 1, z0, x1, topY - 1, z1, CX.stoneD);
  B(x0, topY, z0, x1, topY, z1, CX.stone);
}

/** Exclusive Cui Manor `#` infill: 5 rooms, Han-Wei snow-night noble manor & indoor blade-vault architecture! */
/** A snow-capped document store with open bays. Its footprint is the exact solid on the plan. */
function archiveHouse(B: Bx, wc: number, dc: number, wing: boolean) {
  const x0 = 5, x1 = wc - 6, z0 = 5, z1 = dc - 6;
  const H = wing ? 45 : 34, front = z1 - 8;
  hanPlinth(B, 0, 0, wc - 1, dc - 1, 4);
  B(2, 5, 2, wc - 3, 5, dc - 3, CX.snow);
  B(x0, 6, z0, x1, H - 3, front - 2, CX.plasterD);
  B(x0, 6, front - 1, x1, H - 2, front, CX.woodD);
  // Axis along the front or the flank, depth pointing out of the alcove.
  const shelves = (side: boolean, span: number) => {
    const box = (u: number, y: number, d: number, end: number, top: number, out: number, c: number) => {
      if (side) B(x1 - 4 + d, y, z0 + u, x1 - 4 + out, top, z0 + end, c);
      else B(x0 + u, y, front + d, x0 + end, top, front + out, c);
    };
    box(0, 7, 0, span, H - 3, 4, CX.woodD);
    for (const y of [8, 16, 24]) {
      box(0, y, 4, span, y + 1, 6, CX.wood);
      for (let j = 4; j <= span - 7; j += 8) {
        const tint = [0xc8a876, 0xd5be90, 0xa79478, 0xe6d0a2][(j / 8 + y / 8) % 4 | 0];
        box(j, y + 2, 5, j + 5, y + 5, 6, tint);
        box(j + 2, y + 2, 6, j + 2, y + 5, 6, CX.redD);
      }
    }
    if (H > 40) {
      box(1, 30, 5, span - 1, 38, 5, 0xe49c54);
      for (let i = 3; i < span; i += 5) box(i, 30, 6, i, 38, 6, CX.woodD);
      box(0, 34, 6, span, 34, 6, CX.woodD);
    }
    const bays = Math.max(1, Math.round(span / 24));
    for (let i = 0; i <= bays; i++) {
      const u = 1 + Math.round((span - 2) * i / bays);
      box(u - 1, 6, 4, u + 1, H - 2, 7, CX.red);
      box(u - 2, 6, 3, u + 2, 9, 8, CX.stoneD);
      box(u - 2, H - 6, 4, u + 2, H - 5, 8, CX.bronzeL);
      box(u - 4, H - 4, 3, u + 4, H - 2, 8, CX.redD);
    }
  };
  shelves(false, x1 - x0);
  if (wing) shelves(true, front - z0 - 2);
  B(x0, H - 1, z0, x1 + 1, H, z1 - 1, CX.red);
  const peak = manorRoof(B, 0, wc - 1, 0, dc - 1, H + 1, wing ? 4 : 3, 3);
  for (const x of [x0 + 5, x1 - 5]) {
    B(x, H - 1, z1 + 2, x, H, z1 + 2, CX.woodD);
    eaveLantern(B, x, H - 10, z1 + 2);
  }
  if (!wing) {
    const cx = Math.floor(wc / 2), cz = Math.floor(dc / 2);
    // Copper finial on the short pavilion; the long archive has a straight snowy ridge.
    B(cx - 4, peak + 2, cz - 3, cx + 4, peak + 4, cz + 3, CX.bronzeD);
    B(cx - 2, peak + 5, cz - 2, cx + 2, peak + 8, cz + 2, CX.bronzeL);
    B(cx, peak + 9, cz, cx, peak + 12, cz, CX.gold);
  }
}

export function cuiInfill(kind: 'court' | 'gallery' | 'vault', innerPool?: (c: Ctx, r: Rect) => void): NonNullable<Locale['infill']> {
  return (c, { rect: q, shape, p, back, front }) => {
    const w = c.w, B = frame(w, q.x0, q.z0);
    const wc = M(q.x1) - M(q.x0), dc = M(q.z1) - M(q.z0);
    const W = q.x1 - q.x0, D = q.z1 - q.z0;
    const box = shape?.box;
    const roomId = shape?.fixed?.id;
    const touchesW = !!box && q.x0 <= box.x0 + 0.15, touchesE = !!box && q.x1 >= box.x1 - 0.15;
    const touchesN = !!box && q.z0 <= box.z0 + 0.15, touchesS = !!box && q.z1 >= box.z1 - 0.15;
    // South camera-foreground guard: keep every south/near-south block low (y <= 15 ≈ 1.05m)!
    const nearS = !front || (!!box && q.z1 >= box.z1 - 4.2);

    // Preserve classical frozen lotus pond courtyard for interior islands in procedural cx_gallery (e.g. cloister)
    if (innerPool && !touchesW && !touchesE && !touchesN && !touchesS && W >= 4.5 && D >= 4.5) {
      innerPool(c, q);
      return;
    }

    clearShapeWalls(w, q, wc, dc, touchesS);
    if (roomId === 'cx_archive' && !nearS && !touchesN && !touchesE && wc >= 54 && dc >= 54
        && (!touchesW || (wc >= 100 && q.z0 > 0))) {
      archiveHouse(B, wc, dc, touchesW);
      return;
    }

    // ===================== A) INDOOR BLADE VAULT (cx_hall Boss — ZERO OUTDOOR SNOW, ALL RACKS FACE INWARD!) =====================
    if (kind === 'vault') {
      const TIMBER = 0x543b2e, PANEL = 0x664838, DARK = 0x362720;
      B(0, -1, 0, wc - 1, -1, dc - 1, 0x584030);
      // 1) South foreground SW/SE blocks: strictly low (y <= 14) with weapon stands ROTATED INWARD toward the hall!
      if (nearS) {
        B(2, 0, 2, wc - 3, 4, dc - 3, DARK);
        B(2, 4, 2, wc - 3, 4, dc - 3, CX.redD);
        // Low dark-lacquered folding screen along the outer-south edge (y = 5..12, red cornice y = 13)
        const sz = Math.min(dc - 6, Math.max(10, Math.floor(dc * 0.65)));
        B(4, 5, sz, wc - 5, 12, sz + 2, PANEL);
        B(3, 13, sz - 1, wc - 4, 13, sz + 3, CX.redD);
        // Rotated NORTH-facing (r = 2, facing -z into the arena!) low Han ring-pommel blade display stands
        if (wc >= 24) {
          const N = frame(w, (q.x0 + q.x1) * 0.5, q.z0 + (sz - 4) * 0.07, 2);
          const halfW = Math.floor(wc * 0.5) - 6;
          lowBladeStand(N, -halfW, halfW, 0, 5);
        }
        // Also an inward-facing blade stand & low bronze incense brazier at the inner hall-facing corner
        const isW = touchesW || (q.x0 + q.x1) < 0;
        const cx = isW ? wc - 7 : 7;
        B(cx - 3, 5, 5, cx + 3, 9, 11, CX.bronzeD);
        B(cx - 2, 10, 6, cx + 2, 11, 10, CX.bronze);
        B(cx - 1, 12, 7, cx + 1, 12, 9, 0xf2b460, 1);
        return;
      }

      // 2) West & East side-wall alcoves (!touchesN): ROTATED INWARD (r = 1 on West facing +x, r = 3 on East facing -x)!
      if (!touchesN && (touchesW || touchesE)) {
        const isW = touchesW && !touchesE;
        const S = frame(w, isW ? q.x1 - 0.07 : q.x0, (q.z0 + q.z1) * 0.5, isW ? 1 : 3);
        const halfL = Math.floor(dc * 0.5) - 2;
        const dep = wc - 1;
        if (roomId === 'cx_hall') {
          // Towering 5.6m cathedral-height mahogany blade-vault side walls with pitch-dark lacquer blade backboards & bold crimson pillars
          // (columns sit strictly between the vertical blade stacks so the 2.9m gleaming cold-steel blades pop by 2 full stops!)
          const H = 78;
          const LACQUER = 0x1a1210;
          S(-halfL, 0, -dep, halfL, 4, 0, DARK);
          S(-halfL, 4, -dep, halfL, 4, 0, CX.redD);
          S(-halfL, 5, -dep, halfL, H, -Math.min(dep, 8), TIMBER);
          // Deep pitch-dark lacquer recess backing the vertical giant-blade columns!
          S(-halfL + 2, 6, -Math.min(dep, 7), halfL - 2, H - 6, -Math.min(dep, 5), LACQUER);
          S(-halfL, H - 5, -dep, halfL, H, 1, DARK);
          S(-halfL, H - 4, -1, halfL, H - 2, 1, CX.redD);
          const SU = up(S, 5);
          // Bold crimson pillars framing the blade columns cleanly
          column(SU, -halfL + 3, -2, H - 7);
          column(SU, halfL - 3, -2, H - 7);
          if (halfL >= 42) column(SU, 0, -2, H - 7);
          return;
        }
        // raised dark timber plinth + recessed mahogany backing wall inside the alcove
        S(-halfL, 0, -dep, halfL, 4, 0, DARK);
        S(-halfL, 4, -dep, halfL, 4, 0, CX.redD);
        S(-halfL, 5, -dep, halfL, 38, -Math.min(dep, 9), TIMBER);
        S(-halfL + 3, 6, -Math.min(dep, 8), halfL - 3, 34, -Math.min(dep, 7), PANEL);
        // gleaming tall Han ring-pommel blade racks facing INWARD into the hall!
        const rackZ = -Math.min(dep - 1, 6);
        if (halfL >= 14) {
          bladeRack(S, -halfL + 5, halfL - 5, rackZ, 5, Math.min(12, Math.max(4, Math.floor(halfL / 4))), p.seed + (isW ? 5 : 13));
        }
        // crimson interior pillars lifted cleanly onto the y = 5 plinth
        const SU = up(S, 5);
        for (let lx = -halfL + 3; lx <= halfL - 3; lx += 24) column(SU, lx, -2, 33);
        // 2nd-storey overhanging crimson balcony railing & upper blade gallery on wider side blocks
        if (dep >= 26) {
          S(-halfL, 25, -dep, halfL, 26, -1, DARK);
          S(-halfL, 27, -3, halfL, 31, -1, CX.redD);
          S(-halfL, 31, -3, halfL, 32, -1, CX.red);
          if (halfL >= 16) bladeRack(S, -halfL + 6, halfL - 6, -11, 27, Math.min(10, Math.floor(halfL / 5)), p.seed + 29);
        }
        // tall Han multi-branch bronze lamp tucked inside the bay
        if (halfL >= 18) {
          const lp = bronzeLamp(S, 0, 5, -3, 22, true);
          if (dc >= 68 && typeof (c as Partial<Ctx>).light === 'function') {
            c.light(wp(isW ? q.x1 - 0.07 : q.x0, (q.z0 + q.z1) * 0.5, isW ? 1 : 3, lp[0], lp[1], lp[2] + 6), 0xffb270, 2.2, 7.5);
          }
        }
        return;
      }

      // 3) North indoor grand 2-storey lacquered Blade-Gallery Balcony (室内二层朱漆藏刀回廊!)
      if (roomId === 'cx_hall') {
        // Towering 5.6m NW & NE corner structural piers flanking the 27.4m collapsible north blade wall (stays standing in Phase 2 to frame the snowy breach!)
        const H = 78;
        B(0, 0, 0, wc - 1, 4, dc - 1, DARK);
        B(0, 4, 0, wc - 1, 4, dc - 1, CX.redD);
        B(0, 5, 0, wc - 1, H, dc - 6, TIMBER);
        B(4, 6, dc - 5, wc - 5, H - 6, dc - 4, PANEL);
        const BU = up(B, 5);
        for (const px of [5, wc - 6]) column(BU, px, dc - 3, H - 7);
        // Heavy dark-timber top cornice & Cui Clan crimson vertical banner on the inner pier face (NO white snow on indoor top cap in Phase 1!)
        B(0, H - 5, 0, wc - 1, H, dc - 1, DARK);
        B(0, H - 4, dc - 2, wc - 1, H - 2, dc - 1, CX.redD);
        B(Math.floor(wc * 0.5) - 4, 24, dc - 3, Math.floor(wc * 0.5) + 4, 48, dc - 2, CX.red);
        B(Math.floor(wc * 0.5) - 2, 31, dc - 2, Math.floor(wc * 0.5) + 2, 39, dc - 1, CX.gold);
        B(0, H + 1, 0, wc - 1, H + 3, dc - 2, DARK);
        return;
      }
      B(0, 0, 0, wc - 1, 4, dc - 1, DARK);
      B(0, 4, 0, wc - 1, 4, dc - 1, CX.redD);
      B(0, 5, 0, wc - 1, 38, 8, TIMBER);
      B(4, 6, 9, wc - 5, 34, 10, PANEL);
      // Lower gallery gleaming Han ring-pommel blade racks facing south (+z)
      if (wc >= 32) bladeRack(B, 8, wc - 9, 12, 5, 9, p.seed + 3);
      // Crimson lacquered interior pillars lifted cleanly onto y = 5 plinth
      const BU = up(B, 5);
      for (let x = 4; x <= wc - 5; x += 24) column(BU, x, dc - 4, 33);
      // Finish inner corridor-facing flank (east edge of NW block, west edge of NE block) with crimson pilasters & timber panels
      const innerX = touchesW ? wc - 2 : 1;
      for (let z = 8; z <= dc - 6; z += 18) B(innerX, 5, z, innerX + 1, 36, z + 2, CX.red);
      // 2nd-storey overhanging mezzanine balcony + crimson railing + upper illuminated blade showcase + Cui Clan banners
      B(0, 24, 0, wc - 1, 26, dc - 2, DARK);
      B(0, 27, dc - 4, wc - 1, 31, dc - 2, CX.redD);
      B(0, 31, dc - 4, wc - 1, 32, dc - 2, CX.red);
      if (wc >= 36) {
        bladeRack(B, 10, wc - 11, 14, 27, 8, p.seed + 11);
        for (const bx of [14, wc - 16]) {
          B(bx - 4, 12, dc - 2, bx + 4, 24, dc - 1, CX.red);
          B(bx - 2, 16, dc - 1, bx + 2, 20, dc, CX.gold);
        }
      }
      // Tall Han multi-branch bronze candelabra casting warm amber light across the blade racks
      const lx = Math.floor(wc * 0.5);
      const lp = bronzeLamp(B, lx, 5, dc - 6, 24, true);
      if (typeof (c as Partial<Ctx>).light === 'function') c.light(wp(q.x0, q.z0, 0, lp[0], lp[1], dc + 4), 0xffb270, 2.6, 8);
      return;
    }

    // ===================== B) OUTDOOR SNOWY HAN-WEI CUI MANOR =====================
    B(0, -1, 0, wc - 1, -1, dc - 1, CX.snow);

    // 1) Narrow 1-cell partition strips: strictly low nearS; tall 2.5m covered veranda or crimson-pilastered garden wall elsewhere (NO miniature wall-top roof!)
    if (D < 2.6 || W < 2.6) {
      const alongX = W >= D;
      const H = nearS ? 10 : 36;
      if (alongX) {
        if (!nearS && (kind === 'gallery' || roomId === 'cx_study') && wc >= 38) {
          hanPlinth(B, 0, 0, wc - 1, dc - 1, 4);
          B(0, 5, 1, wc - 1, H, 5, CX.plaster);
          // 朱漆廊柱 + 朱漆美人靠护栏 + 朱漆檐枋 + 檐下成排暖黄灯笼
          B(0, 5, dc - 4, wc - 1, 10, dc - 2, CX.redD);
          B(0, 11, dc - 4, wc - 1, 12, dc - 2, CX.red);
          for (let x = 2; x <= wc - 4; x += 20) B(x, 5, dc - 4, x + 2, H, dc - 2, CX.red);
          B(0, H - 3, dc - 4, wc - 1, H, dc - 2, CX.red);
          manorRoof(B, -1, wc, -1, dc, H + 1, 2, 4);
          for (let lx = 12; lx <= wc - 12; lx += 26) eaveLantern(B, lx, H - 9, dc - 1);
        } else {
          const z0 = Math.max(2, Math.floor(dc / 2) - 4), z1 = Math.min(dc - 3, z0 + 8);
          B(0, 0, z0 - 1, wc - 1, 3, z1 + 1, CX.brickD);
          B(0, 4, z0, wc - 1, H, z1, CX.plaster);
          B(0, 5, z0 - 1, wc - 1, 8, z1 + 1, CX.red);
          for (let x = 4; x <= wc - 5; x += 20) B(x, 4, z0 - 1, x + 2, H, z1 + 1, CX.red);
          if (!nearS) {
            B(0, H - 2, z0 - 1, wc - 1, H, z1 + 1, CX.red);
            for (let lx = 12; lx <= wc - 12; lx += 26) eaveLantern(B, lx, H - 9, z1 + 2);
          }
          B(-1, H + 1, z0 - 2, wc, H + 3, z1 + 2, CX.tile);
          B(0, H + 4, z0 - 1, wc - 1, H + 4, z1 + 1, CX.snow);
        }
      } else {
        // Vertical N-S courtyard wall strip: vermilion pilasters, balustrade & dense glowing eave lanterns facing inward!
        const x0 = Math.max(2, Math.floor(wc / 2) - 4), x1 = Math.min(wc - 3, x0 + 8);
        B(x0 - 1, 0, 0, x1 + 1, 3, dc - 1, CX.brickD);
        B(x0, 4, 0, x1, H, dc - 1, CX.plaster);
        B(x0 - 1, 5, 0, x1 + 1, 8, dc - 1, CX.red);
        for (let z = 4; z <= dc - 5; z += 18) B(x0 - 1, 4, z, x1 + 1, H, z + 2, CX.red);
        if (!nearS) {
          B(x0 - 1, H - 2, 0, x1 + 1, H, dc - 1, CX.red);
          const outDir: 1 | -1 = touchesW ? 1 : -1;
          const xf = outDir > 0 ? x1 : x0;
          for (let z = 14; z <= dc - 14; z += 26) {
            B(xf, 16, z - 4, xf, 26, z + 4, 0xf2bc66, 1);
            for (let u = z - 3; u <= z + 3; u += 3) B(xf + outDir, 16, u, xf + outDir, 26, u, CX.redD);
          }
          for (let lz = 12; lz <= dc - 12; lz += 26) eaveLantern(B, xf + outDir * 2, H - 9, lz);
        }
        B(x0 - 2, H + 1, 0, x1 + 2, H + 3, dc - 1, CX.tile);
        B(x0 - 1, H + 4, 0, x1 + 1, H + 4, dc - 1, CX.snow);
      }
      return;
    }

    // 2) Substantial blocks: bleed off-camera on touched outer edges (south foreground strictly low!)
    const extW = touchesW ? 64 : 0, extE = touchesE ? 64 : 0, extN = touchesN ? 56 : 0, extS = touchesS && !back ? 24 : 0;
    const x0 = -extW, x1 = wc - 1 + extE, z0 = -extN, z1 = dc - 1 + extS;
    B(x0 - 3, -1, z0 - 3, x1 + 3, -1, z1 + 3, CX.snow);

    const isNW = touchesN && touchesW, isNE = touchesN && touchesE;

    // --- Archetype 3 (checked FIRST so south foreground NEVER gets tall towers!): Low Han-Wei Snow Courtyard Balustrade (y <= 15!) ---
    if (nearS) {
      B(x0, 0, z0, x1, 3, z1, CX.brickD);
      B(x0, 4, z0, x1, 4, z1, CX.stone);
      // low whitewashed courtyard wall with vivid vermilion balustrade & snow-capped coping (top y = 14 = 0.98m!)
      B(x0, 5, z0, x1, 10, z1, CX.plaster);
      B(x0, 8, z0, x1, 10, z0 + 2, CX.red);
      for (let x = Math.max(2, x0); x <= Math.min(wc - 4, x1); x += 14) B(x, 5, z0, x + 2, 11, z0 + 2, CX.red);
      B(x0 - 1, 11, z0 - 1, x1 + 1, 12, z1 + 1, CX.tile);
      B(x0, 13, z0, x1, 13, z1, CX.snow);
      if (wc >= 28) stoneLantern(c, q, B, touchesW ? wc - 8 : 8, 5, 8, false, true);
      return;
    }

    // --- Archetype 1: Sculptural Taihu Rockery & Blossoming Crimson Plum Garden (假山红梅庭院) ---
    const isPlumGarden = ((roomId === 'cx_study' || roomId === 'cx_bamboo' || roomId === 'cx_archive') && isNW)
      || ((roomId === 'cx_garden' || roomId === 'cx_lotus' || roomId === 'yard_5') && isNE);
    if (isPlumGarden) {
      hanPlinth(B, x0, z0, x1, z1, 4);
      B(x0, 4, z0, x1, 4, z1, CX.snow);
      // Full-height 2.5m plastered garden wall (avoid squat head-high wall under a roof!)
      B(x0, 5, z0, x1, 36, z0 + 6, CX.plaster);
      manorRoof(B, x0 - 2, x1 + 2, z0 - 2, z0 + 8, 37, 2, 3);
      if (touchesW) B(x0, 5, z0, x0 + 6, 34, z1, CX.plaster);
      if (touchesE) B(x1 - 6, 5, z0, x1, 34, z1, CX.plaster);
      const gx = Math.floor(wc * 0.46), gz = Math.floor(dc * 0.56);
      taihuRock(B, gx, 5, gz, 1.25);
      lushPlumTree(B, Math.max(12, gx - 16), 5, Math.max(12, gz - 10), 46, p.seed + 17);
      if (wc >= 42) lushPlumTree(B, Math.min(wc - 12, gx + 18), 5, Math.min(dc - 12, gz + 4), 38, p.seed + 31);
      // Bamboo lifted cleanly onto the y = 5 terrace!
      bamboo(up(frame(w, q.x0 + 0.9, q.z0 + 0.5), 5), 0, Math.min(28, wc - 14), 0, 47, p.seed + 13);
      if ((roomId === 'cx_garden' || roomId === 'cx_lotus') && wc >= 48) {
        const ax = wc - 16, az = Math.floor(dc * 0.48);
        B(ax - 15, 5, az - 13, ax + 15, 7, az + 13, CX.stone);
        // Arbor columns lifted cleanly onto the y = 8 stone terrace (32 voxels = 2.24m clear columns -> 2.8m eave!)
        const AU = up(B, 8);
        for (const ox of [-12, 10]) for (const oz of [-10, 8]) column(AU, ax + ox, az + oz, 32);
        B(ax - 12, 8, az - 10, ax + 12, 13, az - 9, CX.red);
        B(ax + 11, 8, az - 10, ax + 12, 13, az + 10, CX.red);
        const rA = manorRoof(B, ax - 19, ax + 19, az - 17, az + 17, 43, 2, 4);
        manorRoof(B, ax - 11, ax + 11, az - 9, az + 9, rA - 1, 2, 3);
        eaveLantern(B, ax, 34, az + 9);
      }
      stoneLantern(c, q, B, Math.min(wc - 8, Math.max(8, touchesW ? wc - 10 : 10)), 5, dc - 9);
      return;
    }

    // --- Archetype 2: Winter Bamboo & Open Han-Wei Tea Pavilion (竹影石灯茶亭) ---
    if ((roomId === 'cx_alley' || roomId === 'cx_pavilion') && isNE) {
      hanPlinth(B, x0, z0, x1, z1, 5);
      const px = Math.floor(wc * 0.45), pz = Math.floor(dc * 0.52);
      // Pavilion columns lifted cleanly onto y = 6 granite terrace (34 voxels = 2.38m columns -> 2.94m eave!)
      const PU = up(B, 6);
      for (const a of [-16, 14]) for (const b of [-14, 12]) column(PU, px + a, pz + b, 34);
      B(px - 16, 6, pz - 14, px + 16, 12, pz - 13, CX.red);
      B(px + 15, 6, pz - 14, px + 16, 12, pz + 14, CX.red);
      B(px - 16, 6, pz - 14, px - 15, 12, pz + 14, CX.red);
      const r1 = manorRoof(B, px - 23, px + 23, pz - 20, pz + 20, 43, 2, 4);
      B(px - 10, r1 - 2, pz - 8, px + 10, r1 + 10, pz + 8, CX.redD);
      B(px - 5, r1 + 1, pz + 8, px + 5, r1 + 7, pz + 9, 0xf2bc6a, 1);
      manorRoof(B, px - 15, px + 15, pz - 13, pz + 13, r1 + 11, 2, 3);
      stoneLantern(c, q, B, 9, 6, dc - 9);
      // Bamboo lifted cleanly onto the y = 6 terrace!
      bamboo(up(frame(w, q.x0 + (wc + 10) * 0.07, q.z0 + 1.0), 6), -10, 14, 0, 48, p.seed + 7);
      bamboo(up(frame(w, q.x0 + 1.2, q.z0 - 1.2), 6), -10, 14, 0, 44, p.seed + 19);
      return;
    }

    // --- Archetype 4: Towering 2-Storey / 3-Storey Han-Wei Snow-Crowned Cui Manor Halls (ALL courtyard faces articulated!) ---
    const isThreeStorey = ((roomId === 'cx_study' || roomId === 'cx_bamboo' || roomId === 'cx_archive') && isNE)
      || ((roomId === 'cx_garden' || roomId === 'cx_alley' || roomId === 'cx_lotus' || roomId === 'cx_pavilion') && isNW)
      || (roomId === 'cx_vault_wing' && !touchesW && !touchesE && !touchesN && !touchesS);
    const isFlankHall = (touchesW || touchesE) && !touchesN && dc >= wc * 0.85;
    const H1 = isThreeStorey ? 42 : 36;

    // Substantial Han-Wei dressed-granite plinth + whitewashed plaster + crimson colonnades on ALL exposed courtyard faces!
    hanPlinth(B, x0, z0, x1, z1, 6);
    B(x0, 7, z0, x1, H1, z1, CX.plaster);
    B(x0, 7, z0, x1, 9, z1, CX.plasterD);

    // South face (+z, facing arena when front is open)
    B(x0, 7, z1 - 1, x1, 11, z1, CX.redD);
    B(x0, 11, z1 - 1, x1, 12, z1, CX.red);
    for (let x = x0; x <= x1; x += 22) {
      const px = Math.min(x, x1 - 2);
      B(px, 7, z1 - 2, px + 2, H1, z1, CX.red);
      B(px, 7, z0, px + 2, H1, z0 + 2, CX.redD);
    }
    B(x0, H1 - 2, z1 - 2, x1, H1, z1, CX.red);
    B(x0, H1 - 3, z1, x1, H1 - 3, z1, CX.redD);

    const winXs = [Math.round(wc * 0.24), Math.round(wc * 0.50), Math.round(wc * 0.76)].filter(v => v > 12 && v < wc - 12);
    for (const wx of winXs.slice(0, 3)) manorWindow(B, wx, 15, 27, z1);
    for (let lx = 12; lx <= wc - 12; lx += 26) eaveLantern(B, lx, H1 - 9, z1 + 2);

    // East & West courtyard-facing facades (rotate/articulate inward toward combat floor — vivid vermilion colonnade + dense warm lantern row!)
    let sideLightAt: [number, number, number] | null = null;
    const decorateSideFace = (xf: number, outDir: 1 | -1) => {
      const xIn = outDir > 0 ? xf - 2 : xf, xOut = outDir > 0 ? xf : xf + 2;
      B(xf, 7, z0, xf, 11, z1, CX.redD);
      B(xf, 11, z0, xf, 12, z1, CX.red);
      for (let z = Math.max(z0, 4); z <= dc - 6; z += 20) {
        B(xIn, 7, z, xOut, H1, z + 2, CX.red);
      }
      B(xIn, H1 - 2, z0, xOut, H1, z1, CX.red);
      B(xf, H1 - 3, z0, xf, H1 - 3, z1, CX.redD);
      for (let wz = 14; wz <= dc - 14; wz += 28) {
        manorWindowZ(B, xf, outDir, 15, 27, wz);
        if (!sideLightAt) sideLightAt = [xf + outDir * 5, 22, wz];
      }
      for (let lz = 12; lz <= dc - 12; lz += 26) {
        eaveLantern(B, xf + outDir * 2, H1 - 9, lz);
      }
    };
    if (!touchesE) decorateSideFace(wc - 1, 1);
    if (!touchesW) decorateSideFace(0, -1);

    if (typeof (c as Partial<Ctx>).light === 'function' && (isNW || isNE || isThreeStorey)) {
      if (winXs.length) c.light(wp(q.x0, q.z0, 0, winXs[0], 22, z1 + 6), 0xffb878, 2.0, 6.5);
      else if (sideLightAt) c.light(wp(q.x0, q.z0, 0, sideLightAt[0], sideLightAt[1], sideLightAt[2]), 0xffb878, 1.9, 6.5);
    }

    // 1st-tier heavy flat Han-Wei charcoal-tile roof (ridge oriented along Z for flanking wing halls!)
    const r1Top = manorRoof(B, x0 - 4, x1 + 4, z0 - 4, z1 + 5, H1 + 1, 2, 4, { alongZ: isFlankHall });

    // 2nd-storey aristocratic recessed pavilion (二层重檐楼阁)
    if (wc >= 42 && dc >= 30) {
      const s2x0 = touchesW ? Math.max(x0 + 14, -22) : 8;
      const s2x1 = touchesE ? Math.min(x1 - 14, wc + 22) : wc - 9;
      const s2z0 = Math.max(z0 + 10, -16), s2z1 = z1 - 5;
      const y2 = r1Top - 2, H2 = 24;
      if (s2x1 - s2x0 >= 28 && s2z1 - s2z0 >= 18) {
        B(s2x0, y2, s2z0, s2x1, y2 + H2, s2z1, CX.plaster);
        for (let x = s2x0; x <= s2x1; x += 24) B(Math.min(x, s2x1 - 2), y2, s2z1 - 2, Math.min(x, s2x1 - 2) + 2, y2 + H2, s2z1, CX.red);
        B(s2x0 - 3, y2 + 1, s2z1 + 1, s2x1 + 3, y2 + 5, s2z1 + 3, CX.red);
        for (const wx of winXs.slice(0, 2)) {
          if (wx > s2x0 + 9 && wx < s2x1 - 9) manorWindow(B, wx, y2 + 7, y2 + 17, s2z1);
        }
        // Articulate 2nd-storey inner flank face too on wing halls
        if (!touchesE && s2x1 <= wc - 6) {
          for (let wz = Math.max(s2z0 + 10, 12); wz <= s2z1 - 10; wz += 24) manorWindowZ(B, s2x1, 1, y2 + 7, y2 + 17, wz);
        }
        if (!touchesW && s2x0 >= 6) {
          for (let wz = Math.max(s2z0 + 10, 12); wz <= s2z1 - 10; wz += 24) manorWindowZ(B, s2x0, -1, y2 + 7, y2 + 17, wz);
        }
        const r2Top = manorRoof(B, s2x0 - 5, s2x1 + 5, s2z0 - 5, s2z1 + 6, y2 + H2 + 1, 2, 4, { alongZ: isFlankHall });

        if (isThreeStorey) {
          const mx = Math.min(wc - 18, Math.max(18, Math.floor(wc * 0.5))), mz = Math.max(s2z0 + 10, Math.floor((s2z0 + s2z1) / 2));
          B(mx - 14, r2Top - 2, mz - 10, mx + 14, r2Top + 15, mz + 10, CX.plaster);
          for (const ax of [-14, 12]) for (const az of [-10, 8]) B(mx + ax, r2Top - 2, mz + az, mx + ax + 2, r2Top + 16, mz + az + 2, CX.red);
          manorWindow(B, mx, r2Top + 3, r2Top + 11, mz + 10);
          manorRoof(B, mx - 20, mx + 20, mz - 15, mz + 15, r2Top + 16, 2, 4);
        }
      }
    }

    // Un-entombed crimson winter plum tree: NEVER plant inside extW/extE/extN walls!
    // Place on an open snow granite planter bed strictly outside the building footprint (verified empty first).
    if (touchesN && !back && wc >= 44) {
      const px = touchesW ? q.x1 + 1.4 : q.x0 - 1.4;
      const pz = q.z1 - 1.0;
      const PX = M(px), PZ = M(pz);
      const inArena = px > PLAY.x0 + 0.4 && px < PLAY.x1 - 0.4 && pz > PLAY.z0 + 0.4 && pz < PLAY.z1 - 0.4;
      if (!inArena && !w.has(PX, 6, PZ) && !w.has(PX, 18, PZ)) {
        const Pb = frame(w, px, pz);
        Pb(-6, 0, -6, 6, 2, 6, CX.stoneD); Pb(-5, 2, -5, 5, 2, 5, CX.snow);
        plum(up(Pb, 3), 0, 0, 40, p.seed + 5);
      }
    }
  };
}

/** Distant atmospheric Xudu snow-night aristocratic capital skyline & winter mountain horizon + flanking manor roofs/plums */
export function cuiDistantBackdrop(c: Ctx, f: { layout: Layout; p: Place }) {
  const w = c.w;
  const addMass = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, topC?: number, lowC?: number) => {
    plot(w).masses.push({
      x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0, y1, z0: Math.min(z0, z1), z1: Math.max(z0, z1),
      cx: 0, cz: 0, top: topC ?? tone(side, 1.12), side, low: lowC ?? tone(side, 0.72), band: 6,
    });
  };
  const farZ = Math.min(PLAY.z0 - 13, SZ(-22));

  // 1) Distant Xudu Snowy Aristocratic Mansions & 3-Storey Han-Wei Towers (远景许都雪夜重檐府邸剪影)
  for (const [cxM, dzM, wM, dM, tiers] of [
    [-34, -10, 16, 10, [[42, 0x4e5968], [8, 0x222a36], [30, 0x626e7e], [8, 0x222a36], [22, 0x566272], [9, 0x222a36]]],
    [  0, -15, 24, 12, [[52, 0x566272], [9, 0x222a36], [38, 0x6c7888], [9, 0x222a36], [26, 0x5e6a7a], [10, 0x222a36]]],
    [ 34, -11, 17, 10, [[46, 0x4e5968], [8, 0x222a36], [32, 0x626e7e], [8, 0x222a36]]],
  ] as Array<[number, number, number, number, Array<[number, number]>]>) {
    const cx = M(cxM), cz = M(farZ + dzM);
    let hw = M(wM / 2), hd = M(dM / 2), y = -1;
    for (let ti = 0; ti < tiers.length; ti++) {
      const [hh, col] = tiers[ti];
      const isRoof = ti % 2 === 1;
      const rh = isRoof ? hw + 6 : hw, rd = isRoof ? hd + 5 : hd;
      addMass(cx - rh, y, cz - rd, cx + rh, y + hh, cz + rd, col, isRoof ? CX.snow : tone(col, 1.08), tone(col, 0.74));
      y += hh + 1;
      if (isRoof) { hw = Math.max(12, Math.round(hw * 0.78)); hd = Math.max(10, Math.round(hd * 0.78)); }
    }
  }

  // 2) (Receding snow-capped Xudu mountain ridges & multi-courtyard roof skyline now built by 3-layer farHorizon.ts!)

  // 3) Flanking East & West snowy noble manor roofs & un-entombed crimson plum groves on drawn rooms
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
  for (const side of [-1, 1] as const) {
    const sideName = side < 0 ? 'left' : 'right';
    const edgeX = side < 0 ? PLAY.x0 : PLAY.x1;
    for (let i = 0; i < 3; i++) {
      const zc = PLAY.z0 + 3.4 + i * ((PLAY.z1 - PLAY.z0 - 6.4) / 2);
      if (blocksExit(sideName, zc)) continue;
      const xc = edgeX + side * (5.6 + (i % 2) * 1.3);
      const cx = M(xc), cz = M(zc);
      if (!checkEmpty(cx - 28, cz - 22, cx + 28, cz + 22)) continue;
      const hh = 38 + (i % 2) * 14;
      addMass(cx - 26, -1, cz - 20, cx + 26, 6, cz + 20, CX.stoneD, CX.stone, CX.brickD);
      addMass(cx - 24, 7, cz - 18, cx + 24, hh, cz + 18, CX.plaster, CX.plaster, CX.plasterD);
      addMass(cx - 30, hh + 1, cz - 24, cx + 30, hh + 8, cz + 24, CX.tile, CX.snow, CX.tileD);
      const px = xc - side * 2.6, pz = zc + 2.2;
      if (i === 1 && checkEmpty(M(px) - 6, M(pz) - 6, M(px) + 6, M(pz) + 6)) {
        const Pb = frame(w, px, pz);
        Pb(-6, 0, -6, 6, 2, 6, CX.stoneD); Pb(-5, 2, -5, 5, 2, 5, CX.snow);
        plum(up(Pb, 3), 0, 0, 44, f.p.seed + 50 + (side > 0 ? 11 : 0));
      }
    }
  }
}

/** Snowy outdoor courtyard micro-detail for cx_court & cx_gallery: fallen crimson plum petals, snow drifts & wall-root stones */
export function cuiEdgeDress(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const w = c.w, sd = f.p.seed;
  const ez = f.arena?.shape ? edgeZones(f.arena.shape, f.arena.gates, sd) : null;
  // T4 返工：战斗屋院角栽傲雪红梅（多段屋每进庭院的院角都栽，紧贴内墙角 1 格处，完全避开门道与过道；枝冠高出头顶不挡走位，一眼「红梅映白雪」）
  if (ez && f.arena?.shape?.fixed?.id !== 'cx_hall') {
    const g = ez.grid;
    const plumPts: Array<[number, number]> = [];
    // 先扫紧贴两面墙的内角（南段主战院优先），控在 4 株内守住三角面预算
    for (let j = g.nz - 2; j >= 1 && plumPts.length < 4; j--) for (let i = 1; i < g.nx - 1 && plumPts.length < 4; i++) {
      const x = g.cx(i), z = g.cz(j);
      if (ez.wall(x, z) !== 1 || !ez.corner(x, z, 2) || ez.doorway(x, z)) continue;
      if (z > PLAY.z1 - 2.4) continue; // 不挡南侧镜头前景
      if (plumPts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 4.8)) continue;
      const X = M(x), Z = M(z);
      if (w.has(X, 4, Z) || w.has(X, 14, Z) || !w.has(X, -1, Z)) continue;
      const wallN = ez.wall(x, z - 0.55) === 0, wallW = ez.wall(x - 0.55, z) === 0, wallE = ez.wall(x + 0.55, z) === 0;
      if (!wallN && !wallW && !wallE) continue;
      const dx = wallW ? 1 : wallE ? -1 : 0;
      const dz = wallN ? 1 : -1;
      const B = frame(w, x, z);
      // 石台树池紧贴墙角 + 虬曲墨枝 + 丰满覆雪红梅冠（高出人物头顶、院角一眼红白相映）
      B(-3, 0, -3, 3, 2, 3, CX.stoneD); B(-2, 2, -2, 2, 2, 2, CX.snow);
      B(-1, 3, -1, 1, 24, 1, CX.plum);
      B(Math.min(0, dx * 7), 19, Math.min(0, dz * 7), Math.max(0, dx * 7), 22, Math.max(0, dz * 7), CX.plum);
      B(Math.min(dx * 2, dx * 11), 22, Math.min(dz * 2, dz * 5), Math.max(dx * 2, dx * 11), 25, Math.max(dz * 2, dz * 5), CX.plumD);
      const cx1 = dx * 5, cz1 = dz * 5, cx2 = dx * 10, cz2 = dz * 2;
      B(cx1 - 6, 24, cz1 - 5, cx1 + 6, 29, cz1 + 5, CX.blossom);
      B(cx1 - 5, 30, cz1 - 4, cx1 + 5, 31, cz1 + 4, CX.blossomL);
      B(cx1 - 3, 32, cz1 - 2, cx1 + 3, 32, cz1 + 2, CX.snow);
      B(cx2 - 5, 21, cz2 - 4, cx2 + 5, 25, cz2 + 4, CX.blossom);
      B(cx2 - 4, 26, cz2 - 3, cx2 + 4, 27, cz2 + 3, CX.blossomL);
      B(cx2 - 2, 28, cz2 - 2, cx2 + 2, 28, cz2 + 2, CX.snow);
      // 树根积雪上散落几簇鲜红梅瓣
      B(dx * 3, 0, dz * 2, dx * 4, 0, dz * 3, CX.blossom);
      plumPts.push([x, z]);
    }
  }
  // T4 返工：檐下成排暖黄灯笼与亮窗把近墙白雪带染成一片片暖金黄光池（全画质档生效，单次 spillLight 守住面数）
  if (ez) {
    spillLight(w, ez, CELL, { yBand: [10, 38], k: [0.72, 0.42], depth: [3, 5], tint: 0xffc060 });
  }
  const nearWall = (x: number, z: number) => {
    const X = M(x), Z = M(z);
    if (w.has(X, 1, Z) || w.has(X, 6, Z) || !w.has(X, -1, Z)) return false;
    // Full solid ground footprint (±0.49m) so petals never hang over frozen ponds or bridges
    if (!w.has(X + 7, -1, Z) || !w.has(X - 7, -1, Z) || !w.has(X, -1, Z + 7) || !w.has(X, -1, Z - 7)) return false;
    return w.has(X + 9, 6, Z) || w.has(X - 9, 6, Z) || w.has(X, 6, Z + 9) || w.has(X, 6, Z - 9);
  };
  const hitsPath = (x: number, z: number) => (f.layout.path ?? []).some(q => x > q.x0 - 0.5 && x < q.x1 + 0.5 && z > q.z0 - 0.5 && z < q.z1 + 0.5);
  // Removed oversized flat 'cxsnow' cardboard strips; keep delicate small plum petals tucked strictly at dry wall roots
  for (const [kind, count, sMin, sMax, salt] of [
    ['cxpetal', 70, 0.44, 0.66, 11],
  ] as const) {
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 24) {
      tries++;
      const x = PLAY.x0 + 0.45 + hash(tries, sd + salt, 7) * (PLAY.x1 - PLAY.x0 - 0.9);
      const z = PLAY.z0 + 0.45 + hash(tries, sd + salt, 17) * (PLAY.z1 - PLAY.z0 - 0.9);
      if (!nearWall(x, z)) continue;
      const y = ground(c, x, z); if (y == null || y > 0.08) continue;
      c.cards.add(kind, x, z, { y: y + 0.012, s: sMin + hash(tries, sd, salt + 3) * (sMax - sMin), tint: 0xffffff });
      placed++;
    }
  }
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 200 && pts.length < 12; i++) {
    const x = PLAY.x0 + 0.7 + hash(i, sd, 61) * (PLAY.x1 - PLAY.x0 - 1.4);
    const z = PLAY.z0 + 0.7 + hash(i, sd, 67) * (PLAY.z1 - PLAY.z0 - 1.4);
    const X = M(x), Z = M(z);
    if (w.has(X, 1, Z) || !w.has(X, -1, Z) || hitsPath(x, z)) continue;
    if (pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 2.8)) continue;
    const touchN = w.has(X, 6, Z - 6) && !w.has(X, 1, Z + 12) && !w.has(X - 5, 1, Z) && !w.has(X + 5, 1, Z);
    if (!touchN) continue;
    if (pts.length % 2 === 0) {
      w.box(X - 3, 0, Z - 2, X + 2, 3, Z + 2, CX.stoneD);
      w.box(X - 2, 4, Z - 1, X + 1, 5, Z + 1, CX.stone);
      w.box(X - 2, 6, Z - 1, X + 1, 6, Z + 1, CX.snow);
    } else {
      w.box(X - 2, 0, Z - 2, X + 2, 2, Z + 2, CX.stoneD);
      w.box(X - 1, 3, Z - 1, X + 1, 6, Z + 1, CX.bronzeD);
      w.box(X - 1, 7, Z - 1, X + 1, 7, Z + 1, 0xe6aa60, 1);
    }
    pts.push([x, z]);
  }
}

/** Dedicated indoor dressing for cx_vault (藏刀阁): lacquer weapon display plinths, bronze floor braziers & warm amber incense motes — ZERO snow, ZERO petals, ZERO Taihu boulders! */
export function vaultDress(c: Ctx, f: { layout: Layout; p: Place }) {
  const w = c.w, sd = f.p.seed;
  const hitsPath = (x: number, z: number) => (f.layout.path ?? []).some(q => x > q.x0 - 0.6 && x < q.x1 + 0.6 && z > q.z0 - 0.6 && z < q.z1 + 0.6);
  // Removed oversized flat 'cxincense' cardboard strips; keep crisp 3D lacquer blade plinths & bronze floor braziers below!
  // Low non-blocking indoor vault wall-root accents (gleaming lacquer blade plinths + bronze incense braziers)
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 220 && pts.length < 10; i++) {
    const x = PLAY.x0 + 0.9 + hash(i, sd, 71) * (PLAY.x1 - PLAY.x0 - 1.8);
    const z = PLAY.z0 + 0.9 + hash(i, sd, 79) * (PLAY.z1 - PLAY.z0 - 2.6);
    if (z > PLAY.z1 - 3.6) continue; // keep south camera approach clear
    const X = M(x), Z = M(z);
    if (w.has(X, 1, Z) || !w.has(X, -1, Z) || hitsPath(x, z)) continue;
    if (pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3.0)) continue;
    const touchN = w.has(X, 6, Z - 6) && !w.has(X, 1, Z + 12) && !w.has(X - 7, 1, Z) && !w.has(X + 7, 1, Z);
    if (!touchN) continue;
    if (pts.length % 2 === 0) {
      // gleaming low rosewood weapon display plinth with Han ring-pommel blade
      lowBladeStand(frame(w, x, z, 0), -7, 7, -1, 0);
    } else {
      // carved bronze tripod floor incense brazier (博山铜香炉) with glowing amber embers
      w.box(X - 3, 0, Z - 3, X + 3, 1, Z + 3, CX.ink);
      w.box(X - 2, 2, Z - 2, X + 2, 5, Z + 2, CX.bronzeD);
      w.box(X - 3, 6, Z - 3, X + 3, 7, Z + 3, CX.bronze);
      w.box(X - 2, 8, Z - 2, X + 2, 8, Z + 2, 0xe89c48, 1);
    }
    pts.push([x, z]);
  }
  // Warm amber incense motes drifting gently in the candlelit blade vault
  c.ambient({ kind: 'dust', color: 0xf0be78, rate: 1.5, area: { x0: PLAY.x0 + 1, z0: PLAY.z0 + 1, x1: PLAY.x1 - 1, z1: PLAY.z1 - 1 }, y: [0.35, 2.5] });
  c.ambient({ kind: 'embers', color: 0xffa84c, rate: 0.55, area: { x0: PLAY.x0 + 2, z0: PLAY.z0 + 1, x1: PLAY.x1 - 2, z1: PLAY.z0 + 7 }, y: [0.4, 2.2] });
}
