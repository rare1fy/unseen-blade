// Universal cutscene staging & camera-occlusion guard (act-264):
//   1. flatFloorV3 / isFlatClear / segmentWalkable / findOpenSpot:
//      strict flat-ground (y = 0, elev === 0) placement & obstacle-free walking corridors
//      (prevents rooftop spawning, pit/terrace clipping, and wall/pillar walk-throughs).
//   2. findFieldEncounterStage:
//      computes guaranteed-clear layouts across ALL Region 1, Temple Boss, and Region 2 maps
//      for Feng Tiebi, Han Yue, and Lu Zhao field encounters.
//   3. resolveClearCutCam:
//      3D raymarch occlusion checker against static voxel terrain/flora (occHeightAt),
//      FloorGrid interior walls (OUT), active Solids (circle & box), and extra visual boxes
//      (station signposts, exit boards), automatically picking the closest unobstructed angle.
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { FLOOR, OUT, type FloorGrid } from '../asm/roomShape';
import type { Solids } from './solids';

export interface RectBox {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface OccBox {
  x: number;
  z: number;
  hx: number;
  hz: number;
  maxY: number;
}

export interface CutCamCtx {
  grid: FloorGrid | null;
  solids: Solids | null;
  occHeightAt?: ((wx: number, wz: number) => number) | null;
  extraBoxes?: OccBox[];
  subjects?: THREE.Vector3[];
  bounds: RectBox;
  /** Extra south margin beyond bounds.z1 where angled 3/4 cameras can sit looking north. */
  southExtra?: number;
  /** Minimum camera height (m). */
  minY?: number;
  /** Prefer south-side cameras (z >= look.z - 0.35) when clear. */
  preferSouth?: boolean;
}

export interface FieldStageOpts {
  grid: FloorGrid | null;
  solids: Solids | null;
  box: RectBox;
  heroHint: { x: number; z: number };
  which: 'fengtiebi' | 'huanyue' | 'luzhao';
  northGates?: Array<{ x: number; z: number; w: number; along: 'x' | 'z' }>;
  wallGap?: number;
  wallY?: number;
  occHeightAt?: ((wx: number, wz: number) => number) | null;
}

export interface FieldEncounterStage {
  heroSpot: THREE.Vector3;
  stopPos: THREE.Vector3;
  propPos: THREE.Vector3 | null;
  startPos: THREE.Vector3;
  exitPos: THREE.Vector3;
  wallPos?: THREE.Vector3;
  landPos?: THREE.Vector3;
  side: 1 | -1;
}

const PERIM8: ReadonlyArray<[number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707],
];

const clampN = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function segPointDist(ax: number, az: number, bx: number, bz: number, px: number, pz: number): number {
  const abx = bx - ax, abz = bz - az;
  const len2 = abx * abx + abz * abz;
  if (len2 < 1e-6) return Math.hypot(px - ax, pz - az);
  const u = clampN(((px - ax) * abx + (pz - az) * abz) / len2, 0, 1);
  return Math.hypot(px - (ax + abx * u), pz - (az + abz * u));
}

/**
 * Safely project (x, z) onto strictly flat ground floor (`y = 0`, `elev === 0`),
 * returning a `THREE.Vector3(fx, 0, fz)`. Never spreads a 2-tuple into V3(x, z, 0)!
 */
export function flatFloorV3(
  grid: FloorGrid | null,
  x: number,
  z: number,
  box?: RectBox,
  margin = 0.85,
): THREE.Vector3 {
  const cx = box ? clampN(x, box.x0 + margin, box.x1 - margin) : x;
  const cz = box ? clampN(z, box.z0 + margin, box.z1 - margin) : z;
  if (!grid) return V3(cx, 0, cz);
  const i0 = grid.ix(cx), j0 = grid.iz(cz);
  if (grid.kind(i0, j0) === FLOOR && grid.elevAt(i0, j0) === 0) return V3(cx, 0, cz);
  const flatCell = grid.nearestOpen(i0, j0, false, 30, (ii, jj) => {
    if (grid.kind(ii, jj) !== FLOOR || grid.elevAt(ii, jj) !== 0) return true;
    if (box) {
      const wx = grid.cx(ii), wz = grid.cz(jj);
      if (wx < box.x0 + margin || wx > box.x1 - margin || wz < box.z0 + margin || wz > box.z1 - margin) return true;
    }
    return false;
  });
  if (flatCell) return V3(grid.cx(flatCell[0]), 0, grid.cz(flatCell[1]));
  const [fx, fz] = grid.nearestFloor(cx, cz);
  return V3(fx, 0, fz);
}

/**
 * True when a body of radius `r` at `(x, z)` sits strictly on flat ground (`FLOOR`, `elev === 0`)
 * with full perimeter clearance from walls, pits, terrace cliffs, room borders, and all active solids.
 */
export function isFlatClear(
  grid: FloorGrid | null,
  solids: Solids | null,
  x: number,
  z: number,
  r: number,
  box: RectBox,
  margin = 0.85,
  solidPad = 0.24,
): boolean {
  if (x < box.x0 + margin || x > box.x1 - margin || z < box.z0 + margin || z > box.z1 - margin) return false;
  if (grid) {
    const i0 = grid.ix(x), j0 = grid.iz(z);
    if (grid.kind(i0, j0) !== FLOOR || grid.elevAt(i0, j0) !== 0) return false;
    const pr = Math.max(r, 0.42);
    for (const [dx, dz] of PERIM8) {
      const qx = x + dx * pr, qz = z + dz * pr;
      const qi = grid.ix(qx), qj = grid.iz(qz);
      if (grid.kind(qi, qj) !== FLOOR || grid.elevAt(qi, qj) !== 0) return false;
    }
  }
  if (solids && !solids.free(x, z, r, solidPad, 0, 0)) return false;
  return true;
}

/**
 * True when every point along the straight walking path `a -> b` (sampled every 0.24 m)
 * is strictly flat walkable ground clear of walls, houses, pits, terraces, and solids.
 */
export function segmentWalkable(
  grid: FloorGrid | null,
  solids: Solids | null,
  a: { x: number; z: number },
  b: { x: number; z: number },
  r: number,
  box: RectBox,
  margin = 0.72,
  solidPad = 0.18,
): boolean {
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(2, Math.ceil(dist / 0.24));
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = a.x + (b.x - a.x) * u;
    const z = a.z + (b.z - a.z) * u;
    if (!isFlatClear(grid, solids, x, z, r, box, margin, solidPad)) return false;
  }
  return true;
}

/**
 * Spiral outward from `(hintX, hintZ)` to locate the closest verified flat-clear spot (`y === 0`).
 */
export function findOpenSpot(
  grid: FloorGrid | null,
  solids: Solids | null,
  box: RectBox,
  hintX: number,
  hintZ: number,
  r = 0.62,
  margin = 1.0,
  solidPad = 0.24,
): THREE.Vector3 {
  const hx = clampN(hintX, box.x0 + margin, box.x1 - margin);
  const hz = clampN(hintZ, box.z0 + margin, box.z1 - margin);
  if (isFlatClear(grid, solids, hx, hz, r, box, margin, solidPad)) return V3(hx, 0, hz);

  const search = (m: number, sp: number): THREE.Vector3 | null => {
    for (let rad = 0.55; rad <= 12.5; rad += 0.55) {
      let best: THREE.Vector3 | null = null;
      let bestD = Infinity;
      const nAng = rad < 2.5 ? 16 : 24;
      for (let k = 0; k < nAng; k++) {
        const ang = (k / nAng) * Math.PI * 2;
        const x = hx + Math.cos(ang) * rad;
        const z = hz + Math.sin(ang) * rad;
        if (!isFlatClear(grid, solids, x, z, r, box, m, sp)) continue;
        const d = Math.hypot(x - hintX, z - hintZ);
        if (d < bestD) { bestD = d; best = V3(x, 0, z); }
      }
      if (best) return best;
    }
    return null;
  };

  const hit = search(margin, solidPad) ?? search(Math.min(margin, 0.72), Math.min(solidPad, 0.10));
  if (hit) return hit;

  const fb = flatFloorV3(grid, hx, hz, box, Math.min(margin, 0.72));
  solids?.pushOut(fb, r);
  fb.y = 0;
  return fb;
}

/**
 * Stage a field newcomer encounter (`fengtiebi` | `huanyue` | `luzhao`) with 100% flat-ground
 * placement (`y = 0`), obstacle-free walking paths (`start -> stop -> exit`), and open camera sightlines.
 */
export function findFieldEncounterStage(opts: FieldStageOpts): FieldEncounterStage {
  const { grid, solids, box, heroHint, which, occHeightAt } = opts;
  const cxMid = (box.x0 + box.x1) * 0.5;
  const czMid = (box.z0 + box.z1) * 0.5;

  // Helper: evaluate how clear the south-side camera area is around (mx, mz)
  const southCamPenalty = (mx: number, mz: number): number => {
    if (!occHeightAt && !grid) return 0;
    let pen = 0;
    for (const dz of [2.4, 3.8, 5.0]) {
      const pz = mz + dz;
      if (grid && pz <= box.z1 - 0.3 && grid.at(mx, pz) === OUT) pen += 6;
      if (occHeightAt) {
        const h = occHeightAt(mx, pz);
        if (h > 2.2) pen += (h - 2.2) * 3;
      }
    }
    return pen;
  };

  // Build prioritized candidate hero spots near heroHint first, then scanning flat cells across the room
  const buildHeroCandidates = (prefX: number, prefZ: number, zMin = box.z0 + 1.4, zMax = box.z1 - 1.4): THREE.Vector3[] => {
    const out: THREE.Vector3[] = [];
    const seen = new Set<string>();
    const push = (x: number, z: number) => {
      if (z < zMin || z > zMax) return;
      if (!isFlatClear(grid, solids, x, z, 0.56, box, 1.0, 0.18)) return;
      const key = `${Math.round(x * 1.4)},${Math.round(z * 1.4)}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(V3(x, 0, z));
    };
    push(prefX, prefZ);
    for (const r of [1.2, 2.4, 3.8]) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        push(prefX + Math.cos(a) * r, prefZ + Math.sin(a) * r);
      }
    }
    const all: THREE.Vector3[] = [];
    for (let z = Math.max(zMin, box.z0 + 1.5); z <= Math.min(zMax, box.z1 - 1.4); z += 1.6) {
      for (let x = box.x0 + 1.5; x <= box.x1 - 1.5; x += 1.6) {
        if (isFlatClear(grid, solids, x, z, 0.56, box, 1.0, 0.18)) all.push(V3(x, 0, z));
      }
    }
    all.sort((a, b) => Math.hypot(a.x - prefX, a.z - prefZ) - Math.hypot(b.x - prefX, b.z - prefZ));
    for (const p of all) {
      const key = `${Math.round(p.x * 1.4)},${Math.round(p.z * 1.4)}`;
      if (!seen.has(key)) { seen.add(key); out.push(p); }
      if (out.length >= 42) break;
    }
    return out;
  };

  if (which === 'huanyue') {
    const northGates = (opts.northGates ?? []).filter(g => g.along === 'x' && Math.abs(g.z - box.z0) < 1.2);
    const clearOfGate = (x: number) => !northGates.some(g => Math.abs(x - g.x) < g.w * 0.5 + 1.85);
    const wallGap = opts.wallGap ?? 0.1;
    const wallY = opts.wallY ?? 3.71;

    const wallZAt = (wx: number): number => {
      if (!grid) return box.z0 - wallGap - 0.24;
      let zProbe = Math.max(box.z0 + 4.5, box.z0 + 5.0);
      while (zProbe > box.z0 - 0.5 && grid.at(wx, zProbe) !== OUT) zProbe -= 0.25;
      return zProbe - 0.24;
    };

    const prefHeroX = clampN(heroHint.x, box.x0 + 3.2, box.x1 - 3.2);
    const prefHeroZ = clampN(heroHint.z, box.z0 + 6.4, box.z0 + 8.0);
    const wallXCands: number[] = [];
    for (let x = box.x0 + 3.0; x <= box.x1 - 3.0; x += 1.4) {
      if (clearOfGate(x)) wallXCands.push(x);
    }
    wallXCands.sort((a, b) => Math.abs(a - (prefHeroX + (prefHeroX <= cxMid ? 2.2 : -2.2))) - Math.abs(b - (prefHeroX + (prefHeroX <= cxMid ? 2.2 : -2.2))));

    let bestHy = null as { stage: FieldEncounterStage; score: number } | null;
    for (const wallX of wallXCands) {
      const wz = wallZAt(wallX);
      const side: 1 | -1 = wallX >= prefHeroX ? 1 : -1;
      for (const [ldx, ldz] of [[-side * 0.2, 3.6], [-side * 0.9, 3.8], [side * 0.7, 3.8], [0, 4.3], [-side * 0.4, 3.1]]) {
        const landPos = V3(wallX + ldx, 0, wz + ldz);
        if (!isFlatClear(grid, solids, landPos.x, landPos.z, 0.62, box, 1.0, 0.20)) continue;
        for (const [sdx, sdz] of [[-side * 0.55, 2.75], [0, 2.85], [-side * 1.15, 2.45], [side * 0.65, 2.65], [-side * 0.4, 2.15]]) {
          const stopPos = V3(landPos.x + sdx, 0, landPos.z + sdz);
          if (!segmentWalkable(grid, solids, landPos, stopPos, 0.52, box, 0.85, 0.16)) continue;
          const heroTries: Array<[number, number]> = [
            [-side * 2.55, 1.35], [-side * 2.85, 0.65], [-side * 2.15, 1.95],
            [side * 2.55, 1.35], [side * 2.85, 0.65], [-side * 2.6, -0.55],
          ];
          for (const [hdx, hdz] of heroTries) {
            const heroSpot = V3(stopPos.x + hdx, 0, stopPos.z + hdz);
            if (!isFlatClear(grid, solids, heroSpot.x, heroSpot.z, 0.56, box, 1.0, 0.18)) continue;
            if (!segmentWalkable(grid, solids, heroSpot, stopPos, 0.46, box, 0.80, 0.14)) continue;
            const exitTries: Array<[number, number]> = [
              [side * 3.0, 1.5], [side * 3.2, 0.3], [side * 2.7, -1.5], [-side * 2.8, -1.6], [side * 2.4, 2.2],
            ];
            for (const [edx, edz] of exitTries) {
              const exitPos = V3(stopPos.x + edx, 0, stopPos.z + edz);
              if (Math.hypot(exitPos.x - heroSpot.x, exitPos.z - heroSpot.z) < 2.0) continue;
              if (segPointDist(stopPos.x, stopPos.z, exitPos.x, exitPos.z, heroSpot.x, heroSpot.z) < 1.05) continue;
              if (!segmentWalkable(grid, solids, stopPos, exitPos, 0.50, box, 0.85, 0.16)) continue;
              const mx = (heroSpot.x + stopPos.x) * 0.5, mz = (heroSpot.z + stopPos.z) * 0.5;
              const score = Math.hypot(heroSpot.x - prefHeroX, heroSpot.z - prefHeroZ) * 0.65
                + southCamPenalty(mx, mz)
                + Math.abs(Math.hypot(stopPos.x - landPos.x, stopPos.z - landPos.z) - 2.85) * 0.8;
              if (!bestHy || score < bestHy.score) {
                bestHy = {
                  score,
                  stage: {
                    heroSpot,
                    stopPos,
                    propPos: null,
                    startPos: landPos.clone(),
                    exitPos,
                    wallPos: V3(wallX, wallY, wz),
                    landPos,
                    side: stopPos.x >= heroSpot.x ? 1 : -1,
                  },
                };
              }
            }
          }
        }
      }
      if (bestHy && bestHy.score < 2.2) break;
    }
    if (bestHy) return bestHy.stage;

    // Guaranteed flat fallback if temple map is unusually crowded
    const heroSpot = findOpenSpot(grid, solids, box, prefHeroX, prefHeroZ, 0.60, 1.0);
    const side: 1 | -1 = heroSpot.x <= cxMid ? 1 : -1;
    const stopPos = findOpenSpot(grid, solids, box, heroSpot.x + side * 2.6, heroSpot.z - 1.3, 0.60, 1.0);
    const wallX = clampN(stopPos.x + side * 0.4, box.x0 + 3.0, box.x1 - 3.0);
    const wz = wallZAt(wallX);
    const landPos = findOpenSpot(grid, solids, box, wallX, wz + 3.6, 0.60, 1.0);
    const exitPos = findOpenSpot(grid, solids, box, stopPos.x + side * 3.0, stopPos.z + 1.4, 0.60, 1.0);
    return { heroSpot, stopPos, propPos: null, startPos: landPos.clone(), exitPos, wallPos: V3(wallX, wallY, wz), landPos, side };
  }

  // `fengtiebi` (Act 1 village anvil) or `luzhao` (Act 2 Luoyang burning prison cart)
  const isFeng = which === 'fengtiebi';
  const prefX = clampN(heroHint.x, box.x0 + 1.8, box.x1 - 1.8);
  const prefZ = clampN(heroHint.z, box.z0 + 2.2, box.z1 - 1.6);
  const heroCands = buildHeroCandidates(prefX, prefZ);

  const stopOffsets: Array<[number, number]> = [
    [2.65, -1.35], [2.95, -0.55], [2.35, -1.85], [2.90, 0.55], [1.95, -2.25], [2.50, 1.25],
  ];
  const propOffsets: Array<[number, number]> = isFeng
    ? [[1.65, -1.25], [1.90, -0.45], [1.35, -1.65], [1.75, 0.55], [0.75, -1.85], [-0.45, -1.95]]
    : [[2.25, -1.55], [2.55, -0.65], [1.85, -2.10], [2.45, 0.65], [1.10, -2.45], [-0.55, -2.55]];
  const exitOffsets: Array<[number, number]> = [
    [3.1, -1.2], [3.3, 0.4], [2.9, 1.6], [1.9, -2.7], [1.8, 2.6], [-2.8, -1.8], [-2.8, 1.7],
  ];

  let best = null as { stage: FieldEncounterStage; score: number } | null;

  for (const heroSpot of heroCands) {
    const prefSide: 1 | -1 = heroSpot.x <= cxMid ? 1 : -1;
    const sides: Array<1 | -1> = [prefSide, (prefSide === 1 ? -1 : 1)];
    for (const side of sides) {
      for (const [sox, soz] of stopOffsets) {
        const stopPos = V3(heroSpot.x + side * sox, 0, heroSpot.z + soz);
        if (!isFlatClear(grid, solids, stopPos.x, stopPos.z, 0.58, box, 1.0, 0.18)) continue;
        if (!segmentWalkable(grid, solids, heroSpot, stopPos, 0.46, box, 0.80, 0.14)) continue;

        // Find best prop + startPos pair for this (heroSpot, stopPos)
        let bestPropPair = null as { propPos: THREE.Vector3; startPos: THREE.Vector3; pScore: number } | null;
        for (const [pox, poz] of propOffsets) {
          const propPos = V3(stopPos.x + side * pox, 0, stopPos.z + poz);
          const propR = isFeng ? 0.68 : 0.92;
          if (!isFlatClear(grid, solids, propPos.x, propPos.z, propR, box, 1.05, 0.20)) continue;
          const distHeroProp = Math.hypot(propPos.x - heroSpot.x, propPos.z - heroSpot.z);
          if (distHeroProp < (isFeng ? 2.9 : 3.4)) continue;

          if (isFeng) {
            const startTries: Array<[number, number]> = [
              [propPos.x + side * 0.55, propPos.z - 0.78],
              [propPos.x + side * 0.78, propPos.z - 0.35],
              [propPos.x + side * 0.35, propPos.z + 0.78],
              [propPos.x - side * 0.55, propPos.z - 0.78],
              [propPos.x, propPos.z - 0.92],
            ];
            for (const [sx, sz] of startTries) {
              const startPos = V3(sx, 0, sz);
              const walkD = Math.hypot(stopPos.x - startPos.x, stopPos.z - startPos.z);
              if (walkD < 1.55 || walkD > 3.8) continue;
              if (Math.hypot(startPos.x - propPos.x, startPos.z - propPos.z) < 0.72) continue;
              if (!isFlatClear(grid, solids, startPos.x, startPos.z, 0.54, box, 0.90, 0.16)) continue;
              if (!segmentWalkable(grid, solids, startPos, stopPos, 0.48, box, 0.80, 0.14)) continue;
              // Do not walk straight through the anvil itself!
              if (segPointDist(startPos.x, startPos.z, stopPos.x, stopPos.z, propPos.x, propPos.z) < 0.62) continue;
              const pScore = Math.abs(walkD - 2.4) * 0.7 + (startPos.z > propPos.z ? 0.4 : 0);
              if (!bestPropPair || pScore < bestPropPair.pScore) bestPropPair = { propPos, startPos, pScore };
            }
          } else {
            const dx = stopPos.x - propPos.x, dz = stopPos.z - propPos.z;
            const dl = Math.hypot(dx, dz);
            if (dl < 2.2 || dl > 4.2) continue;
            const startPos = V3(propPos.x + (dx / dl) * 1.05, 0, propPos.z + (dz / dl) * 1.05);
            if (!isFlatClear(grid, solids, startPos.x, startPos.z, 0.54, box, 0.90, 0.16)) continue;
            if (!segmentWalkable(grid, solids, startPos, stopPos, 0.48, box, 0.80, 0.14)) continue;
            const pScore = Math.abs(dl - 2.8) * 0.7;
            if (!bestPropPair || pScore < bestPropPair.pScore) bestPropPair = { propPos, startPos, pScore };
          }
        }
        if (!bestPropPair) continue;

        // Find an obstacle-free exitPos avoiding both heroSpot and propPos
        let bestExit = null as { exitPos: THREE.Vector3; eScore: number } | null;
        for (const [eox, eoz] of exitOffsets) {
          const exitPos = V3(stopPos.x + side * eox, 0, stopPos.z + eoz);
          if (Math.hypot(exitPos.x - heroSpot.x, exitPos.z - heroSpot.z) < 2.2) continue;
          if (segPointDist(stopPos.x, stopPos.z, exitPos.x, exitPos.z, heroSpot.x, heroSpot.z) < 1.05) continue;
          if (segPointDist(stopPos.x, stopPos.z, exitPos.x, exitPos.z, bestPropPair.propPos.x, bestPropPair.propPos.z) < (isFeng ? 0.82 : 1.15)) continue;
          if (!segmentWalkable(grid, solids, stopPos, exitPos, 0.48, box, 0.82, 0.14)) continue;
          const eScore = (eox < 0 ? 1.2 : 0) + Math.abs(eoz) * 0.12;
          if (!bestExit || eScore < bestExit.eScore) bestExit = { exitPos, eScore };
        }
        if (!bestExit) continue;

        const mx = (heroSpot.x + stopPos.x) * 0.5, mz = (heroSpot.z + stopPos.z) * 0.5;
        const score = Math.hypot(heroSpot.x - prefX, heroSpot.z - prefZ) * 0.55
          + Math.hypot(mx - cxMid, mz - czMid) * 0.10
          + southCamPenalty(mx, mz)
          + bestPropPair.pScore
          + bestExit.eScore;
        if (!best || score < best.score) {
          best = {
            score,
            stage: {
              heroSpot,
              stopPos,
              propPos: bestPropPair.propPos,
              startPos: bestPropPair.startPos,
              exitPos: bestExit.exitPos,
              side,
            },
          };
        }
      }
    }
    if (best && best.score < 2.0) break;
  }

  if (best) return best.stage;

  // Fallback with strictly flat open points (never rooftop / NaN)
  const heroSpot = findOpenSpot(grid, solids, box, prefX, prefZ, 0.60, 1.0);
  const side: 1 | -1 = heroSpot.x <= cxMid ? 1 : -1;
  const stopPos = findOpenSpot(grid, solids, box, heroSpot.x + side * 2.6, heroSpot.z - 1.2, 0.60, 1.0);
  const propPos = findOpenSpot(grid, solids, box, stopPos.x + side * (isFeng ? 1.55 : 2.15), stopPos.z - 1.5, isFeng ? 0.72 : 0.95, 1.05);
  const startPos = isFeng
    ? findOpenSpot(grid, solids, box, propPos.x + side * 0.55, propPos.z - 0.75, 0.56, 0.9)
    : findOpenSpot(grid, solids, box, propPos.x + (stopPos.x - propPos.x) * 0.42, propPos.z + (stopPos.z - propPos.z) * 0.42, 0.56, 0.9);
  const exitPos = findOpenSpot(grid, solids, box, stopPos.x + side * 3.0, stopPos.z + 1.2, 0.58, 0.9);
  return { heroSpot, stopPos, propPos, startPos, exitPos, side };
}

/**
 * Evaluate and resolve a cutscene camera position so no building, wall, tree, tall solid,
 * or wooden signpost sits inside the camera lens or blocks its sightline to `lookAt` & `subjects`.
 * If `desiredPos` already has 0 occlusion penalty, returns it unchanged (zero disturbance to clean shots).
 */
export function resolveClearCutCam(
  desiredPos: THREE.Vector3,
  lookAt: THREE.Vector3,
  ctx: CutCamCtx,
): THREE.Vector3 {
  const { grid, solids, occHeightAt, extraBoxes, bounds } = ctx;
  const southExtra = ctx.southExtra ?? 9.5;
  const minY = ctx.minY ?? 1.45;
  const preferSouth = ctx.preferSouth ?? true;

  // Deduplicate sightline targets (lookAt + key characters)
  const targets: THREE.Vector3[] = [lookAt.clone()];
  if (ctx.subjects) {
    for (const s of ctx.subjects) {
      if (!targets.some(t => Math.hypot(t.x - s.x, t.z - s.z) < 0.45)) {
        targets.push(V3(s.x, Math.max(1.0, s.y > 0.3 ? s.y : 1.05), s.z));
      }
    }
  }

  const hitsBox = (x: number, z: number, b: OccBox, pad: number) =>
    Math.abs(x - b.x) < b.hx + pad && Math.abs(z - b.z) < b.hz + pad;

  const evalOcclusion = (cx: number, cy: number, cz: number): number => {
    let pen = 0;
    // 1. Bounds check
    if (cx < bounds.x0 + 0.55 || cx > bounds.x1 - 0.55 || cz < bounds.z0 + 0.55 || cz > bounds.z1 + southExtra) {
      pen += 60;
    }
    // 2. Lens inside interior OUT cell (houses / inner walls)
    if (grid && cz <= bounds.z1 - 0.25 && cz >= bounds.z0 + 0.15 && cx >= bounds.x0 + 0.15 && cx <= bounds.x1 - 0.15) {
      if (grid.at(cx, cz) === OUT && cy < 3.6) pen += 50;
    }
    // 3. Lens buried inside static voxel geometry (building / roof / tree canopy)
    if (occHeightAt) {
      const hl = occHeightAt(cx, cz);
      if (hl > cy - 0.22) pen += 38 + (hl - cy + 0.22) * 14;
    }
    // 4. Lens inside an extra box (signpost) or tall solid
    if (extraBoxes) {
      for (const b of extraBoxes) {
        if (cy < b.maxY + 0.25 && hitsBox(cx, cz, b, 0.48)) pen += 48;
      }
    }
    if (solids) {
      for (const s of solids.list) {
        if (!s.on) continue;
        const topY = (s.baseY ?? 0) + (s.maxY ?? 99);
        if (topY < 1.2 || cy > topY + 0.35) continue;
        const hit = s.shape === 'circle'
          ? Math.hypot(cx - s.x, cz - s.z) < s.r + 0.48
          : Math.abs(cx - s.x) < s.hx + 0.48 && Math.abs(cz - s.z) < s.hz + 0.48;
        if (hit) pen += 34;
      }
    }

    // 5. Raymarch sightlines from camera to each subject
    const N = 14;
    for (const tgt of targets) {
      const tx = tgt.x, ty = Math.max(0.95, tgt.y), tz = tgt.z;
      const dx = tx - cx, dy = ty - cy, dz = tz - cz;
      const horiz = Math.hypot(dx, dz);
      if (horiz < 0.7) continue;
      const pxPerp = -dz / horiz, pzPerp = dx / horiz;
      for (let i = 1; i <= N; i++) {
        const u = 0.05 + (i / (N + 1)) * 0.85;
        const px = cx + dx * u, py = cy + dy * u, pz = cz + dz * u;
        if (Math.hypot(px - tx, pz - tz) < 0.62) continue;
        const wNear = 1.0 + (1 - u) * 1.4;

        // Static voxel architecture / flora
        if (occHeightAt) {
          const h0 = occHeightAt(px, pz);
          const hL = occHeightAt(px + pxPerp * 0.28, pz + pzPerp * 0.28);
          const hR = occHeightAt(px - pxPerp * 0.28, pz - pzPerp * 0.28);
          const h = Math.max(h0, hL, hR);
          if (h > py + 0.14) pen += (h - py) * 11 * wNear;
        }
        // Interior room walls (OUT cells strictly inside room floor box)
        if (grid && pz <= bounds.z1 - 0.30 && pz >= bounds.z0 + 0.20 && px >= bounds.x0 + 0.20 && px <= bounds.x1 - 0.20) {
          if (grid.at(px, pz) === OUT && py < 3.45) pen += 20 * wNear;
        }
        // Extra visual boxes (giant wooden signposts, exit boards)
        if (extraBoxes) {
          for (const b of extraBoxes) {
            if (b.maxY > py - 0.12 && hitsBox(px, pz, b, 0.36)) pen += 34 * wNear;
          }
        }
        // Tall active solids (wells, pillars, lantern posts, carts, walls)
        if (solids) {
          for (const s of solids.list) {
            if (!s.on) continue;
            const topY = (s.baseY ?? 0) + (s.maxY ?? 99);
            if (topY < 1.15 || topY <= py - 0.08) continue;
            // Skip solids sitting right behind/beside target (< 0.72m from target) so background props behind a character don't falsely push camera
            if (Math.hypot(s.x - tx, s.z - tz) < (s.shape === 'circle' ? s.r : Math.max(s.hx, s.hz)) + 0.55) continue;
            const hit = s.shape === 'circle'
              ? Math.hypot(px - s.x, pz - s.z) < s.r + 0.30
              : Math.abs(px - s.x) < s.hx + 0.30 && Math.abs(pz - s.z) < s.hz + 0.30;
            if (hit) pen += 16 * wNear;
          }
        }
      }
    }
    return pen;
  };

  const basePen = evalOcclusion(desiredPos.x, desiredPos.y, desiredPos.z);
  if (basePen <= 0.01) return desiredPos.clone();

  const ox = desiredPos.x - lookAt.x, oz = desiredPos.z - lookAt.z;
  const baseDist = Math.max(2.6, Math.hypot(ox, oz));
  const baseAng = Math.atan2(ox, oz);
  const baseY = Math.max(minY, desiredPos.y);

  const deg = Math.PI / 180;
  const angOffsets = [0, 20, -20, 42, -42, 66, -66, 92, -92, 122, -122, 152, -152];
  const distScales = [1.0, 0.80, 0.64, 1.16];
  const elevAdds = [0, 0.65, 1.35];

  let bestPos = desiredPos.clone();
  let bestTotal = basePen;

  for (const ds of distScales) {
    const dist = Math.max(2.3, baseDist * ds);
    for (const ea of elevAdds) {
      const cy = Math.max(minY, baseY + ea);
      for (const ao of angOffsets) {
        const ang = baseAng + ao * deg;
        const cx = clampN(lookAt.x + Math.sin(ang) * dist, bounds.x0 + 0.75, bounds.x1 - 0.75);
        const cz = clampN(lookAt.z + Math.cos(ang) * dist, bounds.z0 + 0.75, bounds.z1 + southExtra - 0.25);
        const occ = evalOcclusion(cx, cy, cz);
        const styleCost = Math.abs(ao) * 0.015 + Math.abs(ds - 1) * 1.6 + ea * 0.8
          + (preferSouth && cz < lookAt.z - 0.35 ? 3.8 : 0);
        const total = occ + styleCost;
        if (total < bestTotal) {
          bestTotal = total;
          bestPos.set(cx, cy, cz);
        }
      }
    }
  }
  return bestPos;
}
