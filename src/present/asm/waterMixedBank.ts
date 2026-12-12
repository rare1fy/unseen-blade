// Generalized W4 multi-kind natural water bank builder & Xiapi water-town integration (Section 1–4).
// Supports:
//   - Multiple water kinds within a single map (e.g. `islands`: main river + sheer bluestone side canals)
//   - Smooth canal-to-river flow & elevation transitions with orthogonal bluestone corner quoins (zero gaps/overlaps)
//   - Three outer perimeter modes:
//       * 'extend': wall-piercing river outflow with extended outer banks (e.g. `xp_ferry` N/E/S)
//       * 'flood': Xiapi surrounding floodwater sea removing outer 1-cell rims (e.g. `islands`)
//       * 'enclose': courtyard ponds cleanly capped outside perimeter edges with bluestone coping (e.g. `yard_3`)
//   - 100% orthogonal 7 cm voxels (zero diagonal stairs, zero per-voxel speckles, zero floating ice on rivers).
//   - Pure-JSON `stageEffect: ['naturalWaterBody', ...]` serialization for WeChat & Steam `.bin` pre-baking.
import { CELL } from '../bestiary/kit';
import { M } from '../scenes/props';
import { plot, tone } from '../scenes/flora';
import type { Ctx } from '../scenes/stage';
import { wallHOf, type ArenaPlan } from './arena';
import type { ShapePlan } from './roomShape';
import type { Rect } from './types';
import {
  resolveWaterSpec,
  usesMixedWater,
  type RiverObstacle,
} from './riverBankLogic';
import {
  WATER_MAP_CELL,
  analyzeWaterBody,
  type WaterBankStyle,
  type WaterBodyPlan,
  type WaterKind,
  type WaterSegment,
} from './waterBodyLogic';
import { createNaturalWaterBody, type NaturalWaterBodyInput } from '../look/waterNaturalBody';
import type { SerializedNaturalWaterBody } from './canalBank';

export type MixedBoxFn = (
  x0: number, y0: number, z0: number,
  x1: number, y1: number, z1: number,
  col: number | null,
) => void;

/** Cool winter dressed bluestone & wet Xiapi riverbank palette (strictly orthogonal large blocks). */
const MIX_PAL = {
  // Dressed bluestone masonry (canals, ponds, corner quoins)
  coping: 0x6c747e,
  copingL: 0x808994,
  copingJoint: 0x454c54,
  stone: 0x525a64,
  stoneAlt: 0x48505a,
  mortar: 0x2c333b,
  wet: 0x303942,
  wetDark: 0x222930,
  sub: 0x151c22,
  bed: 0x090e13,
  // Winter river stepped stone/earth embankment
  lip: 0x566266,
  lipDamp: 0x444f53,
  cut: 0x394044,
  step1Top: 0x343c40,
  step1Side: 0x282f33,
  step2Top: 0x1f262a,
  step2Side: 0x161c20,
  // Thin bank-hugging ice rim (strictly orthogonal blocks tucked against riverbank step, NEVER floating on river!)
  iceRim: 0x8ca8b0,
  iceRimL: 0xa4bfc8,
  // Wet river timber pilings & ferry wharf posts
  pile: 0x2d241c,
  pileWet: 0x1d1712,
  pileCap: 0x463a2e,
  // Ferry stepping-stone timber piling cluster (xp_ferry: weathered damp winter timber contrasting with grey stone bank)
  pilingSub: 0x18120d,
  pilingWet: 0x292018,
  pilingDry: 0x473a2c,
  pilingIron: 0x242c34,
  pilingTop: 0x62523f,
  pilingCore: 0x7d6c56,
  // River stepping-stone reef / pier
  reefTop: 0x687278,
  reefTopL: 0x7e888e,
  reefSide: 0x444c52,
  reefWet: 0x2a3136,
};

const EPS = 0.12;

/** Subtract a list of voxel skip spans from [a..b]. */
function subtractSpans(a: number, b: number, skips: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
  if (b < a) return [];
  const runs: Array<[number, number]> = [[a, b]];
  for (const [sa, sb] of skips) {
    for (let i = runs.length - 1; i >= 0; i--) {
      const [ra, rb] = runs[i];
      if (sb < ra || sa > rb) continue;
      runs.splice(i, 1);
      if (sa > ra) runs.push([ra, sa - 1]);
      if (sb < rb) runs.push([sb + 1, rb]);
    }
  }
  return runs;
}

/** Check if world (wx, wz) lies inside any non-outer water segment. */
function inInnerWater(innerSegs: readonly WaterSegment[], wx: number, wz: number): boolean {
  for (let i = 0; i < innerSegs.length; i++) {
    const s = innerSegs[i];
    if (wx >= s.x0 + 0.02 && wx <= s.x1 - 0.02 && wz >= s.z0 + 0.02 && wz <= s.z1 - 0.02) return true;
  }
  return false;
}

/**
 * Find voxel sub-runs along a segment edge where the outward neighbor is solid land (not water and not open outside).
 * Returns sorted [v0, v1] inclusive voxel spans.
 */
function findSolidEdgeRuns(
  seg: WaterSegment,
  side: 'N' | 'S' | 'W' | 'E',
  innerSegs: readonly WaterSegment[],
  box: Rect,
  outerMode: 'extend' | 'flood' | 'enclose',
): Array<[number, number]> {
  const isHoriz = side === 'N' || side === 'S';
  const tStartM = isHoriz ? seg.x0 : seg.z0;
  const tEndM = isHoriz ? seg.x1 : seg.z1;
  const fixedM = side === 'N' ? seg.z0 : side === 'S' ? seg.z1 : side === 'W' ? seg.x0 : seg.x1;
  const outSign = side === 'N' || side === 'W' ? -1 : 1;

  // Perimeter edges on extend/flood modes are open outflows (no inner bank wall across the mouth)
  // unless explicitly marked enclosed (e.g. xp_sluice SE canal south bank along r15)
  const isSideEnclosed =
    (side === 'N' && !!seg.encloseN)
    || (side === 'S' && !!seg.encloseS)
    || (side === 'W' && !!seg.encloseW)
    || (side === 'E' && !!seg.encloseE);
  const touchesBox =
    (side === 'N' && Math.abs(fixedM - box.z0) <= EPS)
    || (side === 'S' && Math.abs(fixedM - box.z1) <= EPS)
    || (side === 'W' && Math.abs(fixedM - box.x0) <= EPS)
    || (side === 'E' && Math.abs(fixedM - box.x1) <= EPS);
  if (touchesBox && outerMode !== 'enclose' && !isSideEnclosed) return [];

  const nCells = Math.max(1, Math.round((tEndM - tStartM) / WATER_MAP_CELL));
  const out: Array<[number, number]> = [];
  let runStartM: number | null = null;

  for (let i = 0; i <= nCells; i++) {
    const isSolid = i < nCells && (() => {
      const midM = tStartM + (i + 0.5) * WATER_MAP_CELL;
      const px = isHoriz ? midM : fixedM + outSign * 0.45;
      const pz = isHoriz ? fixedM + outSign * 0.45 : midM;
      // On outerMode === 'enclose' or explicit enclosed canal bank, outside box IS solid stone coping
      if (px < box.x0 - 0.02 || px > box.x1 + 0.02 || pz < box.z0 - 0.02 || pz > box.z1 + 0.02) {
        return outerMode === 'enclose' || isSideEnclosed;
      }
      return !inInnerWater(innerSegs, px, pz);
    })();

    if (isSolid && runStartM === null) {
      runStartM = tStartM + i * WATER_MAP_CELL;
    } else if (!isSolid && runStartM !== null) {
      const runEndM = tStartM + i * WATER_MAP_CELL;
      out.push([M(runStartM), M(runEndM) - 1]);
      runStartM = null;
    }
  }
  return out;
}

/** Build sheer vertical dressed bluestone ashlar wall along Z (facing inwardDir: +1 east / -1 west). */
function buildBluestoneWallZ(
  box: MixedBoxFn,
  wallX: number,
  inwardDir: -1 | 1,
  z0: number,
  z1: number,
  skipSpans: ReadonlyArray<readonly [number, number]> = [],
  raisedLip = false,
) {
  const xBack = wallX - inwardDir * (raisedLip ? 4 : 2);
  const xFace = wallX;
  const xa = Math.min(xBack, xFace);
  const xb = Math.max(xBack, xFace);

  for (const [ra, rb] of subtractSpans(z0, z1, skipSpans)) {
    if (rb < ra) continue;
    box(xa, -15, ra, xb, -8, rb, MIX_PAL.sub);
    box(xa, -7, ra, xb, -5, rb, MIX_PAL.wet);
    box(xa, -4, ra, xb, -2, rb, MIX_PAL.stone);
    box(xa, -1, ra, xb, -1, rb, MIX_PAL.coping);
    box(xFace, -1, ra, xFace, -1, rb, MIX_PAL.copingL);
    if (raisedLip) {
      // Crisp 1-voxel raised exterior pond kerb (strictly orthogonal, y = 0 => 0.07 m, zero camera occlusion)
      const lx0 = Math.min(xBack, wallX - inwardDir);
      const lx1 = Math.max(xBack, wallX - inwardDir);
      box(lx0, 0, ra, lx1, 0, rb, MIX_PAL.coping);
      box(wallX - inwardDir, 0, ra, wallX - inwardDir, 0, rb, MIX_PAL.copingL);
    }
    box(xFace, -5, ra, xFace, -5, rb, MIX_PAL.wetDark);
    box(xFace, -9, ra, xFace, -9, rb, MIX_PAL.sub);

    const blockLen = 14;
    for (let z = Math.ceil(ra / blockLen) * blockLen; z <= rb; z += blockLen) {
      box(xa, -1, z, xb, -1, z, MIX_PAL.copingJoint);
      if (raisedLip) box(xa, 0, z, xb, 0, z, MIX_PAL.copingJoint);
      box(xFace, -4, z, xFace, -2, z, MIX_PAL.mortar);
      if (((Math.floor(z / blockLen)) & 1) === 0 && z + 1 <= rb) {
        box(xFace, -4, z + 1, xFace, -2, Math.min(rb, z + blockLen - 1), MIX_PAL.stoneAlt);
      }
    }
    for (let z = Math.ceil((ra + 7) / blockLen) * blockLen - 7; z <= rb; z += blockLen) {
      if (z >= ra) box(xFace, -7, z, xFace, -6, z, MIX_PAL.wetDark);
    }
  }
}

/** Build sheer vertical dressed bluestone ashlar wall along X (facing inwardDir: +1 south / -1 north). */
function buildBluestoneWallX(
  box: MixedBoxFn,
  wallZ: number,
  inwardDir: -1 | 1,
  x0: number,
  x1: number,
  skipSpans: ReadonlyArray<readonly [number, number]> = [],
  raisedLip = false,
) {
  const zBack = wallZ - inwardDir * (raisedLip ? 4 : 2);
  const zFace = wallZ;
  const za = Math.min(zBack, zFace);
  const zb = Math.max(zBack, zFace);

  for (const [ra, rb] of subtractSpans(x0, x1, skipSpans)) {
    if (rb < ra) continue;
    box(ra, -15, za, rb, -8, zb, MIX_PAL.sub);
    box(ra, -7, za, rb, -5, zb, MIX_PAL.wet);
    box(ra, -4, za, rb, -2, zb, MIX_PAL.stone);
    box(ra, -1, za, rb, -1, zb, MIX_PAL.coping);
    box(ra, -1, zFace, rb, -1, zFace, MIX_PAL.copingL);
    if (raisedLip) {
      const lz0 = Math.min(zBack, wallZ - inwardDir);
      const lz1 = Math.max(zBack, wallZ - inwardDir);
      box(ra, 0, lz0, rb, 0, lz1, MIX_PAL.coping);
      box(ra, 0, wallZ - inwardDir, rb, 0, wallZ - inwardDir, MIX_PAL.copingL);
    }
    box(ra, -5, zFace, rb, -5, zFace, MIX_PAL.wetDark);
    box(ra, -9, zFace, rb, -9, zFace, MIX_PAL.sub);

    const blockLen = 14;
    for (let x = Math.ceil(ra / blockLen) * blockLen; x <= rb; x += blockLen) {
      box(x, -1, za, x, -1, zb, MIX_PAL.copingJoint);
      if (raisedLip) box(x, 0, za, x, 0, zb, MIX_PAL.copingJoint);
      box(x, -4, zFace, x, -2, zFace, MIX_PAL.mortar);
      if (((Math.floor(x / blockLen)) & 1) === 0 && x + 1 <= rb) {
        box(x + 1, -4, zFace, Math.min(rb, x + blockLen - 1), -2, zFace, MIX_PAL.stoneAlt);
      }
    }
    for (let x = Math.ceil((ra + 7) / blockLen) * blockLen - 7; x <= rb; x += blockLen) {
      if (x >= ra) box(x, -7, zFace, x, -6, zFace, MIX_PAL.wetDark);
    }
  }
}

/** Build two-tier stepped winter riverbank + timber wharf pilings + optional thin orthogonal bank-ice rim along Z. */
function buildRiverBankZ(
  box: MixedBoxFn,
  wallX: number,
  inwardDir: -1 | 1,
  z0: number,
  z1: number,
  skipSpans: ReadonlyArray<readonly [number, number]>,
  bankStyle: WaterBankStyle,
  seed: number,
  isNarrowBorder = false,
) {
  for (const [ra, rb] of subtractSpans(z0, z1, skipSpans)) {
    if (rb < ra) continue;
    // Solid subterranean bank backing behind dry lip
    const b0 = Math.min(wallX - inwardDir * 3, wallX - inwardDir);
    const b1 = Math.max(wallX - inwardDir * 3, wallX - inwardDir);
    box(b0, -16, ra, b1, -2, rb, MIX_PAL.cut);
    box(b0, -1, ra, b1, -1, rb, MIX_PAL.lipDamp);
    box(wallX - inwardDir, -1, ra, wallX - inwardDir, -1, rb, MIX_PAL.lip);

    // Tier 1: upper wet bank step right at lapping waterline (y = -4 = -0.21 m, 3 cells wide)
    const s1a = Math.min(wallX, wallX + inwardDir * 2);
    const s1b = Math.max(wallX, wallX + inwardDir * 2);
    box(s1a, -16, ra, s1b, -5, rb, MIX_PAL.step1Side);
    box(s1a, -4, ra, s1b, -4, rb, MIX_PAL.step1Top);

    // Tier 2: lower submerged bank shelf (y = -7 = -0.42 m, 3 cells wide; omitted on narrow 1-cell border water)
    if (!isNarrowBorder) {
      const s2a = Math.min(wallX + inwardDir * 3, wallX + inwardDir * 5);
      const s2b = Math.max(wallX + inwardDir * 3, wallX + inwardDir * 5);
      box(s2a, -16, ra, s2b, -8, rb, MIX_PAL.step2Side);
      box(s2a, -7, ra, s2b, -7, rb, MIX_PAL.step2Top);
    }

    // Timber wharf pilings tucked cleanly into Tier 1 every 24 voxels (~1.68 m)
    const spanLen = rb - ra + 1;
    if (spanLen >= 22) {
      const px0 = Math.min(wallX, wallX + inwardDir);
      const px1 = Math.max(wallX, wallX + inwardDir);
      for (let z = ra + 8; z <= rb - 8; z += 24) {
        box(px0, -16, z, px1, -4, z + 1, MIX_PAL.pileWet);
        box(px0, -3, z, px1, -2, z + 1, MIX_PAL.pile);
        box(px0, -1, z, px1, -1, z + 1, MIX_PAL.pileCap);
      }
    }

    // Crisp orthogonal thin bank-hugging ice shelf (strictly attached to bank Tier 1, ZERO floating ice on water!)
    if (bankStyle === 'ice' && spanLen >= 20) {
      const ix0 = Math.min(wallX + inwardDir, wallX + inwardDir * 2);
      const ix1 = Math.max(wallX + inwardDir, wallX + inwardDir * 2);
      let z = ra + 5 + (Math.abs(seed + wallX) % 6);
      while (z + 12 <= rb - 5) {
        const len = 10 + (Math.abs(seed * 7 + z * 3) % 7); // 10..16 voxels = 0.70..1.12 m macro block
        const ze = Math.min(rb - 4, z + len);
        box(ix0, -4, z, ix1, -4, ze, MIX_PAL.iceRim);
        box(wallX + inwardDir, -4, z + 1, wallX + inwardDir, -4, ze - 1, MIX_PAL.iceRimL);
        z = ze + 14 + (Math.abs(seed + z) % 8);
      }
    }
  }
}

/** Build two-tier stepped winter riverbank + timber wharf pilings + optional thin orthogonal bank-ice rim along X. */
function buildRiverBankX(
  box: MixedBoxFn,
  wallZ: number,
  inwardDir: -1 | 1,
  x0: number,
  x1: number,
  skipSpans: ReadonlyArray<readonly [number, number]>,
  bankStyle: WaterBankStyle,
  seed: number,
) {
  for (const [ra, rb] of subtractSpans(x0, x1, skipSpans)) {
    if (rb < ra) continue;
    const b0 = Math.min(wallZ - inwardDir * 3, wallZ - inwardDir);
    const b1 = Math.max(wallZ - inwardDir * 3, wallZ - inwardDir);
    box(ra, -16, b0, rb, -2, b1, MIX_PAL.cut);
    box(ra, -1, b0, rb, -1, b1, MIX_PAL.lipDamp);
    box(ra, -1, wallZ - inwardDir, rb, -1, wallZ - inwardDir, MIX_PAL.lip);

    const s1a = Math.min(wallZ, wallZ + inwardDir * 2);
    const s1b = Math.max(wallZ, wallZ + inwardDir * 2);
    box(ra, -16, s1a, rb, -5, s1b, MIX_PAL.step1Side);
    box(ra, -4, s1a, rb, -4, s1b, MIX_PAL.step1Top);

    const s2a = Math.min(wallZ + inwardDir * 3, wallZ + inwardDir * 5);
    const s2b = Math.max(wallZ + inwardDir * 3, wallZ + inwardDir * 5);
    box(ra, -16, s2a, rb, -8, s2b, MIX_PAL.step2Side);
    box(ra, -7, s2a, rb, -7, s2b, MIX_PAL.step2Top);

    const spanLen = rb - ra + 1;
    if (spanLen >= 22) {
      const pz0 = Math.min(wallZ, wallZ + inwardDir);
      const pz1 = Math.max(wallZ, wallZ + inwardDir);
      for (let x = ra + 8; x <= rb - 8; x += 24) {
        box(x, -16, pz0, x + 1, -4, pz1, MIX_PAL.pileWet);
        box(x, -3, pz0, x + 1, -2, pz1, MIX_PAL.pile);
        box(x, -1, pz0, x + 1, -1, pz1, MIX_PAL.pileCap);
      }
    }

    if (bankStyle === 'ice' && spanLen >= 20) {
      const iz0 = Math.min(wallZ + inwardDir, wallZ + inwardDir * 2);
      const iz1 = Math.max(wallZ + inwardDir, wallZ + inwardDir * 2);
      let x = ra + 5 + (Math.abs(seed + wallZ) % 6);
      while (x + 12 <= rb - 5) {
        const len = 10 + (Math.abs(seed * 5 + x * 3) % 7);
        const xe = Math.min(rb - 4, x + len);
        box(x, -4, iz0, xe, -4, iz1, MIX_PAL.iceRim);
        box(x + 1, -4, wallZ + inwardDir, xe - 1, -4, wallZ + inwardDir, MIX_PAL.iceRimL);
        x = xe + 14 + (Math.abs(seed + x) % 8);
      }
    }
  }
}

/** Orthogonal dressed bluestone corner quoin locking a sheer canal wall cleanly into a stepped riverbank (zero gap/overlap). */
function buildJunctionQuoin(box: MixedBoxFn, cx: number, cz: number) {
  box(cx - 2, -16, cz - 2, cx + 2, -8, cz + 2, MIX_PAL.sub);
  box(cx - 2, -7, cz - 2, cx + 2, -5, cz + 2, MIX_PAL.wet);
  box(cx - 2, -4, cz - 2, cx + 2, -2, cz + 2, MIX_PAL.stone);
  box(cx - 2, -1, cz - 2, cx + 2, -1, cz + 2, MIX_PAL.copingL);
}

/** Low dressed stone abutment pier where an arena perimeter wall terminates at a river outflow. */
function buildRiverWingPier(box: MixedBoxFn, cx: number, cz: number, topY: number) {
  const h = Math.min(topY, 14);
  box(cx - 3, -16, cz - 3, cx + 3, -5, cz + 3, MIX_PAL.wet);
  box(cx - 3, -4, cz - 3, cx + 3, h - 2, cz + 3, MIX_PAL.stone);
  box(cx - 4, h - 1, cz - 4, cx + 4, h, cz + 4, MIX_PAL.copingL);
}

/**
 * Build banks, wall openings / exterior pond coping, junction corner quoins, deepened reef/stone stepping piers,
 * bridge pilings, and mount the generalized mixed-kind natural water surface.
 */
export function buildMixedWaterBody(
  c: Ctx,
  box: MixedBoxFn,
  sp: ShapePlan,
  plan: ArenaPlan,
  seed: number,
): WaterBodyPlan | null {
  if (!usesMixedWater(sp)) return null;
  const spec = resolveWaterSpec(sp);
  if (!spec || spec.customSurface) return null;
  const body = analyzeWaterBody(sp, spec);
  if (!body) return null;

  const outerMode = body.outerMode ?? 'extend';
  const bankStyle: WaterBankStyle = body.bankStyle ?? (body.kind === 'river' ? 'earth' : 'stone');
  const wallH = M(plan.wallH ?? wallHOf(plan.style));
  const bx = sp.box;
  const innerSegs = body.segments.filter(s => !s.outer);
  const exits = sp.fixed?.exits ?? [];

  const nearExit = (side: 'left' | 'right' | 'back', coordM: number, pad = 1.65) =>
    exits.some(ex => ex.side === side && Math.abs((side === 'back' ? ex.x : ex.z) - coordM) < pad);

  // 1) Cut earthHole over all inner segments (and Xiapi flood apron already calls earthHole(-70..70) in xpFloor)
  for (const s of innerSegs) {
    c.earthHole?.(s.x0 - 0.3, s.z0 - 0.3, s.x1 + 0.3, s.z1 + 0.3);
  }
  if (outerMode === 'flood' || spec.outerFlood) {
    c.earthHole?.(-70, -70, 70, 70);
  }

  // 2) Clear perimeter walls & BK stone collar (or xp_wall mud shoulder) along open water mouths (extend & flood modes)
  //    Strictly respect adjacent exits (e.g. xp_ferry east exit at r02,c22, xp_sluice east exit at r08,c18, xp_zigzag/xp_bellwall west exits)!
  const isCanalMode = body.kind === 'canal' && bankStyle === 'stone';
  const isXpWall = plan.style === 'sandbag' && (sp.fixed?.id === 'xp_barbican' || sp.fixed?.id === 'xp_bellwall');
  const bkClearCells = Math.ceil((isCanalMode && isXpWall ? 8.2 : 3.6) / CELL);
  const canalWingCells = Math.round((isXpWall ? 7.2 : 2.15) / CELL);
  if (outerMode !== 'enclose') {
    for (const op of body.wallOpenings) {
      const a0 = M(op.a0), a1 = M(op.a1) - 1;
      const cc = M(op.coord);
      if (op.side === 'N') {
        const xMin = op.a0 <= bx.x0 + EPS ? a0 - bkClearCells : (nearExit('back', op.a0, 1.8) ? a0 + 2 : a0);
        const xMax = op.a1 >= bx.x1 - EPS ? a1 + bkClearCells : (nearExit('back', op.a1, 1.8) ? a1 - 2 : a1);
        box(xMin, -16, cc - bkClearCells, xMax, wallH + 16, cc + 2, null);
        box(xMin, -16, cc - bkClearCells, xMax, -16, cc, MIX_PAL.bed);
        if (outerMode === 'extend') {
          if (op.a0 > bx.x0 + EPS && !nearExit('back', op.a0, 1.8)) {
            buildRiverWingPier(box, a0 - 3, cc - 3, wallH);
            if (isCanalMode) buildBluestoneWallZ(box, a0 - 1, 1, cc - canalWingCells, cc - 1, [], false);
            else buildRiverBankZ(box, a0, 1, cc - Math.round(2.15 / CELL), cc - 1, [], bankStyle, seed + 11);
          }
          if (op.a1 < bx.x1 - EPS && !nearExit('back', op.a1, 1.8)) {
            buildRiverWingPier(box, a1 + 3, cc - 3, wallH);
            if (isCanalMode) buildBluestoneWallZ(box, a1 + 1, -1, cc - canalWingCells, cc - 1, [], false);
            else buildRiverBankZ(box, a1, -1, cc - Math.round(2.15 / CELL), cc - 1, [], bankStyle, seed + 17);
          }
        }
      } else if (op.side === 'S') {
        const xMin = op.a0 <= bx.x0 + EPS ? a0 - bkClearCells : a0;
        const xMax = op.a1 >= bx.x1 - EPS ? a1 + bkClearCells : a1;
        box(xMin, -16, cc - 2, xMax, wallH + 16, cc + bkClearCells, null);
        box(xMin, -16, cc, xMax, -16, cc + bkClearCells, MIX_PAL.bed);
        if (outerMode === 'extend') {
          if (op.a0 > bx.x0 + EPS) {
            buildRiverWingPier(box, a0 - 3, cc + 3, 10);
            if (isCanalMode) buildBluestoneWallZ(box, a0 - 1, 1, cc + 1, cc + Math.round(2.0 / CELL), [], false);
            else buildRiverBankZ(box, a0, 1, cc + 1, cc + Math.round(2.0 / CELL), [], bankStyle, seed + 23);
          }
          if (op.a1 < bx.x1 - EPS) {
            buildRiverWingPier(box, a1 + 3, cc + 3, 10);
            if (isCanalMode) buildBluestoneWallZ(box, a1 + 1, -1, cc + 1, cc + Math.round(2.0 / CELL), [], false);
            else buildRiverBankZ(box, a1, -1, cc + 1, cc + Math.round(2.0 / CELL), [], bankStyle, seed + 37);
          }
        }
      } else if (op.side === 'W') {
        const adjN = nearExit('left', op.a0, 1.8);
        const adjS = nearExit('left', op.a1, 1.8);
        if (isCanalMode && (adjN || adjS)) {
          // Preserve adjacent west exit gate pillar in the wall band [cc-8..cc+2], ground it into canal bed, and clear full canal outside!
          const zMinW = adjN ? a0 + 10 : a0;
          const zMaxW = adjS ? a1 - 10 : a1;
          box(cc - bkClearCells, -16, a0, cc - 9, wallH + 16, a1, null);
          box(cc - bkClearCells, -16, a0, cc - 9, -16, a1, MIX_PAL.bed);
          box(cc - 8, -16, zMinW, cc + 2, wallH + 16, zMaxW, null);
          box(cc - 8, -16, zMinW, cc, -16, zMaxW, MIX_PAL.bed);
          if (adjN) {
            box(cc - 8, -16, a0, cc, -5, a0 + 9, MIX_PAL.wet);
            box(cc - 8, -4, a0, cc, -1, a0 + 9, MIX_PAL.stone);
            box(cc - 8, -1, a0 + 9, cc, -1, a0 + 9, MIX_PAL.copingL);
          }
          if (adjS) {
            box(cc - 8, -16, a1 - 9, cc, -5, a1, MIX_PAL.wet);
            box(cc - 8, -4, a1 - 9, cc, -1, a1, MIX_PAL.stone);
            box(cc - 8, -1, a1 - 9, cc, -1, a1 - 9, MIX_PAL.copingL);
          }
        } else {
          const zMin = adjN ? a0 + 2 : a0;
          const zMax = adjS ? a1 - 2 : a1;
          box(cc - bkClearCells, -16, zMin, cc + 2, wallH + 16, zMax, null);
          box(cc - bkClearCells, -16, zMin, cc, -16, zMax, MIX_PAL.bed);
        }
        if (outerMode === 'extend' && isCanalMode) {
          if (op.a0 > bx.z0 + EPS && !adjN) {
            buildRiverWingPier(box, cc - 3, a0 - 3, 12);
            buildBluestoneWallX(box, a0 - 1, 1, cc - canalWingCells, cc - 1, [], false);
          } else if (op.a0 > bx.z0 + EPS) {
            buildBluestoneWallX(box, a0 - 1, 1, cc - canalWingCells, cc - 9, [], false);
          }
          if (op.a1 < bx.z1 - EPS && !adjS) {
            buildRiverWingPier(box, cc - 3, a1 + 3, 12);
            buildBluestoneWallX(box, a1 + 1, -1, cc - canalWingCells, cc - 1, [], false);
          } else if (op.a1 < bx.z1 - EPS) {
            buildBluestoneWallX(box, a1 + 1, -1, cc - canalWingCells, cc - 9, [], false);
          }
        }
      } else if (op.side === 'E') {
        const adjN = nearExit('right', op.a0, 1.8);
        const adjS = nearExit('right', op.a1, 1.8);
        if (isCanalMode && (adjN || adjS)) {
          // Preserve adjacent east exit gate pillar in the wall band [cc-2..cc+8], ground it into canal bed, and clear full canal outside!
          const zMinW = adjN ? a0 + 10 : a0;
          const zMaxW = adjS ? a1 - 10 : a1;
          box(cc + 9, -16, a0, cc + bkClearCells, wallH + 16, a1, null);
          box(cc + 9, -16, a0, cc + bkClearCells, -16, a1, MIX_PAL.bed);
          box(cc - 2, -16, zMinW, cc + 8, wallH + 16, zMaxW, null);
          box(cc, -16, zMinW, cc + 8, -16, zMaxW, MIX_PAL.bed);
          if (adjN) {
            box(cc, -16, a0, cc + 8, -5, a0 + 9, MIX_PAL.wet);
            box(cc, -4, a0, cc + 8, -1, a0 + 9, MIX_PAL.stone);
            box(cc, -1, a0 + 9, cc + 8, -1, a0 + 9, MIX_PAL.copingL);
          }
          if (adjS) {
            box(cc, -16, a1 - 9, cc + 8, -5, a1, MIX_PAL.wet);
            box(cc, -4, a1 - 9, cc + 8, -1, a1, MIX_PAL.stone);
            box(cc, -1, a1 - 9, cc + 8, -1, a1 - 9, MIX_PAL.copingL);
          }
        } else {
          const zMin = adjN ? a0 + 2 : a0;
          const zMax = adjS ? a1 - 2 : a1;
          box(cc - 2, -16, zMin, cc + bkClearCells, wallH + 16, zMax, null);
          box(cc, -16, zMin, cc + bkClearCells, -16, zMax, MIX_PAL.bed);
        }
        if (outerMode === 'extend') {
          if (op.a0 > bx.z0 + EPS && !adjN) {
            buildRiverWingPier(box, cc + 3, a0 - 3, 12);
            if (isCanalMode) buildBluestoneWallX(box, a0 - 1, 1, cc + 1, cc + canalWingCells, [], false);
            else buildRiverBankX(box, a0, 1, cc + 1, cc + Math.round(2.15 / CELL), [], bankStyle, seed + 41);
          } else if (isCanalMode && op.a0 > bx.z0 + EPS) {
            buildBluestoneWallX(box, a0 - 1, 1, cc + 9, cc + canalWingCells, [], false);
          }
          if (op.a1 < bx.z1 - EPS && !adjS) {
            buildRiverWingPier(box, cc + 3, a1 + 3, 12);
            if (isCanalMode) buildBluestoneWallX(box, a1 + 1, -1, cc + 1, cc + canalWingCells, [], false);
            else buildRiverBankX(box, a1, -1, cc + 1, cc + Math.round(2.15 / CELL), [], bankStyle, seed + 53);
          } else if (isCanalMode && op.a1 < bx.z1 - EPS) {
            buildBluestoneWallX(box, a1 + 1, -1, cc + 9, cc + canalWingCells, [], false);
          }
        }
      }
    }
  }

  // 3) Carve deep interior water basins (preserving overhead bridge decks at y = -2..0!)
  for (const s of innerSegs) {
    const X0 = M(s.x0), X1 = M(s.x1) - 1;
    const Z0 = M(s.z0), Z1 = M(s.z1) - 1;
    box(X0, -15, Z0, X1, -3, Z1, null);
    box(X0, -16, Z0, X1, -16, Z1, MIX_PAL.bed);

    // Clear y = -2..-1 everywhere except beneath overhead fixed bridge decks
    const segBridges = body.bridges.filter(br => br.x1 > s.x0 + 0.05 && br.x0 < s.x1 - 0.05 && br.z1 > s.z0 + 0.05 && br.z0 < s.z1 - 0.05);
    if (!segBridges.length) {
      box(X0, -2, Z0, X1, -1, Z1, null);
    } else {
      // Clear cell-by-cell outside bridge footprints so both E-W and N-S bridges stay 100% intact
      for (let x = X0; x <= X1; x++) {
        for (let z = Z0; z <= Z1; z++) {
          const wx = (x + 0.5) * CELL;
          const wz = (z + 0.5) * CELL;
          const underBridge = segBridges.some(br => wx >= br.x0 - CELL && wx <= br.x1 + CELL && wz >= br.z0 - CELL && wz <= br.z1 + CELL);
          if (!underBridge) {
            c.w.set(x, -2, z, null);
            c.w.set(x, -1, z, null);
          }
        }
      }
    }
  }

  // 4) Build kind-specific banks along every solid edge of every inner segment:
  //    - 'canal' -> sheer vertical dressed bluestone masonry (青石驳岸)
  //    - 'pond'  -> crisp dressed bluestone pond coping (青石池沿), enclosing perimeter edges cleanly outside arena
  //    - 'river' -> two-tier stepped winter riverbank + timber wharf pilings + optional thin orthogonal bank-ice rim
  const junctionCorners: Array<[number, number]> = [];
  for (const s of innerSegs) {
    const segKind: WaterKind = s.kind ?? body.kind;
    const X0 = M(s.x0), X1 = M(s.x1) - 1;
    const Z0 = M(s.z0), Z1 = M(s.z1) - 1;
    const isNarrow = (s.x1 - s.x0) < WATER_MAP_CELL * 1.4 || (s.z1 - s.z0) < WATER_MAP_CELL * 1.4;

    const bridgeSkipZ = (edgeX: number): Array<[number, number]> =>
      body.bridges
        .filter(br => Math.abs(br.x0 - edgeX) < 0.35 || Math.abs(br.x1 - edgeX) < 0.35 || (br.x0 < edgeX && br.x1 > edgeX))
        .map(br => [M(br.z0) - 1, M(br.z1)]);
    const bridgeSkipX = (edgeZ: number): Array<[number, number]> =>
      body.bridges
        .filter(br => Math.abs(br.z0 - edgeZ) < 0.35 || Math.abs(br.z1 - edgeZ) < 0.35 || (br.z0 < edgeZ && br.z1 > edgeZ))
        .map(br => [M(br.x0) - 1, M(br.x1)]);

    // Also pull river steps back 3 voxels right where a canal meets a solid island corner so quoins lock cleanly!
    const isSolidCorner = (cxM: number, czM: number): [number, number] | null => {
      // Check the 4 quadrants around (cxM, czM): a true island corner has at least 1 solid land quadrant inside box
      const quads: Array<[number, number]> = [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]];
      let landDx = 0, landDz = 0, landCount = 0;
      for (const [dx, dz] of quads) {
        const px = cxM + dx, pz = czM + dz;
        if (px < bx.x0 + 0.02 || px > bx.x1 - 0.02 || pz < bx.z0 + 0.02 || pz > bx.z1 - 0.02) continue;
        if (!inInnerWater(innerSegs, px, pz)) {
          landDx += Math.sign(dx);
          landDz += Math.sign(dz);
          landCount++;
        }
      }
      if (landCount === 0 || landCount === 4) return null;
      return [Math.sign(landDx), Math.sign(landDz)];
    };
    const canalCornerSkipsZ = (edgeX: number): Array<[number, number]> => {
      if (segKind !== 'river') return [];
      const skips: Array<[number, number]> = [];
      for (const o of innerSegs) {
        if ((o.kind ?? body.kind) !== 'canal') continue;
        if (Math.abs(o.x1 - edgeX) < EPS || Math.abs(o.x0 - edgeX) < EPS) {
          for (const czM of [o.z0, o.z1]) {
            const dir = isSolidCorner(edgeX, czM);
            if (!dir) continue;
            const czV = M(czM);
            skips.push([czV - 3, czV + 2]);
            // Tuck the 5x5 quoin cleanly into the solid land corner so it never protrudes into open water
            junctionCorners.push([M(edgeX) + dir[0] * 2, czV + dir[1] * 2]);
          }
        }
      }
      return skips;
    };
    const canalCornerSkipsX = (edgeZ: number): Array<[number, number]> => {
      if (segKind !== 'river') return [];
      const skips: Array<[number, number]> = [];
      for (const o of innerSegs) {
        if ((o.kind ?? body.kind) !== 'canal') continue;
        if (Math.abs(o.z1 - edgeZ) < EPS || Math.abs(o.z0 - edgeZ) < EPS) {
          for (const cxM of [o.x0, o.x1]) {
            const dir = isSolidCorner(cxM, edgeZ);
            if (!dir) continue;
            const cxV = M(cxM);
            skips.push([cxV - 3, cxV + 2]);
            junctionCorners.push([cxV + dir[0] * 2, M(edgeZ) + dir[1] * 2]);
          }
        }
      }
      return skips;
    };

    const drawSide = (side: 'N' | 'S' | 'W' | 'E') => {
      const runs = findSolidEdgeRuns(s, side, innerSegs, bx, outerMode);
      if (!runs.length) return;
      const isOuterEnclose =
        (side === 'N' && !!s.encloseN)
        || (side === 'S' && !!s.encloseS)
        || (side === 'W' && !!s.encloseW)
        || (side === 'E' && !!s.encloseE);

      for (const [r0, r1] of runs) {
        if (side === 'W' || side === 'E') {
          const edgeM = side === 'W' ? s.x0 : s.x1;
          const wallX = side === 'W' ? X0 : X1;
          const inDir: -1 | 1 = side === 'W' ? 1 : -1;
          const bSkips = bridgeSkipZ(edgeM);
          const allSkips = [...bSkips, ...canalCornerSkipsZ(edgeM)];
          if (segKind === 'canal' || segKind === 'pond') {
            // Place canal/pond wall flush outside water edge (so 2-cell canals keep full clear width!)
            const faceX = wallX - inDir;
            buildBluestoneWallZ(box, faceX, inDir, r0, r1, bSkips, segKind === 'pond' && isOuterEnclose);
            for (const [bza, bzb] of bSkips) {
              const a = Math.max(r0, bza), b = Math.min(r1, bzb);
              if (b >= a) box(Math.min(faceX, faceX - inDir * 2), -15, a, Math.max(faceX, faceX - inDir * 2), -3, b, MIX_PAL.wet);
            }
          } else {
            buildRiverBankZ(box, wallX, inDir, r0, r1, allSkips, bankStyle, seed, isNarrow);
            for (const [bza, bzb] of bSkips) {
              const a = Math.max(r0, bza), b = Math.min(r1, bzb);
              if (b >= a) box(Math.min(wallX, wallX - inDir * 2), -15, a, Math.max(wallX, wallX - inDir * 2), -3, b, MIX_PAL.cut);
            }
          }
        } else {
          const edgeM = side === 'N' ? s.z0 : s.z1;
          const wallZ = side === 'N' ? Z0 : Z1;
          const inDir: -1 | 1 = side === 'N' ? 1 : -1;
          const bSkips = bridgeSkipX(edgeM);
          const allSkips = [...bSkips, ...canalCornerSkipsX(edgeM)];
          if (segKind === 'canal' || segKind === 'pond') {
            const faceZ = wallZ - inDir;
            buildBluestoneWallX(box, faceZ, inDir, r0, r1, bSkips, segKind === 'pond' && isOuterEnclose);
            for (const [bxa, bxb] of bSkips) {
              const a = Math.max(r0, bxa), b = Math.min(r1, bxb);
              if (b >= a) box(a, -15, Math.min(faceZ, faceZ - inDir * 2), b, -3, Math.max(faceZ, faceZ - inDir * 2), MIX_PAL.wet);
            }
          } else {
            buildRiverBankX(box, wallZ, inDir, r0, r1, allSkips, bankStyle, seed);
            for (const [bxa, bxb] of bSkips) {
              const a = Math.max(r0, bxa), b = Math.min(r1, bxb);
              if (b >= a) box(a, -15, Math.min(wallZ, wallZ - inDir * 2), b, -3, Math.max(wallZ, wallZ - inDir * 2), MIX_PAL.cut);
            }
          }
        }
      }
    };

    drawSide('N');
    drawSide('S');
    drawSide('W');
    drawSide('E');

    // For enclosed exterior pond corners (e.g. yard_3 NE & SE corners), close the exterior corner cleanly!
    if (outerMode === 'enclose') {
      const extRim = 5;
      if (s.encloseN && s.encloseE) {
        box(X1 + 1, -16, Z0 - extRim, X1 + extRim, -1, Z0 - 1, MIX_PAL.stone);
        box(X1 + 1, -1, Z0 - extRim, X1 + extRim, 0, Z0 - 1, MIX_PAL.copingL);
      }
      if (s.encloseS && s.encloseE) {
        box(X1 + 1, -16, Z1 + 1, X1 + extRim, -1, Z1 + extRim, MIX_PAL.stone);
        box(X1 + 1, -1, Z1 + 1, X1 + extRim, 0, Z1 + extRim, MIX_PAL.copingL);
        // Solid dry stone courtyard terrace outside SE pond south rim so it's never sliced off by arena edge!
        box(X0 - 4, -15, Z1 + 1, X1 + extRim + 8, -2, Z1 + 18, MIX_PAL.stone);
        box(X0 - 4, -1, Z1 + 1, X1 + extRim + 8, -1, Z1 + 18, MIX_PAL.coping);
        // Re-stamp crisp outer coping lip at y = 0 along south & east edges of SE pond
        box(X0 - 1, 0, Z1 + 2, X1 + extRim, 0, Z1 + extRim, MIX_PAL.coping);
        box(X0 - 1, 0, Z1 + 2, X1 + 2, 0, Z1 + 2, MIX_PAL.copingL);
      }
      if (s.encloseN && s.encloseW) {
        box(X0 - extRim, -16, Z0 - extRim, X0 - 1, -1, Z0 - 1, MIX_PAL.stone);
        box(X0 - extRim, -1, Z0 - extRim, X0 - 1, 0, Z0 - 1, MIX_PAL.copingL);
      }
      if (s.encloseS && s.encloseW) {
        box(X0 - extRim, -16, Z1 + 1, X0 - 1, -1, Z1 + extRim, MIX_PAL.stone);
        box(X0 - extRim, -1, Z1 + 1, X0 - 1, 0, Z1 + extRim, MIX_PAL.copingL);
      }
    }
  }

  // 4b) Lock every canal-to-river corner junction with an orthogonal dressed bluestone corner quoin (zero gaps/floating voxels)
  for (const [qx, qz] of junctionCorners) {
    buildJunctionQuoin(box, qx, qz);
  }

  // 5) Extended outer riverbanks ONLY for dry-surroundings `outer: 'extend'` (when `outerFlood` is true, outside is already open river/floodwater!)
  if (outerMode === 'extend' && !spec.outerFlood) {
    const fp = plot(c.w);
    const addOuterMass = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: number, topCol: number) => {
      if (x1 < x0 || y1 < y0 || z1 < z0) return;
      fp.masses.push({ x0, x1, y0, y1, z0, z1, cx: 0, cz: 0, top: topCol, side, low: tone(side, 0.78), band: 0 });
    };
    const VOX_EXT_CELLS = Math.round(12.0 / CELL);
    const FAR_EXT_CELLS = Math.round(38.0 / CELL);
    for (const op of body.wallOpenings) {
      const a0 = M(op.a0), a1 = M(op.a1) - 1;
      const cc = M(op.coord);
      if (op.side === 'N') {
        const zNear = cc - VOX_EXT_CELLS;
        const zFar = cc - FAR_EXT_CELLS;
        // Clear outer river channel cleanly for first 12 m
        box(a0 + 1, -15, zNear, a1 - 1, 48, cc - 1, null);
        box(a0 + 1, -16, zNear, a1 - 1, -16, cc - 1, MIX_PAL.bed);
        // West bank continuing north out of the arena (if dry land sits west of op.a0)
        if (op.a0 > bx.x0 + EPS) {
          box(a0 - 24, -1, zNear, a0 - 1, -1, cc - 1, MIX_PAL.lip);
          buildRiverBankZ(box, a0, 1, zNear, cc - 1, [], bankStyle, seed + 11);
          addOuterMass(a0 - 22, -14, zFar, a0 - 1, -1, zNear - 1, MIX_PAL.cut, MIX_PAL.lipDamp);
          addOuterMass(a0, -14, zFar, a0 + 3, -4, zNear - 1, MIX_PAL.step1Side, MIX_PAL.step1Top);
        }
      } else if (op.side === 'S') {
        const zNear = cc + VOX_EXT_CELLS;
        const zFar = cc + FAR_EXT_CELLS;
        box(a0 + 1, -15, cc + 1, a1 - 1, 48, zNear, null);
        box(a0 + 1, -16, cc + 1, a1 - 1, -16, zNear, MIX_PAL.bed);
        if (op.a0 > bx.x0 + EPS) {
          box(a0 - 20, -1, cc + 1, a0 - 1, -1, zNear, MIX_PAL.lip);
          buildRiverBankZ(box, a0, 1, cc + 1, zNear, [], bankStyle, seed + 23);
          addOuterMass(a0 - 18, -14, zNear + 1, a0 - 1, -1, zFar, MIX_PAL.cut, MIX_PAL.lipDamp);
          addOuterMass(a0, -14, zNear + 1, a0 + 3, -4, zFar, MIX_PAL.step1Side, MIX_PAL.step1Top);
        }
        if (op.a1 < bx.x1 - EPS) {
          box(a1 + 1, -1, cc + 1, a1 + 20, -1, zNear, MIX_PAL.lip);
          buildRiverBankZ(box, a1, -1, cc + 1, zNear, [], bankStyle, seed + 37);
          addOuterMass(a1 + 1, -14, zNear + 1, a1 + 18, -1, zFar, MIX_PAL.cut, MIX_PAL.lipDamp);
          addOuterMass(a1 - 3, -14, zNear + 1, a1, -4, zFar, MIX_PAL.step1Side, MIX_PAL.step1Top);
        }
      } else if (op.side === 'E') {
        const xNear = cc + VOX_EXT_CELLS;
        const xFar = cc + FAR_EXT_CELLS;
        box(cc + 1, -15, a0 + 1, xNear, 48, a1 - 1, null);
        box(cc + 1, -16, a0 + 1, xNear, -16, a1 - 1, MIX_PAL.bed);
        if (op.a0 > bx.z0 + EPS && !nearExit('right', op.a0, 1.8)) {
          box(cc + 1, -1, a0 - 14, xNear, -1, a0 - 1, MIX_PAL.lip);
          buildRiverBankX(box, a0, 1, cc + 1, xNear, [], bankStyle, seed + 41);
          addOuterMass(xNear + 1, -14, a0 - 14, xFar, -1, a0 - 1, MIX_PAL.cut, MIX_PAL.lipDamp);
          addOuterMass(xNear + 1, -14, a0, xFar, -4, a0 + 3, MIX_PAL.step1Side, MIX_PAL.step1Top);
        }
        if (op.a1 < bx.z1 - EPS && !nearExit('right', op.a1, 1.8)) {
          box(cc + 1, -1, a1 + 1, xNear, -1, a1 + 14, MIX_PAL.lip);
          buildRiverBankX(box, a1, -1, cc + 1, xNear, [], bankStyle, seed + 53);
          addOuterMass(xNear + 1, -14, a1 + 1, xFar, -1, a1 + 14, MIX_PAL.cut, MIX_PAL.lipDamp);
          addOuterMass(xNear + 1, -14, a1 - 3, xFar, -4, a1, MIX_PAL.step1Side, MIX_PAL.step1Top);
        }
      }
    }
  }

  // 6) Stepping stones (`:`) -> on xp_ferry, build chunky clustered timber river pilings with flush walkable tops;
  //    other mixed maps keep their deepened river piers -> shader wake obstacles!
  const obstacles: RiverObstacle[] = [];
  const isXpFerry = sp.fixed?.id === 'xp_ferry';
  for (let si = 0; si < body.stones.length; si++) {
    const st = body.stones[si];
    const cx = (st.x0 + st.x1) * 0.5;
    const cz = (st.z0 + st.z1) * 0.5;
    const cxV = Math.round(M(cx)), czV = Math.round(M(cz));
    if (isXpFerry) {
      // Clear all legacy steppingStone voxels completely so zero flat stone slab remains
      box(cxV - 11, -15, czV - 11, cxV + 11, 2, czV + 11, null);
      box(cxV - 11, -16, czV - 11, cxV + 11, -16, czV + 11, MIX_PAL.bed);
      // Submerged dark cross-bracing tie beams well below the -0.25 m waterline (y = -7..-6) uniting the cluster
      box(cxV - 8, -7, czV - 2, cxV + 8, -6, czV + 1, MIX_PAL.pilingSub);
      box(cxV - 2, -7, czV - 8, cxV + 1, -6, czV + 8, MIX_PAL.pilingSub);
      // Five thick orthogonal square timber pilings (6x6 to 7x7 voxels = 0.42..0.49 m), flush flat walkable tops at y = 0,
      // separated by clean 2-3 voxel flowing water gaps; mirror Z on second cluster so the two don't look copy-pasted.
      const flipZ = (si & 1) === 1 ? -1 : 1;
      const pilings: ReadonlyArray<readonly [number, number, number, number]> = [
        [-10, -10, -4, -4], // NW stout piling (7x7)
        [  0, -10,  6, -5], // NE piling (7x6)
        [  5,  -2, 10,  4], // East piling (6x7)
        [-10,  -1, -5,  5], // SW piling (6x7)
        [ -3,   5,  3, 10], // South piling (7x6)
      ];
      for (const [rx0, rz0, rx1, rz1] of pilings) {
        const px0 = cxV + rx0;
        const px1 = cxV + rx1;
        const za = czV + rz0 * flipZ;
        const zb = czV + rz1 * flipZ;
        const pz0 = Math.min(za, zb);
        const pz1 = Math.max(za, zb);
        // Deep submerged trunk -> water-soaked zone -> weathered shaft -> iron hoop -> flush sawn-timber top (y = 0)
        box(px0, -16, pz0, px1, -6, pz1, MIX_PAL.pilingSub);
        box(px0,  -5, pz0, px1, -3, pz1, MIX_PAL.pilingWet);
        box(px0,  -2, pz0, px1, -1, pz1, MIX_PAL.pilingDry);
        // Forged iron binding collar on exterior perimeter at y = -2
        box(px0, -2, pz0, px1, -2, pz0, MIX_PAL.pilingIron);
        box(px0, -2, pz1, px1, -2, pz1, MIX_PAL.pilingIron);
        box(px0, -2, pz0, px0, -2, pz1, MIX_PAL.pilingIron);
        box(px1, -2, pz0, px1, -2, pz1, MIX_PAL.pilingIron);
        // Flat flush walkable sawn-timber end-grain top (y = 0)
        box(px0, 0, pz0, px1, 0, pz1, MIX_PAL.pilingTop);
        if (px1 - px0 >= 4 && pz1 - pz0 >= 4) {
          box(px0 + 1, 0, pz0 + 1, px1 - 1, 0, pz1 - 1, MIX_PAL.pilingCore);
        }
      }
      obstacles.push({ x: cx, z: cz, radius: 0.78, kind: 'pile' });
      continue;
    }
    if (isCanalMode) {
      // Clear all legacy steppingStone voxels completely and build a pure orthogonal square bluestone canal pier (青石墩)
      box(cxV - 11, -15, czV - 11, cxV + 11, 2, czV + 11, null);
      box(cxV - 11, -16, czV - 11, cxV + 11, -16, czV + 11, MIX_PAL.bed);
      const hp = 9; // 19 × 19 voxels = 1.33 m × 1.33 m strictly square orthogonal ashlar pier with clear water gap around it
      box(cxV - hp, -16, czV - hp, cxV + hp, -8, czV + hp, MIX_PAL.sub);
      box(cxV - hp, -7, czV - hp, cxV + hp, -5, czV + hp, MIX_PAL.wet);
      box(cxV - hp, -5, czV - hp, cxV + hp, -5, czV + hp, MIX_PAL.wetDark);
      box(cxV - hp, -4, czV - hp, cxV + hp, -2, czV + hp, MIX_PAL.stone);
      // Subtle ashlar masonry seam on dry vertical faces
      box(cxV - hp, -3, czV - hp, cxV + hp, -3, czV - hp, MIX_PAL.stoneAlt);
      box(cxV - hp, -3, czV + hp, cxV + hp, -3, czV + hp, MIX_PAL.stoneAlt);
      box(cxV - hp, -2, czV - hp, cxV + hp, -2, czV + hp, MIX_PAL.mortar);
      // Heavy flush walkable dressed bluestone cap slab at y = -1..0
      box(cxV - hp, -1, czV - hp, cxV + hp, 0, czV + hp, MIX_PAL.coping);
      box(cxV - hp + 1, 0, czV - hp + 1, cxV + hp - 1, 0, czV + hp - 1, MIX_PAL.copingL);
      // Crisp orthogonal dressed stone joint lines across top face
      box(cxV, 0, czV - hp, cxV, 0, czV + hp, MIX_PAL.copingJoint);
      box(cxV - hp, 0, czV, cxV + hp, 0, czV, MIX_PAL.copingJoint);
      obstacles.push({ x: cx, z: cz, radius: 0.72, kind: 'pile' });
      continue;
    }
    const h = 10; // exact 1.40 m × 1.40 m pier footprint matching shapeBuild steppingStone
    // Clear any legacy steppingStone y = 0 cap voxels before building the deepened river reef/pier
    box(cxV - h - 1, 0, czV - h - 1, cxV + h + 1, 2, czV + h + 1, null);
    // Deep river reef / timber-bound stone pier rising from opaque dark bed (-16) to walkable y = 0
    box(cxV - h + 1, -16, czV - h, cxV + h - 1, -8, czV + h, MIX_PAL.sub);
    box(cxV - h, -16, czV - h + 1, cxV + h, -8, czV + h - 1, MIX_PAL.sub);
    box(cxV - h + 1, -7, czV - h, cxV + h - 1, -4, czV + h, MIX_PAL.reefWet);
    box(cxV - h, -7, czV - h + 1, cxV + h, -4, czV + h - 1, MIX_PAL.reefWet);
    box(cxV - h + 1, -3, czV - h, cxV + h - 1, -1, czV + h, MIX_PAL.reefSide);
    box(cxV - h, -3, czV - h + 1, cxV + h, -1, czV + h - 1, MIX_PAL.reefSide);
    // Crisp walkable dressed stone top slab (y = 0)
    box(cxV - h + 2, 0, czV - h + 2, cxV + h - 2, 0, czV + h - 2, MIX_PAL.reefTop);
    box(cxV - h + 2, 0, czV - h + 2, cxV + h - 2, 0, czV - h + 2, MIX_PAL.reefTopL);
    // Four sturdy wet timber reef corner fender-posts (clearly reads as river pier/reef, never obstructs standing!)
    for (const dx of [-h, h - 1]) {
      for (const dz of [-h, h - 1]) {
        box(cxV + dx, -16, czV + dz, cxV + dx + 1, -1, czV + dz + 1, MIX_PAL.pile);
        box(cxV + dx, -8, czV + dz, cxV + dx + 1, -4, czV + dz + 1, MIX_PAL.pileWet);
      }
    }
    obstacles.push({ x: cx, z: cz, radius: 0.72, kind: 'pile' });
  }

  for (const b of body.bridges) {
    const bw = b.x1 - b.x0, bd = b.z1 - b.z0;
    const alongX = bw >= bd;
    if (alongX) {
      const pxL = b.x0 + bw * 0.28;
      const pxR = b.x1 - bw * 0.28;
      const bzMid = (b.z0 + b.z1) * 0.5;
      for (const px of [pxL, pxR]) {
        const P = M(px), Z = M(bzMid);
        box(P - 1, -16, Z - 2, P + 1, -3, Z + 2, MIX_PAL.pile);
        box(P - 1, -8, Z - 2, P + 1, -4, Z + 2, MIX_PAL.pileWet);
        obstacles.push({ x: px, z: bzMid, radius: 0.30, kind: 'pile' });
      }
    } else {
      const pzN = b.z0 + bd * 0.28;
      const pzS = b.z1 - bd * 0.28;
      const bxMid = (b.x0 + b.x1) * 0.5;
      for (const pz of [pzN, pzS]) {
        const X = M(bxMid), P = M(pz);
        box(X - 2, -16, P - 1, X + 2, -3, P + 1, MIX_PAL.pile);
        box(X - 2, -8, P - 1, X + 2, -4, P + 1, MIX_PAL.pileWet);
        obstacles.push({ x: bxMid, z: pz, radius: 0.30, kind: 'pile' });
      }
    }
  }

  // 7) Mount unified generalized natural water surface (1 single draw call, pure JSON stageEffect for WeChat/Steam pre-bake!)
  const fieldPadM = 14.0;
  const fieldBounds: Rect = {
    x0: Math.max(body.bounds.x0, bx.x0 - fieldPadM),
    x1: Math.min(body.bounds.x1, bx.x1 + fieldPadM),
    z0: Math.max(body.bounds.z0, bx.z0 - fieldPadM),
    z1: Math.min(body.bounds.z1, bx.z1 + fieldPadM),
  };

  const surfaceInput: NaturalWaterBodyInput = {
    kind: body.kind,
    segments: body.segments,
    bounds: body.bounds,
    fieldBounds,
    waterY: body.waterY,
    flowSpeed: body.flowSpeed,
    primaryFlow: body.primaryFlow,
    preset: body.preset,
    obstacles: obstacles.slice(0, 16),
    bridges: body.bridges.slice(0, 8),
    mixedKind: Boolean(body.mixedKind),
    coldTint: true,
    name: body.mixedKind ? 'naturalMixedWaterSurface' : `natural_${body.kind}_Surface`,
  };

  const handle = createNaturalWaterBody(surfaceInput);
  handle.mesh.userData.stageEffect = ['naturalWaterBody', surfaceInput satisfies SerializedNaturalWaterBody];
  c.add(handle.mesh);

  return body;
}

/**
 * Post-infill & post-far cleanup for mixed-water / Xiapi natural water rooms:
 * clears any stray near-wall voxels (e.g. BK border curb) inside river/canal outflow mouths.
 * Whole farHouse skipping is handled cleanly in xp_lane.ts / xp_infill.ts so multi-prism roofs are never sliced.
 */
export function postFarMixedWater(c: Ctx, sp: ShapePlan | null | undefined, plan: ArenaPlan | undefined): void {
  if (!sp || !plan || !usesMixedWater(sp)) return;
  const spec = resolveWaterSpec(sp);
  if (!spec || spec.customSurface) return;
  const body = analyzeWaterBody(sp, spec);
  if (!body || !body.wallOpenings.length) return;

  const box: MixedBoxFn = (x0, y0, z0, x1, y1, z1, col) => c.w.box(x0, y0, z0, x1, y1, z1, col);
  const exits = sp.fixed?.exits ?? [];
  const nearExit = (side: 'left' | 'right' | 'back', coordM: number, pad = 1.8) =>
    exits.some(ex => ex.side === side && Math.abs((side === 'back' ? ex.x : ex.z) - coordM) < pad);

  // Clear any stray voxels placed by infill/BK/mud inside open river/canal outflow mouths
  const isCanalMode = body.kind === 'canal' && body.bankStyle === 'stone';
  const isXpWall = plan.style === 'sandbag' && (sp.fixed?.id === 'xp_barbican' || sp.fixed?.id === 'xp_bellwall');
  const vLen = Math.round((isCanalMode && isXpWall ? 8.5 : 5.0) / CELL);
  const canalWingCells = Math.round((isXpWall ? 7.2 : 2.15) / CELL);
  for (const op of body.wallOpenings) {
    const a0 = M(op.a0), a1 = M(op.a1) - 1;
    const cc = M(op.coord);
    if (op.side === 'N') {
      const xMin = nearExit('back', op.a0) ? a0 + 2 : a0;
      const xMax = nearExit('back', op.a1) ? a1 - 2 : a1;
      box(xMin, -15, cc - vLen, xMax, 60, cc - 1, null);
      if (isCanalMode) {
        box(xMin, -16, cc - vLen, xMax, -16, cc - 1, MIX_PAL.bed);
        if (op.a0 > sp.box.x0 + EPS && !nearExit('back', op.a0)) buildBluestoneWallZ(box, a0 - 1, 1, cc - canalWingCells, cc - 1, [], false);
        if (op.a1 < sp.box.x1 - EPS && !nearExit('back', op.a1)) buildBluestoneWallZ(box, a1 + 1, -1, cc - canalWingCells, cc - 1, [], false);
      }
    } else if (op.side === 'S') {
      box(a0, -15, cc + 1, a1, 60, cc + vLen, null);
    } else if (op.side === 'W') {
      const adjN = nearExit('left', op.a0);
      const adjS = nearExit('left', op.a1);
      if (isCanalMode && (adjN || adjS)) {
        const zMinW = adjN ? a0 + 10 : a0;
        const zMaxW = adjS ? a1 - 10 : a1;
        box(cc - vLen, -15, a0, cc - 9, 60, a1, null);
        box(cc - vLen, -16, a0, cc - 9, -16, a1, MIX_PAL.bed);
        box(cc - 8, -15, zMinW, cc - 1, 60, zMaxW, null);
        box(cc - 8, -16, zMinW, cc - 1, -16, zMaxW, MIX_PAL.bed);
        if (op.a0 > sp.box.z0 + EPS) buildBluestoneWallX(box, a0 - 1, 1, cc - canalWingCells, adjN ? cc - 9 : cc - 1, [], false);
        if (op.a1 < sp.box.z1 - EPS) buildBluestoneWallX(box, a1 + 1, -1, cc - canalWingCells, adjS ? cc - 9 : cc - 1, [], false);
      } else {
        const zMin = adjN ? a0 + 2 : a0;
        const zMax = adjS ? a1 - 2 : a1;
        box(cc - vLen, -15, zMin, cc - 1, 60, zMax, null);
        if (isCanalMode) {
          box(cc - vLen, -16, zMin, cc - 1, -16, zMax, MIX_PAL.bed);
          if (op.a0 > sp.box.z0 + EPS) buildBluestoneWallX(box, a0 - 1, 1, cc - canalWingCells, cc - 1, [], false);
          if (op.a1 < sp.box.z1 - EPS) buildBluestoneWallX(box, a1 + 1, -1, cc - canalWingCells, cc - 1, [], false);
        }
      }
    } else if (op.side === 'E') {
      const adjN = nearExit('right', op.a0);
      const adjS = nearExit('right', op.a1);
      if (isCanalMode && (adjN || adjS)) {
        const zMinW = adjN ? a0 + 10 : a0;
        const zMaxW = adjS ? a1 - 10 : a1;
        box(cc + 9, -15, a0, cc + vLen, 60, a1, null);
        box(cc + 9, -16, a0, cc + vLen, -16, a1, MIX_PAL.bed);
        box(cc + 1, -15, zMinW, cc + 8, 60, zMaxW, null);
        box(cc + 1, -16, zMinW, cc + 8, -16, zMaxW, MIX_PAL.bed);
        if (op.a0 > sp.box.z0 + EPS) buildBluestoneWallX(box, a0 - 1, 1, adjN ? cc + 9 : cc + 1, cc + canalWingCells, [], false);
        if (op.a1 < sp.box.z1 - EPS) buildBluestoneWallX(box, a1 + 1, -1, adjS ? cc + 9 : cc + 1, cc + canalWingCells, [], false);
      } else {
        const zMin = adjN ? a0 + 2 : a0;
        const zMax = adjS ? a1 - 2 : a1;
        box(cc + 1, -15, zMin, cc + vLen, 60, zMax, null);
        if (isCanalMode) {
          box(cc + 1, -16, zMin, cc + vLen, -16, zMax, MIX_PAL.bed);
          if (op.a0 > sp.box.z0 + EPS) buildBluestoneWallX(box, a0 - 1, 1, cc + 1, cc + canalWingCells, [], false);
          if (op.a1 < sp.box.z1 - EPS) buildBluestoneWallX(box, a1 + 1, -1, cc + 1, cc + canalWingCells, [], false);
        }
      }
    }
  }

  // Barbican north moat bank: drop sheer dressed bluestone city-wall masonry straight into the -0.35 m moat water
  // (closing the 8-voxel recess left by narrow-strip infill so the city wall meets the water with zero gap or overhang!)
  if (sp.fixed?.id === 'xp_barbican') {
    const innerMoat = body.segments.find(s => !s.outer);
    if (innerMoat) {
      const zFace = M(innerMoat.z0) - 1; // south-most voxel of r09 city wall, directly touching r10 moat water
      const zBack = zFace - 10;          // merges solidly into r09 wall body (z = 17..27)
      const doorRect = sp.fixed.closed.find(cl => cl.kind === 'door');
      const br = body.bridges[0];
      const gateX0 = doorRect ? M(doorRect.x0) : M(innerMoat.x0 + 8 * WATER_MAP_CELL);
      const gateX1 = doorRect ? M(doorRect.x1) - 1 : M(innerMoat.x0 + 11 * WATER_MAP_CELL) - 1;
      const brX0 = br ? M(br.x0) : gateX0;
      const brX1 = br ? M(br.x1) - 1 : gateX1;
      const moatX0 = M(innerMoat.x0);
      const moatX1 = M(innerMoat.x1) - 1;
      const spans: Array<[number, number]> = [
        [moatX0, gateX0 - 1],
        [gateX1 + 1, moatX1],
      ];
      for (const [xa, xb] of spans) {
        if (xb < xa) continue;
        // 1) Sheer vertical dressed bluestone masonry dropping from wall footing straight down into deep moat (-16..6)
        box(xa, -16, zBack, xb, -8, zFace, MIX_PAL.sub);
        box(xa, -7, zBack, xb, -5, zFace, MIX_PAL.wet);
        box(xa, -5, zFace, xb, -5, zFace, MIX_PAL.wetDark);
        box(xa, -4, zBack, xb, -1, zFace, MIX_PAL.stone);
        // Subtle ashlar stone joints along the waterline masonry face
        for (let x = Math.ceil(xa / 14) * 14; x <= xb; x += 14) {
          box(x, -4, zFace, x, -1, zFace, MIX_PAL.mortar);
          box(x, -7, zFace, x, -6, zFace, MIX_PAL.wetDark);
        }
        // 2) Above water (y = 0..34), bring sheer city-wall stone face flush to zFace over open moat spans (outside bridge width)
        //    and keep bridge flank spans flush up to y = 34 cleanly behind bridge deck!
        const openSpans: Array<[number, number]> = [];
        if (xa < brX0) openSpans.push([xa, Math.min(xb, brX0 - 1)]);
        if (xb > brX1) openSpans.push([Math.max(xa, brX1 + 1), xb]);
        for (const [oa, ob] of openSpans) {
          if (ob < oa) continue;
          box(oa, 0, zBack, ob, 6, zFace, MIX_PAL.stoneAlt);
          box(oa, 7, zBack, ob, 34, zFace, MIX_PAL.stone);
          for (let y = 12; y < 34; y += 6) box(oa, y, zFace, ob, y, zFace, MIX_PAL.mortar);
          for (let x = oa; x <= ob; x += 14) {
            const xe = Math.min(ob, x + 8);
            box(x, 35, zBack, xe, 40, zFace, MIX_PAL.stone);
            box(x, 41, zBack, xe, 41, zFace, 0xdce4ee);
          }
        }
      }
    }
  }
}
