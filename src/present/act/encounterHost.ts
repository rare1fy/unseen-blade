// Encounter host orchestration extracted from show.ts so show.ts only keeps thin hooks.
import * as THREE from 'three';
import { V3, R } from '../engine/world';
import { PLAY } from '../scenes/props';
import { styleOf, wallHOf, type ArenaPlan } from '../asm/arena';
import { FloorGrid, FLOOR } from '../asm/roomShape';
import { Solids } from './solids';
import { RoomPieces } from './puzzles';
import { camSouthLimit } from './camBounds';
import { Hero } from './hero';
import { spawnFoe, EDEFS, isBoss, isRangedFoe, type Foe } from './enemy';
import { kindOr, type RoomPlan } from './run';
import {
  createEncounterRuntime, supplementWaveRanged, assignWave0Posts, shouldReleasePost,
  checkCrossLine, stepEnemyBridge, pickBridgeCutter, createRevealState,
  pickEncounterEntrySide, type EncounterRuntime, type PostTether,
} from './encounters';

export interface EncounterEntryWay {
  from: THREE.Vector3;
  crest: THREE.Vector3;
  land: THREE.Vector3;
  to: THREE.Vector3;
  wall: number;
}

export interface EncounterEntryResult {
  way: EncounterEntryWay;
  rush?: boolean;
  rushDur?: number;
  landPos?: THREE.Vector3;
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
  readonly arena: ArenaPlan | null;
  readonly cam: THREE.Vector3;
  entryFromGuaranteed: (
    p: THREE.Vector3,
    hp: THREE.Vector3,
    i: number,
    zb: { x0: number; x1: number; z0: number; z1: number } | null,
    sz: number,
  ) => EncounterEntryWay;
  scheduleWaveBarks: (count: number) => void;
  drainWaveQueue: (dt: number) => void;
  showWaveBanner: (waveIndex: number) => void;
  snapRevealCam: () => void;
}

export function classifyWaveKind(rawKind: string) {
  const ko = kindOr(rawKind);
  const d = EDEFS[ko.kind];
  return { ranged: isRangedFoe({ kind: ko.kind, role: d.role }), elite: ko.elite, boss: !!d.boss };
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
  const w0 = supplementWaveRanged(host.plan.waves[0], host.encState.plan.def.needRanged, classifyWaveKind);
  const waves = host.plan.waves.map((w, idx) => (idx === 0 ? w0 : w));
  host.plan = { ...host.plan, waves };
}

/** 遭遇编排：在揭开画面第一帧把第一波远程/近战摆上岗位与营地，并初始化开场揭示镜头 */
export function stageEncounterWave0(host: EncounterHost) {
  const enc = host.encState;
  if (!enc || !host.plan?.waves?.[0] || !host.hero || !host.grid) return;
  const hp = host.hero.pos;
  const assign = assignWave0Posts(host.plan.waves[0], enc.plan, [hp.x, hp.z], classifyWaveKind);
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
    if (s.tether) f.mem.post = { ...s.tether };
    host.foes.push(f);
    enc.postOccupants.push({ postIndex: s.postIndex, kind: s.postKind, x: s.x, z: s.z, rawKind: s.rawKind, uid: f.uid });
  }
  enc.stagedWave0 = true;
  // 开场揭示镜头（序章 / 演出 / heardWalk 时不做）
  if (enc.plan.revealAt && !host.prologue && !host.heardWalk && !host.timelineOn && !host.dialogueOn) {
    const xc = (PLAY.x0 + PLAY.x1) / 2, xr = (PLAY.x1 - PLAY.x0) / 2 - 2.7;
    const rx = Math.max(xc - xr, Math.min(xc + xr, enc.plan.revealAt[0]));
    const rz = Math.max(PLAY.z0 + 2.0, Math.min(camSouthLimit(host.grid, PLAY.z1, hp.z), enc.plan.revealAt[1]));
    enc.reveal = createRevealState(rx, rz);
    host.cam.set(rx, 0, rz);
    host.snapRevealCam();
  }
}

/** 遭遇编排：开打瞬间唤醒在场第一波，只为未分到岗位的溢出兵走老办法入场 */
export function wakeEncounterWave0(host: EncounterHost) {
  const enc = host.encState;
  if (!enc) return;
  enc.wave0Woken = true;
  const gen = ++host.waveGen;
  host.waveQueue = [];
  host.waveDrainT = 0;
  host.wavePending = 0;
  for (const f of host.foes) {
    if (f.mem.staged) {
      f.mem.staged = false;
      f.st = 'move';
      f.inv = 0;
      f.cd = R(0.35, 0.9);
    }
  }
  const total = host.plan?.waves?.[0]?.length ?? host.foes.length;
  host.scheduleWaveBarks(total);
  if (enc.overflowWave0.length) {
    host.wavePending += enc.overflowWave0.length;
    for (const ov of enc.overflowWave0) host.waveQueue.push({ k: ov.rawKind, idx: ov.waveIndex, gen });
    host.drainWaveQueue(0);
  }
}

/** 遭遇编排：为第二波起按 from/rush 选出口冲入，或将第一波溢出敌人限在主角所在一岸 */
export function encounterEntry(
  host: EncounterHost,
  p: THREE.Vector3,
  hp: THREE.Vector3,
  i: number,
): EncounterEntryResult | null {
  const enc = host.encState, g = host.grid, fx = host.arena?.shape?.fixed;
  if (!enc || !g || !fx) return null;
  if (host.wave === 0 && enc.plan.crossZ != null) {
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
    return { way: host.entryFromGuaranteed(lp, hp, i, bankBox, -1), landPos: lp };
  }
  if (host.wave < 1) return null;
  const side = pickEncounterEntrySide(enc.plan.def.from, i, host.wave);
  if (!side && !enc.plan.def.rush) return null;
  const ex = side ? fx.exits.find(e => e.side === side) : fx.exits[i % Math.max(1, fx.exits.length)];
  if (ex && enc.plan.def.rush) {
    const nx = ex.side === 'left' ? 1 : ex.side === 'right' ? -1 : 0;
    const nz = ex.side === 'back' ? 1 : 0;
    const sx = -nz, sz = nx;
    const fan = ((i % 3) - 1) * 1.1;
    const from = V3(ex.x - nx * 1.4, 0, ex.z - nz * 1.4);
    let tx = ex.x + nx * (3.2 + (i % 3) * 0.65) + sx * fan;
    let tz = ex.z + nz * (3.2 + (i % 3) * 0.65) + sz * fan;
    if (g.at(tx, tz) !== FLOOR || !host.solids.free(tx, tz, 0.5, 0.3)) {
      const nf = g.nearestFloor(ex.x + nx * 2.4, ex.z + nz * 2.4);
      tx = nf[0]; tz = nf[1];
    }
    const to = V3(tx, g.groundAt(tx, tz), tz);
    const dist = Math.max(1.4, from.distanceTo(to));
    return {
      way: { from, crest: from.clone(), land: to.clone(), to, wall: 0 },
      rush: true,
      rushDur: Math.max(0.65, Math.min(1.35, dist / 5.2)),
      landPos: to,
    };
  }
  if (side) {
    const nx = side === 'left' ? 1 : side === 'right' ? -1 : 0;
    const nz = side === 'back' ? 1 : 0;
    const exX = side === 'left' ? PLAY.x0 : side === 'right' ? PLAY.x1 : p.x;
    const exZ = side === 'back' ? PLAY.z0 : p.z;
    const nf = g.nearestFloor(exX + nx * 2.4, exZ + nz * 2.4);
    const to = V3(nf[0], g.groundAt(nf[0], nf[1]), nf[1]);
    const crest = V3(exX, 0, exZ);
    const from = V3(exX - nx * 0.9, 0, exZ - nz * 0.9);
    return { way: { from, crest, land: to.clone(), to, wall: wallHOf(styleOf(host.locale)) + 0.18 }, landPos: to };
  }
  return null;
}

/** 遭遇编排：每帧检查远程脱岗、越线触发下一波、敌人断绳放桥 */
export function encounterStep(host: EncounterHost, dt: number) {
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
      host.scheduleWaveBarks(kinds.length);
      const gen = host.waveGen;
      host.wavePending += kinds.length;
      kinds.forEach((k, idx) => host.waveQueue.push({ k, idx, gen }));
      host.drainWaveQueue(0);
    }
  }
  // 3. 敌人断绳放桥：有未放下的吊桥且活着的近战找不到路超过 2.5s
  const raised = host.pieces?.raisedDrops() ?? [];
  const hasRaised = raised.length > 0;
  const blockedMelee: Array<{ f: Foe; x: number; z: number }> = [];
  if (enc.plan.def.enemyBridge && hasRaised && !enc.bridgeDroppedByFoe) {
    for (const f of host.foes) {
      if (f.st === 'dead' || f.st === 'enter' || isBoss(f) || isRangedFoe(f)) continue;
      if (g.steps(f.pos.x, f.pos.z, h.pos.x, h.pos.z) < 0) {
        blockedMelee.push({ f, x: f.pos.x, z: f.pos.z });
      }
    }
    // 在等待 2.5s 期间，让离绳桩最近的被困近战自然走向绳桩
    if (blockedMelee.length > 0 && heroOnFloor) {
      const drop = raised[0];
      const near = pickBridgeCutter(blockedMelee, drop.post[0], drop.post[1]);
      if (near && near.dist > 1.8 && near.foe.f.st === 'move') {
        const bf = near.foe.f;
        const wd = g.way(bf.pos.x, bf.pos.z, drop.post[0], drop.post[1], bf.d.r);
        const dx = wd ? wd[0] : (drop.post[0] - bf.pos.x) / Math.max(0.01, near.dist);
        const dz = wd ? wd[1] : (drop.post[1] - bf.pos.z) / Math.max(0.01, near.dist);
        bf.vel.set(dx * bf.d.speed, 0, dz * bf.d.speed);
        bf.yaw = Math.atan2(dx, dz);
        bf.a.yaw = bf.yaw;
        bf.a.setRunning(true, bf.d.speed, bf.yaw, bf.vel);
      }
    }
  }
  if (stepEnemyBridge(enc, dt, hasRaised, blockedMelee.length > 0, heroOnFloor) && raised.length && host.pieces) {
    const drop = raised[0];
    const cutter = pickBridgeCutter(blockedMelee, drop.post[0], drop.post[1]);
    if (cutter?.shouldSwing) {
      const cf = cutter.foe.f;
      cf.yaw = Math.atan2(drop.post[0] - cf.pos.x, drop.post[1] - cf.pos.z);
      cf.a.yaw = cf.yaw;
      cf.a.attack();
    }
    host.pieces.releaseDrop(drop.idx);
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
    revealDone: enc.reveal ? enc.reveal.done : true,
    posts,
    bridges,
  };
}
