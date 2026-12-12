// 剑门关地图上手工摆的地点：剑阁城、翠云村、觉苑寺、剑门关楼、石牛栈、野狐岭山贼营、废驿、溪上石桥，翠云廊两排古柏。
// 每个地点一个网格（一次绘制），镜头远了整个不画；碰撞方块交给 world.ts。
import * as THREE from 'three';
import { Geo } from './geo';
import { Frame, C, hall, wall, gate, pagoda, palisade, tent, watchtower, banner, roof, cypress, type Box } from './buildings';
import { cellAt, roadX, BRIDGE, brookZ, riverX, floorH } from './jianmen';

export const groundAt = (x: number, z: number) => cellAt(Math.floor(x), Math.floor(z)).h;
export interface Site { id: string; mesh: THREE.Mesh; cx: number; cz: number; r: number }
export interface Built { sites: Site[]; hits: Box[]; lamps: Array<[number, number, number]> }

function site(id: string, fn: (g: Geo, hits: Box[], lamps: Array<[number, number, number]>) => void, out: Built) {
  const g = new Geo(), hits: Box[] = [];
  fn(g, hits, out.lamps);
  const m = g.mesh({ hole: id !== 'cuiyun' && id !== 'bridge' && id !== 'plank' }); if (!m) return;
  m.name = 'site_' + id; out.hits.push(...hits);
  const s = m.geometry.boundingSphere!; out.sites.push({ id, mesh: m, cx: s.center.x, cz: s.center.z, r: s.radius });
}

export function buildSites(): Built {
  const out: Built = { sites: [], hits: [], lamps: [] };
  // ---------------------------------------------------------------- 剑阁城: walls round 156 × 140 m, the north gate on the road, streets
  site('city', (g, hits, lamps) => {
    const y = 0, x0 = -78, x1 = 78, z0 = 350, z1 = 490, t = 3, h = 6.5;
    const N = new Frame(g, 0, y, z0, 0, hits);
    wall(N, x0, -6, t, h, { cren: true }); wall(N, 6, x1, t, h, { cren: true });
    gate(N, 14, t + 1, h, { open: 5, arch: 4.2, tower: 2, lit: true });
    wall(new Frame(g, 0, y, z1, 2, hits), x0, x1, t, h, { cren: true });
    wall(new Frame(g, x0, y, (z0 + z1) / 2, 3, hits), -(z1 - z0) / 2, (z1 - z0) / 2, t, h, { cren: true });
    wall(new Frame(g, x1, y, (z0 + z1) / 2, 1, hits), -(z1 - z0) / 2, (z1 - z0) / 2, t, h, { cren: true });
    for (const [cx, cz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) new Frame(g, cx, y, cz, 0, hits).box(-3, -0.5, -3, 3, h + 1.5, 3, C.brick, { hit: true, top: C.stoneD });
    // the main street north–south and a cross street; houses facing them in rows
    for (let z = 366; z < 480; z += 12) for (const s of [-1, 1]) {
      const r = (s < 0 ? 1 : 3) as 1 | 3, lit = ((z / 12) & 1) === 0;
      hall(new Frame(g, s * 14, y, z, r, hits), { w: 9, d: 7, h: 3.2, cols: (z / 12 & 3) === 1, lit, tiers: 2 });
      if (Math.abs(z - 420) > 10) for (const ox of [30, 50]) hall(new Frame(g, s * ox, y, z, r, hits), { w: 8, d: 7, h: 3, roof: (z / 12 & 1) ? 'tile' : 'thatch', lit: false });
      if (lit) lamps.push([s * 9.6, y + 2.6, z + 4.4]);
    }
    // the drum tower at the crossing and its yard
    const T = new Frame(g, 0, y, 420, 0, hits);
    T.box(-7, -0.5, -7, 7, 4.5, 7, C.brick, { hit: true, top: C.stoneD });
    hall(T.at(0, 4.5, 0), { w: 10, d: 10, h: 3, cols: true, tiers: 3, hip: 2, lit: true });
    lamps.push([0, y + 6.5, 427]);
    for (let z = 360; z < 486; z += 18) for (const s of [-1, 1]) banner(new Frame(g, s * 4.6, y, z, 0, hits), 5);
  }, out);
  // ---------------------------------------------------------------- 翠云村: farmhouses round a threshing floor, fences, a well
  site('village', (g, hits, lamps) => {
    const y = 2;
    const H: Array<[number, number, 0 | 1 | 2 | 3, number]> = [[-98, 252, 0, 8], [-80, 250, 0, 7], [-62, 252, 0, 8], [-104, 274, 1, 7], [-48, 276, 3, 8], [-90, 292, 2, 9], [-66, 292, 2, 7]];
    for (const [x, z, r, w] of H) { hall(new Frame(g, x, y, z, r, hits), { w, d: 6, h: 2.7, roof: 'thatch', wall: C.earth, lit: (x & 1) === 0, tiers: 2 }); lamps.push([x, y + 1.6, z + (r === 0 ? 3.4 : r === 2 ? -3.4 : 0)]); }
    const W = new Frame(g, -76, y, 272, 0, hits);
    W.box(-0.9, -0.3, -0.9, 0.9, 0.8, 0.9, C.stoneD, { hit: true, top: C.dark });
    W.box(-1.2, 0.8, -0.1, 1.2, 2.4, 0.1, C.woodD);
    for (let i = 0; i < 4; i++) new Frame(g, -76 + (i - 1.5) * 3, y, 266, 0, hits).box(-0.7, 0, -0.7, 0.7, 1.4, 0.7, 0xc8ac68, { top: 0xd8c084, hit: true });
    for (let x = -110; x < -36; x += 1.6) new Frame(g, x, y, 242, 0, hits).box(-0.06, 0, -0.06, 0.06, 1.0, 0.06, C.woodD);
    new Frame(g, -73, y, 242, 0, hits).box(-37, 0.6, -0.04, 37, 0.72, 0.04, C.wood);
  }, out);
  // ---------------------------------------------------------------- 觉苑寺: the gate, two courts, the great hall, a pagoda, the bell house
  site('temple', (g, hits, lamps) => {
    const y = 16, x0 = 94, x1 = 152, z0 = 168, z1 = 232;
    const S = new Frame(g, 0, y, 0, 0, hits);
    for (const [a, b, c, d] of [[x0, z0, x1, z0 + 0.8], [x0, z1 - 0.8, x1, z1], [x1 - 0.8, z0, x1, z1]] as const) S.box(a, -0.5, b, c, 2.6, d, 0xb04a34, { hit: true, top: C.tileD });
    S.box(x0, -0.5, z0, x0 + 0.8, 2.6, 195, 0xb04a34, { hit: true, top: C.tileD }); S.box(x0, -0.5, 205, x0 + 0.8, 2.6, z1, 0xb04a34, { hit: true, top: C.tileD });
    // the mountain gate on the west wall, at the top of the stairs
    gate(new Frame(g, x0 + 0.4, y, 200, 3, hits), 10, 2.4, 2.6, { open: 3.4, arch: 2.4, tower: 1, col: 0xb04a34, lit: true });
    lamps.push([x0 - 2, y + 2.5, 197.5], [x0 - 2, y + 2.5, 202.5]);
    // the hall of the Buddha (back, east), the side halls, the bell and drum houses, the pagoda, a great censer
    hall(new Frame(g, 138, y, 200, 3, hits), { w: 18, d: 11, h: 5, cols: true, base: 1.2, tiers: 3, hip: 2, lit: true });
    lamps.push([130, y + 3, 200]);
    hall(new Frame(g, 118, y, 176, 0, hits), { w: 14, d: 7, h: 3.6, cols: true, tiers: 2 });
    hall(new Frame(g, 118, y, 224, 2, hits), { w: 14, d: 7, h: 3.6, cols: true, tiers: 2 });
    pagoda(new Frame(g, 108, y, 186, 0, hits), 7, 4.4);
    const bell = new Frame(g, 108, y, 216, 0, hits);
    for (const [a, b] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) bell.box(a - 0.2, 0, b - 0.2, a + 0.2, 3, b + 0.2, C.red, { hit: true });
    bell.box(-0.7, 1.3, -0.7, 0.7, 2.6, 0.7, 0x5a6a4e); roof(bell.at(0, 3, 0), 2.4, 2.4, 0, 'tile', 2, 2);
    const cen = new Frame(g, 124, y, 200, 0, hits); cen.box(-1, 0, -1, 1, 1.4, 1, 0x5a6a4e, { hit: true, top: 0x3c4838 }); cen.box(-0.4, 1.4, -0.4, 0.4, 2.1, 0.4, 0x5a6a4e);
    for (const [x, z] of [[100, 176], [146, 176], [100, 224], [146, 226]]) cypress(g, x, y, z, 1.1);
  }, out);
  // ---------------------------------------------------------------- 剑门关: the wall across the gap, the three-storey gate tower
  site('gate', (g, hits, lamps) => {
    const y = 22, rx = roadX(0), F = new Frame(g, rx, y, 0, 0, hits);
    gate(F, 26, 8, 9, { open: 5.5, arch: 5, tower: 3, lit: true });
    // short flanking walls up into the rock
    wall(F, -40, -13, 6, 11, { cren: true }); wall(F, 13, 40, 6, 11, { cren: true });
    for (const s of [-1, 1]) { banner(F.at(s * 6, 9.9, 3.6), 4); lamps.push([rx + s * 3.4, y + 3.6, 4.4]); }
    // the stele and the lion-like guardians before it on the south side
    F.box(-8.5, 0, 10, -7.5, 3.6, 11.4, C.stoneL, { hit: true }); F.box(-9, 0, 9.6, -7, 0.6, 11.8, C.stoneD);
    for (const s of [-1, 1]) F.box(s * 4.6 - 0.6, 0, 8.4, s * 4.6 + 0.6, 1.5, 9.6, C.stone, { hit: true, top: C.stoneL });
  }, out);
  // ---------------------------------------------------------------- 石牛栈: planks along the gorge, posts into the rock, a rail on the drop side
  site('plank', (g, hits) => {
    for (let z = -158; z > -262; z -= 2) {
      const x = roadX(z), y = Math.round(floorH(z));
      const F = new Frame(g, x, y, z, 0, hits);
      F.box(-3.6, -0.15, -1, 3.6, 0.1, 1, C.wood, { top: (Math.round(z / 2) & 1) ? C.woodL : C.wood });
      if ((Math.round(z) & 3) === 0) { F.box(3.2, 0, -0.1, 3.4, 1.0, 0.1, C.woodD); F.box(-3.8, -2.6, -0.2, -3.4, 0, 0.2, C.woodD); F.box(-3.6, -2.6, -0.2, 3.6, -2.3, 0.2, C.woodD); }
      F.box(3.2, 0.85, -1, 3.4, 1.0, 1, C.wood, { hit: true });
    }
  }, out);
  // ---------------------------------------------------------------- 野狐岭: the bandits' camp
  site('camp', (g, hits, lamps) => {
    const y = 7, x0 = -86, x1 = -36, z0 = -358, z1 = -302;
    palisade(new Frame(g, 0, y, z0, 0, hits), x0, x1, 2.6);
    palisade(new Frame(g, 0, y, z1, 0, hits), x0, -64, 2.6); palisade(new Frame(g, 0, y, z1, 0, hits), -56, x1, 2.6);
    for (const x of [x0, x1]) palisade(new Frame(g, x, y, (z0 + z1) / 2, 1, hits), -(z1 - z0) / 2, (z1 - z0) / 2, 2.6);
    for (const x of [x0, x1]) for (let z = z0; z < z1; z += 0.5) hits.push({ x0: x - 0.3, z0: z, x1: x + 0.3, z1: z + 0.5 });
    for (const [a, b] of [[x0, -64], [-56, x1]] as const) hits.push({ x0: a, z0: z1 - 0.3, x1: b, z1: z1 + 0.3 });
    hits.push({ x0, z0: z0 - 0.3, x1, z1: z0 + 0.3 });
    for (const [x, z, w] of [[-76, -346, 5], [-62, -348, 6], [-46, -340, 5], [-78, -320, 4], [-44, -318, 5]] as const) tent(new Frame(g, x, y, z, 0, hits), w, 4);
    watchtower(new Frame(g, -66, y, -306, 0, hits), 4.5); watchtower(new Frame(g, -40, y, -354, 0, hits), 4.5);
    const fire = new Frame(g, -60, y, -330, 0, hits); fire.box(-1, 0, -1, 1, 0.3, 1, 0x3a3430); fire.box(-0.5, 0.3, -0.5, 0.5, 0.9, 0.5, 0xd8602a);
    lamps.push([-60, y + 1.2, -330]);
    for (const x of [-68, -52]) banner(new Frame(g, x, y, -303, 0, hits), 5, C.yel);
  }, out);
  // ---------------------------------------------------------------- 废驿: a walled yard, the station hall half fallen, stables
  site('station', (g, hits, lamps) => {
    const y = 3, F = new Frame(g, -10, y, -424, 0, hits);
    wall(F.at(0, 0, -20), -20, 20, 0.9, 2.2, { col: C.earth, cap: 'tile' });
    wall(F.at(-20, 0, 0), -20, 20, 0.9, 2.2, { col: C.earth, cap: 'tile' });
    wall(F.at(0, 0, 20), -20, -5, 0.9, 2.2, { col: C.earth, cap: 'tile' }); wall(F.at(0, 0, 20), 5, 14, 0.9, 1.4, { col: C.earth });
    new Frame(g, 10, y, -424, 1, hits).box(-20, -0.5, -0.45, 6, 2.2, 0.45, C.earth, { hit: true, top: C.tileD });
    hall(F.at(0, 0, -12), { w: 16, d: 8, h: 3.4, cols: true, tiers: 2 });
    hall(F.at(-11, 0, 6), { w: 7, d: 10, h: 2.6, roof: 'thatch', wall: C.earth, burnt: true });
    F.box(4, 0, 6, 12, 0.5, 9, C.woodD); F.box(6, 0.5, 6.5, 9, 1.2, 8, C.dark);
    lamps.push([32, y + 2, -411]);
  }, out);
  // ---------------------------------------------------------------- the stone bridge over the brook
  site('bridge', (g, hits) => {
    const z = BRIDGE.z, x = roadX(z), y = Math.round(floorH(z)), F = new Frame(g, x, y, z, 0, hits);
    F.box(-3.6, -2.5, -BRIDGE.over, 3.6, -0.02, BRIDGE.over, C.stone, { top: C.stoneL });
    for (const s of [-1, 1]) { F.box(s * 3.6 - (s > 0 ? 0.4 : 0), 0, -BRIDGE.over, s * 3.6 + (s < 0 ? 0.4 : 0), 0.8, BRIDGE.over, C.stoneD, { hit: true }); }
    F.box(-1.6, -2.5, -0.6, 1.6, -1.0, 0.6, C.dark);
  }, out);
  // ---------------------------------------------------------------- 翠云廊: two rows of old cypresses along the road (south of the pass)
  site('cuiyun', g => {
    for (let z = 344; z > 30; z -= 9) for (const s of [-1, 1]) {
      const x = roadX(z) + s * (5.6 + ((z * 7) % 3)), h = groundAt(x, z);
      if (Math.abs(z - brookZ(x)) < 6) continue;
      if (z < 120 && groundAt(x, z) - floorH(z) > 3) continue;
      cypress(g, x, h, z, 0.9 + ((Math.abs(z) * 13) % 5) * 0.06);
    }
  }, out);
  void riverX;
  return out;
}
