// 第四关 · 锁江 · 横江浮栈（wl_dock，wp/regB）：乌林水寨的栈桥和浮台。战斗区是一大片木栈板（钉在桩上，板缝一道道），四周是黑水；
// 两翼靠着锁在一起的斗舰船舷（黑漆船身三层板、红舷、女墙、船楼、桅杆），远处江面上连环船一排排、桅杆林立，有的已经着火；
// 栈板上是缆桩、成盘的铁索、油桶（可破坏物件照 arena.ts）。夜里只有灯笼、火盆和远处火船是亮的，江面反一点火光。
// 地标三选一：大斗舰（正后方横着一艘）/ 水门（两座望楼夹一道水门、铁索横江）/ 火船（后方一艘烧着的蒙冲）。
import type { Ctx } from '../../scenes/stage';
import { M, AREA, PLAY, hash, SX, SZ } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import { voxX, voxY, voxZ } from '../../look/worldGrid';
import { ground } from '../../scenes/dress';
import type { ArenaPlan } from '../arena';
import { edgeZones } from '../groundZones';
import type { Group, Landmark, Layout, Locale, Place, Rect } from '../types';
import { WL, WL_MOOD, river, WATER_MARK, frame, up, faceOf, orient, deck, deckBoard, pile, flagpole, tent, fireBasket, lantern, chainCoil, chainRun, hull, smoke, wp } from './wl_kit';
import { wulinInfill, wulinEdgeDress, wulinDistantBackdrop } from './wl_infill';

const lit = (p: Place) => p.lamp > 0.3;
const lampLight = (c: Ctx, p: Place, at: [number, number, number], k = 1, d = 5) => { if (lit(p)) c.light(at, 0xff9a48, 2.2 * p.lamp * k, d); };
const fireLight = (c: Ctx, at: [number, number, number], k = 1, d = 7) => c.light(at, 0xff7a2a, 2.6 * k, d);

// ------------------------------------------------------------------ landmarks (back centre)
const LANDMARKS: Landmark[] = [
  { id: 'wl_doujian', name: '大斗舰', foot: { w: 14, d: 5.2 }, tags: ['ship', 'tall'], build(c, p) {
    // a great warship moored broadside across the back, seated cleanly in the -0.57m river (keel to -14), stepped gangplank up to its deck
    const q = hull(c, p.x, p.z - 0.6, 0, { L: 190, tall: 24, yOff: -6 });
    const B = frame(c.w, p.x, p.z, 0);
    // stepped timber boarding gangplank rising from floating dock (y=0) to ship deck (y=q.deckY)
    B(-8, -1, 24, 8, 2, 30, WL.plank); B(-8, -1, 20, 8, 5, 24, WL.plank); B(-8, -1, 15, 8, q.deckY, 20, WL.plank);
    for (let z = 16; z < 30; z += 3) B(-8, z >= 25 ? 2 : z >= 21 ? 5 : q.deckY, z, 8, z >= 25 ? 2 : z >= 21 ? 5 : q.deckY, z, WL.deckJ);
    for (const px of [-7, 7]) for (const pz of [20, 28]) pile(B, px, pz, 0, -13);
    flagpole(up(frame(c.w, p.x - 4.2, p.z - 0.6, 0), q.deckY + 1), 0, 0, 58, { len: 24, wd: 14 });
    flagpole(up(frame(c.w, p.x + 4.8, p.z - 0.6, 0), q.deckY + 1), 0, 0, 52, { len: 20, wd: 12 });
    for (const s of [-1, 1]) {
      pile(B, s * 30, 18, 0, -13);
      B(s * 30 - 3, -1, 15, s * 30 + 3, 0, 21, WL.tarL);
      const f = lantern(up(B, 1), s * 30, 18, 33, lit(p));
      lampLight(c, p, wp(p.x, p.z, 0, f[0], f[1] + 1, f[2]), 0.9, 5);
    }
  } },
  { id: 'wl_shuimen', name: '水门', foot: { w: 13, d: 5.0 }, tags: ['gate', 'tall'], build(c, p) {
    // the water gate: two timber watchtowers on stone footings rooted down to -13 riverbed either side of a channel, chains & portcullis
    const B = frame(c.w, p.x, p.z, 0);
    for (const s of [-1, 1]) {
      const X = s * 58;
      B(X - 18, -13, -24, X + 18, 6, 12, 0x5a5650); B(X - 18, 6, -24, X + 18, 6, 12, 0x6e6a64);
      for (const a of [X - 15, X + 12]) for (const b of [-21, 8]) B(a, 7, b, a + 3, 64, b + 3, WL.woodD);
      for (let y = 18; y < 62; y += 14) { B(X - 15, y, -21, X + 15, y + 1, -18, WL.wood); B(X - 15, y, 8, X + 15, y + 1, 11, WL.wood); B(X - 15, y, -21, X - 12, y + 1, 11, WL.wood); B(X + 12, y, -21, X + 15, y + 1, 11, WL.wood); }
      B(X - 17, 64, -23, X + 17, 66, 13, WL.woodD); B(X - 19, 67, -25, X + 19, 68, 15, 0x3a3c42); B(X - 14, 69, -20, X + 14, 70, 10, 0x4c4e55);
      const f = fireBasket(up(B, 71), X, -5, 4, lit(p)); if (lit(p)) fireLight(c, wp(p.x, p.z, 0, f[0], f[1] + 71, f[2]), 0.8, 7);
    }
    // the channel between them (water), the chain across it hung from the towers' rails, the log portcullis on a beam between them
    for (let x = -40; x <= 40; x++) for (let z = -30; z <= 10; z++) c.w.set(M(p.x) + x, -1, M(p.z) + z, WATER_MARK);
    chainRun(B, -45, 45, -6, 19); chainRun(B, -45, 45, 4, 33);
    B(-45, 44, -10, 45, 47, -6, WL.woodD); for (let x = -36; x <= 36; x += 6) B(x, 26, -9, x + 2, 43, -7, WL.tar);
  } },
  { id: 'wl_huochuan', name: '火船', foot: { w: 13, d: 5.2 }, tags: ['ship', 'fire', 'light'], build(c, p) {
    // a 蒙冲 rammed against the boom at the back and burning: seated in the river, keel down to -14
    const q = hull(c, p.x, p.z - 0.6, 0, { L: 170, burning: true, tall: 18, yOff: -6 });
    for (const l of q.lights) fireLight(c, l, 1.1, 9);
    smoke(c, [p.x - 1, 3.0, p.z - 0.6], { rate: 3.2, col: 0x3a3430 }); smoke(c, [p.x + 3, 2.6, p.z - 0.4], { rate: 2.4, col: 0x4a4440 });
    // the boom it rammed: heavy mooring posts rooted down to -13 riverbed, iron chains linked across
    const B = frame(c.w, p.x, p.z, 0);
    for (const x of [-92, 90]) { B(x, -13, 18, x + 2, 8, 22, WL.tar); B(x - 1, 6, 17, x + 3, 7, 23, WL.iron); }
    chainRun(B, -90, -60, 20, 5); chainRun(B, 60, 90, 20, 5);
  } },
];

// ------------------------------------------------------------------ groups (the wings: hulls along the deck's sides, tents on rafts, stores)
const GROUPS: Group[] = [
  { id: 'wl_sidehull', name: '靠船', tags: ['ship', 'tall'], foot: { w: 3.0, d: 5.6 }, h: 4.6, kinds: ['wing', 'corner'], size: 'L', weight: 1.6, max: 2, build(c, p) {
    // a moored warship along the wing, seated cleanly in the -0.57m river (keel to -14)
    const burning = p.rnd(1) < 0.3, r = p.s > 0 ? 1 : 3;
    const q = hull(c, p.x, p.z, r, { L: 74, burning, mast: p.rnd(2) < 0.7, tall: 14, yOff: -6 });
    if (q.lights[0]) fireLight(c, q.lights[0], 1.0, 8);
    if (burning) smoke(c, [p.x, 2.2, p.z], { rate: 2.4, col: 0x3a3430 });
  } },
  { id: 'wl_raft', name: '浮台营帐', tags: ['camp', 'light'], foot: { w: 3.4, d: 3.6 }, h: 2.8, kinds: ['wing', 'back', 'corner'], size: 'L', build(c, p) {
    // a piled timber raft on the river (pilings grounded to -13) with an officer's tent offset cleanly in LOCAL -z
    const r = orient(p), B = frame(c.w, p.x, p.z, r);
    for (const px of [-18, 18]) for (const pz of [-20, 20]) pile(B, px, pz, -2, -13);
    B(-22, -2, -22, 22, -2, 22, WL.tar);
    for (let x = -22; x <= 22; x += 4) { B(x, -1, -24, x + 3, 0, 24, x % 8 ? WL.tar : WL.tarL); }
    B(-23, 0, -24, 23, 0, -23, WL.ironD); B(-23, 0, 23, 23, 0, 24, WL.ironD);
    // local-space shift (-3 cells toward back, +1 up onto deck) so rotation never pushes the tent off the raft!
    const T: typeof B = (x0, y0, z0, x1, y1, z1, col, g) => B(x0, y0 + 1, z0 - 3, x1, y1 + 1, z1 - 3, col, g);
    tent(T, 14, 11, 21, { officer: p.rnd(1) < 0.5, lit: lit(p) });
    const f = fireBasket(up(B, 1), 16, 18, 10, lit(p)); if (lit(p)) fireLight(c, wp(p.x, p.z, r, f[0], f[1] + 1, f[2]), 0.8, 5);
    for (const a of [-19, -16, -13]) { B(a, 1, 18, a, 26, 18, WL.woodL); B(a, 27, 18, a, 30, 18, WL.ironL); }
  } },
  { id: 'wl_stores', name: '军资', tags: ['stores'], foot: { w: 3.0, d: 2.8 }, h: 1.8, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.2, build(c, p) {
    // piled timber supply pontoon (grounded to -13) with stacked crates under canvas and chain coils
    const r = orient(p), B = frame(c.w, p.x, p.z, r);
    for (const px of [-16, 16]) for (const pz of [-14, 14]) pile(B, px, pz, -2, -13);
    B(-19, -2, -17, 19, -2, 17, WL.tar);
    deck(B, -20, 20, -18, 18, -1, { along: 'x' });
    for (const [a, b, h] of [[-14, -8, 10], [-2, -8, 14], [10, -8, 8]] as const) { B(a - 5, 0, b - 5, a + 5, h, b + 5, WL.wood); B(a - 5, h, b - 5, a + 5, h, b + 5, WL.woodL); B(a - 5, 0, b - 5, a + 5, 0, b + 5, WL.woodD); B(a - 5, Math.round(h / 2), b - 5, a + 5, Math.round(h / 2), b + 5, WL.ironD); }
    B(-18, 15, -13, 14, 16, -3, WL.canvasD);
    chainCoil(B, -10, 10, 0, 6); chainCoil(B, 9, 9, 0, 5);
  } },
  { id: 'wl_flags', name: '旗杆', tags: ['tall', 'cloth'], foot: { w: 1.6, d: 3.4 }, h: 5.4, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.3, build(c, p) {
    // timber pontoon foundation (pilings to -13) carrying twin Cao naval standards
    const B = frame(c.w, p.x, p.z, faceOf(p.s || 1));
    for (const px of [-16, 16]) for (const pz of [-4, 4]) pile(B, px, pz, -2, -13);
    B(-20, -2, -7, 20, -1, 7, WL.tar);
    deck(B, -19, 19, -6, 6, 0, { along: 'x' });
    const U = up(B, 1);
    flagpole(U, -14, 0, 68 + Math.floor(p.rnd(1) * 7), { len: 24 }); flagpole(U, 14, 0, 60, { len: 20, burnt: p.rnd(2) < 0.3 });
  } },
  { id: 'wl_lamps', name: '灯桩', tags: ['light'], foot: { w: 1.2, d: 2.8 }, h: 2.6, kinds: ['wing', 'back'], size: 'S', weight: 1.0, build(c, p) {
    // narrow river-piling pier (grounded to -13) holding twin hanging naval lanterns
    const r = faceOf(p.s || 1), B = frame(c.w, p.x, p.z, r);
    for (const px of [-15, 0, 15]) pile(B, px, 0, -2, -13);
    B(-18, -2, -5, 18, -1, 5, WL.tar);
    deck(B, -17, 17, -4, 4, 0, { along: 'x' });
    const U = up(B, 1);
    const f0 = lantern(U, -14, 0, 33, lit(p));
    lantern(U, 10, 0, 33, lit(p));
    lampLight(c, p, wp(p.x, p.z, r, -2, f0[1] + 1, f0[2]), 0.85, 5.2);
  } },
  { id: 'wl_mooring', name: '浮桩缆台', tags: ['low', 'stores'], foot: { w: 1.8, d: 2.0 }, h: 1.4, kinds: ['wing', 'back'], size: 'S', weight: 1.2, max: 4, build(c, p) {
    // low camera-safe riverside pontoon (fits NEAR_H = 1.6 near-wing slots!) with mooring post, coiled iron chain & low brazier
    const r = orient(p), B = frame(c.w, p.x, p.z, r);
    for (const px of [-8, 8]) for (const pz of [-9, 9]) pile(B, px, pz, -2, -13);
    B(-11, -2, -12, 11, -1, 12, WL.tar);
    deck(B, -10, 10, -11, 11, 0, { along: 'x' });
    B(-7, 1, -7, -2, 14, -2, WL.tar); B(-8, 11, -8, -1, 12, -1, WL.iron);
    chainCoil(B, 4, 4, 1, 5);
    fireBasket(up(B, 1), 4, -6, 6, lit(p));
  } },
];
const FILLER: Group[] = [
  { id: 'wl_post', name: '缆桩', tags: ['small'], foot: { w: 0.8, d: 0.8 }, h: 1.2, kinds: ['wing'], size: 'S', max: 6, build(c, p) {
    // heavy river dolphin mooring piling grounded down to -13 riverbed
    const B = frame(c.w, p.x, p.z, 0);
    B(-2, -13, -2, 2, 14, 2, WL.tar);
    B(-4, -2, -4, 4, 0, 4, WL.tarL);
    B(-3, 1, -3, 3, 2, 3, WL.ironD);
    B(-3, 12, -3, 3, 13, 3, WL.iron);
  } },
  { id: 'wl_coil', name: '铁索盘', tags: ['small'], foot: { w: 1.2, d: 1.2 }, h: 0.5, kinds: ['wing'], size: 'S', max: 4, build(c, p) {
    // lashed square pontoon raft on 4 pilings grounded to -13 riverbed carrying coiled chain
    const B = frame(c.w, p.x, p.z, 0);
    for (const a of [-6, 6]) for (const b of [-6, 6]) pile(B, a, b, -2, -13);
    B(-8, -2, -8, 8, 0, 8, WL.tar);
    deck(B, -7, 7, -7, 7, 0, { along: 'x' });
    chainCoil(B, 0, 0, 1, 6);
  } },
];

// ------------------------------------------------------------------ ground: the deck over the water
/** the deck's outline (m): the battle floor and a margin, the gangways out to the wings, the roads */
function deckRects(f: { layout: Layout; arena?: ArenaPlan }): Rect[] {
  const shaped = !!f.arena?.shape;
  const out: Rect[] = shaped
    ? [{ x0: PLAY.x0 - 0.5, x1: PLAY.x1 + 0.5, z0: PLAY.z0 - 0.5, z1: PLAY.z1 + 0.5 }]
    : [{ x0: PLAY.x0 - 1.4, x1: PLAY.x1 + 1.4, z0: PLAY.z0 - 1.4, z1: PLAY.z1 + 2.4 }];
  for (const q of f.layout.path) out.push({ x0: q.x0 - 0.4, x1: q.x1 + 0.4, z0: q.z0, z1: q.z1 });
  if (!shaped) {
    // the long gangways along the wings to the moored ships (two per side), and a broad landing stage at the back
    for (const s of [-1, 1]) for (const z of [SZ(-3.4), SZ(2.4)]) out.push(s < 0 ? { x0: AREA.x0 - 4, x1: PLAY.x0, z0: z - 0.9, z1: z + 0.9 } : { x0: PLAY.x1, x1: AREA.x1 + 4, z0: z - 0.9, z1: z + 0.9 });
    out.push({ x0: SX(-7.6), x1: SX(7.6), z0: SZ(-9.6), z1: PLAY.z0 });
  }
  return out;
}
function floor(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const w = c.w, rects = deckRects(f), main = rects[0], sh = f.arena?.shape;
  const axis = sh ? M(sh.enter[0]) : 0;
  const entry = sh ? M(sh.enter[1]) : 0;
  const ez = sh ? edgeZones(sh, f.arena?.gates ?? [], f.p.seed) : null;
  const inR = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
  // On shaped rooms, don't overhang deck planks outward beyond perimeter `~` water pits so canals flow seamlessly into the Yangtze!
  const pitMargin = (x: number, z: number) => {
    if (!sh) return false;
    if (x >= sh.box.x0 && x <= sh.box.x1 && z >= sh.box.z0 && z <= sh.box.z1) return false;
    return sh.pits.some(p => x > p.x0 - 0.7 && x < p.x1 + 0.7 && z > p.z0 - 0.7 && z < p.z1 + 0.7);
  };
  for (let X = M(AREA.x0 - 6); X <= M(AREA.x1 + 6); X++) for (let Z = M(AREA.z0 - 8); Z <= M(AREA.z1 + 4); Z++) {
    const x = (X + 0.5) * CELL, z = (Z + 0.5) * CELL;
    const r = !pitMargin(x, z) ? rects.find(q => inR(q, x, z)) : undefined;
    if (!r) { w.set(X, -1, Z, WATER_MARK); continue; }
    // 11-18 / T4：进出浮栈与中央栈道磨浅，靠水/舷墙边缘泡深成带，板缝只交代木板拼法。
    const apron = z < main.z0 + 3.1 || (ez ? ez.doorway(x, z) : false);
    const wet = (ez && (ez.pit(x, z) === 1 || ez.band(x, z, 1, 1, 8) || ez.corner(x, z, 3))) || x < main.x0 + 2.4 || x > main.x1 - 2.4;
    const body = wet ? WL.oldD : apron ? WL.oldL : WL.old;
    let col = deckBoard(X, Z, 44, body, wet ? WL.oldJ : 0x38404c);
    // Longitudinal stringers with iron splices. The dark plank bands lead towards the crossings.
    const dx = Math.abs(X - axis);
    if (sh?.fixed && !apron && dx >= 24 && dx <= 29 && Z < entry + 52) {
      const seam = ((Z - entry) % 62 + 62) % 62;
      col = dx === 24 || dx === 29 ? WL.tar : seam < 10
        ? (seam === 4 && dx === 26 ? WL.rope : WL.ironD)
        : dx === 25 ? WL.woodL : WL.woodD;
    }
    const edge = !rects.some(q => inR(q, x + CELL, z) && inR(q, x - CELL, z) && inR(q, x, z + CELL) && inR(q, x, z - CELL));
    w.set(X, -1, Z, edge ? WL.tar : col);
  }
  // the piles under the deck's edge (rooted all the way down to -13 riverbed): every 1.4 m round the battle floor's margin
  const B = frame(w, 0, 0, 0), m = rects[0];
  for (let x = m.x0; x <= m.x1; x += 1.4) for (const z of [m.z0, m.z1]) {
    if (w.has(M(x), -1, M(z)) && w.get(M(x), -1, M(z))?.c !== WATER_MARK) pile(B, M(x), M(z), -2, -13);
  }
  for (let z = m.z0; z <= m.z1; z += 1.4) for (const x of [m.x0, m.x1]) {
    if (w.has(M(x), -1, M(z)) && w.get(M(x), -1, M(z))?.c !== WATER_MARK) pile(B, M(x), M(z), -2, -13);
  }
}
/** carve the water: remove earth plane via earthHole, drop every WATER_MARK cell to the -13 riverbed, and span one seamless -0.575m Yangtze sheet matching inner sp.pits (-0.56m) */
function carveWater(c: Ctx) {
  c.earthHole?.(-70, -70, 70, 70);
  const w = c.w, marks: Array<[number, number]> = [];
  for (const [k, v] of w.cells) { if (v.c !== WATER_MARK) continue; if (voxY(k) !== -1) continue; marks.push([voxX(k), voxZ(k)]); }
  for (const [X, Z] of marks) { w.set(X, -1, Z, null); w.set(X, -13, Z, WL.bed); }
  river(c, -70, -70, 70, 70, -0.575);
}
// ------------------------------------------------------------------ the far ring: the chained fleet on the river, the far shore's camp fires
function far(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const r = f.p.rnd, w = c.w;
  carveWater(c);
  // Open outer river edges of perimeter `~` pits so inner canals merge seamlessly into the outer Yangtze with no floating stone curb!
  const sh = f.arena?.shape;
  if (sh) {
    const b = sh.box;
    const clearStrip = (X0: number, X1: number, Z0: number, Z1: number) => {
      for (let X = X0; X <= X1; X++) for (let Z = Z0; Z <= Z1; Z++) {
        if (w.has(X, 0, Z)) continue;
        for (let y = -12; y <= -1; y++) w.set(X, y, Z, null);
      }
    };
    for (const p of sh.pits) {
      if (p.kind !== 'water') continue;
      const X0 = M(p.x0), X1 = M(p.x1) - 1, Z0 = M(p.z0), Z1 = M(p.z1) - 1;
      if (p.x0 <= b.x0 + 0.1) clearStrip(X0, X0 + 1, Z0, Z1);
      if (p.x1 >= b.x1 - 0.1) clearStrip(X1 - 1, X1, Z0, Z1);
      if (p.z0 <= b.z0 + 0.1) clearStrip(X0, X1, Z0, Z0 + 1);
      if (p.z1 >= b.z1 - 0.1) clearStrip(X0, X1, Z1 - 1, Z1);
    }
  }
  const drawn = f.layout.drawn;
  const blocksSide = (side: 'left' | 'right', z: number) => {
    const ex = drawn?.[side];
    return !!ex && Math.abs(z - ex.z) < 4.5;
  };
  const blocksBack = (x: number) => {
    const ex = drawn?.back;
    return !!ex && Math.abs(x - ex.x) < 4.5;
  };
  // rows of chained ships beyond the stage, seated cleanly in the -0.575m river (yOff: -7, keel to -14); a few burning
  const rows: Array<[number, number, number]> = [];
  const northZ = Math.min(PLAY.z0 - 7.5, SZ(-17.5));
  for (let i = 0; i < 5; i++) {
    const x = SX(-14 + i * 7);
    if (blocksBack(x) && northZ > PLAY.z0 - 11) continue;
    rows.push([x, northZ - (i % 2) * 1.6, 0]);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const z = SZ(-10 + i * 6);
    if (blocksSide(s < 0 ? 'left' : 'right', z)) continue;
    rows.push([s * (AREA.x1 + 5.5), z, s > 0 ? 1 : 3]);
  }
  let fireLights = 0;
  const maxFireLights = drawn ? 1 : 2;
  rows.forEach(([x, z, rr], i) => {
    const burning = r(300 + i) < 0.3, q = hull(c, x, z, rr, { L: rr ? 90 : 110, burning, tall: 12 + Math.floor(r(320 + i) * 8), yOff: -7 });
    if (burning) {
      for (const l of q.lights) { if (fireLights >= maxFireLights) break; fireLight(c, l, 1.1, 10); fireLights++; }
      smoke(c, [x, 2.5, z], { rate: 2.6, col: 0x3a3430 });
    }
  });
  // the great chain linking the back row (low over the water between the hulls)
  const B = frame(c.w, 0, northZ, 0); chainRun(B, M(SX(-16)), M(SX(16)), 0, -2);
  wulinDistantBackdrop(c, f, 'dock');
}
// ------------------------------------------------------------------ dressing: reeds at the water's edge on the far banks, embers and smoke
function dress(c: Ctx, f: { layout: Layout; p: Place; clear: Rect[]; arena?: ArenaPlan }) {
  const sd = f.p.seed;
  // reed beds emerging from the -0.575m water at the far edge (never on the deck)
  let n = 0, t = 0;
  while (n < 70 && t < 2000) {
    t++; const x = AREA.x0 - 4 + hash(t, sd, 31) * (AREA.x1 - AREA.x0 + 8), z = AREA.z1 + 1 + hash(t, sd, 32) * 2.5;
    const y = ground(c, x, z); if (y != null) continue;
    c.cards.add('reeds', x, z, { y: -0.56, s: 0.72 + hash(t, 3, sd) * 0.35, tint: 0x8a8a5a }); n++;
  }
  wulinEdgeDress(c, f);
  const emberRate = f.p.weather === 'embers' ? 3.2 : f.p.weather === 'storm' || f.p.weather === 'rain' ? 0.8 : 1.6;
  c.ambient({ kind: 'embers', color: 0xff8a3a, rate: emberRate, area: { x0: -16, z0: -20, x1: 16, z1: -6 } });
  c.ambient({ kind: 'dust', color: 0x8a8480, rate: 0.6 });
}

export const wlDock: Locale = {
  id: 'wl_dock', name: '横江浮栈', theme: 'wulin',
  layouts: ['axis', 'offset', 'pair'],
  landmarks: LANDMARKS, groups: GROUPS, filler: FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['clear', 'mist', 'storm', 'rain', 'embers'], noSnow: true, noLeaves: true, mood: WL_MOOD,
  floor, far, dress, infill: wulinInfill('dock'),
};
