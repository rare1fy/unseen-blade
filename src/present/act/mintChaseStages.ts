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
export const CATWALK_Y = 3.80;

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

export const CATWALK_LOCKS: ReadonlyArray<{ id: 'left' | 'right'; x: number; y: number; z: number }> = [
  { id: 'left',  x: -4.2, y: CATWALK_Y, z: 28.4 },
  { id: 'right', x:  4.2, y: CATWALK_Y, z: 31.6 },
];

export interface MintLockVisual {
  root: THREE.Group;
  coreMesh: THREE.Group;
  chainMesh: THREE.Group;
  ringMesh: THREE.Mesh;
  pipsGroup: THREE.Group;
  pips: THREE.Mesh[];
  x: number;
  y: number;
  z: number;
}

export interface ContinuousMintWorld {
  root: THREE.Group;
  zone1Ramp: THREE.Group;
  zone2Catwalk: THREE.Group;
  zone3Foundry: THREE.Group;
  zone4Crucible: THREE.Group;
  northDistantCity: THREE.Group;
  locks: MintLockVisual[];
  slagWarnRings: THREE.Mesh[];
  moltenLakeMat: THREE.ShaderMaterial;
  moltenLakeMesh: THREE.Mesh;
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

/** Upgraded high-contrast Boiling Molten Copper Lake with cooled dark-charcoal slag islands & glowing molten rivers! */
function buildMoltenLake(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSurge: { value: 0.35 },
    },
    vertexShader: `
      varying vec2 vWorldXZ;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldXZ = wp.xz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      precision mediump float;
      uniform float uTime;
      uniform float uSurge;
      varying vec2 vWorldXZ;

      float h21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = h21(i);
        float b = h21(i + vec2(1.0, 0.0));
        float c = h21(i + vec2(0.0, 1.0));
        float d = h21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0;
        s += 0.54 * vnoise(p);
        s += 0.30 * vnoise(p * 2.13 + vec2(4.2, -3.1));
        s += 0.16 * vnoise(p * 4.41 + vec2(-2.7, 5.4));
        return s;
      }

      void main() {
        // Pixel-stepped voxel craft coordinates (0.28m grid) so molten channels harmonize with 0.14m voxel masonry!
        vec2 p = floor(vWorldXZ / 0.28) * 0.28;
        float t = uTime * 0.28;
        float warp = fbm(p * 0.09 + vec2(t * 0.35, -t * 0.22));
        float crust = fbm(p * 0.14 + vec2(-t * 0.25, t * 0.30) + warp * 1.45);
        float vein = abs(vnoise(p * 0.24 + vec2(t * 0.4, t * 0.18) + warp * 1.9) - 0.5) * 2.0;

        // Authentic Luoyang Mint contrast: ~45% dark cooled charcoal-basalt slag crust fissured by bright molten copper veins!
        vec3 darkSlag = vec3(0.10, 0.055, 0.042);
        vec3 warmSlag = vec3(0.24, 0.10, 0.055);
        vec3 deepMolten = vec3(0.84, 0.24, 0.03);
        vec3 brightFlow = vec3(1.00, 0.52, 0.06);
        vec3 hotGold = vec3(1.00, 0.84, 0.26);

        float heat = smoothstep(0.36, 0.68, crust) * 0.72 + (1.0 - smoothstep(0.0, 0.22, vein)) * 0.68 + uSurge * 0.12;
        heat = clamp(heat, 0.0, 1.0);
        // Quantized 5-band stepped thermal palette (reads sharp & artisanal, never blurry plastic soup!)
        float qHeat = floor(heat * 5.0 + 0.35) / 5.0;

        vec3 col = mix(darkSlag, warmSlag, smoothstep(0.0, 0.28, qHeat));
        col = mix(col, deepMolten, smoothstep(0.24, 0.56, qHeat));
        col = mix(col, brightFlow, smoothstep(0.54, 0.82, qHeat));
        col = mix(col, hotGold, smoothstep(0.82, 1.0, qHeat));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    depthWrite: true,
    toneMapped: true,
  });

  const geo = new THREE.PlaneGeometry(240, 260, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, -1.65, 92);
  mesh.name = 'mintM2MoltenLake';
  mesh.frustumCulled = false;
  return { mesh, mat };
}

/** Zone 1: Sculpted 15m Felled Han Imperial Bronze Colossus (金人) Ramp + Burnt Luoyang Palace Foundry Walls & Brick Kilns (z = +8..+24, y = 0..+3.8m) */
function buildZone1ColossusRamp(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);

  // 1) Sculpted 15m Felled Bronze Colossus Ramp (anatomical bronze armor plates, lamellar skirt, glowing molten chest cracks, gilded collar!)
  const steps = 16;
  for (let i = 0; i < steps; i++) {
    const u = i / (steps - 1);
    const z0 = G(8.0 + u * 16.0);
    const z1 = G(8.0 + (u + 1 / steps) * 16.0) + 1;
    const topY = G(u * CATWALK_Y);
    // Wider at shoulders (u=0.65..0.85), narrower at shins/waist -> reads unmistakably as a felled colossus torso!
    const hw = i < 5 ? G(2.85) : (i < 11 ? G(3.65) : G(3.25));
    const baseY = topY - 9;

    // Massive dark cast bronze body + raised lamellar armor ribs & patina panels
    B(-hw, baseY, z0, hw, topY - 1, z1, BZ.dark);
    B(-hw + 2, topY - 1, z0, hw - 2, topY, z1, (i & 1) ? BZ.body : BZ.lit);
    // Armor rib plates & gilded imperial bronze trim along outer shoulders/flanks
    B(-hw - 1, topY - 3, z0, -hw + 2, topY + 2, z1, i % 3 === 0 ? BZ.trim : BZ.patina);
    B( hw - 2, topY - 3, z0,  hw + 1, topY + 2, z1, i % 3 === 0 ? BZ.trim : BZ.patina);
    // Central Han bronze spine-seam / glowing cracked molten breastplate vein!
    B(-2, topY, z0, 2, topY, z1, (i >= 5 && i <= 11 && i % 2 === 0) ? BZ.cut2 : BZ.deep, (i >= 5 && i <= 11 && i % 2 === 0) ? 1 : 0);
    // Severed iron shackles draped across shins & chest
    if (i === 4 || i === 10) {
      B(-hw - 2, topY + 1, z0, -hw + 4, topY + 2, z0 + 1, LY.ironL);
      B( hw - 4, topY + 1, z0,  hw + 2, topY + 2, z0 + 1, LY.ironL);
    }
  }

  // Sculpted giant bronze pauldrons flanking the upper shoulders (z = 19..22, outside hero path!)
  for (const s of [-1, 1] as const) {
    const px = s * G(4.8), py = G(2.9), pz = G(20.2);
    B(px - 6, py - 8, pz - 8, px + 6, py + 5, pz + 8, BZ.dark);
    B(px - 5, py + 5, pz - 6, px + 5, py + 8, pz + 6, BZ.patina);
    B(px - 6, py + 2, pz - 7, px + 6, py + 3, pz + 7, BZ.trim);
  }

  // 2) Authentic Luoyang Burnt Palace Foundry Walls flanking East & West (±7.5m) + Twin Brick Blast Furnaces + Timber Crane Gantries!
  addBurntPalaceWallZ(B, G(-7.6), 1, G(8.5), G(23.5), G(-1.5), G(7.2), 11);
  addBurntPalaceWallZ(B, G( 7.6), -1, G(8.5), G(23.5), G(-1.5), G(7.2), 23);

  addBlastFurnaceTower(B, G(-10.8), G(-1.2), G(13.2), 7, 34, 'e', true);
  addBlastFurnaceTower(B, G( 10.8), G(-1.2), G(13.2), 7, 34, 'w', true);
  addBlastFurnaceTower(B, G(-11.2), G(0.4), G(21.4), 7, 38, 'e', true);
  addBlastFurnaceTower(B, G( 11.2), G(0.4), G(21.4), 7, 38, 'w', true);

  // Overhead hoisting gantry framing lower colossus ascent (z = 14.5 ONLY; z = 21.8 kept OPEN overhead so Zone 2 tactical Free-Control camera has 100% clear sightline!)
  addCraneGantry(B, G(-6.4), G(6.4), G(14.5), G(0.5), G(7.6), false);
  addIronBrazier(B, G(-5.4), G(0.6), G(10.5), 5);
  addIronBrazier(B, G( 5.4), G(0.6), G(10.5), 5);
  addIngotStack(B, G(-5.6), G(1.4), G(16.8), 3);
  addIngotStack(B, G( 5.6), G(1.4), G(16.8), 3);

  const g = finishStageVox(w, 1.50, false);
  g.name = 'mintZone1ColossusRamp';
  return g;
}

/** Zone 2: Riveted Cast-Iron Upper Smelting Catwalk + Bellows Sheds + Crane Winches + 2 Bronze Anchor-Chain Locks (z = +23.5..+38.5, y = +3.8m) */
function buildZone2CatwalkAndLocks(): { group: THREE.Group; locks: MintLockVisual[]; slagWarnRings: THREE.Mesh[] } {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);

  const yTop = G(CATWALK_Y);
  // 1) Heavy riveted cast-iron deck with bolted plate grid & supporting brick piers plunging into molten lake!
  B(G(-7.5), yTop - 6, G(23.5), G(7.5), yTop - 1, G(38.5), LY.iron);
  paveIronCatwalk(w, G(-7.2), G(7.2), G(23.8), G(38.2), yTop);
  // Dark coping rail & molten-heated side girders along West & East edges
  B(G(-7.6), yTop - 3, G(23.5), G(-7.2), yTop + 3, G(38.5), LY.ironL);
  B(G( 7.2), yTop - 3, G(23.5), G( 7.6), yTop + 3, G(38.5), LY.ironL);
  B(G(-7.4), yTop - 1, G(23.8), G(-7.3), yTop, G(38.2), LY.molten, 1);
  B(G( 7.3), yTop - 1, G(23.8), G( 7.4), yTop, G(38.2), LY.molten, 1);
  // Massive coursed brick viaduct piers holding up the high catwalk
  for (const px of [-6.2, 6.2]) {
    for (const pz of [25.5, 31.0, 36.8]) {
      B(G(px) - 5, G(-2.0), G(pz) - 5, G(px) + 5, yTop - 6, G(pz) + 5, LY.brick);
      for (let y = G(-1.5); y < yTop - 6; y += 3) {
        B(G(px) - 5, y, G(pz) - 5, G(px) + 5, y, G(pz) + 5, LY.brickD);
      }
      B(G(px) - 6, yTop - 7, G(pz) - 6, G(px) + 6, yTop - 6, G(pz) + 6, LY.iron);
    }
  }

  // 2) Flanking Brick Smelting Furnaces, Timber Bellows Sheds & Winch Gantries along ±10.5m (zero sightline block!)
  for (const s of [-1, 1] as const) {
    addBlastFurnaceTower(B, G(s * 11.4), yTop - 8, G(29.8), 7, 36, s < 0 ? 'e' : 'w', true);
    // Stepped cantilevered molten spout pouring glowing copper into the lake beside the catwalk
    const sp0 = Math.min(G(s * 10.2), G(s * 8.2)), sp1 = Math.max(G(s * 10.2), G(s * 8.2));
    B(sp0, yTop + 3, G(29.2), sp1, yTop + 5, G(30.4), LY.stoneD);
    B(G(s * 8.2), G(-1.6), G(29.5), G(s * 8.4), yTop + 4, G(30.1), LY.moltenL, 1);
    // Foundry props along safe outer catwalk corners (well clear of lock combat!)
    addIngotStack(B, G(s * 6.0), yTop + 1, G(25.2), 2);
    addIronBrazier(B, G(s * 6.2), yTop + 1, G(36.4), 5);
    addQianfanRack(B, G(s * 5.8), yTop + 1, G(34.2));
  }

  // Overhead heavy crane winch beam spanning South catwalk exit (z = 37.6) framing Zone 3 chain slide ahead!
  addCraneGantry(B, G(-7.4), G(7.4), G(37.6), yTop, yTop + G(5.4), false);

  const group = finishStageVox(w, 1.55, false);
  group.name = 'mintZone2Catwalk';

  // 3) Sculpted Bronze Dragon-Clamp Anchor Locks (destructible in free-control Act 2!) + Destructible Tensioned Anchor Chains!
  const locks: MintLockVisual[] = [];
  for (const lk of CATWALK_LOCKS) {
    const root = new THREE.Group();
    root.position.set(lk.x, lk.y, lk.z);

    // Ornate forged-iron & gilded bronze shackle housing (NOT a plain grey box!)
    const lw = new VoxWorld(0.11, true);
    const lb = makeBox(lw);
    lb(-8, 0, -8, 8, 3, 8, LY.stoneD);
    lb(-7, 3, -7, 7, 13, 7, LY.iron);
    lb(-8, 5, -8, 8, 6, 8, BZ.trim);
    lb(-8, 11, -8, 8, 12, 8, BZ.trim);
    // Vertical bronze dragon jaws framing the incandescent molten-gold lock core!
    lb(-5, 4, -8, 5, 11, 8, BZ.cut2, 1);
    lb(-8, 4, -5, 8, 11, 5, BZ.cut2, 1);
    lb(-3, 5, -8, 3, 10, 8, BZ.cut3, 1);
    lb(-8, 5, -3, 8, 10, 3, BZ.cut3, 1);
    // Heavy cast-iron shackle ring on top
    lb(-4, 13, -2, 4, 18, 2, LY.ironL);
    lb(-2, 14, -2, 2, 16, 2, null);

    const coreMesh = finishStageVox(lw, 1.90, false);
    root.add(coreMesh);

    // Towering red-hot forged-iron tensioned anchor chain rising diagonally up from the lock into the smoky foundry booms (physically snaps when lock breaks!)
    const cw = new VoxWorld(0.13, true);
    const cb = makeBox(cw);
    const sx = lk.x < 0 ? -1 : 1;
    for (let k = 0; k < 14; k++) {
      const cx = Math.round(sx * k * 2.6);
      const cy = 12 + k * 3;
      cb(cx - 1, cy, -1, cx + 1, cy + 2, 1, (k & 1) ? LY.ironL : BZ.cut2, (k & 1) ? 0 : 1);
      if ((k & 1) === 0) cb(cx, cy + 1, -2, cx, cy + 2, 2, BZ.cut3, 1);
    }
    const chainMesh = finishStageVox(cw, 1.75, false);
    root.add(chainMesh);

    const ringGeo = new THREE.RingGeometry(1.18, 1.52, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffc648,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.position.y = 0.17;
    root.add(ringMesh);

    const pipsGroup = new THREE.Group();
    pipsGroup.position.set(0, 2.42, 0);
    const pips: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const pm = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, 0.26, 0.26),
        new THREE.MeshBasicMaterial({ color: 0xffd258, toneMapped: false }),
      );
      pm.position.x = (i - 1) * 0.42;
      pm.rotation.z = Math.PI / 4;
      pipsGroup.add(pm);
      pips.push(pm);
    }
    root.add(pipsGroup);

    group.add(root);
    locks.push({ root, coreMesh, chainMesh, ringMesh, pipsGroup, pips, x: lk.x, y: lk.y, z: lk.z });
  }

  // 4) Diegetic Glowing Molten Slag Telegraph Warning Rings cleanly ABOVE the 3.92m riveted iron catwalk top surface!
  const slagWarnRings: THREE.Mesh[] = [];
  for (const [sx, sz] of [[-1.2, 28.8], [1.6, 31.2]] as const) {
    const wg = new THREE.RingGeometry(0.95, 1.56, 24);
    wg.rotateX(-Math.PI / 2);
    const wm = new THREE.Mesh(
      wg,
      new THREE.MeshBasicMaterial({
        color: 0xff4c12,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    wm.position.set(sx, CATWALK_Y + 0.19, sz);
    wm.visible = false;
    group.add(wm);
    slagWarnRings.push(wm);
  }

  return { group, locks, slagWarnRings };
}

/** Zone 3: Inclined Chain Slide -> Molten Cascade Chasm -> Brick Foundry Arcade & Han Palace Gate Towers -> Smashed Iron Portcullis Gate (z = +38..+122) */
function buildZone3FoundryAndChasm(): THREE.Group {
  const w = new VoxWorld(C, true);
  const B = makeBox(w);

  // 1) Inclined Forged-Iron Winch-Chain Slide Chute (z = +38..+72, y = +3.8 -> +0.8m)
  const slideSteps = 22;
  for (let i = 0; i < slideSteps; i++) {
    const u = i / (slideSteps - 1);
    const z0 = G(38.0 + u * 34.0);
    const z1 = G(38.0 + (u + 1 / slideSteps) * 34.0) + 1;
    const ty = G(CATWALK_Y * (1 - u) + 0.80 * u);
    const hw = G(2.35);
    B(-hw, ty - 5, z0, hw, ty - 1, z1, LY.iron);
    B(-hw + 1, ty, z0, hw - 1, ty, z1, (i & 1) ? 0x353942 : 0x2a2e36);
    // Glowing forged-iron twin slide rails & dark masonry side curbs
    B(-6, ty, z0, -4, ty, z1, (i & 1) ? BZ.cut2 : LY.ironL, (i & 1) ? 1 : 0);
    B( 4, ty, z0,  6, ty, z1, (i & 1) ? BZ.cut2 : LY.ironL, (i & 1) ? 1 : 0);
    B(-hw - 1, ty - 2, z0, -hw, ty + 2, z1, LY.brickD);
    B( hw,     ty - 2, z0,  hw + 1, ty + 2, z1, LY.brickD);
  }

  // Authentic Luoyang Brick Foundry Arcades & Overhead Crane Trusses framing the Chain Slide (NO plain yellow-box sticks!)
  for (let z = 43.0; z <= 70.0; z += 9.0) {
    const idx = Math.round((z - 43) / 9);
    const yApprox = G(CATWALK_Y * (1 - (z - 38) / 34) + 0.8 * ((z - 38) / 34));
    if (idx % 2 === 0) {
      addLuoyangQueTower(B, G(-7.6), G(-1.5), G(z), 42, -1);
      addLuoyangQueTower(B, G( 7.6), G(-1.5), G(z), 42,  1);
      addCraneGantry(B, G(-5.8), G(5.8), G(z), yApprox - 2, yApprox + G(4.8), idx === 2);
    } else {
      addBlastFurnaceTower(B, G(-8.8), G(-1.5), G(z), 6, 36, 'e', false);
      addBlastFurnaceTower(B, G( 8.8), G(-1.5), G(z), 6, 36, 'w', false);
    }
  }

  // 2) Molten Cascade Chasm (z = +72..+86) with roaring bronze pouring viaducts well clear at ±8.0m on East & West!
  for (const s of [-1, 1] as const) {
    addBlastFurnaceTower(B, G(s * 12.2), G(-1.8), G(79.0), 8, 46, s < 0 ? 'e' : 'w', true);
    // Massive masonry aqueduct spouts pouring dual glowing molten copper cascades down into the abyss (wide clear sightline!)
    const ax0 = Math.min(G(s * 11.0), G(s * 8.0)), ax1 = Math.max(G(s * 11.0), G(s * 8.0));
    B(ax0, G(4.8), G(77.6), ax1, G(6.0), G(80.4), LY.stoneD);
    B(ax0, G(6.0), G(77.4), ax1, G(6.3), G(80.6), LY.stone);
    B(G(s * 7.8), G(-1.8), G(78.2), G(s * 8.3), G(5.6), G(79.8), BZ.cut2, 1);
    B(G(s * 8.0), G(-1.8), G(78.6), G(s * 8.1), G(5.6), G(79.4), BZ.cut3, 1);
  }

  // 3) Lower Foundry Ashlar-Paved Truss Bridge (z = +86..+122, y = 0m) leading straight into the Annular Crucible!
  B(G(-3.6), G(-1.8), G(86.0), G(3.6), -1, G(123.5), LY.stoneD);
  paveSlateSlabs(w, G(-3.4), G(3.4), G(86.2), G(123.2), 0, 8, 7, 0x454c56, 0x3b424c, 0x292f37);
  // Firebrick-lined side walls + riveted iron kerbs + tall overhead crane trusses (y = 5.8m -> zero cam clip!) & brick kilns!
  B(G(-3.8), G(-1.5), G(86.0), G(-3.4), 2, G(123.5), LY.iron);
  B(G( 3.4), G(-1.5), G(86.0), G( 3.8), 2, G(123.5), LY.iron);
  for (let z = 90.0; z <= 97.0; z += 7.0) {
    addCraneGantry(B, G(-5.2), G(5.2), G(z), 0, G(5.8), z === 90.0);
    addIronBrazier(B, G(-3.0), 1, G(z + 3.0), 4);
    addIronBrazier(B, G( 3.0), 1, G(z + 3.0), 4);
  }
  addIronBrazier(B, G(-3.0), 1, G(106.5), 4);
  addIronBrazier(B, G( 3.0), 1, G(106.5), 4);
  addBurntPalaceWallZ(B, G(-8.4), 1, G(88.0), G(108.0), G(-1.5), G(6.8), 41);
  addBurntPalaceWallZ(B, G( 8.4), -1, G(88.0), G(108.0), G(-1.5), G(6.8), 53);

  // 4) Monumental Cleaved Brick-and-Iron Furnace Gatehouse @ z = +110.0 (twin shattered arch halves framing open sky + low rubble sill <= 0.56m!)
  const gz = G(110.0);
  addLuoyangQueTower(B, G(-5.4), 0, gz, 38, -1);
  addLuoyangQueTower(B, G( 5.4), 0, gz, 38,  1);
  // Twin cleaved jagged arch stubs cantilevered from left & right towers (center -2.4..+2.4m blown open to burning sky -> ZERO camera clip!)
  for (const s of [-1, 1] as const) {
    const lx0 = Math.min(G(s * 5.4), G(s * 2.5)), lx1 = Math.max(G(s * 5.4), G(s * 2.5));
    B(lx0, G(4.4), gz - 3, lx1, G(5.4), gz + 3, LY.brickD);
    B(lx0, G(5.4), gz - 4, lx1, G(5.8), gz + 4, LY.tileD);
    B(G(s * 3.2), G(3.5), gz - 1, G(s * 3.0), G(4.4), gz + 1, LY.ironL);
  }
  // Flush scorched gate threshold stones (hero leaps the raised glowing 0.56m hearth sill ahead at z = 121.8 -> zero foot clip at z = 110.0!)
  B(G(-3.0), 0, gz - 2, G(3.0), 0, gz + 2, LY.brickD);

  const g = finishStageVox(w, 1.50, false);
  g.name = 'mintZone3Foundry';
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

  // 8) East/West outer caldera horizon kilns (far clear at ±29m — never near the North Zone-3 bridge!)
  const ewHorizon: ReadonlyArray<readonly [number, number, number, 'e' | 'w']> = [
    [-29.0, -9.5, 40, 'e'],
    [-29.0,  9.5, 38, 'e'],
    [ 29.0, -9.5, 40, 'w'],
    [ 29.0,  9.5, 38, 'w'],
  ];
  for (let i = 0; i < ewHorizon.length; i++) {
    const [cx, cz, h, face] = ewHorizon[i];
    if (i % 2 === 0) addBlastFurnaceTower(B, G(cx), G(-2.0), G(Z + cz), 9, h, face, true);
    else addLuoyangQueTower(B, G(cx), G(-2.0), G(Z + cz), h, cx < 0 ? -1 : 1);
  }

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

  const zone1Ramp = buildZone1ColossusRamp();
  const { group: zone2Catwalk, locks, slagWarnRings } = buildZone2CatwalkAndLocks();
  const zone3Foundry = buildZone3FoundryAndChasm();
  const zone4Crucible = buildZone4CrucibleArena();
  const northDistantCity = buildNorthDistantCity();
  const { mesh: moltenLakeMesh, mat: moltenLakeMat } = buildMoltenLake();

  const crucibleLight = new THREE.PointLight(0xff9438, 0, 34, 1.4);
  crucibleLight.position.set(0, 4.2, P2_MINT_OFFSET_Z);

  root.add(zone1Ramp, zone2Catwalk, zone3Foundry, zone4Crucible, northDistantCity, moltenLakeMesh, crucibleLight);

  return {
    root,
    zone1Ramp,
    zone2Catwalk,
    zone3Foundry,
    zone4Crucible,
    northDistantCity,
    locks,
    slagWarnRings,
    moltenLakeMat,
    moltenLakeMesh,
    crucibleLight,
    dispose() {
      disposeTree(root);
      root.parent?.remove(root);
    },
  };
}
