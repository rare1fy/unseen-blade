// 12-05 美术专项 A1 开场「黑屏走路搭世界」 (the mask itself: look/heardWorld.ts).
// After the opening CG's last card the snowy village is not shown: the screen is black, she stands on a small patch of ground and
// the player walks her. Each step is a sound — a ring runs out from her feet and the blocks it reaches come in and stay, what
// stands on them climbing a course at a time. Things with a voice of their own (the braziers, a wind chime on the far gate) sound
// now and then and build a little round themselves, so there is somewhere to walk to. Where she used to stop and listen, the
// ambushers are heard first — red figures behind walls not yet there, beating like a pulse — then they come over the walls and
// one great ring fills the world in. From there the mask is off and the game is the game it was.
// show.ts owns the flow (startPrologue); this file is the walk's own state: the steps, the lures, the figures, the last sweep.
import * as THREE from 'three';
import { HEARD, HEARDU, heardBegin, heardPing, heardUpdate, heardAll, heardEnd } from '../look/heardWorld';
import { onUpdate } from '../engine/world';
import { audio } from '../../audio/audio';
import { preferences } from '../../platform/preferences';

const PREF = 'ub.heardOpen';
/** the switch (kept on this device): on = the black walk, off = the old cutscene (her back, walking in unhurried) */
export const heardOpeningOn = () => preferences.get(PREF) !== '0';
export function setHeardOpening(on: boolean) { preferences.set(PREF, on ? '1' : '0'); }

/** she walks, she doesn't run (m/s) */
export const HEARD_WALK_SPEED = 1.6;
/** how far up the lane the listening spot is (the old cutscene's was 6.5 m: a longer walk, since the walk is now the scene) */
export const HEARD_WALK_DIST = 8.4;
const STRIDE = 0.95;
/** the last sweep (m/s); how much larger than life the heard figures are drawn */
const CLOSE_SPEED = 24, FIG_SCALE = 1.5;

export interface Lure { x: number; z: number; /** how much it builds round itself (m) */ r: number; /** seconds between sounds */ every: number; /** till the next */ t: number; sound: 'fire' | 'chime' }
export interface HeardOpts {
  /** where things made for the walk hang (the stage's root) */ root: THREE.Object3D;
  /** her feet */ pos: () => THREE.Vector3;
  /** the middle of the room (the mask is laid round it) */ cx: number; cz: number;
  lures: Lure[];
  /** a wind chime to hang (its top, under a lintel): the first lure with sound 'chime' is its voice */ chime?: THREE.Vector3;
}

// ---------------------------------------------------------------- the pieces: a figure heard through a wall, a wind chime
type Box = [number, number, number, number, number, number, number];   // x0 y0 z0 x1 y1 z1, tone
/** boxes → one geometry (positions + a grey per box as vertex colour); 7 cm lines, nothing slanted */
function boxesGeo(boxes: Box[], tint?: (tone: number) => [number, number, number]) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (const [x0, y0, z0, x1, y1, z1, tone] of boxes) {
    const b = pos.length / 3, c = tint ? tint(tone) : [tone, tone, tone];
    for (let i = 0; i < 8; i++) { pos.push(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0); col.push(c[0], c[1], c[2]); }
    for (const q of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) idx.push(b + q[0], b + q[1], b + q[2], b + q[0], b + q[2], b + q[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** a man as she hears him: legs, trunk, arms, a wrapped head, a blade held out (faces +z). Pure red, two tones — the final pass
 *  knows the colour and lets it through the dark (HEARDU.uHeardFig) */
const FIGURE: Box[] = [
  [-0.21, 0, -0.105, -0.035, 0.7, 0.105, 0.86], [0.035, 0, -0.105, 0.21, 0.7, 0.105, 0.86],
  [-0.28, 0.7, -0.14, 0.28, 1.26, 0.14, 1], [-0.455, 0.63, -0.105, -0.28, 1.26, 0.105, 0.86], [0.28, 0.63, -0.105, 0.455, 1.26, 0.105, 0.86],
  [-0.175, 1.295, -0.175, 0.175, 1.61, 0.175, 1], [-0.21, 1.505, -0.21, 0.21, 1.645, 0.21, 0.86],
  [0.315, 0.84, 0.105, 0.385, 0.91, 0.98, 1],
];
function figureMesh() {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false, transparent: true, side: THREE.DoubleSide, depthFunc: THREE.AlwaysDepth, depthWrite: true });
  const m = new THREE.Mesh(boxesGeo(FIGURE, t => [t, 0.062 * t, 0.045 * t]), mat);
  m.renderOrder = 9999; m.frustumCulled = false; m.visible = false;
  return m;
}
/** a small bronze wind chime on a bracket (the top of the group is where it hangs): cord, bell, rim, a red paper strip under it */
function chimeGroup() {
  const g = new THREE.Group(), sway = new THREE.Group();
  const part = (boxes: Box[], color: number) => new THREE.Mesh(boxesGeo(boxes), new THREE.MeshLambertMaterial({ color, vertexColors: true, side: THREE.DoubleSide }));
  g.add(part([[-0.035, -0.07, 0, 0.035, 0, 0.28, 0.8]], 0x6a4a30));
  sway.add(part([[-0.0175, -0.28, -0.0175, 0.0175, 0, 0.0175, 0.7]], 0x2a2420));
  sway.add(part([[-0.07, -0.42, -0.07, 0.07, -0.28, 0.07, 1], [-0.105, -0.455, -0.105, 0.105, -0.42, 0.105, 0.8]], 0xb89048));
  sway.add(part([[-0.035, -0.7, -0.0175, 0.035, -0.455, 0.0175, 1]], 0xb83a2c));
  sway.position.set(0, -0.07, 0.245); g.add(sway);
  return { g, sway };
}

export class HeardOpening {
  /** the black walk: she moves and nothing else; false from the moment she stops to listen */
  walking = true;
  /** metres walked in the dark; seconds since it began; seconds she has stood still */
  walked = 0; t = 0; still = 0;
  /** 1 while the camera leans in on her, eased to 0 once the world is whole */
  camK = 1;
  private off: () => void; private dead = false;
  private last = new THREE.Vector3(); private sinceStep = STRIDE * 0.55; private steps = 0;
  private figs: Array<{ m: THREE.Mesh; at: number; x: number; z: number; rung: boolean }> = []; private figT = -1; private beatN = -1;
  private chime: { g: THREE.Group; sway: THREE.Group } | null = null; private chimeKick = 0;
  private closeT = -1;
  constructor(private o: HeardOpts) {
    const p = o.pos(); this.last.copy(p);
    heardBegin(o.cx, o.cz);
    HEARDU.uHeardHero.value.set(p.x, p.z, 1.0);
    // the patch she stands on
    heardPing(p.x, p.z, { max: 1.3, speed: 2.6, line: 0, jitter: 0.1 });
    if (o.chime) { this.chime = chimeGroup(); this.chime.g.position.copy(o.chime); o.root.add(this.chime.g); }
    this.off = onUpdate(dt => this.update(dt));
  }
  private update(dt: number) {
    if (this.dead) return;
    this.t += dt;
    if (this.chime) { this.chimeKick = Math.max(0, this.chimeKick - dt * 0.9); this.chime.sway.rotation.z = Math.sin(this.t * 5.2) * (0.05 + 0.3 * this.chimeKick); }
    if (!HEARD.on) { this.camK = Math.max(0, this.camK - dt * 1.6); return; }
    const p = this.o.pos();
    HEARDU.uHeardHero.value.set(p.x, p.z, 1.0);
    if (this.walking) this.walk(dt, p);
    if (this.figT >= 0) this.beat(dt);
    if (this.closeT >= 0) {
      // the last sweep: the sky and the far hills come in four steps behind the ring; then the mask is done with
      this.closeT += dt; this.camK = Math.max(0, this.camK - dt * 1.6);
      HEARDU.uHeardSky.value = Math.floor(Math.max(0, Math.min(1, (this.closeT - 1.25) / 0.6)) * 4) / 4;
      if (this.closeT > 1.7) heardAll(0.2);
      if ((HEARD.pending === 0 && this.closeT > 1.9) || this.closeT > 3.6) { this.finish(); return; }
    }
    heardUpdate(dt);
  }
  private walk(dt: number, p: THREE.Vector3) {
    const d = Math.hypot(p.x - this.last.x, p.z - this.last.z); this.last.copy(p);
    if (d > 1e-4 && d < 2) { this.walked += d; this.sinceStep += d; this.still = 0; } else this.still += dt;
    if (this.sinceStep >= STRIDE) {
      // a step: her hearing opens a little further with each (the lane, then what stands by it, then the walls)
      this.sinceStep -= STRIDE; this.steps++;
      heardPing(p.x, p.z, { max: Math.min(11.2, 3.2 + 0.95 * this.steps), speed: 7.5, line: 0.8, jitter: 0.26, chunk: 2 });
      audio.any('ub_land2_', { gain: 0.15, rate: 1.12, jitter: 0.1, bus: 'hero' });
      for (let i = 0; i < 2; i++) audio.any('ui_tap', { gain: 0.045, rate: 0.72 + 0.1 * i, jitter: 0.06, delay: 0.2 + 0.13 * i });   // (blocks settling)
    }
    for (const l of this.o.lures) {
      l.t -= dt; if (l.t > 0) continue;
      l.t = l.every;
      heardPing(l.x, l.z, { max: l.r, speed: 4.5, line: 0.75, jitter: 0.32, chunk: 2 });
      const far = Math.hypot(l.x - p.x, l.z - p.z), k = Math.max(0, 1 - far / 30), pan = Math.max(-1, Math.min(1, (l.x - p.x) / 10));
      if (l.sound === 'chime') { this.chimeKick = 1; audio.any('ub_exit_chime_', { gain: 0.08 + 0.42 * k * k, jitter: 0.03, pan }); }
      else audio.any('ub_fire_', { gain: 0.05 + 0.3 * k * k, jitter: 0.06, pan });
    }
  }
  /** she has stopped: the ambushers are heard where they wait, one after another, and beat like a pulse */
  listen(at: Array<{ x: number; z: number; yaw: number }>, delay = 0.12) {
    this.walking = false; this.figT = 0; this.beatN = -1;
    for (const [i, a] of at.entries()) {
      const m = figureMesh(); m.position.set(a.x, 0, a.z); m.rotation.y = a.yaw; m.scale.setScalar(FIG_SCALE); this.o.root.add(m);
      this.figs.push({ m, at: delay + i * 0.17, x: a.x, z: a.z, rung: false });
    }
  }
  private beat(dt: number) {
    this.figT += dt;
    // lub-dub every 0.82 s: the figures swell and brighten on it
    const P = 0.82, ph = this.figT % P, n = Math.floor(this.figT / P);
    const e = Math.max(Math.exp(-ph / 0.11), ph > 0.2 ? 0.7 * Math.exp(-(ph - 0.2) / 0.11) : 0);
    if (n !== this.beatN && this.figs.some(f => f.m.visible)) {
      this.beatN = n;
      audio.tone(60, 0.2, { to: 36, gain: 0.6 }); audio.tone(52, 0.18, { to: 32, gain: 0.42, delay: 0.2 });
      // (each beat is a sound too: a ring round each of them)
      for (const f of this.figs) if (f.m.visible) heardPing(f.x, f.z, { max: 2.6, speed: 7, line: 1, jitter: 0.08 });
    }
    HEARDU.uHeardFig.value = this.figs.some(f => f.m.visible) ? 0.5 + 0.8 * e : 0;
    for (const f of this.figs) {
      if (!f.rung && this.figT >= f.at) {
        f.rung = true; f.m.visible = true;
        heardPing(f.x, f.z, { max: 1.7, speed: 4, line: 1, jitter: 0.12 });
      }
      if (f.m.visible) f.m.scale.setScalar(FIG_SCALE * (1 + 0.07 * e));
    }
  }
  /** this one has come over the wall for real: his figure goes */
  dropFigure(i: number) { const f = this.figs[i]; if (f) { f.rung = true; f.m.visible = false; } }
  /** the great ring from where she stands: everything is heard, quickly */
  complete(x: number, z: number) {
    if (this.closeT >= 0 || !HEARD.on) return;
    this.walking = false; this.closeT = 0; HEARD.rise = 14;
    heardPing(x, z, { max: 80, speed: CLOSE_SPEED, line: 1, jitter: 0.34, chunk: 4 });
    // a low swell under it, and the blocks landing: a run of taps climbing in pitch
    audio.tone(58, 1.3, { to: 30, gain: 0.5 });
    for (let i = 0; i < 14; i++) audio.any('ui_tap', { gain: 0.07 + 0.004 * i, rate: 0.62 + 0.05 * i, delay: 0.12 + 0.105 * i });
  }
  /** the mask off now (the sweep done, or the scene skipped); what was made for the dark goes, the chime stays on its gate */
  finish() {
    this.walking = false; this.figT = -1; this.closeT = -1;
    for (const f of this.figs) { f.m.removeFromParent(); f.m.geometry.dispose(); (f.m.material as THREE.Material).dispose(); }
    this.figs.length = 0;
    if (HEARD.on) heardEnd();
  }
  dispose() {
    if (this.dead) return;
    this.finish(); this.dead = true; this.off(); this.camK = 0;
    if (this.chime) { this.chime.g.removeFromParent(); this.chime.g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); this.chime = null; }
  }
}
