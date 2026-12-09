// Generalized bluestone masonry canal & pond bank builder + wall openings + recessed stone arch culvert (W3 Section 1 & 3).
// Strict voxel discipline: large orthogonal dressed bluestone ashlar blocks (zero 1-voxel diagonal staircases, zero random speckles).
// Water sits low (-0.35 m = 5 voxels below bank coping) inside sheer vertical bluestone walls with invisible deep bed.
import * as THREE from 'three';
import type { Ctx } from '../scenes/stage';
import { CELL } from '../bestiary/kit';
import { M } from '../scenes/props';
import { VoxWorld } from '../look/voxkit';
import { plot, tone } from '../scenes/flora';
import { wallHOf, type ArenaPlan } from './arena';
import type { ShapePlan } from './roomShape';
import type { Rect } from './types';
import { resolveWaterSpec, usesNaturalCanal, type RiverObstacle } from './riverBankLogic';
import { analyzeWaterBody, type WaterBodyPlan, type WaterSegment } from './waterBodyLogic';
import { createNaturalWaterBody, type NaturalWaterBodyInput } from '../look/waterNaturalBody';

export type CanalBoxFn = (
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  col: number | null,
) => void;

/** Pure-JSON payload serialized into pre-baked WeChat/Steam `.bin` stage packs via `stageEffect`. */
export type SerializedNaturalWaterBody = NaturalWaterBodyInput;

/** Pure-JSON payload serialized into pre-baked `.bin` stage packs for recessed south arch culverts (`cullNorth: false`). */
export interface SerializedCanalArchCulvert {
  x0M: number;
  x1M: number;
  wallFaceZM: number;
  wallTopY: number;
}

/** Dressed Han bluestone masonry palette (cool weathered dark blue-grey stone, high readability, darker wet courses). */
const CANAL_PAL = {
  /** Top flush coping slab at y = -1 (walkable rim). */
  coping: 0x6c737c,
  copingL: 0x7e8690,
  copingJoint: 0x454b52,
  /** Upper dry ashlar stone courses above waterline (y = -4..-2). */
  stone: 0x525962,
  stoneAlt: 0x484f58,
  mortar: 0x2c323a,
  /** Damp waterline stone course (y = -7..-5, right around -0.35 m surface). */
  wet: 0x323a42,
  wetDark: 0x242b32,
  /** Deep submerged masonry & opaque black channel floor (never visible through deep canal water). */
  sub: 0x161c22,
  bed: 0x090d12,
  /** Arch culvert dark tunnel recess & wrought-iron water gate bars. */
  voidBlack: 0x05070a,
  archStone: 0x5e656e,
  archCap: 0x747c86,
  iron: 0x26292e,
  ironL: 0x3b4048,
  /** Deepened timber / stone bridge pilings. */
  pile: 0x2d241d,
  pileWet: 0x1d1712,
};

/** Build one sheer vertical bluestone masonry canal wall face along Z (facing +X or -X). */
function buildAshlarWallZ(
  box: CanalBoxFn,
  wallX: number,
  inwardDir: -1 | 1,
  z0: number,
  z1: number,
  skipSpans: ReadonlyArray<readonly [number, number]> = [],
) {
  if (z1 < z0) return;
  const xBack = wallX - inwardDir * 2;
  const xFace = wallX;
  const xa = Math.min(xBack, xFace);
  const xb = Math.max(xBack, xFace);

  // Split [z0..z1] around any skip spans (e.g. side passages or open junctions)
  const runs: Array<[number, number]> = [[z0, z1]];
  for (const [sa, sb] of skipSpans) {
    for (let i = runs.length - 1; i >= 0; i--) {
      const [ra, rb] = runs[i];
      if (sb < ra || sa > rb) continue;
      runs.splice(i, 1);
      if (sa > ra) runs.push([ra, sa - 1]);
      if (sb < rb) runs.push([sb + 1, rb]);
    }
  }

  for (const [ra, rb] of runs) {
    if (rb < ra) continue;
    // Solid submerged & lower stone wall backing (y = -15..-2)
    box(xa, -15, ra, xb, -8, rb, CANAL_PAL.sub);
    box(xa, -7, ra, xb, -5, rb, CANAL_PAL.wet);
    box(xa, -4, ra, xb, -2, rb, CANAL_PAL.stone);
    // Crisp flush coping slab at y = -1 (3 voxels wide)
    box(xa, -1, ra, xb, -1, rb, CANAL_PAL.coping);
    box(xFace, -1, ra, xFace, -1, rb, CANAL_PAL.copingL);

    // Horizontal ashlar course mortar seams on the water-facing vertical face
    box(xFace, -5, ra, xFace, -5, rb, CANAL_PAL.wetDark);
    box(xFace, -9, ra, xFace, -9, rb, CANAL_PAL.sub);

    // Large orthogonal ashlar block rhythm (14 voxels = 0.98 m wide stones, staggered cleanly between courses)
    const blockLen = 14;
    for (let z = Math.ceil(ra / blockLen) * blockLen; z <= rb; z += blockLen) {
      box(xa, -1, z, xb, -1, z, CANAL_PAL.copingJoint);
      box(xFace, -4, z, xFace, -2, z, CANAL_PAL.mortar);
      if (((Math.floor(z / blockLen)) & 1) === 0 && z + 1 <= rb) {
        const zEnd = Math.min(rb, z + blockLen - 1);
        box(xFace, -4, z + 1, xFace, -2, zEnd, CANAL_PAL.stoneAlt);
      }
    }
    for (let z = Math.ceil((ra + 7) / blockLen) * blockLen - 7; z <= rb; z += blockLen) {
      if (z >= ra) box(xFace, -7, z, xFace, -6, z, CANAL_PAL.wetDark);
    }
  }
}

/** Build one sheer vertical bluestone masonry canal wall face along X (facing +Z or -Z). */
function buildAshlarWallX(
  box: CanalBoxFn,
  wallZ: number,
  inwardDir: -1 | 1,
  x0: number,
  x1: number,
) {
  if (x1 < x0) return;
  const zBack = wallZ - inwardDir * 2;
  const zFace = wallZ;
  const za = Math.min(zBack, zFace);
  const zb = Math.max(zBack, zFace);

  box(x0, -15, za, x1, -8, zb, CANAL_PAL.sub);
  box(x0, -7, za, x1, -5, zb, CANAL_PAL.wet);
  box(x0, -4, za, x1, -2, zb, CANAL_PAL.stone);
  box(x0, -1, za, x1, -1, zb, CANAL_PAL.coping);
  box(x0, -1, zFace, x1, -1, zFace, CANAL_PAL.copingL);
  box(x0, -5, zFace, x1, -5, zFace, CANAL_PAL.wetDark);

  const blockLen = 14;
  for (let x = Math.ceil(x0 / blockLen) * blockLen; x <= x1; x += blockLen) {
    box(x, -1, za, x, -1, zb, CANAL_PAL.copingJoint);
    box(x, -4, zFace, x, -2, zFace, CANAL_PAL.mortar);
    if (((Math.floor(x / blockLen)) & 1) === 0 && x + 1 <= x1) {
      const xEnd = Math.min(x1, x + blockLen - 1);
      box(x + 1, -4, zFace, xEnd, -2, zFace, CANAL_PAL.stoneAlt);
    }
  }
}

/** Build flanking bluestone wall piers where a canal cuts through the courtyard perimeter wall. */
function buildCanalWallPier(box: CanalBoxFn, cx: number, cz: number, topY: number) {
  box(cx - 3, -16, cz - 3, cx + 3, -2, cz + 3, CANAL_PAL.wet);
  box(cx - 3, -1, cz - 3, cx + 3, Math.min(topY, 16), cz + 3, CANAL_PAL.stone);
  box(cx - 4, Math.min(topY, 16) + 1, cz - 4, cx + 4, Math.min(topY, 16) + 2, cz + 4, CANAL_PAL.copingL);
}

/**
 * Build the recessed Han bluestone arch culvert + wrought-iron water grate mesh (`cullNorth: false`) and mount it onto `c`.
 * Registered as a serializable `stageEffect` (`canalSouthArchCulvert`) so WeChat & Steam pre-bake packs include it cleanly!
 */
export function mountPackedCanalArchCulvert(c: Ctx, ser: SerializedCanalArchCulvert): void {
  const { x0M, x1M, wallFaceZM, wallTopY } = ser;
  const X0 = M(x0M);
  const X1 = M(x1M) - 1;
  const ZF = M(wallFaceZM); // North-facing face of the south wall blocking the canal
  const midX = Math.floor((X0 + X1) * 0.5);
  const spanW = X1 - X0 + 1;
  // Arch opening spans ~70% of the canal width (bold, unmistakable from close-up & top-down!)
  const archHalf = Math.max(18, Math.min(Math.floor(spanW * 0.36), 36));
  const aX0 = midX - archHalf;
  const aX1 = midX + archHalf;
  const tunnelDepth = 20; // 1.40 m deep pitch-black tunnel recess inside the 3-row solid ruin block
  const headTopY = Math.min(wallTopY, 34); // 2.38 m — matches south ruin parapet cleanly without towering over combat view
  const archCrownY = 20; // 1.40 m tall arch opening above floor (1.75 m above -0.35 m water surface!)

  // Build the complete solid arch culvert + pitch-black interior tunnel in a dedicated VoxWorld with cullNorth: false
  const vw = new VoxWorld(CELL, true);
  const abox = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number | null) =>
    vw.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);

  const hZ0 = ZF - 1;
  const hZ1 = ZF + 4;

  // Pitch-black tunnel back wall, floor, side cheeks, and roof slab (strictly enclosed so zero orange earth leaks at corners!)
  abox(X0 - 3, -16, ZF + tunnelDepth - 1, X1 + 3, headTopY, ZF + tunnelDepth + 2, CANAL_PAL.voidBlack);
  abox(X0 - 3, -16, ZF - 1, X1 + 3, -16, ZF + tunnelDepth + 1, CANAL_PAL.voidBlack);
  abox(X0 - 4, -15, ZF - 1, aX0 - 1, headTopY, ZF + tunnelDepth + 1, CANAL_PAL.stone);
  abox(aX1 + 1, -15, ZF - 1, X1 + 4, headTopY, ZF + tunnelDepth + 1, CANAL_PAL.stone);
  // Inner tunnel dark side cheeks (visible inside the arch opening)
  abox(aX0 - 1, -15, hZ1 + 1, aX0 - 1, archCrownY + 1, ZF + tunnelDepth - 1, CANAL_PAL.voidBlack);
  abox(aX1 + 1, -15, hZ1 + 1, aX1 + 1, archCrownY + 1, ZF + tunnelDepth - 1, CANAL_PAL.voidBlack);
  // Solid dressed bluestone vault roof sealing the entire culvert top (looks clean from combat & top-down views!)
  abox(X0 - 4, archCrownY + 1, hZ0, X1 + 4, headTopY - 1, ZF + tunnelDepth + 2, CANAL_PAL.stone);
  abox(X0 - 4, headTopY, hZ0 - 1, X1 + 4, headTopY + 1, ZF + tunnelDepth + 2, CANAL_PAL.coping);
  abox(X0 - 4, headTopY + 1, hZ0 - 1, X1 + 4, headTopY + 1, hZ0 + 1, CANAL_PAL.copingL);
  // Dark underside of tunnel ceiling
  abox(aX0, archCrownY + 1, hZ1 + 1, aX1, archCrownY + 2, ZF + tunnelDepth - 1, CANAL_PAL.voidBlack);

  // Damp lower stone plinths at waterline flanking the arch
  abox(X0 - 4, -15, hZ0, aX0 - 1, -5, hZ1, CANAL_PAL.wet);
  abox(aX1 + 1, -15, hZ0, X1 + 4, -5, hZ1, CANAL_PAL.wet);
  // Subtle ashlar stone joints across the north headwall spandrel
  abox(X0 - 3, archCrownY + 5, hZ0 - 1, X1 + 3, archCrownY + 6, hZ0, CANAL_PAL.archStone);
  for (let x = X0; x <= X1; x += 14) {
    abox(x, archCrownY + 7, hZ0, x, headTopY - 1, hZ0, CANAL_PAL.mortar);
  }

  // Stepped orthogonal bluestone arch haunches (LARGE >= 8-voxel orthogonal corbel blocks — ZERO 1-voxel diagonals!)
  const step1W = 8;
  const step1Y = archCrownY - 9;
  const step2W = 16;
  const step2Y = archCrownY - 4;
  // Lower haunch corbel blocks (left & right, 8 voxels wide × 5 voxels tall)
  abox(aX0, step1Y, hZ0 - 1, aX0 + step1W - 1, archCrownY + 1, hZ1, CANAL_PAL.archStone);
  abox(aX1 - step1W + 1, step1Y, hZ0 - 1, aX1, archCrownY + 1, hZ1, CANAL_PAL.archStone);
  // Upper haunch corbel blocks (left & right, 8 voxels wide × 4 voxels tall)
  abox(aX0 + step1W, step2Y, hZ0 - 1, aX0 + step2W - 1, archCrownY + 1, hZ1, CANAL_PAL.archStone);
  abox(aX1 - step2W + 1, step2Y, hZ0 - 1, aX1 - step1W, archCrownY + 1, hZ1, CANAL_PAL.archStone);
  // Bold projecting stone keystone & arch crown lintel
  abox(aX0 + step2W - 2, archCrownY + 1, hZ0 - 2, aX1 - step2W + 2, archCrownY + 4, hZ0 + 1, CANAL_PAL.archCap);
  abox(midX - 5, archCrownY, hZ0 - 2, midX + 5, archCrownY + 5, hZ0 + 1, CANAL_PAL.copingL);

  // Flanking engaged bluestone pilasters framing the arch mouth
  for (const [px0, px1] of [[aX0 - 6, aX0 - 1], [aX1 + 1, aX1 + 6]] as const) {
    abox(px0, -15, hZ0 - 2, px1, -4, hZ0, CANAL_PAL.wetDark);
    abox(px0, -3, hZ0 - 2, px1, headTopY - 1, hZ0, CANAL_PAL.archStone);
    abox(px0 - 1, 9, hZ0 - 2, px1 + 1, 10, hZ0, CANAL_PAL.mortar);
    abox(px0 - 1, headTopY, hZ0 - 2, px1 + 1, headTopY + 1, hZ0 + 1, CANAL_PAL.copingL);
  }

  // Heavy wrought-iron portcullis water-grate bars inside arch throat (hanging down into water — crisp dark silhouette!)
  const grateZ = ZF + 4;
  abox(aX0 + 1, archCrownY - 7, grateZ, aX1 - 1, archCrownY - 6, grateZ + 1, CANAL_PAL.ironL);
  abox(aX0 + 1, 2, grateZ, aX1 - 1, 3, grateZ + 1, CANAL_PAL.iron);
  for (let x = aX0 + 8; x <= aX1 - 8; x += 8) {
    abox(x, -8, grateZ, x + 1, archCrownY, grateZ + 1, CANAL_PAL.iron);
  }

  // Build with cullNorth: false so north-facing arch stonework renders 100% solid from any camera!
  const grp = new THREE.Group();
  grp.name = 'canalSouthArchCulvert';
  const built = vw.build({ cullNorth: false, glow: 1.35 });
  for (const m of built) grp.add(m);
  vw.cells.clear();
  grp.userData.stageEffect = ['canalSouthArchCulvert', ser satisfies SerializedCanalArchCulvert];
  grp.userData.disposeNaturalWater = () => {
    for (const m of built) m.geometry?.dispose();
  };
  c.add(grp);
}

/**
 * Carve opening in main world & mount a recessed Han bluestone arch culvert (石拱涵洞) into a solid wall face
 * where a canal terminates inside the arena (e.g. ly_canal south wall at row 12). Scenery only — grid and collision untouched!
 */
export function buildCanalSouthArchCulvert(
  c: Ctx,
  clearWorldBox: CanalBoxFn,
  x0M: number,
  x1M: number,
  wallFaceZM: number,
  wallTopY: number,
) {
  const X0 = M(x0M);
  const X1 = M(x1M) - 1;
  const ZF = M(wallFaceZM);
  const tunnelDepth = 20;
  const headTopY = Math.min(wallTopY, 34);

  // 1) Carve opening cleanly out of the main world VoxWorld (baked into terrain mesh!)
  clearWorldBox(X0 - 4, -15, ZF - 2, X1 + 4, headTopY + 6, ZF + tunnelDepth + 2, null);

  // 2) Mount the cullNorth:false arch culvert mesh (registered as serializable stageEffect for WeChat/Steam .bin packs)
  mountPackedCanalArchCulvert(c, { x0M, x1M, wallFaceZM, wallTopY });
}

/**
 * Build complete bluestone masonry banks, wall openings, outer extensions, deepened stepping stones & bridge piers,
 * optional south arch culvert, and mount the generalized natural water surface for a canal/pond room.
 */
export function buildNaturalCanal(
  c: Ctx,
  box: CanalBoxFn,
  sp: ShapePlan,
  plan: ArenaPlan,
  _seed: number,
): WaterBodyPlan | null {
  if (!usesNaturalCanal(sp)) return null;
  const spec = resolveWaterSpec(sp);
  if (!spec || spec.customSurface) return null;
  const body = analyzeWaterBody(sp, spec);
  if (!body) return null;

  const wallH = M(plan.wallH ?? wallHOf(plan.style));
  const bx0 = M(sp.box.x0), bx1 = M(sp.box.x1) - 1;
  const bz0 = M(sp.box.z0), bz1 = M(sp.box.z1) - 1;

  // 1) Cut earthHole across all segments (including outer wall extensions!)
  for (const s of body.segments) {
    c.earthHole?.(s.x0 - 0.3, s.z0 - 0.3, s.x1 + 0.3, s.z1 + 0.3);
  }

  // 2) Open perimeter walls wherever the canal exits the arena + build flanking bluestone wall piers
  for (const op of body.wallOpenings) {
    const a0 = M(op.a0), a1 = M(op.a1) - 1;
    const cc = M(op.coord);
    if (op.side === 'N') {
      box(a0 + 1, -16, cc - 12, a1 - 1, wallH + 14, cc + 6, null);
      buildCanalWallPier(box, a0 - 2, cc - 2, wallH);
      buildCanalWallPier(box, a1 + 2, cc - 2, wallH);
    } else if (op.side === 'S') {
      box(a0 + 1, -16, cc - 6, a1 - 1, wallH + 14, cc + 12, null);
      buildCanalWallPier(box, a0 - 2, cc + 2, wallH);
      buildCanalWallPier(box, a1 + 2, cc + 2, wallH);
    } else if (op.side === 'W') {
      box(cc - 12, -16, a0 + 1, cc + 6, wallH + 14, a1 - 1, null);
      buildCanalWallPier(box, cc - 2, a0 - 2, wallH);
      buildCanalWallPier(box, cc - 2, a1 + 2, wallH);
    } else if (op.side === 'E') {
      box(cc - 6, -16, a0 + 1, cc + 12, wallH + 14, a1 - 1, null);
      buildCanalWallPier(box, cc + 2, a0 - 2, wallH);
      buildCanalWallPier(box, cc + 2, a1 + 2, wallH);
    }
  }

  // 3) Carve deep canal interiors (preserving overhead bridge decks at y >= -2 and stepping stones!)
  const VOX_OUTER_M = 14.0;
  const fp = plot(c.w);
  const addBankMass = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, topCol: number) => {
    if (x1 < x0 || y1 < y0 || z1 < z0) return;
    fp.masses.push({ x0, x1, y0, y1, z0, z1, cx: 0, cz: 0, top: topCol, side, low: tone(side, 0.76), band: 0 });
  };

  for (const s of body.segments) {
    const X0 = M(s.x0), X1 = M(s.x1) - 1;
    const Z0 = M(s.z0), Z1 = M(s.z1) - 1;

    if (!s.outer) {
      // Clear full deep interior channel (y = -15..-3 everywhere; clear y = -2..-1 outside bridge decks!)
      box(X0, -15, Z0, X1, -3, Z1, null);
      box(X0, -16, Z0, X1, -16, Z1, CANAL_PAL.bed);
      // Preserve overhead bridge decks at y = -2..-1 by splitting clear spans around bridges
      const clearZRuns: Array<[number, number]> = [[Z0, Z1]];
      for (const br of body.bridges) {
        if (br.x1 <= s.x0 + 0.05 || br.x0 >= s.x1 - 0.05) continue;
        const bza = M(br.z0) - 1, bzb = M(br.z1);
        for (let i = clearZRuns.length - 1; i >= 0; i--) {
          const [ra, rb] = clearZRuns[i];
          if (bzb < ra || bza > rb) continue;
          clearZRuns.splice(i, 1);
          if (bza > ra) clearZRuns.push([ra, bza - 1]);
          if (bzb < rb) clearZRuns.push([bzb + 1, rb]);
        }
      }
      for (const [ra, rb] of clearZRuns) {
        if (rb >= ra) box(X0, -2, ra, X1, -1, rb, null);
      }

      // Vertical dressed bluestone ashlar canal walls on every closed bank edge (skip bridge deck top at y=-1!)
      const bridgeZSpans: Array<[number, number]> = body.bridges
        .filter(br => br.x1 > s.x0 + 0.05 && br.x0 < s.x1 - 0.05)
        .map(br => [M(br.z0) - 1, M(br.z1)]);
      if (!s.openW) buildAshlarWallZ(box, X0, 1, Z0, Z1, bridgeZSpans);
      if (!s.openE) buildAshlarWallZ(box, X1, -1, Z0, Z1, bridgeZSpans);
      // Keep lower stone abutment beneath bridge ends (y = -15..-3)
      for (const [bza, bzb] of bridgeZSpans) {
        if (!s.openW) box(X0 - 2, -15, bza, X0, -3, bzb, CANAL_PAL.wet);
        if (!s.openE) box(X1, -15, bza, X1 + 2, -3, bzb, CANAL_PAL.wet);
      }
      if (!s.openN) buildAshlarWallX(box, Z0, 1, X0, X1);
      if (!s.openS) buildAshlarWallX(box, Z1, -1, X0, X1);
    } else {
      // Outer extension beyond arena wall: detailed bluestone walls for first 14 m, lightweight flora masses further out
      const nearZ0 = Math.max(Z0, bz0 - Math.round(VOX_OUTER_M / CELL));
      const nearZ1 = Math.min(Z1, bz1 + Math.round(VOX_OUTER_M / CELL));
      const nearX0 = Math.max(X0, bx0 - Math.round(VOX_OUTER_M / CELL));
      const nearX1 = Math.min(X1, bx1 + Math.round(VOX_OUTER_M / CELL));

      // Clear any stray outer ruins/ground voxels over the extended canal corridor!
      box(nearX0, -15, nearZ0, nearX1, 44, nearZ1, null);
      box(nearX0, -16, nearZ0, nearX1, -16, nearZ1, CANAL_PAL.bed);

      if (!s.openW) {
        buildAshlarWallZ(box, X0, 1, nearZ0, nearZ1);
        if (Z0 < nearZ0) addBankMass(X0 - 4, -15, Z0, X0, -1, nearZ0 - 1, CANAL_PAL.stone, CANAL_PAL.coping);
        if (Z1 > nearZ1) addBankMass(X0 - 4, -15, nearZ1 + 1, X0, -1, Z1, CANAL_PAL.stone, CANAL_PAL.coping);
      }
      if (!s.openE) {
        buildAshlarWallZ(box, X1, -1, nearZ0, nearZ1);
        if (Z0 < nearZ0) addBankMass(X1, -15, Z0, X1 + 4, -1, nearZ0 - 1, CANAL_PAL.stone, CANAL_PAL.coping);
        if (Z1 > nearZ1) addBankMass(X1, -15, nearZ1 + 1, X1 + 4, -1, Z1, CANAL_PAL.stone, CANAL_PAL.coping);
      }
      if (!s.openN) {
        buildAshlarWallX(box, Z0, 1, nearX0, nearX1);
        if (X0 < nearX0) addBankMass(X0, -15, Z0 - 4, nearX0 - 1, -1, Z0, CANAL_PAL.stone, CANAL_PAL.coping);
        if (X1 > nearX1) addBankMass(nearX1 + 1, -15, Z0 - 4, X1, -1, Z0, CANAL_PAL.stone, CANAL_PAL.coping);
      }
      if (!s.openS) {
        buildAshlarWallX(box, Z1, -1, nearX0, nearX1);
        if (X0 < nearX0) addBankMass(X0, -15, Z1, nearX0 - 1, -1, Z1 + 4, CANAL_PAL.stone, CANAL_PAL.coping);
        if (X1 > nearX1) addBankMass(nearX1 + 1, -15, Z1, X1, -1, Z1 + 4, CANAL_PAL.stone, CANAL_PAL.coping);
      }
    }
  }

  // 4) Collect obstacles (stepping stones & bridge pilings) & deepen their foundations to y = -16
  const obstacles: RiverObstacle[] = [];
  for (const st of body.stones) {
    const sx0 = M(st.x0) + 3, sx1 = M(st.x1) - 4;
    const sz0 = M(st.z0) + 3, sz1 = M(st.z1) - 4;
    // Deep bluestone pier rising sheer from dark canal bed up to top of stepping stone
    box(sx0, -16, sz0, sx1, -8, sz1, CANAL_PAL.sub);
    box(sx0, -7, sz0, sx1, -5, sz1, CANAL_PAL.wet);
    box(sx0, -4, sz0, sx1, -2, sz1, CANAL_PAL.stone);
    box(sx0 - 1, -1, sz0 - 1, sx1 + 1, -1, sz1 + 1, CANAL_PAL.copingL);
    const cx = (st.x0 + st.x1) * 0.5;
    const cz = (st.z0 + st.z1) * 0.5;
    const rad = Math.min(st.x1 - st.x0, st.z1 - st.z0) * 0.42;
    obstacles.push({ x: cx, z: cz, radius: rad, kind: 'pile' });
  }
  for (const b of body.bridges) {
    const bw = b.x1 - b.x0, bd = b.z1 - b.z0;
    const alongX = bw >= bd;
    if (alongX) {
      // Bridge spans E-W across a N-S canal: add two stout pilings inside the channel under its N & S edges
      const pxL = b.x0 + bw * 0.30;
      const pxR = b.x1 - bw * 0.30;
      const bzMid = (b.z0 + b.z1) * 0.5;
      for (const px of [pxL, pxR]) {
        const P = M(px), Z = M(bzMid);
        box(P - 1, -16, Z - 2, P + 1, -3, Z + 2, CANAL_PAL.pile);
        box(P - 1, -8, Z - 2, P + 1, -4, Z + 2, CANAL_PAL.pileWet);
        obstacles.push({ x: px, z: bzMid, radius: 0.28, kind: 'pile' });
      }
    } else {
      const pzN = b.z0 + bd * 0.30;
      const pzS = b.z1 - bd * 0.30;
      const bxMid = (b.x0 + b.x1) * 0.5;
      for (const pz of [pzN, pzS]) {
        const X = M(bxMid), P = M(pz);
        box(X - 2, -16, P - 1, X + 2, -3, P + 1, CANAL_PAL.pile);
        box(X - 2, -8, P - 1, X + 2, -4, P + 1, CANAL_PAL.pileWet);
        obstacles.push({ x: bxMid, z: pz, radius: 0.28, kind: 'pile' });
      }
    }
  }

  // 5) Closed-end recessed stone arch culvert metadata (voxel culvert itself is carved in postFarNaturalCanal after infill!)
  const culverts: Array<{ x0: number; x1: number; z: number; dirZ: 1 | -1 }> = [];
  const waterSegs: WaterSegment[] = body.segments.map(s => ({ ...s }));
  if (sp.fixed?.id === 'ly_canal') {
    const innerSeg = waterSegs.find(s => !s.outer && !s.openS);
    if (innerSeg) {
      culverts.push({ x0: innerSeg.x0, x1: innerSeg.x1, z: innerSeg.z1, dirZ: 1 });
      // Extend water surface 1.2 m INTO the pitch-black arch recess so zero water end-edge ever shows!
      innerSeg.z1 += 1.2;
      innerSeg.openS = true;
    }
  }

  // Recompute bounds if a culvert extended a segment
  const bounds: Rect = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const s of waterSegs) {
    bounds.x0 = Math.min(bounds.x0, s.x0);
    bounds.x1 = Math.max(bounds.x1, s.x1);
    bounds.z0 = Math.min(bounds.z0, s.z0);
    bounds.z1 = Math.max(bounds.z1, s.z1);
  }

  const surfaceInput: NaturalWaterBodyInput = {
    kind: body.kind,
    segments: waterSegs,
    bounds,
    waterY: body.waterY,
    flowSpeed: body.flowSpeed,
    preset: body.preset,
    obstacles,
    bridges: body.bridges,
    culverts,
  };

  const handle = createNaturalWaterBody(surfaceInput);
  handle.mesh.userData.stageEffect = ['naturalWaterBody', surfaceInput satisfies SerializedNaturalWaterBody];
  c.add(handle.mesh);

  return body;
}

/** Post-infill & post-far cleanup for natural canals: clears far-ring walls crossing outer canal extensions
 *  and carves closed-end recessed stone arch culverts cleanly into finished infill walls (e.g. ly_canal row 12). */
export function postFarNaturalCanal(c: Ctx, sp: ShapePlan | null | undefined, plan: ArenaPlan | undefined): void {
  if (!sp || !plan || !usesNaturalCanal(sp)) return;
  const spec = resolveWaterSpec(sp);
  if (!spec || spec.customSurface || spec.kind === 'river') return;
  const body = analyzeWaterBody(sp, spec);
  if (!body) return;

  const box: CanalBoxFn = (x0, y0, z0, x1, y1, z1, col) => c.w.box(x0, y0, z0, x1, y1, z1, col);
  const wallH = M(plan.wallH ?? wallHOf(plan.style));
  const bz0 = M(sp.box.z0), bz1 = M(sp.box.z1) - 1;
  const bx0 = M(sp.box.x0), bx1 = M(sp.box.x1) - 1;
  const VOX_OUTER_M = 14.0;

  // 1) Clear any far-ring wall/house voxels that spanned across outer canal extensions (e.g. ly_ward north outer earthWall!)
  for (const s of body.segments) {
    if (!s.outer) continue;
    const X0 = M(s.x0), X1 = M(s.x1) - 1;
    const Z0 = M(s.z0), Z1 = M(s.z1) - 1;
    const nearZ0 = Math.max(Z0, bz0 - Math.round(VOX_OUTER_M / CELL));
    const nearZ1 = Math.min(Z1, bz1 + Math.round(VOX_OUTER_M / CELL));
    const nearX0 = Math.max(X0, bx0 - Math.round(VOX_OUTER_M / CELL));
    const nearX1 = Math.min(X1, bx1 + Math.round(VOX_OUTER_M / CELL));
    // Clear full outer corridor including far earth wall (extend extra 14m past nearZ0 for far ward wall!)
    box(X0 + 1, -15, Z0, X1 - 1, 64, Z1, null);
    box(nearX0, -16, nearZ0, nearX1, -16, nearZ1, CANAL_PAL.bed);
    if (!s.openW) buildAshlarWallZ(box, X0, 1, nearZ0, nearZ1);
    if (!s.openE) buildAshlarWallZ(box, X1, -1, nearZ0, nearZ1);
    if (!s.openN) buildAshlarWallX(box, Z0, 1, nearX0, nearX1);
    if (!s.openS) buildAshlarWallX(box, Z1, -1, nearX0, nearX1);
  }

  // 2) Carve recessed south stone arch culvert into finished south wall on ly_canal (after burntInfill!)
  if (sp.fixed?.id === 'ly_canal') {
    const innerSeg = body.segments.find(s => !s.outer && !s.openS);
    if (innerSeg) {
      buildCanalSouthArchCulvert(c, box, innerSeg.x0, innerSeg.x1, innerSeg.z1, wallH);
    }
  }
}

/** Restore a live generalized natural canal/pond surface from a pre-baked `.bin` stage pack (WeChat / Steam). */
export function mountPackedNaturalWaterBody(c: Ctx, ser: SerializedNaturalWaterBody): void {
  const handle = createNaturalWaterBody(ser);
  c.add(handle.mesh);
}
