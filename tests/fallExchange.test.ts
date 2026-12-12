import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { BattleActor } from '../src/present/bestiary/battle';
import '../src/present/act/foes/r45_models';
import '../src/present/act/foes/r45_pose';
import { FINE_HAT } from '../src/present/act/heroineFine';
import { motionOf } from '../src/present/act/ninjaAct';
import { fallShots, Kneel, type PrologueHost } from '../src/present/act/prologue';
import type { Foe } from '../src/present/act/enemy';
import type { CamKey } from '../src/present/act/timeline';

vi.mock('../src/present/fx/fx', () => ({ fxSmoke() {}, fxGlow() {}, fxImpact() {}, fxSparks() {}, fxRing() {} }));
vi.mock('../src/present/fx/blocks', () => ({ addBlock() {} }));
vi.mock('../src/present/act/blood', () => ({ blood: { spray() {}, drip() {}, pool() {} } }));

describe('崔玄 · 雪院接势', () => {
  it.each([24, 60])('以 %i 帧率接住末子，连续逼近，待刘白跪稳后才出音乐信号', fps => {
    const hero = new BattleActor(FINE_HAT), foe = new BattleActor('cx_boss'), kneel = new Kneel();
    const host = { hero: { a: hero, pos: hero.home }, kneel } as PrologueHost;
    hero.t = foe.t = 0;
    hero.home.set(2, 0, -1);
    foe.home.copy(hero.home).addScaledVector(new Vector3(.8, 0, -.6), 2.75);
    foe.bones.fan.visible = false; foe.bones.blade.visible = true;
    const boss = { kind: 'cx_boss', a: foe, pos: foe.home.clone() } as Foe;
    Object.assign(motionOf(hero), { run: 1, air: .78, flip: .34 });
    hero.dodge(); foe.roar(); foe.root.visible = false;
    let elapsed = 0, settled = 0, transfers = 0, last = -1, contact = Infinity;
    const lastFoot = new Vector3();
    const project = (key: CamKey | (() => CamKey)) => {
      const frame = typeof key === 'function' ? key() : key;
      const camera = new PerspectiveCamera(frame.fov, 896 / 414);
      camera.position.set(...frame.pos); camera.lookAt(...frame.look); camera.updateMatrixWorld();
      return (p: Vector3) => p.project(camera);
    };
    const onSettled = vi.fn(() => {
      settled = elapsed;
      expect(kneel.active).toBe(true);
      expect(hero.bonePos('shinR').y).toBeLessThan(.09);
    });
    try {
      const shots = fallShots(host, boss, onSettled);
      const dt = 1 / fps;
      for (const [i, shot] of shots.entries()) {
        let event = 0;
        for (let t = dt; t < shot.dur + dt; t += dt) {
          const prev = boss.pos.clone();
          elapsed += dt;
          while (shot.at && event < shot.at.length && t >= shot.at[event][0]) shot.at[event++][1]();
          shot.tick?.(t, dt);
          expect(boss.pos.distanceTo(prev)).toBeLessThan(3.55 * dt);
          expect(foe.root.position.distanceTo(boss.pos)).toBeLessThan(.001);
          if (i === 0 && t < .639) {
            expect(hero.bones.weapon.visible).toBe(true);
            expect(motionOf(hero).run).toBe(0);
            expect(hero.root.position.y).toBeCloseTo(0, 4);
            const feet = ['footL', 'footR'].map(n => foe.bonePos(n, 0, -.14));
            const foot = feet[0].y <= feet[1].y ? 0 : 1;
            expect(Math.abs(feet[foot].y)).toBeLessThan(.002);
            if (foot === last) expect(feet[foot].distanceTo(lastFoot)).toBeLessThan(.002);
            else if (last !== -1) transfers++;
            last = foot; lastFoot.copy(feet[foot]);
          }
          if (i === 1 && Math.abs(t - .36) < .5 * dt) {
            contact = foe.bonePos('offhand').distanceTo(hero.chest());
          }
          if (i === 2 && t >= .24 && t - dt < .24) {
            for (const camera of [project(shot.from), project(shot.to!)]) {
              const crown = camera(hero.bonePos('head', 0, .46));
              const knee = camera(hero.bonePos('shinR'));
              const sleeve = camera(foe.bonePos('foreL'));
              expect(crown.y).toBeLessThan(.78);
              expect(knee.y).toBeGreaterThan(-.78);
              expect(Math.abs(sleeve.x - crown.x)).toBeGreaterThan(.12);
            }
          }
          if (i < 2 || t < .50) expect(onSettled).not.toHaveBeenCalled();
        }
        expect(boss.pos.distanceTo(hero.home)).toBeCloseTo(1.35, 4);
        expect(hero.bones.weapon.visible).toBe(false);
      }
      expect(contact).toBeLessThan(.14);
      expect(transfers).toBeGreaterThanOrEqual(3);
      expect(foe.running).toBe(false);
      expect(onSettled).toHaveBeenCalledTimes(1);
      expect(settled).toBeGreaterThanOrEqual(2.39);
    } finally { kneel.stop(); hero.dispose(); foe.dispose(); }
  });
});
