// 第二关 · 洛阳余烬：三个地点共用的小件道具组、填空件、铺地、空中灰尘和火星。每个地点用自己的 id 前缀各拿一份
// （stats 里分开统计，三个地点的近排矮件都从这里出，保证同一关的近景是一套东西）。大件和地标各在自己的文件里，三处要彼此不同。
import type { Ctx, Mood } from '../../scenes/stage';
import { M, AREA, PLAY, hash, SX, SZ } from '../../scenes/props';
import { CELL } from '../../bestiary/kit';
import { addCardKind } from '../../scenes/cards';
import { ground } from '../../scenes/dress';
import { plot, tone } from '../../scenes/flora';
import type { Group, Layout, Place, Rect } from '../types';
import type { ArenaPlan } from '../arena';
import { edgeZones, spillLight } from '../groundZones';
import { LY, frame, faceOf, orient, wp, fireLight, smoke, rubble, emberHeap, fireBasin, charPost, palaceWall, hanRoof, earthWall, charTree, up, heap } from './ly_kit';

/** Scorched imperial dusk mood for 铜驼道 (ly_road): smoky ember horizon & ash-charcoal earth (zero summer green / sunny dawn). */
export const LY_ROAD_MOOD: Mood = {
  sky: true, bg: 0x1b1618, fog: 0x2c2220, fogD: 0.014,
  hemiSky: 0x9c8276, hemiGround: 0x46342a, hemiI: 1.6,
  moon: 0xe6aa80, moonI: 2.15, key: 0xffa868, keyI: 2.4,   // T4：满城的火从南面照过来——朝镜头的墙面和人物正面有了暖光
  earth: [0x36312d, 0x3b3530, 0x2c2825], mist: 0x6c584e, mistA: 0.06,
  skyTop: 0x120d14, skyMid: 0x361d22, skyHor: 0xb83c20,
  skyDisc: [-0.45, 0.16, -1], skyDiscCol: [1.05, 0.50, 0.24], moonPos: [-10, 11, -8],
  skyStyle: {
    horGlow: 0xf46422, groundCol: 0x281e1c,
    cloudCol: 0x22181c, cloudTop: 0x342428, cloudLit: 0xe86426,
    stars: 0, cloudCover: 0.66, discKind: 'none', smokeCanopy: 0.88,
    glowAz: 0.04, glowFocus: 0.48, drift: 1.25,
  },
  exposure: 1.38, bloomT: 1.15, glowK: 1.55,
};

/** Deeper smoky ash-charcoal mood for 焦梁坊 (ly_ward): smouldering ruins under soot-stained sky & ash earth. */
export const LY_WARD_MOOD: Mood = {
  sky: true, bg: 0x161214, fog: 0x261e1c, fogD: 0.015,
  hemiSky: 0x8c7870, hemiGround: 0x40302a, hemiI: 1.55,
  moon: 0xdca078, moonI: 2.0, key: 0xff9c60, keyI: 2.2,
  earth: [0x332d28, 0x38312b, 0x292420], mist: 0x62524a, mistA: 0.065,
  skyTop: 0x100b12, skyMid: 0x301a1e, skyHor: 0xaa361c,
  skyDisc: [0.42, 0.15, -1], skyDiscCol: [0.95, 0.44, 0.22], moonPos: [-8, 12, -9],
  skyStyle: {
    horGlow: 0xec5a20, groundCol: 0x261c1a,
    cloudCol: 0x1e161a, cloudTop: 0x302226, cloudLit: 0xe05c24,
    stars: 0, cloudCover: 0.70, discKind: 'none', smokeCanopy: 0.90,
    glowAz: -0.05, glowFocus: 0.50, drift: 1.3,
  },
  exposure: 1.38, bloomT: 1.12, glowK: 1.6,
};

// Luoyang street-edge micro-cards (broken Han roof tiles & ash-charred stone chips, 16×16 crisp pixel canvases)
addCardKind('lytile', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  for (const [x, y, w2, h2] of [[1, 2, 6, 3], [9, 3, 5, 3], [3, 9, 6, 4], [11, 10, 4, 3]] as const) {
    r(x, y, w2, h2, '#4a4746'); r(x, y, w2, 1, '#787470'); r(x, y + h2 - 1, w2, 1, '#262322');
  }
  r(6, 6, 4, 2, '#7d3424');
});
addCardKind('lyash', { kind: 'decal', w: 16, h: 16 }, g => {
  const r = (x: number, y: number, w2: number, h2: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w2, h2); };
  r(2, 3, 7, 2, '#2a2422'); r(3, 3, 5, 1, '#4c423c');
  r(8, 9, 6, 2, '#241f1d'); r(2, 11, 4, 3, '#6c665f'); r(2, 11, 4, 1, '#989188');
  r(11, 4, 3, 2, '#9e4422');
});

/** the near-row pieces every 洛阳 place has (≤ 0.9 m where they may stand in front of the camera line) */
export function commonGroups(pre: string): Group[] {
  return [
    { id: `${pre}_brazier`, name: '火盆', tags: ['fire', 'light'], foot: { w: 1.2, d: 1.2 }, h: 1.4, kinds: ['wing', 'back'], size: 'S', max: 2, build(c, p) {
      const B = frame(c.w, p.x, p.z, 0), lit = p.time !== 'day' || p.rnd(1) < 0.5, f = fireBasin(B, 0, 0, lit, 8);
      B(-8, -1, -8, 8, -1, 8, LY.ashD); B(6, 0, 4, 9, 2, 8, LY.charL);
      if (lit) fireLight(c, p, wp(p, 0, f[0], f[1] + 3, f[2]), 1, 5.5);
    } },
    { id: `${pre}_rubble`, name: '砖瓦堆', tags: ['ruin', 'low'], foot: { w: 2.2, d: 2.2 }, h: 0.8, kinds: ['wing', 'back'], size: 'S', weight: 1.3, build(c, p) {
      const B = frame(c.w, p.x, p.z, orient(p)); rubble(B, 0, 0, 13, 10, 3, { beam: p.rnd(1) < 0.6 });
    } },
    { id: `${pre}_embers`, name: '余火', tags: ['fire', 'light', 'low'], foot: { w: 2.0, d: 2.0 }, h: 0.6, kinds: ['wing', 'back'], size: 'S', build(c, p) {
      const r = orient(p), B = frame(c.w, p.x, p.z, r), lit = p.time !== 'day' || p.rnd(1) < 0.7, f = emberHeap(B, 0, 0, lit), q = wp(p, r, f[0], f[1], f[2]);
      if (lit) fireLight(c, p, q, 0.8, 4);
      smoke(c, [q[0], q[1] + 0.2, q[2]], { rate: 1.5, col: 0x5a5652 });
    } },
    { id: `${pre}_fallenpost`, name: '倒柱', tags: ['ruin', 'low'], foot: { w: 1.4, d: 2.8 }, h: 0.4, kinds: ['wing', 'back'], size: 'S', build(c, p) {
      // a column fallen along the floor's edge: charred on its upper half, the red still on the foot end; its base stone left standing
      const B = frame(c.w, p.x, p.z, faceOf(p.s || 1));
      B(-18, -1, -2, 18, 1, 2, LY.char); B(-18, 2, -1, 18, 2, 1, LY.char); B(-18, -1, -2, -6, 1, 2, LY.redD); B(-18, 2, -1, -6, 2, 1, LY.red);
      B(-19, 0, -1, -19, 1, 1, LY.charL); B(19, 0, -1, 19, 1, 1, LY.charL);
      B(-24, -1, 3, -18, 1, 9, LY.stoneD); B(-23, 2, 4, -19, 2, 8, LY.stone);
      rubble(B, 10, 6, 6, 3, 2);
    } },
  ];
}
/** small pieces filling the leftover room on the wings (whole blocks, nothing scattered by the cell) */
export function commonFiller(pre: string): Group[] {
  const grounded = (c: Ctx, p: Place) => { if (!c.w.has(M(p.x), -1, M(p.z))) throw new Error('no ground'); };
  return [
    { id: `${pre}_f_brick`, name: '碎砖', tags: ['low'], foot: { w: 1.0, d: 0.9 }, h: 0.3, kinds: ['wing'], size: 'S', max: 3, build(c, p) {
      grounded(c, p); const B = frame(c.w, p.x, p.z); B(-6, -1, -3, 1, 1, 2, LY.brick); B(-6, 1, -3, 1, 1, 2, LY.brickL); B(2, -1, -2, 6, 0, 3, LY.brickD); B(-3, 2, -2, 0, 3, 1, LY.brickD);
    } },
    { id: `${pre}_f_tile`, name: '碎瓦', tags: ['low'], foot: { w: 1.0, d: 0.9 }, h: 0.3, kinds: ['wing'], size: 'S', max: 3, build(c, p) {
      grounded(c, p); rubble(frame(c.w, p.x, p.z), 0, 0, 6, 5, 2);
    } },
    { id: `${pre}_f_beam`, name: '焦梁', tags: ['low'], foot: { w: 1.4, d: 0.6 }, h: 0.2, kinds: ['wing'], size: 'S', max: 2, build(c, p) {
      grounded(c, p); const B = frame(c.w, p.x, p.z); B(-9, -1, -2, 9, 1, 1, LY.char); B(-9, 0, -1, -9, 0, 0, LY.charL); B(9, 0, -1, 9, 0, 0, LY.charL);
    } },
    { id: `${pre}_f_stub`, name: '焦桩', tags: ['low'], foot: { w: 0.8, d: 0.8 }, h: 0.6, kinds: ['wing'], size: 'S', max: 2, build(c, p) {
      grounded(c, p); charPost(frame(c.w, p.x, p.z), 0, 0, 6, { broken: true, charAt: 3 });
    } },
  ];
}

/** 11-18 (用户：「不许逐格随机碎点」): 砖缝只交代石板铺法，烧焦和积灰按街面位置落成片。 */
interface Paving { n: number; m: number; joint: number; body: number }
type Surface = Paving | number;
const paveAt = (X: number, Z: number, surface: Surface) => {
  if (typeof surface === 'number') return surface;
  const { n, m, joint, body } = surface;
  const sx = X + (Math.floor(Z / m) & 1) * Math.floor(n / 2);
  return Z % m === 0 || sx % n === 0 ? joint : body;
};

export function lyFloor(c: Ctx, f: { layout: Layout; p?: Place; arena?: ArenaPlan }, o: {
  court: Surface; path: Paving; outer: [number, number, number]; kerb?: number;
  patches?: Array<{ rect: Rect; surface: Surface }>; zones?: boolean;
}) {
  const { path, court } = f.layout, kerbC = o.kerb ?? LY.stoneD;
  const sp = o.zones ? f.arena?.shape : undefined;
  const ez = sp ? edgeZones(sp, f.arena?.gates ?? [], f.p?.seed ?? 7) : null;
  const near = (r: Rect, x: number, z: number, pad = 0) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;
  const apron = { x0: SX(-7.0), x1: SX(7.2), z0: SZ(-9.4), z1: SZ(7.0) };
  // Extended cleanly under far halls, far ward houses, outer palace wall & flank charTrees on W/XL maps
  for (let X = M(AREA.x0 - 9); X <= M(AREA.x1 + 9); X++) for (let Z = M(AREA.z0 - 13); Z <= M(AREA.z1 + 4); Z++) {
    const x = (X + 0.5) * CELL, z = (Z + 0.5) * CELL;
    const inCourt = (court && near(court, x, z)) || near(apron, x, z);
    const patch = o.patches?.find(p => near(p.rect, x, z));
    let col: number;
    if (path.some(r => near(r, x, z))) col = paveAt(X, Z, o.path);
    else if (path.some(r => near(r, x, z, 0.14)) || (!inCourt && near(apron, x, z, 0.21))) col = kerbC;
    else if (ez && ez.corner(x, z, 3)) col = 0x3b342f;
    else if (ez && ez.pit(x, z) === 1) col = 0x42362f;
    else if (ez && ez.band(x, z, 1, 2, 7)) col = ez.wall(x, z) === 1 ? 0x453d37 : 0x514740;
    else if (patch) col = paveAt(X, Z, patch.surface);
    else if (inCourt) col = paveAt(X, Z, o.court);
    else col = z < apron.z0 ? o.outer[2] : x < apron.x0 - 2.1 || x > apron.x1 + 2.1 ? o.outer[1] : o.outer[0];
    c.w.set(X, -1, Z, col);
  }
  // T4：墙角贴墙一格高焦灰残砖（不挡路，给焦墙根一条收边；首领场 zones=false 不加）
  if (ez && sp) {
    const w = c.w, b = sp.box;
    for (let X = M(b.x0); X <= M(b.x1); X++) for (let Z = M(b.z0); Z <= M(b.z1); Z++) {
      const x = (X + 0.5) * CELL, z = (Z + 0.5) * CELL;
      if (ez.wall(x, z) !== 1 || !ez.corner(x, z, 3) || w.has(X, 0, Z) || !w.has(X, -1, Z)) continue;
      if (!ez.wall(x - 0.28, z) || !ez.wall(x + 0.28, z) || !ez.wall(x, z - 0.28) || !ez.wall(x, z + 0.28)) w.set(X, 0, Z, 0x3b342f);
    }
  }
}

/** 后排余火上方保留火星和灰尘，并在墙根/宫道沿边铺碎汉瓦、焦炭碎石与低矮残砖，严格避开 clear（通道/坑/桥/掩体）。 */
export function lyDress(c: Ctx, f: { layout?: Layout; p: Place; clear?: Rect[]; arena?: ArenaPlan }, o: { embers?: number; ashCol?: number; emberArea?: Rect; zones?: boolean } = {}) {
  const night = f.p.time === 'dusk' || f.p.time === 'night';
  const ea = o.emberArea ?? { x0: AREA.x0, z0: AREA.z0 - 6, x1: AREA.x1, z1: AREA.z0 + 6 };
  const w = c.w, sd = f.p.seed;
  // T4：余火、火盆在焦砖和夯土街面上投出暖橙火光区（画在地面色里，全画质生效；首领场不加）
  if (o.zones && f.arena?.shape) spillLight(w, edgeZones(f.arena.shape, f.arena.gates, sd), CELL, { yBand: [4, 30], k: [0.54, 0.26], depth: [3, 5], tint: 0xff9a48 });
  const clearList = [...(f.layout?.path ?? []), ...(f.clear ?? [])];
  const hitsClear = (x: number, z: number, pad = 0.15) =>
    clearList.some(q => x > q.x0 - pad && x < q.x1 + pad && z > q.z0 - pad && z < q.z1 + pad);
  const nearWall = (x: number, z: number) => {
    const X = M(x), Z = M(z);
    if (w.has(X, 0, Z) || w.has(X, 1, Z) || w.has(X, 6, Z) || !w.has(X, -1, Z)) return false;
    return w.has(X + 9, 6, Z) || w.has(X - 9, 6, Z) || w.has(X, 6, Z + 9) || w.has(X, 6, Z - 9)
      || w.has(X + 13, 6, Z) || w.has(X - 13, 6, Z) || w.has(X, 6, Z + 13) || w.has(X, 6, Z - 13);
  };
  // Removed oversized flat 'lytile'/'lyash' cardboard decal strips — keep real 3D wall-root broken bricks & charred timber beams below!
  // low 3D wall-root broken bricks, charred beam stubs & cracked stone plinth fragments (zero path/pit/bridge/door obstruction)
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 320 && pts.length < 22; i++) {
    const x = PLAY.x0 + 0.6 + hash(i, sd, 71) * (PLAY.x1 - PLAY.x0 - 1.2);
    const z = PLAY.z0 + 0.6 + hash(i, sd, 79) * (PLAY.z1 - PLAY.z0 - 1.2);
    const X = M(x), Z = M(z);
    if (hitsClear(x, z, 0.42)) continue;
    if (w.has(X, 0, Z) || w.has(X, 1, Z) || !w.has(X, -1, Z)) continue;
    if (!w.has(X - 5, -1, Z) || !w.has(X + 5, -1, Z) || !w.has(X, -1, Z - 2) || !w.has(X, -1, Z + 2)) continue;
    if (w.has(X - 5, 0, Z) || w.has(X + 5, 0, Z) || w.has(X, 0, Z - 2) || w.has(X, 0, Z + 2)) continue;
    if (pts.some(([px, pz]) => Math.hypot(px - x, pz - z) < 2.0)) continue;
    const touchN = (w.has(X, 6, Z - 5) || w.has(X, 6, Z - 13)) && !w.has(X, 1, Z + 12) && !w.has(X - 5, 1, Z) && !w.has(X + 5, 1, Z);
    const touchW = (w.has(X - 5, 6, Z) || w.has(X - 13, 6, Z)) && !w.has(X + 12, 1, Z) && !w.has(X, 1, Z - 5) && !w.has(X, 1, Z + 5);
    const touchE = (w.has(X + 5, 6, Z) || w.has(X + 13, 6, Z)) && !w.has(X - 12, 1, Z) && !w.has(X, 1, Z - 5) && !w.has(X, 1, Z + 5);
    if (!touchN && !touchW && !touchE) continue;
    if (pts.length % 3 === 0) {
      w.box(X - 3, 0, Z - 2, X + 2, 2, Z + 1, LY.brickD);
      w.box(X - 2, 3, Z - 1, X + 1, 3, Z, LY.brick);
      w.box(X + 2, 0, Z - 1, X + 5, 1, Z + 1, LY.redD);
    } else if (pts.length % 3 === 1) {
      w.box(X - 5, 0, Z - 1, X + 4, 1, Z + 1, LY.char);
      w.box(X - 4, 2, Z - 1, X + 2, 2, Z, LY.charL);
    } else {
      w.box(X - 2, 0, Z - 2, X + 2, 3, Z + 2, LY.stoneD);
      w.box(X - 2, 4, Z - 2, X + 1, 4, Z + 1, LY.stone);
    }
    pts.push([x, z]);
  }
  c.ambient({ kind: 'embers', color: 0xff8a3a, rate: (o.embers ?? 1.6) * (night ? 1 : 0.35), area: ea });
  c.ambient({ kind: 'embers', color: 0xffa050, rate: night ? 0.5 : 0.15 });
  c.ambient({ kind: 'dust', color: o.ashCol ?? 0x9a948c, rate: 2.2 });
}

/** Populate the East & West outer flanks of Luoyang drawn rooms + monumental distant burning imperial skyline & Mangshan mountain backdrop! */
export function lyFlankRuins(c: Ctx, f: { layout: Layout; p: Place }, style: 'ward' | 'road' | 'mint') {
  const w = c.w, r = f.p.rnd;
  // 1) Distant Burning Imperial Capital Skyline & Mangshan Mountain Ridge (远景焦宫天际线 + 邙山层峦) — runs for ALL Luoyang rooms!
  const addMass = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, topC?: number, lowC?: number) => {
    plot(w).masses.push({
      x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0, y1, z0: Math.min(z0, z1), z1: Math.max(z0, z1),
      cx: 0, cz: 0, top: topC ?? tone(side, 1.12), side, low: lowC ?? tone(side, 0.72), band: 6,
    });
  };
  const farZ = Math.min(PLAY.z0 - 11, SZ(-22));
  const darkBrick = style === 'mint' ? 0x36302e : 0x4b4442;
  const darkRoof = 0x2c2b30;
  const crimsonDim = 0x5c2922;
  // Twin distant Imperial Que Gate-Towers (双阙高台剪影) + monumental 3-storey distant palace roofs
  for (const [cxM, dzM, wM, dM, tiers] of [
    [-26, -8,  14, 9, [[38, darkBrick], [8, darkRoof], [28, crimsonDim], [7, darkRoof], [22, darkBrick], [9, darkRoof]]],
    [  0, -14, 24, 11, [[46, crimsonDim], [9, darkRoof], [36, darkBrick], [9, darkRoof], [26, crimsonDim], [10, darkRoof]]],
    [ 28, -9,  15, 9, [[42, darkBrick], [8, darkRoof], [30, crimsonDim], [8, darkRoof], [20, darkBrick], [8, darkRoof]]],
    [-46, -15, 18, 10, [[52, darkBrick], [9, darkRoof], [32, darkBrick], [9, darkRoof]]],
    [ 48, -14, 18, 10, [[48, crimsonDim], [9, darkRoof], [34, darkBrick], [9, darkRoof]]],
  ] as Array<[number, number, number, number, Array<[number, number]>]>) {
    const cx = M(cxM), cz = M(farZ + dzM);
    let hw = M(wM / 2), hd = M(dM / 2), y = -1;
    for (let ti = 0; ti < tiers.length; ti++) {
      const [hh, col] = tiers[ti];
      const isRoof = ti % 2 === 1;
      const rh = isRoof ? hw + 6 : hw, rd = isRoof ? hd + 5 : hd;
      addMass(cx - rh, y, cz - rd, cx + rh, y + hh, cz + rd, col, isRoof ? 0x3f3e44 : tone(col, 1.08), tone(col, 0.72));
      y += hh + 1;
      if (isRoof) { hw = Math.max(12, Math.round(hw * 0.78)); hd = Math.max(10, Math.round(hd * 0.78)); }
    }
  }
  // (Distant Mangshan ridge & burning skyline now rendered by 3-layer farHorizon.ts without fogged flat wall slabs!)
  smoke(c, [-26, 7.5, farZ - 8], { rate: 1.5, col: 0x4c4644 });
  smoke(c, [ 28, 7.2, farZ - 9], { rate: 1.4, col: 0x524b47 });

  const drawn = f.layout.drawn;
  if (!drawn) return;
  const B = frame(w, 0, 0, 0);
  const blocksExit = (side: 'left' | 'right', z: number) => {
    const ex = drawn[side];
    return !!ex && Math.abs(z - ex.z) < 4.2;
  };
  const checkEmpty = (X0: number, Z0: number, X1: number, Z1: number) => {
    for (let x = X0; x <= X1; x += 6) for (let z = Z0; z <= Z1; z += 6) {
      if (w.has(x, 8, z) || w.has(x, 20, z)) return false;
    }
    return true;
  };

  for (const side of [-1, 1] as const) {
    const sideName = side < 0 ? 'left' : 'right';
    const edgeX = side < 0 ? PLAY.x0 : PLAY.x1;
    // Two depth rows along Z flanking the whole room length
    const zCount = Math.max(2, Math.round((PLAY.z1 - PLAY.z0) / 8.5));
    for (let i = 0; i < zCount; i++) {
      const zc = PLAY.z0 + 3.2 + i * ((PLAY.z1 - PLAY.z0 - 5.2) / Math.max(1, zCount - 1));
      if (blocksExit(sideName, zc)) continue;
      const xc = edgeX + side * (5.8 + (i % 2) * 1.4);
      const cx = M(xc), cz = M(zc);
      const hw = 34, hd = 26;
      if (!checkEmpty(cx - hw, cz - hd, cx + hw, cz + hd)) continue;

      // Grounded stone & burnt brick terrace
      B(cx - hw - 2, -1, cz - hd - 2, cx + hw + 2, -1, cz + hd + 2, LY.ashD);
      B(cx - hw, 0, cz - hd, cx + hw, 5, cz + hd, style === 'mint' ? LY.brickD : LY.stoneD);
      B(cx - hw, 6, cz - hd, cx + hw, 6, cz + hd, style === 'mint' ? LY.charD : LY.stone);

      const U = up(B, 7);
      if (style === 'mint') {
        // Smelting annex + coal mound + iron-banded chimney silhouette
        U(cx - 24, 0, cz - 18, cx + 24, 40, cz + 14, LY.brickD);
        for (let y = 8; y < 40; y += 9) U(cx - 25, y, cz - 18, cx + 25, y + 1, cz + 14, LY.iron);
        hanRoof(U, cx - 28, cx + 10, cz - 22, cz + 18, 41, [[0, 4], [5, 4]], 1, { cut1: true });
        heap(U, cx + side * 14, cz + 16, 12, 8, 3, LY.slag, LY.charL);
      } else {
        // Towering half-collapsed Han imperial palace / ward ruin wing with peeling vermilion walls & charred columns!
        const H = 46 + (i % 2) * 12;
        palaceWall(U, cx - 28, cx + 28, cz - 18, cz - 14, H - 2, {
          seed: f.p.seed + i * 19 + (side > 0 ? 7 : 0),
          plaster: style === 'road' ? 0.9 : 0.72,
          drops: [[cx + 2, cx + 28, Math.max(14, H - 20)]],
        });
        for (const ox of [-22, 0, 22]) {
          const broken = ox === 22 || (i + (side > 0 ? 1 : 0)) % 2 === 1 && ox === 0;
          charPost(U, cx + ox, cz + 14, broken ? Math.round(H * 0.58) : H, { broken, charAt: 16 });
        }
        if (i % 2 === 0) {
          hanRoof(U, cx - 32, cx + 6, cz - 22, cz + 18, H + 1, [[0, 4], [5, 4], [5, 4]], 1, { cut1: true });
        } else {
          earthWall(U, cx - 26, cx + 24, cz + 12, cz + 16, 22, [[cx - 4, cx + 12, 10]]);
          rubble(U, cx + 4, cz + 2, 16, 10, 3, { beam: true });
        }
        if (r(90 + i + (side > 0 ? 13 : 0)) < 0.55) {
          smoke(c, [xc, 2.2, zc], { rate: 1.1, col: 0x544e4a });
        }
      }
      // Charred courtyard cypress/locust tree tucked outside the wing
      if (i % 2 === 1) {
        charTree(c, xc + side * 3.8, zc + 1.5, 5.2 + r(110 + i) * 1.8, 700 + i * 11 + (side > 0 ? 50 : 0), 0.25);
      }
    }
  }
}
