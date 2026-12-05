// 第四关 · 锁江 · 乌林辕门（wl_camp，wp/regB）：江岸上的曹军大营。和浮栈完全不一样：脚下是泥地和夯土，一条条木板道穿过营地；
// 两翼是成排的军帐（灰白麻布、红边，军官帐顶插小旗）、刁斗、拒马、拴马桩、军粮堆、篝火、粮车；后方是辕门、营垒望楼或中军大帐；
// 远处是连绵木栅、望楼、营帐与远江火船天际线。夜里篝火与灯笼是一团团暖光。
import type { Ctx } from '../../scenes/stage';
import { M, AREA, PLAY, hash, SX, SZ } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import { ground } from '../../scenes/dress';
import type { ArenaPlan } from '../arena';
import { edgeZones } from '../groundZones';
import type { Group, Landmark, Layout, Locale, Place, Rect } from '../types';
import { WL, WL_MOOD, frame, up, faceOf, orient, deck, flagpole, tent, fireBasket, lantern, smoke, wp } from './wl_kit';
import { wulinInfill, wulinEdgeDress, wulinDistantBackdrop } from './wl_infill';

const lit = (p: Place) => p.lamp > 0.3;
const fireLight = (c: Ctx, p: Place, at: [number, number, number], k = 1, d = 5.5) => { if (lit(p)) c.light(at, 0xff8a3a, 2.4 * p.lamp * k, d); };

/** 拒马: a log on trestles with sharpened stakes through it, sticking out both ways (axis-aligned: the top-down camera reads the spikes) */
function cheval(B: ReturnType<typeof frame>, x0: number, x1: number, z: number) {
  for (const x of [x0 + 1, x1 - 2]) B(x, 0, z - 1, x + 1, 6, z + 1, WL.woodD);
  B(x0, 7, z - 1, x1, 8, z + 1, WL.woodD);
  for (let x = x0 + 3; x < x1 - 3; x += 6) { B(x, 7, z - 7, x + 1, 8, z + 7, WL.wood); B(x, 7, z - 8, x + 1, 7, z - 8, WL.woodL); B(x, 7, z + 8, x + 1, 7, z + 8, WL.woodL); }
}
/** 刁斗 on a post: the night watch's bronze pot, a ladder of rungs (on the post's face) */
function watchPost(B: ReturnType<typeof frame>, x: number, z: number, H: number) {
  B(x - 1, 0, z - 1, x + 1, H, z + 1, WL.woodD); for (let y = 4; y < H - 4; y += 4) B(x + 2, y, z, x + 3, y, z, WL.wood);
  B(x + 3, 0, z, x + 3, H - 4, z, WL.woodD);
  B(x - 4, H + 1, z - 4, x + 4, H + 4, z + 4, 0x6a6a50); B(x - 3, H + 5, z - 3, x + 3, H + 5, z + 3, 0x8a8a68); B(x - 5, H + 2, z, x - 5, H + 3, z, 0x6a6a50);
}
/** Cao Wei timber camp watchtower (望楼) on packed-earth footing */
function campWatchtower(B: ReturnType<typeof frame>, x: number, z: number, H = 56, on = true) {
  B(x - 14, -1, z - 14, x + 14, 3, z + 14, WL.woodD);
  for (const a of [-12, 10]) for (const b of [-12, 10]) B(x + a, 4, z + b, x + a + 2, H, z + b + 2, WL.tar);
  for (const yy of [20, 38]) {
    B(x - 13, yy, z - 13, x + 13, yy + 1, z + 13, WL.wood);
    for (const s of [-13, 13]) { B(x - 13, yy + 2, z + s, x + 13, yy + 5, z + s, WL.red); B(x + s, yy + 2, z - 13, x + s, yy + 5, z + 13, WL.red); }
  }
  B(x - 10, 40, z - 10, x + 10, H - 1, z + 10, WL.woodD);
  B(x - 5, 45, z + 10, x + 5, 51, z + 11, on ? 0xe6a64c : 0x1a1414, on ? 1 : 0);
  B(x - 17, H, z - 17, x + 17, H + 2, z + 17, 0x383a40);
  B(x - 13, H + 3, z - 13, x + 13, H + 4, z + 13, 0x4e5058);
  B(x - 9, H + 5, z - 9, x + 9, H + 5, z + 9, 0x2c2e34);
}
/** Cavalry picket tie-rail & fodder trough (拴马桩与草料槽) */
function picketLine(B: ReturnType<typeof frame>, x0: number, x1: number, z: number) {
  for (let x = x0; x <= x1; x += 12) { B(x, 0, z, x + 1, 13, z + 1, WL.woodD); B(x, 14, z, x + 1, 14, z + 1, WL.woodL); }
  B(x0, 10, z, x1 + 1, 11, z + 1, WL.wood);
  B(x0 + 3, 0, z + 4, x1 - 2, 4, z + 9, WL.woodD);
  B(x0 + 4, 4, z + 5, x1 - 3, 5, z + 8, 0xa89254);
}

const LANDMARKS: Landmark[] = [
  { id: 'wl_yuanmen', name: '辕门', foot: { w: 13, d: 5.4 }, tags: ['gate', 'tall', 'light'], build(c, p) {
    // the camp's gate: two great posts on stone, a double beam across with the 曹 banner hung under it, a watch platform on each post,
    // the stockade running off both sides; fire baskets each side of the way through
    const B = frame(c.w, p.x, p.z, 0);
    for (const s of [-1, 1]) {
      const X = s * 22;
      B(X - 5, -1, -5, X + 5, 3, 5, 0x5a5650); B(X - 3, 4, -3, X + 3, 78, 3, WL.woodD); B(X - 4, 76, -4, X + 4, 78, 4, WL.ironD);
      B(X - 9, 52, -8, X + 9, 53, 8, WL.wood); for (let a = -8; a <= 8; a += 4) B(X + a, 54, -8, X + a, 60, -8, WL.woodD); B(X - 9, 60, -8, X + 9, 60, 8, WL.woodD);
      for (let a = 30; a <= 92; a += 3) { const t = 36 + ((a / 3) % 2 ? 2 : 0); B(s * a, -1, -2, s * a + s, t, 2, ((a / 3) % 3) ? 0x6a5038 : 0x54402c); B(s * a, t + 1, -1, s * a + s, t + 2, 1, 0x84684a); }
      const f = fireBasket(B, X + s * -10, 12, 14, lit(p)); fireLight(c, p, wp(p.x, p.z, 0, f[0], f[1], f[2]), 1.0, 6);
    }
    B(-26, 70, -3, 26, 73, 3, WL.wood); B(-26, 66, -2, 26, 67, 2, WL.woodD);
    B(-12, 40, 3, 12, 65, 3, WL.red); B(-12, 40, 3, 12, 41, 3, WL.black); B(-6, 46, 4, 6, 60, 4, WL.white); B(-3, 49, 5, 3, 57, 5, WL.black);
    smoke(c, [p.x - 1.6, 1.6, p.z + 0.8], { rate: 1.2, col: 0x5a5450 });
  } },
  { id: 'wl_watchfort', name: '营垒望楼', foot: { w: 13, d: 5.4 }, tags: ['camp', 'tall', 'light'], build(c, p) {
    // authentic Cao Wei military camp watchtower bastion: twin timber watchtowers, lashed palisade curtain, central war-drum dais, picket rail & crates
    const B = frame(c.w, p.x, p.z, 0);
    for (const s of [-1, 1]) {
      campWatchtower(B, s * 62, -6, 56, lit(p));
      const f = fireBasket(B, s * 36, 16, 12, lit(p));
      fireLight(c, p, wp(p.x, p.z, 0, f[0], f[1], f[2]), 0.9, 6);
    }
    // lashed timber palisade wall linking the two watchtowers
    for (let x = -46; x <= 46; x += 3) {
      const t = 28 + ((Math.abs(x) / 3) % 2 ? 3 : 0);
      B(x, -1, -12, x + 1, t, -9, (Math.abs(x) / 3) % 3 ? 0x6a5038 : 0x54402c);
      B(x, t + 1, -11, x + 1, t + 2, -10, 0x84684a);
    }
    B(-46, 8, -13, 46, 9, -8, WL.rope); B(-46, 20, -13, 46, 21, -8, WL.rope);
    // raised timber command drum dais & cavalry picket line in front
    B(-24, -1, -4, 24, 5, 16, WL.woodD); deck(B, -24, 24, -4, 16, 6, { along: 'x' });
    const U = up(B, 7);
    for (const sx of [-10, 8]) U(sx, 0, -2, sx + 2, 16, 4, WL.woodD);
    U(-8, 8, -5, 8, 24, 7, WL.red); U(-6, 11, 7, 6, 21, 8, WL.canvas); U(-3, 14, 8, 3, 18, 8, 0xc89a42);
    flagpole(U, -20, 12, 56, { len: 22, wd: 12 }); flagpole(U, 20, 12, 56, { len: 22, wd: 12 });
    picketLine(B, -82, -52, 14);
    for (let i = 0; i < 3; i++) {
      const cx = 52 + i * 11;
      B(cx, 0, 12, cx + 8, 7 + (i % 2) * 3, 20, WL.wood);
      B(cx, 4, 12, cx + 8, 4, 20, WL.ironD);
    }
  } },
  { id: 'wl_tents', name: '中军帐', foot: { w: 12, d: 5.0 }, tags: ['camp', 'light'], build(c, p) {
    // the headquarters tent: a big tent on a plank floor, a canopy in front on poles, standards either side, braziers
    const B = frame(c.w, p.x, p.z, 0);
    deck(B, -60, 60, -30, 26, -1, { along: 'x' });
    const T = frame(c.w, p.x, p.z - 0.6, 0); tent(T, 40, 18, 40, { officer: true, lit: lit(p) });
    for (const x of [-30, 30]) B(x - 1, 0, 22, x + 1, 30, 24, WL.woodD); B(-32, 30, 4, 32, 31, 25, WL.red); B(-32, 31, 6, 32, 31, 23, WL.redD);
    for (const s of [-1, 1]) { flagpole(frame(c.w, p.x + s * 4.4, p.z + 0.6, 0), 0, 0, 66, { len: 24 }); const f = fireBasket(B, s * 46, 20, 12, lit(p)); fireLight(c, p, wp(p.x, p.z, 0, f[0], f[1], f[2]), 1.0, 6); }
  } },
];

const GROUPS: Group[] = [
  { id: 'wl_tentrow', name: '营帐', tags: ['camp'], foot: { w: 3.4, d: 5.4 }, h: 2.6, kinds: ['wing', 'corner'], size: 'L', weight: 1.6, max: 3, build(c, p) {
    // two or three tents in a row along the wing, a lane between them and the battle floor
    const r = faceOf(p.s || 1), n = p.rnd(1) < 0.5 ? 2 : 3;
    for (let i = 0; i < n; i++) { const zz = (i - (n - 1) / 2) * (n === 3 ? 1.75 : 2.4); const T = frame(c.w, p.x + (r === 1 || r === 3 ? 0 : zz), p.z + (r === 1 || r === 3 ? zz : 0), r); tent(T, 12, 10, 22, { officer: i === 1 && p.rnd(2) < 0.5, lit: lit(p) && p.rnd(3 + i) < 0.4 }); }
  } },
  { id: 'wl_campfire', name: '篝火', tags: ['fire', 'light', 'camp'], foot: { w: 2.6, d: 2.6 }, h: 1.6, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.3, build(c, p) {
    // a camp fire in a ring of stones, a pot hung on a tripod over it, logs to sit on
    const B = frame(c.w, p.x, p.z, orient(p));
    for (const [a, b] of [[-6, 0], [6, 0], [0, -6], [0, 6], [-4, -4], [4, 4], [-4, 4], [4, -4]] as const) B(a - 1, 0, b - 1, a + 1, 1, b + 1, 0x5a5650);
    const on = lit(p) || p.rnd(1) < 0.4;
    if (on) { B(-3, 0, -3, 3, 0, 3, WL.ember, 1); B(-2, 1, -2, 2, 3, 2, WL.fire, 1); B(-1, 4, -1, 1, 5, 1, WL.fireL, 1); } else B(-3, 0, -3, 3, 0, 3, WL.ash);
    for (const a of [-8, 8]) B(a, 0, 0, a, 18, 0, WL.woodD); B(-8, 19, 0, 8, 19, 0, WL.woodD); B(0, 15, 0, 0, 18, 0, WL.ironD); B(-3, 10, -3, 3, 14, 3, WL.ironD);
    B(-16, 0, -2, -12, 2, 10, WL.wood); B(12, 0, -10, 16, 2, 2, WL.wood);
    if (on) { c.light(wp(p.x, p.z, orient(p), 0, 6, 0), 0xff8a3a, 2.6 * Math.max(0.6, p.lamp), 6); smoke(c, wp(p.x, p.z, orient(p), 0, 20, 0), { rate: 1.6 }); }
  } },
  { id: 'wl_cheval', name: '拒马', tags: ['low'], foot: { w: 1.2, d: 3.6 }, h: 0.7, kinds: ['wing'], size: 'M', build(c, p) {
    const B = frame(c.w, p.x, p.z, faceOf(p.s || 1)); cheval(B, -24, 24, 0);
  } },
  { id: 'wl_watch', name: '刁斗', tags: ['tall', 'light'], foot: { w: 1.4, d: 1.4 }, h: 3.6, kinds: ['wing', 'back', 'corner'], size: 'S', build(c, p) {
    const B = frame(c.w, p.x, p.z, 0); watchPost(B, 0, 0, 44); const f = lantern(B, 0, 0, 30, lit(p)); fireLight(c, p, wp(p.x, p.z, 0, f[0], f[1], f[2]), 0.6, 4);
  } },
  { id: 'wl_grain', name: '粮车', tags: ['stores'], foot: { w: 2.8, d: 2.8 }, h: 1.7, kinds: ['wing', 'back', 'corner'], size: 'M', build(c, p) {
    // a two-wheeled grain cart with sacks, the shafts down on a block
    const B = frame(c.w, p.x, p.z, orient(p));
    B(-18, 8, -9, 14, 10, 9, WL.wood); for (const s of [-1, 1]) { B(-6, 0, s * 11, 6, 13, s * 11 + s, WL.woodD); B(-2, 4, s * 12, 2, 9, s * 12, WL.wood); }
    for (let i = 0; i < 4; i++) { const x = -15 + i * 7; B(x, 11, -7, x + 5, 18, 7, 0xa89470); B(x + 1, 19, -2, x + 4, 19, 2, 0x86744f); }
    B(14, 0, -6, 20, 2, -5, WL.woodD); B(14, 0, 5, 20, 2, 6, WL.woodD); B(14, 3, -6, 15, 8, 6, WL.woodD);
  } },
  { id: 'wl_flags2', name: '旗杆', tags: ['tall', 'cloth'], foot: { w: 2.6, d: 1.0 }, h: 5.4, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.0, build(c, p) {
    const B = frame(c.w, p.x, p.z, 0); flagpole(B, -16, 0, 70, { len: 26 }); flagpole(B, 4, 0, 60, { len: 22 });
  } },
  { id: 'wl_picket', name: '拴马桩', tags: ['low', 'camp'], foot: { w: 1.6, d: 2.4 }, h: 1.2, kinds: ['wing', 'back'], size: 'S', weight: 1.3, max: 2, build(c, p) {
    // cavalry picket line + fodder trough + hay bale (low h <= 1.2m so near-wing L3/R3 slots populate cleanly!)
    const B = frame(c.w, p.x, p.z, faceOf(p.s || 1));
    picketLine(B, -14, 14, -4);
    B(-12, 0, 4, -4, 6, 9, 0xb49652); B(-12, 3, 4, -4, 3, 9, WL.ropeD);
  } },
  { id: 'wl_supply', name: '军粮堆', tags: ['low', 'stores'], foot: { w: 1.8, d: 1.8 }, h: 1.4, kinds: ['wing', 'back'], size: 'S', weight: 1.3, max: 2, build(c, p) {
    // low stacked iron-banded supply crates, grain sacks & camp brazier (fits NEAR_H = 1.6 near-wing slots!)
    const r = orient(p), B = frame(c.w, p.x, p.z, r);
    B(-10, 0, -9, 0, 9, 1, WL.wood); B(-10, 5, -9, 0, 5, 1, WL.ironD); B(-10, 9, -9, 0, 9, 1, WL.woodL);
    B(2, 0, -8, 10, 6, 0, WL.woodD); B(2, 6, -8, 10, 6, 0, WL.wood);
    B(-9, 0, 3, 1, 5, 9, 0xa89470); B(-8, 6, 4, 0, 6, 8, 0x86744f);
    const f = fireBasket(B, 7, 6, 8, lit(p));
    if (lit(p)) fireLight(c, p, wp(p.x, p.z, r, f[0], f[1], f[2]), 0.6, 4.5);
  } },
];
const FILLER: Group[] = [
  { id: 'wl_stake', name: '木桩', tags: ['small'], foot: { w: 0.6, d: 0.6 }, h: 1.0, kinds: ['wing'], size: 'S', max: 6, build(c, p) { const B = frame(c.w, p.x, p.z, 0); B(-1, 0, -1, 1, 12, 1, WL.woodD); B(-2, 0, -2, 2, 1, 2, WL.mud); } },
  { id: 'wl_sack', name: '粮袋', tags: ['small'], foot: { w: 1.0, d: 1.0 }, h: 0.5, kinds: ['wing'], size: 'S', max: 4, build(c, p) { const B = frame(c.w, p.x, p.z, 0); B(-5, 0, -3, 5, 5, 3, 0xa89470); B(-4, 6, -2, 4, 6, 2, 0x86744f); B(-3, 0, 4, 3, 4, 8, 0xa89470); } },
];

// ------------------------------------------------------------------ ground: mud and packed earth, plank walkways, a trodden square
function campPatches(seed: number) {
  const r = (k: number) => hash(seed, k, 731), out: Array<{ r: Rect; col: number; seam?: number }> = [];
  const P = PLAY, W = P.x1 - P.x0, D = P.z1 - P.z0;
  const n = 2 + (r(1) < 0.5 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const cx = P.x0 + W * (0.2 + 0.6 * r(10 + i)), cz = P.z0 + D * (0.18 + 0.5 * r(20 + i)), hw = 1.2 + r(30 + i) * 1.4, hd = 0.8 + r(40 + i) * 0.9;
    out.push({ r: { x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd }, col: WL.mud });
    const s = r(50 + i) < 0.5 ? -1 : 1; out.push({ r: { x0: cx + s * hw * 0.3 - 0.7, x1: cx + s * hw * 0.3 + 0.7, z0: cz + hd - 0.2, z1: cz + hd + 1.0 }, col: WL.mud });
  }
  for (const s of [-1, 1]) { const x0 = s < 0 ? P.x0 + 0.3 : P.x1 - 2.1, x1 = x0 + 1.8; out.push({ r: { x0, x1, z0: P.z0 + D * 0.2, z1: P.z0 + D * 0.62 }, col: 0x8a7a4e, seam: 0x6a5c3a }); }
  for (let i = 0; i < 2; i++) { const cx = P.x0 + W * (0.25 + 0.5 * r(60 + i)), cz = P.z0 + D * (0.55 + 0.25 * r(70 + i)); out.push({ r: { x0: cx - 1.0, x1: cx + 1.0, z0: cz - 1.0, z1: cz + 1.0 }, col: WL.ash }, { r: { x0: cx - 0.6, x1: cx + 0.6, z0: cz - 0.6, z1: cz + 0.6 }, col: WL.char }); }
  return out;
}
function floor(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const w = c.w, paths = f.layout.path, patches = campPatches(f.p.seed);
  const ez = f.arena?.shape ? edgeZones(f.arena.shape, f.arena.gates, f.p.seed) : null;
  const cxM = (PLAY.x0 + PLAY.x1) * 0.5;
  const near = (r: Rect, x: number, z: number, m: number) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
  for (let X = M(AREA.x0 - 6); X <= M(AREA.x1 + 6); X++) for (let Z = M(AREA.z0 - 8); Z <= M(AREA.z1 + 4); Z++) {
    const x = (X + 0.5) * CELL, z = (Z + 0.5) * CELL; let col: number;
    const path = paths.find(r => near(r, x, z, 0));
    if (path) {
      const ax = path.z1 - path.z0 > path.x1 - path.x0, k = ax ? Z : X, edge = ax ? (x < path.x0 + 0.2 || x > path.x1 - 0.2) : (z < path.z0 + 0.2 || z > path.z1 - 0.2);
      col = edge ? WL.deckD : ((k % 5) + 5) % 5 === 4 ? WL.deckJ : WL.plank;
    } else if (near(PLAY, x, z, 1.2)) {
      if (ez && ez.corner(x, z, 3)) col = WL.mud;
      else if (ez && ez.band(x, z, 1, 2, 7)) col = ez.wall(x, z) === 1 ? WL.reedD : WL.earthD;
      else if (ez && ez.pit(x, z) === 1) col = WL.mud;
      else if (ez && Math.abs(Math.abs(x - cxM) - 3.6) <= 0.08 && z >= PLAY.z0 + 1.2 && z <= PLAY.z1 - 1.2) col = WL.earthD;
      else {
        const p = patches.find(q => near(q.r, x, z, 0));
        if (p) col = p.seam != null && !near(p.r, x, z, -0.12) ? p.seam : p.col;
        else if (!near(PLAY, x, z, 0.4)) col = WL.earthD;
        else col = WL.earth;
      }
    } else col = 0x4e4a3e;
    w.set(X, -1, Z, col);
  }
}
// ------------------------------------------------------------------ the far ring: Cao Wei camp palisade, watchtowers, war tents, picket lines & crates (ZERO beached warships!)
function far(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const w = c.w, r = f.p.rnd, B = frame(w, 0, 0, 0);
  const wallZ = Math.min(PLAY.z0 - 5.2, SZ(-18.4));
  const Z0 = M(wallZ), X0 = M(Math.min(PLAY.x0 - 6, SX(-17))), X1 = M(Math.max(PLAY.x1 + 6, SX(17)));
  const northGates = (f.arena?.gates ?? []).filter(g => g.open && g.along === 'x');
  const inGate = (X: number) => northGates.some(g => Math.abs(X * CELL - g.x) < g.w / 2 + 0.9);
  for (let X = X0; X <= X1; X += 3) {
    if (inGate(X)) continue;
    const t = 34 + ((Math.abs(X) / 3) % 2 ? 2 : 0);
    B(X, -1, Z0, X + 1, t, Z0 + 2, ((Math.abs(X) / 3) % 3) ? 0x6a5038 : 0x54402c);
    B(X, t + 1, Z0 + 1, X + 1, t + 2, Z0 + 1, 0x84684a);
  }
  // timber watchtowers anchoring the far camp palisade
  for (const tx of [SX(-13), SX(0), SX(13)]) {
    if (northGates.some(g => Math.abs(tx - g.x) < 4.0)) continue;
    campWatchtower(frame(w, tx, wallZ - 0.8, 0), 0, 0, 56, lit(f.p));
  }
  // rows of Cao Wei war tents & officer banners behind the stockade
  for (let i = 0; i < 6; i++) {
    const x = SX(-14 + i * 5.6), z = wallZ - 3.2 - r(10 + i) * 1.6;
    if (northGates.some(g => Math.abs(x - g.x) < 2.8)) continue;
    tent(frame(w, x, z, 0), 14, 10, 24, { officer: i % 3 === 0, lit: lit(f.p) && r(20 + i) < 0.5 });
  }
  // cavalry picket rails & stacked supply crates behind the tents (authentic dry-land military camp!)
  for (let i = 0; i < 3; i++) {
    const px = SX(-11 + i * 11), pz = wallZ - 7.4 - (i % 2) * 1.2;
    const Pb = frame(w, px, pz, 0);
    picketLine(Pb, -28, 28, 0);
    for (let k = -1; k <= 1; k += 2) {
      Pb(k * 20 - 5, 0, -10, k * 20 + 5, 9, -2, WL.wood);
      Pb(k * 20 - 5, 5, -10, k * 20 + 5, 5, -2, WL.ironD);
    }
  }
  smoke(c, [SX(-6 + r(1) * 12), 2.4, wallZ - 4.5], { rate: 1.4, col: 0x4e4a46 });
  wulinDistantBackdrop(c, f, 'camp');
}
function dress(c: Ctx, f: { layout: Layout; p: Place; clear: Rect[]; arena?: ArenaPlan }) {
  const sd = f.p.seed, clear = (x: number, z: number) => f.clear.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  let n = 0, t = 0;
  while (n < 140 && t < 4000) {
    t++; const x = AREA.x0 - 3 + hash(t, sd, 41) * (AREA.x1 - AREA.x0 + 6), z = AREA.z0 - 3 + hash(t, sd, 42) * (AREA.z1 - AREA.z0 + 3);
    if (x > PLAY.x0 - 1 && x < PLAY.x1 + 1 && z > PLAY.z0 - 1 && z < PLAY.z1 + 1) continue; if (clear(x, z)) continue;
    const y = ground(c, x, z); if (y == null || y > 0.06) continue;
    c.cards.add('grass', x, z, { y, s: 0.28 + hash(t, 2, sd) * 0.2, tint: 0x8a8470 }); n++;
  }
  wulinEdgeDress(c, f);
  const emberRate = f.p.weather === 'embers' ? 2.4 : f.p.weather === 'storm' || f.p.weather === 'rain' ? 0.45 : 0.9;
  c.ambient({ kind: 'embers', color: 0xff8a3a, rate: emberRate, area: { x0: -14, z0: -18, x1: 14, z1: -8 } });
  c.ambient({ kind: 'dust', color: 0x9a9080, rate: 1.0 });
}

export const wlCamp: Locale = {
  id: 'wl_camp', name: '乌林辕门', theme: 'wulin',
  layouts: ['axis', 'offset', 'garden', 'pair'],
  landmarks: LANDMARKS, groups: GROUPS, filler: FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['clear', 'mist', 'storm', 'rain', 'embers'], noSnow: true, noLeaves: true,
  mood: { ...WL_MOOD, earth: [0x24201a, 0x28241e, 0x201c17] },
  floor, far, dress, infill: wulinInfill('camp'),
};
