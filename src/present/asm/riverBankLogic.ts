// Pure water-level, river-span, shoreline segmentation, and obstacle layout logic for natural river rooms.
// Zero Three.js or DOM dependencies — safe to import anywhere and test directly in vitest.
import type { Rect } from './types';
import type { ShapePlan } from './roomShape';
import {
  CANAL_WATER_Y,
  POND_WATER_Y,
  analyzeWaterBody,
  resolveZoneWaterY,
  type WaterKind,
  type WaterSpec,
} from './waterBodyLogic';

export type WaterLook = 'natural';
export type EffectiveWaterLook = 'old' | 'natural';

/** Scene voxel size (m), matching bestiary/kit CELL = 0.07 m. */
export const RIVER_CELL = 0.07;

/** Legacy water surface height (m) used by all non-pilot rooms. */
export const OLD_WATER_Y = -0.56;

/** Natural river surface height (m): 0.25 m (≈ 3.57 cells) below bank top, within the 0.21–0.28 m spec band. */
export const NATURAL_WATER_Y = -0.25;

/** Default river flow direction: West -> East (+X). */
export const NATURAL_FLOW_DIR: readonly [number, number] = [1, 0];

/** Mid-river surface flow speed (m/s). */
export const NATURAL_FLOW_SPEED = 1.55;

/** How far the river and banks extend past the East/West perimeter walls (m).
 *  44 m (> 20 m spec minimum) extends past both combat and defogged top-down survey cameras (±44.7 m)
 *  while staying cleanly inside the ±64 m farHorizon outer collar. */
export const RIVER_EXT_M = 44.0;

/** Maximum shoreline protrusion/recession in voxels (3 × 0.07 = 0.21 m) so visual banks match walkability. */
export const BANK_MAX_OFFSET_CELLS = 3;
export const BANK_MAX_OFFSET_M = BANK_MAX_OFFSET_CELLS * RIVER_CELL; // 0.21 m

/** Shoreline segment length bounds (m) in integer scene voxels (9..25 cells = 0.63..1.75 m, inside 0.6–1.8 m). */
export const BANK_SEG_MIN_CELLS = 9;
export const BANK_SEG_MAX_CELLS = 25;

export interface BankSegment {
  /** Start X in scene voxels (inclusive). */
  x0: number;
  /** End X in scene voxels (inclusive). */
  x1: number;
  /** Length in metres. */
  lenM: number;
  /** Signed inward offset in scene voxels: >0 protrudes into water, <0 recedes into bank (always in [-3, +3]). */
  offsetCells: number;
  /** Signed inward offset in metres (always in [-0.21, +0.21]). */
  offsetM: number;
}

export interface RiverObstacle {
  x: number;
  z: number;
  radius: number;
  kind: 'pile' | 'rock' | 'driftwood';
}

export interface RiverSpan {
  /** Arena inner river span along X (m). */
  innerX0: number;
  innerX1: number;
  /** Full extended river span along X including outside walls (m). */
  x0: number;
  x1: number;
  /** River channel North/South bounds (m). */
  z0: number;
  z1: number;
  /** Water surface elevation (m). */
  waterY: number;
  /** Flow unit vector [dx, dz] (West -> East = [1, 0]). */
  flowDir: [number, number];
  /** Mid-river flow speed (m/s). */
  flowSpeed: number;
  /** Bridge rects spanning or overhanging this river. */
  bridges: Rect[];
  /** Broken bridge open-edge segments (world [x0, x1, z]) for deck-edge foam. */
  gapEdges: Array<{ x0: number; x1: number; z: number }>;
}

/** Runtime debug override (set via __dh.water({ look })). Null uses map's authored waterLook. */
let lookOverride: EffectiveWaterLook | null = null;

export function setWaterLookOverride(look: EffectiveWaterLook | null): EffectiveWaterLook | null {
  lookOverride = look;
  return lookOverride;
}

export function getWaterLookOverride(): EffectiveWaterLook | null {
  return lookOverride;
}

/** Resolve per-map natural water spec (supports both new `water` and legacy `waterLook: 'natural'`). */
export function resolveWaterSpec(sp?: ShapePlan | null): WaterSpec | null {
  if (sp?.fixed?.water?.look === 'natural') return sp.fixed.water;
  if (sp?.fixed?.waterLook === 'natural') return { look: 'natural', kind: 'river' };
  return null;
}

/** Active water visual style for a room shape (always 'old' on rooms without authored water/waterLook). */
export function effectiveWaterLook(sp?: ShapePlan | null): EffectiveWaterLook {
  if (resolveWaterSpec(sp)) {
    return lookOverride ?? 'natural';
  }
  return 'old';
}

/** Active natural water kind ('river' | 'canal' | 'pond') or null when using legacy water. */
export function effectiveWaterKind(sp?: ShapePlan | null): WaterKind | null {
  if (effectiveWaterLook(sp) !== 'natural') return null;
  return resolveWaterSpec(sp)?.kind ?? 'river';
}

/** True whenever this room uses natural water & natural water FX (river, canal, or pond). */
export function usesNewRiverBank(sp?: ShapePlan | null): boolean {
  return effectiveWaterLook(sp) !== 'old';
}

/** True when this spec uses the generalized W4 multi-kind / Xiapi water builder (waterMixedBank.ts). */
export function isEnhancedWaterSpec(spec: WaterSpec | null | undefined): boolean {
  if (!spec || spec.customSurface) return false;
  return Boolean(spec.zones?.length || spec.outer || spec.bankStyle || spec.outerFlood || (spec.kind === 'river' && spec.flow));
}

/** True when this room uses the W1 east-west natural river bank builder (earth steps, reeds, rocks — hj_broken_bridge & pro_bridge). */
export function usesNaturalRiver(sp?: ShapePlan | null): boolean {
  if (effectiveWaterKind(sp) !== 'river') return false;
  const spec = resolveWaterSpec(sp);
  return !isEnhancedWaterSpec(spec);
}

/** True when this room uses the W3 generalized single-kind canal/pond builder (hj_mill & ly_canal). */
export function usesNaturalCanal(sp?: ShapePlan | null): boolean {
  const k = effectiveWaterKind(sp);
  if (k !== 'canal' && k !== 'pond') return false;
  const spec = resolveWaterSpec(sp);
  return !isEnhancedWaterSpec(spec);
}

/** True when this room uses the W4 multi-kind / Xiapi water builder (xp_ferry, islands, yard_3, etc.). */
export function usesMixedWater(sp?: ShapePlan | null): boolean {
  if (effectiveWaterLook(sp) !== 'natural') return false;
  return isEnhancedWaterSpec(resolveWaterSpec(sp));
}

/** Single source of truth for water surface elevation (m) at world (x, z). */
export function waterLevelAt(sp: ShapePlan | null | undefined, x?: number, z?: number): number {
  const spec = resolveWaterSpec(sp);
  if (!spec || effectiveWaterLook(sp) === 'old') return OLD_WATER_Y;
  if (spec.zones?.length && x != null && z != null) {
    return resolveZoneWaterY(sp, spec, x, z);
  }
  if (spec.level != null) return spec.level;
  if (spec.kind === 'canal') return CANAL_WATER_Y;
  if (spec.kind === 'pond') return POND_WATER_Y;
  return NATURAL_WATER_Y;
}

/** Deterministic integer hash in [0, 1). */
function detHash(seed: number, k: number): number {
  let h = (Math.imul(seed | 0, 374761393) + Math.imul(k | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Partition a shoreline voxel span [X0..X1] into blocky macro-segments of 0.63–1.75 m,
 * each uniformly offset inward/outward by integer cells in [-3, +3] (±0.21 m max).
 * Bridge abutment spans listed in `flatSpans` stay flush (offset 0) so bridge decks meet the bank cleanly.
 */
export function planBankSegments(
  X0: number,
  X1: number,
  seed: number,
  flatSpans: ReadonlyArray<readonly [number, number]> = [],
): BankSegment[] {
  const out: BankSegment[] = [];
  if (X1 < X0) return out;
  const inFlat = (a: number, b: number) => flatSpans.some(([fa, fb]) => a <= fb && b >= fa);
  const clampOff = (v: number) => Math.max(-BANK_MAX_OFFSET_CELLS, Math.min(BANK_MAX_OFFSET_CELLS, v));
  let cur = X0;
  let idx = 0;
  let prevOff = 0;
  while (cur <= X1) {
    const rem = X1 - cur + 1;
    let len = BANK_SEG_MIN_CELLS + Math.floor(detHash(seed, idx * 17 + 3) * (BANK_SEG_MAX_CELLS - BANK_SEG_MIN_CELLS + 1));
    if (rem <= BANK_SEG_MAX_CELLS) {
      len = rem;
    } else if (rem - len < BANK_SEG_MIN_CELLS) {
      len = Math.max(BANK_SEG_MIN_CELLS, Math.floor(rem / 2));
    }
    const end = Math.min(X1, cur + len - 1);
    let off = 0;
    if (!inFlat(cur, end)) {
      // Pick non-zero integer block offset in {-3,-2,-1,+1,+2,+3}, varying cleanly from previous segment
      const r = detHash(seed, idx * 31 + 11);
      const choices = [-3, -2, -1, 1, 2, 3].filter(v => v !== prevOff && Math.abs(v - prevOff) <= 4);
      off = clampOff(choices[Math.floor(r * choices.length) % choices.length] ?? 1);
    }
    prevOff = off;
    out.push({
      x0: cur,
      x1: end,
      lenM: (end - cur + 1) * RIVER_CELL,
      offsetCells: off,
      offsetM: +(off * RIVER_CELL).toFixed(4),
    });
    cur = end + 1;
    idx++;
  }
  return out;
}

/** Identify the continuous main east-west water channel on a natural-river room shape. */
export function findNaturalRiverSpan(sp: ShapePlan | null | undefined): RiverSpan | null {
  if (!sp || !usesNaturalRiver(sp)) return null;
  const waterPits = sp.pits.filter(p => p.kind === 'water');
  if (!waterPits.length) return null;
  // Pick the widest continuous east-west channel touching the arena width (e.g. rows 10..13 on hj_broken_bridge)
  let main = waterPits[0];
  let bestW = main.x1 - main.x0;
  for (let i = 1; i < waterPits.length; i++) {
    const w = waterPits[i].x1 - waterPits[i].x0;
    if (w > bestW) {
      bestW = w;
      main = waterPits[i];
    }
  }
  const z0 = main.z0;
  const z1 = main.z1;
  const bridges = sp.bridges.filter(b => b.z0 < z1 + 0.25 && b.z1 > z0 - 0.25);
  const gapEdges: Array<{ x0: number; x1: number; z: number }> = [];
  for (const b of bridges) {
    // Inner edges of broken bridge stubs projecting over the river channel
    if (b.z1 > z0 + 0.2 && b.z1 < z1 - 0.2) gapEdges.push({ x0: b.x0, x1: b.x1, z: b.z1 });
    if (b.z0 > z0 + 0.2 && b.z0 < z1 - 0.2) gapEdges.push({ x0: b.x0, x1: b.x1, z: b.z0 });
  }
  return {
    innerX0: sp.box.x0,
    innerX1: sp.box.x1,
    x0: sp.box.x0 - RIVER_EXT_M,
    x1: sp.box.x1 + RIVER_EXT_M,
    z0,
    z1,
    waterY: NATURAL_WATER_Y,
    flowDir: [NATURAL_FLOW_DIR[0], NATURAL_FLOW_DIR[1]],
    flowSpeed: NATURAL_FLOW_SPEED,
    bridges,
    gapEdges,
  };
}

/** Safe inner rectangle passed to farHorizon so Layer-1 props never spawn inside extended rivers or canals. */
export function naturalRiverHorizonInner(sp: ShapePlan | null | undefined): Rect | undefined {
  const span = findNaturalRiverSpan(sp);
  if (span && sp) {
    return {
      x0: span.x0 - 4.0,
      x1: span.x1 + 4.0,
      z0: sp.box.z0 - 8.0,
      z1: sp.box.z1 + 6.0,
    };
  }
  if (!sp || (!usesNaturalCanal(sp) && !usesMixedWater(sp))) return undefined;
  const spec = resolveWaterSpec(sp);
  if (!spec || spec.customSurface) return undefined;
  const body = analyzeWaterBody(sp, spec);
  if (!body || !body.wallOpenings.length) return undefined;
  // Clamp horizon inner pushback for broad flood aprons so farHorizon still frames the skyline cleanly
  const maxReach = 34.0;
  return {
    x0: Math.max(sp.box.x0 - maxReach, Math.min(sp.box.x0 - 6.0, body.bounds.x0 - 4.0)),
    x1: Math.min(sp.box.x1 + maxReach, Math.max(sp.box.x1 + 6.0, body.bounds.x1 + 4.0)),
    z0: Math.max(sp.box.z0 - maxReach, Math.min(sp.box.z0 - 8.0, body.bounds.z0 - 4.0)),
    z1: Math.min(sp.box.z1 + maxReach, Math.max(sp.box.z1 + 6.0, body.bounds.z1 + 4.0)),
  };
}

/** World-space outer water clearance rectangles (for skipping outer props/buildings overlapping extended canals/rivers). */
export function naturalWaterClearRects(sp: ShapePlan | null | undefined, bankPad = 2.0): Rect[] {
  const r = naturalRiverClearRect(sp, bankPad);
  if (r) return [r];
  if (!sp || (!usesNaturalCanal(sp) && !usesMixedWater(sp))) return [];
  const spec = resolveWaterSpec(sp);
  if (!spec || spec.customSurface) return [];
  const body = analyzeWaterBody(sp, spec);
  if (!body) return [];
  if (usesMixedWater(sp)) {
    const ext = 26.0;
    const out: Rect[] = [];
    for (const op of body.wallOpenings) {
      if (op.side === 'N') out.push({ x0: op.a0 - bankPad, x1: op.a1 + bankPad, z0: op.coord - ext, z1: op.coord + 0.5 });
      else if (op.side === 'S') out.push({ x0: op.a0 - bankPad, x1: op.a1 + bankPad, z0: op.coord - 0.5, z1: op.coord + ext });
      else if (op.side === 'W') out.push({ x0: op.coord - ext, x1: op.coord + 0.5, z0: op.a0 - bankPad, z1: op.a1 + bankPad });
      else if (op.side === 'E') out.push({ x0: op.coord - 0.5, x1: op.coord + ext, z0: op.a0 - bankPad, z1: op.a1 + bankPad });
    }
    return out;
  }
  return body.segments
    .filter(s => s.outer)
    .map(s => ({
      x0: s.x0 - bankPad,
      x1: s.x1 + bankPad,
      z0: s.z0 - bankPad,
      z1: s.z1 + bankPad,
    }));
}

/** World-space river clearance rectangle (for skipping outer wheat fields, bluffs, and grass cards). */
export function naturalRiverClearRect(sp: ShapePlan | null | undefined, bankPad = 2.4): Rect | null {
  const span = findNaturalRiverSpan(sp);
  if (!span) return null;
  return {
    x0: span.x0 - 2.0,
    x1: span.x1 + 2.0,
    z0: span.z0 - bankPad,
    z1: span.z1 + bankPad,
  };
}
