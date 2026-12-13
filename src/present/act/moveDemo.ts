// 刀谱演示（11-18 初版 → act-259 全面校准）：
// 拿到一本新刀谱或在招式谱里点开招式时，主角身边出现半透明幻影和淡红虚影敌人，严格按真实引擎状态机与按法完整演一遍；
// 同时右下角 HUD 按钮同步按压 / 长按蓄力 / 翻面提示，确保 16 本专属刀谱的动作、按法与核心特效 100% 准确无误。
import * as THREE from 'three';
import { V3, scene } from '../engine/world';
import { after } from '../engine/clock';
import { BattleActor } from '../bestiary/battle';
import { fxRing, fxSparks, trailSeg } from '../fx/fx';
import { addBlock } from '../fx/blocks';
import { voxCrackStep, voxCrater, voxDustPlume, voxRubbleBurst, voxShockDustRing } from './pixGroundFx';
import { smokeBurst } from '../kyoto/ninja_fx';
import { cue } from '../../audio/cues';
import { PLAY } from '../scenes/props';
import { Hero, type HeroWorld } from './hero';
import { BladeWave, Dart } from './missiles';
import { slashArc } from './slashArc';
import { TUNE } from './tune';
import { IronBtn, type HintKey } from './ironUi';
import type { ActHud } from './hud';
import type { Btn, BtnName, Input } from './input';
import type { Foe } from './enemy';
import type { ModelDef } from '../bestiary/models';
import { manualOf, manualSteps, MANUAL_HINT, KEY_BTN, isPress } from './skillInfo';
import type { MoveId, MoveKey } from './manuals';
import type { WeaponId } from './weapons';

type Stick = 'toFoe' | 'away' | 'side' | null;
interface Timing {
  /** Override press key when the demo plays extra follow-up beats beyond `manual.how` (e.g. hs_wave 5-hit, hs_cloud 3 air cuts) */
  key?: MoveKey;
  /** Sustained press duration in seconds (default TAP = 0.08s; `hold` steps automatically use HOLD_FULL = 1.04s unless overridden) */
  hold?: number;
  when?: (g: Hero, d: MoveDemo) => boolean;
  after?: number;
  stick?: Stick;
}
interface Script {
  dist: number;
  steps: Timing[];
  tail: number;
  /** Give blunt blade freeFlash ready at demo start (bl_flash2) */
  freeFlash?: boolean;
  /** Simulate an incoming enemy blow during stance charge so parry-triggered manuals (bl_quake) fire cleanly */
  mockIncoming?: boolean;
}
const TAP = 0.08;
const HOLD_FULL = 1.04; // TUNE.holdToCharge (0.35) + TUNE.chargeFull (0.65) + margin = guaranteed 100% full stance charge!

const SCRIPTS: Record<MoveId, Script> = {
  // 寒山旧刀 (4)
  hs_wave: {
    dist: 2.4, tail: 1.15,
    steps: [
      { key: 'attack' },
      { key: 'attack', when: g => g.st === 'k1' && g.t / g.dur > 0.45 },
      { key: 'attack', when: g => g.st === 'k2' && g.t / g.dur > 0.45 },
      { key: 'attack', when: g => g.st === 'k3' && g.t / g.dur > 0.48 },
      { key: 'attack', when: g => g.st === 'k4' && g.t / g.dur > 0.48 },
    ],
  },
  hs_twin: {
    dist: 3.4, tail: 1.35,
    steps: [{ key: 'hold', hold: HOLD_FULL, stick: 'toFoe' }],
  },
  hs_rift: {
    dist: 2.6, tail: 1.25,
    steps: [
      { key: 'jump', stick: 'toFoe' },
      { key: 'attack', when: g => g.airborne && g.y > 0.55 },
    ],
  },
  hs_cloud: {
    dist: 2.1, tail: 1.35,
    steps: [
      { key: 'attack' },
      { key: 'jump', when: g => g.canLaunch },
      { key: 'attack', when: g => g.canAirCut },
    ],
  },

  // 惊雷陌刀 (4)
  th_whirl: {
    dist: 2.4, tail: 1.45,
    steps: [
      { key: 'attack' },
      { key: 'attack', when: g => g.st === 'k1' && g.t / g.dur > 0.42 },
      { key: 'attack', when: g => g.canPause && g.t > 0.14 },
    ],
  },
  th_bolt: {
    dist: 3.8, tail: 1.25,
    steps: [{ key: 'hold', hold: HOLD_FULL, stick: 'toFoe' }],
  },
  th_kick: {
    dist: 3.4, tail: 1.15,
    steps: [
      { key: 'dash', stick: 'toFoe' },
      { key: 'jump', when: g => g.canKick, after: 0.06 },
    ],
  },
  th_meteor: {
    dist: 3.2, tail: 1.25,
    steps: [
      { key: 'jump' },
      { key: 'dash', when: g => g.canSwoop, stick: 'toFoe' },
    ],
  },

  // 霜鳞短刃 (4)
  fr_fan: {
    dist: 3.6, tail: 1.05,
    steps: [
      { key: 'dart' },
      { key: 'dart', after: 0.46 },
    ],
  },
  fr_return: {
    dist: 3.8, tail: 1.35,
    steps: [{ key: 'dart' }],
  },
  fr_mirage: {
    dist: 2.1, tail: 1.55,
    steps: [{ key: 'dash', stick: 'toFoe' }],
  },
  fr_chase: {
    dist: 4.0, tail: 1.15,
    steps: [
      { key: 'dart' },
      { key: 'attack', when: (_g, d) => d.stuck },
    ],
  },

  // 无锋断刃 (4)
  bl_quake: {
    dist: 2.4, tail: 1.35, mockIncoming: true,
    steps: [{ key: 'hold', hold: 0.78, stick: 'toFoe' }],
  },
  bl_flash2: {
    dist: 3.4, tail: 1.35, freeFlash: true,
    steps: [{ key: 'hold', hold: 0.56, stick: 'toFoe' }],
  },
  bl_shadow: {
    dist: 2.1, tail: 1.15,
    steps: [{ key: 'dash', stick: 'toFoe' }],
  },
  bl_cleave: {
    dist: 2.6, tail: 1.25,
    steps: [
      { key: 'jump', stick: 'toFoe' },
      { key: 'attack', when: g => g.airborne && g.y > 0.55 },
    ],
  },
};

const ghostMat = (col: number) => new THREE.MeshBasicMaterial({ vertexColors: true, color: col, transparent: true, opacity: 0 });
function ghostOf(root: THREE.Object3D, mat: THREE.Material) {
  root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = mat; m.castShadow = false; m.receiveShadow = false; } });
}
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const newBtn = (): Btn => ({ down: false, pressed: false, released: false, held: 0, last: 0 });

export class MoveDemo {
  on = false; stuck = false;
  private g: Hero | null = null; private foe: BattleActor | null = null; private F: Foe | null = null;
  private gm = ghostMat(0xd6e6ff); private fm = ghostMat(0xff9a88);
  private inp = { b: { attack: newBtn(), dash: newBtn(), special: newBtn(), jump: newBtn(), ult: newBtn() } as Record<BtnName, Btn> };
  private hold: Record<BtnName, number> = { attack: 0, dash: 0, special: 0, jump: 0, ult: 0 };
  private script: Script | null = null; private keys: MoveKey[] = []; private moveId: MoveId | null = null;
  private readyAt = 0; private si = 0; private t = 0; private lastT = 0;
  private stick: { v: THREE.Vector3; t: number } = { v: V3(), t: 0 };
  private darts: Dart[] = []; private waves: BladeWave[] = [];
  private decoy: { g: THREE.Group; mat: THREE.MeshBasicMaterial; pos: THREE.Vector3; t: number; life: number } | null = null;
  private passHitN = -1; private mockFlashed = false;
  private fvy = 0; private fvel = V3(); private prone = 0; private hint: HintKey | null = null;
  private skipped = false; private fade = 0; private ending = -1;
  private done: (() => void) | null = null; private hud: ActHud | null = null; private dir = V3(1, 0, 0);

  /** play a manual's move beside the hero; resolves when it has played out or been skipped */
  play(id: string, o: { at: THREE.Vector3; def: ModelDef; hud: ActHud; weaponId?: WeaponId; weaponLv?: number }): Promise<void> {
    this.stop();
    const m = manualOf(id);
    if (!m) return Promise.resolve();
    const sc = SCRIPTS[m.id];
    const baseKeys = manualSteps(m).filter((key): key is MoveKey => key !== 'ult' && isPress(key));
    this.keys = sc.steps.map((st, idx) => st.key ?? baseKeys[idx] ?? baseKeys[baseKeys.length - 1] ?? 'attack');
    this.moveId = m.id;
    this.readyAt = 0; this.prone = 0; this.passHitN = -1; this.mockFlashed = false;
    this.script = sc; this.si = 0; this.t = 0; this.lastT = 0; this.stuck = false;
    this.fvy = 0; this.fvel.set(0, 0, 0); this.skipped = false; this.fade = 0; this.ending = -1; this.hud = o.hud;
    this.hint = MANUAL_HINT[m.id];

    const mid = (PLAY.x0 + PLAY.x1) / 2, L = sc.dist;
    let z = o.at.z + 2.3; if (z > PLAY.z1 - 1.2) z = o.at.z - 2.3; z = Math.max(PLAY.z0 + 1.2, Math.min(PLAY.z1 - 1.2, z));
    const s = o.at.x > mid ? -1 : 1, dir = this.dir.set(s, 0, 0);
    let cx = o.at.x; cx = Math.max(PLAY.x0 + L / 2 + 1, Math.min(PLAY.x1 - L / 2 - 1, cx));
    const gAt = V3(cx - s * L / 2, 0, z), fAt = V3(cx + s * L / 2, 0, z);

    const g = this.g = new Hero(gAt, o.def);
    // Always equip the manual's own blade if the current weapon doesn't belong to this manual!
    const wid = o.weaponId && m.weapons.includes(o.weaponId) ? o.weaponId : m.weapons[0];
    g.applyWeapon(wid, Math.max(1, o.weaponLv ?? 2));
    g.qi = Hero.QI_MAX;
    if (sc.freeFlash) g.freeFlash = true;
    g.moves = m.needs ? { [id]: true, [m.needs]: true } : { [id]: true };
    g.a.yaw = Math.atan2(dir.x, dir.z);
    ghostOf(g.a.root, this.gm);

    const foe = this.foe = new BattleActor('hj_blade'); foe.place(fAt); foe.yaw = Math.atan2(-dir.x, -dir.z); ghostOf(foe.root, this.fm);
    this.F = { st: 'idle', pos: foe.home, d: { r: 0.44 }, a: foe, vel: V3(), kind: 'hj_blade', uid: 999 } as unknown as Foe;
    smokeBurst(gAt, 0.5, 6, { size: 0.24, life: 0.4 }); smokeBurst(fAt, 0.5, 6, { size: 0.24, life: 0.4 }); cue('whoosh', 0.4);
    for (const k of Object.keys(this.hold) as BtnName[]) { this.hold[k] = 0; Object.assign(this.inp.b[k], newBtn()); }
    this.on = true;
    return new Promise(res => { this.done = res; });
  }

  skip() { if (this.on) this.skipped = true; }

  private clearDecoy(pop = false) {
    const d = this.decoy; if (!d) return; this.decoy = null;
    if (pop) {
      smokeBurst(d.pos.clone(), 0.55, 8, { size: 0.26, life: 0.45 });
      fxRing(d.pos.clone().setY(0.12), 0x8ae8ff, 3.0, { life: 0.34, width: 0.14 } as never);
      fxSparks(d.pos.clone().setY(0.8), 0xc8f6ff, 12, 4.5);
      cue('dartThrow', 0.55);
    }
    scene.remove(d.g); d.mat.dispose();
  }

  /** the world the ghost fights in: real pixel/voxel slash, wave, fissure, thunder & mirage VFX matching actual combat! */
  private world(): HeroWorld {
    const F = this.F!, foe = this.foe!, me = this;
    const hit = (k: number) => { foe.hurt(k); fxSparks(foe.chest(), 0xffe8c8, 8, 3); cue('hitLight', 0.4); return 1; };
    const inArc = (from: THREE.Vector3, yaw: number, range: number, half: number) => {
      const d = F.pos.clone().sub(from).setY(0), l = d.length(); if (l > range + F.d.r) return false; if (half >= Math.PI) return true;
      return Math.abs(wrap(Math.atan2(d.x, d.z) - yaw)) <= half + Math.atan2(F.d.r, Math.max(0.05, l));
    };
    const demoRift = (at: THREE.Vector3, yaw: number, len: number, pal: 'iai' | 'blunt_flash') => {
      const dir = V3(Math.sin(yaw), 0, Math.cos(yaw)), seamCol = pal === 'blunt_flash' ? 0xc8482c : 0xd8a856;
      slashArc.line({ a: at.clone(), b: at.clone().addScaledVector(dir, len), width: 1.1, y: 0.30, palette: pal, sweep: 0.025, fade: 0.36 });
      voxCrater(at.clone().addScaledVector(dir, 0.6).setY(0), 1.3, { rays: 4, seamCol, seamBright: 1.22, spikes: 4, dust: 7, rubble: 5, life: 1.2 });
      const steps = 8;
      for (let i = 1; i <= steps; i++) {
        const p = at.clone().addScaledVector(dir, i * (len / steps)).setY(0);
        after(i * 0.018, () => {
          if (!me.on) return;
          voxCrackStep(p, dir, yaw, len / steps, i, { seamCol, seamBright: 1.24, width: 0.36, life: 1.3, spikes: true, branch: i % 2 === 0, dust: 0.8 });
        }, { real: true });
      }
      me.fvy = 6.5; cue('pillarFall', 0.65);
    };
    const demoBurst = (at: THREE.Vector3) => {
      slashArc.ringArc(at, 4.2, 0.90, 'blunt_flash', 0.34, 24);
      voxCrater(at, 3.0, { rays: 8, seamCol: 0xd05832, seamBright: 1.26, spikes: 8, dust: 12, rubble: 10, life: 1.4 });
      voxShockDustRing(at, 1.2, 4.0, 2);
      const out = F.pos.clone().sub(at).setY(0);
      if (out.lengthSq() > 1e-4) me.fvel.copy(out.normalize()).multiplyScalar(8.5);
      cue('parry', 0.9); cue('wallSlam', 0.72);
      hit(1.5);
    };
    return {
      foes: [F],
      swing: o => {
        const g = me.g!;
        slashArc.swing({ kind: o.kind, from: o.from, follow: g.pos, yaw: o.yaw, range: o.range, half: o.half, n: o.n, wide: (o.kind === 'k3' && !!g.moves.hs_wave) || !!o.bigSpin });
        if (o.bigSpin && g.moves.th_whirl) {
          slashArc.ringArc(o.from, o.range, 0.92, 'thunder_heavy', 0.30, 24);
          fxRing(o.from.clone().setY(0.9), 0xffe070, o.range, { life: 0.30, width: 0.16, bright: 1.3 } as never);
          cue('thunder', 0.55);
        } else if (o.kind === 'k3' && g.moves.hs_wave) {
          slashArc.ringArc(o.from, o.range, 0.92, 'spin', 0.28, 22);
          fxRing(o.from.clone().setY(0.9), 0xe8f4ff, o.range, { life: 0.28, width: 0.14 } as never);
        }
        if (o.kind === 'k5' && g.moves.hs_wave) {
          const dir = V3(Math.sin(o.yaw), 0, Math.cos(o.yaw));
          const w1 = new BladeWave(o.from.clone().addScaledVector(dir, 0.5).setY(1.0), dir, 18, 0.65, 'hanshan');
          w1.g.scale.set(1.5, 1.3, 1.3);
          const w2 = new BladeWave(o.from.clone().addScaledVector(dir, 0.2).setY(1.0), dir, 14, 0.60, 'hanshan');
          me.waves.push(w1, w2);
          cue('bladeRing', 0.75);
        }
        return inArc(o.from, o.yaw, o.range, o.half) ? hit(o.heavy ? 1.3 : 0.9) : 0;
      },
      sweep: o => {
        const pal = me.g?.weaponId === 'blunt' ? 'blunt_flash' : me.g?.weaponId === 'thunder' ? 'thunder_heavy' : 'iai';
        slashArc.line({ a: o.a.clone().setY(0.95), b: o.b.clone().setY(0.95), width: o.kind === 'rel2' ? 1.1 : 0.95, y: 0.95, palette: pal, sweep: 0.02, fade: 0.32 });
        const ab = o.b.clone().sub(o.a).setY(0), L2 = Math.max(1e-6, ab.lengthSq()), t = Math.max(0, Math.min(1, F.pos.clone().sub(o.a).setY(0).dot(ab) / L2)), q = o.a.clone().addScaledVector(ab, t);
        return Math.hypot(F.pos.x - q.x, F.pos.z - q.z) < o.r + F.d.r ? hit(1.3) : 0;
      },
      thunderCleave: o => {
        const dir = V3(Math.sin(o.yaw), 0, Math.cos(o.yaw)), L = o.len;
        const a = o.from.clone().addScaledVector(dir, 0.5).setY(1.0), b = o.from.clone().addScaledVector(dir, L).setY(1.0);
        slashArc.line({ a, b, width: 1.2, y: 1.0, palette: 'thunder_heavy', sweep: 0.018, fade: 0.38 });
        voxDustPlume(o.from.clone().addScaledVector(dir, 0.6).setY(0), 6, { r: 0.45, spd: 2.2, up: 1.1, size: 0.20, life: 0.48, dir });
        for (let i = 1; i <= 7; i++) {
          const p = o.from.clone().addScaledVector(dir, i * (L / 7)).setY(0);
          after(i * 0.015, () => {
            if (!me.on) return;
            voxCrackStep(p, dir, o.yaw, 0.85, i, { seamCol: 0xdfa840, seamBright: 1.28, width: 0.24, life: 1.2, spikes: i % 3 === 0, branch: false, dust: 0.55 });
            if (i % 2 === 0) addBlock(p.clone().setY(0.95), { size: [0.14, 0.14, 0.42], col: 0xffe484, glow: true, bright: 1.32, life: 0.24, shrink: 0.18, rot: o.yaw });
          }, { real: true });
        }
        cue('thunder', 0.65); cue('bladeRing', 0.7);
        return hit(1.5);
      },
      bluntFlash: o => {
        slashArc.line({ a: o.from.clone().setY(0.98), b: o.to.clone().setY(0.98), width: 1.22, y: 0.98, palette: 'blunt_flash', sweep: 0.016, fade: 0.36 });
        fxSparks(F.a.chest(), 0xffa878, 14, 4.8);
        cue('bladeRing', 0.8);
        return hit(1.5);
      },
      iaiGo: o => {
        if (me.g?.moves.bl_quake && me.script?.mockIncoming) demoBurst(o.from.clone());
      },
      slam: o => {
        if (me.g?.moves.hs_rift) demoRift(o.at.clone(), o.yaw, 8.5, 'iai');
        else if (me.g?.moves.bl_cleave) demoRift(o.at.clone(), o.yaw, 8.0, 'blunt_flash');
        else fxRing(o.at.clone().setY(0.08), 0xd8c8a8, 1.8, { life: 0.35 } as never);
        return Math.hypot(F.pos.x - o.at.x, F.pos.z - o.at.z) < o.r + F.d.r + 3.0 ? hit(1.3) : 0;
      },
      launch: o => {
        slashArc.swing({ kind: 'k5', from: o.from, follow: me.g!.pos, yaw: o.yaw, range: o.range, half: o.half, n: 1 });
        if (!inArc(o.from, o.yaw, o.range, o.half)) return 0;
        me.fvy = 7.6; return hit(1.1);
      },
      kick: o => {
        const d = F.pos.clone().sub(o.from).setY(0);
        if (d.length() > 2.2 || d.dot(o.dir) < 0) return 0;
        me.fvel.copy(o.dir).setY(0).normalize().multiplyScalar(8.5);
        fxRing(F.pos.clone().setY(0.85), 0xffe068, 2.2, { life: 0.36, width: 0.14 } as never);
        fxSparks(F.a.chest(), 0xffe880, 14, 5.2);
        cue('thunder', 0.6); cue('wallSlam', 0.65);
        return hit(1.4);
      },
      dart: o => {
        const d = new Dart(o.from.clone(), o.dir.clone().multiplyScalar(TUNE.dartSpeed), 0, me.g?.moves.fr_return ? 6.2 : TUNE.dartRange);
        if (me.g?.moves.fr_return) d.back = 1.5;
        me.darts.push(d);
      },
      passing: o => {
        const g = me.g!;
        if (!g.moves.fr_mirage && !g.moves.bl_shadow) return;
        if (me.passHitN === o.n) return;
        const ab = o.b.clone().sub(o.a).setY(0), L2 = Math.max(1e-4, ab.lengthSq());
        const t = Math.max(0, Math.min(1, F.pos.clone().sub(o.a).setY(0).dot(ab) / L2)), q = o.a.clone().addScaledVector(ab, t);
        if (Math.hypot(F.pos.x - q.x, F.pos.z - q.z) > F.d.r + 0.72) return;
        me.passHitN = o.n;
        const dir = ab.lengthSq() > 1e-6 ? ab.clone().normalize() : g.a.fwd(), side = V3(dir.z, 0, -dir.x);
        const isBlunt = !!g.moves.bl_shadow;
        slashArc.clashCross(F.a.chest(), side, 0.48, isBlunt ? 'blunt_flash' : 'dcut', 0.28, 1.0);
        fxSparks(F.a.chest(), isBlunt ? 0xffa878 : 0x9cf0ff, 10, 4.0);
        if (isBlunt) fxRing(g.pos.clone().setY(0.1), 0xffe490, 1.5, { life: 0.45 } as never);
        hit(1.3);
      },
      dashed: o => {
        const g = me.g!;
        if (!g.moves.fr_mirage) return;
        me.clearDecoy(false);
        const body = g.a.body.clone(true), mat = new THREE.MeshBasicMaterial({ color: 0x8ae0ff, transparent: true, opacity: 0.68, depthWrite: false });
        body.traverse(m => { const mm = m as THREE.Mesh; if (mm.isMesh) { mm.material = mat; mm.castShadow = false; } });
        const grp = new THREE.Group(); grp.add(body); grp.position.copy(o.at).setY(0); grp.rotation.y = o.yaw; scene.add(grp);
        me.decoy = { g: grp, mat, pos: o.at.clone().setY(0), t: 0, life: 1.05 };
        smokeBurst(o.at.clone().setY(0), 0.38, 6, { size: 0.24, life: 0.4 });
      },
      chaseTarget: () => (me.stuck ? F : null),
      chase: o => {
        smokeBurst(o.from, 0.5, 8, { size: 0.26, life: 0.5 }); smokeBurst(o.to, 0.5, 8, { size: 0.26, life: 0.5 });
        const side = V3(me.dir.z, 0, -me.dir.x);
        slashArc.clashCross(F.a.chest(), side, 0.52, 'iai', 0.30, 1.25);
        fxSparks(F.a.chest(), 0xb8c8ff, 14, 4.8);
        for (const d of me.darts) if (d.stuck) d.stop();
        me.stuck = false; cue('dash', 0.8); cue('bladeRing', 0.7);
      },
      airFoe: () => F.pos.y > 0.15 ? F : null,
      airHold: (_f, y) => { F.pos.y = Math.max(0.5, y - 0.1); me.fvy = 0; },
      airCut: o => {
        const side = V3(me.dir.z, 0, -me.dir.x), last = o.n >= 3;
        slashArc.clashCross(F.a.chest(), last ? me.dir.clone() : side, last ? Math.PI * 0.44 : (o.n === 1 ? 0.54 : -0.54), last ? 'heavy' : 'air', 0.24, last ? 1.0 : 0.8);
        if (last) me.fvy = -16;
        return hit(last ? 1.3 : 0.9);
      },
      airSlam: o => {
        F.pos.y = 0; me.fvy = 0;
        voxCrater(o.at.clone().setY(0), 1.4, { rays: 4, seamCol: null, spikes: 0, dust: 8, rubble: 6, life: 1.1 });
        fxRing(o.at.clone().setY(0.06), 0xe1b5a9, 1.8);
        cue('wallSlam', 0.7);
        return hit(1.4);
      },
      swoop: o => {
        const isMeteor = !!me.g?.moves.th_meteor;
        slashArc.line({ a: o.a.clone().setY(0.75), b: o.b.clone().setY(0.25), width: 1.1, y: 0.5, palette: isMeteor ? 'thunder_heavy' : 'blunt_flash', sweep: 0.02, fade: 0.32 });
        if (isMeteor) {
          voxCrater(o.b.clone().setY(0), 2.8, { rays: 6, seamCol: 0xdfa840, seamBright: 1.28, spikes: 6, dust: 12, rubble: 10, life: 1.4 });
          voxShockDustRing(o.b.clone().setY(0), 1.0, 3.2, 2);
          cue('thunder', 0.65); cue('wallSlam', 0.6);
        } else {
          voxDustPlume(o.b.clone().setY(0), 7, { r: 0.6, spd: 2.4, up: 1.0, size: 0.20, life: 0.48 });
        }
        return hit(1.4);
      },
      reelTarget: (from, min) => me.stuck && from.distanceTo(F.pos) >= min ? { foe: F, heavy: false } : null,
      reel: o => {
        for (const d of me.darts) if (d.stuck === F) d.stop();
        me.stuck = false;
        const g = me.g!;
        trailSeg(g.a.chest(), foe.chest(), 0xd8283a, 0.055, { life: o.dur });
        me.fvel.copy(o.to).sub(F.pos).multiplyScalar(7);
        hit(0.8);
      },
      stompable: (from, y) => y >= 0.5 && Math.hypot(from.x - F.pos.x, from.z - F.pos.z) <= 1.4 ? F : null,
      stomp: o => { me.prone = 1.2; fxRing(o.foe.pos.clone().setY(0.06), 0xd8c8a8, 0.9); return hit(1.2); },
      guard: () => {},
      incoming: () => (me.script?.mockIncoming && me.g?.st === 'charge' && me.g.charge >= 0.35 ? F.pos.clone() : null),
      iaiCatch: () => (me.script?.mockIncoming && me.g?.st === 'charge' && me.g.charge >= 0.35 ? F.pos.clone() : null),
      clamp: (p, r) => { p.x = Math.max(PLAY.x0 + r, Math.min(PLAY.x1 - r, p.x)); p.z = Math.max(PLAY.z0 + r, Math.min(PLAY.z1 - r, p.z)); },
      stickWorld: () => (me.stick.t > 0 ? me.stick.v.clone() : V3()),
      aimWorld: () => null,
    };
  }

  private w: HeroWorld | null = null;

  /** one frame (real seconds: the demo runs at its own pace whatever the world's time does) */
  update(dt: number) {
    if (!this.on || !this.g || !this.foe || !this.script) return;
    const g = this.g, foe = this.foe, sc = this.script, w = (this.w ??= this.world());
    this.t += dt;

    // For parry-triggered demos (bl_quake), have the shadow foe visually wind up & flash gold-red right before release!
    if (sc.mockIncoming && !this.mockFlashed && g.st === 'charge' && g.charge >= 0.38) {
      this.mockFlashed = true;
      foe.attack();
      fxRing(foe.home.clone().setY(0.1), 0xff4832, 1.55, { life: 0.45, width: 0.12 } as never);
      fxSparks(foe.chest(), 0xffe484, 10, 3.6);
      cue('foeHeavy', 0.55);
    }

    // Scripted press execution (supports both crisp taps AND full sustained `hold` charges!)
    if (this.ending < 0 && this.si < sc.steps.length) {
      const p = sc.steps[this.si], key = this.keys[this.si];
      const ready = this.t - this.lastT >= (p.after ?? (this.si ? 0.12 : 0.32)) && (!p.when || p.when(g, this));
      this.readyAt = ready ? this.readyAt + dt : 0;
      const last = this.si === sc.steps.length - 1;
      if (isPress(key) && ready && (!last || this.readyAt >= 0.12)) {
        const btn = KEY_BTN[key];
        const dur = p.hold ?? (key === 'hold' ? HOLD_FULL : TAP);
        this.hold[btn] = dur;
        this.lastT = this.t + (dur > TAP ? dur : 0);
        this.si++; this.readyAt = 0;
        if (p.stick) {
          const toF = foe.home.clone().sub(g.pos).setY(0).normalize();
          this.stick.v.copy(p.stick === 'toFoe' ? toF : p.stick === 'away' ? toF.multiplyScalar(-1) : V3(-toF.z, 0, toF.x));
          this.stick.t = Math.max(0.16, dur > TAP ? 0.24 : 0.16);
        }
        const b = this.hud?.btns[btn]; if (b instanceof IronBtn) b.kick(0.8, last ? 0xfff2d0 : 0xffe8c0);
      }
    } else if (this.ending < 0 && this.t - this.lastT > sc.tail) this.ending = 0;
    if (this.t > 6.5 && this.ending < 0) this.ending = 0;
    if (this.skipped && this.ending < 0) this.ending = 0.35;
    this.stick.t -= dt;

    // Drive virtual buttons & sync real HUD button sink/glow
    for (const n of Object.keys(this.hold) as BtnName[]) {
      const b = this.inp.b[n], d = this.hold[n] > 0; this.hold[n] = Math.max(0, this.hold[n] - dt);
      const was = b.held; b.pressed = d && !b.down; b.released = !d && b.down; b.down = d; b.held = d ? b.held + dt : 0; if (b.released) b.last = was;
      const hb = this.hud?.btns[n]; if (hb) hb.down = d;
    }
    g.update(dt, this.inp as unknown as Input, w); g.a.update(dt); foe.update(dt);

    // Shadow foe physics (launch / knockback / prone)
    if (this.fvy !== 0 || foe.home.y > 0) { foe.home.y += this.fvy * dt; this.fvy -= 20 * dt; if (foe.home.y <= 0) { foe.home.y = 0; this.fvy = 0; } }
    if (this.fvel.lengthSq() > 1e-3) { foe.home.addScaledVector(this.fvel, dt); this.fvel.multiplyScalar(Math.exp(-5 * dt)); }
    foe.place(foe.home);
    if (this.prone > 0) {
      const down = Math.min(1, (1.2 - this.prone) / 0.1, this.prone / 0.25);
      foe.body.rotation.x = Math.PI / 2 * down;
      foe.body.position.y = 0.24 * down;
      this.prone = Math.max(0, this.prone - dt);
      if (!this.prone) { foe.body.rotation.x = 0; foe.body.position.y = 0; }
    }

    // Darts (including full boomerang return for fr_return!)
    for (const d of this.darts) {
      if (d.dead) continue;
      if (d.stuck) { d.ride(dt); continue; }
      if (d.returning) d.homeTo(g.pos.clone().setY(1.0), TUNE.dartSpeed * 0.95, dt);
      const p0 = d.step(dt), ab = d.p.clone().sub(p0).setY(0), L2 = Math.max(1e-6, ab.lengthSq());
      const t = Math.max(0, Math.min(1, foe.home.clone().sub(p0).setY(0).dot(ab) / L2)), q = p0.clone().addScaledVector(ab, t);
      if (Math.hypot(foe.home.x - q.x, foe.home.z - q.z) < 0.68 && d.p.y < 2.4 && !d.passed.has(999)) {
        foe.hurt(d.returning ? 0.9 : 0.45);
        fxSparks(foe.chest(), d.returning ? 0x9cf0ff : 0xe8f0ff, 8, 3.4);
        cue('dartHit', 0.6);
        if (d.back > 0) {
          // Pierce straight through on both outbound and boomerang return!
          d.passed.add(999);
        } else {
          d.stickIn(this.F!, 3);
          this.stuck = true;
        }
      } else if (d.returning && Math.hypot(d.p.x - g.pos.x, d.p.z - g.pos.z) < 0.85) {
        d.stop(false);
      } else if (d.life <= 0) {
        if (d.back > 0 && !d.returning) d.turnBack();
        else d.stop(false);
      }
    }

    // Blade waves (hs_wave giant crescent!)
    for (const bw of this.waves) {
      if (bw.dead) continue;
      bw.step(dt);
      if (!bw.hit.has(999) && bw.p.distanceTo(foe.home) < 1.8) {
        bw.hit.add(999);
        foe.hurt(1.2);
        fxSparks(foe.chest(), 0xe8f4ff, 10, 4.0);
        cue('hitHeavy', 0.55);
      }
    }

    // Frost mirage decoy (fr_mirage)
    if (this.decoy) {
      this.decoy.t += dt;
      this.decoy.mat.opacity = 0.62 * Math.min(1, (this.decoy.life - this.decoy.t) / 0.2 + 0.25);
      if (this.decoy.t >= this.decoy.life) this.clearDecoy(true);
    }

    // HUD hint flip when final link opens
    if (this.hud) {
      const last = sc.steps.length - 1, key = this.keys[last], timing = sc.steps[last];
      const open = this.si === last && isPress(key) && (!timing.when || timing.when(g, this)) ? { [KEY_BTN[key]]: this.hint } : {};
      this.hud.setHints(open);
    }

    this.fade = Math.min(1, this.fade + dt / 0.22);
    if (this.ending >= 0) { this.ending += dt; if (this.ending >= 0.35) { this.stop(true); return; } }
    const a = this.ending >= 0 ? Math.max(0, 1 - this.ending / 0.35) : this.fade;
    this.gm.opacity = 0.65 * a; this.fm.opacity = 0.48 * a;
    void this.moveId;
  }

  /** end now (smoke where they stood); restore HUD to the real hero */
  stop(puff = false) {
    if (this.g) { if (puff) smokeBurst(this.g.pos.clone(), 0.6, 8, { size: 0.26, life: 0.5 }); this.g.a.dispose(); this.g = null; }
    if (this.foe) { if (puff) smokeBurst(this.foe.home.clone(), 0.6, 8, { size: 0.26, life: 0.5 }); this.foe.dispose(); this.foe = null; }
    for (const d of this.darts) d.kill(); this.darts = [];
    for (const bw of this.waves) bw.kill(); this.waves = [];
    this.clearDecoy(false);
    this.w = null; this.F = null; this.moveId = null;
    if (this.hud) { for (const b of Object.values(this.hud.btns)) b.down = false; this.hud.setHints({}); }
    this.gm.opacity = 0; this.fm.opacity = 0;
    const wasOn = this.on; this.on = false; this.script = null;
    if (wasOn) { const d = this.done; this.done = null; d?.(); }
  }
}
