// 野外登场过场（铁砧、囚车等）空地落点求解器（H.1）
// 在两侧沿侧向 1.2 / 1.8 / 2.4 m × 前后 0 / ±0.8 m 候选格中挑选第一个四周 >= 0.25 m
// 无掩体、可破坏物、机关件、柱子、坑边、台沿的空地；若都不满足则选最空处，绝不压在别的物件上。
import { FLOOR, type FloorGrid } from '../asm/roomShape';
import type { Solids, Solid } from './solids';
import type { RoomPieces } from './puzzles';

export interface PropObstacle {
  kind: string;
  shape: 'box' | 'circle';
  x: number;
  z: number;
  hx: number;
  hz: number;
  r: number;
}

export interface PropSpotResult {
  x: number;
  z: number;
  y: number;
  side: number;
  /** Minimum surface-to-surface clearance (m) from prop footprint to nearest obstacle / pit / wall / ledge */
  minClear: number;
  /** Minimum surface-to-surface clearance (m) to nearest solid / puzzle prop (excluding walls/pits) */
  minPropClear: number;
  nearestKind: string;
}

export const PROP_CLEARANCE_WANT = 0.25;
const LAT_STEPS = [1.2, 1.8, 2.4] as const;
const FWD_STEPS = [0, -0.8, 0.8] as const;
const FALLBACK_LATS = [1.2, 1.8, 2.4, 3.0, 3.6, 0.6] as const;
const FALLBACK_FWDS = [-1.6, 1.6, -2.4, 2.4, -3.2, 3.2] as const;

/** Collect all live scene obstacles (covers, breakables, pillars, puzzle pieces) as 2D footprints. */
export function collectRoomPropObstacles(
  solids: Solids | null | undefined,
  pieces: RoomPieces | null | undefined,
  extraActors: ReadonlyArray<{ kind: string; x: number; z: number; r: number }> = [],
): PropObstacle[] {
  const out: PropObstacle[] = [];
  if (solids) {
    for (const s of solids.list) {
      if (!s.on) continue;
      out.push(solidToObstacle(s));
    }
  }
  if (pieces) {
    for (const b of pieces.bells) out.push({ kind: 'bell', shape: 'circle', x: b.x, z: b.z, hx: 0.6, hz: 0.6, r: 0.6 });
    for (const w of pieces.wheels) out.push({ kind: 'wheel', shape: 'circle', x: w.x, z: w.z, hx: 0.7, hz: 0.7, r: 0.7 });
    for (const pl of pieces.plates) out.push({ kind: 'plate', shape: 'box', x: pl.x, z: pl.z, hx: 0.78, hz: 0.78, r: 0.78 });
    for (const rw of pieces.rewards) {
      if (!rw.taken) out.push({ kind: 'reward', shape: 'box', x: rw.x, z: rw.z, hx: 0.62, hz: 0.5, r: 0.62 });
    }
    for (const d of pieces.drops) {
      for (const po of d.posts) out.push({ kind: 'ropePost', shape: 'circle', x: po.pos[0], z: po.pos[1], hx: 0.5, hz: 0.5, r: 0.5 });
    }
    for (const pc of pieces.pieces) {
      if (pc.open) continue;
      const hx = (pc.rect.x1 - pc.rect.x0) * 0.5;
      const hz = (pc.rect.z1 - pc.rect.z0) * 0.5;
      out.push({ kind: `piece:${pc.kind}`, shape: 'box', x: (pc.rect.x0 + pc.rect.x1) * 0.5, z: (pc.rect.z0 + pc.rect.z1) * 0.5, hx, hz, r: Math.max(hx, hz) });
    }
  }
  for (const a of extraActors) {
    out.push({ kind: a.kind, shape: 'circle', x: a.x, z: a.z, hx: a.r, hz: a.r, r: a.r });
  }
  return out;
}

function solidToObstacle(s: Solid): PropObstacle {
  return {
    kind: s.kind,
    shape: s.shape,
    x: s.x,
    z: s.z,
    hx: s.hx,
    hz: s.hz,
    r: s.r,
  };
}

/** Surface-to-surface distance from a circle (px, pz, propR) to a 2D obstacle (< 0 means overlapping). */
export function circleObstacleClearance(px: number, pz: number, propR: number, o: PropObstacle): number {
  if (o.shape === 'circle') {
    return Math.hypot(px - o.x, pz - o.z) - o.r - propR;
  }
  const dx = Math.max(0, Math.abs(px - o.x) - o.hx);
  const dz = Math.max(0, Math.abs(pz - o.z) - o.hz);
  if (dx === 0 && dz === 0) {
    // Center is inside the box: negative penetration depth
    const penX = o.hx - Math.abs(px - o.x);
    const penZ = o.hz - Math.abs(pz - o.z);
    return -Math.min(penX, penZ) - propR;
  }
  return Math.hypot(dx, dz) - propR;
}

/** Check distance from (px, pz) footprint edge to nearest wall / pit / elevation ledge on the FloorGrid. */
function gridEdgeClearance(
  grid: FloorGrid | null,
  px: number,
  pz: number,
  propR: number,
  bounds: { x0: number; x1: number; z0: number; z1: number },
): { clear: number; kind: string } {
  const wallClear = Math.min(
    px - bounds.x0 - propR,
    bounds.x1 - px - propR,
    pz - bounds.z0 - propR,
    bounds.z1 - pz - propR,
  );
  if (!grid) return { clear: wallClear, kind: 'wall' };
  const ci = grid.ix(px), cj = grid.iz(pz);
  if (grid.kind(ci, cj) !== FLOOR) return { clear: -propR - 1, kind: grid.pitAt(px, pz) ? 'pit' : 'wall' };
  const baseElev = grid.elevAt(ci, cj);

  let minClear = wallClear;
  let kind = 'wall';
  const maxProbe = propR + 0.65;
  const rCells = Math.ceil(maxProbe / 0.49) + 1;
  for (let dj = -rCells; dj <= rCells; dj++) {
    for (let di = -rCells; di <= rCells; di++) {
      const i = ci + di, j = cj + dj;
      const k = grid.kind(i, j);
      const diffElev = k === FLOOR && grid.elevAt(i, j) !== baseElev;
      if (k === FLOOR && !diffElev) continue;
      const bx0 = grid.x0 + i * 0.49, bx1 = bx0 + 0.49;
      const bz0 = grid.z0 + j * 0.49, bz1 = bz0 + 0.49;
      const qx = Math.max(bx0, Math.min(bx1, px));
      const qz = Math.max(bz0, Math.min(bz1, pz));
      const c = Math.hypot(px - qx, pz - qz) - propR;
      if (c < minClear) {
        minClear = c;
        kind = diffElev ? 'ledge' : k === 2 ? 'pit' : 'wall';
      }
    }
  }
  return { clear: minClear, kind };
}

/**
 * Find the cleanest unobstructed ground spot for a field-cutscene prop (anvil, prison cart, etc.).
 * Searches both sides at lateral 1.2 / 1.8 / 2.4 m × forward/back 0 / ±0.8 m first,
 * picking the first spot with >= 0.25 m clearance from every cover, breakable, puzzle piece, pillar, pit, wall, and ledge;
 * otherwise expands locally and returns the most open non-overlapping spot.
 */
export function findFieldPropSpot(opts: {
  anchorX: number;
  anchorZ: number;
  heroX: number;
  heroZ: number;
  preferredSide: number;
  propR: number;
  grid: FloorGrid | null;
  bounds: { x0: number; x1: number; z0: number; z1: number };
  obstacles: readonly PropObstacle[];
  extraAnchors?: ReadonlyArray<[number, number]>;
}): PropSpotResult {
  const { anchorX, anchorZ, heroX, heroZ, preferredSide, propR, grid, bounds, obstacles } = opts;
  const sides = preferredSide >= 0 ? [1, -1] : [-1, 1];

  const evalSpot = (x: number, z: number, side: number): PropSpotResult => {
    const ge = gridEdgeClearance(grid, x, z, propR, bounds);
    let minClear = ge.clear;
    let nearestKind = ge.kind;
    let minPropClear = Infinity;

    for (const o of obstacles) {
      const c = circleObstacleClearance(x, z, propR, o);
      if (o.kind !== 'hero' && o.kind !== 'npc' && c < minPropClear) {
        minPropClear = c;
      }
      if (c < minClear) {
        minClear = c;
        nearestKind = o.kind;
      }
    }
    const y = grid ? grid.groundAt(x, z) : 0;
    return { x, z, y, side, minClear, minPropClear, nearestKind };
  };

  const bestRef: { v: PropSpotResult | null } = { v: null };
  const consider = (x: number, z: number, side: number): PropSpotResult | null => {
    if (x < bounds.x0 + propR + 0.1 || x > bounds.x1 - propR - 0.1 || z < bounds.z0 + propR + 0.1 || z > bounds.z1 - propR - 0.1) {
      return null;
    }
    const r = evalSpot(x, z, side);
    if (!bestRef.v || r.minClear > bestRef.v.minClear) bestRef.v = r;
    if (r.minClear >= PROP_CLEARANCE_WANT) return r;
    return null;
  };

  // Phase 1: exact specified primary search (both sides × lateral 1.2 / 1.8 / 2.4 m × fwd 0 / ±0.8 m)
  for (const s of sides) {
    for (const lat of LAT_STEPS) {
      for (const fwd of FWD_STEPS) {
        const hit = consider(anchorX + s * lat, anchorZ + fwd, s);
        if (hit) return hit;
      }
    }
  }

  // Phase 2: search around heroSpot and expanded local offsets so narrow alleys / crowded rooms still find an open bay
  const anchors: Array<[number, number]> = [
    [anchorX, anchorZ],
    [heroX, heroZ],
    ...(opts.extraAnchors ?? []),
  ];
  for (const [ax, az] of anchors) {
    for (const s of sides) {
      for (const lat of FALLBACK_LATS) {
        for (const fwd of [...FWD_STEPS, ...FALLBACK_FWDS]) {
          const hit = consider(ax + s * lat, az + fwd, s);
          if (hit) return hit;
        }
      }
    }
  }

  // Phase 3: coarse full-room open-floor scan fallback if every nearby spot was blocked (guarantees NEVER overlapping)
  if ((!bestRef.v || bestRef.v.minClear < 0.05) && grid) {
    const step = 0.98;
    const candidates: Array<{ x: number; z: number; d: number }> = [];
    for (let z = bounds.z0 + propR + 0.4; z <= bounds.z1 - propR - 0.4; z += step) {
      for (let x = bounds.x0 + propR + 0.4; x <= bounds.x1 - propR - 0.4; x += step) {
        if (grid.at(x, z) !== FLOOR) continue;
        candidates.push({ x, z, d: Math.hypot(x - anchorX, z - anchorZ) });
      }
    }
    candidates.sort((a, b) => a.d - b.d);
    for (const c of candidates) {
      const s = c.x >= anchorX ? 1 : -1;
      const hit = consider(c.x, c.z, s);
      if (hit) return hit;
    }
  }

  return bestRef.v ?? evalSpot(anchorX + sides[0] * 1.8, anchorZ, sides[0]);
}
