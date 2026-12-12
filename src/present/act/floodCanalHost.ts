// Thin Three.js/game host adapter for reversible flood canals (hj_mill 水车麦渠, 3C / 3D / 3E).
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { fxRing, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { RoomPieces } from './puzzles';
import { Hero } from './hero';
import { isBoss, dropTeles, type Foe } from './enemy';
import {
  FLOOD_CFG, createFloodCanal, stepFloodCanal, stepFloodSweeps, strikeFloodWheel,
  floodVisualState, recordHeroBankPos, isFloodWheelReady, beginFloodEntryReveal,
  type FloodCanalRuntime, type FloodVisualState,
} from './floodCanal';

export interface FloodVisualRig {
  update(vis: FloodVisualState, dt: number): void;
  dispose(): void;
}

export interface FloodCanalHost {
  readonly grid: FloorGrid | null;
  readonly pieces: RoomPieces | null;
  readonly hero: Hero | null;
  readonly foes: Foe[];
  readonly phase: string;
  readonly calm: boolean;
  /** True only once the room's final wave has truly been cleared (never during wave-1 -> wave-2 gaps). */
  readonly roomCleared?: boolean;
  clearWayMemo(): void;
  sweepGrunt(f: Foe, vz: number): void;
  sweepHero(bankPos: [number, number] | null): void;
  onGuardCloseGate?(): void;
}

export interface FloodCanalSession {
  rt: FloodCanalRuntime;
  rig: FloodVisualRig | null;
  sprayT: number;
  guardAnimFired: boolean;
  revealGuard: Foe | null;
  revealWheelPos: [number, number] | null;
}

/** Create and bind a FloodCanalSession when the room's ShapePlan has dry canals ('u'); returns null on all other maps. */
export function mountFloodCanal(
  sp: ShapePlan | undefined,
  pieces: RoomPieces | null,
  rig: FloodVisualRig | null = null,
): FloodCanalSession | null {
  const rt = createFloodCanal(sp?.fixed);
  if (!rt) return null;
  const session: FloodCanalSession = { rt, rig, sprayT: 0, guardAnimFired: false, revealGuard: null, revealWheelPos: null };
  pieces?.bindFloodWheels(
    () => {
      const r = strikeFloodWheel(rt);
      if (r === 'triggered') {
        shake(0.20);
      }
      return r;
    },
    () => {
      const vis = floodVisualState(rt);
      return {
        pipsLit: vis.pipsLit,
        pipsGold: vis.pipsGold,
        wheelReady: vis.wheelReady,
        wheelSpinning: vis.wheelSpinning,
      };
    },
  );
  // Sync initial dry visual state immediately
  rig?.update(floodVisualState(rt), 0);
  return session;
}

/** 3D: Start room-entry reveal (calm full water, gate up, 3 pips lit, guard facing wheel). */
export function startFloodEntryReveal(
  session: FloodCanalSession | null,
  guardFoe: Foe | null,
  wheelPos: [number, number] | null,
): void {
  if (!session) return;
  beginFloodEntryReveal(session.rt);
  session.guardAnimFired = false;
  session.revealGuard = guardFoe;
  session.revealWheelPos = wheelPos;
  if (guardFoe && wheelPos) {
    const yaw = Math.atan2(wheelPos[0] - guardFoe.pos.x, wheelPos[1] - guardFoe.pos.z);
    guardFoe.yaw = yaw;
    guardFoe.a.yaw = yaw;
    guardFoe.a.place(guardFoe.pos, yaw);
  }
  session.rig?.update(floodVisualState(session.rt), 0);
}

/** 3D: Ensure entry reveal cleanly hands over with dry canal & ready wheel when combat begins. */
export function finishFloodEntryReveal(session: FloodCanalSession | null): void {
  if (!session || !session.rt.entryReveal) return;
  const { rt } = session;
  rt.entryReveal = false;
  rt.revealWaitingClose = false;
  rt.phase = 'idle';
  rt.hits = 0;
  rt.cycleT = FLOOD_CFG.cooldownDur;
  rt.phaseT = 0;
  rt.frontZ = rt.zStart;
  rt.recedeZ = rt.zStart;
  session.revealGuard = null;
  session.rig?.update(floodVisualState(rt), 0);
}

/** Dispose visual rig when leaving the room. */
export function disposeFloodCanal(session: FloodCanalSession | null): void {
  session?.rig?.dispose();
}

/** Per-frame update for the flood canal: advances timeline, updates FloorGrid, sweeps grunts/elites/hero, drives visual rig. */
export function stepFloodCanalHost(session: FloodCanalSession | null, host: FloodCanalHost, dt: number): void {
  if (!session || !host.grid) return;
  const { rt } = session;
  const g = host.grid;
  const h = host.hero;

  // Track hero's last safe bank position outside dry/flooded canal cells
  if (h && h.alive) {
    const onFloor = !h.airborne && g.at(h.pos.x, h.pos.z) === FLOOR;
    recordHeroBankPos(rt, h.pos.x, h.pos.z, onFloor, h.airborne);
  }

  // Room is cleared only once final wave finishes (or doors/pick phase reached — never during wave 1 -> wave 2 gap)
  const roomCleared = host.roomCleared ?? (host.phase === 'doors' || host.phase === 'pick');
  const prevWaiting = rt.revealWaitingClose;
  const step = stepFloodCanal(rt, dt, g, roomCleared);

  if (prevWaiting && !rt.revealWaitingClose && !session.guardAnimFired) {
    session.guardAnimFired = true;
    cue('doorOpen', 0.6);
    cue('splash', 0.45);
    const gf = session.revealGuard;
    const wp = session.revealWheelPos;
    if (gf && gf.st !== 'dead') {
      if (wp) {
        const yaw = Math.atan2(wp[0] - gf.pos.x, wp[1] - gf.pos.z);
        gf.yaw = yaw;
        gf.a.yaw = yaw;
      }
      gf.a.attack();
    }
    host.onGuardCloseGate?.();
  }
  if (step.gridChanged) {
    host.clearWayMemo();
  }
  if (step.justEnteredSurge) {
    cue('splash', 0.95);
    shake(0.24);
  }
  if (step.justEnteredRecede && !rt.entryReveal) {
    cue('doorOpen', 0.55);
  }

  // Warning spray at sluice mouth (0 .. 1.2s) and wave front spray during surge
  if (!rt.entryReveal && (rt.phase === 'warn' || rt.phase === 'surge')) {
    session.sprayT -= dt;
    if (session.sprayT <= 0) {
      session.sprayT = rt.phase === 'warn' ? 0.12 : 0.08;
      const z = rt.phase === 'warn' ? rt.zStart + 0.35 : Math.min(rt.zEnd, rt.frontZ);
      fxSparks(V3(rt.midX, 0.35, z), 0xe8f4ff, rt.phase === 'warn' ? 10 : 14, 4.2, { grav: 14, life: 0.42 } as never);
    }
  } else {
    session.sprayT = 0;
  }

  // Wave-front sweep settlement (grunts -> swept pit death, elites -> -30% HP & carried south, hero -> 8 HP shore recovery)
  if (!rt.entryReveal && host.phase === 'fight') {
    const foeInputs = host.foes.map(f => ({
      uid: f.uid,
      x: f.pos.x,
      z: f.pos.z,
      y: f.pos.y,
      groundY: g.groundAt(f.pos.x, f.pos.z),
      hp: f.hp,
      maxHp: f.maxHp,
      elite: !!f.elite,
      boss: isBoss(f),
      dummy: f.kind === 'dummy',
      dead: f.st === 'dead',
    }));
    const heroIn = h
      ? { x: h.pos.x, z: h.pos.z, y: h.pos.y + h.y, groundY: g.groundAt(h.pos.x, h.pos.z), alive: h.alive }
      : null;
    const sw = stepFloodSweeps(rt, foeInputs, heroIn);

    for (const uid of sw.grunts) {
      const f = host.foes.find(x => x.uid === uid && x.st !== 'dead');
      if (f) host.sweepGrunt(f, FLOOD_CFG.gruntSweepSpeed);
    }

    for (const el of sw.elites) {
      const f = host.foes.find(x => x.uid === el.uid && x.st !== 'dead');
      if (!f) continue;
      dropTeles(f);
      f.attacking = false;
      f.lunge = null;
      f.airV = undefined;
      f.hp = el.newHp;
      f.st = 'stagger';
      f.t = 0;
      f.dur = 5.0;
      f.inv = 5.0;
      f.vel.set(0, 0, FLOOD_CFG.waveSpeed);
      f.a.tint(0x9ac8e8, 0.8);
      fxSparks(V3(f.pos.x, 0.4, f.pos.z), 0xe8f4ff, 18, 4.5, { grav: 14, life: 0.5 } as never);
      cue('splash', 0.9);
      shake(0.14);
    }

    for (const cu of sw.carriedUpdates) {
      const f = host.foes.find(x => x.uid === cu.uid && x.st !== 'dead');
      if (!f) continue;
      if (cu.washedAshore) {
        const [bx, bz] = g.nearestFloor(cu.x, cu.z);
        const gy = g.groundAt(bx, bz);
        f.pos.set(bx, gy, bz);
        f.vel.set(0, 0, 0);
        f.a.place(f.pos, f.yaw);
        f.st = 'stagger';
        f.t = 0;
        f.dur = cu.staggerDur;
        f.inv = 0.25;
        f.attacking = false;
        fxRing(V3(bx, gy + 0.06, bz), 0xd8e8f0, 1.3, { life: 0.5 } as never);
        cue('splash', 0.65);
      } else {
        f.pos.set(cu.x, 0.14, cu.z);
        f.vel.set(0, 0, FLOOD_CFG.waveSpeed);
        f.inv = Math.max(f.inv, 0.4);
        f.st = 'stagger';
        f.dur = Math.max(f.dur, f.t + 0.5);
        f.attacking = false;
        f.a.place(f.pos, f.yaw);
      }
    }

    if (sw.heroSwept) {
      host.sweepHero(rt.heroLastBank);
    }
  }

  // Update visual rig (gate lift, waterwheel speed, headrace level, stretching flood water & wave wall)
  session.rig?.update(floodVisualState(rt), dt);
}

/** Debug snapshot for __dh.flood(). */
export function floodCanalDebug(session: FloodCanalSession | null) {
  if (!session) return null;
  const { rt } = session;
  const vis = floodVisualState(rt);
  return {
    phase: rt.phase,
    hits: rt.hits,
    ready: isFloodWheelReady(rt),
    cleared: rt.cleared,
    entryReveal: rt.entryReveal,
    cycleT: Number(rt.cycleT.toFixed(2)),
    phaseT: Number(rt.phaseT.toFixed(2)),
    frontZ: Number(rt.frontZ.toFixed(2)),
    recedeZ: Number(rt.recedeZ.toFixed(2)),
    zStart: Number(rt.zStart.toFixed(2)),
    zEnd: Number(rt.zEnd.toFixed(2)),
    floodedStrips: rt.strips.filter(s => s.flooded).length,
    totalStrips: rt.strips.length,
    carriedElites: rt.carriedElites.map(c => c.uid),
    gateLift01: Number(vis.gateLift01.toFixed(2)),
    reservoir01: Number(vis.reservoir01.toFixed(2)),
    wheelSpeedMul: Number(vis.wheelSpeedMul.toFixed(2)),
  };
}
