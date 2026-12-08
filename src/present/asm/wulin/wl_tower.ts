// 第四关 · 锁江 · 督造高阁（wl_tower，wp/regB）：头目间。中央五层大楼船的顶层甲板：脚下是一大片整齐的甲板（比浮栈的旧板子新、
// 颜色深、钉排齐），甲板两侧船舷上架着床弩、竖着拍竿；后方是三层的督造阁（朱柱、直棂窗、一层层退台的瓦檐，阁里亮灯，案上摊着锻谱），
// 阁两侧是桅杆和帆；船舷外面的江上全是锁在一起的连环船，远处有几艘在烧。周黯放火后（r45_hook burn）甲板四周起火。
import type { Ctx } from '../../scenes/stage';
import { M, AREA, PLAY, SX, SZ } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import { voxX, voxY, voxZ } from '../../look/worldGrid';
import type { ArenaPlan } from '../arena';
import type { ShapePlan } from '../roomShape';
import type { Group, Landmark, Layout, Locale, Place, Rect } from '../types';
import { WL, WL_MOOD, river, WATER_MARK, frame, up, deckBoard, faceOf, flagpole, fireBasket, lantern, chainCoil, chainRun, hull, smoke, wp } from './wl_kit';
import { wulinInfill, wulinEdgeDress, wulinDistantBackdrop } from './wl_infill';
import { buildFlagshipVista, flagshipLayout } from './wl_flagship_vista';

const lit = (p: Place) => p.lamp > 0.3;
const lampLight = (c: Ctx, p: Place, at: [number, number, number], k = 1, d = 5) => { if (lit(p)) c.light(at, 0xffa050, 2.2 * p.lamp * k, d); };

/** 床弩: a great crossbow on a swivel post — the stock along local z, the double bow across, the windlass at the back, a bolt laid in */
function ballista(B: ReturnType<typeof frame>) {
  B(-4, 0, -4, 4, 2, 4, WL.ironD); B(-2, 3, -2, 2, 12, 2, WL.woodD);
  B(-2, 13, -18, 2, 15, 16, WL.wood); B(-1, 16, -16, 1, 16, 18, WL.woodL);
  for (const z of [10, 14]) { B(-22, 15, z, 22, 16, z + 1, WL.woodD); B(-23, 15, z - 2, -21, 16, z, WL.woodD); B(21, 15, z - 2, 23, 16, z, WL.woodD); }
  B(-21, 16, 9, 21, 16, 9, 0xd8d0b8); B(-1, 17, -14, 1, 17, 22, 0x6a5038); B(-2, 17, 23, 2, 18, 26, WL.ironL);
  B(-6, 12, -20, 6, 15, -18, WL.iron); for (const s of [-1, 1]) B(s * 7, 10, -20, s * 7, 17, -18, WL.woodD);
}
/** 拍竿: a tall boom on a pivot frame by the rail, its stone weight up, the arm standing — it swings down onto the deck in the fight */
function boomFrame(B: ReturnType<typeof frame>) {
  for (const s of [-1, 1]) B(s * 6, 0, -3, s * 6 + s, 30, 3, WL.woodD);
  B(-7, 28, -3, 7, 30, 3, WL.iron); B(-2, 30, -2, 2, 86, 2, WL.wood); B(-6, 80, -6, 6, 92, 6, 0x6e6a64); B(-6, 92, -6, 6, 92, 6, 0x8a867e);
  for (let y = 40; y < 80; y += 10) B(-3, y, -3, 3, y, 3, WL.ironD);
}

const LANDMARKS: Landmark[] = [
  { id: 'wl_duzao', name: '督造阁', foot: { w: 15, d: 6.6 }, tags: ['building', 'tall', 'light'], build(c, p) {
    // three storeys on the stern: a raised platform with steps, red columns, 直棂 windows lit from inside, three stepped roofs; the
    // supervisor's desk with the open 锻谱 in the doorway; masts and furled sails either side, 曹 standards on the corners
    const B = frame(c.w, p.x, p.z, 0), L = lit(p);
    B(-96, -1, -40, 96, 8, 30, WL.tar); B(-96, 8, -40, 96, 8, 30, WL.deckD); for (let x = -92; x <= 92; x += 8) B(x, 1, 30, x + 1, 7, 30, WL.ironD);
    B(-20, -1, 31, 20, 2, 38, WL.deckD); B(-20, 3, 31, 20, 5, 34, WL.deckD);
    let y = 9;
    for (const [hw, hd, H, i] of [[70, 28, 30, 0], [54, 22, 24, 1], [38, 16, 20, 2]] as const) {
      B(-hw, y, -hd - 6, hw, y + H, hd - 6, WL.wood); for (let yy = y + 5; yy < y + H; yy += 6) B(-hw, yy, hd - 6, hw, yy, hd - 6, WL.woodD);
      for (let x = -hw + 2; x <= hw - 2; x += Math.round(hw / 3)) B(x, y, hd - 5, x + 2, y + H, hd - 3, WL.red);
      for (let x = -hw + 10; x < hw - 10; x += 16) { B(x, y + 8, hd - 5, x + 8, y + H - 6, hd - 5, L ? 0xd89a50 : 0x1a1414, L ? 1 : 0); for (let u = x + 1; u < x + 8; u += 2) B(u, y + 8, hd - 4, u, y + H - 6, hd - 4, WL.woodD); }
      if (i === 0) { B(-10, y, hd - 6, 10, y + 22, hd - 6, L ? 0xc88a40 : 0x1a1414, L ? 1 : 0); B(-8, y, hd - 2, 8, y + 6, hd + 4, WL.woodD); B(-6, y + 7, hd - 1, 6, y + 7, hd + 3, WL.paper); B(-1, y + 7, hd - 1, 1, y + 7, hd + 3, WL.woodD); }
      y += H;
      B(-hw - 8, y + 1, -hd - 14, hw + 8, y + 3, hd + 2, 0x3a3c42); B(-hw - 4, y + 4, -hd - 10, hw + 4, y + 5, hd - 2, 0x4c4e55); B(-hw - 8, y + 1, hd + 2, hw + 8, y + 1, hd + 2, 0x26282c);
      y += 6;
    }
    B(-30, y, -12, 30, y + 3, -4, 0x3a3c42); B(-34, y, -13, -28, y + 7, -3, 0x3a3c42); B(28, y, -13, 34, y + 7, -3, 0x3a3c42);
    const U = up(B, 9);
    for (const s of [-1, 1]) {
      flagpole(up(frame(c.w, p.x + s * 6.4, p.z + 1.4, 0), 9), 0, 0, 65, { len: 26, wd: 14 });
      const f = lantern(U, s * 74, 26, 32, L);
      lampLight(c, p, wp(p.x, p.z, 0, f[0], f[1] + 9, f[2]), 1.0, 6);
    }
    if (L) { lampLight(c, p, wp(p.x, p.z, 0, 0, 30, 24), 1.3, 8); lampLight(c, p, wp(p.x, p.z, 0, 0, 70, 12), 0.8, 7); }
  } },
];

const GROUPS: Group[] = [
  { id: 'wl_ballista', name: '床弩', tags: ['weapon'], foot: { w: 3.2, d: 3.2 }, h: 1.8, kinds: ['wing', 'back'], size: 'M', weight: 1.5, max: 2, build(c, p) {
    const B = frame(c.w, p.x, p.z, faceOf(p.s || 1)); ballista(B);
    for (let i = 0; i < 3; i++) B(10, i * 2, -16 + i * 3, 14, i * 2 + 1, 16 - i * 3, WL.woodL);
  } },
  { id: 'wl_boom', name: '拍竿', tags: ['tall', 'weapon'], foot: { w: 1.6, d: 1.6 }, h: 6.6, kinds: ['wing', 'corner'], size: 'M', max: 2, build(c, p) { boomFrame(frame(c.w, p.x, p.z, faceOf(p.s || 1))); } },
  { id: 'wl_mast', name: '桅帆', tags: ['tall', 'cloth'], foot: { w: 2.2, d: 2.2 }, h: 7.0, kinds: ['wing', 'corner', 'back'], size: 'M', build(c, p) {
    // a mast stepped in an iron-banded box, the yard across, the matting sail furled in bands; the halyard straight down the mast
    const B = frame(c.w, p.x, p.z, faceOf(p.s || 1));
    B(-6, 0, -6, 6, 6, 6, WL.wood); B(-6, 3, -6, 6, 3, 6, WL.ironD); B(-2, 7, -2, 2, 96, 2, WL.woodD);
    B(-2, 86, -26, 2, 88, 26, WL.woodD); for (let y = 66; y < 86; y += 5) B(-3, y, -24, 3, y + 3, 24, y % 10 ? WL.canvas : WL.canvasD);
    B(3, 7, 0, 3, 65, 0, WL.rope);
  } },
  { id: 'wl_store2', name: '铁索盘', tags: ['stores'], foot: { w: 2.6, d: 2.6 }, h: 1.0, kinds: ['wing', 'back', 'corner'], size: 'M', build(c, p) {
    const B = frame(c.w, p.x, p.z, 0); chainCoil(B, -8, -6, 0, 9); chainCoil(B, 10, 8, 0, 7); B(-16, 0, 10, -4, 6, 18, WL.wood); B(-16, 6, 10, -4, 6, 18, WL.woodL);
  } },
  { id: 'wl_brazier', name: '火盆', tags: ['fire', 'light'], foot: { w: 1.2, d: 1.2 }, h: 1.3, kinds: ['wing', 'back'], size: 'S', weight: 1.4, max: 4, build(c, p) {
    const B = frame(c.w, p.x, p.z, 0), on = lit(p) || p.rnd(1) < 0.5, f = fireBasket(B, 0, 0, 12, on); if (on) c.light(wp(p.x, p.z, 0, f[0], f[1] + 2, f[2]), 0xff8a3a, 2.4 * Math.max(0.7, p.lamp), 5);
  } },
];
const FILLER: Group[] = [
  { id: 'wl_bolts', name: '弩箭', tags: ['small'], foot: { w: 1.2, d: 0.8 }, h: 0.4, kinds: ['wing'], size: 'S', max: 5, build(c, p) { const B = frame(c.w, p.x, p.z, 0); for (let i = 0; i < 3; i++) B(-8, i, -3 + i * 2, 8, i, -2 + i * 2, 0x6a5038); B(-9, 0, -4, -8, 2, 3, WL.iron); } },
];

/** the deck: trimmed cleanly to PLAY on shaped rooms (like wl_flagship) so perimeter `~` cells open seamlessly onto the Yangtze river! */
function deckRect(shape?: ShapePlan): Rect {
  if (shape) return { x0: PLAY.x0, x1: PLAY.x1, z0: PLAY.z0 - 1.4, z1: PLAY.z1 };
  return { x0: PLAY.x0 - 5.6, x1: PLAY.x1 + 5.6, z0: SZ(-14), z1: PLAY.z1 + 2.8 };
}
function floor(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const w = c.w, sh = f.arena?.shape, d = deckRect(sh);
  if (sh?.fixed?.id === 'wl_flagship') {
    const L = flagshipLayout(sh.box);
    // Two distinct chained ship decks derived strictly from sh.box (0.00m seam alignment!):
    //  - Main Flagship permanent stern (rows 9..17): cold moonlit wet oiled-wood planks with crimson center runner
    //  - East Chained Warship (rows 1..17 + exit aprons): warmer weathered timber planks so the second ship reads unmistakably!
    //  - Collapsible bow (rows 1..8) stays open river underneath; FlagshipSetpiece covers it in Phase 1 & sinks it in Phase 2!
    for (let X = M(sh.box.x0); X < M(sh.box.x1); X++) for (let Z = M(sh.box.z0); Z < M(sh.box.z1); Z++) {
      const x = (X + 0.5) * CELL, z = (Z + 0.5) * CELL;
      const onMain = x >= L.mainX0 && x <= L.mainX1 && z >= L.sternZ0 && z <= L.sternZ1;
      const onEast = (x >= L.eastX0 && x <= L.eastX1 && z >= L.eastZ0 && z <= L.eastZ1)
        || (x >= L.exitNX0 && x <= L.exitNX1 && z >= L.exitNZ0 && z < L.exitNZ1)
        || (x > L.eastX1 && x <= L.exitEX1 && z >= L.exitEZ0 && z <= L.exitEZ1);
      if (!onMain && !onEast) { w.set(X, -1, Z, WATER_MARK); continue; }
      if (onMain) {
        const mx = Math.abs(x - L.mainCX);
        const edge = x < L.mainX0 + 0.5 || x > L.mainX1 - 0.5 || z > L.sternZ1 - 0.5;
        const runner = mx >= 2.1 && mx <= 2.38 && z > L.sternZ0 && z < L.sternZ1 - 1.2;
        const rib = ((Z % 48) + 48) % 48 <= 1 && mx < 9.8 && z > L.sternZ0 + 0.2 && z < L.sternZ1 - 0.8;
        // Orthogonal warm lantern light pools around deck braziers & main watchtower mast lantern!
        const warmPool = (Math.abs(x - (L.mainX0 + 1.8)) < 2.2 && Math.abs(z - (L.sternZ1 - 1.8)) < 2.2)
          || (Math.abs(x - (L.mainX1 - 1.8)) < 2.2 && Math.abs(z - (L.sternZ1 - 1.8)) < 2.2)
          || (Math.abs(x - (L.mastX + 1.6)) < 2.6 && Math.abs(z - L.mastZ) < 2.6);
        const body = warmPool ? 0x8e6b46 : (mx < 2.1 ? 0x765a44 : 0x664d3b);
        const seam = warmPool ? 0x4c3724 : 0x32241b;
        w.set(X, -1, Z, edge ? WL.tar : runner ? WL.red : rib ? 0x2a1f18 : deckBoard(Z, X, 52, body, seam));
      } else {
        const edge = x < L.eastX0 + 0.48 || (x > L.eastX1 - 0.48 && !(z >= L.exitEZ0 && z <= L.exitEZ1))
          || z > L.eastZ1 - 0.48 || (z < L.eastZ0 + 0.48 && !(x >= L.exitNX0 && x <= L.exitNX1));
        const rib = ((Z % 42) + 42) % 42 <= 1 && x > L.eastX0 + 0.7 && x < L.eastX1 - 0.7 && z > L.eastZ0 + 0.8 && z < L.eastZ1 - 0.8;
        const warmPool = (Math.abs(x - (L.eastX1 - 1.8)) < 2.2 && (Math.abs(z - (L.eastZ0 + 1.8)) < 2.2 || Math.abs(z - (L.eastZ1 - 1.8)) < 2.2))
          || (Math.abs(x - L.eastMastX) < 2.6 && Math.abs(z - L.eastMastZ) < 2.6);
        const body = warmPool ? 0x94734d : 0x725b46;
        const seam = warmPool ? 0x4e3a26 : 0x362a20;
        w.set(X, -1, Z, edge ? WL.tar : rib ? 0x2c221b : deckBoard(Z, X, 44, body, seam));
      }
    }
    return;
  }
  for (let X = M(AREA.x0 - 6); X <= M(AREA.x1 + 6); X++) for (let Z = M(AREA.z0 - 8); Z <= M(AREA.z1 + 4); Z++) {
    const x = (X + 0.5) * CELL, z = (Z + 0.5) * CELL;
    if (x < d.x0 || x > d.x1 || z < d.z0 || z > d.z1) { w.set(X, -1, Z, WATER_MARK); continue; }
    // 11-18 (用户：「不许逐格随机碎点」): 框着较暗的船舷，整段新桐油木横铺，通往楼阁的中央带朱漆镶边御道与横向船肋压条。
    const ax = Math.abs(x);
    const body = z < PLAY.z0 + 2.4 || ax > PLAY.x1 - 2.7 ? WL.oilD : ax < 2.2 ? WL.oilL : WL.oil;
    const edge = x < d.x0 + 0.5 || x > d.x1 - 0.5 || z > d.z1 - 0.5;
    const runnerTrim = ax >= 2.2 && ax <= 2.45 && z > PLAY.z0 + 1.5 && z < PLAY.z1 - 1.5;
    const crossRib = ((Z % 48) + 48) % 48 <= 1 && ax < PLAY.x1 - 1.2 && z > PLAY.z0 + 1.2 && z < PLAY.z1 - 1.2;
    w.set(X, -1, Z, edge ? WL.tar : runnerTrim ? WL.redD : crossRib ? WL.tar : deckBoard(Z, X, 52, body, 0x66472e));
  }
  // On non-shaped procedural tower stages, build the flagship's outer tarred/red strakes down into the -14 river bed
  if (!sh) {
    const B = frame(w, 0, 0, 0), X0 = M(d.x0), X1 = M(d.x1), Z1 = M(d.z1);
    for (let i = 0; i < 4; i++) {
      const y = -2 - i * 3, col = i === 0 ? WL.red : i % 2 ? WL.tar : WL.tarL;
      B(X0 - 1 - i, y - 2, M(d.z0), X0 - 1 - i, y, Z1 + i, col);
      B(X1 + 1 + i, y - 2, M(d.z0), X1 + 1 + i, y, Z1 + i, col);
      B(X0 - i, y - 2, Z1 + 1 + i, X1 + i, y, Z1 + 1 + i, col);
    }
  }
}

/** Imposing twin-mast flagship stern command rig flanking the north stern of wl_flagship (strictly clear of the central north exit!) */
function flagshipSternMast(c: Ctx, x: number, z: number, side: -1 | 1, on: boolean) {
  const B = frame(c.w, x, z, 0);
  // heavy tarred stern timber tower footing rooted down to the -14 riverbed
  B(-18, -14, -14, 18, 6, 14, WL.tar);
  B(-18, 4, -14, 18, 6, 14, WL.red);
  B(-17, 7, -13, 17, 7, 13, WL.oilD);
  // armored crimson stern parapet & iron-banded mast partner
  B(-16, 8, 12, 16, 15, 13, WL.redD);
  B(-16, 15, 12, 16, 16, 13, WL.woodL);
  B(-7, 8, -7, 7, 16, 7, WL.tar);
  B(-7, 12, -7, 7, 13, 7, WL.iron);
  // soaring main flagship mast & cross-yard banner spar (reaching y = 114 ≈ 8m!)
  B(-3, 17, -3, 3, 114, 3, WL.woodD);
  for (let y = 26; y < 108; y += 14) B(-3, y, -3, 3, y + 1, 3, WL.iron);
  // wide horizontal cross-yard & ribbed crimson-striped Cao flagship sail
  B(-30, 98, 2, 30, 101, 5, WL.woodD);
  B(-28, 42, 2, 28, 44, 5, WL.woodD);
  for (let y = 45; y < 98; y++) {
    const batten = (y - 45) % 8 === 0;
    const stripe = y >= 66 && y <= 76;
    B(-26, y, 3, 26, y, 4, batten ? WL.woodD : stripe ? WL.red : ((y - 45) % 16 < 8 ? WL.canvas : WL.canvasD));
  }
  // twin vertical battle banners hanging from the yardarm ends
  for (const s of [-1, 1]) {
    const bx = s * 28;
    B(bx - 2, 62, 4, bx + 2, 97, 5, WL.red);
    B(bx - 2, 62, 4, bx + 2, 63, 5, WL.black);
    B(bx - 1, 74, 5, bx + 1, 86, 5, WL.white);
  }
  // crowning crimson swallowtail admiral pennant streaming outward
  const dir = side;
  const px0 = dir > 0 ? 4 : -26, px1 = dir > 0 ? 26 : -4;
  B(px0, 104, 0, px1, 112, 1, WL.red);
  B(px0, 104, 0, px1, 104, 1, WL.black);
  // glowing stern signal brazier sitting cleanly on the y = 7 deck
  const fb = fireBasket(up(B, 8), -side * 12, 8, 8, on);
  if (on) c.light(wp(x, z, 0, fb[0], fb[1] + 8, fb[2]), 0xff8a36, 2.2, 8);
}

function far(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const r = f.p.rnd, w = c.w, sh = f.arena?.shape;
  // Bespoke 360° Yangtze Chibi Chained-Fleet Vista + Low Crimson/Tar Gunwale Rails for wl_flagship Boss Arena!
  if (sh?.fixed?.id === 'wl_flagship') {
    // Carve WATER_MARK cells cleanly (no stone bed; deep Yangtze river sits at y = -2.2m in buildFlagshipVista!)
    for (const [k, v] of w.cells) {
      if (v.c !== WATER_MARK || voxY(k) !== -1) continue;
      w.set(voxX(k), -1, voxZ(k), null);
    }
    // Build low ship gunwale rails (低舷栏, West rail kept extra low max y = 4 => 0.28m so combat cam looks straight onto dark river water!)
    const railX = (wx0: number, wx1: number, wz: number) => {
      const X0 = M(wx0), X1 = M(wx1), Z = M(wz);
      w.box(X0, 0, Z - 1, X1, 2, Z + 1, WL.tar);
      w.box(X0, 3, Z - 1, X1, 4, Z + 1, WL.red);
      w.box(X0, 5, Z - 1, X1, 5, Z + 1, WL.woodL);
      for (let x = X0 + 4; x <= X1 - 4; x += 24) {
        w.box(x - 1, 0, Z - 1, x + 1, 6, Z + 1, WL.tar);
        w.box(x - 1, 7, Z - 1, x + 1, 7, Z + 1, WL.ironL);
      }
    };
    const railZ = (wx: number, wz0: number, wz1: number, extraLow = false) => {
      const X = M(wx), Z0 = M(wz0), Z1 = M(wz1);
      w.box(X - 1, 0, Z0, X + 1, extraLow ? 1 : 2, Z1, WL.tar);
      w.box(X - 1, extraLow ? 2 : 3, Z0, X + 1, extraLow ? 3 : 4, Z1, WL.red);
      w.box(X - 1, extraLow ? 4 : 5, Z0, X + 1, extraLow ? 4 : 5, Z1, WL.woodL);
      for (let z = Z0 + 4; z <= Z1 - 4; z += 24) {
        w.box(X - 1, 0, z - 1, X + 1, extraLow ? 5 : 6, z + 1, WL.tar);
        w.box(X - 1, extraLow ? 6 : 7, z - 1, X + 1, extraLow ? 6 : 7, z + 1, WL.ironL);
      }
    };
    const L = flagshipLayout(sh.box);
    // Main Flagship permanent stern gunwales (extra-low West rail reveals the dark Yangtze water & port warships clearly!)
    railZ(L.mainX0, L.sternZ0, L.sternZ1, true);
    railX(L.mainX0, L.mainX1, L.sternZ1);
    // East Chained Warship permanent gunwales (East with gap for row-10 exit, South, North prow flanking back exit, West north of stern)
    railZ(L.eastX1, L.eastZ0, L.exitEZ0 - 0.35);
    railZ(L.eastX1, L.exitEZ1 + 0.35, L.eastZ1);
    railX(L.eastX0, L.eastX1, L.eastZ1);
    railX(L.exitNX1 + 0.1, L.eastX1, L.eastZ0);
    railZ(L.eastX0, L.eastZ0, L.sternZ0 - 0.25);
    // Corner iron deck braziers on the permanent decks
    for (const [bx, bz] of [[L.mainX0 + 1.8, L.sternZ1 - 1.8], [L.mainX1 - 1.8, L.sternZ1 - 1.8], [L.eastX1 - 1.8, L.eastZ0 + 1.8], [L.eastX1 - 1.8, L.eastZ1 - 1.8]] as const) {
      fireBasket(frame(w, bx, bz), 0, 0, 9, true);
    }
    buildFlagshipVista(c, f.p.seed, sh.box);
    return;
  }
  // 1) Completely remove the -0.14m earth plane so the Yangtze river is never covered!
  c.earthHole?.(-70, -70, 70, 70);
  // carve all WATER_MARK cells to -14 riverbed
  for (const [k, v] of w.cells) {
    if (v.c !== WATER_MARK) continue;
    if (voxY(k) !== -1) continue;
    const X = voxX(k), Z = voxZ(k);
    w.set(X, -1, Z, null);
    w.set(X, -14, Z, WL.bed);
  }
  // ONE continuous dark Yangtze river across the entire 140×140 stage at -0.575m (seamless with shapeBuild's -0.56m pits!)
  river(c, -70, -70, 70, 70, -0.575);

  // 2) On shaped flagship rooms (wl_flagship): dissolve outer grey stone pit rims into open river & clad inner pit edges as red/tar hull strakes!
  if (sh) {
    const b = sh.box;
    const clearStrip = (X0: number, X1: number, Z0: number, Z1: number) => {
      for (let X = X0; X <= X1; X++) for (let Z = Z0; Z <= Z1; Z++) {
        if (w.has(X, 0, Z)) continue;
        for (let y = -12; y <= -1; y++) w.set(X, y, Z, null);
      }
    };
    const hullClad = (X0: number, X1: number, Z0: number, Z1: number) => {
      for (let X = X0; X <= X1; X++) for (let Z = Z0; Z <= Z1; Z++) {
        if (w.has(X, 0, Z)) continue;
        w.set(X, -1, Z, WL.tar);
        for (let y = -3; y <= -2; y++) w.set(X, y, Z, WL.red);
        for (let y = -13; y <= -4; y++) w.set(X, y, Z, ((y + 20) % 4 < 2) ? WL.tar : WL.tarL);
      }
    };
    for (const p of sh.pits) {
      if (p.kind !== 'water') continue;
      const X0 = M(p.x0), X1 = M(p.x1) - 1, Z0 = M(p.z0), Z1 = M(p.z1) - 1;
      if (p.x0 <= b.x0 + 0.1) { clearStrip(X0, X0 + 1, Z0, Z1); hullClad(X1 - 1, X1, Z0, Z1); }
      if (p.x1 >= b.x1 - 0.1) { clearStrip(X1 - 1, X1, Z0, Z1); hullClad(X0, X0 + 1, Z0, Z1); }
      if (p.z1 >= b.z1 - 0.1) { clearStrip(X0, X1, Z1 - 1, Z1); hullClad(X0, X1, Z0, Z0 + 1); }
      if (p.z0 <= b.z0 + 0.1) { clearStrip(X0, X1, Z0, Z0 + 1); hullClad(X0, X1, Z1 - 1, Z1); }
    }
  }

  const drawn = f.layout.drawn;
  const blocksSide = (side: 'left' | 'right', z: number) => {
    const ex = drawn?.[side];
    return !!ex && Math.abs(z - ex.z) < 4.5;
  };
  const blocksBack = (x: number) => {
    const ex = drawn?.back;
    return !!ex && Math.abs(x - ex.x) < 4.8;
  };

  // 3) Enrich wl_flagship with imposing twin north stern masts/banner-spars (framing the north exit without ever blocking it!)
  if (sh?.fixed?.id === 'wl_flagship') {
    const sternZ = PLAY.z0 - 3.6;
    for (const side of [-1, 1] as const) {
      flagshipSternMast(c, side * 7.6, sternZ, side, lit(f.p));
    }
  }

  // 4) The 13 surrounding chained warships seated realistically IN the Yangtze river (yOff: -8, keel down to -14) BELOW our flagship deck!
  const ships: Array<[number, number, number, boolean]> = [];
  const zSpan = PLAY.z1 - PLAY.z0;
  for (const s of [-1, 1]) {
    const sideName = s < 0 ? 'left' : 'right';
    for (let i = 0; i < 4; i++) {
      const z = sh ? PLAY.z0 + 3.0 + i * ((zSpan - 8.5) / 3) : SZ(-12 + i * 5.2);
      if (blocksSide(sideName, z)) continue;
      ships.push([s * (PLAY.x1 + 8.5), z, s > 0 ? 1 : 3, r(500 + ships.length) < 0.5]);
    }
  }
  const northShipZ = Math.min(PLAY.z0 - 9.2, SZ(-21));
  for (let i = 0; i < 5; i++) {
    const x = SX(-14 + i * 7);
    if (blocksBack(x) && northShipZ > PLAY.z0 - 12.5) continue;
    ships.push([x, northShipZ - (i % 2) * 1.8, 0, r(510 + i) < 0.5]);
  }
  // Additional burning river fire-ships (蒙冲火船) drifting on the outer flanks of wl_flagship (clear of exits & south camera!)
  if (sh?.fixed?.id === 'wl_flagship') {
    for (const s of [-1, 1]) {
      const sideName = s < 0 ? 'left' : 'right';
      for (const zf of [PLAY.z0 + 4.5, PLAY.z0 + zSpan * 0.52]) {
        if (blocksSide(sideName, zf)) continue;
        ships.push([s * (PLAY.x1 + 15.2), zf, s > 0 ? 1 : 3, true]);
      }
    }
  }
  let fireLights = 0;
  const maxFireLights = sh?.fixed?.id === 'wl_flagship' ? 1 : 2;
  ships.forEach(([x, z, rr, burning], i) => {
    const q = hull(c, x, z, rr, { L: rr ? 94 : 118, burning, tall: 12 + Math.floor(r(520 + i) * 6), yOff: -8 });
    if (burning) {
      for (const l of q.lights) { if (fireLights >= maxFireLights) break; c.light(l, 0xff7a2a, 2.6, 10); fireLights++; }
      smoke(c, [x, 2.0, z], { rate: 2.4, col: 0x3a3430 });
    }
  });

  // 5) Fixed chainRun orientation (r = 3 maps local +x to world +z!) & transverse mooring chains linking the fleet across the river
  const zA = sh ? PLAY.z0 + 2.5 : SZ(-12);
  const zB = sh ? PLAY.z1 - 4.5 : SZ(5);
  for (const s of [-1, 1]) {
    const sideName = s < 0 ? 'left' : 'right';
    const ex = drawn?.[sideName];
    const cx = s * (PLAY.x1 + 5.2);
    if (ex && ex.z > zA && ex.z < zB) {
      if (ex.z - 3.2 > zA) chainRun(frame(w, cx, 0, 3), M(zA), M(ex.z - 3.2), 0, -4);
      if (zB > ex.z + 3.2) chainRun(frame(w, cx, 0, 3), M(ex.z + 3.2), M(zB), 0, -4);
    } else {
      chainRun(frame(w, cx, 0, 3), M(zA), M(zB), 0, -4);
    }
    // transverse iron mooring chains bridging flagship hull <-> flanking chained warships
    for (let i = 0; i < 3; i++) {
      const tz = zA + 2 + i * ((zB - zA - 4) / 2);
      if (blocksSide(sideName, tz)) continue;
      const xIn = s * (PLAY.x1 - (sh ? 1.8 : 0));
      const xOut = s * (PLAY.x1 + 7.2);
      chainRun(frame(w, 0, tz, 0), M(Math.min(xIn, xOut)), M(Math.max(xIn, xOut)), 0, -5);
    }
  }
  wulinDistantBackdrop(c, f, 'tower');
}
function dress(c: Ctx, f: { layout: Layout; p: Place; clear: Rect[]; arena?: ArenaPlan }) {
  if (f.arena?.shape?.fixed?.id !== 'wl_flagship') wulinEdgeDress(c, f);
  const emberRate = f.p.weather === 'embers' ? 4.2 : f.p.weather === 'storm' || f.p.weather === 'rain' ? 1.2 : 2.4;
  c.ambient({ kind: 'embers', color: 0xff8a3a, rate: emberRate, area: { x0: -18, z0: -22, x1: 18, z1: 8 } });
  c.ambient({ kind: 'dust', color: 0x6a5e56, rate: 0.8 });
}

export const wlTower: Locale = {
  id: 'wl_tower', name: '督造高阁', theme: 'wulin',
  layouts: ['axis', 'garden'],
  landmarks: LANDMARKS, groups: GROUPS, filler: FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['clear', 'mist', 'storm', 'rain', 'embers'], noSnow: true, noLeaves: true,
  mood: { ...WL_MOOD, skyHor: 0x7e3420, skyDiscCol: [1.0, 0.48, 0.24], mist: 0x6a3c2c },
  floor, far, dress, infill: wulinInfill('tower'),
};
