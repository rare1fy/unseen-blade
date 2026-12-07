// Ruined Temple T2 Continuous 1-World Skyward Ascent Stages + Brand-New Clifftop Sky-Altar Phase-2 Arena ("云海断崖雷坛")
// Unified 0.14m voxel craft (HC palette from hj_temple_kit.ts, zero cheap flat boxes, zero seams!):
//   - Zone 1 (z = -6 -> -36, y = 0 -> +8.5m): Shattered Burning Temple Roof Ridge with FLAT level slide deck @ z=-17.5..-23.5 + Branch Fork Sanctuary!
//   - Zone 2 (z = -38 -> -82, y = +8.5 -> +19.2m): TRUE PHYSICAL SPLIT SKYWARD BRANCHES (15m lateral separation!):
//       Left  (-X = -7.5m): Framed Timber Bell-Gantry & Swinging Giant Bronze Temple Bell + 3 Floating Golden Sky Thunder-Chimes (L×3 Dart Targets)!
//       Right (+X = +7.5m): Blazing Charred Pagoda Ridge Spine + 3 Ritual Thunder Pillars (J×3 Deflect Targets)!
//   - Zone 3 (z = -82 -> -106, y = +19.2 -> +26.0m): Floating Granite Stepping Boulders punching straight UP through the Volumetric Thundercloud Ceiling!
//   - Zone 4 (centered at Y = +26.0, Z = -118.0 -> locked to (0, 0, 0) permanently on Phase 2):
//       BRAND-NEW Structural Phase-2 Battlefield: "云海断崖雷坛" (T-shaped open-sky clifftop altar with Han flagstone joint grid,
//       flush-inlaid octagonal Bagua Thunder-Seal medallion, carved cliff-edge piers, sheer cloud-abyss drop-offs on E/W/N,
//       embedded Cracked Giant Bronze Bell, Charred Split Pagoda Wall, and 2 Ritual Thunder Pillars!).
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import type { Rect } from '../asm/types';

export const P2_TEMPLE_OFFSET_Y = 26.0;
export const P2_TEMPLE_OFFSET_Z = -118.0;

/** Shared exact mathematical floor height for Zone 1 (flat level roof terrace at z=-17.5..-23.5 so the beam slide has ZERO stair clipping!). */
export function templeZone1FloorY(z: number): number {
  if (z >= -6.0) return 0.0;
  if (z >= -17.5) return ((z - (-6.0)) / (-17.5 - (-6.0))) * 4.25;
  if (z >= -23.5) return 4.25; // Flat level charred-tile roof deck for clean zero-clip beam slide!
  if (z >= -35.5) return 4.25 + ((z - (-23.5)) / (-35.5 - (-23.5))) * 4.25;
  return 8.5;
}

/** Shared exact mathematical floor height for Zone 2 (identical on Left & Right branches so boots ALWAYS stand cleanly on stone!). */
export function templeZone2FloorY(z: number): number {
  const u = Math.max(0, Math.min(1, (-36.5 - z) / 47.0));
  return 8.5 + u * 10.7;
}

/** Shared exact mathematical floor height for Zone 3 (cloud stepping stones -> Clifftop Altar). */
export function templeZone3FloorY(z: number): number {
  const u = Math.max(0, Math.min(1, (-83.5 - z) / (Math.abs(P2_TEMPLE_OFFSET_Z + 0.6) - 83.5)));
  return 19.2 + u * (P2_TEMPLE_OFFSET_Y - 19.2);
}

/** Target world positions for Left Branch L×3 Willow-Leaf Dart Shimmering Sky Thunder-Chimes */
export const LEFT_CHIME_POS: ReadonlyArray<readonly [number, number, number]> = [
  [-9.8, 15.6, -57.5],
  [-5.2, 17.2, -64.5],
  [-9.6, 18.8, -71.5],
];

/** Target world positions for Right Branch J×3 Lightning-Deflect Ritual Thunder Pillars */
export const RIGHT_PILLAR_POS: ReadonlyArray<readonly [number, number, number]> = [
  [ 9.6, 14.4, -56.5],
  [ 5.4, 16.0, -63.5],
  [ 9.6, 17.6, -70.5],
];

export interface TempleP2SolidSpec {
  x: number;
  z: number;
  hx: number;
  hz: number;
  maxY: number;
}

/**
 * Brand-new Phase-2 Arena Layout ("云海断崖雷坛") in local coordinates (origin = (0, 0, 0) once locked!).
 * Structurally distinct from the Phase-1 walled square temple courtyard:
 *   - Wide open North Clifftop Sanctuary Wing + Central Octagonal Thunder-Altar + narrow South Sky-Bridge Tail
 *   - Sheer cloud-sea drop-offs ('ditch' pit) flanking East, West, and North rims (ZERO enclosing walls!)
 */
export const P2_TEMPLE_CLIFF_LAYOUT: {
  dryRects: Rect[];
  solids: TempleP2SolidSpec[];
  heroStand: readonly [number, number];
  bossStand: readonly [number, number];
} = {
  dryRects: [
    // Main broad Crescent/T-shaped Clifftop Altar Platform (x: -10.5..+10.5, z: -10.5..+4.2)
    { x0: -10.5, z0: -10.5, x1: 10.5, z1: 4.2 },
    // North Overhanging Cliff Promontory looking out across the Moonlit Cloud Sea
    { x0: -6.8, z0: -13.2, x1: 6.8, z1: -10.0 },
    // West & East Stepped Cliff Wing Ledges
    { x0: -12.6, z0: -7.5, x1: -10.0, z1: 1.5 },
    { x0:  10.0, z0: -7.5, x1:  12.6, z1: 1.5 },
    // Narrow South Sky-Bridge Tail connecting down from the Cloud Stepping Stones
    { x0: -4.2, z0: 3.8, x1: 4.2, z1: 14.2 },
  ],
  solids: [
    // Embedded Cracked Giant Bronze Temple Bell resting on West Altar rim
    { x: -6.4, z: -3.6, hx: 1.5, hz: 1.5, maxY: 2.3 },
    // Charred Split Pagoda Wall remnant on NE Cliff Rim
    { x: 7.2, z: -8.8, hx: 2.1, hz: 0.9, maxY: 3.4 },
    // Two Ritual Thunder Pillars flanking the South Altar entry
    { x: -8.6, z: 1.8, hx: 1.0, hz: 1.0, maxY: 3.8 },
    { x:  8.6, z: 1.8, hx: 1.0, hz: 1.0, maxY: 3.8 },
  ],
  heroStand: [-2.6, 0.6],
  bossStand: [ 2.6, -1.0], // 5.44m standoff facing NE across the open Moonlit Cloud Sea!
};

const BELL_C = {
  dark: 0x263125,
  body: 0x3e4e39,
  lit:  0x5c6e52,
  patina: 0x275849,
  gilt: 0xb89648,
};

export interface ContinuousTempleWorld {
  root: THREE.Group;
  zone1Ascent: THREE.Group;
  zone2Branches: THREE.Group;
  zone3CloudSteps: THREE.Group;
  zone4CliffAltar: THREE.Group;
  leftChimes: THREE.Group[];
  rightPillars: THREE.Group[];
  swingingBell: THREE.Group;
  altarLight: THREE.PointLight;
  dispose: () => void;
}

function finishStageVox(w: VoxWorld, glow = 1.45, castShadow = false): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow })) {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

/** Add a refined slender Han wood-and-stone shrine lantern post cleanly OUTSIDE the walkway (zero giant yellow blocks!). */
function pushShrineLamp(
  boxM: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow?: number) => void,
  x: number,
  yBase: number,
  z: number,
  lanternCol = 0xffc864,
) {
  // Stone plinth + slim charred wood post + eaves cap + compact warm lantern core
  boxM(x - 0.28, yBase - 0.2, z - 0.28, x + 0.28, yBase + 0.22, z + 0.28, HC.stoneD);
  boxM(x - 0.12, yBase + 0.22, z - 0.12, x + 0.12, yBase + 1.55, z + 0.12, HC.wood);
  boxM(x - 0.24, yBase + 1.55, z - 0.24, x + 0.24, yBase + 1.92, z + 0.24, lanternCol, 1);
  boxM(x - 0.36, yBase + 1.92, z - 0.36, x + 0.36, yBase + 2.12, z + 0.36, HC.tileD);
}

/** Build Zone 1: Shattered Burning Temple Roof Ridge with FLAT level slide terrace @ z=-17.5..-23.5 + Branch Fork Sanctuary! */
function buildZone1Ascent(): THREE.Group {
  const C = 0.14;
  const w = new VoxWorld(C, true);
  const toC = (m: number) => Math.round(m / C);
  const boxM = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(
      Math.min(toC(x0), toC(x1)), Math.min(toC(y0), toC(y1)), Math.min(toC(z0), toC(z1)),
      Math.max(toC(x0), toC(x1)), Math.max(toC(y0), toC(y1)), Math.max(toC(z0), toC(z1)),
      col, glow,
    );
  };

  // Segment 1A (z = -6.0 -> -17.5, y = 0 -> 4.25m): Fine low-riser ascending Han tile roof steps (top at south-edge u0 -> boots NEVER sink!)
  const s1 = 10;
  for (let i = 0; i < s1; i++) {
    const z0 = -6.0 - (i / s1) * 11.5;
    const z1 = -6.0 - ((i + 1) / s1) * 11.5 - 0.14;
    const ty = templeZone1FloorY(z0) - 0.04;
    const hw = 3.6;
    boxM(-hw, ty - 1.2, z1, hw, ty - 0.14, z0, (i & 1) ? HC.tileD : HC.tile);
    boxM(-hw + 0.28, ty - 0.14, z1, hw - 0.28, ty, z0, (i % 3 === 0) ? HC.stone : HC.slab);
    boxM(-hw - 0.35, ty - 0.5, z1, -hw, ty + 0.22, z0, HC.redD);
    boxM( hw,        ty - 0.5, z1,  hw + 0.35, ty + 0.22, z0, HC.redD);
    if (i % 3 === 1) {
      pushShrineLamp(boxM, -hw - 0.55, ty, (z0 + z1) * 0.5, 0xffb848);
      pushShrineLamp(boxM,  hw + 0.55, ty, (z0 + z1) * 0.5, 0xffb848);
    }
  }

  // Segment 1B (z = -17.5 -> -23.5, y = 4.25m): LEVEL FLAT Charred-Tile Temple Roof Terrace for ZERO-CLIP Beam Slide!
  {
    const ty = 4.20;
    boxM(-4.3, ty - 1.4, -23.6, 4.3, ty - 0.14, -17.4, HC.stoneDD);
    boxM(-4.0, ty - 0.14, -23.5, 4.0, ty, -17.5, HC.slab);
    // Subtle dark slate tile runner stripes flush on the slide deck
    for (let z = -18.0; z >= -23.0; z -= 1.2) {
      boxM(-3.6, ty - 0.14, z - 0.14, 3.6, ty, z, HC.stoneD);
    }
    boxM(-4.4, ty - 0.4, -23.6, -4.0, ty + 0.25, -17.4, HC.redD);
    boxM( 4.0, ty - 0.4, -23.6,  4.4, ty + 0.25, -17.4, HC.redD);
  }

  // Segment 1C (z = -23.5 -> -35.5, y = 4.25 -> 8.5m): Ascending stone steps up to the Branch Fork Sanctuary!
  const s2 = 10;
  for (let i = 0; i < s2; i++) {
    const z0 = -23.5 - (i / s2) * 12.0;
    const z1 = -23.5 - ((i + 1) / s2) * 12.0 - 0.14;
    const ty = templeZone1FloorY(z0) - 0.04;
    const hw = 4.2;
    boxM(-hw, ty - 1.2, z1, hw, ty - 0.14, z0, (i & 1) ? HC.tileD : HC.tile);
    boxM(-hw + 0.28, ty - 0.14, z1, hw - 0.28, ty, z0, (i % 3 === 0) ? HC.stone : HC.slab);
    boxM(-hw - 0.35, ty - 0.5, z1, -hw, ty + 0.22, z0, HC.redD);
    boxM( hw,        ty - 0.5, z1,  hw + 0.35, ty + 0.22, z0, HC.redD);
    if (i % 3 === 2) {
      pushShrineLamp(boxM, -hw - 0.55, ty, (z0 + z1) * 0.5, 0xffb848);
      pushShrineLamp(boxM,  hw + 0.55, ty, (z0 + z1) * 0.5, 0xffb848);
    }
  }

  // Branch Fork Sanctuary Platform at z = -35.0..-42.0, y = 8.46m with twin Han beacon shrines!
  boxM(-6.8, 7.0, -42.0, 6.8, 8.32, -34.8, HC.stoneDD);
  boxM(-6.5, 8.32, -41.8, 6.5, 8.46, -35.0, HC.slab);
  // Subtle dark-slate center chevron pointing to Left & Right forks
  boxM(-5.8, 8.32, -40.8, -1.6, 8.46, -39.6, HC.stoneD);
  boxM( 1.6, 8.32, -40.8,  5.8, 8.46, -39.6, HC.stoneD);
  // Left fork golden bell beacon tower (outer left edge x = -5.8)
  boxM(-6.4, 8.46, -41.4, -5.2, 11.4, -40.2, BELL_C.dark);
  boxM(-6.6, 11.4, -41.6, -5.0, 11.8, -40.0, HC.tileD);
  boxM(-6.1, 10.6, -41.1, -5.5, 11.4, -40.5, 0xffe068, 1);
  // Right fork violet-fire talisman beacon tower (outer right edge x = +5.8)
  boxM( 5.2, 8.46, -41.4,  6.4, 11.4, -40.2, HC.redD);
  boxM( 5.0, 11.4, -41.6,  6.6, 11.8, -40.0, HC.char);
  boxM( 5.5, 10.6, -41.1,  6.1, 11.4, -40.5, 0xd8a8ff, 1);

  const g = finishStageVox(w, 1.50, false);
  g.name = 'templeZone1Ascent';
  return g;
}

/** Build the airborne Swinging Giant Bronze Temple Bell on the Left Branch (-7.5, +11.65, -50.5) with arched timber gantry! */
function buildSwingingBronzeBell(): THREE.Group {
  const w = new VoxWorld(0.11, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  // Grand flared bronze temple bell (top flat landing crown cleanly at y = 0!)
  bx(-15, -20, -15, 15, -15, 15, BELL_C.dark);
  bx(-16, -18, -16, 16, -16, 16, BELL_C.gilt, 1); // gleaming golden bell mouth band
  bx(-13, -15, -13, 13, -8, 13, BELL_C.body);
  bx(-11, -8, -11, 11, -2, 11, BELL_C.lit);
  bx(-9, -2, -9, 9, 0, 9, BELL_C.patina);
  // Wide flanking crimson-timber bell gantry arch well clear of center landing sightline (x = ±21..24, top bar at y = +30!)
  bx(-24, -10, -3, -20, 30, 3, HC.redD);
  bx( 20, -10, -3,  24, 30, 3, HC.redD);
  bx(-26, 28, -4, 26, 33, 4, HC.char);
  bx(-28, 33, -5, 28, 36, 5, HC.tileD);
  // Slender gilded suspension chains from gantry down to bell shoulders
  bx(-12, 0, -1, -10, 28, 1, BELL_C.gilt, 1);
  bx( 10, 0, -1,  12, 28, 1, BELL_C.gilt, 1);
  const g = finishStageVox(w, 1.45, false);
  g.position.set(-7.5, 11.65, -50.5);
  g.name = 'templeSwingingBell';
  return g;
}

/** Build one Floating Golden Sky Thunder-Chime for the Left Branch (L×3 Dart Targets)! */
function buildSkyThunderChime(pos: readonly [number, number, number], idx: number): THREE.Group {
  const w = new VoxWorld(0.10, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  bx(-5, -8, -5, 5, 4, 5, BELL_C.body);
  bx(-6, -10, -6, 6, -7, 6, BELL_C.gilt, 1);
  bx(-4, -5, -4, 4, 2, 4, HC.yelL, 1);
  bx(-2, 4, -2, 2, 14, 2, HC.iron);
  bx(-8, 12, -2, 8, 15, 2, HC.redD);
  const g = finishStageVox(w, 1.75, false);
  g.position.set(pos[0], pos[1], pos[2]);
  g.name = `templeLeftChime_${idx}`;
  return g;
}

/** Build one Ritual Thunder Pillar for the Right Branch (J×3 Deflect Targets)! */
function buildRitualThunderPillar(pos: readonly [number, number, number], idx: number): THREE.Group {
  const w = new VoxWorld(0.11, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  bx(-6, -10, -6, 6, 10, 6, HC.stoneD);
  bx(-5, -8, -5, 5, 14, 5, HC.char);
  bx(-3, -2, -6, 3, 11, 6, 0xc8b4ff, 1);
  bx(-6, -2, -3, 6, 11, 3, 0xe8e0ff, 1);
  bx(-2, 14, -2, 2, 19, 2, HC.yelL, 1);
  const g = finishStageVox(w, 1.80, false);
  g.position.set(pos[0], pos[1], pos[2]);
  g.name = `templeRightPillar_${idx}`;
  return g;
}

/** Build Zone 2: Physical Split Skyward Branches (Left Bell-Stepping Rocks @ x=-7.5 vs Right Burning Pagoda Spine @ x=+7.5)! */
function buildZone2Branches(): THREE.Group {
  const C = 0.14;
  const w = new VoxWorld(C, true);
  const toC = (m: number) => Math.round(m / C);
  const boxM = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(
      Math.min(toC(x0), toC(x1)), Math.min(toC(y0), toC(y1)), Math.min(toC(z0), toC(z1)),
      Math.max(toC(x0), toC(x1)), Math.max(toC(y0), toC(y1)), Math.max(toC(z0), toC(z1)),
      col, glow,
    );
  };

  // LEFT BRANCH (-X = -7.5m): Continuous fine granite stepping stones strictly aligned <= templeZone2FloorY(zSouth) - 0.04m (ZERO leg sinking!)
  const leftSegs = 16;
  for (let i = 0; i < leftSegs; i++) {
    const z0 = -41.5 - (i / leftSegs) * 41.0;
    const z1 = -41.5 - ((i + 1) / leftSegs) * 41.0 - 0.14;
    const zMid = (z0 + z1) * 0.5;
    // Leave dramatic open sky gap around z = -49.0..-52.2 occupied by the Swinging Giant Bronze Bell!
    if (zMid <= -48.8 && zMid >= -52.4) continue;
    const lx = i === 0 ? -3.4 : (i === 1 ? -6.2 : (i === leftSegs - 1 ? -3.2 : -7.5));
    const hw = 2.6;
    const ty = templeZone2FloorY(z0) - 0.05;
    boxM(lx - hw, ty - 1.35, z1, lx + hw, ty - 0.14, z0, HC.stoneDD);
    boxM(lx - hw + 0.22, ty - 0.14, z1, lx + hw - 0.22, ty, z0, (i & 1) ? HC.stone : HC.slab);
    // Subtle dark-bronze outer rim trim + slender shrine lamp post cleanly outside (-3.1m from center!)
    boxM(lx - hw - 0.2, ty - 0.3, z1, lx - hw, ty + 0.14, z0, BELL_C.dark);
    if (i % 4 === 2) {
      pushShrineLamp(boxM, lx - hw - 0.55, ty, zMid, 0xffe068);
    }
  }

  // RIGHT BRANCH (+X = +7.5m): Blazing charred pagoda roof ridge strictly aligned <= templeZone2FloorY(zSouth) - 0.04m!
  const rightSegs = 16;
  for (let i = 0; i < rightSegs; i++) {
    const z0 = -41.5 - (i / rightSegs) * 41.0;
    const z1 = -41.5 - ((i + 1) / rightSegs) * 41.0 - 0.14;
    const zMid = (z0 + z1) * 0.5;
    const rx = i === 0 ? 3.4 : (i === 1 ? 6.2 : (i === rightSegs - 1 ? 3.2 : 7.5));
    const hw = 2.6;
    const ty = templeZone2FloorY(z0) - 0.05;
    boxM(rx - hw, ty - 1.25, z1, rx + hw, ty - 0.14, z0, (i & 1) ? HC.char : HC.tileD);
    boxM(rx - hw + 0.22, ty - 0.14, z1, rx + hw - 0.22, ty, z0, HC.redD);
    // Low charred timber eaves railing on outer edge + slim violet-amber shrine lamp posts cleanly outside (+3.1m)!
    boxM(rx + hw, ty - 0.3, z1, rx + hw + 0.25, ty + 0.20, z0, HC.char);
    if (i % 4 === 1) {
      pushShrineLamp(boxM, rx + hw + 0.55, ty, zMid, 0xff9a38);
    }
  }

  const g = finishStageVox(w, 1.45, false);
  g.name = 'templeZone2Branches';
  return g;
}

/** Build Zone 3: Dark Volumetric Thundercloud Ceiling Punch-Through Floating Granite Steps (z = -82..-106, y = +19.2..+26m)! */
function buildZone3CloudSteps(): THREE.Group {
  const C = 0.14;
  const w = new VoxWorld(C, true);
  const toC = (m: number) => Math.round(m / C);
  const boxM = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(
      Math.min(toC(x0), toC(x1)), Math.min(toC(y0), toC(y1)), Math.min(toC(z0), toC(z1)),
      Math.max(toC(x0), toC(x1)), Math.max(toC(y0), toC(y1)), Math.max(toC(z0), toC(z1)),
      col, glow,
    );
  };

  // Converged central skyward granite stepping boulders aligned cleanly below templeZone3FloorY(zSouth)!
  const steps: ReadonlyArray<readonly [number, number, number]> = [
    [ 0.0, -84.0, 3.6],
    [-1.0, -89.2, 3.2],
    [ 1.1, -94.6, 3.2],
    [ 0.0, -100.0, 3.4],
    [ 0.0, -105.0, 4.0],
  ];
  for (const [sx, sz, hw] of steps) {
    const ty = templeZone3FloorY(sz + 2.0) - 0.06;
    boxM(sx - hw, ty - 2.2, sz - 2.2, sx + hw, ty - 0.14, sz + 2.2, HC.stoneDD);
    boxM(sx - hw + 0.25, ty - 0.14, sz - 2.0, sx + hw - 0.25, ty, sz + 2.0, HC.stoneL);
    // Electric-blue storm fracture glow underneath each levitating boulder
    boxM(sx - hw * 0.55, ty - 2.4, sz - 1.3, sx + hw * 0.55, ty - 2.0, sz + 1.3, 0xb2d8ff, 1);
  }

  const g = finishStageVox(w, 1.50, false);
  g.name = 'templeZone3CloudSteps';
  return g;
}

/** Build Zone 4: BRAND-NEW Permanent Phase-2 Battlefield ("云海断崖雷坛") centered at (0, +26.0, -118.0)! */
function buildZone4ClifftopAltar(): THREE.Group {
  const C = 0.14;
  const w = new VoxWorld(C, true);
  const toC = (m: number) => Math.round(m / C);
  const Y = P2_TEMPLE_OFFSET_Y;
  const Z = P2_TEMPLE_OFFSET_Z;
  const boxM = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(
      Math.min(toC(x0), toC(x1)), Math.min(toC(y0), toC(y1)), Math.min(toC(z0), toC(z1)),
      Math.max(toC(x0), toC(x1)), Math.max(toC(y0), toC(y1)), Math.max(toC(z0), toC(z1)),
      col, glow,
    );
  };
  // Exact top-layer floor cell (top surface strictly at Y = 26.00m -> zero feet sinking on BOTH Hero & Shi Lei!)
  const yTopCell = toC(Y) - 1;
  const paintFloor = (x0: number, z0: number, x1: number, z1: number, col: number, glow = 0) => {
    w.box(
      Math.min(toC(x0), toC(x1)), yTopCell, Math.min(toC(z0), toC(z1)),
      Math.max(toC(x0), toC(x1)), yTopCell, Math.max(toC(z0), toC(z1)),
      col, glow,
    );
  };

  // 1) All Walkable Clifftop Sky-Altar Stone Decks matching P2_TEMPLE_CLIFF_LAYOUT.dryRects 1:1!
  for (const r of P2_TEMPLE_CLIFF_LAYOUT.dryRects) {
    // Deep sheer cliff rock skirt plunging down into the billowing cloud sea below!
    boxM(r.x0 + 0.4, Y - 14.0, Z + r.z0 + 0.4, r.x1 - 0.4, Y - 2.2, Z + r.z1 - 0.4, HC.stoneDD);
    boxM(r.x0, Y - 2.2, Z + r.z0, r.x1, Y - 0.28, Z + r.z1, HC.stoneD);
    paintFloor(r.x0, Z + r.z0, r.x1, Z + r.z1, HC.slab);
    // Hand-laid weathered Han flagstone grid lines across the entire terrace (eliminates plain flat grey!)
    for (let gx = Math.ceil(r.x0 / 2.2) * 2.2; gx <= r.x1 - 0.4; gx += 2.2) {
      paintFloor(gx - 0.08, Z + r.z0 + 0.2, gx + 0.08, Z + r.z1 - 0.2, HC.stone);
    }
    for (let gz = Math.ceil(r.z0 / 2.2) * 2.2; gz <= r.z1 - 0.4; gz += 2.2) {
      paintFloor(r.x0 + 0.2, Z + gz - 0.08, r.x1 - 0.2, Z + gz + 0.08, HC.stone);
    }
    // Crisp stone coping rim along sheer cloud cliff edge (flush at Y, NEVER blocking sightlines!)
    paintFloor(r.x0, Z + r.z0, r.x1, Z + r.z0 + 0.28, HC.stoneL);
    paintFloor(r.x0, Z + r.z1 - 0.28, r.x1, Z + r.z1, HC.stoneL);
    paintFloor(r.x0, Z + r.z0, r.x0 + 0.28, Z + r.z1, HC.stoneL);
    paintFloor(r.x1 - 0.28, Z + r.z0, r.x1, Z + r.z1, HC.stoneL);
  }

  // 2) Flush-Inlaid Octagonal Han Bagua Thunder-Seal Medallion (STRICTLY at yTopCell -> ZERO raised lip, ZERO flat yellow block!)
  paintFloor(-5.4, Z - 5.4, 5.4, Z + 5.4, HC.stoneD);
  paintFloor(-4.6, Z - 4.6, 4.6, Z + 4.6, HC.stone);
  // Thin antique bronze-gold ritual border inlay
  for (const s of [-5.0, 5.0]) {
    paintFloor(-5.0, Z + s - 0.16, 5.0, Z + s + 0.16, HC.yelD);
    paintFloor(s - 0.16, Z - 5.0, s + 0.16, Z + 5.0, HC.yelD);
  }
  // Inner carved octagonal slate medallion with delicate criss-cross lightning seal & small central rune core
  paintFloor(-3.0, Z - 3.0, 3.0, Z + 3.0, HC.stoneD);
  paintFloor(-2.4, Z - 2.4, 2.4, Z + 2.4, HC.slab);
  paintFloor(-0.18, Z - 2.8, 0.18, Z + 2.8, HC.stoneDD);
  paintFloor(-2.8, Z - 0.18, 2.8, Z + 0.18, HC.stoneDD);
  paintFloor(-0.72, Z - 0.72, 0.72, Z + 0.72, HC.stoneD);
  paintFloor(-0.36, Z - 0.36, 0.36, Z + 0.36, HC.yelD);

  // Subtle low carved corner stone bollards on the North cliff promontory framing the moonlit horizon
  for (const [px, pz] of [[-6.5, Z - 12.8], [6.5, Z - 12.8], [-10.2, Z - 10.2], [10.2, Z - 10.2]] as const) {
    boxM(px - 0.42, Y, pz - 0.42, px + 0.42, Y + 0.95, pz + 0.42, HC.stoneD);
    boxM(px - 0.50, Y + 0.95, pz - 0.50, px + 0.50, Y + 1.15, pz + 0.50, HC.stoneL);
  }

  // 3) Embedded Cracked Giant Bronze Bell (West Altar, x = -6.4, z = -3.6, matching solids[0]!)
  {
    const bx = -6.4, bz = Z - 3.6;
    boxM(bx - 1.45, Y, bz - 1.45, bx + 1.45, Y + 0.70, bz + 1.45, BELL_C.dark);
    boxM(bx - 1.30, Y + 0.70, bz - 1.30, bx + 1.30, Y + 1.75, bz + 1.30, BELL_C.body);
    boxM(bx - 1.05, Y + 1.75, bz - 1.05, bx + 1.05, Y + 2.28, bz + 1.05, BELL_C.lit);
    boxM(bx - 1.48, Y + 0.42, bz - 1.48, bx + 1.48, Y + 0.64, bz + 1.48, BELL_C.gilt);
    boxM(bx - 0.50, Y + 0.28, bz + 1.22, bx - 0.18, Y + 1.65, bz + 1.38, HC.yelL, 1);
  }

  // 4) Charred Split Pagoda Wall Remnant (NE Cliff Rim, x = +7.2, z = -8.8, matching solids[1]!)
  {
    const px = 7.2, pz = Z - 8.8;
    boxM(px - 2.1, Y, pz - 0.85, px + 2.1, Y + 0.65, pz + 0.85, HC.stoneD);
    boxM(px - 1.9, Y + 0.65, pz - 0.72, px + 1.9, Y + 2.85, pz + 0.72, HC.redD);
    boxM(px - 2.0, Y + 2.85, pz - 0.82, px + 0.6, Y + 3.55, pz + 0.82, HC.char);
    boxM(px + 0.5, Y + 2.1, pz - 0.5, px + 1.7, Y + 2.85, pz + 0.5, HC.flame, 1);
  }

  // 5) Two Ritual Thunder Pillars flanking the South Altar entry (matching solids[2..3]!)
  for (const sx of [-8.6, 8.6]) {
    const pz = Z + 1.8;
    boxM(sx - 1.0, Y, pz - 1.0, sx + 1.0, Y + 0.75, pz + 1.0, HC.stoneD);
    boxM(sx - 0.78, Y + 0.75, pz - 0.78, sx + 0.78, Y + 3.45, pz + 0.78, HC.char);
    boxM(sx - 0.90, Y + 2.65, pz - 0.90, sx + 0.90, Y + 2.95, pz + 0.90, HC.yelD);
    boxM(sx - 0.42, Y + 3.45, pz - 0.42, sx + 0.42, Y + 4.15, pz + 0.42, 0xd8e8ff, 1);
  }

  // 6) Dramatic broken floating crag needles hovering out beyond the cloud drop-off!
  for (const [rx, ry, rz, hw, h] of [
    [-22, Y - 5, Z - 20, 2.8, 12],
    [ 24, Y - 4, Z - 18, 3.2, 14],
    [-26, Y - 7, Z +  4, 2.4, 10],
    [ 26, Y - 6, Z +  6, 2.6, 11],
  ] as const) {
    boxM(rx - hw, ry - h, rz - hw, rx + hw, ry, rz + hw, HC.stoneDD);
    boxM(rx - hw * 0.7, ry, rz - hw * 0.7, rx + hw * 0.7, ry + 1.2, rz + hw * 0.7, HC.stoneD);
  }

  const g = finishStageVox(w, 1.45, false);
  g.name = 'templeZone4ClifftopAltar';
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
  const swingingBell = buildSwingingBronzeBell();
  const leftChimes = LEFT_CHIME_POS.map((p, i) => buildSkyThunderChime(p, i));
  const rightPillars = RIGHT_PILLAR_POS.map((p, i) => buildRitualThunderPillar(p, i));

  zone2Branches.add(swingingBell, ...leftChimes, ...rightPillars);

  const altarLight = new THREE.PointLight(0x9ec8ff, 0, 32, 1.35);
  altarLight.position.set(0, P2_TEMPLE_OFFSET_Y + 4.0, P2_TEMPLE_OFFSET_Z);

  root.add(zone1Ascent, zone2Branches, zone3CloudSteps, zone4CliffAltar, altarLight);

  return {
    root,
    zone1Ascent,
    zone2Branches,
    zone3CloudSteps,
    zone4CliffAltar,
    leftChimes,
    rightPillars,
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
