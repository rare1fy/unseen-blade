// Ruined Temple T2 — 1-World Continuous Skyward Ascent & Brand-New Permanent Phase-2 Clifftop Sky-Altar ("云海断崖雷坛")
//   Zone 1 (z = +2..-34, y = 0..+8.5m):       Shattered Burning Temple Roof Ridge & Erupting Storm Steps
//   Zone 2 (z = -34..-82, y = +8.5..+19.0m):  TRUE PHYSICAL LEFT/RIGHT SKYWARD BRANCHES (+/- 7.5m lateral separation!):
//     - Left Branch (-X = -7.5m):  Swinging Giant Bronze Temple Bell + 3 Floating Golden Sky Thunder-Chimes (L×3 Ranged Darts!)
//     - Right Branch (+X = +7.5m): Charred Burning Pagoda Roof Spine + 3 Ritual Thunder Pillars (J×3 Lightning Deflects!)
//   Zone 3 (z = -82..-108, y = +19.0..+26.0m): Dark Volumetric Thundercloud Ceiling Punch-Through Stepping Stones
//   Zone 4 (centered at P2_TEMPLE_OFFSET = (0, +26.0, -118.0)): BRAND-NEW Permanent Phase-2 Battlefield ("云海断崖雷坛")
//     - Open-sky Crescent/T-Shaped Clifftop Thunder Altar jutting out over billowing volumetric cloud sea (ZERO courtyard walls on E/W/N!)
//     - Embedded Cracked Giant Bronze Bell (West), Charred Split Pagoda Remnant (NE), and 2 Ritual Thunder Pillars
// Pure 0.14m Hanmo (`HC`) temple voxel craft (ZERO edits to roomMaps.ts!).
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import type { Rect } from '../asm/types';

export const P2_TEMPLE_OFFSET_Y = 26.0;
export const P2_TEMPLE_OFFSET_Z = -118.0;

export interface TempleP2SolidSpec {
  x: number;
  z: number;
  hx: number;
  hz: number;
  maxY: number;
}

export interface TempleP2Layout {
  dryRects: Rect[];
  solids: TempleP2SolidSpec[];
  foeDryAnchors: ReadonlyArray<readonly [number, number]>;
  heroStand: readonly [number, number];
  bossStand: readonly [number, number];
}

// Single source of truth for the structurally brand-new Phase-2 Clifftop Sky-Altar ("云海断崖雷坛")!
// Completely transformed from Phase 1's enclosed 4-sided rectangular temple courtyard:
//   - Open-sky Crescent / T-Shaped Clifftop Promontory jutting out into the billowing cloud sea (NO East/West/North walls!)
//   - Narrow South Sky-Bridge Tail leaving sheer abyss drop-offs on SW & SE flanks
//   - Embedded Cracked Giant Bronze Bell + Charred Split Pagoda Wall + 2 Thunder Pillars
export const P2_TEMPLE_CLIFF_LAYOUT: TempleP2Layout = {
  dryRects: [
    // Main Crescent Sky-Altar Terrace (wide open circular/crescent combat arena over the clouds!)
    { x0: -11.4, x1: 11.4, z0: -11.2, z1:  4.2 },
    // North Stepped Cliff Promontory jutting straight into the moonlit cloud sea
    { x0:  -6.4, x1:  6.4, z0: -14.8, z1: -11.2 },
    // East & West Crescent Wing Tips
    { x0: -14.2, x1: -11.4, z0: -8.2, z1:  1.2 },
    { x0:  11.4, x1:  14.2, z0: -8.2, z1:  1.2 },
    // Narrow South Sky-Bridge Tail (unmistakable T-promontory top-down silhouette!)
    { x0:  -4.4, x1:   4.4, z0:  4.2, z1: 14.6 },
  ],
  solids: [
    // Embedded Cracked Giant Bronze Bell on West Altar
    { x: -6.4, z: -3.6, hx: 1.55, hz: 1.55, maxY: 2.35 },
    // Charred Split Pagoda Wall Remnant on NE Cliff Edge
    { x:  7.2, z: -8.8, hx: 2.15, hz: 0.95, maxY: 3.60 },
    // Two Ritual Thunder Pillars flanking the South Altar entry
    { x: -8.6, z:  1.8, hx: 1.05, hz: 1.05, maxY: 3.80 },
    { x:  8.6, z:  1.8, hx: 1.05, hz: 1.05, maxY: 3.80 },
  ],
  foeDryAnchors: [
    [ 0.0,  -2.0],
    [ 3.2,  -1.0],
    [-3.2,   0.6],
    [ 0.0, -12.4],
    [-9.5,  -4.5],
    [ 9.5,  -4.5],
    [ 0.0,  11.8],
    [-2.4,  12.6],
    [ 2.4,  12.6],
  ],
  heroStand: [-2.6,  0.6],
  bossStand: [ 2.6, -1.0],
};

// Left Branch 3 Floating Golden Sky Thunder-Chimes (L×3 Ranged Dart Targets!)
export const LEFT_CHIME_POS: ReadonlyArray<readonly [number, number, number]> = [
  [-7.5, 14.8, -61.5],
  [-7.5, 16.4, -68.5],
  [-7.5, 18.0, -75.5],
];

// Right Branch 3 Ritual Thunder Pillars (J×3 Lightning Deflect Targets!)
export const RIGHT_PILLAR_POS: ReadonlyArray<readonly [number, number, number]> = [
  [ 7.5, 14.6, -61.5],
  [ 7.5, 16.2, -68.5],
  [ 7.5, 17.8, -75.5],
];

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

const BELL_C = {
  deep: 0x1b221c,
  dark: 0x2e3a2c,
  body: 0x465640,
  lit:  0x647658,
  patina: 0x265c4c,
  gilt: 0xc29e4a,
};

function finishStageVox(w: VoxWorld, glowStrength = 1.45, castShadow = true): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow: glowStrength })) {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

/** Build Zone 1: Shattered Burning Temple North Roof Ridge & Erupting Storm Stone Steps (z = -6..-36, y = 0..+8.5m)! */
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

  // Stepped rising charred temple roof spine & storm-torn granite ledges (z = -6 -> -36, y = 0 -> +8.5m)
  const steps = 14;
  for (let i = 0; i < steps; i++) {
    const u0 = i / steps;
    const u1 = (i + 1) / steps;
    const z0 = -6.0 - u0 * 29.0;
    const z1 = -6.0 - u1 * 29.0 - 0.14;
    const ty = u1 * 8.5;
    const hw = i < 7 ? 3.4 : 4.2;
    // Charred Han grey tile deck & dark crimson timber eaves
    boxM(-hw, ty - 1.2, z1, hw, ty - 0.14, z0, (i & 1) ? HC.tileD : HC.tile);
    boxM(-hw + 0.28, ty - 0.14, z1, hw - 0.28, ty, z0, (i % 3 === 0) ? HC.stone : HC.slab);
    boxM(-hw - 0.3, ty - 0.5, z1, -hw, ty + 0.28, z0, HC.redD);
    boxM( hw,       ty - 0.5, z1,  hw + 0.3, ty + 0.28, z0, HC.redD);
    // Burning roof embers along outer timber ribs
    if (i % 2 === 0) {
      boxM(-hw - 0.2, ty + 0.28, z1 + 0.4, -hw + 0.2, ty + 0.72, z0 - 0.4, HC.flame, 1);
      boxM( hw - 0.2, ty + 0.28, z1 + 0.4,  hw + 0.2, ty + 0.72, z0 - 0.4, HC.flame, 1);
    }
  }

  // Branch Fork Sanctuary Platform at z = -35..-42, y = +8.5m with twin glowing way-beacons (Left Golden Bell Sign / Right Purple-Fire Ridge Sign!)
  boxM(-6.6, 7.2, -41.5, 6.6, 8.5, -34.5, HC.stoneD);
  boxM(-6.2, 8.36, -41.2, 6.2, 8.52, -34.8, HC.stone);
  // Left fork golden bell beacon pillar (-5.6)
  boxM(-6.2, 8.5, -40.8, -4.8, 12.2, -39.4, BELL_C.dark);
  boxM(-5.9, 11.4, -40.5, -5.1, 12.6, -39.7, HC.yelL, 1);
  // Right fork blazing talisman pillar (+5.6)
  boxM( 4.8, 8.5, -40.8,  6.2, 12.2, -39.4, HC.redD);
  boxM( 5.1, 11.4, -40.5,  5.9, 12.6, -39.7, 0xd8a6ff, 1);

  const g = finishStageVox(w, 1.55, true);
  g.name = 'templeZone1Ascent';
  return g;
}

/** Build the airborne Swinging Giant Bronze Temple Bell on the Left Branch (-7.5, +11.6, -50.5)! */
function buildSwingingBronzeBell(): THREE.Group {
  const w = new VoxWorld(0.11, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  // Heavy flared bronze temple bell (top flat landing deck at y = 0!)
  bx(-12, -16, -12, 12, -12, 12, BELL_C.dark);
  bx(-11, -12, -11, 11, -6, 11, BELL_C.body);
  bx(-9, -6, -9, 9, -1, 9, BELL_C.lit);
  bx(-12, -14, -12, 12, -13, 12, BELL_C.gilt, 1);
  bx(-8, 0, -8, 8, 0, 8, BELL_C.patina);
  // Hanging yoke & glowing sky chain
  bx(-2, 0, -2, 2, 14, 2, BELL_C.gilt, 1);
  const g = finishStageVox(w, 1.45, true);
  g.position.set(-7.5, 11.8, -50.5);
  g.name = 'templeSwingingBell';
  return g;
}

/** Build one Floating Golden Sky Thunder-Chime for the Left Branch (L×3 Dart Targets)! */
function buildSkyThunderChime(pos: readonly [number, number, number], idx: number): THREE.Group {
  const w = new VoxWorld(0.10, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  // Tall glowing golden bronze ritual chime hanging from an iron bracket!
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
  // Glowing violet-white lightning rune core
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

  // LEFT BRANCH (-X = -7.5m): Floating granite sanctuary ledges & bronze bell towers leading up to z = -82, y = +19m!
  const leftSteps: ReadonlyArray<readonly [number, number, number, number]> = [
    [-3.6,  9.4, -44.2, 2.4],
    [-7.5, 10.6, -47.2, 2.2],
    // (gap at z = -50.5 occupied by the Swinging Giant Bronze Bell!)
    [-7.5, 13.0, -56.5, 2.8],
    [-7.5, 14.4, -63.0, 2.8],
    [-7.5, 16.0, -70.0, 2.8],
    [-7.5, 17.6, -77.0, 2.8],
    [-3.8, 18.6, -81.0, 2.6],
  ];
  for (const [lx, ly, lz, hw] of leftSteps) {
    boxM(lx - hw, ly - 1.4, lz - 2.2, lx + hw, ly - 0.14, lz + 2.2, HC.stoneDD);
    boxM(lx - hw + 0.2, ly - 0.14, lz - 2.0, lx + hw - 0.2, ly, lz + 2.0, HC.stone);
    // Warm yellow talisman lanterns framing the Left Bell path
    boxM(lx - hw - 0.2, ly, lz - 0.4, lx - hw + 0.3, ly + 1.4, lz + 0.4, HC.yel, 1);
  }

  // RIGHT BRANCH (+X = +7.5m): Blazing charred pagoda roof ridge ascending continuously z = -42..-82, y = +8.5..+19m!
  const rSteps = 12;
  for (let i = 0; i < rSteps; i++) {
    const u = (i + 1) / rSteps;
    const rx = i === 0 ? 3.8 : (i === rSteps - 1 ? 3.8 : 7.5);
    const rz0 = -41.5 - (i / rSteps) * 40.5;
    const rz1 = -41.5 - u * 40.5 - 0.14;
    const ty = 8.5 + u * 10.5;
    boxM(rx - 2.6, ty - 1.2, rz1, rx + 2.6, ty - 0.14, rz0, (i & 1) ? HC.char : HC.tileD);
    boxM(rx - 2.3, ty - 0.14, rz1, rx + 2.3, ty, rz0, HC.redD);
    // Blazing fire rafters flanking the Right Ridge!
    if (i % 2 === 0) {
      boxM(rx + 2.3, ty, rz1 + 0.3, rx + 2.9, ty + 0.9, rz0 - 0.3, HC.flame, 1);
      boxM(rx - 2.9, ty, rz1 + 0.3, rx - 2.3, ty + 0.9, rz0 - 0.3, HC.flameL, 1);
    }
  }

  const g = finishStageVox(w, 1.55, true);
  g.name = 'templeZone2Branches';
  return g;
}

/** Build Zone 3: Dark Volumetric Thundercloud Ceiling Punch-Through Floating Granite Steps (z = -82..-106, y = +19..+26m)! */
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

  // Converged central skyward granite stepping boulders punching straight UP through the cloud deck!
  const steps: ReadonlyArray<readonly [number, number, number, number]> = [
    [ 0.0, 19.2, -83.5, 3.6],
    [-1.0, 20.8, -89.0, 3.0],
    [ 1.2, 22.4, -94.5, 3.0],
    [ 0.0, 24.2, -100.0, 3.2],
    [ 0.0, 25.6, -105.0, 3.8],
  ];
  for (const [sx, sy, sz, hw] of steps) {
    boxM(sx - hw, sy - 2.2, sz - 2.4, sx + hw, sy - 0.14, sz + 2.4, HC.stoneDD);
    boxM(sx - hw + 0.25, sy - 0.14, sz - 2.2, sx + hw - 0.25, sy, sz + 2.2, HC.stoneL);
    // Electric-blue storm fracture glow underneath each levitating boulder
    boxM(sx - hw * 0.6, sy - 2.4, sz - 1.4, sx + hw * 0.6, sy - 2.0, sz + 1.4, 0xb2d8ff, 1);
  }

  const g = finishStageVox(w, 1.55, true);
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

  // 1) All Walkable Clifftop Sky-Altar Stone Decks matching P2_TEMPLE_CLIFF_LAYOUT.dryRects 1:1!
  for (const r of P2_TEMPLE_CLIFF_LAYOUT.dryRects) {
    // Deep sheer cliff rock skirt plunging down into the billowing cloud sea below!
    boxM(r.x0 + 0.4, Y - 14.0, Z + r.z0 + 0.4, r.x1 - 0.4, Y - 2.2, Z + r.z1 - 0.4, HC.stoneDD);
    boxM(r.x0, Y - 2.2, Z + r.z0, r.x1, Y - 0.14, Z + r.z1, HC.stoneD);
    boxM(r.x0 + 0.14, Y - 0.14, Z + r.z0 + 0.14, r.x1 - 0.14, Y, Z + r.z1 - 0.14, HC.slab);
    // Crisp light stone cliff lip (ZERO courtyard walls -> wide open cloud sea on East, West, and North!)
    boxM(r.x0, Y - 0.14, Z + r.z0, r.x1, Y + 0.06, Z + r.z0 + 0.28, HC.stoneL);
    boxM(r.x0, Y - 0.14, Z + r.z1 - 0.28, r.x1, Y + 0.06, Z + r.z1, HC.stoneL);
    boxM(r.x0, Y - 0.14, Z + r.z0, r.x0 + 0.28, Y + 0.06, Z + r.z1, HC.stoneL);
    boxM(r.x1 - 0.28, Y - 0.14, Z + r.z0, r.x1, Y + 0.06, Z + r.z1, HC.stoneL);
  }

  // 2) Central Carved Taiji / Thunder-Sigil Ritual Altar Ring inlaid flush on the clifftop terrace!
  boxM(-5.2, Y + 0.01, Z - 5.2, 5.2, Y + 0.05, Z + 5.2, HC.stoneD);
  boxM(-4.2, Y + 0.02, Z - 4.2, 4.2, Y + 0.06, Z + 4.2, HC.stoneL);
  for (const s of [-4.8, 4.8]) {
    boxM(-4.8, Y + 0.03, Z + s - 0.14, 4.8, Y + 0.07, Z + s + 0.14, HC.yelD);
    boxM(s - 0.14, Y + 0.03, Z - 4.8, s + 0.14, Y + 0.07, Z + 4.8, HC.yelD);
  }
  boxM(-1.2, Y + 0.04, Z - 1.2, 1.2, Y + 0.08, Z + 1.2, HC.yel, 1);

  // 3) Embedded Cracked Giant Bronze Bell (West Altar, x = -6.4, z = -3.6, matching solids[0]!)
  {
    const bx = -6.4, bz = Z - 3.6;
    boxM(bx - 1.45, Y, bz - 1.45, bx + 1.45, Y + 0.70, bz + 1.45, BELL_C.dark);
    boxM(bx - 1.30, Y + 0.70, bz - 1.30, bx + 1.30, Y + 1.75, bz + 1.30, BELL_C.body);
    boxM(bx - 1.05, Y + 1.75, bz - 1.05, bx + 1.05, Y + 2.28, bz + 1.05, BELL_C.lit);
    boxM(bx - 1.48, Y + 0.42, bz - 1.48, bx + 1.48, Y + 0.64, bz + 1.48, BELL_C.gilt);
    boxM(bx - 0.50, Y + 0.28, bz + 1.22, bx - 0.18, Y + 1.65, bz + 1.38, HC.yelL, 1); // glowing lightning crack!
  }

  // 4) Charred Split Pagoda Wall Remnant (NE Cliff Rim, x = +7.2, z = -8.8, matching solids[1]!)
  {
    const px = 7.2, pz = Z - 8.8;
    boxM(px - 2.1, Y, pz - 0.85, px + 2.1, Y + 0.65, pz + 0.85, HC.stoneD);
    boxM(px - 1.9, Y + 0.65, pz - 0.72, px + 1.9, Y + 2.85, pz + 0.72, HC.redD);
    boxM(px - 2.0, Y + 2.85, pz - 0.82, px + 0.6, Y + 3.55, pz + 0.82, HC.char);
    // Glowing scorched ember edge where Shi Lei's sky-bolt split the roof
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

  // 6) Dramatic broken floating crag needles hovering out beyond the cloud drop-off (gives unmistakable high-altitude cliff scale!)
  for (const [rx, ry, rz, hw, h] of [
    [-22, Y - 5, Z - 20, 2.8, 12],
    [ 24, Y - 4, Z - 18, 3.2, 14],
    [-26, Y - 7, Z +  4, 2.4, 10],
    [ 26, Y - 6, Z +  6, 2.6, 11],
  ] as const) {
    boxM(rx - hw, ry - h, rz - hw, rx + hw, ry, rz + hw, HC.stoneDD);
    boxM(rx - hw * 0.7, ry, rz - hw * 0.7, rx + hw * 0.7, ry + 1.2, rz + hw * 0.7, HC.stoneD);
  }

  const g = finishStageVox(w, 1.50, true);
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
