// Ruined Temple T2 Continuous 1-World Skyward Ascent Stages + Brand-New Clifftop Sky-Altar Phase-2 Arena ("云海断崖雷坛")
// Built in authentic Han Ruined Temple architectural voxel craft (0.14m greedy-meshed cells, matching hj_temple_kit.ts & templeSetpiece.ts):
//   - Staggered weathered Han courtyard flagstones (paveHanFlagstones), stepped Han tiled roofs with 筒瓦垄 tile ridges & broken rafters,
//     plus-section crimson lacquer columns on stone plinths (柱础) with 斗拱 brackets, carved Han stone gate towers (汉阙),
//     crouching stone guardian beasts (辟邪), three-legged bronze ritual cauldrons (铜鼎), turtle-base steles (龟趺碑),
//     tattered Yellow Turban talisman banners (黄幡), iron fire bowls (火盆), ornate 8-sided Great Bronze Bell with 钟乳 studs,
//     and multi-strata geological rock crags plunging into the moonlit volumetric cloud sea!
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { toon } from '../look/toon';
import type { Rect } from '../asm/types';

export const P2_TEMPLE_OFFSET_Y = 26.0;
export const P2_TEMPLE_OFFSET_Z = -118.0;

/** Shared exact mathematical floor height for Zone 1 (flat level charred-flagstone terrace at z=-17.5..-23.5 for zero-clip beam slide!). */
export function templeZone1FloorY(z: number): number {
  if (z >= -6.0) return 0.0;
  if (z >= -17.5) return ((z - (-6.0)) / (-17.5 - (-6.0))) * 4.25;
  if (z >= -23.5) return 4.25;
  if (z >= -35.5) return 4.25 + ((z - (-23.5)) / (-35.5 - (-23.5))) * 4.25;
  return 8.5;
}

/** Shared exact mathematical floor height for Zone 2 (identical on Left & Right branches so boots ALWAYS stand cleanly on stone!). */
export function templeZone2FloorY(z: number): number {
  const u = Math.max(0, Math.min(1, (-36.5 - z) / 47.0));
  return 8.5 + u * 10.7;
}

/** Shared exact mathematical floor height for Zone 3 (cloud-piercing crag steps -> Clifftop Sky-Altar). */
export function templeZone3FloorY(z: number): number {
  const u = Math.max(0, Math.min(1, (-83.5 - z) / (Math.abs(P2_TEMPLE_OFFSET_Z + 0.6) - 83.5)));
  return 19.2 + u * (P2_TEMPLE_OFFSET_Y - 19.2);
}

/** Local altar-space positions for the 3 bronze bells inside the unified Bianzhong rack at (+5.4, 0, -4.0) */
export const BIANZHONG_RACK_POS: readonly [number, number, number] = [5.4, 0.0, -4.0];
export const LEFT_CHIME_POS: ReadonlyArray<readonly [number, number, number]> = [
  [5.4, 1.55, -2.6],
  [5.4, 1.65, -4.0],
  [5.4, 1.55, -5.4],
];

/** Kept for API compatibility (cyan neon pillars removed per director rule 7) */
export const RIGHT_PILLAR_POS: ReadonlyArray<readonly [number, number, number]> = [
  [ 5.4, 1.15, -2.6],
  [ 5.4, 1.15, -4.0],
  [ 5.4, 1.15, -5.4],
];

export interface TempleP2SolidSpec {
  x: number;
  z: number;
  hx: number;
  hz: number;
  maxY: number;
}

export interface TempleDeckFractureSlabSpec {
  id: 'outer' | 'inner';
  side: -1 | 1;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  cx: number;
  cz: number;
}

/** 28m+ 方案 A：真实从院子台面外沿切出的两级嵌合碎石块（一阶段/起升瞬间严丝合缝嵌在 y=0 台面上，升起时按真实重力裂离下坠，留下真实缺口） */
export const TEMPLE_DECK_FRACTURE_SLABS: ReadonlyArray<TempleDeckFractureSlabSpec> = [
  // 西侧外沿块（严格对齐西翼外沿 x=-12.6 与主台西沿 x=-10.5）与内角块（严丝合缝嵌在主台西南角缺口 x=-10.5..-7.5, z=2.8..4.6）
  { id: 'outer', side: -1, x0: -12.6, x1: -10.5, z0: 1.5, z1: 4.4, cx: -11.55, cz: 2.95 },
  { id: 'inner', side: -1, x0: -10.5, x1:  -7.5, z0: 2.8, z1: 4.6, cx:  -9.00, cz: 3.70 },
  // 东侧对称外沿块与内角块
  { id: 'outer', side:  1, x0:  10.5, x1:  12.6, z0: 1.5, z1: 4.4, cx:  11.55, cz: 2.95 },
  { id: 'inner', side:  1, x0:   7.5, x1:  10.5, z0: 2.8, z1: 4.6, cx:   9.00, cz: 3.70 },
];

export const P2_TEMPLE_CLIFF_LAYOUT: {
  dryRects: Rect[];
  solids: TempleP2SolidSpec[];
  heroStand: readonly [number, number];
  bossStand: readonly [number, number];
} = {
  dryRects: [
    // Main broad Clifftop Altar Platform north of the fractured SW/SE corner notches (x: -10.5..+10.5, z: -10.5..+2.8)
    { x0: -10.5, z0: -10.5, x1: 10.5, z1: 2.8 },
    // South-center courtyard apron between the real SW/SE fractured notches (x: -7.5..+7.5, z: 2.5..+4.2)
    { x0: -7.5, z0: 2.5, x1: 7.5, z1: 4.2 },
    // North Overhanging Cliff Promontory looking out across the Moonlit Cloud Sea
    { x0: -6.8, z0: -13.2, x1: 6.8, z1: -10.0 },
    // West & East Stepped Cliff Wing Ledges
    { x0: -12.6, z0: -7.5, x1: -10.0, z1: 1.5 },
    { x0:  10.0, z0: -7.5, x1:  12.6, z1: 1.5 },
    // Narrow South Sky-Bridge Tail connecting down from the Cloud Crag Steps
    { x0: -4.2, z0: 3.8, x1: 4.2, z1: 14.2 },
  ],
  solids: [
    // 28c: 碰撞 1:1 对齐一/二阶段共享庭院物件（钟亭 + 双汉阙铜顶 + 四座石灯，绝无隐形空气墙或凭空物件）
    { x: -4.4, z: -3.6, hx: 1.65, hz: 1.15, maxY: 3.4 },
    { x: -8.6, z:  1.8, hx: 1.0,  hz: 1.0,  maxY: 3.8 },
    { x:  8.6, z:  1.8, hx: 1.0,  hz: 1.0,  maxY: 3.8 },
    { x: -5.4, z: -10.2, hx: 0.42, hz: 0.42, maxY: 1.9 },
    { x:  5.4, z: -10.2, hx: 0.42, hz: 0.42, maxY: 1.9 },
    { x: -3.6, z:   4.4, hx: 0.42, hz: 0.42, maxY: 1.9 },
    { x:  3.6, z:   4.4, hx: 0.42, hz: 0.42, maxY: 1.9 },
  ],
  heroStand: [-2.6, 0.6],
  bossStand: [ 2.6, -1.0],
};

const C = 0.14;
const G = (m: number) => Math.round(m / C);

const BELL_C = {
  deep:   0x1b221c,
  dark:   0x2b3729,
  body:   0x43533d,
  lit:    0x607354,
  patina: 0x285c4c,
  gilt:   0xb89648,
};

export interface ContinuousTempleWorld {
  root: THREE.Group;
  zone1Ascent: THREE.Group;
  zone2Branches: THREE.Group;
  zone3CloudSteps: THREE.Group;
  zone4CliffAltar: THREE.Group;
  zone4CloudPeaks: THREE.Group;
  bianzhongRack: THREE.Group;
  bianzhongBells: THREE.Group[];
  sweepingBeam: THREE.Group;
  leftChimes: THREE.Group[];
  rightPillars: THREE.Group[];
  forkChevrons: THREE.Group;
  swingingBell: THREE.Group;
  altarLight: THREE.PointLight;
  dispose: () => void;
}

function makeBox(w: VoxWorld) {
  return (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number | null, glow = 0) => {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    if (col === null) w.box(ax, ay, az, bx, by, bz, null);
    else w.box(ax, ay, az, bx, by, bz, col, glow);
  };
}
type CellBx = ReturnType<typeof makeBox>;

function finishStageVox(w: VoxWorld, glow = 1.45, castShadow = false): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow })) {
    if (m.name === 'shadowTile') {
      if (!castShadow) {
        m.geometry.dispose();
        continue;
      }
      m.visible = false;
      m.castShadow = true;
      m.receiveShadow = false;
      m.frustumCulled = false;
      m.userData.noBatch = true;
      g.add(m);
      continue;
    }
    m.castShadow = castShadow && !m.userData.shadowTiled;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

// ================================================================== Authentic Han Ruined Temple Architectural Kit (0.14m cells)

/** Staggered weathered Han temple flagstones matching the original Ruined Temple courtyard craft (zero flat grey slabs!). */
function paveHanFlagstones(
  w: VoxWorld, x0: number, x1: number, z0: number, z1: number, yTop: number,
  sw = 10, sd = 8,
) {
  const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
  const az = Math.min(z0, z1), bz = Math.max(z0, z1);
  for (let z = az; z <= bz; z++) {
    const row = Math.floor(z / sd);
    const off = (row & 1) ? Math.floor(sw / 2) : 0;
    const jz = ((z % sd) + sd) % sd === 0;
    for (let x = ax; x <= bx; x++) {
      const jx = (((x + off) % sw) + sw) % sw === 0;
      const tileId = Math.abs(Math.floor((x + off) / sw) * 13 + row * 7) % 3;
      const col = (jz || jx) ? HC.joint : (tileId === 0 ? HC.slab : tileId === 1 ? HC.slabB : HC.slabC);
      w.set(x, yTop, z, col);
    }
  }
}

/** Authentic stepped Han grey tiled roof with 筒瓦垄 light tile ridges every 3 cells, dark eave trim, ridge finials & optional broken rafters! */
function addHanRoof(
  B: CellBx, x0: number, x1: number, z0: number, z1: number, y0: number,
  tiers: ReadonlyArray<readonly [number, number]>,
  o: { cutW?: boolean; cutE?: boolean; ridgeAlongX?: boolean } = {},
) {
  const alongX = o.ridgeAlongX !== false;
  let ix = 0, iz = 0, ya = y0;
  for (let i = 0; i < tiers.length; i++) {
    const [inset, th] = tiers[i];
    if (i > 0) {
      if (alongX) { iz += inset; if (i < 2) ix += inset; }
      else { ix += inset; if (i < 2) iz += inset; }
    }
    const a = x0 + (o.cutW ? 0 : ix), b = x1 - (o.cutE ? 0 : ix);
    const c = z0 + iz, e = z1 - iz;
    if (a + 1 >= b || c + 1 >= e) break;
    B(a, ya, c, b, ya + th - 1, e, HC.tile);
    // 筒瓦垄 light tile ridges
    if (alongX) {
      for (let x = a + 1; x <= b - 1; x += 3) B(x, ya + th - 1, c, x, ya + th - 1, e, HC.tileL);
    } else {
      for (let z = c + 1; z <= e - 1; z += 3) B(a, ya + th - 1, z, b, ya + th - 1, z, HC.tileL);
    }
    if (i === 0) {
      B(a, ya, c, b, ya, c, HC.tileD); B(a, ya, e, b, ya, e, HC.tileD);
      if (!o.cutW) B(a, ya, c, a, ya, e, HC.tileD);
      if (!o.cutE) B(b, ya, c, b, ya, e, HC.tileD);
    }
    ya += th;
  }
  const a = x0 + (o.cutW ? 0 : ix), b = x1 - (o.cutE ? 0 : ix);
  const c = z0 + iz, e = z1 - iz;
  if (alongX && b > a + 2) {
    const cz = Math.round((c + e) * 0.5);
    B(a + (o.cutW ? 0 : 1), ya, cz - 1, b - (o.cutE ? 0 : 1), ya + 1, cz + 1, HC.tileD);
    B(a + (o.cutW ? 0 : 1), ya + 2, cz, b - (o.cutE ? 0 : 1), ya + 2, cz, HC.tileL);
    if (!o.cutW) B(a, ya, cz - 1, a + 1, ya + 3, cz + 1, HC.tileD);
    if (!o.cutE) B(b - 1, ya, cz - 1, b, ya + 3, cz + 1, HC.tileD);
  } else if (!alongX && e > c + 2) {
    const cx = Math.round((a + b) * 0.5);
    B(cx - 1, ya, c + 1, cx + 1, ya + 1, e - 1, HC.tileD);
    B(cx, ya + 2, c + 1, cx, ya + 2, e - 1, HC.tileL);
    B(cx - 1, ya, c, cx + 1, ya + 3, c + 1, HC.tileD);
    B(cx - 1, ya, e - 1, cx + 1, ya + 3, e, HC.tileD);
  }
  // Protruding charred rafters at broken roof cut!
  if (o.cutW) for (let z = z0 + 2, k = 0; z < z1 - 1; z += 4, k++) B(x0 - 3 - (k % 2) * 2, y0, z, x0, y0 + 1, z, HC.char);
  if (o.cutE) for (let z = z0 + 2, k = 0; z < z1 - 1; z += 4, k++) B(x1, y0, z, x1 + 3 + (k % 2) * 2, y0 + 1, z, HC.char);
}

/** Authentic plus-section crimson lacquer Han column on stepped stone plinth (柱础) with optional 斗拱 bracket & snapped charred top! */
function addCrimsonColumn(B: CellBx, cx: number, yBase: number, cz: number, h: number, o: { broken?: boolean; bracket?: boolean; char?: boolean } = {}) {
  B(cx - 2, yBase, cz - 2, cx + 2, yBase + 1, cz + 2, HC.stoneD);
  B(cx - 1, yBase + 2, cz - 1, cx + 1, yBase + 2, cz + 1, HC.stoneL);
  const top = o.broken ? yBase + h - 2 : yBase + h;
  const col = o.char ? HC.charL : HC.red;
  B(cx - 1, yBase + 3, cz - 1, cx + 1, top, cz + 1, col);
  B(cx - 1, yBase + 3, cz - 1, cx + 1, yBase + 4, cz + 1, HC.redD);
  if (o.broken) {
    B(cx - 1, top + 1, cz - 1, cx + 1, top + 2, cz + 1, HC.char);
    B(cx - 1, top + 3, cz - 1, cx, top + 4, cz, HC.char);
  } else if (o.bracket) {
    const by = top + 1;
    B(cx - 2, by, cz - 2, cx + 2, by + 1, cz + 2, HC.woodD);
    B(cx - 4, by + 2, cz - 1, cx + 4, by + 2, cz + 1, HC.wood);
    B(cx - 1, by + 2, cz - 4, cx + 1, by + 2, cz + 4, HC.wood);
  }
}

/** Authentic Han stone 汉阙 ritual gate-pillar (stepped plinth -> coursed shaft -> relief panel -> bracket collar -> tiled cap + optional copper finial / storm rod!). */
function addHanQuePillar(
  B: CellBx, cx: number, yBase: number, cz: number, h: number,
  o: { subSide?: -1 | 1; glowCap?: number; copperFinial?: boolean; broken?: boolean } = {},
) {
  const hw = 4, hd = 4;
  B(cx - hw - 1, yBase, cz - hd - 1, cx + hw + 1, yBase + 2, cz + hd + 1, HC.stoneD);
  B(cx - hw, yBase + 3, cz - hd, cx + hw, yBase + 3, cz + hd, HC.stoneL);
  B(cx - hw, yBase + 4, cz - hd, cx + hw, yBase + h, cz + hd, HC.stone);
  for (let y = yBase + 8; y < yBase + h - 3; y += 5) {
    B(cx - hw, y, cz - hd, cx + hw, y, cz + hd, HC.stoneD);
  }
  // Carved recessed relief frame on front/back faces + bracket collar
  B(cx - 2, yBase + 9, cz + hd, cx + 2, yBase + h - 6, cz + hd, HC.stoneD);
  B(cx - 1, yBase + 10, cz + hd, cx + 1, yBase + h - 7, cz + hd, HC.stoneL);
  B(cx - hw - 1, yBase + h + 1, cz - hd - 1, cx + hw + 1, yBase + h + 2, cz + hd + 1, HC.stoneDD);
  // Protruding carved stone bracket blocks
  for (const a of [-3, 0, 3]) {
    B(cx + a, yBase + h + 2, cz - hd - 2, cx + a, yBase + h + 3, cz + hd + 2, HC.stoneD);
    B(cx - hw - 2, yBase + h + 2, cz + a, cx + hw + 2, yBase + h + 3, cz + a, HC.stoneD);
  }
  addHanRoof(B, cx - hw - 3, cx + hw + 3, cz - hd - 3, cz + hd + 3, yBase + h + 4, [[0, 2], [2, 2]], { cutE: o.broken });
  if (o.subSide) {
    const sx = cx + o.subSide * (hw + 4);
    const sh = Math.round(h * 0.64);
    B(sx - 3, yBase, cz - 3, sx + 3, yBase + sh, cz + 3, HC.stone);
    for (let y = yBase + 6; y < yBase + sh - 2; y += 5) B(sx - 3, y, cz - 3, sx + 3, y, cz + 3, HC.stoneD);
    addHanRoof(B, sx - 4, sx + 4, cz - 4, cz + 4, yBase + sh + 1, [[0, 2], [1, 1]]);
  }
  if (o.copperFinial) {
    // 28a: 汉阙铜顶（对照 定调_破庙_C_云上.jpg：宽铜座 + 阶梯暖金青铜体 + 尖铜刹，横平竖直大块，冷雨夜里一眼认出是铜）
    B(cx - 3, yBase + h + 7, cz - 3, cx + 3, yBase + h + 8, cz + 3, 0x8a5f2c);
    B(cx - 2, yBase + h + 9, cz - 2, cx + 2, yBase + h + 11, cz + 2, 0xc89342);
    B(cx - 2, yBase + h + 11, cz - 2, cx + 2, yBase + h + 11, cz + 2, 0xe4b862, 1);
    B(cx - 1, yBase + h + 12, cz - 1, cx + 1, yBase + h + 14, cz + 1, 0xefd080, 1);
    B(cx, yBase + h + 15, cz, cx, yBase + h + 16, cz, 0xffe49c, 1);
  } else if (o.glowCap) {
    // Crackling lightning rod / Yellow Turban thunder finial crowning the pillar
    B(cx - 1, yBase + h + 8, cz - 1, cx + 1, yBase + h + 11, cz + 1, o.glowCap, 1);
    B(cx, yBase + h + 12, cz, cx, yBase + h + 13, cz, 0xffffff, 1);
  }
}

/** Authentic iron temple fire bowl (火盆) on carved stone pedestal with ember bed & stepped plus-shaped flame! */
function addIronFireBowl(B: CellBx, cx: number, yBase: number, cz: number, postH = 5) {
  B(cx - 2, yBase, cz - 2, cx + 2, yBase + 1, cz + 2, HC.stoneD);
  B(cx - 1, yBase + 2, cz - 1, cx + 1, yBase + postH, cz + 1, HC.stone);
  const y = yBase + postH + 1;
  B(cx - 3, y, cz - 3, cx + 3, y + 2, cz + 3, HC.iron);
  B(cx - 4, y + 2, cz - 4, cx + 4, y + 2, cz - 4, HC.ironL);
  B(cx - 4, y + 2, cz + 4, cx + 4, y + 2, cz + 4, HC.ironL);
  B(cx - 4, y + 2, cz - 4, cx - 4, y + 2, cz + 4, HC.ironL);
  B(cx + 4, y + 2, cz - 4, cx + 4, y + 2, cz + 4, HC.ironL);
  B(cx - 2, y + 2, cz - 2, cx + 2, y + 2, cz + 2, HC.ember, 1);
  B(cx - 1, y + 3, cz, cx + 1, y + 4, cz, HC.flame, 1);
  B(cx, y + 3, cz - 1, cx, y + 4, cz + 1, HC.flame, 1);
  B(cx, y + 5, cz, cx, y + 5, cz, HC.flameL, 1);
}

/** Authentic Yellow Turban tattered ritual banner pole (黄幡) with 3-step torn cloth hem & crimson ink talisman stroke! */
function addYellowBannerPole(B: CellBx, cx: number, yBase: number, cz: number, h = 22, faceZ: 1 | -1 = 1) {
  B(cx - 2, yBase, cz - 2, cx + 2, yBase + 1, cz + 2, HC.stoneD);
  B(cx, yBase + 2, cz, cx, yBase + h, cz, HC.woodD);
  B(cx - 4, yBase + h - 2, cz + faceZ, cx + 4, yBase + h - 2, cz + faceZ, HC.wood);
  const fz = cz + faceZ * 2;
  const topY = yBase + h - 3;
  const len = Math.round(h * 0.56);
  B(cx - 3, topY - len + 3, fz, cx - 2, topY, fz, HC.yel);
  B(cx - 1, topY - len,     fz, cx + 1, topY, fz, HC.yel);
  B(cx + 2, topY - len + 4, fz, cx + 3, topY, fz, HC.yel);
  B(cx - 3, topY - 1, fz, cx + 3, topY - 1, fz, HC.yelD);
  // Crimson ink talisman stroke down center
  B(cx, topY - len + 4, fz, cx, topY - 3, fz, HC.ink);
  B(cx - 1, topY - 5, fz, cx + 1, topY - 5, fz, HC.ink);
  B(cx - 1, topY - 8, fz, cx + 1, topY - 8, fz, HC.ink);
}

/** Authentic crouching Han stone guardian beast (辟邪) overlooking the moonlit cloud sea! */
function addStoneBixie(B: CellBx, cx: number, yBase: number, cz: number, faceZ: 1 | -1 = 1) {
  B(cx - 5, yBase, cz - 6, cx + 5, yBase + 2, cz + 6, HC.stoneD);
  B(cx - 4, yBase + 3, cz - 5, cx + 4, yBase + 3, cz + 5, HC.stone);
  // Haunches, raised chest, stepped flank wings, curled tail & square carved lion head!
  B(cx - 3, yBase + 4, cz - 4, cx + 3, yBase + 8, cz + 3, HC.stone);
  B(cx - 2, yBase + 9, cz - 3, cx + 2, yBase + 9, cz + 2, HC.stoneL);
  B(cx - 3, yBase + 4, cz + faceZ * 2, cx + 3, yBase + 10, cz + faceZ * 4, HC.stone);
  for (const s of [-1, 1]) {
    B(cx + s * 4, yBase + 6, cz - 3, cx + s * 4, yBase + 9, cz + 2, HC.stoneL);
    B(cx + s * 2, yBase + 4, cz + faceZ * 4, cx + s * 3, yBase + 7, cz + faceZ * 5, HC.stoneD);
  }
  B(cx - 1, yBase + 7, cz - faceZ * 5, cx + 1, yBase + 11, cz - faceZ * 4, HC.stoneL); // curled tail
  const hz = cz + faceZ * 4;
  B(cx - 2, yBase + 10, hz - 2, cx + 2, yBase + 13, hz + 2, HC.stone);
  B(cx - 2, yBase + 14, hz - 1, cx + 2, yBase + 14, hz + 1, HC.stoneL);
  B(cx - 2, yBase + 11, hz + faceZ * 2, cx + 2, yBase + 12, hz + faceZ * 2, HC.stoneDD);
}

/** Authentic three-legged octagonal Han bronze ritual cauldron (铜鼎) with gilt motif band, loop ears & blazing embers! */
function addBronzeDing(B: CellBx, cx: number, yBase: number, cz: number) {
  // 3 thick cast bronze tripod legs
  for (const [dx, dz] of [[-4, 3], [4, 3], [0, -4]] as const) {
    B(cx + dx - 1, yBase, cz + dz - 1, cx + dx + 1, yBase + 5, cz + dz + 1, HC.bronzeD);
  }
  const yb = yBase + 6, yt = yb + 8;
  // Octagonal belly (2 crossed boxes) + dark relief band with gilt studs + flared lip + upright loop ears
  B(cx - 7, yb + 1, cz - 5, cx + 7, yt, cz + 5, HC.bronze);
  B(cx - 5, yb + 1, cz - 7, cx + 5, yt, cz + 7, HC.bronze);
  B(cx - 6, yb, cz - 4, cx + 6, yb, cz + 4, HC.bronzeD);
  B(cx - 7, yt - 3, cz - 5, cx + 7, yt - 2, cz + 5, HC.bronzeD);
  B(cx - 5, yt - 3, cz - 7, cx + 5, yt - 2, cz + 7, HC.bronzeD);
  for (const a of [-4, 0, 4]) {
    B(cx + a, yt - 2, cz + 7, cx + a, yt - 2, cz + 7, HC.gilt);
    B(cx + a, yt - 2, cz - 7, cx + a, yt - 2, cz - 7, HC.gilt);
    B(cx + 7, yt - 2, cz + a, cx + 7, yt - 2, cz + a, HC.gilt);
    B(cx - 7, yt - 2, cz + a, cx - 7, yt - 2, cz + a, HC.gilt);
  }
  B(cx - 8, yt + 1, cz - 5, cx + 8, yt + 1, cz + 5, HC.bronzeL);
  B(cx - 5, yt + 1, cz - 8, cx + 5, yt + 1, cz + 8, HC.bronzeL);
  B(cx - 5, yt, cz - 5, cx + 5, yt + 1, cz + 5, null);
  for (const s of [-1, 1]) {
    B(cx + s * 6, yt + 2, cz - 2, cx + s * 7, yt + 6, cz + 2, HC.bronzeL);
    B(cx + s * 6, yt + 3, cz - 1, cx + s * 7, yt + 5, cz + 1, null);
  }
  // Glowing ember bed & flames inside the cauldron!
  B(cx - 4, yt, cz - 4, cx + 4, yt, cz + 4, HC.ember, 1);
  B(cx - 2, yt + 1, cz - 1, cx + 2, yt + 3, cz + 1, HC.flame, 1);
  B(cx - 1, yt + 1, cz - 2, cx + 1, yt + 3, cz + 2, HC.flame, 1);
  B(cx - 1, yt + 4, cz - 1, cx + 1, yt + 5, cz + 1, HC.flameL, 1);
}

/** Authentic turtle-base Han stele (龟趺碑) with carved inscription panel & yellow talisman! */
function addHanStele(B: CellBx, cx: number, yBase: number, cz: number, broken = false) {
  B(cx - 5, yBase, cz - 3, cx + 5, yBase + 2, cz + 3, HC.stoneD);
  B(cx - 4, yBase + 3, cz - 2, cx + 4, yBase + 3, cz + 2, HC.stone);
  B(cx - 2, yBase, cz + 4, cx + 2, yBase + 2, cz + 6, HC.stoneDD); // tortoise head
  const h = broken ? 11 : 18;
  B(cx - 4, yBase + 4, cz - 1, cx + 4, yBase + h, cz + 1, HC.stone);
  B(cx - 3, yBase + 6, cz + 1, cx + 3, yBase + h - 2, cz + 1, HC.stoneD);
  if (!broken) {
    B(cx - 3, yBase + h + 1, cz - 1, cx + 3, yBase + h + 2, cz + 1, HC.stoneL);
    B(cx - 2, yBase + h + 3, cz - 1, cx + 2, yBase + h + 3, cz + 1, HC.stoneL);
    B(cx - 1, yBase + 9, cz + 2, cx + 1, yBase + 14, cz + 2, HC.yel);
    B(cx, yBase + 10, cz + 2, cx, yBase + 13, cz + 2, HC.ink);
  } else {
    B(cx - 4, yBase + h + 1, cz - 1, cx - 1, yBase + h + 3, cz + 1, HC.stone);
  }
}

/** Authentic 8-sided flared Great Bronze Temple Bell with cast gilt bands, 钟乳 bronze boss studs, patina crown & optional lightning crack! */
function addOrnateBronzeBell(B: CellBx, cx: number, yBot: number, cz: number, rCells = 10, hCells = 16, cracked = false) {
  const yMid = yBot + Math.round(hCells * 0.45);
  const yTop = yBot + hCells;
  // Flared 8-sided skirt (2 crossed boxes) -> waist -> shoulder -> lotus crown -> dragon suspension yoke (蒲牢)
  B(cx - rCells, yBot, cz - rCells + 2, cx + rCells, yBot + 4, cz + rCells - 2, BELL_C.dark);
  B(cx - rCells + 2, yBot, cz - rCells, cx + rCells - 2, yBot + 4, cz + rCells, BELL_C.dark);
  // Gilt inscription mouth band
  B(cx - rCells, yBot + 2, cz - rCells + 2, cx + rCells, yBot + 3, cz + rCells - 2, BELL_C.gilt, cracked ? 0 : 1);
  B(cx - rCells + 2, yBot + 2, cz - rCells, cx + rCells - 2, yBot + 3, cz + rCells, BELL_C.gilt, cracked ? 0 : 1);
  // Middle bronze waist + raised 钟乳 boss stud grid on all 4 faces!
  const r2 = rCells - 1;
  B(cx - r2, yBot + 5, cz - r2 + 2, cx + r2, yMid + 3, cz + r2 - 2, BELL_C.body);
  B(cx - r2 + 2, yBot + 5, cz - r2, cx + r2 - 2, yMid + 3, cz + r2, BELL_C.body);
  for (let sy = yBot + 6; sy <= yMid + 2; sy += 3) {
    for (let sx = -r2 + 4; sx <= r2 - 4; sx += 3) {
      B(cx + sx, sy, cz + r2, cx + sx, sy, cz + r2, BELL_C.gilt);
      B(cx + sx, sy, cz - r2, cx + sx, sy, cz - r2, BELL_C.gilt);
      B(cx + r2, sy, cz + sx, cx + r2, sy, cz + sx, BELL_C.gilt);
      B(cx - r2, sy, cz + sx, cx - r2, sy, cz + sx, BELL_C.gilt);
    }
  }
  // Upper shoulder & verdigris patina crown
  const r3 = Math.max(4, rCells - 3);
  B(cx - r3, yMid + 4, cz - r3 + 1, cx + r3, yTop - 1, cz + r3 - 1, BELL_C.lit);
  B(cx - r3 + 1, yMid + 4, cz - r3, cx + r3 - 1, yTop - 1, cz + r3, BELL_C.lit);
  B(cx - r3 + 1, yTop, cz - r3 + 1, cx + r3 - 1, yTop, cz + r3 - 1, BELL_C.patina);
  // Twin curved bronze dragon yoke handles (蒲牢)
  B(cx - 3, yTop + 1, cz - 1, cx + 3, yTop + 3, cz + 1, BELL_C.dark);
  B(cx - 1, yTop + 1, cz - 1, cx + 1, yTop + 2, cz + 1, null);
  if (cracked) {
    // Jagged glowing lightning fissure cleaving down the South face of the bell!
    B(cx - 2, yBot + 2, cz + r2, cx - 1, yMid, cz + r2, HC.yelL, 1);
    B(cx - 1, yMid, cz + r2, cx + 1, yTop - 2, cz + r2, 0xe8f2ff, 1);
  }
}

/** Uprooted earth-and-bedrock underside for the rising stone altar: massive irregular clumped mass of soil & embedded boulders with varied tapering crooked broken roots (NEVER uniform dock pilings!). */
function addUprootedAltarUnderside(B: CellBx, x0: number, z0: number, x1: number, z1: number, yTop: number) {
  const SOIL_A = 0x4b3626;
  const SOIL_B = 0x38261a;
  const SOIL_C = 0x5c4330;
  const ROOT_A = 0x62432a;
  const ROOT_B = 0x432b1a;
  const spanX = x1 - x0;
  const spanZ = z1 - z0;
  // Layer 1 (0..0.85m below deck): coursed weathered Han stone foundation slab
  B(x0, yTop - 3, z0, x1, yTop - 1, z1, HC.stoneD);
  B(x0 + 1, yTop - 6, z0 + 1, x1 - 1, yTop - 4, z1 - 1, HC.stoneDD);

  // Layer 2: Thick irregular clumped mass of ripped earth & bedrock hanging underneath (deep uneven earthen belly!)
  const in2x = Math.min(4, Math.floor(spanX * 0.10));
  const in2z = Math.min(4, Math.floor(spanZ * 0.10));
  B(x0 + in2x, yTop - 12, z0 + in2z, x1 - in2x, yTop - 7, z1 - in2z, SOIL_A);
  const in3x = Math.min(9, Math.floor(spanX * 0.20));
  const in3z = Math.min(9, Math.floor(spanZ * 0.20));
  if (x0 + in3x + 3 < x1 - in3x && z0 + in3z + 3 < z1 - in3z) {
    B(x0 + in3x, yTop - 19, z0 + in3z, x1 - in3x, yTop - 12, z1 - in3z, SOIL_B);
  }
  // Asymmetric jagged bedrock keel & deep hanging dirt lobes beneath the center
  const in4x = Math.min(15, Math.floor(spanX * 0.30));
  const in4z = Math.min(15, Math.floor(spanZ * 0.30));
  if (x0 + in4x + 3 < x1 - in4x && z0 + in4z + 3 < z1 - in4z) {
    B(x0 + in4x, yTop - 25, z0 + in4z, x1 - in4x - 2, yTop - 18, z1 - in4z, HC.stoneDD);
    const cx = Math.floor((x0 + x1) * 0.5);
    const cz = Math.floor((z0 + z1) * 0.5);
    B(cx - 8, yTop - 30, cz - 7, cx + 6, yTop - 23, cz + 5, SOIL_B);
    B(cx - 4, yTop - 34, cz - 4, cx + 3, yTop - 28, cz + 3, HC.stoneDD);
  }

  // Helper: draw one organic tapered crooked broken root (thick at dirt mass -> thinner -> slanted/angled tip + occasional fork!)
  const addCrookedRoot = (sx: number, sy: number, sz: number, totalLen: number, thick: number, leanX: number, leanZ: number, colA: number, colB: number) => {
    const segs = Math.max(3, Math.min(6, Math.round(totalLen / 4)));
    let cx = sx, cy = sy, cz = sz;
    for (let k = 0; k < segs; k++) {
      const segH = Math.max(2, Math.round(totalLen / segs));
      const u = k / Math.max(1, segs - 1);
      // Taper down from thick (e.g. 2 or 1 half-width) at top to thin 1x1 tip at bottom!
      const hw = u < 0.32 ? thick : (u < 0.72 ? Math.max(0, thick - 1) : 0);
      const col = (k & 1) ? colB : colA;
      B(cx - hw, cy - segH, cz - hw, cx + (hw > 0 ? hw : 0), cy, cz + (hw > 0 ? hw : 0), col);
      // Forked offshoot rootlet on mid segments
      if (k === 1 && totalLen >= 12) {
        const fx = cx + (leanX >= 0 ? 1 : -1) * (hw + 1);
        const fz = cz + (leanZ >= 0 ? 1 : -1);
        B(fx, cy - segH - 2, fz, fx, cy - 1, fz, colB);
        B(fx + (leanX >= 0 ? 1 : -1), cy - segH - 5, fz, fx + (leanX >= 0 ? 1 : -1), cy - segH - 2, fz, colA);
      }
      cy -= segH;
      // Crooked/slanted step sideways as root hangs down (visibly angled & organic, never straight dock pilings!)
      if (leanX !== 0) cx += Math.sign(leanX) * (Math.abs(leanX) >= 2 ? 2 : 1);
      if (leanZ !== 0 && (k % 2 === 0 || Math.abs(leanZ) > 1)) cz += Math.sign(leanZ);
    }
  };

  // Irregular overhanging earthen/rock clods & clustered varied crooked roots along North & South rims (NO regular dock-piling spacing!)
  const rngHash = (n: number) => Math.abs(Math.imul(n * 374761393 + 668265263, 1274126177) >>> 0);
  // North rim massive lumpy dirt/rock clumps + embedded boulders + irregular crooked tapering roots
  let rx = x0 + 4;
  let idxN = 0;
  while (rx <= x1 - 4) {
    const h = rngHash(rx * 13 + z0 * 29 + idxN * 7);
    const clumpW = 4 + (h % 6);
    const clumpD = 4 + ((h >> 3) % 5);
    const clumpDrop = 12 + ((h >> 6) % 12);
    const clumpCol = (h % 3 === 0) ? HC.stoneDD : (h % 3 === 1 ? SOIL_B : SOIL_C);
    // Big irregular dirt/rock mass clinging to underside rim
    B(rx - clumpW, yTop - clumpDrop, z0 + 1, rx + clumpW, yTop - 5, z0 + 2 + clumpD, clumpCol);
    // Lower tapered earth-clod step beneath the main lump
    B(rx - Math.max(2, clumpW - 2), yTop - clumpDrop - 4, z0 + 2, rx + Math.max(2, clumpW - 3), yTop - clumpDrop, z0 + 1 + clumpD, SOIL_B);
    // Secondary offset boulder lump embedded inside the dirt
    if ((h & 3) === 0) {
      B(rx - 2, yTop - clumpDrop - 5, z0 + 2, rx + 3, yTop - clumpDrop + 1, z0 + 6, HC.stoneD);
    }
    // Clustered irregular crooked roots (varied thickness, length, and slant angles!)
    const mode = (h >> 9) % 5;
    if (mode !== 0) {
      const rLen = mode === 1 ? 5 + (h % 5) : mode === 2 ? 11 + (h % 7) : mode === 3 ? 16 + (h % 8) : 8 + (h % 6);
      const thick = rLen >= 14 ? 1 : 0;
      const leanChoices = [-2, -1, 1, 2, -2, 1];
      const leanX = leanChoices[(h >> 12) % leanChoices.length];
      const leanZ = ((h >> 15) % 3) - 1;
      addCrookedRoot(rx + ((h & 1) ? 1 : -1), yTop - clumpDrop - 3, z0 + 2 + (h % 3), rLen, thick, leanX, leanZ, ROOT_A, ROOT_B);
      if (mode === 3 || mode === 4) {
        addCrookedRoot(rx + 2, yTop - clumpDrop - 1, z0 + 3, Math.max(4, Math.floor(rLen * 0.50)), 0, -Math.sign(leanX), 1, ROOT_B, ROOT_A);
      }
    }
    rx += 6 + ((h >> 18) % 10);
    idxN++;
  }

  // South rim clumps + irregular crooked roots
  let sx = x0 + 5;
  let idxS = 0;
  while (sx <= x1 - 5) {
    const h = rngHash(sx * 19 + z1 * 37 + idxS * 11);
    const clumpW = 3 + (h % 5);
    const clumpDrop = 9 + ((h >> 4) % 9);
    B(sx - clumpW, yTop - clumpDrop, z1 - 5, sx + clumpW, yTop - 5, z1 - 1, (h & 1) ? SOIL_A : HC.stoneDD);
    if (((h >> 8) % 4) !== 0) {
      const rLen = 6 + ((h >> 10) % 14);
      const leanX = ((h >> 14) % 5) - 2;
      addCrookedRoot(sx, yTop - clumpDrop, z1 - 3, rLen, rLen > 14 ? 1 : 0, leanX, 1, ROOT_A, ROOT_B);
    }
    sx += 6 + ((h >> 17) % 10);
    idxS++;
  }

  // West & East rim uneven soil/rock clumps + sparse crooked roots
  let rz = z0 + 6;
  let idxE = 0;
  while (rz <= z1 - 6) {
    const h = rngHash(rz * 23 + x0 * 17 + idxE * 13);
    const dropW = 10 + (h % 8);
    const dropE = 9 + ((h >> 4) % 8);
    B(x0 + 1, yTop - dropW, rz - 3, x0 + 6, yTop - 5, rz + 3, (h & 1) ? SOIL_B : HC.stoneDD);
    B(x1 - 6, yTop - dropE, rz - 3, x1 - 1, yTop - 5, rz + 3, (h & 2) ? SOIL_A : HC.stoneDD);
    if ((h % 3) === 1) {
      addCrookedRoot(x0 + 3, yTop - dropW, rz, 7 + (h % 10), 0, -1, ((h >> 9) % 3) - 1, ROOT_A, ROOT_B);
    }
    if ((h % 3) === 2) {
      addCrookedRoot(x1 - 3, yTop - dropE, rz, 7 + ((h >> 5) % 10), 0, 1, ((h >> 11) % 3) - 1, ROOT_B, ROOT_A);
    }
    rz += 7 + ((h >> 14) % 9);
    idxE++;
  }
}

/** Organic layered geological mountain rock cliff skirt (stepped ochre/slate strata + vertical clefts, zero flat smooth boxes!). */
function addLayeredCliffSkirt(B: CellBx, x0: number, z0: number, x1: number, z1: number, yTop: number, depthCells: number) {
  const strata = [HC.stoneD, HC.stoneDD, HC.earthD, HC.stoneD, HC.stoneDD, HC.char];
  let inset = 0;
  let y = yTop - 1;
  for (let i = 0; y > yTop - depthCells; i++) {
    const th = 7 + (i % 3) * 3;
    const ny = Math.max(yTop - depthCells, y - th);
    const a = x0 + inset, b = x1 - inset, c = z0 + inset, e = z1 - inset;
    if (a + 3 >= b || c + 3 >= e) break;
    B(a, ny, c, b, y, e, strata[i % strata.length]);
    // Stepped rock ribs projecting outward along perimeter to break up box silhouettes!
    if (i % 2 === 1 && b - a > 12) {
      for (let rx = a + 4; rx < b - 4; rx += 11) {
        B(rx - 2, ny + 1, c - 2, rx + 2, y - 1, c, HC.stoneDD);
        B(rx - 2, ny + 1, e, rx + 2, y - 1, e + 2, HC.stoneDD);
      }
    }
    inset += (i % 2 === 0) ? 2 : 3;
    y = ny - 1;
  }
}

/** Organic multi-strata jagged cloud-sea mountain ridge & peak piercing the moonlit cloud sea (asymmetric cliff ridges — reads jagged from BOTH eye-level & top-down!). */
function addJaggedMountainCrag(B: CellBx, cx: number, yTop: number, cz: number, hw: number, depth: number, seed: number) {
  const strata = [HC.stoneD, HC.stoneDD, HC.earthD, HC.stoneD, HC.stoneDD, HC.char];
  const dirX = (seed & 1) ? 1 : -1;
  const dirZ = (seed & 2) ? 1 : -1;
  // Main elongated asymmetric mountain ridge (NOT concentric squares!)
  let y = yTop;
  let rx = hw, rz = Math.round(hw * 0.72);
  for (let i = 0; i < 6; i++) {
    const th = Math.max(5, Math.round(depth / 6));
    const ox = dirX * (i * 2 + ((seed + i * 5) % 4) - 2);
    const oz = dirZ * (Math.floor(i * 1.4) + ((seed + i * 7) % 4) - 2);
    B(cx + ox - rx, y - th, cz + oz - rz, cx + ox + rx, y, cz + oz + rz, strata[i % strata.length]);
    // Asymmetric jagged rock buttresses jutting from flanks
    const bx = cx + ox + dirX * (rx - 2);
    const bz = cz + oz - dirZ * (rz - 1);
    B(bx - 4, y - th, bz - 5, bx + 5, y - 1, bz + 4, strata[(i + 2) % strata.length]);
    rx = Math.round(rx * 1.18) + 2;
    rz = Math.round(rz * 1.22) + 2;
    y -= th;
  }
  // Dual rugged asymmetric jagged peaks atop the ridge + moonlit cliff-crest edge!
  const p1x = cx - dirX * Math.max(2, Math.floor(hw * 0.35));
  const p1z = cz - dirZ * Math.max(2, Math.floor(hw * 0.25));
  B(p1x - 5, yTop + 1, p1z - 4, p1x + 4, yTop + 6, p1z + 3, HC.stoneD);
  B(p1x - 3, yTop + 7, p1z - 2, p1x + 2, yTop + 11, p1z + 1, HC.stone);
  B(p1x - 2, yTop + 12, p1z - 1, p1x + 1, yTop + 14, p1z, HC.stoneL);
  // Secondary offset jagged spire spur
  const p2x = cx + dirX * Math.max(4, Math.floor(hw * 0.55));
  const p2z = cz + dirZ * Math.max(3, Math.floor(hw * 0.45));
  B(p2x - 4, yTop - 3, p2z - 3, p2x + 3, yTop + 4, p2z + 3, HC.stoneDD);
  B(p2x - 2, yTop + 5, p2z - 2, p2x + 1, yTop + 8, p2z + 1, HC.stone);
  // Third low weathered cliff shoulder crag
  const p3x = cx - dirX * Math.max(6, Math.floor(hw * 0.72));
  const p3z = cz + dirZ * Math.max(4, Math.floor(hw * 0.55));
  B(p3x - 5, yTop - 9, p3z - 4, p3x + 4, yTop - 1, p3z + 3, HC.earthD);
  B(p3x - 3, yTop, p3z - 2, p3x + 2, yTop + 2, p3z + 1, HC.stoneD);
}

/** Build Zone 1: Burning Cleaved Main Hall Roof Ridge + Level Slide Terrace + Twin Carved Han Que Fork Sanctuary (z = -6..-42, y = 0..8.5m)! */
function buildZone1Ascent(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);

  // 1A) Ascending Weathered Flagstone Causeway through Burning Hall Ruins (z = -6.0..-17.5, y = 0..4.25m)
  const s1 = 10;
  for (let i = 0; i < s1; i++) {
    const z0m = -6.0 - (i / s1) * 11.5;
    const z1m = -6.0 - ((i + 1) / s1) * 11.5 - 0.14;
    const ty = G(templeZone1FloorY(z0m) - 0.04);
    const z0 = G(z0m), z1 = G(z1m);
    const hw = G(3.65);
    B(-hw, ty - 8, z1, hw, ty - 1, z0, HC.stoneDD);
    paveHanFlagstones(w, -hw + 2, hw - 2, z1, z0, ty, 8, 6);
    // Stepped crimson-lacquer & stone hall curb flanking the causeway
    B(-hw - 2, ty - 3, z1, -hw, ty + 2, z0, HC.redD);
    B( hw,     ty - 3, z1,  hw + 2, ty + 2, z0, HC.redD);
    if (i === 2 || i === 6) {
      // Snapped crimson lacquer columns on carved stone bases + iron fire bowls!
      addCrimsonColumn(B, -hw - 4, ty, Math.round((z0 + z1) * 0.5), 22 + (i === 6 ? 8 : 0), { broken: i === 2, bracket: i === 6 });
      addCrimsonColumn(B,  hw + 4, ty, Math.round((z0 + z1) * 0.5), 26, { broken: i === 6, bracket: i === 2 });
      addIronFireBowl(B, -hw - 1, ty + 2, z0 - 2, 4);
      addIronFireBowl(B,  hw + 1, ty + 2, z0 - 2, 4);
    }
  }
  // Flanking collapsed Han tiled hall roof wings burning along ±6.2m!
  for (const s of [-1, 1] as const) {
    const rx0 = s < 0 ? G(-9.2) : G(4.5), rx1 = s < 0 ? G(-4.5) : G(9.2);
    addHanRoof(B, rx0, rx1, G(-17.2), G(-8.5), G(3.8), [[0, 2], [2, 2], [2, 2]], { cutW: s > 0, cutE: s < 0, ridgeAlongX: false });
  }

  // 1B) LEVEL FLAT Weathered Han Courtyard Roof Terrace (z = -17.5..-23.5, y = 4.25m) for ZERO-CLIP Beam Slide!
  {
    const ty = G(4.20);
    B(G(-4.4), ty - 10, G(-23.6), G(4.4), ty - 1, G(-17.4), HC.stoneDD);
    paveHanFlagstones(w, G(-4.1), G(4.1), G(-23.5), G(-17.5), ty, 9, 7);
    B(G(-4.5), ty - 2, G(-23.6), G(-4.1), ty + 2, G(-17.4), HC.redD);
    B(G( 4.1), ty - 2, G(-23.6), G( 4.5), ty + 2, G(-17.4), HC.redD);
    // Flanking charred temple cloister eaves & burning braziers strictly outside ±5.2m (zero sightline block!)
    addCrimsonColumn(B, G(-5.4), ty, G(-18.2), 20, { broken: true });
    addCrimsonColumn(B, G( 5.4), ty, G(-18.2), 20, { broken: true });
    addIronFireBowl(B, G(-4.8), ty + 1, G(-22.8), 4);
    addIronFireBowl(B, G( 4.8), ty + 1, G(-22.8), 4);
  }

  // 1C) Ascending Ruined Temple Steps up to the Branch Fork Sanctuary (z = -23.5..-35.5, y = 4.25..8.5m)
  const s2 = 10;
  for (let i = 0; i < s2; i++) {
    const z0m = -23.5 - (i / s2) * 12.0;
    const z1m = -23.5 - ((i + 1) / s2) * 12.0 - 0.14;
    const ty = G(templeZone1FloorY(z0m) - 0.04);
    const z0 = G(z0m), z1 = G(z1m);
    const hw = G(4.25);
    B(-hw, ty - 8, z1, hw, ty - 1, z0, HC.stoneDD);
    paveHanFlagstones(w, -hw + 2, hw - 2, z1, z0, ty, 8, 6);
    B(-hw - 2, ty - 3, z1, -hw, ty + 2, z0, HC.stoneD);
    B( hw,     ty - 3, z1,  hw + 2, ty + 2, z0, HC.stoneD);
    if (i === 3 || i === 7) {
      addYellowBannerPole(B, -hw - 3, ty, Math.round((z0 + z1) * 0.5), 22, 1);
      addYellowBannerPole(B,  hw + 3, ty, Math.round((z0 + z1) * 0.5), 22, 1);
    }
  }

  // 1D) Branch Fork Sanctuary Platform (z = -35.0..-42.0, y = 8.46m) with TWIN CARVED HAN STONE QUE GATE TOWERS!
  {
    const ty = G(8.46);
    addLayeredCliffSkirt(B, G(-7.0), G(-42.0), G(7.0), G(-34.8), ty, 24);
    paveHanFlagstones(w, G(-6.6), G(6.6), G(-41.8), G(-35.0), ty, 9, 7);
    // Left Fork Golden Bell Que Tower (-5.8, -40.8) + Yellow Turban banner
    addHanQuePillar(B, G(-6.2), ty + 1, G(-40.8), 22, { subSide: -1, glowCap: 0xffe068 });
    addIronFireBowl(B, G(-4.4), ty + 1, G(-40.8), 5);
    // Right Fork Storm-Charred Pagoda Que Tower (+5.8, -40.8) + Violet Thunder Finial
    addHanQuePillar(B, G( 6.2), ty + 1, G(-40.8), 22, { subSide:  1, glowCap: 0xd8a8ff, broken: true });
    addIronFireBowl(B, G( 4.4), ty + 1, G(-40.8), 5);
  }

  const g = finishStageVox(w, 1.50, false);
  g.name = 'templeZone1Ascent';
  return g;
}

/** Build the airborne Ornate Swinging Great Bronze Temple Bell suspended from the static Han Bell-Pavilion Arch at (-7.5, +11.65, -50.5)! */
function buildSwingingBronzeBell(): THREE.Group {
  const w = new VoxWorld(0.11, true);
  const B = makeBox(w);
  // True ornate 8-sided flared Great Bronze Bell (crown flat at y = 0 -> hero lands cleanly at y = 11.65!)
  addOrnateBronzeBell(B, 0, -18, 0, 12, 18, false);
  // Twin gilded bronze suspension chains rising smoothly up to the tall static Han Bell-Pavilion arch beam (y = +45 = +4.95m!)
  B(-9, 1, -1, -8, 45, 1, BELL_C.gilt, 1);
  B( 8, 1, -1,  9, 45, 1, BELL_C.gilt, 1);
  const g = finishStageVox(w, 1.45, false);
  g.position.set(-7.5, 11.65, -50.5);
  g.name = 'templeSwingingBell';
  return g;
}

/** Build one cohesive Han Bronze Bianzhong (青铜编钟架) frame standing on the rising altar (remains as 碎钟架 after bells shatter). */
function buildBianzhongFrame(): THREE.Group {
  const w = new VoxWorld(0.11, true);
  const B = makeBox(w);
  // Long carved stone foundation plinth along Z (spans ~4.4m along Z, ~1.2m along X, base at y=0)
  B(-6, 0, -21, 6, 2, 21, HC.stoneDD);
  B(-5, 3, -20, 5, 4, 20, HC.stoneL);
  // Twin crimson-lacquer end posts + center divider posts
  for (const pz of [-18, 18]) {
    B(-3, 5, pz - 2, 3, 27, pz + 2, HC.red);
    B(-3, 5, pz - 2, 3, 8, pz + 2, HC.redD);
    // Bronze tiger-paw pedestal feet
    B(-4, 4, pz - 3, 4, 6, pz + 3, BELL_C.dark);
  }
  // Heavy carved top timber beam (横梁) with bronze end-caps & Han tile rain cap
  B(-3, 25, -22, 3, 28, 22, HC.woodD);
  B(-3, 26, -23, 3, 29, -20, BELL_C.gilt);
  B(-3, 26,  20, 3, 29,  23, BELL_C.gilt);
  B(-4, 29, -21, 4, 30, 21, HC.tileD);
  B(-2, 31, -20, 2, 31, 20, HC.tileL);
  // Three short bronze suspension hooks along Z (-13, 0, +13 cells ~= -1.43m, 0, +1.43m)
  for (const bz of [-13, 0, 13]) {
    B(-1, 22, bz - 1, 1, 25, bz + 1, BELL_C.gilt);
  }
  const g = finishStageVox(w, 1.35, true);
  g.position.set(BIANZHONG_RACK_POS[0], P2_TEMPLE_OFFSET_Y, P2_TEMPLE_OFFSET_Z + BIANZHONG_RACK_POS[2]);
  g.name = 'templeBianzhongRack';
  return g;
}

/** Build one hanging weathered bronze Bianzhong bell (authentic patinated bronze + subtle gilt studs, NOT neon yellow). */
function buildBianzhongSingleBell(zOff: number, idx: number, scaleH: number): THREE.Group {
  const w = new VoxWorld(0.10, true);
  const B = makeBox(w);
  const h = Math.round(13 * scaleH);
  // Suspension shank
  B(-1, 2, -1, 1, 6, 1, BELL_C.dark);
  // Flared bronze body (almond-shaped Han Bianzhong cross-section, wider along Z, thinner along X)
  B(-4, -h + 4, -5, 4, 2, 5, BELL_C.body);
  B(-5, -h, -6, 5, -h + 3, 6, BELL_C.dark);
  // Subtle bronze gilt rim & verdigris crown
  B(-5, -h + 1, -6, 5, -h + 2, 6, BELL_C.gilt);
  B(-3, 2, -4, 3, 3, 4, BELL_C.patina);
  // Raised bronze 枚 (boss studs) on West (-X) and East (+X) faces
  for (let sy = -h + 5; sy <= 0; sy += 3) {
    for (const sz of [-3, 0, 3]) {
      B(-5, sy, sz, -5, sy, sz, BELL_C.gilt);
      B( 5, sy, sz,  5, sy, sz, BELL_C.gilt);
    }
  }
  const g = finishStageVox(w, 1.25, true);
  g.position.set(BIANZHONG_RACK_POS[0], P2_TEMPLE_OFFSET_Y + 2.25, P2_TEMPLE_OFFSET_Z + BIANZHONG_RACK_POS[2] + zOff);
  g.name = `templeBianzhongBell_${idx}`;
  return g;
}

/** Build a burning charred wooden hall roof beam (烧着的木梁) that sweeps horizontally across the rising platform at Beat 1! */
function buildSweepingHallBeam(): THREE.Group {
  const w = new VoxWorld(0.11, true);
  const B = makeBox(w);
  // 6.2m wide weathered dark-wood timber crossbeam (X: -28..+28 cells, 0.44m x 0.38m cross-section with wood grain + charred bark + flames!)
  B(-28, -1, -2, 28, 2, 1, HC.wood);
  B(-28, -2, -2, 28, -1, 1, HC.woodD);
  // Charred black underside & burned patches along beam
  for (const bx of [-24, -14, -4, 6, 16, 22]) {
    B(bx - 3, -2, -2, bx + 2, 0, 2, HC.char);
    B(bx - 2,  1,  0, bx + 1, 2, 2, HC.charL);
  }
  // Forged iron tie-straps & broken bracket mortises along the timber
  for (const bx of [-20, -7, 7, 20]) {
    B(bx - 1, -2, -2, bx + 1, 2, 2, HC.iron);
  }
  // Glowing charred-orange ember seams hugging the burning timber (no tall spike pillars!)
  for (const bx of [-20, -11, -3, 5, 13, 21]) {
    B(bx - 2, 0, 1, bx + 1, 1, 2, HC.ember, 1);
    B(bx - 1, 2, -1, bx + 1, 2, 1, HC.flame, 1);
  }
  const g = finishStageVox(w, 1.28, true);
  g.visible = false;
  g.name = 'templeSweepingHallBeam';
  return g;
}

/** Build the 4 cloud-sea perimeter mountain crags as a separate group (shown only above the clouds & in Phase 2). */
function buildZone4CloudPeaks(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  const Y = P2_TEMPLE_OFFSET_Y;
  const Z = P2_TEMPLE_OFFSET_Z;
  const yTopCell = G(Y) - 1;
  addJaggedMountainCrag(B, G(-24), yTopCell - 14, G(Z - 22), 14, 72, 17);
  addJaggedMountainCrag(B, G( 26), yTopCell - 10, G(Z - 20), 16, 78, 31);
  addJaggedMountainCrag(B, G(-28), yTopCell - 22, G(Z +  5), 13, 66, 47);
  addJaggedMountainCrag(B, G( 28), yTopCell - 18, G(Z +  7), 14, 70, 61);
  const g = finishStageVox(w, 1.35, false);
  g.name = 'templeZone4CloudPeaks';
  return g;
}

/** Build Zone 2: Physical Split Skyward Branches (Left Ancient Bell-Cloister Causeway @ x=-7.5 vs Right Blazing Pagoda Roof Spine @ x=+7.5)! */
function buildZone2Branches(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);

  // LEFT BRANCH (-X = -7.5m): Static Tall Han Timber Bell-Pavilion Arch (钟亭) spanning the Swinging Great Bronze Bell @ (-7.5, 11.65, -50.5)!
  // Tall wide clearance: columns at x = -7.5 ± 3.35m (-10.85m / -4.15m) & lintel bottom at y = +16.65m -> camera sails 1.7m cleanly beneath with ZERO clip!
  {
    const bx = G(-7.5), bz = G(-50.5), yDeck = G(11.65);
    const colOff = G(3.35);
    addCrimsonColumn(B, bx - colOff, yDeck - 6, bz, 42, { bracket: true });
    addCrimsonColumn(B, bx + colOff, yDeck - 6, bz, 42, { bracket: true });
    // High carved timber crossbeam & stepped multi-tier 筒瓦垄 Han tiled pavilion roof (y = 16.65..17.9m!)
    B(bx - colOff - 3, yDeck + 36, bz - 3, bx + colOff + 3, yDeck + 38, bz + 3, HC.woodD);
    addHanRoof(B, bx - colOff - 6, bx + colOff + 6, bz - 8, bz + 8, yDeck + 39, [[0, 2], [3, 2], [3, 2]], { ridgeAlongX: true });
  }

  // LEFT BRANCH (-X = -7.5m): Weathered Han Flagstone Temple Causeway on Shattered Stone Arch Corbels + Iron Fire Bowls + Yellow Banners!
  const leftSegs = 16;
  for (let i = 0; i < leftSegs; i++) {
    const z0m = -41.5 - (i / leftSegs) * 41.0;
    const z1m = -41.5 - ((i + 1) / leftSegs) * 41.0 - 0.14;
    const zMidm = (z0m + z1m) * 0.5;
    if (zMidm <= -48.8 && zMidm >= -52.4) continue; // open sky gap for the Swinging Great Bronze Bell Pavilion!
    const lx = i === 0 ? -3.4 : (i === 1 ? -6.2 : (i === leftSegs - 1 ? -3.2 : -7.5));
    const hw = G(2.65);
    const ty = G(templeZone2FloorY(z0m) - 0.05);
    const z0 = G(z0m), z1 = G(z1m);
    const cx = G(lx);
    // Layered stone arch corbel underside + staggered weathered Han flagstones!
    B(cx - hw, ty - 8, z1, cx + hw, ty - 1, z0, HC.stoneDD);
    B(cx - hw + 4, ty - 14, z1 + 3, cx + hw - 4, ty - 8, z0 - 3, HC.stoneD);
    paveHanFlagstones(w, cx - hw + 2, cx + hw - 2, z1, z0, ty, 8, 6);
    // Low weathered temple balustrade kerb + authentic iron fire bowls & broken crimson cloister columns cleanly on outer edge!
    B(cx - hw - 1, ty - 1, z1, cx - hw, ty + 2, z0, HC.stoneD);
    B(cx + hw,     ty - 1, z1, cx + hw + 1, ty + 1, z0, HC.stoneD);
    if (i % 4 === 2) {
      addIronFireBowl(B, cx - hw - 3, ty, Math.round((z0 + z1) * 0.5), 5);
    } else if (i % 4 === 0 && i >= 4) {
      addCrimsonColumn(B, cx - hw - 3, ty, Math.round((z0 + z1) * 0.5), 16, { broken: true });
      addYellowBannerPole(B, cx - hw - 3, ty + 14, Math.round((z0 + z1) * 0.5), 14, 1);
    }
  }

  // RIGHT BRANCH (+X = +7.5m): Blazing Collapsed Multi-Tier Han Pagoda Roof Spine (筒瓦垄 grey tile ridges + charred crimson rafters + embers!)
  const rightSegs = 16;
  for (let i = 0; i < rightSegs; i++) {
    const z0m = -41.5 - (i / rightSegs) * 41.0;
    const z1m = -41.5 - ((i + 1) / rightSegs) * 41.0 - 0.14;
    const rx = i === 0 ? 3.4 : (i === 1 ? 6.2 : (i === rightSegs - 1 ? 3.2 : 7.5));
    const hw = G(2.65);
    const ty = G(templeZone2FloorY(z0m) - 0.05);
    const z0 = G(z0m), z1 = G(z1m);
    const cx = G(rx);
    // Charred pagoda roof structure: dark crimson eaves fascia + Han grey tile surface with 筒瓦垄 ridges!
    B(cx - hw, ty - 7, z1, cx + hw, ty - 3, z0, HC.redD);
    B(cx - hw - 2, ty - 2, z1, cx + hw + 2, ty - 1, z0, HC.char);
    B(cx - hw, ty, z1, cx + hw, ty, z0, (i & 1) ? HC.tile : HC.tileD);
    // Visible 筒瓦垄 light tile ridges running along the pagoda roof spine!
    for (let tx = cx - hw + 2; tx <= cx + hw - 2; tx += 3) {
      B(tx, ty, z1, tx, ty, z0, HC.tileL);
    }
    // Scorched vermilion timber rafters protruding from outer roof edge + blazing iron fire bowls!
    if (i % 2 === 0) {
      B(cx + hw, ty - 2, z0 - 2, cx + hw + 5, ty, z0 - 1, HC.charL);
      B(cx - hw - 4, ty - 2, z0 - 2, cx - hw, ty, z0 - 1, HC.charL);
    }
    if (i % 4 === 1) {
      addIronFireBowl(B, cx + hw + 3, ty, Math.round((z0 + z1) * 0.5), 5);
    } else if (i % 4 === 3) {
      addYellowBannerPole(B, cx + hw + 3, ty, Math.round((z0 + z1) * 0.5), 18, 1);
    }
  }

  const g = finishStageVox(w, 1.45, false);
  g.name = 'templeZone2Branches';
  return g;
}

/** Build Zone 3: Organic Multi-Strata Jagged Mountain Crag Boulders Punching Straight UP Through the Volumetric Thunderclouds! */
function buildZone3CloudSteps(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);

  const steps: ReadonlyArray<readonly [number, number, number, number]> = [
    [ 0.0, -84.0, 3.6, 11],
    [-1.0, -89.2, 3.2, 23],
    [ 1.1, -94.6, 3.2, 37],
    [ 0.0, -100.0, 3.4, 51],
    [ 0.0, -105.0, 4.0, 67],
  ];
  for (let i = 0; i < steps.length; i++) {
    const [sx, sz, hwm, seed] = steps[i];
    const ty = G(templeZone3FloorY(sz + 2.0) - 0.06);
    const cx = G(sx), cz = G(sz), hw = G(hwm), hd = G(2.2);
    // Layered geological crag rock underside plunging downward + ancient temple flagstones on top!
    addLayeredCliffSkirt(B, cx - hw, cz - hd, cx + hw, cz + hd, ty, 24);
    paveHanFlagstones(w, cx - hw + 2, cx + hw - 2, cz - hd + 2, cz + hd - 2, ty, 8, 6);
    // Electric-blue storm fracture glow seams wedged beneath the levitating crag!
    B(cx - Math.floor(hw * 0.5), ty - 22, cz - 8, cx + Math.floor(hw * 0.5), ty - 20, cz + 8, 0xb2d8ff, 1);
    // Ruined stone temple relics clinging to the outer crag edges (broken column drum / iron brazier!)
    if (i === 1 || i === 3) {
      addCrimsonColumn(B, cx - hw + 2, ty + 1, cz, 12, { broken: true, char: true });
      addIronFireBowl(B, cx + hw - 2, ty + 1, cz, 4);
    } else if (i === 2) {
      addHanStele(B, cx + hw - 2, ty + 1, cz, true);
    }
    void seed;
  }

  const g = finishStageVox(w, 1.50, false);
  g.name = 'templeZone3CloudSteps';
  return g;
}

/**
 * 28d: 粗岩柱（直接撑在一/二阶段同一块庭院石台下方，向下扎深 110m 直到裂开的地底或云海深处，1 次 draw call，走正式场景光照 toon 材质）。
 * 严格横向分层 + 大小不一正交石块垒砌（零斜线阶梯、零逐格碎点、零半透明面片）：
 *   - 顶层：庭院方砖（由 zone4CliffAltar 承载）下方撕裂露出的参差夯土与倒挂土块；
 *   - 中上层：错缝叠砌的汉代条石地基块；
 *   - 中下层：雨淋湿润的深灰～青灰岩层，大块进退收腰、竖向裂隙与顶面/棱缘冷光高光。
 */
function buildCourtyardRockPillar(yTop: number, zCenter: number): THREE.Mesh {
  const posArr: number[] = [];
  const normArr: number[] = [];
  const colArr: number[] = [];
  const idxArr: number[] = [];
  let vBase = 0;

  const cSide = new THREE.Color();
  const cTop = new THREE.Color();
  const cBot = new THREE.Color();
  const cTmp = new THREE.Color();
  const WET_SHEEN = new THREE.Color(0x7892aa);
  const DARK_COOL = new THREE.Color(0x161c24);

  const pushLitBox = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    sideHex: number,
    topHex?: number,
    botHex?: number,
  ) => {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    if (bx - ax < 0.02 || by - ay < 0.02 || bz - az < 0.02) return;

    cSide.setHex(sideHex);
    cTop.setHex(topHex ?? sideHex);
    cBot.setHex(botHex ?? sideHex);

    const writeFace = (
      p0: [number, number, number],
      p1: [number, number, number],
      p2: [number, number, number],
      p3: [number, number, number],
      nx: number, ny: number, nz: number,
      col: THREE.Color,
      mul: number,
    ) => {
      const r = Math.min(1, col.r * mul);
      const g = Math.min(1, col.g * mul);
      const b = Math.min(1, col.b * mul);
      const pts = [p0, p1, p2, p3];
      for (let i = 0; i < 4; i++) {
        posArr.push(pts[i][0], pts[i][1], pts[i][2]);
        normArr.push(nx, ny, nz);
        colArr.push(r, g, b);
      }
      idxArr.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
      vBase += 4;
    };

    // +Y top (rain-slicked upward surface catches cool sky)
    writeFace([ax, by, bz], [bx, by, bz], [bx, by, az], [ax, by, az], 0, 1, 0, cTop, 1.12);
    // -Y bottom (receptive to warm fire uplight bouncing up from the burning temple below!)
    writeFace([ax, ay, az], [bx, ay, az], [bx, ay, bz], [ax, ay, bz], 0, -1, 0, cBot, 0.86);
    // +Z south
    writeFace([ax, ay, bz], [bx, ay, bz], [bx, by, bz], [ax, by, bz], 0, 0, 1, cSide, 1.04);
    // -Z north
    writeFace([bx, ay, az], [ax, ay, az], [ax, by, az], [bx, by, az], 0, 0, -1, cSide, 0.86);
    // +X east
    writeFace([bx, ay, bz], [bx, ay, az], [bx, by, az], [bx, by, bz], 1, 0, 0, cSide, 0.94);
    // -X west
    writeFace([ax, ay, az], [ax, ay, bz], [ax, by, bz], [ax, by, az], -1, 0, 0, cSide, 1.02);
  };

  /** Add a thin opaque rain-wet cool highlight bevel along the upper arris of protruding rock ledges (zero translucent planes!). */
  const pushWetLedgeBlock = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    sideHex: number,
    wetStrength = 0.34,
    addEdgeLip = true,
  ) => {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    cTmp.setHex(sideHex).lerp(WET_SHEEN, wetStrength);
    const topHex = cTmp.getHex();
    cTmp.setHex(sideHex).lerp(DARK_COOL, 0.35);
    const botHex = cTmp.getHex();
    if (addEdgeLip && by - ay >= 0.65) {
      const lipH = 0.14;
      pushLitBox(ax, ay, az, bx, by - lipH, bz, sideHex, topHex, botHex);
      cTmp.setHex(sideHex).lerp(WET_SHEEN, Math.min(0.62, wetStrength + 0.16));
      const lipSide = cTmp.getHex();
      cTmp.setHex(sideHex).lerp(WET_SHEEN, Math.min(0.75, wetStrength + 0.28));
      const lipTop = cTmp.getHex();
      pushLitBox(ax, by - lipH, az, bx, by, bz, lipSide, lipTop, sideHex);
    } else {
      pushLitBox(ax, ay, az, bx, by, bz, sideHex, topHex, botHex);
    }
  };

  let seed = 28417;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
  const depthCool = (hex: number, depthM: number): number => {
    const k = Math.max(0, Math.min(0.42, (depthM - 24) / 95));
    return cTmp.setHex(hex).lerp(DARK_COOL, k).getHex();
  };

  // 岩柱中心对齐庭院主体 (x: -10.5..+10.5, z: zCenter - 10.5 .. zCenter + 4.5)
  const cx = 0.0;
  const cz = zCenter - 3.0;
  const hw = 10.2;
  const hd = 7.4;

  // ── 0) 深色内部实心岩核（杜绝缝隙穿帮，块与块之间露出的接缝全部呈现深湿暗裂） ──
  pushLitBox(cx - hw * 0.86, yTop - 16.0, cz - hd * 0.84, cx + hw * 0.86, yTop - 0.9, cz + hd * 0.84, 0x1a1f25, 0x242b33, 0x12161b);
  pushLitBox(cx - hw * 0.66, yTop - 44.0, cz - hd * 0.66, cx + hw * 0.66, yTop - 15.5, cz + hd * 0.66, 0x161b21, 0x202730, 0x101419);
  pushLitBox(cx - hw * 0.72, yTop - 112.0, cz - hd * 0.70, cx + hw * 0.72, yTop - 43.0, cz + hd * 0.70, 0x141920, 0x1c232c, 0x0e1217);

  // 通用四面环垒大块函数：沿指定高度带与半宽/半深，在南/北/西/东四面垒出大小不一、横平竖直错缝进退的石块！
  const layPerimeterBlocks = (
    yBot: number,
    yTopBand: number,
    bandHW: number,
    bandHD: number,
    palette: readonly number[],
    opts: {
      minW: number;
      maxW: number;
      jutMin: number;
      jutMax: number;
      gap: number;
      wet: number;
      edgeLip: boolean;
      yJitter?: number;
      thickDepth?: number;
    },
  ) => {
    const depthM = yTop - yTopBand;
    const thick = opts.thickDepth ?? 2.0;
    const yJit = opts.yJitter ?? 0.25;

    // South (+Z) & North (-Z) faces
    for (const sz of [1, -1] as const) {
      let x = cx - bandHW;
      const xEnd = cx + bandHW;
      while (x < xEnd - 0.4) {
        const w = Math.min(xEnd - x, opts.minW + rng() * (opts.maxW - opts.minW));
        if (w < 0.7) break;
        const jut = opts.jutMin + rng() * (opts.jutMax - opts.jutMin);
        const yB = yBot + (rng() - 0.5) * yJit;
        const yT = yTopBand + (rng() - 0.5) * yJit;
        const col = depthCool(pick(palette), depthM);
        const zFace = cz + sz * bandHD;
        const zA = sz > 0 ? zFace - thick : zFace - jut;
        const zB = sz > 0 ? zFace + jut : zFace + thick;
        pushWetLedgeBlock(x + opts.gap * 0.5, yB, zA, x + w - opts.gap * 0.5, yT, zB, col, opts.wet, opts.edgeLip && jut > 0.25);
        x += w;
      }
    }
    // West (-X) & East (+X) faces
    for (const sx of [-1, 1] as const) {
      let z = cz - bandHD;
      const zEnd = cz + bandHD;
      while (z < zEnd - 0.4) {
        const d = Math.min(zEnd - z, opts.minW + rng() * (opts.maxW - opts.minW));
        if (d < 0.7) break;
        const jut = opts.jutMin + rng() * (opts.jutMax - opts.jutMin);
        const yB = yBot + (rng() - 0.5) * yJit;
        const yT = yTopBand + (rng() - 0.5) * yJit;
        const col = depthCool(pick(palette), depthM);
        const xFace = cx + sx * bandHW;
        const xA = sx < 0 ? xFace - jut : xFace - thick;
        const xB = sx < 0 ? xFace + thick : xFace + jut;
        pushWetLedgeBlock(xA, yB, z + opts.gap * 0.5, xB, yT, z + d - opts.gap * 0.5, col, opts.wet, opts.edgeLip && jut > 0.25);
        z += d;
      }
    }
  };

  // ── 1) 第一层：撕裂方砖层下的参差夯土层 (yTop - 2.35 .. yTop - 0.65) ──
  // 28m: 湿暗深褐夯土（去橘棕砖感，保持雨夜湿土与下方冷灰青岩层的自然过渡，让下方火光反照清楚呈光而非换底色）
  const rammedEarthPal = [0x54483d, 0x483e35, 0x5e5145, 0x3f362e];
  layPerimeterBlocks(yTop - 2.35, yTop - 0.62, hw * 0.985, hd * 0.975, rammedEarthPal, {
    minW: 1.4, maxW: 2.9, jutMin: -0.15, jutMax: 0.65, gap: 0.14, wet: 0.16, edgeLip: false, yJitter: 0.42, thickDepth: 1.9,
  });

  // ── 2) 第二层：错缝垒砌的汉代地基条石层 (yTop - 4.75 .. yTop - 2.20，两皮错缝石块) ──
  // 28m: 粗琢灰青地基条石（与一阶段庭院石材同属灰青石色系，杜绝偏棕红砖感）
  const foundationStonePal = [0x676d72, 0x585e64, 0x72787e, 0x4f555b];
  layPerimeterBlocks(yTop - 3.45, yTop - 2.20, hw * 1.00, hd * 0.99, foundationStonePal, {
    minW: 1.8, maxW: 3.5, jutMin: 0.10, jutMax: 0.62, gap: 0.12, wet: 0.24, edgeLip: true, yJitter: 0.14, thickDepth: 2.1,
  });
  layPerimeterBlocks(yTop - 4.80, yTop - 3.40, hw * 0.97, hd * 0.96, foundationStonePal, {
    minW: 2.0, maxW: 3.9, jutMin: 0.0, jutMax: 0.72, gap: 0.12, wet: 0.28, edgeLip: true, yJitter: 0.16, thickDepth: 2.2,
  });

  // ── 3) 第三层起：雨淋湿润的深灰～青灰岩层（横向分层、大块进退、收腰与突岩、顶面与棱上冷光高光） ──
  const rockStrata: ReadonlyArray<{
    yt: number;
    yb: number;
    wf: number;
    df: number;
    minW: number;
    maxW: number;
    jutMin: number;
    jutMax: number;
    pal: readonly number[];
    wet: number;
    courses: number;
  }> = [
    // 岩层 1：暖灰砂岩层，与上方条石及下方深青岩拉开色层，吃下方火光反照最明显
    { yt:  -4.75, yb:  -9.2, wf: 0.93, df: 0.92, minW: 2.0, maxW: 3.7, jutMin: 0.08, jutMax: 0.95, pal: [0x606870, 0x505861, 0x70777e, 0x454e57], wet: 0.36, courses: 2 },
    // 岩层 2：青灰巨岩挑檐层，宽厚大块明显探出（底部吃火光、顶棱吃冷天光）
    { yt:  -9.2, yb: -15.4, wf: 0.98, df: 0.97, minW: 2.8, maxW: 5.0, jutMin: 0.50, jutMax: 1.65, pal: [0x4c5d6e, 0x3f4e5e, 0x5c6e80, 0x384655], wet: 0.44, courses: 2 },
    // 岩层 3：深炭灰收腰断层，块体偏小偏密、明显内收形成强明暗对比
    { yt: -15.4, yb: -23.0, wf: 0.79, df: 0.79, minW: 1.8, maxW: 3.4, jutMin: -0.05, jutMax: 0.75, pal: [0x3b444f, 0x47525f, 0x313943, 0x525e6c], wet: 0.34, courses: 3 },
    // 岩层 4：青灰厚块承托层，再次外凸撑开体量
    { yt: -23.0, yb: -32.4, wf: 0.89, df: 0.87, minW: 3.0, maxW: 5.5, jutMin: 0.40, jutMax: 1.55, pal: [0x506173, 0x425161, 0x607387, 0x394756], wet: 0.40, courses: 2 },
    // 岩层 5：深灰板岩层
    { yt: -32.4, yb: -44.5, wf: 0.78, df: 0.77, minW: 2.3, maxW: 4.3, jutMin: 0.10, jutMax: 1.05, pal: [0x3d4754, 0x495564, 0x333c47, 0x546273], wet: 0.32, courses: 3 },
    // 岩层 6：深青灰岩基大块
    { yt: -44.5, yb: -62.5, wf: 0.86, df: 0.85, minW: 3.3, maxW: 6.0, jutMin: 0.30, jutMax: 1.40, pal: [0x445364, 0x384655, 0x516276], wet: 0.30, courses: 3 },
    // 岩层 7：深地底岩柱根部（扎入云海/地底）
    { yt: -62.5, yb: -86.5, wf: 0.89, df: 0.87, minW: 3.8, maxW: 6.6, jutMin: 0.22, jutMax: 1.20, pal: [0x364352, 0x425162, 0x2e3946], wet: 0.24, courses: 3 },
    { yt: -86.5, yb: -112., wf: 0.92, df: 0.90, minW: 4.2, maxW: 7.2, jutMin: 0.20, jutMax: 1.05, pal: [0x2e3946, 0x384655], wet: 0.20, courses: 2 },
  ];

  for (const st of rockStrata) {
    const ch = (st.yt - st.yb) / st.courses;
    for (let ci = 0; ci < st.courses; ci++) {
      const cTopY = yTop + st.yt - ci * ch;
      const cBotY = cTopY - ch - 0.12;
      const stepScale = ci === 0 ? 1.0 : (ci % 2 === 1 ? 0.96 : 1.02);
      layPerimeterBlocks(cBotY, cTopY, hw * st.wf * stepScale, hd * st.df * stepScale, st.pal, {
        minW: st.minW,
        maxW: st.maxW,
        jutMin: st.jutMin,
        jutMax: st.jutMax,
        gap: 0.16,
        wet: st.wet,
        edgeLip: ci === 0,
        yJitter: 0.24,
        thickDepth: 2.6,
      });
    }
  }

  // ── 4) 南延桥尾与北凸台下方支岩墩——X/Z 双轴全部分块垒砌（杜绝任何长条光滑侧面盒！） ──
  const buildPierBlocks = (px0: number, px1: number, pz0: number, pz1: number, tiers: ReadonlyArray<{ yt: number; yb: number; shrink: number; pal: readonly number[]; wet: number; edgeLip: boolean }>) => {
    for (const tr of tiers) {
      const a = px0 + tr.shrink, b = px1 - tr.shrink;
      const c = pz0 + tr.shrink * 0.45, d = pz1 - tr.shrink * 0.65;
      if (b - a < 1.2 || d - c < 1.0) continue;
      // Dark inner core
      pushLitBox(a + 0.35, yTop + tr.yb, c + 0.35, b - 0.35, yTop + tr.yt, d - 0.35, 0x1d232b, 0x28313b, 0x141920);
      // Segmented blocks along South (+Z) & North (-Z) ends
      const nx = Math.max(2, Math.round((b - a) / 2.0));
      const bw = (b - a) / nx;
      for (let ix = 0; ix < nx; ix++) {
        const bx0 = a + ix * bw + 0.07;
        const bx1 = a + (ix + 1) * bw - 0.07;
        const jutS = (rng() - 0.15) * 0.62;
        const col = depthCool(pick(tr.pal), -tr.yt);
        pushWetLedgeBlock(bx0, yTop + tr.yb + (rng() - 0.5) * 0.18, d - 1.4, bx1, yTop + tr.yt + (rng() - 0.5) * 0.18, d + jutS, col, tr.wet, tr.edgeLip);
      }
      // Segmented blocks along West (-X) & East (+X) flanks so side walls have rich masonry & rock courses!
      const nz = Math.max(2, Math.round((d - c) / 2.2));
      const bd = (d - c) / nz;
      for (const sx of [-1, 1] as const) {
        for (let iz = 0; iz < nz; iz++) {
          const bz0 = c + iz * bd + 0.07;
          const bz1 = c + (iz + 1) * bd - 0.07;
          const jutX = 0.05 + rng() * 0.58;
          const col = depthCool(pick(tr.pal), -tr.yt);
          const xA = sx < 0 ? a - jutX : b - 1.3;
          const xB = sx < 0 ? a + 1.3 : b + jutX;
          pushWetLedgeBlock(xA, yTop + tr.yb + (rng() - 0.5) * 0.20, bz0, xB, yTop + tr.yt + (rng() - 0.5) * 0.20, bz1, col, tr.wet, tr.edgeLip);
        }
      }
    }
  };
  buildPierBlocks(-4.1, 4.1, zCenter + 4.0, zCenter + 13.8, [
    { yt: -0.62, yb: -2.25, shrink: 0.04, pal: rammedEarthPal, wet: 0.12, edgeLip: false },
    { yt: -2.25, yb: -3.55, shrink: 0.14, pal: foundationStonePal, wet: 0.24, edgeLip: true },
    { yt: -3.55, yb: -4.95, shrink: 0.24, pal: foundationStonePal, wet: 0.28, edgeLip: true },
    { yt: -4.95, yb: -9.20, shrink: 0.45, pal: [0x424c57, 0x363f49, 0x4d5865], wet: 0.38, edgeLip: true },
    { yt: -9.20, yb: -14.8, shrink: 0.88, pal: [0x313e4c, 0x283440, 0x3b4b5c], wet: 0.40, edgeLip: true },
    { yt: -14.8, yb: -21.0, shrink: 1.40, pal: [0x26303b, 0x2e3946], wet: 0.30, edgeLip: true },
  ]);
  // 北凸台下方支岩墩 (x: -6.6..+6.6, z: zCenter-13.0..-9.8)
  buildPierBlocks(-6.6, 6.6, zCenter - 13.0, zCenter - 9.8, [
    { yt: -0.62, yb: -2.30, shrink: 0.04, pal: rammedEarthPal, wet: 0.12, edgeLip: false },
    { yt: -2.30, yb: -4.60, shrink: 0.18, pal: foundationStonePal, wet: 0.26, edgeLip: true },
    { yt: -4.60, yb: -10.5, shrink: 0.55, pal: [0x3d4854, 0x313c47, 0x475462], wet: 0.38, edgeLip: true },
    { yt: -10.5, yb: -17.5, shrink: 1.10, pal: [0x2a3542, 0x222b36], wet: 0.30, edgeLip: true },
  ]);

  // ── 5) 撕裂柱顶下缘的垂挂夯土块与残断条石（紧贴方砖层下方，强化破土撕裂感，28m 统一压暗至湿土色） ──
  const tornClods: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    [-8.4, yTop - 0.65, cz + hd + 0.38, 1.45, 1.55, 0x4d4339],
    [-4.2, yTop - 0.68, cz + hd + 0.45, 1.65, 1.35, 0x54493e],
    [ 2.8, yTop - 0.65, cz + hd + 0.40, 1.50, 1.65, 0x433a32],
    [ 7.6, yTop - 0.70, cz + hd + 0.35, 1.55, 1.45, 0x4b4137],
    [-hw - 0.35, yTop - 0.68, cz + 2.4, 0.75, 1.60, 0x4f443a],
    [-hw - 0.30, yTop - 0.66, cz - 3.6, 0.80, 1.45, 0x453c33],
    [ hw + 0.32, yTop - 0.68, cz + 1.4, 0.76, 1.55, 0x4d4339],
    [ hw + 0.30, yTop - 0.66, cz - 3.2, 0.78, 1.40, 0x564b40],
    [-4.25, yTop - 0.65, zCenter + 8.6, 0.72, 1.45, 0x4e4339],
    [ 4.25, yTop - 0.65, zCenter + 9.2, 0.72, 1.45, 0x463d34],
  ];
  for (const [tx, ty, tz, tw, th, col] of tornClods) {
    pushLitBox(tx - tw, ty - th, tz - 0.55, tx + tw, ty, tz + 0.55, col, 0x5d5247, 0x352e27);
    // Lower smaller torn clod hanging beneath
    pushLitBox(tx - tw * 0.55, ty - th - 0.88, tz - 0.38, tx + tw * 0.48, ty - th, tz + 0.38, 0x3f372f, col, 0x2b2520);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  const IndexArray = vBase > 65535 ? Uint32Array : Uint16Array;
  geo.setIndex(new THREE.BufferAttribute(new IndexArray(idxArr), 1));
  geo.computeBoundingSphere();

  const mat = toon(0xffffff, { vertexColors: true, rim: 0.52, self: 0.04 });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'templeCourtyardRockPillar';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.userData.noBatch = true;
  return mesh;
}

/**
 * 28c: 二阶段云上断崖 = 一阶段同一块破庙庭院被粗岩柱顶起后的样子！
 * - 顶面地砖：与 hj_temple.ts 一阶段完全同款的大块赭灰汉代方砖 + 中轴甬道石板；
 * - 外圈边缘：外围一圈崩断掉落，露出锯齿状条石、夯土与岩石断面（绝无凭空多出来的假建筑/假石兽）；
 * - 下方：直接连着粗岩柱扎入云海/地裂；
 * - 钟亭、双汉阙铜顶、四座石灯由 TemplePlayController 共享挂载，一/二/三阶段与降落全程为同一批实物！
 */
function buildZone4ClifftopAltar(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  const Y = P2_TEMPLE_OFFSET_Y;
  const Z = P2_TEMPLE_OFFSET_Z;
  const yTopCell = G(Y) - 1;

  // 与 hj_temple.ts:120-138 完全一致的一阶段庭院地砖与中轴甬道色板！
  const bossSlabs = [0x847a68, 0x7c7260, 0x8b816e];
  const runnerSlabs = [0x918876, 0x89806e, 0x978e7c];
  const mortarMain = 0x635c50;
  const mortarEdge = 0x585146;
  const mortarRun  = 0x676054;
  const edgeSlab   = 0x706758;
  const ashlarD = 0x646058;
  const ashlarL = 0x7a756c;
  const earthP  = 0x765a3f;
  const earthD  = 0x5c4530;

  const hashTile = (a: number, b: number, salt: number) => {
    const h = Math.imul((a * 73856093) ^ (b * 19349663) ^ (salt * 83492791), 2654435761) >>> 0;
    return (h % 1000) / 1000;
  };

  // 1) 顶面可走区域（1:1 对齐 P2_TEMPLE_CLIFF_LAYOUT.dryRects）+ 撕裂方砖下的参差夯土与条石地基
  for (const r of P2_TEMPLE_CLIFF_LAYOUT.dryRects) {
    const x0 = G(r.x0), x1 = G(r.x1), z0 = G(Z + r.z0), z1 = G(Z + r.z1);
    // 方砖层正下方的撕裂夯土（略内收并带分段参差齿口，让顶层方砖边缘呈真实撕裂悬挑感，下面露出参差夯土！）
    B(x0 + 1, yTopCell - 4, z0 + 1, x1 - 1, yTopCell - 1, z1 - 1, earthP);
    B(x0 + 2, yTopCell - 8, z0 + 2, x1 - 2, yTopCell - 5, z1 - 2, earthD);
    B(x0 + 3, yTopCell - 12, z0 + 3, x1 - 3, yTopCell - 9, z1 - 3, ashlarD);
    // 沿外缘切出横平竖直的夯土撕裂错层块，绝无平直盒边
    for (let sx = x0 + 3; sx <= x1 - 5; sx += 11) {
      const h1 = 2 + Math.floor(hashTile(sx, z1, 31) * 4);
      const h2 = 2 + Math.floor(hashTile(sx, z0, 37) * 4);
      B(sx, yTopCell - h1, z1, sx + 6, yTopCell - 1, z1 + 1, (sx & 1) ? earthP : earthD);
      B(sx, yTopCell - h2, z0 - 1, sx + 6, yTopCell - 1, z0, (sx & 1) ? earthD : earthP);
    }
    for (let sz = z0 + 3; sz <= z1 - 5; sz += 11) {
      const h1 = 2 + Math.floor(hashTile(x0, sz, 41) * 4);
      const h2 = 2 + Math.floor(hashTile(x1, sz, 43) * 4);
      B(x0 - 1, yTopCell - h1, sz, x0, yTopCell - 1, sz + 6, (sz & 1) ? earthP : earthD);
      B(x1, yTopCell - h2, sz, x1 + 1, yTopCell - 1, sz + 6, (sz & 1) ? earthD : earthP);
    }

    // 1:1 复刻 hj_temple.ts 的中轴甬道 (|x| < 2.15m) 与 1.26m (9×9 cell @ 0.14m) 庭院大石板
    for (let z = z0; z <= z1; z++) {
      const wz = (z - G(Z)) * C;
      for (let x = x0; x <= x1; x++) {
        const wx = x * C;
        let col: number;
        if (Math.abs(wx) < 2.15) {
          const row = Math.floor(z / 6);
          const lz = ((z % 6) + 6) % 6;
          const sx = x + (row & 1 ? 4 : 0);
          const lx = ((sx % 8) + 8) % 8;
          col = (lz === 5 || lx === 7)
            ? mortarRun
            : runnerSlabs[Math.floor(hashTile(Math.floor(sx / 8), row, 11) * 3)];
        } else {
          const gx = Math.floor(x / 9), gz = Math.floor(z / 9);
          const lx = ((x % 9) + 9) % 9, lz = ((z % 9) + 9) % 9;
          const edgeBand = Math.abs(wx) > 9.4 || wz < -9.4 || wz > 3.6;
          if (lx === 8 || lz === 8) col = edgeBand ? mortarEdge : mortarMain;
          else col = edgeBand ? edgeSlab : bossSlabs[Math.floor(hashTile(gx, gz, 23) * 3)];
        }
        w.set(x, yTopCell, z, col);
      }
    }
  }

  // 2) 外圈撕裂断面：方砖悬边下方参差露出湿褐夯土 + 残缺条石 + 深青灰湿岩大块（横平竖直进退，零平盒子裙边）
  const wetRockRimD = 0x242c35;
  const wetRockRimM = 0x303b46;
  const wetRockRimL = 0x4d6073; // 雨湿顶棱冷光
  const addFracturedEdge = (mx: number, mz: number, wx: number, wz: number, topH: number, downH = 18) => {
    const cx = G(mx), cz = G(Z + mz);
    const hx = Math.max(3, Math.round(wx / C)), hz = Math.max(3, Math.round(wz / C));
    const hTop = Math.round(topH / C);
    // 深青灰湿岩基块
    B(cx - hx + 1, yTopCell - downH, cz - hz + 1, cx + hx - 1, yTopCell - 9, cz + hz - 1, wetRockRimD);
    // 中段错出条石/地基石块
    B(cx - hx, yTopCell - 11, cz - hz, cx + hx, yTopCell - 5, cz + hz, ashlarD);
    // 紧贴方砖层下方撕裂露出的参差夯土（宽窄错位，露出褐色夯土断面）
    B(cx - hx + 2, yTopCell - 5, cz - hz + 1, cx + hx - 1, yTopCell - 1, cz + hz - 2, earthP);
    B(cx - hx + 1, yTopCell - 3, cz - hz + 2, cx + hx - 2, yTopCell - 1, cz + hz - 1, 0x4b3929);
    // 顶面残断方砖/条石与一点雨湿冷光顶面
    B(cx - hx + 1, yTopCell - 5, cz - hz, cx + hx - 1, yTopCell - 5, cz + hz, wetRockRimL);
    if (hTop >= 1) {
      // 28l: 顶面做成错落断砖与条石层次，避免大片平灰方块抢占第④段前景
      B(cx - Math.max(2, hx - 2), yTopCell, cz - Math.max(2, hz - 2), cx + Math.max(2, hx - 2), yTopCell + Math.min(2, hTop), cz + Math.max(2, hz - 2), ashlarL);
      if (hTop >= 3) {
        B(cx - Math.max(1, hx - 4), yTopCell + 2, cz - Math.max(1, hz - 3), cx + Math.max(1, hx - 5), yTopCell + hTop, cz + Math.max(1, hz - 4), edgeSlab);
      }
    }
  };
  addFracturedEdge(-9.6, -11.0, 1.8, 1.1, 0.36, 15);
  addFracturedEdge(-4.4, -13.6, 1.7, 0.9, 0.24, 14);
  addFracturedEdge( 0.8, -13.8, 1.9, 1.0, 0.30, 15);
  addFracturedEdge( 5.8, -13.2, 1.6, 0.9, 0.24, 14);
  addFracturedEdge( 9.8, -10.8, 1.8, 1.1, 0.36, 15);
  addFracturedEdge(-12.3, -4.6, 0.68, 1.4, 0.26, 14);
  addFracturedEdge(-12.1,  0.6, 0.62, 0.9, 0.16, 13);
  addFracturedEdge( 12.3, -4.4, 0.68, 1.4, 0.26, 14);
  addFracturedEdge( 12.1,  0.8, 0.62, 0.9, 0.16, 13);
  // Real carved SW/SE notch jagged fracture lip (sits cleanly inside permanent deck rim, revealed when inner slab shears away!)
  addFracturedEdge( -6.2,  4.4, 0.84, 0.52, 0.12, 12);
  addFracturedEdge(  6.2,  4.4, 0.84, 0.52, 0.12, 12);

  const g = finishStageVox(w, 1.25, false);
  // 3) 整根粗岩柱直接焊在庭院石台下方，随石台一起升起、立于云海之上、再沿原路沉回地裂！
  g.add(buildCourtyardRockPillar(Y, Z));
  g.name = 'templeZone4ClifftopAltar';
  return g;
}

/**
 * 28m+ 方案 A：用与 buildZone4ClifftopAltar 100% 相同的汉代方砖网格、色板、夯土与地基条石，
 * 构造真实嵌合在院子台面外沿的可裂碎石块（局部原点位于顶面中心，顶砖层 y=-1 严格齐平 y=0.00m）。
 */
export function buildRealDeckFractureSlab(spec: TempleDeckFractureSlabSpec): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  const Z = P2_TEMPLE_OFFSET_Z;
  const bossSlabs = [0x847a68, 0x7c7260, 0x8b816e];
  const mortarMain = 0x635c50;
  const mortarEdge = 0x585146;
  const edgeSlab = 0x706758;
  const ashlarD = 0x646058;
  const earthP = 0x765a3f;
  const earthD = 0x5c4530;
  const wetRockRimD = 0x242c35;

  const hashTile = (a: number, b: number, salt: number) => {
    const h = Math.imul((a * 73856093) ^ (b * 19349663) ^ (salt * 83492791), 2654435761) >>> 0;
    return (h % 1000) / 1000;
  };

  const cxCell = G(spec.cx);
  const czCell = G(Z + spec.cz);
  const gx0 = G(spec.x0);
  const gx1 = G(spec.x1);
  const gz0 = G(Z + spec.z0);
  const gz1 = G(Z + spec.z1);

  const lx0 = gx0 - cxCell;
  const lx1 = gx1 - cxCell;
  const lz0 = gz0 - czCell;
  const lz1 = gz1 - czCell;

  // 1) 顶层汉代方砖：严格按世界体素格 (gx, gz) 采样，与主台面 0 缝对齐！
  for (let gz = gz0; gz <= gz1; gz++) {
    const wz = (gz - G(Z)) * C;
    const lz = gz - czCell;
    for (let gx = gx0; gx <= gx1; gx++) {
      const wx = gx * C;
      const lx = gx - cxCell;
      const tileX = Math.floor(gx / 9);
      const tileZ = Math.floor(gz / 9);
      const inX = ((gx % 9) + 9) % 9;
      const inZ = ((gz % 9) + 9) % 9;
      const edgeBand = Math.abs(wx) > 9.4 || wz < -9.4 || wz > 3.6;
      const col = (inX === 8 || inZ === 8)
        ? (edgeBand ? mortarEdge : mortarMain)
        : (edgeBand ? edgeSlab : bossSlabs[Math.floor(hashTile(tileX, tileZ, 23) * 3)]);
      w.set(lx, -1, lz, col);
    }
  }

  // 2) 砖层下方真实地质断面（与主台沿完全同款：湿褐夯土 → 深夯土 → 青灰地基条石 → 撕裂深青湿岩尖底，严格内收不突出裂口）
  B(lx0 + 1, -6, lz0 + 1, lx1 - 1, -2, lz1 - 1, earthP);
  B(lx0 + 2, -10, lz0 + 2, lx1 - 2, -7, lz1 - 2, earthD);
  B(lx0 + 3, -13, lz0 + 3, lx1 - 3, -11, lz1 - 3, ashlarD);
  B(lx0 + 5, -17, lz0 + 4, lx1 - 5, -14, lz1 - 4, wetRockRimD);

  // 外缘锯齿状剥落土石层次（横平竖直体素大块，不超边界）
  for (let x = lx0 + 2; x <= lx1 - 4; x += 6) {
    const h = 3 + Math.floor(hashTile(x + cxCell, gz1, 71) * 4);
    B(x, -1 - h, lz0 + 1, x + 3, -2, lz0 + 2, (x & 1) ? earthD : ashlarD);
    B(x, -1 - h, lz1 - 2, x + 3, -2, lz1 - 1, (x & 1) ? earthP : earthD);
  }
  for (let z = lz0 + 2; z <= lz1 - 4; z += 6) {
    const h = 3 + Math.floor(hashTile(gx1, z + czCell, 79) * 4);
    B(lx0 + 1, -1 - h, z, lx0 + 2, -2, z + 3, (z & 1) ? earthP : ashlarD);
    B(lx1 - 2, -1 - h, z, lx1 - 1, -2, z + 3, (z & 1) ? earthD : earthP);
  }

  const g = finishStageVox(w, 1.25, false);
  g.name = `templeDeckFractureSlab_${spec.side < 0 ? 'W' : 'E'}_${spec.id}`;
  return g;
}

/** Build glowing ground chevron arrows on the Clifftop Altar pointing Left (Golden Chimes) & Right (Violet Thunder-Steles) during the Fork Choice! */
function buildForkGroundChevrons(): THREE.Group {
  const w = new VoxWorld(0.14, true);
  const B = makeBox(w);
  const y = G(P2_TEMPLE_OFFSET_Y) + 1;
  const zc = G(P2_TEMPLE_OFFSET_Z + 1.8);
  // Left-pointing golden chevrons (-X = -2.2..-5.8m)
  for (let k = 0; k < 3; k++) {
    const cx = G(-2.4 - k * 1.45);
    for (let s = 0; s <= 4; s++) {
      B(cx + s, y, zc - s, cx + s + 1, y, zc - s + 1, 0xffe068, 1);
      B(cx + s, y, zc + s, cx + s + 1, y, zc + s + 1, 0xffe068, 1);
    }
  }
  // Right-pointing violet chevrons (+X = +2.2..+5.8m)
  for (let k = 0; k < 3; k++) {
    const cx = G(2.4 + k * 1.45);
    for (let s = 0; s <= 4; s++) {
      B(cx - s - 1, y, zc - s, cx - s, y, zc - s + 1, 0xc8a8ff, 1);
      B(cx - s - 1, y, zc + s, cx - s, y, zc + s + 1, 0xc8a8ff, 1);
    }
  }
  const g = finishStageVox(w, 1.85, false);
  g.name = 'templeForkChevrons';
  g.visible = false;
  return g;
}

export function buildContinuousTempleChaseWorld(): ContinuousTempleWorld {
  const root = new THREE.Group();
  root.name = 'templeContinuousChaseWorld';
  root.visible = false;

  const zone1Ascent = buildZone1Ascent();
  const zone2Branches = buildZone2Branches();
  const zone3CloudSteps = buildZone3CloudSteps();
  const zone4CliffAltar = buildZone4ClifftopAltar();
  const zone4CloudPeaks = buildZone4CloudPeaks();
  const swingingBell = buildSwingingBronzeBell();
  const bianzhongRack = buildBianzhongFrame();
  const bianzhongBells = [
    buildBianzhongSingleBell( 1.43, 0, 1.00),
    buildBianzhongSingleBell( 0.00, 1, 1.12),
    buildBianzhongSingleBell(-1.43, 2, 0.94),
  ];
  const sweepingBeam = buildSweepingHallBeam();
  const leftChimes = bianzhongBells;
  const rightPillars: THREE.Group[] = [];
  const forkChevrons = buildForkGroundChevrons();

  zone2Branches.add(swingingBell);
  zone4CliffAltar.add(bianzhongRack, ...bianzhongBells, forkChevrons);

  const altarLight = new THREE.PointLight(0x9ec8ff, 0, 32, 1.35);
  altarLight.position.set(0, P2_TEMPLE_OFFSET_Y + 4.0, P2_TEMPLE_OFFSET_Z);

  root.add(zone1Ascent, zone2Branches, zone3CloudSteps, zone4CliffAltar, zone4CloudPeaks, sweepingBeam, altarLight);

  return {
    root,
    zone1Ascent,
    zone2Branches,
    zone3CloudSteps,
    zone4CliffAltar,
    zone4CloudPeaks,
    bianzhongRack,
    bianzhongBells,
    sweepingBeam,
    leftChimes,
    rightPillars,
    forkChevrons,
    swingingBell,
    altarLight,
    dispose() {
      root.traverse(o => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose();
          const m = o.material;
          if (Array.isArray(m)) m.forEach(x => x.dispose());
          else m?.dispose();
        }
      });
      root.parent?.remove(root);
    },
  };
}
