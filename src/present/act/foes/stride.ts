import { clock } from '../../engine/clock';
import { fx_, type Foe, type FoeWorld } from '../enemy';
import { TUNE } from '../tune';

/** 只观察已经走过的脚步。用场景时钟，首领自身减速不会把玩家的速度放大。 */
export function observeStride(f: Foe, w: FoeWorld) {
  const s = fx_(f), p = w.heroPos, dt = clock.time - s.stepTime;
  const dx = p.x - s.stepX, dz = p.z - s.stepZ;
  s.stepTime = clock.time; s.stepX = p.x; s.stepZ = p.z;
  // 首帧、瞬移、冲刺、长停顿都不拿来推算落点。
  if (!(dt > 0 && dt < .2) || Math.hypot(dx, dz) > TUNE.heroSpeed * dt * 1.4) {
    s.runTime = s.runX = s.runZ = 0;
    return;
  }
  const blend = 1 - Math.exp(-dt * 10);
  s.runTime += dt;
  s.runX += (dx / dt - s.runX) * blend;
  s.runZ += (dz / dt - s.runZ) * blend;
}

/** 亮预警时只取一次，最多封住前方约一步冲刺的距离。换向、停步都能骗过这一手。 */
export function leadStep(f: Foe, w: FoeWorld, seconds: number) {
  const s = fx_(f), p = w.heroPos.clone();
  if (!(s.runTime >= .28)) return p;
  const speed = Math.hypot(s.runX, s.runZ);
  if (speed < 2.4) return p;
  const t = Math.min(seconds, 5.2 / speed);
  p.x += s.runX * t; p.z += s.runZ * t;
  w.clamp(p, .5);
  return p;
}
