// Reusable Cinematic Acting Engine ("电影演出动作组件")
// Designed for close-up / medium-shot boss setpieces & story cutscenes across all arenas:
//   1. Keyframe Pose Tracks with per-bone-group time stagger (kinematic wave: hips -> torso -> arms -> wrists/blade)
//      and smooth C1 Catmull-Rom / Hermite spline interpolation (continuous even in 0.15x/0.25x slow-mo).
//   2. 2-Bone Foot IK grounding helper (works dynamically on any BActor leg lengths so soles stay planted).
//   3. Stateful Pose Cross-Fade Blender (captures live pose on entry, blends 0.06-0.10s between every state,
//      and blends smoothly back into gameplay idle on exit — zero bone-zeroing pops!).
//   4. World-Space Multi-Link Spring Chain Cloth/Hair/Cape/Tassel Driver fed by real actor velocity & acceleration
//      (replaces all fixed-frequency sine-wave flutter with true physical lag, apex float, fall lift & brake whip).
//   5. Organic Breathing & Post-Stop Micro-Overshoot/Tremor overlay (even freeze frames stay alive).
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';

export type Vec3Tuple = [number, number, number];

export type CineBoneName =
  | 'hips' | 'spine' | 'chest' | 'neck' | 'head' | 'jaw'
  | 'shL' | 'armL' | 'foreL' | 'handL' | 'offhand'
  | 'shR' | 'armR' | 'foreR' | 'handR' | 'weapon'
  | 'legL' | 'shinL' | 'footL'
  | 'legR' | 'shinR' | 'footR';

export const CINE_BONES: readonly CineBoneName[] = [
  'hips', 'spine', 'chest', 'neck', 'head', 'jaw',
  'shL', 'armL', 'foreL', 'handL', 'offhand',
  'shR', 'armR', 'foreR', 'handR', 'weapon',
  'legL', 'shinL', 'footL',
  'legR', 'shinR', 'footR',
];

export type CineBoneGroup =
  | 'root'
  | 'legs'
  | 'legL'
  | 'legR'
  | 'torso'
  | 'head'
  | 'armL'
  | 'armR'
  | 'foreL'
  | 'foreR';

const BONE_GROUP_MAP: Record<CineBoneName, CineBoneGroup> = {
  hips: 'root',
  spine: 'torso',
  chest: 'torso',
  neck: 'head',
  head: 'head',
  jaw: 'head',
  shL: 'armL',
  armL: 'armL',
  foreL: 'foreL',
  handL: 'foreL',
  offhand: 'foreL',
  shR: 'armR',
  armR: 'armR',
  foreR: 'foreR',
  handR: 'foreR',
  weapon: 'foreR',
  legL: 'legL',
  shinL: 'legL',
  footL: 'legL',
  legR: 'legR',
  shinR: 'legR',
  footR: 'legR',
};

/** Optional per-key grounded 2-bone foot IK spec (evaluated dynamically for any actor's leg proportions). */
export interface CineGroundSpec {
  /** Hip drop downward in metres (>= 0, e.g. 0.16 = athletic knee bend, 0.34 = deep squat). */
  hipDrop: number;
  /** Hip local Z shift (metres, +Z = forward). */
  hipZ?: number;
  /** Hip local X shift (metres, +X = actor left, -X = actor right). */
  hipX?: number;
  /** Left foot planted local Z offset relative to root (metres). */
  footLZ: number;
  /** Right foot planted local Z offset relative to root (metres). */
  footRZ: number;
  /** Optional left/right thigh outward roll (splay, rad; legL > 0, legR < 0). */
  splayL?: number;
  splayR?: number;
  /** Optional extra ankle pitch bias (rad; >0 heel lift / toe-down push-off). */
  toeL?: number;
  toeR?: number;
  /** Optional lift off ground for one foot while the other stays planted (metres, e.g. mid-step). */
  liftL?: number;
  liftR?: number;
}

/** Full articulated pose representation relative to actor rest pose. */
export interface CinePose {
  /** Offset applied to a.body.position (e.g. jump altitude, stagger translation). */
  bodyPos: Vec3Tuple;
  /** Euler applied to a.body.rotation (whole-body pitch/yaw/roll in air or stagger). */
  bodyRot: Vec3Tuple;
  /** Offset added to b.hips.rest.p (crouch drop, weight shift). */
  hipOff: Vec3Tuple;
  /** Target actor world yaw (optional; NaN means keep current yaw). */
  yaw: number;
  /** Optional actor-space right-hand blade aim [elevation, yaw, roll] (like heroPose.wrist); blended via bladeAimW (0..1). */
  bladeAim: Vec3Tuple;
  bladeAimW: number;
  /** Per-bone Euler rotations [rx, ry, rz] relative to bone rest rotation. */
  rot: Record<CineBoneName, Vec3Tuple>;
}

/** Partial pose input for authoring readable keyframes without listing untouched bones. */
export interface CinePoseInput {
  bodyPos?: PartialTuple3;
  bodyRot?: PartialTuple3;
  hipOff?: PartialTuple3;
  yaw?: number;
  /** Actor-space right-hand weapon orientation [elevation, yaw, roll] (same sign convention as heroPose.wrist). */
  bladeAim?: PartialTuple3;
  ground?: CineGroundSpec;
  rot?: Partial<Record<CineBoneName, PartialTuple3>>;
}

type PartialTuple3 = readonly [number] | readonly [number, number] | readonly [number, number, number];

export interface CineKey {
  /** Keyframe time in seconds (or normalized 0..1 if track uses normalized time). */
  t: number;
  pose: CinePoseInput;
  /** Spline tension at this key: 0 = crisp Catmull-Rom, 0.5 = smooth damped, 1 = linear corner (default 0.35). */
  tension?: number;
}

export interface CineTrack {
  /** Ordered keyframes (increasing t). */
  keys: readonly CineKey[];
  /**
   * Time lag in seconds per bone group (positive = lags behind root; negative = anticipates ahead of root, e.g. head turning toward sound).
   * Example: { root: 0, torso: 0.033, head: -0.02, armL: 0.055, armR: 0.055, foreL: 0.085, foreR: 0.09 }
   */
  stagger?: Partial<Record<CineBoneGroup, number>>;
}

export interface CineBreathOpts {
  /** Breathing cycle period in seconds (default 2.8; slower 3.8 during tense charge). */
  period?: number;
  /** Breath amplitude multiplier (default 1.0). */
  amp?: number;
  /** Optional slow weight-shift sway amplitude (0..1, default 0). */
  sway?: number;
  /** Subtle post-stop weapon/hand micro-tremor amplitude (rad, decays externally, default 0). */
  bladeTremor?: number;
  /** Platform vibration amplitude (vertical micro-absorption in knees/hips, metres, default 0). */
  deckShake?: number;
  /** Extra head turn toward a sound direction in actor-local yaw/pitch [pitch, yaw, roll]. */
  listenHead?: Vec3Tuple;
}

export interface CineClothEnv {
  /** World-space ambient wind vector (m/s equivalent force, e.g. [-1.8, 0, 0.6]). */
  wind?: THREE.Vector3;
  /** Updraft / rising-terrace airflow speed (m/s upward = positive pushes cloth DOWNWARD!). */
  updraft?: number;
  /** Low-frequency gust scale (0..1, default 0.35; strictly low-frequency 1.2-2.4 Hz, NEVER 38 Hz jitter!). */
  gustAmp?: number;
  /** Optional extra inertial impulse (world-space vector added to drag, e.g. shockwave or slash wind). */
  impulse?: THREE.Vector3;
  /** True when actor is airborne (relaxes the grounded downward ceiling so ribbons whip overhead on descent). */
  airborne?: boolean;
  /** Disable gravity ceiling completely (e.g. violent blast/freefall). */
  freeAir?: boolean;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function to3(v?: PartialTuple3): Vec3Tuple {
  if (!v) return [0, 0, 0];
  return [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0];
}

export function createZeroPose(): CinePose {
  const rot = {} as Record<CineBoneName, Vec3Tuple>;
  for (const name of CINE_BONES) rot[name] = [0, 0, 0];
  return {
    bodyPos: [0, 0, 0],
    bodyRot: [0, 0, 0],
    hipOff: [0, 0, 0],
    yaw: Number.NaN,
    bladeAim: [0, 0, 0],
    bladeAimW: 0,
    rot,
  };
}

export function clonePose(src: CinePose): CinePose {
  const out = createZeroPose();
  copyPose(out, src);
  return out;
}

export function copyPose(dst: CinePose, src: CinePose) {
  dst.bodyPos[0] = src.bodyPos[0]; dst.bodyPos[1] = src.bodyPos[1]; dst.bodyPos[2] = src.bodyPos[2];
  dst.bodyRot[0] = src.bodyRot[0]; dst.bodyRot[1] = src.bodyRot[1]; dst.bodyRot[2] = src.bodyRot[2];
  dst.hipOff[0] = src.hipOff[0]; dst.hipOff[1] = src.hipOff[1]; dst.hipOff[2] = src.hipOff[2];
  dst.yaw = src.yaw;
  dst.bladeAim[0] = src.bladeAim[0]; dst.bladeAim[1] = src.bladeAim[1]; dst.bladeAim[2] = src.bladeAim[2];
  dst.bladeAimW = src.bladeAimW;
  for (const name of CINE_BONES) {
    const d = dst.rot[name], s = src.rot[name];
    d[0] = s[0]; d[1] = s[1]; d[2] = s[2];
  }
}

/** Measure thigh (T), shin (S), hip height (H), and ankle height (ANK) directly from any actor's rest bones. */
export interface LegMetrics {
  H: number;
  T: number;
  S: number;
  ANK: number;
}

const LEG_METRICS_CACHE = new WeakMap<object, LegMetrics>();
export function measureLegMetrics(a: BattleActor): LegMetrics {
  const cached = LEG_METRICS_CACHE.get(a.bones);
  if (cached) return cached;
  const b = a.bones;
  const H = b.hips?.rest?.p.y ?? b.hips?.position.y ?? 0.77;
  const T = b.shinL?.rest ? b.shinL.rest.p.length() : (b.shinL ? b.shinL.position.length() : 0.35);
  const S = b.footL?.rest ? b.footL.rest.p.length() : (b.footL ? b.footL.position.length() : 0.28);
  const ANK = Math.max(0.04, H - T - S);
  const m = { H, T, S, ANK };
  LEG_METRICS_CACHE.set(a.bones, m);
  return m;
}

/**
 * Exact 2-bone analytical Foot IK in actor-local sagittal plane:
 * computes [thighRx, shinRx, footRx] so the sole sits flush at height `ankY + lift` and forward offset `footZ`.
 */
export function solveFootIK(
  T: number,
  S: number,
  hipY: number,
  hipZ: number,
  ankY: number,
  footZ: number,
  toeBias = 0,
): [number, number, number] {
  const dz = footZ - hipZ;
  const dy = ankY - hipY;
  const maxL = T + S - 1e-4;
  const minL = Math.abs(T - S) + 1e-3;
  const L = clamp(Math.hypot(dz, dy), minL, maxL);
  const cosAl = clamp((T * T + L * L - S * S) / (2 * T * L), -1, 1);
  const cosGm = clamp((T * T + S * S - L * L) / (2 * T * S), -1, 1);
  const al = Math.acos(cosAl);
  const be = Math.atan2(dz, -dy);
  const thigh = -(be + al);
  const shin = Math.PI - Math.acos(cosGm);
  const foot = -(thigh + shin) + toeBias;
  return [thigh, shin, foot];
}

/** Resolve a partial CinePoseInput into a complete CinePose for the given actor (evaluating 2-bone Foot IK if `ground` is set). */
export function resolvePoseInput(a: BattleActor, input: CinePoseInput, out: CinePose = createZeroPose()): CinePose {
  const bp = to3(input.bodyPos);
  const br = to3(input.bodyRot);
  const ho = to3(input.hipOff);
  out.bodyPos[0] = bp[0]; out.bodyPos[1] = bp[1]; out.bodyPos[2] = bp[2];
  out.bodyRot[0] = br[0]; out.bodyRot[1] = br[1]; out.bodyRot[2] = br[2];
  out.hipOff[0] = ho[0]; out.hipOff[1] = ho[1]; out.hipOff[2] = ho[2];
  out.yaw = input.yaw ?? Number.NaN;
  if (input.bladeAim) {
    const ba = to3(input.bladeAim);
    out.bladeAim[0] = ba[0]; out.bladeAim[1] = ba[1]; out.bladeAim[2] = ba[2];
    out.bladeAimW = 1;
  } else {
    out.bladeAim[0] = 0; out.bladeAim[1] = 0; out.bladeAim[2] = 0;
    out.bladeAimW = 0;
  }

  for (const name of CINE_BONES) {
    const r = input.rot?.[name];
    const d = out.rot[name];
    if (r) {
      d[0] = r[0] ?? 0; d[1] = r[1] ?? 0; d[2] = r[2] ?? 0;
    } else {
      d[0] = 0; d[1] = 0; d[2] = 0;
    }
  }

  if (input.ground) {
    const g = input.ground;
    const { H, T, S, ANK } = measureLegMetrics(a);
    const hipX = g.hipX ?? 0;
    const hipZ = g.hipZ ?? 0;
    const hipY = H - g.hipDrop;
    out.hipOff[0] += hipX;
    out.hipOff[1] -= g.hipDrop;
    out.hipOff[2] += hipZ;
    const [lLx, sLx, ftLx] = solveFootIK(T, S, hipY, hipZ, ANK + (g.liftL ?? 0), g.footLZ, g.toeL ?? 0);
    const [lRx, sRx, ftRx] = solveFootIK(T, S, hipY, hipZ, ANK + (g.liftR ?? 0), g.footRZ, g.toeR ?? 0);
    const spL = g.splayL ?? 0.12;
    const spR = g.splayR ?? -0.12;
    // Only fill leg bones not explicitly overridden in input.rot
    if (!input.rot?.legL) { out.rot.legL[0] = lLx; out.rot.legL[1] = 0; out.rot.legL[2] = spL; }
    if (!input.rot?.shinL) { out.rot.shinL[0] = sLx; out.rot.shinL[1] = 0; out.rot.shinL[2] = 0; }
    if (!input.rot?.footL) { out.rot.footL[0] = ftLx; out.rot.footL[1] = 0; out.rot.footL[2] = -spL * 0.5; }
    if (!input.rot?.legR) { out.rot.legR[0] = lRx; out.rot.legR[1] = 0; out.rot.legR[2] = spR; }
    if (!input.rot?.shinR) { out.rot.shinR[0] = sRx; out.rot.shinR[1] = 0; out.rot.shinR[2] = 0; }
    if (!input.rot?.footR) { out.rot.footR[0] = ftRx; out.rot.footR[1] = 0; out.rot.footR[2] = -spR * 0.5; }
  }

  return out;
}

/** Monotone-safe Catmull-Rom / Cardinal cubic Hermite interpolation on a scalar channel across irregular key times. */
function evalScalarSpline(
  times: readonly number[],
  vals: readonly number[],
  tensions: readonly number[],
  t: number,
  isAngle = false,
): number {
  const n = times.length;
  if (n === 0) return 0;
  if (n === 1 || t <= times[0]) return vals[0];
  if (t >= times[n - 1]) return vals[n - 1];

  let i = 0;
  while (i < n - 2 && t > times[i + 1]) i++;

  const t0 = times[i], t1 = times[i + 1];
  const dt = Math.max(1e-5, t1 - t0);
  const u = clamp01((t - t0) / dt);

  const p1 = vals[i];
  const p2 = isAngle ? p1 + wrapAngle(vals[i + 1] - p1) : vals[i + 1];
  const p0 = i > 0 ? (isAngle ? p1 + wrapAngle(vals[i - 1] - p1) : vals[i - 1]) : p1;
  const p3 = i + 2 < n ? (isAngle ? p2 + wrapAngle(vals[i + 2] - p2) : vals[i + 2]) : p2;

  const dtPrev = i > 0 ? Math.max(1e-5, t0 - times[i - 1]) : dt;
  const dtNext = i + 2 < n ? Math.max(1e-5, times[i + 2] - t1) : dt;

  const s0 = (1 - tensions[i]);
  const s1 = (1 - tensions[i + 1]);

  // Centripetal-style weighted finite-difference slopes (avoids overshoot spikes across uneven key spacing!)
  const dL = (p1 - p0) / dtPrev;
  const dC = (p2 - p1) / dt;
  const dR = (p3 - p2) / dtNext;

  let m0 = i > 0 ? s0 * 0.5 * (dL + dC) : s0 * dC;
  let m1 = i + 2 < n ? s1 * 0.5 * (dC + dR) : s1 * dC;

  // Damp wild slope reversals when two adjacent segments move in opposite directions
  if (i > 0 && dL * dC < 0) m0 *= 0.45;
  if (i + 2 < n && dC * dR < 0) m1 *= 0.45;

  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return h00 * p1 + h10 * (m0 * dt) + h01 * p2 + h11 * (m1 * dt);
}

/**
 * Sample a multi-keyframe `CineTrack` at time `t` with per-bone-group time stagger!
 * Automatically resolves Foot IK keys for the given actor and evaluates smooth C1 splines per channel.
 */
export function sampleCineTrack(
  a: BattleActor,
  track: CineTrack,
  t: number,
  out: CinePose = createZeroPose(),
): CinePose {
  const keys = track.keys;
  const n = keys.length;
  if (n === 0) return out;
  if (n === 1) return resolvePoseInput(a, keys[0].pose, out);

  const times: number[] = new Array(n);
  const tensions: number[] = new Array(n);
  const resolved: CinePose[] = new Array(n);
  for (let i = 0; i < n; i++) {
    times[i] = keys[i].t;
    tensions[i] = keys[i].tension ?? 0.35;
    resolved[i] = resolvePoseInput(a, keys[i].pose);
  }

  const stag = track.stagger;
  const groupTime = (g: CineBoneGroup) => {
    let off = stag?.[g];
    if (off === undefined && (g === 'legL' || g === 'legR')) off = stag?.legs;
    return t - (off ?? 0);
  };

  const tRoot = groupTime('root');
  const tmpVals: number[] = new Array(n);

  const sampleTriple = (getter: (p: CinePose) => Vec3Tuple, target: Vec3Tuple, sampleT: number) => {
    for (let ax = 0; ax < 3; ax++) {
      for (let i = 0; i < n; i++) tmpVals[i] = getter(resolved[i])[ax];
      target[ax] = evalScalarSpline(times, tmpVals, tensions, sampleT, false);
    }
  };

  sampleTriple(p => p.bodyPos, out.bodyPos, tRoot);
  sampleTriple(p => p.bodyRot, out.bodyRot, tRoot);
  sampleTriple(p => p.hipOff, out.hipOff, tRoot);

  // Yaw (only if keys define yaw)
  let hasYaw = false;
  for (let i = 0; i < n; i++) {
    if (!Number.isNaN(resolved[i].yaw)) { hasYaw = true; break; }
  }
  if (hasYaw) {
    let lastValid = a.yaw;
    for (let i = 0; i < n; i++) {
      if (!Number.isNaN(resolved[i].yaw)) lastValid = resolved[i].yaw;
      tmpVals[i] = lastValid;
    }
    out.yaw = evalScalarSpline(times, tmpVals, tensions, tRoot, true);
  } else {
    out.yaw = Number.NaN;
  }

  // Bones grouped with staggered time offsets (hips -> torso -> arms -> forearms/blade, head leading on sound!)
  for (const name of CINE_BONES) {
    const grp = BONE_GROUP_MAP[name];
    const bt = groupTime(grp);
    const dst = out.rot[name];
    for (let ax = 0; ax < 3; ax++) {
      for (let i = 0; i < n; i++) tmpVals[i] = resolved[i].rot[name][ax];
      dst[ax] = evalScalarSpline(times, tmpVals, tensions, bt, false);
    }
  }

  // Actor-space right-hand blade aim (lags with foreR group so sword tip whips last!)
  let hasBladeAim = false;
  for (let i = 0; i < n; i++) {
    if (resolved[i].bladeAimW > 0.5) { hasBladeAim = true; break; }
  }
  if (hasBladeAim) {
    const bt = groupTime('foreR');
    let lastBa: Vec3Tuple = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      if (resolved[i].bladeAimW > 0.5) lastBa = resolved[i].bladeAim;
    }
    for (let ax = 0; ax < 3; ax++) {
      let cur = lastBa[ax];
      for (let i = 0; i < n; i++) {
        if (resolved[i].bladeAimW > 0.5) cur = resolved[i].bladeAim[ax];
        tmpVals[i] = cur;
      }
      out.bladeAim[ax] = evalScalarSpline(times, tmpVals, tensions, bt, ax === 1);
    }
    for (let i = 0; i < n; i++) tmpVals[i] = resolved[i].bladeAimW;
    out.bladeAimW = clamp01(evalScalarSpline(times, tmpVals, tensions, bt, false));
  } else {
    out.bladeAimW = 0;
  }

  return out;
}

/** Blend two CinePoses smoothly (`w = 0 -> from`, `w = 1 -> to`). */
export function blendPoses(from: CinePose, to: CinePose, w: number, out: CinePose = createZeroPose()): CinePose {
  const k = clamp01(w);
  const inv = 1 - k;
  for (let ax = 0; ax < 3; ax++) {
    out.bodyPos[ax] = from.bodyPos[ax] * inv + to.bodyPos[ax] * k;
    out.bodyRot[ax] = from.bodyRot[ax] * inv + to.bodyRot[ax] * k;
    out.hipOff[ax] = from.hipOff[ax] * inv + to.hipOff[ax] * k;
  }
  if (!Number.isNaN(from.yaw) && !Number.isNaN(to.yaw)) {
    out.yaw = from.yaw + wrapAngle(to.yaw - from.yaw) * k;
  } else if (!Number.isNaN(to.yaw)) {
    out.yaw = to.yaw;
  } else {
    out.yaw = from.yaw;
  }
  out.bladeAimW = from.bladeAimW * inv + to.bladeAimW * k;
  if (from.bladeAimW > 0.01 && to.bladeAimW > 0.01) {
    out.bladeAim[0] = from.bladeAim[0] * inv + to.bladeAim[0] * k;
    out.bladeAim[1] = from.bladeAim[1] + wrapAngle(to.bladeAim[1] - from.bladeAim[1]) * k;
    out.bladeAim[2] = from.bladeAim[2] * inv + to.bladeAim[2] * k;
  } else if (to.bladeAimW > 0.01) {
    out.bladeAim[0] = to.bladeAim[0]; out.bladeAim[1] = to.bladeAim[1]; out.bladeAim[2] = to.bladeAim[2];
  } else {
    out.bladeAim[0] = from.bladeAim[0]; out.bladeAim[1] = from.bladeAim[1]; out.bladeAim[2] = from.bladeAim[2];
  }
  for (const name of CINE_BONES) {
    const f = from.rot[name], t = to.rot[name], d = out.rot[name];
    d[0] = f[0] * inv + t[0] * k;
    d[1] = f[1] * inv + t[1] * k;
    d[2] = f[2] * inv + t[2] * k;
  }
  return out;
}

/**
 * Layer organic asymmetric breathing, subtle weight-shift sway, deck-vibration knee absorption,
 * listening head turn, and fading post-stop blade micro-tremor onto any pose.
 */
export function applyBreathOverlay(pose: CinePose, t: number, opts: CineBreathOpts = {}) {
  const period = opts.period ?? 2.8;
  const amp = opts.amp ?? 1.0;
  // Asymmetric martial breath: crisp inhale (0..0.38), soft exhale (0.38..0.82), calm pause (0.82..1.0)
  const ph = ((t / period) % 1 + 1) % 1;
  let br: number;
  if (ph < 0.38) {
    const u = ph / 0.38;
    br = Math.sin(u * Math.PI * 0.5); // 0 -> 1 inhale
  } else if (ph < 0.84) {
    const u = (ph - 0.38) / 0.46;
    br = Math.cos(u * Math.PI * 0.5); // 1 -> 0 exhale
  } else {
    br = 0; // calm pause before next breath
  }
  const bCentered = (br - 0.35) * amp;

  // Spine expands slightly upright on inhale, settles on exhale; chest leads subtly
  pose.rot.spine[0] -= 0.022 * bCentered;
  pose.rot.chest[0] -= 0.032 * bCentered;
  // Shoulders relax downward on exhale (NEVER shrug up!)
  pose.rot.armL[2] += 0.018 * bCentered;
  pose.rot.armR[2] -= 0.018 * bCentered;
  pose.rot.armL[0] += 0.015 * bCentered;
  pose.rot.armR[0] -= 0.015 * bCentered;
  pose.rot.foreL[0] -= 0.020 * bCentered;
  pose.rot.foreR[0] -= 0.016 * bCentered;
  // Subtle head counter-compensation so hat brim stays poised and alive
  pose.rot.neck[0] += 0.018 * bCentered;
  pose.rot.head[0] += 0.012 * bCentered;
  pose.hipOff[1] += 0.006 * bCentered;

  // Gentle organic weight shift between feet (low frequency, never robotic pendulum)
  const swayAmp = opts.sway ?? 0;
  if (swayAmp > 0.001) {
    const sw = (Math.sin(t * 1.18) * 0.72 + Math.sin(t * 0.53 + 1.1) * 0.28) * swayAmp;
    pose.hipOff[0] += sw * 0.042;
    pose.rot.hips[1] += sw * 0.055;
    pose.rot.hips[2] -= sw * 0.032;
    pose.rot.spine[2] += sw * 0.040;
    pose.rot.spine[1] -= sw * 0.035;
    pose.rot.legL[0] += sw * 0.05;
    pose.rot.shinL[0] += Math.max(0, sw) * 0.08;
    pose.rot.footL[0] -= (sw * 0.05 + Math.max(0, sw) * 0.08);
    pose.rot.legR[0] -= sw * 0.05;
    pose.rot.shinR[0] += Math.max(0, -sw) * 0.08;
    pose.rot.footR[0] -= (-sw * 0.05 + Math.max(0, -sw) * 0.08);
  }

  // Rising-terrace uneven rumble absorbed in knees (not stiff vertical translation!)
  const shakeAmp = opts.deckShake ?? 0;
  if (shakeAmp > 0.001) {
    const rumble = (Math.sin(t * 7.8) * 0.55 + Math.sin(t * 13.4 + 0.7) * 0.30 + Math.cos(t * 4.3) * 0.15) * shakeAmp;
    const dip = Math.max(-0.04, Math.min(0.05, rumble));
    pose.hipOff[1] -= dip;
    pose.rot.legL[0] -= dip * 1.6;
    pose.rot.shinL[0] += dip * 3.2;
    pose.rot.footL[0] -= dip * 1.6;
    pose.rot.legR[0] -= dip * 1.4;
    pose.rot.shinR[0] += dip * 2.8;
    pose.rot.footR[0] -= dip * 1.4;
    pose.rot.spine[0] += dip * 0.8;
    pose.rot.head[0] -= dip * 0.6;
  }

  // Listening head offset
  if (opts.listenHead) {
    pose.rot.neck[0] += opts.listenHead[0] * 0.42;
    pose.rot.neck[1] += opts.listenHead[1] * 0.42;
    pose.rot.head[0] += opts.listenHead[0] * 0.58;
    pose.rot.head[1] += opts.listenHead[1] * 0.58;
    pose.rot.head[2] += opts.listenHead[2];
  }

  // Fading high-tension blade-tip micro-tremor right after a heavy stop (hand & weapon only!)
  const tr = opts.bladeTremor ?? 0;
  if (tr > 1e-4) {
    const w = Math.sin(t * 28.0) * 0.65 + Math.cos(t * 41.0) * 0.35;
    if (pose.bladeAimW > 0.5) {
      pose.bladeAim[0] += w * tr * 1.35;
      pose.bladeAim[2] += Math.cos(t * 33.0) * tr * 0.7;
    } else {
      pose.rot.handR[0] += w * tr;
      pose.rot.weapon[0] += w * tr * 1.35;
      pose.rot.weapon[2] += Math.cos(t * 33.0) * tr * 0.6;
    }
  }
}

/** Capture an actor's current live bone state into a CinePose (used on first frame so entry blends with zero pop!). */
export function captureActorPose(a: BattleActor, out: CinePose = createZeroPose()): CinePose {
  out.bodyPos[0] = a.body.position.x;
  out.bodyPos[1] = a.body.position.y;
  out.bodyPos[2] = a.body.position.z;
  out.bodyRot[0] = a.body.rotation.x;
  out.bodyRot[1] = a.body.rotation.y;
  out.bodyRot[2] = a.body.rotation.z;
  const hips = a.bones.hips;
  if (hips && hips.rest) {
    out.hipOff[0] = hips.position.x - hips.rest.p.x;
    out.hipOff[1] = hips.position.y - hips.rest.p.y;
    out.hipOff[2] = hips.position.z - hips.rest.p.z;
  } else {
    out.hipOff[0] = 0; out.hipOff[1] = 0; out.hipOff[2] = 0;
  }
  out.yaw = a.yaw;
  out.bladeAim[0] = 0; out.bladeAim[1] = 0; out.bladeAim[2] = 0;
  out.bladeAimW = 0;
  for (const name of CINE_BONES) {
    const bn = a.bones[name];
    const d = out.rot[name];
    if (bn) {
      const rr = bn.rest?.r;
      d[0] = bn.rotation.x - (rr ? rr.x : 0);
      d[1] = bn.rotation.y - (rr ? rr.y : 0);
      d[2] = bn.rotation.z - (rr ? rr.z : 0);
    } else {
      d[0] = 0; d[1] = 0; d[2] = 0;
    }
  }
  return out;
}

const _wrParQ = new THREE.Quaternion();
const _wrTgtQ = new THREE.Quaternion();
const _wrEul = new THREE.Euler();

/**
 * Write a CinePose onto a BattleActor.
 * When `weight < 1`, smoothly interpolates between the actor's CURRENT live pose (e.g. normal gameplay idle)
 * and `pose` — enabling zero-pop exit transitions when releasing scriptPose!
 */
export function applyCinePoseToActor(a: BattleActor, pose: CinePose, weight = 1) {
  const w = clamp01(weight);
  const b = a.bones;
  if (w >= 0.999) {
    // Only reset core articulated bones (NEVER zero cloth/hair chains — CineClothSim owns them continuously!)
    a.body.position.set(pose.bodyPos[0], pose.bodyPos[1], pose.bodyPos[2]);
    a.body.rotation.set(pose.bodyRot[0], pose.bodyRot[1], pose.bodyRot[2]);
    if (!Number.isNaN(pose.yaw)) {
      a.yaw = pose.yaw;
      a.root.rotation.y = pose.yaw;
    }
    if (b.hips && b.hips.rest) {
      b.hips.position.set(
        b.hips.rest.p.x + pose.hipOff[0],
        b.hips.rest.p.y + pose.hipOff[1],
        b.hips.rest.p.z + pose.hipOff[2],
      );
    }
    for (const name of CINE_BONES) {
      const bn = b[name];
      if (!bn) continue;
      const r = pose.rot[name];
      const rr = bn.rest?.r;
      bn.rotation.set(
        (rr ? rr.x : 0) + r[0],
        (rr ? rr.y : 0) + r[1],
        (rr ? rr.z : 0) + r[2],
      );
    }
  } else {
    const inv = 1 - w;
    a.body.position.set(
      a.body.position.x * inv + pose.bodyPos[0] * w,
      a.body.position.y * inv + pose.bodyPos[1] * w,
      a.body.position.z * inv + pose.bodyPos[2] * w,
    );
    a.body.rotation.set(
      a.body.rotation.x * inv + pose.bodyRot[0] * w,
      a.body.rotation.y * inv + pose.bodyRot[1] * w,
      a.body.rotation.z * inv + pose.bodyRot[2] * w,
    );
    if (!Number.isNaN(pose.yaw)) {
      a.yaw = a.yaw + wrapAngle(pose.yaw - a.yaw) * w;
      a.root.rotation.y = a.yaw;
    }
    if (b.hips && b.hips.rest) {
      const tx = b.hips.rest.p.x + pose.hipOff[0];
      const ty = b.hips.rest.p.y + pose.hipOff[1];
      const tz = b.hips.rest.p.z + pose.hipOff[2];
      b.hips.position.set(
        b.hips.position.x * inv + tx * w,
        b.hips.position.y * inv + ty * w,
        b.hips.position.z * inv + tz * w,
      );
    }
    for (const name of CINE_BONES) {
      const bn = b[name];
      if (!bn) continue;
      const r = pose.rot[name];
      const rr = bn.rest?.r;
      const tx = (rr ? rr.x : 0) + r[0];
      const ty = (rr ? rr.y : 0) + r[1];
      const tz = (rr ? rr.z : 0) + r[2];
      bn.rotation.set(
        bn.rotation.x * inv + tx * w,
        bn.rotation.y * inv + ty * w,
        bn.rotation.z * inv + tz * w,
      );
    }
  }

  // Optional actor-space right-hand blade orientation (identical convention to heroPose.wrist: slerps cleanly with zero pop!)
  const aimW = pose.bladeAimW * w;
  if (aimW > 0.002 && b.handR && b.handR.parent) {
    _wrParQ.identity();
    for (let p: THREE.Object3D | null = b.handR.parent; p && p !== b.root; p = p.parent) {
      _wrParQ.premultiply(p.quaternion);
    }
    _wrTgtQ.setFromEuler(_wrEul.set(-pose.bladeAim[0], pose.bladeAim[1], pose.bladeAim[2], 'YXZ'));
    _wrTgtQ.premultiply(_wrParQ.invert());
    if (aimW >= 0.998) b.handR.quaternion.copy(_wrTgtQ);
    else b.handR.quaternion.slerp(_wrTgtQ, aimW);
  }
}

// ------------------------------------------------------------------ World-Space Multi-Link Spring Chain Cloth/Hair/Cape/Tassel Driver
type ChainKind = 'ribbon' | 'hair' | 'sleeve' | 'cloak' | 'cape';

const ALL_CHAINS: ReadonlyArray<readonly [readonly string[], number, ChainKind]> = [
  [['bfA1', 'bfA2', 'bfA3'], 0.6, 'ribbon'],
  [['bfB1', 'bfB2', 'bfB3'], 2.1, 'ribbon'],
  [['hrA1', 'hrA2', 'hrA3'], 1.2, 'hair'],
  [['scA1', 'scA2', 'scA3'], 0.3, 'ribbon'],
  [['scB1', 'scB2', 'scB3'], 1.8, 'ribbon'],
  [['hipSlv1', 'hipSlv2', 'hipSlv3'], 0.9, 'sleeve'],
  [['clA1', 'clA2'], 0.4, 'cloak'],
  [['cape'], 1.1, 'cape'],
];

interface VecSpring {
  dir: THREE.Vector3;
  vel: THREE.Vector3;
}
interface Scalar2Spring {
  x: number; vx: number;
  z: number; vz: number;
}

const _down = new THREE.Vector3(0, -1, 0);
const _want = new THREE.Vector3();
const _loc = new THREE.Vector3();
const _qP = new THREE.Quaternion();
const _qPi = new THREE.Quaternion();
const _headPos = new THREE.Vector3();
const _chestPos = new THREE.Vector3();
const _tasselPos = new THREE.Vector3();
const _tasselVel = new THREE.Vector3();

function stepVecSpring(s: VecSpring, target: THREE.Vector3, dt: number, stiff: number, zeta: number) {
  if (dt <= 1e-6) return;
  const sub = Math.max(dt > 0.018 ? 2 : 1, Math.min(8, Math.ceil(dt * Math.sqrt(stiff) * 1.15)));
  const h = dt / sub;
  const damp = 2 * zeta * Math.sqrt(stiff);
  for (let i = 0; i < sub; i++) {
    s.vel.x += ((target.x - s.dir.x) * stiff - s.vel.x * damp) * h;
    s.vel.y += ((target.y - s.dir.y) * stiff - s.vel.y * damp) * h;
    s.vel.z += ((target.z - s.dir.z) * stiff - s.vel.z * damp) * h;
    s.dir.addScaledVector(s.vel, h);
    const l2 = s.dir.lengthSq();
    if (l2 > 1e-6) s.dir.multiplyScalar(1 / Math.sqrt(l2));
    else s.dir.copy(target);
  }
}

function stepScalar2Spring(s: Scalar2Spring, tx: number, tz: number, dt: number, stiff: number, zeta: number) {
  if (dt <= 1e-6) return;
  const sub = dt > 0.018 ? 2 : 1;
  const h = dt / sub;
  const damp = 2 * zeta * Math.sqrt(stiff);
  for (let i = 0; i < sub; i++) {
    s.vx += ((tx - s.x) * stiff - s.vx * damp) * h;
    s.x += s.vx * h;
    s.vz += ((tz - s.z) * stiff - s.vz * damp) * h;
    s.z += s.vz * h;
  }
}

export class CineClothSim {
  private init = false;
  private lastT = 0;
  private lastHeadPos = new THREE.Vector3();
  private lastChestPos = new THREE.Vector3();
  private lastTasselPos = new THREE.Vector3();
  private hasTasselPos = false;
  private headVel = new THREE.Vector3();
  private headAcc = new THREE.Vector3();
  private chestVel = new THREE.Vector3();
  private chestAcc = new THREE.Vector3();
  private vecSprings = new Map<string, VecSpring>();
  private sideSprings = new Map<string, Scalar2Spring>();
  private tasselSpring: VecSpring = { dir: new THREE.Vector3(0, -1, 0), vel: new THREE.Vector3() };

  reset() {
    this.init = false;
    this.hasTasselPos = false;
    this.headVel.set(0, 0, 0);
    this.headAcc.set(0, 0, 0);
    this.chestVel.set(0, 0, 0);
    this.chestAcc.set(0, 0, 0);
    this.vecSprings.clear();
    this.sideSprings.clear();
    this.tasselSpring.dir.set(0, -1, 0);
    this.tasselSpring.vel.set(0, 0, 0);
  }

  /** Kick all chains with an instantaneous world-space velocity impulse (e.g. hard landing, explosion, dash launch). */
  kick(vx: number, vy: number, vz: number) {
    for (const vs of this.vecSprings.values()) {
      vs.vel.x += vx;
      vs.vel.y += vy;
      vs.vel.z += vz;
    }
    this.tasselSpring.vel.x += vx * 0.8;
    this.tasselSpring.vel.y += vy * 0.8;
    this.tasselSpring.vel.z += vz * 0.8;
  }

  /**
   * Integrate physical secondary motion for all cloth, hair, ribbon, cape, sash & tassel bones.
   * Call AFTER applying the core articulated pose onto `a`!
   */
  update(a: BattleActor, simT: number, env: CineClothEnv = {}) {
    const b = a.bones;
    a.root.updateMatrixWorld(true);

    const headBone = b.head ?? b.chest ?? a.body;
    const chestBone = b.chest ?? b.spine ?? a.body;
    headBone.getWorldPosition(_headPos);
    chestBone.getWorldPosition(_chestPos);

    if (!this.init || simT < this.lastT - 1e-4 || simT - this.lastT > 0.6) {
      this.init = true;
      this.lastT = simT;
      this.lastHeadPos.copy(_headPos);
      this.lastChestPos.copy(_chestPos);
      this.headVel.set(0, 0, 0);
      this.headAcc.set(0, 0, 0);
      this.chestVel.set(0, 0, 0);
      this.chestAcc.set(0, 0, 0);
      this.hasTasselPos = false;
    }

    const dt = clamp(simT - this.lastT, 0, 0.05);
    this.lastT = simT;

    if (dt > 1e-5) {
      const jumpDist = _headPos.distanceTo(this.lastHeadPos);
      // Guard against hard teleports (> 2.2m in a single frame)
      if (jumpDist < 2.2) {
        const alphaV = 1 - Math.exp(-dt * 18);
        const alphaA = 1 - Math.exp(-dt * 14);

        const prevHx = this.headVel.x, prevHy = this.headVel.y, prevHz = this.headVel.z;
        const rawHx = clamp((_headPos.x - this.lastHeadPos.x) / dt, -18, 18);
        const rawHy = clamp((_headPos.y - this.lastHeadPos.y) / dt, -18, 18);
        const rawHz = clamp((_headPos.z - this.lastHeadPos.z) / dt, -18, 18);
        this.headVel.x += (rawHx - this.headVel.x) * alphaV;
        this.headVel.y += (rawHy - this.headVel.y) * alphaV;
        this.headVel.z += (rawHz - this.headVel.z) * alphaV;

        const rawHax = clamp((this.headVel.x - prevHx) / dt, -45, 45);
        const rawHay = clamp((this.headVel.y - prevHy) / dt, -45, 45);
        const rawHaz = clamp((this.headVel.z - prevHz) / dt, -45, 45);
        this.headAcc.x += (rawHax - this.headAcc.x) * alphaA;
        this.headAcc.y += (rawHay - this.headAcc.y) * alphaA;
        this.headAcc.z += (rawHaz - this.headAcc.z) * alphaA;

        const prevCx = this.chestVel.x, prevCy = this.chestVel.y, prevCz = this.chestVel.z;
        const rawCx = clamp((_chestPos.x - this.lastChestPos.x) / dt, -18, 18);
        const rawCy = clamp((_chestPos.y - this.lastChestPos.y) / dt, -18, 18);
        const rawCz = clamp((_chestPos.z - this.lastChestPos.z) / dt, -18, 18);
        this.chestVel.x += (rawCx - this.chestVel.x) * alphaV;
        this.chestVel.y += (rawCy - this.chestVel.y) * alphaV;
        this.chestVel.z += (rawCz - this.chestVel.z) * alphaV;

        const rawCax = clamp((this.chestVel.x - prevCx) / dt, -45, 45);
        const rawCay = clamp((this.chestVel.y - prevCy) / dt, -45, 45);
        const rawCaz = clamp((this.chestVel.z - prevCz) / dt, -45, 45);
        this.chestAcc.x += (rawCax - this.chestAcc.x) * alphaA;
        this.chestAcc.y += (rawCay - this.chestAcc.y) * alphaA;
        this.chestAcc.z += (rawCaz - this.chestAcc.z) * alphaA;
      } else {
        // Teleport: keep velocities smooth, don't spike
        this.headVel.multiplyScalar(0.5);
        this.chestVel.multiplyScalar(0.5);
        this.headAcc.set(0, 0, 0);
        this.chestAcc.set(0, 0, 0);
      }
      this.lastHeadPos.copy(_headPos);
      this.lastChestPos.copy(_chestPos);
    }

    const wind = env.wind;
    const updraft = env.updraft ?? 0;
    const gustAmp = env.gustAmp ?? 0.35;
    const impulse = env.impulse;
    const airborne = !!env.airborne;
    const freeAir = !!env.freeAir;

    // Actor backward world vector (gentle rest drape behind back so ribbons never clip face at zero speed)
    const backX = -Math.sin(a.yaw);
    const backZ = -Math.cos(a.yaw);
    const sideX = Math.cos(a.yaw);
    const sideZ = -Math.sin(a.yaw);

    for (const [names, ph, kind] of ALL_CHAINS) {
      if (!b[names[0]]) continue;
      const useHead = kind === 'ribbon' || kind === 'hair';
      const vel = useHead ? this.headVel : this.chestVel;
      const acc = useHead ? this.headAcc : this.chestAcc;

      // Physical weight & aerodynamic tuning per material
      const grav0 = kind === 'hair' ? 1.55 : kind === 'cape' ? 1.85 : kind === 'cloak' ? 1.65 : kind === 'sleeve' ? 1.50 : 1.18;
      const dragK = kind === 'ribbon' ? 0.44 : kind === 'hair' ? 0.34 : kind === 'cape' ? 0.30 : 0.36;
      const accK = kind === 'ribbon' ? 0.14 : kind === 'hair' ? 0.10 : kind === 'cape' ? 0.11 : 0.10;
      const zeta = kind === 'hair' ? 0.52 : kind === 'cape' ? 0.58 : kind === 'ribbon' ? 0.44 : 0.52;
      const baseStiff = kind === 'hair' ? 92 : kind === 'cape' ? 46 : kind === 'ribbon' ? 62 : 58;

      for (let i = 0; i < names.length; i++) {
        const n = names[i];
        const bone = b[n];
        if (!bone || !bone.parent) continue;

        // Low-frequency traveling ambient breeze ONLY (1.3-2.5 Hz — zero high-frequency fake jitter!)
        const lag = i * 0.65;
        const tipGain = 0.45 + 0.55 * i;
        const breezeA = (Math.sin(simT * 2.3 - lag + ph) * 0.68 + Math.sin(simT * 1.37 - lag * 0.8 + ph * 1.7) * 0.32) * gustAmp * tipGain;
        const breezeB = (Math.cos(simT * 1.9 - lag * 0.9 + ph * 1.3) * 0.70 + Math.sin(simT * 0.95 + ph) * 0.30) * gustAmp * tipGain;

        const grav = grav0 * (1 + 0.14 * i);
        // Velocity drag opposes motion (-vel), inertial acceleration opposes acceleration (-acc):
        //   Rising (vel.y > 0) -> pulls DOWNWARD (-vel.y < 0)
        //   Apex (vel.y ~ 0, acc.y < 0 gravity!) -> -acc.y > 0 lifts/floats ribbons up!
        //   Falling (vel.y < 0) -> -vel.y > 0 whips ribbons ABOVE the head!
        //   Landing (acc.y >> 0 sharp upward decel) -> -acc.y << 0 whips ribbons sharply DOWN then spring rebounds!
        //   Dash forward (velFwd >> 0) -> trails straight behind; Brake (accFwd << 0) -> whips forward past shoulders!
        const wX = (wind?.x ?? 0) * (0.45 + 0.18 * i) + (impulse?.x ?? 0);
        const wY = (wind?.y ?? 0) * (0.35 + 0.12 * i) - updraft * (0.28 + 0.08 * i) + (impulse?.y ?? 0);
        const wZ = (wind?.z ?? 0) * (0.45 + 0.18 * i) + (impulse?.z ?? 0);

        const linkDrag = dragK * (1 + 0.18 * i);
        const linkAcc = accK * (1 + 0.24 * i);

        _want.set(
          -vel.x * linkDrag - acc.x * linkAcc + wX + backX * (0.22 + 0.05 * i) + sideX * breezeA * 0.55 + backX * breezeB * 0.35,
          -grav - vel.y * linkDrag * 1.25 - acc.y * linkAcc * 1.15 + wY + breezeB * 0.18,
          -vel.z * linkDrag - acc.z * linkAcc + wZ + backZ * (0.22 + 0.05 * i) + sideZ * breezeA * 0.55 + backZ * breezeB * 0.35,
        );
        if (_want.lengthSq() < 1e-6) _want.set(0, -1, 0);
        _want.normalize();

        // Grounded ceiling: only allow streaming above horizontal when truly airborne/falling or strong brake/gust
        if (!airborne && !freeAir) {
          const maxUp = kind === 'ribbon' ? 0.15 : kind === 'hair' ? -0.10 : -0.22;
          if (_want.y > maxUp) {
            const xy = Math.hypot(_want.x, _want.z);
            const keep = Math.sqrt(Math.max(0, 1 - maxUp * maxUp));
            _want.y = maxUp;
            if (xy > 1e-5) { _want.x *= keep / xy; _want.z *= keep / xy; }
          }
        }

        let vs = this.vecSprings.get(n);
        if (!vs) {
          vs = { dir: _want.clone(), vel: new THREE.Vector3() };
          this.vecSprings.set(n, vs);
        }
        const stiff = Math.max(18, baseStiff * (1 - 0.24 * i));
        stepVecSpring(vs, _want, dt, stiff, zeta);

        // Convert world spring direction into parent bone's local frame
        bone.parent.getWorldQuaternion(_qP);
        _loc.copy(vs.dir).applyQuaternion(_qPi.copy(_qP).invert()).normalize();

        // Root collision guard: prevent ribbons/hair/cape from slicing straight forward through head/torso
        if (i === 0) {
          if (kind === 'cape') {
            if (_loc.z > -0.16) {
              _loc.z = -0.16;
              _loc.normalize();
            }
          } else {
            const minBack = kind === 'hair' ? 0.16 : kind === 'sleeve' ? 0.14 : 0.10;
            if (_loc.z > -minBack && _loc.y < 0.35) {
              _loc.z = -minBack;
              _loc.normalize();
            }
          }
        }

        bone.quaternion.setFromUnitVectors(_down, _loc);
        bone.updateMatrixWorld(true);
      }
    }

    // Face-framing side hair locks (hairL / hairR) driven by real head velocity & low-freq breeze
    const speedHoriz = Math.hypot(this.headVel.x, this.headVel.z);
    const velFwd = this.headVel.x * (-backX) + this.headVel.z * (-backZ);
    const velLat = this.headVel.x * sideX + this.headVel.z * sideZ;
    const fallLift = airborne ? clamp(-this.headVel.y * 0.10, -0.22, 0.38) : 0;
    for (const [bn, sideSign] of [['hairL', 1], ['hairR', -1]] as const) {
      const hb = b[bn];
      if (!hb) continue;
      const breeze = Math.sin(simT * 2.1 + sideSign * 1.2) * 0.045 * gustAmp;
      const tx = clamp(0.08 + clamp(velFwd * 0.06, -0.14, 0.38) + fallLift + breeze, -0.22, 0.56);
      const rawZ = clamp(-velLat * 0.05 + sideSign * (0.05 + speedHoriz * 0.025) + breeze * 0.6, -0.44, 0.44);
      const tz = sideSign > 0 ? Math.max(0.02, rawZ) : Math.min(-0.02, rawZ);
      let sp = this.sideSprings.get(bn);
      if (!sp) { sp = { x: tx, vx: 0, z: tz, vz: 0 }; this.sideSprings.set(bn, sp); }
      stepScalar2Spring(sp, tx, tz, dt, 58, 0.58);
      hb.rotation.set(clamp(sp.x, -0.22, 0.56), 0, sideSign > 0 ? Math.max(0.01, sp.z) : Math.min(-0.01, sp.z));
    }

    // Front waist sash knot (sashT)
    if (b.sashT) {
      const breeze = Math.sin(simT * 2.4 + 0.8) * 0.05 * gustAmp;
      const tx = clamp(-0.06 - clamp(velFwd * 0.05, 0, 0.34) - Math.max(0, fallLift * 0.6) - Math.abs(breeze), -0.55, 0.02);
      const tz = clamp(-velLat * 0.06 + breeze * 0.8, -0.36, 0.36);
      let sp = this.sideSprings.get('sashT');
      if (!sp) { sp = { x: tx, vx: 0, z: tz, vz: 0 }; this.sideSprings.set('sashT', sp); }
      stepScalar2Spring(sp, tx, tz, dt, 52, 0.54);
      b.sashT.rotation.set(Math.min(0.02, sp.x), 0, sp.z);
    }

    // Sword hilt crimson tassel (swTassel): true world-space pendulum driven by blade-hilt velocity!
    if (b.swTassel && b.swTassel.parent) {
      b.swTassel.getWorldPosition(_tasselPos);
      _tasselVel.set(0, 0, 0);
      if (this.hasTasselPos && dt > 1e-5) {
        _tasselVel.subVectors(_tasselPos, this.lastTasselPos).divideScalar(dt);
        const vl = _tasselVel.length();
        if (vl > 16) _tasselVel.multiplyScalar(16 / vl);
      }
      this.lastTasselPos.copy(_tasselPos);
      this.hasTasselPos = true;

      const wX = (wind?.x ?? 0) * 0.25 + Math.sin(simT * 2.6) * 0.14 * gustAmp;
      const wZ = (wind?.z ?? 0) * 0.25 + Math.cos(simT * 2.1) * 0.14 * gustAmp;
      _want.set(
        -_tasselVel.x * 0.26 + wX,
        -1.35 - _tasselVel.y * 0.22 - updraft * 0.15,
        -_tasselVel.z * 0.26 + wZ,
      );
      if (_want.lengthSq() < 1e-6) _want.set(0, -1, 0);
      _want.normalize();
      stepVecSpring(this.tasselSpring, _want, dt, 78, 0.46);
      b.swTassel.parent.getWorldQuaternion(_qP);
      _loc.copy(this.tasselSpring.dir).applyQuaternion(_qPi.copy(_qP).invert()).normalize();
      b.swTassel.quaternion.setFromUnitVectors(_down, _loc);
      b.swTassel.updateMatrixWorld(true);
    }
  }
}

// ------------------------------------------------------------------ Stateful Acting Controller (Zero-Pop Clip Transitions + Cloth)
export class CineActorController {
  private initialized = false;
  private activeClip = '';
  private lastPose: CinePose = createZeroPose();
  private blendFrom: CinePose | null = null;
  private blendElapsed = 0;
  private blendDur = 0;
  private lastSimT = 0;
  private workPose: CinePose = createZeroPose();
  readonly cloth = new CineClothSim();

  reset() {
    this.initialized = false;
    this.activeClip = '';
    this.blendFrom = null;
    this.blendElapsed = 0;
    this.blendDur = 0;
    this.lastSimT = 0;
    this.cloth.reset();
  }

  /**
   * Commit a target pose for the named logical clip/state.
   * - First frame ever: captures the actor's live gameplay pose so entering the setpiece blends over `entryBlendDur`.
   * - Clip change (`clipId !== activeClip`): snapshots `lastPose` and cross-fades smoothly over `blendDur` (0.06–0.10 s).
   * - `exitWeight < 1`: blends smoothly back into whatever gameplay idle `a.update(dt)` just wrote onto `a.bones`.
   */
  apply(
    a: BattleActor,
    clipId: string,
    targetPose: CinePose,
    simT: number,
    opts: {
      blendDur?: number;
      clothEnv?: CineClothEnv;
      exitWeight?: number;
    } = {},
  ) {
    const blendDur = opts.blendDur ?? 0.08;
    const exitWeight = opts.exitWeight ?? 1;

    if (!this.initialized) {
      this.initialized = true;
      this.lastSimT = simT;
      this.activeClip = clipId;
      captureActorPose(a, this.lastPose);
      this.blendFrom = clonePose(this.lastPose);
      this.blendElapsed = 0;
      this.blendDur = Math.max(0.06, blendDur);
    }

    const dt = clamp(simT - this.lastSimT, 0, 0.05);
    this.lastSimT = simT;

    if (clipId !== this.activeClip) {
      this.activeClip = clipId;
      if (blendDur > 0.002) {
        this.blendFrom = clonePose(this.lastPose);
        this.blendElapsed = 0;
        this.blendDur = blendDur;
      } else {
        this.blendFrom = null;
        this.blendDur = 0;
      }
    }

    let finalPose = targetPose;
    if (this.blendFrom && this.blendDur > 0.002) {
      this.blendElapsed += dt;
      const u = clamp01(this.blendElapsed / this.blendDur);
      if (u >= 1) {
        this.blendFrom = null;
      } else {
        blendPoses(this.blendFrom, targetPose, smoothstep(u), this.workPose);
        finalPose = this.workPose;
      }
    }

    copyPose(this.lastPose, finalPose);
    applyCinePoseToActor(a, finalPose, exitWeight);
    if (exitWeight > 0.15) {
      this.cloth.update(a, simT, opts.clothEnv);
    }
  }
}
