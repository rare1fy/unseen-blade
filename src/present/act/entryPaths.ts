// 28n · 小怪进场只走真实来路（不许从天上掉、不许在空中飞、不许跨水/悬崖翻假墙）
// 单一事实源：与 shapeBuild.ts / arena.ts / riverBank.ts / stage.ts 对齐，验证真实门洞/开口/实墙及墙外实地后才允许进场。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { CELL } from '../bestiary/kit';
import { M, PLAY, GRID } from '../scenes/props';
import {
  WALL,
  SOUTH_WALL_H,
  wallHOf,
  styleOf,
  type ArenaPlan,
  type Gate,
} from '../asm/arena';
import {
  FloorGrid,
  FLOOR,
  OUT,
  PIT,
  LOW_PLAT_H,
  PLAT_H,
  type ShapePlan,
} from '../asm/roomShape';
import { outline } from '../asm/shapeBuild';
import { usesNewRiverBank, findNaturalRiverSpan } from '../asm/riverBankLogic';
import { flagshipLayout } from '../asm/wulin/wl_flagship_vista';
import type { Stage } from '../scenes/stage';
import type { Solids } from './solids';
import type { RoomPieces } from './puzzles';
import type { Foe } from './enemy';
import type { VaultPhase } from './prologue';

export type EntryMode = 'door' | 'opening' | 'vault' | 'low_vault' | 'gangway';
export type EntrySide = 'back' | 'left' | 'right' | 'front';

export interface RealEntryWay {
  from: THREE.Vector3;
  /** Outer base right against the real wall face where vertical climb starts (for vaults) */
  wallBase: THREE.Vector3;
  crest: THREE.Vector3;
  land: THREE.Vector3;
  to: THREE.Vector3;
  /** Physical wall height above ground (0 for door / opening / gangway ground rush) */
  wall: number;
  /** World Y of the actual built wall top (equals fromGroundY for ground rush) */
  wallTopY: number;
  /** World Y of solid ground under `from` */
  fromGroundY: number;
  mode: EntryMode;
  side: EntrySide;
  rush: boolean;
  rushDur?: number;
  rushDelay?: number;
  rushGateId?: string;
  entryKind: string;
}

export interface EntryRoomFlags {
  templeShifted?: boolean;
  cxHallShifted?: boolean;
  flagshipShifted?: boolean;
  baimenShifted?: boolean;
  mintShifted?: boolean;
  yardFenceBroken?: boolean;
}

export interface RealEntryCtx {
  arena: ArenaPlan | null;
  grid: FloorGrid | null;
  locale: string;
  solids: Solids;
  stage: Stage | null;
  pieces?: RoomPieces | null;
  foes: readonly Foe[];
  occupiedLands?: readonly THREE.Vector3[];
  wave: number;
  flags?: EntryRoomFlags;
}

export interface VaultTiming {
  climbDur: number;
  perchDur: number;
  leapDur: number;
  landDur: number;
  leapArc: number;
  fromGroundY: number;
  wallTopY: number;
  landY: number;
  climbAndMantleDur: number;
  totalBeforeRun: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * 28n 爬墙像人：
 * - 2.5–3.5 米实墙：爬 + 翻身 = 0.85–1.15 秒（严格落在 0.8–1.2 秒且 >= 0.7 秒）；
 * - 低矮垛口 / 矮栅（0.45–1.20 米）：撑越 + 翻身 = 0.72 秒（>= 0.7 秒）；
 * - 起跳最高点严格不超过 真实墙顶 + 0.35 米（远低于 +0.5/+0.6 米上限）。
 */
export function computeVaultTiming(
  realWallH: number,
  fromGroundY: number,
  wallTopY: number,
  landY: number,
  leapDist: number,
): VaultTiming {
  const climbH = Math.max(0.35, wallTopY - fromGroundY);
  let climbDur: number;
  let perchDur: number;
  let leapArc: number;
  if (realWallH >= 1.2) {
    climbDur = clamp(0.60 + (climbH - 2.3) * 0.22, 0.56, 0.90);
    perchDur = clamp(0.24 + (climbH - 2.3) * 0.02, 0.23, 0.28);
    leapArc = Math.min(0.22, 0.14 + 0.035 * Math.min(2.2, leapDist));
  } else {
    climbDur = 0.46;
    perchDur = 0.26;
    leapArc = Math.min(0.24, 0.16 + 0.035 * Math.min(2.0, leapDist));
  }
  const leapDur = clamp(0.38 + 0.05 * Math.min(2.4, leapDist), 0.36, 0.54);
  const landDur = 0.18;
  return {
    climbDur,
    perchDur,
    leapDur,
    landDur,
    leapArc,
    fromGroundY,
    wallTopY,
    landY,
    climbAndMantleDur: climbDur + perchDur,
    totalBeforeRun: climbDur + perchDur + leapDur + landDur,
  };
}

export interface VaultEvalResult {
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: VaultPhase | null;
  phaseU: number;
  perchedNow: boolean;
  landedNow: boolean;
  /** True while rising vertically — always pressed directly against the real wall face */
  climbingWall: boolean;
}

/**
 * Evaluate exact 3D kinematics for a real wall climb -> mantle -> leap -> landing crouch.
 * Guarantees:
 * - Frame 0 starts strictly on `fromGroundY` (`|y - fromGroundY| === 0`);
 * - Vertical ascent ONLY occurs while hands/body are pressed flush against `wallBase` (never floating out in thin air);
 * - Apex NEVER exceeds `wallTopY + 0.35m` (well below +0.5m).
 */
export function evalVaultStep(
  tm: VaultTiming,
  from: THREE.Vector3,
  wallBase: THREE.Vector3,
  crest: THREE.Vector3,
  land: THREE.Vector3,
  heroPos: THREE.Vector3,
  T: number,
): VaultEvalResult {
  const tP = tm.climbDur;
  const tL = tP + tm.perchDur;
  const tD = tL + tm.leapDur;
  const tR = tD + tm.landDur;
  const faceWallYaw = Math.atan2(crest.x - from.x, crest.z - from.z);
  const faceLandYaw = Math.atan2(land.x - crest.x, land.z - crest.z);

  if (T < tP) {
    const u = clamp(T / Math.max(0.05, tm.climbDur), 0, 1);
    // First 12% steps cleanly on ground into wallBase if from != wallBase; ascent only happens pressed against the real wall!
    const approachFrac = from.distanceTo(wallBase) > 0.08 ? 0.12 : 0;
    if (approachFrac > 0 && u < approachFrac) {
      const a = u / approachFrac;
      return {
        x: from.x + (wallBase.x - from.x) * a,
        y: tm.fromGroundY,
        z: from.z + (wallBase.z - from.z) * a,
        yaw: faceWallYaw,
        phase: 'climb',
        phaseU: u * 0.25,
        perchedNow: false,
        landedNow: false,
        climbingWall: true,
      };
    }
    const cu = approachFrac > 0 ? (u - approachFrac) / (1 - approachFrac) : u;
    const ease = 1 - Math.pow(1 - cu, 1.55);
    const climbTop = Math.max(tm.fromGroundY, tm.wallTopY - 0.10);
    return {
      x: wallBase.x,
      y: tm.fromGroundY + (climbTop - tm.fromGroundY) * ease,
      z: wallBase.z,
      yaw: faceWallYaw,
      phase: 'climb',
      phaseU: u,
      perchedNow: false,
      landedNow: false,
      climbingWall: true,
    };
  }
  if (T < tL) {
    const u = clamp((T - tP) / Math.max(0.05, tm.perchDur), 0, 1);
    const s = u * u * (3 - 2 * u);
    const climbTop = Math.max(tm.fromGroundY, tm.wallTopY - 0.10);
    const crestY = tm.wallTopY + 0.02;
    return {
      x: wallBase.x + (crest.x - wallBase.x) * s,
      y: climbTop + (crestY - climbTop) * s,
      z: wallBase.z + (crest.z - wallBase.z) * s,
      yaw: faceLandYaw,
      phase: 'perch',
      phaseU: u,
      perchedNow: true,
      landedNow: false,
      climbingWall: true,
    };
  }
  if (T < tD) {
    const u = clamp((T - tL) / Math.max(0.05, tm.leapDur), 0, 1);
    const crestY = tm.wallTopY + 0.02;
    const rawY = tm.landY + (crestY - tm.landY) * (1 - u * u) + tm.leapArc * 4 * u * (1 - u);
    const y = Math.min(tm.wallTopY + 0.35, rawY);
    return {
      x: crest.x + (land.x - crest.x) * u,
      y,
      z: crest.z + (land.z - crest.z) * u,
      yaw: faceLandYaw,
      phase: 'leap',
      phaseU: u,
      perchedNow: true,
      landedNow: false,
      climbingWall: false,
    };
  }
  const u = clamp((T - tD) / Math.max(0.05, tm.landDur), 0, 1);
  return {
    x: land.x,
    y: tm.landY,
    z: land.z,
    yaw: Math.atan2(heroPos.x - land.x, heroPos.z - land.z),
    phase: T < tR ? 'land' : null,
    phaseU: u,
    perchedNow: true,
    landedNow: true,
    climbingWall: false,
  };
}

/** Known outer-cliff / water / trench drop zones that have NO solid outer ground even if Stage meshes aren't built yet (e.g. unit tests). */
function isKnownOuterVoid(sp: ShapePlan | undefined, wx: number, wz: number): boolean {
  if (!sp) return false;
  const id = sp.fixed?.id;
  const b = sp.box;
  if (id === 'wl_flagship') return true;
  if (id === 'mint' && wz < b.z0 - 0.05) return true;
  if (id === 'baimen' && wz < b.z0 - 0.05) return true;
  if (id === 'hj_boss_temple' && wz < b.z0 - 0.05) return true;
  if (id === 'nr1_boss_yard' || id === 'nr2_boss_kiln') {
    if (wz < b.z0 - 0.05 || wx < b.x0 - 0.05 || wx > b.x1 + 0.05 || wz > b.z1 + 0.95) return true;
  }
  // Natural river channel extends outside west & east walls
  if (usesNewRiverBank(sp)) {
    const span = findNaturalRiverSpan(sp);
    if (span && wz >= span.z0 - 0.35 && wz <= span.z1 + 0.35 && (wx <= b.x0 + 0.1 || wx >= b.x1 - 0.1)) {
      return true;
    }
  }
  // Water-surrounded docks & flooded lanes: outer perimeter cells adjacent to water pits have water outside
  for (const p of sp.pits) {
    if (wx >= p.x0 - 0.05 && wx <= p.x1 + 0.05 && wz >= p.z0 - 0.05 && wz <= p.z1 + 0.05) return true;
    if (p.kind === 'water' || p.kind === 'ditch') {
      if (p.x0 <= b.x0 + 0.15 && wx < b.x0 && wz >= p.z0 - 0.15 && wz <= p.z1 + 0.15) return true;
      if (p.x1 >= b.x1 - 0.15 && wx > b.x1 && wz >= p.z0 - 0.15 && wz <= p.z1 + 0.15) return true;
      if (p.z0 <= b.z0 + 0.15 && wz < b.z0 && wx >= p.x0 - 0.15 && wx <= p.x1 + 0.15) return true;
      if (p.z1 >= b.z1 - 0.15 && wz > b.z1 && wx >= p.x0 - 0.15 && wx <= p.x1 + 0.15) return true;
    }
  }
  return false;
}

/** Query solid ground Y at (wx, wz) using live FloorGrid + Stage built surface; returns null if water / pit / cliff / abyss. */
export function queryRealGroundY(
  ctx: Pick<RealEntryCtx, 'grid' | 'stage' | 'arena'>,
  wx: number,
  wz: number,
): number | null {
  const g = ctx.grid;
  const sp = ctx.arena?.shape;
  if (g) {
    const b = g.sp.box;
    const insideBox = wx >= b.x0 && wx <= b.x1 && wz >= b.z0 && wz <= b.z1;
    if (insideBox) {
      const k = g.at(wx, wz);
      if (k === PIT) return null;
      if (k === FLOOR) return g.groundAt(wx, wz);
      // OUT inside sp.box (solid walled-off infill compound)
      if (isKnownOuterVoid(sp, wx, wz)) return null;
      if (ctx.stage?.entryGroundAt) return ctx.stage.entryGroundAt(wx, wz);
      return 0;
    }
  }
  if (isKnownOuterVoid(sp, wx, wz)) return null;
  if (ctx.stage?.entryGroundAt) {
    return ctx.stage.entryGroundAt(wx, wz);
  }
  // Headless / test fallback when Stage isn't mounted: standard outdoor earth outside box
  return 0;
}

/** Compute the exact south entrance gate X cut by shapeBuild.ts (if any). */
function computeSouthGateX(sp: ShapePlan, baseGrid: FloorGrid, plan: ArenaPlan): number | null {
  if (plan.openFront || sp.fixed?.indoor || sp.fixed?.id === 'wl_flagship') return null;
  const S = Math.round(GRID / CELL);
  const T = M(WALL.thick);
  const cX = (i: number) => M(baseGrid.x0) + i * S;
  const cZ = (j: number) => M(baseGrid.z0) + j * S;
  const entX = sp.enter[0];
  const entHalf = Math.round(M(2.6) / 2);
  const runs = outline(baseGrid).filter(r => r.front);
  for (const run of runs) {
    const a0 = cX(run.a0) - (run.e0 ? T : 0);
    const a1 = cX(run.a1 + 1) - 1 + (run.e1 ? T : 0);
    if (a1 - a0 >= entHalf * 2 + 10) {
      const wantC = M(entX);
      if (wantC >= a0 + 4 && wantC <= a1 - 4) {
        const clampedC = Math.max(a0 + entHalf + 5, Math.min(a1 - entHalf - 5, wantC));
        if (clampedC - entHalf > a0 + 3 && clampedC + entHalf < a1 - 3) {
          void cZ;
          return clampedC * CELL;
        }
      }
    }
  }
  return null;
}

interface WallSegCandidate {
  ex: number;
  ez: number;
  outX: number;
  outZ: number;
  side: EntrySide;
  expectedWallTop: number;
}

function sideOfDir(outX: number, outZ: number): EntrySide {
  if (outZ < -0.5) return 'back';
  if (outZ > 0.5) return 'front';
  return outX < 0 ? 'left' : 'right';
}

/** Enumerate all actually built perimeter wall sample points matching shapeBuild.ts / arena.ts. */
function enumerateBuiltWallSamples(
  arena: ArenaPlan | null,
  liveGrid: FloorGrid | null,
  locale: string,
  flags?: EntryRoomFlags,
): { samples: WallSegCandidate[]; southGateX: number | null; baseGrid: FloorGrid | null } {
  const style = arena?.style ?? styleOf(locale);
  const defaultWallH = arena?.wallH ?? wallHOf(style);
  const sp = arena?.shape;

  // Non-shaped rectangle fallback (legacy square stage / prologue without ShapePlan)
  if (!sp || !liveGrid) {
    const b = liveGrid ? liveGrid.sp.box : PLAY;
    const samples: WallSegCandidate[] = [];
    const gates = arena?.gates ?? [];
    const inGateGap = (along: 'x' | 'z', line: number, coord: number) =>
      gates.some(q => q.along === along && Math.abs((along === 'x' ? q.z : q.x) - line) <= 0.8 && Math.abs((along === 'x' ? q.x : q.z) - coord) <= q.w * 0.5 + 0.55);

    for (let x = b.x0 + 1.6; x <= b.x1 - 1.6; x += 1.6) {
      if (!inGateGap('x', b.z0, x)) {
        samples.push({ ex: x, ez: b.z0, outX: 0, outZ: -1, side: 'back', expectedWallTop: defaultWallH });
      }
      if (!arena?.openFront && !inGateGap('x', b.z1, x)) {
        samples.push({ ex: x, ez: b.z1, outX: 0, outZ: 1, side: 'front', expectedWallTop: SOUTH_WALL_H });
      }
    }
    for (let z = b.z0 + 1.6; z <= b.z1 - 1.6; z += 1.6) {
      if (!inGateGap('z', b.x0, z)) {
        samples.push({ ex: b.x0, ez: z, outX: -1, outZ: 0, side: 'left', expectedWallTop: defaultWallH });
      }
      if (!inGateGap('z', b.x1, z)) {
        samples.push({ ex: b.x1, ez: z, outX: 1, outZ: 0, side: 'right', expectedWallTop: defaultWallH });
      }
    }
    return { samples, southGateX: null, baseGrid: liveGrid };
  }

  // Indoor rooms have full roofed shells: NEVER wall-vault!
  if (sp.fixed?.indoor) return { samples: [], southGateX: null, baseGrid: liveGrid };
  // wl_flagship has ZERO perimeter walls (open Yangtze river)
  if (sp.fixed?.id === 'wl_flagship') return { samples: [], southGateX: null, baseGrid: liveGrid };

  const baseGrid = sp.fixed
    ? new FloorGrid({ ...sp, fixed: { ...sp.fixed, closed: [] } }, 4)
    : new FloorGrid(sp, 4);
  const S = Math.round(GRID / CELL);
  const T = M(WALL.thick);
  const cX = (i: number) => M(baseGrid.x0) + i * S;
  const cZ = (j: number) => M(baseGrid.z0) + j * S;
  const gates = arena?.gates ?? [];
  const southGateX = computeSouthGateX(sp, baseGrid, arena!);
  const riverSpan = usesNewRiverBank(sp) ? findNaturalRiverSpan(sp) : null;
  const id = sp.fixed?.id;
  const samples: WallSegCandidate[] = [];

  for (const run of outline(baseGrid)) {
    if (run.front && arena?.openFront) continue;
    const L = run.along === 'x' ? cZ(run.line) : cX(run.line);
    const a0 = (run.along === 'x' ? cX(run.a0) : cZ(run.a0)) - (run.e0 ? T : 0);
    const a1 = (run.along === 'x' ? cX(run.a1 + 1) : cZ(run.a1 + 1)) - 1 + (run.e1 ? T : 0);
    const lineM = L * CELL;

    // Platform elevation along this run (matches shapeBuild.ts:110-118)
    let maxPlatM = 0;
    for (let idx = run.a0; idx <= run.a1; idx++) {
      const ci = run.along === 'x' ? idx : (run.out < 0 ? run.line : run.line - 1);
      const cj = run.along === 'x' ? (run.out < 0 ? run.line : run.line - 1) : idx;
      const ev = baseGrid.elevAt(ci, cj);
      if (ev === 4) maxPlatM = Math.max(maxPlatM, PLAT_H);
      else if (ev === 2) maxPlatM = Math.max(maxPlatM, LOW_PLAT_H);
    }

    // Exact built wall height per shapeBuild.ts:144-224
    let expectedH = (run.front ? SOUTH_WALL_H : defaultWallH) + maxPlatM;
    const isNorthOuter = run.along === 'x' && run.out < 0 && Math.abs(L - M(sp.box.z0)) <= 1;
    const isEastOuter = run.along === 'z' && run.out > 0 && Math.abs(L - M(sp.box.x1)) <= 1;

    if (id === 'fallen_hall' && isNorthOuter) {
      expectedH = 56 * CELL;
    } else if (id === 'baimen' && (isNorthOuter || run.front)) {
      expectedH = 10 * CELL; // 0.70m battlements
    } else if (id === 'hj_boss_temple' && isNorthOuter) {
      expectedH = 9 * CELL; // 0.63m stone curb (valley drop outside anyway)
    } else if (id === 'cx_hall' && isNorthOuter) {
      // Phase 1 has towering blade wall (no climbing); Phase 2 north wall shattered open -> handled as opening rush!
      continue;
    } else if (id === 'nr1_boss_yard' && (isNorthOuter || isEastOuter)) {
      expectedH = 9 * CELL; // 0.63m palisade (cliff outside anyway)
    } else if (id === 'nr2_boss_kiln' && isNorthOuter) {
      expectedH = 9 * CELL; // 0.63m parapet (valley drop outside anyway)
    } else if (id === 'mint' && isNorthOuter) {
      expectedH = 10 * CELL; // 0.70m balustrade (9m cliff outside anyway)
    }
    void flags;

    // Subtract gate gaps + south entrance gate gap (exact same cuts as shapeBuild.ts:89-134)
    const runGaps: Array<[number, number]> = gates
      .filter(q => q.along === run.along && Math.abs((run.along === 'x' ? M(q.z) : M(q.x)) - L) <= T + 1)
      .map(q => (run.along === 'x'
        ? [M(q.x - q.w / 2) - 4, M(q.x + q.w / 2) + 4]
        : [M(q.z - q.w / 2) - 4, M(q.z + q.w / 2) + 4]) as [number, number])
      .filter(([ga, gb]) => gb > a0 + 2 && ga < a1 - 2);
    if (run.front && southGateX != null) {
      const sc = M(southGateX);
      const eh = Math.round(M(2.6) / 2) + 4;
      runGaps.push([sc - eh, sc + eh]);
    }
    runGaps.sort((p, q) => p[0] - q[0]);
    const merged: Array<[number, number]> = [];
    for (const gp of runGaps) {
      if (merged.length && gp[0] <= merged[merged.length - 1][1]) {
        merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], gp[1]);
      } else {
        merged.push([gp[0], gp[1]]);
      }
    }

    const cuts = [a0, ...merged.flat(), a1];
    const outX = run.along === 'z' ? run.out : 0;
    const outZ = run.along === 'x' ? run.out : 0;
    const side = sideOfDir(outX, outZ);

    for (let i = 0; i < cuts.length; i += 2) {
      const s0 = cuts[i] * CELL + 0.75;
      const s1 = cuts[i + 1] * CELL - 0.75;
      if (s1 - s0 < 0.4) continue;
      const count = Math.max(1, Math.floor((s1 - s0) / 1.45) + 1);
      for (let k = 0; k < count; k++) {
        const coord = count === 1 ? (s0 + s1) * 0.5 : s0 + ((s1 - s0) * k) / (count - 1);
        const ex = run.along === 'x' ? coord : lineM;
        const ez = run.along === 'x' ? lineM : coord;
        // Skip walls cleared out by buildNaturalRiver
        if (riverSpan && run.along === 'z' && ez >= riverSpan.z0 - 0.45 && ez <= riverSpan.z1 + 0.45) {
          if (Math.abs(ex - sp.box.x0) < 0.8 || Math.abs(ex - sp.box.x1) < 0.8) continue;
        }
        // Fallen hall north wall has a broken lower section on the west half
        let hHere = expectedH;
        if (id === 'fallen_hall' && isNorthOuter) {
          const midM = ((cuts[i] + cuts[i + 1]) * 0.5) * CELL;
          if (ex < midM) hHere = 42 * CELL;
        }
        samples.push({ ex, ez, outX, outZ, side, expectedWallTop: hHere });
      }
    }
  }

  return { samples, southGateX, baseGrid };
}

/** Find a valid dry landing spot inside the arena along inward direction (inX, inZ) from wall/door point (ex, ez). */
function findDryLanding(
  ctx: RealEntryCtx,
  ex: number,
  ez: number,
  inX: number,
  inZ: number,
  sz: number,
  minDist: number,
  maxDist: number,
  preferTarget: THREE.Vector3,
  allowRelaxedSpacing: boolean,
): { land: THREE.Vector3; landY: number } | null {
  const g = ctx.grid;
  // Immediate interior strip must not be a pit (never vault over a wall straight into water/ditch/lava/poison!)
  if (g) {
    const nearX = ex + inX * 0.55;
    const nearZ = ez + inZ * 0.55;
    if (g.pitAt(nearX, nearZ) !== null) return null;
  }
  const minFoeGap = allowRelaxedSpacing ? 0.9 : 1.5;
  const minOccGap = allowRelaxedSpacing ? 0.9 : 1.6;
  for (let d = minDist; d <= maxDist + 0.01; d += 0.35) {
    const lx = ex + inX * d;
    const lz = ez + inZ * d;
    if (g) {
      if (g.at(lx, lz) !== FLOOR || g.pitAt(lx, lz) !== null) continue;
      if (!g.clear(lx, lz, 0.38)) continue;
      // Ensure straight interior landing zone doesn't cross a pit
      if (g.pitAt(ex + inX * (d * 0.5), ez + inZ * (d * 0.5)) !== null) continue;
    }
    const ly = g ? g.groundAt(lx, lz) : 0;
    if (!ctx.solids.free(lx, lz, 0.44, 0.3, ly)) continue;
    if (sz >= 0 && ctx.pieces && ctx.pieces.zoneAt(lx, lz) !== sz) continue;
    // Must be reachable from target (so we never drop into a sealed treasure closet!)
    if (g && g.at(preferTarget.x, preferTarget.z) === FLOOR && g.steps(lx, lz, preferTarget.x, preferTarget.z) < 0) {
      continue;
    }
    if (!allowRelaxedSpacing) {
      if (ctx.foes.some(f => f.st !== 'dead' && Math.hypot(f.pos.x - lx, f.pos.z - lz) < minFoeGap)) continue;
      if (ctx.occupiedLands?.some(o => Math.hypot(o.x - lx, o.z - lz) < minOccGap)) continue;
    }
    return { land: V3(lx, ly, lz), landY: ly };
  }
  return null;
}

/** Collect all verified real-path entry candidates (doors, open gates, south entrance, ship gangways, and verified real walls). */
export function collectRealEntryCandidates(
  ctx: RealEntryCtx,
  target: THREE.Vector3,
  sz: number,
  i: number,
  allowRelaxedSpacing = false,
): RealEntryWay[] {
  const g = ctx.grid;
  const arena = ctx.arena;
  const sp = arena?.shape;
  const id = sp?.fixed?.id;
  const candidates: RealEntryWay[] = [];

  // 12-11 晚修：小怪到达真实落脚点/门内落点 land 后即原地结束进场，直接交回正常避障寻路战斗；
  // 严禁把 to 指向远离落点 10–16m 的随机刷怪点 target（否则落地后会超速直线穿障鬼畜狂奔）！
  const resolveTo = (land: THREE.Vector3): THREE.Vector3 => land.clone();

  // ── 1) wl_flagship (Two chained Lou-Chuan ships surrounded by Yangtze River: NO walls, ONLY real deck gangways / companionways) ──
  if (id === 'wl_flagship' && sp && g) {
    const L = flagshipLayout(sp.box);
    const deckDoors: Array<{ fx: number; fz: number; inX: number; inZ: number; side: EntrySide; tag: string }> = [];
    if (!ctx.flags?.flagshipShifted) {
      // Phase 1 on Main Flagship: stern companionway (South deck) & prow deck stairs (North deck) — strictly on solid deck planks!
      const off = ((i % 3) - 1) * 1.6;
      deckDoors.push(
        { fx: L.mainCX + off, fz: L.sternZ1 - 0.55, inX: 0, inZ: -1, side: 'front', tag: 'gangway:stern' },
        { fx: L.mainCX - 2.6 + (i % 2) * 5.2, fz: L.bowZ0 + 0.55, inX: 0, inZ: 1, side: 'back', tag: 'gangway:prow' },
      );
    } else {
      // Phase 2: East Warship North & East exit gangways + Main Ship stern companionway
      const off = ((i % 3) - 1) * 1.1;
      deckDoors.push(
        { fx: (L.exitNX0 + L.exitNX1) * 0.5 + off, fz: L.exitNZ0 + 0.45, inX: 0, inZ: 1, side: 'back', tag: 'gangway:north' },
        { fx: L.exitEX1 - 0.45, fz: (L.exitEZ0 + L.exitEZ1) * 0.5, inX: -1, inZ: 0, side: 'right', tag: 'gangway:east' },
        { fx: L.mainCX + off, fz: L.sternZ1 - 0.55, inX: 0, inZ: -1, side: 'front', tag: 'gangway:stern' },
      );
    }
    for (const dd of deckDoors) {
      if (g.at(dd.fx, dd.fz) !== FLOOR || g.pitAt(dd.fx, dd.fz) !== null) continue;
      const fy = g.groundAt(dd.fx, dd.fz);
      const hit = findDryLanding(ctx, dd.fx, dd.fz, dd.inX, dd.inZ, sz, 1.4, 3.2, target, allowRelaxedSpacing);
      if (!hit) continue;
      const to = resolveTo(hit.land);
      const from = V3(dd.fx, fy, dd.fz);
      const dist = Math.hypot(to.x - from.x, to.z - from.z);
      candidates.push({
        from,
        wallBase: from.clone(),
        crest: from.clone(),
        land: hit.land,
        to,
        wall: 0,
        wallTopY: fy,
        fromGroundY: fy,
        mode: 'gangway',
        side: dd.side,
        rush: true,
        rushDur: Math.max(0.45, dist / 4.2),
        entryKind: dd.tag,
      });
    }
    return candidates;
  }

  // ── 2) Indoor rooms: strictly real doorway openings (NO wall vaulting under a roof!) ──
  const indoor = sp?.fixed?.indoor;
  if (indoor && g) {
    const fx = sp.fixed!;
    const doors: Array<{ x: number; z: number; inX: number; inZ: number; side: EntrySide; gateId?: string }> = [];
    for (const ex of fx.exits) {
      const inX = ex.side === 'left' ? 1 : ex.side === 'right' ? -1 : 0;
      const inZ = ex.side === 'back' ? 1 : 0;
      doors.push({ x: ex.x, z: ex.z, inX, inZ, side: ex.side, gateId: ex.side });
    }
    // Also support south doorway opening if present
    const southOp = indoor.openings.find(o => o.side === 'south');
    if (southOp && southOp.x0 != null && southOp.x1 != null) {
      doors.push({ x: (southOp.x0 + southOp.x1) * 0.5, z: sp.box.z1, inX: 0, inZ: -1, side: 'front' });
    }
    for (const dr of doors) {
      const lat = ((i % 3) - 1) * 0.55;
      const sx = -dr.inZ, szDir = dr.inX;
      const fxX = dr.x - dr.inX * 1.15 + sx * lat;
      const fxZ = dr.z - dr.inZ * 1.15 + szDir * lat;
      const fy = g.groundAt(dr.x, dr.z);
      const hit = findDryLanding(ctx, dr.x + sx * lat, dr.z + szDir * lat, dr.inX, dr.inZ, sz, 1.8, 3.4, target, allowRelaxedSpacing);
      if (!hit) continue;
      const to = resolveTo(hit.land);
      const from = V3(fxX, fy, fxZ);
      const dist = Math.hypot(to.x - from.x, to.z - from.z);
      candidates.push({
        from,
        wallBase: from.clone(),
        crest: V3(dr.x, fy, dr.z),
        land: hit.land,
        to,
        wall: 0,
        wallTopY: fy,
        fromGroundY: fy,
        mode: 'door',
        side: dr.side,
        rush: true,
        rushDur: Math.max(0.48, dist / 4.2),
        rushGateId: dr.gateId,
        entryKind: `door:${dr.side}`,
      });
    }
    return candidates;
  }

  // ── 3) Outdoor rooms: real doorways / open gates / south entrance gate / shattered walls ──
  const { samples, southGateX } = enumerateBuiltWallSamples(arena, g, ctx.locale, ctx.flags);

  const pushGroundOpening = (
    gx: number,
    gz: number,
    outX: number,
    outZ: number,
    side: EntrySide,
    mode: 'door' | 'opening',
    entryKind: string,
    gateId?: string,
  ) => {
    const inX = -outX, inZ = -outZ;
    // Try starting outside doorway; if outside is cliff/water, step back to the dry threshold apron (still on real ground, never over cliff!)
    let fromX = gx + outX * 0.95;
    let fromZ = gz + outZ * 0.95;
    let fy = queryRealGroundY(ctx, fromX, fromZ);
    if (fy === null) {
      fromX = gx + outX * 0.35;
      fromZ = gz + outZ * 0.35;
      fy = queryRealGroundY(ctx, fromX, fromZ);
    }
    if (fy === null && g && g.at(gx + inX * 0.4, gz + inZ * 0.4) === FLOOR) {
      // Only allow threshold-edge start on cliffside rooms when gate itself opens onto solid floor (e.g. south ramp/stairs)
      if (side !== 'front') return;
      fromX = gx + inX * 0.35;
      fromZ = gz + inZ * 0.35;
      fy = g.groundAt(fromX, fromZ);
    }
    if (fy === null) return;
    const hit = findDryLanding(ctx, gx, gz, inX, inZ, sz, 1.4, 3.2, target, allowRelaxedSpacing);
    if (!hit) return;
    if (Math.abs(fy - hit.landY) > 1.25) return;
    const to = resolveTo(hit.land);
    const from = V3(fromX, fy, fromZ);
    const dist = Math.hypot(to.x - from.x, to.z - from.z);
    candidates.push({
      from,
      wallBase: from.clone(),
      crest: V3(gx, fy, gz),
      land: hit.land,
      to,
      wall: 0,
      wallTopY: fy,
      fromGroundY: fy,
      mode,
      side,
      rush: true,
      rushDur: Math.max(0.45, dist / 4.2),
      ...(gateId ? { rushGateId: gateId } : {}),
      entryKind,
    });
  };

  // 3a) Open perimeter gates (arena.gates where gt.open === true)
  if (arena) {
    for (const gt of arena.gates) {
      if (!gt.open) continue;
      const side = sideOfDir(gt.out[0], gt.out[1]);
      const lat = ((i % 3) - 1) * (arena.villageGate ? gt.w / 4 : 0.55);
      const gx = gt.along === 'x' ? gt.x + lat : gt.x;
      const gz = gt.along === 'z' ? gt.z + lat : gt.z;
      pushGroundOpening(gx, gz, gt.out[0], gt.out[1], side, 'door', `door:${side}`, gt.id);
    }
  }

  // 残村清场前的大门已被伏兵推开。增援沿同一门洞三路错开，不再抽取墙头。
  if (arena?.villageGate) return candidates;

  // 3b) South entrance gate cut by shapeBuild.ts (the opening Liu Bai walked in through!)
  if (sp && southGateX != null) {
    const lat = ((i % 3) - 1) * 0.55;
    pushGroundOpening(southGateX + lat, sp.box.z1, 0, 1, 'front', 'opening', 'opening:south');
  } else if (arena?.openFront && sp) {
    const lat = ((i % 3) - 1) * 1.4;
    const sx = clamp(sp.enter[0] + lat, sp.box.x0 + 2.0, sp.box.x1 - 2.0);
    pushGroundOpening(sx, sp.box.z1, 0, 1, 'front', 'opening', 'opening:south');
  }

  // 3c) cx_hall Phase 2: shattered north wall opens directly onto snowfield ground!
  if (id === 'cx_hall' && ctx.flags?.cxHallShifted && sp) {
    const bx0 = sp.box.x0 + 5.5, bx1 = sp.box.x1 - 5.5;
    for (let k = 0; k < 3; k++) {
      const nx = bx0 + ((bx1 - bx0) * (k + 0.5)) / 3;
      pushGroundOpening(nx, sp.box.z0, 0, -1, 'back', 'opening', 'opening:breach_north');
    }
  }

  // 雪村的方院在 PLAY 外还有一道墙缝、出挑的压顶石与积雪。两波守哨共用实测墙冠和墙外起步点。
  const snowYard = !sp && arena?.openFront && ctx.locale === 'hj_village';
  // ── 4) Verified real walls along outline(baseGrid) ──
  for (const s of samples) {
    const inX = -s.outX, inZ = -s.outZ;
    // Sample real built wall top height at the wall centerline (WALL.thick * 0.5 outside inner face)
    const wallSampleX = s.ex + s.outX * (WALL.thick * 0.5);
    const wallSampleZ = s.ez + s.outZ * (WALL.thick * 0.5);
    let realWallTop = s.expectedWallTop;
    if (ctx.stage?.entryWallHeightAt) {
      const measured = ctx.stage.entryWallHeightAt(wallSampleX, wallSampleZ);
      if (measured < 0.45) continue; // No real wall built here!
      if (snowYard && measured > s.expectedWallTop + .42) continue; // gatehouse
      realWallTop = snowYard ? measured : Math.min(s.expectedWallTop + 0.12, Math.max(0.45, measured));
    }
    if (realWallTop < 0.45 || realWallTop > 4.6) continue;

    // Place climb start directly outside the outer face of the real wall on solid ground
    const outerDist = WALL.thick + (snowYard ? WALL.gap + .5 : .26);
    const wallBaseX = s.ex + s.outX * outerDist;
    const wallBaseZ = s.ez + s.outZ * outerDist;
    const fromX = wallBaseX;
    const fromZ = wallBaseZ;

    // Verify solid ground under `from` (rejects water, river, ditch, cliff, molten, poison!)
    const fromGroundY = queryRealGroundY(ctx, fromX, fromZ);
    if (fromGroundY === null) continue;
    // Never spawn inside a sealed/walkable interior FLOOR cell on the other side of an interior wall!
    if (g && g.at(fromX, fromZ) === FLOOR) continue;
    // Never spawn buried inside another tall solid wall/roof right behind `from`
    if (ctx.stage?.entryWallHeightAt) {
      const backH = ctx.stage.entryWallHeightAt(s.ex + s.outX * (outerDist + 0.45), s.ez + s.outZ * (outerDist + 0.45));
      if (backH > realWallTop + 0.85) continue;
    }

    const wallClearH = realWallTop - fromGroundY;
    if (wallClearH < 0.45) continue;

    const hit = findDryLanding(ctx, s.ex, s.ez, inX, inZ, sz, 1.35, 2.55, target, allowRelaxedSpacing);
    if (!hit) continue;
    if (realWallTop < hit.landY + 0.40) continue;

    const to = resolveTo(hit.land);
    const mode: EntryMode = wallClearH >= 1.2 ? 'vault' : 'low_vault';
    candidates.push({
      from: V3(fromX, fromGroundY, fromZ),
      wallBase: V3(wallBaseX, fromGroundY, wallBaseZ),
      crest: V3(s.ex, realWallTop, s.ez),
      land: hit.land,
      to,
      wall: wallClearH,
      wallTopY: realWallTop,
      fromGroundY,
      mode,
      side: s.side,
      rush: false,
      entryKind: `${mode}:${s.side}`,
    });
  }

  return candidates;
}

export interface PickEntryOpts {
  preferSide?: 'back' | 'left' | 'right' | null;
  preferRush?: boolean;
  zoneBox?: { x0: number; x1: number; z0: number; z1: number } | null;
  sz?: number;
}

/**
 * Pick the highest-scoring verified real entry path for a wave / reinforcement enemy.
 * Returns null if no real entry path exists (never invents a fake air/water wall!).
 */
export function pickRealEntryPath(
  ctx: RealEntryCtx,
  target: THREE.Vector3,
  heroPos: THREE.Vector3,
  i: number,
  opts: PickEntryOpts = {},
): RealEntryWay | null {
  const sz = opts.sz ?? -1;
  let cands = collectRealEntryCandidates(ctx, target, sz, i, false);
  if (!cands.length) {
    cands = collectRealEntryCandidates(ctx, target, sz, i, true);
  }
  if (!cands.length) return null;

  // Optional zoneBox preference (e.g. bank-restricted Wave 0 overflow)
  const zb = opts.zoneBox;
  if (zb) {
    const inZb = cands.filter(c =>
      c.land.x >= zb.x0 - 0.5 && c.land.x <= zb.x1 + 0.5 &&
      c.land.z >= zb.z0 - 0.5 && c.land.z <= zb.z1 + 0.5,
    );
    if (inZb.length) cands = inZb;
  }

  const prefSides: EntrySide[] = ['back', 'left', 'right'];
  const rotSide = prefSides[(i + ctx.wave) % 3];
  const wantSide = opts.preferSide ?? rotSide;

  let best: RealEntryWay | null = null;
  let bestScore = -1e9;
  for (let k = 0; k < cands.length; k++) {
    const c = cands[k];
    let score = 0;
    const dHero = Math.hypot(c.land.x - heroPos.x, c.land.z - heroPos.z);
    const dTarget = Math.hypot(c.land.x - target.x, c.land.z - target.z);

    // Avoid spawning right on top of Liu Bai
    if (dHero < 2.4) score -= 120;
    else if (dHero < 3.6) score -= 45;
    else score += Math.min(26, dHero * 2.2);

    // Prefer paths reasonably close to target spot
    score -= dTarget * 1.35;

    // Direction preference & multi-directional pincer variety
    if (opts.preferSide && c.side === opts.preferSide) score += 60;
    else if (c.side === wantSide) score += 28;
    if (c.side === 'front') score -= 38; // Camera-side south wall/opening last unless it's the only real path (e.g. cliff plateaus!)

    // Mode preferences
    if (c.mode === 'door' || c.mode === 'gangway') score += opts.preferRush ? 55 : 20;
    else if (c.mode === 'opening') score += opts.preferRush ? 38 : 6;
    else if (c.mode === 'vault') score += 12;
    else if (c.mode === 'low_vault') score += 4;

    // Slight spacing bonus away from other currently-entering foes
    if (ctx.occupiedLands?.length) {
      let minOcc = 99;
      for (const o of ctx.occupiedLands) {
        const d = Math.hypot(o.x - c.land.x, o.z - c.land.z);
        if (d < minOcc) minOcc = d;
      }
      if (minOcc < 2.0) score -= (2.0 - minOcc) * 24;
    }

    // Deterministic spread across indices so enemies in a wave fan out along the wall/doors
    score += (((i * 7 + k * 13) % 7) - 3) * 1.2;

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

/** Suppress unused import warning for Gate type */
export type _GateRef = Gate;
