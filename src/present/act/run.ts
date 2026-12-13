// 出征和独行共用选路。地图锁定后，路牌、后台装配和续档都使用同一份计划。
// 刷什么兵按「这一关的第几间」加码（regions/rN.ts 的 waves）；第一关的兵用黄巾的 id（hj_*），没合进来之前自动退回旧的山贼一系（kindOr）。
// 一局里的位置用 (区, 间) 表示：flow.ts 是纯逻辑（关的顺序、打完头目进下一关、最后一关打完是通关），这里只管一间屋怎么排。
import { EDEFS, type EKind } from './enemy';
import { LOCALES } from '../asm/registry';
import { regionsFor } from './regions';
import type { RegionDef, RouteId } from './regionDef';
import { BOON_CAP, type Archetype } from './boons';
import type { RunMode } from './chapters';
import type { PRO_MANUALS } from './manuals';
import type { RoomMap } from '../asm/roomMaps';
import { chapterRoom } from './campaign';
import { nextAfterBoss, isBossRoom } from './flow';

const ARCHS: readonly Archetype[] = ['blood', 'poise', 'shadow', 'gale'];

export type RoomType = 'fight' | 'elite' | 'shop' | 'rest' | 'boon' | 'event' | 'boss';
export type Reward = { k: 'boon'; arch?: Archetype } | { k: 'coins'; n: number } | { k: 'heal' } | { k: 'manual'; pair?: keyof typeof PRO_MANUALS } | { k: 'maxHp'; n: number } | { k: 'meta'; iron: number; herb: number } | null;
/** one room of the run: what it is, where, what clearing it gives, the waves ('kind*' = the elite of that kind); region = which 关 (0 起) */
/** Guaranteed rewards never spend a random draw. */
export type BagRewardKind = 'boon' | 'coins' | 'maxHp' | 'meta' | 'heal';
export interface RunCtx { boons: number; ups: number; manuals?: number; mode?: RunMode; bag?: BagRewardKind[]; boonCap?: number; outOfManuals?: boolean; storyRest?: boolean; pursuing?: boolean }
export function freshRewardBag(mode: RunMode = 'chapter'): BagRewardKind[] {
  return mode === 'gauntlet'
    ? ['boon', 'coins', 'coins', 'meta', 'meta', 'meta', 'maxHp', 'maxHp', 'heal', 'heal']
    : ['boon', 'boon', 'boon', 'boon', 'coins', 'maxHp', 'meta', 'heal'];
}
export interface RoomPlan { type: RoomType; locale: string; reward: Reward; waves: string[][]; region?: number; map?: string }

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
  n1_post: { fight: { name: '官兵', line: '冲破荒驿捉夫哨' }, boss: { name: '首领', line: '荒驿关口斩百夫长' } },
  n2_valley: { fight: { name: '药卒', line: '斩破毒雾采药众' }, boss: { name: '首领', line: '毒雾药坞讨血债' } },
  n3_camp: { fight: { name: '虎贲', line: '破阵斩退铁甲营' }, boss: { name: '首领', line: '铁甲连营斩校尉' } },
  n4_pass: { fight: { name: '玄卫', line: '雪夜强攻函谷玄台' }, boss: { name: '首领', line: '函谷高台破黑棋' } },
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

// 入口备选、标志性场景、关底前的预演。后半章沿用每间原有的兵种、总人数和精英数量，
// 只调援军时机。第四间开始提压，第五间换拍，第六间留一小组或一场较集中的收尾。
interface ChapterBeats {
  entry: string[];
  feature: string;
  approach: string[];
  late: [number[], number[], number[]];
}
const CHAPTER_BEATS: Record<string, ChapterBeats> = {
  r1_huangjin: { entry: ['crossroads', 'threshing'], feature: 'hj_ridge', approach: ['courtyards', 'hj_granary'], late: [[4, 3, 6], [5, 4, 4], [4, 5, 4]] },
  r2_luoyang: { entry: ['bronze_street', 'fallen_hall'], feature: 'ly_kiln', approach: ['ly_bridge', 'ly_altar'], late: [[4, 4, 5], [5, 5, 3], [4, 3, 3, 3]] },
  r3_xiapi: { entry: ['xp_ferry', 'islands'], feature: 'xp_sluice', approach: ['xp_rampart', 'xp_barbican'], late: [[4, 5, 4], [5, 3, 5], [5, 5, 3]] },
  r4_wulin: { entry: ['wl_chains', 'wl_barracks'], feature: 'wl_fireship', approach: ['wl_drumcamp', 'wl_ring'], late: [[4, 4, 5], [4, 3, 6], [5, 4, 4]] },
  r5_cui: { entry: ['cx_garden', 'cx_alley'], feature: 'cx_archive', approach: ['cx_vault_wing', 'cx_study'], late: [[5, 4, 4], [4, 3, 3, 3], [4, 4, 5]] },
  n1_post: { entry: ['nr1_cartway', 'nr1_post_road'], feature: 'nr1_reed_lane', approach: ['nr1_stockade', 'nr1_rope_crossing'], late: [[4, 3, 4], [5, 3, 3], [4, 4, 3]] },
  n2_valley: { entry: ['nr2_herb_banks', 'nr2_poison_mire'], feature: 'nr2_drain', approach: ['nr2_alchemy_terrace', 'nr2_mortar'], late: [[4, 4, 3], [4, 3, 4], [5, 3, 3]] },
  n3_camp: { entry: ['nr3_pincer', 'nr3_iron_gate'], feature: 'nr3_cinder', approach: ['nr3_arsenal', 'nr3_gantry'], late: [[5, 3, 3], [4, 4, 3], [4, 3, 4]] },
  n4_pass: { entry: ['nr4_stars', 'nr4_hangu_wall'], feature: 'nr4_chess_court', approach: ['nr4_eyes', 'nr4_corner'], late: [[4, 3, 4], [4, 4, 3], [4, 3, 2, 2]] },
};

/** Lock the geography once, before the boards, save and either prefetch path see a fork.
 * History contains only visited rooms. A discarded candidate never consumes a map. */
export function lockRoomMaps(plans: RoomPlan[], route: RouteId, depth: number, used: readonly string[], maps: readonly RoomMap[], r: Rnd) {
  const offered = new Set<string>();
  for (const plan of plans) {
    if (plan.type === 'event') continue;
    const region = regionAt(plan.region ?? 0, route), beats = CHAPTER_BEATS[region.id];
    const kind = plan.type === 'boss' ? 'boss' : plan.type === 'fight' || plan.type === 'elite' ? 'fight' : 'calm';
    const locales = kind === 'boss' ? [region.bossLocale] : region.locales;
    const all = maps.filter(m => m.kind === kind && !m.prologueOnly && locales.includes(m.locale));
    if (!all.length) continue;
    let map = all.find(m => m.id === plan.map);
    if (!map) {
      const history = used.filter(id => all.some(m => m.id === id));
      const fresh = all.filter(m => !history.includes(m.id));
      // With only one unplayed map left both difficulty choices can use it. Avoid an
      // early repeat even on the five-map north chapters. On a sixth fight revisit the opener.
      let pool = fresh.length ? fresh : all.filter(m => m.id !== history[history.length - 1]);
      if (!pool.length) pool = all;
      const distinct = pool.filter(m => !offered.has(m.id));
      if (distinct.length) pool = distinct;
      if (kind === 'fight' && beats) {
        const preferred = !fresh.length ? history.slice(0, 1)
          : depth === 0 ? [...beats.entry, beats.feature]
          : depth <= 2 && !history.includes(beats.feature) ? [beats.feature]
          : depth >= region.rooms - 1 ? beats.approach
          : pool.filter(m => !beats.approach.includes(m.id)).map(m => m.id);
        const candidates = pool.filter(m => preferred.includes(m.id));
        if (candidates.length) pool = candidates;
      }
      map = pick(pool, r);
    }
    plan.map = map.id;
    plan.locale = map.locale;
    offered.add(map.id);
  }
  return plans;
}

/** the waves of a room of region one, stronger the deeper in the run (depth = room index 0..5) */
export function wavesFor(type: RoomType, depth: number, r: Rnd, ri = 0, route: RouteId = 'south'): string[][] {
  const R = regionAt(ri, route);
  if (type === 'boss') return R.bossWaves.map(w => [...w]);
  const waves = R.waves(type, depth, r);
  if (type !== 'fight' || depth < 3) return waves;
  const sizes = CHAPTER_BEATS[R.id]?.late[depth - 3];
  const roster = waves.flat();
  if (!sizes || sizes.reduce((sum, n) => sum + n, 0) !== roster.length) return waves;
  // Keep the elite(s) in the last wave, even when a large final push is split into pairs.
  const elite = roster.filter(k => k.endsWith('*'));
  const regular = roster.filter(k => !k.endsWith('*'));
  return sizes.map((n, i) => i === sizes.length - 1 ? [...elite, ...regular] : regular.splice(0, n));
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
    if (!ctx.bag.length) ctx.bag.push(...freshRewardBag(ctx.pursuing ? 'gauntlet' : ctx.mode));
    const ix = Math.floor(r() * ctx.bag.length) % ctx.bag.length;
    let k = ctx.bag.splice(ix, 1)[0];
    if (k === 'boon' && full) k = 'coins';
    if (k === 'boon') return { k: 'boon', arch: pickArch(r) };
    if (k === 'coins') return { k: 'coins', n: 30 + ri * 8 };
    if (k === 'maxHp') return { k: 'maxHp', n: 12 };
    if (k === 'meta') { const m = metaDoorVal(ri); return { k: 'meta', iron: m, herb: m }; }
    return { k: 'heal' };
  }
  const x = r(), isGauntlet = ctx?.pursuing || ctx?.mode === 'gauntlet';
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
  if (rw?.k === 'manual' && ctx.outOfManuals) {
    return full && !ctx.ups ? { k: 'coins', n: 40 } : { k: 'boon' };
  }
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
export function roomOf(type: RoomType, depth: number, r: Rnd, ri = 0, ctx?: RunCtx, route: RouteId = 'south', fixedReward?: Reward): RoomPlan {
  return { type, locale: placeOr(placeFor(type, r, ri, route)), reward: fixedReward ?? rewardFor(type, r, ri, ctx), waves: wavesFor(type, depth, r, ri, route), region: ri };
}
/** Opening of the story or a fresh run of 千里独行. */
export function firstRoom(r: Rnd, route: RouteId = 'south', ri = 0, _mode: RunMode = 'chapter'): RoomPlan {
  const p = roomOf('fight', 0, r, ri, undefined, route);
  p.locale = placeOr(regionAt(ri, route).locales[0]);
  p.reward = { k: 'boon', arch: pickArch(r) };
  return p;
}
/** First room when transitioning into region `ri` during a continuous gauntlet run (or chapter start when mode === 'chapter') */
export function regionFirstRoom(ri: number, r: Rnd, route: RouteId = 'south', mode: RunMode = 'chapter'): RoomPlan {
  if (ri <= 0 || mode === 'chapter') return firstRoom(r, route, ri, mode);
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

/** In-chapter exits only. Previewing a room must never draw a reward or roll a fork. */
export function roomExitCount(from: number, ri: number, _mode: RunMode, route: RouteId, storyRest = false): 0 | 1 | 2 {
  const next = from + 1, boss = regionRooms(ri, route) - 1;
  if (next > boss) return 0;
  return next === boss || (storyRest && next === boss - 1) ? 1 : 2;
}

export function doorsFrom(from: number, visited: RoomType[], r: Rnd, ri = 0, ctx?: RunCtx, route: RouteId = 'south'): RoomPlan[] {
  const next = from + 1, N = regionRooms(ri, route);
  const storyRest = !!ctx?.storyRest && !visited.includes('rest');
  const mode = ctx?.mode ?? 'chapter';
  const count = roomExitCount(from, ri, mode, route, storyRest);
  if (!count) return [];
  if (next === N - 1) return [mode === 'chapter'
    ? chapterRoom(route, ri, next) : roomOf('boss', next, r, ri, undefined, route)];
  if (count === 1) return [roomOf('rest', next, r, ri, ctx, route)];
  const current = visited[visited.length - 1];
  const afterCalm = current === 'rest' || current === 'shop' || current === 'boon' || current === 'event';
  // act-147: Four Generals ('event') encounters removed from runs (user: 玩法走过场、先拿掉)
  const w: Array<[RoomType, number]> = [
    ['fight', 3.2],
    ['elite', next >= 1 ? 1.4 : 0],
    ['shop', next >= 2 && !visited.includes('shop') ? 1 : 0],
    ['rest', next >= 3 && !visited.includes('rest') ? 0.9 : 0],
    ['boon', ri >= 1 && next >= 2 && !visited.includes('boon') ? 0.45 : 0],
  ];
  const draw = (not?: RoomType): RoomType => { const ws = w.filter(([t]) => t !== not), tot = ws.reduce((s, [, n]) => s + n, 0); let x = r() * tot; for (const [t, n] of ws) { x -= n; if (x <= 0 && n > 0) return t; } return ws.find(([, n]) => n > 0)?.[0] ?? 'fight'; };
  let a: RoomType, b: RoomType;
  if (afterCalm || (storyRest && next === N - 3)) {
    a = r() < 2 / 3 ? 'fight' : 'elite';
    b = a === 'fight' ? 'elite' : 'fight';
  } else {
    a = draw(); b = draw(a);
    // Leave one battle available even when the shop guarantee replaces the other road.
    const shopDue = next >= N - 3 || (storyRest && next === N - 4);
    if (shopDue && !visited.includes('shop') && a !== 'shop' && b !== 'shop') {
      if (a === 'fight' || a === 'elite') b = 'shop';
      else a = 'shop';
    }
    if (![a,b].some(t => t === 'fight' || t === 'elite')) {
      const battle = r() < 2 / 3 ? 'fight' : 'elite';
      if (a === 'shop') b = battle; else a = battle;
    }
  }
  // A guaranteed manual replaces a door, so it must not silently spend a draw from the reward bag.
  const types = [a, b];
  const fresh = mode === 'chapter' && !ctx?.pursuing;
  const third = next === 2 && (fresh || ri === 0) && (ctx?.manuals ?? 0) < 3;
  const fifth = fresh && next === 4;
  const slot = types.find(t => t === 'fight' || t === 'elite');
  const manual = (third || (fifth && (ctx?.manuals ?? 0) < 2)) && !ctx?.outOfManuals;
  const guaranteed: Reward = manual ? { k: 'manual' } : fifth ? { k: 'boon', arch: pickArch(r) } : null;
  return distinctFork(types.map(t => roomOf(t, next, r, ri, ctx, route, t === slot ? guaranteed : undefined)), r);
}

/** Generate the same exits for a live room, a background candidate and a resumed checkpoint. */
export function onward(room: number, visited: RoomType[], region: number, ctx: RunCtx, route: RouteId, r: Rnd = Math.random): RoomPlan[] {
  if (!isBossRoom(region, room, route)) return doorsFrom(room, visited, r, region, ctx, route);
  const next = nextAfterBoss(region, route);
  return next === 'won' ? [] : [regionFirstRoom(next, r, route, 'gauntlet')];
}
