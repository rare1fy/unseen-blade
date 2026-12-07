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
}

// ================================================================== 20.60s 4-Act Hollywood Chase-Fight Route (120.23 m, ~7.53 m/s zero-slip sprint!)
// Clockwise causal escape directly AWAY from the exploding NE Ice-Dam:
//   Act I  (0.00..4.55s): Start facing NE Ice-Dam -> Dam Explosion + 4.2m Tsunami on her heels -> Glacier Avalanche Weave -> East Breach Hurdle (Low Side-3/4 Panic Sweep!) -> SE Pillar Weave
//   Act II (4.55..8.00s): Feng Han shears 6.5m South Gatehouse Roof -> ★ Beat 1 DASH (Ankle-Height Slide!) -> South Rafter Vault -> SW Chariot-Timber Breach Hurdle
//   Act III(8.00..16.68s): 3-Piece West Wall Collapse Weave -> West Cross-Lintel Hurdle+Roll -> ★ Beat 2 JUMP (NW Chasm -> Glowing Floe!) -> Tower Gate Beam Vault -> ★ Beat 3 SLASH (Close-Quarters Feng Han Ambush under White Gate Tower!) -> East Pillar Weave -> Real East Channel Twin Rafts -> Drum Dais!
//   Act IV (16.68..20.60s): Low Heroic 180° Orbit -> 4.2m Tsunami Wall + Plunging Boss -> ★ Beat 4 Golden Wave-Split -> Blazing White Gate Tower Freeze Frame!
const CHASE_WP: ReadonlyArray<readonly [number, number, string]> = [
  [ 15.2, -10.8, 'omen_start'],
  [ 15.4,  -7.4, 'pushoff'],
  [ 14.6,  -2.2, 'east_glacier_weave'],
  [ 15.6,   3.4, 'east_breach_hurdle'],
  [ 13.8,   6.8, 'se_turn_in'],
  [  9.4,   8.0, 'se_turn_mid'],
  [  7.6,  11.8, 'se_exit_clear'],
  [  4.2,  12.6, 'beat1_roof_in'],
  [ -0.8,  12.6, 'beat1_roof_out'],
  [ -4.8,  12.6, 'south_rafter_vault'],
  [ -8.8,  11.0, 'sw_turn_in'],
  [-10.0,   7.4, 'sw_turn_mid'],
  [-15.0,   5.8, 'west_entry'],
  [-16.2,   1.8, 'west_wall_weave'],
  [-16.8,  -3.4, 'west_lintel_roll'],
  [-16.8,  -8.4, 'west_north_run'],
  [-16.4, -12.4, 'beat2_nw_takeoff'],
  [-14.4, -15.6, 'beat2_floe_land'],
  [-11.2, -15.0, 'north_nw_land'],
  [-10.2, -10.2, 'north_curve_in'],
  [ -7.4,  -6.2, 'north_corridor_in'],
  [ -2.4,  -5.6, 'beat3_clash'],
  [  3.2,  -5.4, 'north_east_out'],
  [  7.6,  -2.4, 'east_channel_turn'],
  [  7.6,   1.8, 'dais_takeoff'],
  [  4.8,   2.2, 'dais_raft_1'],
  [  1.6,   2.1, 'dais_raft_2'],
  [ -2.20,  1.95, 'dais_plant'],
  [ -1.95,  1.95, 'dais_final'],
];

interface ChaseSplineSample {
  x: number;
  z: number;
  s: number;
  yaw: number;
  curv: number;
}

const CHASE_SPLINE: ChaseSplineSample[] = [];
const CHASE_TAG_S: Record<string, number> = {};

(function buildChaseSpline() {
  const steps = 16;
  const raw: Array<{ x: number; z: number }> = [];
  const n = CHASE_WP.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = CHASE_WP[Math.max(0, i - 1)];
    const p1 = CHASE_WP[i];
    const p2 = CHASE_WP[i + 1];
    const p3 = CHASE_WP[Math.min(n - 1, i + 2)];
    for (let k = 0; k < steps; k++) {
      const u = k / steps;
      const u2 = u * u, u3 = u2 * u;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3);
      const z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3);
      raw.push({ x, z });
    }
  }
  raw.push({ x: CHASE_WP[n - 1][0], z: CHASE_WP[n - 1][1] });

  const cum: number[] = [0];
  for (let i = 1; i < raw.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z));
  }
  for (let i = 0; i < n; i++) {
    const idx = Math.min(raw.length - 1, i * steps);
    CHASE_TAG_S[CHASE_WP[i][2]] = cum[idx];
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
  for (let i = 0; i < raw.length; i++) {
    const i0 = Math.max(0, i - 4);
    const i1 = Math.min(raw.length - 1, i + 4);
    const ds = Math.max(0.15, cum[i1] - cum[i0]);
    const dy = wrapAng(yaws[i1] - yaws[i0]);
    CHASE_SPLINE.push({
      x: raw[i].x,
      z: raw[i].z,
      s: cum[i],
      yaw: yaws[i],
      curv: Math.max(-0.55, Math.min(0.55, dy / ds)),
    });
  }
})();

// Uniform high-energy time -> arc-length schedule (~7.53 m/s athletic zero-slip sprint across 1.25..16.68s!)
const CHASE_TS: ReadonlyArray<readonly [number, number]> = [
  [ 0.00, 0.0],
  [ 0.78, 0.0],
  [ 1.25, CHASE_TAG_S.pushoff],
  [ 4.89, CHASE_TAG_S.beat1_roof_in],
  [ 5.56, CHASE_TAG_S.beat1_roof_out],
  [10.35, CHASE_TAG_S.beat2_nw_takeoff],
  [10.86, CHASE_TAG_S.beat2_floe_land],
  [11.34, CHASE_TAG_S.north_nw_land],
  [13.32, CHASE_TAG_S.beat3_clash],
  [15.36, CHASE_TAG_S.dais_takeoff],
  [15.76, CHASE_TAG_S.dais_raft_1],
  [16.19, CHASE_TAG_S.dais_raft_2],
  [16.68, CHASE_TAG_S.dais_plant],
  [17.52, CHASE_TAG_S.dais_plant],
  [17.88, CHASE_TAG_S.dais_final],
  [SHIFT_DUR, CHASE_TAG_S.dais_final],
];

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * clamp01(t);
}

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
  // Smooth ease-in during pushoff (0.95..1.45), smooth ease-out into skid plant (18.45..18.85), crisp linear speed elsewhere!
  if (i === 1) {
    // Push-off launch: accelerating smoothly from 0 to cruise speed (~8.5 m/s)
    const ease = u * u * (2 - u);
    const deriv = (4 * u - 3 * u * u) / dt;
    return { s: s0 + (s1 - s0) * ease, speed: (s1 - s0) * deriv };
  }
  if (i === 13) {
    // Beat 4 half-step lunge
    const ease = smooth(u);
    const deriv = (6 * u * (1 - u)) / dt;
    return { s: s0 + (s1 - s0) * ease, speed: (s1 - s0) * deriv };
  }
  return { s: s0 + (s1 - s0) * u, speed: segV };
}

function sampleSplineAtS(s: number): ChaseSplineSample {
  const n = CHASE_SPLINE.length;
  if (s <= 0) return CHASE_SPLINE[0];
  if (s >= CHASE_SPLINE[n - 1].s) return CHASE_SPLINE[n - 1];
  let lo = 0, hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (CHASE_SPLINE[mid].s <= s) lo = mid; else hi = mid;
  }
  const a = CHASE_SPLINE[lo];
  const b = CHASE_SPLINE[hi];
  const u = (s - a.s) / Math.max(1e-5, b.s - a.s);
  return {
    x: lerp(a.x, b.x, u),
    z: lerp(a.z, b.z, u),
    s,
    yaw: lerpAngle(a.yaw, b.yaw, u),
    curv: lerp(a.curv, b.curv, u),
  };
}

/** Deterministic 20.60s 4-Act Hollywood chase route (120.23 m, ~7.53 m/s zero-slip sprint, exact hazard & raft contact arcs!). */
export function evalHeroRoute(t: number): RouteSample {
  const { s, speed } = evalArcSAndSpeed(t);
  const sp = sampleSplineAtS(s);

  let y = 0;
  let airborne = false;
  if (t >= 2.46 && t < 2.96) {
    // Act I: High athletic hurdle over East Spillway Breach & Boiling Geyser (peak 2.71s!)
    const u = (t - 2.46) / 0.50;
    y = Math.sin(u * Math.PI) * 0.90;
    airborne = u > 0.08 && u < 0.92;
  } else if (t >= 7.06 && t < 7.54) {
    // Act IIb: Athletic hurdle over SW Flooded Chariot-Timber Breach (peak 7.30s!)
    const u = (t - 7.06) / 0.48;
    y = Math.sin(u * Math.PI) * 0.86;
    airborne = u > 0.08 && u < 0.92;
  } else if (t >= 8.94 && t < 9.36) {
    // Act IIIa: High hurdle cleanly OVER fallen West Cross-Lintel (peak +0.86m at 9.15s -> lands into shoulder half-roll!)
    const u = (t - 8.94) / 0.42;
    y = Math.sin(u * Math.PI) * 0.86;
    airborne = u > 0.08 && u < 0.90;
  } else if (t >= 10.35 && t < 10.86) {
    // ★ Beat 2a JUMP: Long soaring leap (+1.22m) across shattered NW Chasm -> exact touchdown on NW Ice Floe at 10.86s!
    const u = (t - 10.35) / 0.51;
    y = Math.sin(u * Math.PI) * 1.22;
    airborne = u > 0.08 && u < 0.92;
  } else if (t >= 10.86 && t < 11.34) {
    // ★ Beat 2b: Single-beat buoyant dip on NW Ice Floe -> explosive rebound (+0.94m) onto North Corridor (11.34s)!
    const u = (t - 10.86) / 0.48;
    y = u < 0.17 ? -0.16 * Math.sin((u / 0.17) * Math.PI) : Math.sin(((u - 0.17) / 0.83) * Math.PI) * 0.94;
    airborne = u > 0.22 && u < 0.92;
  } else if (t >= 15.36 && t < 15.76) {
    // Act IIId: Takeoff off East Rampart lip over flooded East Channel -> exact touchdown on Raft 1 (15.76s!)
    const u = (t - 15.36) / 0.40;
    y = Math.sin(u * Math.PI) * 0.74;
    airborne = u > 0.10 && u < 0.90;
  } else if (t >= 15.76 && t < 16.19) {
    // Act IIIe: Absorb Raft 1 dip -> rebound leap -> exact touchdown on Raft 2 (16.19s!)
    const u = (t - 15.76) / 0.43;
    y = u < 0.20 ? -0.15 * Math.sin((u / 0.20) * Math.PI) : Math.sin(((u - 0.20) / 0.80) * Math.PI) * 0.76;
    airborne = u > 0.24 && u < 0.90;
  } else if (t >= 16.19 && t < 16.68) {
    // Act IIIf: Absorb Raft 2 dip -> rebound landing onto Dry Central Drum Dais (16.68s!)
    const u = (t - 16.19) / 0.49;
    y = u < 0.20 ? -0.15 * Math.sin((u / 0.20) * Math.PI) : Math.sin(((u - 0.20) / 0.80) * Math.PI) * 0.70;
    airborne = u > 0.24 && u < 0.90;
  }

  // Omen faces North straight at NE Ice-Dam & Feng Han -> whips smoothly through West (+PI/2) into Southward sprint; Drum Dais skid-turns East!
  let yaw = sp.yaw;
  if (t < 1.05) {
    const damYawPos = Math.PI * 2 + Math.atan2(DAM_POS.x - sp.x, DAM_POS.z - sp.z); // ~+3.26 rad -> lerps down through +PI/2 (inward West)!
    yaw = t < 0.68 ? wrapAngle(damYawPos) : wrapAngle(lerp(damYawPos, sp.yaw, smooth((t - 0.68) / 0.37)));
  } else if (t >= 16.68) {
    const endYaw = Math.PI * 0.5 - 0.18;
    yaw = t < 17.22 ? lerpAngle(sp.yaw, endYaw, smooth((t - 16.68) / 0.54)) : endYaw;
  }

  return { x: sp.x, y, z: sp.z, yaw, speed, dist: s, curv: sp.curv, airborne };
}

/** Precomputed exact spline intercepts for every causal chase hazard (guarantees 0.00 m coordinate mismatch!). */
export interface ChaseHazardAnchor {
  id: string;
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
  // Actor true right (+right = INWARD toward arena center on clockwise loop; out = -right = OUTWARD toward battlements & Tower!)
  const rightX = -Math.cos(r.yaw), rightZ = Math.sin(r.yaw);
  return { id, tContact, x: r.x, z: r.z, yaw: r.yaw, fwdX, fwdZ, rightX, rightZ, outX: -rightX, outZ: -rightZ };
}

export const CHASE_HAZARDS = {
  eastGlacier: makeAnchor('east_glacier',  1.95),
  eastBreach:  makeAnchor('east_breach',   2.71),
  sePillar:    makeAnchor('se_pillar',     3.75),
  beat1Roof:   makeAnchor('beat1_roof',    5.22),
  southRafter: makeAnchor('south_rafter',  6.09),
  swBreach:    makeAnchor('sw_breach',     7.30),
  westWall:    makeAnchor('west_wall',     8.45),
  westLintel:  makeAnchor('west_lintel',   9.15),
  nwTakeoff:   makeAnchor('nw_takeoff',   10.35),
  nwFloe:      makeAnchor('nw_floe',      10.86),
  northBeam:   makeAnchor('north_beam',   12.25),
  beat3Clash:  makeAnchor('beat3_clash',  13.32),
  eastPillar:  makeAnchor('east_pillar',  14.55),
  eastRaft1:   makeAnchor('east_raft1',   15.76),
  eastRaft2:   makeAnchor('east_raft2',   16.19),
} as const;

/** Active Hunter Feng Han Route (20.60s): shears NE Ice-Dam -> hunts across crests -> shears 6.5m Gatehouse Roof -> SWOOPS DIRECTLY INTO NORTH CORRIDOR AHEAD OF LIU BAI for ★ Beat 3 duel -> blasted onto 4.2m Tsunami Crest -> plunges blade-first for ★ Beat 4 standoff (4.71m)! */
function evalBossRoute(t: number): RouteSample {
  // 0.00..1.35: Perched atop NE Ice-Dam Bastion (13.8, 2.0, -16.4) slashing open the NE Ice-Dam!
  if (t < 1.35) {
    return { x: 13.8, y: 2.0, z: -16.4, yaw: 0.25, speed: 0, dist: 0, curv: 0, airborne: false };
  }
  // 1.35..4.55: Vaults across the central-south high crest to cut ahead of her South Gate approach!
  if (t < 4.55) {
    const u = smooth((t - 1.35) / 3.20);
    return {
      x: lerp(13.8, 1.8, u),
      y: 2.2 + Math.sin(u * Math.PI) * 1.1,
      z: lerp(-16.4, 5.2, u),
      yaw: lerp(0.25, -0.35, u),
      speed: 7.4,
      dist: u * 24.0,
      curv: 0,
      airborne: true,
    };
  }
  // 4.55..7.60: Glides along South inner crest (shearing 6.5m Gatehouse Roof at 4.62s & kicking down South Rafter!)
  if (t < 7.60) {
    const u = smooth((t - 4.55) / 3.05);
    return {
      x: lerp(1.8, -5.8, u),
      y: 2.4 + Math.sin(u * Math.PI) * 0.45,
      z: lerp(5.2, 4.2, u),
      yaw: 0.15,
      speed: 2.6,
      dist: 24.0 + u * 7.6,
      curv: 0,
      airborne: true,
    };
  }
  // 7.60..11.60: Sweeps north across the churning central flood onto White Gate Tower's lower eave (-0.8, 2.8, -11.4)!
  if (t < 11.60) {
    const u = smooth((t - 7.60) / 4.00);
    return {
      x: lerp(-5.8, -0.8, u),
      y: 2.6 + Math.sin(u * Math.PI) * 0.85,
      z: lerp(4.2, -11.4, u),
      yaw: lerp(0.15, -1.35, u),
      speed: 4.1,
      dist: 31.6 + u * 16.4,
      curv: 0,
      airborne: true,
    };
  }
  // 11.60..12.60: SWOOPS OFF WHITE GATE TOWER DIRECTLY DOWN INTO THE NORTH CORRIDOR AHEAD OF HER at (+3.9, 0.0, -5.6)!
  if (t < 12.60) {
    const u = smooth((t - 11.60) / 1.00);
    return {
      x: lerp(-0.8, 3.9, u),
      y: lerp(2.8, 0.0, u * u),
      z: lerp(-11.4, -5.6, u),
      yaw: -Math.PI * 0.5, // Facing West directly into Liu Bai's oncoming charge!
      speed: 7.2,
      dist: 48.0 + u * 7.5,
      curv: 0,
      airborne: u < 0.88,
    };
  }
  // 12.60..13.30: Stands dead-center in North Corridor unleashing blinding 7-blade storm & cyan crescent wave!
  if (t < 13.30) {
    return { x: 3.9, y: 0.0, z: -5.6, yaw: -Math.PI * 0.5, speed: 0, dist: 55.5, curv: 0, airborne: false };
  }
  // 13.30..14.20: BLASTED BACKWARD-EAST by Liu Bai's ★ Beat 3 running cleave up onto the 4.2m East Tsunami Crest!
  if (t < 14.20) {
    const u = smooth((t - 13.30) / 0.90);
    return {
      x: lerp(3.9, 13.8, u),
      y: lerp(0.0, 3.3, Math.pow(u, 0.65)) + Math.sin(u * Math.PI) * 0.65,
      z: lerp(-5.6, -4.8, u),
      yaw: -Math.PI * 0.5,
      speed: 11.0,
      dist: 55.5 + u * 9.9,
      curv: 0,
      airborne: true,
    };
  }
  // 14.20..16.68: Surfs towering 4.2m East Tsunami Crest sweeping toward Central Drum Dais!
  if (t < 16.68) {
    const u = smooth((t - 14.20) / 2.48);
    return {
      x: lerp(13.8, 12.6, u),
      y: 3.45 + Math.sin(u * Math.PI) * 0.45,
      z: lerp(-4.8, 0.8, u),
      yaw: -Math.PI * 0.5 + 0.18,
      speed: 2.3,
      dist: 65.4 + u * 5.7,
      curv: 0,
      airborne: true,
    };
  }
  // 16.68..17.52: PLUNGES BLADE-FIRST DOWN FROM 4.2m TSUNAMI CREST (y=3.5 -> 0.15m) straight at Liu Bai!
  if (t < 17.52) {
    const u = smooth((t - 16.68) / 0.84);
    return {
      x: lerp(12.6, 2.55, u),
      y: lerp(3.50, 0.12, u * u) + Math.sin(u * Math.PI) * 0.42,
      z: lerp(0.8, 0.95, u),
      yaw: -Math.PI * 0.5 + 0.22,
      speed: 11.9,
      dist: 71.1 + u * 10.1,
      curv: 0,
      airborne: true,
    };
  }
  // 17.52..18.20: Blasted cleanly onto dry East edge of Drum Dais (+2.65, 0.95) by ★ Beat 4 Golden Wave-Split!
  if (t < 18.20) {
    const u = smooth((t - 17.52) / 0.68);
    return { x: lerp(2.55, 2.65, u), y: 0, z: 0.95, yaw: -Math.PI * 0.5 + 0.22, speed: 0.2, dist: 81.2, curv: 0, airborne: false };
  }
  // 18.20..20.60: Iconic dry standoff on Central Drum Dais facing Liu Bai (4.71m apart!)
  return { x: 2.65, y: 0, z: 0.95, yaw: -Math.PI * 0.5 + 0.22, speed: 0, dist: 81.2, curv: 0, airborne: false };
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
  private heroWaveObs: FloodWaveObstacle = { x: 15.2, z: -10.8, rx: 0.75, rz: 0.75 };
  private bossWaveObs: FloodWaveObstacle = { x: 13.8, z: -16.4, rx: 0.85, rz: 0.85 };
  private towerGlowLight: THREE.PointLight;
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
      x: CHASE_HAZARDS.beat1Roof.x,
      z: CHASE_HAZARDS.beat1Roof.z,
      yaw: CHASE_HAZARDS.beat1Roof.yaw,
      spanW: 5.8,
      archH: 1.50,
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
   * Low-Angle Multi-Perspective Hollywood Chase Camera (20.60s)!
   *   - 0.00..1.25s: Low over-shoulder looking UP at Feng Han atop the cracking NE Ice-Dam -> smooth inward-West whip-orbit on 1.18s detonation!
   *   - Default Sprint: Heroic waist-height low angle (camY = 1.02m, FOV 56..63°, looking slightly UP at lookY = 1.48m) so 4.2m waves & architecture TOWER overhead!
   *   - 2.10..3.65s: Signature Low Side-3/4 Panic Sweep revealing BOTH Liu Bai sprinting AND the 4.2m curling East Tsunami roaring right behind her heels!
   *   - 4.70..5.75s (★ Beat 1 DASH): Camera slams to ankle height (camY = 0.56m, FOV 65°, Dutch roll) skimming flooded stone under the 6.5m crashing Gatehouse Roof!
   *   - 10.05..11.55s (★ Beat 2 JUMP): Low wide chasm view framing soaring +1.22m leap, glowing NW Ice Floe & 3.15m overtopping waterfall!
   *   - 12.55..13.90s (★ Beat 3 SLASH): Tight visceral over-shoulder martial-arts angle (trailDist = 2.85m, FOV 51°) framing Feng Han blocking the North Corridor beneath White Gate Tower!
   *   - 16.05..20.60s (★ Beat 4 & Freeze Frame): Smooth 180° heroic polar orbit settling at low upward-tilted camY = 1.24 -> 1.16m so 4.2m parted tsunami walls & lit 3-storey White Gate Tower loom monumental!
   */
  private evalChaseCamFrame(t: number): { base: [number, number, number]; look: [number, number, number]; fov: number; roll: number } {
    const hr = evalHeroRoute(t);
    const sp = sampleSplineAtS(hr.dist);
    const spAhead = sampleSplineAtS(Math.min(CHASE_SPLINE[CHASE_SPLINE.length - 1].s, hr.dist + 2.6));
    let camYaw: number;
    if (t < 1.22) {
      // Face North straight at NE Ice-Dam, then sweep cleanly through +PI/2 (inward West open arena!) into South chase heading!
      const damYawPos = Math.PI * 2 + Math.atan2(DAM_POS.x - hr.x, DAM_POS.z - hr.z); // ~+3.26 rad
      const tgtYaw = spAhead.yaw < 0 ? spAhead.yaw : spAhead.yaw; // ~+0.06 rad
      camYaw = t < 0.72 ? wrapAngle(damYawPos) : wrapAngle(lerp(damYawPos, tgtYaw, smooth((t - 0.72) / 0.50)));
    } else {
      camYaw = lerpAngle(sp.yaw, spAhead.yaw, 0.42);
    }

    const hx = hr.x, hy = hr.y, hz = hr.z;
    const fwdX = Math.sin(camYaw), fwdZ = Math.cos(camYaw);
    // On clockwise loop, +right = (-fwdZ, fwdX) points strictly INWARD toward open arena center!
    const inX = -fwdZ, inZ = fwdX;

    // Signature cinema beat envelopes
    const omenK = t < 0.85 ? 1 - smooth((t - 0.62) / 0.23) : 0;
    // True Heroic Side-3/4 Panic Sweep (2.05..3.45s): camera rides inward-forward on her right flank looking BACK-DIAGONALLY across her sprinting side profile straight into the 3.7m East Tsunami towering behind her heels!
    const panicK = t >= 2.00 && t <= 3.55
      ? Math.min(smooth((t - 2.00) / 0.38), 1 - smooth((t - 3.05) / 0.50))
      : 0;
    const slideK = t >= 4.65 && t <= 5.75
      ? Math.min(smooth((t - 4.65) / 0.28), 1 - smooth((t - 5.38) / 0.37))
      : 0;
    // Brief camera lift over vaulted crossbeams (southRafter 6.09s, northBeam 12.25s) so passed beam NEVER hides her boots!
    const vault1K = t >= 5.95 && t <= 6.55
      ? Math.min(smooth((t - 5.95) / 0.18), 1 - smooth((t - 6.32) / 0.23))
      : 0;
    const vault2K = t >= 12.10 && t <= 12.70
      ? Math.min(smooth((t - 12.10) / 0.18), 1 - smooth((t - 12.48) / 0.22))
      : 0;
    const vaultK = Math.max(vault1K, vault2K);
    const rollK = t >= 8.95 && t <= 9.88
      ? Math.min(smooth((t - 8.95) / 0.22), 1 - smooth((t - 9.52) / 0.36))
      : 0;
    const leapK = t >= 10.05 && t <= 11.55
      ? Math.min(smooth((t - 10.05) / 0.30), 1 - smooth((t - 11.15) / 0.40))
      : 0;
    const clashK = t >= 12.55 && t <= 13.95
      ? Math.min(smooth((t - 12.55) / 0.30), 1 - smooth((t - 13.52) / 0.43))
      : 0;

    // Low heroic waist-height chase framing (1.02m default -> 0.56m ankle slide -> +0.55m vault clear -> 0.96m tight boss clash!)
    const trailDist = 3.35
      - omenK * 0.15
      - slideK * 0.28
      - clashK * 0.50
      + leapK * 0.52
      - rollK * 0.20;
    const inwardOff = 0.78
      + omenK * 0.12
      - slideK * 0.12
      + clashK * 0.20
      + leapK * 0.45
      + Math.max(-0.32, Math.min(0.32, hr.curv * 1.0));
    const camY = 1.02
      + hy * 0.74
      + omenK * 0.04
      - slideK * 0.46
      + vaultK * 0.58
      - clashK * 0.06
      + leapK * 0.14
      - rollK * 0.14;

    const rearBase: [number, number, number] = [
      hx - fwdX * trailDist + inX * inwardOff,
      camY,
      hz - fwdZ * trailDist + inZ * inwardOff,
    ];
    const lookDist = 7.2 - clashK * 0.8 + leapK * 1.6;
    const rearLook: [number, number, number] = [
      hx + fwdX * lookDist - inX * (0.20 + clashK * 0.12),
      1.48 + hy * 0.82 + omenK * 0.52 - slideK * 0.42 - vaultK * 0.18 + leapK * 0.14 - clashK * 0.04,
      hz + fwdZ * lookDist - inZ * (0.20 + clashK * 0.12),
    ];

    // Smooth polar swing into Side-3/4 Panic Wave Camera (rides inward-ahead looking back-diagonally past her sprinting body into the 3.7m curling tsunami behind her heels!)
    let chaseBase: [number, number, number] = rearBase;
    let chaseLook: [number, number, number] = rearLook;
    if (panicK > 0.001) {
      const panicBase: [number, number, number] = [
        hx + fwdX * 1.25 + inX * 4.55,
        0.96 + hy * 0.65,
        hz + fwdZ * 1.25 + inZ * 4.55,
      ];
      const panicLook: [number, number, number] = [
        hx - fwdX * 2.10 - inX * 0.55,
        1.56 + hy * 0.65,
        hz - fwdZ * 2.10 - inZ * 0.55,
      ];
      // Polar-angle interpolation around hero's inward flank guarantees hero NEVER leaves center or clips near-plane during swing!
      const a0 = Math.atan2(rearBase[0] - hx, rearBase[2] - hz);
      const a1 = Math.atan2(panicBase[0] - hx, panicBase[2] - hz);
      let da = a1 - a0;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const ang = a0 + da * panicK;
      const r0 = Math.hypot(rearBase[0] - hx, rearBase[2] - hz);
      const r1 = Math.hypot(panicBase[0] - hx, panicBase[2] - hz);
      const rad = lerp(r0, r1, panicK);
      chaseBase = [hx + Math.sin(ang) * rad, lerp(rearBase[1], panicBase[1], panicK), hz + Math.cos(ang) * rad];
      chaseLook = [lerp(rearLook[0], panicLook[0], panicK), lerp(rearLook[1], panicLook[1], panicK), lerp(rearLook[2], panicLook[2], panicK)];
    }

    // Low heroic upward-tilted Climax & Freeze Frame two-shot: both duelists sharp in foreground, 4.2m parted tsunami walls & glowing 3-storey White Gate Tower looming huge behind!
    const pushU = t > FREEZE_T_START ? smooth((t - FREEZE_T_START) / (FREEZE_T_END - FREEZE_T_START)) : 0;
    const stBase: [number, number, number] = [0.20, lerp(1.24, 1.16, pushU), lerp(8.35, 7.65, pushU)];
    const stLook: [number, number, number] = [0.10, lerp(1.62, 1.78, pushU), lerp(-2.6, -3.5, pushU)];

    const mix3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [
      lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k),
    ];

    let base: [number, number, number] = [...chaseBase];
    let look: [number, number, number] = [...chaseLook];
    let baseFov = 54.5 - omenK * 5.0 + panicK * 3.5 + slideK * 5.2 + leapK * 3.2 - clashK * 7.5;

    if (t >= 16.05 && t < 17.30) {
      // Smooth South-flank polar orbit from rear-chase -> heroic low Drum Dais two-shot (NEVER passes through hero!)
      const k = smooth((t - 16.05) / 1.25);
      const a0 = Math.atan2(chaseBase[0] - hx, chaseBase[2] - hz);
      const a1 = Math.atan2(stBase[0] - hx, stBase[2] - hz);
      let da = a1 - a0;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const ang = a0 + da * k;
      const r0 = Math.max(3.6, Math.hypot(chaseBase[0] - hx, chaseBase[2] - hz));
      const r1 = Math.max(6.2, Math.hypot(stBase[0] - hx, stBase[2] - hz));
      const rad = lerp(r0, r1, k);
      const orbitBase: [number, number, number] = [
        hx + Math.sin(ang) * rad,
        lerp(chaseBase[1], stBase[1], k),
        hz + Math.cos(ang) * rad,
      ];
      const settleK = smooth((k - 0.55) / 0.45);
      base = mix3(orbitBase, stBase, settleK);
      look = mix3([hx + fwdX * 3.2, 1.44 + hy * 0.65, hz + fwdZ * 3.2], stLook, smooth(k));
      baseFov = lerp(54.5, 47.5, k);
    } else if (t >= 17.30) {
      base = stBase;
      look = stLook;
      baseFov = lerp(47.5, 45.0, pushU);
    }

    // Strict wall & sightline clearance solver against every solid masonry block in baimen!
    base[0] = Math.max(-19.0, Math.min(17.9, base[0]));
    base[2] = Math.max(-17.4, Math.min(17.0, base[2]));
    // 1) White Gate Tower solid block (x in [-8.82, 4.90], z <= -12.74)
    if (base[0] > -9.6 && base[0] < 5.7 && base[2] < -11.9) {
      const distS = -11.9 - base[2];
      const distE = 5.7 - base[0];
      const distW = base[0] - (-9.6);
      if (distS <= distE && distS <= distW) base[2] = -11.9;
      else if (distE < distW) base[0] = 5.7;
      else base[0] = -9.6;
    }
    // 2) NE Flood-Sluice Bastion (x >= 16.66, z <= -14.70)
    if (base[0] > 15.8 && base[2] < -13.9) {
      if (base[0] - 15.8 < -13.9 - base[2]) base[0] = 15.8;
      else base[2] = -13.9;
    }
    // 3) SE corner battlements (x >= 10.78, z >= 8.82)
    if (base[0] > 10.0 && base[2] > 8.1) {
      if (base[2] - 8.1 < base[0] - 10.0) base[2] = 8.1;
      else base[0] = 10.0;
    }
    // 4) SW corner battlements (x <= -10.78, z >= 8.82)
    if (base[0] < -10.0 && base[2] > 8.1) {
      if (base[2] - 8.1 < -10.0 - base[0]) base[2] = 8.1;
      else base[0] = -10.0;
    }
    // 5) Guard War Drum (-7.8, 0.2) sightline
    if (Math.abs(base[0] - DRUM_POS.x) < 1.35 && Math.abs(base[2] - DRUM_POS.z) < 1.35) {
      base[1] = Math.max(base[1], 1.85);
    }
    // 6) Guard camera-to-hero sightline against White Gate Tower corner when rounding NW turn!
    if (t < 16.4) {
      const mx = (base[0] + hx) * 0.5, mz = (base[2] + hz) * 0.5;
      if (mx > -9.2 && mx < 5.3 && mz < -12.3) {
        base[2] = Math.max(base[2], -11.6);
      }
    }

    // Dynamic speed-coupled FOV stretch + crisp handheld kinetic camera tremor + Dutch corner & slide banking roll!
    const runK = t > 1.15 && t < 16.65 ? clamp01(hr.speed / 8.2) : 0;
    const fov = baseFov + runK * 6.8;
    const swayAmt = runK * 0.048;
    base[0] += Math.sin(t * 8.4) * swayAmt;
    base[1] += Math.cos(t * 12.2 + 0.6) * swayAmt * 0.78;
    const rollEnv = t > 1.18 && t < 16.30 ? 1.0 : 0.0;
    const rawRoll = -hr.curv * hr.speed * 0.017 + slideK * 0.072 - panicK * 0.045;
    const roll = Math.max(-0.115, Math.min(0.115, rawRoll)) * rollEnv;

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
        min: [h.x - 1.5, -0.3, h.z - 2.5] as const,
        max: [4.8, 2.9, h.z + 2.5] as const,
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
      // 5.15s: ★ Beat 1 Ankle-Height Slide — max kinetic speed blur & gritty shadow contrast under crashing Gatehouse Roof!
      {
        t: 5.15,
        base: chaseBase,
        look: chaseLook,
        fov: 65,
        lens: { focusBox: focusHeroBox, aperture: 0.40, bgScale: 0.34, exposure: 0.79, halation: 0.36, grain: 0.17, vignette: 0.32, speedBlur: 0.38, letterbox: 1.0 },
      },
      // 6.20s: Steady sprint storm optics
      {
        t: 6.20,
        base: chaseBase,
        look: chaseLook,
        fov: 60,
        lens: { focusBox: focusHeroBox, aperture: 0.36, bgScale: 0.28, exposure: 0.82, halation: 0.32, grain: 0.16, vignette: 0.27, speedBlur: 0.24, letterbox: 1.0 },
      },
      // 13.10s: ★ Beat 3 Close-Quarters Boss Duel — crisp focus spans BOTH Liu Bai & Feng Han blocking North Corridor!
      {
        t: 13.10,
        base: chaseBase,
        look: chaseLook,
        fov: 52,
        lens: { focusBox: focusClashBox, aperture: 0.34, bgScale: 0.24, exposure: 0.88, halation: 0.40, grain: 0.15, vignette: 0.26, speedBlur: 0.18, letterbox: 1.0 },
      },
      // 16.68s: Drum Dais skid-plant -> smooth transition to Standoff two-shot focusBox
      {
        t: 16.68,
        base: chaseBase,
        look: chaseLook,
        fov: 48,
        lens: { focusBox: focusStandoffBox, aperture: 0.32, bgScale: 0.22, exposure: 0.86, halation: 0.38, grain: 0.14, vignette: 0.24, speedBlur: 0.08, letterbox: 1.0 },
      },
      // 17.52s: ★ Beat 4 Golden Wave-Split -> warm crisp highlight lift (ZERO whiteout!)
      {
        t: 17.52,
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
      // 1) 1.18s NE Ice-Dam Detonation!
      { kind: 'shockwave', at: 1.18, dur: 0.54, x: 0.50, y: 0.56, r0: 0.05, r1: 1.12, width: 0.09, amp: 0.055 },
      { kind: 'flare',     at: 1.18, dur: 0.46, anamorphic: 0.72, anamorphicY: 0.56, halationBoost: 0.36, chroma: 0.26 },
      { kind: 'exposure',  at: 1.18, dur: 0.26, target: 1.42, attack: 0.18 },
      // 2) 5.02s 6.5m Collapsing South Gatehouse Roof Slam!
      { kind: 'shockwave', at: 5.02, dur: 0.46, x: 0.50, y: 0.52, r0: 0.04, r1: 0.96, width: 0.08, amp: 0.042 },
      { kind: 'flare',     at: 4.64, dur: 0.42, anamorphic: 0.58, anamorphicY: 0.58, halationBoost: 0.26, chroma: 0.18 },
      // 3) 13.32s ★ Beat 3 Close-Quarters Boss Clash under White Gate Tower!
      { kind: 'shockwave', at: 13.32, dur: 0.50, x: 0.52, y: 0.50, r0: 0.04, r1: 1.04, width: 0.085, amp: 0.052 },
      { kind: 'flare',     at: 13.32, dur: 0.44, anamorphic: 0.82, anamorphicY: 0.50, halationBoost: 0.44, chroma: 0.30 },
      { kind: 'exposure',  at: 13.32, dur: 0.24, target: 1.38, attack: 0.16 },
      // 4) 17.52s ★ Beat 4 Golden Wave-Split Climax (snappy 0.44s flare, clears well before 18.55s Freeze Frame!)
      { kind: 'shockwave', at: 17.52, dur: 0.56, x: 0.48, y: 0.46, r0: 0.04, r1: 1.15, width: 0.09, amp: 0.062 },
      { kind: 'flare',     at: 17.52, dur: 0.44, anamorphic: 0.72, anamorphicY: 0.46, halationBoost: 0.26, chroma: 0.24 },
      { kind: 'exposure',  at: 17.52, dur: 0.24, target: 1.24, attack: 0.16 },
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

  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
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

    // 4 In-Motion Chase QTE Prompts:
    //   0 = DASH (4.85s: Ankle-height slide under 6.5m collapsing South Gatehouse Roof)
    //   1 = JUMP (10.30s: Soaring leap across shattered NW Chasm -> glowing NW Ice Floe)
    //   2 = SLASH (13.24s: Close-quarters running cleave through Feng Han's 7-blade storm under White Gate Tower!)
    //   3 = HOLD-RELEASE (16.68 / 17.52s: Golden wave-split against 4.2m Tsunami Wall & plunging Feng Han!)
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
            at: 4.85,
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
            at: 10.30,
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
            at: 13.24,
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
            prepAt: 16.68,
            at: 17.52,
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
      this.choreo.applyHeroFrame(this.shiftT, actor, r, this.shiftDur);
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

  /** Render ALL 13 full-width architectural collapse hazards in 1 draw call (strict camera-lens & sightline guard -> ZERO lens clip!). */
  private updateChaseHazards(t: number) {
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
        // Guard camera-to-hero horizontal sightline so no passed debris ever blocks Liu Bai's silhouette!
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

    // 1) Act I: 3-Piece Ice-Dam Glacier & Sluice-Gate Timber Avalanche (1.22..2.22s):
    //    Tears INWARD off the outer-left East battlement AHEAD of Liu Bai (NEVER crosses behind rear camera!) -> sharp RIGHT weave (1.62..2.22s)!
    if (t >= 1.22 && t <= 2.22) {
      const h = CHASE_HAZARDS.eastGlacier;
      const landU = smooth((t - 1.22) / 0.42);
      const outU = t > 2.02 ? 1 - smooth((t - 2.02) / 0.20) : 1;
      const bx = h.x + h.outX * lerp(4.2, 1.14, landU);
      const bz = h.z + h.outZ * lerp(4.2, 1.14, landU) + h.fwdZ * lerp(0.8, 0.0, landU);
      const by = lerp(2.5, 0.62, landU * landU) + Math.sin(landU * Math.PI) * 0.45 - (1 - outU) * 1.10;
      const roll = lerp(1.5, -0.18, landU);
      const pitch = lerp(0.8, 0.12, landU);
      pushSafe(bx, by, bz, 0.62, 0.56, 0.62, h.yaw + 0.2, roll, pitch, 0x4b89a6, 0xd8f6ff, 0x1a4258);
      pushSafe(bx + h.outX * 0.42, by + 0.32, bz + h.outZ * 0.42, 0.38, 0.30, 0.36, h.yaw + 0.6, roll + 0.3, pitch, 0x86cde4, 0xf4feff, 0x2a6680);
      pushSafe(bx + h.fwdX * 0.72 + h.outX * 0.32, by - 0.10, bz + h.fwdZ * 0.72 + h.outZ * 0.32, 0.22, 0.22, 1.32, h.yaw + 0.3, roll * 0.5, 0.2, 0x3e2a1e, 0x7c5e48, 0x1c120c);
    }

    // 2) Act I: Wide Collapsed East Spillway Floor Breach & Boiling Geyser (1.85..3.30s -> athletic hurdle peak at 2.71s!)
    if (t >= 1.85 && t <= 3.30) {
      const h = CHASE_HAZARDS.eastBreach;
      const k = Math.min(smooth((t - 1.85) / 0.28), t > 3.00 ? 1 - smooth((t - 3.00) / 0.30) : 1);
      if (k > 0.02) {
        pushSafe(h.x, 0.03 * k, h.z, 1.85, 0.045 * k, 1.18, h.yaw, 0, 0, 0x0e3f52, 0x165e76, 0x072430, true);
        pushSafe(h.x, 0.08 * k, h.z, 1.45, 0.04 * k, 0.64, h.yaw, 0, 0, 0x82d8f0, 0xecfbff, 0x3684a0, true);
        const sX = h.x - h.fwdX * 1.24, sZ = h.z - h.fwdZ * 1.24;
        const nX = h.x + h.fwdX * 1.24, nZ = h.z + h.fwdZ * 1.24;
        pushSafe(sX, 0.18 * k, sZ, 1.72, 0.18 * k, 0.32, h.yaw, 0, -0.34 * k, 0x52606c, 0xb2c4d2, 0x242e38, true);
        pushSafe(nX, 0.18 * k, nZ, 1.72, 0.18 * k, 0.32, h.yaw, 0,  0.34 * k, 0x52606c, 0xb2c4d2, 0x242e38, true);
        for (const s of [-1, 1] as const) {
          pushSafe(h.x + h.outX * (s * 1.90), 0.56 * k, h.z + h.outZ * (s * 1.90), 0.38, 0.56 * k, 0.52, h.yaw + s * 0.2, s * 0.15, 0, 0x4a5864, 0xa2b6c4, 0x202a32);
        }
      }
    }

    // 3) Act I: Collapsing SE Watchtower Masonry Pillar & Battlement Chunk (3.00..4.08s -> sharp RIGHT weave at 3.75s, washed off behind boots!)
    if (t >= 3.00 && t <= 4.08) {
      const h = CHASE_HAZARDS.sePillar;
      const landU = smooth((t - 3.00) / 0.42);
      const outU = t > 3.86 ? 1 - smooth((t - 3.86) / 0.22) : 1;
      const px = h.x + h.outX * lerp(3.2, 1.08, landU);
      const pz = h.z + h.outZ * lerp(3.2, 1.08, landU);
      const py = lerp(2.4, 0.72, landU * landU) + Math.sin(landU * Math.PI) * 0.42 - (1 - outU) * 1.15;
      const tilt = lerp(1.25, -0.18, landU);
      pushSafe(px, py, pz, 0.58, 0.95, 0.58, h.yaw + 0.15, tilt, 0.12, 0x4c5a66, 0xccdce8, 0x222c34);
      pushSafe(px + h.outX * 0.65, py - 0.22, pz + h.outZ * 0.65, 0.52, 0.55, 0.52, h.yaw - 0.2, tilt * 0.7, 0, 0x566470, 0xb0c4d2, 0x263038);
      pushSafe(px, py + 0.88, pz, 0.54, 0.18, 0.54, h.yaw + 0.15, tilt, 0.12, 0x9ecce0, 0xf2fbff, 0x466c80);
    }

    // 4) ★ Beat 1 DASH: ENTIRE 6.5-METRE COLLAPSING SOUTH GATEHOUSE ROOF & ARCHWAY (4.35..5.90s -> ankle-height slide 4.89..5.56s!)
    if (t >= 4.35 && t <= 5.90) {
      const h = CHASE_HAZARDS.beat1Roof;
      const fallU = smooth((t - 4.62) / 0.40);
      const outU = t > 5.62 ? 1 - smooth((t - 5.62) / 0.28) : 1;
      const k = Math.min(smooth((t - 4.35) / 0.25), outU);
      if (k > 0.02) {
        for (const side of [-1, 1] as const) {
          const px = h.x + h.outX * (side * 2.95);
          const pz = h.z + h.outZ * (side * 2.95);
          pushSafe(px, 1.05 * k, pz, 0.64, 1.05 * k, 0.88, h.yaw, side * 0.06, 0, 0x465460, 0xa4b8c6, 0x1e262e, true);
          pushSafe(px, 2.08 * k, pz, 0.52, 0.22 * k, 0.72, h.yaw, side * 0.10, 0, 0x7cbcd2, 0xe8f9ff, 0x325868, true);
          pushSafe(px - h.outX * (side * 0.62), 0.36 * k, pz - h.outZ * (side * 0.62), 0.48, 0.36 * k, 0.58, h.yaw + side * 0.3, 0, 0, 0x52606c, 0x90a4b2, 0x242e38, true);
        }
        const roofBaseY = lerp(3.45, 1.48, fallU * fallU) - (1 - outU) * 1.25;
        const roofTilt = lerp(-0.38, 0.04, fallU);
        const roofPitch = lerp(-0.22, 0.16, fallU);
        pushSafe(h.x, roofBaseY, h.z, 3.25, 0.24, 0.92, h.yaw, roofTilt, roofPitch, 0x3b281c, 0x624634, 0x18100c, true);
        for (const ox of [-2.0, -0.7, 0.7, 2.0]) {
          pushSafe(h.x + h.outX * ox, roofBaseY - 0.02, h.z + h.outZ * ox, 0.12, 0.28, 0.98, h.yaw, roofTilt, roofPitch, 0x20262c, 0x485460, 0x101418, true);
        }
        pushSafe(h.x, roofBaseY + 0.42, h.z, 3.35, 0.26, 1.38, h.yaw, roofTilt, roofPitch, 0x242e38, 0x5a6e7e, 0x121820, true);
        pushSafe(h.x, roofBaseY + 0.84, h.z, 3.05, 0.24, 1.02, h.yaw, roofTilt, roofPitch, 0x2c3844, 0x8aa0b0, 0x141c24, true);
        pushSafe(h.x, roofBaseY + 1.18, h.z, 2.85, 0.16, 0.56, h.yaw, roofTilt, roofPitch, 0xb8d4e4, 0xf2fbff, 0x4a6678, true);
        for (const ox of [-1.65, 1.65]) {
          const flutter = Math.sin(t * 14.0 + ox) * 0.22;
          pushSafe(h.x + h.outX * ox - h.fwdX * 0.92, roofBaseY - 0.28, h.z + h.outZ * ox - h.fwdZ * 0.92, 0.22, 0.34, 0.05, h.yaw, flutter, 0.28 + flutter * 0.5, 0x8c1e1c, 0xb82c28, 0x3c0c0c, true);
        }
      }
    }

    // 5) Act II: Full-Width Fallen South Watchtower Rafter & Hanging Lantern Barricade (5.32..6.42s -> rapid wash-drop right after 6.09s vault!)
    if (t >= 5.32 && t <= 6.42) {
      const h = CHASE_HAZARDS.southRafter;
      const fallU = smooth((t - 5.32) / 0.46);
      const outU = t > 6.20 ? 1 - smooth((t - 6.20) / 0.22) : 1;
      const pLx = h.x + h.outX * 2.05, pLz = h.z + h.outZ * 2.05;
      const pRx = h.x - h.outX * 1.98, pRz = h.z - h.outZ * 1.98;
      pushSafe(pLx, 1.15 * outU, pLz, 0.38, 1.15 * outU, 0.42, h.yaw, 0, 0, 0x3c2c22, 0x8aa0ae, 0x1e1610, true);
      pushSafe(pRx, 0.32 * outU, pRz, 0.44, 0.32 * outU, 0.46, h.yaw + 0.18, 0, 0, 0x54626e, 0x90a4b2, 0x28323c, true);
      const hingeAng = lerp(-1.12, 0.0, fallU);
      const halfSpan = 2.05;
      const beamCx = pLx - h.outX * (Math.cos(hingeAng) * halfSpan);
      const beamCz = pLz - h.outZ * (Math.cos(hingeAng) * halfSpan);
      const beamCy = 0.72 + Math.sin(-hingeAng) * halfSpan - (1 - outU) * 0.95;
      pushSafe(beamCx, beamCy, beamCz, 2.08, 0.22, 0.26, h.yaw, hingeAng, 0, 0x4a3426, 0xb6cad8, 0x221812, true);
      for (const sOff of [-0.82, 0.82]) {
        const bx = beamCx + h.outX * (Math.cos(hingeAng) * sOff);
        const bz = beamCz + h.outZ * (Math.cos(hingeAng) * sOff);
        const by = beamCy + Math.sin(hingeAng) * sOff;
        pushSafe(bx, by, bz, 0.12, 0.26, 0.30, h.yaw, hingeAng, 0, 0x262e36, 0x505e6a, 0x14181e, true);
      }
      pushSafe(beamCx + h.outX * 1.22, beamCy + Math.sin(hingeAng) * 1.22 - 0.34, beamCz + h.outZ * 1.22, 0.12, 0.18, 0.12, h.yaw, Math.sin(t * 10) * 0.25, 0, 0x7c241c, 0xc44828, 0x2c0e0c, true);
    }

    // 6) Act IIb: SW Flooded Breach & Overturned War-Chariot Timber Wreck (6.45..7.82s -> athletic hurdle peak at 7.30s!)
    if (t >= 6.45 && t <= 7.82) {
      const h = CHASE_HAZARDS.swBreach;
      const k = Math.min(smooth((t - 6.45) / 0.28), t > 7.52 ? 1 - smooth((t - 7.52) / 0.30) : 1);
      if (k > 0.02) {
        pushSafe(h.x, 0.03 * k, h.z, 1.72, 0.04 * k, 1.15, h.yaw, 0, 0, 0x104458, 0x1c6a84, 0x082632, true);
        pushSafe(h.x, 0.07 * k, h.z, 1.32, 0.035 * k, 0.58, h.yaw, 0, 0, 0x7cd4ec, 0xe8fbff, 0x3684a0, true);
        pushSafe(h.x, 0.32 * k, h.z, 1.48, 0.18 * k, 0.26, h.yaw + 0.12, 0.08, 0.18, 0x4e3624, 0x907058, 0x22160e, true);
        pushSafe(h.x + h.outX * 1.18, 0.42 * k, h.z + h.outZ * 1.18, 0.14, 0.42 * k, 0.42, h.yaw, 0.22, 0.3, 0x3e2a1c, 0x7a5c44, 0x1a100a, true);
        pushSafe(h.x - h.outX * 1.18, 0.38 * k, h.z - h.outZ * 1.18, 0.14, 0.38 * k, 0.38, h.yaw, -0.26, -0.2, 0x3e2a1c, 0x7a5c44, 0x1a100a, true);
      }
    }

    // 7) Act III: 3-Piece Collapsing West Battlement Wall Section (7.72..8.82s -> sharp RIGHT weave at 8.45s, zero 8.0s corner edge clip!)
    if (t >= 7.72 && t <= 8.82) {
      const h = CHASE_HAZARDS.westWall;
      const landU = smooth((t - 7.72) / 0.36);
      const outU = t > 8.58 ? 1 - smooth((t - 8.58) / 0.24) : 1;
      const ax = h.x + h.outX * lerp(2.65, 1.08, landU);
      const az = h.z + h.outZ * lerp(2.65, 1.08, landU);
      const ay = lerp(2.15, 0.60, landU * landU) + Math.sin(landU * Math.PI) * 0.42 - (1 - outU) * 1.05;
      const tumble = lerp(1.38, -0.14, landU);
      pushSafe(ax, ay, az, 0.62, 0.64, 0.72, h.yaw + 0.12, tumble, 0.08, 0x52606c, 0xc8dce8, 0x242e38);
      pushSafe(ax + h.fwdX * 0.82, ay - 0.12, az + h.fwdZ * 0.82, 0.50, 0.48, 0.56, h.yaw - 0.18, tumble * 0.8, 0.14, 0x485662, 0xa8bcc8, 0x202a32);
      pushSafe(ax, ay + 0.56, az, 0.56, 0.18, 0.66, h.yaw + 0.12, tumble, 0.08, 0x9ecce0, 0xf2fbff, 0x486e82);
      pushSafe(ax + h.outX * 0.42, ay + 0.78, az + h.outZ * 0.42, 0.06, 0.75, 0.06, h.yaw, tumble - 0.35, 0.2, 0x36241a, 0x624432, 0x18100c);
    }

    // 8) Act III: Full-Width Fallen West Parapet Cross-Lintel & Masonry Rubble (8.32..9.65s -> hurdle + landing roll 8.94..9.80s!)
    if (t >= 8.32 && t <= 9.65) {
      const h = CHASE_HAZARDS.westLintel;
      const landU = smooth((t - 8.32) / 0.42);
      const outU = t > 9.35 ? 1 - smooth((t - 9.35) / 0.30) : 1;
      const lx = h.x + h.outX * lerp(2.85, 0.0, landU);
      const lz = h.z + h.outZ * lerp(2.85, 0.0, landU);
      const ly = lerp(1.75, 0.32, landU * landU) + Math.sin(landU * Math.PI) * 0.36 - (1 - outU) * 0.70;
      const roll = lerp(1.18, -0.04, landU);
      pushSafe(lx, ly, lz, 1.75, 0.25, 0.36, h.yaw, roll, 0.06, 0x4c3a2c, 0x9eb2c0, 0x221812, true);
      pushSafe(lx, ly + 0.23, lz, 1.58, 0.09, 0.30, h.yaw, roll, 0.06, 0x90bed4, 0xeefaff, 0x44667a, true);
      pushSafe(lx + h.outX * 1.48, 0.24 * outU, lz + h.outZ * 1.48, 0.42, 0.24 * outU, 0.42, h.yaw + 0.3, 0, 0, 0x566470, 0x8ea0ae, 0x28323c, true);
      pushSafe(lx - h.outX * 1.48, 0.24 * outU, lz - h.outZ * 1.48, 0.42, 0.24 * outU, 0.42, h.yaw - 0.3, 0, 0, 0x566470, 0x8ea0ae, 0x28323c, true);
    }

    // 9) ★ Beat 2 JUMP: Shattered NW Chasm Takeoff Lip + Giant Glowing Cyan NW Ice Floe (9.40..12.15s!)
    if (t >= 9.40 && t <= 12.15) {
      const hLip = CHASE_HAZARDS.nwTakeoff;
      const lipK = Math.min(smooth((t - 9.40) / 0.28), t > 11.55 ? 1 - smooth((t - 11.55) / 0.45) : 1);
      if (lipK > 0.02) {
        pushSafe(hLip.x, 0.16 * lipK, hLip.z, 1.62, 0.16 * lipK, 0.34, hLip.yaw, 0, -0.26 * lipK, 0x566470, 0xb2c4d2, 0x28323c, true);
      }
      const h = CHASE_HAZARDS.nwFloe;
      const rise = smooth((t - 9.52) / 0.50);
      const dip = t >= h.tContact ? -0.28 * Math.exp(-(t - h.tContact) * 5.0) * Math.cos((t - h.tContact) * 14.0) : 0;
      const fy = lerp(-0.95, 0.08, rise) + dip;
      const bob = Math.sin(t * 4.4) * 0.032;
      pushSafe(h.x, fy + bob, h.z, 1.32, 0.20, 1.32, 0.18, dip * 0.42, -dip * 0.32, 0x86cde4, 0xf2feff, 0x245870, true);
      pushSafe(h.x + 0.14, fy + bob + 0.16, h.z - 0.10, 0.92, 0.10, 0.86, 0.18, dip * 0.42, -dip * 0.32, 0xc8f2ff, 0xfaffff, 0x5ca4be, true);
    }

    // 10) Act IIIc: White Gate Tower Fallen Outer Gate Beam right ahead of Boss Ambush (11.45..12.56s -> rapid wash-drop right after 12.25s vault!)
    if (t >= 11.45 && t <= 12.56) {
      const h = CHASE_HAZARDS.northBeam;
      const fallU = smooth((t - 11.45) / 0.45);
      const outU = t > 12.34 ? 1 - smooth((t - 12.34) / 0.22) : 1;
      const pLx = h.x + h.outX * 2.02, pLz = h.z + h.outZ * 2.02;
      const pRx = h.x - h.outX * 1.92, pRz = h.z - h.outZ * 1.92;
      pushSafe(pLx, 1.18 * outU, pLz, 0.38, 1.18 * outU, 0.40, h.yaw, 0, 0, 0x3c2c22, 0x8aa0ae, 0x1e1610, true);
      pushSafe(pRx, 0.30 * outU, pRz, 0.42, 0.30 * outU, 0.44, h.yaw + 0.2, 0, 0, 0x54626e, 0x90a4b2, 0x28323c, true);
      const hingeAng = lerp(-1.12, 0.0, fallU);
      const halfSpan = 2.02;
      const beamCx = pLx - h.outX * (Math.cos(hingeAng) * halfSpan);
      const beamCz = pLz - h.outZ * (Math.cos(hingeAng) * halfSpan);
      const beamCy = 0.72 + Math.sin(-hingeAng) * halfSpan - (1 - outU) * 0.95;
      pushSafe(beamCx, beamCy, beamCz, 2.06, 0.22, 0.26, h.yaw, hingeAng, 0, 0x4a3426, 0xb6cad8, 0x221812, true);
      for (const sOff of [-0.78, 0.78]) {
        const bx = beamCx + h.outX * (Math.cos(hingeAng) * sOff);
        const bz = beamCz + h.outZ * (Math.cos(hingeAng) * sOff);
        const by = beamCy + Math.sin(hingeAng) * sOff;
        pushSafe(bx, by, bz, 0.12, 0.26, 0.30, h.yaw, hingeAng, 0, 0x262e36, 0x505e6a, 0x14181e, true);
      }
    }

    // 11) Act IIId: Collapsing East Battlement Ice-Pillar & Tsunami Debris (13.75..14.88s -> sharp RIGHT weave at 14.55s, washed off cleanly!)
    if (t >= 13.75 && t <= 14.88) {
      const h = CHASE_HAZARDS.eastPillar;
      const landU = smooth((t - 13.75) / 0.40);
      const outU = t > 14.66 ? 1 - smooth((t - 14.66) / 0.22) : 1;
      const ex = h.x + h.outX * lerp(3.1, 1.06, landU);
      const ez = h.z + h.outZ * lerp(3.1, 1.06, landU);
      const ey = lerp(2.2, 0.65, landU * landU) + Math.sin(landU * Math.PI) * 0.40 - (1 - outU) * 1.05;
      const tilt = lerp(1.30, -0.15, landU);
      pushSafe(ex, ey, ez, 0.60, 0.88, 0.60, h.yaw + 0.18, tilt, 0.10, 0x4e6474, 0xd4eef8, 0x20303c);
      pushSafe(ex, ey + 0.78, ez, 0.52, 0.20, 0.52, h.yaw + 0.18, tilt, 0.10, 0x9cd8ee, 0xf6feff, 0x487890);
    }

    // 12) Act IIIe: Two Massive Bobbing Stone/Ice Rafts across the Real Flooded East Channel (14.55..17.35s!)
    if (t >= 14.55 && t <= 17.35) {
      for (const h of [CHASE_HAZARDS.eastRaft1, CHASE_HAZARDS.eastRaft2]) {
        const rise = smooth((t - 14.55) / 0.45);
        const dip = t >= h.tContact ? -0.26 * Math.exp(-(t - h.tContact) * 5.2) * Math.cos((t - h.tContact) * 14.0) : 0;
        const fade = t > 16.92 ? 1 - smooth((t - 16.92) / 0.43) : 1;
        if (rise * fade <= 0.03) continue;
        const ry = lerp(-0.58, 0.08, rise) + dip + Math.sin(t * 4.5 + h.x) * 0.032;
        pushSafe(h.x, ry, h.z, 1.06, 0.16, 0.96, h.yaw + 0.18, dip * 0.45, -dip * 0.35, 0x5c6c78, 0xa2b6c4, 0x2c3640, true);
        pushSafe(h.x + 0.10, ry + 0.11, h.z - 0.08, 0.74, 0.08, 0.66, h.yaw + 0.18, dip * 0.45, -dip * 0.35, 0x8cc6de, 0xf0fcff, 0x42687c, true);
      }
    }

    b.commit();
  }

  /**
   * Sculpted 3.2..3.7m Hollywood Tsunami Wall System (ZERO lens fog, ZERO sawtooth triangles, 100% unobstructed White Gate Tower in Freeze Frame!):
   *   - Act I (1.18..3.75s): 3.65m East Tsunami roars straight South 3.5m behind her heels -> dead-center in our Side-3/4 Panic Wave Camera!
   *   - Act II-III (3.75..16.25s): 3.2..3.5m chasing tsunami stays 5.8..8.2m behind on turns (ZERO lens fog!) + secondary converging tsunami sweeps central flood sea!
   *   - Act IV (16.25..19.65s): 3.55m dark-teal curling tsunami surges toward Drum Dais (kept z<=2.4 so plunging Boss stays crisp!) -> ★ Beat 4 splits it wide open into graceful 2.05m flanking walls framing 100% of White Gate Tower!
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

    if (t < 16.25) {
      const nwTurnK = t >= 9.65 && t <= 12.25
        ? Math.min(smooth((t - 9.65) / 0.35), 1 - smooth((t - 11.75) / 0.50))
        : 0;
      const eastTurnK = t >= 14.35 ? smooth((t - 14.35) / 0.40) : 0;

      if (t < 3.65) {
        // Act I: Towering 3.65m dark-teal East Tsunami blasts straight South out of detonated NE Ice-Dam 3.5m behind her heels!
        // Visible HUGE in left half of our Side-3/4 Panic Wave shot (2.00..3.55s) while staying cleanly East of inward camera (x≈10.6)!
        const u = smooth((t - WAVE_T_START) / (3.65 - WAVE_T_START));
        const behindS = Math.max(0, hr.dist - lerp(4.2, 3.4, u));
        const spB = sampleSplineAtS(behindS);
        fronts.push({
          x: Math.max(13.8, spB.x + 0.6),
          z: Math.max(-16.2, spB.z - 0.5),
          dirX: Math.sin(spB.yaw),
          dirZ: Math.cos(spB.yaw),
          halfWidth: 5.8,
          tailLen: 12.0,
          crestH: lerp(3.15, 3.65, u),
          tailH: 0.85,
        });
      } else {
        // Primary chasing tsunami (stays safely 6.0..8.4m behind on sharp turns so it NEVER fogs the rear lens!)
        const lagDist = 6.0 + nwTurnK * 2.4 + eastTurnK * 2.4;
        const behindS = Math.max(0, hr.dist - lagDist);
        const spB = sampleSplineAtS(behindS);
        fronts.push({
          x: spB.x,
          z: spB.z,
          dirX: Math.sin(spB.yaw),
          dirZ: Math.cos(spB.yaw),
          halfWidth: 7.4,
          tailLen: 11.5,
          crestH: 3.35,
          tailH: 0.78,
        });
      }

      // Secondary converging 3.4m tsunami head sweeping across East/Central flood sea (9.8..16.25s)
      if (t >= 9.80 && t < 15.10) {
        const u2 = smooth((t - 9.80) / (15.10 - 9.80));
        fronts.push({
          x: lerp(17.2, 10.6, u2),
          z: lerp(-11.5, -1.2, u2),
          dirX: -0.92,
          dirZ: 0.38,
          halfWidth: 6.4,
          tailLen: 10.8,
          crestH: lerp(2.55, 3.45, u2),
          tailH: 0.72,
        });
      }
    } else {
      // Act IV Climax Convergence (16.25..19.65s):
      // Before Beat 4 (16.25..17.52s): 3.55m dark-teal tsunami surges West to x=2.6 (z<=2.2 so plunging Boss stays razor-sharp!)
      // After Beat 4 (17.52..19.65s): Parts smoothly outward to x=4.6 & settles to 2.05m curling flanking walls -> 100% OF WHITE GATE TOWER UNOBSTRUCTED DEAD CENTER!
      const convU = smooth((t - 16.25) / 1.25);
      const splitDrain = t > 17.52 ? smooth((t - 17.52) / 0.95) : 0;
      const wallH = lerp(3.10, 3.55, convU) * (1 - splitDrain * 0.42);
      fronts.push({
        x: lerp(7.2, 2.20, convU) + splitDrain * 2.55,
        z: -0.25,
        dirX: -1.0,
        dirZ: 0.0,
        halfWidth: 6.8,
        tailLen: 12.2,
        crestH: wallH,
        tailH: 0.72 * (1 - splitDrain * 0.35),
      });
      fronts.push({
        x: lerp(-10.2, -5.6, convU) - splitDrain * 1.4,
        z: lerp(-8.2, -3.8, convU),
        dirX: 0.45,
        dirZ: 0.89,
        halfWidth: 6.8,
        tailLen: 10.5,
        crestH: wallH * 0.78,
        tailH: 0.58 * (1 - splitDrain * 0.35),
      });
      flankStream = t >= 17.52
        ? Math.min(smooth((t - 17.52) / 0.30), t > 19.35 ? 1 - smooth((t - 19.35) / 0.35) : 1.0)
        : 0;
    }

    let bx0 = hr.x - 14.5, bx1 = hr.x + 14.5, bz0 = hr.z - 14.5, bz1 = hr.z + 14.5;
    if (t >= 16.20) {
      bx0 = -14.2; bx1 = 14.2; bz0 = -9.0; bz1 = 6.8;
    } else {
      bx0 = Math.max(-20.0, bx0); bx1 = Math.min(19.6, bx1);
      bz0 = Math.max(-18.0, bz0); bz1 = Math.min(17.6, bz1);
    }

    let splitOpen = 0;
    let splitCloseU = 0;
    const splitScale = this.choreo.outcomes.beat4Hit === false ? 0.45 : 1.0;
    if (t >= 17.52 && t <= 19.75) {
      if (t < 17.84) {
        splitOpen = smooth((t - 17.52) / 0.32) * splitScale;
        splitCloseU = 0;
      } else {
        splitOpen = splitScale;
        splitCloseU = smooth((t - 17.84) / 2.00) * 0.08;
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

    // Show flanking corridor speed landmarks & peripheral storm sleet ONLY during high-speed run (strictly OFF during Drum Dais Climax & Freeze Frame!)
    this.flybyPosts.mesh.visible = t >= 1.15 && t <= 16.30;
    const stormAmt = t < 1.18 || t >= 16.55
      ? 0
      : (t >= 4.70 && t <= 5.70 ? 0.95 : 0.78);
    this.stormDebris.update(t, hr.x, hr.y, hr.z, hr.yaw, stormAmt);

    // Deterministic brief screen impact micro-flashes (subtle crisp contrast, ZERO whiteout!)
    let flashVal = 0;
    if (t >= 1.18 && t < 1.30) {
      flashVal = (1 - (t - 1.18) / 0.12) * 0.22;
      GRADE.flashCol.setHex(0xc8f4ff);
    } else if (t >= 13.32 && t < 13.44) {
      flashVal = (1 - (t - 13.32) / 0.12) * 0.20;
      GRADE.flashCol.setHex(0xd8f8ff);
    } else if (t >= 17.52 && t < 17.65) {
      flashVal = (1 - (t - 17.52) / 0.13) * 0.24;
      GRADE.flashCol.setHex(0xffe898);
    }
    GRADE.flash = flashVal;

    // Update all 13 full-width architectural collapse hazards
    this.updateChaseHazards(t);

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

    // 1) Omen: glowing ice cracks crawl outward across NE Ice-Dam + fine water jets -> DETONATES at t = 1.18s!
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

    // 2) Exterior 3-step flood rise + distant vista events
    this.setExteriorFloodY(this.evalExteriorFloodY(t));
    this.setVistaEvents(t);

    if (this.stepCue < 1 && t >= 1.22) {
      this.stepCue = 1;
      cue('splash', 0.90);
      shake(0.28 * TUNE.shake);
    } else if (this.stepCue < 2 && t >= 3.85) {
      this.stepCue = 2;
      cue('splash', 0.95);
      shake(0.32 * TUNE.shake);
    } else if (this.stepCue < 3 && t >= 6.70) {
      this.stepCue = 3;
      cue('boom', 0.85);
      cue('splash', 1.0);
      shake(0.42 * TUNE.shake);
    }

    const towerLightK = t < FREEZE_T_START
      ? 0.20
      : lerp(0.20, 1.55, smooth((t - FREEZE_T_START) / 0.40));

    // 3) Cascading Waterfall pouring off the 6.5m Collapsing South Gatehouse Roof (★ Beat 1 DASH 4.68..5.95s) + 3.15m Overtop North Waterfall!
    if (t >= 4.68 && t <= 5.95) {
      const archOp = Math.min(smooth((t - 4.68) / 0.28), t > 5.62 ? 1 - smooth((t - 5.62) / 0.33) : 1) * 0.96;
      this.waterArch.update(Math.max(dt, 0.016), archOp, towerLightK);
    } else {
      this.waterArch.update(0, 0, towerLightK);
    }

    if (t >= 3.40 && t <= 19.35) {
      const activeWestX = t < 9.95
        ? Math.max(-21.0, Math.min(19.0, lerp(18.5, -20.5, smooth((t - 3.40) / 6.55))))
        : -21.0;
      const inK = smooth((t - 3.40) / 0.30);
      const outK = t > 18.75 ? 1.0 - smooth((t - 18.75) / 0.60) : 1.0;
      // Smoothly clear North overtop curtain while rear camera swings right along NW wall edge (10.95..11.95s -> ZERO 11.6s curtain-in-lens fog!)
      const nwCamGuard = t >= 10.90 && t <= 12.10
        ? 1.0 - Math.min(smooth((t - 10.90) / 0.18), 1.0 - smooth((t - 11.82) / 0.28))
        : 1.0;
      const op = Math.min(inK, outK) * nwCamGuard * 0.96;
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

    // 4) Towering 3.8..4.4m fluid Tsunami Waves + slab washout + drifting bricks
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
      splitHalfW: 2.55,
      opacity: wp.opacity,
      chaseFronts: wp.chaseFronts,
      chaseBounds: wp.chaseBounds,
      flankStream: wp.flankStream,
      towerLightK,
      camSightHero: t < 16.40 ? [hr.x, hr.z] : [0.25, 1.45],
    });
    this.updateFlotsam(Math.max(dt, 0.016), wp.chaseFronts[0]?.x ?? wp.frontX, wp.opacity, wp.splitOpen, 1.45);

    if (wp.opacity > 0.15 && wp.chaseFronts.length > 0) {
      this.waveSprayT -= dt;
      if (this.waveSprayT <= 0) {
        this.waveSprayT = 0.20;
        const cf = wp.chaseFronts[0];
        this.waterSplash.emitSplash(V3(cf.x, Math.max(0.45, cf.crestH * 0.62), cf.z), {
          count: 4, speed: 2.8, up: 3.4, spread: 1.4, waterY: 0.04, dirX: cf.dirX * 2.6, dirZ: cf.dirZ * 2.6,
        });
      }
    }

    // ★ Beat 4 wave-split twin-wing spray eruption (17.54s!)
    if (t >= 17.54 && !this.beat4SplitBurstFired) {
      this.beat4SplitBurstFired = true;
      for (const side of [-1, 1] as const) {
        for (const wx of [-1.0, 0.8, 2.6]) {
          this.waterSplash.emitSplash(V3(wx, 0.72, 1.45 + side * (side < 0 ? 1.8 : 1.45)), {
            count: side < 0 ? 5 : 2, speed: 2.6, up: side < 0 ? 3.6 : 1.9, spread: 0.55, waterY: 0.04, dirZ: side * (side < 0 ? 2.8 : 1.0),
          });
        }
      }
    }

    // Wash collapsible slabs cleanly into water channels RIGHT BEHIND Liu Bai's heels!
    for (const ws of this.waveSlabs) {
      if (!ws.sunk && ws.piece && t >= ws.sinkAt) {
        ws.sunk = true;
        this.host.grid.setPit(ws.rect, 'water');
        this.host.blocks.removePiece(ws.piece);
        this.spawnDriftingSlabBricks(ws.rect);
        const cx = (ws.rect.x0 + ws.rect.x1) * 0.5, cz = (ws.rect.z0 + ws.rect.z1) * 0.5;
        fxRing(V3(cx, -0.44, cz), 0xbceeff, 1.10, { life: 0.40, width: 0.20, fill: 0.07 });
      }
    }

    // 5) Surface all 5 floating ice floes before Freeze Frame (t = 18.00s)
    if (!this.floesSpawned && t >= 18.00) this.spawnFloatingFloes(false);

    // 6) Advance water splashes, ripples, and parabolic translucent ice shards
    this.waterSplash.update(Math.max(dt, 0.016));
    this.iceFx.update(Math.max(dt, 0.016), (sx, sy, sz) => {
      this.waterSplash.spawnRipple(sx, sy + 0.02, sz, 0.52);
      this.waterSplash.emitSplash(V3(sx, sy + 0.04, sz), { count: 2, speed: 1.2, up: 1.6, spread: 0.18, waterY: sy });
    });

    // 7) Keep White Gate Tower cold & unlit during chase, then SNAP warm golden windows & eaves lanterns ON at Freeze Frame (t >= FREEZE_T_START)!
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
    if (ha) {
      ha.root.updateMatrixWorld(true);
      const fl = ha.bones.footL, fr = ha.bones.footR;
      if (fl) { const p = new THREE.Vector3(); fl.getWorldPosition(p); footLWorld = [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]; }
      if (fr) { const p = new THREE.Vector3(); fr.getWorldPosition(p); footRWorld = [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]; }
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
      heroPos: [+this.lastHeroSample.x.toFixed(3), +this.lastHeroSample.y.toFixed(3), +this.lastHeroSample.z.toFixed(3)],
      heroSpeed: +this.lastHeroSample.speed.toFixed(2),
      heroDist: +this.lastHeroSample.dist.toFixed(2),
      footLWorld,
      footRWorld,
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
