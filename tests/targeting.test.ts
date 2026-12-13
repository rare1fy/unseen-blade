import { afterEach, describe, expect, it, vi } from 'vitest';
import { V3 } from '../src/present/engine/world';
import { EDEFS, type Foe } from '../src/present/act/enemy';
import { Hero, type HeroWorld } from '../src/present/act/hero';
import { FINE_WHITE } from '../src/present/act/heroineFine';
import { Input } from '../src/present/act/input';
import { ActShow } from '../src/present/act/show';
import { newPerks } from '../src/present/act/boons';
import { BreakLogic } from '../src/present/act/breakLogic';

vi.mock('../src/present/fx/skillFx', async original => ({
  ...await original<typeof import('../src/present/fx/skillFx')>(), fxAfterimage: vi.fn(),
}));
vi.mock('../src/present/fx/fx', async original => ({
  ...await original<typeof import('../src/present/fx/fx')>(), fxRing: vi.fn(), fxSparks: vi.fn(),
}));
vi.mock('../src/present/v2/pix', async original => ({
  ...await original<typeof import('../src/present/v2/pix')>(), popPix: vi.fn(),
}));

function foe(x: number, z: number, kind: 'hj_blade' | 'hj_archer' | 'hj_boss' = 'hj_blade', left = 0) {
  const pos = V3(x, 0, z), d = EDEFS[kind];
  return { pos, kind, d, role: d.role, st: left ? 'windup' : 'move', t: 0, dur: left, mem: {},
    a: { chest: () => pos.clone().add(V3(0, 1.3, 0)) } } as unknown as Foe;
}

let hero: Hero;
afterEach(() => hero.a.dispose());

function battle(...foes: Foe[]) {
  hero = new Hero(V3(), FINE_WHITE);
  const inp = new Input(), dart = vi.fn<HeroWorld['dart']>(), swing = vi.fn<HeroWorld['swing']>(() => 1);
  const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
    foes, hero, hud: { btnKick() {} }, platform: { vibrate() {} }, perks: newPerks(),
    solids: { list: [] }, spawnDodgeGhost() {}, addIntent() {}, grantSwiftStack() {}, triggerPoiseHeal() {},
  });
  const world = { foes, dart, swing, clamp() {}, stickWorld: () => V3(inp.move.x, 0, -inp.move.y) } as unknown as HeroWorld;
  world.clearDartShot = (from, target) => show['hasClearDartShot'](from, target.a.chest(), target);
  const step = (n: number) => {
    for (let i = 0; i < n; i++) { inp.frame(1 / 60); hero.update(1 / 60, inp, world); }
  };
  const tap = () => {
    inp.hold('special', 0.05); step(10);
    expect(dart).toHaveBeenCalledTimes(1);
    return dart.mock.calls[0][0];
  };
  return { inp, world, show, step, swing, dart, tap };
}

describe('群战回锋', () => {
  it.each(['原方向', '松杆', '转向', '松开重推', '来敌无敌'])('%s', mode => {
    const source = foe(0, 1.2, 'hj_boss'), side = foe(1.25, 3.15), front = foe(0, 4.2);
    const { inp, show, step, swing } = battle(source, side, front);
    inp.stickDown(1, 100, 100); inp.stickMove(1, 100, 160);
    inp.hold('dash', 0.06); step(8);
    expect(hero.st).toBe('dash');
    if (mode === '松杆') show['perfectDodge'](source.pos.clone());
    else show['perfectDodge'](V3(), source);
    if (mode === '松杆' || mode === '松开重推') { inp.stickMove(1, 100, 100); step(1); }
    if (mode === '松开重推') inp.stickMove(1, 100, 160);
    if (mode === '转向') inp.stickMove(1, 160, 100);
    if (mode === '来敌无敌') source.inv = 1;
    inp.hold('attack', 0.05); step(22);
    expect(swing).toHaveBeenCalledTimes(1);
    const { counter, yaw } = swing.mock.calls[0][0];
    expect(counter).toBe(true);
    if (mode === '转向') expect(Math.sin(yaw)).toBeGreaterThan(0.95);
    else if (mode === '松开重推' || mode === '来敌无敌') expect(Math.cos(yaw)).toBeGreaterThan(0.95);
    else expect(Math.cos(yaw)).toBeLessThan(-0.95);
  });
});

describe('飞镖选敌', () => {
  it.each(['柱子', '墙', '来不及断招', '可断招', '矮掩体'])('%s', mode => {
    const archer = foe(0, 8, 'hj_archer', mode === '来不及断招' ? 0.34 : 0.6);
    const blade = foe(1.8, 0);
    const { show, tap } = battle(archer, blade);
    if (mode === '柱子' || mode === '矮掩体') Object.assign(show, {
      solids: { list: [{ on: true, x: 0, z: 4, shape: 'circle', r: 0.5, maxY: mode === '柱子' ? 2.8 : 0.7 }] },
    });
    if (mode === '墙') Object.assign(show, { grid: { sightOpen: (_x: number, _z: number, _tx: number, tz: number) => tz < 4 } });
    expect(tap().target).toBe(mode === '可断招' || mode === '矮掩体' ? archer : blade);
  });

  it.each([false, true])('后排断招镖仅越过未蓄力的前排，前排蓄力 %s', winding => {
    const archer = foe(0, 8, 'hj_archer', 0.6), front = foe(0, 3, 'hj_blade', winding ? 0.4 : 0);
    expect(battle(front, archer).tap().target).toBe(winding ? front : archer);
  });

  it.each(['idle', 'fallen', 'gone'] as const)('柱子倒下或已清除后可以越过柱根断招，当前为 %s', state => {
    const archer = foe(0, 7, 'hj_archer', 0.5), blade = foe(2, 0);
    const { show, tap } = battle(archer, blade);
    const logic = new BreakLogic();
    logic.add('pillar', 0, 3).state = state;
    Object.assign(show, { props: { logic } });
    expect(tap().target).toBe(state === 'idle' ? blade : archer);
  });

  it('拖动瞄准不被自动断招或遮挡评分改向', () => {
    const blade = foe(5, 0), archer = foe(0, 6, 'hj_archer', 0.6);
    const { world, inp, step, dart } = battle(blade, archer);
    world.clearDartShot = () => false;
    world.aimWorld = () => V3(1, 0, 0);
    inp.hold('special', 0.30); step(24);
    expect(dart.mock.calls[0][0].target).toBe(blade);
  });

  it('面朝绳桩仍可先解机关', () => {
    const { world, tap } = battle(foe(4, 0, 'hj_archer', 0.6));
    world.stickWorld = () => V3(0, 0, 1);
    world.ropePosts = () => [[0, 1.3, 6]];
    const shot = tap();
    expect(shot.target).toBeNull();
    expect(shot.dir.z).toBeCloseTo(1);
  });

  it('教学仍在按下时锁定指定敌人，无需松手', () => {
    const blade = foe(0, 3, 'hj_blade', 0.25);
    const { inp, step, dart } = battle(blade, foe(5, 0, 'hj_archer', 0.6));
    hero.tutLockDart(blade);
    inp.hold('special', 0.4); step(8);
    expect(dart.mock.calls[0][0].target).toBe(blade);
    step(24);
    expect(dart).toHaveBeenCalledTimes(1);
  });
});
