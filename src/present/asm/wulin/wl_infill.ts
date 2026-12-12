// 第四关 · 锁江 · 乌林水寨（wl_dock / wl_camp / wl_tower）深度精修版：
// 五间房各自拥有截然不同的水上/军营建筑结构与高精细度船械细节（彻底破除雷同、穿模与镜头遮挡）：
//  - wl_chains（连环战船）：西北三层重檐主楼船+避让船楼的独立右舷硬帆主桅、东北撞击起火残舰、中段铁索大绞盘台、南侧低矮盾舷；
//  - wl_jetty（水寨栈桥）：西北三层水门木构箭楼、东北敞开水师武库锻棚（炉火/兵架/盾排）、中段点将战鼓台；
//  - wl_barracks / wl_drydock / wl_drumcamp（乌林大营 · 纯陆营无搁浅战船）：西北中军帅台大帐、东北军械望楼与拴马厩、中段三层营寨望楼、南侧低矮木栅粮垛；
//  - wl_flagship（楼船甲板 Boss）：西北指挥艉楼+硬帆主桅、中左拍竿绞盘战台、东北错开无重叠双联床弩战台、中右点将战鼓重弩台、南侧低矮船首绞盘；
//  - yard_4（泊船小栈）：西北暖灯重檐渡口茶亭 + 南侧低矮货船首。
import type { Ctx } from '../../scenes/stage';
import { M, PLAY, SZ, hash } from '../../scenes/props';
import { addCardKind } from '../../scenes/cards';
import { ground } from '../../scenes/dress';
import { plot, tone } from '../../scenes/flora';
import type { Layout, Locale, Place, Rect } from '../types';
import type { ArenaPlan } from '../arena';
import { edgeZones, firePools } from '../groundZones';
import { CELL } from '../../bestiary/kit';
import { WL, frame, up, deck, tent, flagpole, fireBasket, lantern, chainCoil, hull, smoke, wp } from './wl_kit';

addCardKind('wlrope', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  r(2, 2, 10, 2, '#9a8258'); r(2, 10, 10, 2, '#9a8258'); r(2, 4, 2, 6, '#7e6844'); r(10, 4, 2, 6, '#b89e6e');
  r(4, 4, 6, 1, '#6a5638'); r(4, 9, 6, 1, '#b89e6e'); r(13, 12, 3, 2, '#5a4430');
});
addCardKind('wlscorch', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  r(1, 3, 7, 2, '#241e1c'); r(2, 3, 5, 1, '#443832'); r(8, 10, 6, 2, '#28201e');
  r(4, 9, 3, 2, '#9c4220'); r(11, 4, 3, 2, '#4a4e58');
});

type Bx = ReturnType<typeof frame>;

function clearShapeWalls(w: Ctx['w'], q: Rect, wc: number, dc: number, touchesS = false) {
  const X0 = M(q.x0), Z0 = M(q.z0);
  w.box(X0, 0, Z0, X0 + wc - 1, 74, Z0 + dc - 1, null);
  const trim = (wx: number, wz: number) => {
    if (w.has(wx, 30, wz) || w.has(wx, 24, wz) || w.has(wx, 42, wz)) return;
    for (let y = 31; y <= 74; y++) w.set(wx, y, wz, null);
  };
  for (let x = -2; x <= wc + 1; x++) {
    for (const dz of [-2, -1, dc, dc + 1]) trim(X0 + x, Z0 + dz);
  }
  for (let z = 0; z < dc; z++) {
    for (const dx of [-2, -1, wc, wc + 1]) trim(X0 + dx, Z0 + z);
  }
  // Clip any full-height shapeBuild N-S wall corner stub extending T=7 cells south past q.z1 on south-edge blocks (above SOUTH_WALL_H=34)
  if (touchesS) {
    w.box(X0, 35, Z0 + dc, X0 + wc - 1, 74, Z0 + dc + 9, null);
    for (const dx of [-2, -1, wc, wc + 1]) {
      for (let dz = dc; dz <= dc + 9; dz++) {
        for (let y = 38; y <= 74; y++) w.set(X0 + dx, y, Z0 + dz, null);
      }
    }
  }
}

/** Dark charcoal-slate Han warship pagoda roof (heavy flat-eave pitched ribs + ridge finials) */
function shipRoof(B: Bx, x0: number, x1: number, z0: number, z1: number, y0: number, tiers = 2, th = 4) {
  let ya = y0, a = x0, b = x1, c = z0, e = z1;
  for (let i = 0; i < tiers; i++) {
    if (i > 0) { a += 4; b -= 4; c += 5; e -= 5; }
    if (a + 3 >= b || c + 3 >= e) break;
    B(a, ya, c, b, ya + th - 1, e, 0x383a40);
    if (i === 0) {
      // Projecting rafters, two stepped bearing blocks and a brass edge on the dark fascia.
      for (let px = a + 6; px <= b - 6; px += 19) {
        B(px - 2, ya - 4, e - 6, px + 2, ya - 3, e - 2, WL.redD);
        B(px - 4, ya - 2, e - 7, px + 4, ya - 1, e - 1, WL.woodL);
        B(px - 1, ya - 2, e - 5, px + 1, ya, e, WL.woodD);
      }
      for (const end of [a, b - 3]) B(end, ya + 1, e, end + 3, ya + 2, e, WL.rope);
      B(a, ya, c, b, ya, c, 0x222428); B(a, ya, e, b, ya, e, 0x222428);
      B(a, ya, c, a, ya, e, 0x222428); B(b, ya, c, b, ya, e, 0x222428);
    }
    for (let x = a + 2; x <= b - 2; x += 5) B(x, ya + th - 1, c, x, ya + th - 1, e, 0x4e5058);
    ya += th;
  }
  const mz = Math.round((c + e) / 2);
  B(a + 2, ya, mz - 2, b - 2, ya + 2, mz + 2, 0x2c2e34);
  B(a + 2, ya + 3, mz - 1, b - 2, ya + 3, mz + 1, 0x565860);
  B(a, ya, mz - 2, a + 3, ya + 6, mz + 2, 0x2c2e34);
  B(b - 3, ya, mz - 2, b, ya + 6, mz + 2, 0x2c2e34);
  return ya;
}

/** Towering Han warship mast with full ribbed bamboo-batten matting sail (硬帆) + masthead pennant */
function battenedSailMast(B: Bx, x: number, z: number, baseY: number, tall = 84, o: { burnt?: boolean; width?: number } = {}) {
  const hw = o.width ?? 22;
  B(x - 5, baseY, z - 5, x + 5, baseY + 6, z + 5, WL.tar);
  B(x - 5, baseY + 3, z - 5, x + 5, baseY + 4, z + 5, WL.iron);
  B(x - 2, baseY + 7, z - 2, x + 2, baseY + tall, z + 2, o.burnt ? WL.char : WL.woodD);
  for (let y = baseY + 16; y < baseY + tall - 6; y += 14) B(x - 2, y, z - 2, x + 2, y + 1, z + 2, WL.iron);
  if (!o.burnt) {
    const sy0 = baseY + 26, sy1 = baseY + tall - 10;
    B(x - hw, sy1, z + 2, x + hw, sy1 + 2, z + 4, WL.woodD);
    B(x - hw, sy0, z + 2, x + hw, sy0 + 1, z + 4, WL.woodD);
    for (let y = sy0 + 2; y < sy1; y++) {
      const batten = (y - sy0) % 7 === 0;
      const trim = (y - sy0) % 14 < 7;
      B(x - hw + 1, y, z + 3, x + hw - 1, y, z + 3, batten ? WL.woodD : (trim ? WL.canvas : WL.canvasD));
    }
    const midS = Math.round((sy0 + sy1) / 2);
    B(x - hw + 2, midS - 3, z + 3, x + hw - 2, midS + 3, z + 4, WL.red);
  } else {
    B(x - 16, baseY + tall - 18, z + 1, x + 12, baseY + tall - 16, z + 3, WL.char);
  }
  B(x + 3, baseY + tall - 9, z, x + 18, baseY + tall - 2, z + 1, WL.red);
  B(x + 18, baseY + tall - 9, z, x + 23, baseY + tall - 6, z + 1, WL.redD);
  B(x + 18, baseY + tall - 4, z, x + 23, baseY + tall - 2, z + 1, WL.redD);
}

/** Mounted heavy ship deck ballista (床弩) + bolt */
function deckBallista(B: Bx, x: number, y: number, z: number) {
  B(x - 5, y, z - 5, x + 5, y + 3, z + 5, WL.ironD);
  B(x - 2, y + 4, z - 2, x + 2, y + 12, z + 2, WL.woodD);
  B(x - 3, y + 13, z - 14, x + 3, y + 15, z + 16, WL.wood);
  B(x - 19, y + 14, z + 8, x + 19, y + 16, z + 11, WL.woodD);
  B(x - 18, y + 16, z + 7, x + 18, y + 16, z + 7, 0xd8d0b8);
  B(x - 1, y + 16, z - 10, x + 1, y + 17, z + 21, WL.ironL);
  B(x - 2, y + 16, z + 19, x + 2, y + 18, z + 23, WL.ironL);
}

/** Towering warship striking-boom crane (拍竿) with heavy counter-weight stone */
function strikingBoom(B: Bx, x: number, y: number, z: number) {
  for (const s of [-6, 6]) B(x + s - 1, y, z - 3, x + s + 1, y + 30, z + 3, WL.woodD);
  B(x - 7, y + 28, z - 3, x + 7, y + 31, z + 3, WL.iron);
  B(x - 2, y + 31, z - 2, x + 2, y + 86, z + 2, WL.wood);
  for (let yy = y + 42; yy < y + 78; yy += 10) B(x - 3, yy, z - 3, x + 3, yy, z + 3, WL.ironD);
  B(x - 6, y + 78, z - 6, x + 6, y + 90, z + 6, 0x6e6a64);
  B(x - 6, y + 90, z - 6, x + 6, y + 90, z + 6, 0x8c8880);
  B(x - 7, y + 83, z - 7, x + 7, y + 85, z + 7, WL.ironD);
}

/** Giant Iron Chain Capstan Winch (铁索大绞盘) with wooden capstan bars & heavy coiled iron chain */
function ironCapstan(B: Bx, x: number, y: number, z: number, low = false) {
  const h = low ? 5 : 14;
  B(x - 9, y, z - 9, x + 9, y + 1, z + 9, WL.tar);
  B(x - 8, y + 1, z - 8, x + 8, y + 1, z + 8, WL.ironD);
  B(x - 5, y + 2, z - 5, x + 5, y + h, z + 5, WL.iron);
  for (let yy = y + 3; yy <= y + h - 1; yy += 3) B(x - 6, yy, z - 6, x + 6, yy + 1, z + 6, WL.ironD);
  B(x - 13, y + h + 1, z - 1, x + 13, y + h + 2, z + 1, WL.woodL);
  B(x - 1, y + h + 1, z - 13, x + 1, y + h + 2, z + 13, WL.woodL);
  B(x - 4, y + h + 1, z - 4, x + 4, y + h + 2, z + 4, WL.red);
}

/** Giant Crimson-and-Gold War Drum on a Timber Pavilion Stand (点将战鼓) */
function warDrum(B: Bx, x: number, y: number, z: number) {
  for (const s of [-9, 7]) B(x + s, y, z - 4, x + s + 2, y + 16, z + 4, WL.woodD);
  B(x - 10, y + 2, z - 4, x + 10, y + 4, z + 4, WL.wood);
  B(x - 8, y + 8, z - 7, x + 8, y + 24, z + 7, WL.red);
  B(x - 9, y + 10, z - 6, x + 9, y + 22, z + 6, WL.redD);
  B(x - 6, y + 11, z + 7, x + 6, y + 21, z + 8, WL.canvas);
  B(x - 6, y + 11, z - 8, x + 6, y + 21, z - 7, WL.canvas);
  B(x - 3, y + 14, z + 8, x + 3, y + 18, z + 8, 0xc89a42);
}

/** Row of overlapping iron-bossed wooden warship shields (船舷盾排) along X or Z gunwale */
function shieldRowX(B: Bx, x0: number, x1: number, y: number, z: number, h = 10) {
  for (let x = x0; x + 7 <= x1; x += 9) {
    B(x, y, z, x + 6, y + h, z + 1, WL.redD);
    B(x + 1, y + 1, z + 1, x + 5, y + h - 1, z + 1, WL.red);
    B(x + 2, y + Math.floor(h * 0.4), z + 1, x + 4, y + Math.floor(h * 0.6), z + 2, WL.ironL);
  }
}
function shieldRowZ(B: Bx, z0: number, z1: number, y: number, x: number, dir: -1 | 1, h = 10) {
  for (let z = z0; z + 7 <= z1; z += 9) {
    B(x, y, z, x + 1, y + h, z + 6, WL.redD);
    B(x + (dir > 0 ? 1 : 0), y + 1, z + 1, x + (dir > 0 ? 1 : 0), y + h - 1, z + 5, WL.red);
    B(x + (dir > 0 ? 2 : -1), y + Math.floor(h * 0.4), z + 2, x + (dir > 0 ? 2 : -1), y + Math.floor(h * 0.6), z + 4, WL.ironL);
  }
}

/** Cao Wei camp palisade & timber watchtower helper for dry-land wl_camp blocks */
/** A working river pier. All uprights stand on the raised quay inside its solid footprint. */
function mooringHouse(B: Bx, width: number, depth: number) {
  const x = width - 36, z = Math.floor(depth * .5);
  B(0, 0, 0, width - 1, 4, depth - 1, WL.tar);
  B(0, 5, 0, width - 1, 5, depth - 1, WL.old);
  // Dark cutwater below a lashed timber sill.
  for (const p of [6, depth - 7]) {
    B(width - 7, 0, p - 3, width - 2, 14, p + 3, WL.woodD);
    B(width - 8, 10, p - 4, width - 1, 11, p + 4, WL.ropeD);
    B(width - 7, 14, p - 3, width - 2, 14, p + 3, WL.woodL);
  }
  for (const s of [-1, 1]) {
    const px = x + s * 23;
    B(px - 4, 6, z - 5, px + 4, 11, z + 5, WL.ironD);
    B(px - 2, 12, z - 3, px + 2, 57, z + 3, WL.wood);
    for (const y of [13, 37, 49]) B(px - 3, y, z - 4, px + 3, y + 2, z + 4, WL.redD);
    B(px - 3, 50, z - 4, px + 3, 50, z + 4, WL.rope);
    for (let j = 0; j < 5; j++) {
      const u = px - s * (2 + j * 3);
      B(u - 2, 34 + j * 3, z - 2, u + 2, 37 + j * 3, z + 2, WL.woodL);
    }
    B(px - 5, 47, z - 6, px + 5, 49, z + 6, WL.woodD);
  }
  B(x - 32, 50, z - 5, x + 32, 53, z + 5, WL.red);
  B(x - 34, 54, z - 7, x + 34, 55, z + 7, WL.tar);
  B(x - 32, 56, z - 4, x + 32, 57, z + 4, WL.woodD);
  for (const dx of [-8, 8]) {
    B(x + dx - 1, 48, z + 5, x + dx + 1, 56, z + 7, WL.ironD);
    B(x + dx, 27, z + 5, x + dx, 49, z + 5, WL.rope);
  }
  // A suspended cargo sling, its orange ties echoed on the gangway.
  B(x - 11, 19, z - 3, x + 11, 30, z + 8, WL.woodL);
  for (const dx of [-8, 8]) B(x + dx - 1, 18, z - 4, x + dx + 1, 31, z + 9, WL.red);
  B(x - 12, 17, z - 5, x + 12, 18, z + 10, WL.woodD);
  B(x - 12, 27, z + 9, x + 12, 27, z + 9, WL.rope);
  const ax = x - 39;
  B(ax - 2, 6, z - 2, ax + 2, 74, z + 2, WL.tar);
  B(ax - 23, 69, z, ax, 70, z, WL.woodL);
  for (let u = 0; u < 4; u++) {
    const y = u % 2 ? 42 : 38;
    B(ax - 21 + u * 4, y, z, ax - 18 + u * 4, 68, z + 1, WL.redL);
    B(ax - 21 + u * 4, y + 4, z + 1, ax - 18 + u * 4, y + 5, z + 1, WL.canvas);
  }
  chainCoil(B, x + 8, z + 23, 6, 6);
  for (const u of [x - 27, x + 27]) {
    B(u, 38, z + 7, u, 54, z + 7, WL.tar);
    B(u - 2, 36, z + 5, u + 2, 42, z + 9, WL.redD);
    B(u - 2, 37, z + 5, u + 2, 41, z + 9, WL.lamp, 1);
  }
}

/** Narrow siege tower with open trusses, firelit shutters and a signal platform. */
function towerBracing(B: Bx, tx: number, tz: number, lit: boolean) {
  for (const y of [1, 22]) for (const s of [-1, 1]) {
    for (let j = 0; j < 6; j++) {
      const a = tx + s * (11 - 2 * j);
      B(a - 1, y + j * 3, tz + 12, a + 1, y + 3 + j * 3, tz + 14, WL.woodL);
    }
    const x = tx + 13 * s;
    B(x - 2, y + 14, tz + 10, x + 2, y + 16, tz + 16, WL.wood);
  }
  for (let i = -6; i <= 6; i += 4) B(tx + i, 51, tz + 14, tx + i, 60, tz + 14, WL.tar);
  B(tx - 11, 61, tz + 13, tx + 11, 63, tz + 14, WL.redD);
  for (const s of [-1, 1]) {
    const a = tx + 14 * s;
    B(a - 4, 64, tz + 10, a + 4, 65, tz + 16, WL.red);
    B(a - 6, 66, tz + 8, a + 6, 68, tz + 19, WL.woodL);
    B(a - 2, 53, tz + 16, a + 2, 65, tz + 16, WL.redD);
    B(a - 2, 53, tz + 14, a + 2, 59, tz + 18, lit ? WL.lamp : WL.red, lit ? 1 : 0);
  }
}

function campTower(B: Bx, tx: number, tz: number, baseY: number, lit: boolean) {
  const U = up(B, baseY);
  for (const a of [-14, 12]) for (const b of [-14, 12]) U(tx + a, 0, tz + b, tx + a + 2, 68, tz + b + 2, WL.tar);
  for (const yy of [19, 42]) {
    U(tx - 16, yy, tz - 16, tx + 16, yy + 2, tz + 16, WL.woodD);
    for (const s of [-16, 16]) { U(tx - 16, yy + 3, tz + s, tx + 16, yy + 7, tz + s, WL.red); U(tx + s, yy + 3, tz - 16, tx + s, yy + 7, tz + 16, WL.red); }
  }
  U(tx - 12, 45, tz - 12, tx + 12, 66, tz + 12, WL.wood);
  U(tx - 7, 51, tz + 12, tx + 7, 60, tz + 13, lit ? 0xe6a64c : 0x1a1414, lit ? 1 : 0);
  towerBracing(U, tx, tz, lit);
  shipRoof(U, tx - 21, tx + 21, tz - 21, tz + 21, 69, 2, 4);
}

/** Exclusive Wulin `#` infill: 5 rooms, 5 completely distinct naval & military architectural identities! */
export function wulinInfill(kind: 'dock' | 'camp' | 'tower'): NonNullable<Locale['infill']> {
  return (c, { rect: q, shape, p, back, front }) => {
    const w = c.w, B = frame(w, q.x0, q.z0);
    const wc = M(q.x1) - M(q.x0), dc = M(q.z1) - M(q.z0);
    const W = q.x1 - q.x0, D = q.z1 - q.z0;
    const lit = p.lamp > 0.3;
    const box = shape?.box;
    const roomId = shape?.fixed?.id;
    const touchesW = !!box && q.x0 <= box.x0 + 0.15, touchesE = !!box && q.x1 >= box.x1 - 0.15;
    const touchesN = !!box && q.z0 <= box.z0 + 0.15, touchesS = !!box && q.z1 >= box.z1 - 0.15;
    // South camera-foreground guard: ANY block touching south OR within 4.2m of PLAY.z1 MUST stay low (y <= 16 ≈ 1.12m)!
    const nearS = !front || (!!box && q.z1 >= box.z1 - 4.2);

    clearShapeWalls(w, q, wc, dc, touchesS);
    if (kind === 'camp') B(0, -1, 0, wc - 1, -1, dc - 1, 0x4e4a3e);
    else deck(B, 0, wc - 1, 0, dc - 1, -1, { along: 'x' });

    // 1) Narrow 1-cell strip: low camera-safe parapet near south; shielded bulwark / war-drum / lashed stockade elsewhere
    if (D < 2.6 || W < 2.6) {
      const alongX = W >= D;
      const capH = nearS ? 13 : 16;
      if (alongX) {
        const z0 = Math.max(2, Math.floor(dc / 2) - 4), z1 = Math.min(dc - 3, z0 + 8);
        if (kind === 'camp') {
          const maxP = nearS ? 12 : 26;
          for (let x = 0; x < wc; x += 4) {
            const h = maxP + (nearS ? 0 : ((x / 4) % 2 ? 4 : 0));
            B(x, 0, z0, Math.min(wc - 1, x + 2), h, z1, (x / 4) % 3 ? WL.wood : WL.woodD);
            B(x, h + 1, z0 + 1, Math.min(wc - 1, x + 2), h + 2, z1 - 1, WL.woodL);
          }
          B(0, 6, z0 - 1, wc - 1, 7, z1 + 1, WL.rope);
          if (!nearS) B(0, 18, z0 - 1, wc - 1, 19, z1 + 1, WL.rope);
        } else {
          B(0, 0, z0, wc - 1, nearS ? 9 : 14, z1, WL.tar);
          B(0, nearS ? 10 : 14, z0 - 1, wc - 1, nearS ? 11 : 16, z1 + 1, WL.woodL);
          shieldRowX(B, 2, wc - 3, nearS ? 8 : 12, z1, nearS ? 6 : 10);
          if (!nearS && roomId === 'wl_jetty' && wc >= 40) {
            warDrum(B, Math.floor(wc / 2), 17, Math.floor((z0 + z1) / 2));
          } else {
            for (let x = 6; x + 12 < wc - 4; x += 22) {
              B(x, 0, z1 + 2, x + 10, nearS ? 7 : 9, Math.min(dc - 2, z1 + 9), WL.wood);
              B(x, 4, z1 + 2, x + 10, 4, Math.min(dc - 2, z1 + 9), WL.ironD);
            }
          }
        }
      } else {
        const x0 = Math.max(2, Math.floor(wc / 2) - 4), x1 = Math.min(wc - 3, x0 + 8);
        B(x0, 0, 0, x1, capH, dc - 1, WL.tar);
        B(x0, capH - 3, 0, x1, capH, dc - 1, WL.red);
        B(x0 - 1, capH + 1, 0, x1 + 1, capH + 2, dc - 1, WL.woodL);
        if (!nearS && kind !== 'camp') {
          const isWest = (q.x0 + q.x1) * 0.5 < 0;
          shieldRowZ(B, 4, dc - 5, 10, isWest ? x1 : x0 - 1, isWest ? 1 : -1, 8);
        }
      }
      return;
    }

    // 2) Wide architectural block: bleed off-camera on touched perimeter edges (never bleed south into water when !touchesS)
    const extW = touchesW ? 64 : 0, extE = touchesE ? 64 : 0, extN = touchesN ? 52 : 0, extS = touchesS && !back ? 24 : 0;
    const x0 = -extW, x1 = wc - 1 + extE, z0 = -extN, z1 = dc - 1 + extS;
    if (kind === 'camp') B(x0 - 2, -1, z0 - 2, x1 + 2, -1, z1 + 2, 0x4e4a3e);
    else deck(B, x0 - 2, x1 + 2, z0 - 2, z1 + 2, -1, { along: 'x' });

    const isNW = touchesN && touchesW, isNE = touchesN && touchesE;
    if (roomId === 'wl_fireship' && touchesW && !touchesN && !nearS && wc >= 96 && dc >= 70) {
      mooringHouse(B, wc, dc);
      c.light(wp(q.x0, q.z0, 0, wc - 12, 35, Math.floor(dc / 2) + 14), 0xffac59, 2.55, 6);
      return;
    }
    if (roomId === 'wl_drumcamp' && touchesW && !touchesN && !nearS && wc >= 96 && dc >= 70) {
      B(x0, 0, 0, wc - 1, 5, dc - 1, WL.woodD);
      B(x0, 6, 0, wc - 1, 6, dc - 1, WL.plank);
      campTower(B, wc - 26, 28, 7, true);
      warDrum(B, wc - 25, 7, dc - 14);
      flagpole(up(B, 7), wc - 58, dc - 21, 68, { len: 29, wd: 15 });
      c.light(wp(q.x0, q.z0, 0, wc - 16, 41, 52), 0xffb55e, 2.4, 7);
      return;
    }

    // ===================== ROOM-SPECIFIC BESPOKE STRUCTURES =====================

    // A) wl_camp (乌林大营 / 江岸屯兵坞 / 赤壁鼓台): 100% authentic Cao Wei dry-land military camp (ZERO beached warships!)
    if (kind === 'camp') {
      if (nearS) {
        // South camera-foreground camp supply depot & low lashed timber palisade (strictly y <= 15 ≈ 1.05m!)
        B(x0, 0, z0, x1, 3, z1, WL.woodD);
        B(x0, 3, z0, x1, 3, z1, WL.plank);
        // low perimeter palisade stakes along the north face of the south block
        for (let sx = 2; sx <= wc - 4; sx += 4) {
          B(sx, 4, 2, sx + 2, 12, 4, (sx / 4) % 2 ? WL.wood : WL.woodD);
          B(sx, 13, 3, sx + 2, 14, 3, WL.woodL);
        }
        B(0, 8, 1, wc - 1, 9, 5, WL.rope);
        // stacked supply crates & hay bales resting cleanly on y = 4
        for (let sx = 6; sx + 12 < wc - 4; sx += 18) {
          B(sx, 4, 8, sx + 10, 11, Math.min(dc - 6, 18), WL.wood);
          B(sx, 8, 8, sx + 10, 8, Math.min(dc - 6, 18), WL.ironD);
          B(sx, 11, 8, sx + 10, 11, Math.min(dc - 6, 18), WL.woodL);
        }
        if (wc >= 28) {
          B(Math.floor(wc * 0.5) - 6, 4, Math.min(dc - 10, 20), Math.floor(wc * 0.5) + 6, 10, Math.min(dc - 4, 28), 0xa89254);
        }
        return;
      }
      B(x0, 0, z0, x1, 4, z1, WL.woodD);
      B(x0, 4, z0, x1, 4, z1, WL.plank);
      if (isNW) {
        // Grand General's Command Pavilion (中军帅台大帐) — tent, war drum, Cao standards & brazier lifted cleanly onto y = 10 dais!
        const cx = Math.min(wc - 26, Math.max(18, Math.floor(wc * 0.45))), cz = Math.min(dc - 18, Math.max(10, Math.floor(dc * 0.42)));
        B(x0 + 4, 5, z0 + 4, wc - 6, 9, dc - 6, WL.wood);
        B(x0 + 4, 9, z0 + 4, wc - 6, 9, dc - 6, WL.plank);
        const U = up(B, 10);
        const T = up(frame(w, q.x0 + cx * 0.07, q.z0 + cz * 0.07), 10);
        tent(T, 32, 20, 36, { officer: true, lit });
        for (const px of [cx - 28, cx + 26]) U(px, 0, dc - 10, px + 2, 28, dc - 8, WL.red);
        U(cx - 30, 28, cz + 14, cx + 30, 30, dc - 6, WL.red);
        U(cx - 30, 30, cz + 16, cx + 30, 30, dc - 8, WL.redD);
        warDrum(B, wc - 16, 10, dc - 14);
        flagpole(U, wc - 6, dc - 8, 72, { len: 26, wd: 14 });
        flagpole(U, 8, dc - 8, 64, { len: 22, wd: 12 });
        const fb = fireBasket(U, cx + 18, dc - 8, 8, lit);
        if (lit) c.light(wp(q.x0, q.z0, 0, fb[0], fb[1] + 10, fb[2]), 0xff8232, 2.2, 7.5);
        return;
      }
      if (isNE) {
        // Cao Wei Camp Arsenal Watchtower & Cavalry Picket Yard (军械望楼与拴马厩 — zero dry-land warships!)
        const U = up(B, 5);
        // rear lashed timber palisade wall framing the camp compound
        for (let px = 4; px <= x1 - 4; px += 4) {
          const h = 24 + ((px / 4) % 2 ? 4 : 0);
          U(px, 0, 4, px + 2, h, 7, (px / 4) % 3 ? WL.wood : WL.woodD);
          U(px, h + 1, 5, px + 2, h + 2, 6, WL.woodL);
        }
        U(4, 10, 3, x1 - 4, 11, 8, WL.rope);
        // imposing 2-storey camp guard watchtower on the east shoulder
        const tx = Math.min(wc - 18, Math.max(22, Math.floor(wc * 0.62))), tz = Math.min(dc - 18, Math.max(16, Math.floor(dc * 0.42)));
        campTower(B, tx, tz, 5, lit);
        // cavalry picket hitching rail + wooden feed trough + stacked supply crates on west yard
        for (let px = 8; px <= Math.max(18, tx - 24); px += 10) U(px, 0, dc - 14, px + 1, 12, dc - 13, WL.woodD);
        if (tx - 24 >= 14) {
          U(8, 9, dc - 14, tx - 24, 10, dc - 13, WL.wood);
          U(10, 0, dc - 10, tx - 26, 4, dc - 6, WL.woodD);
          U(11, 4, dc - 9, tx - 27, 5, dc - 7, 0xa89254);
        }
        for (let cx = 8; cx + 10 < Math.min(wc - 12, tx - 16); cx += 14) {
          U(cx, 0, 12, cx + 9, 9, 21, WL.wood);
          U(cx, 5, 12, cx + 9, 5, 21, WL.ironD);
        }
        flagpole(U, 8, dc - 8, 66, { len: 24, wd: 12 });
        const fb = fireBasket(U, Math.max(14, tx - 18), dc - 8, 8, lit);
        if (lit) c.light(wp(q.x0, q.z0, 0, fb[0], fb[1] + 5, fb[2]), 0xff8232, 1.9, 6.5);
        return;
      }
      // Mid-flank (W or E): 3-Storey Timber Camp Watchtower (三层营寨望楼) or War-Tent Quarters
      const tx = Math.min(wc - 18, Math.max(16, Math.floor(wc * 0.5))), tz = Math.floor(dc * 0.5);
      if (touchesW) {
        campTower(B, tx, tz, 5, lit);
        flagpole(up(B, 5), wc - 8, dc - 6, 72, { len: 24, wd: 12 });
      } else {
        const T = up(frame(w, q.x0 + tx * 0.07, q.z0 + tz * 0.07), 5);
        tent(T, Math.min(20, Math.floor(wc * 0.36)), Math.min(14, Math.floor(dc * 0.34)), 24, { officer: true, lit });
        for (let sx = 6; sx + 10 < wc - 6; sx += 16) {
          B(sx, 5, dc - 12, sx + 9, 12, dc - 4, WL.wood);
          B(sx, 9, dc - 12, sx + 9, 9, dc - 4, WL.ironD);
        }
      }
      return;
    }

    // B) South foreground on ALL dock/tower rooms (nearS): strictly camera-safe (y <= 16 ≈ 1.12m!)
    if (nearS) {
      B(x0, 0, z0, x1, 8, z1, WL.tar);
      B(x0, 8, z0, x1, 9, z1, WL.plank);
      shieldRowX(B, 2, wc - 3, 9, 2, 6);
      if (roomId === 'wl_flagship') {
        // Low bow iron capstan & low deck brazier (top y = 16 = 1.12m, zero camera occlusion!)
        ironCapstan(B, Math.floor(wc * 0.5), 10, Math.floor(dc * 0.48), true);
        fireBasket(up(B, 10), touchesW ? wc - 9 : 9, 8, 4, lit);
      } else {
        // Moored cargo barge bow with low crates & anchor chain coils (top y = 15)
        for (let sx = 6; sx + 12 < wc - 4; sx += 18) {
          B(sx, 10, 6, sx + 10, 15, Math.min(dc - 6, 16), WL.wood);
          B(sx, 13, 6, sx + 10, 13, Math.min(dc - 6, 16), WL.ironD);
        }
        chainCoil(B, Math.floor(wc * 0.5), Math.floor(dc * 0.55), 10, 6);
      }
      return;
    }

    // C) wl_flagship (楼船甲板 Boss): Port (NW stern + mid-W) vs Starboard (NE stern + mid-E), zero overlaps & deck-lifted props!
    if (roomId === 'wl_flagship') {
      const isWest = (q.x0 + q.x1) * 0.5 < 0;
      const deckY = 17;
      const U = up(B, deckY + 1);
      B(x0, 0, z0, x1, 16, z1, WL.tar);
      B(x0, 14, z0, x1, 16, z1, WL.red);
      B(x0, deckY, z0, x1, deckY, z1, WL.oil);
      shieldRowX(B, Math.max(0, x0 + 2), Math.min(wc - 3, x1 - 2), 16, dc - 2);
      if (isWest && touchesN) {
        // NW Stern Quarterdeck: Full-scale Command Cabin (32 voxels = 2.24m clear walls!) + Towering Battened-Sail Main Mast!
        const cabX1 = Math.max(24, wc - 44);
        B(x0 + 4, deckY + 1, z0 + 4, cabX1, deckY + 32, dc - 14, WL.woodD);
        B(x0 + 4, deckY + 1, dc - 14, cabX1, deckY + 8, dc - 14, WL.red);
        for (let wx = 12; wx <= cabX1 - 12; wx += 22) B(wx - 5, deckY + 11, dc - 14, wx + 5, deckY + 24, dc - 13, lit ? 0xe0a24c : 0x1a1414, lit ? 1 : 0);
        shipRoof(B, x0, cabX1 + 3, z0, dc - 10, deckY + 33, 2, 4);
        // Clear starboard mast deck: sail width = 16 spans [wc-36..wc-4], cleanly clear of cabin roof ending at wc-41!
        battenedSailMast(B, wc - 20, Math.max(12, Math.floor(dc * 0.46)), deckY + 1, 86, { width: 16 });
        flagpole(U, wc - 6, dc - 8, 62, { len: 24, wd: 12 });
        const fb = fireBasket(U, 14, dc - 8, 8, lit);
        if (lit) c.light(wp(q.x0, q.z0, 0, fb[0], fb[1] + deckY + 1, fb[2]), 0xff8232, 2.0, 7);
      } else if (isWest) {
        // Mid-West Flank Deck (rows 2-4): Towering Striking Boom Crane (拍竿) + Iron Capstan + East-facing Shield Parapet!
        shieldRowZ(B, 4, dc - 6, 16, wc - 2, 1);
        strikingBoom(B, Math.min(wc - 14, Math.floor(wc * 0.62)), deckY + 1, Math.floor(dc * 0.34));
        ironCapstan(B, Math.floor(wc * 0.48), deckY + 1, Math.floor(dc * 0.72));
        chainCoil(B, 14, Math.floor(dc * 0.5), deckY + 1, 7);
      } else if (touchesN) {
        // NE Stern Siege Battery Deck: Well-spaced Twin Mounted Ballistae (zero bow overlap!) + Centered War Drum!
        B(6, deckY + 1, z0 + 6, x1 - 4, deckY + 7, dc - 10, WL.wood);
        const batY = deckY + 8;
        const bz = Math.max(14, Math.min(dc - 28, Math.floor(dc * 0.44)));
        if (wc >= 120) {
          deckBallista(B, 34, batY, bz);
          deckBallista(B, wc - 34, batY, bz);
          if (wc >= 146) warDrum(B, Math.floor(wc * 0.5), batY, Math.min(dc - 12, bz + 12));
        } else {
          deckBallista(B, Math.floor(wc * 0.5), batY, bz);
        }
        flagpole(U, 8, dc - 8, 64, { len: 24, wd: 12 });
        const fb = fireBasket(U, wc - 10, dc - 8, 8, lit);
        if (lit) c.light(wp(q.x0, q.z0, 0, fb[0], fb[1] + deckY + 1, fb[2]), 0xff8232, 2.0, 7);
      } else {
        // Mid-East Flank Deck (rows 2-4): War-Drum Command Stand + Single Aimed Heavy Ballista separated in Z + West-facing Shield Parapet!
        shieldRowZ(B, 4, dc - 6, 16, 1, -1);
        deckBallista(B, Math.floor(wc * 0.52), deckY + 1, Math.max(16, Math.floor(dc * 0.28)));
        warDrum(B, Math.floor(wc * 0.52), deckY + 1, Math.min(dc - 14, Math.floor(dc * 0.76)));
        chainCoil(B, wc - 14, Math.floor(dc * 0.55), deckY + 1, 7);
      }
      return;
    }

    // D) wl_jetty / wl_ring / wl_sluice: NW = 3-Storey Harbor Water-Gate Watchtower; NE = Covered Open-Front Naval Armory & Forge Shed!
    if (roomId === 'wl_jetty' || roomId === 'wl_ring' || roomId === 'wl_sluice') {
      if (isNW) {
        B(x0, 0, z0, x1, 8, z1, WL.tar);
        B(x0, 8, z0, x1, 9, z1, WL.plank);
        const tx = Math.min(wc - 20, Math.max(18, Math.floor(wc * 0.52))), tz = Math.min(dc - 18, Math.max(10, Math.floor(dc * 0.45)));
        for (const a of [-18, 0, 16]) for (const b of [-16, 14]) B(tx + a, 10, tz + b, tx + a + 2, 74, tz + b + 2, WL.tar);
        B(tx - 16, 10, tz - 14, tx + 16, 34, tz + 14, WL.woodD);
        B(tx - 10, 18, tz + 14, tx + 10, 27, tz + 15, lit ? 0xd89a50 : 0x1a1414, lit ? 1 : 0);
        shipRoof(B, tx - 23, tx + 23, tz - 21, tz + 21, 35, 2, 3);
        B(tx - 18, 43, tz - 16, tx + 18, 45, tz + 16, WL.plank);
        shieldRowX(B, tx - 16, tx + 16, 46, tz + 15);
        B(tx - 12, 54, tz - 11, tx + 12, 72, tz + 11, WL.wood);
        B(tx - 6, 60, tz + 11, tx + 6, 67, tz + 12, lit ? 0xf0b85c : 0x1a1414, lit ? 1 : 0);
        shipRoof(B, tx - 19, tx + 19, tz - 18, tz + 18, 73, 2, 4);
        ironCapstan(B, 14, 10, dc - 12);
        flagpole(up(B, 10), wc - 6, dc - 8, 76, { len: 26, wd: 14 });
        return;
      }
      if (isNE) {
        B(x0, 0, z0, x1, 6, z1, WL.tar);
        B(x0, 6, z0, x1, 6, z1, WL.plank);
        const H = 34;
        B(x0, 7, z0, x1, H, z0 + 12, WL.woodD);
        for (let px = 4; px <= wc - 4; px += 22) B(px, 7, dc - 4, px + 2, H, dc - 2, WL.red);
        shipRoof(B, x0 - 3, x1 + 3, z0 - 3, dc + 3, H + 1, 2, 4);
        const fx = Math.floor(wc * 0.45);
        B(fx - 8, 7, 14, fx + 8, 16, 24, 0x524e4a);
        B(fx - 5, 11, 23, fx + 5, 15, 25, WL.ember, 1);
        B(fx - 3, 13, 24, fx + 3, 15, 25, WL.fireL, 1);
        if (lit) c.light(wp(q.x0, q.z0, 0, fx, 18, 28), 0xff7a2a, 2.2, 7);
        shieldRowX(B, 6, wc - 8, 7, dc - 8);
        return;
      }
    }

    // E) wl_chains (连环战船): NE = Burning Rammed Fire-Ship Wreck!
    if (roomId === 'wl_chains' && isNE) {
      B(x0, 0, z0, x1, 8, z1, WL.tar);
      B(x0, 6, z0, x1, 8, z1, WL.char);
      const split = Math.floor(wc * 0.48);
      B(split, 9, z0 + 4, x1, 42, dc - 10, WL.char);
      B(split, 9, dc - 10, x1, 18, dc - 10, WL.redD);
      shipRoof(B, split - 2, x1 + 3, z0, dc - 6, 43, 2, 4);
      battenedSailMast(B, Math.max(12, split - 14), Math.floor(dc * 0.48), 9, 58, { burnt: true });
      B(8, 9, 10, split - 4, 11, dc - 10, WL.char);
      B(12, 12, 14, split - 8, 13, dc - 14, WL.ember, 1);
      B(16, 14, 18, split - 12, 17, dc - 18, WL.fire, 1);
      B(18, 18, 20, split - 14, 19, dc - 20, WL.fireL, 1);
      if (lit) c.light(wp(q.x0, q.z0, 0, Math.floor(split * 0.5), 22, Math.floor(dc * 0.5)), 0xff6e20, 2.6, 9);
      smoke(c, [q.x0 + split * 0.04, 2.8, q.z0 + dc * 0.035], { rate: 2.4, col: 0x3a3230 });
      return;
    }

    // F) Default / NW Grand 3-Storey Lou-chuan Command Stern (wl_chains NW, yard_4 NW, generic):
    // Clear open starboard deck bay so the towering battened-sail mast stands cleanly beside the cabins with ZERO cabin collision!
    const isGrand = isNW && wc >= 46 && dc >= 34;
    const mastGap = isGrand ? (wc >= 84 ? 40 : 28) : 0;
    const cabX1 = isGrand ? wc - mastGap : x1;
    const H1 = isGrand ? 44 : 38;
    const porchD = dc >= 42 ? 14 : 0;
    const mainZ1 = z1 - porchD;

    B(x0, 0, z0, x1, 6, z1, WL.tar);
    B(x0, 4, z0, x1, 6, z1, WL.ironD);
    B(x0, 7, z0, cabX1, H1, mainZ1, WL.woodD);
    B(x0, 7, mainZ1, cabX1, 14, mainZ1, WL.red);
    for (let x = x0; x <= cabX1; x += 24) {
      const px = Math.min(x, cabX1 - 2);
      B(px, 6, mainZ1 - 1, px + 2, H1, mainZ1 + 1, WL.red);
    }
    for (let wx = 12; wx <= Math.min(wc, cabX1) - 14; wx += 22) {
      B(wx - 5, 16, mainZ1, wx + 5, H1 - 6, mainZ1, lit ? 0xd89a50 : 0x1a1414, lit ? 1 : 0);
      for (let u = wx - 4; u <= wx + 4; u += 2) B(u, 16, mainZ1 + 1, u, H1 - 6, mainZ1 + 1, WL.woodD);
    }
    const r1Top = shipRoof(B, x0 - 4, cabX1 + 3, z0 - 4, mainZ1 + 5, H1 + 1, 2, 4);

    if (isGrand) {
      const c2x0 = Math.max(x0 + 10, -24), c2x1 = cabX1 - 8, c2z0 = Math.max(z0 + 8, -16), c2z1 = mainZ1 - 4;
      const y2 = r1Top - 2, H2 = 24;
      if (c2x1 - c2x0 >= 24) {
        B(c2x0, y2, c2z0, c2x1, y2 + H2, c2z1, WL.wood);
        for (let x = c2x0; x <= c2x1; x += 22) B(x, y2, c2z1 - 1, Math.min(c2x1, x + 2), y2 + H2, c2z1 + 1, WL.red);
        for (let wx = Math.max(c2x0 + 10, 10); wx <= c2x1 - 10; wx += 20) {
          B(wx - 5, y2 + 6, c2z1, wx + 5, y2 + H2 - 5, c2z1, lit ? 0xe6a856 : 0x1a1414, lit ? 1 : 0);
          for (let u = wx - 4; u <= wx + 4; u += 2) B(u, y2 + 6, c2z1 + 1, u, y2 + H2 - 5, c2z1 + 1, WL.woodD);
        }
        B(c2x0 - 4, y2 + 1, c2z1 + 2, c2x1 + 4, y2 + 5, c2z1 + 4, WL.red);
        const r2Top = shipRoof(B, c2x0 - 5, c2x1 + 5, c2z0 - 5, c2z1 + 6, y2 + H2 + 1, 2, 4);

        const mx = Math.min(c2x1 - 16, Math.max(12, Math.floor(cabX1 * 0.42))), mz = Math.max(c2z0 + 10, Math.floor((c2z0 + c2z1) / 2));
        B(mx - 14, r2Top - 2, mz - 10, mx + 14, r2Top + 14, mz + 10, WL.woodD);
        B(mx - 7, r2Top + 2, mz + 10, mx + 7, r2Top + 10, mz + 11, lit ? 0xf0b85c : 0x1a1414, lit ? 1 : 0);
        shipRoof(B, mx - 19, mx + 19, mz - 14, mz + 14, r2Top + 15, 2, 3);
      }
      // Full ribbed bamboo-batten sail mast grounded cleanly on the open starboard deck bay (y = 7), 100% clear of every cabin wall & roof!
      const mastX = wc - Math.floor(mastGap * 0.48);
      const sailHW = Math.min(15, Math.floor(mastGap * 0.36));
      battenedSailMast(B, mastX, Math.max(10, Math.floor(mainZ1 * 0.52)), 7, 94, { width: sailHW });
      flagpole(up(B, 7), wc - 4, mainZ1 + 2, 74, { len: 26, wd: 14 });
    } else {
      const mx = Math.floor(wc * 0.5), mz = Math.max(8, Math.floor(mainZ1 * 0.5));
      B(mx - 12, r1Top - 2, mz - 9, mx + 12, r1Top + 13, mz + 9, WL.wood);
      B(mx - 6, r1Top + 2, mz + 9, mx + 6, r1Top + 9, mz + 10, lit ? 0xf0b85c : 0x1a1414, lit ? 1 : 0);
      shipRoof(B, mx - 17, mx + 17, mz - 13, mz + 13, r1Top + 14, 2, 3);
      flagpole(up(B, 7), Math.max(6, wc - 8), mainZ1, H1 + 30, { len: 22, wd: 12 });
    }

    if (porchD > 0) {
      for (let x = 2; x <= wc - 4; x += 24) B(x, 6, z1 - 2, x + 2, 24, z1, WL.tar);
      B(0, 24, z1 - 2, wc - 1, 25, z1, WL.woodD);
      B(-1, 26, mainZ1 + 1, wc, 27, z1 + 2, 0x383a40);
      B(-1, 27, mainZ1 + 1, wc, 27, z1 + 2, 0x4e5058);
      for (let x = 6; x + 12 < wc - 22; x += 22) {
        B(x, 6, mainZ1 + 3, x + 9, 14, z1 - 4, WL.wood);
        B(x, 14, mainZ1 + 3, x + 9, 14, z1 - 4, WL.woodL);
        B(x, 10, mainZ1 + 3, x + 9, 10, z1 - 4, WL.ironD);
      }
      if (roomId === 'wl_chains' && wc >= 60) ironCapstan(B, wc - 16, 7, z1 - 7);
      else chainCoil(B, wc - 10, z1 - 6, 7, 5);
    }
    const ln = lantern(up(B, 7), 8, z1 - 1, 19, lit);
    if (lit && (isNW || isNE)) c.light(wp(q.x0, q.z0, 0, ln[0], ln[1] + 7, ln[2]), 0xff9a48, 1.8, 5.5);
  };
}

/** Epic Yangtze River Chibi Fire-Armada & Red Cliff distant horizon backdrop (+ authentic dry-land military camp flanks for wl_camp!) */
export function wulinDistantBackdrop(c: Ctx, f: { layout: Layout; p: Place }, kind: 'dock' | 'camp' | 'tower') {
  const w = c.w, r = f.p.rnd;
  const addMass = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, topC?: number, lowC?: number) => {
    plot(w).masses.push({
      x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0, y1, z0: Math.min(z0, z1), z1: Math.max(z0, z1),
      cx: 0, cz: 0, top: topC ?? tone(side, 1.12), side, low: lowC ?? tone(side, 0.72), band: 6,
    });
  };
  const farZ = Math.min(PLAY.z0 - 15, SZ(-23));

  for (const [cxM, dzM, wM, burning] of [
    [-38, -8,  18, true],
    [-16, -13, 22, false],
    [  8, -11, 20, true],
    [ 34, -9,  19, true],
    [ 52, -15, 18, false],
  ] as const) {
    const cx = M(cxM), cz = M(farZ + dzM), hw = M(wM / 2);
    addMass(cx - hw, -10, cz - 14, cx + hw, 14, cz + 14, 0x241d1c, 0x382c28, 0x161212);
    addMass(cx - hw + 6, 15, cz - 12, cx + hw - 6, 36, cz + 12, burning ? 0x5c2b20 : 0x3b2c24, 0x4c3a30, 0x261c18);
    addMass(cx - hw + 2, 37, cz - 16, cx + hw - 2, 43, cz + 16, 0x262830, 0x383a44, 0x1a1c22);
    addMass(cx - Math.round(hw * 0.6), 44, cz - 10, cx + Math.round(hw * 0.6), 66, cz + 10, 0x342824, 0x483832, 0x201816);
    addMass(cx - Math.round(hw * 0.68), 67, cz - 13, cx + Math.round(hw * 0.68), 72, cz + 13, 0x262830, 0x383a44, 0x1a1c22);
    addMass(cx - 2, 72, cz - 2, cx + 2, 134, cz + 2, 0x2c221e, 0x3c302a, 0x1a1412);
    addMass(cx - 26, 94, cz - 2, cx + 26, 122, cz + 2, burning ? 0x723822 : 0x463d34, 0x625448, 0x28221c);
    if (burning) smoke(c, [cxM, 6.5, farZ + dzM], { rate: 2.0, col: 0x3a3230 });
  }

  // (Distant Red Cliff mountain silhouette & wide chained fleet armada now rendered by 3-layer farHorizon.ts!)

  const drawn = f.layout.drawn;
  if (!drawn || kind === 'tower') return;
  const blocksExit = (side: 'left' | 'right', z: number) => {
    const ex = drawn[side];
    return !!ex && Math.abs(z - ex.z) < 4.5;
  };
  for (const side of [-1, 1] as const) {
    const sideName = side < 0 ? 'left' : 'right';
    const edgeX = side < 0 ? PLAY.x0 : PLAY.x1;
    for (let i = 0; i < 2; i++) {
      const zc = PLAY.z0 + 4.5 + i * (PLAY.z1 - PLAY.z0 - 10.0);
      if (blocksExit(sideName, zc)) continue;
      if (kind === 'camp') {
        // Authentic dry-land Cao Wei military camp flanks: watchtower + lashed timber palisade + war tent + supply crates (ZERO beached warships!)
        const xc = edgeX + side * 6.4;
        const F = frame(w, xc, zc, side > 0 ? 3 : 1);
        if (i === 0) {
          campTower(F, 0, 0, 0, f.p.lamp > 0.3);
          for (let px = -30; px <= 30; px += 4) if (Math.abs(px) > 16) F(px, -1, -2, px + 2, 26, 2, WL.woodD);
        } else {
          tent(F, 18, 12, 24, { officer: true, lit: f.p.lamp > 0.3 });
          for (let cx = -28; cx <= -18; cx += 10) { F(cx, 0, 14, cx + 8, 8, 22, WL.wood); F(cx, 4, 14, cx + 8, 4, 22, WL.ironD); }
        }
      } else {
        const xc = edgeX + side * 6.8;
        const burning = r(610 + i + (side > 0 ? 7 : 0)) < 0.45;
        hull(c, xc, zc, side > 0 ? 1 : 3, { L: 84, burning, tall: 16, yOff: -7 });
        if (burning) smoke(c, [xc, 2.3, zc], { rate: 1.8, col: 0x3a3430 });
      }
    }
  }
}

/** Deck-edge & dock micro-detail for all Wulin rooms: coiled ropes, scorched splinters & 3D iron-banded mooring bollards/shields! */
export function wulinEdgeDress(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const w = c.w, sd = f.p.seed;
  const ez = f.arena?.shape ? edgeZones(f.arena.shape, f.arena.gates, sd) : null;
  const nearEdge = (x: number, z: number) => {
    const X = M(x), Z = M(z);
    if (w.has(X, 1, Z) || w.has(X, 6, Z) || !w.has(X, -1, Z)) return false;
    if (!w.has(X + 6, -1, Z) || !w.has(X - 6, -1, Z) || !w.has(X, -1, Z + 6) || !w.has(X, -1, Z - 6)) return false;
    return w.has(X + 10, 6, Z) || w.has(X - 10, 6, Z) || w.has(X, 6, Z + 10) || w.has(X, 6, Z - 10)
      || !w.has(X + 12, -1, Z) || !w.has(X - 12, -1, Z) || !w.has(X, -1, Z + 12) || !w.has(X, -1, Z - 12);
  };
  const hitsPath = (x: number, z: number) => (f.layout.path ?? []).some(q => x > q.x0 - 0.5 && x < q.x1 + 0.5 && z > q.z0 - 0.5 && z < q.z1 + 0.5);
  // Removed oversized flat 'wlrope'/'wlscorch' cardboard strips — keep real 3D mooring bollards, deck braziers & shields below!
  const pts: Array<[number, number]> = [];
  const brazierPts: Array<[number, number]> = [];
  const isBoss = f.arena?.shape?.fixed?.id === 'wl_flagship';
  // T4 返工：先沿安全靠水 / 靠墙边缘确定性布放 4–5 座铁架火盆（南北半场兼顾、镜头视野内清晰可见、绝不堵门与桥），
  // 让冷月湿木甲板上处处有一圈圈分明的暖橙火光池（「冷的夜里有火」，和洛阳整城火海拉开）
  if (ez && !isBoss) {
    const g = ez.grid, midZ = (PLAY.z0 + PLAY.z1) * 0.5;
    const cands: Array<{ x: number; z: number; pri: number }> = [];
    for (let j = 1; j < g.nz - 1; j++) for (let i = 1; i < g.nx - 1; i++) {
      const x = g.cx(i), z = g.cz(j);
      if (z < PLAY.z0 + 1.0 || z > PLAY.z1 - 1.4 || x < PLAY.x0 + 0.9 || x > PLAY.x1 - 0.9) continue;
      if (ez.doorway(x, z) || hitsPath(x, z)) continue;
      const dPit = ez.pit(x, z), dWall = ez.wall(x, z);
      if (dPit !== 1 && dWall !== 1) continue;
      const X = M(x), Z = M(z);
      if (w.has(X, 1, Z) || w.has(X, 6, Z) || !w.has(X, -1, Z)) continue;
      // 四周留足半米空地，绝不紧贴桥口或掩体
      if (!w.has(X + 3, -1, Z) || !w.has(X - 3, -1, Z) || !w.has(X, -1, Z + 3) || !w.has(X, -1, Z - 3)) continue;
      if (w.has(X + 5, 3, Z) || w.has(X - 5, 3, Z) || w.has(X, 3, Z + 5) || w.has(X, 3, Z - 5)) continue;
      // 优先让主视野（|x| <= 7.5m）内南北两段甲板都分到火盆
      const pri = (Math.abs(x) <= 7.2 ? 0 : 10) + (dPit === 1 ? 0 : 2) + hash(i, j, sd + 19);
      cands.push({ x, z, pri });
    }
    cands.sort((a, b) => a.pri - b.pri);
    let nS = 0, nN = 0;
    for (const cd of cands) {
      if (brazierPts.length >= 4) break;
      const inS = cd.z >= midZ;
      if (inS ? nS >= 2 : nN >= 2) continue;
      if (brazierPts.some(([bx, bz]) => Math.hypot(bx - cd.x, bz - cd.z) < 5.2)) continue;
      fireBasket(frame(w, cd.x, cd.z), 0, 0, 9, true);
      brazierPts.push([cd.x, cd.z]);
      pts.push([cd.x, cd.z]);
      if (inS) nS++; else nN++;
    }
  }
  for (let i = 0; i < 240 && pts.length < 16; i++) {
    const x = PLAY.x0 + 0.7 + hash(i, sd, 53) * (PLAY.x1 - PLAY.x0 - 1.4);
    const z = PLAY.z0 + 0.7 + hash(i, sd, 59) * (PLAY.z1 - PLAY.z0 - 1.4);
    const X = M(x), Z = M(z);
    if (w.has(X, 1, Z) || !w.has(X, -1, Z) || hitsPath(x, z)) continue;
    if (ez && ez.doorway(x, z)) continue;
    if (!w.has(X + 5, -1, Z) || !w.has(X - 5, -1, Z) || !w.has(X, -1, Z + 5) || !w.has(X, -1, Z - 5)) continue;
    if (pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 2.6)) continue;
    const edgeWater = !w.has(X + 10, -1, Z) || !w.has(X - 10, -1, Z) || !w.has(X, -1, Z + 10) || !w.has(X, -1, Z - 10);
    const edgeWall = w.has(X, 6, Z - 7) && !w.has(X, 1, Z + 12);
    if (!edgeWater && !edgeWall) continue;
    if (pts.length % 2 === 0) {
      w.box(X - 2, 0, Z - 2, X + 2, 1, Z + 2, WL.ironD);
      w.box(X - 1, 2, Z - 1, X + 1, 9, Z + 1, WL.tar);
      w.box(X - 2, 7, Z - 2, X + 2, 8, Z + 2, WL.iron);
    } else {
      w.box(X - 3, 0, Z - 2, X + 2, 5, Z + 2, WL.wood);
      w.box(X - 3, 3, Z - 2, X + 2, 3, Z + 2, WL.ironD);
      w.box(X + 3, 0, Z - 1, X + 5, 4, Z + 1, WL.redD);
    }
    pts.push([x, z]);
  }
  // T4 返工：火盆、灯笼与起火船骸各自在周围冷湿木甲板上投出一圈圈暖橙光池（两档清晰光圈，守住三角面预算）
  if (ez) {
    firePools(w, ez, CELL, {
      yBand: [4, 32],
      tint: 0xff9a34,
      seamTint: 0x9e5018,
      k: [0.78, 0.38, 0.38],
      r: [2, 4, 4],
      margin: 5,
    });
  }
  void nearEdge;
}
