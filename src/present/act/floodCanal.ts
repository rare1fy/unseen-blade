// Pure reversible flood-canal state machine & wave-sweep rules (hj_mill 水车麦渠, 3C / 3D).
// Zero Three.js or DOM dependencies — thin host adapter in show.ts calls these pure helpers.
import { GRID } from '../scenes/props';
import { FloorGrid, FLOOR, type FixedPlan } from '../asm/roomShape';
import type { Rect } from '../asm/types';

/** Centralized timeline & wave-sweep constants for the flood sluice canal (easy to tune). */
export const FLOOD_CFG = {
  /** Strikes (blade or dart) required to raise the sluice gate; hits never expire in flood mode. */
  hitsNeeded: 3,
  /** Warning phase (s) after 3rd hit: gate lifts, white spray at mouth, canal bed darkens N->S, still walkable. */
  warnDur: 1.2,
  /** Surge wave front speed (m/s) advancing north-to-south down the canal. */
  waveSpeed: 9.0,
  /** Duration (s) the entire canal stays flooded as a water pit after the wave front reaches the south end. */
  holdDur: 6.0,
  /** Duration (s) for floodwater to recede north-to-south back to dry walkable floor. */
  recedeDur: 1.0,
  /** Total cooldown (s) measured from gate lift (t = 0) until reservoir refills and wheel unlocks. */
  cooldownDur: 14.0,
  /** Fraction of max HP dealt to elites caught by the wave front (always leaves >= 1 HP). */
  eliteDmgFrac: 0.30,
  /** Stagger duration (s) once a swept elite washes ashore at the south end of the canal. */
  eliteStaggerDur: 1.2,
  /** Southward sweep velocity (m/s) imparted to grunts caught by the wave front. */
  gruntSweepSpeed: 9.0,
  /** Minimum waterwheel speed multiplier right after sluice release (recovers to 1.0 over cooldownDur). */
  minWheelSpeedMul: 0.30,
  /** Entry reveal: delay (s) before guard closes the gate and starts the 1s recede demo. */
  revealCloseAt: 0.08,
  /** Entry reveal: total recede duration (s) during the room-entry demo. */
  revealRecedeDur: 1.0,
} as const;

export type FloodPhase = 'idle' | 'warn' | 'surge' | 'full' | 'recede' | 'cooldown';

export interface CanalStrip {
  rect: Rect;
  flooded: boolean;
}

export interface CarriedElite {
  uid: number;
  bankSide: -1 | 1;
  washX: number;
  washZ: number;
}

export interface FloodCanalRuntime {
  readonly canals: Rect[];
  readonly culverts: Rect[];
  readonly strips: CanalStrip[];
  readonly x0: number;
  readonly x1: number;
  readonly midX: number;
  readonly zStart: number;
  readonly zEnd: number;
  phase: FloodPhase;
  hits: number;
  cycleT: number;
  phaseT: number;
  frontZ: number;
  prevFrontZ: number;
  recedeZ: number;
  cleared: boolean;
  entryReveal: boolean;
  revealWaitingClose: boolean;
  revealGuardDone: boolean;
  sweptUids: Set<number>;
  heroSwept: boolean;
  carriedElites: CarriedElite[];
  heroLastBank: [number, number] | null;
}

export interface FloodVisualState {
  phase: FloodPhase;
  gateLift01: number;
  reservoir01: number;
  wheelSpeedMul: number;
  warnProgress: number;
  hasWater: boolean;
  waterStartZ: number;
  waterEndZ: number;
  waveFrontVisible: boolean;
  waveFrontZ: number;
  pipsLit: number;
  pipsGold: boolean;
  wheelReady: boolean;
  wheelSpinning: boolean;
}

export interface FloodStepResult {
  gridChanged: boolean;
  justEnteredSurge: boolean;
  justEnteredRecede: boolean;
  justFinishedReveal: boolean;
  justRecharged: boolean;
}

export interface FloodSweepFoeInput {
  uid: number;
  x: number;
  z: number;
  y: number;
  groundY: number;
  hp: number;
  maxHp: number;
  elite: boolean;
  boss: boolean;
  dummy: boolean;
  dead: boolean;
}

export interface FloodSweepEvents {
  grunts: number[];
  elites: Array<{ uid: number; dmg: number; newHp: number; bankSide: -1 | 1; washX: number; washZ: number }>;
  heroSwept: boolean;
  carriedUpdates: Array<{ uid: number; x: number; z: number; washedAshore: boolean; staggerDur: number }>;
}

/** Create runtime state for a map with dry canal rects (`fixed.canals`), or null for maps without dry canals. */
export function createFloodCanal(fixed?: FixedPlan | null): FloodCanalRuntime | null {
  const canals = fixed?.canals;
  if (!canals?.length) return null;
  const culverts = (fixed?.culverts ?? []).map(r => ({ ...r }));
  const strips: CanalStrip[] = [];
  let x0 = Infinity, x1 = -Infinity, zStart = Infinity, zEnd = -Infinity;

  for (const c of canals) {
    x0 = Math.min(x0, c.x0);
    x1 = Math.max(x1, c.x1);
    zStart = Math.min(zStart, c.z0);
    zEnd = Math.max(zEnd, c.z1);
    const n = Math.max(1, Math.round((c.z1 - c.z0) / GRID));
    const dz = (c.z1 - c.z0) / n;
    for (let i = 0; i < n; i++) {
      strips.push({
        rect: { x0: c.x0, x1: c.x1, z0: c.z0 + i * dz, z1: c.z0 + (i + 1) * dz },
        flooded: false,
      });
    }
  }
  strips.sort((a, b) => a.rect.z0 - b.rect.z0);

  return {
    canals: canals.map(r => ({ ...r })),
    culverts,
    strips,
    x0,
    x1,
    midX: (x0 + x1) * 0.5,
    zStart,
    zEnd,
    phase: 'idle',
    hits: 0,
    cycleT: FLOOD_CFG.cooldownDur,
    phaseT: 0,
    frontZ: zStart,
    prevFrontZ: zStart,
    recedeZ: zStart,
    cleared: false,
    entryReveal: false,
    revealWaitingClose: false,
    revealGuardDone: false,
    sweptUids: new Set(),
    heroSwept: false,
    carriedElites: [],
    heroLastBank: null,
  };
}

/** True when world (x, z) lies inside any dry/flooded canal segment (culvert bridges 'H' return false). */
export function isInCanal(rt: FloodCanalRuntime | null, x: number, z: number, pad = 0): boolean {
  if (!rt) return false;
  for (let i = 0; i < rt.canals.length; i++) {
    const c = rt.canals[i];
    if (x >= c.x0 - pad && x <= c.x1 + pad && z >= c.z0 - pad && z <= c.z1 + pad) return true;
  }
  return false;
}

/** True when the flood wheel can currently accept a hit (idle, not cleared, not in entry reveal). */
export function isFloodWheelReady(rt: FloodCanalRuntime | null): boolean {
  return !!rt && !rt.cleared && !rt.entryReveal && rt.phase === 'idle';
}

/** Record hero's last safe bank position outside the canal so wave-sweep recovery blinks her back to the shore she entered from. */
export function recordHeroBankPos(rt: FloodCanalRuntime | null, x: number, z: number, onFloor: boolean, airborne: boolean): void {
  if (!rt || !onFloor || airborne) return;
  if (!isInCanal(rt, x, z, 0.25)) {
    rt.heroLastBank = [x, z];
  }
}

/** Start the 3D room-entry reveal: canal starts calm & full (gate raised, 3 pips lit) until the guard closes it. */
export function beginFloodEntryReveal(rt: FloodCanalRuntime): void {
  rt.entryReveal = true;
  rt.revealWaitingClose = true;
  rt.revealGuardDone = false;
  rt.phase = 'full';
  rt.hits = FLOOD_CFG.hitsNeeded;
  rt.cycleT = 0;
  rt.phaseT = 0;
  rt.frontZ = rt.zEnd;
  rt.prevFrontZ = rt.zEnd;
  rt.recedeZ = rt.zStart;
  // Note: during entry reveal, the canal is visual calm water before combat starts; we do NOT lock the grid as pit
  // because nobody moves or fights during the 1.1 s intro, and when control hands over the canal is 100% dry FLOOR.
}

/** Trigger the gate-close & 1 s north-to-south recede during the 3D entry reveal. */
export function closeFloodEntryRevealGate(rt: FloodCanalRuntime): void {
  if (!rt.entryReveal || !rt.revealWaitingClose) return;
  rt.revealWaitingClose = false;
  rt.revealGuardDone = true;
  rt.phase = 'recede';
  rt.phaseT = 0;
  rt.recedeZ = rt.zStart;
}

/** Strike the flood sluice wheel (blade or dart). Hits never expire in flood mode! */
export function strikeFloodWheel(rt: FloodCanalRuntime): 'charged' | 'triggered' | 'locked' {
  if (!isFloodWheelReady(rt)) return 'locked';
  rt.hits = Math.min(FLOOD_CFG.hitsNeeded, rt.hits + 1);
  if (rt.hits >= FLOOD_CFG.hitsNeeded) {
    rt.phase = 'warn';
    rt.cycleT = 0;
    rt.phaseT = 0;
    rt.frontZ = rt.zStart;
    rt.prevFrontZ = rt.zStart;
    rt.recedeZ = rt.zStart;
    rt.sweptUids.clear();
    rt.heroSwept = false;
    rt.carriedElites.length = 0;
    return 'triggered';
  }
  return 'charged';
}

/** Compute non-lethal 30% max-HP wave damage for an elite (always leaves >= 1 HP). */
export function computeEliteWaveDamage(hp: number, maxHp: number): { dmg: number; newHp: number } {
  const raw = Math.max(1, Math.round(maxHp * FLOOD_CFG.eliteDmgFrac));
  const dmg = Math.min(raw, Math.max(0, hp - 1));
  return { dmg, newHp: Math.max(1, hp - dmg) };
}

/** Advance flood canal state machine and sync FloorGrid pit/floor cells cell-by-cell north to south. */
export function stepFloodCanal(
  rt: FloodCanalRuntime,
  dt: number,
  grid: Pick<FloorGrid, 'setPit' | 'set'>,
  roomCleared: boolean,
): FloodStepResult {
  const res: FloodStepResult = {
    gridChanged: false,
    justEnteredSurge: false,
    justEnteredRecede: false,
    justFinishedReveal: false,
    justRecharged: false,
  };

  // Entry reveal mode (3D): calm full water -> guard closes gate -> 1 s recede -> dry ready idle
  if (rt.entryReveal) {
    rt.phaseT += Math.max(0, dt);
    if (rt.revealWaitingClose) {
      if (rt.phaseT >= FLOOD_CFG.revealCloseAt) {
        closeFloodEntryRevealGate(rt);
        res.justEnteredRecede = true;
      }
      return res;
    }
    if (rt.phase === 'recede') {
      const u = Math.min(1, rt.phaseT / FLOOD_CFG.revealRecedeDur);
      rt.recedeZ = rt.zStart + (rt.zEnd - rt.zStart) * u;
      if (u >= 1) {
        rt.entryReveal = false;
        rt.phase = 'idle';
        rt.hits = 0;
        rt.cycleT = FLOOD_CFG.cooldownDur;
        rt.phaseT = 0;
        rt.frontZ = rt.zStart;
        rt.recedeZ = rt.zStart;
        res.justFinishedReveal = true;
      }
    }
    return res;
  }

  // Room clear immediately begins receding any active floodwater and permanently locks the wheel
  if (roomCleared && !rt.cleared) {
    rt.cleared = true;
    if (rt.phase === 'warn') {
      rt.phase = 'idle';
      rt.hits = 0;
      rt.phaseT = 0;
      rt.frontZ = rt.zStart;
      rt.recedeZ = rt.zStart;
    } else if (rt.phase === 'surge' || rt.phase === 'full') {
      rt.phase = 'recede';
      rt.phaseT = 0;
      rt.recedeZ = rt.zStart;
      res.justEnteredRecede = true;
    }
  }

  const step = Math.max(0, dt);
  if (rt.phase === 'idle' || step === 0) return res;

  rt.cycleT += step;
  rt.phaseT += step;

  if (rt.phase === 'warn') {
    if (rt.phaseT >= FLOOD_CFG.warnDur) {
      const over = rt.phaseT - FLOOD_CFG.warnDur;
      rt.phase = 'surge';
      rt.phaseT = over;
      rt.prevFrontZ = rt.zStart;
      rt.frontZ = Math.min(rt.zEnd, rt.zStart + over * FLOOD_CFG.waveSpeed);
      res.justEnteredSurge = true;
      for (const s of rt.strips) {
        if (!s.flooded && (s.rect.z1 <= rt.frontZ - 0.15 || rt.frontZ >= rt.zEnd)) {
          s.flooded = true;
          grid.setPit(s.rect, 'water');
          res.gridChanged = true;
        }
      }
      if (rt.frontZ >= rt.zEnd) {
        rt.phase = 'full';
        rt.phaseT = 0;
      }
    }
    return res;
  }

  if (rt.phase === 'surge') {
    rt.prevFrontZ = rt.frontZ;
    rt.frontZ = Math.min(rt.zEnd, rt.zStart + rt.phaseT * FLOOD_CFG.waveSpeed);
    for (const s of rt.strips) {
      if (!s.flooded && s.rect.z0 < rt.frontZ) {
        s.flooded = true;
        grid.setPit(s.rect, 'water');
        res.gridChanged = true;
      }
    }
    if (rt.frontZ >= rt.zEnd) {
      rt.phase = 'full';
      rt.phaseT = 0;
    }
    return res;
  }

  if (rt.phase === 'full') {
    if (rt.phaseT >= FLOOD_CFG.holdDur) {
      rt.phase = 'recede';
      rt.phaseT = 0;
      rt.recedeZ = rt.zStart;
      res.justEnteredRecede = true;
    }
    return res;
  }

  if (rt.phase === 'recede') {
    const u = Math.min(1, rt.phaseT / FLOOD_CFG.recedeDur);
    rt.recedeZ = rt.zStart + (rt.zEnd - rt.zStart) * u;
    for (const s of rt.strips) {
      if (s.flooded && (u >= 1 || s.rect.z1 <= rt.recedeZ + 0.01)) {
        s.flooded = false;
        grid.set(s.rect, FLOOR);
        res.gridChanged = true;
      }
    }
    if (u >= 1) {
      if (rt.cleared || rt.cycleT >= FLOOD_CFG.cooldownDur) {
        rt.phase = 'idle';
        rt.hits = 0;
        rt.phaseT = 0;
        if (!rt.cleared) res.justRecharged = true;
      } else {
        rt.phase = 'cooldown';
        rt.phaseT = 0;
      }
    }
    return res;
  }

  if (rt.phase === 'cooldown') {
    if (rt.cycleT >= FLOOD_CFG.cooldownDur) {
      rt.phase = 'idle';
      rt.hits = 0;
      rt.phaseT = 0;
      res.justRecharged = true;
    }
  }

  return res;
}

/** True if the foe with `uid` is currently being carried downstream by the flood wave (immune to pitFalls & external hits). */
export function isCarriedByFlood(rt: FloodCanalRuntime | null, uid: number): boolean {
  return !!rt && rt.carriedElites.some(c => c.uid === uid);
}

/** Resolve wave-front sweeps against foes & hero (each actor settled at most once per flood cycle as the wave crosses their canal cell)
 *  and advance any carried elites down to the south bank. */
export function stepFloodSweeps(
  rt: FloodCanalRuntime,
  foes: readonly FloodSweepFoeInput[],
  hero: { x: number; z: number; y: number; groundY: number; alive: boolean } | null,
): FloodSweepEvents {
  const out: FloodSweepEvents = { grunts: [], elites: [], heroSwept: false, carriedUpdates: [] };
  if (rt.entryReveal) return out;

  // 1) Detect actors caught by the advancing wave front during 'surge' (or the frame it lands on 'full')
  const frontActive = rt.phase === 'surge' || (rt.phase === 'full' && rt.phaseT < 0.08);
  if (frontActive) {
    const zLo = rt.zStart - 0.1;
    const zHi = rt.frontZ + 0.45;
    for (const f of foes) {
      if (f.dead || f.boss || f.dummy || rt.sweptUids.has(f.uid)) continue;
      if (f.y - f.groundY > 0.35) continue;
      if (!isInCanal(rt, f.x, f.z)) continue;
      if (f.z < zLo || f.z > zHi) continue;
      rt.sweptUids.add(f.uid);
      if (f.elite) {
        const { dmg, newHp } = computeEliteWaveDamage(f.hp, f.maxHp);
        const bankSide: -1 | 1 = f.x < rt.midX ? -1 : 1;
        const washX = bankSide < 0 ? rt.x0 - 1.15 : rt.x1 + 1.15;
        const washZ = rt.zEnd - 1.25;
        rt.carriedElites.push({ uid: f.uid, bankSide, washX, washZ });
        out.elites.push({ uid: f.uid, dmg, newHp, bankSide, washX, washZ });
      } else {
        out.grunts.push(f.uid);
      }
    }
    if (hero && hero.alive && !rt.heroSwept && hero.y - hero.groundY <= 0.35 && isInCanal(rt, hero.x, hero.z)) {
      if (hero.z >= zLo && hero.z <= zHi) {
        rt.heroSwept = true;
        out.heroSwept = true;
      }
    }
  }

  // 2) Carry swept elites south with the wave front, then wash them ashore onto the nearer bank with 1.2 s stagger
  for (let i = rt.carriedElites.length - 1; i >= 0; i--) {
    const ce = rt.carriedElites[i];
    const foe = foes.find(f => f.uid === ce.uid && !f.dead);
    if (!foe) {
      rt.carriedElites.splice(i, 1);
      continue;
    }
    if (rt.frontZ >= rt.zEnd - 0.35 || rt.phase === 'full' || rt.phase === 'recede' || rt.phase === 'idle') {
      out.carriedUpdates.push({
        uid: ce.uid,
        x: ce.washX,
        z: ce.washZ,
        washedAshore: true,
        staggerDur: FLOOD_CFG.eliteStaggerDur,
      });
      rt.carriedElites.splice(i, 1);
    } else {
      out.carriedUpdates.push({
        uid: ce.uid,
        x: rt.midX + ce.bankSide * 0.45,
        z: Math.min(ce.washZ, Math.max(foe.z, rt.frontZ - 0.3)),
        washedAshore: false,
        staggerDur: 0,
      });
    }
  }

  return out;
}

/** Pure visual readouts driving sluice gate lift, waterwheel speed, headrace water level, flood mesh & wheel lintel pips. */
export function floodVisualState(rt: FloodCanalRuntime): FloodVisualState {
  if (rt.entryReveal) {
    if (rt.revealWaitingClose) {
      return {
        phase: rt.phase,
        gateLift01: 1,
        reservoir01: 1,
        wheelSpeedMul: 1,
        warnProgress: 0,
        hasWater: true,
        waterStartZ: rt.zStart,
        waterEndZ: rt.zEnd,
        waveFrontVisible: false,
        waveFrontZ: rt.zEnd,
        pipsLit: FLOOD_CFG.hitsNeeded,
        pipsGold: true,
        wheelReady: false,
        wheelSpinning: false,
      };
    }
    const u = Math.min(1, rt.phaseT / FLOOD_CFG.revealRecedeDur);
    return {
      phase: 'recede',
      gateLift01: Math.max(0, 1 - rt.phaseT / 0.24),
      reservoir01: 1,
      wheelSpeedMul: 1,
      warnProgress: 0,
      hasWater: rt.recedeZ < rt.zEnd - 0.05,
      waterStartZ: rt.recedeZ,
      waterEndZ: rt.zEnd,
      waveFrontVisible: false,
      waveFrontZ: rt.zEnd,
      pipsLit: Math.max(0, Math.ceil(FLOOD_CFG.hitsNeeded * (1 - u))),
      pipsGold: u < 0.85,
      wheelReady: false,
      wheelSpinning: u < 0.35,
    };
  }

  const ready = isFloodWheelReady(rt);
  let gateLift01 = 0;
  let reservoir01 = 1;
  let warnProgress = 0;
  let hasWater = false;
  let waterStartZ = rt.zStart;
  let waterEndZ = rt.zStart;
  let waveFrontVisible = false;
  let pipsLit = rt.hits;
  let pipsGold = false;
  let wheelSpinning = false;

  if (rt.phase === 'idle') {
    reservoir01 = 1;
    pipsLit = rt.cleared ? 0 : rt.hits;
  } else if (rt.phase === 'warn') {
    warnProgress = Math.min(1, rt.phaseT / FLOOD_CFG.warnDur);
    gateLift01 = Math.min(1, rt.phaseT / 0.28);
    // Reservoir drops smoothly as gate opens
    reservoir01 = Math.max(0, 1 - warnProgress);
    pipsLit = FLOOD_CFG.hitsNeeded;
    pipsGold = true;
    wheelSpinning = rt.phaseT < 0.6;
  } else if (rt.phase === 'surge') {
    gateLift01 = 1;
    hasWater = rt.frontZ > rt.zStart + 0.05;
    waterStartZ = rt.zStart;
    waterEndZ = rt.frontZ;
    waveFrontVisible = true;
    reservoir01 = Math.max(0, Math.min(1, (rt.cycleT - FLOOD_CFG.warnDur) / Math.max(0.1, FLOOD_CFG.cooldownDur - FLOOD_CFG.warnDur)));
    pipsLit = FLOOD_CFG.hitsNeeded;
    pipsGold = true;
  } else if (rt.phase === 'full') {
    gateLift01 = 1;
    hasWater = true;
    waterStartZ = rt.zStart;
    waterEndZ = rt.zEnd;
    reservoir01 = Math.max(0, Math.min(1, (rt.cycleT - FLOOD_CFG.warnDur) / Math.max(0.1, FLOOD_CFG.cooldownDur - FLOOD_CFG.warnDur)));
    pipsLit = FLOOD_CFG.hitsNeeded;
    pipsGold = true;
  } else if (rt.phase === 'recede') {
    gateLift01 = Math.max(0, 1 - rt.phaseT / 0.28);
    hasWater = rt.recedeZ < rt.zEnd - 0.05;
    waterStartZ = rt.recedeZ;
    waterEndZ = rt.zEnd;
    reservoir01 = Math.max(0, Math.min(1, (rt.cycleT - FLOOD_CFG.warnDur) / Math.max(0.1, FLOOD_CFG.cooldownDur - FLOOD_CFG.warnDur)));
    pipsLit = rt.cleared ? 0 : FLOOD_CFG.hitsNeeded;
    pipsGold = !rt.cleared;
  } else if (rt.phase === 'cooldown') {
    gateLift01 = 0;
    reservoir01 = Math.max(0, Math.min(1, (rt.cycleT - FLOOD_CFG.warnDur) / Math.max(0.1, FLOOD_CFG.cooldownDur - FLOOD_CFG.warnDur)));
    pipsLit = rt.cleared ? 0 : FLOOD_CFG.hitsNeeded;
    pipsGold = !rt.cleared;
  }

  const wheelSpeedMul = FLOOD_CFG.minWheelSpeedMul + (1 - FLOOD_CFG.minWheelSpeedMul) * reservoir01;
  return {
    phase: rt.phase,
    gateLift01,
    reservoir01,
    wheelSpeedMul,
    warnProgress,
    hasWater,
    waterStartZ,
    waterEndZ,
    waveFrontVisible,
    waveFrontZ: rt.frontZ,
    pipsLit,
    pipsGold,
    wheelReady: ready,
    wheelSpinning,
  };
}
