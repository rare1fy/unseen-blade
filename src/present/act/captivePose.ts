import type { BattleActor } from '../bestiary/battle';
import { resetPose, mov, rot } from '../actors/rig';

function smooth(x: number) {
  x = Math.min(1, Math.max(0, x));
  return x * x * (3 - 2 * x);
}

/** 根据大腿与小腿的实际长度压低髋部，支撑脚落地，摆动脚的脚尖随步抬起。 */
export function supportStride(a: BattleActor, phase: number, weight: number, reach: number, crouch = 0) {
  const b = a.bones;
  const t = Math.abs(b.shinL?.position.y ?? 0.35), k = Math.abs(b.footL?.position.y ?? 0.25);
  let height = 0;
  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? 1 : -1;
    const stride = Math.sin(phase) * sign;
    const swing = Math.max(0, -Math.cos(phase) * sign) ** 2 * weight;
    const flex = (1 - weight) * (1.8 * crouch) + weight * 0.24 + 0.94 * swing;
    const thigh = (1 - weight) * (-1.22 * crouch) + weight * (reach * stride - 0.12) - 0.58 * swing;
    height = Math.max(height, t * Math.cos(thigh) + k * Math.cos(thigh + flex));
    rot(b['leg'+side], thigh, sign * (0.15 - 0.10 * weight), sign * (0.1 - 0.06 * weight));
    rot(b['shin'+side], flex);
    rot(b['foot'+side], -thigh - flex + 0.26 * swing);
  }
  mov(b.hips, -0.018 * Math.cos(phase) * weight, height - t - k, 0);
}

/** 同一批民夫在驿站和囚笼沿用各自性格。戴枷者低头护肩，末尾一人频频回望。 */
export function poseCaptiveCrouch(a: BattleActor, t: number, seed: number, fear = 0.35) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const kind = seed % 3;
  const br = Math.sin(t * (2.8 + kind * 0.42) + seed * 2.1);
  const flinch = Math.max(0, Math.sin(2.5*t + seed*1.8)) ** 6 * fear;
  const trem = (0.009 + flinch * 0.045) * Math.sin(22*t + seed);
  const peek = Math.max(0, Math.sin(1.5*t + seed*2.4)) ** 4;
  supportStride(a, 0, 0, 0, 1);
  rot(b.spine, 0.22 + 0.055*fear + 0.028*br, 0.045*peek, 0.04*(kind-1));
  rot(b.chest, 0.14 + 0.085*flinch, -trem, trem);
  rot(b.head, (kind === 1 ? 0.15 : 0.07) + 0.12*flinch - 0.22*peek, (kind === 2 ? -0.48 : 0.24)*peek, trem);
  for (const s of ['L', 'R'] as const) {
    const dir = s === 'L' ? 1 : -1;
    rot(b['arm'+s], -0.74 - 0.08*flinch, -0.28*dir, -0.14*dir);
    rot(b['fore'+s], -0.82 + trem, -0.24*dir);
  }
}

export function poseCaptiveFlee(a: BattleActor, phase: number, weight: number, seed: number) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  const kind = seed % 3, p = phase + (kind === 1 ? Math.PI : 0);
  const step = Math.sin(p) * weight;
  const glance = kind === 2 ? smooth((phase - 4) / 3) * smooth((14 - phase) / 4) * weight : 0;
  supportStride(a, p, weight, kind === 1 ? 0.49 : 0.61, 1);
  rot(b.spine, 0.24 + weight * (kind === 1 ? 0.13 : 0.06), -0.13 * step, 0.035 * Math.cos(p) * weight);
  rot(b.chest, 0.15, 0.075 * step - 0.16 * glance);
  rot(b.head, 0.11 - 0.32 * weight, -0.62 * glance, 0.065 * step);
  const guard = 0.065 * Math.sin(2 * p - 0.5) * weight;
  for (const s of ['L', 'R'] as const) {
    const dir = s === 'L' ? 1 : -1;
    rot(b['arm'+s], -0.74 - 0.13 * weight + guard + step * dir * 0.038, -0.28*dir, -0.14*dir);
    rot(b['fore'+s], -0.82 - 0.45*guard, -0.24*dir);
  }
}
