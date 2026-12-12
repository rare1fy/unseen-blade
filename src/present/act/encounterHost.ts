// Encounter host orchestration extracted from show.ts so show.ts only keeps thin hooks.
import * as THREE from 'three';
import { V3, R } from '../engine/world';
import { PLAY } from '../scenes/props';
import { styleOf, wallHOf, type ArenaPlan } from '../asm/arena';
import { FloorGrid, FLOOR } from '../asm/roomShape';
import { Solids } from './solids';
import { RoomPieces } from './puzzles';
import { Gates } from './gates';
import { camSouthLimit } from './camBounds';
import { Hero } from './hero';
import { spawnFoe, EDEFS, isBoss, isRangedFoe, type Foe } from './enemy';
import { kindOr, type RoomPlan } from './run';
import { seeOnce, save as saveProfile } from './profile';
import {
  createEncounterRuntime, supplementWaveRanged, assignWave0Posts, shouldReleasePost,
  checkCrossLine, pickPostBankCutter, stepBridgeCutterPatience, createRevealState, pickEncounterEntrySide,
  pickIndoorDoorSide, reserveIndoorDoorSlot, createIndoorDoorQueue,
  ENEMY_BRIDGE_DELAY, ENEMY_BRIDGE_CUT_DIST, ENEMY_BRIDGE_SWING_IMPACT,
  type EncounterRuntime, type PostTether, type IndoorDoorQueueState,
} from './encounters';
import { planAmbushGroups } from './ambushLogic';
import type { EntryMode, PickEntryOpts, RealEntryWay } from './entryPaths';

export interface EncounterEntryWay {
  from: THREE.Vector3;
  wallBase?: THREE.Vector3;
  crest: THREE.Vector3;
  land: THREE.Vector3;
  to: THREE.Vector3;
  wall: number;
  wallTopY?: number;
  fromGroundY?: number;
  mode?: EntryMode;
}

export interface EncounterEntryResult {
  way: EncounterEntryWay;
  rush?: boolean;
  rushDur?: number;
  rushDelay?: number;
  rushGateId?: string;
  landPos?: THREE.Vector3;
  entryKind?: string;
}

export interface EncounterHost {
  encState: EncounterRuntime | null;
  plan: RoomPlan | null;
  wave: number;
  waveGen: number;
  waveQueue: Array<{ k: string; idx: number; gen: number }>;
  waveDrainT: number;
  wavePending: number;
  readonly prologue: number;
  readonly viewSpec: unknown;
  readonly skipRoomIntro: boolean;
  readonly heardWalk: boolean;
  readonly timelineOn: boolean;
  readonly dialogueOn: boolean;
  readonly phase: string;
  readonly bossDefeated: boolean;
  readonly locale: string;
  readonly hero: Hero;
  readonly foes: Foe[];
  readonly grid: FloorGrid | null;
  readonly solids: Solids;
  readonly pieces: RoomPieces | null;
  readonly gates: Gates | null;
  readonly arena: ArenaPlan | null;
  readonly cam: THREE.Vector3;
  entryFromGuaranteed: (
    p: THREE.Vector3,
    hp: THREE.Vector3,
    i: number,
    zb: { x0: number; x1: number; z0: number; z1: number } | null,
    sz: number,
  ) => EncounterEntryWay | null;
  resolveRealEntry?: (
    p: THREE.Vector3,
    hp: THREE.Vector3,
    i: number,
    opts?: PickEntryOpts,
  ) => RealEntryWay | null;
  scheduleWaveBarks: (count: number) => void;
  drainWaveQueue: (dt: number) => void;
  showWaveBanner: (waveIndex: number) => void;
  snapRevealCam: () => void;
  barkFoe: (f: Foe) => void;
  onWave2Beacon?: () => void;
  onFloodRevealStart?: (guardFoe: Foe | null, wheelPos: [number, number] | null) => void;
  onFloodRevealFinish?: () => void;
  readonly indoorDoorQueue?: IndoorDoorQueueState;
  readonly now?: number;
  recordEntry?: (f: Foe, entryKind: string) => void;
}

export function classifyWaveKind(rawKind: string) {
  const ko = kindOr(rawKind);
  const d = EDEFS[ko.kind];
  return { ranged: isRangedFoe({ kind: ko.kind, role: d.role }), elite: ko.elite, boss: !!d.boss, strength: d.hp };
}

/** 遭遇编排：挂上当前屋时初始化运行时状态，并按 needRanged 补齐第一波远程 */
export function prepareEncounterWave0(host: EncounterHost, resCleared: boolean) {
  if (host.prologue || host.viewSpec || host.skipRoomIntro || resCleared) {
    host.encState = null;
    return;
  }
  const fx = host.arena?.shape?.fixed;
  host.encState = createEncounterRuntime(fx);
  if (!host.encState || !host.plan?.waves?.[0]) return;
  const w0 = supplementWaveRanged(host.plan.waves[0], host.encState.plan.def.needRanged, classifyWaveKind).slice();
  // Retain the room's headcount and elite slots. The featured foe must be in the opening group.
  const featured = fx?.id === 'xp_sluice' ? 'xp_diver' : fx?.id === 'cx_archive' ? 'cx_shade' : null;
  if (featured && w0.length) {
    let i = w0.findIndex(k => kindOr(k).kind === featured);
    if (i < 0) {
      i = w0.findIndex(k => { const c = classifyWaveKind(k); return !c.elite && !c.boss && !c.ranged; });
      if (i >= 0) w0[i] = featured;
    }
    if (i > 0) w0.unshift(...w0.splice(i, 1));
  }
  if (fx?.id === 'nr4_chess_court') {
    const reverse = host.pieces?.ground?.state().reverse;
    w0.forEach((raw, i) => {
      const k = kindOr(raw);
      if (k.kind === 'nr_chess_w' || k.kind === 'nr_chess_b') {
        w0[i] = ((i % 2 === 0) !== !!reverse ? 'nr_chess_w' : 'nr_chess_b') + (k.elite ? '*' : '');
      }
    });
  }
  let waves = host.plan.waves.map((w, idx) => (idx === 0 ? w0 : w));
  const ambushWallCount = host.encState.plan.def.ambush?.walls.length ?? 0;
  if (ambushWallCount > 0) {
    const ambushPlan = planAmbushGroups(waves, ambushWallCount, classifyWaveKind);
    host.encState.ambushPlan = ambushPlan;
    if (ambushPlan.active) waves = ambushPlan.waves;
  }
  host.plan = { ...host.plan, waves };
}

/** 遭遇编排：在揭开画面第一帧把第一波远程/近战摆上岗位与营地，并初始化开场揭示镜头 */
export function stageEncounterWave0(host: EncounterHost, opts?: { skipReveal?: boolean }) {
  const enc = host.encState;
  if (!enc || !host.plan?.waves?.[0] || !host.hero || !host.grid) return;
  const hp = host.hero.pos;
  const fx = host.arena?.shape?.fixed;
  const wheelMark = fx?.canals?.length ? fx.marks.find(m => m.kind === 'wheel') : undefined;
  const grainPit = host.arena?.shape?.pits.find(p => p.kind === 'grain');
  const isPitShoveler = (p: { kind: 'ranged' | 'melee'; x: number; z: number }) =>
    !!grainPit && p.kind === 'melee' && p.z > grainPit.z1 && p.z < grainPit.z1 + 2.5 && p.x >= grainPit.x0 - 0.5 && p.x <= grainPit.x1 + 0.5;
  const assign = assignWave0Posts(
    host.plan.waves[0],
    enc.plan,
    [hp.x, hp.z],
    classifyWaveKind,
    wheelMark
      ? { priorityMeleeNear: [wheelMark.x, wheelMark.z] }
      : grainPit
        ? {
            sortMeleeNear: [(grainPit.x0 + grainPit.x1) * 0.5, grainPit.z1 + 1.0],
            postYaw: p => (isPitShoveler(p) ? Math.PI : undefined),
            postCrouch: p => isPitShoveler(p),
          }
        : undefined,
  );
  enc.overflowWave0 = assign.overflow;
  enc.postOccupants = [];
  for (const s of assign.staged) {
    const ko = kindOr(s.rawKind);
    const y = host.grid.groundAt(s.x, s.z);
    const at = V3(s.x, y, s.z);
    const faceAt = V3(s.x + Math.sin(s.yaw) * 4, y, s.z + Math.cos(s.yaw) * 4);
    const f = spawnFoe(ko.kind, at, faceAt, ko.elite);
    f.st = 'move'; f.t = 0; f.dur = 0; f.inv = 1.5; f.cd = R(0.45, 1.0);
    f.yaw = s.yaw; f.a.yaw = s.yaw; f.a.home.copy(f.pos); f.a.setRunning(false);
    f.mem.staged = true;
    f.mem.entryKind = 'post';
    if (s.crouch) {
      // 弯腰铲粮待机（复用现成身体前倾/下蹲姿态，不新增动作）
      f.a.body.rotation.x = 0.30;
      f.a.body.position.y = -0.10;
    }
    if (s.tether) f.mem.post = { ...s.tether };
    host.foes.push(f);
    host.recordEntry?.(f, 'post');
    enc.postOccupants.push({ postIndex: s.postIndex, kind: s.postKind, x: s.x, z: s.z, rawKind: s.rawKind, uid: f.uid });
  }
  enc.stagedWave0 = true;
  // 开场揭示镜头（序章 / 演出 / heardWalk / skipRoomIntro / 首次定场镜头 时不做）
  if (!opts?.skipReveal && enc.plan.revealAt && !host.prologue && !host.heardWalk && !host.timelineOn && !host.dialogueOn && !host.skipRoomIntro) {
    const xc = (PLAY.x0 + PLAY.x1) / 2, xr = (PLAY.x1 - PLAY.x0) / 2 - 2.7;
    const rx = Math.max(xc - xr, Math.min(xc + xr, enc.plan.revealAt[0]));
    const rz = Math.max(PLAY.z0 + 2.0, Math.min(camSouthLimit(host.grid, PLAY.z1, hp.z), enc.plan.revealAt[1]));
    const isFloodReveal = !!(fx?.canals?.length && wheelMark);
    enc.reveal = isFloodReveal ? createRevealState(rx, rz, 0.46, 1.04) : createRevealState(rx, rz);
    host.cam.set(rx, 0, rz);
    host.snapRevealCam();
    if (isFloodReveal && wheelMark) {
      let guardFoe: Foe | null = null;
      let bestD = Infinity;
      for (const occ of enc.postOccupants) {
        if (occ.kind !== 'melee') continue;
        const d = Math.hypot(occ.x - wheelMark.x, occ.z - wheelMark.z);
        if (d < bestD) {
          bestD = d;
          guardFoe = host.foes.find(f => f.uid === occ.uid) ?? null;
        }
      }
      host.onFloodRevealStart?.(guardFoe, [wheelMark.x, wheelMark.z]);
    }
  }
}

/** 遭遇编排：开打瞬间唤醒在场第一波，只为未分到岗位的溢出兵走老办法入场 */
export function wakeEncounterWave0(host: EncounterHost) {
  const enc = host.encState;
  if (!enc) return;
  enc.wave0Woken = true;
  host.onFloodRevealFinish?.();
  const gen = ++host.waveGen;
  host.waveQueue = [];
  host.waveDrainT = 0;
  host.wavePending = 0;
  for (const f of host.foes) {
    if (f.mem.staged) {
      f.mem.staged = false;
      f.a.body.rotation.x = 0;
      f.a.body.position.y = 0;
      f.st = 'move';
      f.inv = 0;
      f.cd = R(0.35, 0.9);
      if (host.arena?.shape?.fixed?.id === 'nr4_chess_court') {
        const first = host.pieces?.ground?.state().reverse ? 'nr_chess_b' : 'nr_chess_w';
        f.cd = f.kind === first ? .32 : 1.65;
      }
    }
  }
  // 首次进麦坡断壕时，镜头滑回她身上这一刻走一次从绳桩到吊桥头的因果光脉（本机记一次，无新增文字）
  if (host.arena?.shape?.fixed?.id === 'hj_ridge' && host.pieces?.raisedDrops().length && seeOnce('hj_ridge_rope_pulse')) {
    host.pieces.pulseDropHint(0);
    saveProfile();
  }
  const total = host.plan?.waves?.[0]?.length ?? host.foes.length;
  host.scheduleWaveBarks(total);
  if (enc.overflowWave0.length) {
    host.wavePending += enc.overflowWave0.length;
    for (const ov of enc.overflowWave0) host.waveQueue.push({ k: ov.rawKind, idx: ov.waveIndex, gen });
    host.drainWaveQueue(0);
  }
}

/** 室内图门洞进场（4F）：所有普通波次/增援均按 from 或全部出口轮流从门洞跑入，严禁翻墙；同门最多并排 2 人、后续排队间隔 0.35 s */
export function indoorDoorEntry(host: EncounterHost, i: number): EncounterEntryResult | null {
  const g = host.grid, fx = host.arena?.shape?.fixed;
  if (!g || !fx?.indoor || !fx.exits.length) return null;
  const side = pickIndoorDoorSide(fx.exits, host.encState?.plan.def.from, i, host.wave);
  const ex = (side ? fx.exits.find(e => e.side === side) : undefined) ?? fx.exits[i % fx.exits.length];
  if (!ex) return null;
  const queue = host.indoorDoorQueue ?? createIndoorDoorQueue();
  const slot = reserveIndoorDoorSlot(queue, ex.side, host.now ?? 0);
  const nx = ex.side === 'left' ? 1 : ex.side === 'right' ? -1 : 0;
  const nz = ex.side === 'back' ? 1 : 0;
  const sx = -nz, sz = nx;
  const lat = slot.lateralOffset;
  const fromY = g.groundAt(ex.x, ex.z);
  const from = V3(ex.x - nx * 1.65 + sx * lat, fromY, ex.z - nz * 1.65 + sz * lat);
  const depth = 2.6 + (slot.rank % 3) * 0.85;
  let tx = ex.x + nx * depth + sx * (lat * 1.35);
  let tz = ex.z + nz * depth + sz * (lat * 1.35);
  if (g.at(tx, tz) !== FLOOR || !host.solids.free(tx, tz, 0.45, 0.3)) {
    const nf = g.nearestFloor(ex.x + nx * 2.2 + sx * lat, ex.z + nz * 2.2 + sz * lat);
    tx = nf[0]; tz = nf[1];
  }
  const to = V3(tx, g.groundAt(tx, tz), tz);
  const dist = Math.max(1.4, from.distanceTo(to));
  return {
    way: { from, wallBase: from.clone(), crest: V3(ex.x, fromY, ex.z), land: to.clone(), to, wall: 0, wallTopY: fromY, fromGroundY: fromY, mode: 'door' },
    rush: true,
    rushDur: Math.max(0.65, Math.min(1.25, dist / 4.8)),
    rushDelay: slot.delay,
    rushGateId: ex.side,
    landPos: to,
    entryKind: `door:${ex.side}`,
  };
}

/** 遭遇编排：为第二波起按 from/rush 选出口冲入（室内图一律从门洞进场；室外图关着的门洞翻旁边墙），或将第一波溢出敌人限在主角所在一岸 */
export function encounterEntry(
  host: EncounterHost,
  p: THREE.Vector3,
  hp: THREE.Vector3,
  i: number,
  opts?: { preferSide?: 'back' | 'left' | 'right' | null; forceWaveEntry?: boolean },
): EncounterEntryResult | null {
  const enc = host.encState, g = host.grid, fx = host.arena?.shape?.fixed;
  if (!enc || !g || !fx) return null;
  if (fx.indoor) return indoorDoorEntry(host, i);
  if (!opts?.forceWaveEntry && host.wave === 0 && enc.plan.crossZ != null) {
    // 第一波溢出兵只从主角所在岸进场
    const heroSouth = hp.z > enc.plan.crossZ;
    const bankBox = heroSouth
      ? { x0: PLAY.x0, x1: PLAY.x1, z0: Math.min(PLAY.z1 - 4, enc.plan.crossZ + 2.0), z1: PLAY.z1 }
      : { x0: PLAY.x0, x1: PLAY.x1, z0: PLAY.z0, z1: Math.max(PLAY.z0 + 4, enc.plan.crossZ - 0.5) };
    const q = g.nearestFloor(
      Math.max(bankBox.x0 + 1.5, Math.min(bankBox.x1 - 1.5, p.x)),
      Math.max(bankBox.z0 + 1.2, Math.min(bankBox.z1 - 1.5, heroSouth ? Math.max(p.z, bankBox.z0 + 1.2) : Math.min(p.z, bankBox.z1 - 1.2))),
    );
    const lp = V3(q[0], g.groundAt(q[0], q[1]), q[1]);
    const rw = host.resolveRealEntry
      ? host.resolveRealEntry(lp, hp, i, { zoneBox: bankBox, sz: -1 })
      : host.entryFromGuaranteed(lp, hp, i, bankBox, -1);
    if (!rw) return null;
    if ('rush' in rw) {
      const realWay = rw as RealEntryWay;
      return {
        way: realWay,
        ...(realWay.rush ? { rush: true, rushDur: realWay.rushDur, rushGateId: realWay.rushGateId } : {}),
        landPos: realWay.land ?? lp,
        entryKind: realWay.entryKind,
      };
    }
    return {
      way: rw,
      landPos: rw.land ?? lp,
    };
  }
  if (!opts?.forceWaveEntry && host.wave < 1) return null;
  const side = opts?.preferSide ?? pickEncounterEntrySide(enc.plan.def.from, i, Math.max(1, host.wave));
  if (!side && !enc.plan.def.rush) return null;
  // 28n: 统一走真实来路解析（优先按 side 选已开的门洞，否则选该侧或他侧有实地支撑的真实墙体/开口，绝不凭空翻假墙）
  if (host.resolveRealEntry) {
    const rw = host.resolveRealEntry(p, hp, i, {
      // A preferred wall must still lead into the current courtyard.
      sz: fx.stages > 1 || fx.brokenBridge ? host.pieces?.zoneAt(p.x, p.z) : undefined,
      preferSide: side ?? null,
      preferRush: !!enc.plan.def.rush,
    });
    if (!rw) return null;
    return {
      way: rw,
      rush: rw.rush,
      rushDur: rw.rushDur,
      rushDelay: rw.rushDelay,
      rushGateId: rw.rushGateId,
      landPos: rw.land,
      entryKind: rw.entryKind,
    };
  }
  const ex = side ? fx.exits.find(e => e.side === side) : fx.exits[i % Math.max(1, fx.exits.length)];
  const openGate = ex ? host.arena?.gates.find(gt => gt.open && gt.id === ex.side) : undefined;
  if (ex && enc.plan.def.rush && openGate) {
    const nx = ex.side === 'left' ? 1 : ex.side === 'right' ? -1 : 0;
    const nz = ex.side === 'back' ? 1 : 0;
    const sx = -nz, sz = nx;
    const fan = ((i % 3) - 1) * 1.1;
    const fromY = g.groundAt(ex.x, ex.z);
    const from = V3(ex.x - nx * 1.4, fromY, ex.z - nz * 1.4);
    let tx = ex.x + nx * (3.2 + (i % 3) * 0.65) + sx * fan;
    let tz = ex.z + nz * (3.2 + (i % 3) * 0.65) + sz * fan;
    if (g.at(tx, tz) !== FLOOR || !host.solids.free(tx, tz, 0.5, 0.3)) {
      const nf = g.nearestFloor(ex.x + nx * 2.4, ex.z + nz * 2.4);
      tx = nf[0]; tz = nf[1];
    }
    const to = V3(tx, g.groundAt(tx, tz), tz);
    const dist = Math.max(1.4, from.distanceTo(to));
    return {
      way: { from, wallBase: from.clone(), crest: V3(ex.x, fromY, ex.z), land: to.clone(), to, wall: 0, wallTopY: fromY, fromGroundY: fromY, mode: 'door' },
      rush: true,
      rushDur: Math.max(0.65, Math.min(1.35, dist / 5.2)),
      rushGateId: openGate.id,
      landPos: to,
      entryKind: `door:${ex.side}`,
    };
  }
  if (side) {
    const nx = side === 'left' ? 1 : side === 'right' ? -1 : 0;
    const nz = side === 'back' ? 1 : 0;
    const baseWallX = side === 'left' ? PLAY.x0 : side === 'right' ? PLAY.x1 : (ex?.x ?? p.x);
    const baseWallZ = side === 'back' ? PLAY.z0 : (ex?.z ?? p.z);
    let exX = baseWallX, exZ = baseWallZ;
    if (ex) {
      const sign = i % 2 === 0 ? -1 : 1;
      const offs = [sign * 3.1, -sign * 3.1, sign * 4.4, -sign * 4.4, sign * 2.4, -sign * 2.4];
      for (const off of offs) {
        const cx = side === 'back' ? ex.x + off : baseWallX;
        const cz = side === 'back' ? baseWallZ : ex.z + off;
        if (g.at(cx + nx * 1.6, cz + nz * 1.6) === FLOOR) {
          exX = cx; exZ = cz; break;
        }
      }
    }
    const nf = g.nearestFloor(exX + nx * 2.6, exZ + nz * 2.6);
    const to = V3(nf[0], g.groundAt(nf[0], nf[1]), nf[1]);
    const wallH = wallHOf(styleOf(host.locale));
    const crest = V3(exX, wallH, exZ);
    const from = V3(exX - nx * 0.75, 0, exZ - nz * 0.75);
    return { way: { from, wallBase: from.clone(), crest, land: to.clone(), to, wall: wallH, wallTopY: wallH, fromGroundY: 0, mode: 'vault' }, landPos: to, entryKind: `vault:${side}` };
  }
  return null;
}

function restoreSavedPost(f: Foe | undefined) {
  if (!f) return;
  if (f.mem.savedPostHold) {
    const post = f.mem.post as PostTether | undefined;
    if (post) post.hold = true;
    f.mem.savedPostHold = false;
  }
}

/** 遭遇编排：每帧检查远程脱岗、越线触发下一波、敌人可见砍绳放桥 */
export function encounterStep(host: EncounterHost, dt: number) {
  // B4：放在阶段提前返回之前，确保离开 fight 的那一帧也清掉接管方向
  for (const f of host.foes) {
    if (f.mem.encSteer) f.mem.encSteer = undefined;
  }
  const enc = host.encState, h = host.hero, g = host.grid;
  if (!enc || !h || !g || host.phase !== 'fight' || host.bossDefeated) return;
  const heroOnFloor = !h.airborne && g.at(h.pos.x, h.pos.z) === FLOOR;
  // 1. 远程守岗解除检查：主角站上连通地面且 <= 6m 时恢复自由走位
  for (const f of host.foes) {
    if (f.st === 'dead' || f.st === 'enter') continue;
    const post = f.mem.post as PostTether | undefined;
    if (post?.hold) {
      const connected = heroOnFloor && g.steps(f.pos.x, f.pos.z, h.pos.x, h.pos.z) >= 0;
      if (shouldReleasePost(post, f.pos.x, f.pos.z, h.pos.x, h.pos.z, connected, false)) post.hold = false;
    }
  }
  // 2. 越线触发下一波（不等当前波清完，只触发一次，且与同帧清场互斥）
  const totalWaves = host.plan?.waves.length ?? 0;
  const cross = checkCrossLine(enc, host.wave, totalWaves, h.pos.z, !h.airborne, heroOnFloor);
  if (cross.trigger) {
    host.wave = cross.nextWave;
    const kinds = host.plan?.waves[host.wave] ?? [];
    if (kinds.length) {
      host.showWaveBanner(host.wave);
      host.onWave2Beacon?.();
      host.scheduleWaveBarks(kinds.length);
      const gen = host.waveGen;
      host.wavePending += kinds.length;
      kinds.forEach((k, idx) => host.waveQueue.push({ k, idx, gen }));
      host.drainWaveQueue(0);
    }
  }
  // 3. 敌人断绳放桥：绳必须看得见是同岸敌人走到 1.6m 内挥刀砍断的；同岸没人则不放桥、被困者到壕沿喊话
  const raised = host.pieces?.raisedDrops() ?? [];
  const hasRaised = raised.length > 0;
  const bc = enc.bridgeCut;
  const resetCutter = () => {
    bc.cutterUid = null;
    bc.waitT = 0;
    bc.totalT = 0;
    bc.bestDist = Infinity;
    bc.swingT = -1;
  };
  if (!enc.plan.def.enemyBridge || !hasRaised || enc.bridgeDroppedByFoe) {
    enc.noPathT = 0;
    if (bc.cutterUid != null) {
      restoreSavedPost(host.foes.find(f => f.uid === bc.cutterUid));
      resetCutter();
    }
    return;
  }
  if (!heroOnFloor) return;
  const blockedMelee: Foe[] = [];
  for (const f of host.foes) {
    if (f.st === 'dead' || f.st === 'enter' || isBoss(f) || isRangedFoe(f)) continue;
    if (g.steps(f.pos.x, f.pos.z, h.pos.x, h.pos.z) < 0) blockedMelee.push(f);
  }
  if (blockedMelee.length === 0) {
    enc.noPathT = 0;
    if (bc.cutterUid != null) {
      restoreSavedPost(host.foes.find(f => f.uid === bc.cutterUid));
      resetCutter();
    }
    return;
  }
  enc.noPathT += dt;
  if (enc.noPathT < ENEMY_BRIDGE_DELAY) return;

  const drop = raised[0];
  const postFloor = g.nearestFloor(drop.post[0], drop.post[1]);
  const candidates = host.foes
    .filter(f => f.st !== 'dead' && f.st !== 'enter' && !isBoss(f))
    .map(f => ({
      f,
      uid: f.uid,
      x: f.pos.x,
      z: f.pos.z,
      ranged: isRangedFoe(f),
      onPostBank: g.steps(f.pos.x, f.pos.z, postFloor[0], postFloor[1]) >= 0,
    }));

  // Validate active cutter (must still be alive, non-entering, on post bank)
  let active = bc.cutterUid != null ? candidates.find(c => c.uid === bc.cutterUid && c.onPostBank) ?? null : null;
  if (!active && bc.cutterUid != null) {
    restoreSavedPost(host.foes.find(f => f.uid === bc.cutterUid));
    resetCutter();
  }
  if (!active) {
    let excl = new Set(bc.excludeUids);
    active = pickPostBankCutter(candidates, drop.post[0], drop.post[1], excl);
    if (!active && excl.size > 0) {
      bc.excludeUids = [];
      active = pickPostBankCutter(candidates, drop.post[0], drop.post[1]);
    }
    if (active) {
      bc.cutterUid = active.uid;
      bc.waitT = 0;
      bc.totalT = 0;
      bc.bestDist = Math.hypot(active.x - drop.post[0], active.z - drop.post[1]);
      bc.swingT = -1;
      const post = active.f.mem.post as PostTether | undefined;
      if (post?.hold) {
        post.hold = false;
        active.f.mem.savedPostHold = true;
      }
    }
  }

  if (active) {
    const cf = active.f;
    const dist = Math.hypot(cf.pos.x - drop.post[0], cf.pos.z - drop.post[1]);
    const yawToPost = Math.atan2(drop.post[0] - cf.pos.x, drop.post[1] - cf.pos.z);
    if (bc.swingT >= 0) {
      bc.swingT += dt;
      cf.mem.encSteer = { vx: 0, vz: 0, yaw: yawToPost, stop: true };
      if (bc.swingT >= ENEMY_BRIDGE_SWING_IMPACT) {
        enc.bridgeDroppedByFoe = true;
        resetCutter();
        cf.mem.encSteer = undefined;
        restoreSavedPost(cf);
        host.pieces?.releaseDrop(drop.idx);
      }
    } else if (dist <= ENEMY_BRIDGE_CUT_DIST && cf.st === 'move') {
      cf.yaw = yawToPost;
      cf.a.yaw = yawToPost;
      cf.vel.set(0, 0, 0);
      cf.mem.encSteer = { vx: 0, vz: 0, yaw: yawToPost, stop: true };
      cf.a.attack();
      bc.swingT = 0;
    } else {
      if (stepBridgeCutterPatience(bc, dist, dt)) {
        bc.excludeUids.push(cf.uid);
        restoreSavedPost(cf);
        resetCutter();
      } else if (cf.st === 'move') {
        const wd = g.way(cf.pos.x, cf.pos.z, postFloor[0], postFloor[1], cf.d.r);
        const dx = wd ? wd[0] : (drop.post[0] - cf.pos.x) / Math.max(0.01, dist);
        const dz = wd ? wd[1] : (drop.post[1] - cf.pos.z) / Math.max(0.01, dist);
        const spd = cf.d.speed * 1.05;
        cf.mem.encSteer = { vx: dx * spd, vz: dz * spd, yaw: Math.atan2(dx, dz), stop: false };
      }
    }
    return;
  }

  // 绳桩这一岸一个活着的敌人都没有：不放桥；被困近战走到桥头这一侧壕沿站住、朝她喊话
  const bx = (drop.rect.x0 + drop.rect.x1) * 0.5;
  const midZ = (drop.rect.z0 + drop.rect.z1) * 0.5;
  const nearLip: Foe[] = [];
  blockedMelee.forEach((bf, idx) => {
    const foeSouth = bf.pos.z > midZ;
    const spread = ((idx % 3) - 1) * 1.0;
    const tx = bx + spread;
    const tz = foeSouth ? drop.rect.z1 + 0.95 : drop.rect.z0 - 0.95;
    const lf = g.nearestFloor(tx, tz);
    const d = Math.hypot(bf.pos.x - lf[0], bf.pos.z - lf[1]);
    const yawToHero = Math.atan2(h.pos.x - bf.pos.x, h.pos.z - bf.pos.z);
    if (d <= 1.25) {
      bf.mem.encSteer = { vx: 0, vz: 0, yaw: yawToHero, stop: true };
      nearLip.push(bf);
    } else if (bf.st === 'move') {
      const wd = g.way(bf.pos.x, bf.pos.z, lf[0], lf[1], bf.d.r);
      const dx = wd ? wd[0] : (lf[0] - bf.pos.x) / Math.max(0.01, d);
      const dz = wd ? wd[1] : (lf[1] - bf.pos.z) / Math.max(0.01, d);
      bf.mem.encSteer = { vx: dx * bf.d.speed, vz: dz * bf.d.speed, yaw: Math.atan2(dx, dz), stop: false };
    }
  });
  bc.tauntCd -= dt;
  if (bc.tauntCd <= 0 && nearLip.length > 0) {
    host.barkFoe(nearLip[Math.floor(Math.random() * nearLip.length)]);
    bc.tauntCd = 4.2;
  }
}

/** 调试接口 __dh.encounter()：返回当前遭遇状态 */
export function encounterDebug(host: EncounterHost) {
  const enc = host.encState;
  const bridges = (host.pieces?.drops ?? []).map((d, idx) => ({
    idx, down: d.down, dropping: !d.down && d.t >= 0, post: [Number(d.post[0].toFixed(2)), Number(d.post[1].toFixed(2))],
  }));
  if (!enc) return { active: false, wave: host.wave, bridges };
  const posts = enc.plan.posts.map((p, idx) => {
    const occ = enc.postOccupants.find(o => o.postIndex === idx);
    const live = occ ? host.foes.find(f => f.uid === occ.uid && f.st !== 'dead') : undefined;
    return {
      idx, kind: p.kind, x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)),
      occupant: live ? { uid: live.uid, kind: live.kind, elite: live.elite, hold: !!(live.mem.post as PostTether | undefined)?.hold, staged: !!live.mem.staged } : null,
    };
  });
  return {
    active: true,
    wave: host.wave,
    totalWaves: host.plan?.waves.length ?? 0,
    crossTriggered: enc.crossTriggered,
    crossZ: enc.plan.crossZ != null ? Number(enc.plan.crossZ.toFixed(2)) : null,
    noPathT: Number(enc.noPathT.toFixed(2)),
    bridgeDroppedByFoe: enc.bridgeDroppedByFoe,
    bridgeCutterUid: enc.bridgeCut.cutterUid,
    bridgeSwingT: Number(enc.bridgeCut.swingT.toFixed(2)),
    revealDone: enc.reveal ? enc.reveal.done : true,
    posts,
    bridges,
  };
}
