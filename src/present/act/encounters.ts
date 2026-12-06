// Pure encounter orchestration logic (no Three.js or DOM dependencies).
// Maps without `encounter` return null from `createEncounterRuntime` so legacy spawning stays identical.
import type { EncounterDef, FixedPlan } from '../asm/roomShape';
import type { AmbushGroupPlan } from './ambushLogic';

export interface PostSpot {
  kind: 'ranged' | 'melee';
  x: number;
  z: number;
}

export interface EncounterPlan {
  def: EncounterDef;
  posts: PostSpot[];
  crossZ?: number;
  revealAt?: [number, number];
}

export interface FoeClassInfo {
  ranged: boolean;
  elite: boolean;
  boss: boolean;
  /** Optional strength score for melee priority post selection (higher = stronger; elites always outrank non-elites). */
  strength?: number;
}

export interface Wave0AssignOpts {
  /** Optional world [x, z] anchor: the melee post closest to this anchor is assigned to the strongest melee foe in wave 0. */
  priorityMeleeNear?: readonly [number, number];
  /** Optional world [x, z] anchor: sort melee posts by distance to this anchor so key showcase posts fill first. */
  sortMeleeNear?: readonly [number, number];
  /** Optional per-post fixed facing yaw override (radians). */
  postYaw?: (p: PostSpot) => number | undefined;
  /** Optional per-post crouched idle flag (e.g. shoveling grain at pit edge). */
  postCrouch?: (p: PostSpot) => boolean;
}

export type FoeClassifier = (rawKind: string) => FoeClassInfo;

export interface PostTether {
  x: number;
  z: number;
  maxDist: number;
  hold: boolean;
}

export interface StagedSpawn {
  waveIndex: number;
  rawKind: string;
  postIndex: number;
  postKind: 'ranged' | 'melee';
  x: number;
  z: number;
  yaw: number;
  crouch?: boolean;
  tether?: PostTether;
}

export interface Wave0Assignment {
  wave: string[];
  staged: StagedSpawn[];
  overflow: Array<{ waveIndex: number; rawKind: string }>;
}

export interface RevealState {
  fromX: number;
  fromZ: number;
  t: number;
  hold: number;
  dur: number;
  done: boolean;
}

export interface PostOccupant {
  postIndex: number;
  kind: 'ranged' | 'melee';
  x: number;
  z: number;
  rawKind: string;
  uid: number;
}

export interface BridgeCutCandidate {
  uid: number;
  x: number;
  z: number;
  ranged: boolean;
  onPostBank: boolean;
}

export interface BridgeCutState {
  cutterUid: number | null;
  waitT: number;
  totalT: number;
  bestDist: number;
  swingT: number;
  excludeUids: number[];
  tauntCd: number;
}

export interface EncounterRuntime {
  plan: EncounterPlan;
  stagedWave0: boolean;
  wave0Woken: boolean;
  crossTriggered: boolean;
  triggeredWaves: Set<number>;
  overflowWave0: Array<{ waveIndex: number; rawKind: string }>;
  noPathT: number;
  bridgeDroppedByFoe: boolean;
  beaconFlared?: boolean;
  bridgeCut: BridgeCutState;
  postOccupants: PostOccupant[];
  reveal: RevealState | null;
  ambushPlan?: AmbushGroupPlan;
}

export const RANGED_POST_MAX_DIST = 1.2;
export const RANGED_RELEASE_DIST = 6.0;
export const ENEMY_BRIDGE_DELAY = 2.5;
export const ENEMY_BRIDGE_SWING_DIST = 6.0;
export const ENEMY_BRIDGE_CUT_DIST = 1.6;
export const ENEMY_BRIDGE_CUT_TIMEOUT = 6.0;
export const ENEMY_BRIDGE_CUT_MAX_TOTAL = 14.0;
export const ENEMY_BRIDGE_PROGRESS_DIST = 0.3;
export const ENEMY_BRIDGE_SWING_IMPACT = 0.26;

/** 室内门洞进场：同一扇门最多并排 2 人、后续排队间隔 0.35 s */
export const INDOOR_DOOR_MAX_ABREAST = 2;
export const INDOOR_DOOR_QUEUE_GAP = 0.35;
export const INDOOR_DOOR_LANE_OFFSETS = [-0.52, 0.52] as const;

export interface IndoorDoorQueueState {
  nextAvail: Record<string, [number, number]>;
  counts: Record<string, number>;
}

export interface IndoorDoorSlot {
  lane: 0 | 1;
  lateralOffset: number;
  delay: number;
  startTime: number;
  rank: number;
}

/** Extract an EncounterPlan from a room's FixedPlan, or null for legacy rooms without `encounter`. */
export function encounterPlanOf(fixed?: FixedPlan | null): EncounterPlan | null {
  if (!fixed?.encounter) return null;
  return {
    def: fixed.encounter.def,
    posts: (fixed.posts ?? []).map(p => ({ ...p })),
    crossZ: fixed.encounter.crossZ,
    revealAt: fixed.encounter.revealAt ? [fixed.encounter.revealAt[0], fixed.encounter.revealAt[1]] : undefined,
  };
}

/** Create runtime state for an authored encounter, or null if the map has no `encounter` field. */
export function createEncounterRuntime(fixed?: FixedPlan | null): EncounterRuntime | null {
  const plan = encounterPlanOf(fixed);
  if (!plan) return null;
  return {
    plan,
    stagedWave0: false,
    wave0Woken: false,
    crossTriggered: false,
    triggeredWaves: new Set<number>([0]),
    overflowWave0: [],
    noPathT: 0,
    bridgeDroppedByFoe: false,
    bridgeCut: { cutterUid: null, waitT: 0, totalT: 0, bestDist: Infinity, swingT: -1, excludeUids: [], tauntCd: 0.6 },
    postOccupants: [],
    reveal: null,
  };
}

/** Ensure wave 1 has at least `need.n` ranged foes by replacing the trailing non-elite melee entries
 *  with `need.kind`, preserving total count and always keeping at least 2 melee foes. */
export function supplementWaveRanged(
  wave: readonly string[],
  need: EncounterDef['needRanged'] | undefined,
  classify: FoeClassifier,
): string[] {
  const out = wave.slice();
  if (!need || need.n <= 0 || !out.length) return out;

  let rangedCount = 0;
  let meleeCount = 0;
  for (const k of out) {
    const c = classify(k);
    if (c.boss) continue;
    if (c.ranged) rangedCount++;
    else meleeCount++;
  }

  while (rangedCount < need.n && meleeCount > 2) {
    let swapIdx = -1;
    for (let i = out.length - 1; i >= 0; i--) {
      const c = classify(out[i]);
      if (!c.ranged && !c.elite && !c.boss) {
        swapIdx = i;
        break;
      }
    }
    if (swapIdx < 0) break;
    out[swapIdx] = need.kind;
    rangedCount++;
    meleeCount--;
  }
  return out;
}

const MELEE_YAW_OFFSETS = [-0.62, 0.78, -1.28, 1.32, 0.28, -0.25];

/** Assign wave 0 entries to authored 'a' (ranged) and 'm' (melee) posts.
 *  Ranged posts closest to `crossZ` fill first; melee posts get varied camp facing angles.
 *  When `opts.priorityMeleeNear` is provided, the melee post closest to that anchor is reserved for the strongest melee foe. */
export function assignWave0Posts(
  rawWave: readonly string[],
  plan: EncounterPlan,
  enterAt: readonly [number, number],
  classify: FoeClassifier,
  opts?: Wave0AssignOpts,
): Wave0Assignment {
  const wave = supplementWaveRanged(rawWave, plan.def.needRanged, classify);
  const refZ = plan.crossZ ?? enterAt[1];

  const indexedPosts = plan.posts.map((p, idx) => ({ ...p, postIndex: idx }));
  const rangedPosts = indexedPosts
    .filter(p => p.kind === 'ranged')
    .sort((a, b) => Math.abs(a.z - refZ) - Math.abs(b.z - refZ) || Math.abs(a.x - enterAt[0]) - Math.abs(b.x - enterAt[0]));
  const meleePosts = indexedPosts.filter(p => p.kind === 'melee');

  const campCx = meleePosts.length ? meleePosts.reduce((s, p) => s + p.x, 0) / meleePosts.length : enterAt[0];
  const campCz = meleePosts.length ? meleePosts.reduce((s, p) => s + p.z, 0) / meleePosts.length : enterAt[1] - 4;

  // Optional priority melee post (e.g. strongest melee / elite guarding the flood sluice wheel)
  let priorityWaveIdx = -1;
  let priorityPostSlot = -1;
  if (opts?.priorityMeleeNear && meleePosts.length > 0) {
    const [ax, az] = opts.priorityMeleeNear;
    let bestD = Infinity;
    for (let mi = 0; mi < meleePosts.length; mi++) {
      const d = Math.hypot(meleePosts[mi].x - ax, meleePosts[mi].z - az);
      if (d < bestD) { bestD = d; priorityPostSlot = mi; }
    }
    let bestElite = -1;
    let bestStr = -Infinity;
    for (let i = 0; i < wave.length; i++) {
      const c = classify(wave[i]);
      if (c.boss || (c.ranged && !c.elite)) continue;
      const el = c.elite ? (c.ranged ? 1 : 2) : 0;
      const st = c.strength ?? 0;
      if (el > bestElite || (el === bestElite && st > bestStr)) {
        bestElite = el;
        bestStr = st;
        priorityWaveIdx = i;
      }
    }
  }
  const orderedMeleeSlots = priorityPostSlot >= 0
    ? meleePosts.map((_, idx) => idx).filter(idx => idx !== priorityPostSlot)
    : meleePosts.map((_, idx) => idx);
  if (opts?.sortMeleeNear) {
    const [sx, sz] = opts.sortMeleeNear;
    orderedMeleeSlots.sort((a, b) =>
      Math.hypot(meleePosts[a].x - sx, meleePosts[a].z - sz) - Math.hypot(meleePosts[b].x - sx, meleePosts[b].z - sz),
    );
  }

  let rCursor = 0;
  let mCursor = 0;
  const staged: StagedSpawn[] = [];
  const overflow: Array<{ waveIndex: number; rawKind: string }> = [];

  for (let i = 0; i < wave.length; i++) {
    const rawKind = wave[i];
    const c = classify(rawKind);
    if (c.boss) {
      overflow.push({ waveIndex: i, rawKind });
      continue;
    }
    if (i === priorityWaveIdx && priorityPostSlot >= 0) {
      const p = meleePosts[priorityPostSlot];
      const baseYaw = Math.hypot(campCx - p.x, campCz - p.z) > 0.3
        ? Math.atan2(campCx - p.x, campCz - p.z)
        : Math.atan2(enterAt[0] - p.x, enterAt[1] - p.z);
      const yaw = baseYaw + MELEE_YAW_OFFSETS[priorityPostSlot % MELEE_YAW_OFFSETS.length];
      staged.push({
        waveIndex: i,
        rawKind,
        postIndex: p.postIndex,
        postKind: 'melee',
        x: p.x,
        z: p.z,
        yaw,
      });
    } else if (c.ranged && rCursor < rangedPosts.length) {
      const p = rangedPosts[rCursor++];
      const yaw = Math.atan2(enterAt[0] - p.x, enterAt[1] - p.z);
      staged.push({
        waveIndex: i,
        rawKind,
        postIndex: p.postIndex,
        postKind: 'ranged',
        x: p.x,
        z: p.z,
        yaw,
        tether: { x: p.x, z: p.z, maxDist: RANGED_POST_MAX_DIST, hold: true },
      });
    } else if (!c.ranged && mCursor < orderedMeleeSlots.length) {
      const slotIdx = orderedMeleeSlots[mCursor++];
      const p = meleePosts[slotIdx];
      const baseYaw = Math.hypot(campCx - p.x, campCz - p.z) > 0.3
        ? Math.atan2(campCx - p.x, campCz - p.z)
        : Math.atan2(enterAt[0] - p.x, enterAt[1] - p.z);
      const customYaw = opts?.postYaw?.(p);
      const yaw = customYaw !== undefined ? customYaw : baseYaw + MELEE_YAW_OFFSETS[slotIdx % MELEE_YAW_OFFSETS.length];
      const crouch = opts?.postCrouch?.(p) ?? false;
      staged.push({
        waveIndex: i,
        rawKind,
        postIndex: p.postIndex,
        postKind: 'melee',
        x: p.x,
        z: p.z,
        yaw,
        ...(crouch ? { crouch: true } : {}),
      });
    } else {
      overflow.push({ waveIndex: i, rawKind });
    }
  }

  return { wave, staged, overflow };
}

/** Whether a post-holding ranged foe should release its tether and resume free movement. */
export function shouldReleasePost(
  tether: PostTether,
  foeX: number,
  foeZ: number,
  heroX: number,
  heroZ: number,
  connected: boolean,
  meleeHit: boolean,
): boolean {
  if (!tether.hold) return true;
  if (meleeHit) return true;
  if (connected && Math.hypot(heroX - foeX, heroZ - foeZ) <= RANGED_RELEASE_DIST) return true;
  return false;
}

/** Desired movement vector for a ranged foe currently holding its post (returns zero when settled on post). */
export function postHoldSteer(x: number, z: number, tether: PostTether): { dx: number; dz: number; active: boolean } {
  if (!tether.hold) return { dx: 0, dz: 0, active: false };
  const rx = tether.x - x;
  const rz = tether.z - z;
  const dist = Math.hypot(rx, rz);
  if (dist > tether.maxDist * 0.72) {
    return { dx: rx / dist, dz: rz / dist, active: true };
  }
  return { dx: 0, dz: 0, active: true };
}

/** Clamp a walking post-holding ranged foe to stay within `tether.maxDist` of its assigned post. */
export function clampToPost(x: number, z: number, tether: PostTether): { x: number; z: number; clamped: boolean } {
  if (!tether.hold) return { x, z, clamped: false };
  const dx = x - tether.x;
  const dz = z - tether.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= tether.maxDist || dist < 1e-6) return { x, z, clamped: false };
  const s = tether.maxDist / dist;
  return { x: tether.x + dx * s, z: tether.z + dz * s, clamped: true };
}

/** Check whether hero has crossed `crossZ` for the first time and should immediately trigger the next wave. */
export function checkCrossLine(
  rt: EncounterRuntime,
  currentWave: number,
  totalWaves: number,
  heroZ: number,
  heroOnGround: boolean,
  heroOnFloor: boolean,
): { trigger: boolean; nextWave: number } {
  if (rt.crossTriggered || rt.plan.crossZ == null || !heroOnGround || !heroOnFloor) {
    return { trigger: false, nextWave: -1 };
  }
  if (heroZ > rt.plan.crossZ) return { trigger: false, nextWave: -1 };
  rt.crossTriggered = true;
  const nextWave = currentWave + 1;
  if (nextWave < totalWaves && !rt.triggeredWaves.has(nextWave)) {
    rt.triggeredWaves.add(nextWave);
    return { trigger: true, nextWave };
  }
  return { trigger: false, nextWave: -1 };
}

/** Advance the enemy-bridge timer; returns true once blocked melee foes have had no path for >= 2.5 s. */
export function stepEnemyBridge(
  rt: EncounterRuntime,
  dt: number,
  hasRaisedDrop: boolean,
  anyMeleeBlocked: boolean,
  heroOnFloor: boolean,
): boolean {
  if (!rt.plan.def.enemyBridge || !hasRaisedDrop || rt.bridgeDroppedByFoe) {
    rt.noPathT = 0;
    return false;
  }
  if (!heroOnFloor) return false;
  if (!anyMeleeBlocked) {
    rt.noPathT = 0;
    return false;
  }
  rt.noPathT += dt;
  if (rt.noPathT >= ENEMY_BRIDGE_DELAY) {
    rt.bridgeDroppedByFoe = true;
    return true;
  }
  return false;
}

/** Advance bridge-cutter patience timers.
 *  6 s is a stall-patience timer: every >= 0.3 m reduction in distance to the rope post resets `waitT` to 0.
 *  A 14 s hard cap on `totalT` still replaces an overly slow cutter as a fallback. */
export function stepBridgeCutterPatience(
  bc: Pick<BridgeCutState, 'waitT' | 'totalT' | 'bestDist'>,
  distToPost: number,
  dt: number,
): boolean {
  const step = Math.max(0, dt);
  if (!Number.isFinite(bc.bestDist)) {
    bc.bestDist = distToPost;
    bc.waitT = 0;
  } else if (distToPost <= bc.bestDist - ENEMY_BRIDGE_PROGRESS_DIST) {
    bc.bestDist = distToPost;
    bc.waitT = 0;
  } else {
    bc.waitT += step;
  }
  bc.totalT += step;
  return bc.waitT >= ENEMY_BRIDGE_CUT_TIMEOUT || bc.totalT >= ENEMY_BRIDGE_CUT_MAX_TOTAL;
}

/** Pick the closest alive foe standing on the rope post's own bank to walk over and cut the rope.
 *  Prefers melee foes on that bank; falls back to ranged foes on that bank if no melee is there;
 *  returns null when no alive foe is on the post's bank (trapped foes on the opposite bank NEVER count). */
export function pickPostBankCutter<T extends BridgeCutCandidate>(
  candidates: readonly T[],
  postX: number,
  postZ: number,
  excludeUids?: ReadonlySet<number>,
): T | null {
  let bestMelee: T | null = null;
  let bestMeleeD = Infinity;
  let bestRanged: T | null = null;
  let bestRangedD = Infinity;
  for (const c of candidates) {
    if (!c.onPostBank || excludeUids?.has(c.uid)) continue;
    const d = Math.hypot(c.x - postX, c.z - postZ);
    if (!c.ranged) {
      if (d < bestMeleeD) { bestMeleeD = d; bestMelee = c; }
    } else if (d < bestRangedD) {
      bestRangedD = d; bestRanged = c;
    }
  }
  return bestMelee ?? bestRanged;
}

/** Pick the closest alive melee foe to a rope post to swing at it (only swings if within `maxSwingDist`). */
export function pickBridgeCutter<T extends { x: number; z: number }>(
  meleeFoes: readonly T[],
  postX: number,
  postZ: number,
  maxSwingDist = ENEMY_BRIDGE_SWING_DIST,
): { foe: T; dist: number; shouldSwing: boolean } | null {
  let best: T | null = null;
  let bd = Infinity;
  for (const f of meleeFoes) {
    const d = Math.hypot(f.x - postX, f.z - postZ);
    if (d < bd) {
      bd = d;
      best = f;
    }
  }
  if (!best) return null;
  return { foe: best, dist: bd, shouldSwing: bd <= maxSwingDist };
}

/** Create opening reveal camera state (hold briefly on target cell, then smoothly ease back to hero). */
export function createRevealState(fromX: number, fromZ: number, hold = 0.22, dur = 0.96): RevealState {
  return { fromX, fromZ, t: 0, hold, dur, done: false };
}

/** Advance opening reveal camera; smoothly interpolates from reveal target to normal camera target with zero jump. */
export function stepRevealCam(
  reveal: RevealState,
  dt: number,
  targetX: number,
  targetZ: number,
): { x: number; z: number; done: boolean } {
  reveal.t += Math.max(0, dt);
  if (reveal.t <= reveal.hold) {
    return { x: reveal.fromX, z: reveal.fromZ, done: false };
  }
  const span = Math.max(0.01, reveal.dur - reveal.hold);
  const u = Math.min(1, (reveal.t - reveal.hold) / span);
  const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  if (u >= 1) reveal.done = true;
  return {
    x: reveal.fromX + (targetX - reveal.fromX) * e,
    z: reveal.fromZ + (targetZ - reveal.fromZ) * e,
    done: reveal.done,
  };
}

/** Pick which perimeter side wave 2+ enters from when `encounter.from` is configured. */
export function pickEncounterEntrySide(
  from: EncounterDef['from'] | undefined,
  idx: number,
  wave: number,
): 'back' | 'left' | 'right' | null {
  if (!from || !from.length) return null;
  return from[(idx + wave) % from.length];
}

/** 创建室内门洞排队状态（按门记录两条并排车道的下次可进场时间） */
export function createIndoorDoorQueue(): IndoorDoorQueueState {
  return { nextAvail: {}, counts: {} };
}

/** 室内图挑进场门洞：优先按 encounter.from 轮流挑存在的出口，无 from 则轮用全部出口 */
export function pickIndoorDoorSide(
  exits: readonly { side: 'back' | 'left' | 'right' }[],
  from: EncounterDef['from'] | undefined,
  idx: number,
  wave: number,
): 'back' | 'left' | 'right' | null {
  if (!exits.length) return null;
  const valid = new Set(exits.map(e => e.side));
  const pool = from?.length ? from.filter(s => valid.has(s)) : [];
  const list = pool.length ? pool : exits.map(e => e.side);
  const offset = Math.max(0, wave - 1);
  return list[(idx + offset) % list.length];
}

/** 为室内门洞分配一个进场槽位：同门最多并排 2 人（lane 0/1），同车道后续至少间隔 0.35 s */
export function reserveIndoorDoorSlot(
  queue: IndoorDoorQueueState,
  side: string,
  now: number,
): IndoorDoorSlot {
  let avail = queue.nextAvail[side];
  if (!avail) {
    avail = [0, 0];
    queue.nextAvail[side] = avail;
  }
  const lane: 0 | 1 = avail[0] <= avail[1] ? 0 : 1;
  const startTime = Math.max(now, avail[lane]);
  const delay = Math.max(0, startTime - now);
  avail[lane] = startTime + INDOOR_DOOR_QUEUE_GAP;
  const rank = queue.counts[side] ?? 0;
  queue.counts[side] = rank + 1;
  return {
    lane,
    lateralOffset: INDOOR_DOOR_LANE_OFFSETS[lane],
    delay,
    startTime,
    rank,
  };
}
