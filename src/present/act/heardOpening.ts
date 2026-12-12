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
import type { CamKey } from './timeline';
import { HEARD, HEARDU, HEARD_BEAT, heardBegin, heardPing, heardUpdate, heardAll, heardAt, heardEnd } from '../look/heardWorld';
import { LOOK_TUNER } from '../look/styleRig';
import { onUpdate } from '../engine/world';
import { audio } from '../../audio/audio';
import { cue } from '../../audio/cues';
import { preferences } from '../../platform/preferences';
import { brazierFlames } from './prologue';
import { HeardBlocks } from './heardBlocks';

const PREF = 'ub.heardOpen';
/** the switch (kept on this device): on = the black walk, off = the old cutscene (her back, walking in unhurried) */
export const heardOpeningOn = () => preferences.get(PREF) !== '0';
export function setHeardOpening(on: boolean) { preferences.set(PREF, on ? '1' : '0'); }

/** she walks, she doesn't run (m/s) */
export const HEARD_WALK_SPEED = 1.6;
/** how far up the lane the listening spot is (the old cutscene's was 6.5 m: a longer walk, since the walk is now the scene) */
export const HEARD_WALK_DIST = 8.4;
const STRIDE = 0.95;
/** a block ring every two beats (m/s); a course every ~1.7 beats; how much the sky's own light is lifted while there is no moon */
const RING_SPEED = 0.84 / (2 * HEARD_BEAT), RISE = 8.2, AMBIENT = 1.9;
/** the last sweep (m/s); a heartbeat (s); how much larger than life the heard figures are drawn */
const CLOSE_SPEED = 15.5, PULSE = 0.8, FIG_SCALE = 1.3;
/** how far up the lane a step is heard (m): short of where the ambushers wait */
export const HEARD_AHEAD = 8.8; const AHEAD = HEARD_AHEAD;
/** the props' arrangement for this way in (the room's prop seed): chosen for things standing either side of the lane early */
export const HEARD_PROPS = 352;
/** the last sweep's lamps: when the first comes on; how wide a lamp's pool flares as it lights, and what it settles to for the establishing frame (× its own reach) */
const LAMPS_AT = 1.48, FLARE = 2.3, WIDE = 1.6;
/** what the sky's own light is held at for the establishing frame (kept restrained so the snow and warm pools stay rich); it eases to 1 after */
const HOLD = 1.08;
/** fog density & post haze scale during the establishing reveal so the outer village roofs stay crisp while distant slabs dissolve into night */
const HOLD_FOG = 0.56, HOLD_HAZE = 0.40;
interface Lamp { l: THREE.PointLight; d: number; at: THREE.Vector3; fire: THREE.Mesh[]; on: boolean; due: number; lit: number; pulseT: number }
interface ExtraGlow { meshes: THREE.Mesh[]; at: THREE.Vector3; on: boolean; due: number }

export interface Lure { x: number; z: number; /** how much it builds round itself: half the side of the square (m) */ r: number; /** seconds between sounds */ every: number; /** till the next */ t: number; sound: 'fire' | 'knock' }
export interface HeardOpts {
  /** where things made for the walk hang (the stage's root) */ root: THREE.Object3D;
  /** where the lights are (the scene): the moon is put out, the lamps wait to be heard */ lights: THREE.Object3D;
  /** world Z north of which the north gate & outer roofs catch a crisp cold moonlight edge once the moon arrives */ moonRimZ?: number;
  /** extra emissive-only voxel lanterns / windows (0 PointLights) lit in near-to-far order alongside the lamps */
  extraGlows?: Array<{ meshes: THREE.Mesh[]; at: THREE.Vector3 }>;
  /** her feet */ pos: () => THREE.Vector3;
  /** the middle of the room (the mask is laid round it) */ cx: number; cz: number;
  lures: Lure[];
}

// At first the empty space is above her, an echo of the last frame of the forge.
// As her steps lengthen, let the two sides of the lane enter at the edges.
// The camera follows distance, never the ripples themselves.
export function heardWalkCamera(ho: Pick<HeardOpening, 'follow' | 'wide'>) {
  const { follow: p, wide } = ho, k = wide * wide * (3 - 2 * wide);
  return {
    base: new THREE.Vector3(p.x + 0.48 * (1 - k), 2.65 + 2.95 * k, p.z + 5.85 + 4.55 * k),
    look: new THREE.Vector3(p.x, 1.08 + 0.52 * k, p.z - 1.8 - 4.2 * k),
    fov: 39 + 15 * k,
  };
}

// The gate is the vanishing point during the lift. By the time the sentries
// land, drop just enough to put them on the skyline without losing the floor.
export function heardRevealCamera(cx: number, cz: number, z1: number, k: number): CamKey {
  return {
    pos: [cx, 7.35 - 1.65 * k, z1 + 11.6 - 4.35 * k],
    look: [cx, 1.65 - 0.24 * k, cz - 7.8 + 1.05 * k],
    fov: 47 - 1.5 * k,
  };
}

// ---------------------------------------------------------------- a man as she hears him
type Box = [number, number, number, number, number, number, number];   // x0 y0 z0 x1 y1 z1, tone
// Single mesh per man. First the boots and bent knees, then tunic and
// crooked arms, finally the heads peering over the wall. Each course covers
// the corresponding band, without scaling the whole body to a heartbeat.
function figureMesh(index: number) {
  const lead = index % 2 === 0 ? 1 : -1, crouch = index === 1 ? .17 : index === 0 ? .08 : 0;
  const hip = .74 - crouch, chest = hip + .49, head = chest + .31;
  const boxes: Box[] = [];
  for (const side of [-1, 1]) {
    const forward = side === lead, stride = forward ? .18 : -.18;
    const x = side * (forward ? .2 : .23);
    boxes.push([x - .105, 0, stride - .12, x + .105, .14, stride + .21, .87],
      [x - .09, .12, stride - .095, x + .09, .4, stride + .1, .9],
      [x - .108, .31, stride * .47 - .115, x + .108, hip + .01, stride * .47 + .17, .95]);
  }
  boxes.push([-.29, hip - .15, -.16, .29, hip + .09, .19, .88],
    [-.24, hip + .08, -.13, .24, chest, .23, 1],
    [-.31, chest - .12, -.1, .31, chest + .07, .24, .92]);
  for (const side of [-1, 1]) {
    const x = side * .34, raised = side === lead;
    const y = hip + (raised ? .25 : .06);
    boxes.push([x - .09, y, -.045, x + .09, chest, .16, .87],
      [x - .09, y - .04, .1, x + .09, y + .14, raised ? .53 : .33, 1]);
  }
  boxes.push([-.17, chest + .055, -.044, .17, head + .09, .32, 1],
    [-.21, head - .02, -.08, .21, head + .13, .34, .88],
    [-.083, head + .13, -.045, .083, head + .22, .11, .95]);
  const pos: number[] = [], col: number[] = [], idx: number[] = [], E = 0.045;
  const put = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number[]) => {
    const b = pos.length / 3;
    for (let i = 0; i < 8; i++) { pos.push(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0); col.push(c[0], c[1], c[2]); }
    for (const q of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) idx.push(b + q[0], b + q[1], b + q[2], b + q[0], b + q[2], b + q[3]);
  };
  for (const [x0, y0, z0, x1, y1, z1, t] of boxes) {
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
  private lamps: Lamp[] = []; private extras: ExtraGlow[] = []; private after = -1;
  private fog: THREE.FogExp2 | null = null; private fog0 = 0; private haze0 = 1;
  private blocks: HeardBlocks;
  constructor(private o: HeardOpts) {
    const p = o.pos(); this.last.copy(p); this.follow.copy(p);
    heardBegin(o.cx, o.cz); HEARD.rise = RISE;
    this.blocks = new HeardBlocks(o.root, o.pos);
    HEARDU.uHeardHero.value.set(p.x, p.z, 1.0);
    if (o.moonRimZ != null) HEARDU.uMoonRimZ.value = o.moonRimZ;
    HEARDU.uMoonRim.value = 0;
    const sc = o.lights as THREE.Scene;
    if (sc.fog && (sc.fog as THREE.FogExp2).isFogExp2) { this.fog = sc.fog as THREE.FogExp2; this.fog0 = this.fog.density; }
    this.haze0 = LOOK_TUNER.hazeMul;
    // the block she stands on, and the ones touching it
    heardPing(p.x, p.z, { max: 1.0, speed: RING_SPEED * 2, line: 0, late: 1 });
    // the world she hears has no moon: no key light (so no cast shadows), and no lamp until its own block is heard
    o.lights.updateMatrixWorld(true);
    let brazierIdx = 0;
    o.lights.traverse(c => {
      const dl = c as THREE.DirectionalLight, pl = c as THREE.PointLight;
      if (dl.isDirectionalLight && dl.castShadow) { this.keys.push({ l: dl, i: dl.intensity }); dl.intensity = 0; }
      else if (dl.isDirectionalLight || (c as THREE.HemisphereLight).isHemisphereLight) { this.skies.push({ l: dl, i: dl.intensity }); dl.intensity *= AMBIENT; }   // (so what she hears can be read without it)
      else if (pl.isPointLight && !pl.userData.pad && pl.distance > 0.05 && pl.intensity > 0.01) {
        // (their intensity flickers every frame, so a lamp is put out by its reach; a brazier's fire goes with its light)
        const fire = brazierFlames(pl) ?? [];
        const k: Lamp = { l: pl, d: pl.distance, at: pl.getWorldPosition(new THREE.Vector3()), fire, on: false, due: -1, lit: -1, pulseT: fire.length >= 2 ? 1.4 + (brazierIdx++) * 0.85 : 999 };
        this.lamps.push(k); pl.distance = 0.01; for (const f of k.fire) f.visible = false;
      }
    });
    for (const eg of o.extraGlows ?? []) {
      for (const m of eg.meshes) m.visible = false;
      this.extras.push({ meshes: eg.meshes, at: eg.at.clone(), on: false, due: -1 });
    }
    this.off = onUpdate(dt => this.update(dt));
  }
  /** a lamp comes on (in the last sweep: with a flare — its pool of light starts wide and settles) */
  private light(k: Lamp, flare = false) { if (k.on) return; k.on = true; k.lit = flare ? 0 : -1; k.l.distance = k.d * (flare ? FLARE : 1); for (const f of k.fire) f.visible = true; }
  private lightExtra(e: ExtraGlow) { if (e.on) return; e.on = true; for (const m of e.meshes) m.visible = true; }
  private clarity(k: number) {
    if (this.fog) this.fog.density = this.fog0 * (1 + (HOLD_FOG - 1) * k);
    LOOK_TUNER.hazeMul = this.haze0 * (1 + (HOLD_HAZE - 1) * k);
  }
  /** the flares settle (0.5 s to the wide pool the establishing frame keeps), and after the sweep ease back to what the lamps really are */
  private glow(dt: number) {
    if (this.after >= 0) this.after += dt;
    const back = this.after < 0 ? 0 : Math.min(1, this.after / 3.5);
    for (const k of this.lamps) {
      if (k.lit < 0) continue;
      k.lit += dt; const s = THREE.MathUtils.smoothstep(k.lit, 0, .42);
      k.l.distance = k.d * (1 + (FLARE - 1 + (WIDE - FLARE) * s) * (1 - back));
      if (back >= 1) k.lit = -1;
    }
    if (this.after >= 0) {
      this.moon(1, HOLD + (1 - HOLD) * back, 1 - back);
      this.clarity(1 - back);
    }
    if (back >= 1) this.after = -1;
  }
  private moon(k: number, hold = HOLD, rim = k) {
    for (const m of this.keys) m.l.intensity = m.i * k;
    for (const s of this.skies) s.l.intensity = s.i * (AMBIENT + (hold - AMBIENT) * k);
    if (this.o.moonRimZ != null) HEARDU.uMoonRim.value = rim;
  }
  private update(dt: number) {
    if (this.dead) return;
    this.glow(dt);
    if (!HEARD.on) return;
    const p = this.o.pos(); this.t += dt;
    this.follow.lerp(p, 1 - Math.exp(-dt * 5));
    this.wide += (Math.min(1, this.walked / 6.5) - this.wide) * (1 - Math.exp(-dt * 1.6));
    HEARDU.uHeardHero.value.set(p.x, p.z, 1.0);
    if (this.walking) this.walk(dt, p);
    if (this.figT >= 0) this.beat(dt);
    if (this.closeT >= 0 && this.closing(dt)) return;
    heardUpdate(dt);
    this.blocks.update(dt);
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
      heardPing(p.x, p.z, { max: m, nz: n, speed: RING_SPEED, line: 0.72, late: 4, trails: 3, ripple: true, tint: 'cold' });
      heardPing(p.x, p.z, { max: n + 3.0, speed: RING_SPEED * 1.5, line: 0, late: 1, wx: 1.3 });   // (the road first)
      this.blocks.footstepSplash(p.x, p.z);
      audio.any('ub_land2_', { gain: 0.15, rate: 1.12, jitter: 0.1, bus: 'hero' });
      audio.tone(72, 0.16, { to: 42, gain: 0.14 });
      for (let i = 0; i < 2; i++) audio.any('ui_tap', { gain: 0.045, rate: 0.72 + 0.1 * i, jitter: 0.06, delay: 0.2 + 0.13 * i });   // (blocks locking in)
    }
    // Heard yard braziers emit a small warm acoustic ring every ~3.4 s (their light/flames stay off until the sweep)
    for (const k of this.lamps) {
      if (k.fire.length < 2 || k.on) continue;
      if (!heardAt(k.at.x, k.at.z)) continue;
      k.pulseT -= dt;
      if (k.pulseT <= 0) {
        k.pulseT = 3.4;
        this.blocks.brazierPulse(k.at.x, k.at.z);
        const far = Math.hypot(k.at.x - p.x, k.at.z - p.z), att = Math.max(0, 1 - far / 22);
        const pan = Math.max(-1, Math.min(1, (k.at.x - p.x) / 10));
        audio.any('ub_fire_', { gain: 0.04 + 0.12 * att * att, jitter: 0.08, pan });
      }
    }
    for (const l of this.o.lures) {
      l.t -= dt; if (l.t > 0) continue;
      l.t = l.every;
      heardPing(l.x, l.z, { max: l.r, speed: RING_SPEED * 3.2, line: 0.78, late: 2, trails: 2, ripple: true, tint: 'cold' });
      const far = Math.hypot(l.x - p.x, l.z - p.z), k = Math.max(0, 1 - far / 30), pan = Math.max(-1, Math.min(1, (l.x - p.x) / 10));
      if (l.sound === 'knock') cue('hollow', 0.12 + 0.5 * k * k);
      else audio.any('ub_fire_', { gain: 0.05 + 0.3 * k * k, jitter: 0.06, pan });
    }
  }
  /** she has stopped. After `delay` s of nothing: one heartbeat, one man — in the order given */
  listen(at: Array<{ x: number; z: number; yaw: number }>, delay = 0.7) {
    this.walking = false; this.figT = 0; this.beatN = -1;
    for (const [i, a] of at.entries()) {
      const m = figureMesh(i); m.position.set(a.x, 0, a.z); m.rotation.y = a.yaw; m.scale.setScalar(FIG_SCALE); this.o.root.add(m);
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
        // (the ring is only its line + red 3D pulse blocks: the ground under him and the wall before him stay unheard)
        if (f.shown && !f.gone && this.closeT < 0) {
          heardPing(f.x, f.z, { max: 2.1, speed: RING_SPEED * 1.85, line: 0.95, late: 0, mute: true, isEcho: true, ripple: true, tint: 'red', trails: 2 });
          this.blocks.heartbeatRing(f.x, f.z);
        }
      }
    }
    HEARDU.uHeardFig.value = live ? 0.78 + 0.6 * e : 0;
    for (const f of this.figs) if (f.shown && !f.gone) f.m.scale.y = FIG_SCALE * (1 + .014 * e);
  }
  /** this one has come over the wall for real (or the scene was cut short): his figure goes */
  dropFigure(i: number) { const f = this.figs[i]; if (f && !f.gone) { f.gone = true; f.shown = true; f.m.visible = false; } }
  /** the great ring from where she stands: the ground runs out block by block, houses assemble from flying cubes near to far, the walls
   *  cover the red figures, the lamps come on one by one, the moon arrives. About 2.85 s; the mask is off at the end of it */
  complete(x: number, z: number) {
    if (this.closeT >= 0 || !HEARD.on) return;
    this.walking = false; this.closeT = 0; this.closeAt.set(x, 0, z);
    this.blocks.clearHeartbeats();
    HEARD.rise = 13; HEARDU.uHeardGlow.value = 0.58;
    heardPing(x, z, { max: 80, speed: CLOSE_SPEED, line: 0.9, bold: true, late: 1, chunk: 4, trails: 3, ripple: true, tint: 'cold' });
    this.blocks.footstepSplash(x, z);
    for (const f of this.figs) f.wallAt = Math.max(Math.abs(f.x - x), Math.abs(f.z - z)) / CLOSE_SPEED + 0.36;
    // the lamps and emissive lanterns come on one at a time, strictly near to far:
    // near braziers (SW, SE) → far braziers (NW, NE) → north gate lanterns (left, right) → outer house lanterns → distant embers
    const gateZ = (this.o.moonRimZ ?? -11.5) - 1.7;
    const tierOf = (at: THREE.Vector3, fireN: number) =>
      fireN === 0 ? 400
      : fireN >= 2 ? (at.z > 0 ? 0 : 100)
      : at.z > gateZ ? 200 : 300;
    type Item = { kind: 'lamp'; k: Lamp; score: number } | { kind: 'extra'; e: ExtraGlow; score: number };
    const items: Item[] = [
      ...this.lamps.filter(k => !k.on).map(k => ({ kind: 'lamp' as const, k, score: tierOf(k.at, k.fire.length) - k.at.z * 0.5 + (k.at.x > x ? 0.5 : 0) })),
      ...this.extras.filter(e => !e.on).map(e => ({ kind: 'extra' as const, e, score: tierOf(e.at, 1) - e.at.z * 0.5 + (e.at.x > x ? 0.5 : 0) })),
    ].sort((a, b) => a.score - b.score);
    let n = 0;
    for (const it of items) {
      const due = LAMPS_AT + 0.115 * n++;
      if (it.kind === 'lamp') it.k.due = due; else it.e.due = due;
    }
    // a low swell under it, and the blocks landing: a run of taps climbing in pitch
    audio.tone(58, 1.9, { to: 30, gain: 0.52 });
    for (let i = 0; i < 20; i++) audio.any('ui_tap', { gain: 0.065 + 0.004 * i, rate: 0.6 + 0.045 * i, delay: 0.12 + 0.11 * i });
  }
  /** the last sweep, each frame; true once it is over (the mask is off) */
  private closing(dt: number) {
    const t = this.closeT += dt;
    if (t > 1.75) HEARD.rise = 28;
    // past the texture: the far houses and the hills go up a course at a time from 1.6 s, then the sky
    HEARDU.uHeardFar.value = t < 1.6 ? -1 : t > 2.4 ? 1e4 : Math.floor((t - 1.6) / HEARD_BEAT) * 0.84;
    HEARDU.uHeardSky.value = THREE.MathUtils.smoothstep(t, 2.09, 2.63);
    // the wall in front of each figure rises and covers him: knees, chest, head
    for (const f of this.figs) {
      if (f.gone || !f.shown) continue;
      const s = Math.floor((t - f.wallAt) / 0.15);
      if (s >= 3) { f.gone = true; f.m.visible = false; } else if (s >= 0) f.m.geometry.setDrawRange([6, 13, 16][s] * 72, Infinity);
    }
    for (const k of this.lamps) if (!k.on && k.due >= 0 && t >= k.due) { this.light(k, true); audio.any('ub_fire_', { gain: 0.2, jitter: 0.08 }); }
    for (const e of this.extras) if (!e.on && e.due >= 0 && t >= e.due) { this.lightExtra(e); audio.any('ub_fire_', { gain: 0.14, jitter: 0.08 }); }
    if (t > LAMPS_AT) HEARD.bloom = true;
    // the moon (and its cold roof rim) comes up as the lamps light; fog clears so outer roofs stay crisp
    const mk = THREE.MathUtils.smoothstep(t, 1.65, 2.53);
    this.moon(mk);
    this.clarity(mk);
    if (t > 2.25) heardAll(2);
    if ((HEARD.pending === 0 && t > 2.75) || t > 3.15) { this.finish(); return true; }
    return false;
  }
  /** the mask off now (the sweep done, or the scene skipped): the moon and every lamp as they were, the figures gone */
  finish() {
    this.walking = false; this.figT = -1; this.closeT = -1;
    this.blocks.clear();
    for (const f of this.figs) { f.m.removeFromParent(); f.m.geometry.dispose(); (f.m.material as THREE.Material).dispose(); }
    this.figs.length = 0;
    // (cut short before the sweep: everything as it really is, at once; after the sweep: the frame it ended on, easing back)
    const swept = this.lamps.some(k => k.lit >= 0);
    this.moon(1, swept ? HOLD : 1, swept ? 1 : 0);
    this.clarity(swept ? 1 : 0);
    for (const k of this.lamps) this.light(k);
    for (const e of this.extras) this.lightExtra(e);
    if (HEARD.on) heardEnd();
    if (this.after < 0 && swept) this.after = 0;
  }
  dispose() {
    if (this.dead) return;
    this.finish(); this.dead = true; this.off();
    this.blocks.dispose();
    for (const k of this.lamps) { k.l.distance = k.d; for (const f of k.fire) f.visible = true; }
    for (const e of this.extras) for (const m of e.meshes) m.visible = true;
    this.moon(1, 1, 0); this.clarity(0);
    HEARDU.uMoonRim.value = 0;
  }
}
