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

function finishVoxGroup(w: VoxWorld, name: string, glowStrength = 1.4, castShadow = false): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  for (const m of w.build({ glow: glowStrength })) {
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

function buildZone2Street(): THREE.Group {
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

  return finishVoxGroup(w, 'baimenZone2Street', 1.38, false);
}

// ================================================================== ZONE 3: Frozen Si River Gorge & Authentic Han Stone Arch Bridge (z = +78.5 .. +135.5)

function buildZone3Viaduct(): THREE.Group {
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

  return finishVoxGroup(w, 'baimenZone3Viaduct', 1.4, false);
}

// ================================================================== ZONE 4: Brand-New Permanent Phase-2 Battlefield (泗水断桥残台 · 孤岛水城)
// Built 1:1 from ShapePlan (sp) so EVERY permanent dry stone island, water channel, # solid obstacle, and 5 floating ice floes
// match FloorGrid & combat solids voxel-for-voxel — ZERO flashback to Phase-1 White Gate Tower!

function rectContains(r: Rect, x: number, z: number): boolean {
  return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
}

function buildZone4P2Arena(sp: ShapePlan): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBoxHelper(w);
  const cap = XP.snow;

  const coll = sp.fixed?.collapsible ?? [];
  const solids = sp.solid ?? [];
  const bx0 = G(sp.box.x0), bx1 = G(sp.box.x1);
  const bz0 = G(sp.box.z0), bz1 = G(sp.box.z1);

  // 1) Exact 5 Permanent Dry River-Stone Islands matching FloorGrid (minus all collapsible `,` water channels!)
  // Precompute dry mask so every shoreline gets a crisp weathered kerb + submerged stone skirt down to y = -12!
  const nx = bx1 - bx0 + 1;
  const nz = bz1 - bz0 + 1;
  const dry = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    const gz = bz0 + iz;
    const wz = (gz + 0.5) * C;
    for (let ix = 0; ix < nx; ix++) {
      const gx = bx0 + ix;
      const wx = (gx + 0.5) * C;
      let isWater = false;
      for (let k = 0; k < coll.length; k++) {
        if (rectContains(coll[k], wx, wz)) { isWater = true; break; }
      }
      if (!isWater) dry[iz * nx + ix] = 1;
    }
  }

  for (let iz = 0; iz < nz; iz++) {
    const gz = bz0 + iz;
    const row = Math.floor(gz / 9);
    const off = (row & 1) ? 4 : 0;
    const isJZ = ((gz % 9) + 9) % 9 === 0;
    for (let ix = 0; ix < nx; ix++) {
      if (!dry[iz * nx + ix]) continue;
      const gx = bx0 + ix;
      const edge = ix === 0 || ix === nx - 1 || iz === 0 || iz === nz - 1
        || !dry[iz * nx + (ix - 1)] || !dry[iz * nx + (ix + 1)]
        || !dry[(iz - 1) * nx + ix] || !dry[(iz + 1) * nx + ix];
      if (edge) {
        // Pale frost-trimmed river-stone kerb + grounded submerged masonry skirt down to riverbed!
        w.set(gx, -1, gz, XP.kerb);
        B(gx, -10, gz, gx, -2, gz, XP.stoneDD);
        w.set(gx, -5, gz, XP.shore);
      } else {
        const isJX = (((gx + off) % 8) + 8) % 8 === 0;
        const wz = (gz + 0.5) * C, wx = (gx + 0.5) * C;
        // Distinct weathered Si River stonework: warmer river-slate tones + subtle carved rim around Central Drum Island
        const onCenter = wx >= -10.78 && wx <= 2.94 && wz >= -2.94 && wz <= 6.86;
        const body = onCenter ? 0x7b8992 : 0x6c7a82;
        const alt  = onCenter ? 0x728089 : 0x627078;
        w.set(gx, -1, gz, (isJZ || isJX) ? XP.joint : (((Math.floor((gx + off) / 8) + row) & 1) ? alt : body));
      }
    }
  }

  // 2) Build Brand-New Si River Bridgehead Architecture on EXACT `#` Solid Rects from ShapePlan!
  for (const r of solids) {
    const x0 = G(r.x0), x1 = G(r.x1), z0 = G(r.z0), z1 = G(r.z1);
    const rw = r.x1 - r.x0;
    const rd = r.z1 - r.z0;

    if (r.z0 < -14.0 && rw >= 9.0) {
      // MONUMENTAL NORTH LANDMARK (replaces Phase-1 White Gate Tower!):
      // "泗水残桥北墩 · 露天破水石门" — Open-Sky Ruined Han Stone Bridgehead Twin Watch-Piers & Shattered Timber-Lintel Portal!
      // NO thick grey tunnel box: thin open-sky central arch (2.4m deep broken stone piers + crimson lintel stubs + glowing braziers)
      // frames both Liu Bai's 15.66s explosive leap AND the Freeze Frame / top-down Phase-2 vista North toward the shattered Stone Bridge!
      const cx = Math.round((x0 + x1) * 0.5);
      const gapHalf = G(3.15);
      // Solid submerged river foundation under BOTH piers (leaving central arch sill thin & weathered!)
      B(x0, -10, z0, cx - gapHalf, -1, z1, XP.stoneDD);
      B(cx + gapHalf, -10, z0, x1, -1, z1, XP.stoneDD);
      B(x0, 0, z0, cx - gapHalf, 5, z1, XP.stoneD);
      B(cx + gapHalf, 0, z0, x1, 5, z1, XP.stoneD);
      // Twin massive weathered brick-and-stone bridgehead bastions left & right
      for (const side of [-1, 1] as const) {
        const px0 = side < 0 ? x0 + 1 : cx + gapHalf;
        const px1 = side < 0 ? cx - gapHalf : x1 - 1;
        const pMid = Math.round((px0 + px1) * 0.5);
        const innerX = side < 0 ? px1 : px0;
        // Brick bastion body with damp waterline & brick courses
        B(px0, 6, z0 + 1, px1, 16, z1 - 1, XP.brickW);
        B(px0, 17, z0 + 1, px1, 17, z1 - 1, XP.line);
        B(px0, 18, z0 + 1, px1, 36, z1 - 1, XP.brick);
        for (let y = 20; y <= 34; y += 4) {
          B(px0, y, z1 - 1, px1, y, z1 - 1, XP.brickD);
          B(px0, y, z0 + 1, px1, y, z0 + 1, XP.brickD);
          B(innerX, y, z0 + 1, innerX, y, z1 - 1, XP.brickD);
        }
        // Carved stone pilasters & crimson timber gate-jambs framing the open portal cheeks (eliminates plain grey tunnel look!)
        B(innerX - side, 4, z0 + 8, innerX, 34, z0 + 12, XP.redD);
        B(innerX - side, 4, z1 - 12, innerX, 34, z1 - 8, XP.redD);
        B(px0 - 1, 37, z0, px1 + 1, 38, z1, XP.stoneL);
        B(px0, 39, z0 + 1, px1, 39, z1 - 1, cap);
        // Stepped weathered timber & plaster watch-pavilion atop each river bastion
        const pvX0 = px0 + 4, pvX1 = px1 - 4;
        addPlasterWallX(B, pvX0, pvX1, z1 - 4, 40, 54, { bay: 8 });
        addPlasterWallX(B, pvX0, pvX1, z0 + 4, 40, 54, { bay: 8 });
        addPlasterWallZ(B, pvX0, z0 + 4, z1 - 4, 40, 54, { bay: 8 });
        addPlasterWallZ(B, pvX1, z0 + 4, z1 - 4, 40, 54, { bay: 8 });
        addLatticeWinX(B, pMid - 6, pMid + 6, z1 - 3, 44, 51, true);
        addLatticeWinX(B, pMid - 6, pMid + 6, z0 + 3, 44, 51, true);
        addHanRoofAlongX(B, pvX0 - 4, pvX1 + 4, z0 + 1, z1 - 1, 54, 2, cap);
        // Blazing iron braziers on front/rear bastion ledges + portal flanks (warm dramatic rim light as hero leaps in!)
        addBrazier(B, pMid, 40, z1 - 1, true);
        addBrazier(B, side < 0 ? px1 - 3 : px0 + 3, 6, z1 - 1, true);
        addBrazier(B, side < 0 ? px1 - 3 : px0 + 3, 6, z0 + 2, true);
        // Tattered crimson war banner pole rising from outer bastion corner
        const poleX = side < 0 ? px0 + 2 : px1 - 2;
        B(poleX, 40, z1 - 2, poleX + 1, 68, z1 - 1, XP.woodD);
        const fA = Math.min(poleX, poleX - side * 8), fB = Math.max(poleX, poleX - side * 8);
        B(fA, 55, z1 - 1, fB, 66, z1 - 1, XP.redD);
        B(fA, 65, z1 - 1, fB, 66, z1 - 1, XP.red);
      }
      // OPEN-SKY Broken Portal Stubs: short jagged weathered timber & stone lintel teeth ONLY at outer corners (100% OPEN TO SKY in the center!)
      const zGate0 = Math.round((z0 + z1) * 0.5) - 7;
      const zGate1 = Math.round((z0 + z1) * 0.5) + 7;
      B(cx - gapHalf, 28, zGate0, cx - gapHalf + 7, 32, zGate1, XP.redD);
      B(cx - gapHalf, 33, zGate0 + 1, cx - gapHalf + 5, 35, zGate1 - 1, XP.tileD);
      B(cx + gapHalf - 6, 26, zGate0, cx + gapHalf, 30, zGate1, XP.redD);
      B(cx + gapHalf - 4, 31, zGate0 + 1, cx + gapHalf, 33, zGate1 - 1, XP.tileD);
      // Cracked multi-tone weathered ashlar rubble sill across the open-air water-gate (top = 0.56m -> Liu Bai cleanly vaults +1.19m over it!)
      B(cx - gapHalf, -10, z0 + 2, cx + gapHalf, -1, z1 - 2, XP.stoneDD);
      B(cx - gapHalf, 0, zGate0 - 4, cx + gapHalf, 2, zGate1 + 4, XP.stoneD);
      paveSlabs(w, cx - gapHalf + 1, cx + gapHalf - 1, zGate0 - 3, zGate1 + 3, 3, 6, 6, XP.slab, XP.slabW, XP.joint);
      B(cx - gapHalf + 2, 4, zGate0, cx - gapHalf + 9, 4, zGate1, XP.stone);
      B(cx + gapHalf - 9, 4, zGate0, cx + gapHalf - 2, 4, zGate1, XP.stone);
      // Short shattered Han stone bridge abutment jutting North out into the river (z0 - 16 .. z0) — visible in Phase-2 top-down vista!
      B(cx - gapHalf - 4, -12, z0 - 16, cx + gapHalf + 4, -2, z0, XP.stoneDD);
      paveSlabs(w, cx - gapHalf - 2, cx + gapHalf + 2, z0 - 14, z0, -1, 6, 7, XP.slabW, XP.slab, XP.joint);
      B(cx - gapHalf - 4, 0, z0 - 14, cx - gapHalf - 3, 5, z0, XP.stone);
      B(cx + gapHalf + 3, 0, z0 - 14, cx + gapHalf + 4, 5, z0, XP.stone);
    } else if (r.z1 > 10.0) {
      // Camera-safe South Foreground River Quays (strictly y <= 1.05m so Phase-2 battle camera is 100% clear, paved with ashlar slabs + props!)
      B(x0, -10, z0, x1, -1, z1, XP.stoneDD);
      B(x0, 0, z0, x1, 3, z1, XP.stoneD);
      paveSlabs(w, x0 + 1, x1 - 1, z0 + 1, z1 - 1, 4, 7, 7, XP.slabW, XP.slab, XP.joint);
      B(x0, 4, z0, x1, 5, z0 + 2, XP.kerb);
      B(x0, 4, z1 - 2, x1, 5, z1, XP.kerb);
      B(x0, 4, z0, x0 + 2, 5, z1, XP.kerb);
      B(x1 - 2, 4, z0, x1, 5, z1, XP.kerb);
      // Intermittent frost patches (NOT uniform white stripes!), crates, bollards & warm low braziers
      if (rw >= 5.0) {
        const mx = Math.round((x0 + x1) * 0.5);
        B(mx - 6, 5, z0 + 4, mx + 5, 7, z0 + 7, XP.sackD);
        B(mx - 5, 8, z0 + 4, mx + 4, 8, z0 + 7, XP.sack);
        B(x0 + 4, 5, z0 + 4, x0 + 6, 8, z0 + 6, XP.stoneD);
        B(x1 - 9, 5, z0 + 5, x1 - 5, 8, z0 + 9, XP.plankD);
        B(x1 - 8, 9, z0 + 6, x1 - 6, 9, z0 + 8, cap);
        addBrazier(B, mx + 12 < x1 - 4 ? mx + 12 : x1 - 6, 5, z0 + 4, true);
      }
    } else {
      // East / NE shattered sluice dike & broken river parapet (segmented weathered merlons + intermittent snow + warm braziers — NO plain flat white bar!)
      const h = rd > 4.0 ? 15 : 12;
      B(x0, -10, z0, x1, -1, z1, XP.stoneDD);
      B(x0, 0, z0, x1, 4, z1, XP.stoneD);
      B(x0, 5, z0, x1, h, z1, XP.brickW);
      for (let y = 7; y <= h; y += 3) {
        B(x0, y, z0, x0, y, z1, XP.brickD);
      }
      B(x0, h + 1, z0, x1, h + 1, z1, XP.stone);
      // Segmented broken parapet merlons & patchy snow drifts along East river wall
      for (let z = z0 + 2, idx = 0; z + 6 <= z1 - 2; z += 11, idx++) {
        const mh = idx % 3 === 1 ? 2 : 4;
        B(x0, h + 2, z, x0 + 3, h + 2 + mh, z + 6, XP.brick);
        if (idx % 2 === 0) B(x0, h + 3 + mh, z + 1, x0 + 2, h + 3 + mh, z + 5, cap);
      }
      if (rd >= 5.0) {
        addBrazier(B, Math.round((x0 + x1) * 0.5), h + 2, Math.round((z0 + z1) * 0.5), true);
      }
    }
  }

  // 3) Perimeter River Island Props & Organic Surrounding Si River Crag Outcrops (strictly OUTSIDE playable box!)
  // Broken outer West river parapet segments & weathered dock pilings along x = -20.2..-21.6
  for (let z = G(-18.0), idx = 0; z <= G(9.0); z += 15, idx++) {
    const ph = idx % 2 === 0 ? 6 : 4;
    B(G(-21.2), -10, z, G(-19.8), ph, z + 9, XP.stoneD);
    if (idx % 2 === 0) B(G(-21.2), ph + 1, z + 1, G(-19.8), ph + 1, z + 7, cap);
  }
  // Leaning winter dead willows on jagged rocky shoals NW (-22.5, -14.0) & NE (+23.5, -11.5)
  B(G(-25.0), -12, G(-17.5), G(-20.2), 2, G(-10.5), XP.stoneDD);
  B(G(-24.2), 3, G(-16.2), G(-21.0), 4, G(-12.0), XP.stoneD);
  B(G(-23.8), 5, G(-15.8), G(-21.6), 5, G(-12.6), cap);
  addDeadWillow(B, G(-22.4), 5, G(-14.2), 34, 1, 0);

  B(G(20.6), -12, G(-15.8), G(26.8), 3, G(-7.2), XP.stoneDD);
  B(G(21.4), 4, G(-14.6), G(25.6), 5, G(-8.6), XP.stoneD);
  B(G(22.0), 6, G(-14.0), G(24.8), 6, G(-9.4), cap);
  addDeadWillow(B, G(23.2), 6, G(-11.4), 30, -1, 0);

  // Flanking outer river reef boulders, wooden mooring pilings & wrecked war-barges framing Phase-2 top-down vista!
  addSunkSkiff(B, G(-24.2), G(3.2), -4, true);
  addSunkSkiff(B, G( 23.8), G(5.8), -4, true);
  addSunkSkiff(B, G(-15.2), G(21.2), -4, false);
  addSunkSkiff(B, G( 16.2), G(20.8), -4, false);
  const pilingCoords: ReadonlyArray<readonly [number, number]> = [
    [-22.5, -4.5], [-23.4, -3.2], [-22.8, 12.0], [22.4, -2.5], [23.2, 11.4], [-9.2, 19.6], [8.8, 19.4],
  ];
  for (const [px, pz] of pilingCoords) {
    B(G(px) - 1, -12, G(pz) - 1, G(px) + 1, 3, G(pz) + 1, XP.woodD);
    B(G(px) - 1, 4, G(pz) - 1, G(px) + 1, 4, G(pz) + 1, cap);
  }

  // Organic scattered basalt river crags & headlands far East & West (replaces rigid flat rectangular side strips!)
  const outerCrags: ReadonlyArray<{ x: number; z: number; rx: number; rz: number; h: number }> = [
    { x: -33.0, z: -17.0, rx: 5.5, rz: 6.2, h: 3.4 },
    { x: -35.5, z:  -4.5, rx: 6.2, rz: 5.8, h: 4.8 },
    { x: -32.2, z:   9.2, rx: 4.8, rz: 6.5, h: 3.0 },
    { x: -34.8, z:  20.5, rx: 5.4, rz: 5.0, h: 2.6 },
    { x:  33.2, z: -16.2, rx: 5.8, rz: 6.0, h: 3.6 },
    { x:  35.4, z:  -2.8, rx: 6.0, rz: 5.6, h: 4.6 },
    { x:  32.5, z:  10.4, rx: 5.0, rz: 6.2, h: 3.2 },
    { x:  34.6, z:  21.0, rx: 5.2, rz: 4.8, h: 2.4 },
  ];
  for (let i = 0; i < outerCrags.length; i++) {
    const cg = outerCrags[i];
    const cx = G(cg.x), cz = G(cg.z), rx = G(cg.rx), rz = G(cg.rz), ch = G(cg.h);
    B(cx - rx, -14, cz - rz, cx + rx, Math.floor(ch * 0.45), cz + rz, XP.stoneDD);
    B(cx - rx, -6, cz - rz, cx + rx, -6, cz + rz, XP.shore);
    const sx = (i % 2 === 0 ? 4 : -4), sz = (i % 3 === 0 ? 5 : -4);
    B(cx - Math.floor(rx * 0.7) + sx, Math.floor(ch * 0.45) + 1, cz - Math.floor(rz * 0.7) + sz,
      cx + Math.floor(rx * 0.7) + sx, Math.floor(ch * 0.80), cz + Math.floor(rz * 0.7) + sz, XP.stoneD);
    B(cx - Math.floor(rx * 0.42) + sx, Math.floor(ch * 0.80) + 1, cz - Math.floor(rz * 0.42) + sz,
      cx + Math.floor(rx * 0.42) + sx, ch, cz + Math.floor(rz * 0.42) + sz, XP.stone);
    B(cx - Math.floor(rx * 0.34) + sx, ch + 1, cz - Math.floor(rz * 0.34) + sz,
      cx + Math.floor(rx * 0.34) + sx, ch + 1, cz + Math.floor(rz * 0.34) + sz, cap);
    // Scattered dark ice-floe shards drifting beside the crags
    const inDir = cg.x < 0 ? 1 : -1;
    B(cx + inDir * (rx + 6), -4, cz - 4, cx + inDir * (rx + 12), -3, cz + 3, XP.ice);
    B(cx + inDir * (rx + 7), -2, cz - 3, cx + inDir * (rx + 11), -2, cz + 2, XP.iceL);
  }

  return finishVoxGroup(w, 'baimenZone4P2Arena', 1.48, false);
}

// ================================================================== Distant Flooded Xiapi + White Gate Tower Horizon Silhouette
// Placed ~78m North of Zone 4 (zLocal = -82, i.e., z = +64 during chase & z = -82 in Phase 2) ONLY visible looking North
// from Zone 4 / Phase 2 once baseArena is hidden, giving an unmistakable distant horizon silhouette of the flooded city left behind!

function buildNorthDistantCity(): THREE.Group {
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

  return finishVoxGroup(w, 'baimenNorthDistantCity', 1.35, false);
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
export function buildContinuousBaimenChaseWorld(sp: ShapePlan): ContinuousBaimenWorld {
  const root = new THREE.Group();
  root.name = 'baimenContinuousChaseWorld';
  root.visible = false;

  const riverBasin = buildRiverBasin();
  const zone2Street = buildZone2Street();
  const zone3Viaduct = buildZone3Viaduct();

  const zone4P2Arena = buildZone4P2Arena(sp);
  zone4P2Arena.position.set(0, 0, P2_OFFSET_Z);

  const northDistantCity = buildNorthDistantCity();
  northDistantCity.position.set(0, 0, P2_OFFSET_Z);
  northDistantCity.visible = false;

  // Warm brazier glow centered on the new Zone 4 Ruined Bridgehead Piers (follows P2_OFFSET_Z automatically inside root!)
  const p2BrazierLight = new THREE.PointLight(0xffa84c, 0.0, 22, 1.4);
  p2BrazierLight.position.set(-1.0, 4.4, P2_OFFSET_Z - 12.2);

  root.add(riverBasin, zone2Street, zone3Viaduct, zone4P2Arena, northDistantCity, p2BrazierLight);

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
}
