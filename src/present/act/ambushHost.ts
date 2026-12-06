// 曲巷伏道 · 伏墙运行时宿主（封装声纹渲染、塌 / 炸结算、豁口出兵、前方巷口进场与 __dh.ambush 调试接口）
// 保持 show.ts 仅留薄钩子，不把逻辑塞进 show.ts。
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { MAP_CELL } from '../asm/roomMaps';
import { fxSmoke } from '../fx/fx';
import { Solids } from './solids';
import { RoomPieces } from './puzzles';
import { Hero } from './hero';
import { spawnFoe, foeNormalDmg, type Foe } from './enemy';
import { kindOr } from './run';
import { inside } from './tele';
import type { EncounterRuntime } from './encounters';
import {
  AMBUSH_WARN_SEC,
  AMBUSH_STUN_SEC,
  AMBUSH_BREAK_HP_RATIO,
  AMBUSH_TELE_REACH,
  AMBUSH_BREAK_MOUTH_DELAY,
  computePathDistField,
  wallFrontFarDist,
  createAmbushRuntime,
  stepAmbushRuntime,
  forceAmbushWall,
  hasUnfinishedAmbush,
  distToRect,
  type PathDistField,
  type AmbushRuntime,
  type AmbushWallEntry,
  type AmbushWallSpec,
  type AmbushStepEvent,
} from './ambushLogic';
import { HeardSourceRenderer, type HeardSource } from './heardSources';

interface StaggerSlide {
  f: Foe;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
}

export interface AmbushWallTelemetry {
  burstHitHero: boolean;
  mouthSides: string[];
  mouthDelayS: number | null;
  brokenFoes: Array<{ uid: number; kind: string; hpRatio: number; staggerDur: number }>;
}

export interface AmbushSession {
  readonly sp: ShapePlan;
  readonly grid: FloorGrid;
  readonly pieces: RoomPieces;
  readonly rt: AmbushRuntime;
  readonly spawnField: PathDistField;
  readonly heard: HeardSourceRenderer;
  readonly slides: StaggerSlide[];
  readonly cellsByWall: Array<Array<[number, number]>>;
  readonly telemetry: Map<number, AmbushWallTelemetry>;
  readonly breakAt: Map<number, number>;
  now: number;
  heardMuted: boolean;
}

export interface AmbushHostContext {
  readonly phase: string;
  readonly bossDefeated: boolean;
  readonly inCutscene: boolean;
  readonly inEstablish: boolean;
  readonly hero: Hero;
  readonly foes: Foe[];
  readonly solids: Solids;
  readonly wavePending: number;
  readonly enteringCount: number;
  hitFoe: (f: Foe, dmg: number, from: THREE.Vector3, o: { knock: number; heavy: boolean; kind: string; stagger?: number }) => number;
  hurtHero: (dmg: number, from: THREE.Vector3) => void;
  recordEntry: (f: Foe, entryKind: string) => void;
  spawnMouthFoes: (wallIndex: number, kinds: string[], preferSide: 'back' | 'left' | 'right' | null) => string[];
  clearWayMemo: () => void;
}

function mapCellsInRect(sp: ShapePlan, rect: { x0: number; x1: number; z0: number; z1: number }): Array<[number, number]> {
  const c0 = Math.max(0, Math.round((rect.x0 - sp.box.x0) / MAP_CELL));
  const c1 = Math.max(c0, Math.round((rect.x1 - sp.box.x0) / MAP_CELL) - 1);
  const r0 = Math.max(0, Math.round((rect.z0 - sp.box.z0) / MAP_CELL));
  const r1 = Math.max(r0, Math.round((rect.z1 - sp.box.z0) / MAP_CELL) - 1);
  const out: Array<[number, number]> = [];
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) out.push([c, r]);
  }
  return out;
}

/**
 * Mount ambush session for rooms that author `encounter.ambush.walls`.
 * Returns null for all rooms without ambush walls (zero overhead elsewhere).
 */
export function mountAmbushHost(
  parent: THREE.Object3D,
  sp: ShapePlan,
  grid: FloorGrid,
  pieces: RoomPieces,
  encState: EncounterRuntime | null,
): AmbushSession | null {
  const ambushPieces = pieces.ambushPieces();
  if (!ambushPieces.length) return null;

  const spawnField = computePathDistField(grid, sp.enter[0], sp.enter[1]);
  const plan = encState?.ambushPlan;
  const active = !!(encState && plan?.active);

  const specs: AmbushWallSpec[] = ambushPieces.map((p, idx) => {
    const aIdx = p.ambushIdx ?? idx;
    const alleyDir: [number, number] = p.alleyDir ? [p.alleyDir[0], p.alleyDir[1]] : [0, 1];
    const grp = active && plan ? plan.walls[aIdx] : undefined;
    const frontFarDist = wallFrontFarDist(spawnField, p.rect, alleyDir);
    return {
      index: aIdx,
      rect: { ...p.rect },
      alleyDir,
      inside: grp ? grp.inside.slice() : [],
      mouth: grp ? grp.mouth.slice() : [],
      frontFarDist,
    };
  });

  const rt = createAmbushRuntime(specs, active);
  for (const w of rt.walls) {
    pieces.setAmbushInert(w.index, w.state === 'inert');
  }

  const cellsByWall = rt.walls.map(w => mapCellsInRect(sp, w.rect));
  const heard = new HeardSourceRenderer(parent, true);

  return {
    sp,
    grid,
    pieces,
    rt,
    spawnField,
    heard,
    slides: [],
    cellsByWall,
    telemetry: new Map(),
    breakAt: new Map(),
    now: 0,
    heardMuted: false,
  };
}

export function disposeAmbushHost(session: AmbushSession | null) {
  if (!session) return;
  session.heard.dispose();
  session.slides.length = 0;
}

export function isAmbushActive(session: AmbushSession | null): boolean {
  return !!session?.rt.active;
}

export function ambushHasPending(session: AmbushSession | null): boolean {
  return hasUnfinishedAmbush(session?.rt);
}

/** Pick an exit whose landing point is ahead of the hero along the shortest path from spawn. */
function pickAheadExitSide(
  session: AmbushSession,
  heroPathDist: number,
): 'back' | 'left' | 'right' | null {
  const exits = session.sp.fixed?.exits ?? [];
  if (!exits.length || heroPathDist < 0) return null;
  let bestSide: 'back' | 'left' | 'right' | null = null;
  let bestDelta = Infinity;
  for (const ex of exits) {
    const nx = ex.side === 'left' ? 1 : ex.side === 'right' ? -1 : 0;
    const nz = ex.side === 'back' ? 1 : 0;
    const nf = session.grid.nearestFloor(ex.x + nx * 2.0, ex.z + nz * 2.0);
    const d = session.spawnField.at(nf[0], nf[1]);
    if (d > heroPathDist + 0.8) {
      const delta = d - heroPathDist;
      if (delta < bestDelta) {
        bestDelta = delta;
        bestSide = ex.side;
      }
    }
  }
  return bestSide;
}

/** Compute spawn slots strictly inside the broken/burst wall's alcove rectangle. */
function alcoveSpawnPoints(w: AmbushWallEntry, count: number): Array<[number, number]> {
  const [ax, az] = w.alleyDir;
  const alongX = Math.abs(az) > Math.abs(ax);
  const cx = (w.rect.x0 + w.rect.x1) * 0.5;
  const cz = (w.rect.z0 + w.rect.z1) * 0.5;
  const tx = alongX ? 1 : 0;
  const tz = alongX ? 0 : 1;
  const span = Math.max(0, w.wallLen - 1.3);
  const step = count > 1 ? Math.min(1.5, span / (count - 1)) : 0;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < count; i++) {
    const off = (i - (count - 1) * 0.5) * step;
    // Slightly toward the alcove mouth while strictly inside w.rect
    const x = Math.max(w.rect.x0 + 0.35, Math.min(w.rect.x1 - 0.35, cx + tx * off + ax * 0.18));
    const z = Math.max(w.rect.z0 + 0.35, Math.min(w.rect.z1 - 0.35, cz + tz * off + az * 0.18));
    out.push([x, z]);
  }
  return out;
}

function getTelemetry(session: AmbushSession, wallIndex: number): AmbushWallTelemetry {
  let tel = session.telemetry.get(wallIndex);
  if (!tel) {
    tel = { burstHitHero: false, mouthSides: [], mouthDelayS: null, brokenFoes: [] };
    session.telemetry.set(wallIndex, tel);
  }
  return tel;
}

function resolveAmbushBroken(session: AmbushSession, w: AmbushWallEntry, ctx: AmbushHostContext) {
  const sid = `ambush_${w.index}`;
  session.heard.cancelWarn(sid);
  session.pieces.openAmbushWall(w.index, 'broken');
  ctx.clearWayMemo();
  session.breakAt.set(w.index, session.now);

  const pts = alcoveSpawnPoints(w, w.inside.length);
  const [ax, az] = w.alleyDir;
  const tel = getTelemetry(session, w.index);
  tel.brokenFoes = [];

  for (let i = 0; i < w.inside.length; i++) {
    const ko = kindOr(w.inside[i]);
    const [sx, sz] = pts[i];
    const gy = session.grid.groundAt(sx, sz);
    const spawnPos = V3(sx, gy, sz);
    const facePos = V3(sx + ax * 3.0, gy, sz + az * 3.0);
    const f = spawnFoe(ko.kind, spawnPos, facePos, ko.elite);
    f.inv = 0;
    f.st = 'move';
    f.cd = AMBUSH_STUN_SEC;
    ctx.foes.push(f);
    ctx.recordEntry(f, 'ambushBroken');

    // Dense alcove dust hides exact spawn moment
    fxSmoke(spawnPos.clone().setY(0.55), 0xb49f80, 7, { r: 0.75, spd: 1.1, up: 0.65, s: 0.45, life: 0.8 });

    // Preemptive collapse penalty via hitFoe: exact 30% maxHp (min 1 HP left), damage popup, 2.5s stagger (ignores elite poise)
    const dmg = Math.max(1, Math.round(f.maxHp * AMBUSH_BREAK_HP_RATIO));
    const fromBack = V3(sx - ax * 1.2, gy, sz - az * 1.2);
    ctx.hitFoe(f, dmg, fromBack, { knock: 0.45, heavy: true, kind: 'ambushBreak', stagger: AMBUSH_STUN_SEC });

    // Stagger out ~0.6 m toward the alley mouth
    const target = V3(sx + ax * 0.62, gy, sz + az * 0.62);
    if (session.grid.at(target.x, target.z) !== FLOOR || !ctx.solids.free(target.x, target.z, f.d.r, 0.3)) {
      const nf = session.grid.nearestFloor(target.x, target.z);
      target.set(nf[0], session.grid.groundAt(nf[0], nf[1]), nf[1]);
    }
    session.slides.push({ f, from: spawnPos.clone(), to: target, t: 0, dur: 0.28 });
    tel.brokenFoes.push({
      uid: f.uid,
      kind: f.kind,
      hpRatio: +(f.hp / Math.max(1, f.maxHp)).toFixed(3),
      staggerDur: +f.dur.toFixed(2),
    });
  }
}

function resolveAmbushBurst(session: AmbushSession, w: AmbushWallEntry, ctx: AmbushHostContext) {
  const sid = `ambush_${w.index}`;
  session.heard.flashWarn(sid);
  session.pieces.openAmbushWall(w.index, 'burst');
  ctx.clearWayMemo();

  const tel = getTelemetry(session, w.index);
  const [ax, az] = w.alleyDir;
  const yaw = Math.atan2(ax, az);
  const hp = ctx.hero.pos;

  // Hit hero if standing inside the red warning rectangle (flows through standard hurtHero: i-frames & god mode work)
  const inRect = inside(
    { k: 'rect', len: AMBUSH_TELE_REACH, w: w.wallLen },
    w.frontMid[0],
    w.frontMid[1],
    yaw,
    hp.x,
    hp.z,
    ctx.hero.r,
  );
  tel.burstHitHero = inRect;
  if (inRect) {
    const wallCenter = V3((w.rect.x0 + w.rect.x1) * 0.5, 0, (w.rect.z0 + w.rect.z1) * 0.5);
    ctx.hurtHero(foeNormalDmg('hj_mob'), wallCenter);
  }

  // Inside foes emerge immediately inside the blown alcove, facing hero, ready to strike right away
  const pts = alcoveSpawnPoints(w, w.inside.length);
  for (let i = 0; i < w.inside.length; i++) {
    const ko = kindOr(w.inside[i]);
    const [sx, sz] = pts[i];
    const gy = session.grid.groundAt(sx, sz);
    const spawnPos = V3(sx, gy, sz);
    const f = spawnFoe(ko.kind, spawnPos, hp.clone(), ko.elite);
    f.st = 'move';
    f.inv = 0;
    f.cd = 0.08 + i * 0.06;
    f.t = 0;
    f.dur = 0;
    f.a.setRunning(true, 4.2);
    ctx.foes.push(f);
    ctx.recordEntry(f, 'ambushBurst');
    fxSmoke(spawnPos.clone().setY(0.6), 0xb8a080, 8, { r: 0.8, spd: 1.5, up: 0.7, s: 0.48, life: 0.85 });
  }

  // Alley-mouth foes enter at the exact same moment, preferring an exit ahead of hero along the alley
  if (w.mouth.length > 0) {
    const heroPathDist = session.spawnField.at(hp.x, hp.z);
    const aheadSide = pickAheadExitSide(session, heroPathDist);
    tel.mouthSides = ctx.spawnMouthFoes(w.index, w.mouth.slice(), aheadSide);
    tel.mouthDelayS = 0;
  }
}

/** Called when RoomPieces breaks an ambush wall via 3rd blade strike (even during warn window). */
export function onAmbushPieceBroken(
  session: AmbushSession | null,
  wallIndex: number,
  ctx: AmbushHostContext,
) {
  if (!session || !session.rt.active) return;
  const w = session.rt.walls.find(x => x.index === wallIndex);
  if (!w || w.state === 'inert' || w.released) return;
  w.hits = Math.max(w.hits, 3);
  w.state = 'broken';
  w.reason = 'break';
  w.warnT = 0;
  w.level = 0;
  w.released = true;
  if (w.mouth.length > 0) {
    session.rt.pendingMouths.push({
      wallIndex: w.index,
      kinds: w.mouth.slice(),
      delay: AMBUSH_BREAK_MOUTH_DELAY,
      fromAhead: false,
    });
  }
  resolveAmbushBroken(session, w, ctx);
}

function handleEvents(session: AmbushSession, events: readonly AmbushStepEvent[], ctx: AmbushHostContext) {
  for (const ev of events) {
    if (ev.kind === 'burst') {
      const w = session.rt.walls.find(x => x.index === ev.wallIndex);
      if (w) resolveAmbushBurst(session, w, ctx);
    } else if (ev.kind === 'broken') {
      const w = session.rt.walls.find(x => x.index === ev.wallIndex);
      if (w) resolveAmbushBroken(session, w, ctx);
    } else if (ev.kind === 'mouthReady') {
      const tel = getTelemetry(session, ev.wallIndex);
      const brokeAt = session.breakAt.get(ev.wallIndex);
      tel.mouthDelayS = brokeAt != null ? +(session.now - brokeAt).toFixed(2) : AMBUSH_BREAK_MOUTH_DELAY;
      tel.mouthSides = ctx.spawnMouthFoes(ev.wallIndex, ev.kinds, null);
    }
  }
}

/** Per-frame update for ambush state machine, stagger slides, and heard ground rings. */
export function stepAmbushHost(session: AmbushSession | null, ctx: AmbushHostContext, dt: number) {
  if (!session) return;
  const step = Math.max(0, dt);
  session.now += step;

  // Advance stagger-out slides for preemptively broken ambush foes
  for (let i = session.slides.length - 1; i >= 0; i--) {
    const sl = session.slides[i];
    if (sl.f.st === 'dead') {
      session.slides.splice(i, 1);
      continue;
    }
    sl.t += step;
    const u = Math.min(1, sl.t / sl.dur);
    const e = 1 - (1 - u) * (1 - u);
    sl.f.pos.lerpVectors(sl.from, sl.to, e);
    sl.f.pos.y = session.grid.groundAt(sl.f.pos.x, sl.f.pos.z);
    sl.f.a.home.copy(sl.f.pos);
    if (u >= 1) session.slides.splice(i, 1);
  }

  // Keep piece strike counts synced to runtime telemetry
  for (const p of session.pieces.ambushPieces()) {
    const w = session.rt.walls.find(x => x.index === p.ambushIdx);
    if (w && !w.released) w.hits = p.hits;
  }

  const activeCombat = ctx.phase === 'fight' && !ctx.bossDefeated && !ctx.inCutscene && !ctx.inEstablish;
  const hp = ctx.hero.pos;
  const heroPathDist = session.spawnField.at(hp.x, hp.z);
  const aliveFoes = ctx.foes.filter(f => f.st !== 'dead' && f.kind !== 'dummy').length;
  const pendingFoes = ctx.wavePending + ctx.enteringCount;

  let heroField: PathDistField | null = null;
  const wallDistToHero = (wallIndex: number): number => {
    if (!heroField) heroField = computePathDistField(session.grid, hp.x, hp.z);
    const w = session.rt.walls.find(x => x.index === wallIndex);
    if (!w) return Infinity;
    const fx = w.frontMid[0] + w.alleyDir[0] * 0.45;
    const fz = w.frontMid[1] + w.alleyDir[1] * 0.45;
    const d = heroField.at(fx, fz);
    return d >= 0 ? d : Infinity;
  };

  const events = stepAmbushRuntime(
    session.rt,
    {
      activeCombat,
      heroX: hp.x,
      heroZ: hp.z,
      heroPathDist,
      aliveFoes,
      pendingFoes,
      wallDistToHero,
    },
    step,
  );
  handleEvents(session, events, ctx);

  // Build generic HeardSource snapshots and update ring / Tele renderer
  const sources: HeardSource[] = session.rt.walls.map(w => {
    const dist = distToRect(w.rect, hp.x, hp.z);
    const mode = (!activeCombat || session.heardMuted || w.state === 'inert' || w.state === 'broken' || w.state === 'burst' || w.state === 'quiet')
      ? 'off'
      : w.state === 'warn'
        ? 'warn'
        : 'heard';
    return {
      id: `ambush_${w.index}`,
      x: w.frontMid[0],
      z: w.frontMid[1],
      dirX: w.alleyDir[0],
      dirZ: w.alleyDir[1],
      halfLen: w.wallLen * 0.5,
      count: w.inside.length,
      dist,
      level: w.level,
      discovered: w.discovered,
      mode,
      warnProgress: w.state === 'warn' ? Math.min(1, w.warnT / AMBUSH_WARN_SEC) : 0,
      warnLeft: w.state === 'warn' ? Math.max(0, AMBUSH_WARN_SEC - w.warnT) : undefined,
      groundY: session.grid.groundAt(w.frontMid[0] + w.alleyDir[0] * 0.35, w.frontMid[1] + w.alleyDir[1] * 0.35),
    };
  });
  session.heard.update(step, sources);
}

/** Debug API __dh.ambush(i?, mode?): inspect every wall or force wall i into 'break' / 'burst'. */
export function ambushDebug(
  session: AmbushSession | null,
  ctx?: AmbushHostContext,
  forceIdx?: number,
  mode?: 'burst' | 'break',
) {
  if (!session) return [];
  if (typeof forceIdx === 'number' && (mode === 'burst' || mode === 'break') && ctx) {
    const ev = forceAmbushWall(session.rt, forceIdx, mode);
    if (ev) handleEvents(session, [ev], ctx);
  }
  return session.rt.walls.map((w, idx) => {
    const tel = session.telemetry.get(w.index);
    return {
      i: w.index,
      cells: session.cellsByWall[idx] ?? [],
      state: w.state,
      inside: w.inside.slice(),
      mouth: w.mouth.slice(),
      level: +w.level.toFixed(3),
      lingerT: +w.lingerT.toFixed(2),
      hits: w.hits,
      reason: w.reason,
      ...(tel ? {
        burstHitHero: tel.burstHitHero,
        mouthSides: tel.mouthSides,
        mouthDelayS: tel.mouthDelayS,
        brokenFoes: tel.brokenFoes,
      } : {}),
    };
  });
}

/** Perf instrumentation for heard rings (extra draw calls + mute toggle for A/B diff). */
export function heardDebugStats(session: AmbushSession | null, mute?: boolean) {
  if (!session) return { active: false, muted: false, visibleRings: 0, drawCalls: 0 };
  if (typeof mute === 'boolean') session.heardMuted = mute;
  return {
    active: session.rt.active,
    muted: session.heardMuted,
    visibleRings: session.heard.visibleRingCount,
    drawCalls: session.heard.drawCallCount,
  };
}
