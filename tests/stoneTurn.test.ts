import { describe, expect, it, vi } from 'vitest';
import { DirectionalLight, Group, Vector3 } from 'three';
import { ActShow } from '../src/present/act/show';
import { GiantHandSequence, insideLens, sealPosition, type GiantHandHost } from '../src/present/act/giantHand';
import { BattleActor } from '../src/present/bestiary/battle';
import { FINE_HAT } from '../src/present/act/heroineFine';
import { bladeSpan } from '../src/present/act/ninjaAct';
import { cueLog } from '../src/audio/cues';
import { PLAY } from '../src/present/scenes/props';
import { HEARD } from '../src/present/look/heardWorld';
import * as fx from '../src/present/fx/fx';

describe('序章崔玄 · 落子到失势', () => {
  it('血线和时限只请求一次，绝技和拼刀完成后才开始捻子', () => {
    const begin = vi.fn(() => { show['proFalling'] = true; });
    const duel = { on: false };
    const show: ActShow = Object.assign(Object.create(ActShow.prototype), {
      prologue: 4, proFightT: 69.98, phase: 'fight', foes: [{ d: { boss: true } }],
      ultOn: true, duel, cards: { on: false }, demo: { on: false }, prologueFall: begin,
    });
    show['requestFall'](.4);
    show['advanceFall'](.9);
    show['ultOn'] = false;
    duel.on = true;
    show['advanceFall'](.7);
    duel.on = false;
    show['advanceFall'](.31);
    expect(begin).not.toHaveBeenCalled();
    show['advanceFall'](.1);
    show['advanceFall'](1);
    expect(begin).toHaveBeenCalledTimes(1);
  });

  it('四角与边线保留巨手进场空间，起手镜头与角色留足距离', () => {
    const clamp = (p: Vector3, r: number) => {
      p.x = Math.max(PLAY.x0 + r, Math.min(p.x, PLAY.x1 - r));
      p.z = Math.max(PLAY.z0 + r, Math.min(p.z, PLAY.z1 - r));
    };
    for (const x of [PLAY.x0 + .4, 0, PLAY.x1 - .4]) for (const z of [PLAY.z0 + .4, 0, PLAY.z1 - .4]) {
      const hero = new Vector3(x, 0, z);
      for (let a = -Math.PI; a < Math.PI; a += Math.PI / 8) {
        const target = sealPosition(hero, hero.clone().add(new Vector3(Math.sin(a), 0, Math.cos(a))), clamp);
        expect(hero.distanceTo(target)).toBeGreaterThanOrEqual(2.45);
        const yaw = insideLens(hero, a, 4, target);
        const lens = hero.clone().add(new Vector3(Math.sin(yaw) * 4, 0, Math.cos(yaw) * 4));
        const safe = lens.clone();
        clamp(safe, .5);
        expect(safe.distanceTo(lens)).toBeCloseTo(0);
      }
    }
  });

  it.each([24, 30, 60])('%i 帧下末子金边贴住实际刀身，压低格挡后才断声，前四子闪过不受伤', fps => {
    const root = new Group(), lights = new Group(), caller = new BattleActor('cx_boss'), listener = new BattleActor(FINE_HAT);
    const hp = new Vector3(1, 0, -1);
    listener.place(hp, 1.8); caller.place(new Vector3(-2, 0, 3), 0);
    const hit = vi.fn();
    const smoke = vi.spyOn(fx, 'fxSmoke').mockImplementation(() => {});
    const sparks = vi.spyOn(fx, 'fxSparks').mockImplementation(() => {});
    cueLog.length = 0;
    const seq = new GiantHandSequence({
      root, lights, caller, listener, heroPos: () => hp, heroDodge: () => true,
      clamp: () => {}, hurtHeroNonLethal: hit,
      blocks: { debris: { burst() {} }, scar() {} } as unknown as GiantHandHost['blocks'],
    });
    const heights: number[] = [];
    try {
      while (seq.active && seq.t < 11) {
        listener.update(1 / fps); caller.update(1 / fps);
        seq.update(1 / fps);
        if (seq['impactAt'] < 0 || seq.t - seq['impactAt'] > .22) continue;
        const rig = seq['rig'];
        const { root: hilt, tip } = bladeSpan(listener);
        const guard = hilt.lerp(tip, .25);
        heights.push(guard.y);
        const local = rig.stoneSlot.worldToLocal(guard);
        const edge = rig.stoneGeo.boundingBox!.min;
        expect(rig.root.visible).toBe(true);
        expect(local.z).toBeCloseTo(edge.z, 3);
        expect(local.y - edge.y).toBeCloseTo(.21, 3);
        expect(Math.abs(local.x)).toBeLessThan(.45);
      }
      expect(heights.length).toBeGreaterThanOrEqual(5);
      expect(heights[0] - Math.min(...heights)).toBeGreaterThan(.19);
      expect(hit).not.toHaveBeenCalled();
      const calls = cueLog.map(c => c.name);
      expect(calls.filter(n => n === 'parry')).toHaveLength(1);
      expect(calls.indexOf('stoneCarve')).toBeGreaterThan(calls.indexOf('breath'));
      expect(calls.indexOf('bladeChorus')).toBeGreaterThan(calls.indexOf('stoneCarve'));
      expect(calls.indexOf('swingHeavy')).toBeGreaterThan(calls.indexOf('bladeChorus'));
      expect(calls.indexOf('parry')).toBeGreaterThan(calls.indexOf('swingHeavy'));
    } finally {
      seq.dispose(); caller.dispose(); listener.dispose(); smoke.mockRestore(); sparks.mockRestore();
    }
  });

  it('四次可躲，等最后一次闪避落地才定第五子，先见接势再黑场', () => {
    const root = new Group(), lights = new Group(), hp = new Vector3(0, 0, 2);
    const key = new DirectionalLight(0xffffff, 1.3);
    key.castShadow = true; lights.add(key);
    const caller = new BattleActor('cx_boss');
    caller.place(new Vector3(0, 0, -2), 0);
    const onSeal = vi.fn(), hit = vi.fn(), finish = vi.fn();
    const burst = vi.fn(), scar = vi.fn();
    const smoke = vi.spyOn(fx, 'fxSmoke').mockImplementation(() => {});
    const sparks = vi.spyOn(fx, 'fxSparks').mockImplementation(() => {});
    let landing = 0;
    const seq = new GiantHandSequence({
      root, lights, caller, heroPos: () => hp, heroDodge: () => false,
      setBossVisible: vis => { caller.root.visible = vis; },
      clamp: () => {}, onSeal, hurtHeroNonLethal: hit,
      blocks: { debris: { burst }, scar } as unknown as GiantHandHost['blocks'],
      settle: () => { if (++landing < 10) { hp.x += .2; return false; } return true; },
    }, finish);
    try {
      let reveal = false, held = false, blackout = false;
      for (let i = 0; i < 350 && seq.active; i++) {
        caller.update(1 / 30);
        seq.update(1 / 30);
        if (!seq.active) break;
        if (seq.t < .85) expect(caller.root.visible).toBe(true);
        if (seq.dropIdx >= 0 && seq.dropIdx < 4 && !landing) {
          expect(seq.locksInput).toBe(false);
          expect(caller.root.visible).toBe(false);
          reveal = true;
        }
        if (landing > 0 && landing < 10) expect(seq.dropIdx).toBe(3);
        if (seq.dropIdx === 4) {
          expect(seq.locksInput).toBe(true);
          expect(seq.hudVisible).toBe(false);
          expect(seq['dropTarget'].distanceTo(hp)).toBeGreaterThan(2.44);
          if (seq['dropSlammed'] && !seq.blackedOut) held = true;
          if (seq.blackedOut) { expect(held).toBe(true); blackout = true; }
        }
      }
      expect(reveal && held && blackout).toBe(true);
      expect(onSeal).toHaveBeenCalledTimes(1);
      expect(scar).toHaveBeenCalledTimes(4);
      expect(hit).toHaveBeenCalledTimes(3); // first stone is a warning ahead of a stationary listener
      seq.finish();
      expect(finish).toHaveBeenCalledTimes(1);
      expect(caller.root.visible).toBe(true);
      expect(HEARD.on).toBe(false);
      expect(key.intensity).toBe(1.3);
      expect(root.children).toHaveLength(0);
    } finally {
      seq.dispose(); caller.dispose(); smoke.mockRestore(); sparks.mockRestore();
    }
  });
});
