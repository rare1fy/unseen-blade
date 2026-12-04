// 一局的规划（act-17 起的地域一 · 黄巾残村；11-18 起一局五关，见 regions.ts）：每关第 1 间固定「乱兵」，最后一间是这一关的头目间；
// 中间每间打完出门前两条路二选一，路牌写屋子类型和奖励。屋子类型和名字是 agy 写的（每关的叫法见 ROOM_INFO_BY）。
// 刷什么兵按「这一关的第几间」加码（regions/rN.ts 的 waves）；第一关的兵用黄巾的 id（hj_*），没合进来之前自动退回旧的山贼一系（kindOr）。
// 一局里的位置用 (区, 间) 表示：flow.ts 是纯逻辑（关的顺序、打完头目进下一关、最后一关打完是通关），这里只管一间屋怎么排。
import { EDEFS, type EKind } from './enemy';
import { LOCALES } from '../asm/registry';
import { regionsFor } from './regions';
import type { RegionDef, RouteId } from './regionDef';
import { BOON_CAP, type Archetype } from './boons';
import type { RunMode } from './chapters';

const ARCHS: readonly Archetype[] = ['blood', 'poise', 'shadow', 'gale'];

export type RoomType = 'fight' | 'elite' | 'shop' | 'rest' | 'boon' | 'event' | 'boss';
export type Reward = { k: 'boon'; arch?: Archetype } | { k: 'coins'; n: number } | { k: 'heal' } | { k: 'manual' } | { k: 'maxHp'; n: number } | { k: 'meta'; iron: number; herb: number } | null;
/** one room of the run: what it is, where, what clearing it gives, the waves ('kind*' = the elite of that kind); region = which 关 (0 起) */
/** act-161 / Hades-2 bag / feat/chapter-crossroads: single-chapter 7-room runs accelerate boon density (50%) so 3-piece resonance & 2 manuals complete before every Boss */
export type BagRewardKind = 'boon' | 'coins' | 'maxHp' | 'meta' | 'heal';
export interface RunCtx { boons: number; ups: number; manuals?: number; mode?: RunMode; bag?: BagRewardKind[]; boonCap?: number }
export function freshRewardBag(mode: RunMode = 'chapter'): BagRewardKind[] {
  return mode === 'gauntlet'
    ? ['boon', 'coins', 'coins', 'meta', 'meta', 'meta', 'maxHp', 'maxHp', 'heal', 'heal']
    : ['boon', 'boon', 'boon', 'boon', 'coins', 'maxHp', 'meta', 'heal'];
}
export interface RoomPlan { type: RoomType; locale: string; reward: Reward; waves: string[][]; region?: number }

/** the rooms of each chapter, its boss room included (feat/chapter-crossroads 2B: 6 pre-boss + 1 boss = 7 rooms per chapter) */
export const RUN_ROOMS = 7;
/** names on the route boards and in the room banner (agy) — region one's */
export const ROOM_INFO: Record<RoomType, { name: string; line: string }> = {
  fight: { name: '乱兵', line: '杀退拦路黄巾贼' },
  elite: { name: '死士', line: '恶战强敌夺取重赏' },
  shop: { name: '行商', line: '铜钱换秘卷与奇货' },
  rest: { name: '歇脚', line: '回血·磨刀·焚香蓄锐' },
  boon: { name: '遗卷', line: '不战自得珍绝秘传' },
  event: { name: '赵云奇遇', line: '断后护民退贼兵' },
  boss: { name: '首领', line: '死战坐镇强敌首领' },
};
/** 11-18: the later regions' own words for their fights and their boss room (boss title stays generic 首领 so route boards never spoil who awaits) */
const ROOM_INFO_BY: Record<string, Partial<Record<RoomType, { name: string; line: string }>>> = {
  r2_luoyang: { fight: { name: '乱兵', line: '斩退焚城飞熊卒' }, event: { name: '吕布奇遇', line: '三合试锋破画戟' }, boss: { name: '首领', line: '铸钱炉前决生死' } },
  r3_xiapi: { fight: { name: '乱兵', line: '扫除浸水吕布兵' }, event: { name: '夏侯惇奇遇', line: '雾巷听弦追影战' }, boss: { name: '首领', line: '白门楼下决生死' } },
  r4_wulin: { fight: { name: '乱兵', line: '杀穿铁索连环船' }, event: { name: '陆逊奇遇', line: '借风破盾连环火' }, boss: { name: '首领', line: '楼船烈火决生死' } },
  r5_cui: { fight: { name: '乱兵', line: '雪夜破袭崔府众' }, boss: { name: '首领', line: '深宅雪落决生死' } },
  n1_post: { fight: { name: '官兵', line: '冲破荒驿捉夫哨' }, rest: { name: '荒驿遇赵云', line: '休整·赵云指路查杜五踪迹' }, boss: { name: '首领', line: '荒驿关口斩百夫长' } },
  n2_valley: { fight: { name: '药卒', line: '斩破毒雾采药众' }, rest: { name: '药坞遇华佗', line: '休整·神医华佗赠辟毒散' }, boss: { name: '首领', line: '毒雾药坞讨血债' } },
  n3_camp: { fight: { name: '虎贲', line: '破阵斩退铁甲营' }, rest: { name: '辕门遇张辽', line: '休整·张辽引开外营巡骑' }, boss: { name: '首领', line: '铁甲连营斩校尉' } },
  n4_pass: { fight: { name: '玄卫', line: '雪夜强攻函谷玄台' }, rest: { name: '雪关遇夏侯', line: '休整·夏侯惇守关断后' }, boss: { name: '首领', line: '函谷高台破黑棋' } },
};
/** a room type's name and line in region `ri` (0 起; out of range = region one's) */
export const roomInfo = (type: RoomType, ri = 0, route: RouteId = 'south') =>
  ROOM_INFO_BY[regionsFor(route)[ri]?.id ?? '']?.[type] ?? ROOM_INFO[type];

/** the region's places; until the 黄巾 places are merged, the nearest ninja place stands in */
const PLACE_FALLBACK: Record<string, string> = { hj_village: 'ninja_village', hj_field: 'ninja_wilds', hj_temple: 'ninja_temple' };
export const placeOr = (id: string) => (LOCALES[id] ? id : PLACE_FALLBACK[id] ?? 'ninja_wilds');
/** the 黄巾 foes; until they are merged, the old bandit set stands in */
const KIND_FALLBACK: Record<string, EKind> = { hj_blade: 'bandit', hj_brute: 'bandit', hj_taoist: 'archer', hj_mob: 'bandit', hj_archer: 'archer', hj_hound: 'dog', hj_boss: 'chief' };
export function kindOr(k: string): { kind: EKind; elite: boolean } {
  const elite = k.endsWith('*'), id = elite ? k.slice(0, -1) : k;
  return { kind: (id in EDEFS ? id : KIND_FALLBACK[id] ?? 'bandit') as EKind, elite };
}
/** a boss foe (the long bar at the top, the banner, the slow-motion death) */
export const isBossKind = (k: string) => !!(EDEFS as Record<string, { boss?: boolean }>)[k]?.boss;

type Rnd = () => number;
const pick = <T>(a: T[], r: Rnd) => a[Math.floor(r() * a.length) % a.length];
const regionAt = (ri: number, route: RouteId = 'south'): RegionDef => {
  const list = regionsFor(route);
  return list[Math.max(0, Math.min(list.length - 1, ri))];
};
/** the rooms of region `ri`, its boss room included */
export const regionRooms = (ri: number, route: RouteId = 'south') => regionAt(ri, route).rooms + 1;

/** the waves of a room of region one, stronger the deeper in the run (depth = room index 0..5) */
export function wavesFor(type: RoomType, depth: number, r: Rnd, ri = 0, route: RouteId = 'south'): string[][] {
  const R = regionAt(ri, route);
  if (type === 'boss') return R.bossWaves.map(w => [...w]);
  return R.waves(type, depth, r);
}
/** act-152 哈迪斯2强化节奏: 刀谱整局严控 2~3 本；秘传门直接标明流派（血刃/破势/影镖/凌空），过门前一目了然！ */
function pickArch(r: Rnd, exclude?: Archetype): Archetype {
  const pool = exclude ? ARCHS.filter(a => a !== exclude) : ARCHS;
  return pool[Math.floor(r() * pool.length) % pool.length];
}
const META_DOOR_REWARD = [4, 5, 6, 8, 10];
const metaDoorVal = (ri: number) => META_DOOR_REWARD[Math.max(0, Math.min(META_DOOR_REWARD.length - 1, ri))];
/** act-199 2-Pillar Consolidation: richer resource doors (30% meta, 20% coins, 20% maxHp, 20% heal, 10% boon);
 *  elite rooms split 30% heavy meta haul / 70% high-rarity unified 流派秘传 (new boons + owned-boon upgrades; coins when all 7 are maxed) */
function rewardFor(type: RoomType, r: Rnd, ri = 0, ctx?: RunCtx): Reward {
  if (type !== 'fight' && type !== 'elite') return null;
  const cap = ctx?.boonCap ?? BOON_CAP;
  const full = !!ctx && ctx.boons >= cap, canUp = !ctx || ctx.ups > 0;
  if (type === 'elite') {
    const er = r();
    if (er < 0.30) { const m = 6 + ri * 2; return { k: 'meta', iron: m, herb: m }; }
    if (full && !canUp) return { k: 'coins', n: 40 + ri * 8 };
    return full ? { k: 'boon' } : { k: 'boon', arch: pickArch(r) };
  }
  // Hades-2 Bag Random when a run reward bag is supplied: eliminates streaky droughts while preserving exact ratios
  if (ctx?.bag) {
    if (!ctx.bag.length) ctx.bag.push(...freshRewardBag(ctx.mode ?? 'chapter'));
    const ix = Math.floor(r() * ctx.bag.length) % ctx.bag.length;
    let k = ctx.bag.splice(ix, 1)[0];
    if (k === 'boon' && full) k = 'coins';
    if (k === 'boon') return { k: 'boon', arch: pickArch(r) };
    if (k === 'coins') return { k: 'coins', n: 30 + ri * 8 };
    if (k === 'maxHp') return { k: 'maxHp', n: 12 };
    if (k === 'meta') { const m = metaDoorVal(ri); return { k: 'meta', iron: m, herb: m }; }
    return { k: 'heal' };
  }
  const x = r(), isGauntlet = ctx?.mode === 'gauntlet';
  if (isGauntlet) {
    if (!full && x < 0.10) return { k: 'boon', arch: pickArch(r) };
    if (x < 0.30) return { k: 'coins', n: 30 + ri * 8 };
    if (x < 0.60) { const m = metaDoorVal(ri); return { k: 'meta', iron: m, herb: m }; }
    if (x < 0.80) return { k: 'maxHp', n: 12 };
    return { k: 'heal' };
  }
  if (!full && x < 0.45) return { k: 'boon', arch: pickArch(r) };
  if (x < 0.60) return { k: 'coins', n: 30 + ri * 8 };
  if (x < 0.78) { const m = metaDoorVal(ri); return { k: 'meta', iron: m, herb: m }; }
  if (x < 0.90) return { k: 'maxHp', n: 12 };
  return { k: 'heal' };
}
/** act-161 / act-199: a room's doors are drawn up before its own reward is in her hand — settle doors once hand reaches BOON_CAP
 *  (normal fight boon doors become coins; elite boon doors stay unified boon upgrades while ups > 0, else coins; legacy saved 'up' normalizes cleanly) */
export function settleReward(p: RoomPlan, ctx: RunCtx): Reward {
  const rw = p.reward as Reward | { k: 'up' }, ri = p.region ?? 0, full = ctx.boons >= (ctx.boonCap ?? BOON_CAP);
  if (p.type !== 'fight' && p.type !== 'elite') return p.reward;
  if (rw?.k === 'up') {
    return full ? (ctx.ups > 0 ? { k: 'boon' } : { k: 'coins', n: 40 + ri * 8 }) : { k: 'boon' };
  }
  if (rw?.k === 'boon' && full) {
    return p.type === 'elite' ? (ctx.ups > 0 ? { k: 'boon' } : { k: 'coins', n: 40 + ri * 8 }) : { k: 'coins', n: 30 + ri * 8 };
  }
  return p.reward;
}
function placeFor(type: RoomType, r: Rnd, ri = 0, route: RouteId = 'south') {
  const R = regionAt(ri, route);
  return type === 'boss' ? R.bossLocale : type === 'fight' || type === 'elite' ? pick(R.locales, r) : R.locales[0];
}
export function roomOf(type: RoomType, depth: number, r: Rnd, ri = 0, ctx?: RunCtx, route: RouteId = 'south'): RoomPlan {
  return { type, locale: placeOr(placeFor(type, r, ri, route)), reward: rewardFor(type, r, ri, ctx), waves: wavesFor(type, depth, r, ri, route), region: ri };
}
/** the first room of any single-chapter expedition (or gauntlet Act 1): a fight in the chapter's opening locale granting a starter archetype boon */
export function firstRoom(r: Rnd, route: RouteId = 'south', ri = 0): RoomPlan {
  const p = roomOf('fight', 0, r, ri, undefined, route);
  p.locale = placeOr(regionAt(ri, route).locales[0]);
  p.reward = { k: 'boon', arch: pickArch(r) };
  return p;
}
/** First room when transitioning into region `ri` during a continuous gauntlet run (or chapter start when mode === 'chapter') */
export function regionFirstRoom(ri: number, r: Rnd, route: RouteId = 'south', mode: RunMode = 'chapter'): RoomPlan {
  if (ri <= 0 || mode === 'chapter') return firstRoom(r, route, ri);
  const p = roomOf('fight', 0, r, ri, undefined, route);
  p.locale = placeOr(regionAt(ri, route).locales[0]);
  p.reward = ri === 2 ? { k: 'manual' } : ri === 1 ? { k: 'meta', iron: 6, herb: 6 } : { k: 'coins', n: 30 + ri * 8 };
  return p;
}

/** Ensure two combat doors at a fork offer visibly distinct rewards/archetypes (like Hades 2 route planning). */
function distinctFork(pair: RoomPlan[], r: Rnd): RoomPlan[] {
  if (pair.length < 2) return pair;
  const [p0, p1] = pair;
  if (p0.reward?.k === 'boon' && p1.reward?.k === 'boon' && p0.reward.arch && p0.reward.arch === p1.reward.arch) {
    p1.reward = { k: 'boon', arch: pickArch(r, p0.reward.arch) };
  }
  return pair;
}

export function doorsFrom(from: number, visited: RoomType[], r: Rnd, ri = 0, ctx?: RunCtx, mustRest = false, route: RouteId = 'south'): RoomPlan[] {
  const next = from + 1, N = regionRooms(ri, route);
  if (next >= N) return [];
  if (next === N - 1) return [roomOf('boss', next, r, ri, undefined, route)];
  // Guarantee a single pre-boss campfire/trail rest room when South Du Wu roadside or North trail-clue story beats are pending
  if (mustRest && next === N - 2 && !visited.includes('rest')) {
    return [roomOf('rest', next, r, ri, ctx, route)];
  }
  const current = visited[visited.length - 1];
  if (current === 'rest' || current === 'shop' || current === 'boon' || current === 'event') {
    const fightFirst = r() < 2 / 3;
    return distinctFork([roomOf(fightFirst ? 'fight' : 'elite', next, r, ri, ctx, route), roomOf(fightFirst ? 'elite' : 'fight', next, r, ri, ctx, route)], r);
  }
  // act-147: Four Generals ('event') encounters removed from runs (user: 玩法走过场、先拿掉)
  const w: Array<[RoomType, number]> = [
    ['fight', 3.2],
    ['elite', next >= 1 ? 1.4 : 0],
    ['shop', next >= 2 && !visited.includes('shop') ? 1 : 0],
    ['rest', next >= 3 && !visited.includes('rest') ? 0.9 : 0],
    ['boon', ri >= 1 && next >= 2 && !visited.includes('boon') ? 0.45 : 0],
  ];
  const draw = (not?: RoomType): RoomType => { const ws = w.filter(([t]) => t !== not), tot = ws.reduce((s, [, n]) => s + n, 0); let x = r() * tot; for (const [t, n] of ws) { x -= n; if (x <= 0 && n > 0) return t; } return ws.find(([, n]) => n > 0)?.[0] ?? 'fight'; };
  const a = draw(); let b = draw(a);
  if (next === N - 2 && !visited.includes('shop') && !visited.includes('rest') && a !== 'shop' && a !== 'rest') b = r() < 0.5 ? 'rest' : 'shop';
  // act-161: every region shows a merchant's door at least once — at one of its last two forks if none has come up
  if (next >= N - 3 && !visited.includes('shop') && a !== 'shop' && b !== 'shop') b = 'shop';
  const pair = distinctFork([roomOf(a, next, r, ri, ctx, route), roomOf(b, next, r, ri, ctx, route)], r);
  const isChapter = (ctx?.mode ?? 'chapter') === 'chapter';
  // feat/chapter-crossroads: guarantee 2 Dojo manuals per 7-room chapter (Room 3 & Room 5) so every chapter reaches full build identity before its Boss!
  if ((isChapter || ri === 0) && next === 2 && (ctx?.manuals ?? 0) < 3) {
    const slot = pair.find(p => p.type === 'fight' || p.type === 'elite') ?? pair[0];
    if (slot && (slot.type === 'fight' || slot.type === 'elite')) slot.reward = { k: 'manual' };
  } else if (isChapter && next === 4) {
    const slot = pair.find(p => p.type === 'fight' || p.type === 'elite');
    if (slot) {
      if ((ctx?.manuals ?? 0) < 2) slot.reward = { k: 'manual' };
      else if (slot.reward?.k !== 'boon') slot.reward = { k: 'boon', arch: pickArch(r) };
    }
  }
  return pair;
}
