import { describe, expect, it, vi } from 'vitest';
import { Hero, type HeroWorld } from '../src/present/act/hero';
import { FINE_WHITE } from '../src/present/act/heroineFine';
import { Input } from '../src/present/act/input';
import { regionScale } from '../src/present/act/flow';
import { foeBaseline, TUNE, ultimateBudget } from '../src/present/act/tune';
import { attackWindup, canStrike, canTargetFoe, damageFoe, dropTeles, EDEFS, FOE_AI, isRangedFoe, spawnFoe, startAttack, updateFoe, type Foe, type FoeWorld } from '../src/present/act/enemy';
import { chapterRoom } from '../src/present/act/campaign';
import { wavesFor } from '../src/present/act/run';
import { clock } from '../src/present/engine/clock';
import '../src/present/act/foes/north_ai';
import { WEAPON_ORDER } from '../src/present/act/weapons';
import { V3 } from '../src/present/engine/world';

vi.mock('../src/present/fx/skillFx', () => ({ fxAfterimage() {}, fxShock() {}, fxBolt() {} }));
vi.mock('../src/present/fx/fx', () => ({
  fxRing() {}, fxChips() {}, fxEmbers() {}, fxSparks() {}, fxSmoke() {}, fxFlare() {}, fxGlow() {}, trailSeg() {},
}));
vi.mock('../src/present/fx/blocks', () => ({ addBlock() {} }));
vi.mock('../src/present/act/slashArc', () => ({ slashArc: { line() {}, setWeaponPalette() {} } }));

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

describe('单章与乘胜追击的战斗数值', () => {
  it.each([30, 60, 120])('%i 帧下寒山无强化、不计浮动，前五次接触留血，重劈收掉首关刀手', hz => {
    const { hero, input, step, swing } = spar(hz);
    try {
      for (let i = 0; i < hz * 4 && swing.mock.calls.length < 6; i++) {
        if (!(i % Math.round(hz / 6))) input.hold('attack', 0.07);
        step(1);
      }
      const blows = swing.mock.calls.map(([o]) => o.dmg);
      expect(blows).toEqual([6, 6, 6, 5, 5, 19]);
      const hp = Math.round(EDEFS.hj_blade.hp * regionScale(0).hp);
      expect(blows.slice(0, 5).reduce((a, b) => a + b, 0)).toBeLessThan(hp);
      expect(blows.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(hp);
    } finally { hero.a.dispose(); }
  });

  it('四种佩刀 30 秒连续点按，验证无强化、无暴击、无顿帧下的招式输出', () => {
    const totals = WEAPON_ORDER.map(id => {
      const { hero, input, step, swing } = spar();
      try {
        hero.applyWeapon(id, 0);
        for (let i = 0; i < 180; i++) { input.hold('attack', 0.07); step(10); }
        return swing.mock.calls.reduce((total, [o]) => total + o.dmg, 0);
      } finally { hero.a.dispose(); }
    });
    expect(totals).toEqual([535, 644, 644, 416]);
  });

  it.each(WEAPON_ORDER)('%s 从空槽打满连段，按各自招式回气', id => {
    const { hero, input, step, swing } = spar();
    try {
      hero.applyWeapon(id, 0); hero.qi = 0;
      for (let i = 0; i < 30; i++) {
        input.hold('attack', 0.07); step(10);
        if (swing.mock.calls.some(([o]) => o.finalCut)) break;
      }
      expect(hero.qi).toBeCloseTo({ hanshan: 0.90, thunder: 0.782, frost: 1.02, blunt: 0.3975 }[id], 4);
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

  it('绝技按杂兵、精英、首领的血量占比结算，追击后期仍受招式威力上限约束', () => {
    const grunt = Math.round(EDEFS.hj_blade.hp * regionScale(0).hp);
    const boss = Math.round(EDEFS.cx_boss.hp * regionScale(4).hp);
    const gauntletBoss = Math.round(EDEFS.cx_boss.hp * regionScale(4, 'gauntlet').hp);
    expect(ultimateBudget(0, grunt, false, false)).toBe(24);
    expect(ultimateBudget(0, 80, false, true)).toBe(32);
    expect(ultimateBudget(0, 560, true, false)).toBe(73);
    expect(ultimateBudget(4, boss, true, false)).toBe(250);
    expect(ultimateBudget(4, gauntletBoss, true, false)).toBe(250);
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
      expect(f.dmg).toBe(37); // 19 × 1.96
      ai.windup!(f, world, 1/60, 0.1, 0.5);
      expect(f.teleYaw).toBe(0.5);
      f.t = f.dur;
      ai.windup!(f, world, 1/60, 1, -1.5);
      expect(f.yaw).toBe(0.5);
      expect(f.teleYaw).toBe(f.yaw);
      dropTeles(f);
    } finally { TUNE.enemyDmg = old; }
  });
});

// 固定种子、开阔平地。走真实敌人 AI、瞄准、弹道、命中、闪避和受伤保护，跳过渲染及房间机关。
function arena(region: number, kinds: string[], hz = 60) {
  const old = { ...TUNE }, k = regionScale(region), b = foeBaseline();
  Object.assign(TUNE, { enemyHp: k.hp, enemyDmg: k.dmg, aggression: b.aggression * k.quick,
    atkCalm: b.calm + k.calm, maxAttackers: k.attackers });
  let seed = 1212;
  const random = vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  const { hero, input, world, step } = spar(hz);
  const foes = kinds.map((kind, i) => {
    const a = i * Math.PI * 2 / kinds.length;
    const f = spawnFoe(kind.replace('*', ''), V3(-Math.sin(a), 0, -Math.cos(a)), hero.pos, kind.endsWith('*'));
    f.pos.multiplyScalar(isRangedFoe(f) ? 6 : 2.5);
    return f;
  });
  world.foes = foes;
  const pulls = vi.fn(), dark = vi.fn(), dodges = vi.fn();
  const hits: number[] = [], starts: number[] = [];
  const fw: FoeWorld = {
    foes, arrows: [], heroAlive: true, heroR: 0.38, heroY: 0, heroPos: hero.pos, heroDodge: false,
    clamp() {}, killFoe() {}, bleedDamage: () => 0, bleedSpill() {}, arrowHit() {},
    dodged: dodges, dark, pull: pulls, hurtHero(dmg, from) { if (hero.hurt(dmg, from)) hits.push(dmg); },
  };
  const dt = 1 / hz;
  clock.time += 3;
  function tick() {
    clock.time += dt;
    step(1);
    fw.heroAlive = hero.alive; fw.heroY = hero.y; fw.heroDodge = hero.dodgeWin;
    for (const f of foes.slice()) {
      const ready = f.st === 'move';
      updateFoe(f, fw, dt);
      if (ready && f.st === 'windup') starts.push(clock.time);
    }
    for (const a of fw.arrows.slice()) a.update(dt, fw);
    fw.arrows = fw.arrows.filter(a => !a.dead);
  }
  function dispose() {
    random.mockRestore();
    Object.assign(TUNE, old);
    for (const a of fw.arrows) a.kill();
    for (const f of foes) { dropTeles(f); f.a.dispose(); }
    hero.a.dispose();
  }
  return { fw, world, input, hero, foes, hits, starts, dark, pulls, dodges, tick, dispose };
}

describe('北道实战回归', () => {
  it.each(['nr_blowdart', 'nr_blowdart*'])('%s 全部弹道先有预警，遮挡时不开火', kind => {
    const { fw, foes: [f], tick, dispose } = arena(1, [kind]);
    try {
      fw.sees = () => false;
      for (let i = 0; i < 90; i++) tick();
      expect(f.st).toBe('move');
      fw.sees = () => true;
      tick();
      expect(f.st).toBe('windup');
      const angles = [0, ...f.extra.map(e => e.dy)];
      expect(angles).toHaveLength(f.elite ? 5 : 3);
      for (let i = 0; i < 60 && f.st === 'windup'; i++) tick();
      expect(fw.arrows).toHaveLength(angles.length);
      fw.arrows.forEach((a, i) => {
        expect(a.g.rotation.y).toBeCloseTo(f.teleYaw + angles[i]);
        expect(a.dmg).toBe(f.dmg);
      });
    } finally { dispose(); }
  });

  it.each([
    ['nr_lasso', 'snare'], ['nr4_boss', 'fanShove'], ['nr1_boss', 'chainYank'],
  ])('%s 绕至预警背后不会被强行位移', (kind, atk) => {
    const { fw, foes: [f], pulls, dispose } = arena(0, [kind]);
    try {
      f.pos.set(0, 0, 1.8);
      startAttack(f, fw, atk === 'fanShove' ? { k: 'cone', r: 4, half: 1.3 } : { k: 'rect', len: 7.4, w: 1.05 }, 0.7, 9, 0, { atk });
      f.yaw = 0;
      FOE_AI[kind]!.strike!(f, fw);
      expect(pulls).not.toHaveBeenCalled();
      fw.heroPos.z = 4.6;
      FOE_AI[kind]!.strike!(f, fw);
      expect(pulls).toHaveBeenCalledTimes(1);
    } finally { dispose(); }
  });

  it('厉锋锁链被反制后清掉预警，释放攻击名额并露出破绽', () => {
    const { fw, foes: [f], pulls, hits, dispose } = arena(0, ['nr1_boss']);
    try {
      fw.heroParry = true;
      startAttack(f, fw, { k: 'rect', len: 8.6, w: 1.35 }, 0.68, 14, 0, { atk: 'chainYank' });
      FOE_AI.nr1_boss!.strike!(f, fw);
      expect(f.st).toBe('stagger');
      expect(f.poise).toBe(f.d.poise - 34);
      expect(f.attacking).toBe(false);
      expect(f.tele).toBeNull();
      expect(pulls).not.toHaveBeenCalled();
      expect(hits).toEqual([]);
    } finally { dispose(); }
  });

  it.each([0, 1, 2, 3])('北道第 %i 区首领按本区条件破阵，进入末段后可击杀', region => {
    const { waves } = chapterRoom('north', region, 6);
    const { foes, dark, tick, dispose } = arena(region, waves[waves.length - 1]);
    try {
      const [f] = foes;
      const strike = (o: Foe) => damageFoe(o, o.maxHp * 2, V3(), { dot: true });
      expect(strike(f)).toBe(false);
      expect(f.hp).toBe(Math.floor(f.maxHp * [0.6, 0.65, 0.62, 0.66][region]));
      tick();
      const adds = foes.slice(1);
      expect(adds).toHaveLength([3, 3, 2, 2][region]);
      if (region < 2) {
        expect(f.mem.barrier).toBe(1);
        const hp = f.hp;
        expect(strike(f)).toBe(false);
        expect(f.hp).toBe(hp);
        // 厉锋要破整队，殷毒只需两只毒鼎，试药夫存活不拦截转场。
        const targets = region === 0 ? adds : adds.filter(a => a.kind === 'totem_cauldron');
        expect(targets).toHaveLength(region === 0 ? 3 : 2);
        for (const add of targets) expect(strike(add)).toBe(true);
        tick();
        expect(f.st).toBe('stagger');
      }
      expect(f.mem.barrier ?? 0).toBe(0);
      expect(f.inv).toBe(0);
      expect(f.phase).toBe(2);
      if (region > 0) {
        // 铁镇、谢渊在援军掩护时也可直接抢攻，末段不再强制等待。
        expect(adds.some(a => a.st !== 'dead')).toBe(true);
        expect(strike(f)).toBe(false);
        expect(f.hp).toBe(Math.floor(f.maxHp * (region === 3 ? 0.33 : 0.30)));
        tick();
        expect(f.phase).toBe(3);
        expect(f.mem.barrier ?? 0).toBe(0);
        expect(f.inv).toBe(0);
      }
      expect(dark.mock.calls).toEqual(region === 3 ? [[1]] : []);
      expect(strike(f)).toBe(true);
    } finally { dispose(); }
  });

  it.each([30, 60, 120])('%i 帧下北道押差起手后，末段横闪可离开锁定位置', hz => {
    const { foes: [f], hero, world, input, tick, hits, dispose } = arena(0, ['nr_jailer'], hz);
    try {
      for (let i = 0; i < 2 * hz && !(f.st === 'windup' && f.dur - f.t < 0.14); i++) tick();
      expect(f.st).toBe('windup');
      const locked = f.teleYaw;
      world.stickWorld = () => V3(1, 0, 0);
      input.hold('dash', 0.05);
      tick();
      expect(hero.st).toBe('dash');
      for (let i = 0; i < hz * 0.2; i++) tick();
      expect(f.st).toBe('strike');
      expect(f.teleYaw).toBe(locked);
      expect(Math.abs(hero.pos.x)).toBeGreaterThan(2.5);
      expect(hits).toEqual([]);
    } finally { dispose(); }
  });

  // 回放 5eb0c191 在种子 1212 下的站桩开局。模型建模和缓存命中会消耗不同数量的
  // Math.random（包括 Three.js UUID），两种操作必须用同一份 AI 初态才能比较承伤。
  type Opening = readonly (readonly [cooldownSeconds: number, strafe: -1 | 1])[];
  const eliteOpenings: Opening[] = [
    [[0.581216, 1], [0.516607, 1], [1.079291, 1]],
    [[0.684938, -1], [0.661971, -1], [1.000506, -1]],
    [[0.581216, 1], [0.516607, 1], [1.079291, 1]],
    [[0.726261, -1], [1.154423, -1], [1.062328, 1]],
  ];

  function eliteLoss(region: number, opening: Opening, evade: boolean, hz = 60, kinds = chapterRoom('north', region, 4).waves[1]) {
    const { foes, world, hero, hits, starts, input, tick, dispose } = arena(region, kinds, hz);
    let peak = 0, ranged = 0;
    try {
      expect(foes).toHaveLength(opening.length);
      opening.forEach(([cd, strafe], i) => { foes[i].cd = cd; foes[i].strafe = strafe; });
      for (let i = 0; i < hz * 6 && hero.alive; i++) {
        if (evade && hero.dashCd <= 0 && foes.some(f => f.st === 'windup' && f.dur - f.t < 0.14)) {
          const dir = hero.pos.x > 0 ? -1 : 1;
          world.stickWorld = () => V3(dir, 0, 0);
          input.hold('dash', 0.04);
        } else world.stickWorld = () => V3();
        tick();
        const active = foes.filter(f => f.attacking);
        peak = Math.max(peak, active.length);
        ranged = Math.max(ranged, active.filter(isRangedFoe).length);
      }
      expect(hero.alive, hits.join(',')).toBe(true);
      expect(starts.length).toBeGreaterThanOrEqual(4);
      if (evade) expect(hero.dashN).toBeGreaterThanOrEqual(3);
      expect(peak).toBeLessThanOrEqual(TUNE.maxAttackers);
      expect(ranged).toBeLessThanOrEqual(TUNE.maxAttackers >= 3 ? 2 : 1);
      for (let i = 1; i < starts.length; i++) expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(TUNE.dashCd + 1 / 30);
      return TUNE.heroHp - hero.hp;
    } finally { dispose(); }
  }

  it.each([0, 1, 2, 3])('北道第 %i 区精英波，连续 6 秒压力与闪避响应', region => {
    const opening = eliteOpenings[region];
    const idle = eliteLoss(region, opening, false);
    const dodging = eliteLoss(region, opening, true);
    // 站桩应有压力且不被秒杀，按预警横闪至少消除一半承伤。
    expect(idle).toBeGreaterThanOrEqual([30, 40, 50, 60][region]);
    expect(dodging).toBeLessThan(idle / 2);
  });

  it.each([30, 60, 120])('%i 帧，北道棋庭白棋先手、黑棋连续重压时，六秒内按预警横闪仍能保留过半生命', hz => {
    const whiteFirst: Opening = [[0.726261, -1], [0.644144, 1], [0.769165, -1]];
    expect(eliteLoss(3, whiteFirst, true, hz)).toBeLessThan(TUNE.heroHp / 2);
  });

  it.each([30, 60, 120])('%i 帧，实际随机精英门四人末波，快慢招交错时按预警横闪能保留过半生命', hz => {
    for (const region of [2, 3]) {
      const wave = wavesFor('elite', 4, () => .7, region, 'north')[1];
      const opening: Opening = [[.82, -1], [.532, 1], [.73, -1], [1.1, 1]];
      expect(eliteLoss(region, opening, true, hz, wave)).toBeLessThan(TUNE.heroHp / 2);
    }
  });
});
