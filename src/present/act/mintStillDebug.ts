// Debug-only staging helper for Task 5 #2 Luoyang Mint (阎虎 · 铸钱场) mood keyframe stills.
// Strictly invoked via `window.__dh.mintStill` during offline screenshot captures;
// NEVER executed during normal gameplay and mutates zero gameplay rules/numbers.
import * as THREE from 'three';
import { scene as worldScene, camera as worldCamera, V3, onUpdate } from '../engine/world';
import { shot } from '../director';
import { setActorCelOverride, type ActorCelOverride } from '../look/actorFace';
import { setActorOcc } from '../look/occlude';
import { registerPostDofLayer, unregisterPostDofLayer, CINE_LENS } from '../look/cineLens';
import { GRADE } from '../look/post';
import { UI3D } from '../look/pixel';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import type { Rect } from '../asm/types';
import { BattleActor } from '../bestiary/battle';
import { resetPose } from '../actors/rig';
import { setPopsVisible } from '../v2/pix';
import { LightningRibbonBatch, VoxelBoxBatch, DriftingBrickBatch } from './elementFx';
import { updateMintVistaAtmos } from '../asm/luoyang/mint_vista';
import type { MintSkySystem } from '../look/mintSky';

export type MintHeroStillPose = 'stand' | 'slash' | 'dodge' | 'vault';
export type MintBossStillPose = 'stand' | 'sweep' | 'roarStomp' | 'chop' | 'shattered' | 'enraged';
export type SlabBatchState = 'intact' | 'telegraph' | 'sinking' | 'sunk';
export type ChainStillState = 'cool' | 'hot' | 'snapped';

export interface MintStillHost {
  hideUi: () => void;
  setCam: (pos: [number, number, number], look: [number, number, number], fov: number) => void;
  hero: () => { pos: THREE.Vector3; a: BattleActor; scriptPose?: (() => void) | null } | null;
  boss: () => { pos: THREE.Vector3; a: BattleActor; yaw: number; st: string; t: number } | null;
  foes: () => Array<{ kind: string; a: BattleActor; st: string }>;
  stageRoot: () => THREE.Object3D | null;
  collapsibleRects: () => Rect[];
  setCopperState: (rise: number, crack: number) => void;
  flareCopper: (strength?: number) => void;
  mintSky: () => MintSkySystem | null;
  hideBreakables?: (hidden: boolean) => void;
  clearFoeTeles?: () => void;
  hideBossIntroStage?: () => void;
}

interface RingSeg {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  w: number; col: number; haloCol: number; pow: number;
}

function makeSeedRng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function makeGlowTex(): THREE.CanvasTexture {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const g = cv.getContext('2d')!;
  const grad = g.createRadialGradient(S * 0.5, S * 0.5, 0, S * 0.5, S * 0.5, S * 0.5);
  grad.addColorStop(0.00, 'rgba(255, 250, 224, 1.00)');
  grad.addColorStop(0.20, 'rgba(255, 198, 92, 0.88)');
  grad.addColorStop(0.46, 'rgba(255, 112, 26, 0.44)');
  grad.addColorStop(0.76, 'rgba(220, 62, 12, 0.12)');
  grad.addColorStop(1.00, 'rgba(180, 32, 6, 0.00)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildVox(w: VoxWorld, glow = 1.35, castShadow = true): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow })) {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

const rot = (o: THREE.Object3D | undefined, x = 0, y = 0, z = 0) => { if (o) o.rotation.set(x, y, z); };
const mov = (o: THREE.Object3D | undefined, x = 0, y = 0, z = 0) => {
  if (o) o.position.set(o.position.x + x, o.position.y + y, o.position.z + z);
};

function poseHeroStill(a: BattleActor, pose: MintHeroStillPose) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  if (pose === 'stand') {
    mov(b.hips, 0, -0.05, 0);
    rot(b.spine, 0.10, -0.18, 0);
    rot(b.chest, 0.06, 0.12, 0);
    rot(b.head, -0.04, 0.08, 0);
    rot(b.legL, -0.28, 0.10, 0.06); rot(b.shinL, 0.36); rot(b.footL, -0.08);
    rot(b.legR, 0.22, -0.12, -0.06); rot(b.shinR, 0.24); rot(b.footR, -0.06);
    rot(b.armR, -0.45, -0.35, -0.38); rot(b.foreR, -0.68, 0, 0);
    rot(b.armL, -0.24, 0.28, 0.28); rot(b.foreL, -0.62, 0, 0);
    return;
  }
  if (pose === 'slash') {
    mov(b.hips, 0, -0.14, 0.10);
    rot(b.spine, 0.24, 0.42, -0.08);
    rot(b.chest, 0.14, 0.36, -0.06);
    rot(b.head, -0.14, -0.48, 0);
    rot(b.legL, -0.62, 0.14, 0.10); rot(b.shinL, 0.78); rot(b.footL, -0.16);
    rot(b.legR, 0.48, -0.18, -0.10); rot(b.shinR, 0.32); rot(b.footR, -0.12);
    rot(b.armR, -1.28, 0.46, -0.42); rot(b.foreR, -0.42, 0, 0);
    rot(b.armL, 0.46, 0.24, 0.44); rot(b.foreL, -0.58, 0, 0);
    return;
  }
  if (pose === 'dodge') {
    // Low wuxia sidestep dash (scarlet blindfold tail & blade sweeping dynamically!)
    mov(b.hips, 0, -0.26, 0.12);
    a.body.rotation.set(0.24, 0, -0.22);
    rot(b.spine, 0.34, -0.32, 0.12);
    rot(b.chest, 0.18, -0.22, 0.08);
    rot(b.head, -0.28, 0.46, 0.12);
    rot(b.legL, -0.96, 0.20, 0.14); rot(b.shinL, 1.18); rot(b.footL, -0.22);
    rot(b.legR, 0.68, -0.14, -0.12); rot(b.shinR, 0.42); rot(b.footR, -0.16);
    rot(b.armR, 0.48, -0.28, -0.56); rot(b.foreR, -0.44, 0, 0);
    rot(b.armL, -0.82, 0.22, 0.32); rot(b.foreL, -0.78, 0, 0);
    return;
  }
  // vault: crouched spring-off / dramatic mid-landing brace on stone island
  mov(b.hips, 0, -0.20, 0.08);
  a.body.rotation.set(0.16, 0, 0.10);
  rot(b.spine, 0.28, 0.22, -0.06);
  rot(b.chest, 0.14, 0.18, -0.04);
  rot(b.head, -0.18, -0.24, 0);
  rot(b.legL, -0.84, 0.16, 0.12); rot(b.shinL, 1.05); rot(b.footL, -0.20);
  rot(b.legR, 0.56, -0.14, -0.10); rot(b.shinR, 0.48); rot(b.footR, -0.14);
  rot(b.armR, -0.95, 0.22, -0.48); rot(b.foreR, -0.52, 0, 0);
  rot(b.armL, 0.34, 0.24, 0.56); rot(b.foreL, -0.46, 0, 0);
}

function poseBossStill(a: BattleActor, pose: MintBossStillPose, armored: boolean) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  for (const n of ['armorChest', 'armorShL', 'armorShR', 'armorSkirt']) {
    if (b[n]) b[n].visible = armored;
  }
  if (b.trough) b.trough.visible = false;
  if (b.weapon) b.weapon.visible = true;

  if (pose === 'stand') {
    mov(b.hips, 0, -0.06, 0);
    rot(b.spine, 0.08, -0.14, 0);
    rot(b.chest, 0.04, 0.10, 0);
    rot(b.legL, -0.22, 0.14, 0.08); rot(b.shinL, 0.28);
    rot(b.legR, 0.18, -0.14, -0.08); rot(b.shinR, 0.22);
    rot(b.armR, -0.58, -0.24, -0.28); rot(b.foreR, -0.78, 0, 0);
    rot(b.armL, -0.32, 0.22, 0.28); rot(b.foreL, -0.62, 0, 0);
    return;
  }
  if (pose === 'sweep') {
    // Heavy armored stance bracing right as Liu Bai's slash bounces sparks off his chest plate!
    mov(b.hips, 0, -0.10, 0);
    rot(b.spine, 0.12, -0.34, -0.06);
    rot(b.chest, 0.08, -0.26, -0.04);
    rot(b.head, 0.06, 0.42, 0);
    rot(b.legL, -0.38, 0.16, 0.10); rot(b.shinL, 0.44);
    rot(b.legR, 0.32, -0.18, -0.10); rot(b.shinR, 0.34);
    rot(b.armR, -1.05, -0.58, -0.45); rot(b.foreR, -0.62, 0, 0);
    rot(b.armL, -0.64, 0.22, 0.38); rot(b.foreL, -0.72, 0, 0);
    return;
  }
  if (pose === 'roarStomp') {
    // Phase shift stomp & furnace roar!
    mov(b.hips, 0, -0.14, 0);
    rot(b.spine, -0.16, 0.08, 0);
    rot(b.chest, -0.14, 0.04, 0);
    rot(b.head, -0.28, 0, 0);
    rot(b.legL, -0.68, 0.22, 0.14); rot(b.shinL, 0.86); rot(b.footL, -0.18);
    rot(b.legR, 0.34, -0.20, -0.12); rot(b.shinR, 0.38); rot(b.footR, -0.08);
    rot(b.armR, -1.62, -0.34, -0.64); rot(b.foreR, -0.46, 0, 0);
    rot(b.armL, -1.35, 0.44, 0.62); rot(b.foreL, -0.58, 0, 0);
    return;
  }
  if (pose === 'chop') {
    // Brutal vertical overhead axeChop cleaving straight down through the glowing iron chain!
    mov(b.hips, 0, -0.18, 0.16);
    rot(b.spine, 0.46, 0.10, 0);
    rot(b.chest, 0.26, 0.06, 0);
    rot(b.head, -0.22, 0, 0);
    rot(b.legL, -0.64, 0.16, 0.10); rot(b.shinL, 0.78); rot(b.footL, -0.14);
    rot(b.legR, 0.56, -0.16, -0.10); rot(b.shinR, 0.38); rot(b.footR, -0.14);
    rot(b.armR, -0.92, -0.14, -0.14); rot(b.foreR, -0.26, 0, 0);
    rot(b.armL, -0.88, 0.24, 0.16); rot(b.foreL, -0.38, 0, 0);
    return;
  }
  if (pose === 'shattered') {
    // Smashed backward by the Giant Bronze Head — armor shattered off into flying red-hot plates!
    mov(b.hips, 0, -0.18, -0.14);
    a.body.rotation.set(-0.34, 0.16, -0.14);
    rot(b.spine, -0.24, 0.18, -0.10);
    rot(b.chest, -0.18, 0.14, -0.06);
    rot(b.head, -0.36, -0.18, 0.12);
    rot(b.legL, -0.48, 0.22, 0.16); rot(b.shinL, 0.72); rot(b.footL, 0.12);
    rot(b.legR, 0.26, -0.24, -0.14); rot(b.shinR, 0.46); rot(b.footR, 0.10);
    rot(b.armR, -1.24, -0.48, -0.82); rot(b.foreR, -0.45, 0, 0);
    rot(b.armL, -1.16, 0.46, 0.78); rot(b.foreL, -0.52, 0, 0);
    return;
  }
  // enraged: bare-chested Phase-3 ferocious low forward axe swing on shrinking stone island!
  mov(b.hips, 0, -0.16, 0.12);
  rot(b.spine, 0.28, 0.38, -0.08);
  rot(b.chest, 0.16, 0.32, -0.06);
  rot(b.head, -0.16, -0.42, 0);
  rot(b.legL, -0.62, 0.18, 0.10); rot(b.shinL, 0.74); rot(b.footL, -0.12);
  rot(b.legR, 0.48, -0.18, -0.10); rot(b.shinR, 0.36); rot(b.footR, -0.10);
  rot(b.armR, -1.32, 0.44, -0.48); rot(b.foreR, -0.38, 0, 0);
  rot(b.armL, -0.68, 0.32, 0.42); rot(b.foreL, -0.78, 0, 0);
}

/** Determine which of 4 sink batches a collapsible cell belongs to (north -> south progressive shrink!). */
function slabBatchOf(cx: number, cz: number): 0 | 1 | 2 | 3 {
  if (cz < -4.8) return 0; // Batch 0: North-most row 6 (sinks at 66% shift!)
  if (cz < -0.9) return 1; // Batch 1: North-mid rows 7..8 (sinks early Phase 2!)
  if (cz < 4.9) return 2;  // Batch 2: South-mid rows 10..11 (sinks mid Phase 2!)
  return 3;                // Batch 3: South rim rows 12..13 (sinks late Phase 2!)
}

export class MintStillStage {
  private group = new THREE.Group();
  private active = false;
  private hooked = false;
  private cleanUiLocked = false;

  private ringHalo: LightningRibbonBatch | null = null;
  private ringCore: LightningRibbonBatch | null = null;
  private ringSegs: RingSeg[] = [];
  private fxBoxes: Array<{ mesh: THREE.Object3D; dispose: () => void }> = [];
  private lights: THREE.Light[] = [];
  private sprites: THREE.Sprite[] = [];
  private extraObjects: THREE.Object3D[] = [];
  private glowTex: THREE.CanvasTexture | null = null;

  private savedLights = new Map<THREE.Light, number>();
  private savedHidden: THREE.Object3D[] = [];
  private savedHeadTf: { pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3 } | null = null;

  private heroLock: { x: number; y: number; z: number; yaw: number; pose: MintHeroStillPose } | null = null;
  private bossLock: { x: number; y: number; z: number; yaw: number; pose: MintBossStillPose; armored: boolean } | null = null;
  private fallbackBoss: BattleActor | null = null;

  constructor(private host: MintStillHost) {
    this.group.name = 'mintStillDebugStage';
  }

  private ensureMounted() {
    if (!this.group.parent) worldScene.add(this.group);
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
    if (!this.ringHalo) {
      this.ringHalo = new LightningRibbonBatch(900, {
        name: 'mintStillRingHalo', additive: true, useGlowTex: true, opacity: 0.56, renderOrder: 21,
      });
      this.ringCore = new LightningRibbonBatch(900, {
        name: 'mintStillRingCore', additive: true, useGlowTex: false, opacity: 0.90, renderOrder: 22,
      });
      this.ringHalo.mesh.userData.cineHdrBoost = [1.25, 1.05, 0.85];
      this.ringCore.mesh.userData.cineHdrBoost = [1.65, 1.48, 1.25];
      registerPostDofLayer(this.ringHalo.mesh);
      registerPostDofLayer(this.ringCore.mesh);
      this.group.add(this.ringHalo.mesh, this.ringCore.mesh);
    }
    if (!this.glowTex) this.glowTex = makeGlowTex();
  }

  private rebuildRings() {
    if (!this.ringHalo || !this.ringCore) return;
    this.ringHalo.reset();
    this.ringCore.reset();
    for (const s of this.ringSegs) {
      this.ringHalo.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, s.w * 3.6, s.w * 3.6, s.haloCol, s.pow * 0.52);
      this.ringCore.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, s.w, s.w, s.col, s.pow);
    }
    this.ringHalo.commit();
    this.ringCore.commit();
  }

  private findInStage(name: string): THREE.Object3D | null {
    const r = this.host.stageRoot();
    if (!r) return null;
    let found: THREE.Object3D | null = null;
    r.traverse(o => { if (!found && o.name === name) found = o; });
    return found;
  }

  private tick() {
    if (this.cleanUiLocked) {
      this.host.hideUi();
      this.host.clearFoeTeles?.();
      this.host.hideBossIntroStage?.();
      GRADE.flash = 0;
      GRADE.impact = 0;
      if (UI3D.layer) UI3D.layer.on = false;
      setPopsVisible(false);
    }
    for (const f of this.host.foes()) {
      if (f.kind !== 'ly_boss') f.a.root.visible = false;
    }
    const h = this.host.hero();
    if (h) {
      setActorOcc(h.a.root, 0);
      if (this.heroLock) {
        const hl = this.heroLock;
        h.pos.set(hl.x, hl.y, hl.z);
        h.a.yaw = hl.yaw;
        h.a.home.set(hl.x, hl.y, hl.z);
        h.a.root.position.set(hl.x, hl.y, hl.z);
        h.a.root.rotation.y = hl.yaw;
        h.scriptPose = () => {
          h.a.root.position.set(hl.x, hl.y, hl.z);
          h.a.root.rotation.y = hl.yaw;
          poseHeroStill(h.a, hl.pose);
          h.a.root.updateMatrixWorld(true);
        };
        h.scriptPose();
      }
    }
    const b = this.host.boss();
    const bossActor = b?.a ?? this.fallbackBoss;
    if (this.bossLock) {
      const bl = this.bossLock;
      let ba = bossActor;
      if (!ba) {
        ba = new BattleActor('ly_boss');
        ba.root.name = 'mintStillFallbackBoss';
        this.group.add(ba.root);
        this.fallbackBoss = ba;
      }
      if (b) {
        b.pos.set(bl.x, bl.y, bl.z);
        b.yaw = bl.yaw;
        b.st = 'idle';
        b.t = 99;
      }
      setActorOcc(ba.root, 0);
      ba.root.visible = true;
      ba.yaw = bl.yaw;
      ba.home.set(bl.x, bl.y, bl.z);
      ba.off.set(0, 0, 0);
      ba.root.position.set(bl.x, bl.y, bl.z);
      ba.root.rotation.y = bl.yaw;
      poseBossStill(ba, bl.pose, bl.armored);
      ba.root.updateMatrixWorld(true);
    }
  }

  enterClean() {
    this.ensureMounted();
    this.ensureBatches();
    this.cleanUiLocked = true;
    this.host.hideUi();
    this.host.hideBossIntroStage?.();
    this.host.hideBreakables?.(true);
    if (UI3D.layer) UI3D.layer.on = false;
    setPopsVisible(false);
    // Hide default slab batches, live anchor chains & cradle so debug stills can pose progressive batches cleanly!
    for (const nm of ['mintFloorStatic', 'mintIronChains', 'mintAnchorChains', 'mintSmelterCradle', 'mintSlabBatch_0', 'mintSlabBatch_1', 'mintSlabBatch_2', 'mintSlabBatch_3']) {
      const o = this.findInStage(nm);
      if (o && o.visible) {
        o.visible = false;
        this.savedHidden.push(o);
      }
    }
    this.tick();
    return true;
  }

  clearProps() {
    this.ringSegs = [];
    this.rebuildRings();
    for (const b of this.fxBoxes) {
      b.mesh.parent?.remove(b.mesh);
      b.dispose();
    }
    this.fxBoxes = [];
    for (const lt of this.lights) lt.parent?.remove(lt);
    this.lights = [];
    for (const s of this.sprites) {
      unregisterPostDofLayer(s);
      s.parent?.remove(s);
      (s.material as THREE.SpriteMaterial).dispose();
    }
    this.sprites = [];
    for (const o of this.extraObjects) {
      o.parent?.remove(o);
      o.traverse(n => {
        if (n instanceof THREE.Mesh) {
          n.geometry?.dispose();
          if (Array.isArray(n.material)) n.material.forEach(m => m.dispose());
          else n.material?.dispose();
        }
      });
    }
    this.extraObjects = [];
    return true;
  }

  setCam(pos: [number, number, number], look: [number, number, number], fov = 48) {
    this.ensureMounted();
    this.host.setCam(pos, look, fov);
    worldCamera.position.set(pos[0], pos[1], pos[2]);
    worldCamera.fov = fov;
    worldCamera.lookAt(look[0], look[1], look[2]);
    worldCamera.updateProjectionMatrix();
    worldCamera.updateMatrixWorld(true);
    shot('act', () => ({ base: V3(pos[0], pos[1], pos[2]), look: V3(look[0], look[1], look[2]), fov }), { cut: true, speed: 60 });
    this.rebuildRings();
    return true;
  }

  setMood(opts: {
    copperRise?: number; copperCrack?: number;
    skyHeat?: number; copperGlow?: number; fireSurge?: number;
    sat?: number; vig?: number; exposure?: number;
    halation?: number; anamorphic?: number; grain?: number; vignette?: number;
  }) {
    this.host.setCopperState(opts.copperRise ?? 0.35, opts.copperCrack ?? 0.5);
    if ((opts.copperGlow ?? 0) > 0.7) this.host.flareCopper(opts.copperGlow ?? 0.9);
    const sky = this.host.mintSky();
    if (sky) {
      sky.cfg.copperGlow = opts.copperGlow ?? 0.65;
      sky.cfg.nanggongSurge = opts.fireSurge ?? 0.55;
      sky.cfg.gradeHeat = opts.skyHeat ?? 0.45;
      sky.update(0.016);
    }
    updateMintVistaAtmos(worldCamera.position, opts.copperGlow ?? 0.65, opts.fireSurge ?? 0.55);
    GRADE.sat = opts.sat ?? 0.88;
    GRADE.vig = opts.vig ?? 0.62;
    CINE_LENS.apply({
      enabled: true,
      aperture: 0,
      halation: opts.halation ?? 0.36,
      anamorphic: opts.anamorphic ?? 0.14,
      grain: opts.grain ?? 0.08,
      vignette: opts.vignette ?? 0.26,
      letterbox: 0,
      exposure: opts.exposure ?? 0.96,
    });
    return true;
  }

  dimLights(opts: { point?: number; amb?: number; dir?: number }) {
    this.ensureMounted();
    const kPt = opts.point ?? 1;
    const kAmb = opts.amb ?? 1;
    const kDir = opts.dir ?? 1;
    const own = new Set(this.lights);
    worldScene.traverse(o => {
      if (!(o as THREE.Light).isLight) return;
      const lt = o as THREE.Light;
      if (own.has(lt)) return;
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

  setCel(override: ActorCelOverride | null) {
    setActorCelOverride(override);
    return true;
  }

  placeHero(x: number, y: number, z: number, yaw: number, pose: MintHeroStillPose = 'stand') {
    this.ensureMounted();
    this.heroLock = { x, y, z, yaw, pose };
    this.tick();
    return true;
  }

  placeBoss(x: number, y: number, z: number, yaw: number, pose: MintBossStillPose = 'stand', armored = true) {
    this.ensureMounted();
    this.bossLock = { x, y, z, yaw, pose, armored };
    this.tick();
    return true;
  }

  addPointLight(x: number, y: number, z: number, color: number, intensity: number, dist = 18) {
    this.ensureMounted();
    const lt = new THREE.PointLight(color, intensity, dist, 1.35);
    lt.position.set(x, y, z);
    this.group.add(lt);
    this.lights.push(lt);
    return true;
  }

  addGlowSprite(x: number, y: number, z: number, radius: number, color = 0xffa638, opacity = 0.55) {
    this.ensureMounted();
    this.ensureBatches();
    const mat = new THREE.SpriteMaterial({
      map: this.glowTex,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.set(radius * 2, radius * 2, 1);
    sp.renderOrder = 18;
    this.group.add(sp);
    this.sprites.push(sp);
    return true;
  }

  addSoundRings(center: [number, number, number], radii: number[], color = 0xffe4b8, haloColor = 0xff8c28, width = 0.024, intensity = 1.05) {
    this.ensureMounted();
    this.ensureBatches();
    const [cx, cy, cz] = center;
    const count = radii.length;
    for (let ri = 0; ri < count; ri++) {
      const r = radii[ri];
      const fade = Math.max(0.28, 1.0 - (ri / Math.max(1, count)) * 0.58);
      const segN = Math.max(24, Math.min(48, Math.round(r * 7)));
      for (let k = 0; k < segN; k++) {
        const a0 = (k / segN) * Math.PI * 2;
        const a1 = ((k + 1) / segN) * Math.PI * 2;
        this.ringSegs.push({
          ax: cx + Math.cos(a0) * r, ay: cy, az: cz + Math.sin(a0) * r,
          bx: cx + Math.cos(a1) * r, by: cy, bz: cz + Math.sin(a1) * r,
          w: width * (0.75 + 0.35 * fade),
          col: color,
          haloCol: haloColor,
          pow: intensity * fade,
        });
      }
    }
    this.rebuildRings();
    return true;
  }

  /** Position the real Phase-1 sculpted Giant Bronze Head (mintColossusHead) & optional smelter stone ramp cradle. */
  setColossusHead(opts: {
    pos: [number, number, number];
    rot: [number, number, number];
    scale?: number;
    withCradleRamp?: boolean;
    submergedGlow?: boolean;
  }) {
    this.ensureMounted();
    const head = this.findInStage('mintColossusHead');
    if (head) {
      if (!this.savedHeadTf) {
        this.savedHeadTf = { pos: head.position.clone(), rot: head.rotation.clone(), scale: head.scale.clone() };
      }
      head.visible = true;
      head.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
      head.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
      head.scale.setScalar(opts.scale ?? 1.0);
    }
    if (opts.withCradleRamp) {
      // Stepped dark-brick smelter cradle holding the Giant Bronze Head slightly tilted toward the arena!
      const w = new VoxWorld(0.14, true);
      const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number, g = 0) =>
        w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), c, g);
      B(-16, 0, -14, 16, 4, 10, 0x262930);
      B(-14, 5, -14, 14, 9, 4, 0x333742);
      B(-12, 10, -14, 12, 13, -4, 0x2a2e38);
      // Heavy iron skid rails angling south onto the courtyard
      B(-9, 10, -12, -7, 11, 8, 0x525a66);
      B(7, 10, -12, 9, 11, 8, 0x525a66);
      // Glowing slag trickle under the cradle
      B(-6, 0, 10, 6, 1, 13, 0xff7014, 1);
      B(-4, 1, 10, 4, 1, 12, 0xffc638, 1);
      const ramp = buildVox(w, 1.35, true);
      ramp.position.set(4.85, 0, -14.8);
      this.group.add(ramp);
      this.extraObjects.push(ramp);
    }
    if (opts.submergedGlow) {
      // Blazing molten waterline collar hugging the half-submerged Giant Bronze Head in Shot E!
      const w = new VoxWorld(0.12, true);
      for (let i = -15; i <= 15; i++) {
        for (let j = -15; j <= 15; j++) {
          const d = Math.hypot(i, j);
          if (d >= 11 && d <= 15) {
            w.set(i, 0, j, d < 13 ? 0xffc63c : 0xff6a14, 1);
          }
        }
      }
      const rim = buildVox(w, 1.55, false);
      rim.position.set(opts.pos[0], -0.22, opts.pos[2]);
      this.group.add(rim);
      this.extraObjects.push(rim);
    }
    return true;
  }

  /** Build the 4 progressive batches of collapsible stone slabs directly from mint's real `,` tiles! */
  setSlabBatches(states: [SlabBatchState, SlabBatchState, SlabBatchState, SlabBatchState], seed = 2026) {
    this.ensureMounted();
    const rects = this.host.collapsibleRects();
    const rng = makeSeedRng(seed);
    const wrap = new THREE.Group();
    wrap.name = 'mintStillCollapsibleSlabs';

    const intactMat = new THREE.MeshStandardMaterial({ color: 0x3b424d, roughness: 0.88, metalness: 0.08 });
    const altMat = new THREE.MeshStandardMaterial({ color: 0x323842, roughness: 0.90, metalness: 0.08 });
    const crackMat = new THREE.MeshBasicMaterial({ color: 0xff7e18, toneMapped: false });
    const hotCrackMat = new THREE.MeshBasicMaterial({ color: 0xffdf62, toneMapped: false });
    const tileGeo = new THREE.BoxGeometry(MAP_CELL - 0.10, 0.34, MAP_CELL - 0.10);
    const rimGeo = new THREE.BoxGeometry(MAP_CELL + 0.01, 0.04, MAP_CELL + 0.01);

    const dropFx = new VoxelBoxBatch(480, { name: 'mintStillSlabDrops', emissive: true, shade: false, toneMapped: false });
    let hasDrops = false;

    for (const r of rects) {
      const nx = Math.max(1, Math.round((r.x1 - r.x0) / MAP_CELL));
      const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
      const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const cx = r.x0 + (i + 0.5) * dx;
          const cz = r.z0 + (j + 0.5) * dz;
          const bi = slabBatchOf(cx, cz);
          const st = states[bi];
          if (st === 'sunk') {
            // Expose glowing molten copper beneath & add occasional bright slag bubble flecks!
            if (rng() < 0.32) {
              hasDrops = true;
              dropFx.push(cx + (rng() - 0.5) * 1.2, -0.22 + rng() * 0.14, cz + (rng() - 0.5) * 1.2, 0.16, 0.06, 0.16, rng() < 0.45 ? 0xffd248 : 0xff6e14);
            }
            continue;
          }
          const m = new THREE.Mesh(tileGeo, ((i + j) & 1) ? intactMat : altMat);
          m.castShadow = true;
          m.receiveShadow = true;
          if (st === 'intact') {
            m.position.set(cx, -0.166, cz);
            wrap.add(m);
          } else if (st === 'telegraph') {
            // Flat dark stone slabs sitting cleanly ABOVE the glowing orange mortar rim -> razor-sharp orthogonal glowing cracks, ZERO diagonal Z-slicing!
            m.position.set(cx, -0.142, cz);
            m.rotation.set(0, 0, 0);
            wrap.add(m);
            const seam = new THREE.Mesh(rimGeo, rng() < 0.55 ? crackMat : hotCrackMat);
            seam.position.set(cx, -0.010, cz);
            wrap.add(seam);
            // Subtle rising fracture embers
            hasDrops = true;
            dropFx.push(
              cx + (rng() - 0.5) * 1.6,
              0.08 + rng() * 0.42,
              cz + (rng() - 0.5) * 1.6,
              0.028, 0.075 + rng() * 0.06, 0.028,
              rng() < 0.45 ? 0xffe478 : 0xff7a18,
            );
          } else {
            // 'sinking': dramatic mid-collapse tiles pitching downward into boiling molten copper!
            const sinkD = 0.16 + rng() * 0.68;
            m.position.set(cx, -0.18 - sinkD, cz);
            m.rotation.set((rng() - 0.5) * 0.72, (rng() - 0.5) * 0.25, (rng() - 0.5) * 0.72);
            wrap.add(m);
            hasDrops = true;
            // Blazing molten splashes & dark slate debris jumping out of the sinking fracture!
            for (let e = 0; e < 3; e++) {
              const hot = rng() < 0.65;
              dropFx.push(
                cx + (rng() - 0.5) * 1.7,
                0.06 + rng() * 0.95,
                cz + (rng() - 0.5) * 1.7,
                hot ? 0.045 + rng() * 0.045 : 0.13,
                hot ? 0.065 + rng() * 0.095 : 0.10,
                hot ? 0.045 + rng() * 0.045 : 0.13,
                hot ? (rng() < 0.35 ? 0xffe478 : 0xff7614) : 0x262428,
              );
            }
          }
        }
      }
    }

    // Let the real textured LiquidCopper beneath shine cleanly; only add dark basalt slag chunks & subtle orange cracks in deep voids!
    const hasOpenCopper = states.some(s => s === 'sunk' || s === 'sinking');
    if (hasOpenCopper) {
      const slag = new VoxelBoxBatch(180, { name: 'mintStillSlagCrust', emissive: true, shade: false, toneMapped: false });
      for (let k = 0; k < 56; k++) {
        const sx = (rng() - 0.5) * 20;
        const sz = -5.8 + rng() * 12.6;
        const isDarkCrust = rng() < 0.62;
        slag.push(sx, -0.26, sz, 0.35 + rng() * 0.75, 0.04, 0.28 + rng() * 0.65, isDarkCrust ? 0x241610 : 0xff7c18);
      }
      slag.commit();
      this.group.add(slag.mesh);
      this.fxBoxes.push(slag);
    }

    if (hasDrops) {
      dropFx.commit();
      this.group.add(dropFx.mesh);
      this.fxBoxes.push(dropFx);
    } else {
      dropFx.dispose();
    }

    this.group.add(wrap);
    this.extraObjects.push(wrap);
    return true;
  }

  /** Build the 2 hero iron mooring bollards + heavy diagonal chains restraining the Giant Bronze Head! */
  setAnchorChains(opts: {
    left: ChainStillState;
    right: ChainStillState;
    headPos?: [number, number, number];
    snappedRightWhipAt?: [number, number, number];
  }) {
    this.ensureMounted();
    const hp = opts.headPos ?? [4.85, 2.15, -14.1];
    const bollards: Array<{ side: 'left' | 'right'; pos: [number, number, number]; anchorOnHead: [number, number, number]; state: ChainStillState }> = [
      { side: 'left',  pos: [1.65, 0, -10.45], anchorOnHead: [hp[0] - 0.95, hp[1] + 0.55, hp[2] + 0.65], state: opts.left },
      { side: 'right', pos: [7.85, 0, -10.45], anchorOnHead: [hp[0] + 0.95, hp[1] + 0.55, hp[2] + 0.65], state: opts.right },
    ];

    const chainFx = new VoxelBoxBatch(460, { name: 'mintStillChains', emissive: true, shade: false, toneMapped: false });
    let hasFx = false;

    for (const bd of bollards) {
      // Heavy forged-iron mooring bollard with stone plinth & glowing shackle ring!
      const w = new VoxWorld(0.085, true);
      const hot = bd.state === 'hot';
      const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number, g = 0) =>
        w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), c, g);
      B(-5, 0, -5, 5, 3, 5, 0x262930);
      B(-3, 4, -3, 3, 12, 3, hot ? 0x5c2412 : 0x3a404a);
      B(-4, 11, -4, 4, 13, 4, hot ? 0xff7a18 : 0x5d6774, hot ? 1 : 0);
      B(-2, 14, -2, 2, 16, 2, hot ? 0xffd248 : 0x7e8a98, hot ? 1 : 0);
      const mesh = buildVox(w, 1.45, true);
      mesh.position.set(bd.pos[0], 0, bd.pos[2]);
      this.group.add(mesh);
      this.extraObjects.push(mesh);

      const a = V3(bd.pos[0], 1.12, bd.pos[2]);
      const b = V3(bd.anchorOnHead[0], bd.anchorOnHead[1], bd.anchorOnHead[2]);

      if (bd.state === 'cool' || bd.state === 'hot') {
        const steps = 16;
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const sag = (bd.state === 'hot' ? 0.08 : 0.24) * Math.sin(t * Math.PI);
          const x = a.x + (b.x - a.x) * t;
          const y = a.y + (b.y - a.y) * t - sag;
          const z = a.z + (b.z - a.z) * t;
          const horiz = (i & 1) === 0;
          const col = bd.state === 'hot'
            ? (horiz ? 0xffb236 : 0xff5a12)
            : (horiz ? 0x6f7a88 : 0x3b414c);
          hasFx = true;
          chainFx.push(x, y, z, horiz ? 0.16 : 0.10, horiz ? 0.09 : 0.16, 0.16, col);
        }
      } else {
        // Snapped! Short slack piece dangling from head + broken stump on bollard + whipping links if active cut!
        for (let i = 0; i < 6; i++) {
          const t = i / 5;
          hasFx = true;
          chainFx.push(b.x + (bd.side === 'left' ? -0.25 : 0.25) * t, b.y - t * 1.45, b.z + t * 0.35, 0.11, 0.14, 0.11, i > 2 ? 0xd85a18 : 0x4b4244);
        }
        if (bd.side === 'right' && opts.snappedRightWhipAt) {
          const [wx, wy, wz] = opts.snappedRightWhipAt;
          for (let i = 0; i < 10; i++) {
            const ang = (i - 4.5) * 0.26;
            const r = 0.35 + Math.abs(i - 4.5) * 0.34;
            hasFx = true;
            chainFx.push(
              wx + Math.cos(ang) * r,
              wy + Math.sin(ang) * r * 0.65 + (i % 2) * 0.12,
              wz + Math.sin(ang * 1.4) * 0.55,
              0.12, 0.12, 0.15,
              i % 2 === 0 ? 0xffdf68 : 0xff6e18,
            );
          }
        }
      }
    }
    if (hasFx) {
      chainFx.commit();
      this.group.add(chainFx.mesh);
      this.fxBoxes.push(chainFx);
    } else {
      chainFx.dispose();
    }
    return true;
  }

  /** Crisp voxel spark fan / clash burst (armor deflect, chain cleave, axe impact) — fine streaks, never obscures silhouettes! */
  addSparkBurst(cx: number, cy: number, cz: number, count = 28, radius = 2.2, seed = 42, whiteCore = true) {
    this.ensureMounted();
    const rng = makeSeedRng(seed);
    const batch = new DriftingBrickBatch(count + 8, 'mintStillSparks');
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const el = (rng() - 0.22) * 1.25;
      const d = 0.28 + Math.pow(rng(), 0.70) * radius;
      const sx = cx + Math.cos(a) * Math.cos(el) * d;
      const sy = Math.max(0.08, cy + Math.sin(el) * d * 0.80);
      const sz = cz + Math.sin(a) * Math.cos(el) * d;
      const col = (whiteCore && rng() < 0.25) ? 0xfff8d2 : rng() < 0.58 ? 0xffc63c : 0xff6a14;
      const len = 0.06 + rng() * 0.16;
      batch.pushTilted(sx, sy, sz, 0.024, len, 0.024, el, a, rng() * 3, col, col, col);
    }
    batch.commit();
    this.group.add(batch.mesh);
    this.fxBoxes.push(batch);
    return true;
  }

  /** 30 glowing shattered lamellar iron armor plates exploding in a clean outer radial ring around bare-chested Yan Hu! */
  addArmorShatterBurst(cx: number, cy: number, cz: number, seed = 77) {
    this.ensureMounted();
    const rng = makeSeedRng(seed);
    const batch = new DriftingBrickBatch(96, 'mintStillArmorShatter');
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + (rng() - 0.5) * 0.22;
      const r = 1.05 + rng() * 2.45; // outer radial ring keeps Yan Hu's bare chest & face 100% crisp and unobstructed!
      const h = -0.25 + rng() * 2.05;
      const px = cx + Math.cos(a) * r;
      const py = Math.max(0.16, cy + h);
      const pz = cz + Math.sin(a) * r;
      const isHotEdge = i % 3 === 0;
      const isCrimson = i % 4 === 1;
      const topC = isHotEdge ? 0xff9224 : isCrimson ? 0xd43028 : 0x4a4448;
      const sideC = isHotEdge ? 0xffdc64 : 0x262124;
      batch.pushTilted(
        px, py, pz,
        0.11 + rng() * 0.10,
        0.036 + rng() * 0.03,
        0.10 + rng() * 0.10,
        rng() * 3.1, rng() * 3.1, rng() * 3.1,
        topC, sideC, 0x1a1618,
      );
    }
    batch.commit();
    this.group.add(batch.mesh);
    this.fxBoxes.push(batch);
    return true;
  }

  /** Tapered voxel fire & dark volcanic soot smoke plume erupting from the northwest blast furnace chimney. */
  addFurnacePlume(x: number, y: number, z: number, height = 9.0, seed = 99) {
    this.ensureMounted();
    const rng = makeSeedRng(seed);
    const batch = new VoxelBoxBatch(140, { name: 'mintStillPlume', emissive: true, shade: false, toneMapped: false });
    for (let i = 0; i < 58; i++) {
      const u = i / 57;
      const spread = 0.55 + u * 2.6;
      const driftX = u * 1.8;
      const px = x + driftX + (rng() - 0.5) * spread;
      const py = y + u * height;
      const pz = z + (rng() - 0.5) * spread;
      const sz = u < 0.35 ? (0.36 - u * 0.35) : (0.30 + u * 0.42);
      const col = u < 0.18 ? 0xffe46c : u < 0.40 ? 0xff7814 : u < 0.60 ? 0x8e280e : 0x1c181e;
      batch.push(px, py, pz, sz, sz * 0.95, sz, col);
    }
    batch.commit();
    this.group.add(batch.mesh);
    this.fxBoxes.push(batch);
    return true;
  }

  /** Glowing amber rolling-warning lane & dust/ember wake behind the rolling Giant Bronze Head! */
  addRollLaneWarning(x0: number, z0: number, x1: number, z1: number, width = 3.2) {
    this.ensureMounted();
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const g = new THREE.Group();
    const matFill = new THREE.MeshBasicMaterial({
      color: 0xff8a1e, transparent: true, opacity: 0.34, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    const matEdge = new THREE.MeshBasicMaterial({
      color: 0xffdf68, transparent: true, opacity: 0.78, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(width, len).rotateX(-Math.PI / 2), matFill);
    const edgeL = new THREE.Mesh(new THREE.PlaneGeometry(0.14, len).rotateX(-Math.PI / 2), matEdge);
    const edgeR = new THREE.Mesh(new THREE.PlaneGeometry(0.14, len).rotateX(-Math.PI / 2), matEdge);
    edgeL.position.x = -width * 0.5;
    edgeR.position.x = width * 0.5;
    g.add(fill, edgeL, edgeR);
    g.position.set((x0 + x1) * 0.5, 0.06, (z0 + z1) * 0.5);
    g.rotation.y = yaw;
    g.renderOrder = 8;
    this.group.add(g);
    this.extraObjects.push(g);
    return true;
  }

  /** Fine atmospheric furnace embers (kept safely clear of the camera lens so no giant foreground squares appear!). */
  addEmberField(cx: number, cy: number, cz: number, radius = 14, count = 75, seed = 303) {
    this.ensureMounted();
    const rng = makeSeedRng(seed);
    const cp = worldCamera.position;
    const batch = new VoxelBoxBatch(count, { name: 'mintStillEmbers', emissive: true, shade: false, toneMapped: false });
    for (let i = 0; i < count; i++) {
      const ex = cx + (rng() - 0.5) * radius * 2;
      const ey = cy + rng() * 5.8;
      const ez = cz + (rng() - 0.5) * radius * 2;
      if (Math.hypot(ex - cp.x, ey - cp.y, ez - cp.z) < 4.5) continue;
      const col = rng() < 0.28 ? 0xffeb84 : rng() < 0.72 ? 0xff8a20 : 0xe4460e;
      batch.push(ex, ey, ez, 0.018, 0.042 + rng() * 0.036, 0.018, col);
    }
    batch.commit();
    this.group.add(batch.mesh);
    this.fxBoxes.push(batch);
    return true;
  }

  dispose() {
    this.clearProps();
    if (this.fallbackBoss) {
      this.fallbackBoss.root.parent?.remove(this.fallbackBoss.root);
      this.fallbackBoss.dispose();
      this.fallbackBoss = null;
    }
    for (const [lt, intensity] of this.savedLights) lt.intensity = intensity;
    this.savedLights.clear();
    for (const o of this.savedHidden) o.visible = true;
    this.savedHidden = [];
    if (this.savedHeadTf) {
      const head = this.findInStage('mintColossusHead');
      if (head) {
        head.position.copy(this.savedHeadTf.pos);
        head.rotation.copy(this.savedHeadTf.rot);
        head.scale.copy(this.savedHeadTf.scale);
      }
      this.savedHeadTf = null;
    }
    setActorCelOverride(null);
    this.active = false;
    this.cleanUiLocked = false;
    this.heroLock = null;
    this.bossLock = null;
    this.group.parent?.remove(this.group);
    return true;
  }
}
