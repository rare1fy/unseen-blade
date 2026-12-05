// 第四关 · 乌林楼船 · 周默（wl_flagship / wl_tower）首领场动态演出与双船火烧沉江系统：
//   1. 一阶段（大楼船全甲板 + 隔江连环船阵）：
//      玩家与周默在主楼船全长甲板（前半截 `,` + 后半截 `.`）交锋；右舷隔着一道朱漆盾墙可望见铁索紧锁的东侧僚舰，
//      西侧立着七米多高的楼船望楼与主桅硬帆，越过低舷栏往下看是黑蓝江水、碎方块火光倒影与一直排到天边的赤壁连环战船阵（远处数艘已燃起真像素火 Blaze）。
//   2. 进场亮相镜头（约 2.35 秒，0.25 秒后可跳过）：
//      自船尾低机位向船头推进，刘白全身稳落画面下三分之一，中上景一次收尽整条楼船、西侧主桅望楼、东侧连环僚舰与远处起火的赤壁船阵，随后平滑升回 35° 战斗视角。
//   3. 二阶段「火烧断船 · 跃舰死战」（约 3.85 秒，0.45 秒后可跳过、主角无敌、结束保安全站位）：
//      周默 65% 血转阶段时镜头拉开 → 十四支燃火箭矢自西北火船群抛射落向船头，引燃真像素火 Blaze →
//      火势沿甲板缝自船头向船尾分 6 波逐排烧红、掀翻、坠入两米多深的黑蓝江水（blocks.sink），露出水下焦黑断龙骨与断口火线 →
//      西侧七米高主桅望楼底座起火，整根向东砸倒横卧后半截甲板成为新掩体（blocks.topple）→
//      两船之间铁索迸火绷紧、右舷木墙炸开碎入江中，厚重木跳板轰然砸下搭通东侧僚舰 →
//      停半拍定格后切回战斗：周默退守东侧僚舰，玩家在半截烧断的楼船与东侧僚舰之间隔江跳跃或踏跳板死战！
import * as THREE from 'three';
import { V3 } from '../engine/world';
import { VoxWorld } from '../look/voxkit';
import { MAP_CELL } from '../asm/roomMaps';
import { FloorGrid, FLOOR, type ShapePlan } from '../asm/roomShape';
import { WL } from '../asm/wulin/wl_kit';
import { FLAGSHIP_WATER_Y, FLAGSHIP_VISTA_FIRES, FLAGSHIP_VISTA_SMOKES, flagshipLayout } from '../asm/wulin/wl_flagship_vista';
import { Blaze } from './title';
import type { Rect } from '../asm/types';
import type { Blocks, Piece } from './blocks';
import type { Solids, Solid } from './solids';
import { fxChips, fxEmbers, fxFlare, fxRing, fxSmoke, fxSparks } from '../fx/fx';
import { shake } from '../engine/clock';
import { cue } from '../../audio/cues';
import { TUNE } from './tune';
import { effectLimit } from '../look/quality';

const FIRE_SPLASH = [0xff8c24, 0xffc848, 0x22384c, 0x1a1616];
const WOOD_CHIPS = [WL.woodD, WL.red, WL.char, WL.tar, 0xff9428];

type Layout = ReturnType<typeof flagshipLayout>;

export interface FlagshipHost {
  root: THREE.Object3D;
  sp: ShapePlan;
  grid: FloorGrid;
  solids: Solids;
  blocks: Blocks;
  refreshNav: () => void;
  heroPos: () => THREE.Vector3;
  placeHeroSafe: (x: number, z: number) => void;
  ensureFoesDry: () => void;
  bossPos: () => THREE.Vector3 | null;
  setHeroInv: (s: number) => void;
}

export interface FlagshipCam {
  base: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

interface FireArrow {
  mesh: THREE.Group;
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  t0: number;
  dur: number;
  arcH: number;
  hit: boolean;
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

/** Build ONE merged Phase-1 static bow deck + bow gunwale + bow exterior hull mesh (1 draw call in Phase 1, removed when bow sinks!). */
function buildStaticBowMesh(rects: Rect[], L: Layout): THREE.Mesh | null {
  if (!rects.length) return null;
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [];
  const cDeckA = new THREE.Color(0x50535b);
  const cDeckB = new THREE.Color(0x474a52);
  const cRunner = new THREE.Color(0x5c5b62);
  const cTrim = new THREE.Color(WL.redD);
  const cSeam = new THREE.Color(0x282b32);
  const cTar = new THREE.Color(WL.tar);
  const cRed = new THREE.Color(WL.red);
  const cWoodL = new THREE.Color(WL.woodL);

  const pushQuad = (
    p0: [number, number, number], p1: [number, number, number], p2: [number, number, number], p3: [number, number, number],
    n: [number, number, number], c: THREE.Color,
  ) => {
    const base = pos.length / 3;
    for (const p of [p0, p1, p2, p3]) { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); col.push(c.r, c.g, c.b); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const pushBox = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, cSide: THREE.Color, cTop?: THREE.Color) => {
    const ct = cTop ?? cSide;
    pushQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], ct);
    pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], cSide);
    pushQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], cSide);
    pushQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], cSide);
    pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], cSide);
  };

  // 1) Deck plank tiles over every collapsible bow rect (exact alignment with wl_tower.ts stern!)
  const yTop = 0.005;
  for (const r of rects) {
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / MAP_CELL));
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dx = (r.x1 - r.x0) / nx, dz = (r.z1 - r.z0) / nz;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x0 = r.x0 + i * dx, x1 = x0 + dx, z0 = r.z0 + j * dz, z1 = z0 + dz + (j === nz - 1 ? 0.08 : 0);
      const mx = Math.abs((x0 + x1) * 0.5 - L.mainCX);
      const rim = 0.05;
      pushQuad([x0, yTop - 0.003, z1], [x1, yTop - 0.003, z1], [x1, yTop - 0.003, z0], [x0, yTop - 0.003, z0], [0, 1, 0], cSeam);
      const baseC = mx < 2.2 ? cRunner : (((i + j) & 1) ? cDeckA : cDeckB);
      pushQuad([x0 + rim, yTop, z1 - rim], [x1 - rim, yTop, z1 - rim], [x1 - rim, yTop, z0 + rim], [x0 + rim, yTop, z0 + rim], [0, 1, 0], baseC);
      if (mx >= 1.8 && mx <= 2.95) {
        const tx = (x0 + x1) * 0.5 < L.mainCX ? L.mainCX - 2.24 : L.mainCX + 2.24;
        if (tx >= x0 && tx <= x1) {
          pushQuad([tx - 0.14, yTop + 0.002, z1], [tx + 0.14, yTop + 0.002, z1], [tx + 0.14, yTop + 0.002, z0], [tx - 0.14, yTop + 0.002, z0], [0, 1, 0], cTrim);
        }
      }
    }
  }

  // 2) Bow outer hull strakes (y = -2.4 .. -0.04) + low crimson/tar prow gunwale rails (y = 0 .. 0.44)
  const bx0 = L.mainX0, bx1 = L.mainX1, bz0 = L.bowZ0, bz1 = L.bowZ1;
  pushBox(bx0 - 0.36, FLAGSHIP_WATER_Y - 0.3, bz0 - 0.36, bx0 + 0.04, -0.55, bz1, cTar);
  pushBox(bx0 - 0.36, -0.55, bz0 - 0.36, bx0 + 0.04, -0.02, bz1, cTrim, cRed);
  pushBox(bx1 - 0.08, FLAGSHIP_WATER_Y - 0.3, bz0 - 0.36, bx1 + 0.06, -0.55, bz1, cTar);
  pushBox(bx1 - 0.08, -0.55, bz0 - 0.36, bx1 + 0.06, -0.02, bz1, cTrim, cRed);
  pushBox(bx0 - 0.36, FLAGSHIP_WATER_Y - 0.3, bz0 - 0.36, bx1 + 0.06, -0.55, bz0 + 0.04, cTar);
  pushBox(bx0 - 0.36, -0.55, bz0 - 0.36, bx1 + 0.06, -0.02, bz0 + 0.04, cTrim, cRed);
  pushBox(bx0 - 0.14, 0, bz0 - 0.14, bx0 + 0.14, 0.28, bz1, cTar);
  pushBox(bx0 - 0.14, 0.28, bz0 - 0.14, bx0 + 0.14, 0.44, bz1, cRed, cWoodL);
  pushBox(bx0 - 0.14, 0, bz0 - 0.14, bx1 + 0.14, 0.28, bz0 + 0.14, cTar);
  pushBox(bx0 - 0.14, 0.28, bz0 - 0.14, bx1 + 0.14, 0.44, bz0 + 0.14, cRed, cWoodL);
  for (let x = bx0 + 1.5; x <= bx1 - 1.5; x += 4.2) {
    pushBox(x - 0.16, 0, bz0 - 0.16, x + 0.16, 0.64, bz0 + 0.16, cTar, cWoodL);
  }
  for (let z = bz0 + 2.0; z <= bz1 - 1.5; z += 4.2) {
    pushBox(bx0 - 0.16, 0, z - 0.16, bx0 + 0.16, 0.64, z + 0.16, cTar, cWoodL);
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
  mesh.name = 'flagshipBowStatic';
  return mesh;
}

/** Build ONE merged Phase-2 sunken charred keel ribs + severed jagged break-edge mesh (1 draw call, hidden until bow sinks!). */
function buildSunkenKeelMesh(L: Layout): THREE.Group {
  const w = new VoxWorld(0.14, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
  };
  const cx = (m: number) => Math.round(m / 0.14);
  const cy = (m: number) => Math.round(m / 0.14);
  const cz = (m: number) => Math.round(m / 0.14);

  // 1) Jagged charred timber break-line right along the exact severed north edge of the surviving stern deck (L.sternZ0!)
  const zBreak = cz(L.sternZ0);
  const xStart = cx(L.mainX0 + 0.15), xEnd = cx(L.mainX1 - 0.15);
  bx(xStart, cy(-2.3), zBreak - 1, xEnd, -1, zBreak + 1, WL.char);
  bx(xStart, -1, zBreak - 2, xEnd, 0, zBreak, WL.charL);
  for (let x = xStart + 2; x <= xEnd - 3; x += 6) {
    const jut = 2 + ((Math.abs(x * 7) % 5));
    bx(x, -1, zBreak - jut, x + 3, 0, zBreak, WL.char);
    bx(x, 0, zBreak - jut, x + 3, 0, zBreak - jut + 1, 0xe06818, 1);
    if ((x & 1) === 0) bx(x + 1, 0, zBreak - jut, x + 2, 0, zBreak - jut, 0xf2a62c, 1);
  }

  // 2) Half-submerged charred Lou-Chuan hull ribs jutting out of the -2.2m dark Yangtze river across [L.bowZ0 .. L.bowZ1]!
  const yWat = cy(FLAGSHIP_WATER_Y);
  bx(cx(L.mainCX - 0.4), yWat - 2, cz(L.bowZ0 + 0.8), cx(L.mainCX + 0.4), yWat + 2, cz(L.bowZ1 - 1.0), WL.char);
  for (let i = 0; i < 5; i++) {
    const rz = L.bowZ0 + 2.2 + i * 2.8;
    const Z = cz(rz);
    bx(cx(L.mainX0 + 2.2), yWat, Z - 1, cx(L.mainX1 - 2.2), yWat + 2, Z + 1, WL.char);
    const hW = i < 2 ? 9 : 7;
    const hE = i > 2 ? 8 : 6;
    bx(cx(L.mainX0 + 0.7), yWat, Z - 1, cx(L.mainX0 + 2.1), yWat + hW, Z + 1, WL.char);
    bx(cx(L.mainX0 + 0.7), yWat + hW - 1, Z - 1, cx(L.mainX0 + 1.9), yWat + hW, Z + 1, 0xd86018, 1);
    bx(cx(L.mainX1 - 2.1), yWat, Z - 1, cx(L.mainX1 - 0.7), yWat + hE, Z + 1, WL.char);
    bx(cx(L.mainX1 - 1.9), yWat + hE - 1, Z - 1, cx(L.mainX1 - 0.7), yWat + hE, Z + 1, 0xd86018, 1);
  }
  for (const [dx, dz, fl] of [[-4.8, -8.5, 10], [3.5, -5.2, 12], [-2.2, -3.0, 9], [5.0, -11.8, 11]] as const) {
    const fx = L.mainCX + dx, fz = L.sternZ0 + dz;
    bx(cx(fx) - fl, yWat, cz(fz) - 2, cx(fx) + fl, yWat + 1, cz(fz) + 2, WL.charL);
    bx(cx(fx) - fl + 3, yWat + 1, cz(fz) - 1, cx(fx) + fl - 3, yWat + 1, cz(fz) + 1, 0xc85414, 1);
  }

  const g = finishVox(w, 1.35, false);
  g.visible = false;
  g.name = 'flagshipSunkenKeel';
  return g;
}

/** Build the Phase-1 Starboard Gunwale Shield-Wall separating the Main Flagship from the East Chained Warship (shatters in Phase 2!). */
function buildStarboardGunwaleWall(L: Layout): THREE.Group {
  const w = new VoxWorld(0.11, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const cz = (m: number) => Math.round(m / 0.11);
  const z0 = cz(L.bowZ0 + 0.3), z1 = cz(L.sternZ1 - 0.3);
  bx(-2, 0, z0, 2, 6, z1, WL.tar);
  bx(-2, 7, z0, 2, 10, z1, WL.redD);
  bx(-2, 11, z0, 2, 12, z1, WL.woodL);
  for (let z = z0 + 4; z <= z1 - 6; z += 11) {
    bx(-3, 3, z, -2, 12, z + 6, WL.red);
    bx(-3, 6, z + 2, -3, 9, z + 4, WL.ironL);
    bx(-2, 0, z - 2, 2, 14, z - 1, WL.tar);
  }
  const g = finishVox(w, 1.0, false);
  g.position.set(L.mainX1 - 0.08, 0, 0);
  g.name = 'flagshipGunwaleWall';
  return g;
}

/** Build the Towering 7.3m Flagship Watchtower & Main Mast (主桅望楼 — topples eastward across the rear deck in Phase 2 via blocks.topple!). */
function buildWatchtowerMastVox(): (w: VoxWorld) => void {
  return (w: VoxWorld) => {
    const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
      w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
    };
    // Uses standard CELL = 0.07m for Blocks! Height = 104 cells (~7.28m tall, unmistakable silhouette from 35° & intro camera!)
    // 1) Heavy iron-banded mast partner & stepped deck footing (y = 0..10)
    bx(-9, 0, -9, 9, 3, 9, WL.tar);
    bx(-7, 4, -7, 7, 10, 7, WL.woodD);
    bx(-8, 6, -8, 8, 7, 8, WL.iron);
    // 2) Lower thick main mast shaft + twin flanking watchtower support posts (y = 11..42)
    bx(-3, 11, -3, 3, 102, 3, WL.woodD);
    for (let y = 16; y <= 94; y += 14) bx(-4, y, -4, 4, y + 1, 4, WL.iron);
    for (const s of [-1, 1]) {
      bx(s * 6 - 1, 4, -5, s * 6 + 1, 42, -3, WL.tar);
      bx(s * 6 - 1, 4,  3, s * 6 + 1, 42,  5, WL.tar);
    }
    // 3) Elevated Crow's-Nest Watchtower Platform (望楼斗台, y = 42..56, ~3.0..3.9m high!)
    bx(-12, 42, -10, 12, 44, 10, WL.wood);
    bx(-13, 45, -11, 13, 51, -10, WL.redD);
    bx(-13, 45,  10, 13, 51,  11, WL.redD);
    bx(-13, 45, -10, -12, 51, 10, WL.red);
    bx( 12, 45, -10,  13, 51, 10, WL.red);
    bx(-13, 52, -11, 13, 52, 11, WL.woodL);
    // Glowing amber lookout lantern hanging off the east watchtower parapet
    bx(13, 46, -2, 16, 51, 2, WL.lamp, 1);
    bx(13, 52, -2, 16, 52, 2, WL.black);
    bx(13, 45, -2, 16, 45, 2, WL.black);
    // 4) High cross-yard & ribbed bamboo-batten crimson-striped flagship battle sail (y = 62..96)
    bx(-3, 94, -22, 3, 96, 22, WL.woodD);
    bx(-2, 64, -20, 2, 65, 20, WL.woodD);
    for (let y = 66; y < 94; y++) {
      const batten = (y - 66) % 7 === 0;
      const stripe = y >= 77 && y <= 83;
      bx(2, y, -19, 3, y, 19, batten ? WL.woodD : stripe ? WL.red : ((y - 66) % 14 < 7 ? WL.canvas : WL.canvasD));
    }
    // 5) Crowning Cao Wei crimson swallowtail admiral pennant streaming eastward at the masthead!
    bx(3, 98, -1, 18, 103, 1, WL.red);
    bx(18, 98, -1, 22, 100, 1, WL.redD);
    bx(18, 102, -1, 22, 103, 1, WL.redD);
  };
}

/** Build the heavy iron-bound oak Boarding Gangplank (跳板) that slams across the 1.96m river channel in Phase 2! */
function buildGangplank(L: Layout): THREE.Group {
  const w = new VoxWorld(0.08, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  // Local X from -28..0 => 2.24m span across the 1.96m river channel; Local Z from -18..+18 => 2.96m wide oak boarding ramp!
  bx(-28, 0, -18, 0, 1, 18, WL.woodD);
  bx(-28, 2, -17, 0, 2, 17, 0x9c7e58);
  for (let x = -26; x <= -2; x += 4) bx(x, 2, -17, x, 2, 17, WL.woodD);
  for (const x of [-27, -14, -2]) bx(x, 2, -18, x + 1, 3, 18, WL.ironL);
  bx(-28, 2, -18, 0, 4, -17, WL.redL);
  bx(-28, 2,  17, 0, 4,  18, WL.redL);

  const g = finishVox(w, 1.0, false);
  g.position.set(L.plankPivotX, 0.04, L.plankZ);
  g.rotation.z = -1.42;
  g.name = 'flagshipGangplank';
  return g;
}

/** Build 4 heavy forged-iron mooring chains spanning the water channel between the Main Flagship & East Chained Warship! */
function buildChannelChains(L: Layout): THREE.Group {
  const w = new VoxWorld(0.09, true);
  const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number) => {
    w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col);
  };
  const cx = (m: number) => Math.round(m / 0.09);
  const cz = (m: number) => Math.round(m / 0.09);
  for (const dz of [1.8, 5.6, 12.2, 15.6]) {
    const Z = cz(L.sternZ0 + dz);
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const wx = L.chanX0 - 0.06 + t * (L.chanX1 - L.chanX0 + 0.12);
      const sag = Math.round(-Math.sin(t * Math.PI) * 2.5);
      const X = cx(wx);
      if (i % 2 === 0) bx(X - 1, -3 + sag, Z - 1, X + 1, -2 + sag, Z + 1, WL.iron);
      else bx(X - 1, -4 + sag, Z, X + 1, -1 + sag, Z, WL.ironD);
    }
  }
  const g = finishVox(w, 1.0, false);
  g.name = 'flagshipChannelChains';
  return g;
}

/** Build a glowing voxel fire-arrow projectile used during the Phase-2 incendiary volley from the burning Chibi fleet! */
function buildFireArrowMesh(): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.08, 1.15),
    new THREE.MeshBasicMaterial({ color: 0x3b281c }),
  );
  const tip = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.18, 0.34),
    new THREE.MeshBasicMaterial({ color: 0xffb838, toneMapped: false }),
  );
  tip.position.z = 0.52;
  const tail = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.12, 0.42),
    new THREE.MeshBasicMaterial({ color: 0xe85a18, toneMapped: false }),
  );
  tail.position.z = -0.35;
  for (const m of [shaft, tip, tail]) m.userData.noBatch = true;
  g.add(shaft, tip, tail);
  g.visible = false;
  return g;
}

/** Partition the collapsible bow rects (rows 1..8) into chunky 2×1 deck-plank slabs ordered North prow -> South break-line (6 waves!). */
function sliceBowIntoWaves(rects: Rect[], bowZ0: number): Array<{ rect: Rect; wave: number }> {
  const out: Array<{ rect: Rect; wave: number }> = [];
  for (const r of rects) {
    const nz = Math.max(1, Math.round((r.z1 - r.z0) / MAP_CELL));
    const dz = (r.z1 - r.z0) / nz;
    const nx = Math.max(1, Math.round((r.x1 - r.x0) / (MAP_CELL * 2.0)));
    const dx = (r.x1 - r.x0) / nx;
    for (let j = 0; j < nz; j++) {
      const z0 = r.z0 + j * dz, z1 = z0 + dz;
      const zMid = (z0 + z1) * 0.5;
      const wave = Math.max(0, Math.min(5, Math.floor((zMid - bowZ0) / 2.65)));
      for (let i = 0; i < nx; i++) {
        const x0 = r.x0 + i * dx, x1 = x0 + dx;
        out.push({ rect: { x0, x1, z0, z1 }, wave });
      }
    }
  }
  return out;
}

export class FlagshipSetpiece {
  private L: Layout;
  private group = new THREE.Group();
  private staticBow: THREE.Mesh | null = null;
  private sunkenKeel: THREE.Group;
  private gunwaleWall: THREE.Group;
  private gangplank: THREE.Group;
  private channelChains: THREE.Group;
  private blaze: Blaze;
  private blazeStage: 0 | 1 | 2 = 0; // 0 = vista only, 1 = vista + prow fire, 2 = vista + sunken ribs + severed break-line!
  private fireLights: THREE.PointLight[] = [];
  private fireArrows: FireArrow[] = [];

  private mastPiece: Piece | null = null;
  private fallenMastSolid: Solid | null = null;
  private eastMastSolid: Solid;
  private gunwaleSolids: Solid[] = [];
  private waveSlabs: Array<{ piece: Piece | null; rect: Rect; wave: number; sunk: boolean }> = [];

  private animT = 0;

  // Intro reveal camera (~2.35s, skippable after 0.25s)
  introActive = false;
  introT = 0;
  private readonly introDur = 2.35;

  // Phase-2 fire & sinking shift (~3.85s, skippable after 0.45s)
  shiftActive = false;
  shifted = false;
  shiftT = 0;
  private readonly shiftDur = 3.85;
  private bowIgnited = false;
  private slabsStarted = false;
  private mastToppled = false;
  private gunwaleBroken = false;
  private gangplankSlammed = false;

  constructor(private host: FlagshipHost, playIntro: boolean) {
    this.L = flagshipLayout(host.sp.box);
    const L = this.L;
    this.group.name = 'flagshipSetpiece';

    // 1) Phase-1 static bow deck + bow exterior hull (1 draw call!)
    const coll = host.sp.fixed?.collapsible ?? [];
    this.staticBow = buildStaticBowMesh(coll, L);
    if (this.staticBow) this.group.add(this.staticBow);

    // 2) Permanent & Phase-2 structures (eastMast is folded into wl_flagship_vista.ts to save draw calls!)
    this.sunkenKeel = buildSunkenKeelMesh(L);
    this.gunwaleWall = buildStarboardGunwaleWall(L);
    this.gangplank = buildGangplank(L);
    this.channelChains = buildChannelChains(L);
    this.group.add(this.sunkenKeel, this.gunwaleWall, this.gangplank, this.channelChains);

    // 3) Single unified pixel-art Blaze instance (upgraded cleanly in Phase 2 so ALL fires share ONE 4-5 draw-call budget!)
    this.blaze = this.createBlaze(0);
    this.group.add(this.blaze.g);

    // 4) Three restrained warm-orange firelights (1 ambient port-fire rim light + 2 bow/break-line lights ramping up in Phase 2!)
    const lPort = new THREE.PointLight(0xff7e20, 2.2, 22, 1.4);
    lPort.position.set(L.mainX0 - 2.0, 2.6, L.sternZ0 - 5.5);
    const lBreakW = new THREE.PointLight(0xff7c1c, 0, 20, 1.35);
    lBreakW.position.set(L.mainCX - 4.6, 2.2, L.sternZ0 - 0.6);
    const lBreakE = new THREE.PointLight(0xff8420, 0, 20, 1.35);
    lBreakE.position.set(L.mainCX + 5.2, 2.2, L.sternZ0 - 0.6);
    this.fireLights = [lPort, lBreakW, lBreakE];
    this.group.add(lPort, lBreakW, lBreakE);

    // 5) Prepare the 14 incendiary fire-arrows that arc from the burning fleet onto our prow at Phase 2!
    const targets: ReadonlyArray<readonly [number, number]> = [
      [-7.6, 1.8], [-4.2, 1.2], [-0.6, 2.4], [2.8, 1.6], [6.2, 2.6], [9.0, 3.1],
      [-6.4, 5.2], [-2.4, 5.8], [1.4, 4.8], [4.8, 6.2], [8.2, 5.4],
      [-5.2, 8.8], [0.0, 8.4],  [5.6, 9.2],
    ];
    for (let i = 0; i < targets.length; i++) {
      const tx = L.mainCX + targets[i][0], tz = L.bowZ0 + targets[i][1];
      const mesh = buildFireArrowMesh();
      this.group.add(mesh);
      this.fireArrows.push({
        mesh,
        p0: V3(tx - 10.5 - (i % 3) * 2.5, 6.2 + (i % 4) * 1.4, tz - 15.5),
        p1: V3(tx, 0.12, tz),
        t0: 0.14 + i * 0.042,
        dur: 0.44 + (i % 3) * 0.06,
        arcH: 4.2 + (i % 3) * 1.1,
        hit: false,
      });
    }

    host.root.add(this.group);

    // 6) Towering 7.3m Watchtower Main Mast (dynamic Blocks piece so it cleanly topples via blocks.topple in Phase 2!)
    this.mastPiece = host.blocks.addMass({
      build: buildWatchtowerMastVox(),
      x: L.mastX, z: L.mastZ, y: 0,
      solid: { hx: 0.92, hz: 0.92, maxY: 7.2 },
      core: () => WL.char,
      sfx: 'wood',
    });

    // 7) East Ship stern mast solid + Phase-1 Starboard Gunwale Wall solids (blocks crossing to East Ship in Phase 1!)
    this.eastMastSolid = host.solids.add({
      kind: 'cover', shape: 'box',
      x: L.eastMastX, z: L.eastMastZ, hx: 0.82, hz: 0.82, maxY: 6.5, baseY: 0, slam: true,
    });
    for (const dz of [4.0, 12.0, 20.5, 28.5]) {
      this.gunwaleSolids.push(host.solids.add({
        kind: 'wall', shape: 'box',
        x: L.mainX1 - 0.08, z: L.bowZ0 + dz, hx: 0.36, hz: 4.1, maxY: 2.6, baseY: 0, slam: true,
      }));
    }
    host.refreshNav();

    if (playIntro) {
      this.introActive = true;
      this.introT = 0;
    }
  }

  get active(): boolean { return this.introActive || this.shiftActive; }
  get locksInput(): boolean { return this.shiftActive; }

  skipIntro() {
    if (!this.introActive) return;
    this.introActive = false;
  }

  /** Trigger Zhou Mo's Phase-2 burning-flagship breakup setpiece! */
  startShift() {
    if (this.shifted || this.shiftActive) return;
    this.introActive = false;
    this.shiftActive = true;
    this.shiftT = 0;
    this.bowIgnited = false;
    this.slabsStarted = false;
    this.mastToppled = false;
    this.gunwaleBroken = false;
    this.gangplankSlammed = false;
    this.host.setHeroInv(25);
    cue('roar', 0.95);
    cue('fire', 0.95);
    shake(0.32 * TUNE.shake);
  }

  /** Build ONE unified Blaze instance covering vista ships (+ prow fire in stage 1, + break-line fire in stage 2!). */
  private createBlaze(stage: 0 | 1 | 2): Blaze {
    const L = this.L;
    const vents = FLAGSHIP_VISTA_FIRES.map(v => ({ ...v }));
    const smokes: Array<[number, number, number]> = FLAGSHIP_VISTA_SMOKES.map(s => [s[0], s[1], s[2]]);
    if (stage >= 1) {
      // Stage 1: Fire erupts FIRST on the northern prow where the incendiary arrows strike!
      vents.push(
        { x: L.mainCX - 7.0, y: 0.05,  z: L.bowZ0 + 2.2, w: 3.0, d: 2.0, h: 3.4, n: 18 },
        { x: L.mainCX - 1.4, y: 0.05,  z: L.bowZ0 + 1.8, w: 3.4, d: 2.0, h: 3.8, n: 20 },
        { x: L.mainCX + 4.2, y: 0.05,  z: L.bowZ0 + 2.6, w: 3.2, d: 2.0, h: 3.5, n: 18 },
        { x: L.mainCX - 5.0, y: -1.45, z: L.bowZ0 + 7.6, w: 2.8, d: 2.2, h: 3.4, n: 16 },
        { x: L.mainCX + 2.4, y: -1.45, z: L.bowZ0 + 5.8, w: 3.0, d: 2.2, h: 3.6, n: 16 },
      );
      smokes.push([L.mainCX - 4.6, 2.8, L.bowZ0 + 2.4], [L.mainCX + 2.6, 2.6, L.bowZ0 + 2.8]);
    }
    if (stage >= 2) {
      // Stage 2: Once fire sweeps southward to row 8, roaring pixel flames burn right along the exact severed break-edge (L.sternZ0)!
      const bz = L.sternZ0 - 0.35;
      vents.push(
        { x: L.mainX0 + 2.8, y: -0.05, z: bz,        w: 2.6, d: 0.9, h: 2.5, n: 16 },
        { x: L.mainX0 + 7.2, y: -0.05, z: bz + 0.1,  w: 3.0, d: 0.9, h: 2.9, n: 18 },
        { x: L.mainCX + 1.0, y: -0.05, z: bz,        w: 2.8, d: 0.9, h: 2.7, n: 16 },
        { x: L.mainX1 - 5.2, y: -0.05, z: bz + 0.1,  w: 2.6, d: 0.9, h: 2.4, n: 14 },
        { x: L.mainX1 - 1.5, y: -0.05, z: bz - 0.05, w: 1.8, d: 0.8, h: 2.1, n: 12 },
        { x: L.mainCX - 1.6, y: -1.45, z: L.sternZ0 - 4.4, w: 2.4, d: 1.8, h: 2.8, n: 14 },
      );
      smokes.push([L.mainX0 + 5.0, 2.1, bz], [L.mainCX + 1.0, 2.3, bz], [L.mainX1 - 3.0, 1.9, bz]);
    }
    const sparksN = Math.max(45, Math.round(effectLimit(stage === 0 ? 105 : 145)));
    const b = new Blaze(vents, 0.74, smokes, [-45, 50, -64, 16], sparksN);
    b.g.name = `flagshipBlaze_${stage}`;
    return b;
  }

  private setBlazeStage(stage: 0 | 1 | 2) {
    if (this.blazeStage >= stage) return;
    this.blazeStage = stage;
    this.blaze.dispose();
    this.blaze = this.createBlaze(stage);
    this.group.add(this.blaze.g);
  }

  /** Skip the Phase-2 cutscene cleanly: instantly ignite bow fire, sink front half, topple mast, open channel & lower gangplank! */
  skipShift() {
    if (!this.shiftActive) return;
    for (const fa of this.fireArrows) { fa.hit = true; fa.mesh.visible = false; }
    this.bowIgnited = true;
    this.setBlazeStage(2);
    if (this.staticBow) {
      this.staticBow.parent?.remove(this.staticBow);
      this.staticBow.geometry.dispose();
      this.staticBow = null;
    }
    this.sunkenKeel.visible = true;
    const coll = this.host.sp.fixed?.collapsible ?? [];
    for (const r of coll) this.host.grid.setPit(r, 'water');
    for (const ws of this.waveSlabs) {
      if (ws.piece && ws.piece.state !== 'gone') this.host.blocks.removePiece(ws.piece);
      ws.sunk = true;
    }
    if (!this.mastToppled) {
      this.mastToppled = true;
      if (this.mastPiece && this.mastPiece.state !== 'gone') {
        this.host.blocks.removePiece(this.mastPiece);
      }
      this.spawnFallenMastRest();
    }
    if (!this.gunwaleBroken) this.breakGunwaleWall(true);
    if (!this.gangplankSlammed) this.slamGangplank(true);
    this.fireLights[1].intensity = 3.8;
    this.fireLights[2].intensity = 3.8;
    this.host.refreshNav();
    this.ensureHeroSafe();
    this.host.ensureFoesDry();
    this.shiftActive = false;
    this.shifted = true;
    this.host.setHeroInv(0.75);
  }

  /** Ignite the northern prow FIRST (stage 1) when fire arrows hit! */
  private igniteBowBlaze() {
    if (this.bowIgnited) return;
    this.bowIgnited = true;
    this.setBlazeStage(1);
    cue('fire', 1.0);
    cue('boom', 0.8);
    shake(0.38 * TUNE.shake);
  }

  /** Begin 6-wave charred-plank burning collapse from north prow -> south break-line via blocks.sink! */
  private beginBowCollapse() {
    this.slabsStarted = true;
    if (this.staticBow) {
      this.staticBow.parent?.remove(this.staticBow);
      this.staticBow.geometry.dispose();
      this.staticBow = null;
    }
    this.sunkenKeel.visible = true;
    const coll = this.host.sp.fixed?.collapsible ?? [];
    const chunks = sliceBowIntoWaves(coll, this.L.bowZ0);
    this.waveSlabs = chunks.map(({ rect, wave }) => {
      const p = this.host.blocks.addFloor({
        rect, pit: 'water', thick: 6,
        top: (ix, iz) => (ix % 14 === 0 || iz % 28 === 0) ? 0xd86618 : (((Math.floor(ix / 14) + Math.floor(iz / 28)) & 1) ? 0x2e2624 : 0x3b3330),
        side: 0x221b1a,
      });
      if (p) {
        this.host.blocks.sink(p, {
          warn: 0.24,
          delay: wave * 0.20,
          tumble: true,
          quietWarn: true,
          splash: FIRE_SPLASH,
        });
      }
      return { piece: p, rect, wave, sunk: false };
    });
  }

  /** Topple the towering 7.3m West Watchtower Mast eastward across the surviving stern deck via blocks.topple! */
  private triggerMastTopple() {
    this.mastToppled = true;
    if (!this.mastPiece || this.mastPiece.state !== 'idle') return;
    fxFlare(V3(this.L.mastX, 1.2, this.L.mastZ), 0xffa030, 3.2, 0.42);
    fxSparks(V3(this.L.mastX, 1.0, this.L.mastZ), 0xffc848, 22, 6.8, { life: 0.55 });
    cue('fire', 0.85);
    this.host.blocks.topple(this.mastPiece, {
      dir: [1, 0],
      warn: 0.36,
      dmgFoe: 0,
      dmgHero: 0,
      then: 'rest',
      w: 1.5,
    });
    this.registerFallenMastSolid();
  }

  /** Build a resting charred fallen mast mesh (used only when shift is skipped cleanly!). */
  private spawnFallenMastRest() {
    const w = new VoxWorld(0.11, true);
    const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: number, glow = 0) => {
      w.box(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), col, glow);
    };
    bx(0, 0, -4, 58, 5, 4, WL.char);
    bx(2, 5, -3, 55, 6, 3, WL.woodD);
    for (let x = 8; x <= 52; x += 12) bx(x, 0, -5, x + 1, 6, 5, WL.iron);
    bx(22, 0, -9, 34, 8, 9, WL.redD);
    bx(23, 8, -8, 33, 9, 8, WL.char);
    bx(1, 1, -3, 4, 5, 3, 0xe06818, 1);
    const g = finishVox(w, 1.25, false);
    g.position.set(this.L.mastX + 0.5, 0, this.L.mastZ);
    g.name = 'flagshipFallenMastStatic';
    this.group.add(g);
    this.registerFallenMastSolid();
  }

  private registerFallenMastSolid() {
    if (this.fallenMastSolid) return;
    this.fallenMastSolid = this.host.solids.add({
      kind: 'cover', shape: 'box',
      x: this.L.mastX + 3.6, z: this.L.mastZ,
      hx: 3.1, hz: 0.72, maxY: 1.25, baseY: 0, slam: true,
    });
    this.host.refreshNav();
  }

  /** Shatter the Starboard Gunwale Shield-Wall & spark the taut iron mooring chains! */
  private breakGunwaleWall(instant: boolean) {
    this.gunwaleBroken = true;
    this.gunwaleWall.visible = false;
    for (const s of this.gunwaleSolids) s.on = false;
    this.gunwaleSolids = [];
    this.host.refreshNav();
    this.channelChains.position.y = 0.24;
    if (!instant) {
      cue('wallBreak', 1.0);
      cue('ropeSnap', 0.9);
      shake(0.36 * TUNE.shake);
      for (const dz of [1.8, 5.6, 9.4, 12.6, 15.6]) {
        const wz = this.L.sternZ0 + dz;
        const pt = V3(this.L.mainX1 - 0.08, 0.75, wz);
        this.host.blocks.debris.burst(pt, WOOD_CHIPS, {
          n: Math.max(5, Math.round(effectLimit(9))), big: 2, speed: 4.2, up: 3.5, spread: 1.1, size: 0.12, floor: FLAGSHIP_WATER_Y,
        });
        fxSparks(V3(this.L.chanCX, -0.1, wz), 0xffe498, 10, 4.5, { life: 0.45 });
      }
    }
  }

  /** Slam the heavy oak Boarding Gangplank flat across the 1.96m river channel and open navigation! */
  private slamGangplank(instant: boolean) {
    this.gangplankSlammed = true;
    this.gangplank.rotation.z = 0;
    this.host.grid.set(this.L.plankRect, FLOOR);
    this.host.refreshNav();
    if (!instant) {
      cue('wallSlam', 1.0);
      cue('splash', 0.75);
      shake(0.42 * TUNE.shake);
      fxRing(V3(this.L.mainX1 + 0.12, 0.08, this.L.plankZ), 0xffd898, 2.8, { life: 0.45, width: 0.22, fill: 0.06 } as never);
      fxSmoke(V3(this.L.mainX1 + 0.2, 0.25, this.L.plankZ), 0x6a5e52, 8, { r: 1.0, spd: 2.2, up: 0.9, s: 0.45, life: 0.7 });
      fxChips(V3(this.L.mainX1 + 0.2, 0.18, this.L.plankZ), WOOD_CHIPS, 10);
    }
  }

  /** Guarantee hero never finishes Phase-2 shift inside the sunken bow, river channel, or fallen Watchtower Mast! */
  private ensureHeroSafe() {
    const hp = this.host.heroPos();
    const g = this.host.grid;
    const inPit = !!g.pitAt(hp.x, hp.z) || g.at(hp.x, hp.z) !== FLOOR;
    const inFallenMast = Math.abs(hp.x - (this.L.mastX + 3.6)) < 3.6 && Math.abs(hp.z - this.L.mastZ) < 1.25;
    if (!inPit && !inFallenMast) return;
    const anchors: Array<[number, number]> = [
      [this.L.mainCX,       this.L.sternZ0 + 9.2],
      [this.L.mainCX + 2.6, this.L.sternZ0 + 12.6],
      [this.L.mainCX - 4.0, this.L.sternZ0 + 11.4],
      [this.L.eastCX - 1.2, this.L.sternZ0 + 8.6],
    ];
    let best = anchors[0], bd = Infinity;
    for (const a of anchors) {
      const d = Math.hypot(a[0] - hp.x, a[1] - hp.z);
      if (d < bd) { bd = d; best = a; }
    }
    this.host.placeHeroSafe(best[0], best[1]);
    fxRing(V3(best[0], 0.06, best[1]), 0xffc878, 1.25, { life: 0.45 } as never);
  }

  update(dt: number, skipPressed: boolean) {
    this.animT += dt;
    // Live pixel-art Blaze flames & wind-drifted smoke always animate smoothly!
    this.blaze.update(dt, this.animT);

    // Subtle organic firelight flicker on deck & rails
    const flick = 0.88 + 0.12 * Math.sin(this.animT * 9.5) * Math.cos(this.animT * 4.3);
    this.fireLights[0].intensity = 2.2 * flick;
    if (this.bowIgnited) {
      const target = this.shifted ? 3.8 : Math.min(4.2, 1.5 + this.shiftT * 1.1);
      this.fireLights[1].intensity = target * flick;
      this.fireLights[2].intensity = target * (0.92 + 0.08 * Math.cos(this.animT * 11.2));
    }

    // 1) Entry intro camera reveal (~2.35s, skippable after 0.25s)
    if (this.introActive) {
      this.introT += dt;
      if ((skipPressed && this.introT > 0.25) || this.introT >= this.introDur) {
        this.introActive = false;
      }
    }

    // 2) Phase-2 burning-flagship breakup setpiece (~3.85s, skippable after 0.45s)
    if (this.shiftActive) {
      this.shiftT += dt;
      this.host.setHeroInv(25);
      if (skipPressed && this.shiftT > 0.45) {
        this.skipShift();
        return;
      }

      // Beat A (0.14..1.15s): 14 glowing voxel fire-arrows streak in high arcs from the burning NW fleet onto our prow!
      for (const fa of this.fireArrows) {
        if (fa.hit) continue;
        if (this.shiftT < fa.t0) { fa.mesh.visible = false; continue; }
        const u = (this.shiftT - fa.t0) / fa.dur;
        if (u >= 1) {
          fa.hit = true;
          fa.mesh.visible = false;
          fxFlare(fa.p1.clone().setY(0.35), 0xff9828, 1.8, 0.32);
          fxSparks(fa.p1.clone().setY(0.25), 0xffcc48, 9, 4.6, { life: 0.42 });
          fxEmbers(fa.p1.clone().setY(0.2), 0xff8a24, 5, { r: 0.5, up: 2.2, life: 0.7 });
          continue;
        }
        fa.mesh.visible = true;
        const pos = fa.p0.clone().lerp(fa.p1, u);
        pos.y += Math.sin(u * Math.PI) * fa.arcH;
        const uNext = Math.min(1, u + 0.04);
        const nxt = fa.p0.clone().lerp(fa.p1, uNext);
        nxt.y += Math.sin(uNext * Math.PI) * fa.arcH;
        fa.mesh.position.copy(pos);
        fa.mesh.lookAt(nxt);
      }

      // Beat B (0.58s): Fire arrows ignite the bow -> Blaze pixel flames erupt & 6-wave burning plank collapse begins!
      if (!this.bowIgnited && this.shiftT >= 0.58) this.igniteBowBlaze();
      if (!this.slabsStarted && this.shiftT >= 0.66) this.beginBowCollapse();

      // Emit crisp ember & water splashes as each burning deck slab plunges into the Yangtze river!
      for (const ws of this.waveSlabs) {
        if (!ws.sunk && ws.piece && ws.piece.state === 'going') {
          ws.sunk = true;
          const cx = (ws.rect.x0 + ws.rect.x1) * 0.5, cz = (ws.rect.z0 + ws.rect.z1) * 0.5;
          fxRing(V3(cx, FLAGSHIP_WATER_Y + 0.12, cz), 0xffa438, 1.35, { life: 0.45, width: 0.22, fill: 0.08 } as never);
          fxSparks(V3(cx, 0.1, cz), 0xffc848, 8, 4.4, { life: 0.45 });
        }
      }

      // Beat B2 (1.55s): Fire reaches the southern break-line right as the final bow slabs plunge!
      if (this.blazeStage < 2 && this.shiftT >= 1.55) this.setBlazeStage(2);

      // Beat C (1.42s): Tall 7.3m West Watchtower Mast catches fire & topples eastward across the stern deck!
      if (!this.mastToppled && this.shiftT >= 1.42) this.triggerMastTopple();

      // Beat D (1.92s): Iron mooring chains snap taut & Starboard Gunwale Shield-Wall bursts open!
      if (!this.gunwaleBroken && this.shiftT >= 1.92) this.breakGunwaleWall(false);

      // Beat E (2.02..2.38s): Heavy oak Boarding Gangplank swings down & SLAMS across the water channel!
      if (this.gunwaleBroken && !this.gangplankSlammed) {
        const u = Math.max(0, Math.min(1, (this.shiftT - 2.02) / 0.34));
        // Gravity-accelerated swing down (-1.42 rad -> 0 rad)
        this.gangplank.rotation.z = -1.42 * (1 - u * u);
        if (u >= 1) this.slamGangplank(false);
      }

      // End of shift (3.85s): lock all pits/gangplank, guarantee safe hero & relocate Zhou Mo onto the East Warship!
      if (this.shiftT >= this.shiftDur) {
        const coll = this.host.sp.fixed?.collapsible ?? [];
        for (const r of coll) this.host.grid.setPit(r, 'water');
        this.host.grid.set(this.L.plankRect, FLOOR);
        this.host.refreshNav();
        this.ensureHeroSafe();
        this.host.ensureFoesDry();
        this.shiftActive = false;
        this.shifted = true;
        this.host.setHeroInv(0.75);
      }
    }
  }

  /** Compute blended camera framing during intro reveal or Phase-2 fire breakup; returns null during normal combat. */
  camPose(normal: FlagshipCam): FlagshipCam | null {
    if (this.introActive) {
      const hp = this.host.heroPos();
      // Stern low-angle push toward prow: keeps FULL-BODY Liu Bai cleanly in the lower third,
      // frames the tall West Watchtower Mast on left, East Chained Warship on right, and burning Chibi fleet across upper half!
      const shotBase = V3(hp.x + 1.4, 3.15, hp.z + 6.4);
      const shotLook = V3(hp.x + 2.8, 1.75, -18.5);
      const shotFov = 54;
      const glideBase = V3(hp.x + 2.4, 3.85, hp.z + 6.9);
      const glideLook = V3(hp.x + 3.4, 1.55, -20.0);
      const midBase = V3(hp.x + 1.6, 8.2, hp.z + 11.4);
      const midLook = V3(hp.x + 1.5, 0.4, -7.5);
      const midFov = 50;

      if (this.introT < 1.15) {
        const p = smooth(this.introT / 1.15);
        return {
          base: shotBase.clone().lerp(glideBase, p),
          look: shotLook.clone().lerp(glideLook, p),
          fov: shotFov - 1.0 * p,
        };
      }
      if (this.introT < 1.68) {
        const p = smooth((this.introT - 1.15) / 0.53);
        return {
          base: glideBase.clone().lerp(midBase, p),
          look: glideLook.clone().lerp(midLook, p),
          fov: (shotFov - 1.0) + (midFov - (shotFov - 1.0)) * p,
        };
      }
      const p = smooth((this.introT - 1.68) / (this.introDur - 1.68));
      return {
        base: midBase.clone().lerp(normal.base, p),
        look: midLook.clone().lerp(normal.look, p),
        fov: midFov + (normal.fov - midFov) * p,
      };
    }

    if (this.shiftActive) {
      // Wide dramatic elevated sweep framing:
      //  - Beat 1 (0..1.35s): burning prow, incoming fire-arrows & bow slabs plunging into the river!
      //  - Beat 2 (1.35..2.65s): sweeps smoothly across the toppling West Watchtower Mast, shattering gunwale & slamming gangplank!
      //  - Beat 3 (2.65..3.35s): half-beat payoff hold showing the entire burning split flagship + East Chained Warship + Chibi fleet!
      const bowBase = V3(-10.5, 16.5, 16.5);
      const bowLook = V3(-6.2, 0.2, -9.2);
      const holdBase = V3(-2.4, 19.6, 25.5);
      const holdLook = V3(-1.8, -0.2, -1.6);
      const wideFov = 54;

      if (this.shiftT < 0.44) {
        const p = smooth(this.shiftT / 0.44);
        return {
          base: normal.base.clone().lerp(bowBase, p),
          look: normal.look.clone().lerp(bowLook, p),
          fov: normal.fov + (wideFov - normal.fov) * p,
        };
      }
      if (this.shiftT < 1.35) {
        return { base: bowBase.clone(), look: bowLook.clone(), fov: wideFov };
      }
      if (this.shiftT < 2.60) {
        const p = smooth((this.shiftT - 1.35) / 1.25);
        return {
          base: bowBase.clone().lerp(holdBase, p),
          look: bowLook.clone().lerp(holdLook, p),
          fov: wideFov,
        };
      }
      // Crisp half-beat payoff hold (2.60..3.32s)
      if (this.shiftT < 3.32) {
        return { base: holdBase.clone(), look: holdLook.clone(), fov: wideFov };
      }
      const p = smooth((this.shiftT - 3.32) / (this.shiftDur - 3.32));
      return {
        base: holdBase.clone().lerp(normal.base, p),
        look: holdLook.clone().lerp(normal.look, p),
        fov: wideFov + (normal.fov - wideFov) * p,
      };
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
      bowIgnited: this.bowIgnited,
      mastToppled: this.mastToppled,
      gunwaleBroken: this.gunwaleBroken,
      gangplankSlammed: this.gangplankSlammed,
    };
  }

  dispose() {
    this.blaze.dispose();
    if (this.mastPiece && this.mastPiece.state !== 'gone') this.host.blocks.removePiece(this.mastPiece);
    for (const ws of this.waveSlabs) {
      if (ws.piece && ws.piece.state !== 'gone') this.host.blocks.removePiece(ws.piece);
    }
    if (this.fallenMastSolid) this.fallenMastSolid.on = false;
    this.eastMastSolid.on = false;
    for (const s of this.gunwaleSolids) s.on = false;
    this.group.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry?.dispose();
        const m = o.material;
        if (Array.isArray(m)) m.forEach(x => x.dispose());
        else m?.dispose();
      }
    });
    this.group.parent?.remove(this.group);
  }
}
