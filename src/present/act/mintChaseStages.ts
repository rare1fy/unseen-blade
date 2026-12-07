// Luoyang Mint M2 — 1-World Continuous 4-Zone Foundry Traversal & Brand-New Permanent Phase-2 Battlefield ("地心环形熔铜炉心")
// Built in authentic Luoyang Foundry architectural voxel craft (0.14m greedy-meshed cells, matching ly_kit.ts / ly_mint.ts / molten.ts):
//   - Staggered blackened Han palace flagstones (paveSlateSlabs), coursed brick mortar lines, peeling crimson plaster over rammed earth,
//     stepped multi-tier brick blast furnaces with iron hoops & glowing arched mouths, charred timber hoists & bellows sheds,
//     cast bronze ingots, coin-mould trestles (钱范), iron fire basins, and dark-slag-veined boiling molten copper!
//   - Zone 1 (z = +8..+24, y = 0..+3.8m):   Sculpted 15m Felled Han Imperial Bronze Colossus (金人巨像) ramp flanked by burnt palace walls & brick kilns
//   - Zone 2 (z = +22..+38, y = +3.8m):     Riveted Cast-Iron Upper Smelting Catwalk with overhead crane winches, bellows sheds & 2 Bronze Anchor-Chain Locks
//   - Zone 3 (z = +38..+124, y = +3.8..0m): Stepped Brick Foundry Arcade, Molten Spout Chasm, Gutted Han Palace Gate Towers (汉阙) & Smashed Iron Portcullis Gate
//   - Zone 4 (centered at P2_MINT_OFFSET_Z = +138.0, y = 0m): BRAND-NEW Permanent Phase-2 Battlefield ("地心环形熔铜炉心")
//     - Hollow Octagonal Flagstone & Cast-Iron Furnace Ring + 4 Corner Brick Blast-Furnace Towers + Crossed Iron Bridges + Central Anvil Hub
//     - Floating dark-charcoal slag rafts over incandescent molten copper quadrants + Sculpted Colossus Head & 5-Finger Palm on North Rim
import * as THREE from 'three';
import { VoxWorld } from '../look/voxkit';
import { LY } from '../asm/luoyang/ly_kit';
import type { Rect } from '../asm/types';

export const P2_MINT_OFFSET_Z = 138.0;
export const PLAT_START_Y = 35.0;
export const CATWALK_Y = PLAT_START_Y;
export const LAKE_BASE_Y = -1.65;

export interface MintP2SolidSpec {
  x: number;
  z: number;
  hx: number;
  hz: number;
  maxY: number;
}

export interface MintP2Layout {
  dryRects: Rect[];
  solids: MintP2SolidSpec[];
  foeDryAnchors: ReadonlyArray<readonly [number, number]>;
  heroStand: readonly [number, number];
  bossStand: readonly [number, number];
}

export const P2_MINT_CRUCIBLE_LAYOUT: MintP2Layout = {
  dryRects: [
    // Outer Octagonal Furnace Ring — North, South, West, East main arcs
    { x0: -12.0, x1:  12.0, z0: -15.4, z1: -10.8 },
    { x0: -12.0, x1:  12.0, z0:  10.8, z1:  15.4 },
    { x0: -16.8, x1: -11.6, z0: -11.2, z1:  11.2 },
    { x0:  11.6, x1:  16.8, z0: -11.2, z1:  11.2 },
    // 4 Diagonal Chamfer Decks
    { x0: -15.4, x1:  -9.6, z0: -14.2, z1:  -8.8 },
    { x0:   9.6, x1:  15.4, z0: -14.2, z1:  -8.8 },
    { x0: -15.4, x1:  -9.6, z0:   8.8, z1:  14.2 },
    { x0:   9.6, x1:  15.4, z0:   8.8, z1:  14.2 },
    // Crossed Suspended Cast-Iron Smelting Bridges (4.8m wide) + Central Crucible Anvil Hub (9.2m x 9.2m)
    { x0:  -2.5, x1:   2.5, z0: -11.2, z1:  11.2 },
    { x0: -12.0, x1:  12.0, z0:  -2.5, z1:   2.5 },
    { x0:  -4.6, x1:   4.6, z0:  -4.6, z1:   4.6 },
  ],
  solids: [
    // 4 Corner Stepped Brick Blast-Furnace Towers
    { x: -13.6, z: -12.2, hx: 1.35, hz: 1.35, maxY: 4.8 },
    { x:  13.6, z: -12.2, hx: 1.35, hz: 1.35, maxY: 4.8 },
    { x: -13.6, z:  12.2, hx: 1.35, hz: 1.35, maxY: 4.8 },
    { x:  13.6, z:  12.2, hx: 1.35, hz: 1.35, maxY: 4.8 },
    // North Rim Embedded Giant Bronze Head (East-North) & 5-Finger Open Palm (West-North)
    { x:   5.2, z: -14.0, hx: 1.40, hz: 1.30, maxY: 3.1 },
    { x:  -5.4, z: -13.8, hx: 1.80, hz: 1.15, maxY: 0.72 },
    // Outer East/West Crucible Kiln Bollards
    { x: -15.4, z:   0.0, hx: 0.95, hz: 1.15, maxY: 2.2 },
    { x:  15.4, z:   0.0, hx: 0.95, hz: 1.15, maxY: 2.2 },
  ],
  foeDryAnchors: [
    [  0.0,  -0.4],
    [  3.0,   0.0],
    [ -3.0,   0.0],
    [  0.0, -12.4],
    [  0.0,  12.6],
    [-13.8,   0.0],
    [ 13.8,   0.0],
    [ -8.2, -12.4],
    [  8.2, -12.4],
    [ -8.2,  12.6],
    [  8.2,  12.6],
  ],
  heroStand: [-2.6, 0.4],
  bossStand: [ 2.6, -0.4],
};

export const CATWALK_LOCKS: ReadonlyArray<{ id: 'left' | 'right'; lx: number; lz: number; x: number; y: number; z: number }> = [
  { id: 'left',  lx: -6.0, lz: -0.4, x: -6.0, y: PLAT_START_Y, z: P2_MINT_OFFSET_Z - 0.4 },
  { id: 'right', lx:  6.0, lz:  0.4, x:  6.0, y: PLAT_START_Y, z: P2_MINT_OFFSET_Z + 0.4 },
];

export interface MintLockVisual {
  root: THREE.Group;
  coreMesh: THREE.Group;
  chainMesh: THREE.Group;
  frameMesh: THREE.Group;
  pipsGroup: THREE.Group;
  pips: THREE.Mesh[];
  lx: number;
  lz: number;
  x: number;
  y: number;
  z: number;
}

export interface ContinuousMintWorld {
  root: THREE.Group;
  pitShaft: THREE.Group;
  pitShaftSouth: THREE.Group;
  pitShaftPlungeUpper: THREE.Group;
  castingPlatform: THREE.Group;
  deckCracks: THREE.Mesh;
  deckCoolingGlobs: THREE.Group;
  colossusTorso: THREE.Group;
  colossusHead: THREE.Group;
  thrownHalberd: THREE.Group;
  zone4Crucible: THREE.Group;
  northDistantCity: THREE.Group;
  locks: MintLockVisual[];
  moltenLakeMat: THREE.ShaderMaterial;
  moltenLakeMesh: THREE.Mesh;
  moltenCrustGroup: THREE.Group;
  impactWaveMesh: THREE.Mesh;
  headSplashMesh: THREE.Mesh;
  crucibleLight: THREE.PointLight;
  dispose: () => void;
}

const C = 0.14;
const G = (m: number) => Math.round(m / C);

const BZ = {
  deep:   0x1c2522,
  dark:   0x2a3932,
  body:   0x3c5247,
  lit:    0x556f60,
  patina: 0x3b6e5c,
  trim:   0xa4823e,
  baked:  0x5e3418,
  cut1:   0xc84e0a,
  cut2:   0xf47a10,
  cut3:   0xffca34,
};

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

function finishStageVox(w: VoxWorld, glowStrength = 1.45, castShadow = false): THREE.Group {
  const g = new THREE.Group();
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

function disposeTree(o: THREE.Object3D) {
  o.traverse(n => {
    if (n instanceof THREE.Mesh) {
      n.geometry?.dispose();
      if (Array.isArray(n.material)) n.material.forEach(m => m.dispose());
      else n.material?.dispose();
    }
  });
}

// ================================================================== Authentic Luoyang Foundry Architectural Kit (0.14m cells)

/** Staggered blackened Luoyang palace flagstones matching ly_mint.ts (zero uniform flat grey!). */
function paveSlateSlabs(
  w: VoxWorld, x0: number, x1: number, z0: number, z1: number, yTop: number,
  sw = 10, sd = 8, body = 0x434a54, alt = 0x3b424c, joint = 0x2c323a,
) {
  const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
  const az = Math.min(z0, z1), bz = Math.max(z0, z1);
  for (let z = az; z <= bz; z++) {
    const row = Math.floor(z / sd);
    const off = (row & 1) ? Math.floor(sw / 2) : 0;
    const jz = ((z % sd) + sd) % sd === 0;
    for (let x = ax; x <= bx; x++) {
      const jx = (((x + off) % sw) + sw) % sw === 0;
      const col = (jz || jx) ? joint : (((Math.floor((x + off) / sw) + row) & 1) ? alt : body);
      w.set(x, yTop, z, col);
    }
  }
}

/** Riveted cast-iron industrial catwalk plates with recessed expansion seams & ember-reflecting steel ribs. */
function paveIronCatwalk(w: VoxWorld, x0: number, x1: number, z0: number, z1: number, yTop: number) {
  const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
  const az = Math.min(z0, z1), bz = Math.max(z0, z1);
  for (let z = az; z <= bz; z++) {
    const jz = ((z % 7) + 7) % 7 === 0;
    for (let x = ax; x <= bx; x++) {
      const jx = ((x % 7) + 7) % 7 === 0;
      const isRivet = ((x % 7) === 1 || (x % 7) === 6) && ((z % 7) === 1 || (z % 7) === 6);
      const col = (jz || jx) ? 0x1e2228 : isRivet ? LY.ironL : (((Math.floor(x / 7) + Math.floor(z / 7)) & 1) ? 0x333740 : 0x2b2f38);
      w.set(x, yTop, z, col);
    }
  }
}

/** Authentic Luoyang stepped brick blast-furnace tower (stone plinth -> coursed brick -> iron hoops -> arched glowing mouth -> timber hoist!). */
function addBlastFurnaceTower(
  B: CellBx, cx: number, yBase: number, cz: number, hw: number, h: number,
  mouthFace: 's' | 'n' | 'e' | 'w' | 'none' = 's', withHoist = true,
) {
  // 1) Stone plinth & lower firebrick foundation
  B(cx - hw - 1, yBase - 6, cz - hw - 1, cx + hw + 1, yBase + 3, cz + hw + 1, LY.stoneD);
  B(cx - hw - 1, yBase + 4, cz - hw - 1, cx + hw + 1, yBase + 4, cz + hw + 1, LY.stone);

  // 2) Lower brick body with horizontal brick mortar courses every 3 cells + iron hoop
  const t1H = Math.round(h * 0.44);
  const t2H = Math.round(h * 0.76);
  const y1 = yBase + 5 + t1H;
  const y2 = yBase + 5 + t2H;
  const y3 = yBase + 5 + h;
  B(cx - hw, yBase + 5, cz - hw, cx + hw, y1, cz + hw, LY.brick);
  for (let y = yBase + 8; y < y1; y += 3) {
    B(cx - hw, y, cz - hw, cx + hw, y, cz - hw, LY.brickD);
    B(cx - hw, y, cz + hw, cx + hw, y, cz + hw, LY.brickD);
    B(cx - hw, y, cz - hw, cx - hw, y, cz + hw, LY.brickD);
    B(cx + hw, y, cz - hw, cx + hw, y, cz + hw, LY.brickD);
  }
  B(cx - hw - 1, y1, cz - hw - 1, cx + hw + 1, y1 + 1, cz + hw + 1, LY.iron);

  // 3) Middle stepped brick shaft + soot courses + second iron hoop
  const hw2 = Math.max(3, hw - 2);
  B(cx - hw2, y1 + 2, cz - hw2, cx + hw2, y2, cz + hw2, LY.brick);
  for (let y = y1 + 5; y < y2; y += 3) {
    B(cx - hw2, y, cz - hw2, cx + hw2, y, cz - hw2, LY.brickD);
    B(cx - hw2, y, cz + hw2, cx + hw2, y, cz + hw2, LY.brickD);
    B(cx - hw2, y, cz - hw2, cx - hw2, y, cz + hw2, LY.brickD);
    B(cx + hw2, y, cz - hw2, cx + hw2, y, cz + hw2, LY.brickD);
  }
  B(cx - hw2, y2 - 2, cz - hw2, cx + hw2, y2 - 1, cz + hw2, LY.charL);
  B(cx - hw2 - 1, y2, cz - hw2 - 1, cx + hw2 + 1, y2 + 1, cz + hw2 + 1, LY.iron);

  // 4) Upper soot-blackened chimney throat + recessed glowing slag flue
  const hw3 = Math.max(2, hw2 - 2);
  B(cx - hw3, y2 + 2, cz - hw3, cx + hw3, y3, cz + hw3, LY.brickD);
  B(cx - hw3, y3 - 3, cz - hw3, cx + hw3, y3, cz + hw3, LY.char);
  B(cx - hw3 - 1, y3 + 1, cz - hw3 - 1, cx + hw3 + 1, y3 + 1, cz + hw3 + 1, LY.ironL);
  if (hw3 >= 3) {
    B(cx - hw3 + 1, y3, cz - hw3 + 1, cx + hw3 - 1, y3 + 1, cz + hw3 - 1, null);
    B(cx - hw3 + 2, y3 - 1, cz - hw3 + 2, cx + hw3 - 2, y3 - 1, cz + hw3 - 2, LY.molten, 1);
  }

  // 5) Optional charred timber charging scaffold crowning the blast furnace!
  if (withHoist && hw3 >= 3) {
    for (const sx of [-hw3, hw3]) for (const sz of [-hw3, hw3]) {
      B(cx + sx, y3 + 2, cz + sz, cx + sx, y3 + 8, cz + sz, LY.char);
    }
    B(cx - hw3 - 1, y3 + 8, cz - hw3, cx + hw3 + 1, y3 + 9, cz - hw3, LY.charL);
    B(cx - hw3 - 1, y3 + 8, cz + hw3, cx + hw3 + 1, y3 + 9, cz + hw3, LY.charL);
    B(cx - 1, y3 + 9, cz - hw3 - 1, cx + 1, y3 + 9, cz + hw3 + 1, LY.woodD);
  }

  // 6) Stepped arched glowing furnace mouth facing the player/arena
  if (mouthFace !== 'none') {
    const mw = Math.max(2, Math.floor(hw * 0.45));
    const my0 = yBase + 6, my1 = Math.min(y1 - 2, yBase + 13);
    if (mouthFace === 's' || mouthFace === 'n') {
      const fz = mouthFace === 's' ? cz + hw : cz - hw;
      const inz = mouthFace === 's' ? fz - 1 : fz + 1;
      B(cx - mw - 1, my0, fz, cx + mw + 1, my1 + 1, fz, LY.iron);
      B(cx - mw, my0, fz, cx + mw, my1, fz, null);
      B(cx - mw + 1, my1 + 1, fz, cx + mw - 1, my1 + 1, fz, null);
      B(cx - mw, my0, inz, cx + mw, my1, inz, LY.molten, 1);
      B(cx - Math.max(1, mw - 1), my0 + 1, inz, cx + Math.max(1, mw - 1), my1 - 1, inz, LY.moltenL, 1);
      B(cx - mw - 1, my0 - 1, fz + (mouthFace === 's' ? 1 : -1), cx + mw + 1, my0 - 1, fz + (mouthFace === 's' ? 2 : -2), LY.stoneL);
    } else {
      const fx = mouthFace === 'e' ? cx + hw : cx - hw;
      const inx = mouthFace === 'e' ? fx - 1 : fx + 1;
      B(fx, my0, cz - mw - 1, fx, my1 + 1, cz + mw + 1, LY.iron);
      B(fx, my0, cz - mw, fx, my1, cz + mw, null);
      B(fx, my1 + 1, cz - mw + 1, fx, my1 + 1, cz + mw - 1, null);
      B(inx, my0, cz - mw, inx, my1, cz + mw, LY.molten, 1);
      B(inx, my0 + 1, cz - Math.max(1, mw - 1), inx, my1 - 1, cz + Math.max(1, mw - 1), LY.moltenL, 1);
      B(fx + (mouthFace === 'e' ? 1 : -1), my0 - 1, cz - mw - 1, fx + (mouthFace === 'e' ? 2 : -2), my0 - 1, cz + mw + 1, LY.stoneL);
    }
  }
}

/** Authentic Luoyang burnt palace wall along Z (stone plinth -> rammed earth strata -> peeling crimson plaster panels -> soot -> broken Han tile cap!). */
function addBurntPalaceWallZ(
  B: CellBx, xFace: number, inwardSign: 1 | -1, z0: number, z1: number, yBase: number, h: number, seed = 1,
) {
  const xOut = xFace - inwardSign * 3;
  const xa = Math.min(xFace, xOut), xb = Math.max(xFace, xOut);
  const za = Math.min(z0, z1), zb = Math.max(z0, z1);
  // Stone plinth + rammed earth core
  B(xa, yBase, za, xb, yBase + 3, zb, LY.stoneD);
  B(xa, yBase + 4, za, xb, yBase + 4, zb, LY.stone);
  B(xa, yBase + 5, za, xb, yBase + h, zb, LY.earth);
  for (let y = yBase + 9; y < yBase + h - 3; y += 5) {
    B(xFace, y, za, xFace, y, zb, LY.earthD);
  }
  // Peeling crimson lacquer panels (whole panels with irregular burnt tops)
  for (let z = za; z <= zb; z += 10) {
    const ze = Math.min(zb, z + 9);
    const k = Math.abs((z * 17 + seed * 31) % 7);
    const pTop = yBase + 6 + Math.round((h - 9) * (0.38 + k * 0.08));
    B(xFace, yBase + 5, z, xFace, pTop, ze, LY.red);
    B(xFace, yBase + 5, z, xFace, yBase + 6, ze, LY.redD);
    if (k % 3 === 0) B(xFace, pTop, z, xFace, pTop, ze, LY.redL);
  }
  // Upper soot + stepped Han grey tile coping (broken gaps for burnt ruin silhouette!)
  B(xFace, yBase + h - 4, za, xFace, yBase + h - 2, zb, LY.charL);
  B(xa, yBase + h - 1, za, xb, yBase + h, zb, LY.char);
  for (let z = za; z <= zb; z += 14) {
    const ze = Math.min(zb, z + 10);
    B(xa - 1, yBase + h + 1, z, xb + 1, yBase + h + 1, ze, LY.tileD);
    B(xa, yBase + h + 2, z, xb, yBase + h + 2, ze, LY.tile);
    for (let rz = z + 1; rz < ze; rz += 3) B(xa, yBase + h + 2, rz, xb, yBase + h + 2, rz, LY.tileL);
  }
}

/** Authentic Luoyang brick gate tower (汉阙) with coursed brick shaft, crimson inset panel, charred timber top & broken tile eaves! */
function addLuoyangQueTower(B: CellBx, cx: number, yBase: number, cz: number, h: number, side: -1 | 1) {
  const hw = 5, hd = 5;
  B(cx - hw - 1, yBase - 4, cz - hd - 1, cx + hw + 1, yBase + 2, cz + hd + 1, LY.stoneD);
  B(cx - hw, yBase + 3, cz - hd, cx + hw, yBase + 3, cz + hd, LY.stone);
  B(cx - hw, yBase + 4, cz - hd, cx + hw, yBase + h, cz + hd, LY.brick);
  for (let y = yBase + 7; y < yBase + h - 3; y += 3) {
    B(cx - hw, y, cz - hd, cx + hw, y, cz + hd, LY.brickD);
  }
  // Inset peeling crimson imperial plaque on inward/south faces
  const fx = cx - side * hw;
  B(fx, yBase + 10, cz - 3, fx, yBase + h - 8, cz + 3, LY.brickD);
  B(fx, yBase + 11, cz - 2, fx, yBase + h - 9, cz + 2, LY.redD);
  B(cx - 3, yBase + 11, cz - hd, cx + 3, yBase + h - 9, cz - hd, LY.redD);
  // Soot band + charred timber top beams + stepped Han grey tile eaves (partially burnt away!)
  B(cx - hw, yBase + h - 3, cz - hd, cx + hw, yBase + h, cz + hd, LY.char);
  B(cx - hw - 2, yBase + h + 1, cz - hd - 2, cx + hw + 2, yBase + h + 2, cz + hd + 2, LY.tileD);
  B(cx - hw - 1, yBase + h + 3, cz - hd - 1, cx + hw + 1, yBase + h + 4, cz + hd + 1, LY.tile);
  B(cx - hw + 1, yBase + h + 5, cz - hd + 1, cx + hw - 1, yBase + h + 5, cz + hd - 1, LY.tileL);
  // Lower sub-tower (子阙) on outer flank
  const sx = cx + side * (hw + 4);
  const sh = Math.round(h * 0.62);
  B(sx - 3, yBase, cz - 4, sx + 3, yBase + sh, cz + 4, LY.brick);
  for (let y = yBase + 6; y < yBase + sh - 2; y += 3) B(sx - 3, y, cz - 4, sx + 3, y, cz + 4, LY.brickD);
  B(sx - 4, yBase + sh + 1, cz - 5, sx + 4, yBase + sh + 2, cz + 5, LY.tileD);
  B(sx - 3, yBase + sh + 3, cz - 4, sx + 3, yBase + sh + 3, cz + 4, LY.tile);
}

/** Stacked copper ingots on a charred timber pallet (matching ly_kit.ts ingots). */
function addIngotStack(B: CellBx, cx: number, yBase: number, cz: number, layers = 3) {
  B(cx - 4, yBase, cz - 4, cx + 4, yBase, cz + 4, LY.woodD);
  for (let l = 0; l < layers; l++) {
    const y = yBase + 1 + l * 2;
    const col = l === layers - 1 ? LY.copperL : LY.copper;
    for (let k = -1; k <= 1; k++) {
      if (l & 1) B(cx + k * 3 - 1, y, cz - 3, cx + k * 3 + 1, y + 1, cz + 3, col);
      else B(cx - 3, y, cz + k * 3 - 1, cx + 3, y + 1, cz + k * 3 + 1, col);
    }
  }
}

/** Iron fire basin with stepped voxel flames (matching ly_kit.ts fireBasin). */
function addIronBrazier(B: CellBx, cx: number, yBase: number, cz: number, h = 6) {
  for (const dx of [-3, 2]) for (const dz of [-3, 2]) B(cx + dx, yBase, cz + dz, cx + dx + 1, yBase + h, cz + dz + 1, LY.iron);
  B(cx - 4, yBase + h + 1, cz - 4, cx + 4, yBase + h + 3, cz + 4, LY.iron);
  B(cx - 5, yBase + h + 3, cz - 5, cx + 5, yBase + h + 3, cz - 5, LY.ironL);
  B(cx - 5, yBase + h + 3, cz + 5, cx + 5, yBase + h + 3, cz + 5, LY.ironL);
  B(cx - 5, yBase + h + 3, cz - 5, cx - 5, yBase + h + 3, cz + 5, LY.ironL);
  B(cx + 5, yBase + h + 3, cz - 5, cx + 5, yBase + h + 3, cz + 5, LY.ironL);
  B(cx - 3, yBase + h + 3, cz - 3, cx + 3, yBase + h + 3, cz + 3, LY.ember, 1);
  B(cx - 2, yBase + h + 4, cz - 1, cx + 2, yBase + h + 5, cz + 1, LY.flame, 1);
  B(cx - 1, yBase + h + 4, cz - 2, cx + 1, yBase + h + 5, cz + 2, LY.flame, 1);
  B(cx - 1, yBase + h + 6, cz - 1, cx + 1, yBase + h + 7, cz + 1, LY.flameL, 1);
}

/** Clay coin-mould trestle rack (钱范架) with dark bronze pouring channels. */
function addQianfanRack(B: CellBx, cx: number, yBase: number, cz: number) {
  for (const dx of [-6, 0, 6]) {
    B(cx + dx, yBase, cz - 3, cx + dx + 1, yBase + 5, cz - 3, LY.woodD);
    B(cx + dx, yBase, cz + 3, cx + dx + 1, yBase + 5, cz + 3, LY.woodD);
  }
  B(cx - 7, yBase + 6, cz - 4, cx + 7, yBase + 6, cz + 4, LY.wood);
  for (const dx of [-4, 0, 4]) {
    B(cx + dx - 1, yBase + 7, cz - 3, cx + dx + 1, yBase + 7, cz + 3, dx === 0 ? LY.bronze : LY.clay);
    B(cx + dx, yBase + 7, cz - 2, cx + dx, yBase + 7, cz + 2, LY.clayD);
  }
}

/** Stepped dark slag & charcoal mound with glowing cooling ember veins. */
function addSlagHeap(B: CellBx, cx: number, yBase: number, cz: number, hw: number, hd: number) {
  B(cx - hw, yBase, cz - hd, cx + hw, yBase + 2, cz + hd, LY.slag);
  B(cx - hw + 2, yBase + 3, cz - hd + 2, cx + hw - 2, yBase + 4, cz + hd - 2, LY.charL);
  if (hw >= 5 && hd >= 4) {
    B(cx - hw + 4, yBase + 5, cz - hd + 3, cx + hw - 4, yBase + 6, cz + hd - 3, LY.char);
    B(cx - 1, yBase + 5, cz - 1, cx + 1, yBase + 6, cz + 1, LY.ember, 1);
  }
}

/** Overhead charred timber & riveted iron smelting crane gantry spanning across the corridor! */
function addCraneGantry(B: CellBx, xL: number, xR: number, z: number, yFloor: number, yBeam: number, withCrucible = false) {
  // Stone footings + twin charred timber columns
  B(xL - 2, yFloor - 4, z - 2, xL + 2, yFloor + 1, z + 2, LY.stoneD);
  B(xR - 2, yFloor - 4, z - 2, xR + 2, yFloor + 1, z + 2, LY.stoneD);
  B(xL - 1, yFloor + 2, z - 1, xL + 1, yBeam + 2, z + 1, LY.char);
  B(xR - 1, yFloor + 2, z - 1, xR + 1, yBeam + 2, z + 1, LY.char);
  // Heavy iron-bound cross truss beam + diagonal knee braces (stepped voxel corbels!)
  B(xL - 2, yBeam, z - 1, xR + 2, yBeam + 2, z + 1, LY.charL);
  B(xL - 2, yBeam + 2, z - 2, xR + 2, yBeam + 3, z + 2, LY.iron);
  for (let k = 1; k <= 4; k++) {
    B(xL + k, yBeam - k, z - 1, xL + k + 1, yBeam - k + 1, z + 1, LY.woodD);
    B(xR - k - 1, yBeam - k, z - 1, xR - k, yBeam - k + 1, z + 1, LY.woodD);
  }
  if (withCrucible) {
    const mx = Math.round((xL + xR) * 0.5) + 6;
    B(mx, yBeam - 9, z, mx, yBeam, z, LY.ironL);
    B(mx - 3, yBeam - 13, z - 3, mx + 3, yBeam - 9, z + 3, LY.iron);
    B(mx - 2, yBeam - 10, z - 2, mx + 2, yBeam - 9, z + 2, LY.molten, 1);
  }
}

/** Upgraded 3D Viscous Molten Copper Lake (WebGL1): real subdivided 3D heaving surface with slow viscous swells,
 *  physical outward-rolling 3D radial impact waves (platform splashdown + giant colossus head crash!),
 *  dark cooled floating slag crust plates with bright incandescent fissures + 68 chunky 3D floating slag rafts! */
function buildMoltenLake(): {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  crustGroup: THREE.Group;
  impactWaveMesh: THREE.Mesh;
  headSplashMesh: THREE.Mesh;
} {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSurge: { value: 0.35 },
      uWaveR: { value: -5.0 },
      uWaveAmp: { value: 0.0 },
      uHeadWaveR: { value: -5.0 },
      uHeadWaveAmp: { value: 0.0 },
      uCenterZ: { value: P2_MINT_OFFSET_Z },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSurge;
      uniform float uWaveR;
      uniform float uWaveAmp;
      uniform float uHeadWaveR;
      uniform float uHeadWaveAmp;
      uniform float uCenterZ;
      varying vec2 vWorldXZ;
      varying float vLift;
      varying float vWaveCrest;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec2 rel = wp.xz - vec2(0.0, uCenterZ);

        // Slow, heavy, viscous molten copper swells (low-frequency boiling domes — NOT fast water ripples!)
        float sw1 = sin(rel.x * 0.24 + uTime * 0.52) * cos(rel.y * 0.22 - uTime * 0.38);
        float sw2 = sin((rel.x - rel.y) * 0.17 - uTime * 0.31) * 0.65;
        float swell = (sw1 + sw2) * (0.14 + uSurge * 0.14);

        // 3D outward-rolling radial molten wave crest on platform splashdown (12.0..13.2s)
        float rad = length(rel);
        float w1 = exp(-pow((rad - uWaveR) / 2.1, 2.0)) * uWaveAmp;
        // 3D outward-rolling radial molten wave crest on giant colossus head impact (12.8..14.0s, at x=4.2, z=Z-9.8)
        float hRad = length(rel - vec2(4.2, -9.8));
        float w2 = exp(-pow((hRad - uHeadWaveR) / 2.2, 2.0)) * uHeadWaveAmp;

        float crest = clamp(w1 + w2 * 1.15, 0.0, 1.5);
        float dy = swell + w1 * 1.05 + w2 * 1.35;
        wp.y += dy;

        vWorldXZ = wp.xz;
        vLift = clamp(dy * 0.55 + 0.30, 0.0, 1.2);
        vWaveCrest = clamp(crest, 0.0, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      uniform float uSurge;
      uniform float uWaveR;
      uniform float uWaveAmp;
      uniform float uCenterZ;
      varying vec2 vWorldXZ;
      varying float vLift;
      varying float vWaveCrest;

      float h21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      // Cellular distance to nearest crust plate edge -> heavy dark cooled floating slag plates with bright molten fissures!
      vec2 crustCell(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        float d1 = 8.0;
        float d2 = 8.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(float(x), float(y));
            vec2 o = vec2(h21(i + g), h21(i + g + vec2(17.3, 9.2)));
            vec2 r = g + 0.14 + 0.72 * o - f;
            float d = mix(length(r), max(abs(r.x), abs(r.y)), 0.48);
            if (d < d1) { d2 = d1; d1 = d; }
            else if (d < d2) { d2 = d; }
          }
        }
        return vec2(d1, d2 - d1);
      }

      void main() {
        // Stepped 0.22m craft grid so crust plates & seams harmonize with voxel architecture (very slow viscous drift!)
        vec2 p = floor(vWorldXZ / 0.22) * 0.22;
        vec2 drift = vec2(uTime * 0.055, -uTime * 0.038);
        vec2 cA = crustCell(p * 0.24 + drift * 0.24);
        vec2 cB = crustCell(p * 0.48 - drift * 0.14 + vec2(3.7, 1.9));

        // Thick floating dark slag plates (~68% dark crust) torn open along fissures & stretched wave crests!
        float crackWidth = 0.095 + uSurge * 0.055 + vWaveCrest * 0.16;
        float crackA = 1.0 - smoothstep(0.012, crackWidth, cA.y);
        float crackB = (1.0 - smoothstep(0.010, 0.075 + vWaveCrest * 0.08, cB.y)) * 0.50;

        float heat = clamp(max(crackA, crackB) * (0.82 + uSurge * 0.22 + vLift * 0.16) + vWaveCrest * 0.85, 0.0, 1.0);
        // Dark cooled basalt-charcoal slag crust -> ember crust rim -> viscous orange-red copper -> hot gold core
        vec3 crustDark  = vec3(0.075, 0.044, 0.040);
        vec3 crustRim   = vec3(0.24, 0.095, 0.042);
        vec3 moltenMid  = vec3(0.86, 0.25, 0.025);
        vec3 moltenHot  = vec3(1.00, 0.54, 0.065);
        vec3 moltenCore = vec3(1.00, 0.84, 0.24);

        vec3 col = mix(crustDark, crustRim, smoothstep(0.09, 0.30, heat));
        col = mix(col, moltenMid, smoothstep(0.28, 0.54, heat));
        col = mix(col, moltenHot, smoothstep(0.52, 0.78, heat));
        col = mix(col, moltenCore, smoothstep(0.78, 0.98, heat));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthWrite: true,
    toneMapped: true,
  });

  // Subdivided 60x60 viscous copper surface centered directly under the Furnace Pit & Phase-2 Crucible!
  const geo = new THREE.PlaneGeometry(76, 76, 60, 60);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, LAKE_BASE_Y, P2_MINT_OFFSET_Z);
  mesh.name = 'mintM2MoltenLake';
  mesh.frustumCulled = false;

  // 68 chunky 3D raised floating dark slag crust slabs sitting on the molten lake (gives real 3D thickness from EVERY camera angle!)
  const crustBuilder = createBoxBatch();
  const Z = P2_MINT_OFFSET_Z;
  for (let i = 0; i < 68; i++) {
    const ang = (i / 68) * Math.PI * 2 + (i % 5) * 0.11;
    const rad = i < 44
      ? (5.2 + (i % 6) * 2.4 + ((i * 7) % 3) * 0.6)
      : (16.2 + (i % 4) * 1.15); // outer pit moat crust rafts!
    const cx = Math.cos(ang) * rad;
    const cz = Z + Math.sin(ang) * rad;
    const hw = 0.78 + (i % 4) * 0.44;
    const hd = 0.70 + ((i * 3) % 4) * 0.40;
    const h = 0.24 + (i % 3) * 0.12;
    crustBuilder.box(cx - hw, -0.06, cz - hd, cx + hw, h * 0.42, cz + hd, 0x5c2008);
    crustBuilder.box(cx - hw + 0.14, h * 0.42, cz - hd + 0.14, cx + hw - 0.14, h * 0.85, cz + hd - 0.14, (i & 1) ? 0x1a100e : 0x241612);
    crustBuilder.box(cx - hw * 0.52, h * 0.85, cz - hd * 0.52, cx + hw * 0.52, h * 1.12, cz + hd * 0.52, 0x140d0c);
  }
  const crustGroup = new THREE.Group();
  crustGroup.name = 'mintMoltenCrustSlabs';
  crustGroup.position.set(0, LAKE_BASE_Y, 0);
  crustGroup.add(crustBuilder.buildMatte());

  // Thick 3D rolling molten wave crest ring (dark floating slag chunks riding on a blazing viscous molten ridge!)
  const makeWaveRing = (name: string, rBase: number, openSouth: boolean) => {
    const wGlow = createBoxBatch();
    const wCrust = createBoxBatch();
    const segs = 32;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      if (openSouth && Math.sin(a) > 0.35) continue;
      const rx = Math.cos(a) * rBase;
      const rz = Math.sin(a) * rBase;
      const h = 0.65 + ((i * 5) % 4) * 0.26;
      wGlow.box(rx - 0.58, 0, rz - 0.58, rx + 0.58, h * 0.68, rz + 0.58, 0xe4520c);
      wGlow.box(rx - 0.38, h * 0.68, rz - 0.38, rx + 0.38, h * 0.94, rz + 0.38, 0xffbe30);
      if ((i % 2) === 0) {
        wCrust.box(rx - 0.44, h * 0.80, rz - 0.44, rx + 0.44, h * 1.08, rz + 0.44, 0x221410);
      }
    }
    const gm = wGlow.buildEmissive();
    (gm.material as THREE.MeshBasicMaterial).toneMapped = true;
    const cm = wCrust.buildMatte();
    gm.add(cm);
    gm.name = name;
    gm.visible = false;
    return gm;
  };
  const impactWaveMesh = makeWaveRing('mintPlatformImpactWave', 7.4, true);
  const headSplashMesh = makeWaveRing('mintHeadSplashWave', 3.1, false);

  return { mesh, mat, crustGroup, impactWaveMesh, headSplashMesh };
}

/** Fast procedural box-batch helper for large blocking macro setpieces (pit shaft walls, iron hoops, pipes, furnace mouths, waves). */
function createBoxBatch() {
  const pos: number[] = [];
  const nrm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const cTmp = new THREE.Color();

  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: number) => {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
    const ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const az = Math.min(z0, z1), bz = Math.max(z0, z1);
    cTmp.setHex(hex);
    const faces: Array<[[number, number, number][], [number, number, number], number]> = [
      [[[ax, by, bz], [bx, by, bz], [bx, by, az], [ax, by, az]], [0, 1, 0], 1.15],
      [[[ax, ay, az], [bx, ay, az], [bx, ay, bz], [ax, ay, bz]], [0, -1, 0], 0.65],
      [[[ax, ay, bz], [bx, ay, bz], [bx, by, bz], [ax, by, bz]], [0, 0, 1], 1.00],
      [[[bx, ay, az], [ax, ay, az], [ax, by, az], [bx, by, az]], [0, 0, -1], 0.85],
      [[[bx, ay, bz], [bx, ay, az], [bx, by, az], [bx, by, bz]], [1, 0, 0], 0.94],
      [[[ax, ay, az], [ax, ay, bz], [ax, by, bz], [ax, by, az]], [-1, 0, 0], 0.88],
    ];
    for (const [pts, n, mul] of faces) {
      const base = pos.length / 3;
      for (const p of pts) {
        pos.push(p[0], p[1], p[2]);
        nrm.push(n[0], n[1], n[2]);
        col.push(Math.min(1, cTmp.r * mul), Math.min(1, cTmp.g * mul), Math.min(1, cTmp.b * mul));
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };

  /** Add an axis-aligned box rotated around Y by `yaw` centered at (cx, cy, cz). */
  const boxRotY = (cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw: number, hex: number) => {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const xf = (x: number, y: number, z: number): [number, number, number] => [
      cx + x * cs + z * sn,
      cy + y,
      cz - x * sn + z * cs,
    ];
    const rn = (nx: number, ny: number, nz: number): [number, number, number] => [
      nx * cs + nz * sn,
      ny,
      -nx * sn + nz * cs,
    ];
    cTmp.setHex(hex);
    const faces: Array<[[number, number, number][], [number, number, number], number]> = [
      [[xf(-hx, hy, hz), xf(hx, hy, hz), xf(hx, hy, -hz), xf(-hx, hy, -hz)], rn(0, 1, 0), 1.15],
      [[xf(-hx, -hy, -hz), xf(hx, -hy, -hz), xf(hx, -hy, hz), xf(-hx, -hy, hz)], rn(0, -1, 0), 0.65],
      [[xf(-hx, -hy, hz), xf(hx, -hy, hz), xf(hx, hy, hz), xf(-hx, hy, hz)], rn(0, 0, 1), 1.00],
      [[xf(hx, -hy, -hz), xf(-hx, -hy, -hz), xf(-hx, hy, -hz), xf(hx, hy, -hz)], rn(0, 0, -1), 0.85],
      [[xf(hx, -hy, hz), xf(hx, -hy, -hz), xf(hx, hy, -hz), xf(hx, hy, hz)], rn(1, 0, 0), 0.94],
      [[xf(-hx, -hy, -hz), xf(-hx, -hy, hz), xf(-hx, hy, hz), xf(-hx, hy, -hz)], rn(-1, 0, 0), 0.88],
    ];
    for (const [pts, n, mul] of faces) {
      const base = pos.length / 3;
      for (const p of pts) {
        pos.push(p[0], p[1], p[2]);
        nrm.push(n[0], n[1], n[2]);
        col.push(Math.min(1, cTmp.r * mul), Math.min(1, cTmp.g * mul), Math.min(1, cTmp.b * mul));
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };

  const toGeo = () => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    return geo;
  };

  return {
    box,
    boxRotY,
    buildMatte: () => {
      const m = new THREE.Mesh(toGeo(), new THREE.MeshLambertMaterial({ vertexColors: true }));
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.userData.noBatch = true;
      return m;
    },
    buildEmissive: () => {
      const m = new THREE.Mesh(toGeo(), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
      m.frustumCulled = false;
      m.userData.noBatch = true;
      return m;
    },
  };
}

export const PIT_MOUTH_YS: ReadonlyArray<number> = [2.6, 6.6, 10.6, 14.6, 18.6, 22.6, 26.6, 30.6, 34.6];

/** Linearly blend two RGB hex colors by factor t in [0, 1]. */
function lerpHex(hexA: number, hexB: number, t: number): number {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  const rA = (hexA >> 16) & 0xff, gA = (hexA >> 8) & 0xff, bA = hexA & 0xff;
  const rB = (hexB >> 16) & 0xff, gB = (hexB >> 8) & 0xff, bB = hexB & 0xff;
  const r = Math.round(rA + (rB - rA) * k);
  const g = Math.round(gA + (gB - gA) * k);
  const b = Math.round(bA + (bB - bA) * k);
  return (r << 16) | (g << 8) | b;
}

/** Real 3D Furnace Pit Shaft Walls surrounding (0, y, Z): bottom-up molten-lake underlit octagonal brick shaft + bright-rimmed iron hoops + flanged pipes + glowing furnace vents!
 *  Split into:
 *   - `pitShaft` (W/NW/N/NE/E + lower SW/SE — ALWAYS visible including Pit Bottom & Phase 2 combat; North rim dips to 13.4m to open overhead Task-B fire-smoke sky)
 *   - `pitShaftSouth` (S + upper SW/SE — visible during setpiece, hidden in Phase 2 combat)
 *   - `pitShaftPlungeUpper` (full 8-sided upper shaft extending up to y=68m — visible ONLY during the 9.0..12.0s plunge so pit walls & furnace vents fill 100% of background from frame 1!) */
function buildFurnacePitShaft(): { pitShaft: THREE.Group; pitShaftSouth: THREE.Group; pitShaftPlungeUpper: THREE.Group } {
  const Z = P2_MINT_OFFSET_Z;
  const mainMatte = createBoxBatch();
  const mainGlow = createBoxBatch();
  const southMatte = createBoxBatch();
  const southGlow = createBoxBatch();
  const plungeMatte = createBoxBatch();
  const plungeGlow = createBoxBatch();

  const sides = 8;
  const wallR = 21.6; // Comfortably outside Phase-2 crucible (±16.8m) with a 4.5m boiling copper moat!
  const segHalfW = wallR * Math.tan(Math.PI / sides) + 0.65;

  const isSouthSide = (s: number, y: number) => s === 0 || ((s === 1 || s === 7) && y > 3.2);
  const mBatch = (s: number, y: number) => (isSouthSide(s, y) ? southMatte : mainMatte);
  const gBatch = (s: number, y: number) => (isSouthSide(s, y) ? southGlow : mainGlow);

  // Height-graded bottom-up molten illumination: glowing orange-lit brick near lake (y=-2..8m) -> warm brick (8..24m) -> dark soot charcoal above!
  const wallBrickColor = (y: number, bandIdx: number, s: number): number => {
    const hN = Math.max(0, Math.min(1, (y + 2.0) / 40.0));
    const litBase = hN < 0.35
      ? lerpHex(0xb84618, 0x6b2f1c, hN / 0.35)
      : lerpHex(0x6b2f1c, 0x281e22, (hN - 0.35) / 0.65);
    const darkBase = hN < 0.35
      ? lerpHex(0x883212, 0x4b2216, hN / 0.35)
      : lerpHex(0x4b2216, 0x18151a, (hN - 0.35) / 0.65);
    if (bandIdx % 3 === 0) return darkBase;
    return ((bandIdx + s) & 1) ? litBase : lerpHex(darkBase, litBase, 0.55);
  };

  // Molten bottom-up rim glow color: bright fiery amber near molten lake, warm furnace-vent bounce mid/upper shaft
  const underlitRimColor = (y: number): number => {
    const hN = Math.max(0, Math.min(1, (y + 1.0) / 36.0));
    if (hN < 0.25) return lerpHex(0xef741c, 0xb64212, hN / 0.25);
    if (hN < 0.60) return lerpHex(0xb64212, 0x6a2812, (hN - 0.25) / 0.35);
    return lerpHex(0x6a2812, 0x3a1c14, (hN - 0.60) / 0.40);
  };

  const baseMaxY = (s: number) => (s === 4 ? 12.6 : s === 5 ? 14.0 : s === 3 ? 16.0 : 36.5);

  // 1) Coursed brick pit walls: North breached rim dips to 13.4m (generous overhead Task-B fire-smoke sky window at pit bottom!), NW/NE step to 21.0m, W/E/S rise to 36.5m!
  const brickBandH = 2.2;
  for (let s = 0; s < sides; s++) {
    const ang = (s / sides) * Math.PI * 2;
    const nx = Math.sin(ang), nz = Math.cos(ang);
    const maxY = baseMaxY(s);

    // Blazing molten waterline base rim along lake contact (y = -1.8..+0.4m)
    gBatch(s, 0).boxRotY(nx * (wallR - 0.20), -0.85, Z + nz * (wallR - 0.20), segHalfW, 0.95, 0.35, ang, 0xe8580e);
    gBatch(s, 0).boxRotY(nx * (wallR - 0.32), -1.35, Z + nz * (wallR - 0.32), segHalfW, 0.38, 0.22, ang, 0xffaa2c);

    for (let y = -2.2; y < maxY; y += brickBandH) {
      const bandIdx = Math.round((y + 2.2) / brickBandH);
      const col = wallBrickColor(y, bandIdx, s);
      const mb = mBatch(s, y);
      const gb = gBatch(s, y);
      mb.boxRotY(nx * (wallR + 0.95), y + brickBandH * 0.5, Z + nz * (wallR + 0.95), segHalfW, brickBandH * 0.48, 0.95, ang, col);
      // Projecting brick corbel ledge every 2 courses + natural bottom-up firelight lip
      if ((bandIdx & 1) === 0 && y > 0.5) {
        const ledgeCol = lerpHex(0x5c2e1c, 0x221d22, Math.min(1, y / 28.0));
        mb.boxRotY(nx * (wallR - 0.28), y + 0.18, Z + nz * (wallR - 0.28), segHalfW, 0.20, 0.46, ang, ledgeCol);
        if (y < 21.0) {
          gb.boxRotY(nx * (wallR - 0.38), y - 0.04, Z + nz * (wallR - 0.38), segHalfW * 0.95, 0.06, 0.20, ang, underlitRimColor(y));
        }
      }
    }
    // Stepped broken pit-mouth parapet stones crowning the top rim
    const topCol = s === 4 ? 0x2a1d1c : 0x1a171c;
    const tx = Math.cos(ang), tz = -Math.sin(ang);
    for (let k = -2; k <= 2; k++) {
      if (s === 4 && Math.abs(k) <= 1) continue; // Wide center breach on North rim opens Task-B burning sky & fire-smoke cleanly!
      const stepH = (k & 1) ? 0.9 : 1.6;
      mBatch(s, maxY).boxRotY(
        nx * (wallR + 0.5) + tx * (k * 3.4), maxY + stepH * 0.5, Z + nz * (wallR + 0.5) + tz * (k * 3.4),
        1.5, stepH * 0.5, 1.0, ang, topCol,
      );
    }

    // Vertical corner pilasters with lower orange bounce
    const cAng = ang + Math.PI / sides;
    const cR = wallR / Math.cos(Math.PI / sides) - 0.45;
    const pSouth = s === 0 || s === 7;
    const pMatte = pSouth ? southMatte : mainMatte;
    pMatte.boxRotY(Math.sin(cAng) * cR, 4.5, Z + Math.cos(cAng) * cR, 1.25, 7.5, 1.25, cAng, 0x6e2f1a);
    if (!pSouth && s !== 3 && s !== 4) {
      pMatte.boxRotY(Math.sin(cAng) * cR, 18.0, Z + Math.cos(cAng) * cR, 1.20, 6.5, 1.20, cAng, 0x34211d);
      pMatte.boxRotY(Math.sin(cAng) * cR, 30.0, Z + Math.cos(cAng) * cR, 1.15, 6.0, 1.15, cAng, 0x1b171b);
    }

    // 1B) Plunge-only upper shaft extension (seamlessly continues brick shaft from maxY up to y = 68m on all sides!)
    for (let y = maxY; y < 68.0; y += brickBandH) {
      const bandIdx = Math.round((y + 2.2) / brickBandH);
      const col = wallBrickColor(y, bandIdx, s);
      plungeMatte.boxRotY(nx * (wallR + 0.95), y + brickBandH * 0.5, Z + nz * (wallR + 0.95), segHalfW, brickBandH * 0.48, 0.95, ang, col);
      if ((bandIdx & 1) === 0) {
        const ledgeCol = lerpHex(0x4e2a1c, 0x262026, Math.min(1, (y - 12.0) / 42.0));
        plungeMatte.boxRotY(nx * (wallR - 0.30), y + 0.18, Z + nz * (wallR - 0.30), segHalfW, 0.22, 0.52, ang, ledgeCol);
        plungeGlow.boxRotY(nx * (wallR - 0.42), y - 0.04, Z + nz * (wallR - 0.42), segHalfW * 0.95, 0.08, 0.24, ang, underlitRimColor(y));
      }
    }
    // Upper corner pilaster continuing to y = 68m during plunge
    const pilStart = (s === 3 || s === 4) ? 12.0 : 35.5;
    if (pilStart < 67.5) {
      const pilH = (68.0 - pilStart) * 0.5;
      plungeMatte.boxRotY(Math.sin(cAng) * cR, pilStart + pilH, Z + Math.cos(cAng) * cR, 1.18, pilH, 1.18, cAng, 0x2a1d1c);
    }
  }

  // 2) Projecting riveted cast-iron hoop rings (铁箍) + cantilevered girder ribs all the way from y=3.4m to y=64.8m!
  const hoopYs = [3.4, 7.4, 11.4, 15.4, 19.4, 23.4, 27.4, 31.4, 35.4, 39.4, 43.4, 47.4, 51.4, 55.4, 59.4, 63.4];
  for (let hi = 0; hi < hoopYs.length; hi++) {
    const hy = hoopYs[hi];
    const rimHex = underlitRimColor(hy);
    for (let s = 0; s < sides; s++) {
      const maxY = baseMaxY(s);
      const isUpper = hy > maxY - 0.4;
      const ang = (s / sides) * Math.PI * 2;
      const nx = Math.sin(ang), nz = Math.cos(ang);
      const hoopR = wallR - 1.15;
      const mb = isUpper ? plungeMatte : mBatch(s, hy);
      const gb = isUpper ? plungeGlow : gBatch(s, hy);
      mb.boxRotY(nx * hoopR, hy, Z + nz * hoopR, segHalfW * 0.98, 0.50, 1.35, ang, LY.iron);
      mb.boxRotY(nx * (hoopR - 0.72), hy + 0.36, Z + nz * (hoopR - 0.72), segHalfW * 0.95, 0.14, 0.32, ang, LY.ironL);
      gb.boxRotY(nx * (hoopR - 0.74), hy - 0.40, Z + nz * (hoopR - 0.74), segHalfW * 0.95, 0.11, 0.34, ang, rimHex);
      if (hy >= 7.0) {
        const ribR = 18.2;
        mb.boxRotY(nx * ribR, hy - 0.18, Z + nz * ribR, 0.58, 0.46, 2.7, ang, LY.iron);
        gb.boxRotY(nx * (ribR - 1.10), hy - 0.54, Z + nz * (ribR - 1.10), 0.60, 0.12, 1.8, ang, rimHex);
      }
    }
  }

  // 3) Eight vertical flanged cast-iron smelting pipes (管道) with lit bottom rims on every flange collar!
  for (let s = 0; s < sides; s++) {
    const pAng = (s + 0.5) * (Math.PI * 2 / sides);
    const px = Math.sin(pAng) * 19.2;
    const pz = Z + Math.cos(pAng) * 19.2;
    const topY = (s === 3 || s === 4) ? 14.5 : s === 5 ? 15.0 : 36.0;
    const mb = (s === 0 || s === 7) ? southMatte : mainMatte;
    const gb = (s === 0 || s === 7) ? southGlow : mainGlow;
    mb.boxRotY(px, topY * 0.5, pz, 0.54, topY * 0.5, 0.54, pAng, 0x2a2f38);
    for (let fy = 2.4; fy < topY; fy += 2.6) {
      mb.boxRotY(px, fy, pz, 0.88, 0.24, 0.88, pAng, LY.ironL);
      gb.boxRotY(px, fy - 0.24, pz, 0.90, 0.08, 0.90, pAng, underlitRimColor(fy));
    }
    for (let fy = 5.5 + (s & 1) * 2.2; fy < topY - 2.0; fy += 4.6) {
      const mx = Math.sin(pAng) * 20.4;
      const mz = Z + Math.cos(pAng) * 20.4;
      mb.boxRotY(mx, fy, mz, 0.44, 0.44, 1.5, pAng, 0x353b46);
    }
    // Seamless plunge extension of vertical pipes up to y = 67.5m
    const uH = (67.5 - topY) * 0.5;
    plungeMatte.boxRotY(px, topY + uH, pz, 0.54, uH, 0.54, pAng, 0x2a2f38);
    for (let fy = topY + 1.4; fy < 67.0; fy += 2.6) {
      plungeMatte.boxRotY(px, fy, pz, 0.88, 0.24, 0.88, pAng, LY.ironL);
      plungeGlow.boxRotY(px, fy - 0.24, pz, 0.90, 0.09, 0.90, pAng, underlitRimColor(fy));
    }
  }

  // 4) Sixteen vertical tiers of glowing arched furnace vents (喷火的炉口) staggered across all shaft walls up to y = 62.6m!
  const allVentYs = [2.6, 6.6, 10.6, 14.6, 18.6, 22.6, 26.6, 30.6, 34.6, 38.6, 42.6, 46.6, 50.6, 54.6, 58.6, 62.6];
  for (let ti = 0; ti < allVentYs.length; ti++) {
    const my = allVentYs[ti];
    for (let k = 0; k < 4; k++) {
      const s = (k * 2 + (ti & 1)) % sides;
      const maxY = baseMaxY(s);
      const isUpper = my > maxY - 1.5;
      const ang = (s / sides) * Math.PI * 2;
      const nx = Math.sin(ang), nz = Math.cos(ang);
      const mr = wallR - 0.55;
      const mb = isUpper ? plungeMatte : mBatch(s, my);
      const gb = isUpper ? plungeGlow : gBatch(s, my);
      mb.boxRotY(nx * mr, my + 1.55, Z + nz * mr, 2.45, 0.45, 1.0, ang, LY.iron);
      mb.boxRotY(nx * mr, my - 1.35, Z + nz * mr, 2.65, 0.36, 1.45, ang, LY.stone);
      const tx = Math.cos(ang), tz = -Math.sin(ang);
      mb.boxRotY(nx * mr - tx * 2.05, my + 0.1, Z + nz * mr - tz * 2.05, 0.46, 1.48, 1.0, ang, LY.iron);
      mb.boxRotY(nx * mr + tx * 2.05, my + 0.1, Z + nz * mr + tz * 2.05, 0.46, 1.48, 1.0, ang, LY.iron);
      // Blazing furnace throat + glowing molten sill lip
      gb.boxRotY(nx * (mr + 0.10), my + 0.1, Z + nz * (mr + 0.10), 1.62, 1.22, 0.38, ang, 0xf2580a);
      gb.boxRotY(nx * (mr - 0.04), my + 0.0, Z + nz * (mr - 0.04), 1.05, 0.82, 0.28, ang, 0xffd040);
      gb.boxRotY(nx * (mr - 0.55), my - 1.08, Z + nz * (mr - 0.55), 1.85, 0.18, 0.65, ang, 0xff8218);
    }
  }

  // 5) Heavy East & West pit wall anchor brackets where the two anchor chains bolt into the shaft walls (y = 36.8m)
  for (const [sx, sz] of [[-19.8, -0.4], [19.8, 0.4]] as const) {
    mainMatte.box(sx - 1.5, 35.4, Z + sz - 1.5, sx + 1.5, 38.6, Z + sz + 1.5, LY.iron);
    mainMatte.box(sx - 1.7, 36.4, Z + sz - 0.9, sx + 1.7, 37.6, Z + sz + 0.9, LY.ironL);
    mainGlow.box(sx - 0.7, 36.6, Z + sz - 0.7, sx + 0.7, 37.4, Z + sz + 0.7, 0xff8c18);
  }

  const pitShaft = new THREE.Group();
  pitShaft.name = 'mintFurnacePitShaft';
  const mainGlowMesh = mainGlow.buildEmissive();
  (mainGlowMesh.material as THREE.MeshBasicMaterial).toneMapped = true;
  pitShaft.add(mainMatte.buildMatte(), mainGlowMesh);

  const pitShaftSouth = new THREE.Group();
  pitShaftSouth.name = 'mintFurnacePitShaftSouth';
  const southGlowMesh = southGlow.buildEmissive();
  (southGlowMesh.material as THREE.MeshBasicMaterial).toneMapped = true;
  pitShaftSouth.add(southMatte.buildMatte(), southGlowMesh);

  const pitShaftPlungeUpper = new THREE.Group();
  pitShaftPlungeUpper.name = 'mintFurnacePitShaftPlungeUpper';
  pitShaftPlungeUpper.visible = false;
  const plungeGlowMesh = plungeGlow.buildEmissive();
  (plungeGlowMesh.material as THREE.MeshBasicMaterial).toneMapped = true;
  pitShaftPlungeUpper.add(plungeMatte.buildMatte(), plungeGlowMesh);

  return { pitShaft, pitShaftSouth, pitShaftPlungeUpper };
}

/** 16x16m Suspended Casting Platform (铸台, local y=0 top deck) + continuous orthogonal molten fracture cracks + heavy cooling copper globs + 2 Anchor Chain Locks! */
function buildCastingPlatformAndLocks(): {
  group: THREE.Group;
  deckCracks: THREE.Mesh;
  deckCoolingGlobs: THREE.Group;
  locks: MintLockVisual[];
} {
  const w = new VoxWorld(0.22, true); // 0.22m crisp voxel craft for 16x16m platform -> fast build & lean tris!
  const B = makeBox(w);
  const gP = (m: number) => Math.round(m / 0.22);

  // 1) 16x16m blackened Han flagstone casting deck (x ∈ [-8, 8], z ∈ [-8, 8], top face strictly at local y = 0.00m via yTop = -1!)
  const hx = gP(8.0), hz = gP(8.0);
  B(-hx, -5, -hz, hx, -2, hz, LY.stoneD);
  paveSlateSlabs(w, -hx + 1, hx - 1, -hz + 1, hz - 1, -1, 7, 6, 0x434a54, 0x3b424c, 0x2a3038);

  // Heavy riveted cast-iron perimeter coping kerb flush with top face (y = -1 -> top at 0.00m)
  B(-hx - 1, -3, -hz - 1, -hx, -1, hz + 1, LY.ironL);
  B( hx,     -3, -hz - 1,  hx + 1, -1, hz + 1, LY.ironL);
  B(-hx - 1, -3, -hz - 1,  hx + 1, -1, -hz,    LY.ironL);
  B(-hx - 1, -3,  hz,      hx + 1, -1,  hz + 1, LY.ironL);

  // Deep cast-iron under-truss girders (y = -1.8..-0.4m) so platform reads as a heavy suspended slab
  for (const gx of [-5.8, 0.0, 5.8]) {
    B(gP(gx) - 2, -9, -hz, gP(gx) + 2, -5, hz, LY.iron);
  }
  for (const gz of [-5.8, 0.0, 5.8]) {
    B(-hx, -9, gP(gz) - 2, hx, -5, gP(gz) + 2, LY.iron);
  }
  // Subtle inlaid dark-iron center forging ring flush at yTop = -1
  B(gP(-3.2), -1, gP(-3.2), gP(3.2), -1, gP(-2.9), LY.iron);
  B(gP(-3.2), -1, gP( 2.9), gP(3.2), -1, gP( 3.2), LY.iron);
  B(gP(-3.2), -1, gP(-3.2), gP(-2.9), -1, gP(3.2), LY.iron);
  B(gP( 2.9), -1, gP(-3.2), gP( 3.2), -1, gP(3.2), LY.iron);

  // Four low corner iron braziers on outer corners (±7.0, ±7.0) framing platform edges without blocking sightlines
  for (const sx of [-7.0, 7.0]) for (const sz of [-7.0, 7.0]) {
    const bx = gP(sx), bz = gP(sz);
    B(bx - 2, 0, bz - 2, bx + 2, 2, bz + 2, LY.iron);
    B(bx - 1, 3, bz - 1, bx + 1, 4, bz + 1, LY.flame, 1);
  }

  const group = finishStageVox(w, 1.50, false);
  group.name = 'mintCastingPlatform';

  // 2) Continuous orthogonal glowing molten fracture lines along flagstone brick joints (ZERO scattered coin squares!)
  const cb = createBoxBatch();
  const addCrackOrtho = (ax: number, az: number, bx: number, bz: number, hw = 0.055) => {
    const x0 = Math.min(ax, bx) - hw, x1 = Math.max(ax, bx) + hw;
    const z0 = Math.min(az, bz) - hw, z1 = Math.max(az, bz) + hw;
    cb.box(x0, 0.008, z0, x1, 0.026, z1, 0xe8540c);
    const ci = hw * 0.45;
    cb.box(Math.min(ax, bx) - ci, 0.026, Math.min(az, bz) - ci, Math.max(ax, bx) + ci, 0.036, Math.max(az, bz) + ci, 0xffd044);
  };
  const crackPaths: ReadonlyArray<ReadonlyArray<[number, number]>> = [
    [[-0.2, -0.2], [0.8, -0.2], [0.8, -1.4], [2.2, -1.4], [2.2, -2.6]],
    [[-0.2, -0.2], [-1.4, -0.2], [-1.4, -1.6], [-2.8, -1.6]],
    [[-0.2, -0.2], [-0.2, 1.1], [-1.8, 1.1], [-1.8, 2.2], [-3.2, 2.2]],
    [[0.4, 0.2], [1.6, 0.2], [1.6, 1.5], [2.8, 1.5]],
    [[-0.6, 0.4], [-0.6, -1.2], [0.2, -1.2], [0.2, -2.4]],
  ];
  for (const path of crackPaths) {
    for (let i = 0; i < path.length - 1; i++) {
      const [x0, z0] = path[i];
      const [x1, z1] = path[i + 1];
      addCrackOrtho(x0, z0, x1, z1, i === 0 ? 0.065 : 0.048);
    }
  }
  const deckCracks = cb.buildEmissive();
  deckCracks.name = 'mintDeckCracks';
  deckCracks.visible = false;
  group.add(deckCracks);

  // Heavy viscous molten copper globs that splashed out of the fracture and cooled with dark slag crusts
  const gMatte = createBoxBatch();
  const gGlow = createBoxBatch();
  const cooledSpots: ReadonlyArray<[number, number, number, number]> = [
    [ 1.35, -0.75, 0.36, 0.28],
    [-1.95,  0.55, 0.40, 0.30],
    [ 0.55,  1.25, 0.32, 0.26],
    [-0.95, -1.35, 0.34, 0.28],
  ];
  for (const [gx, gz, rx, rz] of cooledSpots) {
    // Glowing molten underside rim + heavy dark cooled crust dome on top
    gGlow.box(gx - rx, 0.008, gz - rz, gx + rx, 0.045, gz + rz, 0xb83c0c);
    gMatte.box(gx - rx * 0.82, 0.045, gz - rz * 0.82, gx + rx * 0.82, 0.13, gz + rz * 0.82, 0x261612);
    gMatte.box(gx - rx * 0.50, 0.13, gz - rz * 0.50, gx + rx * 0.50, 0.18, gz + rz * 0.50, 0x1a100e);
  }
  const deckCoolingGlobs = new THREE.Group();
  deckCoolingGlobs.name = 'mintDeckCoolingGlobs';
  deckCoolingGlobs.visible = false;
  deckCoolingGlobs.add(gMatte.buildMatte(), gGlow.buildEmissive());
  group.add(deckCoolingGlobs);

  // 3) Two Anchor Chain Locks (West @ -6.0, East @ +6.0) with crisp SQUARE voxel ground frames & thick wall anchor chains!
  const locks: MintLockVisual[] = [];
  for (const lk of CATWALK_LOCKS) {
    const root = new THREE.Group();
    root.position.set(lk.lx, 0, lk.lz);

    const lw = new VoxWorld(0.11, true);
    const lb = makeBox(lw);
    lb(-8, 0, -8, 8, 3, 8, LY.stoneD);
    lb(-7, 3, -7, 7, 13, 7, LY.iron);
    lb(-8, 5, -8, 8, 6, 8, BZ.trim);
    lb(-8, 11, -8, 8, 12, 8, BZ.trim);
    lb(-5, 4, -8, 5, 11, 8, BZ.cut2, 1);
    lb(-8, 4, -5, 8, 11, 5, BZ.cut2, 1);
    lb(-3, 5, -8, 3, 10, 8, BZ.cut3, 1);
    lb(-8, 5, -3, 8, 10, 3, BZ.cut3, 1);
    lb(-4, 13, -2, 4, 18, 2, LY.ironL);
    lb(-2, 14, -2, 2, 16, 2, null);
    const coreMesh = finishStageVox(lw, 1.90, false);
    root.add(coreMesh);

    // Thick forged-iron anchor chain running from lock shackle (0, 1.5, 0) out & up to pit wall anchor (±13.6, +1.8, 0 -> world x = ±19.6!)
    const chB = createBoxBatch();
    const chG = createBoxBatch();
    const sx = lk.lx < 0 ? -1 : 1;
    const links = 26;
    for (let k = 0; k < links; k++) {
      const u = k / (links - 1);
      const cx = sx * (0.4 + u * 13.4);
      const cy = 1.45 + u * 0.55 - Math.sin(u * Math.PI) * 0.52;
      const horiz = (k & 1) === 0;
      const hxL = 0.36, hyL = horiz ? 0.16 : 0.28, hzL = horiz ? 0.28 : 0.16;
      chB.box(cx - hxL, cy - hyL, -hzL, cx + hxL, cy + hyL, hzL, horiz ? LY.ironL : LY.iron);
      if (k < 6) {
        chG.box(cx - 0.14, cy - 0.10, -0.10, cx + 0.14, cy + 0.10, 0.10, 0xff9a24);
      }
    }
    const chainMesh = new THREE.Group();
    chainMesh.add(chB.buildMatte(), chG.buildEmissive());
    root.add(chainMesh);

    // Crisp SQUARE pixel/voxel ground marker frame around each lock (NO smooth circles!)
    const fb = createBoxBatch();
    const rF = 1.42, barW = 0.16, yF = 0.06;
    fb.box(-rF, yF, -rF, rF, yF + 0.08, -rF + barW, 0xffd048);
    fb.box(-rF, yF,  rF - barW, rF, yF + 0.08, rF, 0xffd048);
    fb.box(-rF, yF, -rF, -rF + barW, yF + 0.08, rF, 0xffd048);
    fb.box( rF - barW, yF, -rF, rF, yF + 0.08, rF, 0xffd048);
    // Corner beacons
    for (const cx of [-rF, rF]) for (const cz of [-rF, rF]) {
      fb.box(cx - 0.16, yF, cz - 0.16, cx + 0.16, yF + 0.26, cz + 0.16, 0xfff0a0);
    }
    const frameMesh = new THREE.Group();
    frameMesh.add(fb.buildEmissive());
    root.add(frameMesh);

    const pipsGroup = new THREE.Group();
    pipsGroup.position.set(0, 2.55, 0);
    const pips: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const pm = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.28, 0.28),
        new THREE.MeshBasicMaterial({ color: 0xffd258, toneMapped: false }),
      );
      pm.position.x = (i - 1) * 0.44;
      pm.rotation.z = Math.PI / 4;
      pipsGroup.add(pm);
      pips.push(pm);
    }
    root.add(pipsGroup);

    group.add(root);
    locks.push({ root, coreMesh, chainMesh, frameMesh, pipsGroup, pips, lx: lk.lx, lz: lk.lz, x: lk.x, y: lk.y, z: lk.z });
  }

  return { group, deckCracks, deckCoolingGlobs, locks };
}

/** Giant Leaning Half-Molten Bronze Colossus Torso & Shoulders perched on the North Pit Rim (rising ~9m above deck; head crowns to ~14.5m!). */
function buildGiantColossusTorsoAndHead(): { torso: THREE.Group; head: THREE.Group } {
  // 1) Broad tilted bronze torso & lamellar armored shoulders (built with procedural voxel blocks -> massive heroic silhouette!)
  const tb = createBoxBatch();
  const tg = createBoxBatch();

  // Lower sunken waist/chest emerging from North pit rim (extends down to local y = -16.5m so it anchors solidly on the 16.5m North rim!)
  tb.box(-4.8, -16.5, -2.6, 4.8, 3.0, 2.6, BZ.dark);
  tb.box(-5.6,  2.8, -2.8, 5.6, 7.6, 2.8, BZ.body);
  // Broad bronze pauldrons (East & West giant shoulders spanning 13.6m wide!)
  tb.box(-6.8, 4.2, -3.0, -3.8, 8.8, 3.0, BZ.dark);
  tb.box( 3.8, 4.2, -3.0,  6.8, 8.8, 3.0, BZ.dark);
  tb.box(-6.5, 8.5, -2.7, -4.0, 9.4, 2.7, BZ.patina);
  tb.box( 4.0, 8.5, -2.7,  6.5, 9.4, 2.7, BZ.patina);
  // Gilded Han imperial collar & shoulder bands
  tb.box(-6.9, 6.2, -3.1, -3.7, 6.8, 3.1, BZ.trim);
  tb.box( 3.7, 6.2, -3.1,  6.9, 6.8, 3.1, BZ.trim);
  tb.box(-3.6, 7.6, -2.4,  3.6, 9.2, 2.6, BZ.lit);
  tb.box(-3.8, 7.2,  2.4,  3.8, 7.8, 2.9, BZ.trim);
  // Lamellar chest plate ribs facing South toward the warriors
  for (let y = 1.0; y <= 6.2; y += 1.3) {
    tb.box(-4.2, y, 2.6, 4.2, y + 0.75, 3.0, (Math.round(y) & 1) ? BZ.lit : BZ.body);
    tb.box(-4.2, y + 0.75, 2.6, 4.2, y + 1.05, 2.95, BZ.patina);
  }
  // Glowing half-melted fractures & molten neck seam
  tg.box(-1.8, 8.6, -1.6, 1.8, 9.5, 1.8, 0xe85a0c);
  tg.box(-0.9, 9.0, -0.9, 0.9, 9.7, 1.2, 0xffc838);
  tg.box(-2.8, 3.2, 2.85, -1.6, 6.4, 3.15, 0xf26e12);
  tg.box( 1.4, 1.6, 2.85,  2.4, 5.2, 3.15, 0xf26e12);

  const torso = new THREE.Group();
  torso.name = 'mintGiantColossusTorso';
  torso.add(tb.buildMatte(), tg.buildEmissive());

  // 2) Monumental Sculpted Han Warrior Bronze Head (~6.0m tall, ~4.6m wide! Detaches at t=12.1s & crashes into molten lake!)
  const hb = createBoxBatch();
  const hg = createBoxBatch();
  // Severed molten neck base (local y = -2.6..-1.8)
  hb.box(-1.6, -2.6, -1.5, 1.6, -1.7, 1.5, BZ.dark);
  hg.box(-1.3, -2.7, -1.2, 1.3, -2.1, 1.2, 0xf26810);
  // Jaw, cheeks, cranium (local y = -1.7..+2.0)
  hb.box(-2.0, -1.7, -1.9, 2.0, 1.8, 1.8, BZ.body);
  hb.box(-1.8, -1.5,  1.6, 1.8, 1.6, 2.1, BZ.lit);
  // Long Han square ears
  hb.box(-2.5, -0.8, -0.5, -2.0, 1.1, 0.6, BZ.dark);
  hb.box( 2.0, -0.8, -0.5,  2.5, 1.1, 0.6, BZ.dark);
  // Stern brow ridge, deep recessed eyes, strong nose bridge, stern mouth
  hb.box(-1.9,  0.65, 1.9,  1.9, 1.15, 2.4, BZ.lit);
  hb.box(-1.5,  0.10, 1.95, -0.45, 0.65, 2.15, BZ.deep);
  hb.box( 0.45, 0.10, 1.95,  1.5, 0.65, 2.15, BZ.deep);
  hb.box(-0.32, -0.45, 2.0, 0.32, 0.75, 2.55, BZ.lit);
  hb.box(-1.05, -1.15, 1.95, 1.05, -0.85, 2.18, BZ.deep);
  // Imperial Han diadem & topknot crown (local y = +1.8..+3.6)
  hb.box(-2.2, 1.7, -2.0, 2.2, 2.25, 2.1, BZ.trim);
  hb.box(-1.5, 2.25, -1.4, 1.5, 3.25, 1.4, BZ.patina);
  hb.box(-0.45, 3.15, -1.5, 0.45, 3.65, 1.5, BZ.trim);
  hb.box(-2.4, 2.55, -0.35, 2.4, 2.85, 0.35, BZ.trim); // cross hairpin
  // Glowing molten diagonal crack across forehead
  hg.box(0.55, 0.45, 2.12, 0.85, 1.85, 2.28, 0xffcc38);

  const head = new THREE.Group();
  head.name = 'mintGiantColossusHead';
  head.add(hb.buildMatte(), hg.buildEmissive());

  return { torso, head };
}

/** Sculpted voxel replica of Yan Hu's giant heavy war halberd (flung away at 14.15s & embedded in stone during the 14.5..15.5s freeze!). */
function buildThrownHalberd(): THREE.Group {
  const hb = createBoxBatch();
  const hg = createBoxBatch();
  // Long dark-lacquered haft (length ~2.9m along local Y)
  hb.box(-0.08, -1.2, -0.08, 0.08, 1.7, 0.08, 0x2a1816);
  hb.box(-0.11, -1.25, -0.11, 0.11, -1.0, 0.11, BZ.trim);
  hb.box(-0.13, 0.72, -0.13, 0.13, 0.92, 0.13, BZ.trim);
  // Broad heavy bronze-iron crescent Yue axe head
  hb.box(-0.12, 0.88, -0.18, 0.12, 1.62, 0.62, LY.iron);
  hb.box(-0.09, 0.82,  0.48, 0.09, 1.68, 0.76, LY.ironL);
  hb.box(-0.10, 1.00, -0.44, 0.10, 1.42, -0.16, 0x6e2018); // rear counterweight hook
  // Top spear spike
  hb.box(-0.07, 1.68, -0.07, 0.07, 2.18, 0.07, LY.ironL);
  // Glowing hot edge along blade
  hg.box(-0.04, 0.86, 0.72, 0.04, 1.64, 0.80, 0xff9a28);

  const g = new THREE.Group();
  g.name = 'mintThrownHalberd';
  g.visible = false;
  g.add(hb.buildMatte(), hg.buildEmissive());
  return g;
}

/** Zone 4: BRAND-NEW Permanent Phase-2 Battlefield ("地心环形熔铜炉心") centered at (0, 0, P2_MINT_OFFSET_Z)! */
function buildZone4CrucibleArena(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  const Z = P2_MINT_OFFSET_Z;

  // 1) All Walkable Decks matching P2_MINT_CRUCIBLE_LAYOUT.dryRects 1:1 — authentic blackened Han palace flagstones + firebrick walls + coping kerbs!
  for (const r of P2_MINT_CRUCIBLE_LAYOUT.dryRects) {
    const x0 = G(r.x0), x1 = G(r.x1), z0 = G(Z + r.z0), z1 = G(Z + r.z1);
    // Heated firebrick foundation plunging into molten lake + cooled slag shelf collar
    B(x0 - 1, G(-1.8), z0 - 1, x1 + 1, G(-1.2), z1 + 1, 0x261510);
    B(x0, G(-1.2), z0, x1, -2, z1, 0x723614); // heated terracotta-firebrick pit wall (matching molten.ts!)
    B(x0, -1, z0, x1, -1, z1, 0x252a32);      // crisp dark stone coping lip
    paveSlateSlabs(w, x0 + 1, x1 - 1, z0 + 1, z1 - 1, 0, 10, 8, 0x454c56, 0x3c434d, 0x2b3139);
  }

  // 2) Cast-Iron Smelting Tram Rails & Molten-Inlaid Octagonal Central Crucible Anvil Hub (flush at y = 0!)
  // Subtle bolted cast-iron bridge rails along N-S & E-W bridges
  for (const sx of [-1.8, 1.8]) {
    B(G(sx), 0, G(Z - 10.6), G(sx) + 1, 0, G(Z - 4.8), LY.ironL);
    B(G(sx), 0, G(Z + 4.8),  G(sx) + 1, 0, G(Z + 10.6), LY.ironL);
  }
  for (const sz of [-1.8, 1.8]) {
    B(G(-11.4), 0, G(Z + sz), G(-4.8), 0, G(Z + sz) + 1, LY.ironL);
    B(G( 4.8),  0, G(Z + sz), G(11.4), 0, G(Z + sz) + 1, LY.ironL);
  }
  // Central Forging Anvil Arena Floor (dark iron framing border + recessed glowing bronze channel ring + dark forged center anvil)
  B(G(-4.4), 0, G(Z - 4.4), G(4.4), 0, G(Z - 4.1), LY.iron);
  B(G(-4.4), 0, G(Z + 4.1), G(4.4), 0, G(Z + 4.4), LY.iron);
  B(G(-4.4), 0, G(Z - 4.4), G(-4.1), 0, G(Z + 4.4), LY.iron);
  B(G( 4.1), 0, G(Z - 4.4), G( 4.4), 0, G(Z + 4.4), LY.iron);
  for (const s of [-3.9, 3.9]) {
    B(G(-3.9), 0, G(Z + s), G(3.9), 0, G(Z + s), BZ.trim);
    B(G(s), 0, G(Z - 3.9), G(s), 0, G(Z + 3.9), BZ.trim);
  }
  // Subtle inlaid Han coin-ring forge relief flush at center (dark iron + warm bronze core — ZERO garish yellow patch!)
  paveIronCatwalk(w, G(-2.4), G(2.4), G(Z - 2.4), G(Z + 2.4), 0);
  B(G(-0.7), 0, G(Z - 0.7), G(0.7), 0, G(Z + 0.7), BZ.baked);
  B(G(-0.35), 0, G(Z - 0.35), G(0.35), 0, G(Z + 0.35), BZ.cut2, 1);

  // 3) Floating Dark-Charcoal Slag Rafts inside the 4 Molten Caldera Quadrants (authentic molten.ts craft!)
  const slagRafts: ReadonlyArray<readonly [number, number, number, number]> = [
    [-7.4, -7.0, 2.2, 1.8], [-5.8, -8.8, 1.5, 1.3],
    [ 7.2, -6.8, 2.1, 1.9], [ 8.8, -8.6, 1.4, 1.5],
    [-7.2,  7.2, 2.3, 1.7], [-8.8,  5.6, 1.4, 1.4],
    [ 7.4,  7.0, 2.0, 1.8], [ 5.8,  8.6, 1.5, 1.2],
  ];
  for (const [rx, rz, rw, rd] of slagRafts) {
    const x0 = G(rx - rw * 0.5), x1 = G(rx + rw * 0.5), z0 = G(Z + rz - rd * 0.5), z1 = G(Z + rz + rd * 0.5);
    B(x0, G(-1.62), z0, x1, G(-1.55), z1, 0x6c280a);
    B(x0 + 1, G(-1.52), z0 + 1, x1 - 1, G(-1.34), z1 - 1, 0x241510);
    B(x0 + 3, G(-1.32), z0 + 2, x1 - 2, G(-1.20), z1 - 3, 0x1a100d);
  }

  // 4) Four Monumental Corner Stepped Brick Blast-Furnace Towers (matching solids[0..3] 1:1!)
  const corners: ReadonlyArray<{ x: number; z: number; face: 's' | 'n' | 'e' | 'w' }> = [
    { x: -13.6, z: -12.2, face: 'e' },
    { x:  13.6, z: -12.2, face: 'w' },
    { x: -13.6, z:  12.2, face: 'e' },
    { x:  13.6, z:  12.2, face: 'w' },
  ];
  for (const cn of corners) {
    addBlastFurnaceTower(B, G(cn.x), 0, G(Z + cn.z), 8, 36, cn.face, true);
  }

  // 5) Hand-Sculpted Fallen Imperial Bronze Colossus Head (East-North rim, solids[4]) with Han Crown, Face Relief & Molten Neck Seep!
  {
    const hx = G(5.2), hz = G(Z - 14.0);
    // Molten copper pool oozing out of the severed neck across the flagstones
    B(hx - 12, 0, hz + 5, hx + 10, 0, hz + 12, LY.copperD);
    B(hx - 8,  0, hz + 6, hx + 6,  0, hz + 10, BZ.cut1, 1);
    B(hx - 4,  0, hz + 7, hx + 2,  0, hz + 9,  BZ.cut2, 1);
    // Jaw, cheeks, recessed eye sockets, strong Han nose bridge, ears & imperial diadem crown!
    B(hx - 9, 1, hz - 8, hx + 9, 15, hz + 7, BZ.dark);
    B(hx - 8, 2, hz - 7, hx + 8, 16, hz + 6, BZ.body);
    B(hx - 7, 16, hz - 6, hx + 7, 19, hz + 5, BZ.lit);
    // Imperial crown diadem & gilded headband
    B(hx - 9, 14, hz - 8, hx + 9, 15, hz + 7, BZ.trim);
    B(hx - 5, 19, hz - 4, hx + 5, 22, hz + 3, BZ.patina);
    B(hx - 3, 21, hz - 2, hx + 3, 23, hz + 1, BZ.trim);
    // Carved facial features facing South toward the anvil arena!
    B(hx - 6, 10, hz + 7, hx - 2, 12, hz + 7, BZ.deep); // left eye recess
    B(hx + 2, 10, hz + 7, hx + 6, 12, hz + 7, BZ.deep); // right eye recess
    B(hx - 1, 6,  hz + 7, hx + 1, 12, hz + 8, BZ.lit);  // nose bridge
    B(hx - 4, 3,  hz + 7, hx + 4, 4,  hz + 7, BZ.deep); // stern mouth line
    // Glowing diagonal lightning/halberd crack down the forehead
    B(hx + 2, 11, hz + 7, hx + 3, 18, hz + 7, BZ.cut3, 1);
  }

  // 6) Hand-Sculpted Fallen Bronze Colossus 5-Finger Open Palm (West-North rim, solids[5])!
  {
    const px = G(-5.4), pz = G(Z - 13.8);
    B(px - 11, 1, pz - 6, px + 11, 4, pz + 4, BZ.dark);
    B(px - 10, 4, pz - 5, px + 10, 5, pz + 3, BZ.body);
    B(px - 7,  5, pz - 3, px + 7,  5, pz + 1, BZ.patina);
    // 5 articulated sculpted bronze fingers with knuckle bands & tips curling slightly upward
    for (let fi = 0; fi < 5; fi++) {
      const fx = px - 9 + fi * 4;
      const flen = fi === 0 ? 6 : (fi === 2 ? 10 : 8);
      B(fx, 1, pz + 4, fx + 2, 4, pz + 4 + flen, BZ.body);
      B(fx, 4, pz + 4, fx + 2, 5, pz + 4 + flen - 2, BZ.lit);
      B(fx, 2, pz + 4 + Math.floor(flen * 0.5), fx + 2, 5, pz + 4 + Math.floor(flen * 0.5), BZ.dark);
      B(fx, 3, pz + 4 + flen - 1, fx + 2, 5, pz + 4 + flen, BZ.trim);
    }
  }

  // 7) Outer East/West Smelting Kiln Bollards (matching solids[6..7]) + Authentic Foundry Props on Outer Rim!
  for (const sx of [-15.4, 15.4]) {
    addBlastFurnaceTower(B, G(sx), 0, G(Z), 5, 16, sx < 0 ? 'e' : 'w', false);
    addIngotStack(B, G(sx * 0.92), 1, G(Z - 4.6), 3);
    addSlagHeap(B, G(sx * 0.94), 1, G(Z + 4.8), 6, 5);
  }
  // Iron fire basins framing the 4 bridge entrances & blazing North rim backdrop (well clear of fighting paths!)
  for (const [bx, bz] of [[-10.2, -13.6], [10.2, -13.6], [-10.2, 13.6], [10.2, 13.6], [-2.8, -13.4], [2.2, -13.4]] as const) {
    addIronBrazier(B, G(bx), 1, G(Z + bz), 5);
  }
  addQianfanRack(B, G(-6.8), 1, G(Z + 13.6));
  addQianfanRack(B, G( 6.8), 1, G(Z + 13.6));

  const g = finishStageVox(w, 1.55, false);
  g.name = 'mintZone4CrucibleArena';
  return g;
}

/** North Distant Foundry Horizon behind Zone-4 Crucible (at z = Z - 29..-35 = +103..+109; shown ONLY at t >= 18.6s after Zone-3 bridge clears, so it NEVER blocks the Zone-3 truss slide at z = 100.8!). */
function buildNorthDistantCity(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);
  const Z = P2_MINT_OFFSET_Z;
  const northFurnaces: ReadonlyArray<readonly [number, number, number]> = [
    [-25.0, -29.0, 44],
    [-11.5, -33.0, 50],
    [  0.0, -35.0, 54],
    [ 11.5, -33.0, 50],
    [ 25.0, -29.0, 44],
  ];
  for (let i = 0; i < northFurnaces.length; i++) {
    const [cx, cz, h] = northFurnaces[i];
    if (i % 2 === 0) addBlastFurnaceTower(B, G(cx), G(-2.0), G(Z + cz), 9, h, 's', true);
    else addLuoyangQueTower(B, G(cx), G(-2.0), G(Z + cz), h, cx < 0 ? -1 : 1);
  }
  for (const [x0, x1] of [[-32, -16], [-7, 7], [16, 32]] as const) {
    B(G(x0), G(-2.0), G(Z - 35.0), G(x1), G(2.6), G(Z - 33.4), LY.earthD);
    B(G(x0), G(2.6), G(Z - 35.2), G(x1), G(3.1), G(Z - 33.2), LY.tileD);
  }
  const g = finishStageVox(w, 1.50, false);
  g.name = 'mintNorthDistantCity';
  return g;
}

export function buildContinuousMintChaseWorld(): ContinuousMintWorld {
  const root = new THREE.Group();
  root.name = 'mintContinuousChaseWorld';
  root.visible = false;

  const { pitShaft, pitShaftSouth, pitShaftPlungeUpper } = buildFurnacePitShaft();
  const { group: castingPlatform, deckCracks, deckCoolingGlobs, locks } = buildCastingPlatformAndLocks();
  castingPlatform.position.set(0, PLAT_START_Y, P2_MINT_OFFSET_Z);
  const { torso: colossusTorso, head: colossusHead } = buildGiantColossusTorsoAndHead();
  colossusTorso.position.set(0.0, PLAT_START_Y - 1.5, P2_MINT_OFFSET_Z - 12.2);
  colossusTorso.rotation.set(0.14, 0.08, -0.16);
  colossusHead.position.set(0.5, PLAT_START_Y + 11.4, P2_MINT_OFFSET_Z - 11.2);
  colossusHead.rotation.set(0.18, 0.06, -0.18);

  const thrownHalberd = buildThrownHalberd();
  const zone4Crucible = buildZone4CrucibleArena();
  const northDistantCity = buildNorthDistantCity();
  northDistantCity.visible = false; // Pit bottom is 35m deep inside the encircling pit shaft — NEVER show open city horizon!
  const { mesh: moltenLakeMesh, mat: moltenLakeMat, crustGroup: moltenCrustGroup, impactWaveMesh, headSplashMesh } = buildMoltenLake();

  const crucibleLight = new THREE.PointLight(0xff9438, 0, 46, 1.35);
  crucibleLight.position.set(0, 6.2, P2_MINT_OFFSET_Z);

  root.add(
    pitShaft, pitShaftSouth, pitShaftPlungeUpper, castingPlatform, colossusTorso, colossusHead, thrownHalberd,
    zone4Crucible, northDistantCity,
    moltenLakeMesh, moltenCrustGroup, impactWaveMesh, headSplashMesh,
    crucibleLight,
  );

  return {
    root,
    pitShaft,
    pitShaftSouth,
    pitShaftPlungeUpper,
    castingPlatform,
    deckCracks,
    deckCoolingGlobs,
    colossusTorso,
    colossusHead,
    thrownHalberd,
    zone4Crucible,
    northDistantCity,
    locks,
    moltenLakeMat,
    moltenLakeMesh,
    moltenCrustGroup,
    impactWaveMesh,
    headSplashMesh,
    crucibleLight,
    dispose() {
      disposeTree(root);
      root.parent?.remove(root);
    },
  };
}
