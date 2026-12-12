import { Action, mov, rot } from '../../actors/rig';
import type { BattleActor } from '../../bestiary/battle';
import { articulateArms, plantStance } from './stageRig';

// Combat cues stay under AI control. None pauses input or creates a camera.
export type Signal = 'volley' | 'closeRanks' | 'extinguish' | 'encircle' |
  'raiseVessel' | 'spillVenom' | 'shieldWall' | 'bladeRain' | 'pincer' | 'snuffLamps';

export function signal(kind: Signal, length: number, at = 0.5) {
  return new Action('bossSignal', length, at, { kind });
}

function ease(x: number) {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
}

export function poseSignal(a: BattleActor, act: Action) {
  const b = a.bones, t = act.k, kind = act.data.kind as Signal;
  const beat = (start: number, peak: number, hold: number, end: number) =>
    ease((t - start) / (peak - start)) * ease((end - t) / (end - hold));
  const lead = beat(0, 0.16, 0.45, 0.80);
  const wind = beat(0.03, 0.31, 0.32, 0.55);
  const issue = beat(0.30, 0.51, 0.68, 1);
  const follow = beat(0.44, 0.61, 0.70, 0.98);
  const w = beat(0, 0.28, 0.66, 1);
  const weight = kind === 'shieldWall' || kind === 'bladeRain' ? 0.09 : 0.045;
  mov(b.hips, 0, -weight * w, 0);
  rot(b.hips, 0, 0.11 * (wind - issue));
  rot(b.chest, -0.09 * wind + 0.11 * issue, 0.22 * (wind - issue));
  rot(b.neck, 0.07 * lead - 0.09 * follow, -0.19 * lead + 0.12 * follow);
  switch (kind) {
    case 'volley': // Zhou Mo sights along his arm, then drops the order.
      rot(b.armL, -2.28 * wind - 1.18 * issue, -0.20 * issue, 0.33 * w);
      rot(b.foreL, -0.32 * wind - 0.16 * issue);
      rot(b.handL, 0.42 * follow);
      rot(b.jaw, 0.28 * issue);
      break;
    case 'closeRanks':
      rot(b.armL, -0.75 * w, 0, 1.04 * wind - 0.19 * issue);
      rot(b.foreL, -1.25 * issue, 0.40 * follow);
      rot(b.armR, -0.37 * issue, 0, -0.27 * wind);
      break;
    case 'extinguish': // A quiet turn of Cui Xuan's wrist.
      rot(b.armL, -0.69 * w, 0.18 * issue, 0.32 * issue);
      rot(b.foreL, -0.60 * wind - 0.25 * issue);
      rot(b.handL, 0.36 * follow, -0.80 * issue);
      rot(b.head, 0.13 * follow);
      break;
    case 'encircle': // Li Feng sweeps out, then draws his fist to his chest.
      rot(b.armL, -1.20 * w, 0.27 * issue, 1.08 * wind + 0.10 * issue);
      rot(b.foreL, -0.18 * wind - 1.35 * issue);
      rot(b.armR, 0.24 * wind - 0.43 * issue, 0, -0.32 * w);
      rot(b.jaw, 0.31 * issue);
      break;
    case 'raiseVessel':
    case 'spillVenom': {
      const spill = kind === 'spillVenom';
      rot(b.head, 0.24 * wind - 0.12 * issue);
      rot(b.armL, -0.42 * wind - (spill ? 1.0 : 1.56) * issue, 0, 0.34 * w);
      rot(b.foreL, -1.16 * wind - 0.40 * issue);
      rot(b.handL, spill ? 0.44 * issue : -0.22 * issue, 0, spill ? 0.68 * follow : 0);
      rot(b.armR, -0.38 * w, 0, -0.32 * w);
      break;
    }
    case 'shieldWall':
    case 'bladeRain': {
      const high = kind === 'bladeRain';
      rot(b.armL, -0.48 * wind - 1.05 * issue, 0.15 * issue, 0.23 * w);
      rot(b.foreL, -0.85 * wind - 0.33 * issue);
      rot(b.armR, -(high ? 2.24 : 1.14) * wind - 0.72 * issue, -0.08 * w, -0.35 * w);
      rot(b.foreR, -0.47 * w);
      rot(b.chest, 0.11 * follow);
      rot(b.jaw, 0.26 * issue);
      break;
    }
    case 'pincer':
    case 'snuffLamps': {
      const lamps = kind === 'snuffLamps';
      rot(b.armL, -0.43 * wind - 0.96 * issue, -0.26 * issue, lamps ? 0.87 * issue : 0.34 * wind);
      rot(b.foreL, -0.84 * wind - 0.37 * issue);
      rot(b.handL, -0.21 * wind + 0.47 * follow, 0.66 * issue);
      rot(b.head, 0.16 * follow, -0.23 * lead);
      rot(b.armR, -0.26 * w, 0.16 * wind, -0.14 * w);
      break;
    }
  }
  plantStance(a, 0.034 * w, 0.07 * w, w);
  articulateArms(a);
}
