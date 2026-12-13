import { afterEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { ActShow } from '../src/present/act/show';
import { TUNE } from '../src/present/act/tune';
import { clock } from '../src/present/engine/clock';
import { Barks } from '../src/present/act/barks';
import { applyBoon, newPerks } from '../src/present/act/boons';
import { bossGateFloor, dropTeles, spawnFoe } from '../src/present/act/enemy';
import { installR45 } from '../src/present/act/regions/r45_hook';
import { popPix } from '../src/present/v2/pix';

vi.mock('../src/present/v2/pix', async original => ({
  ...await original<typeof import('../src/present/v2/pix')>(), popPix: vi.fn(),
}));
vi.mock('../src/present/fx/fx', async original => ({
  ...await original<typeof import('../src/present/fx/fx')>(), fxImpact: vi.fn(), fxChips: vi.fn(),
}));
vi.mock('../src/present/act/blood', () => ({ blood: { spray: vi.fn() } }));

const say = Barks.prototype.say;
const dispose: Array<() => void> = [];
afterEach(() => {
  while (dispose.length) dispose.pop()!();
  Barks.prototype.say = say;
  vi.clearAllMocks();
});

it('连跳章节、首关重试不会叠乘上次的系数', () => {
  const base = { hp: TUNE.enemyHp, dmg: TUNE.enemyDmg, aggression: TUNE.aggression, attackers: TUNE.maxAttackers, calm: TUNE.atkCalm };
  const act = Object.assign(Object.create(ActShow.prototype), { runMode: 'chapter', room: 0, baseFoe: base });
  try {
    for (const ri of [0, 3, 2, 4, 4]) {
      act.region = ri; act.scaleFoes(ri);
      act.unscaleFoes();
      expect([TUNE.enemyHp, TUNE.enemyDmg, TUNE.aggression, TUNE.maxAttackers, TUNE.atkCalm])
        .toEqual([base.hp, base.dmg, base.aggression, base.attackers, base.calm]);
    }
  } finally { act.unscaleFoes(); }
});

it('同一故事路线独立出征与乘胜追击采用不同标尺，连续进房不累乘，归窑后首间恢复缓冲', () => {
  const base = { hp: 1, dmg: 1, aggression: 0.95, attackers: 2, calm: 0.72 };
  const act = Object.assign(Object.create(ActShow.prototype), { runMode: 'chapter', room: 3, region: 4, baseFoe: base });
  try {
    act.chaseDepth = 0;
    act.scaleFoes(4);
    expect(TUNE).toMatchObject({ enemyHp: 1.85, enemyDmg: 1.70, maxAttackers: 4 });
    act.chaseDepth = 1;
    act.scaleFoes(4);
    act.scaleFoes(4);
    expect(TUNE).toMatchObject({ enemyHp: 3, enemyDmg: 2.25, maxAttackers: 4 });
    act.unscaleFoes();
    act.chaseDepth = act.room = 0;
    act.scaleFoes(0);
    expect(TUNE).toMatchObject({ enemyHp: 1, enemyDmg: 1.10, maxAttackers: 1, atkCalm: 1.55 });
    expect(TUNE.aggression).toBeCloseTo(0.95 * 0.88);
  } finally { act.unscaleFoes(); }
});

// Use the real hit path, including the region hook that wraps hitFoe. Omit the renderer and cutscenes.
function setup(kind: 'nr4_boss' | 'hj_boss' | 'cx_boss') {
  const from = new Vector3(0, 0, 5);
  const boss = spawnFoe(kind, new Vector3(), from);
  boss.st = 'move';
  dispose.push(() => { dropTeles(boss); boss.a.dispose(); });
  const tally = vi.fn(), killFoe = vi.fn(), perks = newPerks();
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    foes: [boss], hero: { pos: from, moves: {} }, heroWorld: {}, foeWorld: {}, hud: { update: vi.fn() },
    comboHits: 0, comboKinds: [], pinned: new Map(), darts: [], genBlessings: new Set(), northBuffs: new Set(),
    mods: { dmgMul: 1, critBonus: 0, styleBonus: 0, poiseDmgMul: 1 }, perks, tally, killFoe,
    drinkHeal: vi.fn(), shakeAt: vi.fn(), splitScreen: vi.fn(), ultPopAvoid: (p: Vector3) => p,
    separate: vi.fn(), pushed: vi.fn(), frame: vi.fn(), buildRoom: vi.fn(), bot: vi.fn(),
  });
  installR45(show);
  const hit = (n: number, prev?: number) => show['hitFoe'](boss, n, from,
    { kind: prev == null ? 'ultTick' : 'ult', knock: 0, heavy: prev != null, silentPop: prev == null, popAdd: prev });
  return { show, boss, tally, killFoe, perks, hit };
}

it('地区喊话换词后仍能区分杂兵闲话和首领提示', () => {
  const speak = vi.fn();
  Barks.prototype.say = speak;
  const { show } = setup('hj_boss');
  Object.assign(show, { locale: 'nr1_yard' });
  const head = () => new Vector3();
  const barks = Object.create(Barks.prototype) as Barks;
  barks.say(head, undefined, true);
  barks.say(head, '提示');
  expect(speak).toHaveBeenNthCalledWith(1, head, expect.any(String), true);
  expect(speak).toHaveBeenNthCalledWith(2, head, '提示', false);
});

describe('首领战斗结算', () => {
  it.each([
    ['寒山', [5, 5, 5, 5, 5, 5, 5, 5, 33]],
    ['惊雷', [18, 18, 45]],
    ['霜鳞', [11, 11, 11, 36]],
    ['无锋', [93]],
  ] as const)('%s在首领转阶段前只剩一点可扣时返还杀意，不重复计入尾刀', (_, hits) => {
    const { show, boss, hit } = setup('hj_boss');
    const floor = bossGateFloor(boss);
    boss.hp = floor + 1;
    Object.assign(show, { intent: 0, intentVal: 0, ultDamage: { landed: 0, blocked: 0 } });
    let actual = 0;
    for (const [i, n] of hits.entries()) actual += hit(n, i === hits.length - 1 ? actual : undefined);
    expect(actual).toBe(1);
    expect(boss.hp).toBe(floor);
    expect(show['ultTarget'](boss, show.hero)).toBe(false);
    show['settleUltDamage']();
    const total = hits.reduce<number>((a, b) => a + b, 0);
    expect(show['intentVal']).toBeCloseTo(3 * (total - 1) / total);
    expect(show.hud.intent).toBe(2);
    show['settleUltDamage']();
    expect(show.intent).toBe(2);
  });

  it('正常命中不退，群伤按整招折算，已有积攒保留且不受锻刀加成', () => {
    const { show, boss, hit } = setup('hj_boss');
    Object.assign(show, { intent: 0, intentVal: 0, ultDamage: { landed: 0, blocked: 0 } });
    hit(73, 0);
    show['settleUltDamage']();
    expect(show['intentVal']).toBe(0);
    Object.assign(show.hero, { weaponId: 'hanshan', weaponLv: 3 });
    Object.assign(show, { intentVal: 0.5, ultDamage: { landed: 27, blocked: 0 } });
    boss.hp = bossGateFloor(boss) + 23;
    hit(73, 0);
    show['settleUltDamage']();
    expect(show['intentVal']).toBeCloseTo(2);
    expect(show.hud.intent).toBe(2);
  });

  it('识破、破势和完闪养气共用六秒冷却，同击不重复治疗', () => {
    const { show } = setup('hj_boss');
    const healHero = vi.fn();
    Object.assign(show, { healHero, poiseHealAt: clock.time - 9 });
    show['triggerPoiseHeal']();
    expect(healHero).not.toHaveBeenCalled();
    show['mods'].poiseHeal = 5;
    show['triggerPoiseHeal']();
    show['triggerPoiseHeal']();
    expect(healHero).toHaveBeenCalledTimes(1);
    expect(healHero).toHaveBeenCalledWith(5);
    show['poiseHealAt'] = clock.time - 6;
    show['triggerPoiseHeal']();
    expect(healHero).toHaveBeenCalledTimes(2);
  });

  it('大招连续多段只累计实际扣血，锁血后的收招仍能显示已累计的伤害', () => {
    const { boss, hit, tally } = setup('nr4_boss');
    const limit = bossGateFloor(boss);
    boss.hp = limit + 25;
    const total = hit(10) + hit(50) + hit(50);
    expect(total).toBe(25);
    expect(hit(500, total)).toBe(0);
    expect(boss.hp).toBe(limit);
    expect(tally.mock.calls.map(call => call[1])).toEqual([10, 15]);
    expect(vi.mocked(popPix).mock.calls.map(call => call[0])).toEqual(['25']);
  });

  it.each([['bleed', 'bleedBurst'], ['shadowMark', 'shadowBurst']])('%s 同一刀追加爆发按剩余可扣血量统计', (boon, source) => {
    const { boss, perks, hit, tally } = setup('nr4_boss');
    applyBoon(perks, boon);
    if (boon === 'bleed') boss.bleed = 5;
    else boss.mem.smark = 1;
    const limit = bossGateFloor(boss);
    boss.hp = limit + 13;
    expect(hit(10, 0)).toBe(10);
    expect(boss.hp).toBe(limit);
    expect(tally).toHaveBeenCalledWith(source, 3, boss);
    expect(vi.mocked(popPix).mock.calls.map(call => call[0])).toContain('3');
  });

  it('序章崔玄只扣到剧情血线', () => {
    const { show, boss, hit, killFoe } = setup('cx_boss');
    boss.mem.noHide = true;
    show['prologue'] = 4;
    const floor = Math.ceil(boss.maxHp * .25);
    expect(hit(boss.maxHp * 2)).toBe(boss.maxHp - floor);
    expect(boss.hp).toBe(floor);
    expect(killFoe).not.toHaveBeenCalled();
  });

  it('石雷反劈非致死保留跪地，致死只结算一次且立刻退出战斗', () => {
    const { show, boss, killFoe } = setup('hj_boss');
    boss.phase = 3; boss.hp = 15;
    show['handleTempleSkyCallCatch'](boss, 10, 2);
    expect(boss.st).toBe('stagger');
    expect(boss.brokenT).toBe(2);
    boss.attacking = true;
    boss.lunge = new Vector3(3, 0, 0);
    show['handleTempleSkyCallCatch'](boss, 10, 2);
    show['handleTempleSkyCallCatch'](boss, 10, 2);
    expect(boss.hp).toBe(0);
    expect(boss.lastDmg).toBe(5);
    expect(boss.st).toBe('dead');
    expect(boss.attacking).toBe(false);
    expect(boss.lunge).toBeNull();
    expect(killFoe).toHaveBeenCalledOnce();
  });
});
