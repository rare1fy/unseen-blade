import type { BattleActor } from '../bestiary/battle';

// The opening uses compound-snow, not the mountain road at hs_forge.
// Leave a gap down the middle of the casualties. The front two are almost
// at the gate, the last torch crosses it as the camera leaves the courtyard.
export const HANSHAN_RAIDERS = [
  { id: 'killer_cloak', x:  .18, z: -12.84, spd: 3.8,  side:  1, torch: 1 },
  { id: 'killer_cloak', x: -.29, z: -10.31, spd: 3.72, side: -1, torch: 1 },
  { id: 'killer_cloak', x:  .24, z:  -7.98, spd: 3.64, side:  1, torch: 0 },
  { id: 'killer_cloak', x: -.20, z:  -5.62, spd: 3.35, side: -1, torch: 0 },
  { id: 'killer_cloak', x:  .20, z:  -3.44, spd: 3.15, side:  1, torch: 1 },
] as const;

const QUARTER = Math.PI / 2;
const LANE_Z = -14.03;    // between the gate wall and the first stone step
const FLANK_X = 8.2;      // beyond the hall platform and overhanging eaves
const REAR_Z = -22;       // between the hall and the outer compound wall
const GATE_R = 1.06, HALL_R = 1.55;

/** Straight runs joined by tangent quarter turns. Sample by distance so
 *  neither the actor nor the stride speeds up at a corner. Mirror the route
 *  for the men peeling off left, keeping yaw continuous through the bends. */
export function sampleHanshanExit(index: number, elapsed: number) {
  const r = HANSHAN_RAIDERS[index], side = r.side;
  const at = (x: number, z: number, turn: number, visible = true) =>
    ({ x: side * x, y: 0, z, yaw: Math.PI + side * turn, visible });

  const startZ = LANE_Z + GATE_R, gateX = side * r.x + GATE_R;
  let d = elapsed * r.spd - (r.z - startZ);
  if (d < 0) return at(side * r.x, startZ - d, 0);
  if (d < QUARTER * GATE_R) {
    const a = d / GATE_R;
    return at(gateX - GATE_R * Math.cos(a), startZ - GATE_R * Math.sin(a), -a);
  }
  d -= QUARTER * GATE_R;
  const cornerX = FLANK_X - HALL_R;
  if (d < cornerX - gateX) return at(gateX + d, LANE_Z, -QUARTER);
  d -= cornerX - gateX;
  if (d < QUARTER * HALL_R) {
    const a = d / HALL_R;
    return at(cornerX + HALL_R * Math.sin(a), LANE_Z - HALL_R * (1 - Math.cos(a)), a - QUARTER);
  }
  d -= QUARTER * HALL_R;
  const flank = LANE_Z - REAR_Z - 2 * HALL_R;
  if (d < flank) return at(FLANK_X, LANE_Z - HALL_R - d, 0);
  d -= flank;
  if (d < QUARTER * HALL_R) {
    const a = d / HALL_R;
    return at(cornerX + HALL_R * Math.cos(a), REAR_Z + HALL_R * (1 - Math.sin(a)), a);
  }
  // Out of view behind the solid back of the hall. Never carry a hidden
  // actor through the rear wall or into the opposing file.
  const x = cornerX - (d - QUARTER * HALL_R);
  return at(Math.max(3, x), REAR_Z, QUARTER, x > 3);
}

export function poseHanshanExit(a: BattleActor, index: number, elapsed: number, dt: number) {
  const p = sampleHanshanExit(index, elapsed);
  a.root.visible = p.visible;
  if (!p.visible) return;
  a.home.set(p.x, p.y, p.z);
  a.root.position.copy(a.home);
  a.root.rotation.y = a.yaw = p.yaw;
  a.update(dt);
  a.bones.offhand.visible = !!HANSHAN_RAIDERS[index].torch;
}
