// 下邳白门楼 · 封寒（baimen / xp_gate）首领场动态演出与三级涨水系统（V2 返工精修）：
//   1. 四档明暗拉开：墙顶中等冷灰湿砖、深墨蓝冬洪水（带横向亮纹）、亮青白浮冰、北正中真正白灰墙黑瓦重檐白门楼（暖窗 + 檐下灯，战斗镜头看清台基与一层）。
//   2. 进场亮相镜头（约 2.25 秒，可跳过）：压低仰角（微俯），白门楼与淹城占满上半画面、天空只露窄条（自然避开阴天弧云），主角全身落于下三分之一。
//   3. 二阶段「破闸三级涨水」（约 4.20 秒，可跳过、主角无敌、结束保安全站位）：
//      - 镜头压低朝北，同时框住白门楼、北面垛口与墙外半淹民居；
//      - 东北冰闸炸碎 → 墙外洪水三级顿升（-6.2 → -4.2 → -2.1 → +0.30 m，每级停顿，墙外屋顶一截截被吞掉）；
//      - 第三级漫过北面垛口：一整排纯体素水帘翻越垛口泻进墙顶；
//      - 一排亮青白沫方块组成的水头顺着墙顶从北往南平推，冰蓝预警框紧贴水头前方亮起，水头推到哪里哪里的砖板才被顶起翻滚漂走；
//      - 回到战斗镜头定格半拍：深墨蓝洪水灌满约四成低洼区、五块青白浮冰浮起连接形状各异的干地高台、白门楼窗灯与檐下灯温暖点亮！
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { XP } from '../asm/xiapi/xp_kit';
import type { Rect } from '../asm/types';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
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

const WAVE_Z_START = -17.4;
const WAVE_Z_END   =  10.8;
const WAVE_T_START = 1.78;
const WAVE_T_DUR   = 1.12;

export interface BaimenHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  heroY: () => number;
  placeHeroSafe: (x: number, z: number) => void;
  splashHeroToBank: (bankX: number, bankZ: number) => void;
  ensureFoesDry: () => void;
  bossPos: () => THREE.Vector3 | null;
  setHeroInv: (s: number) => void;
}

export interface BaimenCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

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
}

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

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

/** Build the pure-voxel North Battlement Overtopping Waterfall Curtain (一整排水从北垛口泻进墙顶, 1 draw call!). */
function buildOvertopWaterfall(): THREE.Group {
  const w = new VoxWorld(0.18, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const cx = (m: number) => Math.round(m / 0.18);
  // Span BOTH open north battlement spillways: NE spillway (+5.2..+18.4) and NW spillway (-19.8..-9.2)!
  const spans: ReadonlyArray<readonly [number, number]> = [[-19.8, -9.2], [5.2, 18.4]];
  for (const [mx0, mx1] of spans) {
    const x0 = cx(mx0), x1 = cx(mx1);
    // Swollen dark ink-blue water wall lip cresting HIGH over the merlons (y = 0..7 => 0..1.26m)
    bx(x0, 0, -6, x1, 5, 2, 0x10344c);
    bx(x0, 5, -5, x1, 6, 3, 0x3486ac);
    // Frothy bright white-cyan cascading water tongues pouring over every embrasure onto the city wall top!
    for (let x = x0; x <= x1 - 3; x += 5) {
      const tall = ((x / 5) & 1) ? 8 : 7;
      bx(x, 4, -2, x + 3, tall, 5, 0x8ad8f2);
      bx(x, tall, -1, x + 3, tall + 1, 5, 0xf2fdff, 1);
      // Bold downward waterfall sheet plunging onto the city-wall floor (z = +3..+11)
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

/** Build the Advancing North-to-South White-Foam Wave Front (一排亮的白沫方块水头, 1 draw call!). */
function buildAdvancingWaveFront(): THREE.Group {
  const w = new VoxWorld(0.18, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const x0 = Math.round(-15.0 / 0.18);
  const x1 = Math.round( 18.6 / 0.18);
  // Deep ink-blue surging wave body trailing behind the foam line
  bx(x0, 0, -6, x1, 3, 0, 0x10324a);
  bx(x0, 2, -4, x1, 4, 2, 0x2c789a);
  // Bold row of stepped frothy white-cyan foam blocks surging forward along the wave crest!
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
  // Slightly cooler/subtly darker wet stone matching xp_gate.ts brighter cool-grey deck cleanly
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

/** Partition collapsible `,` rects into chunky 2×1 cell slabs synchronized strictly North -> South with the advancing white-foam wave front! */
function sliceNorthToSouthSlabs(rects: Rect[]): Array<{ rect: Rect; delay: number; zMid: number }> {
  const out: Array<{ rect: Rect; delay: number; zMid: number }> = [];
  for (const r of rects) {
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dz = (r.z1 - r.z0) / nz;
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / (MAP_CELL * 2.0)));
    const dx = (r.x1 - r.x0) / nx;
    for (let j = 0; j < nz; j++) {
      const z0 = r.z0 + j * dz, z1 = z0 + dz;
      const zMid = (z0 + z1) * 0.5;
      // Time when advancing wave front reaches zMid, minus 0.18s ice-blue warning beat right ahead of the foam!
      const frac = Math.max(0, Math.min(1, (zMid - WAVE_Z_START) / (WAVE_Z_END - WAVE_Z_START)));
      const delay = Math.max(0, frac * WAVE_T_DUR - 0.16);
      for (let i = 0; i < nx; i++) {
        const x0 = r.x0 + i * dx, x1 = x0 + dx;
        out.push({ rect: { x0, x1, z0, z1 }, delay, zMid });
      }
    }
  }
  return out;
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

  // Intro camera state (~2.25s lowered-pitch reveal: White Gate Tower + Flooded City fill upper half, sky only a thin strip!)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.25;

  // Phase 2 three-step rising-flood shift state (~4.20s)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = 4.20;
  private damShattered = false;
  private slabsStarted = false;
  private stepCue = 0;
  private overtopShown = false;
  private floesSpawned = false;
  private surgeSprayT = 0;
  private waveSprayT = 0;

  constructor(private host: BaimenHost, playIntro: boolean) {
    this.group.name = 'baimenSetpiece';

    this.drumGroup = buildWarDrum();
    this.iceDamGroup = buildFrozenIceDam();
    this.overtopWall = buildOvertopWaterfall();
    this.waveFront = buildAdvancingWaveFront();
    // Warm golden glow illuminating the bright white-lime White Gate Tower 1st floor & hanging eaves lanterns!
    this.towerGlowLight = new THREE.PointLight(0xffb848, 3.8, 16, 1.4);
    this.towerGlowLight.position.set(-2.0, 3.6, -11.4);

    this.group.add(this.drumGroup, this.iceDamGroup, this.overtopWall, this.waveFront, this.towerGlowLight);

    // Phase-1 static cool wet-brick cover slabs over all `,` floodable areas (1 draw call!)
    const coll = host.sp.fixed?.collapsible ?? [];
    this.staticSlabs = buildStaticSlabsMesh(coll);
    if (this.staticSlabs) this.group.add(this.staticSlabs);

    // Prepare 5 bright cyan-white floating drift-ice crossings connecting EVERY distinct dry stone island cleanly!
    const floeSpecs: ReadonlyArray<readonly [number, number, number, number, boolean, boolean]> = [
      // [floeX, floeZ, safeDryBankX, safeDryBankZ, alongZ, singleTile]
      [ -3.92,  -4.90,  -3.92,  -1.4, true,  false ], // 0: North Flood Sea -> Drum Dais <-> Tower Podium (r6..7, c8)
      [-12.74,   1.96, -16.80,   1.96, false, false ], // 1: West Channel -> West Rampart <-> Drum Dais (c3..4, r10)
      [  4.90,   1.96,  10.80,   1.96, false, false ], // 2: East Channel -> Drum Dais <-> East Rampart (c12..13, r10)
      [ -1.96,   7.84,  -1.96,  11.60, true,  true  ], // 3: South 1-tile Channel -> Drum Dais <-> South Apron (r13, c9)
      [-12.74,  -9.80,  -7.80,  -9.80, false, false ], // 4: NW Podium Channel -> West Rampart <-> Tower Podium (c3..4, r4)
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

  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.damShattered = false;
    this.slabsStarted = false;
    this.stepCue = 0;
    this.overtopShown = false;
    this.floesSpawned = false;
    this.surgeSprayT = 0;
    this.waveSprayT = 0;
    this.host.setHeroInv(25);
    cue('snowWind', 0.95);
    cue('roar', 0.85);
    shake(0.30 * TUNE.shake);
  }

  skipShift() {
    if (!this.shiftActive) return;
    if (!this.damShattered) this.doShatterDam();
    this.overtopWall.visible = false;
    this.waveFront.visible = false;
    this.setExteriorFloodY(EXTERIOR_P2_Y);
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
    this.ensureHeroSafe();
    this.host.ensureFoesDry();
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroInv(0.75);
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

  /** Replace static cover mesh with thick wet-brick slabs synchronized North -> South with the advancing white-foam wave front! */
  private beginWaveSlabHeave() {
    this.slabsStarted = true;
    if (this.staticSlabs) {
      this.staticSlabs.parent?.remove(this.staticSlabs);
      this.staticSlabs.geometry.dispose();
      this.staticSlabs = null;
    }
    const coll = this.host.sp.fixed?.collapsible ?? [];
    const chunks = sliceNorthToSouthSlabs(coll);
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
    // Chunky pale cyan-white voxel waterfall splashes pouring right over BOTH open north battlement spillways!
    for (const x of [-18.0, -14.2, -10.8, 6.8, 10.6, 14.4, 17.6]) {
      const pt = V3(x + (Math.random() - 0.5) * 0.9, 0.42, -17.6);
      this.host.blocks.debris.burst(pt, FLOOD_SPLASH, {
        n: Math.round(5 * strength), big: 2, speed: 2.8, up: 3.4 * strength, spread: 1.1, size: 0.13, floor: -0.5,
      });
      fxSparks(pt, 0xe0f8ff, 8, 4.4, { life: 0.48 });
    }
  }

  private emitWaveFrontSpray(zPos: number) {
    for (let x = -13.5; x <= 17.5; x += 5.2) {
      const pt = V3(x + (Math.random() - 0.5) * 1.4, 0.35, zPos + 0.4);
      this.host.blocks.debris.burst(pt, FLOOD_SPLASH, {
        n: 4, big: 2, speed: 2.6, up: 3.2, spread: 0.9, size: 0.12, floor: -0.5,
      });
      fxSparks(pt, 0xecfbff, 6, 3.6, { life: 0.38 });
    }
  }

  private spawnFloatingFloes(instant: boolean) {
    if (this.floesSpawned) return;
    this.floesSpawned = true;
    for (const fl of this.floes) {
      fl.mesh.visible = true;
      fl.state = instant ? 'ready' : 'rising';
      fl.t = 0;
      fl.mesh.position.set(fl.x, instant ? 0.02 : -0.95, fl.z);
      this.host.grid.set(fl.rect, FLOOR);
      if (!instant) {
        fxRing(V3(fl.x, -0.42, fl.z), 0xc4f2ff, 1.45, { life: 0.52, width: 0.24, fill: 0.08 });
        this.host.blocks.debris.burst(V3(fl.x, -0.22, fl.z), ICE_CHIPS, {
          n: 7, big: 2, speed: 2.2, up: 2.8, spread: 0.7, size: 0.10, floor: -0.55,
        });
      }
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
      [-2.0,  2.0], // Central Drum Dais center
      [ 1.0,  2.0], // Central Drum Dais east
      [ 0.0, 12.2], // South Apron
      [-2.0, -9.8], // White Gate Tower Podium
      [12.0,  2.0], // East Rampart
      [-17.5, 2.0], // West Rampart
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
        fl.mesh.position.set(fl.x, -0.95 + 0.97 * p, fl.z);
        fl.mesh.rotation.set(0, 0, 0);
        if (fl.t >= 0.45) { fl.state = 'ready'; fl.t = 0; }
        continue;
      }

      const heroOn = !this.shiftActive && hy < 0.35
        && hp.x >= fl.rect.x0 - 0.08 && hp.x <= fl.rect.x1 + 0.08
        && hp.z >= fl.rect.z0 - 0.08 && hp.z <= fl.rect.z1 + 0.08;

      if (fl.state === 'ready') {
        const bob = Math.sin(bobStep * 2.2 + fl.phase) * 0.025;
        fl.mesh.position.set(fl.x, 0.02 + bob, fl.z);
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

  /** Compute discrete 3-step exterior floodwater elevation (三级，每级一顿) so roofs visibly sink tier by tier! */
  private evalExteriorFloodY(t: number): number {
    if (t < 0.46) return EXTERIOR_P1_Y;
    // Step 1: 0.46..0.72 rise, 0.72..0.88 PAUSE
    if (t < 0.72) return EXTERIOR_P1_Y + (EXTERIOR_L1_Y - EXTERIOR_P1_Y) * smooth((t - 0.46) / 0.26);
    if (t < 0.88) return EXTERIOR_L1_Y;
    // Step 2: 0.88..1.16 rise, 1.16..1.32 PAUSE
    if (t < 1.16) return EXTERIOR_L1_Y + (EXTERIOR_L2_Y - EXTERIOR_L1_Y) * smooth((t - 0.88) / 0.28);
    if (t < 1.32) return EXTERIOR_L2_Y;
    // Step 3: 1.32..1.62 rise to crest OVER north battlements, hold until 2.55, then settle to -0.35m!
    if (t < 1.62) return EXTERIOR_L2_Y + (EXTERIOR_CREST_Y - EXTERIOR_L2_Y) * smooth((t - 1.32) / 0.30);
    if (t < 2.55) return EXTERIOR_CREST_Y;
    if (t < 2.95) return EXTERIOR_CREST_Y + (EXTERIOR_P2_Y - EXTERIOR_CREST_Y) * smooth((t - 2.55) / 0.40);
    return EXTERIOR_P2_Y;
  }

  update(dt: number, skipPressed: boolean) {
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    if (this.shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(25);
      if (skipPressed && this.shiftT > 0.45) {
        this.skipShift();
        return;
      }

      if (!this.damShattered && this.shiftT >= 0.40) this.doShatterDam();

      // 1) Three discrete stepped exterior flood surges with crisp pauses (swallowing exterior roofs step by step!)
      const extY = this.evalExteriorFloodY(this.shiftT);
      this.setExteriorFloodY(extY);

      if (this.stepCue < 1 && this.shiftT >= 0.48) {
        this.stepCue = 1;
        cue('splash', 0.85);
        shake(0.24 * TUNE.shake);
      } else if (this.stepCue < 2 && this.shiftT >= 0.90) {
        this.stepCue = 2;
        cue('splash', 0.95);
        shake(0.30 * TUNE.shake);
      } else if (this.stepCue < 3 && this.shiftT >= 1.34) {
        this.stepCue = 3;
        cue('boom', 0.82);
        cue('splash', 1.0);
        shake(0.42 * TUNE.shake);
      }

      // 2) Step 3 overtops North Battlements: whole row of voxel waterfall pours over the merlons onto the city wall!
      if (this.shiftT >= 1.48 && this.shiftT <= 2.92) {
        if (!this.overtopShown) {
          this.overtopShown = true;
          this.overtopWall.visible = true;
          this.emitOvertopSplash(1.45);
        }
        const inK = Math.min(1, (this.shiftT - 1.48) / 0.14);
        const outK = Math.min(1, (2.92 - this.shiftT) / 0.26);
        const stepPulse = 0.94 + 0.12 * (Math.floor(this.shiftT * 10) % 2);
        this.overtopWall.scale.set(1, Math.max(0.05, Math.min(inK, outK) * stepPulse), 1);
        this.surgeSprayT -= dt;
        if (this.surgeSprayT <= 0) {
          this.surgeSprayT = 0.18;
          this.emitOvertopSplash(0.95);
        }
      } else if (this.overtopWall.visible) {
        this.overtopWall.visible = false;
      }

      // 3) Bright white-foam wave front surges North -> South across the city wall top, lifting & tumbling bricks right as it hits!
      if (!this.slabsStarted && this.shiftT >= WAVE_T_START - 0.14) this.beginWaveSlabHeave();
      if (this.shiftT >= WAVE_T_START && this.shiftT <= WAVE_T_START + WAVE_T_DUR + 0.12) {
        const wu = Math.max(0, Math.min(1, (this.shiftT - WAVE_T_START) / WAVE_T_DUR));
        const zWave = WAVE_Z_START + (WAVE_Z_END - WAVE_Z_START) * wu;
        this.waveFront.visible = true;
        const bob = (Math.floor(this.shiftT * 12) % 2) * 0.10;
        const fadeOut = wu > 0.88 ? Math.max(0.1, (1 - wu) / 0.12) : 1.0;
        this.waveFront.position.set(0, bob, zWave);
        this.waveFront.scale.set(1, fadeOut, 1);
        this.waveSprayT -= dt;
        if (this.waveSprayT <= 0 && wu < 0.92) {
          this.waveSprayT = 0.14;
          this.emitWaveFrontSpray(zWave);
        }
      } else if (this.waveFront.visible) {
        this.waveFront.visible = false;
      }

      // Emit crisp cyan-white splashes as each brick slab is heaved up & washed away!
      for (const ws of this.waveSlabs) {
        if (!ws.sunk && ws.piece && ws.piece.state === 'going') {
          ws.sunk = true;
          const cx = (ws.rect.x0 + ws.rect.x1) * 0.5, cz = (ws.rect.z0 + ws.rect.z1) * 0.5;
          fxRing(V3(cx, -0.44, cz), 0xbceeff, 1.10, { life: 0.42, width: 0.22, fill: 0.08 });
          fxSparks(V3(cx, -0.10, cz), 0xe4f8ff, 8, 4.0, { life: 0.42 });
        }
      }

      // 4) Surface all 5 bright cyan-white floating ice floes as the wave completes so the combat-camera payoff hold shows EVERYTHING!
      if (!this.floesSpawned && this.shiftT >= 2.86) this.spawnFloatingFloes(false);

      if (this.shiftT >= this.shiftDur) {
        this.overtopWall.visible = false;
        this.waveFront.visible = false;
        const coll = this.host.sp.fixed?.collapsible ?? [];
        for (const r of coll) this.host.grid.setPit(r, 'water');
        for (const fl of this.floes) {
          if (fl.state === 'rising' || fl.state === 'ready') this.host.grid.set(fl.rect, FLOOR);
        }
        this.host.refreshNav();
        this.ensureHeroSafe();
        this.host.ensureFoesDry();
        this.shiftActive = false;
        this.shifted = true;
        this.host.setHeroInv(0.75);
      }
    }

    if (this.floesSpawned) this.updateFloes(dt);
  }

  /**
   * Camera choreography:
   * - Intro: lowered pitch (slight downward angle!) so White Gate Tower & flooded city fill upper half & only a thin strip of sky shows (no dome cloud rings!), hero full-body in lower third.
   * - Shift: LOW camera looking NORTH over battlements & exterior city for 3-step flood rise + overtop waterfall -> tracks North-to-South white-foam wave front -> returns to NORMAL combat cam and pauses half a beat on the flooded arena + gleaming ice floes + glowing White Gate Tower!
   */
  camPose(normal: BaimenCam): BaimenCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      // Downward-pitched over-the-shoulder reveal (-12° pitch!): hero full-body in lower third, bright white 3-storey White Gate Tower + flooded city fill upper half, sky ONLY a thin strip (hides overcast arc clouds cleanly!)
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
      // Phase A (0.42..1.80s): LOW north-looking camera placed cleanly south/above hero's combat zone so hero NEVER clips the lens, framing White Gate Tower + NE Ice-Dam + North Battlements + Exterior Flooded City rising in 3 steps + Overtopping Waterfall!
      const lowBase = V3(3.8, 6.2, 16.4);
      const lowLook = V3(1.2, -1.8, -32.0);
      const lowFov = 52;
      // Phase B (1.80..2.90s): Rising sweep tracking the bright white-foam wave front surging North -> South and heaving bricks!
      const sweepBase = V3(1.4, 12.6, 17.8);
      const sweepLook = V3(-1.0, -0.8, -4.5);
      const sweepFov = 52;

      if (this.shiftT < 0.42) {
        const p = smooth(this.shiftT / 0.42);
        return {
          base: normal.base.clone().lerp(lowBase, p),
          look: normal.look.clone().lerp(lowLook, p),
          fov: normal.fov + (lowFov - normal.fov) * p,
        };
      }
      if (this.shiftT < 1.80) {
        const k = smooth((this.shiftT - 0.42) / (1.80 - 0.42));
        return {
          base: lowBase.clone().lerp(V3(3.0, 6.8, 16.8), k),
          look: lowLook.clone().lerp(V3(0.8, -1.4, -26.0), k),
          fov: lowFov,
        };
      }
      if (this.shiftT < 2.86) {
        const k = smooth((this.shiftT - 1.80) / (2.86 - 1.80));
        return {
          base: V3(3.0, 6.8, 16.8).lerp(sweepBase, k),
          look: V3(0.8, -1.4, -26.0).lerp(sweepLook, k),
          fov: lowFov + (sweepFov - lowFov) * k,
        };
      }
      if (this.shiftT < 3.45) {
        const p = smooth((this.shiftT - 2.86) / (3.45 - 2.86));
        return {
          base: sweepBase.clone().lerp(normal.base, p),
          look: sweepLook.clone().lerp(normal.look, p),
          fov: sweepFov + (normal.fov - sweepFov) * p,
        };
      }
      // Crisp half-beat payoff hold (3.45s -> 4.20s) right on the combat camera: flooded wall + 5 gleaming ice floes + glowing White Gate Tower!
      return {
        base: normal.base.clone(),
        look: normal.look.clone(),
        fov: normal.fov,
      };
    }

    return null;
  }

  state() {
    const ext = this.host.root.getObjectByName('baimenExteriorFlood');
    return {
      introActive: this.introActive,
      introT: +this.introT.toFixed(2),
      shiftActive: this.shiftActive,
      shifted: this.shifted,
      shiftT: +this.shiftT.toFixed(2),
      exteriorFloodY: ext ? +ext.position.y.toFixed(2) : null,
      floes: this.floes.map(f => ({ id: f.id, state: f.state, x: f.x, z: f.z, t: +f.t.toFixed(2) })),
    };
  }

  dispose() {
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
