// Reusable One-Take Cinematic Camera & Lens Trajectory Player ("一镜到底镜头轨迹")
// Standalone, room-agnostic module: zero dependency on bosses, setpieces, or specific maps.
// Any room can pass a list of keyframes (time, base, look, fov, optional CineLens parameters)
// and play a smooth C1-continuous Catmull-Rom / cubic Hermite trajectory synced on a single clock
// with CineLens optics, skippable, easing cleanly back into the live battle camera with all lens params zeroed.
import * as THREE from 'three';
import { CINE_LENS, CINE_DEFAULTS, type CineLensParams } from '../look/cineLens';
import { holdCineUi } from './cineUiHold';

export interface CineShotPose {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

export type Vec3Spec =
  | THREE.Vector3
  | readonly [number, number, number]
  | (() => THREE.Vector3 | readonly [number, number, number])
  | 'normal'
  | 'start';
export type FovSpec = number | 'normal' | 'start';

export interface FocusBoxSpec {
  min: readonly [number, number, number];
  max: readonly [number, number, number];
  /** Relative padding added before near and after far (default 0.10 = 10% margin on each side). */
  margin?: number;
}

export interface CineLensKey {
  /** Static focus distance (metres). Ignored when focusBox or focusTarget is provided. */
  focusDist?: number;
  /** Optional dynamic world-space focus target (follows moving characters/props automatically!). */
  focusTarget?: () => THREE.Vector3 | null;
  /** Explicit crisp focus band [focusNear, focusFar] in metres (zero blur on the entire subject span!). */
  focusNear?: number;
  focusFar?: number;
  /** Dynamic world-space subject bounding box projected along camera view each frame -> automatic [focusNear, focusFar] with margin! */
  focusBox?: () => FocusBoxSpec | null;
  aperture?: number;
  focusRange?: number;
  maxBlur?: number;
  bokehShape?: number;
  bokehRim?: number;
  bokehHighlight?: number;
  nearBoost?: number;
  /** Per-shot background blur multiplier (0 = crisp vista, 0.3 = light-medium, 1 = full). */
  bgScale?: number;
  halation?: number;
  halationThreshold?: number;
  anamorphic?: number;
  anamorphicY?: number;
  exposure?: number;
  heatHaze?: number;
  speedBlur?: number;
  speedCenterX?: number;
  speedCenterY?: number;
  grain?: number;
  vignette?: number;
  chroma?: number;
  letterbox?: number;
}

export interface CineShotKnot {
  /** Timestamp in seconds (monotonically increasing). */
  t: number;
  /** Camera position in world space, 'start' (camera at shot start), or 'normal' (live battle camera). */
  base: Vec3Spec;
  /** Camera look-at target in world space, 'start', or 'normal'. */
  look: Vec3Spec;
  /** Vertical field of view (degrees), 'start', or 'normal'. */
  fov: FovSpec;
  /** Zero velocity tangent on arrival/departure (ideal for hero holds and endpoints). */
  hold?: boolean;
  /** Start a new hard-cut camera shot at this timestamp (zero interpolation bleed from previous shot). */
  cut?: boolean;
  /** Optional CineLens optical parameters at this keyframe (smoothly interpolated on the same clock!). */
  lens?: CineLensKey;
}

/** Transient burst events synchronized on the exact same clock as the camera spline (works seamlessly with time scrubbing!). */
export type CineShotImpulse =
  | {
      kind: 'shockwave';
      at: number;
      dur: number;
      x: number;
      y: number;
      r0?: number;
      r1?: number;
      width?: number;
      amp: number;
    }
  | {
      kind: 'flare';
      at: number;
      dur: number;
      anamorphic?: number;
      anamorphicY?: number;
      halationBoost?: number;
      chroma?: number;
    }
  | {
      kind: 'exposure';
      at: number;
      dur: number;
      /** Target exposure multiplier at peak/dip (e.g. 0.52 for post-flash iris dip, 1.35 for breakout overexposure). */
      target: number;
      /** Fraction of dur spent attacking into target (default 0.16); remainder recovers smoothly back to 1.0. */
      attack?: number;
    };

export interface CineShotOptions {
  /** Transient optical impulses (shockwaves, 1-2 frame anamorphic flares, post-flash exposure dips). */
  impulses?: CineShotImpulse[];
  /** Minimum elapsed seconds before skip input is accepted (default 0.35). */
  skipAfter?: number;
  /** Whether to drive CINE_LENS automatically (default true whenever any knot has `lens` or `impulses`). */
  driveLens?: boolean;
  /** Callback fired once when the shot finishes naturally or is skipped. */
  onFinish?: (skipped: boolean) => void;
  /** Hide combat overlays (barks, enemy HP bars, damage numbers, occlusion outlines, skill bar) while the shot plays (default true). */
  holdUi?: boolean;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};

function resolveVec3(spec: Vec3Spec, start: THREE.Vector3, normal: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  if (spec === 'start') return out.copy(start);
  if (spec === 'normal') return out.copy(normal);
  if (typeof spec === 'function') {
    const v = spec();
    if (v instanceof THREE.Vector3) return out.copy(v);
    return out.set(v[0], v[1], v[2]);
  }
  if (spec instanceof THREE.Vector3) return out.copy(spec);
  return out.set(spec[0], spec[1], spec[2]);
}

function resolveFov(spec: FovSpec, startFov: number, normalFov: number): number {
  if (spec === 'start') return startFov;
  if (spec === 'normal') return normalFov;
  return spec;
}

/** Find the inclusive knot range [segStart, segEnd] belonging to the active shot segment at timestamp `t`. */
export function findCineShotSegment(knots: readonly CineShotKnot[], t: number): { start: number; end: number } {
  const n = knots.length;
  if (n === 0) return { start: 0, end: -1 };
  let segStart = 0;
  for (let i = 1; i < n; i++) {
    if (knots[i].cut && t >= knots[i].t - 1e-5) segStart = i;
  }
  let segEnd = n - 1;
  for (let i = segStart + 1; i < n; i++) {
    if (knots[i].cut) {
      segEnd = i - 1;
      break;
    }
  }
  return { start: segStart, end: segEnd };
}

interface ResolvedKnot {
  t: number;
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  hold: boolean;
}

/**
 * Evaluate a C1-continuous, monotone-safe Catmull-Rom / cubic Hermite camera spline across uneven keyframes.
 * Guarantees smooth position, look-target, and FOV velocity with zero hard cuts, zero roll, and zero overshoot at holds.
 */
export function sampleCineSpline(
  knots: readonly CineShotKnot[],
  t: number,
  startCam: CineShotPose,
  normalCam: CineShotPose,
): CineShotPose {
  const nTotal = knots.length;
  if (nTotal === 0) {
    return { base: normalCam.base.clone(), look: normalCam.look.clone(), fov: normalCam.fov };
  }
  const { start: segStart, end: segEnd } = findCineShotSegment(knots, t);
  const n = segEnd - segStart + 1;
  const rk: ResolvedKnot[] = new Array(n);
  for (let j = 0; j < n; j++) {
    const k = knots[segStart + j];
    rk[j] = {
      t: k.t,
      base: resolveVec3(k.base, startCam.base, normalCam.base, new THREE.Vector3()),
      look: resolveVec3(k.look, startCam.look, normalCam.look, new THREE.Vector3()),
      fov: resolveFov(k.fov, startCam.fov, normalCam.fov),
      hold: !!k.hold,
    };
  }
  if (n === 1 || t <= rk[0].t) return { base: rk[0].base.clone(), look: rk[0].look.clone(), fov: rk[0].fov };
  if (t >= rk[n - 1].t) return { base: rk[n - 1].base.clone(), look: rk[n - 1].look.clone(), fov: rk[n - 1].fov };

  let i = 0;
  while (i < n - 2 && t > rk[i + 1].t) i++;
  const k0 = rk[i];
  const k1 = rk[i + 1];
  const dt = Math.max(1e-5, k1.t - k0.t);
  const u = clamp01((t - k0.t) / dt);

  const slope1 = (idx: number, get: (k: ResolvedKnot) => number): number => {
    if (idx <= 0 || idx >= n - 1 || rk[idx].hold) return 0;
    const prev = rk[idx - 1];
    const curr = rk[idx];
    const next = rk[idx + 1];
    const sL = (get(curr) - get(prev)) / Math.max(1e-5, curr.t - prev.t);
    const sR = (get(next) - get(curr)) / Math.max(1e-5, next.t - curr.t);
    if (sL * sR <= 0) return 0;
    return (get(next) - get(prev)) / Math.max(1e-5, next.t - prev.t);
  };

  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;

  const evalScalar = (get: (k: ResolvedKnot) => number) => {
    const p0 = get(k0);
    const p1 = get(k1);
    const m0 = slope1(i, get);
    const m1 = slope1(i + 1, get);
    return h00 * p0 + h10 * m0 * dt + h01 * p1 + h11 * m1 * dt;
  };

  return {
    base: new THREE.Vector3(
      evalScalar(k => k.base.x),
      evalScalar(k => k.base.y),
      evalScalar(k => k.base.z),
    ),
    look: new THREE.Vector3(
      evalScalar(k => k.look.x),
      evalScalar(k => k.look.y),
      evalScalar(k => k.look.z),
    ),
    fov: evalScalar(k => k.fov),
  };
}

const NUMERIC_LENS_KEYS: ReadonlyArray<Exclude<keyof CineLensKey, 'focusTarget' | 'focusBox'>> = [
  'focusDist',
  'focusNear',
  'focusFar',
  'aperture',
  'focusRange',
  'maxBlur',
  'bokehShape',
  'bokehRim',
  'bokehHighlight',
  'nearBoost',
  'bgScale',
  'halation',
  'halationThreshold',
  'anamorphic',
  'anamorphicY',
  'exposure',
  'heatHaze',
  'speedBlur',
  'speedCenterX',
  'speedCenterY',
  'grain',
  'vignette',
  'chroma',
  'letterbox',
];

const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();

function targetDistAlongView(target: THREE.Vector3, camPos: THREE.Vector3, camLook: THREE.Vector3): number {
  _fwd.subVectors(camLook, camPos);
  const len = _fwd.length();
  if (len < 1e-4) return Math.max(1, camPos.distanceTo(target));
  _fwd.multiplyScalar(1 / len);
  _to.subVectors(target, camPos);
  return Math.max(0.8, _to.dot(_fwd));
}

function boxRangeAlongView(box: FocusBoxSpec, camPos: THREE.Vector3, camLook: THREE.Vector3): { near: number; far: number } {
  _fwd.subVectors(camLook, camPos);
  const len = _fwd.length();
  if (len < 1e-4) _fwd.set(0, 0, -1);
  else _fwd.multiplyScalar(1 / len);
  let dMin = Infinity;
  let dMax = -Infinity;
  const xs = [box.min[0], box.max[0]];
  const ys = [box.min[1], box.max[1]];
  const zs = [box.min[2], box.max[2]];
  for (let ix = 0; ix < 2; ix++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let iz = 0; iz < 2; iz++) {
        const proj = (xs[ix] - camPos.x) * _fwd.x + (ys[iy] - camPos.y) * _fwd.y + (zs[iz] - camPos.z) * _fwd.z;
        if (proj < dMin) dMin = proj;
        if (proj > dMax) dMax = proj;
      }
    }
  }
  const span = Math.max(2.0, dMax - dMin);
  const margin = box.margin ?? 0.10;
  const pad = Math.max(1.2, span * margin);
  const near = Math.max(0.8, dMin - pad);
  const far = Math.max(near + 1.5, dMax + pad);
  return { near, far };
}

/**
 * Evaluate CineLens parameters + impulses at timestamp `t` along the shot timeline.
 * Smoothly interpolates every lens channel across keyframes and composites deterministic impulses.
 */
export function evalCineLensTimeline(
  knots: readonly CineShotKnot[],
  impulses: readonly CineShotImpulse[],
  t: number,
  cam: CineShotPose,
): Partial<CineLensParams> {
  const out: Partial<CineLensParams> = {
    enabled: true,
    focusDist: CINE_DEFAULTS.focusDist,
    focusNear: CINE_DEFAULTS.focusNear,
    focusFar: CINE_DEFAULTS.focusFar,
    aperture: 0,
    focusRange: CINE_DEFAULTS.focusRange,
    maxBlur: CINE_DEFAULTS.maxBlur,
    bokehShape: CINE_DEFAULTS.bokehShape,
    bokehRim: CINE_DEFAULTS.bokehRim,
    bokehHighlight: CINE_DEFAULTS.bokehHighlight,
    nearBoost: CINE_DEFAULTS.nearBoost,
    bgScale: CINE_DEFAULTS.bgScale,
    halation: 0,
    halationThreshold: CINE_DEFAULTS.halationThreshold,
    anamorphic: 0,
    anamorphicY: -1,
    exposure: 1.0,
    heatHaze: 0,
    shockX: 0.5,
    shockY: 0.5,
    shockRadius: 0,
    shockWidth: 0.085,
    shockAmp: 0,
    speedBlur: 0,
    speedCenterX: 0.48,
    speedCenterY: 0.55,
    grain: 0,
    vignette: 0,
    chroma: 0,
    letterbox: 0,
  };

  // Interpolate each lens numeric channel across knots in the active shot segment (hard cuts snap lens settings cleanly!)
  const { start: segStart, end: segEnd } = findCineShotSegment(knots, t);
  for (const key of NUMERIC_LENS_KEYS) {
    let prevT = -Infinity;
    let prevV: number | null = null;
    let nextT = Infinity;
    let nextV: number | null = null;

    for (let i = segStart; i <= segEnd; i++) {
      const k = knots[i];
      const lk = k.lens;
      if (!lk) continue;
      let val: number | undefined;
      if (key === 'focusNear' && lk.focusBox) {
        const bx = lk.focusBox();
        val = bx ? boxRangeAlongView(bx, cam.base, cam.look).near : lk.focusNear;
      } else if (key === 'focusFar' && lk.focusBox) {
        const bx = lk.focusBox();
        val = bx ? boxRangeAlongView(bx, cam.base, cam.look).far : lk.focusFar;
      } else if (key === 'focusDist' && lk.focusTarget) {
        const pt = lk.focusTarget();
        val = pt ? targetDistAlongView(pt, cam.base, cam.look) : lk.focusDist;
      } else {
        val = lk[key];
      }
      if (val === undefined) continue;
      if (k.t <= t) {
        prevT = k.t;
        prevV = val;
      }
      if (k.t >= t && nextV === null) {
        nextT = k.t;
        nextV = val;
      }
    }

    // Fallback to most recent earlier segment value if this cut segment didn't re-specify a channel (e.g. letterbox, grain)
    if (prevV === null && nextV === null) {
      for (let i = segStart - 1; i >= 0; i--) {
        const lk = knots[i].lens;
        if (!lk) continue;
        let val: number | undefined;
        if (key === 'focusNear' && lk.focusBox) {
          const bx = lk.focusBox();
          val = bx ? boxRangeAlongView(bx, cam.base, cam.look).near : lk.focusNear;
        } else if (key === 'focusFar' && lk.focusBox) {
          const bx = lk.focusBox();
          val = bx ? boxRangeAlongView(bx, cam.base, cam.look).far : lk.focusFar;
        } else if (key === 'focusDist' && lk.focusTarget) {
          const pt = lk.focusTarget();
          val = pt ? targetDistAlongView(pt, cam.base, cam.look) : lk.focusDist;
        } else {
          val = lk[key];
        }
        if (val !== undefined) {
          prevV = val;
          break;
        }
      }
    }

    if (prevV !== null && nextV !== null) {
      if (nextT <= prevT + 1e-5) {
        out[key] = prevV;
      } else {
        const u = smoothstep((t - prevT) / (nextT - prevT));
        out[key] = prevV + (nextV - prevV) * u;
      }
    } else if (prevV !== null) {
      out[key] = prevV;
    } else if (nextV !== null) {
      out[key] = nextV;
    }
  }

  // Evaluate deterministic impulses at `t` (works identically during real-time playback AND time scrubbing!)
  for (let i = 0; i < impulses.length; i++) {
    const imp = impulses[i];
    if (t < imp.at || t > imp.at + imp.dur) continue;
    const u = clamp01((t - imp.at) / Math.max(1e-4, imp.dur));

    if (imp.kind === 'shockwave') {
      const r0 = imp.r0 ?? 0.04;
      const r1 = imp.r1 ?? 1.05;
      const env = Math.sin(u * Math.PI) * (1 - u * 0.45);
      out.shockX = imp.x;
      out.shockY = imp.y;
      out.shockRadius = r0 + (r1 - r0) * Math.pow(u, 0.78);
      out.shockWidth = imp.width ?? 0.085;
      out.shockAmp = imp.amp * env;
    } else if (imp.kind === 'flare') {
      // Sharp 1-2 frame peak -> crisp exponential release
      const env = u < 0.22 ? smoothstep(u / 0.22) : Math.pow(1 - (u - 0.22) / 0.78, 1.8);
      if (imp.anamorphic) {
        out.anamorphic = Math.max(out.anamorphic ?? 0, imp.anamorphic * env);
        if (imp.anamorphicY != null) out.anamorphicY = imp.anamorphicY;
      }
      if (imp.halationBoost) {
        out.halation = (out.halation ?? 0) + imp.halationBoost * env;
      }
      if (imp.chroma) {
        // Chromatic aberration is strictly 1-2 frames sharp pulse!
        const caEnv = u < 0.35 ? 1.0 : Math.max(0, 1 - (u - 0.35) / 0.28);
        out.chroma = Math.max(out.chroma ?? 0, imp.chroma * caEnv);
      }
    } else if (imp.kind === 'exposure') {
      const atk = Math.max(0.05, Math.min(0.85, imp.attack ?? 0.16));
      const k = u < atk ? smoothstep(u / atk) : 1 - smoothstep((u - atk) / (1 - atk));
      const mul = 1 + (imp.target - 1) * k;
      out.exposure = (out.exposure ?? 1.0) * mul;
    }
  }

  return out;
}

/**
 * Reusable one-take cinematic shot player.
 * Example (room first-entry establishing shot easing into battle camera):
 *   const shot = new CineShotPlayer();
 *   shot.start([
 *     { t: 0.0, base: [0, 3.2, 24], look: [0, 4.5, -18], fov: 36, hold: true, lens: { focusDist: 28, aperture: 0.75, grain: 0.22, vignette: 0.2, letterbox: 1 } },
 *     { t: 1.8, base: [0, 5.0, 22], look: [0, 3.5, -12], fov: 38, lens: { focusDist: 22, aperture: 0.65, letterbox: 1 } },
 *     { t: 3.0, base: 'normal',     look: 'normal',      fov: 'normal', hold: true, lens: { aperture: 0, grain: 0, vignette: 0, letterbox: 0 } },
 *   ]);
 */
export class CineShotPlayer {
  active = false;
  t = 0;
  duration = 0;

  private knots: CineShotKnot[] = [];
  private impulses: CineShotImpulse[] = [];
  private startCam: CineShotPose | null = null;
  private lastNormal: CineShotPose | null = null;
  private skipAfter = 0.35;
  private driveLens = false;
  private onFinish: ((skipped: boolean) => void) | null = null;
  private lastSegStart = -1;
  private releaseUi: (() => void) | null = null;

  start(knots: CineShotKnot[], opts: CineShotOptions = {}) {
    this.knots = knots;
    this.impulses = opts.impulses ?? [];
    this.skipAfter = opts.skipAfter ?? 0.35;
    this.onFinish = opts.onFinish ?? null;
    this.duration = knots.length ? knots[knots.length - 1].t : 0;
    this.driveLens = opts.driveLens ?? (knots.some(k => !!k.lens) || this.impulses.length > 0);
    this.startCam = null;
    this.lastSegStart = -1;
    this.t = 0;
    this.active = this.duration > 0;
    this.releaseUi?.();
    this.releaseUi = this.active && (opts.holdUi ?? true) ? holdCineUi() : null;
    if (!this.active && this.driveLens) CINE_LENS.reset();
  }

  /** Returns true once whenever the shot clock crosses into a new `cut: true` segment so the host camera snaps cleanly. */
  pollCut(): boolean {
    if (!this.active || !this.knots.length) return false;
    const seg = findCineShotSegment(this.knots, this.t).start;
    if (seg !== this.lastSegStart) {
      const prev = this.lastSegStart;
      this.lastSegStart = seg;
      return prev >= 0 || !!this.knots[seg]?.cut;
    }
    return false;
  }

  /** Append a runtime optical impulse (e.g. Beat-4 QTE climax anamorphic flare) on the active shot clock. */
  addImpulse(imp: CineShotImpulse) {
    if (!this.active) return;
    this.impulses = [...this.impulses, imp];
    this.driveLens = true;
  }

  /** Advance the trajectory clock; returns true while still active. */
  update(dt: number, skipPressed = false): boolean {
    if (!this.active) return false;
    if (skipPressed && this.t >= this.skipAfter) {
      this.skip();
      return false;
    }
    this.t += dt;
    if (this.t >= this.duration) {
      this.finish(false);
      return false;
    }
    return true;
  }

  /** Scrub/pin the shot clock to an exact timestamp (for QA captures or setpiece sync). */
  setTime(t: number) {
    this.t = Math.max(0, Math.min(this.duration, t));
  }

  /** Immediately skip the shot and restore CineLens cleanly to zero. */
  skip() {
    if (!this.active) return;
    this.finish(true);
  }

  /** Stop without firing onFinish (e.g. during dispose / room exit). */
  stop() {
    this.active = false;
    this.onFinish = null;
    this.releaseUi?.(); this.releaseUi = null;
    if (this.driveLens) CINE_LENS.reset();
  }

  private finish(skipped: boolean) {
    this.active = false;
    this.releaseUi?.(); this.releaseUi = null;
    if (this.driveLens) CINE_LENS.reset();
    const cb = this.onFinish;
    this.onFinish = null;
    cb?.(skipped);
  }

  /**
   * Sample the current camera pose and push synchronized CineLens parameters for this frame.
   * Pass `postOffset` to layer subtle speed vibration or brake overshoot cleanly on top.
   */
  camPose(normal: CineShotPose, postOffset?: (cam: CineShotPose, t: number) => void): CineShotPose | null {
    if (!this.active) return null;
    if (!this.startCam) {
      this.startCam = { base: normal.base.clone(), look: normal.look.clone(), fov: normal.fov };
    }
    this.lastNormal = normal;
    const cam = sampleCineSpline(this.knots, this.t, this.startCam, normal);
    postOffset?.(cam, this.t);

    if (this.driveLens) {
      const lensPatch = evalCineLensTimeline(this.knots, this.impulses, this.t, cam);
      // Guarantee all lens params reach zero cleanly right at the end of push-back
      if (this.t >= this.duration - 0.015) {
        CINE_LENS.reset();
      } else {
        CINE_LENS.apply(lensPatch);
      }
    }
    return cam;
  }

  /** Sync CineLens using the latest camera pose (useful when scrubbing without waiting for camPose). */
  syncLensNow() {
    if (!this.active || !this.driveLens || !this.lastNormal) return;
    const start = this.startCam ?? this.lastNormal;
    const cam = sampleCineSpline(this.knots, this.t, start, this.lastNormal);
    if (this.t >= this.duration - 0.015) CINE_LENS.reset();
    else CINE_LENS.apply(evalCineLensTimeline(this.knots, this.impulses, this.t, cam));
  }
}
