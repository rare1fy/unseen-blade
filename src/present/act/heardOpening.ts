// 12-05 美术专项 A1 开场「黑屏走路搭世界」 (the mask itself: look/heardWorld.ts).
// After the opening CG's last card the snowy village is not shown: the screen is black, she stands on one block of ground and the
// player walks her, the camera low behind her. Each step is a sound — a square ring steps out from her feet and the blocks it
// reaches come up and lock in, what stands on them climbing a course at a time against the black. Things with a voice of their
// own (the braziers, the shut gate knocking in the wind) sound now and then and build a little round themselves, so there is
// somewhere to walk to. The world she hears has no moon in it: no key light, no cast shadows, and a brazier gives light only
// once its own block has been heard.
// Where she used to stop and listen: a beat of nothing, then one heartbeat, one man — red figures hanging in the dark where
// the walls have not been heard yet (she hears the men before the walls). Then one great ring from her feet: the ground runs
// out square by square, the houses go up near to far, the walls rise in front of the red figures and cover them, the lamps
// come on one after another, the moon and its shadows arrive — and the whole village stands there. Then they come over.
// show.ts owns the flow (startPrologue); this file is the walk's own state.
import * as THREE from 'three';
import { HEARD, HEARDU, HEARD_BEAT, heardBegin, heardPing, heardUpdate, heardAll, heardAt, heardEnd } from '../look/heardWorld';
import { onUpdate } from '../engine/world';
import { audio } from '../../audio/audio';
import { cue } from '../../audio/cues';
import { preferences } from '../../platform/preferences';
import { brazierFlames } from './prologue';

const PREF = 'ub.heardOpen';
/** the switch (kept on this device): on = the black walk, off = the old cutscene (her back, walking in unhurried) */
export const heardOpeningOn = () => preferences.get(PREF) !== '0';
export function setHeardOpening(on: boolean) { preferences.set(PREF, on ? '1' : '0'); }

/** she walks, she doesn't run (m/s) */
export const HEARD_WALK_SPEED = 1.6;
/** how far up the lane the listening spot is (the old cutscene's was 6.5 m: a longer walk, since the walk is now the scene) */
export const HEARD_WALK_DIST = 8.4;
const STRIDE = 0.95;
/** a block ring every two beats (m/s); a course every two beats; how much the sky's own light is lifted while there is no moon */
const RING_SPEED = 0.84 / (2 * HEARD_BEAT), RISE = 1 / (2 * HEARD_BEAT), AMBIENT = 1.9;
/** the last sweep (m/s); a heartbeat (s); how much larger than life the heard figures are drawn */
const CLOSE_SPEED = 20, PULSE = 0.8, FIG_SCALE = 1.3;
/** how far up the lane a step is heard (m): short of where the ambushers wait */
export const HEARD_AHEAD = 8.8; const AHEAD = HEARD_AHEAD;
/** the props' arrangement for this way in (the room's prop seed): chosen for things standing either side of the lane early */
export const HEARD_PROPS = 352;
/** the last sweep's lamps: when the first comes on; how wide a lamp's pool flares as it lights, and what it settles to for the establishing frame (× its own reach) */
const LAMPS_AT = 1.3, FLARE = 2.3, WIDE = 1.6;
/** what the sky's own light is held at for the establishing frame (the houses beyond the walls stay readable); it eases to 1 after */
const HOLD = 1.3;
interface Lamp { l: THREE.PointLight; d: number; at: THREE.Vector3; fire: THREE.Mesh[]; on: boolean; due: number; lit: number }

export interface Lure { x: number; z: number; /** how much it builds round itself: half the side of the square (m) */ r: number; /** seconds between sounds */ every: number; /** till the next */ t: number; sound: 'fire' | 'knock' }
export interface HeardOpts {
  /** where things made for the walk hang (the stage's root) */ root: THREE.Object3D;
  /** where the lights are (the scene): the moon is put out, the lamps wait to be heard */ lights: THREE.Object3D;
  /** a cold light high behind the far end, for the last frame: it comes up with the moon (so the gate and the roofs beyond it have an edge against the sky) and fades when the scene is over; made dark, in the scene already */ kicker?: { l: THREE.PointLight; i: number };
  /** her feet */ pos: () => THREE.Vector3;
  /** the middle of the room (the mask is laid round it) */ cx: number; cz: number;
  lures: Lure[];
}

// ---------------------------------------------------------------- a man as she hears him
type Box = [number, number, number, number, number, number, number];   // x0 y0 z0 x1 y1 z1, tone
/** legs, trunk, arms, a blade held out, a wrapped head (faces +z), bottom to top — each box drawn after its own dark, slightly
 *  larger shell (a hard outline: the mesh is drawn over everything, in index order). Pure red, two tones: the final pass knows
 *  the colour and lets it through the dark (HEARDU.uHeardFig) */
const FIGURE: Box[] = [
  [-0.21, 0, -0.105, -0.035, 0.7, 0.105, 0.86], [0.035, 0, -0.105, 0.21, 0.7, 0.105, 0.86],
  [-0.28, 0.7, -0.14, 0.28, 1.26, 0.14, 1], [-0.455, 0.63, -0.105, -0.28, 1.26, 0.105, 0.86], [0.28, 0.63, -0.105, 0.455, 1.26, 0.105, 0.86],
  [0.315, 0.84, 0.105, 0.385, 0.91, 0.98, 1],
  [-0.175, 1.295, -0.175, 0.175, 1.61, 0.175, 1], [-0.21, 1.505, -0.21, 0.21, 1.645, 0.21, 0.86],
];
/** where the draw starts once the rising wall has covered him to the knees / the chest / the head (boxes from the bottom) */
const COVER = [0, 2, 6, 8];
function figureMesh() {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], E = 0.045;
  const put = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number[]) => {
    const b = pos.length / 3;
    for (let i = 0; i < 8; i++) { pos.push(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0); col.push(c[0], c[1], c[2]); }
    for (const q of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) idx.push(b + q[0], b + q[1], b + q[2], b + q[0], b + q[2], b + q[3]);
  };
  for (const [x0, y0, z0, x1, y1, z1, t] of FIGURE) {
    put(x0 - E, Math.max(0, y0 - E), z0 - E, x1 + E, y1 + E, z1 + E, [0.014, 0.008, 0.012]);
    put(x0, y0, z0, x1, y1, z1, [t, 0.062 * t, 0.045 * t]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false, transparent: true, side: THREE.DoubleSide, depthFunc: THREE.AlwaysDepth, depthWrite: true });
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = 9999; m.frustumCulled = false; m.visible = false;
  return m;
}

interface Fig { m: THREE.Mesh; at: number; x: number; z: number; shown: boolean; gone: boolean; /** during the last sweep: when the wall in front of him starts to rise */ wallAt: number }

export class HeardOpening {
  /** the black walk: she moves and nothing else; false from the moment she stops to listen */
  walking = true;
  /** metres walked in the dark; seconds since it began; seconds she has stood still */
  walked = 0; t = 0; still = 0;
  /** where the camera looks from: her feet, eased (no lead, no shake) */
  follow = new THREE.Vector3();
  /** which of them she has just heard (-1 none yet): her head turns to him */
  heardFig = -1;
  /** 0..1: how far the walk's camera has eased back (with the distance walked) */
  wide = 0;
  private off: () => void; private dead = false;
  private last = new THREE.Vector3(); private sinceStep = STRIDE * 0.55; private steps = 0;
  private figs: Fig[] = []; private figT = -1; private beatN = -1;
  private closeT = -1; private closeAt = new THREE.Vector3();
  /** the moon (and what else casts shadows) as it was; the lamps: as they were, and whether each is lit yet */
  private keys: Array<{ l: THREE.DirectionalLight; i: number }> = [];
  private skies: Array<{ l: THREE.Light; i: number }> = [];
  private lamps: Lamp[] = []; private after = -1;
  constructor(private o: HeardOpts) {
    const p = o.pos(); this.last.copy(p); this.follow.copy(p);
    heardBegin(o.cx, o.cz); HEARD.rise = RISE;
    HEARDU.uHeardHero.value.set(p.x, p.z, 1.0);
    // the block she stands on, and the ones touching it
    heardPing(p.x, p.z, { max: 1.0, speed: RING_SPEED * 2, line: 0, late: 1 });
    // the world she hears has no moon: no key light (so no cast shadows), and no lamp until its own block is heard
    o.lights.updateMatrixWorld(true);
    o.lights.traverse(c => {
      const dl = c as THREE.DirectionalLight, pl = c as THREE.PointLight;
      if (dl.isDirectionalLight && dl.castShadow) { this.keys.push({ l: dl, i: dl.intensity }); dl.intensity = 0; }
      else if (dl.isDirectionalLight || (c as THREE.HemisphereLight).isHemisphereLight) { this.skies.push({ l: dl, i: dl.intensity }); dl.intensity *= AMBIENT; }   // (so what she hears can be read without it)
      else if (pl.isPointLight && !pl.userData.pad && pl.distance > 0.05 && pl.intensity > 0.01) {
        // (their intensity flickers every frame, so a lamp is put out by its reach; a brazier's fire goes with its light)
        const k: Lamp = { l: pl, d: pl.distance, at: pl.getWorldPosition(new THREE.Vector3()), fire: brazierFlames(pl) ?? [], on: false, due: -1, lit: -1 };
        this.lamps.push(k); pl.distance = 0.01; for (const f of k.fire) f.visible = false;
      }
    });
    this.off = onUpdate(dt => this.update(dt));
  }
  /** a lamp comes on (in the last sweep: with a flare — its pool of light starts wide and settles) */
  private light(k: Lamp, flare = false) { if (k.on) return; k.on = true; k.lit = flare ? 0 : -1; k.l.distance = k.d * (flare ? FLARE : 1); for (const f of k.fire) f.visible = true; }
  /** the flares settle (0.5 s to the wide pool the establishing frame keeps), and after the sweep ease back to what the lamps really are */
  private glow(dt: number) {
    if (this.after >= 0) this.after += dt;
    const back = this.after < 0 ? 0 : Math.min(1, this.after / 3.5);
    for (const k of this.lamps) {
      if (k.lit < 0) continue;
      k.lit += dt; const s = Math.floor(Math.min(1, k.lit / 0.42) * 3) / 3;
      k.l.distance = k.d * (1 + (FLARE - 1 + (WIDE - FLARE) * s) * (1 - back));
      if (back >= 1) k.lit = -1;
    }
    if (this.after >= 0) this.moon(1, HOLD + (1 - HOLD) * back);
    if (this.o.kicker && this.after >= 0) this.o.kicker.l.intensity = this.o.kicker.i * (1 - back);
    if (back >= 1) this.after = -1;
  }
  private moon(k: number, hold = HOLD) { for (const m of this.keys) m.l.intensity = m.i * k; for (const s of this.skies) s.l.intensity = s.i * (AMBIENT + (hold - AMBIENT) * k); if (this.o.kicker) this.o.kicker.l.intensity = this.o.kicker.i * k * (hold > 1 ? 1 : 0); }
  private update(dt: number) {
    if (this.dead) return;
    this.glow(dt);
    if (!HEARD.on) return;
    const p = this.o.pos(); this.t += dt;
    this.follow.lerp(p, Math.min(1, dt * 5)); this.wide += (Math.min(1, this.walked / 6.5) - this.wide) * Math.min(1, dt * 1.6);
    HEARDU.uHeardHero.value.set(p.x, p.z, 1.0);
    if (this.walking) this.walk(dt, p);
    // (a fire she is drawn to is alight as soon as it is heard; the yard's own braziers are cold until the last sweep lights them)
    if (this.closeT < 0) for (const k of this.lamps) if (!k.on && !k.fire.length && heardAt(k.at.x, k.at.z)) this.light(k);
    if (this.figT >= 0) this.beat(dt);
    if (this.closeT >= 0 && this.closing(dt)) return;
    heardUpdate(dt);
  }
  private walk(dt: number, p: THREE.Vector3) {
    const d = Math.hypot(p.x - this.last.x, p.z - this.last.z); this.last.copy(p);
    if (d > 1e-4 && d < 2) { this.walked += d; this.sinceStep += d; this.still = 0; } else this.still += dt;
    if (this.sinceStep >= STRIDE) {
      // a step: her hearing opens further with each (the lane, then what stands by it, then the walls and the gate ahead)
      this.sinceStep -= STRIDE; this.steps++;
      // (wider with every step, but never far
      //  ahead: what is up the lane stays dark, and only the road itself runs on a little toward the gate)
      // (the walls come in at about the third step, the houses behind them at the fifth)
      const m = Math.min(15.5, 5.8 + 1.9 * this.steps), n = Math.min(AHEAD, 3.6 + 1.3 * this.steps);
      heardPing(p.x, p.z, { max: m, nz: n, speed: RING_SPEED, line: 0.55, late: 4 });
      heardPing(p.x, p.z, { max: n + 3.0, speed: RING_SPEED * 1.5, line: 0, late: 1, wx: 1.3 });   // (the road first)
      audio.any('ub_land2_', { gain: 0.15, rate: 1.12, jitter: 0.1, bus: 'hero' });
      for (let i = 0; i < 2; i++) audio.any('ui_tap', { gain: 0.045, rate: 0.72 + 0.1 * i, jitter: 0.06, delay: 0.2 + 0.13 * i });   // (blocks locking in)
    }
    for (const l of this.o.lures) {
      l.t -= dt; if (l.t > 0) continue;
      l.t = l.every;
      heardPing(l.x, l.z, { max: l.r, speed: RING_SPEED * 4, line: 0.75, late: 2 });
      const far = Math.hypot(l.x - p.x, l.z - p.z), k = Math.max(0, 1 - far / 30), pan = Math.max(-1, Math.min(1, (l.x - p.x) / 10));
      if (l.sound === 'knock') cue('hollow', 0.12 + 0.5 * k * k);
      else audio.any('ub_fire_', { gain: 0.05 + 0.3 * k * k, jitter: 0.06, pan });
    }
  }
  /** she has stopped. After `delay` s of nothing: one heartbeat, one man — in the order given */
  listen(at: Array<{ x: number; z: number; yaw: number }>, delay = 0.7) {
    this.walking = false; this.figT = 0; this.beatN = -1;
    for (const [i, a] of at.entries()) {
      const m = figureMesh(); m.position.set(a.x, 0, a.z); m.rotation.y = a.yaw; m.scale.setScalar(FIG_SCALE); this.o.root.add(m);
      this.figs.push({ m, at: delay + i * PULSE, x: a.x, z: a.z, shown: false, gone: false, wallAt: 1e9 });
    }
  }
  private beat(dt: number) {
    this.figT += dt;
    const first = this.figs[0]?.at ?? 0, since = this.figT - first;
    if (since < 0) { HEARDU.uHeardFig.value = 0; return; }
    // lub-dub every PULSE: the figures swell and brighten on it, a square ring at the feet of each
    const ph = since % PULSE, n = Math.floor(since / PULSE);
    const e = Math.max(Math.exp(-ph / 0.11), ph > 0.2 ? 0.7 * Math.exp(-(ph - 0.2) / 0.11) : 0);
    const live = this.figs.some(f => !f.gone);
    if (n !== this.beatN && live) {
      this.beatN = n;
      audio.tone(60, 0.2, { to: 36, gain: 0.6 }); audio.tone(52, 0.18, { to: 32, gain: 0.42, delay: 0.2 });
      for (const [i, f] of this.figs.entries()) {
        if (!f.shown && this.figT >= f.at - 0.02) { f.shown = true; f.m.visible = true; this.heardFig = i; }
        // (the ring is only its line: the ground under him and the wall before him stay unheard)
        if (f.shown && !f.gone && this.closeT < 0) heardPing(f.x, f.z, { max: 1.5, speed: RING_SPEED * 2, line: 1, late: 0, mute: true });
      }
    }
    HEARDU.uHeardFig.value = live ? 0.78 + 0.6 * e : 0;
    for (const f of this.figs) if (f.shown && !f.gone) f.m.scale.setScalar(FIG_SCALE * (1 + 0.08 * e));
  }
  /** this one has come over the wall for real (or the scene was cut short): his figure goes */
  dropFigure(i: number) { const f = this.figs[i]; if (f && !f.gone) { f.gone = true; f.shown = true; f.m.visible = false; } }
  /** the great ring from where she stands: the ground runs out square by square, everything goes up near to far, the walls
   *  cover the red figures, the lamps come on one by one, the moon arrives. About 2.3 s; the mask is off at the end of it */
  complete(x: number, z: number) {
    if (this.closeT >= 0 || !HEARD.on) return;
    this.walking = false; this.closeT = 0; this.closeAt.set(x, 0, z);
    HEARD.rise = 16; HEARDU.uHeardGlow.value = 0.5;
    heardPing(x, z, { max: 80, speed: CLOSE_SPEED, line: 1, bold: true, late: 1, chunk: 4 });
    for (const f of this.figs) f.wallAt = Math.max(Math.abs(f.x - x), Math.abs(f.z - z)) / CLOSE_SPEED + 0.3;
    // the lamps not yet alight come on one at a time once the ring has gone through, near to far: the yard's braziers (left,
    // right), the lanterns at the gate, the ones beyond the wall; then the scene's own small fires outside
    let n = 0;
    const rank = (k: Lamp) => (k.fire.length ? 0 : 100) - k.at.z + (k.at.x > x ? 0.5 : 0);
    for (const k of this.lamps.filter(k => !k.on).sort((a, b) => rank(a) - rank(b))) k.due = LAMPS_AT + 0.13 * n++;
    // a low swell under it, and the blocks landing: a run of taps climbing in pitch
    audio.tone(58, 1.6, { to: 30, gain: 0.5 });
    for (let i = 0; i < 18; i++) audio.any('ui_tap', { gain: 0.07 + 0.004 * i, rate: 0.6 + 0.045 * i, delay: 0.1 + 0.1 * i });
  }
  /** the last sweep, each frame; true once it is over (the mask is off) */
  private closing(dt: number) {
    const t = this.closeT += dt;
    if (t > 1.3) HEARD.rise = 30;
    // past the texture: the far houses and the hills go up a course at a time from 1.3 s, then the sky in four steps
    HEARDU.uHeardFar.value = t < 1.3 ? -1 : t > 2.0 ? 1e4 : Math.floor((t - 1.3) / HEARD_BEAT) * 0.84;
    HEARDU.uHeardSky.value = Math.floor(Math.max(0, Math.min(1, (t - 1.8) / 0.4)) * 4) / 4;
    // the wall in front of each figure rises and covers him: knees, chest, head
    for (const f of this.figs) {
      if (f.gone || !f.shown) continue;
      const s = Math.floor((t - f.wallAt) / 0.14);
      if (s >= 3) { f.gone = true; f.m.visible = false; } else if (s >= 0) f.m.geometry.setDrawRange(COVER[s + 1] * 72, Infinity);
    }
    for (const k of this.lamps) if (!k.on && k.due >= 0 && t >= k.due) { this.light(k, true); audio.any('ub_fire_', { gain: 0.2, jitter: 0.08 }); }
    if (t > LAMPS_AT) HEARD.bloom = true;
    // the moon comes up in four steps while they light
    this.moon(Math.floor(Math.max(0, Math.min(1, (t - 1.4) / 0.8)) * 4) / 4);
    if (t > 1.9) heardAll(2);
    if ((HEARD.pending === 0 && t > 2.3) || t > 2.9) { this.finish(); return true; }
    return false;
  }
  /** the mask off now (the sweep done, or the scene skipped): the moon and every lamp as they were, the figures gone */
  finish() {
    this.walking = false; this.figT = -1; this.closeT = -1;
    for (const f of this.figs) { f.m.removeFromParent(); f.m.geometry.dispose(); (f.m.material as THREE.Material).dispose(); }
    this.figs.length = 0;
    // (cut short before the sweep: everything as it really is, at once; after the sweep: the frame it ended on, easing back)
    const swept = this.lamps.some(k => k.lit >= 0);
    this.moon(1, swept ? HOLD : 1); for (const k of this.lamps) this.light(k);
    if (HEARD.on) heardEnd();
    if (this.after < 0 && swept) this.after = 0;
  }
  dispose() {
    if (this.dead) return;
    this.finish(); this.dead = true; this.off();
    for (const k of this.lamps) { k.l.distance = k.d; for (const f of k.fire) f.visible = true; }
    this.moon(1, 1); this.o.kicker?.l.removeFromParent();
  }
}
