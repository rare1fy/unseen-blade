import { describe, expect, it, vi } from 'vitest';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { BattleActor } from '../src/present/bestiary/battle';
import '../src/present/act/foes/r45_models';
import '../src/present/act/foes/r45_pose';
import { FINE_HAT } from '../src/present/act/heroineFine';
import { cueLog } from '../src/audio/cues';
import { bladeSpan, motionOf } from '../src/present/act/ninjaAct';
import { fallShots, snapFall, Kneel, type PrologueHost } from '../src/present/act/prologue';
import type { Foe } from '../src/present/act/enemy';
import type { CamKey } from '../src/present/act/timeline';

vi.mock('../src/present/fx/fx', () => ({ fxSmoke() {}, fxGlow() {}, fxImpact() {}, fxSparks() {}, fxRing() {} }));
vi.mock('../src/present/fx/blocks', () => ({ addBlock() {} }));
vi.mock('../src/present/act/blood', () => ({ blood: { spray() {}, drip() {}, pool() {} } }));

describe('崔玄 · 雪院接势', () => {
  it.each([.22, .91, 1.86])('在 %s 秒跳过也能直接接到同一跪姿和落刀，不补播受击', skip => {
    const hero = new BattleActor(FINE_HAT), foe = new BattleActor('cx_boss'), kneel = new Kneel();
    const scene = new Group(); scene.add(hero.root, foe.root);
    const mark = new Vector3(0, 0, 2);
    hero.place(mark.clone(), Math.PI); foe.place(new Vector3(0, 0, -.75), 0);
    const host = { hero: { a: hero, pos: mark.clone() }, kneel } as PrologueHost;
    const boss = { kind: 'cx_boss', a: foe, pos: foe.home.clone() } as Foe;
    try {
      let elapsed = 0;
      for (const shot of fallShots(host, boss)) {
        let event = 0;
        for (let t = 1 / 30; t < shot.dur && elapsed < skip; t += 1 / 30) {
          while (shot.at && event < shot.at.length && t >= shot.at[event][0]) shot.at[event++][1]();
          shot.tick?.(t, 1 / 30); elapsed += 1 / 30;
        }
      }
      cueLog.length = 0;
      snapFall(host, boss, mark);
      expect(hero.bonePos('shinR').y).toBeLessThan(.09);
      expect(host.hero.pos.z).toBeCloseTo(2.54);
      expect(boss.pos.distanceTo(hero.home)).toBeCloseTo(1.89);
      expect(hero.bones.weapon.visible).toBe(false);
      const sword = kneel['sword']!;
      expect(sword.t).toBe(1);
      expect(sword.g.position.distanceTo(sword.p1)).toBeLessThan(.001);
      expect(cueLog).toHaveLength(0);
    } finally { kneel.stop(); hero.dispose(); foe.dispose(); }
  });

  it.each([24, 30, 60])('以 %i 帧率接住末子，连续逼近，待刘白跪稳后才出音乐信号', fps => {
    const hero = new BattleActor(FINE_HAT), foe = new BattleActor('cx_boss'), kneel = new Kneel();
    const scene = new Group(); scene.add(hero.root, foe.root);
    cueLog.length = 0;
    hero.t = foe.t = 0;
    hero.home.set(2, 0, -1);
    const host = { hero: { a: hero, pos: hero.home.clone() }, kneel } as PrologueHost;
    const before = hero.home.clone();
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
          if (i === 0 && t >= .78 && t - dt < .78) {
            const { root, tip } = bladeSpan(hero), bind = root.lerp(tip, .34);
            const edge = bladeSpan(foe), axis = edge.tip.clone().sub(edge.root).normalize();
            const d = bind.clone().sub(edge.root).dot(axis);
            expect(d).toBeGreaterThan(.15);
            expect(d).toBeLessThan(edge.root.distanceTo(edge.tip));
            expect(edge.root.addScaledVector(axis, d).distanceTo(bind)).toBeLessThan(.1);
          }
          if (i === 1 && t < .45) {
            expect(kneel.active).toBe(false);
            expect(hero.home.distanceTo(before)).toBeLessThan(.001);
            expect(cueLog.some(c => c.name === 'hitKick')).toBe(t >= .36);
            if (t >= .36) {
              const wound = hero.bonePos('chest', -.02, .06, .16);
              contact = foe.bonePos('offhand').distanceTo(wound);
              expect(contact).toBeLessThan(.096);
              expect(foe.bonePos('handL').distanceTo(wound)).toBeLessThan(.15);
            }
          }
          expect(host.hero.pos.distanceTo(hero.home)).toBeLessThan(.001);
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
        expect(boss.pos.distanceTo(hero.home)).toBeCloseTo(i ? 1.89 : 1.35, 4);
        expect(hero.bones.weapon.visible).toBe(false);
      }
      expect(contact).toBeLessThan(.096);
      const sounds = cueLog.map(c => c.name);
      expect(sounds.filter(c => c === 'hitKick')).toHaveLength(1);
      expect(sounds.lastIndexOf('bladeRing')).toBeLessThan(sounds.indexOf('hitKick'));
      expect(sounds.indexOf('hurt')).toBeGreaterThan(sounds.indexOf('hitKick'));
      expect(sounds.lastIndexOf('land')).toBeGreaterThan(sounds.indexOf('hurt'));
      expect(transfers).toBeGreaterThanOrEqual(3);
      expect(foe.running).toBe(false);
      expect(onSettled).toHaveBeenCalledTimes(1);
      expect(settled).toBeGreaterThanOrEqual(2.39);
    } finally { kneel.stop(); hero.dispose(); foe.dispose(); }
  });
});
