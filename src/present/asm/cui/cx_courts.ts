// 第五关 · 许都雪 · 覆雪前庭（cx_court）：前庭走中轴，石坪两边留雪，汉魏平直深出檐规制。
// 配齐正堂与红梅书阁地标、厢房/雪亭/太湖石红梅/照壁/雪竹/低石灯/青石莲缸组，彻底移除挡镜头南门楼，照壁避让所有北出口与 # 建筑。
import type { Ctx } from '../../scenes/stage';
import { M, PLAY, SX, SZ } from '../../scenes/props';
import type { ArenaPlan } from '../arena';
import type { Group, Landmark, Layout, Locale, Place } from '../types';
import { CX, CX_NIGHT, bamboo, column, faceOf, frame, gardenWall, orient, paintFloor, roofK, up, wp } from './cx_kit';
import { moodFor } from '../sky';
import { edgeZones } from '../groundZones';
import { cuiInfill, cuiEdgeDress, cuiDistantBackdrop, manorRoof, lushPlumTree, taihuRock, manorWindow, eaveLantern } from './cx_infill';

const lit = (p: Place) => p.lamp > 0.3;

/** Check whether any solid voxel exists in a local world-metre box at mid height (prevents overlapping landmarks/groups/# infill) */
function areaClear(w: Ctx['w'], x0: number, z0: number, x1: number, z1: number, yCheck = 12) {
  const X0 = M(x0), X1 = M(x1), Z0 = M(z0), Z1 = M(z1);
  for (let x = X0; x <= X1; x += 6) for (let z = Z0; z <= Z1; z += 6) {
    if (w.has(x, yCheck, z) || w.has(x, 6, z)) return false;
  }
  return true;
}

// ------------------------------------------------------------------ landmarks (back centre, Han-Wei Cui Manor)
const LANDMARKS: Landmark[] = [
  { id: 'cx_mainhall', name: '崔府正堂', foot: { w: 14.4, d: 5.8 }, tags: ['building', 'tall', 'light'], build(c, p) {
    const B = frame(c.w, p.x, p.z, 0), L = lit(p);
    const hw = 92, hd = 32, H1 = 38;
    // substantial Han-Wei dressed-granite plinth + central entrance stairs
    B(-hw, 0, -hd, hw, 3, hd, CX.brickD); B(-hw, 4, -hd, hw, 5, hd, CX.stoneD); B(-hw, 6, -hd, hw, 6, hd, CX.stone);
    B(-22, 0, hd + 1, 22, 4, hd + 4, CX.stoneD); B(-22, 0, hd + 5, 22, 2, hd + 7, CX.stone);
    // whitewashed plaster hall + crimson timber colonnade + double dark timber doors + candlelit lattice windows
    B(-hw + 2, 7, -hd + 2, hw - 2, H1, hd - 2, CX.plaster);
    B(-hw + 2, 7, -hd + 2, hw - 2, 9, hd - 2, CX.plasterD);
    for (let x = -hw + 4; x <= hw - 4; x += 26) B(x, 7, hd - 2, x + 2, H1, hd, CX.red);
    B(-hw + 2, H1 - 2, hd - 2, hw - 2, H1, hd, CX.woodD);
    B(-16, 7, hd - 2, 16, 28, hd - 1, CX.woodD); B(-13, 8, hd - 1, -1, 26, hd - 1, CX.redD); B(1, 8, hd - 1, 13, 26, hd - 1, CX.redD);
    for (const wx of [-68, -38, 38, 68]) manorWindow(B, wx, 15, 27, hd - 2);
    for (const lx of [-76, -24, 24, 76]) eaveLantern(B, lx, H1 - 8, hd + 2);
    const r1 = manorRoof(B, -hw - 4, hw + 4, -hd - 4, hd + 5, H1 + 1, 2, 4);
    // 2nd-storey recessed clerestory with flat Han-Wei tile roof
    const hw2 = 58, y2 = r1 - 2, H2 = 20;
    B(-hw2, y2, -hd + 8, hw2, y2 + H2, hd - 10, CX.plaster);
    for (let x = -hw2; x <= hw2; x += 24) B(x, y2, hd - 11, x + 2, y2 + H2, hd - 9, CX.red);
    B(-hw2 - 2, y2 + 1, hd - 9, hw2 + 2, y2 + 4, hd - 7, CX.red);
    for (const wx of [-32, 0, 32]) manorWindow(B, wx, y2 + 6, y2 + 15, hd - 10);
    manorRoof(B, -hw2 - 6, hw2 + 6, -hd + 4, hd - 4, y2 + H2 + 1, 2, 4);
    if (L) c.light(wp(p.x, p.z, 0, 0, 26, hd + 10), 0xffb878, 2.4, 8);
  } },
  { id: 'cx_plumcourt', name: '红梅书阁', foot: { w: 13.8, d: 5.6 }, tags: ['building', 'tree', 'light'], build(c, p) {
    const B = frame(c.w, p.x, p.z, 0), L = lit(p);
    // central Han-Wei study hall flanked by granite screen walls, Taihu rocks & blossoming winter plum trees!
    B(-52, 0, -28, 52, 4, 24, CX.brickD); B(-52, 5, -28, 52, 5, 24, CX.stone);
    B(-50, 6, -26, 50, 34, 22, CX.plaster);
    for (let x = -48; x <= 48; x += 24) B(x, 6, 21, x + 2, 34, 23, CX.red);
    for (const wx of [-26, 0, 26]) manorWindow(B, wx, 14, 25, 22);
    for (const lx of [-38, 38]) eaveLantern(B, lx, 27, 25);
    const r1 = manorRoof(B, -56, 56, -32, 28, 35, 2, 4);
    B(-32, r1 - 2, -18, 32, r1 + 16, 14, CX.plaster);
    manorWindow(B, 0, r1 + 3, r1 + 12, 14);
    manorRoof(B, -38, 38, -22, 18, r1 + 17, 2, 3);
    // Flanking courtyard snow beds + Taihu rockeries + gnarled crimson winter plum trees (all grounded cleanly!)
    for (const s of [-1, 1]) {
      const gx = s * 74;
      B(gx - 18, 0, -24, gx + 18, 3, 24, CX.stoneD);
      B(gx - 17, 3, -23, gx + 17, 3, 23, CX.snow);
      B(gx - 18, 4, -24, gx + 18, 22, -20, CX.plaster);
      roofK(B, gx - 20, gx + 20, -26, -18, 23, 1);
      taihuRock(B, gx - s * 5, 4, -4, 0.85);
      lushPlumTree(B, gx + s * 6, 4, 6, 38, p.seed + (s > 0 ? 13 : 7));
    }
    if (L) c.light(wp(p.x, p.z, 0, 0, 24, 30), 0xffb878, 2.2, 7.5);
  } },
];

// ------------------------------------------------------------------ groups (wings, back & corners: Han-Wei side porches, plum pavilions, rockeries, low lanterns)
const GROUPS: Group[] = [
  { id: 'cx_sideporch', name: '重檐厢房', tags: ['building', 'light'], foot: { w: 4.0, d: 4.2 }, h: 4.2, kinds: ['wing', 'back', 'corner'], size: 'L', weight: 1.5, max: 2, build(c, p) {
    const r = orient(p), B = frame(c.w, p.x, p.z, r);
    B(-24, 0, -20, 24, 3, 20, CX.brickD); B(-24, 4, -20, 24, 4, 20, CX.stone);
    B(-22, 5, -18, 22, 32, 16, CX.plaster);
    for (const x of [-22, -7, 7, 20]) B(x, 5, 15, x + 2, 32, 17, CX.red);
    B(-22, 30, 15, 22, 32, 17, CX.woodD);
    manorWindow(B, 0, 13, 24, 16);
    eaveLantern(B, -14, 24, 19); eaveLantern(B, 14, 24, 19);
    manorRoof(B, -27, 27, -23, 21, 33, 2, 3);
    if (lit(p)) c.light(wp(p.x, p.z, r, 0, 22, 22), 0xffb878, 1.8, 5.5);
  } },
  { id: 'cx_plumpav', name: '赏梅雪亭', tags: ['pavilion', 'light'], foot: { w: 3.8, d: 3.8 }, h: 4.0, kinds: ['wing', 'back', 'corner'], size: 'L', weight: 1.4, max: 2, build(c, p) {
    const r = orient(p), B = frame(c.w, p.x, p.z, r);
    B(-22, 0, -22, 22, 3, 22, CX.brickD); B(-22, 4, -22, 22, 4, 22, CX.stone);
    const U = up(B, 5);
    for (const a of [-16, 14]) for (const b of [-16, 14]) column(U, a, b, 26);
    B(-16, 5, -16, 16, 10, -15, CX.red); B(-16, 5, -16, -15, 10, 14, CX.red); B(15, 5, -16, 16, 10, 14, CX.red);
    const r1 = manorRoof(B, -24, 24, -24, 24, 34, 2, 3);
    manorRoof(B, -13, 13, -13, 13, r1 - 1, 2, 3);
    eaveLantern(B, 0, 25, 16);
  } },
  { id: 'cx_rockgarden', name: '太湖石梅景', tags: ['tree', 'garden'], foot: { w: 3.0, d: 3.0 }, h: 3.6, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.4, max: 2, build(c, p) {
    const B = frame(c.w, p.x, p.z, orient(p));
    B(-18, 0, -18, 18, 2, 18, CX.stoneD); B(-17, 3, -17, 17, 3, 17, CX.snow);
    taihuRock(B, -6, 4, -2, 0.8);
    lushPlumTree(B, 7, 4, 2, 34, p.seed + 11);
  } },
  { id: 'cx_screenwall', name: '青石照壁', tags: ['wall', 'stone'], foot: { w: 2.8, d: 2.8 }, h: 2.6, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.2, max: 2, build(c, p) {
    const B = frame(c.w, p.x, p.z, orient(p));
    B(-18, 0, -5, 18, 3, 5, CX.stoneD);
    B(-16, 4, -3, 16, 26, 3, CX.plaster);
    B(-12, 8, 4, 12, 22, 4, CX.plasterD);
    B(-6, 11, 5, 6, 19, 5, CX.jade);
    roofK(B, -20, 20, -6, 6, 27, 2);
    B(-18, 34, -2, 18, 34, 2, CX.snow);
  } },
  { id: 'cx_bambooclump', name: '寒竹石灯', tags: ['tree', 'garden'], foot: { w: 2.6, d: 2.6 }, h: 3.6, kinds: ['wing', 'back', 'corner'], size: 'M', weight: 1.3, max: 2, build(c, p) {
    const r = orient(p), B = frame(c.w, p.x, p.z, r);
    B(-15, 0, -14, 15, 2, 14, CX.stoneD); B(-14, 3, -13, 14, 3, 13, CX.snow);
    bamboo(up(B, 4), -12, 6, -4, 38, p.seed + 3);
    // small stone garden lantern beside the bamboo
    B(7, 4, 3, 13, 5, 9, CX.stoneD); B(9, 6, 5, 11, 12, 7, CX.stone);
    B(8, 13, 4, 12, 16, 8, 0xe8b878, 1); B(7, 17, 3, 13, 18, 9, CX.stone); B(8, 19, 4, 12, 19, 8, CX.snow);
  } },
  { id: 'cx_lowlantern', name: '雪砌石灯', tags: ['low', 'light'], foot: { w: 1.6, d: 1.6 }, h: 1.5, kinds: ['wing', 'back'], size: 'S', weight: 1.3, max: 3, build(c, p) {
    // Low camera-safe granite lantern (y <= 19 ≈ 1.33m <= NEAR_H = 1.6m!)
    const B = frame(c.w, p.x, p.z, 0);
    B(-8, 0, -8, 8, 2, 8, CX.stoneD); B(-7, 2, -7, 7, 2, 7, CX.snow);
    B(-4, 3, -4, 4, 4, 4, CX.stoneD); B(-2, 5, -2, 2, 11, 2, CX.stone);
    B(-4, 12, -4, 4, 13, 4, CX.stoneD); B(-2, 14, -2, 2, 16, 2, 0xf0be78, 1);
    for (const a of [-3, 3]) for (const b of [-3, 3]) B(a, 14, b, a, 16, b, CX.stoneD);
    B(-5, 17, -5, 5, 18, 5, CX.stone); B(-3, 19, -3, 3, 19, 3, CX.snow);
  } },
  { id: 'cx_lowbasin', name: '青石莲缸', tags: ['low', 'stone'], foot: { w: 1.8, d: 1.8 }, h: 1.2, kinds: ['wing', 'back'], size: 'S', weight: 1.2, max: 2, build(c, p) {
    // Frozen carved granite courtyard water-basin (fits NEAR_H = 1.6m!)
    const B = frame(c.w, p.x, p.z, 0);
    B(-10, 0, -10, 10, 2, 10, CX.stoneD); B(-9, 2, -9, 9, 2, 9, CX.stone);
    B(-7, 3, -7, 7, 11, 7, CX.stone); B(-8, 5, -8, 8, 6, 8, CX.stoneD); B(-8, 10, -8, 8, 11, 8, CX.stoneL);
    B(-5, 10, -5, 5, 11, 5, 0x8eafbb); B(-4, 11, -4, 4, 11, 4, CX.snow);
  } },
];
const FILLER: Group[] = [
  { id: 'cx_mini_rock', name: '太湖小石', tags: ['small'], foot: { w: 1.0, d: 1.0 }, h: 0.9, kinds: ['wing'], size: 'S', max: 5, build(c, p) {
    const B = frame(c.w, p.x, p.z, 0);
    B(-5, 0, -4, 5, 4, 4, CX.stoneD); B(-4, 5, -3, 3, 9, 3, CX.stone); B(-3, 10, -2, 2, 10, 2, CX.snow);
  } },
  { id: 'cx_mini_brazier', name: '庭院铜炉', tags: ['small'], foot: { w: 0.9, d: 0.9 }, h: 1.0, kinds: ['wing'], size: 'S', max: 4, build(c, p) {
    const B = frame(c.w, p.x, p.z, 0);
    B(-4, 0, -4, 4, 2, 4, CX.stoneD); B(-3, 3, -3, 3, 8, 3, CX.bronzeD); B(-4, 9, -4, 4, 10, 4, CX.bronze); B(-2, 11, -2, 2, 11, 2, 0xe6aa60, 1);
  } },
];

// T4 场景观感（12-05）：前庭的地。原来整块石坪一个蓝灰色，和下邳的湿石板一个样。现在是「扫过雪的石庭」：
// 中间是扫净的暖灰石板（大块错缝），雪被扫到墙根堆成一条宽窄不一的雪带（墙角堆得宽），墙根最里一圈高出一格；
// 门口和进场口是走出来的净地。雪带全按 0.49 米的地面格走，横平竖直。
const FLAG = 0x979a9c, FLAG_E = 0x898c8f, FLAG_J = 0x72757a, SNOW_T = 0xb4bdc8;
function courtFloor(c: Ctx, f: { layout: Layout; p?: Place; arena?: ArenaPlan }) {
  const h0 = M(PLAY.x0 + 1.65), h1 = M(PLAY.x1 - 1.65);
  const sp = f.arena?.shape, ez = sp ? edgeZones(sp, f.arena?.gates ?? [], f.p?.seed ?? 5) : null;
  const axis = sp ? M(sp.enter[0]) : 0;
  const threshold = sp ? M(sp.enter[1]) : 0;
  paintFloor(c, (X, Z, x, z) => {
    const path = f.layout.path.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    const row = Math.floor(Z / 18), sx = X + (row & 1) * 15;
    const joint = Z % 18 === 0 || sx % 30 === 0;
    if (ez) {
      const d = ez.wall(x, z);
      if (!d) return x > PLAY.x0 && x < PLAY.x1 && z > PLAY.z0 && z < PLAY.z1 + 1.4 ? (joint ? FLAG_J : FLAG) : CX.snow;
      if (path && ez.doorway(x, z)) return joint ? FLAG_J : FLAG;
      // 墙根雪带：1～2 格宽，墙角 3 格；雪带外沿再一格是踩薄了的雪（比石板亮、比雪暗）
      if (ez.band(x, z, 1, 2, 7) || ez.corner(x, z, 3)) return CX.snow;
      if (ez.band(x, z, 2, 3, 7, 3)) return joint ? FLAG_E : SNOW_T;
      // The two inlaid edges of the formal walk frame the entrance and die into the paving.
      // Keep its centre and all the space around a mechanism clear of bright marks.
      const dx = Math.abs(X - axis), dz = threshold - Z;
      if (sp?.fixed && dx <= 24 && dz >= -36 && dz <= 96) {
        if (dx === 24 || dx === 18 || dz === 96) return 0x5d6167;
        if (dx > 18) {
          const beat = ((dz + 36) % 33);
          if (beat >= 13 && beat <= 19) return dx === 21 && beat === 16 ? CX.bronzeL : 0x634442;
          return dx === 21 ? 0xa99272 : 0x76757a;
        }
        if (dz % 15 === 0 || dx === 17) return FLAG_J;
        return (Math.floor(dz / 15) & 1) ? 0xa2a4a7 : 0x9fa1a5;
      }
      return joint ? FLAG_J : FLAG;
    }
    const swept = X >= h0 && X <= h1 && z >= PLAY.z0 && z <= PLAY.z1 + 1.4;
    const border = X < h0 + 10 || X > h1 - 10;
    return path || swept ? joint ? FLAG_J : border ? FLAG_E : FLAG
      : x > PLAY.x0 && x < PLAY.x1 ? 0xb3becc : CX.snow;
  });
  // 墙根最里一圈的雪高出一格（7 厘米）：给雪带一条受光的边，不挡路（没有碰撞）
  if (ez) {
    const w = c.w, b = sp!.box;
    for (let X = M(b.x0); X <= M(b.x1); X++) for (let Z = M(b.z0); Z <= M(b.z1); Z++) {
      const x = (X + 0.5) * 0.07, z = (Z + 0.5) * 0.07;
      if (ez.wall(x, z) !== 1 || ez.doorway(x, z) || w.has(X, 0, Z) || !w.has(X, -1, Z)) continue;
      // 只铺这一格（0.49 米）里靠墙的那一半：看四个方向哪边 0.28 米内是墙
      if (!ez.wall(x - 0.28, z) || !ez.wall(x + 0.28, z) || !ez.wall(x, z - 0.28) || !ez.wall(x, z + 0.28)) w.set(X, 0, Z, CX.snow);
    }
  }
}

function courtFar(c: Ctx, f: { layout: Layout; p: Place; arena?: ArenaPlan }) {
  const gates = f.arena?.gates ?? [];
  const solids = f.arena?.shape?.solid ?? [];
  const northGates = gates.filter(g => g.along === 'x');
  const openNorthGates = northGates.filter(g => g.open);

  // 1) Jade Spirit Screen (影壁): strictly check g.along === 'x' (open & closed gates), layout paths, AND NW/NE # infill so we NEVER block any gate!
  const screenClear = (cx: number, halfW: number) => {
    if (cx - halfW < PLAY.x0 + 0.6 || cx + halfW > PLAY.x1 - 0.6) return false;
    if (northGates.some(g => Math.abs(cx - g.x) < halfW + g.w / 2 + 0.9)) return false;
    if (f.layout.path.some(r => r.z0 < PLAY.z0 + 0.6 && r.z1 > PLAY.z0 - 1.2 && cx + halfW > r.x0 - 0.5 && cx - halfW < r.x1 + 0.5)) return false;
    if (solids.some(s => s.z0 <= PLAY.z0 + 1.0 && cx + halfW > s.x0 - 0.5 && cx - halfW < s.x1 + 0.5)) return false;
    return areaClear(c.w, cx - halfW, PLAY.z0 - 1.0, cx + halfW, PLAY.z0 + 0.1, 10);
  };
  const tryScreen = (halfCells: number) => {
    const hwM = (halfCells + 2) * 0.07;
    const cands = [0, -4.7, 4.7, -3.2, 3.2, -6.2, 6.2];
    return cands.find(cx => screenClear(cx, hwM)) ?? null;
  };
  const fullX = tryScreen(46);
  const compactX = fullX == null ? tryScreen(28) : null;
  const screenX = fullX ?? compactX;
  if (screenX != null) {
    const hw = fullX != null ? 46 : 28;
    const B = frame(c.w, screenX, PLAY.z0 - 0.39);
    B(-hw, 0, -5, hw, 4, 5, CX.stoneD);
    B(-hw + 4, 5, -4, hw - 4, 30, 4, CX.plaster);
    B(-hw + 8, 8, 5, hw - 8, 27, 5, CX.plasterD);
    B(-Math.min(20, hw - 10), 11, 6, Math.min(20, hw - 10), 24, 6, 0xa6acae);
    B(-7, 13, 7, 7, 22, 7, CX.jade);
    B(-4, 15, 8, 4, 20, 8, CX.plasterD);
    roofK(B, -hw - 2, hw + 2, -8, 8, 31);
    B(-hw + 2, 38, -2, hw - 2, 38, 2, CX.snow);
    c.light([screenX, 1.8, PLAY.z0 + 1.6], 0xc1cce4, 2.2, 4.5);
  }

  // 2) Stone lantern avenue & winter plum trees dynamically scaled to PLAY.z0..PLAY.z1, strictly avoiding open side gates, # infill bleed & placed groups!
  const zSpan = PLAY.z1 - PLAY.z0;
  const lanternZs = [0.15, 0.38, 0.61, 0.83].map(t => PLAY.z0 + zSpan * t);
  let aveLights = 0;
  for (const side of [-1, 1] as const) {
    const x = side < 0 ? PLAY.x0 - 0.97 : PLAY.x1 + 0.97;
    const hitsSolid = (zz: number, pad = 1.0) => solids.some(s =>
      ((side < 0 && s.x0 <= PLAY.x0 + 0.2) || (side > 0 && s.x1 >= PLAY.x1 - 0.2)) && zz > s.z0 - pad && zz < s.z1 + pad,
    );
    const hitsSideGate = (zz: number, pad = 1.1) => gates.some(g => g.open && g.along === 'z' && g.out[0] === side && Math.abs(zz - g.z) < g.w / 2 + pad);
    for (const z of lanternZs) {
      if (hitsSideGate(z) || hitsSolid(z, 0.8) || !areaClear(c.w, x - 0.6, z - 0.6, x + 0.6, z + 0.6, 8)) continue;
      const L = frame(c.w, x, z);
      L(-6, 0, -6, 6, 2, 6, CX.stoneD);
      L(-3, 3, -3, 3, 15, 3, CX.stone);
      L(-5, 16, -5, 5, 18, 5, CX.stoneD);
      L(-3, 19, -3, 3, 23, 3, 0xe7b778, 1);
      for (const a of [-4, 4]) for (const b of [-4, 4]) L(a, 19, b, a, 23, b, CX.stoneD);
      L(-6, 24, -6, 6, 25, 6, CX.stone);
      L(-4, 26, -4, 4, 26, 4, CX.snow);
      if (aveLights < 2) { c.light(wp(x, z, 0, -3 * side, 21, 5), 0xffbb83, 2.4, 5.2); aveLights++; }
    }
    // Blossoming crimson winter plum trees & Taihu rockeries tucked cleanly outside open courtyard flanks (skipping # bleed & placed groups!)
    for (const [idx, t] of [0.24, 0.66].entries()) {
      const z = PLAY.z0 + zSpan * t;
      const px = x + side * 2.2;
      if (hitsSideGate(z, 2.2) || hitsSolid(z, 1.8) || !areaClear(c.w, px - 1.4, z - 1.4, px + 1.4, z + 1.4, 10)) continue;
      const pb = frame(c.w, px, z);
      pb(-5, 0, -5, 5, 2, 5, CX.stoneD); pb(-4, 2, -4, 4, 2, 4, CX.snow);
      lushPlumTree(pb, 0, 3, 0, idx === 0 ? 44 : 38, 19 + side + idx * 7);
      if (idx === 0 && areaClear(c.w, px - side * 0.9 - 0.7, z - 0.7, px - side * 0.9 + 0.7, z + 0.7, 6)) {
        taihuRock(pb, -side * 12, 0, 14, 0.85);
      }
    }
  }

  // 3) Non-drawn courtyard (Prologue / square forecourt): fallback Grand Main Hall & side wings ONLY where landmarks/groups didn't already build!
  if (!f.layout.drawn) {
    const hz0 = PLAY.z0 - 8.4, hz1 = PLAY.z0 - 2.6;
    if (areaClear(c.w, -7.2, hz0, 7.2, hz1, 14) && openNorthGates.every(g => Math.abs(g.x) > 8.0)) {
      const Mh = frame(c.w, 0, hz1);
      const hw = 104, hd = M(hz1 - hz0), H1 = 42;
      Mh(-hw - 4, -1, -hd - 4, hw + 4, -1, 4, CX.snow);
      Mh(-hw, 0, -hd, hw, 5, 0, CX.brickD);
      Mh(-hw, 6, -hd, hw, 6, 0, CX.stone);
      Mh(-hw, 7, -hd, hw, H1, 0, CX.plaster);
      Mh(-hw, 7, -hd, hw, 9, 0, CX.plasterD);
      for (let x = -hw; x <= hw; x += 26) Mh(x, 7, -2, x + 2, H1, 0, CX.red);
      Mh(-hw, H1 - 2, -2, hw, H1, 0, CX.woodD);
      for (const wx of [-74, -42, 0, 42, 74]) manorWindow(Mh, wx, 15, 28, 0);
      for (const lx of [-86, -24, 24, 86]) eaveLantern(Mh, lx, H1 - 8, 2);
      c.light([0, 2.4, hz1 + 1.2], 0xffb878, 2.4, 9);
      const r1 = manorRoof(Mh, -hw - 6, hw + 6, -hd - 5, 6, H1 + 1, 2, 4);
      const hw2 = 72, y2 = r1 - 2, H2 = 24;
      Mh(-hw2, y2, -hd + 8, hw2, y2 + H2, -6, CX.plaster);
      for (let x = -hw2; x <= hw2; x += 24) Mh(x, y2, -8, x + 2, y2 + H2, -6, CX.red);
      Mh(-hw2 - 3, y2 + 1, -5, hw2 + 3, y2 + 5, -3, CX.red);
      for (const wx of [-44, 0, 44]) manorWindow(Mh, wx, y2 + 7, y2 + 17, -6);
      const r2 = manorRoof(Mh, -hw2 - 6, hw2 + 6, -hd + 3, 0, y2 + H2 + 1, 2, 4);
      const hw3 = 30;
      Mh(-hw3, r2 - 2, -hd + 16, hw3, r2 + 16, -14, CX.plaster);
      for (const ax of [-hw3, hw3 - 2]) Mh(ax, r2 - 2, -16, ax + 2, r2 + 17, -14, CX.red);
      manorWindow(Mh, 0, r2 + 3, r2 + 12, -14);
      manorRoof(Mh, -hw3 - 8, hw3 + 8, -hd + 10, -8, r2 + 17, 2, 4);
    }
    for (const s of [-1, 1]) {
      const bx = s * 7.8, bz = PLAY.z0 - 1.2;
      if (areaClear(c.w, bx - 1.2, bz - 0.6, bx + 1.2, bz + 0.6, 10)) {
        bamboo(frame(c.w, bx, bz), -14, 14, 0, 56, s < 0 ? 71 : 83);
      }
    }

    // Fixed inverted openSide ternary: side gates sit near north (PLAY.z0 + 3.5), so when openSide is true keep the SOUTH wing [PLAY.z1 - 4.4], NOT the north one!
    for (const side of [-1, 1] as const) {
      const openSide = gates.some(g => g.open && g.along === 'z' && g.out[0] === side);
      const rawZs = openSide ? [PLAY.z1 - 4.4] : [PLAY.z0 + 3.2, PLAY.z1 - 4.4];
      const wingZs = rawZs.filter(wz => !gates.some(g => g.open && g.along === 'z' && g.out[0] === side && Math.abs(wz - g.z) < g.w / 2 + 3.4));
      for (const wz of wingZs) {
        const wx = side < 0 ? PLAY.x0 - 5.2 : PLAY.x1 + 5.2;
        if (!areaClear(c.w, wx - 2.6, wz - 3.0, wx + 2.6, wz + 3.0, 12)) continue;
        const Wb = frame(c.w, wx, wz);
        const wHalf = 36, dHalf = 42, WH = 38;
        Wb(-wHalf - 3, -1, -dHalf - 3, wHalf + 3, -1, dHalf + 3, CX.snow);
        Wb(-wHalf, 0, -dHalf, wHalf, 5, dHalf, CX.brickD);
        Wb(-wHalf, 6, -dHalf, wHalf, WH, dHalf, CX.plaster);
        const inX = side < 0 ? wHalf : -wHalf;
        for (let z = -dHalf + 4; z <= dHalf - 6; z += 22) Wb(inX - (side < 0 ? 2 : 0), 6, z, inX + (side < 0 ? 0 : 2), WH, z + 2, CX.red);
        for (const gz of [-18, 16]) Wb(inX - (side < 0 ? 2 : 0), 15, gz - 6, inX + (side < 0 ? 0 : 2), 26, gz + 6, 0xe2b068, 1);
        const wr1 = manorRoof(Wb, -wHalf - 5, wHalf + 5, -dHalf - 5, dHalf + 5, WH + 1, 2, 4, { alongZ: true });
        Wb(-wHalf + 10, wr1 - 2, -dHalf + 12, wHalf - 10, wr1 + 16, dHalf - 12, CX.plaster);
        manorRoof(Wb, -wHalf + 4, wHalf - 4, -dHalf + 6, dHalf - 6, wr1 + 17, 2, 4, { alongZ: true });
      }
    }
  }

  // 4) CAMERA-SAFE South Approach Framing (replaces the old 6.1m camera-blocking south gatehouse!):
  // Low open-top carved granite flank piers (y <= 14 ≈ 0.98m) strictly outside the central camera cone!
  const southZ = PLAY.z1 + 1.5;
  const pierX = Math.max(4.4, (PLAY.x1 - PLAY.x0) * 0.34);
  for (const s of [-1, 1]) {
    const px = s * pierX;
    if (!areaClear(c.w, px - 0.8, southZ - 0.8, px + 0.8, southZ + 0.8, 4)) continue;
    const P = frame(c.w, px, southZ);
    P(-7, 0, -7, 7, 3, 7, CX.stoneD);
    P(-5, 4, -5, 5, 11, 5, CX.stone);
    P(-4, 4, -4, 4, 11, 4, CX.redD);
    P(-6, 12, -6, 6, 13, 6, CX.tile);
    P(-4, 14, -4, 4, 14, 4, CX.snow);
  }

  // 5) Far North Garden Wall with clean open ceremonial gateway cut for every open north exit!
  const farWallZ = Math.min(PLAY.z0 - 5.4, SZ(-16));
  const fx0 = M(Math.min(PLAY.x0 - 6, SX(-17))), fx1 = M(Math.max(PLAY.x1 + 6, SX(17)));
  const FZ = M(farWallZ);
  const far = frame(c.w, 0, 0);
  const gaps = openNorthGates.map(g => [M(g.x - Math.max(1.8, g.w / 2 + 0.4)), M(g.x + Math.max(1.8, g.w / 2 + 0.4))] as [number, number]).sort((a, b) => a[0] - b[0]);
  let cur = fx0;
  for (const [g0, g1] of gaps) {
    if (g0 - 1 > cur + 4) gardenWall(far, cur, g0 - 1, FZ, 36);
    // Flanking Han-Wei stone gate piers framing the open north gateway
    for (const gx of [g0 - 3, g1 + 1]) {
      far(gx - 2, -1, FZ - 4, gx + 2, 4, FZ + 4, CX.stoneD);
      far(gx - 1, 5, FZ - 3, gx + 1, 42, FZ + 3, CX.redD);
      far(gx - 3, 43, FZ - 5, gx + 3, 45, FZ + 5, CX.tile);
      far(gx - 2, 46, FZ - 4, gx + 2, 46, FZ + 4, CX.snow);
    }
    cur = Math.max(cur, g1 + 4);
  }
  if (fx1 > cur + 4) gardenWall(far, cur, fx1, FZ, 36);

  cuiDistantBackdrop(c, f);
}

export const cxCourt: Locale = {
  id: 'cx_court', name: '覆雪前庭', theme: 'cui',
  layouts: ['axis', 'pair', 'garden'], landmarks: LANDMARKS, groups: GROUPS, filler: FILLER,
  seasons: ['winter'], times: ['night'], weathers: ['snow', 'clear'], noSnow: true,
  mood: { ...moodFor('night', 'winter', 'snow'), ...CX_NIGHT },
  floor: courtFloor, far: courtFar, dress: (c, f) => cuiEdgeDress(c, f), infill: cuiInfill('court'),
};
