// act-151 / act-165 / act-199: 统一无框主机演武窗与刀客总览展台（MoveStage）
//   · v3_01 遗卷刀谱（mode = 'manualDojo'）：右侧大画幅 684×302 无框四角准星演武场 + 大号八角铁盾连招提示 + 单行富文本效果；
//   · v3_03 刀客·总览（heroProfile）：左侧无底框深度直渲（depth-only clear）3D 全彩刘白立姿转台 + 八角金环 + 单行四维属性，右侧佩刀/随身信物/悟性心法极简三槽；
//   · v3_04 刀客·刀法/秘传（mode = 'inspector'）：右侧 794×320 无框四角准星演武场 + 八角节拍盾排 + 招名·金色定位 + 单行富文本 + 极简挂载微点提示。
import * as THREE from 'three';
import type { UiLayer } from '../ui3d/layer';
import { scene, V3, padLights, restoreLights } from '../engine/world';
import { PAUSE } from '../engine/clock';
import { BattleActor } from '../bestiary/battle';
import { modelDef, type ModelDef } from '../bestiary/models';
import { fxRing, fxSparks, trailSeg } from '../fx/fx';
import { addBlock } from '../fx/blocks';
import { voxCrackStep, voxCrater, voxDustPlume, voxLightningBolt, voxRubbleBurst, voxShockDustRing } from './pixGroundFx';
import { smokeBurst } from '../kyoto/ninja_fx';
import { withCueMuted } from '../../audio/cues';
import { Hero, type HeroWorld } from './hero';
import { BladeWave, Dart } from './missiles';
import { TUNE } from './tune';
import { slashArc } from './slashArc';
import { applyBoon, newPerks } from './boons';
import type { Btn, BtnName, Input } from './input';
import type { Foe } from './enemy';
import { manualOf, manualSteps, KEY_BTN, isPress } from './skillInfo';
import type { MoveId, MoveKey } from './manuals';
import type { WeaponId } from './weapons';
import { makeCanvas, markPersistentCanvas } from '../../platform/index';
import { drawPix, pixW, PIX_H } from '../v2/pix';
import { bodyText, bodyW, BODY_FONT } from '../ui3d/bodyFont';
import { drawMiniIcon, drawFocusBrackets, richLine, type TermHit, type RichLineOpts } from './uiPlate';
import type { TermId } from './glossary';
import { PAD, actKey, BIND, paintGlyph, glyphArt, GLYPH_H, padName } from './pad';
import { language, t as localize } from './i18n';
import { uiScale, uiFitScale, uiTextScale, uiTexDpr, uiSafeInsets, freeCanvasTex } from './uiScale';
import type { SkillEntry } from './skillFace';

const MINI_X = 220;
const MINI_Z = 0;

const ACTION_BTN_KEY: Record<BtnName, string> = {
  attack: 'attack', dash: 'dash', jump: 'jump', special: 'special', ult: 'attack',
};

const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const newBtn = (): Btn => ({ down: false, pressed: false, released: false, held: 0, last: 0 });
function crackLine(origin: THREE.Vector3, yaw: number, len: number, seamCol: number | null, life = 1.0) {
  const dir = V3(Math.sin(yaw), 0, Math.cos(yaw));
  const steps = Math.max(4, Math.round(len / 0.65));
  const stepLen = len / steps;
  for (let i = 0; i < steps; i++) {
    const p = origin.clone().addScaledVector(dir, (i + 0.5) * stepLen);
    voxCrackStep(p, dir, yaw, stepLen, i, { seamCol, width: 0.24, life, spikes: i % 2 === 1, branch: i % 3 === 0, dust: 0.7 });
  }
}

type StickDir = 'toFoe' | 'away' | 'side' | null;
interface ManualTiming {
  key?: MoveKey;
  hold?: number;
  when?: (g: Hero, st: MiniGhostSim) => boolean;
  after?: number;
  stick?: StickDir;
}
interface ManualScript {
  dist: number;
  steps: ManualTiming[];
  tail: number;
  freeFlash?: boolean;
  mockIncoming?: boolean;
}
const TAP = 0.085;
const HOLD_FULL = 1.04; // TUNE.holdToCharge (0.35) + TUNE.chargeFull (0.65) + margin = guaranteed 100% full stance charge
const MANUAL_SCRIPTS: Record<MoveId, ManualScript> = {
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
  hs_twin:   { dist: 3.3, tail: 1.35, steps: [{ key: 'hold', hold: HOLD_FULL, stick: 'toFoe' }] },
  hs_rift:   { dist: 2.5, tail: 1.25, steps: [{ key: 'jump', stick: 'toFoe' }, { key: 'attack', when: g => g.airborne && g.y > 0.55 }] },
  hs_cloud:  { dist: 2.1, tail: 1.35, steps: [{ key: 'attack' }, { key: 'jump', when: g => g.canLaunch }, { key: 'attack', when: g => g.canAirCut }] },
  // 惊雷陌刀 (4)
  th_whirl:  { dist: 2.4, tail: 1.40, steps: [{ key: 'attack' }, { key: 'attack', when: g => g.st === 'k1' && g.t / g.dur > 0.42 }, { key: 'attack', when: g => g.canPause && g.t > 0.14 }] },
  th_bolt:   { dist: 3.6, tail: 1.25, steps: [{ key: 'hold', hold: HOLD_FULL, stick: 'toFoe' }] },
  th_kick:   { dist: 3.4, tail: 1.15, steps: [{ key: 'dash', stick: 'toFoe' }, { key: 'jump', when: g => g.canKick, after: 0.06 }] },
  th_meteor: { dist: 3.2, tail: 1.25, steps: [{ key: 'jump' }, { key: 'dash', when: g => g.canSwoop, stick: 'toFoe' }] },
  // 霜鳞短刃 (4)
  fr_fan:    { dist: 3.5, tail: 1.05, steps: [{ key: 'dart' }, { key: 'dart', after: 0.46 }] },
  fr_return: { dist: 3.8, tail: 1.35, steps: [{ key: 'dart' }] },
  fr_mirage: { dist: 2.2, tail: 1.45, steps: [{ key: 'dash', stick: 'toFoe' }] },
  fr_chase:  { dist: 3.9, tail: 1.15, steps: [{ key: 'dart' }, { key: 'attack', when: (_g, s) => s.stuck }] },
  // 无锋断刃 (4)
  bl_quake:  { dist: 2.4, tail: 1.35, mockIncoming: true, steps: [{ key: 'hold', hold: 0.82, stick: 'toFoe' }] },
  bl_flash2: { dist: 3.3, tail: 1.35, freeFlash: true, steps: [{ key: 'hold', hold: 0.56, stick: 'toFoe' }] },
  bl_shadow: { dist: 2.2, tail: 1.15, steps: [{ key: 'dash', stick: 'toFoe' }] },
  bl_cleave: { dist: 2.5, tail: 1.25, steps: [{ key: 'jump', stick: 'toFoe' }, { key: 'attack', when: g => g.airborne && g.y > 0.55 }] },
};

interface BeatNode {
  kind: 'btn' | 'pause' | 'danger' | 'air' | 'pin' | 'qte' | 'burst' | 'aura';
  btn?: BtnName;
  gesture?: 'tap' | 'hold' | 'release';
  dir?: StickDir;
  state: 0 | 1 | 2;
  fill?: number;
  pips?: { total: number; done: number; heavyLast?: boolean };
  col?: string;
}

interface BeatState {
  nodes: BeatNode[];
  pulseT: number;
  accent: string;
}

/** act-182 / act-199: Live Bladesman Overview snapshot (rendered in Tab 0 刀客·总览). */
export interface HeroShowcaseData {
  heroName: string;
  outfitName: string;
  weaponName: string;
  weaponLv: number;
  weaponCol?: string;
  weaponSummary: string;
  keepsakeId?: string | null;
  keepsakeName: string;
  keepsakeStar: string;
  keepsakeCol?: string;
  keepsakeDesc: string;
  keepsakeGlyph?: string[];
  hp: number;
  maxHp: number;
  dmgPct: number;
  critPct: number;
  maxDarts: number;
  intent: number;
  arcanaUsed: number;
  arcanaCap: number;
  arcanaSummary: string;
  arcanaModelKey?: string;
  synergyLine?: string;
  roomLabel: string;
}

interface PoseGhost {
  root: THREE.Object3D;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
}

/** Build a crisp 3D voxel wooden training dummy on a stone pedestal (matching v3_04!). */
function buildDojoDummy(): THREE.Group {
  const grp = new THREE.Group();
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, col: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: col }));
    m.position.set(x, y, z);
    grp.add(m);
    return m;
  };
  // Stepped stone pedestal
  add(0.92, 0.14, 0.92, 0, 0.07, 0, 0x343844);
  add(0.72, 0.12, 0.72, 0, 0.20, 0, 0x454a58);
  // Pivot body for hit-rocking
  const body = new THREE.Group();
  body.position.set(0, 0.26, 0);
  const addB = (w: number, h: number, d: number, x: number, y: number, z: number, col: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: col }));
    m.position.set(x, y, z);
    body.add(m);
  };
  // Heavy cedar trunk + hemp rope bindings + cross-arms
  addB(0.32, 1.38, 0.32, 0, 0.69, 0, 0x6e472a);
  addB(0.34, 0.14, 0.34, 0, 0.42, 0, 0xa88a58);
  addB(0.34, 0.16, 0.34, 0, 0.88, 0, 0xa88a58);
  addB(0.96, 0.12, 0.12, 0, 0.96, 0, 0x7c5232);
  addB(0.12, 0.12, 0.48, -0.06, 0.72, 0.18, 0x7c5232);
  addB(0.28, 0.06, 0.28, 0, 1.40, 0, 0x8a5e3b);
  grp.add(body);
  grp.userData.body = body;
  return grp;
}

/** Isolated 3D Mini-World combat & showcase simulator at (MINI_X, 0, MINI_Z). */
class MiniGhostSim {
  stuck = false;
  private dojo: THREE.Group | null = null;
  private dojoProps: THREE.Group | null = null;
  private daisGroup: THREE.Group | null = null;
  private dummyMesh: THREE.Group | null = null;
  private dummyRock = 0;
  private g: Hero | null = null;
  private foe: BattleActor | null = null;
  private F: Foe | null = null;
  private hShad: THREE.Mesh | null = null;
  private fShad: THREE.Mesh | null = null;
  private ghosts: PoseGhost[] = [];
  private ghostCd = 0;
  private lastGhostPos = V3();
  private inp = { b: { attack: newBtn(), dash: newBtn(), special: newBtn(), jump: newBtn(), ult: newBtn() } as Record<BtnName, Btn> };
  private hold: Record<BtnName, number> = { attack: 0, dash: 0, special: 0, jump: 0, ult: 0 };
  private stick: { v: THREE.Vector3; t: number } = { v: V3(), t: 0 };
  private darts: Dart[] = [];
  private waves: BladeWave[] = [];
  private decoy: THREE.Group | null = null;
  private decoyT = 0;
  private dashCutN = -1;
  private mockWindup = false;
  private holdStartedAt = -1;
  private holdDurCur = 0;
  private fvy = 0;
  private fvel = V3();
  private prone = 0;
  private w: HeroWorld | null = null;
  private entry: SkillEntry | null = null;
  private heroDef: ModelDef = modelDef('fine_hat');
  private weaponId: WeaponId = 'hanshan';
  private weaponLv = 0;
  private t = 0;
  private lastT = 0;
  private readyAt = 0;
  private si = 0;
  private fade = 0;
  private ending = -1;
  private btnFlash: Record<BtnName, number> = { attack: 0, dash: 0, special: 0, jump: 0, ult: 0 };
  private stepTimes: number[] = [];
  private beatNodes: BeatNode[] = [];
  private flags = new Set<string>();
  private auraT = 0;
  private keys: ReturnType<typeof manualSteps> = [];
  private manualScript: ManualScript | null = null;
  private heroMode = false;
  private heroYaw = 0.16;
  private heroYawVel = 0;

  ensureDojo() {
    if (this.dojo) { this.dojo.visible = true; return; }
    const grp = new THREE.Group();
    grp.position.set(MINI_X, 0, MINI_Z);

    const props = new THREE.Group();
    // Subtle wet-stone courtyard reflection sheen + warm lantern floor bounce (matching v3_01 & v3_04!)
    const wetFloor = new THREE.Mesh(
      new THREE.CircleGeometry(3.6, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x101420, transparent: true, opacity: 0.34, depthWrite: false }),
    );
    wetFloor.position.set(0, 0.006, 0);
    const lanternBounce = new THREE.Mesh(
      new THREE.CircleGeometry(2.15, 16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x704c24, transparent: true, opacity: 0.14, depthWrite: false }),
    );
    lanternBounce.position.set(0, 0.009, -0.25);
    props.add(wetFloor, lanternBounce);
    grp.add(props);
    this.dojoProps = props;

    // Ground contact shadows
    const sGeo = new THREE.CircleGeometry(0.48, 12).rotateX(-Math.PI / 2);
    const sMat = new THREE.MeshBasicMaterial({ color: 0x05050a, transparent: true, opacity: 0.58, depthWrite: false });
    this.hShad = new THREE.Mesh(sGeo, sMat); this.hShad.position.set(0, 0.02, 0);
    this.fShad = new THREE.Mesh(sGeo, sMat); this.fShad.position.set(0, 0.02, 0);

    // Hero Showcase octagonal antique-gold floor ring (matching v3_03!)
    const dais = new THREE.Group();
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.06, 1.20, 8).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xd4a650, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide }),
    );
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 0.95, 8).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xf4d27c, transparent: true, opacity: 0.48, depthWrite: false, side: THREE.DoubleSide }),
    );
    dais.add(outerRing, innerRing);
    dais.position.set(0, 0.022, 0);
    dais.visible = false;
    this.daisGroup = dais;

    grp.add(this.hShad, this.fShad, dais);
    scene.add(grp);
    this.dojo = grp;
  }

  private clearGhosts() {
    for (const gh of this.ghosts) {
      gh.root.parent?.remove(gh.root);
      gh.mat.dispose();
    }
    this.ghosts = [];
  }

  private spawnPoseGhost(opacity = 0.42, life = 0.48, backOffset = 0) {
    if (!this.g || this.ghosts.length >= 3) return;
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      color: 0x6ce2da,
      transparent: true,
      opacity,
      depthWrite: false,
    });
    const clone = this.g.a.root.clone(true);
    if (backOffset !== 0) {
      clone.position.x += Math.sin(this.g.a.yaw) * backOffset;
      clone.position.z += Math.cos(this.g.a.yaw) * backOffset;
    }
    clone.traverse(o => {
      const m = o as THREE.Mesh;
      if (m.isMesh) { m.material = mat; m.castShadow = false; m.receiveShadow = false; }
    });
    scene.add(clone);
    this.ghosts.push({ root: clone, mat, age: 0, life });
    this.lastGhostPos.copy(this.g.pos);
    this.ghostCd = 0.14;
  }

  private tickGhosts(dt: number) {
    this.ghostCd = Math.max(0, this.ghostCd - dt);
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const gh = this.ghosts[i];
      gh.age += dt;
      if (gh.age >= gh.life) {
        gh.root.parent?.remove(gh.root);
        gh.mat.dispose();
        this.ghosts.splice(i, 1);
      } else {
        const k = 1 - gh.age / gh.life;
        gh.mat.opacity = 0.40 * k * k;
      }
    }
  }

  start(entry: SkillEntry, heroDef: ModelDef, weaponId: WeaponId, weaponLv: number, useDummy = false) {
    this.heroMode = false;
    this.entry = entry;
    this.heroDef = heroDef;
    this.weaponId = entry.weaponId ?? weaponId;
    this.weaponLv = weaponLv;
    this.ensureDojo();
    if (this.dojoProps) this.dojoProps.visible = true;
    if (this.daisGroup) this.daisGroup.visible = false;
    this.spawnCycle(false, useDummy);
  }

  /** act-182 / act-199: Frameless full-color rotatable 3D Liu Bai on octagonal gold floor ring (zero background box!). */
  startHero(heroDef: ModelDef, weaponId: WeaponId, weaponLv: number, hatOff = false) {
    this.heroMode = true;
    this.entry = null;
    this.heroDef = heroDef;
    this.weaponId = weaponId;
    this.weaponLv = weaponLv;
    this.ensureDojo();
    this.clearActors(false);
    if (this.dojoProps) this.dojoProps.visible = false;
    if (this.daisGroup) this.daisGroup.visible = true;
    withCueMuted(() => {
      const g = this.g = new Hero(V3(MINI_X, 0, MINI_Z), this.heroDef);
      g.applyWeapon(this.weaponId, this.weaponLv);
      if (hatOff && g.a.bones.hat) g.a.bones.hat.visible = false;
      g.qi = Hero.QI_MAX;
      g.perks = newPerks();
      this.heroYaw = 0.16;
      this.heroYawVel = 0;
      g.a.yaw = this.heroYaw;
      g.a.place(V3(MINI_X, 0, MINI_Z));
      this.t = 0;
    });
    if (this.hShad) { this.hShad.visible = true; this.hShad.position.set(0, 0.02, 0); this.hShad.scale.setScalar(1.15); }
    if (this.fShad) this.fShad.visible = false;
  }

  dragHeroYaw(dxRad: number) {
    if (!this.heroMode) return;
    this.heroYaw += dxRad;
    this.heroYawVel = Math.max(-6, Math.min(6, dxRad * 18));
  }

  updateHero(dt: number) {
    if (!this.heroMode || !this.g) return;
    this.t += dt;
    if (Math.abs(this.heroYawVel) > 0.01) {
      this.heroYaw += this.heroYawVel * dt;
      this.heroYawVel *= Math.exp(-7 * dt);
    }
    withCueMuted(() => {
      const g = this.g!;
      g.a.yaw = this.heroYaw + Math.sin(this.t * 0.95) * 0.035;
      g.a.update(dt);
    });
    if (this.daisGroup) this.daisGroup.rotation.y = this.t * 0.14;
  }

  private clearActors(puff: boolean) {
    this.clearGhosts();
    withCueMuted(() => {
      if (this.g) {
        if (puff) smokeBurst(this.g.pos.clone(), 0.4, 4, { size: 0.18, life: 0.28 });
        this.g.a.dispose(); this.g = null;
      }
      if (this.foe) {
        if (puff) smokeBurst(this.foe.home.clone(), 0.4, 4, { size: 0.18, life: 0.28 });
        this.foe.dispose(); this.foe = null;
      }
      if (this.dummyMesh) {
        this.dummyMesh.traverse(o => {
          const m = o as THREE.Mesh;
          if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
        });
        this.dummyMesh.parent?.remove(this.dummyMesh);
        this.dummyMesh = null;
      }
      for (const d of this.darts) d.kill();
      this.darts = [];
      for (const bw of this.waves) bw.kill();
      this.waves = [];
      if (this.decoy) {
        this.decoy.traverse(o => {
          const m = o as THREE.Mesh;
          if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
        });
        this.decoy.parent?.remove(this.decoy);
        this.decoy = null;
      }
      this.decoyT = 0;
      this.F = null; this.w = null;
    });
  }

  private useDummyTarget = false;

  private spawnCycle(puff: boolean, useDummy = this.useDummyTarget) {
    this.useDummyTarget = useDummy;
    this.clearActors(puff);
    const e = this.entry;
    if (!e) return;
    withCueMuted(() => {
      const m = e.kind === 'manual' ? manualOf(e.id) : null;
      this.manualScript = m ? MANUAL_SCRIPTS[m.id] : null;
      const baseKeys = m ? manualSteps(m).filter(isPress) : [];
      this.keys = this.manualScript
        ? this.manualScript.steps.map((st, idx) => st.key ?? baseKeys[idx] ?? baseKeys[baseKeys.length - 1] ?? 'attack')
        : [];
      const demoWeapon: WeaponId = m && !m.weapons.includes(this.weaponId) ? m.weapons[0] : this.weaponId;
      const isMeta = e.kind === 'arcana' || e.kind === 'keepsake';
      const dist = this.manualScript ? this.manualScript.dist
        : e.id === 'dart' || e.id === 'pin' || e.id === 'quickBreath' ? 4.0
        : e.id === 'iai' || e.id === 'dcut' || e.id === 'ult' ? 3.3
        : e.id === 'dash' || e.id === 'counter' || e.id === 'parry' ? 2.4
        : 2.3;
      const gAt = V3(isMeta ? MINI_X : MINI_X - dist / 2, 0, MINI_Z);
      const fAt = V3(MINI_X + dist / 2, 0, MINI_Z);

      // Full-color natural voxel Hero (matching v3_01 & v3_04!)
      const g = this.g = new Hero(gAt, this.heroDef);
      g.applyWeapon(demoWeapon, this.weaponLv);
      g.qi = Hero.QI_MAX;
      g.perks = newPerks();
      if (m) g.moves = m.needs ? { [m.id]: true, [m.needs]: true } : { [m.id]: true };
      if (this.manualScript?.freeFlash) g.freeFlash = true;
      if (e.id === 'iai' && demoWeapon === 'blunt') g.freeFlash = true;
      if (e.kind === 'boon') applyBoon(g.perks, e.id, e.tier);
      g.a.yaw = isMeta ? 0.35 : Math.PI / 2;
      this.lastGhostPos.copy(gAt);

      const needsLiveFoe = !!m || e.id === 'parry' || e.id === 'counter' || e.id === 'ult' || e.id === 'pin' || (e.id === 'iai' && demoWeapon === 'frost');
      if (!isMeta) {
        if (useDummy && !needsLiveFoe) {
          const dm = this.dummyMesh = buildDojoDummy();
          dm.position.copy(fAt);
          scene.add(dm);
          this.dummyRock = 0;
          this.F = { st: 'idle', pos: fAt.clone(), d: { r: 0.44 }, a: null, vel: V3(), kind: 'dummy' } as unknown as Foe;
        } else {
          const foe = this.foe = new BattleActor('hj_blade');
          foe.place(fAt);
          foe.yaw = -Math.PI / 2;
          this.F = { st: 'idle', pos: foe.home, d: { r: 0.44 }, a: foe, vel: V3(), kind: 'hj_blade' } as unknown as Foe;
        }
        // Pre-stick a glowing frost dart in the foe for Frost Blade's 藏锋·追霜 demo so detonation pops clearly!
        if (e.id === 'iai' && demoWeapon === 'frost' && this.F) {
          const d = new Dart(fAt.clone().setY(1.05), V3(1, 0, 0), 0, 10);
          d.stickIn(this.F, 5);
          this.darts.push(d);
          this.stuck = true;
        }
      }
      if (puff) {
        smokeBurst(gAt, 0.35, 4, { size: 0.18, life: 0.26 });
        if (this.foe || this.dummyMesh) smokeBurst(fAt, 0.35, 4, { size: 0.18, life: 0.26 });
      }

      this.t = 0; this.lastT = 0; this.readyAt = 0; this.si = 0;
      this.stuck = e.id === 'iai' && demoWeapon === 'frost';
      this.fvy = 0; this.fvel.set(0, 0, 0); this.prone = 0;
      this.dashCutN = -1; this.mockWindup = false; this.holdStartedAt = -1; this.holdDurCur = 0;
      this.fade = 0; this.ending = -1; this.stepTimes = []; this.beatNodes = [];
      this.flags.clear(); this.auraT = 0; this.ghostCd = 0;
      this.stick.v.set(0, 0, 0); this.stick.t = 0;
      for (const k of Object.keys(this.hold) as BtnName[]) {
        this.hold[k] = 0; this.btnFlash[k] = 0; Object.assign(this.inp.b[k], newBtn());
      }
    });
  }

  private world(): HeroWorld {
    const F = this.F, foe = this.foe, me = this;
    const hit = (k: number, sparkCol = 0xffe8c8) => {
      if (foe) {
        foe.hurt(k);
        fxSparks(foe.chest(), sparkCol, 9, 3.2);
        return 1;
      }
      if (me.dummyMesh && F) {
        me.dummyRock = Math.min(1, 0.55 + k * 0.28);
        fxSparks(F.pos.clone().setY(1.05), sparkCol, 9, 3.2);
        return 1;
      }
      return 0;
    };
    const inArc = (from: THREE.Vector3, yaw: number, range: number, half: number) => {
      if (!F) return false;
      const d = F.pos.clone().sub(from).setY(0), l = d.length();
      if (l > range + F.d.r + 0.45) return false;
      if (half >= Math.PI) return true;
      return Math.abs(wrap(Math.atan2(d.x, d.z) - yaw)) <= half + Math.atan2(F.d.r + 0.2, Math.max(0.05, l));
    };
    return {
      foes: F ? [F] : [],
      swing: o => {
        if (me.g) {
          const wid = o.weaponId ?? me.g.weaponId;
          slashArc.swing({ kind: o.kind, from: o.from, follow: me.g.pos, yaw: o.yaw, range: o.range, half: o.half, n: o.n, counter: o.counter });
          const isHvy = !!o.heavy || o.kind === 'k5' || o.kind === 'plunge' || !!o.bigSpin;
          const arcKind = o.kind === 'plunge' ? 'down' : 'horiz';
          const pal = o.counter ? 'counter'
            : wid === 'thunder' ? (isHvy ? 'thunder_heavy' : 'thunder_light')
            : wid === 'frost' ? (isHvy ? 'frost_heavy' : 'frost_light')
            : wid === 'blunt' ? (isHvy ? 'blunt_flash' : 'blunt_light')
            : isHvy ? 'heavy' : 'light';
          slashArc.dojoArc(me.g.pos, o.yaw, Math.min(1.85, Math.max(1.18, o.range * 0.66)), arcKind, pal, isHvy ? 0.45 : 0.34);
          if (isHvy || o.n === 3 || o.n === 5) me.spawnPoseGhost(0.38, 0.46, -0.34);
          // 寒山旧刀 月牙刀芒 (hs_wave): 3rd hit wide spin ring, 5th hit double giant crescent BladeWaves
          if (me.g.moves.hs_wave && o.kind === 'k3') {
            fxRing(o.from.clone().setY(0.18), 0x72e6ff, o.range * 0.92, { life: 0.30, width: 0.14 } as never);
          }
          if (me.g.moves.hs_wave && o.finalCut) {
            const d = V3(Math.sin(o.yaw), 0, Math.cos(o.yaw));
            me.waves.push(new BladeWave(o.from.clone().addScaledVector(d, 0.55).setY(0.96), d, 14.5, 0.48, 'hanshan'));
            me.waves.push(new BladeWave(o.from.clone().addScaledVector(d, 0.2).setY(1.06), d, 11.5, 0.54, 'hanshan'));
          }
          // 惊雷陌刀 八方雷旋 (th_whirl): 3.8m golden lightning whirlwind ring
          if (o.bigSpin) {
            fxRing(o.from.clone().setY(0.24), 0xffd060, 3.6, { life: 0.34, width: 0.16 } as never);
            fxSparks(o.from.clone().setY(0.9), 0xffe488, 12, 4.2);
          }
        }
        if (!inArc(o.from, o.yaw, o.range, o.half)) return 0;
        const sc = o.counter ? 0xffe070 : o.bigSpin ? 0xffd060 : me.entry?.kind === 'boon' && me.entry.accentHex ? me.entry.accentHex : 0xffe8c8;
        if (o.heavy && foe) me.fvel.set(3.2, 0, 0);
        return hit(o.counter ? 1.55 : o.heavy ? 1.3 : 0.9, sc);
      },
      sweep: o => {
        if (me.g) {
          const pal = me.g.weaponId === 'blunt' ? 'blunt_flash' : me.g.weaponId === 'frost' ? 'frost_heavy' : me.g.weaponId === 'thunder' ? 'thunder_heavy' : 'iai';
          slashArc.line({ a: o.a, b: o.b, width: o.kind === 'rel2' ? 1.05 : 0.85, y: 0.9, palette: pal, sweep: 0.025, fade: 0.34 });
          me.spawnPoseGhost(0.42, 0.48, -0.38);
          if (o.kind === 'rel2') fxRing(o.b.clone().setY(0.14), pal === 'blunt_flash' ? 0xff8040 : 0xffe898, 1.8, { life: 0.30 } as never);
        }
        if (!F) return 0;
        const ab = o.b.clone().sub(o.a).setY(0), L2 = Math.max(1e-6, ab.lengthSq());
        const t = Math.max(0, Math.min(1, F.pos.clone().sub(o.a).setY(0).dot(ab) / L2));
        const q = o.a.clone().addScaledVector(ab, t);
        return Math.hypot(F.pos.x - q.x, F.pos.z - q.z) < o.r + F.d.r + 0.4 ? hit(1.25, 0xffe488) : 0;
      },
      thunderCleave: o => {
        const dir = V3(Math.sin(o.yaw), 0, Math.cos(o.yaw)), to = o.from.clone().addScaledVector(dir, Math.min(o.len, 4.8));
        slashArc.line({ a: o.from, b: to, width: 1.02, y: 0.72, palette: 'thunder_heavy', sweep: 0.025, fade: 0.34 });
        crackLine(o.from.clone().addScaledVector(dir, 0.4), o.yaw, Math.min(o.len, 4.4), 0xffd060, 0.95);
        voxRubbleBurst(o.from.clone().addScaledVector(dir, 1.3), 8, { spd: 3.2, cols: [0x7c7464, 0xd0a858, 0x4c505c] });
        fxRing(o.from.clone().addScaledVector(dir, 1.4).setY(0.1), 0xffe060, 1.85, { life: 0.32 } as never);
        if (me.g) me.spawnPoseGhost(0.42, 0.46, -0.35);
        if (!F) return 0;
        const ab = to.clone().sub(o.from).setY(0), L2 = Math.max(1e-4, ab.lengthSq());
        const t = Math.max(0, Math.min(1, F.pos.clone().sub(o.from).setY(0).dot(ab) / L2)), q = o.from.clone().addScaledVector(ab, t);
        if (Math.hypot(F.pos.x - q.x, F.pos.z - q.z) <= 1.25 + F.d.r) {
          if (foe) me.fvel.copy(dir).multiplyScalar(5.5);
          return hit(1.6, 0xffe468);
        }
        return 0;
      },
      frostDetonate: o => {
        slashArc.line({ a: o.a, b: o.b, width: 0.72, y: 0.9, palette: 'frost_heavy', sweep: 0.02, fade: 0.30 });
        if (me.g) me.spawnPoseGhost(0.42, 0.46, -0.35);
        let hits = 0, popped = 0;
        if (F) {
          const stuckDarts = me.darts.filter(d => !d.dead && d.stuck === F);
          if (stuckDarts.length > 0) {
            for (const d of stuckDarts) d.stop(false);
            me.stuck = false;
            popped = stuckDarts.length;
            const cp = foe ? foe.chest() : F.pos.clone().setY(1.05);
            for (let i = 0; i < 6; i++) addBlock(cp.clone(), { size: 0.09, v: V3((Math.random() - 0.5) * 3.6, 1.2 + Math.random() * 2.0, (Math.random() - 0.5) * 3.6), col: i % 2 ? 0xf2fbff : 0x8bcbe0, bright: 1.2, life: 0.34, shrink: 0.45, drag: 2.5, grav: 3.2 });
            fxRing(F.pos.clone().setY(0.12), 0x86e8ff, 1.55, { life: 0.32 } as never);
            hits += hit(1.5, 0x9cf4ff);
          } else {
            hits += hit(1.15, 0x9cf4ff);
          }
        }
        return { hits, popped };
      },
      bluntFlash: o => {
        const ab = o.to.clone().sub(o.from).setY(0);
        const dir = ab.lengthSq() > 1e-4 ? ab.clone().normalize() : V3(1, 0, 0);
        slashArc.line({ a: o.from.clone().addScaledVector(dir, -0.6), b: o.to.clone().addScaledVector(dir, 0.9), width: 0.88, y: 1.0, palette: 'blunt_flash', sweep: 0.02, fade: 0.34 });
        if (me.g) me.spawnPoseGhost(0.44, 0.48, -0.35);
        if (F) {
          slashArc.clashCross(foe ? foe.chest() : F.pos.clone().setY(1.05), dir, 0.14, 'blunt_flash', 0.28, 1.45);
          if (foe) me.fvel.copy(dir).multiplyScalar(4.8);
          return hit(1.6, 0xff8c52);
        }
        return 0;
      },
      iaiGo: o => {
        if (me.g?.moves.bl_quake && !o.soft) {
          voxCrater(o.from.clone(), 2.6, { rays: 7, seamCol: 0xff8c44, spikes: 7, life: 1.0 });
          voxShockDustRing(o.from.clone(), 1.1, 3.0, 3, [0xe29a62, 0xb88a68, 0x7a685c]);
          fxRing(o.from.clone().setY(0.14), 0xffa858, 3.6, { life: 0.38, width: 0.18 } as never);
          if (foe) { me.fvel.set(6.4, 0, 0); hit(1.55, 0xffb868); }
        }
      },
      passing: o => {
        if (!F || !me.g) return;
        if (!me.g.moves.fr_mirage && !me.g.moves.bl_shadow) return;
        if (me.dashCutN === o.n) return;
        const ab = o.b.clone().sub(o.a).setY(0), L2 = Math.max(1e-6, ab.lengthSq());
        const t = Math.max(0, Math.min(1, F.pos.clone().sub(o.a).setY(0).dot(ab) / L2));
        const q = o.a.clone().addScaledVector(ab, t);
        if (Math.hypot(F.pos.x - q.x, F.pos.z - q.z) <= 1.05 + F.d.r) {
          me.dashCutN = o.n;
          const isFrost = !!me.g.moves.fr_mirage;
          const cp = foe ? foe.chest() : F.pos.clone().setY(1.05);
          slashArc.clashCross(cp, ab.clone().normalize(), 0.28, isFrost ? 'frost_heavy' : 'blunt_flash', 0.28, 1.35);
          if (!isFrost) fxRing(me.g.pos.clone().setY(0.14), 0xffb860, 1.45, { life: 0.34 } as never);
          hit(1.25, isFrost ? 0x8ef2ff : 0xffaa58);
        }
      },
      dashed: o => {
        if (!me.g?.moves.fr_mirage) return;
        // Spawn glowing cyan frost mirage decoy left behind at dash start
        if (me.decoy) { me.decoy.parent?.remove(me.decoy); me.decoy = null; }
        const grp = new THREE.Group();
        const mat = new THREE.MeshBasicMaterial({ color: 0x7ae8ff, transparent: true, opacity: 0.72 });
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.44, 1.25, 0.32), mat);
        body.position.y = 0.78;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), mat);
        head.position.y = 1.56;
        grp.add(body, head);
        grp.position.copy(o.at);
        grp.rotation.y = o.yaw;
        scene.add(grp);
        me.decoy = grp;
        me.decoyT = 0.95;
        fxRing(o.at.clone().setY(0.1), 0x88f0ff, 1.2, { life: 0.32 } as never);
      },
      slam: o => {
        const isRift = !!me.g?.moves.hs_rift || me.entry?.id === 'hs_rift';
        const isCleave = !!me.g?.moves.bl_cleave || me.entry?.id === 'bl_cleave';
        if (isRift || isCleave) {
          const dir = V3(Math.sin(o.yaw), 0, Math.cos(o.yaw));
          const col = isCleave ? 0xff8040 : 0x7ce8ff;
          crackLine(o.at.clone().addScaledVector(dir, 0.35), o.yaw, 4.2, col, 0.95);
          voxCrater(o.at.clone(), 1.55, { rays: 6, seamCol: col, spikes: 6, life: 0.90 });
          voxRubbleBurst(o.at.clone().addScaledVector(dir, 0.9), 8, { spd: 3.0, cols: [0x706a62, 0xc8bca8, 0x4c505c] });
          fxRing(o.at.clone().setY(0.1), col, 2.2, { life: 0.36 } as never);
        } else {
          voxDustPlume(o.at.clone(), 8, { r: 0.85, life: 0.42 });
          fxRing(o.at.clone().setY(0.08), 0xffaa52, o.r * 0.9, { life: 0.34 } as never);
        }
        if (me.g) slashArc.dojoArc(me.g.pos, me.g.a.yaw, 1.55, 'down', isCleave ? 'blunt_flash' : 'heavy', 0.44);
        if (!F || Math.hypot(F.pos.x - o.at.x, F.pos.z - o.at.z) > o.r + F.d.r + (isRift || isCleave ? 2.8 : 0.6)) return 0;
        if (foe) me.fvy = isRift || isCleave ? 5.6 : 4.2;
        return hit(1.4, isCleave ? 0xff9252 : isRift ? 0x8ef0ff : 0xffb868);
      },
      launch: o => {
        if (me.g) {
          slashArc.swing({ kind: 'launch', from: o.from, follow: me.g.pos, yaw: o.yaw, range: o.range, half: o.half });
          slashArc.dojoArc(me.g.pos, o.yaw, 1.48, 'up', 'launch', 0.48);
          me.spawnPoseGhost(0.42, 0.50, -0.36);
        }
        if (!inArc(o.from, o.yaw, o.range, o.half)) return 0;
        if (foe) me.fvy = 7.6;
        fxRing(o.from.clone().setY(0.08), 0xd4eaf6, 1.3, { life: 0.28 } as never);
        return hit(1.15, 0xffe488);
      },
      kick: o => {
        if (!F) return 0;
        const d = F.pos.clone().sub(o.from).setY(0);
        if (d.length() > 2.3 || d.dot(o.dir) < -0.1) return 0;
        if (foe) me.fvel.copy(o.dir).setY(0).normalize().multiplyScalar(8.5);
        fxRing(F.pos.clone().setY(0.85), 0xffd060, 1.35, { life: 0.28 } as never);
        voxRubbleBurst(F.pos.clone().setY(0.35), 7, { spd: 3.4, cols: [0xffd470, 0xd0a858, 0x4c505c] });
        return hit(1.5, 0xffd868);
      },
      dart: o => {
        const d = new Dart(o.from.clone(), o.dir.clone().multiplyScalar(TUNE.dartSpeed), 0, me.g?.moves.fr_return ? 5.2 : TUNE.dartRange);
        if (me.g?.moves.fr_return) d.back = 1.5;
        me.darts.push(d);
      },
      chaseTarget: () => (me.stuck && F ? F : null),
      chase: o => {
        me.spawnPoseGhost(0.46, 0.5);
        smokeBurst(o.from, 0.45, 7, { size: 0.24, life: 0.4 });
        smokeBurst(o.to, 0.45, 7, { size: 0.24, life: 0.4 });
        trailSeg(o.from.clone().setY(0.9), o.to.clone().setY(0.9), 0xa884ff, 0.11, { life: 0.26 });
        if (F) slashArc.clashCross(foe ? foe.chest() : F.pos.clone().setY(1.05), o.to.clone().sub(o.from).normalize(), 0.2, 'frost_heavy', 0.28, 1.4);
        for (const d of me.darts) if (d.stuck) d.stop();
        me.stuck = false;
      },
      airFoe: () => (F && F.pos.y > 0.15 ? F : null),
      airHold: (_f, y) => { if (F && foe) F.pos.y = Math.max(0.5, y - 0.1); me.fvy = 0; },
      airCut: o => {
        if (F) slashArc.clashCross(foe ? foe.chest() : F.pos.clone().setY(1.2), V3(Math.sin(o.yaw), 0, Math.cos(o.yaw)), o.n * 0.5, o.n === 3 ? 'heavy' : 'light', 0.22, o.n === 3 ? 1.35 : 1.0);
        if (o.n === 3 && foe) me.fvy = -16;
        return hit(o.n === 3 ? 1.3 : 0.9, 0xff70d0);
      },
      airSlam: o => {
        if (F && foe) F.pos.y = 0;
        me.fvy = 0;
        voxCrater(o.at.clone(), 1.5, { rays: 6, seamCol: 0xff9858, spikes: 6, life: 0.85 });
        voxShockDustRing(o.at.clone(), 0.8, 2.2, 3);
        fxRing(o.at.clone().setY(0.06), 0xffb888, 1.8, { life: 0.32 } as never);
        return hit(1.45, 0xffc888);
      },
      swoop: o => {
        me.spawnPoseGhost(0.44, 0.48);
        const isMeteor = !!me.g?.moves.th_meteor;
        slashArc.line({ a: o.a, b: o.b, width: 0.92, y: 0.65, palette: isMeteor ? 'thunder_heavy' : 'blunt_flash', sweep: 0.025, fade: 0.34 });
        voxCrater(o.b.clone(), 1.8, { rays: 6, seamCol: isMeteor ? 0xffd060 : 0xff8040, spikes: 6, life: 0.90 });
        voxShockDustRing(o.b.clone(), 0.9, 2.4, 3);
        fxRing(o.b.clone().setY(0.1), isMeteor ? 0xffe060 : 0xff9050, 2.4, { life: 0.34 } as never);
        return hit(1.45, isMeteor ? 0xffe468 : 0xff9858);
      },
      reelTarget: (from, min) => (me.stuck && F && from.distanceTo(F.pos) >= min ? { foe: F, heavy: false } : null),
      reel: o => {
        for (const d of me.darts) if (d.stuck === F) d.stop();
        me.stuck = false;
        if (me.g && foe && F) {
          trailSeg(me.g.a.chest(), foe.chest(), 0xd8283a, 0.06, { life: o.dur });
          me.fvel.copy(o.to).sub(F.pos).multiplyScalar(7);
          hit(0.85, 0xff7080);
        }
      },
      stompable: (from, y) => (F && y >= 0.5 && Math.hypot(from.x - F.pos.x, from.z - F.pos.z) <= 1.45 ? F : null),
      stomp: o => { if (foe) me.prone = 1.15; fxRing(o.foe.pos.clone().setY(0.06), 0xffd060, 1.05); return hit(1.2, 0xffe078); },
      guard: () => {},
      incoming: () => (me.manualScript?.mockIncoming && me.g?.st === 'charge' && me.g.charge >= 0.34 && F ? F.pos.clone() : null),
      iaiCatch: () => ((me.entry?.id === 'parry' && me.flags.has('parryWin')) || (me.manualScript?.mockIncoming && me.g?.st === 'charge' && me.g.charge >= 0.34) ? F?.pos.clone() ?? null : null),
      clamp: (p, r) => {
        p.x = Math.max(MINI_X - 5.2 + r, Math.min(MINI_X + 5.2 - r, p.x));
        p.z = Math.max(MINI_Z - 2.6 + r, Math.min(MINI_Z + 2.6 - r, p.z));
      },
      stickWorld: () => (me.stick.t > 0 ? me.stick.v.clone() : V3()),
      aimWorld: () => null,
    };
  }

  private pressBtn(btn: BtnName, dur = TAP, stick?: StickDir) {
    if (this.ghostCd <= 0 && (btn === 'dash' || btn === 'jump' || this.si > 0)) {
      this.spawnPoseGhost(0.40, 0.44);
    }
    this.hold[btn] = Math.max(this.hold[btn], dur);
    this.btnFlash[btn] = Math.max(this.btnFlash[btn], 0.24);
    if (stick && this.g && this.F) {
      const toF = this.F.pos.clone().sub(this.g.pos).setY(0);
      if (toF.lengthSq() > 1e-4) toF.normalize(); else toF.set(1, 0, 0);
      this.stick.v.copy(stick === 'toFoe' ? toF : stick === 'away' ? toF.multiplyScalar(-1) : V3(-toF.z, 0, toF.x));
      this.stick.t = Math.max(dur + 0.06, 0.14);
    }
  }

  private accentOf(e: SkillEntry): string {
    if (e.accentHex != null) return '#' + e.accentHex.toString(16).padStart(6, '0');
    return e.kind === 'arcana' ? '#6ae6a4' : e.kind === 'keepsake' ? '#ffd868' : e.kind === 'manual' ? '#f0c868' : '#f2c872';
  }

  private buildManualNodes(e: SkillEntry, g: Hero, sc: ManualScript): BeatNode[] {
    const id = e.id as MoveId;
    const accent = this.accentOf(e);
    const nodes: BeatNode[] = [];
    // Parry-triggered stance manual (崩劲震岳): Hold → Incoming Red Track → Release!
    if (sc.mockIncoming) {
      const holdStart = this.holdStartedAt;
      const holdDur = this.holdDurCur || (sc.steps[0]?.hold ?? 0.82);
      const holding = holdStart >= 0 && this.t < holdStart + holdDur;
      const released = holdStart >= 0 && this.t >= holdStart + holdDur;
      const fill = holding ? Math.min(1, (this.t - holdStart) / holdDur) : released ? 1 : 0;
      const dangerFill = !this.mockWindup ? 0 : released ? 1 : Math.min(1, Math.max(0, (fill - 0.35) / 0.65));
      const relFlash = released && this.t < holdStart + holdDur + 0.45;
      return [
        { kind: 'btn', btn: 'attack', gesture: 'hold', state: holding ? 1 : released ? 2 : 0, fill, col: '#ffae48' },
        { kind: 'danger', state: this.mockWindup && !released ? 1 : released ? 2 : 0, fill: dangerFill, col: '#ff5242' },
        { kind: 'btn', btn: 'attack', gesture: 'release', state: relFlash ? 1 : released ? 2 : 0, col: '#fff088' },
      ];
    }
    // Full-charge stance manuals (追步双绝 / 奔雷贯阵 / 一闪连环): Hold (live fill ring) → Release!
    if (sc.steps.length === 1 && this.keys[0] === 'hold') {
      const holdStart = this.holdStartedAt;
      const holdDur = this.holdDurCur || (sc.steps[0]?.hold ?? HOLD_FULL);
      const holding = holdStart >= 0 && this.t < holdStart + holdDur;
      const released = holdStart >= 0 && this.t >= holdStart + holdDur;
      const fill = holding ? Math.min(1, (this.t - holdStart) / holdDur) : released ? 1 : 0;
      const relFlash = released && this.t < holdStart + holdDur + 0.45;
      return [
        { kind: 'btn', btn: 'attack', gesture: 'hold', state: holding ? 1 : released ? 2 : 0, fill, col: fill > 0.85 ? '#fff088' : '#ff9a3c' },
        { kind: 'btn', btn: 'attack', gesture: 'release', state: relFlash ? 1 : released ? 2 : 0, col: accent },
      ];
    }
    const stepState = (idx: number): 0 | 1 | 2 => {
      if (this.si <= idx) return 0;
      const st = this.stepTimes[idx] ?? -9;
      return this.t - st < 0.28 ? 1 : 2;
    };
    // 月牙刀芒: 5-hit combo with 3rd & 5th emphasized in gold!
    if (id === 'hs_wave') {
      for (let i = 0; i < sc.steps.length; i++) {
        nodes.push({
          kind: 'btn', btn: 'attack', gesture: 'tap',
          state: stepState(i),
          col: i === 2 || i === 4 ? '#f0c868' : undefined,
        });
      }
      return nodes;
    }
    // 满天撒星: single dart beat (demo throws twice to show rhythm cleanly)
    if (id === 'fr_fan') {
      return [{
        kind: 'btn', btn: 'special', gesture: 'tap',
        state: this.inp.b.special.down || this.btnFlash.special > 0 ? 1 : this.si > 0 ? 2 : 0,
        col: accent,
      }];
    }
    for (let i = 0; i < sc.steps.length; i++) {
      const key = this.keys[i];
      const btn: BtnName = isPress(key) ? KEY_BTN[key] : 'attack';
      const dir = sc.steps[i].stick;
      if (i === 1 && id === 'fr_chase') {
        nodes.push({ kind: 'pin', state: this.stuck ? 1 : this.si > 1 ? 2 : 0, col: '#a884ff' });
      }
      if (i === 1 && (id === 'hs_rift' || id === 'th_meteor' || id === 'bl_cleave')) {
        nodes.push({ kind: 'air', state: this.si >= 1 && g.y > 0.12 ? 1 : this.si > 1 ? 2 : 0, col: '#84e4ff' });
      }
      if (i === 2 && id === 'hs_cloud') {
        nodes.push({ kind: 'air', state: this.si >= 2 && g.y > 0.12 ? 1 : this.si > 2 ? 2 : 0, col: '#ff8ad8' });
      }
      if (i === 2 && id === 'th_whirl') {
        const waitFill = this.si < 2 ? 0 : this.si === 2 ? Math.min(1, Math.max(0, (this.t - this.lastT) / 0.55)) : 1;
        nodes.push({ kind: 'pause', state: this.si === 2 ? 1 : this.si > 2 ? 2 : 0, fill: waitFill, col: '#ffd26a' });
      }
      nodes.push({
        kind: 'btn', btn, gesture: 'tap', dir,
        state: stepState(i),
        col: i === sc.steps.length - 1 ? accent : undefined,
      });
    }
    return nodes;
  }

  update(dt: number): BeatState {
    if (!this.entry || !this.g) return { nodes: [], pulseT: 0, accent: '#ffd868' };
    const g = this.g, foe = this.foe, e = this.entry, w = (this.w ??= this.world());
    this.t += dt;
    this.tickGhosts(dt);
    this.stick.t = Math.max(0, this.stick.t - dt);
    for (const n of Object.keys(this.btnFlash) as BtnName[]) {
      this.btnFlash[n] = Math.max(0, this.btnFlash[n] - dt);
    }

    withCueMuted(() => {
      if (this.ending < 0) {
        if (this.manualScript) {
          const sc = this.manualScript;
          // Parry-triggered manual (bl_quake): foe visibly winds up right before stance release!
          if (sc.mockIncoming && !this.mockWindup && foe && g.st === 'charge' && g.charge >= 0.36) {
            this.mockWindup = true;
            foe.attack(1.3);
            fxRing(foe.chest(), 0xff5242, 1.25, { life: 0.32 } as never);
            fxSparks(foe.chest(), 0xffe484, 10, 3.6);
          }
          if (this.si < sc.steps.length) {
            const p = sc.steps[this.si], key = this.keys[this.si];
            const ready = this.t - this.lastT >= (p.after ?? (this.si ? 0.12 : 0.32)) && (!p.when || p.when(g, this));
            this.readyAt = ready ? this.readyAt + dt : 0;
            const last = this.si === sc.steps.length - 1;
            if (isPress(key) && ready && (!last || this.readyAt >= 0.10)) {
              const btn = KEY_BTN[key];
              const dur = p.hold ?? (key === 'hold' ? HOLD_FULL : TAP);
              this.pressBtn(btn, dur, p.stick);
              if (dur > TAP) { this.holdStartedAt = this.t; this.holdDurCur = dur; }
              this.stepTimes[this.si] = this.t;
              this.lastT = this.t + (dur > TAP ? dur : 0);
              this.si++; this.readyAt = 0;
            }
          } else if (this.t - this.lastT > sc.tail) {
            this.ending = 0;
          }
          if (this.t > 5.4) this.ending = 0;
          this.beatNodes = this.buildManualNodes(e, g, sc);
        } else if (e.kind === 'arcana' || e.kind === 'keepsake') {
          this.auraT += dt;
          if (this.auraT > 0.72) {
            this.auraT = 0;
            const col = e.kind === 'arcana' ? 0x7ef0aa : 0xffd868;
            fxRing(g.pos.clone().setY(0.08), col, 1.35, { life: 0.65 } as never);
            fxSparks(g.pos.clone().setY(1.0), col, 5, 1.6);
          }
          g.a.yaw = 0.35 + Math.sin(this.t * 1.1) * 0.25;
          this.beatNodes = [{
            kind: 'aura',
            state: 1,
            fill: (this.t % 1.4) / 1.4,
            col: e.kind === 'arcana' ? '#70eda8' : '#ffd868',
          }];
        } else {
          this.driveScript(e, g, foe);
        }
      }

      for (const n of Object.keys(this.hold) as BtnName[]) {
        const b = this.inp.b[n], d = this.hold[n] > 0;
        this.hold[n] = Math.max(0, this.hold[n] - dt);
        const was = b.held;
        b.pressed = d && !b.down; b.released = !d && b.down; b.down = d;
        b.held = d ? b.held + dt : 0;
        if (b.released) b.last = was;
      }

      g.qi = Hero.QI_MAX;
      g.update(dt, this.inp as unknown as Input, w);
      g.a.root.updateMatrixWorld(true);
      g.a.update(dt);
      // Emit cyan-jade pose afterimages during fast displacement (matching v3_01 & v3_04!)
      if (this.ghostCd <= 0 && g.pos.distanceTo(this.lastGhostPos) > 0.52) {
        this.spawnPoseGhost(0.38, 0.42);
      }

      if (this.hShad) {
        this.hShad.position.set(g.pos.x - MINI_X, 0.02, g.pos.z - MINI_Z);
        this.hShad.scale.setScalar(Math.max(0.45, 1 - g.y * 0.22));
      }

      if (this.dummyMesh) {
        const body = this.dummyMesh.userData.body as THREE.Group | undefined;
        if (body) {
          this.dummyRock = Math.max(0, this.dummyRock - dt * 3.8);
          body.rotation.z = -Math.sin(this.dummyRock * Math.PI * 2.5) * this.dummyRock * 0.18;
        }
        if (this.fShad && this.F) {
          this.fShad.visible = true;
          this.fShad.position.set(this.F.pos.x - MINI_X, 0.02, this.F.pos.z - MINI_Z);
          this.fShad.scale.setScalar(1.0);
        }
      } else if (foe && this.F) {
        foe.update(dt);
        if (this.fvy !== 0 || foe.home.y > 0) {
          foe.home.y += this.fvy * dt; this.fvy -= 20 * dt;
          if (foe.home.y <= 0) { foe.home.y = 0; this.fvy = 0; }
        }
        if (this.fvel.lengthSq() > 1e-3) {
          foe.home.addScaledVector(this.fvel, dt);
          foe.home.x = Math.max(MINI_X - 4.8, Math.min(MINI_X + 4.8, foe.home.x));
          this.fvel.multiplyScalar(Math.exp(-5 * dt));
        }
        foe.place(foe.home);
        if (this.fShad) {
          this.fShad.visible = true;
          this.fShad.position.set(foe.home.x - MINI_X, 0.02, foe.home.z - MINI_Z);
          this.fShad.scale.setScalar(Math.max(0.45, 1 - foe.home.y * 0.22));
        }
        if (this.prone > 0) {
          const down = Math.min(1, (1.15 - this.prone) / 0.1, this.prone / 0.25);
          foe.body.rotation.x = Math.PI / 2 * down;
          foe.body.position.y = 0.24 * down;
          this.prone = Math.max(0, this.prone - dt);
          if (!this.prone) { foe.body.rotation.x = 0; foe.body.position.y = 0; }
        }
      } else if (this.fShad) {
        this.fShad.visible = false;
      }

      for (const d of this.darts) {
        if (d.dead) continue;
        if (d.stuck) { d.ride(dt); continue; }
        if (d.returning && g) d.homeTo(g.pos.clone().setY(1.0), TUNE.dartSpeed * 1.15, dt);
        const p0 = d.step(dt);
        if (this.F) {
          const fPos = this.F.pos;
          const ab = d.p.clone().sub(p0).setY(0), L2 = Math.max(1e-6, ab.lengthSq());
          const t = Math.max(0, Math.min(1, fPos.clone().sub(p0).setY(0).dot(ab) / L2));
          const q = p0.clone().addScaledVector(ab, t);
          if (Math.hypot(fPos.x - q.x, fPos.z - q.z) < 0.72 && d.p.y < 2.4 && !d.passed.has(1)) {
            if (foe) foe.hurt(d.returning ? 0.85 : 0.45);
            else this.dummyRock = 0.6;
            fxSparks(fPos.clone().setY(1.0), d.returning ? 0xffe080 : 0x9cf0ff, d.returning ? 10 : 6, 3.0);
            if (d.back > 0) {
              d.passed.add(1);
            } else {
              d.stickIn(this.F, 3);
              this.stuck = true;
            }
          } else if (d.returning && g && d.p.distanceTo(g.pos.clone().setY(1.0)) < 0.75) {
            d.stop(false);
          } else if (d.life <= 0) {
            if (d.back > 0 && !d.returning) d.turnBack();
            else d.stop(false);
          }
        } else if (d.life <= 0) {
          if (d.back > 0 && !d.returning) d.turnBack();
          else d.stop(false);
        }
      }
      for (const bw of this.waves) {
        if (bw.dead) continue;
        bw.step(dt);
        if (this.F && !bw.hit.has(1) && Math.hypot(bw.p.x - this.F.pos.x, bw.p.z - this.F.pos.z) < 1.25) {
          bw.hit.add(1);
          if (foe) foe.hurt(0.85);
          else this.dummyRock = 0.75;
          fxSparks(this.F.pos.clone().setY(1.05), 0xdff6ff, 10, 3.4);
        }
        if (bw.life <= 0) bw.kill();
      }
      if (this.decoy) {
        this.decoyT -= dt;
        if (this.decoyT <= 0) {
          const dp = this.decoy.position.clone().setY(0.95);
          fxRing(dp.clone().setY(0.14), 0x86eeff, 1.85, { life: 0.34 } as never);
          fxSparks(dp, 0xb8f6ff, 14, 4.2);
          this.decoy.traverse(o => {
            const m = o as THREE.Mesh;
            if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
          });
          this.decoy.parent?.remove(this.decoy);
          this.decoy = null;
        }
      }

      this.fade = Math.min(1, this.fade + dt / 0.22);
      if (this.ending >= 0) {
        this.ending += dt;
        if (this.ending >= 0.34) { this.spawnCycle(true); return; }
      }
    });

    return { nodes: this.beatNodes, pulseT: this.t, accent: this.accentOf(e) };
  }

  private driveScript(e: SkillEntry, g: Hero, foe: BattleActor | null) {
    const id = e.id;
    const t = this.t;
    const accent = this.accentOf(e);
    const once = (k: string, cond: boolean, fn: () => void) => {
      if (cond && !this.flags.has(k)) { this.flags.add(k); fn(); }
    };
    const isLit = (b: BtnName) => this.inp.b[b].down || this.btnFlash[b] > 0;

    if (id === 'lianhuan' || (e.kind === 'boon' && e.target === 'attack')) {
      const hits = this.weaponId === 'thunder' ? 3 : this.weaponId === 'frost' ? 6 : this.weaponId === 'blunt' ? 2 : 5;
      const inCut = g.st === 'k1' || g.st === 'k2' || g.st === 'k3' || g.st === 'k4' || g.st === 'k5';
      const canPressNext = this.si === 0
        ? t >= 0.14
        : this.si < hits && t - this.lastT >= 0.16 && (inCut ? g.t / Math.max(0.05, g.dur) >= 0.44 : g.st === 'free');
      if (canPressNext) {
        this.pressBtn('attack', TAP, 'toFoe');
        this.lastT = t;
        this.si++;
      }
      this.beatNodes = [
        {
          kind: 'btn', btn: 'attack', gesture: 'tap',
          state: isLit('attack') ? 1 : this.si > 0 ? 2 : 0,
          pips: { total: hits, done: Math.min(this.si, hits), heavyLast: true },
          col: accent,
        },
      ];
      if (this.si >= hits && t - this.lastT > 0.95) this.ending = 0;
      if (t > 4.2) this.ending = 0;
      return;
    }

    if (id === 'iai' || (e.kind === 'boon' && (e.steps?.includes('hold') ?? false))) {
      // Full charge duration: holdToCharge (0.35) + chargeFull (0.65) = 1.00s → 1.04s guarantees real Hero stance release!
      const holdStart = 0.16, holdDur = this.weaponId === 'blunt' ? 0.62 : HOLD_FULL, relAt = holdStart + holdDur;
      let fill = 0;
      if (t >= holdStart && t < relAt) {
        this.hold.attack = 0.08;
        fill = Math.min(1, (t - holdStart) / holdDur);
        if (Math.floor(t * 7) !== Math.floor((t - 0.03) * 7)) {
          fxRing(g.pos.clone().setY(0.08), fill > 0.85 ? 0xfff088 : 0xff9a38, 0.7 + fill * 0.6, { life: 0.2 } as never);
        }
      } else if (t >= relAt) {
        fill = 1;
      }
      const holding = t >= holdStart && t < relAt;
      const released = t >= relAt;
      const relFlash = released && t < relAt + 0.42;
      this.beatNodes = [
        { kind: 'btn', btn: 'attack', gesture: 'hold', state: holding ? 1 : released ? 2 : 0, fill, col: fill > 0.85 ? '#fff088' : '#ff9a3c' },
        { kind: 'btn', btn: 'attack', gesture: 'release', state: relFlash ? 1 : released ? 2 : 0, col: '#ffe878' },
      ];
      if (t > relAt + 1.15) this.ending = 0;
      return;
    }

    if (id === 'parry') {
      const holdStart = 0.14, dangerStart = 0.34, hitAt = 0.88;
      const holding = t >= holdStart && t < hitAt;
      const parried = t >= hitAt;
      const parryFlash = parried && t < hitAt + 0.45;
      const holdFill = holding ? Math.min(1, (t - holdStart) / (hitAt - holdStart)) : parried ? 1 : 0;
      const dangerFill = t < dangerStart ? 0 : Math.min(1, (t - dangerStart) / (hitAt - dangerStart));
      if (holding) this.hold.attack = 0.08;
      once('foeAtk', t >= 0.48 && !!foe, () => {
        foe!.attack(1.4);
        fxRing(foe!.chest(), 0xff5242, 1.15, { life: 0.32 } as never);
      });
      once('parryArm', t >= hitAt - 0.06, () => {
        this.flags.add('parryWin');
      });
      once('parryHit', parried && !!foe, () => {
        fxRing(g.pos.clone().add(V3(0.7, 0.9, 0)), 0xfff6c8, 1.7, { life: 0.32 } as never);
        fxSparks(g.pos.clone().add(V3(0.7, 1.0, 0)), 0xffe488, 16, 4.5);
        foe!.hurt(1.5);
        this.fvel.set(7.5, 0, 0);
      });
      this.beatNodes = [
        { kind: 'btn', btn: 'attack', gesture: 'hold', state: holding ? 1 : parried ? 2 : 0, fill: holdFill, col: '#ffae48' },
        { kind: 'danger', state: t >= dangerStart && !parried ? 1 : parried ? 2 : 0, fill: dangerFill, col: '#ff5242' },
        { kind: 'btn', btn: 'attack', gesture: 'release', state: parryFlash ? 1 : parried ? 2 : 0, col: '#fff088' },
      ];
      if (t > 2.25) this.ending = 0;
      return;
    }

    if (id === 'dash' || id === 'dcut' || id === 'counter' || id === 'counterEdge' || (e.kind === 'boon' && e.target === 'dash')) {
      const isCounter = id === 'counter' || id === 'counterEdge', isDcut = id === 'dcut';
      const dangerStart = 0.14, dashAt = 0.52, cutAt = isCounter ? 0.82 : 0.62;
      once('foeSw', t >= 0.34 && !!foe, () => {
        foe!.attack(1.4);
        if (isCounter) fxRing(foe!.chest(), 0xff5242, 1.1, { life: 0.26 } as never);
      });
      once('doDash', t >= dashAt, () => {
        this.pressBtn('dash', TAP, isCounter ? 'side' : 'toFoe');
        if (isCounter) {
          g.counterT = 0.9; // Arm real Hero 回锋斩 counter window!
          fxRing(g.pos.clone().setY(0.12), 0x82dcff, 1.6, { life: 0.35 } as never);
        }
      });
      once('doCut', (isDcut && t >= cutAt) || (isCounter && t >= cutAt), () => {
        this.pressBtn('attack', TAP, 'toFoe');
        if (isCounter && foe) {
          fxSparks(foe.chest(), 0xffd858, 14, 4.2);
          slashArc.clashCross(foe.chest(), V3(1, 0, 0), 0.3, 'counter', 0.28, 1.3);
        }
      });
      const dashed = t >= dashAt, cutDone = (isDcut || isCounter) && t >= cutAt;
      const dangerFill = t < dangerStart ? 0 : Math.min(1, (t - dangerStart) / (dashAt - dangerStart));
      if (isCounter) {
        this.beatNodes = [
          { kind: 'danger', state: t >= dangerStart && !dashed ? 1 : dashed ? 2 : 0, fill: dangerFill, col: '#ff5242' },
          { kind: 'btn', btn: 'dash', gesture: 'tap', dir: 'side', state: isLit('dash') ? 1 : dashed ? 2 : 0, col: '#7ce8ff' },
          { kind: 'btn', btn: 'attack', gesture: 'tap', state: isLit('attack') ? 1 : cutDone ? 2 : 0, col: '#ffe068' },
        ];
      } else if (isDcut) {
        this.beatNodes = [
          { kind: 'btn', btn: 'dash', gesture: 'tap', dir: 'toFoe', state: isLit('dash') ? 1 : dashed ? 2 : 0, col: '#7ce8ff' },
          { kind: 'btn', btn: 'attack', gesture: 'tap', state: isLit('attack') ? 1 : cutDone ? 2 : 0, col: '#ffe068' },
        ];
      } else {
        this.beatNodes = [
          { kind: 'btn', btn: 'dash', gesture: 'tap', dir: 'toFoe', state: isLit('dash') ? 1 : dashed ? 2 : 0, col: '#7ce8ff' },
        ];
      }
      if (t > 2.1) this.ending = 0;
      return;
    }

    if (id === 'jump' || id === 'plunge' || (e.kind === 'boon' && e.target === 'jump')) {
      const doPlunge = id === 'plunge';
      const jAt = 0.26, cutAt = 0.56;
      once('j1', t >= jAt, () => this.pressBtn('jump', TAP, 'toFoe'));
      once('jCut', doPlunge && t >= cutAt, () => this.pressBtn('attack', TAP, 'toFoe'));
      const jumped = t >= jAt, cutDone = doPlunge && t >= cutAt;
      if (doPlunge) {
        this.beatNodes = [
          { kind: 'btn', btn: 'jump', gesture: 'tap', state: isLit('jump') ? 1 : jumped ? 2 : 0, col: '#84e4ff' },
          { kind: 'air', state: jumped && !cutDone ? 1 : cutDone ? 2 : 0, col: '#84e4ff' },
          { kind: 'btn', btn: 'attack', gesture: 'tap', state: isLit('attack') ? 1 : cutDone ? 2 : 0, col: '#ffaa58' },
        ];
      } else {
        this.beatNodes = [
          { kind: 'btn', btn: 'jump', gesture: 'tap', state: isLit('jump') ? 1 : jumped ? 2 : 0, col: '#84e4ff' },
        ];
      }
      if (t > 1.95) this.ending = 0;
      return;
    }

    if (id === 'pin') {
      const dangerStart = 0.14, throwAt = 0.44;
      once('pinWind', t >= dangerStart && !!foe, () => {
        foe!.attack(1.3);
        fxRing(foe!.chest(), 0xff5242, 1.1, { life: 0.34 } as never);
      });
      once('pinDart', t >= throwAt, () => {
        this.pressBtn('special', TAP, 'toFoe');
      });
      once('pinLock', t >= throwAt + 0.18 && !!foe, () => {
        fxRing(foe!.home.clone().setY(0.14), 0xf6c860, 1.15, { life: 0.72 } as never);
        fxRing(foe!.home.clone().setY(0.95), 0xa884ff, 0.78, { life: 0.65 } as never);
        fxSparks(foe!.chest(), 0xd4b0ff, 12, 3.2);
      });
      const thrown = t >= throwAt;
      const dangerFill = t < dangerStart ? 0 : Math.min(1, (t - dangerStart) / (throwAt - dangerStart));
      this.beatNodes = [
        { kind: 'danger', state: t >= dangerStart && !thrown ? 1 : thrown ? 2 : 0, fill: dangerFill, col: '#ff5242' },
        { kind: 'btn', btn: 'special', gesture: 'tap', state: isLit('special') ? 1 : thrown ? 2 : 0, col: '#c090ff' },
      ];
      if (t > 2.2) this.ending = 0;
      return;
    }

    if (id === 'dart' || id === 'quickBreath' || (e.kind === 'boon' && e.target === 'special')) {
      for (let k = 0; k < 3; k++) {
        once(`d${k}`, t >= 0.22 + k * 0.30, () => { this.pressBtn('special', TAP, 'toFoe'); this.si = k + 1; });
      }
      this.beatNodes = [
        {
          kind: 'btn', btn: 'special', gesture: 'tap',
          state: isLit('special') ? 1 : this.si > 0 ? 2 : 0,
          pips: { total: 3, done: this.si },
          col: '#96b4ff',
        },
      ];
      if (t > 2.1) this.ending = 0;
      return;
    }

    if (id === 'ult') {
      const qteEnd = 0.52;
      const wid = this.weaponId;
      const ultCol = wid === 'thunder' ? 0xffd458 : wid === 'frost' ? 0x86eeff : wid === 'blunt' ? 0xff8048 : 0xffd860;
      once('u0', t >= 0.20, () => {
        this.pressBtn('ult', 0.24, 'toFoe');
        fxRing(g.pos.clone().setY(0.1), ultCol, 1.9, { life: 0.45 } as never);
      });
      if (wid === 'thunder') {
        // 惊雷陌刀 · 天雷裂岳：跃起劈山裂地 + 三道落雷
        once('uJump', t >= 0.40, () => this.pressBtn('jump', TAP, 'toFoe'));
        once('uSlam', t >= 0.68, () => this.pressBtn('attack', TAP, 'toFoe'));
        once('uBolt1', t >= 1.02 && !!foe, () => {
          crackLine(g.pos.clone(), Math.PI / 2, 4.0, 0xffd060, 1.0);
          voxLightningBolt(foe!.home.clone(), { height: 5.5, coreCol: 0xffffff, rimCol: 0xffe478, life: 0.38, radius: 1.9 });
          foe!.hurt(1.8); fxSparks(foe!.chest(), 0xfff098, 18, 5.0);
        });
        once('uBolt2', t >= 1.32 && !!foe, () => {
          voxLightningBolt(foe!.home.clone().add(V3(-0.7, 0, 0.5)), { height: 5.0, coreCol: 0xffffff, rimCol: 0xffd458, life: 0.34, radius: 1.4 });
          voxLightningBolt(foe!.home.clone().add(V3(0.6, 0, -0.5)), { height: 5.0, coreCol: 0xffffff, rimCol: 0xffd458, life: 0.34, radius: 1.4 });
          fxRing(foe!.home.clone().setY(0.14), 0xffe060, 2.8, { life: 0.42 } as never);
        });
      } else if (wid === 'frost') {
        // 霜鳞短刃 · 千霜影杀：齐射影针成网 + 寒影瞬穿齐爆霜晶
        once('u1', t >= qteEnd && !!foe, () => {
          for (let k = -2; k <= 2; k++) {
            const d = new Dart(g.pos.clone().setY(1.0), V3(1, 0, k * 0.16).normalize().multiplyScalar(TUNE.dartSpeed), 0, 8);
            this.darts.push(d);
          }
          fxRing(foe!.home.clone().setY(0.12), 0x86eeff, 1.9, { life: 0.4 } as never);
        });
        once('u2', t >= 0.92 && !!foe, () => {
          this.pressBtn('dash', TAP, 'toFoe');
          for (let k = 0; k < 4; k++) {
            slashArc.clashCross(foe!.chest().add(V3((k - 1.5) * 0.28, (k % 2 - 0.5) * 0.3, 0)), V3(1, 0, (k - 1.5) * 0.3), k * 0.7, 'frost_heavy', 0.32, 1.45);
          }
          fxRing(foe!.home.clone().setY(0.14), 0xa8f8ff, 2.5, { life: 0.45 } as never);
          fxSparks(foe!.chest(), 0xd8fcff, 22, 5.2);
          foe!.hurt(1.8);
        });
      } else if (wid === 'blunt') {
        // 无锋断刃 · 听声一念斩：凝滞聚势 + 一字赤金居合贯通
        once('u1', t >= qteEnd && !!foe, () => {
          fxRing(g.pos.clone().setY(0.95), 0xfff4e0, 2.1, { life: 0.34 } as never);
          this.spawnPoseGhost(0.5, 0.55);
        });
        once('u2', t >= 0.98 && !!foe, () => {
          const from = g.pos.clone(), to = foe!.home.clone().add(V3(1.1, 0, 0));
          g.pos.copy(to);
          slashArc.line({ a: from.clone().add(V3(-0.8, 0, 0)), b: to.clone().add(V3(0.8, 0, 0)), width: 1.25, y: 1.0, palette: 'blunt_flash', sweep: 0.02, fade: 0.44 });
          slashArc.clashCross(foe!.chest(), V3(1, 0, 0), 0.12, 'blunt_flash', 0.38, 1.8);
          voxCrater(foe!.home.clone(), 2.4, { rays: 7, seamCol: 0xff8048, spikes: 7, life: 0.95 });
          fxRing(foe!.home.clone().setY(0.14), 0xffa870, 3.0, { life: 0.44 } as never);
          fxSparks(foe!.chest(), 0xffe4c4, 24, 5.6);
          foe!.hurt(2.0);
        });
      } else {
        // 寒山旧刀 · 不见刀：烟身残影穿梭 + 归鞘八段齐爆
        once('u1', t >= qteEnd && !!foe, () => {
          this.pressBtn('dash', TAP, 'toFoe');
          slashArc.clashCross(foe!.chest(), V3(1, 0, 0), 0.45, 'heavy', 0.3, 1.5);
          slashArc.clashCross(foe!.chest(), V3(0, 0, 1), -0.45, 'heavy', 0.3, 1.5);
          foe!.hurt(1.2); fxSparks(foe!.chest(), 0xffe488, 14, 4);
        });
        once('u2', t >= 1.12 && !!foe, () => {
          for (let k = 0; k < 4; k++) {
            slashArc.clashCross(foe!.chest().add(V3((k - 1.5) * 0.32, (k % 2 - 0.5) * 0.28, 0)), V3(1, 0, 0.3), k * 0.55, 'heavy', 0.34, 1.5);
          }
          fxRing(foe!.home.clone().setY(0.12), 0xffd860, 2.4, { life: 0.45 } as never);
          fxSparks(foe!.chest(), 0xfff098, 22, 5.2);
          foe!.hurt(1.8);
        });
      }
      this.beatNodes = [
        { kind: 'qte', state: t < qteEnd ? 1 : 2, fill: Math.min(1, t / qteEnd), col: '#ffd860' },
        { kind: 'btn', btn: 'ult', gesture: 'tap', state: isLit('ult') ? 1 : t >= 0.20 ? 2 : 0, col: '#ffe678' },
      ];
      if (t > 2.40) this.ending = 0;
      return;
    }

    once('p1', t >= 0.36, () => {
      this.pressBtn('attack', TAP, 'toFoe');
      fxRing(g.pos.clone().setY(0.1), e.accentHex ?? 0xffd27a, 1.5, { life: 0.4 } as never);
    });
    const fired = t >= 0.36;
    this.beatNodes = [
      { kind: 'btn', btn: 'attack', gesture: 'tap', state: isLit('attack') ? 1 : fired ? 2 : 0, col: accent },
    ];
    if (t > 1.9) this.ending = 0;
  }

  hide() {
    this.clearActors(false);
    if (this.dojo) this.dojo.visible = false;
    if (this.daisGroup) this.daisGroup.visible = false;
    this.heroMode = false;
    this.entry = null;
  }

  dispose() {
    this.hide();
    if (this.dojo) {
      this.dojo.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
      });
      this.dojo.parent?.remove(this.dojo);
      this.dojo = null;
      this.dojoProps = null;
      this.daisGroup = null;
    }
  }
}

export class MoveStage {
  private mesh: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;
  private tex: THREE.CanvasTexture | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private sim = new MiniGhostSim();
  private cam = new THREE.PerspectiveCamera(31, 2, 0.1, 40);
  private entry: SkillEntry | null = null;
  private heroProfile: HeroShowcaseData | null = null;
  private lastHeroKey = '';
  private heroDef: ModelDef = modelDef('fine_hat');
  private weaponId: WeaponId = 'hanshan';
  private weaponLv = 0;
  private beat: BeatState = { nodes: [], pulseT: 0, accent: '#ffd868' };
  private uiAccum = 0;
  private lastW = 0;
  private lastH = 0;
  private lastEntryKey = '';
  private rect = { cx: 0, cy: 0, w: 0, h: 0 };
  private vpCss = { x: 0, y: 0, w: 0, h: 0 };
  private demoBtnRect: { x: number; y: number; w: number; h: number } | null = null;
  private visibleAlpha = 0;
  mode: 'inspector' | 'manualDojo' = 'inspector';
  relicMode = false;
  emptyNote: string | null = null;
  relicCenter: { x: number; y: number; size: number } | null = null;
  overviewSlot: 0 | 1 | 2 = 0;
  overviewHot: 0 | 1 | 2 | -1 = -1;
  slotCenters: Array<{ x: number; y: number; size: number }> = [];
  slotRects: Array<{ x: number; y: number; w: number; h: number }> = [];
  termHits: TermHit[] = [];
  activeTermId: TermId | null = null;
  demoBtnHot = false;
  canPlay3d = false;

  setActiveTerm(id: TermId | null) {
    if (this.activeTermId !== id) {
      this.activeTermId = id;
      this.uiAccum = 1;
    }
  }

  constructor(private L: UiLayer, order = 62) {
    this.mat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.renderOrder = order;
    this.mesh.visible = false;
    L.text.scene.add(this.mesh);
  }

  private hatOff = false;
  setContext(heroDef: ModelDef, weaponId: WeaponId, weaponLv: number, hatOff = false) {
    this.heroDef = heroDef;
    this.weaponId = weaponId;
    this.weaponLv = weaponLv;
    this.hatOff = hatOff;
  }

  setEntry(e: SkillEntry | null, canPlay3d = false) {
    if (this.heroProfile) { this.heroProfile = null; this.lastHeroKey = ''; }
    const key = e
      ? `${this.mode}:${this.relicMode ? 1 : 0}:${PAD.device}:${PAD.family}:${e.kind}:${e.id}:${e.tier}:${e.weaponId ?? this.weaponId}:${this.weaponLv}:${e.attached?.length ?? 0}:${canPlay3d ? 1 : 0}`
      : `empty:${this.mode}:${this.relicMode ? 1 : 0}:${this.emptyNote ?? ''}`;
    if (key !== this.lastEntryKey) {
      this.lastEntryKey = key;
      this.entry = e;
      this.canPlay3d = canPlay3d;
      if (e && !this.relicMode) this.sim.start(e, this.heroDef, this.weaponId, this.weaponLv, this.mode === 'inspector');
      else this.sim.hide();
      this.uiAccum = 1;
    }
  }

  setHeroShowcase(profile: HeroShowcaseData | null) {
    if (!profile) {
      if (this.heroProfile) { this.heroProfile = null; this.lastHeroKey = ''; this.sim.hide(); }
      return;
    }
    this.entry = null;
    this.relicMode = false;
    this.emptyNote = null;
    this.relicCenter = null;
    this.lastEntryKey = '';
    this.canPlay3d = false;
    const modelKey = `${this.heroDef.id}:${this.weaponId}:${this.weaponLv}:${this.hatOff ? 1 : 0}`;
    const fullKey = `${modelKey}|${this.overviewSlot}|${this.overviewHot}|${profile.hp}/${profile.maxHp}|${profile.dmgPct}|${profile.maxDarts}|${profile.intent}|${profile.arcanaUsed}/${profile.arcanaCap}|${profile.keepsakeName}|${profile.keepsakeStar}|${profile.arcanaSummary}|${profile.synergyLine ?? ''}|${profile.roomLabel}`;
    const prevModelKey = this.lastHeroKey.split('|')[0];
    this.heroProfile = profile;
    if (modelKey !== prevModelKey) {
      this.sim.startHero(this.heroDef, this.weaponId, this.weaponLv, this.hatOff);
    }
    if (fullKey !== this.lastHeroKey) {
      this.lastHeroKey = fullKey;
      this.uiAccum = 1;
    }
  }

  layout(cx: number, cy: number, w: number, h: number) {
    this.rect = { cx, cy, w, h };
  }

  hitDemoBtn(x: number, y: number): boolean {
    const r = this.demoBtnRect;
    return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  hitOverviewSlot(x: number, y: number): 0 | 1 | 2 | -1 {
    for (let i = 0; i < this.slotRects.length; i++) {
      const r = this.slotRects[i];
      if (r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return i as 0 | 1 | 2;
    }
    return -1;
  }

  hitViewport(x: number, y: number): boolean {
    const v = this.vpCss;
    return v.w > 8 && x >= v.x && x <= v.x + v.w && y >= v.y && y <= v.y + v.h;
  }

  dragYaw(dxPx: number) {
    if (this.heroProfile) this.sim.dragHeroYaw(dxPx * 0.013);
  }

  update(dt: number, alpha: number) {
    this.visibleAlpha = alpha;
    const hasContent = !!this.entry || !!this.heroProfile || (this.relicMode && !!this.emptyNote);
    if (!hasContent || alpha <= 0.02 || this.rect.w < 40 || this.rect.h < 40) {
      this.mesh.visible = false;
      this.demoBtnRect = null;
      this.relicCenter = null;
      this.termHits = [];
      this.vpCss.w = 0;
      return;
    }
    PAUSE.fx = true;
    if (this.heroProfile) {
      this.sim.updateHero(dt);
    } else if (this.entry && !this.relicMode) {
      this.beat = this.sim.update(dt);
    }
    this.uiAccum += dt;
    const cdpr = uiTexDpr(this.L, this.rect.w, this.rect.h);
    const W = Math.max(64, Math.round(this.rect.w * cdpr));
    const H = Math.max(64, Math.round(this.rect.h * cdpr));
    if (W !== this.lastW || H !== this.lastH || !this.canvas) {
      this.lastW = W; this.lastH = H;
      if (!this.canvas) {
        this.canvas = markPersistentCanvas(makeCanvas(W, H) as HTMLCanvasElement);
      } else {
        if (this.tex) { this.tex.dispose(); this.tex = null; }
        this.canvas.width = W;
        this.canvas.height = H;
      }
      this.ctx = this.canvas.getContext('2d')!;
      this.ctx.imageSmoothingEnabled = false;
      this.tex = new THREE.CanvasTexture(this.canvas);
      this.tex.magFilter = BODY_FONT.current !== 'pixel' ? THREE.LinearFilter : THREE.NearestFilter;
      this.tex.minFilter = THREE.LinearFilter;
      this.tex.generateMipmaps = false;
      this.tex.colorSpace = THREE.SRGBColorSpace;
      this.mat.map = this.tex;
      this.mat.needsUpdate = true;
      this.uiAccum = 1;
    }
    if (this.uiAccum >= 1 / 24) {
      this.uiAccum = 0;
      if (this.heroProfile) this.paintHeroShowcase(this.ctx!, W, H, cdpr);
      else if (this.relicMode || !this.entry) this.paintRelicInspector(this.ctx!, W, H, cdpr);
      else this.paint(this.ctx!, W, H, cdpr);
      if (this.tex) this.tex.needsUpdate = true;
    }
    this.mat.opacity = alpha;
    this.mesh.visible = true;
    this.mesh.scale.set(this.rect.w, this.rect.h, 1);
    this.mesh.position.set(Math.round(this.rect.cx), -Math.round(this.rect.cy), 0);
  }

  /** Direct scissor-viewport 3D render: depth-only clear in Hero Overview (frameless!), dark rainy dojo clear in Dojo modes. */
  renderMiniWorld(renderer: THREE.WebGLRenderer) {
    if (this.relicMode || (!this.entry && !this.heroProfile)) return;
    if (!this.mesh.visible || this.visibleAlpha <= 0.08 || this.vpCss.w < 16 || this.vpCss.h < 16) return;
    const W = Math.max(1, this.L.w), H = Math.max(1, this.L.h);
    const vx = Math.max(0, Math.floor(this.vpCss.x));
    const vw = Math.min(W - vx, Math.max(1, Math.ceil(this.vpCss.w)));
    const vh = Math.max(1, Math.ceil(this.vpCss.h));
    const vy = Math.max(0, Math.floor(H - (this.vpCss.y + this.vpCss.h)));
    if (vw < 8 || vh < 8) return;

    this.cam.aspect = vw / vh;
    if (this.heroProfile) {
      this.cam.fov = 25;
      this.cam.position.set(MINI_X, 1.62, 5.48);
      this.cam.lookAt(MINI_X, 0.94, 0);
    } else {
      this.cam.fov = 33;
      this.cam.position.set(MINI_X, 2.52, 6.42);
      this.cam.lookAt(MINI_X, 1.12, 0);
    }
    this.cam.updateProjectionMatrix();

    const prevVp = new THREE.Vector4();
    const prevSc = new THREE.Vector4();
    const prevCc = new THREE.Color();
    renderer.getViewport(prevVp);
    renderer.getScissor(prevSc);
    renderer.getClearColor(prevCc);
    const prevScTest = renderer.getScissorTest();
    const prevAc = renderer.autoClear;
    const prevCa = renderer.getClearAlpha();
    const prevShad = renderer.shadowMap.enabled;
    const prevFog = scene.fog;
    const prevBg = scene.background;

    padLights();
    try {
      renderer.setRenderTarget(null);
      renderer.autoClear = false;
      renderer.shadowMap.enabled = false;
      scene.fog = null;
      scene.background = null;
      renderer.setScissorTest(true);
      renderer.setScissor(vx, vy, vw, vh);
      renderer.setViewport(vx, vy, vw, vh);
      // True frameless depth-only clear so the dimmed live scene shows seamlessly behind BOTH Liu Bai Showcase AND Dojo!
      renderer.clear(false, true, false);
      renderer.render(scene, this.cam);
    } finally {
      restoreLights();
      scene.fog = prevFog;
      scene.background = prevBg;
      renderer.shadowMap.enabled = prevShad;
      renderer.setClearColor(prevCc, prevCa);
      renderer.setViewport(prevVp);
      renderer.setScissor(prevSc);
      renderer.setScissorTest(prevScTest);
      renderer.autoClear = prevAc;
    }
  }

  hide(keepFx = false) {
    this.mesh.visible = false;
    this.demoBtnRect = null;
    this.slotCenters = [];
    this.slotRects = [];
    this.termHits = [];
    this.activeTermId = null;
    this.overviewHot = -1;
    this.vpCss.w = 0;
    this.lastEntryKey = '';
    this.lastHeroKey = '';
    this.entry = null;
    this.heroProfile = null;
    this.sim.hide();
    if (!keepFx) {
      PAUSE.fx = false;
      // Immediately release large MoveStage offscreen bitmap RAM when closing menus!
      if (this.tex) {
        freeCanvasTex(this.tex);
        this.tex = null;
        this.mat.map = null;
      } else if (this.canvas && (this.canvas.width > 1 || this.canvas.height > 1)) {
        try { this.canvas.width = 1; this.canvas.height = 1; } catch { /* ignore */ }
      }
      this.lastW = 0;
      this.lastH = 0;
    }
  }

  dispose() {
    this.hide();
    this.sim.dispose();
    this.mesh.parent?.remove(this.mesh);
    this.mesh.geometry.dispose();
    freeCanvasTex(this.tex);
    if (this.canvas) { try { this.canvas.width = 1; this.canvas.height = 1; } catch { /* ignore */ } this.canvas = null; }
    this.mat.dispose();
  }

  /** act-199 / act-201: Proportionally-scaled & notch-safe v3_03 刀客·总览 (Frameless Left 3D Liu Bai + 1-line 4-stat bar | Right 3 serene equipment slots). */
  private paintHeroShowcase(g: CanvasRenderingContext2D, W: number, H: number, dpr: number) {
    const p = this.heroProfile!;
    const kk = uiFitScale(this.L.w, this.L.h);
    const safe = uiSafeInsets(this.L.w, this.L.h);
    const b = Math.max(1, Math.round(dpr));
    g.clearRect(0, 0, W, H);
    this.demoBtnRect = null;
    this.relicCenter = null;
    this.termHits = [];

    const left0 = this.rect.cx - this.rect.w / 2;
    const top0 = this.rect.cy - this.rect.h / 2;
    const safeLPx = Math.round(safe.left * dpr);
    const safeRPx = Math.round(safe.right * dpr);
    const usableW = Math.max(200, W - safeLPx - safeRPx);

    // 1. Left Frameless 3D Liu Bai Viewport (safely shifted past left notch!)
    const vpX = safeLPx + Math.round(usableW * 0.065);
    const vpY = Math.round(H * 0.105);
    const vpW = Math.round(usableW * 0.425);
    const vpH = Math.round(H * 0.595);
    this.vpCss = { x: left0 + vpX / dpr, y: top0 + vpY / dpr, w: vpW / dpr, h: vpH / dpr };

    const heroCx = Math.round(vpX + vpW * 0.5);

    {
      const mistY0 = Math.round(H * 0.695);
      const mg = g.createRadialGradient(heroCx, Math.round(H * 0.81), Math.round(usableW * 0.04), heroCx, Math.round(H * 0.81), Math.round(usableW * 0.24));
      mg.addColorStop(0, 'rgba(8, 9, 14, 0.72)');
      mg.addColorStop(0.75, 'rgba(8, 9, 14, 0.48)');
      mg.addColorStop(1, 'rgba(8, 9, 14, 0)');
      g.fillStyle = mg;
      g.fillRect(safeLPx + Math.round(usableW * 0.03), mistY0, Math.round(usableW * 0.48), H - mistY0);
    }

    // ◄ 拖拽旋转 ►
    {
      const dragY = Math.round(H * 0.722);
      const dragTxt = localize('拖拽旋转');
      const dp = Math.max(Math.round(10 * dpr), Math.round(15 * kk * dpr));
      const tw = Math.ceil(bodyW(dragTxt, dp));
      bodyText(g, dragTxt, heroCx, Math.round(dragY - dp * 0.55), dp, '#cfc5b2', 'center', '#07060a');
      const au = Math.max(1, Math.round(1.5 * kk * dpr));
      g.fillStyle = '#d4c094';
      const lx = heroCx - Math.round(tw / 2) - Math.round(14 * kk * dpr);
      const rx = heroCx + Math.round(tw / 2) + Math.round(14 * kk * dpr);
      for (let k = 0; k < 4; k++) {
        g.fillRect(lx + k * au, dragY - k * au, au, (k * 2 + 1) * au);
        g.fillRect(rx - k * au, dragY - k * au, au, (k * 2 + 1) * au);
      }
    }

    // Identity line: 刘 白  ·  地点
    const tk = uiTextScale(this.L.w, this.L.h);
    {
      const idY = Math.round(H * 0.760);
      const nmRaw = localize(p.heroName);
      const nm = language === 'zh' && [...nmRaw].length === 2 ? `${nmRaw[0]} ${nmRaw[1]}` : nmRaw;
      const nSc = Math.max(1, Math.round((28 * tk * dpr) / PIX_H));
      const nH = PIX_H * nSc;
      const loc = localize(p.roomLabel);
      const lp = Math.max(Math.round(13.5 * dpr), Math.round(18 * tk * dpr));
      const nw = pixW(nm) * nSc;
      const dotGap = Math.round(22 * kk * dpr);
      const lw = Math.ceil(bodyW(loc, lp));
      const tot = nw + dotGap + lw;
      const x0 = Math.max(safeLPx + Math.round(6 * dpr), Math.round(heroCx - tot / 2 - 8 * kk * dpr));
      drawPix(g, nm, x0, idY, { scale: nSc, color: '#faf2e4', outline: '#07060a', align: 'left' });
      g.fillStyle = '#b49e78';
      g.fillRect(x0 + nw + Math.round(dotGap / 2) - b, Math.round(idY + nH / 2) - b, b * 2, b * 2);
      bodyText(g, loc, x0 + nw + dotGap, Math.round(idY + (nH - lp * 1.1) / 2), lp, '#e2c484', 'left', '#07060a');
    }

    const ruleX0 = safeLPx + Math.round(usableW * 0.068), ruleX1 = safeLPx + Math.round(usableW * 0.486);
    const ruleY = Math.round(H * 0.822);
    g.fillStyle = 'rgba(148, 120, 78, 0.72)';
    g.fillRect(ruleX0, ruleY, ruleX1 - ruleX0, b);

    // 1-Line 4-Stat Bar
    {
      const statCy = Math.round(H * 0.864);
      const sp = Math.max(Math.round(13.5 * dpr), Math.round(18 * tk * dpr));
      const icoSz = Math.max(Math.round(13.5 * dpr), Math.round(17.5 * tk * dpr));
      let sepGap = Math.round(20 * kk * dpr);
      const hpTxt = `${p.hp} / ${p.maxHp}`;
      const atkTxt = `${p.dmgPct}%`;
      const dartTxt = localize(`${p.maxDarts} 枚`);
      const wHp = icoSz + Math.round(6 * kk * dpr) + Math.ceil(bodyW(hpTxt, sp));
      const wAtk = icoSz + Math.round(6 * kk * dpr) + Math.ceil(bodyW(atkTxt, sp));
      const wDart = icoSz + Math.round(6 * kk * dpr) + Math.ceil(bodyW(dartTxt, sp));
      const dotR = Math.max(3, Math.round(4.8 * kk * dpr)), dotGap = Math.round(5 * kk * dpr);
      const wUlt = icoSz + Math.round(8 * kk * dpr) + 3 * (dotR * 2) + 2 * dotGap;
      const contentW = wHp + wAtk + wDart + wUlt;
      const maxStatSpan = (safeLPx + Math.round(usableW * 0.495)) - (safeLPx + Math.round(6 * dpr));
      if (contentW + sepGap * 3 > maxStatSpan) {
        sepGap = Math.max(Math.round(8 * dpr), Math.floor((maxStatSpan - contentW) / 3));
      }
      const totW = contentW + sepGap * 3;
      let sx = Math.max(safeLPx + Math.round(6 * dpr), Math.round((ruleX0 + ruleX1 - totW) / 2));
      const drawSep = () => {
        const lx = sx + Math.round(sepGap / 2);
        g.fillStyle = 'rgba(132, 108, 74, 0.72)';
        g.fillRect(lx, statCy - Math.round(8 * kk * dpr), b, Math.round(16 * kk * dpr));
        sx += sepGap;
      };
      drawMiniIcon(g, 'hp', sx + icoSz / 2, statCy, icoSz);
      bodyText(g, hpTxt, sx + icoSz + Math.round(6 * kk * dpr), Math.round(statCy - sp * 0.56), sp, '#f6efe0', 'left', '#07060a');
      sx += wHp; drawSep();

      drawMiniIcon(g, 'atk', sx + icoSz / 2, statCy, icoSz);
      bodyText(g, atkTxt, sx + icoSz + Math.round(6 * kk * dpr), Math.round(statCy - sp * 0.56), sp, '#f6efe0', 'left', '#07060a');
      sx += wAtk; drawSep();

      drawMiniIcon(g, 'dart', sx + icoSz / 2, statCy, icoSz);
      bodyText(g, dartTxt, sx + icoSz + Math.round(6 * kk * dpr), Math.round(statCy - sp * 0.56), sp, '#f6efe0', 'left', '#07060a');
      sx += wDart; drawSep();

      drawMiniIcon(g, 'ult', sx + icoSz / 2, statCy, icoSz);
      let dx = sx + icoSz + Math.round(8 * kk * dpr) + dotR;
      for (let i = 0; i < 3; i++) {
        const lit = i < p.intent;
        for (let dy = -dotR; dy <= dotR; dy++) {
          const spn = Math.round(Math.sqrt(Math.max(0, dotR * dotR - dy * dy)));
          g.fillStyle = lit ? '#f0c868' : '#7e7464';
          g.fillRect(dx - spn, statCy + dy, spn * 2 + 1, 1);
          if (!lit && Math.abs(dy) < dotR && spn > 1) {
            g.fillStyle = '#121218';
            g.fillRect(dx + spn - (spn - b) * 2, statCy + dy, (spn - b) * 2 + 1, 1);
          }
        }
        dx += dotR * 2 + dotGap;
      }
    }

    // 2. Right 3-Slot Equipment Column (safely inside usableW!)
    const colX = safeLPx + Math.round(usableW * 0.509);
    const colW = Math.round(usableW * 0.456);
    const slotTop = safe.compact ? 0.155 : 0.180;
    const slotH = safe.compact ? 0.194 : 0.158;
    const slotStep = safe.compact ? 0.212 : 0.182;
    const slots: Array<{ y: number; h: number; cat: string; title: string; kind: 'weapon' | 'keepsake' | 'arcana'; summary: string }> = [
      { y: Math.round(H * slotTop), h: Math.round(H * slotH), cat: '佩 刀', title: p.weaponName, kind: 'weapon', summary: p.weaponSummary },
      { y: Math.round(H * (slotTop + slotStep)), h: Math.round(H * slotH), cat: '随身信物', title: p.keepsakeName, kind: 'keepsake', summary: p.keepsakeDesc },
      { y: Math.round(H * (slotTop + slotStep * 2)), h: Math.round(H * slotH), cat: '悟性心法', title: p.arcanaUsed > 0 ? '已入阵心法' : '未入阵心法', kind: 'arcana', summary: p.arcanaSummary },
    ];
    this.slotCenters = [];
    this.slotRects = [];
    const catX = colX + Math.round(colW * 0.036);
    const iconCenterX = colX + Math.round(colW * (safe.compact ? 0.295 : 0.285));
    const infoX = colX + Math.round(colW * (safe.compact ? 0.422 : 0.418));

    slots.forEach((sl, idx) => {
      const focused = this.overviewSlot === idx;
      const hot = this.overviewHot === idx;
      const sy = sl.y, sh = sl.h, midY = Math.round(sy + sh / 2);
      this.slotCenters.push({
        x: left0 + iconCenterX / dpr,
        y: top0 + midY / dpr,
        size: (sh * (idx === 0 ? 0.84 : 0.72)) / dpr,
      });
      this.slotRects.push({ x: left0 + colX / dpr, y: top0 + sy / dpr, w: colW / dpr, h: sh / dpr });

      if (focused || hot) {
        const barW = Math.max(3, Math.round(4.5 * kk * dpr));
        g.fillStyle = '#f0c868';
        g.fillRect(colX, sy, barW, sh);
        const rim = hot ? '#fffef0' : '#cda458';
        g.fillStyle = rim;
        g.fillRect(colX + barW, sy, colW - barW, b);
        g.fillRect(colX + barW, sy + sh - b, colW - barW, b);
        g.fillRect(colX + colW - b, sy, b, sh);
        const pad = Math.max(3, Math.round(6 * kk * dpr)), cr = Math.max(5, Math.round(9 * kk * dpr));
        g.fillStyle = '#eed288';
        for (const [cx, cy, sx, sy2] of [
          [colX + barW + pad, sy + pad, 1, 1],
          [colX + colW - pad, sy + pad, -1, 1],
          [colX + barW + pad, sy + sh - pad, 1, -1],
          [colX + colW - pad, sy + sh - pad, -1, -1],
        ]) {
          g.fillRect(sx > 0 ? cx : cx - cr, sy2 > 0 ? cy : cy - b, cr, b);
          g.fillRect(sx > 0 ? cx : cx - b, sy2 > 0 ? cy : cy - cr, b, cr);
        }
      } else {
        g.fillStyle = 'rgba(128, 104, 70, 0.58)';
        g.fillRect(colX, sy, colW, b);
        g.fillRect(colX, sy + sh - b, colW, b);
        g.fillRect(colX, sy, b, sh);
        g.fillRect(colX + colW - b, sy, b, sh);
      }

      const catLoc = localize(sl.cat);
      let cp = Math.max(Math.round(13 * dpr), Math.round(18 * tk * dpr));
      const maxCatW = Math.max(Math.round(36 * dpr), iconCenterX - Math.round(sh * 0.40) - catX);
      while (cp > Math.round(11 * dpr) && bodyW(catLoc, cp) > maxCatW) cp--;
      bodyText(g, catLoc, catX, Math.round(midY - cp * 0.56), cp, focused ? '#f0e4ce' : '#d2c8b8', 'left', '#07060a');

      const rawTitle = localize(sl.title);
      const spTitle = language === 'zh' && [...rawTitle].length <= 5 && !rawTitle.includes(' ') ? [...rawTitle].join(' ') : rawTitle;
      const maxInfoW = colX + colW - infoX - Math.round(22 * kk * dpr);
      let tp = Math.max(Math.round(15.5 * dpr), Math.round(23 * tk * dpr));
      while (tp > Math.round(12 * dpr) && bodyW(spTitle, tp) > maxInfoW) tp--;
      const y1 = sy + Math.round(sh * 0.08);
      bodyText(g, spTitle, infoX, y1, tp, focused ? '#fff8e8' : '#f2e9d8', 'left', '#07060a');

      const y2 = y1 + Math.round(tp * 1.12) + Math.round(2 * kk * dpr);
      const r2Px = Math.max(Math.round(12.5 * dpr), Math.round(15.5 * tk * dpr));
      if (sl.kind === 'weapon') {
        const dR = Math.max(3, Math.round(4.8 * kk * dpr)), dGap = Math.round(5.5 * kk * dpr);
        let dx = infoX + dR;
        const dCy = Math.round(y2 + r2Px * 0.54);
        for (let i = 0; i < 3; i++) {
          const lit = i < p.weaponLv;
          if (lit) {
            g.fillStyle = '#ecc464';
            for (let dy = -dR; dy <= dR; dy++) { const spn = dR - Math.abs(dy); g.fillRect(dx - spn, dCy + dy, spn * 2 + 1, 1); }
          } else {
            const sz = dR * 2;
            g.fillStyle = '#8c7a5c';
            g.fillRect(dx - dR, dCy - dR, sz, b); g.fillRect(dx - dR, dCy + dR - b, sz, b);
            g.fillRect(dx - dR, dCy - dR, b, sz); g.fillRect(dx + dR - b, dCy - dR, b, sz);
          }
          dx += dR * 2 + dGap;
        }
        const rkNames = ['未淬炼', '一阶', '二阶', '三阶'];
        bodyText(g, localize(rkNames[Math.min(3, p.weaponLv)]), dx + Math.round(6 * kk * dpr), y2, r2Px, '#e2d6c2', 'left', '#07060a');
      } else if (sl.kind === 'keepsake') {
        const ksStars = p.keepsakeId ? (p.keepsakeStar.match(/★/g) ?? []).length : 0;
        const sSz = Math.max(Math.round(11.5 * dpr), Math.round(15 * tk * dpr)), sGap = Math.round(5 * kk * dpr);
        for (let i = 0; i < 3; i++) {
          drawMiniIcon(g, i < ksStars ? 'star' : 'starOff', infoX + Math.round(sSz / 2) + i * (sSz + sGap), Math.round(y2 + r2Px * 0.54), sSz);
        }
      } else {
        const gTxt = `${localize('悟性')} ${p.arcanaUsed} / ${p.arcanaCap}`;
        bodyText(g, gTxt, infoX, y2, r2Px, '#e2d8c8', 'left', '#07060a');
        let dx = infoX + Math.ceil(bodyW(gTxt, r2Px)) + Math.round(10 * kk * dpr);
        const dR = Math.max(3, Math.round(4.4 * kk * dpr)), dGap = Math.round(4.5 * kk * dpr);
        const dCy = Math.round(y2 + r2Px * 0.54);
        const maxP = Math.min(safe.compact ? 7 : 10, p.arcanaCap);
        for (let i = 0; i < maxP; i++) {
          if (dx + dR * 2 > colX + colW - Math.round(18 * kk * dpr)) break;
          const lit = i < p.arcanaUsed;
          for (let dy = -dR; dy <= dR; dy++) {
            const spn = dR - Math.abs(dy);
            g.fillStyle = lit ? '#9ee0b6' : '#6c6458';
            g.fillRect(dx + dR - spn, dCy + dy, spn * 2 + 1, 1);
            if (!lit && Math.abs(dy) < dR && spn > 1) {
              g.fillStyle = '#121218';
              g.fillRect(dx + dR - spn + b, dCy + dy, (spn - b) * 2 + 1, 1);
            }
          }
          dx += dR * 2 + dGap;
        }
      }

      let sp3 = Math.max(Math.round(12.5 * dpr), Math.round(15.5 * tk * dpr));
      const sumLoc = localize(sl.summary);
      while (sp3 > Math.round(10.5 * dpr) && bodyW(sumLoc, sp3) > maxInfoW) sp3--;
      const y3 = Math.max(y2 + Math.round(r2Px * 1.14), sy + sh - Math.round(sp3 * 1.24) - Math.round(4 * kk * dpr));
      bodyText(g, sumLoc, infoX, y3, sp3, '#d6cdc0', 'left', '#07060a');

      const chevX = colX + colW - Math.round(14 * kk * dpr);
      const cu = Math.max(1, Math.round(1.6 * kk * dpr));
      g.fillStyle = focused || hot ? '#f4d686' : '#968a78';
      for (let k = -3; k <= 3; k++) {
        const dx = (3 - Math.abs(k)) * cu;
        g.fillRect(chevX + dx, midY + k * cu, cu, cu);
      }
    });

    if (p.synergyLine) {
      const synCy = Math.round(H * (safe.compact ? 0.865 : 0.775));
      const synTxt = localize(p.synergyLine);
      const sp = Math.max(Math.round(13.5 * dpr), Math.round(18 * tk * dpr));
      const sealSz = Math.max(Math.round(15 * dpr), Math.round(22 * kk * dpr));
      const tw = Math.ceil(bodyW(synTxt, sp));
      const totW = sealSz + Math.round(10 * kk * dpr) + tw;
      const sx0 = Math.round(colX + (colW - totW) / 2);
      const padX = Math.round(16 * kk * dpr), padH = Math.max(Math.round(24 * dpr), Math.round(36 * kk * dpr));
      g.fillStyle = 'rgba(26, 20, 12, 0.78)';
      g.fillRect(sx0 - padX, Math.round(synCy - padH / 2), totW + padX * 2, padH);
      g.fillStyle = 'rgba(214, 174, 88, 0.55)';
      g.fillRect(sx0 - padX, Math.round(synCy - padH / 2), totW + padX * 2, b);
      g.fillRect(sx0 - padX, Math.round(synCy + padH / 2) - b, totW + padX * 2, b);
      const sy0 = Math.round(synCy - sealSz / 2);
      g.fillStyle = '#f0ca68';
      g.fillRect(sx0, sy0, sealSz, b); g.fillRect(sx0, sy0 + sealSz - b, sealSz, b);
      g.fillRect(sx0, sy0, b, sealSz); g.fillRect(sx0 + sealSz - b, sy0, b, sealSz);
      g.fillRect(sx0 + Math.round(sealSz * 0.28), sy0 + Math.round(sealSz * 0.28), Math.round(sealSz * 0.44), Math.round(sealSz * 0.44));
      bodyText(g, synTxt, sx0 + sealSz + Math.round(10 * kk * dpr), Math.round(synCy - sp * 0.56), sp, '#f4d070', 'left', '#07060a');
    }
  }

  /** act-203: Pure 2D Relic / Arcana / Keepsake Detail Scroll Panel for `刀客 · 秘传 (Tab 2)` — NO 3D icon surveillance bay! */
  private paintRelicInspector(g: CanvasRenderingContext2D, W: number, H: number, dpr: number) {
    this.slotCenters = [];
    this.slotRects = [];
    this.demoBtnRect = null;
    this.relicCenter = null;
    this.termHits = [];
    this.vpCss = { x: 0, y: 0, w: 0, h: 0 };
    const kk = uiFitScale(this.L.w, this.L.h, 0.52);
    const tk = uiTextScale(this.L.w, this.L.h);
    const b = Math.max(1, Math.round(dpr));
    g.clearRect(0, 0, W, H);

    const bgGrad = g.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, 'rgba(12, 13, 20, 0.86)');
    bgGrad.addColorStop(1, 'rgba(9, 10, 15, 0.92)');
    g.fillStyle = bgGrad;
    g.fillRect(0, 0, W, H);

    g.fillStyle = 'rgba(168, 138, 88, 0.44)';
    g.fillRect(0, 0, W, b);
    g.fillRect(0, H - b, W, b);
    g.fillRect(0, 0, b, H);
    g.fillRect(W - b, 0, b, H);

    const cr = Math.max(Math.round(8 * dpr), Math.round(14 * kk * dpr));
    const cPad = Math.max(2, Math.round(5 * kk * dpr));
    g.fillStyle = '#cda45e';
    for (const [cx, cy, sx, sy] of [
      [cPad, cPad, 1, 1],
      [W - cPad, cPad, -1, 1],
      [cPad, H - cPad, 1, -1],
      [W - cPad, H - cPad, -1, -1],
    ]) {
      g.fillRect(sx > 0 ? cx : cx - cr, sy > 0 ? cy : cy - b, cr, b);
      g.fillRect(sx > 0 ? cx : cx - b, sy > 0 ? cy : cy - cr, b, cr);
    }

    const e = this.entry;
    if (!e) {
      this.termHits = [];
      const t1 = localize('尚未习得流派秘传');
      const t2 = localize(this.emptyNote ?? '闯关斩敌可获秘传石牌 · 于孙婆婆处可参悟心法');
      const p1 = Math.max(Math.round(16.5 * dpr), Math.round(24 * tk * dpr)), p2 = Math.max(Math.round(13.5 * dpr), Math.round(17 * tk * dpr));
      bodyText(g, t1, Math.round(W / 2), Math.round(H * 0.42), p1, '#dfd4be', 'center', '#07060a');
      bodyText(g, t2, Math.round(W / 2), Math.round(H * 0.42 + p1 * 1.65), p2, '#aea698', 'center', '#07060a');
      return;
    }

    const ti = Math.max(0, Math.min(2, e.tier));
    const minCols = ['#68b4f8', '#c284f8', '#f0c456'];
    const auraHex = e.kind === 'boon'
      ? (e.accentHex ?? (ti === 2 ? 0xffc448 : ti === 1 ? 0xb878f0 : 0x64a8f0))
      : e.kind === 'arcana' ? 0x6ee0a8 : 0xeec464;
    const arR = (auraHex >> 16) & 255, arG = (auraHex >> 8) & 255, arB = auraHex & 255;

    // Subtle top mineral wash
    const topWash = g.createLinearGradient(0, 0, 0, Math.round(H * 0.36));
    topWash.addColorStop(0, `rgba(${arR}, ${arG}, ${arB}, 0.14)`);
    topWash.addColorStop(1, 'rgba(10, 11, 17, 0)');
    g.fillStyle = topWash;
    g.fillRect(b, b, W - b * 2, Math.round(H * 0.36));

    const padL = Math.round(28 * kk * dpr);
    const padR = W - padL;
    const hdrTop = Math.round(H * 0.11);
    const icoBox = Math.max(Math.round(52 * dpr), Math.round(Math.min(H * 0.25, 96 * kk * dpr)));
    const icoX = padL;
    const icoY = hdrTop;

    // 1. Punched-through 3D Emblem Window (lets the crisp 3D voxel model in L.scene shine through at full brightness!)
    g.clearRect(icoX, icoY, icoBox, icoBox);
    const ig = g.createRadialGradient(icoX + icoBox / 2, icoY + icoBox / 2, Math.round(icoBox * 0.22), icoX + icoBox / 2, icoY + icoBox / 2, Math.round(icoBox * 0.62));
    ig.addColorStop(0, 'rgba(8, 9, 14, 0)');
    ig.addColorStop(1, `rgba(${arR}, ${arG}, ${arB}, 0.22)`);
    g.fillStyle = ig;
    g.fillRect(icoX + b, icoY + b, icoBox - b * 2, icoBox - b * 2);
    const frameCol = e.kind === 'boon' ? minCols[ti] : e.kind === 'arcana' ? '#84dca8' : '#e4be66';
    g.fillStyle = frameCol;
    g.fillRect(icoX, icoY, icoBox, b);
    g.fillRect(icoX, icoY + icoBox - b, icoBox, b);
    g.fillRect(icoX, icoY, b, icoBox);
    g.fillRect(icoX + icoBox - b, icoY, b, icoBox);

    const left0 = this.rect.cx - this.rect.w / 2;
    const top0 = this.rect.cy - this.rect.h / 2;
    this.relicCenter = {
      x: left0 + (icoX + icoBox / 2) / dpr,
      y: top0 + (icoY + icoBox / 2) / dpr,
      size: icoBox / dpr,
    };

    // 2. Right of 2D Icon: Category + Tier Tag + Title
    const infoX = icoX + icoBox + Math.round(22 * kk * dpr);
    const cp = Math.max(Math.round(13.5 * dpr), Math.round(18 * tk * dpr));
    const catTxt = e.kind === 'boon'
      ? (e.archName ? `${localize('流派秘传')} · ${localize(e.archName)}` : localize('流派秘传'))
      : e.kind === 'arcana' ? localize('悟性心法 · 常驻加护') : localize('随身信物 · 挚友所赠');
    const catCol = e.kind === 'boon' ? minCols[ti] : e.kind === 'arcana' ? '#8ce4b8' : '#ecc86e';
    const catY = icoY + Math.round(icoBox * 0.06);
    bodyText(g, catTxt, infoX, catY, cp, catCol, 'left', '#07060a');

    if (e.kind === 'boon') {
      const tierTxt = localize(['凡品', '珍品', '绝品'][ti]);
      bodyText(g, tierTxt, padR, catY, cp, minCols[ti], 'right', '#07060a');
    } else if (e.tag) {
      bodyText(g, localize(e.tag), padR, catY, cp, '#d8ccb8', 'right', '#07060a');
    }

    const rawTitle = localize(e.name);
    const spTitle = language === 'zh' && [...rawTitle].length <= 4 && !rawTitle.includes('·') && !rawTitle.includes(' ')
      ? [...rawTitle].join(' ')
      : rawTitle;
    let tScale = Math.max(1, Math.round((32 * tk * dpr) / PIX_H));
    while (tScale > 1 && pixW(spTitle) * tScale > (padR - infoX) * 0.85) tScale--;
    const tH = PIX_H * tScale;
    const titleY = icoY + icoBox - tH - Math.round(icoBox * 0.04);
    drawPix(g, spTitle, infoX, titleY, { scale: tScale, color: '#faf2e4', outline: '#07060a', align: 'left' });

    // 3. Divider
    const divY = icoY + icoBox + Math.round(H * 0.060);
    g.fillStyle = 'rgba(148, 120, 78, 0.62)';
    g.fillRect(padL, divY, padR - padL, b);

    // 4. Effect Description
    const effY = divY + Math.round(H * 0.060);
    const effStr = localize(e.effect);
    let ep = Math.max(Math.round(15 * dpr), Math.round(21 * tk * dpr));
    const devHits: TermHit[] = [];
    const rOpts: RichLineOpts = { hits: devHits, showChips: true, activeTermId: this.activeTermId };
    while (ep > Math.round(12 * dpr) && richLine(null, effStr, 0, 0, ep, '#f2eadb', '#fff4b8', true, true) > padR - padL) ep--;
    richLine(g, effStr, padL, effY, ep, '#f2eadb', '#fff4b8', true, true, 'left', rOpts);
    this.termHits = devHits.map(h => ({ termId: h.termId, x: left0 + h.x / dpr, y: top0 + h.y / dpr, w: h.w / dpr, h: h.h / dpr }));

    // 5. Numeric Stat Bar (when present)
    let curY = effY + Math.ceil(ep * 1.60) + Math.round(H * 0.04);
    if (e.num) {
      const boxH = Math.max(Math.round(32 * dpr), Math.round(46 * kk * dpr));
      g.fillStyle = 'rgba(7, 8, 13, 0.78)';
      g.fillRect(padL, curY, padR - padL, boxH);
      g.fillStyle = 'rgba(138, 132, 160, 0.45)';
      g.fillRect(padL, curY, padR - padL, b);
      g.fillRect(padL, curY + boxH - b, padR - padL, b);
      g.fillRect(padL, curY, b, boxH);
      g.fillRect(padR - b, curY, b, boxH);

      const lbl = localize('当前效用');
      const numLoc = localize(e.num);
      const lp = Math.max(Math.round(13.5 * dpr), Math.round(17.5 * tk * dpr));
      let np = Math.max(Math.round(14.5 * dpr), Math.round(19.5 * tk * dpr));
      const inPad = Math.round(16 * kk * dpr);
      const maxNumW = (padR - padL) - inPad * 2 - bodyW(lbl, lp) - Math.round(16 * dpr);
      while (np > Math.round(11.5 * dpr) && bodyW(numLoc, np) > maxNumW) np--;
      const midY = Math.round(curY + boxH / 2);
      bodyText(g, lbl, padL + inPad, Math.round(midY - lp * 0.56), lp, '#cbc2b2', 'left', '#07060a');
      bodyText(g, numLoc, padR - inPad, Math.round(midY - np * 0.56), np, '#f6d474', 'right', '#07060a');
      curY += boxH + Math.round(H * 0.05);
    }

    // 6. School Synergy / Status Footer
    const sp2 = Math.max(Math.round(13.5 * dpr), Math.round(18 * tk * dpr));
    const synY = Math.min(H - Math.round(20 * kk * dpr) - sp2, Math.max(curY, Math.round(H * 0.83)));
    if (e.resNote) {
      const rTxt = `◆  ${localize(e.resNote)}`;
      bodyText(g, rTxt, padL, synY, sp2, '#f4d274', 'left', '#07060a');
    } else if (e.badge?.text) {
      const bTxt = `◇  ${localize(e.badge.text)}`;
      bodyText(g, bTxt, padL, synY, sp2, e.badge.hot ? '#f4d274' : '#c8beae', 'left', '#07060a');
    }
  }

  /** act-199 / act-201: Frameless 4-corner-tick 3D Dojo for v3_01 (`manualDojo`) & v3_04 (`inspector`) — zero PC keys on touch! */
  private paint(g: CanvasRenderingContext2D, W: number, H: number, dpr: number) {
    this.slotCenters = [];
    this.slotRects = [];
    this.relicCenter = null;
    const e = this.entry!;
    const kk = uiFitScale(this.L.w, this.L.h);
    const tk = uiTextScale(this.L.w, this.L.h);
    const b = Math.max(1, Math.round(dpr));
    const isManualDojo = this.mode === 'manualDojo';

    g.clearRect(0, 0, W, H);
    const left0 = this.rect.cx - this.rect.w / 2;
    const top0 = this.rect.cy - this.rect.h / 2;

    const vpH = Math.round(H * (isManualDojo ? 0.648 : 0.555));
    this.vpCss = { x: left0, y: top0, w: W / dpr, h: vpH / dpr };

    {
      const rdGrad = g.createLinearGradient(0, vpH - Math.round(16 * kk * dpr), 0, H);
      rdGrad.addColorStop(0, 'rgba(8, 9, 14, 0)');
      rdGrad.addColorStop(0.18, 'rgba(8, 9, 14, 0.62)');
      rdGrad.addColorStop(1, 'rgba(8, 9, 14, 0.84)');
      g.fillStyle = rdGrad;
      g.fillRect(0, vpH - Math.round(16 * kk * dpr), W, H - (vpH - Math.round(16 * kk * dpr)));
    }

    const cr = Math.max(Math.round(8 * dpr), Math.round(16 * kk * dpr));
    g.fillStyle = '#be9a58';
    for (const [cx, cy, sx, sy] of [
      [0, 0, 1, 1],
      [W, 0, -1, 1],
      [0, vpH, 1, -1],
      [W, vpH, -1, -1],
    ]) {
      g.fillRect(sx > 0 ? cx : cx - cr, sy > 0 ? cy : cy - b, cr, b);
      g.fillRect(sx > 0 ? cx : cx - b, sy > 0 ? cy : cy - cr, b, cr);
    }

    const inputHint = this.formatInputHint(e);
    const devHits: TermHit[] = [];
    const rOpts: RichLineOpts = { hits: devHits, showChips: true, activeTermId: this.activeTermId };

    if (isManualDojo) {
      this.demoBtnRect = null;
      const beatMidY = Math.round(H * 0.772);
      this.paintConsoleBeatRow(g, e, this.beat, 0, beatMidY, W, Math.max(Math.round(34 * dpr), Math.round(68 * kk * dpr)), kk, dpr, inputHint, true);

      const lineY = Math.round(H * 0.902);
      const fullLine = e.num ? `${localize(e.effect)}  ·  ${localize(e.num)}` : localize(e.effect);
      let lp = Math.max(Math.round(14.5 * dpr), Math.round(19.5 * tk * dpr));
      const maxW = W - Math.round(16 * kk * dpr);
      while (lp > Math.round(11.5 * dpr) && richLine(null, fullLine, 0, 0, lp, '#f4ecdc', '#f4d27c', true, true) > maxW) lp--;
      richLine(g, fullLine, Math.round(W * 0.48), lineY, lp, '#f4ecdc', '#f4d27c', true, true, 'center', rOpts);
      this.termHits = devHits.map(h => ({ termId: h.termId, x: left0 + h.x / dpr, y: top0 + h.y / dpr, w: h.w / dpr, h: h.h / dpr }));
      return;
    }

    const beatMidY = Math.round(H * 0.654);
    this.paintConsoleBeatRow(g, e, this.beat, 0, beatMidY, W, Math.max(Math.round(30 * dpr), Math.round(58 * kk * dpr)), kk, dpr, inputHint, false);

    const padL = Math.round(10 * kk * dpr);
    const curY = Math.round(H * 0.782);
    const rawTitle = localize(e.name);
    const spTitle = language === 'zh' && [...rawTitle].length <= 4 && !rawTitle.includes('·') && !rawTitle.includes(' ')
      ? [...rawTitle].join(' ')
      : rawTitle;
    let tScale = Math.max(1, Math.round((28 * tk * dpr) / PIX_H));
    while (tScale > 1 && pixW(spTitle) * tScale > W * 0.52) tScale--;
    const tH = PIX_H * tScale;
    drawPix(g, spTitle, padL, curY, { scale: tScale, color: '#faf2e4', outline: '#07060a', align: 'left' });

    const sumTxt = e.num ? localize(e.num) : e.tag ? localize(e.tag) : '';
    if (sumTxt) {
      const tx = padL + pixW(spTitle) * tScale + Math.round(14 * kk * dpr);
      g.fillStyle = '#b49c70';
      g.fillRect(tx, Math.round(curY + tH / 2) - b, b * 2, b * 2);
      const sp = Math.max(Math.round(13.5 * dpr), Math.round(18.5 * tk * dpr));
      bodyText(g, sumTxt, tx + Math.round(14 * kk * dpr), Math.round(curY + (tH - sp * 1.1) / 2), sp, '#ecc46a', 'left', '#07060a');
    }

    const effY = Math.round(H * 0.874);
    const effStr = localize(e.effect);
    let ep = Math.max(Math.round(14 * dpr), Math.round(19 * tk * dpr));
    const maxEffW = W - padL * 2 - (e.kind === 'manual' && this.canPlay3d ? Math.round(136 * kk * dpr) : 0);
    while (ep > Math.round(11 * dpr) && richLine(null, effStr, 0, 0, ep, '#f2eadb', '#fff4b8', true, true) > maxEffW) ep--;
    richLine(g, effStr, padL, effY, ep, '#f2eadb', '#fff4b8', true, true, 'left', rOpts);
    this.termHits = devHits.map(h => ({ termId: h.termId, x: left0 + h.x / dpr, y: top0 + h.y / dpr, w: h.w / dpr, h: h.h / dpr }));

    if (e.attached && e.attached.length) {
      const attY = Math.round(H * 0.944);
      const r = Math.max(3, Math.round(4.8 * kk * dpr));
      let ax = padL;
      const np = Math.max(Math.round(12.5 * dpr), Math.round(15.5 * tk * dpr));
      const midAtt = attY + Math.round(np * 0.56);
      for (const ab of e.attached.slice(0, 4)) {
        const ti = Math.max(0, Math.min(2, ab.tier));
        const dc = ti === 2 ? '#ecc052' : ti === 1 ? '#b878ec' : '#5ca4e6';
        for (let dy = -r; dy <= r; dy++) {
          const spn = r - Math.abs(dy);
          g.fillStyle = '#07060a'; g.fillRect(ax + r - spn - 1, midAtt + dy, (spn + 1) * 2 + 1, 1);
          g.fillStyle = dc; g.fillRect(ax + r - spn, midAtt + dy, spn * 2 + 1, 1);
        }
        ax += r * 2 + Math.round(6 * kk * dpr);
      }
      const names = e.attached.map(ab => localize(ab.name)).join(' · ');
      const cntTxt = e.attached.length > 1 ? localize(`${e.attached.length}项强化`) : localize('强化');
      const note = language === 'en'
        ? `Augmented by ${names} · see Boons tab`
        : `已附「${names}」${cntTxt}，可至「秘传」页细看`;
      bodyText(g, note, ax + Math.round(8 * kk * dpr), attY, np, '#d2c8b8', 'left', '#07060a');
    }

    if (e.kind === 'manual' && this.canPlay3d) {
      const btnTxt = localize('实景演武');
      const bp = Math.max(Math.round(13.5 * dpr), Math.round(16.5 * tk * dpr));
      const bw = Math.ceil(bodyW(btnTxt, bp)) + Math.round(24 * kk * dpr);
      const bh = Math.max(Math.round(28 * dpr), Math.round(34 * kk * dpr));
      const bx = W - padL - bw;
      const by = H - Math.round(4 * kk * dpr) - bh;
      const hot = this.demoBtnHot;
      g.fillStyle = hot ? 'rgba(58, 42, 22, 0.92)' : 'rgba(22, 18, 14, 0.86)';
      g.fillRect(bx, by, bw, bh);
      g.fillStyle = hot ? '#fffef2' : '#cca458';
      g.fillRect(bx, by, bw, b); g.fillRect(bx, by + bh - b, bw, b);
      g.fillRect(bx, by, b, bh); g.fillRect(bx + bw - b, by, b, bh);
      if (hot) drawFocusBrackets(g, bx, by, bw, bh, Math.max(1, Math.round(1.5 * kk * dpr)));
      bodyText(g, btnTxt, bx + Math.round(bw / 2), Math.round(by + (bh - bp * 1.12) / 2), bp, hot ? '#fffef4' : '#f6ecda', 'center', '#07060a');
      this.demoBtnRect = { x: left0 + bx / dpr, y: top0 + by / dpr, w: bw / dpr, h: bh / dpr };
    } else {
      this.demoBtnRect = null;
    }
  }

  private formatInputHint(e: SkillEntry): string {
    // act-201: Strictly match active input device — ZERO PC keyboard keys on mobile touch!
    if (PAD.device === 'touch') return '';
    if (e.id === 'ult') return PAD.device === 'pad' ? 'RT' : 'I';
    if (!e.steps || !e.steps.length) return '';
    const isHoldSeq = e.steps.includes('hold');
    const lblOf = (btn: BtnName) => {
      if (PAD.device === 'pad') return btn === 'ult' ? 'RT' : padName(BIND.pad[ACTION_BTN_KEY[btn] as 'attack'][0]);
      if (btn === 'ult') return 'I';
      const raw = BIND.key[ACTION_BTN_KEY[btn] as 'attack'][0];
      return raw === ' ' ? 'Space' : actKey(ACTION_BTN_KEY[btn] as 'attack');
    };
    if (isHoldSeq) {
      return `${localize('按住')} ${lblOf('attack')} → ${localize('松开')}`;
    }
    const presses = e.steps.filter((s): s is MoveKey | 'release' => isPress(s) || s === 'release');
    if (!presses.length) return '';
    const uniqBtns: BtnName[] = [];
    for (const st of presses) {
      const btn: BtnName = st === 'release' ? 'attack' : KEY_BTN[st];
      if (uniqBtns[uniqBtns.length - 1] !== btn) uniqBtns.push(btn);
    }
    return uniqBtns.map(lblOf).join(' → ');
  }

  /** Clean Console Octagonal Beat Row (matching v3_01 & v3_04 — expands multi-hit pips into individual octagonal shields!). */
  private paintConsoleBeatRow(
    g: CanvasRenderingContext2D, _e: SkillEntry, beat: BeatState,
    x: number, midY: number, w: number, medSz: number, kk: number, dpr: number,
    hintTxt: string, inlineHint: boolean,
  ) {
    const rawNodes = beat.nodes;
    if (!rawNodes.length) return;

    // Expand multi-hit pip node (e.g. 连环刀 5-hit) into N octagonal shields with pips underneath, matching v3_04!
    let nodes: BeatNode[] = rawNodes;
    let bottomPips: { total: number; done: number; heavyLast?: boolean } | null = null;
    if (!inlineHint && rawNodes.length === 1 && rawNodes[0].kind === 'btn' && rawNodes[0].pips && rawNodes[0].pips.total >= 2) {
      const base = rawNodes[0];
      const { total, done, heavyLast } = base.pips!;
      bottomPips = { total, done, heavyLast };
      nodes = Array.from({ length: total }, (_, idx) => ({
        kind: 'btn' as const,
        btn: base.btn,
        gesture: 'tap' as const,
        state: (idx === done - 1 && base.state === 1 ? 1 : idx < done ? 2 : 0) as 0 | 1 | 2,
        col: heavyLast && idx === total - 1 ? '#f0c868' : base.col,
      }));
    }

    const p = Math.max(1, Math.round(1.8 * kk * dpr));
    const arrowSpace = Math.round((inlineHint ? 32 : 44) * kk * dpr);
    const hp = Math.round((inlineHint ? 20.5 : 17.5) * kk * dpr);
    const hintW = hintTxt ? Math.ceil(bodyW(hintTxt, hp)) : 0;
    const hintGap = hintTxt && inlineHint ? Math.round(36 * kk * dpr) : 0;

    const widthOf = (nd: BeatNode): number => {
      if (nd.kind === 'btn') return medSz + (nd.dir ? Math.round(20 * kk * dpr) : 0);
      if (nd.kind === 'danger') return Math.round(74 * kk * dpr);
      if (nd.kind === 'pause') return Math.round(38 * kk * dpr);
      if (nd.kind === 'air' || nd.kind === 'pin') return Math.round(34 * kk * dpr);
      if (nd.kind === 'qte') return Math.round(44 * kk * dpr);
      return Math.round(48 * kk * dpr);
    };

    const widths = nodes.map(widthOf);
    const seqW = widths.reduce((a, bw) => a + bw, 0) + Math.max(0, nodes.length - 1) * arrowSpace;
    const availW = inlineHint ? w : w - (hintW ? hintW + Math.round(24 * kk * dpr) : 0);
    const totalGroupW = seqW + (inlineHint ? hintGap + hintW : 0);
    const scaleX = totalGroupW > availW ? availW / totalGroupW : 1;
    let cx = Math.round(x + Math.max(0, ((inlineHint ? w * 0.88 : availW) - totalGroupW * scaleX) / 2));

    for (let i = 0; i < nodes.length; i++) {
      if (i > 0) {
        const prevDone = nodes[i - 1].state > 0;
        const ax = Math.round(cx + (arrowSpace * 0.5 - 5 * kk * dpr) * scaleX);
        this.drawThinArrow(g, ax, midY, Math.max(1, Math.round(dpr)), prevDone ? '#e0c078' : '#787066');
        cx += Math.round(arrowSpace * scaleX);
      }
      const nd = nodes[i];
      const nw = Math.round(widths[i] * scaleX);
      const sz = Math.round(medSz * scaleX);
      const u = Math.max(1, Math.round(p * scaleX));
      if (nd.kind === 'btn') {
        this.drawActionNode(g, nd, cx, midY, sz, u, kk * scaleX, dpr, beat.pulseT, false);
        if (bottomPips) {
          const pipY = midY + Math.round(sz / 2 + 16 * kk * dpr);
          const pipCx = cx + Math.round(nw / 2);
          const lit = i < bottomPips.done;
          const isLastHeavy = !!bottomPips.heavyLast && i === bottomPips.total - 1;
          if (isLastHeavy) {
            const r = Math.max(4, Math.round(5.5 * kk * dpr));
            g.fillStyle = lit ? '#f2cf68' : '#6c6458';
            this.fillDiamond(g, pipCx, pipY, r);
          } else {
            const ps = Math.max(5, Math.round(8 * kk * dpr));
            g.fillStyle = lit ? '#d8ccb8' : '#58524a';
            g.fillRect(pipCx - Math.round(ps / 2), pipY - Math.round(ps / 2), ps, ps);
          }
        }
      } else if (nd.kind === 'danger') {
        this.drawDangerTrack(g, nd, cx, midY, nw, Math.round(sz * 0.56), u, beat.pulseT);
      } else if (nd.kind === 'pause') {
        this.drawPauseNode(g, nd, cx + Math.round(nw / 2), midY, u);
      } else if (nd.kind === 'air') {
        this.drawAirNode(g, nd, cx + Math.round(nw / 2), midY, u);
      } else if (nd.kind === 'pin') {
        this.drawPinNode(g, nd, cx + Math.round(nw / 2), midY, u, beat.pulseT);
      } else if (nd.kind === 'qte') {
        this.drawQteNode(g, nd, cx + Math.round(nw / 2), midY, u);
      } else {
        this.drawAuraNode(g, nd, cx + Math.round(nw / 2), midY, sz, u, beat.pulseT);
      }
      cx += nw;
    }

    if (hintTxt) {
      if (inlineHint) {
        bodyText(g, hintTxt, cx + Math.round(hintGap * scaleX), Math.round(midY - hp * 0.55), hp, '#e6ddd0', 'left', '#07060a');
      } else {
        bodyText(g, hintTxt, x + w - Math.round(12 * kk * dpr), Math.round(midY + medSz * 0.28), hp, '#bfb5a4', 'right', '#07060a');
      }
    }
  }

  private drawThinArrow(g: CanvasRenderingContext2D, cx: number, cy: number, b: number, col: string) {
    g.fillStyle = col;
    const len = b * 11;
    g.fillRect(cx - Math.round(len / 2), cy, len, b);
    for (let k = 1; k <= 4; k++) {
      g.fillRect(cx + Math.round(len / 2) - k * b, cy - k * b, b, b);
      g.fillRect(cx + Math.round(len / 2) - k * b, cy + k * b, b, b);
    }
  }

  private drawDirCross(g: CanvasRenderingContext2D, cx: number, cy: number, dir: StickDir, lit: boolean, u: number) {
    const px = Math.max(1, u);
    const arm = 3 * px;
    g.fillStyle = '#252030';
    g.fillRect(cx - arm - px, cy - px, arm * 2 + 2 * px, 2 * px);
    g.fillRect(cx - px, cy - arm - px, 2 * px, arm * 2 + 2 * px);
    g.fillStyle = lit ? '#7cf0ff' : '#5898b0';
    if (dir === 'toFoe') {
      g.fillRect(cx + px, cy - px, arm, 2 * px);
      g.fillRect(cx + arm + px, cy - 2 * px, px, 4 * px);
      g.fillRect(cx + arm + 2 * px, cy - px, px, 2 * px);
    } else if (dir === 'away') {
      g.fillRect(cx - arm - px, cy - px, arm, 2 * px);
      g.fillRect(cx - arm - 2 * px, cy - 2 * px, px, 4 * px);
      g.fillRect(cx - arm - 3 * px, cy - px, px, 2 * px);
    } else if (dir === 'side') {
      g.fillRect(cx - px, cy - arm - px, 2 * px, arm);
      g.fillRect(cx - 2 * px, cy - arm - 2 * px, 4 * px, px);
      g.fillRect(cx - px, cy + px, 2 * px, arm);
      g.fillRect(cx - 2 * px, cy + arm + px, 4 * px, px);
    }
    g.fillStyle = '#d8e4f0';
    g.fillRect(cx - Math.ceil(px / 2), cy - Math.ceil(px / 2), px, px);
  }

  private drawActionNode(
    g: CanvasRenderingContext2D, nd: BeatNode,
    x: number, midY: number, sz: number, u: number, kk: number, dpr: number, pulseT: number,
    showCornerKey = false,
  ) {
    const px = Math.max(1, u);
    let curX = x;
    const active = nd.state === 1;
    const done = nd.state === 2;
    const accent = nd.col ?? '#e8c266';

    if (nd.dir) {
      const dirW = Math.round(18 * kk * dpr);
      this.drawDirCross(g, curX + Math.round(dirW / 2), midY, nd.dir, active || done, Math.max(1, Math.round(px * 0.85)));
      curX += dirW + Math.round(2 * kk * dpr);
    }

    const sinkY = active && nd.gesture !== 'release' ? Math.round(2 * kk * dpr) : 0;
    const mx = curX;
    const my = Math.round(midY - sz / 2) + sinkY;
    const cut = Math.max(3, Math.round(sz * 0.22));

    // Octagonal forged-iron shield with bronze/gold rivets (matching v3_01 & v3_04!)
    const rimCol = active ? accent : done ? '#8a7e6e' : '#585664';
    g.fillStyle = '#07060a';
    this.fillOct(g, mx - px, my - px, sz + 2 * px, cut + px);
    g.fillStyle = rimCol;
    this.fillOct(g, mx, my, sz, cut);
    const inset = Math.max(3, Math.round(sz * 0.13));
    g.fillStyle = active ? '#282018' : '#13141c';
    this.fillOct(g, mx + inset, my + inset, sz - 2 * inset, Math.max(1, cut - Math.round(inset * 0.6)));
    g.fillStyle = active ? '#fff4b8' : '#96929e';
    g.fillRect(mx + cut, my, sz - 2 * cut, Math.max(1, Math.round(dpr)));

    // 4 bronze rivets on octagonal bevels
    const rv = Math.max(2, Math.round(2.2 * kk * dpr));
    g.fillStyle = active ? '#ffe488' : '#b88e4c';
    for (const [rx, ry] of [
      [mx + cut - rv, my + Math.round(inset * 0.5)],
      [mx + sz - cut, my + Math.round(inset * 0.5)],
      [mx + cut - rv, my + sz - Math.round(inset * 0.5) - rv],
      [mx + sz - cut, my + sz - Math.round(inset * 0.5) - rv],
    ]) g.fillRect(rx, ry, rv, rv);

    if (nd.gesture === 'hold') {
      const fill = Math.max(0, Math.min(1, nd.fill ?? 0));
      const segs = 20;
      const litSegs = Math.round(fill * segs);
      const ringR = sz / 2 + px * 1.4;
      const mcx = mx + sz / 2, mcy = my + sz / 2;
      for (let s = 0; s < segs; s++) {
        const ang = -Math.PI / 2 + (s / segs) * Math.PI * 2;
        const sx = Math.round(mcx + Math.cos(ang) * ringR - px / 2);
        const sy = Math.round(mcy + Math.sin(ang) * ringR - px / 2);
        g.fillStyle = s < litSegs ? (fill >= 0.88 ? '#fff6a8' : '#ff9a38') : '#2c2536';
        g.fillRect(sx, sy, Math.max(2, px + 1), Math.max(2, px + 1));
      }
    }

    const icoP = Math.max(1, Math.floor((sz - 2 * inset) / 13));
    this.drawActionIcon(g, nd.btn ?? 'attack', mx + Math.round(sz / 2), my + Math.round(sz / 2), icoP, active, done);

    if (showCornerKey) {
      this.drawCornerKeyBadge(g, nd.btn ?? 'attack', mx + sz, my + sz, active, kk, dpr, pulseT);
    }
  }

  private drawCornerKeyBadge(
    g: CanvasRenderingContext2D, btn: BtnName, rx: number, by: number, lit: boolean, kk: number, dpr: number, pulseT: number,
  ) {
    const aKey = ACTION_BTN_KEY[btn] as 'attack' | 'dash' | 'jump' | 'special';
    const dev = PAD.device;
    if (dev === 'pad') {
      const idx = btn === 'ult' ? 7 : BIND.pad[aKey][0];
      const gs = Math.max(1, Math.round((13 * kk * dpr) / GLYPH_H));
      const gw = glyphArt(idx).w * gs, gh = GLYPH_H * gs;
      const bx = rx - Math.round(gw * 0.65), yy = by - Math.round(gh * 0.72);
      g.fillStyle = '#09070d';
      g.fillRect(bx - Math.round(dpr), yy - Math.round(dpr), gw + Math.round(2 * dpr), gh + Math.round(2 * dpr));
      paintGlyph(g, idx, bx, yy, gs);
      return;
    }
    if (dev === 'touch') {
      const r = Math.round(6 * kk * dpr);
      const cx = rx - Math.round(r * 0.4), cy = by - Math.round(r * 0.4);
      g.fillStyle = '#09070d';
      g.fillRect(cx - r - 1, cy - r - 1, r * 2 + 2, r * 2 + 2);
      g.fillStyle = lit ? '#fff088' : '#80c8e8';
      g.fillRect(cx - r, cy - r, r * 2, r * 2);
      const dot = Math.max(2, Math.round((lit ? 3.5 : 2 + Math.sin(pulseT * 6) * 0.6) * kk * dpr));
      g.fillStyle = lit ? '#ffffff' : '#a8e8ff';
      g.fillRect(cx - Math.round(dot / 2), cy - Math.round(dot / 2), dot, dot);
      return;
    }
    const rawKey = btn === 'ult' ? 'i' : BIND.key[aKey][0];
    const isSpace = rawKey === ' ';
    const bh = Math.round(14 * kk * dpr);
    const bw = isSpace ? Math.round(22 * kk * dpr) : Math.round(15 * kk * dpr);
    const bx = rx - Math.round(bw * 0.62);
    const yy = by - Math.round(bh * 0.72);
    const b = Math.max(1, Math.round(dpr));
    g.fillStyle = '#07050b';
    g.fillRect(bx - b, yy - b, bw + 2 * b, bh + 2 * b);
    g.fillStyle = lit ? '#ffd868' : '#9c8c74';
    g.fillRect(bx, yy, bw, bh);
    g.fillStyle = lit ? '#3c2a12' : '#1b1724';
    g.fillRect(bx + b, yy + b, bw - 2 * b, bh - 2 * b);
    if (isSpace) {
      const u = Math.max(1, Math.round(1.4 * kk * dpr));
      const sx = bx + Math.round(bw * 0.2), sw = Math.round(bw * 0.6), sy = yy + Math.round(bh * 0.64);
      g.fillStyle = lit ? '#fff8c8' : '#e8dcc6';
      g.fillRect(sx, sy, sw, u);
      g.fillRect(sx, sy - 2 * u, u, 2 * u);
      g.fillRect(sx + sw - u, sy - 2 * u, u, 2 * u);
    } else {
      const ch = btn === 'ult' ? 'I' : actKey(aKey).slice(0, 2);
      const ks = Math.max(1, Math.round((10 * kk * dpr) / PIX_H));
      drawPix(g, ch, bx + Math.round(bw / 2), yy + Math.round((bh - PIX_H * ks) / 2), {
        scale: ks, color: lit ? '#fff8c8' : '#f2e8d4', outline: null, align: 'center',
      });
    }
  }

  private drawActionIcon(g: CanvasRenderingContext2D, btn: BtnName, cx: number, cy: number, p: number, active: boolean, done: boolean) {
    const hi = active ? '#ffffff' : done ? '#f6efe0' : '#e6eef8';
    const mid = active ? '#ffe898' : done ? '#c8d6e4' : '#96a6bc';
    const px = (dx: number, dy: number, col: string, w = 1, h = 1) => {
      g.fillStyle = col;
      g.fillRect(Math.round(cx + dx * p), Math.round(cy + dy * p), Math.max(1, Math.round(w * p)), Math.max(1, Math.round(h * p)));
    };
    if (btn === 'attack') {
      // Upright Han ring-pommel sabre (zero diagonal stair-stepping, matches HUD 3D sabre 1:1!)
      px(0, -5.5, '#ffffff', 1, 1.5);
      px(-1, -4.5, hi, 1.2, 6);
      px(0.2, -4.5, mid, 1.1, 6);
      px(-2.2, 1.5, '#eab654', 4.6, 1.1);
      px(-0.6, 2.6, '#c83c34', 1.4, 2.0);
      px(-1.3, 4.6, '#d8a248', 2.8, 1.2);
    } else if (btn === 'dash') {
      const wind = active ? '#88f4ff' : '#58b4d4';
      px(-5.2, -2.2, wind, 3.2, 1); px(-5.8, 0.2, wind, 3.8, 1); px(-4.4, 2.4, wind, 2.4, 1);
      px(-0.8, -3.4, mid, 2.8, 4.2);
      px(-0.8, -1.2, '#ede4d0', 2.8, 1.1);
      px(-0.8, 0.8, hi, 5.4, 2.2);
      px(3.6, -0.2, hi, 1.6, 1.2);
      px(-0.8, 3.0, '#d8c8aa', 5.6, 1.0);
    } else if (btn === 'jump') {
      // Broad 3-tier upward leap arrow over ground bar (zero jagged stairs, matches HUD jump 3D icon!)
      const col = active ? '#ffe684' : '#eab854';
      px(-0.8, -4.8, '#ffffff', 1.6, 1.2);
      px(-2.2, -3.6, col, 4.4, 1.4);
      px(-3.6, -2.2, col, 7.2, 1.4);
      px(-1.1, -0.8, col, 2.2, 3.4);
      px(-3.8, 3.6, '#8c96a8', 7.6, 1.1);
    } else if (btn === 'special') {
      // Upright diamond-faceted willow-leaf dart with bronze ring & red tassel!
      const tip = active ? '#bcf6ff' : hi;
      px(-0.6, -5.4, '#ffffff', 1.2, 1.4);
      px(-1.6, -4.0, tip, 3.2, 3.8);
      px(-0.5, -4.0, '#ffffff', 1.0, 3.8);
      px(-1.0, -0.2, mid, 2.0, 1.2);
      px(-1.4, 1.0, '#e2ac50', 2.8, 1.2);
      px(-1.2, 2.2, '#df463c', 1.1, 2.8);
      px(0.2, 2.2, '#a82822', 1.0, 2.2);
    } else {
      const gold = active ? '#fff8a0' : '#f2c44e';
      px(-4.5, -0.7, gold, 9.0, 1.4);
      px(-0.7, -4.5, gold, 1.4, 9.0);
      px(-1.8, -1.8, '#ffffff', 3.6, 3.6);
    }
  }

  private drawDangerTrack(
    g: CanvasRenderingContext2D, nd: BeatNode, x: number, midY: number, w: number, h: number, u: number, _pulseT: number,
  ) {
    const px = Math.max(1, u);
    const ty = Math.round(midY - h / 2);
    const fill = Math.max(0, Math.min(1, nd.fill ?? 0));
    const hit = nd.state === 2;
    g.fillStyle = '#07050c';
    g.fillRect(x - px, ty - px, w + 2 * px, h + 2 * px);
    g.fillStyle = '#1b1524';
    g.fillRect(x, ty, w, h);
    g.fillStyle = '#382e46';
    g.fillRect(x + 2 * px, midY - Math.ceil(px / 2), w - 4 * px, px);
    const gateW = Math.max(Math.round(w * 0.24), 6 * px);
    const gateX = x + w - gateW - px;
    g.fillStyle = hit ? '#fff6a8' : '#5e461e';
    g.fillRect(gateX, ty + px, gateW, h - 2 * px);
    g.fillStyle = hit ? '#ffffff' : '#ffd868';
    g.fillRect(gateX, ty, gateW, px);
    g.fillRect(gateX, ty + h - px, gateW, px);
    g.fillRect(gateX, ty, px, h);
    g.fillRect(gateX + gateW - px, ty, px, h);
    this.fillDiamond(g, gateX + Math.round(gateW / 2), midY, Math.max(2, Math.round(h * 0.22)));
    const travel = Math.max(4, gateX + Math.round(gateW / 2) - (x + 3 * px));
    const bx = Math.round(x + 3 * px + travel * fill);
    if (nd.state >= 1) {
      g.fillStyle = hit ? '#ffffff' : '#ff4c3c';
      this.fillDiamond(g, bx, midY, Math.max(2, Math.round(h * 0.28)));
    }
  }

  private drawPauseNode(g: CanvasRenderingContext2D, nd: BeatNode, cx: number, midY: number, u: number) {
    const px = Math.max(1, u);
    const fill = Math.max(0, Math.min(1, nd.fill ?? 0));
    for (let k = 0; k < 3; k++) {
      const on = nd.state === 2 || (nd.state === 1 && fill >= (k + 0.3) / 3);
      g.fillStyle = on ? '#fff088' : '#4a4254';
      g.fillRect(cx + (k - 1) * 4 * px - px, midY - px, 2 * px, 2 * px);
    }
  }

  private drawAirNode(g: CanvasRenderingContext2D, nd: BeatNode, cx: number, midY: number, u: number) {
    const px = Math.max(1, u);
    const lit = nd.state > 0;
    const col = lit ? (nd.col ?? '#84e4ff') : '#5e5870';
    g.fillStyle = '#504860';
    g.fillRect(cx - 6 * px, midY + 4 * px, 12 * px, px);
    g.fillStyle = col;
    for (const [dx, dy] of [[-5, 2], [-3, -1], [-1, -3], [1, -3], [3, -1], [5, 2]] as Array<[number, number]>) {
      g.fillRect(cx + dx * px, midY + dy * px, px, px);
    }
    g.fillStyle = nd.state === 1 ? '#ffffff' : col;
    g.fillRect(cx - px, midY - 5 * px, 2 * px, 2 * px);
  }

  private drawPinNode(g: CanvasRenderingContext2D, nd: BeatNode, cx: number, midY: number, u: number, pulseT: number) {
    const px = Math.max(1, u);
    const lit = nd.state > 0;
    const col = lit ? (nd.col ?? '#a884ff') : '#5e5870';
    const r = 4 * px + (nd.state === 1 ? Math.round(((pulseT * 3) % 1) * 3 * px) : 0);
    g.fillStyle = col;
    g.fillRect(cx - r, midY - r, r * 2, px);
    g.fillRect(cx - r, midY + r - px, r * 2, px);
    g.fillRect(cx - r, midY - r, px, r * 2);
    g.fillRect(cx + r - px, midY - r, px, r * 2);
    g.fillStyle = lit ? '#ff7868' : '#784848';
    g.fillRect(cx - 2 * px, midY - 2 * px, 4 * px, 4 * px);
  }

  private drawQteNode(g: CanvasRenderingContext2D, nd: BeatNode, cx: number, midY: number, u: number) {
    const px = Math.max(1, u);
    const fill = Math.max(0, Math.min(1, nd.fill ?? 0));
    const r = Math.max(3 * px, Math.round((8 - fill * 4.5) * px));
    g.fillStyle = nd.state === 1 ? '#fff088' : '#9c7c38';
    g.fillRect(cx - r, midY - r, r * 2, px);
    g.fillRect(cx - r, midY + r - px, r * 2, px);
    g.fillRect(cx - r, midY - r, px, r * 2);
    g.fillRect(cx + r - px, midY - r, px, r * 2);
    for (let k = -1; k <= 1; k++) {
      g.fillStyle = '#ffe068';
      this.fillDiamond(g, cx + k * 4 * px, midY, Math.max(2, Math.round(1.6 * px)));
    }
  }

  private drawAuraNode(g: CanvasRenderingContext2D, nd: BeatNode, cx: number, midY: number, sz: number, u: number, pulseT: number) {
    const px = Math.max(1, u);
    const col = nd.col ?? '#70eda8';
    const w1 = (pulseT * 0.9) % 1;
    const r = Math.round(sz * (0.28 + w1 * 0.34));
    g.fillStyle = col;
    g.globalAlpha = Math.max(0.12, 0.85 * (1 - w1));
    g.fillRect(cx - r, midY - r, r * 2, px);
    g.fillRect(cx - r, midY + r - px, r * 2, px);
    g.fillRect(cx - r, midY - r, px, r * 2);
    g.fillRect(cx + r - px, midY - r, px, r * 2);
    g.globalAlpha = 1;
    this.fillDiamond(g, cx, midY, Math.round(sz * 0.24));
  }

  private fillOct(g: CanvasRenderingContext2D, x: number, y: number, sz: number, cut: number) {
    g.fillRect(x + cut, y, sz - 2 * cut, sz);
    g.fillRect(x, y + cut, sz, sz - 2 * cut);
    for (let i = 1; i < cut; i++) {
      g.fillRect(x + cut - i, y + i, sz - 2 * (cut - i), sz - 2 * i);
    }
  }

  private fillDiamond(g: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
    for (let dy = -r; dy <= r; dy++) {
      const span = r - Math.abs(dy);
      g.fillRect(cx - span, cy + dy, span * 2 + 1, 1);
    }
  }
}
