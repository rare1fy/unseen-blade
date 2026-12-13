// 局内断点存档（哈迪斯式房间级自动存档）：
// 每次进入新房间、清场领完奖励开门、商铺/歇脚/遗卷交互后、点击「存盘回主画面」或切后台时自动写入本机；
// 战败结算、五关通关、主动回据点放弃或开新档时自动清除。
import { profileStorage } from '../../platform/crazygames';
import { endStoryPreview, previewProfile } from './storyPreview';
import { isSteamEdition } from '../../platform/edition';
import { steamCloudDelete, steamCloudWrite } from '../../platform/steam';
import type { ShapeId } from '../asm/roomShape';
import { migrateOwnedBoons, type Archetype, type Perks } from './boons';
import { migrateMoves } from './manuals';
import type { GeneralBlessingId } from './generalEvents';
import type { RunMods } from './meta';
import { isBossKind, kindOr, roomExitCount, wavesFor, type BagRewardKind, type RoomPlan, type RoomType } from './run';
import { chapterRoom } from './campaign';
import type { ShopSpecial } from './stations';
import { regionsFor } from './regions';
import type { RouteId } from './regionDef';
import { canStartRun, type RunMode } from './chapters';
import type { Profile } from './profile';
import { language, msg, t } from './i18n';

export const RUN_SAVE_KEY = 'ub.run.v1';
const NORTH_BUFFS = ['xuhuang', 'huatuo', 'zhangliao', 'xiahoudun'] as const;
type NorthBuff = typeof NORTH_BUFFS[number];
const REWARD_KINDS = new Set<BagRewardKind>(['boon', 'coins', 'maxHp', 'meta', 'heal']);

export interface RunSave {
  v: 1;
  at: number;
  /** Dual-route id ('south' 讨债旧道 / 'north' 北出官道); defaults to 'south' for legacy saves */
  route?: RouteId;
  /** Story departures can pursue from any chapter. A dedicated gauntlet always starts at zero. */
  mode?: RunMode;
  /** Pre-pursuit gauntlets always started at zero. Chapters start at the saved region. */
  startRegion?: number;
  /** B1: number of chapters pressed on past `startRegion` (each +1 raises boon cap by +2 and streak bonus by +25%) */
  chaseDepth?: number;
  /** B1: guaranteed base haul locked from already-cleared chapters in this run (protected at 75% on death) */
  clearedFloorIron?: number;
  clearedFloorHerb?: number;
  /** B1: first-clear chapter bonuses already earned during this run (100% protected on death) */
  clearedFirstIron?: number;
  clearedFirstHerb?: number;
  region: number;
  room: number;
  locale: string;
  plan: RoomPlan;
  nextRooms: RoomPlan[];
  /** Remaining draws include duplicates. An empty bag refills on the next draw. */
  rewardBag?: BagRewardKind[];
  northBuffs?: NorthBuff[];
  /** Distinct from possession of the Hua Tuo buff, as the antidote can only save her once. */
  huatuoPoisonSave?: boolean;
  /** true when this room is already cleared (doors open, combat reward already granted) */
  cleared: boolean;
  /** A fight can restart during the reward menu. The profile has already received this room's permanent gains. */
  roomProgressPaid?: boolean;
  /** Completed phase change for this boss-room entry only. Never inherited by a new expedition. */
  bossShiftSeen?: string;
  /** calm-room shop special ware id (keeps the same 4th item across resume) */
  shopSpecial?: ShopSpecial | null;
  /** station ids already spent in this calm room (prevents double-claiming scroll/rest/shop items) */
  spentStations?: string[];
  treasureRoll?: number;
  claimedChests?: number[];
  /** Positions of smashed pots in this cleared room, including empty pots. */
  brokenPots?: [number, number][];
  /** drawn room map id & seed so layout stays consistent on resume */
  mapId?: string | null;
  roomSeed?: number | null;
  // Hero & build state
  hp: number;
  maxHp: number;
  qi: number;
  intent: number;
  intentVal: number;
  coins: number;
  perks: Perks;
  // Run counters & flags
  kills: number;
  eliteKills: number;
  bosses: number;
  bossKilled: boolean;
  defy: number;
  usedRevive: boolean;
  wine: boolean;
  ksShield: number;
  fragileShield?: number;
  wardShield?: number;
  ksRevenge: boolean;
  divineSchoolRun: Archetype | null;
  visited: RoomType[];
  maps: string[];
  shapes: ShapeId[];
  usedPoolBosses: string[];
  genBlessings: GeneralBlessingId[];
  baseFoe: { hp: number; dmg: number; aggression: number; calm: number; attackers: number };
  mods: RunMods;
  startManualDone?: boolean;
}

const VALID_TYPES = new Set<RoomType>(['fight', 'elite', 'shop', 'rest', 'boon', 'event', 'boss']);

function isValidPlan(p: unknown): p is RoomPlan {
  if (!p || typeof p !== 'object') return false;
  const o = p as Partial<RoomPlan>;
  return typeof o.type === 'string' && VALID_TYPES.has(o.type as RoomType)
    && typeof o.locale === 'string' && o.locale.length > 0
    && Array.isArray(o.waves) && o.waves.every(w => Array.isArray(w) && w.every(k => typeof k === 'string'));
}

/** Only nested plans used mapId in older saves. The top-level mapId denotes the loaded stage. */
function readPlan({ map, mapId, ...plan }: RoomPlan & { mapId?: unknown }): RoomPlan {
  const id = typeof map === 'string' && map ? map : mapId;
  return typeof id === 'string' && id ? { ...plan, map: id } : plan;
}

/** Parse and validate a stored RunSave; returns null if missing or corrupted so continueGame always falls back safely. */
export function loadRunSave(): RunSave | null {
  try {
    const raw = profileStorage.getItem(RUN_SAVE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<RunSave>;
    if (!d || d.v !== 1) return null;
    const route: RouteId = d.route === 'north' ? 'north' : 'south';
    if (typeof d.region !== 'number' || !Number.isInteger(d.region) || d.region < 0 || d.region >= regionsFor(route).length) return null;
    if (typeof d.room !== 'number' || !Number.isInteger(d.room) || d.room < 0) return null;
    if (!isValidPlan(d.plan)) return null;
    const bossRoom = regionsFor(route)[d.region].rooms;
    const boss = d.plan.type === 'boss';
    const cleared = d.cleared === true;
    // Before chapter mode, south had seven pre-boss rooms and north had five.
    // Keep the old encounter, aligning its exit with the current seven-room chapter.
    const room = d.mode == null ? (boss ? bossRoom : Math.min(d.room, bossRoom - 1)) : d.room;
    if (room > bossRoom || (room === bossRoom) !== boss) return null;
    if (boss && cleared && d.region === regionsFor(route).length - 1) return null;
    const mode = d.mode === 'gauntlet' ? 'gauntlet' : 'chapter';
    const startRegion = typeof d.startRegion === 'number' && Number.isInteger(d.startRegion) && d.startRegion >= 0
      ? Math.min(d.region, d.startRegion) : mode === 'gauntlet' && d.startRegion == null ? 0 : d.region;
    // On a cleared boss checkpoint the next chapter's slot increase has already been awarded.
    const chaseDepth = d.region - startRegion + (boss && cleared ? 1 : 0);
    if (typeof d.maxHp !== 'number' || !Number.isFinite(d.maxHp) || d.maxHp <= 0) return null;
    if (typeof d.hp !== 'number' || !Number.isFinite(d.hp) || d.hp <= 0) return null;
    if (!d.perks || typeof d.perks !== 'object' || typeof d.perks.moves !== 'object' || typeof d.perks.owned !== 'object') return null;
    if (!d.baseFoe || typeof d.baseFoe !== 'object' || !d.mods || typeof d.mods !== 'object') return null;
    const northBuffs = route === 'north' && Array.isArray(d.northBuffs)
      ? [...new Set(d.northBuffs.filter(id => NORTH_BUFFS.includes(id)))] : [];
    return {
      v: 1,
      at: typeof d.at === 'number' ? d.at : Date.now(),
      route,
      mode, startRegion, chaseDepth,
      clearedFloorIron: typeof d.clearedFloorIron === 'number' && Number.isFinite(d.clearedFloorIron) ? Math.max(0, Math.round(d.clearedFloorIron)) : 0,
      clearedFloorHerb: typeof d.clearedFloorHerb === 'number' && Number.isFinite(d.clearedFloorHerb) ? Math.max(0, Math.round(d.clearedFloorHerb)) : 0,
      clearedFirstIron: typeof d.clearedFirstIron === 'number' && Number.isFinite(d.clearedFirstIron) ? Math.max(0, Math.round(d.clearedFirstIron)) : 0,
      clearedFirstHerb: typeof d.clearedFirstHerb === 'number' && Number.isFinite(d.clearedFirstHerb) ? Math.max(0, Math.round(d.clearedFirstHerb)) : 0,
      region: d.region,
      room,
      locale: typeof d.locale === 'string' && d.locale ? d.locale : d.plan.locale,
      plan: readPlan(d.plan),
      nextRooms: Array.isArray(d.nextRooms) ? d.nextRooms.filter(isValidPlan).map(readPlan) : [],
      rewardBag: Array.isArray(d.rewardBag) ? d.rewardBag.filter(k => REWARD_KINDS.has(k)) : undefined,
      northBuffs,
      huatuoPoisonSave: northBuffs.includes('huatuo') && d.huatuoPoisonSave === true,
      cleared,
      roomProgressPaid: !cleared && d.roomProgressPaid === true,
      bossShiftSeen: boss && !cleared && typeof d.bossShiftSeen === 'string' ? d.bossShiftSeen : undefined,
      shopSpecial: d.shopSpecial ?? null,
      spentStations: Array.isArray(d.spentStations) ? d.spentStations.filter((x): x is string => typeof x === 'string') : [],
      treasureRoll: Number.isSafeInteger(d.treasureRoll) ? d.treasureRoll : undefined,
      claimedChests: Array.isArray(d.claimedChests) ? d.claimedChests.filter(i => Number.isSafeInteger(i) && i >= 0) : [],
      brokenPots: cleared && Array.isArray(d.brokenPots)
        ? d.brokenPots.filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) : undefined,
      mapId: typeof d.mapId === 'string' ? d.mapId : null,
      roomSeed: typeof d.roomSeed === 'number' && Number.isFinite(d.roomSeed) ? d.roomSeed : null,
      hp: Math.max(1, Math.min(d.maxHp, Math.round(d.hp))),
      maxHp: Math.max(1, Math.round(d.maxHp)),
      qi: typeof d.qi === 'number' && Number.isFinite(d.qi) ? Math.max(0, d.qi) : 0,
      intent: typeof d.intent === 'number' && Number.isFinite(d.intent) ? Math.max(0, d.intent) : 0,
      intentVal: typeof d.intentVal === 'number' && Number.isFinite(d.intentVal) ? Math.max(0, d.intentVal) : 0,
      coins: typeof d.coins === 'number' && Number.isFinite(d.coins) ? Math.max(0, Math.round(d.coins)) : 0,
      perks: { moves: migrateMoves(d.perks.moves), owned: migrateOwnedBoons(d.perks.owned) },
      kills: typeof d.kills === 'number' && Number.isFinite(d.kills) ? Math.max(0, Math.floor(d.kills)) : 0,
      eliteKills: typeof d.eliteKills === 'number' && Number.isFinite(d.eliteKills) ? Math.max(0, Math.floor(d.eliteKills)) : 0,
      bosses: typeof d.bosses === 'number' && Number.isFinite(d.bosses) ? Math.max(0, Math.floor(d.bosses)) : 0,
      bossKilled: !!d.bossKilled,
      defy: typeof d.defy === 'number' && Number.isFinite(d.defy) ? Math.max(0, Math.floor(d.defy)) : 0,
      usedRevive: !!d.usedRevive,
      wine: !!d.wine,
      ksShield: typeof d.ksShield === 'number' && Number.isFinite(d.ksShield) ? Math.max(0, Math.floor(d.ksShield)) : 0,
      fragileShield: Number.isFinite(d.fragileShield) ? Math.max(0, d.fragileShield!) : 0,
      wardShield: Number.isFinite(d.wardShield) ? Math.max(0, d.wardShield!) : 0,
      ksRevenge: !!d.ksRevenge,
      divineSchoolRun: d.divineSchoolRun ?? null,
      visited: Array.isArray(d.visited) ? d.visited.filter((x): x is RoomType => VALID_TYPES.has(x as RoomType)) : [],
      maps: Array.isArray(d.maps) ? d.maps.filter((x): x is string => typeof x === 'string') : [],
      shapes: Array.isArray(d.shapes) ? d.shapes.filter((x): x is ShapeId => typeof x === 'string') : [],
      usedPoolBosses: Array.isArray(d.usedPoolBosses) ? d.usedPoolBosses.filter((x): x is string => typeof x === 'string') : [],
      genBlessings: Array.isArray(d.genBlessings) ? d.genBlessings.filter((x): x is GeneralBlessingId => typeof x === 'string') : [],
      baseFoe: { ...d.baseFoe },
      mods: { atkSpdMul: 1, moveSpdMul: 1, chargeSpdMul: 1, qiGainMul: 1, ...d.mods },
      startManualDone: !!d.startManualDone,
    };
  } catch {
    return null;
  }
}

// An interrupted or retired encounter can have no spawnable wave, or no boss
// for the death gate. Repair just the roster and keep the saved location and loot.
function playablePlan(plan: RoomPlan, route: RouteId, mode: RunMode, region: number, room: number): RoomPlan {
  if (plan.type !== 'fight' && plan.type !== 'elite' && plan.type !== 'boss') return plan;
  const valid = plan.waves.length && plan.waves.every(w => w.length && w.every(k => k.trim() && k !== 'dummy'));
  if (valid && (plan.type !== 'boss' || plan.waves.some(w => w.some(k => isBossKind(kindOr(k).kind))))) return plan;
  const authored = mode === 'chapter' ? chapterRoom(route, region, room) : null;
  const waves = authored?.type === plan.type ? authored.waves : wavesFor(plan.type, room, () => 0.5, region, route);
  return { ...plan, waves };
}

/** The room builder regenerates a missing fork. Never use a partial fork to bypass the boss or skip chapters. */
function playableExits(saved: RunSave, route: RouteId, mode: RunMode): RoomPlan[] {
  const { room, region, nextRooms } = saved;
  const crossing = saved.plan.type === 'boss';
  const target = crossing ? region + 1 : region, depth = crossing ? 0 : room + 1;
  const next = regionsFor(route)[target];
  // Old linear saves had one door almost everywhere. Keep a single door only
  // for the boss, a mandatory story camp, or a completed chapter's pursuit.
  const camp = mode === 'chapter' && nextRooms.length === 1 && nextRooms[0].type === 'rest'
    && !saved.visited.includes('rest');
  if (!next || nextRooms.length !== (crossing ? 1 : roomExitCount(room, region, mode, route, camp))) return [];
  if (nextRooms.some(p => (p.region != null && p.region !== target) || (p.type === 'boss') !== (depth === next.rooms)
    || (crossing && p.type !== 'fight'))) return [];
  return nextRooms.map(p => playablePlan({ ...p, region: target }, route, mode, target, depth));
}

/** Pre-campaign saves recorded pursuit as gauntlet. Keep their streak even
 * when the separate gauntlet entrance has not been unlocked yet. */
export function prepareRunResume(p: Profile, saved: RunSave): RunSave {
  const route = saved.route ?? 'south';
  const startRegion = saved.startRegion ?? (saved.mode === 'gauntlet' ? 0 : saved.region);
  const mode = saved.mode === 'gauntlet' && canStartRun(p, route, startRegion, 'gauntlet') ? 'gauntlet' : 'chapter';
  const plan = saved.cleared ? saved.plan : playablePlan(saved.plan, route, mode, saved.region, saved.room);
  const chaseDepth = saved.region - startRegion + Number(saved.cleared && plan.type === 'boss');
  return { ...saved, route, mode, startRegion, chaseDepth, plan, nextRooms: playableExits(saved, route, mode) };
}

export function hasRunSave(): boolean {
  return !!loadRunSave();
}

/** Whether a new local checkpoint exists, so a revive can retire its fallback payout. */
export function saveRunState(state: RunSave): boolean {
  if (previewProfile) return false;
  try {
    const json = JSON.stringify({ ...state, v: 1, at: Date.now() });
    profileStorage.setItem(RUN_SAVE_KEY, json);
    if (isSteamEdition()) void steamCloudWrite('run_save.json', json);
    return true;
  } catch { return false; }
}

// A scene may use the hideout as its set. Only returning to playable HQ
// restores the real wallet. Neither path may discard a suspended real run.
export function prepareYardProfile(mode: 'play' | 'story'): boolean {
  if (!previewProfile) { clearRunSave(); return false; }
  if (mode === 'story') return false;
  endStoryPreview();
  return true;
}

export function clearRunSave(): void {
  if (previewProfile) return;
  try {
    profileStorage.removeItem(RUN_SAVE_KEY);
    if (isSteamEdition()) void steamCloudDelete('run_save.json');
  } catch { /* storage blocked */ }
}

const CN_CODES = [0x4e00, 0x4e8c, 0x4e09, 0x56db, 0x4e94, 0x516d, 0x4e03, 0x516b, 0x4e5d, 0x5341];

/** Compact progress label for title screen / resume banner (e.g. "黄巾残村 · 第四间"). */
export function runSaveLabel(s: RunSave): string {
  const list = regionsFor(s.route === 'north' ? 'north' : 'south');
  const rName = t(list[s.region]?.name ?? '江湖');
  const code = CN_CODES[s.room];
  const num = language === 'en' || code === undefined ? String(s.room + 1) : String.fromCharCode(code);
  const roomTxt = s.plan.type === 'boss' ? t('首领间') : msg`第${num}间`;
  return `${rName} · ${roomTxt}`;
}
