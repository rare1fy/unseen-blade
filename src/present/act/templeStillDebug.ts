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
        bodyRot: [0.22, 0, -0.18],
        ground: { hipDrop: 0.34, hipZ: 0.08, footLZ: 0.44, footRZ: -0.40, splayL: 0.18, splayR: -0.18 },
        rot: {
          hips: [0.18, -0.30, -0.06], spine: [0.26, 0.22, -0.06], chest: [0.18, 0.20, -0.04], head: [-0.16, -0.26, 0.08],
          armR: [0.20, 0.26, -0.18], foreR: [-0.90, 0, 0],
          armL: [0.34, 0.22, 0.40], foreL: [-0.72, 0, 0],
        },
        bladeAim: [-0.28, 2.38, -1.18],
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
          hips: [-0.06, 0.10, 0], spine: [-0.16, 0.08, 0], chest: [-0.12, 0.06, 0], head: [-0.22, -0.06, 0],
          legL: [-0.22, 0, 0.14], shinL: [0.26, 0, 0], legR: [0.18, 0, -0.14], shinR: [0.20, 0, 0],
          armR: [-2.72, 0.06, -0.16], foreR: [-0.14, 0, 0],
          armL: [-0.62, 0.18, 0.44], foreL: [-0.42, 0, 0],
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

  /** Spawn a real Yellow Turban Thunder Flag (雷旗) with a copper bell on top, optional fire & blast explosion! */
  addThunderFlag(spec: StillFlagSpec) {
    this.ensureMounted();
    const def = ROSTER.find(d => d.id === 'totem_flag');
    const wrap = new THREE.Group();
    wrap.name = 'stillThunderFlag';
    wrap.position.set(spec.x, 0, spec.z);
    wrap.rotation.set(spec.tiltX ?? 0, spec.yaw ?? 0, spec.tiltZ ?? 0);

    if (def) {
      const act = new BattleActor(def);
      act.place(V3(0, 0, 0), 0);
      act.update(0.016);
      setActorOcc(act.root, 0);
      wrap.add(act.root);
      this.extraActors.push(act);
    }

    // Add an unmistakable voxel bronze bell (铜铃) at the top of the flag pole!
    if (spec.bellOnTop !== false) {
      const w = new VoxWorld(0.075, true);
      const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
        w.box(x0, y0, z0, x1, y1, z1, col, glow);
      };
      // Hanging bronze bell dome + golden rim + lightning glow highlight
      B(-3, 0, -3, 3, 2, 3, 0xd4a444, 1);
      B(-2, 2, -2, 2, 6, 2, 0x4b5c42, 0);
      B(-1, 6, -1, 1, 8, 1, 0xe8c462, 1);
      for (const m of w.build({ glow: 1.35 })) {
        m.position.set(0, 2.38, 0);
        m.userData.noBatch = true;
        wrap.add(m);
      }
      w.cells.clear();
    }

    this.group.add(wrap);
    this.extraObjects.push(wrap);

    if (spec.burning || spec.exploding) {
      const rng = makeRng(Math.round((spec.x * 73 + spec.z * 31) * 100) + 911);
      const fireBatch = new VoxelBoxBatch(180, {
        name: 'stillFlagFire', emissive: true, shade: false, toneMapped: true, renderOrder: 18,
      });
      (fireBatch.mesh.material as THREE.MeshBasicMaterial).color.setRGB(1.45, 0.92, 0.42);
      const debrisBatch = new VoxelBoxBatch(140, {
        name: 'stillFlagDebris', emissive: false, shade: true, toneMapped: true, renderOrder: 16,
      });

      // Crisp voxel flame tongues licking up the banner edges & top bell without hiding the flag silhouette!
      const flameCount = spec.exploding ? 24 : 16;
      for (let i = 0; i < flameCount; i++) {
        const u = i / flameCount;
        const ang = rng() * Math.PI * 2;
        const r = (spec.exploding ? 0.25 + rng() * 0.72 : 0.18 + rng() * 0.42) * (0.65 + 0.4 * u);
        const fy = 1.25 + rng() * (spec.exploding ? 2.15 : 1.55);
        const sz = (0.04 + rng() * 0.075) * (1.1 - u * 0.35);
        const hot = rng();
        const col = hot < 0.22 ? 0xffe494 : hot < 0.65 ? 0xff7e22 : 0xb82e0e;
        fireBatch.push(spec.x + Math.cos(ang) * r, fy, spec.z + Math.sin(ang) * r, sz, sz * (1.7 + rng() * 1.6), sz, col);
      }
      // Flying amber blast embers + charred/yellow cloth shreds & wooden splinters exploding radially from top bell!
      if (spec.exploding) {
        for (let i = 0; i < 48; i++) {
          const ang = rng() * Math.PI * 2;
          const dist = 1.15 + rng() * 4.4;
          const fy = 0.85 + rng() * 3.8;
          const sz = 0.032 + rng() * 0.068;
          const isChar = i % 2 === 0;
          if (isChar) {
            debrisBatch.push(spec.x + Math.cos(ang) * dist, fy, spec.z + Math.sin(ang) * dist, sz * 1.8, sz * 0.7, sz * 0.9, i % 4 === 0 ? 0x201814 : 0xc49028);
          } else {
            fireBatch.push(spec.x + Math.cos(ang) * dist, fy, spec.z + Math.sin(ang) * dist, sz * 0.85, sz * 1.15, sz * 0.85, i % 4 === 0 ? 0xd8ecff : 0xff9428);
          }
        }
      }
      fireBatch.commit();
      debrisBatch.commit();
      this.group.add(fireBatch.mesh, debrisBatch.mesh);
      this.fxBoxes.push(fireBatch, debrisBatch);

      const ltI = spec.fireLightIntensity ?? 12.0;
      const fireLt = new THREE.PointLight(0xff8e38, ltI * 0.58, 15, 1.45);
      fireLt.position.set(spec.x, 1.9, spec.z + 1.0);
      const boltLt = new THREE.PointLight(0xb8d4ff, ltI, 22, 1.35);
      boltLt.position.set(spec.x, 3.1, spec.z + 1.2);
      this.group.add(fireLt, boltLt);
      this.lights.push(fireLt, boltLt);
    }
    return { top: [spec.x, 2.75, spec.z] };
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
    // Creeping ground/surface electric arcs radiating from impact
    if ((spec.groundArcs ?? 0) > 0) {
      const rng = makeRng(seed ^ 0x4512);
      const nArcs = spec.groundArcs!;
      const reach = spec.groundArcReach ?? 3.8;
      for (let i = 0; i < nArcs; i++) {
        const baseA = (i / nArcs) * Math.PI * 2 + (rng() - 0.5) * 0.5;
        let cx = impact.x, cy = impact.y, cz = impact.z;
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
    const h = this.host.hero();
    if (h) h.scriptPose = null;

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
