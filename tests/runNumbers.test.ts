// B1–B6 新规则单测（feat/run-and-numbers）：
//   · B1 乘胜追击：nextAfterBoss、boonCapFor(+2/章)、pursuitStreakMul(+25%/章)、75% 死亡保底与旧断点存档兼容；
//   · B2 杂兵去海绵化：首章杂兵 3–4 刀倒（30 HP），精英与首领维持厚血；
//   · B3 死亡进账体面化：第一章第 3 间战败即可带回像样残铁/药引；
//   · B4 重锋冷却：heavyEdge 带 3 秒单敌冷却字段；
//   · B5 44 张秘传：含 8 张跨流派合璧牌，同时计入双流派套装，双持前置刷新权重更高；
//   · B6 拼刀按住设置持久化（getClashHold / setClashHold）。
import { beforeEach, describe, expect, it } from 'vitest';
import { ARCH_INFO, BOONS, BOON_CAP, applyBoon, archCounts, boonCapFor, drawBoons, newPerks, v, v2 } from '../src/present/act/boons';
import { PURSUIT_FLOOR_RATIO, nextAfterBoss, pursuitStreakMul, regionScale, roomsWorth } from '../src/present/act/flow';
import { EDEFS } from '../src/present/act/enemy';
import '../src/present/act/foes/ly_ai';
import '../src/present/act/foes/xp_ai';
import '../src/present/act/foes/north_ai';
import { runReward } from '../src/present/act/meta';
import { loadRunSave, saveRunState, type RunSave } from '../src/present/act/runSave';
import { getClashHold, setClashHold } from '../src/present/act/qte';

const mem = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, val: string) => { mem.set(k, String(val)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => { mem.clear(); },
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
};
Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true, writable: true });

describe('B1–B6 肉鸽合流、数值重塑与 44 张秘传', () => {
  beforeEach(() => {
    mem.clear();
  });

  it('B1: 乘胜追击逐章解封、秘传上限 +2/章、连战加成 +25%/章、旧存档平滑兼容', () => {
    expect(nextAfterBoss(0, 'south')).toBe(1);
    expect(nextAfterBoss(3, 'south')).toBe(4);
    expect(nextAfterBoss(4, 'south')).toBe('won');
    expect(nextAfterBoss(2, 'north')).toBe(3);
    expect(nextAfterBoss(3, 'north')).toBe('won');

    expect(boonCapFor(0)).toBe(BOON_CAP);
    expect(boonCapFor(1)).toBe(BOON_CAP + 2);
    expect(boonCapFor(4)).toBe(BOON_CAP + 8);
    expect(pursuitStreakMul(0)).toBe(1);
    expect(pursuitStreakMul(1)).toBe(1.25);
    expect(pursuitStreakMul(3)).toBe(1.75);
    expect(PURSUIT_FLOOR_RATIO).toBe(0.75);

    // Mid-route press-on roomsWorth only sums from startRegion onward (never double-counts skipped earlier chapters)
    expect(roomsWorth(2, 3, false, 'south', 'gauntlet', 2)).toBeCloseTo(3 * 1.4, 5);
    expect(roomsWorth(3, 2, false, 'south', 'gauntlet', 2)).toBeCloseTo(7 * 1.4 + 2 * 1.7, 5);

    // Backward compatibility: legacy RunSave lacking B1 fields loads with safe defaults
    const legacy: RunSave = {
      v: 1, at: 1000, region: 2, room: 1, locale: 'xp_lane',
      plan: { type: 'fight', locale: 'xp_lane', reward: null, waves: [['xp_assassin']], region: 2 },
      nextRooms: [], cleared: false, hp: 80, maxHp: 100, qi: 1, intent: 0, intentVal: 0, coins: 20,
      perks: newPerks(), kills: 5, eliteKills: 0, bosses: 0, bossKilled: false, defy: 0,
      usedRevive: false, wine: false, ksShield: 0, ksRevenge: false, divineSchoolRun: null,
      visited: ['fight'], maps: [], shapes: [], usedPoolBosses: [], genBlessings: [],
      baseFoe: { hp: 1, dmg: 1, aggression: 1, calm: 0.6, attackers: 2 },
      mods: {
        dmgMul: 1, critBonus: 0, dartBonus: 0, startCoins: 0, hpBonus: 0, deathDefy: 0, startIntent: 0,
        windupMul: 1, startManual: false, poiseHeal: 0, firstStrikeBonus: 0, styleBonus: 0, dashCdMul: 1,
        counterBonus: 0, markedDmgBonus: 0, poiseDmgMul: 1, rareOddsBonus: 0, interestRate: 0,
      },
    };
    saveRunState(legacy);
    const loaded = loadRunSave()!;
    expect(loaded.startRegion).toBe(2);
    expect(loaded.chaseDepth).toBe(0);
    expect(loaded.clearedFloorIron).toBe(0);
    expect(loaded.clearedFirstIron).toBe(0);
  });

  it('B2 + B4: 杂兵三四刀可斩而首领保持厚血；重锋具备 3 秒冷却配置', () => {
    expect(Math.round(EDEFS.hj_blade.hp * regionScale(0, 'chapter').hp)).toBeLessThanOrEqual(34);
    expect(Math.round(EDEFS.hj_boss.hp * regionScale(0, 'chapter').hp)).toBeGreaterThanOrEqual(520);
    expect(Math.round(EDEFS.nr_chess_b.hp * regionScale(3, 'chapter').hp)).toBeLessThanOrEqual(160);
    expect(Math.round(EDEFS.nr4_boss.hp * regionScale(3, 'chapter').hp)).toBe(1728);
    expect(Math.round(EDEFS.nr4_boss.hp * regionScale(3, 'gauntlet').hp)).toBe(2912);

    const p = newPerks();
    applyBoon(p, 'heavyEdge', 2);
    expect(v(p, 'heavyEdge')).toBe(9);
    expect(v2(p, 'heavyEdge')).toBe(3);
  });

  it('B3: 第一章第三间战败即可带回可观残铁与药引，Steam 买断版单趟可买首项升级', () => {
    const base = runReward({ rooms: 3.3, elites: 0, boss: false, won: false, kills: 18 });
    const steam = runReward({ rooms: 3.3, elites: 0, boss: false, won: false, kills: 18 }, { premium: true });
    expect(base.iron).toBeGreaterThanOrEqual(14);
    expect(steam.iron).toBeGreaterThanOrEqual(18);
  });

  it('B5: 跨流派合璧牌同时计入两派套装，且首间三选一优先纯流派起手、持双流派后合璧牌可用', () => {
    const duoBoons = BOONS.filter(b => !!b.arch2);
    expect(duoBoons).toHaveLength(8);
    const p = newPerks();
    applyBoon(p, 'crimsonShade', 1); // blood + shadow
    const cnt = archCounts(p);
    expect(cnt.blood).toBe(1);
    expect(cnt.shadow).toBe(1);
    expect(cnt.poise).toBe(0);
    expect(cnt.gale).toBe(0);

    // Room 1 fresh 3-pick favors pure starters over Duo boons
    const open3 = drawBoons('any', 3, () => 0.5, newPerks());
    expect(open3).toHaveLength(3);
    expect(open3.every(x => !(x.boon as { arch2?: string }).arch2)).toBe(true);

    // Dynamic chase boon cap allows picking past 7 boons cleanly
    const chasePerks = newPerks();
    for (let i = 0; i < 8; i++) applyBoon(chasePerks, BOONS[i].id, 2);
    expect(drawBoons('any', 3, () => 0.4, chasePerks, undefined, null, null, null, boonCapFor(0))).toEqual([]);
    expect(drawBoons('any', 3, () => 0.4, chasePerks, undefined, null, null, null, boonCapFor(1))).toHaveLength(3);
    expect(Object.keys(ARCH_INFO)).toHaveLength(4);
  });

  it('B6: 拼刀按住设置可读写并持久化', () => {
    setClashHold(false);
    expect(getClashHold()).toBe(false);
    setClashHold(true);
    expect(getClashHold()).toBe(true);
    expect(mem.get('ub.clashHold')).toBe('1');
    setClashHold(false);
    expect(mem.get('ub.clashHold')).toBe('0');
  });
});
