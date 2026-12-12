import { curve, mov, rot } from '../../actors/rig';
import type { BattleActor } from '../../bestiary/battle';
import { POSE_AFTER } from '../../bestiary/poseHooks';
import { articulateArms, plantStance } from './stageRig';

// 撞墙由实际碰撞开拍。先回弹、后屈膝落盾，直到硬直末段才重新抬头合盾。
// 破势或死亡会用新动作直接替换它，不在定时器中二次抢写骨骼。
POSE_AFTER.nr3_boss = (b, _time, act, _off, actor) => {
  if (act?.name !== 'tigerReel') return;
  const a = actor as BattleActor;
  const t = act.k;
  const snap = curve(t, [[0, 0], [.045, 1], [.155, 0]]);
  const buckle = curve(t, [[0, 0], [.08, .18], [.22, 1], [.36, .85], [.68, .94], [.92, .06], [1, 0]]);
  const arm = curve(t, [[0, 0], [.075, 1], [.20, .38], [.32, .72], [.78, .65], [1, 0]]);
  const gaze = curve(t, [[0, 0], [.08, -.3], [.26, 1], [.58, .96], [.79, 0], [1, 0]]);
  const sway = Math.sin(14 * t) * buckle;
  mov(b.hips, 0, -.245 * buckle - .05 * snap, -.07 * snap);
  rot(b.spine, -.24 * snap + .39 * buckle, -.1 * buckle, .08 * sway);
  rot(b.chest, -.18 * snap + .21 * buckle, .16 * arm, .11 * arm);
  rot(b.head, .37 * gaze - .17 * snap, -.17 * sway, -.12 * arm);
  rot(b.armL, -.94 * snap - .36 * buckle, .2 * arm, .68 * arm);
  rot(b.foreL, -.63 * arm);
  rot(b.handL, 1.04 * arm, -.25 * buckle);
  rot(b.armR, .27 * snap - .41 * buckle, -.15 * arm, -.53 * arm);
  rot(b.foreR, -.54 * arm);
  rot(b.handR, -.24 * buckle, .16 * sway);
  plantStance(a, .11, .15, Math.min(1, (snap + buckle) * 2));
  articulateArms(a);
};
