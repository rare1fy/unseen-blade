// 剑门关样板地图（定死的一张图，不随机）：南边剑阁城，北上翠云廊（古柏夹道、田、村、溪上石桥），东山觉苑寺，
// 大剑山七十二峰一字横断、中间一道窄缝就是剑门，关楼横在缝里；关北金牛道下坡进野外：松林、山溪、贴崖的栈道、山贼营、废驿。
// 坐标：米；x 向东，z 向南（镜头在南边往北看，往屏幕上走 = 往北）。高度一律量化成整米的台地（坡 = 宽台阶，不出斜线梯），
// 山崖是 4 米见方的大块、6 米一层的岩带。
import { fbm, hash2, smooth } from './noise';

export const BOUNDS = { x0: -320, x1: 320, z0: -520, z1: 520 };
export const PAL = {
  grass: [0x6a7a48, 0x74824e, 0x627042], forest: 0x4a5c36, scrub: 0x5a6640, cliffTop: 0x58663e,
  earth: 0x8c7454, earthD: 0x7a6448, road: 0x92805e, roadD: 0x857456, slab: 0x84807a, slabD: 0x77746e,
  rock: 0x8a8478, rockD: 0x6e6a62, rockL: 0xa29c90, sand: 0xb4a682, bed: 0x6e6450,
  field: [0xb8a050, 0x8a9a48], fieldD: 0x6a5a3a, court: 0x7e7a72, courtD: 0x77736c, water: 0x3c6a78,
};

// ------------------------------------------------------------------ the road (south → north)
const ROAD: Array<[number, number]> = [[0, 530], [0, 352], [10, 320], [-8, 272], [6, 222], [20, 172], [12, 122], [0, 70], [0, -12], [-6, -60], [-30, -140], [-22, -220], [8, -300], [30, -380], [20, -470], [14, -530]];
export function roadX(z: number) {
  for (let i = 0; i < ROAD.length - 1; i++) {
    const [x0, z0] = ROAD[i], [x1, z1] = ROAD[i + 1];
    if (z <= z0 && z >= z1) { const t = (z0 - z) / (z0 - z1), s = t * t * (3 - 2 * t); return x0 + (x1 - x0) * (t * 0.35 + s * 0.65); }
  }
  return z > 0 ? ROAD[0][0] : ROAD[ROAD.length - 1][0];
}
/** the valley floor's height along the road */
export function floorH(z: number) {
  const P: Array<[number, number]> = [[530, 0], [350, 0], [200, 4], [80, 12], [14, 22], [-12, 22], [-130, 10], [-530, 2]];
  for (let i = 0; i < P.length - 1; i++) { const [za, a] = P[i], [zb, b] = P[i + 1]; if (z <= za && z >= zb) return a + (b - a) * (za - z) / (za - zb); }
  return z > 0 ? 0 : 2;
}
/** half width of the open valley floor (beyond it the hills rise) */
function valleyW(z: number) {
  if (z > 340) return 200;
  if (z > 120) return 40 + (z - 120) * 0.7;
  if (z > 30) return 14 + (z - 30) * 0.3;
  if (z > -30) return 11;
  if (z > -150) return 11 + (-30 - z) * 0.35;
  if (z > -260) return 7;
  return 30 + Math.min(40, (-260 - z) * 0.3);
}
const hillK = (z: number) => (z > 300 ? 0.12 : z > 120 ? 0.22 : z > -150 ? 0.45 : z > -260 ? 0.9 : 0.3);

// ------------------------------------------------------------------ places: flattened ground (zones) and paths
export interface Zone { id: string; name: string; sub: string; x0: number; z0: number; x1: number; z1: number; h: number; ground: 'court' | 'earth' | 'grass' | 'none'; region?: boolean }
export const ZONES: Zone[] = [
  { id: 'city', name: '剑阁城', sub: '蜀道北门 · 关下第一城', x0: -78, z0: 350, x1: 78, z1: 490, h: 0, ground: 'earth', region: true },
  { id: 'village', name: '翠云村', sub: '古柏夹道 · 十余户人家', x0: -112, z0: 240, x1: -34, z1: 302, h: 2, ground: 'grass', region: true },
  { id: 'temple', name: '觉苑寺', sub: '东山古刹 · 晨钟暮鼓', x0: 94, z0: 168, x1: 152, z1: 232, h: 16, ground: 'court', region: true },
  { id: 'gate', name: '剑门关', sub: '一夫当关 · 万夫莫开', x0: -11, z0: -16, x1: 11, z1: 16, h: 22, ground: 'court', region: true },
  { id: 'camp', name: '野狐岭', sub: '山贼占了这片林子', x0: -86, z0: -358, x1: -36, z1: -302, h: 7, ground: 'earth', region: true },
  { id: 'station', name: '废驿', sub: '金牛道上的旧驿站', x0: -30, z0: -444, x1: 10, z1: -404, h: 3, ground: 'earth', region: true },
];
/** stone stairs / paths with their own height: from a (height ha) to b (hb), half width w */
export interface Path { a: [number, number]; b: [number, number]; ha: number; hb: number; w: number; stone: boolean }
export const PATHS: Path[] = [
  { a: [18, 199], b: [96, 200], ha: 4, hb: 16, w: 2.5, stone: true },     // 觉苑寺的山门石阶
  { a: [-8, 270], b: [-36, 270], ha: 2, hb: 2, w: 2, stone: false },       // 村道
];
/** the regions the banner names when she walks in (zones first, then the open stretches by z) */
export function regionAt(x: number, z: number) {
  for (const zn of ZONES) if (zn.region && x > zn.x0 - 6 && x < zn.x1 + 6 && z > zn.z0 - 6 && z < zn.z1 + 6) return zn;
  if (z > 120) return { id: 'cuiyun', name: '翠云廊', sub: '三百里古柏 · 张飞手植' } as const;
  if (z > 20) return { id: 'climb', name: '七十二峰', sub: '大剑山 · 关前石阶' } as const;
  if (z > -150) return { id: 'north', name: '金牛道', sub: '出关北去 · 秦蜀古道' } as const;
  if (z > -265) return { id: 'plank', name: '石牛栈', sub: '凿崖为道 · 下临深溪' } as const;
  return { id: 'woods', name: '松岭', sub: '关北野外' } as const;
}

// ------------------------------------------------------------------ water
/** the brook across the southern fields (the road crosses it on a stone bridge) */
export const brookZ = (x: number) => 304 + 10 * Math.sin(x / 37) + 5 * Math.sin(x / 13 + 1);
/** the river down the northern valley, east of the road */
export const riverX = (z: number) => roadX(z) + (z > -260 ? 16 : 22) + 4 * Math.sin(z / 29);
export const BRIDGE = { z: 304, hw: 3.6, over: 6 };

export interface Cell { h: number; col: number; side: number; kind: 0 | 1 | 2 | 3; water?: number }
// kind: 0 ground, 1 road / paving, 2 water bed, 3 rock (cliff top)
const q = (h: number) => Math.round(h);

/** the ground of one 1 m column at its cell centre (x + 0.5, z + 0.5) */
export function cellAt(X: number, Z: number): Cell {
  const x = X + 0.5, z = Z + 0.5, xr = roadX(z), d = Math.abs(x - xr), base = floorH(z);
  // the hills: rising from the valley edge, sampled on 2 m blocks (wide terraces, no diagonal stairs)
  const bx = Math.floor(x / 2) * 2 + 1, bz = Math.floor(z / 2) * 2 + 1, bd = Math.abs(bx - roadX(bz)), W = valleyW(bz);
  const lump = 7 * fbm(bx / 70, bz / 70, 3, 3) + 3 * fbm(bx / 23, bz / 23, 2, 9);
  let hill = Math.max(0, (bd - W) * hillK(bz) + Math.max(0, lump) * smooth(0, 20, bd - W));
  hill = Math.min(hill, 70);
  // 觉苑寺 stands on a hill of its own: 2 m terraces falling away from its court (16 m) all round
  { const tz = ZONES[2], dx = Math.max(tz.x0 - bx, 0, bx - tz.x1), dz = Math.max(tz.z0 - bz, 0, bz - tz.z1), dd = Math.hypot(dx, dz);
    if (dd < 60) hill = Math.max(hill, Math.floor((tz.h - floorH(bz) - dd * 0.32) / 2) * 2); }
  // 大剑山: a wall of peaks across the map, open only in the narrow gap; 4 m blocks, 6 m rock bands
  const cx = Math.floor(x / 4) * 4 + 2, cz = Math.floor(z / 4) * 4 + 2, cd = Math.abs(cx - roadX(cz));
  const gap = 12 + Math.max(0, Math.abs(cz) - 18) * 0.55;
  let cliff = 0;
  if (cz > -170 && cz < 170) {
    const T = 118 * Math.exp(-((cz / 52) ** 2)) + 26 * Math.exp(-((cz / 140) ** 2)), j = 1 + 0.35 * fbm(cx / 28, cz / 28, 3, 21);
    cliff = T * j * smooth(gap, gap + 6, cd);
  }
  // the plank-road gorge: sheer rock right at the road's west edge, a cliff beyond the river on the east
  if (cz < -150 && cz > -268) {
    const t = smooth(-150, -170, cz) * smooth(-268, -248, cz), rx = riverX(cz);
    if (cx < roadX(cz) - 5) cliff = Math.max(cliff, t * (34 + 10 * fbm(cx / 20, cz / 20, 2, 5)));
    if (cx > rx + 7) cliff = Math.max(cliff, t * (40 + 12 * fbm(cx / 20, cz / 20, 2, 6)));
  }
  const cliffQ = cliff > 3 ? Math.round(cliff / 6) * 6 : 0;
  let h = q(base) + Math.max(q(hill), cliffQ), kind: Cell['kind'] = cliffQ > q(hill) ? 3 : 0;
  // 石牛栈: between the plank road and the river the ground falls away to the water's level (the drop under the planks)
  if (cz < -158 && cz > -262 && x > xr + 3.6 && x < riverX(z) - 5) { h = q(base) - 7; kind = 0; }
  // the grass: three tones in big patches (whole 8 m patches, never single cells); forest green high up
  const patch = fbm(Math.floor(x / 8) / 5, Math.floor(z / 8) / 5, 2, 11), rise = h - base;
  let col = rise > 10 ? PAL.forest : PAL.grass[patch < -0.2 ? 2 : patch > 0.25 ? 1 : 0], side = rise > 2 ? PAL.rockD : PAL.earth;
  if (kind === 3) { col = PAL.cliffTop; side = PAL.rock; }
  // fields round the village: strips 3 m wide along x, two crops
  if (z > 214 && z < 340 && x < -20 && x > -200 && rise < 2 && Math.abs(z - brookZ(x)) > 6) { col = PAL.field[Math.floor(z / 3) & 1]; side = PAL.fieldD; }
  if (z > 214 && z < 340 && x > 30 && x < 120 && rise < 2 && Math.abs(z - brookZ(x)) > 6) { col = PAL.field[(Math.floor(z / 3) + 1) & 1]; side = PAL.fieldD; }
  // zones: flat at their own height
  for (const zn of ZONES) if (x > zn.x0 && x < zn.x1 && z > zn.z0 && z < zn.z1) {
    h = base * 0 + zn.h; kind = 0; side = PAL.earth;
    if (zn.ground === 'court') { col = (Math.floor(x / 4) + Math.floor(z / 2)) & 1 ? PAL.court : PAL.courtD; kind = 1; side = PAL.slabD; }
    else if (zn.ground === 'earth') col = (fbm(Math.floor(x / 6) / 4, Math.floor(z / 6) / 4, 2, 13) > 0.1) ? PAL.earthD : PAL.earth;
    else if (zn.ground === 'grass') col = PAL.grass[0];
    break;
  }
  // the road: 1 m steps of its own (stone slabs in the pass, packed earth elsewhere)
  if (d < 3.6) {
    const stone = z < 80 && z > -60;
    h = q(base); kind = 1; side = stone ? PAL.slabD : PAL.earthD;
    col = stone ? ((Math.floor(z / 2) & 1) ? PAL.slab : PAL.slabD) : (d > 2.8 ? PAL.roadD : PAL.road);
  }
  for (const p of PATHS) {
    const ax = p.a[0], az = p.a[1], vx = p.b[0] - ax, vz = p.b[1] - az, L2 = vx * vx + vz * vz;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L2)), px = ax + vx * t, pz = az + vz * t;
    if (Math.hypot(x - px, z - pz) < p.w) { h = q(p.ha + (p.hb - p.ha) * t); kind = 1; col = p.stone ? ((Math.floor(t * 40) & 1) ? PAL.slab : PAL.slabD) : PAL.road; side = p.stone ? PAL.slabD : PAL.earthD; }
  }
  // the brook (not under the bridge's deck) and the northern river
  const bk = Math.abs(z - brookZ(x));
  if (bk < 3.4 && !(d < BRIDGE.hw)) { const lv = q(floorH(z)); h = lv - 2; kind = 2; col = PAL.bed; side = PAL.earthD; return { h, col, side, kind, water: lv - 0.8 }; }
  if (bk < 4.6 && d >= BRIDGE.hw && kind === 0) { col = PAL.sand; }
  if (z < -110) {
    const rd = Math.abs(x - riverX(z)), lv = q(base) - 2;
    if (rd < 5) return { h: lv - 1, col: PAL.bed, side: PAL.rockD, kind: 2, water: lv - 0.3 };
    if (rd < 7.5 && kind === 0) { h = Math.min(h, lv + 1); col = PAL.sand; side = PAL.rockD; }
  }
  return { h, col, side, kind };
}
/** a 0..1 hash for scattering (trees, rocks) */
export const scatter = hash2;
