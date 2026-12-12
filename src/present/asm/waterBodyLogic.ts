// Pure generalized natural-water body analysis, multi-segment flow field, and shoreline SDF logic (W3 Section 1).
// Supports arbitrary water shapes: N-S canals, E-W canals, L-bends (continuous curved corner flow),
// multi-segment / disconnected water bodies, and drainable sluice spans ('wwww').
// Zero Three.js or DOM dependencies — safe to import anywhere and test directly in vitest.
import type { Rect } from './types';
import type { ShapePlan } from './roomShape';
import type { NaturalWaterPreset } from '../look/waterNaturalLogic';

export type WaterKind = 'river' | 'canal' | 'pond';

export type WaterOuterMode = 'extend' | 'flood' | 'enclose';
export type WaterBankStyle = 'earth' | 'ice' | 'stone';

export interface WaterZoneSpec {
  /** Map-grid cell rectangle [col0, row0, col1, row1] (inclusive cell indices). */
  cells: readonly [number, number, number, number];
  /** Water kind for this zone ('river' | 'canal' | 'pond'). */
  kind: WaterKind;
  /** Optional explicit flow direction [dx, dz] for water inside this zone. */
  flow?: readonly [number, number];
  /** Optional relative speed multiplier (default inferred from kind). */
  speedMul?: number;
  /** Optional base water surface elevation override (m) for this zone. */
  level?: number;
  /** Optional perimeter sides ('N' | 'S' | 'W' | 'E') kept as closed stone canal banks even when touching sp.box. */
  closedSides?: readonly ('N' | 'S' | 'W' | 'E')[];
}

export interface WaterSpec {
  look: 'natural';
  kind: WaterKind;
  /** Optional explicit primary flow vector [dx, dz]; auto-inferred per segment when omitted. */
  flow?: readonly [number, number];
  /** Optional wave/flow preset override. */
  preset?: NaturalWaterPreset;
  /** Optional base water surface elevation override (m). */
  level?: number;
  /** Optional custom outer extension distance (m) for open arena edges. */
  extM?: number;
  /** True when the map's own rig handles mounting the water surface (e.g. hj_mill dynamic headrace). */
  customSurface?: boolean;
  /**
   * Optional per-region water kind / flow overrides in map cell coordinates [c0, r0, c1, r1] (inclusive).
   * Enables mixed water types within a single map (e.g. main river + bluestone side canals on `islands`).
   */
  zones?: readonly WaterZoneSpec[];
  /**
   * Outer world water connection style:
   * - 'extend' (default): pierces arena perimeter walls and extends channels outward.
   * - 'flood': Xiapi-style surrounding floodwater sea; perimeter water edges open seamlessly into the outer water.
   * - 'enclose': courtyard pond enclosed on all 4 sides by bluestone coping just outside perimeter-touching edges.
   */
  outer?: WaterOuterMode;
  /** Optional bank style hint ('earth' | 'ice' | 'stone'). */
  bankStyle?: WaterBankStyle;
  /** Optional outer floodwater apron (used in Xiapi locales where outer terrain is flooded city water). */
  outerFlood?: boolean;
}

/** Default surface height (m) for natural rivers. */
export const RIVER_WATER_Y = -0.25;
/** Default surface height (m) for man-made stone canals & moats (deep, ~0.35 m = 5 voxels below bank top). */
export const CANAL_WATER_Y = -0.35;
/** Default surface height (m) for courtyard ponds (near-flush with coping). */
export const POND_WATER_Y = -0.21;
/** Default mid-channel surface flow speed (m/s) for rivers. */
export const RIVER_FLOW_SPEED = 1.55;
/** Default mid-channel surface flow speed (m/s) for swift straight canals. */
export const CANAL_FLOW_SPEED = 2.25;
/** Default surface flow speed (m/s) for calm courtyard ponds. */
export const POND_FLOW_SPEED = 0.14;
/** Default outer extension distance (m) past arena perimeter walls for open canals. */
export const CANAL_EXT_M = 28.0;
/** Standard map-cell size (m), matching roomMaps.ts MAP_CELL. */
export const WATER_MAP_CELL = 1.96;

export function defaultWaterYForKind(kind: WaterKind): number {
  return kind === 'canal' ? CANAL_WATER_Y : kind === 'pond' ? POND_WATER_Y : RIVER_WATER_Y;
}

export function defaultSpeedForKind(kind: WaterKind): number {
  return kind === 'canal' ? CANAL_FLOW_SPEED : kind === 'pond' ? POND_FLOW_SPEED : RIVER_FLOW_SPEED;
}

export interface WaterSegment {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Nominal downstream unit vector [dx, dz] for this segment. */
  flowDir: [number, number];
  /** Relative speed multiplier (default 1.0). */
  speedMul?: number;
  /** Optional per-segment water kind override (defaults to plan.kind). */
  kind?: WaterKind;
  /** Optional per-segment surface Y override (m; defaults to plan.waterY). */
  waterY?: number;
  /** Edges open to outside-arena extension or joined to another segment (no bank wall / shore SDF edge). */
  openN?: boolean;
  openS?: boolean;
  openW?: boolean;
  openE?: boolean;
  /** True if this segment is outside the arena wall (uses coarser mesh tessellation). */
  outer?: boolean;
  /** True if this outer segment is part of a broad surrounding floodwater sea (coarser tessellation). */
  floodApron?: boolean;
  /** Edges touching the arena perimeter that should be closed with exterior coping (outer: 'enclose'). */
  encloseN?: boolean;
  encloseS?: boolean;
  encloseW?: boolean;
  encloseE?: boolean;
}

export interface WallOpening {
  side: 'N' | 'S' | 'W' | 'E';
  /** Span along the perpendicular axis (X for N/S walls, Z for W/E walls), in metres. */
  a0: number;
  a1: number;
  /** World coordinate of the arena edge (z0/z1 or x0/x1). */
  coord: number;
}

export interface WaterBodyPlan {
  kind: WaterKind;
  segments: WaterSegment[];
  bounds: Rect;
  waterY: number;
  flowSpeed: number;
  preset: NaturalWaterPreset;
  bridges: Rect[];
  stones: Rect[];
  drainRects: Rect[];
  wallOpenings: WallOpening[];
  /** Primary representative flow direction [dx, dz]. */
  primaryFlow: [number, number];
  /** True when segments contain multiple water kinds or per-segment levels/outer modes. */
  mixedKind?: boolean;
  /** Outer connection mode resolved from spec. */
  outerMode?: WaterOuterMode;
  /** Bank style resolved from spec. */
  bankStyle?: WaterBankStyle;
}

export interface WaterFieldSample {
  shoreDist: number;
  fx: number;
  fz: number;
  speed01: number;
  canalMix?: number;
  pondMix?: number;
  surfaceY?: number;
}

export interface WaterFieldData {
  rgba: Uint8Array;
  rect: [number, number, number, number];
  width: number;
  height: number;
  canalMix: Float32Array;
  pondMix: Float32Array;
  surfaceY: Float32Array;
}

/** Resolve the authored WaterZoneSpec (if any) containing world point (x, z) on a map ShapePlan. */
export function waterZoneAt(
  sp: ShapePlan | null | undefined,
  spec: WaterSpec | null | undefined,
  x: number,
  z: number,
): WaterZoneSpec | null {
  if (!sp || !spec?.zones?.length) return null;
  const col = Math.floor((x - sp.box.x0) / WATER_MAP_CELL);
  const row = Math.floor((z - sp.box.z0) / WATER_MAP_CELL);
  for (let i = 0; i < spec.zones.length; i++) {
    const zSpec = spec.zones[i];
    const [c0, r0, c1, r1] = zSpec.cells;
    if (col >= c0 && col <= c1 && row >= r0 && row <= r1) return zSpec;
  }
  return null;
}

/** Resolve the effective water surface elevation (m) at world (x, z) for a WaterSpec (supporting per-zone kinds). */
export function resolveZoneWaterY(
  sp: ShapePlan | null | undefined,
  spec: WaterSpec,
  x?: number,
  z?: number,
): number {
  if (x != null && z != null && spec.zones?.length) {
    const zSpec = waterZoneAt(sp, spec, x, z);
    if (zSpec) return zSpec.level ?? defaultWaterYForKind(zSpec.kind);
  }
  return spec.level ?? defaultWaterYForKind(spec.kind);
}

const EPS = 0.12;

function rectsTouch(a: Rect, b: Rect): boolean {
  const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const oz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  return (ox > EPS && Math.abs(a.z1 - b.z0) <= EPS)
    || (ox > EPS && Math.abs(a.z0 - b.z1) <= EPS)
    || (oz > EPS && Math.abs(a.x1 - b.x0) <= EPS)
    || (oz > EPS && Math.abs(a.x0 - b.x1) <= EPS)
    || (ox > EPS && oz > EPS);
}

function norm2(x: number, z: number): [number, number] {
  const len = Math.hypot(x, z);
  return len > 1e-5 ? [x / len, z / len] : [1, 0];
}

/** Merge aligned collinear water rectangles (e.g. pit rows split by a drainable 'wwww' row) into clean channel spans. */
function mergeAlignedRects(rects: Rect[]): Rect[] {
  const list = rects.map(r => ({ ...r }));
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < list.length && !changed; i++) {
      for (let j = i + 1; j < list.length && !changed; j++) {
        const a = list[i], b = list[j];
        // Same X span, touching or overlapping in Z
        if (Math.abs(a.x0 - b.x0) < EPS && Math.abs(a.x1 - b.x1) < EPS && a.z0 <= b.z1 + EPS && b.z0 <= a.z1 + EPS) {
          list[i] = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) };
          list.splice(j, 1);
          changed = true;
        }
        // Same Z span, touching or overlapping in X
        else if (Math.abs(a.z0 - b.z0) < EPS && Math.abs(a.z1 - b.z1) < EPS && a.x0 <= b.x1 + EPS && b.x0 <= a.x1 + EPS) {
          list[i] = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1) };
          list.splice(j, 1);
          changed = true;
        }
      }
    }
  }
  return list;
}

/**
 * Merge grid cells tagged with identical (kind, flowDir, speedMul, waterY) keys into maximal clean rectangles.
 */
interface TaggedCell {
  kind: WaterKind;
  flowDir: [number, number];
  speedMul: number;
  waterY: number;
  closedSides: string;
  key: string;
}

function decomposeMixedWaterCells(
  sp: ShapePlan,
  spec: WaterSpec,
  rawRects: readonly Rect[],
): WaterSegment[] {
  const bx = sp.box;
  const cols = Math.max(1, Math.round((bx.x1 - bx.x0) / WATER_MAP_CELL));
  const rows = Math.max(1, Math.round((bx.z1 - bx.z0) / WATER_MAP_CELL));
  const baseFlow: [number, number] = spec.flow ? norm2(spec.flow[0], spec.flow[1]) : [0, 1];
  const baseWaterY = spec.level ?? defaultWaterYForKind(spec.kind);
  const baseSpeed = defaultSpeedForKind(spec.kind);

  const grid: Array<Array<TaggedCell | null>> = Array.from({ length: rows }, () => Array<TaggedCell | null>(cols).fill(null));

  for (let r = 0; r < rows; r++) {
    const cz = bx.z0 + (r + 0.5) * WATER_MAP_CELL;
    for (let c = 0; c < cols; c++) {
      const cx = bx.x0 + (c + 0.5) * WATER_MAP_CELL;
      const inWater = rawRects.some(q => cx >= q.x0 - 0.05 && cx <= q.x1 + 0.05 && cz >= q.z0 - 0.05 && cz <= q.z1 + 0.05);
      if (!inWater) continue;

      let kind: WaterKind = spec.kind;
      let flowDir: [number, number] = [baseFlow[0], baseFlow[1]];
      let speedMul = 1.0;
      let waterY = baseWaterY;
      let closedSides = '';

      if (spec.zones?.length) {
        for (let zi = 0; zi < spec.zones.length; zi++) {
          const z = spec.zones[zi];
          const [c0, r0, c1, r1] = z.cells;
          if (c >= c0 && c <= c1 && r >= r0 && r <= r1) {
            kind = z.kind;
            flowDir = z.flow ? norm2(z.flow[0], z.flow[1]) : [baseFlow[0], baseFlow[1]];
            waterY = z.level ?? defaultWaterYForKind(z.kind);
            speedMul = z.speedMul ?? (defaultSpeedForKind(z.kind) / Math.max(0.1, baseSpeed));
            closedSides = z.closedSides?.length ? [...z.closedSides].sort().join('') : '';
            break;
          }
        }
      }

      const key = `${kind}|${flowDir[0].toFixed(3)},${flowDir[1].toFixed(3)}|${speedMul.toFixed(2)}|${waterY.toFixed(3)}|${closedSides}`;
      grid[r][c] = { kind, flowDir, speedMul, waterY, closedSides, key };
    }
  }

  // Merge contiguous runs per row, then stack matching X-spans across rows (exact maximal rectangles)
  type ActiveRun = { c0: number; c1: number; r0: number; cell: TaggedCell };
  let active: ActiveRun[] = [];
  const segs: WaterSegment[] = [];
  const emit = (run: ActiveRun, r1: number) => {
    const cs = run.cell.closedSides;
    segs.push({
      x0: +(bx.x0 + run.c0 * WATER_MAP_CELL).toFixed(4),
      x1: +(bx.x0 + (run.c1 + 1) * WATER_MAP_CELL).toFixed(4),
      z0: +(bx.z0 + run.r0 * WATER_MAP_CELL).toFixed(4),
      z1: +(bx.z0 + (r1 + 1) * WATER_MAP_CELL).toFixed(4),
      flowDir: [run.cell.flowDir[0], run.cell.flowDir[1]],
      speedMul: run.cell.speedMul,
      kind: run.cell.kind,
      waterY: run.cell.waterY,
      ...(cs.includes('N') ? { encloseN: true } : {}),
      ...(cs.includes('S') ? { encloseS: true } : {}),
      ...(cs.includes('W') ? { encloseW: true } : {}),
      ...(cs.includes('E') ? { encloseE: true } : {}),
    });
  };

  for (let r = 0; r < rows; r++) {
    const next: ActiveRun[] = [];
    for (let c = 0; c < cols;) {
      const cell = grid[r][c];
      if (!cell) { c++; continue; }
      let e = c;
      while (e + 1 < cols && grid[r][e + 1]?.key === cell.key) e++;
      const idx = active.findIndex(a => a.c0 === c && a.c1 === e && a.cell.key === cell.key);
      if (idx >= 0) {
        next.push(active.splice(idx, 1)[0]);
      } else {
        next.push({ c0: c, c1: e, r0: r, cell });
      }
      c = e + 1;
    }
    for (const a of active) emit(a, r - 1);
    active = next;
  }
  for (const a of active) emit(a, rows - 1);
  return segs;
}

/** Build non-overlapping near + far surrounding floodwater apron segments outside an inner box. */
function buildFloodApronSegments(
  innerBox: Rect,
  flowDir: [number, number],
  waterY: number,
  nearPadM = 16.0,
  farExtentM = 68.0,
): WaterSegment[] {
  const nx0 = Math.max(-farExtentM, innerBox.x0 - nearPadM);
  const nx1 = Math.min(farExtentM, innerBox.x1 + nearPadM);
  const nz0 = Math.max(-farExtentM, innerBox.z0 - nearPadM);
  const nz1 = Math.min(farExtentM, innerBox.z1 + nearPadM);
  const mk = (x0: number, x1: number, z0: number, z1: number, far: boolean): WaterSegment => ({
    x0, x1, z0, z1,
    flowDir: [flowDir[0], flowDir[1]],
    speedMul: 0.85,
    kind: 'river',
    waterY,
    openN: true, openS: true, openW: true, openE: true,
    outer: true,
    floodApron: far,
  });
  const out: WaterSegment[] = [
    // Near outer ring (detailed waves right outside walls & river exits, zero overlap!)
    mk(nx0, nx1, nz0, innerBox.z0, false),           // Near North
    mk(nx0, nx1, innerBox.z1, nz1, false),           // Near South
    mk(nx0, innerBox.x0, innerBox.z0, innerBox.z1, false), // Near West
    mk(innerBox.x1, nx1, innerBox.z0, innerBox.z1, false), // Near East
    // Far horizon collar (coarse tessellation out to ±68 m, zero overlap!)
    mk(-farExtentM, farExtentM, -farExtentM, nz0, true), // Far North
    mk(-farExtentM, farExtentM, nz1, farExtentM, true),  // Far South
    mk(-farExtentM, nx0, nz0, nz1, true),                // Far West
    mk(nx1, farExtentM, nz0, nz1, true),                 // Far East
  ];
  return out.filter(s => s.x1 > s.x0 + 0.1 && s.z1 > s.z0 + 0.1);
}

/**
 * Analyze any ShapePlan's water & drainable flood rects into a unified WaterBodyPlan with
 * inferred flow directions, wall openings, per-zone kinds, and outer extensions.
 */
export function analyzeWaterBody(sp: ShapePlan | null | undefined, spec: WaterSpec): WaterBodyPlan | null {
  if (!sp) return null;
  const rawRects: Rect[] = [];
  for (const p of sp.pits) {
    if (p.kind === 'water' || p.kind === 'flood') rawRects.push(p);
  }
  const drainRects: Rect[] = [];
  for (const s of sp.fixed?.sunk ?? []) {
    if (s.kind === 'flood') {
      drainRects.push({ ...s });
      // Include flood causeways in the continuous water channel if not already covered by sp.pits
      if (!rawRects.some(r => r.x0 <= s.x0 + EPS && r.x1 >= s.x1 - EPS && r.z0 <= s.z0 + EPS && r.z1 >= s.z1 - EPS)) {
        rawRects.push({ ...s });
      }
    }
  }
  if (!rawRects.length) return null;

  const isEnhanced = Boolean(spec.zones?.length || spec.outer || spec.bankStyle || spec.outerFlood);
  const bx = sp.box;
  const outerMode: WaterOuterMode = spec.outer ?? (spec.kind === 'pond' ? 'enclose' : 'extend');
  const extM = spec.extM ?? (spec.kind === 'canal' ? CANAL_EXT_M : spec.kind === 'pond' ? 0 : 44.0);
  const segments: WaterSegment[] = [];
  const wallOpenings: WallOpening[] = [];

  if (!isEnhanced) {
    // Legacy W3 single-kind path (100% untouched for hj_mill & ly_canal)
    const merged = mergeAlignedRects(rawRects);
    const inferFlow = (r: Rect): [number, number] => {
      if (spec.flow) return norm2(spec.flow[0], spec.flow[1]);
      const w = r.x1 - r.x0;
      const d = r.z1 - r.z0;
      if (d > w * 1.15) return [0, 1];
      if (w > d * 1.15) return [1, 0];
      return [1, 0];
    };

    for (const r of merged) {
      const touchN = Math.abs(r.z0 - bx.z0) <= EPS;
      const touchS = Math.abs(r.z1 - bx.z1) <= EPS;
      const touchW = Math.abs(r.x0 - bx.x0) <= EPS;
      const touchE = Math.abs(r.x1 - bx.x1) <= EPS;
      const fDir = inferFlow(r);
      const seg: WaterSegment = {
        x0: r.x0,
        x1: r.x1,
        z0: r.z0,
        z1: r.z1,
        flowDir: fDir,
        openN: touchN && extM > 0,
        openS: touchS && extM > 0,
        openW: touchW && extM > 0,
        openE: touchE && extM > 0,
      };
      segments.push(seg);

      if (extM > 0 && spec.kind !== 'pond') {
        if (touchN) {
          wallOpenings.push({ side: 'N', a0: r.x0, a1: r.x1, coord: bx.z0 });
          segments.push({ x0: r.x0, x1: r.x1, z0: bx.z0 - extM, z1: bx.z0, flowDir: fDir, openN: true, openS: true, outer: true });
        }
        if (touchS) {
          wallOpenings.push({ side: 'S', a0: r.x0, a1: r.x1, coord: bx.z1 });
          segments.push({ x0: r.x0, x1: r.x1, z0: bx.z1, z1: bx.z1 + extM, flowDir: fDir, openN: true, openS: true, outer: true });
        }
        if (touchW) {
          wallOpenings.push({ side: 'W', a0: r.z0, a1: r.z1, coord: bx.x0 });
          segments.push({ x0: bx.x0 - extM, x1: bx.x0, z0: r.z0, z1: r.z1, flowDir: fDir, openW: true, openE: true, outer: true });
        }
        if (touchE) {
          wallOpenings.push({ side: 'E', a0: r.z0, a1: r.z1, coord: bx.x1 });
          segments.push({ x0: bx.x1, x1: bx.x1 + extM, z0: r.z0, z1: r.z1, flowDir: fDir, openW: true, openE: true, outer: true });
        }
      }
    }
  } else {
    // Enhanced W4 multi-kind / Xiapi path
    const innerSegs = decomposeMixedWaterCells(sp, spec, rawRects);
    const baseFlow: [number, number] = spec.flow ? norm2(spec.flow[0], spec.flow[1]) : [0, 1];
    const baseWaterY = spec.level ?? defaultWaterYForKind(spec.kind);

    for (const seg of innerSegs) {
      const touchN = Math.abs(seg.z0 - bx.z0) <= EPS;
      const touchS = Math.abs(seg.z1 - bx.z1) <= EPS;
      const touchW = Math.abs(seg.x0 - bx.x0) <= EPS;
      const touchE = Math.abs(seg.x1 - bx.x1) <= EPS;

      if (outerMode === 'enclose') {
        seg.openN = false;
        seg.openS = false;
        seg.openW = false;
        seg.openE = false;
        if (touchN) seg.encloseN = true;
        if (touchS) seg.encloseS = true;
        if (touchW) seg.encloseW = true;
        if (touchE) seg.encloseE = true;
      } else {
        const allowOpen = outerMode === 'flood' || extM > 0;
        seg.openN = touchN && allowOpen && !seg.encloseN;
        seg.openS = touchS && allowOpen && !seg.encloseS;
        seg.openW = touchW && allowOpen && !seg.encloseW;
        seg.openE = touchE && allowOpen && !seg.encloseE;
        if (!touchN) seg.encloseN = false;
        if (!touchS) seg.encloseS = false;
        if (!touchW) seg.encloseW = false;
        if (!touchE) seg.encloseE = false;
        if (seg.openN) wallOpenings.push({ side: 'N', a0: seg.x0, a1: seg.x1, coord: bx.z0 });
        if (seg.openS) wallOpenings.push({ side: 'S', a0: seg.x0, a1: seg.x1, coord: bx.z1 });
        if (seg.openW) wallOpenings.push({ side: 'W', a0: seg.z0, a1: seg.z1, coord: bx.x0 });
        if (seg.openE) wallOpenings.push({ side: 'E', a0: seg.z0, a1: seg.z1, coord: bx.x1 });
      }
      segments.push(seg);

      // Non-flood standard extension tubes (when outerFlood is not replacing them with a unified apron)
      if (outerMode === 'extend' && !spec.outerFlood && extM > 0) {
        if (seg.openN) segments.push({ x0: seg.x0, x1: seg.x1, z0: bx.z0 - extM, z1: bx.z0, flowDir: seg.flowDir, kind: seg.kind, waterY: seg.waterY, speedMul: seg.speedMul, openN: true, openS: true, outer: true });
        if (seg.openS) segments.push({ x0: seg.x0, x1: seg.x1, z0: bx.z1, z1: bx.z1 + extM, flowDir: seg.flowDir, kind: seg.kind, waterY: seg.waterY, speedMul: seg.speedMul, openN: true, openS: true, outer: true });
        if (seg.openW) segments.push({ x0: bx.x0 - extM, x1: bx.x0, z0: seg.z0, z1: seg.z1, flowDir: seg.flowDir, kind: seg.kind, waterY: seg.waterY, speedMul: seg.speedMul, openW: true, openE: true, outer: true });
        if (seg.openE) segments.push({ x0: bx.x1, x1: bx.x1 + extM, z0: seg.z0, z1: seg.z1, flowDir: seg.flowDir, kind: seg.kind, waterY: seg.waterY, speedMul: seg.speedMul, openW: true, openE: true, outer: true });
      }
    }

    // Surrounding Xiapi floodwater sea: non-overlapping near+far outer strips (zero overlap with inner water!)
    if (outerMode === 'flood' || spec.outerFlood) {
      const apronInnerBox: Rect = outerMode === 'enclose'
        // For enclosed courtyard ponds (yard_3), keep the outer Xiapi sea strictly outside the courtyard stone bank BK!
        ? { x0: bx.x0 - 1.85, x1: bx.x1 + 1.85, z0: bx.z0 - 1.85, z1: bx.z1 + 1.75 }
        : bx;
      const apronY = outerMode === 'enclose' ? -0.34 : baseWaterY;
      const apronFlow: [number, number] = outerMode === 'enclose' ? [0, 1] : baseFlow;
      segments.push(...buildFloodApronSegments(apronInnerBox, apronFlow, apronY, 16.0, 68.0));
    }
  }

  // Mark internal shared seams between touching segments as open so no artificial bank foam forms at L-corners or junctions
  for (let i = 0; i < segments.length; i++) {
    const a = segments[i];
    for (let j = 0; j < segments.length; j++) {
      if (i === j) continue;
      const b = segments[j];
      if (a.outer && b.outer) continue;
      // Never open an enclosed edge into an outer flood apron
      if (outerMode === 'enclose' && Boolean(a.outer) !== Boolean(b.outer)) continue;
      if (!rectsTouch(a, b)) continue;
      const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const oz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
      if (ox > EPS && Math.abs(a.z0 - b.z1) <= EPS && !(a.encloseN && b.outer)) a.openN = true;
      if (ox > EPS && Math.abs(a.z1 - b.z0) <= EPS && !(a.encloseS && b.outer)) a.openS = true;
      if (oz > EPS && Math.abs(a.x0 - b.x1) <= EPS && !(a.encloseW && b.outer)) a.openW = true;
      if (oz > EPS && Math.abs(a.x1 - b.x0) <= EPS && !(a.encloseE && b.outer)) a.openE = true;
    }
  }

  const bounds: Rect = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const s of segments) {
    bounds.x0 = Math.min(bounds.x0, s.x0);
    bounds.x1 = Math.max(bounds.x1, s.x1);
    bounds.z0 = Math.min(bounds.z0, s.z0);
    bounds.z1 = Math.max(bounds.z1, s.z1);
  }

  const innerSegsOnly = segments.filter(s => !s.outer);
  const hitsAny = (q: Rect) => innerSegsOnly.some(s => q.x0 < s.x1 + 0.25 && q.x1 > s.x0 - 0.25 && q.z0 < s.z1 + 0.25 && q.z1 > s.z0 - 0.25);
  const bridges = sp.bridges.filter(hitsAny);
  const stones = (sp.stones ?? []).filter(hitsAny);

  const waterY = spec.level ?? defaultWaterYForKind(spec.kind);
  const flowSpeed = defaultSpeedForKind(spec.kind);
  const preset: NaturalWaterPreset = spec.preset ?? (spec.kind === 'pond' ? 'calm' : 'swift');
  const largestInner = innerSegsOnly.reduce<WaterSegment | null>(
    (best, s) => (!best || (s.x1 - s.x0) * (s.z1 - s.z0) > (best.x1 - best.x0) * (best.z1 - best.z0) ? s : best),
    null,
  );
  const primaryFlow: [number, number] = spec.flow
    ? norm2(spec.flow[0], spec.flow[1])
    : (largestInner?.flowDir ?? segments[0]?.flowDir ?? [1, 0]);
  const hasMixed = isEnhanced && (
    Boolean(spec.zones?.length)
    || segments.some(s => (s.kind ?? spec.kind) !== spec.kind || (s.waterY != null && Math.abs(s.waterY - waterY) > 1e-4))
  );

  return {
    kind: spec.kind,
    segments,
    bounds,
    waterY,
    flowSpeed,
    preset,
    bridges,
    stones,
    drainRects,
    wallOpenings,
    primaryFlow,
    ...(hasMixed ? { mixedKind: true } : {}),
    ...(isEnhanced ? { outerMode, bankStyle: spec.bankStyle ?? (spec.kind === 'river' ? 'earth' : 'stone') } : {}),
  };
}

/** Check if world (wx, wz) lies inside any segment of a water body. */
function pointInSegments(segs: readonly WaterSegment[], wx: number, wz: number, pad = 0): boolean {
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (wx >= s.x0 - pad && wx <= s.x1 + pad && wz >= s.z0 - pad && wz <= s.z1 + pad) return true;
  }
  return false;
}

/** Distance from point (px, pz) to axis-aligned segment [(ax, az)-(bx, bz)]. */
function distToSeg2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  if (l2 < 1e-8) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

interface BankEdge {
  ax: number; az: number; bx: number; bz: number;
}

/**
 * Extract true solid bank edges from a union of rectangular water segments:
 * splits each segment side into sub-intervals and discards any sub-interval that touches another water segment
 * or is explicitly marked open (outer extension).
 */
function extractSolidBankEdges(segs: readonly WaterSegment[]): BankEdge[] {
  const edges: BankEdge[] = [];
  const sampleStep = 0.25;
  const probeOut = 0.16;

  const emitSpan = (
    fixedAxis: 'x' | 'z',
    fixedVal: number,
    outDir: -1 | 1,
    t0: number,
    t1: number,
    isOpen: boolean,
    forceSolid = false,
  ) => {
    if (isOpen || t1 <= t0 + 0.05) return;
    if (forceSolid) {
      if (fixedAxis === 'x') edges.push({ ax: fixedVal, az: t0, bx: fixedVal, bz: t1 });
      else edges.push({ ax: t0, az: fixedVal, bx: t1, bz: fixedVal });
      return;
    }
    const n = Math.max(1, Math.ceil((t1 - t0) / sampleStep));
    const dt = (t1 - t0) / n;
    let runStart: number | null = null;
    for (let i = 0; i <= n; i++) {
      const solid = i < n && (() => {
        const tm = t0 + (i + 0.5) * dt;
        const px = fixedAxis === 'x' ? fixedVal + outDir * probeOut : tm;
        const pz = fixedAxis === 'z' ? fixedVal + outDir * probeOut : tm;
        return !pointInSegments(segs, px, pz, -0.01);
      })();
      if (solid && runStart === null) {
        runStart = t0 + i * dt;
      } else if (!solid && runStart !== null) {
        const runEnd = t0 + i * dt;
        if (fixedAxis === 'x') edges.push({ ax: fixedVal, az: runStart, bx: fixedVal, bz: runEnd });
        else edges.push({ ax: runStart, az: fixedVal, bx: runEnd, bz: fixedVal });
        runStart = null;
      }
    }
  };

  for (const s of segs) {
    // Only skip edge completely if it is an open outer mouth (NOT merely touching an L-corner neighbour partially!)
    const outerN = !!s.openN && !segs.some(o => o !== s && Math.abs(o.z1 - s.z0) <= EPS && o.x0 < s.x1 && o.x1 > s.x0);
    const outerS = !!s.openS && !segs.some(o => o !== s && Math.abs(o.z0 - s.z1) <= EPS && o.x0 < s.x1 && o.x1 > s.x0);
    const outerW = !!s.openW && !segs.some(o => o !== s && Math.abs(o.x1 - s.x0) <= EPS && o.z0 < s.z1 && o.z1 > s.z0);
    const outerE = !!s.openE && !segs.some(o => o !== s && Math.abs(o.x0 - s.x1) <= EPS && o.z0 < s.z1 && o.z1 > s.z0);
    emitSpan('z', s.z0, -1, s.x0, s.x1, outerN, !!s.encloseN);
    emitSpan('z', s.z1,  1, s.x0, s.x1, outerS, !!s.encloseS);
    emitSpan('x', s.x0, -1, s.z0, s.z1, outerW, !!s.encloseW);
    emitSpan('x', s.x1,  1, s.z0, s.z1, outerE, !!s.encloseE);
  }
  return edges;
}

/**
 * Rasterize a continuous, WebGL1-safe RGBA field texture for arbitrary water shapes:
 *   R: shoreDist (0..3.0 m -> 0..255) — exact distance to nearest solid bank wall
 *   G: smooth continuous flowDir.x * 0.5 + 0.5 (blurred across corners so L-bends turn smoothly!)
 *   B: smooth continuous flowDir.z * 0.5 + 0.5
 *   A: channelSpeed01 (parabolic wall-drag profile: ~0.52 at wall, 1.0 in mid-channel)
 */
export function buildWaterFieldRGBA(
  segments: readonly WaterSegment[],
  bounds: Rect,
  W = 256,
  H = 256,
  padM = 1.2,
  defaultKind: WaterKind = 'canal',
  defaultWaterY = CANAL_WATER_Y,
): WaterFieldData {
  const x0 = bounds.x0 - padM;
  const x1 = bounds.x1 + padM;
  const z0 = bounds.z0 - padM;
  const z1 = bounds.z1 + padM;
  const wM = Math.max(1, x1 - x0);
  const dM = Math.max(1, z1 - z0);

  const bankEdges = extractSolidBankEdges(segments);
  const count = W * H;
  const fxA = new Float32Array(count);
  const fzA = new Float32Array(count);
  const fxB = new Float32Array(count);
  const fzB = new Float32Array(count);
  const shoreArr = new Float32Array(count);
  const spdArr = new Float32Array(count);
  const canalA = new Float32Array(count);
  const canalB = new Float32Array(count);
  const pondA = new Float32Array(count);
  const pondB = new Float32Array(count);
  const surfYA = new Float32Array(count);
  const surfYB = new Float32Array(count);

  const hasPerSegKind = segments.some(s => (s.kind != null && s.kind !== defaultKind) || (s.waterY != null && Math.abs(s.waterY - defaultWaterY) > 1e-4));
  const blendSigma = hasPerSegKind ? 1.45 : 1.6; // metres: smooth transition radius across L-bends & junctions

  for (let iz = 0; iz < H; iz++) {
    const wz = z0 + ((iz + 0.5) / H) * dM;
    for (let ix = 0; ix < W; ix++) {
      const wx = x0 + ((ix + 0.5) / W) * wM;
      const idx = iz * W + ix;

      // 1) Exact Euclidean distance to nearest solid bank edge (0 outside water)
      const inside = pointInSegments(segments, wx, wz, 0.02);
      let dMin = 3.0;
      if (!inside) {
        dMin = 0;
      } else {
        for (let e = 0; e < bankEdges.length; e++) {
          const be = bankEdges[e];
          const d = distToSeg2D(wx, wz, be.ax, be.az, be.bx, be.bz);
          if (d < dMin) dMin = d;
        }
      }
      shoreArr[idx] = dMin;

      // 2) Smooth distance-weighted tangent flow & per-kind properties across all segments
      let sumX = 0, sumZ = 0, sumW = 0, sumSpd = 0;
      let sumCanal = 0, sumPond = 0, sumY = 0;
      const inInnerPond = hasPerSegKind && segments.some(s =>
        !s.outer && (s.kind ?? defaultKind) === 'pond'
        && wx >= s.x0 - 0.15 && wx <= s.x1 + 0.15 && wz >= s.z0 - 0.15 && wz <= s.z1 + 0.15,
      );
      for (let s = 0; s < segments.length; s++) {
        const seg = segments[s];
        if (inInnerPond && seg.outer) continue;
        const cx = Math.max(seg.x0, Math.min(seg.x1, wx));
        const cz = Math.max(seg.z0, Math.min(seg.z1, wz));
        const dist = Math.hypot(wx - cx, wz - cz);
        // Inner segments dominate over distant flood-apron segments so narrow side canals keep brisk purposeful flow
        const apronScale = seg.outer && hasPerSegKind ? (dist < 0.01 ? 1.0 : 0.35) : 1.0;
        const wt = (Math.exp(-(dist * dist) / (2 * blendSigma * blendSigma)) + (dist < 0.01 ? 0.85 : 0)) * apronScale;
        const segKind = seg.kind ?? defaultKind;
        const segY = seg.waterY ?? defaultWaterY;
        sumX += seg.flowDir[0] * wt;
        sumZ += seg.flowDir[1] * wt;
        sumSpd += (seg.speedMul ?? 1.0) * wt;
        sumCanal += (segKind === 'canal' ? 1 : 0) * wt;
        sumPond += (segKind === 'pond' ? 1 : 0) * wt;
        sumY += segY * wt;
        sumW += wt;
      }
      const [nfx, nfz] = sumW > 1e-6 ? norm2(sumX / sumW, sumZ / sumW) : [1, 0];
      fxA[idx] = nfx;
      fzA[idx] = nfz;
      canalA[idx] = sumW > 1e-6 ? sumCanal / sumW : (defaultKind === 'canal' ? 1 : 0);
      pondA[idx] = sumW > 1e-6 ? sumPond / sumW : (defaultKind === 'pond' ? 1 : 0);
      surfYA[idx] = sumW > 1e-6 ? sumY / sumW : defaultWaterY;
      const baseSpd = sumW > 1e-6 ? sumSpd / sumW : 1.0;
      // Parabolic wall-drag profile: 0.55 right at stone bank -> 1.0 by 1.2 m from wall
      const wallT = Math.max(0, Math.min(1, dMin / 1.2));
      const profile = 0.55 + 0.45 * (wallT * (2 - wallT));
      spdArr[idx] = Math.max(0, Math.min(1, baseSpd * profile));
    }
  }

  // 3) 4-pass separable box blur over (fx, fz) so any corner/junction turns with C2 smoothness
  const blurPass = (src: Float32Array, dst: Float32Array, radius: number) => {
    const tmp = new Float32Array(count);
    for (let iz = 0; iz < H; iz++) {
      const row = iz * W;
      for (let ix = 0; ix < W; ix++) {
        let acc = 0, n = 0;
        const a = Math.max(0, ix - radius), b = Math.min(W - 1, ix + radius);
        for (let k = a; k <= b; k++) { acc += src[row + k]; n++; }
        tmp[row + ix] = acc / n;
      }
    }
    for (let iz = 0; iz < H; iz++) {
      for (let ix = 0; ix < W; ix++) {
        let acc = 0, n = 0;
        const a = Math.max(0, iz - radius), b = Math.min(H - 1, iz + radius);
        for (let k = a; k <= b; k++) { acc += tmp[k * W + ix]; n++; }
        dst[iz * W + ix] = acc / n;
      }
    }
  };
  const radX = Math.max(1, Math.min(5, Math.round(W / 64)));
  blurPass(fxA, fxB, radX);
  blurPass(fzA, fzB, radX);
  blurPass(fxB, fxA, radX);
  blurPass(fzB, fzA, radX);
  if (hasPerSegKind) {
    blurPass(canalA, canalB, radX);
    blurPass(canalB, canalA, radX);
    blurPass(pondA, pondB, radX);
    blurPass(pondB, pondA, radX);
    blurPass(surfYA, surfYB, radX);
    blurPass(surfYB, surfYA, radX);
  }

  const rgba = new Uint8Array(count * 4);
  const MAX_D = 3.0;
  for (let i = 0; i < count; i++) {
    const [nfx, nfz] = norm2(fxA[i], fzA[i]);
    const k = i * 4;
    rgba[k] = Math.max(0, Math.min(255, Math.round((Math.min(shoreArr[i], MAX_D) / MAX_D) * 255)));
    rgba[k + 1] = Math.max(0, Math.min(255, Math.round((nfx * 0.5 + 0.5) * 255)));
    rgba[k + 2] = Math.max(0, Math.min(255, Math.round((nfz * 0.5 + 0.5) * 255)));
    rgba[k + 3] = Math.max(0, Math.min(255, Math.round(spdArr[i] * 255)));
  }

  return { rgba, rect: [x0, z0, 1 / wM, 1 / dM], width: W, height: H, canalMix: canalA, pondMix: pondA, surfaceY: surfYA };
}

/** Sample full CPU-side water field (including smooth per-kind blend & surface elevation) at world (wx, wz). */
export function sampleWaterFieldFull(field: WaterFieldData, wx: number, wz: number): Required<WaterFieldSample> {
  const { rgba, width: W, height: H, rect, canalMix, pondMix, surfaceY } = field;
  const u = Math.max(0, Math.min(0.9999, (wx - rect[0]) * rect[2])) * (W - 1);
  const v = Math.max(0, Math.min(0.9999, (wz - rect[1]) * rect[3])) * (H - 1);
  const x0 = Math.floor(u), z0 = Math.floor(v);
  const x1 = Math.min(W - 1, x0 + 1), z1 = Math.min(H - 1, z0 + 1);
  const tx = u - x0, tz = v - z0;
  const i00 = z0 * W + x0, i10 = z0 * W + x1, i01 = z1 * W + x0, i11 = z1 * W + x1;
  const k00 = i00 * 4, k10 = i10 * 4, k01 = i01 * 4, k11 = i11 * 4;
  const bilerpU8 = (c: number) => {
    const a = rgba[k00 + c] + (rgba[k10 + c] - rgba[k00 + c]) * tx;
    const b = rgba[k01 + c] + (rgba[k11 + c] - rgba[k01 + c]) * tx;
    return (a + (b - a) * tz) / 255;
  };
  const bilerpF = (arr: Float32Array) => {
    const a = arr[i00] + (arr[i10] - arr[i00]) * tx;
    const b = arr[i01] + (arr[i11] - arr[i01]) * tx;
    return a + (b - a) * tz;
  };
  const shoreDist = bilerpU8(0) * 3.0;
  const [fx, fz] = norm2(bilerpU8(1) * 2 - 1, bilerpU8(2) * 2 - 1);
  const speed01 = bilerpU8(3);
  return {
    shoreDist,
    fx,
    fz,
    speed01,
    canalMix: bilerpF(canalMix),
    pondMix: bilerpF(pondMix),
    surfaceY: bilerpF(surfaceY),
  };
}

/** Sample the CPU-side RGBA water field at world (wx, wz) with bilinear interpolation. */
export function sampleWaterField(
  rgba: Uint8Array,
  W: number,
  H: number,
  rect: readonly [number, number, number, number],
  wx: number,
  wz: number,
): WaterFieldSample {
  const u = Math.max(0, Math.min(0.9999, (wx - rect[0]) * rect[2])) * (W - 1);
  const v = Math.max(0, Math.min(0.9999, (wz - rect[1]) * rect[3])) * (H - 1);
  const x0 = Math.floor(u), z0 = Math.floor(v);
  const x1 = Math.min(W - 1, x0 + 1), z1 = Math.min(H - 1, z0 + 1);
  const tx = u - x0, tz = v - z0;
  const k00 = (z0 * W + x0) * 4, k10 = (z0 * W + x1) * 4;
  const k01 = (z1 * W + x0) * 4, k11 = (z1 * W + x1) * 4;
  const bilerp = (c: number) => {
    const a = rgba[k00 + c] + (rgba[k10 + c] - rgba[k00 + c]) * tx;
    const b = rgba[k01 + c] + (rgba[k11 + c] - rgba[k01 + c]) * tx;
    return (a + (b - a) * tz) / 255;
  };
  const shoreDist = bilerp(0) * 3.0;
  const [fx, fz] = norm2(bilerp(1) * 2 - 1, bilerp(2) * 2 - 1);
  const speed01 = bilerp(3);
  return { shoreDist, fx, fz, speed01 };
}
