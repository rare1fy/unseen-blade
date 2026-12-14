import { afterEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { EDEFS, FOE_AI, Shockwave, Thunder, bossGateFloor, canStrike, damageFoe, dropTeles, fx_, spawnFoe, updateFoe, type FoeWorld } from '../src/present/act/enemy';
import { clock } from '../src/present/engine/clock';
import { TUNE } from '../src/present/act/tune';
import { NORTH_REGIONS, REGIONS } from '../src/present/act/regions';
import { BOSS_POOL_IDS, resolveBossRoomWaves } from '../src/present/act/bossPool';
import { cueLog, setpieceAudioLog } from '../src/audio/cues';
import { audio } from '../src/audio/audio';
import { GroundBlow, r45Clear } from '../src/present/act/foes/r45_ai';
import { stepGuardianArena } from '../src/present/act/guardianArena';
import { mapStage, MAP_BY_ID } from '../src/present/asm/roomMaps';
import { setStage, stageNow } from '../src/present/scenes/props';
import '../src/present/act/foes/hj_models';
import '../src/present/act/foes/ly_models';
import '../src/present/act/foes/xp_models';
import '../src/present/act/foes/ly_ai';
import '../src/present/act/foes/xp_ai';

// The headless scene has no trail or afterimage emitters. Keep the simulation, telegraphs and impacts live.
vi.mock('../src/present/fx/fx', async original => ({
  ...await original<typeof import('../src/present/fx/fx')>(), trailSeg: vi.fn(),
}));
vi.mock('../src/present/fx/skillFx', async original => ({
  ...await original<typeof import('../src/present/fx/skillFx')>(), fxAfterimage: vi.fn(),
}));
vi.mock('../src/present/act/slashArc', () => ({ slashArc: { line: vi.fn() } }));

const dispose: Array<() => void> = [];
afterEach(() => { while (dispose.length) dispose.pop()!(); });

const gates = {
  hj_boss: [0.66, 0.33], ly_boss: [0.66, 0.32], xp_boss: [0.65, 0.30],
  wl_boss: [0.65, 0.33], cx_boss: [0.66, 0.33],
  nr1_boss: [0.60], nr2_boss: [0.65, 0.30], nr3_boss: [0.62, 0.30], nr4_boss: [0.66, 0.33],
};
function setup(kind: keyof typeof gates) {
  // 攻击名额的错峰和收招间隔读全局游戏时间。新房间让上一场的间隔自然走完。
  clock.time += 2;
  const heroPos = new Vector3(0, 0, 6);
  const boss = spawnFoe(kind, new Vector3(), heroPos);
  boss.st = 'move'; boss.inv = 0; boss.cd = 0; boss.yaw = 0;
  const dark = vi.fn(), onBossPhase2 = vi.fn(), hurtHero = vi.fn(), dodged = vi.fn();
  const world: FoeWorld = {
    heroPos, heroR: 0.38, heroAlive: true, heroY: 0, heroDodge: false, dark, hurtHero, dodged, onBossPhase2,
    killFoe: () => {}, bleedDamage: () => 0, bleedSpill: () => {}, foes: [boss], arrows: [],
    clamp: () => {}, arrowHit: () => {},
  };
  const ai = FOE_AI[kind]!;
  dispose.push(() => {
    for (const a of world.arrows) a.kill();
    for (const f of world.foes) { dropTeles(f); f.a.dispose(); }
  });
  const tick = (dt = 1 / 60) => {
    clock.time += dt;
    updateFoe(boss, world, dt);
  };
  const phase = (ratio: number) => {
    boss.hp = Math.floor(boss.maxHp * ratio);
    clock.time += 1 / 60;
    ai.tick!(boss, world, 1 / 60);
  };
  return { boss, ai, world, tick, phase, onBossPhase2, hurtHero, dark, dodged };
}

describe('乌林和藏刀阁的追击与反制', () => {
  it('崔玄在墙角叠加围阵和连珠，仍然给白子留出可站入的气眼', () => {
    const { boss, world, ai } = setup('cx_boss');
    Object.assign(fx_(boss), { init: 1 });
    world.clamp = (p, radius) => { p.x = Math.min(10 - radius, p.x); p.z = Math.min(10 - radius, p.z); };
    world.heroPos.set(9.5, 0, 9.5);
    boss.phase = 2; boss.mem.barrier = 1; boss.mem.barPulseT = 0; boss.mem.fleeT = 5; boss.mem.barStep = 2;
    ai.tick!(boss, world, .01);
    const blows = world.arrows as GroundBlow[];
    expect(blows.length).toBeGreaterThan(5);
    let safe = false;
    for (let i = 0; i < 180; i++) {
      const x = world.heroPos.x + Math.cos(Math.PI * i / 90) * 3.2;
      const z = world.heroPos.z + Math.sin(Math.PI * i / 90) * 3.2;
      if (x > 9.5 || z > 9.5) continue;
      safe ||= blows.every(b => b.area.s.k === 'circle' && Math.hypot(x - b.area.x, z - b.area.z) > b.area.s.r + world.heroR + .3);
    }
    expect(safe).toBe(true);
  });

  it('周默横索可跳，纵向火道只追前半程，横移后不再转弯', () => {
    const { boss, world, ai, hurtHero, dodged } = setup('wl_boss');
    boss.phase = 2; boss.mem.gate1 = boss.mem.gate2 = true;
    Object.assign(fx_(boss), { init: 1, calls: 1, fire: 10, crossfire: .01 });
    ai.tick!(boss, world, .02);
    const [line, lane] = world.arrows as GroundBlow[];
    expect(line.area.low).toBe(true);
    expect(lane.area.low).toBe(false);
    world.heroY = 2;
    line.update(.94, world);
    expect(dodged).toHaveBeenCalledOnce();
    world.heroPos.x = 3;
    lane.update(1, world);
    expect(lane.area.x).toBe(3);
    world.heroPos.x = -1; world.heroY = 0;
    lane.update(.55, world);
    expect(lane.area.x).toBe(3);
    lane.update(.4, world);
    expect(hurtHero).not.toHaveBeenCalled();
  });

  it('崔玄拔刀后追击远端，近身才转向回切，序章不追击', () => {
    const { boss, world, ai } = setup('cx_boss');
    const aggression = TUNE.aggression;
    dispose.push(() => { TUNE.aggression = aggression; });
    TUNE.aggression = 2;
    boss.phase = 2; world.heroPos.z = 10;
    const think = () => ai.think!(boss, world, .016, 10, new Vector3(0, 0, 1), 0);
    boss.mem.prologueBoss = true;
    think();
    expect(boss.st).toBe('move');
    boss.mem.prologueBoss = false;
    think();
    expect(boss.atk).toBe('lunge');
    expect(boss.dur).toBeGreaterThanOrEqual(.8);
    expect(ai.follow!(boss, world, Math.PI)).toBe(false);
    world.heroPos.z = -2;
    expect(ai.follow!(boss, world, Math.PI)).toBe(true);
    expect(boss.atk).toBe('cut');
    expect(boss.dur).toBeGreaterThanOrEqual(.6);
  });

  it('崔玄灭灯追身会锁定旧方向，破势能逼出本体并停止追身', () => {
    const { boss, world, ai } = setup('cx_boss');
    boss.phase = 3;
    Object.assign(fx_(boss), { init: 1, hid: 1, dark: 1 });
    boss.mem.hidden = true; boss.a.root.visible = false;
    ai.tick!(boss, world, .016);
    expect(boss.atk).toBe('lunge');
    expect(boss.dur).toBeGreaterThanOrEqual(1.02);
    expect(boss.tele!.g.visible).toBe(false);
    const yaw = boss.teleYaw;
    world.heroPos.x = 4; boss.t = .55;
    ai.tick!(boss, world, .016);
    expect(boss.teleYaw).toBe(yaw);
    expect(boss.vel.lengthSq()).toBe(0);
    expect(boss.tele!.g.visible).toBe(true);
    boss.st = 'stagger';
    expect(ai.tick!(boss, world, .016)).toBe(false);
    expect(boss.a.root.visible).toBe(true);
    expect(boss.mem.hidden).toBe(false);
    expect(ai.taken!(boss)).toBe(1);
  });
});

describe('序章雪庭 · 崔玄举刀', () => {
  it.each([24, 60])('%i 帧时刀出、挥动和回响分别跟随手势，绝技压低战斗声也走独立通道', fps => {
    const { boss, tick, onBossPhase2 } = setup('cx_boss');
    Object.assign(boss.mem, { noHide: true, prologueBoss: true });
    boss.maxHp = 380; boss.hp = 251;
    const start = setpieceAudioLog.length;
    const samples = () => setpieceAudioLog.slice(start).filter(e => e.kind === 'oneshot').map(e => e.sample);
    const dip = vi.spyOn(audio, 'duckMusic');
    dispose.push(() => { dip.mockRestore(); r45Clear(); });
    const dt = 1 / fps;
    tick(dt);
    expect(boss.phase).toBe(1);
    expect(samples()).toEqual([]);
    boss.hp--;
    for (let i = 1; i <= 1.6 * fps; i++) {
      tick(dt);
      boss.a.update(dt);
      expect(samples()).toHaveLength(i / fps < .59 ? 1 : i / fps < .72 ? 2 : 4);
    }
    expect(samples()).toEqual(['ub_draw_1', 'ub_sw_stab_1', 'ub_blade_ring_3', 'ub_blade_chorus_1']);
    expect(dip).toHaveBeenCalledOnce();
    expect(onBossPhase2).not.toHaveBeenCalled();
    expect(boss.phase).toBe(2);
    expect(boss.inv).toBe(0);
    expect(boss.st).toBe('move');
  });

  it('单帧跨过两拍时各响一次，取消举刀后不留下迟到的刀鸣', () => {
    for (const cancel of [true, false]) {
      const { boss, phase } = setup('cx_boss');
      Object.assign(boss.mem, { noHide: true, prologueBoss: true });
      const start = cueLog.length;
      phase(.65);
      boss.a.update(.54);
      if (cancel) boss.a.roar();
      boss.a.update(.27);
      boss.a.update(.51);
      const heard = cueLog.slice(start).map(e => e.name).filter(n => n.startsWith('court'));
      expect(heard).toEqual(cancel ? ['courtDraw'] : ['courtDraw', 'courtSweep', 'courtRing']);
    }
    r45Clear();
  });

  it('主线藏刀阁仍先转入棋阵，不提前响起雪庭拔刀声', () => {
    const { boss, phase, onBossPhase2 } = setup('cx_boss');
    const start = cueLog.length;
    phase(.65);
    boss.a.update(1.2);
    expect(onBossPhase2).toHaveBeenCalledOnce();
    expect(boss.mem.barrier).toBe(1);
    expect(cueLog.slice(start).some(e => e.name.startsWith('court'))).toBe(false);
  });
});

describe('剧情关底的起手节奏', () => {
  it('有空余攻击名额时，亲卫先等首领起手，再于错峰间隔结束后出招', () => {
    const { boss, world, tick } = setup('nr3_boss');
    const guard = spawnFoe('nr_baipi', new Vector3(2, 0, 0), world.heroPos);
    guard.cd = 0; guard.st = 'move';
    world.foes.push(guard);
    const slots = TUNE.maxAttackers;
    dispose.push(() => { TUNE.maxAttackers = slots; });
    TUNE.maxAttackers = 2;
    tick();
    expect(boss.st).toBe('windup');
    tick(.61);
    expect(canStrike(guard, world)).toBe(false);
    tick(.02);
    expect(canStrike(guard, world)).toBe(true);
  });

  it('九场都保留唯一的末波首领，区分单挑、带亲卫和前哨三种开局', () => {
    const all = [...REGIONS, ...NORTH_REGIONS];
    for (const r of all) {
      const waves = r.bossWaves;
      expect(waves[waves.length - 1]).toContain(r.boss);
      expect(waves.flat().filter(k => EDEFS[k as keyof typeof EDEFS].boss)).toEqual([r.boss]);
    }
    expect(all.filter(r => r.bossWaves.length === 2).map(r => r.boss)).toEqual(['hj_boss', 'ly_boss', 'nr2_boss']);
    expect(all.filter(r => r.bossWaves.flat().length === 1).map(r => r.boss)).toEqual(['xp_boss', 'cx_boss', 'nr3_boss', 'nr4_boss']);
  });
});

describe('剧情首领的连续爆发伤害', () => {
  it.each(Object.keys(gates) as (keyof typeof gates)[])('%s 精确锁住每次同帧连击，转阶段后能继续扣血并击杀', kind => {
    const { boss, world, tick, onBossPhase2 } = setup(kind);
    const hit = (n: number, dot = false) => damageFoe(boss, n, world.heroPos, { quiet: true, poiseDmg: 0, dot });
    for (const [i, ratio] of gates[kind].entries()) {
      const floor = Math.floor(boss.maxHp * ratio);
      expect(bossGateFloor(boss)).toBe(floor);
      expect(hit(boss.maxHp * 2)).toBe(false);
      expect(boss.hp).toBe(floor);
      expect(hit(boss.maxHp * 2)).toBe(false);
      expect(hit(5, true)).toBe(false);
      expect(boss.lastDmg).toBe(0);
      expect(boss.hp).toBe(floor);
      tick();
      if (kind === 'ly_boss' || kind === 'xp_boss') {
        expect(boss.phase).toBe(i + 2);
        expect(onBossPhase2).toHaveBeenCalledOnce();
        expect(boss.mem.barrier ?? 0).toBe(0);
      }
      // 无敌阶段走实际计时和清场判定，只模拟玩家清掉护卫或机关。
      for (let frame = 0; frame < 30 * 10 && (boss.inv > 0 || boss.mem.barrier > 0); frame++) {
        for (const f of world.foes) if (f !== boss) f.st = 'dead';
        tick(1 / 30);
      }
      expect(boss.inv).toBe(0);
      expect(boss.mem.barrier ?? 0).toBe(0);
      expect(bossGateFloor(boss)).toBe(Math.floor(boss.maxHp * (gates[kind][i + 1] ?? 0)));
      const before = boss.hp;
      expect(hit(1)).toBe(false);
      expect(boss.hp).toBe(before - 1);
    }
    expect(hit(boss.maxHp * 2)).toBe(true);
  });
});

describe('北道的阶段、反击与中断', () => {
  it.each([
    ['nr3_boss', 'shieldWall'], ['nr4_boss', 'pincer'],
  ] as const)('%s 方阵手势与蓄力共用命中帧，即使减速也不抢先结束', (kind, gesture) => {
    const { boss, tick, phase } = setup(kind);
    phase(gates[kind][0]);
    boss.mem.slowT = 4; boss.mem.slowPct = .55;
    const dt = 1 / 30;
    tick(dt);
    boss.a.update(dt);
    expect(boss.st).toBe('windup');
    const order = boss.a.act!;
    expect(order.name).toBe('bossSignal');
    expect(order.data.kind).toBe(gesture);
    expect(order.at * order.dur).toBeCloseTo(boss.dur);
    for (let i = 0; i < 100 && boss.st === 'windup'; i++) {
      expect(boss.a.act).toBe(order);
      expect(order.t).toBeCloseTo(boss.t);
      expect(boss.inv).toBe(0);
      tick(dt);
      boss.a.update(dt);
    }
    expect(boss.st).toBe('strike');
    expect(order.t).toBeCloseTo(order.at * order.dur);
  });

  it('厉锋在射程外追人，二阶段滚木封路后出钩，格挡让他自己失衡', () => {
    const { boss, ai, world, hurtHero } = setup('nr1_boss');
    const dir = new Vector3(0, 0, 1);
    world.heroPos.z = 15;
    updateFoe(boss, world, 1 / 60);
    expect(boss.st).toBe('move');
    world.heroPos.z = 6;
    boss.phase = 2; boss.mem.gate1 = true;
    fx_(boss).fireCd = 0;
    ai.think(boss, world, 1 / 60, 6, dir, 0);
    expect(boss.atk).toBe('fireOrder');
    ai.strike!(boss, world);
    expect(world.arrows).toHaveLength(2);
    expect(ai.follow!(boss, world, 0)).toBe(true);
    expect(boss.atk).toBe('chainYank');
    ai.windup!(boss, world, 1 / 60, .1, .7);
    expect(boss.teleYaw).toBe(0);
    world.heroParry = true;
    ai.strike!(boss, world);
    expect(boss.st).toBe('stagger');
    expect(boss.attacking).toBe(false);
    expect(boss.tele).toBeNull();
    expect(hurtHero).not.toHaveBeenCalled();
    expect(ai.follow!(boss, world, 0)).toBe(false);
  });

  it('殷毒只需碎双鼎，毒潮能跳过，接着可将毒丹打回，始终不借谢渊的灭灯', () => {
    const { boss, ai, world, phase, dark, onBossPhase2, hurtHero, dodged } = setup('nr2_boss');
    phase(0.65);
    expect(boss.mem.barrier).toBe(1);
    const cauldrons = world.foes.filter(f => f.kind === 'totem_cauldron');
    expect(cauldrons).toHaveLength(2);
    for (const c of cauldrons) c.st = 'dead';
    expect(world.foes.some(f => f.kind === 'nr_potter' && f.st !== 'dead')).toBe(true);
    ai.tick!(boss, world, 1 / 60);
    expect(onBossPhase2).toHaveBeenCalledOnce();
    expect(boss.inv).toBe(0);
    phase(0.30);
    expect(bossGateFloor(boss)).toBe(0);
    expect(dark).not.toHaveBeenCalled();
    boss.st = 'move'; boss.cd = 0;
    ai.think(boss, world, 1 / 60, 6, new Vector3(0, 0, 1), 0);
    expect(boss.atk).toBe('venomTide');
    expect(boss.a.act?.data.kind).toBe('spillVenom');
    ai.strike!(boss, world);
    world.heroY = 1;
    for (let i = 0; i < 100; i++) world.arrows[0].update(1 / 60, world);
    expect(hurtHero).not.toHaveBeenCalled();
    expect(dodged).toHaveBeenCalledOnce();
    expect(ai.follow!(boss, world, 0)).toBe(true);
    expect(boss.atk).toBe('venomOrb');
    ai.strike!(boss, world);
    expect(world.arrows.filter(a => !a.friendly)).toHaveLength(2);
  });

  it('铁镇方阵可抢攻，冲锋锁向后沿原路低斩，躲开正线仍要留意两翼', () => {
    const { boss, phase, world, tick, ai } = setup('nr3_boss');
    phase(0.62);
    expect(world.foes.filter(f => f.kind === 'nr_baipi')).toHaveLength(2);
    expect(boss.inv).toBe(0);
    expect(bossGateFloor(boss)).toBe(Math.floor(0.30 * boss.maxHp));
    phase(0.30);
    tick();
    expect(boss.atk).toBe('tigerCharge');
    expect(boss.a.act?.data.kind).toBe('bladeRain');
    expect(boss.shape).toMatchObject({ k: 'rect', len: 9.45 });
    expect(boss.dur).toBeGreaterThanOrEqual(.54);
    const dir = boss.teleYaw;
    world.heroPos.x = 4;
    ai.windup!(boss, world, 1 / 60, 0.85, 1.1);
    expect(boss.yaw).toBeCloseTo(dir);
    ai.strike!(boss, world);
    expect(boss.lunge?.z).toBeGreaterThan(16);
    boss.lunge = null;
    expect(ai.follow!(boss, world, Math.PI / 4)).toBe(true);
    expect(boss.atk).toBe('tigerReturn');
    ai.windup!(boss, world, 1 / 60, .1, Math.PI / 4);
    expect(boss.teleYaw).toBeCloseTo(dir + Math.PI);
    expect(boss.yaw).toBeCloseTo(boss.teleYaw);
    expect(boss.lowAtk).toBe(true);
    ai.strike!(boss, world);
    expect(world.arrows.filter(a => a instanceof GroundBlow)).toHaveLength(2);
    expect(ai.recover!(boss)).toBeGreaterThan(1);
  });

  it('诱撞墙取消追击、留下破绽，进入末段不会清掉碰撞硬直', () => {
    const { boss, world, phase, ai } = setup('nr3_boss');
    phase(0.62);
    boss.atk = 'tigerCharge'; boss.mem.wallSlam = 1;
    phase(0.30);
    expect(boss.st).toBe('stagger');
    expect(boss.dur).toBeCloseTo(2.4);
    expect(ai.taken!(boss)).toBe(1.5);
    ai.tick!(boss, world, 1 / 60);
    expect(boss.st).toBe('stagger');
    expect(boss.inv).toBe(0);
    expect(world.arrows).toHaveLength(0);
  });

  it('谢渊灭灯时可攻击，封线能压到边缘，回手打旧落点并可被破势取消', () => {
    const saved = stageNow();
    dispose.push(() => setStage(saved.big, saved.k));
    mapStage(MAP_BY_ID.nr4_boss_board);
    const { boss, ai, world, phase, dark, tick } = setup('nr4_boss');
    phase(0.66);
    expect(world.foes.map(f => f.kind)).toEqual(['nr4_boss', 'nr_chess_w', 'nr_chess_b']);
    phase(0.33);
    expect(dark).toHaveBeenCalledWith(1);
    expect(boss.inv).toBe(0);
    expect(bossGateFloor(boss)).toBe(0);
    world.heroPos.set(12, 0, -11);
    tick();
    expect(boss.atk).toBe('gridCall');
    expect(boss.a.act?.data.kind).toBe('snuffLamps');
    expect(boss.tele).toBeNull();
    expect(boss.dmg).toBe(0);
    ai.strike!(boss, world);
    const lanes = world.arrows.filter((a): a is GroundBlow => a instanceof GroundBlow);
    expect(lanes.some(a => Math.abs(a.area.z + 11) < 1.15)).toBe(true);
    world.heroPos.set(9, 0, -6);
    expect(ai.follow!(boss, world, 0)).toBe(true);
    expect(boss.atk).toBe('gridReturn');
    expect(boss.telePos.toArray()).toEqual([12, 0, -11]);
    ai.strike!(boss, world);
    expect(world.arrows.some(a => a instanceof Shockwave)).toBe(true);
    const hp = boss.hp;
    damageFoe(boss, 10, world.heroPos, { quiet: true, poiseDmg: 9999 });
    expect(boss.hp).toBeLessThan(hp);
    expect(boss.st).toBe('stagger');
    expect(dark).toHaveBeenCalledOnce();
  });
});

describe('北道末段持续作战', () => {
  it.each([
    ['nr1_boss', 'nr1_boss_yard', 'fireOrder'],
    ['nr2_boss', 'nr2_boss_kiln', 'venomTide'],
    ['nr3_boss', 'nr3_boss_forge', 'tigerReturn'],
    ['nr4_boss', 'nr4_boss_board', 'gridReturn'],
  ] as const)('%s 末段连续 40 秒保持出招，招式能刷新并收招', (kind, map, skill) => {
    const saved = stageNow();
    dispose.push(() => setStage(saved.big, saved.k));
    mapStage(MAP_BY_ID[map]);
    const { boss, world, tick } = setup(kind);
    boss.phase = gates[kind].length + 1;
    boss.mem.gate1 = boss.mem.gate2 = true;
    boss.hp = Math.floor(boss.maxHp * 0.20);
    world.clamp = p => p.clampScalar(-9, 9);
    let signature = 0, recoveries = 0;
    for (let block = 0; block < 4; block++) {
      let windups = 0;
      for (let frame = 0; frame < 30 * 10; frame++) {
        if (frame % 60 === 0) {
          world.heroPos.copy(boss.pos);
          world.heroPos.z += (boss.pos.z > 0 ? -1 : 1) * (frame % 120 ? 3 : 6);
        }
        const prev = boss.st;
        tick(1 / 30);
        if (prev !== boss.st && boss.st === 'windup') {
          windups++;
          if (boss.atk === skill) signature++;
        }
        if (prev === 'recover' && boss.st === 'move') recoveries++;
      }
      expect(windups).toBeGreaterThan(0);
      expect(boss.inv).toBe(0);
      expect(boss.mem.barrier ?? 0).toBe(0);
      expect(Number.isFinite(boss.pos.length())).toBe(true);
    }
    expect(recoveries).toBeGreaterThanOrEqual(4);
    expect(signature).toBeGreaterThanOrEqual(2);
  });
});

describe('重访场地独立于镇守身份', () => {
  it('同一镇守能在五张地图触发五套事件，全部 30 种组合可用，事件后留有间隔', () => {
    const saved = stageNow();
    dispose.push(() => setStage(saved.big, saved.k));
    const flags = { ch1_boss_after: 1, ch2_boss_after: 1, ch3_boss_after: 1, ch4_boss_after: 1, cuixuan_dead: 1 };
    const { world, boss } = setup('nr1_boss');
    for (const [ri, r] of REGIONS.entries()) for (const [index, kind] of BOSS_POOL_IDS.entries()) {
      mapStage(MAP_BY_ID[['hj_boss_temple', 'mint', 'baimen', 'wl_flagship', 'cx_hall'][ri]]);
      const pick = resolveBossRoomWaves(r.bossWaves, ri, flags, new Set(), () => (index + 0.1) / BOSS_POOL_IDS.length);
      expect(pick.bossKind).toBe(kind);
      const guard = { ...boss, kind, d: EDEFS[kind], phase: 2 };
      world.foes = [guard]; world.heroPos.z = 0;
      stepGuardianArena(guard, world, ri, 3.6);
      expect(world.arrows.length).toBe(ri < 3 ? 1 : 2);
      const a = world.arrows[0];
      if (ri === 0) expect(a).toBeInstanceOf(Thunder);
      else expect((a as GroundBlow).area.s.k).toBe(ri === 1 ? 'circle' : 'rect');
      stepGuardianArena(guard, world, ri, 0.5);
      expect(world.arrows.length).toBe(ri < 3 ? 1 : 2);
      for (const ar of world.arrows) ar.kill();
      world.arrows.length = 0;
    }
  });
  it('剧情首领、阵亡、破势、玩家倒地期间均不补放机关', () => {
    const { boss, world } = setup('nr1_boss');
    stepGuardianArena(boss, world, 0, 4);
    const f = { ...boss, kind: BOSS_POOL_IDS[0], brokenT: 1 };
    stepGuardianArena(f, world, 0, 4);
    f.brokenT = 0; world.heroAlive = false;
    stepGuardianArena(f, world, 0, 4);
    world.heroAlive = true; f.st = 'dead';
    stepGuardianArena(f, world, 0, 4);
    expect(world.arrows).toHaveLength(0);
  });
});
