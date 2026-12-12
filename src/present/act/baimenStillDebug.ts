// Debug-only staging helper for Task 5 #2 Xiapi White Gate Tower (封寒 · 白门楼) mood keyframe stills.
// Strictly invoked via `window.__dh.baimenStill` during offline screenshot captures;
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
import { BattleActor } from '../bestiary/battle';
import { resetPose } from '../actors/rig';
import { setPopsVisible } from '../v2/pix';
import { LightningRibbonBatch, VoxelBoxBatch, DriftingBrickBatch } from './elementFx';
import { XP } from '../asm/xiapi/xp_kit';

export type BaimenHeroStillPose = 'stand' | 'deflect' | 'leap' | 'drumSlash' | 'parryLow';
export type BaimenBossStillPose = 'stand' | 'needleFan' | 'mistFloat' | 'stagger' | 'snip';

export interface BaimenStillHost {
  hideUi: () => void;
  setCam: (pos: [number, number, number], look: [number, number, number], fov: number) => void;
  hero: () => { pos: THREE.Vector3; a: BattleActor; scriptPose?: (() => void) | null } | null;
  boss: () => { pos: THREE.Vector3; a: BattleActor; yaw: number; st: string; t: number } | null;
  foes: () => Array<{ kind: string; a: BattleActor; st: string }>;
  stageRoot: () => THREE.Object3D | null;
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
  grad.addColorStop(0.00, 'rgba(255, 252, 240, 1.00)');
  grad.addColorStop(0.24, 'rgba(210, 242, 255, 0.85)');
  grad.addColorStop(0.55, 'rgba(130, 200, 235, 0.36)');
  grad.addColorStop(1.00, 'rgba(70, 140, 195, 0.00)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(cv);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildVox(w: VoxWorld, glow = 1.3, castShadow = true): THREE.Group {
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

function poseHeroStill(a: BattleActor, pose: BaimenHeroStillPose) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  if (pose === 'stand') {
    mov(b.hips, 0, -0.06, 0);
    rot(b.spine, 0.12, -0.18, 0);
    rot(b.chest, 0.08, 0.14, 0);
    rot(b.head, -0.04, 0.10, 0);
    rot(b.legL, -0.28, 0.10, 0.06); rot(b.shinL, 0.36); rot(b.footL, -0.08);
    rot(b.legR, 0.22, -0.12, -0.06); rot(b.shinR, 0.24); rot(b.footR, -0.06);
    rot(b.armR, -0.45, -0.35, -0.38); rot(b.foreR, -0.68, 0, 0);
    rot(b.armL, -0.24, 0.28, 0.28); rot(b.foreL, -0.62, 0, 0);
    return;
  }
  if (pose === 'deflect') {
    mov(b.hips, 0, -0.14, 0.08);
    rot(b.spine, 0.22, -0.36, 0.06);
    rot(b.chest, 0.12, -0.28, 0.04);
    rot(b.head, -0.12, 0.56, 0);
    rot(b.legL, -0.58, 0.14, 0.10); rot(b.shinL, 0.72); rot(b.footL, -0.14);
    rot(b.legR, 0.44, -0.16, -0.10); rot(b.shinR, 0.32); rot(b.footR, -0.12);
    rot(b.armR, -1.35, 0.55, -0.35); rot(b.foreR, -0.38, 0, 0);
    rot(b.armL, 0.32, 0.22, 0.42); rot(b.foreL, -0.66, 0, 0);
    return;
  }
  if (pose === 'leap') {
    mov(b.hips, 0, 0.58, 0.18);
    rot(b.spine, 0.36, -0.22, 0.08);
    rot(b.chest, 0.18, 0.22, 0.06);
    rot(b.head, -0.22, 0.08, 0);
    rot(b.legL, -0.96, 0.08, 0.08); rot(b.shinL, 1.32); rot(b.footL, 0.24);
    rot(b.legR, 0.62, -0.12, -0.08); rot(b.shinR, 0.74); rot(b.footR, 0.32);
    rot(b.armR, -1.18, -0.28, -0.52); rot(b.foreR, -0.45, 0, 0);
    rot(b.armL, -0.62, 0.32, 0.58); rot(b.foreL, -0.62, 0, 0);
    return;
  }
  if (pose === 'drumSlash') {
    mov(b.hips, 0, -0.16, 0.12);
    rot(b.spine, 0.28, 0.48, -0.10);
    rot(b.chest, 0.16, 0.40, -0.08);
    rot(b.head, -0.14, -0.58, 0);
    rot(b.legL, -0.66, 0.14, 0.10); rot(b.shinL, 0.80); rot(b.footL, -0.14);
    rot(b.legR, 0.52, -0.16, -0.10); rot(b.shinR, 0.34); rot(b.footR, -0.12);
    rot(b.armR, -1.48, 0.48, -0.48); rot(b.foreR, -0.28, 0, 0);
    rot(b.armL, 0.54, 0.24, 0.48); rot(b.foreL, -0.52, 0, 0);
    return;
  }
  // parryLow
  mov(b.hips, 0, -0.22, 0.14);
  rot(b.spine, 0.32, -0.32, -0.10);
  rot(b.chest, 0.18, 0.36, -0.06);
  rot(b.head, -0.18, 0.16, 0);
  rot(b.legL, -0.78, 0.16, 0.12); rot(b.shinL, 0.96); rot(b.footL, -0.18);
  rot(b.legR, 0.60, -0.18, -0.10); rot(b.shinR, 0.40); rot(b.footR, -0.14);
  rot(b.armR, -1.10, 0.62, -0.42); rot(b.foreR, -0.52, 0, 0);
  rot(b.armL, -0.35, 0.32, 0.44); rot(b.foreL, -0.78, 0, 0);
}

function poseBossStill(a: BattleActor, pose: BaimenBossStillPose, frosted: boolean) {
  const b = a.bones;
  resetPose(b);
  a.body.rotation.set(0, 0, 0);
  for (const fn of ['frost', 'frostAL', 'frostAR', 'frostFL', 'frostFR']) {
    const bone = b[fn];
    if (bone) bone.visible = frosted;
  }
  if (b.gourdH) b.gourdH.visible = false;

  if (pose === 'stand') {
    mov(b.hips, 0, -0.03, 0);
    rot(b.spine, 0.06, -0.16, 0);
    rot(b.head, 0.02, 0.14, 0);
    rot(b.legL, -0.14, 0.06, 0.04); rot(b.shinL, 0.18);
    rot(b.legR, 0.16, -0.08, -0.04); rot(b.shinR, 0.18);
    rot(b.armR, -0.34, -0.20, -0.22); rot(b.foreR, -0.58);
    rot(b.armL, -0.18, 0.18, 0.18); rot(b.foreL, -0.42);
    return;
  }
  if (pose === 'needleFan') {
    mov(b.hips, 0, -0.08, 0.06);
    rot(b.spine, 0.14, 0.38, -0.06);
    rot(b.chest, 0.10, 0.34, -0.04);
    rot(b.head, -0.08, -0.52, 0);
    rot(b.legL, -0.36, 0.12, 0.08); rot(b.shinL, 0.46);
    rot(b.legR, 0.34, -0.12, -0.08); rot(b.shinR, 0.28);
    rot(b.armR, -1.28, -0.42, -0.45); rot(b.foreR, -0.22);
    rot(b.armL, 0.32, 0.28, 0.46); rot(b.foreL, -0.52);
    if (b.needle1) rot(b.needle1, 0, -0.26, 0);
    if (b.needle2) rot(b.needle2, 0, 0, 0);
    if (b.needle3) rot(b.needle3, 0, 0.26, 0);
    return;
  }
  if (pose === 'mistFloat') {
    mov(b.hips, 0, 0.16, 0);
    rot(b.spine, -0.10, -0.24, 0.06);
    rot(b.chest, -0.08, 0.28, 0.04);
    rot(b.head, 0.08, -0.12, 0);
    rot(b.legL, 0.22, 0.06, 0.08); rot(b.shinL, 0.38);
    rot(b.legR, -0.18, -0.08, -0.06); rot(b.shinR, 0.42);
    rot(b.armR, -0.92, -0.45, -0.68); rot(b.foreR, -0.35);
    rot(b.armL, -0.82, 0.42, 0.65); rot(b.foreL, -0.40);
    return;
  }
  if (pose === 'stagger') {
    mov(b.hips, 0, -0.16, -0.18);
    rot(b.spine, -0.44, 0.22, 0.14);
    rot(b.chest, -0.28, 0.16, 0.10);
    rot(b.head, -0.36, -0.12, 0.10);
    rot(b.legL, 0.34, 0.12, 0.14); rot(b.shinL, 0.48);
    rot(b.legR, -0.42, -0.14, -0.14); rot(b.shinR, 0.62);
    rot(b.armR, -0.45, -0.78, -1.05); rot(b.foreR, -0.45);
    rot(b.armL, -0.38, 0.72, 1.02); rot(b.foreL, -0.48);
    return;
  }
  // snip (fast lethal scalpel lunge)
  mov(b.hips, 0, -0.18, 0.20);
  rot(b.spine, 0.34, -0.42, 0.08);
  rot(b.chest, 0.18, -0.38, 0.06);
  rot(b.head, -0.16, 0.62, 0);
  rot(b.legL, -0.64, 0.14, 0.10); rot(b.shinL, 0.78);
  rot(b.legR, 0.56, -0.14, -0.10); rot(b.shinR, 0.34);
  rot(b.armR, -1.45, 0.32, -0.32); rot(b.foreR, -0.18);
  rot(b.armL, 0.55, 0.36, 0.48); rot(b.foreL, -0.58);
}

/** Authentic cyan-white buoyant Ice Floe for White Gate Tower walltop flooded channels. */
function buildWalltopIceFloe(alongZ: boolean, singleTile: boolean, cracked: boolean, seed: number): THREE.Group {
  const w = new VoxWorld(0.12, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    const a0 = Math.min(x0, x1), a1 = Math.max(x0, x1);
    const b0 = Math.min(z0, z1), b1 = Math.max(z0, z1);
    if (alongZ) w.box(a0, Math.min(y0, y1), b0, a1, Math.max(y0, y1), b1, col, glow);
    else w.box(b0, Math.min(y0, y1), a0, b1, Math.max(y0, y1), a1, col, glow);
  };
  const flip = (seed & 1) ? 1 : -1;
  if (singleTile) {
    bx(-8, -5, -7, 8, -3, 7, 0x265c72);
    bx(-9, -2, -8, 9, -1, 8, 0x6cb0c8);
    bx(-8, 0, -8, 8, 0, 8, 0xbce8f6);
    bx(-7, 0, -7, 7, 0, 7, 0xdcf6ff);
    bx(-5, 0, -5, 5, 0, 5, 0xf2fcff);
    if (cracked) {
      bx(-7, 0, -1, 7, 0, 0, 0x204e68);
      bx(-1, 0, -7, 0, 0, 7, 0x74e8ff, 1);
    }
  } else {
    bx(-8 + flip, -5, -14, 7 + flip, -3, -1, 0x265c72);
    bx(-9 + flip, -2, -15, 8 + flip, -1, 0, 0x6cb0c8);
    bx(-8 + flip, 0, -15, 7 + flip, 0, 0, 0xb8e4f4);
    bx(-7 + flip, 0, -14, 6 + flip, 0, -1, 0xd8f4fc);
    bx(-5 + flip, 0, -12, 4 + flip, 0, -3, 0xecfbff);
    bx(-7 - flip, -5, 1, 8 - flip, -3, 14, 0x265c72);
    bx(-8 - flip, -2, 0, 9 - flip, -1, 15, 0x6cb0c8);
    bx(-7 - flip, 0, 0, 8 - flip, 0, 15, 0xb8e4f4);
    bx(-6 - flip, 0, 1, 7 - flip, 0, 14, 0xd8f4fc);
    bx(-4 - flip, 0, 3, 5 - flip, 0, 12, 0xecfbff);
    bx(-6, 0, 0, 6, 0, 0, cracked ? 0x1a4258 : 0x7ab8ce);
    if (cracked) {
      bx(-5, 0, -1, 5, 0, 1, 0x9ceeff, 1);
      bx(0, 0, -12, 1, 0, 12, 0x265c72);
    }
  }
  return buildVox(w, 1.35, false);
}

/** Frost-Mist Poison Cauldron prop (寒毒药鼎) on flanking bastion. */
function buildFrostCauldron(): THREE.Group {
  const w = new VoxWorld(0.08, true);
  const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: number, g = 0) =>
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), c, g);
  // Three iron tripod legs
  for (const [lx, lz] of [[-5, -4], [5, -4], [0, 5]]) {
    B(lx - 1, 0, lz - 1, lx + 1, 6, lz + 1, 0x2b323b);
  }
  // Heavy bronze cauldron belly & ears
  B(-7, 5, -7, 7, 13, 7, 0x334048);
  B(-6, 6, -8, 6, 12, 8, 0x42525c);
  B(-8, 6, -6, 8, 12, 6, 0x42525c);
  B(-9, 12, -2, -7, 16, 2, 0x566872);
  B(7, 12, -2, 9, 16, 2, 0x566872);
  // Glowing cyan-emerald frost-venom brew inside rim
  B(-5, 13, -5, 5, 14, 5, 0x74f2dc, 1);
  B(-3, 14, -3, 3, 15, 3, 0xd8fff6, 1);
  return buildVox(w, 1.5, true);
}

/** Walltop Ice Floe specs matching real `baimen` flooded channels in roomMaps.ts L871-892! */
export const WALLTOP_BAIMEN_FLOES: ReadonlyArray<{ x: number; z: number; alongZ: boolean; singleTile: boolean }> = [
  { x: -3.92, z: -4.90, alongZ: true,  singleTile: false }, // 0: North Channel (Gatehouse Plinth <-> Central Drum Dais)
  { x:  3.92, z:  1.96, alongZ: false, singleTile: false }, // 1: East Channel (Central Drum Dais <-> East Rampart)
  { x: -13.72, z: 1.96, alongZ: false, singleTile: false }, // 2: West Channel (West Rampart <-> Central Drum Dais)
  { x: -0.98, z:  7.84, alongZ: true,  singleTile: true  }, // 3: South Channel (Central Drum Dais <-> South Ascent)
  { x:  8.82, z: -4.90, alongZ: true,  singleTile: false }, // 4: NE Channel (Gatehouse/NE Spillway <-> East Rampart)
];

export class BaimenStillStage {
  private group = new THREE.Group();
  private mounted = false;
  private stopTick: (() => void) | null = null;
  private glowTex: THREE.CanvasTexture | null = null;

  private ringHalo: LightningRibbonBatch | null = null;
  private ringCore: LightningRibbonBatch | null = null;
  private ringSegs: RingSeg[] = [];
  private fxBoxes: Array<VoxelBoxBatch | DriftingBrickBatch> = [];
  private sprites: THREE.Sprite[] = [];
  private lights: THREE.Light[] = [];
  private extraObjects: THREE.Object3D[] = [];

  private heroLock: { x: number; y: number; z: number; yaw: number; pose: BaimenHeroStillPose } | null = null;
  private bossLock: { x: number; y: number; z: number; yaw: number; pose: BaimenBossStillPose; frosted: boolean } | null = null;
  private standInBoss: BattleActor | null = null;
  private cleanUiLocked = false;

  private savedHidden: THREE.Object3D[] = [];
  private savedLights = new Map<THREE.Light, number>();
  private savedFog: THREE.FogBase | null = null;
  private savedBg: THREE.Color | THREE.Texture | null = null;

  constructor(private host: BaimenStillHost) {
    this.group.name = 'baimenStillDebug';
  }

  private ensureMounted() {
    if (this.mounted) return;
    worldScene.add(this.group);
    this.mounted = true;
    this.stopTick = onUpdate(() => this.tick());
  }

  private ensureBatches() {
    if (!this.glowTex) this.glowTex = makeGlowTex();
    if (!this.ringHalo) {
      this.ringHalo = new LightningRibbonBatch(1200, {
        name: 'baimenStillRingHalo', additive: true, useGlowTex: true, opacity: 0.56, renderOrder: 21,
      });
      this.ringCore = new LightningRibbonBatch(1200, {
        name: 'baimenStillRingCore', additive: true, useGlowTex: false, opacity: 0.92, renderOrder: 22,
      });
      this.ringHalo.mesh.userData.cineHdrBoost = [1.15, 1.25, 1.45];
      this.ringCore.mesh.userData.cineHdrBoost = [1.45, 1.55, 1.70];
      registerPostDofLayer(this.ringHalo.mesh);
      registerPostDofLayer(this.ringCore.mesh);
      this.group.add(this.ringHalo.mesh, this.ringCore.mesh);
    }
  }

  private findInStage(name: string): THREE.Object3D | null {
    const root = this.host.stageRoot();
    if (!root) return null;
    return root.getObjectByName(name) ?? null;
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
    const h = this.host.hero();
    if (h) {
      setActorOcc(h.a.root, 0);
      if (this.heroLock) {
        const hl = this.heroLock;
        h.pos.set(hl.x, hl.y, hl.z);
        h.a.place(V3(hl.x, hl.y, hl.z), hl.yaw);
        h.a.root.visible = true;
        if (h.a.act) { h.a.act.cancel(); h.a.act = null; }
        h.scriptPose = () => {
          h.a.root.position.set(hl.x, hl.y, hl.z);
          h.a.root.rotation.y = hl.yaw;
          poseHeroStill(h.a, hl.pose);
          h.a.root.updateMatrixWorld(true);
        };
        h.scriptPose();
      }
    }
    if (this.bossLock) {
      const b = this.host.boss();
      const actor = b ? b.a : this.ensureStandInBoss();
      if (b) {
        b.pos.set(this.bossLock.x, this.bossLock.y, this.bossLock.z);
        b.yaw = this.bossLock.yaw;
      }
      if (actor) {
        setActorOcc(actor.root, 0);
        actor.place(V3(this.bossLock.x, this.bossLock.y, this.bossLock.z), this.bossLock.yaw);
        actor.root.visible = true;
        if (actor.act) { actor.act.cancel(); actor.act = null; }
        poseBossStill(actor, this.bossLock.pose, this.bossLock.frosted);
        actor.root.updateMatrixWorld(true);
      }
    }
  }

  private ensureStandInBoss(): BattleActor {
    if (!this.standInBoss) {
      this.standInBoss = new BattleActor('xp_boss');
      this.group.add(this.standInBoss.root);
    }
    return this.standInBoss;
  }

  private rebuildRings() {
    if (!this.ringHalo || !this.ringCore) return;
    this.ringHalo.reset();
    this.ringCore.reset();
    for (const s of this.ringSegs) {
      this.ringHalo.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, s.w * 3.6, s.w * 3.6, s.haloCol, s.pow * 0.54);
      this.ringCore.pushSeg(s.ax, s.ay, s.az, s.bx, s.by, s.bz, s.w, s.w, s.col, s.pow);
    }
    this.ringHalo.commit();
    this.ringCore.commit();
  }

  enterClean() {
    this.ensureMounted();
    this.ensureBatches();
    this.cleanUiLocked = true;
    this.host.hideUi();
    this.host.hideBreakables?.(true);
    this.host.clearFoeTeles?.();
    this.host.hideBossIntroStage?.();
    setPopsVisible(false);
    if (UI3D.layer) UI3D.layer.on = false;

    for (const f of this.host.foes()) {
      if (f.kind !== 'xp_boss') f.a.root.visible = false;
    }
    const h = this.host.hero();
    if (h) {
      h.scriptPose = () => {};
      if (h.a.act) { h.a.act.cancel(); h.a.act = null; }
    }
    const b = this.host.boss();
    if (b) {
      b.st = 'roar';
      b.t = -999;
      if (b.a.act) { b.a.act.cancel(); b.a.act = null; }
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
    fogHex?: number; fogNear?: number; fogFar?: number;
    sat?: number; vig?: number; exposure?: number;
    halation?: number; anamorphic?: number; grain?: number; vignette?: number;
  }) {
    if (!this.savedFog) this.savedFog = worldScene.fog;
    if (!this.savedBg) this.savedBg = worldScene.background;
    const fHex = opts.fogHex ?? 0x263848;
    worldScene.background = new THREE.Color(fHex);
    worldScene.fog = new THREE.Fog(fHex, opts.fogNear ?? 22, opts.fogFar ?? 88);
    GRADE.sat = opts.sat ?? 0.88;
    GRADE.vig = opts.vig ?? 0.56;
    CINE_LENS.apply({
      enabled: true,
      aperture: 0,
      halation: opts.halation ?? 0.34,
      anamorphic: opts.anamorphic ?? 0.14,
      grain: opts.grain ?? 0.08,
      vignette: opts.vignette ?? 0.24,
      letterbox: 0,
      exposure: opts.exposure ?? 1.00,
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

  placeHero(x: number, y: number, z: number, yaw: number, pose: BaimenHeroStillPose = 'stand') {
    this.ensureMounted();
    this.heroLock = { x, y, z, yaw, pose };
    this.tick();
    return true;
  }

  placeBoss(x: number, y: number, z: number, yaw: number, pose: BaimenBossStillPose = 'stand', frosted = false) {
    this.ensureMounted();
    this.bossLock = { x, y, z, yaw, pose, frosted };
    this.tick();
    return true;
  }

  /** Configure Baimen city-wall flood state, exterior water elevation, NE ice-dam intact/shattered, warm White Gate Tower lanterns & 5 walltop Ice Floes! */
  setFloodState(opts: {
    flooded: boolean;
    exteriorWaterY?: number;
    iceDamIntact?: boolean;
    towerLit?: boolean;
    showFloes?: boolean;
    crackedFloeIdxs?: number[];
  }) {
    this.ensureMounted();
    const staticSlabs = this.findInStage('baimenFloorStatic');
    if (staticSlabs) staticSlabs.visible = !opts.flooded;

    const iceDam = this.findInStage('baimenIceDam');
    if (iceDam) iceDam.visible = opts.iceDamIntact ?? true;

    const extFlood = this.findInStage('baimenExteriorFlood');
    if (extFlood && opts.exteriorWaterY !== undefined) {
      extFlood.position.y = opts.exteriorWaterY - (-6.2);
    }

    // Hide default P2 octagon floes if present
    for (let i = 0; i < 5; i++) {
      const oldFl = this.findInStage(`baimenIceFloe_${i}`);
      if (oldFl) oldFl.visible = false;
    }

    // Add deep ink-blue reflective water sheet cleanly inside the flooded `,` channels so flood channels shine crisply!
    if (opts.flooded) {
      const waterMat = new THREE.MeshStandardMaterial({
        color: 0x0a1e30,
        emissive: 0x12324c,
        emissiveIntensity: 0.35,
        roughness: 0.14,
        metalness: 0.42,
        transparent: true,
        opacity: 0.94,
      });
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(42, 34).rotateX(-Math.PI / 2), waterMat);
      sheet.position.set(0, -0.24, -0.5);
      sheet.receiveShadow = true;
      this.group.add(sheet);
      this.extraObjects.push(sheet);

      // Subtle pale cyan-white ice scum & horizontal water reflections in channels
      const scum = new VoxelBoxBatch(160, { name: 'baimenWaterGlint', emissive: true, shade: false, toneMapped: false });
      const rng = makeSeedRng(3311);
      for (let i = 0; i < 95; i++) {
        const x = (rng() - 0.5) * 34;
        const z = -15.5 + rng() * 28;
        const w = 0.45 + rng() * 1.45;
        scum.push(x, -0.21, z, w, 0.02, 0.08 + rng() * 0.06, rng() < 0.35 ? 0x82c4e0 : 0x2a5674);
      }
      scum.commit();
      this.group.add(scum.mesh);
      this.fxBoxes.push(scum);
    }

    // Build 5 authentic buoyant cyan-white walltop Ice Floes on the real flooded channels!
    if (opts.showFloes) {
      const crackedSet = new Set(opts.crackedFloeIdxs ?? []);
      WALLTOP_BAIMEN_FLOES.forEach((f, idx) => {
        const cr = crackedSet.has(idx);
        const mesh = buildWalltopIceFloe(f.alongZ, f.singleTile, cr, idx + 7);
        mesh.position.set(f.x, cr ? -0.05 : 0.02, f.z);
        if (cr) mesh.rotation.set(0.05, 0.04, -0.06);
        this.group.add(mesh);
        this.extraObjects.push(mesh);
      });
    }

    // Warm amber White Gate Tower eaves lanterns & subtle warm light wash over the real built-in lattice windows!
    if (opts.towerLit) {
      // Soft warm glow halos sitting cleanly on the real lattice windows & hanging eave lanterns (zero solid yellow boxes!)
      for (const wx of [-6.3, -4.1, -1.8, 0.5]) {
        this.addGlowSprite(wx, 4.9, -13.6, 1.15, 0xffb248, 0.30);
      }
      for (const wx of [-4.8, -2.9, -1.0]) {
        this.addGlowSprite(wx, 7.2, -14.1, 1.05, 0xffbe5c, 0.24);
      }
      this.addPointLight(-2.9, 5.2, -11.2, 0xffa63c, 15.0, 24);
      this.addPointLight(-2.9, 2.2, -9.5, 0xff922e, 10.0, 18);
    }
    return true;
  }

  /** Sculptural 2.2m churning white-crested voxel Flood Wave Wall (fine ~22cm voxel crests + spray droplets!). */
  addFloodWaveWall(opts: {
    x0: number; z0: number; x1: number; z1: number;
    dirX: number; dirZ: number; height?: number; seed?: number;
  }) {
    this.ensureMounted();
    const rng = makeSeedRng(opts.seed ?? 6301);
    const h = opts.height ?? 2.25;
    const dx = opts.x1 - opts.x0;
    const dz = opts.z1 - opts.z0;
    const len = Math.max(2, Math.hypot(dx, dz));
    const dirL = Math.max(0.01, Math.hypot(opts.dirX, opts.dirZ));
    const nx = opts.dirX / dirL;
    const nz = opts.dirZ / dirL;

    const wave = new VoxelBoxBatch(1800, { name: 'baimenFloodWaveWall', emissive: false, shade: true, toneMapped: true });
    const foam = new VoxelBoxBatch(900, { name: 'baimenFloodWaveFoam', emissive: true, shade: false, toneMapped: false });
    const cols = Math.max(36, Math.round(len / 0.24));

    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const bx = opts.x0 + dx * u;
      const bz = opts.z0 + dz * u;
      const ripple = 0.72 + 0.32 * Math.sin(u * Math.PI * 5.8 + 0.6) + 0.14 * Math.sin(u * Math.PI * 13.0) + (rng() - 0.5) * 0.14;
      const colH = h * ripple;

      // Deep ink-blue turbulent wave wall body (half-extents 0.16..0.24 -> crisp 32-48cm tiered columns!)
      for (let d = 0; d < 5; d++) {
        const back = d * 0.44;
        const bodyH = colH * Math.max(0.32, 1.0 - d * 0.15);
        const col = d === 0 ? 0x164466 : d === 1 ? 0x10334f : 0x0a2036;
        wave.push(bx - nx * back, bodyH * 0.5 - 0.18, bz - nz * back, 0.20, bodyH * 0.5, 0.22, col);
      }
      // Mid-layer translucent cyan-blue crest curl overhanging forward
      wave.push(bx + nx * 0.26, colH * 0.74, bz + nz * 0.26, 0.17, colH * 0.24, 0.19, 0x3b8eb2);
      // Crisp bright white-cyan leading foam lip & frothy ground-level surge skirt
      foam.push(bx + nx * 0.52, colH * 0.92, bz + nz * 0.52, 0.14, 0.14 + rng() * 0.10, 0.16, rng() < 0.5 ? 0xeaf8ff : 0xa8e4f8);
      foam.push(bx + nx * 0.88, 0.08, bz + nz * 0.88, 0.18, 0.09, 0.20, rng() < 0.55 ? 0xd8f4ff : 0x76c4e0);

      // Fine leaping airborne spray droplets bursting off the crest!
      for (let s = 0; s < 3; s++) {
        const sx = bx + nx * (0.35 + rng() * 1.35) + (rng() - 0.5) * 0.35;
        const sy = colH * (0.58 + rng() * 0.62);
        const sz = bz + nz * (0.35 + rng() * 1.35) + (rng() - 0.5) * 0.35;
        const szB = 0.032 + rng() * 0.045;
        foam.push(sx, sy, sz, szB, szB, szB, rng() < 0.6 ? 0xf2fbff : 0x90dcf8);
      }
    }
    wave.commit();
    foam.commit();
    this.group.add(wave.mesh, foam.mesh);
    this.fxBoxes.push(wave, foam);
    return true;
  }

  /** Exploding cyan-white ice blocks & splintered beams (scale controls dam breach vs boss frost-shell shatter!). */
  addIceDamExplosion(cx: number, cy: number, cz: number, count = 44, seed = 707, scale = 1.0, withTimber = true) {
    this.ensureMounted();
    const rng = makeSeedRng(seed);
    const batch = new DriftingBrickBatch(count + 8, 'baimenIceExplosion');
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const dist = (0.35 + rng() * 3.2) * scale;
      const px = cx + Math.cos(a) * dist - (withTimber ? rng() * 1.0 : 0);
      const py = cy + (0.25 + rng() * 2.8) * scale;
      const pz = cz + Math.sin(a) * dist + (withTimber ? rng() * 1.2 : 0);
      const isWood = withTimber && (i % 5 === 0);
      const sx = (isWood ? 0.09 : 0.10 + rng() * 0.16) * scale;
      const sy = (isWood ? 0.08 : 0.09 + rng() * 0.14) * scale;
      const sz = (isWood ? 0.34 + rng() * 0.32 : 0.10 + rng() * 0.16) * scale;
      batch.pushTilted(
        px, py, pz, sx, sy, sz,
        rng() * 3.1, rng() * 3.1, rng() * 3.1,
        isWood ? XP.wood : (rng() < 0.45 ? 0xe4faff : 0x8cd8f0),
        isWood ? XP.woodD : 0x4892b0,
        isWood ? 0x1e1816 : 0x265c72,
      );
    }
    batch.commit();
    this.group.add(batch.mesh);
    this.fxBoxes.push(batch);
    return true;
  }

  /** Shimmering fan of cyan-silver frost needles streaking through the air + optional blade deflection spark burst! */
  addFrostNeedles(origin: [number, number, number], targets: Array<[number, number, number]>, sparkAt?: [number, number, number]) {
    this.ensureMounted();
    this.ensureBatches();
    for (const [tx, ty, tz] of targets) {
      this.ringSegs.push({
        ax: origin[0], ay: origin[1], az: origin[2],
        bx: tx, by: ty, bz: tz,
        w: 0.032,
        col: 0xf0fbff,
        haloCol: 0x62d2ff,
        pow: 1.45,
      });
    }
    this.rebuildRings();
    if (sparkAt) {
      this.addSparkBurst(sparkAt[0], sparkAt[1], sparkAt[2], 26, 1.5, 404, false);
      this.addGlowSprite(sparkAt[0], sparkAt[1], sparkAt[2], 0.92, 0xc8f4ff, 0.56);
    }
    return true;
  }

  /** Soft translucent frost-mist veil + fine twinkling ice-crystal specks (NEVER blocks character silhouettes!). */
  addFrostMistCloud(cx: number, cy: number, cz: number, radius = 2.6, count = 36, withCauldron = false, seed = 808) {
    this.ensureMounted();
    const rng = makeSeedRng(seed);
    if (withCauldron) {
      const caul = buildFrostCauldron();
      caul.position.set(cx, 0, cz);
      this.group.add(caul);
      this.extraObjects.push(caul);
      this.addPointLight(cx, 1.8, cz, 0x68f0dc, 10.0, 14);
    }
    const batch = new VoxelBoxBatch(count + 10, { name: 'baimenFrostMist', emissive: true, shade: false, toneMapped: false });
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      // Keep specks biased toward outer halo ring so character torso/head stays razor clean!
      const r = (0.35 + rng() * 0.65) * radius;
      const px = cx + Math.cos(a) * r;
      const py = cy + 0.08 + rng() * 1.15;
      const pz = cz + Math.sin(a) * r;
      const s = 0.024 + rng() * 0.036; // Crisp 5-12cm twinkling frost crystals (zero giant blocks!)
      batch.push(px, py, pz, s, s, s, rng() < 0.5 ? 0xe4faff : 0x7cd4f0);
    }
    batch.commit();
    this.group.add(batch.mesh);
    this.fxBoxes.push(batch);
    // Low soft atmospheric mist sprites hugging the wet stone around feet
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      this.addGlowSprite(cx + Math.cos(a) * radius * 0.42, cy + 0.55, cz + Math.sin(a) * radius * 0.42, radius * 0.55, withCauldron ? 0x76f2dc : 0x9ce2f8, 0.22);
    }
    return true;
  }

  addSparkBurst(cx: number, cy: number, cz: number, count = 24, radius = 1.6, seed = 101, warm = true) {
    this.ensureMounted();
    const rng = makeSeedRng(seed);
    const batch = new VoxelBoxBatch(count + 8, { name: 'baimenStillSparks', emissive: true, shade: false, toneMapped: false });
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const el = (rng() - 0.25) * 1.1;
      const r = (0.18 + rng() * 0.82) * radius;
      const px = cx + Math.cos(a) * Math.cos(el) * r;
      const py = Math.max(0.08, cy + Math.sin(el) * r * 0.85);
      const pz = cz + Math.sin(a) * Math.cos(el) * r;
      const sz = 0.026 + rng() * 0.030; // Crisp fine sparks (half-extents 2.6-5.6cm!)
      const col = warm
        ? (rng() < 0.45 ? 0xfff6c4 : rng() < 0.80 ? 0xffb838 : 0xff7218)
        : (rng() < 0.45 ? 0xf2fbff : rng() < 0.82 ? 0x8ce8ff : 0x4ab4e8);
      batch.push(px, py, pz, sz, sz, sz, col);
    }
    batch.commit();
    this.group.add(batch.mesh);
    this.fxBoxes.push(batch);
    return true;
  }

  addSoundRings(center: [number, number, number], radii: number[], color = 0xffe898, haloColor = 0xffa62e, width = 0.026, intensity = 1.15) {
    this.ensureMounted();
    this.ensureBatches();
    const [cx, cy, cz] = center;
    const count = radii.length;
    for (let ri = 0; ri < count; ri++) {
      const r = radii[ri];
      const fade = Math.max(0.28, 1.0 - (ri / Math.max(1, count)) * 0.52);
      const segN = Math.max(28, Math.min(56, Math.round(r * 6.5)));
      for (let k = 0; k < segN; k++) {
        const a0 = (k / segN) * Math.PI * 2;
        const a1 = ((k + 1) / segN) * Math.PI * 2;
        this.ringSegs.push({
          ax: cx + Math.cos(a0) * r, ay: cy, az: cz + Math.sin(a0) * r,
          bx: cx + Math.cos(a1) * r, by: cy, bz: cz + Math.sin(a1) * r,
          w: width * (0.80 + 0.35 * fade),
          col: color,
          haloCol: haloColor,
          pow: intensity * fade,
        });
      }
    }
    this.rebuildRings();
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

  addGlowSprite(x: number, y: number, z: number, radius: number, color = 0xb8ecff, opacity = 0.45) {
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

  dispose() {
    this.clearProps();
    if (this.stopTick) { this.stopTick(); this.stopTick = null; }
    if (this.ringHalo) { unregisterPostDofLayer(this.ringHalo.mesh); this.ringHalo.mesh.parent?.remove(this.ringHalo.mesh); this.ringHalo.dispose(); this.ringHalo = null; }
    if (this.ringCore) { unregisterPostDofLayer(this.ringCore.mesh); this.ringCore.mesh.parent?.remove(this.ringCore.mesh); this.ringCore.dispose(); this.ringCore = null; }
    if (this.standInBoss) { this.standInBoss.dispose(); this.standInBoss = null; }
    if (this.glowTex) { this.glowTex.dispose(); this.glowTex = null; }
    for (const o of this.savedHidden) o.visible = true;
    this.savedHidden = [];
    for (const [lt, inten] of this.savedLights) lt.intensity = inten;
    this.savedLights.clear();
    if (this.savedFog) worldScene.fog = this.savedFog;
    if (this.savedBg) worldScene.background = this.savedBg;
    this.group.parent?.remove(this.group);
    this.mounted = false;
  }
}
