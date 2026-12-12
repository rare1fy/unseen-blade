import { afterEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { mapStage, MAP_BY_ID } from '../src/present/asm/roomMaps';
import { PLAY, setStage, stageNow } from '../src/present/scenes/props';
import { clock } from '../src/present/engine/clock';
import { dropTeles, FOE_AI, fx_, spawnFoe, updateFoe, type FoeWorld } from '../src/present/act/enemy';
import { regionScale } from '../src/present/act/flow';
import { foeBaseline, TUNE } from '../src/present/act/tune';
import { GroundBlow, r45Clear, r45Frame } from '../src/present/act/foes/r45_ai';
import { burstPotter } from '../src/present/act/foes/north_ai';

vi.mock('../src/present/fx/skillFx', () => ({ fxAfterimage() {}, fxShock() {}, fxBolt() {} }));
vi.mock('../src/present/fx/fx', () => ({
  fxRing() {}, fxChips() {}, fxEmbers() {}, fxSparks() {}, fxSmoke() {}, fxFlare() {}, fxGlow() {}, trailSeg() {},
}));
vi.mock('../src/present/fx/blocks', () => ({ addBlock() {} }));
vi.mock('../src/present/act/slashArc', () => ({ slashArc: { line() {} } }));

const rooms = {
  wl_boss: ['wl_flagship', 3], cx_boss: ['cx_hall', 4],
  nr3_boss: ['nr3_boss_forge', 2], nr4_boss: ['nr4_boss_board', 3],
} as const;
type Late = keyof typeof rooms;
const clean: Array<() => void> = [];
afterEach(() => { while (clean.length) clean.pop()!(); });

// 单挑末段，使用实际房间外沿与成长数值。移除小怪、地形伤害及击退，不让场外因素替首领得分。
// 玩家按固定路线跑，不攻击，不闪跳，保留受伤保护，但不扣减生命，以便比较同样长的时段。
function duel(kind: Late, hz = 30) {
  const [id, region] = rooms[kind], saved = stageNow(), old = { ...TUNE };
  mapStage(MAP_BY_ID[id]);
  const k = regionScale(region), b = foeBaseline();
  Object.assign(TUNE, { enemyHp: k.hp, enemyDmg: k.dmg, aggression: b.aggression * k.quick,
    atkCalm: b.calm + k.calm, maxAttackers: k.attackers });
  let seed = 1212;
  const random = vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  });
  const heroPos = new Vector3(0, 0, 6), f = spawnFoe(kind, new Vector3(), heroPos), x = fx_(f);
  f.st = 'move'; f.inv = 0; f.cd = 0; f.yaw = 0; f.hp = Math.floor(f.maxHp * .2);
  f.phase = kind === 'wl_boss' ? 2 : 3; f.mem.gate1 = f.mem.gate2 = true;
  if (kind === 'cx_boss') {
    Object.assign(x, { init: 1, hid: 1, dark: 1, cuts: 0 });
    f.mem.hidden = true; f.a.root.visible = false; f.cd = 1.4;
  }
  const dt = 1 / hz, hits: number[] = [], starts: string[] = [];
  let t = 0, safeUntil = 0;
  const w: FoeWorld = {
    foes: [f], arrows: [], heroAlive: true, heroR: .38, heroY: 0, heroPos, heroDodge: false,
    killFoe() {}, bleedDamage: () => 0, bleedSpill() {}, arrowHit() {}, dodged() {}, spawnReinforce: () => null,
    hurtHero() { if (t >= safeUntil) { hits.push(t); safeUntil = t + TUNE.hurtIframe; } },
    clamp(p, r) {
      p.x = Math.max(PLAY.x0 + r, Math.min(PLAY.x1 - r, p.x));
      p.z = Math.max(PLAY.z0 + r, Math.min(PLAY.z1 - r, p.z));
    },
    pushed(o, dx, dz) {
      if (kind === 'nr3_boss' && o.atk === 'tigerCharge' && o.st === 'strike' && Math.hypot(dx, dz) > .04) o.mem.wallSlam = 1;
    },
  };
  clock.time += 3;
  function tick() {
    clock.time += dt; t += dt; r45Frame(w, dt);
    const key = f.atk, ready = f.st !== 'windup';
    updateFoe(f, w, dt);
    if ((ready || f.atk !== key) && f.st === 'windup') starts.push(f.atk);
    for (const a of w.arrows.slice()) a.update(dt, w);
    w.arrows = w.arrows.filter(a => !a.dead);
  }
  clean.push(() => {
    for (const a of w.arrows) a.kill();
    dropTeles(f); f.a.dispose(); r45Clear();
    random.mockRestore(); Object.assign(TUNE, old); setStage(saved.big, saved.k);
  });
  return { w, f, x, tick, hits, starts, dt };
}

describe('末段单挑', () => {
  for (const kind of Object.keys(rooms) as Late[]) {
    it.each(['站定', '小圈顺时针', '小圈逆时针', '外圈顺时针', '外圈逆时针', '贴身顺时针', '贴身逆时针'])(
      kind + ' · %s 不能全程靠单一走法躲过', path => {
        const { w, f, tick, dt, hits } = duel(kind);
        const speed = TUNE.heroSpeed, side = path.includes('逆') ? -1 : 1;
        const radius = path.startsWith('外圈') ? 11 : 1.7;
        w.heroPos.set(0, 0, radius);
        for (let i = 0; i < 24 / dt; i++) {
          if (path.startsWith('贴身')) {
            // 追到首领身边再绕背。即便首领突进，玩家每帧位移也不能超出正常跑速。
            const d = w.heroPos.clone().sub(f.pos).setY(0);
            const radial = Math.max(-speed, Math.min(speed, (radius - d.length()) * 3));
            const tangent = side * Math.sqrt(speed * speed - radial * radial);
            d.normalize();
            w.heroPos.x += (radial * d.x + tangent * d.z) * dt;
            w.heroPos.z += (radial * d.z - tangent * d.x) * dt;
          } else if (path !== '站定') {
            const angle = side * i * dt * speed / radius;
            w.heroPos.set(radius * Math.sin(angle), 0, radius * Math.cos(angle));
          }
          w.clamp(w.heroPos, w.heroR);
          tick();
        }
        const minimum = path === '站定' ? 6 : path.startsWith('小圈') ? 2 : 4;
        expect(hits.length).toBeGreaterThanOrEqual(minimum);
      });
  }

  it.each([['内切', 1.1, 0, 0], ['外跳', 2, 1.5, 0], ['硬绕', 2, 0, 1]] as const)(
    '周默绞索中间留空，可跳过外圈 · %s', (_name, distance, height, expected) => {
      const { w, x, tick, hits } = duel('wl_boss', 60);
      Object.assign(x, { init: 1, fire: 9, crossfire: .01 });
      w.heroPos.set(0, 0, 2);
      tick();
      expect((w.arrows[0] as GroundBlow).area).toMatchObject({ low: true, s: { k: 'ring' } });
      w.heroPos.z = distance;
      for (let i = 0; i < 48; i++) tick();
      w.heroY = height;
      for (let i = 0; i < 12; i++) tick();
      expect(hits).toHaveLength(expected);
    });

  it('甲板弩索提前封跑动路线，折返骗招后有贴身还击的空档', () => {
    const { f, w, tick, x, hits, dt } = duel('wl_boss', 60);
    Object.assign(x, { init: 1, fire: 9, crossfire: .5 });
    f.cd = 2;
    for (let i = 0; i < 40 && !w.arrows.length; i++) {
      w.heroPos.z += TUNE.heroSpeed * dt;
      tick();
    }
    const [chain, lane] = w.arrows as GroundBlow[];
    const oldZ = chain.area.z;
    expect(oldZ - w.heroPos.z).toBeGreaterThan(3);
    expect(chain.area.low).toBe(true);
    for (let i = 0; i < 82; i++) { w.heroPos.z -= TUNE.heroSpeed * dt; tick(); }
    expect(chain.area.z).toBe(oldZ);
    expect(lane.area.x).toBe(0);
    for (let i = 0; i < 36; i++) { w.heroPos.x += TUNE.heroSpeed * dt; tick(); }
    expect(hits).toHaveLength(0);
    expect(x.wind).toBeGreaterThan(.7);
    expect(f.inv).toBe(0);
  });

  it('崔玄从十二米外逼近，远离落脚点触发一次可跳黑子，随后完整现形', () => {
    const { f, w, tick, hits, starts } = duel('cx_boss', 60);
    f.pos.set(0, 0, -10); f.cd = 0;
    w.heroPos.set(0, 0, 10);
    tick();
    expect(f.atk).toBe('lunge');
    expect(f.shape).toMatchObject({ k: 'rect', len: 12 });
    for (let i = 0; i < 120 && f.atk === 'lunge'; i++) tick();
    expect(f.atk).toBe('shadowStone');
    expect(f.tele?.g.visible).toBe(true);
    expect(f.lowAtk).toBe(true);
    expect(f.dur).toBeGreaterThanOrEqual(.86);
    const target = f.telePos.clone();
    for (let i = 0; i < 50; i++) tick();
    w.heroY = 1.5;
    for (let i = 0; i < 22; i++) tick();
    expect(f.telePos.equals(target)).toBe(true);
    expect(hits).toHaveLength(0);
    expect(f.st).toBe('recover');
    expect(f.dur).toBeGreaterThanOrEqual(1);
    expect(f.a.root.visible).toBe(true);
    expect(FOE_AI.cx_boss!.taken!(f)).toBe(1);
    expect(starts).toEqual(['lunge', 'shadowStone']);
  });

  it('崔玄冲过后向内贴近，避开追招直接反击', () => {
    const { f, w, tick, hits, starts } = duel('cx_boss', 60);
    f.cd = 0;
    tick();
    for (let i = 0; i < 20; i++) tick();
    for (let i = 0; i < 20; i++) { w.heroPos.x += TUNE.heroSpeed / 60; tick(); }
    for (let i = 0; i < 52; i++) tick();
    expect(hits).toHaveLength(0);
    expect(starts).toEqual(['lunge']);
    expect(f.st).toBe('recover');
    expect(FOE_AI.cx_boss!.taken!(f)).toBe(1);
  });

  it('铁镇横断预警一开始就锁定，起跳能解，收盾时正面可以反击', () => {
    const { f, w, tick, x, hits } = duel('nr3_boss', 60);
    x.riftCd = 0;
    w.heroPos.set(0, 0, 11);
    tick();
    expect(f.atk).toBe('shieldRift');
    expect(f.lowAtk).toBe(true);
    expect(f.dur).toBeGreaterThanOrEqual(.86);
    const at = f.telePos.clone(), yaw = f.teleYaw;
    for (let i = 0; i < 48; i++) { w.heroPos.x -= TUNE.heroSpeed / 60; tick(); }
    expect(f.telePos.equals(at)).toBe(true);
    expect(f.teleYaw).toBe(yaw);
    w.heroY = 1.5;
    for (let i = 0; i < 30; i++) tick();
    expect(hits).toHaveLength(0);
    expect(f.st).toBe('recover');
    expect(f.dur).toBeGreaterThanOrEqual(.9);
    expect(FOE_AI.nr3_boss!.guard!(f, w.heroPos, { heavy: false, dart: false })).toBe(false);
  });

  it.each([-1, 1])('铁镇十字横裂不再漏掉一侧 · %s', side => {
    const { f, w, tick } = duel('nr3_boss', 60);
    tick();
    expect(f.atk).toBe('crossWave');
    for (let i = 0; i < 60 && !w.arrows.length; i++) tick();
    const cross = w.arrows.find((a): a is GroundBlow => a instanceof GroundBlow)!;
    expect(cross.area.low).toBe(true);
    const hurt = vi.fn();
    w.hurtHero = hurt;
    w.heroPos.x += side * 4.6;
    cross.update(.87, w);
    expect(hurt).not.toHaveBeenCalled();
    cross.update(.03, w);
    expect(hurt).toHaveBeenCalledOnce();
  });

  it('谢渊不沿冲刺位移继续预判，落子到亮圈后锁定', () => {
    const { w, tick, f } = duel('nr4_boss', 60);
    w.heroPos.set(-6, 0, 11);
    tick();
    for (let i = 0; i < 19; i++) { w.heroPos.x += TUNE.heroSpeed / 60; tick(); }
    expect(f.st).toBe('windup');
    w.heroPos.x += 4;
    for (let i = 0; i < 4; i++) { w.heroPos.x += TUNE.heroSpeed / 60; tick(); }
    for (let i = 0; i < 45 && !w.arrows.length; i++) tick();
    const first = w.arrows[0] as GroundBlow;
    expect(first.spot.distanceTo(w.heroPos)).toBeLessThan(.5);
    const locked = first.spot.clone();
    w.heroPos.x += 3;
    for (let i = 0; i < 20; i++) tick();
    expect(first.spot.equals(locked)).toBe(true);
  });

  it('谢渊远端不虚画近身圈，先封去路，再压旧点，反跑有出口', () => {
    const { f, w, tick, hits } = duel('nr4_boss', 60);
    w.heroPos.set(-5, 0, 11);
    tick();
    expect(f.atk).toBe('dualStones');
    expect(f.tele).toBeNull();
    for (let i = 0; i < 60 && !w.arrows.length; i++) { w.heroPos.x += TUNE.heroSpeed / 60; tick(); }
    const [first, second] = w.arrows as GroundBlow[];
    expect(first.area.x - w.heroPos.x).toBeGreaterThan(3.5);
    expect(first.area.low).toBe(false);
    expect(second.area.x).toBeCloseTo(w.heroPos.x);
    expect(second.area.low).toBe(true);
    const at = first.spot.clone();
    for (let i = 0; i < 90; i++) { w.heroPos.x -= TUNE.heroSpeed / 60; tick(); }
    expect(first.spot.equals(at)).toBe(true);
    expect(hits).toHaveLength(0);
  });
});

it('毒鼎试药夫死亡只爆一次，预警可跑离，离地能免毒', () => {
  const { w, hits } = duel('nr3_boss');
  const carrier = spawnFoe('nr_potter', new Vector3(), w.heroPos);
  w.foes.push(carrier); clean.push(() => carrier.a.dispose());
  carrier.st = 'dead';
  w.heroPos.copy(carrier.pos);
  burstPotter(carrier, w);
  burstPotter(carrier, w);
  expect(w.arrows).toHaveLength(1);
  const poison = w.arrows[0];
  poison.update(.84, w);
  expect(hits).toHaveLength(0);
  w.heroY = 1;
  poison.update(.02, w);
  expect(hits).toHaveLength(0);
  w.heroY = 0;
  poison.update(.02, w);
  expect(hits).toHaveLength(1);
});
