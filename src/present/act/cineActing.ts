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
  /** Sustain the silhouette through fast rear-tracking shots during a landing. */
  trailUnderBrim?: boolean;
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

// ------------------------------------------------------------------ World-Space Multi-Link Coupled Particle Chain Cloth/Hair/Cape/Tassel Driver
type ChainKind = 'ribbon' | 'hair' | 'sleeve' | 'cloak' | 'cape';

interface ChainProfile {
  /** Preferred side sign in actor-local X (+1 = actor left, -1 = actor right, 0 = center) for shoulder wrap & rest splay. */
  sideSign: number;
  /** Base gravity acceleration (m/s^2) on root node; downstream nodes scale heavier toward stitched tip hem. */
  grav: number;
  /** Progressive tip weight multiplier per link index (ensures smooth natural downward C-curve instead of straight rod!). */
  tipWeightStep: number;
  /** Normal (broadside) aerodynamic drag coefficient (1/s): creates authentic billowing lag & S-waves. */
  dragNorm: number;
  /** Tangential (along-ribbon) aerodynamic drag coefficient (1/s): low so silk slices cleanly through air. */
  dragTan: number;
  /** Fraction of ambient wind felt by this material. */
  windScale: number;
  /** Outward back-of-knot support (m/s^2) on link 0 (and half on link 1), fading to 0 when whipping forward past shoulders! */
  rootBack: number;
  /** Lateral knot splay (m/s^2) separating twin tails (bfA vs bfB, scA vs scB) so they NEVER move parallel! */
  rootSide: number;
  /** Velocity retention per substep (gentle internal cloth damping). */
  velDamp: number;
  /** Scale applied to external kick impulses (staggers twin tails' whip speed & excursion). */
  kickScale: number;
  /** Phase offset for slow large-scale wind swell (0.45-0.75 Hz, NEVER high-freq jitter). */
  phase: number;
  /** True when the chain sits under the hero's wide bamboo hat brim. */
  hatGuard: boolean;
}

const ALL_CHAINS: ReadonlyArray<readonly [string, readonly string[], ChainKind, ChainProfile]> = [
  ['bfA', ['bfA1', 'bfA2', 'bfA3'], 'ribbon', {
    sideSign: 1, grav: 11.2, tipWeightStep: 0.42, dragNorm: 3.2, dragTan: 0.55,
    windScale: 0.62, rootBack: 13.5, rootSide: 4.4, velDamp: 0.992, kickScale: 1.10, phase: 0.4, hatGuard: true,
  }],
  ['bfB', ['bfB1', 'bfB2', 'bfB3'], 'ribbon', {
    sideSign: -1, grav: 14.2, tipWeightStep: 0.48, dragNorm: 4.2, dragTan: 0.72,
    windScale: 0.46, rootBack: 10.5, rootSide: -5.4, velDamp: 0.986, kickScale: 0.86, phase: 2.3, hatGuard: true,
  }],
  ['hrA', ['hrA1', 'hrA2', 'hrA3'], 'hair', {
    sideSign: 0, grav: 16.8, tipWeightStep: 0.30, dragNorm: 4.6, dragTan: 0.88,
    windScale: 0.38, rootBack: 11.5, rootSide: 0.0, velDamp: 0.985, kickScale: 0.76, phase: 1.3, hatGuard: true,
  }],
  ['scA', ['scA1', 'scA2', 'scA3'], 'ribbon', {
    sideSign: -1, grav: 11.8, tipWeightStep: 0.42, dragNorm: 3.4, dragTan: 0.60,
    windScale: 0.60, rootBack: 13.0, rootSide: -4.6, velDamp: 0.990, kickScale: 1.06, phase: 0.2, hatGuard: false,
  }],
  ['scB', ['scB1', 'scB2', 'scB3'], 'ribbon', {
    sideSign: 1, grav: 14.8, tipWeightStep: 0.48, dragNorm: 4.4, dragTan: 0.76,
    windScale: 0.44, rootBack: 10.0, rootSide: 5.4, velDamp: 0.985, kickScale: 0.84, phase: 2.1, hatGuard: false,
  }],
  ['hipSlv', ['hipSlv1', 'hipSlv2', 'hipSlv3'], 'sleeve', {
    sideSign: -1, grav: 15.8, tipWeightStep: 0.26, dragNorm: 5.0, dragTan: 0.95,
    windScale: 0.36, rootBack: 9.5, rootSide: -2.8, velDamp: 0.984, kickScale: 0.72, phase: 0.9, hatGuard: false,
  }],
  ['clA', ['clA1', 'clA2'], 'cloak', {
    sideSign: 0, grav: 17.5, tipWeightStep: 0.24, dragNorm: 5.2, dragTan: 1.0,
    windScale: 0.35, rootBack: 10.5, rootSide: 0.0, velDamp: 0.984, kickScale: 0.68, phase: 0.5, hatGuard: false,
  }],
  ['cape', ['cape'], 'cape', {
    sideSign: 0, grav: 18.5, tipWeightStep: 0.20, dragNorm: 5.5, dragTan: 1.0,
    windScale: 0.32, rootBack: 10.5, rootSide: 0.0, velDamp: 0.984, kickScale: 0.62, phase: 1.1, hatGuard: false,
  }],
];

interface VecSpring {
  dir: THREE.Vector3;
  vel: THREE.Vector3;
}
interface Scalar2Spring {
  x: number; vx: number;
  z: number; vz: number;
}
interface ParticleChain {
  id: string;
  kind: ChainKind;
  profile: ChainProfile;
  boneNames: string[];
  segLen: number[];
  pos: THREE.Vector3[];
  prevPos: THREE.Vector3[];
  vel: THREE.Vector3[];
  prevAnchor: THREE.Vector3;
  initialized: boolean;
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
const _anchorNow = new THREE.Vector3();
const _anchorSub = new THREE.Vector3();
const _segDir = new THREE.Vector3();
const _prevSegDir = new THREE.Vector3();
const _vRel = new THREE.Vector3();
const _vAir = new THREE.Vector3();
const _vTan = new THREE.Vector3();
const _vNorm = new THREE.Vector3();
const _acc = new THREE.Vector3();
const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _headMatInv = new THREE.Matrix4();
const _chestMatInv = new THREE.Matrix4();
const _headLocal = new THREE.Vector3();
const _chestLocal = new THREE.Vector3();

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
  private chestVel = new THREE.Vector3();
  private chains = new Map<string, ParticleChain>();
  private sideSprings = new Map<string, Scalar2Spring>();
  private tasselSpring: VecSpring = { dir: new THREE.Vector3(0, -1, 0), vel: new THREE.Vector3() };

  reset() {
    this.init = false;
    this.hasTasselPos = false;
    this.headVel.set(0, 0, 0);
    this.chestVel.set(0, 0, 0);
    this.chains.clear();
    this.sideSprings.clear();
    this.tasselSpring.dir.set(0, -1, 0);
    this.tasselSpring.vel.set(0, 0, 0);
  }

  /**
   * Kick all chains with an instantaneous world-space velocity impulse (e.g. hard landing, brake whip, slash launch).
   * Scaled progressively from root -> mid -> tip and slightly splayed laterally per tail so twin ribbons curve
   * organically around the shoulders instead of snapping together as a flat board!
   */
  kick(vx: number, vy: number, vz: number) {
    const hSpd = Math.hypot(vx, vz);
    // Left-hand normal of horizontal impulse (vx, vz) in Three.js Y-up coords: (+vz, -vx) points to actor's LEFT!
    const latX = hSpd > 1e-4 ? vz / hSpd : 0;
    const latZ = hSpd > 1e-4 ? -vx / hSpd : 0;
    for (const ch of this.chains.values()) {
      const kCount = ch.pos.length - 1;
      const ks = ch.profile.kickScale;
      for (let i = 1; i <= kCount; i++) {
        // Progressive whip wave: root moves moderately, mid & tip carry stronger inertial whip!
        const g = (0.48 + 0.36 * (i - 1)) * ks;
        const sidePush = ch.profile.sideSign * hSpd * 0.28 * (0.70 + 0.22 * (i - 1));
        ch.vel[i].x += vx * g + latX * sidePush;
        ch.vel[i].y += vy * g;
        ch.vel[i].z += vz * g + latZ * sidePush;
      }
    }
    this.tasselSpring.vel.x += vx * 0.65;
    this.tasselSpring.vel.y += vy * 0.65;
    this.tasselSpring.vel.z += vz * 0.65;
  }

  private getOrCreateChain(
    a: BattleActor,
    id: string,
    names: readonly string[],
    kind: ChainKind,
    profile: ChainProfile,
  ): ParticleChain | null {
    const existing = this.chains.get(id);
    if (existing) return existing;
    const b = a.bones;
    const present: string[] = [];
    for (const n of names) {
      if (b[n]) present.push(n);
    }
    if (present.length === 0) return null;

    const K = present.length;
    const segLen: number[] = new Array(K);
    for (let i = 0; i < K; i++) {
      if (i + 1 < K) {
        b[present[i]].getWorldPosition(_pA);
        b[present[i + 1]].getWorldPosition(_pB);
        segLen[i] = clamp(_pA.distanceTo(_pB), 0.12, 0.65);
      } else if (i > 0) {
        segLen[i] = segLen[i - 1] * 0.90;
      } else {
        segLen[i] = kind === 'cape' ? 0.55 : 0.28;
      }
    }
    const pos: THREE.Vector3[] = [];
    const prevPos: THREE.Vector3[] = [];
    const vel: THREE.Vector3[] = [];
    for (let i = 0; i <= K; i++) {
      pos.push(new THREE.Vector3());
      prevPos.push(new THREE.Vector3());
      vel.push(new THREE.Vector3());
    }
    const ch: ParticleChain = {
      id,
      kind,
      profile,
      boneNames: present,
      segLen,
      pos,
      prevPos,
      vel,
      prevAnchor: new THREE.Vector3(),
      initialized: false,
    };
    this.chains.set(id, ch);
    return ch;
  }

  /** Place chain particles in a natural curved rest drape (root angled out from knot, mid curving down, tip drooping). */
  private seedCurvedDrape(ch: ParticleChain, anchor: THREE.Vector3, backX: number, backZ: number, sideX: number, sideZ: number) {
    ch.pos[0].copy(anchor);
    ch.prevPos[0].copy(anchor);
    ch.prevAnchor.copy(anchor);
    ch.vel[0].set(0, 0, 0);
    const s = ch.profile.sideSign;
    const K = ch.boneNames.length;
    for (let i = 0; i < K; i++) {
      // Progressive C-curve: root emerges ~42 deg back/side, mid ~22 deg, tip ~6 deg!
      const backK = i === 0 ? 0.64 : i === 1 ? 0.34 : 0.08;
      const sideK = (i === 0 ? 0.24 : i === 1 ? 0.16 : 0.06) * s;
      const downK = i === 0 ? -0.74 : i === 1 ? -0.92 : -0.99;
      _segDir.set(
        backX * backK + sideX * sideK,
        downK,
        backZ * backK + sideZ * sideK,
      ).normalize();
      ch.pos[i + 1].copy(ch.pos[i]).addScaledVector(_segDir, ch.segLen[i]);
      ch.prevPos[i + 1].copy(ch.pos[i + 1]);
      ch.vel[i + 1].set(0, 0, 0);
    }
    ch.initialized = true;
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
      this.chestVel.set(0, 0, 0);
      this.hasTasselPos = false;
      for (const ch of this.chains.values()) ch.initialized = false;
    }

    const dt = clamp(simT - this.lastT, 0, 0.05);
    this.lastT = simT;

    if (dt > 1e-5) {
      const jumpDist = _headPos.distanceTo(this.lastHeadPos);
      if (jumpDist < 2.2) {
        const alphaV = 1 - Math.exp(-dt * 18);
        const rawHx = clamp((_headPos.x - this.lastHeadPos.x) / dt, -22, 22);
        const rawHy = clamp((_headPos.y - this.lastHeadPos.y) / dt, -22, 22);
        const rawHz = clamp((_headPos.z - this.lastHeadPos.z) / dt, -22, 22);
        this.headVel.x += (rawHx - this.headVel.x) * alphaV;
        this.headVel.y += (rawHy - this.headVel.y) * alphaV;
        this.headVel.z += (rawHz - this.headVel.z) * alphaV;

        const rawCx = clamp((_chestPos.x - this.lastChestPos.x) / dt, -22, 22);
        const rawCy = clamp((_chestPos.y - this.lastChestPos.y) / dt, -22, 22);
        const rawCz = clamp((_chestPos.z - this.lastChestPos.z) / dt, -22, 22);
        this.chestVel.x += (rawCx - this.chestVel.x) * alphaV;
        this.chestVel.y += (rawCy - this.chestVel.y) * alphaV;
        this.chestVel.z += (rawCz - this.chestVel.z) * alphaV;
      } else {
        this.headVel.set(0, 0, 0);
        this.chestVel.set(0, 0, 0);
        for (const ch of this.chains.values()) ch.initialized = false;
      }
      this.lastHeadPos.copy(_headPos);
      this.lastChestPos.copy(_chestPos);
    }

    const wind = env.wind;
    const updraft = env.updraft ?? 0;
    const gustAmp = env.gustAmp ?? 0.30;
    const impulse = env.impulse;
    const airborne = !!env.airborne;
    const freeAir = !!env.freeAir;

    const backX = -Math.sin(a.yaw);
    const backZ = -Math.cos(a.yaw);
    const sideX = Math.cos(a.yaw);
    const sideZ = -Math.sin(a.yaw);

    // Precompute actor-scale body colliders in head & chest local spaces (so forward shoulder whip NEVER clips face, hat, or torso!)
    const actorScale = clamp(measureLegMetrics(a).H / 0.77, 0.75, 1.8);
    _headMatInv.copy(headBone.matrixWorld).invert();
    _chestMatInv.copy(chestBone.matrixWorld).invert();
    const hasHeroHat = !!b.hat && !!b.bfA1;
    const headColR = 0.24 * actorScale;
    const chestColRx = 0.23 * actorScale;
    const chestColRz = 0.18 * actorScale;
    const hatCeilingY = 0.24 * actorScale;

    for (const [id, names, kind, prof] of ALL_CHAINS) {
      const ch = this.getOrCreateChain(a, id, names, kind, prof);
      if (!ch) continue;
      const rootBone = b[ch.boneNames[0]];
      if (!rootBone || !rootBone.parent) continue;

      rootBone.getWorldPosition(_anchorNow);
      if (!ch.initialized || _anchorNow.distanceTo(ch.prevAnchor) > 2.2) {
        this.seedCurvedDrape(ch, _anchorNow, backX, backZ, sideX, sideZ);
      }

      const K = ch.boneNames.length;
      if (dt > 1e-6) {
        const sub = dt > 0.022 ? 5 : 4;
        const h = dt / sub;
        const invH = 1 / h;

        // Slow large-scale ambient air swell (0.52-0.88 Hz — zero high-frequency fake sine flutter!)
        const swellA = Math.sin(simT * 3.1 + prof.phase) * 0.55 + Math.sin(simT * 1.85 + prof.phase * 1.7) * 0.45;
        const swellB = Math.cos(simT * 2.4 + prof.phase * 1.3) * 0.60 + Math.sin(simT * 1.35 + prof.phase) * 0.40;

        for (let s = 0; s < sub; s++) {
          const frac = (s + 1) / sub;
          _anchorSub.lerpVectors(ch.prevAnchor, _anchorNow, frac);
          ch.pos[0].copy(_anchorSub);
          ch.prevPos[0].copy(_anchorSub);

          // 1. Force integration (real gravity + anisotropic aerodynamic drag + knot emergence support)
          for (let i = 1; i <= K; i++) {
            ch.prevPos[i].copy(ch.pos[i]);
            _segDir.subVectors(ch.pos[i], ch.pos[i - 1]);
            const sl = _segDir.length();
            if (sl > 1e-5) _segDir.multiplyScalar(1 / sl);
            else _segDir.set(0, -1, 0);

            // Progressive weight: stitched tip hem pulls down more firmly than root -> natural C-curve droop!
            const gravI = prof.grav * (1 + prof.tipWeightStep * (i - 1));

            // Ambient air velocity at this link (tapers slightly toward tip so wind never pins all links into a straight stick!)
            const windLinkScale = prof.windScale * (1.0 - 0.16 * (i - 1));
            const gustLink = gustAmp * (0.45 + 0.25 * (i - 1));
            _vAir.set(
              (wind?.x ?? 0) * windLinkScale + sideX * swellA * gustLink * 1.15 + backX * swellB * gustLink * 0.55 + (impulse?.x ?? 0),
              (wind?.y ?? 0) * windLinkScale * 0.6 - updraft * (0.42 - 0.08 * (i - 1)) + swellB * gustLink * 0.22 + (impulse?.y ?? 0),
              (wind?.z ?? 0) * windLinkScale + sideZ * swellA * gustLink * 1.15 + backZ * swellB * gustLink * 0.55 + (impulse?.z ?? 0),
            );

            // Anisotropic aerodynamic drag: broadside normal air catches silk strongly; tangential drag is low
            _vRel.subVectors(_vAir, ch.vel[i]);
            const vDotT = _vRel.dot(_segDir);
            _vTan.copy(_segDir).multiplyScalar(vDotT);
            _vNorm.subVectors(_vRel, _vTan);

            _acc.set(
              _vNorm.x * prof.dragNorm + _vTan.x * prof.dragTan,
              -gravI + _vNorm.y * prof.dragNorm + _vTan.y * prof.dragTan,
              _vNorm.z * prof.dragNorm + _vTan.z * prof.dragTan,
            );

            // Knot / collar emergence support on link 0 (and gentler on link 1):
            // Gives real knotted cloth curvature at rest & in slow-mo freeze-frames,
            // while smoothly fading away when inertial momentum whips the ribbon forward past her shoulders!
            if (i <= 2 && !freeAir) {
              const segFwd = -(_segDir.x * backX + _segDir.z * backZ);
              const forwardWhipFade = 1 - smoothstep((segFwd - 0.05) / 0.50);
              const linkSup = i === 1 ? 1.0 : 0.44;
              const supBack = prof.rootBack * linkSup * forwardWhipFade;
              const supSide = prof.rootSide * linkSup * (0.65 + 0.35 * forwardWhipFade);
              _acc.x += backX * supBack + sideX * supSide;
              _acc.z += backZ * supBack + sideZ * supSide;
            }

            ch.vel[i].addScaledVector(_acc, h);
            ch.vel[i].multiplyScalar(prof.velDamp);
            const spd2 = ch.vel[i].lengthSq();
            if (spd2 > 225) ch.vel[i].multiplyScalar(15 / Math.sqrt(spd2));
            ch.pos[i].addScaledVector(ch.vel[i], h);
          }

          // 2. Position-Based Distance Constraints + Gentle Max-Bend Guard + Head/Hat/Chest/Floor Collisions
          for (let iter = 0; iter < 3; iter++) {
            ch.pos[0].copy(_anchorSub);
            for (let i = 1; i <= K; i++) {
              _segDir.subVectors(ch.pos[i], ch.pos[i - 1]);
              const d = _segDir.length();
              if (d > 1e-5) _segDir.multiplyScalar(1 / d);
              else _segDir.set(0, -1, 0);

              // Keep per-joint bend silky (<= 38 deg per joint -> up to 76 deg across 3 links!) so 1-voxel ribbons stay visually joined with zero detached dashes!
              if (i >= 2) {
                _prevSegDir.subVectors(ch.pos[i - 1], ch.pos[i - 2]);
                const pd = _prevSegDir.length();
                if (pd > 1e-5) {
                  _prevSegDir.multiplyScalar(1 / pd);
                  const dot = _segDir.dot(_prevSegDir);
                  const minDot = 0.78; // cos(~38.7 deg)
                  if (dot < minDot) {
                    // Project onto the 38.7-deg cone around _prevSegDir preserving bend plane
                    const perpX = _segDir.x - _prevSegDir.x * dot;
                    const perpY = _segDir.y - _prevSegDir.y * dot;
                    const perpZ = _segDir.z - _prevSegDir.z * dot;
                    const pLen = Math.hypot(perpX, perpY, perpZ);
                    const sinMax = Math.sqrt(1 - minDot * minDot);
                    if (pLen > 1e-5) {
                      _segDir.set(
                        _prevSegDir.x * minDot + (perpX / pLen) * sinMax,
                        _prevSegDir.y * minDot + (perpY / pLen) * sinMax,
                        _prevSegDir.z * minDot + (perpZ / pLen) * sinMax,
                      ).normalize();
                    } else {
                      _segDir.copy(_prevSegDir);
                    }
                  }
                }
              }

              ch.pos[i].copy(ch.pos[i - 1]).addScaledVector(_segDir, ch.segLen[i - 1]);

              // Head & bamboo-hat collision (head local space): allows wrapping smoothly around cheek/shoulder, NEVER through face or hat!
              if (kind === 'ribbon' || kind === 'hair') {
                _headLocal.copy(ch.pos[i]).applyMatrix4(_headMatInv);
                let headHit = false;
                if (_headLocal.y > -0.12 * actorScale && _headLocal.y < 0.44 * actorScale) {
                  const rXZ = Math.hypot(_headLocal.x, _headLocal.z);
                  const minR = kind === 'hair' ? headColR * 1.04 : headColR;
                  if (rXZ < minR) {
                    if (rXZ > 1e-4) {
                      // When swinging forward toward face (+Z), guide outward around the tail's own shoulder side!
                      if (_headLocal.z > -0.12 * actorScale && prof.sideSign !== 0) {
                        _headLocal.x += prof.sideSign * (minR - rXZ) * 0.85;
                      }
                      const nr = Math.hypot(_headLocal.x, _headLocal.z) || 1;
                      _headLocal.x *= minR / nr;
                      _headLocal.z *= minR / nr;
                    } else {
                      _headLocal.x = prof.sideSign * minR * 0.6;
                      _headLocal.z = -minR * 0.8;
                    }
                    headHit = true;
                  }
                }
                // Bamboo hat brim ceiling: keep ribbons cleanly under the brim so they never poke through the hat!
                if (hasHeroHat && prof.hatGuard && !freeAir) {
                  const brimR = 0.50 * actorScale;
                  if (_headLocal.z > -0.40 * actorScale && Math.hypot(_headLocal.x, _headLocal.z) < brimR && _headLocal.y > hatCeilingY) {
                    _headLocal.y = hatCeilingY;
                    headHit = true;
                  }
                }
                if (headHit) {
                  ch.pos[i].copy(_headLocal).applyMatrix4(headBone.matrixWorld);
                }
              }

              // Torso / chest capsule collision: ribbons sweep around shoulders & chest instead of clipping inside torso!
              _chestLocal.copy(ch.pos[i]).applyMatrix4(_chestMatInv);
              if (_chestLocal.y > -0.34 * actorScale && _chestLocal.y < 0.30 * actorScale) {
                const nx = _chestLocal.x / chestColRx;
                const nz = _chestLocal.z / chestColRz;
                const e2 = nx * nx + nz * nz;
                if (e2 < 1.0) {
                  if (kind === 'cape' || kind === 'cloak') {
                    _chestLocal.z = -chestColRz * 1.05;
                  } else if (e2 > 1e-4) {
                    const invE = 1 / Math.sqrt(e2);
                    _chestLocal.x *= invE;
                    _chestLocal.z *= invE;
                    if (prof.sideSign !== 0 && _chestLocal.z > -0.05 * actorScale) {
                      _chestLocal.x += prof.sideSign * 0.04 * actorScale;
                    }
                  } else {
                    _chestLocal.x = prof.sideSign * chestColRx;
                    _chestLocal.z = -chestColRz * 0.7;
                  }
                  ch.pos[i].copy(_chestLocal).applyMatrix4(chestBone.matrixWorld);
                }
              }

              // Floor guard
              if (ch.pos[i].y < 0.08) ch.pos[i].y = 0.08;

              // Re-project segment length after collision response
              _segDir.subVectors(ch.pos[i], ch.pos[i - 1]);
              const d2 = _segDir.length();
              if (d2 > 1e-5) {
                if (env.trailUnderBrim && prof.hatGuard && hasHeroHat && _segDir.y > d2 * .20) {
                  // Redirect the upwards impulse into the wake. Keep the segment
                  // length and horizontal sway instead of snapping its tip flat.
                  const tilt = _segDir.y / d2;
                  const limit = .20 + .085 * Math.tanh((tilt - .20) / .085);
                  const spill = (tilt - limit) * d2;
                  _segDir.x += backX * spill;
                  _segDir.z += backZ * spill;
                  const scale = d2 * Math.sqrt(1-limit*limit) / Math.max(1e-6, Math.hypot(_segDir.x, _segDir.z));
                  _segDir.set(_segDir.x * scale, limit * d2, _segDir.z * scale);
                }
                ch.pos[i].copy(ch.pos[i - 1]).addScaledVector(_segDir, ch.segLen[i - 1] / d2);
              }
            }
          }

          // 3. Derive true post-constraint world velocities (transfers real head dash & brake inertia down the chain!)
          for (let i = 1; i <= K; i++) {
            ch.vel[i].subVectors(ch.pos[i], ch.prevPos[i]).multiplyScalar(invH);
            // Soft ground ceiling when not airborne/freeAir so wind never floats tips above the head
            if (!airborne && !freeAir && ch.pos[i].y > ch.pos[0].y + 0.14 * actorScale && ch.vel[i].y > 0) {
              ch.vel[i].y *= 0.35;
            }
          }
        }
        ch.prevAnchor.copy(_anchorNow);
      }

      // 4. Write solved world segment directions cleanly onto the bone hierarchy
      for (let i = 0; i < K; i++) {
        const bone = b[ch.boneNames[i]];
        if (!bone || !bone.parent) continue;
        _segDir.subVectors(ch.pos[i + 1], ch.pos[i]);
        const sl = _segDir.length();
        if (sl > 1e-5) _segDir.multiplyScalar(1 / sl);
        else _segDir.set(0, -1, 0);

        bone.parent.getWorldQuaternion(_qP);
        _loc.copy(_segDir).applyQuaternion(_qPi.copy(_qP).invert()).normalize();
        bone.quaternion.setFromUnitVectors(_down, _loc);
        bone.updateMatrixWorld(true);
      }
    }

    // Face-framing side hair locks (hairL / hairR) driven by real head velocity & gentle air swell
    const speedHoriz = Math.hypot(this.headVel.x, this.headVel.z);
    const velFwd = this.headVel.x * (-backX) + this.headVel.z * (-backZ);
    const velLat = this.headVel.x * sideX + this.headVel.z * sideZ;
    const fallLift = airborne ? clamp(-this.headVel.y * 0.10, -0.22, 0.38) : 0;
    for (const [bn, sideSign] of [['hairL', 1], ['hairR', -1]] as const) {
      const hb = b[bn];
      if (!hb) continue;
      const breeze = Math.sin(simT * 1.9 + sideSign * 1.2) * 0.04 * gustAmp;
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
      const breeze = Math.sin(simT * 2.1 + 0.8) * 0.045 * gustAmp;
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

      const wX = (wind?.x ?? 0) * 0.20 + Math.sin(simT * 2.2) * 0.12 * gustAmp;
      const wZ = (wind?.z ?? 0) * 0.20 + Math.cos(simT * 1.8) * 0.12 * gustAmp;
      _want.set(
        -_tasselVel.x * 0.26 + wX,
        -1.35 - _tasselVel.y * 0.22 - updraft * 0.12,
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
      instant?: boolean;
    } = {},
  ) {
    const blendDur = opts.instant ? 0 : (opts.blendDur ?? 0.08);
    const exitWeight = opts.exitWeight ?? 1;

    if (opts.instant) {
      this.initialized = true;
      this.lastSimT = simT;
      this.activeClip = clipId;
      this.blendFrom = null;
      this.blendElapsed = 0;
      this.blendDur = 0;
    } else if (!this.initialized) {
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

// ================================================================== Reusable High-Speed Chase Locomotion Tracks (6 Acting Rules)
// Shared across boss chase setpieces (White Gate Tower & subsequent arenas):
//   - Deep athletic forward lean, full stride matched to horizontal speed (stridePhase = dist / 2.25m -> zero foot slip!),
//   - Free arm driving forcefully, blade trailing streamlined behind right hip,
//   - Anticipation, kinematic wave stagger, grounded 2-bone foot IK, and clean seamless loop boundaries.

/** Explosive crouch-and-push-off launch from listening stance into full sprint (0 -> 1). */
export const CHASE_PUSHOFF_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.024, head: -0.022, armL: 0.036, armR: 0.042, foreL: 0.058, foreR: 0.068 },
  keys: [
    {
      t: 0.0, // Alert listening stance: head turns sharply toward threat before torso follows
      pose: {
        ground: { hipDrop: 0.16, hipZ: -0.02, footLZ: 0.24, footRZ: -0.22, splayL: 0.08, splayR: -0.08 },
        rot: {
          hips: [0.06, 0.22, 0], spine: [0.10, 0.24, 0], chest: [0.08, 0.28, 0], head: [-0.06, 0.62, 0],
          armL: [0.22, 0.12, 0.22], foreL: [-0.56, 0, 0],
          armR: [0.28, -0.18, -0.22], foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.40, -0.28, 0.12],
      },
    },
    {
      t: 0.42, // Anticipation coil: deep drop, rear heel lifts, front foot plants hard
      pose: {
        ground: { hipDrop: 0.34, hipZ: 0.08, footLZ: 0.34, footRZ: -0.36, toeR: 0.48 },
        rot: {
          hips: [0.26, -0.18, 0.03], spine: [0.34, 0.12, -0.02], chest: [0.28, 0.14, -0.03], head: [-0.26, 0.18, 0],
          armL: [0.64, 0.18, 0.28], foreL: [-1.18, 0, 0],
          armR: [0.84, -0.22, -0.28], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.84, -0.24, 0.10],
      },
    },
    {
      t: 0.72, // Explosive rear-leg drive: body pitches into full horizontal thrust!
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.18, footLZ: 0.48, footRZ: -0.52, liftR: 0.18, toeR: 0.62 },
        rot: {
          hips: [0.32, -0.24, 0.05], spine: [0.40, 0.18, -0.04], chest: [0.32, 0.22, -0.04], head: [-0.34, -0.04, 0],
          armL: [-0.68, 0.18, 0.30], foreL: [-1.06, 0, 0],
          armR: [1.06, -0.24, -0.32], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-1.04, -0.16, 0.08],
      },
    },
    {
      t: 1.0, // Seamless entry into CHASE_SPRINT_TRACK t = 0.0
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.14, footLZ: 0.50, footRZ: -0.46, liftL: 0.02, liftR: 0.22, toeR: 0.54 },
        rot: {
          hips: [0.26, -0.24, 0.05], spine: [0.34, 0.18, -0.04], chest: [0.28, 0.22, -0.04], head: [-0.28, -0.05, 0],
          armL: [-0.66, 0.16, 0.28], foreL: [-1.18, 0, 0],
          armR: [0.98, -0.20, -0.28], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.96, -0.18, 0.10],
      },
    },
  ],
};

/**
 * Full-speed athletic sprint cycle (u in 0..1 = 2 full strides, ~2.30 m per cycle; drive u = (dist / 2.30) % 1 for zero foot slip!).
 * Deeper forward pitch, bigger stride reach, forceful left-arm pump, katana swept low and streamlined behind right hip.
 */
export const CHASE_SPRINT_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.022, head: 0.036, armL: 0.036, armR: 0.038, foreL: 0.060, foreR: 0.064 },
  keys: [
    {
      t: 0.0, // Left foot strike / right leg extended back at full push-off
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.14, footLZ: 0.50, footRZ: -0.46, liftL: 0.02, liftR: 0.22, toeR: 0.54 },
        rot: {
          hips: [0.26, -0.24, 0.05], spine: [0.34, 0.18, -0.04], chest: [0.28, 0.22, -0.04], head: [-0.28, -0.05, 0],
          armL: [-0.66, 0.16, 0.28], foreL: [-1.18, 0, 0],
          armR: [0.98, -0.20, -0.28], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.96, -0.18, 0.10],
      },
    },
    {
      t: 0.25, // Left mid-stance absorption & right knee high recovery drive
      pose: {
        ground: { hipDrop: 0.21, hipZ: 0.16, footLZ: 0.04, footRZ: 0.12, liftL: 0.0, liftR: 0.34, toeL: 0.18 },
        rot: {
          hips: [0.22, 0.0, 0.01], spine: [0.30, 0.0, 0], chest: [0.24, 0.0, 0], head: [-0.22, 0.02, 0],
          armL: [0.18, 0.14, 0.26], foreL: [-1.04, 0, 0],
          armR: [0.84, -0.20, -0.26], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.88, -0.24, 0.10],
      },
    },
    {
      t: 0.50, // Right foot strike / left leg extended back at full push-off
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.14, footLZ: -0.46, footRZ: 0.50, liftL: 0.22, liftR: 0.02, toeL: 0.54 },
        rot: {
          hips: [0.26, 0.24, -0.05], spine: [0.34, -0.18, 0.04], chest: [0.28, -0.22, 0.04], head: [-0.28, 0.06, 0],
          armL: [0.84, 0.18, 0.32], foreL: [-1.24, 0, 0],
          armR: [0.76, -0.24, -0.28], foreR: [-0.38, 0, 0],
        },
        bladeAim: [-0.82, -0.28, 0.12],
      },
    },
    {
      t: 0.75, // Right mid-stance absorption & left knee high recovery drive
      pose: {
        ground: { hipDrop: 0.21, hipZ: 0.16, footLZ: 0.12, footRZ: 0.04, liftL: 0.34, liftR: 0.0, toeR: 0.18 },
        rot: {
          hips: [0.22, 0.0, -0.01], spine: [0.30, 0.0, 0], chest: [0.24, 0.0, 0], head: [-0.22, -0.02, 0],
          armL: [0.14, 0.14, 0.26], foreL: [-1.02, 0, 0],
          armR: [0.90, -0.20, -0.26], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.90, -0.22, 0.10],
      },
    },
    {
      t: 1.0, // Exact match to t = 0.0 for seamless looping
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.14, footLZ: 0.50, footRZ: -0.46, liftL: 0.02, liftR: 0.22, toeR: 0.54 },
        rot: {
          hips: [0.26, -0.24, 0.05], spine: [0.34, 0.18, -0.04], chest: [0.28, 0.22, -0.04], head: [-0.28, -0.05, 0],
          armL: [-0.66, 0.16, 0.28], foreL: [-1.18, 0, 0],
          armR: [0.98, -0.20, -0.28], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.96, -0.18, 0.10],
      },
    },
  ],
};

/** Hard heel-plant skid-stop & sharp pivot into low ready/藏锋 stance (used arriving onto Drum Dais!). */
export const CHASE_SKID_TURN_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.028, head: -0.02, armL: 0.042, armR: 0.045, foreL: 0.068, foreR: 0.074 },
  keys: [
    {
      t: 0.0, // Hard forward plant digging heels into wet stone
      pose: {
        ground: { hipDrop: 0.36, hipZ: -0.08, footLZ: 0.48, footRZ: -0.34, splayL: 0.14, splayR: -0.12 },
        rot: {
          hips: [0.14, -0.22, -0.08], spine: [0.08, -0.16, -0.06], chest: [0.06, -0.12, -0.06], head: [-0.08, 0.28, 0],
          armL: [-0.42, 0.26, 0.54], foreL: [-0.82, 0, 0],
          armR: [0.68, -0.28, -0.42], foreR: [-0.48, 0, 0],
        },
        bladeAim: [-0.72, -0.36, 0.18],
      },
    },
    {
      t: 0.45, // Deep hip-drop absorption pivoting torso toward incoming threat
      pose: {
        ground: { hipDrop: 0.40, hipZ: -0.04, footLZ: 0.40, footRZ: -0.38, splayL: 0.16, splayR: -0.14, toeR: 0.24 },
        rot: {
          hips: [0.24, 0.36, 0], spine: [0.28, 0.28, 0], chest: [0.22, 0.32, 0], head: [-0.22, -0.34, 0],
          armL: [-0.24, 0.48, 0.24], foreL: [-1.06, 0, 0],
          armR: [0.04, 0.68, -0.18], foreR: [-0.94, 0, 0],
        },
        bladeAim: [-0.26, 1.38, -0.20],
      },
    },
    {
      t: 1.0, // Settled coiled 藏锋 crouch ready for Beat 4
      pose: {
        ground: { hipDrop: 0.38, hipZ: -0.05, footLZ: 0.44, footRZ: -0.40, splayL: 0.17, splayR: -0.15, toeR: 0.26 },
        rot: {
          hips: [0.26, 0.52, 0], spine: [0.30, 0.38, 0], chest: [0.24, 0.42, 0], head: [-0.26, -0.50, 0],
          armL: [-0.36, 0.62, 0.16], foreL: [-1.22, 0, 0],
          armR: [-0.20, 0.92, -0.13], foreR: [-1.18, 0, 0],
        },
        bladeAim: [-0.20, 1.72, -0.24],
      },
    },
  ],
};

/** Sharp mid-sprint sidestep LEFT (leaning away from right-side ice boulder / needles without losing forward speed). */
export const CHASE_SIDESTEP_L_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.024, head: -0.02, armL: 0.036, armR: 0.04, foreL: 0.058, foreR: 0.064 },
  keys: [
    {
      t: 0.0, // Anticipation: right foot plants hard outside to push body left
      pose: {
        ground: { hipDrop: 0.30, hipX: -0.06, hipZ: 0.10, footLZ: 0.34, footRZ: -0.34, toeR: 0.42 },
        rot: {
          hips: [0.22, -0.14, 0.14], spine: [0.28, 0.10, 0.12], chest: [0.24, 0.14, 0.10], head: [-0.20, -0.22, -0.08],
          armL: [-0.35, 0.18, 0.38], foreL: [-1.10, 0, 0],
          armR: [0.85, -0.22, -0.30], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.88, -0.22, 0.12],
      },
    },
    {
      t: 0.38, // Peak lateral cut left: torso turns slim/sideways to slip cleanly past hazard!
      pose: {
        bodyRot: [0.06, 0.18, 0.28],
        ground: { hipDrop: 0.32, hipX: 0.14, hipZ: 0.14, footLZ: 0.44, footRZ: -0.26, liftR: 0.24, toeL: 0.28 },
        rot: {
          hips: [0.24, 0.38, 0.18], spine: [0.30, 0.32, 0.14], chest: [0.24, 0.36, 0.12], head: [-0.22, -0.44, -0.16],
          armL: [0.52, 0.24, 0.46], foreL: [-1.24, 0, 0],
          armR: [0.98, -0.36, -0.42], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.94, -0.42, 0.20],
      },
    },
    {
      t: 0.72, // Left foot catches weight & drives straight back onto sprint vector
      pose: {
        bodyRot: [0.04, 0.06, 0.10],
        ground: { hipDrop: 0.26, hipX: 0.06, hipZ: 0.14, footLZ: -0.36, footRZ: 0.44, liftL: 0.18, toeL: 0.46 },
        rot: {
          hips: [0.24, 0.14, 0.06], spine: [0.32, -0.08, 0.04], chest: [0.26, -0.10, 0.02], head: [-0.24, -0.08, -0.04],
          armL: [0.68, 0.18, 0.32], foreL: [-1.18, 0, 0],
          armR: [0.80, -0.24, -0.30], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.86, -0.26, 0.12],
      },
    },
    {
      t: 1.0, // Seamless return into CHASE_SPRINT_TRACK
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.14, footLZ: 0.46, footRZ: -0.42, liftL: 0.04, liftR: 0.20, toeR: 0.48 },
        rot: {
          hips: [0.24, -0.20, 0.04], spine: [0.32, 0.14, -0.03], chest: [0.26, 0.18, -0.03], head: [-0.26, -0.04, 0],
          armL: [-0.58, 0.16, 0.28], foreL: [-1.14, 0, 0],
          armR: [0.94, -0.20, -0.28], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.94, -0.20, 0.10],
      },
    },
  ],
};

/** Sharp mid-sprint sidestep RIGHT (mirror evasion dodging left-side needles or debris). */
export const CHASE_SIDESTEP_R_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.024, head: -0.02, armL: 0.04, armR: 0.036, foreL: 0.064, foreR: 0.058 },
  keys: [
    {
      t: 0.0, // Anticipation: left foot plants outside to cut right
      pose: {
        ground: { hipDrop: 0.30, hipX: 0.06, hipZ: 0.10, footLZ: -0.34, footRZ: 0.34, toeL: 0.42 },
        rot: {
          hips: [0.22, 0.14, -0.14], spine: [0.28, -0.10, -0.12], chest: [0.24, -0.14, -0.10], head: [-0.20, 0.22, 0.08],
          armL: [0.58, 0.20, 0.34], foreL: [-1.16, 0, 0],
          armR: [0.76, -0.22, -0.32], foreR: [-0.38, 0, 0],
        },
        bladeAim: [-0.84, -0.28, 0.10],
      },
    },
    {
      t: 0.38, // Peak lateral cut right: slim shoulder profile slipping right!
      pose: {
        bodyRot: [0.06, -0.18, -0.28],
        ground: { hipDrop: 0.32, hipX: -0.14, hipZ: 0.14, footLZ: -0.26, footRZ: 0.44, liftL: 0.24, toeR: 0.28 },
        rot: {
          hips: [0.24, -0.38, -0.18], spine: [0.30, -0.32, -0.14], chest: [0.24, -0.36, -0.12], head: [-0.22, 0.44, 0.16],
          armL: [-0.52, 0.28, 0.48], foreL: [-1.04, 0, 0],
          armR: [0.92, -0.14, -0.34], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.90, -0.12, 0.08],
      },
    },
    {
      t: 0.72, // Right foot absorbs & drives back onto sprint line
      pose: {
        bodyRot: [0.04, -0.06, -0.10],
        ground: { hipDrop: 0.26, hipX: -0.06, hipZ: 0.14, footLZ: 0.44, footRZ: -0.36, liftR: 0.18, toeR: 0.46 },
        rot: {
          hips: [0.24, -0.14, -0.06], spine: [0.32, 0.08, -0.04], chest: [0.26, 0.10, -0.02], head: [-0.24, 0.08, 0.04],
          armL: [-0.46, 0.16, 0.30], foreL: [-1.14, 0, 0],
          armR: [0.92, -0.20, -0.28], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.92, -0.22, 0.10],
      },
    },
    {
      t: 1.0,
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.14, footLZ: -0.42, footRZ: 0.46, liftL: 0.20, liftR: 0.04, toeL: 0.48 },
        rot: {
          hips: [0.24, 0.20, -0.04], spine: [0.32, -0.14, 0.03], chest: [0.26, -0.18, 0.03], head: [-0.26, 0.04, 0],
          armL: [0.76, 0.18, 0.30], foreL: [-1.20, 0, 0],
          armR: [0.78, -0.24, -0.28], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.84, -0.28, 0.12],
      },
    },
  ],
};

/** Streamlined low-head duck sprint underneath swinging watchtower spar / overhead ice spray. */
export const CHASE_DUCK_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: -0.015, armL: 0.035, armR: 0.038, foreL: 0.055, foreR: 0.06 },
  keys: [
    {
      t: 0.0, // Quick drop preparation
      pose: {
        ground: { hipDrop: 0.32, hipZ: 0.14, footLZ: 0.42, footRZ: -0.38, toeR: 0.42 },
        rot: {
          hips: [0.32, -0.18, 0], spine: [0.42, 0.12, 0], chest: [0.36, 0.14, 0], head: [-0.34, 0, 0],
          armL: [-0.38, 0.18, 0.34], foreL: [-1.18, 0, 0],
          armR: [0.96, -0.22, -0.32], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.98, -0.18, 0.08],
      },
    },
    {
      t: 0.36, // Lowest streamlined horizontal dash underneath overhead spar!
      pose: {
        ground: { hipDrop: 0.44, hipZ: 0.20, footLZ: -0.44, footRZ: 0.48, liftL: 0.18, toeL: 0.52 },
        rot: {
          hips: [0.44, 0.20, -0.04], spine: [0.56, -0.14, 0.03], chest: [0.48, -0.16, 0.03], head: [-0.46, 0.06, 0],
          armL: [0.82, 0.22, 0.38], foreL: [-1.22, 0, 0],
          armR: [1.14, -0.26, -0.36], foreR: [-0.20, 0, 0],
        },
        bladeAim: [-1.12, -0.16, 0.06],
      },
    },
    {
      t: 0.72, // Driving out low with next full stride
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.18, footLZ: 0.48, footRZ: -0.44, liftR: 0.20, toeR: 0.54 },
        rot: {
          hips: [0.38, -0.22, 0.04], spine: [0.48, 0.16, -0.03], chest: [0.40, 0.18, -0.03], head: [-0.40, -0.04, 0],
          armL: [-0.58, 0.18, 0.34], foreL: [-1.16, 0, 0],
          armR: [1.06, -0.24, -0.32], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-1.04, -0.18, 0.08],
      },
    },
    {
      t: 1.0, // Rising cleanly back to athletic sprint height
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.14, footLZ: -0.44, footRZ: 0.48, liftL: 0.20, toeL: 0.50 },
        rot: {
          hips: [0.26, 0.22, -0.04], spine: [0.34, -0.16, 0.03], chest: [0.28, -0.20, 0.03], head: [-0.28, 0.04, 0],
          armL: [0.80, 0.18, 0.30], foreL: [-1.22, 0, 0],
          armR: [0.82, -0.22, -0.28], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.86, -0.26, 0.12],
      },
    },
  ],
};

/** Low ground-skimming power slide underneath cascading NE water curtain + explosive pop-up straight into sprint! */
export const CHASE_SLIDE_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.025, head: 0.015, armL: 0.04, armR: 0.045, foreL: 0.065, foreR: 0.07 },
  keys: [
    {
      t: 0.0, // Anticipation: deep forward plunge initiating slide
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.10, footLZ: 0.36, footRZ: -0.34, toeR: 0.45 },
        rot: {
          hips: [0.22, -0.16, 0], spine: [0.26, 0.10, 0], chest: [0.20, 0.12, 0], head: [-0.22, 0, 0],
          armL: [-0.32, 0.22, 0.38], foreL: [-0.95, 0, 0],
          armR: [0.88, -0.26, -0.32], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.88, -0.24, 0.12],
      },
    },
    {
      t: 0.22, // Drop low onto right bent knee & left extended front boot, leaning back under water arch!
      pose: {
        bodyPos: [0, -0.44, 0.06],
        bodyRot: [-0.52, -0.26, -0.14],
        hipOff: [0, -0.06, 0],
        rot: {
          hips: [-0.14, -0.24, -0.08], spine: [-0.16, 0.18, 0.08], chest: [-0.12, 0.22, 0.06], head: [0.46, 0.18, 0.08],
          legL: [-0.96, 0, 0.10], shinL: [0.24, 0, 0], footL: [0.42, 0, 0],
          legR: [-0.24, 0, -0.28], shinR: [1.72, 0, 0], footR: [0.34, 0, 0],
          armL: [0.48, 0.36, 0.68], foreL: [-0.35, 0, 0], // left hand skimming wet bricks for balance!
          armR: [0.72, -0.46, -0.58], foreR: [-0.32, 0, 0], // blade swept low behind right flank!
        },
        bladeAim: [-0.45, -1.25, 0.28],
      },
    },
    {
      t: 0.64, // Sustained slide gliding under arch — body evolves forward preparing to pop up!
      pose: {
        bodyPos: [0, -0.40, 0.10],
        bodyRot: [-0.36, -0.18, -0.08],
        hipOff: [0, -0.04, 0.02],
        rot: {
          hips: [-0.04, -0.18, -0.04], spine: [0.02, 0.12, 0.04], chest: [0.04, 0.16, 0.04], head: [0.28, 0.10, 0.04],
          legL: [-1.14, 0, 0.08], shinL: [0.88, 0, 0], footL: [0.16, 0, 0],
          legR: [0.18, 0, -0.18], shinR: [1.38, 0, 0], footR: [0.44, 0, 0],
          armL: [-0.22, 0.24, 0.56], foreL: [-0.74, 0, 0],
          armR: [0.86, -0.34, -0.46], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.74, -0.82, 0.18],
      },
    },
    {
      t: 0.84, // Pop-up drive: front foot digs in, hips surge straight up into sprint!
      pose: {
        ground: { hipDrop: 0.34, hipZ: 0.18, footLZ: 0.44, footRZ: -0.42, liftR: 0.16, toeR: 0.54 },
        rot: {
          hips: [0.30, -0.22, 0.04], spine: [0.38, 0.16, -0.03], chest: [0.32, 0.18, -0.03], head: [-0.32, -0.04, 0],
          armL: [-0.60, 0.18, 0.32], foreL: [-1.10, 0, 0],
          armR: [1.02, -0.24, -0.30], foreR: [-0.26, 0, 0],
        },
        bladeAim: [-0.98, -0.20, 0.10],
      },
    },
    {
      t: 1.0, // Seamless sprint cadence
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.14, footLZ: -0.44, footRZ: 0.48, liftL: 0.20, toeL: 0.52 },
        rot: {
          hips: [0.26, 0.22, -0.04], spine: [0.34, -0.16, 0.03], chest: [0.28, -0.20, 0.03], head: [-0.28, 0.04, 0],
          armL: [0.80, 0.18, 0.30], foreL: [-1.22, 0, 0],
          armR: [0.78, -0.24, -0.28], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.84, -0.26, 0.12],
      },
    },
  ],
};

/** Rapid 3-step high-knee tap-hop across buckling tilted stone slabs (3 distinct light-footed bounds!). */
export const CHASE_SLAB_HOP_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: 0.03, armL: 0.035, armR: 0.04, foreL: 0.055, foreR: 0.06 },
  keys: [
    {
      t: 0.0, // Step 1 tap-off left foot
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.12, footLZ: 0.36, footRZ: -0.34, toeL: 0.36 },
        rot: {
          hips: [0.20, -0.16, 0.06], spine: [0.26, 0.12, -0.04], chest: [0.22, 0.14, -0.04], head: [-0.20, 0, 0],
          armL: [-0.52, 0.20, 0.42], foreL: [-1.04, 0, 0],
          armR: [0.84, -0.22, -0.36], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.88, -0.22, 0.12],
      },
    },
    {
      t: 0.20, // Bound 1 apex (high right knee reaching for tilted slab #2)
      pose: {
        bodyPos: [0, 0.34, 0],
        bodyRot: [0.10, 0, -0.08],
        rot: {
          hips: [0.12, 0.18, -0.06], spine: [0.18, -0.12, 0.05], chest: [0.16, -0.14, 0.04], head: [-0.14, 0, 0],
          legL: [0.46, 0, 0.06], shinL: [0.58, 0, 0], footL: [0.48, 0, 0],
          legR: [-1.06, 0, -0.08], shinR: [1.38, 0, 0], footR: [0.26, 0, 0],
          armL: [0.58, 0.22, 0.50], foreL: [-1.08, 0, 0],
          armR: [0.72, -0.28, -0.44], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.80, -0.30, 0.16],
      },
    },
    {
      t: 0.38, // Slab #2 crisp touch & instant push-off right foot
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.14, footLZ: -0.30, footRZ: 0.38, liftL: 0.22, toeR: 0.40 },
        rot: {
          hips: [0.22, 0.20, -0.06], spine: [0.28, -0.14, 0.04], chest: [0.24, -0.16, 0.04], head: [-0.22, 0, 0],
          armL: [0.76, 0.20, 0.42], foreL: [-1.14, 0, 0],
          armR: [0.78, -0.24, -0.38], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.84, -0.26, 0.14],
      },
    },
    {
      t: 0.58, // Bound 2 apex (high left knee reaching for tilted slab #3)
      pose: {
        bodyPos: [0, 0.42, 0],
        bodyRot: [0.12, 0, 0.08],
        rot: {
          hips: [0.12, -0.20, 0.06], spine: [0.18, 0.14, -0.05], chest: [0.16, 0.16, -0.04], head: [-0.16, 0, 0],
          legL: [-1.12, 0, 0.08], shinL: [1.44, 0, 0], footL: [0.28, 0, 0],
          legR: [0.48, 0, -0.06], shinR: [0.62, 0, 0], footR: [0.48, 0, 0],
          armL: [-0.68, 0.24, 0.52], foreL: [-0.94, 0, 0],
          armR: [0.92, -0.26, -0.44], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.92, -0.22, 0.14],
      },
    },
    {
      t: 0.78, // Slab #3 quick toe-tap & final bound off
      pose: {
        bodyPos: [0, 0.24, 0],
        bodyRot: [0.08, 0, -0.04],
        rot: {
          hips: [0.16, 0.14, -0.04], spine: [0.22, -0.10, 0.03], chest: [0.18, -0.12, 0.03], head: [-0.18, 0, 0],
          legL: [0.34, 0, 0.06], shinL: [0.42, 0, 0], footL: [0.36, 0, 0],
          legR: [-0.86, 0, -0.06], shinR: [1.08, 0, 0], footR: [0.16, 0, 0],
          armL: [0.42, 0.20, 0.44], foreL: [-1.02, 0, 0],
          armR: [0.84, -0.24, -0.36], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.86, -0.26, 0.12],
      },
    },
    {
      t: 1.0, // Grounded cushioned landing straight back into sprint
      pose: {
        ground: { hipDrop: 0.30, hipZ: 0.14, footLZ: 0.44, footRZ: -0.40, liftR: 0.14, toeR: 0.44 },
        rot: {
          hips: [0.26, -0.20, 0.04], spine: [0.34, 0.14, -0.03], chest: [0.28, 0.18, -0.03], head: [-0.26, -0.04, 0],
          armL: [-0.54, 0.16, 0.28], foreL: [-1.14, 0, 0],
          armR: [0.94, -0.20, -0.28], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.94, -0.20, 0.10],
      },
    },
  ],
};

/** Athletic one-hand vault (left hand plants on fallen timber beam, legs whip horizontally over, cushioned landing!). */
export const CHASE_VAULT_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.022, head: 0.018, armL: 0.015, armR: 0.042, foreL: 0.025, foreR: 0.065 },
  keys: [
    {
      t: 0.0, // Anticipation: crouch gather & reach left palm out toward fallen beam
      pose: {
        ground: { hipDrop: 0.34, hipZ: 0.14, footLZ: 0.32, footRZ: -0.32, toeR: 0.46 },
        rot: {
          hips: [0.28, -0.14, 0], spine: [0.36, 0.10, 0], chest: [0.30, 0.12, 0], head: [-0.26, 0, 0],
          armL: [-1.18, 0.14, 0.20], foreL: [-0.22, 0, 0],
          armR: [0.92, -0.24, -0.34], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.94, -0.24, 0.10],
      },
    },
    {
      t: 0.34, // Left palm planted solidly on beam — hips & tucked legs whip horizontally over to right!
      pose: {
        bodyPos: [0, 0.86, 0],
        bodyRot: [0.28, 0.22, -0.62],
        rot: {
          hips: [0.16, -0.26, -0.18], spine: [0.22, 0.18, 0.14], chest: [0.18, 0.22, 0.12], head: [-0.26, -0.20, 0.36],
          legL: [-1.18, 0, 0.14], shinL: [1.56, 0, 0], footL: [0.36, 0, 0],
          legR: [-0.92, 0, -0.16], shinR: [1.34, 0, 0], footR: [0.34, 0, 0],
          armL: [-1.42, 0.08, 0.16], foreL: [-0.08, 0, 0], // straight supporting vault arm!
          armR: [0.76, -0.44, -0.64], foreR: [-0.28, 0, 0], // blade swept cleanly clear!
        },
        bladeAim: [-0.66, -0.92, 0.26],
      },
    },
    {
      t: 0.64, // Push off beam — legs drop down reaching for wet stone ahead
      pose: {
        bodyPos: [0, 0.44, 0],
        bodyRot: [0.14, 0.06, -0.18],
        rot: {
          hips: [0.14, -0.08, -0.06], spine: [0.20, 0.06, 0.04], chest: [0.16, 0.08, 0.04], head: [-0.16, -0.04, 0.10],
          legL: [-0.52, 0, 0.08], shinL: [0.64, 0, 0], footL: [-0.10, 0, 0],
          legR: [-0.22, 0, -0.08], shinR: [0.46, 0, 0], footR: [0.12, 0, 0],
          armL: [0.36, 0.20, 0.42], foreL: [-0.74, 0, 0],
          armR: [0.84, -0.28, -0.38], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.84, -0.34, 0.14],
      },
    },
    {
      t: 0.82, // Cushioned knee-bend landing absorption
      pose: {
        ground: { hipDrop: 0.36, hipZ: 0.12, footLZ: 0.38, footRZ: -0.30, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.28, -0.12, 0], spine: [0.34, 0.08, 0], chest: [0.28, 0.10, 0], head: [-0.26, 0, 0],
          armL: [0.46, 0.18, 0.38], foreL: [-1.02, 0, 0],
          armR: [0.92, -0.22, -0.32], foreR: [-0.32, 0, 0],
        },
        bladeAim: [-0.90, -0.26, 0.12],
      },
    },
    {
      t: 1.0, // Seamless drive back into sprint
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.14, footLZ: -0.44, footRZ: 0.48, liftL: 0.20, toeL: 0.50 },
        rot: {
          hips: [0.26, 0.22, -0.04], spine: [0.34, -0.16, 0.03], chest: [0.28, -0.20, 0.03], head: [-0.28, 0.04, 0],
          armL: [0.78, 0.18, 0.30], foreL: [-1.20, 0, 0],
          armR: [0.78, -0.24, -0.28], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.84, -0.26, 0.12],
      },
    },
  ],
};

/** Parapet-kick long leap across breached NW gap (crouch gather -> explosive launch -> continuous mid-air evolution -> landing reach!). */
export const CHASE_PARAPET_LEAP_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.024, head: 0.036, armL: 0.038, armR: 0.042, foreL: 0.064, foreR: 0.070 },
  keys: [
    {
      t: 0.0, // Deep coil on parapet lip
      pose: {
        ground: { hipDrop: 0.38, hipZ: 0.10, footLZ: 0.28, footRZ: -0.28, toeR: 0.42 },
        rot: {
          hips: [0.30, 0, 0], spine: [0.36, 0, 0], chest: [0.30, 0, 0], head: [-0.28, 0, 0],
          armL: [0.76, 0.14, 0.30], foreL: [-0.80, 0, 0],
          armR: [0.92, -0.20, -0.30], foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.92, -0.22, 0.10],
      },
    },
    {
      t: 0.22, // Upward drive: lead knee explodes up, rear ankle pushes off parapet edge
      pose: {
        bodyRot: [-0.08, 0, 0],
        rot: {
          hips: [-0.06, -0.18, 0], spine: [0.08, 0.14, 0], chest: [0.10, 0.16, 0], head: [-0.06, 0, 0],
          legL: [-1.06, 0, 0.08], shinL: [1.34, 0, 0], footL: [0.34, 0, 0],
          legR: [0.54, 0, -0.06], shinR: [0.30, 0, 0], footR: [0.60, 0, 0],
          armL: [-0.96, 0.18, 0.38], foreL: [-0.78, 0, 0],
          armR: [0.66, -0.28, -0.36], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.68, -0.34, 0.16],
      },
    },
    {
      t: 0.56, // Apex flight tuck over rushing breach water (continuous evolution, never static!)
      pose: {
        bodyRot: [0.18, 0, 0.06],
        rot: {
          hips: [0.14, 0.16, -0.04], spine: [0.22, -0.12, 0.04], chest: [0.18, -0.14, 0.04], head: [-0.20, 0.06, 0],
          legL: [-1.22, 0, 0.14], shinL: [1.72, 0, 0], footL: [0.42, 0, 0],
          legR: [-0.58, 0, -0.10], shinR: [1.32, 0, 0], footR: [0.38, 0, 0],
          armL: [-0.36, 0.26, 0.58], foreL: [-0.94, 0, 0],
          armR: [0.90, -0.32, -0.46], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.84, -0.42, 0.22],
      },
    },
    {
      t: 1.0, // Reaching down for floating ice floe / drifting brick touch!
      pose: {
        bodyRot: [0.08, 0, 0],
        rot: {
          hips: [0.12, 0.04, 0], spine: [0.16, 0, 0], chest: [0.14, 0, 0], head: [-0.14, 0, 0],
          legL: [-0.46, 0, 0.08], shinL: [0.52, 0, 0], footL: [-0.12, 0, 0],
          legR: [-0.16, 0, -0.08], shinR: [0.44, 0, 0], footR: [0.10, 0, 0],
          armL: [0.26, 0.18, 0.46], foreL: [-0.76, 0, 0],
          armR: [0.64, -0.24, -0.38], foreR: [-0.38, 0, 0],
        },
        bladeAim: [-0.70, -0.32, 0.14],
      },
    },
  ],
};

/** Single-beat floating ice floe / drifting brick touch-and-rebound (absorbs buoyant dip -> instant explosive spring-off!). */
export const CHASE_FLOE_STEP_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: 0.032, armL: 0.036, armR: 0.04, foreL: 0.06, foreR: 0.065 },
  keys: [
    {
      t: 0.0, // Deep compression absorbing buoyant floe dip under boot!
      pose: {
        ground: { hipDrop: 0.40, hipZ: 0.08, footLZ: 0.30, footRZ: -0.26, splayL: 0.12, splayR: -0.12 },
        rot: {
          hips: [0.28, -0.08, 0], spine: [0.34, 0.06, 0], chest: [0.28, 0.06, 0], head: [-0.26, 0, 0],
          armL: [0.62, 0.22, 0.50], foreL: [-0.86, 0, 0],
          armR: [0.88, -0.28, -0.42], foreR: [-0.44, 0, 0],
        },
        bladeAim: [-0.88, -0.34, 0.16],
      },
    },
    {
      t: 0.28, // Explosive spring off sinking floe / brick!
      pose: {
        bodyRot: [0.10, 0, 0],
        rot: {
          hips: [0.06, -0.18, 0], spine: [0.16, 0.12, 0], chest: [0.14, 0.14, 0], head: [-0.14, 0, 0],
          legL: [-0.88, 0, 0.10], shinL: [1.14, 0, 0], footL: [0.26, 0, 0],
          legR: [0.46, 0, -0.08], shinR: [0.36, 0, 0], footR: [0.52, 0, 0],
          armL: [-0.62, 0.18, 0.38], foreL: [-0.88, 0, 0],
          armR: [0.82, -0.24, -0.32], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.80, -0.28, 0.12],
      },
    },
    {
      t: 0.68, // Mid-air reach onto solid bank / next brick
      pose: {
        bodyRot: [0.14, 0, -0.04],
        rot: {
          hips: [0.12, 0.10, 0], spine: [0.18, -0.06, 0], chest: [0.16, -0.08, 0], head: [-0.16, 0, 0],
          legL: [-0.42, 0, 0.08], shinL: [0.56, 0, 0], footL: [-0.08, 0, 0],
          legR: [-0.20, 0, -0.08], shinR: [0.48, 0, 0], footR: [0.10, 0, 0],
          armL: [0.28, 0.18, 0.42], foreL: [-0.86, 0, 0],
          armR: [0.76, -0.24, -0.34], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.82, -0.28, 0.12],
      },
    },
    {
      t: 1.0, // Grounded cushioned sprint stride
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.14, footLZ: 0.46, footRZ: -0.40, liftR: 0.16, toeR: 0.48 },
        rot: {
          hips: [0.26, -0.20, 0.04], spine: [0.34, 0.14, -0.03], chest: [0.28, 0.18, -0.03], head: [-0.26, -0.04, 0],
          armL: [-0.56, 0.16, 0.28], foreL: [-1.14, 0, 0],
          armR: [0.94, -0.20, -0.28], foreR: [-0.30, 0, 0],
        },
        bladeAim: [-0.94, -0.20, 0.10],
      },
    },
  ],
};

/** Landing shoulder half-roll straight back into full-speed sprint (used on West Rampart flood-lip drop!). */
export const CHASE_ROLL_SPRINT_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.02, head: 0.015, armL: 0.03, armR: 0.035, foreL: 0.05, foreR: 0.055 },
  keys: [
    {
      t: 0.0, // Dive-in tuck on left shoulder (stays cleanly above wet bricks!)
      pose: {
        bodyPos: [0, 0.08, 0.06],
        bodyRot: [0.48, 0.22, 0.24],
        rot: {
          hips: [0.36, 0.14, 0.10], spine: [0.48, 0.12, 0.12], chest: [0.42, 0.16, 0.10], head: [0.28, 0.24, 0.14],
          legL: [-0.88, 0, 0.10], shinL: [1.34, 0, 0],
          legR: [-0.52, 0, -0.10], shinR: [1.08, 0, 0],
          armL: [-1.04, 0.48, 0.32], foreL: [-1.18, 0, 0],
          armR: [0.84, -0.34, -0.44], foreR: [-0.42, 0, 0],
        },
        bladeAim: [-0.82, -0.68, 0.24],
      },
    },
    {
      t: 0.36, // Mid shoulder-roll tight tuck (body tucked rolling diagonally right across the wet stone, fully visible!)
      pose: {
        bodyPos: [0, 0.06, 0.08],
        bodyRot: [1.08, 0.32, 0.50],
        rot: {
          hips: [0.48, 0.18, 0.12], spine: [0.56, 0.16, 0.14], chest: [0.50, 0.18, 0.12], head: [0.40, 0.22, 0.12],
          legL: [-1.36, 0, 0.12], shinL: [1.88, 0, 0],
          legR: [-1.24, 0, -0.12], shinR: [1.80, 0, 0],
          armL: [-0.82, 0.54, 0.26], foreL: [-1.38, 0, 0],
          armR: [0.66, -0.42, -0.50], foreR: [-0.48, 0, 0],
        },
        bladeAim: [-0.62, -0.95, 0.32],
      },
    },
    {
      t: 0.68, // Uncoil onto front foot driving explosively upward!
      pose: {
        ground: { hipDrop: 0.40, hipZ: 0.16, footLZ: 0.40, footRZ: -0.38, toeR: 0.52 },
        rot: {
          hips: [0.34, -0.18, 0.06], spine: [0.44, 0.14, -0.04], chest: [0.36, 0.16, -0.04], head: [-0.34, -0.04, 0],
          armL: [-0.52, 0.22, 0.36], foreL: [-1.14, 0, 0],
          armR: [1.04, -0.26, -0.34], foreR: [-0.28, 0, 0],
        },
        bladeAim: [-0.98, -0.24, 0.12],
      },
    },
    {
      t: 1.0, // Full athletic sprint recovery
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.14, footLZ: -0.44, footRZ: 0.48, liftL: 0.20, toeL: 0.52 },
        rot: {
          hips: [0.26, 0.22, -0.04], spine: [0.34, -0.16, 0.03], chest: [0.28, -0.20, 0.03], head: [-0.28, 0.04, 0],
          armL: [0.80, 0.18, 0.30], foreL: [-1.22, 0, 0],
          armR: [0.78, -0.24, -0.28], foreR: [-0.36, 0, 0],
        },
        bladeAim: [-0.84, -0.26, 0.12],
      },
    },
  ],
};

/** Full-speed running horizontal katana sweep (ZERO deceleration! Shatters needle fan while legs keep pumping!). */
export const CHASE_RUN_SWEEP_TRACK: CineTrack = {
  stagger: { legs: 0, root: 0, torso: 0.022, head: -0.025, armL: 0.036, armR: 0.040, foreL: 0.058, foreR: 0.068 },
  keys: [
    {
      t: 0.0, // Eyes lock on incoming needles while torso coils across full running stride!
      pose: {
        ground: { hipDrop: 0.28, hipZ: 0.14, footLZ: 0.48, footRZ: -0.44, liftR: 0.18, toeR: 0.50 },
        rot: {
          hips: [0.24, 0.36, 0.04], spine: [0.28, 0.42, -0.02], chest: [0.24, 0.48, -0.02], head: [-0.20, -0.36, 0],
          armL: [-0.46, 0.48, 0.42], foreL: [-0.98, 0, 0],
          armR: [-0.44, 0.78, -0.28], foreR: [-0.82, 0, 0],
        },
        bladeAim: [0.10, 1.38, -0.24],
      },
    },
    {
      t: 0.28, // Mid-stride explosive horizontal cleavage straight through the needle fan!
      pose: {
        ground: { hipDrop: 0.24, hipZ: 0.16, footLZ: -0.42, footRZ: 0.50, liftL: 0.22, toeL: 0.52 },
        rot: {
          hips: [0.24, -0.34, -0.04], spine: [0.28, -0.38, 0.03], chest: [0.24, -0.46, 0.03], head: [-0.20, 0.18, 0],
          armL: [0.56, -0.28, 0.56], foreL: [-0.68, 0, 0],
          armR: [-0.74, -0.62, -0.52], foreR: [-0.24, 0, 0],
        },
        bladeAim: [0.06, -0.82, 0.18],
      },
    },
    {
      t: 0.62, // Wide follow-through across right hip while legs drive through next stride!
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.14, footLZ: 0.48, footRZ: -0.44, liftR: 0.20, toeR: 0.52 },
        rot: {
          hips: [0.24, -0.48, 0.04], spine: [0.30, -0.40, -0.03], chest: [0.24, -0.46, -0.03], head: [-0.24, 0.30, 0],
          armL: [-0.36, 0.14, 0.40], foreL: [-0.92, 0, 0],
          armR: [-0.18, -1.04, -0.44], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-0.24, -1.52, 0.26],
      },
    },
    {
      t: 1.0, // Seamless recovery into trailing-blade full sprint!
      pose: {
        ground: { hipDrop: 0.26, hipZ: 0.14, footLZ: -0.44, footRZ: 0.48, liftL: 0.20, toeL: 0.50 },
        rot: {
          hips: [0.26, 0.20, -0.04], spine: [0.34, -0.16, 0.03], chest: [0.28, -0.20, 0.03], head: [-0.28, 0.04, 0],
          armL: [0.78, 0.18, 0.30], foreL: [-1.20, 0, 0],
          armR: [0.80, -0.24, -0.28], foreR: [-0.34, 0, 0],
        },
        bladeAim: [-0.86, -0.26, 0.12],
      },
    },
  ],
};

// ================================================================== Zero-Slip Kinematic Chase Sprint Solver (Exact 3D Pelvis-Compensated Foot IK)
// Solves true world-locked stance footsteps every frame (zero joint-angle spline drift, zero pelvis-rotation leg drag!):
//   - While planted (u in [0, duty]), ankle local Z sweeps linearly at EXACTLY -speed * dt (footZ = zStrike - u * strideM) with sole flush at y = 0.
//   - Between steps (u in (duty, 0.5) & (0.5 + duty, 1.0)), genuine ballistic airborne flight bounce carries the remaining horizontal stride distance.
//   - Upper-body dodges (lateral weave, low duck, running katana cleave, hurt flinch) layer cleanly ON TOP OF the locked running legs so feet NEVER freeze & skate!

export interface ZeroSlipSprintOpts {
  /** World distance covered by 1 full 2-step cycle (m, default 2.28 -> 1.14 m/step). */
  strideM?: number;
  /** Fraction of cycle each foot stays planted on stone (default 0.31 -> 31% stance + 19% flight per step). */
  duty?: number;
  /** Path curvature (rad/m) driving natural corner banking roll. */
  curv?: number;
  /** Extra hip drop for crouching/ducks/stumbles (m, absorbed by 3D Foot IK with zero slip!). */
  hipDropExtra?: number;
  /** Lateral upper-body weave direction (+1 left, -1 right) & smooth blend weight (0..1). */
  weaveSign?: number;
  weaveAmt?: number;
  /** Low-head duck blend weight (0..1). */
  duckAmt?: number;
}

const _zsBodyQ = new THREE.Quaternion();
const _zsHipsQ = new THREE.Quaternion();
const _zsWorldHipsQ = new THREE.Quaternion();
const _zsWorldHipsInvQ = new THREE.Quaternion();
const _zsLegQ = new THREE.Quaternion();
const _zsShinQ = new THREE.Quaternion();
const _zsFootQ = new THREE.Quaternion();
const _zsEul = new THREE.Euler();
const _zsEulOut = new THREE.Euler();
const _zsHipsPos = new THREE.Vector3();
const _zsSocket = new THREE.Vector3();
const _zsVRoot = new THREE.Vector3();
const _zsVHip = new THREE.Vector3();

function solveLegInHipsFrame(
  T: number,
  S: number,
  legRestX: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  footPitch: number,
  hipsWorldInRoot: THREE.Vector3,
  worldHipsQ: THREE.Quaternion,
  worldHipsInvQ: THREE.Quaternion,
  outLeg: Vec3Tuple,
  outShin: Vec3Tuple,
  outFoot: Vec3Tuple,
) {
  _zsSocket.set(legRestX, 0, 0).applyQuaternion(worldHipsQ).add(hipsWorldInRoot);
  _zsVRoot.set(targetX, targetY, targetZ).sub(_zsSocket);
  _zsVHip.copy(_zsVRoot).applyQuaternion(worldHipsInvQ);

  const minL = Math.abs(T - S) + 1e-3;
  const maxL = T + S - 1e-4;
  const L = clamp(_zsVHip.length(), minL, maxL);
  const knee = Math.acos(clamp((L * L - T * T - S * S) / (2 * T * S), -1, 1));
  const roll = Math.atan2(_zsVHip.x, -_zsVHip.y);
  const swing = Math.atan2(-_zsVHip.z, Math.hypot(_zsVHip.x, _zsVHip.y))
    - Math.atan2(S * Math.sin(knee), T + S * Math.cos(knee));

  _zsLegQ.setFromEuler(_zsEul.set(swing, 0, roll, 'ZXY'));
  _zsEulOut.setFromQuaternion(_zsLegQ, 'XYZ');
  outLeg[0] = _zsEulOut.x;
  outLeg[1] = _zsEulOut.y;
  outLeg[2] = _zsEulOut.z;

  outShin[0] = knee;
  outShin[1] = 0;
  outShin[2] = 0;

  // Keep boot sole flush to world ground (or exact push-off pitch) compensating pelvis + thigh + shin!
  _zsShinQ.setFromEuler(_zsEul.set(knee, 0, 0, 'XYZ'));
  _zsFootQ.copy(worldHipsQ).multiply(_zsLegQ).multiply(_zsShinQ).invert();
  _zsFootQ.multiply(_zsLegQ.setFromEuler(_zsEul.set(footPitch, 0, 0, 'XYZ')));
  _zsEulOut.setFromQuaternion(_zsFootQ, 'XYZ');
  outFoot[0] = _zsEulOut.x;
  outFoot[1] = _zsEulOut.y;
  outFoot[2] = _zsEulOut.z;
}

/**
 * Analytical zero-slip high-speed sprint pose with exact 3D pelvis-compensated Foot IK & ballistic flight bound.
 * Guaranteed < 0.04 m/step stance-foot drift while supporting seamless upper-body weave/duck/slash overlays!
 */
export function sampleZeroSlipSprint(
  a: BattleActor,
  dist: number,
  speed: number,
  opts: ZeroSlipSprintOpts = {},
  out: CinePose = createZeroPose(),
): CinePose {
  const { H, T, S, ANK } = measureLegMetrics(a);
  const legRestX = Math.abs(a.bones.legL?.rest?.p.x ?? 0.14);

  const strideM = opts.strideM ?? 2.28;
  const duty = clamp(opts.duty ?? 0.31, 0.24, 0.44);
  const u = ((dist / strideM) % 1.0 + 1.0) % 1.0;

  // Half-cycle phase p in [0, 1): stance = [0, pStance], ballistic flight = (pStance, 1)
  const p = (u % 0.5) / 0.5;
  const pStance = duty * 2.0;
  const speedK = clamp01(speed / 5.5);

  let flightY = 0;
  let hipDropBase = 0.16;
  if (p <= pStance) {
    const st = p / pStance;
    // Strike (0.16) -> spring absorption mid-stance (0.215) -> upward toe-off extension (0.135)
    hipDropBase = 0.16 + 0.058 * Math.sin(st * Math.PI) - 0.025 * st;
    flightY = 0;
  } else {
    const fl = (p - pStance) / Math.max(1e-4, 1.0 - pStance);
    // Genuine ballistic airborne flight parabola carrying horizontal momentum cleanly between steps!
    flightY = Math.sin(fl * Math.PI) * 0.132 * speedK;
    hipDropBase = 0.135 + (0.16 - 0.135) * fl;
  }

  const weaveSign = opts.weaveSign ?? 0;
  const weaveAmt = clamp01(opts.weaveAmt ?? 0);
  const duckAmt = clamp01(opts.duckAmt ?? 0);
  const hipDropExtra = clamp((opts.hipDropExtra ?? 0) + weaveAmt * 0.04 + duckAmt * 0.14, 0, 0.22);
  const totalHipDrop = clamp(hipDropBase + hipDropExtra, 0.10, 0.36);

  const c = Math.cos(u * Math.PI * 2.0); // +1 at left strike, -1 at right strike
  const s = Math.sin(u * Math.PI * 2.0); // +1 during left mid-stance, -1 during right mid-stance

  const curvBank = clamp(-(opts.curv ?? 0) * speed * 0.024, -0.18, 0.18);
  const bankRoll = curvBank + weaveSign * weaveAmt * 0.26;
  const hipZ = 0.02 + duckAmt * 0.06;

  out.bodyPos[0] = weaveSign * weaveAmt * 0.12;
  out.bodyPos[1] = flightY;
  out.bodyPos[2] = 0;
  out.bodyRot[0] = duckAmt * 0.08;
  out.bodyRot[1] = weaveSign * weaveAmt * 0.12;
  out.bodyRot[2] = bankRoll;
  out.hipOff[0] = 0;
  out.hipOff[1] = -totalHipDrop;
  out.hipOff[2] = hipZ;
  out.yaw = Number.NaN;

  // Clear unused bones first
  for (const name of CINE_BONES) {
    out.rot[name][0] = 0;
    out.rot[name][1] = 0;
    out.rot[name][2] = 0;
  }

  // Athletic ninja sprint upper-body silhouette: rock-steady gaze, crisp pelvic-thoracic counter-twist, driving left arm, trailing blade!
  out.rot.hips[0] = 0.09 + duckAmt * 0.14;
  out.rot.hips[1] = -0.14 * c + weaveSign * weaveAmt * 0.24;
  out.rot.hips[2] = -0.028 * c + weaveSign * weaveAmt * 0.10;

  out.rot.spine[0] = 0.34 + duckAmt * 0.26;
  out.rot.spine[1] = 0.17 * c + weaveSign * weaveAmt * 0.34;
  out.rot.spine[2] = curvBank * 0.22 + weaveSign * weaveAmt * 0.10;

  out.rot.chest[0] = 0.14 + duckAmt * 0.16;
  out.rot.chest[1] = 0.14 * c + weaveSign * weaveAmt * 0.36;
  out.rot.chest[2] = weaveSign * weaveAmt * 0.06;

  out.rot.neck[0] = -0.24 - duckAmt * 0.18;
  out.rot.neck[1] = -0.06 * c - weaveSign * weaveAmt * 0.20;
  out.rot.neck[2] = 0;

  out.rot.head[0] = -0.22 - duckAmt * 0.16;
  out.rot.head[1] = -0.08 * c - weaveSign * weaveAmt * 0.32;
  out.rot.head[2] = -bankRoll * 0.45;

  // Left arm pumps crisply opposite left leg (c = +1 -> left foot forward -> left arm swings back; c = -1 -> left arm drives forward!)
  out.rot.armL[0] = 0.08 + 0.84 * c + weaveAmt * 0.28;
  out.rot.armL[1] = 0.16 + weaveSign * weaveAmt * 0.18;
  out.rot.armL[2] = 0.22 + weaveAmt * 0.24;
  out.rot.foreL[0] = -1.10 - 0.24 * Math.max(0, c) - 0.12 * Math.max(0, -s);

  // Right arm carries ring-pommel blade streamlined behind right flank
  out.rot.armR[0] = 0.88 - 0.26 * c + duckAmt * 0.18;
  out.rot.armR[1] = -0.20 - weaveSign * weaveAmt * 0.14;
  out.rot.armR[2] = -0.26 - weaveAmt * 0.14;
  out.rot.foreR[0] = -0.28 - 0.08 * Math.max(0, -c);

  out.bladeAim[0] = -0.94 - duckAmt * 0.14;
  out.bladeAim[1] = -0.22 - weaveSign * weaveAmt * 0.18;
  out.bladeAim[2] = 0.10 + weaveAmt * 0.08;
  out.bladeAimW = 1;

  // Compute exact world-aligned pelvis transform in actor-root space for exact 3D Foot IK
  _zsBodyQ.setFromEuler(_zsEul.set(out.bodyRot[0], out.bodyRot[1], out.bodyRot[2], 'XYZ'));
  _zsHipsQ.setFromEuler(_zsEul.set(out.rot.hips[0], out.rot.hips[1], out.rot.hips[2], 'XYZ'));
  _zsWorldHipsQ.copy(_zsBodyQ).multiply(_zsHipsQ);
  _zsWorldHipsInvQ.copy(_zsWorldHipsQ).invert();
  _zsHipsPos.set(out.hipOff[0], H + out.hipOff[1], out.hipOff[2]).applyQuaternion(_zsBodyQ);
  _zsHipsPos.x += out.bodyPos[0];
  _zsHipsPos.y += out.bodyPos[1];
  _zsHipsPos.z += out.bodyPos[2];

  const zStrike = 0.365;
  const zToeOff = zStrike - duty * strideM; // Exact ground sweep = duty * strideM!

  const solveSide = (side: 'L' | 'R', ul: number, sx: number) => {
    let ax: number, ay: number, az: number, pitch: number;
    if (ul <= duty) {
      // STANCE: boot is strictly world-pinned to ground (d(az)/dt = -speed -> 0.00 m/s foot slip!)
      const st = ul / duty;
      az = zStrike - ul * strideM;
      const heelRoll = st > 0.72 ? smoothstep((st - 0.72) / 0.28) : 0;
      ay = ANK + heelRoll * 0.026;
      ax = sx * Math.max(0.085, legRestX * 0.85);
      pitch = heelRoll * 0.38;
    } else {
      // SWING: crisp high-knee sprinter recovery + ground-speed-matched paw-back pre-strike!
      const sw = (ul - duty) / (1.0 - duty);
      const lift = 0.026 * (1 - sw) * (1 - sw) + 0.32 * Math.sin(sw * Math.PI) ** 1.25 * speedK;
      if (sw < 0.20) {
        const k = smoothstep(sw / 0.20);
        az = zToeOff + (-0.415 - zToeOff) * k; // crisp rear heel kick
      } else if (sw < 0.76) {
        const k = smoothstep((sw - 0.20) / 0.56);
        az = -0.415 + (0.455 - (-0.415)) * k; // explosive high-knee forward whip
      } else {
        // Active paw-back accelerating backward to match ground speed right as boot touches stone!
        const k = (sw - 0.76) / 0.24;
        az = 0.455 + (zStrike - 0.455) * (k * k);
      }
      ay = ANK + lift + flightY * 0.55;
      ax = sx * legRestX;
      pitch = 0.38 * (1 - sw) * (1 - sw) - 0.14 * Math.sin(sw * Math.PI);
    }
    solveLegInHipsFrame(
      T, S, sx * legRestX,
      ax, ay, az, pitch,
      _zsHipsPos, _zsWorldHipsQ, _zsWorldHipsInvQ,
      out.rot[side === 'L' ? 'legL' : 'legR'],
      out.rot[side === 'L' ? 'shinL' : 'shinR'],
      out.rot[side === 'L' ? 'footL' : 'footR'],
    );
  };

  solveSide('L', u, +1);
  solveSide('R', (u + 0.5) % 1.0, -1);

  return out;
}

/**
 * Layer an explosive running horizontal katana cleave ON TOP OF an already-solved zero-slip sprint pose!
 * Keeps hips, bodyPos, and both world-locked running legs 100% untouched so boots NEVER glide during Beat 2 SLASH!
 */
export function overlayRunningSlash(pose: CinePose, uRaw: number) {
  const u = clamp01(uRaw);
  // Envelope fades cleanly in & out so transitions into/out of sprint are seamless
  const env = Math.min(smoothstep(u / 0.14), 1.0 - smoothstep((u - 0.78) / 0.22));
  if (env <= 0.001) return;

  let spineY: number, chestY: number, headY: number;
  let armL: Vec3Tuple, foreLx: number, armR: Vec3Tuple, foreRx: number, blade: Vec3Tuple;

  if (u < 0.26) {
    // Coil blade tightly across left-front chest locking eyes on incoming 7-needle fan!
    const k = smoothstep(u / 0.26);
    spineY = 0.46 * k; chestY = 0.54 * k; headY = -0.36 * k;
    armL = [-0.46, 0.48, 0.42]; foreLx = -0.98;
    armR = [-0.44, 0.80, -0.26]; foreRx = -0.84;
    blade = [0.10, 1.42, -0.22];
  } else if (u < 0.48) {
    // Explosive horizontal cleavage right through the 7-needle plane at chest height!
    const k = smoothstep((u - 0.26) / 0.22);
    spineY = 0.46 + (-0.42 - 0.46) * k;
    chestY = 0.54 + (-0.52 - 0.54) * k;
    headY = -0.36 + (0.20 - (-0.36)) * k;
    armL = [-0.46 + 1.02 * k, 0.48 - 0.76 * k, 0.42 + 0.16 * k]; foreLx = -0.98 + 0.30 * k;
    armR = [-0.44 - 0.34 * k, 0.80 - 1.46 * k, -0.26 - 0.28 * k]; foreRx = -0.84 + 0.60 * k;
    blade = [0.10 - 0.04 * k, 1.42 - 2.30 * k, -0.22 + 0.42 * k];
  } else {
    // Wide sweeping follow-through across right hip tapering smoothly back into trailing sprint grip!
    const k = smoothstep((u - 0.48) / 0.52);
    spineY = -0.42 + (-0.12 - (-0.42)) * k;
    chestY = -0.52 + (-0.16 - (-0.52)) * k;
    headY = 0.20 * (1 - k);
    armL = [0.56 - 0.84 * k, -0.28 + 0.44 * k, 0.58 - 0.32 * k]; foreLx = -0.68 - 0.38 * k;
    armR = [-0.78 + 1.56 * k, -0.66 + 0.46 * k, -0.54 + 0.28 * k]; foreRx = -0.24 - 0.04 * k;
    blade = [0.06 - 0.98 * k, -0.88 + 0.66 * k, 0.20 - 0.10 * k];
  }

  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  pose.rot.spine[1] = mix(pose.rot.spine[1], spineY, env);
  pose.rot.chest[1] = mix(pose.rot.chest[1], chestY, env);
  pose.rot.head[1] = mix(pose.rot.head[1], headY, env);
  for (let i = 0; i < 3; i++) {
    pose.rot.armL[i] = mix(pose.rot.armL[i], armL[i], env);
    pose.rot.armR[i] = mix(pose.rot.armR[i], armR[i], env);
    pose.bladeAim[i] = mix(pose.bladeAim[i], blade[i], env);
  }
  pose.rot.foreL[0] = mix(pose.rot.foreL[0], foreLx, env);
  pose.rot.foreR[0] = mix(pose.rot.foreR[0], foreRx, env);
  pose.bladeAimW = 1;
}

/** Layer a brief upper-body graze/hurt flinch ON TOP OF zero-slip running legs (never freezes feet on QTE miss!). */
export function overlayRunningHurt(pose: CinePose, uRaw: number) {
  const u = clamp01(uRaw);
  const k = Math.sin(u * Math.PI);
  if (k <= 0.001) return;
  pose.rot.spine[0] -= 0.42 * k;
  pose.rot.chest[0] -= 0.34 * k;
  pose.rot.spine[2] -= 0.16 * k;
  pose.rot.head[0] -= 0.18 * k;
  pose.rot.armL[0] -= 0.55 * k;
  pose.rot.armL[2] += 0.38 * k;
  pose.rot.armR[2] -= 0.26 * k;
}
