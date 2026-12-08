// Pure generalized natural-water body analysis, multi-segment flow field, and shoreline SDF logic (W3 Section 1).
// Supports arbitrary water shapes: N-S canals, E-W canals, L-bends (continuous curved corner flow),
// multi-segment / disconnected water bodies, and drainable sluice spans ('wwww').
// Zero Three.js or DOM dependencies — safe to import anywhere and test directly in vitest.
import type { Rect } from './types';
import type { ShapePlan } from './roomShape';
import type { NaturalWaterPreset } from '../look/waterNaturalLogic';

export type WaterKind = 'river' | 'canal' | 'pond';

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
}

/** Default surface height (m) for man-made stone canals & moats (deep, ~0.35 m = 5 voxels below bank top). */
export const CANAL_WATER_Y = -0.35;
/** Default surface height (m) for courtyard ponds (near-flush with coping). */
export const POND_WATER_Y = -0.21;
/** Default mid-channel surface flow speed (m/s) for swift straight canals. */
export const CANAL_FLOW_SPEED = 2.25;
/** Default surface flow speed (m/s) for calm courtyard ponds. */
export const POND_FLOW_SPEED = 0.14;
/** Default outer extension distance (m) past arena perimeter walls for open canals. */
export const CANAL_EXT_M = 28.0;

export interface WaterSegment {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  /** Nominal downstream unit vector [dx, dz] for this segment. */
  flowDir: [number, number];
  /** Relative speed multiplier (default 1.0). */
  speedMul?: number;
  /** Edges open to outside-arena extension or joined to another segment (no bank wall / shore SDF edge). */
  openN?: boolean;
  openS?: boolean;
  openW?: boolean;
  openE?: boolean;
  /** True if this segment is outside the arena wall (uses coarser mesh tessellation). */
  outer?: boolean;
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
}

export interface WaterFieldSample {
  shoreDist: number;
  fx: number;
  fz: number;
  speed01: number;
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
 * Analyze any ShapePlan's water & drainable flood rects into a unified WaterBodyPlan with
 * inferred flow directions, wall openings, and outer extensions.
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

  const merged = mergeAlignedRects(rawRects);
  const bx = sp.box;
  const extM = spec.extM ?? (spec.kind === 'canal' ? CANAL_EXT_M : spec.kind === 'pond' ? 0 : 44.0);
  const segments: WaterSegment[] = [];
  const wallOpenings: WallOpening[] = [];

  const inferFlow = (r: Rect): [number, number] => {
    if (spec.flow) return norm2(spec.flow[0], spec.flow[1]);
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    if (d > w * 1.15) {
      // North-South channel: default flow North -> South (+Z) so water flows toward camera / out south culvert
      return [0, 1];
    }
    if (w > d * 1.15) {
      // East-West channel: default flow West -> East (+X)
      return [1, 0];
    }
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

    // Add outer wall-piercing extension segments for edges touching the arena perimeter (never for closed ponds)
    if (extM > 0 && spec.kind !== 'pond') {
      if (touchN) {
        wallOpenings.push({ side: 'N', a0: r.x0, a1: r.x1, coord: bx.z0 });
        segments.push({
          x0: r.x0, x1: r.x1, z0: bx.z0 - extM, z1: bx.z0,
          flowDir: fDir, openN: true, openS: true, outer: true,
        });
      }
      if (touchS) {
        wallOpenings.push({ side: 'S', a0: r.x0, a1: r.x1, coord: bx.z1 });
        segments.push({
          x0: r.x0, x1: r.x1, z0: bx.z1, z1: bx.z1 + extM,
          flowDir: fDir, openN: true, openS: true, outer: true,
        });
      }
      if (touchW) {
        wallOpenings.push({ side: 'W', a0: r.z0, a1: r.z1, coord: bx.x0 });
        segments.push({
          x0: bx.x0 - extM, x1: bx.x0, z0: r.z0, z1: r.z1,
          flowDir: fDir, openW: true, openE: true, outer: true,
        });
      }
      if (touchE) {
        wallOpenings.push({ side: 'E', a0: r.z0, a1: r.z1, coord: bx.x1 });
        segments.push({
          x0: bx.x1, x1: bx.x1 + extM, z0: r.z0, z1: r.z1,
          flowDir: fDir, openW: true, openE: true, outer: true,
        });
      }
    }
  }

  // Mark internal shared seams between touching segments as open so no artificial bank foam forms at L-corners or junctions
  for (let i = 0; i < segments.length; i++) {
    const a = segments[i];
    for (let j = 0; j < segments.length; j++) {
      if (i === j) continue;
      const b = segments[j];
      if (!rectsTouch(a, b)) continue;
      const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const oz = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
      if (ox > EPS && Math.abs(a.z0 - b.z1) <= EPS) a.openN = true;
      if (ox > EPS && Math.abs(a.z1 - b.z0) <= EPS) a.openS = true;
      if (oz > EPS && Math.abs(a.x0 - b.x1) <= EPS) a.openW = true;
      if (oz > EPS && Math.abs(a.x1 - b.x0) <= EPS) a.openE = true;
    }
  }

  const bounds: Rect = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const s of segments) {
    bounds.x0 = Math.min(bounds.x0, s.x0);
    bounds.x1 = Math.max(bounds.x1, s.x1);
    bounds.z0 = Math.min(bounds.z0, s.z0);
    bounds.z1 = Math.max(bounds.z1, s.z1);
  }

  const hitsAny = (q: Rect) => segments.some(s => q.x0 < s.x1 + 0.25 && q.x1 > s.x0 - 0.25 && q.z0 < s.z1 + 0.25 && q.z1 > s.z0 - 0.25);
  const bridges = sp.bridges.filter(hitsAny);
  const stones = (sp.stones ?? []).filter(hitsAny);

  const waterY = spec.level ?? (spec.kind === 'canal' ? CANAL_WATER_Y : spec.kind === 'pond' ? POND_WATER_Y : -0.25);
  const flowSpeed = spec.kind === 'canal' ? CANAL_FLOW_SPEED : spec.kind === 'pond' ? POND_FLOW_SPEED : 1.55;
  const preset: NaturalWaterPreset = spec.preset ?? (spec.kind === 'pond' ? 'calm' : 'swift');
  const primaryFlow = segments[0]?.flowDir ?? [1, 0];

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
  ) => {
    if (isOpen || t1 <= t0 + 0.05) return;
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
    emitSpan('z', s.z0, -1, s.x0, s.x1, outerN);
    emitSpan('z', s.z1,  1, s.x0, s.x1, outerS);
    emitSpan('x', s.x0, -1, s.z0, s.z1, outerW);
    emitSpan('x', s.x1,  1, s.z0, s.z1, outerE);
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
): { rgba: Uint8Array; rect: [number, number, number, number]; width: number; height: number } {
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

  const blendSigma = 1.6; // metres: smooth transition radius across L-bends & junctions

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

      // 2) Smooth distance-weighted tangent flow across all segments (handles L-bends & disconnected channels!)
      let sumX = 0, sumZ = 0, sumW = 0, sumSpd = 0;
      for (let s = 0; s < segments.length; s++) {
        const seg = segments[s];
        const cx = Math.max(seg.x0, Math.min(seg.x1, wx));
        const cz = Math.max(seg.z0, Math.min(seg.z1, wz));
        const dist = Math.hypot(wx - cx, wz - cz);
        // Smooth kernel: strong inside segment, smoothly decaying across corners for continuous turning
        const wt = Math.exp(-(dist * dist) / (2 * blendSigma * blendSigma)) + (dist < 0.01 ? 0.85 : 0);
        sumX += seg.flowDir[0] * wt;
        sumZ += seg.flowDir[1] * wt;
        sumSpd += (seg.speedMul ?? 1.0) * wt;
        sumW += wt;
      }
      const [nfx, nfz] = sumW > 1e-6 ? norm2(sumX / sumW, sumZ / sumW) : [1, 0];
      fxA[idx] = nfx;
      fzA[idx] = nfz;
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

  return { rgba, rect: [x0, z0, 1 / wM, 1 / dM], width: W, height: H };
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
