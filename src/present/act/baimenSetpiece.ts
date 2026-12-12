// Task 5 #2 · 下邳白门楼（封寒 · xp_boss / baimen）全城墙顶真操作追洪与战鼓破雾系统：
//   - 全程留在三层白门楼城墙顶打（彻底拆除旧 20.6s 12 键提示链 QTE 与 z = +152 河心八角亭切场）；
//   - 一阶段（100→65%）：完整湿青石城墙顶，中央立汉代战鼓（敲击荡出金声纹埋伏笔）、东北立封冻冰闸（隐隐传出洪涛撞击声纹）；
//   - 转阶段（65%）：
//       1) 2.50s 决堤破闸起手镜头（零 QTE、可跳过）：墙外泗水暴涨，轰碎东北冰闸、冰块木梁漫天炸飞，2.25m 白沫洪水墙翻上城墙顶；
//       2) 立即交还 100% 真实操控，进入 7.50s 真操作城墙顶追洪逃命（零提示链）：白沫水墙分 3 段沿低洼水道横扫推进、逐批把可淹石板冲成墨蓝深水沟并浮起 5 块青白浮冰，主角亲自冲刺/跳跃跨冰登台并斩飞封寒高台射来的拦截银针；
//   - 二阶段（65% → 30%）& 三阶段（30% → 0%，无旧 65%/32% 无敌锁血门）：
//       1) 水淹五岛 + 5 块青白浮冰（踩上 2.0s 裂沉、4.5s 重生；封寒踩裂落水同样湿身破雾硬直 2.5s！）；
//       2) 中央战鼓「以声破噪」：劈中或飞镖打响战鼓，放覆场金色声波当场震散封寒隐雾与死士隐身并封遁 5.5s；
//       3) 周期高潮余浪（每 ~16s + 30% 血立刻触发一波）：1.8s 水道蓝白预警后白沫余浪横扫，主角跳/闪可躲，封寒吃浪直接破寒壳扣血硬直 2.5s！
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { XP } from '../asm/xiapi/xp_kit';
import type { Rect } from '../asm/types';
import type { BattleActor } from '../bestiary/battle';
import type { Blocks } from './blocks';
import type { Solids, Solid } from './solids';
import type { UiLayer } from '../ui3d/layer';
import type { SetpieceQteHudState, SetpieceQteInputSnap, SetpieceQteMode } from './setpieceQte';
import { DriftingBrickBatch, VoxelBoxBatch } from './elementFx';
import { fxChips, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake, hitstop } from '../engine/clock';
import { cue } from '../../audio/cues';
import { audio } from '../../audio/audio';
import { TUNE } from './tune';

const ICE_CHIPS = [0x74b2cc, 0xb6e4f4, 0xecfaff, 0x455662];

export const BAIMEN_DRUM_POS = new THREE.Vector3(-7.8, 0, 0.2);
export const BAIMEN_DAM_POS = new THREE.Vector3(14.5, 0, -16.4);

/** 5 authentic walltop buoyant Ice Floes bridging the real flooded `,` channels of `baimen` (roomMaps.ts L871-892). */
export const BAIMEN_WALLTOP_FLOES: ReadonlyArray<{
  x: number; z: number; bankX: number; bankZ: number; alongZ: boolean; singleTile: boolean; band: 0 | 1 | 2;
}> = [
  { x: -3.92, z: -4.90, bankX: -3.92, bankZ: -1.40, alongZ: true,  singleTile: false, band: 1 }, // 0: North Channel (Gatehouse <-> Central Drum Dais)
  { x:  3.92, z:  1.96, bankX:  0.80, bankZ:  1.96, alongZ: false, singleTile: false, band: 1 }, // 1: East Channel (Central Drum Dais <-> East Rampart)
  { x: -13.72, z: 1.96, bankX: -10.4, bankZ:  1.96, alongZ: false, singleTile: false, band: 1 }, // 2: West Channel (West Rampart <-> Central Drum Dais)
  { x: -0.98, z:  7.84, bankX: -0.98, bankZ:  5.40, alongZ: true,  singleTile: true,  band: 2 }, // 3: South Channel (Central Drum Dais <-> South Ascent)
  { x:  8.82, z: -4.90, bankX:  8.82, bankZ: -1.40, alongZ: true,  singleTile: false, band: 0 }, // 4: NE Channel (NE Spillway <-> East Rampart)
];

/** Guaranteed dry bastion stand points on White Gate Tower walltop (used for safe bank wash-ashore). */
export const BAIMEN_DRY_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [-4.2,  1.2], [-1.5,  1.8], [-4.8,  4.6], [ 0.4,  4.2], // Central Drum Dais
  [-2.0, -9.6], [ 1.8, -9.6], [-7.5, -9.6],               // North Gatehouse Plinth
  [11.5,  1.8], [14.5,  1.8],                             // East Merlon Rampart
  [-17.8, 1.8], [-17.8, -5.0],                            // West L-Rampart
  [-1.0, 12.6], [ 3.5, 12.6],                             // South Ascent Platform
];

const OMEN_DUR = 2.50;      // Brief breach omen camera (ZERO QTE, skippable after 0.45s!)
const ESCAPE_DUR = 7.50;    // 7.50s REAL PLAYABLE walltop flood escape (full control, zero prompts!)
const DRUM_COOLDOWN = 6.0;
const DRUM_HIT_RADIUS = 1.65;
const SURGE_INTERVAL = 16.0;
const SURGE_WARN_DUR = 1.80;
const SURGE_SWEEP_DUR = 1.35;

export interface BaimenCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

export interface BaimenHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  heroY: () => number;
  heroDodging?: () => boolean;
  heroActor?: () => BattleActor | null;
  setHeroScriptPose?: (fn: (() => void) | null) => void;
  placeHeroSafe: (x: number, z: number) => void;
  splashHeroToBank: (bankX: number, bankZ: number) => void;
  chillHero?: (dur: number, slowK: number) => void;
  perfectDodge?: (from: THREE.Vector3) => void;
  ensureFoesDry: () => void;
  bossPos: () => THREE.Vector3 | null;
  bossActor?: () => BattleActor | null;
  setBossPos?: (x: number, y: number, z: number, yaw: number) => void;
  setHeroInv: (s: number) => void;
  onDrumSonar?: (drumPos: THREE.Vector3, phase2: boolean) => void;
  onBossSoaked?: (drySpot: THREE.Vector3, fromFloe: boolean) => void;
  onEscapeComplete?: (cleanDry: boolean) => void;
  uiLayer?: UiLayer;
  onVibrate?: (level: 'light' | 'medium' | 'heavy') => void;
  hideBossBanner?: () => void;
  onShiftStart?: () => void;
  onShiftEnd?: () => void;
}

interface FloodTile {
  cx: number;
  cz: number;
  rect: Rect;
  mesh: THREE.Mesh;
  band: 0 | 1 | 2;
  sunk: boolean;
}

interface IceFloe {
  id: number;
  x: number;
  z: number;
  bankX: number;
  bankZ: number;
  band: 0 | 1 | 2;
  rect: Rect;
  mesh: THREE.Group;
  state: 'hidden' | 'rising' | 'ready' | 'cracking' | 'sunk';
  t: number;
  phase: number;
  dipY: number;
  dipVy: number;
}

interface FlyingIceChunk {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Vector3;
  spin: THREE.Vector3;
  size: [number, number, number];
  topC: number;
  sideC: number;
  life: number;
  maxLife: number;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function finishVox(w: VoxWorld, glowStrength = 1.25, castShadow = true): THREE.Group {
  const g = new THREE.Group();
  for (const m of w.build({ glow: glowStrength })) {
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

function disposeObjTree(root: THREE.Object3D) {
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) {
      if (Array.isArray(m.material)) m.material.forEach(mat => mat.dispose());
      else m.material.dispose();
    }
  });
}

function pointToSegDist2D(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** Build the Han War-Drum Stand on the Central Drum Dais (real cover + interactive sonar weapon!). */
function buildWarDrum(): THREE.Group {
  const w = new VoxWorld(0.09, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  bx(-9, 0, -9, 9, 1, 9, 0x5c6874);
  bx(-8, 2, -8, 8, 2, 8, 0x8696a2);
  bx(-8, 3, -2, -6, 15, 2, XP.woodD);
  bx( 6, 3, -2,  8, 15, 2, XP.woodD);
  bx(-7, 3, -6, -6, 6, 6, XP.wood);
  bx( 6, 3, -6,  7, 6, 6, XP.wood);
  bx(-6, 4, -1,  6, 6, 1, XP.woodD);
  bx(-5, 7, -6, 5, 16, 6, 0x762020);
  bx(-6, 8, -5, 6, 15, 5, 0x8a2828);
  bx(-5, 16, -5, 5, 17, 5, 0x5e1818);
  bx(-4, 17, -4, 4, 17, 4, 0xd4e6f0);
  for (const sz of [-7, 7]) {
    bx(-4, 8, sz, 4, 15, sz, 0xc2b090);
    bx(-3, 9, sz, 3, 14, sz, 0xd4c3a2);
    bx(-2, 10, sz, 2, 13, sz, 0x902a24);
    bx(-1, 11, sz, 1, 12, sz, 0xd4c3a2);
  }
  for (const rz of [-6, 6]) {
    bx(-5, 7, rz, 5, 7, rz, 0x262c32);
    bx(-5, 16, rz, 5, 16, rz, 0x262c32);
  }
  bx(-9, 15, 3, -2, 16, 4, XP.plank);
  bx(-10, 15, 3, -9, 16, 4, 0xc8b288);

  const g = finishVox(w, 1.0, true);
  g.position.copy(BAIMEN_DRUM_POS);
  g.name = 'baimenWarDrum';
  return g;
}

/** Build the destructible NE Frozen Flood-Sluice Gate & Ice-Dam plugging the north-east spillway! */
function buildFrozenIceDam(): THREE.Group {
  const w = new VoxWorld(0.11, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  bx(-14, 0, -5, -11, 26, 5, XP.woodD);
  bx( 11, 0, -5,  14, 26, 5, XP.woodD);
  bx(-15, 24, -6, 15, 28, 6, XP.wood);
  bx(-15, 28, -6, 15, 29, 6, 0xd4eaf6);
  for (let gx = -9; gx <= 9; gx += 4) bx(gx, 0, -1, gx + 1, 24, 1, 0x2a343d);
  for (const gy of [7, 15, 21]) bx(-11, gy, -2, 11, gy + 1, 2, 0x35424c);
  bx(-11, 0, -4, 11, 18, 4, 0x629bb2);
  bx(-10, 2, -5, 10, 15, 5, 0x86c4da);
  bx(-8, 15, -4, 9, 21, 4, 0xaadcf0);
  bx(-7, 21, -3, 6, 23, 3, 0xe0f6ff);
  bx(-2, 3, 5, 2, 17, 5, 0x9ce8ff, 1);
  bx(-1, 6, 5, 1, 14, 5, 0xe4faff, 1);
  bx(-13, 0, 5, -5, 6, 8, 0x8ec4d8);
  bx( 4, 0, 5, 12, 8, 9, 0x7eb4ca);
  bx(-6, 1, 5, 6, 3, 7, XP.woodD);

  const g = finishVox(w, 1.35, true);
  g.position.copy(BAIMEN_DAM_POS);
  g.rotation.y = -0.25;
  g.name = 'baimenIceDam';
  return g;
}

/** Build ONE bright cyan-white buoyant Ice Floe crossing. */
function buildIceFloeMesh(idx: number, alongZ: boolean, singleTile = false): THREE.Group {
  const w = new VoxWorld(0.12, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    const a0 = Math.min(x0, x1), a1 = Math.max(x0, x1);
    const b0 = Math.min(z0, z1), b1 = Math.max(z0, z1);
    if (alongZ) w.box(a0, Math.min(y0, y1), b0, a1, Math.max(y0, y1), b1, col);
    else w.box(b0, Math.min(y0, y1), a0, b1, Math.max(y0, y1), a1, col);
  };
  const flip = (idx & 1) ? 1 : -1;
  if (singleTile) {
    bx(-8, -5, -7, 8, -3, 7, 0x265c72);
    bx(-9, -2, -8, 9, -1, 8, 0x6cb0c8);
    bx(-8, 0, -8, 8, 0, 8, 0xbce8f6);
    bx(-7, 0, -7, 7, 0, 7, 0xdcf6ff);
    bx(-5, 0, -5, 5, 0, 5, 0xf0fcff);
    bx(flip * 3, 1, -4, flip * 5, 1, -2, 0xf2fcff);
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
    bx(-6, 0, 0, 6, 0, 0, 0x7ab8ce);
    bx(flip * 4, 1, -11, flip * 6, 1, -8, 0xf2fcff);
    bx(-flip * 5, 1, 8, -flip * 3, 1, 11, 0xf2fcff);
  }
  const g = finishVox(w, 1.0, false);
  g.name = `baimenIceFloe_${idx}`;
  return g;
}

/** Assign each collapsible floor cell to its real NE -> Mid -> South flood sweep band (0 | 1 | 2). */
function floodBandOf(cx: number, cz: number): 0 | 1 | 2 {
  if (cz < -6.8 && cx > 3.5) return 0; // Band 0: NE spillway mouth directly below Ice-Dam
  if (cz >= 6.8) return 2;             // Band 2: South moat (rows 13..14)
  return 1;                            // Band 1: North transverse & W/E flanking moats
}

export class BaimenSetpiece {
  private group = new THREE.Group();
  private drumGroup: THREE.Group;
  private iceDamGroup: THREE.Group;
  private drumRingMesh: THREE.Mesh;
  private towerGlowLight: THREE.PointLight;
  private floodWaterSheet: THREE.Mesh;

  // Sculpted live voxel Flood Wave Wall (2 draw calls: deep water body + glowing white-cyan foam crest!)
  private waveBodyBatch: VoxelBoxBatch;
  private waveFoamBatch: VoxelBoxBatch;
  private iceShardBatch: DriftingBrickBatch;
  private iceChunks: FlyingIceChunk[] = [];

  // Surge warning plane for Phase 2/3 periodic aftershock flood waves
  private surgeWarnGroup: THREE.Group;
  private surgeWarnFill: THREE.Mesh;

  // Progressive floodable tiles over `baimen`'s `,` channels (flush in Phase 1, swept away by Band 0 -> 1 -> 2!)
  private tiles: FloodTile[] = [];
  private tileGeo: THREE.BoxGeometry;
  private tileMatA: THREE.MeshStandardMaterial;
  private tileMatB: THREE.MeshStandardMaterial;
  private floodWaterMat: THREE.MeshStandardMaterial;

  // 5 Buoyant cracking/respawning Ice Floes on the real walltop channels
  private floes: IceFloe[] = [];
  private drumSolid: Solid;
  private damSolid: Solid;

  // Room-entry vista reveal (2.25s, skippable)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.25;

  // Phase Shift: 2.50s breach omen camera -> 7.50s REAL PLAYABLE walltop flood escape (ZERO QTE!)
  shiftActive = false;
  shifted = false;
  escapeActive = false;
  shiftT = 0;
  escapeT = 0;
  private escapeBandDone = [false, false, false];
  private escapeHeroHitCd = 0;
  private escapeHeroHits = 0;
  private damShattered = false;
  private pendingCameraCut = false;

  // Interactive War-Drum sonar state
  private drumCd = 0;
  private drumPulseT = 0;
  private drumForeshadowCd = 0;

  // Phase 2/3 Periodic Aftershock Flood Surge state
  private surgeState: 'idle' | 'warn' | 'sweep' = 'idle';
  private surgeCd = SURGE_INTERVAL;
  private surgeT = 0;
  private surgeHitHero = false;
  private surgeHitBoss = false;

  private timeAcc = 0;
  private floeBobT = 0;
  private exteriorWaterY = -6.2;

  constructor(private host: BaimenHost, playIntro: boolean) {
    this.group.name = 'baimenSetpiece';

    this.drumGroup = buildWarDrum();
    this.iceDamGroup = buildFrozenIceDam();

    // Glowing golden ready-ring around the Central Han War-Drum in Phase 2/3!
    this.drumRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.48, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xffd25c, transparent: true, opacity: 0.42, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      }),
    );
    this.drumRingMesh.position.set(BAIMEN_DRUM_POS.x, 0.06, BAIMEN_DRUM_POS.z);
    this.drumRingMesh.visible = false;
    this.drumRingMesh.renderOrder = 5;

    // Warm amber light illuminating the 3-storey White Gate Tower in Phase 2/3!
    this.towerGlowLight = new THREE.PointLight(0xffaa3e, 2.2, 22, 1.4);
    this.towerGlowLight.position.set(-2.9, 4.8, -11.2);

    // Deep ink-blue winter floodwater sheet exposed inside flooded `,` channels once tiles wash away
    this.floodWaterMat = new THREE.MeshStandardMaterial({
      color: 0x0a1e30,
      emissive: 0x12324c,
      emissiveIntensity: 0.34,
      roughness: 0.14,
      metalness: 0.40,
      transparent: true,
      opacity: 0.94,
    });
    this.floodWaterSheet = new THREE.Mesh(new THREE.PlaneGeometry(43, 35).rotateX(-Math.PI / 2), this.floodWaterMat);
    this.floodWaterSheet.position.set(0, -0.26, -0.5);
    this.floodWaterSheet.receiveShadow = true;
    this.floodWaterSheet.visible = false;

    this.waveBodyBatch = new VoxelBoxBatch(900, { name: 'baimenLiveWaveBody', emissive: false, shade: true, toneMapped: true });
    this.waveFoamBatch = new VoxelBoxBatch(560, { name: 'baimenLiveWaveFoam', emissive: true, shade: false, toneMapped: false });
    this.waveBodyBatch.mesh.visible = false;
    this.waveFoamBatch.mesh.visible = false;

    this.iceShardBatch = new DriftingBrickBatch(72, 'baimenLiveIceShards');
    this.iceShardBatch.mesh.visible = false;

    // Shimmering cyan-white warning lane for Phase 2/3 Aftershock Flood Surges (rows 6..7 transverse channel)
    this.surgeWarnGroup = new THREE.Group();
    const sFillMat = new THREE.MeshBasicMaterial({
      color: 0x4cc4f4, transparent: true, opacity: 0.30, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    const sEdgeMat = new THREE.MeshBasicMaterial({
      color: 0xdcf8ff, transparent: true, opacity: 0.80, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    this.surgeWarnFill = new THREE.Mesh(new THREE.PlaneGeometry(34.0, 4.4).rotateX(-Math.PI / 2), sFillMat);
    const eN = new THREE.Mesh(new THREE.PlaneGeometry(34.0, 0.16).rotateX(-Math.PI / 2), sEdgeMat);
    const eS = new THREE.Mesh(new THREE.PlaneGeometry(34.0, 0.16).rotateX(-Math.PI / 2), sEdgeMat);
    eN.position.z = -2.2;
    eS.position.z = 2.2;
    this.surgeWarnGroup.add(this.surgeWarnFill, eN, eS);
    this.surgeWarnGroup.position.set(1.0, 0.06, -4.90);
    this.surgeWarnGroup.visible = false;
    this.surgeWarnGroup.renderOrder = 6;

    // Flush Phase-1 wet blue-grey stone cover tiles over all `,` collapsible channels
    this.tileGeo = new THREE.BoxGeometry(MAP_CELL + 0.02, 0.34, MAP_CELL + 0.02);
    this.tileMatA = new THREE.MeshStandardMaterial({ color: 0x677784, roughness: 0.72, metalness: 0.10 });
    this.tileMatB = new THREE.MeshStandardMaterial({ color: 0x5c6b78, roughness: 0.76, metalness: 0.10 });

    const floorGroup = new THREE.Group();
    floorGroup.name = 'baimenFloorStatic';
    const coll = host.sp.fixed?.collapsible ?? [];
    for (const r of coll) {
      const nx = Math.max(1, Math.round((r.x1 - r.x0) / MAP_CELL));
      const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
      const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const x0 = r.x0 + i * dx, x1 = x0 + dx, z0 = r.z0 + j * dz, z1 = z0 + dz;
          const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
          const mesh = new THREE.Mesh(this.tileGeo, ((i + j) & 1) ? this.tileMatA : this.tileMatB);
          mesh.position.set(cx, -0.166, cz);
          mesh.receiveShadow = true;
          mesh.castShadow = false;
          mesh.userData.noBatch = true;
          floorGroup.add(mesh);
          this.tiles.push({ cx, cz, rect: { x0, x1, z0, z1 }, mesh, band: floodBandOf(cx, cz), sunk: false });
        }
      }
    }

    // Build 5 buoyant walltop Ice Floes (initially hidden under Phase-1 floor, rise as bands flood!)
    this.floes = BAIMEN_WALLTOP_FLOES.map((fs, idx) => {
      const halfSpan = fs.singleTile ? MAP_CELL * 0.5 : MAP_CELL;
      const hx = fs.alongZ ? 1.24 : halfSpan;
      const hz = fs.alongZ ? halfSpan : 1.24;
      const mesh = buildIceFloeMesh(idx, fs.alongZ, fs.singleTile);
      mesh.position.set(fs.x, -1.1, fs.z);
      mesh.visible = false;
      this.group.add(mesh);
      return {
        id: idx,
        x: fs.x,
        z: fs.z,
        bankX: fs.bankX,
        bankZ: fs.bankZ,
        band: fs.band,
        rect: { x0: fs.x - hx, x1: fs.x + hx, z0: fs.z - hz, z1: fs.z + hz },
        mesh,
        state: 'hidden',
        t: 0,
        phase: idx * 1.35,
        dipY: 0,
        dipVy: 0,
      };
    });

    this.group.add(
      this.drumGroup, this.drumRingMesh, this.iceDamGroup, this.towerGlowLight,
      this.floodWaterSheet, floorGroup,
      this.waveBodyBatch.mesh, this.waveFoamBatch.mesh, this.iceShardBatch.mesh,
      this.surgeWarnGroup,
    );

    host.root.add(this.group);

    this.drumSolid = host.solids.add({
      kind: 'cover', shape: 'box',
      x: BAIMEN_DRUM_POS.x, z: BAIMEN_DRUM_POS.z, hx: 0.92, hz: 0.92, maxY: 1.55, baseY: 0, slam: true,
    });
    this.damSolid = host.solids.add({
      kind: 'cover', shape: 'box',
      x: BAIMEN_DAM_POS.x, z: BAIMEN_DAM_POS.z, hx: 1.45, hz: 1.05, maxY: 3.1, baseY: 0, slam: true,
    });
    host.refreshNav();

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
  }

  get active(): boolean { return this.introActive || this.shiftActive; }
  get locksInput(): boolean { return this.shiftActive; }
  get freePhaseActive(): boolean { return this.escapeActive; }

  // Compatibility shims for show.ts (Baimen has ZERO QTE prompt chains!)
  setQteMode(_mode: SetpieceQteMode) {}
  qteHudState(): SetpieceQteHudState | null { return null; }
  renderQteOverlay(_anchors: Record<string, { x: number; y: number; size: number }>) {}
  freezeShiftAt(_t: number | null) {}
  skipIntro() { this.introActive = false; }

  consumeCameraCut(): boolean {
    if (!this.pendingCameraCut) return false;
    this.pendingCameraCut = false;
    return true;
  }

  onIceFloe(x: number, z: number): boolean {
    for (const fl of this.floes) {
      if (fl.state === 'hidden' || fl.state === 'sunk') continue;
      if (x >= fl.rect.x0 - 0.12 && x <= fl.rect.x1 + 0.12 && z >= fl.rect.z0 - 0.12 && z <= fl.rect.z1 + 0.12) {
        return true;
      }
    }
    return false;
  }

  /** Find nearest guaranteed dry stone bastion point on White Gate Tower walltop. */
  nearestDrySpot(x: number, z: number): THREE.Vector3 {
    const g = this.host.grid;
    let best = BAIMEN_DRY_ANCHORS[0], bd = Infinity;
    for (const a of BAIMEN_DRY_ANCHORS) {
      if (g.pitAt(a[0], a[1]) || g.at(a[0], a[1]) !== FLOOR) continue;
      const d = Math.hypot(a[0] - x, a[1] - z);
      if (d < bd) { bd = d; best = a; }
    }
    return V3(best[0], 0, best[1]);
  }

  /** Trigger the 65% HP Si River breach: 2.50s omen camera -> 7.50s REAL PLAYABLE walltop flood escape! */
  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.escapeActive = false;
    this.escapeT = 0;
    this.escapeBandDone = [false, false, false];
    this.escapeHeroHits = 0;
    this.escapeHeroHitCd = 0;
    this.damShattered = false;

    this.host.hideBossBanner?.();
    this.host.onShiftStart?.();
    this.host.setHeroInv(OMEN_DUR + 0.6);

    // Ensure hero isn't trapped right inside the NE spillway mouth when the ice-dam explodes!
    const hp = this.host.heroPos();
    if (hp.x > 6.5 && hp.z < -6.5) {
      this.host.placeHeroSafe(0.5, -8.8);
    }
    cue('warHorn', 0.95);
    cue('snowWind', 0.85);
    shake(0.32 * TUNE.shake);
  }

  skipShift() {
    if (!this.shiftActive) return;
    this.enterPlayableEscape();
  }

  /** Finish the 2.50s breach omen and immediately hand 100% REAL CONTROL back for the 7.50s flood pursuit! */
  private enterPlayableEscape() {
    if (!this.damShattered) this.shatterIceDam();
    this.shiftActive = false;
    this.shifted = true;
    this.escapeActive = true;
    this.escapeT = 0;
    this.floodWaterSheet.visible = true;
    this.setExteriorFloodY(-1.8);
    // Position Feng Han safely on the Central Drum Dais ahead so he fires ambush needles during the chase!
    this.host.setBossPos?.(-3.2, 0, 2.2, Math.PI);
    this.host.onShiftEnd?.();
    this.host.setHeroInv(0.9);
  }

  private shatterIceDam() {
    if (this.damShattered) return;
    this.damShattered = true;
    this.iceDamGroup.visible = false;
    this.damSolid.on = false;
    this.floodWaterSheet.visible = true;
    this.host.refreshNav();

    // Explode 44 cyan ice chunks & splintered sluice timbers radially!
    this.iceChunks.length = 0;
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const spd = 4.0 + Math.random() * 6.5;
      const isWood = i % 5 === 0;
      this.iceChunks.push({
        pos: V3(BAIMEN_DAM_POS.x + (Math.random() - 0.5) * 2.2, 0.7 + Math.random() * 1.8, BAIMEN_DAM_POS.z + (Math.random() - 0.5) * 1.2),
        vel: V3(Math.cos(a) * spd - 2.2, 4.2 + Math.random() * 5.2, Math.abs(Math.sin(a)) * spd + 3.5),
        rot: V3(Math.random() * 3, Math.random() * 3, Math.random() * 3),
        spin: V3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12),
        size: isWood ? [0.12, 0.10, 0.45] : [0.16 + Math.random() * 0.18, 0.14 + Math.random() * 0.16, 0.16 + Math.random() * 0.18],
        topC: isWood ? XP.wood : (i % 2 === 0 ? 0xe4faff : 0x8ad8f0),
        sideC: isWood ? XP.woodD : 0x4288a8,
        life: 0,
        maxLife: 1.75 + Math.random() * 0.65,
      });
    }
    this.iceShardBatch.mesh.visible = true;

    const pt = BAIMEN_DAM_POS.clone().setY(1.4);
    fxFlare(pt, 0xc8f6ff, 4.0, 0.45);
    fxSparks(pt, 0xe8fbff, 36, 8.8, { life: 0.65 });
    fxRing(BAIMEN_DAM_POS.clone().setY(0.18), 0xa8ecff, 5.2, { life: 0.55 } as never);
    cue('iceShatter', 1.0);
    cue('boom', 0.95);
    cue('splash', 1.0);
    shake(0.58 * TUNE.shake);
    this.host.onVibrate?.('heavy');
  }

  private setExteriorFloodY(y: number) {
    this.exteriorWaterY = y;
    const ext = this.host.root.getObjectByName('baimenExteriorFlood');
    if (ext) ext.position.y = y - (-6.2);
  }

  /** Commit all collapsible tiles in a flood band (`0 | 1 | 2`) into real ink-blue `water` pits & rise its Ice Floes! */
  private commitFloodBand(band: 0 | 1 | 2) {
    if (this.escapeBandDone[band]) return;
    this.escapeBandDone[band] = true;
    this.floodWaterSheet.visible = true;
    for (const tile of this.tiles) {
      if (tile.band === band && !tile.sunk) {
        tile.sunk = true;
        tile.mesh.visible = false;
        this.host.grid.setPit(tile.rect, 'water');
      }
    }
    // Raise the Ice Floes belonging to this newly flooded channel band!
    for (const fl of this.floes) {
      if (fl.band === band && fl.state === 'hidden') {
        fl.mesh.visible = true;
        fl.state = 'rising';
        fl.t = 0;
        fl.dipY = 0;
        fl.mesh.position.set(fl.x, -0.95, fl.z);
        this.host.grid.set(fl.rect, FLOOR);
        fxRing(V3(fl.x, 0.04, fl.z), 0xc4f2ff, 1.55, { life: 0.52 } as never);
      }
    }
    this.host.refreshNav();
    cue('splash', 0.85);
    shake(0.24 * TUNE.shake);
  }

  /** Finish all 3 flood bands (guarantees 5 islands + 5 floes + warm White Gate Tower lights). */
  private finishPlayableEscape() {
    this.commitFloodBand(0);
    this.commitFloodBand(1);
    this.commitFloodBand(2);
    this.escapeActive = false;
    this.waveBodyBatch.mesh.visible = false;
    this.waveFoamBatch.mesh.visible = false;
    this.towerGlowLight.intensity = 12.5;
    this.setExteriorFloodY(-2.4);
    this.surgeCd = SURGE_INTERVAL * 0.72;
    this.host.ensureFoesDry();
    this.host.onEscapeComplete?.(this.escapeHeroHits === 0);
  }

  /** Trigger an immediate Phase-2/3 Aftershock Flood Surge across the North/Mid channels (also fired at 30% HP!). */
  triggerAftershockSurge(): boolean {
    if (!this.shifted || this.escapeActive || this.surgeState !== 'idle') return false;
    this.surgeState = 'warn';
    this.surgeT = 0;
    this.surgeHitHero = false;
    this.surgeHitBoss = false;
    this.surgeWarnGroup.visible = true;
    cue('warHorn', 0.78);
    cue('splash', 0.72);
    shake(0.24 * TUNE.shake);
    return true;
  }

  /** Interactive Central Han War-Drum: melee arc check! */
  tryHitDrumArc(from: THREE.Vector3, yaw: number, range: number, halfAngle: number): boolean {
    const dx = BAIMEN_DRUM_POS.x - from.x;
    const dz = BAIMEN_DRUM_POS.z - from.z;
    const d = Math.hypot(dx, dz);
    if (d > range + DRUM_HIT_RADIUS) return false;
    if (d > 1.2) {
      let da = Math.atan2(dx, dz) - yaw;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      if (Math.abs(da) > halfAngle + 0.35) return false;
    }
    return this.strikeDrum();
  }

  /** Interactive Central Han War-Drum: slam/circle hit check! */
  tryHitDrumPoint(x: number, z: number, r: number): boolean {
    if (Math.hypot(BAIMEN_DRUM_POS.x - x, BAIMEN_DRUM_POS.z - z) > r + DRUM_HIT_RADIUS) return false;
    return this.strikeDrum();
  }

  /** Interactive Central Han War-Drum: flying dart segment check! */
  tryHitDrumSeg(a: THREE.Vector3, b: THREE.Vector3): boolean {
    if (pointToSegDist2D(BAIMEN_DRUM_POS.x, BAIMEN_DRUM_POS.z, a.x, a.z, b.x, b.z) > DRUM_HIT_RADIUS) return false;
    return this.strikeDrum();
  }

  /** Strike the Han War-Drum: Phase 1 foreshadows with soft golden ring; Phase 2/3 unleashes full-arena Golden Acoustic Sonar! */
  strikeDrum(): boolean {
    if (!this.shifted) {
      if (this.drumForeshadowCd > 0) return false;
      this.drumForeshadowCd = 1.6;
      this.drumPulseT = 0.45;
      fxRing(BAIMEN_DRUM_POS.clone().setY(0.25), 0xffe498, 4.6, { life: 0.55 } as never);
      fxSparks(BAIMEN_DRUM_POS.clone().setY(1.1), 0xffe696, 12, 4.5, { life: 0.4 });
      cue('boom', 0.52);
      this.host.onDrumSonar?.(BAIMEN_DRUM_POS.clone(), false);
      return true;
    }
    if (this.drumCd > 0) return false;
    this.drumCd = DRUM_COOLDOWN;
    this.drumPulseT = 0.85;

    const pt = BAIMEN_DRUM_POS.clone().setY(1.1);
    fxFlare(pt, 0xffe278, 3.6, 0.42);
    fxSparks(pt, 0xfff0a4, 32, 8.2, { life: 0.55 });
    fxRing(BAIMEN_DRUM_POS.clone().setY(0.22), 0xfff0a8, 5.2, { life: 0.48 } as never);
    fxRing(BAIMEN_DRUM_POS.clone().setY(0.26), 0xffc64c, 10.5, { life: 0.62 } as never);
    fxRing(BAIMEN_DRUM_POS.clone().setY(0.30), 0xff9a28, 16.5, { life: 0.78 } as never);
    cue('boom', 1.0);
    cue('warHorn', 0.82);
    shake(0.50 * TUNE.shake);
    hitstop(0.05 * TUNE.hitstop);
    this.host.onVibrate?.('heavy');
    this.host.onDrumSonar?.(BAIMEN_DRUM_POS.clone(), true);
    return true;
  }

  /** Render the moving sculpted voxel Flood Wave Wall along segment (x0, z0) -> (x1, z1) sweeping toward (dirX, dirZ). */
  private renderWaveWall(x0: number, z0: number, x1: number, z1: number, dirX: number, dirZ: number, height: number) {
    this.waveBodyBatch.reset();
    this.waveFoamBatch.reset();
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.max(4, Math.hypot(dx, dz));
    const tx = Math.abs(dx / len), tz = Math.abs(dz / len);
    const dl = Math.max(0.01, Math.hypot(dirX, dirZ));
    const nx = dirX / dl, nz = dirZ / dl;
    const cols = Math.min(64, Math.max(24, Math.ceil(len / 0.48)));
    const step = len / cols;
    const latHalf = Math.max(0.32, step * 0.64); // overlap adjacent columns seamlessly (zero domino gaps!)
    const bodyHx = tx * latHalf + Math.abs(nx) * 0.34;
    const bodyHz = tz * latHalf + Math.abs(nz) * 0.34;
    const crestHx = tx * (latHalf * 0.96) + Math.abs(nx) * 0.24;
    const crestHz = tz * (latHalf * 0.96) + Math.abs(nz) * 0.24;

    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const bx = x0 + dx * u;
      const bz = z0 + dz * u;
      const ripple = 0.78 + 0.24 * Math.sin(u * Math.PI * 5.2 + this.timeAcc * 6.5) + 0.10 * Math.cos(u * 14 - this.timeAcc * 8.0);
      const colH = height * ripple;

      for (let d = 0; d < 3; d++) {
        const back = d * 0.48;
        const bh = colH * (1 - d * 0.18);
        const col = d === 0 ? 0x164466 : d === 1 ? 0x10334f : 0x0a2036;
        this.waveBodyBatch.push(bx - nx * back, bh * 0.5 - 0.15, bz - nz * back, bodyHx, bh * 0.5, bodyHz, col);
      }
      this.waveBodyBatch.push(bx + nx * 0.28, colH * 0.74, bz + nz * 0.28, crestHx, colH * 0.26, crestHz, 0x3b8eb2);
      this.waveFoamBatch.push(bx + nx * 0.54, colH * 0.92, bz + nz * 0.54, crestHx * 0.95, 0.18, crestHz * 0.95, (i & 1) ? 0xeaf8ff : 0xa8e4f8);
      this.waveFoamBatch.push(bx + nx * 0.92, 0.10, bz + nz * 0.92, bodyHx * 0.92, 0.10, bodyHz * 0.92, (i & 1) ? 0xd8f4ff : 0x76c4e0);
    }
    this.waveBodyBatch.commit();
    this.waveFoamBatch.commit();
    this.waveBodyBatch.mesh.visible = true;
    this.waveFoamBatch.mesh.visible = true;
  }

  private updateIceChunks(dt: number) {
    if (!this.iceChunks.length) {
      this.iceShardBatch.mesh.visible = false;
      return;
    }
    this.iceShardBatch.reset();
    let alive = 0;
    for (const c of this.iceChunks) {
      c.life += dt;
      if (c.life >= c.maxLife) continue;
      c.vel.y -= 15.0 * dt;
      c.pos.addScaledVector(c.vel, dt);
      if (c.pos.y < -0.25) {
        c.pos.y = -0.25;
        c.vel.y = Math.abs(c.vel.y) * 0.28;
        c.vel.x *= 0.7;
        c.vel.z *= 0.7;
      }
      c.rot.addScaledVector(c.spin, dt);
      const shrink = c.life > c.maxLife * 0.75 ? Math.max(0.05, 1 - (c.life - c.maxLife * 0.75) / (c.maxLife * 0.25)) : 1;
      this.iceShardBatch.pushTilted(
        c.pos.x, c.pos.y, c.pos.z,
        c.size[0] * shrink, c.size[1] * shrink, c.size[2] * shrink,
        c.rot.x, c.rot.y, c.rot.z,
        c.topC, c.sideC, 0x162a3a,
      );
      alive++;
    }
    this.iceShardBatch.commit();
    this.iceShardBatch.mesh.visible = alive > 0;
    if (alive === 0) this.iceChunks.length = 0;
  }

  /** Buoyant cracking/respawning Ice Floes — cracks under hero OR Feng Han (soaks Feng Han if he sinks!). */
  private updateFloes(dt: number) {
    this.floeBobT += dt;
    const hp = this.host.heroPos();
    const hy = this.host.heroY();
    const bp = this.host.bossPos();
    const bobStep = Math.floor(this.floeBobT * 4) * 0.25;

    for (const fl of this.floes) {
      if (fl.state === 'hidden') continue;
      if (fl.state === 'rising') {
        fl.t += dt;
        const p = smooth(fl.t / 0.45);
        fl.mesh.position.set(fl.x, -0.95 + 0.97 * p, fl.z);
        fl.mesh.rotation.set(0, 0, 0);
        if (fl.t >= 0.45) { fl.state = 'ready'; fl.t = 0; }
        continue;
      }

      const inRect = (x: number, z: number) =>
        x >= fl.rect.x0 - 0.12 && x <= fl.rect.x1 + 0.12 && z >= fl.rect.z0 - 0.12 && z <= fl.rect.z1 + 0.12;
      const heroOn = !this.shiftActive && hy < 0.35 && inRect(hp.x, hp.z);
      const bossOn = !this.shiftActive && !!bp && inRect(bp.x, bp.z);

      if (fl.state === 'ready') {
        const bob = Math.sin(bobStep * 2.2 + fl.phase) * 0.03;
        fl.mesh.position.set(fl.x, 0.02 + bob, fl.z);
        fl.mesh.rotation.set(Math.sin(this.floeBobT * 1.8 + fl.phase) * 0.02, Math.sin(this.floeBobT * 0.9 + fl.phase) * 0.03, 0);
        if (heroOn || bossOn) {
          fl.state = 'cracking';
          fl.t = 0;
          cue('stoneCarve', 0.72);
          fxChips(V3(fl.x, 0.08, fl.z), ICE_CHIPS, 6);
          fxRing(V3(fl.x, 0.04, fl.z), 0xaee8ff, 1.05, { life: 0.36 } as never);
        }
      } else if (fl.state === 'cracking') {
        const prevT = fl.t;
        fl.t += dt;
        const u = clamp01(fl.t / 2.0);
        const jitter = (0.025 + u * 0.065) * (Math.floor(fl.t * 18) % 2 === 0 ? 1 : -1);
        fl.mesh.position.set(fl.x + jitter, 0.02 - u * 0.14, fl.z - jitter * 0.6);
        fl.mesh.rotation.set(Math.sin(fl.t * 24) * 0.045 * u, 0, Math.cos(fl.t * 20) * 0.045 * u);
        if (prevT < 1.15 && fl.t >= 1.15) {
          cue('iceShatter', 0.55);
          fxChips(V3(fl.x, 0.08, fl.z), ICE_CHIPS, 8);
          fxRing(V3(fl.x, 0.02, fl.z), 0xd4f4ff, 1.15, { life: 0.34 } as never);
        }
        if (fl.t >= 2.0) {
          fl.state = 'sunk';
          fl.t = 0;
          this.host.grid.setPit(fl.rect, 'water');
          this.host.refreshNav();
          cue('splash', 0.90);
          cue('iceShatter', 0.65);
          fxRing(V3(fl.x, -0.18, fl.z), 0xcceeff, 1.55, { life: 0.48 } as never);
          if (heroOn) {
            this.host.splashHeroToBank(fl.bankX, fl.bankZ);
            this.host.chillHero?.(1.6, 0.65);
          }
          if (bossOn) {
            this.host.onBossSoaked?.(V3(fl.bankX, 0, fl.bankZ), true);
          }
        }
      } else if (fl.state === 'sunk') {
        fl.t += dt;
        const sinkP = smooth(Math.min(1, fl.t / 0.35));
        fl.mesh.position.set(fl.x, -0.12 - 0.98 * sinkP, fl.z);
        fl.mesh.visible = fl.t < 0.38;
        if (fl.t >= 4.5) {
          fl.mesh.visible = true;
          fl.state = 'rising';
          fl.t = 0;
          this.host.grid.set(fl.rect, FLOOR);
          this.host.refreshNav();
          fxRing(V3(fl.x, -0.18, fl.z), 0xb8e8ff, 1.25, { life: 0.45 } as never);
          cue('splash', 0.48);
        }
      }
    }
  }

  /** Step the 7.50s REAL PLAYABLE Flood Escape across White Gate Tower walltop! */
  private updatePlayableEscape(dt: number) {
    this.escapeT += dt;
    this.escapeHeroHitCd = Math.max(0, this.escapeHeroHitCd - dt);
    const u = clamp01(this.escapeT / ESCAPE_DUR);

    // Sweeping front travels smoothly from NE spillway (z = -15.5) across middle channels to South moat (z = +11.5)!
    const frontZ = lerp(-15.5, 11.5, smooth(u));
    const spanX0 = lerp(3.2, -16.5, smooth(Math.min(1, u * 1.45)));
    const spanX1 = 18.2;
    this.renderWaveWall(spanX0, frontZ, spanX1, frontZ + 1.4, -0.14, 0.99, 2.30);

    if (Math.random() < dt * 22) {
      const sx = lerp(spanX0, spanX1, Math.random());
      fxSparks(V3(sx, 1.2 + Math.random() * 1.1, frontZ + 0.6), 0xe8fbff, 2, 3.8, { life: 0.42 });
      fxSmoke(V3(sx, 0.5, frontZ + 0.9), 0x8cc8e0, 1, { r: 0.7, spd: 1.5, up: 1.4, s: 0.48, life: 0.45 });
    }

    // Commit real flood channels band by band as the white-foam wave crest crosses them!
    if (!this.escapeBandDone[0] && this.escapeT >= 1.35) this.commitFloodBand(0);
    if (!this.escapeBandDone[1] && this.escapeT >= 3.45) this.commitFloodBand(1);
    if (!this.escapeBandDone[2] && this.escapeT >= 5.85) this.commitFloodBand(2);

    // Fair physical flood-crest collision check against Liu Bai (jump y >= 1.05 or dash clears it!)
    const hp = this.host.heroPos();
    const hy = this.host.heroY();
    const inWaveX = hp.x >= spanX0 - 0.6 && hp.x <= spanX1 + 0.6;
    const inWaveZ = Math.abs(hp.z - frontZ) <= 1.55;
    if (this.escapeHeroHitCd <= 0 && inWaveX && inWaveZ && hy < 1.05) {
      // Only penalize if on a low-lying flooded channel (standing on high dry islands or jumping over stays safe!)
      const onDryHighland = this.host.grid.at(hp.x, hp.z) === FLOOR && !this.onIceFloe(hp.x, hp.z);
      if (!onDryHighland) {
        if (this.host.heroDodging?.()) {
          this.escapeHeroHitCd = 0.85;
          this.host.perfectDodge?.(V3(hp.x, 0, frontZ));
        } else {
          this.escapeHeroHitCd = 1.4;
          this.escapeHeroHits++;
          const dry = this.nearestDrySpot(hp.x, hp.z + 2.5);
          this.host.splashHeroToBank(dry.x, dry.z);
          this.host.chillHero?.(2.0, 0.60);
        }
      }
    }

    if (this.escapeT >= ESCAPE_DUR) {
      this.finishPlayableEscape();
    }
  }

  /** Step periodic Phase-2/3 Aftershock Flood Surges across the North/Mid channels! */
  private updateAftershockSurge(dt: number) {
    if (!this.shifted || this.escapeActive) return;

    if (this.surgeState === 'idle') {
      this.surgeCd -= dt;
      if (this.surgeCd <= 0) {
        this.triggerAftershockSurge();
      }
      return;
    }

    if (this.surgeState === 'warn') {
      this.surgeT += dt;
      const pulse = 0.22 + 0.24 * Math.sin(this.surgeT * 20);
      (this.surgeWarnFill.material as THREE.MeshBasicMaterial).opacity = pulse;
      if (Math.random() < dt * 12) {
        fxSparks(V3(14.5 + (Math.random() - 0.5) * 3, 0.9, -12.0), 0xc8f4ff, 2, 4.2, { life: 0.4 });
      }
      if (this.surgeT >= SURGE_WARN_DUR) {
        this.surgeState = 'sweep';
        this.surgeT = 0;
        this.surgeWarnGroup.visible = false;
        cue('splash', 1.0);
        cue('boom', 0.72);
        shake(0.36 * TUNE.shake);
      }
      return;
    }

    // Active fast East -> West churning wave sweeping along the North Transverse Channel (z = -4.90 ± 2.4)!
    this.surgeT += dt;
    const u = clamp01(this.surgeT / SURGE_SWEEP_DUR);
    const waveX = lerp(17.5, -18.0, u);
    this.renderWaveWall(waveX, -7.2, waveX, -2.6, -1.0, 0.08, 2.15);

    const hp = this.host.heroPos();
    const hy = this.host.heroY();
    if (!this.surgeHitHero && Math.abs(hp.x - waveX) <= 1.65 && hp.z >= -7.4 && hp.z <= -2.4 && hy < 1.05) {
      this.surgeHitHero = true;
      if (this.host.heroDodging?.()) {
        this.host.perfectDodge?.(V3(waveX, 0, hp.z));
      } else {
        const dry = this.nearestDrySpot(hp.x, -1.0);
        this.host.splashHeroToBank(dry.x, dry.z);
        this.host.chillHero?.(1.8, 0.62);
      }
    }

    // Catching Feng Han in the Aftershock Surge washes away his frost shell & staggers him 2.5s!
    const bp = this.host.bossPos();
    if (!this.surgeHitBoss && bp && Math.abs(bp.x - waveX) <= 2.35 && bp.z >= -8.8 && bp.z <= -1.8) {
      this.surgeHitBoss = true;
      const dry = this.nearestDrySpot(bp.x - 1.5, -1.2);
      fxFlare(bp.clone().setY(1.1), 0xb8f4ff, 3.2, 0.40);
      fxSparks(bp.clone().setY(1.1), 0xe8fbff, 32, 8.0, { life: 0.55 });
      fxRing(bp.clone().setY(0.16), 0x8ce8ff, 4.4, { life: 0.52 } as never);
      cue('iceShatter', 0.92);
      shake(0.45 * TUNE.shake);
      this.host.onBossSoaked?.(dry, false);
    }

    if (u >= 1) {
      this.surgeState = 'idle';
      this.surgeCd = SURGE_INTERVAL;
      this.waveBodyBatch.mesh.visible = false;
      this.waveFoamBatch.mesh.visible = false;
    }
  }

  update(dt: number, skipPressed: boolean, qteInput?: SetpieceQteInputSnap) {
    this.timeAcc += dt;
    this.drumCd = Math.max(0, this.drumCd - dt);
    this.drumForeshadowCd = Math.max(0, this.drumForeshadowCd - dt);

    // Subtle War-Drum impact bounce & golden readiness indicator in Phase 2/3
    if (this.drumPulseT > 0) {
      this.drumPulseT = Math.max(0, this.drumPulseT - dt);
      const sc = 1.0 + Math.sin(this.drumPulseT * 28) * 0.08 * clamp01(this.drumPulseT * 2);
      this.drumGroup.scale.set(sc, sc, sc);
    } else {
      this.drumGroup.scale.set(1, 1, 1);
    }
    this.drumRingMesh.visible = this.shifted && !this.shiftActive && this.drumCd <= 0;
    if (this.drumRingMesh.visible) {
      const pulse = 0.28 + 0.24 * Math.sin(this.timeAcc * 5.2);
      (this.drumRingMesh.material as THREE.MeshBasicMaterial).opacity = pulse;
      const sc = 1.0 + 0.08 * Math.sin(this.timeAcc * 3.8);
      this.drumRingMesh.scale.set(sc, 1, sc);
    }

    this.updateIceChunks(dt);
    this.updateFloes(dt);

    // 1) Room-entry courtyard vista reveal (2.25s, skippable)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT >= 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
      return;
    }

    // 2) Brief 2.50s Breach Omen camera (ZERO QTE -> transitions straight into 7.50s REAL PLAYABLE Flood Escape!)
    if (this.shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(1.2);
      const wantSkip = (skipPressed || qteInput?.skipHeld) && this.shiftT >= 0.45;
      if (wantSkip) {
        this.enterPlayableEscape();
        return;
      }
      // Exterior floodwater surges up outside the city wall (kept safely below sky horizon cut-line)
      this.setExteriorFloodY(lerp(-6.2, -1.6, smooth(this.shiftT / 1.45)));
      if (!this.damShattered && this.shiftT >= 0.85) {
        this.shatterIceDam();
      }
      if (this.shiftT >= 1.05) {
        const wu = smooth((this.shiftT - 1.05) / (OMEN_DUR - 1.05));
        const frontZ = lerp(-16.2, -11.8, wu);
        this.renderWaveWall(3.8, frontZ, 18.4, frontZ + 2.2, -0.35, 0.94, 2.45);
      }
      if (this.shiftT >= OMEN_DUR) {
        this.enterPlayableEscape();
      }
      return;
    }

    // 3) 7.50s REAL PLAYABLE Walltop Flood Escape!
    if (this.escapeActive) {
      this.updatePlayableEscape(dt);
      return;
    }

    // 4) Phase 2/3 Periodic Aftershock Flood Surges!
    this.updateAftershockSurge(dt);
  }

  camPose(normal: BaimenCam): BaimenCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      const shotBase = V3(hp.x - 1.4, 2.4, hp.z + 3.8);
      const shotLook = V3(-1.5, 1.8, -16.5);
      if (this.introT < 1.25) {
        const p = smooth(this.introT / 1.25);
        return { base: shotBase.clone().lerp(V3(hp.x - 0.8, 2.9, hp.z + 4.4), p), look: shotLook.clone().lerp(V3(-1.2, 1.5, -15.0), p), fov: 52 };
      }
      const p = smooth((this.introT - 1.25) / (this.introDur - 1.25));
      return { base: V3(hp.x - 0.8, 2.9, hp.z + 4.4).lerp(normal.base, p), look: V3(-1.2, 1.5, -15.0).lerp(normal.look, p), fov: lerp(52, normal.fov, p) };
    }

    // 2.50s Breach Omen Camera (zero hard cut: glides to Shot-B wide framing over exploding NE Ice-Dam & surging wave wall, glides back cleanly!)
    if (this.shiftActive) {
      const t = this.shiftT;
      const pBreach = V3(-3.2, 5.15, 4.4);
      const lBreach = V3(6.5, 1.35, -11.5);
      if (t < 0.55) {
        const u = smooth(t / 0.55);
        return { base: normal.base.clone().lerp(pBreach, u), look: normal.look.clone().lerp(lBreach, u), fov: lerp(normal.fov, 54, u) };
      }
      if (t < 1.85) {
        const u = smooth((t - 0.55) / 1.30);
        return { base: pBreach.clone().lerp(V3(-2.4, 4.85, 3.0), u), look: lBreach.clone().lerp(V3(5.2, 1.30, -10.2), u), fov: 54 };
      }
      const u = smooth((t - 1.85) / (OMEN_DUR - 1.85));
      return { base: V3(-2.4, 4.85, 3.0).lerp(normal.base, u), look: V3(5.2, 1.30, -10.2).lerp(normal.look, u), fov: lerp(54, normal.fov, u) };
    }

    return null;
  }

  state() {
    return {
      introActive: this.introActive,
      introT: +this.introT.toFixed(2),
      shiftActive: this.shiftActive,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      escapeActive: this.escapeActive,
      escapeT: +this.escapeT.toFixed(2),
      escapeDur: ESCAPE_DUR,
      escapeHits: this.escapeHeroHits,
      bandsFlooded: this.escapeBandDone.filter(Boolean).length,
      damShattered: this.damShattered,
      drumCd: +this.drumCd.toFixed(2),
      surgeState: this.surgeState,
      surgeCd: +Math.max(0, this.surgeCd).toFixed(2),
      floeStates: this.floes.map(f => f.state),
      exteriorWaterY: +this.exteriorWaterY.toFixed(2),
    };
  }

  dispose() {
    audio.stopAllSetpiece(0.20);
    this.waveBodyBatch.dispose();
    this.waveFoamBatch.dispose();
    this.iceShardBatch.dispose();
    this.tileGeo.dispose();
    this.tileMatA.dispose();
    this.tileMatB.dispose();
    this.floodWaterMat.dispose();
    this.drumSolid.on = false;
    this.damSolid.on = false;
    disposeObjTree(this.group);
  }
}
