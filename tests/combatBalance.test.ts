import { describe, expect, it, vi } from 'vitest';
import { Hero, type HeroWorld } from '../src/present/act/hero';
import { FINE_WHITE } from '../src/present/act/heroineFine';
import { Input } from '../src/present/act/input';
import { regionScale } from '../src/present/act/flow';
import { foeBaseline, TUNE, ultimateBudget } from '../src/present/act/tune';
import { attackWindup, canStrike, canTargetFoe, damageFoe, EDEFS, FOE_AI, type Foe, type FoeWorld } from '../src/present/act/enemy';
import '../src/present/act/foes/north_ai';
import { WEAPON_ORDER } from '../src/present/act/weapons';
import { V3 } from '../src/present/engine/world';

vi.mock('../src/present/fx/skillFx', () => ({ fxAfterimage: () => {} }));
vi.mock('../src/present/act/tele', async importOriginal => ({
  ...await importOriginal<typeof import('../src/present/act/tele')>(),
  Tele: class { set() {} },
}));

// 运行真实按键、计时器与招式状态机，替换场景的残影、碰撞与命中回调。
function spar(hz = 60) {
  const hero = new Hero(V3(), FINE_WHITE), input = new Input();
  const swing = vi.fn<HeroWorld['swing']>(() => 1);
  const dart = vi.fn<HeroWorld['dart']>();
  const world = { stickWorld: () => V3(), clamp: () => {}, foes: [], swing, dart } as unknown as HeroWorld;
  const step = (frames: number) => {
    for (let i = 0; i < frames; i++) { input.frame(1 / hz); hero.update(1 / hz, input, world); }
  };
  return { hero, input, world, swing, dart, step };
}

describe('主线战斗与千里独行', () => {
  it.each([30, 60, 120])('%i 帧下寒山完整连斩稳定，首关刀手四次接触倒下', hz => {
    const { hero, input, step, swing } = spar(hz);
    try {
      for (let i = 0; i < hz * 4 && swing.mock.calls.length < 6; i++) {
        if (!(i % Math.round(hz / 6))) input.hold('attack', 0.07);
        step(1);
      }
      const blows = swing.mock.calls.map(([o]) => o.dmg);
      expect(blows).toEqual([8, 8, 8, 6, 6, 23]);
      const hp = Math.round(EDEFS.hj_blade.hp * regionScale(0).hp);
      expect(blows.slice(0, 3).reduce((a, b) => a + b, 0)).toBeLessThan(hp);
      expect(blows.slice(0, 4).reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(hp);
    } finally { hero.a.dispose(); }
  });

  it('四种佩刀 30 秒连续点按，验证无强化、无暴击、无顿帧下的招式输出', () => {
    const dps = WEAPON_ORDER.map(id => {
      const { hero, input, step, swing } = spar();
      try {
        hero.applyWeapon(id, 0);
        for (let i = 0; i < 180; i++) { input.hold('attack', 0.07); step(10); }
        return swing.mock.calls.reduce((total, [o]) => total + o.dmg, 0) / 30;
      } finally { hero.a.dispose(); }
    });
    expect(Math.min(...dps), JSON.stringify(dps)).toBeGreaterThan(20);
    expect(Math.max(...dps), JSON.stringify(dps)).toBeLessThan(Math.min(...dps) * 1.30);
  });

  it.each(WEAPON_ORDER)('%s 从空槽打满连段可接藏锋，无锋需两套短连', id => {
    const { hero, input, step, swing } = spar();
    try {
      hero.applyWeapon(id, 0); hero.qi = 0;
      const needed = id === 'blunt' ? 2 : 1;
      for (let i = 0; i < 30; i++) {
        input.hold('attack', 0.07); step(10);
        if (swing.mock.calls.filter(([o]) => o.finalCut).length >= needed) break;
      }
      expect(hero.qi).toBeGreaterThanOrEqual(1 - 1e-6);
      expect(hero.qi).toBeLessThan(1.1);
    } finally { hero.a.dispose(); }
  });

  it('遁形、进场、无敌阶段的敌人不应抢占绝技和飞镖的自动选敌', () => {
    const f = { st: 'move', inv: 0, mem: {} } as Foe;
    expect(canTargetFoe(f)).toBe(true);
    expect(canTargetFoe({ ...f, st: 'enter' })).toBe(false);
    expect(canTargetFoe({ ...f, inv: 1.5 })).toBe(false);
    expect(canTargetFoe({ ...f, mem: { hidden: 1 } })).toBe(false);
    expect(canTargetFoe({ ...f, mem: { staged: true } })).toBe(false);
  });

  it('流血与多段伤害同帧结算不会越过首领阶段，转阶段后可正常扣血', () => {
    const f = { kind: 'hj_boss', d: EDEFS.hj_boss, hp: 526, maxHp: 526, st: 'move', phase: 1, mem: {}, pos: V3() } as Foe;
    damageFoe(f, 350, V3(), { dot: true });
    expect(f.hp).toBe(347);
    damageFoe(f, 360, V3(), { dot: true });
    expect(f.hp).toBe(347);
    expect(f.lastDmg).toBe(0);
    f.phase = 2;
    damageFoe(f, 10, V3(), { dot: true });
    expect(f.hp).toBe(337);
  });

  it('闪过目标后按斩能自动回身反击，按错方向、冲刺尾窗也不会抢成穿风斩', () => {
    const { hero, input, step, world, swing } = spar();
    try {
      world.stickWorld = () => V3(0, 0, 1);
      world.foes.push({ pos: V3(0, 0, 1.2), st: 'move', d: EDEFS.hj_blade } as Foe);
      input.hold('dash', 0.06); step(8);
      expect(hero.st).toBe('dash');
      hero.counterT = TUNE.counterTime;
      expect(hero.canDashCut).toBe(false);
      input.hold('attack', 0.05); step(20);
      expect(swing).toHaveBeenCalledTimes(1);
      expect(swing.mock.calls[0][0].counter).toBe(true);
      expect(Math.cos(swing.mock.calls[0][0].yaw)).toBeLessThan(-0.95);
      expect(hero.counterT).toBe(0);
    } finally { hero.a.dispose(); }
  });

  it('飞镖冷却最后 120ms 松手，紧接一刀仍发出且只扣一枚', () => {
    const { hero, input, step, dart } = spar();
    try {
      hero.dartCd = 0.15;
      input.hold('special', 0.055); step(8);
      expect(dart).not.toHaveBeenCalled();
      input.hold('attack', 0.035); step(24);
      expect(dart).toHaveBeenCalledTimes(1);
      expect(hero.dartAmmo).toBe(TUNE.dartCharges - 1);
    } finally { hero.a.dispose(); }
  });

  it('护心减伤只结算一次，受击后首个冲刺输入可以在 120ms 硬直后出手', () => {
    const { hero, input, step } = spar();
    try {
      hero.godModeDr = 0.5;
      const loss = hero.incomingDamage(20);
      expect(loss).toBe(10);
      expect(hero.hurt(loss, V3(1, 0, 0), true)).toBe(true);
      expect(hero.hp).toBe(90);
      input.hold('dash', 0.03); step(5);
      expect(hero.st).toBe('hurt');
      step(4);
      expect(hero.st).toBe('dash');
      expect(hero.hurt(20, V3())).toBe(false);
    } finally { hero.a.dispose(); }
  });

  it('三枚杀意能清掉常规杂兵并保留首领阶段，千里独行后期有独立伤害上限', () => {
    const grunt = Math.round(EDEFS.hj_blade.hp * regionScale(0).hp);
    const boss = Math.round(EDEFS.cx_boss.hp * regionScale(4).hp);
    const gauntletBoss = Math.round(EDEFS.cx_boss.hp * regionScale(4, 'gauntlet').hp);
    expect(ultimateBudget(0, grunt, false, false, 0.96)).toBeGreaterThanOrEqual(grunt);
    expect(ultimateBudget(0, 80, false, true)).toBe(40);
    expect(ultimateBudget(4, boss, true, false)).toBe(217);
    expect(ultimateBudget(4, gauntletBoss, true, false)).toBe(264);
  });

  it('序章与旧局可变倍率不影响新局，快招和重招留足反应时间，近远程共用人数上限', () => {
    const old = { ...TUNE };
    try {
      TUNE.enemyHp = 0.85; TUNE.enemyDmg = 0.72; TUNE.aggression = 2; TUNE.atkCalm = 1.65;
      expect(foeBaseline()).toEqual({ hp: 1, dmg: 1, aggression: 0.95, calm: 0.72, attackers: 2 });
      expect(attackWindup(0.32, 10, true, 2)).toBe(0.40);
      expect(attackWindup(0.60, 18, true, 2)).toBe(0.54);
      const bow = { kind: 'hj_archer', role: 'archer', st: 'windup', d: EDEFS.hj_archer, attacking: true };
      const blade = { kind: 'hj_blade', role: 'blade', st: 'move', d: EDEFS.hj_blade, cd: 0 } as Foe;
      const w = { heroAlive: true, foes: [bow, blade] } as unknown as FoeWorld;
      TUNE.maxAttackers = 1;
      expect(canStrike(blade, w)).toBe(false);
      TUNE.maxAttackers = 2;
      expect(canStrike(blade, w)).toBe(true);
      w.foes.push({ ...blade, attacking: true, st: 'windup' });
      expect(canStrike(blade, w)).toBe(false);
    } finally { Object.assign(TUNE, old); }
  });

  it('北道黑棋卫只乘一次章节伤害，金光亮起后转向锁定，出招朝向与预警一致', () => {
    const old = TUNE.enemyDmg;
    const f = {
      kind: 'nr_chess_b', role: 'ext', d: EDEFS.nr_chess_b, cd: 0, phase: 1, yaw: 0,
      pos: V3(), vel: V3(), telePos: V3(), strafe: 1, extra: [], st: 'move',
      a: { tint: () => {}, setRunning: () => {}, play: () => {} },
    } as unknown as Foe;
    const world = { heroAlive: true, foes: [f] } as unknown as FoeWorld;
    const ai = FOE_AI.nr_chess_b!;
    try {
      TUNE.enemyDmg = regionScale(3, 'gauntlet').dmg;
      ai.think(f, world, 1/60, 2, V3(0, 0, 1), 0);
      expect(f.dmg).toBe(27); // 19 × 1.40
      ai.windup!(f, world, 1/60, 0.1, 0.5);
      expect(f.teleYaw).toBe(0.5);
      f.t = f.dur;
      ai.windup!(f, world, 1/60, 1, -1.5);
      expect(f.yaw).toBe(0.5);
      expect(f.teleYaw).toBe(f.yaw);
    } finally { TUNE.enemyDmg = old; }
  });
});
