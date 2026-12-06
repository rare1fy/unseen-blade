// 曲巷伏道 · 伏墙纯逻辑（无 three.js / 无 DOM 依赖，可直接在 vitest 中运行）
// 管理：地面最短路程表、伏墙状态机（inert / quiet / heard / warn / broken / burst）、
// 听距与强度、先手破伏（含 0.7s 预警窗宽容）、走过/磨蹭/兜底触发。

export const AMBUSH_HEAR_DIST = 6.0;
export const AMBUSH_PASS_DIST = 2.4;
export const AMBUSH_LINGER_DIST = 3.0;
export const AMBUSH_LINGER_SEC = 5.0;
export const AMBUSH_FALLBACK_SEC = 3.0;
export const AMBUSH_WARN_SEC = 0.7;
export const AMBUSH_HITS_TO_BREAK = 3;
export const AMBUSH_STUN_SEC = 2.5;
export const AMBUSH_BREAK_HP_RATIO = 0.3;
export const AMBUSH_BREAK_MOUTH_DELAY = 3.0;
export const AMBUSH_TELE_REACH = 2.0;

export type AmbushWallState = 'inert' | 'quiet' | 'heard' | 'warn' | 'broken' | 'burst';
export type AmbushTriggerReason = 'none' | 'break' | 'passed' | 'linger' | 'fallback' | 'forced';

export interface AmbushRect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** Minimal floor-grid interface compatible with asm/roomShape.ts FloorGrid and pure test grids. */
export interface PathGridLike {
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  ix(x: number): number;
  iz(z: number): number;
  cx(i: number): number;
  cz(j: number): number;
  walk(i: number, j: number, ignoreBlk?: boolean): boolean;
}

export interface PathDistField {
  readonly nx: number;
  readonly nz: number;
  readonly dist: Float32Array;
  readonly grid: PathGridLike;
  at(x: number, z: number): number;
}

export interface AmbushWallSpec {
  index: number;
  rect: AmbushRect;
  alleyDir: [number, number];
  inside: string[];
  mouth: string[];
  frontFarDist: number;
}

export interface AmbushWallEntry {
  index: number;
  rect: AmbushRect;
  alleyDir: [number, number];
  frontMid: [number, number];
  wallLen: number;
  frontFarDist: number;
  state: AmbushWallState;
  inside: string[];
  mouth: string[];
  level: number;
  discovered: boolean;
  lingerT: number;
  warnT: number;
  hits: number;
  reason: AmbushTriggerReason;
  released: boolean;
}

export interface PendingMouthWave {
  wallIndex: number;
  kinds: string[];
  delay: number;
  fromAhead: boolean;
}

export interface AmbushRuntime {
  active: boolean;
  walls: AmbushWallEntry[];
  fallbackT: number;
  pendingMouths: PendingMouthWave[];
}

export interface AmbushStepInput {
  activeCombat: boolean;
  heroX: number;
  heroZ: number;
  heroPathDist: number;
  aliveFoes: number;
  pendingFoes: number;
  /** Shortest floor path distance from hero to wall i's alley front (used only when fallback fires). */
  wallDistToHero?: (wallIndex: number) => number;
}

export type AmbushStepEvent =
  | { kind: 'warn'; wallIndex: number; reason: AmbushTriggerReason }
  | { kind: 'burst'; wallIndex: number; reason: AmbushTriggerReason; inside: string[]; mouth: string[] }
  | { kind: 'broken'; wallIndex: number; reason: AmbushTriggerReason; inside: string[]; mouth: string[] }
  | { kind: 'mouthReady'; wallIndex: number; kinds: string[]; fromAhead: boolean };

export interface AmbushFoeClass {
  ranged: boolean;
  elite: boolean;
  boss: boolean;
}

export interface AmbushWallGroup {
  inside: string[];
  mouth: string[];
}

export interface AmbushGroupPlan {
  /** True when waves[1..] were regrouped into ambush walls; false if boss / no melee / <= 1 wave. */
  active: boolean;
  /** Resulting waves array: [wave0, wall0Group, wall1Group, ...] when active, or cloned original waves when inactive. */
  waves: string[][];
  /** Per-wall inside/mouth assignments of length `wallCount` (unoccupied walls have empty inside & mouth). */
  walls: AmbushWallGroup[];
}

/**
 * Regroup all waves after wave 0 into `wallCount` ambush walls without adding or removing any foe.
 * 1) Wave 0 untouched. Remaining waves flattened to `rest`. If any boss -> inactive, return original waves.
 * 2) Split `rest` into melee (elites placed last) and ranged (`classify.ranged`). No melee -> inactive.
 * 3) Occupied wall count = min(wallCount, ceil(meleeCount / 2)), allocated in order 0..activeWalls-1.
 * 4) Inside walls: 2 per wall in order (last may have 1), then +1 from last wall backward up to 3 max;
 *    elites always land in the last occupied wall; any further melee overflow joins last occupied wall's mouth.
 * 5) Ranged foes never enter walls: distributed round-robin from last occupied wall backward into each wall's mouth.
 * 6) Group i = walls[i].inside + walls[i].mouth becomes new wave i + 1.
 */
export function planAmbushGroups(
  waves: readonly (readonly string[])[],
  wallCount: number,
  classify: (rawKind: string) => AmbushFoeClass,
): AmbushGroupPlan {
  const emptyWalls = (): AmbushWallGroup[] =>
    Array.from({ length: Math.max(0, wallCount) }, () => ({ inside: [], mouth: [] }));
  const unchanged = (): AmbushGroupPlan => ({
    active: false,
    waves: waves.map(w => w.slice()),
    walls: emptyWalls(),
  });

  if (waves.length <= 1 || wallCount <= 0) return unchanged();

  const rest: string[] = [];
  for (let i = 1; i < waves.length; i++) {
    for (const k of waves[i]) rest.push(k);
  }
  if (!rest.length) return unchanged();

  const nonEliteMelee: string[] = [];
  const eliteMelee: string[] = [];
  const ranged: string[] = [];

  for (const k of rest) {
    const c = classify(k);
    if (c.boss) return unchanged();
    if (c.ranged) ranged.push(k);
    else if (c.elite) eliteMelee.push(k);
    else nonEliteMelee.push(k);
  }

  const meleeCount = nonEliteMelee.length + eliteMelee.length;
  if (meleeCount === 0) return unchanged();

  const activeWalls = Math.min(wallCount, Math.ceil(meleeCount / 2));
  const counts = new Array<number>(activeWalls).fill(0);
  const totalInside = Math.min(meleeCount, activeWalls * 3);
  let rem = totalInside;

  // Pass 1: up to 2 melee per occupied wall in order
  for (let i = 0; i < activeWalls && rem > 0; i++) {
    const take = Math.min(2, rem);
    counts[i] = take;
    rem -= take;
  }
  // Pass 2: leftover melee +1 per wall from the last occupied wall backward, max 3 per wall
  for (let i = activeWalls - 1; i >= 0 && rem > 0; i--) {
    const add = Math.min(3 - counts[i], rem);
    counts[i] += add;
    rem -= add;
  }

  // Keep elites at the tail of the inside pool so they always land in the last occupied wall
  const eliteIn = eliteMelee.slice(0, totalInside);
  const eliteOverflow = eliteMelee.slice(totalInside);
  const nonEliteNeed = totalInside - eliteIn.length;
  const nonEliteIn = nonEliteMelee.slice(0, nonEliteNeed);
  const nonEliteOverflow = nonEliteMelee.slice(nonEliteNeed);
  const insidePool = [...nonEliteIn, ...eliteIn];
  const meleeOverflow = [...nonEliteOverflow, ...eliteOverflow];

  const walls = emptyWalls();
  let cursor = 0;
  for (let i = 0; i < activeWalls; i++) {
    walls[i].inside = insidePool.slice(cursor, cursor + counts[i]);
    cursor += counts[i];
  }
  if (meleeOverflow.length > 0) {
    walls[activeWalls - 1].mouth.push(...meleeOverflow);
  }

  // Ranged foes enter from alley mouths, distributed from the last occupied wall backward
  for (let r = 0; r < ranged.length; r++) {
    const wi = activeWalls - 1 - (r % activeWalls);
    walls[wi].mouth.push(ranged[r]);
  }

  const newWaves: string[][] = [waves[0].slice()];
  for (let i = 0; i < activeWalls; i++) {
    newWaves.push([...walls[i].inside, ...walls[i].mouth]);
  }

  return { active: true, waves: newWaves, walls };
}

/** Distance from point (px, pz) to nearest point on rectangle r. */
export function distToRect(r: AmbushRect, px: number, pz: number): number {
  const nx = Math.max(r.x0, Math.min(r.x1, px));
  const nz = Math.max(r.z0, Math.min(r.z1, pz));
  return Math.hypot(px - nx, pz - nz);
}

/** Compute 8-neighbour shortest floor path distance (metres, no corner-cutting) from (sx, sz) across the grid. */
export function computePathDistField(
  grid: PathGridLike,
  sx: number,
  sz: number,
  cellSize = 0.49,
): PathDistField {
  const N = grid.nx * grid.nz;
  const dist = new Float32Array(N).fill(-1);

  const findStart = (i0: number, j0: number): [number, number] | null => {
    if (grid.walk(i0, j0, true)) return [i0, j0];
    for (let r = 1; r <= 10; r++) {
      let best: [number, number] | null = null;
      let bd = 1e9;
      for (let j = j0 - r; j <= j0 + r; j++) {
        for (let i = i0 - r; i <= i0 + r; i++) {
          if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
          if (!grid.walk(i, j, true)) continue;
          const d = (i - i0) ** 2 + (j - j0) ** 2;
          if (d < bd) { bd = d; best = [i, j]; }
        }
      }
      if (best) return best;
    }
    return null;
  };

  const st = findStart(grid.ix(sx), grid.iz(sz));
  if (st) {
    // Min-heap Dijkstra (grid is small, ~64×84 <= 6000 cells, completes in < 0.5 ms)
    const heapIdx: number[] = [];
    const heapVal: number[] = [];
    const push = (idx: number, v: number) => {
      let p = heapIdx.length;
      heapIdx.push(idx);
      heapVal.push(v);
      while (p > 0) {
        const par = (p - 1) >> 1;
        if (heapVal[par] <= v) break;
        heapIdx[p] = heapIdx[par];
        heapVal[p] = heapVal[par];
        p = par;
      }
      heapIdx[p] = idx;
      heapVal[p] = v;
    };
    const pop = (): number => {
      const top = heapIdx[0];
      const lastI = heapIdx.pop()!;
      const lastV = heapVal.pop()!;
      if (heapIdx.length > 0) {
        let p = 0;
        const len = heapIdx.length;
        while (true) {
          const l = p * 2 + 1;
          const r = l + 1;
          let s = p;
          if (l < len && heapVal[l] < lastV) s = l;
          if (r < len && heapVal[r] < (s === p ? lastV : heapVal[l])) s = r;
          if (s === p) break;
          heapIdx[p] = heapIdx[s];
          heapVal[p] = heapVal[s];
          p = s;
        }
        heapIdx[p] = lastI;
        heapVal[p] = lastV;
      }
      return top;
    };

    const startK = st[1] * grid.nx + st[0];
    dist[startK] = 0;
    push(startK, 0);

    const diagStep = cellSize * Math.SQRT2;
    while (heapIdx.length > 0) {
      const k = pop();
      const dk = dist[k];
      const a = k % grid.nx;
      const b = (k - a) / grid.nx;
      for (let dv = -1; dv <= 1; dv++) {
        for (let du = -1; du <= 1; du++) {
          if (!du && !dv) continue;
          const ia = a + du;
          const jb = b + dv;
          if (ia < 0 || jb < 0 || ia >= grid.nx || jb >= grid.nz) continue;
          if (!grid.walk(ia, jb, true)) continue;
          if (du && dv && (!grid.walk(a + du, b, true) || !grid.walk(a, b + dv, true))) continue;
          const nd = dk + (du && dv ? diagStep : cellSize);
          const nk = jb * grid.nx + ia;
          if (dist[nk] < 0 || nd < dist[nk] - 1e-4) {
            dist[nk] = nd;
            push(nk, nd);
          }
        }
      }
    }
  }

  return {
    nx: grid.nx,
    nz: grid.nz,
    dist,
    grid,
    at(x: number, z: number): number {
      const i0 = grid.ix(x), j0 = grid.iz(z);
      if (i0 >= 0 && j0 >= 0 && i0 < grid.nx && j0 < grid.nz) {
        const d0 = dist[j0 * grid.nx + i0];
        if (d0 >= 0) return d0;
      }
      // Check immediate 1-cell neighbourhood in case actor is clipped right at a wall/platform edge
      let best = -1;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const i = i0 + di, j = j0 + dj;
          if (i < 0 || j < 0 || i >= grid.nx || j >= grid.nz) continue;
          const d = dist[j * grid.nx + i];
          if (d >= 0 && (best < 0 || d < best)) best = d;
        }
      }
      return best;
    },
  };
}

/** Find the farthest path distance from spawn among all walkable floor cells directly in front of an ambush wall. */
export function wallFrontFarDist(
  field: PathDistField,
  rect: AmbushRect,
  alleyDir: readonly [number, number],
  cellSize = 0.49,
): number {
  const [ax, az] = alleyDir;
  let maxDist = -1;
  // Sample strip immediately outside the alley face (0.25 m .. 0.75 m out, across the full wall length)
  const alongX = Math.abs(az) > Math.abs(ax);
  const start = alongX ? rect.x0 + 0.12 : rect.z0 + 0.12;
  const end = alongX ? rect.x1 - 0.12 : rect.z1 - 0.12;
  const steps = Math.max(2, Math.ceil((end - start) / (cellSize * 0.5)));
  const faceX = ax > 0 ? rect.x1 : ax < 0 ? rect.x0 : (rect.x0 + rect.x1) * 0.5;
  const faceZ = az > 0 ? rect.z1 : az < 0 ? rect.z0 : (rect.z0 + rect.z1) * 0.5;

  for (let s = 0; s <= steps; s++) {
    const u = start + ((end - start) * s) / steps;
    for (const off of [0.28, 0.72]) {
      const px = alongX ? u : faceX + ax * off;
      const pz = alongX ? faceZ + az * off : u;
      const d = field.at(px, pz);
      if (d > maxDist) maxDist = d;
    }
  }
  return maxDist;
}

/** Create the ambush runtime state from wall specs. If `active` is false, all walls are inert. */
export function createAmbushRuntime(specs: readonly AmbushWallSpec[], active = true): AmbushRuntime {
  const walls: AmbushWallEntry[] = specs.map(s => {
    const [ax, az] = s.alleyDir;
    const alongX = Math.abs(az) > Math.abs(ax);
    const wallLen = alongX ? s.rect.x1 - s.rect.x0 : s.rect.z1 - s.rect.z0;
    const cx = (s.rect.x0 + s.rect.x1) * 0.5;
    const cz = (s.rect.z0 + s.rect.z1) * 0.5;
    const frontMid: [number, number] = [
      alongX ? cx : ax > 0 ? s.rect.x1 : s.rect.x0,
      alongX ? (az > 0 ? s.rect.z1 : s.rect.z0) : cz,
    ];
    const occupied = active && s.inside.length > 0;
    return {
      index: s.index,
      rect: { ...s.rect },
      alleyDir: [ax, az],
      frontMid,
      wallLen,
      frontFarDist: s.frontFarDist,
      state: occupied ? 'quiet' : 'inert',
      inside: occupied ? s.inside.slice() : [],
      mouth: occupied ? s.mouth.slice() : [],
      level: 0,
      discovered: false,
      lingerT: 0,
      warnT: 0,
      hits: 0,
      reason: 'none',
      released: !occupied,
    };
  });
  const anyOccupied = walls.some(w => w.state !== 'inert');
  return {
    active: active && anyOccupied,
    walls,
    fallbackT: 0,
    pendingMouths: [],
  };
}

/** True when any occupied wall is still unopened OR any delayed alley-mouth spawn is still pending. */
export function hasUnfinishedAmbush(rt: AmbushRuntime | null | undefined): boolean {
  if (!rt || !rt.active) return false;
  if (rt.pendingMouths.length > 0) return true;
  return rt.walls.some(w => w.state === 'quiet' || w.state === 'heard' || w.state === 'warn');
}

/** Register a blade strike on wall `wallIndex`. Returns a 'broken' event on the 3rd strike (even during 'warn'). */
export function strikeAmbushWall(rt: AmbushRuntime, wallIndex: number): AmbushStepEvent | null {
  if (!rt.active) return null;
  const w = rt.walls.find(x => x.index === wallIndex);
  if (!w || w.state === 'inert' || w.state === 'broken' || w.state === 'burst') return null;
  w.hits++;
  if (w.hits < AMBUSH_HITS_TO_BREAK) return null;
  w.state = 'broken';
  w.reason = 'break';
  w.warnT = 0;
  w.level = 0;
  if (w.released) return null;
  w.released = true;
  if (w.mouth.length > 0) {
    rt.pendingMouths.push({
      wallIndex: w.index,
      kinds: w.mouth.slice(),
      delay: AMBUSH_BREAK_MOUTH_DELAY,
      fromAhead: false,
    });
  }
  return { kind: 'broken', wallIndex: w.index, reason: 'break', inside: w.inside.slice(), mouth: w.mouth.slice() };
}

/** Debug helper: force wall `wallIndex` into 'broken' or 'burst' immediately (respects once-only release). */
export function forceAmbushWall(
  rt: AmbushRuntime,
  wallIndex: number,
  mode: 'break' | 'burst',
): AmbushStepEvent | null {
  const w = rt.walls.find(x => x.index === wallIndex);
  if (!w || w.state === 'inert' || w.state === 'broken' || w.state === 'burst') return null;
  const nextState: AmbushWallState = mode === 'break' ? 'broken' : 'burst';
  w.state = nextState;
  w.reason = 'forced';
  w.warnT = 0;
  w.level = 0;
  if (w.released) return null;
  w.released = true;
  if (nextState === 'broken' && w.mouth.length > 0) {
    rt.pendingMouths.push({
      wallIndex: w.index,
      kinds: w.mouth.slice(),
      delay: AMBUSH_BREAK_MOUTH_DELAY,
      fromAhead: false,
    });
  }
  return { kind: nextState, wallIndex: w.index, reason: 'forced', inside: w.inside.slice(), mouth: w.mouth.slice() };
}

/** Advance the ambush state machine by dt seconds. Pure function mutating `rt` and returning emitted events. */
export function stepAmbushRuntime(
  rt: AmbushRuntime,
  input: AmbushStepInput,
  dt: number,
): AmbushStepEvent[] {
  if (!rt.active || !input.activeCombat) return [];
  const step = Math.max(0, dt);
  const events: AmbushStepEvent[] = [];

  // 1) Delayed alley-mouth spawns (3.0 s delay earned by breaking a wall preemptively)
  for (let i = rt.pendingMouths.length - 1; i >= 0; i--) {
    const pm = rt.pendingMouths[i];
    pm.delay -= step;
    if (pm.delay <= 0) {
      rt.pendingMouths.splice(i, 1);
      events.push({ kind: 'mouthReady', wallIndex: pm.wallIndex, kinds: pm.kinds, fromAhead: pm.fromAhead });
    }
  }

  // 2) Per-wall state progression
  let anyWarn = false;
  let anyWaiting = false;
  for (const w of rt.walls) {
    if (w.state === 'inert' || w.state === 'broken' || w.state === 'burst') continue;

    if (w.state === 'warn') {
      anyWarn = true;
      w.level = 0;
      w.warnT += step;
      if (w.warnT >= AMBUSH_WARN_SEC) {
        w.state = 'burst';
        if (!w.released) {
          w.released = true;
          events.push({
            kind: 'burst',
            wallIndex: w.index,
            reason: w.reason,
            inside: w.inside.slice(),
            mouth: w.mouth.slice(),
          });
        }
      }
      continue;
    }

    anyWaiting = true;
    const d = distToRect(w.rect, input.heroX, input.heroZ);

    // Heard range & intensity
    if (d <= AMBUSH_HEAR_DIST) {
      w.state = 'heard';
      w.discovered = true;
      w.level = Math.max(0, Math.min(1, 1 - d / AMBUSH_HEAR_DIST));
    } else {
      w.state = 'quiet';
      w.level = 0;
    }

    // Linger rule: cumulative time within 3.0 m (does not reset on leave or hit)
    if (d <= AMBUSH_LINGER_DIST) {
      w.lingerT += step;
      if (w.lingerT >= AMBUSH_LINGER_SEC) {
        w.state = 'warn';
        w.warnT = 0;
        w.level = 0;
        w.reason = 'linger';
        anyWarn = true;
        events.push({ kind: 'warn', wallIndex: w.index, reason: 'linger' });
        continue;
      }
    }

    // Passed rule: shortest path distance from spawn exceeds wall's farthest front cell by >= 2.4 m
    if (input.heroPathDist >= 0 && w.frontFarDist >= 0 && input.heroPathDist - w.frontFarDist >= AMBUSH_PASS_DIST) {
      w.state = 'warn';
      w.warnT = 0;
      w.level = 0;
      w.reason = 'passed';
      anyWarn = true;
      events.push({ kind: 'warn', wallIndex: w.index, reason: 'passed' });
      continue;
    }
  }

  // 3) Fallback rule: arena empty (0 alive, 0 pending, 0 delayed mouths) for 3.0 s while occupied walls remain
  if (!anyWarn && anyWaiting && input.aliveFoes === 0 && input.pendingFoes === 0 && rt.pendingMouths.length === 0) {
    rt.fallbackT += step;
    if (rt.fallbackT >= AMBUSH_FALLBACK_SEC) {
      rt.fallbackT = 0;
      let bestWall: AmbushWallEntry | null = null;
      let bestD = Infinity;
      for (const w of rt.walls) {
        if (w.state !== 'quiet' && w.state !== 'heard') continue;
        const d = input.wallDistToHero
          ? input.wallDistToHero(w.index)
          : Math.abs(input.heroPathDist - w.frontFarDist);
        const eff = d >= 0 ? d : Infinity;
        if (eff < bestD) {
          bestD = eff;
          bestWall = w;
        }
      }
      if (!bestWall) {
        bestWall = rt.walls.find(w => w.state === 'quiet' || w.state === 'heard') ?? null;
      }
      if (bestWall) {
        bestWall.state = 'warn';
        bestWall.warnT = 0;
        bestWall.level = 0;
        bestWall.reason = 'fallback';
        events.push({ kind: 'warn', wallIndex: bestWall.index, reason: 'fallback' });
      }
    }
  } else {
    rt.fallbackT = 0;
  }

  return events;
}
