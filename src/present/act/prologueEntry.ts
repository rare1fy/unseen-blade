import { QuadraticBezierCurve3, Vector3 } from 'three';
import type { BattleActor } from '../bestiary/battle';
import type { VaultPhase } from './prologue';
import type { Foe } from './enemy';
import { articulateArms, plantStance } from './foes/stageRig';
import { PLAY } from '../scenes/props';
import { queryRealGroundY, type RealEntryCtx } from './entryPaths';
import { wrapAngle } from './templeShiftMotion';

export const AMBUSH_WIDE = 2.35, AMBUSH_CLOSE = 1.55;
const DRIVE = .24, BRAKE = .38, RUN_RAMP = (DRIVE + BRAKE) / 2;
const smooth = (u: number) => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);

export interface SentryPath {
  from: Vector3;
  gate: Vector3;
  to: Vector3;
  bend: QuadraticBezierCurve3;
  distance: number;
  t0: number;
  delay: number;
  runTime: number;
}

// The runners are visible behind the doors from the first frame. Stagger their
// strides, not their appearance. The archer hangs back behind the other two.
const formation = [
  { lane: -1, x: -2.25, z: -2.82, depth: 3.20, delay: 0, arrive: 3.18 },
  { lane:  1, x:  2.65, z: -2.92, depth: 3.42, delay: .21, arrive: 3.58 },
  { lane:  0, x:  -.54, z: -5.42, depth: 4.25, delay: .33, arrive: 3.66 },
];

/** Stay straight through the entire sweep of both inward-opening doors.
 *  Only then fan out, leaving the second sentry room to step into his line. */
export function sentryPaths(ctx: RealEntryCtx, hero: Vector3, ahead: number): SentryPath[] {
  const north = ctx.arena?.gates.find(g => g.open && g.id === 'back' && g.along === 'x');
  if (!north) return [];
  const lanes = formation.map(mark => {
    const x = north.x + mark.lane * north.w * .25;
    const from = new Vector3(x, 0, north.z - mark.depth);
    const gate = new Vector3(x, 0, north.z);
    const mouth = new Vector3(x, 0, north.z + north.w / 2 + .48);
    return { mark, from, gate, mouth };
  });
  // The road is clear; sides of the yard can hold hay, baskets and braziers.
  // Prefer a formation around the actual stop. Move the group towards the road
  // together if the player wandered to the edge, preserving lane order.
  const reach = Math.min(hero.z, north.z + ahead * 2);
  const clear = (a: Vector3, b: Vector3) => !ctx.solids.sweep(a.x, a.z, b.x, b.z, .56);
  for (let offset = 0; offset <= 8; offset++) {
    const center = hero.x + (north.x - hero.x) * offset / 8;
    for (const [spread, dz] of [[1, 0], [.85, 0], [.72, -.25], [.72, -.9], [.72, -1.8]]) {
      const paths: SentryPath[] = [];
      for (const { mark, from, gate, mouth } of lanes) {
        // The archer keeps a view down the road when the player stops by a wall.
        const to = new Vector3((mark.lane ? center : center * .15) + mark.x * spread, 0, reach + mark.z + dz);
        // Leave the blade within reach of his next step and Liu Bai's draw.
        if (offset < 8 && mark.lane === 1 && to.distanceTo(hero) > 4.5) {
          to.sub(hero).setLength(4.5).add(hero);
        }
        if (to.x < PLAY.x0 + .8 || to.x > PLAY.x1 - .8 || to.z <= mouth.z + .6 || to.z > PLAY.z1 - .8 ||
            to.distanceTo(hero) < 2.7 || !ctx.solids.free(to.x, to.z, .8)) break;
        if (mark.lane === 1 && !clear(to, to.clone().lerp(hero, .95 / to.distanceTo(hero)))) break;
        const control = mouth.clone();
        // Hold the lane past the stacked goods before turning onto the cross street.
        control.z += (to.z - mouth.z) * .92;
        const bend = new QuadraticBezierCurve3(mouth, control, to);
        bend.arcLengthDivisions = 32;
        const distance = from.distanceTo(mouth) + bend.getLength();
        const runTime = mark.arrive - mark.delay;
        if (distance > (runTime - RUN_RAMP) * 6.95 || !clear(from, mouth)) break;
        let last = mouth;
        for (let i = 1; i <= 16; i++) {
          const point = bend.getPoint(i / 16);
          if (!clear(last, point) || queryRealGroundY(ctx, point.x, point.z) == null) break;
          last = point;
        }
        if (!last.equals(to)) break;
        paths.push({ from, gate, to, bend, distance, t0: 0, delay: mark.delay, runTime });
      }
      if (paths.length === lanes.length) return paths;
    }
  }
  return [];
}

/** Both camera angles use the same distance clock. The real enemy gait tracks
 *  distance, banks through the turn and settles the feet as the sprint ends. */
export function advanceSentry(f: Foe, p: SentryPath, hero: Vector3, t: number, dt: number) {
  const run = Math.max(0, t - p.delay), left = p.runTime - run;
  const sprint = p.distance / (p.runTime - RUN_RAMP);
  const moved = left <= 0 ? p.distance
    : run < DRIVE ? sprint * run * run / (2 * DRIVE)
    : left < BRAKE ? p.distance - sprint * left * left / (2 * BRAKE)
    : sprint * (run - DRIVE / 2);
  const speed = sprint * Math.max(0, Math.min(1, run / DRIVE, left / BRAKE));
  const straight = p.bend.v0.z - p.from.z;
  let yaw = 0;
  if (moved <= straight) {
    f.pos.copy(p.from);
    f.pos.z += moved;
  } else {
    const u = p.bend.getUtoTmapping((moved - straight) / (p.distance - straight), 0);
    p.bend.getPoint(u, f.pos);
    const { v0, v1, v2 } = p.bend;
    yaw = Math.atan2(u * (v2.x - v1.x), (1 - u) * (v1.z - v0.z) + u * (v2.z - v1.z));
  }
  const facing = Math.atan2(hero.x - p.to.x, hero.z - p.to.z);
  yaw += wrapAngle(facing - yaw) * smooth(1 - left / .55);
  f.a.root.visible = true;
  f.a.yaw = f.yaw = yaw;
  f.a.setRunning(speed > .05, speed, yaw);
  f.a.update(dt);
  // The chest catches up a beat after the planted step. Leave the running legs,
  // grip and secondary headcloth motion to the same rig that takes over in combat.
  const brace = smooth(1 - left / BRAKE) - smooth((.04 - left) / .28);
  f.a.bones.chest.rotation.x += brace * .12;
  f.a.bones.head.rotation.x -= brace * .08;
  return { speed, throughGate: f.pos.z >= p.gate.z, braking: left <= BRAKE };
}

/** The unladen hand leads, eyes on the yard before the feet leave the parapet.
 *  Preserve the actor's secondary motion (notably the two headcloth chains).
 *  Ease the loaded stance back into this frame's actual locomotion pose. */
export function poseSentryVault(a: BattleActor, phase: VaultPhase, u: number) {
  const b = a.bones, archer = a.def.id === 'hj_archer', short = a.def.id.startsWith('hj_mob');
  const up = phase === 'climb', over = phase === 'perch', air = phase === 'leap', down = phase === 'land';
  const step = up ? Math.sin(u * Math.PI * 4) : 0;
  const lift = up ? 1 : over ? 1 - smooth(u / .7) : 0;
  const flight = air ? Math.sin(Math.PI * u) : 0;
  const set = over ? smooth((u - .16) / .56) : air ? 1 - smooth(u / .38) : 0;
  const impact = air ? .45 * smooth((u - .72) / .28)
    : down ? .45 + .55 * smooth(u / .3) - smooth((u - .3) / .7) : 0;
  const w = down ? 1 - smooth((u - .48) / .52) : 1;
  const load = set + impact;
  const turn = archer ? -1 : 1;
  const sink = (short ? .174 : archer ? .202 : .238) * load;
  const aim = (name: string, x: number, y = 0, z = 0) => {
    const bone = b[name];
    if (!bone) return;
    const r = bone.rotation;
    r.set(r.x + w * (x - r.x), r.y + w * (y - r.y), r.z + w * (z - r.z));
  };
  a.body.rotation.set(0, 0, 0);
  const hips = b.hips;
  hips.position.lerp(hips.rest!.p, w);
  hips.position.y += .04 * flight - sink - .035 * lift;
  hips.position.z -= .045 * load;
  aim('hips', 0, -.08 * turn * flight, .08 * step);
  aim('spine', .22 + .24 * load - .1 * lift, .12 * turn * (set - flight), .045 * step);
  aim('chest', .11 + .07 * load, -.16 * turn * lift);
  aim('neck', -.10 - .1 * load);
  aim('head', -.11 - .13 * lift + .08 * flight, .13 * turn * lift);
  // Loaded foot, scissoring knees, then a planted stagger with the lead leg absorbing the drop.
  aim('legL', -.51 - .34 * lift - .28 * step + .88 * flight, 0, .08);
  aim('legR', -.51 - .34 * lift + .28 * step - .61 * flight, 0, -.08);
  aim('shinL', .84 + .31 * lift + .24 * step + .27 * flight);
  aim('shinR', .84 + .31 * lift - .24 * step + .63 * flight);
  aim('footL', -.31 + .5 * flight);
  aim('footR', -.31 + .15 * flight);
  const contact = over ? smooth((u - .25) / .52) : air ? 1 - smooth(u / .28) + smooth((u - .68) / .32) : down ? w : 0;
  plantStance(a, .055, -.105, contact);
  const free = archer ? 'R' : 'L', held = archer ? 'L' : 'R';
  aim('arm' + free, -.62 - 1.18 * lift + .38 * step + .26 * flight, -.1 * turn, (.22 + .46 * flight) * turn);
  aim('fore' + free, -.48 - .22 * lift - .15 * step);
  aim('arm' + held, -.12 - .28 * lift + .36 * flight, .1 * turn, -(.25 + .2 * flight) * turn);
  aim('fore' + held, -.75 - .46 * lift - .17 * load);
  aim('hand' + held, -.20 - .55 * lift, -.29 * turn);
  if (lift > 0) articulateArms(a);
  // Keep wind and turn from the original cloth simulation. Add a little loft
  // while falling and let the tips recoil a beat after the body stops.
  for (const tail of ['scA', 'scB']) {
    const root = b[tail + '1'], tip = b[tail + '2'];
    if (root) root.rotation.x = Math.min(1.1, root.rotation.x + .32 * flight + .12 * impact);
    if (tip) tip.rotation.x = Math.max(-.45, Math.min(.55, tip.rotation.x + .19 * flight - .14 * impact));
  }
}
