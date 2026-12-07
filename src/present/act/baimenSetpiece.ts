// 下邳白门楼 · 封寒（baimen / xp_gate）首领场高光桥段第二版：
//   镜头语法：侧面横移的追逐长镜头（镜头在墙顶南侧朝北、和北面垛口平行，顺着墙顶自东向西横移跟拍主角，全段仅进/出两次衔接）。
//   1. 进场亮相镜头（约 2.25 秒，可跳过）：压低仰角，白门楼与淹城占满上半画面、主角全身落于下三分之一。
//   2. 高光桥段第二版（12.0 秒，三拍：0~1.5s 预兆 → 1.5~9.8s 场地运动与四拍提示 → 9.8~11.0s 定格 → 11.0~12.0s 平滑回战斗）：
//      - 结束时场地与原版完全一致：五块干地高台、五块浮冰（踩裂 2s 沉没 4.5s 重生、落水扣 8 HP）、墙外水位 -0.35m、白门楼暖窗与檐灯点亮、主角与封寒/小兵全在干地。
import * as THREE from 'three';
import { V3, camera as worldCamera } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { XP } from '../asm/xiapi/xp_kit';
import type { Rect } from '../asm/types';
import type { BattleActor } from '../bestiary/battle';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
import type { UiLayer } from '../ui3d/layer';
import type { BtnName } from './input';
import { CineShotPlayer, type CineShotImpulse, type CineShotKnot, type CineShotPose } from './cineShot';
import { CINE_LENS } from '../look/cineLens';
import { GRADE } from '../look/post';
import {
  SetpieceQteChain,
  type SetpieceQteHudState,
  type SetpieceQteInputSnap,
  type SetpieceQteMode,
  type SetpieceQteResult,
} from './setpieceQte';
import {
  FloodWaveSheet,
  OvertopWaterCurtain,
  WaterArchCurtain,
  WaterSplashSystem,
  IceCrackAndShardSystem,
  DriftingBrickBatch,
  VoxelBoxBatch,
  ChaseStormDebris,
  type FloodWaveObstacle,
  type FloodChaseFront,
} from './elementFx';
import { BaimenQteChoreo } from './baimenQteChoreo';
import { buildXiapiStreetStage, buildSiRiverGorgeStage, type ChaseStageBundle } from './baimenChaseStages';
import { followShadow } from '../scenes/stage';
import { slashArc } from './slashArc';
import { fxChips, fxFlare, fxRing, fxSparks } from '../fx/fx';
import { shake, hitstop } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';

const ICE_CHIPS = [0x74b2cc, 0xb6e4f4, 0xecfaff, 0x455662];

const EXTERIOR_P1_Y = -6.2;
const EXTERIOR_L1_Y = -4.2;
const EXTERIOR_L2_Y = -2.1;
const EXTERIOR_CREST_Y = 0.30;
const EXTERIOR_P2_Y = -0.35;

// Drum sits on the NW corner of the Central Drum Dais (c5..11, r8..12 => x in [-10.78..+2.94], z in [-2.94..+6.86])
const DRUM_POS = new THREE.Vector3(-7.8, 0, 0.2);
// Destructible Frozen Sluice Ice-Dam guards the NE spillway mouth (c17..18, r0..1)
const DAM_POS = new THREE.Vector3(14.5, 0, -16.4);

const SHIFT_DUR = 20.60;
const T_STAGE2 = 4.65;
const T_STAGE3 = 10.40;
const T_STAGE4 = 15.80;
const WAVE_T_START = 1.18;
const WAVE_T_END = 19.65;
const FREEZE_T_START = 18.55;
const FREEZE_T_END = 19.65;

export interface BaimenHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  heroY: () => number;
  heroActor?: () => BattleActor | null;
  setHeroScriptPose?: (fn: (() => void) | null) => void;
  placeHeroSafe: (x: number, z: number) => void;
  splashHeroToBank: (bankX: number, bankZ: number) => void;
  ensureFoesDry: () => void;
  bossPos: () => THREE.Vector3 | null;
  bossActor?: () => BattleActor | null;
  setBossPos?: (x: number, y: number, z: number, yaw: number) => void;
  setHeroInv: (s: number) => void;
  uiLayer?: UiLayer;
  onVibrate?: (level: 'light' | 'medium' | 'heavy') => void;
  onQteMissDamage?: (dmg: number) => void;
  onQteComplete?: (res: SetpieceQteResult) => void;
  hideBossBanner?: () => void;
  onShiftStart?: () => void;
  onShiftEnd?: () => void;
}

export type BaimenCam = CineShotPose;

interface IceFloe {
  id: number;
  x: number;
  z: number;
  bankX: number;
  bankZ: number;
  rect: Rect;
  mesh: THREE.Group;
  state: 'hidden' | 'rising' | 'ready' | 'cracking' | 'sunk';
  t: number;
  phase: number;
  dipY: number;
  dipVy: number;
}

interface FloatingBrick {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  hx: number;
  hy: number;
  hz: number;
  radius: number;
  phase: number;
  yaw: number;
  yawRate: number;
  age: number;
  life: number;
  isIce: boolean;
  active: boolean;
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
    m.userData.noBatch = true;
    g.add(m);
  }
  w.cells.clear();
  return g;
}

/** Build the Han War-Drum Stand on the Central Drum Dais (real tactical cover!). */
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
  g.position.copy(DRUM_POS);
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
  g.position.copy(DAM_POS);
  g.rotation.y = -0.25;
  g.name = 'baimenIceDam';
  return g;
}

/** Build ONE bright cyan-white floating drift-ice crossing (supports 2-tile 3.92m or 1-tile 1.96m water spans!). */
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

/** Build ONE merged medium cool-grey wet-brick cover mesh for all Phase-1 collapsible `,` flood zones (1 draw call!). */
function buildStaticSlabsMesh(rects: Rect[]): THREE.Mesh | null {
  if (!rects.length) return null;
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
  const cTop = new THREE.Color(0x748390);
  const cAlt = new THREE.Color(0x6b7a87);
  const cSeam = new THREE.Color(0x52606c);
  const cSide = new THREE.Color(0x424f5a);
  const pushQuad = (
    p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number],
    n: [number, number, number], c: THREE.Color,
  ) => {
    const base = pos.length / 3;
    for (const p of [p0, p1, p2, p3]) { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); col.push(c.r, c.g, c.b); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const yTop = 0.004, yBot = -0.36;
  for (const r of rects) {
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / MAP_CELL));
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x0 = r.x0 + i * dx, x1 = x0 + dx, z0 = r.z0 + j * dz, z1 = z0 + dz;
      const rim = 0.045;
      pushQuad([x0, yTop - 0.002, z1], [x1, yTop - 0.002, z1], [x1, yTop - 0.002, z0], [x0, yTop - 0.002, z0], [0, 1, 0], cSeam);
      const tileC = ((i + j) & 1) ? cTop : cAlt;
      pushQuad([x0 + rim, yTop, z1 - rim], [x1 - rim, yTop, z1 - rim], [x1 - rim, yTop, z0 + rim], [x0 + rim, yTop, z0 + rim], [0, 1, 0], tileC);
    }
    pushQuad([r.x0, yBot, r.z1], [r.x1, yBot, r.z1], [r.x1, yTop, r.z1], [r.x0, yTop, r.z1], [0, 0, 1], cSide);
    pushQuad([r.x1, yBot, r.z0], [r.x0, yBot, r.z0], [r.x0, yTop, r.z0], [r.x1, yTop, r.z0], [0, 0, -1], cSide);
    pushQuad([r.x1, yBot, r.z1], [r.x1, yBot, r.z0], [r.x1, yTop, r.z0], [r.x1, yTop, r.z1], [1, 0, 0], cSide);
    pushQuad([r.x0, yBot, r.z0], [r.x0, yBot, r.z1], [r.x0, yTop, r.z1], [r.x0, yTop, r.z0], [-1, 0, 0], cSide);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.noBatch = true;
  mesh.name = 'baimenFloorStatic';
  return mesh;
}

/** Partition collapsible `,` rects into slabs synced to the clockwise 20.60s chase so floor bricks ALWAYS collapse aggressively RIGHT BEHIND Liu Bai's heels, while NW Abyss & East Channel wash open ~0.9s BEFORE she leaps across them! */
function sliceEastToWestSlabs(rects: Rect[]): Array<{ rect: Rect; sinkAt: number; xMid: number }> {
  const out: Array<{ rect: Rect; sinkAt: number; xMid: number }> = [];
  for (const r of rects) {
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / (MAP_CELL * 2.5)));
    const dz = (r.z1 - r.z0) / nz;
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / (MAP_CELL * 3.0)));
    const dx = (r.x1 - r.x0) / nx;
    for (let j = 0; j < nz; j++) {
      const z0 = r.z0 + j * dz, z1 = z0 + dz;
      const zMid = (z0 + z1) * 0.5;
      for (let i = 0; i < nx; i++) {
        const x0 = r.x0 + i * dx, x1 = x0 + dx;
        const xMid = (x0 + x1) * 0.5;
        let sinkAt: number;
        if (xMid >= 5.0 && zMid < -6.8) {
          // NE Spillway Channel: erupts immediately BEHIND Liu Bai as she flees South from the exploding NE Ice-Dam (1.55..2.35s)!
          sinkAt = 1.55 + clamp01((zMid + 16.5) / 10.0) * 0.80;
        } else if (zMid > 6.4) {
          // South Flood Channel (r13): collapses East -> West right BEHIND her SE & SW turns!
          if (xMid > 6.0) sinkAt = 4.35;
          else if (xMid > -6.0) sinkAt = 5.40;
          else sinkAt = 7.75;
        } else if (xMid < -10.5 && zMid >= -3.0 && zMid <= 6.8) {
          // West Channel beside West Rampart: washes open right beside her sprint lane (7.90..8.65s)!
          sinkAt = 7.90 + clamp01((6.5 - zMid) / 9.5) * 0.75;
        } else if (xMid < -10.5 && zMid < -6.8) {
          // NW Corner Chasm: washes open at 9.45s (0.90s BEFORE ★ Beat 2 takeoff at 10.35s!) so abyss is visibly wide open!
          sinkAt = 9.45;
        } else if (zMid >= -6.9 && zMid < -2.8) {
          // North Flood Sea under North Corridor (z=-5.6): sinks West -> East RIGHT BEHIND her heels as she sprints East (12.1..14.4s)!
          if (xMid < -5.0) sinkAt = 12.65;
          else if (xMid < 0.0) sinkAt = 13.40;
          else if (xMid < 5.0) sinkAt = 14.20;
          else sinkAt = 14.85;
        } else if (xMid >= 2.8 && xMid <= 7.2 && zMid >= -3.0 && zMid <= 6.8) {
          // Real East Channel (Rafts 1 & 2): washes open at 14.55s (0.81s BEFORE dais_takeoff at 15.36s!)
          sinkAt = 14.55;
        } else {
          sinkAt = 14.90;
        }
        out.push({ rect: { x0, x1, z0, z1 }, sinkAt, xMid });
      }
    }
  }
  return out;
}

export interface RouteSample {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  dist: number;
  curv: number;
  airborne: boolean;
  stage: 1 | 2 | 3 | 4;
}

// ================================================================== 20.60s 4-Stage Scene-Switching Linear Chase (~165m real forward run, ZERO circling!)
//   Stage 1 (0.00..4.65s · baseArena):    White Gate Tower NE Ice-Dam Detonation -> straight South escape out the open South City-Wall Stairs! (~32.7m)
//   Stage 2 (4.65..10.40s · streetStage): 76m Flooded Xiapi Han Market Street Canyon -> ★ Beat 1 Tavern Archway Slide -> Ox-Cart Vault -> Balcony Weave -> Quay Cliff Plunge! (~59.6m)
//   Stage 3 (10.40..15.80s · riverStage): 76m Wide-Open Frozen Si River Gorge & Shattered Stone Arch Viaduct -> ★ Beat 2 Giant River Ice Floe -> ★ Beat 3 Feng Han Bridge Ambush -> War-Barges to White Gate Tower Water-Gate! (~57.8m)
//   Stage 4 (15.80..20.60s · baseArena):  Burst back onto flooded Phase-2 White Gate Tower Drum Dais -> 180° Orbit -> ★ Beat 4 Golden Wave-Split -> Blazing 3-Storey White Gate Tower Freeze Frame! (~14.8m)
interface ChaseSplineSample {
  x: number;
  z: number;
  s: number;
  yaw: number;
  curv: number;
}

interface StageSplineData {
  samples: ChaseSplineSample[];
  tags: Record<string, number>;
  length: number;
}

function buildStageSpline(wps: ReadonlyArray<readonly [number, number, string]>): StageSplineData {
  const steps = 16;
  const raw: Array<{ x: number; z: number }> = [];
  const n = wps.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = wps[Math.max(0, i - 1)];
    const p1 = wps[i];
    const p2 = wps[i + 1];
    const p3 = wps[Math.min(n - 1, i + 2)];
    for (let k = 0; k < steps; k++) {
      const u = k / steps;
      const u2 = u * u, u3 = u2 * u;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3);
      const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3);
      raw.push({ x, z });
    }
  }
  raw.push({ x: wps[n - 1][0], z: wps[n - 1][1] });

  const cum: number[] = [0];
  for (let i = 1; i < raw.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z));
  }
  const tags: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const idx = Math.min(raw.length - 1, i * steps);
    tags[wps[i][2]] = cum[idx];
  }
  const wrapAng = (a: number) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };
  const yaws: number[] = new Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    const a = raw[Math.max(0, i - 2)];
    const b = raw[Math.min(raw.length - 1, i + 2)];
    yaws[i] = Math.atan2(b.x - a.x, b.z - a.z);
  }
  const samples: ChaseSplineSample[] = [];
  for (let i = 0; i < raw.length; i++) {
    const i0 = Math.max(0, i - 4);
    const i1 = Math.min(raw.length - 1, i + 4);
    const ds = Math.max(0.15, cum[i1] - cum[i0]);
    const dy = wrapAng(yaws[i1] - yaws[i0]);
    samples.push({
      x: raw[i].x,
      z: raw[i].z,
      s: cum[i],
      yaw: yaws[i],
      curv: Math.max(-0.55, Math.min(0.55, dy / ds)),
    });
  }
  return { samples, tags, length: cum[cum.length - 1] };
}

const SPLINE_S1 = buildStageSpline([
  [ 13.4, -11.4, 's1_start'],
  [ 13.0,  -7.8, 's1_pushoff'],
  [ 11.4,  -1.6, 's1_glacier'],
  [ 10.0,   4.8, 's1_breach'],
  [  5.4,  10.8, 's1_pillar'],
  [  0.0,  17.4, 's1_gate_exit'],
]);

const SPLINE_S2 = buildStageSpline([
  [  0.0,  29.5, 's2_entry'],
  [  0.0,  23.2, 's2_tavern_in'],
  [  0.0,  16.4, 's2_tavern_out'],
  [  0.4,   5.6, 's2_cart_vault'],
  [  1.35, -6.2, 's2_balcony_weave'],
  [ -0.4, -16.8, 's2_lintel_hurdle'],
  [  0.0, -25.8, 's2_quay_leap'],
  [  0.0, -29.6, 's2_quay_plunge'],
]);

const SPLINE_S3 = buildStageSpline([
  [  0.0,  29.0, 's3_entry'],
  [  0.0,  25.2, 's3_barge0_takeoff'],
  [  0.0,  16.8, 's3_icefloe_land'],
  [  0.0,  10.8, 's3_bridge_land'],
  [  0.0,   5.2, 's3_bridge_vault'],
  [  0.0,  -3.4, 's3_boss_clash'],
  [  0.0, -11.4, 's3_bridge_end'],
  [ -0.4, -17.2, 's3_barge1'],
  [  0.3, -23.0, 's3_barge2'],
  [  0.0, -28.6, 's3_watergate_exit'],
]);

const SPLINE_S4 = buildStageSpline([
  [ 11.8,   4.8, 's4_entry'],
  [  6.4,   2.4, 's4_raft1'],
  [  2.2,   2.1, 's4_raft2'],
  [ -2.20,  1.95, 's4_dais_plant'],
  [ -1.95,  1.95, 's4_dais_final'],
]);

const S1_BASE = 0;
const S2_BASE = SPLINE_S1.length;
const S3_BASE = S2_BASE + SPLINE_S2.length;
const S4_BASE = S3_BASE + SPLINE_S3.length;

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * clamp01(t);
}

function sampleStageSplineAtLocalS(sp: StageSplineData, localS: number): ChaseSplineSample {
  const arr = sp.samples;
  const n = arr.length;
  if (localS <= 0) return arr[0];
  if (localS >= arr[n - 1].s) return arr[n - 1];
  let lo = 0, hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid].s <= localS) lo = mid; else hi = mid;
  }
  const a = arr[lo], b = arr[hi];
  const u = (localS - a.s) / Math.max(1e-5, b.s - a.s);
  return {
    x: lerp(a.x, b.x, u),
    z: lerp(a.z, b.z, u),
    s: localS,
    yaw: lerpAngle(a.yaw, b.yaw, u),
    curv: lerp(a.curv, b.curv, u),
  };
}

// Continuous monotonic global time -> cumulative running distance schedule (~165m real forward run across all 4 stages!)
const CHASE_TS: ReadonlyArray<readonly [number, number]> = [
  // Stage 1: White Gate Tower Dam Breach -> South Stairs (~32.7m)
  [ 0.00, S1_BASE + 0.0],
  [ 0.72, S1_BASE + 0.0],
  [ 1.18, S1_BASE + SPLINE_S1.tags.s1_pushoff],
  [ 1.92, S1_BASE + SPLINE_S1.tags.s1_glacier],
  [ 2.68, S1_BASE + SPLINE_S1.tags.s1_breach],
  [ 3.60, S1_BASE + SPLINE_S1.tags.s1_pillar],
  [ T_STAGE2, S2_BASE],
  // Stage 2: 76m Flooded Xiapi Han Market Street Canyon (~59.6m)
  [ 5.25, S2_BASE + SPLINE_S2.tags.s2_tavern_in],
  [ 5.92, S2_BASE + SPLINE_S2.tags.s2_tavern_out],
  [ 6.98, S2_BASE + SPLINE_S2.tags.s2_cart_vault],
  [ 8.15, S2_BASE + SPLINE_S2.tags.s2_balcony_weave],
  [ 9.18, S2_BASE + SPLINE_S2.tags.s2_lintel_hurdle],
  [10.05, S2_BASE + SPLINE_S2.tags.s2_quay_leap],
  [ T_STAGE3, S3_BASE],
  // Stage 3: 76m Frozen Si River Gorge & Shattered Stone Arch Viaduct (~57.8m)
  [10.76, S3_BASE + SPLINE_S3.tags.s3_barge0_takeoff],
  [11.45, S3_BASE + SPLINE_S3.tags.s3_icefloe_land],
  [11.98, S3_BASE + SPLINE_S3.tags.s3_bridge_land],
  [12.50, S3_BASE + SPLINE_S3.tags.s3_bridge_vault],
  [13.38, S3_BASE + SPLINE_S3.tags.s3_boss_clash],
  [14.18, S3_BASE + SPLINE_S3.tags.s3_bridge_end],
  [14.74, S3_BASE + SPLINE_S3.tags.s3_barge1],
  [15.28, S3_BASE + SPLINE_S3.tags.s3_barge2],
  [ T_STAGE4, S4_BASE],
  // Stage 4: Burst back into Flooded White Gate Tower -> Drum Dais (~14.8m)
  [16.22, S4_BASE + SPLINE_S4.tags.s4_raft1],
  [16.56, S4_BASE + SPLINE_S4.tags.s4_raft2],
  [16.92, S4_BASE + SPLINE_S4.tags.s4_dais_plant],
  [17.60, S4_BASE + SPLINE_S4.tags.s4_dais_plant],
  [17.92, S4_BASE + SPLINE_S4.tags.s4_dais_final],
  [SHIFT_DUR, S4_BASE + SPLINE_S4.tags.s4_dais_final],
];

function evalArcSAndSpeed(t: number): { s: number; speed: number } {
  const n = CHASE_TS.length;
  if (t <= CHASE_TS[0][0]) return { s: CHASE_TS[0][1], speed: 0 };
  if (t >= CHASE_TS[n - 1][0]) return { s: CHASE_TS[n - 1][1], speed: 0 };
  let i = 0;
  while (i < n - 2 && t > CHASE_TS[i + 1][0]) i++;
  const [t0, s0] = CHASE_TS[i];
  const [t1, s1] = CHASE_TS[i + 1];
  const dt = Math.max(1e-4, t1 - t0);
  const u = (t - t0) / dt;
  const segV = (s1 - s0) / dt;
  if (i === 1) {
    const ease = u * u * (2 - u);
    const deriv = (4 * u - 3 * u * u) / dt;
    return { s: s0 + (s1 - s0) * ease, speed: (s1 - s0) * deriv };
  }
  if (i === 26) {
    // Beat 4 half-step lunge
    const ease = smooth(u);
    const deriv = (6 * u * (1 - u)) / dt;
    return { s: s0 + (s1 - s0) * ease, speed: (s1 - s0) * deriv };
  }
  return { s: s0 + (s1 - s0) * u, speed: segV };
}

function stageForTime(t: number): 1 | 2 | 3 | 4 {
  if (t < T_STAGE2) return 1;
  if (t < T_STAGE3) return 2;
  if (t < T_STAGE4) return 3;
  return 4;
}

function stageSplineAndBase(stage: 1 | 2 | 3 | 4): { sp: StageSplineData; base: number } {
  if (stage === 1) return { sp: SPLINE_S1, base: S1_BASE };
  if (stage === 2) return { sp: SPLINE_S2, base: S2_BASE };
  if (stage === 3) return { sp: SPLINE_S3, base: S3_BASE };
  return { sp: SPLINE_S4, base: S4_BASE };
}

/** Deterministic 20.60s 4-Stage Scene-Switching Linear Chase Route (~165m real forward displacement, ZERO circling!). */
export function evalHeroRoute(t: number): RouteSample {
  const stage = stageForTime(t);
  const { s, speed } = evalArcSAndSpeed(t);
  const { sp, base } = stageSplineAndBase(stage);
  const localS = Math.max(0, Math.min(sp.length, s - base));
  const pt = sampleStageSplineAtLocalS(sp, localS);

  let y = 0;
  let airborne = false;
  if (t >= 2.44 && t < 2.94) {
    // Stage 1: East Spillway Breach hurdle
    const u = (t - 2.44) / 0.50;
    y = Math.sin(u * Math.PI) * 0.96;
    airborne = u > 0.08 && u < 0.92;
  } else if (t >= 6.81 && t < 7.31) {
    // Stage 2: Parabolic lift through Ox-Cart one-hand vault (peak aligned right at 6.98s -> >= +0.25m clear boot air gap!)
    const u = (t - 6.81) / 0.50;
    y = Math.sin(u * Math.PI) * 0.66;
    airborne = u > 0.10 && u < 0.88;
  } else if (t >= 8.94 && t < 9.40) {
    // Stage 2: High athletic hurdle cleanly OVER fallen Street Crossbeam (0.46m top -> >= 0.65m clear!)
    const u = (t - 8.94) / 0.46;
    y = Math.sin(u * Math.PI) * 1.05;
    airborne = u > 0.08 && u < 0.90;
  } else if (t >= 10.02 && t < T_STAGE3) {
    // Stage 2 -> Stage 3: Soaring cliff-edge plunge off shattered Xiapi Waterfront Quay!
    const u = (t - 10.02) / (T_STAGE3 - 10.02);
    y = Math.sin(u * Math.PI) * 1.15 - Math.max(0, u - 0.55) * 1.35;
    airborne = true;
  } else if (t >= 10.76 && t < 11.45) {
    // Stage 3 ★ Beat 2a JUMP: Soaring leap (+1.35m) across roaring Frozen Si River rapids -> Giant Glowing Ice Floe (11.45s)!
    const u = (t - 10.76) / 0.69;
    y = Math.sin(u * Math.PI) * 1.35;
    airborne = u > 0.06 && u < 0.94;
  } else if (t >= 11.45 && t < 11.98) {
    // Stage 3 ★ Beat 2b: Buoyant dip on Giant River Ice Floe -> explosive rebound onto Main Han Stone Arch Bridge!
    const u = (t - 11.45) / 0.53;
    y = u < 0.18 ? -0.18 * Math.sin((u / 0.18) * Math.PI) : Math.sin(((u - 0.18) / 0.82) * Math.PI) * 0.96;
    airborne = u > 0.22 && u < 0.92;
  } else if (t >= 12.33 && t < 12.83) {
    // Stage 3: Parabolic lift through Stone Bridge Crossbeam vault (peak aligned right at 12.50s -> >= +0.25m clear boot air gap!)
    const u = (t - 12.33) / 0.50;
    y = Math.sin(u * Math.PI) * 0.70;
    airborne = u > 0.10 && u < 0.88;
  } else if (t >= 14.18 && t < 14.74) {
    // Stage 3: Leap off collapsing North edge of Stone Arch Bridge -> War-Barge 1 (14.74s)
    const u = (t - 14.18) / 0.56;
    y = Math.sin(u * Math.PI) * 0.95;
    airborne = u > 0.08 && u < 0.92;
  } else if (t >= 14.74 && t < 15.28) {
    // Stage 3: Pitching War-Barge 1 dip -> rebound leap -> War-Barge 2 (15.28s)
    const u = (t - 14.74) / 0.54;
    y = u < 0.18 ? -0.16 * Math.sin((u / 0.18) * Math.PI) : Math.sin(((u - 0.18) / 0.82) * Math.PI) * 0.88;
    airborne = u > 0.22 && u < 0.92;
  } else if (t >= 15.28 && t < T_STAGE4) {
    // Stage 3 -> Stage 4: Pitching War-Barge 2 explosive vault UP through White Gate Tower Water-Gate breach!
    const u = (t - 15.28) / (T_STAGE4 - 15.28);
    y = u < 0.18 ? -0.16 * Math.sin((u / 0.18) * Math.PI) : Math.sin(((u - 0.18) / 0.82) * Math.PI) * 1.15;
    airborne = u > 0.20;
  } else if (t >= 16.02 && t < 16.56) {
    // Stage 4: Flooded East Channel Raft 1 -> Raft 2
    const u = (t - 16.02) / 0.54;
    y = u < 0.18 ? -0.14 * Math.sin((u / 0.18) * Math.PI) : Math.sin(((u - 0.18) / 0.82) * Math.PI) * 0.72;
    airborne = u > 0.22 && u < 0.90;
  } else if (t >= 16.56 && t < 16.92) {
    // Stage 4: Flooded East Channel Raft 2 -> Dry Central Drum Dais touchdown (16.92s!)
    const u = (t - 16.56) / 0.36;
    y = u < 0.20 ? -0.14 * Math.sin((u / 0.20) * Math.PI) : Math.sin(((u - 0.20) / 0.80) * Math.PI) * 0.62;
    airborne = u > 0.24 && u < 0.90;
  }

  let yaw = pt.yaw;
  if (t < 1.05) {
    const damYawRaw = Math.atan2(DAM_POS.x - pt.x, DAM_POS.z - pt.z);
    const damYawPos = damYawRaw < 0 ? damYawRaw + Math.PI * 2 : damYawRaw;
    yaw = t < 0.65 ? wrapAngle(damYawPos) : wrapAngle(lerp(damYawPos, pt.yaw, smooth((t - 0.65) / 0.40)));
  } else if (t >= 16.92) {
    const endYaw = Math.PI * 0.5 - 0.18;
    yaw = t < 17.38 ? lerpAngle(pt.yaw, endYaw, smooth((t - 16.92) / 0.46)) : endYaw;
  }

  return { x: pt.x, y, z: pt.z, yaw, speed, dist: s, curv: pt.curv, airborne, stage };
}

/** Precomputed exact spline intercepts for every causal chase hazard across all 4 stages (0.00m coordinate error!). */
export interface ChaseHazardAnchor {
  id: string;
  stage: 1 | 2 | 3 | 4;
  tContact: number;
  x: number;
  z: number;
  yaw: number;
  fwdX: number;
  fwdZ: number;
  rightX: number;
  rightZ: number;
  outX: number;
  outZ: number;
}

function makeAnchor(id: string, tContact: number): ChaseHazardAnchor {
  const r = evalHeroRoute(tContact);
  const fwdX = Math.sin(r.yaw), fwdZ = Math.cos(r.yaw);
  const rightX = -Math.cos(r.yaw), rightZ = Math.sin(r.yaw);
  return { id, stage: r.stage, tContact, x: r.x, z: r.z, yaw: r.yaw, fwdX, fwdZ, rightX, rightZ, outX: -rightX, outZ: -rightZ };
}

export const CHASE_HAZARDS = {
  s1Glacier:    makeAnchor('s1_glacier',     1.92),
  s1Breach:     makeAnchor('s1_breach',      2.68),
  s1Pillar:     makeAnchor('s1_pillar',      3.60),
  s2Tavern:     makeAnchor('s2_tavern',      5.55),
  s2Cart:       makeAnchor('s2_cart',        6.98),
  s2Balcony:    makeAnchor('s2_balcony',     8.15),
  s2Lintel:     makeAnchor('s2_lintel',      9.18),
  s2QuayLip:    makeAnchor('s2_quay_lip',   10.05),
  s3Barge0:     makeAnchor('s3_barge0',     10.76),
  s3IceFloe:    makeAnchor('s3_icefloe',    11.45),
  s3BridgeBeam: makeAnchor('s3_bridge_beam',12.50),
  s3BossClash:  makeAnchor('s3_boss_clash', 13.38),
  s3Barge1:     makeAnchor('s3_barge1',     14.74),
  s3Barge2:     makeAnchor('s3_barge2',     15.28),
  s4Raft1:      makeAnchor('s4_raft1',      16.22),
  s4Raft2:      makeAnchor('s4_raft2',      16.56),
} as const;

/** Active Hunter Feng Han Route across all 4 stages (always >= 5.5m away before Beat 4, 4.71m standoff at Freeze Frame!). */
function evalBossRoute(t: number): RouteSample {
  // STAGE 1 (0.00..4.65s · White Gate Tower): Slashes NE Ice-Dam -> swoops ahead South-West over flooding courtyard!
  if (t < 1.35) {
    return { x: 13.8, y: 2.0, z: -16.4, yaw: 0.25, speed: 0, dist: 0, curv: 0, airborne: false, stage: 1 };
  }
  if (t < T_STAGE2) {
    const u = smooth((t - 1.35) / (T_STAGE2 - 1.35));
    return {
      x: lerp(13.8, -5.2, u),
      y: 2.4 + Math.sin(u * Math.PI) * 1.4,
      z: lerp(-16.4, 13.5, u),
      yaw: lerp(0.25, -0.45, u),
      speed: 10.5,
      dist: u * 34.0,
      curv: 0,
      airborne: true,
      stage: 1,
    };
  }
  // STAGE 2 (4.65..10.40s · Flooded Xiapi Street): Perches on left 2nd-storey Tavern Balcony slashing Archway cables -> leaps straight down outer LEFT rooftop eaves (x = -5.65 -> strictly >= 5.5m 2D distance on EVERY frame!)
  if (t < 6.25) {
    const u = smooth((t - T_STAGE2) / 1.60);
    return {
      x: -5.65,
      y: 4.35 + Math.sin(u * Math.PI) * 0.20,
      z: lerp(21.2, 15.5, u),
      yaw: 1.35,
      speed: 3.5,
      dist: 34.0 + u * 5.7,
      curv: 0,
      airborne: false,
      stage: 2,
    };
  }
  if (t < T_STAGE3) {
    const u = smooth((t - 6.25) / (T_STAGE3 - 6.25));
    return {
      x: -5.65,
      y: 5.2 + Math.sin(u * Math.PI) * 1.4,
      z: lerp(15.5, -35.5, u),
      yaw: Math.PI,
      speed: 12.3,
      dist: 39.7 + u * 51.0,
      curv: 0,
      airborne: true,
      stage: 2,
    };
  }
  // STAGE 3 (10.40..15.80s · Frozen Si River Gorge): Sweeps ahead onto Main Stone Arch Bridge -> STANDS DEAD-CENTER AT (0, 0, -9.4) for ★ Beat 3 7-Blade Ambush!
  if (t < 12.35) {
    const u = smooth((t - T_STAGE3) / 1.95);
    return {
      x: lerp(5.4, 0.0, u),
      y: lerp(4.2, 0.0, u * u),
      z: lerp(10.0, -9.4, u),
      yaw: 0.0, // Facing South (+Z) straight into Liu Bai's Northward bridge charge!
      speed: 10.6,
      dist: 88.8 + u * 20.5,
      curv: 0,
      airborne: u < 0.88,
      stage: 3,
    };
  }
  if (t < 13.38) {
    // Stands dead-center on Han Stone Arch Bridge (z = -9.4, 6.0m ahead of Liu Bai at clash!) unleashing 7-blade frost storm!
    return { x: 0.0, y: 0.0, z: -9.4, yaw: 0.0, speed: 0, dist: 109.3, curv: 0, airborne: false, stage: 3 };
  }
  if (t < T_STAGE4) {
    // Explosive knockback North off the crumbling Stone Arch Bridge immediately on Beat 3 cleave (fast initial blast keeps bDist >= 6.0m on EVERY frame!)
    const rawU = clamp01((t - 13.38) / (T_STAGE4 - 13.38));
    const u = 1 - Math.pow(1 - rawU, 2.6);
    return {
      x: lerp(0.0, 2.4, u),
      y: lerp(0.0, 4.4, Math.pow(rawU, 0.48)) + Math.sin(rawU * Math.PI) * 0.7,
      z: lerp(-9.4, -36.0, u),
      yaw: 0.0,
      speed: 14.5,
      dist: 109.3 + u * 27.0,
      curv: 0,
      airborne: true,
      stage: 3,
    };
  }
  // STAGE 4 (15.80..20.60s · Flooded White Gate Tower Drum Dais): Rides 3.6m Tsunami Crest -> Plunges blade-first -> Standoff at (+2.65, 0.95)!
  if (t < 16.88) {
    const u = smooth((t - T_STAGE4) / 1.08);
    return {
      x: lerp(13.6, 12.6, u),
      y: 3.45 + Math.sin(u * Math.PI) * 0.35,
      z: lerp(-3.6, 0.8, u),
      yaw: -Math.PI * 0.5 + 0.18,
      speed: 4.2,
      dist: 136.3 + u * 4.6,
      curv: 0,
      airborne: true,
      stage: 4,
    };
  }
  if (t < 17.60) {
    const u = smooth((t - 16.88) / 0.72);
    return {
      x: lerp(12.6, 2.55, u),
      y: lerp(3.45, 0.12, u * u) + Math.sin(u * Math.PI) * 0.42,
      z: lerp(0.8, 0.95, u),
      yaw: -Math.PI * 0.5 + 0.22,
      speed: 13.8,
      dist: 140.9 + u * 10.1,
      curv: 0,
      airborne: true,
      stage: 4,
    };
  }
  if (t < 18.22) {
    const u = smooth((t - 17.60) / 0.62);
    return { x: lerp(2.55, 2.65, u), y: 0, z: 0.95, yaw: -Math.PI * 0.5 + 0.22, speed: 0.2, dist: 151.0, curv: 0, airborne: false, stage: 4 };
  }
  return { x: 2.65, y: 0, z: 0.95, yaw: -Math.PI * 0.5 + 0.22, speed: 0, dist: 151.0, curv: 0, airborne: false, stage: 4 };
}

export class BaimenSetpiece {
  private group = new THREE.Group();
  private drumGroup: THREE.Group;
  private iceDamGroup: THREE.Group;
  private overtopCurtain: OvertopWaterCurtain;
  private waterArch: WaterArchCurtain;
  private floodWave: FloodWaveSheet;
  private waterSplash: WaterSplashSystem;
  private iceFx: IceCrackAndShardSystem;
  private choreo: BaimenQteChoreo;
  private flotsamBatch: DriftingBrickBatch;
  private chaseHazardBatch: DriftingBrickBatch;
  private stormDebris: ChaseStormDebris;
  private towerDarkMask: VoxelBoxBatch;
  private flybyPosts: VoxelBoxBatch;
  private flotsam: FloatingBrick[] = [];
  private heroWaveObs: FloodWaveObstacle = { x: 13.4, z: -11.4, rx: 0.75, rz: 0.75 };
  private bossWaveObs: FloodWaveObstacle = { x: 13.8, z: -16.4, rx: 0.85, rz: 0.85 };
  private towerGlowLight: THREE.PointLight;
  private stageChaseLight: THREE.PointLight;
  private streetStage: ChaseStageBundle | null = null;
  private riverStage: ChaseStageBundle | null = null;
  private activeStage: 1 | 2 | 3 | 4 = 1;
  private baseArenaSavedVis = new Map<THREE.Object3D, boolean>();
  private staticSlabs: THREE.Mesh | null = null;
  private drumSolid: Solid;
  private damSolid: Solid;
  private waveSlabs: Array<{ piece: Piece | null; rect: Rect; sinkAt: number; sunk: boolean }> = [];
  private floes: IceFloe[] = [];
  private floeBobT = 0;

  // Cinematic camera & QTE harness
  readonly cineShot = new CineShotPlayer();
  readonly qte: SetpieceQteChain | null;
  private qteMode: SetpieceQteMode = null;
  private camHeroAnchor = new THREE.Vector3(4.6, 0, 13.6);
  private camJumpY = 0;
  private lastHeroSample: RouteSample = evalHeroRoute(0);
  private pendingCameraCut = false;
  private frozenShiftT: number | null = null;

  // Intro camera state (~2.25s lowered-pitch reveal)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.25;

  // Phase 2 v2 setpiece state (12.0s)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = SHIFT_DUR;
  private damShattered = false;
  private slabsStarted = false;
  private stepCue = 0;
  private overtopShown = false;
  private floe2EarlySpawned = false;
  private floesSpawned = false;
  private surgeSprayT = 0;
  private waveSprayT = 0;
  private crackJetT = 0;
  private beat2DipFired = false;
  private beat4SplitBurstFired = false;
  private towerLitFired = false;
  private flotsamTime = 0;

  constructor(private host: BaimenHost, playIntro: boolean) {
    this.group.name = 'baimenSetpiece';
    this.qte = host.uiLayer ? new SetpieceQteChain(host.uiLayer) : null;

    this.drumGroup = buildWarDrum();
    this.iceDamGroup = buildFrozenIceDam();

    // Water & Ice Element FX (elementFx.ts — pure WebGL1 continuous tsunami sheet + 3.15m waterfall + roof cascade + parabolic splashes + storm debris)
    this.overtopCurtain = new OvertopWaterCurtain({
      spans: [[-19.8, -9.2], [5.2, 18.4]],
      zEdge: -18.2,
      topY: 3.15,
      name: 'baimenOvertopCurtain',
    });
    this.waterArch = new WaterArchCurtain({
      x: CHASE_HAZARDS.s2Tavern.x,
      z: CHASE_HAZARDS.s2Tavern.z,
      yaw: CHASE_HAZARDS.s2Tavern.yaw,
      spanW: 9.2,
      archH: 2.06,
      depth: 2.10,
      name: 'baimenWaterArch',
    });
    this.floodWave = new FloodWaveSheet({
      zMin: -17.4,
      zMax: 4.4,
      nx: 30,
      nz: 24,
      name: 'baimenFloodWave',
      obstacles: [
        { x: DRUM_POS.x, z: DRUM_POS.z, rx: 1.45, rz: 1.45 }, // War Drum wake deflection
        { x: -1.96, z: -13.2, rx: 5.8, rz: 2.0 },             // White Gate Tower steps deflection
        this.heroWaveObs,
        this.bossWaveObs,
      ],
    });
    this.waterSplash = new WaterSplashSystem(196, 48);
    this.iceFx = new IceCrackAndShardSystem(96, 128);
    this.choreo = new BaimenQteChoreo(this.iceFx, this.waterSplash);
    this.iceFx.seedGridCracks(V3(DAM_POS.x - 0.15, 1.35, DAM_POS.z + 0.65), {
      cellSize: 0.23,
      spreadX: 1.65,
      spreadY: 1.35,
      seed: 7319,
    });

    // Buoyant low-floating wet bricks (1 draw call)
    this.flotsamBatch = new DriftingBrickBatch(36, 'baimenDriftingBricks');
    this.flotsamBatch.mesh.visible = false;
    this.initFlotsam();

    // Full-width architectural collapse hazards (128-box single DC: Glacier Avalanche, 6.5m Gatehouse Roof, Rafters, West Wall, NW Floe, East Channel Rafts!)
    this.chaseHazardBatch = new DriftingBrickBatch(128, 'baimenChaseHazards');
    this.chaseHazardBatch.mesh.visible = false;

    // Peripheral storm wind-streaks, splintered wood & crimson banner shreds flying past the lens (1 DC, strictly clears hero sightline!)
    this.stormDebris = new ChaseStormDebris(84, 'baimenChaseStormDebris');

    // Cold unlit window/eave-lantern shutter overlay (1 draw call, visible ONLY during chase t < FREEZE_T_START!)
    this.towerDarkMask = this.buildTowerUnlitMask();
    this.towerDarkMask.mesh.visible = false;

    // Slim flanking corridor speed landmarks (1 draw call)
    this.flybyPosts = this.buildForegroundFlybyPosts();
    this.flybyPosts.mesh.visible = false;

    this.towerGlowLight = new THREE.PointLight(0xffb848, 3.8, 16, 1.4);
    this.towerGlowLight.position.set(-2.0, 3.6, -11.4);
    this.stageChaseLight = new THREE.PointLight(0xff8442, 0.0, 22, 1.35);
    this.stageChaseLight.position.set(0, 3.4, 0);

    this.group.add(
      this.drumGroup,
      this.iceDamGroup,
      this.overtopCurtain.group,
      this.waterArch.group,
      this.floodWave.group,
      this.waterSplash.group,
      this.iceFx.group,
      this.choreo.group,
      this.flotsamBatch.mesh,
      this.chaseHazardBatch.mesh,
      this.stormDebris.batch.mesh,
      this.towerDarkMask.mesh,
      this.flybyPosts.mesh,
      this.towerGlowLight,
      this.stageChaseLight,
    );

    const coll = host.sp.fixed?.collapsible ?? [];
    this.staticSlabs = buildStaticSlabsMesh(coll);
    if (this.staticSlabs) this.group.add(this.staticSlabs);

    // Prepare the exact 5 bright cyan-white floating drift-ice crossings (unchanged positions & rules!)
    const floeSpecs: ReadonlyArray<readonly [number, number, number, number, boolean, boolean]> = [
      [ -3.92,  -4.90,  -3.92,  -1.4, true,  false ], // 0: North Flood Sea -> Drum Dais <-> Tower Podium
      [-12.74,   1.96, -16.80,   1.96, false, false ], // 1: West Channel -> West Rampart <-> Drum Dais
      [  4.90,   1.96,  10.80,   1.96, false, false ], // 2: East Channel -> Drum Dais <-> East Rampart (Beat 2 landing floe!)
      [ -1.96,   7.84,  -1.96,  11.60, true,  true  ], // 3: South 1-tile Channel -> Drum Dais <-> South Apron
      [-12.74,  -9.80,  -7.80,  -9.80, false, false ], // 4: NW Podium Channel -> West Rampart <-> Tower Podium
    ];
    this.floes = floeSpecs.map(([fx, fz, bx, bz, alongZ, singleTile], idx) => {
      const halfSpan = singleTile ? MAP_CELL * 0.5 : MAP_CELL;
      const hx = alongZ ? 1.24 : halfSpan;
      const hz = alongZ ? halfSpan : 1.24;
      const mesh = buildIceFloeMesh(idx, alongZ, singleTile);
      mesh.position.set(fx, -1.1, fz);
      mesh.visible = false;
      this.group.add(mesh);
      return {
        id: idx,
        x: fx,
        z: fz,
        bankX: bx,
        bankZ: bz,
        rect: { x0: fx - hx, x1: fx + hx, z0: fz - hz, z1: fz + hz },
        mesh,
        state: 'hidden',
        t: 0,
        phase: idx * 1.35,
        dipY: 0,
        dipVy: 0,
      };
    });

    host.root.add(this.group);

    this.drumSolid = host.solids.add({
      kind: 'cover', shape: 'box',
      x: DRUM_POS.x, z: DRUM_POS.z, hx: 0.92, hz: 0.92, maxY: 1.55, baseY: 0, slam: true,
    });
    this.damSolid = host.solids.add({
      kind: 'cover', shape: 'box',
      x: DAM_POS.x, z: DAM_POS.z, hx: 1.45, hz: 1.05, maxY: 3.1, baseY: 0, slam: true,
    });
    host.refreshNav();

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
  }

  get active(): boolean { return this.introActive || this.shiftActive; }
  get locksInput(): boolean { return this.shiftActive; }

  setQteMode(mode: SetpieceQteMode) {
    this.qteMode = mode;
    this.qte?.setDebugMode(mode);
  }

  qteHudState(): SetpieceQteHudState | null {
    return this.shiftActive && this.qte?.active ? this.qte.hudState() : null;
  }

  renderQteOverlay(anchors: Record<BtnName, { x: number; y: number; size: number }>) {
    if (this.shiftActive && this.qte?.active) {
      this.qte.renderOverlay(anchors);
    }
  }

  consumeCameraCut(): boolean {
    const cut = this.pendingCameraCut || this.cineShot.pollCut();
    this.pendingCameraCut = false;
    return cut;
  }

  onIceFloe(x: number, z: number): boolean {
    if (!this.shifted) return false;
    for (const fl of this.floes) {
      if (fl.state === 'ready' || fl.state === 'cracking') {
        if (x >= fl.rect.x0 - 0.12 && x <= fl.rect.x1 + 0.12 && z >= fl.rect.z0 - 0.12 && z <= fl.rect.z1 + 0.12) return true;
      }
    }
    return false;
  }

  skipIntro() {
    if (!this.introActive) return;
    this.introActive = false;
  }

  /**
   * 4-Stage Scene-Switching Low-Angle Hollywood Chase Camera (20.60s)!
   *   - Stage 1 (0.00..4.65s · White Gate Tower): Low dam-breach reveal -> straight South escape -> Side-3/4 Panic Wave Sweep (2.00..3.40s) -> South Gatehouse dive!
   *   - Stage 2 (4.65..10.40s · Flooded Xiapi Street): High-speed canyon rear-chase -> ★ Beat 1 ankle-height Tavern Archway slide (camY 0.56m) -> Ox-Cart vault lift -> Waterfront Quay cliff plunge!
   *   - Stage 3 (10.40..15.80s · Frozen Si River Gorge): Wide diagonal river chasm shot (★ Beat 2 Giant Ice Floe leap) -> Tight 51° martial-arts bridge duel (★ Beat 3 Feng Han 7-blade clash) -> Barge-to-Watergate rush!
   *   - Stage 4 (15.80..20.60s · Flooded White Gate Tower): Smooth South-flank 180° polar orbit -> ★ Beat 4 Golden Wave-Split -> Unobstructed 3-storey blazing White Gate Tower Freeze Frame!
   */
  private evalChaseCamFrame(t: number): { base: [number, number, number]; look: [number, number, number]; fov: number; roll: number } {
    const hr = evalHeroRoute(t);
    const { sp, base: sBase } = stageSplineAndBase(hr.stage);
    const localS = Math.max(0, Math.min(sp.length, hr.dist - sBase));
    const ptNow = sampleStageSplineAtLocalS(sp, localS);
    const ptAhead = sampleStageSplineAtLocalS(sp, Math.min(sp.length, localS + 2.8));

    let camYaw: number;
    if (t < 1.18) {
      const damYawRaw = Math.atan2(DAM_POS.x - hr.x, DAM_POS.z - hr.z);
      const damYawPos = damYawRaw < 0 ? damYawRaw + Math.PI * 2 : damYawRaw;
      camYaw = t < 0.68 ? wrapAngle(damYawPos) : wrapAngle(lerp(damYawPos, ptAhead.yaw, smooth((t - 0.68) / 0.50)));
    } else {
      camYaw = lerpAngle(ptNow.yaw, ptAhead.yaw, 0.45);
    }

    const hx = hr.x, hy = hr.y, hz = hr.z;
    const fwdX = Math.sin(camYaw), fwdZ = Math.cos(camYaw);
    // Actor right vector: (-fwdZ, fwdX). In Stage 1 (running South, fwd≈(0,1)) -> (-1,0) points INWARD West; in Stage 2/3 (running North, fwd≈(0,-1)) -> (+1,0) points East!
    const rightX = -fwdZ, rightZ = fwdX;

    const omenK = t < 0.82 ? 1 - smooth((t - 0.58) / 0.24) : 0;
    const panicK = t >= 2.00 && t <= 3.40
      ? Math.min(smooth((t - 2.00) / 0.36), 1 - smooth((t - 2.96) / 0.44))
      : 0;
    const slideK = t >= 5.00 && t <= 6.02
      ? Math.min(smooth((t - 5.00) / 0.24), 1 - smooth((t - 5.68) / 0.34))
      : 0;
    const vault1K = t >= 6.72 && t <= 7.36
      ? Math.min(smooth((t - 6.72) / 0.18), 1 - smooth((t - 7.12) / 0.24))
      : 0;
    const vault2K = t >= 12.24 && t <= 12.84
      ? Math.min(smooth((t - 12.24) / 0.18), 1 - smooth((t - 12.60) / 0.24))
      : 0;
    const vaultK = Math.max(vault1K, vault2K);
    const rollK = t >= 8.95 && t <= 9.82
      ? Math.min(smooth((t - 8.95) / 0.20), 1 - smooth((t - 9.48) / 0.34))
      : 0;
    const quayK = t >= 9.75 && t < T_STAGE3
      ? smooth((t - 9.75) / 0.45)
      : 0;
    const riverChasmK = t >= T_STAGE3 && t <= 12.05
      ? Math.min(smooth((t - T_STAGE3) / 0.28), 1 - smooth((t - 11.65) / 0.40))
      : 0;
    const clashK = t >= 12.62 && t <= 14.00
      ? Math.min(smooth((t - 12.62) / 0.30), 1 - smooth((t - 13.56) / 0.44))
      : 0;

    const trailDist = 3.40
      - omenK * 0.15
      - slideK * 0.22
      - clashK * 0.45
      + riverChasmK * 0.72
      - rollK * 0.18
      + quayK * 0.45;
    const sideOff = hr.stage === 1
      ? 0.85 + omenK * 0.15
      : hr.stage === 2
        ? 0.48 - slideK * 0.24 + Math.max(-0.4, Math.min(0.4, -hx * 0.25))
        : hr.stage === 3
          ? 0.55 + riverChasmK * 1.15 + clashK * 0.65
          : 0.72;
    const camY = 1.04
      + hy * 0.72
      + omenK * 0.04
      - slideK * 0.48
      + vaultK * 0.52
      + quayK * 0.75
      + riverChasmK * 0.28
      + clashK * 0.08
      - rollK * 0.14;

    const rearBase: [number, number, number] = [
      hx - fwdX * trailDist + rightX * sideOff,
      camY,
      hz - fwdZ * trailDist + rightZ * sideOff,
    ];
    const lookDist = hr.stage === 2 || hr.stage === 3 ? 9.5 - clashK * 1.5 : 7.4;
    const rearLook: [number, number, number] = [
      hx + fwdX * lookDist - rightX * (0.14 + clashK * 0.36),
      1.52 + hy * 0.80 + omenK * 0.52 - slideK * 0.46 - vaultK * 0.14 - quayK * 0.85 + riverChasmK * 0.10 - clashK * 0.06,
      hz + fwdZ * lookDist - rightZ * (0.14 + clashK * 0.36),
    ];

    let chaseBase: [number, number, number] = rearBase;
    let chaseLook: [number, number, number] = rearLook;

    // Stage 1 Signature Side-3/4 Panic Wave Camera (2.00..3.40s): rides inward-West ahead looking back-diagonally past her sprinting silhouette straight into the 3.75m curling tsunami!
    if (panicK > 0.001 && hr.stage === 1) {
      const panicBase: [number, number, number] = [
        hx + fwdX * 1.35 + rightX * 4.50,
        0.96 + hy * 0.65,
        hz + fwdZ * 1.35 + rightZ * 4.50,
      ];
      const panicLook: [number, number, number] = [
        hx - fwdX * 2.15 - rightX * 0.55,
        1.56 + hy * 0.65,
        hz - fwdZ * 2.15 - rightZ * 0.55,
      ];
      const a0 = Math.atan2(rearBase[0] - hx, rearBase[2] - hz);
      const a1 = Math.atan2(panicBase[0] - hx, panicBase[2] - hz);
      let da = a1 - a0;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const ang = a0 + da * panicK;
      const rad = lerp(Math.hypot(rearBase[0] - hx, rearBase[2] - hz), Math.hypot(panicBase[0] - hx, panicBase[2] - hz), panicK);
      chaseBase = [hx + Math.sin(ang) * rad, lerp(rearBase[1], panicBase[1], panicK), hz + Math.cos(ang) * rad];
      chaseLook = [lerp(rearLook[0], panicLook[0], panicK), lerp(rearLook[1], panicLook[1], panicK), lerp(rearLook[2], panicLook[2], panicK)];
    }

    // Stage 4 Low Heroic Upward-Tilted Climax & Freeze Frame Two-Shot (100% unobstructed 3-storey White Gate Tower dead center!)
    const pushU = t > FREEZE_T_START ? smooth((t - FREEZE_T_START) / (FREEZE_T_END - FREEZE_T_START)) : 0;
    const stBase: [number, number, number] = [0.20, lerp(1.24, 1.16, pushU), lerp(8.35, 7.65, pushU)];
    const stLook: [number, number, number] = [0.10, lerp(1.62, 1.78, pushU), lerp(-2.6, -3.5, pushU)];
    const mix3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [
      lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k),
    ];

    let base: [number, number, number] = [...chaseBase];
    let look: [number, number, number] = [...chaseLook];
    let baseFov = 54.5 - omenK * 5.0 + panicK * 3.5 + slideK * 5.5 + riverChasmK * 4.5 - clashK * 7.8;

    if (t >= 16.15 && t < 17.35) {
      const k = smooth((t - 16.15) / 1.20);
      const a0 = Math.atan2(chaseBase[0] - hx, chaseBase[2] - hz);
      const a1 = Math.atan2(stBase[0] - hx, stBase[2] - hz);
      let da = a1 - a0;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const ang = a0 + da * k;
      const rad = lerp(Math.max(3.6, Math.hypot(chaseBase[0] - hx, chaseBase[2] - hz)), Math.max(6.2, Math.hypot(stBase[0] - hx, stBase[2] - hz)), k);
      const orbitBase: [number, number, number] = [hx + Math.sin(ang) * rad, lerp(chaseBase[1], stBase[1], k), hz + Math.cos(ang) * rad];
      const settleK = smooth((k - 0.55) / 0.45);
      base = mix3(orbitBase, stBase, settleK);
      look = mix3([hx + fwdX * 3.2, 1.44 + hy * 0.65, hz + fwdZ * 3.2], stLook, smooth(k));
      baseFov = lerp(54.5, 47.5, k);
    } else if (t >= 17.35) {
      base = stBase;
      look = stLook;
      baseFov = lerp(47.5, 45.0, pushU);
    }

    // Per-Stage Wall & Pier Clearance Solver (each stage enforces its OWN geometry bounds!)
    if (hr.stage === 1 || hr.stage === 4) {
      base[0] = Math.max(-18.5, Math.min(17.8, base[0]));
      base[2] = Math.max(-17.4, Math.min(18.0, base[2]));
      if (base[0] > -9.6 && base[0] < 5.7 && base[2] < -11.9) base[2] = -11.9;
      if (base[0] > 15.8 && base[2] < -13.9) base[0] = 15.8;
      if (base[0] > 10.0 && base[2] > 8.1) {
        if (base[2] - 8.1 < base[0] - 10.0) base[2] = 8.1;
        else base[0] = 10.0;
      }
      if (base[0] < -10.0 && base[2] > 8.1) {
        if (base[2] - 8.1 < -10.0 - base[0]) base[2] = 8.1;
        else base[0] = -10.0;
      }
      if (Math.abs(base[0] - DRUM_POS.x) < 1.35 && Math.abs(base[2] - DRUM_POS.z) < 1.35) {
        base[1] = Math.max(base[1], 1.85);
      }
    } else if (hr.stage === 2) {
      // Stage 2 Street clear width is [-5.2, +5.2] -> clamp camera strictly inside [-3.1, +3.1] (>= 2.1m clear of all shopfronts!)
      base[0] = Math.max(-3.1, Math.min(3.1, base[0]));
      base[2] = Math.max(-31.0, Math.min(34.5, base[2]));
    } else {
      // Stage 3 Frozen Si River clear channel between bridge piers is [-4.3, +4.3] -> clamp camera strictly inside [-3.3, +3.3]!
      base[0] = Math.max(-3.3, Math.min(3.3, base[0]));
      base[2] = Math.max(-31.0, Math.min(31.2, base[2]));
    }

    const runK = t > 1.15 && t < 16.85 ? clamp01(hr.speed / 9.2) : 0;
    const fov = baseFov + runK * 6.8;
    const swayAmt = runK * 0.044;
    base[0] += Math.sin(t * 8.4) * swayAmt;
    base[1] += Math.cos(t * 12.2 + 0.6) * swayAmt * 0.78;
    const rollEnv = t > 1.18 && t < 16.50 ? 1.0 : 0.0;
    const rawRoll = -hr.curv * hr.speed * 0.015 + slideK * 0.068 - panicK * 0.045;
    const roll = Math.max(-0.11, Math.min(0.11, rawRoll)) * rollEnv;

    return { base, look, fov, roll };
  }

  /** Build continuous 20.60s CineShotPlayer envelope with dynamic stormy->golden exposure, speedBlur, and 5 signature optical impulses! */
  private startShiftCineShot() {
    const H = () => this.camHeroAnchor;
    const focusHeroBox = () => {
      const h = H();
      return {
        min: [h.x - 1.8, -0.3, h.z - 2.0] as const,
        max: [h.x + 1.8, 2.7, h.z + 2.0] as const,
        margin: 0.14,
      };
    };
    const focusClashBox = () => {
      const h = H();
      return {
        min: [h.x - 2.4, -0.3, h.z - 8.0] as const,
        max: [h.x + 2.4, 2.9, h.z + 2.2] as const,
        margin: 0.14,
      };
    };
    const focusStandoffBox = () => ({
      min: [-4.4, -0.3, -1.8] as const,
      max: [4.6, 2.8, 3.4] as const,
      margin: 0.16,
    });
    const chaseBase = () => this.evalChaseCamFrame(this.shiftT).base;
    const chaseLook = () => this.evalChaseCamFrame(this.shiftT).look;

    const knots: CineShotKnot[] = [
      // 0.00s: Enter from live combat camera into stormy low-angle Omen
      {
        t: 0.00,
        base: 'normal',
        look: 'normal',
        fov: 'normal',
        hold: true,
        lens: { aperture: 0.0, bgScale: 0.30, exposure: 1.0, halation: 0.18, grain: 0.10, vignette: 0.12, speedBlur: 0, letterbox: 0.0 },
      },
      // 0.65s: Stormy high-contrast cinema optics locked ON before Ice-Dam detonation!
      {
        t: 0.65,
        base: chaseBase,
        look: chaseLook,
        fov: 50,
        lens: { focusBox: focusHeroBox, aperture: 0.34, bgScale: 0.28, exposure: 0.84, halation: 0.32, grain: 0.16, vignette: 0.26, speedBlur: 0.08, letterbox: 1.0 },
      },
      // 1.35s: Full kinetic sprint blur + deep storm contrast as 4.2m Tsunami tears out of dam!
      {
        t: 1.35,
        base: chaseBase,
        look: chaseLook,
        fov: 59,
        lens: { focusBox: focusHeroBox, aperture: 0.36, bgScale: 0.30, exposure: 0.81, halation: 0.34, grain: 0.16, vignette: 0.28, speedBlur: 0.26, letterbox: 1.0 },
      },
      // 5.45s: Stage 2 ★ Beat 1 Ankle-Height Slide under Crimson Tavern Archway!
      {
        t: 5.45,
        base: chaseBase,
        look: chaseLook,
        fov: 65,
        lens: { focusBox: focusHeroBox, aperture: 0.40, bgScale: 0.34, exposure: 0.85, halation: 0.36, grain: 0.16, vignette: 0.30, speedBlur: 0.38, letterbox: 1.0 },
      },
      // 6.40s: Stage 2 Street lantern contrast optics
      {
        t: 6.40,
        base: chaseBase,
        look: chaseLook,
        fov: 61,
        lens: { focusBox: focusHeroBox, aperture: 0.36, bgScale: 0.28, exposure: 0.88, halation: 0.34, grain: 0.15, vignette: 0.26, speedBlur: 0.24, letterbox: 1.0 },
      },
      // 11.20s: Stage 3 Wide-Open Frozen Si River Gorge optics
      {
        t: 11.20,
        base: chaseBase,
        look: chaseLook,
        fov: 62,
        lens: { focusBox: focusHeroBox, aperture: 0.32, bgScale: 0.24, exposure: 0.86, halation: 0.32, grain: 0.15, vignette: 0.24, speedBlur: 0.22, letterbox: 1.0 },
      },
      // 13.25s: Stage 3 ★ Beat 3 Close-Quarters Stone Arch Bridge Boss Duel!
      {
        t: 13.25,
        base: chaseBase,
        look: chaseLook,
        fov: 52,
        lens: { focusBox: focusClashBox, aperture: 0.34, bgScale: 0.24, exposure: 0.90, halation: 0.38, grain: 0.15, vignette: 0.26, speedBlur: 0.18, letterbox: 1.0 },
      },
      // 16.92s: Stage 4 Drum Dais skid-plant -> smooth transition to Standoff two-shot focusBox
      {
        t: 16.92,
        base: chaseBase,
        look: chaseLook,
        fov: 48,
        lens: { focusBox: focusStandoffBox, aperture: 0.32, bgScale: 0.22, exposure: 0.86, halation: 0.36, grain: 0.14, vignette: 0.24, speedBlur: 0.08, letterbox: 1.0 },
      },
      // 17.60s: ★ Beat 4 Golden Wave-Split -> warm crisp highlight lift (ZERO whiteout!)
      {
        t: 17.60,
        base: chaseBase,
        look: chaseLook,
        fov: 47.2,
        lens: { focusBox: focusStandoffBox, aperture: 0.28, bgScale: 0.18, exposure: 0.94, halation: 0.26, grain: 0.13, vignette: 0.20, speedBlur: 0.0, letterbox: 1.0 },
      },
      // 18.55s: Iconic Hero Freeze Frame start (1.10s hold) — White Gate Tower 3-storey golden lights snap ON, rich cinema contrast!
      {
        t: FREEZE_T_START,
        base: chaseBase,
        look: chaseLook,
        fov: 46.5,
        hold: true,
        lens: { focusBox: focusStandoffBox, aperture: 0.26, bgScale: 0.14, exposure: 0.96, halation: 0.24, grain: 0.12, vignette: 0.18, speedBlur: 0.0, letterbox: 1.0 },
      },
      // 19.65s: Freeze Frame gentle push-in end -> crisp 0.95s pull-back to live Phase-2 combat!
      {
        t: FREEZE_T_END,
        base: chaseBase,
        look: chaseLook,
        fov: 45.0,
        hold: true,
        lens: { focusBox: focusStandoffBox, aperture: 0.24, bgScale: 0.14, exposure: 0.96, halation: 0.22, grain: 0.12, vignette: 0.16, speedBlur: 0.0, letterbox: 1.0 },
      },
      // 20.60s: Smooth pull-back to live Phase-2 combat camera, zero black screen, CineLens zeroed!
      {
        t: SHIFT_DUR,
        base: 'normal',
        look: 'normal',
        fov: 'normal',
        hold: true,
        lens: { aperture: 0, bgScale: 0, exposure: 1.0, halation: 0, grain: 0, vignette: 0, speedBlur: 0, letterbox: 0 },
      },
    ];

    const impulses: CineShotImpulse[] = [
      // 1) 1.18s Stage 1 NE Ice-Dam Detonation!
      { kind: 'shockwave', at: 1.18, dur: 0.54, x: 0.50, y: 0.56, r0: 0.05, r1: 1.12, width: 0.09, amp: 0.055 },
      { kind: 'flare',     at: 1.18, dur: 0.46, anamorphic: 0.72, anamorphicY: 0.56, halationBoost: 0.36, chroma: 0.26 },
      { kind: 'exposure',  at: 1.18, dur: 0.26, target: 1.42, attack: 0.18 },
      // 2) 5.26s Stage 2 Collapsing Crimson Tavern Archway Slam!
      { kind: 'shockwave', at: 5.26, dur: 0.46, x: 0.50, y: 0.52, r0: 0.04, r1: 0.96, width: 0.08, amp: 0.042 },
      { kind: 'flare',     at: 4.92, dur: 0.42, anamorphic: 0.58, anamorphicY: 0.56, halationBoost: 0.26, chroma: 0.18 },
      // 3) 13.38s Stage 3 ★ Beat 3 Close-Quarters Stone Arch Bridge Boss Clash!
      { kind: 'shockwave', at: 13.38, dur: 0.50, x: 0.50, y: 0.50, r0: 0.04, r1: 1.04, width: 0.085, amp: 0.052 },
      { kind: 'flare',     at: 13.38, dur: 0.44, anamorphic: 0.82, anamorphicY: 0.50, halationBoost: 0.44, chroma: 0.30 },
      { kind: 'exposure',  at: 13.38, dur: 0.24, target: 1.38, attack: 0.16 },
      // 4) 17.60s Stage 4 ★ Beat 4 Golden Wave-Split Climax (clears well before 18.55s Freeze Frame!)
      { kind: 'shockwave', at: 17.60, dur: 0.54, x: 0.48, y: 0.46, r0: 0.04, r1: 1.15, width: 0.09, amp: 0.060 },
      { kind: 'flare',     at: 17.60, dur: 0.42, anamorphic: 0.70, anamorphicY: 0.46, halationBoost: 0.24, chroma: 0.22 },
      { kind: 'exposure',  at: 17.60, dur: 0.22, target: 1.24, attack: 0.16 },
      // 5) 18.55s White Gate Tower 3-Storey Golden Reveal (subtle warm halation shimmer, ZERO whiteout!)
      { kind: 'flare',     at: 18.55, dur: 0.48, anamorphic: 0.36, anamorphicY: 0.64, halationBoost: 0.14, chroma: 0.0 },
    ];

    this.cineShot.start(knots, {
      impulses,
      skipAfter: 0.45,
      driveLens: true,
      holdUi: true,
    });
  }

  /**
   * Build 1-DC flanking corridor speed landmarks along the OUTSIDE edges of East, North & West lanes!
   * Positioned >= 2.2m laterally off the running centerline so they stream past BOTH left & right lens edges
   * with high-speed radial parallax while NEVER crossing in front of Liu Bai!
   */
  private buildForegroundFlybyPosts(): VoxelBoxBatch {
    const batch = new VoxelBoxBatch(64, {
      name: 'baimenFlybyPosts',
      emissive: false,
      shade: true,
      transparent: false,
      depthWrite: true,
      renderOrder: 6,
    });
    batch.reset();
    const addBannerPost = (x: number, z: number, flagDx: number, flagDz: number) => {
      batch.push(x, 1.55, z, 0.065, 1.55, 0.065, 0x26201c, 0x443832, 0x120e0c);
      batch.push(x + flagDx, 2.55, z + flagDz, Math.abs(flagDx) + 0.06, 0.26, Math.abs(flagDz) + 0.06, 0x821e1c, 0xa82a26, 0x3c0c0c);
    };
    const addLanternPost = (x: number, z: number, armDx: number, armDz: number) => {
      batch.push(x, 1.40, z, 0.065, 1.40, 0.065, 0x242c34, 0x424e58, 0x12161c);
      batch.push(x + armDx * 0.5, 2.58, z + armDz * 0.5, Math.abs(armDx) * 0.55 + 0.05, 0.05, Math.abs(armDz) * 0.55 + 0.05, 0x242c34, 0x9ab0c0, 0x12161c);
      batch.push(x + armDx, 2.32, z + armDz, 0.09, 0.15, 0.09, 0x74221a, 0x963024, 0x2c0e0c);
    };
    const addLowMerlon = (x: number, z: number) => {
      batch.push(x, 0.44, z, 0.22, 0.44, 0.22, 0x5c6a76, 0xb6c8d6, 0x2c3640);
    };

    // East Rampart outer-wall speed markers (hero at x≈15.2, inward camera at x≈11.5..14 -> markers strictly on outer wall x=18.4!)
    for (const z of [-8.4, -4.2, 0.2, 4.4]) {
      addBannerPost(18.4, z, -0.34, 0);
    }
    addLanternPost(18.2, -6.2, -0.28, 0);
    addLanternPost(18.2,  2.4, -0.28, 0);

    // South Apron outer-wall speed markers (hero at z≈12.6, inward camera at z≈11.5 -> markers strictly on outer South wall z=16.0!)
    for (const x of [6.4, 2.2, -2.2, -6.4]) {
      addBannerPost(x, 16.0, 0, -0.34);
    }
    addLanternPost(-0.4, 15.8, 0, -0.28);

    // West Rampart outer-wall speed markers (hero at x≈-16.6, inward camera at x≈-15.6 -> markers strictly on outer West wall x=-19.3!)
    for (const z of [4.0, -0.8, -5.8, -10.5]) {
      addBannerPost(-19.3, z, 0.34, 0);
    }
    addLanternPost(-19.1, -3.2, 0.28, 0);
    addLanternPost(-19.1, -8.2, 0.28, 0);

    // North Corridor outer-side speed markers (hero at z≈-5.6, inward camera at z≈-4.6 -> markers strictly on Tower side z=-9.6!)
    for (const x of [-6.0, -1.6, 2.8]) {
      addLanternPost(x, -9.6, 0, 0.28);
    }
    addLowMerlon(-3.8, -9.5);
    addLowMerlon( 0.6, -9.5);

    batch.commit();
    return batch;
  }

  /** Lazily build Stage 2 (Xiapi Flooded Market Street) and Stage 3 (Frozen Si River Gorge) on shift start -> 0 Phase-1 overhead! */
  private ensureChaseStagesBuilt() {
    if (!this.streetStage) {
      this.streetStage = buildXiapiStreetStage();
      this.group.add(this.streetStage.group);
    }
    if (!this.riverStage) {
      this.riverStage = buildSiRiverGorgeStage();
      this.group.add(this.riverStage.group);
    }
  }

  /** Deterministically restore every saved base-arena child (walls, floor, vista, props, foes) -> 100% identical Phase-2 layout! */
  private restoreBaseArenaVisibility() {
    for (const [obj, vis] of this.baseArenaSavedVis) {
      obj.visible = vis;
    }
    this.baseArenaSavedVis.clear();
    if (this.streetStage) this.streetStage.group.visible = false;
    if (this.riverStage) this.riverStage.group.visible = false;
    this.stageChaseLight.intensity = 0;
    this.floodWave.group.position.y = 0;
    this.drumGroup.visible = true;
    this.iceDamGroup.visible = !this.damShattered;
    if (this.staticSlabs) this.staticSlabs.visible = true;
    for (const fl of this.floes) fl.mesh.visible = fl.state !== 'hidden' && fl.state !== 'sunk';
    this.activeStage = 4;
  }

  /** Switch visible world cleanly among Stage 1 (White Gate Tower), Stage 2 (Xiapi Street), Stage 3 (Si River Gorge), and Stage 4 (Flooded White Gate Tower)! */
  private applyStageVisibility(stage: 1 | 2 | 3 | 4) {
    const prev = this.activeStage;
    const isCut = prev !== stage;
    this.activeStage = stage;
    this.ensureChaseStagesBuilt();

    const offArena = stage === 2 || stage === 3;
    const heroRoot = this.host.heroActor?.()?.root ?? null;
    const bossRoot = this.host.bossActor?.()?.root ?? null;

    if (offArena) {
      if (this.baseArenaSavedVis.size === 0) {
        for (const ch of this.host.root.children) {
          if (ch === this.group || ch === heroRoot || ch === bossRoot) continue;
          this.baseArenaSavedVis.set(ch, ch.visible);
          ch.visible = false;
        }
      }
      this.drumGroup.visible = false;
      this.iceDamGroup.visible = false;
      if (this.staticSlabs) this.staticSlabs.visible = false;
      for (const fl of this.floes) fl.mesh.visible = false;
      this.towerDarkMask.mesh.visible = false;
      this.flybyPosts.mesh.visible = false;
      this.flotsamBatch.mesh.visible = false;
      this.overtopCurtain.group.visible = false;
      this.towerGlowLight.intensity = 0;
      if (this.streetStage) this.streetStage.group.visible = stage === 2;
      if (this.riverStage) this.riverStage.group.visible = stage === 3;
    } else {
      for (const [obj, vis] of this.baseArenaSavedVis) obj.visible = vis;
      this.baseArenaSavedVis.clear();
      if (this.streetStage) this.streetStage.group.visible = false;
      if (this.riverStage) this.riverStage.group.visible = false;
      this.stageChaseLight.intensity = 0;
      this.drumGroup.visible = true;
      this.iceDamGroup.visible = !this.damShattered;
      if (this.staticSlabs) this.staticSlabs.visible = true;
      for (const fl of this.floes) fl.mesh.visible = fl.state !== 'hidden' && fl.state !== 'sunk';
    }

    if (isCut) {
      this.pendingCameraCut = true;
      this.choreo.snapClothOnCut();
      slashArc.clear();
      if (this.frozenShiftT === null) {
        this.waterSplash.clear();
        this.iceFx.clear();
      }
    }
  }

  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.activeStage = 1;
    this.ensureChaseStagesBuilt();
    this.restoreBaseArenaVisibility();
    this.activeStage = 1;
    this.damShattered = false;
    this.slabsStarted = false;
    this.stepCue = 0;
    this.overtopShown = false;
    this.floe2EarlySpawned = false;
    this.floesSpawned = false;
    this.surgeSprayT = 0;
    this.waveSprayT = 0;
    this.crackJetT = 0;
    this.beat2DipFired = false;
    this.beat4SplitBurstFired = false;
    this.towerLitFired = false;
    this.flotsamTime = 0;
    this.waterSplash.clear();
    this.iceFx.clear();
    this.choreo.reset();
    this.initFlotsam();
    this.frozenShiftT = null;
    this.pendingCameraCut = true;

    this.host.hideBossBanner?.();
    this.host.onShiftStart?.();
    this.host.setHeroInv(30);

    // Position Hero & Feng Han on their deterministic start anchors
    const h0 = evalHeroRoute(0);
    this.camHeroAnchor.set(h0.x, h0.y, h0.z);
    this.camJumpY = 0;
    this.host.placeHeroSafe(h0.x, h0.z);
    const ha = this.host.heroActor?.();
    if (ha) {
      if (ha.act) { ha.act.cancel(); ha.act = null; }
      ha.body.scale.set(1, 1, 1);
      ha.off.set(0, 0, 0);
      ha.root.visible = true;
      ha.yaw = h0.yaw;
      ha.root.rotation.y = h0.yaw;
    }
    const b0 = evalBossRoute(0);
    this.placeBossAt(b0.x, b0.y, b0.z, b0.yaw);
    const ba = this.host.bossActor?.();
    if (ba) {
      if (ba.act) { ba.act.cancel(); ba.act = null; }
      ba.body.scale.set(1, 1, 1);
      ba.off.set(0, 0, 0);
      ba.root.visible = true;
    }

    // 4 In-Motion Multi-Stage Chase QTE Prompts:
    //   0 = DASH (5.18s · Stage 2 Xiapi Street: Ankle-height slide under collapsing 2-storey Crimson Tavern Archway)
    //   1 = JUMP (10.85s · Stage 3 Si River Gorge: Soaring leap across rapids onto Giant Glowing Cyan River Ice Floe)
    //   2 = SLASH (13.28s · Stage 3 Stone Arch Bridge: Close-quarters running cleave through Feng Han's 7-blade storm!)
    //   3 = HOLD-RELEASE (16.88 / 17.60s · Stage 4 White Gate Tower: Golden wave-split against 3.6m Tsunami & plunging Feng Han!)
    if (this.qte) {
      const resolveBeat = (idx: number, hit: boolean) => {
        const hr = evalHeroRoute(this.shiftT);
        if (idx === 3 && hit) hitstop(0.04);
        this.choreo.onBeatResolve(idx, hit, this.host.heroActor?.() ?? null, V3(hr.x, hr.y, hr.z));
      };
      this.qte.start(
        [
          {
            id: 'baimen_dash',
            at: 5.18,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.46,
            window: 0.72,
            color: 0x74d8ff,
            onHit: () => resolveBeat(0, true),
            onMiss: () => resolveBeat(0, false),
          },
          {
            id: 'baimen_jump',
            at: 10.85,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.46,
            window: 0.72,
            color: 0x8cf4c8,
            onHit: () => resolveBeat(1, true),
            onMiss: () => resolveBeat(1, false),
          },
          {
            id: 'baimen_slash',
            at: 13.28,
            btn: 'attack',
            kind: 'tap',
            slowScale: 0.46,
            window: 0.72,
            color: 0x9ceeff,
            onHit: () => resolveBeat(2, true),
            onMiss: () => resolveBeat(2, false),
          },
          {
            id: 'baimen_split',
            prepAt: 16.88,
            at: 17.60,
            btn: 'attack',
            kind: 'hold_release',
            slowScale: 0.34,
            window: 0.90,
            color: 0xffe070,
            onHit: () => resolveBeat(3, true),
            onMiss: () => resolveBeat(3, false),
          },
        ],
        {
          seenKey: 'baimen_flood',
          slowScale: 0.46,
          hitstopDur: 0,
          defaultWindow: 0.72,
          firstWindow: 1.05,
          skipAfter: 0.45,
          missDamage: 6,
          onVibrate: this.host.onVibrate,
          onMissDamage: this.host.onQteMissDamage,
          onComplete: this.host.onQteComplete,
        },
      );
      if (this.qteMode !== null) this.qte.setDebugMode(this.qteMode);
    }

    // Hold hero under CineActing choreography control during shift (runs right after hero.a.update(dt)!)
    this.host.setHeroScriptPose?.(() => {
      const actor = this.host.heroActor?.();
      if (!actor) return;
      const r = evalHeroRoute(this.shiftT);
      this.choreo.applyHeroFrame(this.shiftT, actor, r, this.shiftDur, this.frozenShiftT !== null);
    });

    this.startShiftCineShot();
    cue('snowWind', 0.95);
    cue('roar', 0.85);
    shake(0.30 * TUNE.shake);
  }

  private placeBossAt(x: number, y: number, z: number, yaw: number) {
    this.host.setBossPos?.(x, y, z, yaw);
    const ba = this.host.bossActor?.();
    if (ba) {
      ba.home.set(x, y, z);
      ba.root.position.set(x, y, z);
      ba.yaw = yaw;
      ba.root.rotation.y = yaw;
    }
  }

  skipShift() {
    if (!this.shiftActive) return;
    if (this.qte?.active) this.qte.finish(true);
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    slashArc.clear();
    worldCamera.up.set(0, 1, 0);
    this.restoreBaseArenaVisibility();
    this.host.hideBossBanner?.();
    this.host.setHeroScriptPose?.(null);

    if (!this.damShattered) this.doShatterDam();
    this.overtopCurtain.group.visible = false;
    this.waterArch.group.visible = false;
    this.floodWave.group.visible = false;
    this.flotsamBatch.mesh.visible = false;
    this.chaseHazardBatch.mesh.visible = false;
    this.stormDebris.batch.mesh.visible = false;
    this.towerDarkMask.mesh.visible = false;
    this.flybyPosts.mesh.visible = false;
    this.waterSplash.clear();
    this.iceFx.setCrackProgress(-1, 0);
    this.choreo.reset();
    this.setExteriorFloodY(EXTERIOR_P2_Y);
    this.setVistaEvents(SHIFT_DUR);
    this.towerGlowLight.intensity = 3.8;
    if (this.staticSlabs) {
      this.staticSlabs.parent?.remove(this.staticSlabs);
      this.staticSlabs.geometry.dispose();
      this.staticSlabs = null;
    }
    const coll = this.host.sp.fixed?.collapsible ?? [];
    for (const r of coll) this.host.grid.setPit(r, 'water');
    for (const ws of this.waveSlabs) {
      if (ws.piece && ws.piece.state !== 'gone') this.host.blocks.removePiece(ws.piece);
      ws.sunk = true;
    }
    this.spawnFloatingFloes(true);
    this.host.refreshNav();
    // Place hero & boss safely on dry stone matching post-freeze finish
    const hf = evalHeroRoute(SHIFT_DUR);
    this.host.placeHeroSafe(hf.x, hf.z);
    const ha = this.host.heroActor?.();
    if (ha) ha.body.position.set(0, 0, 0);
    const bf = evalBossRoute(SHIFT_DUR);
    this.placeBossAt(bf.x, 0, bf.z, bf.yaw);
    this.ensureHeroSafe();
    this.host.ensureFoesDry();

    this.shiftActive = false;
    this.shifted = true;
    this.frozenShiftT = null;
    this.pendingCameraCut = true;
    this.host.onShiftEnd?.();
    this.host.setHeroInv(1.0);
  }

  /** QA helper: pause/hold shift timeline at an exact timestamp (or resume with null). */
  freezeShiftAt(t: number | null) {
    const prevT = this.shiftT;
    if (t != null) {
      if (!this.shiftActive) {
        this.shifted = false;
        this.startShift();
      }
      this.frozenShiftT = t;
      if (Math.abs(t - prevT) > 0.12) {
        this.pendingCameraCut = true;
        // Clear any lingering transient slash cubes when scrubbing between distant frozen timestamps!
        slashArc.clear();
      }
      this.shiftT = Math.max(0, Math.min(this.shiftDur - 0.02, t));
      this.cineShot.setTime(this.shiftT);
      this.updateShiftVisuals(this.shiftT, 0.001);
      // In frozen timestamp inspection, remove slabs whose perimeter-synced sink time already elapsed by shiftT
      for (const ws of this.waveSlabs) {
        if (this.shiftT >= ws.sinkAt && ws.piece && ws.piece.state !== 'gone') {
          this.host.blocks.removePiece(ws.piece);
          ws.sunk = true;
        }
      }
      this.cineShot.syncLensNow();
    } else {
      this.frozenShiftT = null;
    }
  }

  /** Build 1-draw-call dark cold-slate shutter panels flush over White Gate Tower's exact lit windows & eaves lanterns so they snap ON dramatically at Freeze Frame! */
  private buildTowerUnlitMask(): VoxelBoxBatch {
    const batch = new VoxelBoxBatch(24, {
      name: 'baimenTowerUnlitMask',
      emissive: false,
      shade: true,
      transparent: false,
      depthWrite: true,
      renderOrder: 3,
    });
    const C = 0.07;
    // Query exact White Gate Tower block rect from host ShapePlan so coordinates match xp_infill.ts voxel-for-voxel!
    const towerBlock = this.host.sp.solid.find(r => r.z0 < -15 && (r.x1 - r.x0) >= 9.0);
    const qx0 = towerBlock ? Math.round(towerBlock.x0 / C) * C : -8.82;
    const qz0 = towerBlock ? Math.round(towerBlock.z0 / C) * C : -18.62;
    const wc = towerBlock ? Math.round(towerBlock.x1 / C) - Math.round(towerBlock.x0 / C) : 196;
    const dc = towerBlock ? Math.round(towerBlock.z1 / C) - Math.round(towerBlock.z0 / C) : 84;
    const hx0 = 6, hx1 = wc - 1 - 6;
    const hz0 = -36 + 6, hz1 = dc - 1 - 8;
    const gx = Math.floor((hx0 + hx1) * 0.5);
    const s2z1 = hz1 - 8;
    const s3z1 = s2z1 - 8;
    const addCellBox = (cx0: number, cy0: number, cz0: number, cx1: number, cy1: number, cz1: number, col: number) => {
      const wx = qx0 + ((cx0 + cx1 + 1) * 0.5) * C;
      const wy = ((cy0 + cy1 + 1) * 0.5) * C;
      const wz = qz0 + ((cz0 + cz1 + 1) * 0.5) * C;
      const hx = ((cx1 - cx0 + 1) * 0.5) * C;
      const hy = ((cy1 - cy0 + 1) * 0.5) * C;
      const hz = ((cz1 - cz0 + 1) * 0.5) * C;
      batch.push(wx, wy, wz, hx, hy, hz, col, 0x26323e, 0x10171e);
    };
    batch.reset();
    // 1st-storey 4 south windows + gate plaque (flush over glowing face hz1..hz1+2!)
    for (const wx of [gx - 42, gx - 24, gx + 24, gx + 42]) {
      addCellBox(wx - 7.8, 24.2, hz1 - 0.5, wx + 7.8, 39.8, hz1 + 2.4, 0x18222c);
    }
    addCellBox(gx - 6.8, 45.2, hz1 + 1.0, gx + 6.8, 49.8, hz1 + 3.4, 0x202c38);
    // 1st-storey west & east side facade windows
    const sideWz = Math.floor((hz0 + hz1) * 0.62);
    addCellBox(hx0 - 1.2, 25.5, sideWz - 6.5, hx0 + 1.2, 38.5, sideWz + 6.5, 0x18222c);
    addCellBox(hx1 - 1.2, 25.5, sideWz - 6.5, hx1 + 1.2, 38.5, sideWz + 6.5, 0x18222c);
    // 1st-storey 4 hanging eaves lanterns
    for (const lx of [gx - 52, gx - 18, gx + 18, gx + 52]) {
      addCellBox(lx - 2.6, 43.5, hz1 + 3.4, lx + 2.6, 49.6, hz1 + 8.8, 0x1d2630);
    }
    // 2nd-storey 3 windows (flush over s2z1)
    for (const wx of [gx - 28, gx, gx + 28]) {
      addCellBox(wx - 7.8, 68.2, s2z1 - 0.5, wx + 7.8, 81.8, s2z1 + 2.4, 0x18222c);
    }
    // 3rd-storey center window (flush over s3z1)
    addCellBox(gx - 8.8, 99.2, s3z1 - 0.5, gx + 8.8, 110.8, s3z1 + 2.4, 0x18222c);
    batch.commit();
    return batch;
  }

  /** Drive distant outer-wall watchtower lanterns going out East -> West (during West leg!) & unidirectional westward ice drift! */
  private setVistaEvents(t: number) {
    const floatMesh = this.host.root.getObjectByName('baimenVistaFloat');
    if (floatMesh) {
      if (t < 0.25) floatMesh.userData.driftSpeed = 0;
      else if (t < 1.55) floatMesh.userData.driftSpeed = -1.35;
      else if (t < FREEZE_T_START) floatMesh.userData.driftSpeed = -2.85;
      else floatMesh.userData.driftSpeed = -0.35;
    }
    const watchObj = this.host.root.getObjectByName('baimenFarWatchLights');
    if (watchObj && watchObj instanceof THREE.Mesh) {
      // 5 beacons extinguish sequentially across the West & South sweep (12.5..18.5s)
      const offTimes = [12.6, 14.0, 15.4, 16.8, 18.2];
      let litRemaining = 0;
      for (let i = 0; i < offTimes.length; i++) {
        if (t < offTimes[i]) litRemaining++;
      }
      const idxPer = Number(watchObj.userData.indicesPerBox) || 30;
      watchObj.geometry.setDrawRange(0, litRemaining * idxPer);
      watchObj.visible = litRemaining > 0;
    }
  }

  private setExteriorFloodY(y: number) {
    const ext = this.host.root.getObjectByName('baimenExteriorFlood');
    if (ext) ext.position.y = y;
  }

  private initFlotsam() {
    this.flotsam = [];
    // Seed 14 low-floating wet stone bricks along the wall-top channels (lifted <= 0.28m by the wave, tilted slightly, drifting West, colliding, slowly sinking!)
    const specs: ReadonlyArray<readonly [number, number]> = [
      [14.2, -5.4], [12.8,  2.8], [11.2, -1.6], [ 9.5,  3.4],
      [ 8.2, -6.2], [ 6.4,  2.4], [ 5.2, -2.8], [ 3.8,  3.2],
      [ 2.5, -6.6], [ 1.2,  2.8], [-0.8, -5.8], [-2.4,  3.4],
      [-4.2, -4.6], [-6.0,  2.6],
    ];
    for (let i = 0; i < specs.length; i++) {
      const [x, z] = specs[i];
      const hx = 0.28 + (i % 2) * 0.08;
      const hy = 0.065;
      const hz = 0.24 + (i % 3) * 0.06;
      this.flotsam.push({
        x, y: 0.02, z,
        vx: -2.0 - (i % 3) * 0.45,
        vz: ((i % 2) ? 0.18 : -0.18),
        hx, hy, hz,
        radius: Math.max(hx, hz) * 1.2,
        phase: i * 1.37,
        yaw: ((i % 5) - 2) * 0.14,
        yawRate: ((i & 1) ? 0.35 : -0.35),
        age: 0,
        life: 2.6 + (i % 3) * 0.55,
        isIce: false,
        active: false,
      });
    }
  }

  private spawnDriftingSlabBricks(rect: Rect) {
    const cx = (rect.x0 + rect.x1) * 0.5;
    const cz = (rect.z0 + rect.z1) * 0.5;
    if (cz > 3.9) return; // Stay clear of camera track
    for (let k = 0; k < 2; k++) {
      if (this.flotsam.length >= 34) {
        const oldest = this.flotsam.findIndex(b => b.age > b.life);
        if (oldest >= 0) this.flotsam.splice(oldest, 1);
        else break;
      }
      const ox = (k === 0 ? -0.45 : 0.45);
      const oz = (k === 0 ? -0.32 : 0.32);
      const hx = 0.30 + (k % 2) * 0.07;
      const hz = 0.26 + ((k + 1) % 2) * 0.06;
      this.flotsam.push({
        x: cx + ox,
        y: 0.02,
        z: Math.min(3.9, cz + oz),
        vx: -2.1 - k * 0.45,
        vz: (k === 0 ? -0.22 : 0.22),
        hx,
        hy: 0.065,
        hz,
        radius: Math.max(hx, hz) * 1.25,
        phase: (cx + cz + k) * 1.13,
        yaw: (k === 0 ? 0.16 : -0.18),
        yawRate: (k === 0 ? 0.42 : -0.38),
        age: 0,
        life: 2.4 + k * 0.45,
        isIce: false,
        active: true,
      });
    }
  }

  private updateFlotsam(dt: number, frontX: number, opacity: number, splitOpen: number, splitZ: number) {
    if (opacity <= 0.05) {
      this.flotsamBatch.mesh.visible = false;
      return;
    }
    this.flotsamBatch.mesh.visible = true;
    this.flotsamTime += dt;

    // Activate seeded bricks once the wave front reaches them; drift West, collide, and slowly sink!
    for (let i = 0; i < this.flotsam.length; i++) {
      const b = this.flotsam[i];
      if (!b.active) {
        if (b.x >= frontX - 0.3) b.active = true;
        else continue;
      }
      b.age += dt;
      if (b.age > b.life + 0.8) continue;
      b.x += b.vx * dt;
      b.z += (b.vz + Math.sin(this.flotsamTime * 1.8 + b.phase) * 0.24) * dt;
      b.yaw += b.yawRate * dt;
      if (b.z < -14.5) { b.z = -14.5; b.vz = Math.abs(b.vz); }
      if (b.z > 3.9) { b.z = 3.9; b.vz = -Math.abs(b.vz); }
      if (splitOpen > 0.15) {
        const dz = b.z - splitZ;
        if (Math.abs(dz) < 1.8 * splitOpen) {
          b.z = Math.min(3.9, b.z + (dz >= 0 ? 1 : -1) * 3.2 * dt * splitOpen);
        }
      }
    }
    // Gentle mutual collision separation between floating bricks ("互相碰")
    for (let i = 0; i < this.flotsam.length; i++) {
      const a = this.flotsam[i];
      if (!a.active || a.age > a.life + 0.8) continue;
      for (let j = i + 1; j < this.flotsam.length; j++) {
        const b = this.flotsam[j];
        if (!b.active || b.age > b.life + 0.8) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const minD = a.radius + b.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 > 0.0001 && d2 < minD * minD) {
          const d = Math.sqrt(d2);
          const push = (minD - d) * 0.5;
          const nx = dx / d, nz = dz / d;
          a.x -= nx * push; a.z -= nz * push;
          b.x += nx * push; b.z += nz * push;
          // Gentle glancing yaw nudge on bump
          a.yawRate = -a.yawRate * 0.85;
          b.yawRate = -b.yawRate * 0.85;
        }
      }
    }

    this.flotsamBatch.reset();
    const camP = worldCamera ? worldCamera.position : null;
    for (let i = 0; i < this.flotsam.length; i++) {
      const b = this.flotsam[i];
      if (!b.active || b.age > b.life + 0.6) continue;
      // Strict <= 0.28m lift on arrival, then slowly sinks down into floodwater (慢慢沉下去)!
      const liftPhase = b.age < 0.45 ? smooth(b.age / 0.45) : 1.0;
      const sinkPhase = b.age > b.life * 0.52 ? smooth((b.age - b.life * 0.52) / (b.life * 0.62)) : 0;
      const bob = Math.sin(this.flotsamTime * 4.2 + b.phase) * 0.035;
      const wy = Math.min(0.26, 0.04 + 0.20 * liftPhase + bob) - sinkPhase * 0.58;
      if (wy < -0.46) continue;
      // Strict >= 1.45m camera clearance
      if (camP && Math.hypot(b.x - camP.x, wy - camP.y, b.z - camP.z) < 1.45) continue;
      const rollZ = Math.sin(this.flotsamTime * 2.8 + b.phase) * 0.13 + sinkPhase * 0.18;
      const pitchX = Math.cos(this.flotsamTime * 2.4 + b.phase) * 0.09;
      this.flotsamBatch.pushTilted(b.x, wy, b.z, b.hx, b.hy, b.hz, b.yaw, rollZ, pitchX, 0x52606c, 0x6c7c8a, 0x2e3a44);
    }
    this.flotsamBatch.commit();
  }

  private doShatterDam() {
    this.damShattered = true;
    this.iceDamGroup.visible = false;
    this.damSolid.on = false;
    this.iceFx.setCrackProgress(-1, 0);
    this.host.refreshNav();
    cue('iceShatter', 1.0);
    cue('boom', 0.95);
    shake(0.48 * TUNE.shake);
    // Half the shard count (24 total), every piece <= 0.44m (< 0.5m!), clean parabolic arcs landing in water with ripples!
    for (const dx of [-1.1, 0.0, 1.1]) {
      const pt = V3(DAM_POS.x + dx, 1.25, DAM_POS.z);
      this.iceFx.burstShards(pt, {
        count: 8, speed: 3.4, up: 3.2, spread: 0.9, size: 0.11, floorY: 0.02,
        dir: V3(-1.8, 0.35, 1.4),
      });
      this.waterSplash.emitSplash(pt, {
        count: 5, speed: 2.6, up: 2.8, spread: 0.8, waterY: 0.02, dirX: -1.6, dirZ: 1.4,
      });
    }
    fxRing(V3(DAM_POS.x, 0.18, DAM_POS.z), 0xa8ecff, 3.4, { life: 0.50, width: 0.26, fill: 0.08 });
    fxFlare(V3(DAM_POS.x, 1.4, DAM_POS.z), 0xc8f4ff, 2.8, 0.36);
  }

  private beginWaveSlabHeave() {
    this.slabsStarted = true;
    if (this.staticSlabs) {
      this.staticSlabs.parent?.remove(this.staticSlabs);
      this.staticSlabs.geometry.dispose();
      this.staticSlabs = null;
    }
    const coll = this.host.sp.fixed?.collapsible ?? [];
    const chunks = sliceEastToWestSlabs(coll);
    // Manage slabs cleanly inside BaimenSetpiece (NO blocks.sink tumble/debris bursts jumping into the sky!)
    this.waveSlabs = chunks.map(({ rect, sinkAt }) => {
      const p = this.host.blocks.addFloor({
        rect, pit: 'water', thick: 6,
        top: (ix, iz) => (ix % 28 === 0 || iz % 24 === 0) ? 0x52606c : (((Math.floor(ix / 28) + Math.floor(iz / 24)) & 1) ? 0x748390 : 0x6b7a87),
        side: 0x424f5a,
      });
      return { piece: p, rect, sinkAt, sunk: false };
    });
  }

  private emitOvertopSplash(activeWestX: number, strength: number) {
    for (const x of [-18.0, -14.2, -10.8, 6.8, 10.6, 14.4, 17.6]) {
      if (x < activeWestX - 0.5) continue;
      const pt = V3(x + (Math.random() - 0.5) * 0.9, 0.32, -16.1);
      this.waterSplash.emitSplash(pt, {
        count: Math.max(2, Math.round(4 * strength)),
        speed: 2.6,
        up: 3.4 * strength,
        spread: 0.85,
        waterY: 0.04,
        dirZ: 1.8,
      });
    }
  }

  private emitWaveFrontSpray(frontX: number, crestH: number) {
    for (const z of [-6.5, -2.4, 0.8, 3.4]) {
      const leadX = this.floodWave.frontXAt(z, frontX);
      const pt = V3(leadX, Math.max(0.22, crestH * 0.55), z + (Math.random() - 0.5) * 0.6);
      this.waterSplash.emitSplash(pt, {
        count: 2,
        speed: 2.2,
        up: 2.6 + crestH * 0.45,
        spread: 0.5,
        waterY: 0.04,
        dirX: -2.0,
      });
    }
  }

  private spawnFloe2Early() {
    if (this.floe2EarlySpawned) return;
    this.floe2EarlySpawned = true;
    const fl = this.floes[2];
    if (fl && fl.state === 'hidden') {
      fl.mesh.visible = true;
      fl.state = 'rising';
      fl.t = 0;
      fl.mesh.position.set(fl.x, -0.95, fl.z);
      this.host.grid.set(fl.rect, FLOOR);
      fxRing(V3(fl.x, -0.42, fl.z), 0xc4f2ff, 1.45, { life: 0.52, width: 0.24, fill: 0.08 });
      cue('splash', 0.80);
    }
  }

  private spawnFloatingFloes(instant: boolean) {
    if (this.floesSpawned) return;
    this.floesSpawned = true;
    for (const fl of this.floes) {
      fl.mesh.visible = true;
      if (instant) {
        fl.state = 'ready';
        fl.t = 0;
        fl.dipY = 0;
        fl.mesh.position.set(fl.x, 0.02, fl.z);
      } else if (fl.state === 'hidden') {
        fl.state = 'rising';
        fl.t = 0;
        fl.dipY = 0;
        fl.mesh.position.set(fl.x, -0.95, fl.z);
        // Floes strictly rise smoothly from underwater with a surface water ring (NO airborne debris cubes!)
        fxRing(V3(fl.x, -0.42, fl.z), 0xc4f2ff, 1.45, { life: 0.52, width: 0.24, fill: 0.08 });
      }
      this.host.grid.set(fl.rect, FLOOR);
    }
    this.host.refreshNav();
    if (!instant) {
      cue('splash', 0.95);
      cue('freeze', 0.75);
      shake(0.24 * TUNE.shake);
    }
  }

  private ensureHeroSafe() {
    const hp = this.host.heroPos();
    const g = this.host.grid;
    const inPit = !!g.pitAt(hp.x, hp.z) || g.at(hp.x, hp.z) !== FLOOR || this.onIceFloe(hp.x, hp.z);
    const inDrum = Math.abs(hp.x - DRUM_POS.x) < 1.35 && Math.abs(hp.z - DRUM_POS.z) < 1.35;
    if (!inPit && !inDrum) return;
    const anchors: Array<[number, number]> = [
      [-2.0,  2.0],
      [ 1.0,  2.0],
      [ 0.0, 12.2],
      [-2.0, -9.8],
      [12.0,  2.0],
      [-17.5, 2.0],
    ];
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) {
      if (g.pitAt(a[0], a[1]) || g.at(a[0], a[1]) !== FLOOR) continue;
      const d = Math.hypot(a[0] - hp.x, a[1] - hp.z);
      if (d < bd) { bd = d; best = a; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
    fxRing(V3(best[0], 0.06, best[1]), 0xdcf6ff, 1.25, { life: 0.45 } as never);
  }

  private updateFloes(dt: number) {
    this.floeBobT += dt;
    const hp = this.host.heroPos();
    const hy = this.host.heroY();
    const bobStep = Math.floor(this.floeBobT * 4) * 0.25;

    for (const fl of this.floes) {
      if (fl.state === 'hidden') continue;
      if (fl.state === 'rising') {
        fl.t += dt;
        const p = smooth(fl.t / 0.45);
        fl.mesh.position.set(fl.x, -0.95 + 0.97 * p + fl.dipY, fl.z);
        fl.mesh.rotation.set(0, 0, 0);
        if (fl.t >= 0.45) { fl.state = 'ready'; fl.t = 0; }
        continue;
      }

      // Spring-damped buoyant rebound for landing dip on Floe #2
      if (Math.abs(fl.dipY) > 0.001 || Math.abs(fl.dipVy) > 0.001) {
        const accel = -46.0 * fl.dipY - 6.8 * fl.dipVy;
        fl.dipVy += accel * dt;
        fl.dipY += fl.dipVy * dt;
      } else {
        fl.dipY = 0;
        fl.dipVy = 0;
      }

      const heroOn = !this.shiftActive && hy < 0.35
        && hp.x >= fl.rect.x0 - 0.08 && hp.x <= fl.rect.x1 + 0.08
        && hp.z >= fl.rect.z0 - 0.08 && hp.z <= fl.rect.z1 + 0.08;

      if (fl.state === 'ready') {
        const bob = Math.sin(bobStep * 2.2 + fl.phase) * 0.032;
        const tiltX = Math.sin(this.floeBobT * 1.85 + fl.phase) * 0.024 + fl.dipY * 0.16;
        const tiltZ = Math.cos(this.floeBobT * 1.55 + fl.phase) * 0.022 - fl.dipY * 0.14;
        const yawSway = Math.sin(this.floeBobT * 0.95 + fl.phase) * 0.035;
        fl.mesh.position.set(fl.x, 0.02 + bob + fl.dipY, fl.z);
        fl.mesh.rotation.set(tiltX, yawSway, tiltZ);
        if (heroOn) {
          fl.state = 'cracking';
          fl.t = 0;
          cue('stoneCarve', 0.72);
          fxChips(V3(fl.x, 0.08, fl.z), ICE_CHIPS, 6);
          fxRing(V3(fl.x, 0.04, fl.z), 0xaee8ff, 0.95, { life: 0.35, width: 0.16, fill: 0.05 });
        }
      } else if (fl.state === 'cracking') {
        const prevT = fl.t;
        fl.t += dt;
        const u = Math.min(1, fl.t / 2.0);
        const jitter = (0.025 + u * 0.065) * (Math.floor(fl.t * 18) % 2 === 0 ? 1 : -1);
        fl.mesh.position.set(fl.x + jitter, 0.02 - u * 0.14, fl.z - jitter * 0.6);
        fl.mesh.rotation.set(Math.sin(fl.t * 24) * 0.045 * u, 0, Math.cos(fl.t * 20) * 0.045 * u);
        if (prevT < 1.15 && fl.t >= 1.15) {
          cue('iceShatter', 0.55);
          fxChips(V3(fl.x, 0.08, fl.z), ICE_CHIPS, 8);
          fxRing(V3(fl.x, 0.02, fl.z), 0xd4f4ff, 1.1, { life: 0.32, width: 0.18, fill: 0.06 });
        }
        if (fl.t >= 2.0) {
          fl.state = 'sunk';
          fl.t = 0;
          this.host.grid.setPit(fl.rect, 'water');
          this.host.refreshNav();
          cue('splash', 0.90);
          cue('iceShatter', 0.65);
          fxRing(V3(fl.x, -0.44, fl.z), 0xcceeff, 1.45, { life: 0.48, width: 0.24, fill: 0.08 });
          this.host.blocks.debris.burst(V3(fl.x, -0.15, fl.z), ICE_CHIPS, {
            n: 10, big: 3, speed: 2.6, up: 3.2, spread: 0.85, size: 0.11, floor: -0.55,
          });
          if (heroOn) this.host.splashHeroToBank(fl.bankX, fl.bankZ);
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
          fxRing(V3(fl.x, -0.44, fl.z), 0xb8e8ff, 1.2, { life: 0.45, width: 0.20, fill: 0.06 });
          cue('splash', 0.48);
        }
      }
    }
  }

  /** Discrete 3-step exterior floodwater elevation synced to 20.60s Hollywood chase! */
  private evalExteriorFloodY(t: number): number {
    if (t < 1.18) return EXTERIOR_P1_Y;
    if (t < 2.95) return lerp(EXTERIOR_P1_Y, EXTERIOR_L1_Y, smooth((t - 1.18) / 1.77));
    if (t < 3.80) return EXTERIOR_L1_Y;
    if (t < 5.65) return lerp(EXTERIOR_L1_Y, EXTERIOR_L2_Y, smooth((t - 3.80) / 1.85));
    if (t < 6.65) return EXTERIOR_L2_Y;
    if (t < 8.85) return lerp(EXTERIOR_L2_Y, EXTERIOR_CREST_Y, smooth((t - 6.65) / 2.20));
    if (t < 17.85) return EXTERIOR_CREST_Y;
    if (t < FREEZE_T_START) return lerp(EXTERIOR_CREST_Y, EXTERIOR_P2_Y, smooth((t - 17.85) / (FREEZE_T_START - 17.85)));
    return EXTERIOR_P2_Y;
  }

  /** Render ALL 4-stage architectural collapse hazards, pitching war-barges & glowing ice floes in 1 draw call (strict stage isolation + lens/sightline guard!). */
  private updateChaseHazards(t: number, stage: 1 | 2 | 3 | 4) {
    const b = this.chaseHazardBatch;
    b.reset();
    const camP = worldCamera ? worldCamera.position : null;
    const hrNow = this.lastHeroSample;
    const pushSafe = (
      cx: number, cy: number, cz: number,
      hx: number, hy: number, hz: number,
      yaw: number, rollZ: number, pitchX: number,
      hex: number, topHex: number, botHex: number,
      skipLensCheck = false,
    ) => {
      if (!skipLensCheck && camP) {
        const dCam = Math.hypot(cx - camP.x, cy - camP.y, cz - camP.z);
        if (dCam < Math.max(1.95, Math.max(hx, hz) + 1.25)) return;
        const sdx = hrNow.x - camP.x, sdz = hrNow.z - camP.z;
        const sl2 = sdx * sdx + sdz * sdz;
        if (sl2 > 0.5) {
          const proj = ((cx - camP.x) * sdx + (cz - camP.z) * sdz) / sl2;
          if (proj > 0.04 && proj < 0.88) {
            const px = camP.x + sdx * proj, pz = camP.z + sdz * proj;
            if (Math.hypot(cx - px, cz - pz) < Math.max(hx, hz) + 0.52 && cy + hy > 0.35) return;
          }
        }
      }
      b.pushTilted(cx, cy, cz, hx, hy, hz, yaw, rollZ, pitchX, hex, topHex, botHex);
    };

    // ==================== STAGE 1: White Gate Tower NE Dam Breach -> South Gatehouse Exit (0.00..4.65s)
    if (stage === 1) {
      if (t >= 1.20 && t <= 2.24) {
        const h = CHASE_HAZARDS.s1Glacier;
        const landU = smooth((t - 1.20) / 0.40);
        const outU = t > 2.00 ? 1 - smooth((t - 2.00) / 0.24) : 1;
        // Rests strictly at outX * 1.72 (inner face 1.10m from centerline -> >= 0.65m crisp air gap past bamboo hat brim!)
        const bx = h.x + h.outX * lerp(4.2, 1.72, landU);
        const bz = h.z + h.outZ * lerp(4.2, 1.72, landU);
        const by = lerp(2.4, 0.60, landU * landU) + Math.sin(landU * Math.PI) * 0.42 - (1 - outU) * 1.05;
        const roll = lerp(1.45, -0.18, landU);
        pushSafe(bx, by, bz, 0.58, 0.54, 0.58, h.yaw + 0.2, roll, 0.12, 0x4b89a6, 0xd8f6ff, 0x1a4258);
        pushSafe(bx + h.outX * 0.45, by + 0.32, bz + h.outZ * 0.45, 0.36, 0.30, 0.36, h.yaw + 0.5, roll + 0.25, 0.1, 0x86cde4, 0xf4feff, 0x2a6680);
        pushSafe(bx + h.fwdX * 0.72 + h.outX * 0.40, by - 0.10, bz + h.fwdZ * 0.72 + h.outZ * 0.40, 0.22, 0.22, 1.25, h.yaw + 0.3, roll * 0.5, 0.2, 0x3e2a1e, 0x7c5e48, 0x1c120c);
      }
      if (t >= 1.85 && t <= 3.30) {
        const h = CHASE_HAZARDS.s1Breach;
        const k = Math.min(smooth((t - 1.85) / 0.28), t > 2.98 ? 1 - smooth((t - 2.98) / 0.32) : 1);
        if (k > 0.02) {
          pushSafe(h.x, 0.03 * k, h.z, 1.85, 0.045 * k, 1.18, h.yaw, 0, 0, 0x0e3f52, 0x165e76, 0x072430, true);
          pushSafe(h.x, 0.08 * k, h.z, 1.45, 0.04 * k, 0.64, h.yaw, 0, 0, 0x82d8f0, 0xecfbff, 0x3684a0, true);
          pushSafe(h.x - h.fwdX * 1.22, 0.18 * k, h.z - h.fwdZ * 1.22, 1.72, 0.18 * k, 0.32, h.yaw, 0, -0.34 * k, 0x52606c, 0xb2c4d2, 0x242e38, true);
          pushSafe(h.x + h.fwdX * 1.22, 0.18 * k, h.z + h.fwdZ * 1.22, 1.72, 0.18 * k, 0.32, h.yaw, 0,  0.34 * k, 0x52606c, 0xb2c4d2, 0x242e38, true);
        }
      }
      if (t >= 2.88 && t <= 4.02) {
        const h = CHASE_HAZARDS.s1Pillar;
        const landU = smooth((t - 2.88) / 0.40);
        const outU = t > 3.78 ? 1 - smooth((t - 3.78) / 0.24) : 1;
        // Rests strictly at outX * 1.68 (inner face 1.10m from centerline -> >= 0.65m crisp air gap!)
        const px = h.x + h.outX * lerp(3.5, 1.68, landU);
        const pz = h.z + h.outZ * lerp(3.5, 1.68, landU);
        const py = lerp(2.4, 0.72, landU * landU) + Math.sin(landU * Math.PI) * 0.40 - (1 - outU) * 1.15;
        const tilt = lerp(1.25, -0.18, landU);
        pushSafe(px, py, pz, 0.56, 0.95, 0.56, h.yaw + 0.15, tilt, 0.12, 0x4c5a66, 0xccdce8, 0x222c34);
        pushSafe(px, py + 0.88, pz, 0.52, 0.18, 0.52, h.yaw + 0.15, tilt, 0.12, 0x9ecce0, 0xf2fbff, 0x466c80);
      }
      // Collapsing South Outer Gatehouse Arch framing Liu Bai's dramatic exit plunge down the South Stairs (3.65..4.65s)!
      if (t >= 3.65) {
        const fallU = smooth((t - 3.95) / 0.65);
        pushSafe(-3.8, 2.2, 17.6, 0.95, 2.2, 1.05, 0,  0.08 * fallU, 0, 0x4c5660, 0x9eb0be, 0x202830, true);
        pushSafe( 3.8, 2.2, 17.6, 0.95, 2.2, 1.05, 0, -0.08 * fallU, 0, 0x4c5660, 0x9eb0be, 0x202830, true);
        pushSafe( 0.0, lerp(4.2, 2.85, fallU), 17.6, 4.4, 0.45, 1.15, 0, 0.05 * fallU, 0.12 * fallU, 0x3b281c, 0x745842, 0x18100c, true);
      }
    }

    // ==================== STAGE 2: 76m Flooded Xiapi Han Market Street Canyon (4.65..10.40s)
    if (stage === 2) {
      // ★ Beat 1 DASH: Colossal Full-Street 2-Storey Crimson Tavern Archway & Signboard (4.65..6.20s -> deep slide 5.06..5.96s!)
      // ZERO-CLIPPING MATH: beam bottom strictly at y = 1.56m (standing 1.72m CANNOT clear!), deep-slide hat crown <= 0.92m -> >= 0.64m VISIBLE AIR GAP!
      if (t <= 6.20) {
        const h = CHASE_HAZARDS.s2Tavern;
        const fallU = smooth((t - 4.88) / 0.34);
        const outU = t > 5.96 ? 1 - smooth((t - 5.96) / 0.24) : 1;
        for (const side of [-1, 1] as const) {
          pushSafe(side * 4.75, 1.45 * outU, h.z, 0.58, 1.45 * outU, 0.72, 0, side * 0.05, 0, 0x4a2a20, 0x8a5240, 0x1e100c, true);
        }
        const roofY = lerp(3.96, 1.94, fallU * fallU) - (1 - outU) * 1.5;
        const tilt = lerp(-0.18, 0.02, fallU);
        // Full 9.6m timber beam (bottom = 1.94 - 0.20 = 1.74m! Standing 1.88m cannot clear; deep slide <= 1.15m leaves >= 0.55m unmistakable open air!)
        pushSafe(0, roofY, h.z, 4.85, 0.20, 0.54, 0, tilt, 0.04, 0x46261a, 0x7c4832, 0x1a0e0a, true);
        pushSafe(0, roofY + 0.42, h.z, 5.05, 0.24, 0.96, 0, tilt, 0.06, 0x242c34, 0x5c6e7e, 0x10161c, true);
        pushSafe(0, roofY + 0.84, h.z, 4.65, 0.22, 0.68, 0, tilt, 0.06, 0x2c3640, 0xd4e6f2, 0x141a22, true);
        // Center Crimson-and-Gold Tavern Signboard mounted cleanly ON TOP of the lintel (bottom = 2.08m -> zero head-clip!)
        pushSafe(0, roofY + 0.52, h.z + 0.68, 1.65, 0.34, 0.10, 0, tilt, 0.04, 0x9a1e18, 0xf2c24e, 0x3a0c0a, true);
        // Fluttering scarlet banners strictly flanking outer sides (|x| = 3.55m -> far clear of hero x=0!)
        for (const ox of [-3.55, 3.55]) {
          const fl = Math.sin(t * 14 + ox) * 0.20;
          pushSafe(ox, roofY - 0.16, h.z + 0.58, 0.26, 0.38, 0.06, 0, fl, 0.22, 0xa81e1a, 0xdc362c, 0x440c0a, true);
        }
      }
      // Hazard 5: Overturned Wooden Han Ox-Cart Vault (5.85..7.36s -> top 0.56m, parabolic vault boots soar >= +0.45m CLEAR!)
      if (t >= 5.85 && t <= 7.36) {
        const h = CHASE_HAZARDS.s2Cart;
        const skidU = smooth((t - 5.85) / 0.65);
        const outU = t > 7.12 ? 1 - smooth((t - 7.12) / 0.24) : 1;
        const cx = lerp(-3.6, h.x, skidU);
        const cy = 0.30 * outU - (1 - outU) * 0.45;
        // Sleek vaultable wagon rail (top = 0.30 + 0.26 = 0.56m!) + wheels & glowing brazier strictly on outer ends (|x| = 1.82m!)
        pushSafe(cx, cy, h.z, 1.95, 0.26 * outU, 0.34, 0.08, 0.06, 0.06, 0x4e3522, 0x8e6848, 0x20140c, true);
        pushSafe(cx - 1.82, cy + 0.16, h.z + 0.18, 0.14, 0.52 * outU, 0.52 * outU, 0.12, 0.20, 0, 0x3a2618, 0x704e36, 0x160e08, true);
        pushSafe(cx + 1.82, cy + 0.14, h.z - 0.16, 0.14, 0.50 * outU, 0.50 * outU, -0.12, -0.22, 0, 0x3a2618, 0x704e36, 0x160e08, true);
        pushSafe(cx + 1.55, cy + 0.42, h.z, 0.24, 0.24 * outU, 0.24, 0, 0, 0, 0xe86420, 0xffd068, 0x621c08, true);
      }
      // Hazard 6: Collapsing Left 2nd-Storey Inn Balcony & Scarlet Banner crashing into left lane (7.25..8.56s -> right weave at x=+1.35!)
      if (t >= 7.25 && t <= 8.56) {
        const h = CHASE_HAZARDS.s2Balcony;
        const landU = smooth((t - 7.25) / 0.48);
        const outU = t > 8.32 ? 1 - smooth((t - 8.32) / 0.24) : 1;
        const bx = lerp(-4.8, -1.85, landU);
        const by = lerp(3.6, 0.65, landU * landU) + Math.sin(landU * Math.PI) * 0.35 - (1 - outU) * 1.1;
        const roll = lerp(1.15, -0.22, landU);
        pushSafe(bx, by, h.z, 1.35, 0.42, 1.35, 0.18, roll, 0.10, 0x4c2f20, 0x8c5e42, 0x1c100a);
        pushSafe(bx - 0.4, by + 0.55, h.z + 0.35, 1.05, 0.24, 0.90, 0.18, roll, 0.10, 0x263038, 0xc8dce8, 0x121820);
        pushSafe(bx + 0.4, by + 0.42, h.z - 0.45, 0.36, 0.62, 0.12, 0.3, roll * 0.6, 0.2, 0xa81e1c, 0xe24234, 0x420c0a);
      }
      // Hazard 7: Fallen Street Timber Crossbeam (settles early at 7.95..8.35s well ahead of Liu Bai -> top 0.46m, high +1.05m hurdle leaves >= 0.80m air gap!)
      if (t >= 7.95 && t <= 9.62) {
        const h = CHASE_HAZARDS.s2Lintel;
        const landU = smooth((t - 7.95) / 0.40);
        const outU = t > 9.34 ? 1 - smooth((t - 9.34) / 0.28) : 1;
        const ly = lerp(2.0, 0.26, landU * landU) - (1 - outU) * 0.75;
        pushSafe(0, ly, h.z, 3.6, 0.18, 0.24, 0.04, lerp(0.55, -0.02, landU), 0.04, 0x4e3624, 0x9c785c, 0x1e140e, true);
        pushSafe(0, ly + 0.17, h.z, 3.2, 0.06, 0.20, 0.04, lerp(0.55, -0.02, landU), 0.04, 0xa8c8dc, 0xf2fbff, 0x466478, true);
      }
      // Hazard 8: Splintering Waterfront Quay Launch Timber tilting at cliff edge z = -25.8 (9.15..10.40s!)
      if (t >= 9.15) {
        const h = CHASE_HAZARDS.s2QuayLip;
        const tipU = smooth((t - 9.65) / 0.65);
        pushSafe(0, -0.08 - tipU * 0.22, h.z, 2.2, 0.18, 1.35, 0, 0, -0.18 - tipU * 0.25, 0x584432, 0x9a8268, 0x241a12, true);
      }
    }

    // ==================== STAGE 3: 76m Wide-Open Frozen Si River Gorge & Shattered Viaduct (10.40..15.80s)
    if (stage === 3) {
      // Pitching War-Barge 0 right off the broken pier (10.40..11.40s)
      if (t <= 11.40) {
        const h = CHASE_HAZARDS.s3Barge0;
        const bob = Math.sin(t * 4.8) * 0.07;
        pushSafe(h.x, -0.18 + bob, h.z - 2.6, 1.85, 0.24, 2.35, 0.14, Math.sin(t * 3.5) * 0.08, -0.06, 0x463222, 0x82624a, 0x1c120a, true);
        for (const sx of [-1.72, 1.72]) {
          pushSafe(h.x + sx, 0.04 + bob, h.z - 2.6, 0.14, 0.14, 2.30, 0.14, Math.sin(t * 3.5) * 0.08, -0.06, 0x362418, 0xb8ccd8, 0x160e08, true);
        }
      }
      // ★ Beat 2 JUMP: Giant Glowing Cyan River Ice Floe bobbing dead-center in the roaring rapids (10.40..12.60s!)
      if (t <= 12.60) {
        const h = CHASE_HAZARDS.s3IceFloe;
        const dip = t >= h.tContact ? -0.34 * Math.exp(-(t - h.tContact) * 4.5) * Math.cos((t - h.tContact) * 13.0) : 0;
        const fy = 0.06 + dip + Math.sin(t * 4.2) * 0.05;
        pushSafe(h.x, fy, h.z, 2.15, 0.28, 2.05, 0.16, dip * 0.42, -dip * 0.35, 0x72c6e2, 0xf2feff, 0x225a72, true);
        pushSafe(h.x + 0.18, fy + 0.22, h.z - 0.14, 1.52, 0.14, 1.42, 0.16, dip * 0.42, -dip * 0.35, 0xc8f4ff, 0xfaffff, 0x5ea6c2, true);
      }
      // Fallen Han Stone Arch Bridge Crossbeam (11.55..12.82s -> top 0.60m, parabolic vault boots soar >= +0.45m CLEAR!)
      if (t >= 11.55 && t <= 12.82) {
        const h = CHASE_HAZARDS.s3BridgeBeam;
        const fallU = smooth((t - 11.55) / 0.55);
        const outU = t > 12.60 ? 1 - smooth((t - 12.60) / 0.22) : 1;
        const by = lerp(2.4, 0.44, fallU * fallU) - (1 - outU) * 0.90;
        pushSafe(0, by, h.z, 3.65, 0.16, 0.24, 0, lerp(-0.50, 0.0, fallU), 0, 0x5c6872, 0xc8dce8, 0x242e36, true);
        for (const sx of [-3.4, 3.4]) {
          pushSafe(sx, 0.58 * outU, h.z, 0.46, 0.58 * outU, 0.48, 0, 0, 0, 0x485460, 0x98aebc, 0x1e262e, true);
        }
      }
      // Final Pitching Timber War-Barges 1 & 2 racing toward White Gate Tower Water-Gate (13.40..15.80s!)
      if (t >= 13.40) {
        for (const [idx, h] of ([CHASE_HAZARDS.s3Barge1, CHASE_HAZARDS.s3Barge2] as const).entries()) {
          const dip = t >= h.tContact ? -0.30 * Math.exp(-(t - h.tContact) * 4.8) * Math.cos((t - h.tContact) * 14.0) : 0;
          const by = 0.02 + dip + Math.sin(t * 4.6 + idx * 1.8) * 0.07;
          const pitch = (idx === 1 ? -0.14 : 0.06) - dip * 0.38;
          // Timber war-barge hull + raised bow planks + frost-rim deck + broken mast stub
          pushSafe(h.x, by - 0.12, h.z, 1.95, 0.26, 2.45, idx === 0 ? -0.10 : 0.10, dip * 0.38, pitch, 0x4a3424, 0x8e6e54, 0x1c120c, true);
          pushSafe(h.x, by + 0.14, h.z - 1.95, 1.65, 0.24, 0.45, idx === 0 ? -0.10 : 0.10, dip * 0.38, pitch - 0.18, 0x5a3e2a, 0xc4dce8, 0x22160e, true);
          pushSafe(h.x + (idx === 0 ? -1.45 : 1.45), by + 0.95, h.z + 0.4, 0.14, 0.95, 0.14, 0, idx === 0 ? -0.22 : 0.22, 0.12, 0x38261a, 0x6c4e38, 0x160e08, true);
        }
      }
    }

    // ==================== STAGE 4: Return to Flooded White Gate Tower Drum Dais (15.80..17.45s)
    if (stage === 4 && t <= 17.45) {
      for (const h of [CHASE_HAZARDS.s4Raft1, CHASE_HAZARDS.s4Raft2]) {
        const dip = t >= h.tContact ? -0.26 * Math.exp(-(t - h.tContact) * 5.2) * Math.cos((t - h.tContact) * 14.0) : 0;
        const fade = t > 17.02 ? 1 - smooth((t - 17.02) / 0.43) : 1;
        if (fade <= 0.03) continue;
        const ry = 0.08 + dip + Math.sin(t * 4.5 + h.x) * 0.032;
        pushSafe(h.x, ry, h.z, 1.08, 0.16, 0.96, h.yaw + 0.18, dip * 0.45, -dip * 0.35, 0x5c6c78, 0xa2b6c4, 0x2c3640, true);
        pushSafe(h.x + 0.10, ry + 0.11, h.z - 0.08, 0.74, 0.08, 0.66, h.yaw + 0.18, dip * 0.45, -dip * 0.35, 0x8cc6de, 0xf0fcff, 0x42687c, true);
      }
    }

    b.commit();
  }

  /**
   * 4-Stage Sculpted Continuous Smooth-Normal Fluid Water System (same WebGL1 BAIMEN_WATER_LOOK shader across all 4 stages & all 3 tiers!):
   *   - Stage 1 (1.18..4.65s): 3.75m East Tsunami blasting straight South out of detonated NE Ice-Dam 3.5..5.4m behind her heels!
   *   - Stage 2 (4.65..10.40s): 4.30m Street-Canyon Tsunami thundering straight North between the 2-storey lantern shopfronts + shallow flooded cobblestone rush!
   *   - Stage 3 (10.40..15.80s): Wide-open churning Frozen Si River torrent (48m x 54m continuous rippling rapids + 3.90m chasing river bore!) beneath the shattered viaduct & war-barges!
   *   - Stage 4 (15.80..19.65s): 3.55m White Gate Tower Tsunami surging toward Drum Dais -> ★ Beat 4 splits into twin 2.05m flanking walls framing 100% unobstructed 3-storey White Gate Tower!
   */
  private evalFloodWaveParams(t: number, hr: RouteSample) {
    if (t < WAVE_T_START || t > WAVE_T_END + 0.25) {
      return {
        frontX: 19.5, crestH: 0.6, tailH: 0.2, splitOpen: 0, splitCloseU: 0, opacity: 0,
        chaseFronts: [] as FloodChaseFront[], chaseBounds: [-20, -18, 20, 18] as readonly [number, number, number, number], flankStream: 0,
      };
    }

    const fronts: FloodChaseFront[] = [];
    let flankStream = 0;
    let bx0 = -20, bx1 = 20, bz0 = -18, bz1 = 18;

    if (hr.stage === 1) {
      const u = smooth((t - WAVE_T_START) / (T_STAGE2 - WAVE_T_START));
      const { sp, base } = stageSplineAndBase(1);
      const localS = Math.max(0, hr.dist - base - lerp(4.0, 5.4, u));
      const spB = sampleStageSplineAtLocalS(sp, localS);
      fronts.push({
        x: Math.max(spB.x, spB.x + 0.4),
        z: Math.max(-16.2, spB.z - 0.5),
        dirX: Math.sin(spB.yaw),
        dirZ: Math.cos(spB.yaw),
        halfWidth: 7.2,
        tailLen: 14.0,
        crestH: lerp(3.25, 3.75, u),
        tailH: 0.85,
      });
      bx0 = Math.max(-20, hr.x - 16); bx1 = Math.min(19.6, hr.x + 16);
      bz0 = Math.max(-18, hr.z - 18); bz1 = Math.min(18.0, hr.z + 14);
    } else if (hr.stage === 2) {
      // Stage 2: 4.30m narrow Street-Canyon Tsunami thundering straight North (-Z) 6.2m behind her heels (ZERO floor z-fighting between boots!)
      const behindZ = hr.z + 6.2;
      fronts.push({
        x: 0.0,
        z: behindZ,
        dirX: 0.0,
        dirZ: -1.0,
        halfWidth: 5.5,
        tailLen: 16.0,
        crestH: 4.30,
        tailH: 1.05,
      });
      bx0 = -5.6; bx1 = 5.6;
      bz0 = Math.max(-26.2, behindZ - 2.5);
      bz1 = Math.min(36.0, behindZ + 18.0);
    } else if (hr.stage === 3) {
      // Stage 3: Vast churning Frozen Si River Gorge rapids beneath the viaduct + towering 3.90m chasing river bore!
      const behindZ = hr.z + 7.6;
      fronts.push({
        x: 0.0,
        z: behindZ,
        dirX: 0.0,
        dirZ: -1.0,
        halfWidth: 16.0,
        tailLen: 16.0,
        crestH: 3.90,
        tailH: 0.82,
      });
      // Wide churning river surface sheet extending across the entire 44m-wide gorge ahead of her (flowing fast beneath the barges & bridge!)
      fronts.push({
        x: 0.0,
        z: hr.z - 28.0,
        dirX: 0.0,
        dirZ: -1.0,
        halfWidth: 22.0,
        tailLen: 46.0,
        crestH: 0.34,
        tailH: 0.22,
      });
      bx0 = -22.0; bx1 = 22.0;
      bz0 = Math.max(-42.0, hr.z - 34.0);
      bz1 = Math.min(34.0, hr.z + 18.0);
    } else {
      // Stage 4: Tsunami starts BEHIND Liu Bai's East entry (x=16.8 -> sweeps West to 2.35 ONLY as she lands & faces East on Drum Dais -> ZERO 16.2..16.6s wave-in-lens fog!)
      const convU = smooth((t - T_STAGE4) / 1.75);
      const eastAdvance = Math.pow(convU, 1.35);
      const splitDrain = t > 17.60 ? smooth((t - 17.60) / 0.90) : 0;
      const wallH = lerp(3.05, 3.55, convU) * (1 - splitDrain * 0.42);
      fronts.push({
        x: lerp(16.8, 2.35, eastAdvance) + splitDrain * 2.55,
        z: -0.25,
        dirX: -1.0,
        dirZ: 0.0,
        halfWidth: 6.8,
        tailLen: 12.2,
        crestH: wallH,
        tailH: 0.72 * (1 - splitDrain * 0.35),
      });
      if (t >= 16.55) {
        const wConv = smooth((t - 16.55) / 1.05);
        fronts.push({
          x: lerp(-12.2, -5.8, wConv) - splitDrain * 1.4,
          z: lerp(-9.0, -4.0, wConv),
          dirX: 0.45,
          dirZ: 0.89,
          halfWidth: 6.8,
          tailLen: 10.5,
          crestH: wallH * 0.78 * wConv,
          tailH: 0.58 * (1 - splitDrain * 0.35) * wConv,
        });
      }
      flankStream = t >= 17.60
        ? Math.min(smooth((t - 17.60) / 0.30), t > 19.35 ? 1 - smooth((t - 19.35) / 0.35) : 1.0)
        : 0;
      bx0 = -14.2; bx1 = 18.6; bz0 = -9.0; bz1 = 7.4;
    }

    let splitOpen = 0;
    let splitCloseU = 0;
    const splitScale = this.choreo.outcomes.beat4Hit === false ? 0.45 : 1.0;
    if (hr.stage === 4 && t >= 17.60 && t <= 19.75) {
      if (t < 17.92) {
        splitOpen = smooth((t - 17.60) / 0.32) * splitScale;
        splitCloseU = 0;
      } else {
        splitOpen = splitScale;
        splitCloseU = smooth((t - 17.92) / 1.90) * 0.08;
      }
    }

    const fadeIn = smooth((t - WAVE_T_START) / 0.22);
    const fadeOut = t > 19.35 ? 1.0 - smooth((t - 19.35) / 0.35) : 1.0;
    return {
      frontX: 0.35,
      crestH: 3.55,
      tailH: 0.72,
      splitOpen,
      splitCloseU,
      opacity: Math.min(fadeIn, fadeOut) * 0.96,
      chaseFronts: fronts,
      chaseBounds: [bx0, bz0, bx1, bz1] as readonly [number, number, number, number],
      flankStream,
    };
  }

  private updateShiftVisuals(t: number, dt: number) {
    const hr = evalHeroRoute(t);
    this.lastHeroSample = hr;

    // 0) Deterministic Stage Switch (Stage 1 White Gate Tower -> Stage 2 Xiapi Street -> Stage 3 Si River Gorge -> Stage 4 Flooded White Gate Tower!)
    this.applyStageVisibility(hr.stage);
    followShadow(hr.x, hr.z);

    this.camHeroAnchor.set(hr.x, 0, hr.z);
    this.camJumpY = hr.y;
    this.heroWaveObs.x = hr.x;
    this.heroWaveObs.z = hr.z;
    this.host.placeHeroSafe(hr.x, hr.z);
    const ha = this.host.heroActor?.();
    if (ha) {
      ha.body.position.set(0, hr.y, 0);
      ha.yaw = hr.yaw;
      ha.root.rotation.y = hr.yaw;
    }

    const br = evalBossRoute(t);
    this.bossWaveObs.x = br.x;
    this.bossWaveObs.z = br.z;
    this.placeBossAt(br.x, br.y, br.z, br.yaw);

    // Stage-specific moving cinema accent light (0 extra shader budget — reuses 1 PointLight!)
    if (hr.stage === 2) {
      // Warm crimson-amber lantern bounce illuminating the flooded ancient Han market street & Liu Bai's silhouette!
      this.stageChaseLight.color.setHex(0xff8442);
      this.stageChaseLight.intensity = 4.8;
      this.stageChaseLight.position.set(hr.x * 0.5, 3.4, hr.z - 4.2);
    } else if (hr.stage === 3) {
      // Cold moonlit cyan river rim illuminating the frozen rapids, glowing ice floe & Stone Arch Bridge clash!
      this.stageChaseLight.color.setHex(0x82d6ff);
      this.stageChaseLight.intensity = 3.4;
      this.stageChaseLight.position.set(hr.x * 0.5, 4.0, hr.z - 4.5);
    } else {
      this.stageChaseLight.intensity = 0;
    }

    // Show base-arena speed markers ONLY in Stage 1; storm sleet across Stages 1..3 (strictly OFF during Stage 4 Climax & Freeze Frame!)
    this.flybyPosts.mesh.visible = hr.stage === 1 && t >= 1.15;
    const stormAmt = t < 1.18 || t >= 16.55
      ? 0
      : (hr.stage === 2 ? 0.88 : hr.stage === 3 ? 0.82 : 0.72);
    this.stormDebris.update(t, hr.x, hr.y, hr.z, hr.yaw, stormAmt);

    // Deterministic brief screen impact & spray-cut micro-flashes (subtle crisp contrast, ZERO whiteout!)
    let flashVal = 0;
    if (t >= 1.18 && t < 1.30) {
      flashVal = (1 - (t - 1.18) / 0.12) * 0.22;
      GRADE.flashCol.setHex(0xc8f4ff);
    } else if (Math.abs(t - T_STAGE2) < 0.08 || Math.abs(t - T_STAGE3) < 0.08 || Math.abs(t - T_STAGE4) < 0.08) {
      const cutD = Math.min(Math.abs(t - T_STAGE2), Math.abs(t - T_STAGE3), Math.abs(t - T_STAGE4));
      flashVal = (1 - cutD / 0.08) * 0.24;
      GRADE.flashCol.setHex(0xbce8f8);
    } else if (t >= 13.38 && t < 13.50) {
      flashVal = (1 - (t - 13.38) / 0.12) * 0.20;
      GRADE.flashCol.setHex(0xd8f8ff);
    } else if (t >= 17.60 && t < 17.73) {
      flashVal = (1 - (t - 17.60) / 0.13) * 0.24;
      GRADE.flashCol.setHex(0xffe898);
    }
    GRADE.flash = flashVal;

    // Update active stage's causal hazards
    this.updateChaseHazards(t, hr.stage);

    // Step full CineActing choreography for Liu Bai & Feng Han
    this.choreo.update(
      t,
      Math.max(dt, 0.016),
      ha ?? null,
      this.host.bossActor?.() ?? null,
      hr,
      br,
      { frozen: this.frozenShiftT !== null, qteActive: !!(this.qte?.active && this.frozenShiftT === null), shiftDur: this.shiftDur, hazards: CHASE_HAZARDS },
    );

    // 1) Omen: glowing ice cracks crawl outward across NE Ice-Dam -> DETONATES at t = 1.18s!
    if (t < 1.18) {
      const crackP = t < 0.18 ? 0 : clamp01((t - 0.18) / 0.96);
      this.iceFx.setCrackProgress(crackP, t);
      if (t >= 0.55) {
        this.crackJetT -= dt;
        if (this.crackJetT <= 0) {
          this.crackJetT = 0.08;
          const jx = DAM_POS.x + ((Math.floor(t * 17) % 3) - 1) * 0.75;
          const jy = 0.65 + (Math.floor(t * 23) % 3) * 0.55;
          this.waterSplash.emitJet(V3(jx, jy, DAM_POS.z + 0.65), V3(-0.32, 0.25, 0.92), 5, 0.02);
        }
      }
    } else if (!this.damShattered) {
      this.doShatterDam();
    } else {
      this.iceFx.setCrackProgress(-1, t);
    }

    // 2) Exterior 3-step flood rise + distant vista events (applied to baseArena even off-screen so Stage 4 reveals fully flooded White Gate Tower!)
    this.setExteriorFloodY(this.evalExteriorFloodY(t));
    this.setVistaEvents(t);

    if (this.stepCue < 1 && t >= 1.22) {
      this.stepCue = 1;
      cue('splash', 0.90);
      shake(0.28 * TUNE.shake);
    } else if (this.stepCue < 2 && t >= T_STAGE2) {
      this.stepCue = 2;
      cue('splash', 0.95);
      shake(0.32 * TUNE.shake);
    } else if (this.stepCue < 3 && t >= T_STAGE3) {
      this.stepCue = 3;
      cue('boom', 0.85);
      cue('splash', 1.0);
      shake(0.38 * TUNE.shake);
    }

    const towerLightK = hr.stage === 2
      ? 0.85
      : (t < FREEZE_T_START ? 0.20 : lerp(0.20, 1.55, smooth((t - FREEZE_T_START) / 0.40)));

    // 3) Cascading Waterfall pouring off the Stage 2 Crimson Tavern Archway (★ Beat 1 DASH 4.95..6.15s) + White Gate Tower Overtop Curtain (Stage 1/4 only!)
    if (hr.stage === 2 && t >= 4.95 && t <= 6.15) {
      const archOp = Math.min(smooth((t - 4.95) / 0.25), t > 5.88 ? 1 - smooth((t - 5.88) / 0.27) : 1) * 0.94;
      this.waterArch.update(Math.max(dt, 0.016), archOp, towerLightK);
    } else {
      this.waterArch.update(0, 0, towerLightK);
    }

    if ((hr.stage === 1 || hr.stage === 4) && t >= 3.40 && t <= 19.35) {
      const activeWestX = t < 9.95
        ? Math.max(-21.0, Math.min(19.0, lerp(18.5, -20.5, smooth((t - 3.40) / 6.55))))
        : -21.0;
      const inK = smooth((t - 3.40) / 0.30);
      const outK = t > 18.75 ? 1.0 - smooth((t - 18.75) / 0.60) : 1.0;
      const op = Math.min(inK, outK) * 0.96;
      this.overtopCurtain.update(Math.max(dt, 0.016), activeWestX, op, towerLightK);
      if (!this.overtopShown) {
        this.overtopShown = true;
        this.emitOvertopSplash(activeWestX, 1.3);
      }
      this.surgeSprayT -= dt;
      if (this.surgeSprayT <= 0) {
        this.surgeSprayT = 0.22;
        this.emitOvertopSplash(activeWestX, 0.92);
      }
    } else {
      this.overtopCurtain.update(0, 25.0, 0, towerLightK);
    }

    // 4) Continuous Smooth-Normal Fluid Tsunami Waves across ALL 4 stages!
    // In Stage 3 (Si River Gorge), seat the continuous river sheet at river-level y = -0.42m so roaring rapids surge BELOW the y=0 Stone Arch Bridge deck while the 3.9m chasing river bore still towers +3.4m overhead!
    this.floodWave.group.position.y = hr.stage === 3 ? -0.42 : 0;
    if (!this.slabsStarted && t >= 1.25) this.beginWaveSlabHeave();
    const wp = this.evalFloodWaveParams(t, hr);
    this.floodWave.update(Math.max(dt, 0.016), {
      frontX: wp.frontX,
      eastX: 19.6,
      crestH: wp.crestH,
      tailH: wp.tailH,
      splitZ: 1.45,
      splitX: -2.05,
      splitOpen: wp.splitOpen,
      splitCloseU: wp.splitCloseU,
      splitHalfW: 2.95,
      opacity: wp.opacity,
      chaseFronts: wp.chaseFronts,
      chaseBounds: wp.chaseBounds,
      flankStream: wp.flankStream,
      towerLightK,
      camSightHero: hr.stage === 4 && t >= 16.50 ? [0.25, 1.45] : [hr.x, hr.z],
    });
    if (hr.stage === 1 || hr.stage === 4) {
      this.updateFlotsam(Math.max(dt, 0.016), wp.chaseFronts[0]?.x ?? wp.frontX, wp.opacity, wp.splitOpen, 1.45);
    } else {
      this.flotsamBatch.mesh.visible = false;
    }

    if (this.frozenShiftT === null && wp.opacity > 0.15 && wp.chaseFronts.length > 0) {
      this.waveSprayT -= dt;
      if (this.waveSprayT <= 0) {
        this.waveSprayT = 0.20;
        const cf = wp.chaseFronts[0];
        this.waterSplash.emitSplash(V3(cf.x, Math.max(0.45, cf.crestH * 0.62), cf.z), {
          count: 4, speed: 2.8, up: 3.4, spread: 1.4, waterY: 0.04, dirX: cf.dirX * 2.6, dirZ: cf.dirZ * 2.6,
        });
      }
    }

    // ★ Beat 4 wave-split twin-wing spray eruption (17.62s!)
    if (hr.stage === 4 && t >= 17.62 && !this.beat4SplitBurstFired) {
      this.beat4SplitBurstFired = true;
      for (const side of [-1, 1] as const) {
        for (const wx of [-1.0, 0.8, 2.6]) {
          this.waterSplash.emitSplash(V3(wx, 0.72, 1.45 + side * (side < 0 ? 1.8 : 1.45)), {
            count: side < 0 ? 5 : 2, speed: 2.6, up: side < 0 ? 3.6 : 1.9, spread: 0.55, waterY: 0.04, dirZ: side * (side < 0 ? 2.8 : 1.0),
          });
        }
      }
    }

    // Wash collapsible slabs cleanly into water channels (all finished before Stage 4 returns at 15.80s!)
    for (const ws of this.waveSlabs) {
      if (!ws.sunk && ws.piece && t >= ws.sinkAt) {
        ws.sunk = true;
        this.host.grid.setPit(ws.rect, 'water');
        this.host.blocks.removePiece(ws.piece);
        if (hr.stage === 1 || hr.stage === 4) {
          this.spawnDriftingSlabBricks(ws.rect);
          const cx = (ws.rect.x0 + ws.rect.x1) * 0.5, cz = (ws.rect.z0 + ws.rect.z1) * 0.5;
          fxRing(V3(cx, -0.44, cz), 0xbceeff, 1.10, { life: 0.40, width: 0.20, fill: 0.07 });
        }
      }
    }

    // 5) Surface all 5 floating ice floes as Stage 4 returns to flooded White Gate Tower (t >= 15.85s)
    if (!this.floesSpawned && t >= 15.85) this.spawnFloatingFloes(true);

    // 6) Advance water splashes, ripples, and parabolic translucent ice shards
    this.waterSplash.update(Math.max(dt, 0.016));
    this.iceFx.update(Math.max(dt, 0.016), (sx, sy, sz) => {
      this.waterSplash.spawnRipple(sx, sy + 0.02, sz, 0.52);
      this.waterSplash.emitSplash(V3(sx, sy + 0.04, sz), { count: 2, speed: 1.2, up: 1.6, spread: 0.18, waterY: sy });
    });

    // 7) Keep White Gate Tower cold & unlit during Stage 1/4 pre-freeze, then SNAP warm golden windows & eaves lanterns ON at Freeze Frame (t >= FREEZE_T_START)!
    if (hr.stage === 1 || hr.stage === 4) {
      if (t < FREEZE_T_START) {
        this.towerDarkMask.mesh.visible = true;
        this.towerGlowLight.intensity = 0.24;
      } else {
        this.towerDarkMask.mesh.visible = false;
        if (!this.towerLitFired) {
          this.towerLitFired = true;
          fxFlare(V3(-1.96, 3.35, -13.1), 0xffcb64, 4.6, 0.58);
          cue('reveal', 0.78);
        }
        if (t < FREEZE_T_START + 0.45) {
          this.towerGlowLight.intensity = lerp(0.24, 5.2, smooth((t - FREEZE_T_START) / 0.45));
        } else {
          this.towerGlowLight.intensity = lerp(5.2, 3.8, smooth((t - (FREEZE_T_START + 0.45)) / 1.40));
        }
      }
    }
  }

  update(realDt: number, skipPressed: boolean, qteInput?: SetpieceQteInputSnap) {
    if (this.introActive) {
      this.introT += realDt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    if (this.shiftActive) {
      this.host.setHeroInv(30);

      // Frozen QA inspection mode
      if (this.frozenShiftT !== null) {
        this.shiftT = this.frozenShiftT;
        this.cineShot.setTime(this.shiftT);
        this.updateShiftVisuals(this.shiftT, 0.001);
        if (this.floe2EarlySpawned || this.floesSpawned) this.updateFloes(0.001);
        return;
      }

      let simDt = realDt;
      if (this.qte?.active && qteInput) {
        const step = this.qte.step(realDt, this.shiftT, qteInput);
        if (step.skipped) {
          this.skipShift();
          return;
        }
        simDt = step.simDt;
      } else if (qteInput?.skipHeld && this.shiftT > 0.45) {
        this.skipShift();
        return;
      } else if (skipPressed && this.shiftT > 0.45 && !this.qte?.active) {
        this.skipShift();
        return;
      }

      this.shiftT += simDt;
      this.cineShot.setTime(this.shiftT);
      this.updateShiftVisuals(this.shiftT, simDt);

      if (this.shiftT >= this.shiftDur) {
        if (this.qte?.active) this.qte.finish(false);
        this.cineShot.stop();
        CINE_LENS.reset();
        GRADE.flash = 0;
        worldCamera.up.set(0, 1, 0);
        this.restoreBaseArenaVisibility();
        this.overtopCurtain.group.visible = false;
        this.waterArch.group.visible = false;
        this.floodWave.group.visible = false;
        this.flotsamBatch.mesh.visible = false;
        this.chaseHazardBatch.mesh.visible = false;
        this.stormDebris.batch.mesh.visible = false;
        this.towerDarkMask.mesh.visible = false;
        this.flybyPosts.mesh.visible = false;
        this.waterSplash.clear();
        this.iceFx.setCrackProgress(-1, 0);
        this.choreo.reset();
        this.setVistaEvents(SHIFT_DUR);
        this.towerGlowLight.intensity = 3.8;
        this.setExteriorFloodY(EXTERIOR_P2_Y);
        const coll = this.host.sp.fixed?.collapsible ?? [];
        for (const r of coll) this.host.grid.setPit(r, 'water');
        // Guarantee zero lingering slab pieces when transitioning into live P2 combat!
        for (const ws of this.waveSlabs) {
          if (ws.piece && ws.piece.state !== 'gone') this.host.blocks.removePiece(ws.piece);
          ws.sunk = true;
        }
        for (const fl of this.floes) {
          if (fl.state === 'rising' || fl.state === 'ready') this.host.grid.set(fl.rect, FLOOR);
        }
        this.host.refreshNav();
        this.host.setHeroScriptPose?.(null);
        const ha = this.host.heroActor?.();
        if (ha) ha.body.position.set(0, 0, 0);
        this.ensureHeroSafe();
        this.host.ensureFoesDry();
        this.shiftActive = false;
        this.shifted = true;
        this.host.onShiftEnd?.();
        this.host.setHeroInv(1.0);
      }
    }

    if (!this.shiftActive) {
      // Let any residual splashes/ice shards settle naturally after P2 starts
      this.waterSplash.update(realDt);
      this.iceFx.update(realDt);
    }
    if (this.floe2EarlySpawned || this.floesSpawned) this.updateFloes(realDt);
  }

  camPose(normal: BaimenCam): BaimenCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      const shotBase0 = V3(hp.x + 1.8, 4.65, hp.z + 7.8);
      const shotBase1 = V3(hp.x + 1.1, 5.05, hp.z + 8.1);
      const shotLook0 = V3(-1.8, -1.65, -13.5);
      const shotLook1 = V3(-1.5, -1.85, -14.2);
      const shotFov = 46;
      const midBase = V3(hp.x + 0.6, 8.2, hp.z + 9.8);
      const midLook = V3(-1.2, -0.4, -10.5);
      const midFov = 46;

      if (this.introT < 1.10) {
        const p = smooth(this.introT / 1.10);
        return {
          base: shotBase0.clone().lerp(shotBase1, p),
          look: shotLook0.clone().lerp(shotLook1, p),
          fov: shotFov - 0.8 * p,
        };
      }
      if (this.introT < 1.60) {
        const p = smooth((this.introT - 1.10) / 0.50);
        return {
          base: shotBase1.clone().lerp(midBase, p),
          look: shotLook1.clone().lerp(midLook, p),
          fov: (shotFov - 0.8) + (midFov - (shotFov - 0.8)) * p,
        };
      }
      const p = smooth((this.introT - 1.60) / (this.introDur - 1.60));
      return {
        base: midBase.clone().lerp(normal.base, p),
        look: midLook.clone().lerp(normal.look, p),
        fov: midFov + (normal.fov - midFov) * p,
      };
    }

    if (this.shiftActive) {
      const cf = this.evalChaseCamFrame(this.shiftT);
      const pose = this.cineShot.camPose(normal, (cam, t) => {
        // Apply exact speed-coupled FOV widening cleanly during chase (preserving smooth enter/exit normal blends!)
        if (t >= 0.65 && t <= FREEZE_T_END) {
          cam.fov = cf.fov;
        }
      });
      if (pose) {
        // Apply subtle corner-banking & ankle-slide Dutch roll via camera.up around view forward axis (always zeroed outside chase!)
        const roll = this.shiftT >= 1.18 && this.shiftT <= 16.30 ? cf.roll : 0;
        if (Math.abs(roll) > 1e-4) {
          const fx = pose.look.x - pose.base.x;
          const fy = pose.look.y - pose.base.y;
          const fz = pose.look.z - pose.base.z;
          const fl = Math.hypot(fx, fy, fz) || 1;
          // right = normalize(forward x worldUp) = (-fz, 0, fx) / hypot
          const rl = Math.hypot(fx, fz) || 1;
          const rx = -fz / rl, rz = fx / rl;
          const c = Math.cos(roll), s = Math.sin(roll);
          worldCamera.up.set(rx * s, c, rz * s).normalize();
        } else {
          worldCamera.up.set(0, 1, 0);
        }
        return pose;
      }
    }

    worldCamera.up.set(0, 1, 0);
    return null;
  }

  private measureActorScreenPct(a: BattleActor | null | undefined) {
    if (!a) return null;
    a.root.updateMatrixWorld(true);
    worldCamera.updateMatrixWorld(true);
    const b = a.bones;
    const pts: THREE.Vector3[] = [];
    const headBone = b.hat ?? b.head;
    let headNdcX = 0, headNdcY = -2;
    if (headBone) {
      const p = new THREE.Vector3();
      headBone.getWorldPosition(p);
      p.y += b.hat ? 0.22 : 0.28;
      pts.push(p);
      const hp = p.clone().project(worldCamera);
      headNdcX = hp.x;
      headNdcY = hp.y;
    }
    const footBones = [b.footL, b.footR, b.shinL, b.shinR].filter(Boolean);
    for (const fb of footBones) {
      const p = new THREE.Vector3();
      fb.getWorldPosition(p);
      if (fb === b.shinL || fb === b.shinR) p.y -= 0.34;
      pts.push(p);
    }
    if (pts.length < 2) {
      const rp = new THREE.Vector3();
      a.root.getWorldPosition(rp);
      pts.push(rp.clone().add(V3(0, 1.82, 0)), rp.clone());
      const hp = pts[0].clone().project(worldCamera);
      headNdcX = hp.x;
      headNdcY = hp.y;
    }
    let yMin = Infinity, yMax = -Infinity, xMin = Infinity, xMax = -Infinity;
    let anyFront = false;
    for (const p of pts) {
      const ndc = p.clone().project(worldCamera);
      if (ndc.z < 1.0 && ndc.z > -1.0) anyFront = true;
      if (ndc.y < yMin) yMin = ndc.y;
      if (ndc.y > yMax) yMax = ndc.y;
      if (ndc.x < xMin) xMin = ndc.x;
      if (ndc.x > xMax) xMax = ndc.x;
    }
    const pct = anyFront ? Math.max(0, Math.min(100, ((yMax - yMin) * 0.5) * 100)) : 0;
    const inView = anyFront && xMax > -1.0 && xMin < 1.0 && yMax > -1.0 && yMin < 1.0;
    const toPct = (ndc: number) => +(((ndc + 1) * 0.5) * 100).toFixed(1);
    const headPct = anyFront ? toPct(headNdcY) : 0;
    const headPctX = anyFront ? toPct(headNdcX) : 0;
    const headMinEdgePct = anyFront
      ? +Math.min(headPct, 100 - headPct, headPctX, 100 - headPctX).toFixed(1)
      : -1;
    return {
      pct: +pct.toFixed(1),
      headPct,
      headPctX,
      headMinEdgePct,
      footPct: anyFront ? toPct(yMin) : 0,
      inView,
    };
  }

  state() {
    const ext = this.host.root.getObjectByName('baimenExteriorFlood');
    const ha = this.host.heroActor?.();
    const ba = this.host.bossActor?.();
    const heroBox = this.measureActorScreenPct(ha);
    const bossBox = this.measureActorScreenPct(ba);
    let heroBossDist = 0;
    let footLWorld: [number, number, number] | null = null;
    let footRWorld: [number, number, number] | null = null;
    let heroHeadTopY: number | null = null;
    let heroFootMinY: number | null = null;
    if (ha) {
      ha.root.updateMatrixWorld(true);
      const fl = ha.bones.footL, fr = ha.bones.footR;
      const hb = ha.bones.hat ?? ha.bones.head;
      if (hb) {
        const hp = new THREE.Vector3();
        hb.getWorldPosition(hp);
        heroHeadTopY = +(hp.y + (ha.bones.hat ? 0.22 : 0.28)).toFixed(3);
      }
      if (fl) { const p = new THREE.Vector3(); fl.getWorldPosition(p); footLWorld = [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]; }
      if (fr) { const p = new THREE.Vector3(); fr.getWorldPosition(p); footRWorld = [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]; }
      if (footLWorld && footRWorld) heroFootMinY = +Math.min(footLWorld[1], footRWorld[1]).toFixed(3);
    }
    if (ha && ba) {
      ba.root.updateMatrixWorld(true);
      const hpW = new THREE.Vector3(), bpW = new THREE.Vector3();
      ha.body.getWorldPosition(hpW);
      ba.body.getWorldPosition(bpW);
      heroBossDist = +Math.hypot(hpW.x - bpW.x, hpW.z - bpW.z).toFixed(2);
    }
    return {
      introActive: this.introActive,
      introT: +this.introT.toFixed(2),
      shiftActive: this.shiftActive,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      shiftTExact: this.shiftT,
      shiftDur: SHIFT_DUR,
      activeStage: this.activeStage,
      heroPos: [+this.lastHeroSample.x.toFixed(3), +this.lastHeroSample.y.toFixed(3), +this.lastHeroSample.z.toFixed(3)],
      heroSpeed: +this.lastHeroSample.speed.toFixed(2),
      heroDist: +this.lastHeroSample.dist.toFixed(2),
      footLWorld,
      footRWorld,
      heroHeadTopY,
      heroFootMinY,
      hazards: CHASE_HAZARDS,
      exteriorFloodY: ext ? +ext.position.y.toFixed(2) : null,
      heroScreenPct: heroBox?.pct ?? 0,
      heroHeadPct: heroBox?.headPct ?? 0,
      heroHeadPctX: heroBox?.headPctX ?? 0,
      heroHeadMinEdgePct: heroBox?.headMinEdgePct ?? -1,
      heroInView: heroBox?.inView ?? false,
      bossScreenPct: bossBox?.pct ?? 0,
      heroBossDist,
      qteMode: this.qteMode,
      qte: this.qte ? {
        active: this.qte.active,
        ...this.qte.getResult(),
        hud: this.qte.hudState(),
      } : null,
      floes: this.floes.map(f => ({ id: f.id, state: f.state, x: f.x, z: f.z, t: +f.t.toFixed(2) })),
    };
  }

  dispose() {
    this.cineShot.stop();
    CINE_LENS.reset();
    GRADE.flash = 0;
    slashArc.clear();
    worldCamera.up.set(0, 1, 0);
    this.restoreBaseArenaVisibility();
    this.streetStage?.dispose();
    this.streetStage = null;
    this.riverStage?.dispose();
    this.riverStage = null;
    this.qte?.dispose();
    this.overtopCurtain.dispose();
    this.waterArch.dispose();
    this.floodWave.dispose();
    this.waterSplash.dispose();
    this.iceFx.dispose();
    this.choreo.dispose();
    this.flotsamBatch.dispose();
    this.chaseHazardBatch.dispose();
    this.stormDebris.dispose();
    this.towerDarkMask.dispose();
    this.flybyPosts.dispose();
    this.host.setHeroScriptPose?.(null);
    this.drumSolid.on = false;
    this.damSolid.on = false;
    for (const ws of this.waveSlabs) {
      if (ws.piece && ws.piece.state !== 'gone') this.host.blocks.removePiece(ws.piece);
    }
    this.waveSlabs = [];
    this.group.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const mat = o.material;
        if (Array.isArray(mat)) mat.forEach(m => m.dispose());
        else mat?.dispose();
      }
    });
    this.group.parent?.remove(this.group);
  }
}
