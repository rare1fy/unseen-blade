import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Action } from '../src/present/actors/rig';
import { BattleActor } from '../src/present/bestiary/battle';
import { ROSTER } from '../src/present/bestiary/models';
import { movesOf } from '../src/present/act/animCatalog';
import { poseTroop, troopStep } from '../src/present/act/foes/troopPerformance';
import '../src/present/act/foes/hj_models';
import '../src/present/act/foes/hj_poses';
import '../src/present/act/foes/ly_models';
import '../src/present/act/foes/ly_poses';
import '../src/present/act/foes/xp_models';
import '../src/present/act/foes/xp_poses';
import '../src/present/act/foes/r45_models';
import '../src/present/act/foes/r45_pose';
import '../src/present/act/foes/north_models';

const troops = ROSTER.filter(d => /^(hj|ly|xp|wl|cx|nr)_/.test(d.id)
  && !d.id.startsWith('nr_captive_') && (d.group === '普通' || d.group === '精英'));

const snapshot = (actor: BattleActor) => Object.values(actor.bones).flatMap(b =>
  [...b.quaternion.toArray(), ...b.position.toArray()]);

describe('普通兵、精英与四足动作', () => {
  it('覆盖各区战斗兵且不接管角色、首领、俘虏和名将', () => {
    expect(troops).toHaveLength(76);
    expect(troops.filter(d => !troopStep(d.id)).map(d => d.id)).toEqual([]);
    for (const d of troops) expect(troopStep(d.id)!.elite, d.id).toBe(d.group === '精英');
    for (const id of ['fine_hat', 'fine_white', 'npc_donkey', 'hj_boss', 'nr1_boss', 'nr_captive_a', 'gen_lubu']) {
      expect(troopStep(id)).toBeUndefined();
    }
    expect(troopStep('nr_chess_b')!.style).not.toBe(troopStep('nr_chess_w')!.style);
  });

  it('按原动作时钟采样所有模型，接触帧不偏移，受击不重写位移', () => {
    const failed: string[] = [];
    for (const { id } of troops) {
      const actor = new BattleActor(id);
      try {
        actor.t = 1.25;
        actor.place(new Vector3(2, 0, 3), .45);
        const spec = movesOf(id)[0];
        const act = actor.play(new Action(spec.name, spec.dur, spec.at, { atk: spec.atk }));
        for (const k of [.3 * act.at, act.at, .8 + act.at * .2]) {
          act.t = k * act.dur;
          actor.update(0);
          if (!snapshot(actor).every(Number.isFinite)) failed.push(id + ':pose');
          if (k === act.at && !id.startsWith('ly_rider')) {
            const before = snapshot(actor);
            poseTroop(actor, 1 / 60);
            if (snapshot(actor).some((x, i) => Math.abs(x - before[i]) > 1e-7)) failed.push(id + ':contact');
          }
        }
        const hit = actor.hurt(1.2, .73);
        actor.update(.2);
        const off = actor.off.clone(), home = actor.home.clone(), at = hit.t;
        poseTroop(actor, 1 / 30);
        if (!off.equals(actor.off) || !home.equals(actor.home) || actor.act !== hit || hit.t !== at) failed.push(id + ':motion');
      } finally { actor.dispose(); }
    }
    expect(failed).toEqual([]);
  }, 30000);

  it('盾卒、轻兵、黑白棋与精英在相同时间点有不同的重心和步频', () => {
    const ids = ['ly_shield', 'hj_mob', 'nr_chess_w', 'nr_chess_b', 'nr_chess_b_e'];
    const gaits = ids.map(id => {
      const a = new BattleActor(id);
      try {
        a.t = 1.25;
        a.place(new Vector3(), 0);
        a.update(0);
        const sink = a.bones.hips.rest!.p.y - a.bones.hips.position.y;
        a.setRunning(true, 2.15);
        for (let i = 0; i < 30; i++) {
          a.home.z += 2.15 / 60;
          a.update(1 / 60);
        }
        return { sink, phase: a.stridePhase };
      } finally { a.dispose(); }
    });
    expect(new Set(gaits.map(g => g.phase.toFixed(4))).size).toBe(ids.length);
    expect(gaits[0].sink).toBeGreaterThan(gaits[1].sink);
    expect(gaits[4].sink).toBeGreaterThan(gaits[3].sink);
  });
});

it('按世界来向向两侧倒下，重甲迟于轻装着地，停留帧不因展示视角改变', () => {
  const yaw = 1.2;
  const heavy = new BattleActor('nr_chess_b'), light = new BattleActor('nr_chess_w');
  try {
    for (const a of [heavy,light]) {
      a.place(new Vector3(), yaw);
      a.fall(yaw + (a === heavy ? Math.PI / 2 : -Math.PI / 2));
      a.update(.54);
    }
    expect(heavy.off.x).toBeLessThan(0);
    expect(light.off.x).toBeGreaterThan(Math.abs(heavy.off.x));
    for (const a of [heavy,light]) {
      a.update(.68);
      const x = a.off.x;
      expect(Math.abs(x)).toBeCloseTo(.29);
      a.place(new Vector3(), yaw + Math.PI);
      a.update(.05);
      expect(a.off.x).toBeCloseTo(x);
      a.revive();
      a.update(.05);
      expect(a.off.x).toBeCloseTo(0);
    }
  } finally { heavy.dispose(); light.dispose(); }
});

it('骑兵侧倒屈腿，披风着地后停止迎风摆动', () => {
  const rider = new BattleActor('ly_rider_e'), officer = new BattleActor('nr1_boss');
  try {
    for (const a of [rider,officer]) {
      a.fall(0);
      for (let i=0;i<28;i++) a.update(.05);
    }
    expect(Math.abs(rider.bones.hips.rotation.z)).toBeGreaterThan(1.45);
    expect(rider.bones.horseShinFL.rotation.x).toBeGreaterThan(.4);
    for (const b of [officer.bones.cape,officer.bones.clA1,officer.bones.clA2]) {
      expect(b.rotation.x).toBeCloseTo(b.rest!.r.x);
    }
  } finally { rider.dispose(); officer.dispose(); }
});
