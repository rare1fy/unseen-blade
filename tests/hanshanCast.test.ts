import { describe, expect, it } from 'vitest';
import { Box3, PointLight, Vector3 } from 'three';
import { BattleActor } from '../src/present/bestiary/battle';
import {
  killerPose, killerSnap, KILLER_CLOAK, layHanshanVictim, torchLight, torchTip,
  WEN_ELDER_DEF, WEN_GUARD_DEF, WEN_SMITH_DEF,
} from '../src/present/act/hanshan_people';

describe('寒山坞夜袭的群演', () => {
  it('跑动中左右靴轮流承重，落地的靴子在雪上不滑动', () => {
    for (const speed of [3.15, 3.8]) {
      const a = new BattleActor(KILLER_CLOAK);
      try {
        a.t = .5;
        killerPose(a).walk = speed;
        killerSnap(a);
        const last = [new Vector3(), new Vector3()], plants = [0, 0];
        let maxSlide = 0, lowest = Infinity;
        const range = new Box3(), bounds = new Box3();
        for (let i = 0; i < 100; i++) {
          a.home.z = speed * i / 60;
          a.update(1 / 60);
          range.union(bounds.setFromObject(a.root, true));
          lowest = Math.min(lowest, bounds.setFromObject(a.bones.weapon, true).min.y);
          for (const [j, name] of ['footL', 'footR'].entries()) {
            const sole = a.bonePos(name, 0, -4 * a.cx, 0);
            if (i && Math.abs(last[j].y) < .0001 && Math.abs(sole.y) < .0001) {
              plants[j]++;
              maxSlide = Math.max(maxSlide, sole.distanceTo(last[j]));
            }
            last[j].copy(sole);
          }
        }
        expect(range.min.y).toBeGreaterThan(-.001);
        expect(Math.max(-range.min.x, range.max.x)).toBeLessThan(.65);
        expect(Math.min(...plants)).toBeGreaterThan(30);
        expect(maxSlide).toBeLessThan(.008);
        expect(lowest).toBeGreaterThan(.10);
      } finally { a.dispose(); }
    }
  });

  it('火光贴着焰芯，随人隐去，退出后移除', () => {
    const a = new BattleActor(KILLER_CLOAK);
    const clear = torchLight(a);
    const lamp = () => {
      const lights: PointLight[] = [];
      a.root.traverseVisible(o => { if (o instanceof PointLight) lights.push(o); });
      return lights[0];
    };
    try {
      a.home.set(2, 0, 3);
      a.yaw = .57;
      a.update(.02);
      expect(lamp().getWorldPosition(new Vector3()).distanceTo(torchTip(a))).toBeLessThan(.001);
      a.root.visible = false;
      expect(lamp()).toBeUndefined();
      a.root.visible = true;
      clear();
      expect(lamp()).toBeUndefined();
    } finally { clear(); a.dispose(); }
  });

  it('三种身形倒在雪地上，肩背与腿脚没有大段埋入地面', () => {
    for (const [def, poses] of [
      [WEN_GUARD_DEF, [.25, .32]], [WEN_ELDER_DEF, [.35, .72]], [WEN_SMITH_DEF, [.78, .82, .48]],
    ] as const) {
      const a = new BattleActor(def);
      try {
        for (const side of poses) {
          layHanshanVictim(a, side);
          const bottom = new Box3().setFromObject(a.root, true).min.y;
          for (const joint of ['legL', 'legR', 'armL', 'armR', 'head']) {
            const height = new Box3().setFromObject(a.bones[joint], true).min.y;
            expect(height, def.id + ' ' + joint).toBeLessThan(.065);
          }
          expect(a.faceOverride).toBe('hurt');
          expect(bottom).toBeGreaterThan(-.035);
          expect(bottom).toBeLessThan(.02);
        }
      } finally { a.dispose(); }
    }
  });
});
