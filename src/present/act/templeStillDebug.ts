// Debug-only staging helper for 27a Ruined Temple (石雷) key-art mood stills.
// Strictly invoked via `window.__dh.templeStill` during offline screenshot captures;
// NEVER executed during normal gameplay and mutates zero gameplay rules/numbers.
import * as THREE from 'three';
import { scene as worldScene, camera as worldCamera, V3, onUpdate } from '../engine/world';
import { shot } from '../director';
import { setActorCelOverride, type ActorCelOverride } from '../look/actorFace';
import { setActorOcc } from '../look/occlude';
import { registerPostDofLayer, unregisterPostDofLayer } from '../look/cineLens';
import { GRADE } from '../look/post';
import { UI3D } from '../look/pixel';
import { VoxWorld } from '../look/voxkit';
import { HC } from '../asm/hanmo/hj_temple_kit';
import { BattleActor } from '../bestiary/battle';
import { ROSTER } from '../bestiary/models';
import { setPopsVisible } from '../v2/pix';
import { buildSplittableBronzeBell } from './templeV3Props';
import { LightningRibbonBatch, VoxelBoxBatch, buildJaggedBoltSegs } from './elementFx';
import {
  applyCinePoseToActor,
  resolvePoseInput,
  type CineTrack,
} from './cineActing';

export type HeroStillPose = 'stand' | 'dodge' | 'drawRelease';
export type BossStillPose = 'stand' | 'summon';
export type GuardStillPose = 'blownBack' | 'sprawled';

export interface StillBoltSpec {
  /** Waypoints from sky to impact (2 points = straight jagged; 3+ points = deflected/bent bolt, e.g. sky -> bend -> bell!). */
  points: Array<[number, number, number]>;
  seed?: number;
  thickness?: number;
  branches?: number;
  coreColor?: number;
  haloColor?: number;
  haloScale?: number;
  coreIntensity?: number;
  haloIntensity?: number;
  lightIntensity?: number;
  lightDistance?: number;
  lightPos?: [number, number, number];
  lightColor?: number;
  sparks?: number;
  groundArcs?: number;
  groundArcReach?: number;
  groundArcFrom?: [number, number, number];
  /** Optional blazing impact flare disc / core bloom right at target (e.g. engulfing silhouette in Shot D). */
  impactGlow?: { radius: number; intensity: number; color?: number; yOffset?: number; depthTest?: boolean };
}

export interface StillRainSpec {
  count?: number;
  nearCount?: number;
  radius?: number;
  height?: number;
  slantX?: number;
  slantZ?: number;
  opacity?: number;
  nearOpacity?: number;
  color?: number;
  litColor?: number;
  litCenter?: [number, number, number];
  litRadius?: number;
  lengthMin?: number;
  lengthMax?: number;
  width?: number;
  seed?: number;
}

export interface StillSoundRingSpec {
  center: [number, number, number];
  radii: number[];
  color?: number;
  haloColor?: number;
  width?: number;
  intensity?: number;
  tiltX?: number;
  tiltZ?: number;
}

export interface StillFlagSpec {
  x: number;
  z: number;
  yaw?: number;
  tiltZ?: number;
  tiltX?: number;
  burning?: boolean;
  exploding?: boolean;
  bellOnTop?: boolean;
  fireLightIntensity?: number;
  /** Scale multiplier for the tall Yellow Turban banner-flag (default 1.0 -> ~4.6m tall). */
  scale?: number;
  /** Cloth wind direction: +1 billows to local +X, -1 to local -X. */
  windDir?: 1 | -1;
}

export interface StillCliffSpec {
  /** Center X/Z of the sculpted cliff rim */
  center?: [number, number];
  /** Half-width along X (default 16m) */
  halfWidth?: number;
  /** Back depth behind Z=0 (default 12m) for ground footing */
  depthBack?: number;
  /** Optional Han Stone Que Pillar (汉阙) with copper finial placed at [x, z] */
  quePos?: [number, number] | null;
  /** Optional second distant broken Que pillar at [x, z] */
  brokenQuePos?: [number, number] | null;
  /** Include dark wet flagstone floor deck behind the cliff lip (for Shot D close-up footing) */
  wetFloor?: boolean;
  seed?: number;
}

export interface StillStormSkySpec {
  /** Overhead pressing storm cloud canopy (upper sky) */
  overhead?: {
    y: number;
    z: number;
    width: number;
    layers?: number;
    opacity?: number;
    color?: number;
    litCenter?: [number, number, number];
    litColor?: number;
    litRadius?: number;
    seed?: number;
  };
  /** Rolling cloud sea surging up around the cliff foot */
  sea?: {
    y: number;
    z: number;
    width: number;
    depth?: number;
    layers?: number;
    opacity?: number;
    color?: number;
    highlightColor?: number;
    litCenter?: [number, number, number];
    litRadius?: number;
    seed?: number;
  };
}

export interface BossHalberdSpec {
  /** Euler [x, y, z] applied to boss weapon bone so the halberd stands tall & broadside */
  rot?: [number, number, number];
  /** Uniform scale multiplier for the weapon bone (default 1.0; e.g. 1.32 makes halberd unmistakable) */
  scale?: number;
  /** Add bright copper-bronze head sheathing along the spearhead & crescent blade */
  copperHead?: boolean;
}

export interface StillCloudVeilSpec {
  center: [number, number, number];
  width: number;
  depth: number;
  y: number;
  layers?: number;
  opacity?: number;
  color?: number;
  seed?: number;
}

export interface TempleStillHost {
  hideUi: () => void;
  setCam: (pos: [number, number, number], look: [number, number, number], fov: number) => void;
  hero: () => { pos: THREE.Vector3; a: BattleActor; scriptPose: (() => void) | null } | null;
  boss: () => { pos: THREE.Vector3; yaw: number; a: BattleActor; inv: number; attacking: boolean; st: string } | null;
  foes: () => Array<{ kind: string; pos: THREE.Vector3; yaw: number; a: BattleActor; inv: number; st: string }>;
  templeSetpiece: () => {
    volClouds?: { cfg: Record<string, unknown>; flashAt: (x: number, y: number, z: number, p: number, r: number, l: number) => void };
    bellGroup?: THREE.Group;
    lightning?: { clear: () => void };
  } | null;
  stageRoot: () => THREE.Object3D | null;
  hideBreakables?: (hidden: boolean) => void;
  clearFoeTeles?: () => void;
}

const HERO_STAND_TRACK: CineTrack = {
  keys: [
    {
      t: 0,
      pose: {
        ground: { hipDrop: 0.08, hipZ: 0.02, footLZ: 0.24, footRZ: -0.22, splayL: 0.10, splayR: -0.10 },
        rot: {
          hips: [0.06, -0.20, 0], spine: [0.08, 0.26, 0], chest: [0.06, 0.22, 0], head: [0.02, -0.24, 0],
          armR: [0.16, 0.28, -0.14], foreR: [-0.94, 0, 0],
          armL: [-0.08, 0.20, 0.14], foreL: [-0.58, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
      },
    },
  ],
};

const HERO_DODGE_TRACK: CineTrack = {
  keys: [
    {
      t: 0,
      pose: {
        // Low athletic side-evade / half-crouch: ZERO knock-down roll, level bamboo hat silhouette, drawn blade clearly extended!
        bodyRot: [0.05, 0, 0.0],
        ground: { hipDrop: 0.30, hipZ: 0.04, footLZ: 0.44, footRZ: -0.38, splayL: 0.22, splayR: -0.22 },
        rot: {
          hips: [0.10, -0.26, 0], spine: [0.16, 0.20, 0], chest: [0.08, 0.16, 0], head: [-0.14, -0.14, 0],
          armR: [0.36, -0.28, -0.44], foreR: [-0.30, 0, 0],
          armL: [-0.22, 0.22, 0.36], foreL: [-0.68, 0, 0],
        },
        bladeAim: [-0.45, -1.18, 0.16],
      },
    },
  ],
};

const HERO_DRAW_RELEASE_TRACK: CineTrack = {
  keys: [
    {
      t: 0,
      pose: {
        ground: { hipDrop: 0.32, hipZ: 0.08, footLZ: 0.44, footRZ: -0.38, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.12, -0.24, 0], spine: [0.18, 0.22, 0], chest: [0.12, 0.20, 0], head: [-0.14, -0.18, 0],
          armL: [-0.18, 0.24, 0.22], foreL: [-0.68, 0, 0],
          armR: [0.42, -0.38, -0.52], foreR: [-0.24, 0, 0],
        },
        bladeAim: [-0.62, -1.12, 0.22],
      },
    },
  ],
};

const BOSS_SUMMON_TRACK: CineTrack = {
  keys: [
    {
      t: 0,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [-0.05, 0.08, 0], spine: [-0.14, 0.06, 0], chest: [-0.10, 0.04, 0], head: [-0.20, -0.04, 0],
          legL: [-0.20, 0, 0.15], shinL: [0.24, 0, 0], legR: [0.16, 0, -0.15], shinR: [0.18, 0, 0],
          armR: [-2.58, 0.04, -0.08], foreR: [-0.16, 0, 0],
          armL: [-0.52, 0.16, 0.42], foreL: [-0.46, 0, 0],
        },
      },
    },
  ],
};

const BOSS_STAND_TRACK: CineTrack = {
  keys: [
    {
      t: 0,
      pose: {
        bodyPos: [0, 0.0, 0],
        rot: {
          hips: [0.02, -0.08, 0], spine: [0.04, 0.04, 0], chest: [0.04, 0.04, 0], head: [-0.04, 0.04, 0],
          legL: [-0.12, 0, 0.10], shinL: [0.14, 0, 0], legR: [0.10, 0, -0.10], shinR: [0.12, 0, 0],
          armR: [-0.40, 0.06, -0.18], foreR: [-0.36, 0, 0],
          armL: [0.08, 0.06, 0.20], foreL: [-0.32, 0, 0],
        },
      },
    },
  ],
};

function makeRng(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0;
  if (s === 0) s = 0x9e3779b9;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeSoftCloudTex(): THREE.CanvasTexture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d')!;
  const grad = g.createRadialGradient(S * 0.5, S * 0.5, S * 0.06, S * 0.5, S * 0.5, S * 0.49);
  grad.addColorStop(0.0, 'rgba(215, 228, 248, 0.92)');
  grad.addColorStop(0.38, 'rgba(175, 194, 222, 0.58)');
  grad.addColorStop(0.72, 'rgba(128, 148, 178, 0.20)');
  grad.addColorStop(1.0, 'rgba(90, 110, 140, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function makeGlowDiscTex(): THREE.CanvasTexture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d')!;
  const grad = g.createRadialGradient(S * 0.5, S * 0.5, 0, S * 0.5, S * 0.5, S * 0.5);
  grad.addColorStop(0.00, 'rgba(255, 255, 255, 1.00)');
  grad.addColorStop(0.18, 'rgba(232, 240, 255, 0.88)');
  grad.addColorStop(0.42, 'rgba(155, 185, 255, 0.44)');
  grad.addColorStop(0.75, 'rgba(105, 138, 235, 0.12)');
  grad.addColorStop(1.00, 'rgba(80, 110, 220, 0.00)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface BuiltBoltSeg {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  coreW: number; haloW: number;
  coreHex: number; haloHex: number;
  corePow: number; haloPow: number;
}

interface RainStreak {
  x: number; y: number; z: number;
  dx: number; dy: number; dz: number;
  w: number;
  col: number;
  pow: number;
  near: boolean;
}

interface SoundRingSeg {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  w: number;
  col: number;
  haloCol: number;
  pow: number;
}

export class TempleStillStage {
  private group = new THREE.Group();
  private active = false;
  private hooked = false;

  private boltHalo: LightningRibbonBatch | null = null;
  private boltCore: LightningRibbonBatch | null = null;
  private rainFar: LightningRibbonBatch | null = null;
  private rainNear: LightningRibbonBatch | null = null;
  private ringHalo: LightningRibbonBatch | null = null;
  private ringCore: LightningRibbonBatch | null = null;
  private fxBoxes: VoxelBoxBatch[] = [];
  private lights: THREE.Light[] = [];
  private sprites: THREE.Sprite[] = [];
  private extraActors: BattleActor[] = [];
  private extraObjects: THREE.Object3D[] = [];
  private cloudTex: THREE.CanvasTexture | null = null;
  private glowTex: THREE.CanvasTexture | null = null;

  private boltSegs: BuiltBoltSeg[] = [];
  private rainStreaks: RainStreak[] = [];
  private ringSegs: SoundRingSeg[] = [];

  private savedLights = new Map<THREE.Light, number>();
  private savedHidden: THREE.Object3D[] = [];
  private heroLock: { x: number; y: number; z: number; yaw: number; pose: HeroStillPose } | null = null;
  private bossLock: { x: number; y: number; z: number; yaw: number; pose: BossStillPose } | null = null;
  private bossHalberdLock: BossHalberdSpec | null = null;
  private bossHalberdOverlays: THREE.Object3D[] = [];
  private heroBlindfoldOverlays: THREE.Object3D[] = [];
  private cleanUiLocked = false;
  private hideMinionsLocked = false;

  constructor(private host: TempleStillHost) {
    this.group.name = 'templeStillDebugStage';
  }

  private ensureMounted() {
    if (!this.group.parent) {
      worldScene.add(this.group);
    }
    this.active = true;
    if (!this.hooked) {
      this.hooked = true;
      onUpdate(() => {
        if (!this.active) return;
        this.tick();
      });
    }
  }

  private ensureBatches() {
    if (!this.boltHalo) {
      this.boltHalo = new LightningRibbonBatch(1200, {
        name: 'stillBoltHalo', additive: true, useGlowTex: true, opacity: 0.72, renderOrder: 24,
      });
      this.boltCore = new LightningRibbonBatch(1200, {
        name: 'stillBoltCore', additive: true, useGlowTex: false, opacity: 0.98, renderOrder: 25,
      });
      this.boltHalo.mesh.userData.cineHdrBoost = [1.05, 1.18, 1.75];
      this.boltCore.mesh.userData.cineHdrBoost = [1.85, 2.00, 2.55];
      registerPostDofLayer(this.boltHalo.mesh);
      registerPostDofLayer(this.boltCore.mesh);
      this.group.add(this.boltHalo.mesh, this.boltCore.mesh);
    }
    if (!this.rainFar) {
      this.rainFar = new LightningRibbonBatch(1200, {
        name: 'stillRainFar', additive: true, useGlowTex: false, opacity: 0.42, renderOrder: 22,
      });
      this.rainNear = new LightningRibbonBatch(320, {
        name: 'stillRainNear', additive: true, useGlowTex: true, opacity: 0.46, renderOrder: 23,
      });
      this.rainFar.mesh.userData.cineHdrBoost = [0.95, 1.05, 1.25];
      this.rainNear.mesh.userData.cineHdrBoost = [1.05, 1.15, 1.35];
      registerPostDofLayer(this.rainFar.mesh);
      registerPostDofLayer(this.rainNear.mesh);
      this.group.add(this.rainFar.mesh, this.rainNear.mesh);
    }
    if (!this.ringHalo) {
      this.ringHalo = new LightningRibbonBatch(900, {
        name: 'stillRingHalo', additive: true, useGlowTex: true, opacity: 0.56, renderOrder: 21,
      });
      this.ringCore = new LightningRibbonBatch(900, {
        name: 'stillRingCore', additive: true, useGlowTex: false, opacity: 0.88, renderOrder: 22,
      });
      this.ringHalo.mesh.userData.cineHdrBoost = [0.95, 1.12, 1.45];
      this.ringCore.mesh.userData.cineHdrBoost = [1.45, 1.62, 2.05];
      registerPostDofLayer(this.ringHalo.mesh);
      registerPostDofLayer(this.ringCore.mesh);
      this.group.add(this.ringHalo.mesh, this.ringCore.mesh);
    }
  }

  private tick() {
    if (this.cleanUiLocked) {
      this.host.hideUi();
      this.host.clearFoeTeles?.();
      this.host.templeSetpiece()?.lightning?.clear();
      GRADE.flash = 0;
      GRADE.impact = 0;
      if (UI3D.layer) UI3D.layer.on = false;
      setPopsVisible(false);
    }
    const h = this.host.hero();
    if (h) {
      setActorOcc(h.a.root, 0);
      if (this.heroLock) {
        h.pos.set(this.heroLock.x, this.heroLock.y, this.heroLock.z);
        h.a.yaw = this.heroLock.yaw;
        h.a.home.set(this.heroLock.x, this.heroLock.y, this.heroLock.z);
        h.a.root.position.set(this.heroLock.x, this.heroLock.y, this.heroLock.z);
        h.a.root.rotation.y = this.heroLock.yaw;
        const track = this.heroLock.pose === 'dodge'
          ? HERO_DODGE_TRACK
          : this.heroLock.pose === 'drawRelease'
            ? HERO_DRAW_RELEASE_TRACK
            : HERO_STAND_TRACK;
        const pose = resolvePoseInput(h.a, track.keys[0].pose);
        h.scriptPose = () => {
          h.a.root.position.set(this.heroLock!.x, this.heroLock!.y, this.heroLock!.z);
          h.a.root.rotation.y = this.heroLock!.yaw;
          applyCinePoseToActor(h.a, pose, 1);
        };
        h.scriptPose();
      }
    }
    const b = this.host.boss();
    if (b) {
      b.inv = 999;
      b.attacking = false;
      setActorOcc(b.a.root, 0);
      if (this.bossLock) {
        b.pos.set(this.bossLock.x, this.bossLock.y, this.bossLock.z);
        b.yaw = this.bossLock.yaw;
        b.a.yaw = this.bossLock.yaw;
        b.a.home.set(this.bossLock.x, this.bossLock.y, this.bossLock.z);
        b.a.root.position.set(this.bossLock.x, this.bossLock.y, this.bossLock.z);
        b.a.root.rotation.y = this.bossLock.yaw;
        const track = this.bossLock.pose === 'summon' ? BOSS_SUMMON_TRACK : BOSS_STAND_TRACK;
        const pose = resolvePoseInput(b.a, track.keys[0].pose);
        applyCinePoseToActor(b.a, pose, 1);
        if (this.bossHalberdLock && b.a.bones.weapon) {
          const wb = b.a.bones.weapon;
          if (this.bossHalberdLock.rot) {
            wb.rotation.set(this.bossHalberdLock.rot[0], this.bossHalberdLock.rot[1], this.bossHalberdLock.rot[2]);
          }
          const sc = this.bossHalberdLock.scale ?? 1.0;
          wb.scale.setScalar(sc);
        }
        b.a.root.updateMatrixWorld(true);
      }
    }
    if (this.hideMinionsLocked) {
      for (const f of this.host.foes()) {
        setActorOcc(f.a.root, 0);
        if (f.kind !== 'hj_boss') {
          f.a.root.visible = false;
          f.pos.set(60, -20, 60);
        }
      }
    }
    // Keep camera-facing billboards rebuilt cleanly against current worldCamera!
    this.rebuildRibbons();
  }

  private rebuildRibbons() {
    if (this.boltHalo && this.boltCore) {
      this.boltHalo.reset();
      this.boltCore.reset();
      for (const s of this.boltSegs) {
        this.boltHalo.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, s.haloW, s.haloW * 0.90, s.haloHex, s.haloPow);
        this.boltCore.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, s.coreW, s.coreW * 0.88, s.coreHex, s.corePow);
      }
      this.boltHalo.commit();
      this.boltCore.commit();
    }
    if (this.rainFar && this.rainNear) {
      this.rainFar.reset();
      this.rainNear.reset();
      for (const r of this.rainStreaks) {
        const tgt = r.near ? this.rainNear : this.rainFar;
        tgt.pushSeg(r.x, r.y, r.z, r.x + r.dx, r.y + r.dy, r.z + r.dz, r.w, r.w * 0.65, r.col, r.pow);
      }
      this.rainFar.commit();
      this.rainNear.commit();
    }
    if (this.ringHalo && this.ringCore) {
      this.ringHalo.reset();
      this.ringCore.reset();
      for (const s of this.ringSegs) {
        this.ringHalo.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, s.w * 3.8, s.w * 3.8, s.haloCol, s.pow * 0.55);
        this.ringCore.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, s.w, s.w, s.col, s.pow);
      }
      this.ringHalo.commit();
      this.ringCore.commit();
    }
  }

  enterClean(hideMinions = true) {
    this.ensureMounted();
    this.ensureBatches();
    this.cleanUiLocked = true;
    this.hideMinionsLocked = hideMinions;
    this.host.hideUi();
    if (UI3D.layer) UI3D.layer.on = false;
    setPopsVisible(false);
    this.tick();
    return true;
  }

  setCel(override: ActorCelOverride | null) {
    setActorCelOverride(override);
    return true;
  }

  dimLights(opts: { point?: number; amb?: number; dir?: number }) {
    this.ensureMounted();
    const kPt = opts.point ?? 1;
    const kAmb = opts.amb ?? 1;
    const kDir = opts.dir ?? 1;
    const ownLights = new Set(this.lights);
    worldScene.traverse(o => {
      if (!(o as THREE.Light).isLight) return;
      const lt = o as THREE.Light;
      if (ownLights.has(lt)) return;
      if (!this.savedLights.has(lt)) this.savedLights.set(lt, lt.intensity);
      const base = this.savedLights.get(lt)!;
      const k = (lt as THREE.PointLight).isPointLight || (lt as THREE.SpotLight).isSpotLight
        ? kPt
        : (lt as THREE.DirectionalLight).isDirectionalLight
          ? kDir
          : kAmb;
      lt.intensity = base * k;
    });
    return true;
  }

  setVolClouds(patch: Record<string, unknown>, flashes?: Array<[number, number, number, number, number, number]>) {
    const sp = this.host.templeSetpiece();
    if (!sp?.volClouds) return false;
    Object.assign(sp.volClouds.cfg, patch);
    if (flashes) {
      for (const f of flashes) sp.volClouds.flashAt(f[0], f[1], f[2], f[3], f[4], f[5]);
    }
    return true;
  }

  setCam(pos: [number, number, number], look: [number, number, number], fov = 35) {
    this.ensureMounted();
    this.host.setCam(pos, look, fov);
    worldCamera.position.set(pos[0], pos[1], pos[2]);
    worldCamera.fov = fov;
    worldCamera.lookAt(look[0], look[1], look[2]);
    worldCamera.updateProjectionMatrix();
    worldCamera.updateMatrixWorld(true);
    shot('act', () => ({ base: V3(pos[0], pos[1], pos[2]), look: V3(look[0], look[1], look[2]), fov }), { cut: true, speed: 60 });
    this.rebuildRibbons();
    return true;
  }

  placeHero(x: number, y: number, z: number, yaw: number, pose: HeroStillPose = 'stand') {
    this.ensureMounted();
    this.heroLock = { x, y, z, yaw, pose };
    this.tick();
    return true;
  }

  placeBoss(x: number, y: number, z: number, yaw: number, pose: BossStillPose = 'stand') {
    this.ensureMounted();
    this.bossLock = { x, y, z, yaw, pose };
    this.tick();
    return true;
  }

  hideBoss(hidden = true) {
    const b = this.host.boss();
    if (b) {
      b.a.root.visible = !hidden;
      if (hidden) this.bossLock = null;
    }
    return true;
  }

  hideOriginalBell(hidden = true) {
    const sp = this.host.templeSetpiece();
    if (sp?.bellGroup) sp.bellGroup.visible = !hidden;
    return true;
  }

  hideBreakables(hidden = true) {
    this.host.hideBreakables?.(hidden);
    return true;
  }

  projectPoint(x: number, y: number, z: number) {
    const v = V3(x, y, z).project(worldCamera);
    return { x: +v.x.toFixed(3), y: +v.y.toFixed(3), z: +v.z.toFixed(3) };
  }

  /** Hide small glowing torches / fire bowls / un-struck emissive caps on Phase-2 cliff altar so lightning is the single light source. */
  dimEmissiveProps(keepNames: string[] = [], glowMul = 0.08) {
    const keep = new Set(keepNames);
    const root = this.host.stageRoot();
    if (!root) return false;
    root.traverse(o => {
      if (o === this.group) return;
      if (keep.has(o.name)) return;
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        const name = (m.name || '').toLowerCase();
        if (name.includes('fire') || name.includes('flame') || name.includes('blaze') || name.includes('ember')) {
          if (m.visible) {
            m.visible = false;
            this.savedHidden.push(m);
          }
          return;
        }
        // Also dim baked unlit MeshBasicMaterial glow voxels inside zone4CliffAltar (fire bowls & un-struck Que finial caps)
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if ((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial && (mat as THREE.MeshBasicMaterial).toneMapped === false) {
            const bm = mat as THREE.MeshBasicMaterial;
            if (!m.userData.__stillOrigCol) {
              m.userData.__stillOrigCol = bm.color.clone();
            }
            bm.color.copy(m.userData.__stillOrigCol).multiplyScalar(glowMul);
          }
        }
      }
    });
    return true;
  }

  /** Orient & optionally scale Shi Lei's halberd bone cleanly (FK only) so the copper-headed halberd points skyward & broadside. */
  setBossHalberd(spec: BossHalberdSpec | null) {
    this.ensureMounted();
    for (const o of this.bossHalberdOverlays) o.parent?.remove(o);
    this.bossHalberdOverlays.length = 0;
    const b = this.host.boss();
    if (!spec) {
      this.bossHalberdLock = null;
      if (b?.a.bones.weapon) b.a.bones.weapon.scale.setScalar(1);
      return true;
    }
    this.bossHalberdLock = spec;
    this.tick();
    if (spec.copperHead && b?.a.bones.weapon) {
      // Attach a bold sculpted voxel copper-bronze halberd head (铜头戟: spearhead + side crescent 戈 blade + bronze socket collar)
      // directly onto the weapon bone so it reads unmistakably as a gleaming bronze-headed halberd against lightning!
      const s = b.a.cx; // fine cell size (~0.035m * scale)
      const g = new THREE.Group();
      g.name = 'stillCopperHalberdHead';
      const bronzeMat = new THREE.MeshLambertMaterial({ color: 0xd8a84a, emissive: 0x3b2608 });
      const edgeMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8, toneMapped: true });
      const addPart = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, mat: THREE.Material) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(sx * s, sy * s, sz * s), mat);
        m.position.set(cx * s, cy * s, cz * s);
        g.add(m);
      };
      // Heavy ribbed bronze socket collar (local weapon coords: pivot is at (-21, 21, 1) -> shaft along +Z from -18..+43)
      addPart(-0.5, 0.0, 41.5, 4.6, 4.6, 7.5, bronzeMat);
      // Tall sharp copper-bronze spear tip (z = 45..66, bold iconic silhouette!)
      addPart(-0.5, 0.0, 51.0, 2.4, 4.8, 12.0, bronzeMat);
      addPart(-0.5, 0.0, 60.0, 2.0, 3.2, 8.5, edgeMat);
      addPart(-0.5, 0.0, 65.5, 1.5, 1.8, 4.0, edgeMat);
      // Iconic sweeping side 戈 crescent blade sticking boldly out to -X (x = -20..-2, z = 40..54) with sharp upturned moon-hook!
      addPart(-8.5, 0.0, 42.5, 14.0, 2.4, 5.4, bronzeMat);
      addPart(-15.8, 0.0, 46.5, 4.2, 2.2, 8.8, edgeMat);
      addPart(-17.8, 0.0, 51.8, 2.8, 2.0, 5.4, edgeMat);
      // Lower curved beard/hook of the crescent blade
      addPart(-13.5, 0.0, 38.8, 3.6, 2.0, 4.2, bronzeMat);
      // Counter-prong / rear hook on +X side so the halberd head forms an unmistakable asymmetrical 戟 silhouette!
      addPart(5.2, 0.0, 42.2, 6.8, 2.2, 3.8, bronzeMat);
      addPart(8.2, 0.0, 44.5, 2.6, 2.0, 3.2, edgeMat);
      b.a.bones.weapon.add(g);
      this.bossHalberdOverlays.push(g);
      b.a.root.updateMatrixWorld(true);
    }
    return true;
  }

  /** Return exact world coordinates along Shi Lei's raised halberd & body so Shot D lightning lands straight on the halberd tip! */
  getBossHalberdAnchors() {
    const b = this.host.boss();
    if (!b?.a.bones.weapon) return null;
    b.a.root.updateMatrixWorld(true);
    const wb = b.a.bones.weapon;
    const s = b.a.cx;
    const toArr = (v: THREE.Vector3): [number, number, number] => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
    const tip = wb.localToWorld(V3(-0.5 * s, 0, 66 * s));
    const socket = wb.localToWorld(V3(-0.5 * s, 0, 42 * s));
    const hand = wb.localToWorld(V3(-0.5 * s, 0, 2 * s));
    const butt = wb.localToWorld(V3(-0.5 * s, 0, -18 * s));
    const chest = b.a.bones.chest ? b.a.bones.chest.getWorldPosition(V3(0, 0, 0)) : V3(b.pos.x, b.pos.y + 1.35, b.pos.z);
    const head = b.a.bones.head ? b.a.bones.head.getWorldPosition(V3(0, 0, 0)) : V3(b.pos.x, b.pos.y + 1.85, b.pos.z);
    const feet = V3(b.pos.x, b.pos.y + 0.08, b.pos.z);
    return {
      tip: toArr(tip),
      socket: toArr(socket),
      hand: toArr(hand),
      butt: toArr(butt),
      chest: toArr(chest),
      head: toArr(head),
      feet: toArr(feet),
    };
  }

  /** Attach a conformal crimson-red overlay onto Liu Bai's blindfold & twin trailing ribbons so ONLY her blindfold reads pure RED in low-sat cold moonlight! */
  boostHeroBlindfoldRed(opts: { enabled?: boolean; color?: number; emissive?: number; muteSash?: boolean } = {}) {
    this.ensureMounted();
    for (const o of this.heroBlindfoldOverlays) o.parent?.remove(o);
    this.heroBlindfoldOverlays.length = 0;
    if (opts.enabled === false) return true;
    const h = this.host.hero();
    if (!h) return false;
    const s = h.a.cx; // 0.035m fine voxel cell
    const pad = 0.0028;
    const redMat = new THREE.MeshLambertMaterial({
      color: opts.color ?? 0xd81c18,
      emissive: opts.emissive ?? 0x7c0c0a,
    });
    const redLiteMat = new THREE.MeshLambertMaterial({
      color: 0xf02c24,
      emissive: 0x98120e,
    });
    const darkMat = new THREE.MeshLambertMaterial({
      color: 0x1e2028,
      emissive: 0x05060a,
    });
    const addBoxOnBone = (
      boneName: string,
      ox: number, oy: number, oz: number,
      x0: number, y0: number, z0: number,
      x1: number, y1: number, z1: number,
      mat: THREE.Material,
    ) => {
      const bone = h.a.bones[boneName];
      if (!bone) return;
      const w = (x1 - x0 + 1) * s + pad * 2;
      const ht = (y1 - y0 + 1) * s + pad * 2;
      const d = (z1 - z0 + 1) * s + pad * 2;
      const cx = ((x0 + x1 + 1) * 0.5 - ox) * s;
      const cy = ((y0 + y1 + 1) * 0.5 - oy) * s;
      const cz = ((z0 + z1 + 1) * 0.5 - oz) * s;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, ht, d), mat);
      m.position.set(cx, cy, cz);
      m.name = `stillBlindfold_${boneName}`;
      bone.add(m);
      this.heroBlindfoldOverlays.push(m);
    };

    // 1) Head blindfold wrap & rear knot (exact fine_hat cell coords from heroineFine.ts lines 415-426, head origin = (0, 41, 0))
    addBoxOnBone('head', 0, 41, 0, -6, 45, -5, -6, 48, 4, redMat);  // right temple strip
    addBoxOnBone('head', 0, 41, 0,  5, 45, -5,  5, 48, 4, redMat);  // left temple strip
    addBoxOnBone('head', 0, 41, 0, -4, 45, -7,  3, 48, -7, redMat); // back wrap
    addBoxOnBone('head', 0, 41, 0, -2, 45, -8,  1, 48, -8, redLiteMat); // back knot
    // 2) Twin trailing crimson blindfold ribbons (fine_hat mode: bfA1..3, bfB1..2)
    addBoxOnBone('bfA1', 3.5, 48, -9.5, 3, 42, -10, 4, 48, -8, redLiteMat);
    addBoxOnBone('bfA1', 3.5, 48, -9.5, 4, 40, -8, 4, 47, -8, redMat);
    addBoxOnBone('bfA2', 3.5, 39, -9.5, 3, 33, -10, 4, 39, -10, redMat);
    addBoxOnBone('bfA3', 3.5, 31, -9.5, 3, 26, -10, 3, 32, -10, redMat);
    addBoxOnBone('bfB1', -4.5, 48, -9.5, -5, 42, -10, -4, 48, -8, redLiteMat);
    addBoxOnBone('bfB1', -4.5, 48, -9.5, -5, 40, -8, -5, 47, -8, redMat);
    addBoxOnBone('bfB2', -4.5, 39, -9.5, -5, 32, -10, -4, 39, -10, redMat);
    addBoxOnBone('bfB2', -4.5, 39, -9.5, -4, 28, -10, -4, 31, -10, redMat);
    // 3) Hair tie right at knot
    addBoxOnBone('hrA1', 0, 48, -9.5, -2, 47, -9, 1, 48, -9, redLiteMat);
    // 4) Optional dark cover on waist sash so ONLY her blindfold & ribbons read red!
    if (opts.muteSash !== false) {
      addBoxOnBone('spine', 0, 26, 0, -5, 26, -3, 4, 28, 3, darkMat);
    }
    h.a.root.updateMatrixWorld(true);
    return true;
  }

  /** Hide Phase-2 rectangular cliff altar & ALL lower temple stage geometry so custom sculpted rock cliff & clean sky take over without outline/block bleed! */
  hidePhase2Altar(hidden = true) {
    const names = new Set([
      'templeZone4ClifftopAltar',
      'templeZone4CloudPeaks',
      'templeZone1Ascent',
      'templeZone2Branches',
      'templeZone3CloudSteps',
      'templePhase1Static',
      'templeVistaNear',
      'templeVistaMid',
      'templeVistaFar',
      'templeRockPillar',
      'templeThunderclouds',
      'templeSetpiece',
    ]);
    const root = this.host.stageRoot();
    if (root) {
      for (const ch of root.children) {
        if (ch === this.group || (ch as THREE.Light).isLight) continue;
        if (hidden && ch.visible) {
          ch.visible = false;
          this.savedHidden.push(ch);
        } else if (!hidden) {
          ch.visible = true;
        }
      }
    }
    worldScene.traverse(o => {
      if (o === this.group) return;
      if (names.has(o.name)) {
        if (hidden && o.visible) {
          o.visible = false;
          this.savedHidden.push(o);
        } else if (!hidden) {
          o.visible = true;
        }
      }
    });
    return true;
  }

  /** Build a jagged, natural voxel rocky cliff-top ridge (zero flat black box!) + optional Han Stone Que Pillar (汉阙) with copper finial. */
  addSculptedCliff(spec: StillCliffSpec = {}) {
    this.ensureMounted();
    const wrap = new THREE.Group();
    wrap.name = 'stillSculptedCliff';
    const [cx, cz] = spec.center ?? [0, 0];
    const hw = spec.halfWidth ?? 16.0;
    const depthBack = spec.depthBack ?? 11.0;
    const rng = makeRng(spec.seed ?? 7319);

    const CS = 0.22; // Crisp architectural basalt brick scale
    const w = new VoxWorld(CS, true);
    const G = (m: number) => Math.round(m / CS);
    const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
      w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
    };

    const ROCK_DARK = 0x1a202a;
    const ROCK_MID  = 0x262e3c;
    const ROCK_LIT  = 0x384354;
    const ROCK_DEEP = 0x10141c;

    // 1) Stepped jagged mountain peak cliff (ZERO flat rectangular box!):
    //    - In `wetFloor` mode (Shot D close-up), provide a dark rain-slick flat stone floor deck.
    //    - In crag-silhouette mode (Shot C wide epic shot), sculpt a true uneven rocky summit with stepped crags, notches, boulders & deep dark mountain core!
    const xStart = G(cx - hw);
    const xEnd   = G(cx + hw);
    const zFront = G(cz + 2.4);
    const zBack  = G(cz - depthBack);

    if (spec.wetFloor) {
      B(xStart + 6, -5, zBack, xEnd - 6, -1, zFront - 4, ROCK_DARK);
      for (let gx = xStart + 6; gx <= xEnd - 8; gx += 6) {
        for (let gz = zBack; gz <= zFront - 6; gz += 6) {
          const alt = ((gx * 7 + gz * 13) & 3);
          const col = alt === 0 ? 0x202733 : alt === 1 ? 0x181e28 : 0x27303f;
          B(gx, -1, gz, Math.min(xEnd - 6, gx + 5), -1, Math.min(zFront - 4, gz + 5), col);
        }
      }
    } else {
      // Deep solid dark mountain core ONLY below y = -6 so notches & rock clefts in y = -5..+3 read as REAL open mountain silhouettes (zero flat straight top edge, zero bottom hole!)
      B(xStart + 10, -24, zBack + 4, xEnd - 10, -6, zFront - 2, ROCK_DEEP);
      // Compact hidden rock ledges strictly under Hero (-5.4), Boss (+2.4), and Que (+5.8) so their feet stand cleanly at y = 0
      const footPads: Array<[number, number]> = [[-5.4, 1.5], [2.4, 1.5]];
      if (spec.quePos) footPads.push([spec.quePos[0], 1.8]);
      for (const [fx, r] of footPads) {
        const ax = G(fx - r), bx = G(fx + r);
        B(ax, -16, G(-2.0), bx, -1, G(1.4), ROCK_DARK);
        B(ax + 1, -1, G(-1.5), bx - 1, -1, G(1.0), ROCK_MID);
      }

      // Sculpted asymmetric mountain ridge profile across the entire summit (explicit jagged crags, rocky notches, boulders & hanging basalt strata!)
      // Format: [x0m, x1m, topYCells, botYCells, zFrontOffCells, col]
      const crags: Array<[number, number, number, number, number, number]> = [
        // Far left jagged precipice dropping steeply into the rolling cloud sea
        [-12.2, -10.2, -8, -22, -2, ROCK_DEEP],
        [-10.6,  -8.4, -3, -20,  1, ROCK_DARK],
        [ -8.8,  -7.0,  2, -18,  3, ROCK_MID],  // jagged crag boulder left of Hero
        [ -7.4,  -6.4, -1, -16,  0, ROCK_DARK],
        // Hero's rock ledge (-6.4..-4.2) with uneven craggy drop in front
        [ -6.4,  -4.2, -1, -18,  2, ROCK_DARK],
        [ -5.8,  -4.6, -2, -22,  4, ROCK_DEEP], // hanging basalt buttress below Hero
        // Rugged notched center chasm & rocky boulders between Hero & Boss (breaks any flat box line!)
        [ -4.2,  -2.8, -4, -19,  0, ROCK_DARK], // deep V-notch!
        [ -3.0,  -1.4, -2, -21,  3, ROCK_MID],  // stepped crag shoulder
        [ -1.6,  -0.3, -5, -18, -1, ROCK_DEEP], // second deep cleft notch!
        [ -0.5,   0.9,  1, -22,  4, ROCK_MID],  // jutting weathered center boulder!
        [  0.7,   1.6, -3, -19,  1, ROCK_DARK], // notch before Boss
        // Boss's rock ledge (1.4..3.8)
        [  1.4,   3.8, -1, -20,  2, ROCK_DARK],
        [  2.0,   3.4, -2, -23,  4, ROCK_MID],  // overhanging cliff rib below Boss
        // Rugged rocky step up to Que pillar (3.8..7.2)
        [  3.8,   4.8, -3, -19,  0, ROCK_DARK], // rocky cleft between Boss and Que
        [  4.6,   7.3, -1, -22,  3, ROCK_MID],  // stout rocky promontory supporting the Que pillar
        [  5.2,   6.8, -3, -24,  5, ROCK_DARK], // massive jutting cliff face under Que
        // Far right jagged precipice stepping steeply down into the cloud sea
        [  7.2,   8.8,  2, -19,  2, ROCK_LIT],  // sharp outer crag tooth right of Que!
        [  8.6,  10.4, -3, -21,  0, ROCK_DARK],
        [ 10.2,  12.0, -7, -22, -2, ROCK_DEEP],
      ];
      for (const [axm, bxm, topY, botY, zOff, col] of crags) {
        const ax = G(cx + axm), bx = G(cx + bxm);
        const zf = zFront + zOff;
        B(ax, botY, zf - 10, bx, topY - 1, zf, col);
        B(ax, topY, zf - 8, bx, topY, zf - 1, col === ROCK_DEEP ? ROCK_DARK : ROCK_LIT);
        // Subtle dark fissure crease on the right flank of major crags for carved stone relief
        if (bx - ax >= 6) {
          B(ax + 2, botY + 2, zf, bx - 2, topY - 2, zf + 1, col === ROCK_MID ? ROCK_DARK : ROCK_DEEP);
        }
      }
      // A few loose weathered mountain rock slabs scattered organically on the ridge
      B(G(-8.3), 2, zFront - 3, G(-7.5), 4, zFront + 1, ROCK_LIT);
      B(G(-0.2), 1, zFront - 2, G(0.5),  2, zFront + 2, ROCK_LIT);
      B(G( 7.6), 2, zFront - 3, G(8.4),  4, zFront + 1, ROCK_MID);
    }
    void rng;

    // Optional authentic Han Carved Stone Que Pillar (汉阙) with copper-bronze roof finial (铜顶)!
    let queTop: [number, number, number] | null = null;
    const stampQue = (qx: number, qz: number, broken: boolean) => {
      const X = G(qx), Z = G(qz);
      const h = broken ? 12 : 16;
      // Stepped stone plinth
      B(X - 4, -1, Z - 4, X + 4, 1, Z + 4, ROCK_MID);
      B(X - 3, 2, Z - 3, X + 3, 3, Z + 3, ROCK_LIT);
      // Carved stone shaft with recessed vertical inscription panel
      B(X - 2, 4, Z - 2, X + 2, h, Z + 2, 0x3b4454);
      B(X - 1, 6, Z + 2, X + 1, h - 2, Z + 2, 0x252c38);
      if (!broken) {
        // Bracketed Han double-eave stone cap (阙顶)
        B(X - 4, h + 1, Z - 4, X + 4, h + 2, Z + 4, 0x485468);
        B(X - 5, h + 3, Z - 5, X + 5, h + 4, Z + 5, 0x323b4a);
        B(X - 3, h + 5, Z - 3, X + 3, h + 6, Z + 3, 0x465266);
        // Prominent Copper-Bronze Finial Spire (铜顶) catching the thunderbolt!
        B(X - 2, h + 7, Z - 2, X + 2, h + 8, Z + 2, 0xc89a42, 1);
        B(X - 1, h + 9, Z - 1, X + 1, h + 11, Z + 1, 0xe8c468, 1);
        B(X,     h + 12, Z,    X,     h + 13, Z,     0xfff2cc, 1);
        queTop = [qx, (h + 13) * CS, qz];
      } else {
        B(X - 2, h + 1, Z - 2, X + 1, h + 3, Z + 2, 0x28303d);
      }
    };
    if (spec.quePos) stampQue(spec.quePos[0], spec.quePos[1], false);
    if (spec.brokenQuePos) stampQue(spec.brokenQuePos[0], spec.brokenQuePos[1], true);

    for (const m of w.build({ glow: 1.25 })) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.noBatch = true;
      wrap.add(m);
    }
    w.cells.clear();

    this.group.add(wrap);
    this.extraObjects.push(wrap);
    return { queTop };
  }

  /** Add smooth, natural pressing overhead storm-cloud banks + rolling cloud sea surging beneath the cliff (zero voxel blocks, zero depth-outline bleed!). */
  addStormCloudSky(spec: StillStormSkySpec) {
    this.ensureMounted();
    if (!this.cloudTex) this.cloudTex = makeSoftCloudTex();

    if (spec.overhead) {
      const ov = spec.overhead;
      const rng = makeRng(ov.seed ?? 6103);
      const n = ov.layers ?? 28;
      const baseCol = new THREE.Color(ov.color ?? 0x161f2e);
      const litCol = new THREE.Color(ov.litColor ?? 0x4c6282);
      const litC = ov.litCenter ? V3(...ov.litCenter) : null;
      const litR = ov.litRadius ?? 18.0;
      for (let i = 0; i < n; i++) {
        const u = i / Math.max(1, n - 1);
        const px = (u - 0.5) * ov.width + (rng() - 0.5) * 7.5;
        const py = ov.y + (rng() - 0.35) * 6.5;
        const pz = ov.z + (rng() - 0.5) * 14.0;
        let litK = 0;
        if (litC) {
          const d = Math.hypot(px - litC.x, (py - litC.y) * 0.7, pz - litC.z);
          litK = Math.max(0, 1 - d / litR);
        }
        const c = baseCol.clone().lerp(litCol, litK * 0.75);
        const mat = new THREE.SpriteMaterial({
          map: this.cloudTex,
          color: c,
          transparent: true,
          opacity: (ov.opacity ?? 0.62) * (0.68 + 0.48 * rng()),
          depthWrite: false,
          fog: false,
        });
        const spr = new THREE.Sprite(mat);
        spr.position.set(px, py, pz);
        spr.scale.set(16.0 + rng() * 18.0, 5.2 + rng() * 5.8, 1);
        spr.renderOrder = 21;
        registerPostDofLayer(spr);
        this.group.add(spr);
        this.sprites.push(spr);
      }
    }

    if (spec.sea) {
      const sea = spec.sea;
      const rng = makeRng(sea.seed ?? 6217);
      const n = sea.layers ?? 34;
      const baseCol = new THREE.Color(sea.color ?? 0x222c3c);
      const hiCol = new THREE.Color(sea.highlightColor ?? 0x627898);
      const litC = sea.litCenter ? V3(...sea.litCenter) : null;
      const litR = sea.litRadius ?? 16.0;
      const dep = sea.depth ?? 14.0;
      for (let i = 0; i < n; i++) {
        const u = i / Math.max(1, n - 1);
        const px = (u - 0.5) * sea.width + (rng() - 0.5) * 5.0;
        const py = sea.y + (rng() - 0.45) * 2.4;
        const pz = sea.z + (rng() - 0.5) * dep;
        let litK = 0;
        if (litC) {
          const d = Math.hypot(px - litC.x, (py - litC.y) * 0.5, pz - litC.z);
          litK = Math.max(0, 1 - d / litR);
        }
        const c = baseCol.clone().lerp(hiCol, 0.20 + litK * 0.75);
        const mat = new THREE.SpriteMaterial({
          map: this.cloudTex,
          color: c,
          transparent: true,
          opacity: (sea.opacity ?? 0.68) * (0.65 + 0.50 * rng()),
          depthWrite: false,
          fog: false,
        });
        const spr = new THREE.Sprite(mat);
        spr.position.set(px, py, pz);
        spr.scale.set(11.0 + rng() * 14.0, 3.2 + rng() * 3.8, 1);
        spr.renderOrder = 22;
        registerPostDofLayer(spr);
        this.group.add(spr);
        this.sprites.push(spr);
      }
    }
    return true;
  }
  /** Hide Phase-2 floating outer cloud peaks if they photobomb a wide cliff-horizon shot. */
  hideCloudPeaks(hidden = true) {
    const root = this.host.stageRoot();
    if (!root) return false;
    root.traverse(o => {
      if (o.name === 'templeZone4CloudPeaks' || o.name.toLowerCase().includes('cloudpeaks')) {
        o.visible = !hidden;
        if (hidden) this.savedHidden.push(o);
      }
    });
    return true;
  }

  /** Build a hanging Han temple bronze bell on a charred crimson timber bell-frame (钟架) at (x, z). */
  addHangingBell(x: number, z: number, yaw = 0, opts: { lightIntensity?: number; lightColor?: number; scale?: number } = {}) {
    this.ensureMounted();
    const wrap = new THREE.Group();
    wrap.name = 'stillHangingBronzeBell';
    wrap.position.set(x, 0, z);
    wrap.rotation.y = yaw;

    // 1) Authentic Han voxel timber bell frame (钟架: twin stepped stone plinths, crimson posts, heavy crossbeam & tiled eaves)
    const w = new VoxWorld(0.14, true);
    const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
      w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
    };
    for (const sx of [-15, 15]) {
      // Stone plinths (柱础)
      B(sx - 3, 0, -4, sx + 3, 2, 4, HC.stoneD);
      B(sx - 2, 2, -3, sx + 2, 4, 3, HC.stoneL);
      // Tall weathered crimson pillars
      B(sx - 1, 4, -1, sx + 1, 29, 1, HC.redD);
      B(sx - 1, 4, 0, sx + 1, 29, 1, HC.red);
      // Fore-and-aft timber foot braces
      B(sx - 1, 0, -7, sx + 1, 3, -3, HC.woodD);
      B(sx - 1, 0, 3, sx + 1, 3, 7, HC.woodD);
      B(sx - 1, 3, -5, sx + 1, 7, -2, HC.woodD);
      B(sx - 1, 3, 2, sx + 1, 7, 5, HC.woodD);
    }
    // Heavy overhead crossbeam + bracket caps + short slate roof hood
    B(-19, 28, -2, 19, 31, 2, HC.woodD);
    B(-18, 29, -2, 18, 30, 2, HC.redD);
    B(-21, 31, -5, 21, 32, 5, HC.tile);
    B(-19, 33, -3, 19, 33, 3, HC.tileD);
    B(-18, 34, -1, 18, 34, 1, HC.tileL);
    // Hanging iron chain rod
    B(-1, 23, -1, 1, 28, 1, 0x2c323c);
    for (const m of w.build({ glow: 1.0 })) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.noBatch = true;
      wrap.add(m);
    }
    w.cells.clear();

    // 2) Intact Great Bronze Temple Bell suspended cleanly from the crossbeam (local y = 1.95m, lip ~0.85m above ground)
    const bell = buildSplittableBronzeBell();
    bell.root.visible = true;
    const sc = opts.scale ?? 1.05;
    bell.root.scale.setScalar(sc);
    bell.root.position.set(0, 1.98, 0);
    wrap.add(bell.root);

    this.group.add(wrap);
    this.extraObjects.push(wrap);

    // 3) Intense electric-blue/bronze illumination directly on the bell body!
    const ltI = opts.lightIntensity ?? 18.0;
    if (ltI > 0) {
      const lt = new THREE.PointLight(opts.lightColor ?? 0xb8d8ff, ltI, 16, 1.35);
      lt.position.set(x, 2.5, z + 1.8);
      this.group.add(lt);
      this.lights.push(lt);
      const lt2 = new THREE.PointLight(0xd8e8ff, ltI * 0.55, 11, 1.4);
      lt2.position.set(x - 1.6, 1.8, z - 1.2);
      this.group.add(lt2);
      this.lights.push(lt2);
    }
    return { bellTop: [x, 1.98 + 1.82 * sc, z], bellMid: [x, 1.98, z] };
  }

  /** Add concentric acoustic ripple rings (声纹) radiating outward from the struck bronze bell! */
  addSoundRings(spec: StillSoundRingSpec) {
    this.ensureMounted();
    this.ensureBatches();
    const [cx, cy, cz] = spec.center;
    const col = spec.color ?? 0xd8ecff;
    const haloCol = spec.haloColor ?? 0x7aa4f8;
    const baseW = spec.width ?? 0.045;
    const basePow = spec.intensity ?? 1.15;
    const tx = spec.tiltX ?? 0;
    const tz = spec.tiltZ ?? 0;
    const cX = Math.cos(tx), sX = Math.sin(tx);
    const cZ = Math.cos(tz), sZ = Math.sin(tz);
    const rotPt = (lx: number, ly: number, lz: number): [number, number, number] => {
      const y1 = ly * cX - lz * sX;
      const z1 = ly * sX + lz * cX;
      const x2 = lx * cZ - y1 * sZ;
      const y2 = lx * sZ + y1 * cZ;
      return [cx + x2, cy + y2, cz + z1];
    };
    const count = spec.radii.length;
    for (let ri = 0; ri < count; ri++) {
      const r = spec.radii[ri];
      const fade = Math.max(0.28, 1.0 - (ri / Math.max(1, count)) * 0.62);
      const segN = Math.max(24, Math.min(48, Math.round(r * 7)));
      for (let k = 0; k < segN; k++) {
        const a0 = (k / segN) * Math.PI * 2;
        const a1 = ((k + 1) / segN) * Math.PI * 2;
        const p0 = rotPt(Math.cos(a0) * r, 0, Math.sin(a0) * r);
        const p1 = rotPt(Math.cos(a1) * r, 0, Math.sin(a1) * r);
        this.ringSegs.push({
          ax: p0[0], ay: p0[1], az: p0[2],
          bx: p1[0], by: p1[1], bz: p1[2],
          w: baseW * (0.75 + 0.35 * fade),
          col,
          haloCol,
          pow: basePow * fade,
        });
      }
    }
    this.rebuildRibbons();
    return true;
  }

  /** Spawn a monumental, unmistakable Yellow Turban Thunder Flag (黄巾雷旗: tall pole + top copper bell + wide torn burning yellow banner)! */
  addThunderFlag(spec: StillFlagSpec) {
    this.ensureMounted();
    const sc = spec.scale ?? 1.0;
    const wd: 1 | -1 = spec.windDir ?? 1;
    const wrap = new THREE.Group();
    wrap.name = 'stillThunderFlag';
    wrap.position.set(spec.x, 0, spec.z);
    wrap.rotation.set(spec.tiltX ?? 0, spec.yaw ?? 0, spec.tiltZ ?? 0);
    wrap.scale.setScalar(sc);

    // Build crisp Han voxel war banner (0.085m cell): ~4.7m tall pole, wide billowing yellow cloth, torn burning edge, bronze bell on top!
    const CS = 0.085;
    const w = new VoxWorld(CS, true);
    const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
      w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
    };

    const IRON_D = 0x2a2e36;
    const IRON   = 0x464d5c;
    const WOOD_D = 0x2c1b10;
    const WOOD   = 0x4c2e19;
    const YEL_L  = 0xf4cc4c;
    const YEL    = 0xdca022;
    const YEL_D  = 0xae7614;
    const INK_T  = 0x1a1614; // Black-ink Taoist talisman on yellow silk (keeps ONLY Liu Bai's blindfold red!)
    const CHAR   = 0x16110e;
    const EMBER  = 0xff7818;
    const FLAME  = 0xffd258;
    const BRZ_D  = 0x5c4724;
    const BRZ    = 0xb88c38;
    const BRZ_L  = 0xf2cf72;

    // 1) Heavy iron base socket + tall weathered timber flagpole (y = 0..52 cells = 0..4.42m)
    B(-3, 0, -3, 3, 2, 3, IRON_D);
    B(-2, 3, -2, 2, 6, 2, IRON);
    B(-1, 6, -1, 1, 51, 1, WOOD_D);
    B(0,  6,  0, 1, 51, 1, WOOD);
    // Iron pole reinforcement rings
    for (const ry of [12, 24, 38, 48]) B(-1, ry, -1, 1, ry + 1, 1, IRON);

    // 2) Top horizontal yardarm / crossbar (y = 46..47) + bronze finial mount for the copper bell
    B(-2, 46, -1, wd * 24, 47, 1, WOOD_D);
    B(wd * 24, 46, -1, wd * 25, 47, 1, IRON);

    // 3) Monumental Yellow Turban yellow flag cloth billowing cleanly along wd * +X (x = 1..25 -> ~2.1m wide, y = 21..45 -> ~2.05m tall!)
    //    Gentle 3D wind wave in Z + jagged torn & burning outer/lower edge so the flag reads INSTANTLY as a burning torn yellow banner!
    for (let ix = 1; ix <= 25; ix++) {
      const u = ix / 25;
      // Subtle 3D cloth billow curve in Z
      const zOff = Math.round(Math.sin(u * Math.PI * 1.45) * 1.6);
      // Jagged torn bottom edge (higher tears near trailing windward end!)
      const tearWave = ((ix * 7) % 5) - 2;
      let yMin = 21 + Math.round(u * 5.5) + (ix > 14 ? Math.max(0, tearWave * 2) : 0);
      // Deep ragged rip notch at ix = 17..20 & shredded trailing streamers at ix = 22..25
      if (spec.exploding) {
        if (ix >= 16 && ix <= 19) yMin = 30 + (ix - 16);
        if (ix >= 22) yMin = (ix % 2 === 0) ? 26 : 36;
      }
      const yMax = 45 - (ix > 21 ? (ix - 21) : 0);
      if (yMin >= yMax) continue;
      const gx = wd * ix;

      for (let iy = yMin; iy <= yMax; iy++) {
        // Check if this voxel is on the torn/burning trailing or bottom edge
        const isBottomEdge = iy <= yMin + 1;
        const isTrailingEdge = ix >= 23 || (ix >= 16 && ix <= 19 && iy <= yMin + 2);
        const isCharEdge = (spec.burning || spec.exploding) && (
          (isBottomEdge && ix >= 9) ||
          (isTrailingEdge && iy <= 41) ||
          (ix >= 14 && iy <= yMin + 2)
        );
        if (isCharEdge) {
          const isHot = ((ix * 13 + iy * 17) % 5) === 0 || iy === yMin;
          if (isHot && (ix + iy) % 2 === 0) {
            B(gx, iy, zOff, gx, iy, zOff + 1, iy === yMin ? FLAME : EMBER, 1);
          } else {
            B(gx, iy, zOff, gx, iy, zOff + 1, CHAR, 0);
          }
          continue;
        }
        // Bold black-ink Yellow Turban vertical talisman seal ("黄/雷" bold strokes) in the center of the yellow banner (ix = 7..13, iy = 28..41)
        const inSeal =
          (ix >= 9 && ix <= 11 && iy >= 29 && iy <= 41) || // vertical spine
          (ix >= 7 && ix <= 13 && (iy === 39 || iy === 34 || iy === 30)) || // horizontal bars
          ((ix === 7 || ix === 13) && iy >= 34 && iy <= 39); // box frame
        // Top decorative dark charcoal-ink border stripe along yardarm
        const topTrim = iy === 45 || iy === 44;
        const col = inSeal ? INK_T : topTrim ? INK_T : ((ix + iy) % 4 === 0 ? YEL_L : (ix % 5 === 0 ? YEL_D : YEL));
        B(gx, iy, zOff, gx, iy, zOff + 1, col, 0);
      }
    }

    // 4) Unmistakable flared Cast-Bronze Bell (铜铃) crowning the pole top (y = 51..59 -> 4.34..5.02m)!
    if (spec.bellOnTop !== false) {
      // Bronze arched hanger loop at very crown
      B(-1, 58, -1, 1, 60, 1, BRZ_L, 1);
      // Flared bronze bell body (stepped bell silhouette: narrow top crown -> wide flared mouth rim!)
      B(-2, 55, -2, 2, 57, 2, BRZ, 0);
      B(-3, 52, -3, 3, 54, 3, BRZ_D, 0);
      // Bright lightning-lit golden-bronze flared lip
      B(-4, 51, -4, 4, 51, 4, BRZ_L, 1);
      B(-3, 55, -1, 3, 56, 1, BRZ_L, 1);
      // Hanging bronze clapper visible under bell mouth
      B(0, 49, 0, 0, 50, 0, BRZ_L, 1);
    }

    for (const m of w.build({ glow: 1.35 })) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.noBatch = true;
      wrap.add(m);
    }
    w.cells.clear();

    this.group.add(wrap);
    this.extraObjects.push(wrap);

    // World-space positions accounting for yaw/tilt/scale
    wrap.updateMatrixWorld(true);
    const bellTopV = wrap.localToWorld(V3(0, 60 * CS, 0));
    const bellMidV = wrap.localToWorld(V3(0, 54 * CS, 0));
    const flagMidV = wrap.localToWorld(V3(wd * 12 * CS, 34 * CS, 0));
    const tearOriginV = wrap.localToWorld(V3(wd * 21 * CS, 31 * CS, 0));

    if (spec.burning || spec.exploding) {
      const rng = makeRng(Math.round((spec.x * 73 + spec.z * 31) * 100) + 911);
      const fireBatch = new VoxelBoxBatch(180, {
        name: 'stillFlagFire', emissive: true, shade: false, toneMapped: true, renderOrder: 18,
      });
      (fireBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.45, 0.88, 0.36);
      const debrisBatch = new VoxelBoxBatch(160, {
        name: 'stillFlagDebris', emissive: false, shade: true, toneMapped: true, renderOrder: 16,
      });

      // Local downwind vector in world space so flames & torn yellow cloth shreds stream OFF the trailing edge (never hiding the flag face!)
      const windW = wrap.localToWorld(V3(wd * 1, 0, 0)).sub(wrap.localToWorld(V3(0, 0, 0))).normalize();
      const perpW = V3(-windW.z, 0, windW.x);

      // Crisp flame tongues licking tightly along the torn trailing/bottom edge of the yellow cloth
      const flameCount = spec.exploding ? 18 : 12;
      for (let i = 0; i < flameCount; i++) {
        const u = i / flameCount;
        const along = (0.05 + rng() * 0.72) * sc;
        const lat = (rng() - 0.5) * 0.30 * sc;
        const fx = tearOriginV.x + windW.x * along + perpW.x * lat;
        const fy = tearOriginV.y + (rng() - 0.42) * 1.20 * sc + u * 0.42;
        const fz = tearOriginV.z + windW.z * along + perpW.z * lat;
        const sz = (0.028 + rng() * 0.042) * sc;
        const hot = rng();
        const col = hot < 0.30 ? 0xffe488 : hot < 0.72 ? 0xff8824 : 0xd84c14;
        fireBatch.push(fx, fy, fz, sz, sz * (1.7 + rng() * 1.5), sz, col);
      }

      // Torn yellow cloth shreds + charred embers streaming downwind & exploding from top bronze bell!
      if (spec.exploding) {
        for (let i = 0; i < 42; i++) {
          const isTopBlast = i < 16;
          let px: number, py: number, pz: number;
          if (isTopBlast) {
            const ang = rng() * Math.PI * 2;
            const dist = (0.55 + rng() * 2.2) * sc;
            px = bellMidV.x + Math.cos(ang) * dist;
            py = bellMidV.y + (rng() - 0.35) * 1.6 * sc;
            pz = bellMidV.z + Math.sin(ang) * dist;
          } else {
            const downwind = (0.35 + rng() * 3.4) * sc;
            const spread = (rng() - 0.5) * 1.5 * sc;
            px = tearOriginV.x + windW.x * downwind + perpW.x * spread;
            py = tearOriginV.y + (rng() - 0.45) * 2.0 * sc;
            pz = tearOriginV.z + windW.z * downwind + perpW.z * spread;
          }
          const sz = (0.026 + rng() * 0.046) * sc;
          if (i % 3 !== 0) {
            // Torn yellow banner strip or charred shred
            const col = i % 3 === 1 ? 0xdca222 : 0x1e1612;
            debrisBatch.push(px, py, pz, sz * 2.1, sz * 0.55, sz * 0.8, col);
          } else {
            fireBatch.push(px, py, pz, sz * 0.75, sz * 1.0, sz * 0.75, i % 6 === 0 ? 0xd8ecff : 0xff9a34);
          }
        }
      }
      fireBatch.commit();
      debrisBatch.commit();
      this.group.add(fireBatch.mesh, debrisBatch.mesh);
      this.fxBoxes.push(fireBatch, debrisBatch);

      // Tight local warm key light strictly on the burning yellow flag (short falloff so courtyard floor stays cold blue-gray under lightning!)
      const ltI = spec.fireLightIntensity ?? 12.0;
      const camSide = wrap.localToWorld(V3(wd * 11 * CS, 34 * CS, 1.5));
      const fireLt = new THREE.PointLight(0xffa43c, ltI * 0.65, 6.8, 1.85);
      fireLt.position.set(camSide.x, camSide.y, camSide.z);
      const boltLt = new THREE.PointLight(0xa4c8ff, ltI * 1.25, 24, 1.35);
      boltLt.position.set(bellTopV.x, bellTopV.y + 0.6, bellTopV.z + 1.5);
      this.group.add(fireLt, boltLt);
      this.lights.push(fireLt, boltLt);
    }
    return {
      top: [+bellTopV.x.toFixed(3), +bellTopV.y.toFixed(3), +bellTopV.z.toFixed(3)],
      bellMid: [+bellMidV.x.toFixed(3), +bellMidV.y.toFixed(3), +bellMidV.z.toFixed(3)],
      flagMid: [+flagMidV.x.toFixed(3), +flagMidV.y.toFixed(3), +flagMidV.z.toFixed(3)],
    };
  }

  /** Spawn a real Yellow Turban guard (护法) knocked backward / blown over on the ground (FK only, zero IK). */
  addKnockedGuard(x: number, z: number, yaw: number, kind = 'hj_blade', style: GuardStillPose = 'blownBack') {
    this.ensureMounted();
    const def = ROSTER.find(d => d.id === kind) ?? ROSTER.find(d => d.id === 'hj_blade');
    if (!def) return false;
    const act = new BattleActor(def);
    act.place(V3(x, 0, z), yaw);
    act.update(0.016);
    setActorOcc(act.root, 0);

    const track: CineTrack = style === 'sprawled'
      ? {
        keys: [{
          t: 0,
          pose: {
            bodyPos: [0, -0.58, 0],
            bodyRot: [-1.22, 0.14, 0.24],
            rot: {
              hips: [-0.14, 0, 0.10], spine: [-0.12, 0.10, 0], chest: [-0.10, 0.12, 0], head: [0.22, -0.18, 0.14],
              legL: [0.18, 0, 0.28], shinL: [0.42, 0, 0], legR: [-0.20, 0, -0.22], shinR: [0.58, 0, 0],
              armL: [-0.95, 0.22, 0.62], foreL: [-0.35, 0, 0],
              armR: [-0.82, -0.24, -0.58], foreR: [-0.30, 0, 0],
            },
          },
        }],
      }
      : {
        keys: [{
          t: 0,
          pose: {
            bodyPos: [0, -0.22, 0],
            bodyRot: [-0.68, 0, 0.14],
            rot: {
              hips: [-0.16, -0.10, 0.08], spine: [-0.18, 0.12, 0], chest: [-0.14, 0.10, 0], head: [-0.20, 0.12, 0],
              legL: [-0.52, 0, 0.22], shinL: [0.68, 0, 0], legR: [0.34, 0, -0.20], shinR: [0.40, 0, 0],
              armL: [-1.15, 0.18, 0.56], foreL: [-0.42, 0, 0],
              armR: [-1.05, -0.20, -0.52], foreR: [-0.38, 0, 0],
            },
          },
        }],
      };
    const pose = resolvePoseInput(act, track.keys[0].pose);
    applyCinePoseToActor(act, pose, 1);

    this.group.add(act.root);
    this.extraActors.push(act);
    return true;
  }

  /** Add a persistent camera-facing jagged lightning bolt (supports bent/deflected multi-waypoint paths!). */
  addBolt(spec: StillBoltSpec) {
    this.ensureMounted();
    this.ensureBatches();
    const pts = spec.points.map(p => V3(p[0], p[1], p[2]));
    if (pts.length < 2) return false;

    const seed = spec.seed ?? 777;
    const thick = spec.thickness ?? 0.30;
    const branches = spec.branches ?? 4;
    const coreHex = spec.coreColor ?? 0xffffff;
    const haloHex = spec.haloColor ?? 0x9ab4ff;
    const haloScale = spec.haloScale ?? 4.8;
    const corePow = spec.coreIntensity ?? 1.65;
    const haloPow = spec.haloIntensity ?? 0.72;

    for (let pi = 0; pi < pts.length - 1; pi++) {
      const segs = buildJaggedBoltSegs(pts[pi], pts[pi + 1], seed + pi * 97, pi === 0 ? branches : Math.max(2, Math.floor(branches * 0.75)));
      const tierWidth = (tier: number) =>
        tier === 0 ? 1.15 : tier === 1 ? 0.86 : tier === 2 ? 0.62 : tier === 3 ? 0.38 : 0.20;
      for (const s of segs) {
        const coreW = Math.min(0.22, Math.max(0.014, thick * 0.40 * tierWidth(s.tier)));
        const haloW = coreW * haloScale;
        this.boltSegs.push({
          ax: s.ax, ay: s.ay, az: s.az,
          bx: s.bx, by: s.by, bz: s.bz,
          coreW, haloW, coreHex, haloHex, corePow, haloPow,
        });
      }
    }

    const impact = pts[pts.length - 1];
    // Creeping ground/surface electric arcs radiating from impact (or custom base origin)
    if ((spec.groundArcs ?? 0) > 0) {
      const rng = makeRng(seed ^ 0x4512);
      const nArcs = spec.groundArcs!;
      const reach = spec.groundArcReach ?? 3.8;
      const arcOrigin = spec.groundArcFrom ? V3(...spec.groundArcFrom) : impact;
      for (let i = 0; i < nArcs; i++) {
        const baseA = (i / nArcs) * Math.PI * 2 + (rng() - 0.5) * 0.5;
        let cx = arcOrigin.x, cy = arcOrigin.y, cz = arcOrigin.z;
        const steps = 4;
        for (let k = 0; k < steps; k++) {
          const stepL = (reach / steps) * (0.7 + rng() * 0.6);
          const ang = baseA + (rng() - 0.5) * 0.85;
          const nx = cx + Math.cos(ang) * stepL;
          const ny = Math.max(0.06, cy - (cy - 0.06) * ((k + 1) / steps) + (rng() - 0.5) * 0.18);
          const nz = cz + Math.sin(ang) * stepL;
          const w = Math.max(0.018, thick * 0.14 * (1 - k * 0.18));
          this.boltSegs.push({
            ax: cx, ay: cy, az: cz, bx: nx, by: ny, bz: nz,
            coreW: w, haloW: w * 4.0, coreHex: 0xeef6ff, haloHex, corePow: 1.25, haloPow: 0.55,
          });
          cx = nx; cy = ny; cz = nz;
        }
      }
    }

    // Crisp radial electric sparks at impact
    if ((spec.sparks ?? 0) > 0) {
      const rng = makeRng(seed ^ 0x9931);
      for (let i = 0; i < spec.sparks!; i++) {
        const a = rng() * Math.PI * 2;
        const elev = -0.15 + rng() * 1.15;
        const d = 0.25 + rng() * 2.4;
        const len = 0.18 + rng() * 0.42;
        const sx = impact.x + Math.cos(a) * d;
        const sy = Math.max(0.08, impact.y + elev * d * 0.75);
        const sz = impact.z + Math.sin(a) * d;
        this.boltSegs.push({
          ax: sx, ay: sy, az: sz,
          bx: sx + Math.cos(a) * len, by: sy + elev * len * 0.6, bz: sz + Math.sin(a) * len,
          coreW: 0.022, haloW: 0.08, coreHex: 0xffffff, haloHex, corePow: 1.4, haloPow: 0.5,
        });
      }
    }

    // Optional blinding radial glow sprite at impact (e.g. engulfing Shi Lei's silhouette in Shot D!)
    if (spec.impactGlow) {
      if (!this.glowTex) this.glowTex = makeGlowDiscTex();
      const mat = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: new THREE.Color(spec.impactGlow.color ?? 0xdceaff).multiplyScalar(spec.impactGlow.intensity),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: spec.impactGlow.depthTest ?? true,
        fog: false,
        toneMapped: false,
      });
      const spr = new THREE.Sprite(mat);
      spr.position.set(impact.x, impact.y + (spec.impactGlow.yOffset ?? 0), impact.z);
      spr.scale.set(spec.impactGlow.radius * 2, spec.impactGlow.radius * 2, 1);
      spr.renderOrder = 26;
      registerPostDofLayer(spr);
      this.group.add(spr);
      this.sprites.push(spr);
    }

    // Real PointLight illumination from the lightning!
    const ltI = spec.lightIntensity ?? 22.0;
    if (ltI > 0) {
      const lp = spec.lightPos ?? [impact.x, impact.y + 3.2, impact.z + 1.5];
      const lt = new THREE.PointLight(spec.lightColor ?? 0xc4dcff, ltI, spec.lightDistance ?? 45, 1.2);
      lt.position.set(lp[0], lp[1], lp[2]);
      this.group.add(lt);
      this.lights.push(lt);
    }

    this.rebuildRibbons();
    return true;
  }

  /** Populate visible wind-slanted rain streaks across the camera frustum (rendered in POST_DOF_EMISSIVES so never erased by sky!). */
  setRain(spec: StillRainSpec = {}) {
    this.ensureMounted();
    this.ensureBatches();
    this.rainStreaks.length = 0;

    const rng = makeRng(spec.seed ?? 4207);
    const count = spec.count ?? 420;
    const nearCount = spec.nearCount ?? 64;
    const slantX = spec.slantX ?? -0.28;
    const slantZ = spec.slantZ ?? 0.05;
    const col = spec.color ?? 0x9ab4dc;
    const litCol = spec.litColor ?? 0xeaf4ff;
    const litC = spec.litCenter ? V3(...spec.litCenter) : null;
    const litR = spec.litRadius ?? 12.0;
    const lenMin = spec.lengthMin ?? 1.25;
    const lenMax = spec.lengthMax ?? 2.65;
    const baseW = spec.width ?? 0.022;

    const te = worldCamera.matrixWorld.elements;
    const camRight = V3(te[0], te[1], te[2]).normalize();
    const camUp = V3(te[4], te[5], te[6]).normalize();
    const camFwd = V3(-te[8], -te[9], -te[10]).normalize();
    const camP = worldCamera.position;
    const tanH = Math.tan(THREE.MathUtils.degToRad(worldCamera.fov * 0.5));
    const aspect = worldCamera.aspect || (1920 / 1080);

    const emitOne = (near: boolean) => {
      const dist = near ? (2.2 + rng() * 4.5) : (6.0 + rng() * (spec.radius ?? 34.0));
      const hSpan = dist * tanH * 1.35;
      const wSpan = hSpan * aspect * 1.15;
      const rx = (rng() * 2 - 1) * wSpan;
      const ry = (rng() * 2 - 1) * hSpan;
      const px = camP.x + camFwd.x * dist + camRight.x * rx + camUp.x * ry;
      const py = camP.y + camFwd.y * dist + camRight.y * rx + camUp.y * ry;
      const pz = camP.z + camFwd.z * dist + camRight.z * rx + camUp.z * ry;

      const len = (near ? 0.65 : 1.0) * (lenMin + rng() * (lenMax - lenMin)) * (0.65 + dist * 0.032);
      const dx = slantX * len;
      const dy = -len;
      const dz = slantZ * len;
      const w = (near ? baseW * 1.9 : baseW) * (0.55 + dist * 0.028);

      let litK = 0;
      if (litC) {
        const dLit = Math.hypot(px - litC.x, (py - litC.y) * 0.55, pz - litC.z);
        litK = Math.max(0, 1 - dLit / litR);
      }
      const c = new THREE.Color(col).lerp(new THREE.Color(litCol), litK * 0.85).getHex();
      const pow = (near ? (spec.nearOpacity ?? 0.42) : (spec.opacity ?? 0.46)) * (0.55 + 0.45 * rng() + litK * 1.15);
      this.rainStreaks.push({ x: px, y: py, z: pz, dx, dy, dz, w, col: c, pow, near });
    };

    for (let i = 0; i < count; i++) emitOne(false);
    for (let i = 0; i < nearCount; i++) emitOne(true);

    if (this.rainFar) (this.rainFar.mesh.material as THREE.MeshBasicMaterial).opacity = spec.opacity ?? 0.52;
    if (this.rainNear) (this.rainNear.mesh.material as THREE.MeshBasicMaterial).opacity = spec.nearOpacity ?? 0.36;
    this.rebuildRibbons();
    return true;
  }

  /** Add low rolling storm-cloud mist shrouds hugging the Phase-2 cliff rim & floor so tiles/square edges disappear into storm mist! */
  addCliffCloudVeil(spec: StillCloudVeilSpec) {
    this.ensureMounted();
    if (!this.cloudTex) this.cloudTex = makeSoftCloudTex();
    const rng = makeRng(spec.seed ?? 3301);
    const layers = spec.layers ?? 18;
    const [cx, , cz] = spec.center;
    const col = spec.color ?? 0x2c384a;
    const op = spec.opacity ?? 0.52;

    for (let i = 0; i < layers; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.cloudTex,
        color: col,
        transparent: true,
        opacity: op * (0.65 + 0.55 * rng()),
        depthWrite: false,
        fog: true,
      });
      const spr = new THREE.Sprite(mat);
      spr.position.set(
        cx + (rng() - 0.5) * spec.width,
        spec.y + (rng() - 0.35) * 1.4,
        cz + (rng() - 0.5) * spec.depth,
      );
      const sx = 8.0 + rng() * 14.0;
      const sy = 2.4 + rng() * 3.8;
      spr.scale.set(sx, sy, 1);
      spr.renderOrder = 16;
      this.group.add(spr);
      this.sprites.push(spr);
    }
    return true;
  }

  clear() {
    this.active = false;
    this.cleanUiLocked = false;
    this.hideMinionsLocked = false;
    this.heroLock = null;
    this.bossLock = null;
    this.bossHalberdLock = null;
    const h = this.host.hero();
    if (h) h.scriptPose = null;
    const b = this.host.boss();
    if (b?.a.bones.weapon) b.a.bones.weapon.scale.setScalar(1);
    for (const o of this.bossHalberdOverlays) o.parent?.remove(o);
    this.bossHalberdOverlays.length = 0;
    for (const o of this.heroBlindfoldOverlays) o.parent?.remove(o);
    this.heroBlindfoldOverlays.length = 0;

    this.boltSegs.length = 0;
    this.rainStreaks.length = 0;
    this.ringSegs.length = 0;

    if (this.boltHalo) { unregisterPostDofLayer(this.boltHalo.mesh); this.boltHalo.dispose(); this.boltHalo = null; }
    if (this.boltCore) { unregisterPostDofLayer(this.boltCore.mesh); this.boltCore.dispose(); this.boltCore = null; }
    if (this.rainFar) { unregisterPostDofLayer(this.rainFar.mesh); this.rainFar.dispose(); this.rainFar = null; }
    if (this.rainNear) { unregisterPostDofLayer(this.rainNear.mesh); this.rainNear.dispose(); this.rainNear = null; }
    if (this.ringHalo) { unregisterPostDofLayer(this.ringHalo.mesh); this.ringHalo.dispose(); this.ringHalo = null; }
    if (this.ringCore) { unregisterPostDofLayer(this.ringCore.mesh); this.ringCore.dispose(); this.ringCore = null; }
    for (const bx of this.fxBoxes) bx.dispose();
    this.fxBoxes.length = 0;
    for (const lt of this.lights) lt.parent?.remove(lt);
    this.lights.length = 0;
    for (const sp of this.sprites) {
      unregisterPostDofLayer(sp);
      sp.parent?.remove(sp);
      (sp.material as THREE.Material).dispose();
    }
    this.sprites.length = 0;
    for (const a of this.extraActors) a.dispose();
    this.extraActors.length = 0;
    for (const o of this.extraObjects) o.parent?.remove(o);
    this.extraObjects.length = 0;
    for (const [lt, orig] of this.savedLights) lt.intensity = orig;
    this.savedLights.clear();
    for (const o of this.savedHidden) o.visible = true;
    this.savedHidden.length = 0;
    const root = this.host.stageRoot();
    if (root) {
      root.traverse(o => {
        if ((o as THREE.Mesh).isMesh && o.userData.__stillOrigCol) {
          const mats = Array.isArray((o as THREE.Mesh).material) ? (o as THREE.Mesh).material as THREE.Material[] : [(o as THREE.Mesh).material as THREE.Material];
          for (const mat of mats) {
            if ((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) {
              (mat as THREE.MeshBasicMaterial).color.copy(o.userData.__stillOrigCol);
            }
          }
          delete o.userData.__stillOrigCol;
        }
      });
    }
    setActorCelOverride(null);
    this.group.parent?.remove(this.group);
    return true;
  }
}
