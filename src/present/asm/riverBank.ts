// Natural river voxel banks, wall-piercing outer extensions, river props, and shoreline SDF builder (W1 Step B).
// All solid geometry (banks, steps, reeds, rocks, driftwood, wall end-piers, bridge pilings) uses strict axis-aligned voxels
// with zero diagonal staircases and zero per-voxel random speckles.
import * as THREE from 'three';
import { CELL } from '../bestiary/kit';
import { M } from '../scenes/props';
import { plot, tone } from '../scenes/flora';
import type { Ctx } from '../scenes/stage';
import { wallHOf, type ArenaPlan } from './arena';
import type { ShapePlan } from './roomShape';
import { createNaturalWaterSurface } from '../look/waterNatural';
import {
  NATURAL_WATER_Y,
  findNaturalRiverSpan,
  planBankSegments,
  type BankSegment,
  type RiverObstacle,
  type RiverSpan,
} from './riverBankLogic';

export type RiverBoxFn = (
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  col: number | null,
) => void;

export interface NaturalRiverData {
  span: RiverSpan;
  northSegs: BankSegment[];
  southSegs: BankSegment[];
  obstacles: RiverObstacle[];
  shoreTex: THREE.DataTexture;
  /** (x0, z0, invW, invD) mapping world XZ into shoreTex UV [0..1]. */
  shoreRect: THREE.Vector4;
}

/** Pure-JSON payload serialized into pre-baked WeChat/Steam `.bin` stage packs via `stageEffect`. */
export interface SerializedNaturalRiver {
  span: RiverSpan;
  northSegs: BankSegment[];
  southSegs: BankSegment[];
  obstacles: RiverObstacle[];
  slumpWorldX: number;
}

const BANK_PAL = {
  /** Dry village-earth bank lip matching hj_village warm loess. */
  lip: 0x867050,
  lipDamp: 0x725d40,
  /** Upper cut-bank earth stepping down toward waterline. */
  cut: 0x5c4932,
  /** Upper wide mud step (Step 1, top at y = -4 = -0.21m, right at lapping waterline). */
  step1Top: 0x4d3d29,
  step1Side: 0x3b2e1f,
  /** Lower submerged earth shelf (Step 2, top at y = -7 = -0.42m, visible beneath shallow translucent water). */
  step2Top: 0x2c2318,
  step2Side: 0x211a12,
  /** Outer extended bank dry grass & earth verge. */
  grass: 0x766c44,
  grassD: 0x645b38,
  /** Wall end-pier stone plinth & rammed earth. */
  stoneD: 0x625a4e,
  stone: 0x7e7464,
  stoneL: 0x988e7c,
  earthWall: 0xa4885e,
  earthSeam: 0x8a704c,
  cap: 0xb2a48a,
  /** Bridge piling dark wet timber. */
  pile: 0x302218,
  pileWet: 0x221710,
  /** Exposed small river rocks (dark wet stone + mossy cap). */
  rockWet: 0x3a3d3c,
  rockTop: 0x5d615c,
  rockMoss: 0x4e5d3c,
  /** Driftwood weathered timber. */
  driftD: 0x3c2c1e,
  drift: 0x54402c,
  driftL: 0x6e563e,
  /** Reeds & cattails. */
  reedD: 0x4f5c2e,
  reed: 0x6a763a,
  reedL: 0x8a8c4a,
  cattail: 0x4c3622,
};

/** Build a single voxel reed clump grounded into the bank mud step (never blocks walkable ground). */
function buildReedClump(box: RiverBoxFn, cx: number, cz: number, seed: number, maxH: number) {
  const stalks: ReadonlyArray<readonly [number, number, number, boolean]> = [
    [-5, -1, maxH - 3, false],
    [-4,  1, maxH - 1, false],
    [-2,  0, maxH,     true],
    [-1, -2, maxH - 3, false],
    [ 0,  1, maxH - 2, false],
    [ 1,  0, maxH - 1, true],
    [ 3, -1, maxH - 4, false],
    [ 4,  1, maxH - 2, true],
    [ 5,  0, maxH - 5, false],
  ];
  // Small dark mud hummock root at the waterline so reeds sit organically on the earth step
  box(cx - 6, -7, cz - 3, cx + 6, -4, cz + 3, BANK_PAL.step1Top);
  for (let i = 0; i < stalks.length; i++) {
    const [dx, dz, hRaw, hasHead] = stalks[i];
    const h = Math.max(6, hRaw - ((seed + i * 3) % 3));
    const col = i % 3 === 0 ? BANK_PAL.reedD : i % 3 === 1 ? BANK_PAL.reed : BANK_PAL.reedL;
    const x = cx + dx;
    const z = cz + dz;
    box(x, -4, z, x, -4 + Math.min(4, h), z, BANK_PAL.reedD);
    box(x, 0, z, x, h - 1, z, col);
    if (hasHead && h >= 9) {
      box(x, h - 3, z, x, h - 1, z, BANK_PAL.cattail);
    }
  }
}

/** Build a small exposed river rock: width <= 0.42 m (6 cells <= 0.45 m), top at y = -3 (-0.14 m, 0.11 m <= 0.14 m above water). */
function buildSmallRiverRock(box: RiverBoxFn, cx: number, cz: number, hw: number, hd: number, seed: number) {
  const rx = Math.max(2, Math.min(3, hw)); // total width = 2*rx = 4..6 cells (0.28..0.42 m <= 0.45 m)
  const rz = Math.max(2, Math.min(3, hd));
  // Submerged base anchored to y = -11 (beneath opaque deep water, never looks like a skinny vertical pillar)
  box(cx - rx, -11, cz - rz, cx + rx - 1, -6, cz + rz - 1, BANK_PAL.rockWet);
  // Broad waterline shoulder (y = -5..-4)
  box(cx - rx, -5, cz - rz, cx + rx - 1, -4, cz + rz - 1, BANK_PAL.rockWet);
  // Exposed wet crown strictly capped at y = -3 (top face = -0.14 m => 0.11 m above NATURAL_WATER_Y = -0.25 m)
  const tx0 = cx - rx + 1, tx1 = cx + rx - 2;
  const tz0 = cz - rz + 1, tz1 = cz + rz - 2;
  box(tx0, -3, tz0, tx1, -3, tz1, (seed & 1) === 0 ? BANK_PAL.rockTop : BANK_PAL.rockMoss);
}

/** Build a weathered driftwood log snagged against the upstream (-X) face of a bridge piling. */
function buildSnaggedDriftwood(box: RiverBoxFn, pileX: number, pileZ: number) {
  // Main log (1.33 m = 19 cells long, 3x3 thick, resting right at waterline y = -5..-3 => top -0.14 m)
  const x0 = pileX - 18;
  const x1 = pileX;
  const z0 = pileZ - 2;
  const z1 = pileZ;
  box(x0, -5, z0, x1, -4, z1, BANK_PAL.driftD);
  box(x0 + 1, -3, z0, x1 - 1, -3, z1, BANK_PAL.drift);
  box(x0 + 4, -3, z0, x0 + 9, -3, z0, BANK_PAL.driftL);
  // Secondary snag limb wedged southward along the piling
  box(pileX - 6, -5, pileZ + 1, pileX - 2, -4, pileZ + 6, BANK_PAL.driftD);
  box(pileX - 5, -3, pileZ + 1, pileX - 3, -3, pileZ + 5, BANK_PAL.drift);
}

/** Build a slumped bank collapse notch on the north bank with tumbled earth clods sliding into shallow water. */
function buildCollapsedBank(box: RiverBoxFn, cx: number, zBase: number) {
  // Carve a 22-cell (1.54 m) wide notch 3 cells north into the lip (within 0.21 m limit!)
  box(cx - 11, -3, zBase - 3, cx + 11, 2, zBase + 3, null);
  // Recessed muddy scarp face
  box(cx - 11, -16, zBase - 4, cx + 11, -2, zBase - 3, BANK_PAL.cut);
  box(cx - 11, -1, zBase - 5, cx + 11, -1, zBase - 4, BANK_PAL.lipDamp);
  // Stepped slump shelf inside the notch
  box(cx - 10, -16, zBase - 2, cx + 10, -4, zBase + 2, BANK_PAL.step1Side);
  box(cx - 10, -4, zBase - 2, cx + 10, -4, zBase + 2, BANK_PAL.step1Top);
  // Tumbled chunky earth clods sliding down into the water (all strictly axis-aligned blocks)
  box(cx - 7, -16, zBase + 1, cx - 2, -4, zBase + 5, BANK_PAL.step1Side);
  box(cx - 7, -3, zBase + 1, cx - 3, -3, zBase + 4, BANK_PAL.cut);
  box(cx + 1, -16, zBase + 2, cx + 6, -5, zBase + 7, BANK_PAL.step2Side);
  box(cx + 1, -4, zBase + 2, cx + 5, -4, zBase + 6, BANK_PAL.step1Top);
  box(cx - 2, -16, zBase + 5, cx + 2, -6, zBase + 9, BANK_PAL.step2Top);
}

/** Build a low weathered stone-and-earth bank wing abutment where a courtyard edge meets a riverbank. */
function buildWallEndPier(box: RiverBoxFn, wx: number, wz: number, topY: number) {
  box(wx - 3, -18, wz - 3, wx + 3, -1, wz + 3, BANK_PAL.stoneD);
  box(wx - 3, 0, wz - 3, wx + 3, Math.min(4, topY), wz + 3, BANK_PAL.stone);
  if (topY > 5) {
    box(wx - 3, 5, wz - 3, wx + 3, topY - 1, wz + 3, BANK_PAL.earthWall);
    box(wx - 3, topY, wz - 3, wx + 3, topY, wz + 3, BANK_PAL.cap);
  }
}

/** Evaluate segmented shoreline lip Z (m) at world x for a bank segment list. */
function sampleSegOffsetM(segs: readonly BankSegment[], x: number): number {
  const vx = Math.round(x / CELL);
  if (!segs.length) return 0;
  if (vx <= segs[0].x0) return segs[0].offsetM;
  const last = segs[segs.length - 1];
  if (vx >= last.x1) return last.offsetM;
  // Binary search segment containing vx
  let lo = 0, hi = segs.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = segs[mid];
    if (vx < s.x0) hi = mid - 1;
    else if (vx > s.x1) lo = mid + 1;
    else return s.offsetM;
  }
  return 0;
}

/**
 * Generate a 512x64 RGBA DataTexture storing exact distance from the segmented river banks
 * (and collapsed bank notch) across the entire extended river length.
 *   R: distance to nearest bank lip / step edge (0..3.0 m -> 0..255)
 *   G: submerged shallow shelf factor (1 on submerged step, 0 in deep channel)
 *   B: cross-channel normalized coordinate (0 = north bank, 1 = south bank)
 *   A: 255
 */
function buildRiverShoreTex(
  span: RiverSpan,
  northSegs: readonly BankSegment[],
  southSegs: readonly BankSegment[],
  slumpX: number,
): { tex: THREE.DataTexture; rect: THREE.Vector4 } {
  const W = 512;
  const H = 64;
  const x0 = span.x0 - 1.0;
  const x1 = span.x1 + 1.0;
  const z0 = span.z0 - 1.0;
  const z1 = span.z1 + 1.0;
  const wM = x1 - x0;
  const dM = z1 - z0;
  const rgba = new Uint8Array(W * H * 4);
  const MAX_D = 3.0;

  // Precompute north & south waterline Z for every texel column
  const zNorth = new Float32Array(W);
  const zSouth = new Float32Array(W);
  for (let ix = 0; ix < W; ix++) {
    const wx = x0 + ((ix + 0.5) / W) * wM;
    let nOff = sampleSegOffsetM(northSegs, wx);
    // Account for the collapsed bank slump notch on north bank
    const dSlump = Math.abs(wx - slumpX);
    if (dSlump < 0.85) {
      nOff = Math.min(nOff, -0.18 * (1 - dSlump / 0.85));
    }
    const sOff = sampleSegOffsetM(southSegs, wx);
    // Waterline sits at Step 1 edge (3 cells = 0.21 m inward from dry lip)
    zNorth[ix] = span.z0 + nOff + 0.14;
    zSouth[ix] = span.z1 - sOff - 0.14;
  }

  for (let iz = 0; iz < H; iz++) {
    const wz = z0 + ((iz + 0.5) / H) * dM;
    for (let ix = 0; ix < W; ix++) {
      const zn = zNorth[ix];
      const zs = zSouth[ix];
      const dn = wz - zn;
      const ds = zs - wz;
      const shoreD = Math.max(0, Math.min(dn, ds));
      const chW = Math.max(0.5, zs - zn);
      const crossT = Math.max(0, Math.min(1, (wz - zn) / chW));
      const shelf = shoreD < 0.62 ? 1.0 - shoreD / 0.62 : 0.0;
      const k = (iz * W + ix) * 4;
      rgba[k] = Math.max(0, Math.min(255, Math.round((Math.min(shoreD, MAX_D) / MAX_D) * 255)));
      rgba[k + 1] = Math.max(0, Math.min(255, Math.round(shelf * 255)));
      rgba[k + 2] = Math.max(0, Math.min(255, Math.round(crossT * 255)));
      rgba[k + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(rgba, W, H, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return { tex, rect: new THREE.Vector4(x0, z0, 1 / wM, 1 / dM) };
}

/**
 * Build the complete voxel earth banks, wall extensions, river props, deepened bridge pilings,
 * and shoreline SDF texture for a natural-water room (W1 Step B).
 * Returns NaturalRiverData for mounting the natural water surface (W1 Step C).
 */
export function buildNaturalRiver(
  c: Ctx,
  box: RiverBoxFn,
  sp: ShapePlan,
  plan: ArenaPlan,
  seed: number,
  mountSurface?: (c: Ctx, data: NaturalRiverData) => void,
): NaturalRiverData | null {
  const span = findNaturalRiverSpan(sp);
  if (!span) return null;

  const Z0 = M(span.z0);
  const Z1 = M(span.z1) - 1;
  const XW = M(sp.box.x0);
  const XE = M(sp.box.x1) - 1;
  // Detailed voxel banks extend 20 m outside each wall; far extension 20..44 m uses lightweight flora masses
  const VOX_EXT_M = 20.0;
  const VX0 = M(sp.box.x0 - VOX_EXT_M);
  const VX1 = M(sp.box.x1 + VOX_EXT_M);
  const FX0 = M(span.x0);
  const FX1 = M(span.x1);
  const wallH = M(plan.wallH ?? wallHOf(plan.style));

  // 1) Cut earthHole across the entire extended river span so the flat outer earth plane never intersects the river
  c.earthHole?.(span.x0 - 2.0, span.z0 - 0.35, span.x1 + 2.0, span.z1 + 0.35);

  // 2) Clear east & west courtyard perimeter walls crossing the river channel + add clean low bank wing abutments
  box(XW - 9, -18, Z0 + 1, XW + 8, wallH + 14, Z1 - 1, null);
  box(XE - 8, -18, Z0 + 1, XE + 9, wallH + 14, Z1 - 1, null);
  // Low stone-and-earth bank wing abutments tucked cleanly at the 4 riverbank wall terminations
  buildWallEndPier(box, XW - 2, Z0 - 4, 10);
  buildWallEndPier(box, XW - 2, Z1 + 4, 9);
  buildWallEndPier(box, XE + 2, Z0 - 4, 10);
  buildWallEndPier(box, XE + 2, Z1 + 4, 9);

  // 3) Pack clean earthen abutments under land-side bridge approach pits (e.g. row 9 & row 14 cols 7..9)
  //    so no hollow voids or old stone kerbs sit under the approaches.
  for (const p of sp.pits) {
    if (p.kind !== 'water') continue;
    const isMain = Math.abs(p.z0 - span.z0) < 0.1 && Math.abs(p.z1 - span.z1) < 0.1 && p.x1 - p.x0 > 12;
    if (isMain) continue;
    const px0 = M(p.x0), px1 = M(p.x1) - 1, pz0 = M(p.z0), pz1 = M(p.z1) - 1;
    box(px0, -18, pz0, px1, -3, pz1, BANK_PAL.cut);
    box(px0, -2, pz0, px1, -1, pz1, BANK_PAL.lipDamp);
  }

  // 4) Clear interior channel voxels across [VX0..VX1] (preserving overhead bridge decks at y >= -2!)
  const flatSpans: Array<[number, number]> = [];
  for (const b of span.bridges) {
    flatSpans.push([M(b.x0) - 4, M(b.x1) + 4]);
  }
  // Keep wall pier mouths flush too so walls and banks meet seamlessly
  flatSpans.push([XW - 10, XW + 4], [XE - 4, XE + 10]);

  const inBridgeX = (xCell: number) => span.bridges.some(b => xCell >= M(b.x0) - 1 && xCell <= M(b.x1));
  // Clear below-bridge & open-channel cells inside [VX0..VX1]
  // Note: clear y = -18..-3 across full channel including under bridges, and clear y = -2..12 outside bridge spans
  box(VX0, -18, Z0 + 1, VX1, -3, Z1 - 1, null);
  for (const [a, b] of [
    [VX0, Math.min(VX1, ...span.bridges.map(q => M(q.x0) - 2))],
    [Math.max(VX0, ...span.bridges.map(q => M(q.x1) + 1)), VX1],
  ] as const) {
    if (b >= a) box(a, -2, Z0 + 1, b, 12, Z1 - 1, null);
  }
  // Also clear gap between north & south bridge stubs (rows 11..12) at y = -2..12
  if (span.gapEdges.length >= 2) {
    const gz0 = M(Math.min(...span.gapEdges.map(e => e.z))) + 1;
    const gz1 = M(Math.max(...span.gapEdges.map(e => e.z))) - 1;
    const gx0 = M(span.gapEdges[0].x0) - 2;
    const gx1 = M(span.gapEdges[0].x1) + 2;
    if (gz1 >= gz0) box(gx0, -2, gz0, gx1, 12, gz1, null);
  }

  // 5) Extend outer earthen ground along both banks outside East & West walls ([VX0..XW] and [XE..VX1])
  for (const [xa, xb] of [[VX0, XW - 1], [XE + 1, VX1]] as const) {
    if (xb < xa) continue;
    box(xa, -1, Z0 - 52, xb, -1, Z0, BANK_PAL.grass);
    box(xa, -1, Z0 - 16, xb, -1, Z0, BANK_PAL.lip);
    box(xa, -1, Z1, xb, -1, Z1 + 52, BANK_PAL.grass);
    box(xa, -1, Z1, xb, -1, Z1 + 16, BANK_PAL.lip);
    // Clear any stray voxels above outer riverbank corridor
    box(xa, 0, Z0 - 24, xb, 48, Z0 - 1, null);
    box(xa, 0, Z1 + 1, xb, 48, Z1 + 24, null);
  }

  // 6) Segmented two-tier earthen banks along North & South shores across [VX0..VX1]
  //    NO stone kerbs, NO pool floor, NO PAL.waterL pale line!
  const northSegs = planBankSegments(VX0, VX1, seed * 13 + 7, flatSpans);
  const southSegs = planBankSegments(VX0, VX1, seed * 29 + 19, flatSpans);

  const carveBankSeg = (seg: BankSegment, isNorth: boolean) => {
    const dir = isNorth ? 1 : -1; // +1 goes southward into water, -1 goes northward into water
    const baseZ = isNorth ? Z0 : Z1;
    const lipZ = baseZ + dir * seg.offsetCells;
    const xa = seg.x0, xb = seg.x1;

    // If bank recedes into floor (offset < 0), carve floor lip back cleanly (max 3 cells = 0.21 m)
    if (seg.offsetCells < 0) {
      const c0 = Math.min(lipZ, baseZ);
      const c1 = Math.max(lipZ, baseZ);
      box(xa, -2, c0, xb, -1, c1, null);
    } else if (seg.offsetCells > 0) {
      // Bank protrudes 1..3 cells into water: extend dry bank-lip floor cleanly
      const f0 = Math.min(baseZ, lipZ - dir);
      const f1 = Math.max(baseZ, lipZ - dir);
      box(xa, -1, f0, xb, -1, f1, BANK_PAL.lip);
    }
    // Warm damp lip strip right behind cut edge (skip bridge deck overlap so wood planks stay untouched)
    const trimZ0 = lipZ - dir * 3;
    const trimZ1 = lipZ - dir;
    if (!inBridgeX(Math.round((xa + xb) * 0.5))) {
      box(xa, -1, Math.min(trimZ0, trimZ1), xb, -1, Math.max(trimZ0, trimZ1), BANK_PAL.lipDamp);
    }
    // Solid subterranean cut-bank wall extending beneath dry lip so stepped segment joins NEVER show hairline slits!
    const back0 = lipZ - dir;
    const back1 = lipZ - dir * 3;
    box(xa, -16, Math.min(back0, back1), xb, -2, Math.max(back0, back1), BANK_PAL.cut);
    // Step 1: wide upper wet mud ledge (4 cells wide = 0.28 m, top at y = -4 = -0.21 m, right at lapping waterline)
    const s1a = lipZ;
    const s1b = lipZ + dir * 3;
    box(xa, -16, Math.min(s1a, s1b), xb, -5, Math.max(s1a, s1b), BANK_PAL.step1Side);
    box(xa, -4, Math.min(s1a, s1b), xb, -4, Math.max(s1a, s1b), BANK_PAL.step1Top);
    // Step 2: wide lower submerged earth shelf (4 cells wide = 0.28 m, top at y = -7 = -0.42 m, visible beneath shallow translucent water)
    const s2a = lipZ + dir * 4;
    const s2b = lipZ + dir * 7;
    box(xa, -16, Math.min(s2a, s2b), xb, -8, Math.max(s2a, s2b), BANK_PAL.step2Side);
    box(xa, -7, Math.min(s2a, s2b), xb, -7, Math.max(s2a, s2b), BANK_PAL.step2Top);
  };

  for (const s of northSegs) carveBankSeg(s, true);
  for (const s of southSegs) carveBankSeg(s, false);

  // 7) Far outer bank continuation (20..44 m beyond East/West walls) via lightweight flora masses (zero VoxWorld bloat!)
  const fp = plot(c.w);
  const addBankMass = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, topCol: number) => {
    if (x1 < x0 || y1 < y0 || z1 < z0) return;
    fp.masses.push({
      x0, x1, y0, y1, z0, z1, cx: 0, cz: 0,
      top: topCol, side, low: tone(side, 0.78), band: 0,
    });
  };
  for (const [xa, xb] of [[FX0, VX0 - 1], [VX1 + 1, FX1]] as const) {
    if (xb < xa) continue;
    // Narrow earthen riverbank shoulder blending cleanly into the surrounding earth plane (no boxy outer slab!)
    addBankMass(xa, -3, Z0 - 14, xb, -2, Z0 - 1, BANK_PAL.cut, BANK_PAL.lipDamp);
    addBankMass(xa, -3, Z1 + 1, xb, -2, Z1 + 14, BANK_PAL.cut, BANK_PAL.lipDamp);
    // Two-tier submerged earth steps continuing all the way to the horizon
    addBankMass(xa, -16, Z0, xb, -4, Z0 + 3, BANK_PAL.step1Side, BANK_PAL.step1Top);
    addBankMass(xa, -16, Z0 + 4, xb, -7, Z0 + 7, BANK_PAL.step2Side, BANK_PAL.step2Top);
    addBankMass(xa, -16, Z1 - 3, xb, -4, Z1, BANK_PAL.step1Side, BANK_PAL.step1Top);
    addBankMass(xa, -16, Z1 - 7, xb, -7, Z1 - 4, BANK_PAL.step2Side, BANK_PAL.step2Top);
  }

  // 8) Collapsed bank slump on North bank west of bridge (clearly visible from spawn camera!)
  const slumpWorldX = sp.box.x0 + 4.3 * 1.96; // ~ -7.74 m
  buildCollapsedBank(box, M(slumpWorldX), Z0);

  // 9) Reinforce wooden bridge pilings deep into river (-22..-3 = -1.54..-0.21 m) & collect obstacles
  const obstacles: RiverObstacle[] = [];
  let driftwoodPile: [number, number] | null = null;
  for (const b of span.bridges) {
    const bX0 = M(b.x0), bX1 = M(b.x1) - 1;
    const bZ0 = M(b.z0), bZ1 = M(b.z1) - 1;
    // Put sturdy 2x2 pilings near the river-overhanging ends of each broken stub
    const pileZs: number[] = [];
    if (b.z1 > span.z0 + 0.3 && b.z1 < span.z1 - 0.3) {
      // North stub jutting into river: put pilings near its broken south edge (bZ1 - 6) and mid-bank edge (Z0 + 6)
      pileZs.push(bZ1 - 6);
    }
    if (b.z0 > span.z0 + 0.3 && b.z0 < span.z1 - 0.3) {
      // South stub jutting into river: put pilings near its broken north edge (bZ0 + 6)
      pileZs.push(bZ0 + 6);
    }
    for (const pz of pileZs) {
      for (const px of [bX0 + 2, bX1 - 3]) {
        box(px, -22, pz - 1, px + 1, -3, pz, BANK_PAL.pile);
        box(px, -8, pz - 1, px + 1, -4, pz, BANK_PAL.pileWet);
        const wx = (px + 1) * CELL;
        const wz = pz * CELL;
        obstacles.push({ x: wx, z: wz, radius: 0.24, kind: 'pile' });
        // Choose the upstream (West) piling on the North broken stub for the snagged driftwood log (in prime camera sightline!)
        if (!driftwoodPile && px === bX0 + 2 && wz < (span.z0 + span.z1) * 0.5) {
          driftwoodPile = [px, pz];
        }
      }
    }
  }

  // 10) Driftwood snagged on the upstream (West) face of the chosen bridge piling
  if (driftwoodPile) {
    buildSnaggedDriftwood(box, driftwoodPile[0], driftwoodPile[1]);
    obstacles.push({
      x: (driftwoodPile[0] - 9) * CELL,
      z: (driftwoodPile[1] - 1) * CELL,
      radius: 0.36,
      kind: 'driftwood',
    });
  }

  // 11) Exposed small river rocks (width <= 0.42 m, top <= waterY + 0.11 m => unmistakably unstandable!)
  const midZ = (span.z0 + span.z1) * 0.5;
  const rockSpecs: ReadonlyArray<readonly [number, number, number, number]> = [
    [sp.box.x0 + 2.4 * 1.96, midZ - 1.15, 3, 2],  // West upstream rock
    [sp.box.x0 + 5.2 * 1.96, midZ + 1.25, 2, 2],  // Mid-west southern rock
    [sp.box.x0 + 11.6 * 1.96, midZ - 0.85, 3, 3], // East downstream rock
    [sp.box.x0 + 14.3 * 1.96, midZ + 1.05, 2, 2], // Far east rock near opening
    [sp.box.x0 - 3.6, midZ + 0.25, 3, 2],         // Just outside west opening
  ];
  for (let i = 0; i < rockSpecs.length; i++) {
    const [rx, rz, hw, hd] = rockSpecs[i];
    buildSmallRiverRock(box, M(rx), M(rz), hw, hd, seed + i * 11);
    obstacles.push({ x: rx, z: rz, radius: Math.max(hw, hd) * CELL * 1.15, kind: 'rock' });
  }

  // 12) Voxel reed clumps (6 inside arena across both banks + 2 outside walls, clear of bridge & gap)
  const reedSpecs: ReadonlyArray<readonly [number, boolean, number]> = [
    [sp.box.x0 + 1.8 * 1.96, true, 15],   // North-west bank
    [sp.box.x0 + 5.8 * 1.96, true, 13],   // North bank west of bridge
    [sp.box.x0 + 13.4 * 1.96, true, 15],  // North-east bank
    [sp.box.x0 + 3.0 * 1.96, false, 11],  // South-west bank (low <= 0.84 m, zero camera occlusion)
    [sp.box.x0 + 11.4 * 1.96, false, 10], // South-east bank (low <= 0.77 m)
    [sp.box.x0 + 15.1 * 1.96, false, 11], // Far south-east bank
    [sp.box.x0 - 5.2, true, 16],          // Outside west north bank
    [sp.box.x1 + 5.4, false, 12],         // Outside east south bank
  ];
  for (let i = 0; i < reedSpecs.length; i++) {
    const [rx, isNorth, maxH] = reedSpecs[i];
    const segs = isNorth ? northSegs : southSegs;
    const offM = sampleSegOffsetM(segs, rx);
    const rz = isNorth ? (span.z0 + offM + 0.14) : (span.z1 - offM - 0.14);
    buildReedClump(box, M(rx), M(rz), seed + i * 23, maxH);
  }

  // 13) Build exact shoreline distance DataTexture for the water surface shader
  const { tex: shoreTex, rect: shoreRect } = buildRiverShoreTex(span, northSegs, southSegs, slumpWorldX);
  const data: NaturalRiverData = { span, northSegs, southSegs, obstacles, shoreTex, shoreRect };

  if (mountSurface) {
    mountSurface(c, data);
  } else {
    const handle = createNaturalWaterSurface(data);
    handle.mesh.userData.stageEffect = ['naturalRiver', {
      span,
      northSegs,
      southSegs,
      obstacles,
      slumpWorldX,
    } satisfies SerializedNaturalRiver];
    c.add(handle.mesh);
  }

  return data;
}

/** Restore a live natural river surface + shoreline SDF from a pre-baked `.bin` stage pack (WeChat / Steam). */
export function mountPackedNaturalRiver(c: Ctx, ser: SerializedNaturalRiver): NaturalRiverData {
  const { tex: shoreTex, rect: shoreRect } = buildRiverShoreTex(
    ser.span,
    ser.northSegs,
    ser.southSegs,
    ser.slumpWorldX,
  );
  const data: NaturalRiverData = {
    span: ser.span,
    northSegs: ser.northSegs,
    southSegs: ser.southSegs,
    obstacles: ser.obstacles,
    shoreTex,
    shoreRect,
  };
  const handle = createNaturalWaterSurface(data);
  c.add(handle.mesh);
  return data;
}
