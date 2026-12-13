import { Vector3 } from 'three';
import type { BattleActor } from '../bestiary/battle';
import type { VaultPhase } from './prologue';
import type { Foe } from './enemy';
import { articulateArms, plantStance } from './foes/stageRig';
import { PLAY } from '../scenes/props';
import { wallHOf } from '../asm/arena';
import { collectRealEntryCandidates, computeVaultTiming, evalVaultStep, queryRealGroundY, type RealEntryCtx, type RealEntryWay, type VaultTiming } from './entryPaths';
import { wrapAngle } from './templeShiftMotion';

export const AMBUSH_WIDE = 2.35, AMBUSH_CLOSE = 1.55;
const SPRINT = 5.4, BRAKE = .22, DRIVE = .14;
const RUN_RAMP = (DRIVE + BRAKE) / 2;
const smooth = (u: number) => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);

export interface SentryPath extends RealEntryWay {
  t0: number;
  timing: VaultTiming;
  runTime: number;
}

// The two exits replace the old flank vaults. The short walls between the gate
// roofs and north corners fall between the general 1.6 m samples. Jump past
// the corner braziers so the actors can turn inwards on clear snow.
function cornerVaults(ctx: RealEntryCtx, ways: RealEntryWay[]) {
  const height = ctx.stage?.entryWallHeightAt;
  if (!height || !ctx.arena?.openFront || ctx.grid) return;
  const wallH = ctx.arena.wallH ?? wallHOf(ctx.arena.style);
  for (const side of ['left', 'right'] as const) {
    const ref = ways.find(w => w.side === side);
    const gate = ctx.arena.gates.find(g => g.id === side && g.open);
    const z = PLAY.z0 + .75;
    if (!ref || !gate || z >= gate.z - gate.w / 2 - .55) continue;
    const x = ref.crest.x, outer = ref.from.x;
    const wallTopY = height(x + (outer - x) * .25, z);
    const fromGroundY = queryRealGroundY(ctx, outer, z);
    const lx = x + (side === 'left' ? 3 : -3);
    const ly = queryRealGroundY(ctx, lx, z);
    if (fromGroundY == null || ly == null || height(outer, z) > .4 ||
        wallTopY > wallH + .42 || wallTopY < Math.max(ly, fromGroundY) + 1.2 ||
        !ctx.solids.free(lx, z, .74)) continue;
    const from = new Vector3(outer, fromGroundY, z), land = new Vector3(lx, ly, z);
    ways.push({ ...ref, from, wallBase: from.clone(), crest: new Vector3(x, wallTopY, z),
      land, to: land.clone(), wallTopY, fromGroundY, wall: wallTopY - fromGroundY });
  }
}

/** Left, right, then beside the north gate. The third sentry keeps his distance.
 *  Test the whole lane, including the short step the second sentry takes in the dialogue.
 *  If the player listened at the very edge of the yard, stop short on clear snow. */
export function sentryPaths(ctx: RealEntryCtx, hero: Vector3, ahead: number): SentryPath[] {
  const ways = collectRealEntryCandidates(ctx, hero, -1, 0).filter(w => !w.rush);
  cornerVaults(ctx, ways);
  const paths: SentryPath[] = [];
  const vault = (w: RealEntryWay) => computeVaultTiming(w.wall, w.fromGroundY, w.wallTopY, w.land.y,
    Math.hypot(w.land.x - w.crest.x, w.land.z - w.crest.z));
  for (const [i, side] of (['left', 'right', 'back'] as const).entries()) {
    const t0 = .02 + .16 * i;
    const cost = (w: RealEntryWay) => (w.side === side ? 0 : 50) + (w.crest.z > hero.z - ahead ? 6 : 0) +
      (side === 'back' ? Math.abs(w.crest.x + 3.9) : Math.abs(w.crest.z - (hero.z - ahead - .9)));
    ways.sort((a, b) => cost(a) - cost(b));
    let best: SentryPath | undefined, score = Infinity;
    for (const w of ways) {
      if (cost(w) >= score || paths.some(p => p.land.distanceTo(w.land) < 1.6)) continue;
      // A landing clear of the brazier at boot height can still cross it on descent.
      if (ctx.solids.sweep(w.crest.x, w.crest.z, w.land.x, w.land.z, .54, 1.1)) continue;
      const timing = vault(w);
      const budget = AMBUSH_WIDE + AMBUSH_CLOSE - t0 - timing.totalBeforeRun - .08;
      // Only the longer run from a corner needs a faster approach to the same mark.
      const speedLimit = w.side !== 'back' && w.crest.z < hero.z - ahead ? 7.6 : SPRINT;
      const reach = (budget - RUN_RAMP) * speedLimit;
      const d = side === 'back' ? 5.45 : side === 'left' ? 3.6 : 3.95;
      const angle = side === 'back' ? -.1 : side === 'left' ? -.67 : .74;
      for (const turn of [0, .22, -.22, .44, -.44, .68, -.68, 1, -1]) {
        const to = new Vector3(hero.x + Math.sin(angle + turn) * d, 0, hero.z - Math.cos(angle + turn) * d);
        const length = to.distanceTo(w.land);
        if (length < 1.1) continue;
        const short = Math.max(0, length - reach);
        const penalty = cost(w) + short * 2 + Math.abs(turn) * 4;
        if (penalty >= score) continue;
        if (short) to.lerp(w.land, short / length);
        if (to.x < PLAY.x0 + .8 || to.x > PLAY.x1 - .8 || to.z < PLAY.z0 + .8 || to.z > PLAY.z1 - .8 ||
            to.distanceTo(hero) < 2.7 || paths.some(p => p.to.distanceTo(to) < 1.75)) continue;
        if (!ctx.solids.free(to.x, to.z, .82) || ctx.solids.sweep(w.land.x, w.land.z, to.x, to.z, .56)) continue;
        if (side === 'right' && ctx.solids.sweep(to.x, to.z, hero.x, hero.z, .45)) continue;
        const runTime = Math.min(budget, to.distanceTo(w.land) / SPRINT + RUN_RAMP);
        best = { ...w, to, t0, timing, runTime };
        score = penalty;
      }
    }
    if (!best) {
      const way = ways.find(w => paths.every(p => p.land.distanceTo(w.land) >= 1.6) && w.land.distanceTo(hero) > 2.7 &&
        !ctx.solids.sweep(w.crest.x, w.crest.z, w.land.x, w.land.z, .54, 1.1));
      if (!way) continue;
      const timing = vault(way);
      best = { ...way, t0, timing, runTime: 0 };
    }
    paths.push(best);
  }
  return paths;
}

// Both angles share the same clock. Vertical travel belongs to home.y because
// the actor's own pose resets its local offsets on every animation update.
export function advanceSentry(f: Foe, p: SentryPath, hero: Vector3, t: number, dt: number) {
  f.a.root.visible = true;
  const ev = evalVaultStep(p.timing, p.from, p.wallBase, p.crest, p.land, hero, t);
  const run = t - p.timing.totalBeforeRun, left = p.runTime - run;
  const heading = Math.atan2(p.to.x - p.land.x, p.to.z - p.land.z);
  let speed = 0;
  if (ev.phase === 'climb') {
    ev.y += .10 * smooth((ev.phaseU - .77) / .23);
  } else if (ev.phase === 'perch') {
    ev.y += .10 * (1 - smooth(ev.phaseU));
  } else if (ev.phase === 'leap') {
    // Turn in flight. The feet must already face the run when the snow takes the impact.
    const facing = p.runTime ? heading : Math.atan2(hero.x - p.land.x, hero.z - p.land.z);
    ev.yaw += wrapAngle(facing - ev.yaw) * smooth((ev.phaseU - .18) / .76);
  } else if (ev.phase === 'land') {
    if (p.runTime) ev.yaw = heading;
  } else if (run >= 0) {
    const distance = p.land.distanceTo(p.to);
    const sprint = p.runTime > RUN_RAMP ? distance / (p.runTime - RUN_RAMP) : 0;
    const moved = left <= 0 ? distance
      : run < DRIVE ? sprint * run * run / (2 * DRIVE)
      : left < BRAKE ? distance - sprint * left * left / (2 * BRAKE)
      : sprint * (run - DRIVE / 2);
    speed = sprint * Math.max(0, Math.min(1, run / DRIVE, left / BRAKE));
    const u = distance ? moved / distance : 1;
    ev.x = p.land.x + u * (p.to.x - p.land.x);
    ev.z = p.land.z + u * (p.to.z - p.land.z);
    const target = Math.atan2(hero.x - p.to.x, hero.z - p.to.z);
    ev.yaw = heading + wrapAngle(target - heading) * smooth(1 - left / BRAKE);
  }
  f.pos.set(ev.x, ev.y, ev.z);
  f.a.yaw = f.yaw = ev.yaw;
  f.a.setRunning(speed > .05, speed, ev.yaw);
  f.a.update(dt);
  if (ev.phase) poseSentryVault(f.a, ev.phase, ev.phaseU);
  return ev;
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
