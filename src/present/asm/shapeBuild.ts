// 屋子形状的体素（11-18 屋子形态）：照 ShapePlan 砌外墙（沿着能走的地的轮廓，前方镜头这边不围）、挖水塘 / 河 / 深沟、搭桥、
// 给被墙围住的实地封顶。墙用各地点原来的那套（残村夯土墙、麦田编篱、破庙砖墙，asm/arena.ts 的 wallPiece），所以和方院的墙一个样子。
// 铁律照旧：横平竖直，坑边和桥都是成块的；水是深色水面 + 两层台阶的岸，深沟是黑底 + 两层往里收的土壁——一眼看出「掉下去就完了」。
import * as THREE from 'three';
import { CELL } from '../bestiary/kit';
import { M, GRID } from '../scenes/props';
import type { Ctx } from '../scenes/stage';
import type { Rect } from './types';
import { FloorGrid, FLOOR, OUT, PIT, LOW_PLAT_H, PLAT_H, type PitKind, type PlatformRect, type RampRect, type ShapePlan } from './roomShape';
import { wallPiece, gateFrame, southGateFrame, WALL, SOUTH_WALL_H, wallHOf, type ArenaPlan, type WallStyle } from './arena';
import { castPit } from './luoyang/molten';
import { LY, palaceWall, frame } from './luoyang/ly_kit';
import { createWaterMesh, createMergedWaterMesh } from '../look/water';
import { ridgeTrench, ridgeEarthPier, ridgePostBuild, ridgePlatform, ridgeRamp } from './hanmo/hj_ridge_set';
import { alleyPlatform, alleyRamp } from './hanmo/hj_infill';
import { millCanalAndCulvert, millHeadracePit, millPostBuild } from './hanmo/hj_mill_set';
import { buildIndoorShell, type IndoorShellPalette } from './indoorShell';
import { buildGranaryNorthLadders, buildGrainPit, granaryShellPal } from './hanmo/hj_granary_set';
import { resolveWaterSpec, usesMixedWater, usesNaturalCanal, usesNaturalRiver } from './riverBankLogic';
import { buildNaturalRiver } from './riverBank';
import { buildNaturalCanal } from './canalBank';
import { buildMixedWaterBody } from './waterMixedBank';
import { MAP_BY_ID } from './roomMaps';
import { districtOf, southScreen, wallWindow } from './chapterArchitecture';

/** Map `indoor.look` names to their shell palette factory (keeps indoorShell.ts independent of hanmo/*). */
const INDOOR_LOOK_PAL: Record<string, () => IndoorShellPalette> = {
  granary: granaryShellPal,
};
const warnedIndoorLooks = new Set<string>();
export function resolveIndoorShellPal(look: string): IndoorShellPalette {
  const fn = INDOOR_LOOK_PAL[look];
  if (fn) return fn();
  if (!warnedIndoorLooks.has(look)) {
    warnedIndoorLooks.add(look);
    console.warn(`[shapeBuild] Unknown indoor.look "${look}", falling back to granary shell palette`);
  }
  return granaryShellPal();
}

/** cells per floor-grid step */
const S = Math.round(GRID / CELL);
/** the knee-high wall (cells) on the camera side of the floor: the back of a walled-off block, seen across the floor */
const LOW = 8;
type B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number | null) => void;
const PAL = {
  water: 0x1c3240, waterE: 0x060c10, waterL: 0x4a6a7a, bed: 0x14181a, bank: 0x6e5c42, bankD: 0x54462f, bankL: 0x86704e, stone: 0x86827a, stoneD: 0x67635c, stoneL: 0xa09a90, stoneW: 0x4e4b46,
  pitD: 0x0e0c0a, pit1: 0x4a3c2a, pit2: 0x2a2219, pitE: 0x5a4a34, wood: 0x6e5238, woodD: 0x4a3622, woodL: 0x8e6e4c, post: 0x3e2c1e,
};

/** a wall run along the floor's outline: along axis, the border line (cells of the floor grid), the floor cells it runs along (a0..a1),
 *  which side the wall stands on (out), and whether each end turns a corner round the outside of the floor (grows by the wall's thickness
 *  there so the corner closes; an end where the floor wraps round the wall's end stays flush — it would poke into the floor) */
interface Run { along: 'x' | 'z'; line: number; a0: number; a1: number; out: 1 | -1; e0: boolean; e1: boolean; front?: boolean }
/** the floor's outline as wall runs: every floor / not-floor border, INCLUDING the camera-side (+z) front border on FLOOR cells
 *  (act-189: real physical chest-high south walls replace the old invisible airwall; PIT water/ditch cells along +z stay open) */
export function outline(g: FloorGrid): Run[] {
  const runs: Run[] = [], fl = (i: number, j: number) => g.kind(i, j) === FLOOR || g.kind(i, j) === PIT, frontJ = g.iz(g.sp.box.z1 - 0.01);
  // rows: a border between cell (i, j) and (i, j ± 1)
  for (let j = 0; j < g.nz; j++) for (const out of [-1, 1] as const) {
    const isFront = out > 0 && j >= frontJ;
    let s = -1;
    for (let i = 0; i <= g.nx; i++) {
      const cellOk = isFront ? g.kind(i, j) === FLOOR : fl(i, j);
      const edge = i < g.nx && cellOk && g.kind(i, j + out) === OUT;
      if (edge && s < 0) s = i;
      if (!edge && s >= 0) {
        const endOk = (idx: number) => isFront ? g.kind(idx, j) !== FLOOR : !fl(idx, j);
        runs.push({ along: 'x', line: out < 0 ? j : j + 1, a0: s, a1: i - 1, out, e0: endOk(s - 1), e1: endOk(i), ...(isFront ? { front: true } : {}) });
        s = -1;
      }
    }
  }
  for (let i = 0; i < g.nx; i++) for (const out of [-1, 1] as const) {
    let s = -1;
    for (let j = 0; j <= g.nz; j++) {
      const edge = j < g.nz && fl(i, j) && g.kind(i + out, j) === OUT;
      if (edge && s < 0) s = j;
      if (!edge && s >= 0) { runs.push({ along: 'z', line: out < 0 ? i : i + 1, a0: s, a1: j - 1, out, e0: !fl(i, s - 1), e1: !fl(i, j) }); s = -1; }
    }
  }
  return runs;
}

/** walls, gates, the pits, the bridges and the tops of the walled-off parts into the scene's cells (the shape's floor = ground) */
export function buildShape(c: Ctx, sp: ShapePlan, plan: ArenaPlan, seed: number) {
  const box: B = (x0, y0, z0, x1, y1, z1, col) => { c.w.box(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), col); };
  // (a drawn room's doors, hollow walls and barricades are moving pieces (act/puzzles.ts): the walls are built round them as if open)
  const g = new FloorGrid(sp.fixed ? { ...sp, fixed: { ...sp.fixed, closed: [] } } : sp, 4), T = M(WALL.thick), H = M(plan.wallH ?? wallHOf(plan.style)) - 1, Hfront = M(SOUTH_WALL_H) - 1;
  const cX = (i: number) => M(g.x0) + i * S, cZ = (j: number) => M(g.z0) + j * S;
  const r = (k: number) => { let h = (seed * 374761393 + k * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  // gates cut their gap in the run they sit on (the run's line, and only where the gap overlaps the run)
  const gaps = (run: Run) => {
    const line = run.along === 'x' ? cZ(run.line) : cX(run.line), lo = (run.along === 'x' ? cX(run.a0) : cZ(run.a0)) - T, hi = (run.along === 'x' ? cX(run.a1 + 1) : cZ(run.a1 + 1)) + T;
    return plan.gates.filter(q => q.along === run.along && Math.abs((run.along === 'x' ? M(q.z) : M(q.x)) - line) <= T + 1)
      .map(q => run.along === 'x' ? [M(q.x - q.w / 2), M(q.x + q.w / 2)] : [M(q.z - q.w / 2), M(q.z + q.w / 2)]).filter(([a, b]) => b > lo + 2 && a < hi - 2);
  };
  if (sp.fixed?.indoor) {
    buildIndoorShell(c, sp, plan, resolveIndoorShellPal(sp.fixed.indoor.look));
  } else {
  let salt = 10;
  let placedSouthGate = false;
  const district = districtOf(sp.fixed && MAP_BY_ID[sp.fixed.id]);
  let window: { score: number; run: Run; centre: number; face: number; base: number } | undefined;
  const entX = sp.enter[0], entGateW = 2.6, entHalf = Math.round(M(entGateW) / 2);
  // Build front (camera-side) chest-high runs first so full-height side walls cleanly lock over their corners
  const runs = outline(g).map(run => ({ run, low: !!run.front || (run.along === 'x' && run.out > 0) })).sort((a, b) => Number(b.low) - Number(a.low));
  for (const { run, low } of runs) {
    if (run.front && plan.openFront) continue;
    // the wall stands just outside the floor: its inner face on the border line, T cells thick outward
    const L = run.along === 'x' ? cZ(run.line) : cX(run.line), b0 = run.out < 0 ? L - T : L, b1 = b0 + T - 1;
    const a0 = (run.along === 'x' ? cX(run.a0) : cZ(run.a0)) - (run.e0 ? T : 0), a1 = (run.along === 'x' ? cX(run.a1 + 1) : cZ(run.a1 + 1)) - 1 + (run.e1 ? T : 0);
    // Keep the 2.38 m camera-side boundary and full-height inner walls. Only the southern frame is openwork.
    // Raise any wall run bordering an elevated platform (+ 0.56 m or ^ 1.12 m) so perimeter walls stay flush above the deck!
    let maxPlatCells = 0;
    for (let idx = run.a0; idx <= run.a1; idx++) {
      const ci = run.along === 'x' ? idx : (run.out < 0 ? run.line : run.line - 1);
      const cj = run.along === 'x' ? (run.out < 0 ? run.line : run.line - 1) : idx;
      const ev = g.elevAt(ci, cj);
      if (ev === 4) maxPlatCells = Math.max(maxPlatCells, M(PLAT_H));
      else if (ev === 2) maxPlatCells = Math.max(maxPlatCells, M(LOW_PLAT_H));
    }
    const h = (run.front ? Hfront : H) + maxPlatCells; void low; void LOW;
    const runGaps = gaps(run);
    let southGateX: number | null = null;
    if (run.front && !placedSouthGate && a1 - a0 >= entHalf * 2 + 10) {
      const wantC = M(entX);
      if (wantC >= a0 + 4 && wantC <= a1 - 4) {
        const clampedC = Math.max(a0 + entHalf + 5, Math.min(a1 - entHalf - 5, wantC));
        if (clampedC - entHalf > a0 + 3 && clampedC + entHalf < a1 - 3) {
          runGaps.push([clampedC - entHalf, clampedC + entHalf]);
          southGateX = clampedC * CELL;
          placedSouthGate = true;
        }
      }
    }
    const cuts = [a0, ...runGaps.flat().sort((p, q) => p - q), a1];
    for (let i = 0; i < cuts.length; i += 2) {
      const s0 = cuts[i] + (i ? 1 : 0), s1 = cuts[i + 1] - (i + 1 < cuts.length - 1 ? 1 : 0); if (s1 - s0 < 2) continue;
      if (run.front) {
        // Ensure solid foundation cells at y = -1 under south wall segments so coastal/flooded rooms never float
        for (let X = s0; X <= s1; X++) for (let Z = b0; Z <= b1; Z++) if (!c.w.has(X, -1, Z)) c.w.set(X, -1, Z, PAL.stoneD);
      }
      if (sp.fixed?.id === 'wl_flagship') {
        // Two-ship Lou-Chuan deck in open Yangtze river: never build walls out in the perimeter river water!
        // Low crimson/tar gunwale rails are dressed directly onto the permanent deck rims in wl_tower.ts.
        continue;
      }
      if (sp.fixed?.id === 'fallen_hall' && run.along === 'x' && run.out < 0 && Math.abs(L - M(sp.box.z0)) <= 1) {
        const brokenEnd = Math.floor((s0 + s1) / 2);
        palaceWall(frame(c.w, 0, 0), s0, s1, b0, b1, 56,
          { drops: [[s0, brokenEnd, 42]], seed, plaster: 0.95 });
      } else if (sp.fixed?.id === 'baimen' && ((run.along === 'x' && run.out < 0 && Math.abs(L - M(sp.box.z0)) <= 1) || run.front)) {
        // Xiapi White Gate city-wall battlements: brighter cool-grey wet-brick merlons along north & south rampart edges (max y = 10 => 0.70m, never blocks vista!)
        for (let X = s0; X <= s1; X++) for (let Z = b0; Z <= b1; Z++) if (!c.w.has(X, -1, Z)) c.w.set(X, -1, Z, 0x626e78);
        box(s0, 0, b0, s1, 4, b1, 0x707e8a);
        box(s0, 5, b0, s1, 5, b1, 0x8696a2);
        for (let x = s0 + 2; x <= s1 - 6; x += 14) {
          const xEnd = Math.min(s1 - 1, x + 8);
          box(x, 6, b0, xEnd, 9, b1, 0x7a8996);
          box(x, 10, b0, xEnd, 10, b1, 0xc2d2de);
        }
      } else if (sp.fixed?.id === 'hj_boss_temple' && run.along === 'x' && run.out < 0 && Math.abs(L - M(sp.box.z0)) <= 1) {
        // Broken temple terrace north cliff rim: low weathered Han stone dais curb (max y = 8 => 0.56m, leaves Phase-2 burning wheatfields wide open!)
        for (let X = s0; X <= s1; X++) for (let Z = b0; Z <= b1; Z++) if (!c.w.has(X, -1, Z)) c.w.set(X, -1, Z, 0x625a4e);
        box(s0, 0, b0, s1, 4, b1, 0x6a645a);
        box(s0, 5, b0, s1, 6, b1, 0x827b70);
        for (let x = s0 + 4; x <= s1 - 4; x += 28) {
          box(x - 2, 0, b0, x + 2, 8, b1, 0x746d62);
          box(x - 2, 9, b0, x + 2, 9, b1, 0x948d80);
        }
      } else if (sp.fixed?.id === 'cx_hall' && run.along === 'x' && run.out < 0 && Math.abs(L - M(sp.box.z0)) <= 1) {
        // Cui Vault north breach threshold: low dark granite & timber sill (max y = 6 => 0.42m);
        // the towering Phase-1 North Blade Wall & half-roof are built dynamically in CxHallSetpiece so they shatter cleanly in Phase 2!
        for (let X = s0; X <= s1; X++) for (let Z = b0; Z <= b1; Z++) if (!c.w.has(X, -1, Z)) c.w.set(X, -1, Z, 0x363a44);
        box(s0, 0, b0, s1, 4, b1, 0x3c414d);
        box(s0, 5, b0, s1, 6, b1, 0x545a68);
      } else if (sp.fixed?.id === 'nr1_boss_yard' && (
        (run.along === 'x' && run.out < 0 && Math.abs(L - M(sp.box.z0)) <= 1)
        || (run.along === 'z' && run.out > 0 && Math.abs(L - M(sp.box.x1)) <= 1)
      )) {
        // Loess Plateau conscript camp north & east rims: low weathered timber palisade (max y = 9 => 0.63m, never blocks the plateau road & chain-gang vista!)
        // West-north breakable fence span (-11.0 .. -0.8m) keeps only a low earth/timber sill so YardSetpiece builds the smashable wooden palisade right on top!
        if (run.along === 'x') {
          for (let X = s0; X <= s1; X++) for (let Z = b0; Z <= b1; Z++) if (!c.w.has(X, -1, Z)) c.w.set(X, -1, Z, 0x484238);
          box(s0, 0, b0, s1, 2, b1, 0x4c4438);
          const brk0 = M(-11.2), brk1 = M(-0.6);
          for (let x = s0 + 2; x <= s1 - 2; x += 10) {
            if (x >= brk0 && x <= brk1) continue; // dynamic smashable palisade built in YardSetpiece!
            box(x - 1, 3, b0 + 1, x + 1, 8, b1 - 1, 0x7c5e3c);
            box(x - 1, 9, b0 + 1, x + 1, 9, b1 - 1, 0x9c7a50);
          }
          // Horizontal timber rails outside the breakable span
          if (s0 < brk0) { box(s0, 5, b0 + 1, Math.min(s1, brk0 - 1), 6, b1 - 1, 0x8e6e48); }
          if (s1 > brk1) { box(Math.max(s0, brk1 + 1), 5, b0 + 1, s1, 6, b1 - 1, 0x8e6e48); }
        } else {
          for (let Z = s0; Z <= s1; Z++) for (let X = b0; X <= b1; X++) if (!c.w.has(X, -1, Z)) c.w.set(X, -1, Z, 0x484238);
          box(b0, 0, s0, b1, 2, s1, 0x4c4438);
          box(b0 + 1, 5, s0, b1 - 1, 6, s1, 0x8e6e48);
          for (let z = s0 + 2; z <= s1 - 2; z += 10) {
            box(b0 + 1, 3, z - 1, b1 - 1, 8, z + 1, 0x7c5e3c);
            box(b0 + 1, 9, z - 1, b1 - 1, 9, z + 1, 0x9c7a50);
          }
        }
      } else if (sp.fixed?.id === 'nr2_boss_kiln' && run.along === 'x' && run.out < 0 && Math.abs(L - M(sp.box.z0)) <= 1) {
        // Elevated alchemy kiln terrace north rim: low cool dark-bluestone parapet + bronze cap bollards (max y = 9 => 0.63m, leaves sunken Medicine Valley wide open!)
        for (let X = s0; X <= s1; X++) for (let Z = b0; Z <= b1; Z++) if (!c.w.has(X, -1, Z)) c.w.set(X, -1, Z, 0x262f3a);
        box(s0, 0, b0, s1, 4, b1, 0x2b3440);
        box(s0, 5, b0, s1, 6, b1, 0x3a4654);
        box(s0, 7, b0 + 1, s1, 7, b1 - 1, 0x4b5868);
        for (let x = s0 + 3; x <= s1 - 3; x += 26) {
          box(x - 2, 0, b0, x + 2, 8, b1, 0x323d4a);
          box(x - 2, 9, b0, x + 2, 9, b1, 0x6c8276);
        }
      } else if (sp.fixed?.id === 'mint' && run.along === 'x' && run.out < 0 && Math.abs(L - M(sp.box.z0)) <= 1) {
        // Elevated mint dais north rim: cool dark-slate low stone balustrade + forged iron rail (unobstructed vista of burning Luoyang!)
        for (let X = s0; X <= s1; X++) for (let Z = b0; Z <= b1; Z++) if (!c.w.has(X, -1, Z)) c.w.set(X, -1, Z, 0x262b32);
        box(s0, 0, b0, s1, 4, b1, 0x2a3038);
        box(s0, 5, b0, s1, 6, b1, 0x38404a);
        box(s0, 7, b0 + 1, s1, 7, b1 - 1, 0x4a5360);
        // Spaced low stone bollards + forged iron tie bar (max y = 10 => 0.70m, never blocks combat or vista)
        for (let x = s0 + 2; x <= s1 - 2; x += 24) {
          box(x - 2, 0, b0, x + 2, 9, b1, 0x363e48);
          box(x - 2, 10, b0, x + 2, 10, b1, 0x525c6a);
          box(x - 1, 11, b0 + 1, x + 1, 11, b1 - 1, LY.iron);
        }
        box(s0, 9, b0 + 2, s1, 9, b1 - 2, LY.iron);
      } else if (run.front && district) {
        southScreen(box, district, s0, s1, Math.floor((b0 + b1) / 2), h);
        salt++; // Keep the original damage pattern on the rest of this room's walls.
      } else {
        wallPiece(box, plan.style, run.along, s0, s1, b0, b1, h, r, salt++);
        // 选最靠近进场视轴的一间，窗外有可站的地面，距墙折角和门阙至少一米。
        if (district && !low && s1 - s0 >= 68) {
          const across = run.along === 'x';
          const centre = Math.round((s0 + s1) / 2), floor = L - run.out * 9;
          const x = (across ? centre : floor) * CELL, z = (across ? floor : centre) * CELL;
          const score = Math.hypot(x - entX, z - sp.enter[1] + 8) + (across ? 0 : 4);
          if ((!window || score < window.score) && g.at(x, z) === FLOOR) {
            window = { score, run, centre, face: run.out < 0 ? b1 : b0, base: maxPlatCells };
          }
        }
      }
    }
    if (southGateX != null) {
      southGateFrame(box, plan.style, southGateX, b0, b1, entGateW, district);
    }
  }
  if (district && window) wallWindow(box, district, window.run.along, window.run.out, window.centre, window.face, window.base);
  // (the gates sit on the walls' line: a shaped room's walls stand right on the floor's edge, no gap)
  for (const q of plan.gates) {
    if (sp.fixed?.id === 'wl_flagship') {
      // Open low timber ship-gangway mooring bollards (max y = 11 => 0.77m, never blocks the burning Chibi fleet vista!)
      const cA = M(q.along === 'x' ? q.x : q.z), half = Math.round(M(q.w) / 2);
      const b0 = M(q.along === 'x' ? q.z : q.x) - T, b1 = b0 + T - 1;
      for (const s of [-1, 1]) {
        const ax = cA + s * (half + 2);
        if (q.along === 'x') {
          box(ax - 2, 0, b0 + 1, ax + 2, 9, b1 - 1, 0x222226);
          box(ax - 2, 6, b0 + 1, ax + 2, 7, b1 - 1, 0x7e2820);
          box(ax - 2, 10, b0 + 1, ax + 2, 11, b1 - 1, 0x6e7480);
        } else {
          box(b0 + 1, 0, ax - 2, b1 - 1, 9, ax + 2, 0x222226);
          box(b0 + 1, 6, ax - 2, b1 - 1, 7, ax + 2, 0x7e2820);
          box(b0 + 1, 10, ax - 2, b1 - 1, 11, ax + 2, 0x6e7480);
        }
      }
      continue;
    }
    if (sp.fixed?.id === 'baimen' && q.along === 'x' && Math.abs(M(q.z) - M(sp.box.z0)) <= 2) {
      // Open crenellated city-wall threshold + flanking frost-capped stone merlon piers for the baimen north exit!
      const cA = M(q.x), half = Math.round(M(q.w) / 2), b0 = M(q.z) - T, b1 = b0 + T - 1;
      box(cA - half - 2, -1, b0 - 1, cA + half + 2, -1, b1 + 1, 0x626e78);
      for (const s of [-1, 1]) {
        const ax = cA + s * (half + 2);
        box(ax - 2, 0, b0, ax + 2, 10, b1, 0x535c64);
        box(ax - 2, 11, b0, ax + 2, 11, b1, 0x92a6aa);
      }
      continue;
    }
    if (sp.fixed?.id === 'hj_boss_temple' && q.along === 'x' && Math.abs(M(q.z) - M(sp.box.z0)) <= 2) {
      // Open low weathered stone temple threshold + short broken stone plinth stubs (unobstructed north exit once hall collapses!)
      const cA = M(q.x), half = Math.round(M(q.w) / 2), b0 = M(q.z) - T, b1 = b0 + T - 1;
      box(cA - half - 2, -1, b0 - 1, cA + half + 2, -1, b1 + 1, 0x827b70);
      for (const s of [-1, 1]) {
        const ax = cA + s * (half + 2);
        box(ax - 2, 0, b0, ax + 2, 9, b1, 0x6e675d);
        box(ax - 2, 10, b0, ax + 2, 10, b1, 0x948d80);
      }
      continue;
    }
    if (sp.fixed?.id === 'cx_hall' && q.along === 'x' && Math.abs(M(q.z) - M(sp.box.z0)) <= 2) {
      // Open low granite threshold & short flanking timber pier stubs for cx_hall north breach exit!
      const cA = M(q.x), half = Math.round(M(q.w) / 2), b0 = M(q.z) - T, b1 = b0 + T - 1;
      box(cA - half - 2, -1, b0 - 1, cA + half + 2, -1, b1 + 1, 0x4e5462);
      for (const s of [-1, 1]) {
        const ax = cA + s * (half + 2);
        box(ax - 2, 0, b0, ax + 2, 8, b1, 0x3e2a20);
        box(ax - 2, 9, b0, ax + 2, 9, b1, 0x8e1e18);
      }
      continue;
    }
    if (sp.fixed?.id === 'nr1_boss_yard' && (
      (q.along === 'x' && Math.abs(M(q.z) - M(sp.box.z0)) <= 2)
      || (q.along === 'z' && Math.abs(M(q.x) - M(sp.box.x1)) <= 2)
    )) {
      // Open low timber gate posts for nr1_boss_yard north & east exits (never blocks the loess plateau vista!)
      const cA = M(q.along === 'x' ? q.x : q.z), half = Math.round(M(q.w) / 2);
      const b0 = M(q.along === 'x' ? q.z : q.x) - T, b1 = b0 + T - 1;
      for (const s of [-1, 1]) {
        const ax = cA + s * (half + 2);
        if (q.along === 'x') {
          box(ax - 2, 0, b0, ax + 2, 10, b1, 0x705436);
          box(ax - 2, 11, b0, ax + 2, 11, b1, 0x9c7a50);
          box(ax - 1, 12, b0 + 1, ax + 1, 13, b1 - 1, 0x5e6872);
        } else {
          box(b0, 0, ax - 2, b1, 10, ax + 2, 0x705436);
          box(b0, 11, ax - 2, b1, 11, ax + 2, 0x9c7a50);
          box(b0 + 1, 12, ax - 1, b1 - 1, 13, ax + 1, 0x5e6872);
        }
      }
      continue;
    }
    if (sp.fixed?.id === 'nr2_boss_kiln' && q.along === 'x' && Math.abs(M(q.z) - M(sp.box.z0)) <= 2) {
      // Open low bluestone threshold + paired short bronze-capped piers for the nr2_boss_kiln north valley exit
      const cA = M(q.x), half = Math.round(M(q.w) / 2), b0 = M(q.z) - T, b1 = b0 + T - 1;
      box(cA - half - 2, -1, b0 - 1, cA + half + 2, -1, b1 + 1, 0x39434e);
      for (const s of [-1, 1]) {
        const ax = cA + s * (half + 2);
        box(ax - 2, 0, b0, ax + 2, 9, b1, 0x303b47);
        box(ax - 2, 10, b0, ax + 2, 10, b1, 0x6c8276);
        box(ax - 1, 11, b0 + 1, ax + 1, 12, b1 - 1, 0x24dc68);
      }
      continue;
    }
    if (sp.fixed?.id === 'mint' && q.along === 'x' && Math.abs(M(q.z) - M(sp.box.z0)) <= 2) {
      // Open low stone threshold + paired flanking short stone bollards for the mint north cliff exit (never blocks the burning city!)
      const cA = M(q.x), half = Math.round(M(q.w) / 2), b0 = M(q.z) - T, b1 = b0 + T - 1;
      box(cA - half - 2, -1, b0 - 1, cA + half + 2, -1, b1 + 1, 0x48505a);
      for (const s of [-1, 1]) {
        const ax = cA + s * (half + 2);
        box(ax - 2, 0, b0, ax + 2, 11, b1, 0x363e48);
        box(ax - 2, 12, b0, ax + 2, 12, b1, 0x525c6a);
        box(ax - 1, 13, b0 + 1, ax + 1, 14, b1 - 1, LY.iron);
      }
      continue;
    }
    gateFrame(box, plan.style, q, T, 0, plan.banners !== false, undefined, district);
  }
  }
  const flood = sp.fixed?.id === 'fallen_hall' ? sp.pits.find(p => p.kind === 'flood') : undefined;
  const moltenPits = sp.pits.filter(p => p.kind === 'molten');
  const poisonPits = sp.pits.filter(p => p.kind === 'poison');
  const waterPits = sp.fixed?.id === 'baimen' ? sp.pits.filter(p => p.kind === 'water') : undefined;
  const poisonSurfRects: Rect[] = [];
  for (const p of sp.pits) {
    c.earthHole?.(p.x0, p.z0, p.x1, p.z1);
    if (sp.fixed?.id === 'wl_flagship' && p.kind === 'water') {
      // Seamless deep Yangtze river at y = -2.2m is rendered by wl_flagship_vista.ts: only carve floor cells here!
      box(M(p.x0), -1, M(p.z0), M(p.x1) - 1, -1, M(p.z1) - 1, null);
    } else if (sp.fixed?.id === 'fallen_hall' && p.kind === 'ditch') collapsedFloor(c, box, p, flood);
    else if (sp.fixed?.id === 'hj_ridge' && p.kind === 'ditch') ridgeTrench(c, box, p, sp);
    else if (sp.fixed?.id === 'hj_mill' && p.kind === 'water') millHeadracePit(c, box, p, sp);
    else if (usesNaturalRiver(sp) && p.kind === 'water') { /* handled as one continuous river by buildNaturalRiver */ }
    else if (usesNaturalCanal(sp) && !resolveWaterSpec(sp)?.customSurface && (p.kind === 'water' || p.kind === 'flood')) { /* handled as one continuous canal by buildNaturalCanal */ }
    else if (usesMixedWater(sp) && (p.kind === 'water' || p.kind === 'flood')) { /* handled as one unified mixed water body by buildMixedWaterBody */ }
    else if (p.kind === 'grain') buildGrainPit(c, p);
    else pit(c, box, p, p.kind, sp.box, moltenPits, waterPits, poisonPits, poisonSurfRects);
  }
  if (poisonSurfRects.length) {
    const pm = createMergedWaterMesh(poisonSurfRects, -0.46, 0x24b454, { kind: 'poison', emissive: 0x12662e });
    if (pm) { pm.name = 'poisonMireSurface'; c.add(pm); }
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const r of poisonSurfRects) { x0 = Math.min(x0, r.x0); x1 = Math.max(x1, r.x1); z0 = Math.min(z0, r.z0); z1 = Math.max(z1, r.z1); }
    c.ambient({ kind: 'dust', color: 0x52e878, rate: Math.min(5.0, 1.4 + poisonSurfRects.length * 0.45), area: { x0, x1, z0, z1 }, y: [-0.35, 0.9] });
  }
  for (const q of sp.bridges) {
    const k = sp.pits.find(p => p.x0 < q.x1 && p.x1 > q.x0 && p.z0 < q.z1 && p.z1 > q.z0)?.kind;
    bridge(box, q, k === 'molten' || k === 'ditch' || k === 'poison' ? k : 'water', plan.style, g);
  }
  for (const q of sp.stones ?? []) {
    if (sp.fixed?.id === 'hj_ridge') { ridgeEarthPier(box, q); continue; }
    const k = sp.pits.find(p => p.x0 < q.x1 && p.x1 > q.x0 && p.z0 < q.z1 && p.z1 > q.z0)?.kind;
    steppingStone(box, q, k === 'molten' || k === 'ditch' || k === 'poison' ? k : 'water', plan.style);
  }
  // Build high platforms before low platforms so lower decks cleanly abut higher masonry, then broad stairs last
  const plats = (sp.platforms ?? []).slice().sort((a, b) => (b.h ?? PLAT_H) - (a.h ?? PLAT_H));
  for (const q of plats) {
    if (sp.fixed?.id === 'hj_ridge') { ridgePlatform(box, q, sp); continue; }
    if (sp.fixed?.id === 'hj_alley') { alleyPlatform(box, q, sp); continue; }
    platform(box, q, sp, plan.style, g);
  }
  for (const q of sp.ramps ?? []) {
    if (sp.fixed?.id === 'hj_ridge') { ridgeRamp(box, q); continue; }
    if (sp.fixed?.id === 'hj_alley') { alleyRamp(box, q); continue; }
    ramp(box, q, plan.style);
  }
  if (sp.fixed?.id === 'hj_ridge') ridgePostBuild(c, box, sp, plan);
  if (sp.fixed?.id === 'hj_mill') {
    millCanalAndCulvert(c, box, sp);
    millPostBuild(c, box, sp, plan);
  }
  if (sp.fixed?.indoor?.look === 'granary') {
    buildGranaryNorthLadders(c, sp);
  }
  if (usesNaturalRiver(sp)) {
    buildNaturalRiver(c, box, sp, plan, seed);
  } else if (usesNaturalCanal(sp)) {
    buildNaturalCanal(c, box, sp, plan, seed);
  } else if (usesMixedWater(sp)) {
    buildMixedWaterBody(c, box, sp, plan, seed);
  }
}

function collapsedFloor(c: Ctx, box: B, p: Rect, channel?: Rect) {
  const x0 = M(p.x0), z0 = M(p.z0), x1 = M(p.x1) - 1, z1 = M(p.z1) - 1;
  const w = x1 - x0 + 1, d = z1 - z0 + 1, mid = Math.floor(w / 2);
  const slab = frame(c.w, p.x0, p.z0);
  const againstFar = channel && p.z0 === channel.z1, againstNear = channel && p.z1 === channel.z0;
  box(x0, -1, z0, x1, -1, z1, null);
  slab(0, -34, 0, w - 1, -34, d - 1, 0x100b08);
  for (const x of [0, w - 3]) slab(x, -33, 0, x + 2, -2, d - 1, 0x34271f);
  if (!againstFar) {
    slab(0, -33, 0, w - 1, -3, 1, 0x32251e);
    slab(2, -8, 0, mid - 7, 2, 11, 0x847969);
    slab(mid + 7, -13, 0, w - 9, -4, 7, 0x554b41);
    slab(w - 19, -19, 4, w - 7, -10, 15, 0x493c33);
  }
  if (!againstNear) {
    slab(0, -33, d - 2, w - 1, -3, d - 1, 0x292019);
    slab(mid + 6, -11, d - 10, w - 8, 1, d - 1, 0x6e6355);
    slab(0, -17, d - 15, 14, -3, d - 1, 0x594d40);
  }
  // Broken masonry at the bottom, well below the wheel's moving deck.
  slab(3, -33, 3, mid - 4, -29, Math.min(d - 4, 13), 0x281e17);
  if (againstFar) {
    // A snapped roof timber projects into the near collapse from its stone abutment.
    // Its broken end stops at the channel's bank, below the moving deck.
    const x = Math.floor(w * 0.35);
    slab(x, -6, 0, x + 6, -2, d - 1, LY.char);
    slab(x + 1, -1, 1, x + 6, -1, d - 1, 0x684b32);
    slab(x, -5, d - 8, x + 6, 0, d - 6, LY.iron);
  } else if (!againstNear) {
    const z = Math.floor(d * 0.60);
    slab(0, -10, z - 4, w - 1, -4, z + 3, LY.char);
    slab(1, -3, z - 3, w - 2, -3, z + 2, 0x684b32);
    slab(w - 16, -10, z - 4, w - 13, -3, z + 3, LY.iron);
  }
  c.ambient({ kind: 'dust', color: 0xa68b70, rate: 1.1, area: p, y: [-0.8, 0.45] });
}

/** a pit: the ground cells taken out, a bed below; water: a stone kerb round the edge going down to a dark plane 0.2 m below the floor;
 *  a gully (深沟): two earth ledges stepping in and down, black at the bottom 0.8 m down */
function pit(c: Ctx, box: B, p: Rect, kind: PitKind, room: Rect, moltenPits?: Rect[], waterPits?: Rect[], poisonPits?: Rect[], poisonSurfRects?: Rect[]) {
  const X0 = M(p.x0), X1 = M(p.x1) - 1, Z0 = M(p.z0), Z1 = M(p.z1) - 1;
  const rim = (y0: number, y1: number, k: number, col: number) => { for (const [a0, b0, a1, b1] of [[X0 + k, Z0 + k, X1 - k, Z0 + k], [X0 + k, Z1 - k, X1 - k, Z1 - k], [X0 + k, Z0 + k, X0 + k, Z1 - k], [X1 - k, Z0 + k, X1 - k, Z1 - k]]) box(a0, y0, b0, a1, y1, b1, col); };
  box(X0, -1, Z0, X1, -1, Z1, null);
  if (kind === 'flood') {
    // Recess the bed so the water at −0.2 m is visible. The sluice's stone deck comes level with the banks as it drains.
    box(X0, -9, Z0, X1, -9, Z1, PAL.stoneD);
    rim(-8, -2, 0, PAL.stoneW);
  } else if (kind === 'molten') {
    castPit(c, p, room, moltenPits);
  } else if (kind === 'poison') {
    // Toxic emerald-jade bubbling swamp mire (北二 · 毒雾药坞 exclusive terrain pit — omit shared interior kerbs & merge into 1 water mesh!)
    box(X0, -13, Z0, X1, -13, Z1, 0x0b1c12);
    const eps = 0.08;
    const touchN = !!poisonPits && poisonPits.some(o => o !== p && Math.abs(o.z1 - p.z0) < eps && o.x0 < p.x1 - eps && o.x1 > p.x0 + eps);
    const touchS = !!poisonPits && poisonPits.some(o => o !== p && Math.abs(o.z0 - p.z1) < eps && o.x0 < p.x1 - eps && o.x1 > p.x0 + eps);
    const touchW = !!poisonPits && poisonPits.some(o => o !== p && Math.abs(o.x1 - p.x0) < eps && o.z0 < p.z1 - eps && o.z1 > p.z0 + eps);
    const touchE = !!poisonPits && poisonPits.some(o => o !== p && Math.abs(o.x0 - p.x1) < eps && o.z0 < p.z1 - eps && o.z1 > p.z0 + eps);
    if (!touchN) { box(X0, -12, Z0, X1, -2, Z0 + 1, 0x1f3328); box(X0, -1, Z0, X1, -1, Z0 + 1, 0x425648); box(X0 + (touchW ? 0 : 2), -7, Z0 + 2, X1 - (touchE ? 0 : 2), -7, Z0 + 2, 0x4ee67c); }
    if (!touchS) { box(X0, -12, Z1 - 1, X1, -2, Z1, 0x1f3328); box(X0, -1, Z1 - 1, X1, -1, Z1, 0x425648); }
    if (!touchW) { box(X0, -12, Z0, X0 + 1, -2, Z1, 0x1f3328); box(X0, -1, Z0, X0 + 1, -1, Z1, 0x425648); }
    if (!touchE) { box(X1 - 1, -12, Z0, X1, -2, Z1, 0x1f3328); box(X1 - 1, -1, Z0, X1, -1, Z1, 0x425648); }
    const padN = touchN ? 0 : CELL, padS = touchS ? 0 : CELL, padW = touchW ? 0 : CELL, padE = touchE ? 0 : CELL;
    const sr: Rect = { x0: p.x0 + padW, x1: p.x1 - padE, z0: p.z0 + padN, z1: p.z1 - padS };
    if (poisonSurfRects) {
      poisonSurfRects.push(sr);
    } else {
      const m = createWaterMesh(sr.x1 - sr.x0, sr.z1 - sr.z0, 0x24b454, { kind: 'poison', emissive: 0x12662e });
      m.position.set((sr.x0 + sr.x1) / 2, -0.46, (sr.z0 + sr.z1) / 2); c.add(m);
      c.ambient({ kind: 'dust', color: 0x52e878, rate: 2.2, area: p, y: [-0.35, 0.9] });
    }
  } else if (kind === 'water') {
    // a dressed-stone kerb two cells wide at floor level (light outer course, a darker inner one), the stone wall going down inside it to
    // the water 0.56 m below the floor (the camera sees the far side's wall above the water: the drop), a near-black bed under the water
    box(X0, -13, Z0, X1, -13, Z1, PAL.bed);
    if (waterPits && waterPits.length > 1) {
      // Seamless connected flood moat for baimen: omit inner stone walls where two collapsible flood basins touch!
      const eps = 0.08;
      const touchN = waterPits.some(o => o !== p && Math.abs(o.z1 - p.z0) < eps && o.x0 < p.x1 - eps && o.x1 > p.x0 + eps);
      const touchS = waterPits.some(o => o !== p && Math.abs(o.z0 - p.z1) < eps && o.x0 < p.x1 - eps && o.x1 > p.x0 + eps);
      const touchW = waterPits.some(o => o !== p && Math.abs(o.x1 - p.x0) < eps && o.z0 < p.z1 - eps && o.z1 > p.z0 + eps);
      const touchE = waterPits.some(o => o !== p && Math.abs(o.x0 - p.x1) < eps && o.z0 < p.z1 - eps && o.z1 > p.z0 + eps);
      if (!touchN) { box(X0, -12, Z0, X1, -2, Z0 + 1, 0x263848); box(X0, -1, Z0, X1, -1, Z0 + 1, 0x96a6b2); box(X0, -7, Z0 + 2, X1, -7, Z0 + 2, 0x3b6884); }
      if (!touchS) { box(X0, -12, Z1 - 1, X1, -2, Z1, 0x263848); box(X0, -1, Z1 - 1, X1, -1, Z1, 0x96a6b2); }
      if (!touchW) { box(X0, -12, Z0, X0 + 1, -2, Z1, 0x263848); box(X0, -1, Z0, X0 + 1, -1, Z1, 0x96a6b2); }
      if (!touchE) { box(X1 - 1, -12, Z0, X1, -2, Z1, 0x263848); box(X1 - 1, -1, Z0, X1, -1, Z1, 0x96a6b2); }
      // Deep ink-blue winter floodwater with horizontal winter-flood ripple highlights (clearly darker than cool-grey wall bricks!)
      const wm = createWaterMesh(p.x1 - p.x0, p.z1 - p.z0, 0x051220, { kind: 'flood', emissive: 0x01060e, opacity: 0.98 });
      wm.position.set((p.x0 + p.x1) / 2, -0.46, (p.z0 + p.z1) / 2); c.add(wm);
    } else {
      rim(-12, -2, 0, PAL.stoneW); rim(-12, -2, 1, PAL.stoneW);
      rim(-1, -1, 0, PAL.stoneL); rim(-1, -1, 1, PAL.stone);
      for (let y = -4; y >= -7; y -= 3) rim(y, y, 0, PAL.stoneD);   // the courses of the wall
      // Steam-grade stylized animated water with shoreline foam, underwater caustics, bridge shadow & Fresnel reflections
      const m = createWaterMesh(p.x1 - p.x0 - 2 * CELL, p.z1 - p.z0 - 2 * CELL, PAL.water, { kind: 'water', emissive: PAL.waterE, opacity: 0.90 });
      m.position.set((p.x0 + p.x1) / 2, -0.56, (p.z0 + p.z1) / 2); c.add(m);
      // a pale line where the water meets the far wall (it catches the sky), the cells just at the surface
      box(X0 + 2, -8, Z0 + 2, X1 - 2, -8, Z0 + 2, PAL.waterL);
    }
  } else {
    // 深沟 (1.4 m down): the lip, a first ledge four cells wide 0.2 m down, a second four more in 0.6 m down, a black floor; every ring
    // goes down to the floor of the gully, so no gap opens under a ledge. Dark earth that goes near-black going down (the far wall,
    // which the camera sees face-on, read as a wall standing up when it was the floor's own colour): a dark trench, not a ledge
    const BOT = -20;
    rim(-1, -1, 0, PAL.bankL);
    for (let k = 0; k < 4; k++) rim(BOT, -3, k, k === 3 ? PAL.pitE : PAL.pit1);
    for (let k = 4; k < 8; k++) rim(BOT, -9, k, PAL.pit2);
    for (let k = 8; k < 10; k++) rim(BOT, -15, k, PAL.pitD);
    box(X0 + 10, BOT, Z0 + 10, X1 - 10, BOT + 1, Z1 - 10, PAL.pitD);
  }
}

/** a bridge across a pit: planks/slabs and rails run along the crossing axis (determined from adjacent walkable banks),
 *  with piles/piers grounded cleanly into the pit bed so nothing floats. */
function bridge(box: B, q: Rect, kind: 'water' | 'ditch' | 'molten' | 'poison', st: WallStyle, g: FloorGrid) {
  const midX = (q.x0 + q.x1) * 0.5, midZ = (q.z0 + q.z1) * 0.5;
  const nsScore = (g.at(midX, q.z0 - 0.35) === FLOOR ? 1 : 0) + (g.at(midX, q.z1 + 0.35) === FLOOR ? 1 : 0);
  const ewScore = (g.at(q.x0 - 0.35, midZ) === FLOOR ? 1 : 0) + (g.at(q.x1 + 0.35, midZ) === FLOOR ? 1 : 0);
  const alongZ = nsScore !== ewScore ? nsScore > ewScore : (q.z1 - q.z0 >= q.x1 - q.x0);
  const X0 = M(q.x0) - (alongZ ? 0 : 1), X1 = M(q.x1) - 1 + (alongZ ? 0 : 1);
  const Z0 = M(q.z0) - (alongZ ? 1 : 0), Z1 = M(q.z1) - 1 + (alongZ ? 1 : 0);

  if (kind === 'poison') {
    // Elevated dark bamboo & moss-timber catwalk spanning toxic emerald mire (stilts grounded to y = -13)
    box(X0, -2, Z0, X1, -1, Z1, 0x2c3424);
    box(X0, 0, Z0, X1, 0, Z1, 0x5c6648);
    if (alongZ) {
      for (let x = X0 + 3; x < X1 - 1; x += 4) box(x, 0, Z0, x, 0, Z1, 0x3f4832);
      for (const x of [X0, X1]) { box(x, 1, Z0, x, 1, Z1, 0x727e58); for (const z of [Z0, Z1]) box(x, 0, z, x, 7, z, 0x2c3424); }
      for (const z of [Math.round(Z0 + (Z1 - Z0) / 3), Math.round(Z0 + (Z1 - Z0) * 2 / 3)]) for (const x of [X0 + 1, X1 - 1]) box(x, -13, z, x, -3, z, 0x242c1e);
    } else {
      for (let z = Z0 + 3; z < Z1 - 1; z += 4) box(X0, 0, z, X1, 0, z, 0x3f4832);
      for (const z of [Z0, Z1]) { box(X0, 1, z, X1, 1, z, 0x727e58); for (const x of [X0, X1]) box(x, 0, z, x, 7, z, 0x2c3424); }
      for (const x of [Math.round(X0 + (X1 - X0) / 3), Math.round(X0 + (X1 - X0) * 2 / 3)]) for (const z of [Z0 + 1, Z1 - 1]) box(x, -13, z, x, -3, z, 0x242c1e);
    }
  } else if (kind === 'molten') {
    // Heavy cool-slate foundry bridge with dark stone kerbs & piers grounded into the molten pit bed (y = -11)
    box(X0, -11, Z0, X1, -3, Z1, 0x6e3618);
    box(X0, -2, Z0, X1, 0, Z1, 0x2a2f36);
    if (alongZ) {
      for (let z = Z0; z <= Z1; z += 30) box(X0 + 2, 0, z, X1 - 2, 0, Math.min(z + 28, Z1), 0x4b535e);
      for (const x of [X0, X1 - 1]) {
        box(x, 1, Z0, x + 1, 3, Z1, 0x262b32);
        for (let z = Z0 + 5; z < Z1 - 2; z += 44) {
          box(x, 4, z, x + 1, 8, z + 2, LY.iron);
          box(x, 9, z, x + 1, 9, z + 2, LY.copper);
        }
      }
    } else {
      for (let x = X0; x <= X1; x += 30) box(x, 0, Z0 + 2, Math.min(x + 28, X1), 0, Z1 - 2, 0x4b535e);
      for (const z of [Z0, Z1 - 1]) {
        box(X0, 1, z, X1, 3, z + 1, 0x262b32);
        for (let x = X0 + 5; x < X1 - 2; x += 44) {
          box(x, 4, z, x + 2, 8, z + 1, LY.iron);
          box(x, 9, z, x + 2, 9, z + 1, LY.copper);
        }
      }
    }
  } else if (kind === 'water' && st !== 'brick') {
    const wet = st === 'sandbag';
    const wBody = wet ? 0x5c564a : PAL.wood, wDark = wet ? 0x3e3a32 : PAL.woodD, wLight = wet ? 0x8c949c : PAL.woodL, wPost = wet ? 0x2e2a26 : PAL.post;
    box(X0, -2, Z0, X1, -1, Z1, wDark);
    box(X0, 0, Z0, X1, 0, Z1, wBody);
    // (the board seams run along the way: seams across it, seen from the battle camera, read as a stair)
    if (alongZ) {
      for (let x = X0 + 4; x < X1 - 1; x += 5) box(x, 0, Z0, x, 0, Z1, wDark);
      for (const x of [X0, X1]) { box(x, 1, Z0, x, 1, Z1, wLight); for (const z of [Z0, Z1]) box(x, 0, z, x, 8, z, wPost); box(x, 7, Z0, x, 7, Z1, wLight); }
      for (const z of [Math.round(Z0 + (Z1 - Z0) / 3), Math.round(Z0 + (Z1 - Z0) * 2 / 3)]) for (const x of [X0 + 1, X1 - 1]) box(x, -13, z, x, -3, z, wPost);
    } else {
      for (let z = Z0 + 4; z < Z1 - 1; z += 5) box(X0, 0, z, X1, 0, z, wDark);
      for (const z of [Z0, Z1]) { box(X0, 1, z, X1, 1, z, wLight); for (const x of [X0, X1]) box(x, 0, z, x, 8, z, wPost); box(X0, 7, z, X1, 7, z, wLight); }
      for (const x of [Math.round(X0 + (X1 - X0) / 3), Math.round(X0 + (X1 - X0) * 2 / 3)]) for (const z of [Z0 + 1, Z1 - 1]) box(x, -13, z, x, -3, z, wPost);
    }
  } else {
    // a slab bridge: two long slabs side by side, raised kerb + posts along the travel axis, piers grounded to pit floor
    const bot = kind === 'ditch' ? -20 : -13;
    box(X0, -6, Z0, X1, -1, Z1, PAL.stoneD);
    box(X0, 0, Z0, X1, 0, Z1, PAL.stone);
    if (alongZ) {
      const mid = Math.round((X0 + X1) / 2);
      box(mid, 0, Z0, mid, 0, Z1, PAL.stoneD);
      for (const x of [X0, X1]) { box(x, 1, Z0, x, 2, Z1, PAL.stoneL); for (const z of [Z0, Z1]) box(x, 1, z, x, 5, z, PAL.stoneL); }
      for (const z of [Math.round(Z0 + (Z1 - Z0) / 3), Math.round(Z0 + (Z1 - Z0) * 2 / 3)]) box(X0 + 1, bot, z - 1, X1 - 1, -7, z + 1, PAL.stoneW);
    } else {
      const mid = Math.round((Z0 + Z1) / 2);
      box(X0, 0, mid, X1, 0, mid, PAL.stoneD);
      for (const z of [Z0, Z1]) { box(X0, 1, z, X1, 2, z, PAL.stoneL); for (const x of [X0, X1]) box(x, 1, z, x, 5, z, PAL.stoneL); }
      for (const x of [Math.round(X0 + (X1 - X0) / 3), Math.round(X0 + (X1 - X0) * 2 / 3)]) box(x - 1, bot, Z0 + 1, x + 1, -7, Z1 - 1, PAL.stoneW);
    }
  }
}

/** Stepping-stone pier (跳石墩) rising cleanly from water/gully/molten pit up to y = 0: notched ashlar masonry or timber pile cap */
function steppingStone(box: B, q: Rect, kind: 'water' | 'ditch' | 'molten' | 'poison', st: WallStyle) {
  const cx = Math.round(M((q.x0 + q.x1) / 2)), cz = Math.round(M((q.z0 + q.z1) / 2));
  const h = 10; // 20 × 20 cells = 1.40 m × 1.40 m square pier surrounded by visible water/gully moat
  const bot = kind === 'ditch' ? -20 : -13;
  const timber = kind === 'water' && (st === 'rail' || st === 'stockade');
  if (kind === 'poison') {
    box(cx - h + 1, bot, cz - h, cx + h - 1, -2, cz + h, 0x25362a);
    box(cx - h, bot, cz - h + 1, cx + h, -2, cz + h - 1, 0x25362a);
    box(cx - h, -7, cz - h + 1, cx + h, -7, cz + h - 1, 0x58ce6e);
    box(cx - h + 1, -1, cz - h, cx + h - 1, 0, cz + h, 0x45584a);
    box(cx - h + 2, 0, cz - h + 2, cx + h - 2, 0, cz + h - 2, 0x627866);
  } else if (kind === 'molten') {
    box(cx - h + 1, -10, cz - h, cx + h - 1, -3, cz + h, 0x944a2c);
    box(cx - h, -10, cz - h + 1, cx + h, -3, cz + h - 1, 0x944a2c);
    box(cx - h + 1, -2, cz - h, cx + h - 1, 0, cz + h, LY.stoneDD);
    box(cx - h, -2, cz - h + 1, cx + h, 0, cz + h - 1, LY.stoneDD);
    box(cx - h + 2, 0, cz - h + 2, cx + h - 2, 0, cz + h - 2, LY.stone);
  } else if (timber) {
    for (const dx of [-h + 2, h - 3]) for (const dz of [-h + 2, h - 3]) box(cx + dx, bot, cz + dz, cx + dx + 1, -2, cz + dz + 1, PAL.post);
    box(cx - h, -2, cz - h, cx + h - 1, -1, cz + h - 1, PAL.woodD);
    box(cx - h, 0, cz - h, cx + h - 1, 0, cz + h - 1, PAL.wood);
    for (let x = cx - h + 3; x < cx + h - 2; x += 4) box(x, 0, cz - h, x, 0, cz + h - 1, PAL.woodD);
    box(cx - h, 0, cz - h, cx + h - 1, 0, cz - h, PAL.woodL);
    box(cx - h, 0, cz + h - 1, cx + h - 1, 0, cz + h - 1, PAL.woodL);
  } else {
    box(cx - h + 1, bot, cz - h, cx + h - 1, -2, cz + h, PAL.stoneW);
    box(cx - h, bot, cz - h + 1, cx + h, -2, cz + h - 1, PAL.stoneW);
    if (kind === 'water') {
      box(cx - h, -8, cz - h + 1, cx + h, -8, cz + h - 1, PAL.waterL);
    }
    box(cx - h + 1, -1, cz - h, cx + h - 1, 0, cz + h, PAL.stoneD);
    box(cx - h, -1, cz - h + 1, cx + h, 0, cz + h - 1, PAL.stoneD);
    box(cx - h + 2, 0, cz - h + 2, cx + h - 2, 0, cz + h - 2, PAL.stone);
    box(cx - h + 2, 0, cz - h + 2, cx + h - 2, 0, cz - h + 2, PAL.stoneL);
    box(cx - 1, 0, cz - h + 3, cx, 0, cz + h - 3, PAL.stoneD);
  }
}

/**
 * Regional architectural 3D voxel terrace / dais (+ 0.56m = 8 cells, ^ 1.12m = 16 cells).
 * Five distinct regional constructions (strictly axis-aligned 7cm voxels, zero diagonal stairs, zero floating cells):
 * - earth / wattle (黄巾残村·麦田): layered rammed-earth courses + timber tie-beams & corner posts + sleeper-framed earthen deck
 * - palace (洛阳焦土): Han imperial Xumizuo (须弥座下枋/束腰/上枭) + ashlar flagstones + scorched crimson column plinths
 * - sandbag / brick (下邳寒沼): wet grey city-wall brick courses + frost coping + low parapet curb / iron mooring bollards
 * - rail / stockade (锁江乌林): elevated ship-plank deck on heavy vertical timber pilings & cross-girders (recessed shadow bay underneath!)
 * - plaster (许都崔府): dressed blue-grey granite dado + snow-white marble coping + slate courtyard tiles & white-stone newel caps
 */
function platform(box: B, q: PlatformRect, sp: ShapePlan, st: WallStyle, g: FloorGrid) {
  const X0 = M(q.x0), X1 = M(q.x1) - 1, Z0 = M(q.z0), Z1 = M(q.z1) - 1;
  const H = q.h ?? PLAT_H;
  const HP = M(H) - 1; // 7 for 0.56m low terrace, 15 for 1.12m high terrace
  const isHigh = HP >= 12;
  const touchesPit = sp.pits.some(p => p.x0 < q.x1 + 0.15 && p.x1 > q.x0 - 0.15 && p.z0 < q.z1 + 0.15 && p.z1 > q.z0 - 0.15);
  const bot = touchesPit ? -13 : -1;

  // Determine which edges face open lower floor/pit vs solid architecture (#) or equal/higher terraces
  const edgeOpen = (samples: Array<[number, number]>) => samples.some(([wx, wz]) => {
    if (wx <= sp.box.x0 + 0.05 || wx >= sp.box.x1 - 0.05 || wz <= sp.box.z0 + 0.05 || wz >= sp.box.z1 - 0.05) return false;
    const k = g.at(wx, wz);
    if (k === OUT) return false;
    if (k === PIT) return true;
    return g.groundAt(wx, wz) < H - 0.12;
  });
  const xm = (q.x0 + q.x1) * 0.5, zm = (q.z0 + q.z1) * 0.5;
  const openN = edgeOpen([[q.x0 + 0.6, q.z0 - 0.3], [xm, q.z0 - 0.3], [q.x1 - 0.6, q.z0 - 0.3]]);
  const openS = edgeOpen([[q.x0 + 0.6, q.z1 + 0.3], [xm, q.z1 + 0.3], [q.x1 - 0.6, q.z1 + 0.3]]);
  const openW = edgeOpen([[q.x0 - 0.3, q.z0 + 0.6], [q.x0 - 0.3, zm], [q.x0 - 0.3, q.z1 - 0.6]]);
  const openE = edgeOpen([[q.x1 + 0.3, q.z0 + 0.6], [q.x1 + 0.3, zm], [q.x1 + 0.3, q.z1 - 0.6]]);

  const cornerFree = (wx: number, wz: number, sx: -1 | 1, sz: -1 | 1) => {
    const nearRamp = !!sp.ramps?.some(r => wx > r.x0 - 0.45 && wx < r.x1 + 0.45 && wz > r.z0 - 0.45 && wz < r.z1 + 0.45);
    if (nearRamp) return false;
    const ax = wx + sx * 0.32, az = wz - sz * 0.45;
    const bx = wx - sx * 0.45, bz = wz + sz * 0.32;
    const lowerAt = (px: number, pz: number) =>
      px > sp.box.x0 + 0.05 && px < sp.box.x1 - 0.05 && pz > sp.box.z0 + 0.05 && pz < sp.box.z1 - 0.05
      && g.at(px, pz) !== OUT && (g.at(px, pz) === PIT || g.groundAt(px, pz) < H - 0.12);
    return lowerAt(ax, az) && lowerAt(bx, bz);
  };
  const corners: Array<[number, number, number, number, -1 | 1, -1 | 1]> = [
    [X0, Z0, q.x0, q.z0, -1, -1],
    [X1 - 2, Z0, q.x1, q.z0, 1, -1],
    [X0, Z1 - 2, q.x0, q.z1, -1, 1],
    [X1 - 2, Z1 - 2, q.x1, q.z1, 1, 1],
  ];

  // ---------------------------------------------------------------- 4. 锁江乌林: 架空原木排桩高甲板 / 舷楼
  if (st === 'rail' || st === 'stockade') {
    const hullDark = 0x261c14, beamCol = 0x3b2a1c, plankD = 0x503a26, plankM = 0x6c5036, plankL = 0x8a6a4a, iron = 0x363a42;
    // Recessed dark under-deck crib / hull shadow bay so outer timber pilings clearly read as an elevated pier/deck!
    const ix0 = X0 + (openW ? 3 : 0), ix1 = X1 - (openE ? 3 : 0), iz0 = Z0 + (openN ? 3 : 0), iz1 = Z1 - (openS ? 3 : 0);
    if (ix1 > ix0 && iz1 > iz0) box(ix0, bot, iz0, ix1, Math.max(1, HP - 4), iz1, hullDark);
    // Grounded heavy vertical timber pilings (3×3 cells) along every exposed perimeter & interior grid so nothing floats
    const pileXs: number[] = [];
    for (let x = X0; x <= X1 - 2; x += 18) pileXs.push(x);
    if (pileXs[pileXs.length - 1] < X1 - 5) pileXs.push(X1 - 2);
    const pileZs: number[] = [];
    for (let z = Z0; z <= Z1 - 2; z += 18) pileZs.push(z);
    if (pileZs[pileZs.length - 1] < Z1 - 5) pileZs.push(Z1 - 2);
    for (const x of pileXs) for (const z of pileZs) {
      if (x !== pileXs[0] && x !== pileXs[pileXs.length - 1] && z !== pileZs[0] && z !== pileZs[pileZs.length - 1]) continue;
      box(x, bot, z, Math.min(X1, x + 2), HP - 2, Math.min(Z1, z + 2), beamCol);
      if (touchesPit) box(x, -8, z, Math.min(X1, x + 2), -8, Math.min(Z1, z + 2), PAL.waterL);
    }
    // Heavy horizontal stringer girders directly supporting the deck planks
    const girderY0 = Math.max(2, HP - 4);
    box(X0, girderY0, Z0, X1, HP - 3, Z1, beamCol);
    // Longitudinal ship-plank deck (HP-2..HP)
    box(X0, HP - 2, Z0, X1, HP - 1, Z1, plankD);
    box(X0, HP, Z0, X1, HP, Z1, plankM);
    for (let x = X0 + 4; x < X1 - 2; x += 5) box(x, HP, Z0 + 1, x, HP, Z1 - 1, plankD);
    // Pale gunwale trim along free edges & iron tie-plates at girder joints
    if (openN) box(X0, HP, Z0, X1, HP, Z0 + 1, plankL);
    if (openS) box(X0, HP, Z1 - 1, X1, HP, Z1, plankL);
    if (openW) box(X0, HP, Z0, X0 + 1, HP, Z1, plankL);
    if (openE) box(X1 - 1, HP, Z0, X1, HP, Z1, plankL);
    for (const x of pileXs) {
      if (openS) box(x, HP - 3, Z1, Math.min(X1, x + 2), HP - 2, Z1, iron);
      if (openN) box(x, HP - 3, Z0, Math.min(X1, x + 2), HP - 2, Z0, iron);
    }
    // Sturdy timber mooring bitts only on exposed corners
    for (const [cx, cz, wx, wz, sx, sz] of corners) {
      if (!cornerFree(wx, wz, sx, sz)) continue;
      box(cx, HP + 1, cz, cx + 2, HP + (isHigh ? 3 : 2), cz + 2, beamCol);
      box(cx, HP + (isHigh ? 3 : 2), cz, cx + 2, HP + (isHigh ? 3 : 2), cz + 2, plankL);
    }
    return;
  }

  // ---------------------------------------------------------------- 2. 洛阳焦土: 皇城残殿须弥丹墀 (Xumizuo)
  if (st === 'palace') {
    const baseC = LY.stoneDD, waistC = LY.stoneD, panelC = 0x625a52, capC = 0xb8b0a2, deckC = LY.stone, grout = LY.stoneDD, crim = 0x6e2a20, crimD = 0x481a14;
    // Lower stepped plinth (下枋)
    box(X0, bot, Z0, X1, 2, Z1, baseC);
    // Recessed Xumizuo waist (束腰) — inset 1 cell on exposed faces for dramatic imperial shadow line
    const wx0 = X0 + (openW ? 1 : 0), wx1 = X1 - (openE ? 1 : 0), wz0 = Z0 + (openN ? 1 : 0), wz1 = Z1 - (openS ? 1 : 0);
    if (HP > 4) {
      box(wx0, 3, wz0, wx1, HP - 2, wz1, waistC);
      // Rhythmic carved stone bracket pilasters along the recessed waist
      for (let x = X0 + 4; x <= X1 - 5; x += 16) {
        if (openS) box(x, 3, Z1 - 1, x + 3, HP - 3, Z1, panelC);
        if (openN) box(x, 3, Z0, x + 3, HP - 3, Z0 + 1, panelC);
      }
      for (let z = Z0 + 4; z <= Z1 - 5; z += 16) {
        if (openW) box(X0, 3, z, X0 + 1, HP - 3, z + 3, panelC);
        if (openE) box(X1 - 1, 3, z, X1, HP - 3, z + 3, panelC);
      }
    }
    // Overhanging pale limestone cornice (上枭 / 压顶)
    box(X0, Math.max(3, HP - 1), Z0, X1, HP, Z1, capC);
    box(X0 + 2, HP, Z0 + 2, X1 - 2, HP, Z1 - 2, deckC);
    for (let x = X0 + 16; x < X1 - 4; x += 16) box(x, HP, Z0 + 2, x, HP, Z1 - 2, grout);
    for (let z = Z0 + 16; z < Z1 - 4; z += 16) box(X0 + 2, HP, z, X1 - 2, HP, z, grout);
    // Scorched broken crimson column plinths at exposed corners of high daises
    if (isHigh) {
      for (const [cx, cz, wx, wz, sx, sz] of corners) {
        if (!cornerFree(wx, wz, sx, sz)) continue;
        box(cx, HP + 1, cz, cx + 2, HP + 1, cz + 2, capC);
        box(cx, HP + 2, cz, cx + 2, HP + 3, cz + 2, crim);
        box(cx + 1, HP + 3, cz + 1, cx + 1, HP + 3, cz + 1, crimD);
      }
    }
    return;
  }

  // ---------------------------------------------------------------- 5. 许都崔府: 覆雪青石白玉月台
  if (st === 'plaster') {
    const plinth = 0x3f454e, dado = 0x5c6470, joint = 0x434a54, marble = 0xd2d8e2, snow = 0xe8eef6, slate = 0x767f8c, slateL = 0x8a94a2;
    box(X0, bot, Z0, X1, 1, Z1, plinth);
    const wx0 = X0 + (openW ? 1 : 0), wx1 = X1 - (openE ? 1 : 0), wz0 = Z0 + (openN ? 1 : 0), wz1 = Z1 - (openS ? 1 : 0);
    if (HP > 3) {
      box(wx0, 2, wz0, wx1, HP - 2, wz1, dado);
      // Clean horizontal dado mould + dressed granite block lines
      if (isHigh) box(wx0, 7, wz0, wx1, 7, wz1, joint);
      for (let x = X0 + 14; x < X1 - 3; x += 14) {
        if (openS) box(x, 2, Z1 - 1, x, HP - 2, Z1 - 1, joint);
        if (openN) box(x, 2, Z0 + 1, x, HP - 2, Z0 + 1, joint);
      }
    }
    // Crisp snow-white marble coping rim
    box(X0, Math.max(2, HP - 1), Z0, X1, HP, Z1, marble);
    if (openN) box(X0, HP, Z0, X1, HP, Z0 + 1, snow);
    if (openS) box(X0, HP, Z1 - 1, X1, HP, Z1, snow);
    if (openW) box(X0, HP, Z0, X0 + 1, HP, Z1, snow);
    if (openE) box(X1 - 1, HP, Z0, X1, HP, Z1, snow);
    // Neat courtyard slate-stone deck tiles
    box(X0 + 2, HP, Z0 + 2, X1 - 2, HP, Z1 - 2, slate);
    for (let x = X0 + 14; x < X1 - 4; x += 14) box(x, HP, Z0 + 2, x, HP, Z1 - 2, joint);
    for (let z = Z0 + 14; z < Z1 - 4; z += 14) box(X0 + 2, HP, z, X1 - 2, HP, z, joint);
    for (let x = X0 + 4; x < X1 - 6; x += 28) for (let z = Z0 + 4; z < Z1 - 6; z += 28) {
      box(x, HP, z, Math.min(X1 - 3, x + 9), HP, Math.min(Z1 - 3, z + 9), slateL);
    }
    // Refined carved white-marble newel caps on exposed corners
    for (const [cx, cz, wx, wz, sx, sz] of corners) {
      if (!cornerFree(wx, wz, sx, sz)) continue;
      box(cx, HP + 1, cz, cx + 2, HP + 2, cz + 2, marble);
      box(cx, HP + 2, cz, cx + 2, HP + 2, cz + 2, snow);
    }
    return;
  }

  // ---------------------------------------------------------------- 1. 黄巾残村·麦田: 夯土木构晒台 / 村口望台
  if (st === 'earth' || st === 'wattle') {
    const rubble = 0x52483c, earthD = 0x6e593e, earthM = 0x826a4a, earthL = 0x947a58, timberD = 0x453120, timberM = 0x5c422c, deck = 0x968262;
    box(X0, bot, Z0, X1, 2, Z1, rubble);
    // Horizontal layered rammed-earth courses (夯土层) — completely different from stone pilasters!
    for (let y = 3; y <= HP - 2; y++) {
      const band = Math.floor((y - 3) / 3) % 3;
      box(X0, y, Z0, X1, y, Z1, band === 0 ? earthD : band === 1 ? earthM : earthL);
    }
    // Timber horizontal tie-beam (木枋) directly under deck + corner/bay rough timber posts
    box(X0, Math.max(3, HP - 2), Z0, X1, HP - 1, Z1, timberD);
    for (let x = X0; x <= X1 - 1; x += 20) {
      if (openS) box(x, 2, Z1 - 1, Math.min(X1, x + 1), HP - 1, Z1, timberD);
      if (openN) box(x, 2, Z0, Math.min(X1, x + 1), HP - 1, Z0 + 1, timberD);
    }
    for (let z = Z0; z <= Z1 - 1; z += 20) {
      if (openW) box(X0, 2, z, X0 + 1, HP - 1, Math.min(Z1, z + 1), timberD);
      if (openE) box(X1 - 1, 2, z, X1, HP - 1, Math.min(Z1, z + 1), timberD);
    }
    // Sleeper-framed packed earth & stone threshing floor
    box(X0, HP, Z0, X1, HP, Z1, timberM);
    box(X0 + 2, HP, Z0 + 2, X1 - 2, HP, Z1 - 2, deck);
    for (let x = X0 + 14; x < X1 - 4; x += 14) box(x, HP, Z0 + 2, x, HP, Z1 - 2, earthM);
    if (isHigh) {
      for (const [cx, cz, wx, wz, sx, sz] of corners) {
        if (!cornerFree(wx, wz, sx, sz)) continue;
        box(cx, HP + 1, cz, cx + 1, HP + 2, cz + 1, timberD);
      }
    }
    return;
  }

  // ---------------------------------------------------------------- 3. 下邳寒沼 (sandbag / brick): 青砖马面城台 / 冻港石埠
  const wetBase = 0x3b4046, brickD = 0x52575e, brickM = 0x676d75, mortar = 0x43484e, frostCop = 0xa8b0ba, deckS = 0x7b8088, iron = 0x2e3238;
  box(X0, bot, Z0, X1, 3, Z1, wetBase);
  if (touchesPit) box(X0, -8, Z0, X1, -8, Z1, PAL.waterL);
  if (HP > 4) {
    box(X0, 4, Z0, X1, HP - 2, Z1, brickM);
    for (let y = 6; y <= HP - 3; y += 3) box(X0, y, Z0, X1, y, Z1, mortar);
    // Vertical brick pier quoins at wide bays
    for (let x = X0 + 2; x <= X1 - 3; x += 18) {
      if (openS) box(x, 3, Z1 - 1, x + 2, HP - 2, Z1, brickD);
      if (openN) box(x, 3, Z0, x + 2, HP - 2, Z0 + 1, brickD);
    }
  }
  // Frost-edged grey stone coping
  box(X0, Math.max(3, HP - 1), Z0, X1, HP, Z1, frostCop);
  box(X0 + 2, HP, Z0 + 2, X1 - 2, HP, Z1 - 2, deckS);
  for (let x = X0 + 14; x < X1 - 4; x += 14) box(x, HP, Z0 + 2, x, HP, Z1 - 2, brickD);
  for (let z = Z0 + 14; z < Z1 - 4; z += 14) box(X0 + 2, HP, z, X1 - 2, HP, z, brickD);
  // Subtle ankle-high battlement merlon curb along exposed NORTH outer edge of high city-wall terraces (never on south camera side)
  if (isHigh && openN && X1 - X0 >= 22) {
    for (let x = X0 + 4; x <= X1 - 8; x += 14) {
      box(x, HP + 1, Z0, x + 5, HP + 2, Z0 + 1, brickM);
      box(x, HP + 2, Z0, x + 5, HP + 2, Z0 + 1, frostCop);
    }
  }
  for (const [cx, cz, wx, wz, sx, sz] of corners) {
    if (!cornerFree(wx, wz, sx, sz)) continue;
    box(cx, HP + 1, cz, cx + 2, HP + 2, cz + 2, touchesPit ? iron : brickD);
    box(cx, HP + 2, cz, cx + 2, HP + 2, cz + 2, frostCop);
  }
}

/**
 * Architectural stepped stair / grand staircase (/, auto-merged across adjacent '/' cells).
 * Adapts step count (2 broad treads for 0.56m rise, 4 for 1.12m rise) and regional stonework/timber craft,
 * keeping cheek-curbs strictly on the outer left/right ends and carving a central spirit-way (御路丹陛) on grand palace stairs.
 */
function ramp(box: B, q: RampRect, st: WallStyle) {
  const X0 = M(q.x0), X1 = M(q.x1) - 1, Z0 = M(q.z0), Z1 = M(q.z1) - 1;
  const h0 = q.h0 ?? 0, h1 = q.h1 ?? PLAT_H;
  const Y0 = M(h0), Y1 = M(h1) - 1;
  const rise = Math.max(4, Y1 - Y0 + 1);
  const steps = rise <= 9 ? 2 : 4;
  const timber = st === 'rail' || st === 'stockade';
  const earth = st === 'earth' || st === 'wattle';
  const palace = st === 'palace';
  const plaster = st === 'plaster';
  const body = timber ? 0x3b2a1c : earth ? 0x5c422c : palace ? LY.stoneD : plaster ? 0x5c6470 : 0x52575e;
  const tread = timber ? 0x6c5036 : earth ? 0x8a7658 : palace ? LY.stone : plaster ? 0x86909e : 0x767c84;
  const nose = timber ? 0x8a6a4a : earth ? 0xa08c6e : palace ? 0xc2bab0 : plaster ? 0xdce2ec : 0xa6aeb8;
  const cheek = timber ? 0x453120 : earth ? 0x4e3926 : palace ? 0xb4aca0 : plaster ? 0xd0d6e0 : 0x676d75;
  box(X0, -1, Z0, X1, Math.max(-1, Y0 - 1), Z1, body);
  const alongZ = q.dir === 'n' || q.dir === 's';
  const span = alongZ ? (Z1 - Z0 + 1) : (X1 - X0 + 1);
  const width = alongZ ? (X1 - X0 + 1) : (Z1 - Z0 + 1);
  const grandSpirit = (palace || plaster) && width >= 44; // >= 2 merged map cells (~3.9m+) gets grand central imperial/courtyard panel
  const midC = alongZ ? Math.round((X0 + X1) / 2) : Math.round((Z0 + Z1) / 2);
  for (let s = 0; s < steps; s++) {
    const topY = Y0 + Math.round(((s + 1) / steps) * rise) - 1;
    const u0 = Math.floor((s / steps) * span), u1 = Math.floor(((s + 1) / steps) * span) - 1;
    if (alongZ) {
      const a0 = q.dir === 's' ? Z0 + u0 : Z1 - u1;
      const a1 = q.dir === 's' ? Z0 + u1 : Z1 - u0;
      const lip = q.dir === 's' ? a0 : a1;
      box(X0, 0, a0, X1, Math.max(0, topY - 1), a1, body);
      box(X0 + 2, topY, a0, X1 - 2, topY, a1, tread);
      box(X0 + 2, topY, lip, X1 - 2, topY, lip, nose);
      // Outer cheek curbs ONLY on far left & far right edges of the merged grand stair
      box(X0, 0, a0, X0 + 1, Math.min(Y1 + 1, topY + 2), a1, cheek);
      box(X1 - 1, 0, a0, X1, Math.min(Y1 + 1, topY + 2), a1, cheek);
      if (grandSpirit) {
        box(midC - 4, topY, a0, midC + 4, topY, a1, palace ? 0xa89f92 : 0xb8c2d0);
        box(midC - 5, topY, a0, midC - 5, topY, a1, body);
        box(midC + 5, topY, a0, midC + 5, topY, a1, body);
      }
    } else {
      const a0 = q.dir === 'e' ? X0 + u0 : X1 - u1;
      const a1 = q.dir === 'e' ? X0 + u1 : X1 - u0;
      const lip = q.dir === 'e' ? a0 : a1;
      box(a0, 0, Z0, a1, Math.max(0, topY - 1), Z1, body);
      box(a0, topY, Z0 + 2, a1, topY, Z1 - 2, tread);
      box(lip, topY, Z0 + 2, lip, topY, Z1 - 2, nose);
      box(a0, 0, Z0, a1, Math.min(Y1 + 1, topY + 2), Z0 + 1, cheek);
      box(a0, 0, Z1 - 1, a1, Math.min(Y1 + 1, topY + 2), Z1, cheek);
      if (grandSpirit) {
        box(a0, topY, midC - 4, a1, topY, midC + 4, palace ? 0xa89f92 : 0xb8c2d0);
        box(a0, topY, midC - 5, a1, topY, midC - 5, body);
        box(a0, topY, midC + 5, a1, topY, midC + 5, body);
      }
    }
  }
}

/** the walled-off parts, pits, bridges, stepping stones, platforms and ramps as rects a locale's ground dressing keeps clear */
export function shapeClear(sp: ShapePlan): Rect[] {
  return [...sp.pits, ...sp.bridges, ...(sp.stones ?? []), ...(sp.platforms ?? []), ...(sp.ramps ?? [])];
}
/** where on the stage the walled-off blocks are (the locale's infill builds there) */
export const blocks = (sp: ShapePlan) => sp.solid;
void OUT;
