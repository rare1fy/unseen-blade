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
import { fxChips, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';

const FLOOD_SPLASH = [0x0f2d42, 0x4ca0c2, 0xe4faff];
const ICE_CHIPS = [0x74b2cc, 0xb6e4f4, 0xecfaff, 0x455662];
const ICE_WARN_COL = 0x62dcff;

const EXTERIOR_P1_Y = -6.2;
const EXTERIOR_L1_Y = -4.2;
const EXTERIOR_L2_Y = -2.1;
const EXTERIOR_CREST_Y = 0.30;
const EXTERIOR_P2_Y = -0.35;

// Drum sits on the NW corner of the Central Drum Dais (c5..11, r8..12 => x in [-10.78..+2.94], z in [-2.94..+6.86])
const DRUM_POS = new THREE.Vector3(-7.8, 0, 0.2);
// Destructible Frozen Sluice Ice-Dam guards the NE spillway mouth (c17..18, r0..1)
const DAM_POS = new THREE.Vector3(14.5, 0, -16.4);

const SHIFT_DUR = 12.0;
const WAVE_Z_START = -17.4;
const WAVE_Z_END = 10.8;
const WAVE_T_START = 2.40;
const WAVE_T_DUR = 6.20;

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

/** Build the pure-voxel North Battlement Overtopping Waterfall Curtain (temporary Step-1 fallback; replaced in Step 2). */
function buildOvertopWaterfall(): THREE.Group {
  const w = new VoxWorld(0.18, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const cx = (m: number) => Math.round(m / 0.18);
  const spans: ReadonlyArray<readonly [number, number]> = [[-19.8, -9.2], [5.2, 18.4]];
  for (const [mx0, mx1] of spans) {
    const x0 = cx(mx0), x1 = cx(mx1);
    bx(x0, 0, -6, x1, 5, 2, 0x10344c);
    bx(x0, 5, -5, x1, 6, 3, 0x3486ac);
    for (let x = x0; x <= x1 - 3; x += 5) {
      const tall = ((x / 5) & 1) ? 8 : 7;
      bx(x, 4, -2, x + 3, tall, 5, 0x8ad8f2);
      bx(x, tall, -1, x + 3, tall + 1, 5, 0xf2fdff, 1);
      bx(x, 0, 3, x + 3, 5, 7, 0x4298be);
      bx(x, 0, 7, x + 3, 3, 11, 0xc2f2ff);
      bx(x + 1, 0, 10, x + 2, 3, 13, 0xf4feff, 1);
    }
  }
  const g = finishVox(w, 1.15, false);
  g.position.set(0, 0.0, -18.2);
  g.visible = false;
  g.name = 'baimenOvertopWaterfall';
  return g;
}

/** Build the Advancing White-Foam Wave Front (temporary Step-1 fallback; replaced in Step 2). */
function buildAdvancingWaveFront(): THREE.Group {
  const w = new VoxWorld(0.18, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const x0 = Math.round(-15.0 / 0.18);
  const x1 = Math.round(18.6 / 0.18);
  bx(x0, 0, -6, x1, 3, 0, 0x10324a);
  bx(x0, 2, -4, x1, 4, 2, 0x2c789a);
  for (let x = x0; x <= x1 - 4; x += 6) {
    const idx = Math.abs(Math.floor(x / 6));
    const h = 4 + (idx % 3);
    const zLead = 2 + (idx % 2) * 2;
    bx(x, 1, -1, x + 4, h, zLead, 0x8cd8f0);
    bx(x, h, 0, x + 4, h + 1, zLead + 1, 0xe8fbff, 1);
    bx(x + 1, 0, zLead, x + 3, 2, zLead + 3, 0xd4f4ff, 1);
  }
  const g = finishVox(w, 1.2, false);
  g.position.set(0, 0.0, WAVE_Z_START);
  g.visible = false;
  g.name = 'baimenWaveFront';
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

/** Partition collapsible `,` rects into slabs ordered East -> West so bricks heave and float away behind the runner! */
function sliceEastToWestSlabs(rects: Rect[]): Array<{ rect: Rect; delay: number; xMid: number }> {
  const out: Array<{ rect: Rect; delay: number; xMid: number }> = [];
  for (const r of rects) {
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dz = (r.z1 - r.z0) / nz;
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / (MAP_CELL * 2.0)));
    const dx = (r.x1 - r.x0) / nx;
    for (let j = 0; j < nz; j++) {
      const z0 = r.z0 + j * dz, z1 = z0 + dz;
      for (let i = 0; i < nx; i++) {
        const x0 = r.x0 + i * dx, x1 = x0 + dx;
        const xMid = (x0 + x1) * 0.5;
        // East (+18.6) washes out first -> West (-15.0) last, matching the East->West chase!
        const frac = clamp01((18.6 - xMid) / (18.6 - (-14.7)));
        const delay = Math.max(0, frac * WAVE_T_DUR - 0.16);
        out.push({ rect: { x0, x1, z0, z1 }, delay, xMid });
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
}

/** Deterministic East -> West hero chase route along z ≈ 1.65 (all stops on real dry tiles or Floe #2!). */
function evalHeroRoute(t: number): RouteSample {
  // 0.00..1.50: Omen — on East Rampart (12.4 -> 10.6), turning West
  if (t < 1.50) {
    const u = smooth(t / 1.50);
    return { x: lerp(12.4, 10.6, u), y: 0, z: 1.55, yaw: -Math.PI * 0.5 };
  }
  // 1.50..2.60: Sprint West along East Rampart (10.6 -> 9.0)
  if (t < 2.60) {
    const u = (t - 1.50) / 1.10;
    return { x: lerp(10.6, 9.0, u), y: 0, z: lerp(1.55, 1.85, u), yaw: -Math.PI * 0.5 };
  }
  // 2.60..3.40: Beat 1 (Dash burst) — low sprint surge across East Rampart to East Channel lip (9.0 -> 7.0)
  if (t < 3.40) {
    const u = smooth((t - 2.60) / 0.80);
    return { x: lerp(9.0, 7.0, u), y: 0, z: 1.90, yaw: -Math.PI * 0.5 };
  }
  // 3.40..4.60: Approach East Channel edge (7.0 -> 6.55) as channel washes out ahead
  if (t < 4.60) {
    const u = (t - 3.40) / 1.20;
    return { x: lerp(7.0, 6.55, u), y: 0, z: 1.96, yaw: -Math.PI * 0.5 };
  }
  // 4.60..5.25: Beat 2 (Jump) — vault onto Floe #2 (4.90, 1.96)
  if (t < 5.25) {
    const u = clamp01((t - 4.60) / 0.65);
    const arcY = Math.sin(u * Math.PI) * 1.10;
    return { x: lerp(6.55, 4.90, u), y: arcY, z: 1.96, yaw: -Math.PI * 0.5 };
  }
  // 5.25..5.65: Absorb dip on Floe #2 then spring off onto Central Drum Dais (4.90 -> 2.40)
  if (t < 5.65) {
    const u = clamp01((t - 5.25) / 0.40);
    const hopY = u > 0.25 ? Math.sin(((u - 0.25) / 0.75) * Math.PI) * 0.62 : -0.18 * (1 - u / 0.25);
    return { x: lerp(4.90, 2.40, smooth(u)), y: Math.max(0, hopY), z: 1.96, yaw: -Math.PI * 0.5 };
  }
  // 5.65..6.60: Run across Central Drum Dais in front of White Gate Tower (2.40 -> -0.20)
  if (t < 6.60) {
    const u = (t - 5.65) / 0.95;
    return { x: lerp(2.40, -0.20, u), y: 0, z: 1.96, yaw: -Math.PI * 0.5 };
  }
  // 6.60..7.65: Beat 3 (Slash) — stride across Dais while sweeping ice needles (-0.20 -> -2.55)
  if (t < 7.65) {
    const u = smooth((t - 6.60) / 1.05);
    return { x: lerp(-0.20, -2.55, u), y: 0, z: lerp(1.96, 2.0, u), yaw: -Math.PI * 0.5 };
  }
  // 7.65..8.80: Plant feet on Central Drum Dais & pivot to face East (+PI/2 - 0.16) for Beat 4
  if (t < 8.80) {
    const u = smooth((t - 7.65) / 0.55);
    const yaw = lerp(-Math.PI * 0.5, Math.PI * 0.5 - 0.16, u);
    return { x: -2.55, y: 0, z: 2.0, yaw };
  }
  // 8.80..9.60: Beat 4 (Hold-Release Wave Split) — crisp half-step lunge east & settle on dry Dais
  if (t < 9.60) {
    const u = smooth((t - 8.80) / 0.32);
    return { x: lerp(-2.55, -2.25, u), y: 0, z: 2.0, yaw: Math.PI * 0.5 - 0.16 };
  }
  // 9.60..12.00: Hero Hold & smooth return to combat (dry Central Drum Dais!)
  return { x: -2.25, y: 0, z: 2.0, yaw: Math.PI * 0.5 - 0.16 };
}

/** Deterministic Feng Han route during the 12s setpiece (ends on dry East edge of Central Drum Dais, ~4.8m from hero!). */
function evalBossRoute(t: number): RouteSample {
  // 0.00..1.65: NE Rampart edge flicking silver needles into the NE Ice-Dam
  if (t < 1.65) {
    return { x: 10.6, y: 0, z: -4.8, yaw: 2.82 };
  }
  // 1.65..4.40: Glides west along north side onto White Gate Tower Podium
  if (t < 4.40) {
    const u = smooth((t - 1.65) / 2.75);
    return { x: lerp(10.6, -4.4, u), y: 0, z: lerp(-4.8, -8.2, u), yaw: lerp(-Math.PI * 0.5, 0.45, u) };
  }
  // 4.40..7.05: Stands on Tower Podium flinging fan of ice needles at Beat 3 (t = 6.60)
  if (t < 7.05) {
    return { x: -4.4, y: 0, z: -8.2, yaw: 0.42 };
  }
  // 7.05..8.80: Rides the massive wave crest from East (+7.0) thrusting blade-first toward Central Drum Dais!
  if (t < 8.80) {
    const u = smooth((t - 7.05) / 1.75);
    const x = lerp(7.0, 2.0, u);
    const z = lerp(-1.2, 0.9, u);
    const y = Math.sin(u * Math.PI) * 0.95 + (1 - u) * 0.45;
    return { x, y, z, yaw: -Math.PI * 0.5 + 0.24 };
  }
  // 8.80..9.55: Repelled by wave-splitting slash -> steps half a pace back onto dry East Central Drum Dais (+2.35, 0.8)
  if (t < 9.55) {
    const u = smooth((t - 8.80) / 0.45);
    return { x: lerp(2.0, 2.45, u), y: 0, z: lerp(0.9, 0.75, u), yaw: -Math.PI * 0.5 + 0.24 };
  }
  // 9.55..12.00: Standoff on dry Central Drum Dais facing Liu Bai (~4.9m apart, both 100% dry!)
  return { x: 2.45, y: 0, z: 0.75, yaw: -Math.PI * 0.5 + 0.24 };
}

export class BaimenSetpiece {
  private group = new THREE.Group();
  private drumGroup: THREE.Group;
  private iceDamGroup: THREE.Group;
  private overtopWall: THREE.Group;
  private waveFront: THREE.Group;
  private towerGlowLight: THREE.PointLight;
  private staticSlabs: THREE.Mesh | null = null;
  private drumSolid: Solid;
  private damSolid: Solid;
  private waveSlabs: Array<{ piece: Piece | null; rect: Rect; sunk: boolean }> = [];
  private floes: IceFloe[] = [];
  private floeBobT = 0;

  // Cinematic camera & QTE harness
  readonly cineShot = new CineShotPlayer();
  readonly qte: SetpieceQteChain | null;
  private qteMode: SetpieceQteMode = null;
  private camHeroAnchor = new THREE.Vector3(14.2, 0, 1.96);
  private camJumpY = 0;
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

  constructor(private host: BaimenHost, playIntro: boolean) {
    this.group.name = 'baimenSetpiece';
    this.qte = host.uiLayer ? new SetpieceQteChain(host.uiLayer) : null;

    this.drumGroup = buildWarDrum();
    this.iceDamGroup = buildFrozenIceDam();
    this.overtopWall = buildOvertopWaterfall();
    this.waveFront = buildAdvancingWaveFront();
    this.towerGlowLight = new THREE.PointLight(0xffb848, 3.8, 16, 1.4);
    this.towerGlowLight.position.set(-2.0, 3.6, -11.4);

    this.group.add(this.drumGroup, this.iceDamGroup, this.overtopWall, this.waveFront, this.towerGlowLight);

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

  /** Build the continuous sideways East -> West tracking camera spline & CineLens timeline (12.0s). */
  private startShiftCineShot() {
    const H = () => this.camHeroAnchor;
    const focusHeroBox = () => {
      const h = H();
      return {
        min: [h.x - 1.8, -0.3, h.z - 2.4] as const,
        max: [h.x + 2.0, 2.7, h.z + 1.4] as const,
        margin: 0.14,
      };
    };
    const focusStandoffBox = () => ({
      min: [-4.4, -0.3, -1.8] as const,
      max: [4.6, 2.8, 3.4] as const,
      margin: 0.16,
    });

    const knots: CineShotKnot[] = [
      // 0.00s: Drop smoothly from combat camera into low south side-tracking position looking North
      {
        t: 0.00,
        base: 'normal',
        look: 'normal',
        fov: 'normal',
        hold: true,
        lens: { aperture: 0.0, bgScale: 0.35, halation: 0.18, grain: 0.10, vignette: 0.12, letterbox: 0.0 },
      },
      // 0.90s: Omen — side-tracking south low cam, hero on East Rampart, NE Ice-Dam & flooded roofs behind her
      {
        t: 0.90,
        base: () => [H().x + 0.35, 1.56, H().z + 4.55],
        look: () => [H().x - 0.30, 1.42, H().z - 2.6],
        fov: 46,
        hold: true,
        lens: { focusBox: focusHeroBox, aperture: 0.40, bgScale: 0.36, halation: 0.26, grain: 0.14, vignette: 0.16, letterbox: 1.0 },
      },
      // 2.60s: Beat 1 (Dash) — side close-up (4.7m), overtopping waterfall curtain & chasing wave right behind her
      {
        t: 2.60,
        base: () => [H().x + 0.40, 1.48, H().z + 4.70],
        look: () => [H().x - 0.15, 1.38, H().z - 2.2],
        fov: 45,
        lens: { focusBox: focusHeroBox, aperture: 0.44, bgScale: 0.38, halation: 0.26, grain: 0.14, vignette: 0.16, letterbox: 1.0 },
      },
      // 4.60s: Beat 2 (Jump) — slightly lower side tracking so water surface & Floe #2 sit in lower third, head stays cleanly in frame at jump peak
      {
        t: 4.60,
        base: () => [H().x + 0.30, 1.38 + this.camJumpY * 0.45, H().z + 5.15],
        look: () => [H().x - 0.35, 1.44 + this.camJumpY * 0.78, H().z - 1.8],
        fov: 47,
        lens: { focusBox: focusHeroBox, aperture: 0.42, bgScale: 0.36, halation: 0.24, grain: 0.14, vignette: 0.16, letterbox: 1.0 },
      },
      // 6.60s: Beat 3 (Slash) — slightly front-3/4 angle, ice needles from left-front, White Gate Tower dead-center behind her
      {
        t: 6.60,
        base: () => [H().x - 1.25, 1.52, H().z + 4.75],
        look: () => [H().x - 0.40, 1.44, H().z - 2.8],
        fov: 46,
        lens: { focusBox: focusHeroBox, aperture: 0.44, bgScale: 0.32, halation: 0.26, grain: 0.14, vignette: 0.16, letterbox: 1.0 },
      },
      // 8.40s: Beat 4 (Hold-Release Wave Split) — lateral pan stops cleanly at Central Drum Dais framing BOTH actors & splitting water wall
      {
        t: 8.40,
        base: [-0.05, 1.56, 7.65],
        look: [-0.15, 1.46, -2.2],
        fov: 47,
        hold: true,
        lens: { focusBox: focusStandoffBox, aperture: 0.42, bgScale: 0.28, halation: 0.28, grain: 0.14, vignette: 0.18, letterbox: 1.0 },
      },
      // 9.85s: Hero Freeze Frame start — both on Drum Dais, all 5 floes up, White Gate Tower warm lanterns ignite!
      {
        t: 9.85,
        base: [-0.05, 1.62, 8.15],
        look: [-0.20, 1.68, -3.4],
        fov: 46,
        hold: true,
        lens: { focusBox: focusStandoffBox, aperture: 0.34, bgScale: 0.18, halation: 0.42, grain: 0.12, vignette: 0.16, letterbox: 1.0 },
      },
      // 11.00s: Freeze Frame gentle slow push-in
      {
        t: 11.00,
        base: [-0.05, 1.56, 7.25],
        look: [-0.20, 1.72, -3.6],
        fov: 45,
        hold: true,
        lens: { focusBox: focusStandoffBox, aperture: 0.32, bgScale: 0.16, halation: 0.44, grain: 0.12, vignette: 0.14, letterbox: 1.0 },
      },
      // 12.00s: Smooth push-back to live Phase-2 combat camera, zero black screen, CineLens zeroed!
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
    this.frozenShiftT = null;
    this.pendingCameraCut = true;

    this.host.hideBossBanner?.();
    this.host.setHeroInv(30);

    // Position Hero & Feng Han on their deterministic Step-1 start anchors
    const h0 = evalHeroRoute(0);
    this.camHeroAnchor.set(h0.x, h0.y, h0.z);
    this.camJumpY = 0;
    this.host.placeHeroSafe(h0.x, h0.z);
    const ha = this.host.heroActor?.();
    if (ha) {
      ha.yaw = h0.yaw;
      ha.root.rotation.y = h0.yaw;
    }
    const b0 = evalBossRoute(0);
    this.placeBossAt(b0.x, b0.y, b0.z, b0.yaw);

    // Hold hero under setpiece choreography control during shift (Step 3 adds full CineActing!)
    this.host.setHeroScriptPose?.(() => {
      const actor = this.host.heroActor?.();
      if (!actor) return;
      const r = evalHeroRoute(this.shiftT);
      actor.body.position.set(0, r.y, 0);
      actor.yaw = r.yaw;
      actor.root.rotation.y = r.yaw;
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
    this.host.hideBossBanner?.();
    this.host.setHeroScriptPose?.(null);

    if (!this.damShattered) this.doShatterDam();
    this.overtopWall.visible = false;
    this.waveFront.visible = false;
    this.setExteriorFloodY(EXTERIOR_P2_Y);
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
    this.host.setHeroInv(0.75);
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
      this.cineShot.syncLensNow();
    } else {
      this.frozenShiftT = null;
    }
  }

  private setExteriorFloodY(y: number) {
    const ext = this.host.root.getObjectByName('baimenExteriorFlood');
    if (ext) ext.position.y = y;
  }

  private doShatterDam() {
    this.damShattered = true;
    this.iceDamGroup.visible = false;
    this.damSolid.on = false;
    this.host.refreshNav();
    cue('iceShatter', 1.0);
    cue('boom', 0.95);
    shake(0.48 * TUNE.shake);
    for (const dx of [-1.2, 0.0, 1.2]) {
      const pt = V3(DAM_POS.x + dx, 1.4, DAM_POS.z);
      this.host.blocks.debris.burst(pt, ICE_CHIPS, {
        n: 14, big: 4, speed: 5.2, up: 4.8, spread: 1.0, size: 0.13, floor: -0.5,
      });
      fxChips(pt, ICE_CHIPS, 10);
    }
    fxRing(V3(DAM_POS.x, 0.18, DAM_POS.z), 0xa8ecff, 3.6, { life: 0.55, width: 0.30, fill: 0.10 });
    fxFlare(V3(DAM_POS.x, 1.5, DAM_POS.z), 0xc8f4ff, 3.2, 0.42);
    fxSmoke(V3(DAM_POS.x, 0.9, DAM_POS.z), 0x8fb4c4, 10, { r: 1.4, spd: 2.6, up: 1.4, s: 0.65, life: 0.9 });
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
    this.waveSlabs = chunks.map(({ rect, delay }) => {
      const p = this.host.blocks.addFloor({
        rect, pit: 'water', thick: 6,
        top: (ix, iz) => (ix % 28 === 0 || iz % 24 === 0) ? 0x52606c : (((Math.floor(ix / 28) + Math.floor(iz / 24)) & 1) ? 0x748390 : 0x6b7a87),
        side: 0x424f5a,
      });
      if (p) {
        this.host.blocks.sink(p, {
          warn: 0.18,
          delay,
          tumble: true,
          quietWarn: true,
          warnCol: ICE_WARN_COL,
          splash: FLOOD_SPLASH,
        });
      }
      return { piece: p, rect, sunk: false };
    });
  }

  private emitOvertopSplash(strength: number) {
    for (const x of [-18.0, -14.2, -10.8, 6.8, 10.6, 14.4, 17.6]) {
      const pt = V3(x + (Math.random() - 0.5) * 0.9, 0.42, -17.6);
      this.host.blocks.debris.burst(pt, FLOOD_SPLASH, {
        n: Math.round(4 * strength), big: 2, speed: 2.8, up: 3.4 * strength, spread: 1.1, size: 0.13, floor: -0.5,
      });
      fxSparks(pt, 0xe0f8ff, 6, 4.4, { life: 0.48 });
    }
  }

  private emitWaveFrontSpray(zPos: number) {
    for (let x = -13.5; x <= 17.5; x += 5.2) {
      const pt = V3(x + (Math.random() - 0.5) * 1.4, 0.35, zPos + 0.4);
      this.host.blocks.debris.burst(pt, FLOOD_SPLASH, {
        n: 3, big: 1, speed: 2.6, up: 3.2, spread: 0.9, size: 0.12, floor: -0.5,
      });
      fxSparks(pt, 0xecfbff, 5, 3.6, { life: 0.38 });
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
        fxRing(V3(fl.x, -0.42, fl.z), 0xc4f2ff, 1.45, { life: 0.52, width: 0.24, fill: 0.08 });
        this.host.blocks.debris.burst(V3(fl.x, -0.22, fl.z), ICE_CHIPS, {
          n: 7, big: 2, speed: 2.2, up: 2.8, spread: 0.7, size: 0.10, floor: -0.55,
        });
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

      // Smooth spring rebound for cinematic landing dip on Floe #2
      if (Math.abs(fl.dipY) > 0.001) {
        fl.dipY *= Math.exp(-dt * 5.2);
      } else {
        fl.dipY = 0;
      }

      const heroOn = !this.shiftActive && hy < 0.35
        && hp.x >= fl.rect.x0 - 0.08 && hp.x <= fl.rect.x1 + 0.08
        && hp.z >= fl.rect.z0 - 0.08 && hp.z <= fl.rect.z1 + 0.08;

      if (fl.state === 'ready') {
        const bob = Math.sin(bobStep * 2.2 + fl.phase) * 0.025;
        fl.mesh.position.set(fl.x, 0.02 + bob + fl.dipY, fl.z);
        fl.mesh.rotation.set(0, 0, 0);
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

  /** Discrete 3-step exterior floodwater elevation stretched across the 12s setpiece (swallowing roofs tier by tier!). */
  private evalExteriorFloodY(t: number): number {
    if (t < 1.65) return EXTERIOR_P1_Y;
    // Step 1: 1.65..2.55 rise, 2.55..3.35 PAUSE
    if (t < 2.55) return lerp(EXTERIOR_P1_Y, EXTERIOR_L1_Y, smooth((t - 1.65) / 0.90));
    if (t < 3.35) return EXTERIOR_L1_Y;
    // Step 2: 3.35..4.35 rise, 4.35..5.20 PAUSE
    if (t < 4.35) return lerp(EXTERIOR_L1_Y, EXTERIOR_L2_Y, smooth((t - 3.35) / 1.00));
    if (t < 5.20) return EXTERIOR_L2_Y;
    // Step 3: 5.20..6.35 rise to crest OVER north battlements, hold through climax until 9.35, then settle to -0.35m!
    if (t < 6.35) return lerp(EXTERIOR_L2_Y, EXTERIOR_CREST_Y, smooth((t - 5.20) / 1.15));
    if (t < 9.35) return EXTERIOR_CREST_Y;
    if (t < 10.10) return lerp(EXTERIOR_CREST_Y, EXTERIOR_P2_Y, smooth((t - 9.35) / 0.75));
    return EXTERIOR_P2_Y;
  }

  private updateShiftVisuals(t: number, dt: number) {
    // Update hero & boss deterministic positions along the chase route
    const hr = evalHeroRoute(t);
    this.camHeroAnchor.set(hr.x, 0, hr.z);
    this.camJumpY = hr.y;
    this.host.placeHeroSafe(hr.x, hr.z);
    const ha = this.host.heroActor?.();
    if (ha) {
      ha.body.position.set(0, hr.y, 0);
      ha.yaw = hr.yaw;
      ha.root.rotation.y = hr.yaw;
    }

    const br = evalBossRoute(t);
    this.placeBossAt(br.x, br.y, br.z, br.yaw);

    // 1) Shatter NE Ice-Dam at t = 1.65s
    if (!this.damShattered && t >= 1.65) this.doShatterDam();

    // 2) Exterior 3-step flood rise
    this.setExteriorFloodY(this.evalExteriorFloodY(t));

    if (this.stepCue < 1 && t >= 1.70) {
      this.stepCue = 1;
      cue('splash', 0.85);
      shake(0.24 * TUNE.shake);
    } else if (this.stepCue < 2 && t >= 3.40) {
      this.stepCue = 2;
      cue('splash', 0.95);
      shake(0.30 * TUNE.shake);
    } else if (this.stepCue < 3 && t >= 5.25) {
      this.stepCue = 3;
      cue('boom', 0.82);
      cue('splash', 1.0);
      shake(0.42 * TUNE.shake);
    }

    // 3) Overtop waterfall curtain (Step 1 fallback; upgraded to continuous East->West sheets in Step 2)
    if (t >= 2.15 && t <= 9.55) {
      if (!this.overtopShown) {
        this.overtopShown = true;
        this.overtopWall.visible = true;
        this.emitOvertopSplash(1.25);
      }
      const inK = Math.min(1, (t - 2.15) / 0.28);
      const outK = Math.min(1, (9.55 - t) / 0.45);
      const stepPulse = 0.94 + 0.12 * (Math.floor(t * 10) % 2);
      this.overtopWall.scale.set(1, Math.max(0.05, Math.min(inK, outK) * stepPulse), 1);
      this.surgeSprayT -= dt;
      if (this.surgeSprayT <= 0) {
        this.surgeSprayT = 0.24;
        this.emitOvertopSplash(0.85);
      }
    } else if (this.overtopWall.visible) {
      this.overtopWall.visible = false;
    }

    // 4) Slab heave & wave front
    if (!this.slabsStarted && t >= WAVE_T_START - 0.15) this.beginWaveSlabHeave();
    if (t >= WAVE_T_START && t <= WAVE_T_START + WAVE_T_DUR + 0.25) {
      const wu = clamp01((t - WAVE_T_START) / WAVE_T_DUR);
      const zWave = lerp(WAVE_Z_START, WAVE_Z_END, wu);
      this.waveFront.visible = true;
      const bob = (Math.floor(t * 12) % 2) * 0.08;
      const fadeOut = wu > 0.90 ? Math.max(0.1, (1 - wu) / 0.10) : 1.0;
      this.waveFront.position.set(0, bob, zWave);
      this.waveFront.scale.set(1, fadeOut, 1);
      this.waveSprayT -= dt;
      if (this.waveSprayT <= 0 && wu < 0.92) {
        this.waveSprayT = 0.20;
        this.emitWaveFrontSpray(zWave);
      }
    } else if (this.waveFront.visible) {
      this.waveFront.visible = false;
    }

    for (const ws of this.waveSlabs) {
      if (!ws.sunk && ws.piece && ws.piece.state === 'going') {
        ws.sunk = true;
        const cx = (ws.rect.x0 + ws.rect.x1) * 0.5, cz = (ws.rect.z0 + ws.rect.z1) * 0.5;
        fxRing(V3(cx, -0.44, cz), 0xbceeff, 1.10, { life: 0.42, width: 0.22, fill: 0.08 });
        fxSparks(V3(cx, -0.10, cz), 0xe4f8ff, 6, 4.0, { life: 0.42 });
      }
    }

    // 5) Surface Floe #2 in time for Beat 2 Jump (t = 4.35s) and dip it when she lands at t = 5.20s!
    if (!this.floe2EarlySpawned && t >= 4.25) this.spawnFloe2Early();
    if (t >= 5.18 && t <= 5.42 && this.floes[2]) {
      this.floes[2].dipY = -0.22 * Math.sin(((t - 5.18) / 0.24) * Math.PI);
    }

    // 6) Surface all 5 floating ice floes as the flood settles before Freeze Frame (t = 9.45s)
    if (!this.floesSpawned && t >= 9.45) this.spawnFloatingFloes(false);

    // 7) Dim White Gate Tower light during chase, ignite warm golden glow at Freeze Frame (t >= 9.85s)!
    if (t < 9.75) {
      this.towerGlowLight.intensity = 0.45;
    } else if (t < 10.20) {
      this.towerGlowLight.intensity = lerp(0.45, 4.4, smooth((t - 9.75) / 0.45));
    } else {
      this.towerGlowLight.intensity = lerp(4.4, 3.8, smooth((t - 10.20) / 1.80));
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
        this.overtopWall.visible = false;
        this.waveFront.visible = false;
        this.towerGlowLight.intensity = 3.8;
        this.setExteriorFloodY(EXTERIOR_P2_Y);
        const coll = this.host.sp.fixed?.collapsible ?? [];
        for (const r of coll) this.host.grid.setPit(r, 'water');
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
        this.host.setHeroInv(0.75);
      }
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
      return this.cineShot.camPose(normal);
    }

    return null;
  }

  private measureActorScreenPct(a: BattleActor | null | undefined) {
    if (!a) return null;
    a.root.updateMatrixWorld(true);
    worldCamera.updateMatrixWorld(true);
    const b = a.bones;
    const pts: THREE.Vector3[] = [];
    const headBone = b.hat ?? b.head;
    let headNdcY = -2;
    if (headBone) {
      const p = new THREE.Vector3();
      headBone.getWorldPosition(p);
      p.y += b.hat ? 0.22 : 0.28;
      pts.push(p);
      headNdcY = p.clone().project(worldCamera).y;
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
      headNdcY = pts[0].clone().project(worldCamera).y;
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
    const toPct = (ndcY: number) => +(((ndcY + 1) * 0.5) * 100).toFixed(1);
    return {
      pct: +pct.toFixed(1),
      headPct: anyFront ? toPct(headNdcY) : 0,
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
    if (ha && ba) {
      ha.root.updateMatrixWorld(true);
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
      exteriorFloodY: ext ? +ext.position.y.toFixed(2) : null,
      heroScreenPct: heroBox?.pct ?? 0,
      heroHeadPct: heroBox?.headPct ?? 0,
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
    this.qte?.dispose();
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
