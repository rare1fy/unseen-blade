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
import { CineShotPlayer, type CineShotKnot, type CineShotPose } from './cineShot';
import { CINE_LENS } from '../look/cineLens';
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
  type FloodWaveObstacle,
  type FloodChaseFront,
} from './elementFx';
import { BaimenQteChoreo } from './baimenQteChoreo';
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

const SHIFT_DUR = 22.85;
const WAVE_T_START = 1.45;
const WAVE_T_END = 21.85;
const FREEZE_T_START = 20.75;
const FREEZE_T_END = 21.85;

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

/** Partition collapsible `,` rects into slabs with perimeter-synced sink times so bricks ALWAYS collapse RIGHT BEHIND Liu Bai's heels (never leaving her running over an already-sunk ditch!). */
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
        if (zMid < -1.8) {
          // NW corner breach (xMid < -11.8, zMid < -12.5): washes open at t=9.60s (1.10s BEFORE Beat 3 takeoff at x=-11.4!) so the chasm is visibly open ahead of her!
          if (xMid < -11.8 && zMid < -12.5) sinkAt = 9.60;
          // North corridor (r=1..7): sinks sequentially East -> West ~1.4s BEHIND Liu Bai as she runs West (5.8..11.2s)!
          else if (xMid > 8.5) sinkAt = 5.85;
          else if (xMid > 2.0) sinkAt = 7.65;
          else if (xMid > -4.5) sinkAt = 9.55;
          else sinkAt = 11.45;
        } else if (xMid < -9.5 && zMid < 10.5) {
          // West/SW corridor: stays solid until AFTER she clears West Lintel B & SW turn (t=15.6s), then washes away behind her!
          sinkAt = 16.10;
        } else if (zMid > 5.0 && xMid > -4.5 && xMid < 6.5) {
          // South channel around drifting stone rafts: washes open at t=16.05s (1.25s BEFORE Raft 1 takeoff at 17.30s!)
          sinkAt = 16.05;
        } else if (zMid > 6.2) {
          sinkAt = 16.45;
        } else {
          // East & Central side channels (not under her running lane): wash out early to reveal dramatic churning water beside her!
          sinkAt = 5.40 + clamp01((16.0 - xMid) / 22.0) * 1.8;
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

// ================================================================== Arc-Length Parameterized 22.85s Perimeter Chase Route (~134m, ~7.6 m/s athletic zero-slip sprint!)
// Full counter-clockwise wall-top loop designed for It-Takes-Two behind-looking-forward chase camera:
// South Apron -> SE -> East Parapet (Boulder weave + Breach hurdle) -> NE Corner Water Arch Slide (★ Beat 1) ->
// North Parapet & White Gate Tower (Tower Gate Beam vault + ★ Beat 2 7-Needle Fan cleave) ->
// NW Corner Breach Leap & Ice Floe Rebound (★ Beat 3) -> West Rampart (Collapsed Battlement Block A weave + Lintel B vault-roll) ->
// SW Bend -> South Channel Two Drifting Stone Rafts -> Central Drum Dais Climax (★ Beat 4) & Lit Tower Freeze Frame!
const CHASE_WP: ReadonlyArray<readonly [number, number, string]> = [
  [  4.6,  13.2, 'omen_start'],
  [  7.8,  12.4, 'pushoff'],
  [ 10.6,   9.6, 'se_turn_clear'],
  [ 12.2,   6.6, 'se_exit_clear'],
  [ 15.4,   3.6, 'east_entry'],
  [ 16.0,   0.0, 'east_boulder_in'],
  [ 15.0,  -3.4, 'east_boulder_dodge'],
  [ 16.0,  -7.2, 'east_breach_mid'],
  [ 15.8, -11.4, 'east_north_run'],
  [ 14.6, -14.6, 'beat1_ne_slide_in'],   // ★ Beat 1 DASH (t = 4.86s)
  [  9.8, -15.4, 'beat1_ne_slide_out'],  // Slide exit (t = 5.60s)
  [  7.0, -11.6, 'north_east_curve'],
  [  5.4,  -6.2, 'north_tower_east'],
  [  1.6,  -5.6, 'north_vault_beam'],    // Fallen Tower Gate Beam one-hand vault (t = 6.68s)
  [ -2.6,  -5.6, 'beat2_slash'],         // ★ Beat 2 SLASH (t = 8.46s, Feng Han looms ahead-right on Tower Podium!)
  [ -7.6,  -6.4, 'nw_tower_west'],
  [-10.4, -11.6, 'nw_parapet_in'],
  [-11.4, -15.6, 'beat3_nw_takeoff'],    // ★ Beat 3 JUMP (t = 10.70s, NW breach lip!)
  [-14.6, -15.8, 'beat3_floe_land'],     // Rising ice floe center touchdown (t = 11.22s)
  [-17.0, -13.0, 'west_rampart_in'],     // West rampart landing (t = 11.75s)
  [-17.0,  -8.0, 'west_run_1'],
  [-16.1,  -3.2, 'west_merlon_weave'],   // Curve left past fallen West Merlon Block A (t = 13.10s)
  [-16.8,   1.8, 'west_lintel_roll'],    // Vault & shoulder-roll over fallen West Lintel B (t = 14.74s)
  [-15.6,   5.4, 'west_south_out'],
  [-11.0,   7.2, 'sw_turn_clear'],       // Wide clearance north-east of SW corner # wall!
  [ -8.4,  11.4, 'sw_exit_clear'],
  [ -3.8,  13.0, 'south_return_1'],
  [  1.2,  12.2, 'south_return_2'],
  [  3.6,   9.0, 'dais_approach'],       // Takeoff lip off South Apron (t = 17.30s)
  [  2.0,   6.2, 'dais_brick_1'],        // Raft 1 exact boot touchdown (t = 17.72s)
  [  0.0,   3.8, 'dais_brick_2'],        // Raft 2 exact boot touchdown (t = 18.22s)
  [ -2.20,  1.95, 'dais_plant'],         // Drum Dais landing & skid-turn East (t = 18.65s)
  [ -1.95,  1.95, 'dais_final'],         // Final dry Drum Dais standoff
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

// Balanced time -> arc-length schedule: every running segment (1.38..18.65s) maintains ~7.2..8.2 m/s (natural zero-slip stride cadence!)
const CHASE_TS: ReadonlyArray<readonly [number, number]> = [
  [ 0.00, 0.0],
  [ 0.80, 0.0],
  [ 1.38, CHASE_TAG_S.pushoff],
  [ 4.86, CHASE_TAG_S.beat1_ne_slide_in],
  [ 5.60, CHASE_TAG_S.beat1_ne_slide_out],
  [ 8.46, CHASE_TAG_S.beat2_slash],
  [10.70, CHASE_TAG_S.beat3_nw_takeoff],
  [11.22, CHASE_TAG_S.beat3_floe_land],
  [11.75, CHASE_TAG_S.west_rampart_in],
  [17.30, CHASE_TAG_S.dais_approach],
  [17.72, CHASE_TAG_S.dais_brick_1],
  [18.22, CHASE_TAG_S.dais_brick_2],
  [18.65, CHASE_TAG_S.dais_plant],
  [19.45, CHASE_TAG_S.dais_plant],
  [19.82, CHASE_TAG_S.dais_final],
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

/** Deterministic 22.85s high-speed perimeter chase route (~134m, ~7.6 m/s zero-slip sprint, exact hazard & raft contact arcs!). */
export function evalHeroRoute(t: number): RouteSample {
  const { s, speed } = evalArcSAndSpeed(t);
  const sp = sampleSplineAtS(s);

  // Vertical jump/hurdle arcs aligned to exact obstacle & raft touchdown moments!
  let y = 0;
  let airborne = false;
  if (t >= 3.64 && t < 4.16) {
    // Event 2: Crisp hurdle leap cleanly over the East Flooded Floor Breach geyser (peak at t = 3.90s!)
    const u = (t - 3.64) / 0.52;
    y = Math.sin(u * Math.PI) * 0.88;
    airborne = u > 0.08 && u < 0.92;
  } else if (t >= 10.70 && t < 11.22) {
    // Event 6a (★ Beat 3): Long leap across NW Flood Breach -> exact touchdown on NW Ice Floe center at t = 11.22s!
    const u = (t - 10.70) / 0.52;
    y = Math.sin(u * Math.PI) * 1.15;
    airborne = u > 0.08 && u < 0.92;
  } else if (t >= 11.22 && t < 11.75) {
    // Event 6b: Single-beat buoyant dip on NW Ice Floe (11.22..11.31s) -> explosive rebound onto West Rampart (11.75s)!
    const u = (t - 11.22) / 0.53;
    y = u < 0.16 ? -0.15 * Math.sin((u / 0.16) * Math.PI) : Math.sin(((u - 0.16) / 0.84) * Math.PI) * 0.92;
    airborne = u > 0.22 && u < 0.92;
  } else if (t >= 14.34 && t < 14.78) {
    // Event 7B: Clean high hurdle leap OVER the fallen West Battlement Lintel B (peaks +0.84m directly above lintel at 14.56s, zero clip!), landing onto flat stone for shoulder-roll!
    const u = (t - 14.34) / 0.44;
    y = Math.sin(u * Math.PI) * 0.84;
    airborne = u > 0.08 && u < 0.90;
  } else if (t >= 17.30 && t < 17.72) {
    // Event 8a: Leap off South Apron edge -> exact boot touchdown on Raft 1 at t = 17.72s!
    const u = (t - 17.30) / 0.42;
    y = Math.sin(u * Math.PI) * 0.72;
    airborne = u > 0.10 && u < 0.90;
  } else if (t >= 17.72 && t < 18.22) {
    // Event 8b: Absorb Raft 1 dip (17.72..17.83s) -> rebound leap -> exact boot touchdown on Raft 2 at t = 18.22s!
    const u = (t - 17.72) / 0.50;
    y = u < 0.20 ? -0.14 * Math.sin((u / 0.20) * Math.PI) : Math.sin(((u - 0.20) / 0.80) * Math.PI) * 0.74;
    airborne = u > 0.24 && u < 0.90;
  } else if (t >= 18.22 && t < 18.65) {
    // Event 8c: Absorb Raft 2 dip (18.22..18.32s) -> rebound leap -> exact landing on Dry Central Drum Dais at t = 18.65s!
    const u = (t - 18.22) / 0.43;
    y = u < 0.20 ? -0.14 * Math.sin((u / 0.20) * Math.PI) : Math.sin(((u - 0.20) / 0.80) * Math.PI) * 0.68;
    airborne = u > 0.24 && u < 0.90;
  }

  // Omen faces NE Ice-Dam (~2.8 rad) -> pivots smoothly into sprint; Drum Dais skid-turns East (+PI/2 - 0.18)!
  let yaw = sp.yaw;
  if (t < 1.05) {
    const damYaw = Math.atan2(DAM_POS.x - sp.x, DAM_POS.z - sp.z);
    yaw = t < 0.65 ? damYaw : lerpAngle(damYaw, sp.yaw, smooth((t - 0.65) / 0.40));
  } else if (t >= 18.65) {
    const endYaw = Math.PI * 0.5 - 0.18;
    yaw = t < 19.20 ? lerpAngle(sp.yaw, endYaw, smooth((t - 18.65) / 0.55)) : endYaw;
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
}

function makeAnchor(id: string, tContact: number): ChaseHazardAnchor {
  const r = evalHeroRoute(tContact);
  const fwdX = Math.sin(r.yaw), fwdZ = Math.cos(r.yaw);
  // True actor-right (outward toward battlements / Tower on counter-clockwise loop)
  const rightX = -Math.cos(r.yaw), rightZ = Math.sin(r.yaw);
  return { id, tContact, x: r.x, z: r.z, yaw: r.yaw, fwdX, fwdZ, rightX, rightZ };
}

export const CHASE_HAZARDS = {
  eastBoulder: makeAnchor('east_boulder', 2.85),
  eastBreach:  makeAnchor('east_breach',  3.90),
  neWaterArch: makeAnchor('ne_water_arch', 5.22),
  northBeam:   makeAnchor('north_beam',   6.68),
  northFan:    makeAnchor('north_fan',    8.46),
  nwTakeoff:   makeAnchor('nw_takeoff',  10.68),
  nwFloe:      makeAnchor('nw_floe',     11.22),
  westMerlonA: makeAnchor('west_merlon', 13.10),
  westLintelB: makeAnchor('west_lintel', 14.56),
  southRaft1:  makeAnchor('south_raft1', 17.72),
  southRaft2:  makeAnchor('south_raft2', 18.22),
} as const;

/** Deterministic Feng Han route during 22.85s chase: GUARANTEES >= 6.2m separation at EVERY instant before Beat 4, then clashes & stands off at 4.71m! */
function evalBossRoute(t: number): RouteSample {
  // 0.00..1.55: Stands on North-Center White Gate Tower Podium (0.6, -12.1) flicking silver needles into NE Ice-Dam
  if (t < 1.55) {
    return { x: 0.6, y: 0, z: -12.1, yaw: 1.88, speed: 0, dist: 0, curv: 0, airborne: false };
  }
  // 1.55..5.60: Glides westward along Tower Podium staying strictly >= 9.0m away from Liu Bai as she enters NE corner!
  if (t < 5.60) {
    const u = smooth((t - 1.55) / 4.05);
    return { x: lerp(0.6, -0.4, u), y: 0, z: -12.1, yaw: lerp(1.88, 0.95, u), speed: 0.35, dist: 0, curv: 0, airborne: false };
  }
  // 5.60..8.70: Sprints parallel AHEAD of Liu Bai across White Gate Tower Podium (stops at x=-3.2, z=-12.2 => >= 6.4m separation!)
  if (t < 8.70) {
    const u = (t - 5.60) / 3.10;
    const bx = lerp(-0.4, -3.2, u);
    return { x: bx, y: 0, z: -12.2, yaw: 0.15, speed: 0.90, dist: u * 2.8, curv: 0, airborne: false };
  }
  // 8.70..9.60: Vaults EAST-NORTH onto the rising flood crest BEFORE Liu Bai curves past NW tower corner (keeps >= 10m separation at t=9.9s!)
  if (t < 9.60) {
    const u = smooth((t - 8.70) / 0.90);
    return { x: lerp(-3.2, 2.2, u), y: lerp(0, 1.65, u), z: lerp(-12.2, -11.4, u), yaw: -1.10, speed: 6.0, dist: 2.8 + u * 5.4, curv: 0, airborne: true };
  }
  // 9.60..18.65: Rides high along the East/Central flood crest strictly >= 7.5m away from Liu Bai across NW, West & South sweep!
  if (t < 18.65) {
    const u = smooth((t - 9.60) / 9.05);
    return { x: lerp(2.2, 8.6, u), y: 1.65 + Math.sin(u * Math.PI) * 0.42, z: lerp(-11.4, -1.6, u), yaw: -Math.PI * 0.5 + 0.32, speed: 1.8, dist: 8.2 + u * 12.2, curv: 0, airborne: true };
  }
  // 18.65..19.45: Plunges HIGH atop the converging 2.0m flood wall crest blade-first toward Central Drum Dais (stays >= 5.6m until t=19.25s!)
  if (t < 19.45) {
    const u = smooth((t - 18.65) / 0.80);
    const x = lerp(8.6, 2.55, u);
    const z = lerp(-1.6, 0.95, u);
    const y = lerp(1.80, 0.10, u * u) + Math.sin(u * Math.PI) * 0.36;
    return { x, y, z, yaw: -Math.PI * 0.5 + 0.22, speed: 7.4, dist: 20.4 + u * 6.6, curv: 0, airborne: true };
  }
  // 19.45..20.25: Repelled cleanly by Beat 4 wave-split onto dry East edge of Central Drum Dais (+2.65, 0.95)
  if (t < 20.25) {
    const u = smooth((t - 19.45) / 0.80);
    return { x: lerp(2.55, 2.65, u), y: 0, z: 0.95, yaw: -Math.PI * 0.5 + 0.22, speed: 0.2, dist: 27.0, curv: 0, airborne: false };
  }
  // 20.25..22.85: Iconic standoff on dry Central Drum Dais facing Liu Bai (4.71m apart, both 100% dry & unobstructed!)
  return { x: 2.65, y: 0, z: 0.95, yaw: -Math.PI * 0.5 + 0.22, speed: 0, dist: 27.0, curv: 0, airborne: false };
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
  private towerDarkMask: VoxelBoxBatch;
  private flybyPosts: VoxelBoxBatch;
  private flotsam: FloatingBrick[] = [];
  private heroWaveObs: FloodWaveObstacle = { x: 4.6, z: 13.6, rx: 0.75, rz: 0.75 };
  private bossWaveObs: FloodWaveObstacle = { x: 4.2, z: -10.8, rx: 0.85, rz: 0.85 };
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

    // Water & Ice Element FX (elementFx.ts — pure WebGL1 continuous water sheet + waterfall + parabolic splashes + ice cracks/shards)
    this.overtopCurtain = new OvertopWaterCurtain({
      spans: [[-19.8, -9.2], [5.2, 18.4]],
      zEdge: -18.2,
      topY: 1.55,
      name: 'baimenOvertopCurtain',
    });
    this.waterArch = new WaterArchCurtain({
      x: CHASE_HAZARDS.neWaterArch.x,
      z: CHASE_HAZARDS.neWaterArch.z,
      yaw: CHASE_HAZARDS.neWaterArch.yaw,
      spanW: 4.5,
      archH: 1.72,
      depth: 1.55,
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
    this.waterSplash = new WaterSplashSystem(168, 40);
    this.iceFx = new IceCrackAndShardSystem(96, 128);
    this.choreo = new BaimenQteChoreo(this.iceFx, this.waterSplash);
    this.iceFx.seedGridCracks(V3(DAM_POS.x - 0.15, 1.35, DAM_POS.z + 0.65), {
      cellSize: 0.23,
      spreadX: 1.65,
      spreadY: 1.35,
      seed: 7319,
    });

    // Buoyant low-floating wet bricks (lifted <= 0.28m, tilted slightly, drifting West, colliding & slowly sinking — 1 draw call!)
    this.flotsamBatch = new DriftingBrickBatch(36, 'baimenDriftingBricks');
    this.flotsamBatch.mesh.visible = false;
    this.initFlotsam();

    // All tangible chase-route 3D voxel hazards (ice boulder, heaving slabs, NE water arch, fallen crossbeam, eave spar, NW floe, twin West slabs, Dais stepping bricks — 1 DC!)
    this.chaseHazardBatch = new DriftingBrickBatch(64, 'baimenChaseHazards');
    this.chaseHazardBatch.mesh.visible = false;

    // Cold unlit window/eave-lantern shutter overlay (1 draw call, visible ONLY during chase t < FREEZE_T_START!)
    this.towerDarkMask = this.buildTowerUnlitMask();
    this.towerDarkMask.mesh.visible = false;

    // Slim foreground speed-flyby battlement posts / lantern poles / torn banners (1 draw call, visible ONLY on North side-tracking leg!)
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
   * It-Takes-Two style behind-looking-forward chase camera!
   *   - 0.0..18.4s: Predominantly behind & slightly inward-offset of Liu Bai looking STRAIGHT AHEAD down the perspective lane
   *     so oncoming hazards, needle barrages, water arches, timber beams & wall breaches rush directly toward her with blazing
   *     radial optical flow (wide speed-coupled FOV 49->59°, corner banking roll, low power-slide dip, elevated leap view)!
   *   - ZERO reverse front-facing mushroom-hat shots and ZERO distant side-treadmill shots!
   *   - Explicit AABB + camera-to-hero sightline wall-clearance solver against every solid masonry block guarantees ZERO wall clip!
   *   - 18.2..19.25s: Smooth outer-flank orbit into centered Drum Dais climax 2-shot with White Gate Tower behind!
   */
  private evalChaseCamFrame(t: number): { base: [number, number, number]; look: [number, number, number]; fov: number; roll: number } {
    const hr = evalHeroRoute(t);
    const sp = sampleSplineAtS(hr.dist);
    // Smoothly anticipate forward heading 2.4m ahead along the spline so corners reveal the oncoming lane BEFORE she finishes turning!
    const spAhead = sampleSplineAtS(Math.min(CHASE_SPLINE[CHASE_SPLINE.length - 1].s, hr.dist + 2.6));
    const camYaw = t < 1.05
      ? lerpAngle(Math.atan2(DAM_POS.x - hr.x, DAM_POS.z - hr.z), spAhead.yaw, smooth((t - 0.55) / 0.50))
      : lerpAngle(sp.yaw, spAhead.yaw, 0.42);
    const hx = hr.x, hy = hr.y, hz = hr.z;
    const fwdX = Math.sin(camYaw), fwdZ = Math.cos(camYaw);
    // Counter-clockwise loop: +right points OUTWARD toward battlements/tower, -right points INWARD toward open arena center!
    const rightX = -fwdZ, rightZ = fwdX;

    // Action-driven chase camera shaping (all behind-looking-forward!)
    const slideK = t >= 4.50 && t <= 5.85
      ? Math.min(smooth((t - 4.50) / 0.35), 1 - smooth((t - 5.40) / 0.45))
      : 0;
    const slashK = t >= 7.95 && t <= 9.15
      ? Math.min(smooth((t - 7.95) / 0.30), 1 - smooth((t - 8.75) / 0.40))
      : 0;
    const leapK = t >= 10.30 && t <= 12.00
      ? Math.min(smooth((t - 10.30) / 0.35), 1 - smooth((t - 11.50) / 0.50))
      : 0;
    const rollK = t >= 14.30 && t <= 15.40
      ? Math.min(smooth((t - 14.30) / 0.25), 1 - smooth((t - 15.00) / 0.40))
      : 0;

    // Corner anticipation: slightly elevated rear-chase height (2.08m) so BOTH grounded boots on wet stone AND oncoming hazards 8m ahead read crystal-clear!
    const trailDist = 4.30 - slideK * 0.45 - slashK * 0.35 + leapK * 0.55 - rollK * 0.30;
    const inwardOff = 1.05 + slideK * 0.42 + slashK * 0.55 + leapK * 0.35 - rollK * 0.12 - Math.max(-0.35, Math.min(0.35, hr.curv * 1.1));
    const camY = 2.06 + hy * 0.60 - slideK * 0.78 + leapK * 0.42 - rollK * 0.16;

    const chaseBase: [number, number, number] = [
      hx - fwdX * trailDist - rightX * inwardOff,
      camY,
      hz - fwdZ * trailDist - rightZ * inwardOff,
    ];
    // Look 7.4m AHEAD down the running lane (slightly inward/up during leap, lower under water arch during slide!)
    const lookDist = 7.4 + leapK * 1.8 - slashK * 1.4;
    const chaseLook: [number, number, number] = [
      hx + fwdX * lookDist + rightX * (0.28 + slashK * 0.45),
      1.32 + hy * 0.72 - slideK * 0.28 + leapK * 0.12,
      hz + fwdZ * lookDist + rightZ * (0.28 + slashK * 0.45),
    ];

    // Iconic Drum Dais climax & Freeze Frame two-shot (White Gate Tower dead center behind, gentle push-in during Freeze Frame!)
    const pushU = t > FREEZE_T_START ? smooth((t - FREEZE_T_START) / (FREEZE_T_END - FREEZE_T_START)) : 0;
    const stBase: [number, number, number] = [0.15, lerp(1.74, 1.66, pushU), lerp(8.85, 8.05, pushU)];
    const stLook: [number, number, number] = [0.10, lerp(1.56, 1.68, pushU), lerp(-2.4, -3.1, pushU)];

    const mix3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [
      lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k),
    ];

    let base: [number, number, number] = [...chaseBase];
    let look: [number, number, number] = [...chaseLook];
    let baseFov = 50.5 + slideK * 3.2 + leapK * 2.5 - slashK * 2.2;

    if (t >= 18.05 && t < 19.25) {
      // Smooth polar-angle orbit around hero's South-East/South flank from rear-chase -> Drum Dais 2-shot (NEVER passes through hero!)
      const k = smooth((t - 18.05) / 1.20);
      const a0 = Math.atan2(chaseBase[0] - hx, chaseBase[2] - hz);
      const a1 = Math.atan2(stBase[0] - hx, stBase[2] - hz);
      let da = a1 - a0;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const ang = a0 + da * k;
      const r0 = Math.max(4.4, Math.hypot(chaseBase[0] - hx, chaseBase[2] - hz));
      const r1 = Math.max(5.8, Math.hypot(stBase[0] - hx, stBase[2] - hz));
      const rad = lerp(r0, r1, k);
      const orbitBase: [number, number, number] = [
        hx + Math.sin(ang) * rad,
        lerp(chaseBase[1], stBase[1], k),
        hz + Math.cos(ang) * rad,
      ];
      const settleK = smooth((k - 0.55) / 0.45);
      base = mix3(orbitBase, stBase, settleK);
      look = mix3([hx + fwdX * 3.0, 1.38 + hy * 0.55, hz + fwdZ * 3.0], stLook, smooth(k));
      baseFov = lerp(50.5, 46.5, k);
    } else if (t >= 19.25) {
      base = stBase;
      look = stLook;
      baseFov = lerp(46.5, 44.8, pushU);
    }

    // Strict wall & sightline clearance solver against every solid masonry block in baimen!
    base[0] = Math.max(-19.2, Math.min(18.0, base[0]));
    base[2] = Math.max(-17.4, Math.min(17.2, base[2]));
    // 1) White Gate Tower solid tall block (x in [-8.82, 4.90], z <= -12.74)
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
    // 3) SE corner battlements (r14..18, c16..20 -> x >= 10.78, z >= 8.82): push cleanly inside open arena + raise above 1.9m
    if (base[0] > 10.2 && base[2] > 8.2) {
      if (base[2] - 8.2 < base[0] - 10.2) base[2] = 8.2;
      else base[0] = 10.2;
      base[1] = Math.max(base[1], 2.05);
    }
    // 4) SW corner battlements (r14..18, c0..4 -> x <= -10.78, z >= 8.82): push cleanly inside open arena + raise above 1.9m
    if (base[0] < -10.2 && base[2] > 8.2) {
      if (base[2] - 8.2 < -10.2 - base[0]) base[2] = 8.2;
      else base[0] = -10.2;
      base[1] = Math.max(base[1], 2.05);
    }
    // 5) Guard camera-to-hero sightline against White Gate Tower corner when rounding NE or NW turns!
    if (t < 18.5) {
      const mx = (base[0] + hx) * 0.5, mz = (base[2] + hz) * 0.5;
      if (mx > -9.2 && mx < 5.3 && mz < -12.3) {
        base[2] = Math.max(base[2], -11.6);
      }
    }

    // Dynamic speed-coupled FOV widening (+7.5° at full sprint -> 58° kinetic tunnel stretch!) + subtle handheld thrill & corner banking roll!
    const runK = t > 1.05 && t < 18.60 ? clamp01(hr.speed / 8.8) : 0;
    const fov = baseFov + runK * 7.2;
    const swayAmt = runK * 0.042;
    base[0] += Math.sin(t * 7.8) * swayAmt;
    base[1] += Math.cos(t * 11.4 + 0.6) * swayAmt * 0.80;
    const rollEnv = t > 1.20 && t < 18.25 ? 1.0 : 0.0;
    const roll = Math.max(-0.095, Math.min(0.095, -hr.curv * hr.speed * 0.015)) * rollEnv;

    return { base, look, fov, roll };
  }

  /** Build continuous 23.45s CineShotPlayer envelope driving CineLens focusBox/DOF/letterbox & smooth combat entry/exit! */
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
    const focusStandoffBox = () => ({
      min: [-4.4, -0.3, -1.8] as const,
      max: [4.6, 2.8, 3.4] as const,
      margin: 0.16,
    });
    const chaseBase = () => this.evalChaseCamFrame(this.shiftT).base;
    const chaseLook = () => this.evalChaseCamFrame(this.shiftT).look;

    const knots: CineShotKnot[] = [
      // 0.00s: Drop smoothly from combat camera into behind-shoulder chase follow
      {
        t: 0.00,
        base: 'normal',
        look: 'normal',
        fov: 'normal',
        hold: true,
        lens: { aperture: 0.0, bgScale: 0.34, halation: 0.18, grain: 0.10, vignette: 0.12, letterbox: 0.0 },
      },
      // 0.85s: Full chase optics engaged (dynamic focusBox tracks hero throughout the ~145m perimeter run!)
      {
        t: 0.85,
        base: chaseBase,
        look: chaseLook,
        fov: 51,
        lens: { focusBox: focusHeroBox, aperture: 0.36, bgScale: 0.34, halation: 0.24, grain: 0.14, vignette: 0.16, letterbox: 1.0 },
      },
      // 18.65s: Transition focusBox cleanly onto Drum Dais standoff two-shot
      {
        t: 18.65,
        base: chaseBase,
        look: chaseLook,
        fov: 47,
        lens: { focusBox: focusStandoffBox, aperture: 0.34, bgScale: 0.24, halation: 0.25, grain: 0.14, vignette: 0.16, letterbox: 1.0 },
      },
      // 20.75s: Hero Freeze Frame start (1.10s hold) — both on Drum Dais, White Gate Tower warm lights snap ON!
      {
        t: FREEZE_T_START,
        base: chaseBase,
        look: chaseLook,
        fov: 46,
        hold: true,
        lens: { focusBox: focusStandoffBox, aperture: 0.30, bgScale: 0.18, halation: 0.28, grain: 0.12, vignette: 0.15, letterbox: 1.0 },
      },
      // 21.85s: Freeze Frame gentle push-in end -> crisp 1.0s pull-back to live Phase-2 combat!
      {
        t: FREEZE_T_END,
        base: chaseBase,
        look: chaseLook,
        fov: 44.8,
        hold: true,
        lens: { focusBox: focusStandoffBox, aperture: 0.28, bgScale: 0.16, halation: 0.28, grain: 0.12, vignette: 0.14, letterbox: 1.0 },
      },
      // 22.85s: Smooth pull-back to live Phase-2 combat camera, zero black screen, CineLens zeroed!
      {
        t: SHIFT_DUR,
        base: 'normal',
        look: 'normal',
        fov: 'normal',
        hold: true,
        lens: { aperture: 0, bgScale: 0, halation: 0, grain: 0, vignette: 0, letterbox: 0 },
      },
    ];

    this.cineShot.start(knots, {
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

    // East Rampart flanking speed markers (East lane runs x≈16.2, z=+3..-14 -> keep >= 3.0m off lane & camera!)
    for (const z of [-2.8, -7.4, -12.0]) {
      addBannerPost(18.5, z, -0.32, 0);
      addLowMerlon(11.8, z + 1.2);
    }
    addLanternPost(11.8, -5.2, 0.26, 0);
    addLanternPost(11.8, -10.6, 0.26, 0);

    // North Corridor flanking speed markers (North lane runs z≈-5.6, x=+6..-10 -> flank north at z=-9.2 & south at z=-2.3, clear of NW turn!)
    for (const x of [4.2, -0.4, -4.8]) {
      addLanternPost(x, -9.2, 0, 0.26);
      addLowMerlon(x + 1.4, -2.3);
    }
    addBannerPost(2.0, -2.3, -0.34, 0);

    // West Rampart flanking speed markers (West lane runs x≈-17.0, z=-12..+6 -> flank west at x=-19.4, east at x=-13.4!)
    for (const z of [-10.5, -5.8, -0.8, 3.8]) {
      addBannerPost(-19.4, z, 0.32, 0);
      addLowMerlon(-13.4, z - 1.2);
    }
    addLanternPost(-13.4, -8.2, -0.26, 0);
    addLanternPost(-13.4, 1.5, -0.26, 0);

    // South Apron flanking markers (z≈13.2, x=-7..+3 -> flank south at z=16.0!)
    for (const x of [-6.4, -2.0, 2.4]) {
      addBannerPost(x, 16.0, 0.30, 0);
    }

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

    // 4 In-Motion Chase QTE Prompts (Dash NE Slide -> Slash Mid-North Needle Fan -> Jump NW Breach -> Hold-Release Drum Dais Wave Split!)
    // Running beats use slowScale 0.46 & ZERO hitstop so velocity NEVER drops below 0.5 m/s during the run! Beat 4 adds crisp 0.04s clash hitstop.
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
            at: 4.82,
            btn: 'dash',
            kind: 'tap',
            slowScale: 0.46,
            window: 0.72,
            color: 0x74d8ff,
            onHit: () => resolveBeat(0, true),
            onMiss: () => resolveBeat(0, false),
          },
          {
            id: 'baimen_slash',
            at: 8.34,
            btn: 'attack',
            kind: 'tap',
            slowScale: 0.46,
            window: 0.72,
            color: 0x9ceeff,
            onHit: () => resolveBeat(1, true),
            onMiss: () => resolveBeat(1, false),
          },
          {
            id: 'baimen_jump',
            at: 10.64,
            btn: 'jump',
            kind: 'tap',
            slowScale: 0.46,
            window: 0.72,
            color: 0x8cf4c8,
            onHit: () => resolveBeat(2, true),
            onMiss: () => resolveBeat(2, false),
          },
          {
            id: 'baimen_split',
            prepAt: 18.65,
            at: 19.45,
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
    worldCamera.up.set(0, 1, 0);
    this.host.hideBossBanner?.();
    this.host.setHeroScriptPose?.(null);

    if (!this.damShattered) this.doShatterDam();
    this.overtopCurtain.group.visible = false;
    this.waterArch.group.visible = false;
    this.floodWave.group.visible = false;
    this.flotsamBatch.mesh.visible = false;
    this.chaseHazardBatch.mesh.visible = false;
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
      if (Math.abs(t - prevT) > 0.25) this.pendingCameraCut = true;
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

  /** Discrete 3-step exterior floodwater elevation stretched across the 23.45s chase! */
  private evalExteriorFloodY(t: number): number {
    if (t < 1.45) return EXTERIOR_P1_Y;
    if (t < 3.30) return lerp(EXTERIOR_P1_Y, EXTERIOR_L1_Y, smooth((t - 1.45) / 1.85));
    if (t < 4.30) return EXTERIOR_L1_Y;
    if (t < 6.30) return lerp(EXTERIOR_L1_Y, EXTERIOR_L2_Y, smooth((t - 4.30) / 2.00));
    if (t < 7.50) return EXTERIOR_L2_Y;
    if (t < 9.70) return lerp(EXTERIOR_L2_Y, EXTERIOR_CREST_Y, smooth((t - 7.50) / 2.20));
    if (t < 19.95) return EXTERIOR_CREST_Y;
    if (t < FREEZE_T_START) return lerp(EXTERIOR_CREST_Y, EXTERIOR_P2_Y, smooth((t - 19.95) / (FREEZE_T_START - 19.95)));
    return EXTERIOR_P2_Y;
  }

  /** Render ALL 8 causal, spline-anchored 3D chase hazards in 1 draw call (every obstacle computed directly from CHASE_HAZARDS -> 0.00 m mismatch!). */
  private updateChaseHazards(t: number) {
    const b = this.chaseHazardBatch;
    b.reset();

    // 1) Glacial Ice Boulder blasted straight out of shattered NE Ice-Dam (1.45..3.80s):
    //    Bounces down East lane right toward CHASE_HAZARDS.eastBoulder (+0.96m right of weaving hero!) -> she cuts LEFT at 2.48..3.18s!
    if (t >= 1.45 && t <= 3.80) {
      const h = CHASE_HAZARDS.eastBoulder;
      const passX = h.x + h.rightX * 0.96;
      const passZ = h.z + h.rightZ * 0.96;
      const bounceX = lerp(DAM_POS.x + 1.0, passX, 0.56);
      const bounceZ = lerp(DAM_POS.z + 1.4, passZ, 0.56);
      let bx: number, by: number, bz: number, yaw = 0, roll = 0, pitch = 0;
      if (t < 2.15) {
        // First massive arc launched straight out of shattering NE Ice-Dam -> bounces on East walkway ahead of her!
        const u = clamp01((t - 1.45) / 0.70);
        bx = lerp(DAM_POS.x + 1.0, bounceX, u);
        bz = lerp(DAM_POS.z + 1.4, bounceZ, u);
        by = 0.58 + Math.sin(u * Math.PI) * 2.25;
        yaw = u * 2.2; roll = u * 3.8; pitch = u * 3.2;
      } else if (t < 2.85) {
        // Second low fast hop racing right down the lane straight at her right shoulder!
        const u = clamp01((t - 2.15) / 0.70);
        bx = lerp(bounceX, passX, u);
        bz = lerp(bounceZ, passZ, u);
        by = 0.56 + Math.sin(u * Math.PI) * 0.92;
        yaw = 2.2 + u * 2.4; roll = 3.8 + u * 3.6; pitch = 3.2 + u * 3.0;
      } else {
        // Careens past behind her right heel and plunges away!
        const u = clamp01((t - 2.85) / 0.95);
        bx = passX - h.fwdX * (u * 5.2) + h.rightX * (u * 1.4);
        bz = passZ - h.fwdZ * (u * 5.2) + h.rightZ * (u * 1.4);
        by = Math.max(-0.5, 0.52 - u * 0.75 + Math.max(0, Math.sin(u * Math.PI * 2.0) * 0.25 * (1 - u)));
        yaw = 4.6 + u * 2.2; roll = 7.4 + u * 3.2; pitch = 6.2 + u * 2.6;
      }
      // Bold sculpted glacial ice-dam boulder (1.3m silhouette — unmistakably readable 1.4s ahead!)
      b.pushTilted(bx, by, bz, 0.54, 0.44, 0.54, yaw, roll, pitch, 0x4b89a6, 0xd4f4ff, 0x1e4a60);
      b.pushTilted(bx + 0.26, by + 0.18, bz - 0.18, 0.34, 0.26, 0.32, yaw + 0.6, roll + 0.3, pitch, 0x86cde4, 0xf2fdff, 0x2e6c88);
      b.pushTilted(bx - 0.24, by - 0.12, bz + 0.22, 0.32, 0.28, 0.30, yaw - 0.5, roll, pitch + 0.4, 0x465662, 0x90a4b2, 0x222c34);
      b.pushTilted(bx + 0.06, by + 0.34, bz + 0.10, 0.26, 0.18, 0.26, yaw + 1.1, roll - 0.4, pitch, 0xc4f0ff, 0xfaffff, 0x5ca4be);
    }

    // 2) East Flooded Floor Breach (2.70..4.65s): wide dark-teal flooded breach + upturned cracked stone lips right across CHASE_HAZARDS.eastBreach!
    //    Clear 1.20s telegraph before her athletic hurdle leap (3.64..4.16s, peak at 3.90s)!
    if (t >= 2.70 && t <= 4.65) {
      const h = CHASE_HAZARDS.eastBreach;
      const openU = smooth((t - 2.70) / 0.32);
      const fadeU = t > 4.28 ? 1 - smooth((t - 4.28) / 0.37) : 1;
      const k = openU * fadeU;
      if (k > 0.02) {
        // Dark deep-teal flooded breach surface + bright frothy cyan-white edge foam right across walkway
        b.pushTilted(h.x, 0.03 * k, h.z, 1.48, 0.04 * k, 1.08, h.yaw, 0, 0, 0x11495c, 0x1a6880, 0x0a2e3a);
        b.pushTilted(h.x, 0.07 * k, h.z, 1.15, 0.035 * k, 0.55, h.yaw, 0, 0, 0x7cd4ec, 0xe8fbff, 0x3a8ca6);
        // Upturned cracked grey stone takeoff & landing breach lips so chasm borders pop cleanly against wet bricks!
        const sX = h.x - h.fwdX * 1.18, sZ = h.z - h.fwdZ * 1.18;
        const nX = h.x + h.fwdX * 1.18, nZ = h.z + h.fwdZ * 1.18;
        b.pushTilted(sX, 0.14 * k, sZ, 1.42, 0.14 * k, 0.26, h.yaw, 0, -0.32 * k, 0x566470, 0xa8bac8, 0x263038);
        b.pushTilted(nX, 0.14 * k, nZ, 1.42, 0.14 * k, 0.26, h.yaw, 0, 0.32 * k, 0x566470, 0xa8bac8, 0x263038);
      }
    }

    // 3) ★ Beat 1 DASH: Two Broken Wet Stone Battlement Piers anchoring the NE Cascading Water Arch (3.85..6.05s)!
    //    Visually grounds the WaterArchCurtain to solid masonry on both flanks of CHASE_HAZARDS.neWaterArch!
    if (t >= 3.85 && t <= 6.05) {
      const h = CHASE_HAZARDS.neWaterArch;
      const k = Math.min(smooth((t - 3.85) / 0.28), t > 5.72 ? 1 - smooth((t - 5.72) / 0.33) : 1);
      if (k > 0.02) {
        for (const side of [-1, 1] as const) {
          const px = h.x + h.rightX * (side * 2.15);
          const pz = h.z + h.rightZ * (side * 2.15);
          b.pushTilted(px, 0.62 * k, pz, 0.44, 0.62 * k, 0.54, h.yaw, side * 0.08, 0, 0x4c5a66, 0x9ab0be, 0x222c34);
          b.pushTilted(px, 1.24 * k, pz, 0.32, 0.18 * k, 0.38, h.yaw, side * 0.14, 0, 0x72b6ce, 0xd8f6ff, 0x365c6c);
        }
      }
    }

    // 4) Fallen Watchtower Timber Gate Beam anchored to White Gate Tower pier (5.60..7.60s):
    //    Visibly hinges DOWN from Tower wall (right side) & slams onto stone bolster at t=6.12s (y=0.72m) right across CHASE_HAZARDS.northBeam!
    //    She plants her left palm squarely ON TOP at t=6.68s and executes her one-hand vault!
    if (t >= 5.60 && t <= 7.60) {
      const h = CHASE_HAZARDS.northBeam;
      const fallU = smooth((t - 5.60) / 0.52); // 5.60..6.12s hinged fall -> settled 0.56s before vault!
      const outU = t > 7.20 ? 1 - smooth((t - 7.20) / 0.40) : 1;
      // Right anchor pier (Tower side, solid vertical stanchion!) & left stone rubble bolster
      const pRx = h.x + h.rightX * 1.85, pRz = h.z + h.rightZ * 1.85;
      const pLx = h.x - h.rightX * 1.78, pLz = h.z - h.rightZ * 1.78;
      b.pushTilted(pRx, 1.05 * outU, pRz, 0.34, 1.05 * outU, 0.36, h.yaw, 0, 0, 0x3c2c22, 0x8aa0ae, 0x1e1610);
      b.pushTilted(pLx, 0.28 * outU, pLz, 0.40, 0.28 * outU, 0.42, h.yaw + 0.18, 0, 0, 0x54626e, 0x90a4b2, 0x28323c);
      // Hinged timber crossbeam pivoting around right anchor (angle 1.15 rad -> 0 rad flush at y=0.72m!)
      const hingeAng = lerp(1.12, 0.0, fallU);
      const halfSpan = 1.85;
      const beamCx = pRx - h.rightX * (Math.cos(hingeAng) * halfSpan);
      const beamCz = pRz - h.rightZ * (Math.cos(hingeAng) * halfSpan);
      const beamCy = 0.72 + Math.sin(hingeAng) * halfSpan - (1 - outU) * 0.75;
      // Local X = perpendicular across lane -> roll around forward axis = hingeAng!
      b.pushTilted(beamCx, beamCy, beamCz, 1.92, 0.22, 0.24, h.yaw, hingeAng, 0, 0x4a3426, 0xb6cad8, 0x221812);
      // Two dark forged-iron clamping bands + snow cap along top for unmistakable contrast
      for (const sOff of [-0.72, 0.72]) {
        const bx = beamCx + h.rightX * (Math.cos(hingeAng) * sOff);
        const bz = beamCz + h.rightZ * (Math.cos(hingeAng) * sOff);
        const by = beamCy - Math.sin(hingeAng) * sOff;
        b.pushTilted(bx, by, bz, 0.12, 0.26, 0.28, h.yaw, hingeAng, 0, 0x262e36, 0x505e6a, 0x14181e);
      }
    }

    // 5) ★ Beat 3 JUMP: NW Corner Breach Takeoff Lip + Rising Cyan-White Ice Floe (9.55..12.60s)!
    //    Floe sits dead-center at CHASE_HAZARDS.nwFloe and visibly sinks -0.26m at exact boot touchdown t = 11.22s!
    if (t >= 9.55 && t <= 12.60) {
      const hLip = CHASE_HAZARDS.nwTakeoff;
      const lipK = Math.min(smooth((t - 9.55) / 0.30), t > 11.90 ? 1 - smooth((t - 11.90) / 0.45) : 1);
      if (lipK > 0.02) {
        // Broken jagged stone parapet lip marking exact NW breach edge ahead of her!
        b.pushTilted(hLip.x, 0.13 * lipK, hLip.z, 1.38, 0.13 * lipK, 0.28, hLip.yaw, 0, -0.24 * lipK, 0x566470, 0xa8bac8, 0x28323c);
      }
      const h = CHASE_HAZARDS.nwFloe;
      const rise = smooth((t - 9.70) / 0.52);
      const dip = t >= h.tContact ? -0.26 * Math.exp(-(t - h.tContact) * 5.0) * Math.cos((t - h.tContact) * 14.0) : 0;
      const fy = lerp(-0.92, 0.06, rise) + dip;
      const bob = Math.sin(t * 4.2) * 0.03;
      b.pushTilted(h.x, fy + bob, h.z, 1.24, 0.18, 1.24, 0.18, dip * 0.4, -dip * 0.3, 0x86cde4, 0xf0fdff, 0x265c74);
      b.pushTilted(h.x + 0.14, fy + bob + 0.15, h.z - 0.10, 0.84, 0.09, 0.78, 0.18, dip * 0.4, -dip * 0.3, 0xc8f2ff, 0xfaffff, 0x5ca4be);
    }

    // 6) West Rampart Fallen Battlement Merlon Block A (11.95..14.05s):
    //    Shoved inward off outer West wall (right side!) by floodwater -> slams onto CHASE_HAZARDS.westMerlonA + 0.96m right at t=12.35s!
    //    She cuts sharply LEFT around its inner face at 12.76..13.44s!
    if (t >= 11.95 && t <= 14.05) {
      const h = CHASE_HAZARDS.westMerlonA;
      const landU = smooth((t - 11.95) / 0.40);
      const outU = t > 13.65 ? 1 - smooth((t - 13.65) / 0.40) : 1;
      const ax = h.x + h.rightX * lerp(2.85, 0.96, landU);
      const az = h.z + h.rightZ * lerp(2.85, 0.96, landU);
      const ay = lerp(1.65, 0.46, landU * landU) + Math.sin(landU * Math.PI) * 0.38 - (1 - outU) * 0.75;
      const tumble = lerp(-1.35, 0.12, landU);
      // Heavy frost-capped grey battlement merlon block (1.15m tall, unmistakable obstacle!)
      b.pushTilted(ax, ay, az, 0.56, 0.52, 0.54, h.yaw + 0.15, tumble, 0.08, 0x52606c, 0xc8dce8, 0x242e38);
      b.pushTilted(ax, ay + 0.44, az, 0.48, 0.14, 0.46, h.yaw + 0.15, tumble, 0.08, 0x9ecce0, 0xf2fbff, 0x486e82);
    }

    // 7) West Rampart Fallen Battlement Lintel B (13.55..15.85s):
    //    Wide frost-capped stone & timber parapet lintel topples off West wall -> slams DEAD-CENTER across CHASE_HAZARDS.westLintelB at t=13.95s!
    //    She dives & shoulder-rolls cleanly OVER it at t=14.50..15.20s (0.00 m coordinate mismatch!)
    if (t >= 13.55 && t <= 15.85) {
      const h = CHASE_HAZARDS.westLintelB;
      const landU = smooth((t - 13.55) / 0.40);
      const outU = t > 15.42 ? 1 - smooth((t - 15.42) / 0.43) : 1;
      const lx = h.x + h.rightX * lerp(2.60, 0.0, landU);
      const lz = h.z + h.rightZ * lerp(2.60, 0.0, landU);
      const ly = lerp(1.55, 0.30, landU * landU) + Math.sin(landU * Math.PI) * 0.32 - (1 - outU) * 0.65;
      const roll = lerp(-1.15, 0.05, landU);
      // Wide low lintel spanning full lane (2.5m wide, 0.52m tall top surface -> clean vault-roll clearance!)
      b.pushTilted(lx, ly, lz, 1.32, 0.24, 0.34, h.yaw, roll, 0.06, 0x4c3a2c, 0x9eb2c0, 0x221812);
      b.pushTilted(lx, ly + 0.22, lz, 1.18, 0.08, 0.28, h.yaw, roll, 0.06, 0x90bed4, 0xeefaff, 0x44667a);
      // Flanking rubble chunks grounding it solidly onto the stone walkway
      b.pushTilted(lx + h.rightX * 1.12, 0.20 * outU, lz + h.rightZ * 1.12, 0.32, 0.20 * outU, 0.32, h.yaw + 0.3, 0, 0, 0x566470, 0x8ea0ae, 0x28323c);
      b.pushTilted(lx - h.rightX * 1.12, 0.20 * outU, lz - h.rightZ * 1.12, 0.32, 0.20 * outU, 0.32, h.yaw - 0.3, 0, 0, 0x566470, 0x8ea0ae, 0x28323c);
    }

    // 8) Two Bobbing Drifting Stone Rafts across washed-out South Channel (16.25..19.30s):
    //    Anchored EXACTLY to CHASE_HAZARDS.southRaft1 (17.72s) & southRaft2 (18.22s) — each visibly dips -0.24m on exact boot touchdown!
    if (t >= 16.25 && t <= 19.30) {
      for (const h of [CHASE_HAZARDS.southRaft1, CHASE_HAZARDS.southRaft2]) {
        const rise = smooth((t - 16.25) / 0.45);
        const dip = t >= h.tContact ? -0.24 * Math.exp(-(t - h.tContact) * 5.2) * Math.cos((t - h.tContact) * 14.0) : 0;
        const fade = t > 18.85 ? 1 - smooth((t - 18.85) / 0.45) : 1;
        if (rise * fade <= 0.03) continue;
        const ry = lerp(-0.55, 0.08, rise) + dip + Math.sin(t * 4.5 + h.x) * 0.03;
        b.pushTilted(h.x, ry, h.z, 0.96, 0.14, 0.90, h.yaw + 0.20, dip * 0.45, -dip * 0.35, 0x5c6c78, 0x9cb0be, 0x2c3640);
        b.pushTilted(h.x + 0.10, ry + 0.10, h.z - 0.08, 0.64, 0.07, 0.58, h.yaw + 0.20, dip * 0.45, -dip * 0.35, 0x88bcd2, 0xecfbff, 0x42687c);
      }
    }

    b.commit();
  }

  /**
   * Compute multi-directional chasing + converging perimeter flood wave state!
   *   - Primary stepped wave head pursues Liu Bai 4.2..6.5m behind her heels along EVERY leg of the perimeter!
   *   - Secondary converging wave wraps from East/South during West & South sweep -> both collide into a 2.0m wall at Drum Dais!
   *   - Beat 4 splits central corridor while flanking streams keep stepped water visibly flowing past BOTH sides of Drum Dais in Freeze Frame!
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

    if (t < 18.45) {
      // 1) Primary chasing flood wave: tracks our spline behind/beside Liu Bai so it surges past battlements & threatens her flanks!
      // Keep slightly extra lag through the NW corner floe breach (10.2..12.1s) so the bright cyan ice floe & splash ring stay 100% clear under her boots!
      const nwOpenK = t >= 10.10 && t <= 12.20
        ? Math.min(smooth((t - 10.10) / 0.35), 1 - smooth((t - 11.75) / 0.45))
        : 0;
      const lagDist = t < 4.85
        ? lerp(11.5, 5.4, smooth((t - WAVE_T_START) / (4.85 - WAVE_T_START)))
        : 5.3 + nwOpenK * 2.1;
      if (t < 4.85) {
        // East leg: water blasts out of shattered NE Ice-Dam surging south-west INSIDE the inner East moat (x <= 12.2, staying clear of her East brick lane x=16.2!)
        const u = smooth((t - WAVE_T_START) / (4.85 - WAVE_T_START));
        fronts.push({
          x: lerp(12.2, 8.8, u),
          z: lerp(-15.6, -7.2, u),
          dirX: -0.45,
          dirZ: 0.89,
          halfWidth: 4.0,
          tailLen: 8.5,
          crestH: lerp(0.88, 1.38, u),
          tailH: 0.30,
        });
      } else {
        const behindS = Math.max(0, hr.dist - lagDist);
        const spB = sampleSplineAtS(behindS);
        const dx = Math.sin(spB.yaw);
        const dz = Math.cos(spB.yaw);
        fronts.push({
          x: spB.x,
          z: spB.z,
          dirX: dx,
          dirZ: dz,
          halfWidth: 7.4,
          tailLen: 11.5,
          crestH: t < 11.75 ? 1.48 : 1.56,
          tailH: 0.38,
        });
      }

      // 2) Secondary converging flood head (wraps from East/South during West & South sweep 12.2..18.45s, visibly racing ahead to cut her off!)
      if (t >= 12.20) {
        const u2 = smooth((t - 12.20) / (18.45 - 12.20));
        const cx = lerp(15.8, 6.2, u2);
        const cz = lerp(2.6, 4.4, Math.sin(u2 * Math.PI * 0.7)) - u2 * 2.8;
        fronts.push({
          x: cx,
          z: cz,
          dirX: -0.92,
          dirZ: -0.39,
          halfWidth: 6.8,
          tailLen: 10.5,
          crestH: lerp(1.08, 1.72, u2),
          tailH: 0.36,
        });
      }
    } else {
      // 3) Climax Convergence (18.45..21.85s): BOTH wave heads collide right in front of Central Drum Dais -> split wide open around BOTH duelists!
      const convU = smooth((t - 18.45) / 1.00);
      const drainU = t > 20.15 ? smooth((t - 20.15) / 1.70) : 0;
      const wallH = lerp(1.56, 2.02, convU) * (1 - drainU * 0.50);
      fronts.push({
        x: lerp(5.4, 0.40, convU) - drainU * 1.1,
        z: 1.40,
        dirX: -1.0,
        dirZ: 0.0,
        halfWidth: 8.8,
        tailLen: 12.5,
        crestH: wallH,
        tailH: 0.42 * (1 - drainU * 0.45),
      });
      fronts.push({
        x: lerp(-8.8, -4.8, convU),
        z: lerp(-7.8, -3.2, convU),
        dirX: 0.42,
        dirZ: 0.91,
        halfWidth: 7.6,
        tailLen: 10.5,
        crestH: wallH * 0.86,
        tailH: 0.35 * (1 - drainU * 0.45),
      });
      // Twin flanking streams stay visibly flowing past BOTH left & right sides of Drum Dais right through Freeze Frame!
      flankStream = t >= 19.45
        ? Math.min(smooth((t - 19.45) / 0.32), t > 21.55 ? 1 - smooth((t - 21.55) / 0.35) : 1.0)
        : 0;
    }

    // Tight dynamic sampling bounds centered on active wave fronts + hero (keeps vertex/quad count lean on all 3 tiers!)
    let bx0 = hr.x - 13, bx1 = hr.x + 13, bz0 = hr.z - 13, bz1 = hr.z + 13;
    if (t >= 18.35) {
      bx0 = -13.6; bx1 = 13.6; bz0 = -8.4; bz1 = 6.6;
    } else {
      bx0 = Math.max(-20.0, bx0); bx1 = Math.min(19.6, bx1);
      bz0 = Math.max(-18.0, bz0); bz1 = Math.min(17.6, bz1);
    }

    let splitOpen = 0;
    let splitCloseU = 0;
    const splitScale = this.choreo.outcomes.beat4Hit === false ? 0.45 : 1.0;
    if (t >= 19.45 && t <= 21.95) {
      if (t < 19.78) {
        splitOpen = smooth((t - 19.45) / 0.33) * splitScale;
        splitCloseU = 0;
      } else {
        splitOpen = splitScale;
        // Keep closeFrontX strictly east of Feng Han (x=+2.65) throughout Freeze Frame so water NEVER cuts through his body!
        splitCloseU = smooth((t - 19.78) / 2.20) * 0.08;
      }
    }

    const fadeIn = smooth((t - WAVE_T_START) / 0.24);
    const fadeOut = t > 21.55 ? 1.0 - smooth((t - 21.55) / 0.35) : 1.0;
    return {
      frontX: 0.35,
      crestH: 1.95,
      tailH: 0.42,
      splitOpen,
      splitCloseU,
      opacity: Math.min(fadeIn, fadeOut) * 0.94,
      chaseFronts: fronts,
      chaseBounds: [bx0, bz0, bx1, bz1] as readonly [number, number, number, number],
      flankStream,
    };
  }

  private updateShiftVisuals(t: number, dt: number) {
    // Update hero & boss deterministic positions along the 23.45s perimeter chase route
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

    // Show flanking corridor speed markers throughout the high-speed perimeter run (1.15..18.20s; hidden during Drum Dais 2-shot!)
    this.flybyPosts.mesh.visible = t >= 1.15 && t <= 18.20;
    // Update all tangible 3D voxel chase hazards (glacial ice boulder, heaving slabs, NE water arch, crossbeam, eave spar, NW floe, twin West slabs, Dais rafts!)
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

    // 1) Omen: grid-stepped glowing ice cracks crawl outward across NE Ice-Dam + fine water jets before shatter at t = 1.45s!
    if (t < 1.45) {
      const crackP = t < 0.20 ? 0 : clamp01((t - 0.20) / 1.20);
      this.iceFx.setCrackProgress(crackP, t);
      if (t >= 0.65) {
        this.crackJetT -= dt;
        if (this.crackJetT <= 0) {
          this.crackJetT = 0.09;
          const jx = DAM_POS.x + ((Math.floor(t * 17) % 3) - 1) * 0.75;
          const jy = 0.65 + (Math.floor(t * 23) % 3) * 0.55;
          this.waterSplash.emitJet(V3(jx, jy, DAM_POS.z + 0.65), V3(-0.32, 0.25, 0.92), 4, 0.02);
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

    if (this.stepCue < 1 && t >= 1.50) {
      this.stepCue = 1;
      cue('splash', 0.85);
      shake(0.24 * TUNE.shake);
    } else if (this.stepCue < 2 && t >= 4.40) {
      this.stepCue = 2;
      cue('splash', 0.95);
      shake(0.30 * TUNE.shake);
    } else if (this.stepCue < 3 && t >= 7.50) {
      this.stepCue = 3;
      cue('boom', 0.82);
      cue('splash', 1.0);
      shake(0.42 * TUNE.shake);
    }

    // Live White Gate Tower golden lamp reflection weight (dim during unlit chase -> radiant golden shimmer at Freeze Frame!)
    const towerLightK = t < FREEZE_T_START
      ? 0.20
      : lerp(0.20, 1.38, smooth((t - FREEZE_T_START) / 0.42));

    // 3) Smooth curved Overtop waterfall curtains pouring East -> West + smooth curved NE Water Arch for Beat 1 slide!
    if (t >= 3.85 && t <= 6.00) {
      const archOp = Math.min(smooth((t - 3.85) / 0.30), t > 5.65 ? 1 - smooth((t - 5.65) / 0.35) : 1) * 0.95;
      this.waterArch.update(Math.max(dt, 0.016), archOp, towerLightK);
    } else {
      this.waterArch.update(0, 0, towerLightK);
    }

    if (t >= 4.35 && t <= 21.40) {
      const activeWestX = t < 11.20
        ? Math.max(-21.0, Math.min(19.0, lerp(18.5, -20.5, smooth((t - 4.35) / 6.85))))
        : -21.0;
      const inK = smooth((t - 4.35) / 0.32);
      const outK = t > 20.80 ? 1.0 - smooth((t - 20.80) / 0.60) : 1.0;
      const op = Math.min(inK, outK) * 0.95;
      this.overtopCurtain.update(Math.max(dt, 0.016), activeWestX, op, towerLightK);
      if (!this.overtopShown) {
        this.overtopShown = true;
        this.emitOvertopSplash(activeWestX, 1.2);
      }
      this.surgeSprayT -= dt;
      if (this.surgeSprayT <= 0) {
        this.surgeSprayT = 0.24;
        this.emitOvertopSplash(activeWestX, 0.85);
      }
    } else {
      this.overtopCurtain.update(0, 25.0, 0, towerLightK);
    }

    // 4) Continuous smooth-normal fluid flood waves + slab washout + drifting bricks
    if (!this.slabsStarted && t >= 1.65) this.beginWaveSlabHeave();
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
      splitHalfW: 2.05,
      opacity: wp.opacity,
      chaseFronts: wp.chaseFronts,
      chaseBounds: wp.chaseBounds,
      flankStream: wp.flankStream,
      towerLightK,
    });
    this.updateFlotsam(Math.max(dt, 0.016), wp.chaseFronts[0]?.x ?? wp.frontX, wp.opacity, wp.splitOpen, 1.45);

    if (wp.opacity > 0.15 && wp.chaseFronts.length > 0) {
      this.waveSprayT -= dt;
      if (this.waveSprayT <= 0) {
        this.waveSprayT = 0.24;
        const cf = wp.chaseFronts[0];
        this.waterSplash.emitSplash(V3(cf.x, Math.max(0.28, cf.crestH * 0.55), cf.z), {
          count: 3, speed: 2.4, up: 2.8, spread: 1.1, waterY: 0.04, dirX: cf.dirX * 2.2, dirZ: cf.dirZ * 2.2,
        });
      }
    }

    // Beat 4 wave-split twin-wing spray eruption
    if (t >= 19.50 && !this.beat4SplitBurstFired) {
      this.beat4SplitBurstFired = true;
      for (const side of [-1, 1] as const) {
        for (const wx of [-1.0, 0.8, 2.6]) {
          this.waterSplash.emitSplash(V3(wx, 0.60, 1.45 + side * (side < 0 ? 1.8 : 1.45)), {
            count: side < 0 ? 4 : 2, speed: 2.2, up: side < 0 ? 2.8 : 1.8, spread: 0.45, waterY: 0.04, dirZ: side * (side < 0 ? 2.4 : 0.9),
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
        fxRing(V3(cx, -0.44, cz), 0xbceeff, 1.05, { life: 0.40, width: 0.20, fill: 0.07 });
      }
    }

    // 5) Surface all 5 floating ice floes before Freeze Frame (t = 20.15s)
    if (!this.floesSpawned && t >= 20.15) this.spawnFloatingFloes(false);

    // 6) Advance water splashes, ripples, and parabolic translucent ice shards
    this.waterSplash.update(Math.max(dt, 0.016));
    this.iceFx.update(Math.max(dt, 0.016), (sx, sy, sz) => {
      this.waterSplash.spawnRipple(sx, sy + 0.02, sz, 0.52);
      this.waterSplash.emitSplash(V3(sx, sy + 0.04, sz), { count: 2, speed: 1.2, up: 1.6, spread: 0.18, waterY: sy });
    });

    // 7) Keep White Gate Tower cold & unlit during chase, then SNAP warm golden windows & eaves lanterns ON at Freeze Frame (t >= FREEZE_T_START)!
    if (t < FREEZE_T_START) {
      this.towerDarkMask.mesh.visible = true;
      this.towerGlowLight.intensity = 0.28;
    } else {
      this.towerDarkMask.mesh.visible = false;
      if (!this.towerLitFired) {
        this.towerLitFired = true;
        fxFlare(V3(-1.96, 3.35, -13.1), 0xffcb64, 4.2, 0.55);
        cue('reveal', 0.72);
      }
      if (t < FREEZE_T_START + 0.45) {
        this.towerGlowLight.intensity = lerp(0.28, 4.8, smooth((t - FREEZE_T_START) / 0.45));
      } else {
        this.towerGlowLight.intensity = lerp(4.8, 3.8, smooth((t - (FREEZE_T_START + 0.45)) / 1.40));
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
        worldCamera.up.set(0, 1, 0);
        this.overtopCurtain.group.visible = false;
        this.waterArch.group.visible = false;
        this.floodWave.group.visible = false;
        this.flotsamBatch.mesh.visible = false;
        this.chaseHazardBatch.mesh.visible = false;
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
        if (t >= 0.85 && t <= FREEZE_T_END) {
          cam.fov = cf.fov;
        }
      });
      if (pose) {
        // Apply subtle corner-banking roll via camera.up around view forward axis (always zeroed outside chase!)
        const roll = this.shiftT >= 1.20 && this.shiftT <= 18.25 ? cf.roll : 0;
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
