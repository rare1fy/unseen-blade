import { afterEach, describe, expect, it } from 'vitest';
import { BattleActor } from '../src/present/bestiary/battle';
import { POSE_HOOKS } from '../src/present/bestiary/poseHooks';
import { resetPose } from '../src/present/actors/rig';
import { ACTIVE_TALK } from '../src/present/look/actorFace';
import { HIDEOUT_PEOPLE, HIDEOUT_DONKEY } from '../src/present/act/hideout_people';
import { CART_DEF } from '../src/present/act/hanshan_people';
import { CELL } from '../src/present/bestiary/kit';
import { poseCaptiveCrouch, poseCaptiveFlee } from '../src/present/act/captivePose';
import '../src/present/act/foes/north_models';

function pose(actor: BattleActor, t: number, state: object = {}) {
  resetPose(actor.bones);
  POSE_HOOKS[actor.def.id](actor.bones, t, null, actor.off, Object.assign(actor, state));
}

afterEach(() => { ACTIVE_TALK.who = ''; ACTIVE_TALK.typing = false; });

describe('据点与剧情配角的表演', () => {
  it('五位说话人分开响应，离开对白后平滑回到原动作', () => {
    for (const [who, def] of Object.entries(HIDEOUT_PEOPLE)) {
      const a = new BattleActor(def), b = new BattleActor(def);
      ACTIVE_TALK.who = '';
      pose(a, 0);
      ACTIVE_TALK.who = who;
      for (let n = 1; n <= 18; n++) pose(a, n / 60);
      ACTIVE_TALK.who = '';
      pose(b, 0.3);
      expect(Math.abs(a.bones.head.rotation.x - b.bones.head.rotation.x), who).toBeGreaterThan(0.04);
      for (let n = 19; n <= 90; n++) pose(a, n / 60);
      pose(b, 1.5);
      expect(a.bones.head.rotation.x).toBeCloseTo(b.bones.head.rotation.x, 3);
    }
  });

  it('长裙下的两只鞋交替出步，俯身收裙不会把脚压进地里', () => {
    for (const def of [HIDEOUT_PEOPLE.sunao, HIDEOUT_PEOPLE.luzhao]) {
      const a = new BattleActor(def);
      pose(a, 0, { walkPh: 0, field: true });
      const b = a.bones;
      expect(b.footL.position.z).toBeGreaterThan(b.footR.position.z);
      pose(a, 0.3, { walkPh: Math.PI });
      expect(b.footL.position.z).toBeLessThan(b.footR.position.z);
      if (def === HIDEOUT_PEOPLE.sunao) {
        pose(a, 0.6, { walkPh: undefined, kneel: 0.62 });
        expect(b.robe1.scale.y).toBeLessThan(0.9);
        expect(b.hips.position.y + b.footL.position.y).toBeCloseTo(b.hips.rest!.p.y + b.footL.rest!.p.y);
      }
    }
  });

  it('驴四蹄异相，车轮按位移转，停住后车板回稳', () => {
    const d = new BattleActor(HIDEOUT_DONKEY);
    pose(d, 0, { walkPh: 0.27 });
    const angles = ['legFL','legFR','legBL','legBR'].map(n => d.bones[n].rotation.x.toFixed(2));
    expect(new Set(angles).size).toBe(4);
    const cart = new BattleActor(CART_DEF);
    cart.yaw = 0;
    pose(cart, 0);
    cart.home.z += 6 * CELL;
    pose(cart, 0.1);
    expect(cart.bones.body.rotation.x + cart.bones.wheelL.rotation.x).toBeCloseTo(1);
    for (let i = 2; i <= 15; i++) pose(cart, i / 10);
    expect(cart.bones.body.rotation.x).toBeCloseTo(0, 5);
    expect(cart.bones.wheelR.rotation.x).toBeCloseTo(1, 5);
  });

  it('民夫由蹲到跑有连续重心，戴枷者与最后一人的回望分开', () => {
    const glances = ['nr_captive_a', 'nr_captive_b', 'nr_captive_c'].map((id, i) => {
      const a = new BattleActor(id);
      poseCaptiveCrouch(a, 0.4, i);
      const y = a.bones.hips.position.y;
      poseCaptiveFlee(a, 0, 0, i);
      expect(a.bones.hips.position.y).toBeCloseTo(y, 5);
      poseCaptiveFlee(a, 8, 1, i);
      expect(a.bones.hips.position.y).toBeGreaterThan(y);
      return a.bones.head.rotation.y;
    });
    expect(glances[2]).toBeLessThan(glances[1] - 0.5);
  });
});
