import { describe, expect, it } from 'vitest';
import { Action, resetPose } from '../src/present/actors/rig';
import { BattleActor } from '../src/present/bestiary/battle';
import { FINE_HAT } from '../src/present/act/heroineFine';
import { modelDef } from '../src/present/bestiary/models';
import { poseBossPerformance } from '../src/present/act/foes/bossPerformance';
import { guardianLook } from '../src/present/act/foes/guardianDetail';
import '../src/present/act/foes/hj_models';
import '../src/present/act/foes/ly_models';
import '../src/present/act/foes/xp_models';
import '../src/present/act/foes/r45_models';
import '../src/present/act/foes/north_models';
import '../src/present/act/foes/generals_models';

const guards = [
  ['pb_heishan', 'hj_brute_e'], ['pb_feixiong', 'ly_halberd_e'],
  ['pb_xianzhen', 'ly_rider_e'], ['pb_yingge', 'xp_assassin_e'],
  ['pb_tiebi', 'wl_shield_e'], ['pb_daowei', 'cx_guard_e'],
] as const;
const cast = [
  ...['hj_boss', 'ly_boss', 'xp_boss', 'wl_boss', 'cx_boss',
    'nr1_boss', 'nr2_boss', 'nr3_boss', 'nr4_boss', 'gen_lubu',
    'gen_zhaoyun', 'gen_xiahoudun', 'gen_luxun', 'gen_huatuo', 'gen_zhangliao',
  ].map(id => modelDef(id)),
  ...guards.map(([kind, id]) => guardianLook(kind, id)),
];
const sample = (a: BattleActor) => Object.values(a.bones).flatMap(b => b.quaternion.toArray());
const still = (a: BattleActor) => [
  ...a.off.toArray(), ...a.home.toArray(), a.yaw,
  ...['hips', 'footL', 'footR', 'horse', 'saddleSeat'].flatMap(key => a.bones[key]?.quaternion.toArray() ?? []),
];

describe('首领、镇守和名将动作', () => {
  it('21 人保留脚底、骑乘和发射点，各自动作平滑起落，采样不受帧率影响', () => {
    const poses = new Set<string>();
    for (const def of cast) {
      const a = new BattleActor(def);
      try {
        const original = sample(a), base = still(a);
        const pose = (k: number, dt = 1 / 60) => {
          resetPose(a.bones);
          const act = a.act!;
          act.t = k * act.dur;
          poseBossPerformance(a, dt);
          expect(act.t).toBe(k * act.dur);
          expect(still(a), def.name).toEqual(base);
          return sample(a);
        };
        const act = a.play(new Action('attack', 1.2, .55, { atk: 'sweep' }));
        expect(pose(0)).toEqual(original);
        const load = pose(.28);
        expect(load, def.name).not.toEqual(original);
        expect(pose(.28, .1)).toEqual(load);
        poses.add(JSON.stringify([a.bones.neck.rotation.toArray(), a.bones.spine.rotation.toArray()]));
        resetPose(a.bones);
        const point = a.weapon();
        pose(act.at);
        expect(a.weapon().distanceTo(point), def.name).toBeLessThan(1e-7);
        expect(pose(.86), def.name).not.toEqual(original);
        expect(pose(1), def.name).toEqual(original);
        a.play(new Action('hurt', .4, .1, { power: 1.25, fromAngle: .64 }));
        expect(pose(.3), def.name).not.toEqual(original);
        expect(pose(1)).toEqual(original);
        for (const name of ['bossSignal', 'fall', 'collapse']) {
          a.play(new Action(name, 1));
          expect(pose(.35)).toEqual(original);
        }
        a.act = null;
        a.setRunning(true, 2.4);
        a.update(.14);
        resetPose(a.bones);
        poseBossPerformance(a, 1 / 30);
        expect(sample(a), def.name).not.toEqual(original);
        expect(sample(a).every(Number.isFinite)).toBe(true);
      } finally { a.dispose(); }
    }
    expect(poses.size).toBe(21);
  }, 20000);

  it('殷毒藏袖与谢渊单手举子在前摇时能从轮廓分辨', () => {
    const yin = new BattleActor('nr2_boss'), xie = new BattleActor('nr4_boss');
    try {
      for (const a of [yin, xie]) {
        a.t = 1;
        a.play(new Action('cast', 1.25, .6)).t = .46;
        a.update(0);
      }
      expect(yin.bonePos('handL').y).toBeLessThan(yin.bonePos('shL').y);
      expect(xie.bonePos('handL').y).toBeGreaterThan(xie.bonePos('shL').y);
      expect(xie.bonePos('handR').y).toBeLessThan(xie.bonePos('handL').y - .25);
      for (const a of [yin, xie]) {
        const act = a.act!;
        act.t = act.dur * act.at;
        a.update(0);
        const point = a.weapon();
        poseBossPerformance(a, 0);
        expect(a.weapon().distanceTo(point)).toBeLessThan(1e-7);
      }
    } finally { yin.dispose(); xie.dispose(); }
  });

  it('共用编号的普通精英、刘白和老版模型不叠加动作', () => {
    const base = modelDef('hj_boss');
    for (const def of [...guards.map(([, id]) => modelDef(id)),
      FINE_HAT, { ...base, previousLook: true as const }]) {
      const a = new BattleActor(def);
      try {
        a.play(new Action('hurt', 1)).t = .27;
        const original = sample(a);
        poseBossPerformance(a, .03);
        expect(sample(a), def.id).toEqual(original);
      } finally { a.dispose(); }
    }
  });
});
