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
// come on one after another, the moon and its shadows arrive — and the whole village stands there. Then the doors open.
// show.ts owns the flow (startPrologue); this file is the walk's own state.
import * as THREE from 'three';
import type { BattleActor } from '../bestiary/battle';
import { walkPhase } from './heroWalk';
import { heardFigure } from './heardFigure';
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
// Each heel touches on the half-cycle. The shorter response of the second
// step leaves room for the first to return from the sides of the alley.
export function heelStrike(prev: number | undefined, phase: number | undefined) {
  if (prev == null || phase == null) return;
  if (phase < prev) return 'L';
  if (prev < .5 && phase >= .5) return 'R';
}
/** a block ring every two beats (m/s); a course every ~1.7 beats; how much the sky's own light is lifted while there is no moon */
const RING_SPEED = 0.84 / (2 * HEARD_BEAT), RISE = 8.2, AMBIENT = 1.9;
/** the last sweep (m/s) and the spacing between the three footfalls (s) */
const CLOSE_SPEED = 15.5, PULSE = 0.8;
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
  actor: BattleActor;
  /** her feet */ pos: () => THREE.Vector3;
  /** the middle of the room (the mask is laid round it) */ cx: number; cz: number;
  lures: Lure[];
}

// At first the empty space is above her, an echo of the last frame of the forge.
// As her steps lengthen, let the two sides of the lane enter at the edges.
// The camera follows distance, never the ripples themselves.
export function heardWalkCamera(ho: Pick<HeardOpening, 'follow' | 'wide'> & { t?: number }) {
  const { follow: p, wide } = ho, k = wide * wide * (3 - 2 * wide);
  // A single dolly as the gate answers. It comes to rest even if the player never moves.
  const breath = THREE.MathUtils.smoothstep(ho.t ?? 0, .45, 4.2) * (1 - k);
  const side = THREE.MathUtils.smoothstep(Math.abs(p.x), 2.5, 8);
  return {
    base: new THREE.Vector3(p.x * (1 - side * .18) + (2.52 + .76 * breath - .58 * k) * (1 - side * .65), 3.24 + .97 * k, p.z + 6.32 + 2.36 * k - .18 * breath),
    look: new THREE.Vector3(p.x * (1 - side * .19) + .6 - .38 * k, 1.61 - .18 * k, p.z - 2.32 - 2.78 * k),
    fov: 42 + 5 * k + 7 * side,
  };
}

// The gate is the vanishing point during the lift. By the time the sentries
// land, drop just enough to put them on the skyline without losing the floor.
export function heardRevealCamera(cx: number, cz: number, z1: number, k: number): CamKey {
  return {
    pos: [cx + 2.6 - 1.3 * k, 6.7 - 2.1 * k, z1 + 6.25 - 5.55 * k],
    look: [cx, 1.60 - 0.52 * k, cz - 7.8 + 2.95 * k],
    fov: 45 - 3.5 * k,
  };
}

interface Fig {
  shadow: ReturnType<typeof heardFigure>;
  at: number; x: number; z: number; shown: boolean; gone: boolean; wallAt: number;
}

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
  private last = new THREE.Vector3(); private phase?: number; private steps = 0;
  private figs: Fig[] = []; private figT = -1;
  private closeT = -1; private closeAt = new THREE.Vector3();
  /** the moon (and what else casts shadows) as it was; the lamps: as they were, and whether each is lit yet */
  private keys: Array<{ l: THREE.DirectionalLight; i: number }> = [];
  private skies: Array<{ l: THREE.Light; i: number }> = [];
  private lamps: Lamp[] = []; private extras: ExtraGlow[] = []; private after = -1;
  private fog: THREE.FogExp2 | null = null; private fog0 = 0; private haze0 = 1;
  private blocks: HeardBlocks;
  constructor(private o: HeardOpts) {
    const p = o.pos(); this.last.copy(p); this.follow.copy(p);
    heardBegin(o.cx, o.cz); HEARD.rise = RISE; HEARDU.uHeardGlow.value = .46; HEARDU.uHeardWalk.value = 1;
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
    if (this.knockAt >= 0) {
      const age = this.t - this.knockAt;
      for (const k of this.lamps) if (k.l.userData.heardGate && !k.on) {
        // Never undo the first lamp on a second knock.
        const reach = 21 * THREE.MathUtils.smoothstep(age, .44, 1.12);
        k.l.distance = Math.max(k.l.distance, reach);
        if (age >= 1.02) for (const m of k.fire) m.visible = true;
      }
    }
    if (this.figT >= 0) this.beat(dt);
    if (this.closeT >= 0 && this.closing(dt)) return;
    heardUpdate(dt);
    this.blocks.update(dt);
  }
  private knockAt = -1;
  /** Held input never competes with the scripted response to the far knock. */
  get listenTilt() {
    if (this.knockAt < 0 || !this.walking) return 0;
    const t = this.t - this.knockAt;
    return THREE.MathUtils.smoothstep(this.still, .16, .4) * THREE.MathUtils.smoothstep(t, .07, .48)
      * (1 - THREE.MathUtils.smoothstep(t, 1.06, 1.94));
  }
  private walk(dt: number, p: THREE.Vector3) {
    const d = Math.hypot(p.x - this.last.x, p.z - this.last.z); this.last.copy(p);
    if (d > 1e-4 && d < 2) { this.walked += d; this.still = 0; } else this.still += dt;
    const phase = walkPhase(this.o.actor);
    const side = heelStrike(this.phase, phase);
    this.phase = phase;
    if (side && d > 1e-4 && d < 2) {
      const foot = this.o.actor.bonePos('foot' + side);
      const heavy = this.steps++ % 2 === 0;
      const pan = THREE.MathUtils.clamp((foot.x - p.x) * .6, -.22, .22);
      audio.any('ub_land2_', { gain: heavy ? .21 : .15, rate: heavy ? 1 : 1.09, jitter: .04, pan, bus: 'hero', pri: 2 });
      this.blocks.footstepSplash(foot.x, foot.z);
      if (heavy) {
        const stride = (this.steps + 1) / 2;
        const m = Math.min(15.5, 5.8 + 1.9 * stride), n = Math.min(AHEAD, 3.6 + 1.3 * stride);
        heardPing(foot.x, foot.z, { max: m, nz: n, speed: RING_SPEED, line: .61, late: 2, trails: 1, ripple: true });
        heardPing(foot.x, foot.z, { max: n + 3, nz: n, speed: RING_SPEED * 1.5, line: 0, late: 1, wx: 1.3, isEcho: true });
      } else {
        heardPing(foot.x, foot.z, { max: 2.85, speed: 5.6, line: .32, mute: true, isEcho: true });
      }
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
      heardPing(l.x, l.z, { max: l.r, nz: 3.45, speed: RING_SPEED * 3.2, line: .38, late: 1, ripple: true, tint: l.sound === 'fire' ? 'warm' : 'cold' });
      const far = Math.hypot(l.x - p.x, l.z - p.z), k = Math.max(0, 1 - far / 30), pan = Math.max(-1, Math.min(1, (l.x - p.x) / 10));
      if (l.sound === 'knock') {
        audio.any('ub_cut_light_', { gain: .10 + .28 * k * k, rate: .54, pan });
        // In the listening world the first lamp catches the grain of the leaves;
        // its partner and the light in the yard wait for the big sweep.
        if (this.knockAt < 0) {
          // Echoes meet in the ruts, the shoulders of the lane light up a beat
          // apart. The two eaves and most of the yard still wait for her feet.
          heardPing(l.x - 1.65, l.z + 2.8, { max: 4.2, nz: 2.52, speed: 5.2, line: .16, late: 2, isEcho: true });
          heardPing(l.x + 2.2, l.z + 6.8, { max: 2.7, speed: 3.8, line: .18, late: 1, isEcho: true });
          heardPing(p.x - .84, p.z - .85, { max: 2.52, speed: 3.8, line: .24, late: 2, isEcho: true });
        }
        this.knockAt = this.t;
        // A knock returns down the snowy threshold. Keep the flanks in
        // darkness until the listener has located all three sentries.
        heardPing(l.x, l.z, { max: Math.max(10, p.z - l.z + .84), nz: 1.6, wx: 1.72, speed: 13, line: .22, isEcho: true, late: 1 });
      } else audio.any('ub_fire_', { gain: 0.05 + 0.3 * k * k, jitter: 0.06, pan });
    }
  }
  /** she has stopped. After `delay` s of nothing: one heartbeat, one man — in the order given */
  listen(at: Array<{ actor: BattleActor; x: number; z: number; yaw: number }>, delay = 0.7) {
    this.walking = false; this.figT = 0;
    this.blocks.hush();
    for (const [i, a] of at.entries()) {
      const shadow = heardFigure(a.actor, a.x, a.z, a.yaw);
      this.o.root.add(shadow.root);
      this.figs.push({ shadow, at: delay + i * PULSE, x: a.x, z: a.z, shown: false, gone: false, wallAt: Infinity });
    }
  }
  private beat(dt: number) {
    this.figT += dt;
    const p = this.o.pos();
    for (const [i, f] of this.figs.entries()) {
      const age = this.figT - f.at;
      if (age < 0 || f.gone) continue;
      if (!f.shown) {
        f.shown = true; this.heardFig = i;
        const pan = THREE.MathUtils.clamp((f.x - p.x) / 3.5, -.86, .86);
        audio.any(i === 1 ? 'ub_skid_' : 'ub_land2_', { gain: .23, rate: .81 + i * .055, pan, pri: 2 });
        audio.tone(61, .16, { to: 42, gain: .34 });
        audio.tone(52, .12, { to: 38, gain: .19, delay: .18 });
        heardPing(f.x, f.z, { max: 1.8, speed: 5.2, line: .34, mute: true, isEcho: true, tint: 'red', chunk: 1 });
      }
      const cover = THREE.MathUtils.smoothstep(this.closeT - f.wallAt, 0, .54);
      if (cover >= 1) this.dropFigure(i);
      else f.shadow.update(age, 3.5 * cover - .05, dt);
    }
  }
  dropFigure(i: number) {
    const f = this.figs[i];
    if (f && !f.gone) { f.gone = true; f.shadow.root.visible = false; }
  }
  /** the great ring from where she stands: the ground runs out block by block, houses take shape near to far, the walls
   *  cover the red figures, the lamps come on one by one, the moon arrives. About 2.85 s; the mask is off at the end of it */
  complete(x: number, z: number) {
    if (this.closeT >= 0 || !HEARD.on) return;
    this.walking = false; this.closeT = 0; this.closeAt.set(x, 0, z);
    HEARD.rise = 13; HEARDU.uHeardGlow.value = 0.58;
    heardPing(x, z, { max: 80, speed: CLOSE_SPEED, line: .53, bold: true, late: 1, chunk: 4, trails: 1, ripple: true, tint: 'cold' });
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
    this.heardFig = -1;
    cue('heardBreath', .84);
  }
  /** the last sweep, each frame; true once it is over (the mask is off) */
  private closing(dt: number) {
    const t = this.closeT += dt;
    if (t > 1.75) HEARD.rise = 28;
    // past the texture: the far houses and the hills go up a course at a time from 1.6 s, then the sky
    HEARDU.uHeardFar.value = t < 1.6 ? -1 : t > 2.4 ? 1e4 : Math.floor((t - 1.6) / HEARD_BEAT) * 0.84;
    HEARDU.uHeardSky.value = THREE.MathUtils.smoothstep(t, 2.09, 2.63);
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
    for (const f of this.figs) f.shadow.dispose();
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
