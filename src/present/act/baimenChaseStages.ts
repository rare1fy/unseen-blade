// White Gate Tower (白门楼) Continuous One-Way 1-World Chase Corridor & New Phase-2 Battlefield (泗水断桥残台).
// Built directly in Xiapi's authentic architectural craft language (matching xp_kit.ts / xp_infill.ts / xp_gate.ts):
//   - Fine 0.14m greedy-meshed voxel grid (2 DCs per zone, zero slanted non-voxel planes, WebGL1-safe!)
//   - Zone 1 -> Zone 2 seamless physical link at z = +18.62 (South City-Wall Gatehouse -> Lower Xiapi Ancient Street)
//   - Zone 2 (z = +18.6 .. +78.5): 60m Flooded Xiapi Market Street with stepped charcoal-black tile roofs, ridge finials,
//     whitewashed plaster walls with 2-band flood tide lines, timber bay posts, recessed warm lattice windows, sloped shop
//     awnings, horse-head firewalls, iron-bracket lanterns, sandbags, crates, braziers & dead willows -> Outer Water-Gate!
//   - Zone 3 (z = +78.5 .. +135.5): Frozen Si River Gorge & authentic Han Stone Arch Viaduct with submerged masonry piers,
//     carved stone balustrades & lotus finials, snow-capped winter cliffs & broken watchtowers -> direct bridgehead approach!
//   - Zone 4 (centered at P2_OFFSET_Z = +146.0 during chase, seamlessly re-origined to z = 0.0 on Phase-2 handoff):
//     Brand-new Si River Bridgehead Ruins Battlefield (泗水断桥孤台) matching exact ShapePlan walkable stone islands,
//     water channels, # solids & 5 ice floes — zero flashback to Phase-1 starting courtyard!
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { createWaterMesh } from '../look/water';
import { XP } from '../asm/xiapi/xp_kit';
import type { ShapePlan } from '../asm/roomShape';
import type { Rect } from '../asm/types';

export const P2_OFFSET_Z = 152.0;

export interface P2SolidSpec {
  x: number;
  z: number;
  hx: number;
  hz: number;
  maxY: number;
}

export interface P2FloeSpec {
  x: number;
  z: number;
  bankX: number;
  bankZ: number;
  alongZ: boolean;
  singleTile: boolean;
}

/**
 * Single source of truth for the Brand-New Phase-2 Battlefield:
 * "泗水河心八角孤亭 · 断桥搁浅战船阵" (Octagonal Han River Pavilion + North Ruined Bridgehead +
 * South 28m Stranded Han Warship + Asymmetric NW/SE Basalt Crag Shoals + 5 Radiating Ice Floes).
 * Radically distinct topology, silhouette, materials & cover layout from Phase 1's enclosed rectangular White Gate Tower!
 */
export const P2_OCTAGON_LAYOUT: {
  readonly dryRects: ReadonlyArray<Rect>;
  readonly solids: ReadonlyArray<P2SolidSpec>;
  readonly floes: ReadonlyArray<P2FloeSpec>;
  readonly heroStand: readonly [number, number];
  readonly bossStand: readonly [number, number];
  readonly foeDryAnchors: ReadonlyArray<readonly [number, number]>;
} = {
  dryRects: [
    // 1) Central Octagonal Han River Pavilion Dais (union of 3 crossed rects = true 8-sided chamfered Octagon centered at (0, 0)!)
    { x0: -7.6, x1: 7.6, z0: -3.8, z1: 3.8 },
    { x0: -3.8, x1: 3.8, z0: -6.8, z1: 6.8 },
    { x0: -5.8, x1: 5.8, z0: -5.4, z1: 5.4 },
    // 2) North Arm: Ruined Han Stone Arch Bridgehead Pier (directly aligned to Zone 3 Han Stone Bridge at x = 0!)
    { x0: -4.8, x1: 4.8, z0: -16.8, z1: -10.2 },
    // 3) South Arm: Massive 28m Stranded Han Timber Warship Deck (pointed ram bow West + wide main deck + broken stern East!)
    { x0: -10.4, x1: 10.4, z0: 10.4, z1: 16.0 },
    { x0: -14.2, x1: -10.4, z0: 11.6, z1: 14.8 },
    { x0: 10.4, x1: 13.8, z0: 11.2, z1: 15.2 },
    // 4) West Flank: Asymmetric NW Basalt River Crag Shoal
    { x0: -17.4, x1: -11.4, z0: -8.6, z1: 1.6 },
    { x0: -16.0, x1: -12.6, z0: -11.0, z1: -8.6 },
    // 5) East Flank: Asymmetric SE Broken Sluice Shoal & Wrecked Quay
    { x0: 11.4, x1: 17.4, z0: -1.6, z1: 7.8 },
  ],
  solids: [
    // 4 Broken Crimson Lacquer Pavilion Pillars at Octagon diagonal corners
    { x: -5.1, z: -4.4, hx: 0.56, hz: 0.56, maxY: 3.2 },
    { x:  5.1, z: -4.4, hx: 0.56, hz: 0.56, maxY: 2.8 },
    { x: -5.1, z:  4.4, hx: 0.56, hz: 0.56, maxY: 2.5 },
    { x:  5.1, z:  4.4, hx: 0.56, hz: 0.56, maxY: 3.0 },
    // 2 Flanking Ruined North Bridgehead Watch-Piers (leaving wide 6.7m open central bridgehead entry!)
    { x: -4.4, z: -15.4, hx: 1.15, hz: 1.35, maxY: 4.8 },
    { x:  4.4, z: -15.4, hx: 1.15, hz: 1.35, maxY: 4.8 },
    // 1 Snapped Timber Mast Stump on South Stranded Warship Deck
    { x:  5.6, z:  13.2, hx: 0.72, hz: 0.72, maxY: 2.6 },
    // 2 Outer Corner Landmark Crags (NW Willow Rock & SE Beacon Plinth)
    { x: -16.4, z: -9.6, hx: 1.10, hz: 1.10, maxY: 3.4 },
    { x:  16.4, z:  6.6, hx: 0.95, hz: 0.95, maxY: 2.8 },
  ],
  floes: [
    // 0: North Channel (North Bridgehead Pier <-> Central Octagon; Liu Bai leaps straight across this floe at t=16.42s!)
    { x:  0.0,  z: -8.5, bankX:  0.0, bankZ: -4.8, alongZ: true,  singleTile: false },
    // 1: South Channel (Central Octagon <-> South Stranded Warship Main Deck)
    { x:  0.0,  z:  8.6, bankX:  0.0, bankZ:  4.8, alongZ: true,  singleTile: false },
    // 2: West Channel (Central Octagon <-> Asymmetric NW Basalt Crag Shoal)
    { x: -9.5,  z: -1.6, bankX: -5.8, bankZ: -1.6, alongZ: false, singleTile: false },
    // 3: East Channel (Central Octagon <-> Asymmetric SE Sluice Shoal)
    { x:  9.5,  z:  1.6, bankX:  5.8, bankZ:  1.6, alongZ: false, singleTile: false },
    // 4: SE Channel (East SE Shoal <-> South Stranded Warship Stern)
    { x: 12.2,  z:  9.5, bankX: 11.4, bankZ: 13.0, alongZ: true,  singleTile: false },
  ],
  heroStand: [-2.20, -1.60],
  bossStand: [ 2.45, -1.60],
  foeDryAnchors: [
    [-2.2, -1.6], [2.4, -1.6], [0.0, 2.4], [0.0, -4.4],
    [0.0, -12.6], [0.0, 13.2], [-6.8, 13.2], [-14.2, -3.2], [14.2, 3.0],
  ],
};

export interface ContinuousBaimenWorld {
  root: THREE.Group;
  zone2Street: THREE.Group;
  zone3Viaduct: THREE.Group;
  zone4P2Arena: THREE.Group;
  riverBasin: THREE.Group;
  /** Distant flooded Xiapi + White Gate Tower silhouette seen across Si River when looking North from Zone 4 / Phase 2! */
  northDistantCity: THREE.Group;
  /** Toggle warm brazier / lantern emphasis during Freeze Frame & Phase 2. */
  p2BrazierLight: THREE.PointLight;
  dispose: () => void;
}

const C = 0.14; // 14cm fine architectural voxels (2x finer than greybox, matches Xiapi visual density in ~2 DCs/zone!)
const G = (m: number) => Math.round(m / C);

function makeBoxHelper(w: VoxWorld) {
  return (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number | null, glow = 0) => {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    if (col === null) {
      w.box(ax, ay, az, bx, by, bz, null);
    } else {
      w.box(ax, ay, az, bx, by, bz, col, glow);
    }
  };
}

type CellBx = ReturnType<typeof makeBoxHelper>;

function* finishVoxGroup(w: VoxWorld, name: string, glowStrength = 1.4, castShadow = false): Generator<void, THREE.Group> {
  const g = new THREE.Group();
  g.name = name;
  for (const m of yield* w.buildSteps({ glow: glowStrength })) {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

function disposeObjTree(root: THREE.Object3D) {
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) {
      if (Array.isArray(m.material)) m.material.forEach(mat => mat.dispose());
      else m.material.dispose();
    }
  });
}

// ================================================================== Authentic Xiapi Architectural Kit (0.14m cell units)

/** Staggered ashlar wet-stone paving helper matching xp_common.ts slabs() idiom (zero flat grey slabs!). */
function paveSlabs(w: VoxWorld, x0: number, x1: number, z0: number, z1: number, yTop: number, sw: number, sd: number, body: number, alt: number, joint: number) {
  for (let z = z0; z <= z1; z++) {
    const row = Math.floor(z / sd);
    const off = (row & 1) ? Math.floor(sw / 2) : 0;
    const isJointZ = ((z % sd) + sd) % sd === 0;
    for (let x = x0; x <= x1; x++) {
      const isJointX = (((x + off) % sw) + sw) % sw === 0;
      const col = (isJointZ || isJointX) ? joint : (((Math.floor((x + off) / sw) + row) & 1) ? alt : body);
      w.set(x, yTop, z, col);
    }
  }
}

/** Authentic Xiapi plaster wall with dark timber bay posts, sill/plate beams, and 2-band dark floodwater tide line! */
function addPlasterWallX(
  B: CellBx, x0: number, x1: number, z: number, y0: number, y1: number,
  o: { bay?: number; wl?: number; thick?: number } = {},
) {
  const th = o.thick ?? 1;
  const zA = z, zB = z + th - 1;
  B(x0, y0, zA, x1, y1, zB, XP.plaster);
  const wl = o.wl ?? 0;
  if (wl > 2) {
    B(x0, y0, zA, x1, y0 + wl - 1, zB, XP.damp);
    B(x0, y0, zA, x1, y0 + Math.floor(wl * 0.5) - 1, zB, XP.dampD);
    B(x0, y0 + wl, zA, x1, y0 + wl, zB, XP.line);
  }
  const bay = o.bay ?? 10;
  if (bay > 0) {
    for (let x = x0; x <= x1; x += bay) B(x, y0, zA, Math.min(x1, x + 1), y1, zB, XP.woodD);
    B(x1 - 1, y0, zA, x1, y1, zB, XP.woodD);
  }
  B(x0, y0, zA, x1, y0, zB, XP.woodD);
  B(x0, y1 - 1, zA, x1, y1, zB, XP.wood);
}

function addPlasterWallZ(
  B: CellBx, x: number, z0: number, z1: number, y0: number, y1: number,
  o: { bay?: number; wl?: number; thick?: number } = {},
) {
  const th = o.thick ?? 1;
  const xA = x, xB = x + th - 1;
  B(xA, y0, z0, xB, y1, z1, XP.plaster);
  const wl = o.wl ?? 0;
  if (wl > 2) {
    B(xA, y0, z0, xB, y0 + wl - 1, z1, XP.damp);
    B(xA, y0, z0, xB, y0 + Math.floor(wl * 0.5) - 1, z1, XP.dampD);
    B(xA, y0 + wl, z0, xB, y0 + wl, z1, XP.line);
  }
  const bay = o.bay ?? 10;
  if (bay > 0) {
    for (let z = z0; z <= z1; z += bay) B(xA, y0, z, xB, y1, Math.min(z1, z + 1), XP.woodD);
    B(xA, y0, z1 - 1, xB, y1, z1, XP.woodD);
  }
  B(xA, y0, z0, xB, y0, z1, XP.woodD);
  B(xA, y1 - 1, z0, xB, y1, z1, XP.wood);
}

/** Recessed timber-mullioned lattice window flush on an X-facing wall (subtle Xiapi warm lantern paper, NOT garish neon!). */
function addLatticeWinZ(B: CellBx, xFace: number, inwardDir: number, z0: number, z1: number, y0: number, y1: number, lit: boolean) {
  const xIn = xFace - inwardDir;
  B(xFace, y0, z0, xFace, y1, z1, XP.dark);
  B(xIn, y0, z0, xIn, y1, z1, XP.dark);
  if (lit && z1 - z0 >= 3 && y1 - y0 >= 3) {
    B(xFace, y0 + 1, z0 + 1, xFace, y1 - 1, z1 - 1, 0xd89844, 1);
  }
  // Dark timber frame & vertical muntins flush on street-facing side
  B(xFace, y0 - 1, z0 - 1, xFace, y0 - 1, z1 + 1, XP.woodD);
  B(xFace, y1 + 1, z0 - 1, xFace, y1 + 1, z1 + 1, XP.woodD);
  B(xFace, y0, z0 - 1, xFace, y1, z0 - 1, XP.woodD);
  B(xFace, y0, z1 + 1, xFace, y1, z1 + 1, XP.woodD);
  for (let z = z0 + 2; z < z1; z += 3) {
    B(xFace, y0 + 1, z, xFace, y1 - 1, z, lit ? XP.woodD : XP.woodL);
  }
  const ym = Math.round((y0 + y1) * 0.5);
  if (y1 - y0 >= 6) B(xFace, ym, z0 + 1, xFace, ym, z1 - 1, XP.woodD);
}

/** Recessed timber-mullioned lattice window flush on a Z-facing wall. */
function addLatticeWinX(B: CellBx, x0: number, x1: number, zFace: number, y0: number, y1: number, lit: boolean) {
  B(x0, y0, zFace, x1, y1, zFace, XP.dark);
  if (lit && x1 - x0 >= 3 && y1 - y0 >= 3) {
    B(x0 + 1, y0 + 1, zFace, x1 - 1, y1 - 1, zFace, 0xd89844, 1);
  }
  B(x0 - 1, y0 - 1, zFace, x1 + 1, y0 - 1, zFace, XP.woodD);
  B(x0 - 1, y1 + 1, zFace, x1 + 1, y1 + 1, zFace, XP.woodD);
  for (let x = x0 + 2; x < x1; x += 3) {
    B(x, y0 + 1, zFace, x, y1 - 1, zFace, lit ? XP.woodD : XP.woodL);
  }
}

/** Stepped multi-tier charcoal-black Han tile roof (ridge along Z, matching xp_kit.ts blackRoof craft!). */
function addHanRoofAlongZ(
  B: CellBx, x0: number, x1: number, z0: number, z1: number, y0: number,
  tiers: number, cap: number, icicleFaceX?: number,
) {
  let a = x0, b = x1, c = z0, e = z1, ya = y0;
  for (let i = 0; i < tiers; i++) {
    if (i > 0) { a += 3; b -= 3; c += 2; e -= 2; }
    if (a + 2 >= b || c + 2 >= e) break;
    const th = 2;
    B(a, ya, c, b, ya + th - 1, e, XP.tile);
    // Crisp tile ribs every 3 cells along Z
    for (let z = c + 1; z <= e - 1; z += 3) B(a, ya + th - 1, z, b, ya + th - 1, z, XP.tileL);
    if (i === 0) {
      B(a, ya, c, a, ya, e, XP.tileD);
      B(b, ya, c, b, ya, e, XP.tileD);
      B(a, ya, c, b, ya, c, XP.tileD);
      B(a, ya, e, b, ya, e, XP.tileD);
    }
    // Snow/frost trim strictly along exposed front/back eaves + top tier crown
    B(a, ya + th - 1, c, a, ya + th - 1, e, cap);
    B(b, ya + th - 1, c, b, ya + th - 1, e, cap);
    ya += th;
  }
  const mx = Math.round((a + b) * 0.5);
  B(mx - 1, ya, c + 1, mx + 1, ya + 1, e - 1, XP.tileD);
  B(mx - 1, ya + 2, c + 2, mx + 1, ya + 2, e - 2, cap);
  // Upturned ridge finials (吻兽) at North & South gable ends
  B(mx - 1, ya, c, mx + 1, ya + 3, c + 2, XP.tileD);
  B(mx - 1, ya, e - 2, mx + 1, ya + 3, e, XP.tileD);
  // Hanging eave icicles along street-facing eave
  if (icicleFaceX !== undefined) {
    const lens = [2, 1, 3, 1, 2, 1];
    for (let z = z0 + 2, idx = 0; z <= z1 - 2; z += 4, idx++) {
      const n = lens[idx % lens.length];
      B(icicleFaceX, y0 - n, z, icicleFaceX, y0 - 1, z, XP.ice);
      B(icicleFaceX, y0 - 1, z, icicleFaceX, y0 - 1, z, XP.iceL);
    }
  }
  return ya + 4;
}

/** Stepped multi-tier charcoal-black Han tile roof (ridge along X, used for Gatehouses & Archways!). */
function addHanRoofAlongX(
  B: CellBx, x0: number, x1: number, z0: number, z1: number, y0: number,
  tiers: number, cap: number,
) {
  let a = x0, b = x1, c = z0, e = z1, ya = y0;
  for (let i = 0; i < tiers; i++) {
    if (i > 0) { a += 2; b -= 2; c += 3; e -= 3; }
    if (a + 2 >= b || c + 2 >= e) break;
    const th = 2;
    B(a, ya, c, b, ya + th - 1, e, XP.tile);
    for (let x = a + 1; x <= b - 1; x += 3) B(x, ya + th - 1, c, x, ya + th - 1, e, XP.tileL);
    if (i === 0) {
      B(a, ya, c, b, ya, c, XP.tileD);
      B(a, ya, e, b, ya, e, XP.tileD);
    }
    B(a, ya + th - 1, c, b, ya + th - 1, c, cap);
    B(a, ya + th - 1, e, b, ya + th - 1, e, cap);
    ya += th;
  }
  const mz = Math.round((c + e) * 0.5);
  B(a + 1, ya, mz - 1, b - 1, ya + 1, mz + 1, XP.tileD);
  B(a + 2, ya + 2, mz - 1, b - 2, ya + 2, mz + 1, cap);
  // Upturned ridge finials
  B(a, ya, mz - 1, a + 2, ya + 3, mz + 1, XP.tileD);
  B(b - 2, ya, mz - 1, b, ya + 3, mz + 1, XP.tileD);
  return ya + 4;
}

/** Delicate wrought-iron bracketed lantern (realistic Xiapi scale, NOT a floating giant cube!). */
function addBracketLantern(B: CellBx, wallX: number, inwardDir: number, y: number, z: number) {
  const tipX = wallX + inwardDir * 4;
  B(wallX, y + 3, z, tipX, y + 3, z, XP.iron);
  B(wallX, y + 1, z, wallX + inwardDir * 2, y + 2, z, XP.iron);
  B(tipX, y + 2, z, tipX, y + 2, z, XP.iron);
  // Compact dark crimson wooden frame + warm ember core
  B(tipX - 1, y - 1, z - 1, tipX + 1, y + 1, z + 1, XP.redD);
  B(tipX, y - 1, z, tipX, y + 1, z, 0xf2a444, 1);
  B(tipX, y - 1, z - 1, tipX, y + 1, z - 1, 0xe88a34, 1);
  B(tipX, y - 1, z + 1, tipX, y + 1, z + 1, 0xe88a34, 1);
  B(tipX - 1, y, z, tipX + 1, y, z, 0xf2a444, 1);
  B(tipX, y - 2, z, tipX, y - 2, z, XP.red);
}

/** Iron tripod fire brazier with ember bed & snow-dusted stone plinth. */
function addBrazier(B: CellBx, cx: number, yBase: number, cz: number, lit = true) {
  B(cx - 2, yBase, cz - 2, cx + 2, yBase + 1, cz + 2, XP.stoneD);
  B(cx - 1, yBase + 2, cz - 1, cx + 1, yBase + 3, cz + 1, XP.iron);
  B(cx - 2, yBase + 4, cz - 2, cx + 2, yBase + 5, cz + 2, XP.iron);
  B(cx - 1, yBase + 5, cz - 1, cx + 1, yBase + 5, cz + 1, XP.dark);
  if (lit) {
    B(cx - 1, yBase + 6, cz - 1, cx + 1, yBase + 6, cz + 1, XP.ember, 1);
    B(cx, yBase + 6, cz, cx, yBase + 8, cz, XP.flame, 1);
    B(cx, yBase + 8, cz, cx, yBase + 9, cz, XP.flameL, 1);
  }
}

/** Gnarled snow-dusted Xiapi winter dead willow (pure voxel trunk + stepped arching limbs!). */
function addDeadWillow(B: CellBx, cx: number, yBase: number, cz: number, h: number, leanX: number, leanZ: number) {
  B(cx - 2, yBase - 4, cz - 2, cx + 2, yBase, cz + 2, XP.stoneDD);
  let x = cx, z = cz;
  for (let y = 0; y < h; y++) {
    const r = y < 4 ? 2 : y < h - 6 ? 1 : 0;
    if (y > 4 && y % 4 === 0) { x += leanX; z += leanZ; }
    B(x - r, yBase + y, z - r, x + r, yBase + y, z + r, (y & 1) ? XP.bark : XP.barkD);
  }
  const topY = yBase + h;
  const limbs: ReadonlyArray<readonly [number, number, number]> = [
    [5, 3, 2], [-5, 4, -2], [2, 5, -5], [-3, 3, 5],
  ];
  for (const [dx, dy, dz] of limbs) {
    const steps = 5;
    for (let s = 1; s <= steps; s++) {
      const bx = x + Math.round((dx * s) / steps);
      const by = topY - 4 + Math.round((dy * s) / steps);
      const bz = z + Math.round((dz * s) / steps);
      B(bx, by, bz, bx, by, bz, XP.barkD);
      if (s >= 3) B(bx, by + 1, bz, bx, by + 1, bz, XP.snow);
      // Drooping frozen willow twigs
      if (s === steps) {
        for (let d = 1; d <= 5; d++) B(bx, by - d, bz, bx, by - d, bz, XP.bark);
      }
    }
  }
}

/** Stepped brick city wall segment spanning X with crenellated parapet & submerged stone foundation. */
function addCityWallX(B: CellBx, x0: number, x1: number, z0: number, z1: number, H: number, cap: number) {
  B(x0, -10, z0, x1, -1, z1, XP.stoneDD);
  B(x0, 0, z0 - 1, x1, 3, z1 + 1, XP.stoneD);
  B(x0, 4, z0 - 1, x1, 4, z1 + 1, XP.stone);
  B(x0, 5, z0, x1, 14, z1, XP.brickW);
  B(x0, 15, z0, x1, 15, z1, XP.line);
  B(x0, 16, z0, x1, H, z1, XP.brick);
  for (let y = 18; y <= H; y += 4) {
    B(x0, y, z0, x1, y, z0, XP.brickD);
    B(x0, y, z1, x1, y, z1, XP.brickD);
  }
  B(x0, H + 1, z0 - 1, x1, H + 1, z1 + 1, XP.stoneL);
  B(x0, H + 2, z0, x1, H + 2, z1, cap);
  // Crenellated merlons on both faces
  for (let x = x0 + 2; x + 4 <= x1 - 2; x += 8) {
    B(x, H + 2, z0, x + 4, H + 6, z0 + 1, XP.brick);
    B(x, H + 7, z0, x + 4, H + 7, z0 + 1, cap);
    B(x, H + 2, z1 - 1, x + 4, H + 6, z1, XP.brick);
    B(x, H + 7, z1 - 1, x + 4, H + 7, z1, cap);
  }
}

/** Half-submerged broken Xiapi wooden skiff / war-barge hull for shoreline realism. */
function addSunkSkiff(B: CellBx, cx: number, cz: number, yWater: number, alongZ = true) {
  if (alongZ) {
    B(cx - 5, yWater - 2, cz - 14, cx + 5, yWater, cz + 14, XP.plankD);
    B(cx - 4, yWater, cz - 12, cx + 4, yWater + 1, cz + 12, XP.water);
    B(cx - 5, yWater + 1, cz - 14, cx - 5, yWater + 3, cz + 14, XP.wood);
    B(cx + 5, yWater + 1, cz - 14, cx + 5, yWater + 3, cz + 14, XP.wood);
    B(cx - 4, yWater + 1, cz - 15, cx + 4, yWater + 4, cz - 13, XP.woodD);
    B(cx - 4, yWater + 1, cz + 13, cx + 4, yWater + 3, cz + 15, XP.woodD);
    B(cx - 5, yWater + 4, cz - 14, cx - 5, yWater + 4, cz + 10, XP.snow);
  } else {
    B(cx - 14, yWater - 2, cz - 5, cx + 14, yWater, cz + 5, XP.plankD);
    B(cx - 12, yWater, cz - 4, cx + 12, yWater + 1, cz + 4, XP.water);
    B(cx - 14, yWater + 1, cz - 5, cx + 14, yWater + 3, cz - 5, XP.wood);
    B(cx - 14, yWater + 1, cz + 5, cx + 14, yWater + 3, cz + 5, XP.wood);
    B(cx - 15, yWater + 1, cz - 4, cx - 13, yWater + 4, cz + 4, XP.woodD);
    B(cx + 13, yWater + 1, cz - 4, cx + 15, yWater + 3, cz + 4, XP.woodD);
    B(cx - 14, yWater + 4, cz - 5, cx + 10, yWater + 4, cz - 5, XP.snow);
  }
}

// ================================================================== ZONE 2: Seamless South Gate + 60m Flooded Xiapi Ancient Street (z = +18.6 .. +78.5)

function* buildZone2Street(): Generator<void, THREE.Group> {
  const w = new VoxWorld(C, true);
  const B = makeBoxHelper(w);
  const cap = XP.snow;

  // 1) Wet ashlar cobblestone avenue flush from Phase-1 South Exit (z = +18.2) straight through Outer Water-Gate (z = +78.6)
  const zStart = G(18.2), zEnd = G(78.6);
  B(G(-6.4), -6, zStart, G(6.4), -2, zEnd, XP.stoneDD);
  paveSlabs(w, G(-4.6), G(4.6), zStart, zEnd, -1, 7, 9, XP.slab, XP.slabB, XP.joint);
  // Dark wet floodwater gutters & pale raised stone kerbs framing both curbs (ZERO giant flat puddle boxes!)
  B(G(-5.4), -1, zStart, G(-4.7), -1, zEnd, XP.shore);
  B(G( 4.7), -1, zStart, G( 5.4), -1, zEnd, XP.shore);
  B(G(-5.6), -1, zStart, G(-5.3),  0, zEnd, XP.kerb);
  B(G( 5.3), -1, zStart, G( 5.6),  0, zEnd, XP.kerb);
  // Subtle frost rim hugging building plinths
  B(G(-5.9), 0, zStart, G(-5.6), 0, zEnd, XP.frost);
  B(G( 5.6), 0, zStart, G( 5.9), 0, zEnd, XP.frost);

  // 2) SEAMLESS CONNECTION #1: South City-Wall Gatehouse (白门楼南登城门) at z = +18.4 .. +21.8!
  // Connects flush to Phase-1 South rampart walls & frames the entry straight into Lower Xiapi Street!
  const sgZ0 = G(18.4), sgZ1 = G(21.6);
  addCityWallX(B, G(-22.0), G(-5.5), sgZ0, sgZ1, G(6.8), cap);
  addCityWallX(B, G(  5.5), G(22.0), sgZ0, sgZ1, G(6.8), cap);
  // Stepped stone archway span over roadway (clear height y = 5.4m, clear width 10.6m!)
  B(G(-5.5), G(5.4), sgZ0, G(5.5), G(7.2), sgZ1, XP.brick);
  B(G(-5.5), G(5.2), sgZ0 - 1, G(5.5), G(5.5), sgZ1 + 1, XP.stoneL);
  // Stepped corbelled arch corners + crimson-timber Han gate frame, approach braziers & glowing gate lanterns!
  B(G(-5.4), G(4.9), sgZ0 - 1, G(5.4), G(5.3), sgZ0, XP.redD);
  B(G(-5.4), G(4.9), sgZ1, G(5.4), G(5.3), sgZ1 + 1, XP.redD);
  for (const s of [-1, 1] as const) {
    const ix = G(s * 5.4);
    B(Math.min(ix, ix - s * 4), G(4.6), sgZ0, Math.max(ix, ix - s * 4), G(5.2), sgZ1, XP.stone);
    B(Math.min(ix, ix - s * 2), G(3.9), sgZ0, Math.max(ix, ix - s * 2), G(4.6), sgZ1, XP.stoneD);
    // Heavy crimson-lacquered timber jamb columns flanking the North & South portals
    B(ix - s * 1, 0, sgZ0 - 1, ix + s * 1, G(4.9), sgZ0, XP.redD);
    B(ix - s * 1, 0, sgZ1, ix + s * 1, G(4.9), sgZ1 + 1, XP.redD);
    // Warm wrought-iron gate lanterns hanging on the North (White Gate Tower) approach
    addBracketLantern(B, ix - s * 1, -s, G(3.6), sgZ0 - 2);
    // Flanking approach iron braziers + crimson war banners on North bastion cheeks
    addBrazier(B, ix + s * 10, 0, sgZ0 - 4, true);
    const poleX = ix + s * 14;
    B(poleX, G(6.8), sgZ0 + 1, poleX + 1, G(10.8), sgZ0 + 2, XP.woodD);
    const fA = Math.min(poleX, poleX - s * 7), fB = Math.max(poleX, poleX - s * 7);
    B(fA, G(8.8), sgZ0 + 1, fB, G(10.5), sgZ0 + 1, XP.redD);
    B(fA, G(10.3), sgZ0 + 1, fB, G(10.5), sgZ0 + 1, XP.red);
    // Heavy open wooden gate leaves pinned back against the inner piers
    B(ix - s * 1, 0, sgZ1 + 1, ix - s * 2, G(4.1), sgZ1 + 10, XP.woodD);
    B(ix - s * 1, G(1.4), sgZ1 + 2, ix - s * 2, G(1.6), sgZ1 + 9, XP.iron);
    B(ix - s * 1, G(2.9), sgZ1 + 2, ix - s * 2, G(3.1), sgZ1 + 9, XP.iron);
  }
  // 1-storey timber gate pavilion perched cleanly atop the South Gate wall (y = 7.2..11.2m) with warm windows on BOTH faces!
  addPlasterWallX(B, G(-7.2), G(7.2), sgZ0 + 2, G(7.2), G(9.6), { bay: 10 });
  addPlasterWallX(B, G(-7.2), G(7.2), sgZ1 - 2, G(7.2), G(9.6), { bay: 10 });
  addLatticeWinX(B, G(-4.5), G(-1.5), sgZ0 + 1, G(7.9), G(9.0), true);
  addLatticeWinX(B, G( 1.5), G( 4.5), sgZ0 + 1, G(7.9), G(9.0), true);
  addLatticeWinX(B, G(-4.5), G(-1.5), sgZ1 - 1, G(7.9), G(9.0), true);
  addLatticeWinX(B, G( 1.5), G( 4.5), sgZ1 - 1, G(7.9), G(9.0), true);
  addHanRoofAlongX(B, G(-8.4), G(8.4), sgZ0 - 2, sgZ1 + 2, G(9.6), 3, cap);

  // 3) 6 Handcrafted Varied Xiapi Architectural Compounds Per Side (z = +22.2 .. +74.2)
  // Mix: Two-storey Tavern w/ Balcony, Merchant Shop w/ Sloped Plank Awning, Stepped Horse-Head Firewall Compound,
  // Half-Collapsed Flooded House w/ Exposed Rafters, Covered Upper Corridor Bridge (at z = +50.5, y = 5.8m!), Alleyway + Dead Willow!
  const baySpecs: ReadonlyArray<{ z0: number; z1: number; kindL: string; kindR: string; hL: number; hR: number }> = [
    { z0: 22.2, z1: 30.6, kindL: 'tavern',   kindR: 'shop',      hL: 7.4, hR: 6.4 },
    { z0: 31.2, z1: 39.2, kindL: 'shop',     kindR: 'courtyard', hL: 6.0, hR: 7.8 },
    { z0: 39.8, z1: 47.8, kindL: 'ruin',     kindR: 'tavern',    hL: 5.6, hR: 7.6 },
    { z0: 48.6, z1: 56.6, kindL: 'tavern',   kindR: 'shop',      hL: 7.8, hR: 6.6 },
    { z0: 57.4, z1: 65.4, kindL: 'courtyard',kindR: 'ruin',      hL: 7.2, hR: 5.8 },
    { z0: 66.0, z1: 74.0, kindL: 'shop',     kindR: 'tavern',    hL: 6.4, hR: 7.4 },
  ];

  for (let i = 0; i < baySpecs.length; i++) {
    const sp = baySpecs[i];
    const cz0 = G(sp.z0), cz1 = G(sp.z1), czMid = Math.round((cz0 + cz1) * 0.5);

    for (const side of [-1, 1] as const) {
      const kind = side < 0 ? sp.kindL : sp.kindR;
      const topH = G(side < 0 ? sp.hL : sp.hR);
      const faceX = G(side * 5.75);
      const backX = G(side * 10.6);
      const inDir = -side; // points toward street center x = 0
      const xA = Math.min(faceX, backX), xB = Math.max(faceX, backX);

      // Grounded stone plinth + damp-stained foundation down to y = -6
      B(xA, -6, cz0, xB, 1, cz1, XP.stoneDD);
      B(faceX, 0, cz0, faceX + side * 2, 3, cz1, XP.stoneD);

      if (kind === 'tavern') {
        // 2-storey Xiapi Timber Tavern / Inn with cantilevered balcony, warm lattice windows & bracketed lanterns
        const midY = G(3.4);
        addPlasterWallZ(B, faceX + side * 2, cz0, cz1, 3, midY, { bay: 10, wl: 8, thick: 2 });
        // Recessed open ground tavern facade & timber arcade pillars at street edge
        for (const pz of [cz0 + 2, czMid - 8, czMid + 8, cz1 - 2]) {
          B(faceX, 0, pz, faceX + side, midY, pz + 1, XP.woodD);
        }
        addLatticeWinZ(B, faceX + side * 2, inDir, czMid - 14, czMid - 4, 10, 18, true);
        addLatticeWinZ(B, faceX + side * 2, inDir, czMid + 4, czMid + 14, 10, 18, (i & 1) === 0);
        // Cantilevered 2nd-floor balcony deck + timber railing (y = 3.4..4.25m, high above chase cam!)
        const balX = faceX + inDir * 4;
        B(Math.min(balX, faceX + side * 2), midY, cz0, Math.max(balX, faceX + side * 2), midY + 1, cz1, XP.wood);
        B(balX, midY + 2, cz0, balX, midY + 5, cz1, XP.woodD);
        for (let rz = cz0 + 2; rz <= cz1 - 2; rz += 3) B(balX, midY + 2, rz, balX, midY + 4, rz, XP.woodL);
        B(balX, midY + 5, cz0, balX, midY + 5, cz1, XP.snow);
        // 2nd-floor plaster wall + warm glowing mullioned windows
        addPlasterWallZ(B, faceX, cz0, cz1, midY + 2, topH, { bay: 12, thick: 2 });
        addPlasterWallX(B, xA, xB, cz0, 3, topH, { bay: 12 });
        addPlasterWallX(B, xA, xB, cz1, 3, topH, { bay: 12 });
        addLatticeWinZ(B, faceX, inDir, czMid - 12, czMid + 12, midY + 7, Math.min(topH - 4, midY + 16), true);
        addHanRoofAlongZ(B, Math.min(faceX + inDir * 5, backX), Math.max(faceX + inDir * 5, backX), cz0 - 2, cz1 + 2, topH, 3, cap, faceX + inDir * 5);
        addBracketLantern(B, faceX, inDir, midY + 1, czMid - 14);
        addBracketLantern(B, faceX, inDir, midY + 1, czMid + 14);
      } else if (kind === 'shop') {
        // Authentic Xiapi Flooded Shopfront (floodedHouse shop idiom: dark open bay, wooden counter, sloped plank awning on grounded posts!)
        const eaveY = G(3.1);
        addPlasterWallZ(B, faceX + side * 3, cz0, cz1, 3, topH, { bay: 10, wl: 9, thick: 2 });
        addPlasterWallX(B, xA, xB, cz0, 3, topH, { bay: 12 });
        addPlasterWallX(B, xA, xB, cz1, 3, topH, { bay: 12 });
        // Open dark counter bay
        B(faceX + side * 3, 4, czMid - 14, faceX + side * 4, eaveY - 3, czMid + 14, XP.dark);
        B(faceX + side * 3, 4, czMid - 14, faceX + side * 3, 8, czMid + 14, XP.wood);
        B(faceX + side * 3, 9, czMid - 14, faceX + side * 3, 9, czMid + 14, XP.woodL);
        // Sloped 2-step timber plank awning resting on grounded street posts (|x| = 5.3m!)
        const postX = faceX + inDir * 3;
        for (const pz of [cz0 + 3, czMid, cz1 - 3]) {
          B(postX, 0, pz, postX, eaveY - 2, pz + 1, XP.woodD);
        }
        B(Math.min(postX, faceX + side * 3), eaveY - 1, cz0 + 1, Math.max(postX, faceX + side * 3), eaveY - 1, cz1 - 1, XP.plankD);
        B(Math.min(postX + side * 2, faceX + side * 3), eaveY, cz0 + 1, Math.max(postX + side * 2, faceX + side * 3), eaveY, cz1 - 1, XP.plank);
        for (let z = cz0 + 2; z <= cz1 - 2; z += 4) {
          B(Math.min(postX, faceX + side * 3), eaveY, z, Math.max(postX, faceX + side * 3), eaveY, z, XP.plankL);
        }
        B(Math.min(postX, faceX + side * 3), eaveY + 1, cz0 + 1, Math.max(postX, faceX + side * 3), eaveY + 1, cz1 - 1, cap);
        // Upper attic window & pitched charcoal roof
        addLatticeWinZ(B, faceX + side * 3, inDir, czMid - 8, czMid + 8, eaveY + 6, Math.min(topH - 3, eaveY + 14), i % 2 === 0);
        addHanRoofAlongZ(B, Math.min(faceX + inDir * 2, backX), Math.max(faceX + inDir * 2, backX), cz0 - 2, cz1 + 2, topH, 3, cap, faceX + inDir * 2);
        addBracketLantern(B, postX, inDir, eaveY - 4, czMid);
      } else if (kind === 'courtyard') {
        // High stepped Horse-Head Firewall (马头墙) enclosing an ancient courtyard + stone gate + snow-dusted dead willow peeking over!
        const wallY = G(4.0);
        addPlasterWallZ(B, faceX, cz0, cz1, 3, wallY, { bay: 14, wl: 8, thick: 2 });
        B(faceX - 1, wallY + 1, cz0, faceX + 1, wallY + 2, cz1, XP.tileD);
        B(faceX - 1, wallY + 3, cz0, faceX + 1, wallY + 3, cz1, cap);
        // Stepped stone courtyard doorway with dark interior & hanging torn crimson banner
        B(faceX, 0, czMid - 8, faceX + side * 2, 20, czMid + 8, XP.dark);
        B(faceX, 20, czMid - 9, faceX + side * 2, 22, czMid + 9, XP.stoneL);
        B(faceX, 0, czMid - 10, faceX + side * 2, 20, czMid - 9, XP.stoneD);
        B(faceX, 0, czMid + 9, faceX + side * 2, 20, czMid + 10, XP.stoneD);
        addHanRoofAlongZ(B, faceX + inDir * 2, faceX + side * 4, czMid - 12, czMid + 12, 23, 2, cap);
        // Inner hall rising taller behind courtyard wall with stepped 马头墙 gable
        const hallX = faceX + side * 12;
        addPlasterWallZ(B, hallX, cz0 + 4, cz1 - 4, 3, topH, { bay: 12, thick: 2 });
        addHanRoofAlongZ(B, Math.min(hallX + inDir * 3, backX + side * 8), Math.max(hallX + inDir * 3, backX + side * 8), cz0 + 2, cz1 - 2, topH, 3, cap);
        // Stepped Horse-Head Firewall at bay ends
        for (const gz of [cz0, cz1]) {
          B(xA, 3, gz - 1, xB, topH + 6, gz + 1, XP.plasterD);
          B(xA, topH + 7, gz - 1, xB, topH + 8, gz + 1, XP.tileD);
          B(xA, topH + 9, gz - 1, xB, topH + 9, gz + 1, cap);
        }
        addDeadWillow(B, faceX + side * 7, 0, czMid + 14, 34, inDir, 0);
      } else {
        // Half-collapsed winter ruin house (exposed rafters, broken gable, fallen black tile heap on curb!)
        const lowH = G(4.4);
        addPlasterWallZ(B, faceX + side * 2, cz0, czMid + 4, 3, topH, { bay: 10, wl: 9, thick: 2 });
        addPlasterWallZ(B, faceX + side * 2, czMid + 5, cz1, 3, lowH, { bay: 10, wl: 9, thick: 2 });
        addPlasterWallX(B, xA, xB, cz0, 3, topH, { bay: 10 });
        addHanRoofAlongZ(B, Math.min(faceX + inDir * 2, backX), Math.max(faceX + inDir * 2, backX), cz0 - 2, czMid + 6, topH, 3, cap, faceX + inDir * 2);
        // Exposed broken rafters jutting out past the collapsed roof section
        for (let rx = xA + 3; rx <= xB - 3; rx += 5) {
          B(rx, topH - 2, czMid + 7, rx + 1, topH - 1, czMid + 13, XP.woodD);
        }
        // Fallen black tile & brick heap neatly hugging the curb (|x| >= 4.9m, clear of running lane!)
        B(faceX + inDir * 4, 0, czMid + 8, faceX + side * 2, 4, cz1 - 2, XP.tile);
        B(faceX + inDir * 2, 4, czMid + 10, faceX + side * 2, 7, cz1 - 4, XP.tileL);
        B(faceX + inDir * 2, 8, czMid + 12, faceX + side * 2, 8, cz1 - 6, cap);
      }

      // Authentic street-side micro-dressing strictly hugging outer curb (|x| = 4.8..5.5m, ZERO clipping into chase lane!)
      const curbX = faceX + inDir * 3;
      if (i % 2 === 0) {
        // Sandbag breastwork + iron brazier
        B(curbX - 1, 0, cz0 + 5, curbX + 1, 2, cz0 + 13, XP.sackD);
        B(curbX - 1, 3, cz0 + 6, curbX + 1, 4, cz0 + 12, XP.sack);
        B(curbX - 1, 5, cz0 + 6, curbX + 1, 5, cz0 + 12, cap);
        addBrazier(B, curbX, 0, cz1 - 6, true);
      } else {
        // Stacked wooden supply crates & stone mooring bollard
        B(curbX - 2, 0, cz0 + 6, curbX + 1, 4, cz0 + 11, XP.plankD);
        B(curbX - 1, 5, cz0 + 7, curbX + 1, 8, cz0 + 10, XP.plank);
        B(curbX - 1, 0, cz1 - 8, curbX + 1, 5, cz1 - 6, XP.stoneD);
        B(curbX - 1, 6, cz1 - 8, curbX + 1, 6, cz1 - 6, cap);
      }
    }

    // Subtle dark-crimson weathered war banner hanging from high upper-storey pole on alternating bays
    if (i === 1 || i === 4) {
      const side = i === 1 ? -1 : 1;
      const bx = G(side * 5.2);
      const by = G(5.2);
      B(bx, by, czMid, bx + side * 5, by + 1, czMid, XP.woodD);
      B(bx, by - 9, czMid, bx, by - 1, czMid, XP.redD);
      B(bx, by - 2, czMid, bx, by - 1, czMid, XP.red);
      B(bx + side, by - 7, czMid, bx + side, by - 1, czMid, XP.redD);
    }
  }

  // Overhead covered Han wooden sky-corridor bridge spanning across street at z = +51.2, y = 5.6m (adds vertical depth & framing!)
  const brZ0 = G(50.2), brZ1 = G(52.4), brY = G(5.6);
  B(G(-5.8), brY, brZ0, G(5.8), brY + 3, brZ1, XP.woodD);
  addPlasterWallX(B, G(-5.6), G(5.6), brZ0, brY + 3, brY + 13, { bay: 10 });
  addPlasterWallX(B, G(-5.6), G(5.6), brZ1, brY + 3, brY + 13, { bay: 10 });
  addLatticeWinX(B, G(-3.0), G(3.0), brZ0, brY + 6, brY + 11, true);
  addLatticeWinX(B, G(-3.0), G(3.0), brZ1, brY + 6, brY + 11, true);
  addHanRoofAlongX(B, G(-6.2), G(6.2), brZ0 - 2, brZ1 + 2, brY + 13, 2, cap);

  // 4) SEAMLESS CONNECTION #2: Grand Xiapi Outer Water-Gate (下邳外水门) at z = +74.6 .. +78.4!
  // Opens directly onto the shimmering Frozen Si River & Han Stone Arch Bridge — ZERO void cut!
  const wgZ0 = G(74.6), wgZ1 = G(78.4);
  addCityWallX(B, G(-38.0), G(-5.5), wgZ0, wgZ1, G(7.6), cap);
  addCityWallX(B, G(  5.5), G(38.0), wgZ0, wgZ1, G(7.6), cap);
  // Stepped masonry Water-Gate arch overhead (clear passage height 6.0m, width 10.6m!)
  B(G(-5.5), G(6.0), wgZ0, G(5.5), G(8.2), wgZ1, XP.brick);
  B(G(-5.5), G(5.8), wgZ0 - 1, G(5.5), G(6.1), wgZ1 + 1, XP.stoneL);
  // Raised wrought-iron portcullis teeth along top of water-gate arch (authentic Xiapi water-gate detail!)
  for (let px = G(-4.6); px <= G(4.6); px += 5) {
    B(px, G(5.2), wgZ1 - 2, px, G(6.0), wgZ1 - 2, XP.iron);
  }
  B(G(-4.8), G(5.6), wgZ1 - 2, G(4.8), G(5.7), wgZ1 - 2, XP.iron);
  // 2-storey Outer Water-Gate Watchtower crowning the wall
  addPlasterWallX(B, G(-7.6), G(7.6), wgZ0 + 2, G(8.2), G(11.0), { bay: 12 });
  addPlasterWallX(B, G(-7.6), G(7.6), wgZ1 - 2, G(8.2), G(11.0), { bay: 12 });
  addLatticeWinX(B, G(-4.8), G(-1.6), wgZ0 + 1, G(9.0), G(10.2), true);
  addLatticeWinX(B, G( 1.6), G( 4.8), wgZ0 + 1, G(9.0), G(10.2), true);
  addLatticeWinX(B, G(-4.8), G(-1.6), wgZ1 - 1, G(9.0), G(10.2), true);
  addLatticeWinX(B, G( 1.6), G( 4.8), wgZ1 - 1, G(9.0), G(10.2), true);
  addHanRoofAlongX(B, G(-8.8), G(8.8), wgZ0 - 2, wgZ1 + 2, G(11.0), 3, cap);
  // Flanking watchtower braziers on outer water-gate bastions
  addBrazier(B, G(-7.2), G(7.8), wgZ1 - 2, true);
  addBrazier(B, G( 7.2), G(7.8), wgZ1 - 2, true);
  // Shattered timber & stone waterfront quay lip jutting out into Frozen Si River (z = +78.4 .. +80.4)
  B(G(-5.4), -12, wgZ1, G(5.4), -2, G(80.0), XP.stoneDD);
  paveSlabs(w, G(-4.6), G(4.6), wgZ1, G(79.8), -1, 6, 6, XP.slabW, XP.slab, XP.joint);
  for (const px of [-4.6, -2.4, 2.4, 4.6]) {
    B(G(px) - 1, -14, G(79.8), G(px) + 1, 2, G(80.6), XP.woodD);
    B(G(px) - 1, 3, G(79.8), G(px) + 1, 3, G(80.6), cap);
  }

  return yield* finishVoxGroup(w, 'baimenZone2Street', 1.38, false);
}

// ================================================================== ZONE 3: Frozen Si River Gorge & Authentic Han Stone Arch Bridge (z = +78.5 .. +135.5)

function* buildZone3Viaduct(): Generator<void, THREE.Group> {
  const w = new VoxWorld(C, true);
  const B = makeBoxHelper(w);
  const cap = XP.snow;

  // 1) Authentic Shattered Han Stone Arch Bridge (泗水石拱断桥: z = +92.0 .. +120.5, clear deck width x in [-4.2, +4.2])
  const brZ0 = G(92.2), brZ1 = G(120.2);
  const deckX0 = G(-4.2), deckX1 = G(4.2);

  // Bridge deck masonry body & staggered weathered ashlar paving
  B(deckX0 - 2, -5, brZ0, deckX1 + 2, -2, brZ1, XP.stoneD);
  paveSlabs(w, deckX0, deckX1, brZ0, brZ1, -1, 7, 9, XP.slab, XP.slabB, XP.joint);
  // Raised pale stone kerbs & frost trim along deck edges
  B(deckX0 - 2, -1, brZ0, deckX0 - 1, 0, brZ1, XP.kerb);
  B(deckX1 + 1, -1, brZ0, deckX1 + 2, 0, brZ1, XP.kerb);

  // 3 True Stepped Masonry Arch Piers & Cutwaters (分水尖) anchored deep into riverbed (y = -14..-2)
  const pierCentersZ = [95.0, 106.2, 117.4];
  for (const pzM of pierCentersZ) {
    const pz = G(pzM);
    // Solid submerged stone pier & pointed cutwater prows West/East
    B(deckX0 - 6, -14, pz - 10, deckX1 + 6, -2, pz + 10, XP.stoneDD);
    B(deckX0 - 6, -7, pz - 10, deckX1 + 6, -7, pz + 10, XP.shore);
    // Cutwater prows jutting out on both river sides
    B(deckX0 - 12, -14, pz - 6, deckX0 - 6, -1, pz + 6, XP.stoneD);
    B(deckX1 + 6, -14, pz - 6, deckX1 + 12, -1, pz + 6, XP.stoneD);
    B(deckX0 - 15, -14, pz - 3, deckX0 - 12, -3, pz + 3, XP.stoneDD);
    B(deckX1 + 12, -14, pz - 3, deckX1 + 15, -3, pz + 3, XP.stoneDD);
    B(deckX0 - 12, 0, pz - 5, deckX0 - 6, 0, pz + 5, cap);
    B(deckX1 + 6, 0, pz - 5, deckX1 + 12, 0, pz + 5, cap);
    // Tall weathered stone watch-plinths flanking outside the bridge deck (|x| = 4.8..6.2m, clear of chase lane!)
    for (const side of [-1, 1] as const) {
      const px0 = side < 0 ? deckX0 - 10 : deckX1 + 3;
      const px1 = side < 0 ? deckX0 - 3 : deckX1 + 10;
      B(px0, 0, pz - 6, px1, 10, pz + 6, XP.brickW);
      B(px0, 11, pz - 6, px1, 11, pz + 6, XP.stoneL);
      B(px0, 12, pz - 6, px1, 12, pz + 6, cap);
      // Warm glowing iron brazier perched on outer stone bridge pier!
      addBrazier(B, Math.round((px0 + px1) * 0.5), 13, pz, true);
    }
  }
  // Stepped masonry arch haunches bridging between piers under deck
  for (let k = 0; k < pierCentersZ.length - 1; k++) {
    const za = G(pierCentersZ[k]) + 10;
    const zb = G(pierCentersZ[k + 1]) - 10;
    B(deckX0 - 3, -10, za, deckX1 + 3, -5, za + 6, XP.stoneD);
    B(deckX0 - 3, -10, zb - 6, deckX1 + 3, -5, zb, XP.stoneD);
    B(deckX0 - 3, -7, za + 6, deckX1 + 3, -5, za + 12, XP.stone);
    B(deckX0 - 3, -7, zb - 12, deckX1 + 3, -5, zb - 6, XP.stone);
  }

  // Carved Han Stone Balustrades & Stepped Lotus/Lion Finials along both sides of the Stone Arch Bridge!
  for (const side of [-1, 1] as const) {
    const bx = side < 0 ? deckX0 - 2 : deckX1 + 1;
    // Continuous low plinth & carved stone rail panels (broken in two jagged gaps for battle-damaged realism!)
    B(bx, 0, brZ0 + 3, bx + 1, 5, brZ1 - 3, XP.stone);
    B(bx, 6, brZ0 + 3, bx + 1, 6, brZ1 - 3, XP.stoneL);
    B(bx, 7, brZ0 + 3, bx + 1, 7, brZ1 - 3, cap);
    // Decorative pierced balustrade slots + raised lotus finials every 3.4m
    for (let z = brZ0 + 4; z <= brZ1 - 4; z += 24) {
      B(bx, 2, z + 6, bx + 1, 4, z + 16, null);
      B(bx - 1, 0, z - 1, bx + 2, 9, z + 2, XP.stoneD);
      B(bx, 10, z, bx + 1, 12, z + 1, XP.stoneL);
      B(bx, 13, z, bx + 1, 13, z + 1, cap);
    }
    // Jagged broken parapet notches near North & South bridge breaks
    B(bx, 2, brZ0 + 20, bx + 1, 8, brZ0 + 30, null);
    B(bx, 2, brZ1 - 28, bx + 1, 8, brZ1 - 18, null);
  }
  // Jagged shattered stone lip steps at North (z=92.2) & South (z=120.2) broken ends + icicles
  B(deckX0 + 4, -4, brZ0 - 4, deckX1 - 6, -1, brZ0 - 1, XP.stoneD);
  B(deckX0 + 6, -4, brZ1 + 1, deckX1 - 4, -1, brZ1 + 4, XP.stoneD);
  for (let x = deckX0; x <= deckX1; x += 4) {
    B(x, -6, brZ0 - 1, x, -4, brZ0 - 1, XP.ice);
    B(x, -6, brZ1 + 1, x, -4, brZ1 + 1, XP.ice);
  }

  // 2) Organic Sculpted Snow-Clad Si River Gorge Crags, Broken River Watchtowers, Shoal Boulders, Sunk Skiffs & Dead Willows
  const cliffSpecs: ReadonlyArray<{ x: number; z0: number; z1: number; w: number; h: number; tower?: boolean }> = [
    { x: -24, z0: 82,  z1: 100, w: 12, h: 11.2, tower: true },
    { x:  25, z0: 84,  z1: 103, w: 13, h: 10.4 },
    { x: -27, z0: 103, z1: 124, w: 14, h: 12.6 },
    { x:  26, z0: 106, z1: 127, w: 13, h: 11.8, tower: true },
  ];
  for (let ci = 0; ci < cliffSpecs.length; ci++) {
    const cl = cliffSpecs[ci];
    const inDir = cl.x < 0 ? 1 : -1;
    const cx0 = G(cl.x - cl.w * 0.5), cx1 = G(cl.x + cl.w * 0.5);
    const cz0 = G(cl.z0), cz1 = G(cl.z1), czMid = Math.round((cz0 + cz1) * 0.5);
    const ch = G(cl.h);
    // Multi-lobe jagged basalt river bluff (3 staggered rock shoulders so ZERO flat rectangular slab faces!)
    B(cx0 - 8, -14, cz0 - 4, cx1 + 8, 8, cz1 + 4, XP.stoneDD);
    B(cx0 - 8, -6, cz0 - 4, cx1 + 8, -6, cz1 + 4, XP.shore);
    // Forward jutting basalt river-spur ribs along the water edge
    for (let s = 0; s < 4; s++) {
      const sz0 = cz0 + s * 28;
      const sz1 = Math.min(cz1, sz0 + 18 + (s % 2) * 6);
      const spurX = inDir > 0 ? cx1 + 6 + (s % 2) * 6 : cx0 - 6 - (s % 2) * 6;
      const sxA = Math.min(spurX, inDir > 0 ? cx1 - 6 : cx0 + 6);
      const sxB = Math.max(spurX, inDir > 0 ? cx1 - 6 : cx0 + 6);
      const sh = Math.floor(ch * (0.36 + (s % 3) * 0.16));
      B(sxA, -12, sz0, sxB, sh, sz1, (s & 1) ? XP.stoneD : XP.stoneDD);
      B(sxA + 2, sh + 1, sz0 + 2, sxB - 2, sh + 1, sz1 - 2, cap);
    }
    // Irregular stepped upper crag mass
    const mH = Math.floor(ch * 0.62);
    B(cx0 - 2, 8, cz0 + 2, cx1 + 2, mH, cz1 - 2, XP.stoneD);
    B(cx0, mH + 1, cz0 + 4, cx1, mH + 1, cz1 - 4, cap);
    B(cx0 + 6, mH + 1, cz0 + 10, cx1 - 6, ch, czMid + 14, XP.stone);
    B(cx0 + 8, ch + 1, cz0 + 12, cx1 - 8, ch + 1, czMid + 12, cap);
    B(cx0 + 4, mH + 1, czMid - 6, cx1 - 10, Math.floor(ch * 0.84), cz1 - 8, XP.stoneD);
    B(cx0 + 6, Math.floor(ch * 0.84) + 1, czMid - 4, cx1 - 12, Math.floor(ch * 0.84) + 1, cz1 - 10, cap);
    // Ruined river beacon watchtower perched on cliff shoulder
    if (cl.tower) {
      const tx = Math.round((cx0 + cx1) * 0.5);
      const tz = Math.round((cz0 + czMid + 12) * 0.5);
      B(tx - 13, ch + 1, tz - 13, tx + 13, ch + 21, tz + 13, XP.brickD);
      B(tx - 14, ch + 22, tz - 14, tx + 14, ch + 23, tz + 14, XP.stoneL);
      addPlasterWallX(B, tx - 10, tx + 10, tz - 10, ch + 24, ch + 37, { bay: 10 });
      addPlasterWallX(B, tx - 10, tx + 10, tz + 10, ch + 24, ch + 37, { bay: 10 });
      addHanRoofAlongX(B, tx - 14, tx + 14, tz - 14, tz + 14, ch + 37, 2, cap);
      addBrazier(B, tx + inDir * 11, ch + 24, tz, true);
    } else {
      addDeadWillow(B, Math.round((cx0 + cx1) * 0.5) + inDir * 6, mH + 2, czMid, 34, inDir, 0);
      addBrazier(B, Math.round((cx0 + cx1) * 0.5) + inDir * 12, mH + 2, cz0 + 16, true);
    }
  }

  // Half-submerged broken wooden war-skiffs & drifting rock shoals in the Frozen Si River
  addSunkSkiff(B, G(-10.5), G(86.5), -4, true);
  addSunkSkiff(B, G( 11.2), G(111.0), -4, false);
  addSunkSkiff(B, G(-10.8), G(125.5), -4, true);

  return yield* finishVoxGroup(w, 'baimenZone3Viaduct', 1.4, false);
}

// ================================================================== ZONE 4: Brand-New Permanent Phase-2 Battlefield (泗水河心八角孤亭 · 断桥搁浅战船阵)
// Built 1:1 from P2_OCTAGON_LAYOUT so EVERY walkable tile, water channel, cover pillar, stranded warship plank & 5 ice floes
// match FloorGrid & combat solids voxel-for-voxel — RADICALLY different structure & materials from Phase-1 rectangular White Gate Tower!

function rectContains(r: Rect, x: number, z: number): boolean {
  return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
}

/** Broken Crimson Lacquer Han Pavilion Pillar on a carved stone drum plinth (octagonal pavilion centerpiece!). */
function addBrokenCrimsonPillar(B: CellBx, cx: number, cz: number, hCells: number, cap: number) {
  // Stepped carved stone drum base (y = 0..4)
  B(cx - 4, 0, cz - 4, cx + 4, 1, cz + 4, XP.stoneD);
  B(cx - 3, 2, cz - 3, cx + 3, 3, cz + 3, XP.stoneL);
  B(cx - 4, 2, cz - 2, cx + 4, 2, cz + 2, XP.stone);
  B(cx - 2, 2, cz - 4, cx + 2, 2, cz + 4, XP.stone);
  // Bronze collar ring
  B(cx - 3, 4, cz - 3, cx + 3, 4, cz + 3, XP.iron);
  // Crimson lacquered cylindrical-voxel column shaft with jagged broken crown
  B(cx - 2, 5, cz - 3, cx + 2, hCells, cz + 3, XP.redD);
  B(cx - 3, 5, cz - 2, cx + 3, hCells, cz + 2, XP.redD);
  // Sunlit crimson vertical flutes & wood splinter stubs at break
  B(cx - 2, 6, cz + 3, cx + 2, hCells - 2, cz + 3, XP.red);
  B(cx - 3, 6, cz - 1, cx - 3, hCells - 3, cz + 1, XP.red);
  B(cx - 2, hCells + 1, cz - 2, cx + 1, hCells + 3, cz + 1, XP.woodD);
  B(cx, hCells + 1, cz - 1, cx + 2, hCells + 4, cz + 2, XP.wood);
  B(cx - 2, hCells + 1, cz + 1, cx - 1, hCells + 1, cz + 2, cap);
}

function* buildZone4P2Arena(sp: ShapePlan): Generator<void, THREE.Group> {
  const w = new VoxWorld(C, true);
  const B = makeBoxHelper(w);
  const cap = XP.snow;

  const bx0 = G(sp.box.x0), bx1 = G(sp.box.x1);
  const bz0 = G(sp.box.z0), bz1 = G(sp.box.z1);
  const nx = bx1 - bx0 + 1;
  const nz = bz1 - bz0 + 1;

  // 1) Precompute 1:1 island zone IDs directly from P2_OCTAGON_LAYOUT.dryRects:
  //    1 = Central Octagonal Pavilion (warm golden-slate mosaic + crimson lotus medallion!)
  //    2 = North Ruined Stone Bridgehead (weathered wet grey bridge ashlar)
  //    3 = South Stranded Han Timber Warship (dark weathered timber deck planks!)
  //    4 = West NW Basalt Crag Shoal & East SE Sluice Shoal (dark river basalt + wet stone)
  const zoneId = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    const gz = bz0 + iz;
    const wz = (gz + 0.5) * C;
    for (let ix = 0; ix < nx; ix++) {
      const gx = bx0 + ix;
      const wx = (gx + 0.5) * C;
      let zid = 0;
      const dr = P2_OCTAGON_LAYOUT.dryRects;
      for (let k = 0; k < dr.length; k++) {
        if (rectContains(dr[k], wx, wz)) {
          if (k <= 2) zid = 1;
          else if (k === 3) zid = 2;
          else if (k <= 6) zid = 3;
          else zid = 4;
          break;
        }
      }
      zoneId[iz * nx + ix] = zid;
    }
  }

  for (let iz = 0; iz < nz; iz++) {
    const gz = bz0 + iz;
    const wz = (gz + 0.5) * C;
    const row = Math.floor(gz / 9);
    const off = (row & 1) ? 4 : 0;
    const isJZ = ((gz % 9) + 9) % 9 === 0;
    for (let ix = 0; ix < nx; ix++) {
      const zid = zoneId[iz * nx + ix];
      if (!zid) continue;
      const gx = bx0 + ix;
      const wx = (gx + 0.5) * C;
      const edge = ix === 0 || ix === nx - 1 || iz === 0 || iz === nz - 1
        || !zoneId[iz * nx + (ix - 1)] || !zoneId[iz * nx + (ix + 1)]
        || !zoneId[(iz - 1) * nx + ix] || !zoneId[(iz + 1) * nx + ix];

      if (zid === 1) {
        // CENTRAL OCTAGONAL HAN RIVER PAVILION: warm golden-sandstone radial mosaic + crimson octagonal lotus ring!
        const radOct = Math.max(Math.abs(wx), Math.abs(wz), (Math.abs(wx) + Math.abs(wz)) * 0.7071);
        if (edge) {
          w.set(gx, -1, gz, 0xb8aa94);
          B(gx, -10, gz, gx, -2, gz, XP.stoneDD);
          w.set(gx, -5, gz, XP.shore);
        } else if (radOct < 1.85) {
          // Central carved bronze-and-crimson octagonal river medallion
          const ring = Math.abs(radOct - 1.55) < 0.22 || Math.abs(wx) < 0.16 || Math.abs(wz) < 0.16;
          w.set(gx, -1, gz, ring ? XP.redD : 0x6f5c49);
        } else if (radOct > 3.65 && radOct < 4.10) {
          // Carved pale sandstone octagonal ring inlay
          w.set(gx, -1, gz, 0xa89b86);
        } else {
          const isJX = (((gx + off) % 8) + 8) % 8 === 0;
          const warmA = 0x8a7d6c, warmB = 0x7d7161, warmJ = 0x52483e;
          w.set(gx, -1, gz, (isJZ || isJX) ? warmJ : (((Math.floor((gx + off) / 8) + row) & 1) ? warmB : warmA));
        }
      } else if (zid === 3) {
        // SOUTH STRANDED HAN TIMBER WARSHIP: warm dark weathered ship planking running East-West with cross deck ribs!
        if (edge) {
          w.set(gx, -1, gz, XP.woodD);
          B(gx, -9, gz, gx, -2, gz, XP.plankD);
          w.set(gx, -4, gz, XP.wood);
        } else {
          const isPlankSeamZ = ((gz % 4) + 4) % 4 === 0;
          const isRibX = ((gx % 16) + 16) % 16 === 0;
          const plankBand = (Math.floor(gz / 4) & 1) ? XP.plank : XP.wood;
          w.set(gx, -1, gz, isPlankSeamZ ? XP.plankD : (isRibX ? XP.woodD : plankBand));
        }
      } else if (zid === 4) {
        // ASYMMETRIC NW & SE BASALT RIVER CRAG SHOALS: dark rugged river stone with frost-dusted rim
        if (edge) {
          w.set(gx, -1, gz, XP.stone);
          B(gx, -11, gz, gx, -2, gz, XP.stoneDD);
          w.set(gx, -5, gz, XP.shore);
        } else {
          const isJX = (((gx + off) % 7) + 7) % 7 === 0;
          const isJ2 = ((gz % 7) + 7) % 7 === 0;
          w.set(gx, -1, gz, (isJ2 || isJX) ? 0x36424a : (((Math.floor((gx + off) / 7) + Math.floor(gz / 7)) & 1) ? 0x52616a : 0x5e6e78));
        }
      } else {
        // NORTH RUINED HAN STONE BRIDGEHEAD PIER: weathered wet ashlar bridge stones
        if (edge) {
          w.set(gx, -1, gz, XP.kerb);
          B(gx, -10, gz, gx, -2, gz, XP.stoneDD);
          w.set(gx, -5, gz, XP.shore);
        } else {
          const isJX = (((gx + off) % 8) + 8) % 8 === 0;
          w.set(gx, -1, gz, (isJZ || isJX) ? XP.joint : (((Math.floor((gx + off) / 8) + row) & 1) ? XP.slabB : XP.slab));
        }
      }
    }
  }

  // 2) CENTRAL OCTAGONAL PAVILION ARCHITECTURE: 4 Broken Crimson Lacquer Pillars + Carved Low Balustrade Curbs + 4 Corner Lantern Braziers!
  const pillarDefs: ReadonlyArray<readonly [number, number, number]> = [
    [-5.1, -4.4, 22], [ 5.1, -4.4, 19],
    [-5.1,  4.4, 16], [ 5.1,  4.4, 20],
  ];
  for (const [px, pz, ph] of pillarDefs) {
    addBrokenCrimsonPillar(B, G(px), G(pz), ph, cap);
  }
  // Low carved stone octagonal bevel curbs & warm glowing iron braziers strictly at outer bevel rims (clear of all 4 ice-floe openings!)
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      addBrazier(B, G(sx * 6.5), 0, G(sz * 3.1), true);
      // Low carved stone bench/kerb along diagonal bevel edge (y <= 0.42m, never blocks sightline!)
      B(G(sx * 5.8) - 2, 0, G(sz * 4.8) - 2, G(sx * 5.8) + 2, 2, G(sz * 4.8) + 2, XP.stoneL);
    }
  }
  // Submerged octagonal stone river cutwaters protruding beneath the pavilion
  for (const sx of [-1, 1] as const) {
    B(G(sx * 7.6), -12, G(-2.0), G(sx * 9.0), -2, G(2.0), XP.stoneDD);
    B(G(sx * 7.8), -1, G(-1.4), G(sx * 8.6), -1, G(1.4), XP.stoneD);
  }

  // 3) NORTH ARM: Open-Air Shattered Han Stone Arch Bridgehead Twin Piers + Cracked Rubble Sill + Northern Bridge Stub!
  // Leaves BOTH NW (x < -5) & NE (x > +5) 100% OPEN TO WINTER RIVER (completely breaking Phase 1's enclosed fortress wall!)
  const bridgeZ0 = G(-16.8), bridgeZ1 = G(-14.0);
  const gapHalf = G(3.15);
  for (const side of [-1, 1] as const) {
    const px = G(side * 4.4);
    const px0 = px - 8, px1 = px + 8;
    const innerX = side < 0 ? px1 : px0;
    // Weathered stone & brick bridgehead tower pier
    B(px0, -10, bridgeZ0, px1, -1, bridgeZ1, XP.stoneDD);
    B(px0, 0, bridgeZ0, px1, 5, bridgeZ1, XP.stoneD);
    B(px0 + 1, 6, bridgeZ0 + 1, px1 - 1, 16, bridgeZ1 - 1, XP.brickW);
    B(px0 + 1, 17, bridgeZ0 + 1, px1 - 1, 17, bridgeZ1 - 1, XP.line);
    B(px0 + 1, 18, bridgeZ0 + 1, px1 - 1, 32, bridgeZ1 - 1, XP.brick);
    for (let y = 20; y <= 30; y += 4) {
      B(px0 + 1, y, bridgeZ1 - 1, px1 - 1, y, bridgeZ1 - 1, XP.brickD);
      B(px0 + 1, y, bridgeZ0 + 1, px1 - 1, y, bridgeZ0 + 1, XP.brickD);
    }
    // Crimson lacquered timber gate-jambs & broken lintel tooth framing the open-sky arch!
    B(innerX - side, 4, bridgeZ0 + 4, innerX, 30, bridgeZ0 + 8, XP.redD);
    B(innerX - side, 4, bridgeZ1 - 8, innerX, 30, bridgeZ1 - 4, XP.redD);
    B(px0, 33, bridgeZ0, px1, 34, bridgeZ1, XP.stoneL);
    B(px0 + 1, 35, bridgeZ0 + 1, px1 - 1, 35, bridgeZ1 - 1, cap);
    // Compact Han watch-pavilion turret atop each bridgehead pier (warm lattice windows visible in Freeze Frame!)
    addPlasterWallX(B, px0 + 3, px1 - 3, bridgeZ1 - 3, 36, 48, { bay: 8 });
    addPlasterWallX(B, px0 + 3, px1 - 3, bridgeZ0 + 3, 36, 48, { bay: 8 });
    addPlasterWallZ(B, px0 + 3, bridgeZ0 + 3, bridgeZ1 - 3, 36, 48, { bay: 8 });
    addPlasterWallZ(B, px1 - 3, bridgeZ0 + 3, bridgeZ1 - 3, 36, 48, { bay: 8 });
    addLatticeWinX(B, px - 4, px + 4, bridgeZ1 - 2, 39, 45, true);
    addLatticeWinX(B, px - 4, px + 4, bridgeZ0 + 2, 39, 45, true);
    addHanRoofAlongX(B, px0 - 2, px1 + 2, bridgeZ0, bridgeZ1, 48, 2, cap);
    // Blazing braziers & tattered crimson banner pole
    addBrazier(B, px, 36, bridgeZ1, true);
    addBrazier(B, innerX - side * 3, 0, bridgeZ1 + 3, true);
    const poleX = side < 0 ? px0 + 2 : px1 - 2;
    B(poleX, 36, bridgeZ1 - 1, poleX + 1, 62, bridgeZ1, XP.woodD);
    const fA = Math.min(poleX, poleX - side * 7), fB = Math.max(poleX, poleX - side * 7);
    B(fA, 50, bridgeZ1, fB, 60, bridgeZ1, XP.redD);
    B(fA, 59, bridgeZ1, fB, 60, bridgeZ1, XP.red);
  }
  // Open-sky broken crimson timber lintel stubs at pier cheeks + cracked 0.56m rubble sill at z = -15.6 (vaulted cleanly at 15.66s!)
  const zGateMid = Math.round((bridgeZ0 + bridgeZ1) * 0.5);
  B(-gapHalf, 26, zGateMid - 5, -gapHalf + 6, 30, zGateMid + 5, XP.redD);
  B( gapHalf - 6, 24, zGateMid - 5,  gapHalf, 28, zGateMid + 5, XP.redD);
  B(-gapHalf, 0, zGateMid - 6, gapHalf, 2, zGateMid + 6, XP.stoneD);
  paveSlabs(w, -gapHalf + 1, gapHalf - 1, zGateMid - 5, zGateMid + 5, 3, 6, 6, XP.slab, XP.slabW, XP.joint);
  // Broken Han stone arch bridge stub extending North out of the bridgehead (z = -19.5..-16.8) -> visually connects to Zone 3 bridge!
  B(-gapHalf - 5, -12, G(-19.8), gapHalf + 5, -2, bridgeZ0, XP.stoneDD);
  paveSlabs(w, -gapHalf - 3, gapHalf + 3, G(-19.5), bridgeZ0, -1, 6, 7, XP.slabW, XP.slab, XP.joint);
  B(-gapHalf - 5, 0, G(-19.5), -gapHalf - 4, 5, bridgeZ0, XP.stone);
  B( gapHalf + 4, 0, G(-19.5),  gapHalf + 5, 5, bridgeZ0, XP.stone);

  // 4) SOUTH ARM: MASSIVE 28m STRANDED HAN TIMBER WARSHIP DETAILS (ram bow, shattered gunwales, snapped mast, lantern, crates — camera-safe!)
  const shipZ0 = G(10.4), shipZ1 = G(16.0);
  // Low broken timber gunwales along North & South hull edges (strictly y <= 0.70m so Phase-2 camera is 100% clear!)
  B(G(-10.4), 0, shipZ1 - 1, G(10.4), 4, shipZ1, XP.woodD);
  B(G(-10.4), 5, shipZ1 - 1, G(10.4), 5, shipZ1, XP.redD);
  // Broken North gunwale sections flanking the South Ice-Floe #1 boarding gap (x in [-2.4, +2.4] left cleanly open!)
  B(G(-10.4), 0, shipZ0, G(-2.6), 3, shipZ0 + 1, XP.woodD);
  B(G(  2.6), 0, shipZ0, G(10.4), 3, shipZ0 + 1, XP.woodD);
  // Pointed Bronze-Shod Ram Bow jutting West to x = -16.4 (unmistakable warship prow silhouette!)
  B(G(-15.6), -6, G(12.2), G(-14.2), 2, G(14.2), XP.woodD);
  B(G(-16.8), -4, G(12.8), G(-15.6), 2, G(13.6), XP.iron);
  B(G(-14.2), 0, G(11.6), G(-10.4), 4, G(11.8), XP.redD);
  B(G(-14.2), 0, G(14.6), G(-10.4), 4, G(14.8), XP.redD);
  // Elevated Shattered Stern Quarterdeck East (x = +10.4..+14.6, y <= 0.85m, warm stern lantern & rudder post!)
  B(G(13.6), -6, G(11.2), G(14.6), 5, G(15.2), XP.woodD);
  B(G(13.6), 6, G(11.2), G(14.6), 6, G(15.2), XP.redD);
  addBrazier(B, G(12.8), 0, G(14.6), true);
  addBrazier(B, G(-12.4), 0, G(13.2), true);
  // Snapped Warship Timber Mast Stump (+5.6, +13.2) + draped crimson sailcloth + deck supply crates!
  const mx = G(5.6), mz = G(13.2);
  B(mx - 4, 0, mz - 4, mx + 4, 2, mz + 4, XP.woodD);
  B(mx - 3, 3, mz - 3, mx + 3, 15, mz + 3, XP.wood);
  B(mx - 2, 16, mz - 2, mx + 1, 18, mz + 1, XP.plankL);
  // Fallen crimson sailcloth & spar lying flat along deck South of mast
  B(mx - 12, 0, mz + 4, mx + 8, 1, mz + 10, XP.redD);
  B(mx - 10, 1, mz + 5, mx + 6, 1, mz + 9, XP.red);
  B(G(-8.6), 0, G(14.0), G(-6.8), 4, G(15.4), XP.plankD);
  B(G(-8.4), 5, G(14.2), G(-7.2), 5, G(15.2), cap);

  // 5) ASYMMETRIC NW CRAG SHOAL & SE SLUICE SHOAL LANDMARKS (matching P2_OCTAGON_LAYOUT solids!)
  // NW Basalt Crag & Gnarled Leaning Dead Willow at (-16.4, -9.6)
  const nwx = G(-16.4), nwz = G(-9.6);
  B(nwx - 8, 0, nwz - 8, nwx + 7, 6, nwz + 7, XP.stoneDD);
  B(nwx - 6, 7, nwz - 6, nwx + 5, 13, nwz + 5, XP.stoneD);
  B(nwx - 5, 14, nwz - 5, nwx + 4, 14, nwz + 4, cap);
  addDeadWillow(B, nwx, 14, nwz, 28, 1, 1);
  addBrazier(B, G(-12.4), 0, G(0.4), true);

  // SE Broken Stone Beacon Plinth & Glowing Brazier at (+16.4, +6.6) + weathered timber dock pilings!
  const sex = G(16.4), sez = G(6.6);
  B(sex - 6, 0, sez - 6, sex + 6, 8, sez + 6, XP.brickW);
  B(sex - 7, 9, sez - 7, sex + 7, 10, sez + 7, XP.stoneL);
  addBrazier(B, sex, 11, sez, true);
  // Low ruined timber dock spur jutting off East SE shoal
  for (const pz of [-0.6, 2.4, 5.4]) {
    B(G(17.6), -12, G(pz) - 1, G(18.2), 3, G(pz) + 1, XP.woodD);
  }

  // 6) OPEN WINTER RIVER ATMOSPHERE: Scattered Half-Sunk Skiffs, Mooring Pilings & Low Dark Basalt Reefs (NO boxy side walls!)
  addSunkSkiff(B, G(-16.2), G(5.4), -4, true);
  addSunkSkiff(B, G( 17.8), G(-7.8), -4, false);
  addSunkSkiff(B, G(-11.8), G(-16.2), -4, false);
  addSunkSkiff(B, G( 13.6), G(-14.6), -4, true);
  const pilings: ReadonlyArray<readonly [number, number]> = [
    [-19.2, -3.0], [-19.8, 3.8], [-8.8, -14.0], [9.2, -13.6], [19.4, -4.4], [18.8, 12.2], [-17.4, 14.2],
  ];
  for (const [px, pz] of pilings) {
    B(G(px) - 1, -12, G(pz) - 1, G(px) + 1, 3, G(pz) + 1, XP.woodD);
    B(G(px) - 1, 4, G(pz) - 1, G(px) + 1, 4, G(pz) + 1, cap);
  }
  // Organic asymmetric dark wet basalt reef clusters far outside the river channels (irregular L/diagonal lobes — ZERO geometric concentric squares!)
  const farReefs: ReadonlyArray<{ x: number; z: number; lobes: ReadonlyArray<readonly [number, number, number, number, number]> }> = [
    { x: -27.5, z: -14.2, lobes: [[0, 0, 2.6, 3.8, 1.4], [2.0, -2.4, 2.0, 2.2, 0.9], [-1.8, 2.6, 2.2, 2.0, 1.1]] },
    { x: -29.8, z:   5.8, lobes: [[0, 0, 3.2, 2.4, 1.6], [2.4, 1.6, 1.8, 2.4, 0.8], [-1.4, -2.2, 2.0, 1.8, 1.0]] },
    { x:  28.4, z: -11.5, lobes: [[0, 0, 2.8, 3.4, 1.5], [-2.2, 2.2, 2.0, 2.2, 0.9], [1.6, -2.4, 2.2, 1.8, 1.1]] },
    { x:  27.2, z:  12.4, lobes: [[0, 0, 3.0, 2.6, 1.4], [-2.0, -2.0, 1.8, 2.4, 0.8], [2.2, 1.8, 2.0, 1.8, 1.0]] },
  ];
  for (let i = 0; i < farReefs.length; i++) {
    const rf = farReefs[i];
    for (let li = 0; li < rf.lobes.length; li++) {
      const [dx, dz, rxM, rzM, hM] = rf.lobes[li];
      const cx = G(rf.x + dx), cz = G(rf.z + dz), rx = G(rxM), rz = G(rzM), ch = G(hM);
      B(cx - rx, -12, cz - rz, cx + rx, Math.max(0, Math.floor(ch * 0.5)), cz + rz, XP.stoneDD);
      B(cx - rx, -5, cz - rz, cx + rx, -5, cz + rz, XP.shore);
      if (li === 0) {
        const ox = (i & 1) ? 3 : -3;
        B(cx - Math.floor(rx * 0.55) + ox, Math.floor(ch * 0.5) + 1, cz - Math.floor(rz * 0.5),
          cx + Math.floor(rx * 0.45) + ox, ch, cz + Math.floor(rz * 0.55), XP.stoneD);
        B(cx - Math.floor(rx * 0.25) + ox, ch + 1, cz - Math.floor(rz * 0.2),
          cx + Math.floor(rx * 0.15) + ox, ch + 1, cz + Math.floor(rz * 0.25), XP.frost);
      }
    }
  }

  return yield* finishVoxGroup(w, 'baimenZone4P2Arena', 1.48, false);
}

// ================================================================== Distant Flooded Xiapi + White Gate Tower Horizon Silhouette
// Placed ~78m North of Zone 4 (zLocal = -82, i.e., z = +64 during chase & z = -82 in Phase 2) ONLY visible looking North
// from Zone 4 / Phase 2 once baseArena is hidden, giving an unmistakable distant horizon silhouette of the flooded city left behind!

function* buildNorthDistantCity(): Generator<void, THREE.Group> {
  const Cfar = 0.56; // Macro distant skyline voxels -> 2 DCs, super crisp silhouette at 75m!
  const w = new VoxWorld(Cfar, true);
  const gf = (m: number) => Math.round(m / Cfar);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(gf(x0), gf(x1)), Math.min(gf(y0), gf(y1)), Math.min(gf(z0), gf(z1)),
          Math.max(gf(x0), gf(x1)), Math.max(gf(y0), gf(y1)), Math.max(gf(z0), gf(z1)), col, glow);
  };

  // Flooded outer Xiapi wall & distant 3-storey White Gate Tower silhouette glowing across the Frozen Si River (zLocal = -92)
  const zW = -92.0;
  bx(-92, -3.5, zW - 3.0, 92, 6.2, zW + 3.0, 0x3b4956);
  bx(-92, 6.2, zW - 3.0, 92, 6.8, zW + 3.0, 0x8ea4b4);
  // Distant White Gate Tower 3-storey tiered silhouette centered at x = -2.0
  bx(-12, 6.2, zW - 4.0, 8, 12.2, zW + 4.0, 0x7c8e9c);
  bx(-13, 12.2, zW - 5.0, 9, 13.8, zW + 5.0, 0x222c36);
  bx(-9, 13.8, zW - 3.4, 5, 18.2, zW + 3.4, 0x8a9ca8);
  bx(-10, 18.2, zW - 4.2, 6, 19.6, zW + 4.2, 0x202a34);
  bx(-6, 19.6, zW - 2.6, 2, 23.0, zW + 2.6, 0x94a6b4);
  bx(-7, 23.0, zW - 3.2, 3, 24.6, zW + 3.2, 0x1e2830);
  bx(-6.5, 24.6, zW - 1.2, 2.5, 25.4, zW + 1.2, 0xc2d4e0);
  // Warm distant amber window pinpricks on White Gate Tower silhouette (readable across winter mist!)
  for (const wx of [-8.0, -4.5, 0.5, 4.0]) bx(wx - 0.8, 8.2, zW + 4.1, wx + 0.8, 10.4, zW + 4.2, 0xdfa048, 1);
  for (const wx of [-5.5, -2.0, 1.5])       bx(wx - 0.8, 15.2, zW + 3.5, wx + 0.8, 17.0, zW + 3.6, 0xdfa048, 1);
  bx(-3.2, 20.6, zW + 2.7, -0.8, 22.0, zW + 2.8, 0xe8ae52, 1);

  // Flanking distant winter mountain ridges & watchtowers framing the river valley
  bx(-115, -3.0, zW - 28, -42, 22.0, zW - 8, 0x2a3846);
  bx(  40, -3.0, zW - 28, 118, 20.0, zW - 8, 0x2a3846);
  bx(-105, 22.0, zW - 24, -52, 24.0, zW - 12, 0x768b9c);
  bx(  50, 20.0, zW - 24, 108, 22.0, zW - 12, 0x768b9c);

  return yield* finishVoxGroup(w, 'baimenNorthDistantCity', 1.35, false);
}

// ================================================================== Continuous Si River Water Basin (Seamless Under Zones 2, 3 & 4!)

function buildRiverBasin(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'baimenContinuousRiverBasin';

  // Deep dark riverbed spanning Zone 2 outer flanks, full Zone 3 Si River Gorge, and Zone 4 Phase-2 Island (z = +18 .. +270)
  const bed = new THREE.Mesh(
    new THREE.PlaneGeometry(280, 260),
    new THREE.MeshLambertMaterial({ color: XP.bed }),
  );
  bed.rotation.x = -Math.PI / 2;
  bed.position.set(0, -1.25, 146);
  bed.receiveShadow = true;
  bed.frustumCulled = false;
  bed.userData.noBatch = true;
  g.add(bed);

  // Continuous deep ink-blue animated Si River surface (exact same createWaterMesh shader as Xiapi stages!)
  const water = createWaterMesh(280, 260, XP.water, { kind: 'flood', emissive: 0x08131a, opacity: 0.90 });
  water.position.set(0, -0.52, 146);
  water.frustumCulled = false;
  water.userData.noBatch = true;
  g.add(water);

  return g;
}

/** Build the complete 1-World Continuous Chase Corridor & New Phase-2 Battlefield (all 3 new zones seamlessly joined!). */
export function* buildContinuousBaimenChaseWorld(sp: ShapePlan, repeat = false): Generator<void, ContinuousBaimenWorld> {
  const root = new THREE.Group();
  root.name = 'baimenContinuousChaseWorld';
  root.visible = false;

  // Room loading can be cancelled between slices. Attach each completed mesh
  // immediately so the generator's finally block can release every finished zone.
  let ready = false;
  try {
    const riverBasin = buildRiverBasin();
    root.add(riverBasin);
    const zone2Street = repeat ? new THREE.Group() : yield* buildZone2Street();
    root.add(zone2Street);
    const zone3Viaduct = yield* buildZone3Viaduct();
    root.add(zone3Viaduct);

    const zone4P2Arena = yield* buildZone4P2Arena(sp);
    root.add(zone4P2Arena);
    zone4P2Arena.position.set(0, 0, P2_OFFSET_Z);

    const northDistantCity = yield* buildNorthDistantCity();
    northDistantCity.position.set(0, 0, P2_OFFSET_Z);
    northDistantCity.visible = false;

    // Warm brazier glow centered on the new Zone 4 Ruined Bridgehead Piers (follows P2_OFFSET_Z automatically inside root!)
    const p2BrazierLight = new THREE.PointLight(0xffa84c, 0.0, 22, 1.4);
    p2BrazierLight.position.set(-1.0, 4.4, P2_OFFSET_Z - 12.2);

    root.add(northDistantCity, p2BrazierLight);
    ready = true;
    return {
      root,
      zone2Street,
      zone3Viaduct,
      zone4P2Arena,
      riverBasin,
      northDistantCity,
      p2BrazierLight,
      dispose: () => {
        disposeObjTree(root);
        root.parent?.remove(root);
      },
    };
  } finally {
    if (!ready) disposeObjTree(root);
  }
}
