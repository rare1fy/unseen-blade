// A19 大招收招定格（12-05；用户：「大招后的ending pose要更明显更自然，更帅，现在让人注意不到」「主角ending pose我现在也不是满意状态的，
// 很敷衍其实」）。四把刀各自的收招——不是同一个姿势换把刀：
//   寒山旧刀「不见刀」    血振甩出一条大斜线 → 刀背搭上左胯、左手引着缓缓送入 → 「咔」胯一沉、帽檐一压 → 手不离柄，侧头听
//   惊雷陌刀「天雷裂岳」  从裂开的地里把刀拔出来（身子反着压住它的分量）→ 拖过身侧、借腰一悠 → 横担在双肩后，最后一道雷落下时膝一沉
//   霜鳞短刃「千霜影杀」  反手转刀，落地成仆步 → 空着的手两指并在脸侧 → 手指一弹冰才碎 → 起身，短刃收到腰后
//   无锋断刃「听声·一念斩」一字斩的低弓步，长长的静 → 不回头，慢慢起身，反手立刀归鞘 → 「咔」身后才炸 → 抬头，吐一口气
// 她是瞎子：每一把的残心都不是「看」，是「听」——定住以后头微侧，一只耳朵朝着身后，听还有没有人喘气；最后才松下来。
//
// How it is built:
//  · The poses run on show.ts's closing clock — real seconds that hit-stop freezes (Action.data.t) — so the click / the landing and
//    the frame that shows it are the same instant (the action's own game-time clock fell behind under hit-stop and slow motion).
//  · Each blade is a handful of key poses on that clock. A key says where the body is AND where the hands are: the sword hand's
//    grip point, the free hand's, each with the way its elbow points; a two-bone reach puts them there (so the hand on the hilt,
//    the hand on the blade's back, the arm over the blade are exact, not angles that happen to land near). Between keys the body
//    moves as a wave — hips first, chest after, the hands last, the blade a beat behind them — never one even interpolation.
//  · Every stance is solved from the hip height, so both soles stay on the ground through the weight shifts; a heel can lift, the
//    toes turn out.
//  · On top: the sink of the click, the breath in the hold, the listening head.
import * as THREE from 'three';
import type { Bone } from '../actors/rig';
import { wrist } from '../bestiary/heroPose';
import { mix, type Pose } from '../kyoto/ninja_pose';

const TAU = Math.PI * 2;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export type UltBlade = 'hanshan' | 'thunder' | 'frost' | 'blunt';
/** the closing clock's marks (s). click = the pay-off: the blade home / on the shoulders / the fingers' snap */
export const ULT_END = {
  /** whip = the blade starts down from over her left shoulder; click = the chiburi's stop — the pay-off; graze = tip brushes
   *  the dirt behind her right heel as the blade settles; hold = time on the settled relaxed pose; after the hold the blade goes
   *  to the left hip (tuck = it is there: the game's own sheathed stance) */
  hanshan: { whip: 0.50, click: 0.62, graze: 0.56, hold: 1.32, tuckA: 0.18, tuck: 0.46 },
  /** brace = leaning back against it; tear = the blade comes out of the ground; drag = low round her side; click = down on both shoulders */
  thunder: { brace: 0.28, tear: 0.46, drag: 0.72, heave: 0.96, click: 1.12, tuck: 0.44 },
  /** land = the soles/knee touch; poise = sword-finger raised by cheek; click = the snap; twirl = short blade spins behind waist; poster = stays half-kneeling, hand on knee */
  frost: { land: 0.16, poise: 0.46, click: 0.72, twirl: 0.32, poster: 0.62, tuck: 0.44 },
  /** still = the long quiet in the side-profile horizontal lunge; click = delayed crimson burst while frozen; gather = draws back foot & blade along the line; poster = calm side-profile 藏锋 stance, head bowed, exhale */
  blunt: { still: 0.96, click: 0.96, gather: 0.42, poster: 0.82, hold: 1.38 },
  /** after the click: the shot stays on her (`hold`; nothing is read for `lock`). The click is the lowest point of it all; `up0`
   *  later she comes up, slowly (`rise`), into a loose stand and only then turns an ear to what is behind her — low → upright is
   *  the breath that says it is over. Then the camera goes home, she stays as she is a little (`linger`) and goes back to the idle
   *  (`back`). From `lock` on anything pressed ends it. (On the closing clock, which the click's own hit-stop — `stop` real
   *  seconds — holds still: lock ≈ 0.45 s, hold ≈ 1.15 s of real time.) */
  stop: 0.15, lock: 0.30, hold: 1.0, up0: 0.10, rise: 0.50, linger: 0.55, back: 0.40,
};
export const ultEndHold = (w: UltBlade) => (w === 'blunt' ? ULT_END.blunt.hold : w === 'hanshan' ? ULT_END.hanshan.hold : ULT_END.hold);
export const ultEndLen = (w: UltBlade) => ULT_END[w].click + ultEndHold(w) + ULT_END.linger + ULT_END.back;

type V3T = [number, number, number];
/** the hands' frames: 0 her root (x left, y up, z ahead; m), 1 the hips, 2 the chest, 3 on the blade ([across, off its back, along
 *  from the grip]), 4 (sword hand only) on the blade's own line through the free hand: [how far the grip is from it, 0, 0] */
type Frame = 0 | 1 | 2 | 3 | 4 | 5;
/** what a closing pose adds past the shared pose table */
export interface UltX {
  /** how much of all this is on (the blend to and from the idle) */
  w: number;
  /** the head on its own joint: nod (+ down), turn (+ to her left), cant (+ toward her right shoulder) */
  hdx: number; hdy: number; hdz: number;
  /** toes out, heel up (toes down) */
  outL: number; outR: number; heelL: number; heelR: number;
  /** the root carried (m): up, ahead, to her left */
  up: number; fwd: number; side: number;
  /** the sword hand: two targets and the way between them (k), its elbow's direction */
  rA: V3T; rAf: Frame; rB: V3T; rBf: Frame; rk: number; rArc: V3T; rp: V3T; rw: number;
  /** the free hand */
  lA: V3T; lAf: Frame; lB: V3T; lBf: Frame; lk: number; lArc: V3T; lp: V3T; lw: number;
  /** the free hand turned on its forearm (rad): curl, twist */
  lhx: number; lhy: number;
  /** relaxed shoulder drop (m, downward >= 0) */
  shDropL: number; shDropR: number;
  /** hanshan v4: exact ZYX leg turnout + floor-snapped grounding (zero impact on other blades) */
  hsLegs: boolean;
}
export const ultX = (): UltX => ({
  w: 0, hdx: 0, hdy: 0, hdz: 0, outL: 0, outR: 0, heelL: 0, heelR: 0, up: 0, fwd: 0, side: 0,
  rA: [0, 0, 0], rAf: 0, rB: [0, 0, 0], rBf: 0, rk: 0, rArc: [0, 0, 0], rp: [-1, -0.5, -0.3], rw: 0,
  lA: [0, 0, 0], lAf: 0, lB: [0, 0, 0], lBf: 0, lk: 0, lArc: [0, 0, 0], lp: [1, -0.5, -0.3], lw: 0, lhx: 0, lhy: 0,
  shDropL: 0, shDropR: 0, hsLegs: false,
});
export function resetUltX(X: UltX) { Object.assign(X, ultX()); }

/** one key pose: the stance (solved), the body, the two hands, the blade */
interface Key {
  /** hips sink (m), thighs (− = ahead), splay, heel lift, toes out; raw knees skip the solving (in the air) */
  drop: number; tL: number; tR: number; pL?: number; pR?: number; heelL?: number; heelR?: number; outL?: number; outR?: number; kL?: number; kR?: number;
  px?: number; pz?: number; hx?: number; hy: number; hz?: number; sx: number; sy: number; sz?: number; cx?: number; nx: number; ny: number;
  hdx?: number; hdy?: number; hdz?: number; up?: number; fwd?: number; side?: number;
  /** sword hand: grip point, frame, elbow; the blade's elevation / yaw / roll in her frame */
  rg: V3T; rf: Frame; rp: V3T; eR: number; yR: number; rR: number;
  /** free hand (lw 0 = the arm by angles: aLx / aLz / fL) */
  lg: V3T; lf: Frame; lp: V3T; lw?: number; aLx?: number; aLz?: number; fL?: number; lhx?: number; lhy?: number;
  lift: number; flut: number;
}
type Ease = 'io' | 'in' | 'out' | 'ob' | 'whip' | 'lin' | 'hold';
/** a beat of the timeline: at `t` she is in `key`, having come by `ease`; arc = the sword hand's way there bulged (root frame, m) */
interface Beat { t: number; key: Key; ease: Ease; arc?: V3T; larc?: V3T }

function easeOf(e: Ease, x: number) {
  const t = clamp(x, 0, 1);
  switch (e) {
    case 'in': return t * t * (0.6 + 0.4 * t);
    case 'out': return 1 - (1 - t) ** 3;
    case 'ob': { const c1 = 1.55, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; }   // past it, then back
    case 'whip': return t < 0.45 ? 0.18 * (t / 0.45) ** 2 : 0.18 + 0.82 * (1 - (1 - (t - 0.45) / 0.55) ** 2.4) * (1 + 0.07 * Math.sin(Math.min(1, (t - 0.45) / 0.55) * Math.PI));
    case 'lin': return t;
    case 'hold': return t >= 1 ? 1 : 0;
    default: return t * t * (3 - 2 * t);
  }
}
/** where the timeline is at time t: between beats[i − 1] and beats[i], k of the way */
function at(beats: Beat[], t: number): { a: Beat; b: Beat; k: number } {
  if (t <= beats[0].t) return { a: beats[0], b: beats[0], k: 1 };
  for (let i = 1; i < beats.length; i++) {
    const b = beats[i];
    if (t <= b.t) { const a = beats[i - 1]; return { a, b, k: easeOf(b.ease, (t - a.t) / Math.max(1e-4, b.t - a.t)) }; }
  }
  const z = beats[beats.length - 1]; return { a: z, b: z, k: 1 };
}

interface LegLen { T: number; S: number }
const ANKLE_H = 0.14, TOE_R = 0.175;
/** the knee that keeps this leg's sole on the ground with the hips `drop` lower (heel up: the ankle rides higher) */
function knee(L: LegLen, drop: number, th: number, splay: number, heel: number) {
  const lift = heel > 0 ? ANKLE_H * (Math.cos(heel) - 1) + TOE_R * Math.sin(heel) : 0;
  const d = drop + lift - (L.T + L.S) * (1 - Math.cos(splay)) - L.T * (1 - Math.cos(th));
  return { k: Math.max(0.03, Math.acos(clamp(1 - d / L.S, -1, 1)) - th), lift };
}

/** the fine heroine's thigh / shin (m) — for laying out the keys' stances (the knees are solved again on the real model) */
const T0 = 0.35, S0 = 0.28;
/** the leading leg's thigh for hips `drop` lower with the shin `shin` off upright (the foot planted ahead, the knee over it) */
const lead = (drop: number, shin = 0.08) => -Math.acos(clamp(1 - (drop - S0 * (1 - Math.cos(shin))) / T0, -1, 1));
/** the trailing leg's thigh for hips `drop` lower with the knee kept `bend` (a long back leg); heel = its heel lift */
function trail(drop: number, bend = 0.2, heel = 0) {
  const need = drop + (heel > 0 ? ANKLE_H * (Math.cos(heel) - 1) + TOE_R * Math.sin(heel) : 0);
  let lo = 0, hi = 1.5;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (T0 * (1 - Math.cos(m)) + S0 * (1 - Math.cos(m + bend)) < need) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

const _keyOut = { drop: 0, tL: 0, tR: 0, pL: 0, pR: 0, heelL: 0, heelR: 0, outL: 0, outR: 0 };
const num = (v: number | undefined, d = 0) => v ?? d;
/** the key poses blended into a Pose + X. The body runs as a wave: the legs and hips a little ahead of the clock, the chest on
 *  it, the arms behind, the blade last (lag in seconds) */
function play(beats: Beat[], t: number, I: Pose, X: UltX, L: LegLen, lag = 1): Pose {
  const gL = at(beats, t + 0.035 * lag), gS = at(beats, t + 0.012 * lag), gA = at(beats, t - 0.018 * lag), gB = at(beats, t - 0.04 * lag);
  const f = (g: { a: Beat; b: Beat; k: number }, pick: (k: Key) => number | undefined, d = 0) => lerp(num(pick(g.a.key), d), num(pick(g.b.key), d), g.k);
  const o = _keyOut;
  o.drop = f(gL, k => k.drop); o.tL = f(gL, k => k.tL); o.tR = f(gL, k => k.tR); o.pL = f(gL, k => k.pL, 0.06); o.pR = f(gL, k => k.pR, -0.06);
  o.heelL = f(gL, k => k.heelL); o.heelR = f(gL, k => k.heelR); o.outL = f(gL, k => k.outL); o.outR = f(gL, k => k.outR);
  const kl = knee(L, o.drop, o.tL, o.pL, o.heelL), kr = knee(L, o.drop, o.tR, o.pR, o.heelR);
  const rawL = gL.a.key.kL != null || gL.b.key.kL != null, rawR = gL.a.key.kR != null || gL.b.key.kR != null;
  const kL = rawL ? lerp(gL.a.key.kL ?? kl.k, gL.b.key.kL ?? kl.k, gL.k) : kl.k, kR = rawR ? lerp(gL.a.key.kR ?? kr.k, gL.b.key.kR ?? kr.k, gL.k) : kr.k;
  const A: Partial<Pose> = {
    tL: o.tL, kL, pL: o.pL, tR: o.tR, kR, pR: o.pR,
    px: f(gL, k => k.px), pz: f(gL, k => k.pz), hx: f(gL, k => k.hx), hy: f(gL, k => k.hy), hz: f(gL, k => k.hz),
    sx: f(gS, k => k.sx), sy: f(gS, k => k.sy), sz: f(gS, k => k.sz), cx: f(gS, k => k.cx), nx: f(gS, k => k.nx), ny: f(gS, k => k.ny),
    eR: f(gB, k => k.eR), yR: f(gB, k => k.yR), rR: f(gB, k => k.rR), eL: 0, yL: 0.15,
    aLx: f(gA, k => k.aLx, -0.02), aLz: f(gA, k => k.aLz, 0.13), fL: f(gA, k => k.fL, -0.3),
    lift: f(gS, k => k.lift), flut: f(gS, k => k.flut),
  };
  X.hdx = f(gS, k => k.hdx); X.hdy = f(gS, k => k.hdy); X.hdz = f(gS, k => k.hdz);
  X.outL = o.outL; X.outR = o.outR; X.heelL = o.heelL; X.heelR = o.heelR;
  X.up = f(gL, k => k.up) + (rawL || rawR ? 0 : (kl.lift + kr.lift) / 2); X.fwd = f(gL, k => k.fwd); X.side = f(gL, k => k.side);
  X.rA = gA.a.key.rg; X.rAf = gA.a.key.rf; X.rB = gA.b.key.rg; X.rBf = gA.b.key.rf; X.rk = gA.k; X.rArc = gA.b.arc ?? ZERO3; X.rw = 1;
  X.rp = [lerp(gA.a.key.rp[0], gA.b.key.rp[0], gA.k), lerp(gA.a.key.rp[1], gA.b.key.rp[1], gA.k), lerp(gA.a.key.rp[2], gA.b.key.rp[2], gA.k)];
  X.lA = gA.a.key.lg; X.lAf = gA.a.key.lf; X.lB = gA.b.key.lg; X.lBf = gA.b.key.lf; X.lk = gA.k; X.lArc = gA.b.larc ?? ZERO3; X.lw = f(gA, k => k.lw, 1);
  X.lp = [lerp(gA.a.key.lp[0], gA.b.key.lp[0], gA.k), lerp(gA.a.key.lp[1], gA.b.key.lp[1], gA.k), lerp(gA.a.key.lp[2], gA.b.key.lp[2], gA.k)];
  X.lhx = f(gA, k => k.lhx); X.lhy = f(gA, k => k.lhy);
  X.w = 1;
  return mix(I, A, 1);
}
const ZERO3: V3T = [0, 0, 0];

/** the beat only she has. u = seconds since the click. The brim dips with the click; a moment later the head comes up a little
 *  and cants — one ear turned to what is behind her — and stays; once the last of them is down (≈ `ease` s) it lets go.
 *  turn: + = toward her left shoulder; cant: + = toward her right */
function listen(X: UltX, P: Pose, u: number, o: { dip: number; turn: number; cant: number; lift?: number; from?: number; ramp?: number; ease?: number }) {
  if (u <= 0) return;
  const from = o.from ?? 0.03, ease = o.ease ?? ULT_END.hold + 0.25;
  const dip = Math.exp(-u * 5.5) * Math.sin(Math.min(1, u / 0.07) * Math.PI / 2);
  const on = sm(from, from + (o.ramp ?? 0.22), u) * (1 - 0.75 * sm(ease, ease + 0.5, u));
  P.nx += o.dip * dip;
  X.hdx += -(o.lift ?? 0.06) * on; X.hdy += o.turn * on; X.hdz += o.cant * on;
}
/** alive in the hold: the breath (chest, a hair of the shoulders), u = seconds since the click */
function breathe(P: Pose, u: number, amp = 1) {
  if (u <= 0.2) return;
  const b = Math.sin((u - 0.2) * TAU / 2.9) * sm(0.2, 0.7, u) * amp;
  P.cx += 0.035 * b; P.sx += 0.012 * b; P.nx -= 0.02 * b;
}
/** the last thing: she lets the breath go — the shoulders come down a little (u0 = when) */
function letGo(P: Pose, u: number, u0: number) {
  const k = sm(u0, u0 + 0.35, u);
  P.sx += 0.035 * k; P.cx += 0.03 * k;
}
/** back to the idle at the very end */
function fadeOut(I: Pose, P: Pose, X: UltX, t: number, click: number, hold = ULT_END.hold): Pose {
  const t0 = click + hold + ULT_END.linger, k = sm(t0, t0 + ULT_END.back, t);
  if (k <= 0) return P;
  X.w = 1 - k;
  return mix(P, I, k);
}

// ------------------------------------------------------------------------------------------------------------ 寒山旧刀
// v5 (12-06): done fighting — just stand and listen (no brim-pinch, no posing for the camera).
//   · Tight beat (`HS_FLICK` at E.click): low wide left-front / right-back chiburi stop, right arm stretched on a diagonal,
//     left arm braced open to counterbalance, shoulders taut, blood drops flung in a crisp line as the cross slash erupts.
//   · Sequential tight-to-loose release (`u = 0.06..0.86`):
//     1) Exhale & shoulders drop 2–3 cm (`u = 0.06..0.44`): taut fighting hunch releases first, shoulders settle down naturally.
//     2) Weight glides back-right onto planted right leg (`u = 0.12..0.54`, gentle overshoot ease-out): right leg nearly straight
//        with a subtle natural hip shift (toned down from v4's model S-curve), unweighted left leg rests half a step forward-outward
//        with a loose bent knee and toes turned out ~33°; both soles flush on y=0.
//     3) Sword arm & hanging blade drop (`u = 0.22..0.62`): right hand hangs outside-rear of right thigh with relaxed ~24° elbow,
//        blade hangs by its own weight nearly kissing dirt behind right heel; grazes dirt at `u = 0.56` (dust grains in show.ts)
//        and swings 2–3° like a pendulum before stopping still.
//     4) Free left arm drops naturally (`u = 0.30..0.70`): falls from its braced counterbalance pose down to hang loosely at her
//        left side slightly forward (clear of the thigh, soft elbow bend, fingers loosely curled), with a tiny damped swing to rest.
//     5) Head bows subtly last (`u = 0.48..0.84`): tilts down <10° and turns slightly to one side to listen for the last foe falling
//        (hat brim naturally shades the upper half of her face; never looking up or at the lens).
//   · Settled hold (`u = 0.86..1.32`): does NOTHING else — only slow calm breathing as ribbons & hair drift to rest; then tucks
//     to left hip when the camera returns to gameplay.
const HS_E = -0.42, HS_Y = 2.70, HS_R = -0.85;   // the blade's line at the left hip: back, down, a little out
const HS_MOUTH: V3T = [0.33, 0.07, -0.10];        // the left hand's place behind the hip (hips frame)
const HS_COIL: Key = {
  drop: 0.06, tL: lead(0.06), tR: trail(0.06, 0.15), pL: 0.08, pR: -0.08, outL: 0.32, outR: 0.14,
  hy: 0.0, sy: 0.06, sx: -0.02, sz: -0.03, nx: -0.08, ny: -0.42,
  rg: [0.14, 0.46, 0.10], rf: 2, rp: [-0.7, -0.4, 0.5], eR: 0.95, yR: 2.6, rR: -0.2,
  lg: [0.30, 0.10, 0.02], lf: 1, lp: [0.9, -0.1, -0.5], lift: 0.9, flut: 0.8,
};
// (the wind-up while the eight cuts land: coiled over back leg, blade poised high over left shoulder)
const HS_WIND: Key = {
  ...HS_COIL, drop: 0.035, tL: lead(0.035), tR: trail(0.035, 0.12),
  hy: 0.05, sy: 0.22, sx: -0.05, nx: -0.10, ny: -0.5, rg: [0.17, 0.50, 0.03], eR: 1.08, lift: 1.0, flut: 0.9,
};
// (the chiburi's stop — tautest beat of the whole sequence! Left foot forward in a low fighting lunge, right foot firmly rooted
//  behind her at almost the exact same floor spot where it will later carry her settled weight; left arm braced open for balance)
const HS_FLICK: Key = {
  drop: 0.19, tL: lead(0.19, 0.08), tR: trail(0.19, 0.16, 0.0), pL: 0.06, pR: -0.05, heelL: 0.0, heelR: 0.0, outL: 0.36, outR: 0.14,
  fwd: 0.17, px: -0.10, pz: 0.0,
  hx: 0.04, hy: -0.18, hz: 0.04, sy: -0.46, sx: 0.17, sz: -0.08, cx: 0.04, nx: 0.02, ny: 0.26, side: -0.02,
  rg: [-0.65, 0.60, 0.18], rf: 0, rp: [-0.85, -0.25, -0.30], eR: -0.46, yR: -1.78, rR: -0.50,
  lg: [0.58, 0.96, 0.04], lf: 0, lp: [0.80, -0.20, -0.55], lhx: 0.12, lhy: -0.12, lift: 1.4, flut: 1.2,
};
// (the settled poster: tired fighter resting weight naturally over her back/right leg — toned down hip jut & counter-tilt vs v4;
//  unweighted left leg half a step forward-outward with loose knee & toes turned out ~33°, both soles flush on y=0; right hand
//  hangs outside-rear of right thigh with soft ~25° elbow so blade hangs down-back nearly kissing dirt behind right heel; empty
//  left arm hangs naturally at her left side slightly forward, clear of the thigh, soft ~24° elbow, fingers loosely curled;
//  head bowed <10° & slightly turned to listen)
const HS_POSTER: Key = {
  drop: 0.036, tL: -0.48, tR: 0.05, pL: 0.19, pR: 0.17, heelL: 0.0, heelR: 0.0, outL: 0.58, outR: 0.14,
  fwd: -0.15, px: -0.095, pz: -0.02,
  hx: -0.01, hy: 0.08, hz: -0.12, sy: -0.06, sx: 0.00, sz: 0.13, cx: 0.01, nx: 0.085, ny: 0.08, side: 0.0,
  rg: [-0.45, 0.635, -0.17], rf: 0, rp: [-0.50, -0.32, -0.80], eR: -0.545, yR: -2.48, rR: -0.72,
  lg: [0.33, 0.672, 0.06], lf: 0, lp: [0.52, -0.32, -0.79], lhx: -0.14, lhy: 0.28, lift: 0.18, flut: 0.10,
};
// (after the hold ends as camera zooms back: left hand meets left hip, blade glides smoothly into left-hip 藏锋)
const HS_TUCKA: Key = {
  ...HS_POSTER, drop: 0.055, tL: -0.42, tR: 0.14, pL: 0.14, pR: -0.04, px: -0.03, fwd: -0.06,
  hx: 0.0, hy: 0.04, hz: -0.04, sx: 0.04, sy: 0.02, sz: 0.04, cx: 0.0, nx: 0.02, ny: 0.02,
  rg: [-0.36, 0.86, 0.24], eR: -0.66, yR: -0.90, rR: -0.60,
  lg: HS_MOUTH, lf: 1, lp: [0.7, 0.2, -0.9], lhx: 0, lhy: 0, lift: 0.32, flut: 0.28,
};
const HS_TUCK: Key = {
  ...HS_TUCKA, drop: 0.075, hy: 0.10, hz: 0.0, sy: 0.14, sx: 0.09, sz: 0.0, nx: 0.0, ny: -0.06,
  rg: [0.20, 0, 0], rf: 4, rp: [-0.9, 0.1, 0.2], eR: HS_E, yR: HS_Y, rR: HS_R,
  lg: HS_MOUTH, lf: 1, lp: [0.7, 0.2, -0.9], lift: 0.30, flut: 0.24,
};
const HS = ULT_END.hanshan;
const HS_PRE_BEATS: Beat[] = [
  { t: 0, key: HS_COIL, ease: 'hold' },
  { t: HS.whip, key: HS_WIND, ease: 'io' },
  // land right at HS.click - 0.02 so even with lag=0.5 every channel (including blade) is locked at HS_FLICK by exact t = HS.click
  { t: HS.click - 0.02, key: HS_FLICK, ease: 'whip', arc: [-0.30, 0.10, 0.34] },
  { t: HS.click, key: HS_FLICK, ease: 'hold' },
];
const HS_TAIL_BEATS: Beat[] = [
  { t: HS.click + HS.hold, key: HS_POSTER, ease: 'hold' },
  { t: HS.click + HS.hold + HS.tuckA, key: HS_TUCKA, ease: 'io' },
  { t: HS.click + HS.hold + HS.tuck, key: HS_TUCK, ease: 'io', arc: [0.0, 0.08, 0.18] },
];
/** exact knee solver accounting for pelvic roll `hz` (negative hz raises right hip socket, lowers left) */
function hsGround(L: LegLen, drop: number, hz: number, tL: number, pL: number, heelL: number, tR: number, pR: number, heelR: number, looseFront = 0) {
  const dh = 0.14 * Math.sin(-hz);   // + when right hip is higher than left
  const sL = pL + hz, sR = pR + hz;
  const needR = Math.max(0.002, drop - dh), needL = Math.max(0.002, drop + dh);
  const kr = knee(L, needR, tR, sR, heelR);
  const liftL = heelL > 0 ? ANKLE_H * (Math.cos(heelL) - 1) + TOE_R * Math.sin(heelL) : 0;
  const dShinL = needL + liftL - (L.T + L.S) * (1 - Math.cos(sL)) - L.T * (1 - Math.cos(tL));
  const angL = Math.acos(clamp(1 - dShinL / L.S, -1, 1));
  // root + = shin vertical/back (lunge), root - = shin angled gently ahead (relaxed resting front foot)
  const kL_back = Math.max(0.04, angL - tL), kL_fwd = Math.max(0.24, -angL - tL);
  const kL = lerp(kL_back, kL_fwd, looseFront);
  const kR = kr.k;
  const dL_app = L.T * (1 - Math.cos(tL)) + L.S * (1 - Math.cos(tL + kL)) + (L.T + L.S) * (1 - Math.cos(pL));
  const dR_app = L.T * (1 - Math.cos(tR)) + L.S * (1 - Math.cos(tR + kR)) + (L.T + L.S) * (1 - Math.cos(pR));
  const up = (dL_app + dR_app) / 2 - drop + (liftL + kr.lift) / 2;
  return { kL, kR, up };
}
function hanshan(I: Pose, t: number, X: UltX, L: LegLen): Pose {
  const u = t - HS.click;
  if (u < 0) {
    const P = play(HS_PRE_BEATS, t, I, X, L, 0.5);
    X.hsLegs = true;
    return P;
  }
  if (u > HS.hold) {
    const P = play(HS_TAIL_BEATS, t, I, X, L);
    const tailK = sm(HS.hold, HS.hold + HS.tuckA, u);
    X.shDropR = 0.028 * (1 - tailK);
    X.shDropL = 0.024 * (1 - tailK);
    X.hdx = 0.065 * (1 - tailK);
    X.hdy = 0.19 * (1 - tailK);
    X.hdz = -0.08 * (1 - tailK);
    X.hsLegs = true;
    const g = hsGround(L, lerp(HS_POSTER.drop, HS_TUCKA.drop, tailK), P.hz, P.tL, P.pL, X.heelL, P.tR, P.pR, X.heelR, 1 - tailK);
    P.kL = g.kL; P.kR = g.kR; X.up = g.up;
    breathe(P, u, 0.65 * (1 - tailK));
    return fadeOut(I, P, X, t, HS.click, HS.hold);
  }
  // ---- Sequential tight-to-loose release (`u: 0 → HS.hold`):
  // 1) Exhale & shoulders drop first (`0.06 → 0.44`), torso un-twists & straightens (`0.08 → 0.48`)
  const kExhale = sm(0.06, 0.44, u);
  const kTorso = u <= 0.08 ? 0 : easeOf('out', (u - 0.08) / 0.40);
  // 2) Hips & legs shift back-right onto planted right leg (`0.12 → 0.54`, gentle overshoot & settle)
  const kHip = u <= 0.12 ? 0 : easeOf('ob', (u - 0.12) / 0.42);
  const kHipC = clamp(kHip, 0, 1);
  // 3) Sword arm drops to outer-rear right thigh (`0.22 → 0.58`), blade lags behind (`0.26 → 0.62`) + graze & pendulum settle
  const kArmR = u <= 0.22 ? 0 : easeOf('io', (u - 0.22) / 0.36);
  const kBlade = u <= 0.26 ? 0 : easeOf('out', (u - 0.26) / 0.36);
  // 4) Free left arm drops naturally from braced balance down to her side (`0.30 → 0.68`) + tiny residual swing (`0.64 → 0.86`)
  const kArmL = u <= 0.30 ? 0 : easeOf('out', (u - 0.30) / 0.38);
  // 5) Head bows subtly (<10°) and slightly turns to listen LAST (`0.48 → 0.84`); after 0.86s, completely still except breath
  const kHead = sm(0.48, 0.84, u);

  // Legs & pelvis (gentle overshoot on weight shift, clamped on foot drop so soles stay planted)
  const drop = lerp(HS_FLICK.drop, HS_POSTER.drop, clamp(kHip, 0, 1.02));
  const tL = lerp(HS_FLICK.tL, HS_POSTER.tL, kHipC);
  const tR = lerp(HS_FLICK.tR, HS_POSTER.tR, kHipC);
  const pL = lerp(HS_FLICK.pL ?? 0.06, HS_POSTER.pL ?? 0.19, kHipC);
  const pR = lerp(HS_FLICK.pR ?? -0.05, HS_POSTER.pR ?? 0.16, kHipC);
  const outL = lerp(HS_FLICK.outL ?? 0.36, HS_POSTER.outL ?? 0.58, kHipC);
  const outR = lerp(HS_FLICK.outR ?? 0.14, HS_POSTER.outR ?? 0.14, kHipC);
  const heelL = 0.035 * Math.sin(kHipC * Math.PI) * (1 - sm(0.44, 0.55, u));
  const heelR = 0.0;
  const hz = lerp(HS_FLICK.hz ?? 0, HS_POSTER.hz ?? -0.11, kHip);
  const hy = lerp(HS_FLICK.hy, HS_POSTER.hy, kHip);
  const hx = lerp(HS_FLICK.hx ?? 0, HS_POSTER.hx ?? -0.01, kHipC);
  const px = lerp(HS_FLICK.px ?? 0, HS_POSTER.px ?? -0.088, kHip);
  const pz = lerp(HS_FLICK.pz ?? 0, HS_POSTER.pz ?? -0.02, kHipC);
  const fwd = lerp(HS_FLICK.fwd ?? 0, HS_POSTER.fwd ?? -0.15, kHip);
  const side = lerp(HS_FLICK.side ?? 0, HS_POSTER.side ?? 0, kHipC);

  // Impact recoil on the chiburi stop (u = 0..0.18), then exact pelvic-tilt ground solve
  const sink = u < 0.24 ? 0.032 * Math.exp(-u * 7.5) * Math.cos(u * 14) * (1 - sm(0.08, 0.22, u)) : 0;
  const g = hsGround(L, drop + sink, hz, tL, pL, heelL, tR, pR, heelR, sm(0.24, 0.52, u));

  // Torso & shoulders (gentle natural balance, upright relaxed, shoulders drop 2.4–2.8 cm on exhale)
  const sx = lerp(HS_FLICK.sx, HS_POSTER.sx, kTorso);
  const sy = lerp(HS_FLICK.sy, HS_POSTER.sy, kTorso);
  const sz = lerp(HS_FLICK.sz ?? 0, HS_POSTER.sz ?? 0.13, kTorso);
  const cx = lerp(HS_FLICK.cx ?? 0, HS_POSTER.cx ?? 0.01, kTorso);
  X.shDropR = 0.028 * kExhale;
  X.shDropL = 0.024 * kExhale;

  // Blade angle + dirt graze dip around u = HS.graze (0.56) + damped pendulum swing (~2.8°) to rest
  let eR = lerp(HS_FLICK.eR, HS_POSTER.eR, kBlade);
  let yR = lerp(HS_FLICK.yR, HS_POSTER.yR, kBlade);
  const rR = lerp(HS_FLICK.rR, HS_POSTER.rR, kBlade);
  const grazeDip = -0.016 * Math.exp(-(((u - HS.graze) / 0.09) ** 2));
  const vPend = Math.max(0, u - HS.graze);
  const pend = vPend > 0 ? Math.exp(-vPend * 4.6) * Math.sin(vPend * 9.8) : 0;
  eR += grazeDip - 0.042 * pend;
  yR += -0.052 * pend;

  // Head: stays level while torso settles, then lowers slightly (<10° net world pitch) and turns gently to listen LAST
  const nx = lerp(HS_FLICK.nx, HS_POSTER.nx, kHead);
  const ny = lerp(HS_FLICK.ny, HS_POSTER.ny, kTorso);
  X.hdx = 0.065 * kHead;
  X.hdy = 0.19 * kHead;
  X.hdz = -0.08 * kHead;

  // Ribbons & hair slow down gently from the chiburi whip to calm stillness
  const calm = sm(0.12, 0.96, u);
  const lift = lerp(HS_FLICK.lift, HS_POSTER.lift, calm);
  const flut = lerp(HS_FLICK.flut, HS_POSTER.flut, calm);

  const A: Partial<Pose> = {
    tL, kL: g.kL, pL, tR, kR: g.kR, pR,
    px, pz, hx, hy, hz, sx, sy, sz, cx, nx, ny,
    eR, yR, rR, eL: 0, yL: 0.15,
    aLx: -0.02, aLz: 0.13, fL: -0.3,
    lift, flut,
  };
  X.outL = outL; X.outR = outR; X.heelL = heelL; X.heelR = heelR;
  X.up = g.up; X.fwd = fwd; X.side = side; X.hsLegs = true;

  // Sword hand (right): drops smoothly along a gravity-weighted downward arc to outer-rear right thigh
  X.rA = HS_FLICK.rg; X.rAf = HS_FLICK.rf; X.rB = HS_POSTER.rg; X.rBf = HS_POSTER.rf; X.rk = kArmR;
  X.rArc = [0.02, -0.05, -0.04]; X.rw = 1;
  X.rp = [lerp(HS_FLICK.rp[0], HS_POSTER.rp[0], kArmR), lerp(HS_FLICK.rp[1], HS_POSTER.rp[1], kArmR), lerp(HS_FLICK.rp[2], HS_POSTER.rp[2], kArmR)];

  // Empty left hand: drops naturally from braced balance down to hang at her left side slightly forward, with a tiny damped residual swing
  const vLPend = Math.max(0, u - 0.64);
  const lPend = vLPend > 0 ? Math.exp(-vLPend * 10.5) * Math.sin(vLPend * 14.0) * (1 - sm(0.84, 0.94, u)) : 0;
  X.lA = HS_FLICK.lg; X.lAf = HS_FLICK.lf;
  X.lB = [HS_POSTER.lg[0] - 0.016 * lPend, HS_POSTER.lg[1] + 0.006 * Math.abs(lPend), HS_POSTER.lg[2] + 0.022 * lPend];
  X.lBf = HS_POSTER.lf; X.lk = kArmL;
  X.lArc = [0.04, -0.05, 0.03]; X.lw = 1;
  X.lp = [lerp(HS_FLICK.lp[0], HS_POSTER.lp[0], kArmL), lerp(HS_FLICK.lp[1], HS_POSTER.lp[1], kArmL), lerp(HS_FLICK.lp[2], HS_POSTER.lp[2], kArmL)];
  X.lhx = lerp(HS_FLICK.lhx ?? 0.08, HS_POSTER.lhx ?? -0.06, kArmL);
  X.lhy = lerp(HS_FLICK.lhy ?? -0.10, HS_POSTER.lhy ?? 0.22, kArmL);
  X.w = 1;

  const P = mix(I, A, 1);
  // Slow calm breathing once everything has settled (nothing else moves)
  if (u > 0.78) {
    const b = Math.sin((u - 0.78) * TAU / 3.8) * sm(0.78, 1.08, u);
    P.cx += 0.022 * b; P.sx += 0.008 * b; P.nx -= 0.009 * b;
    X.shDropR -= 0.003 * b; X.shDropL -= 0.003 * b;
  }
  return P;
}

// ------------------------------------------------------------------------------------------------------------ 惊雷陌刀
// Heavy earth-cracking slam → leans back straining against the buried Mo-Dao → tears it free with Bolt 1 → drags it low round her
// side with Bolt 2 → heaves it diagonally across BOTH shoulders behind her neck (zero clipping, broad gold spine angled upward)
// as Bolt 3 explodes behind her (knees absorb the heavy impact) → rises into a bold, wide-split heroic shoulder-yoke stance with
// both arms casually draped over the Mo-Dao, head tilted listening over her shoulder → tucks to left hip only before control returns.
const TH = ULT_END.thunder;
const TH_SLAM: Key = {
  drop: 0.33, tL: -1.32, tR: 0.92, heelR: 0.35, hy: 0.18, sy: 0.26, sx: 0.70, cx: 0.12, nx: -0.42, ny: -0.26,
  rg: [-0.06, 0.50, 0.56], rf: 0, rp: [-0.9, -0.2, -0.3], eR: -0.80, yR: 0.08, rR: 0,
  lg: [0, 0.02, -0.15], lf: 3, lp: [0.9, -0.2, -0.3], lift: 1.2, flut: 1.0,
};
const TH_BRACE: Key = {
  drop: 0.29, tL: -1.04, tR: 0.42, hy: 0.06, sy: 0.10, sx: 0.14, cx: -0.04, nx: 0.12, ny: -0.08, pz: -0.10,
  rg: [-0.05, 0.64, 0.50], rf: 0, rp: [-0.9, -0.3, -0.3], eR: -0.86, yR: 0.06, rR: 0,
  lg: [0, 0.02, -0.15], lf: 3, lp: [0.9, -0.3, -0.3], lift: 0.7, flut: 0.6,
};
const TH_TEAR: Key = {
  drop: 0.16, tL: -0.64, tR: 0.44, hy: -0.16, sy: -0.20, sx: -0.10, cx: -0.06, nx: 0.08, ny: 0.22, pz: -0.06,
  rg: [-0.30, 0.88, 0.30], rf: 0, rp: [-0.8, -0.2, -0.6], eR: -0.34, yR: -0.42, rR: -0.2,
  lg: [0.36, 0.20, 0.30], lf: 2, lp: [0.9, -0.3, -0.2], lift: 1.1, flut: 1.0,
};
const TH_DRAG: Key = {
  drop: 0.20, tL: -0.54, tR: 0.34, outR: 0.5, hy: -0.42, sy: -0.52, sx: 0.20, sz: -0.06, nx: 0.04, ny: 0.70,
  rg: [-0.46, 0.74, -0.14], rf: 0, rp: [-0.9, 0.3, -0.5], eR: -0.32, yR: -2.30, rR: -0.3,
  lg: [0.44, 0.06, 0.26], lf: 2, lp: [0.9, -0.3, -0.2], lift: 1.0, flut: 0.9,
};
const TH_HEAVE: Key = {
  drop: 0.27, tL: lead(0.27, 0.10), tR: trail(0.27, 0.18, 0.22), heelR: 0.22, outR: 0.45, pL: 0.18, pR: -0.16,
  hy: -0.08, sy: -0.14, sx: 0.32, cx: 0.05, nx: -0.18, ny: 0.18,
  rg: [-0.42, 0.16, -0.20], rf: 2, rp: [-0.9, -0.4, 0.35], eR: 0.38, yR: -3.10, rR: -0.45,
  lg: [0.42, 0.26, 0.10], lf: 2, lp: [0.9, -0.5, 0.25], lift: 1.3, flut: 1.1,
};
// (click: the Mo-Dao slams across her shoulders behind her neck as Bolt 3 erupts; knees sink deep to absorb its weight)
const TH_YOKE: Key = {
  drop: 0.20, tL: lead(0.20, 0.10), tR: trail(0.20, 0.16, 0.22), pL: 0.28, pR: -0.24, heelR: 0.22, outL: 0.36, outR: 0.45, fwd: 0.10,
  hy: 0.22, hz: -0.06, sy: 0.22, sx: 0.05, sz: 0.05, cx: -0.02, nx: -0.06, ny: -0.18,
  rg: [-0.36, 0.20, -0.25], rf: 2, rp: [-0.85, -0.35, 0.55], eR: 0.22, yR: -4.54, rR: -0.32,
  lg: [0.04, 0.02, 0.72], lf: 3, lp: [0.95, -0.60, 0.48], lhx: -0.45, lift: 1.1, flut: 0.9,
};
// (poster: pushes back up into a bold, wide-split swaggering yoke stance; broad gold-spined blade slants heroically past her left shoulder)
const TH_EASY: Key = {
  ...TH_YOKE,
  drop: 0.10, tL: -0.58, kL: 0.28, tR: 0.46, kR: 0.16, pL: 0.28, pR: -0.26, heelR: 0.18, outL: 0.38, outR: 0.46, fwd: 0.08,
  hy: 0.26, hz: -0.08, sy: 0.25, sx: -0.06, sz: 0.06, cx: -0.05, nx: 0.04, ny: -0.20,
  rg: [-0.35, 0.21, -0.25], eR: 0.24, yR: -4.52, rR: -0.30,
  lg: [0.04, 0.02, 0.74], lf: 3, lp: [0.95, -0.58, 0.48], lhx: -0.42, lift: 0.55, flut: 0.45,
};
// (tail: only before control returns, swings off her shoulders to the left hip)
const TH_TUCK: Key = {
  ...TH_EASY, drop: 0.075, hy: 0.10, hz: 0.0, sy: 0.14, sx: 0.08, sz: 0.0, nx: 0.0, ny: -0.06,
  rg: [0.20, 0, 0], rf: 4, rp: [-0.9, 0.1, 0.2], eR: HS_E, yR: HS_Y - TAU, rR: HS_R,
  lg: HS_MOUTH, lf: 1, lp: [0.7, 0.2, -0.9], lift: 0.35, flut: 0.3,
};
const TH_BEATS: Beat[] = [
  { t: 0, key: TH_SLAM, ease: 'hold' },
  { t: 0.12, key: TH_SLAM, ease: 'hold' },
  { t: TH.brace, key: TH_BRACE, ease: 'io' },
  { t: 0.36, key: TH_BRACE, ease: 'hold' },
  { t: TH.tear, key: TH_TEAR, ease: 'out' },
  { t: TH.drag, key: TH_DRAG, ease: 'io', arc: [-0.22, -0.08, 0.10] },
  { t: TH.heave, key: TH_HEAVE, ease: 'in', arc: [-0.10, -0.12, -0.16] },
  { t: TH.click, key: TH_YOKE, ease: 'out', arc: [-0.08, 0.12, -0.14] },
  { t: TH.click + ULT_END.up0, key: TH_YOKE, ease: 'hold' },
  { t: TH.click + ULT_END.up0 + ULT_END.rise, key: TH_EASY, ease: 'io' },
  { t: TH.click + ULT_END.hold, key: TH_EASY, ease: 'hold' },
  { t: TH.click + ULT_END.hold + TH.tuck, key: TH_TUCK, ease: 'io', arc: [-0.12, 0.16, 0.22] },
];
function thunder(I: Pose, t: number, X: UltX, L: LegLen): Pose {
  const u = t - TH.click;
  const P = play(TH_BEATS, t, I, X, L, 1.35);
  // straining against the ground before it lets go
  if (t > 0.14 && t < TH.tear) { const s = Math.sin(t * 95) * 0.006 * sm(0.14, TH.brace, t); P.px = (P.px ?? 0) + s; P.sx += s * 1.5; }
  if (u > 0) {
    // the blade comes down on her shoulders with the last bolt: the knees take the heavy weight and bounce back
    const sink = 0.085 * Math.exp(-u * 5.2) * Math.cos(u * 10.5);
    const w = 1 - sm(0.18, 0.40, u);
    P.kL += (knee(L, TH_YOKE.drop + sink, P.tL, P.pL, 0).k - knee(L, TH_YOKE.drop, P.tL, P.pL, 0).k) * w;
    P.kR += (knee(L, TH_YOKE.drop + sink, P.tR, P.pR, TH_YOKE.heelR ?? 0).k - knee(L, TH_YOKE.drop, P.tR, P.pR, TH_YOKE.heelR ?? 0).k) * w;
    P.sx += 0.75 * sink * w;
  }
  listen(X, P, u, { dip: 0.10, turn: -0.38, cant: 0.14, lift: 0.0, from: ULT_END.up0 + ULT_END.rise - 0.20, ramp: 0.30, ease: ULT_END.hold - 0.05 });
  breathe(P, u, 1.3); letGo(P, u, ULT_END.hold - 0.1);
  return fadeOut(I, P, X, t, TH.click);
}

// ------------------------------------------------------------------------------------------------------------ 霜鳞短刃
// Low, tight, fast assassin half-kneel (一膝着地、一脚踏前): drops with reverse-grip twirl into a low half-kneel → short blade
// held reverse-gripped horizontally across her front (blade back along right forearm, icy tip jutting outside her outline), while
// the CAMERA-SIDE left arm lifts its elbow out with vertical forearm so sword-finger sits beside her cheek forming a crisp
// triangle negative-space window with brim & shoulder → at E.click the fingers flick outward and every frozen foe shatters! →
// STAYS HALF-KNEELING (never stands up, distinct from Hanshan!), flicking hand lowers to rest on her raised front knee, short
// blade spins half a turn and tucks reverse-gripped behind her right waist with tip slanting out, head turns to listen.
const FR = ULT_END.frost;
const FR_CHEEK: V3T = [0.56, 0.34, 0.22];   // camera-side sword-finger in CHEST frame: elbow squarely below hand, dead-vertical forearm, huge triangle gap!
const FR_AIR: Key = {
  drop: 0.22, tL: -0.95, tR: -0.45, kL: 1.45, kR: 1.55, pL: 0.22, pR: -0.14, up: 0.78, hy: 0.20, sy: 0.30, sx: 0.24, nx: -0.06, ny: -0.30,
  rg: [-0.28, 0.24, 0.22], rf: 2, rp: [-0.9, -0.2, -0.3], eR: 1.2, yR: -0.4, rR: 0.2,
  lg: [0.40, 0.12, 0.06], lf: 2, lp: [0.95, 0.15, -0.2], lift: 1.4, flut: 1.0,
};
// (deep, unmistakable half-kneel: hips angled open so front planted left leg & grounded right knee separate cleanly into a crisp triangle base!)
const FR_LAND: Key = {
  drop: 0.36, up: -0.07, tL: -1.52, kL: 1.56, tR: 0.08, kR: 1.62, pL: 0.24, pR: -0.34, heelR: 1.25, outL: 0.45, outR: 0.18,
  hy: -0.26, hz: -0.04, sy: 0.14, sx: 0.17, sz: 0.03, cx: 0.02, nx: -0.14, ny: 0.12,
  rg: [-0.08, 0.56, 0.34], rf: 0, rp: [-0.95, -0.08, 0.24], eR: 0.04, yR: -1.72, rR: 0.16,
  lg: [0.48, 0.16, 0.18], lf: 2, lp: [1.0, -0.75, -0.06], lift: 1.45, flut: 1.05,
};
// (click: deep low half-kneel; reverse-grip short blade horizontal across front along forearm, tip far out left; camera-side
//  left upper arm horizontal out + dead-vertical forearm with sword-finger beside cheek framing a HUGE clear triangle gap!)
const FR_POISE: Key = {
  ...FR_LAND, drop: 0.35, up: -0.065, sx: 0.10, sy: 0.14, nx: -0.12, ny: 0.10,
  rg: [-0.08, 0.56, 0.34], rf: 0, rp: [-0.95, -0.08, 0.24], eR: 0.04, yR: -1.72, rR: 0.16,
  lg: FR_CHEEK, lf: 2, lp: [1.0, -0.88, -0.04], lhx: 0.54, lift: 0.65, flut: 0.55,
};
// (mid-transition: stays half-kneeling; short blade spins half a turn in front on its way behind her right waist; left hand lowers)
const FR_TWIRL: Key = {
  ...FR_POISE, sx: 0.12, sy: 0.06, nx: -0.08, ny: 0.04,
  rg: [-0.36, 0.52, 0.06], rf: 0, rp: [-0.95, 0.08, -0.16], eR: -0.14, yR: -1.86, rR: 0.28,
  lg: [0.40, 0.58, 0.28], lf: 0, lp: [0.98, 0.08, 0.05], lhx: 0.10, lift: 0.60, flut: 0.50,
};
// (poster: STAYS HALF-KNEELING! Left hand rests squarely on her raised front left knee; short blade tucked reverse-gripped
//  behind her right waist with icy cyan-white tip slanting BOLDLY out-left past her silhouette; head turned to listen!)
const FR_POSTER: Key = {
  ...FR_LAND, drop: 0.36, up: -0.07, sx: 0.09, sy: 0.02, sz: -0.02, nx: -0.06, ny: -0.08,
  rg: [-0.30, 0.48, -0.14], rf: 0, rp: [-0.95, 0.22, -0.45], eR: 0.28, yR: -1.72, rR: 0.24,
  lg: [0.24, 0.37, 0.38], lf: 0, lp: [0.95, 0.28, 0.08], lhx: -0.24, lift: 0.45, flut: 0.42,
};
// (tail: only AFTER hold ends as camera returns to gameplay, rises smoothly to left-hip 藏锋)
const FR_TUCK: Key = {
  drop: 0.075, tR: -0.56, kR: 0.24, tL: 0.44, kL: 0.18, heelL: 0.24, outL: 0.48, outR: 0.18,
  hy: 0.10, sy: 0.14, sx: 0.08, nx: 0.0, ny: -0.06,
  rg: [0.20, 0, 0], rf: 4, rp: [-0.9, 0.1, 0.2], eR: HS_E, yR: HS_Y - TAU, rR: HS_R,
  lg: HS_MOUTH, lf: 1, lp: [0.7, 0.2, -0.9], lift: 0.35, flut: 0.3,
};
const FR_BEATS: Beat[] = [
  { t: 0, key: FR_AIR, ease: 'hold' },
  { t: FR.land, key: FR_LAND, ease: 'in', arc: [-0.14, 0.10, 0.14] },
  { t: FR.poise, key: FR_POISE, ease: 'out' },
  { t: FR.click + ULT_END.up0, key: FR_POISE, ease: 'hold' },
  { t: FR.click + FR.twirl, key: FR_TWIRL, ease: 'in', arc: [-0.12, 0.04, 0.12] },
  { t: FR.click + FR.poster, key: FR_POSTER, ease: 'out', arc: [-0.08, -0.02, -0.06] },
  { t: FR.click + ULT_END.hold, key: FR_POSTER, ease: 'hold' },
  { t: FR.click + ULT_END.hold + FR.tuck, key: FR_TUCK, ease: 'io', arc: [0.0, 0.08, 0.20] },
];
function frost(I: Pose, t: number, X: UltX, L: LegLen): Pose {
  const u = t - FR.click;
  const P = play(FR_BEATS, t, I, X, L, 0.8);
  // 反手转刀: crisp full spin on drop-in, then half-turn spin as the blade tucks behind her waist after the snap
  if (t < FR.land + 0.05) P.eR += TAU * (1 - sm(0, FR.land + 0.05, t) ** 0.8);
  if (u > ULT_END.up0 && u < FR.poster) {
    const sp = sm(ULT_END.up0, FR.poster, u);
    P.eR += Math.PI * Math.sin(sp * Math.PI);
  }
  // the landing: sinks crisply into the half-kneel and rebounds tight
  const v = t - FR.land;
  if (v > 0 && v < 0.45) { const s = 0.05 * Math.exp(-v * 10) * Math.sin(v * 18); P.sx += 1.2 * s; X.up -= s * 0.4; }
  // the snap: camera-side sword-finger flicks sharply outward at E.click
  if (u > -0.05 && u < 0.28) { const s = Math.exp(-Math.max(0, u) * 13) * sm(-0.05, 0, u); X.lArc = [0.16 * s, 0.07 * s, 0.06 * s]; X.lhx += -0.95 * s; }
  // head turns cleanly to listen toward the shattered foes behind her while remaining half-kneeling
  listen(X, P, u, { dip: 0.04, turn: -0.40, cant: 0.14, lift: 0.03, from: FR.twirl, ramp: 0.30, ease: ULT_END.hold - 0.05 });
  breathe(P, u, 0.85); letGo(P, u, ULT_END.hold - 0.1);
  return fadeOut(I, P, X, t, FR.click);
}

// ------------------------------------------------------------------------------------------------------------ 无锋断刃
// True side-profile pass-through horizontal cut: camera stands on her right side (~81° profile), placing her at the right 1/3
// facing right while the enemies she passed through fill the left 2/3 behind her. Wide low bow-stance, near-side right sword arm
// and heavy blunt iron slab stretched dead-straight horizontally behind her (left) in one unbroken line joined directly to the
// crimson cut line across the frame — long dead stillness (0.96 s, only ribbon & hair drifting) — then behind her the crimson
// eruption hits. Never looking back, never looking up at the sky: back foot slowly draws in, blade draws forward along that exact
// horizontal line into left-hip 藏锋, crisp side profile with head slightly bowed, exhaling a pale white breath.
const BL = ULT_END.blunt;
const BL_THRU: Key = {
  drop: 0.31, tR: lead(0.31, 0.04), tL: trail(0.31, 0.06, 0.48), pR: -0.06, pL: 0.08, heelL: 0.48, outL: 0.18, outR: 0.08, fwd: 0.20,
  hy: -0.10, sy: -0.18, sx: 0.26, sz: -0.04, cx: 0.02, nx: -0.16, ny: 0.14,
  rg: [-0.26, 0.91, -0.62], rf: 0, rp: [-0.55, -0.75, 0.05], eR: 0.0, yR: Math.PI, rR: Math.PI,
  lg: [0.20, 0.58, 0.38], lf: 0, lp: [0.85, -0.35, 0.15], lift: 1.45, flut: 1.15,
};
// (frozen dead stillness: only ribbon & hair drift lightly during the long quiet until E.click)
const BL_STILL: Key = { ...BL_THRU, drop: 0.315, sx: 0.27, rg: [-0.26, 0.905, -0.63], lift: 0.38, flut: 0.32 };
// (back foot begins drawing in; right hand draws the blunt slab straight forward along the exact horizontal cut line)
const BL_GATHER: Key = {
  drop: 0.17, tR: -0.72, kR: 0.36, tL: 0.34, kL: 0.36, pR: -0.06, pL: 0.08, heelL: 0.12, outL: 0.26, outR: 0.06, fwd: 0.08,
  hy: -0.10, hz: 0.0, sy: -0.04, sx: 0.19, sz: 0.0, cx: 0.02, nx: -0.12, ny: 0.02, hdx: 0.01, hdy: 0.0, hdz: 0.0,
  rg: [-0.22, 0.90, 0.08], rf: 0, rp: [-0.85, -0.35, -0.25], eR: -0.12, yR: Math.PI - 0.18, rR: Math.PI - 0.35,
  lg: [0.30, 0.04, -0.06], lf: 1, lp: [0.80, -0.25, -0.45], lift: 0.35, flut: 0.30,
};
// (poster: grounded back-weighted side-profile 藏锋 stance — wide front-back split with hips settled squarely over the bent back leg
//  and front leg extended long ahead, torso subtly contained forward, blade drawn home to left hip with BOTH right hilt-hand in front
//  and left blade-steadying hand behind hip clearly visible, head turns ~25° around Y only toward behind her, brim level <= 10°)
const BL_POSTER: Key = {
  drop: 0.125, tR: -0.72, kR: 0.18, tL: -0.42, kL: 1.24, pR: -0.06, pL: 0.10, heelL: 0.0, heelR: 0.0, outL: 0.42, outR: 0.06, fwd: -0.08,
  hy: -0.16, hz: 0.0, sy: 0.02, sx: 0.19, sz: 0.0, cx: 0.03, nx: -0.14, ny: -0.10, hdx: 0.04, hdy: 0.0, hdz: 0.0,
  rg: [0.14, 0.12, 0.28], rf: 1, rp: [-0.95, -0.35, -0.15], eR: -0.26, yR: 2.74, rR: 2.35,
  lg: [0.04, -0.04, 0.54], lf: 3, lp: [0.65, 0.25, -0.95], lift: 0.32, flut: 0.28,
};
const BL_BEATS: Beat[] = [
  { t: 0, key: BL_THRU, ease: 'hold' },
  { t: 0.14, key: BL_STILL, ease: 'out' },
  { t: BL.click + 0.18, key: BL_STILL, ease: 'hold' },
  { t: BL.click + BL.gather, key: BL_GATHER, ease: 'io', arc: [-0.04, 0.0, 0.04] },
  { t: BL.click + BL.poster, key: BL_POSTER, ease: 'io', arc: [0.04, -0.02, 0.12] },
  { t: BL.click + BL.hold + ULT_END.linger, key: BL_POSTER, ease: 'hold' },
];
function blunt(I: Pose, t: number, X: UltX, L: LegLen): Pose {
  const u = t - BL.click;
  const P = play(BL_BEATS, t, I, X, L, 1.0);
  if (u > 0 && u < 0.22) {
    // barely perceptible weight settle when the delayed crimson erupts behind her
    const s = 0.020 * Math.exp(-u * 10) * Math.cos(u * 14);
    P.kR += 0.45 * s; P.kL += 0.45 * s;
  }
  // Listening without ever tilting the head back or sideways: pure vertical-axis yaw (~25° toward behind her) + tiny chin tuck
  if (u > BL.gather + 0.08) {
    const yawOn = sm(BL.gather + 0.08, BL.poster + 0.06, u) * (1 - 0.65 * sm(BL.hold - 0.05, BL.hold + 0.45, u));
    X.hdy += -0.34 * yawOn;
  }
  if (u > BL.poster - 0.16) {
    const ex = sm(BL.poster - 0.16, BL.poster + 0.24, u) * (1 - 0.5 * sm(BL.hold - 0.1, BL.hold + 0.35, u));
    X.hdx += 0.02 * ex;
  }
  breathe(P, u, 0.85);
  // gentle shoulder release without pushing total head pitch past 10°
  const lg = sm(BL.hold - 0.1, BL.hold + 0.25, u);
  P.sx += 0.025 * lg; P.cx += 0.02 * lg; P.nx -= 0.03 * lg;
  return fadeOut(I, P, X, t, BL.click, BL.hold);
}

const POSES: Record<string, (I: Pose, t: number, X: UltX, L: LegLen) => Pose> = { hanshan, thunder, frost, blunt };
/** the closing pose of `name` ('ultEnd_hanshan'…) at t seconds on the closing clock */
export function ultEndPose(name: string, I: Pose, t: number, X: UltX, L: LegLen): Pose {
  const fn = POSES[name.slice(7)];
  return fn ? fn(I, t, X, L) : I;
}

// ------------------------------------------------------------------------------------------------------------ onto the bones
type Bones = Record<string, Bone>;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _goal = new THREE.Vector3(), _pole = new THREE.Vector3(), _d = new THREE.Vector3(), _j = new THREE.Vector3(), _o = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _e = new THREE.Euler();
const DOWN = new THREE.Vector3(0, -1, 0);
/** a point given in one of the frames → her root frame */
function toRoot(b: Bones, f: Frame, p: V3T, out: THREE.Vector3, anchor?: THREE.Vector3, bladeDir?: THREE.Vector3) {
  out.set(p[0], p[1], p[2]);
  if (f === 0) return out;
  if (f === 4) { return anchor && bladeDir ? out.copy(anchor).addScaledVector(bladeDir, -p[0]) : out; }
  const bone = f === 1 ? b.hips : f === 2 ? b.chest : f === 5 ? b.head : b.weapon;
  if (!bone) return out;
  return b.root.worldToLocal(bone.localToWorld(out));
}
/** a parent chain's rotation in her root frame */
function rootQ(b: Bones, bone: THREE.Object3D | null, out: THREE.Quaternion) {
  out.identity();
  for (let p = bone; p && p !== b.root; p = p.parent) out.premultiply(p.quaternion);
  return out;
}
/** two-bone reach: the point `ext` past this arm's wrist (the palm, where a grip sits) goes to `goal` (root frame), the elbow
 *  toward `pole` (root frame direction) */
function armReach(b: Bones, side: 'L' | 'R', goal: THREE.Vector3, pole: V3T, w: number, ext: number) {
  const up = b['arm' + side], lo = b['fore' + side], hand = b['hand' + side];
  if (!up || !lo || !hand || !up.parent || w <= 0.001) return;
  b.root.updateMatrixWorld(true);
  const par = up.parent;
  par.worldToLocal(b.root.localToWorld(_a.copy(goal)));
  rootQ(b, par, _pq).invert(); _pole.set(pole[0], pole[1], pole[2]).applyQuaternion(_pq);
  _d.copy(_a).sub(up.position);
  const la = lo.position.length(), lc = hand.position.length() + ext;
  const dist = clamp(_d.length(), Math.abs(la - lc) + 0.02, la + lc - 0.004);
  _d.normalize();
  _pole.addScaledVector(_d, -_pole.dot(_d));
  if (_pole.lengthSq() < 1e-6) _pole.set(side === 'L' ? 1 : -1, -0.4, -0.3).addScaledVector(_d, -_d.dot(_pole));
  _pole.normalize();
  const along = (la * la - lc * lc + dist * dist) / (2 * dist);
  _j.copy(_d).multiplyScalar(along).addScaledVector(_pole, Math.sqrt(Math.max(0, la * la - along * along)));
  _q.setFromUnitVectors(DOWN, _o.copy(_j).normalize());
  up.quaternion.slerp(_q, w);
  _o.copy(_d).multiplyScalar(dist).sub(_j).applyQuaternion(_q2.copy(up.quaternion).invert()).normalize();
  lo.quaternion.slerp(_q.setFromUnitVectors(DOWN, _o), w);
}
/** flat on the ground whatever the leg does, the toes turned `yaw` (root frame), the heel up by `heel` */
function sole(b: Bones, side: 'L' | 'R', yaw: number, heel: number, w: number) {
  const f = b['foot' + side]; if (!f || w <= 0.001) return;
  rootQ(b, f.parent, _pq).invert();
  _q.setFromEuler(_e.set(heel, yaw, 0, 'YXZ'));
  f.quaternion.slerp(_pq.multiply(_q), w);
}
const _bladeDir = new THREE.Vector3(), _anchor = new THREE.Vector3();
/** after apply() + fixHips: the head, the toes, the soles, the sword hand (then the caller limits the wrist) */
export function ultApply(b: Bones, P: Pose, X: UltX) {
  const w = X.w; if (w <= 0.001) return;
  if (b.head) { b.head.rotation.x += X.hdx * w; b.head.rotation.y += X.hdy * w; b.head.rotation.z += X.hdz * w; }
  if (b.shL && X.shDropL) b.shL.position.y -= X.shDropL * w;
  if (b.shR && X.shDropR) b.shR.position.y -= X.shDropR * w;
  if (X.hsLegs && b.legL && b.legR && b.hips && b.footL && b.footR && b.shinL) {
    // ZYX order: pitch thigh forward (X) first, then turn out along yaw (Y), then splay laterally (Z) — zero -Z crosstalk!
    _q.setFromEuler(_e.set(P.tL, X.outL, P.pL, 'ZYX')); b.legL.quaternion.slerp(_q, w);
    _q.setFromEuler(_e.set(P.tR, -X.outR, P.pR, 'ZYX')); b.legR.quaternion.slerp(_q, w);
    // Exact millimeter grounding: plant weight-bearing right foot at exact ANKLE_H, then fine-tune left knee so left sole also sits flush
    b.root.updateMatrixWorld(true);
    const fyR = b.root.worldToLocal(b.footR.localToWorld(_a.set(0, 0, 0))).y;
    const liftR = X.heelR > 0 ? ANKLE_H * (Math.cos(X.heelR) - 1) + TOE_R * Math.sin(X.heelR) : 0;
    const wantR = ANKLE_H + liftR - X.up;
    b.hips.position.y += (wantR - fyR) * w;
    const liftL = X.heelL > 0 ? ANKLE_H * (Math.cos(X.heelL) - 1) + TOE_R * Math.sin(X.heelL) : 0;
    const wantL = ANKLE_H + liftL - X.up;
    b.root.updateMatrixWorld(true);
    const fyL0 = b.root.worldToLocal(b.footL.localToWorld(_a.set(0, 0, 0))).y;
    if (Math.abs(fyL0 - wantL) > 0.003) {
      // Gently adjust left knee bend toward exact floor contact (choosing the closer branch around vertical shin)
      const k0 = P.kL;
      const forwardShin = P.tL + k0 < 0;
      let lo = forwardShin ? 0.16 : Math.max(0.05, -P.tL), hi = forwardShin ? Math.max(0.24, -P.tL) : 2.05;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) * 0.5;
        b.shinL.rotation.x = mid;
        b.root.updateMatrixWorld(true);
        const y = b.root.worldToLocal(b.footL.localToWorld(_a.set(0, 0, 0))).y;
        // On forwardShin branch (tL+k < 0), larger k moves shin closer to vertical -> LOWER y; on backShin branch, larger k -> HIGHER y
        if (forwardShin ? y > wantL : y < wantL) lo = mid; else hi = mid;
      }
      b.shinL.rotation.x = lerp(k0, (lo + hi) * 0.5, w);
    }
  } else {
    if (b.legL) b.legL.rotation.y += X.outL * w;
    if (b.legR) b.legR.rotation.y -= X.outR * w;
  }
  sole(b, 'L', P.hy + X.outL, X.heelL, w); sole(b, 'R', P.hy - X.outR, X.heelR, w);
  if (X.rw > 0.001) {
    // the blade's direction in her frame (the hand takes it whatever the arm does)
    const e = P.eR, y = P.yR;
    _bladeDir.set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e));
    b.root.updateMatrixWorld(true);
    // (frame 4: the sword hand rides the blade's own line through the free hand's place — the slow draw home)
    if (X.rAf === 4 || X.rBf === 4) toRoot(b, X.lBf === 3 || X.lBf === 4 ? 1 : X.lBf, X.lB, _anchor);
    toRoot(b, X.rAf, X.rA, _a, _anchor, _bladeDir); toRoot(b, X.rBf, X.rB, _b, _anchor, _bladeDir);
    const k = X.rk, bulge = Math.sin(clamp(k, 0, 1) * Math.PI);
    _goal.copy(_a).lerp(_b, k); _goal.x += X.rArc[0] * bulge; _goal.y += X.rArc[1] * bulge; _goal.z += X.rArc[2] * bulge;
    armReach(b, 'R', _goal, X.rp, X.rw * w, 0.105);
    wrist(b, 'R', P.eR, P.yR, P.rR ?? 0);
  }
}
/** after the wrist is limited (the blade is where it will be drawn): the free hand — it may lie on the blade */
export function ultApplyLate(b: Bones, X: UltX) {
  const w = X.w * X.lw; if (w <= 0.001) return;
  b.root.updateMatrixWorld(true);
  toRoot(b, X.lAf, X.lA, _a); toRoot(b, X.lBf, X.lB, _b);
  const k = X.lk, bulge = Math.sin(clamp(k, 0, 1) * Math.PI);
  _goal.copy(_a).lerp(_b, k); _goal.x += X.lArc[0] * bulge; _goal.y += X.lArc[1] * bulge; _goal.z += X.lArc[2] * bulge;
  armReach(b, 'L', _goal, X.lp, w, 0.07);
}

// ------------------------------------------------------------------------------------------------------------ in and out
// The closing pose starts from wherever the body was (the slam's crouch, the last cut) and may be broken off by any key: the body
// eases over from the frame before instead of jumping (the bones themselves — the reach has no angles to blend)
const FADE_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'shL', 'shR', 'armL', 'armR', 'foreL', 'foreR', 'handL', 'handR', 'weapon', 'legL', 'legR', 'shinL', 'shinR', 'footL', 'footR'];
interface Snap { q: THREE.Quaternion[]; p: THREE.Vector3[]; off: THREE.Vector3 }
const snapNew = (): Snap => ({ q: FADE_BONES.map(() => new THREE.Quaternion()), p: FADE_BONES.map(() => new THREE.Vector3()), off: new THREE.Vector3() });
interface FadeRec { last: Snap; from: Snap; t0: number; dur: number; act: unknown; ult: boolean; has: boolean }
const FADES = new WeakMap<object, FadeRec>();
/** call at the end of her pose every frame (before the cloth). now = real seconds; inUlt = a closing pose is on; dur = how long
 *  the ease from the frame before takes when one starts (xin) or is left (0.14 s) */
export function ultFade(self: object, b: Bones, off: THREE.Vector3, act: unknown, inUlt: boolean, now: number, xin = 0.09) {
  let r = FADES.get(self);
  if (!r) { r = { last: snapNew(), from: snapNew(), t0: -9, dur: 0.1, act: null, ult: false, has: false }; FADES.set(self, r); }
  if (r.has && act !== r.act && (inUlt || r.ult)) {
    for (let i = 0; i < FADE_BONES.length; i++) { r.from.q[i].copy(r.last.q[i]); r.from.p[i].copy(r.last.p[i]); }
    r.from.off.copy(r.last.off); r.t0 = now; r.dur = inUlt ? xin : 0.14;
  }
  const u = (now - r.t0) / Math.max(1e-3, r.dur);
  if (u >= 0 && u < 1) {
    const w = 1 - u * u * (3 - 2 * u);
    for (let i = 0; i < FADE_BONES.length; i++) { const bn = b[FADE_BONES[i]]; if (!bn) continue; bn.quaternion.slerp(r.from.q[i], w); bn.position.lerp(r.from.p[i], w); }
    off.lerp(r.from.off, w);
  }
  for (let i = 0; i < FADE_BONES.length; i++) { const bn = b[FADE_BONES[i]]; if (!bn) continue; r.last.q[i].copy(bn.quaternion); r.last.p[i].copy(bn.position); }
  r.last.off.copy(off); r.act = act; r.ult = inUlt; r.has = true;
}
